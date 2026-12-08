// Deterministic wallet avatar: an emoji face on a warm Kerno gradient.
// The address hashes to a stable combination, so the same wallet always
// renders the same avatar with no uploads or profile storage behind it.

const GRADIENTS: [string, string][] = [
  ["#ed6332", "#7a1f0c"], // Kerno orange
  ["#e5c95b", "#b5591f"], // gold
  ["#ff8a5c", "#c2341a"], // coral
  ["#ff5b47", "#7a1a2a"], // lower red
  ["#f4f1ea", "#b08d57"], // cream
  ["#d9a441", "#8a4b12"], // amber
  ["#ffb27a", "#a33a12"], // peach
  ["#c9c6be", "#6c6a63"], // stone
];

const FACES = [
  "🦊", "🐼", "🐸", "🦉", "🐙", "🦄", "🐯", "🐨",
  "🦁", "🐵", "🐺", "🦝", "🐹", "🐰", "🐻", "🐮",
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
  const face = FACES[(h >>> 5) % FACES.length];
  const id = `av${h.toString(36)}`;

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
        y="17"
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize="15"
      >
        {face}
      </text>
    </svg>
  );
}
