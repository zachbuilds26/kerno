/**
 * Kerno end-to-end lifecycle test (devnet, S1 + S2).
 *
 * Covers: config → policy → signup credit → open → seed → cash + credit buys →
 * gas sponsorship → sell → liquidity → fee collection → settle → claim.
 *
 * Run:  npx tsx --env-file=.env scripts/e2e.ts
 *
 * Design notes:
 * - Uses the generated Anchor IDL (target/idl/kerno.json).
 * - Pyth steps (open/settle) fetch a fresh BTC/USD VAA from Hermes and post
 *   it via the Pyth receiver in the SAME transaction as the kerno crank
 *   (the standard pull-oracle pattern — see docs/pyth-integration.md).
 *   The receiver's transaction builder posts the update, appends the kerno
 *   instruction, then closes the ephemeral price-update account to reclaim
 *   rent — all in one atomic transaction.
 * - window_id = floor(now / 900). `open_window` requires now inside the
 *   window, and buys close 45s before it ends, so we start only when the
 *   window has enough time left (MIN_SETUP_SECS) and otherwise wait.
 * - Late-window policy (S2): buys are rejected when `window_end - now <=
 *   trade_cutoff_secs` (`TradingClosed`); the fill fee is flat + the time
 *   ramp (`effective_fee_bps`).
 * - Pyth data: the free Hermes endpoint (https://hermes.pyth.network) has
 *   become API-key-gated. If it is unavailable, set KERNO_TEST_VAA to a
 *   file containing a base64 VAA (see docs/pyth-integration.md).
 * - The script is re-runnable: each step skips if already done (init/open),
 *   and settle/claim simply fail fast with the on-chain error.
 *
 * Environment blockers it checks for (exit code 2):
 * - SOL: admin ≥ 0.3, demo ≥ 0.1 (faucet.solana.com or `devnet-pow mine`)
 * - demo USDC ≥ 2 (one cash buy; the other side spends the $100 signup credit)
 * - bonus vault ≥ 100 USDC (the demo's credit must be spendable)
 * The admin USDC seed is best-effort: the pool is seeded with what the admin
 * can afford (see step 4). Collateral is the custom devnet SPL mint
 * `BDVBJrse…LTLs2` (6 decimals, admin = mint authority).
 */
import * as anchor from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
} from "@solana/spl-token";
import { PriceServiceConnection } from "@pythnetwork/price-service-client";
import {
  PythSolanaReceiver,
  DEFAULT_RECEIVER_PROGRAM_ID,
} from "@pythnetwork/pyth-solana-receiver";
import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

// ─── Config (mirrors .env) ──────────────────────────────────────────
const RPC_URL = process.env.RPC_URL ?? "https://api.devnet.solana.com";
// Custom devnet token mint, deployed via spl-token (see .env). 6 decimals;
// admin's whole supply = 5,000,000.00 = $5M seed for the FPMM pool.
const USDC_MINT = new PublicKey(
  "BDVBJrse1k68UVCkshdMqtbcmXYiAhkvnF4BRm7LTLs2",
);
const FEED_ID =
  "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43";
const HERMES = new PriceServiceConnection("https://hermes.pyth.network");
const WINDOW_SECS = 900;
const FETCH_TIMEOUT_MS = 30_000;

// ─── Helpers ────────────────────────────────────────────────────────
function loadKeypair(path: string): Keypair {
  const p = path.startsWith("~") ? join(homedir(), path.slice(1)) : resolve(path);
  const secret = Uint8Array.from(JSON.parse(readFileSync(p, "utf8")));
  return Keypair.fromSecretKey(secret);
}

function log(step: string, detail = "") {
  console.log(`  ✓ ${step}${detail ? ` — ${detail}` : ""}`);
}

