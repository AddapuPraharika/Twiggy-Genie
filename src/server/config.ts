import crypto from 'node:crypto';

const ephemeralSecret = crypto.randomBytes(32).toString('hex');

export const APP_CONFIG = {
  port: Number(process.env['PORT'] ?? 3000),
  isProduction: process.env['NODE_ENV'] === 'production',
  paymentTestMode: (process.env['PAYMENT_MODE']?.trim().toLowerCase() ?? 'test') !== 'live',
  jwtSecret: process.env['JWT_SECRET']?.trim() || ephemeralSecret,
  jwtExpiresIn: '7d',
  evalJwtExpiresIn: '24h',
  confirmationTtlMs: 10 * 60 * 1000, // 10 minutes
  highValueApprovalThreshold: 2000, // INR
  gstRate: 0.05, // 5% restaurant GST
  deliveryBaseFee: 29, // INR up to 2 km
  deliveryPerExtraKm: 7, // INR per additional km
  deliveryCapFee: 89, // INR cap
  deliverySpeedKmph: Number(process.env['DELIVERY_SPEED_KMPH'] ?? 24),
  deliveryPickupBufferMinutes: 4,
  orderSimulationStepMs: Number(process.env['ORDER_SIMULATION_STEP_MS'] ?? 12000),
  corsOrigins: (process.env['CORS_ORIGINS'] ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
};
