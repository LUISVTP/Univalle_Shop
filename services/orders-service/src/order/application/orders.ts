import {
  InvalidOrder,
  InventoryRejected,
  OrderConflict,
  OrderNotFound,
  ReferenceNotFound,
  replay,
} from '../domain/order.js';
import type { OrderEvent, OrderState } from '../domain/order.js';
import type { InventoryClient, InventoryJournal } from '../domain/ports.js';
import {
  OrderEventStore,
  OrderFacts,
  OrderViews,
  Outbox,
  EventPublisher,
} from '../domain/ports.js';

export interface CreateOrderInput {
  userId: string;
  productId: string;
  quantity: number;
  requestId?: string;
  purchaseId?: string;
}
export class OrderInventory {
  constructor(
    private readonly journal: InventoryJournal,
    private readonly inventory: InventoryClient,
  ) {}
  async create(event: OrderEvent): Promise<OrderState> {
    const staged = await this.journal.stage(event);
    const order = staged.event.data;
    if (
      order.userId !== event.data.userId ||
      order.productId !== event.data.productId ||
      order.quantity !== event.data.quantity ||
      order.purchaseId !== event.data.purchaseId
    )
      throw new OrderConflict('El identificador ya corresponde a otro pedido');
    if (staged.state === 'rejected')
      throw new InventoryRejected(
        'No hay suficientes unidades disponibles para este pedido',
      );
    if (staged.state === 'pending') await this.reconcile(staged.event);
    return order;
  }
  async beforeCancel(orderId: string) {
    await this.inventory.blockPayment(orderId);
  }
  async reconcile(event: OrderEvent) {
    if (event.type === 'OrderCancelled') {
      await this.inventory.release(event.data);
      await this.journal.releaseInventory(event.id);
      return;
    }
    try {
      await this.inventory.reserve(event.data);
    } catch (error) {
      if (
        error instanceof InventoryRejected ||
        error instanceof ReferenceNotFound
      )
        await this.journal.resolveInventory(event.id, 'rejected');
      throw error;
    }
    await this.journal.resolveInventory(event.id, 'committed');
  }
  async retry() {
    await Promise.allSettled(
      (await this.journal.pendingInventory()).map((event) =>
        this.reconcile(event),
      ),
    );
  }
}

export class CreateOrder {
  constructor(
    private readonly store: OrderEventStore,
    private readonly facts: OrderFacts,
    private readonly id: () => string,
    private readonly now: () => string,
    private readonly inventory?: OrderInventory,
  ) {}
  async execute(input: CreateOrderInput): Promise<OrderState> {
    if (
      !input ||
      typeof input.userId !== 'string' ||
      !/^[a-f0-9]{24}$/i.test(input.userId) ||
      typeof input.productId !== 'string' ||
      !/^[a-f0-9]{24}$/i.test(input.productId) ||
      !Number.isSafeInteger(input.quantity) ||
      input.quantity < 1 ||
      input.quantity > 100 ||
      (input.requestId !== undefined &&
        (typeof input.requestId !== 'string' ||
          !/^[a-f0-9-]{36}$/i.test(input.requestId))) ||
      (input.purchaseId !== undefined &&
        (typeof input.purchaseId !== 'string' ||
          !/^[a-f0-9-]{36}$/i.test(input.purchaseId)))
    ) {
      throw new InvalidOrder(
        'Usuario y producto válidos; cantidad entera entre 1 y 100',
      );
    }
    if (input.requestId) {
      const events = await this.store.load(input.requestId);
      if (events.length) {
        const current = replay(events);
        if (
          current.userId !== input.userId ||
          current.productId !== input.productId ||
          current.quantity !== input.quantity ||
          current.purchaseId !== input.purchaseId
        )
          throw new OrderConflict(
            'El identificador ya corresponde a otro pedido',
          );
        return current;
      }
    }
    // Chained: el comando consulta usuarios y luego catálogo mediante sus APIs.
    await this.facts.userExists(input.userId);
    const product = await this.facts.product(input.productId);
    if (!this.inventory && product.stock < input.quantity)
      throw new InvalidOrder('Cantidad superior al stock consultado');
    const total = product.price * input.quantity;
    if (!Number.isFinite(total)) throw new InvalidOrder('Total inválido');
    const state: OrderState = {
      id: input.requestId ?? this.id(),
      userId: input.userId,
      productId: product.id,
      productName: product.name,
      quantity: input.quantity,
      unitPrice: product.price,
      total,
      status: 'created',
      version: 1,
      createdAt: this.now(),
      ...(input.purchaseId && { purchaseId: input.purchaseId }),
      ...(this.inventory && { inventoryReserved: true }),
    };
    const event: OrderEvent = {
      id: this.id(),
      aggregateId: state.id,
      version: 1,
      schemaVersion: 1,
      occurredAt: state.createdAt,
      type: 'OrderCreated',
      data: state,
    };
    if (this.inventory) return this.inventory.create(event);
    await this.store.append(event);
    return state;
  }
}
export class CancelOrder {
  constructor(
    private readonly store: OrderEventStore,
    private readonly id: () => string,
    private readonly now: () => string,
    private readonly inventory?: OrderInventory,
  ) {}
  async execute(
    orderId: string,
    input: { reason: string },
  ): Promise<OrderState> {
    if (
      !input ||
      typeof input.reason !== 'string' ||
      !input.reason.trim() ||
      input.reason.length > 250
    ) {
      throw new InvalidOrder(
        'Motivo de cancelación obligatorio (máximo 250 caracteres)',
      );
    }
    const current = replay(await this.store.load(orderId));
    if (current.status !== 'created')
      throw new OrderConflict('El pedido ya está cancelado');
    await this.inventory?.beforeCancel(orderId);
    const next: OrderState = {
      ...current,
      version: current.version + 1,
      status: 'cancelled',
      cancellationReason: input.reason.trim(),
    };
    const event: OrderEvent = {
      id: this.id(),
      aggregateId: orderId,
      version: next.version,
      schemaVersion: 1,
      occurredAt: this.now(),
      type: 'OrderCancelled',
      data: next,
    };
    await this.store.append(event);
    if (this.inventory && current.inventoryReserved) {
      // The stored cancellation is retried by the inventory worker on network failures.
      await this.inventory.reconcile(event).catch(() => undefined);
    }
    return next;
  }
}
export class GetOrder {
  constructor(private readonly views: OrderViews) {}
  async execute(id: string) {
    const state = await this.views.find(id);
    if (!state)
      throw new OrderNotFound(
        'Pedido ausente en la proyección; si acaba de crearlo, reintente',
      );
    return state;
  }
}
export class GetOrderEvents {
  constructor(private readonly store: OrderEventStore) {}
  async execute(id: string) {
    const events = await this.store.load(id);
    if (!events.length) throw new OrderNotFound('Pedido no encontrado');
    return events;
  }
}
export class RebuildOrder {
  constructor(
    private readonly store: OrderEventStore,
    private readonly views: OrderViews,
  ) {}
  async execute(id: string) {
    const state = replay(await this.store.load(id));
    await this.views.rebuild(state);
    return state;
  }
}
export class RelayOutbox {
  constructor(
    private readonly outbox: Outbox,
    private readonly publisher: EventPublisher,
  ) {}
  async execute(): Promise<number> {
    let count = 0;
    for (const event of await this.outbox.pending()) {
      await this.publisher.publish(event);
      await this.outbox.delivered(event.id);
      count++;
    }
    return count;
  }
}
