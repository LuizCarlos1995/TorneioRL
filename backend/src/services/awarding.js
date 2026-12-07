// Mantém o ranking em sincronia com o resultado da sessão atual do torneio.
// A premiação aplicada fica guardada em tournament.awardedPoints; se o campeão
// (ou qualquer colocação/nome) mudar, a premiação antiga é desfeita e a nova aplicada.
import { buildTournamentAward } from './ranking.js';

function sameAwards(a, b) {
  if (!a && !b) return true;
  if (!a || !b || a.length !== b.length) return false;
  const byKey = new Map(a.map((x) => [x.key, x]));
  return b.every((x) => {
    const other = byKey.get(x.key);
    return other && other.name === x.name && Number(other.points) === Number(x.points);
  });
}

/**
 * Calcula as mudanças de ranking necessárias para refletir o resultado atual.
 * Não grava nada: devolve { revert, apply } para o repositório aplicar na mesma
 * transação em que o torneio é salvo. Atualiza o objeto tournament em memória.
 */
export function computeRankingChanges(tournament, bracket) {
  const desired = bracket?.championName
    ? buildTournamentAward(bracket, tournament.players, tournament.playersCount)
    : null;
  const current = Array.isArray(tournament.awardedPoints) ? tournament.awardedPoints : null;

  // Torneio premiado antes da migration 002 (sem registro do que foi aplicado):
  // não há como desfazer com segurança, então mantém o comportamento antigo.
  if (!current && tournament.lastAwardedTournamentId === tournament.tournamentId) {
    return null;
  }

  if (sameAwards(current, desired)) return null;

  tournament.awardedPoints = desired;
  tournament.lastAwardedTournamentId = desired ? tournament.tournamentId : -1;

  return { revert: current ?? [], apply: desired ?? [] };
}
