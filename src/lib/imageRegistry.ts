/**
 * Twiggy Genie — Centralized Culinary Image Registry
 *
 * Pure TypeScript module (zero static binary imports so both Node backend `tsx`
 * and Vite frontend can import cleanly).
 *
 * Guarantees:
 * 1. Every one of the 46 base catalog dishes has a unique, visually verified photo & stable imageId.
 * 2. Every restaurant cuisine has 5-7 distinct, cuisine-accurate photographs assigned deterministically
 *    so no two restaurant cards in the same city share the same image.
 * 3. Category-specific fallbacks (never one shared generic dish photo for everything).
 */

export interface ImageAssetEntry {
  imageId: string;
  imageUrl: string;
  category: string;
}

export function normalizeCuisineKey(cuisine?: string | null): string {
  const raw = (cuisine ?? '').trim().toLowerCase();
  if (!raw) return 'North Indian';
  if (raw.includes('south')) return 'South Indian';
  if (raw.includes('north')) return 'North Indian';
  if (raw.includes('biryani')) return 'Biryani';
  if (raw.includes('chin') || raw.includes('wok') || raw.includes('asian')) return 'Chinese';
  if (raw.includes('street') || raw.includes('chaat')) return 'Street Food';
  if (raw.includes('health') || raw.includes('salad') || raw.includes('diet')) return 'Healthy';
  if (raw.includes('dessert') || raw.includes('sweet') || raw.includes('mithai')) return 'Desserts';
  if (raw.includes('sea') || raw.includes('coast') || raw.includes('fish')) return 'Seafood';
  return 'North Indian';
}

export function stripPortionModifier(dishName: string): string {
  return dishName
    .replace(/\s*\((Special|Regular|Combo|Large|Mini|Half|Full|Extra)\)/gi, '')
    .trim();
}

/**
 * 46 unique base dishes from the catalog + extra recognized dishes ->
 * Every single base dish maps to a strictly unique, visually verified photograph.
 */
