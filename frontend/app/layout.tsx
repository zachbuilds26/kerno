import type { Metadata, Viewport } from "next";
import {
  Hedvig_Letters_Serif,
  Instrument_Serif,
  Inter,
  JetBrains_Mono,
  Josefin_Sans,
  Onest,
} from "next/font/google";
import "./globals.css";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import BottomNav from "@/components/BottomNav";
import { WalletProvider } from "@/components/WalletProvider";
import WelcomeBonus from "@/components/WelcomeBonus";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  weight: ["400", "500", "600"],
});

const onest = Onest({
  subsets: ["latin"],
  variable: "--font-onest",
  weight: ["400", "500", "600", "700", "800"],
});

// Josefin Sans is the display face for headings and large numbers.
const josefin = Josefin_Sans({
  subsets: ["latin"],
  variable: "--font-josefin",
  weight: ["400", "500", "600", "700"],
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  weight: ["400", "500", "700"],
});

const instrument = Instrument_Serif({
  subsets: ["latin"],
  variable: "--font-instrument",
  weight: ["400"],
  style: ["italic"],
});

// The price face used on Arcus for BTC values: serif with lining numerals.
const hedvig = Hedvig_Letters_Serif({
  subsets: ["latin"],
  variable: "--font-hedvig",
  weight: ["400"],
});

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
      className={`${inter.variable} ${onest.variable} ${josefin.variable} ${jetbrains.variable} ${instrument.variable} ${hedvig.variable}`}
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

