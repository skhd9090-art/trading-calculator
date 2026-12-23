// Keep quote rendering on TradingView's own origin so its data and storage
// remain separate from the PositionLab app.
const widgetTypes = { markets: 'market-overview', quote: 'tickers' };
const symbolPattern = /^[A-Z0-9_]+:[A-Z0-9.!_-]+$/;

export function tradingViewFrame(kind, instruments, title) {
  const symbols = instruments.filter(instrument => instrument.widget && symbolPattern.test(instrument.id));
  if (!symbols.length) return null;

  const type = widgetTypes[kind];
  const height = kind === 'markets' ? Math.max(150, 50 + 45 * symbols.length) : 72;
  const common = {
    width: '100%', height, colorTheme: 'light', isTransparent: false,
    utm_medium: 'widget_new', utm_campaign: type
  };
  const options = kind === 'markets'
    ? { ...common, showChart: false, showSymbolLogo: true, tabs: [{
      title: 'Watchlist',
      symbols: symbols.map(instrument => ({ s: instrument.id, d: instrument.name }))
    }] }
    : { ...common, symbols: [{ proName: symbols[0].id, title: symbols[0].id.split(':')[1] }] };
  const url = new URL('https://www.tradingview-widget.com/embed-widget/' + type + '/');
  url.searchParams.set('locale', 'en');
  url.hash = encodeURIComponent(JSON.stringify(options));

  const frame = document.createElement('iframe');
  frame.title = title;
  frame.className = 'provider-frame';
  frame.height = height;
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
  frame.referrerPolicy = 'origin';
  frame.src = url.href;
  return frame;
}

export function tradingViewCredit() {
  const credit = document.createElement('a');
  credit.className = 'provider-credit';
  credit.href = 'https://www.tradingview.com/';
  credit.target = '_blank';
  credit.rel = 'noopener noreferrer';
  credit.textContent = 'Market data by TradingView';
  return credit;
}
