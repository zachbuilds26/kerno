// Kerno client library — account fetches, PDAs, tx builders.
// Mirrors scripts/e2e.ts (same PDAs, seeds, accountsStrict shapes).
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import * as anchor from "@coral-xyz/anchor";
import idl from "../idl/kerno.json";
import { marginalPrices, type Side } from "./fpmm";

export const RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";
export const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_PROGRAM_ID ??
    "9hYXc9eyzHTMNcMoCX5ejaunJG4qhSRatpQjCyCEpb3m",
);
export const USDC_MINT = new PublicKey(
  process.env.NEXT_PUBLIC_USDC_MINT ??
    "BDVBJrse1k68UVCkshdMqtbcmXYiAhkvnF4BRm7LTLs2",
);

export const WINDOW_SECS = 900;

const CONFIG_SEED = Buffer.from("config");
const POLICY_SEED = Buffer.from("policy");
const MARKET_SEED = Buffer.from("market");
const POOL_SEED = Buffer.from("pool");
const POOL_VAULT_SEED = Buffer.from("pool_vault");
const POSITION_SEED = Buffer.from("position");
const BONUS_SEED = Buffer.from("bonus");

// ── time helpers ────────────────────────────────────────────────────────
export function windowIdNow(): bigint {
  return BigInt(Math.floor(Date.now() / 1000 / WINDOW_SECS));
}
export function windowIdLe(id: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(id);
  return b;
}
export function windowStartOf(id: bigint): number {
  return Number(id) * WINDOW_SECS;
}
export function countdownToWindowEnd(windowEnd: number): number {
  return Math.max(0, windowEnd - Math.floor(Date.now() / 1000));
}

// ── PDAs (same seeds as the e2e) ───────────────────────────────────────
export function configPda(): PublicKey {
  return PublicKey.findProgramAddressSync([CONFIG_SEED], PROGRAM_ID)[0];
}
export function policyPda(): PublicKey {
  return PublicKey.findProgramAddressSync(
    [POLICY_SEED, configPda().toBuffer()],
    PROGRAM_ID,
  )[0];
}
export function marketPda(windowId: bigint): PublicKey {
  return PublicKey.findProgramAddressSync(
    [MARKET_SEED, windowIdLe(windowId)],
    PROGRAM_ID,
  )[0];
}
export function poolPda(market: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [POOL_SEED, market.toBuffer()],
    PROGRAM_ID,
  )[0];
}
export function poolVaultPda(market: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [POOL_VAULT_SEED, market.toBuffer()],
    PROGRAM_ID,
  )[0];
}
export function positionPda(market: PublicKey, user: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [POSITION_SEED, market.toBuffer(), user.toBuffer()],
    PROGRAM_ID,
  )[0];
}
export function lpPositionPda(pool: PublicKey, user: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("lp"), pool.toBuffer(), user.toBuffer()],
    PROGRAM_ID,
  )[0];
}
export function bonusCreditPda(user: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [BONUS_SEED, user.toBuffer()],
    PROGRAM_ID,
  )[0];
}
export function treasuryPda(): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("treasury"), configPda().toBuffer()],
    PROGRAM_ID,
  )[0];
}
export function sponsorVaultPda(): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("sponsor"), configPda().toBuffer()],
    PROGRAM_ID,
  )[0];
}
export function bonusVaultPda(): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("bonus_vault"), configPda().toBuffer()],
    PROGRAM_ID,
  )[0];
}

// ── client ─────────────────────────────────────────────────────────────
// Fetch-only provider: the wallet slot is unused for reads. We pass a bare
// `{ publicKey }` — `@coral-xyz/anchor` no longer exports a browser-safe
// Wallet class, and write paths sign explicitly with the user's Keypair.
export type WalletLike = {
  publicKey: PublicKey;
  signTransaction?: <T>(tx: T) => Promise<T>;
  signAllTransactions?: <T>(txs: T[]) => Promise<T[]>;
};

function fetchOnlyWallet(): WalletLike {
  return { publicKey: Keypair.generate().publicKey };
}

