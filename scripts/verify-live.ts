// Live end-to-end verification against devnet, using the same client code the
// app uses: wait for the current round → buy both sides (sponsored) → wait for
// the keeper to settle → claim the winning side → assert the position is closed.
//
// Usage:
//   npx tsx --env-file=.env scripts/verify-live.ts
import fs from "node:fs";
import dns from "node:dns";
import { Keypair, Transaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  buy,
  claim,
  computeClaimable,
  createClient,
  formatBtc,
  getMarket,
  getPosition,
  getUsdcAtaBalance,
  marketPda,
  windowIdNow,
  USDC_MINT,
  WINDOW_SECS,
} from "../frontend/lib/kerno";

dns.setDefaultResultOrder("ipv4first");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (s: string) => console.log(`[verify] ${s}`);

function loadKeypair(path: string): Keypair {
  const raw = JSON.parse(fs.readFileSync(path, "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(raw));
}

function envPath(name: string, fallback: string): string {
  const p = process.env[name] ?? fallback;
  return p.replace(/^~/, process.env.USERPROFILE ?? process.env.HOME ?? "");
}

async function main() {
  const demo = loadKeypair(envPath("DEMO_KEYPAIR", "wallets/demo.json"));
  const sponsor = loadKeypair(envPath("SPONSOR_KEYPAIR", "wallets/sponsor.json"));
  const adminPath = envPath("ADMIN_KEYPAIR", "");
  const admin = adminPath && fs.existsSync(adminPath) ? loadKeypair(adminPath) : null;

  const { connection, program } = createClient(demo as any);

  // Wait for a round with enough time left to place both bets.
  let windowId = windowIdNow();
  for (let i = 0; i < 60; i++) {
    const left = Number(windowId) * WINDOW_SECS + WINDOW_SECS - Math.floor(Date.now() / 1000);
    const market = await getMarket(program, marketPda(windowId));
    if (market && market.status === "open" && left > 90) break;
    if (left <= 90) {
      const next = (Number(windowId) + 1) * WINDOW_SECS + 6;
      const wait = Math.max(0, next - Math.floor(Date.now() / 1000));
      log(`waiting ${wait}s for the next window`);
      await sleep(wait * 1000);
      windowId = windowIdNow();
      continue;
    }
    await sleep(5000);
  }

  const marketKey = marketPda(windowId);
  let market = await getMarket(program, marketKey);
  if (!market || market.status !== "open") {
    throw new Error(`round ${windowId} is not open — is the keeper running?`);
  }
  log(`round ${windowId} open, BTC open ${formatBtc(market.openPrice, market.openExp)}`);

  // Fund the demo wallet with devnet USDC if needed (admin is the mint authority).
  let balance = await getUsdcAtaBalance(connection, demo.publicKey);
  if (balance < 5) {
    if (!admin) throw new Error("demo wallet is low on USDC and ADMIN_KEYPAIR is unavailable");
    const ata = getAssociatedTokenAddressSync(USDC_MINT, demo.publicKey);
    const tx = new Transaction();
    // Minting needs the ATA to exist; a fresh demo wallet may not have one.
    if (!(await connection.getAccountInfo(ata))) {
      tx.add(
        createAssociatedTokenAccountIdempotentInstruction(
          admin.publicKey,
          ata,
          demo.publicKey,
          USDC_MINT,
        ),
      );
    }
    tx.add(createMintToInstruction(USDC_MINT, ata, admin.publicKey, 20_000_000n));
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    tx.feePayer = admin.publicKey;
    tx.sign(admin);
    const sig = await connection.sendRawTransaction(tx.serialize());
    log(`minted 20 USDC to demo (${sig.slice(0, 12)}…)`);
    for (let i = 0; i < 30; i++) {
      const st = (await connection.getSignatureStatuses([sig])).value[0];
      if (st?.err) throw new Error(`mint failed: ${JSON.stringify(st.err)}`);
      if (st?.confirmationStatus) break;
      await sleep(700);
    }
    balance = await getUsdcAtaBalance(connection, demo.publicKey);
  }
  log(`demo USDC balance ${balance.toFixed(2)}`);

  // Both sides: whichever settles, one position must be claimable.
  const higherSig = await buy(program, connection, demo as any, marketKey, "up", 1_000_000n, sponsor);
  log(`buy Higher $1 → ${higherSig.slice(0, 16)}…`);
  const lowerSig = await buy(program, connection, demo as any, marketKey, "down", 1_000_000n, sponsor);
  log(`buy Lower $1 → ${lowerSig.slice(0, 16)}…`);

  let position = await getPosition(program, marketKey, demo.publicKey);
  if (!position || (position.upShares === 0n && position.downShares === 0n)) {
    throw new Error("buy succeeded but the position has no shares");
  }
  log(`position: ${position.upShares} up shares / ${position.downShares} down shares`);

  // The keeper settles after the window ends; poll until it does.
  const deadline = Date.now() + 16 * 60 * 1000;
  while (Date.now() < deadline) {
    market = await getMarket(program, marketKey);
    if (market?.status === "settled") break;
    await sleep(15_000);
  }
  if (!market || market.status !== "settled") {
    throw new Error("round did not settle within 16 minutes — check the keeper");
  }
  log(`settled: outcome=${market.outcome} close=${formatBtc(market.closePrice, market.closeExp)}`);

  position = await getPosition(program, marketKey, demo.publicKey);
  const claimable = position ? computeClaimable(market, position) : null;
  if (!claimable) throw new Error("settled round has no claimable position");
  log(`claimable ${Number(claimable.amount) / 1e6} USDC (${claimable.kind})`);

  const before = await getUsdcAtaBalance(connection, demo.publicKey);
  const claimSig = await claim(program, connection, demo as any, marketKey, sponsor);
  log(`claim → ${claimSig.slice(0, 16)}…`);

  const after = await getUsdcAtaBalance(connection, demo.publicKey);
  position = await getPosition(program, marketKey, demo.publicKey);
  if (!position?.claimed) throw new Error("claim transaction confirmed but position is not marked claimed");
  if (after <= before) throw new Error("claim confirmed but USDC balance did not increase");

  log(`PASS — balance ${before.toFixed(2)} → ${after.toFixed(2)} USDC`);
  log(`explorer: https://explorer.solana.com/tx/${claimSig}?cluster=devnet`);
}

main().catch((e) => {
  console.error(`[verify] FAIL — ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
