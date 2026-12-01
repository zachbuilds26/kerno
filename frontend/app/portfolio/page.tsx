"use client";

// Portfolio — net worth, spot balances, and the connected wallet's predictions.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Wallet,
  X,
} from "lucide-react";
import { PublicKey, Transaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { useWallet } from "@/components/WalletProvider";
import {
  USDC_MINT,
  claim as claimTx,
  computeClaimable,
  createClient,
  getMarket,
  getMarkets,
  getUsdcAtaBalance,
  listUserPositions,
  marketPda,
  shortAddress,
  windowIdNow,
  type ClaimInfo,
  type MarketInfo,
  type PositionInfo,
} from "@/lib/kerno";
import { formatUsdc } from "@/lib/fpmm";
import PositionsPanel from "@/components/PositionsPanel";

interface Row {
  market: MarketInfo;
  position: PositionInfo;
  claimable: ClaimInfo | null;
}

type Filter = "position" | "open" | "closed" | "transactions";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "position", label: "Position" },
  { id: "open", label: "Open Orders" },
  { id: "closed", label: "Closed Orders" },
  { id: "transactions", label: "Transactions" },
];

const usd = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function PortfolioPage() {
  const { connection, program } = useMemo(() => createClient(), []);
  const { wallet, connect } = useWallet();
  const [usdc, setUsdc] = useState(0);
  const [sol, setSol] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [filter, setFilter] = useState<Filter>("position");
  const [depositOpen, setDepositOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawDone, setWithdrawDone] = useState(false);
  const [amount, setAmount] = useState("");
  const [recipient, setRecipient] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!wallet) {
      setUsdc(0);
      setSol(0);
      setRows([]);
      return;
    }
    setLoading(true);
    const key = wallet.publicKey;
    const [bal, lamports, positions] = await Promise.all([
      getUsdcAtaBalance(connection, key).catch(() => 0),
      connection.getBalance(key).catch(() => 0),
      listUserPositions(program, key),
    ]);
    const ms = await getMarkets(program, positions.map((p) => p.market));
    setUsdc(bal);
    setSol(lamports / 1e9);
    setRows(
      positions
        .map((position) => {
          const info = ms.get(position.market.toBase58());
          return info
            ? { market: info, position, claimable: computeClaimable(info, position) }
            : null;
        })
        .filter((r): r is Row => !!r)
        .sort((a, b) => Number(b.market.windowId - a.market.windowId)),
    );
    setLoading(false);
  }, [connection, program, wallet]);

  useEffect(() => {
    load();
  }, [load, refresh]);

  useEffect(() => {
    if (wallet && !recipient) setRecipient(wallet.publicKey.toBase58());
  }, [wallet, recipient]);

  const handleClaim = async (market: MarketInfo): Promise<boolean> => {
    if (!wallet) return false;
    setBusy(true);
    try {
      await claimTx(program, connection, wallet, market.market, null);
      void load();
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  };

  const address = wallet?.publicKey.toBase58() ?? "";
  const claimableValue = rows.reduce(
    (s, r) => s + (r.claimable && !r.position.claimed ? r.claimable.amount : 0n),
    0n,
  );
  const netWorth = usdc + Number(claimableValue) / 1e6;

  const shown = rows.filter((r) => {
    if (filter === "open") return r.market.status === "open";
    if (filter === "closed") return r.market.status !== "open";
    if (filter === "transactions") return r.position.claimed || !!r.claimable;
    return true;
  });

  const openWithdraw = () => {
    setAmount("");
    setError(null);
    setWithdrawDone(false);
    setWithdrawOpen(true);
  };

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy. Select the address manually.");
    }
  };

  const doWithdraw = async () => {
    if (!wallet || withdrawing) return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter an amount above zero.");
      return;
    }
    if (value > usdc) {
      setError("Amount exceeds your USDC balance.");
      return;
    }
    setWithdrawing(true);
    setError(null);
    try {
      const source = getAssociatedTokenAddressSync(USDC_MINT, wallet.publicKey);
      const to = new PublicKey(recipient);
      const destination = getAssociatedTokenAddressSync(USDC_MINT, to);
      const ix = [];
      if (!(await connection.getAccountInfo(destination))) {
        ix.push(
          createAssociatedTokenAccountIdempotentInstruction(
            wallet.publicKey,
            destination,
            to,
            USDC_MINT,
          ),
        );
      }
      ix.push(
        createTransferInstruction(
          source,
          destination,
          wallet.publicKey,
          BigInt(Math.round(value * 1e6)),
        ),
      );
      const tx = new Transaction().add(...ix);
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.feePayer = wallet.publicKey;
      tx.recentBlockhash = blockhash;
      tx.lastValidBlockHeight = lastValidBlockHeight;
      const signed = await wallet.signTransaction(tx);
      const signature = await connection.sendRawTransaction(signed.serialize());
      let ok = false;
      for (let i = 0; i < 40; i++) {
        const statuses = await connection.getSignatureStatuses([signature]);
        const status = statuses.value[0];
        if (status?.err) throw new Error("Transfer failed on chain");
        if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") {
          ok = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 500));
      }
      if (!ok) throw new Error("Transfer was not confirmed");
      setWithdrawDone(true);
      void load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <div className="app page pf2">
      {!wallet ? (
        <div className="pf2-empty">
          <b>Connect a wallet to see your portfolio.</b>
          <span>Your keys stay with your wallet — Kerno never sees them.</span>
          <button className="btn btn-primary btn-sm" onClick={connect}>
            <Wallet size={13} /> Connect wallet
          </button>
        </div>
      ) : (
        <>
          <div className="pf2-top">
            <div className="pf2-net">
              <div className="pf2-net-head">
                <span>Net Worth</span>
                <ArrowUpRight size={16} />
              </div>
              <div className="pf2-net-value">{usd(netWorth)}</div>
              <div className="pf2-net-sub">
                Last Day PnL <b className="up">+$0</b>
              </div>
              <svg className="pf2-spark" viewBox="0 0 96 36" aria-hidden="true">
                <path d="M0 30 L12 25 L22 28 L34 13 L45 20 L56 9 L67 17 L79 5 L96 12 L96 36 L0 36 Z" />
              </svg>
            </div>

            <div className="pf2-spot">
              <div className="pf2-spot-head">
                <span>Spot Balance</span>
                <span className="pf2-mini">{shortAddress(address, 4, 4)}</span>
              </div>
              <div className="pf2-asset">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/usdc.png" alt="" width={26} height={26} />
                <div>
                  <b>USD</b>
                  <span>{usdc.toFixed(2)} USDC</span>
                </div>
                <strong>{usd(usdc)}</strong>
              </div>
              <div className="pf2-asset">
                <span className="pf2-coin">◎</span>
                <div>
                  <b>SOL</b>
                  <span>{sol.toFixed(4)} SOL</span>
                </div>
                <strong>{sol.toFixed(4)}</strong>
              </div>
              <div className="pf2-actions">
                <button className="pf2-btn primary" onClick={() => setDepositOpen(true)}>
                  <Download size={14} /> Deposit
                </button>
                <button className="pf2-btn" onClick={openWithdraw}>
                  <ArrowUpRight size={14} /> Withdraw
                </button>
              </div>
            </div>
          </div>

          <div className="pf2-trades">
            <div className="pf2-tabbar">
              <span className="on">Trades</span>
            </div>
            <div className="pf2-filters">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={filter === f.id ? "on" : ""}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="loading">reading your positions…</div>
            ) : shown.length === 0 ? (
              <div className="pf2-empty small">
                <b>Nothing here yet.</b>
                <span>Your Bitcoin calls will show up in this list.</span>
                <Link href="/markets" className="btn btn-primary btn-sm">
                  Take a side <ArrowUpRight size={12} />
                </Link>
              </div>
            ) : (
              <PositionsPanel rows={shown} onClaim={handleClaim} busy={busy} />
            )}
          </div>
        </>
      )}

      {depositOpen && (
        <div className="predict-scrim" onClick={() => setDepositOpen(false)}>
          <div
            className="predict-sheet pf2-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Deposit USDC"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ps-head">
              <b>Deposit USDC</b>
              <button type="button" aria-label="Close" onClick={() => setDepositOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <p className="pf2-sheet-sub">
              Send devnet USDC to this address. It is your own wallet — Kerno
              never takes custody.
            </p>
            <div className="pf2-address">{address}</div>
            <button type="button" className="cta-predict" onClick={copyAddress}>
              <Copy size={14} /> {copied ? "Copied" : "Copy address"}
            </button>
          </div>
        </div>
      )}

      {withdrawOpen && (
        <div className="predict-scrim" onClick={() => setWithdrawOpen(false)}>
          <div
            className="predict-sheet pf2-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={withdrawDone ? "Withdrawal done" : "Withdraw USDC"}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ps-head">
              <b>{withdrawDone ? "Withdrawal done" : "Withdraw USDC"}</b>
              <button type="button" aria-label="Close" onClick={() => setWithdrawOpen(false)}>
                <X size={18} />
              </button>
            </div>
            {withdrawDone ? (
              <div className="cl-success">
                <span className="cl-check">
                  <Check size={34} strokeWidth={3} />
                </span>
                <b>Withdrawal done</b>
                <span>{formatUsdc(BigInt(Math.round(Number(amount) * 1e6)))} sent on devnet.</span>
                <button type="button" className="cta-predict" onClick={() => setWithdrawOpen(false)}>
                  Done
                </button>
              </div>
            ) : (
              <div className="pf2-withdraw">
                <span className="cl-lead">Amount</span>
                <div className="oc-input-row">
                  <span>$</span>
                  <input
                    className="oc-input"
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                    placeholder="0"
                    aria-label="Amount to withdraw"
                  />
                  <span className="oc-unit">USDC</span>
                </div>
                <span className="pf2-mini">Available {usdc.toFixed(2)} USDC</span>
                <label className="pf2-field">
                  To
                  <input
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    spellCheck={false}
                    aria-label="Recipient address"
                  />
                </label>
                {error && <div className="ps-error">{error}</div>}
                <button
                  type="button"
                  className="cta-predict"
                  disabled={withdrawing}
                  onClick={doWithdraw}
                >
                  {withdrawing ? "Withdrawing…" : "Withdraw"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
