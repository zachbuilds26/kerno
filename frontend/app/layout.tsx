import type { Metadata, Viewport } from "next";
import {
  Instrument_Serif,
  Inter,
  JetBrains_Mono,
  Onest,
  Outfit,
} from "next/font/google";
import "./globals.css";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import BottomNav from "@/components/BottomNav";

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

// Outfit is the display face from the Veyl project — used for all large
// headings and numbers across Kerno.
const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  weight: ["400", "500", "600", "700", "800", "900"],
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

export const metadata: Metadata = {
  title: "Kerno — Bitcoin, every quarter hour",
  description:
    "Kerno is a 15-minute Bitcoin up/down market on Solana. Pick a side, the Pyth close settles it, and Kerno pays the gas — you pay $0 SOL.",
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "Kerno",
    title: "Kerno — Bitcoin, every quarter hour",
    description:
      "15-minute Bitcoin up/down markets on Solana. Gasless, self-custodial, settled on-chain.",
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
      className={`${inter.variable} ${onest.variable} ${outfit.variable} ${jetbrains.variable} ${instrument.variable}`}
    >
      <body>
        <SiteHeader />
        <main>{children}</main>
        <SiteFooter />
        <BottomNav />
      </body>
    </html>
  );
}
