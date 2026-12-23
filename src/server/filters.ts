import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { dishes, restaurants, type VegType } from '../db/schema.ts';
import { CITY_COORDINATES, ensureUserProfile, normalizeCity } from '../db/users.ts';
import { CommerceError } from './commerce.ts';
import { calculateEta } from './eta.ts';
import { createGeminiInteraction, getGenAiClient } from './gemini.ts';
import { checkDishSafety, normalizeAllergenList } from './guardrails.ts';
import { resolveDishImageEntry, resolveRestaurantImageEntry } from '../lib/imageRegistry.ts';
import {
  ALLERGEN_OPTIONS,
  FOOD_CATEGORIES,
  type SmartDietFilter,
  type SmartFilterDishResult,
  type SmartFilterParams,
  type SmartFilterRestaurantResult,
  type SmartSortBy,
} from '../types.ts';

const FILTER_AI_TIMEOUT_MS = 25000;

const NON_VEGAN_KEYWORDS =
  /\b(paneer|ghee|butter|cheese|cream|curd|yogurt|malai|lassi|milk|kheer|gulab|rasmalai|ice\s*cream|kulfi|rabri|makhani|makhan|khoya|mawa|shrikhand|raita|buttermilk|chaas)\b/i;

export function deriveDishCategory(dishName: string, cuisine: string): string {
  const n = dishName.toLowerCase();
  const c = cuisine.toLowerCase();
  if (/\b(biryani|pulao|rice|khichdi|fried rice|jeera rice|risotto|curd rice|lemon rice)\b/.test(n)) {
    return 'Biryani & Rice';
  }
  if (/\b(lassi|juice|shake|coffee|tea|chai|soda|mojito|lemonade|drink|cooler|smoothie|buttermilk)\b/.test(n)) {
    return 'Beverages';
  }
  if (/\b(cake|brownie|ice cream|kulfi|gulab|jamun|rasmalai|kheer|halwa|payasam|tart|pastry|waffle|mousse|dessert|pudding|falooda|jalebi|ladoo|barfi|tiramisu|cheesecake)\b/.test(n) || c.includes('dessert')) {
    return 'Desserts';
  }
  if (/\b(naan|roti|paratha|kulcha|bhatura|poori|puri|chapati|appam|bhakri|bread|toast|garlic bread)\b/.test(n)) {
    return 'Breads';
  }
  if (/\b(noodle|chowmein|hakka|ramen|lo mein|pad thai|wok|manchurian|dimsum|momos|fried rice)\b/.test(n)) {
    return 'Noodles & Wok';
  }
  if (/\b(chaat|pani puri|bhel|sev puri|samosa|kachori|vada pav|pav bhaji|pakora|dabeli|aloo tikki|snack|roll|frankie|dosa|idli|vada|uttapam|poha|upma)\b/.test(n) && (c.includes('street') || /\b(chaat|puri|samosa|kachori|vada pav|pakora|tikki|bhel|dabeli|snack)\b/.test(n))) {
    return 'Chaat & Snacks';
  }
  if (/\b(salad|bowl|quinoa|sprout|smoothie bowl|grilled|oats|avocado|protein|detox|millet|poke)\b/.test(n) || c.includes('healthy')) {
    return 'Healthy Bowls';
  }
  if (/\b(tikka|kebab|kabab|pakora|manchurian|spring roll|65|wings|fries|starter|bite|popcorn|crispy|cutlet|bhajiya|tandoori|skewers|bruschetta|chilli paneer|chilli chicken|gobi 65|paneer 65|soup)\b/.test(n)) {
    return 'Starters';
  }
  return 'Curries & Mains';
}

export function isDishVegan(dish: {
  name: string;
  vegType: VegType;
  allergens: string[];
  allergensVerified: boolean;
}): boolean {
  if (dish.vegType !== 'veg') return false;
  if (!dish.allergensVerified) return false;
  const normalized = normalizeAllergenList(dish.allergens ?? []);
  if (normalized.includes('dairy') || normalized.includes('egg')) return false;
  if (NON_VEGAN_KEYWORDS.test(dish.name)) return false;
  return true;
}

