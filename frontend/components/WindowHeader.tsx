// Market head — status, window and strike. The clock lives once, in the
// chart header, so the page never repeats the same countdown.
import { formatBtc, windowStartOf, type MarketInfo } from "@/lib/kerno";

export default function WindowHeader({
  info,
  phase,
}: {
  info: MarketInfo;
  phase?: string;
}) {
  const settled = info.status !== "open";
  const strike = info.openPrice > 0n ? formatBtc(info.openPrice, info.openExp) : null;
  const question = strike ? `above or below ${strike}?` : "up or down?";

  const fmt = (epoch: number) =>
    new Date(epoch * 1000).toLocaleTimeString("en-GB", {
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
            <span className={phase === "Settling" ? "badge" : "pill-live"}>
              {phase ?? "Live round"}
            </span>
          )}
          <span className="rule" />
          Window {info.windowId.toString()}
        </div>

        <h1 className="market-question">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/btc-mark.svg" alt="" width={28} height={28} />
          <span>
            Bitcoin <em>{question}</em>
          </span>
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
            Strike · {strike ?? "pending"}
          </span>
        </div>
      </div>
    </div>
  );
}
