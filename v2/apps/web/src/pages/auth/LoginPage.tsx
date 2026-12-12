import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { loginSchema } from '@camprl/shared';
import { Alert, AuthPage, Button, TextField } from '../../components/ui';
import { api, type FieldErrors } from '../../lib/api';
import { useSetMe } from '../../lib/auth';
import { errorInfo, validate } from '../../lib/forms';

/** Mensagens para os erros que voltam do login com Discord (?erro=...). */
const OAUTH_ERRORS: Record<string, string> = {
  discord_cancelado: 'O login com Discord foi cancelado.',
  discord_desativado: 'O login com Discord não está disponível no momento.',
  discord_no_email: 'Sua conta do Discord precisa ter um e-mail verificado.',
  email_not_verified:
    'Já existe uma conta com o e-mail do seu Discord. Entre com a senha e confirme o e-mail para vincular.',
  conta_suspensa: 'Esta conta está suspensa.',
  invite_required:
    'Para criar conta com o Discord você precisa de um convite. Abra o link de convite que recebeu e escolha "Entrar com Discord" por lá.',
  invite_invalid: 'Esse convite é inválido, venceu ou já foi usado. Peça um novo link.',
};

/** Só aceita caminhos internos no ?voltar= (evita redirecionar para sites externos). */
export function safeRedirect(path: string | null): string {
  return path && path.startsWith('/') && !path.startsWith('//') ? path : '/';
}

/** Com convite, o código vai junto para o Discord (contas novas precisam dele). */
export function DiscordButton({ invite }: { invite?: string }) {
  const { data } = useQuery({ queryKey: ['providers'], queryFn: api.providers });
  if (!data?.discord) return null;
  return (
    <>
      <a
        href={
          invite ? `/api/auth/discord?convite=${encodeURIComponent(invite)}` : '/api/auth/discord'
        }
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#5865F2] px-4 py-2 text-sm font-semibold text-white hover:bg-[#4752c4]"
      >
        Entrar com Discord
      </a>
      <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
        <span className="h-px flex-1 bg-slate-800" /> ou{' '}
        <span className="h-px flex-1 bg-slate-800" />
      </div>
    </>
  );
}

export function LoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const setMe = useSetMe();
  const [form, setForm] = useState({ email: '', password: '' });
  const [fields, setFields] = useState<FieldErrors>({});
  const [error, setError] = useState(OAUTH_ERRORS[params.get('erro') ?? ''] ?? '');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const { data, fields: errs } = validate(loginSchema, form);
    setFields(errs);
    if (!data) return;

    setLoading(true);
    try {
      setMe(await api.login(data));
      navigate(safeRedirect(params.get('voltar')), { replace: true });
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
      title="Entrar"
      subtitle={
        <>
          Ainda não tem conta?{' '}
          <Link to="/cadastro" className="font-medium text-brand-blue hover:underline">
            Crie agora
          </Link>
        </>
      }
    >
      <DiscordButton />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {error && <Alert>{error}</Alert>}
        <TextField
          label="E-mail"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          error={fields.email}
          autoFocus
        />
        <TextField
          label="Senha"
          type="password"
          autoComplete="current-password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          error={fields.password}
        />
        <Link
          to="/esqueci-senha"
          className="-mt-2 self-end text-sm text-slate-400 hover:text-white"
        >
          Esqueci minha senha
        </Link>
        <Button type="submit" loading={loading}>
          Entrar
        </Button>
      </form>
    </AuthPage>
  );
}
