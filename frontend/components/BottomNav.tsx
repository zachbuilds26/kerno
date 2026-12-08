"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FaBitcoinSign, FaChartColumn, FaChartPie } from "react-icons/fa6";

const ITEMS = [
  { href: "/markets", label: "Markets", icon: FaBitcoinSign },
  { href: "/portfolio", label: "Portfolio", icon: FaChartPie },
  { href: "/positions", label: "Positions", icon: FaChartColumn },
] as const;

/** App-only bottom navigation (3 destinations, solid icons). Hidden on /,
 *  where the only action is Launch app. */
export default function BottomNav() {
  const pathname = usePathname();
  if (pathname === "/" || pathname === "/docs") return null;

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
              <Icon size={20} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

