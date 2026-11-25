// Same-origin JSON-RPC proxy. OrbitFlare's devnet endpoint does not answer
// CORS preflight, so the browser cannot call it directly. The license key
// stays server-side in RPC_URL and never reaches the client bundle.
import { NextRequest, NextResponse } from "next/server";

const UPSTREAM =
  process.env.RPC_URL ??
  "https://api.devnet.solana.com";

export async function POST(req: NextRequest) {
  try {
    const body = await req.text();
    const res = await fetch(UPSTREAM, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      cache: "no-store",
    });
    return new NextResponse(await res.text(), {
      status: res.status,
      headers: { "content-type": "application/json" },
    });
  } catch (e) {
    return NextResponse.json(
      { jsonrpc: "2.0", error: { code: -32000, message: String((e as Error).message ?? e) }, id: null },
      { status: 502 },
    );
  }
}
