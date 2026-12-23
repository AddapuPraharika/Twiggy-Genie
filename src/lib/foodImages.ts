/**
 * Twiggy Genie — Unified Culinary Photography Resolver
 * Delegates all dish, restaurant, category carousel, and fallback lookups to the
 * Centralized Culinary Image Registry (`src/lib/imageRegistry.ts`).
 */

import {
  DISH_IMAGE_REGISTRY,
  RESTAURANT_CUISINE_POOLS,
  CATEGORY_FALLBACK_REGISTRY,
  getCategoryFallbackImageUrl,
  normalizeCuisineKey,
  resolveDishImageEntry,
  resolveRestaurantImageEntry,
} from './imageRegistry.ts';

export const DISH_SPECIFIC_IMAGES: Record<string, string> = Object.fromEntries(
  Object.entries(DISH_IMAGE_REGISTRY).map(([name, asset]) => [name, asset.imageUrl]),
);

export const CUISINE_RESTAURANT_IMAGE_POOLS: Record<string, string[]> = Object.fromEntries(
  Object.entries(RESTAURANT_CUISINE_POOLS).map(([cuisine, entries]) => [
    cuisine,
    entries.map((e) => e.imageUrl),
  ]),
);

export const CUISINE_RESTAURANT_IMAGES: Record<string, string> = Object.fromEntries(
  Object.entries(CATEGORY_FALLBACK_REGISTRY).map(([cuisine, entry]) => [cuisine, entry.imageUrl]),
);

export const FOOD_CATEGORY_CAROUSEL: Array<{
  name: string;
  count: string;
  image: string;
  filterKey: string;
}> = [
  {
    name: 'Biryani & Rice',
    count: '380+ dishes',
    image: DISH_IMAGE_REGISTRY['Paneer Biryani'].imageUrl,
    filterKey: 'Biryani',
  },
  {
    name: 'South Indian & Dosa',
    count: '480+ dishes',
    image: DISH_IMAGE_REGISTRY['Masala Dosa'].imageUrl,
    filterKey: 'South Indian',
  },
  {
    name: 'North Indian Curries',
    count: '420+ dishes',
    image: DISH_IMAGE_REGISTRY['Paneer Butter Masala'].imageUrl,
    filterKey: 'North Indian',
  },
  {
    name: 'Seafood & Coastal',
    count: '340+ dishes',
    image: DISH_IMAGE_REGISTRY['Fish Fry'].imageUrl,
    filterKey: 'Seafood',
  },
  {
    name: 'Chinese & Wok',
    count: '360+ dishes',
    image: DISH_IMAGE_REGISTRY['Veg Hakka Noodles'].imageUrl,
    filterKey: 'Chinese',
  },
  {
    name: 'Chaat & Street Food',
    count: '340+ dishes',
    image: DISH_IMAGE_REGISTRY['Pani Puri'].imageUrl,
    filterKey: 'Street Food',
  },
  {
    name: 'Healthy Bowls & Salads',
    count: '360+ dishes',
    image: DISH_IMAGE_REGISTRY['Paneer Tikka Salad'].imageUrl,
    filterKey: 'Healthy',
  },
  {
    name: 'Desserts & Sweets',
    count: '320+ dishes',
    image: DISH_IMAGE_REGISTRY['Gulab Jamun'].imageUrl,
    filterKey: 'Desserts',
  },
];

/**
 * Returns a verified, unique realistic food photograph for a dish.
 * Prefers backend DB `explicitImageUrl` when valid, then falls back cleanly to registry.
 */
export function getDishImageUrl(
  dishName: string,
  _vegType?: string,
  cuisine?: string,
  explicitImageUrl?: string | null,
): string {
  if (explicitImageUrl && explicitImageUrl.trim().length > 0) {
    return explicitImageUrl;
  }
  return resolveDishImageEntry(dishName, cuisine).imageUrl;
}

/**
 * Returns a cuisine-accurate, distinct restaurant photograph using restaurantId and cuisine.
 * Accepts flexible parameter order (`(id, cuisine)` or `(cuisine, id)`) while strongly preferring
 * explicit `(restaurantId, cuisine, explicitImageUrl)`.
 */
export function getRestaurantImageUrl(
  param1?: string | null,
  param2?: string | null,
  explicitImageUrl?: string | null,
): string {
  if (explicitImageUrl && explicitImageUrl.trim().length > 0) {
    return explicitImageUrl;
  }

  let restaurantId = '';
  let cuisine = '';
  const knownCuisines = new Set(Object.keys(RESTAURANT_CUISINE_POOLS).map((c) => c.toLowerCase()));

  for (const param of [param1, param2]) {
    if (!param) continue;
    const trimmed = param.trim();
    if (/^R\d+$/i.test(trimmed)) {
      restaurantId = trimmed;
    } else if (knownCuisines.has(trimmed.toLowerCase())) {
      cuisine = normalizeCuisineKey(trimmed);
    } else if (!restaurantId && trimmed.length <= 8) {
      restaurantId = trimmed;
    } else if (!cuisine) {
      cuisine = normalizeCuisineKey(trimmed);
    }
  }

  return resolveRestaurantImageEntry(restaurantId, cuisine || 'North Indian').imageUrl;
}

export { getCategoryFallbackImageUrl, resolveDishImageEntry, resolveRestaurantImageEntry };
