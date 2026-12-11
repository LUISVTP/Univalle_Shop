import { HmacSessionService } from './hmac-session.service.js';
import { InvalidSession } from '../../domain/errors.js';

describe('HmacSessionService', () => {
  const secret = 'secreto-de-prueba-con-longitud-suficiente';
  const session = new HmacSessionService(secret, 3600);
  const user = {
    id: 'a'.repeat(24),
    name: 'Ana',
    email: 'ana@correounivalle.edu.co',
  };
  it('emite y verifica la identidad del usuario', () => {
    const token = session.issue(user);
    expect(token.split('.')).toHaveLength(3);
    expect(session.verify(token)).toEqual(user);
  });
  it('rechaza un token alterado', () => {
    const token = session.issue(user);
    const [header, payload, signature] = token.split('.');
    const tampered = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), sub: 'b'.repeat(24) }),
    ).toString('base64url');
    expect(() => session.verify(`${header}.${tampered}.${signature}`)).toThrow(
      InvalidSession,
    );
  });
  it('rechaza un token firmado con otro secreto', () => {
    const other = new HmacSessionService(`${secret}-otro`, 3600);
    expect(() => session.verify(other.issue(user))).toThrow(InvalidSession);
  });
  it('rechaza un token expirado', () => {
    const short = new HmacSessionService(secret, 60);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const token = short.issue(user);
    vi.spyOn(Date, 'now').mockReturnValue(now + 61_000);
    expect(() => short.verify(token)).toThrow(InvalidSession);
    vi.restoreAllMocks();
  });
});
