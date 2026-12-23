import crypto from 'node:crypto';
import { and, desc, eq, gte, gt, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  dishes,
  orderItems,
  orders,
  referrals,
  restaurants,
  rewardAccounts,
  rewardRedemptions,
  rewardTransactions,
  userBadges,
  userChallenges,
  userProfiles,
  users,
  type RewardCelebration,
  type RewardTransactionType,
} from '../db/schema.ts';

export class RewardsError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = 'REWARDS_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Fair anti-abuse limits
export const REWARD_LIMITS = {
  maxRewardedOrdersPerDay: 5,
  maxOrderPointsPerDay: 1000,
  maxPointsPerOrder: 250,
  maxXpPerOrder: 300,
  maxRedemptionsPerDay: 3,
  maxSpinsPerDay: 3,
  maxRewardedReferrals: 10,
  voucherExpiryDays: 30,
};

export interface LevelDef {
  level: number;
  title: string;
  minXp: number;
  perk: string;
}

export const LEVEL_DEFINITIONS: LevelDef[] = [
  { level: 1, title: 'Newbie Foodie', minXp: 0, perk: 'Earn Genie Points on every delivered order' },
  { level: 2, title: 'Spice Explorer', minXp: 150, perk: 'Unlock Daily Challenges & Streaks' },
  { level: 3, title: 'Culinary Scout', minXp: 350, perk: 'Weekly Food Quests unlocked' },
  { level: 4, title: 'Flavor Knight', minXp: 650, perk: 'Priority Mystery Box surprises' },
  { level: 5, title: 'Feast Tactician', minXp: 1050, perk: 'Bonus streak multiplier flair' },
  { level: 6, title: 'Biryani Baron', minXp: 1600, perk: 'Exclusive voucher vault access' },
  { level: 7, title: 'Kitchen Sage', minXp: 2300, perk: 'Elite leaderboard crest' },
  { level: 8, title: 'Gourmet Master', minXp: 3200, perk: 'Master badge showcase' },
  { level: 9, title: 'Grand Epicure', minXp: 4400, perk: 'VIP milestone bonuses' },
  { level: 10, title: 'Genie Legend', minXp: 6000, perk: 'Max prestige across Twiggy Genie' },
];

export interface BadgeDef {
  key: string;
  title: string;
  description: string;
  category: 'milestone' | 'streak' | 'taste' | 'social';
  pointsBonus: number;
  xpBonus: number;
  target: number;
}

export const BADGE_DEFINITIONS: BadgeDef[] = [
  {
    key: 'first_feast',
    title: 'First Feast',
    description: 'Complete your first delivered order.',
    category: 'milestone',
    pointsBonus: 50,
    xpBonus: 60,
    target: 1,
  },
  {
    key: 'feast_master',
    title: 'Feast Master',
    description: 'Complete 5 delivered orders.',
    category: 'milestone',
    pointsBonus: 150,
    xpBonus: 150,
    target: 5,
  },
  {
    key: 'streak_3',
    title: '3-Day Streak',
    description: 'Order 3 consecutive days in a row.',
    category: 'streak',
    pointsBonus: 75,
    xpBonus: 80,
    target: 3,
  },
  {
    key: 'streak_7',
    title: '7-Day Flame',
    description: 'Keep an ordering streak alive for 7 days.',
    category: 'streak',
    pointsBonus: 200,
    xpBonus: 200,
    target: 7,
  },
  {
    key: 'cuisine_explorer',
    title: 'Cuisine Explorer',
    description: 'Order from 3 distinct cuisines.',
    category: 'taste',
    pointsBonus: 100,
    xpBonus: 100,
    target: 3,
  },
  {
    key: 'spice_warrior',
    title: 'Spice Warrior',
    description: 'Complete an order with a spice level 4+ dish.',
    category: 'taste',
    pointsBonus: 60,
    xpBonus: 70,
    target: 1,
  },
  {
    key: 'veg_champion',
    title: 'Green Champion',
    description: 'Complete 3 pure vegetarian or Jain orders.',
    category: 'taste',
    pointsBonus: 90,
    xpBonus: 90,
    target: 3,
  },
  {
    key: 'big_saver',
    title: 'Smart Saver',
    description: 'Apply a redeemed Genie Reward voucher to an order.',
    category: 'milestone',
    pointsBonus: 50,
    xpBonus: 60,
    target: 1,
  },
  {
    key: 'high_roller',
    title: 'Grand Patron',
    description: 'Reach ₹2,000 in lifetime completed orders.',
    category: 'milestone',
    pointsBonus: 180,
    xpBonus: 160,
    target: 2000,
  },
  {
    key: 'referral_host',
    title: 'Genie Host',
    description: 'Refer a friend who completes their first order.',
    category: 'social',
    pointsBonus: 150,
    xpBonus: 120,
    target: 1,
  },
];

export interface ChallengeDef {
  key: string;
  cadence: 'daily' | 'weekly';
  title: string;
  description: string;
  target: number;
  pointsReward: number;
  xpReward: number;
}

export const CHALLENGE_DEFINITIONS: ChallengeDef[] = [
  {
    key: 'daily_order',
    cadence: 'daily',
    title: 'Daily Bite',
    description: 'Complete 1 delivered order today.',
    target: 1,
    pointsReward: 40,
    xpReward: 50,
  },
  {
    key: 'daily_spicy',
    cadence: 'daily',
    title: 'Heat Seeker',
    description: 'Complete an order containing a spice level 3+ dish today.',
    target: 1,
    pointsReward: 35,
    xpReward: 45,
  },
  {
    key: 'daily_budget_saver',
    cadence: 'daily',
    title: 'Feast Deal',
    description: 'Complete an order with subtotal ≥ ₹400 today.',
    target: 1,
    pointsReward: 50,
    xpReward: 60,
  },
  {
    key: 'weekly_trio',
    cadence: 'weekly',
    title: 'Weekly Hat-Trick',
    description: 'Complete 3 delivered orders this week.',
    target: 3,
    pointsReward: 150,
    xpReward: 180,
  },
  {
    key: 'weekly_cuisines',
    cadence: 'weekly',
    title: 'Passport to Flavor',
    description: 'Order from 2 different cuisines this week.',
    target: 2,
    pointsReward: 120,
    xpReward: 140,
  },
  {
    key: 'weekly_spend',
    cadence: 'weekly',
    title: 'Curated Week',
    description: 'Spend ₹1,200+ on delivered orders this week.',
    target: 1200,
    pointsReward: 180,
    xpReward: 200,
  },
];

