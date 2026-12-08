/**
 * Backup do banco da v2 com mysqldump, compactado (.sql.gz) e com rotação.
 *
 *   npm run db:backup -w @camprl/api
 *
 * Variáveis (apps/api/.env):
 *   DATABASE_URL   banco a copiar (obrigatória)
 *   BACKUP_DIR     pasta de destino (padrão: apps/api/backups)
 *   BACKUP_KEEP    quantos arquivos manter (padrão: 14)
 *   MYSQLDUMP_PATH caminho do mysqldump (padrão: o do MySQL 8.0 no Windows, ou "mysqldump")
 *
 * Restaurar: descompacte e rode `mysql -u <usuario> -p <banco> < arquivo.sql`.
 */
import 'dotenv/config';
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';

const WINDOWS_DEFAULT = 'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysqldump.exe';

async function main() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('Defina DATABASE_URL no .env.');
  const url = new URL(raw);
  const database = decodeURIComponent(url.pathname.slice(1));
  const dir = path.resolve(process.env.BACKUP_DIR ?? 'backups');
  const keep = Math.max(1, Number(process.env.BACKUP_KEEP ?? 14));
  const dump =
    process.env.MYSQLDUMP_PATH ?? (existsSync(WINDOWS_DEFAULT) ? WINDOWS_DEFAULT : 'mysqldump');

  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);
  const file = path.join(dir, `${database}-${stamp}.sql.gz`);
  const partial = `${file}.partial`;

  const child = spawn(
    dump,
    [
      `--host=${url.hostname}`,
      `--port=${url.port || '3306'}`,
      `--user=${decodeURIComponent(url.username)}`,
      // Cópia consistente sem travar as tabelas (InnoDB).
      '--single-transaction',
      '--routines',
      '--triggers',
      '--default-character-set=utf8mb4',
      database,
    ],
    {
      // A senha vai por variável de ambiente, nunca na linha de comando (visível a outros processos).
      env: { ...process.env, MYSQL_PWD: decodeURIComponent(url.password) },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let stderr = '';
  child.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
  const exited = new Promise<number>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 1));
  });

  await pipeline(child.stdout, createGzip(), createWriteStream(partial));
  const code = await exited;
  if (code !== 0) {
    await rm(partial, { force: true });
    throw new Error(`mysqldump terminou com código ${code}: ${stderr.trim()}`);
  }
  await rename(partial, file);
  const { size } = await stat(file);
  console.log(`Backup criado: ${file} (${(size / 1024).toFixed(1)} KB)`);

  // Rotação: mantém só os mais recentes deste banco.
  const old = (await readdir(dir))
    .filter((f) => f.startsWith(`${database}-`) && f.endsWith('.sql.gz'))
    .sort()
    .reverse()
    .slice(keep);
  for (const f of old) await rm(path.join(dir, f), { force: true });
  if (old.length) console.log(`Removidos ${old.length} backup(s) antigo(s).`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
