"use client";

// Digit-wheel counter: each digit rolls on its own vertical strip, so the
// number counts like a mechanical odometer instead of sliding as a whole.
import { useEffect, useRef, useState } from "react";

const STRIP = Array.from({ length: 60 }, (_, i) => i % 10);

function Wheel({ digit, direction }: { digit: number; direction: "up" | "down" }) {
  const [pos, setPos] = useState(20 + digit);
  const [animate, setAnimate] = useState(true);
  const prev = useRef(digit);

  useEffect(() => {
    if (prev.current === digit) return;
    const old = prev.current;
    prev.current = digit;
    const step =
      direction === "up"
        ? ((digit - old + 10) % 10)
        : -((old - digit + 10) % 10);
    setPos((p) => p + step);
    setAnimate(true);
  }, [digit, direction]);

  const rebase = () => {
    if (pos > 38 || pos < 4) {
      setAnimate(false);
      setPos(20 + digit);
      requestAnimationFrame(() => setAnimate(true));
    }
  };

  return (
    <span className="odo-col">
      <span
        className={`odo-strip${animate ? "" : " no-anim"}`}
        style={{ transform: `translateY(-${pos}em)` }}
        onTransitionEnd={rebase}
      >
        {STRIP.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </span>
    </span>
  );
}

export default function Odometer({
  value,
  direction = "down",
  className,
}: {
  value: string;
  direction?: "up" | "down";
  className?: string;
}) {
  return (
    <span className={`odometer${className ? ` ${className}` : ""}`} aria-label={value}>
      {value.split("").map((ch, i) =>
        /\d/.test(ch) ? (
          <Wheel key={i} digit={Number(ch)} direction={direction} />
        ) : (
          <span key={i} className="odo-char">
            {ch}
          </span>
        ),
      )}
    </span>
  );
}
