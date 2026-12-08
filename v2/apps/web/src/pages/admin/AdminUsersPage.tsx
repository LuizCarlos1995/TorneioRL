import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ROLE_LABELS, ROLES, type Role } from '@camprl/shared';
import { Alert, Spinner, TextField } from '../../components/ui';
import { api } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { errorInfo } from '../../lib/forms';

const dateFmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function AdminUsersPage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const search = useDebounced(q.trim());
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const { data, isPending, error } = useQuery({
    queryKey: ['admin-users', search],
    queryFn: () => api.adminUsers(search),
  });

  const mutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) => api.changeRole(id, role),
    onSuccess: (_r, vars) => {
      setMsg({ kind: 'success', text: `Papel alterado para ${ROLE_LABELS[vars.role]}.` });
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err) => setMsg({ kind: 'error', text: errorInfo(err).message }),
  });

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-bold">Usuários</h1>
        <p className="mt-1 text-sm text-slate-400">
          Promova moderadores e administradores. Toda alteração fica registrada no log de auditoria.
        </p>
      </div>

      <div className="sm:max-w-sm">
        <TextField
          label="Buscar por e-mail ou gamertag"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {error && <Alert>{errorInfo(error).message}</Alert>}

      {isPending ? (
        <Spinner />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Gamertag</th>
                <th className="px-4 py-3">E-mail</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Desde</th>
                <th className="px-4 py-3">Papel</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {data?.users.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    Nenhum usuário encontrado.
                  </td>
                </tr>
              )}
              {data?.users.map((u) => (
                <tr key={u.id} className="bg-slate-950">
                  <td className="px-4 py-3 font-medium">
                    {u.gamertag ? (
                      <Link to={`/u/${u.gamertag}`} className="hover:text-brand-blue">
                        {u.gamertag}
                      </Link>
                    ) : (
                      <span className="italic text-slate-500">sem perfil</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-300">
                    {u.email}
                    {!u.emailVerified && (
                      <span className="ml-2 text-xs text-amber-400">não verificado</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {u.status === 'ACTIVE' ? (
                      <span className="text-emerald-400">Ativo</span>
                    ) : (
                      <span className="text-red-400">Banido</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-400">
                    {dateFmt.format(new Date(u.createdAt))}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`Papel de ${u.gamertag || u.email}`}
                      value={u.role}
                      disabled={u.id === me?.id || mutation.isPending}
                      onChange={(e) => {
                        setMsg(null);
                        mutation.mutate({ id: u.id, role: e.target.value as Role });
                      }}
                      className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 disabled:opacity-50"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
