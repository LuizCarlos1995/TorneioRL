import { formatDateTime } from '../lib/time';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, moderationApi, notificationsApi } from '../lib/api';
import { useMe } from '../lib/auth';
import { hasRoleAtLeast } from '../lib/roles';
import { Avatar, Button, Spinner } from './ui';

/** Páginas acessíveis mesmo com o cadastro incompleto. */
const ONBOARDING_FREE = ['/bem-vindo', '/termos', '/privacidade'];

/** Sininho com o número de notificações novas (consulta a cada 30 s e ao voltar para a aba). */
function NotificationBell() {
  const { data: me } = useMe();
  const { pathname } = useLocation();
  const { data } = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: notificationsApi.unread,
    enabled: !!me?.onboarded,
    refetchInterval: 30_000,
  });
  const unread = pathname === '/notificacoes' ? 0 : (data?.unread ?? 0);
  const label = unread > 0 ? `Notificações (${unread} novas)` : 'Notificações';
  return (
    <Link
      to="/notificacoes"
      aria-label={label}
      title={label}
      className="relative flex h-9 w-9 items-center justify-center rounded-full text-slate-300 hover:bg-slate-800 hover:text-white"
    >
      <svg
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
      {unread > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-orange px-1 text-[10px] font-bold text-white">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}

function UserMenu() {
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const { data: pending } = useQuery({
    queryKey: ['moderation', 'count'],
    queryFn: moderationApi.openCount,
    enabled: !!me && hasRoleAtLeast(me.role, 'MODERATOR'),
    refetchInterval: 60_000,
  });

  if (!me) return null;

  async function logout() {
    await api.logout().catch(() => undefined);
    qc.clear();
    navigate('/');
  }

  const item = 'block w-full px-4 py-2 text-left text-sm text-slate-200 hover:bg-slate-800';
  const isMod = hasRoleAtLeast(me.role, 'MODERATOR');
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full p-1 pr-3 hover:bg-slate-800"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Avatar url={me.profile.avatarUrl} name={me.profile.gamertag} size={32} />
        <span className="hidden text-sm font-medium sm:inline">{me.profile.gamertag}</span>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-2 w-52 overflow-hidden rounded-lg border border-slate-800 bg-slate-900 py-1 shadow-xl"
          onClick={() => setOpen(false)}
        >
          <Link role="menuitem" className={item} to={`/u/${me.profile.gamertag}`}>
            Meu perfil
          </Link>
          <Link role="menuitem" className={item} to="/configuracoes">
            Configurações
          </Link>
          {isMod && (
            <Link
              role="menuitem"
              className={`${item} flex items-center justify-between`}
              to="/moderacao"
            >
              Moderação
              {!!pending?.open && (
                <span className="rounded-full bg-red-500 px-1.5 text-xs font-bold text-white">
                  {pending.open}
                </span>
              )}
            </Link>
          )}
          {me.role === 'ADMIN' && (
            <>
              <Link role="menuitem" className={item} to="/admin/auditoria">
                Auditoria
              </Link>
              <Link role="menuitem" className={item} to="/admin/usuarios">
                Usuários
              </Link>
              <Link role="menuitem" className={item} to="/admin/convites">
                Convites
              </Link>
              <Link role="menuitem" className={item} to="/admin/temporadas">
                Temporadas
              </Link>
            </>
          )}
          <button role="menuitem" className={`${item} text-red-300`} onClick={logout}>
            Sair
          </button>
        </div>
      )}
    </div>
  );
}

