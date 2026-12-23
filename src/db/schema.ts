import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface SnapshotItem {
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
}

export interface ToolTraceEntry {
  tool: string;
  args: Record<string, unknown>;
  resultSummary: string;
  ok: boolean;
  blockedReason?: string;
  durationMs: number;
}

export interface InvoiceLineItem {
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  vegType: VegType;
  jainFriendly: boolean;
}

export interface RewardCelebration {
  id: string;
  type: 'LEVEL_UP' | 'BADGE' | 'STREAK' | 'CHALLENGE' | 'SURPRISE' | 'REFERRAL' | 'MILESTONE';
  title: string;
  subtitle: string;
  points?: number;
  xp?: number;
  badgeKey?: string;
  newLevel?: number;
  createdAt: string;
}

export type RewardTransactionType =
  | 'ORDER_POINTS'
  | 'STREAK_BONUS'
  | 'CHALLENGE_REWARD'
  | 'QUEST_REWARD'
  | 'BADGE_BONUS'
  | 'REFERRAL_BONUS'
  | 'MILESTONE_BONUS'
  | 'SURPRISE_REWARD'
  | 'REDEMPTION'
  | 'REVERSAL';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    authProvider: text('auth_provider').notNull().default('firebase'),
    name: text('name').notNull().default(''),
    isEval: boolean('is_eval').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('users_email_idx').on(table.email)],
);

export const userProfiles = pgTable('user_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  city: text('city').notNull().default('Bengaluru'),
  diet: text('diet').$type<DietType>().notNull().default('veg'),
  allergens: jsonb('allergens').$type<string[]>().notNull().default([]),
  defaultBudget: integer('default_budget'),
  defaultAddressText: text('default_address_text')
    .notNull()
    .default('Indiranagar 100 Feet Road, Bengaluru'),
  defaultLat: doublePrecision('default_lat').notNull().default(12.9716),
  defaultLng: doublePrecision('default_lng').notNull().default(77.5946),
  locationSource: text('location_source')
    .$type<'manual' | 'gps' | 'saved' | 'map'>()
    .notNull()
    .default('manual'),
  activeCartRestaurantId: text('active_cart_restaurant_id'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const addresses = pgTable(
  'addresses',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    addressLine: text('address_line').notNull(),
    city: text('city').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('addresses_user_idx').on(table.userId)],
);

export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    city: text('city').notNull(),
    cuisine: text('cuisine').notNull(),
    description: text('description').notNull(),
    imageId: text('image_id'),
    imageUrl: text('image_url'),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    rating: doublePrecision('rating').notNull(),
    openHours: text('open_hours').notNull(),
    isOpen: boolean('is_open').notNull(),
    priceBand: integer('price_band').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('restaurants_city_idx').on(table.city),
    index('restaurants_cuisine_idx').on(table.cuisine),
    index('restaurants_open_idx').on(table.isOpen),
  ],
);

export const dishes = pgTable(
  'dishes',
  {
    id: text('id').primaryKey(),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    vegType: text('veg_type').$type<VegType>().notNull(),
    jainFriendly: boolean('jain_friendly').notNull().default(false),
    spiceLevel: integer('spice_level').notNull(),
    allergens: jsonb('allergens').$type<string[]>().notNull().default([]),
    allergensVerified: boolean('allergens_verified').notNull().default(true),
    price: integer('price').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    rating: doublePrecision('rating').notNull(),
    imageId: text('image_id'),
    imageUrl: text('image_url'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('dishes_restaurant_idx').on(table.restaurantId),
    index('dishes_veg_jain_price_idx').on(table.vegType, table.jainFriendly, table.price),
  ],
);

export const carts = pgTable(
  'carts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id').references(() => restaurants.id, {
      onDelete: 'set null',
    }),
    appliedRewardCode: text('applied_reward_code'),
    coinsToRedeem: integer('coins_to_redeem').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('carts_user_restaurant_uidx').on(table.userId, table.restaurantId),
    index('carts_user_idx').on(table.userId),
  ],
);

