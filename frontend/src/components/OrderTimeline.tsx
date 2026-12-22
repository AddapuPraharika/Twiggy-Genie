import { motion } from "framer-motion";
import { Bike, Check, ChefHat, ClipboardCheck, PackageCheck, XCircle } from "lucide-react";
import type { Order } from "../types";

const STEPS = [
  { key: "PLACED", label: "Order placed", Icon: ClipboardCheck }, { key: "ACCEPTED", label: "Accepted by restaurant", Icon: Check },
  { key: "PREPARING", label: "Being prepared", Icon: ChefHat }, { key: "OUT_FOR_DELIVERY", label: "Out for delivery", Icon: Bike }, { key: "DELIVERED", label: "Delivered", Icon: PackageCheck },
] as const;

export function OrderTimeline({ order }: { order: Order }) {
  if (order.status === "CANCELLED") return <div className="flex items-center gap-2 rounded-xl bg-chili-500/10 p-3 text-sm font-semibold text-chili-600"><XCircle size={18} />This order was cancelled.</div>;
  const idx = STEPS.findIndex((s) => s.key === order.status);
  const at = Object.fromEntries(order.timeline.map((t) => [t.status, new Date(t.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })]));
  return (
    <ol className="relative space-y-4" aria-label="Order status timeline">
      {STEPS.map((s, i) => { const done = i <= idx; const current = i === idx && order.status !== "DELIVERED"; return (
        <li key={s.key} className="flex items-center gap-3" aria-current={current ? "step" : undefined}>
          <motion.span animate={current ? { scale: [1, 1.15, 1] } : { scale: 1 }} transition={{ repeat: current ? Infinity : 0, duration: 1.6 }} className={`grid h-9 w-9 place-items-center rounded-full ${done ? "bg-ember-500 text-white shadow-glow" : "bg-sun-300/50 text-ink-700/50"}`}><s.Icon size={17} /></motion.span>
          <div className="flex-1"><p className={`text-sm font-semibold ${done ? "" : "text-ink-700/50"}`}>{s.label}</p>{at[s.key] && <p className="text-xs text-ink-700">{at[s.key]}</p>}</div>
        </li>); })}
    </ol>
  );
}