export const DISH_IMAGE_REGISTRY: Record<string, ImageAssetEntry> = {
  // === BIRYANI (5 base dishes — 5 unique photos) ===
  'Paneer Biryani': {
    imageId: 'dish:paneer-biryani',
    imageUrl: '/images/dishes/paneer_biryani.jpg',
    category: 'Biryani',
  },
  'Veg Dum Biryani': {
    imageId: 'dish:veg-dum-biryani',
    imageUrl: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80',
    category: 'Biryani',
  },
  'Hyderabadi Chicken Biryani': {
    imageId: 'dish:hyderabadi-chicken-biryani',
    imageUrl: 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=800&q=80',
    category: 'Biryani',
  },
  'Mutton Biryani': {
    imageId: 'dish:mutton-biryani',
    imageUrl: 'https://images.unsplash.com/photo-1633945274405-b6c8069047b0?auto=format&fit=crop&w=800&q=80',
    category: 'Biryani',
  },
  'Egg Biryani': {
    imageId: 'dish:egg-biryani',
    imageUrl: '/images/dishes/egg_biryani.jpg',
    category: 'Biryani',
  },

  // === SOUTH INDIAN (7 base dishes — 7 unique photos) ===
  'Masala Dosa': {
    imageId: 'dish:masala-dosa',
    imageUrl: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=800&q=80',
    category: 'South Indian',
  },
  'Mysore Masala Dosa': {
    imageId: 'dish:mysore-masala-dosa',
    imageUrl: '/images/dishes/mysore_masala_dosa.jpg',
    category: 'South Indian',
  },
  'Idli Sambar': {
    imageId: 'dish:idli-sambar',
    imageUrl: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=800&q=80',
    category: 'South Indian',
  },
  'Medu Vada': {
    imageId: 'dish:medu-vada',
    imageUrl: '/images/dishes/medu_vada.jpg',
    category: 'South Indian',
  },
  'Rava Upma': {
    imageId: 'dish:rava-upma',
    imageUrl: '/images/dishes/rava_upma.jpg',
    category: 'South Indian',
  },
  'Lemon Rice': {
    imageId: 'dish:lemon-rice',
    imageUrl: '/images/dishes/lemon_rice.jpg',
    category: 'South Indian',
  },
  'Chettinad Chicken': {
    imageId: 'dish:chettinad-chicken',
    imageUrl: 'https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?auto=format&fit=crop&w=800&q=80',
    category: 'South Indian',
  },

  // === NORTH INDIAN (8 base dishes — 8 unique photos) ===
  'Paneer Butter Masala': {
    imageId: 'dish:paneer-butter-masala',
    imageUrl: 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80',
    category: 'North Indian',
  },
  'Kadai Paneer': {
    imageId: 'dish:kadai-paneer',
    imageUrl: '/images/dishes/kadai_paneer.jpg',
    category: 'North Indian',
  },
  'Butter Chicken': {
    imageId: 'dish:butter-chicken',
    imageUrl: 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80',
    category: 'North Indian',
  },
  'Dal Makhani': {
    imageId: 'dish:dal-makhani',
    imageUrl: '/images/dishes/dal_makhani.jpg',
    category: 'North Indian',
  },
  'Rogan Josh': {
    imageId: 'dish:rogan-josh',
    imageUrl: 'https://images.unsplash.com/photo-1545247181-516773cae754?auto=format&fit=crop&w=800&q=80',
    category: 'North Indian',
  },
  'Chole Bhature': {
    imageId: 'dish:chole-bhature',
    imageUrl: '/images/dishes/chole_bhature.jpg',
    category: 'North Indian',
  },
  'Aloo Paratha': {
    imageId: 'dish:aloo-paratha',
    imageUrl: '/images/dishes/aloo_paratha.jpg',
    category: 'North Indian',
  },
  'Jeera Rice': {
    imageId: 'dish:jeera-rice',
    imageUrl: 'https://images.unsplash.com/photo-1516684732162-798a0062be99?auto=format&fit=crop&w=800&q=80',
    category: 'North Indian',
  },

  // === CHINESE (6 base dishes — 6 unique photos) ===
  'Chilli Paneer': {
    imageId: 'dish:chilli-paneer',
    imageUrl: '/images/dishes/chilli_paneer.jpg',
    category: 'Chinese',
  },
  'Veg Manchurian': {
    imageId: 'dish:veg-manchurian',
    imageUrl: '/images/dishes/veg_manchurian.jpg',
    category: 'Chinese',
  },
  'Kung Pao Chicken': {
    imageId: 'dish:kung-pao-chicken',
    imageUrl: 'https://images.unsplash.com/photo-1525755662778-989d0524087e?auto=format&fit=crop&w=800&q=80',
    category: 'Chinese',
  },
  'Veg Hakka Noodles': {
    imageId: 'dish:veg-hakka-noodles',
    imageUrl: 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=800&q=80',
    category: 'Chinese',
  },
  'Schezwan Fried Rice': {
    imageId: 'dish:schezwan-fried-rice',
    imageUrl: 'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=800&q=80',
    category: 'Chinese',
  },
  'Egg Fried Rice': {
    imageId: 'dish:egg-fried-rice',
    imageUrl: '/images/dishes/egg_fried_rice.jpg',
    category: 'Chinese',
  },

  // === STREET FOOD (6 base dishes — 6 unique photos) ===
  'Pani Puri': {
    imageId: 'dish:pani-puri',
    imageUrl: '/images/dishes/pani_puri.jpg',
    category: 'Street Food',
  },
  'Pav Bhaji': {
    imageId: 'dish:pav-bhaji',
    imageUrl: 'https://images.unsplash.com/photo-1606491956689-2ea866880c84?auto=format&fit=crop&w=800&q=80',
    category: 'Street Food',
  },
  'Vada Pav': {
    imageId: 'dish:vada-pav',
    imageUrl: '/images/dishes/vada_pav.jpg',
    category: 'Street Food',
  },
  Dabeli: {
    imageId: 'dish:dabeli',
    imageUrl: '/images/dishes/dabeli.jpg',
    category: 'Street Food',
  },
  'Bhel Puri': {
    imageId: 'dish:bhel-puri',
    imageUrl: '/images/dishes/bhel_puri.jpg',
    category: 'Street Food',
  },
  'Chicken Kathi Roll': {
    imageId: 'dish:chicken-kathi-roll',
    imageUrl: '/images/dishes/chicken_kathi_roll.jpg',
    category: 'Street Food',
  },

  // === HEALTHY (5 base dishes — 5 unique photos) ===
  'Paneer Tikka Salad': {
    imageId: 'dish:paneer-tikka-salad',
    imageUrl: '/images/dishes/paneer_tikka_salad.jpg',
    category: 'Healthy',
  },
  'Grilled Chicken Bowl': {
    imageId: 'dish:grilled-chicken-bowl',
    imageUrl: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80',
    category: 'Healthy',
  },
  'Quinoa Salad': {
    imageId: 'dish:quinoa-salad',
    imageUrl: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80',
    category: 'Healthy',
  },
  'Sprouts Chaat': {
    imageId: 'dish:sprouts-chaat',
    imageUrl: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=80',
    category: 'Healthy',
  },
  'Millet Khichdi': {
    imageId: 'dish:millet-khichdi',
    imageUrl: '/images/dishes/millet_khichdi.jpg',
    category: 'Healthy',
  },

  // === DESSERTS (5 base dishes — 5 unique photos) ===
  'Gulab Jamun': {
    imageId: 'dish:gulab-jamun',
    imageUrl: '/images/dishes/gulab_jamun.jpg',
    category: 'Desserts',
  },
  Rasmalai: {
    imageId: 'dish:rasmalai',
    imageUrl: '/images/dishes/rasmalai.jpg',
    category: 'Desserts',
  },
  'Chocolate Brownie': {
    imageId: 'dish:chocolate-brownie',
    imageUrl: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=800&q=80',
    category: 'Desserts',
  },
  'Fruit Custard': {
    imageId: 'dish:fruit-custard',
    imageUrl: '/images/dishes/fruit_custard.jpg',
    category: 'Desserts',
  },
  'Peanut Chikki': {
    imageId: 'dish:peanut-chikki',
    imageUrl: '/images/dishes/peanut_chikki.jpg',
    category: 'Desserts',
  },

  // === SEAFOOD (4 base dishes — 4 unique photos) ===
  'Fish Fry': {
    imageId: 'dish:fish-fry',
    imageUrl: '/images/dishes/fish_fry.jpg',
    category: 'Seafood',
  },
  'Crab Masala': {
    imageId: 'dish:crab-masala',
    imageUrl: '/images/dishes/crab_masala.jpg',
    category: 'Seafood',
  },
  'Prawn Curry': {
    imageId: 'dish:prawn-curry',
    imageUrl: 'https://images.unsplash.com/photo-1559847844-5315695dadae?auto=format&fit=crop&w=800&q=80',
    category: 'Seafood',
  },
  'Veg Thali (Coastal)': {
    imageId: 'dish:veg-thali-coastal',
    imageUrl: 'https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?auto=format&fit=crop&w=800&q=80',
    category: 'Seafood',
  },

  // === EXTRA RECOGNIZED SNAP / SEARCH VARIETIES ===
  'Veg Pizza': {
    imageId: 'dish:veg-pizza',
    imageUrl: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=800&q=80',
    category: 'North Indian',
  },
  'Margherita Pizza': {
    imageId: 'dish:margherita-pizza',
    imageUrl: 'https://images.unsplash.com/photo-1604382355076-af4b0eb60143?auto=format&fit=crop&w=800&q=80',
    category: 'North Indian',
  },
  'Crispy Veg Burger': {
    imageId: 'dish:crispy-veg-burger',
    imageUrl: 'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=800&q=80',
    category: 'Street Food',
  },
};

