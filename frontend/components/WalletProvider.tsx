"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  connectWallet,
  getProvider,
  listWallets,
  type ConnectedWallet,
  type WalletOption,
} from "@/lib/walletConnect";
import { addActivity } from "@/lib/activity";

type Ctx = {
  wallet: ConnectedWallet | null;
  connecting: boolean;
  available: boolean;
  wallets: WalletOption[];
  connect: () => Promise<void>;
  connectWith: (id: string) => Promise<void>;
  disconnect: () => Promise<void>;
  welcomeOpen: boolean;
  welcomeVersion: number;
  closeWelcome: () => void;
};

const WalletContext = createContext<Ctx>({
  wallet: null,
  connecting: false,
  available: false,
  wallets: [],
  connect: async () => {},
  connectWith: async () => {},
  disconnect: async () => {},
  welcomeOpen: false,
  welcomeVersion: 0,
  closeWelcome: () => {},
});

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [available, setAvailable] = useState(false);
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [welcomeVersion, setWelcomeVersion] = useState(0);

  // One-time $100 devnet USDC gift, minted server-side on first connect.
  const maybeWelcome = useCallback(async (address: string) => {
    try {
      const res = await fetch("/api/welcome", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: address }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        firstTime?: boolean;
        signature?: string;
        from?: string;
      };
      if (data.firstTime) {
        setWelcomeOpen(true);
        setWelcomeVersion((v) => v + 1);
        addActivity({
          type: "deposit",
          amount: 100,
          signature: data.signature,
          from: data.from,
        });
      }
    } catch {
      /* devnet gift is best-effort — never block connecting */
    }
  }, []);

  const closeWelcome = useCallback(() => setWelcomeOpen(false), []);

  useEffect(() => {
    let alive = true;
    setAvailable(!!getProvider());
    setWallets(listWallets());
    // Silent reconnect if the user already approved this site. A user
    // clicking Connect while this runs wins: both paths set the same state.
    connectWallet(true)
      .then((w) => {
        if (alive && w) {
          setWallet(w);
          void maybeWelcome(w.publicKey.toBase58());
        }
      })
      .catch(() => {});

    const provider = getProvider();
    const onAccountChanged = () => {
      // The provider's public key changed — drop stale user-scoped data.
      setWallet(null);
    };
    const onDisconnect = () => setWallet(null);
    provider?.on?.("accountChanged", onAccountChanged);
    provider?.on?.("disconnect", onDisconnect);

    return () => {
      alive = false;
      provider?.off?.("accountChanged", onAccountChanged);
      provider?.off?.("disconnect", onDisconnect);
    };
  }, [maybeWelcome]);

  const connect = useCallback(async () => {
    if (!getProvider()) {
      window.alert("Install Phantom, Solflare, Backpack or Magic Eden to connect a wallet on devnet.");
      return;
    }
    setConnecting(true);
    try {
      const w = await connectWallet(false);
      if (w) {
        setWallet(w);
        void maybeWelcome(w.publicKey.toBase58());
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (/reject|denied|cancel/i.test(message)) {
        window.alert("Connection request cancelled.");
      } else {
        window.alert(`Could not connect wallet: ${message}`);
      }
    } finally {
      setConnecting(false);
    }
  }, []);

  const connectWith = useCallback(async (id: string) => {
    const option = listWallets().find((w) => w.id === id);
    if (!option) throw new Error("Wallet not found on this device");
    setConnecting(true);
    try {
      const w = await connectWallet(false, option.provider);
      if (w) {
        setWallet(w);
        void maybeWelcome(w.publicKey.toBase58());
      }
    } finally {
      setConnecting(false);
    }
  }, []);

  const disconnect = useCallback(async () => {
    try {
      await wallet?.disconnect();
    } finally {
      setWallet(null);
    }
  }, [wallet]);

  const value = useMemo(
    () => ({
      wallet,
      connecting,
      available,
      wallets,
      connect,
      connectWith,
      disconnect,
      welcomeOpen,
      welcomeVersion,
      closeWelcome,
    }),
    [
      wallet,
      connecting,
      available,
      wallets,
      connect,
      connectWith,
      disconnect,
      welcomeOpen,
      welcomeVersion,
      closeWelcome,
    ],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  return useContext(WalletContext);
}
