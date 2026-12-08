// Server-side BTC/USD spot price for the chart header. Binance public spot is
// used as a reference price; the market itself still settles from Pyth.
import dns from "node:dns";
import { NextResponse } from "next/server";

// Node resolves AAAA first on Windows; Binance's IPv6 path stalls ~4s here.
dns.setDefaultResultOrder("ipv4first");

export const dynamic = "force-dynamic";

export async function GET() {
  for (const url of [
    "https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT",
    "https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT",
  ]) {
    try {
      const res = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) continue;
      const json: any = await res.json();
      const price = Number(json?.price);
      if (!Number.isFinite(price) || price <= 0) continue;
      return NextResponse.json(
        { price, source: "Binance BTCUSDT" },
        { headers: { "cache-control": "no-store" } },
      );
    } catch {
      /* try the next feed */
    }
  }
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd",
      { cache: "no-store", signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) throw new Error(`coingecko ${res.status}`);
    const json: any = await res.json();
    const price = Number(json?.bitcoin?.usd);
    if (Number.isFinite(price) && price > 0)
      return NextResponse.json(
        { price, source: "CoinGecko BTC/USD" },
        { headers: { "cache-control": "no-store" } },
      );
  } catch {
    /* fall through */
  }
  return NextResponse.json(
    { price: null, error: "price feed unavailable" },
    { headers: { "cache-control": "no-store" } },
  );
}
