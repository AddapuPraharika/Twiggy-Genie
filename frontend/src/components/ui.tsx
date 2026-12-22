import { Flame, Star, Clock, Leaf, Egg, Drumstick } from "lucide-react";
import { lazy, Suspense } from "react";
const GenieLamp3D = lazy(() => import("./GenieLamp3D").then((m) => ({ default: m.GenieLamp3D })));
import type { Dish } from "../types";

export const rupee = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const ART: Record<string, { from: string; to: string; glyph: string }> = {
  Biryani: { from: "#FFCA28", to: "#FF9100", glyph: "🍛" }, "South Indian": { from: "#FFDD66", to: "#F2A300", glyph: "🥞" },
  Chinese: { from: "#FF9100", to: "#EF3F36", glyph: "🥡" }, "Street Food": { from: "#FFA23C", to: "#D82E26", glyph: "🍢" },
  Healthy: { from: "#9BD17F", to: "#2F9E52", glyph: "🥗" }, "North Indian": { from: "#FFB800", to: "#F2780A", glyph: "🍲" },
  Seafood: { from: "#5BB6D6", to: "#1F6C8C", glyph: "🦐" }, Desserts: { from: "#FFA23C", to: "#EF3F36", glyph: "🍰" },
};

/** Deterministic illustrated tile per cuisine (no hotlinked photos: nothing to break, nothing to license). */
export function RestaurantArt({ cuisine, id, className = "" }: { cuisine: string; id: string; className?: string }) {
  const a = ART[cuisine] ?? { from: "#FFCA28", to: "#FF9100", glyph: "🍽️" };
  const n = [...id].reduce((s, c) => s + c.charCodeAt(0), 0);
  return (
    <div className={`relative overflow-hidden ${className}`} style={{ background: `linear-gradient(135deg, ${a.from}, ${a.to})` }} aria-hidden>
      <svg className="absolute inset-0 h-full w-full opacity-20" viewBox="0 0 100 100" preserveAspectRatio="none">
        {Array.from({ length: 6 }).map((_, i) => <circle key={i} cx={(n * (i + 3)) % 100} cy={(n * (i + 7)) % 100} r={8 + ((n + i * 5) % 22)} fill="white" />)}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-5xl drop-shadow-lg">{a.glyph}</div>
    </div>
  );
}

export function SpiceMeter({ level }: { level: number }) {
  return <span className="inline-flex items-center gap-0.5" title={`Spice ${level}/5`} aria-label={`Spice level ${level} of 5`}>{Array.from({ length: 5 }).map((_, i) => <Flame key={i} size={13} className={i < level ? "text-chili-500" : "text-sun-400/40"} fill={i < level ? "currentColor" : "none"} />)}</span>;
}

export function DietMark({ type }: { type: Dish["veg_type"] | string }) {
  const [Icon, cls] = type === "veg" ? [Leaf, "text-basil-500 ring-basil-500"] : type === "egg" ? [Egg, "text-sun-500 ring-sun-500"] : [Drumstick, "text-chili-500 ring-chili-500"];
  return <span className={`grid h-5 w-5 place-items-center rounded-[5px] bg-white ring-2 ${cls}`} title={type}><Icon size={11} /></span>;
}

export const Rating = ({ value }: { value: number }) => <span className="inline-flex items-center gap-1 rounded-md bg-basil-500 px-1.5 py-0.5 text-xs font-bold text-white"><Star size={11} fill="currentColor" />{value.toFixed(1)}</span>;
export const Eta = ({ min }: { min: number }) => <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-700"><Clock size={13} />{min} min</span>;

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <div role="status" className="flex items-center gap-3 text-sm text-ink-700"><Suspense fallback={<span className="h-4 w-4 animate-spin rounded-full border-2 border-ember-500 border-t-transparent" />}><GenieLamp3D size={40} /></Suspense>{label}</div>;
}
export const ErrorNote = ({ children }: { children: React.ReactNode }) => <div role="alert" className="rounded-xl bg-chili-500/10 px-3 py-2 text-sm text-chili-600 ring-1 ring-chili-500/20">{children}</div>;
