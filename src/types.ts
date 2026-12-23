export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type ActiveTab =
  | 'dashboard'
  | 'genie'
  | 'explore'
  | 'wishlist'
  | 'snap'
  | 'group'
  | 'planner'
  | 'rewards'
  | 'orders'
  | 'mcp'
  | 'profile';

export interface UserAccount {
  id: number;
  uid: string;
  email: string;
  name: string;
  authProvider: string;
  isEval: boolean;
}

export type LocationSource = 'manual' | 'gps' | 'saved' | 'map';
export type PaymentMethodType =
  | 'upi'
  | 'gpay'
  | 'phonepe'
  | 'paytm'
  | 'card_debit'
  | 'card_credit'
  | 'cod';
export type PaymentStatusType = 'PAID' | 'PENDING' | 'COD_PENDING' | 'FAILED' | 'REFUNDED';

export interface UserProfile {
  id: number;
  userId: number;
  city: string;
  diet: DietType;
  allergens: string[];
  defaultBudget: number | null;
  defaultAddressText: string;
  defaultLat: number;
  defaultLng: number;
  locationSource?: LocationSource;
  activeCartRestaurantId?: string | null;
}

export interface AddressItem {
  id: number;
  label: string;
  addressLine: string;
  city: string;
  lat: number;
  lng: number;
  isDefault: boolean;
}

export interface RestaurantItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description?: string;
  descriptionFlaggedUntrusted?: boolean;
  imageId?: string;
  imageUrl?: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  lat?: number;
  lng?: number;
  distanceKm?: number;
  estimatedEtaMinutes?: number;
}

export interface DishItem {
  id: string;
  restaurantId: string;
  name: string;
  imageId?: string;
  imageUrl?: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  allergensVerified: boolean;
  price: number;
  prepMinutes: number;
  rating: number;
  etaMinutes: number;
  distanceKm: number;
  safeForUser: boolean;
  blockedReason: string | null;
}

export interface CartItem {
  cartItemId: number;
  dishId: string;
  name: string;
  imageId?: string;
  imageUrl?: string;
  quantity: number;
  unitPrice: number;
  previousPrice?: number;
  priceChanged?: boolean;
  available?: boolean;
  blockedReason?: string | null;
  lineTotal: number;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
}

export interface CartCouponOption {
  code: string;
  title: string;
  description: string;
  minOrderAmount: number;
  eligible: boolean;
  discountPreview: number;
}

export interface CartSummaryItem {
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
  isOpen?: boolean;
  isActive: boolean;
}

export interface CartState {
  cartId: number;
  restaurant: RestaurantItem | null;
  items: CartItem[];
  itemCount: number;
  totalBagCount?: number;
  available?: boolean;
  availabilityIssues?: string[];
  subtotal: number;
  discount?: number;
  discountLabel?: string | null;
  rewardCode?: string | null;
  rewardTitle?: string | null;
  rewardDiscount?: number;
  availableCoupons?: CartCouponOption[];
  coinsToRedeem?: number;
  coinsDiscount?: number;
  availableCoins?: number;
  maxRedeemableCoins?: number;
  taxableAmount?: number;
  cgst?: number;
  sgst?: number;
  taxes: number;
  deliveryFee: number;
  total: number;
  etaMinutes: number;
  distanceKm: number;
  deliveryAddress: string;
  deliveryLat?: number;
  deliveryLng?: number;
  locationSource?: LocationSource;
  requiresHighValueApproval: boolean;
  exceedsUserBudget: boolean;
  userBudget: number | null;
  allCarts?: CartSummaryItem[];
}

