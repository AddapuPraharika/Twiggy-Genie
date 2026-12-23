import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  Clock,
  XCircle,
  Package,
  FileText,
  Download,
  CreditCard,
  Coins,
  Star,
} from 'lucide-react';
import { apiFetch, getActiveBearerToken } from '../lib/api.ts';
import { downloadInvoicePdf } from '../lib/invoicePdf.ts';
import { WriteReviewModal } from './WriteReviewModal.tsx';
import { EASE_SETTLE, SPRING_SNAPPY } from '../lib/motion.ts';
import type {
  InvoiceRecord,
  OrderRecord,
  OrderStatus,
  PaymentTransactionItem,
} from '../types.ts';

const LIFECYCLE_STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: 'PLACED', label: 'Placed' },
  { status: 'ACCEPTED', label: 'Accepted' },
  { status: 'PREPARING', label: 'Preparing' },
  { status: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { status: 'DELIVERED', label: 'Delivered' },
];

function paymentStatusLabel(status: string | undefined): string {
  switch (status) {
    case 'PAID':
    case 'CAPTURED':
    case 'AUTHORIZED':
      return 'Paid';
    case 'COD_PENDING':
      return 'COD Pending';
    case 'REFUNDED':
      return 'Refunded';
    case 'FAILED':
      return 'Failed';
    case 'CREATED':
      return 'Initiated';
    default:
      return status ?? 'COD Pending';
  }
}

function formatPaymentMethod(method: string | undefined): string {
  switch (method?.toLowerCase()) {
    case 'upi':
      return 'UPI';
    case 'gpay':
      return 'Google Pay (UPI)';
    case 'phonepe':
      return 'PhonePe (UPI)';
    case 'paytm':
      return 'Paytm (UPI / Wallet)';
    case 'card_debit':
      return 'Debit Card';
    case 'card_credit':
      return 'Credit Card';
    case 'cod':
      return 'Cash on Delivery (COD)';
    default:
      return method ?? 'Cash on Delivery (COD)';
  }
}

function paymentStatusColor(status: string | undefined): string {
  switch (status) {
    case 'PAID':
    case 'CAPTURED':
    case 'AUTHORIZED':
      return 'text-[#113C2B]';
    case 'FAILED':
    case 'REFUNDED':
      return 'text-[#C2410C]';
    default:
      return 'text-[#9A3412]';
  }
}

interface OrdersViewProps {
  highlightOrderId?: string | null;
  onOpenInvoice: (orderId: string) => void;
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
}