export interface CatalogItemDef {
  key: string;
  title: string;
  description: string;
  pointsCost: number;
  kind: 'voucher' | 'spin';
  discountAmount: number;
  minOrderAmount: number;
}

export const REWARD_CATALOG: CatalogItemDef[] = [
  {
    key: 'voucher_50',
    title: '₹50 Off Voucher',
    description: 'Instant ₹50 discount on orders with subtotal ₹250+.',
    pointsCost: 120,
    kind: 'voucher',
    discountAmount: 50,
    minOrderAmount: 250,
  },
  {
    key: 'voucher_free_del',
    title: '₹60 Delivery Waiver',
    description: 'Flat ₹60 off any order with subtotal ₹200+.',
    pointsCost: 130,
    kind: 'voucher',
    discountAmount: 60,
    minOrderAmount: 200,
  },
  {
    key: 'voucher_100',
    title: '₹100 Off Feast Voucher',
    description: 'Save ₹100 on orders with subtotal ₹450+.',
    pointsCost: 220,
    kind: 'voucher',
    discountAmount: 100,
    minOrderAmount: 450,
  },
  {
    key: 'voucher_200',
    title: '₹200 Off Grand Voucher',
    description: 'Big savings on group meals (subtotal ₹800+).',
    pointsCost: 400,
    kind: 'voucher',
    discountAmount: 200,
    minOrderAmount: 800,
  },
  {
    key: 'mystery_spin',
    title: 'Genie Mystery Box',
    description: 'Unlocks 1 surprise spin with guaranteed bonus points, XP, or vouchers.',
    pointsCost: 100,
    kind: 'spin',
    discountAmount: 0,
    minOrderAmount: 0,
  },
];

