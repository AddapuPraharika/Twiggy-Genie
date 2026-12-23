import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Heart,
  Bell,
  ShoppingBag,
  Trash2,
  Star,
  Clock,
  MapPin,
  Flame,
  ShieldAlert,
  Tag,
  Check,
  Store,
  CheckCheck,
} from 'lucide-react';
import { EASE_SETTLE, SPRING_SNAPPY } from '../lib/motion.ts';
import {
  type CartState,
  type WishlistPayload,
} from '../types.ts';
import { getDishImageUrl, getRestaurantImageUrl } from '../lib/foodImages.ts';
import { apiFetch } from '../lib/api.ts';
import { FoodImage } from './FoodImage.tsx';

interface WishlistViewProps {
  wishlist: WishlistPayload | null;
  loading: boolean;
  onWishlistUpdated: (next: WishlistPayload) => void;
  onCartUpdated: (cart: CartState) => void;
  onOpenCart: () => void;
  onExplore: () => void;
  onNotify: (message: string, tone?: 'ok' | 'error') => void;
}

type WishlistTab = 'dishes' | 'restaurants' | 'alerts';

export function WishlistView({
  wishlist,
  loading,
  onWishlistUpdated,
  onCartUpdated,
  onOpenCart,
  onExplore,
  onNotify,
}: WishlistViewProps) {
  const [subTab, setSubTab] = useState<WishlistTab>('dishes');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [justAddedId, setJustAddedId] = useState<number | null>(null);
  const [markingRead, setMarkingRead] = useState(false);

  const dishes = wishlist?.dishes ?? [];
  const restaurants = wishlist?.restaurants ?? [];
  const notifications = wishlist?.notifications ?? [];
  const unreadCount = wishlist?.unreadCount ?? 0;

  const handleRemove = async (id: number, label: string) => {
    setBusyId(id);
    try {
      const next = await apiFetch<WishlistPayload>(`/api/wishlist/${id}`, {
        method: 'DELETE',
      });
      onWishlistUpdated(next);
      onNotify(`Removed ${label} from wishlist.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to remove item.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveToCart = async (id: number, dishName: string) => {
    setBusyId(id);
    try {
      const res = await apiFetch<{ cart: CartState }>(`/api/wishlist/${id}/move-to-cart`, {
        method: 'POST',
        body: JSON.stringify({ quantity: 1 }),
      });
      onCartUpdated(res.cart);
      setJustAddedId(id);
      setTimeout(() => {
        setJustAddedId((prev) => (prev === id ? null : prev));
      }, 1600);
      onNotify(`Moved ${dishName} to your bag.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Blocked by safety or availability check.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkRead = async (id?: number) => {
    setMarkingRead(true);
    try {
      const next = await apiFetch<WishlistPayload>('/api/wishlist/notifications/read', {
        method: 'POST',
        body: JSON.stringify(id ? { id } : {}),
      });
      onWishlistUpdated(next);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update alerts.', 'error');
    } finally {
      setMarkingRead(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs font-medium tracking-wider text-[#113C2B] uppercase">
            Saved Favourites &amp; Price Alerts
          </p>
          <h1 className="font-display mt-1 text-3xl font-semibold tracking-tight text-[#113C2B]">
            Your Wishlist
          </h1>
          <p className="mt-1 text-sm text-[#55615B] tabular-nums">
            {dishes.length} dish{dishes.length === 1 ? '' : 'es'} · {restaurants.length} kitchen
            {restaurants.length === 1 ? '' : 's'}
            {unreadCount > 0 ? ` · ${unreadCount} new alert${unreadCount === 1 ? '' : 's'}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-2 rounded-full border border-[#113C2B]/25 bg-white px-4 py-2 text-xs font-semibold text-[#113C2B] transition-colors hover:bg-[#EFECE2]"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Open Bag
          </button>
          <button
            type="button"
            onClick={onExplore}
            className="inline-flex items-center gap-2 rounded-full bg-[#113C2B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1B543D]"
          >
            Explore more
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#E2DFD3] pb-4">
        <div className="isolate flex flex-wrap items-center gap-1.5">
          {(
            [
              ['dishes', `Saved Dishes (${dishes.length})`],
              ['restaurants', `Saved Kitchens (${restaurants.length})`],
              ['alerts', `Alerts${unreadCount > 0 ? ` (${unreadCount})` : ''}`],
            ] as Array<[WishlistTab, string]>
          ).map(([id, label]) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`relative rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                  active ? 'text-white' : 'text-[#55615B] hover:bg-[#EFECE2] hover:text-[#113C2B]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="wishlist-subtab-bg"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 z-0 rounded-full bg-[#113C2B]"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  {id === 'alerts' && <Bell className="h-3 w-3" />}
                  {id === 'restaurants' && <Store className="h-3 w-3" />}
                  {id === 'dishes' && <Heart className="h-3 w-3" />}
                  {label}
                </span>
              </button>
            );
          })}
        </div>

        {subTab === 'alerts' && unreadCount > 0 && (
          <button
            type="button"
            disabled={markingRead}
            onClick={() => void handleMarkRead()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DFD3] bg-white px-3.5 py-1.5 text-xs font-medium text-[#113C2B] hover:bg-[#EFECE2] disabled:opacity-50"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all read
          </button>
        )}
      </div>

      {loading && !wishlist ? (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 animate-pulse rounded-3xl bg-[#EFECE2]" />
          ))}
        </div>
      ) : subTab === 'dishes' ? (
        dishes.length === 0 ? (
          <div className="mt-16 rounded-3xl border border-[#E2DFD3] bg-white p-12 text-center">
            <Heart className="mx-auto h-10 w-10 text-[#113C2B]/40" />
            <h2 className="font-display mt-4 text-xl font-semibold text-[#18201C]">
              No saved dishes yet
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[#55615B]">
              Tap the heart icon on any dish in Explore or Snap &amp; Order to save it here and get
              notified about discounts and availability.
            </p>
            <button
              type="button"
              onClick={onExplore}
              className="mt-5 rounded-full bg-[#113C2B] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1B543D]"
            >
              Browse dishes
            </button>
          </div>
        ) : (
          <div className="mt-7 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <AnimatePresence initial={false}>
              {dishes.map((dish, idx) => {
                const isAdded = justAddedId === dish.id;
                const canAdd = dish.restaurantIsOpen && dish.safeForUser;
                return (
                  <motion.div
                    key={dish.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.24, delay: Math.min(idx * 0.03, 0.2), ease: EASE_SETTLE }}
                    className="flex flex-col justify-between rounded-3xl border border-[#E2DFD3] bg-white p-5 transition-shadow hover:shadow-[0_14px_32px_-20px_rgba(17,60,43,0.28)]"
                  >
                    <div>
                      <div className="mb-3 aspect-[16/10] w-full overflow-hidden rounded-2xl bg-[#EFECE2]">
                        <FoodImage
                          src={getDishImageUrl(dish.name, dish.vegType, dish.cuisine, dish.imageUrl)}
                          alt={dish.name}
                          fallbackCategory={dish.cuisine}
                          dishName={dish.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${
                                dish.vegType === 'veg'
                                  ? 'bg-[#113C2B]'
                                  : dish.vegType === 'egg'
                                    ? 'bg-[#D97706]'
                                    : 'bg-[#C2410C]'
                              }`}
                            />
                            <h3 className="truncate text-sm font-semibold text-[#18201C]">
                              {dish.name}
                            </h3>
                          </div>
                          <p className="mt-0.5 text-xs text-[#55615B]">
                            {dish.restaurantName} · {dish.restaurantCity}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === dish.id}
                          onClick={() => void handleRemove(dish.id, dish.name)}
                          aria-label={`Remove ${dish.name} from wishlist`}
                          className="rounded-full p-2 text-[#C2410C] transition-colors hover:bg-[#FFF2EB]"
                        >
                          <Heart className="h-4 w-4 fill-[#C2410C]" />
                        </button>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs text-[#55615B] tabular-nums">
                        <span className="text-sm font-semibold text-[#113C2B]">₹{dish.price}</span>
                        {dish.priceDrop > 0 && dish.savedPrice && (
                          <span className="text-[#9A3412] line-through">₹{dish.savedPrice}</span>
                        )}
                        <span className="inline-flex items-center gap-0.5 text-[#113C2B]">
                          <Star className="h-3 w-3 fill-[#113C2B] text-[#113C2B]" />
                          {dish.rating.toFixed(1)}
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="h-3 w-3" />
                          {dish.etaMinutes}m
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="h-3 w-3" />
                          {dish.distanceKm} km
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Flame className="h-3 w-3 text-[#C2410C]" />
                          {dish.spiceLevel}/5
                        </span>
                      </div>

                      {(dish.discountLabel || dish.priceDrop > 0) && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#113C2B]">
                          <Tag className="h-3 w-3" />
                          {dish.priceDrop > 0 ? (
                            <span>Price dropped ₹{dish.priceDrop}!</span>
                          ) : (
                            <span>{dish.discountLabel}</span>
                          )}
                        </div>
                      )}

                      {!dish.restaurantIsOpen && (
                        <p className="mt-2 text-xs font-medium text-[#C2410C]">
                          Kitchen currently closed — we&apos;ll alert you when it reopens.
                        </p>
                      )}
                      {!dish.safeForUser && dish.blockedReason && (
                        <p className="mt-2 flex items-center gap-1 text-xs text-[#9A3412]">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          <span>{dish.blockedReason}</span>
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex items-center gap-2 border-t border-[#EFECE2] pt-3">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        disabled={busyId === dish.id || !canAdd}
                        onClick={() => void handleMoveToCart(dish.id, dish.name)}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                          isAdded
                            ? 'bg-[#84CC16] text-[#0B2A1E]'
                            : canAdd
                              ? 'bg-[#113C2B] text-white hover:bg-[#1B543D]'
                              : 'cursor-not-allowed border border-[#E2DFD3] bg-[#F6F4ED] text-[#8C9590]'
                        }`}
                      >
                        {isAdded ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Added to Bag
                          </>
                        ) : (
                          <>
                            <ShoppingBag className="h-3.5 w-3.5" />
                            {busyId === dish.id
                              ? 'Moving...'
                              : dish.restaurantIsOpen
                                ? 'Move to Bag'
                                : 'Closed'}
                          </>
                        )}
                      </motion.button>
                      <button
                        type="button"
                        disabled={busyId === dish.id}
                        onClick={() => void handleRemove(dish.id, dish.name)}
                        aria-label="Delete saved dish"
                        className="rounded-full border border-[#E2DFD3] p-2 text-[#55615B] hover:border-[#C2410C]/40 hover:bg-[#FFF2EB] hover:text-[#C2410C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )
      ) : subTab === 'restaurants' ? (
        restaurants.length === 0 ? (
          <div className="mt-16 rounded-3xl border border-[#E2DFD3] bg-white p-12 text-center">
            <Store className="mx-auto h-10 w-10 text-[#113C2B]/40" />
            <h2 className="font-display mt-4 text-xl font-semibold text-[#18201C]">
              No saved kitchens yet
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[#55615B]">
              Heart your favourite restaurants in Explore to quickly check if they&apos;re open and
              receive availability alerts.
            </p>
          </div>
        ) : (
          <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {restaurants.map((rest) => {
              const img = getRestaurantImageUrl(rest.restaurantId, rest.cuisine, rest.imageUrl);
              return (
                <motion.div
                  key={rest.id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="group overflow-hidden rounded-3xl border border-[#E2DFD3] bg-white"
                >
                  <div className="relative aspect-[16/10] overflow-hidden bg-[#EFECE2]">
                    <FoodImage
                      src={img}
                      alt={rest.name}
                      fallbackCategory={rest.cuisine}
                      className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 ${
                        rest.isOpen ? '' : 'opacity-70 grayscale'
                      }`}
                    />
                    <button
                      type="button"
                      disabled={busyId === rest.id}
                      onClick={() => void handleRemove(rest.id, rest.name)}
                      aria-label={`Remove ${rest.name} from wishlist`}
                      className="absolute top-3 right-3 rounded-full bg-white/92 p-2 text-[#C2410C] shadow-sm backdrop-blur-sm transition-transform hover:scale-105"
                    >
                      <Heart className="h-4 w-4 fill-[#C2410C]" />
                    </button>
                  </div>
                  <div className="p-5">
                    <div className="flex items-center justify-between text-xs text-[#55615B]">
                      <span>
                        {rest.cuisine} · {rest.city}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#113C2B] tabular-nums">
                        <Star className="h-3.5 w-3.5 fill-[#113C2B] text-[#113C2B]" />
                        {rest.rating.toFixed(1)}
                      </span>
                    </div>
                    <h3 className="font-display mt-1 text-lg font-semibold text-[#18201C]">
                      {rest.name}
                    </h3>
                    <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-xs text-[#55615B] tabular-nums">
                      <span className={rest.isOpen ? 'font-semibold text-[#113C2B]' : 'font-semibold text-[#C2410C]'}>
                        {rest.isOpen ? 'Open now' : 'Closed'}
                      </span>
                      <span>·</span>
                      <span>{rest.etaMinutes}m</span>
                      <span>·</span>
                      <span>{rest.distanceKm} km</span>
                    </div>
                    {rest.discountLabel && (
                      <p className="mt-2 text-xs font-semibold text-[#113C2B]">{rest.discountLabel}</p>
                    )}
                    <button
                      type="button"
                      onClick={onExplore}
                      className="mt-4 w-full rounded-full border border-[#113C2B]/25 py-2 text-xs font-semibold text-[#113C2B] transition-colors hover:bg-[#113C2B] hover:text-white"
                    >
                      Browse menu in Explore
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )
      ) : notifications.length === 0 ? (
        <div className="mt-16 rounded-3xl border border-[#E2DFD3] bg-white p-12 text-center">
          <Bell className="mx-auto h-10 w-10 text-[#113C2B]/40" />
          <h2 className="font-display mt-4 text-xl font-semibold text-[#18201C]">No alerts yet</h2>
          <p className="mt-1.5 text-sm text-[#55615B]">
            Save dishes or kitchens to be notified when they unlock discounts, drop in price, or reopen.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`flex items-start justify-between gap-4 rounded-2xl border p-4 transition-colors ${
                n.isRead
                  ? 'border-[#E2DFD3] bg-white'
                  : 'border-[#113C2B]/30 bg-[#EBF3EE]'
              }`}
            >
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#113C2B]">
                  {n.type === 'PRICE_DROP'
                    ? 'Price drop'
                    : n.type === 'AVAILABLE'
                      ? 'Back online'
                      : 'Discount alert'}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[#18201C]">{n.title}</p>
                <p className="mt-0.5 text-xs text-[#55615B]">{n.message}</p>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  disabled={markingRead}
                  onClick={() => void handleMarkRead(n.id)}
                  className="shrink-0 rounded-full border border-[#113C2B]/25 bg-white px-3 py-1 text-[11px] font-semibold text-[#113C2B] hover:bg-[#113C2B] hover:text-white"
                >
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
