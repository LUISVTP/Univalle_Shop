import { Injectable } from '@nestjs/common';
import { InjectModel, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Model, Schema as MongoSchema, Types } from 'mongoose';
import type { Product } from '../domain/product.js';
import {
  InventoryConflict,
  ProductNotFound,
  ProductReader,
  ProductRepository,
  InvalidProduct,
} from '../domain/product.js';

type Reservation = {
  quantity: number;
  status: 'reserved' | 'released' | 'rejected';
};

@Schema({ collection: 'products', timestamps: true })
export class ProductDocument {
  @Prop({ required: true }) name: string;
  @Prop({ required: true, min: 0 }) price: number;
  @Prop({ required: true, min: 0 }) stock: number;
  @Prop({ type: String }) imageUrl?: string | null;
  @Prop({ type: String }) description?: string;
  @Prop({ type: String }) category?: string;
  @Prop({ type: MongoSchema.Types.Mixed }) inventory?: Record<
    string,
    Reservation
  >;
}
export const ProductSchema = SchemaFactory.createForClass(ProductDocument);

function toProduct(row: ProductDocument & { _id: Types.ObjectId }): Product {
  return {
    id: row._id.toString(),
    name: row.name,
    price: row.price,
    stock: row.stock,
    imageUrl: row.imageUrl,
    description: row.description,
    category: row.category,
  };
}

function validateMovement(
  productId: string,
  orderId: string,
  quantity: number,
) {
  if (
    !/^[a-f0-9]{24}$/i.test(productId) ||
    !/^[a-f0-9-]{36}$/i.test(orderId) ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    quantity > 100
  )
    throw new InvalidProduct('Movimiento de inventario inválido');
}

@Injectable()
export class ProductMongoAdapter
  extends ProductRepository
  implements ProductReader
{
  constructor(
    @InjectModel(ProductDocument.name)
    private readonly model: Model<ProductDocument>,
  ) {
    super();
  }
  async save(product: Product): Promise<Product> {
    const saved = await this.model.create(product);
    return toProduct(saved);
  }
  async find(id: string): Promise<Product | null> {
    const row = await this.model.findById(id).lean().exec();
    return row ? toProduct(row) : null;
  }
  async list(): Promise<Product[]> {
    const rows = await this.model
      .find()
      .sort({ _id: 1 })
      .limit(100)
      .lean()
      .exec();
    return rows.map(toProduct);
  }
  async reserve(productId: string, orderId: string, quantity: number) {
    validateMovement(productId, orderId, quantity);
    const _id = new Types.ObjectId(productId);
    const key = `inventory.${orderId}`;
    const enoughStock = { $gte: ['$stock', quantity] };
    // Both the deduction and the retry result belong to the same Mongo document.
    const row =
      (await this.model.collection.findOneAndUpdate(
        { _id, [key]: { $exists: false } },
        [
          {
            $set: {
              stock: {
                $cond: [
                  enoughStock,
                  { $subtract: ['$stock', quantity] },
                  '$stock',
                ],
              },
              [key]: {
                quantity,
                status: { $cond: [enoughStock, 'reserved', 'rejected'] },
              },
            },
          },
        ],
        { returnDocument: 'after' },
      )) ?? (await this.model.findById(_id).select(key).lean().exec());
    if (!row) throw new ProductNotFound('Producto no encontrado');
    const movement = row.inventory?.[orderId] as Reservation | undefined;
    if (movement?.quantity !== quantity || movement.status !== 'reserved')
      throw new InventoryConflict(
        'No hay suficientes unidades disponibles para este pedido',
      );
  }
  async release(productId: string, orderId: string, quantity: number) {
    validateMovement(productId, orderId, quantity);
    const key = `inventory.${orderId}`;
    await this.model
      .updateOne(
        {
          _id: productId,
          [`${key}.quantity`]: quantity,
          [`${key}.status`]: 'reserved',
        },
        { $inc: { stock: quantity }, $set: { [`${key}.status`]: 'released' } },
      )
      .exec();
  }
}
