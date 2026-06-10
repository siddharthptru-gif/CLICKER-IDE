/**
 * Test Explorer service — PRD §4.2 / Phase 9. Detects the project's test
 * framework, discovers test files, runs them via the framework CLI, and parses
 * JSON results + coverage. AI test generation reuses the AI orchestrator.
 */
import { exec } from 'node:child_process';
import { promises as fs, existsSync, readFileSync } from 'node:fs';
import { join, relative, sep, extname } from 'node:path';
import { EventEmitter } from 'node:events';
import type {
  CoverageSummary,
  TestFramework,
  TestItem,
  TestRunResult,
  TestStatus,
} from '@clicker/shared';
import { getWorkspaceRoot } from '../fs/fsService';
import { complete } from '../ai/aiService';
import { applyEdit } from '../edits/checkpointService';
import { log } from '../output/output';

const emitter = new EventEmitter();
const TEST_RE = /\.(test|spec)\.[jt]sx?$/;
const IGNORE = new Set(['node_modules', '.git', 'dist', 'out', 'release', '.clicker', 'coverage']);

export function onTestEvent(
  cb: (e: { type: 'progress' | 'done'; result?: TestRunResult; message?: string }) => void,
): () => void {
  emitter.on('event', cb);
  return () => emitter.off('event', cb);
}

function pkg(): Record<string, any> | null {
  const root = getWorkspaceRoot();
  if (!root) return null;
  const p = join(root, 'package.json');
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

export function detect(): TestFramework {
  const p = pkg();
  if (!p) return 'unknown';
  const deps = { ...p.dependencies, ...p.devDependencies };
  if (deps.vitest) return 'vitest';
  if (deps.jest) return 'jest';
  if (deps['@playwright/test']) return 'playwright';
  if (deps.mocha) return 'mocha';
  return 'unknown';
}

export async function discover(): Promise<TestItem[]> {
  const root = getWorkspaceRoot();
  if (!root) return [];
  const files: string[] = [];
  const queue = [root];
  while (queue.length && files.length < 2000) {
    const dir = queue.shift()!;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        if (!IGNORE.has(e.name)) queue.push(join(dir, e.name));
      } else if (TEST_RE.test(e.name)) {
        files.push(join(dir, e.name));
      }
    }
  }
  return files.map((f) => ({
    id: f,
    label: f.split(/[\\/]/).pop() ?? f,
    file: f,
    relPath: relative(root, f).split(sep).join('/'),
    status: 'idle' as TestStatus,
  }));
}

function command(framework: TestFramework, file: string | undefined, coverage: boolean): string {
  const target = file ? `"${file}"` : '';
  const cov = coverage ? '--coverage' : '';
  switch (framework) {
    case 'vitest':
      return `npx vitest run --reporter=json ${cov} ${target}`.trim();
    case 'jest':
      return `npx jest --json ${cov} ${target}`.trim();
    case 'playwright':
      return `npx playwright test --reporter=json ${target}`.trim();
    case 'mocha':
      return `npx mocha --reporter json ${target || '"**/*.{test,spec}.js"'}`.trim();
    default:
      return 'npm test';
  }
}

function run(cmd: string): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const cwd = getWorkspaceRoot() ?? process.cwd();
    exec(cmd, { cwd, timeout: 300_000, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      resolve({ code: err ? ((err as { code?: number }).code ?? 1) : 0, stdout, stderr });
    });
  });
}

function extractJson(text: string): any | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

function readCoverage(): CoverageSummary | undefined {
  const root = getWorkspaceRoot();
  if (!root) return undefined;
  const p = join(root, 'coverage', 'coverage-summary.json');
  if (!existsSync(p)) return undefined;
  try {
    const data = JSON.parse(readFileSync(p, 'utf8'));
    const t = data.total ?? {};
    return {
      lines: t.lines?.pct ?? 0,
      statements: t.statements?.pct ?? 0,
      functions: t.functions?.pct ?? 0,
      branches: t.branches?.pct ?? 0,
    };
  } catch {
    return undefined;
  }
}

/** Parse the jest/vitest-compatible JSON result shape. */
function parseResults(json: any, root: string): { items: TestItem[]; passed: number; failed: number; skipped: number } {
  const items: TestItem[] = [];
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  for (const tr of json.testResults ?? []) {
    const file = tr.name ?? tr.testFilePath ?? 'unknown';
    const children: TestItem[] = (tr.assertionResults ?? []).map((a: any) => {
      const status: TestStatus =
        a.status === 'passed' ? 'passed' : a.status === 'failed' ? 'failed' : 'skipped';
      if (status === 'passed') passed++;
      else if (status === 'failed') failed++;
      else skipped++;
      return {
        id: `${file}::${a.title}`,
        label: a.fullName ?? a.title,
        file,
        relPath: relative(root, file).split(sep).join('/'),
        status,
        message: (a.failureMessages ?? []).join('\n').slice(0, 2000) || undefined,
        durationMs: a.duration,
      };
    });
    const fileStatus: TestStatus = children.some((c) => c.status === 'failed') ? 'failed' : 'passed';
    items.push({
      id: file,
      label: file.split(/[\\/]/).pop() ?? file,
      file,
      relPath: relative(root, file).split(sep).join('/'),
      status: fileStatus,
      children,
    });
  }
  return { items, passed, failed, skipped };
}

export async function runTests(file?: string, coverage = false): Promise<TestRunResult> {
  const root = getWorkspaceRoot();
  const framework = detect();
  emitter.emit('event', { type: 'progress', message: `Running ${framework} tests…` });
  const started = Date.now();
  const cmd = command(framework, file, coverage);
  const { stdout, stderr, code } = await run(cmd);
  const json = extractJson(stdout) ?? extractJson(stderr);
  let parsed = { items: [] as TestItem[], passed: 0, failed: 0, skipped: 0 };
  if (json && root) parsed = parseResults(json, root);

  const result: TestRunResult = {
    framework,
    passed: parsed.passed,
    failed: parsed.failed || (code !== 0 && parsed.items.length === 0 ? 1 : 0),
    skipped: parsed.skipped,
    durationMs: Date.now() - started,
    items: parsed.items,
    coverage: coverage ? readCoverage() : undefined,
    raw: (stdout + stderr).slice(0, 8000),
  };
  log('app', code === 0 ? 'info' : 'warn', `Tests: ${result.passed} passed, ${result.failed} failed`);
  emitter.emit('event', { type: 'done', result });
  return result;
}

export async function generateTests(file: string): Promise<{ ok: boolean; path?: string; error?: string }> {
  if (!existsSync(file)) return { ok: false, error: 'File not found' };
  const source = readFileSync(file, 'utf8');
  const framework = detect();
  const res = await complete({
    mode: 'testing',
    contextQuery: `tests for ${file}`,
    messages: [
      {
        role: 'user',
        content: `Write a thorough ${framework === 'unknown' ? 'vitest' : framework} test suite for this file. Return ONLY the test file content, no markdown fences.\n\nFile: ${file}\n\n${source}`,
      },
    ],
  });
  if (res.error) return { ok: false, error: res.error };
  const ext = extname(file);
  const testPath = file.slice(0, -ext.length) + `.test${ext}`;
  const content = res.text.replace(/^```\w*\n?/, '').replace(/```\s*$/, '');
  await applyEdit(testPath, content);
  return { ok: true, path: testPath };
}
