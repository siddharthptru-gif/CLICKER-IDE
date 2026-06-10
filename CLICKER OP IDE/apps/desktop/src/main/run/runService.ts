/**
 * Run service — PRD §"RUN CODE FEATURE" / "EXECUTION PANEL". Detects the
 * runtime for the current workspace and lets the user Run / Stop / Restart
 * code without touching the AI layer or a terminal session.
 *
 * Streams stdout / stderr / exit events to the renderer so a dedicated Run
 * panel can render them with proper colours.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, promises as fsp } from 'node:fs';
import { extname, join, basename, resolve, dirname } from 'node:path';
import { EventEmitter } from 'node:events';
import { LANGUAGES, languageByExt, type LanguageSpec } from '@clicker/shared';
import { getWorkspaceRoot } from '../fs/fsService';
import { getWorkspaceOverview } from '../workspace/workspaceContext';

export type RunState = 'idle' | 'running' | 'stopping' | 'exited';

export interface RunCommand {
  /** stable id, ui-side */
  id: string;
  /** human-friendly label e.g. "Run npm start" */
  label: string;
  /** the actual shell command */
  command: string;
  /** runtime hint, used purely for the icon/colour pill */
  kind: 'node' | 'python' | 'java' | 'go' | 'rust' | 'cpp' | 'csharp' | 'php' | 'shell';
  /** when true this is the agent's best guess of the project's main run cmd */
  primary?: boolean;
}

export interface RunOutputEvent {
  type: 'stdout' | 'stderr' | 'system';
  text: string;
  at: number;
}

export interface RunStateEvent {
  state: RunState;
  command?: string;
  exitCode?: number | null;
}

const emitter = new EventEmitter();
let proc: ChildProcessWithoutNullStreams | null = null;
let lastCommand: string | null = null;
let state: RunState = 'idle';

function emit(type: 'output' | 'state', payload: RunOutputEvent | RunStateEvent): void {
  emitter.emit(type, payload);
}

export function onRunOutput(cb: (e: RunOutputEvent) => void): () => void {
  emitter.on('output', cb);
  return () => emitter.off('output', cb);
}
export function onRunState(cb: (e: RunStateEvent) => void): () => void {
  emitter.on('state', cb);
  return () => emitter.off('state', cb);
}
export function getRunState(): RunState {
  return state;
}

/**
 * Suggest run commands for the current workspace.
 *
 * Strategy:
 *  1. If the workspace has a package.json with `start` / `dev` / `serve`,
 *     pick those (Node).
 *  2. Otherwise, infer from manifest files: pyproject.toml/requirements.txt,
 *     Cargo.toml, go.mod, pom.xml/build.gradle, *.csproj, composer.json,
 *     Makefile, single-file scripts.
 *  3. Fall back to running the active file with a runtime mapped from its
 *     extension (.py → python, .js → node, .ts → ts-node, etc.).
 */
