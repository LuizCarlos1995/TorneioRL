import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useMe } from '../lib/auth';
import { Avatar, Button, Spinner } from './ui';

/** Páginas acessíveis mesmo com o cadastro incompleto. */
const ONBOARDING_FREE = ['/bem-vindo', '/termos', '/privacidade'];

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

  if (!me) return null;

  async function logout() {
    await api.logout().catch(() => undefined);
    qc.clear();
    navigate('/');
  }

  const item = 'block w-full px-4 py-2 text-left text-sm text-slate-200 hover:bg-slate-800';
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
          {me.role === 'ADMIN' && (
            <>
              <Link role="menuitem" className={item} to="/admin/usuarios">
                Usuários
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
            <UserMenu />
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
