import {
  ArgumentsHost,
  Body,
  Catch,
  Controller,
  Get,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import type { ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { CreateProduct, ListProducts } from '../application/catalog.js';
import {
  InvalidProduct,
  InventoryConflict,
  ProductInventory,
  ProductNotFound,
} from '../domain/product.js';
import type { Product } from '../domain/product.js';

@Controller('products')
export class ProductController {
  constructor(
    @Inject(CreateProduct) private readonly createProduct: CreateProduct,
    @Inject(ListProducts) private readonly listProducts: ListProducts,
  ) {}
  @Post() create(@Body() input: Omit<Product, 'id'>) {
    return this.createProduct.execute(input);
  }
  @Get() list() {
    return this.listProducts.execute();
  }
}
@Controller('internal/inventory')
export class InventoryController {
  constructor(
    @Inject(ProductInventory) private readonly inventory: ProductInventory,
  ) {}
  @Post(':productId/:orderId/reserve') async reserve(
    @Param('productId') productId: string,
    @Param('orderId') orderId: string,
    @Body() input: { quantity: number },
  ) {
    await this.inventory.reserve(productId, orderId, input?.quantity);
    return { ok: true };
  }
  @Post(':productId/:orderId/release') async release(
    @Param('productId') productId: string,
    @Param('orderId') orderId: string,
    @Body() input: { quantity: number },
  ) {
    await this.inventory.release(productId, orderId, input?.quantity);
    return { ok: true };
  }
}

@Catch(InvalidProduct, ProductNotFound, InventoryConflict)
export class ProductErrorFilter implements ExceptionFilter {
  catch(error: Error, host: ArgumentsHost) {
    const status =
      error instanceof InvalidProduct
        ? 400
        : error instanceof InventoryConflict
          ? 409
          : 404;
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({ statusCode: status, message: error.message });
  }
}
