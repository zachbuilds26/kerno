"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import Brand from "@/components/Brand";

const COLS = [
  {
    idx: "01",
    title: "Product",
    links: [
      ["Markets", "/trade"],
      ["Leaderboard", "/leaderboard"],
      ["Portfolio", "/portfolio"],
      ["Positions", "/positions"],
    ],
  },
  {
    idx: "02",
    title: "Protocol",
    links: [
      ["Liquidity", "/liquidity"],
      ["Round history", "/history"],
      ["How it works", "/#how"],
      ["Program", "https://explorer.solana.com/address/9hYXc9eyzHTMNcMoCX5ejaunJG4qhSRatpQjCyCEpb3m?cluster=devnet"],
    ],
  },
  {
    idx: "03",
    title: "Develop",
    links: [
      ["Pyth BTC/USD", "https://pyth.network/price-feeds/crypto-btc-usd"],
      ["Solana devnet", "https://explorer.solana.com/?cluster=devnet"],
      ["Status", "/history"],
    ],
  },
] as const;

export default function SiteFooter() {
  const pathname = usePathname();
  // The landing page is being rebuilt from scratch — keep only the header.
  if (pathname === "/") return null;
  return (
    <footer className="site-footer">
      <div className="shell">
        <div className="footer-grid">
          <div className="footer-brand">
            <Brand />
            <p>
              Fifteen-minute Bitcoin markets on Solana. One clock, two sides, and
              a price that settles itself. Gas is on us.
            </p>
          </div>

          {COLS.map((col) => (
            <div className="footer-col" key={col.idx}>
              <div className="footer-col-head">
                <span className="idx">{col.idx}</span>
                <span className="ttl">{col.title}</span>
              </div>
              <div className="footer-links">
                {col.links.map(([label, href]) => {
                  const external = href.startsWith("http");
                  return external ? (
                    <a
                      key={label}
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {label}{" "}
                      <ArrowUpRight className="arr" size={12} strokeWidth={2.2} />
                    </a>
                  ) : (
                    <Link key={label} href={href}>
                      {label}{" "}
                      <ArrowUpRight className="arr" size={12} strokeWidth={2.2} />
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="footer-bottom">
          <span>© 2026 Kerno · Built for the Solana hackathon</span>
          <span>Devnet preview · USDC · 15-minute rounds</span>
          <span>The clock is always running</span>
        </div>
      </div>
    </footer>
  );
}
