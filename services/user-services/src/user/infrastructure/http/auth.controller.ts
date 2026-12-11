import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
} from '@nestjs/common';
import { LoginUserUseCase } from '../../application/use-cases/login-user.use-case.js';
import type { LoginUserInput } from '../../application/use-cases/login-user.use-case.js';
import { GetUserUseCase } from '../../application/use-cases/get-user.use-case.js';
import { SessionService } from '../../domain/port/session.service.js';
import { InvalidSession } from '../../domain/errors.js';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(LoginUserUseCase) private readonly login: LoginUserUseCase,
    @Inject(GetUserUseCase) private readonly getUser: GetUserUseCase,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  @Post('login')
  @HttpCode(200)
  async signIn(@Body() input: LoginUserInput) {
    return this.login.execute(input);
  }

  @Get('me')
  async me(@Headers('authorization') authorization?: string) {
    if (!authorization?.startsWith('Bearer ')) throw new InvalidSession();
    const session = this.sessions.verify(authorization.slice(7).trim());
    return this.getUser.execute(session.id);
  }
}