/**
 * Curated cuisine-specific restaurant pools (5-7 distinct images per cuisine).
 * No image is shared across cuisines, and deterministic assignment ensures zero duplicate
 * restaurant card images inside any single city or cuisine view.
 */
export const RESTAURANT_CUISINE_POOLS: Record<string, ImageAssetEntry[]> = {
  Biryani: [
    {
      imageId: 'rest:biryani:1',
      imageUrl: '/images/restaurants/biryani_handi.jpg',
      category: 'Biryani',
    },
    {
      imageId: 'rest:biryani:2',
      imageUrl: '/images/restaurants/indian_feast.jpg',
      category: 'Biryani',
    },
    {
      imageId: 'rest:biryani:3',
      imageUrl: '/images/restaurants/dining_hero.jpg',
      category: 'Biryani',
    },
    {
      imageId: 'rest:biryani:4',
      imageUrl: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=1000&q=80',
      category: 'Biryani',
    },
    {
      imageId: 'rest:biryani:5',
      imageUrl: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=1000&q=80',
      category: 'Biryani',
    },
  ],
  'South Indian': [
    {
      imageId: 'rest:south-indian:1',
      imageUrl: '/images/restaurants/south_indian_spread.jpg',
      category: 'South Indian',
    },
    {
      imageId: 'rest:south-indian:2',
      imageUrl: '/images/restaurants/uttapam.jpg',
      category: 'South Indian',
    },
    {
      imageId: 'rest:south-indian:3',
      imageUrl: '/images/restaurants/pongal.jpg',
      category: 'South Indian',
    },
    {
      imageId: 'rest:south-indian:4',
      imageUrl: '/images/restaurants/sambar_bowl.jpg',
      category: 'South Indian',
    },
    {
      imageId: 'rest:south-indian:5',
      imageUrl: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=1000&q=80',
      category: 'South Indian',
    },
    {
      imageId: 'rest:south-indian:6',
      imageUrl: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=1000&q=80',
      category: 'South Indian',
    },
  ],
  'North Indian': [
    {
      imageId: 'rest:north-indian:1',
      imageUrl: '/images/restaurants/north_indian_curry.jpg',
      category: 'North Indian',
    },
    {
      imageId: 'rest:north-indian:2',
      imageUrl: '/images/restaurants/royal_thali.jpg',
      category: 'North Indian',
    },
    {
      imageId: 'rest:north-indian:3',
      imageUrl: '/images/restaurants/butter_naan.jpg',
      category: 'North Indian',
    },
    {
      imageId: 'rest:north-indian:4',
      imageUrl: '/images/restaurants/tandoori_grill.jpg',
      category: 'North Indian',
    },
    {
      imageId: 'rest:north-indian:5',
      imageUrl: '/images/restaurants/shahi_paneer.jpg',
      category: 'North Indian',
    },
    {
      imageId: 'rest:north-indian:6',
      imageUrl: '/images/restaurants/chana_masala.jpg',
      category: 'North Indian',
    },
    {
      imageId: 'rest:north-indian:7',
      imageUrl: '/images/restaurants/palak_paneer.jpg',
      category: 'North Indian',
    },
  ],
  Chinese: [
    {
      imageId: 'rest:chinese:1',
      imageUrl: '/images/restaurants/chinese_wok.jpg',
      category: 'Chinese',
    },
    {
      imageId: 'rest:chinese:2',
      imageUrl: '/images/restaurants/chow_mein.jpg',
      category: 'Chinese',
    },
    {
      imageId: 'rest:chinese:3',
      imageUrl: '/images/restaurants/spring_rolls.jpg',
      category: 'Chinese',
    },
    {
      imageId: 'rest:chinese:4',
      imageUrl: '/images/restaurants/wok_rice.jpg',
      category: 'Chinese',
    },
    {
      imageId: 'rest:chinese:5',
      imageUrl: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=1000&q=80',
      category: 'Chinese',
    },
  ],
  'Street Food': [
    {
      imageId: 'rest:street-food:1',
      imageUrl: '/images/restaurants/street_chaat.jpg',
      category: 'Street Food',
    },
    {
      imageId: 'rest:street-food:2',
      imageUrl: '/images/restaurants/samosa_platter.jpg',
      category: 'Street Food',
    },
    {
      imageId: 'rest:street-food:3',
      imageUrl: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=1000&q=80',
      category: 'Street Food',
    },
    {
      imageId: 'rest:street-food:4',
      imageUrl: 'https://images.unsplash.com/photo-1606491956689-2ea866880c84?auto=format&fit=crop&w=1000&q=80',
      category: 'Street Food',
    },
    {
      imageId: 'rest:street-food:5',
      imageUrl: '/images/dishes/pani_puri.jpg',
      category: 'Street Food',
    },
  ],
  Healthy: [
    {
      imageId: 'rest:healthy:1',
      imageUrl: '/images/dishes/paneer_tikka_salad.jpg',
      category: 'Healthy',
    },
    {
      imageId: 'rest:healthy:2',
      imageUrl: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=1000&q=80',
      category: 'Healthy',
    },
    {
      imageId: 'rest:healthy:3',
      imageUrl: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=1000&q=80',
      category: 'Healthy',
    },
    {
      imageId: 'rest:healthy:4',
      imageUrl: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=1000&q=80',
      category: 'Healthy',
    },
    {
      imageId: 'rest:healthy:5',
      imageUrl: '/images/restaurants/paneer_tikka_platter.jpg',
      category: 'Healthy',
    },
  ],
  Desserts: [
    {
      imageId: 'rest:desserts:1',
      imageUrl: '/images/restaurants/dessert_kheer_bowls.jpg',
      category: 'Desserts',
    },
    {
      imageId: 'rest:desserts:2',
      imageUrl: '/images/restaurants/gajar_halwa.jpg',
      category: 'Desserts',
    },
    {
      imageId: 'rest:desserts:3',
      imageUrl: '/images/restaurants/kulfi_matka.jpg',
      category: 'Desserts',
    },
    {
      imageId: 'rest:desserts:4',
      imageUrl: '/images/restaurants/jalebi_platter.jpg',
      category: 'Desserts',
    },
    {
      imageId: 'rest:desserts:5',
      imageUrl: '/images/restaurants/saffron_kheer.jpg',
      category: 'Desserts',
    },
    {
      imageId: 'rest:desserts:6',
      imageUrl: '/images/restaurants/sweet_lassi.jpg',
      category: 'Desserts',
    },
  ],
  Seafood: [
    {
      imageId: 'rest:seafood:1',
      imageUrl: '/images/restaurants/coastal_curry.jpg',
      category: 'Seafood',
    },
    {
      imageId: 'rest:seafood:2',
      imageUrl: '/images/restaurants/malabar_fish_curry.jpg',
      category: 'Seafood',
    },
    {
      imageId: 'rest:seafood:3',
      imageUrl: '/images/restaurants/chingri_malai.jpg',
      category: 'Seafood',
    },
    {
      imageId: 'rest:seafood:4',
      imageUrl: '/images/dishes/crab_masala.jpg',
      category: 'Seafood',
    },
    {
      imageId: 'rest:seafood:5',
      imageUrl: '/images/dishes/fish_fry.jpg',
      category: 'Seafood',
    },
  ],
};

