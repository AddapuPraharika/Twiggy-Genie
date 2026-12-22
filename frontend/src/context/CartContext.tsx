import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, ApiError } from "../services/api";
import type { Cart } from "../types";
import { useAuth } from "./AuthContext";

interface CartCtx { cart: Cart | null; refresh: () => Promise<void>; setCart: (c: Cart) => void; add: (dishId: string, qty?: number, o?: { set_quantity?: boolean; replace_cart?: boolean }) => Promise<string | null>; clear: () => Promise<void> }
const Ctx = createContext<CartCtx | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [cart, setCart] = useState<Cart | null>(null);
  const refresh = useCallback(async () => { if (user) setCart(await api.cart().catch(() => null)); else setCart(null); }, [user]);
  useEffect(() => { void refresh(); }, [refresh]);
  const value = useMemo<CartCtx>(() => ({
    cart, refresh, setCart,
    /** Returns null on success, or the server's human-readable refusal (allergen, diet, budget, closed...). */
    add: async (id, qty = 1, o = {}) => { try { setCart(await api.addToCart(id, qty, o)); return null; } catch (e) { return e instanceof ApiError ? e.message : "Something went wrong"; } },
    clear: async () => setCart(await api.clearCart()),
  }), [cart, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useCart = () => { const c = useContext(Ctx); if (!c) throw new Error("CartProvider missing"); return c; };
