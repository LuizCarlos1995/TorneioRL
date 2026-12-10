import {
  healthResponseSchema,
  type AdminUserRow,
  type AuditPage,
  type CreateInviteInput,
  type InviteDto,
  type BlockedUser,
  type CreateReportInput,
  type ModerationQueue,
  type ReportTarget,
  type ResolveReportsInput,
  type SanctionInput,
  type AuthProvidersResponse,
  type ChangePasswordInput,
  type CommentDto,
  type CommentsPage,
  type CreateCommentInput,
  type CreatePostInput,
  type CreateSeasonInput,
  type CreateTournamentInput,
  type DeleteAccountInput,
  type FeedPage,
  type FeedTab,
  type FollowResponse,
  type LikeResponse,
  type NotificationsPage,
  type PostCategory,
  type ProfilePageDto,
  type Suggestion,
  type UnreadCount,
  type UpdatePostInput,
  type UserListPage,
  type HealthResponse,
  type ImageDto,
  type PostDto,
  type LoginInput,
  type MatchScoreInput,
  type MeResponse,
  type OnboardingInput,
  type RankingResponse,
  type RegisterInput,
  type RegisterTeamInput,
  type ResetPasswordInput,
  type Role,
  type SeasonDto,
  type TournamentDetail,
  type TournamentSummary,
  type UpdateProfileInput,
} from '@camprl/shared';

export type FieldErrors = Record<string, string[] | undefined>;

/** Erro vindo da API, com a mensagem pronta para mostrar ao usuário. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code = 'ERROR',
    public readonly fields: FieldErrors = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string; fields?: FieldErrors };
}

async function request<T>(path: string, init?: RequestInit & { allow503?: boolean }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      // FormData (upload) define o próprio Content-Type com o boundary.
      headers:
        init?.body instanceof FormData
          ? { ...init.headers }
          : { 'Content-Type': 'application/json', ...init?.headers },
      credentials: 'include',
    });
  } catch {
    throw new ApiError(0, 'Sem conexão com o servidor.', 'NETWORK');
  }

  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => null);

  if (!res.ok && !(init?.allow503 && res.status === 503)) {
    const err = (body as ErrorBody | null)?.error;
    throw new ApiError(
      res.status,
      err?.message ?? `Erro na requisição (${res.status}).`,
      err?.code,
      err?.fields,
    );
  }
  return body as T;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const api = {
  health: async (): Promise<HealthResponse> =>
    healthResponseSchema.parse(await request('/health', { allow503: true })),

  // Autenticação
  providers: () => request<AuthProvidersResponse>('/auth/providers'),
  me: () => request<MeResponse>('/auth/me'),
  register: (input: RegisterInput) => request<MeResponse>('/auth/register', json('POST', input)),
  login: (input: LoginInput) => request<MeResponse>('/auth/login', json('POST', input)),
  logout: () => request<void>('/auth/logout', json('POST')),
  onboarding: (input: OnboardingInput) =>
    request<MeResponse>('/auth/onboarding', json('POST', input)),
  verifyEmail: (token: string) =>
    request<{ message: string }>('/auth/verify-email', json('POST', { token })),
  resendVerification: () => request<{ message: string }>('/auth/resend-verification', json('POST')),
  forgotPassword: (email: string) =>
    request<{ message: string }>('/auth/forgot-password', json('POST', { email })),
  resetPassword: (input: ResetPasswordInput) =>
    request<{ message: string }>('/auth/reset-password', json('POST', input)),

  // Perfis e conta
  profile: (gamertag: string) => request<ProfilePageDto>(`/users/${encodeURIComponent(gamertag)}`),
  updateProfile: (input: UpdateProfileInput) =>
    request<MeResponse>('/me/profile', json('PATCH', input)),
  changePassword: (input: ChangePasswordInput) =>
    request<{ message: string }>('/me/password', json('POST', input)),
  deleteAccount: (input: DeleteAccountInput) => request<void>('/me', json('DELETE', input)),

  // Administração
  adminUsers: (q: string) =>
    request<{ users: AdminUserRow[] }>(`/admin/users?q=${encodeURIComponent(q)}`),
  changeRole: (userId: string, role: Role) =>
    request<{ id: string; role: Role }>(`/admin/users/${userId}/role`, json('PATCH', { role })),

  // Campeonatos
  tournaments: (filter: TournamentFilter = 'ativos') =>
    request<{ tournaments: TournamentSummary[] }>(`/tournaments?status=${filter}`),
  tournament: (id: string) => request<TournamentDetail>(`/tournaments/${id}`),
  createTournament: (input: CreateTournamentInput) =>
    request<TournamentDetail>('/tournaments', json('POST', input)),
  registerTeam: (id: string, input: RegisterTeamInput) =>
    request<TournamentDetail>(`/tournaments/${id}/teams`, json('POST', input)),
  reportScore: (id: string, matchId: string, input: MatchScoreInput) =>
    request<TournamentDetail>(`/tournaments/${id}/matches/${matchId}/report`, json('POST', input)),
  setResult: (id: string, matchId: string, input: MatchScoreInput) =>
    request<TournamentDetail>(`/tournaments/${id}/matches/${matchId}/result`, json('POST', input)),
  /** Ações sem corpo: iniciar, cancelar, check-in, confirmar/contestar placar, sair, remover time. */
  tournamentAction: (id: string, path: string, method: 'POST' | 'DELETE' = 'POST') =>
    request<TournamentDetail>(`/tournaments/${id}${path}`, json(method)),

  // Temporadas e ranking
  seasons: () => request<{ seasons: SeasonDto[] }>('/seasons'),
  createSeason: (input: CreateSeasonInput) => request<SeasonDto>('/seasons', json('POST', input)),
  activateSeason: (id: string) => request<SeasonDto>(`/seasons/${id}/activate`, json('POST')),
  ranking: (seasonId?: string) =>
    request<RankingResponse>(seasonId ? `/ranking?season=${seasonId}` : '/ranking'),
};

