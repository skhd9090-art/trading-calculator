// Keep quote rendering on TradingView's own origin so its data and storage
// remain separate from the PositionLab app.
const symbolPattern = /^[A-Z0-9_]+:[A-Z0-9.!_-]+$/;

export function tradingViewFrame(instrument, title) {
  if (!instrument.widget || !symbolPattern.test(instrument.id)) return null;
  const height = 72;
  const options = {
    width: '100%', height, colorTheme: 'light', isTransparent: true,
    utm_medium: 'widget_new', utm_campaign: 'tickers',
    symbols: [{ proName: instrument.id, title: instrument.id.split(':')[1] }]
  };
  const url = new URL('https://www.tradingview-widget.com/embed-widget/tickers/');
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
