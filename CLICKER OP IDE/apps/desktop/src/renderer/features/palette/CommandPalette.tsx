import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { getCommands, type Command } from '../../lib/commands';
import { rank } from '../../lib/fuzzy';
import './Palette.css';

export function CommandPalette() {
  const close = () => useStore.getState().setPalette(false);
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const extCommands = useStore((s) => s.extCommands);
  const commands = useMemo<Command[]>(() => {
    const base = getCommands();
    const fromExts: Command[] = extCommands.map((c) => ({
      id: `ext:${c.extId}:${c.command}`,
      title: c.title,
      category: 'Extension',
      run: () => void window.clicker.ext.runCommand(c.extId, c.command),
    }));
    return [...base, ...fromExts];
  }, [extCommands]);
  const results = useMemo<Command[]>(() => {
    if (!query.trim()) return commands;
    return rank(query, commands, (c) => `${c.category} ${c.title}`).map((r) => r.item);
  }, [query, commands]);

  useEffect(() => inputRef.current?.focus(), []);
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
      const cmd = results[sel];
      if (cmd) {
        close();
        cmd.run();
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
          placeholder="Type a command…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="palette__list">
          {results.length === 0 && <div className="palette__empty">No matching commands</div>}
          {results.map((c, i) => (
            <div
              key={c.id}
              className={`palette__item ${i === sel ? 'is-active' : ''}`}
              onMouseEnter={() => setSel(i)}
              onClick={() => {
                close();
                c.run();
              }}
            >
              <span className="palette__cat">{c.category}</span>
              <span className="palette__item-main">{c.title}</span>
              {c.keybinding && <span className="palette__kbd">{c.keybinding}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
