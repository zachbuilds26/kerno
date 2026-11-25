// Live curve chart — both sides of the FPMM plotted as they move: UP in cyan,
// DOWN in red. Sampled every ~2.5s from the marginal prices, so the card is a
// real terminal read of the book rather than a synthetic API price.
import { useEffect, useRef } from "react";
import {
  AreaSeries,
  ColorType,
  LineSeries,
  createChart,
  type UTCTimestamp,
} from "lightweight-charts";

export default function PriceChart({
  upPrice,
  downPrice,
}: {
  upPrice: number | null;
  downPrice: number | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const live = useRef({ up: upPrice, down: downPrice });
  live.current = { up: upPrice, down: downPrice };

  useEffect(() => {
    if (!ref.current) return;

    const chart = createChart(ref.current, {
      width: Math.min(ref.current.clientWidth || 320, 320),
      height: ref.current.clientHeight || 300,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#5d5c56",
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 10,
      },
      grid: {
        vertLines: { color: "rgba(244,241,234,0.045)" },
        horzLines: { color: "rgba(244,241,234,0.045)" },
      },
      rightPriceScale: {
        borderColor: "rgba(244,241,234,0.08)",
        scaleMargins: { top: 0.12, bottom: 0.12 },
      },
      timeScale: {
        borderColor: "rgba(244,241,234,0.08)",
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: "rgba(244,241,234,0.2)", labelBackgroundColor: "#16161c" },
        horzLine: { color: "rgba(244,241,234,0.2)", labelBackgroundColor: "#16161c" },
      },
      handleScroll: false,
      handleScale: false,
    });

    const upSeries = chart.addSeries(AreaSeries, {
      lineColor: "#21d2ed",
      lineWidth: 2,
      topColor: "rgba(33,210,237,0.22)",
      bottomColor: "rgba(33,210,237,0)",
      lastValueVisible: true,
      priceLineVisible: false,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });

    const downSeries = chart.addSeries(LineSeries, {
      color: "#ff5b47",
      lineWidth: 1,
      lastValueVisible: true,
      priceLineVisible: false,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });

    let upPoints: { time: UTCTimestamp; value: number }[] = [];
    let downPoints: { time: UTCTimestamp; value: number }[] = [];

    const sample = () => {
      const v = live.current;
      if (v.up == null || v.down == null) return; // no real curve yet
      const t = Math.floor(Date.now() / 1000) as UTCTimestamp;
      upPoints.push({ time: t, value: v.up });
      downPoints.push({ time: t, value: v.down });
      if (upPoints.length > 120) upPoints = upPoints.slice(-120);
      if (downPoints.length > 120) downPoints = downPoints.slice(-120);
      upSeries.setData(upPoints);
      downSeries.setData(downPoints);
    };

    sample();
    const iv = setInterval(sample, 2500);

    const ro = new ResizeObserver(() => {
      if (!ref.current) return;
      chart.applyOptions({
        width: ref.current.clientWidth,
        height: ref.current.clientHeight,
      });
    });
    ro.observe(ref.current);

    return () => {
      clearInterval(iv);
      ro.disconnect();
      chart.remove();
    };
  }, []);

  return <div className="chart-holder" ref={ref} aria-label="Live UP and DOWN price curve" />;
}
