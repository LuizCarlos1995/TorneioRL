import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-3xl font-bold">Página não encontrada</h1>
      <p className="text-slate-400">Essa bola foi pra fora do campo.</p>
      <Link to="/" className="rounded-lg bg-brand-blue px-4 py-2 font-medium hover:bg-blue-500">
        Voltar ao início
      </Link>
    </main>
  );
}
