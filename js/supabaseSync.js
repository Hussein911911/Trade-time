/**
 * supabaseSync.js
 * Lightweight Supabase Auth + PostgREST client for Trade-Time.
 * Supports Email/Password Sign-In & Sign-Up, automatic token refresh,
 * user-scoped RLS cloud sync, and seamless localStorage fallback.
 */
(function (global) {
  'use strict';

  const TradeTime = (global.TradeTime = global.TradeTime || {});

  const SUPABASE_URL = 'https://xtbymeypnqwgspsyufgb.supabase.co';
  const SUPABASE_ANON_KEY =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh0YnltZXlwbnF3Z3Nwc3l1ZmdiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5OTM5NjksImV4cCI6MjExMTU2OTk2OX0.qTkdh6EbxKwf__Z1BGIs3C2CnsDN3Rabt1FGC_7dK_A';
  const AUTH_STORAGE_KEY = 'tt_supabase_auth_v1';

  class SupabaseSyncManager {
    constructor() {
      this.status = 'CONNECTING'; // CONNECTING | SYNCED | LOCAL
      this.onStatusChange = null;
      this.onAuthChange = null;
      this._settingsTimer = null;

      this.user = null;
      this.accessToken = null;
      this.refreshToken = null;
      this.expiresAt = 0;
    }

    setStatusCallback(cb) {
      this.onStatusChange = cb;
    }

    setAuthCallback(cb) {
      this.onAuthChange = cb;
    }

    getSessionKey() {
      return this.user ? `user_${this.user.id}` : 'default';
    }

    getUser() {
      return this.user;
    }

    _setStatus(status) {
      if (this.status !== status) {
        this.status = status;
        this.onStatusChange?.(status);
      }
    }

    _saveAuthSession(data) {
      const session = data?.session || data;
      if (!session?.access_token || !session?.user) return false;
      this.accessToken = session.access_token;
      this.refreshToken = session.refresh_token || null;
      this.user = session.user;
      const expiresIn = Number(session.expires_in || 3600);
      this.expiresAt = Math.floor(Date.now() / 1000) + expiresIn - 60;

      try {
        localStorage.setItem(
          AUTH_STORAGE_KEY,
          JSON.stringify({
            access_token: this.accessToken,
            refresh_token: this.refreshToken,
            expires_at: this.expiresAt,
            user: this.user,
          })
        );
      } catch (e) {}

      this.onAuthChange?.(this.user);
      return true;
    }

    _clearAuthSession() {
      this.accessToken = null;
      this.refreshToken = null;
      this.user = null;
      this.expiresAt = 0;
      try {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      } catch (e) {}
      this.onAuthChange?.(null);
    }

    async restoreSession() {
      try {
        const raw = localStorage.getItem(AUTH_STORAGE_KEY);
        if (!raw) return null;
        const saved = JSON.parse(raw);
        if (!saved?.access_token || !saved?.user) return null;

        this.accessToken = saved.access_token;
        this.refreshToken = saved.refresh_token || null;
        this.user = saved.user;
        this.expiresAt = Number(saved.expires_at || 0);

        const nowSec = Math.floor(Date.now() / 1000);
        if (this.expiresAt && nowSec >= this.expiresAt && this.refreshToken) {
          await this._refreshAccessToken();
        }
        this.onAuthChange?.(this.user);
        return this.user;
      } catch (e) {
        return null;
      }
    }

    async _refreshAccessToken() {
      if (!this.refreshToken) return false;
      try {
        const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refresh_token: this.refreshToken }),
        });
        if (!res.ok) {
          this._clearAuthSession();
          return false;
        }
        const data = await res.json();
        return this._saveAuthSession(data);
      } catch (e) {
        return false;
      }
    }

    async signIn(email, password) {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error_description || data?.msg || 'Sign in failed');
      }
      this._saveAuthSession(data);
      return this.user;
    }

    async signUp(email, password) {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error_description || data?.msg || 'Sign up failed');
      }
      const hasSession = this._saveAuthSession(data);
      return { user: this.user, needsEmailConfirm: !hasSession };
    }

    async signOut() {
      const token = this.accessToken;
      this._clearAuthSession();
      if (token) {
        fetch(`${SUPABASE_URL}/auth/v1/logout`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${token}`,
          },
        }).catch(() => {});
      }
    }

    _headers(extra = {}) {
      const bearer = this.accessToken || SUPABASE_ANON_KEY;
      return {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${bearer}`,
        'Content-Type': 'application/json',
        ...extra,
      };
    }

    async _request(path, options = {}, timeoutMs = 4500) {
      const nowSec = Math.floor(Date.now() / 1000);
      if (this.user && this.expiresAt && nowSec >= this.expiresAt && this.refreshToken) {
        await this._refreshAccessToken();
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
          ...options,
          headers: this._headers(options.headers || {}),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) {
          throw new Error(`Supabase HTTP ${res.status}`);
        }
        this._setStatus('SYNCED');
        const text = await res.text();
        return text ? JSON.parse(text) : null;
      } catch (err) {
        clearTimeout(timer);
        this._setStatus('LOCAL');
        throw err;
      }
    }

    _signalToRow(sig) {
      return {
        id: sig.id,
        session_id: this.getSessionKey(),
        user_id: this.user ? this.user.id : null,
        pair: sig.pair,
        timeframe: sig.timeframe,
        tf_seconds: sig.tfSeconds,
        asset_class: sig.assetClass || 'CRYPTO',
        unit_label: sig.unitLabel || 'Units',
        contract_size: Number(sig.contractSize ?? 1),
        decimals: Number(sig.decimals ?? 2),
        side: sig.side,
        confidence: Number(sig.confidence),
        entry_price: Number(sig.entry),
        sl_price: Number(sig.sl),
        tp1_price: Number(sig.tp1),
        tp2_price: Number(sig.tp2),
        rr1: Number(sig.rr1),
        rr2: Number(sig.rr2),
        atr: Number(sig.atr ?? 0),
        factors: sig.factors || [],
        status: sig.status,
        tp1_hit: Boolean(sig.tp1Hit),
        finalized: Boolean(sig.finalized),
        result_r: Number(sig.resultR ?? 0),
        risk_usd: Number(sig.riskUsd ?? 100),
        candle_time: Number(sig.candleTime || Math.floor(sig.createdAt / 1000)),
        is_forced: Boolean(sig.isForced),
        created_at: Number(sig.createdAt),
        closed_at: sig.closedAt ? Number(sig.closedAt) : null,
      };
    }

    _rowToSignal(row) {
      return {
        id: row.id,
        pair: row.pair,
        timeframe: row.timeframe,
        tfSeconds: Number(row.tf_seconds),
        assetClass: row.asset_class,
        unitLabel: row.unit_label,
        contractSize: Number(row.contract_size),
        decimals: Number(row.decimals),
        side: row.side,
        confidence: Number(row.confidence),
        entry: Number(row.entry_price),
        sl: Number(row.sl_price),
        tp1: Number(row.tp1_price),
        tp2: Number(row.tp2_price),
        rr1: Number(row.rr1),
        rr2: Number(row.rr2),
        atr: Number(row.atr),
        factors: Array.isArray(row.factors) ? row.factors : [],
        status: row.status,
        tp1Hit: Boolean(row.tp1_hit),
        finalized: Boolean(row.finalized),
        resultR: Number(row.result_r),
        riskUsd: Number(row.risk_usd),
        candleTime: Number(row.candle_time),
        isForced: Boolean(row.is_forced),
        createdAt: Number(row.created_at),
        closedAt: row.closed_at ? Number(row.closed_at) : null,
      };
    }

    async loadInitialData() {
      try {
        const filter = this.user
          ? `user_id=eq.${encodeURIComponent(this.user.id)}`
          : `session_id=eq.default&user_id=is.null`;

        const [settingsRows, signalRows] = await Promise.all([
          this._request(`terminal_settings?${filter}&limit=1`),
          this._request(`scalp_signals?${filter}&order=created_at.desc&limit=120`),
        ]);

        const settings = Array.isArray(settingsRows) && settingsRows.length ? settingsRows[0] : null;
        const signals = Array.isArray(signalRows) ? signalRows.map((r) => this._rowToSignal(r)) : null;

        return { ok: true, settings, signals };
      } catch (err) {
        return { ok: false, settings: null, signals: null };
      }
    }

    upsertSignal(signal) {
      if (!signal) return;
      const row = this._signalToRow(signal);
      this._request('scalp_signals?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(row),
      }).catch(() => {});
    }

    saveSettings(stateObj) {
      if (this._settingsTimer) clearTimeout(this._settingsTimer);
      this._settingsTimer = setTimeout(() => {
        const payload = {
          session_id: this.getSessionKey(),
          user_id: this.user ? this.user.id : null,
          pair_symbol: stateObj.pairSymbol,
          timeframe: stateObj.timeframe,
          custom_pairs: stateObj.customPairs || [],
          bot_active: Boolean(stateObj.botActive),
          auto_signal: Boolean(stateObj.autoSignal),
          min_confidence: Number(stateObj.minConfidence),
          sound_enabled: Boolean(stateObj.soundEnabled),
          balance: Number(stateObj.balance),
          risk_percent: Number(stateObj.riskPercent),
          updated_at: new Date().toISOString(),
        };
        this._request('terminal_settings?on_conflict=session_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(payload),
        }).catch(() => {});
      }, 450);
    }

    clearSignals() {
      const filter = this.user
        ? `user_id=eq.${encodeURIComponent(this.user.id)}`
        : `session_id=eq.default&user_id=is.null`;
      this._request(`scalp_signals?${filter}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      }).catch(() => {});
    }
  }

  TradeTime.SupabaseSync = new SupabaseSyncManager();
})(window);
