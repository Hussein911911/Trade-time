/**
 * dataFeed.js
 * Multi-source Market Data Feed:
 * 1. Binance REST + WebSocket (Crypto & XAU/USD via PAXGUSDT 1:1 spot gold proxy)
 * 2. Cloudflare Pages Function /api/market (Live Forex & Gold via Yahoo/TwelveData)
 * 3. Realistic tick & candle simulator fallback for offline/local environments
 */
(function (global) {
  'use strict';

  const TradeTime = (global.TradeTime = global.TradeTime || {});

  class DataFeedManager {
    constructor() {
      this.ws = null;
      this.simTimer = null;
      this.fxPollTimer = null;
      this.sessionId = 0;
      this.candles = [];
      this.pairConfig = null;
      this.tfConfig = null;
      this.mode = 'SIMULATED';
      this.sourceLabel = 'SIMULATED';
      this.callbacks = {
        onHistory: null,
        onUpdate: null,
        onStatus: null,
      };
      this.lastPriceCache = {};
      this._drift = 0;
      this._regimeBars = 0;
    }

    setCallbacks({ onHistory, onUpdate, onStatus }) {
      this.callbacks.onHistory = onHistory;
      this.callbacks.onUpdate = onUpdate;
      this.callbacks.onStatus = onStatus;
    }

    stop() {
      this.sessionId++;
      if (this.ws) {
        try {
          this.ws.onopen = null;
          this.ws.onmessage = null;
          this.ws.onerror = null;
          this.ws.onclose = null;
          this.ws.close();
        } catch (e) {}
        this.ws = null;
      }
      if (this.simTimer) {
        clearInterval(this.simTimer);
        this.simTimer = null;
      }
      if (this.fxPollTimer) {
        clearInterval(this.fxPollTimer);
        this.fxPollTimer = null;
      }
    }

    async connect(pairConfig, tfConfig) {
      this.stop();
      const mySession = this.sessionId;
      this.pairConfig = pairConfig;
      this.tfConfig = tfConfig;

      // 1. Try Cloudflare Pages Function (/api/market) first for pure Forex pairs (e.g. GBP/USD)
      if (pairConfig.fxEndpoint && !pairConfig.binanceSymbol) {
        const fxOk = await this._tryFxEndpoint(pairConfig, tfConfig, mySession);
        if (mySession !== this.sessionId) return;
        if (fxOk) return;
      }

      // 2. Try Binance REST + WebSocket (BTC, ETH, SOL, XAU via PAXGUSDT, EUR via EURUSDT)
      if (pairConfig.binanceSymbol) {
        const binanceOk = await this._tryBinance(pairConfig, tfConfig, mySession);
        if (mySession !== this.sessionId) return;
        if (binanceOk) return;
      }

      // 3. If Binance failed on an FX/Gold pair, try /api/market as backup
      if (pairConfig.fxEndpoint) {
        const fxOk = await this._tryFxEndpoint(pairConfig, tfConfig, mySession);
        if (mySession !== this.sessionId) return;
        if (fxOk) return;
      }

      // 4. Seamless Simulator Fallback
      this._startSimulated(pairConfig, tfConfig, mySession);
    }

    async _tryFxEndpoint(pairConfig, tfConfig, mySession) {
      const url = `/api/market?symbol=${encodeURIComponent(pairConfig.symbol)}&interval=${encodeURIComponent(tfConfig.key)}`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);

      try {
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeout);
        if (!res.ok) return false;
        const data = await res.json();
        if (mySession !== this.sessionId) return true;
        if (!data?.ok || !Array.isArray(data.candles) || data.candles.length < 20) return false;

        this.candles = data.candles.map((c) => ({
          time: Number(c.time),
          open: this._round(c.open, pairConfig.decimals),
          high: this._round(c.high, pairConfig.decimals),
          low: this._round(c.low, pairConfig.decimals),
          close: this._round(c.close, pairConfig.decimals),
          volume: Number(c.volume || 100),
        }));

        const last = this.candles[this.candles.length - 1];
        this.lastPriceCache[pairConfig.symbol] = last.close;

        this.mode = 'LIVE';
        this.sourceLabel = data.source === 'TWELVEDATA' ? 'LIVE FX (TD)' : 'LIVE FX';
        this.callbacks.onStatus?.(this.mode, this.sourceLabel);
        this.callbacks.onHistory?.(this.candles.slice());

        // Poll /api/market every 8 seconds for fresh live quotes
        this.fxPollTimer = setInterval(async () => {
          if (mySession !== this.sessionId) return;
          try {
            const pollRes = await fetch(url);
            if (!pollRes.ok) return;
            const pollData = await pollRes.json();
            if (!pollData?.ok || !Array.isArray(pollData.candles) || !pollData.candles.length) return;
            if (mySession !== this.sessionId) return;

            const latest = pollData.candles[pollData.candles.length - 1];
            const candle = {
              time: Number(latest.time),
              open: this._round(latest.open, pairConfig.decimals),
              high: this._round(latest.high, pairConfig.decimals),
              low: this._round(latest.low, pairConfig.decimals),
              close: this._round(latest.close, pairConfig.decimals),
              volume: Number(latest.volume || 100),
            };
            const lastIdx = this.candles.length - 1;
            let isNewBar = false;
            if (lastIdx >= 0 && this.candles[lastIdx].time === candle.time) {
              this.candles[lastIdx] = candle;
            } else if (lastIdx < 0 || candle.time > this.candles[lastIdx].time) {
              this.candles.push(candle);
              if (this.candles.length > 350) this.candles.shift();
              isNewBar = true;
            }
            this.lastPriceCache[pairConfig.symbol] = candle.close;
            this.callbacks.onUpdate?.(candle, isNewBar, this.candles);
          } catch (e) {}
        }, 8000);

        return true;
      } catch (err) {
        clearTimeout(timeout);
        return false;
      }
    }

    async _tryBinance(pairConfig, tfConfig, mySession) {
      const sym = pairConfig.binanceSymbol;
      const interval = tfConfig.binance;
      const restUrl = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(interval)}&limit=200`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3200);

      try {
        const res = await fetch(restUrl, { signal: controller.signal });
        clearTimeout(timeout);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.json();
        if (mySession !== this.sessionId) return true;
        if (!Array.isArray(raw) || raw.length < 30) throw new Error('Invalid klines');

        this.candles = raw.map((k) => ({
          time: Math.floor(k[0] / 1000),
          open: parseFloat(k[1]),
          high: parseFloat(k[2]),
          low: parseFloat(k[3]),
          close: parseFloat(k[4]),
          volume: parseFloat(k[5]),
        }));

        const last = this.candles[this.candles.length - 1];
        this.lastPriceCache[pairConfig.symbol] = last.close;

        this.mode = 'LIVE';
        this.sourceLabel = sym === 'PAXGUSDT' ? 'LIVE GOLD' : 'LIVE STREAM';
        this.callbacks.onStatus?.(this.mode, this.sourceLabel);
        this.callbacks.onHistory?.(this.candles.slice());

        const wsUrl = `wss://stream.binance.com:9443/ws/${sym.toLowerCase()}@kline_${interval}`;
        const ws = new WebSocket(wsUrl);
        this.ws = ws;

        let gotWsMessage = false;
        const wsWatchdog = setTimeout(() => {
          if (!gotWsMessage && mySession === this.sessionId) {
            try { ws.close(); } catch (e) {}
            this._continueSimulatedFromHistory(pairConfig, tfConfig, mySession);
          }
        }, 4500);

        ws.onmessage = (event) => {
          if (mySession !== this.sessionId) return;
          gotWsMessage = true;
          clearTimeout(wsWatchdog);

          try {
            const msg = JSON.parse(event.data);
            const k = msg.k;
            if (!k) return;

            const candle = {
              time: Math.floor(k.t / 1000),
              open: parseFloat(k.o),
              high: parseFloat(k.h),
              low: parseFloat(k.l),
              close: parseFloat(k.c),
              volume: parseFloat(k.v),
            };

            const lastIdx = this.candles.length - 1;
            let isNewBar = false;
            if (lastIdx >= 0 && this.candles[lastIdx].time === candle.time) {
              this.candles[lastIdx] = candle;
            } else {
              this.candles.push(candle);
              if (this.candles.length > 350) this.candles.shift();
              isNewBar = true;
            }

            this.lastPriceCache[pairConfig.symbol] = candle.close;
            this.callbacks.onUpdate?.(candle, isNewBar, this.candles);
          } catch (err) {}
        };

        ws.onerror = () => {
          clearTimeout(wsWatchdog);
          if (mySession !== this.sessionId) return;
          this._continueSimulatedFromHistory(pairConfig, tfConfig, mySession);
        };

        ws.onclose = () => {
          clearTimeout(wsWatchdog);
          if (mySession !== this.sessionId) return;
          if (this.mode === 'LIVE') {
            this._continueSimulatedFromHistory(pairConfig, tfConfig, mySession);
          }
        };

        return true;
      } catch (err) {
        clearTimeout(timeout);
        return false;
      }
    }

    _startSimulated(pairConfig, tfConfig, mySession) {
      if (mySession !== this.sessionId) return;
      this.candles = this._generateRealisticHistory(pairConfig, tfConfig, 210);
      const last = this.candles[this.candles.length - 1];
      this.lastPriceCache[pairConfig.symbol] = last.close;

      this.mode = 'SIMULATED';
      this.sourceLabel = 'SIMULATED';
      this.callbacks.onStatus?.('SIMULATED', 'SIMULATED');
      this.callbacks.onHistory?.(this.candles.slice());
      this._startSimTicker(pairConfig, tfConfig, mySession);
    }

    _continueSimulatedFromHistory(pairConfig, tfConfig, mySession) {
      if (mySession !== this.sessionId) return;
      if (this.ws) {
        try { this.ws.close(); } catch (e) {}
        this.ws = null;
      }
      this.mode = 'SIMULATED';
      this.sourceLabel = 'SIMULATED';
      this.callbacks.onStatus?.('SIMULATED', 'SIMULATED');
      if (!this.simTimer) {
        this._startSimTicker(pairConfig, tfConfig, mySession);
      }
    }

    _generateRealisticHistory(pairConfig, tfConfig, count) {
      const tfSec = tfConfig.seconds;
      const nowSec = Math.floor(Date.now() / 1000);
      const currentBucket = Math.floor(nowSec / tfSec) * tfSec;
      const startBucket = currentBucket - (count - 1) * tfSec;

      const tfMinutes = tfSec / 60;
      const barSigma = pairConfig.baseVol * Math.sqrt(tfMinutes);
      const anchor = this.lastPriceCache[pairConfig.symbol] || pairConfig.basePrice;

      const rawCloses = [anchor];
      let drift = 0;
      for (let i = 1; i < count; i++) {
        if (i % 18 === 0) {
          drift = (Math.random() - 0.5) * barSigma * 0.65;
        }
        const shock = (Math.random() - 0.5) * 2 * barSigma;
        const prev = rawCloses[i - 1];
        const next = Math.max(prev * (1 + drift + shock), anchor * 0.55);
        rawCloses.push(next);
      }

      const endVal = rawCloses[rawCloses.length - 1];
      const scale = anchor / endVal;

      const candles = [];
      const baseVolAmount = pairConfig.assetClass === 'FOREX' ? 1200 : pairConfig.assetClass === 'GOLD' ? 450 : 180;

      let prevClose = rawCloses[0] * scale;
      for (let i = 0; i < count; i++) {
        const time = startBucket + i * tfSec;
        const close = rawCloses[i] * scale;
        const open = i === 0 ? close * (1 - (Math.random() - 0.5) * barSigma * 0.4) : prevClose;

        const bodyHigh = Math.max(open, close);
        const bodyLow = Math.min(open, close);
        const wickUp = Math.abs((Math.random() * 0.9 + 0.1) * barSigma * close);
        const wickDown = Math.abs((Math.random() * 0.9 + 0.1) * barSigma * close);

        const high = bodyHigh + wickUp;
        const low = Math.max(bodyLow - wickDown, bodyLow * 0.95);

        const rangeRatio = (high - low) / Math.max(close * barSigma, 1e-9);
        const volume = Number((baseVolAmount * (0.55 + Math.random() * 1.1 + rangeRatio * 0.45)).toFixed(2));

        candles.push({
          time,
          open: this._round(open, pairConfig.decimals),
          high: this._round(high, pairConfig.decimals),
          low: this._round(low, pairConfig.decimals),
          close: this._round(close, pairConfig.decimals),
          volume,
        });

        prevClose = candles[candles.length - 1].close;
      }

      this._drift = (Math.random() - 0.5) * barSigma * 0.35;
      this._regimeBars = 0;
      return candles;
    }

    _startSimTicker(pairConfig, tfConfig, mySession) {
      if (this.simTimer) clearInterval(this.simTimer);

      const tfSec = tfConfig.seconds;
      const tfMinutes = tfSec / 60;
      const barSigma = pairConfig.baseVol * Math.sqrt(tfMinutes);
      const tickSigma = barSigma * 0.24;

      this.simTimer = setInterval(() => {
        if (mySession !== this.sessionId || !this.candles.length) return;

        const nowSec = Math.floor(Date.now() / 1000);
        const bucket = Math.floor(nowSec / tfSec) * tfSec;
        const lastIdx = this.candles.length - 1;
        let current = this.candles[lastIdx];
        let isNewBar = false;

        this._regimeBars++;
        if (this._regimeBars > 14 + Math.floor(Math.random() * 16)) {
          this._regimeBars = 0;
          this._drift = (Math.random() - 0.5) * barSigma * 0.42;
        }

        const randomWave = (Math.random() - 0.5) * 2 * tickSigma;
        const stepPct = this._drift * 0.16 + randomWave;
        const rawNext = Math.max(current.close * (1 + stepPct), pairConfig.basePrice * 0.2);
        const nextPrice = this._round(rawNext, pairConfig.decimals);

        if (bucket > current.time) {
          const newCandle = {
            time: bucket,
            open: current.close,
            high: Math.max(current.close, nextPrice),
            low: Math.min(current.close, nextPrice),
            close: nextPrice,
            volume: Number((Math.random() * 40 + 12).toFixed(2)),
          };
          this.candles.push(newCandle);
          if (this.candles.length > 350) this.candles.shift();
          current = newCandle;
          isNewBar = true;
        } else {
          current.close = nextPrice;
          if (nextPrice > current.high) current.high = nextPrice;
          if (nextPrice < current.low) current.low = nextPrice;
          current.volume = Number((current.volume + Math.random() * 18 + 3).toFixed(2));
        }

        this.lastPriceCache[pairConfig.symbol] = current.close;
        this.callbacks.onUpdate?.({ ...current }, isNewBar, this.candles);
      }, 750);
    }

    _round(v, decimals) {
      const f = Math.pow(10, decimals);
      return Math.round(v * f) / f;
    }

    /**
     * Powers the MT5 Market Watch panel with live batched Binance 24hr tickers
     * and smooth simulated ticks for non-Binance/offline pairs.
     */
    startMarketWatch(getPairsFn, onWatchUpdate) {
      if (this.watchTimer) clearInterval(this.watchTimer);
      this.watchQuotes = this.watchQuotes || {};

      const poll = async () => {
        const pairs = getPairsFn() || [];
        const binancePairs = pairs.filter((p) => p.binanceSymbol);

        if (binancePairs.length > 0) {
          const syms = JSON.stringify(binancePairs.map((p) => p.binanceSymbol));
          try {
            const ctrl = new AbortController();
            const t = setTimeout(() => ctrl.abort(), 2800);
            const res = await fetch(
              `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(syms)}`,
              { signal: ctrl.signal }
            );
            clearTimeout(t);
            if (res.ok) {
              const rows = await res.json();
              if (Array.isArray(rows)) {
                rows.forEach((r) => {
                  const match = binancePairs.find((p) => p.binanceSymbol === r.symbol);
                  if (!match) return;
                  const price = parseFloat(r.lastPrice);
                  const chg = parseFloat(r.priceChangePercent);
                  if (Number.isFinite(price)) {
                    this.lastPriceCache[match.symbol] = price;
                    this.watchQuotes[match.symbol] = {
                      price: this._round(price, match.decimals),
                      changePct: Number.isFinite(chg) ? chg : 0,
                      live: true,
                    };
                  }
                });
              }
            }
          } catch (e) {
            // fallback to local ticks below
          }
        }

        // Ensure every pair has an entry (using live cache or smooth simulated quote)
        pairs.forEach((p) => {
          const prev = this.watchQuotes[p.symbol];
          const cached = this.lastPriceCache[p.symbol];
          if (cached && (!prev || this.pairConfig?.symbol === p.symbol)) {
            this.watchQuotes[p.symbol] = {
              price: this._round(cached, p.decimals),
              changePct: prev?.changePct ?? 0,
              live: prev?.live ?? (this.pairConfig?.symbol === p.symbol && this.mode === 'LIVE'),
            };
          } else if (!prev) {
            const base = cached || p.basePrice;
            this.watchQuotes[p.symbol] = {
              price: this._round(base, p.decimals),
              changePct: Number(((Math.random() - 0.48) * 0.45).toFixed(2)),
              live: false,
            };
          } else if (!prev.live && this.pairConfig?.symbol !== p.symbol) {
            const delta = (Math.random() - 0.5) * p.baseVol * 0.45;
            const nextP = this._round(prev.price * (1 + delta), p.decimals);
            this.watchQuotes[p.symbol] = {
              price: nextP,
              changePct: Number((prev.changePct + delta * 100).toFixed(2)),
              live: false,
            };
          }
        });

        onWatchUpdate?.({ ...this.watchQuotes });
      };

      poll();
      this.watchTimer = setInterval(poll, 3500);
    }
  }

  TradeTime.DataFeed = new DataFeedManager();
})(window);
