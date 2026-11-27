// Server-side BTC/USD 1-minute candles. Binance public spot klines are used as
// a reference; CoinGecko is the fallback. The market itself still settles from
// Pyth — this feed only draws the terminal chart.
import dns from "node:dns";
import { NextResponse } from "next/server";

// Node resolves AAAA first on Windows; Binance's IPv6 path stalls ~4s here.
dns.setDefaultResultOrder("ipv4first");

export const dynamic = "force-dynamic";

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
function bucket(prices: [number, number][], limit = 60): Candle[] {
  const map = new Map<number, Candle>();
  for (const [ms, price] of prices) {
    if (!Number.isFinite(price) || price <= 0) continue;
    const t = Math.floor(ms / 1000 / 60) * 60;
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

export async function GET() {
  try {
    const res = await fetch(
      "https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1m&limit=60",
      { next: { revalidate: 10 }, signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) throw new Error(`binance ${res.status}`);
    const rows: any[] = await res.json();
    const candles: Candle[] = rows.map((r) => ({
      time: Math.floor(Number(r[0]) / 1000),
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
    }));
    if (!candles.length) throw new Error("empty klines");
    return json({ candles, source: "Binance BTCUSDT" });
  } catch {
    try {
      const res = await fetch(
        "https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=1",
        { next: { revalidate: 10 }, signal: AbortSignal.timeout(8000) },
      );
      if (!res.ok) throw new Error(`coingecko ${res.status}`);
      const data: any = await res.json();
      const candles = bucket(data?.prices ?? []);
      if (!candles.length) throw new Error("empty prices");
      return json({ candles, source: "CoinGecko BTC/USD" });
    } catch {
      return json({ candles: [], error: "candle feed unavailable" });
    }
  }
}
