import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  changePasswordSchema,
  PLATFORM_LABELS,
  PLATFORMS,
  RL_RANK_LABELS,
  RL_RANKS,
  updateProfileSchema,
  type MeResponse,
  type Platform,
  type RlRank,
} from '@camprl/shared';
import { Alert, Avatar, Button, Card, SelectField, TextField } from '../../components/ui';
import { api, socialApi, type FieldErrors } from '../../lib/api';
import { useMe, useSetMe } from '../../lib/auth';
import { errorInfo, validate } from '../../lib/forms';

type Status = { kind: 'success' | 'error'; message: string } | null;

function ProfileForm({ me }: { me: MeResponse }) {
  const setMe = useSetMe();
  const qc = useQueryClient();
  const p = me.profile;
  const [form, setForm] = useState({
    gamertag: p.gamertag,
    displayName: p.displayName ?? '',
    platform: p.platform ?? '',
    rlRank: p.rlRank ?? '',
    region: p.region ?? '',
    bio: p.bio ?? '',
  });
  const [fields, setFields] = useState<FieldErrors>({});
  const [status, setStatus] = useState<Status>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus(null);
    const payload = {
      ...form,
      platform: (form.platform || null) as Platform | null,
      rlRank: (form.rlRank || null) as RlRank | null,
    };
    const { data, fields: errs } = validate(updateProfileSchema, payload);
    setFields(errs);
    if (!data) return;

    setLoading(true);
    try {
      setMe(await api.updateProfile(payload));
      void qc.invalidateQueries({ queryKey: ['profile'] });
      setStatus({ kind: 'success', message: 'Perfil salvo!' });
    } catch (err) {
      const info = errorInfo(err);
      setStatus({ kind: 'error', message: info.message });
      setFields(info.fields);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card title="Perfil" description="Como você aparece para a comunidade.">
      <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
        {status && (
          <div className="sm:col-span-2">
            <Alert kind={status.kind}>{status.message}</Alert>
          </div>
        )}
        <TextField
          label="Gamertag"
          value={form.gamertag}
          onChange={(e) => setForm({ ...form, gamertag: e.target.value })}
          error={fields.gamertag}
        />
        <TextField
          label="Nome de exibição"
          value={form.displayName}
          placeholder="Opcional"
          onChange={(e) => setForm({ ...form, displayName: e.target.value })}
          error={fields.displayName}
        />
        <SelectField
          label="Plataforma"
          value={form.platform}
          onChange={(e) => setForm({ ...form, platform: e.target.value })}
          error={fields.platform}
        >
          <option value="">Não informar</option>
          {PLATFORMS.map((v) => (
            <option key={v} value={v}>
              {PLATFORM_LABELS[v]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Rank"
          value={form.rlRank}
          onChange={(e) => setForm({ ...form, rlRank: e.target.value })}
          error={fields.rlRank}
        >
          <option value="">Não informar</option>
          {RL_RANKS.map((v) => (
            <option key={v} value={v}>
              {RL_RANK_LABELS[v]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Região"
          value={form.region}
          placeholder="Ex.: América do Sul"
          onChange={(e) => setForm({ ...form, region: e.target.value })}
          error={fields.region}
        />
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="bio" className="text-sm font-medium text-slate-300">
            Bio
          </label>
          <textarea
            id="bio"
            rows={3}
            maxLength={280}
            value={form.bio}
            onChange={(e) => setForm({ ...form, bio: e.target.value })}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/40"
          />
          <p className="text-right text-xs text-slate-500">{form.bio.length}/280</p>
          {fields.bio?.[0] && <p className="text-sm text-red-400">{fields.bio[0]}</p>}
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" loading={loading}>
            Salvar perfil
          </Button>
        </div>
      </form>
    </Card>
  );
}

function PasswordForm({ me }: { me: MeResponse }) {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [fields, setFields] = useState<FieldErrors>({});
  const [status, setStatus] = useState<Status>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus(null);
    const payload = me.hasPassword ? form : { newPassword: form.newPassword };
    const { data, fields: errs } = validate(changePasswordSchema, payload);
    setFields(errs);
    if (!data) return;

    setLoading(true);
    try {
      const r = await api.changePassword(data);
      setStatus({ kind: 'success', message: r.message });
      setForm({ currentPassword: '', newPassword: '' });
    } catch (err) {
      const info = errorInfo(err);
      setStatus({ kind: 'error', message: info.message });
      setFields(info.fields);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card
      title={me.hasPassword ? 'Senha' : 'Criar senha'}
      description={
        me.hasPassword
          ? 'Ao trocar a senha, os outros dispositivos são desconectados.'
          : 'Você entra pelo Discord. Crie uma senha para também entrar com e-mail.'
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4 sm:max-w-sm" noValidate>
        {status && <Alert kind={status.kind}>{status.message}</Alert>}
        {me.hasPassword && (
          <TextField
            label="Senha atual"
            type="password"
            autoComplete="current-password"
            value={form.currentPassword}
            onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
            error={fields.currentPassword}
          />
        )}
        <TextField
          label="Nova senha"
          type="password"
          autoComplete="new-password"
          value={form.newPassword}
          onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
          error={fields.newPassword}
          hint="Mínimo de 8 caracteres."
        />
        <Button type="submit" variant="secondary" loading={loading} className="self-start">
          {me.hasPassword ? 'Trocar senha' : 'Criar senha'}
        </Button>
      </form>
    </Card>
  );
}

/** Pessoas bloqueadas, com opção de desbloquear. */
function BlockedSection() {
  const qc = useQueryClient();
  const { data, isPending } = useQuery({ queryKey: ['blocks'], queryFn: socialApi.blocked });
  const [busy, setBusy] = useState<string | null>(null);

  async function unblock(gamertag: string) {
    setBusy(gamertag);
    try {
      await socialApi.block(gamertag, false);
      void qc.invalidateQueries({ queryKey: ['blocks'] });
      void qc.invalidateQueries({ queryKey: ['profile', gamertag.toLowerCase()] });
      void qc.invalidateQueries({ queryKey: ['feed'] });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card
      title="Pessoas bloqueadas"
      description="Quem você bloqueia não vê seus posts nem comentários, não pode te seguir, marcar ou responder, e não é avisado do bloqueio."
    >
      {isPending ? (
        <p className="text-sm text-slate-500">Carregando...</p>
      ) : !data?.users.length ? (
        <p className="text-sm text-slate-500">
          Você não bloqueou ninguém. Para bloquear, use o menu ⋯ no perfil da pessoa.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.users.map((u) => (
            <li key={u.id} className="flex items-center gap-3">
              <Avatar url={u.avatarUrl} name={u.gamertag} size={36} />
              <Link to={`/u/${u.gamertag}`} className="flex-1 text-sm font-medium hover:underline">
                @{u.gamertag}
              </Link>
              <Button
                variant="secondary"
                className="px-3 py-1 text-xs"
                loading={busy === u.gamertag}
                onClick={() => void unblock(u.gamertag)}
              >
                Desbloquear
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PrivacySection({ me }: { me: MeResponse }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ confirmation: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onDelete(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.deleteAccount(me.hasPassword ? form : { confirmation: form.confirmation });
      qc.clear();
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorInfo(err).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card
      title="Privacidade e dados"
      description="Seus direitos pela LGPD: baixar uma cópia dos seus dados ou excluir a conta."
    >
      <div className="flex flex-wrap gap-3">
        <a href="/api/me/export" download>
          <Button variant="secondary" type="button">
            Baixar meus dados (JSON)
          </Button>
        </a>
        {!open && (
          <Button variant="danger" type="button" onClick={() => setOpen(true)}>
            Excluir minha conta
          </Button>
        )}
      </div>

      {open && (
        <form
          onSubmit={onDelete}
          className="mt-5 flex flex-col gap-4 rounded-lg border border-red-500/40 bg-red-500/5 p-4 sm:max-w-md"
          noValidate
        >
          <p className="text-sm text-red-200">
            A exclusão é <strong>permanente</strong>: perfil, sessões e vínculos serão apagados.
            Digite <strong>{me.profile.gamertag}</strong> para confirmar.
          </p>
          {error && <Alert>{error}</Alert>}
          <TextField
            label="Sua gamertag"
            value={form.confirmation}
            onChange={(e) => setForm({ ...form, confirmation: e.target.value })}
          />
          {me.hasPassword && (
            <TextField
              label="Sua senha"
              type="password"
              autoComplete="current-password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          )}
          <div className="flex gap-2">
            <Button type="submit" variant="danger" loading={loading}>
              Excluir definitivamente
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

export function SettingsPage() {
  const { data: me } = useMe();
  const [params] = useSearchParams();
  if (!me) return null;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-bold">Configurações</h1>
        <p className="mt-1 text-sm text-slate-400">{me.email}</p>
      </div>
      {params.get('bemvindo') && (
        <Alert kind="success">
          Conta criada! Complete seu perfil com plataforma e rank para a galera te encontrar.
        </Alert>
      )}
      <ProfileForm me={me} />
      <PasswordForm me={me} />
      <BlockedSection />
      <PrivacySection me={me} />
    </div>
  );
}
