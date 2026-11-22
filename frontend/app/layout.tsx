import type { Metadata } from "next";
import { Fragment_Mono, Inter, Onest } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  weight: ["400", "500", "700", "900"],
});
const onest = Onest({
  subsets: ["latin"],
  variable: "--font-onest",
  weight: ["400", "500", "700"],
});
const fragmentMono = Fragment_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400"],
});

export const metadata: Metadata = {
  title: "Kerno — the market never closes",
  description:
    "Kerno: a 15-minute Bitcoin up/down prediction market on Solana. Verified on-chain, self-custodial, gas-free.",
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "Kerno",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${onest.variable} ${fragmentMono.variable}`}
    >
      <body className="bg-[#09090b] text-[#b0b0b0]">{children}</body>
    </html>
  );
}
