import { instrumentsById, registerTicker, starters } from './instruments.js';

const WATCHLIST_KEY = 'positionlab_screener_lists';
const QUOTES_KEY = 'positionlab_screener_quotes';
export const MAX_WATCHLIST_SIZE = 24;

function read(storage, key) {
  try {
    return JSON.parse(storage.getItem(key));
  } catch {
    return null;
  }
}

function write(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadWatchlists(storage) {
  const saved = read(storage, WATCHLIST_KEY);
  if (Array.isArray(saved?.customTickers)) {
    for (const entry of saved.customTickers.slice(0, MAX_WATCHLIST_SIZE * 2)) {
      if (entry) registerTicker(entry.venue, entry.symbol, entry.name);
    }
  }
  const active = saved?.active === 'benchmarks' ? 'benchmarks' : 'personal';
  const lists = Object.fromEntries(Object.entries(starters).map(([key, defaults]) => {
    const list = Array.isArray(saved?.lists?.[key]) ? saved.lists[key] : defaults;
    return [key, [...new Set(list.filter(id => instrumentsById.has(id)))].slice(0, MAX_WATCHLIST_SIZE)];
  }));
  const paused = Object.fromEntries(Object.entries(lists).map(([key, list]) => {
    const ids = new Set(Array.isArray(saved?.paused?.[key]) ? saved.paused[key] : []);
    return [key, list.filter(id => ids.has(id))];
  }));
  return { active, lists, paused };
}

export function saveWatchlists(storage, watchlists) {
  const ids = new Set(Object.values(watchlists.lists).flat());
  const customTickers = [...ids].flatMap(id => {
    const instrument = instrumentsById.get(id);
    if (!instrument?.manual) return [];
    const { venue, symbol, name } = instrument;
    return [{ venue, symbol, name }];
  });
  return write(storage, WATCHLIST_KEY, { ...watchlists, customTickers });
}

export const feedLabels = { live: 'Live', delayed: 'Delayed', 'end-of-day': 'End of day' };

function validQuote(quote, now) {
  if (!quote || !instrumentsById.has(quote.id) || !Number.isFinite(quote.price) ||
      !Object.hasOwn(feedLabels, quote.feed) || typeof quote.provider !== 'string' ||
      !quote.provider.trim() || typeof quote.asOf !== 'string' ||
      !Number.isFinite(Date.parse(quote.asOf)) || Date.parse(quote.asOf) > now + 60_000) return null;

  const instrument = instrumentsById.get(quote.id);
  if (quote.currency !== instrument.currency) return null;

  return {
    id: quote.id,
    price: quote.price,
    currency: quote.currency,
    changePercent: Number.isFinite(quote.changePercent) ? quote.changePercent : null,
    asOf: new Date(quote.asOf).toISOString(),
    feed: quote.feed,
    delayMinutes: quote.feed === 'delayed' && Number.isInteger(quote.delayMinutes) &&
      quote.delayMinutes > 0 ? quote.delayMinutes : null,
    provider: quote.provider.trim().slice(0, 80),
    session: ['open', 'closed', 'extended', 'continuous'].includes(quote.session) ? quote.session : null
  };
}

export function loadQuotes(storage, now = Date.now()) {
  const saved = read(storage, QUOTES_KEY);
  const quotes = new Map();
  if (Array.isArray(saved)) {
    for (const row of saved) {
      const quote = validQuote(row, now);
      if (quote && (!quotes.has(quote.id) || quote.asOf >= quotes.get(quote.id).asOf)) {
        quotes.set(quote.id, quote);
      }
    }
  }
  return quotes;
}

export function mergeQuotes(quotes, rows, requested, now = Date.now()) {
  const updated = new Set();
  for (const row of rows) {
    const quote = validQuote(row, now);
    if (!quote || !requested.has(quote.id)) continue;
    const previous = quotes.get(quote.id);
    if (previous && quote.asOf < previous.asOf) continue;

    quotes.set(quote.id, quote);
    updated.add(quote.id);
  }
  return updated;
}

export function saveQuotes(storage, quotes) {
  return write(storage, QUOTES_KEY, [...quotes.values()]);
}

export function statusForQuote(quote, offline, saved, now = Date.now()) {
  if (offline) return 'Saved offline';
  const age = now - Date.parse(quote.asOf);
  const freshWindow = quote.feed === 'delayed' ? ((quote.delayMinutes ?? 15) + 5) * 60_000 : 120_000;
  if (saved || (quote.session === 'open' || quote.session === 'continuous' || quote.session === 'extended') &&
      quote.feed !== 'end-of-day' && age > freshWindow) return 'Last saved';
  if (quote.session === 'closed' && quote.feed === 'live') return 'Last trade';
  return quote.feed === 'delayed' && quote.delayMinutes ? quote.delayMinutes + ' min delayed' : feedLabels[quote.feed];
}