export function createClient(wallet?: WalletLike): {
  connection: Connection;
  program: KernoProgram;
} {
  // In the browser all RPC goes through the same-origin /api/rpc proxy
  // (the upstream endpoint does not answer browser CORS preflights). During
  // prerender there is no browser, so use the absolute upstream URL from the
  // environment.
  const endpoint = RPC_URL.startsWith("/")
    ? typeof window !== "undefined"
      ? `${window.location.origin}${RPC_URL}`
      : process.env.RPC_URL ?? "https://api.devnet.solana.com"
    : RPC_URL;
  const connection = new Connection(endpoint, "confirmed");
  const provider = new anchor.AnchorProvider(
    connection,
    (wallet ?? fetchOnlyWallet()) as any,
    { commitment: "confirmed" },
  );
  // Anchor 0.32 takes the program id from the IDL, not the constructor. Point
  // it at the configured id so `program.programId` matches the PDAs derived
  // from PROGRAM_ID when NEXT_PUBLIC_PROGRAM_ID is overridden.
  const idlWithAddress: anchor.Idl = {
    ...(idl as anchor.Idl),
    address: PROGRAM_ID.toBase58(),
  };
  return {
    connection,
    program: new anchor.Program(idlWithAddress, provider) as unknown as KernoProgram,
  };
}

// The generated IDL JSON widens union discriminants, so `typeof idl` can't
// satisfy anchor's `Idl` constraint. This is the slice of the program client
// Kerno actually touches — accounts + methods.
export type KernoProgram = {
  programId: PublicKey;
  account: Record<string, { fetch(addr: PublicKey): Promise<unknown> }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  methods: any;
};

// ── adapters — anchor-js hands back BigInt | BN | number ──────────────
function B(v: unknown): bigint {
  if (typeof v === "bigint") return v;
  if (typeof v === "number") return BigInt(v);
  const n = (v as { toString(): string } | undefined)?.toString?.() ?? "0";
  try {
    const [i] = n.split(".");
    return BigInt(i || "0");
  } catch {
    return 0n;
  }
}

// ── accounts ────────────────────────────────────────────────────────────
export interface ConfigInfo {
  authority: PublicKey;
  feeBps: number;
  lpBps: number;
  treasuryBps: number;
  gasSponsor: boolean;
  bonusAmount: bigint;
  windowsOpened: bigint;
}
export async function getConfig(
  program: KernoProgram,
): Promise<ConfigInfo | null> {
  try {
    const c: any = await program.account.config.fetch(configPda());
    return {
      authority: c.authority,
      feeBps: c.feeBps,
      lpBps: c.lpBps,
      treasuryBps: c.treasuryBps,
      gasSponsor: !!c.gasSponsor,
      bonusAmount: B(c.bonusAmount),
      windowsOpened: B(c.windowsOpened),
    };
  } catch {
    return null;
  }
}

export interface PolicyInfo {
  tradeCutoffSecs: number;
  feeRampBps: number;
  feeRampWindowSecs: number;
}
export async function getPolicy(
  program: KernoProgram,
): Promise<PolicyInfo | null> {
  try {
    const p: any = await program.account.policy.fetch(policyPda());
    return {
      tradeCutoffSecs: p.tradeCutoffSecs,
      feeRampBps: p.feeRampBps,
      feeRampWindowSecs: p.feeRampWindowSecs,
    };
  } catch {
    return null;
  }
}

export interface MarketInfo {
  market: PublicKey;
  windowId: bigint;
  windowStart: number;
  windowEnd: number;
  status: string; // "open" | "settled"
  outcome: string; // "pending" | "up" | "down" | "push"
  upShares: bigint;
  downShares: bigint;
  upCost: bigint;
  downCost: bigint;
  openPrice: bigint;
  closePrice: bigint;
  openExp: number;
  closeExp: number;
  isOpen: boolean;
}
// Reads are cached briefly and fall back to the last good value when the
// public devnet RPC rate-limits us. Without this the UI flashes "no market"
// on every 429 even though the on-chain accounts are still there.
const readCache = new Map<string, { at: number; value: unknown }>();
async function cachedRead<T>(
  key: string,
  ttlMs: number,
  read: () => Promise<T>,
): Promise<T> {
  const hit = readCache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  try {
    const value = await read();
    // Do not memoize "not found": the keeper may create the market or pool a
    // moment later, and a cached null would keep the UI on "opening" for the
    // whole TTL even though the page polls faster than that. Drop any older
    // value too, so a closed account cannot reappear from the cache.
    if (value != null) readCache.set(key, { at: Date.now(), value });
    else readCache.delete(key);
    return value;
  } catch {
    if (hit) return hit.value as T;
    throw new Error("devnet RPC unavailable");
  }
}

