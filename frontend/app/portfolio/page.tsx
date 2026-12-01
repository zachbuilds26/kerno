"use client";

// Portfolio — net worth and the connected wallet's devnet asset balances.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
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
  computeClaimable,
  createClient,
  getMarkets,
  getUsdcAtaBalance,
  listUserPositions,
  type MarketInfo,
  type PositionInfo,
} from "@/lib/kerno";
import { formatUsdc } from "@/lib/fpmm";

const usd = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function PortfolioPage() {
  const { connection } = useMemo(() => createClient(), []);
  const { wallet, connect } = useWallet();
  const [usdc, setUsdc] = useState(0);
  const [sol, setSol] = useState(0);
  const [pnl, setPnl] = useState(0n);
  const [loading, setLoading] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawDone, setWithdrawDone] = useState(false);
  const [amount, setAmount] = useState("");
  const [recipient, setRecipient] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { program } = createClient();
    if (!wallet) {
      setUsdc(0);
      setSol(0);
      setPnl(0n);
      return;
    }
    setLoading(true);
    try {
      const [bal, lamports, positions] = await Promise.all([
        getUsdcAtaBalance(connection, wallet.publicKey).catch(() => 0),
        connection.getBalance(wallet.publicKey).catch(() => 0),
        listUserPositions(program, wallet.publicKey).catch(() => [] as PositionInfo[]),
      ]);
      const markets = await getMarkets(program, positions.map((p) => p.market));
      let realized = 0n;
      for (const p of positions) {
        const m: MarketInfo | undefined = markets.get(p.market.toBase58());
        if (!m || m.status !== "settled") continue;
        const won = computeClaimable(m, p);
        realized += (won?.amount ?? 0n) - (p.upCost + p.downCost);
      }
      setUsdc(bal);
      setSol(lamports / 1e9);
      setPnl(realized);
    } finally {
      setLoading(false);
    }
  }, [connection, wallet]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (wallet && !recipient) setRecipient(wallet.publicKey.toBase58());
  }, [wallet, recipient]);

  const address = wallet?.publicKey.toBase58() ?? "";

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
        if (
          status?.confirmationStatus === "confirmed" ||
          status?.confirmationStatus === "finalized"
        ) {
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
      <div className="pf2-net">
        <div className="pf2-net-head">
          <span>Net Worth</span>
          <ArrowUpRight size={16} />
        </div>
        <div className="pf2-net-value">{usd(usdc)}</div>
        <div className="pf2-net-sub">
          Last Day PnL{" "}
          <b className={pnl >= 0n ? "up" : "down"}>
            {pnl >= 0n ? "+" : "−"}
            {formatUsdc(pnl >= 0n ? pnl : -pnl)}
          </b>
        </div>
        <div className="pf2-actions">
          <button
            className="pf2-btn primary"
            onClick={() => (wallet ? setDepositOpen(true) : connect())}
          >
            <Download size={14} /> Deposit
          </button>
          <button className="pf2-btn" onClick={openWithdraw}>
            <ArrowUpRight size={14} /> Withdraw
          </button>
        </div>
      </div>

      <section className="pf2-assets" aria-label="Assets">
        <h2>Assets</h2>
        <div className="pf2-asset">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/usdc.png" alt="" width={26} height={26} />
          <div>
            <b>USD Coin</b>
            <span>USDC</span>
          </div>
          <strong>{loading ? "—" : `${usdc.toFixed(2)} USDC`}</strong>
        </div>
        <div className="pf2-asset">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logos/solana.svg" alt="" width={26} height={26} />
          <div>
            <b>Solana</b>
            <span>SOL</span>
          </div>
          <strong>{loading ? "—" : `${sol.toFixed(4)} SOL`}</strong>
        </div>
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
