import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { rank } from '../../lib/fuzzy';
import { walkWorkspace, type IndexedFile } from '../../lib/fileIndex';
import { fileGlyph, languageFromPath } from '../../lib/language';
import '../palette/Palette.css';

export function QuickOpen() {
  const workspace = useStore((s) => s.workspace);
  const openFile = useStore((s) => s.openFile);
  const close = () => useStore.getState().setQuickOpen(false);

  const [query, setQuery] = useState('');
  const [sel, setSel] = useState(0);
  const [files, setFiles] = useState<IndexedFile[]>([]);
  const [loading, setLoading] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    if (!workspace) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void walkWorkspace(workspace.root).then((f) => {
      if (!cancelled) {
        setFiles(f);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [workspace]);

  const results = useMemo(() => {
    const q = query.trim();
    if (!q) return files.slice(0, 50);
    return rank(q, files, (f) => f.rel)
      .slice(0, 50)
      .map((r) => r.item);
  }, [query, files]);

  useEffect(() => setSel(0), [query]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((s) => Math.min(s + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((s) => Math.max(s - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const f = results[sel];
      if (f) {
        close();
        void openFile(f.path);
      }
    } else if (e.key === 'Escape') {
      close();
    }
  };

  return (
    <div className="palette__scrim" onMouseDown={close}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKey}>
        <input
          ref={inputRef}
          className="palette__input"
          placeholder={workspace ? 'Go to file…' : 'Open a folder first'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="palette__list">
          {loading && <div className="palette__empty">Indexing files…</div>}
          {!loading && results.length === 0 && (
            <div className="palette__empty">No files found</div>
          )}
          {results.map((f, i) => (
            <div
              key={f.path}
              className={`palette__item ${i === sel ? 'is-active' : ''}`}
              onMouseEnter={() => setSel(i)}
              onClick={() => {
                close();
                void openFile(f.path);
              }}
            >
              <span className="palette__glyph mono">{fileGlyph(languageFromPath(f.path))}</span>
              <span className="palette__item-main">{f.name}</span>
              <span className="palette__item-sub">{f.rel}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
