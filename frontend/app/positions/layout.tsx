import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Positions | Kerno" };

export default function PositionsLayout({ children }: { children: ReactNode }) {
  return children;
}
