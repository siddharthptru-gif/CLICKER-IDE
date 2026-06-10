import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import type { ShellKind } from '@clicker/shared';
import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';

/**
 * One terminal instance with a VS-Code-style header (shell label + CWD +
 * process status). xterm front-end with a cooked line editor (local echo);
 * whole lines are sent to the child_process shell in the main process.
 */
export function TerminalView({
  kind,
  active,
  shellLabel,
}: {
  kind: ShellKind;
  active: boolean;
  shellLabel: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const workspace = useStore((s) => s.workspace);
  const homeDir = '~';
  const initialCwd = workspace?.root ?? homeDir;

  const [cwd, setCwd] = useState<string>(initialCwd);
  const [status, setStatus] = useState<'starting' | 'running' | 'exited'>('starting');
  const [exitCode, setExitCode] = useState<number | null>(null);
  const cwdRef = useRef(initialCwd);

  // Track CWD across `cd` commands by parsing the cooked line we sent.
  const onLineSent = (line: string) => {
    const trimmed = line.trim();
    const m = /^cd\s+["']?(.+?)["']?$/i.exec(trimmed);
    if (!m) return;
    let target = m[1];
    // Resolve a few common cases without round-tripping to disk.
    if (target === '..') {
      const parts = cwdRef.current.split(/[\\/]/).filter(Boolean);
      parts.pop();
      target = (cwdRef.current.match(/^[A-Z]:/i)?.[0] ?? '') + (parts.length ? `\\${parts.join('\\')}` : '\\');
    } else if (target === '~') {
      target = homeDir;
    } else if (!/^[a-z]:[\\/]|^[\\/]/i.test(target)) {
      target = `${cwdRef.current}\\${target}`.replace(/\\\.$/, '').replace(/\\\\/g, '\\');
    }
    cwdRef.current = target;
    setCwd(target);
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const term = new Terminal({
      fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
      fontSize: 12.5,
      cursorBlink: true,
      cursorStyle: 'bar',
      allowProposedApi: true,
      theme: {
        background: '#0B0D10',
        foreground: '#F5F7FA',
        cursor: '#F5F7FA',
        selectionBackground: '#58A6FF33',
        black: '#13161B',
        brightBlack: '#6A727F',
        blue: '#58A6FF',
        brightBlue: '#79C0FF',
        cyan: '#56D4DD',
        green: '#3FB950',
        red: '#E5484D',
        yellow: '#D29922',
        white: '#C7CDD6',
        brightWhite: '#F5F7FA',
      },
    });
    const fit = new FitAddon();
    fitRef.current = fit;
    term.loadAddon(fit);
    term.open(host);
    try {
      fit.fit();
    } catch {
      /* host not measured yet */
    }

    let backendId: string | null = null;
    let disposed = false;
    let line = '';

    const offData = window.clicker.terminal.onData((e) => {
      if (e.id === backendId) term.write(e.data);
    });
    const offExit = window.clicker.terminal.onExit((e) => {
      if (e.id === backendId) {
        term.write(`\r\n\x1b[90m[process exited: ${e.code ?? 0}]\x1b[0m\r\n`);
        setStatus('exited');
        setExitCode(e.code);
      }
    });

    // Cooked input: echo locally, send whole lines.
    term.onData((data) => {
      if (!backendId) return;
      for (const ch of data) {
        const code = ch.charCodeAt(0);
        if (ch === '\r') {
          term.write('\r\n');
          window.clicker.terminal.write(backendId, line + '\n');
          onLineSent(line);
          line = '';
        } else if (code === 127 || code === 8) {
          if (line.length > 0) {
            line = line.slice(0, -1);
            term.write('\b \b');
          }
        } else if (code === 3) {
          term.write('^C\r\n');
          line = '';
        } else if (code >= 32) {
          line += ch;
          term.write(ch);
        }
      }
    });

    term.write(`\x1b[90mStarting ${shellLabel}…\x1b[0m\r\n`);
    void window.clicker.terminal
      .create({ kind, cwd: workspace?.root })
      .then((res) => {
        if (disposed) {
          window.clicker.terminal.kill(res.id);
          return;
        }
        backendId = res.id;
        setStatus('running');
      })
      .catch((err) => {
        term.write(`\r\n\x1b[31m${String(err)}\x1b[0m\r\n`);
        setStatus('exited');
      });

    const onResize = () => {
      try {
        fit.fit();
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      offData();
      offExit();
      window.removeEventListener('resize', onResize);
      if (backendId) window.clicker.terminal.kill(backendId);
      term.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  // Refit when this tab becomes active.
  useEffect(() => {
    if (active) {
      const t = setTimeout(() => {
        try {
          fitRef.current?.fit();
        } catch {
          /* ignore */
        }
      }, 30);
      return () => clearTimeout(t);
    }
  }, [active]);

  const dotClass =
    status === 'running' ? 'terminal-view__dot--ok' : status === 'exited' ? 'terminal-view__dot--off' : 'terminal-view__dot--warn';

  // Render the CWD as a real shell prompt so the user always sees the active
  // shell + path, like VS Code does (prompt §"TERMINAL MUST BE FIRST CLASS",
  // example: "PS C:\Projects\MeteoroidTypingGame>").
  const promptPrefix =
    kind === 'powershell' || kind === 'pwsh' ? 'PS' : kind === 'cmd' ? '' : '$';
  const promptSuffix = kind === 'powershell' || kind === 'pwsh' || kind === 'cmd' ? '>' : '$';
  const promptLine = `${promptPrefix ? `${promptPrefix} ` : ''}${cwd}${promptSuffix}`;

  return (
    <div className="terminal-view" style={{ display: active ? 'flex' : 'none' }}>
      <div className="terminal-view__header">
        <span className={`terminal-view__dot ${dotClass}`} />
        <Icon name="terminal" size={12} />
        <span className="terminal-view__shell">{shellLabel}</span>
        <span className="terminal-view__sep">·</span>
        <span className="terminal-view__cwd" title={cwd}>{promptLine}</span>
        <span className="terminal-view__status">
          {status === 'running' ? 'running' : status === 'exited' ? `exited (${exitCode ?? 0})` : 'starting…'}
        </span>
      </div>
      <div ref={hostRef} className="terminal-view__host" />
    </div>
  );
}
