"use client";

// Positions — every stake this wallet still owns on-chain, with a claim
// button on settled rounds. Keypairs stay in the browser; the sponsor key
// (when pasted) is the fee payer so the trader pays $0 SOL.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Layers, RefreshCw, TriangleAlert, Check } from "lucide-react";
import { Keypair } from "@solana/web3.js";
import { parseKeypair } from "@/lib/wallet";
import {
  claim as claimTx,
  computeClaimable,
  createClient,
  getMarkets,
  listUserPositions,
  shortAddress,
  type ClaimInfo,
  type MarketInfo,
  type PositionInfo,
} from "@/lib/kerno";
import { formatUsdc } from "@/lib/fpmm";
import KeypairInput from "@/components/UserKeypairField";
import PositionsPanel from "@/components/PositionsPanel";

interface Row {
  market: MarketInfo;
  position: PositionInfo;
  claimable: ClaimInfo | null;
}

export default function PositionsPage() {
  const { connection, program } = useMemo(() => createClient(), []);
  const [userStr, setUserStr] = useState("");
  const [sponsorStr, setSponsorStr] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [refresh, setRefresh] = useState(0);

  const user = useMemo(() => (userStr ? parseKeypair(userStr) : null), [userStr]);
  const sponsor = useMemo(
    () => (sponsorStr ? parseKeypair(sponsorStr) : null),
    [sponsorStr],
  );

  useEffect(() => {
    if (user) localStorage.setItem("kerno_user_keypair", userStr);
    else localStorage.removeItem("kerno_user_keypair");
  }, [user, userStr]);

  useEffect(() => {
    if (sponsor) localStorage.setItem("kerno_sponsor_keypair", sponsorStr);
    else localStorage.removeItem("kerno_sponsor_keypair");
  }, [sponsor, sponsorStr]);

  const load = useCallback(async () => {
    if (!user) {
      setRows([]);
      return;
    }
    setLoading(true);
    const positions = await listUserPositions(program, user.publicKey);
    const markets = await getMarkets(
      program,
      positions.map((p) => p.market),
    );
    setRows(
      positions
        .map((position) => {
          const market = markets.get(position.market.toBase58());
          return market
            ? { market, position, claimable: computeClaimable(market, position) }
            : null;
        })
        .filter((r): r is Row => !!r)
        .sort((a, b) => Number(b.market.windowId - a.market.windowId)),
    );
    setLoading(false);
  }, [program, user]);

  useEffect(() => {
    load();
  }, [load, refresh]);

  const handleClaim = async (market: MarketInfo) => {
    if (!user) return;
    setBusy(true);
    try {
      const sig = await claimTx(program, connection, user, market.market, sponsor);
      setNotice({ ok: true, text: `Claimed ${market.windowId} · ${sig.slice(0, 10)}…` });
      await load();
    } catch (e) {
      setNotice({ ok: false, text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const open = rows.filter((r) => r.market.status === "open").length;
  const claimable = rows.filter((r) => !!r.claimable && !r.position.claimed);
  const value = claimable.reduce((sum, r) => sum + (r.claimable?.amount ?? 0n), 0n);

  return (
    <div className="app page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            <Layers size={12} /> Your positions
          </div>
          <h1 className="page-title">Every call you own.</h1>
          <p className="page-sub" style={{ marginTop: 12 }}>
            Positions are PDAs you control. Settled rounds are claimable in one
            press — and Kerno pays the gas either way.
          </p>
        </div>
        <Link href="/trade" className="btn btn-primary btn-sm">
          Open the terminal <ArrowUpRight size={12} />
        </Link>
      </div>

      <div className="wallet-bar">
        <div className="field">
          <KeypairInput
            id="pos-user"
            label="Trader keypair (devnet)"
            value={userStr}
            onChange={setUserStr}
            placeholder="[123, 45, …] — 64 bytes"
          />
        </div>
        <button
          className="btn btn-sm"
          style={{ marginBottom: 10 }}
          onClick={() => setRefresh((r) => r + 1)}
          disabled={!user || loading}
        >
          <RefreshCw size={12} className={loading ? "spin" : ""} /> Refresh
        </button>
        <div className="wallet-bar-status">
          {user ? (
            <>
              <span className="dot" /> {shortAddress(user.publicKey.toBase58(), 6, 5)}
            </>
          ) : (
            "no wallet loaded"
          )}
        </div>
      </div>

      {notice && (
        <div className={`notice ${notice.ok ? "ok" : "err"}`} style={{ marginBottom: 16 }}>
          {notice.ok ? <Check size={13} /> : <TriangleAlert size={13} />}
          <span>{notice.text}</span>
          <button className="btn btn-sm" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="sum-grid">
        <div className="sum-card">
          <div className="sum-head">
            <Layers size={12} /> Total positions
          </div>
          <div className="sum-n">{rows.length}</div>
          <div className="sum-k">across all rounds on devnet</div>
        </div>
        <div className="sum-card">
          <div className="sum-head">Still open</div>
          <div className="sum-n">{open}</div>
          <div className="sum-k">waiting for the close</div>
        </div>
        <div className="sum-card">
          <div className="sum-head">Ready to claim</div>
          <div className="sum-n up">{claimable.length}</div>
          <div className="sum-k">settled rounds with a payout</div>
        </div>
        <div className="sum-card">
          <div className="sum-head">Claimable value</div>
          <div className="sum-n">{formatUsdc(value)}</div>
          <div className="sum-k">USDC from winning shares</div>
        </div>
      </div>

      {!user ? (
        <div className="empty" style={{ border: "1px solid var(--line)", borderRadius: "var(--r)" }}>
          <b>Paste a devnet keypair to see your positions.</b>
          Nothing is uploaded — the key stays in this browser tab and is used
          only to sign transactions you start.
        </div>
      ) : loading ? (
        <div className="table-wrap">
          <div className="loading">reading position PDAs…</div>
        </div>
      ) : rows.length === 0 ? (
        <div className="empty" style={{ border: "1px solid var(--line)", borderRadius: "var(--r)" }}>
          <b>No positions for this wallet yet.</b>
          Every 15 minutes the Bitcoin round opens. Take a side and it will
          show up here.
          <div style={{ marginTop: 14 }}>
            <Link href="/trade" className="btn btn-primary btn-sm">
              Take a side <ArrowUpRight size={11} />
            </Link>
          </div>
        </div>
      ) : (
        <PositionsPanel rows={rows} onClaim={handleClaim} busy={busy} />
      )}

      <details className="dev" style={{ marginTop: 18 }}>
        <summary>
          <span>Advanced · sponsor keypair</span>
          <span className="mini">optional · $0 gas</span>
        </summary>
        <div className="dev-body">
          <p className="mini">
            Claims are fee-paid by Kerno's sponsor wallet. Paste a funded devnet
            keypair here to act as that fee payer for local testing. Without it,
            your wallet itself must hold a little SOL.
          </p>
          <KeypairInput
            id="pos-sponsor"
            label="Sponsor keypair (devnet)"
            value={sponsorStr}
            onChange={setSponsorStr}
            placeholder="[12, 34, …] or base64 secret"
          />
        </div>
      </details>
    </div>
  );
}
