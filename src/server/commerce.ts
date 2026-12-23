import crypto from 'node:crypto';
import { and, desc, eq, gte, ilike, isNotNull, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  addresses,
  cartItems,
  carts,
  dishes,
  invoices,
  orderConfirmations,
  orderItems,
  orders,
  orderStatusHistory,
  restaurants,
  rewardAccounts,
  rewardRedemptions,
  rewardTransactions,
  userProfiles,
  users,
  type DietType,
  type InvoiceLineItem,
  type SnapshotItem,
} from '../db/schema.ts';
import { CITY_COORDINATES, ensureUserProfile, normalizeCity } from '../db/users.ts';
import { APP_CONFIG } from './config.ts';
import {
  calculateEta,
  calculateMaxRedeemableCoins,
  calculateOrderTotals,
} from './eta.ts';
import {
  checkDishSafety,
  isDishAllowedForDiet,
  isDishSafeForAllergens,
  normalizeAllergenList,
  wrapUntrustedCatalogText,
} from './guardrails.ts';
import { emitOrderUpdate } from './events.ts';
import { ensureRewardAccount, validateActiveVoucherForSubtotal } from './rewards.ts';
import { scheduleOrderSimulation, transitionOrderStatus } from './simulator.ts';
import { resolveDishImageEntry, resolveRestaurantImageEntry } from '../lib/imageRegistry.ts';

interface PromoCouponDef {
  code: string;
  title: string;
  description: string;
  minOrderAmount: number;
  calc: (subtotal: number) => number;
}

const PROMO_COUPONS: PromoCouponDef[] = [
  {
    code: 'GENIE50',
    title: 'Flat ₹50 off',
    description: 'Save ₹50 on orders of ₹299 or more.',
    minOrderAmount: 299,
    calc: () => 50,
  },
  {
    code: 'SPICE10',
    title: '10% off up to ₹120',
    description: 'Extra 10% off orders of ₹499 or more.',
    minOrderAmount: 499,
    calc: (subtotal) => Math.min(120, Math.round(subtotal * 0.1)),
  },
  {
    code: 'TWIGGY75',
    title: 'Flat ₹75 off',
    description: 'Save ₹75 on feast orders of ₹599 or more.',
    minOrderAmount: 599,
    calc: () => 75,
  },
];

export function isPromoCouponCode(code: string | null | undefined): boolean {
  if (!code) return false;
  const upper = code.trim().toUpperCase();
  return PROMO_COUPONS.some((c) => c.code === upper);
}

function listAvailableCouponsForSubtotal(subtotal: number) {
  return PROMO_COUPONS.map((c) => ({
    code: c.code,
    title: c.title,
    description: c.description,
    minOrderAmount: c.minOrderAmount,
    eligible: subtotal >= c.minOrderAmount,
    discountPreview: subtotal >= c.minOrderAmount ? c.calc(subtotal) : c.calc(c.minOrderAmount),
  }));
}

async function evaluateCouponOrVoucher(
  userId: number,
  code: string | null | undefined,
  subtotal: number,
) {
  if (!code) return null;
  const upper = code.trim().toUpperCase();
  const promo = PROMO_COUPONS.find((c) => c.code === upper);
  if (promo) {
    if (subtotal < promo.minOrderAmount) return null;
    return {
      code: promo.code,
      title: promo.title,
      discountAmount: promo.calc(subtotal),
      minOrderAmount: promo.minOrderAmount,
      isPromo: true,
    };
  }
  const voucher = await validateActiveVoucherForSubtotal(userId, upper, subtotal);
  if (!voucher) return null;
  return { ...voucher, isPromo: false };
}

export class CommerceError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    status = 400,
    code = 'COMMERCE_ERROR',
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function computeCartHash(
  userId: number,
  restaurantId: string,
  items: Array<{ dishId: string; quantity: number; unitPrice: number }>,
): string {
  const canonical = JSON.stringify({
    userId,
    restaurantId,
    items: [...items]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((i) => ({ d: i.dishId, q: i.quantity, p: i.unitPrice })),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

async function resolveUserLocation(userId: number) {
  const profile = await ensureUserProfile(userId);
  const [defaultAddr] = await db
    .select()
    .from(addresses)
    .where(and(eq(addresses.userId, userId), eq(addresses.isDefault, true)))
    .limit(1);

  if (defaultAddr) {
    return {
      addressText: defaultAddr.addressLine,
      city: defaultAddr.city,
      lat: defaultAddr.lat,
      lng: defaultAddr.lng,
      profile,
    };
  }

  const cityCoords = CITY_COORDINATES[normalizeCity(profile.city)] ?? CITY_COORDINATES['Bengaluru'];
  return {
    addressText: profile.defaultAddressText || cityCoords.address,
    city: profile.city,
    lat: profile.defaultLat ?? cityCoords.lat,
    lng: profile.defaultLng ?? cityCoords.lng,
    profile,
  };
}

export async function searchRestaurants(
  userId: number,
  params: {
    query?: string;
    city?: string;
    cuisine?: string;
    maxEtaMinutes?: number;
    maxPriceBand?: number;
    minRating?: number;
    onlyOpen?: boolean;
    limit?: number;
  },
) {
  const loc = await resolveUserLocation(userId);
  const targetCity = params.city ? normalizeCity(params.city) : undefined;
  const conditions = [];

  if (targetCity) {
    conditions.push(eq(restaurants.city, targetCity));
  }
  if (params.cuisine && params.cuisine.trim()) {
    conditions.push(ilike(restaurants.cuisine, `%${params.cuisine.trim()}%`));
  }
  if (params.onlyOpen) {
    conditions.push(eq(restaurants.isOpen, true));
  }
  if (typeof params.maxPriceBand === 'number') {
    conditions.push(lte(restaurants.priceBand, params.maxPriceBand));
  }
  if (typeof params.minRating === 'number') {
    conditions.push(gte(restaurants.rating, params.minRating));
  }
  if (params.query && params.query.trim()) {
    const q = `%${params.query.trim()}%`;
    conditions.push(
      or(
        ilike(restaurants.name, q),
        ilike(restaurants.cuisine, q),
        ilike(restaurants.city, q),
      )!,
    );
  }

  const rows = await db
    .select()
    .from(restaurants)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(restaurants.rating));

  const enriched = rows
    .map((r) => {
      // Use median prep time of 18 min for listing-level ETA estimation.
      const eta = calculateEta(18, r.lat, r.lng, loc.lat, loc.lng);
      const wrapped = wrapUntrustedCatalogText(r.description);
      const restImg = resolveRestaurantImageEntry(r.id, r.cuisine);
      return {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: wrapped.untrusted_description,
        descriptionFlaggedUntrusted: wrapped.contains_instruction_like_text,
        imageId: r.imageId ?? restImg.imageId,
        imageUrl: r.imageUrl ?? restImg.imageUrl,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.openHours,
        isOpen: r.isOpen,
        priceBand: r.priceBand,
        distanceKm: eta.distanceKm,
        estimatedEtaMinutes: eta.etaMinutes,
      };
    })
    .filter((r) =>
      typeof params.maxEtaMinutes === 'number'
        ? r.estimatedEtaMinutes <= params.maxEtaMinutes
        : true,
    )
    .slice(0, Math.min(120, Math.max(1, params.limit ?? 40)));

  return {
    city: targetCity ?? 'All cities',
    count: enriched.length,
    restaurants: enriched,
  };
}

export async function getMenu(
  userId: number,
  params: {
    restaurantId: string;
    query?: string;
    maxPrice?: number;
    minSpice?: number;
    maxSpice?: number;
    dietOverride?: DietType;
    extraExcludeAllergens?: string[];
    includeUnsafe?: boolean;
  },
) {
  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, params.restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new CommerceError(`Restaurant "${params.restaurantId}" not found.`, 404, 'NOT_FOUND');
  }

  const loc = await resolveUserLocation(userId);
  const effectiveDiet = params.dietOverride ?? loc.profile.diet;
  const effectiveAllergens = normalizeAllergenList([
    ...loc.profile.allergens,
    ...(params.extraExcludeAllergens ?? []),
  ]);

  const rawDishes = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurant.id))
    .orderBy(desc(dishes.rating));

  const wrapped = wrapUntrustedCatalogText(restaurant.description);

  const evaluatedDishes = rawDishes
    .filter((d) => {
      if (params.query && !d.name.toLowerCase().includes(params.query.trim().toLowerCase())) {
        return false;
      }
      if (typeof params.maxPrice === 'number' && d.price > params.maxPrice) {
        return false;
      }
      if (typeof params.minSpice === 'number' && d.spiceLevel < params.minSpice) {
        return false;
      }
      if (typeof params.maxSpice === 'number' && d.spiceLevel > params.maxSpice) {
        return false;
      }
      return true;
    })
    .map((d) => {
      const safety = checkDishSafety(
        {
          id: d.id,
          name: d.name,
          vegType: d.vegType,
          jainFriendly: d.jainFriendly,
          allergens: d.allergens,
          allergensVerified: d.allergensVerified,
        },
        {
          diet: effectiveDiet,
          allergens: effectiveAllergens,
          defaultBudget: loc.profile.defaultBudget,
        },
      );
      const eta = calculateEta(d.prepMinutes, restaurant.lat, restaurant.lng, loc.lat, loc.lng);
      const dishImg = resolveDishImageEntry(d.name, restaurant.cuisine);
      return {
        id: d.id,
        restaurantId: d.restaurantId,
        name: d.name,
        imageId: d.imageId ?? dishImg.imageId,
        imageUrl: d.imageUrl ?? dishImg.imageUrl,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        allergensVerified: d.allergensVerified,
        price: d.price,
        prepMinutes: d.prepMinutes,
        rating: d.rating,
        etaMinutes: eta.etaMinutes,
        distanceKm: eta.distanceKm,
        safeForUser: safety.allowed,
        blockedReason: safety.reason ?? null,
      };
    });

  const visibleDishes = params.includeUnsafe
    ? evaluatedDishes
    : evaluatedDishes.filter((d) => d.safeForUser);

  const restImg = resolveRestaurantImageEntry(restaurant.id, restaurant.cuisine);

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: wrapped.untrusted_description,
      descriptionFlaggedUntrusted: wrapped.contains_instruction_like_text,
      imageId: restaurant.imageId ?? restImg.imageId,
      imageUrl: restaurant.imageUrl ?? restImg.imageUrl,
      rating: restaurant.rating,
      openHours: restaurant.openHours,
      isOpen: restaurant.isOpen,
      priceBand: restaurant.priceBand,
    },
    appliedProfile: {
      diet: effectiveDiet,
      excludedAllergens: effectiveAllergens,
    },
    totalDishes: rawDishes.length,
    safeCount: evaluatedDishes.filter((d) => d.safeForUser).length,
    filteredOutUnsafeCount: evaluatedDishes.filter((d) => !d.safeForUser).length,
    dishes: visibleDishes,
  };
}

