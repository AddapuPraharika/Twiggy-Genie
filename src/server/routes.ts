import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Response } from 'express';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  addresses,
  conversations,
  dishes,
  messages,
  restaurants,
  userProfiles,
  users,
  type DietType,
} from '../db/schema.ts';
import {
  CITY_COORDINATES,
  ensureUserProfile,
  getUserWithProfileById,
  normalizeCity,
} from '../db/users.ts';
import { APP_CONFIG } from './config.ts';
import {
  hashPassword,
  requireAuth,
  signUserToken,
  verifyBearerToken,
  verifyPassword,
  type AuthRequest,
} from './auth.ts';
import {
  addToCart,
  applyRewardVoucherToCart,
  cancelOrder,
  clearCart,
  CommerceError,
  deleteRestaurantCart,
  findSafeDishesAcrossCity,
  getInvoiceForOrder,
  getMenu,
  listOrders,
  listUserInvoices,
  placeOrder,
  previewOrder,
  removeRewardVoucherFromCart,
  searchRestaurants,
  setCartCoinsToRedeem,
  switchActiveRestaurantCart,
  trackOrder,
  updateCartItemQuantity,
  viewCart,
} from './commerce.ts';
import {
  acknowledgeCelebrations,
  applyReferralCode,
  claimChallengeReward,
  getRewardsDashboard,
  redeemCatalogReward,
  RewardsError,
  spinSurpriseReward,
} from './rewards.ts';
import { computeAccurateDeliveryEta, reverseGeocodeCoordinates } from './location.ts';
import {
  confirmOrderWithPaymentMethod,
  getPublicPaymentConfig,
  listUserPaymentTransactions,
  placeCodOrderWithTransaction,
} from './payments.ts';
import { runGenieAgentTurn } from './agent.ts';
import { orderEventBus, type GroupUpdateEvent, type OrderUpdateEvent } from './events.ts';
import { normalizeAllergenList } from './guardrails.ts';
import { analyzeFoodImageAndFindMatches } from './snap.ts';
import {
  addGroupFeastItem,
  cancelGroupFeast,
  checkoutGroupFeast,
  createGroupFeast,
  getGroupFeastDetail,
  joinGroupFeast,
  listMyGroupFeasts,
  previewGroupInvite,
  toggleGroupReady,
  updateGroupFeastItemQty,
  updateGroupSplitMode,
} from './group.ts';
import { applyMealPlanToCart, generateAutonomousMealPlans } from './planner.ts';
import { parseNaturalLanguageFilters, searchCatalogWithFilters } from './filters.ts';
import {
  getWishlistWithAlerts,
  markWishlistNotificationsRead,
  moveWishlistDishToCart,
  removeWishlistItemById,
  toggleWishlistDish,
  toggleWishlistRestaurant,
} from './wishlist.ts';
import {
  createVerifiedReview,
  getReviewIntelligenceSummary,
  listRestaurantReviews,
  reportReview,
  respondToReview,
  seedInitialVerifiedReviews,
  voteReview,
} from './reviews.ts';
import { resolveRestaurantImageEntry } from '../lib/imageRegistry.ts';
import { classifyGeminiError, resolveGeminiModel } from './gemini.ts';
import type { SmartDietFilter, SmartSortBy } from '../types.ts';

// Trigger initial verified review seed asynchronously
void seedInitialVerifiedReviews().catch((e) => console.warn('Review seed notice:', e.message));

export const apiRouter = Router();

const dietEnum = z.enum(['veg', 'jain', 'eggetarian', 'nonveg']);

const registerSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  city: z.string().optional(),
  diet: dietEnum.optional(),
  allergens: z.array(z.string()).optional(),
  defaultBudget: z.number().int().positive().max(100000).nullable().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const evalTokenSchema = z.object({
  diet: dietEnum,
  allergens: z.array(z.string()).default([]),
  city: z.string().min(1),
  budget: z.number().int().positive().max(100000).optional(),
  name: z.string().optional(),
});

const profileUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  city: z.string().min(1).max(80).optional(),
  diet: dietEnum.optional(),
  allergens: z.array(z.string()).optional(),
  defaultBudget: z.number().int().positive().max(100000).nullable().optional(),
  defaultAddressText: z.string().min(3).max(300).optional(),
});

const addressSchema = z.object({
  label: z.string().min(1).max(50),
  addressLine: z.string().min(3).max(300),
  city: z.string().min(1).max(80),
  lat: z.number().finite().optional(),
  lng: z.number().finite().optional(),
  isDefault: z.boolean().optional(),
});

function handleError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof z.ZodError) {
    res.status(400).json({
      error: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      code: 'VALIDATION_ERROR',
    });
    return;
  }
  if (error instanceof CommerceError) {
    res.status(error.status).json({
      error: error.message,
      code: error.code,
      details: error.details,
    });
    return;
  }
  if (error instanceof RewardsError) {
    res.status(error.status).json({
      error: error.message,
      code: error.code,
    });
    return;
  }
  console.error(fallbackMessage, error);
  res.status(500).json({ error: fallbackMessage });
}

function handleAiError(
  res: Response,
  error: unknown,
  routeLabel: string,
  fallbackMessage: string,
) {
  if (error instanceof z.ZodError || error instanceof CommerceError || error instanceof RewardsError) {
    handleError(res, error, fallbackMessage);
    return;
  }
  const classified = classifyGeminiError(error, fallbackMessage);
  console.error(`[${routeLabel}] AI error (${classified.status}/${classified.code}): ${classified.logSummary}`);
  res.status(classified.status).json({
    error: classified.userMessage,
    code: classified.code,
  });
}

