/** The thin announcement rail above the header — yosuku-style ticker. */
export default function Marquee() {
  const cells = [
    ["KERNO", "BITCOIN ROUNDS, EVERY FIFTEEN MINUTES"],
    ["SOLANA", "SETTLED ON-CHAIN · SELF-CUSTODIAL"],
    ["GAS", "ON US — YOU PAY $0 SOL"],
    ["PYTH", "BTC/USD PULL ORACLE"],
  ] as const;

  const group = (
    <>
      {cells.map(([lbl, val]) => (
        <span className="ticker-cell" key={lbl + val}>
          <span className="lbl">{lbl}</span>
          <span className="sep">/</span>
          <span className="val">{val}</span>
        </span>
      ))}
    </>
  );

  return (
    <div className="ticker" aria-hidden="true">
      <div className="ticker-track">
        {group}
        {group}
        {group}
        {group}
      </div>
    </div>
  );
}