export async function suggestCommands(activeFile?: string | null): Promise<RunCommand[]> {
  const root = getWorkspaceRoot();
  const out: RunCommand[] = [];
  if (!root) return out;
  const has = (p: string): boolean => existsSync(join(root, p));

  // Node first — use whatever the package.json scripts already define.
  const overview = await getWorkspaceOverview().catch(() => null);
  const scripts = overview?.scripts ?? [];
  let primaryAssigned = false;
  for (const s of scripts) {
    if (['start', 'dev', 'serve', 'preview'].includes(s.name)) {
      out.push({
        id: `npm:${s.name}`,
        label: `npm run ${s.name}`,
        command: `npm run ${s.name}`,
        kind: 'node',
        primary: !primaryAssigned,
      });
      primaryAssigned = true;
    }
  }
  if (has('package.json') && !primaryAssigned) {
    out.push({ id: 'node:index', label: 'node index.js', command: 'node index.js', kind: 'node', primary: true });
    primaryAssigned = true;
  }

  // Python.
  if (has('pyproject.toml') || has('requirements.txt') || has('main.py') || has('app.py')) {
    const entry = has('main.py') ? 'main.py' : has('app.py') ? 'app.py' : '';
    if (entry)
      out.push({ id: `py:${entry}`, label: `python ${entry}`, command: `python ${entry}`, kind: 'python', primary: !primaryAssigned });
    else
      out.push({ id: 'py:module', label: 'python -m', command: 'python -m', kind: 'python' });
    primaryAssigned = true;
  }

  // Rust.
  if (has('Cargo.toml')) {
    out.push({ id: 'cargo:run', label: 'cargo run', command: 'cargo run', kind: 'rust', primary: !primaryAssigned });
    out.push({ id: 'cargo:test', label: 'cargo test', command: 'cargo test', kind: 'rust' });
    primaryAssigned = true;
  }

  // Go.
  if (has('go.mod')) {
    out.push({ id: 'go:run', label: 'go run ./...', command: 'go run ./...', kind: 'go', primary: !primaryAssigned });
    out.push({ id: 'go:test', label: 'go test ./...', command: 'go test ./...', kind: 'go' });
    primaryAssigned = true;
  }

  // Java.
  if (has('pom.xml')) {
    out.push({ id: 'mvn:exec', label: 'mvn -q exec:java', command: 'mvn -q exec:java', kind: 'java', primary: !primaryAssigned });
    primaryAssigned = true;
  } else if (has('build.gradle') || has('build.gradle.kts')) {
    out.push({ id: 'gradle:run', label: 'gradle run', command: 'gradle run', kind: 'java', primary: !primaryAssigned });
    primaryAssigned = true;
  }

  // .NET.
  if (has('*.csproj') || (overview?.framework ?? '').includes('dotnet')) {
    out.push({ id: 'dotnet:run', label: 'dotnet run', command: 'dotnet run', kind: 'csharp', primary: !primaryAssigned });
    primaryAssigned = true;
  }

  // PHP.
  if (has('composer.json') || has('index.php')) {
    out.push({ id: 'php:cli', label: 'php -S localhost:8000', command: 'php -S localhost:8000', kind: 'php', primary: !primaryAssigned });
    primaryAssigned = true;
  }

  // Active-file fallback (so the Run button still does *something* on a
  // single-file scratchpad). The user can always edit the command first.
  if (activeFile) {
    const ext = extname(activeFile).toLowerCase();
    const file = `"${resolve(activeFile)}"`;
    const map: Record<string, { cmd: string; kind: RunCommand['kind'] }> = {
      '.js': { cmd: `node ${file}`, kind: 'node' },
      '.mjs': { cmd: `node ${file}`, kind: 'node' },
      '.cjs': { cmd: `node ${file}`, kind: 'node' },
      '.ts': { cmd: `npx tsx ${file}`, kind: 'node' },
      '.py': { cmd: `python ${file}`, kind: 'python' },
      '.go': { cmd: `go run ${file}`, kind: 'go' },
      '.rs': { cmd: `cargo run --quiet --manifest-path ${file}`, kind: 'rust' },
      '.java': { cmd: `java ${file}`, kind: 'java' },
      '.php': { cmd: `php ${file}`, kind: 'php' },
      '.rb': { cmd: `ruby ${file}`, kind: 'shell' },
      '.sh': { cmd: file, kind: 'shell' },
      '.ps1': { cmd: `powershell -ExecutionPolicy Bypass -File ${file}`, kind: 'shell' },
    };
    const m = map[ext];
    if (m) {
      out.push({
        id: `file:${activeFile}`,
        label: `Run ${basename(activeFile)}`,
        command: m.cmd,
        kind: m.kind,
        primary: !primaryAssigned,
      });
    }
  }

  return out;
}

export function isRunning(): boolean {
  return proc !== null && state === 'running';
}

function setState(next: RunState, extra?: Omit<RunStateEvent, 'state'>): void {
  state = next;
  emit('state', { state, ...extra });
}

export function start(command: string): { ok: boolean; error?: string } {
  if (proc) return { ok: false, error: 'A run is already in progress. Stop it first.' };
  const root = getWorkspaceRoot();
  if (!root) return { ok: false, error: 'No workspace open' };
  lastCommand = command;
  const isWindows = process.platform === 'win32';
  try {
    proc = (isWindows
      ? spawn('cmd.exe', ['/d', '/s', '/c', command], { cwd: root, windowsHide: true, env: process.env })
      : spawn('sh', ['-c', command], { cwd: root, env: process.env })) as ChildProcessWithoutNullStreams;
  } catch (err) {
    proc = null;
    return { ok: false, error: err instanceof Error ? err.message : 'Spawn failed' };
  }
  setState('running', { command });
  emit('output', { type: 'system', text: `$ ${command}\n`, at: Date.now() });
  proc.stdout.on('data', (d: Buffer) => emit('output', { type: 'stdout', text: d.toString(), at: Date.now() }));
  proc.stderr.on('data', (d: Buffer) => emit('output', { type: 'stderr', text: d.toString(), at: Date.now() }));
  proc.on('error', (err) => {
    emit('output', { type: 'stderr', text: `\n[error] ${err.message}\n`, at: Date.now() });
  });
  proc.on('close', (code) => {
    proc = null;
    emit('output', {
      type: 'system',
      text: `\n[exit] code ${code ?? 0}\n`,
      at: Date.now(),
    });
    setState('exited', { command: lastCommand ?? undefined, exitCode: code });
  });
  return { ok: true };
}

