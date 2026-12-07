"use client";

// Live BTC/USD line chart, modelled on predict.fun's canvas chart: a rolling
// time window with a smoothly advancing cursor, straight price segments, a
// dashed target line with a right-side tag, a dashed last-price line and a
// pulsing endpoint, plus a hover crosshair and wheel zoom.
import { useCallback, useEffect, useRef } from "react";

const ORANGE = "#ed6332";
const BASE_WINDOW_MS = 30_000;
const MAX_POINTS = 900; // 15 minutes of 1s points

type Pt = [number, number]; // [unix seconds, price]

const COLORS = {
  grid: "rgba(244, 241, 234, 0.07)",
  axis: "#6c6a63",
  targetLine: "rgba(244, 241, 234, 0.34)",
  tagBg: "#16161c",
  tagText: "#f4f1ea",
  readoutPrice: "#f4f1ea",
  readoutTime: "#6c6a63",
  crosshair: "rgba(244, 241, 234, 0.18)",
};

const fmtPrice = (v: number) =>
  `$${Math.round(v).toLocaleString("en-US")}`;
const fmtPrice2 = (v: number) =>
  `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtTime = (t: number) =>
  new Date(t * 1000).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "UTC",
  });
const fmtDateTime = (t: number) =>
  new Date(t * 1000).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "UTC",
  });

export default function PriceChart({
  strike,
  price,
}: {
  strike?: number | null;
  price?: number | null;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const dataRef = useRef<Pt[]>([]);
  const strikeRef = useRef<number | null>(null);
  const windowRef = useRef(BASE_WINDOW_MS);
  const zoomRef = useRef(0);
  const sizeRef = useRef({ cssW: 0, cssH: 0 });
  const cursorRef = useRef({ time: NaN, drawnAt: 0 });
  const hoverRef = useRef<number | null>(null);
  const fontRef = useRef("monospace");
  const textWidthRef = useRef(0);

  strikeRef.current =
    strike != null && Number.isFinite(strike) ? strike : null;

  const mergePoints = useCallback((incoming: Pt[]) => {
    const byTime = new Map<number, number>();
    for (const [t, v] of dataRef.current) byTime.set(t, v);
    for (const [t, v] of incoming) byTime.set(t, v);
    dataRef.current = [...byTime.entries()]
      .sort((a, b) => a[0] - b[0])
      .slice(-MAX_POINTS);
  }, []);

  // Seed the rolling window with real 1s history so it is full on arrival.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch("/api/btc-candles?interval=1s&limit=240", {
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        });
        const data = await r.json();
        if (!alive || !Array.isArray(data.candles)) return;
        const incoming: Pt[] = data.candles
          .filter((c: { close?: unknown }) => Number.isFinite(Number(c.close)))
          .map((c: { time: number; close: number }) => [
            Number(c.time),
            Number(c.close),
          ]);
        if (incoming.length) mergePoints(incoming);
      } catch {
        /* the live price still seeds the chart */
      }
    })();
    return () => {
      alive = false;
    };
  }, [mergePoints]);

  // Append every live tick; ticks inside the same second replace each other.
  useEffect(() => {
    if (price == null || !Number.isFinite(price) || price <= 0) return;
    const t = Math.floor(Date.now() / 1000);
    const pts = dataRef.current;
    const last = pts[pts.length - 1];
    if (!last || t > last[0]) pts.push([t, price]);
    else if (t === last[0]) pts[pts.length - 1] = [t, price];
    if (pts.length > MAX_POINTS) pts.splice(0, pts.length - MAX_POINTS);
  }, [price]);

  const draw = useCallback(() => {
    const ctx = ctxRef.current;
    const { cssW: W, cssH: H } = sizeRef.current;
    if (!ctx || W === 0 || H === 0) return;
    const now = Date.now();
    ctx.clearRect(0, 0, W, H);

    const windowMs = windowRef.current;
    const windowSec = windowMs / 1000;
    const strikeValue = strikeRef.current;
    const pts = dataRef.current;

    // Right gutter for price labels, bottom gutter for time labels.
    const tEnd = (now + 1000) / 1000;
    const tStart = tEnd - windowSec;
    const plotRight = W - 70;
    const plotBottom = H - 22;
    const plotW = plotRight - 8;
    const plotH = plotBottom - 20;
    if (plotW <= 0 || plotH <= 0) return;

    // The cursor chases the newest data point but always moves forward,
    // which is what makes the line extend smoothly instead of jumping.
    const lastT = pts.length ? pts[pts.length - 1][0] : NaN;
    const cur = cursorRef.current;
    const gap = lastT - cur.time;
    if (Number.isFinite(gap) && gap >= 0 && gap < windowSec) {
      const elapsed = (now - cur.drawnAt) / 1000;
      cur.time += Math.min(gap, Math.max(elapsed, gap * elapsed));
    } else {
      cur.time = lastT;
    }
    cur.drawnAt = now;

    // Visible slice, plus a head point interpolated at the cursor time.
    // The point just before the left cutoff is kept as an anchor so the line
    // always runs off the left edge instead of breaking when it ages out.
    const cutoff = tStart - windowSec * 0.1;
    const vis: Pt[] = [];
    let head: Pt | null = null;
    let prev: Pt | null = null;
    let seeded = false;
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      if (pt[0] > cur.time) {
        if (prev && Number.isFinite(cur.time) && pt[0] > prev[0]) {
          const k = (cur.time - prev[0]) / (pt[0] - prev[0]);
          head = [cur.time, prev[1] + (pt[1] - prev[1]) * k];
        }
        break;
      }
      if (pt[0] >= cutoff && pt[0] <= tEnd) {
        if (!seeded) {
          seeded = true;
          if (prev && prev[0] < cutoff) vis.push(prev);
        }
        vis.push(pt);
      }
      prev = pt;
    }
    if (head) vis.push(head);

    let lo = Infinity;
    let hi = -Infinity;
    for (const [, v] of vis) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (strikeValue != null) {
      if (strikeValue < lo) lo = strikeValue;
      if (strikeValue > hi) hi = strikeValue;
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = 0;
      hi = 1;
    }
    const padY = Math.max((hi - lo) * 0.15, 2e-4 * Math.abs(hi), 0.5);
    const minV = lo - padY;
    const maxV = hi + padY;

    const xOf = (t: number) => 8 + ((t - tStart) / windowSec) * plotW;
    const yOf = (v: number) => 20 + ((maxV - v) / (maxV - minV)) * plotH;
    const font = fontRef.current;

    // Horizontal price grid and right-hand labels.
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    ctx.textBaseline = "middle";
    for (let i = 0; i <= 4; i++) {
      const v = minV + ((maxV - minV) / 4) * i;
      const y = yOf(v);
      ctx.strokeStyle = COLORS.grid;
      ctx.beginPath();
      ctx.moveTo(8, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      ctx.fillStyle = COLORS.axis;
      ctx.font = `11px ${font}`;
      ctx.textAlign = "right";
      ctx.fillText(fmtPrice(v), W - 6, y);
    }

    // Time axis with a step that fits the available width.
    if (!textWidthRef.current) {
      textWidthRef.current = ctx.measureText("00:00:00").width;
    }
    const maxLabels = Math.min(
      8,
      Math.max(2, Math.floor(plotW / (textWidthRef.current + 12))),
    );
    const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900];
    const step =
      steps.find((s) => windowSec / s <= maxLabels) ??
      Math.ceil(windowSec / maxLabels);
    ctx.fillStyle = COLORS.axis;
    ctx.font = `11px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    for (let t = Math.ceil(tStart / step) * step; t <= tEnd; t += step) {
      const x = xOf(t);
      if (x < 7 || x > plotRight + 1) continue;
      ctx.fillText(fmtTime(t), x, H - 7);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(8, 0, plotW, H);
    ctx.clip();

    if (vis.length > 0) {
      ctx.strokeStyle = ORANGE;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(xOf(vis[0][0]), yOf(vis[0][1]));
      for (let i = 1; i < vis.length; i++) {
        ctx.lineTo(xOf(vis[i][0]), yOf(vis[i][1]));
      }
      ctx.stroke();
    }

    if (strikeValue != null) {
      ctx.strokeStyle = COLORS.targetLine;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      const y = yOf(strikeValue);
      ctx.beginPath();
      ctx.moveTo(8, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
    }

    if (vis.length > 0) {
      const last = vis[vis.length - 1];
      const y = yOf(last[1]);
      ctx.strokeStyle = "rgba(237, 99, 50, 0.7)";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(8, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      ctx.setLineDash([]);

      const x = xOf(last[0]);
      const q = (now % 1500) / 1500;
      ctx.fillStyle = `rgba(237, 99, 50, ${0.4 * (1 - q)})`;
      ctx.beginPath();
      ctx.arc(x, y, 4 + 8 * q, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = ORANGE;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
    ctx.setLineDash([]);

    // Target tag on the right axis.
    if (strikeValue != null) {
      const y = yOf(strikeValue);
      ctx.beginPath();
      ctx.moveTo(plotRight, y);
      ctx.lineTo(plotRight + 6, y - 11);
      ctx.lineTo(plotRight + 60, y - 11);
      ctx.quadraticCurveTo(plotRight + 68, y - 11, plotRight + 68, y - 3);
      ctx.lineTo(plotRight + 68, y + 3);
      ctx.quadraticCurveTo(plotRight + 68, y + 11, plotRight + 60, y + 11);
      ctx.lineTo(plotRight + 6, y + 11);
      ctx.closePath();
      ctx.fillStyle = COLORS.tagBg;
      ctx.fill();
      ctx.fillStyle = COLORS.tagText;
      ctx.font = `600 12px ${font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Target", plotRight + 37, y + 1);
    }

    // Hover crosshair with price/time readout.
    const hover = hoverRef.current;
    if (hover != null && vis.length > 0) {
      const first = vis[0];
      const last = vis[vis.length - 1];
      const cx = Math.min(Math.max(hover, 8), Math.max(xOf(last[0]), 8));
      const ht = tStart + ((cx - 8) / plotW) * windowSec;
      let hp: number;
      if (ht <= first[0]) hp = first[1];
      else if (ht >= last[0]) hp = last[1];
      else {
        let a = first;
        let b = last;
        for (let i = 0; i < vis.length - 1; i++) {
          if (vis[i][0] <= ht && ht <= vis[i + 1][0]) {
            a = vis[i];
            b = vis[i + 1];
            break;
          }
        }
        const k = b[0] > a[0] ? (ht - a[0]) / (b[0] - a[0]) : 0;
        hp = a[1] + (b[1] - a[1]) * k;
      }
      ctx.strokeStyle = COLORS.crosshair;
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, 20);
      ctx.lineTo(cx, plotBottom);
      ctx.stroke();

      const tagX = Math.min(Math.max(cx, 92), plotRight - 84);
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = COLORS.readoutPrice;
      ctx.font = `600 13px ${font}`;
      ctx.fillText(fmtPrice2(hp), tagX, 12);
      ctx.fillStyle = COLORS.readoutTime;
      ctx.font = `11px ${font}`;
      ctx.fillText(fmtDateTime(ht), tagX, 26);
    }
  }, []);

  // DPR-aware sizing.
  useEffect(() => {
    const el = wrapRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;
    fontRef.current = getComputedStyle(el).fontFamily || "monospace";
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = el.clientWidth;
      const h = el.clientHeight;
      sizeRef.current = { cssW: w, cssH: h };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctxRef.current = ctx;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel zoom, exactly like the reference: 30s base, +1s per 10 deltaY.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomRef.current = Math.max(
        0,
        Math.min(270, zoomRef.current + e.deltaY / 10),
      );
      windowRef.current = BASE_WINDOW_MS + zoomRef.current * 1000;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Continuous animation loop: the cursor advances every frame.
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [draw]);

  return (
    <div className="line-chart" ref={wrapRef} aria-label="Live BTC line chart">
      <canvas
        ref={canvasRef}
        className="line-canvas"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          hoverRef.current = e.clientX - rect.left;
        }}
        onPointerLeave={() => {
          hoverRef.current = null;
        }}
      />
    </div>
  );
}
