import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  carts,
  dishes,
  groupFeastItems,
  groupFeastMembers,
  groupFeasts,
  invoices,
  orderConfirmations,
  orderItems,
  orders,
  orderStatusHistory,
  paymentTransactions,
  restaurants,
  users,
  type GroupSplitMode,
  type InvoiceLineItem,
  type PaymentMethodType,
  type SnapshotItem,
  type VegType,
} from '../db/schema.ts';
import { CITY_COORDINATES, ensureUserProfile, normalizeCity } from '../db/users.ts';
import { APP_CONFIG } from './config.ts';
import { CommerceError, computeCartHash } from './commerce.ts';
import { calculateEta, calculateOrderTotals } from './eta.ts';
import { emitGroupUpdate, emitOrderUpdate } from './events.ts';
import { checkDishSafety } from './guardrails.ts';
import { PAYMENT_METHOD_LABELS } from './payments.ts';
import { scheduleOrderSimulation } from './simulator.ts';
import { resolveDishImageEntry, resolveRestaurantImageEntry } from '../lib/imageRegistry.ts';
import type { GroupFeastDetail, GroupFeastSummary } from '../types.ts';

const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/;
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateInviteCode(): string {
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += INVITE_ALPHABET[bytes[i]! % INVITE_ALPHABET.length];
  }
  return `FEAST-${suffix}`;
}

function normalizeInviteCode(code: string): string {
  return code.trim().toUpperCase();
}

async function resolveHostLocation(hostUserId: number) {
  const profile = await ensureUserProfile(hostUserId);
  const coords = CITY_COORDINATES[normalizeCity(profile.city)] ?? CITY_COORDINATES['Bengaluru'];
  return {
    city: profile.city,
    address: profile.defaultAddressText || coords.address,
    lat: profile.defaultLat ?? coords.lat,
    lng: profile.defaultLng ?? coords.lng,
  };
}

function computeMemberShares(params: {
  members: Array<{ userId: number; role: 'host' | 'member'; itemsSubtotal: number }>;
  splitMode: GroupSplitMode;
  subtotal: number;
  total: number;
}): Map<number, number> {
  const shares = new Map<number, number>();
  const { members, splitMode, subtotal, total } = params;
  if (members.length === 0 || total <= 0) {
    for (const m of members) shares.set(m.userId, 0);
    return shares;
  }

  const host = members.find((m) => m.role === 'host') ?? members[0]!;

  if (splitMode === 'equal') {
    const participants = members.filter((m) => m.itemsSubtotal > 0);
    const splitPool = participants.length > 0 ? participants : members;
    const baseShare = Math.floor(total / splitPool.length);
    const poolIds = new Set(splitPool.map((p) => p.userId));
    let running = 0;
    for (const m of members) {
      if (poolIds.has(m.userId)) {
        shares.set(m.userId, baseShare);
        running += baseShare;
      } else {
        shares.set(m.userId, 0);
      }
    }
    const delta = total - running;
    const absorberId = poolIds.has(host.userId) ? host.userId : splitPool[0]!.userId;
    shares.set(absorberId, (shares.get(absorberId) ?? 0) + delta);
    return shares;
  }

  // Proportional 'individual' split across subtotal, rounding remainder absorbed by host
  if (subtotal <= 0) {
    for (const m of members) shares.set(m.userId, 0);
    return shares;
  }

  let running = 0;
  for (const m of members) {
    if (m.itemsSubtotal <= 0) {
      shares.set(m.userId, 0);
      continue;
    }
    const share = Math.round((m.itemsSubtotal / subtotal) * total);
    shares.set(m.userId, share);
    running += share;
  }

  const delta = total - running;
  if (delta !== 0) {
    const nonZeroMembers = members.filter((m) => m.itemsSubtotal > 0);
    const absorber = nonZeroMembers.find((m) => m.userId === host.userId) ?? nonZeroMembers[0] ?? host;
    shares.set(absorber.userId, Math.max(0, (shares.get(absorber.userId) ?? 0) + delta));
  }

  return shares;
}

