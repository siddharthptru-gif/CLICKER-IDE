/**
 * Performance trace — PRD §5 NFR targets (cold start ≤1.8s, etc.). Records boot
 * marks from process start so the UI can surface cold-start latency.
 */
import type { PerfMark, PerfReport } from '@clicker/shared';

const startTime = Date.now();
const marks: PerfMark[] = [{ name: 'main-start', t: 0 }];

export function mark(name: string): void {
  marks.push({ name, t: Date.now() - startTime });
}

export function getReport(rendererMemoryMB: number | null): PerfReport {
  const ready = marks.find((m) => m.name === 'renderer-ready');
  return {
    coldStartMs: ready ? ready.t : null,
    marks: [...marks],
    rendererMemoryMB,
  };
}
