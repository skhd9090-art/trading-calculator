import { readFile, writeFile } from 'node:fs/promises';

const source = 'https://www.nasdaqtrader.com/dynamic/symdir/';
const output = new URL('../screener/us-listings.js', import.meta.url);
const files = ['nasdaqlisted.txt', 'otherlisted.txt'];

async function readDirectory(file, localPath) {
  if (localPath) return readFile(localPath, 'utf8');
  const response = await fetch(new URL(file, source), { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error('Nasdaq symbol directory returned HTTP ' + response.status);
  return response.text();
}

function parseDirectory(text, nasdaq) {
  const [header, ...rows] = text.trim().split(/\r?\n/);
  const fields = header.split('|');
  const symbolIndex = fields.indexOf(nasdaq ? 'Symbol' : 'ACT Symbol');
  const nameIndex = fields.indexOf('Security Name');
  const testIndex = fields.indexOf('Test Issue');
  const etfIndex = fields.indexOf('ETF');
  const exchangeIndex = fields.indexOf('Exchange');
  if ([symbolIndex, nameIndex, testIndex, etfIndex].includes(-1) || (!nasdaq && exchangeIndex < 0)) {
    throw new Error('Unexpected Nasdaq symbol directory header');
  }

  return rows.flatMap(row => {
    const values = row.split('|');
    const rawName = values[nameIndex];
    const symbol = values[symbolIndex];
    if (values[testIndex] !== 'N' || values[etfIndex] !== 'N' ||
        (!nasdaq && values[exchangeIndex] !== 'N') ||
        !/^[A-Z0-9][A-Z0-9.\-]*$/.test(symbol ?? '') ||
        !/\b(?:common (?:stock|shares)|ordinary (?:shares|stock)|capital stock|american depositary (?:shares|receipts))\b/i.test(rawName ?? '')) return [];

    const name = rawName
      .replace(/\s+-\s+(?:class [\w-]+\s+)?(?:common |ordinary |capital |american depositary ).*$/i, '')
      .replace(/\s+(?:class [\w-]+\s+)?(?:common stock|ordinary shares|common shares|capital stock)$/i, '')
      .trim();

    return [[nasdaq ? 'NASDAQ' : 'NYSE', symbol, name]];
  });
}

const directories = await Promise.all(files.map((file, index) => readDirectory(file, process.argv[index + 2])));
const listings = directories.flatMap((directory, index) => parseDirectory(directory, index === 0));
if (!listings.length) throw new Error('No usable equity listings found');
listings.sort((left, right) => left[1].localeCompare(right[1]) || left[0].localeCompare(right[0]));
await writeFile(output, '// Generated from Nasdaq Trader Symbol Directory reference files.\n' +
  '// Use npm run update:screener-symbols to refresh.\n' +
  'export const usListings = [\n' + listings.map(row => '  ' + JSON.stringify(row)).join(',\n') + '\n];\n');
console.log('Wrote ' + listings.length + ' NYSE and Nasdaq equity listings');