export async function createGroupFeast(
  userId: number,
  params: {
    restaurantId: string;
    title: string;
    splitMode?: GroupSplitMode;
  },
): Promise<GroupFeastDetail> {
  const title = params.title.trim();
  if (title.length < 2 || title.length > 80) {
    throw new CommerceError('Group title must be between 2 and 80 characters.', 400, 'INVALID_TITLE');
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, params.restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new CommerceError('Restaurant not found.', 404, 'RESTAURANT_NOT_FOUND');
  }
  if (!restaurant.isOpen) {
    throw new CommerceError(
      `${restaurant.name} is currently closed. Choose an open restaurant for your Group Feast.`,
      409,
      'RESTAURANT_CLOSED',
    );
  }

  const [user] = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) {
    throw new CommerceError('User not found.', 404, 'USER_NOT_FOUND');
  }

  const displayName = user.name?.trim() || user.email.split('@')[0] || 'Host';
  const groupId = `grp_${crypto.randomBytes(6).toString('hex')}`;
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const splitMode: GroupSplitMode = params.splitMode === 'equal' ? 'equal' : 'individual';

  let inviteCode = generateInviteCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const [existing] = await db
      .select({ id: groupFeasts.id })
      .from(groupFeasts)
      .where(eq(groupFeasts.inviteCode, inviteCode))
      .limit(1);
    if (!existing) break;
    inviteCode = generateInviteCode();
  }

  await db.transaction(async (tx) => {
    await tx.insert(groupFeasts).values({
      id: groupId,
      inviteCode,
      title,
      hostUserId: userId,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      city: restaurant.city,
      status: 'OPEN',
      splitMode,
      expiresAt,
    });
    await tx.insert(groupFeastMembers).values({
      groupId,
      userId,
      displayName,
      role: 'host',
      isReady: false,
    });
  });

  emitGroupUpdate({
    groupId,
    actorUserId: userId,
    action: 'created',
    timestamp: new Date().toISOString(),
  });

  return getGroupFeastDetail(userId, groupId);
}

export async function listMyGroupFeasts(userId: number): Promise<GroupFeastSummary[]> {
  const memberships = await db
    .select({ groupId: groupFeastMembers.groupId })
    .from(groupFeastMembers)
    .where(eq(groupFeastMembers.userId, userId));

  if (memberships.length === 0) return [];

  const groupIds = memberships.map((m) => m.groupId);
  const groups = await db
    .select()
    .from(groupFeasts)
    .where(inArray(groupFeasts.id, groupIds))
    .orderBy(desc(groupFeasts.updatedAt));

  const allMembers = await db
    .select({ groupId: groupFeastMembers.groupId })
    .from(groupFeastMembers)
    .where(inArray(groupFeastMembers.groupId, groupIds));

  const allItems = await db
    .select({
      groupId: groupFeastItems.groupId,
      quantity: groupFeastItems.quantity,
      unitPrice: groupFeastItems.unitPrice,
    })
    .from(groupFeastItems)
    .where(inArray(groupFeastItems.groupId, groupIds));

  const memberCountMap = new Map<string, number>();
  for (const m of allMembers) {
    memberCountMap.set(m.groupId, (memberCountMap.get(m.groupId) ?? 0) + 1);
  }

  const itemCountMap = new Map<string, number>();
  const subtotalMap = new Map<string, number>();
  for (const i of allItems) {
    itemCountMap.set(i.groupId, (itemCountMap.get(i.groupId) ?? 0) + i.quantity);
    subtotalMap.set(i.groupId, (subtotalMap.get(i.groupId) ?? 0) + i.quantity * i.unitPrice);
  }

  const restIds = Array.from(new Set(groups.map((g) => g.restaurantId)));
  const restRows = restIds.length
    ? await db
        .select({
          id: restaurants.id,
          cuisine: restaurants.cuisine,
          imageUrl: restaurants.imageUrl,
        })
        .from(restaurants)
        .where(inArray(restaurants.id, restIds))
    : [];
  const restImgMap = new Map(
    restRows.map((r) => [
      r.id,
      r.imageUrl ?? resolveRestaurantImageEntry(r.id, r.cuisine).imageUrl,
    ]),
  );

  return groups.map((g) => ({
    id: g.id,
    inviteCode: g.inviteCode,
    title: g.title,
    hostUserId: g.hostUserId,
    restaurantId: g.restaurantId,
    restaurantName: g.restaurantName,
    city: g.city,
    imageUrl: restImgMap.get(g.restaurantId) ?? resolveRestaurantImageEntry(g.restaurantId).imageUrl,
    status: g.status,
    splitMode: g.splitMode,
    memberCount: memberCountMap.get(g.id) ?? 0,
    itemCount: itemCountMap.get(g.id) ?? 0,
    subtotal: subtotalMap.get(g.id) ?? 0,
    placedOrderId: g.placedOrderId,
    isHost: g.hostUserId === userId,
    expiresAt: g.expiresAt.toISOString(),
    createdAt: g.createdAt.toISOString(),
  }));
}

/**
 * Returns only non-private metadata for an invite code (no member names or dishes).
 */
