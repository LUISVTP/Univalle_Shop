export interface Product {
  id?: string;
  name: string;
  price: number;
  stock: number;
  imageUrl?: string | null;
  description?: string;
  category?: string;
}
export abstract class ProductReader {
  abstract find(id: string): Promise<Product | null>;
}
export class ProductNotFound extends Error {}
export class InvalidProduct extends Error {}
export class InventoryConflict extends Error {}
export abstract class ProductInventory {
  abstract reserve(
    productId: string,
    orderId: string,
    quantity: number,
  ): Promise<void>;
  abstract release(
    productId: string,
    orderId: string,
    quantity: number,
  ): Promise<void>;
}
export abstract class ProductRepository {
  abstract save(product: Product): Promise<Product>;
  abstract list(): Promise<Product[]>;
}
