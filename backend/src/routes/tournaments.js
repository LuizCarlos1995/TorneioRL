import { Router } from 'express';
import pool from '../db/pool.js';
import * as tournamentRepository from '../repositories/tournamentRepository.js';
import * as rankingRepository from '../repositories/rankingRepository.js';
import * as tournamentService from '../services/tournament.js';
import { computeRankingChanges } from '../services/awarding.js';
import { withLock } from '../utils/mutex.js';

const router = Router();

function toClientState(tournament) {
  // awardedPoints é controle interno da premiação; o frontend não precisa dele.
  const { awardedPoints, ...state } = tournament;
  return state;
}

/**
 * Executa uma operação no torneio atual de forma serializada (uma por vez) e
 * atômica: lê o torneio, aplica `mutate`, sincroniza o ranking e salva tudo
 * na mesma transação. Se qualquer passo falhar, nada é gravado.
 */
function runTournamentOperation(mutate) {
  return withLock(async () => {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const current = await tournamentRepository.getTournament(conn);
      const tournament = (await mutate(current)) ?? current;

      const bracket = tournamentService.getBracket(tournament);
      const rankingChanges = computeRankingChanges(tournament, bracket);
      if (rankingChanges) {
        await rankingRepository.applyRankingChanges(conn, rankingChanges);
      }

      const saved = await tournamentRepository.saveTournament(tournament, conn);
      await conn.commit();

      return { state: toClientState(saved), bracket, rankingChanged: !!rankingChanges };
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  });
}

function asyncHandler(fn) {
  return (req, res, next) => fn(req, res, next).catch(next);
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await runTournamentOperation(() => {}));
  })
);

router.put(
  '/',
  asyncHandler(async (req, res) => {
    res.json(
      await runTournamentOperation((t) => tournamentService.setTournamentName(t, req.body?.tournamentName))
    );
  })
);

router.post(
  '/players-count',
  asyncHandler(async (req, res) => {
    res.json(
      await runTournamentOperation((t) => tournamentService.setPlayersCount(t, Number(req.body?.playersCount)))
    );
  })
);

// Edição do nome de um jogador individual (não previsto no contrato inicial da Fase 2,
// mas necessário para preservar a funcionalidade de digitar nomes na grade de jogadores).
router.put(
  '/players/:index',
  asyncHandler(async (req, res) => {
    res.json(
      await runTournamentOperation((t) =>
        tournamentService.setPlayerName(t, Number(req.params.index), req.body?.name)
      )
    );
  })
);

router.post(
  '/shuffle',
  asyncHandler(async (req, res) => {
    // shufflePlayers lança erro com status 400 se faltar nome; o handler global responde.
    res.json(await runTournamentOperation((t) => tournamentService.shufflePlayers(t)));
  })
);

router.post(
  '/winner',
  asyncHandler(async (req, res) => {
    const { roundIndex, matchIndex, winnerSlot } = req.body ?? {};
    res.json(
      await runTournamentOperation((t) =>
        tournamentService.setWinner(t, Number(roundIndex), Number(matchIndex), Number(winnerSlot))
      )
    );
  })
);

router.post(
  '/score',
  asyncHandler(async (req, res) => {
    const { roundIndex, matchIndex, slot, value } = req.body ?? {};
    res.json(
      await runTournamentOperation((t) =>
        tournamentService.setScore(t, Number(roundIndex), Number(matchIndex), Number(slot), value)
      )
    );
  })
);

router.post(
  '/reset',
  asyncHandler(async (req, res) => {
    // Reaproveita a mesma linha do banco (antes cada "Zerar" criava uma nova)
    // e avança a sessão, tornando definitiva a premiação da sessão anterior.
    res.json(
      await runTournamentOperation((current) => {
        const fresh = tournamentService.createDefaultTournament();
        fresh.id = current.id;
        fresh.tournamentId = current.tournamentId + 1;
        return fresh;
      })
    );
  })
);

export default router;