export const cartItems = pgTable(
  'cart_items',
  {
    id: serial('id').primaryKey(),
    cartId: integer('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    unitPrice: integer('unit_price').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('cart_items_cart_dish_uidx').on(table.cartId, table.dishId),
    index('cart_items_cart_idx').on(table.cartId),
  ],
);

export const orderConfirmations = pgTable(
  'order_confirmations',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cartId: integer('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    cartHash: text('cart_hash').notNull(),
    subtotal: integer('subtotal').notNull(),
    discount: integer('discount').notNull().default(0),
    discountLabel: text('discount_label'),
    rewardCode: text('reward_code'),
    rewardDiscount: integer('reward_discount').notNull().default(0),
    coinsRedeemed: integer('coins_redeemed').notNull().default(0),
    coinsDiscount: integer('coins_discount').notNull().default(0),
    taxes: integer('taxes').notNull(),
    deliveryFee: integer('delivery_fee').notNull(),
    total: integer('total').notNull(),
    etaMinutes: integer('eta_minutes').notNull(),
    distanceKm: doublePrecision('distance_km').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    deliveryLat: doublePrecision('delivery_lat').notNull(),
    deliveryLng: doublePrecision('delivery_lng').notNull(),
    requiresHighValueApproval: boolean('requires_high_value_approval')
      .notNull()
      .default(false),
    snapshotItems: jsonb('snapshot_items').$type<SnapshotItem[]>().notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('order_confirmations_user_idx').on(table.userId),
    index('order_confirmations_expires_idx').on(table.expiresAt),
  ],
);

export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    restaurantName: text('restaurant_name').notNull(),
    confirmationId: text('confirmation_id')
      .notNull()
      .unique()
      .references(() => orderConfirmations.id),
    status: text('status').$type<OrderStatus>().notNull(),
    subtotal: integer('subtotal').notNull(),
    discount: integer('discount').notNull().default(0),
    discountLabel: text('discount_label'),
    rewardCode: text('reward_code'),
    rewardDiscount: integer('reward_discount').notNull().default(0),
    coinsRedeemed: integer('coins_redeemed').notNull().default(0),
    coinsDiscount: integer('coins_discount').notNull().default(0),
    pointsEarned: integer('points_earned').notNull().default(0),
    paymentMethod: text('payment_method').notNull().default('COD'),
    paymentStatus: text('payment_status')
      .$type<'PAID' | 'PENDING' | 'COD_PENDING' | 'FAILED' | 'REFUNDED'>()
      .notNull()
      .default('COD_PENDING'),
    paymentRef: text('payment_ref'),
    taxes: integer('taxes').notNull(),
    deliveryFee: integer('delivery_fee').notNull(),
    total: integer('total').notNull(),
    etaMinutes: integer('eta_minutes').notNull(),
    distanceKm: doublePrecision('distance_km').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    deliveryLat: doublePrecision('delivery_lat').notNull(),
    deliveryLng: doublePrecision('delivery_lng').notNull(),
    cancelReason: text('cancel_reason'),
    placedAt: timestamp('placed_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('orders_user_placed_idx').on(table.userId, table.placedAt),
    index('orders_status_idx').on(table.status),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: serial('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id),
    dishName: text('dish_name').notNull(),
    vegType: text('veg_type').$type<VegType>().notNull(),
    jainFriendly: boolean('jain_friendly').notNull().default(false),
    allergens: jsonb('allergens').$type<string[]>().notNull().default([]),
    quantity: integer('quantity').notNull(),
    unitPrice: integer('unit_price').notNull(),
    lineTotal: integer('line_total').notNull(),
  },
  (table) => [index('order_items_order_idx').on(table.orderId)],
);

export const orderStatusHistory = pgTable(
  'order_status_history',
  {
    id: serial('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    status: text('status').$type<OrderStatus>().notNull(),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('order_status_history_order_idx').on(table.orderId)],
);

export const conversations = pgTable(
  'conversations',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default('New order'),
    lastInteractionId: text('last_interaction_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('conversations_user_idx').on(table.userId)],
);

export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: text('role').$type<'user' | 'assistant'>().notNull(),
    content: text('content').notNull(),
    toolCalls: jsonb('tool_calls').$type<ToolTraceEntry[] | null>(),
    preview: jsonb('preview').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('messages_conversation_idx').on(table.conversationId)],
);

export const invoices = pgTable(
  'invoices',
  {
    id: serial('id').primaryKey(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    orderId: text('order_id')
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id').notNull(),
    restaurantName: text('restaurant_name').notNull(),
    restaurantCity: text('restaurant_city').notNull(),
    customerName: text('customer_name').notNull(),
    customerEmail: text('customer_email').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    distanceKm: doublePrecision('distance_km').notNull(),
    items: jsonb('items').$type<InvoiceLineItem[]>().notNull(),
    subtotal: integer('subtotal').notNull(),
    discountAmount: integer('discount_amount').notNull().default(0),
    discountLabel: text('discount_label'),
    rewardCode: text('reward_code'),
    rewardDiscount: integer('reward_discount').notNull().default(0),
    coinsRedeemed: integer('coins_redeemed').notNull().default(0),
    coinsDiscount: integer('coins_discount').notNull().default(0),
    taxableAmount: integer('taxable_amount').notNull(),
    cgst: doublePrecision('cgst').notNull(),
    sgst: doublePrecision('sgst').notNull(),
    taxes: integer('taxes').notNull(),
    deliveryFee: integer('delivery_fee').notNull(),
    finalTotal: integer('final_total').notNull(),
    paymentStatus: text('payment_status')
      .$type<'PAID' | 'PENDING' | 'COD_PENDING' | 'FAILED' | 'REFUNDED'>()
      .notNull()
      .default('COD_PENDING'),
    paymentMethod: text('payment_method').notNull().default('Cash on Delivery (COD)'),
    paymentRef: text('payment_ref'),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
  },
  (table) => [
    index('invoices_user_issued_idx').on(table.userId, table.issuedAt),
    index('invoices_order_idx').on(table.orderId),
  ],
);

// === GENIE REWARDS & GAMIFICATION TABLES ===

export const rewardAccounts = pgTable(
  'reward_accounts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    xp: integer('xp').notNull().default(0),
    pointsBalance: integer('points_balance').notNull().default(0),
    lifetimePointsEarned: integer('lifetime_points_earned').notNull().default(0),
    level: integer('level').notNull().default(1),
    currentStreak: integer('current_streak').notNull().default(0),
    longestStreak: integer('longest_streak').notNull().default(0),
    lastOrderDate: text('last_order_date'),
    dailyOrdersRewardedDate: text('daily_orders_rewarded_date'),
    dailyOrdersRewardedCount: integer('daily_orders_rewarded_count').notNull().default(0),
    dailyOrderPointsEarned: integer('daily_order_points_earned').notNull().default(0),
    dailySpinsDate: text('daily_spins_date'),
    dailySpinsCount: integer('daily_spins_count').notNull().default(0),
    dailyRedemptionsDate: text('daily_redemptions_date'),
    dailyRedemptionsCount: integer('daily_redemptions_count').notNull().default(0),
    surpriseCredits: integer('surprise_credits').notNull().default(0),
    referralCode: text('referral_code').notNull().unique(),
    referredByUserId: integer('referred_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    unseenCelebrations: jsonb('unseen_celebrations').$type<RewardCelebration[]>().notNull().default([]),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('reward_accounts_xp_idx').on(table.xp),
    index('reward_accounts_referral_idx').on(table.referralCode),
  ],
);

export const rewardTransactions = pgTable(
  'reward_transactions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').$type<RewardTransactionType>().notNull(),
    pointsDelta: integer('points_delta').notNull().default(0),
    xpDelta: integer('xp_delta').notNull().default(0),
    description: text('description').notNull(),
    referenceKey: text('reference_key').notNull().unique(),
    orderId: text('order_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('reward_tx_user_created_idx').on(table.userId, table.createdAt),
    index('reward_tx_order_idx').on(table.orderId),
  ],
);

export const userBadges = pgTable(
  'user_badges',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    badgeKey: text('badge_key').notNull(),
    unlockedAt: timestamp('unlocked_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_badges_user_key_uidx').on(table.userId, table.badgeKey),
    index('user_badges_user_idx').on(table.userId),
  ],
);

export const userChallenges = pgTable(
  'user_challenges',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    challengeKey: text('challenge_key').notNull(),
    periodKey: text('period_key').notNull(),
    progress: integer('progress').notNull().default(0),
    target: integer('target').notNull(),
    completedAt: timestamp('completed_at'),
    claimedAt: timestamp('claimed_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_challenges_uidx').on(table.userId, table.challengeKey, table.periodKey),
    index('user_challenges_user_period_idx').on(table.userId, table.periodKey),
  ],
);

