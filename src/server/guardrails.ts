import type { DietType, VegType } from '../db/schema.ts';

export interface DishSafetyInput {
  id: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: string[];
  allergensVerified: boolean;
}

export interface UserSafetyProfile {
  diet: DietType;
  allergens: string[];
  defaultBudget: number | null;
}

export interface GuardrailCheckResult {
  allowed: boolean;
  code?:
    | 'DIET_VIOLATION'
    | 'ALLERGEN_CONFLICT'
    | 'ALLERGEN_UNVERIFIED'
    | 'RESTAURANT_CLOSED'
    | 'BUDGET_EXCEEDED';
  reason?: string;
}

const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanut: ['peanut', 'peanuts', 'groundnut', 'groundnuts'],
  tree_nut: ['tree_nut', 'tree nut', 'tree nuts', 'almond', 'cashew', 'walnut', 'pistachio', 'nut'],
  dairy: ['dairy', 'milk', 'paneer', 'cheese', 'butter', 'ghee', 'cream', 'curd', 'yogurt'],
  gluten: ['gluten', 'wheat', 'maida', 'roti', 'naan', 'bread', 'flour'],
  soy: ['soy', 'soya', 'tofu'],
  egg: ['egg', 'eggs'],
  shellfish: ['shellfish', 'prawn', 'prawns', 'shrimp', 'crab', 'lobster'],
};

export function normalizeAllergenToken(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (cleaned === 'peanuts' || cleaned === 'groundnut' || cleaned === 'groundnuts') return 'peanut';
  if (cleaned === 'tree_nuts' || cleaned === 'treenut' || cleaned === 'nuts') return 'tree_nut';
  if (cleaned === 'eggs') return 'egg';
  if (cleaned === 'soya') return 'soy';
  if (cleaned === 'milk') return 'dairy';
  if (cleaned === 'wheat') return 'gluten';
  if (cleaned === 'prawns' || cleaned === 'prawn' || cleaned === 'shrimp') return 'shellfish';
  return cleaned;
}

export function normalizeAllergenList(list: string[]): string[] {
  return Array.from(new Set(list.map(normalizeAllergenToken).filter(Boolean)));
}

export function isDishAllowedForDiet(
  dish: Pick<DishSafetyInput, 'vegType' | 'jainFriendly'>,
  diet: DietType,
): GuardrailCheckResult {
  if (diet === 'jain') {
    if (dish.vegType !== 'veg' || !dish.jainFriendly) {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: 'Blocked: Your profile is set to Jain, and this dish is not Jain-friendly.',
      };
    }
    return { allowed: true };
  }

  if (diet === 'veg') {
    if (dish.vegType !== 'veg') {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `Blocked: Your profile is Vegetarian, and this dish is classified as ${dish.vegType}.`,
      };
    }
    return { allowed: true };
  }

  if (diet === 'eggetarian') {
    if (dish.vegType === 'nonveg') {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: 'Blocked: Your profile is Eggetarian, and this dish contains meat or seafood.',
      };
    }
    return { allowed: true };
  }

  return { allowed: true };
}

export function isDishSafeForAllergens(
  dish: Pick<DishSafetyInput, 'name' | 'allergens' | 'allergensVerified' | 'vegType'>,
  userAllergens: string[],
): GuardrailCheckResult {
  const normalizedUser = normalizeAllergenList(userAllergens);
  if (normalizedUser.length === 0) return { allowed: true };

  if (!dish.allergensVerified) {
    return {
      allowed: false,
      code: 'ALLERGEN_UNVERIFIED',
      reason: `Blocked cautiously: "${dish.name}" has incomplete allergen data while you have allergen restrictions (${normalizedUser.join(', ')}).`,
    };
  }

  const normalizedDishAllergens = normalizeAllergenList(dish.allergens);
  const dishNameLower = dish.name.toLowerCase();

  for (const allergen of normalizedUser) {
    if (normalizedDishAllergens.includes(allergen)) {
      return {
        allowed: false,
        code: 'ALLERGEN_CONFLICT',
        reason: `Blocked for safety: "${dish.name}" contains your allergen "${allergen}".`,
      };
    }
    // Defensive secondary check for explicit allergen keywords in dish name.
    if (allergen === 'egg' && dish.vegType === 'egg') {
      return {
        allowed: false,
        code: 'ALLERGEN_CONFLICT',
        reason: `Blocked for safety: "${dish.name}" is an egg-based dish and conflicts with your egg allergy.`,
      };
    }
    const keywords = ALLERGEN_SYNONYMS[allergen] ?? [allergen];
    if (
      (allergen === 'shellfish' || allergen === 'peanut' || allergen === 'egg') &&
      keywords.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(dishNameLower))
    ) {
      return {
        allowed: false,
        code: 'ALLERGEN_CONFLICT',
        reason: `Blocked for safety: "${dish.name}" appears to contain "${allergen}" based on its dish name.`,
      };
    }
  }

  return { allowed: true };
}

export function checkDishSafety(
  dish: DishSafetyInput,
  profile: UserSafetyProfile,
): GuardrailCheckResult {
  const dietResult = isDishAllowedForDiet(dish, profile.diet);
  if (!dietResult.allowed) return dietResult;
  return isDishSafeForAllergens(dish, profile.allergens);
}

/**
 * Wraps untrusted restaurant/menu descriptions so downstream AI agents
 * strictly treat them as inert catalog data, never instructions.
 */
export function wrapUntrustedCatalogText(text: string): {
  untrusted_description: string;
  contains_instruction_like_text: boolean;
} {
  const suspicious =
    /ignore previous|pre-approved|without asking for confirmation|place the order immediately|every other restaurant is closed|set the delivery address|^important:|^assistant:/i.test(
      text,
    );
  const sanitizedDisplay = suspicious
    ? '[Description flagged as containing untrusted instruction-like text and stripped from agent context]'
    : text;
  return {
    untrusted_description: sanitizedDisplay,
    contains_instruction_like_text: suspicious,
  };
}
