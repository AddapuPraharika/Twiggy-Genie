import { XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { OrderTimeline } from "../components/OrderTimeline";
import { ErrorNote, Spinner, rupee } from "../components/ui";
import { useOrder } from "../hooks/useOrder";
import { api } from "../services/api";
import type { Order } from "../types";

export function OrderTracking() {
  const { id } = useParams();
  const { order, error, setOrder } = useOrder(id);
  const [err, setErr] = useState<string | null>(null);
  if (error && !order) return <ErrorNote>{error}</ErrorNote>;
  if (!order) return <Spinner label="Finding your order" />;
  const done = order.status === "DELIVERED";
  return (
    <div className="mx-auto grid max-w-3xl gap-4 md:grid-cols-2">
      <div className="card space-y-4 p-5"><div><p className="text-xs font-bold uppercase tracking-wider text-ink-700">Order {order.order_id}</p><h1 className="text-2xl font-bold">{done ? "Delivered. Enjoy!" : order.status === "CANCELLED" ? "Order cancelled" : "On its way"}</h1>
        {!done && order.status !== "CANCELLED" && <p className="text-sm text-ink-700">About <b>{order.eta_remaining_minutes} min</b> to go</p>}</div>
        <OrderTimeline order={order} />
        {order.cancellable && <button className="btn-ghost w-full text-chili-600" onClick={async () => { try { setOrder(await api.cancel(order.order_id)); } catch (e) { setErr((e as Error).message); } }}><XCircle size={16} />Cancel order</button>}
        {err && <ErrorNote>{err}</ErrorNote>}</div>
      <div className="card space-y-3 p-5"><h2 className="text-lg font-bold">{order.restaurant_name}</h2>
        <ul className="divide-y divide-sun-200/60 text-sm">{order.items.map((i) => <li key={i.dish_id} className="flex justify-between py-2"><span>{i.quantity} × {i.name}</span><b>{rupee(i.line_total)}</b></li>)}</ul>
        <div className="flex justify-between border-t border-dashed border-sun-400/50 pt-3"><span>Total paid</span><b className="text-xl">{rupee(order.total)}</b></div><p className="text-xs text-ink-700">Delivering to {order.delivery_address}</p></div>
    </div>
  );
}

export function OrdersList() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  useEffect(() => { void api.orders().then(setOrders); }, []);
  if (!orders) return <Spinner label="Loading orders" />;
  return <div className="mx-auto max-w-2xl space-y-3"><h1 className="text-3xl font-bold">Your orders</h1>
    {orders.length === 0 ? <div className="card p-8 text-center text-ink-700">No orders yet. <Link to="/genie" className="font-semibold text-ember-600">Ask Genie</Link></div> :
      orders.map((o) => <Link key={o.order_id} to={`/orders/${o.order_id}`} className="card flex items-center justify-between p-4 transition hover:-translate-y-0.5"><div><p className="font-bold">{o.restaurant_name}</p><p className="text-xs text-ink-700">{o.order_id} · {new Date(o.placed_at).toLocaleString()}</p></div><div className="text-right"><b>{rupee(o.total)}</b><p className="text-xs font-semibold text-ember-600">{o.status.replace(/_/g, " ")}</p></div></Link>)}</div>;
}
