import { createHmac, timingSafeEqual } from 'node:crypto';
import { InvalidSession, SessionVerifier } from '../../domain/session.js';
import type { SessionUser } from '../../domain/session.js';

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
 * Verifica el mismo token HS256 emitido por user-services.
 * El Gateway no consulta la base de usuarios para autorizar cada petición.
 */
export class HmacSessionVerifier extends SessionVerifier {
  constructor(private readonly secret: string) {
    super();
    if (secret.length < 16)
      throw new Error('AUTH_SECRET debe tener al menos 16 caracteres');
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
