// Same-origin JSON-RPC proxy. The upstream devnet endpoint does not answer
// CORS preflight, so the browser cannot call it directly. The license key
// stays server-side in RPC_URL and never reaches the client bundle.
import { NextRequest, NextResponse } from "next/server";

const UPSTREAM =
  process.env.RPC_URL ??
  "https://api.devnet.solana.com";
const MAX_BODY = 256 * 1024; // getProgramAccounts filters can be large
const NO_STORE = { "cache-control": "no-store, private" };

export async function POST(req: NextRequest) {
  try {
    const body = await req.text();
    if (Buffer.byteLength(body, "utf8") > MAX_BODY) {
      return NextResponse.json(
        { jsonrpc: "2.0", error: { code: -32600, message: "request too large" }, id: null },
        { status: 413, headers: NO_STORE },
      );
    }
    // Do not forward client auth/cookie headers and do not let a CDN cache a
    // response that contains a user's account data.
    const res = await fetch(UPSTREAM, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    return new NextResponse(await res.text(), {
      status: res.status,
      headers: { "content-type": "application/json", ...NO_STORE },
    });
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", error: { code: -32000, message: "upstream RPC unavailable" }, id: null },
      { status: 502, headers: NO_STORE },
    );
  }
}