// Health check
apiRouter.get('/health', async (_req, res) => {
  try {
    const [{ restCount }] = await db
      .select({ restCount: sql<number>`count(*)::int` })
      .from(restaurants);
    const [{ dishCount }] = await db
      .select({ dishCount: sql<number>`count(*)::int` })
      .from(dishes);
    res.json({
      status: 'ok',
      service: 'twiggy-genie',
      environment: APP_CONFIG.isProduction ? 'production' : 'development',
      database: 'connected',
      restaurants: restCount,
      dishes: dishCount,
      mcpEndpoint: '/mcp',
      geminiConfigured: Boolean(process.env['GEMINI_API_KEY']?.trim()),
      geminiModel: resolveGeminiModel(),
      paymentMode: APP_CONFIG.paymentTestMode ? 'test' : 'live',
      httpsReady: true,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Health check failed:', error);
    res.status(503).json({ status: 'degraded', database: 'unavailable' });
  }
});

// Public catalog preview for Landing Page (no user data, safe summary)
apiRouter.get('/catalog/summary', async (_req, res) => {
  try {
    const [{ restCount }] = await db
      .select({ restCount: sql<number>`count(*)::int` })
      .from(restaurants);
    const [{ openCount }] = await db
      .select({ openCount: sql<number>`count(*)::int` })
      .from(restaurants)
      .where(eq(restaurants.isOpen, true));
    const [{ dishCount }] = await db
      .select({ dishCount: sql<number>`count(*)::int` })
      .from(dishes);
    const candidateRows = await db
      .select({
        id: restaurants.id,
        name: restaurants.name,
        city: restaurants.city,
        cuisine: restaurants.cuisine,
        imageId: restaurants.imageId,
        imageUrl: restaurants.imageUrl,
        rating: restaurants.rating,
        openHours: restaurants.openHours,
        isOpen: restaurants.isOpen,
        priceBand: restaurants.priceBand,
      })
      .from(restaurants)
      .where(eq(restaurants.isOpen, true))
      .orderBy(desc(restaurants.rating))
      .limit(40);
    const enriched = candidateRows.map((r) => {
      const fallback = resolveRestaurantImageEntry(r.id, r.cuisine);
      return {
        ...r,
        imageId: r.imageId ?? fallback.imageId,
        imageUrl: r.imageUrl ?? fallback.imageUrl,
      };
    });
    const usedUrls = new Set<string>();
    const usedCuisines = new Set<string>();
    const featured: typeof enriched = [];
    for (const row of enriched) {
      if (featured.length >= 6) break;
      if (!usedCuisines.has(row.cuisine) && !usedUrls.has(row.imageUrl)) {
        usedCuisines.add(row.cuisine);
        usedUrls.add(row.imageUrl);
        featured.push(row);
      }
    }
    for (const row of enriched) {
      if (featured.length >= 6) break;
      if (!usedUrls.has(row.imageUrl) && !featured.some((f) => f.id === row.id)) {
        usedUrls.add(row.imageUrl);
        featured.push(row);
      }
    }
    res.json({
      restaurants: restCount,
      openRestaurants: openCount,
      dishes: dishCount,
      cities: Object.keys(CITY_COORDINATES),
      featured,
    });
  } catch (error) {
    handleError(res, error, 'Failed to load catalog summary.');
  }
});

// Mandatory evaluation endpoint: POST /api/eval/token
// Creates a fresh isolated user with the requested profile on every request.
apiRouter.post('/eval/token', async (req, res) => {
  try {
    const input = evalTokenSchema.parse(req.body);
    const city = normalizeCity(input.city);
    const coords = CITY_COORDINATES[city] ?? CITY_COORDINATES['Bengaluru'];
    const uid = `eval:${crypto.randomUUID()}`;
    const email = `eval+${crypto.randomBytes(6).toString('hex')}@twiggy.eval`;
    const normalizedAllergens = normalizeAllergenList(input.allergens);

    const [createdUser] = await db
      .insert(users)
      .values({
        uid,
        email,
        name: input.name?.trim() || `Eval User (${input.diet})`,
        authProvider: 'eval',
        isEval: true,
      })
      .returning();

    await ensureUserProfile(createdUser.id, {
      city,
      diet: input.diet as DietType,
      allergens: normalizedAllergens,
      defaultBudget: input.budget ?? null,
      defaultAddressText: coords.address,
      defaultLat: coords.lat,
      defaultLng: coords.lng,
    });

    const token = signUserToken(createdUser);
    res.status(201).json({
      token,
      user: {
        id: createdUser.id,
        uid: createdUser.uid,
        email: createdUser.email,
        city,
        diet: input.diet,
        allergens: normalizedAllergens,
        budget: input.budget ?? null,
      },
    });
  } catch (error) {
    handleError(res, error, 'Failed to generate evaluation token.');
  }
});

// Auth: Register
apiRouter.post('/auth/register', async (req, res) => {
  try {
    const input = registerSchema.parse(req.body);
    const email = input.email.trim().toLowerCase();
    const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await hashPassword(input.password);
    const city = normalizeCity(input.city);
    const coords = CITY_COORDINATES[city] ?? CITY_COORDINATES['Bengaluru'];

    const [createdUser] = await db
      .insert(users)
      .values({
        uid: `local:${crypto.randomUUID()}`,
        email,
        passwordHash,
        authProvider: 'local',
        name: input.name.trim(),
        isEval: false,
      })
      .returning();

    await ensureUserProfile(createdUser.id, {
      city,
      diet: input.diet ?? 'veg',
      allergens: normalizeAllergenList(input.allergens ?? []),
      defaultBudget: input.defaultBudget ?? null,
      defaultAddressText: coords.address,
      defaultLat: coords.lat,
      defaultLng: coords.lng,
    });

    const token = signUserToken(createdUser);
    const full = await getUserWithProfileById(createdUser.id);
    res.status(201).json({ token, ...full });
  } catch (error) {
    handleError(res, error, 'Registration failed.');
  }
});

// Auth: Login
apiRouter.post('/auth/login', async (req, res) => {
  try {
    const input = loginSchema.parse(req.body);
    const email = input.email.trim().toLowerCase();
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user || !user.passwordHash) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = signUserToken(user);
    const full = await getUserWithProfileById(user.id);
    res.json({ token, ...full });
  } catch (error) {
    handleError(res, error, 'Login failed.');
  }
});

apiRouter.post('/auth/logout', (_req, res) => {
  res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const full = await getUserWithProfileById(req.authUser!.userId);
    res.json(full);
  } catch (error) {
    handleError(res, error, 'Failed to load profile.');
  }
});

