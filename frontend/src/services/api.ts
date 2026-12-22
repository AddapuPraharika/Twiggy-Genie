import type { AgentEvent, Cart, Menu, Order, Preview, Profile, SearchResult, User, Restaurant } from "../types";

const TOKEN_KEY = "twiggy.token";
/** Empty in dev (Vite proxies /api). In production set VITE_API_URL to the Render backend, e.g. https://twiggy-api.onrender.com */
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";
export const tokenStore = { get: () => localStorage.getItem(TOKEN_KEY), set: (t: string) => localStorage.setItem(TOKEN_KEY, t), clear: () => localStorage.removeItem(TOKEN_KEY) };

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number, public details?: Record<string, unknown>) { super(message); }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const t = tokenStore.get();
  const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = json.error ?? { code: "HTTP_ERROR", message: res.statusText };
    throw new ApiError(e.code, e.message, res.status, e.details);
  }
  return json as T;
}

const qs = (o: Record<string, unknown>) => { const p = new URLSearchParams(); Object.entries(o).forEach(([k, v]) => v !== undefined && v !== "" && v !== null && p.set(k, String(v))); const s = p.toString(); return s ? `?${s}` : ""; };

export const api = {
  signup: (b: { email: string; password: string; name: string; profile: Partial<Profile> }) => request<{ token: string; user: User }>("POST", "/api/auth/signup", b),
  login: (b: { email: string; password: string }) => request<{ token: string; user: User }>("POST", "/api/auth/login", b),
  me: () => request<User>("GET", "/api/me"),
  patchProfile: (b: Partial<Profile> & { clear_budget?: boolean }) => request<User>("PATCH", "/api/me/profile", b),
  search: (f: Record<string, unknown>) => request<SearchResult>("GET", `/api/restaurants${qs(f)}`),
  menu: (id: string, f: Record<string, unknown> = {}) => request<Menu>("GET", `/api/restaurants/${id}/menu${qs(f)}`),
  restaurant: (id: string) => request<Restaurant>("GET", `/api/restaurants/${id}`),
  cart: () => request<Cart>("GET", "/api/cart"),
  addToCart: (dish_id: string, quantity = 1, opts: { set_quantity?: boolean; replace_cart?: boolean } = {}) => request<Cart>("POST", "/api/cart/items", { dish_id, quantity, ...opts }),
  clearCart: () => request<Cart>("DELETE", "/api/cart"),
  preview: () => request<Preview>("POST", "/api/orders/preview"),
  pending: () => request<Preview | null>("GET", "/api/confirmations/pending"),
  place: (confirmation_id: string, extra_confirmation = false) => request<Order>("POST", "/api/orders", { confirmation_id, extra_confirmation }),
  orders: () => request<Order[]>("GET", "/api/orders"),
  order: (id: string) => request<Order>("GET", `/api/orders/${id}`),
  cancel: (id: string) => request<Order>("POST", `/api/orders/${id}/cancel`),
  thread: () => request<{ messages: { role: "user" | "assistant"; text: string }[] }>("GET", "/api/agent/thread"),
  resetThread: () => request<void>("DELETE", "/api/agent/thread"),
};

/** POST + Server-Sent-Events (EventSource cannot send auth headers or bodies, so we parse the stream ourselves). */
export async function streamChat(message: string, action: Record<string, unknown> | null, onEvent: (e: AgentEvent) => void, signal?: AbortSignal): Promise<void> {
  const res = await fetch(BASE + "/api/agent/chat", { method: "POST", signal, headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenStore.get()}` }, body: JSON.stringify({ message, action }) });
  if (!res.ok || !res.body) {
    const j = await res.json().catch(() => ({}));
    onEvent({ type: "error", code: j.error?.code ?? "HTTP_ERROR", message: j.error?.message ?? res.statusText });
    return;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const frame = buf.slice(0, i); buf = buf.slice(i + 2);
      const line = frame.split("\n").find((l) => l.startsWith("data: "));
      if (line) onEvent(JSON.parse(line.slice(6)) as AgentEvent);
    }
  }
}
