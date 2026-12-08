import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PLATFORM_LABELS, RL_RANK_LABELS, ROLE_LABELS } from '@camprl/shared';
import { PostList } from '../../components/feed/PostList';
import { ProfileMenu } from '../../components/moderation';
import { FollowButton } from '../../components/social';
import { Avatar, Button, Spinner } from '../../components/ui';
import { api, ApiError, feedApi } from '../../lib/api';

const dateFmt = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });

export function ProfilePage() {
  const { gamertag = '' } = useParams();
  const {
    data: profile,
    isPending,
    error,
  } = useQuery({
    queryKey: ['profile', gamertag.toLowerCase()],
    queryFn: () => api.profile(gamertag),
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 1,
  });

  if (isPending) return <Spinner />;
  if (error || !profile) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Jogador não encontrado</h1>
        <p className="mt-2 text-slate-400">Confira a gamertag e tente de novo.</p>
      </div>
    );
  }

  const isMe = profile.viewer.isSelf;
  const stat = (n: number, one: string, many: string) => (
    <>
      <strong className="text-white tabular-nums">{n}</strong> {n === 1 ? one : many}
    </>
  );
  const badges = [
    profile.platform && PLATFORM_LABELS[profile.platform],
    profile.rlRank && RL_RANK_LABELS[profile.rlRank],
    profile.region,
  ].filter(Boolean) as string[];

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60">
        <div className="h-24 bg-gradient-to-r from-brand-blue/60 via-slate-900 to-brand-orange/60" />
        <div className="-mt-10 flex flex-col gap-4 px-6 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-end gap-4">
            <div className="rounded-full ring-4 ring-slate-950">
              <Avatar url={profile.avatarUrl} name={profile.gamertag} size={80} />
            </div>
            <div className="pb-1">
              <h1 className="text-2xl font-bold">{profile.displayName ?? profile.gamertag}</h1>
              <p className="text-sm text-slate-400">
                @{profile.gamertag}
                {profile.viewer.followsYou && (
                  <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-xs text-slate-300">
                    Segue você
                  </span>
                )}
                {profile.role !== 'MEMBER' && (
                  <span className="ml-2 rounded bg-brand-orange/20 px-1.5 py-0.5 text-xs font-semibold text-brand-orange">
                    {ROLE_LABELS[profile.role]}
                  </span>
                )}
              </p>
            </div>
          </div>
          {isMe ? (
            <Link to="/configuracoes">
              <Button variant="secondary">Editar perfil</Button>
            </Link>
          ) : (
            <div className="flex items-center gap-2">
              {!profile.viewer.blocked && !profile.viewer.blockedBy && (
                <FollowButton gamertag={profile.gamertag} following={profile.viewer.isFollowing} />
              )}
              <ProfileMenu profile={profile} />
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-slate-800 px-6 py-3 text-sm text-slate-400">
          <span>{stat(profile.stats.posts, 'post', 'posts')}</span>
          <Link to={`/u/${profile.gamertag}/seguidores`} className="hover:text-slate-200">
            {stat(profile.stats.followers, 'seguidor', 'seguidores')}
          </Link>
          <Link to={`/u/${profile.gamertag}/seguindo`} className="hover:text-slate-200">
            {stat(profile.stats.following, 'seguindo', 'seguindo')}
          </Link>
        </div>

        <div className="border-t border-slate-800 px-6 py-5">
          {profile.bio ? (
            <p className="whitespace-pre-line text-slate-200">{profile.bio}</p>
          ) : (
            <p className="text-sm italic text-slate-500">Sem bio ainda.</p>
          )}
          {badges.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-2">
              {badges.map((b) => (
                <li key={b} className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">
                  {b}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-slate-500">
            Na comunidade desde {dateFmt.format(new Date(profile.memberSince))}
          </p>
        </div>
      </div>

      <h2 className="mb-4 mt-10 text-lg font-semibold">Posts</h2>
      {profile.viewer.blocked ? (
        <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
          Você bloqueou @{profile.gamertag}. Os posts e comentários dessa pessoa não aparecem para
          você, e ela não pode interagir com você.
        </p>
      ) : profile.viewer.blockedBy ? (
        <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
          Não é possível ver os posts deste perfil.
        </p>
      ) : (
        <PostList
          queryKey={['user-posts', profile.gamertag.toLowerCase()]}
          fetchPage={(cursor) => feedApi.userPosts(profile.gamertag, cursor)}
          empty={isMe ? 'Você ainda não postou nada.' : 'Nenhum post ainda.'}
        />
      )}
    </div>
  );
}
