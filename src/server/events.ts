import { EventEmitter } from 'node:events';
import type { OrderStatus } from '../db/schema.ts';

export interface OrderUpdateEvent {
  orderId: string;
  userId: number;
  status: OrderStatus;
  note: string;
  timestamp: string;
}

class OrderEventBus extends EventEmitter {}

export const orderEventBus = new OrderEventBus();
orderEventBus.setMaxListeners(100);

export function emitOrderUpdate(event: OrderUpdateEvent) {
  orderEventBus.emit(`order:${event.orderId}`, event);
  orderEventBus.emit(`user:${event.userId}`, event);
}

export interface GroupUpdateEvent {
  groupId: string;
  actorUserId: number;
  action: string;
  timestamp: string;
}

export function emitGroupUpdate(event: GroupUpdateEvent) {
  orderEventBus.emit(`group:${event.groupId}`, event);
}

