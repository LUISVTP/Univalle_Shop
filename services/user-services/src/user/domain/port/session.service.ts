export interface SessionUser {
  id: string;
  name: string;
  email: string;
}

export abstract class SessionService {
  abstract issue(user: SessionUser): string;
  abstract verify(token: string): SessionUser;
}
