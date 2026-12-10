import { z } from 'zod';
import { env } from '../../config/env';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { prisma } from '../../lib/prisma';
import { consumeInvite } from '../invites/invites.service';
import { mapUniqueErrors, userWithProfile } from './auth.service';

const PROVIDER = 'discord';
const API = 'https://discord.com/api/v10';

export const discordRedirectUri = () => `${env.APP_URL}/api/auth/discord/callback`;

export function buildAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID ?? '',
    response_type: 'code',
    redirect_uri: discordRedirectUri(),
    scope: 'identify email',
    state,
    prompt: 'none',
  });
  return `https://discord.com/oauth2/authorize?${params}`;
}

const discordUserSchema = z.object({
  id: z.string(),
  username: z.string(),
  global_name: z.string().nullable().optional(),
  avatar: z.string().nullable().optional(),
  email: z.string().email().nullable().optional(),
  verified: z.boolean().optional(),
});
type DiscordUser = z.infer<typeof discordUserSchema>;

export async function fetchDiscordUser(code: string): Promise<DiscordUser> {
  const tokenRes = await fetch(`${API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID ?? '',
      client_secret: env.DISCORD_CLIENT_SECRET ?? '',
      grant_type: 'authorization_code',
      code,
      redirect_uri: discordRedirectUri(),
    }),
  });
  if (!tokenRes.ok) throw new AppError(502, 'Falha ao falar com o Discord.', 'DISCORD_ERROR');
  const { access_token } = z.object({ access_token: z.string() }).parse(await tokenRes.json());

  const userRes = await fetch(`${API}/users/@me`, {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  if (!userRes.ok) throw new AppError(502, 'Falha ao falar com o Discord.', 'DISCORD_ERROR');
  return discordUserSchema.parse(await userRes.json());
}

/** Gamertag inicial a partir do nome do Discord (o usuário pode trocar ao concluir o cadastro). */
async function suggestGamertag(discordUser: DiscordUser): Promise<string> {
  const base =
    (discordUser.username || 'jogador')
      .replace(/[^A-Za-z0-9_.-]/g, '')
      .slice(0, 24)
      .padEnd(3, '_') || 'jogador';
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? base : `${base}${Math.floor(1000 + Math.random() * 9000)}`;
    if (!(await prisma.profile.findUnique({ where: { gamertag: candidate } }))) return candidate;
  }
  return `jogador${Date.now().toString(36)}`;
}

function avatarUrl(u: DiscordUser): string | null {
  return u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=256` : null;
}

/**
 * Encontra ou cria a conta para o usuário do Discord:
 * 1. Já vinculado → entra.
 * 2. E-mail igual a uma conta com e-mail verificado (e verificado no Discord) → vincula.
 * 3. E-mail de uma conta não verificada → recusa (evita tomada de conta).
 * 4. Senão → cria conta nova, com cadastro pendente (termos + gamertag em /bem-vindo).
 *    No modo convite, a conta nova gasta um uso do convite (inviteCode).
 */
export async function loginWithDiscord(discordUser: DiscordUser, inviteCode?: string) {
  const linked = await prisma.oAuthAccount.findUnique({
    where: {
      provider_providerAccountId: { provider: PROVIDER, providerAccountId: discordUser.id },
    },
    include: { user: { include: userWithProfile } },
  });
  if (linked) return linked.user;

  if (!discordUser.email || !discordUser.verified) {
    throw new AppError(
      400,
      'Sua conta do Discord precisa ter um e-mail verificado.',
      'DISCORD_NO_EMAIL',
    );
  }
  const email = discordUser.email.toLowerCase();

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (!existing.emailVerifiedAt) {
      throw new AppError(
        409,
        'Já existe uma conta com este e-mail. Entre com sua senha e confirme o e-mail primeiro.',
        'EMAIL_NOT_VERIFIED',
      );
    }
    await prisma.oAuthAccount.create({
      data: {
        id: newId(),
        provider: PROVIDER,
        providerAccountId: discordUser.id,
        userId: existing.id,
      },
    });
    return prisma.user.findUniqueOrThrow({ where: { id: existing.id }, include: userWithProfile });
  }

  const gamertag = await suggestGamertag(discordUser);
  return prisma
    .$transaction(async (tx) => {
      const inviteId = await consumeInvite(tx, inviteCode);
      return tx.user.create({
        data: {
          inviteId,
          id: newId(),
          email,
          emailVerifiedAt: new Date(),
          profile: {
            create: {
              gamertag,
              displayName: discordUser.global_name?.slice(0, 50) ?? null,
              avatarUrl: avatarUrl(discordUser),
            },
          },
          oauthAccounts: {
            create: { id: newId(), provider: PROVIDER, providerAccountId: discordUser.id },
          },
        },
        include: userWithProfile,
      });
    })
    .catch(mapUniqueErrors);
}
