"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";

/** Slide-to-confirm used on mobile confirm drawers. */
export default function SlideToConfirm({
  onConfirm,
  disabled,
  label = "Slide to confirm",
  doneLabel = "Confirmed",
}: {
  onConfirm: () => void;
  disabled?: boolean;
  label?: string;
  doneLabel?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLSpanElement>(null);
  const [dragging, setDragging] = useState(false);
  const [x, setX] = useState(0);
  const [done, setDone] = useState(false);
  const startX = useRef(0);
  const startOffset = useRef(0);

  const maxOffset = useCallback(() => {
    const track = trackRef.current;
    const knob = knobRef.current;
    if (!track || !knob) return 0;
    return Math.max(0, track.clientWidth - knob.offsetWidth - 8);
  }, []);

  useEffect(() => {
    if (disabled) {
      setX(0);
      setDone(false);
      setDragging(false);
    }
  }, [disabled]);

  const reset = useCallback(() => {
    setX(0);
    setDone(false);
    setDragging(false);
  }, []);

  const begin = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (disabled || done) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    startX.current = e.clientX;
    startOffset.current = x;
    setDragging(true);
  };

  const move = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!dragging || disabled || done) return;
    const max = maxOffset();
    const next = Math.min(max, Math.max(0, startOffset.current + (e.clientX - startX.current)));
    setX(next);
  };

  const end = () => {
    if (!dragging || disabled || done) return;
    const max = maxOffset();
    if (x >= max * 0.85 && max > 0) {
      setX(max);
      setDone(true);
      setDragging(false);
      onConfirm();
      // The parent either shows success or re-enables; reset safely.
      window.setTimeout(reset, 0);
    } else {
      setX(0);
      setDragging(false);
    }
  };

  const key = (e: React.KeyboardEvent<HTMLSpanElement>) => {
    if (disabled || done) return;
    if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") {
      e.preventDefault();
      setX(maxOffset());
      setDone(true);
      onConfirm();
      window.setTimeout(reset, 0);
    }
  };

  return (
    <div
      ref={trackRef}
      className={`slide-to-confirm${done ? " done" : ""}${dragging ? " dragging" : ""}${
        disabled ? " disabled" : ""
      }`}
      aria-label={label}
    >
      <span className="slide-to-confirm-fill" style={{ width: `${x + 4}px` }} />
      <span className="slide-to-confirm-label">{done ? doneLabel : label}</span>
      <span
        ref={knobRef}
        className="slide-to-confirm-knob"
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        style={{ transform: `translateX(${x}px)` }}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={() => {
          // A cancelled gesture (system swipe, lost capture) is not a confirm.
          setX(0);
          setDragging(false);
        }}
        onKeyDown={key}
      >
        <ArrowRight size={16} strokeWidth={2.4} />
      </span>
    </div>
  );
}
