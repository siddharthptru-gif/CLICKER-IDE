/**
 * Output service — PRD §6.22. Central log bus for main-process subsystems
 * (git, indexer, terminal, auth). Lines are buffered and broadcast to the
 * renderer's Output panel.
 */
import { EventEmitter } from 'node:events';
import type { OutputChannel, OutputLine } from '@clicker/shared';

const emitter = new EventEmitter();
const buffer: OutputLine[] = [];
const MAX_BUFFER = 2000;

export function log(channel: OutputChannel, level: OutputLine['level'], message: string): void {
  const line: OutputLine = { channel, level, message, at: Date.now() };
  buffer.push(line);
  if (buffer.length > MAX_BUFFER) buffer.shift();
  emitter.emit('log', line);
}

export function onOutput(cb: (line: OutputLine) => void): () => void {
  emitter.on('log', cb);
  return () => emitter.off('log', cb);
}

export function getOutputBuffer(): OutputLine[] {
  return [...buffer];
}