function fail(step: string, err: unknown): never {
  console.error(`  ✗ ${step}:`, err);
  process.exit(1);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function windowIdNow(): bigint {
  return BigInt(Math.floor(Date.now() / 1000 / WINDOW_SECS));
}

/** u64 little-endian bytes — the seed encoding for `window_id`. */
function windowIdLe(id: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(id);
  return b;
}

/**
 * Fetch a fresh BTC/USD VAA from Hermes (base64), ready for
 * `PythTransactionBuilder.addPostPriceUpdates`. Uses the official client,
 * with a raw-endpoint fallback in case its API drifts.
 */
async function fetchBtcVaa(): Promise<string> {
  // Escape hatch #1: if a Pyth API key is set (free trial from Pyth Terminal —
  // see docs/pyth-integration.md), use the authenticated Hermes endpoints:
  //   PYTH_API_KEY=<key> npx tsx scripts/e2e.ts
  const key = process.env.PYTH_API_KEY;
  if (key) {
    const urls = [
      `https://hermes.pyth.network/v2/updates/price/latest?ids[]=0x${FEED_ID}&encoding=base64&parsed=false`,
      `https://pyth.dourolabs.app/hermes/v2/updates/price/latest?ids[]=0x${FEED_ID}&encoding=base64&parsed=false`,
    ];
    for (const url of urls) {
      try {
        const r = await fetch(url, {
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (r.ok) {
          const data: any = await r.json();
          const vaa: string | undefined = data?.binary?.data?.[0];
          if (vaa) return vaa;
        }
      } catch {
        /* try the next endpoint */
      }
    }
  }
  // Escape hatch #2: a pre-fetched VAA file (when the free endpoint is
  // unavailable and no key is available):
  //   set KERNO_TEST_VAA=/path/to/vaa.b64 && npx tsx scripts/e2e.ts
  const vaaFromFile = process.env.KERNO_TEST_VAA
    ? readFileSync(process.env.KERNO_TEST_VAA, "utf8").trim()
    : "";
  if (vaaFromFile) return vaaFromFile;
  try {
    const [vaa] = await HERMES.getLatestVaas([FEED_ID]);
    if (vaa) return vaa;
    throw new Error("empty VAA list");
  } catch {
    const url =
      `https://hermes.pyth.network/v2/updates/price/latest` +
      `?ids[]=${FEED_ID}&encoding=base64&parsed=false`;
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`hermes http ${res.status}`);
    const data: any = await res.json();
    const vaa: string | undefined = data?.binary?.data?.[0];
    if (!vaa) throw new Error("hermes returned no binary VAA");
    return vaa;
  }
}

/**
 * One atomic Pyth crank: post a fresh update → run the kerno instruction
 * against the posted PriceUpdateV2 account → close the update account
 * (rent back to the cranker). Returns the transaction signature.
 */
async function crankWithPyth(
  connection: Connection,
  signer: Keypair,
  buildKernoIx: (priceUpdate: PublicKey) => Promise<TransactionInstruction>,
): Promise<string> {
  const vaa = await fetchBtcVaa();

  const receiver = new PythSolanaReceiver({
    connection,
    wallet: new anchor.Wallet(signer),
  });
  const builder = receiver.newTransactionBuilder({
    closeUpdateAccounts: true,
  });

  // 1. Post the update (creates the ephemeral PriceUpdateV2 account).
  await builder.addPostPriceUpdates([vaa]);
  // 2. Append the kerno crank, pointed at that account.
  await builder.addPriceConsumerInstructions(async (getPriceUpdateAccount) => [
    {
      instruction: await buildKernoIx(
        // The builder keys the map by "0x" + feed hex.
        getPriceUpdateAccount(`0x${FEED_ID}`),
      ),
      signers: [],
    },
  ]);

  const txs = await builder.buildVersionedTransactions({
    computeUnitPriceMicroLamports: 5_000,
  });

  let lastSig = "";
  for (const { tx, signers } of txs) {
    tx.sign([signer, ...signers]);
    lastSig = await connection.sendRawTransaction(tx.serialize());
    await confirmHttp(connection, lastSig);
  }
  return lastSig;
}

/** Confirm over HTTP (no WebSocket); the RPC's WSS endpoint rate-limits. */
async function confirmHttp(
  connection: Connection,
  signature: string,
  timeoutMs = 90_000,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { value } = await connection
      .getSignatureStatuses([signature], { searchTransactionHistory: false })
      .catch(() => ({ value: [null] }));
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
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error(`confirmation timeout for ${signature}`);
}

async function sendAndConfirmHttp(
  connection: Connection,
  tx: Transaction,
  feePayer: PublicKey,
  signers: Keypair[],
): Promise<string> {
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  tx.feePayer = feePayer;
  tx.recentBlockhash = blockhash;
  tx.sign(...signers);
  const signature = await connection.sendRawTransaction(tx.serialize(), {
    maxRetries: 3,
  });
  await confirmHttp(connection, signature);
  return signature;
}

/** Create the owner's USDC ATA if missing (payer may be someone else). */
async function ensureUsdcAta(
  connection: Connection,
  owner: Keypair,
  payer: Keypair,
): Promise<PublicKey> {
  const ata = getAssociatedTokenAddressSync(USDC_MINT, owner.publicKey);
  if (await connection.getAccountInfo(ata)) return ata;
  const ix = createAssociatedTokenAccountIdempotentInstruction(
    payer.publicKey,
    ata,
    owner.publicKey,
    USDC_MINT,
  );
  const tx = new Transaction().add(ix);
  await sendAndConfirmHttp(connection, tx, payer.publicKey, [payer]);
  log("created USDC ATA", owner.publicKey.toBase58().slice(0, 8) + "…");
  return ata;
}

async function main() {
  console.log("Kerno S1 e2e — devnet lifecycle");
  console.log(`  receiver: ${DEFAULT_RECEIVER_PROGRAM_ID.toBase58()}\n`);

  const connection = new Connection(RPC_URL, "confirmed");

  // ── 0. Keypairs + SOL gate ────────────────────────────────────────
  const admin = loadKeypair(process.env.ADMIN_KEYPAIR ?? "~/.config/solana/id.json");
  const demo = loadKeypair(process.env.DEMO_KEYPAIR ?? "./wallets/demo.json");
  log(
    "keypairs loaded",
    `admin=${admin.publicKey.toBase58().slice(0, 8)}… demo=${demo.publicKey.toBase58().slice(0, 8)}…`,
  );

  const adminSol = (await connection.getBalance(admin.publicKey)) / 1e9;
  const demoSol = (await connection.getBalance(demo.publicKey)) / 1e9;
  if (adminSol < 0.3 || demoSol < 0.1) {
    console.error(
      `  ✗ SOL insufficient: admin=${adminSol.toFixed(4)} (need ≥0.3), ` +
        `demo=${demoSol.toFixed(4)} (need ≥0.1)`,
    );
    console.error("    → https://faucet.solana.com (2 req / 8h) or: devnet-pow mine");
    process.exit(2);
  }
  log("SOL balances ok", `admin=${adminSol.toFixed(3)} demo=${demoSol.toFixed(3)}`);

  // ── 1. IDL + provider ─────────────────────────────────────────────
  const idlPath = resolve("./target/idl/kerno.json");
  if (!existsSync(idlPath)) fail("IDL missing", `run anchor build first (${idlPath})`);
  const idl = JSON.parse(readFileSync(idlPath, "utf8"));
  const provider = new anchor.AnchorProvider(
    connection,
    new anchor.Wallet(admin),
    { commitment: "confirmed" },
  );
  anchor.setProvider(provider);
  const program = new anchor.Program(idl as anchor.Idl, provider);
  const programId = program.programId;

  const configPda = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    programId,
  )[0];
  const treasuryPda = PublicKey.findProgramAddressSync(
    [Buffer.from("treasury"), configPda.toBuffer()],
    programId,
  )[0];
  const sponsorVaultPda = PublicKey.findProgramAddressSync(
    [Buffer.from("sponsor"), configPda.toBuffer()],
    programId,
  )[0];
  const bonusVaultPda = PublicKey.findProgramAddressSync(
    [Buffer.from("bonus_vault"), configPda.toBuffer()],
    programId,
  )[0];
  /// The demo wallet's one-time signup credit (created by `claim_bonus`).
  const bonusCreditPda = PublicKey.findProgramAddressSync(
    [Buffer.from("bonus"), demo.publicKey.toBuffer()],
    programId,
  )[0];
  const policyPda = PublicKey.findProgramAddressSync(
    [Buffer.from("policy"), configPda.toBuffer()],
    programId,
  )[0];

  // $5M supply split: $500k signup bonuses (5,000 wallets × $100),
  // $4.4M AMM pool seed, the rest stays with the admin for tests.
  const BONUS_AMOUNT = 100_000_000; // $100
  const BONUS_BUDGET = 500_000_000_000; // $500k

  // ── 2. initialize_config (skip if exists) ─────────────────────────
  const configInfo = await connection.getAccountInfo(configPda);
  if (!configInfo) {
    const feeBps = 100, lpBps = 50, treasuryBps = 50;
    const feedIdBuf = Buffer.from(FEED_ID, "hex");
    if (feedIdBuf.length !== 32) fail("feed id must be 32 bytes", `${feedIdBuf.length}`);
    try {
      const sig = await program.methods
        .initializeConfig(
          feeBps,
          lpBps,
          treasuryBps,
          Array.from(feedIdBuf),
          PublicKey.default, // reserved slot
          false,              // sponsorship is enforced by the /api/sponsor co-signer (docs/sponsorship.md); the on-chain flag is informational
          new anchor.BN(BONUS_AMOUNT),
        )
        .accountsStrict({
          authority: admin.publicKey,
          config: configPda,
          usdcMint: USDC_MINT,
          treasury: treasuryPda,
          sponsorVault: sponsorVaultPda,
          bonusVault: bonusVaultPda,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([admin])
        .rpc();
      log("initialize_config", sig.slice(0, 16) + "…");
    } catch (e) {
      fail("initialize_config", e);
    }
  } else {
    log("initialize_config already done");
  }

  // ── 2a. set_policy (S2): trading cutoff + time-ramped fee ────────────
  // Idempotent; the Policy PDA is created on the first call and updated on
  // later runs. `Config` layout is unchanged, so old configs work as-is.
  {
    try {
      const sig = await program.methods
        .setPolicy(45, 0, 0)
        .accountsStrict({
          authority: admin.publicKey,
          config: configPda,
          policy: policyPda,
          systemProgram: SystemProgram.programId,
        })
        .signers([admin])
        .rpc();
      log("set_policy", `cutoff=45s no late fee sig=${sig.slice(0, 16)}…`);
    } catch (e) {
      fail("set_policy", e);
    }
  }

  // ── 2b. signup credit: fund the vault, grant $100 to the demo ─────
  // The credit lives in its own PDA vault, never in a market's
  // pool.reserve (which must keep backing every outstanding share), and
  // no token moves at claim time — only `buy_with_bonus` can spend it.
  {
    const vaultBal = await connection
      .getTokenAccountBalance(bonusVaultPda)
      .catch(() => null);
    const have = Number(vaultBal?.value?.amount ?? 0);
    // Hard floor: the demo must be able to spend its $100 credit.
    if (have < 100_000_000) {
      console.log("  ! bonus vault too low:", have);
      process.exit(2);
    }
    const top = Math.max(0, BONUS_BUDGET - have);
    const adminAta = await ensureUsdcAta(connection, admin, admin);
    const adminBal = Number(
      (await connection.getTokenAccountBalance(adminAta)).value.amount,
    );
    if (top > 0 && adminBal >= top) {
      const sig = await sendAndConfirmHttp(
        connection,
        new Transaction().add(
          createTransferInstruction(adminAta, bonusVaultPda, admin.publicKey, top),
        ),
        admin.publicKey,
        [admin],
      );
      log("funded bonus vault", `+${top / 1e6} USDC sig=${sig.slice(0, 16)}…`);
    } else if (top > 0) {
      log(
        "bonus vault nearly funded",
        `have=${have / 1e6} top=${top / 1e6} admin=${adminBal / 1e6} — skipping top-up`,
      );
    } else {
      log("bonus vault funded", `${have / 1e6} USDC`);
    }

    const claimAccounts = {
      user: demo.publicKey,
      config: configPda,
      bonusCredit: bonusCreditPda,
      systemProgram: SystemProgram.programId,
    };

    if (!(await connection.getAccountInfo(bonusCreditPda))) {
      try {
        const sig = await program.methods
          .claimBonus()
          .accountsStrict(claimAccounts)
          .signers([demo])
          .rpc();
        log("claim_bonus", `demo granted $${BONUS_AMOUNT / 1e6} credit sig=${sig.slice(0, 16)}…`);
      } catch (e) {
        fail("claim_bonus", e);
      }

      // A second claim must be impossible — the credit PDA already exists.
      let doubleClaimed = false;
      try {
        await program.methods
          .claimBonus()
          .accountsStrict(claimAccounts)
          .signers([demo])
          .rpc();
        doubleClaimed = true;
      } catch {
        /* expected: AccountAlreadyInitialized */
      }
      if (doubleClaimed) fail("claim_bonus replay", "second claim succeeded");
      log("claim_bonus replay blocked", "one credit per wallet");
    } else {
      log("claim_bonus already done");
    }

    // The grant must not have moved any tokens: credit is bet-only.
    const credit: any = await (program.account as any).bonusCredit.fetch(
      bonusCreditPda,
    );
    if (Number(credit.granted) !== BONUS_AMOUNT) {
      fail("bonus credit", `granted ${credit.granted} != ${BONUS_AMOUNT}`);
    }
    if (Number(credit.remaining) > Number(credit.granted)) {
      fail("bonus credit", `remaining ${credit.remaining} > granted ${credit.granted}`);
    }
    log(
      "bonus credit state",
      `granted $${Number(credit.granted) / 1e6}, remaining $${Number(credit.remaining) / 1e6}`,
    );
  }

  // ── 3. open_window (current window) + Pyth OPEN ──────────────────
  // open_window requires now ∈ [start, end) — avoid the boundary.
  let windowId = windowIdNow();
  {
    const boundaryEnd = (Number(windowId) + 1) * WINDOW_SECS;
    const secsLeft = boundaryEnd - Date.now() / 1000;
    // The setup below (config, credit, open, seed) plus the first buys needs a
    // couple of minutes, and buys close 45s before the window ends. Starting
    // near the end would open the window and then fail with TradingClosed.
    const MIN_SETUP_SECS = 240;
    if (secsLeft < MIN_SETUP_SECS) {
      const wait = secsLeft + 2;
      console.log(
        `  … only ${Math.floor(secsLeft)}s left in this window; waiting ${Math.ceil(wait)}s for the next one`,
      );
      await sleep(wait * 1000);
      windowId = windowIdNow();
    }
  }
  const windowStart = Number(windowId) * WINDOW_SECS;
  const windowEnd = windowStart + WINDOW_SECS;

  const marketPda = PublicKey.findProgramAddressSync(
    [Buffer.from("market"), windowIdLe(windowId)],
    programId,
  )[0];
  const poolPda = PublicKey.findProgramAddressSync(
    [Buffer.from("pool"), marketPda.toBuffer()],
    programId,
  )[0];
  const poolVaultPda = PublicKey.findProgramAddressSync(
    [Buffer.from("pool_vault"), marketPda.toBuffer()],
    programId,
  )[0];

  const marketInfo = await connection.getAccountInfo(marketPda);
  if (!marketInfo) {
    try {
      const sig = await crankWithPyth(connection, admin, (priceUpdate) =>
        program.methods
          .openWindow(new anchor.BN(windowId))
          .accountsStrict({
            crank: admin.publicKey,
            config: configPda,
            priceUpdate,
            market: marketPda,
            pool: poolPda,
            poolVault: poolVaultPda,
            usdcMint: USDC_MINT,
            tokenProgram: TOKEN_PROGRAM_ID,
            systemProgram: SystemProgram.programId,
          })
          .instruction(),
      );
      log("open_window", `window=${windowId} sig=${sig.slice(0, 16)}…`);
    } catch (e) {
      fail("open_window", e);
    }
  } else {
    log("open_window already done", `window=${windowId}`);
  }

  // ── 4. add_liquidity (seed) ───────────────────────────────────────
  // The pool's `reserve` is the vault's liquidity. The planned seed is 4.4M
  // ($5M devnet supply: 500k bonus vault + 4.4M pool seed + ~100k admin).
  // The mint is fully issued on devnet, so seed with what the admin can
  // afford — the lifecycle does not depend on the seed size. Skip if already
  // seeded.
  const adminUsdc = await ensureUsdcAta(connection, admin, admin);
  const usdcBal = await connection.getTokenAccountBalance(adminUsdc).catch(() => null);
  const adminHave = usdcBal ? Number(usdcBal.value.amount) : 0;
  const SEED = adminHave >= 1_000 ? Math.min(4_400_000_000_000, adminHave - 2_000) : 0;
  const poolReserve = await (program.account as any)
    .pool.fetch(poolPda)
    .then((p: any) => Number(p.reserve))
    .catch(() => 0);
  if (SEED > 0 && poolReserve >= SEED) {
    log("add_liquidity already done", `reserve ${poolReserve / 1e6} USDC`);
  } else if (SEED > 0) {
    try {
      const lpPos = PublicKey.findProgramAddressSync(
        [Buffer.from("lp"), poolPda.toBuffer(), admin.publicKey.toBuffer()],
        programId,
      )[0];
      const sig = await program.methods
        .addLiquidity(new anchor.BN(SEED))
        .accountsStrict({
          lp: admin.publicKey,
          config: configPda,
          market: marketPda,
          pool: poolPda,
          poolVault: poolVaultPda,
          lpUsdc: adminUsdc,
          lpPosition: lpPos,
          usdcMint: USDC_MINT,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([admin])
        .rpc();
      log("add_liquidity", `seeded ${SEED / 1e6} USDC sig=${sig.slice(0, 16)}…`);
    } catch (e) {
      fail("add_liquidity", e);
    }
  } else {
    log(
      "add_liquidity — pool unseeded (admin tUSDC < $1); continuing on the zero-seed pool",
    );
  }

  // ── 5. buy: UP with signup credit, DOWN with cash ────────────────
  const demoUsdc = await ensureUsdcAta(connection, demo, admin);
  const demoBal = await connection.getTokenAccountBalance(demoUsdc).catch(() => null);
  const BUY = 2_000_000; // 2 USDC (one side from credit, one from cash)
  if (!demoBal || Number(demoBal.value.amount) < BUY) {
    console.log("  ! demo USDC insufficient for a 2-USDC cash buy:");
    console.log(
      `    need ≥ ${BUY / 1e6} USDC, have ${demoBal ? Number(demoBal.value.amount) / 1e6 : 0}`,
    );
    console.log("    → fund the demo wallet's USDC ATA, then re-run");
    process.exit(2);
  }
  const positionPda = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), marketPda.toBuffer(), demo.publicKey.toBuffer()],
    programId,
  )[0];

  // (a) UP funded by the $100 signup credit.
  const creditBefore: any = await (program.account as any).bonusCredit.fetch(
    bonusCreditPda,
  );
  try {
    const sig = await program.methods
      .buyWithBonus(0, new anchor.BN(BUY))
      .accountsStrict({
        user: demo.publicKey,
        config: configPda,
        policy: policyPda,
        market: marketPda,
        pool: poolPda,
        poolVault: poolVaultPda,
        bonusVault: bonusVaultPda,
        bonusCredit: bonusCreditPda,
        position: positionPda,
        usdcMint: USDC_MINT,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([demo])
      .rpc();
    log(`buy_with_bonus UP`, `${BUY / 1e6} credit → ${sig.slice(0, 16)}…`);
  } catch (e) {
    fail("buy_with_bonus UP", e);
  }

  const creditAfter: any = await (program.account as any).bonusCredit.fetch(
    bonusCreditPda,
  );
  const drawn = Number(creditBefore.remaining) - Number(creditAfter.remaining);
  if (drawn !== BUY) {
    fail("bonus credit drawdown", `expected ${BUY}, drew ${drawn}`);
  }
  log("bonus credit drawdown", `remaining $${Number(creditAfter.remaining) / 1e6}`);

  // (b) DOWN funded by the demo's own USDC — same position, other side.
  try {
    const sig = await program.methods
      .buy(1, new anchor.BN(BUY))
      .accountsStrict({
        user: demo.publicKey,
        config: configPda,
        policy: policyPda,
        market: marketPda,
        pool: poolPda,
        poolVault: poolVaultPda,
        userUsdc: demoUsdc,
        position: positionPda,
        usdcMint: USDC_MINT,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([demo])
      .rpc();
    log(`buy DOWN`, `${BUY / 1e6} USDC → ${sig.slice(0, 16)}…`);
  } catch (e) {
    fail("buy DOWN", e);
  }

  // The gift is cash: a gift-funded buy lands in the side's cost basis, and
  // no separate credit basis is tracked.
  const pos: any = await (program.account as any).position.fetch(positionPda);
  // NOTE: `>=` (not `==`) because re-runs append to the same position.
  if (Number(pos.upCost) < BUY) {
    fail("position.up_cost", `expected ≥ ${BUY}, got ${pos.upCost}`);
  }
  if (Number(pos.downCost) < BUY) {
    fail("position.down_cost", `expected ≥ ${BUY}, got ${pos.downCost}`);
  }
  if (Number(pos.bonusCost) !== 0) {
    fail("position.bonus_cost", `expected 0 for new buys, got ${pos.bonusCost}`);
  }
  log("position cost basis", `up ${Number(pos.upCost)} / down ${Number(pos.downCost)}`);

  // ── 5b. gas sponsorship: the sponsor (admin) fee-pays the demo's buy ──
  // The demo signs the tx; the admin is the fee payer — the user pays $0 SOL.
  {
    const sponsored = await program.methods
      .buy(0, new anchor.BN(1_000))
      .accountsStrict({
        user: demo.publicKey,
        config: configPda,
        policy: policyPda,
        market: marketPda,
        pool: poolPda,
        poolVault: poolVaultPda,
        userUsdc: demoUsdc,
        position: positionPda,
        usdcMint: USDC_MINT,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .transaction();
    const sig = await sendAndConfirmHttp(
      connection,
      sponsored,
      admin.publicKey,
      [demo, admin],
    );
    log("gas sponsorship", `demo signs, admin fee-pays: sig=${sig.slice(0, 16)}…`);
  }

  // ── 5c. sell (demo): early exit — 1 UP share back to the pool (S2) ──
  {
    const posBefore: any = await (program.account as any).position.fetch(positionPda);
    const upSharesBefore = Number(posBefore.upShares);
    if (upSharesBefore > 0) {
      try {
        const balBefore = Number(
          (await connection.getTokenAccountBalance(demoUsdc)).value.amount,
        );
        const sig = await program.methods
          .sell(0, new anchor.BN(1))
          .accountsStrict({
            user: demo.publicKey,
            config: configPda,
            policy: policyPda,
            market: marketPda,
            pool: poolPda,
            poolVault: poolVaultPda,
            userUsdc: demoUsdc,
            position: positionPda,
            usdcMint: USDC_MINT,
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .signers([demo])
          .rpc();
        const posAfter: any = await (program.account as any).position.fetch(positionPda);
        const balAfter = Number(
          (await connection.getTokenAccountBalance(demoUsdc)).value.amount,
        );
        if (Number(posAfter.upShares) !== upSharesBefore - 1) {
          fail("sell up_shares", `${posAfter.upShares} != ${upSharesBefore} - 1`);
        }
        if (balAfter - balBefore <= 0) {
          fail("sell out", `out=${balAfter - balBefore}`);
        }
        log(
          "sell UP",
          `-${upSharesBefore - Number(posAfter.upShares)} share, +${(balAfter - balBefore) / 1e6} USDC sig=${sig.slice(0, 16)}…`,
        );
      } catch (e) {
        if (String(e).includes("ZeroAmount")) {
          // Marginal price of the sold side is 0 — the pool is over-allocated
          // on the other side (e.g. zero-seed pool). Nothing to exit.
          log("sell UP", "out=0 — no marginal UP value on this pool; skipping");
        } else {
          fail("sell", e);
        }
      }
    } else {
      log("sell UP", "demo has no UP shares — skipped");
    }
  }

  // ── 5d. remove_liquidity (admin): withdraw half the LP seed (S2) ───
  {
    const lpPosPda = PublicKey.findProgramAddressSync(
      [Buffer.from("lp"), poolPda.toBuffer(), admin.publicKey.toBuffer()],
      programId,
    )[0];
    const lpPos: any = await (program.account as any)
      .lpPosition.fetch(lpPosPda)
      .catch(() => null);
    if (!lpPos || Number(lpPos.shares) === 0) {
      log("remove_liquidity — no LP shares (skipped)");
    } else {
      const poolBefore: any = await (program.account as any).pool.fetch(poolPda);
      const adminUsdc = await ensureUsdcAta(connection, admin, admin);
      const withdraw = Math.min(Number(lpPos.shares) / 2, 1_000_000_000_000);
      if (withdraw <= 0) {
        log("remove_liquidity — tiny LP position (skipped)", `shares=${lpPos.shares}`);
      } else {
        try {
          const sig = await program.methods
            .removeLiquidity(new anchor.BN(withdraw))
            .accountsStrict({
              lp: admin.publicKey,
              config: configPda,
              market: marketPda,
              pool: poolPda,
              poolVault: poolVaultPda,
              lpUsdc: adminUsdc,
              lpPosition: lpPosPda,
              usdcMint: USDC_MINT,
              tokenProgram: TOKEN_PROGRAM_ID,
            })
            .signers([admin])
            .rpc();
          const poolAfter: any = await (program.account as any).pool.fetch(poolPda);
          if (Number(poolAfter.reserve) > Number(poolBefore.reserve) - withdraw) {
            fail(
              "remove_liquidity reserve",
              `${poolAfter.reserve} > ${poolBefore.reserve} - ${withdraw}`,
            );
          }
          log(
            "remove_liquidity",
            `-${withdraw / 1e6} USDC (reserve ${Number(poolAfter.reserve) / 1e6}) sig=${sig.slice(0, 16)}…`,
          );
        } catch (e) {
          fail("remove_liquidity", e);
        }
      }
    }
  }

  // ── 5e. collect_fees (admin): flush the pending treasury slice (S2) ─
  {
    try {
      const sig = await program.methods
        .collectFees()
        .accountsStrict({
          authority: admin.publicKey,
          config: configPda,
          market: marketPda,
          pool: poolPda,
          poolVault: poolVaultPda,
          treasury: treasuryPda,
          usdcMint: USDC_MINT,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([admin])
        .rpc();
      log("collect_fees", `sig=${sig.slice(0, 16)}…`);
    } catch (e) {
      fail("collect_fees", e);
    }
  }

  // ── 6. wait for window end, then settle (Pyth CLOSE) ──────────────
  const waitSecs = windowEnd - Math.floor(Date.now() / 1000) + 3;
  if (waitSecs > 0) {
    console.log(`  … waiting ${waitSecs}s for window ${windowId} to end`);
    await sleep(waitSecs * 1000);
  }
  // The keeper settles windows too (settlement is permissionless), so the
  // round may already be closed by the time we get here.
  const isSettled = async () => {
    const m: any = await (program.account as any).market.fetch(marketPda).catch(() => null);
    return !!m && String(Object.keys(m.status)[0]).toLowerCase() !== "open";
  };
  // Settle with a retry: transient RPC failures (e.g. blockhash fetch) are
  // common right after window end — retry a few times with short backoff.
  for (let attempt = 1; ; attempt++) {
    if (await isSettled()) {
      log("settle_window", "already settled by another crank");
      break;
    }
    try {
      // Fetched AFTER window_end: the program requires publish_time ≥ window_end.
      const sig = await crankWithPyth(connection, admin, (priceUpdate) =>
        program.methods
          .settleWindow(new anchor.BN(windowId))
          .accountsStrict({
            crank: admin.publicKey,
            config: configPda,
            priceUpdate,
            market: marketPda,
            pool: poolPda,
            poolVault: poolVaultPda,
            treasury: treasuryPda,
            usdcMint: USDC_MINT,
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .instruction(),
      );
      log("settle_window", `sig=${sig.slice(0, 16)}…`);
      break;
    } catch (e) {
      if (await isSettled()) {
        log("settle_window", "settled by another crank while retrying");
        break;
      }
      if (attempt >= 4) fail("settle_window", e);
      console.log(`  ! settle_window attempt ${attempt} failed, retrying in 10s…`);
      await sleep(10_000);
    }
  }

  // ── 7. claim (demo) ───────────────────────────────────────────────
  try {
    // The IDL is loaded as a generic `anchor.Idl`, so tsc can't see the
    // generated `market` account getter — cast the namespace (runtime is fine).
    const accounts = program.account as unknown as Record<
      string,
      { fetch: (address: PublicKey) => Promise<unknown> }
    >;
    const marketAcc: any = await accounts.market.fetch(marketPda);
    const outcome = marketAcc.outcome;
    const outcomeName = (
      typeof outcome === "object" ? Object.keys(outcome)[0] : String(outcome)
    ).toLowerCase();
    log("outcome", outcomeName);

    if (outcomeName === "pending") fail("market not settled", outcomeName);

    const sig = await program.methods
      .claim()
      .accountsStrict({
        user: demo.publicKey,
        config: configPda,
        market: marketPda,
        pool: poolPda,
        poolVault: poolVaultPda,
        bonusVault: bonusVaultPda,
        position: positionPda,
        userUsdc: demoUsdc,
        usdcMint: USDC_MINT,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([demo])
      .rpc();
    log("claim", `sig=${sig.slice(0, 16)}…`);
  } catch (e: any) {
    // NothingToClaim (both of demo's sides lost) is a legitimate outcome.
    if (String(e).includes("NothingToClaim")) {
      log("claim", "nothing to claim (demo lost this window) — lifecycle still valid");
    } else {
      fail("claim", e);
    }
  }

  console.log("\n✅ S1+S2 lifecycle PASSED");
}

main().catch((e) => {
  console.error("e2e crashed:", e);
  process.exit(1);
});
