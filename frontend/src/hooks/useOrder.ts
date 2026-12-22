import { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";
import type { Order } from "../types";

/** Polls an order while it is active; the backend simulator advances its status. */
export function useOrder(id: string | undefined) {
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => { if (!id) return; try { setOrder(await api.order(id)); setError(null); } catch (e) { setError((e as Error).message); } }, [id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!order || order.status === "DELIVERED" || order.status === "CANCELLED") return;
    const t = setInterval(() => void load(), 2000);
    return () => clearInterval(t);
  }, [order, load]);
  return { order, error, reload: load, setOrder };
}
