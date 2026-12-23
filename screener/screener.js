import { initializePwa } from '../pwa.js';
import { alternativeQuoteFor, instrumentsById, matchesMarket, registerTicker, searchInstruments, symbolUrl } from './instruments.js';
import {
  feedLabels, loadQuotes, loadWatchlists, MAX_WATCHLIST_SIZE, mergeQuotes, saveQuotes,
  saveWatchlists, statusForQuote
} from './quotes.js';
import { tradingViewCredit, tradingViewFrame } from './widgets.js';

initializePwa();

const get = id => document.getElementById(id);
const storage = {
  getItem: key => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value)
};
const endpoint = document.querySelector('meta[name="positionlab-quote-api"]').content;
const watchlists = loadWatchlists(storage);
const quotes = endpoint ? loadQuotes(storage) : new Map();
const watchlist = get('watchlist');
const market = get('market');
const sort = get('sort');
const status = get('quote-status');
const refreshButton = get('refresh-quotes');
const rows = get('watch-rows');
const empty = get('watch-empty');
const editButton = get('edit-watchlist');
const watchFeedback = get('watch-feedback');
const credit = get('market-credit');
const browse = get('browse');
const search = get('instrument-search');
const browseMarket = get('browse-market');
const feedback = get('browse-feedback');
const searchAll = get('search-all-markets');
const manualTicker = get('manual-ticker');
const tickerForm = get('manual-ticker-form');
const tickerSymbol = get('manual-ticker-symbol');
const tickerExchange = get('manual-ticker-exchange');
const tickerName = get('manual-ticker-name');
const browseLimit = 30;
const detail = get('quote-detail');
const formats = new Map();

let visibleInstruments = [];
let editing = false;
let selected = null;
let refreshed = new Set();
let activeRequest = null;
let feedUnavailable = false;
let storageError = false;
let online = navigator.onLine !== false;

watchlist.value = watchlists.active;
credit.append(tradingViewCredit());
if (endpoint) {
  get('watch-controls').classList.add('has-sort');
  for (const option of sort.querySelectorAll('[data-direct-quotes]')) {
    option.disabled = false;
    option.hidden = false;
  }
  refreshButton.hidden = false;
} else {
  sort.parentElement.hidden = true;
}

function node(tag, value, className) {
  const element = document.createElement(tag);
  if (value != null) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function listItems() {
  return watchlists.lists[watchlists.active];
}

function pausedItems() {
  return watchlists.paused[watchlists.active];
}

function listName() {
  return watchlist.selectedOptions[0].textContent;
}

function persist() {
  storageError = !saveWatchlists(storage, watchlists);
}

function formatPrice(instrument, quote) {
  const isIndex = instrument.kind === 'Index';
  const formatKey = isIndex ? 'index' : quote.currency;
  if (!formats.has(formatKey)) {
    formats.set(formatKey, new Intl.NumberFormat('en', {
      style: isIndex ? 'decimal' : 'currency',
      ...(isIndex ? {} : { currency: quote.currency }),
      minimumFractionDigits: 2,
      maximumFractionDigits: 4
    }));
  }
  return formats.get(formatKey).format(quote.price);
}

function formatChange(value) {
  return value == null ? '—' : (value > 0 ? '+' : '') + value.toFixed(2) + '%';
}

function formatTime(value) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
  }).format(new Date(value));
}

function quoteStatus(quote) {
  return statusForQuote(quote, !online, !refreshed.has(quote.id));
}

function changeBasis(instrument) {
  if (instrument.kind === 'Crypto') return '24h';
  if (instrument.kind === 'Continuous futures') return 'vs settlement';
  return 'vs close';
}

function renderStatus() {
  let message = '';
  if (!online) {
    message = endpoint ? 'Offline · showing saved quotes where available.'
      : 'Offline · your watchlist is available. Market quotes need internet.';
  } else if (endpoint) {
    if (activeRequest) message = 'Refreshing quotes…';
    else if (feedUnavailable) message = 'Quote feed unavailable. Showing saved quotes where available.';
    else message = 'Quote source and freshness are shown per instrument.';
  }

  status.textContent = [message, storageError ? 'Changes could not be saved on this device.' : ''].filter(Boolean).join(' ');
  get('quote-status-row').hidden = (editing || !status.textContent) && !storageError;
  refreshButton.hidden = editing || !endpoint;
  refreshButton.disabled = !online || Boolean(activeRequest) || !visibleInstruments.length;
}

