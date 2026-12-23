// Catalogue identifiers are stable across watchlist and quote storage.
const equity = (venue, symbol, name, market, currency, widget) => ({
  id: venue + ':' + symbol, symbol, name, venue, market, currency,
  kind: 'Equity', unit: currency + ' per share', widget
});

const index = (venue, symbol, name, market, currency, widget) => ({
  id: venue + ':' + symbol, symbol, name, venue, market, currency,
  kind: 'Index', unit: 'Index points', widget
});

const crypto = (symbol, name) => ({
  id: 'COINBASE:' + symbol + 'USD', symbol: symbol + '/USD', name, venue: 'Coinbase',
  market: 'crypto', kind: 'Crypto', currency: 'USD', unit: 'USD per ' + symbol, widget: 'live'
});

const future = (venue, symbol, name, unit) => ({
  id: venue + ':' + symbol, symbol, name, venue, market: 'commodities',
  kind: 'Continuous futures', currency: 'USD', unit
});

const reference = (symbol, name, kind, unit) => ({
  id: 'TVC:' + symbol, symbol, name, venue: 'TradingView', market: 'commodities',
  kind, currency: 'USD', unit, widget: 'reference'
});

export const instruments = [
  index('NSE', 'NIFTY', 'Nifty 50', 'india', 'INR'),
  index('BSE', 'SENSEX', 'Sensex', 'india', 'INR', 'end-of-day'),
  index('NSE', 'BANKNIFTY', 'Nifty Bank', 'india', 'INR'),
  ...[
    ['RELIANCE', 'Reliance Industries'], ['TCS', 'Tata Consultancy Services'],
    ['INFY', 'Infosys'], ['HDFCBANK', 'HDFC Bank'], ['ICICIBANK', 'ICICI Bank'],
    ['SBIN', 'State Bank of India'], ['BHARTIARTL', 'Bharti Airtel'],
    ['ITC', 'ITC'], ['LT', 'Larsen & Toubro'], ['TATAMOTORS', 'Tata Motors']
  ].flatMap(([symbol, name]) => [
    equity('NSE', symbol, name, 'india', 'INR'),
    equity('BSE', symbol, name, 'india', 'INR', 'end-of-day')
  ]),
  index('SP', 'SPX', 'S&P 500', 'us', 'USD'),
  index('NASDAQ', 'NDX', 'Nasdaq-100', 'us', 'USD'),
  index('DJ', 'DJI', 'Dow Jones Industrial Average', 'us', 'USD'),
  ...[
    ['NASDAQ', 'AAPL', 'Apple'], ['NASDAQ', 'MSFT', 'Microsoft'],
    ['NASDAQ', 'NVDA', 'Nvidia'], ['NASDAQ', 'GOOGL', 'Alphabet'],
    ['NASDAQ', 'AMZN', 'Amazon'], ['NASDAQ', 'META', 'Meta Platforms'],
    ['NASDAQ', 'TSLA', 'Tesla'], ['NASDAQ', 'AVGO', 'Broadcom'],
    ['NYSE', 'JPM', 'JPMorgan Chase'], ['NASDAQ', 'WMT', 'Walmart'],
    ['NYSE', 'XOM', 'Exxon Mobil'], ['NYSE', 'V', 'Visa']
  ].map(([venue, symbol, name]) => equity(venue, symbol, name, 'us', 'USD', 'delayed')),
  crypto('BTC', 'Bitcoin'),
  crypto('ETH', 'Ethereum'),
  crypto('SOL', 'Solana'),
  crypto('XRP', 'XRP'),
  crypto('DOGE', 'Dogecoin'),
  crypto('ADA', 'Cardano'),
  reference('GOLD', 'Gold reference', 'Reference price', 'USD per troy ounce'),
  reference('USOIL', 'WTI crude reference', 'CFD reference', 'USD per barrel'),
  future('COMEX', 'GC1!', 'Gold futures', 'USD per troy ounce'),
  future('NYMEX', 'CL1!', 'WTI crude futures', 'USD per barrel')
];

export const instrumentsById = new Map(instruments.map(instrument => [instrument.id, instrument]));

export const starters = {
  personal: ['BSE:SENSEX', 'BSE:RELIANCE', 'NASDAQ:AAPL', 'SP:SPX', 'COINBASE:BTCUSD', 'TVC:GOLD', 'TVC:USOIL'],
  benchmarks: ['NSE:NIFTY', 'BSE:SENSEX', 'SP:SPX', 'NASDAQ:NDX', 'COINBASE:BTCUSD', 'COMEX:GC1!', 'NYMEX:CL1!']
};

export function matchesMarket(instrument, market) {
  return market === 'all' || instrument.market === market ||
    (market === 'indices' && instrument.kind === 'Index');
}

export function searchInstruments(query, market) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return instruments.filter(instrument => {
    if (!matchesMarket(instrument, market)) return false;
    const searchable = [instrument.name, instrument.symbol, instrument.id, instrument.kind,
      instrument.market === 'us' ? 'United States' : instrument.market].join(' ').toLowerCase();
    return words.every(word => searchable.includes(word));
  });
}

export function symbolUrl(instrument) {
  return 'https://www.tradingview.com/chart/?symbol=' + encodeURIComponent(instrument.id);
}
