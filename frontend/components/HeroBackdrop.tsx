"use client";

// Animated vertical light backdrop for the landing hero. Orange beams rise from
// the bottom on mobile; desktop keeps a quieter glow so the headline stays
// readable. Everything is drawn on one canvas and cleaned up on unmount.
import { useEffect, useRef } from "react";

export default function HeroBackdrop({ variant = "hero" }: { variant?: "hero" | "card" }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let frame = 0;
    let width = 0;
    let height = 0;
    let alive = true;
    const start = performance.now();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Under reduced motion the canvas is a still image: repaint on resize
      // instead of running the animation loop.
      if (reduce) draw(performance.now());
    };

    const draw = (now: number) => {
      if (!alive) return;
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, width, height);

      const card = variant === "card";
      const mobile = width < 768;
      // Desktop: beams rise from the left. Mobile: from the lower right.
      // Cards get a centred, full-height fountain behind the phone mock.
      const regionStart = card ? width * 0.04 : mobile ? width * 0.26 : width * 0.02;
      const regionEnd = card ? width * 0.99 : mobile ? width * 1.02 : width * 0.62;
      const peak = card ? width * 0.5 : mobile ? width * 0.82 : width * 0.22;
      const topBase = height * (card ? 0.04 : mobile ? 0.4 : 0.36);

      const glow = ctx.createRadialGradient(
        peak,
        height * 0.98,
        0,
        peak,
        height * 0.98,
        mobile ? width * 0.62 : width * 0.42,
      );
      glow.addColorStop(0, mobile ? "rgba(237,99,50,0.22)" : "rgba(237,99,50,0.15)");
      glow.addColorStop(0.5, mobile ? "rgba(237,99,50,0.08)" : "rgba(237,99,50,0.05)");
      glow.addColorStop(1, "rgba(237,99,50,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      const sweep = regionStart + ((t * (mobile ? 90 : 120)) % (regionEnd - regionStart));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let x = regionStart; x < regionEnd; x += card ? 9 : 7) {
        const dx = (x - peak) / (card ? width * 0.3 : mobile ? width * 0.28 : width * 0.22);
        const envelope = Math.exp(-dx * dx * 1.1);
        if (envelope < 0.02) continue;
        const phase = x * 0.045 + t * 2.2;
        const flicker = 0.55 + 0.45 * Math.sin(phase) * Math.sin(phase * 0.37 + 1.1);
        const top = topBase + Math.sin(phase * 0.7) * height * 0.05 + (1 - envelope) * height * 0.12;
        const boost = Math.exp(-((x - sweep) ** 2) / (2 * 55 * 55));
        const alpha = (card ? 0.3 : mobile ? 0.34 : 0.26) * envelope * flicker * (0.85 + 0.9 * boost);
        const grad = ctx.createLinearGradient(0, top, 0, height);
        grad.addColorStop(0, "rgba(237,99,50,0)");
        grad.addColorStop(0.45, `rgba(237,99,50,${alpha * 0.35})`);
        grad.addColorStop(1, `rgba(237,99,50,${alpha})`);
        ctx.fillStyle = grad;
        ctx.fillRect(x, top, 2, height - top);
      }
      ctx.restore();

      if (!reduce) frame = requestAnimationFrame(draw);
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    if (!reduce) frame = requestAnimationFrame(draw);

    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [variant]);

  return <canvas ref={ref} className="hero-backdrop" aria-hidden="true" />;
}
