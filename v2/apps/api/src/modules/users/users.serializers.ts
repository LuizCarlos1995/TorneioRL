import type { MeResponse, PublicProfile } from '@camprl/shared';
import type { AuthUser } from '../../types/express';

/** Dados públicos de um perfil (nunca inclui e-mail ou dados internos). */
export function toPublicProfile(user: AuthUser): PublicProfile {
  const p = user.profile;
  return {
    gamertag: p?.gamertag ?? '',
    displayName: p?.displayName ?? null,
    platform: p?.platform ?? null,
    rlRank: p?.rlRank ?? null,
    region: p?.region ?? null,
    bio: p?.bio ?? null,
    avatarUrl: p?.avatarUrl ?? null,
    role: user.role,
    memberSince: user.createdAt.toISOString(),
  };
}

/** Dados da própria conta (só para o dono). */
export function toMe(user: AuthUser, providers: string[]): MeResponse {
  return {
    id: user.id,
    email: user.email,
    emailVerified: !!user.emailVerifiedAt,
    role: user.role,
    onboarded: !!user.termsAcceptedAt,
    hasPassword: !!user.passwordHash,
    providers,
    profile: toPublicProfile(user),
    suspension:
      user.suspendedUntil && user.suspendedUntil.getTime() > Date.now()
        ? { until: user.suspendedUntil.toISOString(), reason: user.suspensionReason }
        : null,
  };
}
