import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { MeResponse } from '@camprl/shared';
import { api, ApiError } from './api';

export const ME_KEY = ['me'] as const;

/** Usuário logado (null = visitante). Uma única consulta compartilhada por todo o app. */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async (): Promise<MeResponse | null> => {
      try {
        return await api.me();
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 60_000,
  });
}

/** Atualiza o usuário em cache após login/cadastro/edição, sem nova requisição. */
export function useSetMe() {
  const qc = useQueryClient();
  return (me: MeResponse | null) => qc.setQueryData(ME_KEY, me);
}
