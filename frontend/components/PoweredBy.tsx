// Infrastructure marquee below the hero. Two opposing rows of wordmarks,
// duplicated so the CSS loop is seamless.
type Logo = { name: string; src?: string };

const ROW_A: Logo[] = [
  { name: "Solana", src: "/logos/solana.svg" },
  { name: "Pyth", src: "/logos/pyth.png" },
];

const ROW_B: Logo[] = [
  { name: "CoinGecko", src: "/logos/coingecko.png" },
  { name: "OrbitFlare" },
];

function Row({ logos, reverse = false }: { logos: Logo[]; reverse?: boolean }) {
  return (
    <div className={`logo-row${reverse ? " reverse" : ""}`}>
      <div className="logo-track">
        {[0, 1].map((copy) => (
          <div className="logo-group" key={copy} aria-hidden={copy === 1}>
            {logos.map((logo) => (
              <span className="logo-item" key={logo.name}>
                {logo.src && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logo.src} alt="" height={18} />
                )}
                <span>{logo.name}</span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PoweredBy() {
  return (
    <section className="powered" aria-label="Powered by">
      <p className="powered-label">Powered by</p>
      <Row logos={ROW_A} />
      <Row logos={ROW_B} reverse />
    </section>
  );
}
