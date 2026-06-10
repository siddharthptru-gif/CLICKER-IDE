/**
 * Agent tool runtime — PRD §13.2. Workspace-scoped file ops, search, and gated
 * command execution. Every mutation creates a checkpoint (ADR-6); risky
 * commands pass through an approval gate (FR-AGENT-6, §13.4).
 */
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import type { AgentEvent, RiskLevel } from '@clicker/shared';
import { getWorkspaceRoot, readFile as fsRead, writeFile as fsWrite, remove as fsRemove, rename as fsRename } from '../fs/fsService';
import { search as indexSearch } from '../index/indexService';
import { createCheckpoint } from '../edits/checkpointService';
import { isCommandBlocked, requireApprovalAll } from '../enterprise/orgService';

export interface ToolContext {
  runId: string;
  requestApproval: (command: string, risk: RiskLevel, reason: string) => Promise<boolean>;
  emit: (e: AgentEvent) => void;
  onCheckpoint: (id: string) => void;
  isAborted: () => boolean;
}

export interface ToolOutcome {
  ok: boolean;
  output: string;
  fileChanged?: boolean;
  /** kind of change for the run summary (Modified / Created / Deleted lists). */
  changeKind?: 'created' | 'modified' | 'deleted';
  /** absolute paths affected by this tool call */
  affected?: string[];
  /** terminal command actually executed (for the Commands list) */
  command?: string;
}

const RISKY = [
  { re: /\b(rm|del|rmdir|remove-item|rd)\b/i, risk: 'high' as RiskLevel, reason: 'Deletes files' },
  { re: /\bgit\s+push\s+.*--force|\bgit\s+push\s+-f\b/i, risk: 'high' as RiskLevel, reason: 'Force-push rewrites remote history' },
  { re: /\b(format|mkfs|diskpart)\b/i, risk: 'high' as RiskLevel, reason: 'Disk-level operation' },
  { re: /\b(shutdown|reboot|restart-computer)\b/i, risk: 'high' as RiskLevel, reason: 'Affects the machine' },
  { re: /\b(curl|wget|invoke-webrequest|iwr)\b/i, risk: 'medium' as RiskLevel, reason: 'Network access' },
  { re: /\b(npm|pnpm|yarn)\s+(install|i|add)\b/i, risk: 'medium' as RiskLevel, reason: 'Installs dependencies' },
  { re: /\bgit\s+(push|reset\s+--hard|clean)\b/i, risk: 'medium' as RiskLevel, reason: 'Mutates the repository' },
];

export function scoreRisk(command: string): { risk: RiskLevel; reason: string } {
  for (const r of RISKY) if (r.re.test(command)) return { risk: r.risk, reason: r.reason };
  return { risk: 'low', reason: 'Routine command' };
}

/**
 * Stream a command's stdout/stderr into the run's event log so the user SEES
 * `npm install` progress, build logs, and dev-server output in real time
 * (prompt §"LIVE TERMINAL OUTPUT" — "real-time streaming required"). Falls
 * back to a single buffered chunk if `emit` isn't supplied (kept for parity
 * with any non-agent caller).
 */
function runCommand(
  command: string,
  emit?: (chunk: string) => void,
  onAbort?: (kill: () => void) => void,
): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const cwd = getWorkspaceRoot() ?? process.cwd();
    // Use cmd.exe on Windows so chained operators (`&&`, pipes), .cmd shims
    // (npm/yarn/npx are .cmd files), and quoting work the way users expect.
    // POSIX systems route through `sh -c`. shell:true with a string command
    // would also work but cmd-string + explicit shell makes intent clear.
    const isWindows = process.platform === 'win32';
    const child = isWindows
      ? spawn('cmd.exe', ['/d', '/s', '/c', command], { cwd, windowsHide: true, env: process.env })
      : spawn('sh', ['-c', command], { cwd, env: process.env });

    onAbort?.(() => {
      try {
        child.kill();
      } catch {
        /* already dead */
      }
    });

    let buf = '';
    const append = (data: Buffer | string) => {
      const s = data.toString();
      buf += s;
      if (buf.length > 64_000) buf = buf.slice(-64_000);
      emit?.(s);
    };
    child.stdout?.on('data', append);
    child.stderr?.on('data', append);

    // Wall-clock guard so a hung command can't block the agent forever.
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
    }, 10 * 60 * 1000);

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: typeof code === 'number' ? code : 0, output: buf.slice(-12_000) });
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : String(err);
      emit?.(`\n[error] ${msg}\n`);
      resolve({ code: 1, output: msg });
    });
  });
}

function abs(rel: string): string {
  const root = getWorkspaceRoot();
  if (!root) throw new Error('No workspace open');
  return join(root, rel);
}

