import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  REPORT_DETAILS_MAX,
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  SUSPENSION_DAYS,
  type ProfilePageDto,
  type ReportReason,
  type ReportTarget,
} from '@camprl/shared';
import { moderationApi, socialApi } from '../lib/api';
import { useMe } from '../lib/auth';
import { errorInfo } from '../lib/forms';
import { hasRoleAtLeast } from '../lib/roles';
import { Alert, Button } from './ui';

/** Janela modal simples e acessível (Esc fecha, foco vai para dentro). */
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input, textarea, button')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const WHAT: Record<ReportTarget, string> = {
  POST: 'post',
  COMMENT: 'comentário',
  USER: 'perfil',
};

/** Formulário de denúncia. Quem denuncia nunca é identificado para o denunciado. */
export function ReportDialog({
  targetType,
  targetId,
  onClose,
}: {
  targetType: ReportTarget;
  targetId: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!reason) {
      setError('Escolha um motivo.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const r = await socialApi.report({ targetType, targetId, reason, details: details || null });
      setDone(r.message);
    } catch (err) {
      setError(errorInfo(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Denunciar ${WHAT[targetType]}`} onClose={onClose}>
      {done ? (
        <div className="flex flex-col gap-4">
          <Alert kind="success">{done}</Alert>
          <p className="text-sm text-slate-400">
            Se quiser parar de ver essa pessoa, você também pode bloqueá-la pelo perfil dela.
          </p>
          <Button onClick={onClose} className="self-end">
            Fechar
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <p className="text-sm text-slate-400">
            A moderação vai analisar. A pessoa denunciada não fica sabendo quem denunciou.
          </p>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-sm font-medium">Qual é o problema?</legend>
            {REPORT_REASONS.map((r) => (
              <label
                key={r}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                  reason === r
                    ? 'border-brand-blue bg-brand-blue/10'
                    : 'border-slate-800 hover:border-slate-600'
                }`}
              >
                <input
                  type="radio"
                  name="reason"
                  value={r}
                  checked={reason === r}
                  onChange={() => setReason(r)}
                  className="accent-brand-blue"
                />
                {REPORT_REASON_LABELS[r]}
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">
              Detalhes {reason === 'OTHER' ? '(obrigatório)' : '(opcional)'}
            </span>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={REPORT_DETAILS_MAX}
              rows={3}
              placeholder="Conte o que aconteceu, se ajudar a moderação a entender."
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-500 focus:border-brand-blue focus:outline-none"
            />
          </label>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" variant="danger" loading={busy}>
              Enviar denúncia
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/** Botão "Denunciar" que abre o diálogo (visitantes vão para o login). */
export function ReportButton({
  targetType,
  targetId,
  className = '',
  children = 'Denunciar',
}: {
  targetType: ReportTarget;
  targetId: string;
  className?: string;
  children?: ReactNode;
}) {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() =>
          me ? setOpen(true) : navigate(`/entrar?voltar=${encodeURIComponent(pathname)}`)
        }
      >
        {children}
      </button>
      {open && (
        <ReportDialog targetType={targetType} targetId={targetId} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

type Sanction = 'SUSPEND' | 'BAN' | 'RESTORE';

/** Suspender (moderação), banir (admin) ou reativar uma conta. */
export function SanctionDialog({
  userId,
  gamertag,
  current,
  onClose,
  onDone,
}: {
  userId: string;
  gamertag: string;
  current: { banned: boolean; suspendedUntil: string | null };
  onClose: () => void;
  onDone?: () => void;
}) {
  const { data: me } = useMe();
  const isAdmin = !!me && hasRoleAtLeast(me.role, 'ADMIN');
  const restricted = current.banned || !!current.suspendedUntil;
  const [type, setType] = useState<Sanction>(restricted ? 'RESTORE' : 'SUSPEND');
  const [days, setDays] = useState<(typeof SUSPENSION_DAYS)[number]>(1);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await moderationApi.sanction(
        userId,
        type === 'RESTORE' ? { type } : type === 'BAN' ? { type, reason } : { type, days, reason },
      );
      onDone?.();
      onClose();
    } catch (err) {
      setError(errorInfo(err).message);
    } finally {
      setBusy(false);
    }
  }

  const option = (value: Sanction, label: string, hint: string, disabled = false) => (
    <label
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
        disabled ? 'opacity-40' : 'cursor-pointer'
      } ${type === value ? 'border-brand-blue bg-brand-blue/10' : 'border-slate-800'}`}
    >
      <input
        type="radio"
        name="sanction"
        checked={type === value}
        disabled={disabled}
        onChange={() => setType(value)}
        className="mt-1 accent-brand-blue"
      />
      <span>
        <span className="font-medium">{label}</span>
        <span className="block text-xs text-slate-400">{hint}</span>
      </span>
    </label>
  );

  return (
    <Modal title={`Conta de @${gamertag}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {current.banned && <Alert>Esta conta está banida.</Alert>}
        {current.suspendedUntil && (
          <Alert kind="info">
            Suspensa até {new Date(current.suspendedUntil).toLocaleString('pt-BR')}.
          </Alert>
        )}
        {option(
          'SUSPEND',
          'Suspender',
          'Só leitura: não posta, comenta, curte nem segue até a data.',
        )}
        {type === 'SUSPEND' && (
          <div className="flex gap-2 pl-7">
            {SUSPENSION_DAYS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  days === d ? 'bg-slate-100 text-slate-900' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {d} {d === 1 ? 'dia' : 'dias'}
              </button>
            ))}
          </div>
        )}
        {option(
          'BAN',
          'Banir',
          isAdmin ? 'Sai de todos os dispositivos e não entra mais.' : 'Só administradores.',
          !isAdmin,
        )}
        {option(
          'RESTORE',
          'Reativar',
          'Remove a suspensão (ou o banimento, se você for admin).',
          !restricted,
        )}
        {type !== 'RESTORE' && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Motivo (fica na auditoria)</span>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              required
              minLength={3}
              placeholder="Ex.: ofensas repetidas em comentários"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-brand-blue focus:outline-none"
            />
          </label>
        )}
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant={type === 'RESTORE' ? 'primary' : 'danger'} loading={busy}>
            Confirmar
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Menu "⋯" do perfil: bloquear, denunciar e (para a moderação) sanções. */
export function ProfileMenu({ profile }: { profile: ProfilePageDto }) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<'report' | 'sanction' | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['profile', profile.gamertag.toLowerCase()] });
    void qc.invalidateQueries({ queryKey: ['feed'] });
    void qc.invalidateQueries({ queryKey: ['follows'] });
    void qc.invalidateQueries({ queryKey: ['blocks'] });
  };

  async function toggleBlock() {
    if (!me) return navigate('/entrar');
    const blocking = !profile.viewer.blocked;
    if (
      blocking &&
      !window.confirm(
        `Bloquear @${profile.gamertag}? Vocês deixam de se seguir, os posts e comentários dessa pessoa somem para você e ela não pode interagir com você.`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await socialApi.block(profile.gamertag, blocking);
      refresh();
    } catch (err) {
      window.alert(errorInfo(err).message);
    } finally {
      setBusy(false);
    }
  }

  const isMod = !!me && hasRoleAtLeast(me.role, 'MODERATOR');
  const item = 'block w-full px-4 py-2 text-left text-sm text-slate-200 hover:bg-slate-800';
  return (
    <div className="relative" ref={ref}>
      <Button
        variant="secondary"
        className="px-3"
        aria-label="Mais opções"
        aria-haspopup="menu"
        aria-expanded={open}
        loading={busy}
        onClick={() => setOpen((v) => !v)}
      >
        ⋯
      </Button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-2 w-48 overflow-hidden rounded-lg border border-slate-800 bg-slate-900 py-1 shadow-xl"
          onClick={() => setOpen(false)}
        >
          <button role="menuitem" className={item} onClick={toggleBlock}>
            {profile.viewer.blocked ? 'Desbloquear' : 'Bloquear'}
          </button>
          <button
            role="menuitem"
            className={`${item} text-red-300`}
            onClick={() => (me ? setDialog('report') : navigate('/entrar'))}
          >
            Denunciar perfil
          </button>
          {isMod && profile.role === 'MEMBER' && (
            <button
              role="menuitem"
              className={`${item} text-amber-300`}
              onClick={() => setDialog('sanction')}
            >
              Suspender ou banir
            </button>
          )}
        </div>
      )}
      {dialog === 'report' && (
        <ReportDialog targetType="USER" targetId={profile.id} onClose={() => setDialog(null)} />
      )}
      {dialog === 'sanction' && (
        <SanctionDialog
          userId={profile.id}
          gamertag={profile.gamertag}
          current={{ banned: false, suspendedUntil: null }}
          onClose={() => setDialog(null)}
          onDone={refresh}
        />
      )}
    </div>
  );
}