export function computeLevelFromXp(xp: number): {
  level: number;
  title: string;
  perk: string;
  currentLevelXp: number;
  nextLevelXp: number | null;
  progressPercent: number;
} {
  let current = LEVEL_DEFINITIONS[0];
  for (const def of LEVEL_DEFINITIONS) {
    if (xp >= def.minXp) {
      current = def;
    }
  }
  const next = LEVEL_DEFINITIONS.find((d) => d.level === current.level + 1) ?? null;
  if (!next) {
    return {
      level: current.level,
      title: current.title,
      perk: current.perk,
      currentLevelXp: current.minXp,
      nextLevelXp: null,
      progressPercent: 100,
    };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const progressPercent = Math.min(100, Math.max(0, Math.round(((xp - current.minXp) / span) * 100)));
  return {
    level: current.level,
    title: current.title,
    perk: current.perk,
    currentLevelXp: current.minXp,
    nextLevelXp: next.minXp,
    progressPercent,
  };
}

function getUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function getPreviousUtcDateKey(dateKey: string): string {
  const dt = new Date(`${dateKey}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - 1);
  return getUtcDateKey(dt);
}

function getIsoWeekKey(date = new Date()): string {
  const tmp = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function makeCelebration(
  type: RewardCelebration['type'],
  title: string,
  subtitle: string,
  extra?: Pick<RewardCelebration, 'points' | 'xp' | 'badgeKey' | 'newLevel'>,
): RewardCelebration {
  return {
    id: `cel_${crypto.randomBytes(6).toString('hex')}`,
    type,
    title,
    subtitle,
    ...extra,
    createdAt: new Date().toISOString(),
  };
}

function appendCelebrations(existing: RewardCelebration[], added: RewardCelebration[]): RewardCelebration[] {
  if (added.length === 0) return existing;
  return [...existing, ...added].slice(-10);
}

export async function ensureRewardAccount(userId: number) {
  const [existing] = await db
    .select()
    .from(rewardAccounts)
    .where(eq(rewardAccounts.userId, userId))
    .limit(1);
  if (existing) return existing;

  const referralCode = `TG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const [created] = await db
    .insert(rewardAccounts)
    .values({ userId, referralCode })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const [refetched] = await db
    .select()
    .from(rewardAccounts)
    .where(eq(rewardAccounts.userId, userId))
    .limit(1);
  return refetched;
}

async function computeUserOrderStats(userId: number, todayKey: string, weekKey: string) {
  const deliveredOrders = await db
    .select({
      id: orders.id,
      restaurantId: orders.restaurantId,
      subtotal: orders.subtotal,
      total: orders.total,
      rewardCode: orders.rewardCode,
      placedAt: orders.placedAt,
    })
    .from(orders)
    .where(and(eq(orders.userId, userId), eq(orders.status, 'DELIVERED')));

  const orderIds = deliveredOrders.map((o) => o.id);
  const items =
    orderIds.length > 0
      ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
      : [];

  const dishIds = [...new Set(items.map((i) => i.dishId))];
  const dishRows =
    dishIds.length > 0
      ? await db
          .select({ id: dishes.id, spiceLevel: dishes.spiceLevel })
          .from(dishes)
          .where(inArray(dishes.id, dishIds))
      : [];
  const dishSpiceMap = new Map(dishRows.map((d) => [d.id, d.spiceLevel]));

  const restIds = [...new Set(deliveredOrders.map((o) => o.restaurantId))];
  const restRows =
    restIds.length > 0
      ? await db
          .select({ id: restaurants.id, cuisine: restaurants.cuisine })
          .from(restaurants)
          .where(inArray(restaurants.id, restIds))
      : [];
  const restCuisineMap = new Map(restRows.map((r) => [r.id, r.cuisine]));

  const allCuisines = new Set<string>();
  const weekCuisines = new Set<string>();
  const itemsByOrder = new Map<string, typeof items>();

  for (const item of items) {
    const arr = itemsByOrder.get(item.orderId) ?? [];
    arr.push(item);
    itemsByOrder.set(item.orderId, arr);
  }

  let todayOrders = 0;
  let todaySpicyOrders = 0;
  let todayFeastOrders = 0;
  let weekOrders = 0;
  let weekSpend = 0;
  let spice4Orders = 0;
  let vegOrders = 0;
  let voucherOrders = 0;
  let lifetimeSpend = 0;

  for (const ord of deliveredOrders) {
    lifetimeSpend += ord.total;
    if (ord.rewardCode) voucherOrders += 1;

    const cuisine = restCuisineMap.get(ord.restaurantId);
    if (cuisine) allCuisines.add(cuisine);

    const ordDateKey = getUtcDateKey(ord.placedAt);
    const ordWeekKey = getIsoWeekKey(ord.placedAt);
    const ordItems = itemsByOrder.get(ord.id) ?? [];

    const hasSpice3 = ordItems.some((i) => (dishSpiceMap.get(i.dishId) ?? 0) >= 3);
    const hasSpice4 = ordItems.some((i) => (dishSpiceMap.get(i.dishId) ?? 0) >= 4);
    const allVegOrJain =
      ordItems.length > 0 && ordItems.every((i) => i.vegType === 'veg' || i.jainFriendly);

    if (hasSpice4) spice4Orders += 1;
    if (allVegOrJain) vegOrders += 1;

    if (ordDateKey === todayKey) {
      todayOrders += 1;
      if (hasSpice3) todaySpicyOrders += 1;
      if (ord.subtotal >= 400) todayFeastOrders += 1;
    }

    if (ordWeekKey === weekKey) {
      weekOrders += 1;
      weekSpend += ord.total;
      if (cuisine) weekCuisines.add(cuisine);
    }
  }

  const [{ referralCount }] = await db
    .select({ referralCount: sql<number>`count(*)::int` })
    .from(referrals)
    .where(and(eq(referrals.referrerUserId, userId), eq(referrals.status, 'QUALIFIED')));

  return {
    totalDelivered: deliveredOrders.length,
    lifetimeSpend,
    distinctCuisines: allCuisines.size,
    todayOrders,
    todaySpicyOrders,
    todayFeastOrders,
    weekOrders,
    weekCuisines: weekCuisines.size,
    weekSpend,
    spice4Orders,
    vegOrders,
    voucherOrders,
    qualifiedReferrals: referralCount,
  };
}

/**
 * Awards XP, Genie Points, streak bonuses, badges, challenge progress, and referral bonuses
 * strictly when an order reaches DELIVERED status. Completely idempotent via unique referenceKey.
 */
export async function awardRewardsForDeliveredOrder(userId: number, orderId: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!order || order.status !== 'DELIVERED') {
    return { awarded: false, reason: 'ORDER_NOT_DELIVERED' as const };
  }

  const account = await ensureRewardAccount(userId);
  const now = new Date();
  const todayKey = getUtcDateKey(now);
  const yesterdayKey = getPreviousUtcDateKey(todayKey);
  const weekKey = getIsoWeekKey(now);

  const stats = await computeUserOrderStats(userId, todayKey, weekKey);
  const celebrations: RewardCelebration[] = [];

  const result = await db.transaction(async (tx) => {
    const baseRef = `order:${orderId}:base`;
    const existingBase = await tx
      .select({ id: rewardTransactions.id })
      .from(rewardTransactions)
      .where(eq(rewardTransactions.referenceKey, baseRef))
      .limit(1);
    if (existingBase[0]) {
      return { awarded: false as const, reason: 'ALREADY_REWARDED' as const, pointsAwarded: 0 };
    }

    const [freshAcc] = await tx
      .select()
      .from(rewardAccounts)
      .where(eq(rewardAccounts.userId, userId))
      .limit(1);

    const prevLevel = freshAcc.level;
    const isNewDay = freshAcc.dailyOrdersRewardedDate !== todayKey;
    const currentDailyCount = isNewDay ? 0 : freshAcc.dailyOrdersRewardedCount;
    const currentDailyPoints = isNewDay ? 0 : freshAcc.dailyOrderPointsEarned;

    let pointsDelta = 0;
    let xpDelta = 0;
    let surpriseCreditsDelta = 0;

    // Respect daily fair earning limits
    if (
      currentDailyCount < REWARD_LIMITS.maxRewardedOrdersPerDay &&
      currentDailyPoints < REWARD_LIMITS.maxOrderPointsPerDay
    ) {
      const taxable = Math.max(0, order.subtotal - (order.discount ?? 0) - (order.rewardDiscount ?? 0));
      const rawPoints = Math.min(REWARD_LIMITS.maxPointsPerOrder, Math.max(10, Math.floor(taxable / 10)));
      const remainingDailyCap = Math.max(0, REWARD_LIMITS.maxOrderPointsPerDay - currentDailyPoints);
      pointsDelta = Math.min(rawPoints, remainingDailyCap);
      xpDelta = Math.min(REWARD_LIMITS.maxXpPerOrder, Math.max(30, Math.floor(taxable / 8) + 25));

      await tx.insert(rewardTransactions).values({
        userId,
        type: 'ORDER_POINTS',
        pointsDelta,
        xpDelta,
        description: `Completed order at ${order.restaurantName}`,
        referenceKey: baseRef,
        orderId: order.id,
      });

      await tx
        .update(orders)
        .set({ pointsEarned: pointsDelta })
        .where(eq(orders.id, order.id));
    }

    // Update ordering streak
    let nextStreak = freshAcc.currentStreak;
    let nextLongest = freshAcc.longestStreak;
    if (freshAcc.lastOrderDate !== todayKey) {
      nextStreak = freshAcc.lastOrderDate === yesterdayKey ? freshAcc.currentStreak + 1 : 1;
      nextLongest = Math.max(nextLongest, nextStreak);
      if (nextStreak === 3 || nextStreak === 7) {
        const streakBonus = nextStreak === 3 ? 40 : 120;
        const streakRef = `streak:${userId}:${nextStreak}:${todayKey}`;
        const [insertedStreak] = await tx
          .insert(rewardTransactions)
          .values({
            userId,
            type: 'STREAK_BONUS',
            pointsDelta: streakBonus,
            xpDelta: streakBonus,
            description: `${nextStreak}-day ordering streak bonus!`,
            referenceKey: streakRef,
            orderId: order.id,
          })
          .onConflictDoNothing()
          .returning();
        if (insertedStreak) {
          pointsDelta += streakBonus;
          xpDelta += streakBonus;
          surpriseCreditsDelta += 1;
          celebrations.push(
            makeCelebration(
              'STREAK',
              `${nextStreak}-Day Streak!`,
              `You earned +${streakBonus} pts & a Mystery Box spin.`,
              { points: streakBonus, xp: streakBonus },
            ),
          );
        }
      }
    }

    // Surprise Mystery Box credit every 2nd delivered order
    if (stats.totalDelivered > 0 && stats.totalDelivered % 2 === 0) {
      surpriseCreditsDelta += 1;
      celebrations.push(
        makeCelebration(
          'SURPRISE',
          'Mystery Box Unlocked!',
          'You earned a free Genie Mystery Box spin.',
        ),
      );
    }

    // Upsert challenge & quest progress
    const progressByKey: Record<string, { period: string; value: number }> = {
      daily_order: { period: todayKey, value: stats.todayOrders },
      daily_spicy: { period: todayKey, value: stats.todaySpicyOrders },
      daily_budget_saver: { period: todayKey, value: stats.todayFeastOrders },
      weekly_trio: { period: weekKey, value: stats.weekOrders },
      weekly_cuisines: { period: weekKey, value: stats.weekCuisines },
      weekly_spend: { period: weekKey, value: stats.weekSpend },
    };

    for (const def of CHALLENGE_DEFINITIONS) {
      const p = progressByKey[def.key];
      const value = Math.min(def.target, p.value);
      const isDone = value >= def.target;
      const [existingRow] = await tx
        .select()
        .from(userChallenges)
        .where(
          and(
            eq(userChallenges.userId, userId),
            eq(userChallenges.challengeKey, def.key),
            eq(userChallenges.periodKey, p.period),
          ),
        )
        .limit(1);

      if (!existingRow) {
        await tx.insert(userChallenges).values({
          userId,
          challengeKey: def.key,
          periodKey: p.period,
          progress: value,
          target: def.target,
          completedAt: isDone ? now : null,
          updatedAt: now,
        });
      } else {
        await tx
          .update(userChallenges)
          .set({
            progress: value,
            completedAt: existingRow.completedAt ?? (isDone ? now : null),
            updatedAt: now,
          })
          .where(eq(userChallenges.id, existingRow.id));
      }
    }

    // Evaluate achievement badges
    const badgeMetrics: Record<string, number> = {
      first_feast: stats.totalDelivered,
      feast_master: stats.totalDelivered,
      streak_3: nextLongest,
      streak_7: nextLongest,
      cuisine_explorer: stats.distinctCuisines,
      spice_warrior: stats.spice4Orders,
      veg_champion: stats.vegOrders,
      big_saver: stats.voucherOrders,
      high_roller: stats.lifetimeSpend,
      referral_host: stats.qualifiedReferrals,
    };

    for (const badge of BADGE_DEFINITIONS) {
      if ((badgeMetrics[badge.key] ?? 0) >= badge.target) {
        const [insertedBadge] = await tx
          .insert(userBadges)
          .values({ userId, badgeKey: badge.key, unlockedAt: now })
          .onConflictDoNothing()
          .returning();
        if (insertedBadge) {
          const badgeRef = `badge:${userId}:${badge.key}`;
          await tx
            .insert(rewardTransactions)
            .values({
              userId,
              type: 'BADGE_BONUS',
              pointsDelta: badge.pointsBonus,
              xpDelta: badge.xpBonus,
              description: `Unlocked badge: ${badge.title}`,
              referenceKey: badgeRef,
              orderId: order.id,
            })
            .onConflictDoNothing();
          pointsDelta += badge.pointsBonus;
          xpDelta += badge.xpBonus;
          celebrations.push(
            makeCelebration('BADGE', badge.title, badge.description, {
              badgeKey: badge.key,
              points: badge.pointsBonus,
              xp: badge.xpBonus,
            }),
          );
        }
      }
    }

    // Referral qualification on referred user's FIRST delivered order
    const [pendingRef] = await tx
      .select()
      .from(referrals)
      .where(and(eq(referrals.referredUserId, userId), eq(referrals.status, 'PENDING')))
      .limit(1);

    if (pendingRef && stats.totalDelivered >= 1) {
      const [{ rewardedCount }] = await tx
        .select({ rewardedCount: sql<number>`count(*)::int` })
        .from(referrals)
        .where(
          and(
            eq(referrals.referrerUserId, pendingRef.referrerUserId),
            eq(referrals.status, 'QUALIFIED'),
          ),
        );

      await tx
        .update(referrals)
        .set({ status: 'QUALIFIED', rewardedAt: now })
        .where(eq(referrals.id, pendingRef.id));

      // Friend bonus
      const friendRefKey = `referral:friend:${userId}`;
      const [friendTx] = await tx
        .insert(rewardTransactions)
        .values({
          userId,
          type: 'REFERRAL_BONUS',
          pointsDelta: 100,
          xpDelta: 80,
          description: 'Referral welcome bonus (first order completed)',
          referenceKey: friendRefKey,
          orderId: order.id,
        })
        .onConflictDoNothing()
        .returning();
      if (friendTx) {
        pointsDelta += 100;
        xpDelta += 80;
        celebrations.push(
          makeCelebration(
            'REFERRAL',
            'Referral Bonus Unlocked!',
            'You earned +100 pts from your invite code.',
            { points: 100, xp: 80 },
          ),
        );
      }

      // Referrer bonus (respect fair cap)
      if (rewardedCount < REWARD_LIMITS.maxRewardedReferrals) {
        const referrerRefKey = `referral:host:${pendingRef.referrerUserId}:${userId}`;
        const [hostTx] = await tx
          .insert(rewardTransactions)
          .values({
            userId: pendingRef.referrerUserId,
            type: 'REFERRAL_BONUS',
            pointsDelta: 150,
            xpDelta: 120,
            description: 'Friend completed their first order using your code!',
            referenceKey: referrerRefKey,
          })
          .onConflictDoNothing()
          .returning();

        if (hostTx) {
          let hostPtsAdded = 150;
          let hostXpAdded = 120;
          const hostCelebrations: RewardCelebration[] = [
            makeCelebration(
              'REFERRAL',
              'Friend Joined & Ordered!',
              'You earned +150 Genie Points from a referral.',
              { points: 150, xp: 120 },
            ),
          ];

          const hostBadgeDef = BADGE_DEFINITIONS.find((b) => b.key === 'referral_host');
          if (hostBadgeDef) {
            const [unlockedHostBadge] = await tx
              .insert(userBadges)
              .values({
                userId: pendingRef.referrerUserId,
                badgeKey: hostBadgeDef.key,
              })
              .onConflictDoNothing()
              .returning();
            if (unlockedHostBadge) {
              const [badgeTx] = await tx
                .insert(rewardTransactions)
                .values({
                  userId: pendingRef.referrerUserId,
                  type: 'BADGE_BONUS',
                  pointsDelta: hostBadgeDef.pointsBonus,
                  xpDelta: hostBadgeDef.xpBonus,
                  description: `Badge unlocked: ${hostBadgeDef.title}`,
                  referenceKey: `badge:${pendingRef.referrerUserId}:${hostBadgeDef.key}`,
                })
                .onConflictDoNothing()
                .returning();
              if (badgeTx) {
                hostPtsAdded += hostBadgeDef.pointsBonus;
                hostXpAdded += hostBadgeDef.xpBonus;
                hostCelebrations.push(
                  makeCelebration(
                    'BADGE',
                    hostBadgeDef.title,
                    hostBadgeDef.description,
                    {
                      points: hostBadgeDef.pointsBonus,
                      xp: hostBadgeDef.xpBonus,
                      badgeKey: hostBadgeDef.key,
                    },
                  ),
                );
              }
            }
          }

          const [hostAcc] = await tx
            .select()
            .from(rewardAccounts)
            .where(eq(rewardAccounts.userId, pendingRef.referrerUserId))
            .limit(1);
          if (hostAcc) {
            const hostPrevLevel = computeLevelFromXp(hostAcc.xp).level;
            const hostNewXp = hostAcc.xp + hostXpAdded;
            const hostLevelInfo = computeLevelFromXp(hostNewXp);
            if (hostLevelInfo.level > hostPrevLevel) {
              hostCelebrations.push(
                makeCelebration(
                  'LEVEL_UP',
                  `Level ${hostLevelInfo.level}: ${hostLevelInfo.title}`,
                  hostLevelInfo.perk,
                  { newLevel: hostLevelInfo.level },
                ),
              );
            }
            await tx
              .update(rewardAccounts)
              .set({
                xp: hostNewXp,
                level: hostLevelInfo.level,
                pointsBalance: hostAcc.pointsBalance + hostPtsAdded,
                lifetimePointsEarned: hostAcc.lifetimePointsEarned + hostPtsAdded,
                unseenCelebrations: appendCelebrations(
                  hostAcc.unseenCelebrations,
                  hostCelebrations,
                ),
                updatedAt: now,
              })
              .where(eq(rewardAccounts.userId, pendingRef.referrerUserId));
          }
        }
      }
    }

    const nextXp = freshAcc.xp + xpDelta;
    const nextLevelInfo = computeLevelFromXp(nextXp);
    if (nextLevelInfo.level > prevLevel) {
      celebrations.push(
        makeCelebration(
          'LEVEL_UP',
          `Level ${nextLevelInfo.level}: ${nextLevelInfo.title}`,
          nextLevelInfo.perk,
          { newLevel: nextLevelInfo.level },
        ),
      );
    }

    await tx
      .update(rewardAccounts)
      .set({
        xp: nextXp,
        level: nextLevelInfo.level,
        pointsBalance: freshAcc.pointsBalance + pointsDelta,
        lifetimePointsEarned: freshAcc.lifetimePointsEarned + pointsDelta,
        currentStreak: nextStreak,
        longestStreak: nextLongest,
        lastOrderDate: todayKey,
        dailyOrdersRewardedDate: todayKey,
        dailyOrdersRewardedCount:
          currentDailyCount + (currentDailyCount < REWARD_LIMITS.maxRewardedOrdersPerDay ? 1 : 0),
        dailyOrderPointsEarned: currentDailyPoints + Math.min(pointsDelta, REWARD_LIMITS.maxOrderPointsPerDay),
        surpriseCredits: freshAcc.surpriseCredits + surpriseCreditsDelta,
        unseenCelebrations: appendCelebrations(freshAcc.unseenCelebrations, celebrations),
        updatedAt: now,
      })
      .where(eq(rewardAccounts.id, account.id));

    return { awarded: true as const, pointsAwarded: pointsDelta, xpAwarded: xpDelta };
  });

  return result;
}

export async function claimChallengeReward(userId: number, challengeKey: string) {
  const def = CHALLENGE_DEFINITIONS.find((c) => c.key === challengeKey);
  if (!def) {
    throw new RewardsError('Challenge not found.', 404, 'CHALLENGE_NOT_FOUND');
  }

  await ensureRewardAccount(userId);
  const now = new Date();
  const periodKey = def.cadence === 'daily' ? getUtcDateKey(now) : getIsoWeekKey(now);

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(userChallenges)
      .where(
        and(
          eq(userChallenges.userId, userId),
          eq(userChallenges.challengeKey, challengeKey),
          eq(userChallenges.periodKey, periodKey),
        ),
      )
      .limit(1);

    if (!row || !row.completedAt) {
      throw new RewardsError(
        'Complete this challenge with a delivered order before claiming.',
        409,
        'CHALLENGE_INCOMPLETE',
      );
    }

    const updated = await tx
      .update(userChallenges)
      .set({ claimedAt: now, updatedAt: now })
      .where(and(eq(userChallenges.id, row.id), isNull(userChallenges.claimedAt)))
      .returning();

    if (!updated[0]) {
      throw new RewardsError('This reward has already been claimed.', 409, 'ALREADY_CLAIMED');
    }

    const refKey = `challenge:${userId}:${challengeKey}:${periodKey}`;
    const txType: RewardTransactionType =
      def.cadence === 'daily' ? 'CHALLENGE_REWARD' : 'QUEST_REWARD';

    await tx.insert(rewardTransactions).values({
      userId,
      type: txType,
      pointsDelta: def.pointsReward,
      xpDelta: def.xpReward,
      description: `${def.cadence === 'daily' ? 'Daily Challenge' : 'Weekly Quest'}: ${def.title}`,
      referenceKey: refKey,
    });

    const [acc] = await tx
      .select()
      .from(rewardAccounts)
      .where(eq(rewardAccounts.userId, userId))
      .limit(1);

    const prevLevel = acc.level;
    const nextXp = acc.xp + def.xpReward;
    const nextLevel = computeLevelFromXp(nextXp);
    const celebrations: RewardCelebration[] = [];
    if (nextLevel.level > prevLevel) {
      celebrations.push(
        makeCelebration(
          'LEVEL_UP',
          `Level ${nextLevel.level}: ${nextLevel.title}`,
          nextLevel.perk,
          { newLevel: nextLevel.level },
        ),
      );
    }

    await tx
      .update(rewardAccounts)
      .set({
        xp: nextXp,
        level: nextLevel.level,
        pointsBalance: acc.pointsBalance + def.pointsReward,
        lifetimePointsEarned: acc.lifetimePointsEarned + def.pointsReward,
        unseenCelebrations: appendCelebrations(acc.unseenCelebrations, celebrations),
        updatedAt: now,
      })
      .where(eq(rewardAccounts.userId, userId));

    return {
      claimed: true,
      pointsAwarded: def.pointsReward,
      xpAwarded: def.xpReward,
      newBalance: acc.pointsBalance + def.pointsReward,
      newLevel: nextLevel.level,
    };
  });
}

