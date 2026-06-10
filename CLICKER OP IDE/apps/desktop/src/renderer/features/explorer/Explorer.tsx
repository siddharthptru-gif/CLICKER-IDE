import { useCallback, useEffect, useRef, useState } from 'react';
import type { DirEntry } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import { fileGlyph, languageFromPath } from '../../lib/language';
import './Explorer.css';

type CtxMenu =
  | { kind: 'item'; entry: DirEntry; x: number; y: number }
  | { kind: 'background'; x: number; y: number }
  | null;

interface NodeProps {
  entry: DirEntry;
  depth: number;
  refresh: () => void;
  onContext: (m: CtxMenu) => void;
  renaming: string | null;
  setRenaming: (path: string | null) => void;
}

function joinPath(parent: string, name: string): string {
  const sep = parent.includes('\\') ? '\\' : '/';
  return `${parent.replace(/[\\/]+$/, '')}${sep}${name}`;
}
function parentDir(p: string): string {
  const sep = p.includes('\\') ? '\\' : '/';
  const i = p.lastIndexOf(sep);
  return i >= 0 ? p.slice(0, i) : p;
}

function TreeNode({ entry, depth, refresh, onContext, renaming, setRenaming }: NodeProps) {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<DirEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const activePath = useStore((s) => s.activePath);
  const fsTick = useStore((s) => s.fsTick);
  const openFile = useStore((s) => s.openFile);
  const closeTab = useStore((s) => s.closeTab);
  const toast = useStore((s) => s.toast);

  // Refresh open subtrees when fsTick bumps (agent created/deleted/renamed).
  useEffect(() => {
    if (!expanded || !entry.isDirectory) return;
    void window.clicker.fs.readDir(entry.path).then(setChildren);
  }, [fsTick, expanded, entry]);

  const toggle = useCallback(async () => {
    if (!entry.isDirectory) {
      void openFile(entry.path);
      return;
    }
    const next = !expanded;
    setExpanded(next);
    if (next && children === null) {
      setLoading(true);
      try {
        setChildren(await window.clicker.fs.readDir(entry.path));
      } finally {
        setLoading(false);
      }
    }
  }, [entry, expanded, children, openFile]);

  const active = activePath === entry.path;
  const isRenaming = renaming === entry.path;

  const commitRename = async (nextName: string) => {
    setRenaming(null);
    const trimmed = nextName.trim();
    if (!trimmed || trimmed === entry.name) return;
    const newPath = joinPath(parentDir(entry.path), trimmed);
    try {
      await window.clicker.fs.rename(entry.path, newPath);
      // Bump fsTick (no main IPC for that — call refresh).
      refresh();
      // If we renamed a file with an open tab, close the stale tab.
      if (!entry.isDirectory) closeTab(entry.path);
      toast('success', `Renamed to ${trimmed}`);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Rename failed');
    }
  };

  return (
    <>
      <div
        className={`tree__row ${active ? 'is-active' : ''}`}
        style={{ paddingLeft: 8 + depth * 12 }}
        onClick={() => void toggle()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onContext({ kind: 'item', entry, x: e.clientX, y: e.clientY });
        }}
        title={entry.name}
      >
        {entry.isDirectory ? (
          <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={14} className="tree__chev" />
        ) : (
          <span className="tree__chev" />
        )}
        {entry.isDirectory ? (
          <Icon name={expanded ? 'folder-open' : 'folder'} size={15} className="tree__icon tree__icon--dir" />
        ) : (
          <span className="tree__glyph mono">{fileGlyph(languageFromPath(entry.path))}</span>
        )}
        {isRenaming ? (
          <input
            className="tree__rename"
            defaultValue={entry.name}
            autoFocus
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void commitRename((e.target as HTMLInputElement).value);
              else if (e.key === 'Escape') setRenaming(null);
            }}
            onBlur={(e) => void commitRename(e.currentTarget.value)}
          />
        ) : (
          <span className="tree__name">{entry.name}</span>
        )}
      </div>
      {entry.isDirectory && expanded && (
        <div>
          {loading && <div className="tree__loading" style={{ paddingLeft: 8 + (depth + 1) * 12 }}>Loading…</div>}
          {children?.map((c) => (
            <TreeNode
              key={c.path}
              entry={c}
              depth={depth + 1}
              refresh={refresh}
              onContext={onContext}
              renaming={renaming}
              setRenaming={setRenaming}
            />
          ))}
          {children?.length === 0 && (
            <div className="tree__empty" style={{ paddingLeft: 8 + (depth + 1) * 12 }}>empty</div>
          )}
        </div>
      )}
    </>
  );
}

