import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  invoices,
  orders,
  orderStatusHistory,
  paymentTransactions,
  type OrderStatus,
} from '../db/schema.ts';
import { APP_CONFIG } from './config.ts';
import { emitOrderUpdate } from './events.ts';
import { awardRewardsForDeliveredOrder } from './rewards.ts';

export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

const ACTIVE_SIMULATION_STEPS: Array<{ status: OrderStatus; note: string }> = [
  { status: 'ACCEPTED', note: 'Restaurant accepted your order and queued it.' },
  { status: 'PREPARING', note: 'Kitchen is freshly preparing your dishes.' },
  { status: 'OUT_FOR_DELIVERY', note: 'Courier picked up your order and is on the way.' },
  { status: 'DELIVERED', note: 'Order delivered. Enjoy your meal!' },
];

const scheduledTimers = new Map<string, NodeJS.Timeout[]>();

export function clearOrderTimers(orderId: string) {
  const timers = scheduledTimers.get(orderId);
  if (timers) {
    for (const timer of timers) clearTimeout(timer);
    scheduledTimers.delete(orderId);
  }
}

export async function transitionOrderStatus(
  orderId: string,
  targetStatus: OrderStatus,
  note: string,
  expectedUserId?: number,
): Promise<{ ok: boolean; status?: OrderStatus; error?: string }> {
  const whereClause = expectedUserId
    ? and(eq(orders.id, orderId), eq(orders.userId, expectedUserId))
    : eq(orders.id, orderId);

  const [existing] = await db.select().from(orders).where(whereClause).limit(1);
  if (!existing) {
    return { ok: false, error: 'Order not found.' };
  }

  const allowed = ORDER_TRANSITIONS[existing.status] ?? [];
  if (!allowed.includes(targetStatus)) {
    return {
      ok: false,
      error: `Cannot transition order from ${existing.status} to ${targetStatus}.`,
    };
  }

  const now = new Date();
  await db
    .update(orders)
    .set({
      status: targetStatus,
      cancelReason: targetStatus === 'CANCELLED' ? note : existing.cancelReason,
      updatedAt: now,
    })
    .where(eq(orders.id, orderId));

  await db.insert(orderStatusHistory).values({
    orderId,
    status: targetStatus,
    note,
    createdAt: now,
  });

  if (targetStatus === 'CANCELLED' || targetStatus === 'DELIVERED') {
    clearOrderTimers(orderId);
  }

  if (targetStatus === 'DELIVERED') {
    if (existing.paymentStatus === 'COD_PENDING') {
      await db
        .update(orders)
        .set({ paymentStatus: 'PAID', updatedAt: now })
        .where(eq(orders.id, orderId));
      await db
        .update(invoices)
        .set({ paymentStatus: 'PAID' })
        .where(and(eq(invoices.orderId, orderId), eq(invoices.paymentStatus, 'COD_PENDING')));
      await db
        .update(paymentTransactions)
        .set({ status: 'PAID', updatedAt: now })
        .where(
          and(
            eq(paymentTransactions.orderId, orderId),
            eq(paymentTransactions.status, 'COD_PENDING'),
          ),
        );
    }
    try {
      await awardRewardsForDeliveredOrder(existing.userId, orderId);
    } catch (err) {
      console.error(`Reward award failed for order ${orderId}:`, err);
    }
  }

  emitOrderUpdate({
    orderId,
    userId: existing.userId,
    status: targetStatus,
    note,
    timestamp: now.toISOString(),
  });

  return { ok: true, status: targetStatus };
}

export function scheduleOrderSimulation(orderId: string) {
  clearOrderTimers(orderId);
  const stepMs = Math.max(3000, APP_CONFIG.orderSimulationStepMs);
  const timers: NodeJS.Timeout[] = [];

  ACTIVE_SIMULATION_STEPS.forEach((step, idx) => {
    const timer = setTimeout(() => {
      void transitionOrderStatus(orderId, step.status, step.note).catch((err) => {
        console.error(`Order simulation failed for ${orderId}:`, err);
      });
    }, stepMs * (idx + 1));
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    timers.push(timer);
  });

  scheduledTimers.set(orderId, timers);
}
