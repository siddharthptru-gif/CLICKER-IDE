/**
 * Renders the Royal OP logo (resources/branding/logo.svg) into a multi-size
 * Windows .ico file (resources/icon.ico) used by electron-builder.
 *
 * Sizes: 16, 24, 32, 48, 64, 128, 256 — Windows picks the right one per
 * surface (taskbar, alt-tab, file explorer, etc.).
 *
 * Run with `npm run build:icon` from apps/desktop/ — or it runs automatically
 * before `npm run package` (see prepackage script).
 */
import { promises as fs } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const svgPath = join(root, 'resources', 'branding', 'logo.svg');
const outDir = join(root, 'resources');
const pngDir = join(outDir, 'branding', 'png');
const icoPath = join(outDir, 'icon.ico');
const splashPng = join(outDir, 'branding', 'logo-512.png');

const SIZES = [16, 24, 32, 48, 64, 128, 256];

async function main() {
  const svg = await fs.readFile(svgPath);
  await fs.mkdir(pngDir, { recursive: true });

  // Render each PNG size
  const pngBufs = [];
  for (const size of SIZES) {
    const png = await sharp(svg).resize(size, size).png().toBuffer();
    const file = join(pngDir, `icon-${size}.png`);
    await fs.writeFile(file, png);
    pngBufs.push(png);
    console.log(`  • ${size}×${size} → ${file}`);
  }

  // Splash / about screen render (also re-used for installer side banner)
  await sharp(svg).resize(512, 512).png().toFile(splashPng);
  console.log(`  • 512×512 → ${splashPng}`);

  // Multi-resolution .ico
  const ico = await pngToIco(pngBufs);
  await fs.writeFile(icoPath, ico);
  console.log(`✔ wrote ${icoPath} (${SIZES.length} sizes, ${(ico.length / 1024).toFixed(1)} KiB)`);
}

main().catch((err) => {
  console.error('build-icon failed:', err);
  process.exit(1);
});
