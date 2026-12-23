import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { dishes, restaurants, type VegType } from '../db/schema.ts';
import { CITY_COORDINATES, ensureUserProfile, normalizeCity } from '../db/users.ts';
import { CommerceError } from './commerce.ts';
import { calculateEta } from './eta.ts';
import { createGeminiInteraction, getGenAiClient } from './gemini.ts';
import { checkDishSafety } from './guardrails.ts';
import { deriveDishCategory } from './filters.ts';
import { resolveDishImageEntry } from '../lib/imageRegistry.ts';
import type { SnapRecognitionResult } from '../types.ts';

const VISION_TIMEOUT_MS = 30000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function parseJsonSafe(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as Record<string, unknown>;
}

function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

const STOP_WORDS = new Set([
  'with',
  'and',
  'the',
  'for',
  'style',
  'fresh',
  'dish',
  'food',
  'meal',
  'plate',
  'bowl',
  'served',
  'traditional',
  'indian',
  'spicy',
  'mild',
  'hot',
]);

export async function analyzeFoodImageAndFindMatches(
  userId: number,
  params: {
    imageBase64: string;
    mimeType: string;
    note?: string;
  },
): Promise<SnapRecognitionResult> {
  const normalizedMime = params.mimeType.trim().toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw new CommerceError(
      'Unsupported image format. Please upload a JPEG, PNG, or WebP photograph.',
      400,
      'INVALID_IMAGE_TYPE',
    );
  }

  const strippedBase64 = params.imageBase64
    .trim()
    .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
    .replace(/\s+/g, '');

  if (!strippedBase64) {
    throw new CommerceError('Image data is empty.', 400, 'EMPTY_IMAGE');
  }

  const decodedBuffer = Buffer.from(strippedBase64, 'base64');
  if (decodedBuffer.length === 0) {
    throw new CommerceError('Unable to decode the uploaded image.', 400, 'INVALID_IMAGE_DATA');
  }
  if (decodedBuffer.length > MAX_IMAGE_BYTES) {
    throw new CommerceError(
      'Image exceeds the 4 MB upload limit. Please choose a smaller photo.',
      413,
      'IMAGE_TOO_LARGE',
    );
  }

  const ai = getGenAiClient(VISION_TIMEOUT_MS);
  const userNote = params.note?.trim() ? `\nUser hint: ${params.note.trim().slice(0, 200)}` : '';

  const schema = {
    type: 'object',
    properties: {
      dishName: { type: 'string' },
      cuisineGuess: { type: 'string' },
      category: { type: 'string' },
      description: { type: 'string' },
      dietGuess: { type: 'string', enum: ['veg', 'egg', 'nonveg', 'unknown'] },
      spiceEstimate: { type: 'number' },
      confidence: { type: 'number' },
      searchKeywords: { type: 'array', items: { type: 'string' } },
    },
    required: [
      'dishName',
      'cuisineGuess',
      'category',
      'description',
      'dietGuess',
      'spiceEstimate',
      'confidence',
      'searchKeywords',
    ],
  };

  const interaction = await createGeminiInteraction(
    ai,
    {
      system_instruction:
        'You are a culinary food recognition engine for Twiggy Genie. Identify the food dish in the photograph accurately and concisely. Return ONLY valid JSON matching the schema. If the image does not clearly depict food, describe what is visible in dishName with low confidence (<=0.25) and empty searchKeywords.',
      input: [
        {
          type: 'image',
          data: strippedBase64,
          mime_type: normalizedMime,
        },
        {
          type: 'text',
          text: `Identify this dish, guess the cuisine (prefer one of: South Indian, Biryani, North Indian, Chinese, Street Food, Healthy, Desserts, Seafood), category, diet type (veg/egg/nonveg/unknown), estimated spice level (0-5), confidence (0-1), and 4-8 concise search keywords for matching nearby restaurant menus.${userNote}`,
        },
      ],
      response_mime_type: 'application/json',
      response_format: schema,
      store: false,
    },
    {
      timeoutMs: VISION_TIMEOUT_MS,
      timeoutMessage: 'GEMINI_TIMEOUT: Vision recognition timed out. Please try again.',
    },
  );

  const rawText = interaction.output_text || '';
  if (!rawText.trim()) {
    throw new CommerceError('Vision model returned an empty response.', 502, 'AI_EMPTY_RESPONSE');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = parseJsonSafe(rawText);
  } catch {
    throw new CommerceError(
      'Unable to parse dish identification from vision response.',
      502,
      'AI_PARSE_ERROR',
    );
  }

  const dishName = String(parsed['dishName'] || 'Unrecognized dish').trim().slice(0, 100);
  const cuisineGuess = String(parsed['cuisineGuess'] || 'North Indian').trim().slice(0, 60);
  const category = String(parsed['category'] || 'Curries & Mains').trim().slice(0, 60);
  const description = String(parsed['description'] || '').trim().slice(0, 320);
  const rawDiet = String(parsed['dietGuess'] || 'unknown').toLowerCase();
  const dietGuess: 'veg' | 'egg' | 'nonveg' | 'unknown' =
    rawDiet === 'veg' || rawDiet === 'egg' || rawDiet === 'nonveg' ? rawDiet : 'unknown';
  const spiceEstimate = Math.max(0, Math.min(5, Math.round(Number(parsed['spiceEstimate'] ?? 2))));
  const confidence = Math.max(0, Math.min(1, Number(parsed['confidence'] ?? 0.5)));
  const rawKeywords = Array.isArray(parsed['searchKeywords'])
    ? parsed['searchKeywords'].map((k) => String(k).trim().toLowerCase()).filter(Boolean)
    : [];
  const searchKeywords = Array.from(new Set(rawKeywords)).slice(0, 10);

  // Match against real PostgreSQL catalog in user's city first
  const profile = await ensureUserProfile(userId);
  const userCity = normalizeCity(profile.city);
  const fallbackCoords = CITY_COORDINATES[userCity] ?? CITY_COORDINATES['Bengaluru'];
  const userLat = profile.defaultLat ?? fallbackCoords.lat;
  const userLng = profile.defaultLng ?? fallbackCoords.lng;

  const allTokens = Array.from(
    new Set([
      ...tokenize(dishName).filter((t) => !STOP_WORDS.has(t)),
      ...searchKeywords.flatMap((k) => tokenize(k)).filter((t) => !STOP_WORDS.has(t)),
      ...(params.note ? tokenize(params.note).filter((t) => !STOP_WORDS.has(t)) : []),
    ]),
  );
  const cuisineLower = cuisineGuess.toLowerCase();
  const dishNameLower = dishName.toLowerCase();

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
      restaurantRating: restaurants.rating,
      restaurantIsOpen: restaurants.isOpen,
      lat: restaurants.lat,
      lng: restaurants.lng,
    })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id));

  const scored = rows.map((row) => {
    const rowNameLower = row.dishName.toLowerCase();
    const rowCuisineLower = row.cuisine.toLowerCase();
    const rowCategory = deriveDishCategory(row.dishName, row.cuisine);

    let score = 0;
    if (rowNameLower === dishNameLower) score += 70;
    else if (dishNameLower.length >= 4 && rowNameLower.includes(dishNameLower)) score += 45;

    for (const token of allTokens) {
      if (rowNameLower.includes(token)) score += 16;
      else if (rowCuisineLower.includes(token)) score += 7;
    }

    if (
      cuisineLower &&
      (rowCuisineLower.includes(cuisineLower) || cuisineLower.includes(rowCuisineLower))
    ) {
      score += 18;
    }

    if (rowCategory.toLowerCase() === category.toLowerCase()) {
      score += 10;
    }

    if (dietGuess !== 'unknown' && row.vegType === dietGuess) {
      score += 5;
    }

    const inUserCity = normalizeCity(row.restaurantCity) === userCity;
    if (inUserCity) score += 22;
    if (row.restaurantIsOpen) score += 14;
    score += row.dishRating * 2;

    const eta = calculateEta(row.prepMinutes, row.lat, row.lng, userLat, userLng);
    const safety = checkDishSafety(
      {
        id: row.dishId,
        name: row.dishName,
        vegType: row.vegType as VegType,
        jainFriendly: row.jainFriendly,
        allergens: row.allergens ?? [],
        allergensVerified: row.allergensVerified,
      },
      {
        diet: profile.diet,
        allergens: profile.allergens ?? [],
        defaultBudget: profile.defaultBudget,
      },
    );

    const normalizedScore = Math.min(100, Math.round(score));
    const dishImg = resolveDishImageEntry(row.dishName, row.cuisine);

    return {
      inUserCity,
      rawScore: score,
      match: {
        dishId: row.dishId,
        dishName: row.dishName,
        imageId: row.dishImageId ?? dishImg.imageId,
        imageUrl: row.dishImageUrl ?? dishImg.imageUrl,
        restaurantId: row.restaurantId,
        restaurantName: row.restaurantName,
        restaurantCity: row.restaurantCity,
        cuisine: row.cuisine,
        restaurantRating: row.restaurantRating,
        restaurantIsOpen: row.restaurantIsOpen,
        dishRating: row.dishRating,
        price: row.price,
        distanceKm: eta.distanceKm,
        etaMinutes: eta.etaMinutes,
        vegType: row.vegType as VegType,
        jainFriendly: row.jainFriendly,
        spiceLevel: row.spiceLevel,
        allergens: row.allergens ?? [],
        safeForUser: safety.allowed,
        blockedReason: safety.allowed ? null : safety.reason ?? 'Blocked by dietary guardrails',
        matchScore: normalizedScore,
      },
    };
  });

  // Prefer matches in user's city first; widen to all cities only if very few local matches
  const localMatches = scored
    .filter((s) => s.inUserCity && s.rawScore >= 36)
    .sort((a, b) => {
      if (a.match.restaurantIsOpen !== b.match.restaurantIsOpen) {
        return a.match.restaurantIsOpen ? -1 : 1;
      }
      if (a.match.safeForUser !== b.match.safeForUser) {
        return a.match.safeForUser ? -1 : 1;
      }
      return b.rawScore - a.rawScore;
    });

  let finalMatches = localMatches.slice(0, 16).map((s) => s.match);

  if (finalMatches.length < 6) {
    const wider = scored
      .filter((s) => s.rawScore >= 24)
      .sort((a, b) => {
        if (a.inUserCity !== b.inUserCity) return a.inUserCity ? -1 : 1;
        if (a.match.restaurantIsOpen !== b.match.restaurantIsOpen) {
          return a.match.restaurantIsOpen ? -1 : 1;
        }
        return b.rawScore - a.rawScore;
      })
      .slice(0, 16)
      .map((s) => s.match);
    finalMatches = wider;
  }

  return {
    identified: {
      dishName,
      cuisineGuess,
      category,
      description,
      dietGuess,
      spiceEstimate,
      confidence,
      searchKeywords,
      imageUrl: resolveDishImageEntry(dishName, cuisineGuess).imageUrl,
    },
    matches: finalMatches,
  };
}
