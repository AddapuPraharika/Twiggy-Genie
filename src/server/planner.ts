import { eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { dishes, restaurants, type DietType, type VegType } from '../db/schema.ts';
import { CITY_COORDINATES, ensureUserProfile, normalizeCity } from '../db/users.ts';
import { addToCart, CommerceError, viewCart } from './commerce.ts';
import { calculateEta, calculateOrderTotals } from './eta.ts';
import { createGeminiInteraction, getGenAiClient } from './gemini.ts';
import { checkDishSafety, normalizeAllergenList } from './guardrails.ts';
import { deriveDishCategory } from './filters.ts';
import { resolveDishImageEntry, resolveRestaurantImageEntry } from '../lib/imageRegistry.ts';
import type { FoodPlannerPlan } from '../types.ts';

const PLANNER_TIMEOUT_MS = 30000;

const DIET_STRICTNESS: Record<DietType, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

function stricterDiet(a: DietType, b?: DietType): DietType {
  if (!b) return a;
  return DIET_STRICTNESS[b] > DIET_STRICTNESS[a] ? b : a;
}

function parseJsonSafe(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as Record<string, unknown>;
}

interface CandidateRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  imageUrl: string;
  rating: number;
  lat: number;
  lng: number;
  distanceKm: number;
  estimatedEtaMinutes: number;
  safeDishes: Array<{
    id: string;
    name: string;
    imageUrl: string;
    price: number;
    vegType: VegType;
    jainFriendly: boolean;
    spiceLevel: number;
    prepMinutes: number;
    rating: number;
    category: string;
  }>;
}

function buildDeterministicPlan(params: {
  id: string;
  title: string;
  strategy: string;
  rationale: string;
  restaurant: CandidateRestaurant;
  peopleCount: number;
  budget: number;
}): FoodPlannerPlan {
  const { restaurant, peopleCount, budget } = params;
  const targetDishCount = Math.min(4, Math.max(2, Math.ceil(peopleCount / 2) + 1));
  const sortedByValue = [...restaurant.safeDishes].sort((a, b) => a.price - b.price);
  const sortedByRating = [...restaurant.safeDishes].sort((a, b) => b.rating - a.rating);
  const pool = params.strategy === 'Best Value' ? sortedByValue : sortedByRating;

  const picked: Array<{
    dish: CandidateRestaurant['safeDishes'][number];
    quantity: number;
    role: string;
  }> = [];

  const chosenIds = new Set<string>();
  const categoriesUsed = new Set<string>();

  for (const dish of pool) {
    if (picked.length >= targetDishCount) break;
    if (chosenIds.has(dish.id)) continue;
    if (categoriesUsed.has(dish.category) && pool.length > targetDishCount) continue;
    const role =
      picked.length === 0
        ? 'Main'
        : dish.category === 'Starters' || dish.category === 'Chaat & Snacks'
          ? 'Starter'
          : dish.category === 'Desserts'
            ? 'Dessert'
            : dish.category === 'Beverages'
              ? 'Drink'
              : dish.category === 'Breads'
                ? 'Side Bread'
                : 'Companion';
    picked.push({ dish, quantity: Math.max(1, Math.min(4, Math.ceil(peopleCount / 2))), role });
    chosenIds.add(dish.id);
    categoriesUsed.add(dish.category);
  }

  // Fallback fill if category diversity left fewer than 2 items
  for (const dish of pool) {
    if (picked.length >= Math.min(2, pool.length)) break;
    if (!chosenIds.has(dish.id)) {
      picked.push({ dish, quantity: 1, role: 'Companion' });
      chosenIds.add(dish.id);
    }
  }

  // Optimize quantities downward if over budget
  let maxPrep = Math.max(...picked.map((p) => p.dish.prepMinutes), 15);
  let eta = calculateEta(maxPrep, restaurant.lat, restaurant.lng, restaurant.lat, restaurant.lng);
  let subtotal = picked.reduce((acc, p) => acc + p.dish.price * p.quantity, 0);
  let totals = calculateOrderTotals(subtotal, restaurant.distanceKm);

  while (totals.total > budget && picked.some((p) => p.quantity > 1)) {
    const mostExpensiveMulti = picked
      .filter((p) => p.quantity > 1)
      .sort((a, b) => b.dish.price - a.dish.price)[0];
    if (!mostExpensiveMulti) break;
    mostExpensiveMulti.quantity -= 1;
    subtotal = picked.reduce((acc, p) => acc + p.dish.price * p.quantity, 0);
    totals = calculateOrderTotals(subtotal, restaurant.distanceKm);
  }

  maxPrep = Math.max(...picked.map((p) => p.dish.prepMinutes), 15);
  eta = {
    distanceKm: restaurant.distanceKm,
    travelMinutes: Math.max(5, restaurant.estimatedEtaMinutes - 18),
    prepMinutes: maxPrep,
    etaMinutes: Math.max(15, maxPrep + Math.max(5, restaurant.estimatedEtaMinutes - 18)),
  };

  const perPersonCost = Math.round(totals.total / Math.max(1, peopleCount));
  const savingsDelta = budget - totals.total;
  const savingsNote =
    savingsDelta >= 0
      ? `Saves ₹${savingsDelta} under your ₹${budget} budget${totals.discount > 0 ? ` (includes ₹${totals.discount} Feast Savings)` : ''}.`
      : `Exceeds target by ₹${Math.abs(savingsDelta)} — consider increasing budget or trimming a dish.`;

  return {
    id: params.id,
    title: params.title,
    strategy: params.strategy,
    rationale: params.rationale,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    restaurantCity: restaurant.city,
    cuisine: restaurant.cuisine,
    imageUrl: restaurant.imageUrl,
    restaurantRating: restaurant.rating,
    distanceKm: restaurant.distanceKm,
    etaMinutes: eta.etaMinutes,
    items: picked.map((p) => ({
      dishId: p.dish.id,
      name: p.dish.name,
      imageUrl: p.dish.imageUrl,
      quantity: p.quantity,
      unitPrice: p.dish.price,
      lineTotal: p.dish.price * p.quantity,
      vegType: p.dish.vegType,
      jainFriendly: p.dish.jainFriendly,
      spiceLevel: p.dish.spiceLevel,
      role: p.role,
    })),
    subtotal: totals.subtotal,
    discount: totals.discount,
    discountLabel: totals.discountLabel,
    taxes: totals.taxes,
    deliveryFee: totals.deliveryFee,
    total: totals.total,
    perPersonCost,
    withinBudget: totals.total <= budget,
    savingsNote,
  };
}

