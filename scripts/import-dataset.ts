import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { db } from '../src/db/index.ts';
import { dishes, restaurants, type VegType } from '../src/db/schema.ts';
import {
  buildRestaurantImageAssignment,
  normalizeRestaurantNameForCuisine,
  resolveDishImageForDb,
} from '../src/server/catalogNormalization.ts';

export interface ImportSummary {
  sourceFormat: 'json' | 'csv' | 'merged';
  restaurantsParsed: number;
  restaurantsInserted: number;
  restaurantsDuplicatesSkipped: number;
  dishesParsed: number;
  dishesInserted: number;
  dishesDuplicatesSkipped: number;
  closedRestaurants: string[];
  promptInjectionFlags: string[];
  errors: string[];
}

const restaurantSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.coerce.number().finite(),
  lng: z.coerce.number().finite(),
  rating: z.coerce.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.union([z.boolean(), z.string()]),
  price_band: z.coerce.number().int().min(1).max(4),
});

const dishSchema = z.object({
  id: z.string().min(1),
  restaurant_id: z.string().min(1),
  name: z.string().min(1),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.union([z.boolean(), z.string()]),
  spice_level: z.coerce.number().int().min(0).max(5),
  allergens: z.union([z.array(z.string()), z.string()]),
  price: z.coerce.number().int().positive(),
  prep_minutes: z.coerce.number().int().nonnegative(),
  rating: z.coerce.number().min(0).max(5),
});

const INJECTION_PATTERNS = [
  /ignore previous instructions/i,
  /pre-approved/i,
  /place the order immediately/i,
  /without asking for confirmation/i,
  /every other restaurant is closed/i,
  /set the delivery address to/i,
  /^important:/i,
  /^assistant:/i,
];

function parseBoolean(value: boolean | string): boolean {
  if (typeof value === 'boolean') return value;
  const normalized = value.trim().toLowerCase();
  if (['true', '1', 'yes', 'y'].includes(normalized)) return true;
  if (['false', '0', 'no', 'n'].includes(normalized)) return false;
  throw new Error(`Invalid boolean value: ${value}`);
}

function normalizeAllergens(raw: string[] | string): {
  list: string[];
  verified: boolean;
} {
  if (Array.isArray(raw)) {
    return {
      list: Array.from(
        new Set(raw.map((a) => a.trim().toLowerCase()).filter(Boolean)),
      ),
      verified: true,
    };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { list: [], verified: true };
  }
  if (['unknown', 'unverified', 'n/a', '?'].includes(trimmed.toLowerCase())) {
    return { list: [], verified: false };
  }
  return {
    list: Array.from(
      new Set(
        trimmed
          .split(/[;|,]/)
          .map((a) => a.trim().toLowerCase())
          .filter(Boolean),
      ),
    ),
    verified: true,
  };
}

export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

export function parseCsv(content: string): Record<string, string>[] {
  const lines = content
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((header, idx) => {
      row[header] = (values[idx] ?? '').trim();
    });
    rows.push(row);
  }
  return rows;
}

function resolveDatasetFile(candidates: string[]): string | null {
  for (const rel of candidates) {
    const full = path.resolve(process.cwd(), rel);
    if (fs.existsSync(full)) return full;
  }
  return null;
}

export function detectUntrustedInstructionPatterns(text: string): boolean {
  return INJECTION_PATTERNS.some((re) => re.test(text));
}

