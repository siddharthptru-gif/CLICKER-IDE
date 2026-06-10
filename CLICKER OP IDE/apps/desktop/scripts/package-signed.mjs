// Builds and code-signs the Windows installer using the local self-signed cert.
//
// Points electron-builder's CSC_LINK / CSC_KEY_PASSWORD at
// build-certs/clicker-codesign.pfx, then runs the normal package pipeline
// (electron-vite build + electron-builder --win). electron-builder signs both
// the inner CLICKER IDE.exe and the generated NSIS Setup installer.
//
// Run:  npm run package:signed   (from apps/desktop or repo root)
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = resolve(here, '..');
const certDir = resolve(desktopDir, 'build-certs');
const pfx = resolve(certDir, 'clicker-codesign.pfx');
const pwdFile = resolve(certDir, '.pfx-password');

if (!existsSync(pfx)) {
  console.error('[sign] Missing certificate:', pfx);
  console.error('[sign] Create one first:');
  console.error('       powershell -ExecutionPolicy Bypass -File scripts/make-codesign-cert.ps1');
  process.exit(1);
}

const password =
  process.env.CSC_KEY_PASSWORD ||
  (existsSync(pwdFile) ? readFileSync(pwdFile, 'utf8').trim() : '');

if (!password) {
  console.error('[sign] No certificate password. Set CSC_KEY_PASSWORD or create build-certs/.pfx-password.');
  process.exit(1);
}

console.log('[sign] Using certificate:', pfx);
const env = { ...process.env, CSC_LINK: pfx, CSC_KEY_PASSWORD: password };

execSync('npm run package', { stdio: 'inherit', cwd: desktopDir, env });
