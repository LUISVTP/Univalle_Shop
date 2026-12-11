import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import {
  CancelOrder,
  CreateOrder,
  GetOrder,
  GetOrderEvents,
  OrderInventory,
  RebuildOrder,
  RelayOutbox,
} from './application/orders.js';
import {
  EventPublisher,
  OrderEventStore,
  OrderFacts,
  OrderViews,
  Outbox,
} from './domain/ports.js';
import { CartStore } from './domain/cart.js';
import { CustomerOrders } from './application/cart.js';
import { MongoCart } from './infrastructure/mongo-cart.js';
import {
  MongoOrderStore,
  MongoOrderViews,
} from './infrastructure/mongo-order-store.js';
import { HttpOrderFacts } from './infrastructure/http-order-facts.js';
import {
  OrderController,
  OrderErrorFilter,
  CustomerOrdersController,
} from './infrastructure/order.controller.js';
import {
  BrokerEventPublisher,
  OrderWorkers,
} from './infrastructure/order-workers.js';
import { BrokerTransport } from '../messaging/broker-transport.js';
const clock = () => new Date().toISOString();
@Module({
  controllers: [OrderController, CustomerOrdersController],
  providers: [
    MongoOrderStore,
    { provide: OrderEventStore, useExisting: MongoOrderStore },
    { provide: Outbox, useExisting: MongoOrderStore },
    { provide: OrderViews, useClass: MongoOrderViews },
    { provide: CartStore, useClass: MongoCart },
    {
      provide: HttpOrderFacts,
      useFactory: () =>
        new HttpOrderFacts(
          process.env.USERS_SERVICE_URL ?? 'http://127.0.0.1:3001',
          process.env.CATALOG_SERVICE_URL ?? 'http://127.0.0.1:3002',
          process.env.PAYMENTS_SERVICE_URL,
        ),
    },
    { provide: OrderFacts, useExisting: HttpOrderFacts },
    {
      provide: OrderInventory,
      useFactory: (s: MongoOrderStore, f: HttpOrderFacts) =>
        new OrderInventory(s, f),
      inject: [MongoOrderStore, HttpOrderFacts],
    },
    {
      provide: CustomerOrders,
      useFactory: (
        f: HttpOrderFacts,
        s: MongoOrderStore,
        c: CartStore,
        o: CreateOrder,
      ) => new CustomerOrders(f, s, s, c, o, f, randomUUID),
      inject: [HttpOrderFacts, MongoOrderStore, CartStore, CreateOrder],
    },
    {
      provide: BrokerTransport,
      useFactory: () => new BrokerTransport('orders-read-model-v1'),
    },
    {
      provide: EventPublisher,
      useFactory: (bus: BrokerTransport) => new BrokerEventPublisher(bus),
      inject: [BrokerTransport],
    },
    {
      provide: CreateOrder,
      useFactory: (s: OrderEventStore, f: OrderFacts, i: OrderInventory) =>
        new CreateOrder(s, f, randomUUID, clock, i),
      inject: [OrderEventStore, OrderFacts, OrderInventory],
    },
    {
      provide: CancelOrder,
      useFactory: (s: OrderEventStore, i: OrderInventory) =>
        new CancelOrder(s, randomUUID, clock, i),
      inject: [OrderEventStore, OrderInventory],
    },
    {
      provide: GetOrder,
      useFactory: (v: OrderViews) => new GetOrder(v),
      inject: [OrderViews],
    },
    {
      provide: GetOrderEvents,
      useFactory: (s: OrderEventStore) => new GetOrderEvents(s),
      inject: [OrderEventStore],
    },
    {
      provide: RebuildOrder,
      useFactory: (s: OrderEventStore, v: OrderViews) => new RebuildOrder(s, v),
      inject: [OrderEventStore, OrderViews],
    },
    {
      provide: RelayOutbox,
      useFactory: (o: Outbox, p: EventPublisher) => new RelayOutbox(o, p),
      inject: [Outbox, EventPublisher],
    },
    { provide: APP_FILTER, useClass: OrderErrorFilter },
    OrderWorkers,
  ],
})
export class OrderModule {}
