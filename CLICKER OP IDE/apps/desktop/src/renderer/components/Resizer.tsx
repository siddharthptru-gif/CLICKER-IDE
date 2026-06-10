import { useCallback, useEffect, useRef } from 'react';
import './Resizer.css';

interface ResizerProps {
  orientation: 'vertical' | 'horizontal';
  /** invoked with the pointer delta in px from the drag start */
  onResize: (deltaPx: number) => void;
  onReset?: () => void;
}

export function Resizer({ orientation, onResize, onReset }: ResizerProps) {
  const start = useRef(0);
  // RAF-coalesce drag deltas so we update parent state at most once per frame
  // (prompt §9 "laggy panel resizing"). Without this every pointermove fires a
  // setState, forcing the Shell tree to re-layout multiple times per frame.
  const pending = useRef(0);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, []);

  const flush = useCallback(() => {
    raf.current = null;
    const d = pending.current;
    pending.current = 0;
    if (d !== 0) onResize(d);
  }, [onResize]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      start.current = orientation === 'vertical' ? e.clientX : e.clientY;
    },
    [orientation],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!(e.target as HTMLElement).hasPointerCapture(e.pointerId)) return;
      const pos = orientation === 'vertical' ? e.clientX : e.clientY;
      pending.current += pos - start.current;
      start.current = pos;
      if (raf.current === null) {
        raf.current = requestAnimationFrame(flush);
      }
    },
    [orientation, flush],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      // Flush any deferred delta so the resize doesn't appear to "snap back"
      // a frame after release.
      if (raf.current !== null) {
        cancelAnimationFrame(raf.current);
        flush();
      }
    },
    [flush],
  );

  return (
    <div
      className={`resizer resizer--${orientation}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={onReset}
      role="separator"
      aria-orientation={orientation}
    />
  );
}