export async function generateAutonomousMealPlans(
  userId: number,
  input: {
    occasion: string;
    peopleCount: number;
    budget: number;
    dietOverride?: DietType;
    extraAllergens?: string[];
    maxEtaMinutes?: number;
    maxSpice?: number;
    notes?: string;
  },
) {
  const profile = await ensureUserProfile(userId);
  const city = normalizeCity(profile.city);
  const coords = CITY_COORDINATES[city] ?? CITY_COORDINATES['Bengaluru'];
  const userLat = profile.defaultLat ?? coords.lat;
  const userLng = profile.defaultLng ?? coords.lng;

  const peopleCount = Math.max(1, Math.min(25, Math.round(input.peopleCount)));
  const budget = Math.max(150, Math.min(50000, Math.round(input.budget)));
  const effectiveDiet = stricterDiet(profile.diet, input.dietOverride);
  const effectiveAllergens = normalizeAllergenList([
    ...(profile.allergens ?? []),
    ...(input.extraAllergens ?? []),
  ]);
  const maxEta = input.maxEtaMinutes ? Math.max(15, Math.min(120, input.maxEtaMinutes)) : 90;
  const maxSpice = typeof input.maxSpice === 'number' ? Math.max(0, Math.min(5, input.maxSpice)) : 5;

  // Query real open restaurants in user's city
  const openRestaurants = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.city, city));

  const openOnly = openRestaurants.filter((r) => r.isOpen);
  if (openOnly.length === 0) {
    throw new CommerceError(`No open restaurants found in ${city} right now.`, 404, 'NO_OPEN_RESTAURANTS');
  }

  const restIds = openOnly.map((r) => r.id);
  const allDishes = await db
    .select()
    .from(dishes)
    .where(inArray(dishes.restaurantId, restIds));

  const dishesByRest = new Map<string, typeof allDishes>();
  for (const d of allDishes) {
    const arr = dishesByRest.get(d.restaurantId) ?? [];
    arr.push(d);
    dishesByRest.set(d.restaurantId, arr);
  }

  const candidates: CandidateRestaurant[] = [];
  for (const r of openOnly) {
    const eta = calculateEta(18, r.lat, r.lng, userLat, userLng);
    if (eta.etaMinutes > maxEta) continue;
    const rawMenu = dishesByRest.get(r.id) ?? [];
    const safeDishes = rawMenu
      .filter((d) => {
        if (d.spiceLevel > maxSpice) return false;
        const safety = checkDishSafety(
          {
            id: d.id,
            name: d.name,
            vegType: d.vegType,
            jainFriendly: d.jainFriendly,
            allergens: d.allergens ?? [],
            allergensVerified: d.allergensVerified,
          },
          { diet: effectiveDiet, allergens: effectiveAllergens, defaultBudget: null },
        );
        return safety.allowed;
      })
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 14)
      .map((d) => ({
        id: d.id,
        name: d.name,
        imageUrl: d.imageUrl ?? resolveDishImageEntry(d.name, r.cuisine).imageUrl,
        price: d.price,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        prepMinutes: d.prepMinutes,
        rating: d.rating,
        category: deriveDishCategory(d.name, r.cuisine),
      }));

    if (safeDishes.length >= 2) {
      candidates.push({
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        imageUrl: r.imageUrl ?? resolveRestaurantImageEntry(r.id, r.cuisine).imageUrl,
        rating: r.rating,
        lat: r.lat,
        lng: r.lng,
        distanceKm: eta.distanceKm,
        estimatedEtaMinutes: eta.etaMinutes,
        safeDishes,
      });
    }
  }

  if (candidates.length === 0) {
    throw new CommerceError(
      `No open restaurants in ${city} match your strict safety rules (${effectiveDiet}${effectiveAllergens.length ? `, no ${effectiveAllergens.join('/')}` : ''}) and ETA <= ${maxEta} min.`,
      404,
      'NO_MATCHING_MENUS',
    );
  }

  const topCandidates = candidates
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 10);

  const catalogContext = topCandidates.map((r) => ({
    restaurantId: r.id,
    name: r.name,
    cuisine: r.cuisine,
    rating: r.rating,
    distanceKm: r.distanceKm,
    etaMinutes: r.estimatedEtaMinutes,
    menu: r.safeDishes.map((d) => ({
      dishId: d.id,
      name: d.name,
      price: d.price,
      category: d.category,
      spice: d.spiceLevel,
      rating: d.rating,
    })),
  }));

  const ai = getGenAiClient(PLANNER_TIMEOUT_MS);
  const schema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      plans: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            strategy: { type: 'string' },
            rationale: { type: 'string' },
            restaurantId: { type: 'string' },
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  dishId: { type: 'string' },
                  quantity: { type: 'number' },
                  role: { type: 'string' },
                },
                required: ['dishId', 'quantity', 'role'],
              },
            },
          },
          required: ['title', 'strategy', 'rationale', 'restaurantId', 'items'],
        },
      },
    },
    required: ['summary', 'plans'],
  };

  const interaction = await createGeminiInteraction(
    ai,
    {
      system_instruction:
        'You are the Twiggy Genie Autonomous Food Planner. Build 2 to 3 complete meal plans for the user strictly using the provided verified restaurantId and dishId values. Never invent IDs. Balance starters, mains, breads/sides, and desserts/drinks as appropriate for the occasion and guest count. Remember 5% Feast Savings applies at subtotal >= ₹400 (cap ₹100), plus 5% GST and delivery fee (₹25-₹65). Return valid JSON only.',
      input: `Plan a meal for:\n- Occasion: ${input.occasion}\n- People: ${peopleCount}\n- Total Budget: ₹${budget} (including GST & delivery)\n- Effective Diet: ${effectiveDiet}\n- Excluded Allergens: ${effectiveAllergens.length ? effectiveAllergens.join(', ') : 'none'}\n- Max ETA: ${maxEta} min\n- Max Spice: ${maxSpice}/5\n- Notes: ${input.notes?.trim() || 'None'}\n\nVerified safe catalog in ${city}:\n${JSON.stringify(catalogContext)}`,
      response_mime_type: 'application/json',
      response_format: schema,
      store: false,
    },
    {
      timeoutMs: PLANNER_TIMEOUT_MS,
      timeoutMessage: 'GEMINI_TIMEOUT: Planner took too long to respond. Please try again.',
    },
  );

  const restMap = new Map(topCandidates.map((r) => [r.id, r]));
  const dishMap = new Map<string, { rest: CandidateRestaurant; dish: CandidateRestaurant['safeDishes'][number] }>();
  for (const r of topCandidates) {
    for (const d of r.safeDishes) {
      dishMap.set(d.id, { rest: r, dish: d });
    }
  }

  let agentSummary = `Planned safe meal combinations across ${topCandidates.length} open kitchens in ${city}.`;
  const verifiedPlans: FoodPlannerPlan[] = [];

  try {
    const parsed = parseJsonSafe(interaction.output_text || '{}');
    if (typeof parsed['summary'] === 'string' && parsed['summary'].trim()) {
      agentSummary = parsed['summary'].trim().slice(0, 320);
    }
    const rawPlans = Array.isArray(parsed['plans']) ? parsed['plans'] : [];
    for (let idx = 0; idx < rawPlans.length && verifiedPlans.length < 3; idx++) {
      const p = rawPlans[idx] as Record<string, unknown>;
      const restId = String(p['restaurantId'] || '');
      const rest = restMap.get(restId);
      if (!rest) continue;

      const rawItems = Array.isArray(p['items']) ? p['items'] : [];
      const seenDishes = new Set<string>();
      const validItems: Array<{
        dish: CandidateRestaurant['safeDishes'][number];
        quantity: number;
        role: string;
      }> = [];

      for (const rawIt of rawItems) {
        const obj = rawIt as Record<string, unknown>;
        const dId = String(obj['dishId'] || '');
        if (seenDishes.has(dId)) continue;
        const entry = dishMap.get(dId);
        if (!entry || entry.rest.id !== rest.id) continue;
        const qty = Math.max(1, Math.min(20, Math.round(Number(obj['quantity'] ?? 1))));
        validItems.push({
          dish: entry.dish,
          quantity: qty,
          role: String(obj['role'] || 'Main').slice(0, 30),
        });
        seenDishes.add(dId);
      }

      if (validItems.length === 0) continue;

      const maxPrep = Math.max(...validItems.map((i) => i.dish.prepMinutes), 15);
      const eta = calculateEta(maxPrep, rest.lat, rest.lng, userLat, userLng);
      const subtotal = validItems.reduce((acc, i) => acc + i.dish.price * i.quantity, 0);
      const totals = calculateOrderTotals(subtotal, eta.distanceKm);
      const delta = budget - totals.total;

      verifiedPlans.push({
        id: `plan_${idx + 1}_${rest.id}`,
        title: String(p['title'] || `${rest.name} Feast`).slice(0, 70),
        strategy: String(p['strategy'] || 'Balanced Combo').slice(0, 40),
        rationale: String(p['rationale'] || `Curated from ${rest.name} for ${peopleCount} guests.`).slice(0, 260),
        restaurantId: rest.id,
        restaurantName: rest.name,
        restaurantCity: rest.city,
        cuisine: rest.cuisine,
        imageUrl: rest.imageUrl,
        restaurantRating: rest.rating,
        distanceKm: eta.distanceKm,
        etaMinutes: eta.etaMinutes,
        items: validItems.map((i) => ({
          dishId: i.dish.id,
          name: i.dish.name,
          imageUrl: i.dish.imageUrl,
          quantity: i.quantity,
          unitPrice: i.dish.price,
          lineTotal: i.dish.price * i.quantity,
          vegType: i.dish.vegType,
          jainFriendly: i.dish.jainFriendly,
          spiceLevel: i.dish.spiceLevel,
          role: i.role,
        })),
        subtotal: totals.subtotal,
        discount: totals.discount,
        discountLabel: totals.discountLabel,
        taxes: totals.taxes,
        deliveryFee: totals.deliveryFee,
        total: totals.total,
        perPersonCost: Math.round(totals.total / peopleCount),
        withinBudget: totals.total <= budget,
        savingsNote:
          delta >= 0
            ? `Saves ₹${delta} under your ₹${budget} budget${totals.discount > 0 ? ` (includes ₹${totals.discount} Feast Savings)` : ''}.`
            : `Exceeds target by ₹${Math.abs(delta)} — trim a side or bump budget slightly.`,
      });
    }
  } catch {
    // Fall through cleanly to deterministic DB-verified fallback below
  }

  // Ensure 2–3 distinct verified options even if Gemini omitted valid IDs
  const usedRestIds = new Set(verifiedPlans.map((p) => p.restaurantId));
  const fallbackSpecs: Array<{
    strategy: string;
    title: string;
    rationale: string;
    pick: () => CandidateRestaurant | undefined;
  }> = [
    {
      strategy: 'Best Value',
      title: 'Budget-Optimized Spread',
      rationale: `Maximizes dish variety and value for ${peopleCount} guests while staying under budget.`,
      pick: () =>
        [...topCandidates]
          .filter((c) => !usedRestIds.has(c.id))
          .sort(
            (a, b) =>
              Math.min(...a.safeDishes.map((d) => d.price)) -
              Math.min(...b.safeDishes.map((d) => d.price)),
          )[0] ?? topCandidates[0],
    },
    {
      strategy: 'Crowd Favorite',
      title: 'Top-Rated Feast Combo',
      rationale: `Selects highest-rated safe dishes from ${city}'s best-reviewed open kitchen.`,
      pick: () =>
        [...topCandidates]
          .filter((c) => !usedRestIds.has(c.id))
          .sort((a, b) => b.rating - a.rating)[0] ?? topCandidates[0],
    },
    {
      strategy: 'Fastest Delivery',
      title: 'Quick Arrival Menu',
      rationale: `Prioritizes the shortest verified delivery ETA for ${input.occasion}.`,
      pick: () =>
        [...topCandidates]
          .filter((c) => !usedRestIds.has(c.id))
          .sort((a, b) => a.estimatedEtaMinutes - b.estimatedEtaMinutes)[0] ?? topCandidates[0],
    },
  ];

  for (const spec of fallbackSpecs) {
    if (verifiedPlans.length >= 3) break;
    const chosen = spec.pick();
    if (!chosen) continue;
    if (usedRestIds.has(chosen.id) && topCandidates.length > verifiedPlans.length) continue;
    verifiedPlans.push(
      buildDeterministicPlan({
        id: `plan_opt_${verifiedPlans.length + 1}_${chosen.id}`,
        title: `${chosen.name} — ${spec.title}`,
        strategy: spec.strategy,
        rationale: spec.rationale,
        restaurant: chosen,
        peopleCount,
        budget,
      }),
    );
    usedRestIds.add(chosen.id);
  }

  return {
    city,
    effectiveDiet,
    effectiveAllergens,
    peopleCount,
    budget,
    summary: agentSummary,
    evaluatedRestaurants: topCandidates.length,
    plans: verifiedPlans,
  };
}

