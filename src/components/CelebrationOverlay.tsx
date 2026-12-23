import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Award, Crown, Flame, Gift, Sparkles, Users, X } from 'lucide-react';
import { EASE_SETTLE, SPRING_SNAPPY } from '../lib/motion.ts';
import type { RewardCelebration } from '../types.ts';

interface CelebrationOverlayProps {
  celebrations: RewardCelebration[];
  onDone: () => void;
}

const CONFETTI_PIECES = Array.from({ length: 18 }, (_, i) => {
  const angle = (i / 18) * Math.PI * 2;
  const radius = 110 + (i % 3) * 38;
  return {
    id: i,
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius - 20,
    rotate: (i % 2 === 0 ? 1 : -1) * (120 + i * 18),
    color: i % 3 === 0 ? '#84CC16' : i % 3 === 1 ? '#F6F4ED' : '#F59E0B',
    size: i % 4 === 0 ? 'h-3 w-3 rounded-full' : 'h-2.5 w-4 rounded-xs',
  };
});

export function CelebrationOverlay({ celebrations, onDone }: CelebrationOverlayProps) {
  const [index, setIndex] = useState(0);
  const current = celebrations[index];

  if (!current) return null;

  const isLast = index >= celebrations.length - 1;

  const Icon =
    current.type === 'LEVEL_UP'
      ? Crown
      : current.type === 'BADGE'
        ? Award
        : current.type === 'STREAK'
          ? Flame
          : current.type === 'REFERRAL'
            ? Users
            : Gift;

  const label =
    current.type === 'LEVEL_UP'
      ? 'LEVEL UP!'
      : current.type === 'BADGE'
        ? 'BADGE UNLOCKED'
        : current.type === 'STREAK'
          ? 'STREAK MILESTONE'
          : current.type === 'REFERRAL'
            ? 'REFERRAL REWARD'
            : 'SURPRISE DROP';

  const handleNext = () => {
    if (isLast) {
      onDone();
    } else {
      setIndex((i) => i + 1);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-[#0B2A1E]/70 px-4 backdrop-blur-sm"
      onClick={handleNext}
    >
      <div className="relative flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
        {/* Confetti burst */}
        <AnimatePresence mode="wait">
          <div key={current.id} className="pointer-events-none absolute inset-0 flex items-center justify-center">
            {CONFETTI_PIECES.map((piece) => (
              <motion.span
                key={piece.id}
                initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
                animate={{
                  x: piece.x,
                  y: piece.y,
                  scale: [0, 1.15, 0.85],
                  opacity: [1, 1, 0],
                  rotate: piece.rotate,
                }}
                transition={{ duration: 1.05, ease: EASE_SETTLE }}
                style={{ backgroundColor: piece.color }}
                className={`absolute ${piece.size}`}
              />
            ))}
          </div>
        </AnimatePresence>

        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            initial={{ opacity: 0, scale: 0.82, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: -12 }}
            transition={SPRING_SNAPPY}
            className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-[#84CC16]/35 bg-[#113C2B] p-8 text-center text-[#F6F4ED] shadow-[0_28px_70px_-20px_rgba(11,42,30,0.8)]"
          >
            <button
              type="button"
              onClick={onDone}
              aria-label="Close celebration"
              className="absolute top-4 right-4 rounded-full p-1.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <motion.div
              initial={{ scale: 0.4, rotate: -18 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ ...SPRING_SNAPPY, delay: 0.08 }}
              className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl border border-[#84CC16]/50 bg-[#0B2A1E] shadow-[0_0_40px_rgba(132,204,22,0.3)]"
            >
              <Icon className="h-10 w-10 text-[#84CC16]" />
            </motion.div>

            <p className="mt-5 inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-widest text-[#84CC16] uppercase">
              <Sparkles className="h-3.5 w-3.5" />
              {label}
            </p>

            <h2 className="font-display mt-2 text-2xl font-semibold tracking-tight text-white">
              {current.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#C7DDD2]">{current.subtitle}</p>

            {(current.points || current.xp) && (
              <div className="mt-5 flex items-center justify-center gap-3 font-mono text-xs tabular-nums">
                {current.points ? (
                  <span className="rounded-full bg-[#84CC16]/15 px-3.5 py-1.5 font-semibold text-[#84CC16]">
                    +{current.points} pts
                  </span>
                ) : null}
                {current.xp ? (
                  <span className="rounded-full bg-white/10 px-3.5 py-1.5 font-semibold text-white">
                    +{current.xp} XP
                  </span>
                ) : null}
              </div>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleNext}
              className="mt-7 w-full rounded-full bg-[#84CC16] px-6 py-2.5 text-sm font-semibold text-[#0B2A1E] transition-colors hover:bg-[#9BE22B]"
            >
              {isLast ? 'Awesome!' : `Next (${index + 1}/${celebrations.length})`}
            </motion.button>
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
