// Fila assíncrona simples: garante que as operações de leitura-alteração-gravação
// do torneio/ranking rodem uma de cada vez (o backend é um único processo Node).
let tail = Promise.resolve();

export function withLock(fn) {
  const run = tail.then(fn, fn);
  // A fila segue mesmo se a operação falhar.
  tail = run.catch(() => {});
  return run;
}
