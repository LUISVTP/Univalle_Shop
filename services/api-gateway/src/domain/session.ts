export interface SessionUser {
  id: string;
  name: string;
  email: string;
}

export class InvalidSession extends Error {}

export abstract class SessionVerifier {
  abstract verify(token: string): SessionUser;
}
