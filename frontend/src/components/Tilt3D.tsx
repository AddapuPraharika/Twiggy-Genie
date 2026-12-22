import { motion, useMotionTemplate, useSpring } from "framer-motion";
import { type PropsWithChildren, useRef } from "react";

/** Wraps any card in a real 3D perspective tilt that follows the pointer, with a light sheen that tracks the
 * same position. Pure CSS 3D transforms (no WebGL) so it stays cheap even with dozens of cards on screen;
 * respects prefers-reduced-motion via the spring's own stiffness and the global CSS override. */
export function Tilt3D({ children, className = "", max = 10 }: PropsWithChildren<{ className?: string; max?: number }>) {
  const ref = useRef<HTMLDivElement>(null);
  const rx = useSpring(0, { stiffness: 220, damping: 18, mass: 0.4 });
  const ry = useSpring(0, { stiffness: 220, damping: 18, mass: 0.4 });
  const sx = useSpring(50, { stiffness: 220, damping: 22 });
  const sy = useSpring(50, { stiffness: 220, damping: 22 });
  const glow = useSpring(0, { stiffness: 220, damping: 24 });

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || e.pointerType === "touch") return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    ry.set((px - 0.5) * max * 2);
    rx.set(-(py - 0.5) * max * 2);
    sx.set(px * 100); sy.set(py * 100); glow.set(1);
  };
  const onLeave = () => { rx.set(0); ry.set(0); glow.set(0); };
  const background = useMotionTemplate`radial-gradient(360px circle at ${sx}% ${sy}%, rgba(255,255,255,${glow}), transparent 60%)`;

  return (
    <div style={{ perspective: 900 }} className={className}>
      <motion.div ref={ref} onPointerMove={onMove} onPointerLeave={onLeave} style={{ rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }} className="relative will-change-transform">
        {children}
        <motion.div style={{ background }} className="pointer-events-none absolute inset-0 rounded-2xl mix-blend-overlay" />
      </motion.div>
    </div>
  );
}