export function deriveDiscountInfo(price: number, priceBand: number): {
  hasDiscount: boolean;
  discountLabel: string | null;
} {
  if (price >= 400) {
    return { hasDiscount: true, discountLabel: '5% Feast Savings' };
  }
  if (priceBand <= 2) {
    return { hasDiscount: true, discountLabel: 'Value Kitchen' };
  }
  return { hasDiscount: false, discountLabel: null };
}

function matchesDietFilter(
  dish: { vegType: VegType; jainFriendly: boolean; isVegan: boolean },
  diets: SmartDietFilter[],
): boolean {
  if (diets.length === 0) return true;
  return diets.some((d) => {
    if (d === 'veg') return dish.vegType === 'veg';
    if (d === 'nonveg') return dish.vegType === 'nonveg';
    if (d === 'eggetarian') return dish.vegType === 'egg' || dish.vegType === 'veg';
    if (d === 'jain') return dish.vegType === 'veg' && dish.jainFriendly;
    if (d === 'vegan') return dish.isVegan;
    return true;
  });
}

export async function searchCatalogWithFilters(
  userId: number,
  rawParams: Partial<SmartFilterParams>,
) {
  const profile = await ensureUserProfile(userId);
  const targetCity = rawParams.city && rawParams.city !== 'All' ? normalizeCity(rawParams.city) : undefined;
  const refCity = targetCity ?? normalizeCity(profile.city);
  const coords = CITY_COORDINATES[refCity] ?? CITY_COORDINATES['Bengaluru'];
  const userLat = profile.defaultLat ?? coords.lat;
  const userLng = profile.defaultLng ?? coords.lng;

  const q = (rawParams.q ?? '').trim().toLowerCase();
  const cuisines = (rawParams.cuisines ?? []).map((c) => c.trim().toLowerCase()).filter((c) => c && c !== 'all');
  const diets = (rawParams.diets ?? []).filter((d): d is SmartDietFilter =>
    ['veg', 'nonveg', 'vegan', 'jain', 'eggetarian'].includes(d),
  );
  const minSpice = typeof rawParams.minSpice === 'number' ? Math.max(0, rawParams.minSpice) : 0;
  const maxSpice = typeof rawParams.maxSpice === 'number' ? Math.min(5, rawParams.maxSpice) : 5;
  const minPrice = typeof rawParams.minPrice === 'number' && Number.isFinite(rawParams.minPrice) ? Math.max(0, rawParams.minPrice) : null;
  const maxPrice = typeof rawParams.maxPrice === 'number' && Number.isFinite(rawParams.maxPrice) ? Math.max(0, rawParams.maxPrice) : null;
  const minRating = typeof rawParams.minRating === 'number' ? Math.max(0, rawParams.minRating) : 0;
  const maxDistanceKm = typeof rawParams.maxDistanceKm === 'number' && Number.isFinite(rawParams.maxDistanceKm) ? Math.max(0.5, rawParams.maxDistanceKm) : null;
  const maxEtaMinutes = typeof rawParams.maxEtaMinutes === 'number' ? Math.max(10, rawParams.maxEtaMinutes) : 120;
  const excludeAllergens = normalizeAllergenList(rawParams.excludeAllergens ?? []);
  const categories = (rawParams.categories ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean);
  const onlyOpen = Boolean(rawParams.onlyOpen);
  const onlyDiscounted = Boolean(rawParams.onlyDiscounted);
  const onlyBestsellers = Boolean(rawParams.onlyBestsellers);
  const onlyPopular = Boolean(rawParams.onlyPopular);
  const sortBy: SmartSortBy = rawParams.sortBy ?? 'popularity';

  const rows = await db
    .select({
      dishId: dishes.id,
      dishName: dishes.name,
      dishImageId: dishes.imageId,
      dishImageUrl: dishes.imageUrl,
      vegType: dishes.vegType,
      jainFriendly: dishes.jainFriendly,
      spiceLevel: dishes.spiceLevel,
      allergens: dishes.allergens,
      allergensVerified: dishes.allergensVerified,
      price: dishes.price,
      prepMinutes: dishes.prepMinutes,
      dishRating: dishes.rating,
      restaurantId: restaurants.id,
      restaurantName: restaurants.name,
      restaurantCity: restaurants.city,
      cuisine: restaurants.cuisine,
      description: restaurants.description,
      restImageId: restaurants.imageId,
      restImageUrl: restaurants.imageUrl,
      restaurantRating: restaurants.rating,
      openHours: restaurants.openHours,
      isOpen: restaurants.isOpen,
      priceBand: restaurants.priceBand,
      lat: restaurants.lat,
      lng: restaurants.lng,
    })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id));

  const cuisineSet = new Set<string>();
  const categorySet = new Set<string>();
  const matchedDishes: SmartFilterDishResult[] = [];
  const restAgg = new Map<
    string,
    {
      restaurant: SmartFilterRestaurantResult;
      count: number;
      minPrice: number;
      maxPrice: number;
      hasDiscount: boolean;
      discountLabel: string | null;
      isPopular: boolean;
    }
  >();

  for (const row of rows) {
    cuisineSet.add(row.cuisine);
    const category = deriveDishCategory(row.dishName, row.cuisine);
    categorySet.add(category);

    if (targetCity && normalizeCity(row.restaurantCity) !== targetCity) continue;
    if (onlyOpen && !row.isOpen) continue;
    if (cuisines.length > 0 && !cuisines.some((c) => row.cuisine.toLowerCase().includes(c))) continue;
    if (categories.length > 0 && !categories.includes(category.toLowerCase())) continue;

    if (q) {
      const hay = `${row.dishName} ${row.restaurantName} ${row.cuisine} ${category} ${row.restaurantCity}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    if (row.spiceLevel < minSpice || row.spiceLevel > maxSpice) continue;
    if (minPrice !== null && row.price < minPrice) continue;
    if (maxPrice !== null && row.price > maxPrice) continue;
    if (row.dishRating < minRating && row.restaurantRating < minRating) continue;

    const eta = calculateEta(row.prepMinutes, row.lat, row.lng, userLat, userLng);
    if (maxDistanceKm !== null && eta.distanceKm > maxDistanceKm) continue;
    if (eta.etaMinutes > maxEtaMinutes) continue;

    const normalizedDishAllergens = normalizeAllergenList(row.allergens ?? []);
    if (excludeAllergens.length > 0) {
      if (!row.allergensVerified) continue;
      if (excludeAllergens.some((a) => normalizedDishAllergens.includes(a))) continue;
      if (excludeAllergens.includes('egg') && row.vegType === 'egg') continue;
    }

    const vegan = isDishVegan({
      name: row.dishName,
      vegType: row.vegType as VegType,
      allergens: normalizedDishAllergens,
      allergensVerified: row.allergensVerified,
    });
    if (!matchesDietFilter({ vegType: row.vegType as VegType, jainFriendly: row.jainFriendly, isVegan: vegan }, diets)) {
      continue;
    }

    const discount = deriveDiscountInfo(row.price, row.priceBand);
    const isBestseller = row.dishRating >= 4.5;
    const isPopular = row.restaurantRating >= 4.4 && row.dishRating >= 4.3;

    if (onlyDiscounted && !discount.hasDiscount) continue;
    if (onlyBestsellers && !isBestseller) continue;
    if (onlyPopular && !isPopular) continue;

    const safety = checkDishSafety(
      {
        id: row.dishId,
        name: row.dishName,
        vegType: row.vegType as VegType,
        jainFriendly: row.jainFriendly,
        allergens: normalizedDishAllergens,
        allergensVerified: row.allergensVerified,
      },
      {
        diet: profile.diet,
        allergens: profile.allergens ?? [],
        defaultBudget: profile.defaultBudget,
      },
    );

    const dishImg = resolveDishImageEntry(row.dishName, row.cuisine);
    const dishResult: SmartFilterDishResult = {
      id: row.dishId,
      name: row.dishName,
      imageId: row.dishImageId ?? dishImg.imageId,
      imageUrl: row.dishImageUrl ?? dishImg.imageUrl,
      restaurantId: row.restaurantId,
      restaurantName: row.restaurantName,
      restaurantCity: row.restaurantCity,
      cuisine: row.cuisine,
      restaurantRating: row.restaurantRating,
      restaurantPriceBand: row.priceBand,
      isOpen: row.isOpen,
      price: row.price,
      rating: row.dishRating,
      vegType: row.vegType as VegType,
      jainFriendly: row.jainFriendly,
      isVegan: vegan,
      spiceLevel: row.spiceLevel,
      allergens: normalizedDishAllergens,
      allergensVerified: row.allergensVerified,
      prepMinutes: row.prepMinutes,
      distanceKm: eta.distanceKm,
      etaMinutes: eta.etaMinutes,
      category,
      isBestseller,
      isPopular,
      hasDiscount: discount.hasDiscount,
      discountLabel: discount.discountLabel,
      safeForUser: safety.allowed,
      blockedReason: safety.allowed ? null : safety.reason ?? 'Blocked by dietary guardrails',
    };
    matchedDishes.push(dishResult);

    const restEta = calculateEta(18, row.lat, row.lng, userLat, userLng);
    const existing = restAgg.get(row.restaurantId);
    if (!existing) {
      const restImg = resolveRestaurantImageEntry(row.restaurantId, row.cuisine);
      restAgg.set(row.restaurantId, {
        restaurant: {
          id: row.restaurantId,
          name: row.restaurantName,
          city: row.restaurantCity,
          cuisine: row.cuisine,
          imageId: row.restImageId ?? restImg.imageId,
          imageUrl: row.restImageUrl ?? restImg.imageUrl,
          rating: row.restaurantRating,
          openHours: row.openHours,
          isOpen: row.isOpen,
          priceBand: row.priceBand,
          lat: row.lat,
          lng: row.lng,
          distanceKm: restEta.distanceKm,
          estimatedEtaMinutes: restEta.etaMinutes,
          matchingDishCount: 1,
          minDishPrice: row.price,
          maxDishPrice: row.price,
          hasDiscount: discount.hasDiscount,
          discountLabel: discount.discountLabel,
          isPopular: row.restaurantRating >= 4.4,
        },
        count: 1,
        minPrice: row.price,
        maxPrice: row.price,
        hasDiscount: discount.hasDiscount,
        discountLabel: discount.discountLabel,
        isPopular: row.restaurantRating >= 4.4,
      });
    } else {
      existing.count += 1;
      existing.minPrice = Math.min(existing.minPrice, row.price);
      existing.maxPrice = Math.max(existing.maxPrice, row.price);
      if (!existing.hasDiscount && discount.hasDiscount) {
        existing.hasDiscount = true;
        existing.discountLabel = discount.discountLabel;
      }
      existing.restaurant.matchingDishCount = existing.count;
      existing.restaurant.minDishPrice = existing.minPrice;
      existing.restaurant.maxDishPrice = existing.maxPrice;
      existing.restaurant.hasDiscount = existing.hasDiscount;
      existing.restaurant.discountLabel = existing.discountLabel;
    }
  }

  // Sort dishes
  matchedDishes.sort((a, b) => {
    switch (sortBy) {
      case 'rating_desc':
        return b.rating - a.rating || b.restaurantRating - a.restaurantRating;
      case 'price_asc':
        return a.price - b.price || b.rating - a.rating;
      case 'price_desc':
        return b.price - a.price || b.rating - a.rating;
      case 'eta_asc':
        return a.etaMinutes - b.etaMinutes || b.rating - a.rating;
      case 'distance_asc':
        return a.distanceKm - b.distanceKm || b.rating - a.rating;
      case 'popularity':
      default: {
        const popA = (a.isPopular ? 2 : 0) + (a.isBestseller ? 1 : 0) + (a.isOpen ? 1 : 0);
        const popB = (b.isPopular ? 2 : 0) + (b.isBestseller ? 1 : 0) + (b.isOpen ? 1 : 0);
        return popB - popA || b.restaurantRating * b.rating - a.restaurantRating * a.rating;
      }
    }
  });

  // Sort restaurants
  const matchedRestaurants = Array.from(restAgg.values())
    .map((v) => v.restaurant)
    .sort((a, b) => {
      switch (sortBy) {
        case 'rating_desc':
          return b.rating - a.rating;
        case 'price_asc':
          return a.minDishPrice - b.minDishPrice;
        case 'price_desc':
          return b.maxDishPrice - a.maxDishPrice;
        case 'eta_asc':
          return (a.estimatedEtaMinutes ?? 999) - (b.estimatedEtaMinutes ?? 999);
        case 'distance_asc':
          return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
        case 'popularity':
        default:
          return (
            Number(b.isOpen) - Number(a.isOpen) ||
            b.rating - a.rating ||
            b.matchingDishCount - a.matchingDishCount
          );
      }
    });

  return {
    totalDishes: matchedDishes.length,
    totalRestaurants: matchedRestaurants.length,
    dishes: matchedDishes.slice(0, 120),
    restaurants: matchedRestaurants.slice(0, 80),
    availableCuisines: Array.from(cuisineSet).sort(),
    availableCategories: FOOD_CATEGORIES.filter((c) => categorySet.has(c)),
  };
}

export async function parseNaturalLanguageFilters(userId: number, query: string) {
  const trimmed = query.trim();
  if (!trimmed) {
    throw new CommerceError('Enter a filter request to parse.', 400, 'EMPTY_QUERY');
  }
  const profile = await ensureUserProfile(userId);
  const ai = getGenAiClient(FILTER_AI_TIMEOUT_MS);

  const schema = {
    type: 'object',
    properties: {
      q: { type: 'string' },
      cuisines: { type: 'array', items: { type: 'string' } },
      diets: {
        type: 'array',
        items: { type: 'string', enum: ['veg', 'nonveg', 'vegan', 'jain', 'eggetarian'] },
      },
      minSpice: { type: 'number' },
      maxSpice: { type: 'number' },
      minPrice: { type: 'number' },
      maxPrice: { type: 'number' },
      minRating: { type: 'number' },
      maxDistanceKm: { type: 'number' },
      maxEtaMinutes: { type: 'number' },
      excludeAllergens: { type: 'array', items: { type: 'string' } },
      categories: { type: 'array', items: { type: 'string' } },
      onlyOpen: { type: 'boolean' },
      onlyDiscounted: { type: 'boolean' },
      onlyBestsellers: { type: 'boolean' },
      onlyPopular: { type: 'boolean' },
      sortBy: {
        type: 'string',
        enum: ['popularity', 'rating_desc', 'price_asc', 'price_desc', 'eta_asc', 'distance_asc'],
      },
      explanation: { type: 'string' },
    },
    required: ['explanation'],
  };

  const interaction = await createGeminiInteraction(
    ai,
    {
      system_instruction: `You convert natural-language food search queries into structured Twiggy Genie catalog filters.
Available cuisines: South Indian, Biryani, North Indian, Chinese, Street Food, Healthy, Desserts, Seafood.
Available categories: ${FOOD_CATEGORIES.join(', ')}.
Available allergen tokens: ${ALLERGEN_OPTIONS.join(', ')}.
User city: ${profile.city}. Only include filter fields explicitly implied by the user's text. Provide a short 1-sentence friendly explanation of the applied filters.`,
      input: trimmed,
      response_mime_type: 'application/json',
      response_format: schema,
      store: false,
    },
    {
      timeoutMs: FILTER_AI_TIMEOUT_MS,
      timeoutMessage: 'GEMINI_TIMEOUT: Filter parser timed out.',
    },
  );

  const cleaned = (interaction.output_text || '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    throw new CommerceError('Could not interpret that filter request. Try phrasing it simply.', 502, 'AI_PARSE_ERROR');
  }

  const filters: Partial<SmartFilterParams> = {};
  if (typeof parsed['q'] === 'string' && parsed['q'].trim()) filters.q = parsed['q'].trim().slice(0, 80);
  if (Array.isArray(parsed['cuisines'])) {
    const valid = parsed['cuisines'].map((c) => String(c).trim()).filter(Boolean);
    if (valid.length) filters.cuisines = valid;
  }
  if (Array.isArray(parsed['diets'])) {
    const valid = parsed['diets']
      .map((d) => String(d).toLowerCase())
      .filter((d): d is SmartDietFilter => ['veg', 'nonveg', 'vegan', 'jain', 'eggetarian'].includes(d));
    if (valid.length) filters.diets = valid;
  }
  if (typeof parsed['minSpice'] === 'number' && Number.isFinite(parsed['minSpice'])) {
    filters.minSpice = Math.max(0, Math.min(5, Math.round(parsed['minSpice'])));
  }
  if (typeof parsed['maxSpice'] === 'number' && Number.isFinite(parsed['maxSpice'])) {
    filters.maxSpice = Math.max(0, Math.min(5, Math.round(parsed['maxSpice'])));
  }
  if (typeof parsed['minPrice'] === 'number' && Number.isFinite(parsed['minPrice']) && parsed['minPrice'] >= 0) {
    filters.minPrice = Math.round(parsed['minPrice']);
  }
  if (typeof parsed['maxPrice'] === 'number' && Number.isFinite(parsed['maxPrice']) && parsed['maxPrice'] > 0) {
    filters.maxPrice = Math.round(parsed['maxPrice']);
  }
  if (typeof parsed['minRating'] === 'number' && Number.isFinite(parsed['minRating'])) {
    filters.minRating = Math.max(0, Math.min(5, Number(parsed['minRating'].toFixed(1))));
  }
  if (typeof parsed['maxDistanceKm'] === 'number' && Number.isFinite(parsed['maxDistanceKm']) && parsed['maxDistanceKm'] > 0) {
    filters.maxDistanceKm = Math.round(parsed['maxDistanceKm'] * 10) / 10;
  }
  if (typeof parsed['maxEtaMinutes'] === 'number' && Number.isFinite(parsed['maxEtaMinutes']) && parsed['maxEtaMinutes'] > 0) {
    filters.maxEtaMinutes = Math.max(15, Math.min(120, Math.round(parsed['maxEtaMinutes'])));
  }
  if (Array.isArray(parsed['excludeAllergens'])) {
    const valid = normalizeAllergenList(parsed['excludeAllergens'].map(String)).filter((a) =>
      ALLERGEN_OPTIONS.includes(a),
    );
    if (valid.length) filters.excludeAllergens = valid;
  }
  if (Array.isArray(parsed['categories'])) {
    const valid = parsed['categories']
      .map((c) => String(c))
      .filter((c) => FOOD_CATEGORIES.some((fc) => fc.toLowerCase() === c.toLowerCase()));
    if (valid.length) {
      filters.categories = valid.map(
        (c) => FOOD_CATEGORIES.find((fc) => fc.toLowerCase() === c.toLowerCase())!,
      );
    }
  }
  if (typeof parsed['onlyOpen'] === 'boolean') filters.onlyOpen = parsed['onlyOpen'];
  if (typeof parsed['onlyDiscounted'] === 'boolean') filters.onlyDiscounted = parsed['onlyDiscounted'];
  if (typeof parsed['onlyBestsellers'] === 'boolean') filters.onlyBestsellers = parsed['onlyBestsellers'];
  if (typeof parsed['onlyPopular'] === 'boolean') filters.onlyPopular = parsed['onlyPopular'];
  if (
    typeof parsed['sortBy'] === 'string' &&
    ['popularity', 'rating_desc', 'price_asc', 'price_desc', 'eta_asc', 'distance_asc'].includes(parsed['sortBy'])
  ) {
    filters.sortBy = parsed['sortBy'] as SmartSortBy;
  }

  return {
    filters,
    explanation:
      typeof parsed['explanation'] === 'string' && parsed['explanation'].trim()
        ? parsed['explanation'].trim()
        : 'Applied matching smart filters to the live catalog.',
  };
}
