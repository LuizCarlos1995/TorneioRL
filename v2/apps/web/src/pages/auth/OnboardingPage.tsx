import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { onboardingSchema } from '@camprl/shared';
import { Alert, AuthPage, Button, TextField } from '../../components/ui';
import { api, type FieldErrors } from '../../lib/api';
import { useMe, useSetMe } from '../../lib/auth';
import { errorInfo, validate } from '../../lib/forms';
import { ConsentFields } from './RegisterPage';

/** Conclusão do cadastro de quem entrou pelo Discord: gamertag + termos + idade. */
export function OnboardingPage() {
  const { data: me } = useMe();
  const setMe = useSetMe();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    gamertag: me?.profile.gamertag ?? '',
    acceptTerms: false,
    ageConfirmed: false,
  });
  const [fields, setFields] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (me?.onboarded) return <Navigate to="/" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const { data, fields: errs } = validate(onboardingSchema, form);
    setFields(errs);
    if (!data) return;

    setLoading(true);
    try {
      setMe(await api.onboarding(data));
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
    <AuthPage title="Bem-vindo! 🚀" subtitle="Falta pouco: confirme sua gamertag e os termos.">
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {error && <Alert>{error}</Alert>}
        <TextField
          label="Gamertag"
          value={form.gamertag}
          onChange={(e) => setForm({ ...form, gamertag: e.target.value })}
          error={fields.gamertag}
          hint="Sugerimos a partir do seu Discord. Pode trocar."
        />
        <ConsentFields
          acceptTerms={form.acceptTerms}
          ageConfirmed={form.ageConfirmed}
          onChange={(patch) => setForm({ ...form, ...patch })}
          fields={fields}
        />
        <Button type="submit" loading={loading}>
          Concluir cadastro
        </Button>
      </form>
    </AuthPage>
  );
}
