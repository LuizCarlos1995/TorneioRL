import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MIN_AGE, registerSchema } from '@camprl/shared';
import { Alert, AuthPage, Button, Checkbox, TextField } from '../../components/ui';
import { api, type FieldErrors } from '../../lib/api';
import { useSetMe } from '../../lib/auth';
import { errorInfo, validate } from '../../lib/forms';
import { DiscordButton } from './LoginPage';

export function ConsentFields({
  acceptTerms,
  ageConfirmed,
  onChange,
  fields,
}: {
  acceptTerms: boolean;
  ageConfirmed: boolean;
  onChange: (patch: { acceptTerms?: boolean; ageConfirmed?: boolean }) => void;
  fields: FieldErrors;
}) {
  return (
    <>
      <Checkbox
        checked={ageConfirmed}
        onChange={(e) => onChange({ ageConfirmed: e.target.checked })}
        error={fields.ageConfirmed}
        label={`Tenho ${MIN_AGE} anos ou mais.`}
      />
      <Checkbox
        checked={acceptTerms}
        onChange={(e) => onChange({ acceptTerms: e.target.checked })}
        error={fields.acceptTerms}
        label={
          <>
            Li e aceito os{' '}
            <Link to="/termos" target="_blank" className="text-brand-blue hover:underline">
              Termos de Uso
            </Link>{' '}
            e a{' '}
            <Link to="/privacidade" target="_blank" className="text-brand-blue hover:underline">
              Política de Privacidade
            </Link>
            .
          </>
        }
      />
    </>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const setMe = useSetMe();
  const [params] = useSearchParams();
  const { data: providers } = useQuery({ queryKey: ['providers'], queryFn: api.providers });
  const inviteRequired = providers?.inviteRequired ?? false;
  const [form, setForm] = useState({
    inviteCode: params.get('convite')?.toUpperCase() ?? '',
    email: '',
    password: '',
    gamertag: '',
    acceptTerms: false,
    ageConfirmed: false,
  });
  const [fields, setFields] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const { data, fields: errs } = validate(registerSchema, form);
    setFields(errs);
    if (!data) return;

    setLoading(true);
    try {
      setMe(await api.register(data));
      navigate('/configuracoes?bemvindo=1', { replace: true });
    } catch (err) {
      const info = errorInfo(err);
      setError(info.message);
      setFields(info.fields);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPage
      title="Criar conta"
      subtitle={
        <>
          Já tem conta?{' '}
          <Link to="/entrar" className="font-medium text-brand-blue hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      {inviteRequired && (
        <p className="mb-4 rounded-lg border border-brand-blue/30 bg-brand-blue/10 px-3 py-2 text-sm text-slate-200">
          🎟️ O Camp RL está em beta fechado: para criar conta você precisa do{' '}
          <strong>link de convite</strong> que um administrador te mandou.
        </p>
      )}
      <DiscordButton invite={inviteRequired ? form.inviteCode || undefined : undefined} />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {error && <Alert>{error}</Alert>}
        {inviteRequired && (
          <TextField
            label="Código do convite"
            value={form.inviteCode}
            onChange={(e) => setForm({ ...form, inviteCode: e.target.value.toUpperCase() })}
            error={fields.inviteCode}
            hint="Já vem preenchido quando você abre o link do convite."
            autoComplete="off"
          />
        )}
        <TextField
          label="Gamertag"
          autoComplete="username"
          value={form.gamertag}
          onChange={(e) => setForm({ ...form, gamertag: e.target.value })}
          error={fields.gamertag}
          hint="Seu nome na comunidade: 3 a 32 caracteres (letras, números, . - _)."
          autoFocus
        />
        <TextField
          label="E-mail"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          error={fields.email}
        />
        <TextField
          label="Senha"
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          error={fields.password}
          hint="Mínimo de 8 caracteres."
        />
        <ConsentFields
          acceptTerms={form.acceptTerms}
          ageConfirmed={form.ageConfirmed}
          onChange={(patch) => setForm({ ...form, ...patch })}
          fields={fields}
        />
        <Button type="submit" loading={loading}>
          Criar conta
        </Button>
      </form>
    </AuthPage>
  );
}
