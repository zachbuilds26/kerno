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
    setAvailable(!!getProvider());
    // Silent reconnect if the user already approved this site.
    connectWallet(true).then((w) => {
      if (w) setWallet(w);
    });
  }, []);

  const connect = useCallback(async () => {
    const w = await connectWallet(false);
    if (w) setWallet(w);
    else window.alert("Install Phantom, Solflare or Backpack to connect a wallet on devnet.");
  }, []);

  const disconnect = useCallback(async () => {
    await wallet?.disconnect();
    setWallet(null);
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