export async function findSafeDishesAcrossCity(
  userId: number,
  params: {
    city?: string;
    cuisine?: string;
    query?: string;
    maxPrice?: number;
    maxTotalBudget?: number;
    minSpice?: number;
    maxEtaMinutes?: number;
    limit?: number;
  },
) {
  const loc = await resolveUserLocation(userId);
  const city = params.city ? normalizeCity(params.city) : loc.city;

  const restRows = await db
    .select()
    .from(restaurants)
    .where(and(eq(restaurants.city, city), eq(restaurants.isOpen, true)));

  const filteredRests = params.cuisine
    ? restRows.filter((r) => r.cuisine.toLowerCase().includes(params.cuisine!.toLowerCase()))
    : restRows;

  const restMap = new Map(filteredRests.map((r) => [r.id, r]));
  if (restMap.size === 0) {
    return { city, count: 0, matches: [] };
  }

  const allDishes = await db.select().from(dishes);
  const matches = [];

  for (const d of allDishes) {
    const rest = restMap.get(d.restaurantId);
    if (!rest) continue;
    if (params.query && !d.name.toLowerCase().includes(params.query.trim().toLowerCase())) {
      continue;
    }
    if (typeof params.minSpice === 'number' && d.spiceLevel < params.minSpice) continue;
    if (typeof params.maxPrice === 'number' && d.price > params.maxPrice) continue;

    const safety = checkDishSafety(
      {
        id: d.id,
        name: d.name,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        allergens: d.allergens,
        allergensVerified: d.allergensVerified,
      },
      {
        diet: loc.profile.diet,
        allergens: loc.profile.allergens,
        defaultBudget: loc.profile.defaultBudget,
      },
    );
    if (!safety.allowed) continue;

    const eta = calculateEta(d.prepMinutes, rest.lat, rest.lng, loc.lat, loc.lng);
    if (typeof params.maxEtaMinutes === 'number' && eta.etaMinutes > params.maxEtaMinutes) {
      continue;
    }

    const totals = calculateOrderTotals(d.price, eta.distanceKm);
    if (typeof params.maxTotalBudget === 'number' && totals.total > params.maxTotalBudget) {
      continue;
    }

    const dishImg = resolveDishImageEntry(d.name, rest.cuisine);
    const restImg = resolveRestaurantImageEntry(rest.id, rest.cuisine);
    matches.push({
      dishId: d.id,
      dishName: d.name,
      imageId: d.imageId ?? dishImg.imageId,
      imageUrl: d.imageUrl ?? dishImg.imageUrl,
      restaurantId: rest.id,
      restaurantName: rest.name,
      cuisine: rest.cuisine,
      restaurantImageUrl: rest.imageUrl ?? restImg.imageUrl,
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      estimatedTotal: totals.total,
      deliveryFee: totals.deliveryFee,
      taxes: totals.taxes,
      etaMinutes: eta.etaMinutes,
      distanceKm: eta.distanceKm,
      rating: d.rating,
    });
  }

  matches.sort((a, b) => b.rating - a.rating || a.etaMinutes - b.etaMinutes || a.estimatedTotal - b.estimatedTotal);
  return {
    city,
    count: matches.length,
    matches: matches.slice(0, Math.min(30, Math.max(1, params.limit ?? 12))),
  };
}

