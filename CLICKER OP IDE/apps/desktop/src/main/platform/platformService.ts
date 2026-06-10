/**
 * Platform service — PRD §25 (Phase 19). Cross-platform (macOS + Linux)
 * foundations. Reports the host OS, its secret-vault backend, the default
 * terminal shell, and which Windows-only features (DPAPI, WSL, MSIX) apply.
 *
 * Windows remains the officially supported tier (PRD §2.1); macOS and Linux
 * are best-effort so the same codebase can target them once those builds ship.
 */
import { safeStorage } from 'electron';
import { existsSync } from 'node:fs';
import type { OsKind, PlatformInfo, ShellKind } from '@clicker/shared';

const GIT_BASH_PATHS = [
  'C:\\Program Files\\Git\\bin\\bash.exe',
  'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
];
const WSL_PATH = 'C:\\Windows\\System32\\wsl.exe';

function osKind(): OsKind {
  const p = process.platform;
  if (p === 'darwin') return 'darwin';
  if (p === 'win32') return 'win32';
  // Treat every other POSIX target (linux, freebsd…) as the Linux tier.
  return 'linux';
}

function defaultShell(os: OsKind): ShellKind {
  switch (os) {
    case 'win32':
      return 'powershell';
    case 'darwin':
      return 'zsh'; // macOS default since Catalina
    default:
      return 'bash';
  }
}

export function getPlatformInfo(): PlatformInfo {
  const os = osKind();
  const osEncryption = safeStorage.isEncryptionAvailable();
  const wsl = os === 'win32' && existsSync(WSL_PATH);
  const gitBash = os === 'win32' && GIT_BASH_PATHS.some((p) => existsSync(p));

  const vaultBackend: PlatformInfo['vaultBackend'] = !osEncryption
    ? 'plaintext-fallback'
    : os === 'win32'
      ? 'dpapi'
      : os === 'darwin'
        ? 'keychain'
        : 'libsecret';

  return {
    os,
    arch: process.arch,
    displayName: os === 'win32' ? 'Windows' : os === 'darwin' ? 'macOS' : 'Linux',
    supported: os === 'win32',
    vaultBackend,
    defaultShell: defaultShell(os),
    pathSep: os === 'win32' ? '\\' : '/',
    features: {
      dpapi: os === 'win32' && osEncryption,
      osEncryption,
      wsl,
      gitBash,
      msix: os === 'win32',
      customTitleBar: true,
    },
  };
}