export function Layout() {
  const { data: me, isPending } = useMe();
  const { pathname } = useLocation();

  // Quem entrou pelo Discord precisa aceitar os termos e escolher a gamertag antes de usar o site.
  if (me && !me.onboarded && !ONBOARDING_FREE.includes(pathname)) {
    return <Navigate to="/bem-vindo" replace />;
  }

  const navLink = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-4">
            <Link to="/" className="flex items-center gap-2 font-extrabold tracking-tight">
              <span aria-hidden="true">🏆</span>
              <span>
                Camp <span className="text-brand-blue">R</span>
                <span className="text-brand-orange">L</span>
              </span>
            </Link>
            <nav className="hidden items-center gap-1 sm:flex" aria-label="Principal">
              <NavLink to="/" end className={navLink}>
                Início
              </NavLink>
              <NavLink to="/feed" className={navLink}>
                Feed
              </NavLink>
              <NavLink to="/campeonatos" className={navLink}>
                Campeonatos
              </NavLink>
              <NavLink to="/ranking" className={navLink}>
                Ranking
              </NavLink>
            </nav>
          </div>
          {isPending ? null : me ? (
            <div className="flex items-center gap-1">
              {me.onboarded && <NotificationBell />}
              <UserMenu />
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link to="/entrar">
                <Button variant="ghost">Entrar</Button>
              </Link>
              <Link to="/cadastro">
                <Button>Criar conta</Button>
              </Link>
            </div>
          )}
        </div>
      </header>

      {/* No celular o menu principal vira uma faixa rolável abaixo do topo. */}
      <nav
        className="sticky top-14 z-10 flex gap-1 overflow-x-auto border-b border-slate-800 bg-slate-950/95 px-3 py-1.5 backdrop-blur [scrollbar-width:none] sm:hidden"
        aria-label="Principal (celular)"
      >
        <NavLink to="/" end className={navLink}>
          Início
        </NavLink>
        <NavLink to="/feed" className={navLink}>
          Feed
        </NavLink>
        <NavLink to="/campeonatos" className={navLink}>
          Campeonatos
        </NavLink>
        <NavLink to="/ranking" className={navLink}>
          Ranking
        </NavLink>
      </nav>

      {me?.suspension && (
        <div className="border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-center text-sm text-red-200">
          Sua conta está suspensa até <strong>{formatDateTime(me.suspension.until)}</strong>
          {me.suspension.reason && <> ({me.suspension.reason})</>}. Até lá você pode ler, mas não
          postar nem interagir.
        </div>
      )}
      {me && me.onboarded && !me.emailVerified && <VerifyEmailBanner />}

      <main className="flex-1">{isPending ? <Spinner /> : <Outlet />}</main>

      <footer className="border-t border-slate-800 py-6 text-center text-xs text-slate-500">
        <p>
          Camp Rocket League · comunidade de fãs, sem vínculo com a Psyonix ou a Epic Games ·{' '}
          <Link to="/termos" className="hover:text-slate-300">
            Termos
          </Link>{' '}
          ·{' '}
          <Link to="/privacidade" className="hover:text-slate-300">
            Privacidade
          </Link>
        </p>
      </footer>
    </div>
  );
}

function VerifyEmailBanner() {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  async function resend() {
    setState('sending');
    try {
      await api.resendVerification();
      setState('sent');
    } catch {
      setState('error');
    }
  }
  return (
    <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-sm text-amber-200">
      Confirme seu e-mail pelo link que enviamos.{' '}
      {state === 'sent' ? (
        <span className="font-medium">Novo link enviado!</span>
      ) : (
        <button
          onClick={resend}
          disabled={state === 'sending'}
          className="font-semibold underline underline-offset-2 hover:text-amber-100"
        >
          {state === 'error' ? 'Tentar de novo' : 'Reenviar link'}
        </button>
      )}
    </div>
  );
}

/** Protege rotas que exigem login (e, opcionalmente, papel de administrador). */
export function RequireAuth({ admin, children }: { admin?: boolean; children: JSX.Element }) {
  const { data: me } = useMe();
  const { pathname } = useLocation();
  if (!me) return <Navigate to={`/entrar?voltar=${encodeURIComponent(pathname)}`} replace />;
  if (admin && me.role !== 'ADMIN') return <Navigate to="/" replace />;
  return children;
}

/** Para telas de login/cadastro: quem já está logado vai para o início. */
export function GuestOnly({ children }: { children: JSX.Element }) {
  const { data: me } = useMe();
  if (me) return <Navigate to="/" replace />;
  return children;
}
