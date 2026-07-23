// Orquestra a premiação de ranking quando um torneio define um campeão
// (portado de maybeAwardRanking em frontend/public/scripts/app.js).
import { buildTournamentAward, applyTournamentAward } from './ranking.js';

export async function maybeAwardRanking(tournament, bracket, rankingRepository) {
  if (!bracket?.championName) return false;
  if (tournament.lastAwardedTournamentId === tournament.tournamentId) return false;

  const awards = buildTournamentAward(bracket, tournament.players, tournament.playersCount);
  if (!awards) return false;

  const rankingState = await rankingRepository.getRanking();
  applyTournamentAward(rankingState, awards);
  await rankingRepository.saveRanking(rankingState);

  tournament.lastAwardedTournamentId = tournament.tournamentId;
  return true;
}
