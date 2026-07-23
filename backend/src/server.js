import 'dotenv/config';
import express from 'express';
import { FRONTEND_PUBLIC_DIR } from './config/paths.js';
import { runMigrations } from './db/migrate.js';
import tournamentsRouter from './routes/tournaments.js';
import rankingRouter from './routes/ranking.js';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(FRONTEND_PUBLIC_DIR));

app.use('/api/tournament', tournamentsRouter);
app.use('/api/ranking', rankingRouter);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Erro interno do servidor.' });
});

async function start() {
  await runMigrations();
  app.listen(PORT, () => {
    console.log(`Camp Rocket League rodando em http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Falha ao iniciar o servidor:', err);
  process.exit(1);
});