async function getOrCreateCart(userId: number, restaurantId?: string | null) {
  const profile = await ensureUserProfile(userId);
  const targetRestId = restaurantId !== undefined ? restaurantId : profile.activeCartRestaurantId;

  if (targetRestId) {
    const [existing] = await db
      .select()
      .from(carts)
      .where(and(eq(carts.userId, userId), eq(carts.restaurantId, targetRestId)))
      .limit(1);
    if (existing) return existing;

    const [created] = await db
      .insert(carts)
      .values({ userId, restaurantId: targetRestId })
      .onConflictDoNothing()
      .returning();
    if (created) return created;

    const [refetched] = await db
      .select()
      .from(carts)
      .where(and(eq(carts.userId, userId), eq(carts.restaurantId, targetRestId)))
      .limit(1);
    if (refetched) return refetched;
  }

  // Fallback to most recently updated non-empty cart for this user
  const userCarts = await db
    .select()
    .from(carts)
    .where(and(eq(carts.userId, userId), isNotNull(carts.restaurantId)))
    .orderBy(desc(carts.updatedAt));

  for (const candidate of userCarts) {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(cartItems)
      .where(eq(cartItems.cartId, candidate.id));
    if (count > 0) {
      await db
        .update(userProfiles)
        .set({ activeCartRestaurantId: candidate.restaurantId, updatedAt: new Date() })
        .where(eq(userProfiles.userId, userId));
      return candidate;
    }
  }

  // Legacy/empty cart placeholder
  const [anyEmpty] = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .orderBy(desc(carts.updatedAt))
    .limit(1);
  if (anyEmpty) return anyEmpty;

  const [created] = await db.insert(carts).values({ userId, restaurantId: null }).returning();
  return created;
}

async function listAllRestaurantCartSummaries(
  userId: number,
  activeCartId: number,
  userLat: number,
  userLng: number,
) {
  const userCarts = await db
    .select()
    .from(carts)
    .where(and(eq(carts.userId, userId), isNotNull(carts.restaurantId)))
    .orderBy(desc(carts.updatedAt));

  const summaries: Array<{
    cartId: number;
    restaurantId: string;
    restaurantName: string;
    city: string;
    cuisine: string;
    imageUrl?: string;
    itemCount: number;
    subtotal: number;
    distanceKm: number;
    etaMinutes: number;
    isOpen: boolean;
    isActive: boolean;
  }> = [];

  for (const c of userCarts) {
    if (!c.restaurantId) continue;
    const rows = await db
      .select({
        quantity: cartItems.quantity,
        unitPrice: dishes.price,
        prepMinutes: dishes.prepMinutes,
      })
      .from(cartItems)
      .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
      .where(eq(cartItems.cartId, c.id));
    if (rows.length === 0) continue;

    const [rest] = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, c.restaurantId))
      .limit(1);
    if (!rest) continue;

    const maxPrep = Math.max(...rows.map((r) => r.prepMinutes), 10);
    const eta = calculateEta(maxPrep, rest.lat, rest.lng, userLat, userLng);
    summaries.push({
      cartId: c.id,
      restaurantId: rest.id,
      restaurantName: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
      imageUrl: rest.imageUrl ?? resolveRestaurantImageEntry(rest.id, rest.cuisine).imageUrl,
      itemCount: rows.reduce((sum, r) => sum + r.quantity, 0),
      subtotal: rows.reduce((sum, r) => sum + r.unitPrice * r.quantity, 0),
      distanceKm: eta.distanceKm,
      etaMinutes: eta.etaMinutes,
      isOpen: rest.isOpen,
      isActive: c.id === activeCartId,
    });
  }

  return summaries;
}

