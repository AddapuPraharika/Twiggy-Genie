import { AnimatePresence, motion } from "framer-motion";
import { RotateCcw, Send, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CartPanel } from "../components/CartPanel";
import { DishCard } from "../components/DishCard";
import { OrderTimeline } from "../components/OrderTimeline";
import { PreviewCard } from "../components/PreviewCard";
import { ToolTrace } from "../components/ToolTrace";
import { Eta, ErrorNote, Rating, rupee } from "../components/ui";
import { useOrder } from "../hooks/useOrder";
import { useAuth } from "../context/AuthContext";
import { useAgentChat } from "../hooks/useAgentChat";
import type { Card, ChatMessage } from "../types";

const PROMPTS = ["Something spicy under ₹300 that arrives within 30 minutes", "Find vegetarian biryani", "Show restaurants nearby", "What's my usual order?"];

function CardView({ card, latestPreviewId, onConfirm, busy, clicks }: { card: Card; latestPreviewId: string | null; onConfirm: (id: string) => void; busy: boolean; clicks: Record<string, number> }) {
  if (card.kind === "restaurants") {
    let n = 0;
    return <div className="space-y-3">{card.data.map((r) => (
      <div key={r.id} className="space-y-2"><div className="flex flex-wrap items-center gap-2 text-sm"><Link to={`/restaurants/${r.id}`} className="font-bold hover:text-ember-600">{r.name}</Link><Rating value={r.rating} /><Eta min={r.eta_minutes} /><span className="text-xs text-ink-700">{r.cuisine}</span></div>
        <div className="grid gap-2 sm:grid-cols-2">{r.matching_dishes.map((d) => { n += 1; return <div key={d.id} className="relative"><span className="absolute -left-1.5 -top-1.5 z-10 grid h-5 w-5 place-items-center rounded-full bg-ink-900 text-[10px] font-bold text-white" title={`Say “add dish ${n}”`}>{n}</span><DishCard dish={d} restaurantOpen={r.is_open} /></div>; })}</div></div>))}</div>;
  }
  if (card.kind === "dishes") { let n = 0; return <div className="space-y-2"><p className="text-sm font-bold">{card.restaurant.name} · menu picks</p><div className="grid gap-2 sm:grid-cols-2">{card.data.map((d) => { n += 1; return <div key={d.id} className="relative"><span className="absolute -left-1.5 -top-1.5 z-10 grid h-5 w-5 place-items-center rounded-full bg-ink-900 text-[10px] font-bold text-white">{n}</span><DishCard dish={d} restaurantOpen={card.restaurant.is_open} /></div>; })}</div></div>; }
  if (card.kind === "preview") { const live = card.data.confirmation_id === latestPreviewId; return <PreviewCard p={card.data} onConfirm={live ? () => onConfirm(card.data.confirmation_id) : undefined} disabled={busy} stage={(clicks[card.data.confirmation_id] ?? 0) >= 1 ? 2 : 1} />; }
  if (card.kind === "order") return <div className="card space-y-3 p-4"><div className="flex items-center justify-between"><h4 className="font-display text-lg font-bold">Order {card.data.order_id}</h4><Link className="text-sm font-semibold text-ember-600" to={`/orders/${card.data.order_id}`}>Track live →</Link></div><p className="text-sm text-ink-700">{card.data.restaurant_name} · {rupee(card.data.total)}</p><OrderTimeline order={card.data} /></div>;
  return null;
}

