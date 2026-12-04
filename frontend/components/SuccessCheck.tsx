/** The exact green ring / white tick used in success states. */
export default function SuccessCheck({ size = 78 }: { size?: number }) {
  const inner = Math.round((size * 112) / 156);
  return (
    <span
      className="success-check"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span
        className="success-check-inner"
        style={{ width: inner, height: inner }}
      >
        <svg viewBox="0 0 112 112" role="presentation">
          <path
            d="M22.5 65.5 45.5 85.5 91.5 31.5"
            fill="none"
            stroke="#ffffff"
            strokeWidth="11"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </span>
  );
}