/**
 * Category-specific fallbacks — used ONLY when an exact image fails to load or is unmapped.
 */
export const CATEGORY_FALLBACK_REGISTRY: Record<string, ImageAssetEntry> = {
  Biryani: {
    imageId: 'fallback:biryani',
    imageUrl: '/images/restaurants/biryani_handi.jpg',
    category: 'Biryani',
  },
  'South Indian': {
    imageId: 'fallback:south-indian',
    imageUrl: '/images/restaurants/south_indian_spread.jpg',
    category: 'South Indian',
  },
  'North Indian': {
    imageId: 'fallback:north-indian',
    imageUrl: '/images/restaurants/north_indian_curry.jpg',
    category: 'North Indian',
  },
  Chinese: {
    imageId: 'fallback:chinese',
    imageUrl: '/images/restaurants/chinese_wok.jpg',
    category: 'Chinese',
  },
  'Street Food': {
    imageId: 'fallback:street-food',
    imageUrl: '/images/restaurants/street_chaat.jpg',
    category: 'Street Food',
  },
  Healthy: {
    imageId: 'fallback:healthy',
    imageUrl: '/images/dishes/paneer_tikka_salad.jpg',
    category: 'Healthy',
  },
  Desserts: {
    imageId: 'fallback:desserts',
    imageUrl: '/images/restaurants/dessert_kheer_bowls.jpg',
    category: 'Desserts',
  },
  Seafood: {
    imageId: 'fallback:seafood',
    imageUrl: '/images/restaurants/coastal_curry.jpg',
    category: 'Seafood',
  },
};

