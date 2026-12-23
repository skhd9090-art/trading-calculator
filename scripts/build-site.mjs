import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.argv[2] ?? resolve(root, 'dist'));
const staticAssets = [
  'index.html', 'mobile-preview.html', 'app.js', 'style.css', 'pwa.js', 'pwa.css',
  'manifest.json', 'icon-192.png', 'icon-192.svg', 'icon-512.png', 'icon-512.svg'
];

await mkdir(output, { recursive: true });
await Promise.all(staticAssets.map(file => copyFile(resolve(root, file), resolve(output, file))));
await build({ configFile: resolve(root, 'vite.config.js'), build: { outDir: resolve(output, 'beta') } });

const betaFiles = await readdir(resolve(output, 'beta'), { recursive: true, withFileTypes: true });
const assets = [
  ...staticAssets,
  ...betaFiles.filter(file => file.isFile())
    .map(file => relative(output, resolve(file.parentPath, file.name)))
].sort();

const worker = await readFile(resolve(root, 'sw.js'), 'utf8');
const hash = createHash('sha256').update(worker);
for (const asset of assets) {
  hash.update(asset).update(await readFile(resolve(output, asset)));
}
const release = { version: hash.digest('hex').slice(0, 16), assets };
await writeFile(resolve(output, 'sw.js'), worker.replace('/* PWA_BUILD */ null', JSON.stringify(release)));
