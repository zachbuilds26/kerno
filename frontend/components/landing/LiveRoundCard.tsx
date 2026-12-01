"use client";

// Live round ticket for the landing hero. Reads the current 15-minute BTC
// market from devnet and falls back to a quiet "next window" state.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Clock, Radio } from "lucide-react";
import {
  countdownToWindowEnd,
  createClient,
  formatBtc,
  getMarket,
  getPoolInfo,
  marketPda,
  windowIdNow,
} from "@/lib/kerno";

export default function LiveRoundCard() {
  const { program } = useMemo(() => createClient(), []);
  const [market, setMarket] = useState<{
    windowId: bigint;
    end: number;
    strike: string;
    open: boolean;
  } | null>(null);
  const [up, setUp] = useState(0.5);
  const [left, setLeft] = useState(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const load = async () => {
      const m = marketPda(windowIdNow());
      const [info, pool] = await Promise.all([
        getMarket(program, m),
        getPoolInfo(program, m),
      ]);
      if (!alive.current) return;
      if (info) {
        setMarket({
          windowId: info.windowId,
          end: info.windowEnd,
          strike: formatBtc(info.openPrice, info.openExp),
          open: info.isOpen,
        });
        if (pool) setUp(pool.marginal.up);
      }
    };
    load();
    const poll = setInterval(load, 15000);
    return () => {
      alive.current = false;
      clearInterval(poll);
    };
  }, [program]);

  useEffect(() => {
    const tick = setInterval(() => {
      setLeft(market ? Math.max(0, countdownToWindowEnd(market.end)) : 0);
    }, 1000);
    return () => clearInterval(tick);
  }, [market]);

  const mm = Math.floor(left / 60);
  const ss = left % 60;
  const clock = `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  const upPct = Math.round(up * 100);

  return (
    <div className="lp-round-card">
      <div className="lp-round-top">
        <div className="lp-round-id">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/btc.png" alt="" width={30} height={30} />
          <div>
            <b>BTC / USD</b>
            <span>15-minute round</span>
          </div>
        </div>
        <span className="lp-live">
          <Radio size={11} strokeWidth={2.6} /> {market?.open ? "LIVE" : "NEXT"}
        </span>
      </div>

      <div className="lp-clock-wrap">
        <div className="lp-clock-k">
          <Clock size={12} /> {market ? "CLOSES IN" : "WINDOW OPENS SOON"}
        </div>
        <div className={`lp-clock-n${market ? "" : " idle"}`}>
          {market ? clock : "SOON"}
        </div>
        <div className="lp-clock-sub">
          {market ? `Strike ${market.strike} · round ${market.windowId}` : "Awaiting the next on-chain window"}
        </div>
      </div>

      <div className="lp-round-sides">
        <div className="lp-side-row">
          <span className="lp-side-lbl up">UP</span>
          <span className="lp-side-bar">
            <span className="lp-side-fill up" style={{ width: `${upPct}%` }} />
          </span>
          <span className="lp-side-val up">{upPct}%</span>
        </div>
        <div className="lp-side-row">
          <span className="lp-side-lbl down">DOWN</span>
          <span className="lp-side-bar">
            <span className="lp-side-fill down" style={{ width: `${100 - upPct}%` }} />
          </span>
          <span className="lp-side-val down">{100 - upPct}%</span>
        </div>
      </div>

      <div className="lp-round-foot">
        <span>Gas sponsored · you pay $0 SOL</span>
        <Link href="/markets" aria-label="Open the market">
          <ArrowUpRight size={16} strokeWidth={2.4} />
        </Link>
      </div>
    </div>
  );
}

