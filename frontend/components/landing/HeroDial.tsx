"use client";

// Landing hero dial — live UP probability, BTC strike and window countdown.
// Reads the current 15-minute market straight from devnet. Degrades to a
// neutral 50% dial when the window has not been opened yet.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  countdownToWindowEnd,
  createClient,
  formatBtc,
  getMarket,
  getPoolInfo,
  marketPda,
  windowIdNow,
} from "@/lib/kerno";

const TICKS = Array.from({ length: 60 }, (_, i) => i);

export default function HeroDial() {
  const { program } = useMemo(() => createClient(), []);
  const [prob, setProb] = useState(0.5);
  const [price, setPrice] = useState<string>("—");
  const [end, setEnd] = useState<number>(0);
  const [live, setLive] = useState(false);
  const [left, setLeft] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;

    const load = async () => {
      const m = marketPda(windowIdNow());
      const [market, pool] = await Promise.all([
        getMarket(program, m),
        getPoolInfo(program, m),
      ]);
      if (!mounted.current) return;
      if (market) {
        setEnd(market.windowEnd);
        setPrice(formatBtc(market.openPrice, market.openExp));
        setLive(market.isOpen);
        if (pool) setProb(pool.marginal.up);
      } else {
        setLive(false);
      }
    };

    load();
    const iv = setInterval(load, 6000);

    const tick = setInterval(() => {
      setLeft((prev) => {
        void prev;
        return end ? countdownToWindowEnd(end) : 0;
      });
    }, 1000);

    return () => {
      mounted.current = false;
      clearInterval(iv);
      clearInterval(tick);
    };
  }, [program, end]);

  useEffect(() => {
    if (end) setLeft(countdownToWindowEnd(end));
  }, [end]);

  const pct = Math.round(prob * 100);
  const mm = Math.floor(left / 60);
  const ss = left % 60;
  const clock = `${mm}:${String(ss).padStart(2, "0")}`;

  return (
    <div className="dial-wrap">
      <div className="dial-frame">
        <span className="dial-side up">UP</span>
        <span className="dial-side down">DOWN</span>

        <svg className="dial-svg" viewBox="0 0 300 300" aria-hidden="true">
          {TICKS.map((i) => {
            const a = (i / 60) * Math.PI * 2;
            const major = i % 5 === 0;
            const r1 = major ? 132 : 138;
            const r2 = 146;
            return (
              <line
                key={i}
                x1={150 + Math.cos(a) * r1}
                y1={150 + Math.sin(a) * r1}
                x2={150 + Math.cos(a) * r2}
                y2={150 + Math.sin(a) * r2}
                stroke="rgba(244,241,234,0.22)"
                strokeWidth={major ? 1.4 : 0.8}
                strokeLinecap="round"
              />
            );
          })}
          <circle
            cx="150"
            cy="150"
            r="112"
            fill="none"
            stroke="rgba(244,241,234,0.08)"
            strokeWidth="2.5"
          />
          <circle
            cx="150"
            cy="150"
            r="112"
            fill="none"
            stroke="var(--up)"
            strokeWidth="2.5"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray="100"
            strokeDashoffset={100 - pct}
            style={{ transition: "stroke-dashoffset 900ms cubic-bezier(.22,1,.36,1)" }}
          />
        </svg>

        <div className="dial-center">
          <div className="dial-prob">{pct}%</div>
          <div className="dial-label">UP probability</div>
          <div className="dial-price">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/btc.png" alt="" className="coin" width={22} height={22} />
            <span>{price}</span>
          </div>
          <div className="dial-clock">
            {live && end ? (
              <>
                closes in <b>{clock}</b>
              </>
            ) : (
              <>waiting for the next window</>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
