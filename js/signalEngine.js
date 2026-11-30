/**
 * signalEngine.js
 * Adaptive Multi-Timeframe & Multi-Asset Scalping Signal Engine.
 * Combines dynamic ATR volatility, EMA trend alignment, RSI momentum,
 * candle/breakout structure, and volume strength to score setups (55%-96%)
 * and automatically track trade outcomes (OPEN -> TP1 HIT -> TP2 HIT / SL HIT).
 */
(function (global) {
  'use strict';

  const TradeTime = (global.TradeTime = global.TradeTime || {});

  function roundTo(val, decimals) {
    const f = Math.pow(10, decimals);
    return Math.round(val * f) / f;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  /**
   * Evaluate the current candle series and compute directional confluence & setup.
   * @param {Array} candles
   * @param {Object} pairConfig
   * @param {Object} tfConfig
   * @param {Object} options { minConfidence: number, force: boolean }
   */
  function evaluate(candles, pairConfig, tfConfig, options = {}) {
    if (!candles || candles.length < 30) {
      return {
        ready: false,
        shouldEmit: false,
        confidence: 0,
        bias: 'NEUTRAL',
        summary: 'Collecting initial bars...',
      };
    }

    const bundle = TradeTime.Indicators.computeIndicatorBundle(candles);
    if (!bundle || bundle.latest.atr == null || bundle.latest.rsi == null || bundle.latest.ema21 == null) {
      return {
        ready: false,
        shouldEmit: false,
        confidence: 0,
        bias: 'NEUTRAL',
        summary: 'Warming up indicators...',
      };
    }

    const idx = candles.length - 1;
    const prevIdx = idx - 1;
    const c = candles[idx];
    const prev = candles[prevIdx];

    const ema9 = bundle.ema9[idx];
    const ema9Prev = bundle.ema9[prevIdx] ?? ema9;
    const ema21 = bundle.ema21[idx];
    const ema21Prev = bundle.ema21[prevIdx] ?? ema21;
    const rsi = bundle.rsi14[idx];
    const rsiPrev = bundle.rsi14[prevIdx] ?? rsi;
    const atr = bundle.atr14[idx];
    const relVol = bundle.latest.relVol || 1;

    const price = c.close;
    const range = Math.max(c.high - c.low, 1e-10);
    const body = Math.abs(c.close - c.open);
    const bodyRatio = body / range;
    const upperWick = c.high - Math.max(c.open, c.close);
    const lowerWick = Math.min(c.open, c.close) - c.low;

    // 8-bar swing structure excluding current bar
    let swingHigh = -Infinity;
    let swingLow = Infinity;
    for (let i = Math.max(0, idx - 8); i < idx; i++) {
      if (candles[i].high > swingHigh) swingHigh = candles[i].high;
      if (candles[i].low < swingLow) swingLow = candles[i].low;
    }

    let bullScore = 0;
    let bearScore = 0;
    const bullFactors = [];
    const bearFactors = [];

    // 1. EMA Trend Alignment & Slope (up to 30 pts)
    const emaSpreadPct = Math.abs(ema9 - ema21) / Math.max(price, 1e-9);
    const ema9Slope = ema9 - ema9Prev;
    const ema21Slope = ema21 - ema21Prev;

    if (ema9 > ema21) {
      bullScore += 16;
      bullFactors.push('EMA 9 > 21');
      if (ema9Slope > 0 && ema21Slope >= 0) {
        bullScore += 8;
        bullFactors.push('Trend Rising');
      }
      if (price > ema9) {
        bullScore += 6;
      } else if (price >= ema21 && c.close > c.open) {
        bullScore += 8;
        bullFactors.push('EMA Pullback Bounce');
      }
    } else if (ema9 < ema21) {
      bearScore += 16;
      bearFactors.push('EMA 9 < 21');
      if (ema9Slope < 0 && ema21Slope <= 0) {
        bearScore += 8;
        bearFactors.push('Trend Falling');
      }
      if (price < ema9) {
        bearScore += 6;
      } else if (price <= ema21 && c.close < c.open) {
        bearScore += 8;
        bearFactors.push('EMA Reject Drop');
      }
    }

    // Fresh EMA cross bonus
    const prevEma9 = bundle.ema9[prevIdx];
    const prevEma21 = bundle.ema21[prevIdx];
    if (prevEma9 != null && prevEma21 != null) {
      if (prevEma9 <= prevEma21 && ema9 > ema21) {
        bullScore += 10;
        bullFactors.push('Bullish EMA Cross');
      } else if (prevEma9 >= prevEma21 && ema9 < ema21) {
        bearScore += 10;
        bearFactors.push('Bearish EMA Cross');
      }
    }

    // 2. RSI Momentum & Pullback/Breakout Condition (up to 25 pts)
    if (rsi >= 42 && rsi <= 68) {
      if (rsi > rsiPrev) {
        bullScore += 18;
        bullFactors.push(`RSI Momentum ${rsi.toFixed(1)}`);
      } else {
        bullScore += 9;
      }
    } else if (rsi < 34 && c.close > c.open) {
      bullScore += 20;
      bullFactors.push(`RSI Oversold Reversal ${rsi.toFixed(1)}`);
    } else if (rsi > 76) {
      // Overextended bull -> caution / mean-reversion bear edge
      bearScore += 10;
      bearFactors.push(`RSI Overbought ${rsi.toFixed(1)}`);
    }

    if (rsi <= 58 && rsi >= 32) {
      if (rsi < rsiPrev) {
        bearScore += 18;
        bearFactors.push(`RSI Pressure ${rsi.toFixed(1)}`);
      } else {
        bearScore += 9;
      }
    } else if (rsi > 66 && c.close < c.open) {
      bearScore += 20;
      bearFactors.push(`RSI Overbought Turn ${rsi.toFixed(1)}`);
    } else if (rsi < 24) {
      bullScore += 10;
      bullFactors.push(`RSI Oversold ${rsi.toFixed(1)}`);
    }

    // 3. Candle Structure, Engulfing & Micro-Breakout (up to 25 pts)
    const isBullCandle = c.close > c.open;
    const isBearCandle = c.close < c.open;

    if (isBullCandle && bodyRatio >= 0.52) {
      bullScore += 12;
      bullFactors.push('Strong Bull Body');
    } else if (lowerWick > body * 1.4 && lowerWick > upperWick * 1.5) {
      bullScore += 13;
      bullFactors.push('Lower Wick Rejection');
    }

    if (isBearCandle && bodyRatio >= 0.52) {
      bearScore += 12;
      bearFactors.push('Strong Bear Body');
    } else if (upperWick > body * 1.4 && upperWick > lowerWick * 1.5) {
      bearScore += 13;
      bearFactors.push('Upper Wick Rejection');
    }

    // Breakout over 8-bar structure
    if (c.close > swingHigh && isBullCandle) {
      bullScore += 13;
      bullFactors.push('8-Bar Breakout');
    } else if (c.close < swingLow && isBearCandle) {
      bearScore += 13;
      bearFactors.push('8-Bar Breakdown');
    }

    // Engulfing check
    if (isBullCandle && prev.close < prev.open && c.close > prev.open && c.open <= prev.close) {
      bullScore += 8;
      bullFactors.push('Bull Engulfing');
    } else if (isBearCandle && prev.close > prev.open && c.close < prev.open && c.open >= prev.close) {
      bearScore += 8;
      bearFactors.push('Bear Engulfing');
    }

    // 4. Volume & Volatility Quality (up to 20 pts)
    const atrPct = atr / Math.max(price, 1e-9);
    const volBonus = relVol >= 1.45 ? 14 : relVol >= 1.12 ? 9 : relVol >= 0.85 ? 4 : 0;
    const spreadBonus = emaSpreadPct > atrPct * 0.15 ? 6 : 2;

    if (relVol >= 1.15) {
      const volTag = `Vol ${relVol.toFixed(1)}x`;
      if (isBullCandle) bullFactors.push(volTag);
      else if (isBearCandle) bearFactors.push(volTag);
    }

    bullScore += (isBullCandle ? volBonus : Math.round(volBonus * 0.4)) + (ema9 > ema21 ? spreadBonus : 0);
    bearScore += (isBearCandle ? volBonus : Math.round(volBonus * 0.4)) + (ema9 < ema21 ? spreadBonus : 0);

    // Determine winning bias
    const side = bullScore >= bearScore ? 'BUY' : 'SELL';
    const rawWinner = Math.max(bullScore, bearScore);
    const rawLoser = Math.min(bullScore, bearScore);
    const edge = rawWinner - rawLoser;

    // Calibrate confidence strictly into 55% - 96%
    let confidence = Math.round(52 + rawWinner * 0.36 + Math.min(edge, 35) * 0.28);
    confidence = clamp(confidence, 55, 96);

    const factors = (side === 'BUY' ? bullFactors : bearFactors).slice(0, 4);
    if (factors.length === 0) {
      factors.push(side === 'BUY' ? 'Short-Term Momentum Up' : 'Short-Term Momentum Down');
    }
    factors.push(`ATR ${roundTo(atr, pairConfig.decimals)}`);

    // Dynamic ATR-based Risk Levels
    const minStop = Math.max(price * 0.00045, Math.pow(10, -pairConfig.decimals) * 8);
    const slDist = Math.max(atr * tfConfig.atrSlMult, minStop);
    const tp1Dist = slDist * tfConfig.tp1Rr;
    const tp2Dist = slDist * tfConfig.tp2Rr;

    const entry = roundTo(price, pairConfig.decimals);
    const sl = roundTo(side === 'BUY' ? entry - slDist : entry + slDist, pairConfig.decimals);
    const tp1 = roundTo(side === 'BUY' ? entry + tp1Dist : entry - tp1Dist, pairConfig.decimals);
    const tp2 = roundTo(side === 'BUY' ? entry + tp2Dist : entry - tp2Dist, pairConfig.decimals);

    const minConf = options.minConfidence ?? 72;
    const shouldEmit = Boolean(options.force) || (confidence >= minConf && edge >= 8);

    const regime =
      ema9 > ema21 && rsi >= 50
        ? 'BULL'
        : ema9 < ema21 && rsi <= 50
          ? 'BEAR'
          : 'NEUTRAL';

    const summary = `${side === 'BUY' ? 'Bullish' : 'Bearish'} bias · ${factors.slice(0, 2).join(' · ')}`;

    const signal = shouldEmit
      ? {
          id: `sig_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          pair: pairConfig.symbol,
          decimals: pairConfig.decimals,
          assetClass: pairConfig.assetClass,
          unitLabel: pairConfig.unitLabel,
          contractSize: pairConfig.contractSize,
          timeframe: tfConfig.key,
          tfSeconds: tfConfig.seconds,
          side,
          confidence,
          entry,
          sl,
          tp1,
          tp2,
          rr1: tfConfig.tp1Rr,
          rr2: tfConfig.tp2Rr,
          atr: roundTo(atr, pairConfig.decimals),
          factors,
          status: 'OPEN', // OPEN | TP1 HIT | TP2 HIT | SL HIT
          tp1Hit: false,
          finalized: false,
          resultR: 0,
          candleTime: c.time,
          createdAt: Date.now(),
          closedAt: null,
          isForced: Boolean(options.force),
        }
      : null;

    return {
      ready: true,
      shouldEmit,
      side,
      confidence,
      regime,
      summary,
      atr,
      rsi,
      ema9,
      ema21,
      relVol,
      signal,
    };
  }

  /**
   * Evaluate open/active signals for a given pair against latest price action.
   * Returns an array of transition events: { signal, previousStatus, newStatus }.
   */
  function evaluateOutcomes(signals, pairSymbol, highPrice, lowPrice, closePrice, timestampMs) {
    const transitions = [];
    if (!signals || !signals.length) return transitions;

    for (let i = 0; i < signals.length; i++) {
      const sig = signals[i];
      if (sig.pair !== pairSymbol || sig.finalized) continue;
      // Avoid instant self-trigger on the exact millisecond of creation before a tick moves
      if (timestampMs - sig.createdAt < 600) continue;

      const prevStatus = sig.status;

      if (sig.side === 'BUY') {
        if (sig.status === 'OPEN') {
          if (lowPrice <= sig.sl) {
            sig.status = 'SL HIT';
            sig.finalized = true;
            sig.resultR = -1.0;
            sig.closedAt = timestampMs;
          } else if (highPrice >= sig.tp2) {
            sig.status = 'TP2 HIT';
            sig.tp1Hit = true;
            sig.finalized = true;
            sig.resultR = sig.rr2;
            sig.closedAt = timestampMs;
          } else if (highPrice >= sig.tp1) {
            sig.status = 'TP1 HIT';
            sig.tp1Hit = true;
            sig.resultR = sig.rr1;
          }
        } else if (sig.status === 'TP1 HIT') {
          if (highPrice >= sig.tp2) {
            sig.status = 'TP2 HIT';
            sig.finalized = true;
            sig.resultR = sig.rr2;
            sig.closedAt = timestampMs;
          } else if (lowPrice <= sig.entry) {
            // Runner stopped at breakeven after TP1 locked in partial win
            sig.finalized = true;
            sig.resultR = roundTo(sig.rr1 * 0.65, 2);
            sig.closedAt = timestampMs;
          }
        }
      } else {
        // SELL
        if (sig.status === 'OPEN') {
          if (highPrice >= sig.sl) {
            sig.status = 'SL HIT';
            sig.finalized = true;
            sig.resultR = -1.0;
            sig.closedAt = timestampMs;
          } else if (lowPrice <= sig.tp2) {
            sig.status = 'TP2 HIT';
            sig.tp1Hit = true;
            sig.finalized = true;
            sig.resultR = sig.rr2;
            sig.closedAt = timestampMs;
          } else if (lowPrice <= sig.tp1) {
            sig.status = 'TP1 HIT';
            sig.tp1Hit = true;
            sig.resultR = sig.rr1;
          }
        } else if (sig.status === 'TP1 HIT') {
          if (lowPrice <= sig.tp2) {
            sig.status = 'TP2 HIT';
            sig.finalized = true;
            sig.resultR = sig.rr2;
            sig.closedAt = timestampMs;
          } else if (highPrice >= sig.entry) {
            sig.finalized = true;
            sig.resultR = roundTo(sig.rr1 * 0.65, 2);
            sig.closedAt = timestampMs;
          }
        }
      }

      if (sig.status !== prevStatus) {
        transitions.push({
          signal: sig,
          previousStatus: prevStatus,
          newStatus: sig.status,
        });
      }
    }

    return transitions;
  }

  /**
   * Create a manual One-Click Trading order in the requested direction (BUY / SELL)
   * using live ATR volatility for SL, TP1, and TP2.
   */
  function createManualOrder(candles, pairConfig, tfConfig, forcedSide) {
    const side = forcedSide === 'SELL' ? 'SELL' : 'BUY';
    if (!candles || !candles.length) return null;

    const evalRes = evaluate(candles, pairConfig, tfConfig, { force: true });
    const last = candles[candles.length - 1];
    const price = last.close;
    const atr = evalRes?.atr || price * pairConfig.baseVol * 1.5;

    const minStop = Math.max(price * 0.00045, Math.pow(10, -pairConfig.decimals) * 8);
    const slDist = Math.max(atr * tfConfig.atrSlMult, minStop);
    const tp1Dist = slDist * tfConfig.tp1Rr;
    const tp2Dist = slDist * tfConfig.tp2Rr;

    const entry = roundTo(price, pairConfig.decimals);
    const sl = roundTo(side === 'BUY' ? entry - slDist : entry + slDist, pairConfig.decimals);
    const tp1 = roundTo(side === 'BUY' ? entry + tp1Dist : entry - tp1Dist, pairConfig.decimals);
    const tp2 = roundTo(side === 'BUY' ? entry + tp2Dist : entry - tp2Dist, pairConfig.decimals);

    const conf =
      evalRes?.ready && evalRes.side === side
        ? evalRes.confidence
        : Math.max(55, Math.min(82, evalRes?.confidence ? 100 - evalRes.confidence + 40 : 65));

    return {
      id: `sig_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      pair: pairConfig.symbol,
      decimals: pairConfig.decimals,
      assetClass: pairConfig.assetClass,
      unitLabel: pairConfig.unitLabel,
      contractSize: pairConfig.contractSize,
      timeframe: tfConfig.key,
      tfSeconds: tfConfig.seconds,
      side,
      confidence: Math.round(conf),
      entry,
      sl,
      tp1,
      tp2,
      rr1: tfConfig.tp1Rr,
      rr2: tfConfig.tp2Rr,
      atr: roundTo(atr, pairConfig.decimals),
      factors: ['One-Click Execution', `ATR ${roundTo(atr, pairConfig.decimals)}`],
      status: 'OPEN',
      tp1Hit: false,
      finalized: false,
      resultR: 0,
      candleTime: last.time,
      createdAt: Date.now(),
      closedAt: null,
      isForced: true,
    };
  }

  TradeTime.SignalEngine = {
    evaluate,
    evaluateOutcomes,
    createManualOrder,
  };
})(window);
