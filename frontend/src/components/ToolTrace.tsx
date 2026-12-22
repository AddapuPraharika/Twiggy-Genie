import { motion } from "framer-motion";
import { CheckCircle2, Loader2, ShieldAlert, Wrench } from "lucide-react";
import type { ToolCall } from "../types";

const LABEL: Record<string, string> = { search_restaurants: "Searching restaurants", get_menu: "Reading menu", add_to_cart: "Updating cart", view_cart: "Checking cart", preview_order: "Preparing order preview", place_order: "Placing order", track_order: "Tracking order", cancel_order: "Cancelling order", update_budget: "Updating budget", get_usual_order: "Looking up usual order" };

/** The visible tool-execution trace: what Genie actually did, in order, including refusals by the safety layer. */
export function ToolTrace({ tools }: { tools: ToolCall[] }) {
  if (!tools.length) return null;
  return (
    <ul className="mb-2 space-y-1" aria-label="Tool calls">
      {tools.map((t) => (
        <motion.li key={t.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }}
          className={`flex items-start gap-2 rounded-lg px-2.5 py-1.5 font-mono text-[11px] leading-snug ring-1 ${t.status === "refused" ? "bg-sun-100 text-ink-800 ring-sun-500/40" : "bg-ink-900/[.04] text-ink-700 ring-sun-300/50"}`}>
          {t.status === "running" ? <Loader2 size={13} className="mt-0.5 shrink-0 animate-spin text-ember-500" /> : t.status === "ok" ? <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-basil-500" /> : <ShieldAlert size={13} className="mt-0.5 shrink-0 text-chili-500" />}
          <span><Wrench size={10} className="mr-1 inline opacity-50" /><b>{t.name}</b> <span className="opacity-60">{LABEL[t.name] ?? ""}</span>{t.summary && <span className="block opacity-80">{t.summary}</span>}</span>
        </motion.li>))}
    </ul>
  );
}