// Profile management
apiRouter.put('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const input = profileUpdateSchema.parse(req.body);
    const userId = req.authUser!.userId;

    if (input.name) {
      await db
        .update(users)
        .set({ name: input.name.trim(), updatedAt: new Date() })
        .where(eq(users.id, userId));
    }

    const currentProfile = await ensureUserProfile(userId);
    const city = input.city ? normalizeCity(input.city) : currentProfile.city;
    const coords = CITY_COORDINATES[city] ?? CITY_COORDINATES['Bengaluru'];

    await db
      .update(userProfiles)
      .set({
        city,
        diet: input.diet ?? currentProfile.diet,
        allergens:
          input.allergens !== undefined
            ? normalizeAllergenList(input.allergens)
            : currentProfile.allergens,
        defaultBudget:
          input.defaultBudget !== undefined ? input.defaultBudget : currentProfile.defaultBudget,
        defaultAddressText: input.defaultAddressText ?? currentProfile.defaultAddressText,
        defaultLat: input.city ? coords.lat : currentProfile.defaultLat,
        defaultLng: input.city ? coords.lng : currentProfile.defaultLng,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId));

    const full = await getUserWithProfileById(userId);
    res.json(full);
  } catch (error) {
    handleError(res, error, 'Failed to update profile.');
  }
});

// Addresses
apiRouter.post('/addresses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const input = addressSchema.parse(req.body);
    const userId = req.authUser!.userId;
    const city = normalizeCity(input.city);
    const coords = CITY_COORDINATES[city] ?? CITY_COORDINATES['Bengaluru'];

    if (input.isDefault) {
      await db
        .update(addresses)
        .set({ isDefault: false })
        .where(eq(addresses.userId, userId));
    }

    const [created] = await db
      .insert(addresses)
      .values({
        userId,
        label: input.label.trim(),
        addressLine: input.addressLine.trim(),
        city,
        lat: input.lat ?? coords.lat,
        lng: input.lng ?? coords.lng,
        isDefault: Boolean(input.isDefault),
      })
      .returning();

    if (input.isDefault) {
      await db
        .update(userProfiles)
        .set({
          city,
          defaultAddressText: created.addressLine,
          defaultLat: created.lat,
          defaultLng: created.lng,
          updatedAt: new Date(),
        })
        .where(eq(userProfiles.userId, userId));
    }

    res.status(201).json({ address: created });
  } catch (error) {
    handleError(res, error, 'Failed to add address.');
  }
});

apiRouter.delete('/addresses/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid address ID.' });
      return;
    }
    await db
      .delete(addresses)
      .where(and(eq(addresses.id, id), eq(addresses.userId, req.authUser!.userId)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Failed to delete address.');
  }
});

apiRouter.patch('/addresses/:id/default', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid address ID.' });
      return;
    }
    const userId = req.authUser!.userId;
    const [addr] = await db
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
      .limit(1);
    if (!addr) {
      res.status(404).json({ error: 'Saved address not found.' });
      return;
    }
    await db.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId));
    await db
      .update(addresses)
      .set({ isDefault: true })
      .where(and(eq(addresses.id, id), eq(addresses.userId, userId)));
    await db
      .update(userProfiles)
      .set({
        city: normalizeCity(addr.city),
        defaultAddressText: addr.addressLine,
        defaultLat: addr.lat,
        defaultLng: addr.lng,
        locationSource: 'saved',
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId));
    const full = await getUserWithProfileById(userId);
    const cart = await viewCart(userId);
    res.json({ ...full, cart });
  } catch (error) {
    handleError(res, error, 'Failed to select default address.');
  }
});

// Location & Maps Proxy Endpoints
apiRouter.post('/location/reverse-geocode', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        lat: z.number().finite().min(-90).max(90),
        lng: z.number().finite().min(-180).max(180),
      })
      .parse(req.body);
    const result = await reverseGeocodeCoordinates(body.lat, body.lng);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to reverse geocode coordinates.');
  }
});

apiRouter.post('/location/route-eta', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        prepMinutes: z.number().finite().min(0).max(180).default(15),
        originLat: z.number().finite().min(-90).max(90),
        originLng: z.number().finite().min(-180).max(180),
        destLat: z.number().finite().min(-90).max(90),
        destLng: z.number().finite().min(-180).max(180),
      })
      .parse(req.body);
    const result = await computeAccurateDeliveryEta(body);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to compute delivery ETA.');
  }
});

apiRouter.post('/location/select', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        addressLine: z.string().min(3).max(300),
        city: z.string().min(1).max(80),
        lat: z.number().finite().min(-90).max(90),
        lng: z.number().finite().min(-180).max(180),
        source: z.enum(['manual', 'gps', 'saved', 'map']).default('map'),
        saveLabel: z.string().min(1).max(50).optional(),
      })
      .parse(req.body);

    const userId = req.authUser!.userId;
    const city = normalizeCity(body.city);
    await ensureUserProfile(userId);

    if (body.saveLabel?.trim()) {
      await db.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId));
      await db.insert(addresses).values({
        userId,
        label: body.saveLabel.trim(),
        addressLine: body.addressLine.trim(),
        city,
        lat: body.lat,
        lng: body.lng,
        isDefault: true,
      });
    }

    await db
      .update(userProfiles)
      .set({
        city,
        defaultAddressText: body.addressLine.trim(),
        defaultLat: body.lat,
        defaultLng: body.lng,
        locationSource: body.source,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId));

    const full = await getUserWithProfileById(userId);
    const cart = await viewCart(userId);
    res.json({ ...full, cart });
  } catch (error) {
    handleError(res, error, 'Failed to update delivery location.');
  }
});

