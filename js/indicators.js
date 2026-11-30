/**
 * indicators.js
 * Pure technical analysis indicator calculations:
 * EMA, SMA, Wilder's RSI, Wilder's ATR, and market microstructure helpers.
 */
(function (global) {
  'use strict';

  const TradeTime = (global.TradeTime = global.TradeTime || {});

  function calcSMA(values, period) {
    const out = new Array(values.length).fill(null);
    if (!values.length || period <= 0) return out;
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      sum += values[i];
      if (i >= period) sum -= values[i - period];
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  }

  function calcEMA(values, period) {
    const out = new Array(values.length).fill(null);
    if (values.length < period || period <= 0) return out;
    const k = 2 / (period + 1);

    let seed = 0;
    for (let i = 0; i < period; i++) seed += values[i];
    let ema = seed / period;
    out[period - 1] = ema;

    for (let i = period; i < values.length; i++) {
      ema = values[i] * k + ema * (1 - k);
      out[i] = ema;
    }
    return out;
  }

  /**
   * Wilder's Relative Strength Index (RSI)
   */
  function calcRSI(closes, period = 14) {
    const out = new Array(closes.length).fill(null);
    if (closes.length <= period) return out;

    let avgGain = 0;
    let avgLoss = 0;
    for (let i = 1; i <= period; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) avgGain += diff;
      else avgLoss += -diff;
    }
    avgGain /= period;
    avgLoss /= period;

    out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

    for (let i = period + 1; i < closes.length; i++) {
      const diff = closes[i] - closes[i - 1];
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;

      if (avgLoss === 0) out[i] = 100;
      else {
        const rs = avgGain / avgLoss;
        out[i] = 100 - 100 / (1 + rs);
      }
    }
    return out;
  }

  /**
   * Wilder's Average True Range (ATR)
   */
  function calcATR(candles, period = 14) {
    const out = new Array(candles.length).fill(null);
    if (candles.length <= period) return out;

    const trs = new Array(candles.length).fill(0);
    trs[0] = candles[0].high - candles[0].low;
    for (let i = 1; i < candles.length; i++) {
      const c = candles[i];
      const prevClose = candles[i - 1].close;
      trs[i] = Math.max(
        c.high - c.low,
        Math.abs(c.high - prevClose),
        Math.abs(c.low - prevClose)
      );
    }

    let atr = 0;
    for (let i = 1; i <= period; i++) atr += trs[i];
    atr /= period;
    out[period] = atr;

    for (let i = period + 1; i < candles.length; i++) {
      atr = (atr * (period - 1) + trs[i]) / period;
      out[i] = atr;
    }
    return out;
  }

  function computeIndicatorBundle(candles) {
    if (!candles || candles.length < 25) return null;
    const closes = candles.map((c) => c.close);
    const volumes = candles.map((c) => c.volume || 0);

    const ema9 = calcEMA(closes, 9);
    const ema21 = calcEMA(closes, 21);
    const rsi14 = calcRSI(closes, 14);
    const atr14 = calcATR(candles, 14);
    const volSma20 = calcSMA(volumes, 20);

    const lastIdx = candles.length - 1;
    const last = candles[lastIdx];

    return {
      ema9,
      ema21,
      rsi14,
      atr14,
      volSma20,
      latest: {
        price: last.close,
        ema9: ema9[lastIdx],
        ema21: ema21[lastIdx],
        rsi: rsi14[lastIdx],
        atr: atr14[lastIdx],
        relVol:
          volSma20[lastIdx] && volSma20[lastIdx] > 0
            ? (last.volume || 0) / volSma20[lastIdx]
            : 1,
      },
    };
  }

  TradeTime.Indicators = {
    calcSMA,
    calcEMA,
    calcRSI,
    calcATR,
    computeIndicatorBundle,
  };
})(window);
