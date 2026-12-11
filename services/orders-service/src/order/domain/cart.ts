import type { OrderProduct } from './ports.js';

export interface CartLine {
  product: OrderProduct;
  quantity: number;
  orderId?: string;
  purchaseId?: string;
}
export abstract class CartStore {
  abstract list(userId: string): Promise<CartLine[]>;
  abstract preparePurchase(
    userId: string,
    purchaseId: string,
  ): Promise<CartLine[]>;
  abstract set(
    userId: string,
    product: OrderProduct,
    quantity: number,
    mode: 'set' | 'add' | 'merge',
  ): Promise<void>;
  abstract remove(
    userId: string,
    productId: string,
    orderId?: string,
  ): Promise<void>;
  abstract claim(
    userId: string,
    productId: string,
    orderId: string,
  ): Promise<CartLine | null>;
  abstract unlock(
    userId: string,
    productId: string,
    orderId: string,
  ): Promise<void>;
}
