import {
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { AggregateOrder } from '../application/aggregate-order.js';
import { ForwardRequest } from '../application/forward-request.js';
import {
  ServiceTimeout,
  ServiceUnavailable,
} from '../domain/service-client.js';
import type { Service, ServiceResponse } from '../domain/service-client.js';
import type { SessionUser } from '../domain/session.js';
import { CurrentUser } from './auth/current-user.decorator.js';
import { Public } from './auth/public.decorator.js';

function notFound(message: string): ServiceResponse {
  return { status: 404, body: { statusCode: 404, message } };
}

@Controller()
export class GatewayController {
  constructor(
    @Inject(ForwardRequest) private readonly forward: ForwardRequest,
    @Inject(AggregateOrder) private readonly aggregate: AggregateOrder,
  ) {}

  @Public()
  @Get('health') health() {
    return { status: 'ok' };
  }

  @Public()
  @Post('api/auth/login') login(@Body() body: unknown, @Res() res: Response) {
    return this.send('users', 'POST', '/auth/login', res, body);
  }

  @Get('api/auth/me') me(
    @Headers('authorization') authorization: string | undefined,
    @Res() res: Response,
  ) {
    return this.send('users', 'GET', '/auth/me', res, undefined, {
      authorization: authorization ?? '',
    });
  }

  @Public()
  @Post('api/users') createUser(@Body() body: unknown, @Res() res: Response) {
    return this.send('users', 'POST', '/users', res, body);
  }

  @Post('api/products') createProduct(
    @Body() body: unknown,
    @Res() res: Response,
  ) {
    return this.send('catalog', 'POST', '/products', res, body);
  }

  @Public()
  @Get('api/products') listProducts(@Res() res: Response) {
    return this.send('catalog', 'GET', '/products', res);
  }

  @Get('api/users/:id') user(
    @Param('id') id: string,
    @CurrentUser() session: SessionUser,
    @Res() res: Response,
  ) {
    // El perfil solo es visible para su dueño.
    if (id !== session.id)
      return res
        .status(404)
        .json({ statusCode: 404, message: 'Usuario no encontrado' });
    return this.send('users', 'GET', `/users/${encodeURIComponent(id)}`, res);
  }

  @Public()
  @Get('api/products/:id') product(
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    return this.send(
      'catalog',
      'GET',
      `/products/${encodeURIComponent(id)}`,
      res,
    );
  }

  @Public()
  @Get('api/products/:id/activity') activity(
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    return this.send(
      'catalog',
      'GET',
      `/products/${encodeURIComponent(id)}/activity`,
      res,
    );
  }

  @Get('api/orders') listOrders(
    @CurrentUser() session: SessionUser,
    @Res() res: Response,
  ) {
    return this.send(
      'orders',
      'GET',
      `/orders?userId=${encodeURIComponent(session.id)}`,
      res,
    );
  }

  @Post('api/orders') createOrder(
    @Body() body: unknown,
    @CurrentUser() session: SessionUser,
    @Res() res: Response,
  ) {
    const input =
      body && typeof body === 'object'
        ? (body as Record<string, unknown>)
        : null;
    if (!input)
      return res
        .status(400)
        .json({ statusCode: 400, message: 'Datos del pedido inválidos' });
    // El Gateway decide el comprador; nunca confía en un userId del cliente.
    return this.send('orders', 'POST', '/orders', res, {
      productId: input.productId,
      quantity: input.quantity,
      userId: session.id,
    });
  }

  @Get('api/orders/:id') order(
    @Param('id') id: string,
    @CurrentUser() session: SessionUser,
    @Res() res: Response,
  ) {
    return this.ownedOrder(res, id, session.id);
  }

  @Get('api/orders/:id/events') events(
    @Param('id') id: string,
    @CurrentUser() session: SessionUser,
    @Res() res: Response,
  ) {
    return this.ownedOrder(res, id, session.id, () =>
      this.forward.execute(
        'orders',
        'GET',
        `/orders/${encodeURIComponent(id)}/events`,
      ),
    );
  }

  @Post('api/orders/:id/cancel') cancel(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() session: SessionUser,
    @Res() res: Response,
  ) {
    return this.ownedOrder(res, id, session.id, () =>
      this.forward.execute(
        'orders',
        'POST',
        `/orders/${encodeURIComponent(id)}/cancel`,
        body,
      ),
    );
  }

  @Post('api/orders/:id/rebuild') rebuild(
    @Param('id') id: string,
    @CurrentUser() session: SessionUser,
    @Res() res: Response,
  ) {
    return this.ownedOrder(res, id, session.id, () =>
      this.forward.execute(
        'orders',
        'POST',
        `/orders/${encodeURIComponent(id)}/rebuild`,
        {},
      ),
    );
  }

  @Get('api/orders/:id/summary') async summary(
    @Param('id') id: string,
    @CurrentUser() session: SessionUser,
    @Res() res: Response,
  ) {
    return this.ownedOrder(res, id, session.id, () =>
      this.aggregate.execute(id),
    );
  }

  @Post('api/payments') pay(
    @Body() body: unknown,
    @CurrentUser() session: SessionUser,
    @Res() res: Response,
  ) {
    const input =
      body && typeof body === 'object'
        ? (body as Record<string, unknown>)
        : null;
    if (!input || typeof input.orderId !== 'string')
      return res
        .status(400)
        .json({ statusCode: 400, message: 'Pedido a pagar inválido' });
    return this.ownedOrder(res, input.orderId, session.id, () =>
      this.forward.execute('payments', 'POST', '/payments', body),
    );
  }

  @Get('api/payments/:id') payment(
    @Param('id') id: string,
    @CurrentUser() session: SessionUser,
    @Res() res: Response,
  ) {
    return this.run(res, async () => {
      const payment = await this.forward.execute(
        'payments',
        'GET',
        `/payments/${encodeURIComponent(id)}`,
      );
      if (payment.status !== 200) return payment;
      const owner = (payment.body as { userId?: unknown } | null)?.userId;
      if (owner !== session.id)
        return notFound('Transacción no encontrada');
      return payment;
    });
  }

  @Public()
  @Get('api/search') search(
    @Query('q') q: string | undefined,
    @Query('maxPrice') maxPrice: string | undefined,
    @Res() res: Response,
  ) {
    if (
      (q !== undefined && typeof q !== 'string') ||
      (maxPrice !== undefined && typeof maxPrice !== 'string')
    )
      return res
        .status(400)
        .json({ message: 'Parámetros de búsqueda inválidos' });
    const params = new URLSearchParams();
    if (q !== undefined) params.set('q', q);
    if (maxPrice !== undefined) params.set('maxPrice', maxPrice);
    return this.send('search', 'GET', `/search?${params}`, res);
  }

  @Get('api/recommendations/:userId') recommendations(
    @Param('userId') id: string,
    @CurrentUser() session: SessionUser,
    @Res() res: Response,
  ) {
    if (id !== session.id)
      return res
        .status(404)
        .json({ statusCode: 404, message: 'Usuario no encontrado' });
    return this.send(
      'recommendations',
      'GET',
      `/recommendations/${encodeURIComponent(id)}`,
      res,
    );
  }

  @Post('api/recommendations/:userId/preferences') preferences(
    @Param('userId') id: string,
    @Body() body: unknown,
    @CurrentUser() session: SessionUser,
    @Res() res: Response,
  ) {
    if (id !== session.id)
      return res
        .status(404)
        .json({ statusCode: 404, message: 'Usuario no encontrado' });
    return this.send(
      'recommendations',
      'POST',
      `/recommendations/${encodeURIComponent(id)}/preferences`,
      res,
      body,
    );
  }

  private ownedOrder(
    res: Response,
    id: string,
    userId: string,
    next?: () => Promise<ServiceResponse>,
  ) {
    return this.run(res, async () => {
      const current = await this.forward.execute(
        'orders',
        'GET',
        `/orders/${encodeURIComponent(id)}`,
      );
      if (current.status !== 200) return current;
      const owner = (current.body as { userId?: unknown } | null)?.userId;
      if (owner !== userId) return notFound('Pedido no encontrado');
      return next ? next() : current;
    });
  }

  private async send(
    service: Service,
    method: 'GET' | 'POST',
    path: string,
    res: Response,
    body?: unknown,
    headers?: Record<string, string>,
  ) {
    return this.run(res, () =>
      this.forward.execute(service, method, path, body, headers),
    );
  }

  private async run(
    res: Response,
    action: () => Promise<ServiceResponse>,
  ) {
    try {
      const result = await action();
      return res.status(result.status).json(result.body);
    } catch (error) {
      if (!(
        error instanceof ServiceTimeout || error instanceof ServiceUnavailable
      ))
        throw error;
      const status = error instanceof ServiceTimeout ? 504 : 502;
      return res
        .status(status)
        .json({ statusCode: status, message: error.message });
    }
  }
}
