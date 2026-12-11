import { InvalidProduct, ProductRepository } from "../domain/product.js";
import type { Product } from "../domain/product.js";

export class CreateProduct {
  constructor(private readonly repository: ProductRepository) {}
  execute(input: Omit<Product, "id">): Promise<Product> {
    if (
      !input ||
      typeof input.name !== "string" ||
      !input.name.trim() ||
      input.name.trim().length > 150 ||
      !Number.isFinite(input.price) ||
      input.price <= 0 ||
      !Number.isSafeInteger(input.stock) ||
      input.stock < 0
    ) {
      throw new InvalidProduct(
        "Nombre obligatorio, precio positivo y stock entero no negativo",
      );
    }
    const imageUrl = input.imageUrl ?? null;
    if (imageUrl !== null && !isProductImageUrl(imageUrl)) {
      throw new InvalidProduct("Usa un enlace HTTPS directo a la foto");
    }
    const description = optionalText(input.description, 500, "La descripción");
    const category = optionalText(input.category, 60, "La categoría");
    return this.repository.save({
      name: input.name.trim(),
      price: input.price,
      stock: input.stock,
      imageUrl,
      ...(description && { description }),
      ...(category && { category }),
    });
  }
}

function optionalText(value: unknown, limit: number, label: string) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim().length > limit)
    throw new InvalidProduct(`${label} admite hasta ${limit} caracteres`);
  return value.trim();
}

function isProductImageUrl(value: unknown): boolean {
  if (typeof value !== "string" || value.length > 2048) return false;
  if (/^\/catalogo\/[a-z0-9-]+\.jpg$/.test(value)) return true;
  if (!/^https:\/\//i.test(value)) return false;
  const url = URL.parse(value);
  return url?.protocol === "https:" && !url.username && !url.password;
}

export class ListProducts {
  constructor(private readonly repository: ProductRepository) {}
  execute(): Promise<Product[]> {
    return this.repository.list();
  }
}
