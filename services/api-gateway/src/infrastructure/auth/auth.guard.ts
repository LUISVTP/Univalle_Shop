import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  InvalidSession,
  SessionVerifier,
} from '../../domain/session.js';
import type { SessionUser } from '../../domain/session.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly verifier: SessionVerifier,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: SessionUser }>();
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer '))
      throw new UnauthorizedException(
        'Inicia sesión con tu correo institucional',
      );

    try {
      request.user = this.verifier.verify(authorization.slice(7).trim());
      return true;
    } catch (error) {
      if (error instanceof InvalidSession)
        throw new UnauthorizedException('Sesión inválida o expirada');
      throw error;
    }
  }
}