function Bubble({ m, ...rest }: { m: ChatMessage; latestPreviewId: string | null; onConfirm: (id: string) => void; busy: boolean; clicks: Record<string, number> }) {
  if (m.role === "user") return <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-ink-900 px-4 py-2.5 text-sm text-white">{m.text}</motion.div>;
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="max-w-[95%] space-y-2">
      <ToolTrace tools={m.tools} />
      {(m.text || m.streaming) && <div className="rounded-2xl rounded-bl-md bg-white px-4 py-2.5 text-sm leading-relaxed shadow-card ring-1 ring-sun-200/60">{m.text}{m.streaming && !m.text && <span className="dots" aria-label="Genie is thinking"><span>●</span><span>●</span><span>●</span></span>}{m.streaming && m.text && <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-ember-500 align-middle" />}</div>}
      {m.cards.map((c, i) => <CardView key={i} card={c} {...rest} />)}
      {m.error && <ErrorNote>{m.error}</ErrorNote>}
    </motion.div>
  );
}

function LiveOrder({ id }: { id: string }) {
  const { order } = useOrder(id);
  if (!order) return null;
  return <div className="card p-4"><h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-ink-700">Latest order · {order.status === "DELIVERED" ? "delivered" : `~${order.eta_remaining_minutes} min`}</h3><OrderTimeline order={order} /><Link to={`/orders/${id}`} className="btn-ghost mt-3 w-full">Open live tracking</Link></div>;
}

export default function Genie() {
  const { user } = useAuth();
  const { messages, busy, send, reset } = useAgentChat();
  const [text, setText] = useState(""); const [clicks, setClicks] = useState<Record<string, number>>({});
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages]);
  const latestPreviewId = useMemo(() => {
    let id: string | null = null;
    for (const m of messages) for (const c of m.cards) { if (c.kind === "preview") id = c.data.confirmation_id; if (c.kind === "order" && c.data.status !== "CANCELLED" && c.data.timeline.length) id = null; }
    return id;
  }, [messages]);
  const submit = (e: React.FormEvent) => { e.preventDefault(); void send(text); setText(""); };
  const confirm = (id: string) => { setClicks((c) => ({ ...c, [id]: (c[id] ?? 0) + 1 })); void send("Yes, place the order", { type: "confirm", confirmation_id: id }); };
  const lastOrder = useMemo(() => { for (const m of [...messages].reverse()) for (const c of [...m.cards].reverse()) if (c.kind === "order") return c.data; return null; }, [messages]);
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <section className="card flex h-[calc(100vh-9.5rem)] min-h-[520px] flex-col overflow-hidden" aria-label="Chat with Genie">
        <header className="flex items-center justify-between border-b border-sun-200/60 px-4 py-3"><div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-ember-500 to-sun-500 text-white"><Sparkles size={18} /></span><div><h1 className="text-lg font-bold leading-none">Genie</h1><p className="text-xs text-ink-700">{user?.profile.diet} · {user?.profile.allergens.length ? `no ${user.profile.allergens.join(", ").replace("_", " ")}` : "no allergies set"}{user?.profile.budget ? ` · budget ${rupee(user.profile.budget)}` : ""}</p></div></div>
          <button className="btn-ghost !px-3 !py-2" onClick={() => void reset()} aria-label="Start a new conversation"><RotateCcw size={15} /></button></header>
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4" aria-live="polite">
          {messages.length === 0 && <div className="mx-auto max-w-md space-y-3 pt-8 text-center"><h2 className="text-2xl font-bold">What are you craving?</h2><p className="text-sm text-ink-700">Describe it naturally. Diet, allergies, budget and timing are all understood.</p>
            <div className="flex flex-wrap justify-center gap-2">{PROMPTS.map((p) => <button key={p} className="chip bg-white !px-3 !py-2 text-ink-800 ring-1 ring-sun-300/50 hover:bg-sun-50" onClick={() => void send(p)}>{p}</button>)}</div></div>}
          <AnimatePresence initial={false}>{messages.map((m) => <Bubble key={m.id} m={m} latestPreviewId={latestPreviewId} onConfirm={confirm} busy={busy} clicks={clicks} />)}</AnimatePresence>
          <div ref={end} />
        </div>
        <form onSubmit={submit} className="flex gap-2 border-t border-sun-200/60 p-3"><input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. add the second dish, make it two, remove the drink…" aria-label="Message Genie" maxLength={2000} />
          <button className="btn-primary !px-4" disabled={busy || !text.trim()} aria-label="Send"><Send size={17} /></button></form>
      </section>
      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start"><CartPanel />
        {lastOrder && <LiveOrder id={lastOrder.order_id} />}
      </aside>
    </div>
  );
}