function mapMarket(market: PublicKey, m: any): MarketInfo {
  const status =
    typeof m.status === "object"
      ? Object.keys(m.status)[0].toLowerCase()
      : "";
  const outcome =
    typeof m.outcome === "object"
      ? Object.keys(m.outcome)[0].toLowerCase()
      : "";
  return {
    market,
    windowId: B(m.windowId),
    windowStart: Number(B(m.windowStart)),
    windowEnd: Number(B(m.windowEnd)),
    status,
    outcome,
    upShares: B(m.upShares),
    downShares: B(m.downShares),
    upCost: B(m.upCost),
    downCost: B(m.downCost),
    openPrice: B(m.openPrice),
    closePrice: B(m.closePrice),
    openExp: Number(B(m.openExp)),
    closeExp: Number(B(m.closeExp)),
    isOpen: status === "open",
  };
}

async function fetchMarket(
  program: KernoProgram,
  market: PublicKey,
): Promise<MarketInfo | null> {
  try {
    const m: any = await program.account.market.fetch(market);
    return mapMarket(market, m);
  } catch {
    return null;
  }
}

/** Every market account in one getProgramAccounts read, newest first. */
export async function listMarkets(program: KernoProgram): Promise<MarketInfo[]> {
  try {
    const all: any[] = await (program.account.market as any).all();
    return all
      .map((a) => mapMarket(a.publicKey, a.account))
      .sort((a, b) =>
        a.windowId === b.windowId ? 0 : a.windowId > b.windowId ? -1 : 1,
      );
  } catch {
    return [];
  }
}

export async function getMarket(
  program: KernoProgram,
  market: PublicKey,
): Promise<MarketInfo | null> {
  return cachedRead(`market:${market.toBase58()}`, 8000, () =>
    fetchMarket(program, market),
  );
}

export interface PoolInfo {
  market: PublicKey;
  reserve: bigint;
  lpShares: bigint;
  lpFeesAccrued: bigint;
  pendingTreasuryFees: bigint;
  paidOut: bigint;
  marginal: { up: number; down: number };
}
async function fetchPoolInfo(
  program: KernoProgram,
  market: PublicKey,
): Promise<PoolInfo | null> {
  try {
    const m = await getMarket(program, market);
    if (!m) return null;
    const p: any = await program.account.pool.fetch(poolPda(market));
    const reserve = B(p.reserve);
    return {
      market,
      reserve,
      lpShares: B(p.lpShares),
      lpFeesAccrued: B(p.lpFeesAccrued),
      pendingTreasuryFees: B(p.pendingTreasuryFees),
      paidOut: B(p.paidOut),
      marginal: marginalPrices(reserve, m.upShares, m.downShares),
    };
  } catch {
    return null;
  }
}

export async function getPoolInfo(
  program: KernoProgram,
  market: PublicKey,
): Promise<PoolInfo | null> {
  return cachedRead(`pool:${market.toBase58()}`, 8000, () =>
    fetchPoolInfo(program, market),
  );
}

export interface PositionInfo {
  market: PublicKey;
  user: PublicKey;
  upShares: bigint;
  downShares: bigint;
  upCost: bigint;
  downCost: bigint;
  bonusCost: bigint;
  claimed: boolean;
}
export async function getPosition(
  program: KernoProgram,
  market: PublicKey,
  user: PublicKey,
): Promise<PositionInfo | null> {
  try {
    const pos: any = await program.account.position.fetch(
      positionPda(market, user),
    );
    return {
      market,
      user,
      upShares: B(pos.upShares),
      downShares: B(pos.downShares),
      upCost: B(pos.upCost),
      downCost: B(pos.downCost),
      bonusCost: B(pos.bonusCost),
      claimed: !!pos.claimed,
    };
  } catch {
    return null;
  }
}

