"use client";

// Animated vertical light backdrop for the landing hero. Cyan beams rise from
// the bottom on mobile; desktop keeps a quieter glow so the headline stays
// readable. Everything is drawn on one canvas and cleaned up on unmount.
import { useEffect, useRef } from "react";

export default function HeroBackdrop() {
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
    };

    const draw = (now: number) => {
      if (!alive) return;
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, width, height);

      const mobile = width < 768;
      const glow = ctx.createRadialGradient(
        width / 2,
        height * 1.02,
        0,
        width / 2,
        height * 1.02,
        mobile ? width * 0.95 : width * 0.55,
      );
      glow.addColorStop(0, mobile ? "rgba(33,210,237,0.24)" : "rgba(33,210,237,0.07)");
      glow.addColorStop(0.55, mobile ? "rgba(33,210,237,0.09)" : "rgba(33,210,237,0.02)");
      glow.addColorStop(1, "rgba(33,210,237,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      const step = mobile ? 9 : 16;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const sweep = ((t * (mobile ? 130 : 70)) % (width + 240)) - 120;
      for (let x = -step; x < width + step; x += step) {
        const phase = x * 0.017 + t * 1.8;
        const wave = (Math.sin(phase) + Math.sin(phase * 0.53 + 1.7)) * 0.5;
        const beamHeight = height * (mobile ? 0.78 : 0.5) * (0.45 + 0.55 * (wave + 1) / 2);
        const top = height - beamHeight;
        const highlight = Math.exp(-((x - sweep) ** 2) / (2 * 70 * 70));
        const alpha =
          (mobile ? 0.2 : 0.06) *
          (0.35 + 0.65 * (wave + 1) / 2) *
          (1 + 1.3 * highlight);
        const grad = ctx.createLinearGradient(0, top, 0, height);
        grad.addColorStop(0, "rgba(33,210,237,0)");
        grad.addColorStop(0.65, `rgba(33,210,237,${alpha * 0.45})`);
        grad.addColorStop(1, `rgba(33,210,237,${alpha})`);
        ctx.fillStyle = grad;
        ctx.fillRect(x, top, mobile ? 4 : 2, beamHeight);
      }
      ctx.restore();

      frame = requestAnimationFrame(draw);
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    frame = requestAnimationFrame(draw);

    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="hero-backdrop" aria-hidden="true" />;
}
