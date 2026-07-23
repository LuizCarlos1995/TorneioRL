import { Router } from 'express';
import * as tournamentRepository from '../repositories/tournamentRepository.js';
import * as rankingRepository from '../repositories/rankingRepository.js';
import * as tournamentService from '../services/tournament.js';
import { maybeAwardRanking } from '../services/awarding.js';

const router = Router();

async function buildResponse(tournament) {
  const bracket = tournamentService.getBracket(tournament);
  await maybeAwardRanking(tournament, bracket, rankingRepository);
  const saved = await tournamentRepository.saveTournament(tournament);
  return { state: saved, bracket };
}

function asyncHandler(fn) {
  return (req, res, next) => fn(req, res, next).catch(next);
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const tournament = await tournamentRepository.getTournament();
    res.json(await buildResponse(tournament));
  })
);

router.put(
  '/',
  asyncHandler(async (req, res) => {
    const tournament = await tournamentRepository.getTournament();
    tournamentService.setTournamentName(tournament, req.body?.tournamentName);
    res.json(await buildResponse(tournament));
  })
);

router.post(
  '/players-count',
  asyncHandler(async (req, res) => {
    const tournament = await tournamentRepository.getTournament();
    tournamentService.setPlayersCount(tournament, Number(req.body?.playersCount));
    res.json(await buildResponse(tournament));
  })
);

// Edição do nome de um jogador individual (não previsto no contrato inicial da Fase 2,
// mas necessário para preservar a funcionalidade de digitar nomes na grade de jogadores).
router.put(
  '/players/:index',
  asyncHandler(async (req, res) => {
    const tournament = await tournamentRepository.getTournament();
    tournamentService.setPlayerName(tournament, Number(req.params.index), req.body?.name);
    res.json(await buildResponse(tournament));
  })
);

router.post(
  '/shuffle',
  asyncHandler(async (req, res) => {
    const tournament = await tournamentRepository.getTournament();
    try {
      tournamentService.shufflePlayers(tournament);
    } catch (err) {
      return res.status(err.status ?? 400).json({ error: err.message });
    }
    res.json(await buildResponse(tournament));
  })
);

router.post(
  '/winner',
  asyncHandler(async (req, res) => {
    const tournament = await tournamentRepository.getTournament();
    const { roundIndex, matchIndex, winnerSlot } = req.body ?? {};
    tournamentService.setWinner(tournament, Number(roundIndex), Number(matchIndex), Number(winnerSlot));
    res.json(await buildResponse(tournament));
  })
);

router.post(
  '/score',
  asyncHandler(async (req, res) => {
    const tournament = await tournamentRepository.getTournament();
    const { roundIndex, matchIndex, slot, value } = req.body ?? {};
    tournamentService.setScore(tournament, Number(roundIndex), Number(matchIndex), Number(slot), value);
    res.json(await buildResponse(tournament));
  })
);

router.post(
  '/reset',
  asyncHandler(async (req, res) => {
    const tournament = tournamentService.createDefaultTournament();
    res.json(await buildResponse(tournament));
  })
);

export default router;
