import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Star, FileText, ShieldCheck, Sparkles } from 'lucide-react';
import { HERO_IMAGE, type RestaurantItem } from '../types.ts';
import { TwiggyGenieLogo } from './TwiggyGenieLogo.tsx';
import { FoodImage } from './FoodImage.tsx';
import {
  FOOD_CATEGORY_CAROUSEL,
  getRestaurantImageUrl,
} from '../lib/foodImages.ts';
import {
  EASE_SETTLE,
  VIEWPORT_ONCE,
  fadeUpVariant,
  staggerContainer,
} from '../lib/motion.ts';

interface CatalogSummary {
  restaurants: number;
  openRestaurants: number;
  dishes: number;
  cities: string[];
  featured: RestaurantItem[];
}

interface LandingViewProps {
  onOpenAuth: (mode: 'login' | 'register' | 'eval') => void;
}

const PRINCIPLES = [
  {
    num: '01',
    icon: ShieldCheck,
    title: 'Deterministic diet & allergen defense',
    body: 'Vegetarian, Jain, and Eggetarian rules plus strict allergen exclusions run inside the commerce backend. Restaurant descriptions are isolated as untrusted data.',
  },
  {
    num: '02',
    icon: FileText,
    title: 'Automatic GST billing & PDF invoices',
    body: 'Every placed order generates an itemized invoice with dish prices, 5% feast savings above ₹400, CGST/SGST split, delivery fees, and instant PDF download or print.',
  },
  {
    num: '03',
    icon: Sparkles,
    title: 'Built on open MCP contracts',
    body: 'Connect Claude Desktop, MCP Inspector, or custom assistants directly to POST /mcp with a Bearer token, single-use confirmation IDs, and live SSE order tracking.',
  },
];

