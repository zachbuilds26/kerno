// FPMM — fixed-product binary AMM, ported 1:1 from
// programs/kerno/src/amm/fpmm.rs (quote math + marginal prices).
//
// Model (see the Rust doc): a buy of side X pays `a` into the reserve and
// mints Δ shares such that the product V_own · V_other is preserved:
//   Δ = V_own + a − ceil(V_own·V_other / (V_other + a))
// with the pool-favored ceil and the real-slack cap. Marginal price →
// V_other / (V_own + V_other) as a → 0 ("the two quotes sum to ≤ 1").

export type Side = "up" | "down";

function divCeil(a: bigint, b: bigint): bigint {
  if (b === 0n) return 0n;
  const q = a / b;
  return a % b === 0n ? q : q + 1n;
}

/** Shares out for `amountIn` buying `side` — mirrors `quote_fpmm`. */
export function quoteFpmm(
  reserve: bigint,
  upShares: bigint,
  downShares: bigint,
  amountIn: bigint,
  side: Side,
): bigint {
  if (amountIn <= 0n) return 0n;
  const own = side === "up" ? upShares : downShares;
  const other = side === "up" ? downShares : upShares;

  const vOwn = reserve - own; // negative = solvency breach — the curve caps below
  const vOther = reserve - other;
  const a = amountIn;
  const k = vOwn * vOther;
  const denom = vOther + a;
  if (denom <= 0n) return 0n;

  const qCeil = divCeil(k, denom);
  const deltaCurve = vOwn + a - qCeil;
  const realSlack = reserve + a - own;
  const delta = deltaCurve < realSlack ? deltaCurve : realSlack;
  return delta > 0n ? delta : 0n;
}

/**
 * Marginal prices (cost per $1 share): `up = V_down / (V_up + V_down)`,
 * `down = V_up / (V_up + V_down)`. A balanced pool prices both at $0.50.
 */
export function marginalPrices(
  reserve: bigint,
  upShares: bigint,
  downShares: bigint,
): { up: number; down: number } {
  const vUp = reserve - upShares;
  const vDown = reserve - downShares;
  const total = vUp + vDown;
  if (total === 0n) return { up: 0.5, down: 0.5 };
  const clamp = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0.5));
  return { up: clamp(Number(vDown) / Number(total)), down: clamp(Number(vUp) / Number(total)) };
}

/**
 * Indicative payout when the live pool has no reserve yet (e.g. the zero-seed
 * devnet market). Uses a balanced $20k reference curve so the UI can still
 * show what a stake would return. Always label this as an estimate.
 */
export function indicativeQuote(amountIn: bigint, side: Side): bigint {
  const reserve = 20_000_000_000n; // 20,000 USDC at 6 decimals
  return quoteFpmm(reserve, reserve / 2n, reserve / 2n, amountIn, side);
}

/** Base platform fee. The program deducts it from the payment before pricing
 *  shares (`fee_and_net`), so quotes must use the net amount. */
export const FEE_BPS = 100n;

export function netOfFee(amount: bigint, feeBps: bigint = FEE_BPS): bigint {
  return amount - (amount * feeBps) / 10_000n;
}

export function formatUsdc(amount: bigint): string {
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, "0").slice(0, 2);
  return `${negative ? "-" : ""}$${whole.toString()}${frac === "00" ? "" : `.${frac}`}`;
}

/** Always two decimals — used for payout/claim amounts ($9 -> $9.00). */
export function formatUsdc2(amount: bigint): string {
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, "0").slice(0, 2);
  return `${negative ? "-" : ""}$${whole.toString()}.${frac}`;
}

/** Shares are minted in 6-decimal base units, just like USDC. */
export function formatShares(shares: bigint): string {
  const negative = shares < 0n;
  const abs = negative ? -shares : shares;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, "0").slice(0, 2);
  return `${negative ? "-" : ""}${whole.toString()}${frac === "00" ? "" : `.${frac}`}`;
}

