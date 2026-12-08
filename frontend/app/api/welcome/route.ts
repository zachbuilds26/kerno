// First-connect welcome gift: 100 real devnet USDC, minted straight into the
// wallet's USDC ATA. The admin key and mint authority never leave the server.
// A small on-disk ledger makes the gift strictly one-time per wallet.
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GIFT = 100_000_000n; // 100 USDC, 6 decimals

const MINT = new PublicKey(
  process.env.NEXT_PUBLIC_USDC_MINT ??
    "BDVBJrse1k68UVCkshdMqtbcmXYiAhkvnF4BRm7LTLs2",
);

const LEDGER = path.join(process.cwd(), "..", "data", "welcome.json");
const hits = new Map<string, { at: number; count: number }>();
// Two connects for the same wallet can overlap (double click, two tabs): the
// ledger is only written after the mint confirms, so without this lock both
// requests would see "no ATA yet" and mint twice.
const inFlight = new Set<string>();

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });

function admin() {
  const raw = process.env.ADMIN_SECRET_KEY;
  if (raw) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
  }
  const configured = process.env.ADMIN_KEYPAIR ?? "~/.config/solana/id.json";
  const file = configured.startsWith("~")
    ? path.join(process.env.HOME ?? process.env.USERPROFILE ?? "", configured.slice(2))
    : path.resolve(process.cwd(), "..", configured);
  return Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8")) as number[]),
  );
}

function readLedger(): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(LEDGER, "utf8")) as Record<string, string>;
  } catch {
    return {};
  }
}

async function confirm(connection: Connection, signature: string) {
  for (let i = 0; i < 40; i++) {
    const statuses = await connection.getSignatureStatuses([signature]);
    const status = statuses.value[0];
    if (status?.err) throw new Error("transfer failed on chain");
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") {
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("transfer was not confirmed");
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "unknown";
  const now = Date.now();
  const hit = hits.get(ip);
  if (hit && now - hit.at < 60_000 && hit.count >= 8) {
    return json({ error: "too many requests" }, 429);
  }
  hits.set(ip, { at: now, count: hit && now - hit.at < 60_000 ? hit.count + 1 : 1 });
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (now - v.at > 60_000) hits.delete(k);
  }

  let locked: string | null = null;
  try {
    const body = (await req.json()) as { wallet?: string };
    if (!body.wallet) return json({ error: "missing wallet" }, 400);
    const recipient = new PublicKey(body.wallet);
    const walletKey = recipient.toBase58();

    const ledger = readLedger();
    if (ledger[walletKey]) {
      return json({ firstTime: false });
    }
    if (inFlight.has(walletKey)) {
      return json({ error: "welcome gift already in progress" }, 409);
    }
    inFlight.add(walletKey);
    locked = walletKey;

    const key = admin();
    const connection = new Connection(
      process.env.RPC_URL ?? "https://api.devnet.solana.com",
      "confirmed",
    );
    const destination = getAssociatedTokenAddressSync(MINT, recipient);
    // The on-disk ledger does not survive serverless deploys, so it is only a
    // cache. The real one-time receipt is the wallet's USDC token account:
    // this endpoint is the only place that mints this devnet mint, so an
    // existing ATA means the gift was already delivered.
    if (await connection.getAccountInfo(destination)) {
      return json({ firstTime: false });
    }
    // Some wallets still warn about "network fees" when the fee payer is a
    // service key, so a brand-new wallet also receives a little devnet SOL.
    // 0.02 SOL normally, 0.005 when the admin balance is low, so one admin
    // balance still covers hundreds of new wallets.
    const adminSol = await connection.getBalance(key.publicKey);
    const solGift = adminSol > LAMPORTS_PER_SOL ? 20_000_000 : 5_000_000;
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: key.publicKey,
        toPubkey: recipient,
        lamports: solGift,
      }),
      createAssociatedTokenAccountIdempotentInstruction(
        key.publicKey,
        destination,
        recipient,
        MINT,
      ),
      createMintToInstruction(MINT, destination, key.publicKey, GIFT, [], TOKEN_PROGRAM_ID),
    );
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
    tx.feePayer = key.publicKey;
    tx.recentBlockhash = blockhash;
    tx.lastValidBlockHeight = lastValidBlockHeight;

    const signature = await connection.sendTransaction(tx, [key], { skipPreflight: false });
    await confirm(connection, signature);

    // Best-effort cache only: a read-only serverless filesystem must not turn a
    // successful mint into an error response.
    try {
      ledger[walletKey] = signature;
      fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
      fs.writeFileSync(LEDGER, JSON.stringify(ledger, null, 2));
    } catch {
      /* the on-chain ATA check already guarantees one gift per wallet */
    }
    return json({
      firstTime: true,
      signature,
      from: key.publicKey.toBase58(),
    });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "welcome gift unavailable" }, 500);
  } finally {
    if (locked) inFlight.delete(locked);
  }
}
