"use client";

import { useEffect, useRef } from "react";
import styles from "./landing.module.css";

type Star = { x: number; y: number; size: number; alpha: number; phase: number };

export default function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0, height = 0, frame = 0, stars: Star[] = [];
    const pointer = { x: -1000, y: -1000 };
    const resize = () => {
      width = canvas.clientWidth; height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr; canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = Array.from({ length: Math.min(220, Math.floor(width * height / 6500)) }, () => ({ x: Math.random() * width, y: Math.random() * height, size: Math.random() * 1.3 + .35, alpha: Math.random() * .6 + .2, phase: Math.random() * 6 }));
    };
    const move = (event: PointerEvent) => { const rect = canvas.getBoundingClientRect(); pointer.x = event.clientX - rect.left; pointer.y = event.clientY - rect.top; };
    const leave = () => { pointer.x = -1000; pointer.y = -1000; };
    const draw = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const star of stars) {
        const driftX = reduced.matches ? 0 : Math.sin(time * .00018 + star.phase) * 14;
        const driftY = reduced.matches ? 0 : Math.cos(time * .00014 + star.phase) * 10;
        const x = star.x + driftX, y = star.y + driftY;
        const dx = x - pointer.x, dy = y - pointer.y;
        const distance = Math.hypot(dx, dy) || 1;
        const push = reduced.matches ? 0 : Math.max(0, 1 - distance / 150) * 36;
        const twinkle = reduced.matches ? 1 : .75 + Math.sin(time * .001 + star.phase) * .25;
        ctx.beginPath(); ctx.fillStyle = `rgba(216, 226, 255, ${star.alpha * twinkle})`;
        ctx.arc(x + dx / distance * push, y + dy / distance * push, star.size, 0, Math.PI * 2); ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    };
    resize(); frame = requestAnimationFrame(draw);
    window.addEventListener("resize", resize); window.addEventListener("pointermove", move); window.addEventListener("pointerout", leave);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", resize); window.removeEventListener("pointermove", move); window.removeEventListener("pointerout", leave); };
  }, []);
  return <canvas ref={ref} className={styles.starfield} aria-hidden="true" />;
}
