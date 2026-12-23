import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  dishes,
  restaurants,
  wishlistItems,
  wishlistNotifications,
  type VegType,
  type WishlistNotificationType,
} from '../db/schema.ts';
import { CITY_COORDINATES, ensureUserProfile, normalizeCity } from '../db/users.ts';
import { addToCart, CommerceError } from './commerce.ts';
import { calculateEta } from './eta.ts';
import { deriveDiscountInfo } from './filters.ts';
import { checkDishSafety } from './guardrails.ts';
import { resolveDishImageEntry, resolveRestaurantImageEntry } from '../lib/imageRegistry.ts';
import type {
  WishlistDishEntry,
  WishlistNotificationItem,
  WishlistPayload,
  WishlistRestaurantEntry,
} from '../types.ts';

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

async function resolveUserCoords(userId: number) {
  const profile = await ensureUserProfile(userId);
  const coords = CITY_COORDINATES[normalizeCity(profile.city)] ?? CITY_COORDINATES['Bengaluru'];
  return {
    profile,
    lat: profile.defaultLat ?? coords.lat,
    lng: profile.defaultLng ?? coords.lng,
  };
}

async function createDedupedNotification(params: {
  userId: number;
  wishlistItemId: number;
  type: WishlistNotificationType;
  title: string;
  message: string;
  targetKey: string;
  periodKey: string;
}) {
  await db
    .insert(wishlistNotifications)
    .values({
      userId: params.userId,
      wishlistItemId: params.wishlistItemId,
      type: params.type,
      title: params.title,
      message: params.message,
      targetKey: params.targetKey,
      periodKey: params.periodKey,
      isRead: false,
    })
    .onConflictDoNothing({
      target: [
        wishlistNotifications.userId,
        wishlistNotifications.targetKey,
        wishlistNotifications.type,
        wishlistNotifications.periodKey,
      ],
    });
}

