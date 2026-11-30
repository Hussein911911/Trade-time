/**
 * config.js
 * Central configuration for supported markets, custom symbol resolution,
 * multi-timeframe parameters, and default terminal settings.
 */
(function (global) {
  'use strict';

  const TradeTime = (global.TradeTime = global.TradeTime || {});

  const DEFAULT_PAIRS = [
    {
      symbol: 'BTC/USDT',
      shortName: 'BTC',
      binanceSymbol: 'BTCUSDT',
      fxEndpoint: false,
      assetClass: 'CRYPTO',
      decimals: 2,
      basePrice: 96250.0,
      baseVol: 0.0014,
      unitLabel: 'BTC',
      contractSize: 1,
    },
    {
      symbol: 'ETH/USDT',
      shortName: 'ETH',
      binanceSymbol: 'ETHUSDT',
      fxEndpoint: false,
      assetClass: 'CRYPTO',
      decimals: 2,
      basePrice: 3420.0,
      baseVol: 0.0018,
      unitLabel: 'ETH',
      contractSize: 1,
    },
    {
      symbol: 'SOL/USDT',
      shortName: 'SOL',
      binanceSymbol: 'SOLUSDT',
      fxEndpoint: false,
      assetClass: 'CRYPTO',
      decimals: 2,
      basePrice: 232.5,
      baseVol: 0.0025,
      unitLabel: 'SOL',
      contractSize: 1,
    },
    {
      symbol: 'XAU/USD',
      shortName: 'GOLD',
      binanceSymbol: 'PAXGUSDT', // PAX Gold 1:1 spot gold proxy live 24/7
      fxEndpoint: true,
      assetClass: 'GOLD',
      decimals: 2,
      basePrice: 2648.5,
      baseVol: 0.00075,
      unitLabel: 'oz',
      contractSize: 100,
    },
    {
      symbol: 'EUR/USD',
      shortName: 'EUR',
      binanceSymbol: 'EURUSDT',
      fxEndpoint: true,
      assetClass: 'FOREX',
      decimals: 5,
      basePrice: 1.0842,
      baseVol: 0.00032,
      unitLabel: 'Lots',
      contractSize: 100000,
    },
    {
      symbol: 'GBP/USD',
      shortName: 'GBP',
      binanceSymbol: null,
      fxEndpoint: true,
      assetClass: 'FOREX',
      decimals: 5,
      basePrice: 1.2684,
      baseVol: 0.00038,
      unitLabel: 'Lots',
      contractSize: 100000,
    },
  ];

  const TIMEFRAMES = {
    '1m': {
      key: '1m',
      binance: '1m',
      seconds: 60,
      atrSlMult: 1.2,
      tp1Rr: 1.6,
      tp2Rr: 2.8,
      cooldownSec: 75,
    },
    '5m': {
      key: '5m',
      binance: '5m',
      seconds: 300,
      atrSlMult: 1.35,
      tp1Rr: 1.7,
      tp2Rr: 3.0,
      cooldownSec: 180,
    },
    '15m': {
      key: '15m',
      binance: '15m',
      seconds: 900,
      atrSlMult: 1.5,
      tp1Rr: 1.8,
      tp2Rr: 3.2,
      cooldownSec: 420,
    },
    '1H': {
      key: '1H',
      binance: '1h',
      seconds: 3600,
      atrSlMult: 1.7,
      tp1Rr: 1.9,
      tp2Rr: 3.4,
      cooldownSec: 900,
    },
    '4H': {
      key: '4H',
      binance: '4h',
      seconds: 14400,
      atrSlMult: 1.9,
      tp1Rr: 2.0,
      tp2Rr: 3.6,
      cooldownSec: 1800,
    },
  };

  function resolvePairConfig(rawSymbol, customList) {
    const clean = String(rawSymbol || 'BTC/USDT')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');

    const allKnown = DEFAULT_PAIRS.concat(customList || []);
    const existing = allKnown.find((p) => p.symbol === clean);
    if (existing) return existing;

    const normalized = clean.includes('/') ? clean : `${clean}/USDT`;
    const [base, quote] = normalized.split('/');
    const isUsdt = quote === 'USDT' || quote === 'USDC' || quote === 'FDUSD';
    const isJpy = quote === 'JPY';
    const isForex =
      !isUsdt &&
      ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD'].includes(base) &&
      ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD'].includes(quote);
    const isIndex = /^(US30|NAS100|SPX500|GER40|NDX|SPY)/.test(base);

    let decimals = 4;
    let basePrice = 42.5;
    let baseVol = 0.0018;
    let assetClass = 'CUSTOM';
    let unitLabel = base || 'Units';
    let contractSize = 1;

    if (isForex) {
      assetClass = 'FOREX';
      decimals = isJpy ? 3 : 5;
      basePrice = isJpy ? 151.45 : 1.1245;
      baseVol = 0.00035;
      unitLabel = 'Lots';
      contractSize = 100000;
    } else if (isIndex) {
      assetClass = 'INDEX';
      decimals = 2;
      basePrice = base.includes('US30') ? 43850.0 : 20850.0;
      baseVol = 0.0009;
      unitLabel = 'Contracts';
      contractSize = 1;
    } else if (isUsdt) {
      assetClass = 'CRYPTO';
      if (base === 'XRP') { basePrice = 1.45; decimals = 4; }
      else if (base === 'DOGE') { basePrice = 0.385; decimals = 5; }
      else if (base === 'AVAX') { basePrice = 41.2; decimals = 2; }
      else if (base === 'ADA') { basePrice = 0.98; decimals = 4; }
      else if (base === 'BNB') { basePrice = 645.0; decimals = 2; }
      else { basePrice = 18.5; decimals = 3; }
      baseVol = 0.0022;
    }

    return {
      symbol: normalized,
      shortName: base || normalized,
      binanceSymbol: isUsdt ? `${base}${quote}` : null,
      fxEndpoint: isForex,
      assetClass,
      decimals,
      basePrice,
      baseVol,
      unitLabel,
      contractSize,
      isCustom: true,
    };
  }

  function formatPrice(value, decimals) {
    if (value === null || value === undefined || Number.isNaN(value)) return '--';
    return Number(value).toFixed(decimals);
  }

  TradeTime.Config = {
    STORAGE_KEY: 'trade_time_scalp_terminal_v1',
    DEFAULT_PAIRS,
    TIMEFRAMES,
    resolvePairConfig,
    formatPrice,
  };
})(window);