export async function applyMealPlanToCart(
  userId: number,
  params: {
    restaurantId: string;
    items: Array<{ dishId: string; quantity: number }>;
  },
) {
  if (!params.items.length) {
    throw new CommerceError('Meal plan contains no dishes.', 400, 'EMPTY_PLAN');
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, params.restaurantId))
    .limit(1);
  if (!restaurant || !restaurant.isOpen) {
    throw new CommerceError('Selected restaurant is currently closed.', 409, 'RESTAURANT_CLOSED');
  }

  const profile = await ensureUserProfile(userId);
  const dishIds = params.items.map((i) => i.dishId);
  const dbDishes = await db.select().from(dishes).where(inArray(dishes.id, dishIds));
  const dishMap = new Map(dbDishes.map((d) => [d.id, d]));

  for (const item of params.items) {
    const dish = dishMap.get(item.dishId);
    if (!dish || dish.restaurantId !== restaurant.id) {
      throw new CommerceError('Meal plan contains an invalid or mismatched dish.', 400, 'INVALID_PLAN_DISH');
    }
    const safety = checkDishSafety(
      {
        id: dish.id,
        name: dish.name,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens ?? [],
        allergensVerified: dish.allergensVerified,
      },
      {
        diet: profile.diet,
        allergens: profile.allergens ?? [],
        defaultBudget: null,
      },
    );
    if (!safety.allowed) {
      throw new CommerceError(safety.reason ?? 'Dish blocked by safety profile.', 422, safety.code ?? 'SAFETY_VIOLATION');
    }
  }

  // Load dishes into the restaurant-specific cart (keepOtherRestaurantCarts: true).
  // Never places an order automatically — user must review bag & confirm checkout.
  for (const item of params.items) {
    await addToCart(userId, {
      dishId: item.dishId,
      quantity: Math.max(1, Math.min(25, Math.round(item.quantity))),
      keepOtherRestaurantCarts: true,
    });
  }

  return viewCart(userId);
}
