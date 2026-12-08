import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  PLATFORM_LABELS,
  POST_CATEGORY_LABELS,
  RL_RANK_LABELS,
  type FollowResponse,
  type PostCategory,
  type UserCard,
} from '@camprl/shared';
import { socialApi } from '../lib/api';
import { useMe } from '../lib/auth';
import { errorInfo } from '../lib/forms';
import { Avatar, Button } from './ui';

// URLs viram links; @gamertag vira link para o perfil (mesmo alfabeto da gamertag).
const TOKEN_RE = /(https?:\/\/[^\s<>"]+)|(?<![A-Za-z0-9_.@-])@([A-Za-z0-9_.-]{3,32})/g;

/** Texto puro com links e menções clicáveis (o React escapa todo o resto). */
export function RichText({ text, className = '' }: { text: string; className?: string }) {
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN_RE)) {
    const start = m.index ?? 0;
    let token = m[0];
    let mention = m[2];
    if (mention) {
      // "valeu @Mika." — o ponto final não faz parte da gamertag.
      const trimmed = mention.replace(/[.-]+$/, '');
      if (trimmed.length < 3) continue;
      token = `@${trimmed}`;
      mention = trimmed;
    }
    if (start > last) nodes.push(text.slice(last, start));
    nodes.push(
      mention ? (
        <Link
          key={start}
          to={`/u/${encodeURIComponent(mention)}`}
          className="font-medium text-brand-blue hover:underline"
        >
          {token}
        </Link>
      ) : (
        <a
          key={start}
          href={token}
          target="_blank"
          rel="noopener noreferrer nofollow ugc"
          className="break-all text-brand-blue hover:underline"
        >
          {token}
        </a>
      ),
    );
    last = start + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return <p className={`whitespace-pre-line break-words text-slate-200 ${className}`}>{nodes}</p>;
}

const CATEGORY_STYLES: Record<PostCategory, string> = {
  GENERAL: 'bg-slate-800 text-slate-300',
  PLAY: 'bg-brand-orange/15 text-brand-orange',
  LFG: 'bg-emerald-500/15 text-emerald-300',
  TIP: 'bg-brand-blue/15 text-blue-300',
  SETUP: 'bg-purple-500/15 text-purple-300',
};

export const CATEGORY_ICONS: Record<PostCategory, string> = {
  GENERAL: '💬',
  PLAY: '⚽',
  LFG: '🤝',
  TIP: '💡',
  SETUP: '🚗',
};

export function CategoryChip({ category }: { category: PostCategory }) {
  return (
    <Link
      to={`/feed?assunto=${category}`}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold hover:brightness-125 ${CATEGORY_STYLES[category]}`}
    >
      <span aria-hidden="true">{CATEGORY_ICONS[category]}</span>
      {POST_CATEGORY_LABELS[category]}
    </Link>
  );
}

/** Seguir/deixar de seguir. Visitantes vão para o login. */
export function FollowButton({
  gamertag,
  following,
  size = 'md',
  onChange,
}: {
  gamertag: string;
  following: boolean;
  size?: 'sm' | 'md';
  onChange?: (r: FollowResponse) => void;
}) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [state, setState] = useState(following);
  const [synced, setSynced] = useState(following);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Acompanha o valor vindo do servidor quando a lista é recarregada.
  if (following !== synced) {
    setSynced(following);
    setState(following);
  }

  async function toggle() {
    if (!me) {
      navigate(`/entrar?voltar=${encodeURIComponent(`/u/${gamertag}`)}`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const r = await socialApi.follow(gamertag, !state);
      setState(r.following);
      onChange?.(r);
      void qc.invalidateQueries({ queryKey: ['profile', gamertag.toLowerCase()] });
      void qc.invalidateQueries({ queryKey: ['profile', me.profile.gamertag.toLowerCase()] });
      void qc.invalidateQueries({ queryKey: ['feed', 'following'] });
      void qc.invalidateQueries({ queryKey: ['follows'] });
    } catch (err) {
      setError(errorInfo(err).message);
    } finally {
      setBusy(false);
    }
  }

  const pad = size === 'sm' ? 'px-3 py-1 text-xs' : '';
  return (
    <span className="inline-flex flex-col items-end">
      <Button
        variant={state ? 'secondary' : 'primary'}
        className={`group ${pad}`}
        loading={busy}
        onClick={toggle}
        aria-pressed={state}
      >
        {state ? (
          <>
            <span className="group-hover:hidden">Seguindo</span>
            <span className="hidden text-red-300 group-hover:inline">Deixar de seguir</span>
          </>
        ) : (
          'Seguir'
        )}
      </Button>
      {error && <span className="mt-1 text-xs text-red-400">{error}</span>}
    </span>
  );
}

/** Linha de usuário com rank e plataforma (listas de seguidores e sugestões). */
export function UserRow({
  user,
  note,
  compact,
}: {
  user: UserCard;
  note?: string | null;
  compact?: boolean;
}) {
  const { data: me } = useMe();
  const isMe = me?.profile.gamertag.toLowerCase() === user.gamertag.toLowerCase();
  const details = [
    user.rlRank && user.rlRank !== 'UNRANKED' ? RL_RANK_LABELS[user.rlRank] : null,
    user.platform ? PLATFORM_LABELS[user.platform] : null,
    compact ? null : user.region,
  ].filter(Boolean);
  return (
    <div className="flex items-center gap-3">
      <Link to={`/u/${user.gamertag}`} className="shrink-0">
        <Avatar url={user.avatarUrl} name={user.gamertag} size={compact ? 36 : 44} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link
          to={`/u/${user.gamertag}`}
          className="block truncate text-sm font-semibold hover:underline"
        >
          {user.displayName ?? user.gamertag}
        </Link>
        <p className="truncate text-xs text-slate-500">
          @{user.gamertag}
          {details.length > 0 && ` · ${details.join(' · ')}`}
        </p>
        {note && <p className="truncate text-xs text-brand-gold">{note}</p>}
      </div>
      {!isMe && <FollowButton gamertag={user.gamertag} following={user.isFollowing} size="sm" />}
    </div>
  );
}
