import {
  normalizeCuisineKey,
  resolveDishImageEntry,
  resolveRestaurantImageEntry,
} from '../lib/imageRegistry.ts';

const CUISINE_COMPATIBLE_KEYWORDS: Record<string, RegExp> = {
  'South Indian': /\b(dosa|tiffin|dakshin|madras|udupi|carnatic|chettinad|idli)\b/i,
  'North Indian': /\b(masala|tadka|desi|tandoor|awadhi|punjabi|darbar|royal)\b/i,
  Biryani: /\b(biryani|dum|nizam|deccan|handi|hyderabadi|shahi)\b/i,
  Chinese: /\b(dragon|wok|sichuan|mandarin|shanghai|hakka)\b/i,
  'Street Food': /\b(chaat|gully|chowpatty|juhu|bombay|puri|pav)\b/i,
  Healthy: /\b(green|pure|millet|vital|fresh|nutri|salad|harvest|bowl)\b/i,
  Desserts: /\b(sweet|mithai|kesar|halwai|kulfi|dessert|gulab)\b/i,
  Seafood: /\b(coastal|konkan|marina|coromandel|goan|arabian|malabar|seafood|shore|catch)\b/i,
};

const CUISINE_NAME_TEMPLATES: Record<string, string[]> = {
  'South Indian': [
    'Dakshin Tiffin Hub',
    'Madras Dosa Express',
    'Udupi Filter Cafe',
    'Carnatic Kitchen',
    'Chettinad Spice Co',
  ],
  'North Indian': [
    'Royal Tandoor Express',
    'Awadhi Masala Kitchen',
    'Punjabi Haveli Darbar',
    'Tadka Spice House',
    'Kesar Tandoor Co',
  ],
  Biryani: [
    'Nizam Dum Biryani',
    'Deccan Handi Kitchen',
    'Hyderabadi Royal Dum',
    'Shahi Biryani House',
    'Charminar Biryani Co',
  ],
  Chinese: [
    'Dragon Wok Express',
    'Sichuan Spice Bowl',
    'Mandarin Kitchen',
    'Shanghai Wok Point',
    'Hakka Street Hub',
  ],
  'Street Food': [
    'Bombay Chaat Junction',
    'Chowpatty Express',
    'Juhu Chaat Darbar',
    'Pani Puri Corner',
    'Gully Snack Cafe',
  ],
  Healthy: [
    'Green Bowl Kitchen',
    'Pure Greens Corner',
    'Millet Harvest Co',
    'Vital Salad Express',
    'Nutri Kitchen Hub',
  ],
  Desserts: [
    'Kesar Mithai Junction',
    'Halwai Sweet Express',
    'Shahi Mithai Point',
    'Gulab Dessert Kitchen',
    'Royal Kulfi House',
  ],
  Seafood: [
    'Marina Coastal Express',
    'Konkan Catch Kitchen',
    'Coromandel Seafood House',
    'Malabar Shore Point',
    'Goan Tide Cafe',
  ],
};

export function normalizeRestaurantNameForCuisine(
  id: string,
  currentName: string,
  cuisine: string,
): string {
  const canonicalCuisine = normalizeCuisineKey(cuisine);
  const matcher = CUISINE_COMPATIBLE_KEYWORDS[canonicalCuisine];
  if (matcher && matcher.test(currentName)) {
    return currentName.trim();
  }

  const numMatch = id.match(/(\d+)$/) ?? currentName.match(/(\d+)$/);
  const numSuffix = numMatch ? ` ${Number.parseInt(numMatch[1], 10)}` : '';
  const templates = CUISINE_NAME_TEMPLATES[canonicalCuisine] ?? CUISINE_NAME_TEMPLATES['North Indian'];
  const idx = numMatch ? Number.parseInt(numMatch[1], 10) : id.length;
  const base = templates[Math.abs(idx) % templates.length];
  return `${base}${numSuffix}`;
}

export function buildRestaurantImageAssignment<
  T extends { id: string; city: string; cuisine: string },
>(rows: T[]): Map<string, { imageId: string; imageUrl: string }> {
  const counters = new Map<string, number>();
  const result = new Map<string, { imageId: string; imageUrl: string }>();

  const sorted = [...rows].sort((a, b) => a.id.localeCompare(b.id));
  for (const row of sorted) {
    const key = `${row.city}::${normalizeCuisineKey(row.cuisine)}`;
    const slot = counters.get(key) ?? 0;
    counters.set(key, slot + 1);
    const asset = resolveRestaurantImageEntry(row.id, row.cuisine, slot);
    result.set(row.id, { imageId: asset.imageId, imageUrl: asset.imageUrl });
  }
  return result;
}

export function resolveDishImageForDb(dishName: string, cuisine?: string) {
  return resolveDishImageEntry(dishName, cuisine);
}
