import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BEST_OF_OPTIONS,
  TEAM_SIZE_LABELS,
  TEAM_SIZES,
  createTournamentSchema,
} from '@camprl/shared';
import { Alert, Button, Card, Checkbox, SelectField, TextField } from '../../components/ui';
import { api, type FieldErrors } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { errorInfo, validate } from '../../lib/forms';
import { hasRoleAtLeast } from '../../lib/roles';

export function CreateTournamentPage() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const { data: seasons } = useQuery({ queryKey: ['seasons'], queryFn: api.seasons });
  const activeSeason = seasons?.seasons.find((s) => s.isActive);
  const [form, setForm] = useState({
    name: '',
    description: '',
    teamSize: '1',
    bestOf: '3',
    maxTeams: '8',
    startsAt: '',
    checkInRequired: false,
  });
  const [fields, setFields] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (me && !hasRoleAtLeast(me.role, 'MODERATOR')) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Sem permissão</h1>
        <p className="mt-2 text-slate-400">Só moderadores e administradores criam campeonatos.</p>
      </div>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const payload = {
      ...form,
      teamSize: Number(form.teamSize),
      bestOf: Number(form.bestOf),
      maxTeams: Number(form.maxTeams),
      // datetime-local vem sem fuso: converte do horário local para ISO.
      startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
    };
    const { data, fields: errs } = validate(createTournamentSchema, payload);
    setFields(errs);
    if (!data) return;

    setLoading(true);
    try {
      const t = await api.createTournament(payload);
      navigate(`/campeonatos/${t.id}`);
    } catch (err) {
      const info = errorInfo(err);
      setError(info.message);
      setFields(info.fields);
      setLoading(false);
    }
  }

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value });

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-10">
      <h1 className="text-2xl font-bold">Novo campeonato</h1>
      <Card>
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
          {error && (
            <div className="sm:col-span-2">
              <Alert>{error}</Alert>
            </div>
          )}
          {seasons && !activeSeason && (
            <div className="sm:col-span-2">
              <Alert kind="info">
                Não há temporada ativa: este campeonato não vai somar pontos no ranking.
              </Alert>
            </div>
          )}
          <div className="sm:col-span-2">
            <TextField
              label="Nome"
              value={form.name}
              onChange={set('name')}
              error={fields.name}
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="desc" className="text-sm font-medium text-slate-300">
              Descrição e regras
            </label>
            <textarea
              id="desc"
              rows={4}
              maxLength={1000}
              value={form.description}
              onChange={set('description')}
              placeholder="Opcional: regras, premiação, servidor, horário..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 placeholder:text-slate-500 focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/40"
            />
          </div>
          <SelectField
            label="Formato"
            value={form.teamSize}
            onChange={set('teamSize')}
            error={fields.teamSize}
          >
            {TEAM_SIZES.map((s) => (
              <option key={s} value={s}>
                {TEAM_SIZE_LABELS[s]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Partidas"
            value={form.bestOf}
            onChange={set('bestOf')}
            error={fields.bestOf}
          >
            {BEST_OF_OPTIONS.map((b) => (
              <option key={b} value={b}>
                Melhor de {b}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Vagas"
            type="number"
            min={2}
            max={64}
            value={form.maxTeams}
            onChange={set('maxTeams')}
            error={fields.maxTeams}
            hint="De 2 a 64."
          />
          <TextField
            label="Início (opcional)"
            type="datetime-local"
            value={form.startsAt}
            onChange={set('startsAt')}
            error={fields.startsAt}
          />
          <div className="sm:col-span-2">
            <Checkbox
              label="Exigir check-in antes do sorteio (quem não confirmar presença fica de fora)"
              checked={form.checkInRequired}
              onChange={(e) => setForm({ ...form, checkInRequired: e.target.checked })}
            />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" loading={loading}>
              Criar campeonato
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
