/**
 * sound.js
 * Lightweight Web Audio API synthesizer for trading terminal alerts.
 * Requires zero external audio assets and respects user mute preferences.
 */
(function (global) {
  'use strict';

  const TradeTime = (global.TradeTime = global.TradeTime || {});

  class SoundManager {
    constructor() {
      this.enabled = true;
      this.ctx = null;
    }

    setEnabled(val) {
      this.enabled = Boolean(val);
    }

    _ensureContext() {
      if (!this.enabled) return null;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        try {
          this.ctx = new AudioCtx();
        } catch (e) {
          return null;
        }
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    _playTone(freq, duration, type = 'sine', delay = 0, gainPeak = 0.08) {
      const ctx = this._ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playSignal(side) {
      if (!this.enabled) return;
      if (side === 'BUY') {
        this._playTone(587.33, 0.12, 'triangle', 0, 0.09);     // D5
        this._playTone(880.0, 0.18, 'triangle', 0.09, 0.09);   // A5
      } else {
        this._playTone(523.25, 0.12, 'triangle', 0, 0.09);     // C5
        this._playTone(349.23, 0.18, 'triangle', 0.09, 0.09);  // F4
      }
    }

    playOutcome(status) {
      if (!this.enabled) return;
      if (status === 'TP1 HIT') {
        this._playTone(659.25, 0.11, 'sine', 0, 0.07);
        this._playTone(987.77, 0.16, 'sine', 0.08, 0.08);
      } else if (status === 'TP2 HIT') {
        this._playTone(659.25, 0.1, 'sine', 0, 0.08);
        this._playTone(880.0, 0.1, 'sine', 0.08, 0.08);
        this._playTone(1174.66, 0.22, 'sine', 0.16, 0.09);
      } else if (status === 'SL HIT') {
        this._playTone(261.63, 0.14, 'sawtooth', 0, 0.045);
        this._playTone(196.0, 0.22, 'sawtooth', 0.11, 0.045);
      }
    }
  }

  TradeTime.Sound = new SoundManager();
})(window);
