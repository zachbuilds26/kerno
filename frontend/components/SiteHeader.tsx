"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  ChartNoAxesColumn,
  ChartPie,
  Menu,
  TrendingUp,
  Trophy,
  Wallet,
  X,
} from "lucide-react";
import { useWallet } from "@/components/WalletProvider";
import WalletPicker from "@/components/WalletPicker";
import { shortAddress } from "@/lib/kerno";

const LINKS = [
  { href: "/trade", label: "Markets", icon: TrendingUp },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { href: "/portfolio", label: "Portfolio", icon: ChartPie },
  { href: "/positions", label: "Positions", icon: ChartNoAxesColumn },
] as const;

export default function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const isLanding = pathname === "/";
  const { wallet, disconnect } = useWallet();

  const connectButton = wallet ? (
    <button
      type="button"
      className="btn-launch btn-connect"
      onClick={disconnect}
      title="Disconnect wallet"
    >
      <Wallet size={13} strokeWidth={2.4} /> {shortAddress(wallet.publicKey.toBase58(), 4, 4)}
    </button>
  ) : (
    <button
      type="button"
      className="btn-launch btn-connect"
      onClick={() => setPickerOpen(true)}
    >
      <Wallet size={13} strokeWidth={2.4} /> Connect
    </button>
  );

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const isActive = (href: string) =>
    pathname === href || (href !== "/" && pathname.startsWith(href + "/"));

  return (
    <>
      <header className="site-header">
        <div className="shell header-inner">
          <Link href="/" className="brand" aria-label="Kerno home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/kerno-header.png"
              alt="Kerno"
              width={101}
              height={26}
              style={{ display: "block", height: 26, width: "auto", filter: "brightness(1.35)" }}
            />
          </Link>

          {/* App navigation only — the landing page is a clean entry point. */}
          {!isLanding && (
            <nav className="nav-links" aria-label="Primary">
              {LINKS.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className={`nav-link${isActive(l.href) ? " active" : ""}`}
                >
                  {l.label}
                </Link>
              ))}
            </nav>
          )}

          <div className="header-right">
              {isLanding ? (
                <Link href="/trade" className="btn-launch">
                  Launch app <ArrowUpRight size={13} strokeWidth={2.5} />
                </Link>
              ) : (
                connectButton
              )}

              {!isLanding && (
                <button
                  type="button"
                  className="burger"
                  aria-label="Open menu"
                  aria-expanded={open}
                  aria-controls="mobile-nav"
                  onClick={() => setOpen(true)}
                >
                  <Menu size={20} />
                </button>
              )}
            </div>
        </div>
      </header>

      <div
        className={`drawer-scrim${open ? " open" : ""}`}
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />
      <aside
        id="mobile-nav"
        className={`drawer${open ? " open" : ""}`}
        aria-hidden={!open}
      >
        <div className="drawer-top">
          <Link href="/" className="brand" aria-label="Kerno home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/kerno-header.png"
              alt="Kerno"
              width={101}
              height={26}
              style={{ display: "block", height: 26, width: "auto", filter: "brightness(1.35)" }}
            />
          </Link>
          <button
            type="button"
            className="burger"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
            style={{ display: "inline-flex" }}
          >
            <X size={18} />
          </button>
        </div>

        {LINKS.map((l) => {
          const Icon = l.icon;
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`drawer-link${isActive(l.href) ? " active" : ""}`}
              onClick={() => setOpen(false)}
            >
              <Icon size={17} strokeWidth={2.4} fill="currentColor" fillOpacity={0.18} />
              {l.label}
              <ArrowUpRight className="arr" size={14} strokeWidth={2.2} />
            </Link>
          );
        })}

        <div className="drawer-foot">
          <div
            className="btn-primary"
            style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: 8,
              height: 44,
              cursor: "pointer",
            }}
            onClick={() => {
              if (wallet) disconnect();
              else {
                setOpen(false);
                setPickerOpen(true);
              }
            }}
          >
            <Wallet size={14} /> {wallet ? "Disconnect" : "Connect"}
          </div>
          <p className="mini">
            Devnet preview · gas sponsored · USDC only. Not financial advice.
          </p>
        </div>
      </aside>

      <WalletPicker open={pickerOpen} onClose={() => setPickerOpen(false)} />
    </>
  );
}
