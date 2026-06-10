/**
 * Extension host (child) — PRD §18. Runs in a separate Electron utilityProcess
 * for process isolation. Loads each extension's entry and calls `activate(api)`
 * with a capability-scoped API. (Full capability sandboxing is a Phase-11
 * hardening item; today this provides process isolation + a minimal API.)
 *
 * Communicates with the main process over process.parentPort.
 */
type Handler = () => unknown;

interface HostApi {
  registerCommand(command: string, handler: Handler): void;
  log(message: string): void;
}

interface LoadedExt {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  module: any;
  commands: Map<string, Handler>;
}

// process.parentPort is provided by Electron's utilityProcess runtime.
const parentPort = (process as unknown as { parentPort: { on: (e: string, cb: (m: { data: unknown }) => void) => void; postMessage: (m: unknown) => void } }).parentPort;

const loaded = new Map<string, LoadedExt>();

function post(msg: unknown): void {
  parentPort.postMessage(msg);
}

function makeApi(extId: string, commands: Map<string, Handler>): HostApi {
  return {
    registerCommand(command, handler) {
      commands.set(command, handler);
      post({ type: 'command-registered', extId, command });
    },
    log(message) {
      post({ type: 'log', extId, message: String(message) });
    },
  };
}

parentPort.on('message', (e: { data: unknown }) => {
  const msg = e.data as { type: string; extId: string; entry?: string; command?: string };
  try {
    if (msg.type === 'load' && msg.entry) {
      // eslint-disable-next-line @typescript-eslint/no-var-requires, @typescript-eslint/no-explicit-any
      const mod = require(msg.entry);
      const commands = new Map<string, Handler>();
      loaded.set(msg.extId, { module: mod, commands });
      if (typeof mod.activate === 'function') mod.activate(makeApi(msg.extId, commands));
      post({ type: 'activated', extId: msg.extId });
    } else if (msg.type === 'command' && msg.command) {
      const ext = loaded.get(msg.extId);
      const handler = ext?.commands.get(msg.command);
      if (handler) {
        const result = handler();
        post({ type: 'command-result', extId: msg.extId, command: msg.command, result: String(result ?? '') });
      } else {
        post({ type: 'log', extId: msg.extId, message: `Command not found: ${msg.command}` });
      }
    } else if (msg.type === 'unload') {
      const ext = loaded.get(msg.extId);
      if (ext?.module?.deactivate) ext.module.deactivate();
      loaded.delete(msg.extId);
      post({ type: 'deactivated', extId: msg.extId });
    }
  } catch (err) {
    post({ type: 'error', extId: msg.extId, message: err instanceof Error ? err.message : String(err) });
  }
});