export function stop(): void {
  if (!proc) return;
  setState('stopping');
  try {
    proc.kill();
  } catch {
    /* ignore */
  }
}

export function restart(): { ok: boolean; error?: string } {
  if (!lastCommand) return { ok: false, error: 'No command to restart' };
  if (proc) {
    stop();
    // Wait briefly for child to die; if not, force.
    const cmd = lastCommand;
    const t0 = Date.now();
    const tick = setInterval(() => {
      if (!proc) {
        clearInterval(tick);
        start(cmd);
      } else if (Date.now() - t0 > 2000) {
        clearInterval(tick);
        try {
          proc?.kill('SIGKILL');
        } catch {
          /* ignore */
        }
        start(cmd);
      }
    }, 80);
    return { ok: true };
  }
  return start(lastCommand);
}

export function killAll(): void {
  stop();
}

/* ------------------------------------------------------------------ *
 *  CodeSpace — self-coding workspace
 *  These helpers are what the new "Code Workspace" section calls when
 *  the user picks a language, gets a starter file, and hits Run.
 * ------------------------------------------------------------------ */

/**
 * Substitute the LanguageSpec.run placeholders (${file} / ${dir} / ${stem})
 * with the file's absolute path / containing directory / file-name stem.
 * Returns null when the language has no runnable command (HTML/CSS/JSON/YAML/MD/SQL).
 */
function buildRunCommand(spec: LanguageSpec, filePath: string): string | null {
  if (!spec.run) return null;
  const dir = dirname(filePath);
  const file = basename(filePath);
  const stem = file.replace(new RegExp(`\\.${spec.ext}$`, 'i'), '');
  return spec.run
    .replace(/\$\{file\}/g, filePath)
    .replace(/\$\{dir\}/g, dir)
    .replace(/\$\{stem\}/g, stem);
}

/**
 * Run a source file through its language's compiler/runtime. The renderer
 * passes an absolute path; we infer the language from the extension and
 * dispatch the right `compile && run` pipeline (gcc, g++, javac+java,
 * rustc, dotnet script, go run, python, node, npx tsx, php, kotlinc,
 * swift, dart, ruby, lua, bash, powershell).
 */
export function runFile(filePath: string): { ok: boolean; error?: string; command?: string } {
  if (!filePath) return { ok: false, error: 'No file path supplied' };
  const ext = extname(filePath).slice(1);
  const spec = languageByExt(ext);
  if (!spec) return { ok: false, error: `No language registered for .${ext}` };
  const cmd = buildRunCommand(spec, filePath);
  if (!cmd) {
    return {
      ok: false,
      error: `${spec.label} files don't run through a compiler — open them in the editor instead.`,
    };
  }
  const res = start(cmd);
  return { ...res, command: cmd };
}

/**
 * Create a new self-coding file inside the workspace's `codespace/` folder
 * (auto-created) with the language's starter template. Returns the absolute
 * path. If a file with that name already exists we append a numeric suffix
 * so users can stamp out hello-world #1, #2, #3 without losing earlier work.
 */
export async function createCodeFile(opts: {
  langId: string;
  fileName?: string;
}): Promise<{ ok: boolean; path?: string; error?: string }> {
  const root = getWorkspaceRoot();
  if (!root) return { ok: false, error: 'Open a folder first — CodeSpace files live inside your workspace.' };
  const spec = LANGUAGES.find((l) => l.id === opts.langId);
  if (!spec) return { ok: false, error: `Unknown language: ${opts.langId}` };
  const dir = join(root, 'codespace');
  try {
    await fsp.mkdir(dir, { recursive: true });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not create codespace folder' };
  }

  // Pick a non-colliding name: hello.py, hello.1.py, hello.2.py, ...
  const wanted = (opts.fileName || spec.starterFile).replace(/[\\/]/g, '_');
  const base = wanted.replace(new RegExp(`\\.${spec.ext}$`, 'i'), '');
  let candidate = join(dir, `${base}.${spec.ext}`);
  let n = 1;
  while (existsSync(candidate)) {
    candidate = join(dir, `${base}.${n}.${spec.ext}`);
    n++;
  }
  try {
    await fsp.writeFile(candidate, spec.template, 'utf8');
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not write starter file' };
  }
  return { ok: true, path: candidate };
}