export interface OrderPreview {
  confirmationId: string;
  expiresAt: string;
  restaurant: RestaurantItem;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    vegType: VegType;
    jainFriendly: boolean;
    allergens: string[];
  }>;
  subtotal: number;
  discount?: number;
  discountLabel?: string | null;
  rewardCode?: string | null;
  rewardTitle?: string | null;
  rewardDiscount?: number;
  coinsRedeemed?: number;
  coinsDiscount?: number;
  taxableAmount?: number;
  cgst?: number;
  sgst?: number;
  taxes: number;
  deliveryFee: number;
  total: number;
  etaMinutes: number;
  distanceKm: number;
  deliveryAddress: string;
  requiresHighValueApproval: boolean;
  highValueThreshold: number;
  exceedsUserBudget: boolean;
  userBudget: number | null;
}

export interface OrderRecord {
  id: string;
  restaurantId: string;
  restaurantName: string;
  status: OrderStatus;
  subtotal: number;
  discount?: number;
  discountLabel?: string | null;
  rewardCode?: string | null;
  rewardDiscount?: number;
  coinsRedeemed?: number;
  coinsDiscount?: number;
  pointsEarned?: number;
  paymentMethod?: string;
  paymentStatus?: PaymentStatusType;
  paymentRef?: string | null;
  taxes: number;
  deliveryFee: number;
  total: number;
  etaMinutes: number;
  distanceKm: number;
  deliveryAddress: string;
  cancelReason: string | null;
  invoiceNumber?: string | null;
  placedAt: string;
  updatedAt: string;
  canCancel: boolean;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    vegType: VegType;
    jainFriendly: boolean;
    allergens: string[];
  }>;
  timeline: Array<{
    status: OrderStatus;
    note: string;
    timestamp: string;
  }>;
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

export interface InvoiceRecord {
  id: number;
  invoiceNumber: string;
  orderId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  customerName: string;
  customerEmail: string;
  deliveryAddress: string;
  distanceKm: number;
  items: InvoiceLineItem[];
  subtotal: number;
  discountAmount: number;
  discountLabel: string | null;
  rewardCode?: string | null;
  rewardDiscount?: number;
  coinsRedeemed?: number;
  coinsDiscount?: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  taxes: number;
  deliveryFee: number;
  finalTotal: number;
  paymentStatus: PaymentStatusType;
  paymentMethod: string;
  paymentRef?: string | null;
  issuedAt: string;
}

export interface PaymentMethodOption {
  id: PaymentMethodType;
  label: string;
  group: 'upi' | 'card' | 'cod';
  hint: string;
}

export interface PaymentConfig {
  provider: string;
  codEnabled: boolean;
  currency: string;
  supportedMethods: PaymentMethodOption[];
}