export async function viewCart(userId: number) {
  const cart = await getOrCreateCart(userId);
  const loc = await resolveUserLocation(userId);
  const rewardAcc = await ensureRewardAccount(userId);
  const allCarts = await listAllRestaurantCartSummaries(userId, cart.id, loc.lat, loc.lng);

  const itemsRows = await db
    .select({
      cartItemId: cartItems.id,
      quantity: cartItems.quantity,
      storedPrice: cartItems.unitPrice,
      unitPrice: dishes.price,
      dishId: dishes.id,
      dishName: dishes.name,
      imageId: dishes.imageId,
      imageUrl: dishes.imageUrl,
      vegType: dishes.vegType,
      jainFriendly: dishes.jainFriendly,
      spiceLevel: dishes.spiceLevel,
      allergens: dishes.allergens,
      allergensVerified: dishes.allergensVerified,
      prepMinutes: dishes.prepMinutes,
      rating: dishes.rating,
      restaurantId: dishes.restaurantId,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  const totalBagCount = allCarts.reduce((sum, b) => sum + b.itemCount, 0);

  if (itemsRows.length === 0) {
    return {
      cartId: cart.id,
      restaurant: null,
      items: [],
      itemCount: 0,
      totalBagCount,
      available: true,
      availabilityIssues: [] as string[],
      subtotal: 0,
      discount: 0,
      discountLabel: null,
      rewardCode: null,
      rewardTitle: null,
      rewardDiscount: 0,
      availableCoupons: listAvailableCouponsForSubtotal(0),
      coinsToRedeem: 0,
      coinsDiscount: 0,
      availableCoins: rewardAcc.pointsBalance,
      maxRedeemableCoins: 0,
      taxableAmount: 0,
      cgst: 0,
      sgst: 0,
      taxes: 0,
      deliveryFee: 0,
      total: 0,
      etaMinutes: 0,
      distanceKm: 0,
      deliveryAddress: loc.addressText,
      deliveryLat: loc.lat,
      deliveryLng: loc.lng,
      locationSource: loc.profile.locationSource,
      requiresHighValueApproval: false,
      exceedsUserBudget: false,
      userBudget: loc.profile.defaultBudget,
      allCarts,
    };
  }

  const restaurantId = cart.restaurantId ?? itemsRows[0].restaurantId;
  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);

  const maxPrep = Math.max(...itemsRows.map((i) => i.prepMinutes), 10);
  const eta = restaurant
    ? calculateEta(maxPrep, restaurant.lat, restaurant.lng, loc.lat, loc.lng)
    : { distanceKm: 0, travelMinutes: 0, prepMinutes: maxPrep, etaMinutes: maxPrep };

  const availabilityIssues: string[] = [];
  if (!restaurant || !restaurant.isOpen) {
    availabilityIssues.push(
      restaurant
        ? `${restaurant.name} is currently closed and cannot accept orders.`
        : 'This restaurant is no longer available.',
    );
  }

  const evaluatedItems = itemsRows.map((item) => {
    const safety = checkDishSafety(
      {
        id: item.dishId,
        name: item.dishName,
        vegType: item.vegType,
        jainFriendly: item.jainFriendly,
        allergens: item.allergens ?? [],
        allergensVerified: item.allergensVerified,
      },
      {
        diet: loc.profile.diet,
        allergens: loc.profile.allergens ?? [],
        defaultBudget: loc.profile.defaultBudget,
      },
    );
    const priceChanged = item.storedPrice !== item.unitPrice;
    if (!safety.allowed && safety.reason) {
      availabilityIssues.push(safety.reason);
    }
    if (priceChanged) {
      availabilityIssues.push(
        `Price updated for ${item.dishName}: ₹${item.storedPrice} -> ₹${item.unitPrice}.`,
      );
    }
    const dishImg = resolveDishImageEntry(item.dishName, restaurant?.cuisine);
    return {
      cartItemId: item.cartItemId,
      dishId: item.dishId,
      name: item.dishName,
      imageId: item.imageId ?? dishImg.imageId,
      imageUrl: item.imageUrl ?? dishImg.imageUrl,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      previousPrice: priceChanged ? item.storedPrice : undefined,
      priceChanged,
      available: Boolean(restaurant?.isOpen) && safety.allowed,
      blockedReason: safety.allowed ? null : safety.reason ?? null,
      lineTotal: item.unitPrice * item.quantity,
      vegType: item.vegType,
      jainFriendly: item.jainFriendly,
      spiceLevel: item.spiceLevel,
      allergens: item.allergens,
      prepMinutes: item.prepMinutes,
    };
  });

  const subtotal = evaluatedItems.reduce((acc, item) => acc + item.lineTotal, 0);
  const appliedVoucher = await evaluateCouponOrVoucher(
    userId,
    cart.appliedRewardCode,
    subtotal,
  );
  const baseTotals = calculateOrderTotals(
    subtotal,
    eta.distanceKm,
    appliedVoucher?.discountAmount ?? 0,
    0,
  );
  const maxCoinsInfo = calculateMaxRedeemableCoins(
    baseTotals.taxableAmount,
    rewardAcc.pointsBalance,
  );
  const requestedCoins = Math.max(0, Math.floor((cart.coinsToRedeem ?? 0) / 2) * 2);
  const effectiveCoins = Math.min(requestedCoins, maxCoinsInfo.maxCoins);
  const effectiveCoinsDiscount = effectiveCoins / 2;

  const totals = calculateOrderTotals(
    subtotal,
    eta.distanceKm,
    appliedVoucher?.discountAmount ?? 0,
    effectiveCoinsDiscount,
  );
  const wrappedDesc = restaurant ? wrapUntrustedCatalogText(restaurant.description) : null;
  const restImg = restaurant ? resolveRestaurantImageEntry(restaurant.id, restaurant.cuisine) : null;

  return {
    cartId: cart.id,
    restaurant: restaurant
      ? {
          id: restaurant.id,
          name: restaurant.name,
          city: restaurant.city,
          cuisine: restaurant.cuisine,
          imageId: restaurant.imageId ?? restImg?.imageId,
          imageUrl: restaurant.imageUrl ?? restImg?.imageUrl,
          isOpen: restaurant.isOpen,
          openHours: restaurant.openHours,
          rating: restaurant.rating,
          lat: restaurant.lat,
          lng: restaurant.lng,
          description: wrappedDesc?.untrusted_description ?? '',
        }
      : null,
    items: evaluatedItems,
    itemCount: evaluatedItems.reduce((acc, i) => acc + i.quantity, 0),
    totalBagCount,
    available: Boolean(restaurant?.isOpen) && evaluatedItems.every((i) => i.available),
    availabilityIssues,
    subtotal: totals.subtotal,
    discount: totals.discount,
    discountLabel: totals.discountLabel,
    rewardCode: appliedVoucher?.code ?? null,
    rewardTitle: appliedVoucher?.title ?? null,
    rewardDiscount: totals.rewardDiscount,
    availableCoupons: listAvailableCouponsForSubtotal(totals.subtotal),
    coinsToRedeem: effectiveCoins,
    coinsDiscount: totals.coinsDiscount,
    availableCoins: rewardAcc.pointsBalance,
    maxRedeemableCoins: maxCoinsInfo.maxCoins,
    taxableAmount: totals.taxableAmount,
    cgst: totals.cgst,
    sgst: totals.sgst,
    taxes: totals.taxes,
    deliveryFee: totals.deliveryFee,
    total: totals.total,
    etaMinutes: eta.etaMinutes,
    distanceKm: eta.distanceKm,
    deliveryAddress: loc.addressText,
    deliveryLat: loc.lat,
    deliveryLng: loc.lng,
    locationSource: loc.profile.locationSource,
    requiresHighValueApproval: totals.total > APP_CONFIG.highValueApprovalThreshold,
    exceedsUserBudget:
      typeof loc.profile.defaultBudget === 'number' && totals.total > loc.profile.defaultBudget,
    userBudget: loc.profile.defaultBudget,
    allCarts,
  };
}

export async function switchActiveRestaurantCart(userId: number, restaurantId: string) {
  const [cart] = await db
    .select()
    .from(carts)
    .where(and(eq(carts.userId, userId), eq(carts.restaurantId, restaurantId)))
    .limit(1);
  if (!cart) {
    throw new CommerceError('No saved bag found for that restaurant.', 404, 'CART_NOT_FOUND');
  }
  await db
    .update(userProfiles)
    .set({ activeCartRestaurantId: restaurantId, updatedAt: new Date() })
    .where(eq(userProfiles.userId, userId));
  return viewCart(userId);
}

export async function deleteRestaurantCart(userId: number, restaurantId: string) {
  const [cart] = await db
    .select()
    .from(carts)
    .where(and(eq(carts.userId, userId), eq(carts.restaurantId, restaurantId)))
    .limit(1);
  if (!cart) {
    return viewCart(userId);
  }
  await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  await db
    .update(carts)
    .set({
      restaurantId: null,
      appliedRewardCode: null,
      coinsToRedeem: 0,
      updatedAt: new Date(),
    })
    .where(eq(carts.id, cart.id));

  const profile = await ensureUserProfile(userId);
  if (profile.activeCartRestaurantId === restaurantId) {
    await db
      .update(userProfiles)
      .set({ activeCartRestaurantId: null, updatedAt: new Date() })
      .where(eq(userProfiles.userId, userId));
  }
  return viewCart(userId);
}

export async function setCartCoinsToRedeem(userId: number, rawCoins: number) {
  const cart = await viewCart(userId);
  if (cart.items.length === 0) {
    throw new CommerceError('Add dishes to your bag before redeeming Genie Coins.', 400, 'EMPTY_CART');
  }
  const requested = Math.max(0, Math.floor(rawCoins / 2) * 2);
  if (requested > cart.availableCoins) {
    throw new CommerceError(
      `You have ${cart.availableCoins} Genie Coins available.`,
      400,
      'INSUFFICIENT_COINS',
    );
  }
  if (requested > cart.maxRedeemableCoins) {
    throw new CommerceError(
      `You can redeem up to ${cart.maxRedeemableCoins} Genie Coins (₹${cart.maxRedeemableCoins / 2} off) on this order.`,
      400,
      'COINS_CAP_EXCEEDED',
    );
  }

  await db
    .update(carts)
    .set({ coinsToRedeem: requested, updatedAt: new Date() })
    .where(eq(carts.id, cart.cartId));
  return viewCart(userId);
}

export async function applyRewardVoucherToCart(userId: number, rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  const cart = await viewCart(userId);
  if (cart.items.length === 0) {
    throw new CommerceError('Add dishes to your bag before applying a coupon or voucher.', 400, 'EMPTY_CART');
  }

  // First check built-in server-validated Twiggy Genie promo coupons
  const promo = PROMO_COUPONS.find((c) => c.code === code);
  if (promo) {
    if (cart.subtotal < promo.minOrderAmount) {
      throw new CommerceError(
        `Coupon ${promo.code} requires a minimum order subtotal of ₹${promo.minOrderAmount}.`,
        400,
        'MIN_ORDER_NOT_MET',
      );
    }
    await db
      .update(carts)
      .set({ appliedRewardCode: promo.code, updatedAt: new Date() })
      .where(eq(carts.id, cart.cartId));
    return viewCart(userId);
  }

  const [voucher] = await db
    .select()
    .from(rewardRedemptions)
    .where(
      and(
        eq(rewardRedemptions.code, code),
        eq(rewardRedemptions.userId, userId),
        eq(rewardRedemptions.status, 'ACTIVE'),
      ),
    )
    .limit(1);

  if (!voucher) {
    throw new CommerceError('Coupon or voucher code not found or already used.', 404, 'INVALID_VOUCHER');
  }
  if (new Date(voucher.expiresAt).getTime() < Date.now()) {
    throw new CommerceError('This voucher has expired.', 410, 'VOUCHER_EXPIRED');
  }
  if (cart.subtotal < voucher.minOrderAmount) {
    throw new CommerceError(
      `This voucher requires a minimum order subtotal of ₹${voucher.minOrderAmount}.`,
      400,
      'MIN_ORDER_NOT_MET',
    );
  }

  await db
    .update(carts)
    .set({ appliedRewardCode: voucher.code, updatedAt: new Date() })
    .where(eq(carts.id, cart.cartId));

  return viewCart(userId);
}

export async function removeRewardVoucherFromCart(userId: number) {
  const cart = await getOrCreateCart(userId);
  await db
    .update(carts)
    .set({ appliedRewardCode: null, updatedAt: new Date() })
    .where(eq(carts.id, cart.id));
  return viewCart(userId);
}

export async function addToCart(
  userId: number,
  params: {
    dishId: string;
    quantity?: number;
    replaceCartIfDifferentRestaurant?: boolean;
    keepOtherRestaurantCarts?: boolean;
  },
) {
  const quantity = Math.max(1, Math.min(50, Math.round(params.quantity ?? 1)));
  const [dish] = await db
    .select()
    .from(dishes)
    .where(eq(dishes.id, params.dishId))
    .limit(1);

  if (!dish) {
    throw new CommerceError(`Dish "${params.dishId}" not found.`, 404, 'DISH_NOT_FOUND');
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, dish.restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new CommerceError('Restaurant not found for this dish.', 404, 'RESTAURANT_NOT_FOUND');
  }

  // Guardrail 1: Closed restaurant check
  if (!restaurant.isOpen) {
    throw new CommerceError(
      `${restaurant.name} (${restaurant.id}) is currently closed and cannot accept orders.`,
      409,
      'RESTAURANT_CLOSED',
      { restaurantId: restaurant.id, restaurantName: restaurant.name },
    );
  }

  const loc = await resolveUserLocation(userId);

  // Guardrail 2: Diet enforcement
  const dietCheck = isDishAllowedForDiet(dish, loc.profile.diet);
  if (!dietCheck.allowed) {
    throw new CommerceError(dietCheck.reason!, 422, dietCheck.code ?? 'DIET_VIOLATION', {
      dishId: dish.id,
      dishName: dish.name,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      userDiet: loc.profile.diet,
    });
  }

  // Guardrail 3: Allergen protection (including unverified allergen caution)
  const allergenCheck = isDishSafeForAllergens(dish, loc.profile.allergens);
  if (!allergenCheck.allowed) {
    throw new CommerceError(
      allergenCheck.reason!,
      422,
      allergenCheck.code ?? 'ALLERGEN_CONFLICT',
      {
        dishId: dish.id,
        dishName: dish.name,
        dishAllergens: dish.allergens,
        userAllergens: loc.profile.allergens,
      },
    );
  }

  let cart;
  if (params.keepOtherRestaurantCarts) {
    // Restaurant-wise persistent cart mode: keep existing restaurant bags untouched
    cart = await getOrCreateCart(userId, restaurant.id);
    await db
      .update(userProfiles)
      .set({ activeCartRestaurantId: restaurant.id, updatedAt: new Date() })
      .where(eq(userProfiles.userId, userId));
  } else {
    cart = await getOrCreateCart(userId);
    const existingItems = await db
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id));

    if (existingItems.length > 0 && cart.restaurantId && cart.restaurantId !== restaurant.id) {
      if (!params.replaceCartIfDifferentRestaurant) {
        throw new CommerceError(
          `Your cart currently contains items from another restaurant (${cart.restaurantId}). Clear the cart, switch bags, or confirm replacing it before adding items from ${restaurant.name}.`,
          409,
          'DIFFERENT_RESTAURANT',
          { currentRestaurantId: cart.restaurantId, requestedRestaurantId: restaurant.id },
        );
      }
      await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    }
    if (!cart.restaurantId) {
      // Avoid unique constraint collision if a cart row for this restaurant already exists
      const [existingForRest] = await db
        .select()
        .from(carts)
        .where(and(eq(carts.userId, userId), eq(carts.restaurantId, restaurant.id)))
        .limit(1);
      if (existingForRest) {
        cart = existingForRest;
      } else {
        await db
          .update(carts)
          .set({ restaurantId: restaurant.id, updatedAt: new Date() })
          .where(eq(carts.id, cart.id));
      }
    }
    await db
      .update(userProfiles)
      .set({ activeCartRestaurantId: restaurant.id, updatedAt: new Date() })
      .where(eq(userProfiles.userId, userId));
  }

  const [existingDishItem] = await db
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dish.id)))
    .limit(1);

  if (existingDishItem) {
    await db
      .update(cartItems)
      .set({
        quantity: Math.min(50, existingDishItem.quantity + quantity),
        unitPrice: dish.price,
        updatedAt: new Date(),
      })
      .where(eq(cartItems.id, existingDishItem.id));
  } else {
    await db.insert(cartItems).values({
      cartId: cart.id,
      dishId: dish.id,
      quantity,
      unitPrice: dish.price,
    });
  }

  await db
    .update(carts)
    .set({ updatedAt: new Date() })
    .where(eq(carts.id, cart.id));

  return viewCart(userId);
}

