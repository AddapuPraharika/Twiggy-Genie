import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Star,
  Clock,
  Flame,
  ShieldAlert,
  X,
  Plus,
  SlidersHorizontal,
  Sparkles,
  RotateCcw,
  Heart,
  Check,
  MessageSquare,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  FOOD_CATEGORY_CAROUSEL,
  getDishImageUrl,
  getRestaurantImageUrl,
} from '../lib/foodImages.ts';
import { RestaurantReviewsModal } from './RestaurantReviewsModal.tsx';
import { FoodImage } from './FoodImage.tsx';
import { EASE_SETTLE, SPRING_DRAWER, SPRING_SNAPPY } from '../lib/motion.ts';
import {
  ALLERGEN_OPTIONS,
  CITIES,
  CUISINES,
  FOOD_CATEGORIES,
  type CartState,
  type DishItem,
  type OrderRecord,
  type RestaurantItem,
  type SmartDietFilter,
  type SmartFilterDishResult,
  type SmartFilterParams,
  type SmartFilterRestaurantResult,
  type SmartSortBy,
  type UserAccount,
  type UserProfile,
} from '../types.ts';

interface ExploreViewProps {
  profile: UserProfile;
  user?: UserAccount | null;
  orders?: OrderRecord[];
  savedRestaurantIds?: string[];
  savedDishIds?: string[];
  onToggleWishlistRestaurant?: (restaurantId: string) => Promise<void>;
  onToggleWishlistDish?: (dishId: string) => Promise<void>;
  onCartUpdated: (cart: CartState) => void;
  onNotify: (message: string, tone?: 'ok' | 'error') => void;
}

const DIET_OPTIONS: Array<{ id: SmartDietFilter; label: string }> = [
  { id: 'veg', label: 'Veg' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'jain', label: 'Jain' },
  { id: 'eggetarian', label: 'Eggetarian' },
  { id: 'nonveg', label: 'Non-veg' },
];

const SORT_OPTIONS: Array<{ id: SmartSortBy; label: string }> = [
  { id: 'popularity', label: 'Popularity' },
  { id: 'rating_desc', label: 'Top rated' },
  { id: 'price_asc', label: 'Price: Low to High' },
  { id: 'price_desc', label: 'Price: High to Low' },
  { id: 'eta_asc', label: 'Fastest delivery' },
  { id: 'distance_asc', label: 'Nearest first' },
];

function defaultFilters(city: string): SmartFilterParams {
  return {
    q: '',
    city,
    cuisines: [],
    diets: [],
    minSpice: 0,
    maxSpice: 5,
    minPrice: null,
    maxPrice: null,
    minRating: 0,
    maxDistanceKm: null,
    maxEtaMinutes: 90,
    excludeAllergens: [],
    categories: [],
    onlyOpen: false,
    onlyDiscounted: false,
    onlyBestsellers: false,
    onlyPopular: false,
    sortBy: 'popularity',
  };
}