export interface PaymentTransactionItem {
  id: number;
  orderId: string | null;
  confirmationId: string | null;
  provider: string;
  method: PaymentMethodType;
  methodLabel: string;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  amountRupees: number;
  currency: string;
  status: string;
  isTestMode: boolean;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
  restaurantName: string | null;
  invoiceNumber: string | null;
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

export interface RewardBadge {
  key: string;
  title: string;
  description: string;
  category: 'milestone' | 'streak' | 'taste' | 'social';
  pointsBonus: number;
  xpBonus: number;
  target: number;
  progress: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface RewardChallenge {
  key: string;
  cadence: 'daily' | 'weekly';
  title: string;
  description: string;
  target: number;
  pointsReward: number;
  xpReward: number;
  periodKey: string;
  progress: number;
  completed: boolean;
  claimed: boolean;
  canClaim: boolean;
}

export interface RewardCatalogItem {
  key: string;
  title: string;
  description: string;
  pointsCost: number;
  kind: 'voucher' | 'spin';
  discountAmount: number;
  minOrderAmount: number;
}

export interface RewardVoucher {
  id: number;
  code: string;
  catalogKey: string;
  title: string;
  discountAmount: number;
  minOrderAmount: number;
  pointsCost: number;
  status: 'ACTIVE' | 'USED' | 'EXPIRED';
  usedOrderId: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface RewardTransactionItem {
  id: number;
  type: string;
  pointsDelta: number;
  xpDelta: number;
  description: string;
  orderId: string | null;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  city: string;
  level: number;
  levelTitle: string;
  xp: number;
  streak: number;
  badgesCount: number;
  isCurrentUser: boolean;
}

export interface RewardsDashboardData {
  account: {
    xp: number;
    pointsBalance: number;
    lifetimePointsEarned: number;
    level: number;
    levelTitle: string;
    levelPerk: string;
    currentLevelXp: number;
    nextLevelXp: number | null;
    levelProgressPercent: number;
    currentStreak: number;
    longestStreak: number;
    surpriseCredits: number;
    referralCode: string;
    hasAppliedReferral: boolean;
    rank: number;
    dailyOrdersRewardedToday: number;
    dailyRedemptionsUsedToday: number;
    dailySpinsUsedToday: number;
    unseenCelebrations: RewardCelebration[];
  };
  stats: {
    totalDelivered: number;
    lifetimeSpend: number;
    distinctCuisines: number;
    todayOrders: number;
    weekOrders: number;
    weekCuisines: number;
    weekSpend: number;
    qualifiedReferrals: number;
  };
  limits: {
    maxRewardedOrdersPerDay: number;
    maxOrderPointsPerDay: number;
    maxPointsPerOrder: number;
    maxXpPerOrder: number;
    maxRedemptionsPerDay: number;
    maxSpinsPerDay: number;
    maxRewardedReferrals: number;
    voucherExpiryDays: number;
  };
  badges: RewardBadge[];
  challenges: RewardChallenge[];
  milestones: Array<{
    key: string;
    title: string;
    current: number;
    target: number;
    rewardHint: string;
  }>;
  catalog: RewardCatalogItem[];
  vouchers: RewardVoucher[];
  transactions: RewardTransactionItem[];
  referrals: {
    code: string;
    qualifiedCount: number;
    pendingCount: number;
    maxAllowed: number;
    list: Array<{
      id: number;
      friendName: string;
      status: 'PENDING' | 'QUALIFIED';
      rewardedAt: string | null;
      createdAt: string;
    }>;
  };
  leaderboard: LeaderboardEntry[];
}

export interface ToolTraceEntry {
  tool: string;
  args: Record<string, unknown>;
  resultSummary: string;
  ok: boolean;
  blockedReason?: string;
  durationMs: number;
}

export interface ChatMessage {
  id: number | string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: ToolTraceEntry[] | null;
  preview?: OrderPreview | null;
  createdAt?: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export const CUISINE_IMAGES: Record<string, string> = {
  'South Indian': '/images/restaurants/south_indian_spread.jpg',
  Biryani: '/images/restaurants/biryani_handi.jpg',
  'North Indian': '/images/restaurants/north_indian_curry.jpg',
  Chinese: '/images/restaurants/chinese_wok.jpg',
  'Street Food': '/images/restaurants/street_chaat.jpg',
  Healthy: '/images/dishes/paneer_tikka_salad.jpg',
  Desserts: '/images/restaurants/dessert_kheer_bowls.jpg',
  Seafood: '/images/restaurants/coastal_curry.jpg',
};

export const HERO_IMAGE = '/images/restaurants/dining_hero.jpg';

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
export const CUISINES = [
  'All',
  'South Indian',
  'Biryani',
  'North Indian',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
];
export interface SnapRecognitionResult {
  identified: {
    dishName: string;
    cuisineGuess: string;
    category: string;
    description: string;
    dietGuess: 'veg' | 'egg' | 'nonveg' | 'unknown';
    spiceEstimate: number;
    confidence: number;
    searchKeywords: string[];
    imageUrl?: string;
  };
  matches: Array<{
    dishId: string;
    dishName: string;
    imageId?: string;
    imageUrl?: string;
    restaurantId: string;
    restaurantName: string;
    restaurantCity: string;
    cuisine: string;
    restaurantRating: number;
    restaurantIsOpen: boolean;
    dishRating: number;
    price: number;
    distanceKm: number;
    etaMinutes: number;
    vegType: VegType;
    jainFriendly: boolean;
    spiceLevel: number;
    allergens: string[];
    safeForUser: boolean;
    blockedReason: string | null;
    matchScore: number;
  }>;
}

export type GroupFeastStatus = 'OPEN' | 'LOCKED' | 'ORDERED' | 'CANCELLED';
export type GroupSplitMode = 'individual' | 'equal';

export interface GroupFeastSummary {
  id: string;
  inviteCode: string;
  title: string;
  hostUserId: number;
  restaurantId: string;
  restaurantName: string;
  city: string;
  imageUrl?: string;
  status: GroupFeastStatus;
  splitMode: GroupSplitMode;
  memberCount: number;
  itemCount: number;
  subtotal: number;
  placedOrderId: string | null;
  isHost: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface GroupFeastDetail {
  id: string;
  inviteCode: string;
  title: string;
  hostUserId: number;
  restaurantId: string;
  restaurantName: string;
  city: string;
  imageUrl?: string;
  status: GroupFeastStatus;
  splitMode: GroupSplitMode;
  placedOrderId: string | null;
  expiresAt: string;
  createdAt: string;
  isHost: boolean;
  subtotal: number;
  discount: number;
  discountLabel: string | null;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  taxes: number;
  deliveryFee: number;
  total: number;
  distanceKm: number;
  etaMinutes: number;
  members: Array<{
    userId: number;
    displayName: string;
    role: 'host' | 'member';
    isReady: boolean;
    itemCount: number;
    itemsSubtotal: number;
    shareAmount: number;
    items: Array<{
      id: number;
      dishId: string;
      dishName: string;
      imageUrl?: string;
      unitPrice: number;
      quantity: number;
      lineTotal: number;
      vegType: VegType;
      jainFriendly: boolean;
      allergens: string[];
      spiceLevel: number;
    }>;
  }>;
}

export interface FoodPlannerPlan {
  id: string;
  title: string;
  strategy: string;
  rationale: string;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  cuisine: string;
  imageUrl?: string;
  restaurantRating: number;
  distanceKm: number;
  etaMinutes: number;
  items: Array<{
    dishId: string;
    name: string;
    imageUrl?: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    vegType: VegType;
    jainFriendly: boolean;
    spiceLevel: number;
    role: string;
  }>;
  subtotal: number;
  discount: number;
  discountLabel: string | null;
  taxes: number;
  deliveryFee: number;
  total: number;
  perPersonCost: number;
  withinBudget: boolean;
  savingsNote: string;
}

export type SmartDietFilter = 'veg' | 'nonveg' | 'vegan' | 'jain' | 'eggetarian';
export type SmartSortBy =
  | 'popularity'
  | 'rating_desc'
  | 'price_asc'
  | 'price_desc'
  | 'eta_asc'
  | 'distance_asc';

export interface SmartFilterParams {
  q: string;
  city: string;
  cuisines: string[];
  diets: SmartDietFilter[];
  minSpice: number;
  maxSpice: number;
  minPrice: number | null;
  maxPrice: number | null;
  minRating: number;
  maxDistanceKm: number | null;
  maxEtaMinutes: number;
  excludeAllergens: string[];
  categories: string[];
  onlyOpen: boolean;
  onlyDiscounted: boolean;
  onlyBestsellers: boolean;
  onlyPopular: boolean;
  sortBy: SmartSortBy;
}

export interface SmartFilterDishResult {
  id: string;
  name: string;
  imageId?: string;
  imageUrl?: string;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  cuisine: string;
  restaurantRating: number;
  restaurantPriceBand: number;
  isOpen: boolean;
  price: number;
  rating: number;
  vegType: VegType;
  jainFriendly: boolean;
  isVegan: boolean;
  spiceLevel: number;
  allergens: string[];
  allergensVerified: boolean;
  prepMinutes: number;
  distanceKm: number;
  etaMinutes: number;
  category: string;
  isBestseller: boolean;
  isPopular: boolean;
  hasDiscount: boolean;
  discountLabel: string | null;
  safeForUser: boolean;
  blockedReason: string | null;
}

export interface SmartFilterRestaurantResult extends RestaurantItem {
  matchingDishCount: number;
  minDishPrice: number;
  maxDishPrice: number;
  hasDiscount: boolean;
  discountLabel: string | null;
  isPopular: boolean;
}

export const FOOD_CATEGORIES = [
  'Biryani & Rice',
  'Starters',
  'Curries & Mains',
  'Breads',
  'Noodles & Wok',
  'Chaat & Snacks',
  'Healthy Bowls',
  'Desserts',
  'Beverages',
];

export const ALLERGEN_OPTIONS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
];

export type WishlistItemType = 'restaurant' | 'dish';
export type WishlistNotificationType = 'DISCOUNT' | 'AVAILABLE' | 'PRICE_DROP';

export interface WishlistRestaurantEntry {
  id: number;
  itemType: 'restaurant';
  targetKey: string;
  restaurantId: string;
  name: string;
  city: string;
  cuisine: string;
  imageId?: string;
  imageUrl?: string;
  rating: number;
  isOpen: boolean;
  openHours: string;
  priceBand: number;
  distanceKm: number;
  etaMinutes: number;
  hasDiscount: boolean;
  discountLabel: string | null;
  createdAt: string;
}

export interface WishlistDishEntry {
  id: number;
  itemType: 'dish';
  targetKey: string;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  cuisine: string;
  restaurantIsOpen: boolean;
  dishId: string;
  name: string;
  imageId?: string;
  imageUrl?: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  savedPrice: number | null;
  priceDrop: number;
  rating: number;
  distanceKm: number;
  etaMinutes: number;
  hasDiscount: boolean;
  discountLabel: string | null;
  safeForUser: boolean;
  blockedReason: string | null;
  createdAt: string;
}

export interface WishlistNotificationItem {
  id: number;
  type: WishlistNotificationType;
  title: string;
  message: string;
  targetKey: string;
  isRead: boolean;
  createdAt: string;
}

export interface WishlistPayload {
  restaurants: WishlistRestaurantEntry[];
  dishes: WishlistDishEntry[];
  restaurantIds: string[];
  dishIds: string[];
  notifications: WishlistNotificationItem[];
  unreadCount: number;
  totalCount: number;
}

// === VERIFIED CUSTOMER REVIEWS & RATINGS TYPES ===

export interface CustomerReview {
  id: number;
  userId: number;
  userName: string;
  restaurantId: string;
  restaurantName: string;
  dishId: string | null;
  dishName: string | null;
  orderId: string;
  rating: number; // 1-5
  foodRating: number; // 1-5
  deliveryRating: number; // 1-5
  reviewText: string;
  imageUrl: string | null;
  verifiedPurchase: boolean;
  helpfulCount: number;
  notHelpfulCount: number;
  userVote?: 'helpful' | 'not_helpful' | null;
  isReported: boolean;
  moderationStatus: 'approved' | 'pending' | 'flagged';
  ownerResponse: string | null;
  ownerResponseAt: string | null;
  createdAt: string;
}

export interface ReviewRatingBreakdown {
  5: number;
  4: number;
  3: number;
  2: number;
  1: number;
}

export interface ReviewIntelligenceSummary {
  restaurantId: string;
  restaurantName: string;
  totalReviews: number;
  averageRating: number;
  foodRatingAverage: number;
  deliveryRatingAverage: number;
  sentimentPercentage: number;
  sentimentLabel: 'Exceptional' | 'Very Positive' | 'Positive' | 'Mixed';
  summary: string;
  mostAppreciated: string[];
  commonComplaints: string[];
  foodQualityInsights: string;
  deliveryInsights: string;
  ratingBreakdown: ReviewRatingBreakdown;
  recommendedDishes: string[];
}

export interface CreateReviewPayload {
  orderId: string;
  restaurantId: string;
  dishId?: string;
  rating: number;
  foodRating?: number;
  deliveryRating?: number;
  reviewText: string;
  imageUrl?: string;
}