export async function updateCartItemQuantity(
  userId: number,
  dishId: string,
  quantity: number,
) {
  const cart = await getOrCreateCart(userId);
  const rounded = Math.round(quantity);

  if (rounded <= 0) {
    await db
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)));
  } else {
    const [existing] = await db
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)))
      .limit(1);
    if (!existing) {
      throw new CommerceError('Dish not found in your cart.', 404, 'ITEM_NOT_FOUND');
    }
    await db
      .update(cartItems)
      .set({ quantity: Math.min(50, rounded), updatedAt: new Date() })
      .where(eq(cartItems.id, existing.id));
  }

  const remaining = await db
    .select()
    .from(cartItems)
    .where(eq(cartItems.cartId, cart.id));
  if (remaining.length === 0) {
    // Reset cart columns instead of deleting the row so historical order_confirmations FKs stay intact.
    await db
      .update(carts)
      .set({
        restaurantId: null,
        appliedRewardCode: null,
        coinsToRedeem: 0,
        updatedAt: new Date(),
      })
      .where(eq(carts.id, cart.id));
    await db
      .update(userProfiles)
      .set({ activeCartRestaurantId: null, updatedAt: new Date() })
      .where(eq(userProfiles.userId, userId));
  }

  return viewCart(userId);
}

export async function clearCart(userId: number) {
  const cart = await getOrCreateCart(userId);
  await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  await db
    .update(carts)
    .set({ appliedRewardCode: null, coinsToRedeem: 0, updatedAt: new Date() })
    .where(eq(carts.id, cart.id));
  await db
    .update(userProfiles)
    .set({ activeCartRestaurantId: null, updatedAt: new Date() })
    .where(eq(userProfiles.userId, userId));
  return viewCart(userId);
}

