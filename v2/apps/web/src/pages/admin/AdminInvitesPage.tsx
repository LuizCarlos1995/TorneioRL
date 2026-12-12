import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { InviteDto } from '@camprl/shared';
import { Alert, Button, SelectField, Spinner, TextField } from '../../components/ui';
import { api, invitesApi } from '../../lib/api';
import { errorInfo } from '../../lib/forms';
import { formatDateTime, timeAgo } from '../../lib/time';

const STATUS: Record<InviteDto['status'], { label: string; className: string }> = {
  ACTIVE: { label: 'Ativo', className: 'bg-emerald-500/15 text-emerald-300' },
  USED_UP: { label: 'Esgotado', className: 'bg-slate-700 text-slate-300' },
  EXPIRED: { label: 'Vencido', className: 'bg-slate-700 text-slate-300' },
  REVOKED: { label: 'Revogado', className: 'bg-red-500/15 text-red-300' },
};

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      className="px-3 py-1 text-xs"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        });
      }}
    >
      {copied ? 'Copiado ✓' : 'Copiar link'}
    </Button>
  );
}

function NewInviteForm({ onCreated }: { onCreated: (invite: InviteDto) => void }) {
  const [note, setNote] = useState('');
  const [maxUses, setMaxUses] = useState('1');
  const [days, setDays] = useState('7');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const invite = await invitesApi.create({
        note: note || null,
        maxUses: Number(maxUses),
        expiresInDays: days === 'never' ? null : Number(days),
      });
      setNote('');
      onCreated(invite);
    } catch (err) {
      setError(errorInfo(err).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5"
    >
      <h2 className="font-semibold">Novo convite</h2>
      {error && <Alert>{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          label="Para quem (opcional)"
          value={note}
          maxLength={100}
          placeholder="Ex.: Rafa do Discord"
          onChange={(e) => setNote(e.target.value)}
        />
        <SelectField label="Usos" value={maxUses} onChange={(e) => setMaxUses(e.target.value)}>
          <option value="1">1 pessoa</option>
          <option value="5">até 5 pessoas</option>
          <option value="10">até 10 pessoas</option>
          <option value="50">até 50 pessoas</option>
        </SelectField>
        <SelectField label="Vale por" value={days} onChange={(e) => setDays(e.target.value)}>
          <option value="1">1 dia</option>
          <option value="7">7 dias</option>
          <option value="30">30 dias</option>
          <option value="never">Não vence</option>
        </SelectField>
      </div>
      <Button type="submit" loading={loading} className="self-start">
        Gerar convite
      </Button>
    </form>
  );
}

/** Convites de cadastro (beta fechado): gerar, copiar o link, ver quem entrou e revogar. */
export function AdminInvitesPage() {
  const qc = useQueryClient();
  const { data: providers } = useQuery({ queryKey: ['providers'], queryFn: api.providers });
  const { data, isPending, error } = useQuery({ queryKey: ['invites'], queryFn: invitesApi.list });
  const [created, setCreated] = useState<InviteDto | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = () => void qc.invalidateQueries({ queryKey: ['invites'] });

  async function revoke(invite: InviteDto) {
    if (!window.confirm(`Revogar o convite ${invite.code}? O link para de funcionar.`)) return;
    setBusy(invite.id);
    try {
      await invitesApi.revoke(invite.id);
      refresh();
    } catch (err) {
      window.alert(errorInfo(err).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5 px-4 py-10">
      <div>
        <h1 className="text-2xl font-bold">Convites</h1>
        <p className="mt-1 text-sm text-slate-400">
          Gere um link e mande para quem você quer no Camp RL (Discord, WhatsApp...). Cada link tem
          um limite de usos e uma validade. Quem já entrou continua com a conta mesmo se o convite
          for revogado.
        </p>
      </div>
      {providers && !providers.inviteRequired && (
        <Alert kind="info">
          O cadastro está aberto para qualquer pessoa agora (REGISTRATION_MODE=open). Os convites só
          passam a ser exigidos com REGISTRATION_MODE=invite.
        </Alert>
      )}

      <NewInviteForm
        onCreated={(invite) => {
          setCreated(invite);
          refresh();
        }}
      />

      {created && (
        <div className="flex flex-col gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm">
          <p className="font-semibold text-emerald-200">Convite criado! Mande este link:</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-slate-950 px-2 py-1 text-slate-100">
              {created.url}
            </code>
            <CopyButton text={created.url} />
          </div>
        </div>
      )}

      {isPending ? (
        <Spinner />
      ) : error ? (
        <Alert>{errorInfo(error).message}</Alert>
      ) : data.length === 0 ? (
        <p className="py-8 text-center text-slate-500">Nenhum convite ainda.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.map((invite) => (
            <li
              key={invite.id}
              className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-sm"
            >
              <div className="flex flex-wrap items-center gap-2">
                <code className="font-mono font-bold tracking-wider">{invite.code}</code>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[invite.status].className}`}
                >
                  {STATUS[invite.status].label}
                </span>
                {invite.note && <span className="text-slate-300">· {invite.note}</span>}
                <span className="ml-auto flex gap-2">
                  {invite.status === 'ACTIVE' && (
                    <>
                      <CopyButton text={invite.url} />
                      <Button
                        variant="ghost"
                        className="px-3 py-1 text-xs text-red-300"
                        loading={busy === invite.id}
                        onClick={() => void revoke(invite)}
                      >
                        Revogar
                      </Button>
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {invite.uses}/{invite.maxUses} usos ·{' '}
                {invite.expiresAt ? `vale até ${formatDateTime(invite.expiresAt)}` : 'não vence'} ·
                criado {timeAgo(invite.createdAt)}
                {invite.createdBy && ` por @${invite.createdBy}`}
              </p>
              {invite.users.length > 0 && (
                <p className="text-xs text-slate-300">
                  Entraram: {invite.users.map((u) => `@${u.gamertag}`).join(', ')}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
