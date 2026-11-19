#!/usr/bin/env node
/**
 * Generates Solana keypair files in the exact format the Solana CLI expects
 * (JSON array of 64 bytes) — a drop-in replacement for `solana-keygen new`,
 * which is blocked by Application Control policy on this machine.
 *
 * Uses @solana/web3.js v3 (async Keypair API).
 *
 * Usage:
 *   node scripts/gen-keypair.mjs <output-file>     # create if missing, never overwrite
 *   node scripts/gen-keypair.mjs --print <file>    # print the pubkey for an existing file
 *
 * Examples:
 *   node scripts/gen-keypair.mjs target/deploy/kerno-keypair.json
 *   node scripts/gen-keypair.mjs wallets/admin.json
 *   node scripts/gen-keypair.mjs --print wallets/admin.json
 */
import { Keypair } from "@solana/web3.js";
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

async function main() {
  const args = process.argv.slice(2);
  const printMode = args[0] === "--print";
  const file = resolve(printMode ? args[1] : args[0]);

  if (!file || file === resolve("undefined")) {
    console.error("usage: node scripts/gen-keypair.mjs [--print] <output-file>");
    process.exit(1);
  }

  if (printMode) {
    if (!existsSync(file)) {
      console.error(`not found: ${file}`);
      process.exit(1);
    }
    const secret = Uint8Array.from(JSON.parse(readFileSync(file, "utf8")));
    const kp = await Keypair.fromSecretKey(secret);
    console.log(kp.publicKey.toBase58());
    return;
  }

  if (existsSync(file)) {
    const secret = Uint8Array.from(JSON.parse(readFileSync(file, "utf8")));
    const kp = await Keypair.fromSecretKey(secret);
    console.log(`already exists (won't overwrite): ${file}`);
    console.log(kp.publicKey.toBase58());
    return;
  }

  mkdirSync(dirname(file), { recursive: true });
  const kp = await Keypair.generate();
  writeFileSync(file, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  console.log(kp.publicKey.toBase58());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
