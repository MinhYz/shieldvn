import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

// Pass 1: React UI pages (popup, dashboard, sidepanel, warning)
await build({
  root,
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: dist,
    emptyOutDir: false,
    target: 'es2022',
    rollupOptions: {
      input: {
        popup: join(root, 'popup.html'),
        dashboard: join(root, 'dashboard.html'),
        sidepanel: join(root, 'sidepanel.html'),
        warning: join(root, 'warning.html'),
      },
    },
  },
});

// Pass 2: Single-file ESM service worker (no dynamic import() in SW)
await build({
  root,
  build: {
    outDir: dist,
    emptyOutDir: false,
    target: 'es2022',
    lib: {
      entry: join(root, 'src/background/index.ts'),
      formats: ['es'],
      fileName: () => 'background.js',
    },
    rollupOptions: {
      output: { inlineDynamicImports: true },
    },
  },
});

// Pass 3: Single-file IIFE content scripts (MAIN, document_start bootstrap, and ISOLATED worlds)
for (const [name, entry] of [
  ['content-bootstrap.js', 'src/content/isolated/bootstrap.ts'],
  ['content-main.js', 'src/content/injected/main.ts'],
  ['content-isolated.js', 'src/content/isolated/index.ts'],
]) {
  await build({
    root,
    build: {
      outDir: dist,
      emptyOutDir: false,
      target: 'es2022',
      lib: {
        entry: join(root, entry),
        name: name.replace(/[^a-z0-9]/gi, '_'),
        formats: ['iife'],
        fileName: () => name,
      },
      rollupOptions: {
        output: { inlineDynamicImports: true },
      },
    },
  });
}

// Copy public assets explicitly (already copied by pass 1, ensure manifest/icons/rules present)
cpSync(join(root, 'public'), dist, { recursive: true });

// Integrity validator
function readPngDims(filePath) {
  const buf = readFileSync(filePath);
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) {
    throw new Error(`Invalid PNG: ${filePath}`);
  }
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

const manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
if (manifest.manifest_version !== 3) throw new Error('Must be Manifest V3');

for (const [size, rel] of Object.entries(manifest.icons)) {
  const p = join(dist, rel);
  if (!existsSync(p)) throw new Error(`Missing icon: ${rel}`);
  const { w, h } = readPngDims(p);
  if (w !== Number(size) || h !== Number(size)) throw new Error(`Icon ${rel} is ${w}x${h}, expected ${size}x${size}`);
}

for (const rel of [
  manifest.background.service_worker,
  manifest.action.default_popup,
  manifest.options_page,
  manifest.side_panel.default_path,
  ...manifest.content_scripts.flatMap((cs) => cs.js),
  ...manifest.declarative_net_request.rule_resources.map((r) => r.path),
]) {
  if (!existsSync(join(dist, rel))) throw new Error(`Missing manifest target: ${rel}`);
}

for (const rule of manifest.declarative_net_request.rule_resources) {
  JSON.parse(readFileSync(join(dist, rule.path), 'utf8'));
}

for (const html of ['popup.html', 'dashboard.html', 'sidepanel.html', 'warning.html']) {
  const txt = readFileSync(join(dist, html), 'utf8');
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(txt)) throw new Error(`Inline <script> detected in ${html}`);
}

const sw = readFileSync(join(dist, 'background.js'), 'utf8');
if (/\bimport\s*\(/.test(sw)) throw new Error('Dynamic import() found in background.js');
if (/\beval\s*\(/.test(sw)) throw new Error('eval() found in background.js');

console.log('[ShieldVN] Build & MV3 integrity checks PASSED');
