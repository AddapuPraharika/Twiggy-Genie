import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  invoices,
  orderConfirmations,
  orders,
  paymentTransactions,
  type PaymentMethodType,
} from '../db/schema.ts';
import { APP_CONFIG } from './config.ts';
import { CommerceError, placeOrder } from './commerce.ts';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethodType, string> = {
  upi: 'UPI',
  gpay: 'Google Pay (UPI)',
  phonepe: 'PhonePe (UPI)',
  paytm: 'Paytm (UPI / Wallet)',
  card_debit: 'Debit Card',
  card_credit: 'Credit Card',
  cod: 'Cash on Delivery (COD)',
};

const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/;

export function getPublicPaymentConfig() {
  return {
    provider: 'direct',
    testMode: APP_CONFIG.paymentTestMode,
    codEnabled: true,
    currency: 'INR',
    supportedMethods: [
      { id: 'upi', label: 'UPI', group: 'upi', hint: 'Pay with any UPI ID' },
      { id: 'gpay', label: 'Google Pay', group: 'upi', hint: 'Instant UPI via GPay' },
      { id: 'phonepe', label: 'PhonePe', group: 'upi', hint: 'Instant UPI via PhonePe' },
      { id: 'paytm', label: 'Paytm', group: 'upi', hint: 'UPI & Paytm Wallet' },
      { id: 'card_debit', label: 'Debit Card', group: 'card', hint: 'Visa, Mastercard, RuPay' },
      { id: 'card_credit', label: 'Credit Card', group: 'card', hint: 'Visa, Mastercard, Amex' },
      { id: 'cod', label: 'Cash on Delivery', group: 'cod', hint: 'Pay cash or UPI on arrival' },
    ],
  };
}

async function validateConfirmationOwnershipAndLimits(
  userId: number,
  confirmationId: string,
  highValueApproved?: boolean,
) {
  const [confirmation] = await db
    .select()
    .from(orderConfirmations)
    .where(eq(orderConfirmations.id, confirmationId))
    .limit(1);

  if (!confirmation) {
    throw new CommerceError('Invalid confirmation ID. Preview your order again.', 400, 'INVALID_CONFIRMATION');
  }
  if (confirmation.userId !== userId) {
    throw new CommerceError('You are not authorized to pay for this confirmation ID.', 403, 'FORBIDDEN_CONFIRMATION');
  }
  if (confirmation.usedAt) {
    throw new CommerceError('This order confirmation has already been used.', 409, 'CONFIRMATION_ALREADY_USED');
  }
  if (new Date(confirmation.expiresAt).getTime() < Date.now()) {
    throw new CommerceError('Order preview expired. Please refresh your preview.', 410, 'CONFIRMATION_EXPIRED');
  }
  if (confirmation.requiresHighValueApproval && !highValueApproved) {
    throw new CommerceError(
      `This order totals ₹${confirmation.total}. Explicit high-value approval is required before placing the order.`,
      422,
      'HIGH_VALUE_APPROVAL_REQUIRED',
    );
  }
  return confirmation;
}

/**
 * Confirms an order directly with the user's chosen payment option
 * (UPI, Google Pay, PhonePe, Paytm, Debit Card, Credit Card, or Cash on Delivery)
 * without requiring any external payment gateway API keys.
 */
export async function confirmOrderWithPaymentMethod(params: {
  userId: number;
  confirmationId: string;
  method: PaymentMethodType;
  upiId?: string;
  highValueApproved?: boolean;
}) {
  const confirmation = await validateConfirmationOwnershipAndLimits(
    params.userId,
    params.confirmationId,
    params.highValueApproved,
  );

  const trimmedUpi = params.upiId?.trim() || '';
  if (trimmedUpi && !UPI_ID_REGEX.test(trimmedUpi)) {
    throw new CommerceError(
      'Please enter a valid UPI ID (for example: name@upi).',
      400,
      'INVALID_UPI_ID',
    );
  }

  const isCod = params.method === 'cod';
  const baseLabel = PAYMENT_METHOD_LABELS[params.method];
  const methodLabel =
    !isCod && trimmedUpi && (params.method === 'upi' || params.method === 'gpay' || params.method === 'phonepe' || params.method === 'paytm')
      ? `${baseLabel} · ${trimmedUpi}`
      : baseLabel;

  const paymentRef = isCod
    ? null
    : `TXN-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

  const placed = await placeOrder(params.userId, {
    confirmationId: params.confirmationId,
    highValueApproved: params.highValueApproved,
    paymentInfo: {
      method: params.method,
      methodLabel,
      status: isCod ? 'COD_PENDING' : 'PAID',
      gatewayPaymentId: paymentRef,
    },
  });

  const amountRupees = Math.max(1, Math.round(confirmation.total));
  const [txRecord] = await db
    .insert(paymentTransactions)
    .values({
      userId: params.userId,
      orderId: placed.id,
      confirmationId: confirmation.id,
      provider: isCod ? 'cod' : 'direct',
      method: params.method,
      methodLabel,
      gatewayPaymentId: paymentRef,
      amountRupees,
      amountPaise: amountRupees * 100,
      currency: 'INR',
      status: isCod ? 'COD_PENDING' : 'PAID',
      isTestMode: APP_CONFIG.paymentTestMode,
    })
    .returning();

  return {
    order: placed,
    payment: {
      transactionId: txRecord.id,
      status: isCod ? ('COD_PENDING' as const) : ('PAID' as const),
      method: params.method,
      methodLabel,
      paymentRef,
    },
  };
}

export async function placeCodOrderWithTransaction(params: {
  userId: number;
  confirmationId: string;
  highValueApproved?: boolean;
}) {
  return confirmOrderWithPaymentMethod({
    userId: params.userId,
    confirmationId: params.confirmationId,
    method: 'cod',
    highValueApproved: params.highValueApproved,
  });
}

export async function listUserPaymentTransactions(userId: number) {
  const rows = await db
    .select({
      id: paymentTransactions.id,
      orderId: paymentTransactions.orderId,
      confirmationId: paymentTransactions.confirmationId,
      provider: paymentTransactions.provider,
      method: paymentTransactions.method,
      methodLabel: paymentTransactions.methodLabel,
      gatewayOrderId: paymentTransactions.gatewayOrderId,
      gatewayPaymentId: paymentTransactions.gatewayPaymentId,
      amountRupees: paymentTransactions.amountRupees,
      currency: paymentTransactions.currency,
      status: paymentTransactions.status,
      isTestMode: paymentTransactions.isTestMode,
      failureReason: paymentTransactions.failureReason,
      createdAt: paymentTransactions.createdAt,
      updatedAt: paymentTransactions.updatedAt,
      restaurantName: orders.restaurantName,
      invoiceNumber: invoices.invoiceNumber,
    })
    .from(paymentTransactions)
    .leftJoin(orders, eq(paymentTransactions.orderId, orders.id))
    .leftJoin(invoices, eq(orders.id, invoices.orderId))
    .where(eq(paymentTransactions.userId, userId))
    .orderBy(desc(paymentTransactions.createdAt))
    .limit(50);

  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}
