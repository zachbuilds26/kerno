// Server-side BTC/USD spot price for the chart header. Binance public spot is
// used as a reference price; the market itself still settles from Pyth.
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const res = await fetch(
      "https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT",
      { cache: "no-store" },
    );
    if (!res.ok) throw new Error(`binance ${res.status}`);
    const json: any = await res.json();
    const price = Number(json?.price);
    if (!Number.isFinite(price)) throw new Error("no price");
    return NextResponse.json(
      { price, source: "Binance BTCUSDT" },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    try {
      const res = await fetch(
        "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd",
        { cache: "no-store" },
      );
      const json: any = await res.json();
      const price = Number(json?.bitcoin?.usd);
      if (Number.isFinite(price))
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
}
