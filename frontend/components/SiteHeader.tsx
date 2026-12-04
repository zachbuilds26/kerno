"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  BookOpen,
  ChartNoAxesColumn,
  ChartPie,
  ChevronDown,
  CircleArrowUpLeftExit,
  Copy,
  LayoutGrid,
  Menu,
  Send,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import Brand, { BrandMark, BrandWordmark } from "@/components/Brand";
import { useWallet } from "@/components/WalletProvider";
import WalletPicker from "@/components/WalletPicker";
import { shortAddress } from "@/lib/kerno";

const LINKS = [
  { href: "/markets", label: "Markets", icon: TrendingUp },
  { href: "/portfolio", label: "Portfolio", icon: ChartPie },
  { href: "/positions", label: "Positions", icon: ChartNoAxesColumn },
] as const;

export default function SiteHeader() {
  const pathname = usePathname();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const isLanding = pathname === "/";
  const isDocs = pathname === "/docs";
  const { wallet, disconnect } = useWallet();

  useEffect(() => {
    setAccountOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!accountOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (!accountRef.current?.contains(e.target as Node)) setAccountOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [accountOpen]);

  const address = wallet?.publicKey.toBase58() ?? "";
  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard may be blocked in an insecure context */
    }
    setAccountOpen(false);
  };

  const isActive = (href: string) =>
    pathname === href || (href !== "/" && pathname.startsWith(href + "/"));

  return (
    <>
      <header
        className={`site-header${isLanding ? " is-landing" : ""}${
          isDocs ? " is-docs" : ""
        }`}
      >
        <div className="shell header-inner">
          {isLanding ? (
            <Brand />
          ) : (
            <Link href="/" className="brand" aria-label="Kerno home">
              {isDocs ? <BrandWordmark /> : <BrandMark size={30} />}
            </Link>
          )}

          {isLanding && (
            <div className="lp-header-right">
              <Link href="/markets" className="hero-btn primary lp-header-launch">
                Launch App <ArrowUpRight size={15} strokeWidth={2.4} />
              </Link>
              <button
                type="button"
                className="lp-menu-btn"
                aria-label="Open menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(true)}
              >
                <Menu size={19} strokeWidth={2.2} />
              </button>
            </div>
          )}

          {!isLanding && !isDocs && (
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

          {!isLanding && !isDocs && (
          <div className="header-right">
            {wallet ? (
              <div className="account-wrap" ref={accountRef}>
                <button
                  type="button"
                  className="btn-launch btn-connect account-pill"
                  aria-expanded={accountOpen}
                  onClick={() => setAccountOpen((v) => !v)}
                >
                  {shortAddress(address, 4, 4)}
                  <ChevronDown size={13} strokeWidth={2.4} />
                </button>
                {accountOpen && (
                  <div className="account-menu" role="menu">
                    <button type="button" role="menuitem" onClick={copyAddress}>
                      <Copy size={14} /> {copied ? "Copied" : "Copy address"}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="danger"
                      onClick={() => {
                        setAccountOpen(false);
                        void disconnect();
                      }}
                    >
                      <CircleArrowUpLeftExit size={14} /> Disconnect
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                className="btn-launch btn-connect"
                onClick={() => setPickerOpen(true)}
              >
                <Wallet size={13} strokeWidth={2.4} /> Connect
              </button>
            )}
          </div>
          )}
        </div>
      </header>

      {isLanding && menuOpen && (
        <div
          className="lp-menu-scrim"
          onClick={() => setMenuOpen(false)}
          role="presentation"
        >
          <nav
            className="lp-menu-panel"
            aria-label="Site menu"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="lp-menu-top">
              <span>Menu</span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMenuOpen(false)}
              >
                <X size={18} strokeWidth={2.2} />
              </button>
            </div>

            <div className="lp-menu-items">
              <Link href="/" className="lp-menu-item" onClick={() => setMenuOpen(false)}>
                <LayoutGrid size={17} strokeWidth={1.9} /> Home
              </Link>
              <Link href="/markets" className="lp-menu-item" onClick={() => setMenuOpen(false)}>
                <TrendingUp size={17} strokeWidth={1.9} /> Markets
              </Link>
              <Link href="/portfolio" className="lp-menu-item" onClick={() => setMenuOpen(false)}>
                <ChartPie size={17} strokeWidth={1.9} /> Portfolio
              </Link>
              <Link href="/positions" className="lp-menu-item" onClick={() => setMenuOpen(false)}>
                <ChartNoAxesColumn size={17} strokeWidth={1.9} /> Positions
              </Link>
              <Link href="/docs" className="lp-menu-item" onClick={() => setMenuOpen(false)}>
                <BookOpen size={17} strokeWidth={1.9} /> Docs
              </Link>
            </div>

            <div className="lp-menu-divider" />

            <div className="lp-menu-social">
              <a href="#" aria-label="X (Twitter)" onClick={() => setMenuOpen(false)}>
                <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
                </svg>
              </a>
              <a href="#" aria-label="Telegram" onClick={() => setMenuOpen(false)}>
                <Send size={17} strokeWidth={1.9} />
              </a>
            </div>
          </nav>
        </div>
      )}

      <WalletPicker open={pickerOpen} onClose={() => setPickerOpen(false)} />
    </>
  );
}
