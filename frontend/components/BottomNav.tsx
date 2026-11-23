"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartNoAxesColumn, ChartPie, TrendingUp, Trophy } from "lucide-react";

const ITEMS = [
  { href: "/trade", label: "Markets", icon: TrendingUp },
  { href: "/leaderboard", label: "Leaders", icon: Trophy },
  { href: "/portfolio", label: "Portfolio", icon: ChartPie },
  { href: "/positions", label: "Positions", icon: ChartNoAxesColumn },
] as const;

/** App-only bottom navigation (4 destinations, solid icons). Hidden on /,
 *  where the only action is Launch app. */
export default function BottomNav() {
  const pathname = usePathname();
  if (pathname === "/") return null;

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");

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
              <Icon
                size={20}
                strokeWidth={2.6}
                fill="currentColor"
                fillOpacity={active ? 0.3 : 0.16}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
