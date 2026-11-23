"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Layers, TrendingUp, Trophy, Wallet } from "lucide-react";

const ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/trade", label: "Markets", icon: TrendingUp },
  { href: "/leaderboard", label: "Leaders", icon: Trophy },
  { href: "/portfolio", label: "Portfolio", icon: Wallet },
  { href: "/positions", label: "Positions", icon: Layers },
] as const;

/** Fixed bottom navigation, shown on narrow viewports only. */
export default function BottomNav() {
  const pathname = usePathname();

  const isActive = (href: string) =>
    href === "/"
      ? pathname === "/"
      : pathname === href || pathname.startsWith(href + "/");

  return (
    <nav className="bottom-nav" aria-label="Mobile">
      <div className="bottom-nav-inner">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`bottom-link${active ? " active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={18} strokeWidth={active ? 2.2 : 1.6} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