function updateVisibleInstruments(tracked) {
  visibleInstruments = tracked.filter(instrument => matchesMarket(instrument, market.value));

  if (sort.value === 'name') {
    visibleInstruments.sort((left, right) => left.name.localeCompare(right.name));
  } else if (sort.value === 'gainers' || sort.value === 'decliners') {
    const order = sort.value === 'gainers' ? 1 : -1;
    visibleInstruments.sort((left, right) => {
      const a = quotes.get(left.id)?.changePercent;
      const b = quotes.get(right.id)?.changePercent;
      if (a == null || b == null) return Number(a == null) - Number(b == null);
      return (b - a) * order;
    });
  }
}

function widgetCoverage(instrument) {
  if (instrument.widget === 'reference') return 'Reference quote';
  return feedLabels[instrument.widget];
}

function alternateQuoteLabel(instrument) {
  return instrument.venue === 'BSE' ? 'BSE · End of day' : 'FOREX.com · Indicative CFD';
}

function instrumentLabel(instrument) {
  const label = node('span', null, 'instrument');
  label.append(node('strong', instrument.name),
    node('small', instrument.symbol + ' · ' + instrument.venue + ' · ' + instrument.kind));
  return label;
}

function quoteLink(instrument, text, className = 'external') {
  const link = node('a', text, className);
  link.href = symbolUrl(instrument);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function trackingRow(instrument) {
  const row = node('li', null, 'watch-row');
  const button = node('button', null, 'watch-detail');
  button.type = 'button';
  button.dataset.watchAction = 'details';
  button.addEventListener('click', () => openQuote(instrument));
  button.append(instrumentLabel(instrument));

  const quote = quotes.get(instrument.id);
  const alternate = alternativeQuoteFor(instrument);
  const frame = !endpoint && online
    ? tradingViewFrame(alternate ?? instrument, instrument.name + ' quote from TradingView') : null;
  row.append(button);
  if (quote) {
    button.append(node('small', quoteStatus(quote), 'coverage'));
    const price = node('div', null, 'watch-price');
    const direction = quote.changePercent > 0 ? 'up' : quote.changePercent < 0 ? 'down' : '';
    price.append(node('strong', formatPrice(instrument, quote)),
      node('span', formatChange(quote.changePercent) + ' ' + changeBasis(instrument), direction));
    row.append(price);
  } else if (frame) {
    const coverage = alternate ? alternateQuoteLabel(alternate) : widgetCoverage(instrument);
    button.append(node('small', coverage, 'coverage'));
    frame.loading = 'lazy';
    row.append(frame);
  } else if (online) {
    const link = quoteLink(instrument, 'View quote ↗', 'external watch-link');
    link.setAttribute('aria-label', 'View ' + instrument.name + ' quote on TradingView');
    row.append(link);
  } else {
    row.append(node('span', '—', 'watch-price'));
  }
  return row;
}

function editRow(instrument, paused, index, length) {
  const row = node('li', null, 'watch-edit-row');
  const label = node('label', null, 'tracking-toggle');
  const checkbox = node('input');
  checkbox.type = 'checkbox';
  checkbox.checked = !paused;
  checkbox.dataset.watchAction = 'track';
  const name = instrument.name + ' (' + instrument.venue + ')';
  checkbox.setAttribute('aria-label', 'Track ' + name);
  checkbox.addEventListener('change', () => {
    const ids = pausedItems();
    if (checkbox.checked) ids.splice(ids.indexOf(instrument.id), 1);
    else ids.push(instrument.id);
    persist();
    renderWatchlist();
    watchFeedback.textContent = instrument.name + (checkbox.checked ? ' is now tracked.' : ' is paused.');
  });
  label.append(checkbox, instrumentLabel(instrument));

  const order = node('div', null, 'watch-order');
  for (const [offset, icon, action, disabled] of [
    [-1, '↑', 'up', index === 0],
    [1, '↓', 'down', index === length - 1]
  ]) {
    const button = node('button', icon, 'secondary');
    button.type = 'button';
    button.dataset.watchAction = action;
    button.disabled = disabled;
    button.setAttribute('aria-label', 'Move ' + name + ' ' + action);
    button.addEventListener('click', () => {
      const items = listItems();
      const from = items.indexOf(instrument.id);
      const to = from + offset;
      [items[from], items[to]] = [items[to], items[from]];
      sort.value = 'watchlist';
      persist();
      renderWatchlist();
      watchFeedback.textContent = instrument.name + ' moved to position ' + (to + 1) + ' of ' + items.length + '.';
    });
    order.append(button);
  }
  row.append(label, order);
  return row;
}

function renderWatchlist() {
  const instruments = listItems().map(id => instrumentsById.get(id));
  const paused = new Set(pausedItems());
  const tracked = instruments.filter(instrument => !paused.has(instrument.id));
  updateVisibleInstruments(tracked);

  const focused = document.activeElement;
  const focusedId = focused?.closest('[data-watch-id]')?.dataset.watchId;
  const focusedAction = focused?.dataset.watchAction;
  const shown = editing ? instruments : visibleInstruments;
  rows.replaceChildren(...shown.map((instrument, index) => {
    const row = editing ? editRow(instrument, paused.has(instrument.id), index, instruments.length)
      : trackingRow(instrument);
    row.dataset.watchId = instrument.id;
    return row;
  }));
  if (focusedId && focusedAction) {
    const row = [...rows.children].find(item => item.dataset.watchId === focusedId);
    const action = row?.querySelector('[data-watch-action="' + focusedAction + '"]:not(:disabled)')
      ?? row?.querySelector('.watch-order button:not(:disabled)');
    action?.focus({ preventScroll: true });
  }

  get('watchlist-count').textContent = tracked.length + ' tracked · ' + instruments.length + ' saved';
  empty.hidden = Boolean(shown.length);
  empty.textContent = !instruments.length ? 'Your watchlist is empty. Add an instrument to get started.'
    : !tracked.length ? 'Tracking is paused for every instrument. Use Edit watchlist to choose what to track.'
    : 'No tracked instruments in this market.';
  credit.hidden = !rows.querySelector('iframe');
  renderStatus();
}

function renderBrowse() {
  const matches = searchInstruments(search.value, browseMarket.value);
  const focusedId = document.activeElement?.dataset.toggleId;
  get('browse-summary').textContent = matches.length > browseLimit
    ? 'Showing ' + browseLimit + ' of ' + matches.length.toLocaleString() + ' matches. Refine your search to narrow the list.'
    : matches.length + (matches.length === 1 ? ' instrument' : ' instruments');
  get('add-to-list').textContent = listName();
  searchAll.hidden = Boolean(matches.length) || browseMarket.value === 'all';

  get('browse-rows').replaceChildren(...matches.slice(0, browseLimit).map(instrument => {
    const saved = listItems().includes(instrument.id);
    const row = node('li', null, 'browse-row');
    const label = node('div', null, 'instrument');
    label.append(node('strong', instrument.name),
      node('small', instrument.symbol + ' · ' + instrument.venue + ' · ' + instrument.kind));
    const toggle = node('button', saved ? '✓ Added' : '+ Add', 'secondary');
    toggle.type = 'button';
    toggle.dataset.toggleId = instrument.id;
    toggle.setAttribute('aria-pressed', String(saved));
    toggle.setAttribute('aria-label', (saved ? 'Remove ' : 'Add ') + instrument.name + ' (' + instrument.venue + ')');
    toggle.addEventListener('click', () => toggleWatch(instrument));
    row.append(label, toggle);
    return row;
  }));

  if (focusedId) get('browse-rows').querySelectorAll('[data-toggle-id]').forEach(button => {
    if (button.dataset.toggleId === focusedId) button.focus({ preventScroll: true });
  });

  if (!matches.length) {
    get('browse-rows').append(node('li', online
      ? 'No matches. Try another market or add the ticker below.'
      : 'No matches in the saved directory. You can still add a ticker below.', 'empty'));
  }
}

function toggleWatch(instrument) {
  const items = listItems();
  const index = items.indexOf(instrument.id);
  if (index >= 0) {
    items.splice(index, 1);
    const paused = pausedItems();
    const pausedIndex = paused.indexOf(instrument.id);
    if (pausedIndex >= 0) paused.splice(pausedIndex, 1);
  } else if (items.length < MAX_WATCHLIST_SIZE) {
    items.push(instrument.id);
  } else {
    feedback.textContent = 'This watchlist is full. Remove an instrument before adding another.';
    if (detail.open) get('detail-feedback').textContent = feedback.textContent;
    return;
  }
  persist();
  const message = instrument.name + (index >= 0 ? ' removed from ' : ' added to ') + listName() + '.';
  feedback.textContent = message;
  const focusAction = document.activeElement?.id === 'detail-watch-toggle';
  renderWatchlist();
  if (browse.open) renderBrowse();
  if (detail.open) {
    renderQuote();
    get('detail-feedback').textContent = message;
    if (focusAction) get('detail-watch-toggle').focus({ preventScroll: true });
  }
  if (endpoint) updateQuotes();
}

function openQuote(instrument) {
  selected = instrument;
  renderQuote();
  detail.showModal();
}

function addFact(facts, label, value) {
  if (!value) return;
  const row = node('div');
  row.append(node('dt', label), node('dd', value));
  facts.append(row);
}

function renderQuote() {
  if (!selected) return;
  const instrument = selected;
  const quote = quotes.get(instrument.id);
  const alternate = !endpoint ? alternativeQuoteFor(instrument) : null;
  const display = alternate ?? instrument;
  const frame = !endpoint && online ? tradingViewFrame(display, display.name + ' quote from TradingView') : null;
  get('quote-title').textContent = instrument.name;
  const content = get('quote-content');
  content.replaceChildren(node('p', instrument.symbol + ' · ' + instrument.venue + ' · ' + instrument.kind, 'identity'));

  if (quote) {
    const price = node('div', null, 'detail-price');
    price.append(node('strong', formatPrice(instrument, quote)),
      node('span', formatChange(quote.changePercent) + ' ' + changeBasis(instrument)),
      node('small', quoteStatus(quote)));
    content.append(price);
  } else if (frame) {
    if (alternate) {
      content.append(node('p', alternateQuoteLabel(alternate), 'quote-label'));
    }
    content.append(frame, tradingViewCredit());
  } else {
    content.append(node('p', online ? 'View this instrument’s price on TradingView.'
      : 'No saved quote for this instrument.', 'empty'));
  }

  const facts = node('dl', null, 'detail-facts');
  addFact(facts, 'Price unit', alternate?.venue === 'FOREX.com' ? null : instrument.unit);
  if (quote) {
    addFact(facts, 'As of', formatTime(quote.asOf));
    addFact(facts, 'Source', quote.provider);
    addFact(facts, 'Feed', quote.delayMinutes ? quote.delayMinutes + ' min delayed' : feedLabels[quote.feed]);
    addFact(facts, 'Market session', quote.session === 'continuous' ? '24/7' : quote.session);
  } else if (frame && !alternate) {
    addFact(facts, 'Quote access', 'TradingView · ' + widgetCoverage(instrument));
  }

  const actions = node('div', null, 'detail-actions');
  const toggle = node('button', listItems().includes(instrument.id) ? 'Remove from watchlist' : '+ Add to watchlist', 'secondary');
  toggle.type = 'button';
  toggle.id = 'detail-watch-toggle';
  toggle.addEventListener('click', () => toggleWatch(instrument));
  const linkLabel = alternate?.venue === 'BSE' ? 'View NSE quote ↗'
    : alternate ? 'View official index quote ↗' : 'View on TradingView ↗';
  actions.append(toggle, quoteLink(instrument, linkLabel));
  const detailFeedback = node('p', null, 'feedback');
  detailFeedback.id = 'detail-feedback';
  detailFeedback.setAttribute('role', 'status');
  content.append(facts, actions, detailFeedback);
}

async function updateQuotes() {
  const requested = new Set(visibleInstruments.filter(instrument => !instrument.manual).map(instrument => instrument.id));
  activeRequest?.abort();
  activeRequest = null;
  if (!endpoint || editing || !online || !requested.size) {
    renderStatus();
    return;
  }

  const request = new AbortController();
  activeRequest = request;
  renderStatus();
  const timeout = setTimeout(() => request.abort(), 8_000);
  try {
    const url = new URL(endpoint);
    url.searchParams.set('symbols', [...requested].join(','));
    const response = await fetch(url, {
      signal: request.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store'
    });
    if (!response.ok) throw new Error('Quote feed unavailable');
    const payload = await response.json();
    if (!Array.isArray(payload.quotes)) throw new Error('Unexpected quote response');
    if (activeRequest !== request) return;

    refreshed = mergeQuotes(quotes, payload.quotes, requested);
    feedUnavailable = refreshed.size === 0;
    saveQuotes(storage, quotes);
  } catch {
    if (activeRequest === request) {
      refreshed.clear();
      feedUnavailable = true;
    }
  } finally {
    clearTimeout(timeout);
    if (activeRequest === request) {
      activeRequest = null;
      renderWatchlist();
      if (detail.open) renderQuote();
    }
  }
}

function switchMarket() {
  renderWatchlist();
  if (endpoint) updateQuotes();
}

editButton.addEventListener('click', () => {
  editing = !editing;
  editButton.textContent = editing ? 'Done' : 'Edit watchlist';
  get('tracking-heading').textContent = editing ? 'Edit watchlist' : 'Tracking';
  get('watchlist-help').hidden = !editing;
  market.disabled = editing;
  sort.disabled = editing;
  watchFeedback.textContent = '';
  switchMarket();
});

get('open-browse').addEventListener('click', () => {
  search.value = '';
  browseMarket.value = 'all';
  tickerForm.reset();
  tickerExchange.value = market.value === 'us' ? 'NASDAQ' : 'NSE';
  manualTicker.open = false;
  feedback.textContent = '';
  renderBrowse();
  browse.showModal();
});

watchlist.addEventListener('change', () => {
  watchlists.active = watchlist.value;
  persist();
  switchMarket();
});
market.addEventListener('change', switchMarket);
sort.addEventListener('change', renderWatchlist);

manualTicker.addEventListener('toggle', () => {
  if (!manualTicker.open || tickerSymbol.value) return;
  const typed = search.value.trim();
  const qualified = /^(NSE|BSE|NASDAQ|NYSE):([A-Z0-9&._-]+)$/i.exec(typed);
  if (qualified) {
    tickerExchange.value = qualified[1].toUpperCase();
    tickerSymbol.value = qualified[2].toUpperCase();
  } else if (/^[A-Z0-9][A-Z0-9&._-]{0,15}$/.test(typed)) {
    tickerSymbol.value = typed;
  }
});

tickerSymbol.addEventListener('input', () => tickerSymbol.setCustomValidity(''));
tickerForm.addEventListener('submit', event => {
  event.preventDefault();
  if (listItems().length >= MAX_WATCHLIST_SIZE) {
    feedback.textContent = 'This watchlist is full. Remove an instrument before adding another.';
    return;
  }

  const instrument = registerTicker(tickerExchange.value, tickerSymbol.value, tickerName.value);
  if (!instrument) {
    tickerSymbol.setCustomValidity('Enter the exchange ticker, for example ORIANA or PYPL.');
    tickerSymbol.reportValidity();
    return;
  }

  if (listItems().includes(instrument.id)) {
    feedback.textContent = instrument.name + ' is already on ' + listName() + '.';
    return;
  }

  search.value = instrument.symbol;
  browseMarket.value = 'all';
  tickerForm.reset();
  tickerExchange.value = instrument.venue;
  manualTicker.open = false;
  toggleWatch(instrument);
  search.focus();
});
function refreshBrowseResults() {
  feedback.textContent = '';
  renderBrowse();
}
search.addEventListener('input', refreshBrowseResults);
browseMarket.addEventListener('change', refreshBrowseResults);
searchAll.addEventListener('click', () => {
  browseMarket.value = 'all';
  refreshBrowseResults();
  search.focus();
});
refreshButton.addEventListener('click', updateQuotes);
detail.addEventListener('close', () => { selected = null; });

function connectionChanged() {
  online = navigator.onLine !== false;
  refreshed.clear();
  switchMarket();
  if (detail.open) renderQuote();
}

window.addEventListener('online', connectionChanged);
window.addEventListener('offline', connectionChanged);

renderWatchlist();
if (endpoint) {
  updateQuotes();
  setInterval(() => { if (!document.hidden && !editing && online && !activeRequest) updateQuotes(); }, 60_000);
}
