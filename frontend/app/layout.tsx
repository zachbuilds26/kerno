import type { Metadata, Viewport } from "next";
import "./globals.css";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import BottomNav from "@/components/BottomNav";
import { WalletProvider } from "@/components/WalletProvider";
import WelcomeBonus from "@/components/WelcomeBonus";

export const metadata: Metadata = {
  metadataBase: new URL("https://trykerno.xyz"),
  title: "Kerno",
  description:
    "Kerno is a 15-minute Bitcoin up/down market on Solana. Pick a side, the Pyth close settles it, and new wallets start with $100 USDC plus SOL for fees.",
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "Kerno",
    title: "Kerno",
    description:
      "15-minute Bitcoin up/down markets on Solana. Self-custodial, settled on-chain, with $100 for new wallets.",
    images: [
      {
        url: "/og-image.jpg",
        width: 1280,
        height: 426,
        alt: "Kerno — outcome market that settles in minutes.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/og-image.jpg"],
  },
};

export const viewport: Viewport = {
  themeColor: "#070709",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className=""
    >
      <body>
        <WalletProvider>
          <SiteHeader />
          <main>{children}</main>
          <SiteFooter />
          <BottomNav />
          <WelcomeBonus />
        </WalletProvider>
      </body>
    </html>
  );
}

