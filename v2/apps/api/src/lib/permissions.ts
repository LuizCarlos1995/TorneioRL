import type { Role } from '@prisma/client';

/**
 * Ponto único de decisão de permissões. Cada ação lista os papéis globais que
 * podem executá-la; regras de autoria (dono do post/torneio) entram aqui nas
 * próximas fases, recebendo o recurso como parâmetro.
 */
const ROLE_RANK: Record<Role, number> = { MEMBER: 0, MODERATOR: 1, ADMIN: 2 };

const ACTIONS = {
  'admin.users.list': 'ADMIN',
  'admin.users.changeRole': 'ADMIN',
} satisfies Record<string, Role>;

export type Action = keyof typeof ACTIONS;

export function hasRole(userRole: Role, minimum: Role): boolean {
  return ROLE_RANK[userRole] >= ROLE_RANK[minimum];
}

export function can(user: { role: Role } | undefined, action: Action): boolean {
  return !!user && hasRole(user.role, ACTIONS[action]);
}