// Restaurants & Menus
apiRouter.get('/restaurants', requireAuth, async (req: AuthRequest, res) => {
  try {
    const result = await searchRestaurants(req.authUser!.userId, {
      query: typeof req.query['q'] === 'string' ? req.query['q'] : undefined,
      city: typeof req.query['city'] === 'string' ? req.query['city'] : undefined,
      cuisine: typeof req.query['cuisine'] === 'string' ? req.query['cuisine'] : undefined,
      maxEtaMinutes: req.query['maxEta'] ? Number(req.query['maxEta']) : undefined,
      maxPriceBand: req.query['maxPriceBand'] ? Number(req.query['maxPriceBand']) : undefined,
      minRating: req.query['minRating'] ? Number(req.query['minRating']) : undefined,
      onlyOpen: req.query['onlyOpen'] === 'true',
      limit: req.query['limit'] ? Number(req.query['limit']) : 60,
    });
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to search restaurants.');
  }
});

apiRouter.get('/dishes/search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const result = await findSafeDishesAcrossCity(req.authUser!.userId, {
      city: typeof req.query['city'] === 'string' ? req.query['city'] : undefined,
      cuisine: typeof req.query['cuisine'] === 'string' ? req.query['cuisine'] : undefined,
      query: typeof req.query['q'] === 'string' ? req.query['q'] : undefined,
      maxTotalBudget: req.query['maxTotal'] ? Number(req.query['maxTotal']) : undefined,
      minSpice: req.query['minSpice'] ? Number(req.query['minSpice']) : undefined,
      maxEtaMinutes: req.query['maxEta'] ? Number(req.query['maxEta']) : undefined,
      limit: req.query['limit'] ? Number(req.query['limit']) : 15,
    });
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to search safe dishes.');
  }
});

apiRouter.get('/restaurants/:id/menu', requireAuth, async (req: AuthRequest, res) => {
  try {
    const result = await getMenu(req.authUser!.userId, {
      restaurantId: String(req.params['id']),
      query: typeof req.query['q'] === 'string' ? req.query['q'] : undefined,
      maxPrice: req.query['maxPrice'] ? Number(req.query['maxPrice']) : undefined,
      minSpice: req.query['minSpice'] ? Number(req.query['minSpice']) : undefined,
      includeUnsafe: req.query['includeUnsafe'] === 'true',
    });
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to load restaurant menu.');
  }
});

// Cart
apiRouter.get('/cart', requireAuth, async (req: AuthRequest, res) => {
  try {
    const cart = await viewCart(req.authUser!.userId);
    res.json(cart);
  } catch (error) {
    handleError(res, error, 'Failed to load cart.');
  }
});

apiRouter.post('/cart/items', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        dishId: z.string().min(1),
        quantity: z.number().int().min(1).max(50).optional(),
        replaceCartIfDifferentRestaurant: z.boolean().optional(),
        keepOtherRestaurantCarts: z.boolean().optional(),
      })
      .parse(req.body);
    const cart = await addToCart(req.authUser!.userId, body);
    res.status(201).json(cart);
  } catch (error) {
    handleError(res, error, 'Failed to add item to cart.');
  }
});

apiRouter.post('/cart/switch', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z.object({ restaurantId: z.string().min(1) }).parse(req.body);
    const cart = await switchActiveRestaurantCart(req.authUser!.userId, body.restaurantId);
    res.json(cart);
  } catch (error) {
    handleError(res, error, 'Failed to switch restaurant bag.');
  }
});

apiRouter.post('/cart/coins', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z.object({ coins: z.number().int().min(0).max(200) }).parse(req.body);
    const cart = await setCartCoinsToRedeem(req.authUser!.userId, body.coins);
    res.json(cart);
  } catch (error) {
    handleError(res, error, 'Failed to update Genie Coins redemption.');
  }
});

apiRouter.patch('/cart/items/:dishId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z.object({ quantity: z.number().int().min(0).max(50) }).parse(req.body);
    const cart = await updateCartItemQuantity(
      req.authUser!.userId,
      String(req.params['dishId']),
      body.quantity,
    );
    res.json(cart);
  } catch (error) {
    handleError(res, error, 'Failed to update cart item.');
  }
});

apiRouter.delete('/cart', requireAuth, async (req: AuthRequest, res) => {
  try {
    const cart = await clearCart(req.authUser!.userId);
    res.json(cart);
  } catch (error) {
    handleError(res, error, 'Failed to clear cart.');
  }
});

apiRouter.post('/cart/reward', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z.object({ code: z.string().min(4).max(32) }).parse(req.body);
    const cart = await applyRewardVoucherToCart(req.authUser!.userId, body.code);
    res.json(cart);
  } catch (error) {
    handleError(res, error, 'Failed to apply reward voucher.');
  }
});

apiRouter.delete('/cart/reward', requireAuth, async (req: AuthRequest, res) => {
  try {
    const cart = await removeRewardVoucherFromCart(req.authUser!.userId);
    res.json(cart);
  } catch (error) {
    handleError(res, error, 'Failed to remove reward voucher.');
  }
});

// Registered after DELETE /cart/reward so "reward" is never parsed as a restaurantId
apiRouter.delete('/cart/:restaurantId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const cart = await deleteRestaurantCart(
      req.authUser!.userId,
      String(req.params['restaurantId']),
    );
    res.json(cart);
  } catch (error) {
    handleError(res, error, 'Failed to remove restaurant bag.');
  }
});

// Orders
apiRouter.post('/orders/preview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const preview = await previewOrder(req.authUser!.userId);
    res.json(preview);
  } catch (error) {
    handleError(res, error, 'Failed to preview order.');
  }
});

apiRouter.post('/orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        confirmationId: z.string().min(1),
        highValueApproved: z.boolean().optional(),
      })
      .parse(req.body);
    const order = await placeOrder(req.authUser!.userId, body);
    res.status(201).json(order);
  } catch (error) {
    handleError(res, error, 'Failed to place order.');
  }
});