export async function previewGroupInvite(rawCode: string) {
  const code = normalizeInviteCode(rawCode);
  const [group] = await db
    .select()
    .from(groupFeasts)
    .where(eq(groupFeasts.inviteCode, code))
    .limit(1);

  if (!group) {
    throw new CommerceError('Invalid invite code. Please check with your group host.', 404, 'INVITE_NOT_FOUND');
  }

  const members = await db
    .select({ id: groupFeastMembers.id })
    .from(groupFeastMembers)
    .where(eq(groupFeastMembers.groupId, group.id));

  return {
    id: group.id,
    inviteCode: group.inviteCode,
    title: group.title,
    restaurantId: group.restaurantId,
    restaurantName: group.restaurantName,
    city: group.city,
    status: group.status,
    splitMode: group.splitMode,
    memberCount: members.length,
    isExpired: new Date(group.expiresAt).getTime() < Date.now(),
    expiresAt: group.expiresAt.toISOString(),
  };
}

export async function joinGroupFeast(userId: number, rawCode: string): Promise<GroupFeastDetail> {
  const code = normalizeInviteCode(rawCode);
  const [group] = await db
    .select()
    .from(groupFeasts)
    .where(eq(groupFeasts.inviteCode, code))
    .limit(1);

  if (!group) {
    throw new CommerceError('Invite code not found.', 404, 'INVITE_NOT_FOUND');
  }
  if (group.status !== 'OPEN') {
    throw new CommerceError(
      `This Group Feast is currently ${group.status} and cannot accept new members.`,
      409,
      'GROUP_NOT_OPEN',
    );
  }
  if (new Date(group.expiresAt).getTime() < Date.now()) {
    throw new CommerceError('This Group Feast invitation has expired.', 410, 'GROUP_EXPIRED');
  }

  const [existing] = await db
    .select()
    .from(groupFeastMembers)
    .where(and(eq(groupFeastMembers.groupId, group.id), eq(groupFeastMembers.userId, userId)))
    .limit(1);

  if (!existing) {
    const [user] = await db
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const displayName = user?.name?.trim() || user?.email?.split('@')[0] || 'Guest';

    await db.insert(groupFeastMembers).values({
      groupId: group.id,
      userId,
      displayName,
      role: 'member',
      isReady: false,
    });
    await db
      .update(groupFeasts)
      .set({ updatedAt: new Date() })
      .where(eq(groupFeasts.id, group.id));

    emitGroupUpdate({
      groupId: group.id,
      actorUserId: userId,
      action: 'member_joined',
      timestamp: new Date().toISOString(),
    });
  }

  return getGroupFeastDetail(userId, group.id);
}