export function OrdersView({ highlightOrderId, onOpenInvoice, onNotify }: OrdersViewProps) {
  const [subTab, setSubTab] = useState<'orders' | 'payments'>('orders');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransactionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(highlightOrderId ?? null);
  const [loading, setLoading] = useState(true);
  const [txLoading, setTxLoading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [reviewOrder, setReviewOrder] = useState<OrderRecord | null>(null);

  const loadOrders = async () => {
    try {
      const res = await apiFetch<{ orders: OrderRecord[] }>('/api/orders');
      setOrders(res.orders);
      if (highlightOrderId) {
        setSelectedId(highlightOrderId);
      } else if (!selectedId && res.orders.length > 0) {
        setSelectedId(res.orders[0].id);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load orders.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadTransactions = async () => {
    setTxLoading(true);
    try {
      const res = await apiFetch<{ transactions: PaymentTransactionItem[] }>(
        '/api/payments/transactions',
      );
      setTransactions(res.transactions);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load payment history.', 'error');
    } finally {
      setTxLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders();
    void loadTransactions();
  }, [highlightOrderId]);

  const selectedOrder = orders.find((o) => o.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedId) return;
    const current = orders.find((o) => o.id === selectedId);
    if (!current || current.status === 'DELIVERED' || current.status === 'CANCELLED') {
      return;
    }

    let source: EventSource | null = null;
    let cancelled = false;

    void getActiveBearerToken().then((token) => {
      if (cancelled || !token) return;
      source = new EventSource(
        `/api/orders/${encodeURIComponent(selectedId)}/stream?token=${encodeURIComponent(token)}`,
      );
      source.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data) as {
            type: string;
            order?: OrderRecord;
            event?: { status: OrderStatus; note: string; timestamp: string };
          };
          if (payload.type === 'snapshot' && payload.order) {
            setOrders((prev) =>
              prev.map((o) => (o.id === payload.order!.id ? payload.order! : o)),
            );
          } else if (payload.type === 'status' && payload.event) {
            setOrders((prev) =>
              prev.map((o) => {
                if (o.id !== selectedId) return o;
                const alreadyExists = o.timeline.some(
                  (t) => t.status === payload.event!.status,
                );
                return {
                  ...o,
                  status: payload.event!.status,
                  paymentStatus:
                    payload.event!.status === 'DELIVERED' ? 'PAID' : o.paymentStatus,
                  canCancel:
                    payload.event!.status === 'PLACED' || payload.event!.status === 'ACCEPTED',
                  timeline: alreadyExists ? o.timeline : [...o.timeline, payload.event!],
                };
              }),
            );
          }
        } catch {
          // Ignore malformed event chunks
        }
      };
    });

    return () => {
      cancelled = true;
      source?.close();
    };
  }, [selectedId, selectedOrder?.status]);

  const handleCancel = async (orderId: string) => {
    setCancelling(true);
    try {
      const updated = await apiFetch<OrderRecord>(`/api/orders/${orderId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by user from tracker.' }),
      });
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      void loadTransactions();
      onNotify(`Order ${updated.id} cancelled. Invoice updated to Refunded.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to cancel order.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const handleDirectDownloadPdf = async (orderId: string) => {
    setDownloadingId(orderId);
    try {
      const res = await apiFetch<{ invoice: InvoiceRecord }>(
        `/api/orders/${encodeURIComponent(orderId)}/invoice`,
      );
      downloadInvoicePdf(res.invoice);
      onNotify(`Downloaded ${res.invoice.invoiceNumber}.pdf`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not download PDF.', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-10">
        <div className="h-64 animate-pulse rounded-3xl border border-[#E2DFD3] bg-[#EFECE2]" />
      </div>
    );
  }

  const currentIdx = selectedOrder
    ? LIFECYCLE_STEPS.findIndex((s) => s.status === selectedOrder.status)
    : -1;
  const progressFraction = currentIdx <= 0 ? 0 : currentIdx / (LIFECYCLE_STEPS.length - 1);

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#113C2B]">
            Orders, payments &amp; invoices
          </h1>
          <p className="mt-1 text-sm text-[#55615B]">
            Live delivery tracking, verified payment history, and downloadable GST bills.
          </p>
        </div>

        <div className="inline-flex rounded-full border border-[#E2DFD3] bg-white p-1">
          {(['orders', 'payments'] as const).map((tab) => {
            const active = subTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setSubTab(tab);
                  if (tab === 'payments') void loadTransactions();
                }}
                className={`relative rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                  active ? 'text-white' : 'text-[#55615B] hover:text-[#113C2B]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="orders-subtab-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-full bg-[#113C2B]"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  {tab === 'orders' ? (
                    <>
                      <Package className="h-3.5 w-3.5" />
                      Orders ({orders.length})
                    </>
                  ) : (
                    <>
                      <CreditCard className="h-3.5 w-3.5" />
                      Payments ({transactions.length})
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {subTab === 'payments' ? (
        <div className="mt-8 rounded-3xl border border-[#E2DFD3] bg-white p-6 sm:p-7">
          <h2 className="font-display text-xl font-semibold text-[#113C2B]">
            Payment transaction history
          </h2>
          <p className="mt-1 text-xs text-[#55615B]">
            Every UPI, wallet, card, and Cash on Delivery order is recorded here with linked PDF
            invoices.
          </p>

          {txLoading ? (
            <p className="py-10 text-center text-xs text-[#55615B]">Loading transactions...</p>
          ) : transactions.length === 0 ? (
            <div className="py-12 text-center">
              <CreditCard className="mx-auto h-7 w-7 text-[#55615B]" />
              <p className="mt-2 text-sm font-medium text-[#18201C]">No payment transactions yet</p>
              <p className="mt-1 text-xs text-[#55615B]">
                Completed checkouts and COD confirmations appear here with linked PDF receipts.
              </p>
            </div>
          ) : (
            <div className="mt-5 divide-y divide-[#E2DFD3]">
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-4 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#18201C]">
                      {tx.methodLabel}
                      {tx.isTestMode ? ' · Test Mode' : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-[#55615B]">
                      {tx.restaurantName ?? 'Order checkout'} ·{' '}
                      <span className={`font-semibold ${paymentStatusColor(tx.status)}`}>
                        {paymentStatusLabel(tx.status)}
                      </span>{' '}
                      ·{' '}
                      {new Date(tx.createdAt).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </p>
                    {(tx.gatewayPaymentId || tx.gatewayOrderId || tx.failureReason) && (
                      <p className="mt-1 font-mono text-[11px] text-[#55615B]">
                        {tx.gatewayPaymentId ? `Ref: ${tx.gatewayPaymentId}` : ''}
                        {tx.failureReason ? ` · ${tx.failureReason}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-sm font-semibold text-[#18201C] tabular-nums">
                      ₹{tx.amountRupees.toLocaleString('en-IN')}
                    </span>
                    {tx.orderId && (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(tx.orderId!)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#113C2B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1B543D]"
                        >
                          <FileText className="h-3 w-3 text-[#84CC16]" />
                          View
                        </button>
                        <button
                          type="button"
                          disabled={downloadingId === tx.orderId}
                          onClick={() => void handleDirectDownloadPdf(tx.orderId!)}
                          className="inline-flex items-center gap-1 rounded-full border border-[#E2DFD3] px-3 py-1.5 text-xs font-medium text-[#113C2B] hover:bg-[#EFECE2] disabled:opacity-50"
                        >
                          <Download className="h-3 w-3" />
                          PDF
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-12 rounded-3xl border border-[#E2DFD3] bg-white p-14 text-center">
          <Package className="mx-auto h-8 w-8 text-[#55615B]" />
          <h2 className="font-display mt-3 text-xl font-semibold text-[#18201C]">No orders yet</h2>
          <p className="mt-1.5 text-sm text-[#55615B]">
            Place an order through Genie Assistant or checkout from your bag to watch live
            progress and download PDF invoices here.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-7 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            {orders.map((order) => {
              const active = selectedId === order.id;
              return (
                <motion.button
                  key={order.id}
                  type="button"
                  whileHover={{ x: 2 }}
                  transition={{ duration: 0.16 }}
                  onClick={() => setSelectedId(order.id)}
                  className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                    active
                      ? 'border-[#113C2B] bg-white shadow-sm'
                      : 'border-[#E2DFD3] bg-white/75 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#113C2B]">
                      {order.invoiceNumber ?? order.id}
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#18201C]">
                      ₹{order.total}
                    </span>
                  </div>
                  <p className="font-display mt-1.5 text-base font-semibold text-[#18201C]">
                    {order.restaurantName}
                  </p>
                  <p className="mt-1 text-xs text-[#55615B]">
                    <span
                      className={
                        order.status === 'CANCELLED'
                          ? 'font-medium text-[#C2410C]'
                          : order.status === 'DELIVERED'
                            ? 'font-medium text-[#113C2B]'
                            : 'font-medium text-[#18201C]'
                      }
                    >
                      {order.status.replaceAll('_', ' ')}
                    </span>{' '}
                    ·{' '}
                    <span className={paymentStatusColor(order.paymentStatus)}>
                      {paymentStatusLabel(order.paymentStatus)}
                    </span>
                    {(order.pointsEarned ?? 0) > 0 && (
                      <span className="font-semibold text-[#113C2B]">
                        {' '}
                        · +{order.pointsEarned} pts
                      </span>
                    )}
                  </p>
                </motion.button>
              );
            })}
          </div>

          <div className="lg:col-span-8">
            <AnimatePresence mode="wait">
              {selectedOrder && (
                <motion.div
                  key={selectedOrder.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_SETTLE }}
                  className="rounded-3xl border border-[#E2DFD3] bg-white p-7"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2DFD3] pb-5">
                    <div>
                      <p className="font-mono text-xs text-[#55615B]">
                        {selectedOrder.id}
                        {selectedOrder.invoiceNumber ? ` · ${selectedOrder.invoiceNumber}` : ''}
                      </p>
                      <h2 className="font-display mt-1 text-2xl font-semibold text-[#113C2B]">
                        {selectedOrder.restaurantName}
                      </h2>
                      <p className="mt-1 text-xs text-[#55615B]">
                        {selectedOrder.deliveryAddress} · {selectedOrder.distanceKm} km · ETA ~
                        {selectedOrder.etaMinutes} min
                      </p>
                      <p className="mt-1.5 text-xs text-[#55615B]">
                        Payment:{' '}
                        <span className="font-semibold text-[#18201C]">
                          {formatPaymentMethod(selectedOrder.paymentMethod)}
                        </span>{' '}
                        ·{' '}
                        <span className={`font-semibold ${paymentStatusColor(selectedOrder.paymentStatus)}`}>
                          {paymentStatusLabel(selectedOrder.paymentStatus)}
                        </span>
                        {selectedOrder.paymentRef && (
                          <span className="ml-1.5 font-mono text-[11px]">
                            ({selectedOrder.paymentRef})
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedOrder.status !== 'CANCELLED' && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => setReviewOrder(selectedOrder)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#145C3D]/30 bg-[#E7F0EA] px-3.5 py-2 text-xs font-semibold text-[#145C3D] transition-colors hover:bg-[#D4E8DA]"
                        >
                          <Star className="h-3.5 w-3.5 fill-[#FF914D] text-[#FF914D]" />
                          Rate &amp; Review
                        </motion.button>
                      )}
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => onOpenInvoice(selectedOrder.id)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#113C2B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1B543D]"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#84CC16]" />
                        View Bill
                      </motion.button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        disabled={downloadingId === selectedOrder.id}
                        onClick={() => void handleDirectDownloadPdf(selectedOrder.id)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DFD3] bg-[#F6F4ED] px-4 py-2 text-xs font-semibold text-[#113C2B] transition-colors hover:bg-[#EFECE2] disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {downloadingId === selectedOrder.id ? 'Generating...' : 'PDF'}
                      </motion.button>
                      {selectedOrder.canCancel && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          disabled={cancelling}
                          onClick={() => void handleCancel(selectedOrder.id)}
                          className="rounded-full border border-[#C2410C]/35 bg-[#FFF2EB] px-4 py-2 text-xs font-semibold text-[#9A3412] transition-colors hover:bg-[#FFE4D5] disabled:opacity-50"
                        >
                          {cancelling ? 'Cancelling...' : 'Cancel order'}
                        </motion.button>
                      )}
                    </div>
                  </div>

                  {selectedOrder.status === 'CANCELLED' ? (
                    <div className="mt-6 flex items-center gap-2.5 rounded-xl border border-[#C2410C]/25 bg-[#FFF2EB] p-4 text-sm text-[#9A3412]">
                      <XCircle className="h-5 w-5 shrink-0" />
                      <span>
                        Order cancelled: {selectedOrder.cancelReason ?? 'Cancelled by user.'}
                      </span>
                    </div>
                  ) : (
                    <div className="relative mt-8 px-2">
                      <div
                        aria-hidden="true"
                        className="absolute top-4 right-[10%] left-[10%] h-[2px] bg-[#E2DFD3]"
                      >
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: progressFraction }}
                          transition={{ duration: 0.55, ease: EASE_SETTLE }}
                          style={{ transformOrigin: '0% 50%' }}
                          className="h-full w-full bg-[#113C2B]"
                        />
                      </div>

                      <div className="relative grid grid-cols-5 gap-2">
                        {LIFECYCLE_STEPS.map((step, idx) => {
                          const completed = idx <= currentIdx;
                          const isCurrent = idx === currentIdx;
                          return (
                            <div
                              key={step.status}
                              className="flex flex-col items-center text-center"
                            >
                              <motion.div
                                animate={{ scale: isCurrent ? 1.08 : 1 }}
                                transition={SPRING_SNAPPY}
                                className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
                                  completed
                                    ? 'border-[#113C2B] bg-[#113C2B] text-white'
                                    : 'border-[#E2DFD3] bg-white text-[#55615B]'
                                }`}
                              >
                                {completed ? (
                                  <CheckCircle2 className="h-4 w-4 text-[#84CC16]" />
                                ) : (
                                  <Clock className="h-3.5 w-3.5" />
                                )}
                              </motion.div>
                              <span
                                className={`mt-2.5 text-[11px] font-medium ${
                                  completed ? 'text-[#113C2B]' : 'text-[#55615B]'
                                }`}
                              >
                                {step.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="mt-8 grid gap-8 border-t border-[#E2DFD3] pt-6 md:grid-cols-2">
                    <div>
                      <h3 className="text-xs font-medium text-[#55615B]">Order items &amp; bill</h3>
                      <div className="mt-3 divide-y divide-[#E2DFD3] text-sm">
                        {selectedOrder.items.map((item) => (
                          <div key={item.dishId} className="flex justify-between py-2.5">
                            <span className="text-[#18201C]">
                              {item.quantity} × {item.name}
                            </span>
                            <span className="font-mono tabular-nums text-[#18201C]">
                              ₹{item.lineTotal}
                            </span>
                          </div>
                        ))}
                        {(selectedOrder.discount ?? 0) > 0 && (
                          <div className="flex justify-between py-2.5 text-xs font-medium text-[#113C2B]">
                            <span>
                              Discount
                              {selectedOrder.discountLabel
                                ? ` (${selectedOrder.discountLabel})`
                                : ''}
                            </span>
                            <span className="font-mono tabular-nums">
                              − ₹{selectedOrder.discount}
                            </span>
                          </div>
                        )}
                        {(selectedOrder.rewardDiscount ?? 0) > 0 && (
                          <div className="flex justify-between py-2.5 text-xs font-medium text-[#113C2B]">
                            <span>
                              Genie Reward
                              {selectedOrder.rewardCode ? ` (${selectedOrder.rewardCode})` : ''}
                            </span>
                            <span className="font-mono tabular-nums">
                              − ₹{selectedOrder.rewardDiscount}
                            </span>
                          </div>
                        )}
                        {(selectedOrder.coinsDiscount ?? 0) > 0 && (
                          <div className="flex justify-between py-2.5 text-xs font-medium text-[#113C2B]">
                            <span className="inline-flex items-center gap-1">
                              <Coins className="h-3.5 w-3.5" />
                              Genie Coins ({selectedOrder.coinsRedeemed ?? 0})
                            </span>
                            <span className="font-mono tabular-nums">
                              − ₹{selectedOrder.coinsDiscount}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between py-2.5 text-xs text-[#55615B]">
                          <span>GST (5%)</span>
                          <span className="font-mono tabular-nums">₹{selectedOrder.taxes}</span>
                        </div>
                        <div className="flex justify-between py-2.5 text-xs text-[#55615B]">
                          <span>Delivery ({selectedOrder.distanceKm} km)</span>
                          <span className="font-mono tabular-nums">
                            ₹{selectedOrder.deliveryFee}
                          </span>
                        </div>
                        <div className="flex justify-between pt-3 font-semibold text-[#113C2B]">
                          <span>Final Payable</span>
                          <span className="font-mono tabular-nums">₹{selectedOrder.total}</span>
                        </div>
                        {(selectedOrder.pointsEarned ?? 0) > 0 && (
                          <div className="mt-3 rounded-xl bg-[#E7F0EA] px-3 py-2 text-xs font-semibold text-[#113C2B]">
                            +{selectedOrder.pointsEarned} Genie Points awarded for this delivery
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xs font-medium text-[#55615B]">Event timeline</h3>
                      <div className="mt-3 space-y-3 text-xs">
                        {selectedOrder.timeline.map((evt, idx) => (
                          <motion.div
                            key={`${evt.status}-${idx}`}
                            initial={{ opacity: 0, x: -6 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.25, delay: idx * 0.04, ease: EASE_SETTLE }}
                            className="flex items-start justify-between gap-3"
                          >
                            <div>
                              <p className="font-semibold text-[#18201C]">
                                {evt.status.replaceAll('_', ' ')}
                              </p>
                              <p className="mt-0.5 text-[#55615B]">{evt.note}</p>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] text-[#55615B] tabular-nums">
                              {new Date(evt.timestamp).toLocaleTimeString()}
                            </span>
                          </motion.div>
                        ))}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      {reviewOrder && (
        <WriteReviewModal
          isOpen={Boolean(reviewOrder)}
          onClose={() => setReviewOrder(null)}
          eligibleOrders={orders.filter((o) => o.status !== 'CANCELLED')}
          preselectedOrderId={reviewOrder.id}
          preselectedRestaurantId={reviewOrder.restaurantId}
          preselectedRestaurantName={reviewOrder.restaurantName}
          onReviewSubmitted={() => {
            setReviewOrder(null);
            onNotify('Thank you! Your verified review has been published.', 'ok');
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
