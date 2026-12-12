/**
 * Cria um convite de cadastro pelo terminal. Serve principalmente para o
 * PRIMEIRO acesso (sua própria conta), quando ainda não há admin para usar a
 * tela /admin/convites.
 *
 *   npm run invite:create -- [usos] [dias|0]  (padrão: 1 uso, vale 1 dia; 0 = não vence)
 */
import { createInviteSchema } from '@camprl/shared';
import { prisma } from '../lib/prisma';
import { createInvite } from '../modules/invites/invites.service';

const [usesArg, daysArg] = process.argv.slice(2);
const parsed = createInviteSchema.safeParse({
  maxUses: usesArg ?? 1,
  expiresInDays: daysArg === '0' ? null : (daysArg ?? 1),
  note: 'criado pelo terminal',
});
if (!parsed.success) {
  console.error('Uso: npm run invite:create -- [usos 1-50] [dias 1-90 | 0 = não vence]');
  process.exit(1);
}

const invite = await createInvite(null, parsed.data);
console.log(`Convite ${invite.code} (${invite.maxUses} uso(s)). Link:\n${invite.url}`);
await prisma.$disconnect();