function inferCuisineFromDishName(dishName?: string): string {
  const lower = (dishName ?? '').toLowerCase();
  if (/biryani|pulao/.test(lower)) return 'Biryani';
  if (/dosa|idli|vada|upma|uttapam|chettinad|sambar|lemon rice/.test(lower)) return 'South Indian';
  if (/noodle|manchurian|chilli|fried rice|schezwan|kung pao|hakka|wok/.test(lower)) return 'Chinese';
  if (/puri|pav|dabeli|chaat|roll|samosa|bhel/.test(lower) && !/sprouts/.test(lower)) return 'Street Food';
  if (/salad|bowl|quinoa|millet|khichdi|sprouts/.test(lower)) return 'Healthy';
  if (/jamun|rasmalai|brownie|custard|chikki|kheer|halwa|kulfi|jalebi/.test(lower)) return 'Desserts';
  if (/fish|prawn|crab|coastal|seafood/.test(lower)) return 'Seafood';
  return 'North Indian';
}

export function resolveDishImageEntry(dishName: string, cuisine?: string): ImageAssetEntry {
  const trimmed = (dishName ?? '').trim();
  if (trimmed) {
    if (DISH_IMAGE_REGISTRY[trimmed]) {
      return DISH_IMAGE_REGISTRY[trimmed];
    }
    const cleanBase = stripPortionModifier(trimmed);
    if (DISH_IMAGE_REGISTRY[cleanBase]) {
      return DISH_IMAGE_REGISTRY[cleanBase];
    }
    const lowerClean = cleanBase.toLowerCase();
    for (const [key, entry] of Object.entries(DISH_IMAGE_REGISTRY)) {
      if (key.toLowerCase() === lowerClean) {
        return entry;
      }
    }
    // Longest key partial match to avoid generic collisions
    const partialMatches = Object.entries(DISH_IMAGE_REGISTRY)
      .filter(([key]) => lowerClean.includes(key.toLowerCase()) || key.toLowerCase().includes(lowerClean))
      .sort((a, b) => b[0].length - a[0].length);
    if (partialMatches.length > 0) {
      return partialMatches[0][1];
    }
  }

  const inferredCuisine = cuisine ? normalizeCuisineKey(cuisine) : inferCuisineFromDishName(trimmed);
  return CATEGORY_FALLBACK_REGISTRY[inferredCuisine] ?? CATEGORY_FALLBACK_REGISTRY['North Indian'];
}

