import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  X,
  MapPin,
  Clock,
  Coins,
  CreditCard,
  Smartphone,
  Wallet,
  Banknote,
  ShieldCheck,
  AlertCircle,
  Loader2,
  Ticket,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { EASE_SETTLE } from '../lib/motion.ts';
import type {
  CartState,
  OrderPreview,
  OrderRecord,
  PaymentConfig,
  PaymentMethodType,
} from '../types.ts';

interface CheckoutModalProps {
  cart: CartState;
  preview: OrderPreview;
  userEmail: string;
  userName: string;
  busy: boolean;
  onClose: () => void;
  onChangeLocation: () => void;
  onSetCoins: (coins: number) => Promise<void>;
  onOrderCompleted: (order: OrderRecord, paymentLabel: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
}

function MethodIcon({ method }: { method: PaymentMethodType }) {
  if (method === 'cod') return <Banknote className="h-4 w-4 shrink-0" />;
  if (method === 'card_debit' || method === 'card_credit')
    return <CreditCard className="h-4 w-4 shrink-0" />;
  if (method === 'paytm') return <Wallet className="h-4 w-4 shrink-0" />;
  return <Smartphone className="h-4 w-4 shrink-0" />;
}

export function CheckoutModal({
  cart,
  preview,
  busy,
  onClose,
  onChangeLocation,
  onSetCoins,
  onOrderCompleted,
  onNotify,
}: CheckoutModalProps) {
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [method, setMethod] = useState<PaymentMethodType>('upi');
  const [upiId, setUpiId] = useState('');
  const [highValueApproved, setHighValueApproved] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<PaymentConfig>('/api/payments/config', {}, false)
      .then((res) => {
        if (!active) return;
        setConfig(res);
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg('Unable to load payment options.');
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const availableCoins = cart.availableCoins ?? 0;
  const maxCoins = cart.maxRedeemableCoins ?? 0;
  const activeCoins = cart.coinsToRedeem ?? 0;
  const coinsDiscount = cart.coinsDiscount ?? preview.coinsDiscount ?? 0;
  const discount = cart.discount ?? preview.discount ?? 0;
  const rewardDiscount = cart.rewardDiscount ?? preview.rewardDiscount ?? 0;
  const cgst = cart.cgst ?? preview.cgst ?? Number((cart.taxes / 2).toFixed(2));
  const sgst = cart.sgst ?? preview.sgst ?? Number((cart.taxes - cgst).toFixed(2));

  const isCod = method === 'cod';
  const isUpiGroup =
    method === 'upi' || method === 'gpay' || method === 'phonepe' || method === 'paytm';
  const needsApproval = preview.requiresHighValueApproval && !highValueApproved;

  const selectedLabel =
    config?.supportedMethods.find((m) => m.id === method)?.label ?? 'Cash on Delivery';

  const handleConfirm = async () => {
    setErrorMsg(null);
    if (needsApproval) {
      setErrorMsg('Please confirm approval for this high-value order before continuing.');
      return;
    }

    setProcessing(true);
    try {
      let activeConfirmationId = preview.confirmationId;
      if (Math.round(preview.total) !== Math.round(cart.total)) {
        const refreshed = await apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST' });
        activeConfirmationId = refreshed.confirmationId;
      }

      const res = await apiFetch<{
        order: OrderRecord;
        payment: { methodLabel: string };
      }>('/api/payments/confirm', {
        method: 'POST',
        body: JSON.stringify({
          confirmationId: activeConfirmationId,
          method,
          upiId: isUpiGroup && upiId.trim() ? upiId.trim() : undefined,
          highValueApproved,
        }),
      });
      await onOrderCompleted(res.order, res.payment.methodLabel);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to place order.';
      setErrorMsg(msg);
      onNotify(msg, 'error');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={() => {
        if (!processing) onClose();
      }}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0B2A1E]/60 px-4 py-6 backdrop-blur-[3px]"
    >
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10, scale: 0.98 }}
        transition={{ duration: 0.22, ease: EASE_SETTLE }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-3xl border border-[#E2DFD3] bg-[#F6F4ED] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#E2DFD3] bg-[#113C2B] px-6 py-5 text-white">
          <div>
            <h2 className="font-display text-2xl font-semibold">Checkout</h2>
            <p className="mt-0.5 text-xs text-[#C7DDD2]">
              {cart.restaurant?.name} · {cart.itemCount} item{cart.itemCount === 1 ? '' : 's'} ·
              Server-verified GST bill
            </p>
          </div>
          <button
            type="button"
            disabled={processing}
            onClick={onClose}
            aria-label="Close checkout"
            className="rounded-full p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {/* Section 1: Delivery Address & ETA */}
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#E2DFD3] bg-white p-4">
            <div className="min-w-0 flex-1">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#113C2B]">
                <MapPin className="h-3.5 w-3.5" />
                Delivering to
              </p>
              <p className="mt-1 text-sm text-[#18201C]">{cart.deliveryAddress}</p>
              <p className="mt-1 inline-flex items-center gap-2 font-mono text-xs text-[#55615B] tabular-nums">
                <Clock className="h-3.5 w-3.5 text-[#113C2B]" />
                ETA ~{cart.etaMinutes} min · {cart.distanceKm} km
              </p>
            </div>
            <button
              type="button"
              disabled={processing}
              onClick={onChangeLocation}
              className="shrink-0 rounded-full border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-1.5 text-xs font-semibold text-[#113C2B] transition-colors hover:bg-[#EFECE2]"
            >
              Change on map
            </button>
          </div>

          {/* Section 2: Bill Breakdown + Genie Coins Redemption */}
          <div className="space-y-3 rounded-2xl border border-[#E2DFD3] bg-white p-4">
            <p className="text-xs font-semibold text-[#113C2B]">Bill summary &amp; savings</p>

            {maxCoins >= 2 && (
              <div className="rounded-xl border border-[#113C2B]/15 bg-[#E7F0EA]/65 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#113C2B]">
                    <Coins className="h-4 w-4" />
                    Redeem Genie Coins
                    <span className="font-mono font-normal text-[#55615B] tabular-nums">
                      (Balance: {availableCoins})
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={busy || processing}
                    onClick={() => void onSetCoins(activeCoins > 0 ? 0 : maxCoins)}
                    className="rounded-full bg-[#113C2B] px-3 py-1 text-[11px] font-semibold text-[#84CC16] transition-colors hover:bg-[#0B2A1E] disabled:opacity-50"
                  >
                    {activeCoins > 0 ? 'Clear coins' : `Apply max (${maxCoins} = ₹${maxCoins / 2})`}
                  </button>
                </div>
                <div className="mt-2.5 flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={maxCoins}
                    step={2}
                    disabled={busy || processing}
                    value={activeCoins}
                    onChange={(e) => void onSetCoins(Number(e.target.value))}
                    className="flex-1 accent-[#113C2B]"
                  />
                  <span className="min-w-[6.5rem] text-right font-mono text-xs font-semibold text-[#113C2B] tabular-nums">
                    {activeCoins} coins (−₹{coinsDiscount})
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#55615B]">
                  2 Genie Coins = ₹1 off · Up to 50% of taxable subtotal (max 200 coins per order).
                </p>
              </div>
            )}

            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#55615B]">
                <span>Item Subtotal</span>
                <span className="font-mono tabular-nums text-[#18201C]">₹{cart.subtotal}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-xs font-medium text-[#113C2B]">
                  <span>Feast Savings{cart.discountLabel ? ` (${cart.discountLabel})` : ''}</span>
                  <span className="font-mono tabular-nums">− ₹{discount}</span>
                </div>
              )}
              {rewardDiscount > 0 && (
                <div className="flex justify-between text-xs font-medium text-[#113C2B]">
                  <span className="inline-flex items-center gap-1">
                    <Ticket className="h-3.5 w-3.5" />
                    Reward ({cart.rewardCode})
                  </span>
                  <span className="font-mono tabular-nums">− ₹{rewardDiscount}</span>
                </div>
              )}
              {coinsDiscount > 0 && (
                <div className="flex justify-between text-xs font-medium text-[#113C2B]">
                  <span>Genie Coins ({activeCoins} coins)</span>
                  <span className="font-mono tabular-nums">− ₹{coinsDiscount}</span>
                </div>
              )}
              <div className="flex justify-between text-xs text-[#55615B]">
                <span>CGST (2.5%) + SGST (2.5%)</span>
                <span className="font-mono tabular-nums text-[#18201C]">
                  ₹{(cgst + sgst).toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-[#55615B]">
                <span>Delivery Charges ({cart.distanceKm} km)</span>
                <span className="font-mono tabular-nums text-[#18201C]">₹{cart.deliveryFee}</span>
              </div>
              <div className="flex justify-between border-t border-[#E2DFD3] pt-2.5 text-base font-semibold text-[#113C2B]">
                <span>Final Payable</span>
                <span className="font-mono tabular-nums">₹{cart.total}</span>
              </div>
            </div>
          </div>

          {/* Section 3: Payment Method Selector */}
          <div className="space-y-3 rounded-2xl border border-[#E2DFD3] bg-white p-4">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#113C2B]">
              <ShieldCheck className="h-4 w-4" />
              Select payment method
            </p>

            {loadingConfig ? (
              <div className="flex items-center gap-2 py-4 text-xs text-[#55615B]">
                <Loader2 className="h-4 w-4 animate-spin text-[#113C2B]" />
                Loading payment options...
              </div>
            ) : (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(config?.supportedMethods ?? []).map((opt) => {
                    const selected = method === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={processing}
                        onClick={() => {
                          setMethod(opt.id);
                          setErrorMsg(null);
                        }}
                        className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                          selected
                            ? 'border-[#113C2B] bg-[#E7F0EA]/65 text-[#113C2B]'
                            : 'border-[#E2DFD3] bg-white text-[#18201C] hover:border-[#113C2B]/40'
                        }`}
                      >
                        <MethodIcon method={opt.id} />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold">{opt.label}</p>
                          <p className="truncate text-[11px] text-[#55615B]">{opt.hint}</p>
                        </div>
                        <span
                          className={`h-4 w-4 shrink-0 rounded-full border-2 ${
                            selected ? 'border-[#113C2B] bg-[#113C2B]' : 'border-[#CBD2CE]'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                {isUpiGroup && (
                  <div className="rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] p-3">
                    <label
                      htmlFor="checkout-upi-id"
                      className="mb-1 block text-[11px] font-medium text-[#55615B]"
                    >
                      UPI ID (optional)
                    </label>
                    <input
                      id="checkout-upi-id"
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="yourname@upi"
                      className="w-full rounded-lg border border-[#E2DFD3] bg-white px-3 py-2 text-xs text-[#18201C] outline-none focus:border-[#113C2B]"
                    />
                  </div>
                )}

                {(method === 'card_debit' || method === 'card_credit') && (
                  <p className="rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3 py-2 text-xs text-[#55615B]">
                    Your order will be recorded under <strong>{selectedLabel}</strong> with an
                    instant GST invoice.
                  </p>
                )}
              </>
            )}

            {preview.requiresHighValueApproval && (
              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#C2410C]/35 bg-[#FFF2EB] p-3 text-xs text-[#9A3412]">
                <input
                  type="checkbox"
                  checked={highValueApproved}
                  onChange={(e) => setHighValueApproved(e.target.checked)}
                  className="mt-0.5 accent-[#C2410C]"
                />
                <span>
                  I approve this high-value order totaling ₹{cart.total} (above ₹
                  {preview.highValueThreshold}).
                </span>
              </label>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-[#C2410C]/30 bg-[#FFF2EB] p-3 text-xs text-[#9A3412]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2DFD3] bg-white px-6 py-4">
          <div className="text-xs text-[#55615B]">
            <span className="block">
              {isCod
                ? 'Pay cash or UPI when your order arrives.'
                : `Instant receipt generated for ${selectedLabel}.`}
            </span>
          </div>
          <button
            type="button"
            disabled={processing || busy || loadingConfig || needsApproval}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-2 rounded-full bg-[#113C2B] px-6 py-3 text-sm font-semibold text-[#84CC16] transition-colors hover:bg-[#0B2A1E] disabled:opacity-45"
          >
            {processing && <Loader2 className="h-4 w-4 animate-spin" />}
            {processing
              ? 'Placing order...'
              : isCod
                ? `Place COD order · ₹${cart.total}`
                : `Confirm with ${selectedLabel} · ₹${cart.total}`}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
