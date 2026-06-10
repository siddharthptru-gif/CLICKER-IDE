/**
 * Index & Context engine — PRD §12.2 (Phase 4).
 *
 * NOTE: ADR-2's native Rust sidecar is deferred; this is a build-safe TypeScript
 * implementation that runs in the main process. It provides:
 *   - incremental file walk + content hashing (skip unchanged files)
 *   - line chunking + heuristic symbol extraction (tree-sitter deferred)
 *   - hybrid retrieval: BM25-style lexical line search + a dependency-free
 *     hashing/TF-IDF "semantic" vector cosine (true model embeddings arrive with
 *     provider integration in Phase 5)
 *   - context assembly with ranking + token budgeting
 * Persisted to userData/index/<workspaceHash>.json for incremental reuse.
 */
import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { promises as fs, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import type {
  ContextBundle,
  IndexProgress,
  IndexStatus,
  SearchMatch,
  SearchOptions,
  SymbolInfo,
} from '@clicker/shared';
import { getWorkspaceRoot } from '../fs/fsService';
import { getSettings } from '../settings/settingsService';
import { log } from '../output/output';

const EMB_DIM = 256;
const CHUNK_LINES = 40;
const CHUNK_OVERLAP = 8;
const MAX_FILE_BYTES = 1_000_000;
const MAX_FILES = 20_000;

const IGNORED_DIRS = new Set([
  '.git', 'node_modules', '.clicker', 'out', 'dist', 'release', 'build',
  '.next', '.cache', 'coverage', '.venv', '__pycache__', 'target', 'vendor',
]);
const TEXT_EXT = new Set([
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json', 'css', 'scss', 'less', 'html',
  'md', 'py', 'rs', 'go', 'java', 'c', 'h', 'cpp', 'hpp', 'cs', 'php', 'rb', 'sh',
  'ps1', 'yml', 'yaml', 'toml', 'ini', 'xml', 'sql', 'vue', 'svelte', 'kt', 'swift',
  'txt', 'config', 'env',
]);

interface Chunk {
  id: number;
  filePath: string;
  relPath: string;
  startLine: number;
  endLine: number;
  text: string;
  vec: Float32Array;
}

interface FileRec {
  relPath: string;
  hash: string;
  chunkIds: number[];
}

interface IndexData {
  workspaceRoot: string;
  files: Map<string, FileRec>;
  chunks: Map<number, Chunk>;
  symbols: SymbolInfo[];
  df: Map<string, number>; // document frequency per term (chunk-level)
  chunkCount: number;
  nextChunkId: number;
}

const emitter = new EventEmitter();

let data: IndexData | null = null;
let status: IndexStatus = {
  phase: 'idle',
  files: 0,
  chunks: 0,
  symbols: 0,
  indexedFiles: 0,
  workspaceRoot: null,
  updatedAt: 0,
};
let building = false;

export function onIndexProgress(cb: (p: IndexProgress) => void): () => void {
  emitter.on('progress', cb);
  return () => emitter.off('progress', cb);
}

function progress(p: IndexProgress): void {
  emitter.emit('progress', p);
}

export function getIndexStatus(): IndexStatus {
  return status;
}

/* ------------------------------------------------------------------ *
 *  Tokenization + embeddings
 * ------------------------------------------------------------------ */

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z_][a-z0-9_]{1,}/gi) ?? []).map((t) => t.toLowerCase());
}

function hashToken(token: string): number {
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % EMB_DIM;
}

function embed(tokens: string[], df: Map<string, number>, totalDocs: number): Float32Array {
  const vec = new Float32Array(EMB_DIM);
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  for (const [term, count] of tf) {
    const idf = Math.log(1 + totalDocs / (1 + (df.get(term) ?? 0)));
    vec[hashToken(term)] += count * idf;
  }
  // L2 normalize
  let norm = 0;
  for (let i = 0; i < EMB_DIM; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < EMB_DIM; i++) vec[i] /= norm;
  return vec;
}

function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < EMB_DIM; i++) dot += a[i] * b[i];
  return dot;
}

/* ------------------------------------------------------------------ *
 *  Symbol extraction (heuristic)
 * ------------------------------------------------------------------ */

