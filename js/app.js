/**
 * app.js
 * Main controller for TRADE-TIME MT5 WebTerminal.
 */
(function (global) {
  'use strict';

  const { Config, Sound, SupabaseSync, Indicators, SignalEngine, DataFeed, ChartManager } =
    global.TradeTime;

  const state = {
    pairSymbol: 'BTC/USDT',
    timeframe: '1m',
    customPairs: [],
    botActive: true,
    autoSignal: true,
    minConfidence: 72,
    soundEnabled: true,
    balance: 10000,
    riskPercent: 1.0,
    signals: [],
    selectedSignalId: null,
    toolboxTab: 'OPEN', // OPEN | HISTORY | ALL | STATS | JOURNAL
    authMode: 'signin',
    lastAutoEmitByKey: {},
    candles: [],
    lastPrice: null,
    lastEval: null,
    watchQuotes: {},
    prevWatchPrices: {},
    journal: [],
    showOneClick: true,
    showTicketPane: true,
    crosshairOn: true,
    mobileTab: 'chart',
  };

  const dom = {};

  function cacheDom() {
    const ids = [
      'app',
      'mobileNavBar',
      'mobOpenBadge',
      'ticketQuickScanBtn',
      'menuAddSymbolBtn',
      'toggleTicketPaneBtn',
      'toggleOneClickBtn',
      'menuScanBtn',
      'pairSelectMobile',
      'customPairBtn',
      'watchAddBtn',
      'mwTabs',
      'mwQuotesView',
      'mwDetailsView',
      'marketWatchList',
      'watchActiveSpread',
      'timeframeSelector',
      'feedStatusBadge',
      'feedStatusText',
      'dbStatusBadge',
      'dbStatusText',
      'soundToggleBtn',
      'soundIconOn',
      'soundIconOff',
      'authBtn',
      'authAvatar',
      'authBtnLabel',
      'tickerSymbol',
      'tickerAssetTag',
      'tickerTfTag',
      'livePrice',
      'priceChangePct',
      'metricHigh',
      'metricLow',
      'metricAtr',
      'metricRsi',
      'candleCountdown',
      'hudPairLabel',
      'hudO',
      'hudH',
      'hudL',
      'hudC',
      'hudV',
      'hudEma9',
      'hudEma21',
      'navEma9',
      'navEma21',
      'navRsi',
      'navAtr',
      'toggleCrosshairBtn',
      'toggleEmaBtn',
      'toggleVolBtn',
      'toggleLinesBtn',
      'zoomInBtn',
      'zoomOutBtn',
      'fitChartBtn',
      'chartContainer',
      'fallbackChartCanvas',
      'chartLoadingOverlay',
      'oneClickWidget',
      'oneClickSellBtn',
      'oneClickBuyBtn',
      'ocBidPrice',
      'ocAskPrice',
      'ocRiskInput',
      'ocLotHint',
      'scannerRegimeBadge',
      'scannerSummary',
      'scannerMeterFill',
      'scannerScoreText',
      'mt5BodyGrid',
      'rightTicketPane',
      'toolboxTabs',
      'logCountBadge',
      'openCountBadge',
      'closedCountBadge',
      'journalCountBadge',
      'toolboxTableWrap',
      'toolboxStatsWrap',
      'toolboxJournalWrap',
      'journalList',
      'stripBalance',
      'clearHistoryBtn',
      'tradeLogBody',
      'botStatusDot',
      'botSubStatus',
      'botMasterBtn',
      'botMasterLabel',
      'autoSignalToggle',
      'confThresholdValue',
      'confThresholdSlider',
      'forceScanBtn',
      'signalCardTitle',
      'selectedSignalHint',
      'jumpLatestBtn',
      'activeSignalEmpty',
      'activeSignalContent',
      'emptyScanPair',
      'emptyScanTf',
      'sigDirectionBadge',
      'sigPairTf',
      'sigTime',
      'sigConfidence',
      'sigStatusBadge',
      'sigRR',
      'sigEntry',
      'sigSL',
      'sigTP1',
      'sigTP2',
      'sigFactors',
      'calcBasisBadge',
      'accountBalanceInput',
      'riskPercentInput',
      'calcRiskUsd',
      'calcStopDist',
      'calcPositionSize',
      'calcTargetProfit',
      'statNetR',
      'statTotal',
      'statWins',
      'statLosses',
      'statWinRate',
      'statWinRateBar',
      'statWinRateMirror',
      'statNetPnl',
      'statNetPnlMirror',
      'customSymbolModal',
      'closeCustomModalBtn',
      'cancelCustomModalBtn',
      'customSymbolForm',
      'customSymbolInput',
      'authModal',
      'closeAuthModalBtn',
      'cancelAuthModalBtn',
      'authSignedInView',
      'authUserEmail',
      'authSignOutBtn',
      'authDoneBtn',
      'authForm',
      'authModeTabs',
      'authEmailInput',
      'authPasswordInput',
      'authFeedbackBox',
      'authSubmitBtn',
      'toastContainer',
    ];
    ids.forEach((id) => {
      dom[id] = document.getElementById(id);
    });
  }

  function addJournal(source, message) {
    const time = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    state.journal.unshift({ time, source, message });
    if (state.journal.length > 80) state.journal.pop();
    if (dom.journalCountBadge) dom.journalCountBadge.textContent = String(state.journal.length);
    if (state.toolboxTab === 'JOURNAL') renderJournal();
  }

  function renderJournal() {
    if (!dom.journalList) return;
    if (!state.journal.length) {
      dom.journalList.innerHTML = '<div class="text-dim">Journal initialized.</div>';
      return;
    }
    dom.journalList.innerHTML = state.journal
      .map(
        (j) => `
      <div class="journal-row">
        <span class="text-dim">${j.time}</span>
        <span class="text-blue">${escapeHtml(j.source)}</span>
        <span>${escapeHtml(j.message)}</span>
      </div>`
      )
      .join('');
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(Config.STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.pairSymbol) state.pairSymbol = saved.pairSymbol;
      if (saved.timeframe && Config.TIMEFRAMES[saved.timeframe]) state.timeframe = saved.timeframe;
      if (Array.isArray(saved.customPairs)) state.customPairs = saved.customPairs;
      if (typeof saved.botActive === 'boolean') state.botActive = saved.botActive;
      if (typeof saved.autoSignal === 'boolean') state.autoSignal = saved.autoSignal;
      if (typeof saved.minConfidence === 'number') state.minConfidence = saved.minConfidence;
      if (typeof saved.soundEnabled === 'boolean') state.soundEnabled = saved.soundEnabled;
      if (typeof saved.balance === 'number' && saved.balance > 0) state.balance = saved.balance;
      if (typeof saved.riskPercent === 'number' && saved.riskPercent > 0) state.riskPercent = saved.riskPercent;
      if (Array.isArray(saved.signals)) state.signals = saved.signals;
    } catch (e) {}
  }

  function saveState() {
    try {
      const payload = {
        pairSymbol: state.pairSymbol,
        timeframe: state.timeframe,
        customPairs: state.customPairs,
        botActive: state.botActive,
        autoSignal: state.autoSignal,
        minConfidence: state.minConfidence,
        soundEnabled: state.soundEnabled,
        balance: state.balance,
        riskPercent: state.riskPercent,
        signals: state.signals.slice(0, 120),
      };
      localStorage.setItem(Config.STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {}
    SupabaseSync?.saveSettings(state);
  }

  function renderDbStatus(status) {
    if (!dom.dbStatusBadge || !dom.dbStatusText) return;
    if (status === 'SYNCED') {
      dom.dbStatusBadge.className = 'mt5-status-pill db synced';
      dom.dbStatusText.textContent = SupabaseSync.getUser() ? 'CLOUD SYNCED' : 'DB SYNCED';
    } else if (status === 'LOCAL') {
      dom.dbStatusBadge.className = 'mt5-status-pill db local';
      dom.dbStatusText.textContent = 'LOCAL';
    } else {
      dom.dbStatusBadge.className = 'mt5-status-pill db connecting';
      dom.dbStatusText.textContent = 'SYNCING';
    }
  }

  function renderAuthUI(user) {
    if (!dom.authBtn) return;
    if (user) {
      const email = user.email || 'Trader';
      dom.authBtn.classList.add('signed-in');
      dom.authAvatar.textContent = email.charAt(0).toUpperCase();
      dom.authBtnLabel.textContent = email.split('@')[0].slice(0, 12);
      dom.authSignedInView.classList.remove('hidden');
      dom.authForm.classList.add('hidden');
      dom.authUserEmail.textContent = email;
    } else {
      dom.authBtn.classList.remove('signed-in');
      dom.authAvatar.textContent = 'G';
      dom.authBtnLabel.textContent = 'Sign In';
      dom.authSignedInView.classList.add('hidden');
      dom.authForm.classList.remove('hidden');
    }
    renderDbStatus(SupabaseSync.status);
  }

  function getAllPairs() {
    return Config.DEFAULT_PAIRS.concat(state.customPairs);
  }

  function getActivePairConfig() {
    return Config.resolvePairConfig(state.pairSymbol, state.customPairs);
  }

  function getActiveTfConfig() {
    return Config.TIMEFRAMES[state.timeframe] || Config.TIMEFRAMES['1m'];
  }

  function getBidAsk(price, pairCfg) {
    const halfSpread = Math.max(
      price * pairCfg.baseVol * 0.04,
      Math.pow(10, -pairCfg.decimals)
    );
    return {
      bid: price - halfSpread,
      ask: price + halfSpread,
      spread: halfSpread * 2,
    };
  }

  function renderPairControls() {
    const allPairs = getAllPairs();
    dom.pairSelectMobile.innerHTML = '';
    allPairs.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.symbol;
      opt.textContent = p.symbol;
      if (p.symbol === state.pairSymbol) opt.selected = true;
      dom.pairSelectMobile.appendChild(opt);
    });
    renderMarketWatch();
  }

  function renderMarketWatch() {
    const allPairs = getAllPairs();
    if (!dom.marketWatchList) return;

    const frag = document.createDocumentFragment();
    allPairs.forEach((p) => {
      const quote = state.watchQuotes[p.symbol];
      const priceVal =
        p.symbol === state.pairSymbol && state.lastPrice != null
          ? state.lastPrice
          : quote?.price ?? p.basePrice;
      const prevP = state.prevWatchPrices[p.symbol];
      const dirClass = prevP != null && priceVal > prevP ? 'up' : prevP != null && priceVal < prevP ? 'down' : '';
      state.prevWatchPrices[p.symbol] = priceVal;

      const { bid, ask } = getBidAsk(priceVal, p);
      const chg = quote?.changePct ?? 0;
      const chgCls = chg > 0 ? 'text-green' : chg < 0 ? 'text-red' : 'text-dim';

      const row = document.createElement('div');
      row.className = `watch-row${p.symbol === state.pairSymbol ? ' active' : ''}`;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(p.symbol === state.pairSymbol));

      row.innerHTML = `
        <div>
          <span class="watch-sym-name">${escapeHtml(p.symbol)}</span>
          <span class="watch-sym-class">${escapeHtml(p.assetClass)}</span>
        </div>
        <span class="watch-price-col ${dirClass}">${Config.formatPrice(bid, p.decimals)}</span>
        <span class="watch-price-col ${dirClass}">${Config.formatPrice(ask, p.decimals)}</span>
        <span class="watch-chg-col ${chgCls}">${chg >= 0 ? '+' : ''}${Number(chg).toFixed(2)}%</span>
      `;
      row.addEventListener('click', () => selectPair(p.symbol));
      frag.appendChild(row);
    });

    dom.marketWatchList.innerHTML = '';
    dom.marketWatchList.appendChild(frag);

    const activeCfg = getActivePairConfig();
    const activeP = state.lastPrice || activeCfg.basePrice;
    const { bid, ask, spread } = getBidAsk(activeP, activeCfg);
    dom.watchActiveSpread.textContent = `Spread: ${Config.formatPrice(spread, activeCfg.decimals)}`;
    dom.ocBidPrice.textContent = Config.formatPrice(bid, activeCfg.decimals);
    dom.ocAskPrice.textContent = Config.formatPrice(ask, activeCfg.decimals);
  }

  function renderTimeframeControls() {
    dom.timeframeSelector.querySelectorAll('.tf-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tf === state.timeframe);
    });
  }

  function renderBotControls() {
    dom.botMasterBtn.classList.toggle('active', state.botActive);
    dom.botMasterBtn.setAttribute('aria-pressed', String(state.botActive));
    dom.botMasterLabel.textContent = state.botActive ? 'EA ON' : 'EA OFF';
    dom.botStatusDot.classList.toggle('active', state.botActive);
    dom.botSubStatus.textContent = state.botActive
      ? 'Expert Advisor scanning live bars...'
      : 'EA paused · manual One-Click active';

    dom.autoSignalToggle.checked = state.autoSignal;
    dom.confThresholdSlider.value = String(state.minConfidence);
    dom.confThresholdValue.textContent = `${state.minConfidence}%`;

    Sound.setEnabled(state.soundEnabled);
    dom.soundToggleBtn.classList.toggle('active', state.soundEnabled);
    dom.soundToggleBtn.setAttribute('aria-pressed', String(state.soundEnabled));
    dom.soundIconOn.classList.toggle('hidden', !state.soundEnabled);
    dom.soundIconOff.classList.toggle('hidden', state.soundEnabled);
  }

  function renderRiskInputs() {
    dom.accountBalanceInput.value = String(state.balance);
    dom.riskPercentInput.value = String(state.riskPercent);
    dom.ocRiskInput.value = String(state.riskPercent);
    dom.stripBalance.textContent = `$${state.balance.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.classList.toggle('active', parseFloat(btn.dataset.risk) === state.riskPercent);
    });
  }

  function setMobileTab(tab) {
    const valid = ['quotes', 'chart', 'trade', 'history', 'more'];
    if (!valid.includes(tab)) return;
    state.mobileTab = tab;

    if (dom.app) {
      valid.forEach((t) => dom.app.classList.remove(`mob-tab-${t}`));
      dom.app.classList.add(`mob-tab-${tab}`);
    }

    if (dom.mobileNavBar) {
      dom.mobileNavBar.querySelectorAll('.mob-nav-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mob === tab);
      });
    }

    if (tab === 'trade' || tab === 'history' || tab === 'more') {
      const targetTb = tab === 'trade' ? 'OPEN' : tab === 'history' ? 'HISTORY' : 'JOURNAL';
      state.toolboxTab = targetTb;
      if (dom.toolboxTabs) {
        dom.toolboxTabs.querySelectorAll('.tb-tab').forEach((b) => {
          b.classList.toggle('active', b.dataset.tb === targetTb);
        });
      }
      renderTradeLog();
    }

    if (tab === 'chart') {
      setTimeout(() => ChartManager.resize(), 40);
    }
  }

  async function selectPair(symbol) {
    const resolved = Config.resolvePairConfig(symbol, state.customPairs);
    if (
      resolved.isCustom &&
      !state.customPairs.some((p) => p.symbol === resolved.symbol) &&
      !Config.DEFAULT_PAIRS.some((p) => p.symbol === resolved.symbol)
    ) {
      state.customPairs.push(resolved);
    }

    if (window.innerWidth <= 900 && state.mobileTab === 'quotes') {
      setMobileTab('chart');
    }

    if (state.pairSymbol === resolved.symbol && state.candles.length) return;
    state.pairSymbol = resolved.symbol;
    state.lastPrice = null;
    saveState();

    renderPairControls();
    addJournal('Chart', `Switched symbol to ${resolved.symbol} (${state.timeframe})`);
    await loadMarketFeed();
  }

  async function selectTimeframe(tf) {
    if (!Config.TIMEFRAMES[tf] || state.timeframe === tf) return;
    state.timeframe = tf;
    saveState();
    renderTimeframeControls();
    addJournal('Chart', `Timeframe changed to ${tf}`);
    await loadMarketFeed();
  }

  async function loadMarketFeed() {
    const pairCfg = getActivePairConfig();
    const tfCfg = getActiveTfConfig();

    dom.tickerSymbol.textContent = pairCfg.symbol;
    dom.hudPairLabel.textContent = `${pairCfg.symbol}, ${tfCfg.key}`;
    dom.tickerAssetTag.textContent = pairCfg.assetClass;
    dom.tickerTfTag.textContent = tfCfg.key;
    dom.emptyScanPair.textContent = pairCfg.symbol;
    dom.emptyScanTf.textContent = tfCfg.key;

    dom.chartLoadingOverlay.classList.remove('hidden');
    await DataFeed.connect(pairCfg, tfCfg);
  }

  function onFeedStatus(mode, label) {
    if (mode === 'LIVE') {
      dom.feedStatusBadge.className = 'mt5-status-pill live';
      dom.feedStatusText.textContent = label || 'LIVE STREAM';
    } else {
      dom.feedStatusBadge.className = 'mt5-status-pill simulated';
      dom.feedStatusText.textContent = label || 'SIMULATED';
    }
    addJournal('Network', `${state.pairSymbol} feed connected (${label || mode})`);
  }

  function onHistoryLoaded(candles) {
    dom.chartLoadingOverlay.classList.add('hidden');
    state.candles = candles;
    const pairCfg = getActivePairConfig();
    const tfCfg = getActiveTfConfig();

    ChartManager.setData(candles, pairCfg, tfCfg);
    ChartManager.setSignals(state.signals);

    if (candles.length) {
      const last = candles[candles.length - 1];
      state.lastPrice = last.close;
      updateTelemetryAndHud(candles, last);
    }

    const sigToShow = getDisplaySignal();
    ChartManager.highlightSignal(sigToShow, false);
    renderActiveSignalCard();
    updateRiskCalculator();
    renderMarketWatch();
    runEvaluation(false);
  }

  function onMarketUpdate(candle, isNewBar, allCandles) {
    state.candles = allCandles;
    ChartManager.updateLastCandle(candle, isNewBar, allCandles);
    updateTelemetryAndHud(allCandles, candle);
    renderMarketWatch();

    const transitions = SignalEngine.evaluateOutcomes(
      state.signals,
      state.pairSymbol,
      candle.high,
      candle.low,
      candle.close,
      Date.now()
    );

    if (transitions.length > 0) {
      transitions.forEach(({ signal, newStatus }) => {
        SupabaseSync?.upsertSignal(signal);
        Sound.playOutcome(newStatus);
        addJournal('Order', `${signal.pair} #${signal.id.slice(-4)} -> ${newStatus} (${formatR(signal.resultR)})`);
        const type =
          newStatus === 'TP2 HIT' ? 'gold' : newStatus === 'TP1 HIT' ? 'buy' : 'sell';
        showToast(
          `${signal.pair} ${newStatus}`,
          `${signal.side} (${signal.timeframe}) · ${formatR(signal.resultR)}`,
          type
        );
      });
      saveState();
      renderTradeLog();
      renderSessionStats();
      renderActiveSignalCard();
      ChartManager.renderMarkers();
      ChartManager.renderPriceLines();
    }

    runEvaluation(false);
  }

  function updateTelemetryAndHud(candles, latestCandle) {
    const pairCfg = getActivePairConfig();
    const dec = pairCfg.decimals;

    const prevPrice = state.lastPrice;
    const currPrice = latestCandle.close;
    dom.livePrice.textContent = Config.formatPrice(currPrice, dec);

    dom.livePrice.classList.remove('tick-up', 'tick-down');
    if (prevPrice != null && currPrice !== prevPrice) {
      dom.livePrice.classList.add(currPrice > prevPrice ? 'tick-up' : 'tick-down');
    }
    state.lastPrice = currPrice;

    let sesHigh = -Infinity;
    let sesLow = Infinity;
    for (const c of candles) {
      if (c.high > sesHigh) sesHigh = c.high;
      if (c.low < sesLow) sesLow = c.low;
    }
    const firstOpen = candles[0]?.open || currPrice;
    const chgPct = ((currPrice - firstOpen) / Math.max(firstOpen, 1e-9)) * 100;

    dom.priceChangePct.textContent = `${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%`;
    dom.priceChangePct.className = `tb-chg ${chgPct > 0.005 ? 'up' : chgPct < -0.005 ? 'down' : 'neutral'}`;

    dom.metricHigh.textContent = Config.formatPrice(sesHigh, dec);
    dom.metricLow.textContent = Config.formatPrice(sesLow, dec);

    const bundle = Indicators.computeIndicatorBundle(candles);
    if (bundle) {
      const atr = bundle.latest.atr;
      const rsi = bundle.latest.rsi;
      const e9 = bundle.latest.ema9;
      const e21 = bundle.latest.ema21;

      const atrStr = atr != null ? Config.formatPrice(atr, dec) : '--';
      dom.metricAtr.textContent = atrStr;
      dom.navAtr.textContent = atrStr;
      dom.navEma9.textContent = e9 != null ? Config.formatPrice(e9, dec) : '--';
      dom.navEma21.textContent = e21 != null ? Config.formatPrice(e21, dec) : '--';

      if (rsi != null) {
        dom.metricRsi.textContent = rsi.toFixed(1);
        dom.navRsi.textContent = rsi.toFixed(1);
        const rsiCls = `mono ${rsi >= 68 ? 'text-red' : rsi <= 32 ? 'text-green' : ''}`;
        dom.metricRsi.className = rsiCls;
        dom.navRsi.className = rsiCls;
      }
      updateHudValues(latestCandle, e9, e21);
    } else {
      updateHudValues(latestCandle, null, null);
    }

    updateRiskCalculator();
  }

  function updateHudValues(candle, ema9, ema21) {
    if (!candle) return;
    const dec = getActivePairConfig().decimals;
    dom.hudO.textContent = Config.formatPrice(candle.open, dec);
    dom.hudH.textContent = Config.formatPrice(candle.high, dec);
    dom.hudL.textContent = Config.formatPrice(candle.low, dec);
    dom.hudC.textContent = Config.formatPrice(candle.close, dec);
    dom.hudV.textContent = candle.volume != null ? Number(candle.volume).toFixed(1) : '--';
    dom.hudEma9.textContent = ema9 != null ? Config.formatPrice(ema9, dec) : '--';
    dom.hudEma21.textContent = ema21 != null ? Config.formatPrice(ema21, dec) : '--';
  }

  function runEvaluation(force = false) {
    const pairCfg = getActivePairConfig();
    const tfCfg = getActiveTfConfig();

    const result = SignalEngine.evaluate(state.candles, pairCfg, tfCfg, {
      minConfidence: state.minConfidence,
      force,
    });
    state.lastEval = result;

    if (!result.ready) {
      dom.scannerRegimeBadge.textContent = 'WARMUP';
      dom.scannerRegimeBadge.className = 'regime-tag neutral';
      dom.scannerSummary.textContent = result.summary;
      dom.scannerMeterFill.style.width = '0%';
      dom.scannerScoreText.textContent = '--%';
      return null;
    }

    dom.scannerRegimeBadge.textContent = result.regime;
    dom.scannerRegimeBadge.className = `regime-tag ${
      result.regime === 'BULL' ? 'bull' : result.regime === 'BEAR' ? 'bear' : 'neutral'
    }`;
    dom.scannerSummary.textContent = result.summary;
    dom.scannerMeterFill.style.width = `${result.confidence}%`;
    dom.scannerScoreText.textContent = `${result.confidence}%`;

    if (force && result.signal) {
      emitSignal(result.signal);
      return result.signal;
    }

    if (state.botActive && state.autoSignal && result.shouldEmit && result.signal) {
      const key = `${pairCfg.symbol}::${tfCfg.key}`;
      const nowSec = Math.floor(Date.now() / 1000);
      const lastEmit = state.lastAutoEmitByKey[key] || 0;
      const hasOpenOnPairTf = state.signals.some(
        (s) => s.pair === pairCfg.symbol && s.timeframe === tfCfg.key && !s.finalized
      );

      if (!hasOpenOnPairTf && nowSec - lastEmit >= tfCfg.cooldownSec) {
        state.lastAutoEmitByKey[key] = nowSec;
        emitSignal(result.signal);
        return result.signal;
      }
    }

    return null;
  }

  function emitSignal(signal) {
    const riskUsd = Math.max(1, (state.balance * state.riskPercent) / 100);
    signal.riskUsd = Number(riskUsd.toFixed(2));

    state.signals.unshift(signal);
    if (state.signals.length > 150) state.signals.pop();

    state.selectedSignalId = signal.id;
    saveState();
    SupabaseSync?.upsertSignal(signal);

    Sound.playSignal(signal.side);
    ChartManager.setSignals(state.signals);
    ChartManager.highlightSignal(signal, false);

    addJournal(
      signal.isForced ? 'Manual' : 'EA Bot',
      `${signal.side} ${signal.pair} (${signal.timeframe}) @ ${Config.formatPrice(signal.entry, signal.decimals)} | SL ${Config.formatPrice(signal.sl, signal.decimals)} | TP1 ${Config.formatPrice(signal.tp1, signal.decimals)}`
    );

    renderActiveSignalCard();
    renderTradeLog();
    renderSessionStats();
    updateRiskCalculator();

    showToast(
      `${signal.side} ${signal.pair} · ${signal.timeframe}`,
      `Entry ${Config.formatPrice(signal.entry, signal.decimals)} · Conf ${signal.confidence}%`,
      signal.side === 'BUY' ? 'buy' : 'sell'
    );
  }

  function getDisplaySignal() {
    if (state.selectedSignalId) {
      const pinned = state.signals.find((s) => s.id === state.selectedSignalId);
      if (pinned) return pinned;
    }
    return state.signals.find((s) => s.pair === state.pairSymbol) || state.signals[0] || null;
  }

  function renderActiveSignalCard() {
    const sig = getDisplaySignal();
    if (!sig) {
      dom.activeSignalEmpty.classList.remove('hidden');
      dom.activeSignalContent.classList.add('hidden');
      dom.selectedSignalHint.classList.add('hidden');
      dom.jumpLatestBtn.classList.add('hidden');
      dom.signalCardTitle.textContent = 'Order Ticket';
      return;
    }

    dom.activeSignalEmpty.classList.add('hidden');
    dom.activeSignalContent.classList.remove('hidden');

    const latestId = state.signals[0]?.id;
    const isPinnedOlder = Boolean(state.selectedSignalId && state.selectedSignalId !== latestId);
    dom.selectedSignalHint.classList.toggle('hidden', !isPinnedOlder);
    dom.jumpLatestBtn.classList.toggle('hidden', !isPinnedOlder);
    dom.signalCardTitle.textContent = isPinnedOlder ? 'Selected Ticket' : 'Order Ticket';

    dom.sigDirectionBadge.textContent = sig.side;
    dom.sigDirectionBadge.className = `side-pill ${sig.side === 'BUY' ? 'buy' : 'sell'}`;

    dom.sigPairTf.textContent = `${sig.pair} · ${sig.timeframe}`;
    dom.sigTime.textContent = new Date(sig.createdAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    dom.sigConfidence.textContent = `${sig.confidence}%`;

    const statusClass =
      sig.status === 'TP2 HIT'
        ? 'tp2'
        : sig.status === 'TP1 HIT'
          ? 'tp1'
          : sig.status === 'SL HIT'
            ? 'sl'
            : 'open';
    dom.sigStatusBadge.textContent = sig.status;
    dom.sigStatusBadge.className = `status-pill ${statusClass}`;
    dom.sigRR.textContent = `R:R 1:${sig.rr1} / 1:${sig.rr2}`;

    const dec = sig.decimals ?? 2;
    dom.sigEntry.textContent = Config.formatPrice(sig.entry, dec);
    dom.sigSL.textContent = Config.formatPrice(sig.sl, dec);
    dom.sigTP1.textContent = Config.formatPrice(sig.tp1, dec);
    dom.sigTP2.textContent = Config.formatPrice(sig.tp2, dec);

    dom.sigFactors.innerHTML = '';
    (sig.factors || []).forEach((f) => {
      const span = document.createElement('span');
      span.className = 'factor-chip';
      span.textContent = f;
      dom.sigFactors.appendChild(span);
    });
  }

  function updateRiskCalculator() {
    const balance = Math.max(0, parseFloat(dom.accountBalanceInput.value) || state.balance);
    const riskPct = Math.max(0.05, parseFloat(dom.riskPercentInput.value) || state.riskPercent);
    const riskUsd = (balance * riskPct) / 100;

    dom.calcRiskUsd.textContent = `$${riskUsd.toFixed(2)}`;

    const pairCfg = getActivePairConfig();
    const tfCfg = getActiveTfConfig();
    const sig = getDisplaySignal();

    let entryPrice = state.lastPrice;
    let slPrice = null;
    let rr1 = tfCfg.tp1Rr;
    let rr2 = tfCfg.tp2Rr;

    if (sig && sig.pair === pairCfg.symbol) {
      entryPrice = sig.entry;
      slPrice = sig.sl;
      rr1 = sig.rr1;
      rr2 = sig.rr2;
      dom.calcBasisBadge.textContent = `${sig.side} TICKET`;
    } else if (state.lastEval && state.lastEval.atr && entryPrice) {
      slPrice = entryPrice - state.lastEval.atr * tfCfg.atrSlMult;
      dom.calcBasisBadge.textContent = 'LIVE ATR';
    } else if (entryPrice) {
      slPrice = entryPrice * (1 - pairCfg.baseVol * 2);
      dom.calcBasisBadge.textContent = 'ESTIMATED';
    }

    if (!entryPrice || !slPrice) {
      dom.calcStopDist.textContent = '--';
      dom.calcPositionSize.textContent = '--';
      dom.calcTargetProfit.textContent = '--';
      dom.ocLotHint.textContent = '--';
      return;
    }

    const stopDist = Math.abs(entryPrice - slPrice);
    const stopPct = (stopDist / Math.max(entryPrice, 1e-9)) * 100;

    dom.calcStopDist.textContent = `${Config.formatPrice(stopDist, pairCfg.decimals)} (${stopPct.toFixed(2)}%)`;

    if (stopDist > 0) {
      const units = riskUsd / stopDist;
      if (pairCfg.assetClass === 'FOREX') {
        const lots = units / pairCfg.contractSize;
        dom.calcPositionSize.textContent = `${lots.toFixed(2)} Lots (${Math.round(units).toLocaleString()} u)`;
        dom.ocLotHint.textContent = `${lots.toFixed(2)} Lot`;
      } else if (pairCfg.assetClass === 'GOLD') {
        const lots = units / pairCfg.contractSize;
        dom.calcPositionSize.textContent = `${units.toFixed(2)} oz (${lots.toFixed(2)} Lots)`;
        dom.ocLotHint.textContent = `${units.toFixed(2)} oz`;
      } else {
        const unitStr = units >= 100 ? units.toFixed(1) : units >= 1 ? units.toFixed(3) : units.toFixed(4);
        const notional = units * entryPrice;
        dom.calcPositionSize.textContent = `${unitStr} ${pairCfg.unitLabel} ($${Math.round(notional).toLocaleString()})`;
        dom.ocLotHint.textContent = `${unitStr} ${pairCfg.unitLabel}`;
      }
    } else {
      dom.calcPositionSize.textContent = '--';
      dom.ocLotHint.textContent = '--';
    }

    dom.calcTargetProfit.textContent = `+$${(riskUsd * rr1).toFixed(0)} / +$${(riskUsd * rr2).toFixed(0)}`;
  }

  function renderSessionStats() {
    const total = state.signals.length;
    let wins = 0;
    let losses = 0;
    let netR = 0;
    let netPnlUsd = 0;

    for (const s of state.signals) {
      if (s.status === 'TP1 HIT' || s.status === 'TP2 HIT') {
        wins++;
        netR += s.resultR || 0;
        netPnlUsd += (s.resultR || 0) * (s.riskUsd || (state.balance * state.riskPercent) / 100);
      } else if (s.status === 'SL HIT') {
        losses++;
        netR += s.resultR || -1;
        netPnlUsd += (s.resultR || -1) * (s.riskUsd || (state.balance * state.riskPercent) / 100);
      }
    }

    const decided = wins + losses;
    const winRate = decided > 0 ? (wins / decided) * 100 : 0;

    dom.statTotal.textContent = String(total);
    dom.statWins.textContent = String(wins);
    dom.statLosses.textContent = String(losses);
    dom.statWinRate.textContent = `${winRate.toFixed(1)}%`;
    dom.statWinRateMirror.textContent = `${winRate.toFixed(1)}%`;
    dom.statWinRateBar.style.width = `${winRate.toFixed(1)}%`;

    dom.statNetR.textContent = formatR(netR);
    dom.statNetR.className = `mono ${netR > 0 ? 'text-green' : netR < 0 ? 'text-red' : ''}`;

    const sign = netPnlUsd > 0 ? '+' : netPnlUsd < 0 ? '-' : '';
    const pnlStr = `${sign}$${Math.abs(netPnlUsd).toFixed(2)}`;
    const pnlCls = `mono ${netPnlUsd > 0 ? 'text-green' : netPnlUsd < 0 ? 'text-red' : ''}`;
    dom.statNetPnl.textContent = pnlStr;
    dom.statNetPnl.className = pnlCls;
    dom.statNetPnlMirror.textContent = pnlStr;
    dom.statNetPnlMirror.className = pnlCls;
  }

  function renderTradeLog() {
    const openCount = state.signals.filter((s) => !s.finalized).length;
    const closedCount = state.signals.filter((s) => s.finalized).length;

    dom.logCountBadge.textContent = String(state.signals.length);
    dom.openCountBadge.textContent = String(openCount);
    dom.closedCountBadge.textContent = String(closedCount);
    if (dom.mobOpenBadge) {
      dom.mobOpenBadge.textContent = String(openCount);
      dom.mobOpenBadge.classList.toggle('hidden', openCount === 0);
    }

    const isStats = state.toolboxTab === 'STATS';
    const isJournal = state.toolboxTab === 'JOURNAL';
    dom.toolboxTableWrap.classList.toggle('hidden', isStats || isJournal);
    dom.toolboxStatsWrap.classList.toggle('hidden', !isStats);
    dom.toolboxJournalWrap.classList.toggle('hidden', !isJournal);

    if (isStats) return;
    if (isJournal) {
      renderJournal();
      return;
    }

    const filtered = state.signals.filter((s) => {
      if (state.toolboxTab === 'OPEN') return !s.finalized;
      if (state.toolboxTab === 'HISTORY') return s.finalized;
      return true;
    });

    if (filtered.length === 0) {
      dom.tradeLogBody.innerHTML = `
        <tr class="empty-row">
          <td colspan="12">
            ${
              state.signals.length === 0
                ? 'No orders yet. Click <strong>BUY / SELL</strong> One-Click on chart or <strong>New Order / AI Scan</strong>.'
                : 'No orders in this Toolbox tab.'
            }
          </td>
        </tr>`;
      return;
    }

    const frag = document.createDocumentFragment();
    filtered.forEach((sig) => {
      const tr = document.createElement('tr');
      tr.className = `signal-row${sig.id === state.selectedSignalId ? ' selected' : ''}`;

      const dec = sig.decimals ?? 2;
      const timeStr = new Date(sig.createdAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      const statusCls =
        sig.status === 'TP2 HIT'
          ? 'tp2'
          : sig.status === 'TP1 HIT'
            ? 'tp1'
            : sig.status === 'SL HIT'
              ? 'sl'
              : 'open';

      const pnlUsd = (sig.resultR || 0) * (sig.riskUsd || (state.balance * state.riskPercent) / 100);
      let resultHtml = '<span class="text-dim">LIVE</span>';
      if (sig.status !== 'OPEN') {
        const cls = sig.resultR >= 0 ? 'text-green' : 'text-red';
        const usdSign = pnlUsd >= 0 ? '+' : '-';
        resultHtml = `<span class="${cls}">${formatR(sig.resultR)} (${usdSign}$${Math.abs(pnlUsd).toFixed(0)})</span>`;
      }

      tr.innerHTML = `
        <td>${timeStr}</td>
        <td class="text-dim">#${escapeHtml(sig.id.slice(-5))}</td>
        <td><strong>${escapeHtml(sig.pair)}</strong></td>
        <td><span class="mt5-tag blue">${escapeHtml(sig.timeframe)}</span></td>
        <td><span class="side-pill ${sig.side === 'BUY' ? 'buy' : 'sell'}">${sig.side}</span></td>
        <td class="text-gold">${sig.confidence}%</td>
        <td>${Config.formatPrice(sig.entry, dec)}</td>
        <td class="text-red">${Config.formatPrice(sig.sl, dec)}</td>
        <td class="text-green">${Config.formatPrice(sig.tp1, dec)}</td>
        <td class="text-gold">${Config.formatPrice(sig.tp2, dec)}</td>
        <td><span class="status-pill ${statusCls}">${sig.status}</span></td>
        <td class="text-right">${resultHtml}</td>
      `;

      tr.addEventListener('click', () => onSignalRowClick(sig));
      frag.appendChild(tr);
    });

    dom.tradeLogBody.innerHTML = '';
    dom.tradeLogBody.appendChild(frag);
  }

  async function onSignalRowClick(sig) {
    state.selectedSignalId = sig.id;
    renderTradeLog();
    renderActiveSignalCard();

    const needsSwitch = sig.pair !== state.pairSymbol || sig.timeframe !== state.timeframe;
    if (needsSwitch) {
      state.pairSymbol = sig.pair;
      state.timeframe = sig.timeframe;
      saveState();
      renderPairControls();
      renderTimeframeControls();
      await loadMarketFeed();
    }

    ChartManager.highlightSignal(sig, true);
    updateRiskCalculator();
    if (window.innerWidth <= 900) {
      setMobileTab('chart');
    }
  }

  function formatR(r) {
    const val = Number(r || 0);
    return `${val > 0 ? '+' : ''}${val.toFixed(2)}R`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function showToast(title, msg, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `
      <div class="toast-title">${escapeHtml(title)}</div>
      <div class="toast-msg">${escapeHtml(msg)}</div>
    `;
    dom.toastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 4200);
  }

  function startCandleCountdownTimer() {
    setInterval(() => {
      const tfSec = getActiveTfConfig().seconds;
      const nowSec = Math.floor(Date.now() / 1000);
      const rem = tfSec - (nowSec % tfSec);

      const hrs = Math.floor(rem / 3600);
      const mins = Math.floor((rem % 3600) / 60);
      const secs = rem % 60;

      const pad = (n) => String(n).padStart(2, '0');
      dom.candleCountdown.textContent =
        hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
    }, 1000);
  }

  function setAuthFeedback(message, type) {
    if (!message) {
      dom.authFeedbackBox.classList.add('hidden');
      dom.authFeedbackBox.textContent = '';
      return;
    }
    dom.authFeedbackBox.textContent = message;
    dom.authFeedbackBox.className = `auth-feedback ${type}`;
  }

  function bindEvents() {
    if (dom.mobileNavBar) {
      dom.mobileNavBar.querySelectorAll('.mob-nav-btn').forEach((btn) => {
        btn.addEventListener('click', () => setMobileTab(btn.dataset.mob));
      });
    }

    if (dom.ticketQuickScanBtn) {
      dom.ticketQuickScanBtn.addEventListener('click', () => dom.forceScanBtn.click());
    }

    dom.pairSelectMobile.addEventListener('change', (e) => selectPair(e.target.value));

    dom.timeframeSelector.querySelectorAll('.tf-btn').forEach((btn) => {
      btn.addEventListener('click', () => selectTimeframe(btn.dataset.tf));
    });

    // Market Watch sub-tabs (Symbols | Details)
    dom.mwTabs.querySelectorAll('.mw-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        dom.mwTabs.querySelectorAll('.mw-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const mode = btn.dataset.mw;
        dom.mwQuotesView.classList.toggle('hidden', mode !== 'quotes');
        dom.mwDetailsView.classList.toggle('hidden', mode !== 'details');
      });
    });

    // Top Menu Buttons
    dom.toggleTicketPaneBtn.addEventListener('click', () => {
      state.showTicketPane = !state.showTicketPane;
      dom.toggleTicketPaneBtn.classList.toggle('active', state.showTicketPane);
      dom.mt5BodyGrid.classList.toggle('ticket-collapsed', !state.showTicketPane);
      ChartManager.resize();
    });

    dom.toggleOneClickBtn.addEventListener('click', () => {
      state.showOneClick = !state.showOneClick;
      dom.toggleOneClickBtn.classList.toggle('active', state.showOneClick);
      dom.oneClickWidget.classList.toggle('hidden', !state.showOneClick);
    });

    dom.menuScanBtn.addEventListener('click', () => dom.forceScanBtn.click());

    // One-Click SELL / BUY on Chart
    dom.oneClickSellBtn.addEventListener('click', () => {
      if (!state.candles.length) return;
      const sig = SignalEngine.createManualOrder(
        state.candles,
        getActivePairConfig(),
        getActiveTfConfig(),
        'SELL'
      );
      if (sig) emitSignal(sig);
    });

    dom.oneClickBuyBtn.addEventListener('click', () => {
      if (!state.candles.length) return;
      const sig = SignalEngine.createManualOrder(
        state.candles,
        getActivePairConfig(),
        getActiveTfConfig(),
        'BUY'
      );
      if (sig) emitSignal(sig);
    });

    dom.ocRiskInput.addEventListener('input', () => {
      const val = parseFloat(dom.ocRiskInput.value);
      if (val > 0) {
        state.riskPercent = val;
        saveState();
        dom.riskPercentInput.value = String(val);
        document.querySelectorAll('.preset-btn').forEach((btn) => {
          btn.classList.toggle('active', parseFloat(btn.dataset.risk) === state.riskPercent);
        });
        updateRiskCalculator();
      }
    });

    // Sound toggle
    dom.soundToggleBtn.addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      saveState();
      renderBotControls();
      if (state.soundEnabled) Sound.playOutcome('TP1 HIT');
    });

    // MT5 Toolbar Chart Actions
    dom.toggleCrosshairBtn.addEventListener('click', () => {
      state.crosshairOn = !state.crosshairOn;
      dom.toggleCrosshairBtn.classList.toggle('active', state.crosshairOn);
      ChartManager.toggleCrosshair(state.crosshairOn);
    });

    dom.toggleEmaBtn.addEventListener('click', () => {
      const next = !dom.toggleEmaBtn.classList.contains('active');
      dom.toggleEmaBtn.classList.toggle('active', next);
      ChartManager.toggleEma(next);
    });

    dom.toggleVolBtn.addEventListener('click', () => {
      const next = !dom.toggleVolBtn.classList.contains('active');
      dom.toggleVolBtn.classList.toggle('active', next);
      ChartManager.toggleVolume(next);
    });

    dom.toggleLinesBtn.addEventListener('click', () => {
      const next = !dom.toggleLinesBtn.classList.contains('active');
      dom.toggleLinesBtn.classList.toggle('active', next);
      ChartManager.toggleLines(next);
    });

    dom.zoomInBtn.addEventListener('click', () => ChartManager.zoomIn());
    dom.zoomOutBtn.addEventListener('click', () => ChartManager.zoomOut());
    dom.fitChartBtn.addEventListener('click', () => ChartManager.fitContent());

    // EA / Bot Controls
    dom.botMasterBtn.addEventListener('click', () => {
      state.botActive = !state.botActive;
      saveState();
      renderBotControls();
      addJournal('EA Bot', state.botActive ? 'Expert Advisor enabled' : 'Expert Advisor paused');
      showToast(
        state.botActive ? 'EA Activated' : 'EA Paused',
        state.botActive ? 'Monitoring live confluence.' : 'Auto-signals paused.',
        state.botActive ? 'info' : 'gold'
      );
    });

    dom.autoSignalToggle.addEventListener('change', (e) => {
      state.autoSignal = e.target.checked;
      saveState();
    });

    dom.confThresholdSlider.addEventListener('input', (e) => {
      state.minConfidence = parseInt(e.target.value, 10) || 72;
      dom.confThresholdValue.textContent = `${state.minConfidence}%`;
      saveState();
    });

    dom.forceScanBtn.addEventListener('click', () => {
      if (state.candles.length < 30) {
        showToast('Market Warming Up', 'Collecting bars before scanning.', 'info');
        return;
      }
      runEvaluation(true);
    });

    dom.jumpLatestBtn.addEventListener('click', () => {
      if (state.signals.length) onSignalRowClick(state.signals[0]);
    });

    dom.accountBalanceInput.addEventListener('input', () => {
      const val = parseFloat(dom.accountBalanceInput.value);
      if (val > 0) {
        state.balance = val;
        saveState();
        dom.stripBalance.textContent = `$${val.toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;
      }
      updateRiskCalculator();
    });

    dom.riskPercentInput.addEventListener('input', () => {
      const val = parseFloat(dom.riskPercentInput.value);
      if (val > 0) {
        state.riskPercent = val;
        saveState();
      }
      renderRiskInputs();
      updateRiskCalculator();
    });

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.riskPercent = parseFloat(btn.dataset.risk);
        saveState();
        renderRiskInputs();
        updateRiskCalculator();
      });
    });

    // Bottom MT5 Toolbox Tabs
    dom.toolboxTabs.querySelectorAll('.tb-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        dom.toolboxTabs.querySelectorAll('.tb-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.toolboxTab = btn.dataset.tb;
        renderTradeLog();
      });
    });

    dom.clearHistoryBtn.addEventListener('click', () => {
      state.signals = [];
      state.selectedSignalId = null;
      state.lastAutoEmitByKey = {};
      saveState();
      SupabaseSync?.clearSignals();
      ChartManager.setSignals([]);
      ChartManager.highlightSignal(null, false);
      renderActiveSignalCard();
      renderTradeLog();
      renderSessionStats();
      updateRiskCalculator();
      addJournal('Toolbox', 'Trade history cleared');
      showToast('Toolbox Cleared', 'All orders and session stats reset.', 'info');
    });

    // Custom Symbol Modal
    const openCustomModal = () => {
      dom.customSymbolModal.classList.remove('hidden');
      dom.customSymbolInput.value = '';
      setTimeout(() => dom.customSymbolInput.focus(), 40);
    };
    const closeCustomModal = () => dom.customSymbolModal.classList.add('hidden');
    dom.customPairBtn.addEventListener('click', openCustomModal);
    dom.watchAddBtn.addEventListener('click', openCustomModal);
    dom.menuAddSymbolBtn.addEventListener('click', openCustomModal);
    dom.closeCustomModalBtn.addEventListener('click', closeCustomModal);
    dom.cancelCustomModalBtn.addEventListener('click', closeCustomModal);
    dom.customSymbolModal.addEventListener('click', (e) => {
      if (e.target === dom.customSymbolModal) closeCustomModal();
    });
    dom.customSymbolModal.querySelectorAll('.sugg-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        dom.customSymbolInput.value = chip.dataset.sym;
        dom.customSymbolInput.focus();
      });
    });
    dom.customSymbolForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = dom.customSymbolInput.value.trim();
      if (!raw) return;
      closeCustomModal();
      selectPair(raw);
    });

    // Auth Modal
    const closeAuthModal = () => {
      dom.authModal.classList.add('hidden');
      setAuthFeedback('', '');
    };
    dom.authBtn.addEventListener('click', () => {
      setAuthFeedback('', '');
      dom.authModal.classList.remove('hidden');
    });
    dom.closeAuthModalBtn.addEventListener('click', closeAuthModal);
    dom.cancelAuthModalBtn.addEventListener('click', closeAuthModal);
    dom.authDoneBtn.addEventListener('click', closeAuthModal);
    dom.authModal.addEventListener('click', (e) => {
      if (e.target === dom.authModal) closeAuthModal();
    });

    dom.authModeTabs.querySelectorAll('.auth-tab').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        dom.authModeTabs.querySelectorAll('.auth-tab').forEach((b) => b.classList.remove('active'));
        tabBtn.classList.add('active');
        state.authMode = tabBtn.dataset.mode;
        dom.authSubmitBtn.textContent = state.authMode === 'signup' ? 'Create Account' : 'Sign In';
        setAuthFeedback('', '');
      });
    });

    dom.authForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = dom.authEmailInput.value.trim();
      const password = dom.authPasswordInput.value;
      if (!email || password.length < 6) {
        setAuthFeedback('Enter a valid email and at least 6 characters.', 'error');
        return;
      }

      dom.authSubmitBtn.disabled = true;
      setAuthFeedback('', '');

      try {
        if (state.authMode === 'signup') {
          const res = await SupabaseSync.signUp(email, password);
          if (res.needsEmailConfirm) {
            setAuthFeedback('Account created! Please check your email to confirm.', 'success');
            dom.authSubmitBtn.disabled = false;
            return;
          }
          addJournal('Auth', `Created & signed in as ${email}`);
          showToast('Account Created', `Signed in as ${email}`, 'gold');
        } else {
          await SupabaseSync.signIn(email, password);
          addJournal('Auth', `Signed in as ${email}`);
          showToast('Signed In', `Syncing trades for ${email}`, 'info');
        }

        closeAuthModal();
        state.signals = [];
        state.selectedSignalId = null;
        await syncFromSupabase();
        await loadMarketFeed();
      } catch (err) {
        setAuthFeedback(err.message || 'Authentication failed', 'error');
      } finally {
        dom.authSubmitBtn.disabled = false;
      }
    });

    dom.authSignOutBtn.addEventListener('click', async () => {
      await SupabaseSync.signOut();
      closeAuthModal();
      state.signals = [];
      state.selectedSignalId = null;
      loadState();
      await syncFromSupabase();
      renderPairControls();
      renderTimeframeControls();
      renderBotControls();
      renderRiskInputs();
      renderTradeLog();
      renderSessionStats();
      renderActiveSignalCard();
      ChartManager.setSignals(state.signals);
      ChartManager.highlightSignal(getDisplaySignal(), false);
      addJournal('Auth', 'Signed out to guest mode');
      showToast('Signed Out', 'Switched back to guest workspace.', 'info');
    });
  }

  async function syncFromSupabase() {
    if (!SupabaseSync) return;
    SupabaseSync.setStatusCallback(renderDbStatus);
    SupabaseSync.setAuthCallback(renderAuthUI);

    const remote = await SupabaseSync.loadInitialData();
    if (!remote.ok) return;

    let changed = false;
    if (remote.settings) {
      const s = remote.settings;
      if (s.pair_symbol) state.pairSymbol = s.pair_symbol;
      if (s.timeframe && Config.TIMEFRAMES[s.timeframe]) state.timeframe = s.timeframe;
      if (Array.isArray(s.custom_pairs)) state.customPairs = s.custom_pairs;
      if (typeof s.bot_active === 'boolean') state.botActive = s.bot_active;
      if (typeof s.auto_signal === 'boolean') state.autoSignal = s.auto_signal;
      if (typeof s.min_confidence === 'number') state.minConfidence = s.min_confidence;
      if (typeof s.sound_enabled === 'boolean') state.soundEnabled = s.sound_enabled;
      if (typeof s.balance === 'number' && s.balance > 0) state.balance = s.balance;
      if (typeof s.risk_percent === 'number' && s.risk_percent > 0) state.riskPercent = s.risk_percent;
      changed = true;
    } else {
      SupabaseSync.saveSettings(state);
    }

    if (Array.isArray(remote.signals)) {
      if (remote.signals.length > 0) {
        state.signals = remote.signals;
        changed = true;
      } else if (!SupabaseSync.getUser() && state.signals.length > 0) {
        state.signals.slice(0, 50).forEach((sig) => SupabaseSync.upsertSignal(sig));
      }
    }

    if (changed) {
      try {
        localStorage.setItem(
          Config.STORAGE_KEY,
          JSON.stringify({
            pairSymbol: state.pairSymbol,
            timeframe: state.timeframe,
            customPairs: state.customPairs,
            botActive: state.botActive,
            autoSignal: state.autoSignal,
            minConfidence: state.minConfidence,
            soundEnabled: state.soundEnabled,
            balance: state.balance,
            riskPercent: state.riskPercent,
            signals: state.signals.slice(0, 120),
          })
        );
      } catch (e) {}
      renderPairControls();
      renderTimeframeControls();
      renderBotControls();
      renderRiskInputs();
      renderTradeLog();
      renderSessionStats();
      renderActiveSignalCard();
      ChartManager.setSignals(state.signals);
      ChartManager.highlightSignal(getDisplaySignal(), false);
      updateRiskCalculator();
    }
  }

  async function init() {
    cacheDom();
    loadState();
    addJournal('Terminal', 'TradeTime MT5 WebTerminal initialized');

    SupabaseSync.setStatusCallback(renderDbStatus);
    SupabaseSync.setAuthCallback(renderAuthUI);
    await SupabaseSync.restoreSession();
    renderAuthUI(SupabaseSync.getUser());

    ChartManager.init(
      dom.chartContainer,
      dom.fallbackChartCanvas,
      (candle, ema9, ema21) => updateHudValues(candle, ema9, ema21)
    );

    DataFeed.setCallbacks({
      onStatus: onFeedStatus,
      onHistory: onHistoryLoaded,
      onUpdate: onMarketUpdate,
    });

    renderPairControls();
    renderTimeframeControls();
    renderBotControls();
    renderRiskInputs();
    renderTradeLog();
    renderSessionStats();
    renderActiveSignalCard();

    bindEvents();
    startCandleCountdownTimer();

    DataFeed.startMarketWatch(getAllPairs, (quotes) => {
      state.watchQuotes = quotes;
      renderMarketWatch();
    });

    await syncFromSupabase();
    await loadMarketFeed();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
