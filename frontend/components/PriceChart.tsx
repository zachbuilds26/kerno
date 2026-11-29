"use client";

// BTC/USD chart with two views: animated candlesticks and the thin live line.
// The page polls one shared spot price and hands it to us, so the header and
// chart always read the exact same value.
import { useEffect, useRef, useState } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type CandlestickData,
  type UTCTimestamp,
} from "lightweight-charts";

type Candle = CandlestickData<UTCTimestamp>;
type Point = { time: UTCTimestamp; value: number };
export type ChartMode = "candles" | "line";

const GREEN = "#2ecf87";
const RED = "#ff5b47";
const bucketOf = (seconds: number) => seconds - (seconds % 60);

export default function PriceChart({
  strike,
  price,
  mode = "candles",
}: {
  strike?: number | null;
  price?: number | null;
  mode?: ChartMode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Area"> | null>(null);
  const strikeLineRef = useRef<IPriceLine | null>(null);
  const candlesRef = useRef<Candle[]>([]);
  const lineRef = useRef<Point[]>([]);
  const applyRef = useRef<(p: number) => void>(() => {});
  const priceRef = useRef(price ?? null);
  const strikeRef = useRef(strike ?? null);
  const [loading, setLoading] = useState(true);
  priceRef.current = price ?? null;
  strikeRef.current = strike ?? null;

  useEffect(() => {
    if (!ref.current) return;

    const chart = createChart(ref.current, {
      width: ref.current.clientWidth || 600,
      height: ref.current.clientHeight || 300,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#6c6a63",
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 10,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(244,241,234,0.045)" },
        horzLines: { color: "rgba(244,241,234,0.045)" },
      },
      rightPriceScale: {
        borderColor: "rgba(244,241,234,0.08)",
        scaleMargins: { top: 0.1, bottom: 0.08 },
      },
      timeScale: {
        borderColor: "rgba(244,241,234,0.08)",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 3,
      },
      crosshair: {
        vertLine: { color: "rgba(244,241,234,0.18)", labelBackgroundColor: "#16161c" },
        horzLine: { color: "rgba(244,241,234,0.18)", labelBackgroundColor: "#16161c" },
      },
      handleScroll: false,
      handleScale: false,
    });

    const priceFormat = { type: "price" as const, precision: 2, minMove: 0.01 };
    const series: ISeriesApi<"Candlestick"> | ISeriesApi<"Area"> =
      mode === "candles"
        ? chart.addSeries(CandlestickSeries, {
            upColor: GREEN,
            downColor: RED,
            borderUpColor: GREEN,
            borderDownColor: RED,
            wickUpColor: GREEN,
            wickDownColor: RED,
            priceFormat,
            lastValueVisible: true,
            priceLineVisible: false,
          })
        : chart.addSeries(AreaSeries, {
            lineColor: RED,
            lineWidth: 2,
            topColor: "rgba(255,91,71,0.12)",
            bottomColor: "rgba(255,91,71,0)",
            priceFormat,
            lastValueVisible: true,
            priceLineVisible: false,
          });

    chartRef.current = chart;
    seriesRef.current = series;

    const seed = () => {
      if (mode === "candles") {
        if (candlesRef.current.length) series.setData([...candlesRef.current]);
      } else {
        lineRef.current = candlesRef.current.map((c) => ({ time: c.time, value: c.close }));
        if (lineRef.current.length) series.setData([...lineRef.current]);
      }
      if (candlesRef.current.length) chart.timeScale().fitContent();
    };
    seed();

    // Fold the shared live price into the active view.
    const applyPrice = (p: number) => {
      if (!Number.isFinite(p) || p <= 0) return;
      const now = Math.floor(Date.now() / 1000);
      if (mode === "candles") {
        const bucket = bucketOf(now) as UTCTimestamp;
        const list = candlesRef.current;
        const last = list[list.length - 1];
        if (last && last.time === bucket) {
          last.high = Math.max(last.high, p);
          last.low = Math.min(last.low, p);
          last.close = p;
        } else if (!last || bucket > last.time) {
          list.push({ time: bucket, open: p, high: p, low: p, close: p });
          if (list.length > 90) list.splice(0, list.length - 90);
          chart.timeScale().scrollToRealTime();
        }
        series.setData([...list]);
      } else {
        const list = lineRef.current;
        const last = list[list.length - 1];
        const t = Math.max(last?.time ?? 0, now) as UTCTimestamp;
        // A fresh point every tick makes the line animate smoothly.
        list.push({ time: (t + 1) as UTCTimestamp, value: p });
        if (list.length > 120) list.splice(0, list.length - 120);
        series.setData([...list]);
        chart.timeScale().scrollToRealTime();
      }
    };
    applyRef.current = applyPrice;

    let alive = true;
    const hideSkeleton = () => {
      if (alive) setLoading(false);
    };
    const safety = setTimeout(hideSkeleton, 4000);
    if (!candlesRef.current.length) {
      (async () => {
        try {
          const r = await fetch("/api/btc-candles", {
            cache: "no-store",
            signal: AbortSignal.timeout(10000),
          });
          const data = await r.json();
          if (alive && Array.isArray(data.candles) && data.candles.length) {
            candlesRef.current = data.candles.map((c: any) => ({
              time: c.time as UTCTimestamp,
              open: c.open,
              high: c.high,
              low: c.low,
              close: c.close,
            }));
            seed();
            if (priceRef.current != null) applyPrice(priceRef.current);
          }
        } catch {
          /* the shared price will seed the first point */
        }
        clearTimeout(safety);
        hideSkeleton();
      })();
    } else {
      clearTimeout(safety);
      hideSkeleton();
      if (priceRef.current != null) applyPrice(priceRef.current);
    }

    const ro = new ResizeObserver(() => {
      if (!ref.current) return;
      chart.applyOptions({ width: ref.current.clientWidth, height: ref.current.clientHeight });
    });
    ro.observe(ref.current);

    return () => {
      alive = false;
      clearTimeout(safety);
      ro.disconnect();
      chartRef.current = null;
      seriesRef.current = null;
      strikeLineRef.current = null;
      applyRef.current = () => {};
      chart.remove();
    };
  }, [mode]);

  useEffect(() => {
    if (price != null) applyRef.current(price);
  }, [price]);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    if (strikeLineRef.current) {
      series.removePriceLine(strikeLineRef.current);
      strikeLineRef.current = null;
    }
    const p = strikeRef.current;
    if (p && Number.isFinite(p)) {
      strikeLineRef.current = series.createPriceLine({
        price: p,
        color: "rgba(245,185,66,0.75)",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "Strike",
      });
    }
  }, [strike, mode]);

  return (
    <div className="chart-wrap">
      <div
        className="chart-holder"
        ref={ref}
        aria-label={mode === "candles" ? "Live BTC candlestick chart" : "Live BTC price line"}
      />
      {loading && (
        <div className="chart-loading" aria-label="Loading BTC chart">
          <div className="sk-candles">
            {Array.from({ length: 18 }).map((_, i) => (
              <span
                key={i}
                className="sk-candle"
                style={{
                  height: `${24 + ((i * 37) % 62)}%`,
                  animationDelay: `${(i % 6) * 0.11}s`,
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
