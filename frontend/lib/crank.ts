// Crank helpers — port of the e2e's `crankWithPyth` + `openWindow`/`settleWindow`
// (one atomic pyth-post → kerno-instruction → close, in a single tx).
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import { PriceServiceConnection } from "@pythnetwork/price-service-client";
import * as anchor from "@coral-xyz/anchor";
import {
  configPda,
  marketPda,
  poolPda,
  poolVaultPda,
  treasuryPda,
  USDC_MINT,
  type KernoProgram,
} from "./kerno";

const FEED_ID = "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43";
const HERMES = new PriceServiceConnection("https://hermes.pyth.network");

/** Fetch a fresh BTC/USD VAA from Hermes (base64), with the same
 *  PYTH_API_KEY from the server environment (docs/pyth-integration.md). */
export async function fetchBtcVaa(): Promise<string> {
  // Server-only: NEVER use a NEXT_PUBLIC_* var here — it would be bundled
  // into browser JS and leak the key.
  const key = process.env.PYTH_API_KEY;
  if (key) {
    const urls = [
      `https://hermes.pyth.network/v2/updates/price/latest?ids[]=0x${FEED_ID}&encoding=base64&parsed=false`,
      `https://pyth.dourolabs.app/hermes/v2/updates/price/latest?ids[]=0x${FEED_ID}&encoding=base64&parsed=false`,
    ];
    for (const url of urls) {
      try {
        const r = await fetch(url, { headers: { Authorization: `Bearer ${key}` } });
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
  try {
    const [vaa] = await HERMES.getLatestVaas([FEED_ID]);
    if (vaa) return vaa;
  } catch {
    /* fall through to the raw endpoint */
  }
  const url =
    `https://hermes.pyth.network/v2/updates/price/latest` +
    `?ids[]=${FEED_ID}&encoding=base64&parsed=false`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`hermes http ${res.status}`);
  const data: any = await res.json();
  const vaa = data?.binary?.data?.[0];
  if (!vaa) throw new Error("hermes returned no binary VAA");
  return vaa;
}

/** One atomic crank: post pyth update → kerno instruction → close the
 *  ephemeral price-update account (rent back to the cranker). */
export async function crankWithPyth(
  connection: Connection,
  signer: Keypair,
  buildKernoIx: (priceUpdate: PublicKey) => Promise<TransactionInstruction>,
): Promise<string> {
  const vaa = await fetchBtcVaa();
  // The receiver uses the wallet for building; the crank signs the final
  // transactions itself (see below). Anchor ships no browser-safe Wallet
  // class, so hand it a minimal wallet object bound to the signer.
  const wallet = {
    publicKey: signer.publicKey,
    payer: signer,
    signTransaction: async <T,>(tx: T): Promise<T> => {
      (tx as { sign(signers: Keypair[]): void }).sign([signer]);
      return tx;
    },
    signAllTransactions: async <T,>(txs: T[]): Promise<T[]> => {
      for (const tx of txs) (tx as { sign(signers: Keypair[]): void }).sign([signer]);
      return txs;
    },
  };
  const receiver = new PythSolanaReceiver({
    connection,
    wallet: wallet as any,
  });
  const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: true });
  await builder.addPostPriceUpdates([vaa]);
  await builder.addPriceConsumerInstructions(async (getPriceUpdateAccount) => [
    {
      instruction: await buildKernoIx(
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
    const bh = await connection.getLatestBlockhash("confirmed");
    await connection.confirmTransaction(
      { signature: lastSig, ...bh },
      "confirmed",
    );
  }
  return lastSig;
}

/** Permissionless `open_window` (anyone can poke) — the Pyth OPEN update is
 *  posted atomically via the receiver. */
export async function openWindow(
  program: KernoProgram,
  connection: Connection,
  cranker: Keypair,
  windowId: bigint,
): Promise<string> {
  const market = marketPda(windowId);
  return crankWithPyth(connection, cranker, async (priceUpdate) =>
    program.methods
      .openWindow(new anchor.BN(windowId))
      .accountsStrict({
        crank: cranker.publicKey,
        config: configPda(),
        priceUpdate,
        market,
        pool: poolPda(market),
        poolVault: poolVaultPda(market),
        usdcMint: USDC_MINT,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .instruction(),
  );
}

/** `settle_window` — posts the Pyth CLOSE update + settles the window. */
export async function settleWindow(
  program: KernoProgram,
  connection: Connection,
  cranker: Keypair,
  windowId: bigint,
): Promise<string> {
  const market = marketPda(windowId);
  return crankWithPyth(connection, cranker, async (priceUpdate) =>
    program.methods
      .settleWindow(new anchor.BN(windowId))
      .accountsStrict({
        crank: cranker.publicKey,
        config: configPda(),
        priceUpdate,
        market,
        pool: poolPda(market),
        poolVault: poolVaultPda(market),
        treasury: treasuryPda(),
        usdcMint: USDC_MINT,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction(),
  );
}