export async function redeemCatalogReward(userId: number, catalogKey: string) {
  const item = REWARD_CATALOG.find((c) => c.key === catalogKey);
  if (!item) {
    throw new RewardsError('Reward item not found.', 404, 'CATALOG_NOT_FOUND');
  }

  await ensureRewardAccount(userId);
  const now = new Date();
  const todayKey = getUtcDateKey(now);

  return db.transaction(async (tx) => {
    const [acc] = await tx
      .select()
      .from(rewardAccounts)
      .where(eq(rewardAccounts.userId, userId))
      .limit(1);

    const redemptionsToday = acc.dailyRedemptionsDate === todayKey ? acc.dailyRedemptionsCount : 0;
    if (redemptionsToday >= REWARD_LIMITS.maxRedemptionsPerDay) {
      throw new RewardsError(
        `Daily redemption limit reached (${REWARD_LIMITS.maxRedemptionsPerDay}/day). Try again tomorrow.`,
        429,
        'REDEMPTION_LIMIT_REACHED',
      );
    }

    const updatedAcc = await tx
      .update(rewardAccounts)
      .set({
        pointsBalance: sql`${rewardAccounts.pointsBalance} - ${item.pointsCost}`,
        dailyRedemptionsDate: todayKey,
        dailyRedemptionsCount: redemptionsToday + 1,
        surpriseCredits:
          item.kind === 'spin'
            ? sql`${rewardAccounts.surpriseCredits} + 1`
            : rewardAccounts.surpriseCredits,
        updatedAt: now,
      })
      .where(
        and(eq(rewardAccounts.userId, userId), gte(rewardAccounts.pointsBalance, item.pointsCost)),
      )
      .returning();

    if (!updatedAcc[0]) {
      throw new RewardsError(
        `You need ${item.pointsCost} Genie Points to redeem ${item.title}.`,
        400,
        'INSUFFICIENT_POINTS',
      );
    }

    const refKey = `redeem:${userId}:${crypto.randomBytes(8).toString('hex')}`;
    await tx.insert(rewardTransactions).values({
      userId,
      type: 'REDEMPTION',
      pointsDelta: -item.pointsCost,
      xpDelta: 0,
      description: `Redeemed ${item.title}`,
      referenceKey: refKey,
    });

    if (item.kind === 'spin') {
      return {
        kind: 'spin' as const,
        title: item.title,
        pointsBalance: updatedAcc[0].pointsBalance,
        surpriseCredits: updatedAcc[0].surpriseCredits,
      };
    }

    const code = `REWARD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const expiresAt = new Date(now.getTime() + REWARD_LIMITS.voucherExpiryDays * 86400000);

    const [voucher] = await tx
      .insert(rewardRedemptions)
      .values({
        code,
        userId,
        catalogKey: item.key,
        title: item.title,
        discountAmount: item.discountAmount,
        minOrderAmount: item.minOrderAmount,
        pointsCost: item.pointsCost,
        status: 'ACTIVE',
        expiresAt,
      })
      .returning();

    return {
      kind: 'voucher' as const,
      voucher: {
        ...voucher,
        expiresAt: voucher.expiresAt.toISOString(),
        createdAt: voucher.createdAt.toISOString(),
      },
      pointsBalance: updatedAcc[0].pointsBalance,
    };
  });
}

export async function spinSurpriseReward(userId: number) {
  await ensureRewardAccount(userId);
  const now = new Date();
  const todayKey = getUtcDateKey(now);

  return db.transaction(async (tx) => {
    const [acc] = await tx
      .select()
      .from(rewardAccounts)
      .where(eq(rewardAccounts.userId, userId))
      .limit(1);

    const spinsToday = acc.dailySpinsDate === todayKey ? acc.dailySpinsCount : 0;
    if (spinsToday >= REWARD_LIMITS.maxSpinsPerDay) {
      throw new RewardsError(
        `Daily Mystery Box limit reached (${REWARD_LIMITS.maxSpinsPerDay}/day). Come back tomorrow!`,
        429,
        'SPIN_LIMIT_REACHED',
      );
    }

    const decremented = await tx
      .update(rewardAccounts)
      .set({
        surpriseCredits: sql`${rewardAccounts.surpriseCredits} - 1`,
        dailySpinsDate: todayKey,
        dailySpinsCount: spinsToday + 1,
        updatedAt: now,
      })
      .where(and(eq(rewardAccounts.userId, userId), gt(rewardAccounts.surpriseCredits, 0)))
      .returning();

    if (!decremented[0]) {
      throw new RewardsError(
        'No Mystery Box spins available. Complete orders or redeem points to unlock one!',
        400,
        'NO_SPINS',
      );
    }

    // Weighted server-side random outcome
    const roll = crypto.randomInt(100);
    let rewardTitle = '';
    let rewardSubtitle = '';
    let pointsWon = 0;
    let xpWon = 0;
    let voucherCode: string | null = null;

    if (roll < 40) {
      pointsWon = 60;
      xpWon = 60;
      rewardTitle = '+60 Genie Points';
      rewardSubtitle = 'Surprise pouch dropped into your wallet!';
    } else if (roll < 70) {
      pointsWon = 30;
      xpWon = 140;
      rewardTitle = '+140 XP Boost';
      rewardSubtitle = 'Accelerated climb to your next foodie level!';
    } else if (roll < 90) {
      pointsWon = 120;
      xpWon = 80;
      rewardTitle = '+120 Bonus Points!';
      rewardSubtitle = 'Rare golden coin drop from Genie!';
    } else {
      pointsWon = 25;
      xpWon = 100;
      voucherCode = `REWARD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      rewardTitle = 'Jackpot: ₹40 Off Voucher!';
      rewardSubtitle = `Use code ${voucherCode} on any order over ₹200.`;
      await tx.insert(rewardRedemptions).values({
        code: voucherCode,
        userId,
        catalogKey: 'mystery_voucher_40',
        title: 'Surprise ₹40 Off Voucher',
        discountAmount: 40,
        minOrderAmount: 200,
        pointsCost: 0,
        status: 'ACTIVE',
        expiresAt: new Date(now.getTime() + REWARD_LIMITS.voucherExpiryDays * 86400000),
      });
    }

    const refKey = `surprise:${userId}:${crypto.randomBytes(8).toString('hex')}`;
    await tx.insert(rewardTransactions).values({
      userId,
      type: 'SURPRISE_REWARD',
      pointsDelta: pointsWon,
      xpDelta: xpWon,
      description: `Mystery Box: ${rewardTitle}`,
      referenceKey: refKey,
    });

    const nextXp = decremented[0].xp + xpWon;
    const prevLevel = decremented[0].level;
    const nextLevel = computeLevelFromXp(nextXp);
    const celebrations: RewardCelebration[] = [
      makeCelebration('SURPRISE', rewardTitle, rewardSubtitle, { points: pointsWon, xp: xpWon }),
    ];
    if (nextLevel.level > prevLevel) {
      celebrations.push(
        makeCelebration(
          'LEVEL_UP',
          `Level ${nextLevel.level}: ${nextLevel.title}`,
          nextLevel.perk,
          { newLevel: nextLevel.level },
        ),
      );
    }

    await tx
      .update(rewardAccounts)
      .set({
        xp: nextXp,
        level: nextLevel.level,
        pointsBalance: decremented[0].pointsBalance + pointsWon,
        lifetimePointsEarned: decremented[0].lifetimePointsEarned + pointsWon,
        unseenCelebrations: appendCelebrations(decremented[0].unseenCelebrations, celebrations),
        updatedAt: now,
      })
      .where(eq(rewardAccounts.userId, userId));

    return {
      title: rewardTitle,
      subtitle: rewardSubtitle,
      pointsWon,
      xpWon,
      voucherCode,
      newBalance: decremented[0].pointsBalance + pointsWon,
      surpriseCreditsLeft: decremented[0].surpriseCredits,
      newLevel: nextLevel.level,
    };
  });
}

