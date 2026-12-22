import { motion } from "framer-motion";
import { AlertTriangle, BadgeCheck, MapPin, Timer } from "lucide-react";
import type { Preview } from "../types";
import { rupee } from "./ui";

/** Order preview inside the chat. The Confirm button sends a structured action bound to THIS confirmation_id. */
export function PreviewCard({ p, onConfirm, disabled, stage }: { p: Preview; onConfirm?: () => void; disabled?: boolean; stage?: number }) {
  const second = p.requires_extra_confirmation && stage === 2;
  return (
    <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="card overflow-hidden ring-2 ring-ember-500/40">
      <div className="bg-gradient-to-r from-ember-500 to-sun-500 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white">Order preview · nothing is ordered yet</div>
      <div className="space-y-2 p-4">
        <h4 className="font-display text-lg font-bold">{p.restaurant_name}</h4>
        <ul className="divide-y divide-sun-200/60 text-sm">{p.items.map((i) => <li key={i.dish_id} className="flex justify-between py-1.5"><span>{i.quantity} × {i.name}</span><b>{rupee(i.line_total)}</b></li>)}</ul>
        <div className="flex items-baseline justify-between border-t border-dashed border-sun-400/50 pt-2"><span>Total</span><b className="text-xl">{rupee(p.total)}</b></div>
        <div className="flex flex-wrap gap-3 text-xs text-ink-700"><span className="inline-flex items-center gap-1"><Timer size={13} />~{p.eta_minutes} min</span><span className="inline-flex items-center gap-1"><MapPin size={13} />{p.delivery_address}</span></div>
        {p.requires_extra_confirmation && <p className="flex items-start gap-2 rounded-lg bg-sun-100 p-2 text-xs"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-ember-600" />Orders above ₹2,000 need you to confirm twice.</p>}
        {onConfirm && <button className="btn-primary w-full" onClick={onConfirm} disabled={disabled}><BadgeCheck size={16} />{second ? `Yes, confirm ${rupee(p.total)} again` : "Confirm & place order"}</button>}
      </div>
    </motion.div>
  );
}
