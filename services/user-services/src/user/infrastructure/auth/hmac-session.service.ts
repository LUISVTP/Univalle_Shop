import { createHmac, timingSafeEqual } from 'node:crypto';
import { InvalidSession } from '../../domain/errors.js';
import { SessionService } from '../../domain/port/session.service.js';
import type { SessionUser } from '../../domain/port/session.service.js';

interface TokenPayload {
  sub: string;
  name: string;
  email: string;
  iss: 'univalleshop';
  iat: number;
  exp: number;
}

const HEADER = Buffer.from(
  JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
).toString('base64url');

function signature(input: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(input).digest();
}

/**
 * Token compacto firmado con HMAC-SHA256 (mismo formato que un JWT HS256).
 * Se implementa con node:crypto para no agregar dependencias al servicio.
 */
export class HmacSessionService extends SessionService {
  constructor(
    private readonly secret: string,
    private readonly ttlSeconds: number,
  ) {
    super();
    if (secret.length < 16)
      throw new Error('AUTH_SECRET debe tener al menos 16 caracteres');
    if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 60)
      throw new Error('AUTH_TOKEN_TTL_SECONDS debe ser un entero mayor a 60');
  }

  issue(user: SessionUser): string {
    const now = Math.floor(Date.now() / 1000);
    const payload: TokenPayload = {
      sub: user.id,
      name: user.name,
      email: user.email,
      iss: 'univalleshop',
      iat: now,
      exp: now + this.ttlSeconds,
    };
    const body = `${HEADER}.${Buffer.from(JSON.stringify(payload)).toString(
      'base64url',
    )}`;
    return `${body}.${signature(body, this.secret).toString('base64url')}`;
  }

  verify(token: string): SessionUser {
    if (typeof token !== 'string') throw new InvalidSession();
    const parts = token.split('.');
    if (parts.length !== 3) throw new InvalidSession();
    const [header, payload, received] = parts;
    if (header !== HEADER) throw new InvalidSession();

    const expected = signature(`${header}.${payload}`, this.secret);
    let provided: Buffer;
    try {
      provided = Buffer.from(received, 'base64url');
    } catch {
      throw new InvalidSession();
    }
    if (
      provided.length !== expected.length ||
      !timingSafeEqual(provided, expected)
    )
      throw new InvalidSession();

    let claims: TokenPayload;
    try {
      claims = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as TokenPayload;
    } catch {
      throw new InvalidSession();
    }
    if (
      claims.iss !== 'univalleshop' ||
      !Number.isSafeInteger(claims.exp) ||
      claims.exp <= Math.floor(Date.now() / 1000) ||
      typeof claims.sub !== 'string' ||
      !/^[a-f0-9]{24}$/i.test(claims.sub) ||
      typeof claims.email !== 'string' ||
      typeof claims.name !== 'string'
    )
      throw new InvalidSession();

    return { id: claims.sub, email: claims.email, name: claims.name };
  }
}
