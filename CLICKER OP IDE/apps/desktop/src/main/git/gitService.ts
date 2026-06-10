/**
 * Git service — PRD §6.20 / FR-TGE-2. Backed by the `git` CLI (no native deps).
 * All operations run in the current workspace root.
 */
import { execFile } from 'node:child_process';
import type {
  GitBranch,
  GitCommit,
  GitFileChange,
  GitFileState,
  GitStatus,
  SimpleResult,
} from '@clicker/shared';
import { getWorkspaceRoot } from '../fs/fsService';
import { log } from '../output/output';

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function run(args: string[]): Promise<RunResult> {
  return new Promise((resolve) => {
    const cwd = getWorkspaceRoot();
    if (!cwd) {
      resolve({ code: 1, stdout: '', stderr: 'No workspace is open' });
      return;
    }
    execFile('git', args, { cwd, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ code: err ? ((err as { code?: number }).code ?? 1) : 0, stdout, stderr });
    });
  });
}

export async function isRepo(): Promise<boolean> {
  const r = await run(['rev-parse', '--is-inside-work-tree']);
  return r.code === 0 && r.stdout.trim() === 'true';
}

function mapState(code: string): GitFileState {
  if (code === '?') return 'untracked';
  if (code === 'A') return 'added';
  if (code === 'D') return 'deleted';
  if (code === 'R') return 'renamed';
  if (code === 'U') return 'conflict';
  return 'modified';
}

export async function status(): Promise<GitStatus> {
  if (!(await isRepo())) {
    return { isRepo: false, branch: null, ahead: 0, behind: 0, changes: [] };
  }
  const r = await run(['status', '--porcelain=v1', '--branch']);
  const lines = r.stdout.split('\n').filter(Boolean);
  let branch: string | null = null;
  let ahead = 0;
  let behind = 0;
  const changes: GitFileChange[] = [];

  for (const line of lines) {
    if (line.startsWith('##')) {
      const head = line.slice(3);
      branch = head.split('...')[0].split(' ')[0];
      const aheadMatch = head.match(/ahead (\d+)/);
      const behindMatch = head.match(/behind (\d+)/);
      if (aheadMatch) ahead = Number(aheadMatch[1]);
      if (behindMatch) behind = Number(behindMatch[1]);
      continue;
    }
    const x = line[0];
    const y = line[1];
    let path = line.slice(3);
    if (path.includes(' -> ')) path = path.split(' -> ')[1];
    if (x === '?' && y === '?') {
      changes.push({ path, state: 'untracked', staged: false });
      continue;
    }
    if (x !== ' ' && x !== '?') {
      changes.push({ path, state: mapState(x), staged: true });
    }
    if (y !== ' ' && y !== '?') {
      changes.push({ path, state: mapState(y), staged: false });
    }
  }

  return { isRepo: true, branch, ahead, behind, changes };
}

export async function stage(paths: string[]): Promise<void> {
  if (paths.length) await run(['add', '--', ...paths]);
}

export async function unstage(paths: string[]): Promise<void> {
  if (paths.length) await run(['reset', '-q', 'HEAD', '--', ...paths]);
}

export async function discard(paths: string[]): Promise<void> {
  if (paths.length) await run(['checkout', '--', ...paths]);
}

export async function commit(message: string): Promise<SimpleResult> {
  if (!message.trim()) return { ok: false, error: 'Commit message is empty' };
  const r = await run(['commit', '-m', message]);
  if (r.code === 0) {
    log('git', 'info', `Committed: ${message.split('\n')[0]}`);
    return { ok: true };
  }
  return { ok: false, error: (r.stderr || r.stdout).trim() };
}

export async function push(): Promise<SimpleResult> {
  const r = await run(['push']);
  if (r.code === 0) {
    log('git', 'info', 'Pushed to remote');
    return { ok: true };
  }
  return { ok: false, error: (r.stderr || r.stdout).trim() };
}

export async function pull(): Promise<SimpleResult> {
  const r = await run(['pull', '--ff-only']);
  if (r.code === 0) return { ok: true };
  return { ok: false, error: (r.stderr || r.stdout).trim() };
}

export async function branches(): Promise<GitBranch[]> {
  const r = await run(['branch', '-a', '--no-color']);
  return r.stdout
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const current = l.startsWith('*');
      const name = l.replace(/^\*\s*/, '').trim();
      return { name, current, remote: name.startsWith('remotes/') };
    });
}

export async function checkout(branch: string): Promise<SimpleResult> {
  const r = await run(['checkout', branch.replace(/^remotes\/[^/]+\//, '')]);
  if (r.code === 0) return { ok: true };
  return { ok: false, error: (r.stderr || r.stdout).trim() };
}

export async function createBranch(name: string): Promise<SimpleResult> {
  const r = await run(['checkout', '-b', name]);
  if (r.code === 0) {
    log('git', 'info', `Created branch ${name}`);
    return { ok: true };
  }
  return { ok: false, error: (r.stderr || r.stdout).trim() };
}

const LOG_SEP = '\x1f';
const LOG_FMT = ['%H', '%h', '%an', '%at', '%s', '%D'].join(LOG_SEP);

export async function logCommits(limit = 100): Promise<GitCommit[]> {
  const r = await run(['log', `-n${limit}`, '--no-color', `--pretty=format:${LOG_FMT}`]);
  if (r.code !== 0) return [];
  return r.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash, shortHash, author, at, subject, refs] = line.split(LOG_SEP);
      return {
        hash,
        shortHash,
        author,
        date: Number(at) * 1000,
        subject,
        refs: refs ?? '',
      };
    });
}

export async function diff(path: string, staged: boolean): Promise<string> {
  const args = ['diff', '--no-color'];
  if (staged) args.push('--cached');
  args.push('--', path);
  const r = await run(args);
  return r.stdout;
}

/**
 * Heuristic commit-message generator (AI version arrives in Phase 5). Produces a
 * conventional-commit-style summary from the staged name-status.
 */
export async function generateCommitMessage(): Promise<string> {
  const r = await run(['diff', '--cached', '--name-status']);
  const entries = r.stdout.split('\n').filter(Boolean);
  if (!entries.length) return '';
  const added: string[] = [];
  const modified: string[] = [];
  const deleted: string[] = [];
  for (const e of entries) {
    const [code, file] = e.split('\t');
    if (code.startsWith('A')) added.push(file);
    else if (code.startsWith('D')) deleted.push(file);
    else modified.push(file);
  }
  const parts: string[] = [];
  if (added.length) parts.push(`add ${added.length} file${added.length > 1 ? 's' : ''}`);
  if (modified.length) parts.push(`update ${modified.length} file${modified.length > 1 ? 's' : ''}`);
  if (deleted.length) parts.push(`remove ${deleted.length} file${deleted.length > 1 ? 's' : ''}`);
  const verb = added.length && !modified.length && !deleted.length ? 'feat' : 'chore';
  const all = [...added, ...modified, ...deleted];
  const scope = commonScope(all);
  const summary = parts.join(', ');
  const body = all.slice(0, 10).map((f) => `- ${f}`).join('\n');
  return `${verb}${scope ? `(${scope})` : ''}: ${summary}\n\n${body}`;
}

function commonScope(files: string[]): string {
  if (files.length === 0) return '';
  const dirs = files.map((f) => f.split('/')[0]);
  const first = dirs[0];
  return dirs.every((d) => d === first) && files.length > 1 ? first : '';
}
