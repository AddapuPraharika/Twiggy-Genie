import { AnimatePresence, motion } from "framer-motion";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { DietMark, ErrorNote, rupee } from "./ui";

export function CartPanel({ compact = false }: { compact?: boolean }) {
  const { cart, add, clear } = useCart();
  const [err, setErr] = useState<string | null>(null);
  const change = async (id: string, q: number) => { setErr(await add(id, q, { set_quantity: true })); };
  const empty = !cart || cart.items.length === 0;
  const pct = cart?.budget ? Math.min(100, Math.round((cart.total / cart.budget) * 100)) : 0;
  return (
    <section aria-label="Your cart" className="card flex flex-col gap-3 p-4">
      <header className="flex items-center justify-between"><h2 className="flex items-center gap-2 text-lg font-bold"><ShoppingBag size={18} className="text-ember-500" />Your cart</h2>
        {!empty && <button className="text-xs text-ink-700 hover:text-chili-500" onClick={() => void clear()} aria-label="Clear cart"><Trash2 size={15} /></button>}</header>
      {empty ? <p className="py-6 text-center text-sm text-ink-700/60">Nothing yet. Ask Genie for something tasty.</p> : (
        <>
          <p className="text-xs font-medium text-ink-700">from {cart.restaurant_name}</p>
          <ul className="space-y-2.5">
            <AnimatePresence initial={false}>{cart.items.map((i) => (
              <motion.li key={i.dish_id} layout initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="flex items-center gap-2">
                <DietMark type={i.veg_type} /><span className="min-w-0 flex-1 truncate text-sm">{i.name}</span>
                <span className="inline-flex items-center rounded-lg ring-1 ring-sun-300/50">
                  <button className="p-1.5" onClick={() => void change(i.dish_id, i.quantity - 1)} aria-label={`Decrease ${i.name}`}><Minus size={13} /></button>
                  <span className="w-5 text-center text-sm font-semibold" aria-live="polite">{i.quantity}</span>
                  <button className="p-1.5" onClick={() => void change(i.dish_id, i.quantity + 1)} aria-label={`Increase ${i.name}`}><Plus size={13} /></button></span>
                <span className="w-14 text-right text-sm font-semibold">{rupee(i.line_total)}</span>
              </motion.li>))}</AnimatePresence>
          </ul>
          <div className="flex items-baseline justify-between border-t border-dashed border-sun-400/40 pt-3"><span className="text-sm text-ink-700">Total</span><motion.b key={cart.total} initial={{ scale: 1.15 }} animate={{ scale: 1 }} className="text-xl">{rupee(cart.total)}</motion.b></div>
          {cart.budget && <div aria-label={`Budget used ${pct}%`}><div className="h-1.5 overflow-hidden rounded-full bg-sun-300/50"><div className={`h-full rounded-full transition-all ${pct >= 90 ? "bg-chili-500" : "bg-basil-500"}`} style={{ width: `${pct}%` }} /></div><p className="mt-1 text-[11px] text-ink-700">{rupee(cart.total)} of your {rupee(cart.budget)} budget</p></div>}
          {err && <ErrorNote>{err}</ErrorNote>}
          {!compact && <Link to="/checkout" className="btn-primary">Review &amp; confirm</Link>}
          {compact && <Link to="/checkout" className="btn-primary">Checkout</Link>}
        </>
      )}
    </section>
  );
}
