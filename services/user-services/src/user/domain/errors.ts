export class UserNotFound extends Error {}
export class InvalidUser extends Error {}
export class EmailAlreadyExists extends Error {}
export class InvalidCredentials extends Error {
  constructor(message = 'Correo o contraseña incorrectos') {
    super(message);
  }
}
export class InvalidSession extends Error {
  constructor(message = 'Sesión inválida o expirada') {
    super(message);
  }
}
