import { CartStore } from '../domain/cart.js';
import type { InventoryClient } from '../domain/ports.js';
import { OrderEventStore, OrderFacts, OrderHistory } from '../domain/ports.js';
import {
  InvalidOrder,
  InventoryRejected,
  OrderConflict,
  ReferenceNotFound,
  replay,
} from '../domain/order.js';
import { CreateOrder } from './orders.js';

function objectId(id: unknown): asserts id is string {
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id))
    throw new InvalidOrder('Identificador de usuario o producto inválido');
}

export class CustomerOrders {
  constructor(
    private readonly facts: OrderFacts,
    private readonly history: OrderHistory,
    private readonly events: OrderEventStore,
    private readonly cart: CartStore,
    private readonly createOrder: CreateOrder,
    private readonly inventory: InventoryClient,
    private readonly id: () => string,
  ) {}
  private async verifyUser(userId: string) {
    objectId(userId);
    await this.facts.userExists(userId);
  }
  async orders(userId: string) {
    await this.verifyUser(userId);
    return this.history.forUser(userId);
  }
  async lines(userId: string) {
    await this.verifyUser(userId);
    return this.cart.list(userId);
  }
  async preparePurchase(userId: string) {
    await this.verifyUser(userId);
    return this.cart.preparePurchase(userId, this.id());
  }
  async change(
    userId: string,
    input: {
      productId: string;
      quantity: number;
      mode?: 'set' | 'add' | 'merge';
    },
  ) {
    const { productId, quantity, mode = 'set' } = input ?? {};
    objectId(productId);
    if (
      !Number.isSafeInteger(quantity) ||
      quantity < 0 ||
      quantity > 100 ||
      !['set', 'add', 'merge'].includes(mode) ||
      (quantity === 0 && mode !== 'set')
    )
      throw new InvalidOrder('Cantidad inválida para el carrito');
    await this.verifyUser(userId);
    if (quantity === 0) await this.cart.remove(userId, productId);
    else
      await this.cart.set(
        userId,
        await this.facts.product(productId),
        quantity,
        mode,
      );
    return this.cart.list(userId);
  }
  async checkout(userId: string, productId: string) {
    objectId(productId);
    await this.verifyUser(userId);
    const line = await this.cart.claim(userId, productId, this.id());
    if (!line?.orderId)
      throw new ReferenceNotFound('El artículo ya no está en el carrito');
    try {
      return await this.createOrder.execute({
        userId,
        productId,
        quantity: line.quantity,
        requestId: line.orderId,
        purchaseId: line.purchaseId,
      });
    } catch (error) {
      if (
        error instanceof InventoryRejected ||
        error instanceof ReferenceNotFound
      )
        await this.cart.unlock(userId, productId, line.orderId);
      throw error;
    }
  }
  async finish(userId: string, id: string) {
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id))
      throw new InvalidOrder('Identificador de pedido inválido');
    await this.verifyUser(userId);
    const order = replay(await this.events.load(id));
    if (order.userId !== userId)
      throw new ReferenceNotFound('El pedido no pertenece a este perfil');
    if (
      order.status !== 'cancelled' &&
      (await this.inventory.paymentStatus(id)) !== 'approved'
    )
      throw new OrderConflict('El pago del pedido sigue pendiente');
    await this.cart.remove(userId, order.productId, id);
    return this.cart.list(userId);
  }
}