export async function getWishlistWithAlerts(userId: number): Promise<WishlistPayload> {
  const { profile, lat, lng } = await resolveUserCoords(userId);
  const today = getTodayKey();

  const savedRows = await db
    .select({
      id: wishlistItems.id,
      itemType: wishlistItems.itemType,
      targetKey: wishlistItems.targetKey,
      restaurantId: wishlistItems.restaurantId,
      dishId: wishlistItems.dishId,
      savedPrice: wishlistItems.savedPrice,
      wasOpen: wishlistItems.wasOpen,
      createdAt: wishlistItems.createdAt,
      restaurantName: restaurants.name,
      restaurantCity: restaurants.city,
      cuisine: restaurants.cuisine,
      restImageId: restaurants.imageId,
      restImageUrl: restaurants.imageUrl,
      restaurantRating: restaurants.rating,
      isOpen: restaurants.isOpen,
      openHours: restaurants.openHours,
      priceBand: restaurants.priceBand,
      restLat: restaurants.lat,
      restLng: restaurants.lng,
      dishName: dishes.name,
      dishImageId: dishes.imageId,
      dishImageUrl: dishes.imageUrl,
      vegType: dishes.vegType,
      jainFriendly: dishes.jainFriendly,
      spiceLevel: dishes.spiceLevel,
      allergens: dishes.allergens,
      allergensVerified: dishes.allergensVerified,
      dishPrice: dishes.price,
      prepMinutes: dishes.prepMinutes,
      dishRating: dishes.rating,
    })
    .from(wishlistItems)
    .innerJoin(restaurants, eq(wishlistItems.restaurantId, restaurants.id))
    .leftJoin(dishes, eq(wishlistItems.dishId, dishes.id))
    .where(eq(wishlistItems.userId, userId))
    .orderBy(desc(wishlistItems.createdAt));

  const restEntries: WishlistRestaurantEntry[] = [];
  const dishEntries: WishlistDishEntry[] = [];

  for (const row of savedRows) {
    // 1. Detect restaurant availability transition (closed -> open)
    if (!row.wasOpen && row.isOpen) {
      await createDedupedNotification({
        userId,
        wishlistItemId: row.id,
        type: 'AVAILABLE',
        title: `${row.itemType === 'dish' && row.dishName ? row.dishName : row.restaurantName} is available now`,
        message: `${row.restaurantName} is open and accepting orders again.`,
        targetKey: row.targetKey,
        periodKey: today,
      });
      await db
        .update(wishlistItems)
        .set({ wasOpen: true, updatedAt: new Date() })
        .where(eq(wishlistItems.id, row.id));
    } else if (row.wasOpen && !row.isOpen) {
      await db
        .update(wishlistItems)
        .set({ wasOpen: false, updatedAt: new Date() })
        .where(eq(wishlistItems.id, row.id));
    }

    if (row.itemType === 'restaurant') {
      const eta = calculateEta(18, row.restLat, row.restLng, lat, lng);
      const discount = deriveDiscountInfo(row.priceBand >= 3 ? 420 : 250, row.priceBand);
      const restImg = resolveRestaurantImageEntry(row.restaurantId, row.cuisine);
      restEntries.push({
        id: row.id,
        itemType: 'restaurant',
        targetKey: row.targetKey,
        restaurantId: row.restaurantId,
        name: row.restaurantName,
        city: row.restaurantCity,
        cuisine: row.cuisine,
        imageId: row.restImageId ?? restImg.imageId,
        imageUrl: row.restImageUrl ?? restImg.imageUrl,
        rating: row.restaurantRating,
        isOpen: row.isOpen,
        openHours: row.openHours,
        priceBand: row.priceBand,
        distanceKm: eta.distanceKm,
        etaMinutes: eta.etaMinutes,
        hasDiscount: discount.hasDiscount,
        discountLabel: discount.discountLabel,
        createdAt: row.createdAt.toISOString(),
      });
    } else if (row.dishId && row.dishName !== null && row.dishPrice !== null) {
      const eta = calculateEta(row.prepMinutes ?? 18, row.restLat, row.restLng, lat, lng);
      const discount = deriveDiscountInfo(row.dishPrice, row.priceBand);
      const priceDrop =
        typeof row.savedPrice === 'number' && row.dishPrice < row.savedPrice
          ? row.savedPrice - row.dishPrice
          : 0;

      // 2. Price drop notification
      if (priceDrop > 0) {
        await createDedupedNotification({
          userId,
          wishlistItemId: row.id,
          type: 'PRICE_DROP',
          title: `Price drop on ${row.dishName}`,
          message: `Now ₹${row.dishPrice} (down ₹${priceDrop} from ₹${row.savedPrice}) at ${row.restaurantName}.`,
          targetKey: row.targetKey,
          periodKey: `${today}:${row.dishPrice}`,
        });
        await db
          .update(wishlistItems)
          .set({ savedPrice: row.dishPrice, updatedAt: new Date() })
          .where(eq(wishlistItems.id, row.id));
      }

      // 3. Deduplicated daily discount alert for open saved dishes with Feast Savings or Value Kitchen pricing
      if (row.isOpen && discount.hasDiscount && discount.discountLabel) {
        await createDedupedNotification({
          userId,
          wishlistItemId: row.id,
          type: 'DISCOUNT',
          title: `${discount.discountLabel} on ${row.dishName}`,
          message:
            discount.discountLabel === '5% Feast Savings'
              ? `${row.dishName} (₹${row.dishPrice}) at ${row.restaurantName} qualifies immediately for 5% Feast Savings (up to ₹100 off).`
              : `${row.dishName} is available at Value Kitchen pricing (₹${row.dishPrice}) at ${row.restaurantName}.`,
          targetKey: row.targetKey,
          periodKey: today,
        });
      }

      const safety = checkDishSafety(
        {
          id: row.dishId,
          name: row.dishName,
          vegType: (row.vegType ?? 'veg') as VegType,
          jainFriendly: Boolean(row.jainFriendly),
          allergens: row.allergens ?? [],
          allergensVerified: Boolean(row.allergensVerified),
        },
        {
          diet: profile.diet,
          allergens: profile.allergens ?? [],
          defaultBudget: profile.defaultBudget,
        },
      );

      const dishImg = resolveDishImageEntry(row.dishName, row.cuisine);
      dishEntries.push({
        id: row.id,
        itemType: 'dish',
        targetKey: row.targetKey,
        restaurantId: row.restaurantId,
        restaurantName: row.restaurantName,
        restaurantCity: row.restaurantCity,
        cuisine: row.cuisine,
        restaurantIsOpen: row.isOpen,
        dishId: row.dishId,
        name: row.dishName,
        imageId: row.dishImageId ?? dishImg.imageId,
        imageUrl: row.dishImageUrl ?? dishImg.imageUrl,
        vegType: (row.vegType ?? 'veg') as VegType,
        jainFriendly: Boolean(row.jainFriendly),
        spiceLevel: row.spiceLevel ?? 1,
        allergens: row.allergens ?? [],
        price: row.dishPrice,
        savedPrice: row.savedPrice,
        priceDrop,
        rating: row.dishRating ?? row.restaurantRating,
        distanceKm: eta.distanceKm,
        etaMinutes: eta.etaMinutes,
        hasDiscount: discount.hasDiscount,
        discountLabel: discount.discountLabel,
        safeForUser: safety.allowed,
        blockedReason: safety.allowed ? null : safety.reason ?? 'Blocked by dietary guardrails',
        createdAt: row.createdAt.toISOString(),
      });
    }
  }

  const notifRows = await db
    .select()
    .from(wishlistNotifications)
    .where(eq(wishlistNotifications.userId, userId))
    .orderBy(desc(wishlistNotifications.createdAt))
    .limit(40);

  const notifications: WishlistNotificationItem[] = notifRows.map((n) => ({
    id: n.id,
    type: n.type,
    title: n.title,
    message: n.message,
    targetKey: n.targetKey,
    isRead: n.isRead,
    createdAt: n.createdAt.toISOString(),
  }));

  return {
    restaurants: restEntries,
    dishes: dishEntries,
    restaurantIds: restEntries.map((r) => r.restaurantId),
    dishIds: dishEntries.map((d) => d.dishId),
    notifications,
    unreadCount: notifications.filter((n) => !n.isRead).length,
    totalCount: restEntries.length + dishEntries.length,
  };
}