const cursorQuery = (cursor?: string | null) => (cursor ? `?cursor=${cursor}` : '');

/** Monta a query string sem os valores vazios. */
function query(params: Record<string, string | null | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : '';
}

const user = (gamertag: string) => `/users/${encodeURIComponent(gamertag)}`;

/** Feed e mídia. */
export const feedApi = {
  feed: (opts: { cursor?: string | null; tab?: FeedTab; category?: PostCategory | null } = {}) =>
    request<FeedPage>(
      `/posts${query({ cursor: opts.cursor, tab: opts.tab === 'following' ? opts.tab : null, category: opts.category })}`,
    ),
  userPosts: (gamertag: string, cursor?: string | null) =>
    request<FeedPage>(`/users/${encodeURIComponent(gamertag)}/posts${cursorQuery(cursor)}`),
  post: (id: string) => request<PostDto>(`/posts/${id}`),
  create: (input: CreatePostInput) => request<PostDto>('/posts', json('POST', input)),
  update: (id: string, input: UpdatePostInput) =>
    request<PostDto>(`/posts/${id}`, json('PATCH', input)),
  like: (id: string, liked: boolean) =>
    request<LikeResponse>(`/posts/${id}/like`, json(liked ? 'POST' : 'DELETE')),
  comments: (id: string, cursor?: string | null) =>
    request<CommentsPage>(`/posts/${id}/comments${cursorQuery(cursor)}`),
  comment: (id: string, input: CreateCommentInput) =>
    request<CommentDto>(`/posts/${id}/comments`, json('POST', input)),
  removeComment: (id: string) => request<void>(`/comments/${id}`, json('DELETE')),
  remove: (id: string) => request<void>(`/posts/${id}`, json('DELETE')),
  uploadImage: (file: File) => {
    const form = new FormData();
    form.append('image', file);
    return request<ImageDto>('/media/images', { method: 'POST', body: form });
  },
};

/** Seguir, listas e sugestões. */
export const socialApi = {
  follow: (gamertag: string, following: boolean) =>
    request<FollowResponse>(`${user(gamertag)}/follow`, json(following ? 'POST' : 'DELETE')),
  follows: (gamertag: string, kind: 'followers' | 'following', cursor?: string | null) =>
    request<UserListPage>(`${user(gamertag)}/${kind}${cursorQuery(cursor)}`),
  suggestions: () => request<Suggestion[]>('/me/suggestions'),
  block: (gamertag: string, blocked: boolean) =>
    request<{ blocked: boolean }>(`${user(gamertag)}/block`, json(blocked ? 'POST' : 'DELETE')),
  blocked: () => request<{ users: BlockedUser[] }>('/me/blocks'),
  report: (input: CreateReportInput) =>
    request<{ message: string }>('/reports', json('POST', input)),
};

/** Painel da moderação (moderadores e admins). */
export const moderationApi = {
  queue: (status: 'abertas' | 'resolvidas') =>
    request<ModerationQueue>(`/moderation/queue?status=${status}`),
  openCount: () => request<{ open: number }>('/moderation/queue/count'),
  resolve: (type: ReportTarget, id: string, input: ResolveReportsInput) =>
    request<void>(`/moderation/${type.toLowerCase()}/${id}/resolve`, json('POST', input)),
  sanction: (userId: string, input: SanctionInput) =>
    request<{ id: string; status: 'ACTIVE' | 'BANNED'; suspendedUntil: string | null }>(
      `/moderation/users/${userId}/sanction`,
      json('POST', input),
    ),
  audit: (cursor?: string | null) => request<AuditPage>(`/moderation/audit${cursorQuery(cursor)}`),
};

/** Notificações do usuário logado. */
export const invitesApi = {
  list: () => request<InviteDto[]>('/admin/invites'),
  create: (input: CreateInviteInput) => request<InviteDto>('/admin/invites', json('POST', input)),
  revoke: (id: string) => request<InviteDto>(`/admin/invites/${id}`, json('DELETE')),
};

export const notificationsApi = {
  list: (cursor?: string | null) =>
    request<NotificationsPage>(`/notifications${cursorQuery(cursor)}`),
  unread: () => request<UnreadCount>('/notifications/unread-count'),
  markRead: (ids?: string[]) => request<void>('/notifications/read', json('POST', { ids })),
};

export type TournamentFilter = 'ativos' | 'encerrados' | 'todos';
