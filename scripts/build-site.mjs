import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.argv[2] ?? resolve(root, 'dist'));
const staticAssets = [
  'index.html', 'mobile-preview.html', 'app.js', 'style.css', 'pwa.js', 'pwa.css',
  'manifest.json', 'icon-192.png', 'icon-192.svg', 'icon-512.png', 'icon-512.svg',
  'screener/index.html', 'screener/screener.css', 'screener/screener.js',
  'screener/instruments.js', 'screener/india-listings.js', 'screener/us-listings.js', 'screener/quotes.js', 'screener/widgets.js'
];

await mkdir(resolve(output, 'screener'), { recursive: true });
await Promise.all(staticAssets.map(file => copyFile(resolve(root, file), resolve(output, file))));
const quoteApi = process.env.SCREENER_QUOTE_API_URL?.trim();
if (quoteApi) {
  const url = new URL(quoteApi);
  const isLocal = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if ((!isLocal && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash) {
    throw new Error('SCREENER_QUOTE_API_URL must be an HTTPS endpoint without embedded credentials or query parameters.');
  }
  const index = resolve(output, 'screener/index.html');
  const page = await readFile(index, 'utf8');
  const escaped = url.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
  await writeFile(index, page.replace('name="positionlab-quote-api" content=""', 'name="positionlab-quote-api" content="' + escaped + '"'));
}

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
