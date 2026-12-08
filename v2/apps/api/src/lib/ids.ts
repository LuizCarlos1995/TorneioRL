import { monotonicFactory } from 'ulid';

const ulid = monotonicFactory();

/** ULID: 26 caracteres, ordenável por tempo de criação e não sequencial (não revela volume). */
export function newId(): string {
  return ulid();
}
