import Link from "next/link";
import HeroBackdrop from "@/components/HeroBackdrop";
import PoweredBy from "@/components/PoweredBy";

export default function HomePage() {
  return (
    <>
      <div className="landing-hero">
        <HeroBackdrop />
        <div className="hero-noise" aria-hidden="true" />
        <div className="hero-inner">
          <div className="hero-badge">
            <span className="hero-new">NEW</span>
            <span>Live on Solana devnet</span>
          </div>

          <h1 className="hero-title">
            Bitcoin up or down,
            <br />
            every fifteen minutes.
          </h1>

          <p className="hero-sub">
            A 15-minute Bitcoin market on Solana. Pick a side, settle on-chain,
            and start with $100 on the house.
          </p>

          <div className="hero-actions">
            <Link href="/markets" className="hero-btn primary">
              Launch App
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
