import type { Role } from '@camprl/shared';

const RANK: Record<Role, number> = { MEMBER: 0, MODERATOR: 1, ADMIN: 2 };

/** Só para decidir o que mostrar na tela; quem garante a permissão é a API. */
export function hasRoleAtLeast(role: Role, minimum: Role) {
  return RANK[role] >= RANK[minimum];
}
