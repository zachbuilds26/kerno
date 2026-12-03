// Place ten $120 devnet bets on the current round from ten fresh wallets.
// Admin mints the test USDC (it holds mint authority); the sponsor keypair
// pays all network fees, so the bettors need exactly $0 SOL.
import fs from "node:fs";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  buy,
  confirmSignature,
  countdownToWindowEnd,
  createClient,
  getMarket,
  marketPda,
  USDC_MINT,
  windowIdNow,
  type Side,
} from "../frontend/lib/kerno";

const STAKE = 120_000_000n; // 120 USDC, 6 decimals
const COUNT = 10;

function load(path: string): Keypair {
  return Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(fs.readFileSync(path, "utf8"))),
  );
}

async function main() {
  const home = process.env.HOME ?? process.env.USERPROFILE ?? "";
  const admin = load(`${home}/.config/solana/id.json`);
  // The sponsor keypair is empty on devnet, so the admin funds this test run.
  const sponsor = admin;
  const { connection, program } = createClient(admin as any);

  const windowId = windowIdNow();
  const market = marketPda(windowId);
  const info = await getMarket(program, market);
  if (!info || info.status !== "open") {
    console.log(`window ${windowId} is ${info?.status ?? "missing"} — no open round`);
    process.exit(1);
  }
  const left = countdownToWindowEnd(info.windowEnd);
  if (left < 90) {
    console.log(`only ${left}s left — skipping to avoid a late-window fill`);
    process.exit(1);
  }
  console.log(`window ${windowId} open, ${left}s left, staking ${COUNT} × 120 USDC`);

  for (let i = 0; i < COUNT; i++) {
    const user = Keypair.generate();
    const ata = getAssociatedTokenAddressSync(USDC_MINT, user.publicKey);
    const side: Side = i % 2 === 0 ? "up" : "down";

    // Create the bettor's USDC account and mint 120 test USDC into it.
    const fundTx = new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(
        sponsor.publicKey,
        ata,
        user.publicKey,
        USDC_MINT,
      ),
      createMintToInstruction(USDC_MINT, ata, admin.publicKey, STAKE),
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: user.publicKey,
        lamports: 0.01 * LAMPORTS_PER_SOL,
      }),
    );
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    fundTx.feePayer = sponsor.publicKey;
    fundTx.recentBlockhash = blockhash;
    fundTx.sign(admin, sponsor);
    const fundSig = await connection.sendRawTransaction(fundTx.serialize());
    await confirmSignature(connection, fundSig);

    const sig = await buy(
      program,
      connection,
      user as any,
      market,
      side,
      STAKE,
      sponsor,
    );
    console.log(
      `${i + 1}/${COUNT} ${user.publicKey.toBase58().slice(0, 8)}… ${side.padEnd(4)} $120 sig=${sig.slice(0, 12)}`,
    );
  }
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
