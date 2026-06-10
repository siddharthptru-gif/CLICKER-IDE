import { useStore } from '../../state/store';
import './Breadcrumbs.css';

/**
 * Workspace-relative breadcrumb strip above the editor body. Mirrors the VS
 * Code feel — root / src / main / file.ts. Each crumb is non-clickable
 * (matching what users expect for purely navigational breadcrumbs in a
 * single-folder workspace) but is fully selectable for copying paths.
 */
export function Breadcrumbs() {
  const activePath = useStore((s) => s.activePath);
  const tabs = useStore((s) => s.tabs);
  const workspace = useStore((s) => s.workspace);
  const tab = tabs.find((t) => t.path === activePath);
  if (!tab || !activePath) return <div className="breadcrumbs breadcrumbs--empty" />;

  // Compute path segments relative to the workspace root when possible.
  let rel = activePath;
  if (workspace && activePath.startsWith(workspace.root)) {
    rel = activePath.slice(workspace.root.length).replace(/^[\\/]+/, '');
  }
  const segs = rel.split(/[\\/]+/).filter(Boolean);

  return (
    <div className="breadcrumbs" role="navigation" aria-label="Breadcrumbs">
      {segs.map((s, i) => (
        <span key={i} className="breadcrumbs__seg">
          <span className="breadcrumbs__name">{s}</span>
          {i < segs.length - 1 && <span className="breadcrumbs__sep">›</span>}
        </span>
      ))}
    </div>
  );
}
