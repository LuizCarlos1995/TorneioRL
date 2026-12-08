import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { forgotPasswordSchema } from '@camprl/shared';
import { Alert, AuthPage, Button, TextField } from '../../components/ui';
import { api, type FieldErrors } from '../../lib/api';
import { errorInfo, validate } from '../../lib/forms';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [fields, setFields] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const { data, fields: errs } = validate(forgotPasswordSchema, { email });
    setFields(errs);
    if (!data) return;

    setLoading(true);
    try {
      setDone((await api.forgotPassword(data.email)).message);
    } catch (err) {
      setError(errorInfo(err).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPage
      title="Esqueci minha senha"
      subtitle="Informe seu e-mail e enviaremos um link para criar uma nova senha."
    >
      {done ? (
        <div className="flex flex-col gap-4">
          <Alert kind="success">{done}</Alert>
          <Link to="/entrar" className="text-sm font-medium text-brand-blue hover:underline">
            Voltar para o login
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          {error && <Alert>{error}</Alert>}
          <TextField
            label="E-mail"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fields.email}
            autoFocus
          />
          <Button type="submit" loading={loading}>
            Enviar link
          </Button>
        </form>
      )}
    </AuthPage>
  );
}
