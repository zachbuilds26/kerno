import Link from "next/link";

/** The Kerno K, supplied as a transparent PNG. Used in the header and as
 *  the app icon / address-bar favicon (app/icon.png). */
export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/kerno-logo.png"
      alt=""
      width={size}
      height={size}
      className="brand-logo"
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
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
