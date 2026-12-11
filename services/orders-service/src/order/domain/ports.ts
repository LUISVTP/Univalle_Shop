import type { OrderEvent, OrderState } from './order.js';

export abstract class OrderEventStore {
  abstract append(event: OrderEvent): Promise<void>;
  abstract load(orderId: string): Promise<OrderEvent[]>;
}
export abstract class OrderViews {
  abstract find(orderId: string): Promise<OrderState | null>;
  abstract project(event: OrderEvent): Promise<void>;
  abstract rebuild(state: OrderState): Promise<void>;
}
export abstract class OrderFacts {
  abstract userExists(userId: string): Promise<void>;
  abstract product(productId: string): Promise<OrderProduct>;
}
export interface OrderProduct {
  id: string;
  name: string;
  price: number;
  stock: number;
  imageUrl?: string | null;
}
export interface InventoryClient {
  reserve(order: OrderState): Promise<void>;
  release(order: OrderState): Promise<void>;
  blockPayment(orderId: string): Promise<void>;
  paymentStatus(orderId: string): Promise<'approved' | 'declined' | null>;
}
export interface InventoryJournal {
  stage(
    event: OrderEvent,
  ): Promise<{
    event: OrderEvent;
    state: 'pending' | 'committed' | 'rejected';
  }>;
  resolveInventory(id: string, state: 'committed' | 'rejected'): Promise<void>;
  pendingInventory(): Promise<OrderEvent[]>;
  releaseInventory(id: string): Promise<void>;
}
export abstract class OrderHistory {
  abstract forUser(userId: string): Promise<OrderState[]>;
}
export abstract class Outbox {
  abstract pending(): Promise<OrderEvent[]>;
  abstract delivered(eventId: string): Promise<void>;
}
export abstract class EventPublisher {
  abstract publish(event: OrderEvent): Promise<void>;
}