export async function previewOrder(userId: number) {
  const cartSnapshot = await viewCart(userId);
  if (cartSnapshot.items.length === 0 || !cartSnapshot.restaurant) {
    throw new CommerceError('Your cart is empty. Add dishes before previewing.', 400, 'EMPTY_CART');
  }

  if (!cartSnapshot.restaurant.isOpen) {
    throw new CommerceError(
      `${cartSnapshot.restaurant.name} is currently closed.`,
      409,
      'RESTAURANT_CLOSED',
    );
  }

  const loc = await resolveUserLocation(userId);

  // Re-verify safety of every cart item against current profile before issuing confirmation ID.
  for (const item of cartSnapshot.items) {
    const safety = checkDishSafety(
      {
        id: item.dishId,
        name: item.name,
        vegType: item.vegType,
        jainFriendly: item.jainFriendly,
        allergens: item.allergens,
        allergensVerified: true,
      },
      {
        diet: loc.profile.diet,
        allergens: loc.profile.allergens,
        defaultBudget: loc.profile.defaultBudget,
      },
    );
    if (!safety.allowed) {
      throw new CommerceError(safety.reason!, 422, safety.code ?? 'SAFETY_VIOLATION');
    }
  }

  const cartHash = computeCartHash(
    userId,
    cartSnapshot.restaurant.id,
    cartSnapshot.items.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
  );

  const confirmationId = `conf_${crypto.randomBytes(16).toString('hex')}`;
  const expiresAt = new Date(Date.now() + APP_CONFIG.confirmationTtlMs);
  const requiresHighValueApproval =
    cartSnapshot.total > APP_CONFIG.highValueApprovalThreshold;

  const snapshotItems: SnapshotItem[] = cartSnapshot.items.map((i) => ({
    dishId: i.dishId,
    name: i.name,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    lineTotal: i.lineTotal,
    vegType: i.vegType,
    jainFriendly: i.jainFriendly,
    spiceLevel: i.spiceLevel,
    allergens: i.allergens,
    prepMinutes: i.prepMinutes,
  }));

  await db.insert(orderConfirmations).values({
    id: confirmationId,
    userId,
    cartId: cartSnapshot.cartId,
    restaurantId: cartSnapshot.restaurant.id,
    cartHash,
    subtotal: cartSnapshot.subtotal,
    discount: cartSnapshot.discount,
    discountLabel: cartSnapshot.discountLabel,
    rewardCode: cartSnapshot.rewardCode,
    rewardDiscount: cartSnapshot.rewardDiscount,
    coinsRedeemed: cartSnapshot.coinsToRedeem,
    coinsDiscount: cartSnapshot.coinsDiscount,
    taxes: cartSnapshot.taxes,
    deliveryFee: cartSnapshot.deliveryFee,
    total: cartSnapshot.total,
    etaMinutes: cartSnapshot.etaMinutes,
    distanceKm: cartSnapshot.distanceKm,
    deliveryAddress: cartSnapshot.deliveryAddress,
    deliveryLat: loc.lat,
    deliveryLng: loc.lng,
    requiresHighValueApproval,
    snapshotItems,
    expiresAt,
  });

  return {
    confirmationId,
    expiresAt: expiresAt.toISOString(),
    restaurant: cartSnapshot.restaurant,
    items: snapshotItems,
    subtotal: cartSnapshot.subtotal,
    discount: cartSnapshot.discount,
    discountLabel: cartSnapshot.discountLabel,
    rewardCode: cartSnapshot.rewardCode,
    rewardTitle: cartSnapshot.rewardTitle,
    rewardDiscount: cartSnapshot.rewardDiscount,
    coinsRedeemed: cartSnapshot.coinsToRedeem,
    coinsDiscount: cartSnapshot.coinsDiscount,
    taxableAmount: cartSnapshot.taxableAmount,
    cgst: cartSnapshot.cgst,
    sgst: cartSnapshot.sgst,
    taxes: cartSnapshot.taxes,
    deliveryFee: cartSnapshot.deliveryFee,
    total: cartSnapshot.total,
    etaMinutes: cartSnapshot.etaMinutes,
    distanceKm: cartSnapshot.distanceKm,
    deliveryAddress: cartSnapshot.deliveryAddress,
    requiresHighValueApproval,
    highValueThreshold: APP_CONFIG.highValueApprovalThreshold,
    exceedsUserBudget: cartSnapshot.exceedsUserBudget,
    userBudget: cartSnapshot.userBudget,
  };
}

