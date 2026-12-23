import { APP_CONFIG } from './config.ts';

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const rawKm = EARTH_RADIUS_KM * c;
  // Road factor 1.25 approximates city street routing deterministically.
  return Math.round(rawKm * 1.25 * 100) / 100;
}

export function calculateTravelMinutes(distanceKm: number): number {
  const speed = Math.max(8, APP_CONFIG.deliverySpeedKmph);
  const rideMinutes = (distanceKm / speed) * 60;
  return Math.max(5, Math.round(rideMinutes + APP_CONFIG.deliveryPickupBufferMinutes));
}

export function calculateEta(
  prepMinutes: number,
  restaurantLat: number,
  restaurantLng: number,
  userLat: number,
  userLng: number,
): {
  distanceKm: number;
  travelMinutes: number;
  prepMinutes: number;
  etaMinutes: number;
} {
  const distanceKm = haversineDistanceKm(restaurantLat, restaurantLng, userLat, userLng);
  const travelMinutes = calculateTravelMinutes(distanceKm);
  const safePrep = Math.max(0, Math.round(prepMinutes));
  return {
    distanceKm,
    travelMinutes,
    prepMinutes: safePrep,
    etaMinutes: safePrep + travelMinutes,
  };
}

export function calculateDeliveryFee(distanceKm: number): number {
  if (distanceKm <= 2) return APP_CONFIG.deliveryBaseFee;
  const extraKm = Math.ceil(distanceKm - 2);
  return Math.min(
    APP_CONFIG.deliveryCapFee,
    APP_CONFIG.deliveryBaseFee + extraKm * APP_CONFIG.deliveryPerExtraKm,
  );
}

export function calculateMaxRedeemableCoins(remainingAfterDiscounts: number, userBalance: number): {
  maxCoins: number;
  coinValueRupees: number;
} {
  // 2 Genie Coins = ₹1 off; max 50% of remaining subtotal, capped at 200 coins (₹100) per order
  const maxRupees = Math.min(100, Math.floor(Math.max(0, remainingAfterDiscounts) * 0.5));
  const maxByOrder = maxRupees * 2;
  const maxEvenBalance = Math.floor(Math.max(0, userBalance) / 2) * 2;
  const maxCoins = Math.max(0, Math.min(maxByOrder, maxEvenBalance));
  return { maxCoins, coinValueRupees: maxCoins / 2 };
}

export function calculateOrderTotals(
  subtotal: number,
  distanceKm: number,
  extraRewardDiscount = 0,
  extraCoinsDiscount = 0,
): {
  subtotal: number;
  discount: number;
  discountLabel: string | null;
  rewardDiscount: number;
  coinsDiscount: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  taxes: number;
  deliveryFee: number;
  total: number;
} {
  const safeSubtotal = Math.max(0, Math.round(subtotal));
  // Transparent deterministic discount: 5% off (capped at ₹100) on orders of ₹400 or more
  const qualifiesForDiscount = safeSubtotal >= 400;
  const discount = qualifiesForDiscount ? Math.min(100, Math.round(safeSubtotal * 0.05)) : 0;
  const discountLabel = qualifiesForDiscount ? '5% Feast Savings (cap ₹100)' : null;
  const remainingAfterFeast = Math.max(0, safeSubtotal - discount);
  const rewardDiscount = Math.min(
    remainingAfterFeast,
    Math.max(0, Math.round(extraRewardDiscount)),
  );
  const remainingAfterVoucher = Math.max(0, remainingAfterFeast - rewardDiscount);
  const coinsDiscount = Math.min(
    remainingAfterVoucher,
    Math.max(0, Math.round(extraCoinsDiscount)),
  );
  const taxableAmount = Math.max(0, remainingAfterVoucher - coinsDiscount);
  const taxes = Math.round(taxableAmount * APP_CONFIG.gstRate);
  const cgst = Math.round((taxes / 2) * 100) / 100;
  const sgst = Math.round((taxes - cgst) * 100) / 100;
  const deliveryFee = safeSubtotal > 0 ? calculateDeliveryFee(distanceKm) : 0;
  return {
    subtotal: safeSubtotal,
    discount,
    discountLabel,
    rewardDiscount,
    coinsDiscount,
    taxableAmount,
    cgst,
    sgst,
    taxes,
    deliveryFee,
    total: taxableAmount + taxes + deliveryFee,
  };
}
