"use client";

// Portfolio — net worth and the connected wallet's devnet asset balances.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bitcoin,
  Check,
  Copy,
  Download,
  Receipt,
  X,
} from "lucide-react";
import SuccessCheck from "@/components/SuccessCheck";
import { PublicKey, Transaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { useWallet } from "@/components/WalletProvider";
import {
  USDC_MINT,
  confirmSignature,
  createClient,
  getMarkets,
  getPoolInfo,
  getUsdcAtaBalance,
  listUserPositions,
  type MarketInfo,
  type PoolInfo,
  type PositionInfo,
} from "@/lib/kerno";
import { formatUsdc2, marginalPrices } from "@/lib/fpmm";
import { addActivity, getActivities, type Activity } from "@/lib/activity";

const usd = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function PortfolioPage() {
  const { connection, program } = useMemo(() => createClient(), []);
  const { wallet, connect, welcomeVersion } = useWallet();
  const [usdc, setUsdc] = useState(0);
  const [sol, setSol] = useState(0);
  const [pnl, setPnl] = useState(0n);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<"assets" | "activities">("assets");
  const [activities, setActivities] = useState<Activity[]>([]);
  const [depositOpen, setDepositOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawDone, setWithdrawDone] = useState(false);
  const [amount, setAmount] = useState("");
  const [recipient, setRecipient] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadSeq = useRef(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    if (!wallet) {
      setUsdc(0);
      setSol(0);
      setPnl(0n);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [bal, lamports, positions] = await Promise.all([
        getUsdcAtaBalance(connection, wallet.publicKey).catch(() => 0),
        connection.getBalance(wallet.publicKey).catch(() => 0),
        listUserPositions(program, wallet.publicKey).catch(() => [] as PositionInfo[]),
      ]);
      const markets = await getMarkets(program, positions.map((p) => p.market)).catch(
        () => new Map<string, MarketInfo>(),
      );
      // Wallet PnL: what every position is worth now (the decided payout once a
      // round is settled, the marked value while it is open) minus what was
      // paid for it. Claimed winners stay counted - their payout is fixed by
      // the round outcome, not by whether the USDC was already redeemed.
      const openKeys = new Map<string, PublicKey>();
      for (const p of positions) {
        const m: MarketInfo | undefined = markets.get(p.market.toBase58());
        if (m?.status === "open") openKeys.set(p.market.toBase58(), p.market);
      }
      const pools = new Map<string, PoolInfo>();
      await Promise.all(
        [...openKeys].map(async ([key, market]) => {
          const pool = await getPoolInfo(program, market).catch(() => null);
          if (pool) pools.set(key, pool);
        }),
      );
      let walletPnl = 0n;
      for (const p of positions) {
        const m: MarketInfo | undefined = markets.get(p.market.toBase58());
        if (!m) continue;
        const cost = p.upCost + p.downCost;
        let value = cost;
        if (m.status === "settled") {
          value =
            m.outcome === "push"
              ? cost
              : m.outcome === "up"
                ? p.upShares
                : m.outcome === "down"
                  ? p.downShares
                  : 0n;
        } else {
          const pool = pools.get(p.market.toBase58());
          if (pool && pool.reserve > 0n) {
            const px = marginalPrices(pool.reserve, m.upShares, m.downShares);
            value = BigInt(
              Math.round(
                Number(p.upShares) * px.up + Number(p.downShares) * px.down,
              ),
            );
          }
        }
        walletPnl += value - cost;
      }
      // A slower read for the previous wallet must not overwrite the current
      // one after an account switch.
      if (seq !== loadSeq.current) return;
      setUsdc(bal);
      setSol(lamports / 1e9);
      setPnl(walletPnl);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [connection, program, wallet, welcomeVersion]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setActivities(getActivities());
  }, [welcomeVersion]);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  // Both sheets are modal, so Escape must close them like the backdrop does.
  useEffect(() => {
    if (!depositOpen && !withdrawOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDepositOpen(false);
        setWithdrawOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [depositOpen, withdrawOpen]);

  const address = wallet?.publicKey.toBase58() ?? "";
  const recipientIsSelf = useMemo(() => {
    if (!wallet) return false;
    try {
      return new PublicKey(recipient.trim()).equals(wallet.publicKey);
    } catch {
      return false;
    }
  }, [recipient, wallet]);

  const openWithdraw = () => {
    if (!wallet) {
      void connect();
      return;
    }
    setAmount("");
    setError(null);
    setWithdrawDone(false);
    setWithdrawOpen(true);
  };

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 1800);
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
    let to: PublicKey;
    try {
      to = new PublicKey(recipient.trim());
    } catch {
      setError("Enter a valid recipient wallet address.");
      return;
    }
    if (to.equals(wallet.publicKey)) {
      setError("You can't send USDC from your wallet to the same wallet.");
      return;
    }
    setWithdrawing(true);
    setError(null);
    try {
      const source = getAssociatedTokenAddressSync(USDC_MINT, wallet.publicKey);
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
      // Same tolerant HTTP poll as every other transaction: a single RPC
      // hiccup must not report failure for a transfer that is already sent.
      await confirmSignature(connection, signature);
      addActivity({
        type: "withdraw",
        amount: value,
        signature,
        to: recipient.trim(),
      });
      setActivities(getActivities());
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
      <h1 className="pf2-heading">Portfolio</h1>
      <div className="pf2-net">
        <div className="pf2-net-head">
          <span>Net Worth</span>
        </div>
        <div className="pf2-net-value">
          {loading ? <span className="skeleton sk-net" /> : usd(usdc)}
        </div>
        <div className="pf2-net-sub">
          Wallet PnL{" "}
          {loading ? (
            <span className="skeleton sk-micro" />
          ) : (
            <b className={pnl >= 0n ? "up" : "down"}>
              {pnl >= 0n ? "+" : "−"}
              {formatUsdc2(pnl >= 0n ? pnl : -pnl)}
            </b>
          )}
        </div>
        <div className="pf2-actions">
          <button
            className="pf2-btn primary"
            onClick={() => {
              if (!wallet) {
                void connect();
                return;
              }
              setError(null);
              setCopied(false);
              setDepositOpen(true);
            }}
          >
            <Download size={14} /> Deposit
          </button>
          <button className="pf2-btn" onClick={openWithdraw}>
            <ArrowUpRight size={14} /> Withdraw
          </button>
        </div>
      </div>

      <section className="pf2-section">
        <div className="pf2-tabs" role="tablist" aria-label="Portfolio view">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "assets"}
            className={tab === "assets" ? "on" : ""}
            onClick={() => setTab("assets")}
          >
            Assets
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "activities"}
            className={tab === "activities" ? "on" : ""}
            onClick={() => setTab("activities")}
          >
            Activities
          </button>
        </div>

        {tab === "assets" ? (
          <div className="pf2-assets">
            <div className="pf2-asset">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/usdc.png" alt="" width={26} height={26} />
              <div>
                <b>USD Coin</b>
                <span>USDC</span>
              </div>
              <strong>
                {loading ? <span className="skeleton sk-bal" /> : `${usdc.toFixed(2)} USDC`}
              </strong>
            </div>
            <div className="pf2-asset">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logos/solana-color.svg" alt="" width={26} height={26} />
              <div>
                <b>Solana</b>
                <span>SOL</span>
              </div>
              <strong>
                {loading ? <span className="skeleton sk-bal" /> : `${sol.toFixed(4)} SOL`}
              </strong>
            </div>
          </div>
        ) : !wallet ? (
          <p className="pf2-notice">Connect your wallet to view your activities.</p>
        ) : activities.length === 0 ? (
          <div className="pf2-empty small">
            <b>No activity yet.</b>
            <span>Your predictions, claims, deposits and withdrawals will show up here.</span>
          </div>
        ) : (
          <div className="pf2-assets">
            {activities.map((a) => (
              <div className="pf2-asset" key={a.id}>
                <span className={`pf2-activity-icon ${a.type}`}>
                  {a.type === "deposit" ? (
                    <Download size={14} />
                  ) : a.type === "prediction" ? (
                    <Bitcoin size={14} />
                  ) : a.type === "claim" ? (
                    <Check size={14} strokeWidth={3} />
                  ) : (
                    <ArrowUpRight size={14} />
                  )}
                </span>
                <div>
                  <b>
                    {a.type === "deposit"
                      ? "Deposit"
                      : a.type === "prediction"
                        ? `Prediction · ${a.side === "down" ? "Lower" : "Higher"}`
                        : a.type === "claim"
                          ? "Claim"
                          : "Withdrawal"}
                  </b>
                  <span>
                    {new Date(a.at).toLocaleString("en-GB", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                    {a.to ? ` · To ${a.to.slice(0, 4)}…${a.to.slice(-4)}` : ""}
                    {a.from ? ` · From ${a.from.slice(0, 4)}…${a.from.slice(-4)}` : ""}
                  </span>
                </div>
                <strong
                  className={
                    a.type === "deposit" || a.type === "claim"
                      ? "up"
                      : a.type === "prediction"
                        ? a.side === "up"
                          ? "up"
                          : "down"
                        : ""
                  }
                >
                  {a.type === "deposit" || a.type === "claim" ? "+" : "−"}
                  {formatUsdc2(BigInt(Math.round(a.amount * 1e6)))}
                </strong>
              </div>
            ))}
          </div>
        )}
      </section>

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
            {error && <div className="ps-error">{error}</div>}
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
                <span className="cl-watermark" aria-hidden="true">
                  <Receipt size={168} strokeWidth={1} />
                </span>
                <span className="cl-check">
                  <SuccessCheck />
                </span>
                <b>Withdrawal done</b>
                <span>{formatUsdc2(BigInt(Math.round(Number(amount) * 1e6)))} sent on devnet.</span>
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
                    onChange={(e) => {
                      setAmount(e.target.value.replace(/[^0-9.]/g, ""));
                      setError(null);
                    }}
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
                    onChange={(e) => {
                      setRecipient(e.target.value);
                      setError(null);
                    }}
                    onFocus={(e) =>
                      e.currentTarget.scrollIntoView({
                        block: "center",
                        behavior: "smooth",
                      })
                    }
                    placeholder="Recipient wallet address"
                    spellCheck={false}
                    aria-label="Recipient address"
                  />
                </label>
                {recipientIsSelf ? (
                  <div className="ps-error">
                    You can&apos;t send USDC from your wallet to the same wallet.
                  </div>
                ) : (
                  error && <div className="ps-error">{error}</div>
                )}
                <button
                  type="button"
                  className="cta-predict"
                  disabled={withdrawing || recipientIsSelf}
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
