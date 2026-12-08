"use client";

// The round dock — every call placed in this 15-minute window, plus the
// settled rounds since UTC midnight.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, CircleDollarSign, Equal, X } from "lucide-react";
import {
  createClient,
  formatBtc,
  listMarkets,
  listPositionsForMarket,
  shortAddress,
  windowIdNow,
  type ClaimInfo,
  type MarketInfo,
  type PositionInfo,
} from "@/lib/kerno";
import SuccessCheck from "@/components/SuccessCheck";
import { formatUsdc, formatUsdc2 } from "@/lib/fpmm";

type Tab = "all" | "results";

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All calls" },
  { id: "results", label: "Round results" },
];

const time = (epoch: number) =>
  new Date(epoch * 1000).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });

type Call = {
  key: string;
  user: PositionInfo["user"];
  side: "up" | "down";
  cost: bigint;
  payout: bigint;
};

function CallRow({ call, mine }: { call: Call; mine?: boolean }) {
  const up = call.side === "up";
  return (
    <div className={`call-row${mine ? " is-you" : ""}`}>
      <div className="call-trader">
        <span className={`call-avatar ${up ? "up" : "down"}`}>
          {up ? <ArrowUp size={12} strokeWidth={2.8} /> : <ArrowDown size={12} strokeWidth={2.8} />}
        </span>
        <b>{shortAddress(call.user.toBase58(), 6, 4)}</b>
        {mine && <span className="call-you">you</span>}
      </div>
      <span className="call-side-cell">
        <span className={`call-pill ${up ? "up" : "down"}`}>
          {up ? <ArrowUp size={11} strokeWidth={2.8} /> : <ArrowDown size={11} strokeWidth={2.8} />}
          {up ? " Higher" : " Lower"}
        </span>
      </span>
      <span className="call-amt">{formatUsdc(call.cost)}</span>
      <span className="call-payout">{formatUsdc2(call.payout)}</span>
    </div>
  );
}

