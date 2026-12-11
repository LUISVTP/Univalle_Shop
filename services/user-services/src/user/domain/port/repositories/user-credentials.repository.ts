import { User } from '../../entities/user.entity.js';

export abstract class UserCredentialsRepository {
  abstract findByEmail(email: string): Promise<User | null>;
}
