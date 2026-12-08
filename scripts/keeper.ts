// Kerno keeper - runs the 15-minute cranks that make the devnet demo live:
//   1. `open_window` for the current window (also creates the pool +
//      pool_vault accounts).
//   2. `add_liquidity` to seed that window's pool.
//   3. `settle_window` for any open window once its end has passed.
// Both are permissionless; the keeper is "the platform" poking the buttons.
//
// Trading stops at window_end by the clock, but the market never settles
// until something cranks settle_window. Without a keeper the frontend shows
// "market not opened yet" for new windows, so run this on a host that stays on.
//
// Usage:
//   npx tsx scripts/keeper.ts            # run forever
//   npx tsx scripts/keeper.ts --once     # one pass, then exit
//
// Env:
//   RPC_URL            - OrbitFlare etc. (default public devnet)
//   KEEPER_KEYPAIR     - keypair file to crank with (default ~/.config/solana/id.json)
//   KEEPER_SECRET_KEY  - JSON array secret; wins over KEEPER_KEYPAIR (hosted)
//   KEEPER_INTERVAL    - seconds between passes (default 10)
//   KEEPER_LOOKBACK    - past windows scanned for settlement (default 3)
//   PYTH_API_KEY       - authenticated Hermes endpoint (optional)
//
// Pattern from scripts/e2e.ts: the instruction is built lazily with a
// `priceUpdate` PublicKey that the receiver replaces during
// `addPriceConsumerInstructions`.
import dns from "node:dns";
import * as anchor from "@coral-xyz/anchor";

// Node resolves AAAA first on Windows; the RPC/Hermes IPv6 path stalls here.
dns.setDefaultResultOrder("ipv4first");

import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import { PriceServiceConnection } from "@pythnetwork/price-service-client";
import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const RPC_URL = process.env.RPC_URL ?? "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey(
  "9hYXc9eyzHTMNcMoCX5ejaunJG4qhSRatpQjCyCEpb3m",
);
const USDC_MINT = new PublicKey(
  "BDVBJrse1k68UVCkshdMqtbcmXYiAhkvnF4BRm7LTLs2",
);
const FEED_ID =
  "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43";
const HERMES = new PriceServiceConnection("https://hermes.pyth.network");
const WINDOW_SECS = 900;
// How many past windows to scan for unsettled markets. The default covers a
// short outage; raise it (e.g. KEEPER_LOOKBACK=96 for 24h) with `--once` to
// recover a backlog after a longer one.
const LOOKBACK = Math.min(
  2880,
  Math.max(0, Number(process.env.KEEPER_LOOKBACK ?? 3) || 3),
);
// Each 15-minute round has its own pool, so every new window gets seeded.
// Devnet USDC is minted by the keeper (it holds mint authority).
const SEED_USDC = 2_000_000_000n; // 2,000 USDC, 6 decimals

const keeper = (process.env.KEEPER_KEYPAIR ?? "~/.config/solana/id.json") as string;
// Clamp so a typo (`KEEPER_INTERVAL=abc` → NaN) can't turn the loop into a
// busy-spin against the RPC.
const intervalSecs = Math.max(
  1,
  Number(process.env.KEEPER_INTERVAL ?? 10) || 10,
);
const once = process.argv.includes("--once");

function loadKeypair(path: string): Keypair {
  const p = path.startsWith("~") ? join(homedir(), path.slice(1)) : resolve(path);
  const secret = Uint8Array.from(JSON.parse(readFileSync(p, "utf8")));
  return Keypair.fromSecretKey(secret);
}

/** Raw 64-byte key from an injected secret (hosted deploy), JSON array. */
function loadKeypairFromEnv(): Keypair | null {
  const raw = process.env.KEEPER_SECRET_KEY;
  if (!raw) return null;
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
}

function windowIdNow(): bigint {
  return BigInt(Math.floor(Date.now() / 1000 / WINDOW_SECS));
}

function windowIdLe(id: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(id);
  return b;
}

const seed = (name: string, arg?: Uint8Array) =>
  PublicKey.findProgramAddressSync(
    arg ? [Buffer.from(name), arg] : [Buffer.from(name)],
    PROGRAM_ID,
  )[0];

function marketPda(id: bigint): PublicKey {
  return seed("market", windowIdLe(id));
}
function poolPda(market: PublicKey): PublicKey {
  return seed("pool", market.toBuffer());
}
function poolVaultPda(market: PublicKey): PublicKey {
  return seed("pool_vault", market.toBuffer());
}
function configPda(): PublicKey {
  return seed("config");
}
function policyPda(): PublicKey {
  return seed("policy", configPda().toBuffer());
}
function lpPositionPda(pool: PublicKey, user: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("lp"), pool.toBuffer(), user.toBuffer()],
    PROGRAM_ID,
  )[0];
}

