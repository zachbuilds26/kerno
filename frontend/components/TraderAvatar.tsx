// Deterministic wallet avatar: a Kerno gradient disc with the wallet's
// two-letter mark. The same address always renders the same avatar, with no
// uploads or profile storage behind it.

const GRADIENTS: [string, string][] = [
  ["#ed6332", "#8f2d10"], // Kerno orange
  ["#2ecf87", "#0c6b45"], // higher green
  ["#e5c95b", "#b5591f"], // gold into orange
  ["#ff5b47", "#8f1f24"], // lower red
  ["#38bdf8", "#155e75"], // sky
  ["#c084fc", "#5b21b6"], // violet
  ["#f4f1ea", "#8c8a83"], // cream
  ["#14b8a6", "#0f766e"], // teal
];

function hash(addr: string): number {
  let h = 2166136261;
  for (let i = 0; i < addr.length; i++) {
    h ^= addr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export default function TraderAvatar({
  address,
  size = 24,
}: {
  address: string;
  size?: number;
}) {
  const h = hash(address);
  const [from, to] = GRADIENTS[h % GRADIENTS.length];
  const id = `av${h.toString(36)}`;
  const clean = address.replace(/[^a-zA-Z0-9]/g, "");
  const mark = (clean.slice(0, 2) || "0x").toUpperCase();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className="trader-avatar"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={from} />
          <stop offset="100%" stopColor={to} />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="16" fill={`url(#${id})`} />
      <circle
        cx="16"
        cy="16"
        r="15"
        fill="none"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1"
      />
      <text
        x="16"
        y="16.5"
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize="10.5"
        fontWeight="700"
        letterSpacing="-0.5"
        fill="#fff"
      >
        {mark}
      </text>
    </svg>
  );
}