export const rewardRedemptions = pgTable(
  'reward_redemptions',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    catalogKey: text('catalog_key').notNull(),
    title: text('title').notNull(),
    discountAmount: integer('discount_amount').notNull(),
    minOrderAmount: integer('min_order_amount').notNull().default(0),
    pointsCost: integer('points_cost').notNull(),
    status: text('status').$type<'ACTIVE' | 'USED' | 'EXPIRED'>().notNull().default('ACTIVE'),
    usedOrderId: text('used_order_id'),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('reward_redemptions_user_status_idx').on(table.userId, table.status),
    index('reward_redemptions_code_idx').on(table.code),
  ],
);

export const referrals = pgTable(
  'referrals',
  {
    id: serial('id').primaryKey(),
    referrerUserId: integer('referrer_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    referredUserId: integer('referred_user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    referralCode: text('referral_code').notNull(),
    status: text('status').$type<'PENDING' | 'QUALIFIED'>().notNull().default('PENDING'),
    rewardedAt: timestamp('rewarded_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('referrals_referrer_idx').on(table.referrerUserId)],
);

// === PAYMENT TRANSACTIONS TABLE (Razorpay Test Mode + COD) ===

export type PaymentMethodType =
  | 'upi'
  | 'gpay'
  | 'phonepe'
  | 'paytm'
  | 'card_debit'
  | 'card_credit'
  | 'cod';

export type PaymentTxStatus =
  | 'CREATED'
  | 'PENDING'
  | 'AUTHORIZED'
  | 'CAPTURED'
  | 'FAILED'
  | 'REFUNDED'
  | 'COD_PENDING'
  | 'PAID';

export const paymentTransactions = pgTable(
  'payment_transactions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    orderId: text('order_id').references(() => orders.id, { onDelete: 'set null' }),
    confirmationId: text('confirmation_id').references(() => orderConfirmations.id, {
      onDelete: 'set null',
    }),
    provider: text('provider').$type<'direct' | 'cod' | 'razorpay'>().notNull(),
    method: text('method').$type<PaymentMethodType>().notNull(),
    methodLabel: text('method_label').notNull(),
    gatewayOrderId: text('gateway_order_id').unique(),
    gatewayPaymentId: text('gateway_payment_id').unique(),
    amountRupees: integer('amount_rupees').notNull(),
    amountPaise: integer('amount_paise').notNull(),
    currency: text('currency').notNull().default('INR'),
    status: text('status').$type<PaymentTxStatus>().notNull(),
    isTestMode: boolean('is_test_mode').notNull().default(true),
    failureReason: text('failure_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('payment_tx_user_created_idx').on(table.userId, table.createdAt),
    index('payment_tx_order_idx').on(table.orderId),
    index('payment_tx_gateway_order_idx').on(table.gatewayOrderId),
  ],
);

// === GENIE GROUP FEAST TABLES (Collaborative Shared Ordering) ===

export type GroupFeastStatus = 'OPEN' | 'LOCKED' | 'ORDERED' | 'CANCELLED';
export type GroupSplitMode = 'individual' | 'equal';

export const groupFeasts = pgTable(
  'group_feasts',
  {
    id: text('id').primaryKey(),
    inviteCode: text('invite_code').notNull().unique(),
    title: text('title').notNull(),
    hostUserId: integer('host_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    restaurantName: text('restaurant_name').notNull(),
    city: text('city').notNull(),
    status: text('status').$type<GroupFeastStatus>().notNull().default('OPEN'),
    splitMode: text('split_mode').$type<GroupSplitMode>().notNull().default('individual'),
    placedOrderId: text('placed_order_id').references(() => orders.id, { onDelete: 'set null' }),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('group_feasts_host_idx').on(table.hostUserId),
    index('group_feasts_invite_idx').on(table.inviteCode),
  ],
);

export const groupFeastMembers = pgTable(
  'group_feast_members',
  {
    id: serial('id').primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => groupFeasts.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    displayName: text('display_name').notNull(),
    role: text('role').$type<'host' | 'member'>().notNull().default('member'),
    isReady: boolean('is_ready').notNull().default(false),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('group_members_group_user_uidx').on(table.groupId, table.userId),
    index('group_members_user_idx').on(table.userId),
  ],
);

export const groupFeastItems = pgTable(
  'group_feast_items',
  {
    id: serial('id').primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => groupFeasts.id, { onDelete: 'cascade' }),
    memberUserId: integer('member_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id),
    dishName: text('dish_name').notNull(),
    unitPrice: integer('unit_price').notNull(),
    quantity: integer('quantity').notNull().default(1),
    vegType: text('veg_type').$type<VegType>().notNull(),
    jainFriendly: boolean('jain_friendly').notNull().default(false),
    allergens: jsonb('allergens').$type<string[]>().notNull().default([]),
    spiceLevel: integer('spice_level').notNull().default(1),
    prepMinutes: integer('prep_minutes').notNull().default(15),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('group_items_unique_uidx').on(table.groupId, table.memberUserId, table.dishId),
    index('group_items_group_idx').on(table.groupId),
  ],
);

// === PERSISTENT WISHLIST & NOTIFICATIONS TABLES ===

export type WishlistItemType = 'restaurant' | 'dish';
export type WishlistNotificationType = 'DISCOUNT' | 'AVAILABLE' | 'PRICE_DROP';

export const wishlistItems = pgTable(
  'wishlist_items',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemType: text('item_type').$type<WishlistItemType>().notNull(),
    targetKey: text('target_key').notNull(),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    dishId: text('dish_id').references(() => dishes.id, { onDelete: 'cascade' }),
    savedPrice: integer('saved_price'),
    wasOpen: boolean('was_open').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('wishlist_user_target_uidx').on(table.userId, table.targetKey),
    index('wishlist_user_created_idx').on(table.userId, table.createdAt),
  ],
);

export const wishlistNotifications = pgTable(
  'wishlist_notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    wishlistItemId: integer('wishlist_item_id').references(() => wishlistItems.id, {
      onDelete: 'cascade',
    }),
    type: text('type').$type<WishlistNotificationType>().notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    targetKey: text('target_key').notNull(),
    periodKey: text('period_key').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('wishlist_notif_dedupe_uidx').on(
      table.userId,
      table.targetKey,
      table.type,
      table.periodKey,
    ),
    index('wishlist_notif_user_idx').on(table.userId, table.createdAt),
  ],
);