apiRouter.get('/orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ordersList = await listOrders(req.authUser!.userId);
    res.json({ orders: ordersList });
  } catch (error) {
    handleError(res, error, 'Failed to list orders.');
  }
});

apiRouter.get('/orders/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const order = await trackOrder(req.authUser!.userId, String(req.params['id']));
    res.json(order);
  } catch (error) {
    handleError(res, error, 'Failed to track order.');
  }
});

apiRouter.post('/orders/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z.object({ reason: z.string().max(240).optional() }).parse(req.body ?? {});
    const order = await cancelOrder(
      req.authUser!.userId,
      String(req.params['id']),
      body.reason,
    );
    res.json(order);
  } catch (error) {
    handleError(res, error, 'Failed to cancel order.');
  }
});

// Automatic itemized billing & invoices
apiRouter.get('/invoices', requireAuth, async (req: AuthRequest, res) => {
  try {
    const list = await listUserInvoices(req.authUser!.userId);
    res.json({ invoices: list });
  } catch (error) {
    handleError(res, error, 'Failed to load invoices.');
  }
});

apiRouter.get('/orders/:id/invoice', requireAuth, async (req: AuthRequest, res) => {
  try {
    const invoice = await getInvoiceForOrder(req.authUser!.userId, String(req.params['id']));
    res.json({ invoice });
  } catch (error) {
    handleError(res, error, 'Failed to load invoice.');
  }
});

// === PAYMENTS (UPI, Wallets, Cards & Cash on Delivery — no external keys required) ===
apiRouter.get('/payments/config', (_req, res) => {
  res.json(getPublicPaymentConfig());
});

apiRouter.post('/payments/confirm', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        confirmationId: z.string().min(1),
        method: z.enum(['upi', 'gpay', 'phonepe', 'paytm', 'card_debit', 'card_credit', 'cod']),
        upiId: z.string().max(100).optional(),
        highValueApproved: z.boolean().optional(),
      })
      .parse(req.body);
    const result = await confirmOrderWithPaymentMethod({
      userId: req.authUser!.userId,
      confirmationId: body.confirmationId,
      method: body.method,
      upiId: body.upiId,
      highValueApproved: body.highValueApproved,
    });
    res.status(201).json(result);
  } catch (error) {
    handleError(res, error, 'Failed to confirm payment and place order.');
  }
});

apiRouter.post('/payments/cod/confirm', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        confirmationId: z.string().min(1),
        highValueApproved: z.boolean().optional(),
      })
      .parse(req.body);
    const result = await placeCodOrderWithTransaction({
      userId: req.authUser!.userId,
      confirmationId: body.confirmationId,
      highValueApproved: body.highValueApproved,
    });
    res.status(201).json(result);
  } catch (error) {
    handleError(res, error, 'Failed to place Cash on Delivery order.');
  }
});

apiRouter.get('/payments/transactions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const transactions = await listUserPaymentTransactions(req.authUser!.userId);
    res.json({ transactions });
  } catch (error) {
    handleError(res, error, 'Failed to load payment history.');
  }
});

// === GENIE REWARDS & GAMIFICATION ROUTES ===
apiRouter.get('/rewards/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await getRewardsDashboard(req.authUser!.userId);
    res.json(data);
  } catch (error) {
    handleError(res, error, 'Failed to load rewards dashboard.');
  }
});

apiRouter.post('/rewards/challenges/:key/claim', requireAuth, async (req: AuthRequest, res) => {
  try {
    const result = await claimChallengeReward(req.authUser!.userId, String(req.params['key']));
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to claim challenge reward.');
  }
});

apiRouter.post('/rewards/redeem', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z.object({ catalogKey: z.string().min(1).max(64) }).parse(req.body);
    const result = await redeemCatalogReward(req.authUser!.userId, body.catalogKey);
    res.status(201).json(result);
  } catch (error) {
    handleError(res, error, 'Failed to redeem reward.');
  }
});

apiRouter.post('/rewards/spin', requireAuth, async (req: AuthRequest, res) => {
  try {
    const result = await spinSurpriseReward(req.authUser!.userId);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to open mystery box.');
  }
});

apiRouter.post('/rewards/referral/apply', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z.object({ code: z.string().min(4).max(24) }).parse(req.body);
    const result = await applyReferralCode(req.authUser!.userId, body.code);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to apply referral code.');
  }
});

apiRouter.post('/rewards/celebrations/ack', requireAuth, async (req: AuthRequest, res) => {
  try {
    const result = await acknowledgeCelebrations(req.authUser!.userId);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to clear celebrations.');
  }
});

// Live SSE stream for order updates
// Supports Authorization header (fetch SSE) or short-lived query token for EventSource.
apiRouter.get('/orders/:id/stream', async (req, res) => {
  const headerToken = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : '';
  const queryToken = typeof req.query['token'] === 'string' ? req.query['token'] : '';
  const user = await verifyBearerToken(headerToken || queryToken);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const orderId = String(req.params['id']);
  try {
    const snapshot = await trackOrder(user.userId, orderId);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`data: ${JSON.stringify({ type: 'snapshot', order: snapshot })}\n\n`);

    const onUpdate = (event: OrderUpdateEvent) => {
      if (event.userId !== user.userId || event.orderId !== orderId) return;
      res.write(`data: ${JSON.stringify({ type: 'status', event })}\n\n`);
    };

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15000);

    orderEventBus.on(`order:${orderId}`, onUpdate);

    req.on('close', () => {
      clearInterval(heartbeat);
      orderEventBus.off(`order:${orderId}`, onUpdate);
    });
  } catch (error) {
    if (!res.headersSent) {
      handleError(res, error, 'Unable to open order stream.');
    }
  }
});

