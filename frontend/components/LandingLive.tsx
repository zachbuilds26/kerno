"use client";

import { useEffect, useMemo, useState } from "react";
import {
  createClient,
  getMarket,
  marketPda,
  windowIdNow,
} from "@/lib/kerno";

/** The same live dot the markets page shows, reflected on the landing page. */
export default function LandingLive() {
  const { program } = useMemo(() => createClient(), []);
  const [live, setLive] = useState(false);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const info = await getMarket(program, marketPda(windowIdNow()));
        if (active) setLive(!!info && info.isOpen);
      } catch {
        if (active) setLive(false);
      }
    };
    void check();
    const iv = setInterval(() => void check(), 15_000);
    return () => {
      active = false;
      clearInterval(iv);
    };
  }, [program]);

  if (!live) {
    return (
      <span className="hero-live-off">
        <span aria-hidden="true" />
        Live on Solana Devnet
      </span>
    );
  }

  return <span className="pill-live">Live on Solana Devnet</span>;
}
