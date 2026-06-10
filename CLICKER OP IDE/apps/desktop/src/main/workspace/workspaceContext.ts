/**
 * Workspace inspection — PRD prompt §"PROJECT UNDERSTANDING".
 *
 * Walks the active workspace and infers framework, language(s), package manager,
 * entry points, and a top-level structure summary. Caches the result per
 * workspace root with a short TTL so repeated calls (one per AI request) are
 * cheap, but a folder change invalidates instantly.
 *
 * The result is consumed by:
 *   - aiService.buildMessages → injected as a system message so every model
 *     answers as an IDE agent, not a chatbot.
 *   - the renderer Workspace Overview dashboard (via IPC).
 */
import { promises as fs } from 'node:fs';
import { join, relative } from 'node:path';
import { getWorkspaceRoot } from '../fs/fsService';

export interface WorkspaceOverview {
  /** absolute workspace root, or null when no folder is open */
  root: string | null;
  /** human label */
  name: string;
  /** detected primary framework (React, Next.js, Electron, …) */
  framework: string;
  /** detected primary language */
  language: string;
  /** detected package/build manager (npm/pnpm/yarn/cargo/pip/maven/…) */
  packageManager: string;
  /** likely entry point file paths, relative to root */
  entryPoints: string[];
  /** count of source files (after ignore filters) */
  fileCount: number;
  /** total size in bytes of indexed sources (rough) */
  bytes: number;
  /** dependency names (top 12) */
  dependencies: string[];
  /** scripts available (npm scripts, cargo subcommands, …) */
  scripts: { name: string; command: string }[];
  /** first level of the file tree (folder names + a few files) */
  topLevel: { name: string; isDirectory: boolean }[];
  /** a compact text summary suitable for prompting an LLM */
  summary: string;
  /** when this was generated (ms epoch) */
  ranAt: number;
}

const IGNORED_DIRS = new Set([
  '.git', 'node_modules', '.clicker', 'out', 'dist', 'release', 'build',
  '.next', '.cache', 'coverage', '.venv', '__pycache__', 'target', 'vendor',
]);
const SRC_EXT = new Set([
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json',
  'css', 'scss', 'less', 'html', 'vue', 'svelte', 'astro',
  'py', 'rs', 'go', 'java', 'kt', 'swift', 'c', 'h', 'cpp', 'hpp', 'cs',
  'php', 'rb', 'sh', 'ps1', 'sql', 'md',
]);

let cache: { root: string; at: number; overview: WorkspaceOverview } | null = null;
const TTL_MS = 30_000;

export function invalidateOverview(): void {
  cache = null;
}

/** Force-resets the cache (called from fsService when folder changes). */
export function onWorkspaceChanged(): void {
  cache = null;
}

export async function getWorkspaceOverview(forceRefresh = false): Promise<WorkspaceOverview> {
  const root = getWorkspaceRoot();
  if (!root) {
    return emptyOverview();
  }
  const now = Date.now();
  if (!forceRefresh && cache && cache.root === root && now - cache.at < TTL_MS) {
    return cache.overview;
  }
  const overview = await inspect(root);
  cache = { root, at: now, overview };
  return overview;
}

function emptyOverview(): WorkspaceOverview {
  return {
    root: null,
    name: '',
    framework: 'unknown',
    language: 'unknown',
    packageManager: 'unknown',
    entryPoints: [],
    fileCount: 0,
    bytes: 0,
    dependencies: [],
    scripts: [],
    topLevel: [],
    summary: 'No workspace open.',
    ranAt: Date.now(),
  };
}

