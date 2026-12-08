"use client";

// Digit-wheel counter: each digit rolls on its own vertical strip, so the
// number counts like a mechanical odometer instead of sliding as a whole.
import { useEffect, useRef, useState } from "react";

const STRIP = Array.from({ length: 60 }, (_, i) => i % 10);

function Wheel({
  digit,
  direction,
  snap,
}: {
  digit: number;
  direction: "up" | "down";
  snap?: boolean;
}) {
  const [pos, setPos] = useState(20 + digit);
  const [animate, setAnimate] = useState(true);
  const prev = useRef(digit);

  useEffect(() => {
    if (prev.current === digit) return;
    const old = prev.current;
    prev.current = digit;
    if (snap) {
      // A countdown that jumps forward is a new round: snap the wheels
      // instead of rolling backwards through every digit in between.
      setAnimate(false);
      setPos(20 + digit);
      requestAnimationFrame(() => setAnimate(true));
      return;
    }
    const step =
      direction === "up"
        ? ((digit - old + 10) % 10)
        : -((old - digit + 10) % 10);
    setPos((p) => p + step);
    setAnimate(true);
  }, [digit, direction, snap]);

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
  const prevValue = useRef(value);
  const prevNum = Number(prevValue.current.replace(/[^\d]/g, ""));
  const nextNum = Number(value.replace(/[^\d]/g, ""));
  // Countdowns only ever go down; a forward jump means the round reset.
  const snap = direction === "down" && nextNum > prevNum;
  useEffect(() => {
    prevValue.current = value;
  }, [value]);
  return (
    <span
      className={`odometer${className ? ` ${className}` : ""}`}
      role="img"
      aria-label={value}
    >
      {value.split("").map((ch, i) =>
        /\d/.test(ch) ? (
          <Wheel key={i} digit={Number(ch)} direction={direction} snap={snap} />
        ) : (
          <span key={i} className="odo-char">
            {ch}
          </span>
        ),
      )}
    </span>
  );
}
