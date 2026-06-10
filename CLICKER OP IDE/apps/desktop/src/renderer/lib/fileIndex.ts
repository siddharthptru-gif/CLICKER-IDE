import type { DirEntry } from '@clicker/shared';

export interface IndexedFile {
  path: string;
  name: string;
  rel: string;
}

const MAX_FILES = 8000;
const cache = new Map<string, IndexedFile[]>();

/** Bounded breadth-first walk of a workspace, cached per root. */
export async function walkWorkspace(root: string): Promise<IndexedFile[]> {
  const cached = cache.get(root);
  if (cached) return cached;

  const files: IndexedFile[] = [];
  const queue: string[] = [root];

  while (queue.length && files.length < MAX_FILES) {
    const dir = queue.shift()!;
    let entries: DirEntry[];
    try {
      entries = await window.clicker.fs.readDir(dir);
    } catch {
      continue;
    }
    for (const e of entries) {
      if (e.isDirectory) {
        queue.push(e.path);
      } else {
        files.push({
          path: e.path,
          name: e.name,
          rel: e.path.slice(root.length + 1).replace(/\\/g, '/'),
        });
        if (files.length >= MAX_FILES) break;
      }
    }
  }

  cache.set(root, files);
  return files;
}

export function invalidateFileIndex(root?: string): void {
  if (root) cache.delete(root);
  else cache.clear();
}
