import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Plus,
  Minus,
  Trash2,
  ShieldAlert,
  Clock,
  Ticket,
  Coins,
  Store,
  CreditCard,
  AlertTriangle,
  Tag,
} from 'lucide-react';
import { SPRING_DRAWER } from '../lib/motion.ts';
import { getDishImageUrl, getRestaurantImageUrl } from '../lib/foodImages.ts';
import { FoodImage } from './FoodImage.tsx';
import type { CartState } from '../types.ts';

interface CartDrawerProps {
  open: boolean;
  cart: CartState | null;
  busy: boolean;
  onClose: () => void;
  onUpdateQty: (dishId: string, quantity: number) => Promise<void>;
  onClear: () => Promise<void>;
  onSwitchCart?: (restaurantId: string) => Promise<void>;
  onDeleteRestaurantCart?: (restaurantId: string) => Promise<void>;
  onSetCoins?: (coins: number) => Promise<void>;
  onProceedToCheckout: () => Promise<void>;
  onApplyReward?: (code: string) => Promise<void>;
  onRemoveReward?: () => Promise<void>;
}

export function CartDrawer({
  open,
  cart,
  busy,
  onClose,
  onUpdateQty,
  onClear,
  onSwitchCart,
  onDeleteRestaurantCart,
  onSetCoins,
  onProceedToCheckout,
  onApplyReward,
  onRemoveReward,
}: CartDrawerProps) {
  const [voucherInput, setVoucherInput] = useState('');

  const discount = cart?.discount ?? 0;
  const discountLabel = cart?.discountLabel ?? null;
  const rewardCode = cart?.rewardCode ?? null;
  const rewardDiscount = cart?.rewardDiscount ?? 0;
  const coinsToRedeem = cart?.coinsToRedeem ?? 0;
  const coinsDiscount = cart?.coinsDiscount ?? 0;
  const availableCoins = cart?.availableCoins ?? 0;
  const maxRedeemableCoins = cart?.maxRedeemableCoins ?? 0;
  const taxable =
    cart?.taxableAmount ??
    (cart ? Math.max(0, cart.subtotal - discount - rewardDiscount - coinsDiscount) : 0);
  const cgst = cart?.cgst ?? Number(((cart?.taxes ?? 0) / 2).toFixed(2));
  const sgst = cart?.sgst ?? Number(((cart?.taxes ?? 0) - cgst).toFixed(2));
  const allCarts = cart?.allCarts ?? [];
  const availabilityIssues = cart?.availabilityIssues ?? [];
  const isCartAvailable = cart?.available !== false;
  const availableCoupons = cart?.availableCoupons ?? [];

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#0B2A1E]/50 backdrop-blur-[2px]"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={SPRING_DRAWER}
            className="relative flex h-full w-full max-w-md flex-col border-l border-[#E2DFD3] bg-[#F6F4ED] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E2DFD3] bg-white px-6 py-5">
              <div className="flex items-center gap-3 min-w-0">
                {cart?.restaurant && (
                  <FoodImage
                    src={getRestaurantImageUrl(
                      cart.restaurant.id,
                      cart.restaurant.cuisine,
                      cart.restaurant.imageUrl,
                    )}
                    alt={cart.restaurant.name}
                    fallbackCategory={cart.restaurant.cuisine}
                    eager
                    className="h-11 w-11 shrink-0 rounded-xl object-cover shadow-sm"
                  />
                )}
                <div className="min-w-0">
                  <h2 className="font-display text-2xl font-semibold text-[#113C2B]">Your bag</h2>
                  {cart?.restaurant && (
                    <p className="mt-0.5 truncate text-xs text-[#55615B]">
                      {cart.restaurant.name} · {cart.restaurant.city}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1">
                {cart && cart.items.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onClear}
                    className="rounded-full p-2 text-[#55615B] transition-colors hover:bg-[#FFF2EB] hover:text-[#C2410C]"
                    title="Clear active bag"
                    aria-label="Clear active bag"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close bag"
                  className="rounded-full p-2 text-[#55615B] transition-colors hover:bg-[#EFECE2] hover:text-[#113C2B]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Restaurant-wise saved bags switcher */}
            {allCarts.length > 0 && onSwitchCart && (
              <div className="border-b border-[#E2DFD3] bg-[#EFECE2]/70 px-6 py-3">
                <p className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#113C2B]">
                  <Store className="h-3.5 w-3.5" />
                  Saved restaurant bags ({allCarts.length})
                </p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {allCarts.map((bag) => (
                    <div
                      key={bag.restaurantId}
                      className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs transition-colors ${
                        bag.isActive
                          ? 'border-[#113C2B] bg-[#113C2B] text-white'
                          : 'border-[#E2DFD3] bg-white text-[#18201C] hover:border-[#113C2B]/40'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={busy || bag.isActive}
                        onClick={() => void onSwitchCart(bag.restaurantId)}
                        className="flex items-center gap-2 text-left"
                      >
                        <FoodImage
                          src={getRestaurantImageUrl(bag.restaurantId, bag.cuisine, bag.imageUrl)}
                          alt={bag.restaurantName}
                          fallbackCategory={bag.cuisine}
                          className="h-7 w-7 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0">
                          <span className="block max-w-[120px] truncate font-semibold">
                            {bag.restaurantName}
                          </span>
                        <span
                          className={`font-mono text-[10px] tabular-nums ${
                            bag.isActive ? 'text-[#84CC16]' : 'text-[#55615B]'
                          }`}
                        >
                          {bag.itemCount} item{bag.itemCount === 1 ? '' : 's'} · ₹{bag.subtotal}
                          {bag.isOpen === false ? ' · Closed' : ''}
                        </span>
                        </div>
                      </button>
                      {onDeleteRestaurantCart && (
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Remove ${bag.restaurantName} bag`}
                          onClick={() => void onDeleteRestaurantCart(bag.restaurantId)}
                          className={`ml-1 rounded-full p-1 transition-colors ${
                            bag.isActive
                              ? 'text-white/75 hover:bg-white/15 hover:text-white'
                              : 'text-[#55615B] hover:bg-[#FFF2EB] hover:text-[#C2410C]'
                          }`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {!cart || cart.items.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <p className="font-display text-xl font-semibold text-[#18201C]">
                    Your bag is empty
                  </p>
                  <p className="mt-1.5 max-w-xs text-sm text-[#55615B]">
                    Ask Genie for a tailored recommendation or pick safe dishes from Explore.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {availabilityIssues.length > 0 && (
                    <div className="space-y-1 rounded-2xl border border-[#C2410C]/30 bg-[#FFF2EB] p-3.5 text-xs text-[#9A3412]">
                      <p className="inline-flex items-center gap-1.5 font-semibold">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Availability &amp; price check
                      </p>
                      {availabilityIssues.map((issue) => (
                        <p key={issue} className="pl-5 text-[11px]">
                          {issue}
                        </p>
                      ))}
                    </div>
                  )}
                  <div className="divide-y divide-[#E2DFD3] rounded-2xl border border-[#E2DFD3] bg-white">
                    <AnimatePresence initial={false}>
                      {cart.items.map((item) => (
                        <motion.div
                          key={item.dishId}
                          layout
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.2 }}
                          className="flex items-start justify-between gap-3 p-4"
                        >
                          <FoodImage
                            src={getDishImageUrl(
                              item.name,
                              item.vegType,
                              cart.restaurant?.cuisine,
                              item.imageUrl,
                            )}
                            alt={item.name}
                            fallbackCategory={cart.restaurant?.cuisine}
                            dishName={item.name}
                            className="h-12 w-12 shrink-0 rounded-xl object-cover shadow-sm"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                title={item.vegType}
                                className={`inline-block h-2 w-2 rounded-full ${
                                  item.vegType === 'veg'
                                    ? 'bg-[#113C2B]'
                                    : item.vegType === 'egg'
                                      ? 'bg-[#D97706]'
                                      : 'bg-[#C2410C]'
                                }`}
                              />
                              <p className="truncate text-sm font-medium text-[#18201C]">
                                {item.name}
                              </p>
                            </div>
                            <p className="mt-1 font-mono text-xs text-[#55615B] tabular-nums">
                              ₹{item.unitPrice} each
                              {item.priceChanged && item.previousPrice && (
                                <span className="ml-1.5 text-[#9A3412] line-through">
                                  ₹{item.previousPrice}
                                </span>
                              )}
                              {item.jainFriendly ? ' · Jain' : ''}
                              {item.spiceLevel > 0 ? ` · Spice ${item.spiceLevel}/5` : ''}
                            </p>
                            {item.available === false && item.blockedReason && (
                              <p className="mt-1 text-[11px] font-medium text-[#9A3412]">
                                {item.blockedReason}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2.5">
                            <div className="flex items-center rounded-full border border-[#E2DFD3] bg-[#F6F4ED]">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onUpdateQty(item.dishId, item.quantity - 1)}
                                aria-label={`Decrease quantity of ${item.name}`}
                                className="p-1.5 text-[#55615B] transition-colors hover:text-[#113C2B]"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-[1.5rem] text-center font-mono text-xs font-semibold tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onUpdateQty(item.dishId, item.quantity + 1)}
                                aria-label={`Increase quantity of ${item.name}`}
                                className="p-1.5 text-[#55615B] transition-colors hover:text-[#113C2B]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <span className="min-w-[3.25rem] text-right font-mono text-sm font-semibold text-[#18201C] tabular-nums">
                              ₹{item.lineTotal}
                            </span>
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>

                  {/* Genie Coins inline redemption */}
                  {onSetCoins && maxRedeemableCoins >= 2 && (
                    <div className="rounded-2xl border border-[#113C2B]/20 bg-[#E7F0EA]/70 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#113C2B]">
                          <Coins className="h-4 w-4" />
                          Genie Coins ({availableCoins} available)
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void onSetCoins(coinsToRedeem > 0 ? 0 : maxRedeemableCoins)
                          }
                          className="rounded-full bg-[#113C2B] px-3 py-1 text-[11px] font-semibold text-[#84CC16] hover:bg-[#0B2A1E] disabled:opacity-50"
                        >
                          {coinsToRedeem > 0 ? 'Remove' : `Use ${maxRedeemableCoins} (−₹${maxRedeemableCoins / 2})`}
                        </button>
                      </div>
                      <div className="mt-2.5 flex items-center gap-3">
                        <input
                          type="range"
                          min={0}
                          max={maxRedeemableCoins}
                          step={2}
                          disabled={busy}
                          value={coinsToRedeem}
                          onChange={(e) => void onSetCoins(Number(e.target.value))}
                          className="flex-1 accent-[#113C2B]"
                        />
                        <span className="min-w-[5rem] text-right font-mono text-xs font-semibold text-[#113C2B] tabular-nums">
                          −₹{coinsDiscount}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#55615B]">
                        2 Genie Coins = ₹1 off · Max 50% of subtotal (200 coins cap).
                      </p>
                    </div>
                  )}

                  {/* Itemized receipt breakdown */}
                  <div className="space-y-2 rounded-2xl border border-[#E2DFD3] bg-white p-4 text-sm">
                    <div className="flex items-center justify-between text-[#55615B]">
                      <span>Item Subtotal</span>
                      <span className="font-mono tabular-nums text-[#18201C]">₹{cart.subtotal}</span>
                    </div>

                    {discount > 0 ? (
                      <div className="flex items-center justify-between font-medium text-[#113C2B]">
                        <span>Discount{discountLabel ? ` (${discountLabel})` : ''}</span>
                        <span className="font-mono tabular-nums">− ₹{discount}</span>
                      </div>
                    ) : (
                      <p className="rounded-lg bg-[#EFECE2] px-3 py-1.5 text-[11px] text-[#55615B]">
                        Add ₹{Math.max(0, 400 - cart.subtotal)} more to unlock 5% Feast Savings (up
                        to ₹100 off).
                      </p>
                    )}

                    {rewardDiscount > 0 && (
                      <div className="flex items-center justify-between font-medium text-[#113C2B]">
                        <span className="inline-flex items-center gap-1">
                          <Ticket className="h-3.5 w-3.5" />
                          {rewardCode ? `Reward (${rewardCode})` : 'Genie Reward'}
                        </span>
                        <span className="font-mono tabular-nums">− ₹{rewardDiscount}</span>
                      </div>
                    )}

                    {coinsDiscount > 0 && (
                      <div className="flex items-center justify-between font-medium text-[#113C2B]">
                        <span className="inline-flex items-center gap-1">
                          <Coins className="h-3.5 w-3.5" />
                          Genie Coins ({coinsToRedeem})
                        </span>
                        <span className="font-mono tabular-nums">− ₹{coinsDiscount}</span>
                      </div>
                    )}

                    {(discount > 0 || rewardDiscount > 0 || coinsDiscount > 0) && (
                      <div className="flex items-center justify-between text-xs text-[#55615B]">
                        <span>Taxable Amount</span>
                        <span className="font-mono tabular-nums text-[#18201C]">₹{taxable}</span>
                      </div>
                    )}

                    {/* Apply/remove Genie Reward voucher */}
                    {onApplyReward && (
                      <div className="pt-2">
                        {rewardCode ? (
                          <div className="flex items-center justify-between rounded-xl border border-[#113C2B]/20 bg-[#E7F0EA] px-3 py-2 text-xs">
                            <span className="font-mono font-semibold text-[#113C2B]">
                              {rewardCode} applied
                            </span>
                            {onRemoveReward && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void onRemoveReward()}
                                className="font-medium text-[#C2410C] hover:underline"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={voucherInput}
                                onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                                placeholder="GENIE50 or REWARD-XXXXXX"
                                className="min-w-0 flex-1 rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3 py-1.5 font-mono text-xs uppercase outline-none focus:border-[#113C2B]"
                              />
                              <button
                                type="button"
                                disabled={busy || !voucherInput.trim()}
                                onClick={() => {
                                  const code = voucherInput.trim();
                                  setVoucherInput('');
                                  void onApplyReward(code);
                                }}
                                className="rounded-xl bg-[#113C2B] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1B543D] disabled:opacity-45"
                              >
                                Apply
                              </button>
                            </div>
                            {availableCoupons.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {availableCoupons.map((coupon) => (
                                  <button
                                    key={coupon.code}
                                    type="button"
                                    disabled={busy || !coupon.eligible}
                                    onClick={() => void onApplyReward(coupon.code)}
                                    title={coupon.description}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors ${
                                      coupon.eligible
                                        ? 'border-[#113C2B]/25 bg-[#E7F0EA] text-[#113C2B] hover:bg-[#113C2B] hover:text-white'
                                        : 'cursor-not-allowed border-[#E2DFD3] bg-[#F6F4ED] text-[#8C9590]'
                                    }`}
                                  >
                                    <Tag className="h-2.5 w-2.5" />
                                    <span className="font-mono font-semibold">{coupon.code}</span>
                                    <span>· ₹{coupon.discountPreview} off</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs text-[#55615B]">
                      <span>CGST (2.5%)</span>
                      <span className="font-mono tabular-nums text-[#18201C]">
                        ₹{cgst.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#55615B]">
                      <span>SGST (2.5%)</span>
                      <span className="font-mono tabular-nums text-[#18201C]">
                        ₹{sgst.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#55615B]">
                      <span>Delivery ({cart.distanceKm} km)</span>
                      <span className="font-mono tabular-nums text-[#18201C]">
                        ₹{cart.deliveryFee}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-[#E2DFD3] pt-3 text-base font-semibold text-[#113C2B]">
                      <span>Final Payable</span>
                      <span className="font-mono tabular-nums">₹{cart.total}</span>
                    </div>
                    <div className="flex items-center gap-2 pt-1 text-xs text-[#55615B]">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[#113C2B]" />
                      <span className="truncate">
                        ETA <strong className="text-[#18201C]">{cart.etaMinutes} min</strong> ·{' '}
                        {cart.deliveryAddress}
                      </span>
                    </div>
                  </div>

                  {cart.exceedsUserBudget && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-[#C2410C]/25 bg-[#FFF2EB] p-3.5 text-xs text-[#9A3412]">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        Total ₹{cart.total} exceeds your default budget of ₹{cart.userBudget}.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {cart && cart.items.length > 0 && (
              <div className="border-t border-[#E2DFD3] bg-white px-6 py-4">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  disabled={busy || !isCartAvailable}
                  onClick={() => void onProceedToCheckout()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#113C2B] px-5 py-3 text-sm font-semibold text-[#84CC16] transition-colors hover:bg-[#0B2A1E] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <CreditCard className="h-4 w-4" />
                  {busy
                    ? 'Preparing checkout...'
                    : !isCartAvailable
                      ? 'Resolve availability issues'
                      : `Proceed to checkout · ₹${cart.total}`}
                </motion.button>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
