import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { api, streamChat } from "../services/api";
import type { AgentEvent, Cart, Card, ChatMessage, Order, Preview, Dish, Restaurant, RestaurantMatch } from "../types";

const uid = () => Math.random().toString(36).slice(2, 10);

/** Applies one streamed agent event to the in-flight assistant message. */
function reduce(m: ChatMessage, ev: AgentEvent): ChatMessage {
  switch (ev.type) {
    case "token": return { ...m, text: m.text + ev.text };
    case "tool_start": return { ...m, tools: [...m.tools, { id: ev.id, name: ev.name, args: ev.args, status: "running" }] };
    case "tool_end": {
      const tools = m.tools.map((t) => (t.id === ev.id ? { ...t, status: ev.ok ? ("ok" as const) : ("refused" as const), summary: ev.summary } : t));
      const cards: Card[] = [...m.cards];
      if (ev.ok) {
        if (ev.name === "search_restaurants" && ev.data.restaurants?.length) cards.push({ kind: "restaurants", data: ev.data.restaurants as RestaurantMatch[] });
        if (ev.name === "get_menu" && ev.data.dishes?.length) cards.push({ kind: "dishes", restaurant: ev.data.restaurant as Restaurant, data: ev.data.dishes.slice(0, 8) as Dish[] });
        if (ev.name === "preview_order") cards.push({ kind: "preview", data: ev.data as Preview });
        if (["place_order", "track_order", "cancel_order"].includes(ev.name)) cards.push({ kind: "order", data: ev.data as Order });
      }
      return { ...m, tools, cards };
    }
    case "error": return { ...m, error: ev.message, streaming: false };
    case "done": return { ...m, streaming: false };
    default: return m;
  }
}

export function useAgentChat() {
  const { refresh: refreshUser } = useAuth();
  const { setCart, refresh: refreshCart } = useCart();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    api.thread().then((t) => setMessages(t.messages.map((m) => ({ id: uid(), role: m.role, text: m.text, tools: [], cards: [] })))).catch(() => undefined);
  }, []);

  const send = useCallback(async (text: string, action: Record<string, unknown> | null = null) => {
    if (busy || !text.trim()) return;
    const aid = uid();
    setMessages((p) => [...p, { id: uid(), role: "user", text, tools: [], cards: [] }, { id: aid, role: "assistant", text: "", tools: [], cards: [], streaming: true }]);
    setBusy(true);
    abort.current = new AbortController();
    try {
      await streamChat(text, action, (ev) => {
        if (ev.type === "tool_end" && ev.ok && (ev.name === "add_to_cart" || ev.name === "view_cart")) setCart(ev.data as Cart);
        if (ev.type === "tool_end" && ev.ok && ev.name === "update_budget") void refreshUser();
        setMessages((p) => p.map((m) => (m.id === aid ? reduce(m, ev) : m)));
      }, abort.current.signal);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setMessages((p) => p.map((m) => (m.id === aid ? { ...m, streaming: false, error: "Connection lost. Please try again." } : m)));
    } finally {
      setMessages((p) => p.map((m) => (m.id === aid ? { ...m, streaming: false } : m)));
      setBusy(false);
      void refreshCart();
    }
  }, [busy, setCart, refreshCart, refreshUser]);

  const reset = useCallback(async () => { abort.current?.abort(); await api.resetThread(); setMessages([]); setBusy(false); }, []);
  return { messages, busy, send, reset };
}
