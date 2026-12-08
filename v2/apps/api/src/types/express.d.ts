import type { Profile, User } from '@prisma/client';

export type AuthUser = User & { profile: Profile | null };

declare global {
  namespace Express {
    interface Request {
      /** Preenchido pelo middleware loadSession quando há uma sessão válida. */
      auth?: { sessionId: string; user: AuthUser };
    }
  }
}
