"use client";

// BTC/USD 1-minute candles. The server feeds the recent history; the client
// then folds every live spot tick into the forming candle, so the last candle
// grows and recolours in real time. The market still settles from Pyth — this
// is the reference chart only.
import { useEffect, useRef } from "react";
import {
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

const GREEN = "#2ecf87";
const RED = "#ff5b47";
const bucketOf = (seconds: number) => seconds - (seconds % 60);

export default function PriceChart({ strike }: { strike?: number | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const strikeLineRef = useRef<IPriceLine | null>(null);
  const candlesRef = useRef<Candle[]>([]);
  const strikeRef = useRef(strike ?? null);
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

    const series = chart.addSeries(CandlestickSeries, {
      upColor: GREEN,
      downColor: RED,
      borderUpColor: GREEN,
      borderDownColor: RED,
      wickUpColor: GREEN,
      wickDownColor: RED,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
      lastValueVisible: true,
      priceLineVisible: false,
    });

    chartRef.current = chart;
    seriesRef.current = series;

    // Fold a fresh spot price into the current 1-minute candle.
    const applyPrice = (price: number) => {
      if (!Number.isFinite(price) || price <= 0) return;
      const bucket = bucketOf(Math.floor(Date.now() / 1000)) as UTCTimestamp;
      const list = candlesRef.current;
      const last = list[list.length - 1];
      if (last && last.time === bucket) {
        last.high = Math.max(last.high, price);
        last.low = Math.min(last.low, price);
        last.close = price;
      } else if (!last || bucket > last.time) {
        list.push({ time: bucket, open: price, high: price, low: price, close: price });
        if (list.length > 90) list.splice(0, list.length - 90);
        chart.timeScale().scrollToRealTime();
      }
      series.setData([...list]);
    };

    const pollPrice = async () => {
      try {
        const r = await fetch("/api/btc-price", { cache: "no-store" });
        const data = await r.json();
        if (typeof data.price === "number") applyPrice(data.price);
      } catch {
        /* keep the last drawn candle */
      }
    };

    let alive = true;
    (async () => {
      try {
        const r = await fetch("/api/btc-candles", { cache: "no-store" });
        const data = await r.json();
        if (alive && Array.isArray(data.candles) && data.candles.length) {
          candlesRef.current = data.candles.map((c: any) => ({
            time: c.time as UTCTimestamp,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
          }));
          series.setData(candlesRef.current);
          chart.timeScale().fitContent();
        }
      } catch {
        /* the live poll will seed the first candle */
      }
      if (alive) await pollPrice();
    })();

    const iv = setInterval(pollPrice, 2500);

    const ro = new ResizeObserver(() => {
      if (!ref.current) return;
      chart.applyOptions({ width: ref.current.clientWidth, height: ref.current.clientHeight });
    });
    ro.observe(ref.current);

    return () => {
      alive = false;
      clearInterval(iv);
      ro.disconnect();
      chartRef.current = null;
      seriesRef.current = null;
      strikeLineRef.current = null;
      chart.remove();
    };
  }, []);

  // Dashed reference line at the round's strike price.
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    if (strikeLineRef.current) {
      series.removePriceLine(strikeLineRef.current);
      strikeLineRef.current = null;
    }
    const price = strikeRef.current;
    if (price && Number.isFinite(price)) {
      strikeLineRef.current = series.createPriceLine({
        price,
        color: "rgba(245,185,66,0.65)",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "Strike",
      });
    }
  }, [strike]);

  return (
    <div
      className="chart-holder"
      ref={ref}
      aria-label="Live BTC/USD candlestick chart"
    />
  );
}