const SYMBOL_PATTERNS: { kind: string; re: RegExp }[] = [
  { kind: 'class', re: /\b(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/ },
  { kind: 'interface', re: /\b(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/ },
  { kind: 'type', re: /\b(?:export\s+)?type\s+([A-Za-z_$][\w$]*)/ },
  { kind: 'enum', re: /\b(?:export\s+)?enum\s+([A-Za-z_$][\w$]*)/ },
  { kind: 'function', re: /\b(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/ },
  { kind: 'const', re: /\b(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/ },
  { kind: 'def', re: /^\s*def\s+([A-Za-z_][\w]*)/ },
  { kind: 'struct', re: /\b(?:pub\s+)?(?:struct|trait|impl)\s+([A-Za-z_][\w]*)/ },
];

function extractSymbols(relPath: string, lines: string[]): SymbolInfo[] {
  const out: SymbolInfo[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 400) continue;
    for (const { kind, re } of SYMBOL_PATTERNS) {
      const m = re.exec(line);
      if (m) {
        out.push({ name: m[1], kind, relPath, line: i + 1 });
        break;
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ *
 *  Walk + build
 * ------------------------------------------------------------------ */

function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

async function walk(root: string): Promise<string[]> {
  const cap = Math.max(100, getSettings().performance.maxIndexFiles || MAX_FILES);
  const out: string[] = [];
  const queue: string[] = [root];
  while (queue.length && out.length < cap) {
    const dir = queue.shift()!;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const full = join(dir, e.name);
      if (e.isDirectory()) {
        if (!IGNORED_DIRS.has(e.name)) queue.push(full);
      } else if (TEXT_EXT.has(extOf(e.name)) || !e.name.includes('.')) {
        out.push(full);
        if (out.length >= cap) break;
      }
    }
  }
  return out;
}

function indexDir(): string {
  const dir = join(app.getPath('userData'), 'index');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

function persistPath(root: string): string {
  const h = createHash('sha1').update(root).digest('hex').slice(0, 16);
  return join(indexDir(), `${h}.json`);
}

function chunkLines(lines: string[]): { start: number; end: number; text: string }[] {
  const chunks: { start: number; end: number; text: string }[] = [];
  for (let i = 0; i < lines.length; i += CHUNK_LINES - CHUNK_OVERLAP) {
    const end = Math.min(i + CHUNK_LINES, lines.length);
    chunks.push({ start: i + 1, end, text: lines.slice(i, end).join('\n') });
    if (end >= lines.length) break;
  }
  return chunks;
}

export async function buildIndex(force = false): Promise<IndexStatus> {
  const root = getWorkspaceRoot();
  if (!root) {
    status = { ...status, phase: 'error', error: 'No workspace is open', workspaceRoot: null };
    return status;
  }
  if (building) return status;
  building = true;

  try {
    if (force || !data || data.workspaceRoot !== root) {
      data = loadPersisted(root) ?? newIndexData(root);
    }
    const d = data;

    status = { ...status, phase: 'walking', workspaceRoot: root };
    progress({ phase: 'walking', processed: 0, total: 0 });
    const allFiles = await walk(root);

    status = { ...status, phase: 'parsing', files: allFiles.length };
    let processed = 0;
    let indexedFiles = 0;
    const seen = new Set<string>();

    // First pass: parse + chunk changed files (df accumulated on the fly).
    for (const filePath of allFiles) {
      const rel = relative(root, filePath).split(sep).join('/');
      seen.add(rel);
      processed++;
      if (processed % 50 === 0 || processed === allFiles.length) {
        progress({ phase: 'parsing', processed, total: allFiles.length, current: rel });
      }
      try {
        const stat = await fs.stat(filePath);
        if (stat.size > MAX_FILE_BYTES) continue;
        const buf = await fs.readFile(filePath);
        if (buf.includes(0)) continue; // binary
        const content = buf.toString('utf8');
        const hash = createHash('sha1').update(content).digest('hex');

        const prev = d.files.get(rel);
        if (prev && prev.hash === hash && !force) continue; // unchanged

        // Remove old chunks/df for this file before re-adding.
        if (prev) removeFile(d, prev);

        const lines = content.split('\n');
        const fileChunks = chunkLines(lines);
        const chunkIds: number[] = [];
        for (const c of fileChunks) {
          const id = d.nextChunkId++;
          const tokens = tokenize(c.text);
          const uniqueTerms = new Set(tokens);
          for (const term of uniqueTerms) d.df.set(term, (d.df.get(term) ?? 0) + 1);
          // Embedding computed in second pass (needs final df); store text now.
          d.chunks.set(id, {
            id,
            filePath,
            relPath: rel,
            startLine: c.start,
            endLine: c.end,
            text: c.text,
            vec: new Float32Array(EMB_DIM),
          });
          chunkIds.push(id);
        }
        // Symbols
        d.symbols = d.symbols.filter((s) => s.relPath !== rel);
        d.symbols.push(...extractSymbols(rel, lines));
        d.files.set(rel, { relPath: rel, hash, chunkIds });
        indexedFiles++;
      } catch {
        /* skip unreadable file */
      }
    }

    // Drop files that no longer exist.
    for (const [rel, rec] of [...d.files]) {
      if (!seen.has(rel)) {
        removeFile(d, rec);
        d.files.delete(rel);
      }
    }

    // Second pass: (re)compute embeddings with final df.
    status = { ...status, phase: 'embedding' };
    const totalDocs = d.chunks.size || 1;
    let embProcessed = 0;
    for (const chunk of d.chunks.values()) {
      chunk.vec = embed(tokenize(chunk.text), d.df, totalDocs);
      embProcessed++;
      if (embProcessed % 200 === 0) {
        progress({ phase: 'embedding', processed: embProcessed, total: d.chunks.size });
      }
    }

    d.chunkCount = d.chunks.size;
    persist(d);

    status = {
      phase: 'ready',
      files: d.files.size,
      chunks: d.chunks.size,
      symbols: d.symbols.length,
      indexedFiles,
      workspaceRoot: root,
      updatedAt: Date.now(),
    };
    progress({ phase: 'ready', processed: d.files.size, total: d.files.size });
    log('indexer', 'info', `Indexed ${d.files.size} files, ${d.chunks.size} chunks, ${d.symbols.length} symbols`);
    return status;
  } catch (err) {
    status = { ...status, phase: 'error', error: err instanceof Error ? err.message : String(err) };
    log('indexer', 'error', status.error ?? 'index failed');
    return status;
  } finally {
    building = false;
  }
}

function removeFile(d: IndexData, rec: FileRec): void {
  for (const id of rec.chunkIds) {
    const chunk = d.chunks.get(id);
    if (chunk) {
      for (const term of new Set(tokenize(chunk.text))) {
        const cur = d.df.get(term);
        if (cur !== undefined) {
          if (cur <= 1) d.df.delete(term);
          else d.df.set(term, cur - 1);
        }
      }
      d.chunks.delete(id);
    }
  }
}

function newIndexData(root: string): IndexData {
  return {
    workspaceRoot: root,
    files: new Map(),
    chunks: new Map(),
    symbols: [],
    df: new Map(),
    chunkCount: 0,
    nextChunkId: 1,
  };
}

/* ------------------------------------------------------------------ *
 *  Search
 * ------------------------------------------------------------------ */

export async function search(query: string, opts: SearchOptions = {}): Promise<SearchMatch[]> {
  const q = query.trim();
  if (!q || !data) return [];
  const limit = opts.limit ?? 50;
  const wantSemantic = opts.semantic ?? false;
  const wantLexical = opts.lexical ?? !wantSemantic;

  const results: SearchMatch[] = [];

  if (wantLexical) results.push(...(await lexicalSearch(q, opts, limit)));
  if (wantSemantic) results.push(...semanticSearch(q, limit));

  // Merge duplicates (same file+line region), keep best score.
  const merged = new Map<string, SearchMatch>();
  for (const m of results) {
    const key = `${m.relPath}:${m.startLine}`;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, m);
    } else {
      existing.score = Math.max(existing.score, m.score);
      existing.via = existing.via === m.via ? existing.via : 'hybrid';
    }
  }
  return [...merged.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

async function lexicalSearch(
  q: string,
  opts: SearchOptions,
  limit: number,
): Promise<SearchMatch[]> {
  if (!data) return [];
  const matches: SearchMatch[] = [];
  let matcher: (line: string) => number;
  if (opts.regex) {
    let re: RegExp;
    try {
      re = new RegExp(q, opts.caseSensitive ? 'g' : 'gi');
    } catch {
      return [];
    }
    matcher = (line) => (re.test(line) ? 1 : -1);
  } else {
    const needle = opts.caseSensitive ? q : q.toLowerCase();
    matcher = (line) => {
      const hay = opts.caseSensitive ? line : line.toLowerCase();
      return hay.indexOf(needle);
    };
  }

  for (const rec of data.files.values()) {
    if (matches.length >= limit * 4) break;
    const filePath = join(data.workspaceRoot, rec.relPath.split('/').join(sep));
    let content: string;
    try {
      content = readFileSync(filePath, 'utf8');
    } catch {
      continue;
    }
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const hit = matcher(lines[i]);
      if (hit >= 0 && hit !== -1) {
        matches.push({
          filePath,
          relPath: rec.relPath,
          startLine: i + 1,
          endLine: i + 1,
          snippet: lines[i].trim().slice(0, 240),
          score: 1 + (opts.regex ? 0 : 1 / (1 + hit)),
          via: 'lexical',
        });
      }
    }
  }
  return matches.slice(0, limit * 2);
}

function semanticSearch(q: string, limit: number): SearchMatch[] {
  if (!data) return [];
  const totalDocs = data.chunks.size || 1;
  const qv = embed(tokenize(q), data.df, totalDocs);
  const scored: SearchMatch[] = [];
  for (const chunk of data.chunks.values()) {
    const score = cosine(qv, chunk.vec);
    if (score <= 0.02) continue;
    const firstLine = chunk.text.split('\n').find((l) => l.trim().length > 0) ?? '';
    scored.push({
      filePath: chunk.filePath,
      relPath: chunk.relPath,
      startLine: chunk.startLine,
      endLine: chunk.endLine,
      snippet: firstLine.trim().slice(0, 240),
      score,
      via: 'semantic',
    });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function searchSymbols(query: string, limit = 50): SymbolInfo[] {
  if (!data) return [];
  const q = query.trim().toLowerCase();
  if (!q) return data.symbols.slice(0, limit);
  return data.symbols
    .filter((s) => s.name.toLowerCase().includes(q))
    .slice(0, limit);
}

/* ------------------------------------------------------------------ *
 *  Context assembly (PRD §12.2 / §14.2)
 * ------------------------------------------------------------------ */

export async function assembleContext(query: string, tokenBudget = 4000): Promise<ContextBundle> {
  const semantic = data ? semanticSearch(query, 20) : [];
  const lexical = await lexicalSearch(query, {}, 20);
  const all = [...semantic, ...lexical].sort((a, b) => b.score - a.score);

  const picked: SearchMatch[] = [];
  let tokens = 0;
  const seen = new Set<string>();
  for (const m of all) {
    const key = `${m.relPath}:${m.startLine}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const est = Math.ceil(m.snippet.length / 4) + 8;
    if (tokens + est > tokenBudget) break;
    tokens += est;
    picked.push(m);
  }

  const symbols = searchSymbols(query, 12);
  return { query, matches: picked, symbols, tokenEstimate: tokens };
}

/* ------------------------------------------------------------------ *
 *  Persistence
 * ------------------------------------------------------------------ */

interface Serialized {
  workspaceRoot: string;
  nextChunkId: number;
  df: [string, number][];
  symbols: SymbolInfo[];
  files: FileRec[];
  chunks: {
    id: number;
    filePath: string;
    relPath: string;
    startLine: number;
    endLine: number;
    text: string;
    vec: number[];
  }[];
}

function persist(d: IndexData): void {
  try {
    const ser: Serialized = {
      workspaceRoot: d.workspaceRoot,
      nextChunkId: d.nextChunkId,
      df: [...d.df],
      symbols: d.symbols,
      files: [...d.files.values()],
      chunks: [...d.chunks.values()].map((c) => ({
        id: c.id,
        filePath: c.filePath,
        relPath: c.relPath,
        startLine: c.startLine,
        endLine: c.endLine,
        text: c.text,
        vec: Array.from(c.vec),
      })),
    };
    writeFileSync(persistPath(d.workspaceRoot), JSON.stringify(ser));
  } catch {
    /* persistence is best-effort */
  }
}

function loadPersisted(root: string): IndexData | null {
  const p = persistPath(root);
  if (!existsSync(p)) return null;
  try {
    const ser = JSON.parse(readFileSync(p, 'utf8')) as Serialized;
    if (ser.workspaceRoot !== root) return null;
    const d = newIndexData(root);
    d.nextChunkId = ser.nextChunkId;
    d.df = new Map(ser.df);
    d.symbols = ser.symbols;
    for (const f of ser.files) d.files.set(f.relPath, f);
    for (const c of ser.chunks) {
      d.chunks.set(c.id, { ...c, vec: Float32Array.from(c.vec) });
    }
    d.chunkCount = d.chunks.size;
    status = {
      phase: 'ready',
      files: d.files.size,
      chunks: d.chunks.size,
      symbols: d.symbols.length,
      indexedFiles: d.files.size,
      workspaceRoot: root,
      updatedAt: Date.now(),
    };
    return d;
  } catch {
    return null;
  }
}

/** Called when the workspace changes; reset and optionally autoload. */
export function onWorkspaceChanged(root: string | null): void {
  if (!root) {
    data = null;
    status = { phase: 'idle', files: 0, chunks: 0, symbols: 0, indexedFiles: 0, workspaceRoot: null, updatedAt: 0 };
    return;
  }
  const loaded = loadPersisted(root);
  data = loaded;
  if (!loaded) {
    status = { phase: 'idle', files: 0, chunks: 0, symbols: 0, indexedFiles: 0, workspaceRoot: root, updatedAt: 0 };
  }
}
