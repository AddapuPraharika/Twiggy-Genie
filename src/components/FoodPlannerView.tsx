import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Sparkles,
  Users,
  Clock,
  Star,
  ShoppingBag,
  Minus,
  Plus,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { getDishImageUrl, getRestaurantImageUrl } from '../lib/foodImages.ts';
import { EASE_SETTLE } from '../lib/motion.ts';
import { FoodImage } from './FoodImage.tsx';
import {
  ALLERGEN_OPTIONS,
  type CartState,
  type DietType,
  type FoodPlannerPlan,
  type UserProfile,
} from '../types.ts';

interface FoodPlannerViewProps {
  profile: UserProfile;
  onCartUpdated: (cart: CartState) => void;
  onOpenCart: () => void;
  onNotify: (message: string, tone?: 'ok' | 'error') => void;
}

const OCCASION_PRESETS = [
  'Team Lunch',
  'Family Dinner',
  'Game Night',
  'Birthday Feast',
  'Weekend Brunch',
  'Study Session',
];

const AGENT_STEPS = [
  'Scanning open kitchens in your city...',
  'Checking dietary & allergen restrictions...',
  'Optimizing dish quantities & Feast Savings...',
];

export function FoodPlannerView({
  profile,
  onCartUpdated,
  onOpenCart,
  onNotify,
}: FoodPlannerViewProps) {
  const [occasion, setOccasion] = useState('Team Lunch');
  const [peopleCount, setPeopleCount] = useState(4);
  const [budget, setBudget] = useState(1400);
  const [dietOverride, setDietOverride] = useState<DietType | ''>('');
  const [extraAllergens, setExtraAllergens] = useState<string[]>([]);
  const [maxEta, setMaxEta] = useState(60);
  const [maxSpice, setMaxSpice] = useState(4);
  const [notes, setNotes] = useState('');

  const [planning, setPlanning] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [loadingPlanId, setLoadingPlanId] = useState<string | null>(null);
  const [response, setResponse] = useState<{
    city: string;
    effectiveDiet: DietType;
    effectiveAllergens: string[];
    summary: string;
    evaluatedRestaurants: number;
    plans: FoodPlannerPlan[];
  } | null>(null);

  const toggleAllergen = (a: string) => {
    setExtraAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a],
    );
  };

  const handleGenerate = async () => {
    if (!occasion.trim()) {
      onNotify('Enter an occasion for your meal plan.', 'error');
      return;
    }
    setPlanning(true);
    setActiveStep(0);
    const t1 = setTimeout(() => setActiveStep(1), 700);
    const t2 = setTimeout(() => setActiveStep(2), 1500);
    try {
      const res = await apiFetch<{
        city: string;
        effectiveDiet: DietType;
        effectiveAllergens: string[];
        summary: string;
        evaluatedRestaurants: number;
        plans: FoodPlannerPlan[];
      }>('/api/planner/generate', {
        method: 'POST',
        body: JSON.stringify({
          occasion: occasion.trim(),
          peopleCount,
          budget,
          dietOverride: dietOverride || undefined,
          extraAllergens,
          maxEtaMinutes: maxEta,
          maxSpice,
          notes: notes.trim() || undefined,
        }),
      });
      setResponse(res);
      onNotify(`Generated ${res.plans.length} verified meal plans across ${res.evaluatedRestaurants} kitchens.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to generate meal plans.', 'error');
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
      setPlanning(false);
    }
  };

  const handleLoadPlan = async (plan: FoodPlannerPlan) => {
    setLoadingPlanId(plan.id);
    try {
      const res = await apiFetch<{ cart: CartState }>('/api/planner/apply-to-cart', {
        method: 'POST',
        body: JSON.stringify({
          restaurantId: plan.restaurantId,
          items: plan.items.map((i) => ({ dishId: i.dishId, quantity: i.quantity })),
        }),
      });
      onCartUpdated(res.cart);
      onNotify(`Loaded "${plan.title}" into your bag. Review & approve checkout when ready.`);
      onOpenCart();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load meal plan.', 'error');
    } finally {
      setLoadingPlanId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <div>
        <p className="font-mono text-xs font-medium tracking-wider text-[#113C2B] uppercase">
          Autonomous Agent Planner
        </p>
        <h1 className="font-display mt-1 text-3xl font-semibold tracking-tight text-[#113C2B]">
          Food Planner
        </h1>
        <p className="mt-1 text-sm text-[#55615B]">
          Describe your occasion, budget, and dietary needs. Genie compares live menus in {profile.city} and prepares the bag for your approval.
        </p>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Form */}
        <div className="rounded-3xl border border-[#E2DFD3] bg-white p-6 lg:col-span-4">
          <div className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-[#18201C]">Occasion</label>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {OCCASION_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setOccasion(p)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      occasion === p
                        ? 'bg-[#113C2B] text-white'
                        : 'bg-[#F6F4ED] text-[#55615B] hover:bg-[#EFECE2]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={occasion}
                onChange={(e) => setOccasion(e.target.value)}
                maxLength={120}
                className="mt-2 w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2 text-sm outline-none focus:border-[#113C2B] focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#18201C]">Guests</label>
                <div className="mt-1.5 flex items-center justify-between rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => setPeopleCount((c) => Math.max(1, c - 1))}
                    className="rounded-lg p-1 text-[#113C2B] hover:bg-white"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="font-mono text-sm font-semibold tabular-nums">{peopleCount}</span>
                  <button
                    type="button"
                    onClick={() => setPeopleCount((c) => Math.min(25, c + 1))}
                    className="rounded-lg p-1 text-[#113C2B] hover:bg-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#18201C]">Total budget (₹)</label>
                <input
                  type="number"
                  min={150}
                  max={50000}
                  step={50}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value) || 500)}
                  className="mt-1.5 w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3 py-2 font-mono text-sm tabular-nums outline-none focus:border-[#113C2B] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#18201C]">
                Diet (saved profile: <span className="capitalize text-[#113C2B]">{profile.diet}</span>)
              </label>
              <select
                value={dietOverride}
                onChange={(e) => setDietOverride(e.target.value as DietType | '')}
                className="mt-1.5 w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2 text-xs outline-none focus:border-[#113C2B] focus:bg-white"
              >
                <option value="">Use profile default ({profile.diet})</option>
                <option value="veg">Stricter: Vegetarian</option>
                <option value="jain">Stricter: Jain-friendly</option>
                <option value="eggetarian">Eggetarian</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#18201C]">
                Additional allergens to avoid
              </label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {ALLERGEN_OPTIONS.map((a) => {
                  const lockedByProfile = profile.allergens.includes(a);
                  const active = lockedByProfile || extraAllergens.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      disabled={lockedByProfile}
                      onClick={() => toggleAllergen(a)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                        active
                          ? 'bg-[#9A3412] text-white'
                          : 'bg-[#F6F4ED] text-[#55615B] hover:bg-[#EFECE2]'
                      } ${lockedByProfile ? 'opacity-80' : ''}`}
                    >
                      {a.replace('_', ' ')}
                      {lockedByProfile ? ' *' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label>
                <span className="font-semibold text-[#18201C] tabular-nums">Max ETA: {maxEta}m</span>
                <input
                  type="range"
                  min={25}
                  max={90}
                  step={5}
                  value={maxEta}
                  onChange={(e) => setMaxEta(Number(e.target.value))}
                  className="mt-1.5 w-full accent-[#113C2B]"
                />
              </label>
              <label>
                <span className="font-semibold text-[#18201C] tabular-nums">Max spice: {maxSpice}/5</span>
                <input
                  type="range"
                  min={0}
                  max={5}
                  value={maxSpice}
                  onChange={(e) => setMaxSpice(Number(e.target.value))}
                  className="mt-1.5 w-full accent-[#C2410C]"
                />
              </label>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#18201C]">Special preferences</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                maxLength={400}
                placeholder="e.g., include starters and something sweet, mild spice for kids..."
                className="mt-1.5 w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2 text-xs outline-none focus:border-[#113C2B] focus:bg-white"
              />
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              disabled={planning}
              onClick={() => void handleGenerate()}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#113C2B] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1B543D] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4 text-[#84CC16]" />
              {planning ? 'Planning meal combos...' : 'Generate Meal Plans'}
            </motion.button>
          </div>
        </div>

        {/* Output plans */}
        <div className="lg:col-span-8">
          {planning && (
            <div className="rounded-3xl bg-[#0B2A1E] p-8 text-white">
              <p className="font-mono text-xs text-[#84CC16] uppercase tracking-wider">
                Genie Planner Working
              </p>
              <div className="mt-4 space-y-3">
                {AGENT_STEPS.map((step, idx) => (
                  <div
                    key={step}
                    className={`flex items-center gap-3 text-sm transition-opacity ${
                      idx <= activeStep ? 'opacity-100' : 'opacity-40'
                    }`}
                  >
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${
                        idx <= activeStep ? 'text-[#84CC16]' : 'text-white/40'
                      }`}
                    />
                    <span>{step}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!planning && !response && (
            <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-3xl border border-[#E2DFD3] bg-white p-10 text-center">
              <Users className="h-9 w-9 text-[#113C2B]/45" />
              <h2 className="font-display mt-4 text-xl font-semibold text-[#18201C]">
                Hands-free group meal planning
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-[#55615B]">
                Every recommendation is verified directly against live restaurant menus, dietary
                guardrails, GST math, and delivery ETAs — nothing is ordered until you review your bag.
              </p>
            </div>
          )}

          {!planning && response && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: EASE_SETTLE }}
              className="space-y-5"
            >
              <div className="rounded-3xl bg-[#0B2A1E] p-5 text-white">
                <p className="font-mono text-xs text-[#84CC16] uppercase tracking-wider">
                  {response.evaluatedRestaurants} kitchens evaluated · {response.effectiveDiet}
                  {response.effectiveAllergens.length > 0
                    ? ` · no ${response.effectiveAllergens.join('/')}`
                    : ''}
                </p>
                <p className="mt-1.5 text-sm text-[#DDE7E1]">{response.summary}</p>
              </div>

              <div className="space-y-4">
                {response.plans.map((plan) => (
                  <div
                    key={plan.id}
                    className="rounded-3xl border border-[#E2DFD3] bg-white p-6 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5">
                        <FoodImage
                          src={getRestaurantImageUrl(plan.restaurantId, plan.cuisine, plan.imageUrl)}
                          alt={`${plan.restaurantName} — ${plan.cuisine}`}
                          fallbackCategory={plan.cuisine}
                          className="h-14 w-14 shrink-0 rounded-2xl object-cover shadow-sm"
                        />
                        <div>
                          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#113C2B]">
                            {plan.strategy}
                          </span>
                          <h3 className="font-display mt-0.5 text-xl font-semibold text-[#18201C]">
                            {plan.title}
                          </h3>
                          <p className="mt-1 text-xs text-[#55615B]">
                            {plan.restaurantName} · {plan.cuisine}
                          </p>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <p className="text-xl font-semibold text-[#113C2B]">₹{plan.total}</p>
                        <p className="text-[11px] text-[#55615B]">
                          ₹{plan.perPersonCost} / person
                        </p>
                      </div>
                    </div>

                    <p className="mt-3 text-xs text-[#55615B]">{plan.rationale}</p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-[#55615B] tabular-nums">
                      <span className="inline-flex items-center gap-1 text-[#113C2B]">
                        <Star className="h-3.5 w-3.5 fill-[#113C2B] text-[#113C2B]" />
                        {plan.restaurantRating.toFixed(1)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {plan.etaMinutes} min
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {plan.distanceKm} km
                      </span>
                      <span
                        className={
                          plan.withinBudget
                            ? 'font-semibold text-[#113C2B]'
                            : 'font-semibold text-[#C2410C]'
                        }
                      >
                        {plan.withinBudget ? 'Within budget' : 'Slightly over budget'}
                      </span>
                    </div>

                    <div className="mt-4 divide-y divide-[#EFECE2] rounded-2xl border border-[#EFECE2] bg-[#F6F4ED] px-4 py-1">
                      {plan.items.map((item) => (
                        <div
                          key={item.dishId}
                          className="flex items-center justify-between gap-3 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FoodImage
                              src={getDishImageUrl(
                                item.name,
                                item.vegType,
                                plan.cuisine,
                                item.imageUrl,
                              )}
                              alt={item.name}
                              fallbackCategory={plan.cuisine}
                              dishName={item.name}
                              className="h-10 w-10 shrink-0 rounded-xl object-cover shadow-sm"
                            />
                            <div className="min-w-0">
                              <span className="font-semibold text-[#18201C]">{item.name}</span>
                              <span className="ml-2 text-[#55615B]">· {item.role}</span>
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[#18201C] tabular-nums">
                            {item.quantity} × ₹{item.unitPrice} = ₹{item.lineTotal}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <p className="text-xs text-[#55615B]">{plan.savingsNote}</p>
                      <button
                        type="button"
                        disabled={loadingPlanId === plan.id}
                        onClick={() => void handleLoadPlan(plan)}
                        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#113C2B] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1B543D] disabled:opacity-50"
                      >
                        <ShoppingBag className="h-3.5 w-3.5 text-[#84CC16]" />
                        {loadingPlanId === plan.id ? 'Loading bag...' : 'Load into Bag for Checkout'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}
