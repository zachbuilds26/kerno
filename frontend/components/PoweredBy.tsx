// Single-row infrastructure marquee below the hero. The second copy exists
// only so the mobile loop is seamless; it is hidden on desktop.
const LOGOS = [
  { name: "Solana", src: "/logos/solana.svg" },
  { name: "Pyth", src: "/logos/pyth.png" },
  { name: "CoinMarketCap", src: "/logos/coinmarketcap.svg" },
  { name: "OrbitFlare", src: "/logos/orbitflare.svg" },
];

export default function PoweredBy() {
  return (
    <section className="powered" aria-label="Powered by">
      <p className="powered-label">Powered by</p>
      <div className="logo-row">
        <div className="logo-track">
          {[0, 1].map((copy) => (
            <div className="logo-group" key={copy} aria-hidden={copy === 1}>
              {LOGOS.map((logo) => (
                <span className="logo-item" key={logo.name}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logo.src} alt="" height={22} />
                  <span>{logo.name}</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