export async function getGroupFeastDetail(userId: number, groupId: string): Promise<GroupFeastDetail> {
  const [group] = await db
    .select()
    .from(groupFeasts)
    .where(eq(groupFeasts.id, groupId))
    .limit(1);

  if (!group) {
    throw new CommerceError('Group Feast not found.', 404, 'GROUP_NOT_FOUND');
  }

  const members = await db
    .select()
    .from(groupFeastMembers)
    .where(eq(groupFeastMembers.groupId, groupId))
    .orderBy(asc(groupFeastMembers.joinedAt));

  const isMember = members.some((m) => m.userId === userId);
  if (!isMember) {
    throw new CommerceError(
      'You must join this Group Feast via invite code before viewing its shared cart.',
      403,
      'NOT_GROUP_MEMBER',
    );
  }

  const items = await db
    .select()
    .from(groupFeastItems)
    .where(eq(groupFeastItems.groupId, groupId))
    .orderBy(asc(groupFeastItems.createdAt));

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, group.restaurantId))
    .limit(1);

  const hostLoc = await resolveHostLocation(group.hostUserId);
  const maxPrep = items.length > 0 ? Math.max(...items.map((i) => i.prepMinutes), 15) : 18;
  const eta = restaurant
    ? calculateEta(maxPrep, restaurant.lat, restaurant.lng, hostLoc.lat, hostLoc.lng)
    : { distanceKm: 0, travelMinutes: 0, prepMinutes: maxPrep, etaMinutes: maxPrep };

  const subtotal = items.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
  const totals = calculateOrderTotals(subtotal, eta.distanceKm);

  const itemsByMember = new Map<number, typeof items>();
  for (const item of items) {
    const bucket = itemsByMember.get(item.memberUserId) ?? [];
    bucket.push(item);
    itemsByMember.set(item.memberUserId, bucket);
  }

  const shareInputs = members.map((m) => {
    const mItems = itemsByMember.get(m.userId) ?? [];
    return {
      userId: m.userId,
      role: m.role,
      itemsSubtotal: mItems.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0),
    };
  });
  const sharesMap = computeMemberShares({
    members: shareInputs,
    splitMode: group.splitMode,
    subtotal: totals.subtotal,
    total: totals.total,
  });

  const itemDishIds = Array.from(new Set(items.map((i) => i.dishId)));
  const itemDishRows = itemDishIds.length
    ? await db
        .select({ id: dishes.id, imageUrl: dishes.imageUrl })
        .from(dishes)
        .where(inArray(dishes.id, itemDishIds))
    : [];
  const itemDishImgMap = new Map(itemDishRows.map((d) => [d.id, d.imageUrl]));

  return {
    id: group.id,
    inviteCode: group.inviteCode,
    title: group.title,
    hostUserId: group.hostUserId,
    restaurantId: group.restaurantId,
    restaurantName: group.restaurantName,
    city: group.city,
    imageUrl:
      restaurant?.imageUrl ??
      resolveRestaurantImageEntry(group.restaurantId, restaurant?.cuisine).imageUrl,
    status: group.status,
    splitMode: group.splitMode,
    placedOrderId: group.placedOrderId,
    expiresAt: group.expiresAt.toISOString(),
    createdAt: group.createdAt.toISOString(),
    isHost: group.hostUserId === userId,
    subtotal: totals.subtotal,
    discount: totals.discount,
    discountLabel: totals.discountLabel,
    taxableAmount: totals.taxableAmount,
    cgst: totals.cgst,
    sgst: totals.sgst,
    taxes: totals.taxes,
    deliveryFee: totals.deliveryFee,
    total: totals.total,
    distanceKm: eta.distanceKm,
    etaMinutes: eta.etaMinutes,
    members: members.map((m) => {
      const mItems = itemsByMember.get(m.userId) ?? [];
      const itemsSubtotal = mItems.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
      return {
        userId: m.userId,
        displayName: m.displayName,
        role: m.role,
        isReady: m.isReady,
        itemCount: mItems.reduce((acc, i) => acc + i.quantity, 0),
        itemsSubtotal,
        shareAmount: sharesMap.get(m.userId) ?? 0,
        items: mItems.map((i) => ({
          id: i.id,
          dishId: i.dishId,
          dishName: i.dishName,
          imageUrl:
            itemDishImgMap.get(i.dishId) ??
            resolveDishImageEntry(i.dishName, restaurant?.cuisine).imageUrl,
          unitPrice: i.unitPrice,
          quantity: i.quantity,
          lineTotal: i.unitPrice * i.quantity,
          vegType: i.vegType as VegType,
          jainFriendly: i.jainFriendly,
          allergens: i.allergens ?? [],
          spiceLevel: i.spiceLevel,
        })),
      };
    }),
  };
}

async function assertMemberAndOpenGroup(userId: number, groupId: string) {
  const [group] = await db
    .select()
    .from(groupFeasts)
    .where(eq(groupFeasts.id, groupId))
    .limit(1);
  if (!group) {
    throw new CommerceError('Group Feast not found.', 404, 'GROUP_NOT_FOUND');
  }
  const [member] = await db
    .select()
    .from(groupFeastMembers)
    .where(and(eq(groupFeastMembers.groupId, groupId), eq(groupFeastMembers.userId, userId)))
    .limit(1);
  if (!member) {
    throw new CommerceError('You are not a member of this Group Feast.', 403, 'NOT_GROUP_MEMBER');
  }
  if (group.status !== 'OPEN') {
    throw new CommerceError(
      `This Group Feast is ${group.status} and cannot be modified.`,
      409,
      'GROUP_NOT_OPEN',
    );
  }
  if (new Date(group.expiresAt).getTime() < Date.now()) {
    throw new CommerceError('This Group Feast has expired.', 410, 'GROUP_EXPIRED');
  }
  return { group, member };
}