export default function RoundDock({
  market,
  position,
  claimable,
  onClaim,
  busy,
  reload = 0,
}: {
  market: MarketInfo | null;
  position: PositionInfo | null;
  claimable: ClaimInfo | null;
  onClaim: (onSent?: () => void) => Promise<boolean>;
  busy: boolean;
  reload?: number;
}) {
  const { program } = useMemo(() => createClient(), []);
  const CALL_PAGE_SIZE = 10;
  const RESULT_PAGE_SIZE = 10;
  const [tab, setTab] = useState<Tab>("all");
  const [callPage, setCallPage] = useState(0);
  const [calls, setCalls] = useState<PositionInfo[]>([]);
  const [dayResults, setDayResults] = useState<MarketInfo[]>([]);
  const [resultPage, setResultPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [claimedAmount, setClaimedAmount] = useState(0n);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  // The page re-reads the market every 15s and hands us a fresh object. Keying
  // on the identity would re-fetch (and flash "reading the round…") constantly.
  const marketRef = useRef(market);
  marketRef.current = market;
  const marketKey = market ? `${market.windowId.toString()}:${market.market.toBase58()}` : "";
  const firstLoad = useRef(true);

  // A claim belongs to one window: clear its state when the round changes.
  useEffect(() => {
    setClaimed(false);
    setClaimedAmount(0n);
    setClaimOpen(false);
    setClaimError(null);
  }, [marketKey]);

  const load = useCallback(async () => {
    const current = marketRef.current;
    if (!current) {
      setCalls([]);
      setLoading(false);
      return;
    }
    if (firstLoad.current) {
      setLoading(true);
      firstLoad.current = false;
    }
    const allCalls = await listPositionsForMarket(program, current.market);
    setCalls(allCalls);
    setLoading(false);
  }, [program, marketKey, reload]);

  useEffect(() => {
    load();
    const iv = setInterval(load, 5_000);
    return () => clearInterval(iv);
  }, [load]);

  // Every settled round since UTC midnight, newest first. One account read,
  // refreshed slowly: the results list is history, not a live feed.
  const loadResults = useCallback(async () => {
    const all = await listMarkets(program);
    const now = new Date();
    const startOfDay =
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 1000;
    const openId = windowIdNow();
    setDayResults(
      all.filter(
        (m) =>
          m.windowEnd >= startOfDay &&
          (m.status === "settled" || m.windowId < openId),
      ),
    );
  }, [program]);

  useEffect(() => {
    void loadResults();
    const iv = setInterval(() => void loadResults(), 60_000);
    return () => clearInterval(iv);
  }, [loadResults, reload]);

  const results = dayResults;
  const resultPages = Math.max(1, Math.ceil(results.length / RESULT_PAGE_SIZE));

  useEffect(() => {
    if (resultPage >= resultPages) setResultPage(0);
  }, [resultPage, resultPages]);

  useEffect(() => {
    if (!claimOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setClaimOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [claimOpen]);

  const sortedCalls = useMemo(() => {
    // A Position account aggregates both sides of one wallet's calls in a
    // round. "All calls" is per call, so split it into one row per side the
    // wallet actually bought.
    const rows: Call[] = [];
    for (const p of calls) {
      if (p.upShares > 0n) {
        rows.push({
          key: `${p.user.toBase58()}:up`,
          user: p.user,
          side: "up",
          cost: p.upCost,
          payout: p.upShares,
        });
      }
      if (p.downShares > 0n) {
        rows.push({
          key: `${p.user.toBase58()}:down`,
          user: p.user,
          side: "down",
          cost: p.downCost,
          payout: p.downShares,
        });
      }
    }
    return rows.sort((a, b) =>
      b.cost === a.cost ? 0 : b.cost > a.cost ? 1 : -1,
    );
  }, [calls]);
  const callPages = Math.max(1, Math.ceil(sortedCalls.length / CALL_PAGE_SIZE));

  useEffect(() => {
    if (callPage >= callPages) setCallPage(0);
  }, [callPage, callPages]);

  return (
    <div className="dock">
      <div className="dock-tabs" role="tablist" aria-label="Round data">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={`dock-tab${tab === t.id ? " on" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {claimable && !claimed && (
        <button
          type="button"
          className="dock-claim"
          disabled={busy}
          onClick={() => {
            // Freeze the payout shown in the drawer. After a successful claim the
            // page reloads and `claimable` becomes null, but the success card
            // still needs the amount that was actually paid out.
            setClaimedAmount(claimable.amount);
            setClaimOpen(true);
            setClaimed(false);
            setClaimError(null);
          }}
        >
          Claim {formatUsdc(claimable.amount)}
        </button>
      )}

      {claimed && (
        <div className="dock-claimed" role="status">
          <Check size={14} strokeWidth={3} /> Claimed — {formatUsdc2(claimedAmount)} sent
        </div>
      )}

      <div className="dock-body">
        {tab === "all" && (
          <div className="dock-th" aria-hidden="true">
            <span>Trader</span>
            <span>Call</span>
            <span className="r">In</span>
            <span className="r">Payout</span>
          </div>
        )}
        {loading && (
          <div className="dock-skel" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) =>
              tab === "all" ? (
                <div className="call-row" key={i}>
                  <span className="skeleton dock-skel-line" />
                  <span className="skeleton dock-skel-pill" />
                  <span className="skeleton dock-skel-line short" />
                  <span className="skeleton dock-skel-line short" />
                </div>
              ) : (
                <div className="dock-row3" key={i}>
                  <span className="skeleton dock-skel-side" />
                  <span className="skeleton dock-skel-line" />
                  <span className="skeleton dock-skel-line short" />
                </div>
              )
            )}
          </div>
        )}

        {!loading && tab === "all" && (
          <>
            {sortedCalls.length === 0 ? (
              <div className="empty">
                <b>No live predictions yet.</b>
                Nobody has called this round yet. Be the first.
              </div>
            ) : (
              <>
                {sortedCalls
                  .slice(callPage * CALL_PAGE_SIZE, (callPage + 1) * CALL_PAGE_SIZE)
                  .map((p) => (
                    <CallRow
                      key={p.key}
                      call={p}
                      mine={!!position && p.user.equals(position.user)}
                    />
                  ))}
                {callPages > 1 && (
                  <div className="dock-pager">
                    <button
                      type="button"
                      disabled={callPage === 0}
                      onClick={() => setCallPage((p) => Math.max(0, p - 1))}
                    >
                      Previous
                    </button>
                    <span>
                      {callPage + 1} / {callPages}
                    </span>
                    <button
                      type="button"
                      disabled={callPage >= callPages - 1}
                      onClick={() => setCallPage((p) => Math.min(callPages - 1, p + 1))}
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {!loading && tab === "results" && (
          <>
            {results.length === 0 ? (
              <div className="empty">
                <b>No settled rounds today.</b>
                Results appear here as soon as a window is cranked closed.
              </div>
            ) : (
              <>
                {results
                  .slice(
                    resultPage * RESULT_PAGE_SIZE,
                    (resultPage + 1) * RESULT_PAGE_SIZE,
                  )
                  .map((m) => (
                    <div className="dock-row3" key={m.windowId.toString()}>
                      <span
                        className={`call-side ${
                          m.outcome === "up" ? "up" : m.outcome === "down" ? "down" : ""
                        }`}
                      >
                        {m.outcome === "up" ? (
                          <ArrowUp size={13} strokeWidth={2.8} />
                        ) : m.outcome === "down" ? (
                          <ArrowDown size={13} strokeWidth={2.8} />
                        ) : (
                          <Equal size={13} strokeWidth={2.8} />
                        )}
                      </span>
                      <div className="call-who">
                        <b>{time(m.windowEnd)} UTC</b>
                        <span>
                          {formatBtc(m.openPrice, m.openExp)} →{" "}
                          {formatBtc(m.closePrice, m.closeExp)}
                        </span>
                      </div>
                      <span
                        className={`call-amt ${
                          m.outcome === "up" ? "up" : m.outcome === "down" ? "down" : ""
                        }`}
                      >
                        {m.outcome === "push" ? "push" : `${m.outcome} won`}
                      </span>
                    </div>
                  ))}
                {resultPages > 1 && (
                  <div className="dock-pager">
                    <button
                      type="button"
                      disabled={resultPage === 0}
                      onClick={() => setResultPage((p) => Math.max(0, p - 1))}
                    >
                      Previous
                    </button>
                    <span>
                      {resultPage + 1} / {resultPages}
                    </span>
                    <button
                      type="button"
                      disabled={resultPage >= resultPages - 1}
                      onClick={() =>
                        setResultPage((p) => Math.min(resultPages - 1, p + 1))
                      }
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}

      </div>

      {claimOpen && (
        <div className="predict-scrim" onClick={() => setClaimOpen(false)}>
          <div
            className="predict-sheet claim-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={claimed ? "Claim successful" : "Claim your winnings"}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ps-head">
              <b>{claimed ? "Claim successful" : "Claim your winnings"}</b>
              <button type="button" aria-label="Close" onClick={() => setClaimOpen(false)}>
                <X size={18} />
              </button>
            </div>
            {claimed ? (
              <div className="cl-success">
                <span className="cl-watermark" aria-hidden="true">
                  <CircleDollarSign size={168} strokeWidth={1} />
                </span>
                <span className="cl-check">
                  <SuccessCheck />
                </span>
                <b>Claim successful</b>
                <span>{formatUsdc2(claimedAmount)} is on its way to your wallet.</span>
                <button
                  type="button"
                  className="cta-predict"
                  onClick={() => setClaimOpen(false)}
                >
                  Done
                </button>
              </div>
            ) : (
              <div className="cl-confirm">
                <span className="cl-lead">You won</span>
                <span className="cl-amount">{formatUsdc2(claimedAmount)}</span>
                <p className="cl-copy">
                  Click the claim button below to redeem your payout and send it
                  to your wallet.
                </p>
                {claimError && <div className="ps-error">{claimError}</div>}
                <button
                  type="button"
                  className="cta-predict"
                  disabled={claiming || busy}
                  onClick={async () => {
                    setClaiming(true);
                    setClaimError(null);
                    try {
                      const ok = await onClaim(() => setClaimed(true));
                      if (ok) setClaimed(true);
                      else {
                        setClaimed(false);
                        setClaimError("Claim failed. Please try again.");
                      }
                    } catch {
                      setClaimed(false);
                      setClaimError("Claim failed. Please try again.");
                    } finally {
                      setClaiming(false);
                    }
                  }}
                >
                  {claiming ? "Claiming…" : "Claim"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