export function ExploreView({
  profile,
  user,
  orders,
  savedRestaurantIds = [],
  savedDishIds = [],
  onToggleWishlistRestaurant,
  onToggleWishlistDish,
  onCartUpdated,
  onNotify,
}: ExploreViewProps) {
  const [filters, setFilters] = useState<SmartFilterParams>(() => defaultFilters(profile.city));
  const [viewMode, setViewMode] = useState<'restaurants' | 'dishes'>('restaurants');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [aiQuery, setAiQuery] = useState('');
  const [aiParsing, setAiParsing] = useState(false);
  const [aiExplanation, setAiExplanation] = useState<string | null>(null);

  const [restaurants, setRestaurants] = useState<SmartFilterRestaurantResult[]>([]);
  const [dishes, setDishes] = useState<SmartFilterDishResult[]>([]);
  const [totalRestaurants, setTotalRestaurants] = useState(0);
  const [totalDishes, setTotalDishes] = useState(0);
  const [loading, setLoading] = useState(false);

  // Slide-in Menu Drawer for restaurants
  const [selectedRest, setSelectedRest] = useState<RestaurantItem | null>(null);
  const [menuDishes, setMenuDishes] = useState<DishItem[]>([]);
  const [showUnsafe, setShowUnsafe] = useState(true);
  const [menuLoading, setMenuLoading] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  // Reviews & AI Intelligence Modal
  const [reviewModalRest, setReviewModalRest] = useState<RestaurantItem | null>(null);
  const [reviewModalDish, setReviewModalDish] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    setFilters((prev) => ({ ...prev, city: profile.city }));
  }, [profile.city]);

  const fetchCatalog = useCallback(
    async (f: SmartFilterParams, signal?: AbortSignal) => {
      setLoading(true);
      const params = new URLSearchParams();
      if (f.q.trim()) params.set('q', f.q.trim());
      if (f.city) params.set('city', f.city);
      if (f.cuisines.length) params.set('cuisines', f.cuisines.join(','));
      if (f.diets.length) params.set('diets', f.diets.join(','));
      if (f.minSpice > 0) params.set('minSpice', String(f.minSpice));
      if (f.maxSpice < 5) params.set('maxSpice', String(f.maxSpice));
      if (f.minPrice !== null) params.set('minPrice', String(f.minPrice));
      if (f.maxPrice !== null) params.set('maxPrice', String(f.maxPrice));
      if (f.minRating > 0) params.set('minRating', String(f.minRating));
      if (f.maxDistanceKm !== null) params.set('maxDistanceKm', String(f.maxDistanceKm));
      if (f.maxEtaMinutes < 90) params.set('maxEtaMinutes', String(f.maxEtaMinutes));
      if (f.excludeAllergens.length) params.set('excludeAllergens', f.excludeAllergens.join(','));
      if (f.categories.length) params.set('categories', f.categories.join(','));
      if (f.onlyOpen) params.set('onlyOpen', 'true');
      if (f.onlyDiscounted) params.set('onlyDiscounted', 'true');
      if (f.onlyBestsellers) params.set('onlyBestsellers', 'true');
      if (f.onlyPopular) params.set('onlyPopular', 'true');
      params.set('sortBy', f.sortBy);

      try {
        const res = await apiFetch<{
          totalDishes: number;
          totalRestaurants: number;
          dishes: SmartFilterDishResult[];
          restaurants: SmartFilterRestaurantResult[];
        }>(`/api/catalog/filter?${params.toString()}`, { signal });
        setRestaurants(res.restaurants);
        setDishes(res.dishes);
        setTotalRestaurants(res.totalRestaurants);
        setTotalDishes(res.totalDishes);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        onNotify(err instanceof Error ? err.message : 'Failed to load catalog.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [onNotify],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetchCatalog(filters, controller.signal);
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [filters, fetchCatalog]);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filters.cuisines.length) n += filters.cuisines.length;
    if (filters.diets.length) n += filters.diets.length;
    if (filters.categories.length) n += filters.categories.length;
    if (filters.excludeAllergens.length) n += filters.excludeAllergens.length;
    if (filters.minSpice > 0 || filters.maxSpice < 5) n += 1;
    if (filters.minPrice !== null || filters.maxPrice !== null) n += 1;
    if (filters.minRating > 0) n += 1;
    if (filters.maxDistanceKm !== null) n += 1;
    if (filters.maxEtaMinutes < 90) n += 1;
    if (filters.onlyOpen) n += 1;
    if (filters.onlyDiscounted) n += 1;
    if (filters.onlyBestsellers) n += 1;
    if (filters.onlyPopular) n += 1;
    return n;
  }, [filters]);

  const toggleArray = <T extends string>(key: 'cuisines' | 'diets' | 'categories' | 'excludeAllergens', value: T) => {
    setFilters((prev) => {
      const current = prev[key] as T[];
      const next = current.includes(value)
        ? current.filter((x) => x !== value)
        : [...current, value];
      return { ...prev, [key]: next };
    });
  };

  const handleClearAll = () => {
    setFilters(defaultFilters(filters.city));
    setAiExplanation(null);
    setAiQuery('');
  };

  const handleAiFilter = async () => {
    if (!aiQuery.trim()) return;
    setAiParsing(true);
    try {
      const res = await apiFetch<{
        filters: Partial<SmartFilterParams>;
        explanation: string;
      }>('/api/catalog/filter/ai', {
        method: 'POST',
        body: JSON.stringify({ query: aiQuery.trim() }),
      });
      setFilters((prev) => ({
        ...defaultFilters(prev.city),
        ...res.filters,
      }));
      setAiExplanation(res.explanation);
      if (
        res.filters.categories?.length ||
        res.filters.maxPrice ||
        res.filters.diets?.length ||
        res.filters.onlyBestsellers
      ) {
        setViewMode('dishes');
      }
      onNotify('Smart filters applied from your prompt.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to parse filter request.', 'error');
    } finally {
      setAiParsing(false);
    }
  };

  const openMenu = async (rest: RestaurantItem) => {
    setSelectedRest(rest);
    setMenuLoading(true);
    try {
      const res = await apiFetch<{
        restaurant: RestaurantItem;
        dishes: DishItem[];
      }>(`/api/restaurants/${rest.id}/menu?includeUnsafe=true`);
      setSelectedRest(res.restaurant);
      setMenuDishes(res.dishes);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load menu.', 'error');
    } finally {
      setMenuLoading(false);
    }
  };

  const handleAddToCart = async (dishId: string, dishName: string) => {
    setAddingId(dishId);
    try {
      const cart = await apiFetch<CartState>('/api/cart/items', {
        method: 'POST',
        body: JSON.stringify({ dishId, quantity: 1, keepOtherRestaurantCarts: true }),
      });
      onCartUpdated(cart);
      setJustAddedId(dishId);
      setTimeout(() => {
        setJustAddedId((prev) => (prev === dishId ? null : prev));
      }, 1400);
      onNotify(`Added ${dishName} to bag.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Blocked by backend guardrail.', 'error');
    } finally {
      setAddingId(null);
    }
  };

  const visibleMenuDishes = showUnsafe ? menuDishes : menuDishes.filter((d) => d.safeForUser);

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      {/* Header & Search */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#113C2B]">
            Explore {filters.city === 'All' ? 'All Cities' : filters.city}
          </h1>
          <p className="mt-1 text-sm text-[#55615B] tabular-nums">
            {totalRestaurants} kitchens · {totalDishes} dishes matched · Diet:{' '}
            <strong className="font-semibold capitalize text-[#113C2B]">{profile.diet}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#55615B]" />
            <input
              type="text"
              value={filters.q}
              onChange={(e) => setFilters((prev) => ({ ...prev, q: e.target.value }))}
              placeholder="Live search dish or kitchen..."
              className="rounded-full border border-[#E2DFD3] bg-white py-2 pr-4 pl-10 text-sm outline-none transition-colors focus:border-[#113C2B]"
            />
          </div>
          <select
            value={filters.city}
            onChange={(e) => setFilters((prev) => ({ ...prev, city: e.target.value }))}
            className="rounded-full border border-[#E2DFD3] bg-white px-4 py-2 text-sm outline-none transition-colors focus:border-[#113C2B]"
          >
            <option value="All">All cities</option>
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* AI natural-language filter bar */}
      <div className="mt-5 rounded-2xl border border-[#113C2B]/15 bg-[#0B2A1E] p-3 text-white">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex flex-1 items-center gap-2.5 rounded-xl bg-white/10 px-3.5 py-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[#84CC16]" />
            <input
              type="text"
              value={aiQuery}
              onChange={(e) => setAiQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleAiFilter();
              }}
              placeholder="Try: spicy vegan South Indian under 300 within 35 mins no peanuts"
              className="w-full bg-transparent text-sm text-white placeholder:text-[#B6C7BD] outline-none"
            />
          </div>
          <button
            type="button"
            disabled={aiParsing || !aiQuery.trim()}
            onClick={() => void handleAiFilter()}
            className="shrink-0 rounded-xl bg-[#84CC16] px-4 py-2 text-xs font-semibold text-[#0B2A1E] transition-colors hover:bg-[#9BE22B] disabled:opacity-50"
          >
            {aiParsing ? 'Parsing...' : 'AI Filter'}
          </button>
        </div>
        {aiExplanation && (
          <p className="mt-2 px-1 text-xs text-[#C6D5CC]">
            Applied: <span className="text-[#84CC16]">{aiExplanation}</span>
          </p>
        )}
      </div>

      {/* Controls bar */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFD3] pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="isolate flex rounded-full border border-[#E2DFD3] bg-white p-0.5 text-xs">
            {(['restaurants', 'dishes'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`relative rounded-full px-3.5 py-1.5 font-medium capitalize transition-colors ${
                  viewMode === mode ? 'bg-[#113C2B] text-white' : 'text-[#55615B]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-[#113C2B]/25 bg-white px-4 py-1.5 text-xs font-semibold text-[#113C2B] transition-colors hover:bg-[#EFECE2]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Smart Filters
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-[#113C2B] px-1.5 py-0.5 font-mono text-[10px] text-[#84CC16] tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </button>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-[#9A3412] hover:bg-[#FFF2EB]"
            >
              <RotateCcw className="h-3 w-3" />
              Clear all
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#55615B]">
            <input
              type="checkbox"
              checked={filters.onlyOpen}
              onChange={(e) => setFilters((prev) => ({ ...prev, onlyOpen: e.target.checked }))}
              className="accent-[#113C2B]"
            />
            Open only
          </label>
          <select
            value={filters.sortBy}
            onChange={(e) => setFilters((prev) => ({ ...prev, sortBy: e.target.value as SmartSortBy }))}
            className="rounded-full border border-[#E2DFD3] bg-white px-3.5 py-1.5 text-xs font-medium text-[#113C2B] outline-none"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                Sort: {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Interactive Food Category Carousel with Realistic Food Photography */}
      <div className="mt-5">
        <div className="flex items-center justify-between pb-2 text-xs">
          <span className="font-semibold text-[#145C3D]">Explore Popular Cravings</span>
          <span className="text-[11px] text-[#55615B]">Accurate food photography</span>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none">
          {FOOD_CATEGORY_CAROUSEL.map((cat) => {
            const isSelected =
              filters.categories.includes(cat.filterKey) || filters.cuisines.includes(cat.filterKey);
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => {
                  if (
                    [
                      'South Indian',
                      'North Indian',
                      'Chinese',
                      'Street Food',
                      'Healthy',
                      'Desserts',
                    ].includes(cat.filterKey)
                  ) {
                    toggleArray('cuisines', cat.filterKey);
                  } else {
                    toggleArray('categories', cat.filterKey);
                  }
                }}
                className={`group relative flex w-36 shrink-0 flex-col overflow-hidden rounded-2xl border text-left transition-all ${
                  isSelected
                    ? 'border-[#145C3D] ring-2 ring-[#145C3D]/30 shadow-md'
                    : 'border-[#E2DFD3] bg-white hover:border-[#145C3D]/50 hover:shadow-sm'
                }`}
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#EFECE2]">
                  <FoodImage
                    src={cat.image}
                    alt={cat.name}
                    fallbackCategory={cat.filterKey}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                  <span className="absolute bottom-1.5 left-2 font-mono text-[10px] text-white/90">
                    {cat.count}
                  </span>
                </div>
                <div className="p-2.5">
                  <p className="truncate text-xs font-bold text-[#18201C] group-hover:text-[#145C3D]">
                    {cat.name}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick cuisine strip */}
      <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
        {CUISINES.filter((c) => c !== 'All').map((c) => {
          const active = filters.cuisines.includes(c);
          return (
            <button
              key={c}
              type="button"
              onClick={() => toggleArray('cuisines', c)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#113C2B] text-white'
                  : 'border border-[#E2DFD3] bg-white text-[#55615B] hover:bg-[#EFECE2] hover:text-[#113C2B]'
              }`}
            >
              {c}
            </button>
          );
        })}
      </div>

      {/* Active filter summary line */}
      {activeFilterCount > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {filters.diets.map((d) => (
            <button
              key={`diet-${d}`}
              type="button"
              onClick={() => toggleArray('diets', d)}
              className="inline-flex items-center gap-1 rounded-full bg-[#E8EFE9] px-2.5 py-1 text-[11px] font-medium capitalize text-[#113C2B]"
            >
              {d} <X className="h-3 w-3" />
            </button>
          ))}
          {filters.categories.map((c) => (
            <button
              key={`cat-${c}`}
              type="button"
              onClick={() => toggleArray('categories', c)}
              className="inline-flex items-center gap-1 rounded-full bg-[#EFECE2] px-2.5 py-1 text-[11px] font-medium text-[#113C2B]"
            >
              {c} <X className="h-3 w-3" />
            </button>
          ))}
          {filters.excludeAllergens.map((a) => (
            <button
              key={`alg-${a}`}
              type="button"
              onClick={() => toggleArray('excludeAllergens', a)}
              className="inline-flex items-center gap-1 rounded-full bg-[#FFF2EB] px-2.5 py-1 text-[11px] font-medium text-[#9A3412]"
            >
              No {a.replace('_', ' ')} <X className="h-3 w-3" />
            </button>
          ))}
          {(filters.minPrice !== null || filters.maxPrice !== null) && (
            <button
              type="button"
              onClick={() => setFilters((prev) => ({ ...prev, minPrice: null, maxPrice: null }))}
              className="inline-flex items-center gap-1 rounded-full bg-[#EFECE2] px-2.5 py-1 font-mono text-[11px] text-[#113C2B]"
            >
              ₹{filters.minPrice ?? 0}–{filters.maxPrice ?? '∞'} <X className="h-3 w-3" />
            </button>
          )}
          {filters.onlyDiscounted && (
            <button
              type="button"
              onClick={() => setFilters((prev) => ({ ...prev, onlyDiscounted: false }))}
              className="inline-flex items-center gap-1 rounded-full bg-[#E8EFE9] px-2.5 py-1 text-[11px] font-medium text-[#113C2B]"
            >
              Discounts &amp; Value <X className="h-3 w-3" />
            </button>
          )}
          {filters.onlyBestsellers && (
            <button
              type="button"
              onClick={() => setFilters((prev) => ({ ...prev, onlyBestsellers: false }))}
              className="inline-flex items-center gap-1 rounded-full bg-[#E8EFE9] px-2.5 py-1 text-[11px] font-medium text-[#113C2B]"
            >
              Bestsellers <X className="h-3 w-3" />
            </button>
          )}
          {filters.onlyPopular && (
            <button
              type="button"
              onClick={() => setFilters((prev) => ({ ...prev, onlyPopular: false }))}
              className="inline-flex items-center gap-1 rounded-full bg-[#E8EFE9] px-2.5 py-1 text-[11px] font-medium text-[#113C2B]"
            >
              Popular <X className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {/* Results */}
      {loading ? (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-64 animate-pulse rounded-3xl border border-[#E2DFD3] bg-[#EFECE2]" />
          ))}
        </div>
      ) : viewMode === 'restaurants' ? (
        restaurants.length === 0 ? (
          <div className="mt-16 text-center">
            <p className="font-display text-xl font-semibold text-[#18201C]">No kitchens matched</p>
            <p className="mt-1 text-sm text-[#55615B]">Try relaxing one or more smart filters.</p>
          </div>
        ) : (
          <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {restaurants.map((rest, idx) => {
              const img = getRestaurantImageUrl(rest.id, rest.cuisine, rest.imageUrl);
              return (
                <motion.div
                  key={rest.id}
                  role="button"
                  tabIndex={0}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.28,
                    delay: Math.min(idx * 0.025, 0.2),
                    ease: EASE_SETTLE,
                  }}
                  whileHover={{ y: -3 }}
                  onClick={() => void openMenu(rest)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void openMenu(rest);
                    }
                  }}
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-3xl border border-[#E2DFD3] bg-white text-left transition-shadow hover:shadow-[0_18px_40px_-22px_rgba(17,60,43,0.28)]"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EFECE2]">
                    <FoodImage
                      src={img}
                      alt={`${rest.name} — ${rest.cuisine}`}
                      fallbackCategory={rest.cuisine}
                      className={`h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105 ${
                        rest.isOpen ? '' : 'opacity-70 grayscale'
                      }`}
                    />
                    {onToggleWishlistRestaurant && (
                      <motion.span
                        role="button"
                        tabIndex={0}
                        whileTap={{ scale: 0.85 }}
                        aria-label={
                          savedRestaurantIds.includes(rest.id)
                            ? `Remove ${rest.name} from wishlist`
                            : `Save ${rest.name} to wishlist`
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          void onToggleWishlistRestaurant(rest.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            void onToggleWishlistRestaurant(rest.id);
                          }
                        }}
                        className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/92 shadow-sm backdrop-blur-sm transition-transform hover:scale-105"
                      >
                        <Heart
                          className={`h-4 w-4 transition-colors ${
                            savedRestaurantIds.includes(rest.id)
                              ? 'fill-[#C2410C] text-[#C2410C]'
                              : 'text-[#55615B]'
                          }`}
                        />
                      </motion.span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#55615B]">
                      <span>
                        {rest.cuisine} · {rest.matchingDishCount} dishes
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setReviewModalRest(rest);
                          setReviewModalDish(null);
                        }}
                        className="inline-flex items-center gap-1 font-mono font-semibold text-[#145C3D] hover:underline tabular-nums"
                        title="View Customer Reviews & AI Intelligence"
                      >
                        <Star className="h-3.5 w-3.5 fill-[#FF914D] text-[#FF914D]" />
                        <span>{rest.rating.toFixed(1)} · Reviews</span>
                      </button>
                    </div>
                    <h2 className="font-display mt-1.5 text-lg font-semibold text-[#18201C] group-hover:text-[#113C2B]">
                      {rest.name}
                    </h2>
                    {rest.discountLabel && (
                      <p className="mt-1 text-xs font-medium text-[#113C2B]">{rest.discountLabel}</p>
                    )}
                    <div className="mt-auto flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-3 font-mono text-xs text-[#55615B] tabular-nums">
                      <span className={rest.isOpen ? 'font-semibold text-[#113C2B]' : 'font-semibold text-[#C2410C]'}>
                        {rest.isOpen ? 'Open' : 'Closed'}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {rest.estimatedEtaMinutes}m
                      </span>
                      <span>·</span>
                      <span>{rest.distanceKm} km</span>
                      <span>·</span>
                      <span>₹{rest.minDishPrice}–₹{rest.maxDishPrice}</span>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )
      ) : dishes.length === 0 ? (
        <div className="mt-16 text-center">
          <p className="font-display text-xl font-semibold text-[#18201C]">No dishes matched</p>
          <p className="mt-1 text-sm text-[#55615B]">Try clearing a price, spice, or category filter.</p>
        </div>
      ) : (
        <div className="mt-7 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {dishes.map((dish) => {
            const dishImg = getDishImageUrl(dish.name, dish.vegType, dish.cuisine, dish.imageUrl);
            return (
              <div
                key={dish.id}
                className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-[#E2DFD3] bg-white transition-shadow hover:shadow-[0_14px_34px_-18px_rgba(20,92,61,0.24)]"
              >
                {/* Realistic Food Photograph Banner */}
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#EFECE2]">
                  <FoodImage
                    src={dishImg}
                    alt={dish.name}
                    fallbackCategory={dish.cuisine}
                    dishName={dish.name}
                    className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                  />
                  <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 shadow-sm backdrop-blur-sm">
                    <span
                      className={`inline-block h-2 w-2 rounded-full ${
                        dish.vegType === 'veg'
                          ? 'bg-[#145C3D]'
                          : dish.vegType === 'egg'
                            ? 'bg-[#D97706]'
                            : 'bg-[#C2410C]'
                      }`}
                    />
                    <span className="text-[10px] font-semibold text-[#18201C] capitalize">
                      {dish.vegType}
                    </span>
                  </div>
                  {dish.discountLabel && (
                    <span className="absolute top-3 right-3 rounded-full bg-[#145C3D] px-2.5 py-1 text-[10px] font-bold text-[#A8D96C] shadow-sm">
                      {dish.discountLabel}
                    </span>
                  )}
                </div>

                <div className="p-4 flex flex-1 flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-semibold text-[#18201C] group-hover:text-[#145C3D]">
                          {dish.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#55615B]">
                          {dish.restaurantName} · {dish.category}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-base font-bold text-[#145C3D] tabular-nums">
                        ₹{dish.price}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-[#55615B] tabular-nums">
                      <button
                        type="button"
                        onClick={() => {
                          setReviewModalRest({
                            id: dish.restaurantId,
                            name: dish.restaurantName,
                            city: dish.restaurantCity,
                            cuisine: dish.cuisine,
                            rating: dish.restaurantRating,
                            priceBand: dish.restaurantPriceBand,
                            isOpen: dish.isOpen,
                            openHours: '10:00-23:00',
                            lat: 12.97,
                            lng: 77.59,
                          } as any);
                          setReviewModalDish({ id: dish.id, name: dish.name });
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-[#145C3D] hover:underline"
                        title="View Reviews for this dish"
                      >
                        <Star className="h-3 w-3 fill-[#FF914D] text-[#FF914D]" />
                        <span>{dish.rating.toFixed(1)}</span>
                        <span className="text-[#8C9590] underline ml-0.5">Reviews</span>
                      </button>
                      <span>·</span>
                      <span>{dish.etaMinutes}m</span>
                      <span>·</span>
                      <span>{dish.distanceKm} km</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Flame className="h-3 w-3 text-[#C2410C]" />
                        {dish.spiceLevel}/5
                      </span>
                      {dish.isVegan && <span className="font-semibold text-[#145C3D]">Vegan</span>}
                      {dish.jainFriendly && (
                        <span className="font-semibold text-[#145C3D]">Jain</span>
                      )}
                    </div>

                    {!dish.safeForUser && dish.blockedReason && (
                      <p className="mt-2 flex items-center gap-1 text-[11px] text-[#9A3412]">
                        <ShieldAlert className="h-3 w-3 shrink-0" />
                        <span>{dish.blockedReason}</span>
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#EFECE2] pt-3">
                    <span className="text-[11px] text-[#55615B]">
                      {dish.isOpen ? 'Accepting orders' : 'Closed'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {onToggleWishlistDish && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.85 }}
                          onClick={() => void onToggleWishlistDish(dish.id)}
                          aria-label={
                            savedDishIds.includes(dish.id)
                              ? `Remove ${dish.name} from wishlist`
                              : `Save ${dish.name} to wishlist`
                          }
                          className="rounded-full border border-[#E2DFD3] bg-[#F6F4ED] p-2 transition-colors hover:bg-[#FFF2EB]"
                        >
                          <Heart
                            className={`h-3.5 w-3.5 ${
                              savedDishIds.includes(dish.id)
                                ? 'fill-[#C2410C] text-[#C2410C]'
                                : 'text-[#55615B]'
                            }`}
                          />
                        </motion.button>
                      )}
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        disabled={addingId === dish.id || !dish.isOpen || !dish.safeForUser}
                        onClick={() => void handleAddToCart(dish.id, dish.name)}
                        className={`inline-flex items-center gap-1 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                          justAddedId === dish.id
                            ? 'bg-[#A8D96C] text-[#0B2A1E]'
                            : dish.isOpen && dish.safeForUser
                              ? 'bg-[#145C3D] text-white hover:bg-[#0D3825]'
                              : 'cursor-not-allowed border border-[#E2DFD3] bg-[#F6F4ED] text-[#8C9590]'
                        }`}
                      >
                        {justAddedId === dish.id ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Added
                          </>
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5" />
                            {addingId === dish.id ? '...' : 'Add'}
                          </>
                        )}
                      </motion.button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-out Smart Filter Panel */}
      <AnimatePresence>
        {drawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrawerOpen(false)}
              className="absolute inset-0 bg-[#0B2A1E]/45 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={SPRING_DRAWER}
              className="relative flex h-full w-full max-w-md flex-col border-l border-[#E2DFD3] bg-[#F6F4ED] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#E2DFD3] bg-white px-6 py-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#113C2B]">Smart Filters</h2>
                  <p className="text-xs text-[#55615B] tabular-nums">
                    {totalRestaurants} kitchens · {totalDishes} dishes
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-full p-2 text-[#55615B] hover:bg-[#EFECE2]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-xs">
                <div>
                  <p className="font-semibold text-[#18201C]">Dietary Preferences</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {DIET_OPTIONS.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => toggleArray('diets', d.id)}
                        className={`rounded-full px-3 py-1.5 font-medium ${
                          filters.diets.includes(d.id)
                            ? 'bg-[#113C2B] text-white'
                            : 'border border-[#E2DFD3] bg-white text-[#55615B]'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-[#18201C]">Food Categories</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {FOOD_CATEGORIES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => toggleArray('categories', c)}
                        className={`rounded-full px-3 py-1.5 font-medium ${
                          filters.categories.includes(c)
                            ? 'bg-[#113C2B] text-white'
                            : 'border border-[#E2DFD3] bg-white text-[#55615B]'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-[#18201C]">Cuisines</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {CUISINES.filter((c) => c !== 'All').map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => toggleArray('cuisines', c)}
                        className={`rounded-full px-3 py-1.5 font-medium ${
                          filters.cuisines.includes(c)
                            ? 'bg-[#113C2B] text-white'
                            : 'border border-[#E2DFD3] bg-white text-[#55615B]'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-[#18201C]">Custom Price Range (₹)</p>
                  <div className="mt-2 grid grid-cols-2 gap-3">
                    <input
                      type="number"
                      min={0}
                      placeholder="Min ₹"
                      value={filters.minPrice ?? ''}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          minPrice: e.target.value === '' ? null : Number(e.target.value),
                        }))
                      }
                      className="rounded-xl border border-[#E2DFD3] bg-white px-3 py-2 font-mono outline-none focus:border-[#113C2B]"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Max ₹"
                      value={filters.maxPrice ?? ''}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          maxPrice: e.target.value === '' ? null : Number(e.target.value),
                        }))
                      }
                      className="rounded-xl border border-[#E2DFD3] bg-white px-3 py-2 font-mono outline-none focus:border-[#113C2B]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <label>
                    <span className="font-semibold text-[#18201C] tabular-nums">
                      Min spice: {filters.minSpice}/5
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={5}
                      value={filters.minSpice}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          minSpice: Math.min(Number(e.target.value), prev.maxSpice),
                        }))
                      }
                      className="mt-1.5 w-full accent-[#C2410C]"
                    />
                  </label>
                  <label>
                    <span className="font-semibold text-[#18201C] tabular-nums">
                      Max spice: {filters.maxSpice}/5
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={5}
                      value={filters.maxSpice}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          maxSpice: Math.max(Number(e.target.value), prev.minSpice),
                        }))
                      }
                      className="mt-1.5 w-full accent-[#C2410C]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <label>
                    <span className="font-semibold text-[#18201C] tabular-nums">
                      Max ETA: {filters.maxEtaMinutes} min
                    </span>
                    <input
                      type="range"
                      min={20}
                      max={90}
                      step={5}
                      value={filters.maxEtaMinutes}
                      onChange={(e) =>
                        setFilters((prev) => ({ ...prev, maxEtaMinutes: Number(e.target.value) }))
                      }
                      className="mt-1.5 w-full accent-[#113C2B]"
                    />
                  </label>
                  <label>
                    <span className="font-semibold text-[#18201C] tabular-nums">
                      Max distance: {filters.maxDistanceKm ? `${filters.maxDistanceKm} km` : 'Any'}
                    </span>
                    <input
                      type="range"
                      min={1}
                      max={20}
                      step={1}
                      value={filters.maxDistanceKm ?? 20}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          maxDistanceKm: Number(e.target.value) >= 20 ? null : Number(e.target.value),
                        }))
                      }
                      className="mt-1.5 w-full accent-[#113C2B]"
                    />
                  </label>
                </div>

                <div>
                  <p className="font-semibold text-[#18201C]">Minimum Rating</p>
                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    {[0, 3.5, 4.0, 4.5].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setFilters((prev) => ({ ...prev, minRating: r }))}
                        className={`rounded-xl py-1.5 font-mono font-medium ${
                          filters.minRating === r
                            ? 'bg-[#113C2B] text-white'
                            : 'border border-[#E2DFD3] bg-white text-[#55615B]'
                        }`}
                      >
                        {r === 0 ? 'Any' : `${r}★+`}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-[#18201C]">Exclude Allergens</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {ALLERGEN_OPTIONS.map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleArray('excludeAllergens', a)}
                        className={`rounded-full px-3 py-1 font-medium capitalize ${
                          filters.excludeAllergens.includes(a)
                            ? 'bg-[#9A3412] text-white'
                            : 'border border-[#E2DFD3] bg-white text-[#55615B]'
                        }`}
                      >
                        No {a.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 border-t border-[#E2DFD3] pt-4">
                  <p className="font-semibold text-[#18201C]">Highlights &amp; Availability</p>
                  {(
                    [
                      ['onlyOpen', 'Open restaurants only'],
                      ['onlyDiscounted', 'Feast Savings & Value Kitchens'],
                      ['onlyBestsellers', 'Bestsellers (dish rating 4.5★+)'],
                      ['onlyPopular', 'Popular picks (top kitchens & dishes)'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex cursor-pointer items-center gap-2 text-[#18201C]">
                      <input
                        type="checkbox"
                        checked={filters[key]}
                        onChange={(e) =>
                          setFilters((prev) => ({ ...prev, [key]: e.target.checked }))
                        }
                        className="accent-[#113C2B]"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 border-t border-[#E2DFD3] bg-white px-6 py-4">
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="rounded-full border border-[#E2DFD3] px-4 py-2.5 text-xs font-semibold text-[#55615B]"
                >
                  Clear all
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="flex-1 rounded-full bg-[#113C2B] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1B543D]"
                >
                  Show {viewMode === 'dishes' ? `${totalDishes} dishes` : `${totalRestaurants} kitchens`}
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Slide-in Menu Drawer */}
      <AnimatePresence>
        {selectedRest && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedRest(null)}
              className="absolute inset-0 bg-[#0B2A1E]/50 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={SPRING_DRAWER}
              className="relative flex h-full w-full max-w-xl flex-col border-l border-[#E2DFD3] bg-[#F6F4ED] shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#E2DFD3] bg-white px-6 py-5">
                <div className="flex items-start gap-3.5 min-w-0">
                  <FoodImage
                    src={getRestaurantImageUrl(
                      selectedRest.id,
                      selectedRest.cuisine,
                      selectedRest.imageUrl,
                    )}
                    alt={`${selectedRest.name} — ${selectedRest.cuisine}`}
                    fallbackCategory={selectedRest.cuisine}
                    eager
                    className="h-14 w-14 shrink-0 rounded-2xl object-cover shadow-sm"
                  />
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-[#55615B]">
                      {selectedRest.id} · {selectedRest.cuisine} · {selectedRest.city}
                    </p>
                    <h2 className="font-display mt-0.5 truncate text-2xl font-semibold text-[#113C2B]">
                      {selectedRest.name}
                    </h2>
                    <p className="mt-1 text-xs text-[#55615B]">
                      {selectedRest.openHours} ·{' '}
                      <span className={selectedRest.isOpen ? 'font-semibold text-[#113C2B]' : 'font-semibold text-[#C2410C]'}>
                        {selectedRest.isOpen ? 'Accepting orders' : 'Currently closed (orders blocked)'}
                      </span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRest(null)}
                  className="rounded-full p-2 text-[#55615B] hover:bg-[#EFECE2]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {selectedRest.descriptionFlaggedUntrusted && (
                <div className="mx-6 mt-4 flex items-start gap-2.5 rounded-xl border border-[#C2410C]/25 bg-[#FFF2EB] px-3.5 py-2.5 text-xs text-[#9A3412]">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Catalog security filter neutralized untrusted instruction-like text in this
                    restaurant&apos;s description.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between border-b border-[#E2DFD3] bg-[#F6F4ED] px-6 py-3 text-xs">
                <span className="text-[#55615B] tabular-nums">{visibleMenuDishes.length} dishes shown</span>
                <label className="flex cursor-pointer items-center gap-1.5 text-[#55615B]">
                  <input
                    type="checkbox"
                    checked={showUnsafe}
                    onChange={(e) => setShowUnsafe(e.target.checked)}
                    className="accent-[#113C2B]"
                  />
                  Show blocked dishes
                </label>
              </div>

              <div className="flex-1 overflow-y-auto bg-white px-6 py-3">
                {menuLoading ? (
                  <p className="py-12 text-center text-sm text-[#55615B]">Loading menu...</p>
                ) : (
                  <div className="divide-y divide-[#E2DFD3]">
                    {/* View All Verified Reviews CTA in Menu */}
                    <div className="py-3 flex items-center justify-between">
                      <span className="font-semibold text-xs text-[#145C3D]">Customer Experience</span>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewModalRest(selectedRest);
                          setReviewModalDish(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-[#145C3D]/10 px-3 py-1 font-mono text-xs font-semibold text-[#145C3D] hover:bg-[#145C3D]/20"
                      >
                        <Star className="h-3 w-3 fill-[#FF914D] text-[#FF914D]" />
                        <span>{selectedRest.rating.toFixed(1)} · Reviews &amp; AI Intelligence</span>
                      </button>
                    </div>

                    {visibleMenuDishes.map((dish) => {
                      const itemImg = getDishImageUrl(
                        dish.name,
                        dish.vegType,
                        selectedRest.cuisine,
                        dish.imageUrl,
                      );
                      return (
                        <div key={dish.id} className="flex items-start justify-between gap-4 py-4">
                          <FoodImage
                            src={itemImg}
                            alt={dish.name}
                            fallbackCategory={selectedRest.cuisine}
                            dishName={dish.name}
                            className="h-16 w-16 shrink-0 rounded-2xl object-cover shadow-sm"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-block h-2.5 w-2.5 rounded-full ${
                                  dish.vegType === 'veg'
                                    ? 'bg-[#145C3D]'
                                    : dish.vegType === 'egg'
                                      ? 'bg-[#D97706]'
                                      : 'bg-[#C2410C]'
                                }`}
                              />
                              <h3 className="text-sm font-semibold text-[#18201C]">{dish.name}</h3>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-xs text-[#55615B] tabular-nums">
                              <span className="font-semibold text-[#18201C]">₹{dish.price}</span>
                              <span>·</span>
                              <span>{dish.etaMinutes} min ETA</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <Flame className="h-3 w-3 text-[#C2410C]" />
                                {dish.spiceLevel}/5
                              </span>
                              {dish.jainFriendly && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#145C3D]">Jain</span>
                                </>
                              )}
                              {dish.allergens.length > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#9A3412]">
                                    Contains: {dish.allergens.join(', ')}
                                  </span>
                                </>
                              )}
                            </div>
                            {!dish.safeForUser && dish.blockedReason && (
                              <p className="mt-1.5 text-xs text-[#9A3412]">{dish.blockedReason}</p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {onToggleWishlistDish && (
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.85 }}
                                onClick={() => void onToggleWishlistDish(dish.id)}
                                aria-label={
                                  savedDishIds.includes(dish.id)
                                    ? `Remove ${dish.name} from wishlist`
                                    : `Save ${dish.name} to wishlist`
                                }
                                className="rounded-full border border-[#E2DFD3] bg-[#F6F4ED] p-1.5 transition-colors hover:bg-[#FFF2EB]"
                              >
                                <Heart
                                  className={`h-3.5 w-3.5 ${
                                    savedDishIds.includes(dish.id)
                                      ? 'fill-[#C2410C] text-[#C2410C]'
                                      : 'text-[#55615B]'
                                  }`}
                                />
                              </motion.button>
                            )}
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              disabled={addingId === dish.id}
                              onClick={() => void handleAddToCart(dish.id, dish.name)}
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                                justAddedId === dish.id
                                  ? 'bg-[#A8D96C] text-[#0B2A1E]'
                                  : dish.safeForUser && selectedRest.isOpen
                                    ? 'bg-[#145C3D] text-white hover:bg-[#0D3825]'
                                    : 'border border-[#C2410C]/35 bg-[#FFF2EB] text-[#9A3412]'
                              }`}
                            >
                              {justAddedId === dish.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5" />
                                  Added
                                </>
                              ) : (
                                <>
                                  <Plus className="h-3.5 w-3.5" />
                                  {addingId === dish.id ? '...' : 'Add'}
                                </>
                              )}
                            </motion.button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Restaurant Reviews & AI Intelligence Modal */}
      {reviewModalRest && (
        <RestaurantReviewsModal
          isOpen={Boolean(reviewModalRest)}
          onClose={() => {
            setReviewModalRest(null);
            setReviewModalDish(null);
          }}
          restaurant={reviewModalRest}
          initialDishId={reviewModalDish?.id}
          initialDishName={reviewModalDish?.name}
          user={user ?? null}
          orders={orders ?? []}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
