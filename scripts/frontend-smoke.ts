// Runtime smoke test for frontend/lib/kerno.ts against the live devnet S2
// program. Read-only: config, policy, current window market, pool, position.
// Run: npx tsx scripts/frontend-smoke.ts
import { PublicKey } from "@solana/web3.js";
import {
  createClient,
  getConfig,
  getMarket,
  getPolicy,
  getPoolInfo,
  getPosition,
  marketPda,
  poolPda,
  windowIdNow,
  RPC_URL,
} from "../frontend/lib/kerno";

const DEMO = new PublicKey("4dCLoqCPsurYxciSV6bh81skEJ7dfXXeeweKaFjfEGsb");

async function main() {
  console.log(
    "kerno frontend smoke — rpc:",
    RPC_URL.replace(/api_key=[^&]+/, "api_key=***"),
  );
  const { connection, program } = createClient();
  const slot = await connection.getSlot();
  console.log("  ✓ connection — slot", slot);

  const cfg = await getConfig(program);
  console.log(
    cfg
      ? `  ✓ config — authority=${cfg.authority.toBase58().slice(0, 8)}… fee=${cfg.feeBps}bps sponsor=${cfg.gasSponsor}`
      : "  ! config missing",
  );

  const policy = await getPolicy(program);
  console.log(
    policy
      ? `  ✓ policy — cutoff=${policy.tradeCutoffSecs}s ramp=${policy.feeRampBps}bps/${policy.feeRampWindowSecs}s`
      : "  ! policy missing (S2)",
  );

  const id = windowIdNow();
  const market = await getMarket(program, marketPda(id));
  console.log(
    market
      ? `  ✓ market ${id} — status=${market.status} outcome=${market.outcome} up=${market.upShares} down=${market.downShares}`
      : `  ! market ${id} not opened yet (expected between cranks)`,
  );

  const pool = await getPoolInfo(program, marketPda(id));
  console.log(
    pool
      ? `  ✓ pool — reserve=${pool.reserve} lpFees=${pool.lpFeesAccrued} paidOut=${pool.paidOut} up=${pool.marginal.up.toFixed(2)}`
      : "  ! pool not initialised for this window",
  );

  const pos = await getPosition(program, marketPda(id), DEMO).catch(() => null);
  console.log(
    pos
      ? `  ✓ demo position — up=${pos.upShares} down=${pos.downShares}`
      : "  · no demo position this window",
  );

  console.log("✅ frontend smoke PASSED");
}

main().catch((e) => {
  console.error("✗ frontend smoke FAILED:", e);
  process.exit(1);
});
