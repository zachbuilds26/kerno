// Live price chart — lightweight-charts line of the marginal UP price
// (sampled every ~2.5s), the Verity-style "live chart" on the trade page.
import { useEffect, useRef } from "react";
import { createChart, ColorType, LineSeries, type UTCTimestamp } from "lightweight-charts";

export default function PriceChart({
  upPrice,
  downPrice,
  marginValue,
}: {
  upPrice: number;
  downPrice: number;
  marginValue: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const marginRef = useRef(marginValue);
  marginRef.current = marginValue;

  useEffect(() => {
    if (!ref.current) return;
    const c = createChart(ref.current, {
      width: 0,
      height: 200,
      layout: {
        background: { type: ColorType.Solid, color: "#09090b" },
        textColor: "#b0b0b0",
      },
      grid: {
        vertLines: { color: "#ffffff0f" },
        horzLines: { color: "#ffffff0f" },
      },
      timeScale: { timeVisible: false, borderColor: "#ffffff0f" },
      rightPriceScale: { scaleMargins: { top: 0.1, bottom: 0.1 } },
    });
    const s = c.addSeries(LineSeries, {
      color: "#21d2ed",
      lineWidth: 2,
      lastValueVisible: true,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
    const samples: { time: UTCTimestamp; value: number }[] = [];
    const iv = setInterval(() => {
      const v = marginRef.current;
      if (v == null) return;
      samples.push({
        time: Math.floor(Date.now() / 1000) as UTCTimestamp,
        value: v,
      });
      if (samples.length > 60) samples.shift();
      s.setData(samples);
    }, 2500);
    const widthIv = setInterval(() => {
      c.applyOptions({ width: ref.current?.clientWidth || 800 });
    }, 1000);
    return () => {
      clearInterval(iv);
      clearInterval(widthIv);
      c.remove();
    };
  }, []);

  void upPrice;
  void downPrice;

  return (
    <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 6, padding: 12 }}>
      <span className="label">Live UP price (of $1 share, marginal)</span>
      <div ref={ref} style={{ height: 200 }} />
      <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-mono)", fontSize: 11, color: "#55607a" }}>
        <span>UP {upPrice.toFixed(2)}</span>
        <span>DOWN {downPrice.toFixed(2)}</span>
      </div>
    </div>
  );
}
