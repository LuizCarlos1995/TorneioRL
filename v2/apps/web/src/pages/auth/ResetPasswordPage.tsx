import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { resetPasswordSchema } from '@camprl/shared';
import { Alert, AuthPage, Button, TextField } from '../../components/ui';
import { api, type FieldErrors } from '../../lib/api';
import { ME_KEY } from '../../lib/auth';
import { errorInfo, validate } from '../../lib/forms';

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fields, setFields] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (password !== confirm) {
      setFields({ confirm: ['As senhas não conferem.'] });
      return;
    }
    const { data, fields: errs } = validate(resetPasswordSchema, {
      token: params.get('token') ?? '',
      password,
    });
    setFields(errs);
    if (!data) {
      if (errs.token) setError(errs.token[0] ?? 'Link inválido.');
      return;
    }

    setLoading(true);
    try {
      setDone((await api.resetPassword(data)).message);
      qc.setQueryData(ME_KEY, null); // todas as sessões foram encerradas
    } catch (err) {
      setError(errorInfo(err).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPage title="Criar nova senha">
      {done ? (
        <div className="flex flex-col gap-4">
          <Alert kind="success">{done}</Alert>
          <Link to="/entrar" className="text-sm font-medium text-brand-blue hover:underline">
            Ir para o login
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          {error && <Alert>{error}</Alert>}
          <TextField
            label="Nova senha"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fields.password}
            hint="Mínimo de 8 caracteres."
            autoFocus
          />
          <TextField
            label="Confirme a nova senha"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={fields.confirm}
          />
          <Button type="submit" loading={loading}>
            Salvar nova senha
          </Button>
        </form>
      )}
    </AuthPage>
  );
}
