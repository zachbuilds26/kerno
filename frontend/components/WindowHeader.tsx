// Market head — the one live Bitcoin round: status, strike, and the clock.
import {
  countdownToWindowEnd,
  formatBtc,
  MarketInfo,
  windowStartOf,
} from "@/lib/kerno";

export default function WindowHeader({ info }: { info: MarketInfo }) {
  const secondsLeft = countdownToWindowEnd(info.windowEnd);
  const settled = info.status !== "open";

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const countdown = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  const fmt = (epoch: number) =>
    new Date(epoch * 1000)
      .toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
      });

  const outcomeBadge =
    info.outcome === "up"
      ? { cls: "settled-up", text: "Up wins" }
      : info.outcome === "down"
        ? { cls: "settled-down", text: "Down wins" }
        : info.outcome === "push"
          ? { cls: "", text: "Push · refunded" }
          : { cls: "", text: "Settling" };

  return (
    <div className="market-head">
      <div className="market-head-l">
        <div className="eyebrow">
          {settled ? (
            <span className="badge">Round closed</span>
          ) : (
            <span className="pill-live">Live round</span>
          )}
          <span className="rule" />
          Window {info.windowId.toString()}
        </div>

        <h1>
          Bitcoin <em>up or down?</em>
        </h1>

        <div className="head-meta">
          {settled ? (
            <span className={`badge ${outcomeBadge.cls}`}>{outcomeBadge.text}</span>
          ) : (
            <span className="badge open">Open for calls</span>
          )}
          <span className="badge">
            {fmt(windowStartOf(info.windowId))} → {fmt(info.windowEnd)} UTC
          </span>
          <span className="badge">
            Strike · {formatBtc(info.openPrice, info.openExp)}
          </span>
        </div>
      </div>

      <div className="market-net">
        <b>Solana · devnet</b>
        <span>Pyth BTC/USD · pull oracle</span>
        <div className="market-count">{countdown}</div>
        <span className="mini">
          {settled ? "window settled" : "until the close"}
        </span>
      </div>
    </div>
  );
}
