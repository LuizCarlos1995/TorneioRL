import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const BACKEND_ROOT = path.join(__dirname, '..', '..');
export const DATA_DIR = path.join(BACKEND_ROOT, 'data');
export const FRONTEND_PUBLIC_DIR = path.join(BACKEND_ROOT, '..', 'frontend', 'public');