export async function applyReferralCode(userId: number, rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  if (!/^TG-[A-F0-9]{6}$/.test(code)) {
    throw new RewardsError('Enter a valid referral code (e.g., TG-A1B2C3).', 400, 'INVALID_CODE');
  }

  const acc = await ensureRewardAccount(userId);
  if (acc.referralCode === code) {
    throw new RewardsError('You cannot use your own referral code.', 400, 'SELF_REFERRAL');
  }
  if (acc.referredByUserId) {
    throw new RewardsError('You have already applied a referral code.', 409, 'ALREADY_REFERRED');
  }

  const [referrer] = await db
    .select()
    .from(rewardAccounts)
    .where(eq(rewardAccounts.referralCode, code))
    .limit(1);

  if (!referrer) {
    throw new RewardsError('Referral code not found.', 404, 'REFERRAL_NOT_FOUND');
  }

  const [{ existingRefs }] = await db
    .select({ existingRefs: sql<number>`count(*)::int` })
    .from(referrals)
    .where(eq(referrals.referrerUserId, referrer.userId));

  if (existingRefs >= REWARD_LIMITS.maxRewardedReferrals) {
    throw new RewardsError('This referral code has reached its invite limit.', 409, 'REFERRAL_FULL');
  }

  await db.transaction(async (tx) => {
    await tx.insert(referrals).values({
      referrerUserId: referrer.userId,
      referredUserId: userId,
      referralCode: code,
      status: 'PENDING',
    });
    await tx
      .update(rewardAccounts)
      .set({ referredByUserId: referrer.userId, updatedAt: new Date() })
      .where(eq(rewardAccounts.userId, userId));
  });

  return {
    applied: true,
    code,
    message: 'Referral linked! Complete your first delivered order to unlock +100 pts for you and +150 pts for your friend.',
  };
}