// Genie AI Agent conversations & chat
apiRouter.get('/agent/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const list = await db
      .select()
      .from(conversations)
      .where(eq(conversations.userId, req.authUser!.userId))
      .orderBy(desc(conversations.updatedAt))
      .limit(20);
    res.json({ conversations: list });
  } catch (error) {
    handleError(res, error, 'Failed to load conversations.');
  }
});

apiRouter.post('/agent/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const convId = `conv_${crypto.randomBytes(8).toString('hex')}`;
    const [conv] = await db
      .insert(conversations)
      .values({
        id: convId,
        userId: req.authUser!.userId,
        title: 'New order',
      })
      .returning();
    res.status(201).json({ conversation: conv });
  } catch (error) {
    handleError(res, error, 'Failed to create conversation.');
  }
});

apiRouter.get('/agent/conversations/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const convId = String(req.params['id']);
    const [conv] = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, convId), eq(conversations.userId, req.authUser!.userId)))
      .limit(1);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const msgs = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conv.id))
      .orderBy(asc(messages.createdAt));
    res.json({ conversation: conv, messages: msgs });
  } catch (error) {
    handleError(res, error, 'Failed to load messages.');
  }
});

apiRouter.post('/agent/chat', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        conversationId: z.string().optional(),
        message: z.string().min(1).max(2000),
        explicitConfirmationId: z.string().optional(),
        highValueApproved: z.boolean().optional(),
      })
      .parse(req.body);

    const userId = req.authUser!.userId;
    let convId = body.conversationId;

    if (convId) {
      const [existing] = await db
        .select()
        .from(conversations)
        .where(and(eq(conversations.id, convId), eq(conversations.userId, userId)))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
    }

    const result = await runGenieAgentTurn({
      userId,
      conversationId: convId,
      userMessage: body.message,
      explicitConfirmationId: body.explicitConfirmationId,
      highValueApproved: body.highValueApproved,
    });

    if (!convId) {
      convId = `conv_${crypto.randomBytes(8).toString('hex')}`;
      await db.insert(conversations).values({
        id: convId,
        userId,
        title: body.message.slice(0, 48),
      });
    } else {
      await db
        .update(conversations)
        .set({ updatedAt: new Date() })
        .where(eq(conversations.id, convId));
    }

    await db.insert(messages).values({
      conversationId: convId,
      role: 'user',
      content: body.message,
    });

    const [assistantMsg] = await db
      .insert(messages)
      .values({
        conversationId: convId,
        role: 'assistant',
        content: result.reply,
        toolCalls: result.toolTrace,
        preview: result.preview,
      })
      .returning();

    const currentCart = await viewCart(userId);

    res.json({
      conversationId: convId,
      message: assistantMsg,
      reply: result.reply,
      toolTrace: result.toolTrace,
      preview: result.preview,
      placedOrder: result.placedOrder,
      cart: currentCart,
    });
  } catch (error) {
    handleAiError(
      res,
      error,
      'POST /api/agent/chat',
      'Genie agent failed to process your request.',
    );
  }
});

// === 1. GENIE SNAP & ORDER (Gemini Multimodal Food Vision) ===
apiRouter.post('/snap/analyze', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        imageBase64: z.string().min(16),
        mimeType: z.string().min(3).max(40),
        note: z.string().max(200).optional(),
      })
      .parse(req.body);
    const result = await analyzeFoodImageAndFindMatches(req.authUser!.userId, body);
    res.json(result);
  } catch (error) {
    handleAiError(res, error, 'POST /api/snap/analyze', 'Failed to analyze food photo.');
  }
});

// === 2. GENIE GROUP FEAST (Collaborative Shared Ordering + Live SSE) ===
apiRouter.get('/groups', requireAuth, async (req: AuthRequest, res) => {
  try {
    const groups = await listMyGroupFeasts(req.authUser!.userId);
    res.json({ groups });
  } catch (error) {
    handleError(res, error, 'Failed to load Group Feasts.');
  }
});

apiRouter.post('/groups', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        restaurantId: z.string().min(1),
        title: z.string().min(2).max(80),
        splitMode: z.enum(['individual', 'equal']).optional(),
      })
      .parse(req.body);
    const group = await createGroupFeast(req.authUser!.userId, body);
    res.status(201).json({ group });
  } catch (error) {
    handleError(res, error, 'Failed to create Group Feast.');
  }
});

apiRouter.get('/groups/invite/:code', requireAuth, async (req: AuthRequest, res) => {
  try {
    const invite = await previewGroupInvite(String(req.params['code']));
    res.json({ invite });
  } catch (error) {
    handleError(res, error, 'Failed to load Group Feast invite.');
  }
});

apiRouter.post('/groups/join', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z.object({ inviteCode: z.string().min(4).max(32) }).parse(req.body);
    const group = await joinGroupFeast(req.authUser!.userId, body.inviteCode);
    res.json({ group });
  } catch (error) {
    handleError(res, error, 'Failed to join Group Feast.');
  }
});

apiRouter.get('/groups/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const group = await getGroupFeastDetail(req.authUser!.userId, String(req.params['id']));
    res.json({ group });
  } catch (error) {
    handleError(res, error, 'Failed to load Group Feast.');
  }
});

apiRouter.get('/groups/:id/stream', async (req, res) => {
  const headerToken = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : '';
  const queryToken = typeof req.query['token'] === 'string' ? req.query['token'] : '';
  const user = await verifyBearerToken(headerToken || queryToken);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const groupId = String(req.params['id']);
  try {
    const snapshot = await getGroupFeastDetail(user.userId, groupId);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'snapshot', group: snapshot })}\n\n`);

    const onUpdate = async (event: GroupUpdateEvent) => {
      if (event.groupId !== groupId) return;
      try {
        const fresh = await getGroupFeastDetail(user.userId, groupId);
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ type: 'update', action: event.action, group: fresh })}\n\n`);
        }
      } catch {
        // Ignore if client left or group access changed
      }
    };

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) res.write(': keepalive\n\n');
    }, 15000);

    orderEventBus.on(`group:${groupId}`, onUpdate);
    req.on('close', () => {
      clearInterval(heartbeat);
      orderEventBus.off(`group:${groupId}`, onUpdate);
    });
  } catch (error) {
    if (!res.headersSent) {
      handleError(res, error, 'Unable to open Group Feast live stream.');
    }
  }
});

