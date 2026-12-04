import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import HeroBackdrop from "@/components/HeroBackdrop";
import LandingLive from "@/components/LandingLive";
import PoweredBy from "@/components/PoweredBy";

export default function HomePage() {
  return (
    <>
      <div className="landing-hero">
        <HeroBackdrop />
        <div className="hero-noise" aria-hidden="true" />
        <div className="hero-inner">
          <LandingLive />

          <h1 className="hero-title">
            Bitcoin outcome market
            <br />
            <span className="dim">that settles in</span> <em>minutes.</em>
          </h1>

          <p className="hero-sub">
            A 15-minute Bitcoin market on Solana. Pick a side, settle on-chain,
            and start with <em>$100</em> on the house.
          </p>

          <div className="hero-actions">
            <Link href="/markets" className="hero-btn primary">
              Launch App <ArrowUpRight size={15} strokeWidth={2.4} />
            </Link>
            <Link href="/docs" className="hero-btn secondary">
              View Docs
            </Link>
          </div>
        </div>

        <div className="hero-powered">
          <PoweredBy />
        </div>
      </div>
    </>
  );
}
