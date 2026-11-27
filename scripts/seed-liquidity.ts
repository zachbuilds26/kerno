import fs from "node:fs";
import { Keypair, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  addLiquidity,
  createClient,
  getMarket,
  getPoolInfo,
  marketPda,
  USDC_MINT,
  windowIdNow,
} from "../frontend/lib/kerno";

const AMOUNT = 4_000_000_000_000n; // 4,000,000 USDC, 6 decimals

async function main() {
  const secret = JSON.parse(
    fs.readFileSync(`${process.env.HOME}/.config/solana/id.json`, "utf8"),
  );
  const admin = Keypair.fromSecretKey(Uint8Array.from(secret));
  const { connection, program } = createClient(admin as any);
  const ata = getAssociatedTokenAddressSync(USDC_MINT, admin.publicKey);

  // Top the admin up from its own mint authority so the transfer can succeed.
  const current = await connection.getTokenAccountBalance(ata);
  const have = BigInt(current.value.amount);
  if (have < AMOUNT) {
    const ix = createMintToInstruction(
      USDC_MINT,
      ata,
      admin.publicKey,
      AMOUNT - have,
    );
    const sig = await sendAndConfirmTransaction(
      connection,
      new Transaction().add(ix),
      [admin],
    );
    console.log(`minted ${Number(AMOUNT - have) / 1e6} USDC → ${sig.slice(0, 12)}`);
  }

  const windowId = windowIdNow();
  const market = marketPda(windowId);
  const mk = await getMarket(program, market);
  if (!mk || mk.status !== "open") {
    console.log(`window ${windowId} is ${mk?.status ?? "missing"} — waiting for an open round`);
    process.exit(1);
  }

  const sig = await addLiquidity(
    program,
    connection,
    admin as any,
    market,
    AMOUNT,
    null,
  );
  const pool = await getPoolInfo(program, market);
  console.log(
    `seeded window=${windowId.toString()} amount=${Number(AMOUNT) / 1e6} reserve=${pool ? Number(pool.reserve) / 1e6 : "?"} sig=${sig.slice(0, 12)}`,
  );
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
