import { LoginUserUseCase } from './login-user.use-case.js';
import { InvalidCredentials, InvalidUser } from '../../domain/errors.js';
import type { User } from '../../domain/entities/user.entity.js';

describe('LoginUserUseCase', () => {
  const user = {
    id: 'a'.repeat(24),
    name: 'Ana',
    email: 'ana@correounivalle.edu.co',
    passwordHash: 'scrypt$salt$hash',
  } as User;
  const findByEmail = vi.fn(async (): Promise<User | null> => user);
  const verify = vi.fn(async () => true);
  const issue = vi.fn(() => 'signed-token');
  const useCase = new LoginUserUseCase(
    { findByEmail },
    { verify },
    { issue } as never,
    'correounivalle.edu.co',
  );
  beforeEach(() => vi.clearAllMocks());
  it('emite un token solo con credenciales institucionales válidas', async () => {
    const result = await useCase.execute({
      email: ' Ana@CorreoUnivalle.edu.co ',
      password: 'ClaveLarga123!',
    });
    expect(findByEmail).toHaveBeenCalledWith('ana@correounivalle.edu.co');
    expect(verify).toHaveBeenCalledWith(
      'ClaveLarga123!',
      user.passwordHash,
    );
    expect(issue).toHaveBeenCalledWith({
      id: user.id,
      name: user.name,
      email: user.email,
    });
    expect(result).toEqual({
      token: 'signed-token',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        createdAt: undefined,
      },
    });
  });
  it('rechaza correos fuera del dominio institucional', async () => {
    await expect(
      useCase.execute({ email: 'ana@gmail.com', password: 'ClaveLarga123!' }),
    ).rejects.toBeInstanceOf(InvalidUser);
    expect(findByEmail).not.toHaveBeenCalled();
  });
  it('no revela si el correo existe cuando la contraseña es incorrecta', async () => {
    verify.mockResolvedValueOnce(false);
    await expect(
      useCase.execute({
        email: 'ana@correounivalle.edu.co',
        password: 'incorrecta123',
      }),
    ).rejects.toBeInstanceOf(InvalidCredentials);
    expect(issue).not.toHaveBeenCalled();
  });
  it('rechaza un correo no registrado sin emitir token', async () => {
    findByEmail.mockResolvedValueOnce(null);
    await expect(
      useCase.execute({
        email: 'nadie@correounivalle.edu.co',
        password: 'ClaveLarga123!',
      }),
    ).rejects.toBeInstanceOf(InvalidCredentials);
    expect(issue).not.toHaveBeenCalled();
  });
});