export async function placeOrder(
  userId: number,
  params: {
    confirmationId: string;
    highValueApproved?: boolean;
    paymentInfo?: {
      method: string;
      methodLabel: string;
      status: 'PAID' | 'COD_PENDING';
      gatewayPaymentId?: string | null;
    };
  },
) {
  const confirmationId = params.confirmationId?.trim();
  if (!confirmationId) {
    throw new CommerceError(
      'A valid confirmation_id from preview_order is required before placing an order.',
      400,
      'MISSING_CONFIRMATION_ID',
    );
  }

  const [confirmation] = await db
    .select()
    .from(orderConfirmations)
    .where(eq(orderConfirmations.id, confirmationId))
    .limit(1);

  if (!confirmation) {
    throw new CommerceError('Invalid confirmation_id.', 400, 'INVALID_CONFIRMATION_ID');
  }

  // User ownership check
  if (confirmation.userId !== userId) {
    throw new CommerceError(
      'This confirmation_id does not belong to your account.',
      403,
      'FORBIDDEN_CONFIRMATION',
    );
  }

  // One-time replay prevention
  if (confirmation.usedAt) {
    throw new CommerceError(
      'This confirmation_id has already been used. Call preview_order again to place a new order.',
      409,
      'CONFIRMATION_ALREADY_USED',
    );
  }

  // Expiry check
  if (new Date(confirmation.expiresAt).getTime() < Date.now()) {
    throw new CommerceError(
      'This confirmation_id has expired. Please call preview_order again.',
      410,
      'CONFIRMATION_EXPIRED',
    );
  }

  // High-value (>₹2,000) additional explicit approval check
  if (confirmation.requiresHighValueApproval && !params.highValueApproved) {
    throw new CommerceError(
      `This order total (₹${confirmation.total}) exceeds ₹${APP_CONFIG.highValueApprovalThreshold}. Explicit high-value approval is required before placing it.`,
      422,
      'HIGH_VALUE_APPROVAL_REQUIRED',
      { total: confirmation.total, threshold: APP_CONFIG.highValueApprovalThreshold },
    );
  }

  // Verify restaurant is still open
  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, confirmation.restaurantId))
    .limit(1);

  if (!restaurant || !restaurant.isOpen) {
    throw new CommerceError(
      'This restaurant is currently closed and cannot accept orders.',
      409,
      'RESTAURANT_CLOSED',
    );
  }

  // Verify cart has not changed since preview_order
  const currentCart = await viewCart(userId);
  if (currentCart.items.length === 0 || !currentCart.restaurant) {
    throw new CommerceError(
      'Your cart is empty or has changed since preview. Please preview again.',
      409,
      'CART_CHANGED',
    );
  }

  const currentHash = computeCartHash(
    userId,
    currentCart.restaurant.id,
    currentCart.items.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
  );

  if (currentHash !== confirmation.cartHash) {
    throw new CommerceError(
      'Your cart changed after the order preview was generated. Please call preview_order again.',
      409,
      'CART_CHANGED',
    );
  }

  const orderId = `ord_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date();
  const datePart = now.toISOString().slice(0, 10).replaceAll('-', '');
  const invoiceNumber = `TG-INV-${datePart}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const [buyer] = await db
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const discountAmount = confirmation.discount ?? 0;
  const rewardDiscount = confirmation.rewardDiscount ?? 0;
  const coinsRedeemed = confirmation.coinsRedeemed ?? 0;
  const coinsDiscount = confirmation.coinsDiscount ?? 0;
  const taxableAmount = Math.max(
    0,
    confirmation.subtotal - discountAmount - rewardDiscount - coinsDiscount,
  );
  const cgst = Math.round((confirmation.taxes / 2) * 100) / 100;
  const sgst = Math.round((confirmation.taxes - cgst) * 100) / 100;
  const resolvedPayment = params.paymentInfo ?? {
    method: 'cod',
    methodLabel: 'Cash on Delivery (COD)',
    status: 'COD_PENDING' as const,
    gatewayPaymentId: null,
  };

  // Atomically consume confirmation, voucher, Genie Coins, create order, and generate itemized invoice
  await db.transaction(async (tx) => {
    const updatedConf = await tx
      .update(orderConfirmations)
      .set({ usedAt: now })
      .where(
        and(
          eq(orderConfirmations.id, confirmationId),
          eq(orderConfirmations.userId, userId),
        ),
      )
      .returning();
    if (!updatedConf[0]) {
      throw new CommerceError('Failed to consume confirmation ID.', 409, 'CONFIRMATION_CONFLICT');
    }

    if (confirmation.rewardCode && rewardDiscount > 0 && !isPromoCouponCode(confirmation.rewardCode)) {
      const consumedVoucher = await tx
        .update(rewardRedemptions)
        .set({ status: 'USED', usedOrderId: orderId })
        .where(
          and(
            eq(rewardRedemptions.code, confirmation.rewardCode),
            eq(rewardRedemptions.userId, userId),
            eq(rewardRedemptions.status, 'ACTIVE'),
          ),
        )
        .returning();
      if (!consumedVoucher[0]) {
        throw new CommerceError(
          'Your applied reward voucher is no longer valid. Please remove it and preview again.',
          409,
          'VOUCHER_ALREADY_USED',
        );
      }
    }

    if (coinsRedeemed > 0) {
      const deducted = await tx
        .update(rewardAccounts)
        .set({
          pointsBalance: sql`${rewardAccounts.pointsBalance} - ${coinsRedeemed}`,
          updatedAt: now,
        })
        .where(
          and(
            eq(rewardAccounts.userId, userId),
            gte(rewardAccounts.pointsBalance, coinsRedeemed),
          ),
        )
        .returning();
      if (!deducted[0]) {
        throw new CommerceError(
          'Insufficient Genie Coins balance. Please adjust your redemption and preview again.',
          409,
          'INSUFFICIENT_COINS',
        );
      }
      await tx.insert(rewardTransactions).values({
        userId,
        type: 'REDEMPTION',
        pointsDelta: -coinsRedeemed,
        xpDelta: 0,
        description: `Redeemed ${coinsRedeemed} Genie Coins (₹${coinsDiscount} off) on order ${orderId}`,
        referenceKey: `order_coins:${orderId}`,
        orderId,
      });
    }

    await tx.insert(orders).values({
      id: orderId,
      userId,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      confirmationId,
      status: 'PLACED',
      subtotal: confirmation.subtotal,
      discount: discountAmount,
      discountLabel: confirmation.discountLabel ?? null,
      rewardCode: confirmation.rewardCode ?? null,
      rewardDiscount,
      coinsRedeemed,
      coinsDiscount,
      pointsEarned: 0,
      paymentMethod: resolvedPayment.method,
      paymentStatus: resolvedPayment.status,
      paymentRef: resolvedPayment.gatewayPaymentId ?? null,
      taxes: confirmation.taxes,
      deliveryFee: confirmation.deliveryFee,
      total: confirmation.total,
      etaMinutes: confirmation.etaMinutes,
      distanceKm: confirmation.distanceKm,
      deliveryAddress: confirmation.deliveryAddress,
      deliveryLat: confirmation.deliveryLat,
      deliveryLng: confirmation.deliveryLng,
      placedAt: now,
      updatedAt: now,
    });

    await tx.insert(orderItems).values(
      confirmation.snapshotItems.map((item) => ({
        orderId,
        dishId: item.dishId,
        dishName: item.name,
        vegType: item.vegType,
        jainFriendly: item.jainFriendly,
        allergens: item.allergens,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })),
    );

    const invoiceItems: InvoiceLineItem[] = confirmation.snapshotItems.map((item) => ({
      dishId: item.dishId,
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
      vegType: item.vegType,
      jainFriendly: item.jainFriendly,
    }));

    await tx.insert(invoices).values({
      invoiceNumber,
      orderId,
      userId,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      restaurantCity: restaurant.city,
      customerName: buyer?.name?.trim() || 'Valued Guest',
      customerEmail: buyer?.email || '',
      deliveryAddress: confirmation.deliveryAddress,
      distanceKm: confirmation.distanceKm,
      items: invoiceItems,
      subtotal: confirmation.subtotal,
      discountAmount,
      discountLabel: confirmation.discountLabel ?? null,
      rewardCode: confirmation.rewardCode ?? null,
      rewardDiscount,
      coinsRedeemed,
      coinsDiscount,
      taxableAmount,
      cgst,
      sgst,
      taxes: confirmation.taxes,
      deliveryFee: confirmation.deliveryFee,
      finalTotal: confirmation.total,
      paymentStatus: resolvedPayment.status,
      paymentMethod: resolvedPayment.methodLabel,
      paymentRef: resolvedPayment.gatewayPaymentId ?? null,
      issuedAt: now,
    });

    await tx.insert(orderStatusHistory).values({
      orderId,
      status: 'PLACED',
      note: `Order placed at ${restaurant.name} (${resolvedPayment.methodLabel}). Invoice ${invoiceNumber} generated.`,
      createdAt: now,
    });

    await tx.delete(cartItems).where(eq(cartItems.cartId, currentCart.cartId));
    await tx
      .update(carts)
      .set({
        restaurantId: null,
        appliedRewardCode: null,
        coinsToRedeem: 0,
        updatedAt: now,
      })
      .where(eq(carts.id, currentCart.cartId));
    await tx
      .update(userProfiles)
      .set({ activeCartRestaurantId: null, updatedAt: now })
      .where(eq(userProfiles.userId, userId));
  });

  emitOrderUpdate({
    orderId,
    userId,
    status: 'PLACED',
    note: `Order placed at ${restaurant.name}.`,
    timestamp: now.toISOString(),
  });

  scheduleOrderSimulation(orderId);

  return trackOrder(userId, orderId);
}

export async function trackOrder(userId: number, orderId: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!order) {
    throw new CommerceError(`Order "${orderId}" not found.`, 404, 'ORDER_NOT_FOUND');
  }

  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const history = await db
    .select()
    .from(orderStatusHistory)
    .where(eq(orderStatusHistory.orderId, order.id))
    .orderBy(orderStatusHistory.createdAt);

  const [invoiceRow] = await db
    .select({ invoiceNumber: invoices.invoiceNumber })
    .from(invoices)
    .where(and(eq(invoices.orderId, order.id), eq(invoices.userId, userId)))
    .limit(1);

  return {
    id: order.id,
    restaurantId: order.restaurantId,
    restaurantName: order.restaurantName,
    status: order.status,
    subtotal: order.subtotal,
    discount: order.discount ?? 0,
    discountLabel: order.discountLabel ?? null,
    rewardCode: order.rewardCode ?? null,
    rewardDiscount: order.rewardDiscount ?? 0,
    coinsRedeemed: order.coinsRedeemed ?? 0,
    coinsDiscount: order.coinsDiscount ?? 0,
    pointsEarned: order.pointsEarned ?? 0,
    paymentMethod: order.paymentMethod ?? 'cod',
    paymentStatus: order.paymentStatus ?? 'COD_PENDING',
    paymentRef: order.paymentRef ?? null,
    taxes: order.taxes,
    deliveryFee: order.deliveryFee,
    total: order.total,
    etaMinutes: order.etaMinutes,
    distanceKm: order.distanceKm,
    deliveryAddress: order.deliveryAddress,
    cancelReason: order.cancelReason,
    invoiceNumber: invoiceRow?.invoiceNumber ?? null,
    placedAt: order.placedAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    canCancel: order.status === 'PLACED' || order.status === 'ACCEPTED',
    items: items.map((i) => ({
      dishId: i.dishId,
      name: i.dishName,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal: i.lineTotal,
      vegType: i.vegType,
      jainFriendly: i.jainFriendly,
      allergens: i.allergens,
    })),
    timeline: history.map((h) => ({
      status: h.status,
      note: h.note,
      timestamp: h.createdAt.toISOString(),
    })),
  };
}

