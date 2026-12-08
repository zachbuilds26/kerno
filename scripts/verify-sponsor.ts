// Exercises the browser gas-sponsorship path: build a buy tx, let the app's
// /api/sponsor route co-sign it, sign as the user, send, and confirm.
//
// Requires the frontend to be running (default http://localhost:3000).
//
// Usage:
//   npx tsx --env-file=.env scripts/verify-sponsor.ts
import fs from "node:fs";
import dns from "node:dns";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import {
  buildBuyTx,
  confirmSignature,
  createClient,
  getMarket,
  getPosition,
  marketPda,
  windowIdNow,
  WINDOW_SECS,
} from "../frontend/lib/kerno";

dns.setDefaultResultOrder("ipv4first");

const APP = process.env.APP_URL ?? "http://localhost:3000";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (s: string) => console.log(`[sponsor] ${s}`);

function loadKeypair(path: string): Keypair {
  const p = path.replace(/^~/, process.env.USERPROFILE ?? process.env.HOME ?? "");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}

async function main() {
  const demo = loadKeypair(process.env.DEMO_KEYPAIR ?? "wallets/demo.json");
  const { connection, program } = createClient(demo as any);

  const info = await (await fetch(`${APP}/api/sponsor`, { cache: "no-store" })).json();
  if (!info.publicKey) throw new Error("sponsor route returned no public key");
  const sponsorKey = new PublicKey(info.publicKey);
  log(`sponsor ${sponsorKey.toBase58().slice(0, 8)}…`);

  // Wait for an open round with time to land the buy.
  let windowId = windowIdNow();
  for (let i = 0; i < 40; i++) {
    const left = Number(windowId) * WINDOW_SECS + WINDOW_SECS - Math.floor(Date.now() / 1000);
    const market = await getMarket(program, marketPda(windowId));
    if (market?.status === "open" && left > 90) break;
    if (left <= 90) {
      const wait = Math.max(0, (Number(windowId) + 1) * WINDOW_SECS + 6 - Math.floor(Date.now() / 1000));
      log(`waiting ${wait}s for the next window`);
      await sleep(wait * 1000);
      windowId = windowIdNow();
      continue;
    }
    await sleep(5000);
  }

  const marketInfo = await getMarket(program, marketPda(windowId));
  if (!marketInfo || marketInfo.status !== "open") {
    throw new Error(`round ${windowId} is not open after waiting — is the keeper running?`);
  }

  const market = marketPda(windowId);
  const before = await getPosition(program, market, demo.publicKey);
  const tx = await buildBuyTx(program, demo as any, market, "up", 1_000_000n);

  // Same shape submitTx sends to the route: sponsor is fee payer, unsigned.
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  tx.feePayer = sponsorKey;
  tx.recentBlockhash = blockhash;
  tx.signatures = [];
  const res = await fetch(`${APP}/api/sponsor`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      transaction: tx
        .serialize({ requireAllSignatures: false, verifySignatures: false })
        .toString("base64"),
    }),
  });
  if (!res.ok) throw new Error(`/api/sponsor ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as { transaction?: string; error?: string };
  if (!body.transaction) throw new Error(body.error ?? "no co-signed transaction");

  const signed = Transaction.from(Buffer.from(body.transaction, "base64"));
  signed.partialSign(demo);
  const sig = await connection.sendRawTransaction(signed.serialize());
  log(`buy sent ${sig.slice(0, 16)}…`);
  await confirmSignature(connection, sig);

  const after = await getPosition(program, market, demo.publicKey);
  const gained = (after?.upShares ?? 0n) - (before?.upShares ?? 0n);
  if (gained <= 0n) throw new Error("buy confirmed but up shares did not increase");

  log(`PASS — sponsored buy added ${gained} up shares`);
  log(`explorer: https://explorer.solana.com/tx/${sig}?cluster=devnet`);
}

main().catch((e) => {
  console.error(`[sponsor] FAIL — ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
