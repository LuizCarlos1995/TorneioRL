import type { Role } from '@prisma/client';

/**
 * Ponto único de decisão de permissões. Cada ação lista o papel global mínimo
 * que pode executá-la; regras de autoria (dono do recurso) ficam em funções
 * próprias abaixo, que recebem o recurso como parâmetro.
 */
const ROLE_RANK: Record<Role, number> = { MEMBER: 0, MODERATOR: 1, ADMIN: 2 };

const ACTIONS = {
  'admin.users.list': 'ADMIN',
  'admin.users.changeRole': 'ADMIN',
  'posts.moderate': 'MODERATOR',
  /** Fila de denúncias e suspensão temporária de membros. */
  'moderation.queue': 'MODERATOR',
  'users.suspend': 'MODERATOR',
  /** Banimento definitivo e leitura da auditoria. */
  'users.ban': 'ADMIN',
  'audit.view': 'ADMIN',
  'seasons.manage': 'ADMIN',
  /** Criar e revogar convites de cadastro. */
  'invites.manage': 'ADMIN',
  'tournaments.create': 'MODERATOR',
  /** Gerenciar campeonatos de outros organizadores. */
  'tournaments.manageAny': 'ADMIN',
} satisfies Record<string, Role>;

export type Action = keyof typeof ACTIONS;

interface Actor {
  id: string;
  role: Role;
}

export function hasRole(userRole: Role, minimum: Role): boolean {
  return ROLE_RANK[userRole] >= ROLE_RANK[minimum];
}

export function can(user: { role: Role } | undefined, action: Action): boolean {
  return !!user && hasRole(user.role, ACTIONS[action]);
}

/** Organizador do campeonato ou administrador. */
export function canManageTournament(
  user: Actor | undefined,
  tournament: { organizerId: string | null },
): boolean {
  if (!user) return false;
  return tournament.organizerId === user.id || can(user, 'tournaments.manageAny');
}
