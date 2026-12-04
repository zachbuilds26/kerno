// Client-side share card for a single prediction. Renders a 1080×1080 PNG
// with Canvas so no server or image library is needed.
import type { ClaimInfo, MarketInfo } from "@/lib/kerno";
import { formatBtc } from "@/lib/kerno";
import { formatShares, formatUsdc2 } from "@/lib/fpmm";

const W = 1080;
const H = 1080;

export type PredictionCardData = {
  market: MarketInfo;
  side: "up" | "down";
  shares: bigint;
  cost: bigint;
  claimable: ClaimInfo | null;
  claimed: boolean;
};

const INK = "#f4f1ea";
const MUTED = "#8c8a83";
const ORANGE = "#ed6332";
const GREEN = "#2ecf87";
const RED = "#ff5b47";

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  ctx.fillStyle = MUTED;
  ctx.font = '500 20px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(text, x, y);
}

function value(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color = INK,
  font = '600 40px "Space Grotesk", sans-serif',
) {
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.fillText(text, x, y);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

const utc = (epoch: number) =>
  new Date(epoch * 1000).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });

export async function drawPredictionCard(
  canvas: HTMLCanvasElement,
  data: PredictionCardData,
) {
  // Make sure the self-hosted faces are ready before drawing to canvas.
  try {
    await Promise.all([
      document.fonts.load('700 96px "Fraunces"'),
      document.fonts.load('600 40px "Space Grotesk"'),
      document.fonts.load('500 20px "JetBrains Mono"'),
      document.fonts.ready,
    ]);
  } catch {
    /* fall back to system fonts */
  }

  const logo = await loadImage("/kerno-wordmark.png").catch(() => null);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Backdrop with a faint orange glow in the top corner.
  ctx.fillStyle = "#0b0b0e";
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(880, 60, 10, 880, 60, 700);
  glow.addColorStop(0, "rgba(237, 99, 50, 0.14)");
  glow.addColorStop(1, "rgba(237, 99, 50, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const pad = 80;
  if (logo) ctx.drawImage(logo, pad, 74, 268, 73);
  else value(ctx, "KERNO", pad, 132, INK, '700 62px "Fraunces", serif');

  ctx.textAlign = "right";
  label(ctx, "DEVNET  ·  15-MIN MARKET", W - pad, 128);
  ctx.textAlign = "left";

  label(ctx, "BITCOIN PREDICTION", pad, 220);

  const sideColor = data.side === "up" ? GREEN : RED;
  const sideName = data.side === "up" ? "HIGHER" : "LOWER";
  ctx.fillStyle = data.side === "up" ? "rgba(46,207,135,0.12)" : "rgba(255,91,71,0.12)";
  roundRect(ctx, pad - 18, 252, 470, 136, 22);
  ctx.fill();
  value(ctx, sideName, pad, 350, sideColor, '700 96px "Fraunces", serif');

  const settled = data.market.status !== "open";
  const outcome =
    !settled
      ? "OPEN"
      : data.market.outcome === "push"
        ? "PUSH"
        : data.market.outcome === data.side
          ? "WON"
          : "LOST";
  const outcomeColor =
    outcome === "WON" ? GREEN : outcome === "LOST" ? RED : outcome === "PUSH" ? INK : ORANGE;

  ctx.textAlign = "right";
  ctx.fillStyle = outcomeColor;
  ctx.font = '700 54px "Fraunces", serif';
  ctx.fillText(outcome, W - pad, 350);
  ctx.textAlign = "left";

  ctx.strokeStyle = "rgba(244,241,234,0.12)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, 424);
  ctx.lineTo(W - pad, 424);
  ctx.stroke();

  const close = settled && data.market.closePrice > 0n
    ? formatBtc(data.market.closePrice, data.market.closeExp)
    : "pending";
  const rows: [string, string][] = [
    ["WINDOW", `#${data.market.windowId.toString()}`],
    ["UTC WINDOW", `${utc(data.market.windowStart)} → ${utc(data.market.windowEnd)}`],
    ["STRIKE / OPEN", formatBtc(data.market.openPrice, data.market.openExp)],
    ["CLOSE", close],
    ["SHARES", formatShares(data.shares)],
    ["STAKED", formatUsdc2(data.cost)],
  ];

  rows.forEach(([key, val], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = pad + col * 470;
    const y = 500 + row * 104;
    label(ctx, key, x, y);
    value(ctx, val, x, y + 48, INK, '600 38px "Space Grotesk", sans-serif');
  });

  ctx.fillStyle = "rgba(244,241,234,0.12)";
  roundRect(ctx, pad, 822, W - pad * 2, 126, 20);
  ctx.fill();

  const payoutLabel =
    outcome === "PUSH"
      ? "REFUND"
      : outcome === "WON"
        ? "WINNING PAYOUT"
        : outcome === "OPEN"
          ? "POTENTIAL PAYOUT"
          : "PAYOUT";
  label(ctx, payoutLabel, pad + 28, 866);
  const payout =
    outcome === "PUSH"
      ? formatUsdc2(data.claimable?.amount ?? data.cost)
      : outcome === "WON"
        ? formatUsdc2(data.claimable?.amount ?? 0n)
        : outcome === "OPEN"
          ? "at the close"
          : "$0.00";
  value(ctx, payout, pad + 28, 922, payout === "$0.00" ? MUTED : GREEN, '700 50px "Fraunces", serif');

  ctx.textAlign = "right";
  label(ctx, data.claimed ? "CLAIMED" : settled ? "SETTLED ON-CHAIN" : "OPEN FOR CALLS", W - pad - 28, 896);
  ctx.textAlign = "left";

  label(ctx, "RESOLVED BY PYTH BTC/USD  ·  SOLANA DEVNET", pad, 1002);
  label(ctx, "SELF-CUSTODIAL  ·  ON-CHAIN SETTLEMENT  ·  KERNO", pad, 1040);
}

/** Draw the card off-screen and download it as a PNG. */
export async function downloadPredictionCard(data: PredictionCardData) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  await drawPredictionCard(canvas, data);
  const url = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = url;
  a.download = `kerno-${data.market.windowId.toString()}-${data.side}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