function treasuryPda(): PublicKey {
  // The treasury token account is a PDA of BOTH "treasury" and config —
  // same seeds as initialize_config / the frontend client. Omitting config
  // points settle_window at a nonexistent account (AccountNotInitialized).
  return seed("treasury", configPda().toBuffer());
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Confirm over HTTP instead of WebSocket. OrbitFlare's WSS endpoint answers
 * 429 under load, and web3.js emits that error asynchronously in a way that
 * can take the whole process down. `getSignatureStatuses` is a plain RPC call,
 * so it survives the same throttling that the HTTP endpoint handles fine.
 */
async function confirmHttp(
  connection: Connection,
  signature: string,
  timeoutMs = 90_000,
): Promise<void> {
  const start = Date.now();
  let lastErr: unknown = null;
  while (Date.now() - start < timeoutMs) {
    try {
      const { value } = await connection.getSignatureStatuses([signature], {
        searchTransactionHistory: false,
      });
      const status = value[0];
      if (status?.err) {
        throw new Error(`transaction failed: ${JSON.stringify(status.err)}`);
      }
      if (
        status?.confirmationStatus === "confirmed" ||
        status?.confirmationStatus === "finalized"
      ) {
        return;
      }
    } catch (e) {
      // A program error is final; a transport error is worth retrying.
      if (e instanceof Error && e.message.startsWith("transaction failed")) throw e;
      lastErr = e;
    }
    await sleep(700);
  }
  throw new Error(
    `confirmation timeout for ${signature}${lastErr ? ` (${errMsg(lastErr)})` : ""}`,
  );
}

/** Sign, send, and confirm a legacy transaction without opening a socket. */
async function sendAndConfirmHttp(
  connection: Connection,
  tx: Transaction,
  signers: Keypair[],
): Promise<string> {
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = signers[0].publicKey;
  tx.sign(...signers);
  const signature = await connection.sendRawTransaction(tx.serialize(), {
    maxRetries: 3,
  });
  await confirmHttp(connection, signature);
  return signature;
}

const log = (step: string, detail = "") =>
  console.log(
    `[${new Date().toISOString().slice(11, 19)}] ${step}${detail ? ` — ${detail}` : ""}`,
  );

/** Abort any request that stalls, so one dead connection can't freeze a pass. */
const TIMEOUT_MS = 30_000;

async function fetchBtcVaa(): Promise<string> {
  try {
    const key = process.env.PYTH_API_KEY;
    if (key) {
      const r = await fetch(
        `https://hermes.pyth.network/v2/updates/price/latest?ids[]=0x${FEED_ID}&encoding=base64&parsed=false`,
        { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(TIMEOUT_MS) },
      );
      if (r.ok) {
        const data: any = await r.json();
        const vaa: string | undefined = data?.binary?.data?.[0];
        if (vaa) return vaa;
      }
    }
    const [vaa] = await HERMES.getLatestVaas([FEED_ID]);
    if (vaa) return vaa;
  } catch {
    /* fall through to raw fetch */
  }
  const res = await fetch(
    `https://hermes.pyth.network/v2/updates/price/latest?ids[]=${FEED_ID}&encoding=base64&parsed=false`,
    { signal: AbortSignal.timeout(TIMEOUT_MS) },
  );
  if (!res.ok) throw new Error(`hermes http ${res.status}`);
  const data: any = await res.json();
  const vaa: string | undefined = data?.binary?.data?.[0];
  if (!vaa) throw new Error("hermes returned no binary VAA");
  return vaa;
}

async function crankWithPyth(
  connection: Connection,
  signer: Keypair,
  // Anchor's `.instruction()` is async; the caller awaits the result.
  buildKernoIx: (
    priceUpdate: PublicKey,
  ) => TransactionInstruction | Promise<TransactionInstruction>,
): Promise<string> {
  const vaa = await fetchBtcVaa();
  const receiver = new PythSolanaReceiver({
    connection,
    wallet: new anchor.Wallet(signer),
  });
  const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: true });
  await builder.addPostPriceUpdates([vaa]);
  await builder.addPriceConsumerInstructions(async (getPriceUpdateAccount) => [
    {
      instruction: await buildKernoIx(getPriceUpdateAccount(`0x${FEED_ID}`)),
      signers: [],
    },
  ]);
  const txs = await builder.buildVersionedTransactions({ computeUnitPriceMicroLamports: 5_000 });
  let lastSig = "";
  for (const { tx, signers } of txs) {
    tx.sign([signer, ...signers]);
    lastSig = await connection.sendRawTransaction(tx.serialize());
    await confirmHttp(connection, lastSig);
  }
  return lastSig;
}

