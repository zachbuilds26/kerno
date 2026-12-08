"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChartNoAxesColumn,
  ChartPie,
  ChevronDown,
  CircleArrowUpLeftExit,
  Copy,
  TrendingUp,
} from "lucide-react";
import { FaWallet } from "react-icons/fa6";
import Brand, { BrandMark } from "@/components/Brand";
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
  const accountRef = useRef<HTMLDivElement>(null);
  const isLanding = pathname === "/";
  const isDocs = pathname === "/docs";
  const { wallet, disconnect } = useWallet();

  useEffect(() => {
    setAccountOpen(false);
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
              <span className="brand-mark">
                <BrandMark size={30} />
                {!isDocs && <span className="brand-devnet">devnet</span>}
              </span>
              {isDocs && <span>KERNO</span>}
            </Link>
          )}

          {isLanding && (
            <div className="lp-header-right">
              <Link href="/markets" className="hero-btn primary lp-header-launch">
                Launch App
              </Link>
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
                  aria-label="Wallet menu"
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
                <FaWallet size={12} aria-hidden="true" /> Connect
              </button>
            )}
          </div>
          )}
        </div>
      </header>

      <WalletPicker open={pickerOpen} onClose={() => setPickerOpen(false)} />
    </>
  );
}