export async function addGroupFeastItem(
  userId: number,
  groupId: string,
  params: { dishId: string; quantity?: number },
): Promise<GroupFeastDetail> {
  const { group } = await assertMemberAndOpenGroup(userId, groupId);
  const quantity = Math.max(1, Math.min(25, Math.round(params.quantity ?? 1)));

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, group.restaurantId))
    .limit(1);
  if (!restaurant || !restaurant.isOpen) {
    throw new CommerceError('This restaurant is currently closed.', 409, 'RESTAURANT_CLOSED');
  }

  const [dish] = await db
    .select()
    .from(dishes)
    .where(eq(dishes.id, params.dishId))
    .limit(1);
  if (!dish) {
    throw new CommerceError('Dish not found.', 404, 'DISH_NOT_FOUND');
  }
  if (dish.restaurantId !== group.restaurantId) {
    throw new CommerceError(
      `All Group Feast dishes must come from ${group.restaurantName}.`,
      400,
      'WRONG_RESTAURANT',
    );
  }

  // Strictly enforce the adding member's personal diet & allergen guardrails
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
      safety.reason ?? 'Dish blocked by your dietary safety profile.',
      422,
      safety.code ?? 'SAFETY_VIOLATION',
    );
  }

  const [existing] = await db
    .select()
    .from(groupFeastItems)
    .where(
      and(
        eq(groupFeastItems.groupId, groupId),
        eq(groupFeastItems.memberUserId, userId),
        eq(groupFeastItems.dishId, dish.id),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .update(groupFeastItems)
      .set({
        quantity: Math.min(25, existing.quantity + quantity),
        unitPrice: dish.price,
        updatedAt: new Date(),
      })
      .where(eq(groupFeastItems.id, existing.id));
  } else {
    await db.insert(groupFeastItems).values({
      groupId,
      memberUserId: userId,
      dishId: dish.id,
      dishName: dish.name,
      unitPrice: dish.price,
      quantity,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens ?? [],
      spiceLevel: dish.spiceLevel,
      prepMinutes: dish.prepMinutes,
    });
  }

  await db
    .update(groupFeastMembers)
    .set({ isReady: false })
    .where(and(eq(groupFeastMembers.groupId, groupId), eq(groupFeastMembers.userId, userId)));
  await db
    .update(groupFeasts)
    .set({ updatedAt: new Date() })
    .where(eq(groupFeasts.id, groupId));

  emitGroupUpdate({
    groupId,
    actorUserId: userId,
    action: 'item_added',
    timestamp: new Date().toISOString(),
  });

  return getGroupFeastDetail(userId, groupId);
}

export async function updateGroupFeastItemQty(
  userId: number,
  groupId: string,
  itemId: number,
  quantity: number,
): Promise<GroupFeastDetail> {
  await assertMemberAndOpenGroup(userId, groupId);

  const [item] = await db
    .select()
    .from(groupFeastItems)
    .where(and(eq(groupFeastItems.id, itemId), eq(groupFeastItems.groupId, groupId)))
    .limit(1);

  if (!item) {
    throw new CommerceError('Group cart item not found.', 404, 'ITEM_NOT_FOUND');
  }
  if (item.memberUserId !== userId) {
    throw new CommerceError(
      'You can only edit or remove dishes that you added to the Group Feast.',
      403,
      'FORBIDDEN_ITEM_EDIT',
    );
  }

  if (quantity <= 0) {
    await db.delete(groupFeastItems).where(eq(groupFeastItems.id, itemId));
  } else {
    await db
      .update(groupFeastItems)
      .set({ quantity: Math.min(25, Math.round(quantity)), updatedAt: new Date() })
      .where(eq(groupFeastItems.id, itemId));
  }

  await db
    .update(groupFeasts)
    .set({ updatedAt: new Date() })
    .where(eq(groupFeasts.id, groupId));

  emitGroupUpdate({
    groupId,
    actorUserId: userId,
    action: 'item_updated',
    timestamp: new Date().toISOString(),
  });

  return getGroupFeastDetail(userId, groupId);
}

export async function toggleGroupReady(
  userId: number,
  groupId: string,
  isReady: boolean,
): Promise<GroupFeastDetail> {
  await assertMemberAndOpenGroup(userId, groupId);
  await db
    .update(groupFeastMembers)
    .set({ isReady: Boolean(isReady) })
    .where(and(eq(groupFeastMembers.groupId, groupId), eq(groupFeastMembers.userId, userId)));
  await db
    .update(groupFeasts)
    .set({ updatedAt: new Date() })
    .where(eq(groupFeasts.id, groupId));

  emitGroupUpdate({
    groupId,
    actorUserId: userId,
    action: 'ready_toggled',
    timestamp: new Date().toISOString(),
  });

  return getGroupFeastDetail(userId, groupId);
}

