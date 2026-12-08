// Gas sponsorship co-signer. The sponsor key never leaves the server.
//
// Deliberately narrow: it only co-signs transactions whose fee payer is the
// sponsor and whose instructions belong to our program (plus USDC ATA
// creation). It cannot be used as a generic signing oracle.
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_PROGRAM_ID ??
    "9hYXc9eyzHTMNcMoCX5ejaunJG4qhSRatpQjCyCEpb3m",
);
const ASSOCIATED_TOKEN_PROGRAM = new PublicKey(
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
);
const USDC_MINT = new PublicKey(
  process.env.NEXT_PUBLIC_USDC_MINT ??
    "BDVBJrse1k68UVCkshdMqtbcmXYiAhkvnF4BRm7LTLs2",
);
const MAX_TX_BYTES = 4096;
const RATE_LIMIT = 12; // sponsorships per minute per IP
const windowMs = 60_000;
const hits = new Map<string, { at: number; count: number }>();

let cached: Keypair | null = null;

function sponsor(): Keypair | null {
  // Retry while unavailable: the keypair file may be provisioned after the
  // server starts, and a failed read should not disable sponsorship forever.
  if (cached) return cached;
  try {
    if (process.env.SPONSOR_SECRET_KEY) {
      const bytes = JSON.parse(process.env.SPONSOR_SECRET_KEY) as number[];
      cached = Keypair.fromSecretKey(Uint8Array.from(bytes));
    } else {
      const file =
        process.env.SPONSOR_KEYPAIR_PATH ??
        path.join(process.cwd(), "..", "wallets", "sponsor.json");
      cached = Keypair.fromSecretKey(
        Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8")) as number[]),
      );
    }
  } catch {
    cached = null;
  }
  return cached;
}

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });

function allowed(tx: Transaction, key: Keypair): boolean {
  if (!tx.feePayer?.equals(key.publicKey)) return false;
  if (!tx.instructions.length || tx.instructions.length > 4) return false;
  // Signers of the Kerno instruction(s): the wallet that owns the trade.
  const kernoKeys = tx.instructions
    .filter((ix) => ix.programId.equals(PROGRAM_ID))
    .flatMap((ix) => ix.keys);
  // The sponsor may only be the fee payer. If it were also the user/lp
  // authority inside the instruction, co-signing would hand out its own
  // authority without the owner ever approving the transaction.
  if (kernoKeys.some((k) => k.isSigner && k.pubkey.equals(key.publicKey))) {
    return false;
  }
  let ataCreates = 0;
  for (const ix of tx.instructions) {
    if (ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM)) {
      // Only the idempotent "create this wallet's USDC ATA" instruction.
      // SPL ATA instruction 1 = CreateIdempotent (empty data is also accepted
      // for forward compatibility).
      ataCreates += 1;
      if (ataCreates > 1) return false;
      const isCreate =
        ix.data.length === 0 || (ix.data.length === 1 && ix.data[0] === 1);
      if (!isCreate) return false;
      // Account order: payer, ata, owner, mint, system program, token program.
      const payer = ix.keys[0]?.pubkey;
      const owner = ix.keys[2]?.pubkey;
      const mint = ix.keys[3]?.pubkey;
      if (!payer?.equals(key.publicKey) || !owner || !mint?.equals(USDC_MINT)) {
        return false;
      }
      // The ATA must belong to a wallet that signs a Kerno instruction in
      // this same transaction, so the sponsor cannot be made to pay rent for
      // arbitrary token accounts.
      if (!kernoKeys.some((k) => k.pubkey.equals(owner) && k.isSigner)) {
        return false;
      }
    } else if (!ix.programId.equals(PROGRAM_ID)) {
      return false;
    }
  }
  return true;
}

export function GET() {
  const key = sponsor();
  if (!key) return json({ error: "sponsor unavailable" }, 503);
  return json({ publicKey: key.publicKey.toBase58() });
}

export async function POST(req: NextRequest) {
  const key = sponsor();
  if (!key) return json({ error: "sponsor unavailable" }, 503);

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "unknown";
  const now = Date.now();
  const hit = hits.get(ip);
  if (hit && now - hit.at < windowMs && hit.count >= RATE_LIMIT) {
    return json({ error: "rate limited" }, 429);
  }
  hits.set(ip, { at: now, count: hit && now - hit.at < windowMs ? hit.count + 1 : 1 });
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (now - v.at > windowMs) hits.delete(k);
  }

  try {
    const body = (await req.json()) as { transaction?: string };
    if (!body.transaction || body.transaction.length > MAX_TX_BYTES * 2) {
      return json({ error: "invalid transaction" }, 400);
    }
    const raw = Buffer.from(body.transaction, "base64");
    if (!raw.length || raw.length > MAX_TX_BYTES) {
      return json({ error: "invalid transaction" }, 400);
    }
    const tx = Transaction.from(raw);
    if (!allowed(tx, key)) return json({ error: "transaction not allowed" }, 403);
    tx.partialSign(key);
    // The wallet still has to sign. Serialize without requiring every
    // signature, otherwise adding only the sponsor's signature throws.
    return json({
      transaction: tx
        .serialize({ requireAllSignatures: false, verifySignatures: false })
        .toString("base64"),
    });
  } catch {
    return json({ error: "invalid transaction" }, 400);
  }
}
