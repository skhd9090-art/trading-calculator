import test from 'node:test';
import assert from 'node:assert/strict';
import { alternativeQuoteFor, matchesMarket, searchInstruments, instrumentsById, registerTicker, symbolUrl } from '../screener/instruments.js';
import { loadQuotes, loadWatchlists, mergeQuotes, saveQuotes, saveWatchlists, statusForQuote } from '../screener/quotes.js';

function memoryStorage() {
  const values = new Map();
  return { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
}

const now = Date.parse('2026-12-22T15:45:00Z');
const quote = {
  id: 'NASDAQ:AAPL', provider: 'Test feed', price: 231.48, currency: 'USD',
  asOf: '2026-12-22T15:30:00Z', changePercent: 1.06,
  feed: 'delayed', delayMinutes: 15, session: 'open'
};

test('search resolves duplicate Indian listings and cross-market indices', () => {
  assert.deepEqual(searchInstruments('Reliance', 'india').slice(0, 2).map(row => row.id), ['NSE:RELIANCE', 'BSE:RELIANCE']);
  assert.deepEqual(searchInstruments('SOL', 'crypto').map(row => row.id), ['COINBASE:SOLUSD']);
  assert.ok(matchesMarket(instrumentsById.get('NASDAQ:NDX'), 'indices'));
  assert.ok(!matchesMarket(instrumentsById.get('NASDAQ:AAPL'), 'indices'));
});

test('search covers both reported listings and additional Nasdaq and NYSE equities', () => {
  assert.equal(searchInstruments('PayPal', 'all')[0].id, 'NASDAQ:PYPL');
  assert.equal(searchInstruments('PayPal Holdings', 'all')[0].id, 'NASDAQ:PYPL');
  assert.equal(searchInstruments('Anthropic', 'all')[0].id, 'NASDAQ:ANT');
  assert.equal(searchInstruments('Anthropic PBC', 'all')[0].id, 'NASDAQ:ANT');
  assert.equal(searchInstruments('ANT', 'us')[0].id, 'NASDAQ:ANT');
  assert.equal(searchInstruments('CrowdStrike', 'all')[0].id, 'NASDAQ:CRWD');
  assert.ok(searchInstruments('Berkshire Hathaway', 'us').some(row => row.id.startsWith('NYSE:BRK')));
});

test('Indian catalogue covers NSE and BSE, including SME listings and common company aliases', () => {
  assert.equal(searchInstruments('Oriana', 'india')[0].id, 'NSE:ORIANA');
  assert.deepEqual(searchInstruments('Insolation Solar', 'india').map(row => row.id), ['NSE:INA', 'BSE:INA']);
  assert.deepEqual(searchInstruments('INA Solar', 'india').map(row => row.id), ['NSE:INA', 'BSE:INA']);
  assert.equal(searchInstruments('543620', 'india')[0].id, 'BSE:INA');
  assert.equal(searchInstruments('Alpex Solar', 'india')[0].id, 'NSE:ALPEXSOLAR');
  assert.ok(searchInstruments('', 'india').length >= 5000);
});

test('alternative quotes preserve the exchange listing or benchmark being tracked', () => {
  const kpi = instrumentsById.get('NSE:KPIGREEN');
  assert.equal(searchInstruments('542323', 'india')[0].id, 'BSE:KPIGREEN');
  assert.equal(alternativeQuoteFor(kpi).id, 'BSE:KPIGREEN');
  assert.equal(alternativeQuoteFor(kpi).widget, 'end-of-day');
  const spx = instrumentsById.get('SP:SPX');
  assert.equal(alternativeQuoteFor(spx).id, 'FOREXCOM:SPXUSD');
  assert.equal(alternativeQuoteFor(spx).widget, 'reference');
  assert.equal(alternativeQuoteFor(instrumentsById.get('DJ:DJI')).id, 'FOREXCOM:DJI');
  for (const instrument of [kpi, spx, instrumentsById.get('DJ:DJI')]) {
    assert.equal(new URL(symbolUrl(instrument)).searchParams.get('symbol'), instrument.id);
  }
  assert.equal(alternativeQuoteFor(instrumentsById.get('NSE:ORIANA')), undefined);
});

test('valid custom exchange tickers persist without replacing listed symbols', () => {
  const storage = memoryStorage();
  const watchlists = loadWatchlists(storage);
  const custom = registerTicker('NSE', '  CUSTOM-TEST  ', 'Example Company');
  assert.equal(custom.id, 'NSE:CUSTOM-TEST');
  assert.equal(custom.manual, true);
  assert.equal(registerTicker('NSE', 'ORIANA', 'Wrong name').name, 'Oriana Power');
  assert.equal(registerTicker('NYSE', '<invalid>', ''), null);
  assert.equal(registerTicker('OTC', 'VALID', ''), null);
  watchlists.lists.personal.push(custom.id);
  assert.ok(saveWatchlists(storage, watchlists));
  instrumentsById.delete(custom.id);
  assert.ok(loadWatchlists(storage).lists.personal.includes(custom.id));
  assert.equal(searchInstruments('Example Company', 'india')[0].id, custom.id);
  instrumentsById.delete(custom.id);
});

test('watchlists persist additions and empty lists without reseeding', () => {
  const storage = memoryStorage();
  const watchlists = loadWatchlists(storage);
  watchlists.active = 'benchmarks';
  watchlists.lists.personal.length = 0;
  watchlists.lists.benchmarks.push('COINBASE:SOLUSD');
  assert.ok(saveWatchlists(storage, watchlists));
  assert.deepEqual(loadWatchlists(storage), watchlists);
});

test('existing watchlists retain their order and migrate with every saved instrument tracked', () => {
  const storage = memoryStorage();
  const personal = ['NSE:KPIGREEN', 'NASDAQ:AAPL', 'SP:SPX'];
  storage.setItem('positionlab_screener_lists', JSON.stringify({
    active: 'personal', lists: { personal, benchmarks: ['SP:SPX'] }
  }));
  const state = loadWatchlists(storage);
  assert.deepEqual(state.lists.personal, personal);
  assert.deepEqual(state.paused, { personal: [], benchmarks: [] });

  state.lists.personal.reverse();
  state.paused.personal.push('SP:SPX', 'SP:SPX', 'NSE:ORIANA');
  saveWatchlists(storage, state);
  const restored = loadWatchlists(storage);
  assert.deepEqual(restored.lists.personal, ['SP:SPX', 'NASDAQ:AAPL', 'NSE:KPIGREEN']);
  assert.deepEqual(restored.paused, { personal: ['SP:SPX'], benchmarks: [] });
});

test('quote updates preserve newer cached rows and reject wrong currencies', () => {
  const quotes = new Map();
  const requested = new Set([quote.id, 'NASDAQ:NVDA']);
  assert.deepEqual([...mergeQuotes(quotes, [quote], requested, now)], [quote.id]);
  assert.equal(mergeQuotes(quotes, [
    { ...quote, price: 1, asOf: '2026-12-22T15:29:00Z' },
    { ...quote, id: 'NASDAQ:NVDA', currency: 'INR' },
    { ...quote, id: 'NASDAQ:TSLA' },
    { ...quote, price: 99, asOf: '2026-12-22T15:48:00Z' }
  ], requested, now).size, 0);
  assert.equal(quotes.get(quote.id).price, quote.price);
  assert.equal(quotes.size, 1);
});

test('cached quotes retain source time and identify delayed, stale and offline states', () => {
  const storage = memoryStorage();
  const quotes = new Map();
  mergeQuotes(quotes, [quote], new Set([quote.id]), now);
  assert.ok(saveQuotes(storage, quotes));
  const saved = loadQuotes(storage, now).get(quote.id);
  assert.equal(saved.asOf, '2026-12-22T15:30:00.000Z');
  assert.equal(statusForQuote(saved, false, false, now), '15 min delayed');
  assert.equal(statusForQuote(saved, false, false, now + 6 * 60_000), 'Last saved');
  assert.equal(statusForQuote(saved, true, false, now), 'Saved offline');
});
