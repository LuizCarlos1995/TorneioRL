import { Link, useSearchParams } from 'react-router-dom';
import {
  POST_CATEGORIES,
  POST_CATEGORY_HINTS,
  POST_CATEGORY_LABELS,
  type FeedTab,
  type PostCategory,
} from '@camprl/shared';
import { Composer } from '../components/feed/Composer';
import { PostList } from '../components/feed/PostList';
import { WhoToFollow } from '../components/feed/WhoToFollow';
import { CATEGORY_ICONS } from '../components/social';
import { feedApi } from '../lib/api';
import { useMe } from '../lib/auth';

const EMPTY: Record<FeedTab, string> = {
  community: 'Nada por aqui ainda. Que tal ser o primeiro a postar?',
  following: 'Os posts de quem você segue aparecem aqui. Siga a galera na aba Comunidade!',
};

export function FeedPage() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  // A aba e o assunto ficam na URL: dá para compartilhar /feed?assunto=LFG.
  const tab: FeedTab = me && params.get('aba') === 'seguindo' ? 'following' : 'community';
  const rawCategory = params.get('assunto');
  const category = (POST_CATEGORIES as readonly string[]).includes(rawCategory ?? '')
    ? (rawCategory as PostCategory)
    : null;

  function update(next: { tab?: FeedTab; category?: PostCategory | null }) {
    const t = next.tab ?? tab;
    const c = next.category === undefined ? category : next.category;
    const p = new URLSearchParams();
    if (t === 'following') p.set('aba', 'seguindo');
    if (c) p.set('assunto', c);
    setParams(p, { replace: true });
  }

  const tabClass = (active: boolean) =>
    `flex-1 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
      active
        ? 'border-brand-blue text-white'
        : 'border-transparent text-slate-400 hover:text-slate-200'
    }`;
  const chipClass = (active: boolean) =>
    `shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
      active ? 'bg-slate-100 text-slate-900' : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
    }`;

  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex min-w-0 flex-col gap-5">
        <div>
          <h1 className="text-2xl font-bold">Feed da comunidade</h1>
          <p className="mt-1 text-sm text-slate-400">
            Lances, dicas, setups, gente procurando time e as novidades dos campeonatos.
          </p>
        </div>
        {me ? (
          <Composer />
        ) : (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 text-sm text-slate-300">
            <Link
              to="/entrar?voltar=/feed"
              className="font-semibold text-brand-blue hover:underline"
            >
              Entre
            </Link>{' '}
            ou{' '}
            <Link to="/cadastro" className="font-semibold text-brand-blue hover:underline">
              crie sua conta
            </Link>{' '}
            para postar, curtir e comentar.
          </div>
        )}

        <div className="flex flex-col gap-3">
          {me && (
            <div role="tablist" className="flex border-b border-slate-800">
              <button
                role="tab"
                aria-selected={tab === 'community'}
                className={tabClass(tab === 'community')}
                onClick={() => update({ tab: 'community' })}
              >
                Comunidade
              </button>
              <button
                role="tab"
                aria-selected={tab === 'following'}
                className={tabClass(tab === 'following')}
                onClick={() => update({ tab: 'following' })}
              >
                Seguindo
              </button>
            </div>
          )}
          <div
            className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]"
            aria-label="Filtrar por assunto"
          >
            <button
              className={chipClass(!category)}
              aria-pressed={!category}
              onClick={() => update({ category: null })}
            >
              Tudo
            </button>
            {POST_CATEGORIES.map((c) => (
              <button
                key={c}
                className={chipClass(category === c)}
                aria-pressed={category === c}
                title={POST_CATEGORY_HINTS[c]}
                onClick={() => update({ category: category === c ? null : c })}
              >
                <span aria-hidden="true">{CATEGORY_ICONS[c]}</span> {POST_CATEGORY_LABELS[c]}
              </button>
            ))}
          </div>
        </div>

        <PostList
          key={`${tab}-${category ?? 'all'}`}
          queryKey={['feed', tab, category ?? 'all']}
          fetchPage={(cursor) => feedApi.feed({ cursor, tab, category })}
          empty={
            category ? `Nenhum post de "${POST_CATEGORY_LABELS[category]}" ainda.` : EMPTY[tab]
          }
        />
      </div>

      <aside className="hidden flex-col gap-4 lg:flex">
        <div className="sticky top-20 flex flex-col gap-4">
          {!me?.suspension && <WhoToFollow />}
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm">
            <h2 className="font-semibold">🤝 Procurando time?</h2>
            <p className="mt-1 text-slate-400">
              Poste em <span className="text-emerald-300">Procurando time</span> com seu rank, modo
              (1v1, 2v2, 3v3) e horário. A galera do seu nível te encontra.
            </p>
            <button
              onClick={() => update({ category: 'LFG', tab: 'community' })}
              className="mt-2 text-xs font-semibold text-brand-blue hover:underline"
            >
              Ver quem está procurando →
            </button>
          </section>
        </div>
      </aside>
    </div>
  );
}
