/**
 * Indexer benchmark harness (PRD §5 — 10M LOC target, §20 Phase 12).
 * Walks a directory the same way the indexer does and reports throughput.
 * Standalone Node — does not launch the app.
 *
 *   node apps/desktop/scripts/bench-index.mjs <dir>
 */
import { promises as fs } from 'node:fs';
import { join, extname } from 'node:path';

const IGNORE = new Set(['.git', 'node_modules', '.clicker', 'out', 'dist', 'release', 'build', '.next', 'coverage', 'target']);
const TEXT = new Set(['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json', 'css', 'scss', 'html', 'md', 'py', 'rs', 'go', 'java', 'c', 'cpp', 'cs', 'php', 'rb', 'sh', 'yml', 'yaml', 'sql']);

const root = process.argv[2] ?? process.cwd();

async function walk(dir) {
  let files = 0;
  let bytes = 0;
  let lines = 0;
  const queue = [dir];
  while (queue.length) {
    const d = queue.shift();
    let entries;
    try {
      entries = await fs.readdir(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const full = join(d, e.name);
      if (e.isDirectory()) {
        if (!IGNORE.has(e.name)) queue.push(full);
      } else if (TEXT.has(extname(e.name).slice(1).toLowerCase())) {
        try {
          const buf = await fs.readFile(full);
          if (buf.includes(0)) continue;
          files++;
          bytes += buf.length;
          for (let i = 0; i < buf.length; i++) if (buf[i] === 10) lines++;
        } catch {
          /* skip */
        }
      }
    }
  }
  return { files, bytes, lines };
}

const t0 = Date.now();
const { files, bytes, lines } = await walk(root);
const ms = Date.now() - t0;
const mb = bytes / 1048576;
console.log(`Indexed ${files} files · ${lines.toLocaleString()} lines · ${mb.toFixed(1)} MB`);
console.log(`Time: ${ms} ms  (${(files / (ms / 1000)).toFixed(0)} files/s, ${(mb / (ms / 1000)).toFixed(1)} MB/s)`);
