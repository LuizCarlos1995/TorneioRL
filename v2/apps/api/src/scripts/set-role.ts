/**
 * Define o papel de um usuário pelo e-mail. Usado para criar o primeiro administrador
 * (depois disso, admins promovem outros pela tela /admin/usuarios).
 *
 *   npm run user:role -- voce@email.com ADMIN
 */
import { ROLES, type Role } from '@camprl/shared';
import { audit } from '../lib/audit';
import { prisma } from '../lib/prisma';

const [email, role] = process.argv.slice(2);

if (!email || !role || !ROLES.includes(role as Role)) {
  console.error(`Uso: npm run user:role -- <email> <${ROLES.join('|')}>`);
  process.exit(1);
}

const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
if (!user) {
  console.error(`Nenhum usuário com o e-mail ${email}.`);
  process.exit(1);
}

await prisma.user.update({ where: { id: user.id }, data: { role: role as Role } });
await audit({
  actorId: null,
  action: 'user.role_changed',
  targetType: 'user',
  targetId: user.id,
  metadata: { from: user.role, to: role, via: 'cli' },
});
console.log(`✔ ${email}: ${user.role} → ${role}`);
await prisma.$disconnect();