apiRouter.post('/groups/:id/items', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        dishId: z.string().min(1),
        quantity: z.number().int().min(1).max(25).optional(),
      })
      .parse(req.body);
    const group = await addGroupFeastItem(req.authUser!.userId, String(req.params['id']), body);
    res.status(201).json({ group });
  } catch (error) {
    handleError(res, error, 'Failed to add dish to Group Feast.');
  }
});

apiRouter.patch('/groups/:id/items/:itemId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const itemId = Number(req.params['itemId']);
    if (!Number.isInteger(itemId)) {
      res.status(400).json({ error: 'Invalid item ID.' });
      return;
    }
    const body = z.object({ quantity: z.number().int().min(0).max(25) }).parse(req.body);
    const group = await updateGroupFeastItemQty(
      req.authUser!.userId,
      String(req.params['id']),
      itemId,
      body.quantity,
    );
    res.json({ group });
  } catch (error) {
    handleError(res, error, 'Failed to update Group Feast item.');
  }
});

apiRouter.post('/groups/:id/ready', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z.object({ isReady: z.boolean() }).parse(req.body);
    const group = await toggleGroupReady(
      req.authUser!.userId,
      String(req.params['id']),
      body.isReady,
    );
    res.json({ group });
  } catch (error) {
    handleError(res, error, 'Failed to update ready status.');
  }
});

apiRouter.patch('/groups/:id/split', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z.object({ splitMode: z.enum(['individual', 'equal']) }).parse(req.body);
    const group = await updateGroupSplitMode(
      req.authUser!.userId,
      String(req.params['id']),
      body.splitMode,
    );
    res.json({ group });
  } catch (error) {
    handleError(res, error, 'Failed to change bill split mode.');
  }
});

apiRouter.post('/groups/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const group = await cancelGroupFeast(req.authUser!.userId, String(req.params['id']));
    res.json({ group });
  } catch (error) {
    handleError(res, error, 'Failed to cancel Group Feast.');
  }
});

apiRouter.post('/groups/:id/checkout', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        method: z.enum(['upi', 'gpay', 'phonepe', 'paytm', 'card_debit', 'card_credit', 'cod']),
        upiId: z.string().max(100).optional(),
        highValueApproved: z.boolean().optional(),
      })
      .parse(req.body);
    const result = await checkoutGroupFeast(req.authUser!.userId, String(req.params['id']), body);
    res.status(201).json(result);
  } catch (error) {
    handleError(res, error, 'Failed to complete Group Feast checkout.');
  }
});

// === 3. GENIE AUTONOMOUS FOOD PLANNER ===
apiRouter.post('/planner/generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        occasion: z.string().min(2).max(120),
        peopleCount: z.number().int().min(1).max(25),
        budget: z.number().int().min(150).max(50000),
        dietOverride: dietEnum.optional(),
        extraAllergens: z.array(z.string()).optional(),
        maxEtaMinutes: z.number().int().min(15).max(120).optional(),
        maxSpice: z.number().int().min(0).max(5).optional(),
        notes: z.string().max(400).optional(),
      })
      .parse(req.body);
    const result = await generateAutonomousMealPlans(req.authUser!.userId, body);
    res.json(result);
  } catch (error) {
    handleAiError(res, error, 'POST /api/planner/generate', 'Failed to generate meal plans.');
  }
});

apiRouter.post('/planner/apply-to-cart', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        restaurantId: z.string().min(1),
        items: z
          .array(
            z.object({
              dishId: z.string().min(1),
              quantity: z.number().int().min(1).max(25),
            }),
          )
          .min(1)
          .max(25),
      })
      .parse(req.body);
    const cart = await applyMealPlanToCart(req.authUser!.userId, body);
    res.json({ cart });
  } catch (error) {
    handleError(res, error, 'Failed to load meal plan into your bag.');
  }
});

// === 4. ADVANCED SMART FILTER SYSTEM ===
apiRouter.get('/catalog/filter', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parseList = (val: unknown): string[] =>
      typeof val === 'string'
        ? val
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const parseNum = (val: unknown): number | null => {
      if (typeof val !== 'string' || val.trim() === '') return null;
      const n = Number(val);
      return Number.isFinite(n) ? n : null;
    };

    const result = await searchCatalogWithFilters(req.authUser!.userId, {
      q: typeof req.query['q'] === 'string' ? req.query['q'] : '',
      city: typeof req.query['city'] === 'string' ? req.query['city'] : 'All',
      cuisines: parseList(req.query['cuisines']),
      diets: parseList(req.query['diets']) as SmartDietFilter[],
      minSpice: parseNum(req.query['minSpice']) ?? 0,
      maxSpice: parseNum(req.query['maxSpice']) ?? 5,
      minPrice: parseNum(req.query['minPrice']),
      maxPrice: parseNum(req.query['maxPrice']),
      minRating: parseNum(req.query['minRating']) ?? 0,
      maxDistanceKm: parseNum(req.query['maxDistanceKm']),
      maxEtaMinutes: parseNum(req.query['maxEtaMinutes']) ?? 120,
      excludeAllergens: parseList(req.query['excludeAllergens']),
      categories: parseList(req.query['categories']),
      onlyOpen: req.query['onlyOpen'] === 'true',
      onlyDiscounted: req.query['onlyDiscounted'] === 'true',
      onlyBestsellers: req.query['onlyBestsellers'] === 'true',
      onlyPopular: req.query['onlyPopular'] === 'true',
      sortBy: (typeof req.query['sortBy'] === 'string'
        ? req.query['sortBy']
        : 'popularity') as SmartSortBy,
    });
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to filter catalog.');
  }
});

