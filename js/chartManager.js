/**
 * chartManager.js
 * Interactive Candlestick + Volume + EMA 9/21 + Signal Markers + Entry/TP1/TP2/SL Price Lines.
 * Uses TradingView Lightweight Charts v4 when available, with a high-DPI HTML5 Canvas fallback.
 */
(function (global) {
  'use strict';

  const TradeTime = (global.TradeTime = global.TradeTime || {});

  class ChartManager {
    constructor() {
      this.container = null;
      this.fallbackCanvas = null;
      this.useFallback = false;

      this.chart = null;
      this.candleSeries = null;
      this.volumeSeries = null;
      this.ema9Series = null;
      this.ema21Series = null;

      this.priceLines = [];
      this.candles = [];
      this.ema9Data = [];
      this.ema21Data = [];
      this.signals = [];
      this.activeSignal = null;
      this.pairConfig = null;
      this.tfConfig = null;

      this.showEma = true;
      this.showVolume = true;
      this.showLines = true;

      this.onHoverCandle = null;
      this.resizeObserver = null;
    }

    init(containerEl, fallbackCanvasEl, onHoverCandle) {
      this.container = containerEl;
      this.fallbackCanvas = fallbackCanvasEl;
      this.onHoverCandle = onHoverCandle;

      if (global.LightweightCharts && typeof global.LightweightCharts.createChart === 'function') {
        try {
          this._initLightweightCharts();
          this.useFallback = false;
        } catch (err) {
          console.warn('LightweightCharts init failed, using Canvas fallback:', err);
          this._initFallback();
        }
      } else {
        this._initFallback();
      }

      this.resizeObserver = new ResizeObserver(() => {
        this.resize();
      });
      this.resizeObserver.observe(this.container);
    }

    _initLightweightCharts() {
      const LWC = global.LightweightCharts;
      const width = this.container.clientWidth || 720;
      const height = this.container.clientHeight || 460;

      this.chart = LWC.createChart(this.container, {
        width,
        height,
        layout: {
          background: { type: 'solid', color: '#0b0e14' },
          textColor: '#94a3b8',
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 11,
        },
        grid: {
          vertLines: { color: 'rgba(148, 163, 184, 0.06)' },
          horzLines: { color: 'rgba(148, 163, 184, 0.06)' },
        },
        crosshair: {
          mode: LWC.CrosshairMode ? LWC.CrosshairMode.Normal : 0,
          vertLine: { color: 'rgba(56, 189, 248, 0.45)', labelBackgroundColor: '#1e293b' },
          horzLine: { color: 'rgba(245, 183, 0, 0.45)', labelBackgroundColor: '#1e293b' },
        },
        rightPriceScale: {
          borderColor: 'rgba(148, 163, 184, 0.16)',
          scaleMargins: { top: 0.1, bottom: 0.2 },
        },
        timeScale: {
          borderColor: 'rgba(148, 163, 184, 0.16)',
          timeVisible: true,
          secondsVisible: false,
          rightOffset: 8,
          barSpacing: 8,
        },
      });

      this.candleSeries = this.chart.addCandlestickSeries({
        upColor: '#10b981',
        downColor: '#ef4444',
        borderUpColor: '#10b981',
        borderDownColor: '#ef4444',
        wickUpColor: '#10b981',
        wickDownColor: '#ef4444',
      });

      this.volumeSeries = this.chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      });
      this.volumeSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });

      this.ema9Series = this.chart.addLineSeries({
        color: '#38bdf8',
        lineWidth: 1.5,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });

      this.ema21Series = this.chart.addLineSeries({
        color: '#f5b700',
        lineWidth: 1.5,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });

      this.chart.subscribeCrosshairMove((param) => {
        if (!this.onHoverCandle || !this.candles.length) return;
        if (!param || !param.time) {
          const lastIdx = this.candles.length - 1;
          this.onHoverCandle(
            this.candles[lastIdx],
            this.ema9Data[lastIdx]?.value ?? null,
            this.ema21Data[lastIdx]?.value ?? null
          );
          return;
        }
        const bar = param.seriesData.get(this.candleSeries);
        const e9 = param.seriesData.get(this.ema9Series);
        const e21 = param.seriesData.get(this.ema21Series);
        if (bar) {
          const match = this.candles.find((c) => c.time === param.time);
          this.onHoverCandle(
            { ...bar, volume: match?.volume ?? 0 },
            e9?.value ?? null,
            e21?.value ?? null
          );
        }
      });
    }

    _initFallback() {
      this.useFallback = true;
      if (this.fallbackCanvas) {
        this.fallbackCanvas.classList.remove('hidden');
      }
      this.resize();
    }

    resize() {
      if (!this.container) return;
      const w = this.container.clientWidth || 720;
      const h = this.container.clientHeight || 460;
      if (!this.useFallback && this.chart) {
        this.chart.applyOptions({ width: w, height: h });
      } else if (this.useFallback && this.fallbackCanvas) {
        const dpr = global.devicePixelRatio || 1;
        this.fallbackCanvas.width = w * dpr;
        this.fallbackCanvas.height = h * dpr;
        this._renderFallbackCanvas();
      }
    }

    setData(candles, pairConfig, tfConfig) {
      this.candles = candles || [];
      this.pairConfig = pairConfig;
      this.tfConfig = tfConfig;

      const decimals = pairConfig?.decimals ?? 2;
      const minMove = Math.pow(10, -decimals);

      if (!this.useFallback && this.candleSeries) {
        this.candleSeries.applyOptions({
          priceFormat: { type: 'price', precision: decimals, minMove },
        });
        this.chart.timeScale().applyOptions({
          secondsVisible: tfConfig?.seconds < 3600,
        });
      }

      this._recomputeAndPushAll();
      this.fitContent();
    }

    updateLastCandle(candle, isNewBar, allCandles) {
      this.candles = allCandles;
      if (!this.candles.length) return;

      const bundle = TradeTime.Indicators.computeIndicatorBundle(this.candles);
      const lastIdx = this.candles.length - 1;

      if (!this.useFallback && this.candleSeries) {
        this.candleSeries.update({
          time: candle.time,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
        });

        if (this.showVolume) {
          this.volumeSeries.update({
            time: candle.time,
            value: candle.volume || 0,
            color: candle.close >= candle.open ? 'rgba(16, 185, 129, 0.36)' : 'rgba(239, 68, 68, 0.36)',
          });
        }

        if (bundle && this.showEma) {
          const e9 = bundle.ema9[lastIdx];
          const e21 = bundle.ema21[lastIdx];
          if (e9 != null) {
            this.ema9Series.update({ time: candle.time, value: e9 });
            this._upsertEmaPoint(this.ema9Data, candle.time, e9);
          }
          if (e21 != null) {
            this.ema21Series.update({ time: candle.time, value: e21 });
            this._upsertEmaPoint(this.ema21Data, candle.time, e21);
          }
        }
      } else {
        this._computeEmaArrays(bundle);
        this._renderFallbackCanvas();
      }

      if (isNewBar) {
        this.renderMarkers();
      }
    }

    _upsertEmaPoint(arr, time, value) {
      const n = arr.length;
      if (n > 0 && arr[n - 1].time === time) arr[n - 1].value = value;
      else arr.push({ time, value });
    }

    _computeEmaArrays(bundle) {
      this.ema9Data = [];
      this.ema21Data = [];
      if (!bundle) return;
      for (let i = 0; i < this.candles.length; i++) {
        if (bundle.ema9[i] != null) {
          this.ema9Data.push({ time: this.candles[i].time, value: bundle.ema9[i] });
        }
        if (bundle.ema21[i] != null) {
          this.ema21Data.push({ time: this.candles[i].time, value: bundle.ema21[i] });
        }
      }
    }

    _recomputeAndPushAll() {
      const bundle = TradeTime.Indicators.computeIndicatorBundle(this.candles);
      this._computeEmaArrays(bundle);

      if (!this.useFallback && this.candleSeries) {
        this.candleSeries.setData(
          this.candles.map((c) => ({
            time: c.time,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
          }))
        );

        this.volumeSeries.setData(
          this.showVolume
            ? this.candles.map((c) => ({
                time: c.time,
                value: c.volume || 0,
                color: c.close >= c.open ? 'rgba(16, 185, 129, 0.36)' : 'rgba(239, 68, 68, 0.36)',
              }))
            : []
        );

        this.ema9Series.setData(this.showEma ? this.ema9Data : []);
        this.ema21Series.setData(this.showEma ? this.ema21Data : []);
      } else {
        this._renderFallbackCanvas();
      }

      this.renderMarkers();
      this.renderPriceLines();
    }

    setSignals(signals) {
      this.signals = signals || [];
      this.renderMarkers();
    }

    highlightSignal(signal, focusOnChart = false) {
      this.activeSignal = signal || null;
      this.renderPriceLines();

      if (focusOnChart && signal && !this.useFallback && this.chart && this.candles.length) {
        const tfSec = this.tfConfig?.seconds || 60;
        const targetTime = Math.floor((signal.candleTime || signal.createdAt / 1000) / tfSec) * tfSec;
        const idx = this.candles.findIndex((c) => c.time >= targetTime);
        if (idx >= 0) {
          const fromIdx = Math.max(0, idx - 35);
          const toIdx = Math.min(this.candles.length - 1, idx + 25);
          try {
            this.chart.timeScale().setVisibleRange({
              from: this.candles[fromIdx].time,
              to: this.candles[toIdx].time,
            });
          } catch (e) {
            // ignore out-of-range
          }
        }
      }
    }

    renderMarkers() {
      if (!this.candles.length || !this.pairConfig || !this.tfConfig) return;

      const minTime = this.candles[0].time;
      const maxTime = this.candles[this.candles.length - 1].time;
      const tfSec = this.tfConfig.seconds;

      const matching = this.signals
        .filter((s) => s.pair === this.pairConfig.symbol)
        .map((s) => {
          const rawTime = s.candleTime || Math.floor(s.createdAt / 1000);
          const snapped = Math.floor(rawTime / tfSec) * tfSec;
          return { signal: s, time: snapped };
        })
        .filter((item) => item.time >= minTime && item.time <= maxTime)
        .sort((a, b) => a.time - b.time);

      if (!this.useFallback && this.candleSeries) {
        const markers = matching.map(({ signal, time }) => ({
          time,
          position: signal.side === 'BUY' ? 'belowBar' : 'aboveBar',
          color: signal.side === 'BUY' ? '#10b981' : '#ef4444',
          shape: signal.side === 'BUY' ? 'arrowUp' : 'arrowDown',
          text: `${signal.side} ${signal.confidence}%`,
        }));
        this.candleSeries.setMarkers(markers);
      } else {
        this._renderFallbackCanvas();
      }
    }

    renderPriceLines() {
      if (!this.useFallback && this.candleSeries) {
        for (const pl of this.priceLines) {
          try {
            this.candleSeries.removePriceLine(pl);
          } catch (e) {}
        }
        this.priceLines = [];

        if (
          this.showLines &&
          this.activeSignal &&
          this.pairConfig &&
          this.activeSignal.pair === this.pairConfig.symbol
        ) {
          const LWC = global.LightweightCharts;
          const dashed = LWC.LineStyle ? LWC.LineStyle.Dashed : 2;
          const solid = LWC.LineStyle ? LWC.LineStyle.Solid : 0;
          const s = this.activeSignal;

          const defs = [
            { price: s.entry, color: '#38bdf8', lineWidth: 1.5, lineStyle: dashed, title: 'ENTRY' },
            { price: s.tp1, color: '#10b981', lineWidth: 1.5, lineStyle: dashed, title: 'TP1' },
            { price: s.tp2, color: '#ffd166', lineWidth: 2, lineStyle: solid, title: 'TP2' },
            { price: s.sl, color: '#ef4444', lineWidth: 1.5, lineStyle: dashed, title: 'SL' },
          ];

          for (const d of defs) {
            if (Number.isFinite(d.price)) {
              const pl = this.candleSeries.createPriceLine({
                price: d.price,
                color: d.color,
                lineWidth: d.lineWidth,
                lineStyle: d.lineStyle,
                axisLabelVisible: true,
                title: d.title,
              });
              this.priceLines.push(pl);
            }
          }
        }
      } else {
        this._renderFallbackCanvas();
      }
    }

    toggleEma(visible) {
      this.showEma = visible;
      if (!this.useFallback && this.ema9Series && this.ema21Series) {
        this.ema9Series.setData(visible ? this.ema9Data : []);
        this.ema21Series.setData(visible ? this.ema21Data : []);
      } else {
        this._renderFallbackCanvas();
      }
    }

    toggleVolume(visible) {
      this.showVolume = visible;
      if (!this.useFallback && this.volumeSeries) {
        this.volumeSeries.setData(
          visible
            ? this.candles.map((c) => ({
                time: c.time,
                value: c.volume || 0,
                color: c.close >= c.open ? 'rgba(16, 185, 129, 0.36)' : 'rgba(239, 68, 68, 0.36)',
              }))
            : []
        );
      } else {
        this._renderFallbackCanvas();
      }
    }

    toggleLines(visible) {
      this.showLines = visible;
      this.renderPriceLines();
    }

    fitContent() {
      if (!this.useFallback && this.chart) {
        this.chart.timeScale().fitContent();
      } else {
        this._renderFallbackCanvas();
      }
    }

    zoomIn() {
      if (!this.useFallback && this.chart) {
        const ts = this.chart.timeScale();
        const curr = ts.options().barSpacing || 8;
        ts.applyOptions({ barSpacing: Math.min(28, curr * 1.25) });
      }
    }

    zoomOut() {
      if (!this.useFallback && this.chart) {
        const ts = this.chart.timeScale();
        const curr = ts.options().barSpacing || 8;
        ts.applyOptions({ barSpacing: Math.max(3, curr * 0.8) });
      }
    }

    toggleCrosshair(enabled) {
      if (!this.useFallback && this.chart) {
        const LWC = global.LightweightCharts;
        this.chart.applyOptions({
          crosshair: {
            mode: enabled
              ? LWC.CrosshairMode ? LWC.CrosshairMode.Normal : 0
              : LWC.CrosshairMode ? LWC.CrosshairMode.Hidden : 2,
          },
        });
      }
    }

    /**
     * Full-featured high-DPI HTML5 Canvas Fallback Renderer
     * Renders candlesticks, volume, EMAs, signal arrows, and Entry/TP1/TP2/SL lines.
     */
    _renderFallbackCanvas() {
      if (!this.useFallback || !this.fallbackCanvas || !this.candles.length) return;
      const canvas = this.fallbackCanvas;
      const ctx = canvas.getContext('2d');
      const dpr = global.devicePixelRatio || 1;
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#0b0e14';
      ctx.fillRect(0, 0, w, h);

      const padRight = 76;
      const padTop = 18;
      const padBottom = 26;
      const chartW = Math.max(100, w - padRight);
      const chartH = Math.max(100, h - padTop - padBottom);

      const visibleCount = Math.min(110, this.candles.length);
      const slice = this.candles.slice(-visibleCount);
      const offsetIdx = this.candles.length - visibleCount;

      let minP = Infinity;
      let maxP = -Infinity;
      let maxV = 0;

      for (const c of slice) {
        if (c.low < minP) minP = c.low;
        if (c.high > maxP) maxP = c.high;
        if ((c.volume || 0) > maxV) maxV = c.volume || 0;
      }

      if (
        this.showLines &&
        this.activeSignal &&
        this.pairConfig &&
        this.activeSignal.pair === this.pairConfig.symbol
      ) {
        minP = Math.min(minP, this.activeSignal.sl, this.activeSignal.tp2);
        maxP = Math.max(maxP, this.activeSignal.sl, this.activeSignal.tp2);
      }

      const rangeP = Math.max(maxP - minP, 1e-9);
      minP -= rangeP * 0.08;
      maxP += rangeP * 0.08;

      const yForPrice = (p) => padTop + ((maxP - p) / (maxP - minP)) * chartH;
      const barStep = chartW / slice.length;
      const bodyW = Math.max(2, barStep * 0.62);

      // Grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      ctx.font = '10px JetBrains Mono, monospace';
      ctx.fillStyle = '#64748b';
      const decimals = this.pairConfig?.decimals ?? 2;

      for (let g = 0; g <= 5; g++) {
        const y = padTop + (chartH / 5) * g;
        const pVal = maxP - ((maxP - minP) / 5) * g;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(chartW, y);
        ctx.stroke();
        ctx.fillText(pVal.toFixed(decimals), chartW + 6, y + 3);
      }

      // Volume bars
      if (this.showVolume && maxV > 0) {
        const volMaxH = chartH * 0.18;
        slice.forEach((c, i) => {
          const x = i * barStep + barStep * 0.5;
          const vh = ((c.volume || 0) / maxV) * volMaxH;
          ctx.fillStyle = c.close >= c.open ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)';
          ctx.fillRect(x - bodyW / 2, padTop + chartH - vh, bodyW, vh);
        });
      }

      // Candlesticks
      slice.forEach((c, i) => {
        const x = i * barStep + barStep * 0.5;
        const isUp = c.close >= c.open;
        const color = isUp ? '#10b981' : '#ef4444';

        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(x, yForPrice(c.high));
        ctx.lineTo(x, yForPrice(c.low));
        ctx.stroke();

        const yOpen = yForPrice(c.open);
        const yClose = yForPrice(c.close);
        const top = Math.min(yOpen, yClose);
        const bh = Math.max(1.5, Math.abs(yClose - yOpen));
        ctx.fillStyle = color;
        ctx.fillRect(x - bodyW / 2, top, bodyW, bh);
      });

      // EMA 9 & 21
      if (this.showEma) {
        const drawLine = (emaArr, color) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          let started = false;
          slice.forEach((c, i) => {
            const pt = emaArr.find((e) => e.time === c.time);
            if (!pt) return;
            const x = i * barStep + barStep * 0.5;
            const y = yForPrice(pt.value);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          });
          ctx.stroke();
        };
        drawLine(this.ema9Data, '#38bdf8');
        drawLine(this.ema21Data, '#f5b700');
      }

      // Price lines for active signal
      if (
        this.showLines &&
        this.activeSignal &&
        this.pairConfig &&
        this.activeSignal.pair === this.pairConfig.symbol
      ) {
        const s = this.activeSignal;
        const lines = [
          { price: s.entry, color: '#38bdf8', label: 'ENTRY' },
          { price: s.tp1, color: '#10b981', label: 'TP1' },
          { price: s.tp2, color: '#ffd166', label: 'TP2' },
          { price: s.sl, color: '#ef4444', label: 'SL' },
        ];
        lines.forEach((l) => {
          const y = yForPrice(l.price);
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = l.color;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(chartW, y);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = l.color;
          ctx.fillRect(chartW + 2, y - 8, padRight - 4, 16);
          ctx.fillStyle = '#0b0e14';
          ctx.font = 'bold 9.5px JetBrains Mono, monospace';
          ctx.fillText(`${l.label}`, chartW + 5, y + 3);
        });
      }

      // Markers
      const tfSec = this.tfConfig?.seconds || 60;
      const matching = this.signals.filter((s) => s.pair === this.pairConfig?.symbol);
      matching.forEach((sig) => {
        const rawT = sig.candleTime || Math.floor(sig.createdAt / 1000);
        const snapped = Math.floor(rawT / tfSec) * tfSec;
        const i = slice.findIndex((c) => c.time === snapped);
        if (i < 0) return;
        const c = slice[i];
        const x = i * barStep + barStep * 0.5;
        ctx.fillStyle = sig.side === 'BUY' ? '#10b981' : '#ef4444';
        ctx.beginPath();
        if (sig.side === 'BUY') {
          const y = yForPrice(c.low) + 12;
          ctx.moveTo(x, y - 8);
          ctx.lineTo(x - 5, y);
          ctx.lineTo(x + 5, y);
        } else {
          const y = yForPrice(c.high) - 12;
          ctx.moveTo(x, y + 8);
          ctx.lineTo(x - 5, y);
          ctx.lineTo(x + 5, y);
        }
        ctx.closePath();
        ctx.fill();
      });

      // Suppress unused variable warning
      void offsetIdx;
      ctx.restore();
    }
  }

  TradeTime.ChartManager = new ChartManager();
})(window);
