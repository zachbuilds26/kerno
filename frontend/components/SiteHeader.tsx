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
import Brand from "@/components/Brand";

const LINKS = [
  { href: "/trade", label: "Markets", icon: TrendingUp },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { href: "/portfolio", label: "Portfolio", icon: ChartPie },
  { href: "/positions", label: "Positions", icon: ChartNoAxesColumn },
] as const;

export default function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const isLanding = pathname === "/";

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
          <Brand />

          {/* App navigation only — the landing page is a clean entry point. */}
          <nav className="nav" aria-label="Primary">
            {!isLanding && (
              <div className="nav-links">
                {LINKS.map((l) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    className={`nav-link${isActive(l.href) ? " active" : ""}`}
                  >
                    {l.label}
                  </Link>
                ))}
              </div>
            )}

            <div className="header-right">
              {isLanding ? (
                <Link href="/trade" className="btn-launch">
                  Launch app <ArrowUpRight size={13} strokeWidth={2.5} />
                </Link>
              ) : (
                <Link
                  href="/portfolio"
                  className="btn-launch"
                  title="Add your devnet keypair"
                >
                  <Wallet size={13} strokeWidth={2.4} /> Connect wallet
                </Link>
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
          </nav>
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
          <Brand />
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
              <span className="arr">↗</span>
            </Link>
          );
        })}

        <div className="drawer-foot">
          <Link
            href="/portfolio"
            className="btn-primary"
            style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: 8,
              height: 44,
            }}
          >
            <Wallet size={14} /> Connect wallet
          </Link>
          <p className="mini">
            Devnet preview · gas sponsored · USDC only. Not financial advice.
          </p>
        </div>
      </aside>
    </>
  );
}