export async function toggleWishlistRestaurant(userId: number, restaurantId: string) {
  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);
  if (!restaurant) {
    throw new CommerceError('Restaurant not found.', 404, 'RESTAURANT_NOT_FOUND');
  }

  const targetKey = `rest:${restaurant.id}`;
  const [existing] = await db
    .select()
    .from(wishlistItems)
    .where(and(eq(wishlistItems.userId, userId), eq(wishlistItems.targetKey, targetKey)))
    .limit(1);

  if (existing) {
    await db
      .delete(wishlistItems)
      .where(and(eq(wishlistItems.id, existing.id), eq(wishlistItems.userId, userId)));
    const payload = await getWishlistWithAlerts(userId);
    return { saved: false, targetKey, name: restaurant.name, wishlist: payload };
  }

  await db.insert(wishlistItems).values({
    userId,
    itemType: 'restaurant',
    targetKey,
    restaurantId: restaurant.id,
    dishId: null,
    savedPrice: null,
    wasOpen: restaurant.isOpen,
  });

  const payload = await getWishlistWithAlerts(userId);
  return { saved: true, targetKey, name: restaurant.name, wishlist: payload };
}

export async function toggleWishlistDish(userId: number, dishId: string) {
  const [dish] = await db.select().from(dishes).where(eq(dishes.id, dishId)).limit(1);
  if (!dish) {
    throw new CommerceError('Dish not found.', 404, 'DISH_NOT_FOUND');
  }
  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, dish.restaurantId))
    .limit(1);
  if (!restaurant) {
    throw new CommerceError('Restaurant not found for this dish.', 404, 'RESTAURANT_NOT_FOUND');
  }

  const targetKey = `dish:${dish.id}`;
  const [existing] = await db
    .select()
    .from(wishlistItems)
    .where(and(eq(wishlistItems.userId, userId), eq(wishlistItems.targetKey, targetKey)))
    .limit(1);

  if (existing) {
    await db
      .delete(wishlistItems)
      .where(and(eq(wishlistItems.id, existing.id), eq(wishlistItems.userId, userId)));
    const payload = await getWishlistWithAlerts(userId);
    return { saved: false, targetKey, name: dish.name, wishlist: payload };
  }

  // Strictly enforce dietary & allergen restrictions on every dish addition
  const profile = await ensureUserProfile(userId);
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
      defaultBudget: profile.defaultBudget,
    },
  );
  if (!safety.allowed) {
    throw new CommerceError(
      safety.reason ?? 'Dish blocked by your dietary or allergen safety profile.',
      422,
      safety.code ?? 'SAFETY_VIOLATION',
    );
  }

  await db.insert(wishlistItems).values({
    userId,
    itemType: 'dish',
    targetKey,
    restaurantId: restaurant.id,
    dishId: dish.id,
    savedPrice: dish.price,
    wasOpen: restaurant.isOpen,
  });

  const payload = await getWishlistWithAlerts(userId);
  return { saved: true, targetKey, name: dish.name, wishlist: payload };
}

export async function removeWishlistItemById(userId: number, itemId: number) {
  const [existing] = await db
    .select()
    .from(wishlistItems)
    .where(and(eq(wishlistItems.id, itemId), eq(wishlistItems.userId, userId)))
    .limit(1);
  if (!existing) {
    throw new CommerceError('Wishlist item not found.', 404, 'WISHLIST_ITEM_NOT_FOUND');
  }
  await db
    .delete(wishlistItems)
    .where(and(eq(wishlistItems.id, itemId), eq(wishlistItems.userId, userId)));
  return getWishlistWithAlerts(userId);
}

export async function moveWishlistDishToCart(
  userId: number,
  itemId: number,
  quantity = 1,
) {
  const [existing] = await db
    .select()
    .from(wishlistItems)
    .where(and(eq(wishlistItems.id, itemId), eq(wishlistItems.userId, userId)))
    .limit(1);
  if (!existing || existing.itemType !== 'dish' || !existing.dishId) {
    throw new CommerceError('Wishlist dish not found.', 404, 'WISHLIST_ITEM_NOT_FOUND');
  }

  const cart = await addToCart(userId, {
    dishId: existing.dishId,
    quantity: Math.max(1, Math.min(25, Math.round(quantity))),
    keepOtherRestaurantCarts: true,
  });

  return { cart, dishId: existing.dishId };
}

export async function markWishlistNotificationsRead(userId: number, notificationId?: number) {
  if (typeof notificationId === 'number') {
    await db
      .update(wishlistNotifications)
      .set({ isRead: true })
      .where(
        and(
          eq(wishlistNotifications.id, notificationId),
          eq(wishlistNotifications.userId, userId),
        ),
      );
  } else {
    await db
      .update(wishlistNotifications)
      .set({ isRead: true })
      .where(eq(wishlistNotifications.userId, userId));
  }
  return getWishlistWithAlerts(userId);
}