// ── position enumeration (getProgramAccounts via anchor .all) ──────────
// Account layout: 8-byte discriminator · market (32) · user (32) · …
// so memcmp offsets are 8 (market) and 40 (user).
export function positionMarketFilter(market: PublicKey) {
  return { memcmp: { offset: 8, bytes: market.toBase58() } };
}
export function positionUserFilter(user: PublicKey) {
  return { memcmp: { offset: 40, bytes: user.toBase58() } };
}

function mapPosition(raw: any): PositionInfo {
  return {
    market: raw.market,
    user: raw.user,
    upShares: B(raw.upShares),
    downShares: B(raw.downShares),
    upCost: B(raw.upCost),
    downCost: B(raw.downCost),
    bonusCost: B(raw.bonusCost),
    claimed: !!raw.claimed,
  };
}

async function withRetries<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 250 * (i + 1)));
      }
    }
  }
  throw last;
}

/**
 * Every Position account, optionally filtered. Uses `getProgramAccounts`;
 * devnet RPCs rate-limit it, so retry briefly before giving the caller `[]`.
 */
export async function listPositions(
  program: KernoProgram,
  filters: ReturnType<typeof positionMarketFilter>[] = [],
): Promise<PositionInfo[]> {
  try {
    const all = await withRetries(() =>
      (program.account as any).position.all(filters),
    );
    return ((all ?? []) as any[]).map((row) => mapPosition(row.account));
  } catch {
    return [];
  }
}

export async function listPositionsForMarket(
  program: KernoProgram,
  market: PublicKey,
): Promise<PositionInfo[]> {
  return listPositions(program, [positionMarketFilter(market)]);
}

export async function listUserPositions(
  program: KernoProgram,
  user: PublicKey,
): Promise<PositionInfo[]> {
  return listPositions(program, [positionUserFilter(user)]);
}

/** Fetch several markets at once; the key is `market.toBase58()`. */
export async function getMarkets(
  program: KernoProgram,
  markets: PublicKey[],
): Promise<Map<string, MarketInfo>> {
  const unique = Array.from(new Set(markets.map((m) => m.toBase58())));
  const out = new Map<string, MarketInfo>();
  await Promise.all(
    unique.map(async (key) => {
      const info = await getMarket(program, new PublicKey(key));
      if (info) out.set(key, info);
    }),
  );
  return out;
}

// ── formatting helpers ─────────────────────────────────────────────────
/** Pyth price × 10^expo → a USD number (0 when unset). */
export function btcPrice(price: bigint, expo: number): number {
  if (price === 0n) return 0;
  return Number(price) * Math.pow(10, expo);
}

