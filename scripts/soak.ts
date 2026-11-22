// Kerno soak - watch the devnet lifecycle for 24h (or --duration <min>).
// One line per minute: window status + outcome, pool reserve, demo position,
// demo SOL balance. Exits 1 when something looks anomalous.
//
// Usage:
//   npx tsx scripts/soak.ts                 # runs ~forever (recommended: 24h)
//   npx tsx scripts/soak.ts --duration 360  # 6-hour soak for testing
//
// Output: lines on stdout + soak.log. No keys printed.
import { Keypair } from "@solana/web3.js";
import {
  createClient,
  getMarket,
  getPosition,
  marketPda,
  windowIdNow,
  type MarketInfo,
  type PositionInfo,
} from "../frontend/lib/kerno";
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const DEMO = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync("wallets/demo.json", "utf8"))),
);
const MIN = Number(process.env.SOAK_INTERVAL ?? 60);
const durationMs = process.env.SOAK_DURATION ? Number(process.env.SOAK_DURATION) * 60_000 : null;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function line(row: Record<string, unknown>) {
  const s = `${new Date().toISOString().slice(11, 16)} ${Object.entries(row)
    .map(([k, v]) => `${k}=${v}`)
    .join(" ")}`;
  console.log(s);
  // soak.log is a convenience; when stdout is already redirected there it
  // may be locked (Windows), so tolerate the failure silently.
  try {
    appendFileSync(resolve("soak.log"), s + "\n");
  } catch {
    /* ignore */
  }
}

function expectAnomaly(m: MarketInfo | null, p: PositionInfo | null): string | null {
  if (!m) return "market missing (no window opened)";
  const now = Math.floor(Date.now() / 1000);
  if (m.status === "open" && now >= m.windowEnd && m.outcome === "pending")
    return "open past end with no settle in sight";
  if (m.status === "settled" && m.outcome === "pending") return "settled without outcome";
  if (m.status === "open" && p && p.claimed) return "claimed during open";
  return null;
}

async function main() {
  const { program, connection } = createClient();
  const demoSol = async () => (await connection.getBalance(DEMO.publicKey)) / 1e9;
  const start = Date.now();
  let bad = 0;
  while (true) {
    const id = windowIdNow();
    const m = await getMarket(program, marketPda(id));
    const p = await getPosition(program, marketPda(id), DEMO.publicKey).catch(() => null);
    const anom = expectAnomaly(m, p);
    if (anom) {
      bad++;
      line({ level: "ANOMALY", msg: anom, window: id.toString() });
      if (bad >= 3) {
        line({ level: "FAIL", msg: "3 anomalies in a row, giving up" });
        process.exit(1);
      }
    } else if (bad > 0) bad = 0;
    line({
      window: id.toString(),
      status: m?.status ?? "none",
      outcome: m?.outcome ?? "-",
      pos: p ? `up${p.upShares} down${p.downShares} claimed=${p.claimed}` : "-",
      demoSOL: (await demoSol()).toFixed(3),
    });
    if (durationMs && Date.now() - start >= durationMs) {
      line({ level: "done", msg: "duration elapsed" });
      return;
    }
    await sleep(MIN * 1000);
  }
}

main().catch((e) => {
  console.error("✗ soak:", e);
  process.exit(1);
});
