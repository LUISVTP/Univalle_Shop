import { Body, Controller, Get, Inject, Param, Post } from '@nestjs/common';
import { CreatePayment, GetPayment } from '../application/payments.js';
import { PaymentRecords, PaymentRepository } from '../domain/payment.js';
import { DomainError } from '../domain/errors.js';
@Controller('payments')
export class PaymentController {
  constructor(
    @Inject(CreatePayment) private readonly create: CreatePayment,
    @Inject(GetPayment) private readonly get: GetPayment,
  ) {}
  @Post() pay(@Body() body: { orderId: string; idempotencyKey: string }) {
    return this.create.execute(body);
  }
  @Get(':id') find(@Param('id') id: string) {
    return this.get.execute(id);
  }
}
@Controller()
export class PaymentHistoryController {
  constructor(
    @Inject(PaymentRecords) private readonly records: PaymentRecords,
    @Inject(PaymentRepository) private readonly payments: PaymentRepository,
  ) {}
  @Get('users/:id/payments') history(@Param('id') id: string) {
    if (!/^[a-f0-9]{24}$/i.test(id))
      throw new DomainError('invalid', 'Identificador de usuario inválido');
    return this.records.forUser(id);
  }
  @Get('internal/payments/:id') async byOrder(@Param('id') id: string) {
    return { status: (await this.payments.byOrder(id))?.status ?? null };
  }
  @Post('internal/payments/:id/block') async block(@Param('id') id: string) {
    if (!/^[a-f0-9-]{36}$/i.test(id))
      throw new DomainError('invalid', 'Identificador de pedido inválido');
    await this.records.block(id);
    return { ok: true };
  }
}