export function formatBtc(price: bigint, expo: number): string {
  const n = btcPrice(price, expo);
  if (!n) return "—";
  return `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

export function shortAddress(addr: string, head = 4, tail = 4): string {
  if (addr.length <= head + tail + 1) return addr;
  return `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

export function getUsdcAtaAddress(user: PublicKey): PublicKey {
  return getAssociatedTokenAddressSync(USDC_MINT, user);
}

export async function getUsdcAtaBalance(
  connection: Connection,
  user: PublicKey,
): Promise<number> {
  const ata = getUsdcAtaAddress(user);
  // A wallet with no USDC ATA has a zero balance, not an error. Check the
  // account first so a real RPC failure still rejects instead of reading as $0.
  if (!(await connection.getAccountInfo(ata))) return 0;
  const bal = await connection.getTokenAccountBalance(ata);
  return Number(bal.value.amount) / 1e6;
}

/** Create the user's USDC ATA if missing (fee payer may be someone else). */
export async function ensureUsdcAta(
  connection: Connection,
  user: Keypair,
  sponsor: Keypair,
): Promise<PublicKey> {
  const ata = getUsdcAtaAddress(user.publicKey);
  if (await connection.getAccountInfo(ata)) return ata;
  const ix = createAssociatedTokenAccountIdempotentInstruction(
    sponsor.publicKey,
    ata,
    user.publicKey,
    USDC_MINT,
  );
  const tx = new Transaction().add(ix);
  await sendAndConfirmKeypair(connection, tx, sponsor.publicKey, [sponsor]);
  return ata;
}

/** What a user can claim after settle — mirrors the program's payout rules. */
export interface ClaimInfo {
  amount: bigint;
  kind: "up" | "down" | "push";
  note: string;
}
export function computeClaimable(
  market: MarketInfo,
  position: PositionInfo,
): ClaimInfo | null {
  if (!market || market.status !== "settled" || position.claimed) return null;
  if (market.outcome === "push") {
    return {
      amount: position.upCost + position.downCost,
      kind: "push",
      note: "full refund",
    };
  }
  if (market.outcome === "up") {
    return position.upShares > 0n
      ? { amount: position.upShares, kind: "up", note: "$1.00 per share" }
      : null;
  }
  if (market.outcome === "down") {
    return position.downShares > 0n
      ? { amount: position.downShares, kind: "down", note: "$1.00 per share" }
      : null;
  }
  return null;
}

// ── transaction submission ─────────────────────────────────────────────
//
// Scripts pass real Keypairs; the browser passes an injected wallet, which has
// `signTransaction` but no `sign`. A single helper can't cover both, so
// `submitTx` handles the two paths separately — and, in the browser, asks our
// server to co-sign as fee payer so the user never needs SOL.
type SponsorResponse = {
  publicKey?: string;
  transaction?: string;
  error?: string;
};

function isKeypair(value: WalletLike | Keypair): value is Keypair {
  return (value as Keypair).secretKey instanceof Uint8Array;
}

/** Anchor's `.transaction()` sets its own fee payer/blockhash; reset both. */
async function prepareTx(
  tx: Transaction,
  connection: Connection,
  feePayer: PublicKey,
): Promise<{ blockhash: string; lastValidBlockHeight: number }> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.feePayer = feePayer;
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;
  tx.signatures = [];
  return { blockhash, lastValidBlockHeight };
}

async function submitTx(
  tx: Transaction,
  connection: Connection,
  user: WalletLike | Keypair,
  sponsor: Keypair | null,
  onSent?: () => void,
): Promise<string> {
  // Node scripts (and tests) keep the original Keypair path.
  if (isKeypair(user)) {
    const feePayer = sponsor?.publicKey ?? user.publicKey;
    const signers = sponsor ? [sponsor, user] : [user];
    return sendAndConfirmKeypair(connection, tx, feePayer, signers, onSent);
  }
  if (!user.signTransaction) {
    throw new Error("Connected wallet cannot sign transactions");
  }

  // Browser: the server owns the sponsor key and only co-signs our program's
  // instructions. The wallet remains the sole authority over its own funds.
  const feePayer = sponsor?.publicKey ?? null;
  // A brand-new wallet has no USDC ATA. Create it in the same transaction,
  // paid for by the sponsor, so the user still pays $0 SOL. This must happen
  // after the fee payer is known.
  const ensureAta = async (payer: PublicKey) => {
    const userAta = getUsdcAtaAddress(user.publicKey);
    if (!(await connection.getAccountInfo(userAta))) {
      tx.add(
        createAssociatedTokenAccountIdempotentInstruction(
          payer,
          userAta,
          user.publicKey,
          USDC_MINT,
        ),
      );
    }
  };
  if (feePayer) {
    await prepareTx(tx, connection, feePayer);
    await ensureAta(feePayer);
    tx.partialSign(sponsor as Keypair);
  } else {
    const infoRes = await fetch("/api/sponsor", { cache: "no-store" });
    if (!infoRes.ok) throw new Error("Gas sponsorship is temporarily unavailable");
    const info = (await infoRes.json()) as SponsorResponse;
    if (!info.publicKey) throw new Error("Gas sponsorship is temporarily unavailable");
    const sponsorKey = new PublicKey(info.publicKey);
    await prepareTx(tx, connection, sponsorKey);
    await ensureAta(sponsorKey);

    // Send the whole unsigned transaction; the server validates its
    // instructions, co-signs, and returns it for the wallet to sign.
    const signRes = await fetch("/api/sponsor", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        transaction: tx
          .serialize({ requireAllSignatures: false, verifySignatures: false })
          .toString("base64"),
      }),
    });
    if (!signRes.ok) throw new Error("Gas sponsorship is temporarily unavailable");
    const signedTx = (await signRes.json()) as SponsorResponse;
    if (!signedTx.transaction) {
      throw new Error(signedTx.error ?? "Gas sponsorship is temporarily unavailable");
    }
    return sendWalletTransaction(
      Transaction.from(Buffer.from(signedTx.transaction, "base64")),
      connection,
      user,
      onSent,
    );
  }

  return sendWalletTransaction(tx, connection, user, onSent);
}

