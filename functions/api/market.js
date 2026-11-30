/**
 * Cloudflare Pages Function: /api/market
 * Fetches live Forex & Gold candles at $0 cost.
 * Uses Twelve Data if TWELVEDATA_API_KEY env var is set, otherwise uses
 * public Yahoo Finance FX/Gold chart endpoints server-side (no CORS issues).
 */
export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const symbol = (url.searchParams.get('symbol') || 'EUR/USD').toUpperCase().trim();
  const tf = url.searchParams.get('interval') || '1m';

  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=5',
    'Access-Control-Allow-Origin': '*',
  };

  try {
    // 1. Optional Twelve Data API if configured in Cloudflare Pages Environment Variables
    if (env && env.TWELVEDATA_API_KEY) {
      const tdInterval = { '1m': '1min', '5m': '5min', '15m': '15min', '1H': '1h', '4H': '4h' }[tf] || '1min';
      const tdUrl = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${tdInterval}&outputsize=180&apikey=${encodeURIComponent(env.TWELVEDATA_API_KEY)}`;
      const tdRes = await fetch(tdUrl);
      if (tdRes.ok) {
        const tdData = await tdRes.json();
        if (Array.isArray(tdData.values) && tdData.values.length > 20) {
          const candles = tdData.values
            .slice()
            .reverse()
            .map((v) => ({
              time: Math.floor(new Date(v.datetime.replace(' ', 'T') + 'Z').getTime() / 1000),
              open: parseFloat(v.open),
              high: parseFloat(v.high),
              low: parseFloat(v.low),
              close: parseFloat(v.close),
              volume: parseFloat(v.volume || 100),
            }))
            .filter((c) => Number.isFinite(c.time) && Number.isFinite(c.close));

          if (candles.length >= 20) {
            return new Response(
              JSON.stringify({ ok: true, source: 'TWELVEDATA', candles }),
              { status: 200, headers }
            );
          }
        }
      }
    }

    // 2. Public Yahoo Finance FX / Gold Chart Endpoint (free, server-side)
    const cleanPair = symbol.replace('/', '');
    let yahooSym = `${cleanPair}=X`;
    if (symbol === 'XAU/USD') yahooSym = 'GC=F';

    const yfMap = {
      '1m': { interval: '1m', range: '1d' },
      '5m': { interval: '5m', range: '5d' },
      '15m': { interval: '15m', range: '5d' },
      '1H': { interval: '60m', range: '1mo' },
      '4H': { interval: '60m', range: '3mo' },
    };
    const cfg = yfMap[tf] || yfMap['1m'];
    const yfUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?interval=${cfg.interval}&range=${cfg.range}`;

    const yfRes = await fetch(yfUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TradeTimeTerminal/1.0)' },
    });

    if (!yfRes.ok) {
      return new Response(JSON.stringify({ ok: false, error: `Upstream ${yfRes.status}` }), {
        status: 502,
        headers,
      });
    }

    const yfJson = await yfRes.json();
    const result = yfJson?.chart?.result?.[0];
    const timestamps = result?.timestamp;
    const quote = result?.indicators?.quote?.[0];

    if (!Array.isArray(timestamps) || !quote) {
      return new Response(JSON.stringify({ ok: false, error: 'No candle data' }), {
        status: 404,
        headers,
      });
    }

    let candles = [];
    for (let i = 0; i < timestamps.length; i++) {
      const o = quote.open?.[i];
      const h = quote.high?.[i];
      const l = quote.low?.[i];
      const c = quote.close?.[i];
      const v = quote.volume?.[i];
      if (o == null || h == null || l == null || c == null) continue;
      candles.push({
        time: Number(timestamps[i]),
        open: Number(o),
        high: Number(h),
        low: Number(l),
        close: Number(c),
        volume: Number(v || 100),
      });
    }

    // Aggregate 1H candles into 4H buckets if requested
    if (tf === '4H' && candles.length > 0) {
      const buckets = new Map();
      for (const bar of candles) {
        const bTime = Math.floor(bar.time / 14400) * 14400;
        const existing = buckets.get(bTime);
        if (!existing) {
          buckets.set(bTime, { ...bar, time: bTime });
        } else {
          existing.high = Math.max(existing.high, bar.high);
          existing.low = Math.min(existing.low, bar.low);
          existing.close = bar.close;
          existing.volume += bar.volume;
        }
      }
      candles = Array.from(buckets.values());
    }

    candles = candles.slice(-200);
    if (candles.length < 20) {
      return new Response(JSON.stringify({ ok: false, error: 'Insufficient bars' }), {
        status: 404,
        headers,
      });
    }

    return new Response(
      JSON.stringify({ ok: true, source: 'LIVE_FX', candles }),
      { status: 200, headers }
    );
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: err.message || 'Feed error' }), {
      status: 500,
      headers,
    });
  }
}
