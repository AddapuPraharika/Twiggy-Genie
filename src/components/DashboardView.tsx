import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Download,
  FileText,
  ShoppingBag,
  Sparkles,
  Star,
  Clock,
  ReceiptIndianRupee,
  ShieldCheck,
  TrendingDown,
  Package,
  Crown,
  Flame,
  Gift,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { downloadInvoicePdf } from '../lib/invoicePdf.ts';
import {
  EASE_SETTLE,
  VIEWPORT_ONCE,
  fadeUpVariant,
  staggerContainer,
} from '../lib/motion.ts';
import {
  HERO_IMAGE,
  type ActiveTab,
  type CartState,
  type InvoiceRecord,
  type OrderRecord,
  type RestaurantItem,
  type RewardsDashboardData,
  type UserAccount,
  type UserProfile,
} from '../types.ts';
import { getRestaurantImageUrl } from '../lib/foodImages.ts';
import { FoodImage } from './FoodImage.tsx';

interface DashboardViewProps {
  user: UserAccount;
  profile: UserProfile;
  cart: CartState | null;
  onNavigate: (tab: ActiveTab) => void;
  onOpenCart: () => void;
  onOpenOrder: (orderId: string) => void;
  onOpenInvoice: (orderId: string) => void;
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
}

export function DashboardView({
  user,
  profile,
  cart,
  onNavigate,
  onOpenCart,
  onOpenOrder,
  onOpenInvoice,
  onNotify,
}: DashboardViewProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [kitchens, setKitchens] = useState<RestaurantItem[]>([]);
  const [rewards, setRewards] = useState<RewardsDashboardData['account'] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      apiFetch<{ orders: OrderRecord[] }>('/api/orders').catch(() => ({ orders: [] })),
      apiFetch<{ invoices: InvoiceRecord[] }>('/api/invoices').catch(() => ({ invoices: [] })),
      apiFetch<{ restaurants: RestaurantItem[] }>(
        `/api/restaurants?city=${encodeURIComponent(profile.city)}&onlyOpen=true&limit=6`,
      ).catch(() => ({ restaurants: [] })),
      apiFetch<RewardsDashboardData>('/api/rewards/dashboard').catch(() => null),
    ])
      .then(([ordRes, invRes, restRes, rewRes]) => {
        if (!active) return;
        setOrders(ordRes.orders);
        setInvoices(invRes.invoices);
        setKitchens(restRes.restaurants);
        if (rewRes?.account) setRewards(rewRes.account);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profile.city]);

  const firstName = user.name?.trim().split(/\s+/)[0] || 'Guest';
  const activeOrders = orders.filter((o) => o.status !== 'CANCELLED');
  const totalSpend = activeOrders.reduce((sum, o) => sum + o.total, 0);
  const totalSavings = invoices
    .filter((i) => i.paymentStatus === 'PAID')
    .reduce((sum, i) => sum + (i.discountAmount || 0), 0);
  const guardrailCount = 1 + profile.allergens.length;

  const invoiceByOrderId = new Map(invoices.map((inv) => [inv.orderId, inv]));

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      {/* Hero Banner Card */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: EASE_SETTLE }}
        className="relative overflow-hidden rounded-3xl bg-[#113C2B] text-[#F6F4ED] shadow-[0_24px_54px_-24px_rgba(11,42,30,0.42)]"
      >
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-between p-7 sm:p-10 lg:col-span-7">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#A8D96C] uppercase">
                Twiggy Genie · Cravings Meet Intelligence
              </p>
              <h1 className="font-display mt-2.5 text-balance text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                {greeting}, {firstName}.
              </h1>
              <p className="mt-2 text-xs font-medium text-[#C7DDD2]">
                {profile.city} · {profile.diet} profile
                {profile.allergens.length > 0
                  ? ` · ${profile.allergens.length} allergen${profile.allergens.length === 1 ? '' : 's'} blocked`
                  : ''}
              </p>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#E7F0EA]/90 sm:text-base">
                Every kitchen, menu item, and GST tax invoice is verified automatically on the
                server. Orders over ₹400 unlock an instant 5% feast discount.
              </p>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => onNavigate('genie')}
                className="inline-flex items-center gap-2 rounded-full bg-[#84CC16] px-6 py-2.5 text-sm font-semibold text-[#0B2A1E] transition-colors hover:bg-[#9BE22B]"
              >
                <Sparkles className="h-4 w-4" />
                Order with Genie
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => onNavigate('explore')}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10"
              >
                Browse kitchens
                <ArrowRight className="h-4 w-4" />
              </motion.button>
              {cart && cart.itemCount > 0 && (
                <button
                  type="button"
                  onClick={onOpenCart}
                  className="inline-flex items-center gap-2 rounded-full border border-[#84CC16]/40 bg-[#0B2A1E]/60 px-4 py-2.5 text-xs font-medium text-[#84CC16] transition-colors hover:bg-[#0B2A1E]"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span className="font-mono tabular-nums">
                    {cart.itemCount} in bag · ₹{cart.total}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="relative hidden min-h-[260px] lg:col-span-5 lg:block">
            <FoodImage
              src={HERO_IMAGE}
              alt="Curated Indian dining spread"
              fallbackCategory="North Indian"
              eager
              className="h-full w-full object-cover"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#113C2B] via-[#113C2B]/25 to-transparent"
            />
          </div>
        </div>
      </motion.section>

      {/* 4-Metric KPI Strip */}
      <motion.section
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
        className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {[
          {
            label: 'Total Orders',
            value: String(orders.length),
            sub: `${activeOrders.length} active or delivered`,
            icon: Package,
          },
          {
            label: 'Total Spend',
            value: `₹${totalSpend.toLocaleString('en-IN')}`,
            sub: `${invoices.length} invoice${invoices.length === 1 ? '' : 's'} issued`,
            icon: ReceiptIndianRupee,
          },
          {
            label: 'Discount Savings',
            value: `₹${totalSavings.toLocaleString('en-IN')}`,
            sub: '5% off on orders ≥ ₹400',
            icon: TrendingDown,
          },
          {
            label: 'Active Guardrails',
            value: String(guardrailCount),
            sub: profile.defaultBudget ? `Budget cap ₹${profile.defaultBudget}` : 'Diet & allergens enforced',
            icon: ShieldCheck,
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={kpi.label}
              variants={fadeUpVariant}
              whileHover={{ y: -2 }}
              className="rounded-2xl border border-[#E2DFD3] bg-white p-5 transition-shadow hover:shadow-[0_14px_30px_-20px_rgba(17,60,43,0.22)]"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[#55615B]">{kpi.label}</p>
                <Icon className="h-4 w-4 text-[#113C2B]" />
              </div>
              <p className="font-mono mt-2.5 text-2xl font-semibold tracking-tight text-[#18201C] tabular-nums">
                {loading ? '—' : kpi.value}
              </p>
              <p className="mt-1 text-xs text-[#55615B]">{kpi.sub}</p>
            </motion.div>
          );
        })}
      </motion.section>

      {/* Live Genie Rewards Progress Strip */}
      {rewards && (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.08, ease: EASE_SETTLE }}
          className="mt-6 flex flex-wrap items-center justify-between gap-5 rounded-3xl border border-[#113C2B]/15 bg-[#EFECE2] px-6 py-5"
        >
          <div className="min-w-[240px] flex-1">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#113C2B] px-2.5 py-0.5 font-mono font-semibold text-[#84CC16]">
                <Crown className="h-3 w-3" />
                LVL {rewards.level}
              </span>
              <span className="font-semibold text-[#18201C]">{rewards.levelTitle}</span>
              <span className="text-[#55615B]">· Rank #{rewards.rank}</span>
            </div>
            <div className="mt-2.5 h-2 w-full max-w-md overflow-hidden rounded-full bg-white">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: rewards.levelProgressPercent / 100 }}
                transition={{ duration: 0.7, ease: EASE_SETTLE }}
                style={{ transformOrigin: '0% 50%' }}
                className="h-full w-full rounded-full bg-[#113C2B]"
              />
            </div>
            <p className="mt-1.5 font-mono text-[11px] text-[#55615B] tabular-nums">
              {rewards.xp.toLocaleString('en-IN')} XP
              {rewards.nextLevelXp
                ? ` / ${rewards.nextLevelXp.toLocaleString('en-IN')} XP to Level ${rewards.level + 1}`
                : ' · Max Level'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="text-right font-mono text-xs tabular-nums">
              <p className="font-bold text-[#113C2B]">
                {rewards.pointsBalance.toLocaleString('en-IN')} pts
              </p>
              <p className="inline-flex items-center gap-1 text-[#55615B]">
                <Flame className="h-3 w-3 text-[#C2410C]" />
                {rewards.currentStreak}d streak
              </p>
            </div>
            {rewards.surpriseCredits > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#113C2B] px-3 py-1 text-[11px] font-semibold text-[#84CC16]">
                <Gift className="h-3.5 w-3.5" />
                {rewards.surpriseCredits} Box{rewards.surpriseCredits === 1 ? '' : 'es'}
              </span>
            )}
            <button
              type="button"
              onClick={() => onNavigate('rewards')}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#113C2B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1B543D]"
            >
              Rewards hub
              <ArrowRight className="h-3.5 w-3.5 text-[#84CC16]" />
            </button>
          </div>
        </motion.section>
      )}

      {/* Recent Orders & Automatic Invoices + Bag Snapshot */}
      <section className="mt-8 grid gap-7 lg:grid-cols-12">
        {/* Recent Orders & Bills */}
        <div className="rounded-3xl border border-[#E2DFD3] bg-white p-6 lg:col-span-8">
          <div className="flex items-center justify-between gap-4 border-b border-[#E2DFD3] pb-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#18201C]">
                Recent orders &amp; invoices
              </h2>
              <p className="mt-0.5 text-xs text-[#55615B]">
                View, print, or download an itemized PDF bill for every completed order.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="group inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#113C2B] hover:text-[#1B543D]"
            >
              All orders
              <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </button>
          </div>

          {loading ? (
            <div className="mt-4 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-20 animate-pulse rounded-2xl bg-[#EFECE2]" />
              ))}
            </div>
          ) : orders.length === 0 ? (
            <div className="py-12 text-center">
              <FileText className="mx-auto h-7 w-7 text-[#55615B]" />
              <p className="font-display mt-3 text-lg font-semibold text-[#18201C]">
                No orders yet
              </p>
              <p className="mx-auto mt-1 max-w-xs text-xs text-[#55615B]">
                Place your first meal to automatically generate an itemized GST PDF invoice here.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('genie')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#113C2B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B543D]"
              >
                Ask Genie for lunch
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="mt-2 divide-y divide-[#E2DFD3]">
              {orders.slice(0, 5).map((order) => {
                const inv = invoiceByOrderId.get(order.id);
                return (
                  <div
                    key={order.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <p className="font-display text-base font-semibold text-[#18201C]">
                          {order.restaurantName}
                        </p>
                        <span
                          className={`text-xs font-medium ${
                            order.status === 'CANCELLED'
                              ? 'text-[#C2410C]'
                              : order.status === 'DELIVERED'
                                ? 'text-[#113C2B]'
                                : 'text-[#55615B]'
                          }`}
                        >
                          · {order.status.replaceAll('_', ' ')}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-[#55615B] tabular-nums">
                        {inv?.invoiceNumber ?? order.invoiceNumber ?? order.id} ·{' '}
                        {order.items.length} item{order.items.length === 1 ? '' : 's'} · ₹
                        {order.total.toLocaleString('en-IN')}
                        {(order.discount ?? 0) > 0 && (
                          <span className="text-[#113C2B]"> · Saved ₹{order.discount}</span>
                        )}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenOrder(order.id)}
                        className="rounded-full border border-[#E2DFD3] px-3 py-1.5 text-xs font-medium text-[#18201C] transition-colors hover:bg-[#EFECE2]"
                      >
                        Track
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenInvoice(order.id)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#113C2B] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1B543D]"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Bill
                      </button>
                      {inv && (
                        <button
                          type="button"
                          title="Download PDF invoice"
                          aria-label={`Download PDF for ${inv.invoiceNumber}`}
                          onClick={() => {
                            downloadInvoicePdf(inv);
                            onNotify(`Downloaded ${inv.invoiceNumber}.pdf`);
                          }}
                          className="rounded-full border border-[#E2DFD3] p-1.5 text-[#113C2B] transition-colors hover:bg-[#EFECE2]"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right rail: Active Bag & Quick Order Prompts */}
        <div className="flex flex-col gap-5 lg:col-span-4">
          <div className="rounded-3xl border border-[#E2DFD3] bg-[#EFECE2] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#18201C]">Current bag</h2>
              <ShoppingBag className="h-4 w-4 text-[#113C2B]" />
            </div>
            {cart && cart.itemCount > 0 ? (
              <div className="mt-3">
                <p className="text-sm font-medium text-[#18201C]">
                  {cart.restaurant?.name ?? 'Active order'}
                </p>
                <p className="mt-1 font-mono text-xs text-[#55615B] tabular-nums">
                  {cart.itemCount} item{cart.itemCount === 1 ? '' : 's'} · ETA ~{cart.etaMinutes}{' '}
                  min
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-[#E2DFD3] pt-3">
                  <span className="text-xs text-[#55615B]">Estimated total</span>
                  <span className="font-mono text-lg font-semibold text-[#113C2B] tabular-nums">
                    ₹{cart.total.toLocaleString('en-IN')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenCart}
                  className="mt-4 w-full rounded-full bg-[#113C2B] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1B543D]"
                >
                  Review bag &amp; checkout
                </button>
              </div>
            ) : (
              <div className="mt-3">
                <p className="text-xs leading-relaxed text-[#55615B]">
                  Your bag is currently empty. Ask Genie for a curated dish under your budget or
                  explore open kitchens nearby.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('explore')}
                  className="mt-4 w-full rounded-full border border-[#113C2B]/25 bg-white px-4 py-2 text-xs font-semibold text-[#113C2B] transition-colors hover:bg-[#113C2B] hover:text-white"
                >
                  Explore {profile.city}
                </button>
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-[#E2DFD3] bg-white p-6">
            <h2 className="font-display text-lg font-semibold text-[#18201C]">Safety profile</h2>
            <dl className="mt-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-[#55615B]">Dietary rule</dt>
                <dd className="font-semibold capitalize text-[#113C2B]">{profile.diet}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#55615B]">Blocked allergens</dt>
                <dd className="text-right font-medium text-[#C2410C]">
                  {profile.allergens.length > 0
                    ? profile.allergens.map((a) => a.replace('_', ' ')).join(', ')
                    : 'None'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#55615B]">Default budget</dt>
                <dd className="font-mono font-semibold text-[#18201C] tabular-nums">
                  {profile.defaultBudget ? `₹${profile.defaultBudget}` : 'Flexible'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#55615B]">Billing mode</dt>
                <dd className="font-medium text-[#113C2B]">Auto PDF Tax Invoice</dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="mt-4 w-full rounded-full border border-[#E2DFD3] px-4 py-2 text-xs font-medium text-[#18201C] transition-colors hover:bg-[#EFECE2]"
            >
              Edit preferences &amp; invoices
            </button>
          </div>
        </div>
      </section>

      {/* Featured Open Kitchens in User City */}
      <section className="mt-12">
        <motion.div
          variants={fadeUpVariant}
          initial="hidden"
          whileInView="visible"
          viewport={VIEWPORT_ONCE}
          className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2DFD3] pb-4"
        >
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-[#18201C]">
              Open right now in {profile.city}
            </h2>
            <p className="mt-1 text-xs text-[#55615B]">
              Live ETAs calculated from your default delivery address.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('explore')}
            className="group inline-flex items-center gap-1 text-xs font-semibold text-[#113C2B] hover:text-[#1B543D]"
          >
            See full catalog
            <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </button>
        </motion.div>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={VIEWPORT_ONCE}
          className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
        >
          {kitchens.map((rest) => {
            const imgSrc = getRestaurantImageUrl(rest.id, rest.cuisine, rest.imageUrl);
            return (
              <motion.button
                key={rest.id}
                type="button"
                variants={fadeUpVariant}
                whileHover={{ y: -4 }}
                transition={{ duration: 0.22, ease: EASE_SETTLE }}
                onClick={() => onNavigate('explore')}
                className="group flex flex-col overflow-hidden rounded-3xl border border-[#E2DFD3] bg-white text-left transition-shadow hover:shadow-[0_18px_40px_-20px_rgba(17,60,43,0.22)]"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-[#EFECE2]">
                  <FoodImage
                    src={imgSrc}
                    alt={`${rest.name} — ${rest.cuisine}`}
                    fallbackCategory={rest.cuisine}
                    className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                  />
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#55615B]">
                    <span>
                      {rest.cuisine} · {rest.id}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#113C2B] tabular-nums">
                      <Star className="h-3.5 w-3.5 fill-[#113C2B] text-[#113C2B]" />
                      {rest.rating.toFixed(1)}
                    </span>
                  </div>
                  <h3 className="font-display mt-1.5 text-lg font-semibold text-[#18201C] transition-colors group-hover:text-[#113C2B]">
                    {rest.name}
                  </h3>
                  <div className="mt-auto flex items-center gap-x-2.5 pt-3 font-mono text-xs text-[#55615B] tabular-nums">
                    <span className="inline-flex items-center gap-1 text-[#113C2B]">
                      <Clock className="h-3 w-3" />
                      {rest.estimatedEtaMinutes ?? 28} min
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{rest.distanceKm ?? 3.2} km</span>
                    <span aria-hidden="true">·</span>
                    <span>{'₹'.repeat(rest.priceBand)}</span>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </motion.div>
      </section>
    </div>
  );
}
