// Server-side BTC/USD 1-minute candles. Binance public spot klines are used as
// a reference; CoinGecko is the fallback. The market itself still settles from
// Pyth — this feed only draws the terminal chart.
import dns from "node:dns";
import { NextRequest, NextResponse } from "next/server";

// Node resolves AAAA first on Windows; Binance's IPv6 path stalls ~4s here.
dns.setDefaultResultOrder("ipv4first");

export const dynamic = "force-dynamic";

const INTERVALS = new Set(["1s", "1m", "5m", "15m"]);

type Candle = {
  time: number; // unix seconds, start of the 1-minute bucket
  open: number;
  high: number;
  low: number;
  close: number;
};

const json = (body: unknown) =>
  NextResponse.json(body, { headers: { "cache-control": "no-store" } });

/** Aggregate raw [timestampMs, price] samples into 1-minute OHLC candles. */
function bucket(
  prices: [number, number][],
  limit = 60,
  bucketSeconds = 60,
): Candle[] {
  const map = new Map<number, Candle>();
  for (const [ms, price] of prices) {
    if (!Number.isFinite(price) || price <= 0) continue;
    const t = Math.floor(ms / 1000 / bucketSeconds) * bucketSeconds;
    const c = map.get(t);
    if (c) {
      c.high = Math.max(c.high, price);
      c.low = Math.min(c.low, price);
      c.close = price;
    } else {
      map.set(t, { time: t, open: price, high: price, low: price, close: price });
    }
  }
  return [...map.values()].sort((a, b) => a.time - b.time).slice(-limit);
}

export async function GET(req: NextRequest) {
  // The terminal chart asks for 1s points; anything else defaults to 1m.
  const requested = req.nextUrl.searchParams.get("interval") ?? "1m";
  const interval = INTERVALS.has(requested) ? requested : "1m";
  const limit = Math.min(
    500,
    Math.max(10, Number(req.nextUrl.searchParams.get("limit")) || 60),
  );
  // Prefer Binance public market-data endpoints, which return real OHLC
  // klines. The free CoinGecko fallback below only has sparse samples.
  for (const url of [
    `https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=${interval}&limit=${limit}`,
    `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=${interval}&limit=${limit}`,
  ]) {
    try {
      const res = await fetch(url, {
        next: { revalidate: 10 },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const rows: any = await res.json();
      if (!Array.isArray(rows)) continue;
      const candles: Candle[] = rows
        .map((r) => ({
          time: Math.floor(Number(r[0]) / 1000),
          open: Number(r[1]),
          high: Number(r[2]),
          low: Number(r[3]),
          close: Number(r[4]),
        }))
        .filter(
          (c) =>
            Number.isFinite(c.time) &&
            Number.isFinite(c.open) &&
            Number.isFinite(c.high) &&
            Number.isFinite(c.low) &&
            Number.isFinite(c.close) &&
            c.open > 0,
        );
      if (!candles.length) continue;
      return json({ candles, source: "Binance BTCUSDT" });
    } catch {
      /* try the next endpoint */
    }
  }
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=1",
      { next: { revalidate: 10 }, signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) throw new Error(`coingecko ${res.status}`);
    const data: any = await res.json();
    const candles = bucket(data?.prices ?? [], 60, 300);
    if (!candles.length) throw new Error("empty prices");
    return json({ candles, source: "CoinGecko BTC/USD (5m)" });
  } catch {
    return json({ candles: [], error: "candle feed unavailable" });
  }
}
