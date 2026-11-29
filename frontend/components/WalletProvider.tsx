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
  type ConnectedWallet,
} from "@/lib/walletConnect";

type Ctx = {
  wallet: ConnectedWallet | null;
  connecting: boolean;
  available: boolean;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
};

const WalletContext = createContext<Ctx>({
  wallet: null,
  connecting: false,
  available: false,
  connect: async () => {},
  disconnect: async () => {},
});

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    let alive = true;
    setAvailable(!!getProvider());
    // Silent reconnect if the user already approved this site. A user
    // clicking Connect while this runs wins: both paths set the same state.
    connectWallet(true)
      .then((w) => {
        if (alive && w) setWallet(w);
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
  }, []);

  const connect = useCallback(async () => {
    if (!getProvider()) {
      window.alert("Install Phantom, Solflare or Backpack to connect a wallet on devnet.");
      return;
    }
    setConnecting(true);
    try {
      const w = await connectWallet(false);
      if (w) setWallet(w);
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

  const disconnect = useCallback(async () => {
    try {
      await wallet?.disconnect();
    } finally {
      setWallet(null);
    }
  }, [wallet]);

  const value = useMemo(
    () => ({ wallet, connecting, available, connect, disconnect }),
    [wallet, connecting, available, connect, disconnect],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  return useContext(WalletContext);
}
