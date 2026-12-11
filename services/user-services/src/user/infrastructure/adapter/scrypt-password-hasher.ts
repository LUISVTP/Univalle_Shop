import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { PasswordHasher } from '../../domain/port/password-hasher.js';
import { PasswordVerifier } from '../../domain/port/password-verifier.js';

const derive = promisify(scrypt);
export class ScryptPasswordHasher extends PasswordHasher implements PasswordVerifier {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const key = (await derive(password, salt, 64)) as Buffer;
    return `scrypt$${salt}$${key.toString('hex')}`;
  }

  async verify(password: string, passwordHash: string): Promise<boolean> {
    const parts = passwordHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, hex] = parts;
    if (!salt || !/^[a-f0-9]{128}$/i.test(hex)) return false;
    const expected = Buffer.from(hex, 'hex');
    const actual = (await derive(password, salt, 64)) as Buffer;
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  }
}
