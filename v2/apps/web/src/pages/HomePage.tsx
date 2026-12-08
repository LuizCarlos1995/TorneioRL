import { useQuery } from '@tanstack/react-query';
import { getHealth } from '../lib/api';

const FEATURES = [
  {
    icon: '🏆',
    title: 'Campeonatos',
    text: '1v1, 2v2 e 3v3 com chaves automáticas e ranking por temporada.',
  },
  {
    icon: '🎬',
    title: 'Clipes',
    text: 'Compartilhe seus melhores lances do YouTube, Twitch e Medal.',
  },
  { icon: '💬', title: 'Comunidade', text: 'Feed, curtidas, comentários e quem segue quem.' },
];

function ApiStatus() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ['health'],
    queryFn: getHealth,
    refetchInterval: 15_000,
  });

  let label = 'Verificando servidor...';
  let dot = 'bg-slate-500';
  if (isError) {
    label = error.message;
    dot = 'bg-red-500';
  } else if (data) {
    const dbUp = data.checks.database === 'up';
    label = dbUp
      ? `Servidor online · v${data.version}`
      : 'Servidor online · banco de dados indisponível';
    dot = dbUp ? 'bg-emerald-500' : 'bg-amber-500';
  }

  return (
    <p
      className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-xs text-slate-400"
      role="status"
    >
      <span
        className={`h-2 w-2 rounded-full ${dot} ${isPending ? 'animate-pulse' : ''}`}
        aria-hidden="true"
      />
      {label}
    </p>
  );
}

export function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center gap-10 px-4 py-16 text-center">
      <div className="flex flex-col items-center gap-4">
        <span className="text-5xl" aria-hidden="true">
          🏆
        </span>
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
          Camp <span className="text-brand-blue">Rocket</span>{' '}
          <span className="text-brand-orange">League</span>
        </h1>
        <p className="max-w-xl text-lg text-slate-400">
          A casa da comunidade de Rocket League. Estamos construindo algo novo — em breve.
        </p>
        <ApiStatus />
      </div>

      <ul className="grid w-full gap-4 sm:grid-cols-3">
        {FEATURES.map((f) => (
          <li
            key={f.title}
            className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 text-left"
          >
            <span className="text-2xl" aria-hidden="true">
              {f.icon}
            </span>
            <h2 className="mt-2 font-semibold">{f.title}</h2>
            <p className="mt-1 text-sm text-slate-400">{f.text}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