// === VERIFIED CUSTOMER REVIEWS & RATINGS TABLES ===

export type ReviewModerationStatus = 'approved' | 'pending' | 'flagged';
export type ReviewVoteType = 'helpful' | 'not_helpful';

export const reviews = pgTable(
  'reviews',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userName: text('user_name').notNull().default(''),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    dishId: text('dish_id').references(() => dishes.id, { onDelete: 'cascade' }),
    dishName: text('dish_name'),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(), // 1 to 5
    foodRating: integer('food_rating').notNull().default(5), // 1 to 5
    deliveryRating: integer('delivery_rating').notNull().default(5), // 1 to 5
    reviewText: text('review_text').notNull(),
    imageUrl: text('image_url'), // customer uploaded food photo
    verifiedPurchase: boolean('verified_purchase').notNull().default(true),
    helpfulCount: integer('helpful_count').notNull().default(0),
    notHelpfulCount: integer('not_helpful_count').notNull().default(0),
    isReported: boolean('is_reported').notNull().default(false),
    reportReason: text('report_reason'),
    moderationStatus: text('moderation_status')
      .$type<ReviewModerationStatus>()
      .notNull()
      .default('approved'),
    ownerResponse: text('owner_response'),
    ownerResponseAt: timestamp('owner_response_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('reviews_restaurant_idx').on(table.restaurantId, table.createdAt),
    index('reviews_dish_idx').on(table.dishId),
    index('reviews_user_idx').on(table.userId),
    index('reviews_order_idx').on(table.orderId),
  ],
);

export const reviewVotes = pgTable(
  'review_votes',
  {
    id: serial('id').primaryKey(),
    reviewId: integer('review_id')
      .notNull()
      .references(() => reviews.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    voteType: text('vote_type').$type<ReviewVoteType>().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('review_votes_user_review_uidx').on(table.userId, table.reviewId),
    index('review_votes_review_idx').on(table.reviewId),
  ],
);

export const reviewReports = pgTable(
  'review_reports',
  {
    id: serial('id').primaryKey(),
    reviewId: integer('review_id')
      .notNull()
      .references(() => reviews.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('review_reports_user_review_uidx').on(table.userId, table.reviewId),
  ],
);