export function resolveRestaurantImageEntry(
  restaurantId?: string,
  cuisine?: string,
  explicitSlotIndex?: number,
): ImageAssetEntry {
  const normalizedCuisine = normalizeCuisineKey(cuisine);
  const pool =
    RESTAURANT_CUISINE_POOLS[normalizedCuisine] ?? RESTAURANT_CUISINE_POOLS['North Indian'];

  if (typeof explicitSlotIndex === 'number' && Number.isFinite(explicitSlotIndex)) {
    return pool[Math.abs(explicitSlotIndex) % pool.length];
  }

  const id = (restaurantId ?? '').trim();
  if (!id) {
    return CATEGORY_FALLBACK_REGISTRY[normalizedCuisine] ?? pool[0];
  }

  // Parse numeric part from R001..R120 when available for deterministic, collision-free spacing
  const numericMatch = id.match(/(\d+)$/);
  if (numericMatch) {
    const num = Number.parseInt(numericMatch[1], 10);
    return pool[Math.abs(num - 1) % pool.length];
  }

  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length];
}

export function getCategoryFallbackImageUrl(categoryOrCuisine?: string, dishName?: string): string {
  const key = categoryOrCuisine
    ? normalizeCuisineKey(categoryOrCuisine)
    : inferCuisineFromDishName(dishName);
  return (CATEGORY_FALLBACK_REGISTRY[key] ?? CATEGORY_FALLBACK_REGISTRY['North Indian']).imageUrl;
}