export function Explorer() {
  const workspace = useStore((s) => s.workspace);
  const openFolder = useStore((s) => s.openFolder);
  const fsTick = useStore((s) => s.fsTick);
  const toast = useStore((s) => s.toast);
  const closeTab = useStore((s) => s.closeTab);
  const [roots, setRoots] = useState<DirEntry[]>([]);
  const [ctx, setCtx] = useState<CtxMenu>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const ctxRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(() => {
    if (!workspace) {
      setRoots([]);
      return;
    }
    void window.clicker.fs.readDir(workspace.root).then(setRoots);
  }, [workspace]);

  useEffect(() => {
    refresh();
  }, [refresh, fsTick]);

  // Close the context menu on outside click.
  useEffect(() => {
    if (!ctx) return;
    const onDoc = (e: MouseEvent) => {
      if (!ctxRef.current) return;
      if (!ctxRef.current.contains(e.target as Node)) setCtx(null);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [ctx]);

  const promptName = (label: string, fallback: string): string | null => {
    // eslint-disable-next-line no-alert
    const v = window.prompt(label, fallback);
    return v === null ? null : v.trim() || null;
  };

  const newFile = async (parent: string) => {
    const name = promptName('New file name', 'untitled.txt');
    if (!name) return;
    try {
      await window.clicker.fs.createFile(joinPath(parent, name));
      refresh();
      toast('success', `Created ${name}`);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Create failed');
    }
  };
  const newFolder = async (parent: string) => {
    const name = promptName('New folder name', 'new-folder');
    if (!name) return;
    try {
      await window.clicker.fs.createDir(joinPath(parent, name));
      refresh();
      toast('success', `Created folder ${name}`);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Create failed');
    }
  };
  const remove = async (entry: DirEntry) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`Delete ${entry.name}? This cannot be undone.`)) return;
    try {
      await window.clicker.fs.delete(entry.path);
      if (!entry.isDirectory) closeTab(entry.path);
      refresh();
      toast('success', `Deleted ${entry.name}`);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Delete failed');
    }
  };

  if (!workspace) {
    return (
      <div className="explorer__empty">
        <p className="explorer__empty-title">No folder opened</p>
        <p className="explorer__empty-sub">Open a folder to start working.</p>
        <button className="explorer__open" onClick={() => void openFolder()}>
          <Icon name="folder-open" size={15} /> Open Folder
        </button>
      </div>
    );
  }

  return (
    <div
      className="explorer"
      onContextMenu={(e) => {
        // Only react when the click was directly on the explorer body.
        if ((e.target as HTMLElement).closest('.tree__row')) return;
        e.preventDefault();
        setCtx({ kind: 'background', x: e.clientX, y: e.clientY });
      }}
    >
      <div className="panel__header">
        <span className="panel__title">{workspace.name}</span>
        <button className="panel__action" title="New File" onClick={() => void newFile(workspace.root)}>
          <Icon name="file-plus" size={14} />
        </button>
        <button className="panel__action" title="New Folder" onClick={() => void newFolder(workspace.root)}>
          <Icon name="folder-plus" size={14} />
        </button>
        <button className="panel__action" title="Refresh" onClick={refresh}>
          <Icon name="refresh" size={14} />
        </button>
        <button className="panel__action" title="Open Folder" onClick={() => void openFolder()}>
          <Icon name="folder-open" size={15} />
        </button>
      </div>
      <div
        className="explorer__tree"
        onDragOver={(e) => {
          // Allow files dropped from the OS to land in the workspace root.
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }
        }}
        onDrop={async (e) => {
          if (!e.dataTransfer.files?.length) return;
          e.preventDefault();
          for (const file of Array.from(e.dataTransfer.files)) {
            try {
              const text = await file.text();
              await window.clicker.fs.writeFile(joinPath(workspace.root, file.name), text);
            } catch {
              /* binary or unreadable — skip */
            }
          }
          refresh();
        }}
      >
        {roots.map((entry) => (
          <TreeNode
            key={entry.path}
            entry={entry}
            depth={0}
            refresh={refresh}
            onContext={setCtx}
            renaming={renaming}
            setRenaming={setRenaming}
          />
        ))}
      </div>

      {ctx && (
        <div ref={ctxRef} className="explorer__ctx" style={{ left: ctx.x, top: ctx.y }}>
          {ctx.kind === 'item' && (
            <>
              {ctx.entry.isDirectory && (
                <>
                  <button onClick={() => { setCtx(null); void newFile(ctx.entry.path); }}>New File</button>
                  <button onClick={() => { setCtx(null); void newFolder(ctx.entry.path); }}>New Folder</button>
                  <div className="explorer__ctx-sep" />
                </>
              )}
              <button onClick={() => { setCtx(null); setRenaming(ctx.entry.path); }}>Rename</button>
              <button onClick={() => { setCtx(null); void remove(ctx.entry); }} className="explorer__ctx-danger">
                Delete
              </button>
            </>
          )}
          {ctx.kind === 'background' && (
            <>
              <button onClick={() => { setCtx(null); void newFile(workspace.root); }}>New File</button>
              <button onClick={() => { setCtx(null); void newFolder(workspace.root); }}>New Folder</button>
              <div className="explorer__ctx-sep" />
              <button onClick={() => { setCtx(null); refresh(); }}>Refresh</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