async function sendWalletTransaction(
  tx: Transaction,
  connection: Connection,
  user: WalletLike | Keypair,
  onSent?: () => void,
): Promise<string> {
  if (isKeypair(user)) {
    tx.partialSign(user);
  } else {
    if (!user.signTransaction) throw new Error("Connected wallet cannot sign transactions");
    const signed = (await user.signTransaction(tx)) as Transaction;
    tx.signatures = signed.signatures;
  }
  const signature = await connection.sendRawTransaction(tx.serialize());
  // The wallet has signed and the transaction is on its way. Let the UI show
  // success now instead of waiting for devnet confirmation polling.
  onSent?.();
  await confirmSignature(connection, signature);
  return signature;
}

/**
 * Poll for confirmation over HTTP. `confirmTransaction` needs a WebSocket,
 * which is unavailable through our same-origin /api/rpc proxy, and devnet's
 * `lastValidBlockHeight` can lag far behind its slot.
 */
export async function confirmSignature(
  connection: Connection,
  signature: string,
): Promise<void> {
  // 60 × 500ms = 30s. Devnet normally confirms in 1–2s; the extra headroom
  // covers a slow leader or a brief RPC hiccup. Read errors are transient and
  // must not abort the poll.
  for (let i = 0; i < 60; i++) {
    try {
      // `searchTransactionHistory: true` is not supported by every devnet
      // provider (some return no history), so poll the recent-status cache
      // only. A confirmed tx stays there long enough for this window.
      const statuses = await connection.getSignatureStatuses([signature], {
        searchTransactionHistory: false,
      });
      const status = statuses.value[0];
      if (status?.err) throw new Error(`Transaction failed: ${JSON.stringify(status.err)}`);
      if (
        status?.confirmationStatus === "confirmed" ||
        status?.confirmationStatus === "finalized"
      ) {
        return;
      }
    } catch (e) {
      // A program error is final; anything else is worth another poll.
      if (e instanceof Error && e.message.startsWith("Transaction failed")) throw e;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Transaction was not confirmed — check the explorer for its status");
}

/** Sign/send/confirm a Keypair transaction over HTTP only. */
async function sendAndConfirmKeypair(
  connection: Connection,
  tx: Transaction,
  feePayer: PublicKey,
  signers: Keypair[],
  onSent?: () => void,
): Promise<string> {
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  tx.feePayer = feePayer;
  tx.recentBlockhash = blockhash;
  tx.sign(...signers);
  const signature = await connection.sendRawTransaction(tx.serialize());
  onSent?.();
  await confirmSignature(connection, signature);
  return signature;
}

// ── tx builders ─────────────────────────────────────────────────────────
export async function buildBuyTx(
  program: KernoProgram,
  user: WalletLike,
  market: PublicKey,
  side: Side,
  amountUsdc: bigint,
): Promise<Transaction> {
  return program.methods
    .buy(side === "up" ? 0 : 1, new anchor.BN(amountUsdc.toString()))
    .accountsStrict({
      user: user.publicKey,
      config: configPda(),
      policy: policyPda(),
      market,
      pool: poolPda(market),
      poolVault: poolVaultPda(market),
      userUsdc: getUsdcAtaAddress(user.publicKey),
      position: positionPda(market, user.publicKey),
      usdcMint: USDC_MINT,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .transaction();
}

export async function buildClaimTx(
  program: KernoProgram,
  market: PublicKey,
  user: WalletLike,
): Promise<Transaction> {
  return program.methods
    .claim()
    .accountsStrict({
      user: user.publicKey,
      config: configPda(),
      market,
      pool: poolPda(market),
      poolVault: poolVaultPda(market),
      bonusVault: bonusVaultPda(),
      position: positionPda(market, user.publicKey),
      userUsdc: getUsdcAtaAddress(user.publicKey),
      usdcMint: USDC_MINT,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .transaction();
}

export async function buildRemoveLiquidityTx(
  program: KernoProgram,
  user: WalletLike,
  market: PublicKey,
  withdraw: bigint,
): Promise<Transaction> {
  return program.methods
    .removeLiquidity(new anchor.BN(withdraw.toString()))
    .accountsStrict({
      lp: user.publicKey,
      config: configPda(),
      market,
      pool: poolPda(market),
      poolVault: poolVaultPda(market),
      lpUsdc: getUsdcAtaAddress(user.publicKey),
      lpPosition: lpPositionPda(poolPda(market), user.publicKey),
      usdcMint: USDC_MINT,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .transaction();
}

export async function buy(
  program: KernoProgram,
  connection: Connection,
  user: WalletLike,
  market: PublicKey,
  side: Side,
  amountUsdc: bigint,
  sponsor: Keypair | null,
  onSent?: () => void,
): Promise<string> {
  const tx = await buildBuyTx(program, user, market, side, amountUsdc);
  if (sponsor) tx.feePayer = sponsor.publicKey;
  return submitTx(tx, connection, user, sponsor, onSent);
}

export async function claim(
  program: KernoProgram,
  connection: Connection,
  user: WalletLike,
  market: PublicKey,
  sponsor: Keypair | null,
  onSent?: () => void,
): Promise<string> {
  const tx = await buildClaimTx(program, market, user);
  if (sponsor) tx.feePayer = sponsor.publicKey;
  return submitTx(tx, connection, user, sponsor, onSent);
}

/** One-time $100 bet-only credit. The sponsor signs as fee payer (and pays
 *  the tiny account rent), so the new wallet still needs exactly $0 SOL. */
export async function claimBonus(
  program: KernoProgram,
  connection: Connection,
  user: WalletLike,
  sponsor: Keypair | null,
): Promise<string> {
  const tx = await program.methods
    .claimBonus()
    .accountsStrict({
      user: user.publicKey,
      config: configPda(),
      bonusCredit: bonusCreditPda(user.publicKey),
      systemProgram: SystemProgram.programId,
    })
    .transaction();
  if (sponsor) tx.feePayer = sponsor.publicKey;
  return submitTx(tx, connection, user, sponsor);
}

export async function addLiquidity(
  program: KernoProgram,
  connection: Connection,
  user: WalletLike,
  market: PublicKey,
  amountUsdc: bigint,
  sponsor: Keypair | null,
): Promise<string> {
  const tx = await program.methods
    .addLiquidity(new anchor.BN(amountUsdc.toString()))
    .accountsStrict({
      lp: user.publicKey,
      config: configPda(),
      market,
      pool: poolPda(market),
      poolVault: poolVaultPda(market),
      lpUsdc: getUsdcAtaAddress(user.publicKey),
      lpPosition: lpPositionPda(poolPda(market), user.publicKey),
      usdcMint: USDC_MINT,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .transaction();
  if (sponsor) tx.feePayer = sponsor.publicKey;
  return submitTx(tx, connection, user, sponsor);
}

export async function removeLiquidity(
  program: KernoProgram,
  connection: Connection,
  user: WalletLike,
  market: PublicKey,
  withdraw: bigint,
  sponsor: Keypair | null,
): Promise<string> {
  const tx = await buildRemoveLiquidityTx(program, user, market, withdraw);
  if (sponsor) tx.feePayer = sponsor.publicKey;
  return submitTx(tx, connection, user, sponsor);
}
