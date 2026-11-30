# TRADE-TIME — Multi-Asset Scalping Terminal

A fast, standalone dark-mode scalping trading terminal supporting multi-timeframe analysis (`1m`, `5m`, `15m`, `1H`, `4H`) and multi-asset execution monitoring (`BTC/USDT`, `ETH/USDT`, `SOL/USDT`, `XAU/USD`, `EUR/USD`, `GBP/USD`, plus custom symbols).

## Features

- **Interactive Candlestick Chart:** Powered by `lightweight-charts` v4 (CDN + local vendor & HTML5 Canvas fallback) with volume histogram, EMA 9/21 overlays, `BUY`/`SELL` arrow markers, and labeled `ENTRY`, `TP1`, `TP2`, and `SL` horizontal price lines.
- **Adaptive Signal Engine (`SignalEngine`):** Combines dynamic ATR volatility scaling, EMA trend alignment, RSI momentum/pullback conditions, candle/breakout structure, and relative volume into a calibrated `55%–96%` confidence score.
- **Live Data + Seamless Fallback (`DataFeed`):** Connects `BTC/USDT`, `ETH/USDT`, `SOL/USDT` (and custom `*/USDT` pairs) to Binance REST/WebSocket klines when reachable, and seamlessly switches to a realistic real-time tick & candle simulator for `XAU/USD`, `EUR/USD`, `GBP/USD`, custom symbols, or offline environments.
- **Automated Bot & Outcome Tracking:** Tracks open signals against incoming price action (`OPEN` → `TP1 HIT` → `TP2 HIT` / `SL HIT`), updates live session stats (`Wins`, `Losses`, `Win Rate %`, `Net P&L`), and persists session state in `localStorage`.
- **Risk & Position Calculator:** Real-time position/lot size and target profit projection scaled by account balance, risk %, and active SL distance.

## Running Locally

Open `index.html` directly in a browser or serve the folder with any static HTTP server:

```bash
python3 -m http.server 8080 --bind 0.0.0.0
```
