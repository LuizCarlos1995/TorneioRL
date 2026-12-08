import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env';

/**
 * Armazenamento de arquivos enviados. Hoje grava em disco (UPLOAD_DIR) e a API
 * serve em /api/media. Quando houver conta na nuvem, basta outra implementação
 * desta interface (ex.: Cloudflare R2) sem mudar quem usa.
 */
export interface FileStorage {
  put(key: string, data: Buffer): Promise<void>;
  remove(key: string): Promise<void>;
  publicUrl(key: string): string;
}

/** Só nomes gerados pelo servidor: impede "../" e afins. */
const SAFE_KEY = /^[A-Za-z0-9]{26}\.webp$/;

function assertKey(key: string) {
  if (!SAFE_KEY.test(key)) throw new Error(`Chave de arquivo inválida: ${key}`);
}

export const UPLOAD_ROOT = path.resolve(env.UPLOAD_DIR);

class LocalStorage implements FileStorage {
  async put(key: string, data: Buffer) {
    assertKey(key);
    await mkdir(UPLOAD_ROOT, { recursive: true });
    await writeFile(path.join(UPLOAD_ROOT, key), data);
  }

  async remove(key: string) {
    assertKey(key);
    await rm(path.join(UPLOAD_ROOT, key), { force: true });
  }

  publicUrl(key: string) {
    return `/api/media/${key}`;
  }
}

export const storage: FileStorage = new LocalStorage();