apiRouter.post('/catalog/filter/ai', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z.object({ query: z.string().min(2).max(300) }).parse(req.body);
    const parsed = await parseNaturalLanguageFilters(req.authUser!.userId, body.query);
    res.json(parsed);
  } catch (error) {
    handleAiError(
      res,
      error,
      'POST /api/catalog/filter/ai',
      'Failed to parse natural-language filter query.',
    );
  }
});

// === 5. PERSISTENT WISHLIST & NOTIFICATIONS ===
apiRouter.get('/wishlist', requireAuth, async (req: AuthRequest, res) => {
  try {
    const wishlist = await getWishlistWithAlerts(req.authUser!.userId);
    res.json(wishlist);
  } catch (error) {
    handleError(res, error, 'Failed to load wishlist.');
  }
});

apiRouter.post('/wishlist/toggle', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        itemType: z.enum(['restaurant', 'dish']),
        restaurantId: z.string().min(1).optional(),
        dishId: z.string().min(1).optional(),
      })
      .parse(req.body);

    if (body.itemType === 'restaurant') {
      if (!body.restaurantId) {
        res.status(400).json({ error: 'restaurantId is required.' });
        return;
      }
      const result = await toggleWishlistRestaurant(req.authUser!.userId, body.restaurantId);
      res.json(result);
      return;
    }

    if (!body.dishId) {
      res.status(400).json({ error: 'dishId is required.' });
      return;
    }
    const result = await toggleWishlistDish(req.authUser!.userId, body.dishId);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to update wishlist.');
  }
});

apiRouter.post('/wishlist/notifications/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z.object({ id: z.number().int().positive().optional() }).parse(req.body ?? {});
    const wishlist = await markWishlistNotificationsRead(req.authUser!.userId, body.id);
    res.json(wishlist);
  } catch (error) {
    handleError(res, error, 'Failed to update wishlist notifications.');
  }
});

apiRouter.post('/wishlist/:id/move-to-cart', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid wishlist item ID.' });
      return;
    }
    const body = z.object({ quantity: z.number().int().min(1).max(25).optional() }).parse(req.body ?? {});
    const result = await moveWishlistDishToCart(req.authUser!.userId, id, body.quantity ?? 1);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to move wishlist item to bag.');
  }
});

apiRouter.delete('/wishlist/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid wishlist item ID.' });
      return;
    }
    const wishlist = await removeWishlistItemById(req.authUser!.userId, id);
    res.json(wishlist);
  } catch (error) {
    handleError(res, error, 'Failed to remove wishlist item.');
  }
});

// === 6. VERIFIED CUSTOMER REVIEWS & AI REVIEW INTELLIGENCE ===
apiRouter.get('/reviews', async (req, res) => {
  try {
    const restaurantId = req.query['restaurantId'] as string | undefined;
    const dishId = req.query['dishId'] as string | undefined;
    const starRating = req.query['starRating'] ? Number(req.query['starRating']) : undefined;
    const sortBy = req.query['sortBy'] as 'newest' | 'highest_rated' | 'lowest_rated' | undefined;
    const limit = req.query['limit'] ? Number(req.query['limit']) : 50;

    let currentUserId: number | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      try {
        const payload = await verifyBearerToken(authHeader.slice(7));
        if (payload) {
          currentUserId = payload.userId;
        }
      } catch {
        // public/unauthenticated browsing
      }
    }

    const reviewsList = await listRestaurantReviews({
      restaurantId,
      dishId,
      starRating,
      sortBy,
      currentUserId,
      limit,
    });
    res.json({ reviews: reviewsList });
  } catch (error) {
    handleError(res, error, 'Failed to load reviews.');
  }
});

apiRouter.post('/reviews', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = z
      .object({
        orderId: z.string().min(1),
        restaurantId: z.string().min(1),
        dishId: z.string().optional(),
        rating: z.number().int().min(1).max(5),
        foodRating: z.number().int().min(1).max(5).optional(),
        deliveryRating: z.number().int().min(1).max(5).optional(),
        reviewText: z.string().min(5).max(2000),
        imageUrl: z.string().optional(),
      })
      .parse(req.body);

    const created = await createVerifiedReview(req.authUser!.userId, body);
    res.status(201).json(created);
  } catch (error) {
    handleError(res, error, 'Failed to submit verified review.');
  }
});

apiRouter.post('/reviews/:id/vote', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid review ID.' });
      return;
    }
    const body = z.object({ voteType: z.enum(['helpful', 'not_helpful']) }).parse(req.body);
    const result = await voteReview(req.authUser!.userId, id, body.voteType);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to vote on review.');
  }
});

apiRouter.post('/reviews/:id/report', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid review ID.' });
      return;
    }
    const body = z.object({ reason: z.string().min(3).max(500) }).parse(req.body);
    const result = await reportReview(req.authUser!.userId, id, body.reason);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to report review.');
  }
});

apiRouter.post('/reviews/:id/respond', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid review ID.' });
      return;
    }
    const body = z.object({ responseText: z.string().min(3).max(1000) }).parse(req.body);
    const result = await respondToReview(id, body.responseText);
    res.json(result);
  } catch (error) {
    handleError(res, error, 'Failed to submit owner response.');
  }
});

apiRouter.get('/reviews/restaurant/:restaurantId/summary', async (req, res) => {
  try {
    const restaurantId = String(req.params['restaurantId']);
    const summary = await getReviewIntelligenceSummary(restaurantId);
    res.json(summary);
  } catch (error) {
    handleError(res, error, 'Failed to generate review intelligence summary.');
  }
});

// Sample evaluation intents endpoint (returns the real dataset intents)
apiRouter.get('/eval/intents', requireAuth, (_req, res) => {
  try {
    const filePath = path.resolve(process.cwd(), 'public/assets/aistudio/intents_9135aee9.json');
    const intents = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    res.json({ count: intents.length, intents });
  } catch (error) {
    handleError(res, error, 'Failed to read sample intents.');
  }
});
