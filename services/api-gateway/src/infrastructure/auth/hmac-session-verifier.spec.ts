import { HmacSessionVerifier } from './hmac-session-verifier.js';
import { InvalidSession } from '../../domain/session.js';
import { createHmac } from 'node:crypto';

const secret = 'secreto-de-prueba-con-longitud-suficiente';
const header = Buffer.from(
  JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
).toString('base64url');
function issue(
  payload: Record<string, unknown>,
  key = secret,
): string {
  const body = `${header}.${Buffer.from(JSON.stringify(payload)).toString(
    'base64url',
  )}`;
  const signature = createHmac('sha256', key).update(body).digest('base64url');
  return `${body}.${signature}`;
}

describe('HmacSessionVerifier del Gateway', () => {
  const verifier = new HmacSessionVerifier(secret);
  const base = {
    sub: 'a'.repeat(24),
    name: 'Ana',
    email: 'ana@correounivalle.edu.co',
    iss: 'univalleshop',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  it('acepta un token válido emitido por user-services', () => {
    expect(verifier.verify(issue(base))).toEqual({
      id: base.sub,
      name: base.name,
      email: base.email,
    });
  });
  it('rechaza firmas, emisores y expiraciones inválidas', () => {
    expect(() => verifier.verify(issue(base, `${secret}-otro`))).toThrow(
      InvalidSession,
    );
    expect(() => verifier.verify(issue({ ...base, iss: 'otro' }))).toThrow(
      InvalidSession,
    );
    expect(() =>
      verifier.verify(
        issue({ ...base, exp: Math.floor(Date.now() / 1000) - 1 }),
      ),
    ).toThrow(InvalidSession);
  });
  it('rechaza identificadores de usuario mal formados', () => {
    expect(() => verifier.verify(issue({ ...base, sub: 'admin' }))).toThrow(
      InvalidSession,
    );
  });
});
