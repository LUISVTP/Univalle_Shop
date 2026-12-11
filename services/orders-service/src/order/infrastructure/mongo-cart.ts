import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { CartStore } from '../domain/cart.js';
import type { CartLine } from '../domain/cart.js';
import { OrderConflict } from '../domain/order.js';
import type { OrderProduct } from '../domain/ports.js';

interface CartRecord extends CartLine {
  _id: string;
  userId: string;
}
interface PurchaseDraft {
  _id: string;
  purchaseId: string;
  lineIds: string[];
}
@Injectable()
export class MongoCart extends CartStore {
  constructor(@InjectConnection() private readonly connection: Connection) {
    super();
  }
  private collection() {
    return this.connection.db!.collection<CartRecord>('cart_lines');
  }
  async onModuleInit() {
    await this.collection().createIndex({ userId: 1 });
  }
  async list(userId: string) {
    const rows = await this.collection()
      .find({ userId })
      .sort({ _id: 1 })
      .toArray();
    return rows.map(({ product, quantity, orderId, purchaseId }) => ({
      product,
      quantity,
      orderId,
      purchaseId,
    }));
  }
  async preparePurchase(userId: string, purchaseId: string) {
    const unassigned = {
      userId,
      orderId: { $exists: false },
      purchaseId: { $exists: false },
    };
    const lines = await this.collection()
      .find(unassigned, { projection: { _id: 1 } })
      .toArray();
    if (!lines.length) return this.list(userId);

    // Concurrent or interrupted checkout requests share one persisted snapshot.
    const drafts = this.connection.db!.collection<PurchaseDraft>(
      'cart_purchase_drafts',
    );
    let draft;
    try {
      draft = await drafts.findOneAndUpdate(
        { _id: userId },
        {
          $setOnInsert: { purchaseId, lineIds: lines.map((line) => line._id) },
        },
        { upsert: true, returnDocument: 'after' },
      );
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      draft = await drafts.findOne({ _id: userId });
    }
    if (draft) {
      await this.collection().updateMany(
        { ...unassigned, _id: { $in: draft.lineIds } },
        { $set: { purchaseId: draft.purchaseId } },
      );
      await drafts.deleteOne({ _id: userId, purchaseId: draft.purchaseId });
    }
    return this.list(userId);
  }
  async set(
    userId: string,
    product: OrderProduct,
    quantity: number,
    mode: 'set' | 'add' | 'merge',
  ) {
    const _id = `${userId}:${product.id}`;
    const limit = Math.min(product.stock, 100);
    for (let attempt = 0; attempt < 4; attempt++) {
      const current = await this.collection().findOne({ _id });
      if (current?.orderId)
        throw new OrderConflict(
          'Termina el pedido pendiente antes de cambiar el artículo',
        );
      const previous = current?.quantity ?? 0;
      const next =
        mode === 'add'
          ? previous + quantity
          : mode === 'merge'
            ? Math.max(previous, quantity)
            : quantity;
      if (next > limit)
        throw new OrderConflict('La cantidad supera las unidades disponibles');
      try {
        const result = await this.collection().updateOne(
          {
            _id,
            quantity: current ? previous : { $exists: false },
            orderId: { $exists: false },
          },
          { $set: { userId, product, quantity: next } },
          { upsert: !current },
        );
        if (result.matchedCount || result.upsertedCount) return;
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
      }
    }
    throw new OrderConflict('El carrito cambió. Vuelve a intentarlo');
  }
  async remove(userId: string, productId: string, orderId?: string) {
    const _id = `${userId}:${productId}`;
    const result = await this.collection().deleteOne({
      _id,
      orderId: orderId ?? { $exists: false },
    });
    if (
      !orderId &&
      !result.deletedCount &&
      (await this.collection().findOne({ _id, orderId: { $exists: true } }))
    )
      throw new OrderConflict('Termina o cancela el pedido pendiente');
  }
  async claim(userId: string, productId: string, orderId: string) {
    const row = await this.collection().findOneAndUpdate(
      { _id: `${userId}:${productId}` },
      [{ $set: { orderId: { $ifNull: ['$orderId', orderId] } } }],
      { returnDocument: 'after' },
    );
    return row;
  }
  async unlock(userId: string, productId: string, orderId: string) {
    await this.collection().updateOne(
      { _id: `${userId}:${productId}`, orderId },
      { $unset: { orderId: 1 } },
    );
  }
}