export function LandingView({ onOpenAuth }: LandingViewProps) {
  const [summary, setSummary] = useState<CatalogSummary | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/catalog/summary')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setSummary(data as CatalogSummary);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="bg-[#F6F4ED]">
      {/* Section 1: Editorial Split Hero */}
      <section className="mx-auto max-w-7xl px-6 pt-12 pb-16 lg:pt-16 lg:pb-24">
        <div className="grid items-stretch gap-10 lg:grid-cols-12 lg:gap-14">
          <div className="flex flex-col justify-center lg:col-span-6">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: EASE_SETTLE }}
              className="mb-6"
            >
              <TwiggyGenieLogo variant="stacked" size="lg" showTagline={true} />
            </motion.div>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.04, ease: EASE_SETTLE }}
              className="text-xs font-semibold tracking-wider uppercase text-[#145C3D]"
            >
              Model Context Protocol · Intelligent Food Delivery
            </motion.p>

            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.06, ease: EASE_SETTLE }}
              className="font-display text-balance mt-4 text-[clamp(2.5rem,4.6vw,4.15rem)] font-semibold leading-[1.04] tracking-[-0.025em] text-[#18201C]"
            >
              Say what you crave. Let your assistant order it safely.
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.14, ease: EASE_SETTLE }}
              className="mt-6 max-w-xl text-base leading-relaxed text-[#55615B] sm:text-lg"
            >
              Twiggy Genie searches{' '}
              <span className="font-medium text-[#113C2B] tabular-nums">
                {summary?.restaurants ?? 120}
              </span>{' '}
              kitchens and{' '}
              <span className="font-medium text-[#113C2B] tabular-nums">
                {(summary?.dishes ?? 3000).toLocaleString('en-IN')}
              </span>{' '}
              dishes across six cities—checking diet, allergens, budget, and delivery ETA before
              generating your confirmed GST invoice.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.22, ease: EASE_SETTLE }}
              className="mt-8 flex flex-wrap items-center gap-3.5"
            >
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center gap-2 rounded-full bg-[#113C2B] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1B543D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#113C2B]"
              >
                Start ordering
                <ArrowRight className="h-4 w-4 text-[#84CC16]" />
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => onOpenAuth('eval')}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DFD3] bg-white px-6 py-3 text-sm font-medium text-[#18201C] transition-colors hover:border-[#113C2B]/30 hover:bg-[#EFECE2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#113C2B]"
              >
                Try an eval profile
              </motion.button>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.34 }}
              className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#E2DFD3] pt-5 text-xs text-[#55615B]"
            >
              <span>
                <strong className="font-mono font-medium text-[#113C2B]">POST /mcp</strong>{' '}
                Streamable HTTP
              </span>
              <span aria-hidden="true">·</span>
              <span>8 typed commerce tools</span>
              <span aria-hidden="true">·</span>
              <span>Automatic PDF tax invoice</span>
            </motion.div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.1, ease: EASE_SETTLE }}
            className="flex flex-col lg:col-span-6"
          >
            <div className="flex h-full flex-col overflow-hidden rounded-3xl border border-[#E2DFD3] bg-white shadow-[0_24px_54px_-26px_rgba(17,60,43,0.28)]">
              <div className="relative flex-1 overflow-hidden bg-[#EFECE2] aspect-[16/10] lg:aspect-auto">
                <motion.img
                  src={HERO_IMAGE}
                  alt="Overhead spread of crispy masala dosa, clay-pot biryani, charred paneer skewers, emerald chutney, and spiced gravy"
                  referrerPolicy="no-referrer"
                  initial={{ scale: 1.07 }}
                  animate={{ scale: 1 }}
                  transition={{ duration: 1.1, ease: EASE_SETTLE }}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="border-t border-[#E2DFD3] bg-white px-6 py-5">
                <p className="text-xs font-medium text-[#55615B]">Natural-language order prompt</p>
                <p className="font-display mt-1.5 text-lg font-medium leading-snug text-[#18201C]">
                  “Order something spicy under ₹300 that arrives within 30 minutes. Vegetarian, no
                  peanuts.”
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#55615B]">
                  <span className="font-medium text-[#113C2B]">Diet verified</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#113C2B]">Peanuts excluded</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#C2410C]">PDF invoice on confirm</span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Section 2: Deep Forest Editorial Architecture Band */}
      <section className="bg-[#113C2B] py-20 text-[#F6F4ED]">
        <div className="mx-auto max-w-7xl px-6">
          <motion.div
            variants={fadeUpVariant}
            initial="hidden"
            whileInView="visible"
            viewport={VIEWPORT_ONCE}
            className="max-w-2xl"
          >
            <h2 className="font-display text-balance text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Safety rules and billing enforced in the backend, not left to prompt wording.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[#C7DDD2]">
              The web assistant and external MCP clients execute through the exact same validation
              and invoicing pipeline before a single rupee is billed.
            </p>
          </motion.div>

          <motion.div
            variants={staggerContainer}
            initial="hidden"
            whileInView="visible"
            viewport={VIEWPORT_ONCE}
            className="mt-14 grid gap-10 md:grid-cols-3"
          >
            {PRINCIPLES.map((item) => {
              const Icon = item.icon;
              return (
                <motion.article
                  key={item.num}
                  variants={fadeUpVariant}
                  className="border-t border-white/15 pt-6"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-[#84CC16] tabular-nums">{item.num}</span>
                    <Icon className="h-4 w-4 text-[#84CC16]" />
                  </div>
                  <h3 className="font-display mt-3 text-xl font-medium tracking-tight text-white">
                    {item.title}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#C7DDD2]">{item.body}</p>
                </motion.article>
              );
            })}
          </motion.div>
        </div>
      </section>

      {/* Section 2.5: Cravings on Your Mind */}
      <section className="border-b border-[#E2DFD3] bg-white py-12">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold tracking-wider uppercase text-[#145C3D]">
                Visual Food Discovery
              </p>
              <h2 className="font-display mt-1 text-2xl font-semibold tracking-tight text-[#18201C]">
                What are you craving today?
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#145C3D] hover:text-[#0D3825]"
            >
              See all categories
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="no-scrollbar mt-6 flex gap-4 overflow-x-auto pb-2">
            {FOOD_CATEGORY_CAROUSEL.map((cat) => (
              <button
                key={cat.name}
                type="button"
                onClick={() => onOpenAuth('register')}
                className="group flex w-28 shrink-0 flex-col items-center text-center focus-visible:outline-2 focus-visible:outline-[#145C3D]"
              >
                <div className="relative h-20 w-20 overflow-hidden rounded-full border-2 border-[#E2DFD3] shadow-sm transition-transform duration-200 group-hover:scale-105 group-hover:border-[#145C3D]">
                  <FoodImage
                    src={cat.image}
                    alt={cat.name}
                    fallbackCategory={cat.filterKey}
                    className="h-full w-full object-cover"
                  />
                </div>
                <span className="mt-2 text-xs font-medium text-[#18201C] group-hover:text-[#145C3D]">
                  {cat.name}
                </span>
                <span className="text-[10px] text-[#55615B]">{cat.count}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Section 3: Featured Live Kitchens Grid */}
      <section className="mx-auto max-w-7xl px-6 py-20">
        <motion.div
          variants={fadeUpVariant}
          initial="hidden"
          whileInView="visible"
          viewport={VIEWPORT_ONCE}
          className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2DFD3] pb-6"
        >
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-[#18201C]">
              Featured kitchens in the live catalog
            </h2>
            <p className="mt-1.5 text-sm text-[#55615B]">
              {summary?.cities?.join(' · ') ?? 'Bengaluru · Mumbai · Delhi · Hyderabad · Chennai · Pune'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="group inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-[#113C2B] transition-colors hover:text-[#1B543D]"
          >
            Explore all {summary?.restaurants ?? 120} kitchens
            <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </button>
        </motion.div>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={VIEWPORT_ONCE}
          className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3"
        >
          {(summary?.featured ?? []).map((rest) => {
            const imgSrc = getRestaurantImageUrl(rest.id, rest.cuisine, rest.imageUrl);
            return (
              <motion.button
                key={rest.id}
                type="button"
                variants={fadeUpVariant}
                whileHover={{ y: -4 }}
                transition={{ duration: 0.22, ease: EASE_SETTLE }}
                onClick={() => onOpenAuth('register')}
                className="group flex flex-col overflow-hidden rounded-3xl border border-[#E2DFD3] bg-white text-left transition-shadow duration-200 hover:shadow-[0_18px_42px_-22px_rgba(17,60,43,0.28)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#113C2B]"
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
                      {rest.cuisine} · {rest.city}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#113C2B] tabular-nums">
                      <Star className="h-3.5 w-3.5 fill-[#113C2B] text-[#113C2B]" />
                      {rest.rating.toFixed(1)}
                    </span>
                  </div>
                  <h3 className="font-display mt-2 text-lg font-semibold text-[#18201C] transition-colors group-hover:text-[#113C2B]">
                    {rest.name}
                  </h3>
                  <p className="mt-auto pt-3 font-mono text-xs text-[#55615B] tabular-nums">
                    {rest.id} · {rest.openHours} · {'₹'.repeat(rest.priceBand)}
                  </p>
                </div>
              </motion.button>
            );
          })}
        </motion.div>
      </section>

      {/* Section 4: Quiet Editorial Footer */}
      <footer className="border-t border-[#E2DFD3] bg-[#EFECE2]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-6 py-10 text-xs text-[#55615B] sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <TwiggyGenieLogo variant="compact" size="sm" showTagline={true} />
          </div>
          <div>
            Streamable HTTP MCP server · Deterministic safety guardrails · Automatic PDF GST
            invoicing
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="transition-colors hover:text-[#113C2B]"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('eval')}
              className="transition-colors hover:text-[#113C2B]"
            >
              Eval profile
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
