import Link from "next/link";

/** Kerno wordmark: a geometric K in a hairline frame with an accent dot. */
export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg
      className="brand-mark"
      width={(size * 26) / 30}
      height={size}
      viewBox="0 0 26 30"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5.5 3.5v23"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <path
        d="M9.5 15.2 22 3.8"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <path
        d="M9.5 15.2 22 26.2"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <circle cx="22" cy="20.6" r="2.1" fill="var(--up)" />
    </svg>
  );
}

export default function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="brand" aria-label="Kerno home">
      <BrandMark />
      <span>KERNO</span>
    </Link>
  );
}
