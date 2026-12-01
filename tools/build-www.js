// Plane Text: copy the shipped web files into dist/ for the Tauri (Android) build.
//
//   node tools/build-www.js
//
// The file list is the precache list from build-precache.js plus sw.js, the
// same set pages.yml publishes. Nothing else (tests, tools, notes, images)
// reaches the APK.

import { rmSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT, buildManifest } from './build-precache.js';

const DIST = path.join(ROOT, 'dist');
const files = [...buildManifest().files, 'sw.js'];

rmSync(DIST, { recursive: true, force: true });
for (const rel of files) {
  const out = path.join(DIST, rel);
  mkdirSync(path.dirname(out), { recursive: true });
  copyFileSync(path.join(ROOT, rel), out);
}

for (const must of ['index.html', 'sw.js', 'manifest.webmanifest']) {
  if (!existsSync(path.join(DIST, must))) throw new Error(`build-www: ${must} missing from dist/`);
}
console.log(`dist/: ${files.length} files`);