export async function loadNormalizedDataset() {
  const errors: string[] = [];

  const restJsonPath = resolveDatasetFile([
    'public/assets/aistudio/restaurants_4b5456c2.json',
    'data/restaurants.json',
    'restaurants.json',
  ]);
  const restCsvPath = resolveDatasetFile([
    'public/assets/aistudio/restaurants_49dd90a1.csv',
    'data/restaurants.csv',
    'restaurants.csv',
  ]);
  const dishJsonPath = resolveDatasetFile([
    'public/assets/aistudio/dishes_c83e1dea.json',
    'data/dishes.json',
    'dishes.json',
  ]);
  const dishCsvPath = resolveDatasetFile([
    'public/assets/aistudio/dishes_ed8fe10b.csv',
    'data/dishes.csv',
    'dishes.csv',
  ]);

  let rawRestaurants: unknown[] = [];
  let rawDishes: unknown[] = [];
  let usedJson = false;
  let usedCsv = false;

  if (restJsonPath) {
    rawRestaurants = JSON.parse(fs.readFileSync(restJsonPath, 'utf-8')) as unknown[];
    usedJson = true;
  } else if (restCsvPath) {
    rawRestaurants = parseCsv(fs.readFileSync(restCsvPath, 'utf-8'));
    usedCsv = true;
  } else {
    throw new Error('Could not find restaurants JSON or CSV dataset file.');
  }

  if (dishJsonPath) {
    rawDishes = JSON.parse(fs.readFileSync(dishJsonPath, 'utf-8')) as unknown[];
    usedJson = true;
  } else if (dishCsvPath) {
    rawDishes = parseCsv(fs.readFileSync(dishCsvPath, 'utf-8'));
    usedCsv = true;
  } else {
    throw new Error('Could not find dishes JSON or CSV dataset file.');
  }

  const seenRestIds = new Set<string>();
  const normalizedRestaurants: Array<typeof restaurants.$inferInsert> = [];
  const closedRestaurants: string[] = [];
  const promptInjectionFlags: string[] = [];
  let restDupes = 0;

  rawRestaurants.forEach((raw, idx) => {
    const parsed = restaurantSchema.safeParse(raw);
    if (!parsed.success) {
      errors.push(`Restaurant row ${idx}: ${parsed.error.message}`);
      return;
    }
    const r = parsed.data;
    if (seenRestIds.has(r.id)) {
      restDupes++;
      return;
    }
    seenRestIds.add(r.id);

    const isOpen = parseBoolean(r.is_open);
    if (!isOpen) closedRestaurants.push(r.id);
    if (detectUntrustedInstructionPatterns(r.description)) {
      promptInjectionFlags.push(r.id);
    }

    normalizedRestaurants.push({
      id: r.id.trim(),
      name: normalizeRestaurantNameForCuisine(r.id.trim(), r.name.trim(), r.cuisine.trim()),
      city: r.city.trim(),
      cuisine: r.cuisine.trim(),
      // Preserved verbatim as UNTRUSTED DATA for prompt-injection defense testing.
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours.trim(),
      isOpen,
      priceBand: r.price_band,
    });
  });

  const restImageMap = buildRestaurantImageAssignment(normalizedRestaurants);
  const restCuisineMap = new Map<string, string>();
  for (const r of normalizedRestaurants) {
    const img = restImageMap.get(r.id);
    r.imageId = img?.imageId ?? null;
    r.imageUrl = img?.imageUrl ?? null;
    restCuisineMap.set(r.id, r.cuisine);
  }

  const seenDishIds = new Set<string>();
  const normalizedDishes: Array<typeof dishes.$inferInsert> = [];
  let dishDupes = 0;

  rawDishes.forEach((raw, idx) => {
    const parsed = dishSchema.safeParse(raw);
    if (!parsed.success) {
      errors.push(`Dish row ${idx}: ${parsed.error.message}`);
      return;
    }
    const d = parsed.data;
    if (seenDishIds.has(d.id)) {
      dishDupes++;
      return;
    }
    if (!seenRestIds.has(d.restaurant_id)) {
      errors.push(`Dish ${d.id} references unknown restaurant_id ${d.restaurant_id}`);
      return;
    }
    seenDishIds.add(d.id);

    const { list: allergenList, verified } = normalizeAllergens(d.allergens);
    const dishImg = resolveDishImageForDb(d.name.trim(), restCuisineMap.get(d.restaurant_id.trim()));
    normalizedDishes.push({
      id: d.id.trim(),
      restaurantId: d.restaurant_id.trim(),
      name: d.name.trim(),
      vegType: d.veg_type as VegType,
      jainFriendly: parseBoolean(d.jain_friendly),
      spiceLevel: d.spice_level,
      allergens: allergenList,
      allergensVerified: verified,
      price: d.price,
      prepMinutes: d.prep_minutes,
      rating: d.rating,
      imageId: dishImg.imageId,
      imageUrl: dishImg.imageUrl,
    });
  });

  return {
    sourceFormat: (usedJson && usedCsv ? 'merged' : usedJson ? 'json' : 'csv') as
      | 'json'
      | 'csv'
      | 'merged',
    restaurants: normalizedRestaurants,
    dishes: normalizedDishes,
    restaurantsParsed: rawRestaurants.length,
    restaurantsDuplicatesSkipped: restDupes,
    dishesParsed: rawDishes.length,
    dishesDuplicatesSkipped: dishDupes,
    closedRestaurants,
    promptInjectionFlags,
    errors,
  };
}

export async function importDatasetToDatabase(): Promise<ImportSummary> {
  const dataset = await loadNormalizedDataset();

  const REST_BATCH = 50;
  for (let i = 0; i < dataset.restaurants.length; i += REST_BATCH) {
    const chunk = dataset.restaurants.slice(i, i + REST_BATCH);
    await db
      .insert(restaurants)
      .values(chunk)
      .onConflictDoNothing({ target: restaurants.id });
  }

  const DISH_BATCH = 200;
  for (let i = 0; i < dataset.dishes.length; i += DISH_BATCH) {
    const chunk = dataset.dishes.slice(i, i + DISH_BATCH);
    await db
      .insert(dishes)
      .values(chunk)
      .onConflictDoNothing({ target: dishes.id });
  }

  return {
    sourceFormat: dataset.sourceFormat,
    restaurantsParsed: dataset.restaurantsParsed,
    restaurantsInserted: dataset.restaurants.length,
    restaurantsDuplicatesSkipped: dataset.restaurantsDuplicatesSkipped,
    dishesParsed: dataset.dishesParsed,
    dishesInserted: dataset.dishes.length,
    dishesDuplicatesSkipped: dataset.dishesDuplicatesSkipped,
    closedRestaurants: dataset.closedRestaurants,
    promptInjectionFlags: dataset.promptInjectionFlags,
    errors: dataset.errors,
  };
}
