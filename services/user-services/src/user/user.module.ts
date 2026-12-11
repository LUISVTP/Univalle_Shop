import { UserReader } from './domain/port/user-reader.js';
import { GetUserUseCase } from './application/use-cases/get-user.use-case.js';
import { LoginUserUseCase } from './application/use-cases/login-user.use-case.js';
import { UserQueryController } from './infrastructure/http/user-query.controller.js';
import { AuthController } from './infrastructure/http/auth.controller.js';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CreateUserUseCase } from './application/use-cases/create-user.use-case.js';
import { UserRepository } from './domain/port/repositories/user.repository.js';
import { UserCredentialsRepository } from './domain/port/repositories/user-credentials.repository.js';
import { UserMongoRepositoryAdapter } from './infrastructure/adapter/user-mongo-repository.adapter.js';
import { PasswordHasher } from './domain/port/password-hasher.js';
import { PasswordVerifier } from './domain/port/password-verifier.js';
import { SessionService } from './domain/port/session.service.js';
import { ScryptPasswordHasher } from './infrastructure/adapter/scrypt-password-hasher.js';
import { HmacSessionService } from './infrastructure/auth/hmac-session.service.js';
import { UserController } from './infrastructure/http/user.controller.js';
import { UserErrorFilter } from './infrastructure/http/user-error.filter.js';
import { APP_FILTER } from '@nestjs/core';
import {
  UserDocument,
  UserSchema,
} from './infrastructure/schemas/user.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: UserDocument.name, schema: UserSchema },
    ]),
  ],
  controllers: [UserController, UserQueryController, AuthController],
  providers: [
    { provide: UserReader, useExisting: UserRepository },
    {
      provide: GetUserUseCase,
      useFactory: (r: UserReader) => new GetUserUseCase(r),
      inject: [UserReader],
    },
    { provide: APP_FILTER, useClass: UserErrorFilter },
    { provide: PasswordHasher, useClass: ScryptPasswordHasher },
    { provide: PasswordVerifier, useExisting: PasswordHasher },
    {
      provide: SessionService,
      useFactory: () =>
        new HmacSessionService(
          process.env.AUTH_SECRET ?? 'univalle-shop-dev-secret-cambiar',
          Number(process.env.AUTH_TOKEN_TTL_SECONDS ?? 28800),
        ),
    },
    {
      provide: CreateUserUseCase,
      useFactory: (repository: UserRepository, hasher: PasswordHasher) =>
        new CreateUserUseCase(
          repository,
          hasher,
          process.env.ALLOWED_EMAIL_DOMAIN ?? 'correounivalle.edu.co',
        ),
      inject: [UserRepository, PasswordHasher],
    },
    {
      provide: LoginUserUseCase,
      useFactory: (
        credentials: UserCredentialsRepository,
        verifier: PasswordVerifier,
        sessions: SessionService,
      ) =>
        new LoginUserUseCase(
          credentials,
          verifier,
          sessions,
          process.env.ALLOWED_EMAIL_DOMAIN ?? 'correounivalle.edu.co',
        ),
      inject: [UserCredentialsRepository, PasswordVerifier, SessionService],
    },
    UserMongoRepositoryAdapter,
    { provide: UserRepository, useExisting: UserMongoRepositoryAdapter },
    {
      provide: UserCredentialsRepository,
      useExisting: UserMongoRepositoryAdapter,
    },
  ],
})
export class UserModule {}
