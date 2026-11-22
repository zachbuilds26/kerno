// Keypair input — accepts the devnet-wallet JSON-array format
// (what wallets/*.json look like: `JSON.parse(readFileSync(...))` → 64
// numbers) or a base64 secret key. Returns null when the input is not a
// valid 64-byte keypair — the caller shows an error state.
import { Keypair } from "@solana/web3.js";

export function parseKeypair(input: string): Keypair | null {
  const s = input.trim();
  if (!s) return null;
  try {
    if (s.startsWith("[")) {
      const arr = JSON.parse(s);
      if (
        !Array.isArray(arr) ||
        arr.length !== 64 ||
        arr.some((n: unknown) => typeof n !== "number" || n < 0 || n > 255)
      ) {
        return null;
      }
      return Keypair.fromSecretKey(new Uint8Array(arr));
    }
    const bin = atob(s.replace(/\s+/g, ""));
    if (bin.length !== 64) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return Keypair.fromSecretKey(bytes);
  } catch {
    return null;
  }
}
