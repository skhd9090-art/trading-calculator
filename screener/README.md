# Screener quote sources

Without a quote API, the Screener displays TradingView’s official embedded quotes for supported symbols. The watchlist and catalogue are stored and usable offline. The app links out for symbols without embedded coverage, and embedded prices stay within the provider frame. The gold and WTI reference widgets are distinct instruments from the COMEX and NYMEX futures.

## Optional native quotes

Build with `SCREENER_QUOTE_API_URL=https://quotes.example.com/snapshot` or set the GitHub Actions repository variable `SCREENER_QUOTE_API_URL`. Use a publicly reachable HTTPS endpoint with CORS for the PositionLab origin. Keep upstream credentials on the server and configure a provider plan that permits public display and local caching. The browser only requests symbols from the catalogue.

The endpoint receives a GET request with a comma-separated `symbols` query parameter. Return supported symbols in a `quotes` array. Omit symbols you cannot price. The response must use the instrument's native currency and quote timestamp.

```json
{
  "quotes": [
    {
      "id": "NASDAQ:AAPL",
      "currency": "USD",
      "price": 231.48,
      "changePercent": 1.06,
      "asOf": "2026-12-22T15:45:00Z",
      "feed": "delayed",
      "delayMinutes": 15,
      "provider": "Licensed feed name",
      "session": "open"
    }
  ]
}
```

Set `feed` to `live`, `delayed`, or `end-of-day`. `delayMinutes` applies to delayed feeds. `session` can be `open`, `closed`, `extended`, or `continuous`. Supply percentage change versus the prior close for equities and indices, versus the prior settlement for futures, and over 24 hours for crypto. Set `changePercent` to null when unavailable. The values above are sample data.

Native quotes refresh once a minute while the tab is visible. The Screener preserves the latest valid quote per symbol and labels saved quotes during service errors or offline use.

## US equity search

The bundled US equity reference directory uses Nasdaq Trader's publicly available Nasdaq and other-exchange symbol lists. It includes 5,000+ Nasdaq and NYSE common shares and ADS listings, for symbol/name lookup only. Refresh it with `npm run update:screener-symbols`, then build and publish the site again. Indian, index, commodity, and crypto entries remain a curated catalogue.
