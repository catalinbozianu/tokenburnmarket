"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

// Coordinates follow the chip illustration on a 120 × 80 grid, with headroom for sparks.
const vents = [
  { x: 59, y: 57, reach: 59, radius: 7, drift: 7 },
  { x: 53, y: 51, reach: 34, radius: 4, drift: -11 },
  { x: 64, y: 49, reach: 32, radius: 4, drift: 14 },
];
const palette = ["#ff6000", "#ff9d00", "#ffdb12", "#fff75b", "#fffec3"];

function drawFire(ctx: CanvasRenderingContext2D, time: number, heat: number, wind: number) {
  ctx.clearRect(0, 0, 120, 96);
  const phase = time / 320;
  for (const { x, y, reach, radius, drift } of vents) {
    // A travelling wave lifts the hot core into tapered, wind-blown tongues.
    const height = reach * (0.59 + heat * 0.45 + 0.06 * Math.sin(phase + x));
    for (let row = 0; row < height; row++) {
      const t = row / height;
      const wave = Math.sin(row * 0.21 - phase + x) + 0.35 * Math.sin(row * 0.4 - phase * 1.6);
      const center = Math.round(x + drift * t + wind * t * t + wave * (1.5 + 3 * t));
      const width = radius * (0.35 + heat * 0.65) * (1 - t ** 4) * (1 + wave * 0.2);
      ctx.globalAlpha = heat * (0.28 + t * 0.58);
      // Paint nested bands on whole pixels, leaving an orange rim around a white core.
      for (let band = 0; band < palette.length; band++) {
        const half = Math.floor(width * (1 - band / palette.length - t * t * 0.74));
        if (half < 0) break;
        ctx.fillStyle = palette[band];
        ctx.fillRect(center - half, 12 + y - row, 2 * half + 1, 1);
      }
    }
  }

  // Stagger the sparks analytically so repeated inputs never grow a particle list.
  for (let i = 0; i < 38; i++) {
    const age = (time / (930 + (i * 197) % 850) + i * 0.618) % 1;
    const spread = Math.sin(i * 42) * (10 + age * 24);
    const x = 59 + spread + wind * age + Math.sin(phase + i) * 3;
    const y = 61 - (i * 7) % 20 - age * (51 + (i * 13) % 20);
    const size = i % 5 === 0 && age < 0.72 ? 2 : 1;
    ctx.globalAlpha = heat * Math.min(1, (1 - age) * 4, age * 6);
    ctx.fillStyle = palette[Math.floor((1 - age) * 4)];
    ctx.fillRect(Math.round(x), Math.round(y), size, size);
  }
}

/** No animation loop runs while idle, off screen or under reduced motion. */
export function Burn() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const layer = canvas.current;
    const art = layer?.parentElement;
    if (!layer || !art) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let visible = false;
    let previous = 0;
    let lastY = window.scrollY;
    let fuel = 0;
    let heat = 0;
    let wind = 0;
    let target = 0;

    const reset = () => {
      cancelAnimationFrame(frame);
      frame = fuel = heat = wind = 0;
      layer.style.opacity = "0";
      art.style.removeProperty("--heat");
    };

    const animate = (now: number) => {
      if (now - previous < 1000 / 40) {
        frame = requestAnimationFrame(animate);
        return;
      }
      const ctx = layer.getContext("2d");
      if (!ctx) return reset();
      const elapsed = Math.min(now - previous, 64);
      previous = now;
      fuel *= Math.exp(-elapsed / 650);
      heat += (fuel - heat) * (1 - Math.exp(-elapsed / 100));
      wind += (target - wind) * (1 - Math.exp(-elapsed / 140));
      if (fuel < 0.015 && heat < 0.02) return reset();
      drawFire(ctx, now, Math.min(1, heat), wind);
      art.style.setProperty("--heat", heat.toFixed(3));
      layer.style.opacity = "1";
      frame = requestAnimationFrame(animate);
    };

    function ignite(amount: number, direction: number, limit: number) {
      if (!visible || motion.matches || document.hidden) return;
      target = direction;
      fuel = Math.max(fuel, Math.min(limit, fuel + amount));
      if (!frame) {
        previous = performance.now();
        frame = requestAnimationFrame(animate);
      }
    }

    const point = (event: PointerEvent) => {
      if (motion.matches || !visible) return;
      const rect = art.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      if (event.type === "pointerdown") ignite(1.35, 46 * x, 1.35);
      else ignite(0.35, 46 * x, 0.76);
    };

    function scroll() {
      const delta = window.scrollY - lastY;
      lastY = window.scrollY;
      if (delta) ignite(Math.abs(delta) / 110, Math.sign(delta) * 8, 1);
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) reset();
    });
    observer.observe(art);
    motion.addEventListener("change", reset);
    document.addEventListener("visibilitychange", reset);
    art.addEventListener("pointermove", point, { passive: true });
    art.addEventListener("pointerdown", point, { passive: true });
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", reset);
      document.removeEventListener("visibilitychange", reset);
      art.removeEventListener("pointermove", point);
      art.removeEventListener("pointerdown", point);
      window.removeEventListener("scroll", scroll);
      reset();
    };
  }, []);

  return (
    <div aria-hidden className="relative isolate">
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_closest-side,#ff7a00,transparent)]"
        style={{ opacity: "calc(.10 + var(--heat, 0) * .23)" }} />
      <Image alt="" src="/brand/burn.webp" width={1536} height={1024} sizes="(min-width: 1280px) 672px, (min-width: 768px) 53vw, 48vw" preload draggable={false}
        className="block h-auto w-full select-none" />
      <canvas ref={canvas} width={120} height={96}
        className="pointer-events-none absolute -top-[15%] left-0 w-full opacity-0 mix-blend-screen [image-rendering:pixelated]" />
    </div>
  );
}
