import { useEffect, useMemo, useRef, useState } from 'react';
import type { SearchMatch } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import { fileGlyph, languageFromPath } from '../../lib/language';
import './SearchPanel.css';

export function SearchPanel() {
  const workspace = useStore((s) => s.workspace);
  const openFileAt = useStore((s) => s.openFileAt);
  const indexStatus = useStore((s) => s.indexStatus);
  const indexProgress = useStore((s) => s.indexProgress);

  const [query, setQuery] = useState('');
  const [semantic, setSemantic] = useState(false);
  const [regex, setRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [results, setResults] = useState<SearchMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const ready = indexStatus?.phase === 'ready';
  const building = indexProgress && indexProgress.phase !== 'ready' && indexProgress.phase !== 'error';

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    if (!query.trim()) {
      setResults([]);
      return;
    }
    debounce.current = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await window.clicker.index.search(query, {
          semantic,
          lexical: !semantic,
          regex,
          caseSensitive,
          limit: 200,
        });
        setResults(r);
      } finally {
        setSearching(false);
      }
    }, 220);
  }, [query, semantic, regex, caseSensitive]);

  const grouped = useMemo(() => {
    const map = new Map<string, SearchMatch[]>();
    for (const m of results) {
      const arr = map.get(m.relPath) ?? [];
      arr.push(m);
      map.set(m.relPath, arr);
    }
    return [...map.entries()];
  }, [results]);

  const reindex = () => void window.clicker.index.build(true);

  if (!workspace) {
    return (
      <div className="sidepanel">
        <div className="panel__header"><span className="panel__title">Search</span></div>
        <div className="search__empty">Open a folder to search.</div>
      </div>
    );
  }

  return (
    <div className="search">
      <div className="panel__header">
        <span className="panel__title">Search</span>
        <button className="panel__action" title="Reindex workspace" onClick={reindex} disabled={!!building}>
          <Icon name="sparkle" size={14} />
        </button>
      </div>

      <div className="search__box">
        <div className="search__input-wrap">
          <input
            className="search__input"
            placeholder={semantic ? 'Search by meaning…' : regex ? 'Search (regex)…' : 'Search text…'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>
        <div className="search__toggles">
          <button className={`search__toggle ${semantic ? 'is-on' : ''}`} onClick={() => setSemantic((v) => !v)} title="Semantic search">
            <Icon name="sparkle" size={12} /> Semantic
          </button>
          <button className={`search__toggle ${regex ? 'is-on' : ''}`} disabled={semantic} onClick={() => setRegex((v) => !v)} title="Regular expression">
            .*
          </button>
          <button className={`search__toggle ${caseSensitive ? 'is-on' : ''}`} disabled={semantic} onClick={() => setCaseSensitive((v) => !v)} title="Match case">
            Aa
          </button>
        </div>
      </div>

      <div className="search__status">
        {building ? (
          <span>
            Indexing… {indexProgress?.processed ?? 0}
            {indexProgress?.total ? `/${indexProgress.total}` : ''} ({indexProgress?.phase})
          </span>
        ) : ready ? (
          <span>
            {indexStatus?.files ?? 0} files · {indexStatus?.chunks ?? 0} chunks · {indexStatus?.symbols ?? 0} symbols
          </span>
        ) : (
          <button className="search__build" onClick={reindex}>
            Build index to enable search
          </button>
        )}
      </div>

      <div className="search__results">
        {searching && <div className="search__hint">Searching…</div>}
        {!searching && query.trim() && results.length === 0 && (
          <div className="search__hint">No results.</div>
        )}
        {grouped.map(([relPath, matches]) => (
          <div key={relPath} className="search__group">
            <div className="search__file">
              <span className="search__glyph mono">{fileGlyph(languageFromPath(relPath))}</span>
              <span className="search__file-name">{relPath}</span>
              <span className="search__count">{matches.length}</span>
            </div>
            {matches.map((m, i) => (
              <div
                key={i}
                className="search__match"
                onClick={() => void openFileAt(m.filePath, m.startLine)}
              >
                <span className="search__line">{m.startLine}</span>
                <span className="search__snippet">{m.snippet || '(match)'}</span>
                <span className={`search__via search__via--${m.via}`}>{m.via[0]}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
