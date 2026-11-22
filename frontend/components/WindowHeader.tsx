// Window header — status badge, phase, UTC countdown to window_end.
import { countdownToWindowEnd, MarketInfo, windowStartOf } from "@/lib/kerno";

export default function WindowHeader({ info }: { info: MarketInfo }) {
  const secondsLeft = countdownToWindowEnd(info.windowEnd);
  const isOpen = info.status === "open";
  const phase = isOpen
    ? "OPEN — trading now"
    : info.outcome === "push"
      ? "PUSH — all stakes refunded"
      : info.outcome === "up"
        ? "SETTLED — UP wins"
        : info.outcome === "down"
          ? "SETTLED — DOWN wins"
          : "SETTLED";

  const msLeft = secondsLeft * 1000;
  const hours = Math.floor(msLeft / 3600000);
  const mins = Math.floor((msLeft % 3600000) / 60000);
  const secs = Math.floor((msLeft % 60000) / 1000);
  const countdown =
    hours > 0
      ? `${hours}h ${mins}m ${secs}s`
      : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  const start = new Date(windowStartOf(info.windowId));
  const end = new Date(info.windowEnd * 1000);
  const fmt = (d: Date) =>
    `${d.toISOString().slice(5, 10)} ${d.toISOString().slice(11, 16)}Z`;

  return (
    <header className="panel reveal" style={{ padding: 16, display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
      <span className={`badge ${isOpen ? "open" : ""}`}>{isOpen ? "LIVE" : phase}</span>
      <span className="up" style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
        <span className="label">Window {String(info.windowId)}</span>
        <span className="num" style={{ fontSize: 18 }}>{countdown}</span>
      </span>
      <span className="num muted" style={{ fontSize: 12 }}>
        {fmt(start)} → {fmt(end)} UTC
      </span>
      <span className="muted" style={{ fontSize: 12 }}>
        15-min window · settles on the Pyth BTC/USD close
      </span>
    </header>
  );
}