export async function updateGroupSplitMode(
  userId: number,
  groupId: string,
  splitMode: GroupSplitMode,
): Promise<GroupFeastDetail> {
  const [group] = await db
    .select()
    .from(groupFeasts)
    .where(eq(groupFeasts.id, groupId))
    .limit(1);
  if (!group) {
    throw new CommerceError('Group Feast not found.', 404, 'GROUP_NOT_FOUND');
  }
  if (group.hostUserId !== userId) {
    throw new CommerceError('Only the Group Feast host can change the bill split mode.', 403, 'HOST_ONLY');
  }
  if (group.status !== 'OPEN' && group.status !== 'LOCKED') {
    throw new CommerceError('Split mode cannot be changed after checkout or cancellation.', 409, 'GROUP_CLOSED');
  }

  await db
    .update(groupFeasts)
    .set({ splitMode: splitMode === 'equal' ? 'equal' : 'individual', updatedAt: new Date() })
    .where(eq(groupFeasts.id, groupId));

  emitGroupUpdate({
    groupId,
    actorUserId: userId,
    action: 'split_changed',
    timestamp: new Date().toISOString(),
  });

  return getGroupFeastDetail(userId, groupId);
}

export async function cancelGroupFeast(userId: number, groupId: string): Promise<GroupFeastDetail> {
  const [group] = await db
    .select()
    .from(groupFeasts)
    .where(eq(groupFeasts.id, groupId))
    .limit(1);
  if (!group) {
    throw new CommerceError('Group Feast not found.', 404, 'GROUP_NOT_FOUND');
  }
  if (group.hostUserId !== userId) {
    throw new CommerceError('Only the Group Feast host can cancel this group order.', 403, 'HOST_ONLY');
  }
  if (group.status === 'ORDERED') {
    throw new CommerceError('This Group Feast has already been placed as an order.', 409, 'ALREADY_ORDERED');
  }

  await db
    .update(groupFeasts)
    .set({ status: 'CANCELLED', updatedAt: new Date() })
    .where(eq(groupFeasts.id, groupId));

  emitGroupUpdate({
    groupId,
    actorUserId: userId,
    action: 'cancelled',
    timestamp: new Date().toISOString(),
  });

  return getGroupFeastDetail(userId, groupId);
}