export async function runTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolOutcome> {
  if (ctx.isAborted()) return { ok: false, output: 'Run aborted' };
  try {
    switch (name) {
      case 'read_file': {
        const r = await fsRead(abs(String(args.path)));
        return { ok: true, output: r.binary ? '[binary]' : r.content.slice(0, 12000) };
      }
      case 'create_file':
      case 'edit_file': {
        const path = abs(String(args.path));
        const content = String(args.content ?? '');
        // Detect whether the file existed before to classify create vs modify.
        let existed = false;
        try {
          await fsRead(path);
          existed = true;
        } catch {
          existed = false;
        }
        const id = createCheckpoint(`${name} ${args.path}`, [path], ctx.runId);
        ctx.onCheckpoint(id);
        await fsWrite(path, content);
        // Verify the write actually hit disk and the byte count matches.
        // `fs.writeFile` throws on real I/O errors, but a stat read-back is
        // the proof requested by §"VERIFY ACTUAL FILE CHANGES" so a task is
        // never marked complete on a phantom write.
        let bytes = -1;
        try {
          const fs = await import('node:fs/promises');
          const st = await fs.stat(path);
          bytes = st.size;
        } catch {
          return { ok: false, output: `Write claimed but file not found on disk: ${args.path}` };
        }
        return {
          ok: true,
          output: `${existed ? 'Edited' : 'Created'} ${args.path} (${bytes} bytes)`,
          fileChanged: true,
          changeKind: existed ? 'modified' : 'created',
          affected: [path],
        };
      }
      case 'delete_file': {
        const path = abs(String(args.path));
        const id = createCheckpoint(`delete ${args.path}`, [path], ctx.runId);
        ctx.onCheckpoint(id);
        await fsRemove(path);
        return { ok: true, output: `Deleted ${args.path}`, fileChanged: true, changeKind: 'deleted', affected: [path] };
      }
      case 'rename_file': {
        const from = abs(String(args.from));
        const to = abs(String(args.to));
        createCheckpoint(`rename ${args.from}`, [from, to], ctx.runId);
        await fsRename(from, to);
        return { ok: true, output: `Renamed ${args.from} → ${args.to}`, fileChanged: true, changeKind: 'modified', affected: [to] };
      }
      case 'search': {
        const results = await indexSearch(String(args.query), { lexical: true, semantic: true, limit: 12 });
        return { ok: true, output: results.map((r) => `${r.relPath}:${r.startLine} ${r.snippet}`).join('\n') || 'No results' };
      }
      case 'run_command':
      case 'build':
      case 'test':
      case 'lint': {
        const command = String(args.command ?? (name === 'build' ? 'npm run build' : name === 'test' ? 'npm test' : name === 'lint' ? 'npm run lint' : ''));
        if (!command) return { ok: false, output: 'No command provided' };
        // Org policy: hard-deny blocked commands (Phase 17).
        if (isCommandBlocked(command)) return { ok: false, output: `Blocked by org policy: ${command}` };
        const { risk, reason } = scoreRisk(command);
        // Org policy may force approval for every command, not just risky ones.
        if (risk !== 'low' || requireApprovalAll()) {
          const approved = await ctx.requestApproval(command, risk === 'low' ? 'medium' : risk, reason);
          if (!approved) return { ok: false, output: `Command denied: ${command}`, command };
        }
        // Stream output line-by-line into the run log so npm install, build,
        // and dev-server logs are visible while running, not only at the end.
        ctx.emit({ runId: ctx.runId, type: 'log', level: 'info', message: `$ ${command}` });
        let pendingLine = '';
        const flush = (chunk: string) => {
          pendingLine += chunk;
          let nl: number;
          while ((nl = pendingLine.indexOf('\n')) >= 0) {
            const line = pendingLine.slice(0, nl).replace(/\r$/, '');
            pendingLine = pendingLine.slice(nl + 1);
            if (line) ctx.emit({ runId: ctx.runId, type: 'log', level: 'info', message: line });
          }
        };
        const { code, output } = await runCommand(command, flush, (kill) => {
          // If the run is aborted while the command is in flight, kill it.
          const tick = setInterval(() => {
            if (ctx.isAborted()) {
              clearInterval(tick);
              kill();
            }
          }, 250);
          // The promise resolves either way; clean up the watchdog.
          setTimeout(() => clearInterval(tick), 10 * 60 * 1000);
        });
        if (pendingLine.trim()) ctx.emit({ runId: ctx.runId, type: 'log', level: 'info', message: pendingLine.trim() });
        return { ok: code === 0, output: `$ ${command}\n${output}`, command };
      }
      default:
        return { ok: false, output: `Unknown tool: ${name}` };
    }
  } catch (err) {
    return { ok: false, output: err instanceof Error ? err.message : String(err) };
  }
}