export async function acknowledgeCelebrations(userId: number) {
  await ensureRewardAccount(userId);
  await db
    .update(rewardAccounts)
    .set({ unseenCelebrations: [], updatedAt: new Date() })
    .where(eq(rewardAccounts.userId, userId));
  return { ok: true };
}

export async function validateActiveVoucherForSubtotal(
  userId: number,
  code: string | null | undefined,
  subtotal: number,
): Promise<{
  code: string;
  title: string;
  discountAmount: number;
  minOrderAmount: number;
} | null> {
  if (!code) return null;
  const normalized = code.trim().toUpperCase();
  const [voucher] = await db
    .select()
    .from(rewardRedemptions)
    .where(
      and(
        eq(rewardRedemptions.code, normalized),
        eq(rewardRedemptions.userId, userId),
        eq(rewardRedemptions.status, 'ACTIVE'),
      ),
    )
    .limit(1);

  if (!voucher) return null;
  if (new Date(voucher.expiresAt).getTime() < Date.now()) return null;
  if (subtotal < voucher.minOrderAmount) return null;

  return {
    code: voucher.code,
    title: voucher.title,
    discountAmount: voucher.discountAmount,
    minOrderAmount: voucher.minOrderAmount,
  };
}

export async function getRewardsDashboard(userId: number) {
  const account = await ensureRewardAccount(userId);
  const now = new Date();
  const todayKey = getUtcDateKey(now);
  const weekKey = getIsoWeekKey(now);

  const stats = await computeUserOrderStats(userId, todayKey, weekKey);
  const levelInfo = computeLevelFromXp(account.xp);

  // Badges with live progress
  const unlockedRows = await db
    .select()
    .from(userBadges)
    .where(eq(userBadges.userId, userId));
  const unlockedMap = new Map(unlockedRows.map((b) => [b.badgeKey, b.unlockedAt.toISOString()]));

  const badgeProgressMap: Record<string, number> = {
    first_feast: stats.totalDelivered,
    feast_master: stats.totalDelivered,
    streak_3: account.longestStreak,
    streak_7: account.longestStreak,
    cuisine_explorer: stats.distinctCuisines,
    spice_warrior: stats.spice4Orders,
    veg_champion: stats.vegOrders,
    big_saver: stats.voucherOrders,
    high_roller: stats.lifetimeSpend,
    referral_host: stats.qualifiedReferrals,
  };

  const badges = BADGE_DEFINITIONS.map((def) => ({
    ...def,
    progress: Math.min(def.target, badgeProgressMap[def.key] ?? 0),
    unlockedAt: unlockedMap.get(def.key) ?? null,
    unlocked: unlockedMap.has(def.key),
  }));

  // Active daily challenges & weekly quests
  const challengeRows = await db
    .select()
    .from(userChallenges)
    .where(
      and(
        eq(userChallenges.userId, userId),
        inArray(userChallenges.periodKey, [todayKey, weekKey]),
      ),
    );
  const chMap = new Map(challengeRows.map((r) => [`${r.challengeKey}:${r.periodKey}`, r]));

  const liveProgress: Record<string, number> = {
    daily_order: stats.todayOrders,
    daily_spicy: stats.todaySpicyOrders,
    daily_budget_saver: stats.todayFeastOrders,
    weekly_trio: stats.weekOrders,
    weekly_cuisines: stats.weekCuisines,
    weekly_spend: stats.weekSpend,
  };

  const challenges = CHALLENGE_DEFINITIONS.map((def) => {
    const periodKey = def.cadence === 'daily' ? todayKey : weekKey;
    const row = chMap.get(`${def.key}:${periodKey}`);
    const progress = Math.min(def.target, row?.progress ?? liveProgress[def.key] ?? 0);
    const completed = Boolean(row?.completedAt) || progress >= def.target;
    const claimed = Boolean(row?.claimedAt);
    return {
      ...def,
      periodKey,
      progress,
      completed,
      claimed,
      canClaim: Boolean(row?.completedAt) && !claimed,
    };
  });

  // Personalized milestones
  const milestones = [
    {
      key: 'next_level',
      title: levelInfo.nextLevelXp ? `Reach Level ${levelInfo.level + 1}` : 'Max Level Reached',
      current: account.xp,
      target: levelInfo.nextLevelXp ?? account.xp,
      rewardHint: levelInfo.nextLevelXp
        ? `${Math.max(0, levelInfo.nextLevelXp - account.xp)} XP to go`
        : 'Genie Legend achieved!',
    },
    {
      key: 'order_milestone',
      title: stats.totalDelivered < 5 ? 'Complete 5 Delivered Orders' : 'Complete 10 Delivered Orders',
      current: stats.totalDelivered,
      target: stats.totalDelivered < 5 ? 5 : 10,
      rewardHint: stats.totalDelivered < 5 ? 'Unlocks Feast Master badge (+150 pts)' : 'Bonus Mystery Box streak',
    },
    {
      key: 'cuisine_milestone',
      title: 'Explore 3 Distinct Cuisines',
      current: Math.min(3, stats.distinctCuisines),
      target: 3,
      rewardHint: '+100 pts & Cuisine Explorer badge',
    },
    {
      key: 'spend_milestone',
      title: 'Lifetime Dining ₹2,000',
      current: Math.min(2000, stats.lifetimeSpend),
      target: 2000,
      rewardHint: '+180 pts & Grand Patron badge',
    },
  ];

  // Active & past vouchers
  const vouchers = await db
    .select()
    .from(rewardRedemptions)
    .where(eq(rewardRedemptions.userId, userId))
    .orderBy(desc(rewardRedemptions.createdAt))
    .limit(20);

  // Recent ledger transactions
  const transactions = await db
    .select()
    .from(rewardTransactions)
    .where(eq(rewardTransactions.userId, userId))
    .orderBy(desc(rewardTransactions.createdAt))
    .limit(30);

  // Referrals made by user
  const myReferrals = await db
    .select({
      id: referrals.id,
      status: referrals.status,
      rewardedAt: referrals.rewardedAt,
      createdAt: referrals.createdAt,
      referredName: users.name,
    })
    .from(referrals)
    .innerJoin(users, eq(referrals.referredUserId, users.id))
    .where(eq(referrals.referrerUserId, userId))
    .orderBy(desc(referrals.createdAt))
    .limit(20);

  // Privacy-safe top 15 leaderboard
  const topAccounts = await db
    .select({
      userId: rewardAccounts.userId,
      xp: rewardAccounts.xp,
      level: rewardAccounts.level,
      currentStreak: rewardAccounts.currentStreak,
      name: users.name,
      city: userProfiles.city,
    })
    .from(rewardAccounts)
    .innerJoin(users, eq(rewardAccounts.userId, users.id))
    .leftJoin(userProfiles, eq(rewardAccounts.userId, userProfiles.userId))
    .orderBy(desc(rewardAccounts.xp), desc(rewardAccounts.currentStreak))
    .limit(15);

  const badgeCounts = await db
    .select({
      userId: userBadges.userId,
      cnt: sql<number>`count(*)::int`,
    })
    .from(userBadges)
    .groupBy(userBadges.userId);
  const badgeCountMap = new Map(badgeCounts.map((r) => [r.userId, r.cnt]));

  const leaderboard = topAccounts.map((row, idx) => {
    const cleanName = row.name?.trim() || 'Foodie';
    const parts = cleanName.split(/\s+/);
    const displayName =
      parts.length > 1 ? `${parts[0]} ${parts[1][0].toUpperCase()}.` : parts[0];
    return {
      rank: idx + 1,
      displayName,
      city: row.city ?? 'India',
      level: row.level,
      levelTitle: computeLevelFromXp(row.xp).title,
      xp: row.xp,
      streak: row.currentStreak,
      badgesCount: badgeCountMap.get(row.userId) ?? 0,
      isCurrentUser: row.userId === userId,
    };
  });

  const [{ higherCount }] = await db
    .select({ higherCount: sql<number>`count(*)::int` })
    .from(rewardAccounts)
    .where(gt(rewardAccounts.xp, account.xp));

  return {
    account: {
      xp: account.xp,
      pointsBalance: account.pointsBalance,
      lifetimePointsEarned: account.lifetimePointsEarned,
      level: levelInfo.level,
      levelTitle: levelInfo.title,
      levelPerk: levelInfo.perk,
      currentLevelXp: levelInfo.currentLevelXp,
      nextLevelXp: levelInfo.nextLevelXp,
      levelProgressPercent: levelInfo.progressPercent,
      currentStreak: account.currentStreak,
      longestStreak: account.longestStreak,
      surpriseCredits: account.surpriseCredits,
      referralCode: account.referralCode,
      hasAppliedReferral: Boolean(account.referredByUserId),
      rank: higherCount + 1,
      dailyOrdersRewardedToday:
        account.dailyOrdersRewardedDate === todayKey ? account.dailyOrdersRewardedCount : 0,
      dailyRedemptionsUsedToday:
        account.dailyRedemptionsDate === todayKey ? account.dailyRedemptionsCount : 0,
      dailySpinsUsedToday: account.dailySpinsDate === todayKey ? account.dailySpinsCount : 0,
      unseenCelebrations: account.unseenCelebrations,
    },
    stats,
    limits: REWARD_LIMITS,
    badges,
    challenges,
    milestones,
    catalog: REWARD_CATALOG,
    vouchers: vouchers.map((v) => ({
      ...v,
      expiresAt: v.expiresAt.toISOString(),
      createdAt: v.createdAt.toISOString(),
    })),
    transactions: transactions.map((t) => ({
      ...t,
      createdAt: t.createdAt.toISOString(),
    })),
    referrals: {
      code: account.referralCode,
      qualifiedCount: myReferrals.filter((r) => r.status === 'QUALIFIED').length,
      pendingCount: myReferrals.filter((r) => r.status === 'PENDING').length,
      maxAllowed: REWARD_LIMITS.maxRewardedReferrals,
      list: myReferrals.map((r) => ({
        id: r.id,
        friendName: r.referredName?.trim().split(/\s+/)[0] || 'Friend',
        status: r.status,
        rewardedAt: r.rewardedAt ? r.rewardedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      })),
    },
    leaderboard,
  };
}
