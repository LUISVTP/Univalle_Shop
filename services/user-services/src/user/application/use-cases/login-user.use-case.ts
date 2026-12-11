import { UserCredentialsRepository } from '../../domain/port/repositories/user-credentials.repository.js';
import { PasswordVerifier } from '../../domain/port/password-verifier.js';
import { SessionService } from '../../domain/port/session.service.js';
import { InvalidCredentials, InvalidUser } from '../../domain/errors.js';

export interface LoginUserInput {
  email: string;
  password: string;
}

export class LoginUserUseCase {
  constructor(
    private readonly credentials: UserCredentialsRepository,
    private readonly passwordVerifier: PasswordVerifier,
    private readonly sessions: SessionService,
    private readonly allowedEmailDomain: string,
  ) {}

  async execute(input: LoginUserInput) {
    if (
      !input ||
      typeof input.email !== 'string' ||
      typeof input.password !== 'string'
    )
      throw new InvalidUser('Correo y contraseña son obligatorios');

    const email = input.email.trim().toLowerCase();
    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+$/.test(email) ||
      email.split('@')[1] !== this.allowedEmailDomain
    )
      throw new InvalidUser(
        `Inicia sesión con tu correo @${this.allowedEmailDomain}`,
      );

    const user = await this.credentials.findByEmail(email);
    // Misma respuesta para correo inexistente y contraseña incorrecta.
    if (!user || !user.id) throw new InvalidCredentials();

    if (!(await this.passwordVerifier.verify(input.password, user.passwordHash)))
      throw new InvalidCredentials();

    return {
      token: this.sessions.issue({
        id: user.id,
        name: user.name,
        email: user.email,
      }),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt,
      },
    };
  }
}