function statusOf(m: any): string {
  if (!m) return "";
  const s = typeof m.status === "object" ? Object.keys(m.status)[0] : m.status;
  return (s ?? "").toString().toLowerCase();
}

/** Seed an open window with $2k devnet USDC so the FPMM has a real reserve. */
async function seedOpenPool(
  program: any,
  connection: Connection,
  kp: Keypair,
  windowId: bigint,
): Promise<void> {
  const market = marketPda(windowId);
  const poolKey = poolPda(market);
  const pool: any = await program.account.pool.fetch(poolKey).catch(() => null);
  const reserve = pool?.reserve ? BigInt(pool.reserve.toString()) : 0n;
  const need = SEED_USDC - reserve;
  if (need <= 0n) return;

  const ata = getAssociatedTokenAddressSync(USDC_MINT, kp.publicKey);
  const bal = await connection.getTokenAccountBalance(ata).catch(() => null);
  const have = bal ? BigInt(bal.value.amount) : 0n;
  if (have < need) {
    // The keeper's ATA may not exist on a fresh host; mint-to alone would
    // fail. Create it idempotently in the same transaction.
    const tx = new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(
        kp.publicKey,
        ata,
        kp.publicKey,
        USDC_MINT,
      ),
      createMintToInstruction(USDC_MINT, ata, kp.publicKey, need - have),
    );
    const sig = await sendAndConfirmHttp(connection, tx, [kp]);
    log("mint_usdc", `${Number(need - have) / 1e6} USDC sig=${sig.slice(0, 12)}…`);
  }

  const tx = await program.methods
    .addLiquidity(new anchor.BN(need.toString()))
    .accountsStrict({
      lp: kp.publicKey,
      config: configPda(),
      market,
      pool: poolKey,
      poolVault: poolVaultPda(market),
      lpUsdc: ata,
      lpPosition: lpPositionPda(poolKey, kp.publicKey),
      usdcMint: USDC_MINT,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .transaction();
  const sig = await sendAndConfirmHttp(connection, tx, [kp]);
  log(
    "seed_liquidity",
    `window=${windowId} amount=${Number(need) / 1e6} sig=${sig.slice(0, 12)}…`,
  );
}

async function main() {
  const cranked = loadKeypairFromEnv() ?? loadKeypair(keeper);
  // Bound every RPC request: a stalled socket must fail fast and let the next
  // pass retry instead of freezing the keeper for minutes.
  const rpcFetch: typeof fetch = (input, init) =>
    fetch(input, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const connection = new Connection(RPC_URL, {
    commitment: "confirmed",
    fetch: rpcFetch,
  });
  const idlPath = existsSync("./target/idl/kerno.json")
    ? resolve("./target/idl/kerno.json")
    : resolve("./idl/kerno.json");
  const idl = JSON.parse(readFileSync(idlPath, "utf8"));
  const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(cranked));
  const program = new anchor.Program(idl as anchor.Idl, provider);
  // PDAs below are derived from the hardcoded PROGRAM_ID; a stale IDL would
  // point the client at a different program and every crank would fail.
  if (!program.programId.equals(PROGRAM_ID)) {
    throw new Error(
      `IDL program id ${program.programId.toBase58()} != ${PROGRAM_ID.toBase58()} (${idlPath})`,
    );
  }
  const accounts = program.account as any;

  // Public devnet RPC intermittently 429s; never treat a transport failure
  // as "account missing" on startup.
  const fetchRetry = async (fn: () => Promise<unknown>) => {
    for (let attempt = 1; attempt <= 8; attempt++) {
      const value = await fn().catch(() => null);
      if (value) return value;
      if (attempt < 8) await sleep(Math.min(1000 * attempt, 8000));
    }
    return null;
  };

  // These are sanity checks only. A 429 from the public RPC must not kill the
  // keeper — the main loop keeps retrying on every pass.
  const cfg = await fetchRetry(() => accounts.config.fetch(configPda()));
  if (!cfg) log("config read unavailable", "RPC throttled - continuing in retry loop");
  const pol = await fetchRetry(() => accounts.policy.fetch(policyPda()));
  if (!pol) log("policy read unavailable", "RPC throttled - continuing in retry loop");
  log(
    "ready",
    `cranked by ${cranked.publicKey.toBase58().slice(0, 8)}… rpc ok, ` +
      `config ${cfg ? "ok" : "unavailable"}, policy ${pol ? "ok" : "unavailable"}`,
  );

  // The Pyth receiver opens a WebSocket that can emit asynchronous 429 /
  // connect-timeout errors outside the crank try/catch. Never let those take
  // the whole keeper down — a missed retry is fine, a dead keeper is not.
  process.on("unhandledRejection", (err) => log("unhandled rejection", errMsg(err)));
  process.on("uncaughtException", (err) => log("uncaught exception", errMsg(err)));

  let shouldStop = false;
  const stop = () => {
    shouldStop = true;
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  // One full crank pass. Kept separate so a single failed pass (RPC blip,
  // aborted fetch, program error) is logged and retried instead of killing
  // the keeper.
  const runPass = async (): Promise<void> => {
    const now = Math.floor(Date.now() / 1000);
    const W = windowIdNow();

    // 1. Settle any open window whose end has passed. Re-fetch right before
    //    sending so a race with another cranker (the e2e) doesn't produce a
    //    double-settle attempt that fails on a not-yet-initialized account.
    for (let back = 0; back <= LOOKBACK; back++) {
      const id = W - BigInt(back);
      const settleIx = (pu: PublicKey) =>
        program.methods
          .settleWindow(new anchor.BN(id))
          .accountsStrict({
            crank: cranked.publicKey,
            config: configPda(),
            priceUpdate: pu,
            market: marketPda(id),
            pool: poolPda(marketPda(id)),
            poolVault: poolVaultPda(marketPda(id)),
            treasury: treasuryPda(),
            usdcMint: USDC_MINT,
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .instruction();

      for (let attempt = 1; ; attempt++) {
        const m = await accounts.market.fetch(marketPda(id)).catch(() => null);
        if (!m || statusOf(m) !== "open") break; // already settled elsewhere
        if (now < Number(id) * WINDOW_SECS + WINDOW_SECS) break; // still trading
        try {
          const sig = await crankWithPyth(connection, cranked, settleIx);
          log("settle_window", `window=${id} sig=${sig.slice(0, 12)}…`);
          break;
        } catch (e) {
          if (attempt >= 3) {
            log("settle_window FAILED", `window=${id}: ${errMsg(e)}`);
            break;
          }
          log("settle_window retry", `window=${id} attempt ${attempt}`);
          await sleep(8_000);
        }
      }
    }

    // 2. Open the current window if nobody has.
    const m = await accounts.market.fetch(marketPda(W)).catch(() => null);
    if (!m) {
      const openIx = (pu: PublicKey) =>
        program.methods
          .openWindow(new anchor.BN(W))
          .accountsStrict({
            crank: cranked.publicKey,
            config: configPda(),
            priceUpdate: pu,
            market: marketPda(W),
            pool: poolPda(marketPda(W)),
            poolVault: poolVaultPda(marketPda(W)),
            usdcMint: USDC_MINT,
            tokenProgram: TOKEN_PROGRAM_ID,
            systemProgram: SystemProgram.programId,
          })
          .instruction();

      for (let attempt = 1; ; attempt++) {
        // The read above can miss an account during RPC throttling. Re-check
        // before each attempt so a successful-but-lagged open isn't retried.
        const existing = await accounts.market.fetch(marketPda(W)).catch(() => null);
        if (existing) {
          log("open_window already open", `window=${W}`);
          break;
        }
        try {
          const sig = await crankWithPyth(connection, cranked, openIx);
          log("open_window", `window=${W} sig=${sig.slice(0, 12)}…`);
          break;
        } catch (e) {
          if (/already in use/i.test(errMsg(e))) {
            log("open_window already open", `window=${W} (rpc lag)`);
            break;
          }
          if (attempt >= 3) {
            log("open_window FAILED", `window=${W}: ${errMsg(e)}`);
            break;
          }
          log("open_window retry", `window=${W} attempt ${attempt}`);
          await sleep(5_000);
        }
      }
    }

    // Seed this round's pool so quotes and payouts are real on devnet.
    try {
      await seedOpenPool(program, connection, cranked, W);
    } catch (e) {
      log("seed_liquidity FAILED", `window=${W}: ${errMsg(e)}`);
    }
  };

  while (!shouldStop) {
    try {
      await runPass();
    } catch (e) {
      log("pass failed", errMsg(e));
    }
    if (once) {
      log("once", "pass complete — exiting");
      return;
    }
    await sleep(intervalSecs * 1000);
  }
  log("bye", "exiting on signal");
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

main().catch((e) => {
  console.error("✗ keeper:", e);
  process.exit(1);
});