async function inspect(root: string): Promise<WorkspaceOverview> {
  const top = await readDirSafe(root);
  const topLevel = top
    .filter((e) => !IGNORED_DIRS.has(e.name) && !e.name.startsWith('.'))
    .map((e) => ({ name: e.name, isDirectory: e.isDirectory }));

  const pkg = await readJsonSafe(join(root, 'package.json'));
  const cargo = await readTextSafe(join(root, 'Cargo.toml'));
  const pyproj = await readTextSafe(join(root, 'pyproject.toml'));
  const requirements = await readTextSafe(join(root, 'requirements.txt'));
  const goMod = await readTextSafe(join(root, 'go.mod'));
  const pomXml = await readTextSafe(join(root, 'pom.xml'));
  const gradle = await readTextSafe(join(root, 'build.gradle')) ?? await readTextSafe(join(root, 'build.gradle.kts'));
  const csproj = top.find((e) => e.name.endsWith('.csproj') || e.name.endsWith('.sln'));

  const hasYarnLock = top.some((e) => e.name === 'yarn.lock');
  const hasPnpmLock = top.some((e) => e.name === 'pnpm-lock.yaml');
  const hasNpmLock = top.some((e) => e.name === 'package-lock.json');

  let framework = 'unknown';
  let language = 'unknown';
  let packageManager = 'unknown';
  let dependencies: string[] = [];
  const scripts: { name: string; command: string }[] = [];
  const entryPoints: string[] = [];

  if (pkg && typeof pkg === 'object') {
    const p = pkg as Record<string, unknown>;
    const deps = { ...(p.dependencies as object ?? {}), ...(p.devDependencies as object ?? {}) } as Record<string, string>;
    dependencies = Object.keys(deps);
    if (p.scripts && typeof p.scripts === 'object') {
      for (const [k, v] of Object.entries(p.scripts as Record<string, string>)) {
        scripts.push({ name: k, command: v });
      }
    }
    language = top.some((e) => e.name === 'tsconfig.json') ? 'TypeScript' : 'JavaScript';
    packageManager = hasPnpmLock ? 'pnpm' : hasYarnLock ? 'yarn' : hasNpmLock ? 'npm' : 'npm';
    if (deps['next']) framework = 'Next.js';
    else if (deps['nuxt']) framework = 'Nuxt';
    else if (deps['electron']) framework = 'Electron';
    else if (deps['react'] && deps['react-native']) framework = 'React Native';
    else if (deps['react']) framework = 'React';
    else if (deps['vue']) framework = 'Vue';
    else if (deps['svelte']) framework = 'Svelte';
    else if (deps['@angular/core']) framework = 'Angular';
    else if (deps['express'] || deps['fastify'] || deps['koa']) framework = 'Node.js (server)';
    else if (deps['vite']) framework = 'Vite';
    else framework = 'Node.js';
    if (typeof p.main === 'string') entryPoints.push(p.main);
    if (typeof p.module === 'string') entryPoints.push(p.module);
  } else if (cargo) {
    framework = 'Rust / Cargo';
    language = 'Rust';
    packageManager = 'cargo';
    dependencies = parseCargoDeps(cargo);
    if (top.some((e) => e.name === 'src')) entryPoints.push('src/main.rs', 'src/lib.rs');
  } else if (pyproj || requirements) {
    framework = pyproj ? 'Python (pyproject)' : 'Python';
    language = 'Python';
    packageManager = pyproj?.includes('[tool.poetry]') ? 'poetry' : 'pip';
    dependencies = pyproj ? parsePyprojectDeps(pyproj) : (requirements ?? '').split(/\r?\n/).map((s) => s.split(/[<>=!]/)[0].trim()).filter(Boolean);
  } else if (goMod) {
    framework = 'Go';
    language = 'Go';
    packageManager = 'go-mod';
    dependencies = parseGoModDeps(goMod);
    entryPoints.push('main.go');
  } else if (pomXml || gradle) {
    framework = pomXml ? 'Java (Maven)' : 'Java/Kotlin (Gradle)';
    language = pomXml ? 'Java' : 'Java/Kotlin';
    packageManager = pomXml ? 'maven' : 'gradle';
  } else if (csproj) {
    framework = '.NET';
    language = 'C#';
    packageManager = 'dotnet';
    entryPoints.push('Program.cs');
  }

  // Always probe a few common entry points by hand.
  const entryCandidates = [
    'src/main.ts', 'src/main.tsx', 'src/index.ts', 'src/index.tsx',
    'src/main.js', 'src/index.js', 'src/App.tsx', 'src/App.jsx',
    'index.html', 'pages/_app.tsx', 'app/page.tsx', 'app/layout.tsx',
    'main.py', 'app.py', 'manage.py', 'src/lib.rs', 'src/main.rs', 'main.go',
  ];
  for (const c of entryCandidates) {
    if (await exists(join(root, c))) entryPoints.push(c);
  }

  const stats = await countFiles(root);

  const summary = buildSummary({
    name: basenameSafe(root),
    framework,
    language,
    packageManager,
    fileCount: stats.files,
    bytes: stats.bytes,
    dependencies: dependencies.slice(0, 12),
    entryPoints: dedupe(entryPoints).slice(0, 4),
    scripts: scripts.slice(0, 6),
    topLevel,
  });

  return {
    root,
    name: basenameSafe(root),
    framework,
    language,
    packageManager,
    entryPoints: dedupe(entryPoints).slice(0, 8),
    fileCount: stats.files,
    bytes: stats.bytes,
    dependencies: dedupe(dependencies),
    scripts,
    topLevel,
    summary,
    ranAt: Date.now(),
  };
}

function buildSummary(o: {
  name: string; framework: string; language: string; packageManager: string;
  fileCount: number; bytes: number; dependencies: string[]; entryPoints: string[];
  scripts: { name: string; command: string }[]; topLevel: { name: string; isDirectory: boolean }[];
}): string {
  const lines = [
    `Project: ${o.name}`,
    `Framework: ${o.framework} · Language: ${o.language} · Package manager: ${o.packageManager}`,
    `Files: ${o.fileCount} · Size: ${(o.bytes / 1024 / 1024).toFixed(1)} MB`,
  ];
  if (o.entryPoints.length) lines.push(`Entry: ${o.entryPoints.join(', ')}`);
  if (o.dependencies.length) lines.push(`Top dependencies: ${o.dependencies.join(', ')}`);
  if (o.scripts.length) lines.push(`Scripts: ${o.scripts.map((s) => s.name).join(', ')}`);
  const dirs = o.topLevel.filter((e) => e.isDirectory).slice(0, 12).map((e) => e.name);
  if (dirs.length) lines.push(`Top-level dirs: ${dirs.join(', ')}`);
  return lines.join('\n');
}

