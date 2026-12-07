import { Router } from 'express';
import * as rankingRepository from '../repositories/rankingRepository.js';
import { sortRankingEntries } from '../services/ranking.js';
import { withLock } from '../utils/mutex.js';

const router = Router();

function asyncHandler(fn) {
  return (req, res, next) => fn(req, res, next).catch(next);
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const rankingState = await rankingRepository.getRanking();
    res.json({ entries: sortRankingEntries(rankingState) });
  })
);

router.post(
  '/reset',
  asyncHandler(async (req, res) => {
    await withLock(() => rankingRepository.resetRanking());
    res.json({ entries: [] });
  })
);

export default router;
