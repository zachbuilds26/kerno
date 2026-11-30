import HeroBackdrop from "@/components/HeroBackdrop";

const STEPS = [
  {
    n: "01",
    tag: "Every 15 minutes",
    title: "Pick a market.",
    body: "Every BTC market has a strike price and a fixed 15-minute window. One question: above or below at close.",
    img: "/shots/hiw-choose.webp",
    pos: "top",
    w: 480,
    h: 1040,
    alt: "Kerno market screen showing the BTC strike price, live chart and Higher / Lower buttons.",
  },
  {
    n: "02",
    tag: "One tap · instant",
    title: "Take a side.",
    body: "One press and your call is locked in. No order book, no haggling — just up or down before the clock runs out.",
    img: "/shots/hiw-commit.webp",
    pos: "bottom",
    w: 480,
    h: 1040,
    alt: "Kerno order sheet with the Higher side selected, amount and calculated payout.",
  },
  {
    n: "03",
    tag: "Pays out on the price",
    title: "Settle on-chain.",
    body: "When the clock hits zero, the final price decides it automatically. Call it right and you get paid; call it wrong and your stake is gone. No waiting on anyone.",
    img: "/shots/hiw-settle.webp",
    pos: "top",
    w: 480,
    h: 578,
    alt: "Kerno round results showing settled BTC windows and which side won.",
  },
];

export default function HowItWorks() {
  return (
    <section className="hiw" aria-labelledby="hiw-title">
      <div className="hiw-inner">
        <div className="hiw-head">
          <p className="hiw-eyebrow">
            <span className="hiw-dot" aria-hidden="true" />
            How it works
          </p>
          <h2 id="hiw-title" className="hiw-title">
            Three steps.
            <br />
            <span>Before the clock runs out.</span>
          </h2>
        </div>

        <div className="hiw-grid">
          {STEPS.map((step) => (
            <article className="hiw-card" key={step.n}>
              <div className="hiw-visual">
                <HeroBackdrop variant="card" />
                <div className="hiw-veil" aria-hidden="true" />
                <div className={`hiw-screen pos-${step.pos}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={step.img} alt={step.alt} width={step.w} height={step.h} loading="lazy" />
                </div>
              </div>

              <div className="hiw-copy">
                <div className="hiw-meta">
                  <span className="hiw-step">{step.n}</span>
                  <span className="hiw-tag">{step.tag}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
