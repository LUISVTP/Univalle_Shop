import { OrderFacts } from '../domain/ports.js';
import type { OrderProduct } from '../domain/ports.js';
import {
  DependencyUnavailable,
  InventoryRejected,
  OrderConflict,
  ReferenceNotFound,
} from '../domain/order.js';
import type { OrderState } from '../domain/order.js';
export class HttpOrderFacts extends OrderFacts {
  constructor(
    private readonly usersUrl: string,
    private readonly catalogUrl: string,
    private readonly paymentsUrl?: string,
  ) {
    super();
  }
  private async request(url: string, body?: unknown): Promise<unknown> {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(3000),
        redirect: 'error',
        ...(body !== undefined && {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      });
      if (response.status === 404 || response.status === 400)
        throw new ReferenceNotFound('Usuario o producto no encontrado');
      if (response.status === 409)
        throw new OrderConflict(
          'La operación entra en conflicto con el estado actual',
        );
      if (!response.ok)
        throw new DependencyUnavailable('Servicio de referencia no disponible');
      return await response.json();
    } catch (error) {
      if (
        error instanceof ReferenceNotFound ||
        error instanceof DependencyUnavailable ||
        error instanceof OrderConflict
      )
        throw error;
      throw new DependencyUnavailable(
        'No fue posible consultar usuarios o catálogo',
      );
    }
  }
  async userExists(id: string) {
    await this.request(
      new URL(`/users/${encodeURIComponent(id)}`, this.usersUrl).href,
    );
  }
  async product(id: string) {
    const result = (await this.request(
      new URL(`/products/${encodeURIComponent(id)}`, this.catalogUrl).href,
    )) as Record<string, unknown>;
    if (
      result.id !== id ||
      typeof result.name !== 'string' ||
      typeof result.price !== 'number' ||
      !Number.isFinite(result.price) ||
      result.price <= 0 ||
      !Number.isSafeInteger(result.stock) ||
      Number(result.stock) < 0
    ) {
      throw new DependencyUnavailable('Respuesta de catálogo inválida');
    }
    return result as unknown as OrderProduct;
  }
  async reserve(order: OrderState) {
    try {
      await this.movement(order, 'reserve');
    } catch (error) {
      if (error instanceof OrderConflict)
        throw new InventoryRejected(
          'No hay suficientes unidades disponibles para este pedido',
        );
      throw error;
    }
  }
  async release(order: OrderState) {
    await this.movement(order, 'release');
  }
  private async movement(order: OrderState, action: 'reserve' | 'release') {
    await this.request(
      new URL(
        `/internal/inventory/${encodeURIComponent(order.productId)}/${encodeURIComponent(order.id)}/${action}`,
        this.catalogUrl,
      ).href,
      { quantity: order.quantity },
    );
  }
  async blockPayment(id: string) {
    if (!this.paymentsUrl) return;
    try {
      await this.request(
        new URL(
          `/internal/payments/${encodeURIComponent(id)}/block`,
          this.paymentsUrl,
        ).href,
        {},
      );
    } catch (error) {
      if (error instanceof OrderConflict)
        throw new OrderConflict('Un pedido pagado no se puede cancelar');
      throw error;
    }
  }
  async paymentStatus(id: string): Promise<'approved' | 'declined' | null> {
    if (!this.paymentsUrl) return null;
    const payment = (await this.request(
      new URL(`/internal/payments/${encodeURIComponent(id)}`, this.paymentsUrl)
        .href,
    )) as { status?: string } | null;
    return payment?.status === 'approved' || payment?.status === 'declined'
      ? payment.status
      : null;
  }
}
