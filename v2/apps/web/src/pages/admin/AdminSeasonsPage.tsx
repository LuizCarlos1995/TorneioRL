import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createSeasonSchema } from '@camprl/shared';
import { Alert, Button, Card, Checkbox, Spinner, TextField } from '../../components/ui';
import { api, type FieldErrors } from '../../lib/api';
import { errorInfo, validate } from '../../lib/forms';

const dateFmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });

export function AdminSeasonsPage() {
  const qc = useQueryClient();
  const { data, isPending } = useQuery({ queryKey: ['seasons'], queryFn: api.seasons });
  const [name, setName] = useState('');
  const [activate, setActivate] = useState(true);
  const [fields, setFields] = useState<FieldErrors>({});
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(fn: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ kind: 'success', text: success });
      void qc.invalidateQueries({ queryKey: ['seasons'] });
      void qc.invalidateQueries({ queryKey: ['ranking'] });
      return true;
    } catch (err) {
      const info = errorInfo(err);
      setMsg({ kind: 'error', text: info.message });
      setFields(info.fields);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    const { data: input, fields: errs } = validate(createSeasonSchema, { name, activate });
    setFields(errs);
    if (!input) return;
    if (await act(() => api.createSeason(input), `Temporada "${input.name}" criada.`)) setName('');
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-bold">Temporadas</h1>
        <p className="mt-1 text-sm text-slate-400">
          Campeonatos criados com uma temporada ativa somam pontos nela. Ativar uma temporada
          encerra a anterior.
        </p>
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      <Card title="Nova temporada">
        <form onSubmit={onCreate} className="flex flex-col gap-4 sm:max-w-sm" noValidate>
          <TextField
            label="Nome"
            value={name}
            placeholder="Ex.: Temporada 1"
            onChange={(e) => setName(e.target.value)}
            error={fields.name}
          />
          <Checkbox
            label="Ativar agora (encerra a temporada atual)"
            checked={activate}
            onChange={(e) => setActivate(e.target.checked)}
          />
          <Button type="submit" loading={busy} className="self-start">
            Criar temporada
          </Button>
        </form>
      </Card>

      {isPending ? (
        <Spinner />
      ) : (
        <ul className="flex flex-col gap-2">
          {data?.seasons.map((s) => (
            <li
              key={s.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-3"
            >
              <div>
                <p className="font-medium">
                  {s.name}
                  {s.isActive && (
                    <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                      Ativa
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  {dateFmt.format(new Date(s.startsAt))}
                  {s.endsAt && ` até ${dateFmt.format(new Date(s.endsAt))}`}
                </p>
              </div>
              {!s.isActive && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`Ativar "${s.name}"? A temporada atual será encerrada.`)) {
                      void act(
                        () => api.activateSeason(s.id),
                        `"${s.name}" agora é a temporada ativa.`,
                      );
                    }
                  }}
                >
                  Ativar
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
