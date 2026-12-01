"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bitcoin, ChartNoAxesColumn, ChartPie, Search } from "lucide-react";

const ITEMS = [
  { href: "/trade", label: "Markets", icon: Bitcoin },
  { href: "/history?search=1", label: "Search", icon: Search },
  { href: "/portfolio", label: "Portfolio", icon: ChartPie },
  { href: "/positions", label: "Positions", icon: ChartNoAxesColumn },
] as const;

/** App-only bottom navigation (4 destinations, solid icons). Hidden on /,
 *  where the only action is Launch app. */
export default function BottomNav() {
  const pathname = usePathname();
  if (pathname === "/") return null;

  const isActive = (href: string) => {
    const path = href.split("?")[0];
    return pathname === path || pathname.startsWith(path + "/");
  };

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
              <Icon size={22} strokeWidth={3.2} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