async function countFiles(root: string): Promise<{ files: number; bytes: number }> {
  let files = 0;
  let bytes = 0;
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop()!;
    let entries: { name: string; isDirectory: boolean }[];
    try {
      entries = await readDirSafe(dir);
    } catch {
      continue;
    }
    for (const e of entries) {
      if (IGNORED_DIRS.has(e.name)) continue;
      const p = join(dir, e.name);
      if (e.isDirectory) {
        stack.push(p);
      } else {
        const ext = e.name.split('.').pop()?.toLowerCase() ?? '';
        if (!SRC_EXT.has(ext)) continue;
        try {
          const st = await fs.stat(p);
          files++;
          bytes += st.size;
          if (files >= 20_000) return { files, bytes };
        } catch {
          /* skip */
        }
      }
    }
  }
  return { files, bytes };
}

async function readDirSafe(dir: string): Promise<{ name: string; isDirectory: boolean }[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries.map((e) => ({ name: e.name, isDirectory: e.isDirectory() }));
  } catch {
    return [];
  }
}

async function readJsonSafe(path: string): Promise<unknown> {
  try {
    const text = await fs.readFile(path, 'utf8');
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function readTextSafe(path: string): Promise<string | null> {
  try {
    return await fs.readFile(path, 'utf8');
  } catch {
    return null;
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await fs.stat(path);
    return true;
  } catch {
    return false;
  }
}

function basenameSafe(p: string): string {
  const norm = p.replace(/[\\/]+$/, '');
  const i = Math.max(norm.lastIndexOf('/'), norm.lastIndexOf('\\'));
  return i >= 0 ? norm.slice(i + 1) : norm;
}

function dedupe<T>(arr: T[]): T[] {
  return [...new Set(arr)];
}

function parseCargoDeps(toml: string): string[] {
  const out: string[] = [];
  let inDeps = false;
  for (const raw of toml.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('[')) { inDeps = /^\[(dev-|build-)?dependencies\]/.test(line); continue; }
    if (!inDeps) continue;
    const m = /^([A-Za-z0-9_\-]+)\s*=/.exec(line);
    if (m) out.push(m[1]);
  }
  return out;
}

function parsePyprojectDeps(toml: string): string[] {
  const out: string[] = [];
  const inline = /dependencies\s*=\s*\[([^\]]+)\]/s.exec(toml);
  if (inline) {
    for (const m of inline[1].matchAll(/"([^"]+)"/g)) out.push(m[1].split(/[<>=!~]/)[0].trim());
  }
  // Poetry style
  let inPoetry = false;
  for (const raw of toml.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('[')) { inPoetry = /^\[tool\.poetry\.dependencies\]/.test(line); continue; }
    if (!inPoetry) continue;
    const m = /^([A-Za-z0-9_\-.]+)\s*=/.exec(line);
    if (m && m[1] !== 'python') out.push(m[1]);
  }
  return out;
}

function parseGoModDeps(text: string): string[] {
  const out: string[] = [];
  let inBlock = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('require (')) { inBlock = true; continue; }
    if (inBlock && line === ')') { inBlock = false; continue; }
    const m = inBlock ? /^([^\s]+)\s/.exec(line) : /^require\s+([^\s]+)/.exec(line);
    if (m) out.push(m[1]);
  }
  return out;
}

/** Compact text snippet suitable as a system message (≤ 600 chars). */
export function workspaceContextPromptBlock(o: WorkspaceOverview): string {
  if (!o.root) return '';
  const dirs = o.topLevel.filter((e) => e.isDirectory).slice(0, 8).map((e) => e.name).join(', ');
  const deps = o.dependencies.slice(0, 8).join(', ');
  const entries = o.entryPoints.slice(0, 3).join(', ');
  return [
    `Active workspace: ${o.name} (${o.root})`,
    `Framework: ${o.framework} · Language: ${o.language} · Package manager: ${o.packageManager}`,
    `Files: ${o.fileCount} · Top dirs: ${dirs || '(none)'}`,
    deps ? `Deps: ${deps}` : '',
    entries ? `Entry: ${entries}` : '',
  ].filter(Boolean).join('\n');
}

/** Used by the agent loop to reconstruct a workspace-relative path safely. */
export function relPathFrom(root: string, abs: string): string {
  return relative(root, abs).split('\\').join('/');
}
