import { motion } from "framer-motion";
import { AlertTriangle, BadgeCheck, MapPin, ShieldCheck, Timer } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CartPanel } from "../components/CartPanel";
import { ErrorNote, Spinner, rupee } from "../components/ui";
import { useCart } from "../context/CartContext";
import { api, ApiError } from "../services/api";
import type { Preview } from "../types";

export function CartPage() {
  const { cart } = useCart();
  return <div className="mx-auto max-w-xl space-y-4"><h1 className="text-3xl font-bold">Your cart</h1>{cart && cart.items.length > 0 ? <CartLines /> : <div className="card p-8 text-center text-ink-700">Your cart is empty. <Link className="font-semibold text-ember-600" to="/genie">Ask Genie</Link> or <Link className="font-semibold text-ember-600" to="/discover">browse</Link>.</div>}</div>;
}
function CartLines() { return <CartPanel />; }

/** Order confirmation: a server-issued preview (confirmation_id) that must be explicitly confirmed. */
export default function Checkout() {
  const nav = useNavigate(); const { refresh } = useCart();
  const [p, setP] = useState<Preview | null>(null); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<1 | 2>(1); const [ack, setAck] = useState(false); const [left, setLeft] = useState(0);
  const load = useCallback(async () => { setErr(null); try { const pv = await api.preview(); setP(pv); setLeft(pv.expires_in_seconds); setStage(1); setAck(false); } catch (e) { setErr(e instanceof ApiError ? e.message : "Could not create a preview"); } }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!p) return; const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000); return () => clearInterval(t); }, [p]);
  const place = async () => {
    if (!p) return;
    if (p.requires_extra_confirmation && stage === 1) { setStage(2); return; }
    setBusy(true); setErr(null);
    try { const o = await api.place(p.confirmation_id, p.requires_extra_confirmation); await refresh(); nav(`/orders/${o.order_id}`); }
    catch (e) { setErr(e instanceof ApiError ? e.message : "Could not place the order"); if (e instanceof ApiError && ["CONFIRMATION_EXPIRED", "CART_MODIFIED", "CONFIRMATION_SUPERSEDED"].includes(e.code)) setP(null); }
    finally { setBusy(false); }
  };
  if (err && !p) return <div className="mx-auto max-w-xl space-y-3"><ErrorNote>{err}</ErrorNote><div className="flex gap-2"><button className="btn-primary" onClick={() => void load()}>Create a new preview</button><Link className="btn-ghost" to="/cart">Back to cart</Link></div></div>;
  if (!p) return <Spinner label="Preparing your order preview" />;
  const expired = left === 0;
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-xl space-y-4">
      <h1 className="text-3xl font-bold">Confirm your order</h1>
      <div className="card overflow-hidden"><div className="flex items-center justify-between bg-gradient-to-r from-ember-500 to-sun-500 px-5 py-2 text-xs font-bold uppercase tracking-wider text-white"><span>Preview · nothing is ordered yet</span><span aria-live="off">{expired ? "Expired" : `Valid for ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</span></div>
        <div className="space-y-3 p-5"><h2 className="text-xl font-bold">{p.restaurant_name}</h2>
          <ul className="divide-y divide-sun-200/60 text-sm">{p.items.map((i) => <li key={i.dish_id} className="flex justify-between py-2"><span>{i.quantity} × {i.name}</span><b>{rupee(i.line_total)}</b></li>)}</ul>
          <div className="flex items-baseline justify-between border-t border-dashed border-sun-400/50 pt-3"><span>Total</span><b className="text-2xl">{rupee(p.total)}</b></div>
          <div className="flex flex-wrap gap-4 text-sm text-ink-700"><span className="inline-flex items-center gap-1"><Timer size={15} />~{p.eta_minutes} min</span><span className="inline-flex items-center gap-1"><MapPin size={15} />{p.delivery_address}</span></div>
          <p className="flex items-center gap-2 text-xs text-ink-700"><ShieldCheck size={14} className="text-basil-500" />Diet and allergies were re-checked by the server just now.</p>
          {p.requires_extra_confirmation && stage === 2 && <div className="space-y-2 rounded-xl bg-chili-500/10 p-3 ring-1 ring-chili-500/30"><p className="flex items-start gap-2 text-sm font-semibold text-chili-600"><AlertTriangle size={16} className="mt-0.5 shrink-0" />This is a large order of {rupee(p.total)}, above ₹2,000.</p>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} />I confirm I want to spend {rupee(p.total)} on this order.</label></div>}
          {err && <ErrorNote>{err}</ErrorNote>}
          <div className="flex gap-2"><button className="btn-primary flex-1" disabled={busy || expired || (stage === 2 && !ack)} onClick={() => void place()}><BadgeCheck size={17} />{p.requires_extra_confirmation && stage === 1 ? "Continue" : busy ? "Placing…" : `Place order · ${rupee(p.total)}`}</button><Link to="/cart" className="btn-ghost">Edit cart</Link></div>
          {expired && <button className="btn-dark w-full" onClick={() => void load()}>Preview expired. Create a new one</button>}</div></div>
    </motion.div>
  );
}
