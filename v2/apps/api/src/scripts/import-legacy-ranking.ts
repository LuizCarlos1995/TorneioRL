/**
 * Importa o ranking do app atual (tabela ranking_players do banco
 * camp_rocket_league) para a v2 como "Temporada 0".
 *
 *   npm run legacy:import -w @camprl/api            # importa
 *   npm run legacy:import -w @camprl/api -- --dry-run  # só mostra o que faria
 *
 * Precisa de LEGACY_DATABASE_URL no apps/api/.env, ex.:
 *   LEGACY_DATABASE_URL="mysql://usuario:senha@localhost:3306/camp_rocket_league"
 *
 * É idempotente: rodar de novo substitui a importação anterior (não duplica pontos).
 * O banco do app atual é apenas lido.
 */
import mysql from 'mysql2/promise';
import { Prisma } from '@prisma/client';
import { newId } from '../lib/ids';
import { prisma } from '../lib/prisma';

const SEASON_NAME = 'Temporada 0';
const dryRun = process.argv.includes('--dry-run');
const url = process.env.LEGACY_DATABASE_URL;

if (!url) {
  console.error('Defina LEGACY_DATABASE_URL no apps/api/.env (banco do app atual).');
  process.exit(1);
}

interface LegacyRow {
  name_key: string;
  display_name: string;
  points: string | number;
  tournaments_count: number;
}

const conn = await mysql.createConnection(url);
const [rows] = await conn.query(
  'SELECT name_key, display_name, points, tournaments_count FROM ranking_players',
);
await conn.end();
const legacy = rows as LegacyRow[];

const total = (list: { points: number }[]) =>
  Math.round(list.reduce((s, r) => s + r.points, 0) * 10) / 10;
const source = legacy.map((r) => ({
  key: r.name_key,
  name: r.display_name,
  points: Number(r.points),
  tournaments: Number(r.tournaments_count),
}));

console.log(`App atual: ${source.length} jogadores, ${total(source)} pontos no total.`);
if (dryRun) {
  console.table(source.slice(0, 20));
  console.log('Simulação (--dry-run): nada foi gravado.');
  process.exit(0);
}

const season =
  (await prisma.season.findUnique({ where: { name: SEASON_NAME } })) ??
  (await prisma.season.create({
    data: { id: newId(), name: SEASON_NAME, isActive: false, endsAt: new Date() },
  }));

await prisma.$transaction([
  prisma.rankingAward.deleteMany({
    where: { seasonId: season.id, tournamentId: null, legacyKey: { not: null } },
  }),
  prisma.rankingAward.createMany({
    data: source.map((r) => ({
      id: newId(),
      seasonId: season.id,
      legacyKey: r.key,
      displayName: r.name,
      points: new Prisma.Decimal(r.points),
      tournaments: r.tournaments,
    })),
  }),
]);

// Conferência: o que ficou gravado precisa bater com a origem.
const saved = await prisma.rankingAward.findMany({
  where: { seasonId: season.id, legacyKey: { not: null } },
});
const savedRows = saved.map((a) => ({ points: Number(a.points) }));
const ok = saved.length === source.length && total(savedRows) === total(source);
console.log(
  `${SEASON_NAME}: ${saved.length} jogadores, ${total(savedRows)} pontos. ${ok ? 'Confere ✔' : 'NÃO CONFERE ✘'}`,
);
await prisma.$disconnect();
process.exit(ok ? 0 : 1);
