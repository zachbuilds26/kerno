// Deterministic wallet avatar: the address hashes to a stable face, so the
// same wallet always looks the same with no uploads or profile storage.

const BG = ["#e8ddc6", "#dde6d4", "#e5d9e7", "#d7e4e9", "#ecd9cf", "#e6e2d0"];
const INK = "#26262a";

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
  const bg = BG[h % BG.length];
  const hair = (h >>> 3) % 4;
  const eyes = (h >>> 6) % 3;
  const mouth = (h >>> 9) % 3;
  const glasses = (h >>> 12) % 5 === 0;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className="trader-avatar"
      aria-hidden="true"
    >
      <circle cx="16" cy="16" r="16" fill={bg} />
      <g
        stroke={INK}
        fill="none"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* shoulders */}
        <path d="M7.4 30c.6-4.4 3.3-6.8 8.6-6.8s8 2.4 8.6 6.8" />
        {/* head */}
        <path d="M11.8 14.4c0-5 8.4-5 8.4 0v3.8c0 3.3-1.9 5.4-4.2 5.4s-4.2-2.1-4.2-5.4z" />

        {/* hair */}
        {hair === 0 && (
          <path
            d="M11.6 14.2c.2-4.5 2-6.5 4.4-6.5s4.2 2 4.4 6.5c-1.2-2.2-2.7-3.3-4.4-3.3s-3.2 1.1-4.4 3.3z"
            fill={INK}
          />
        )}
        {hair === 1 && (
          <path
            d="M11.7 14c.3-4 2-6 4.3-6 2.3 0 3.9 1.6 4.3 4.6-2.1.4-3.6-.2-4.6-1.5-.9 1.6-2.3 2.6-4 2.9z"
            fill={INK}
          />
        )}
        {hair === 2 && (
          <path
            d="M11.6 14c.1-3.6 1.6-5.6 4.1-5.9 2.6-.3 4.3 1.3 4.7 4.2.1.6 0 1.2-.3 1.7-.4-1.8-1.2-2.8-2.4-3.1-1.7-.4-2.6.9-3.4 1.6-.8.7-1.7.9-2.7.5z"
            fill={INK}
          />
        )}
        {hair === 3 && (
          <path
            d="M11.8 12.9c1-2.8 2.4-4 4.2-4s3.2 1.2 4.2 4c-1.5-.5-2.9-1.4-4.2-2.6-1.3 1.2-2.7 2.1-4.2 2.6z"
            fill={INK}
          />
        )}

        {/* eyes */}
        {eyes === 0 && (
          <>
            <circle cx="14" cy="16.8" r=".85" fill={INK} stroke="none" />
            <circle cx="18" cy="16.8" r=".85" fill={INK} stroke="none" />
          </>
        )}
        {eyes === 1 && (
          <>
            <path d="M13.7 16.3v1.1" />
            <path d="M18.3 16.3v1.1" />
          </>
        )}
        {eyes === 2 && (
          <>
            <path d="M13.3 16.9c.45.5 1 .5 1.4 0" />
            <path d="M17.3 16.9c.45.5 1 .5 1.4 0" />
          </>
        )}

        {/* glasses */}
        {glasses && (
          <>
            <rect x="12.4" y="15.6" width="2.9" height="2.3" rx=".9" />
            <rect x="16.7" y="15.6" width="2.9" height="2.3" rx=".9" />
            <path d="M15.3 16.7h1.4" />
          </>
        )}

        {/* mouth */}
        {mouth === 0 && <path d="M14.6 20.6c.7.7 2.1.7 2.8 0" />}
        {mouth === 1 && <path d="M14.8 20.9h2.4" />}
        {mouth === 2 && <ellipse cx="16" cy="20.9" rx="1" ry=".8" fill={INK} stroke="none" />}
      </g>
    </svg>
  );
}
