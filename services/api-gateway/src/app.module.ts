import { AggregateOrder } from './application/aggregate-order.js';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ServiceClient } from './domain/service-client.js';
import { SessionVerifier } from './domain/session.js';
import { ForwardRequest } from './application/forward-request.js';
import { HttpServiceClient } from './infrastructure/http-service-client.js';
import { GatewayController } from './infrastructure/gateway.controller.js';
import { AuthGuard } from './infrastructure/auth/auth.guard.js';
import { HmacSessionVerifier } from './infrastructure/auth/hmac-session-verifier.js';
@Module({
  controllers: [GatewayController],
  providers: [
    {
      provide: SessionVerifier,
      useFactory: () =>
        new HmacSessionVerifier(
          process.env.AUTH_SECRET ?? 'univalle-shop-dev-secret-cambiar',
        ),
    },
    { provide: APP_GUARD, useClass: AuthGuard },
    {
      provide: AggregateOrder,
      useFactory: (c: ServiceClient) => new AggregateOrder(c),
      inject: [ServiceClient],
    },
    {
      provide: ServiceClient,
      useFactory: () =>
        new HttpServiceClient({
          payments: process.env.PAYMENTS_SERVICE_URL ?? 'http://127.0.0.1:3004',
          search: process.env.SEARCH_SERVICE_URL ?? 'http://127.0.0.1:3005',
          recommendations:
            process.env.RECOMMENDATIONS_SERVICE_URL ?? 'http://127.0.0.1:3006',
          orders: process.env.ORDERS_SERVICE_URL ?? 'http://127.0.0.1:3003',
          users: process.env.USERS_SERVICE_URL ?? 'http://127.0.0.1:3001',
          catalog: process.env.CATALOG_SERVICE_URL ?? 'http://127.0.0.1:3002',
        }),
    },
    {
      provide: ForwardRequest,
      useFactory: (client: ServiceClient) => new ForwardRequest(client),
      inject: [ServiceClient],
    },
  ],
})
export class AppModule {}