export async function checkoutGroupFeast(
  userId: number,
  groupId: string,
  params: {
    method: PaymentMethodType;
    upiId?: string;
    highValueApproved?: boolean;
  },
) {
  const [group] = await db
    .select()
    .from(groupFeasts)
    .where(eq(groupFeasts.id, groupId))
    .limit(1);
  if (!group) {
    throw new CommerceError('Group Feast not found.', 404, 'GROUP_NOT_FOUND');
  }
  if (group.hostUserId !== userId) {
    throw new CommerceError('Only the Group Feast host can complete checkout.', 403, 'HOST_ONLY');
  }
  if (group.status === 'ORDERED') {
    throw new CommerceError('This Group Feast order has already been placed.', 409, 'ALREADY_ORDERED');
  }
  if (group.status === 'CANCELLED') {
    throw new CommerceError('This Group Feast was cancelled.', 409, 'GROUP_CANCELLED');
  }
  if (new Date(group.expiresAt).getTime() < Date.now()) {
    throw new CommerceError('This Group Feast has expired.', 410, 'GROUP_EXPIRED');
  }

  const trimmedUpi = params.upiId?.trim() || '';
  if (trimmedUpi && !UPI_ID_REGEX.test(trimmedUpi)) {
    throw new CommerceError('Please enter a valid UPI ID (for example: name@upi).', 400, 'INVALID_UPI_ID');
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, group.restaurantId))
    .limit(1);
  if (!restaurant || !restaurant.isOpen) {
    throw new CommerceError('This restaurant is currently closed and cannot accept orders.', 409, 'RESTAURANT_CLOSED');
  }

  const items = await db
    .select()
    .from(groupFeastItems)
    .where(eq(groupFeastItems.groupId, groupId));
  if (items.length === 0) {
    throw new CommerceError('Add at least one dish before checking out the Group Feast.', 400, 'EMPTY_GROUP_CART');
  }

  // Re-fetch authoritative dish prices from DB
  const dishIds = Array.from(new Set(items.map((i) => i.dishId)));
  const dbDishes = await db.select().from(dishes).where(inArray(dishes.id, dishIds));
  const dishMap = new Map(dbDishes.map((d) => [d.id, d]));

  const members = await db
    .select()
    .from(groupFeastMembers)
    .where(eq(groupFeastMembers.groupId, groupId));
  const memberNameMap = new Map(members.map((m) => [m.userId, m.displayName]));

  // Aggregate by dishId for order_items & invoice, preserving authoritative prices
  const aggregatedMap = new Map<
    string,
    {
      dishId: string;
      name: string;
      quantity: number;
      unitPrice: number;
      vegType: VegType;
      jainFriendly: boolean;
      spiceLevel: number;
      allergens: string[];
      prepMinutes: number;
    }
  >();

  for (const item of items) {
    const dbDish = dishMap.get(item.dishId);
    if (!dbDish) {
      throw new CommerceError(`Dish "${item.dishName}" is no longer available.`, 409, 'DISH_UNAVAILABLE');
    }
    const existing = aggregatedMap.get(dbDish.id);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      aggregatedMap.set(dbDish.id, {
        dishId: dbDish.id,
        name: dbDish.name,
        quantity: item.quantity,
        unitPrice: dbDish.price,
        vegType: dbDish.vegType,
        jainFriendly: dbDish.jainFriendly,
        spiceLevel: dbDish.spiceLevel,
        allergens: dbDish.allergens ?? [],
        prepMinutes: dbDish.prepMinutes,
      });
    }
  }

  const aggregated = Array.from(aggregatedMap.values());
  const maxPrep = Math.max(...aggregated.map((i) => i.prepMinutes), 15);
  const hostLoc = await resolveHostLocation(userId);
  const eta = calculateEta(maxPrep, restaurant.lat, restaurant.lng, hostLoc.lat, hostLoc.lng);
  const subtotal = aggregated.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
  const totals = calculateOrderTotals(subtotal, eta.distanceKm);
  const requiresHighValueApproval = totals.total > APP_CONFIG.highValueApprovalThreshold;

  if (requiresHighValueApproval && !params.highValueApproved) {
    throw new CommerceError(
      `Group Feast total is ₹${totals.total}. Explicit high-value approval is required before placing orders over ₹${APP_CONFIG.highValueApprovalThreshold}.`,
      422,
      'HIGH_VALUE_APPROVAL_REQUIRED',
      { total: totals.total, threshold: APP_CONFIG.highValueApprovalThreshold },
    );
  }

  const isCod = params.method === 'cod';
  const baseLabel = PAYMENT_METHOD_LABELS[params.method];
  const methodLabel =
    !isCod &&
    trimmedUpi &&
    (params.method === 'upi' ||
      params.method === 'gpay' ||
      params.method === 'phonepe' ||
      params.method === 'paytm')
      ? `${baseLabel} · ${trimmedUpi}`
      : baseLabel;
  const paymentRef = isCod ? null : `TXN-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

  const [hostUser] = await db
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const now = new Date();
  const datePart = now.toISOString().slice(0, 10).replaceAll('-', '');
  const confirmationId = `conf_grp_${crypto.randomBytes(6).toString('hex')}`;
  const orderId = `ord_${crypto.randomBytes(8).toString('hex')}`;
  const invoiceNumber = `TG-INV-${datePart}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const snapshotItems: SnapshotItem[] = aggregated.map((i) => ({
    dishId: i.dishId,
    name: i.name,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    lineTotal: i.unitPrice * i.quantity,
    vegType: i.vegType,
    jainFriendly: i.jainFriendly,
    spiceLevel: i.spiceLevel,
    allergens: i.allergens,
    prepMinutes: i.prepMinutes,
  }));

  const invoiceItems: InvoiceLineItem[] = aggregated.map((i) => ({
    dishId: i.dishId,
    name: i.name,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    lineTotal: i.unitPrice * i.quantity,
    vegType: i.vegType,
    jainFriendly: i.jainFriendly,
  }));

  const cartHash = computeCartHash(userId, restaurant.id, aggregated);

  await db.transaction(async (tx) => {
    // Re-check status inside transaction to prevent double-checkout races
    const [lockedGroup] = await tx
      .select({ status: groupFeasts.status })
      .from(groupFeasts)
      .where(eq(groupFeasts.id, groupId))
      .limit(1);
    if (!lockedGroup || lockedGroup.status === 'ORDERED' || lockedGroup.status === 'CANCELLED') {
      throw new CommerceError('Group Feast was already checked out or cancelled.', 409, 'ALREADY_ORDERED');
    }

    // Ensure host has a cart row to satisfy order_confirmations.cart_id FK without modifying active items
    let [hostCart] = await tx
      .select({ id: carts.id })
      .from(carts)
      .where(eq(carts.userId, userId))
      .limit(1);
    if (!hostCart) {
      [hostCart] = await tx
        .insert(carts)
        .values({ userId, restaurantId: null, coinsToRedeem: 0 })
        .returning({ id: carts.id });
    }

    await tx.insert(orderConfirmations).values({
      id: confirmationId,
      userId,
      cartId: hostCart.id,
      restaurantId: restaurant.id,
      cartHash,
      subtotal: totals.subtotal,
      discount: totals.discount,
      discountLabel: totals.discountLabel,
      rewardCode: null,
      rewardDiscount: 0,
      coinsRedeemed: 0,
      coinsDiscount: 0,
      taxes: totals.taxes,
      deliveryFee: totals.deliveryFee,
      total: totals.total,
      etaMinutes: eta.etaMinutes,
      distanceKm: eta.distanceKm,
      deliveryAddress: hostLoc.address,
      deliveryLat: hostLoc.lat,
      deliveryLng: hostLoc.lng,
      requiresHighValueApproval,
      snapshotItems,
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
      usedAt: now,
    });

    await tx.insert(orders).values({
      id: orderId,
      userId,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      confirmationId,
      status: 'PLACED',
      subtotal: totals.subtotal,
      discount: totals.discount,
      discountLabel: totals.discountLabel,
      rewardCode: null,
      rewardDiscount: 0,
      coinsRedeemed: 0,
      coinsDiscount: 0,
      pointsEarned: 0,
      paymentMethod: methodLabel,
      paymentStatus: isCod ? 'COD_PENDING' : 'PAID',
      paymentRef,
      taxes: totals.taxes,
      deliveryFee: totals.deliveryFee,
      total: totals.total,
      etaMinutes: eta.etaMinutes,
      distanceKm: eta.distanceKm,
      deliveryAddress: hostLoc.address,
      deliveryLat: hostLoc.lat,
      deliveryLng: hostLoc.lng,
    });

    await tx.insert(orderItems).values(
      aggregated.map((i) => ({
        orderId,
        dishId: i.dishId,
        dishName: i.name,
        vegType: i.vegType,
        jainFriendly: i.jainFriendly,
        allergens: i.allergens,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        lineTotal: i.unitPrice * i.quantity,
      })),
    );

    const participantNames = Array.from(
      new Set(items.map((i) => memberNameMap.get(i.memberUserId) || 'Member')),
    ).join(', ');

    await tx.insert(orderStatusHistory).values({
      orderId,
      status: 'PLACED',
      note: `Group Feast "${group.title}" (${group.splitMode} split · ${participantNames}) placed via ${methodLabel}. Invoice ${invoiceNumber} generated.`,
    });

    await tx.insert(invoices).values({
      invoiceNumber,
      orderId,
      userId,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      restaurantCity: restaurant.city,
      customerName: hostUser?.name?.trim() || hostUser?.email?.split('@')[0] || 'Host',
      customerEmail: hostUser?.email || '',
      deliveryAddress: hostLoc.address,
      distanceKm: eta.distanceKm,
      items: invoiceItems,
      subtotal: totals.subtotal,
      discountAmount: totals.discount,
      discountLabel: totals.discountLabel,
      rewardCode: null,
      rewardDiscount: 0,
      coinsRedeemed: 0,
      coinsDiscount: 0,
      taxableAmount: totals.taxableAmount,
      cgst: totals.cgst,
      sgst: totals.sgst,
      taxes: totals.taxes,
      deliveryFee: totals.deliveryFee,
      finalTotal: totals.total,
      paymentStatus: isCod ? 'COD_PENDING' : 'PAID',
      paymentMethod: methodLabel,
      paymentRef,
      issuedAt: now,
    });

    const amountRupees = Math.max(1, Math.round(totals.total));
    await tx.insert(paymentTransactions).values({
      userId,
      orderId,
      confirmationId,
      provider: isCod ? 'cod' : 'direct',
      method: params.method,
      methodLabel,
      gatewayPaymentId: paymentRef,
      amountRupees,
      amountPaise: amountRupees * 100,
      currency: 'INR',
      status: isCod ? 'COD_PENDING' : 'PAID',
      isTestMode: APP_CONFIG.paymentTestMode,
    });

    await tx
      .update(groupFeasts)
      .set({
        status: 'ORDERED',
        placedOrderId: orderId,
        updatedAt: now,
      })
      .where(eq(groupFeasts.id, groupId));
  });

  emitGroupUpdate({
    groupId,
    actorUserId: userId,
    action: 'ordered',
    timestamp: now.toISOString(),
  });
  emitOrderUpdate({
    orderId,
    userId,
    status: 'PLACED',
    note: `Group Feast "${group.title}" placed at ${restaurant.name}.`,
    timestamp: now.toISOString(),
  });
  scheduleOrderSimulation(orderId);

  const updatedGroup = await getGroupFeastDetail(userId, groupId);
  return {
    group: updatedGroup,
    order: {
      id: orderId,
      invoiceNumber,
      restaurantName: restaurant.name,
      total: totals.total,
      paymentMethod: methodLabel,
      paymentStatus: isCod ? 'COD_PENDING' : 'PAID',
      paymentRef,
      etaMinutes: eta.etaMinutes,
      distanceKm: eta.distanceKm,
    },
  };
}
