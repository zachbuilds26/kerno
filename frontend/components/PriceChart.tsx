"use client";

// Smooth animated BTC/USD line chart in the Kerno brand colour.
// No charting dependency: plain SVG with Catmull-Rom smoothing.
import { useEffect, useMemo, useRef, useState } from "react";

const ORANGE = "#ed6332";

type Point = { time: number; value: number };

function smoothPath(pts: { x: number; y: number }[]): string {
  if (!pts.length) return "";
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

export default function PriceChart({
  strike,
  price,
}: {
  strike?: number | null;
  price?: number | null;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(760);
  const [points, setPoints] = useState<Point[]>([]);
  const [display, setDisplay] = useState<Point[]>([]);
  const displayRef = useRef<Point[]>([]);
  const lastTime = useRef(0);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth || 760);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch("/api/btc-candles", {
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        });
        const data = await r.json();
        if (!alive || !Array.isArray(data.candles)) return;
        const next: Point[] = data.candles
          .filter((c: any) => Number.isFinite(Number(c.close)))
          .map((c: any) => ({ time: c.time, value: Number(c.close) }))
          .slice(-90);
        if (next.length) {
          lastTime.current = next[next.length - 1].time;
          setPoints(next);
        }
      } catch {
        /* live price will seed the chart */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (price == null || !Number.isFinite(price) || price <= 0) return;
    const bucket = Math.floor(Date.now() / 1000 / 15) * 15;
    setPoints((prev) => {
      const next = prev.slice();
      const last = next[next.length - 1];
      if (last && bucket <= last.time && bucket - last.time < 60) {
        next[next.length - 1] = { ...last, value: price };
      } else if (!last || bucket > last.time) {
        next.push({ time: bucket, value: price });
      }
      return next.slice(-90);
    });
    lastTime.current = bucket;
  }, [price]);

  // Ease between point sets so the line visibly moves up/down with the price.
  useEffect(() => {
    if (!points.length) return;
    const from = displayRef.current;
    if (!from.length || from.length !== points.length) {
      displayRef.current = points;
      setDisplay(points);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 700);
      const eased = 1 - Math.pow(1 - k, 3);
      const next = points.map((p, i) => {
        const prev = from[i] ?? p;
        return { time: p.time, value: prev.value + (p.value - prev.value) * eased };
      });
      displayRef.current = next;
      setDisplay(next);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [points]);

  const height = 320;
  const pad = { top: 18, right: 58, bottom: 28, left: 10 };
  const plotW = Math.max(10, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;

  const model = useMemo(() => {
    if (!display.length) return null;
    const values = display.map((p) => p.value);
    if (strike != null && Number.isFinite(strike)) values.push(strike);
    let min = Math.min(...values);
    let max = Math.max(...values);
    if (max - min < 1) {
      min -= 1;
      max += 1;
    }
    const padY = (max - min) * 0.18;
    min -= padY;
    max += padY;
    const first = display[0].time;
    const last = display[display.length - 1].time;
    const span = Math.max(1, last - first);
    const xy = display.map((p) => ({
      x: pad.left + ((p.time - first) / span) * plotW,
      y: pad.top + ((max - p.value) / (max - min)) * plotH,
    }));
    const ticks = Array.from({ length: 5 }, (_, i) => max - ((max - min) * i) / 4);
    const timeTicks = Array.from({ length: 5 }, (_, i) => {
      const t = first + (span * i) / 4;
      return { x: pad.left + (i / 4) * plotW, time: t };
    });
    return { xy, min, max, ticks, timeTicks, first, last };
  }, [display, strike, plotW, plotH]);

  const d = model ? smoothPath(model.xy) : "";
  const last = model?.xy[model.xy.length - 1];
  const targetY =
    model && strike != null && Number.isFinite(strike)
      ? pad.top + ((model.max - strike) / (model.max - model.min)) * plotH
      : null;

  const label = (n: number) =>
    `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const timeLabel = (t: number) =>
    new Date(t * 1000).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    });

  return (
    <div className="line-chart" ref={wrapRef} aria-label="Live BTC line chart">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img">
        {model?.ticks.map((tick, i) => {
          const y = pad.top + (i / 4) * plotH;
          return (
            <g key={i}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="rgba(244,241,234,0.07)"
                strokeWidth="1"
              />
              <text x={width - pad.right + 8} y={y + 3} className="line-axis">
                {label(tick)}
              </text>
            </g>
          );
        })}

        {targetY != null && (
          <g>
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={targetY}
              y2={targetY}
              stroke="rgba(244,241,234,0.34)"
              strokeWidth="1"
              strokeDasharray="4 5"
            />
            <rect
              x={width - pad.right - 38}
              y={targetY - 9}
              width="38"
              height="18"
              rx="4"
              fill="#16161c"
            />
            <text x={width - pad.right - 30} y={targetY + 4} className="line-target">
              Target
            </text>
          </g>
        )}

        {model && (
          <path
            className="line-path"
            d={d}
            fill="none"
            stroke={ORANGE}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {last && (
          <g className="line-last">
            <circle cx={last.x} cy={last.y} r="9" fill={ORANGE} opacity="0.16" />
            <circle cx={last.x} cy={last.y} r="4" fill={ORANGE} />
          </g>
        )}

        {model?.timeTicks.map((tick, i) => (
          <text
            key={i}
            x={tick.x}
            y={height - 6}
            className="line-axis"
            textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}
          >
            {timeLabel(tick.time)}
          </text>
        ))}
      </svg>
    </div>
  );
}