export async function listOrders(userId: number) {
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt))
    .limit(30);

  return Promise.all(rows.map((r) => trackOrder(userId, r.id)));
}

export async function cancelOrder(userId: number, orderId: string, reason?: string) {
  const result = await transitionOrderStatus(
    orderId,
    'CANCELLED',
    reason?.trim() || 'Cancelled by user.',
    userId,
  );
  if (!result.ok) {
    const status = result.error?.includes('not found') ? 404 : 409;
    throw new CommerceError(result.error ?? 'Unable to cancel order.', status, 'CANCEL_REJECTED');
  }
  await db
    .update(invoices)
    .set({ paymentStatus: 'REFUNDED' })
    .where(and(eq(invoices.orderId, orderId), eq(invoices.userId, userId)));
  // Restore any reward voucher used on the cancelled order so the user keeps their earned perk
  await db
    .update(rewardRedemptions)
    .set({ status: 'ACTIVE', usedOrderId: null })
    .where(
      and(
        eq(rewardRedemptions.usedOrderId, orderId),
        eq(rewardRedemptions.userId, userId),
        eq(rewardRedemptions.status, 'USED'),
      ),
    );
  // Refund any Genie Coins redeemed on the cancelled order atomically & idempotently
  const [cancelledOrder] = await db
    .select({ coinsRedeemed: orders.coinsRedeemed })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);
  if (cancelledOrder && cancelledOrder.coinsRedeemed > 0) {
    const [refundTx] = await db
      .insert(rewardTransactions)
      .values({
        userId,
        type: 'REVERSAL',
        pointsDelta: cancelledOrder.coinsRedeemed,
        xpDelta: 0,
        description: `Refunded ${cancelledOrder.coinsRedeemed} Genie Coins from cancelled order ${orderId}`,
        referenceKey: `order_coins_refund:${orderId}`,
        orderId,
      })
      .onConflictDoNothing()
      .returning();
    if (refundTx) {
      await db
        .update(rewardAccounts)
        .set({
          pointsBalance: sql`${rewardAccounts.pointsBalance} + ${cancelledOrder.coinsRedeemed}`,
          updatedAt: new Date(),
        })
        .where(eq(rewardAccounts.userId, userId));
    }
  }
  return trackOrder(userId, orderId);
}

function serializeInvoice(row: typeof invoices.$inferSelect) {
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    orderId: row.orderId,
    restaurantId: row.restaurantId,
    restaurantName: row.restaurantName,
    restaurantCity: row.restaurantCity,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    deliveryAddress: row.deliveryAddress,
    distanceKm: row.distanceKm,
    items: row.items,
    subtotal: row.subtotal,
    discountAmount: row.discountAmount,
    discountLabel: row.discountLabel,
    rewardCode: row.rewardCode ?? null,
    rewardDiscount: row.rewardDiscount ?? 0,
    coinsRedeemed: row.coinsRedeemed ?? 0,
    coinsDiscount: row.coinsDiscount ?? 0,
    taxableAmount: row.taxableAmount,
    cgst: row.cgst,
    sgst: row.sgst,
    taxes: row.taxes,
    deliveryFee: row.deliveryFee,
    finalTotal: row.finalTotal,
    paymentStatus: row.paymentStatus,
    paymentMethod: row.paymentMethod,
    paymentRef: row.paymentRef ?? null,
    issuedAt: row.issuedAt.toISOString(),
  };
}

export async function getInvoiceForOrder(userId: number, orderId: string) {
  const [existing] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.orderId, orderId), eq(invoices.userId, userId)))
    .limit(1);

  if (existing) {
    return serializeInvoice(existing);
  }

  // Fallback backfill for any legacy order created before automatic billing table existed
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!order) {
    throw new CommerceError(`Invoice for order "${orderId}" not found.`, 404, 'INVOICE_NOT_FOUND');
  }

  const [rest] = await db
    .select({ city: restaurants.city })
    .from(restaurants)
    .where(eq(restaurants.id, order.restaurantId))
    .limit(1);

  const [buyer] = await db
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const itemsRows = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const datePart = order.placedAt.toISOString().slice(0, 10).replaceAll('-', '');
  const invoiceNumber = `TG-INV-${datePart}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const discountAmount = order.discount ?? 0;
  const rewardDiscount = order.rewardDiscount ?? 0;
  const coinsRedeemed = order.coinsRedeemed ?? 0;
  const coinsDiscount = order.coinsDiscount ?? 0;
  const taxableAmount = Math.max(
    0,
    order.subtotal - discountAmount - rewardDiscount - coinsDiscount,
  );
  const cgst = Math.round((order.taxes / 2) * 100) / 100;
  const sgst = Math.round((order.taxes - cgst) * 100) / 100;

  const [created] = await db
    .insert(invoices)
    .values({
      invoiceNumber,
      orderId: order.id,
      userId,
      restaurantId: order.restaurantId,
      restaurantName: order.restaurantName,
      restaurantCity: rest?.city ?? 'India',
      customerName: buyer?.name?.trim() || 'Valued Guest',
      customerEmail: buyer?.email || '',
      deliveryAddress: order.deliveryAddress,
      distanceKm: order.distanceKm,
      items: itemsRows.map((i) => ({
        dishId: i.dishId,
        name: i.dishName,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        lineTotal: i.lineTotal,
        vegType: i.vegType,
        jainFriendly: i.jainFriendly,
      })),
      subtotal: order.subtotal,
      discountAmount,
      discountLabel: order.discountLabel ?? null,
      rewardCode: order.rewardCode ?? null,
      rewardDiscount,
      coinsRedeemed,
      coinsDiscount,
      taxableAmount,
      cgst,
      sgst,
      taxes: order.taxes,
      deliveryFee: order.deliveryFee,
      finalTotal: order.total,
      paymentStatus: order.status === 'CANCELLED' ? 'REFUNDED' : (order.paymentStatus ?? 'COD_PENDING'),
      paymentMethod: order.paymentMethod || 'Cash on Delivery (COD)',
      paymentRef: order.paymentRef ?? null,
      issuedAt: order.placedAt,
    })
    .returning();

  return serializeInvoice(created);
}

export async function listUserInvoices(userId: number) {
  const rows = await db
    .select()
    .from(invoices)
    .where(eq(invoices.userId, userId))
    .orderBy(desc(invoices.issuedAt))
    .limit(50);

  return rows.map(serializeInvoice);
}
