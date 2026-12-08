import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, AuthPage, Spinner } from '../../components/ui';
import { api } from '../../lib/api';
import { ME_KEY } from '../../lib/auth';
import { errorInfo } from '../../lib/forms';

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const qc = useQueryClient();
  const [state, setState] = useState<{ kind: 'loading' | 'success' | 'error'; message: string }>({
    kind: 'loading',
    message: '',
  });
  const started = useRef(false);

  useEffect(() => {
    // O StrictMode roda efeitos duas vezes em desenvolvimento; o link é de uso único.
    if (started.current) return;
    started.current = true;
    api
      .verifyEmail(token)
      .then((r) => {
        setState({ kind: 'success', message: r.message });
        void qc.invalidateQueries({ queryKey: ME_KEY });
      })
      .catch((err) => setState({ kind: 'error', message: errorInfo(err).message }));
  }, [token, qc]);

  return (
    <AuthPage title="Confirmação de e-mail">
      {state.kind === 'loading' ? (
        <Spinner label="Confirmando..." />
      ) : (
        <div className="flex flex-col gap-4">
          <Alert kind={state.kind === 'success' ? 'success' : 'error'}>{state.message}</Alert>
          <Link to="/" className="text-sm font-medium text-brand-blue hover:underline">
            Ir para o início
          </Link>
        </div>
      )}
    </AuthPage>
  );
}
