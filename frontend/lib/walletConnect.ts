// Minimal injected-wallet support (Phantom, Solflare, Backpack, Magic Eden). No wallet
// adapter dependencies — we only need connect, publicKey and tx signing.
import { PublicKey } from "@solana/web3.js";

type WalletProvider = {
  publicKey?: { toBase58(): string } | Uint8Array | string;
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{
    publicKey: { toBase58(): string } | Uint8Array | string;
  }>;
  disconnect?: () => Promise<void>;
  on?: (event: string, handler: () => void) => void;
  off?: (event: string, handler: () => void) => void;
  signTransaction: <T>(tx: T) => Promise<T>;
  signAllTransactions?: <T>(txs: T[]) => Promise<T[]>;
};

declare global {
  interface Window {
    solana?: WalletProvider;
    solflare?: WalletProvider;
    backpack?: WalletProvider;
    phantom?: { solana?: WalletProvider } & Partial<WalletProvider>;
    magicEden?: { solana?: WalletProvider } & WalletProvider;
    magicEdenWallet?: { solana?: WalletProvider } & WalletProvider;
  }
}

export type ConnectedWallet = {
  publicKey: PublicKey;
  signTransaction: <T>(tx: T) => Promise<T>;
  signAllTransactions: <T>(txs: T[]) => Promise<T[]>;
  provider: WalletProvider;
  disconnect: () => Promise<void>;
};

function asPublicKey(key: WalletProvider["publicKey"]): PublicKey {
  if (!key) throw new Error("Wallet did not return a public key");
  if (key instanceof Uint8Array) return new PublicKey(key);
  if (typeof key === "string") return new PublicKey(key);
  return new PublicKey(key.toBase58());
}

export function getProvider(): WalletProvider | null {
  if (typeof window === "undefined") return null;
  return (
    window.solana ??
    window.phantom?.solana ??
    (window.phantom as WalletProvider | undefined) ??
    window.solflare ??
    window.backpack ??
    window.magicEden?.solana ??
    window.magicEden ??
    window.magicEdenWallet?.solana ??
    null
  );
}

export function hasWallet(): boolean {
  return !!getProvider();
}

export type WalletOption = { id: string; name: string; provider: WalletProvider };

/** Detected injected Solana wallets, in a stable display order. */
export function listWallets(): WalletOption[] {
  if (typeof window === "undefined") return [];
  const out: WalletOption[] = [];
  const push = (id: string, name: string, provider?: WalletProvider | null) => {
    if (provider && !out.some((o) => o.provider === provider)) {
      out.push({ id, name, provider });
    }
  };
  push("phantom", "Phantom", window.phantom?.solana ?? (window.solana?.isPhantom ? window.solana : null));
  push("solflare", "Solflare", window.solflare);
  push("backpack", "Backpack", window.backpack);
  push(
    "magic-eden",
    "Magic Eden",
    window.magicEden?.solana ?? window.magicEden ?? window.magicEdenWallet?.solana,
  );
  push("solana", "Solana Wallet", window.solana);
  return out;
}

export async function connectWallet(
  onlyIfTrusted = false,
  selected?: WalletProvider,
): Promise<ConnectedWallet | null> {
  const provider = selected ?? getProvider();
  if (!provider) return null;
  try {
    const res = await provider.connect(onlyIfTrusted ? { onlyIfTrusted: true } : undefined);
    const publicKey = asPublicKey(res?.publicKey ?? provider.publicKey);
    return {
      publicKey,
      signTransaction: provider.signTransaction.bind(provider),
      signAllTransactions:
        provider.signAllTransactions?.bind(provider) ??
        (async <T,>(txs: T[]) => {
          const out: T[] = [];
          for (const tx of txs) out.push(await provider.signTransaction(tx));
          return out;
        }),
      provider,
      disconnect: async () => {
        await provider.disconnect?.();
      },
    };
  } catch (e) {
    // Callers need to distinguish "no wallet installed" (null provider) from
    // a user rejection or provider error (throw).
    throw e instanceof Error ? e : new Error("Wallet connection failed");
  }
}
