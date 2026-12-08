import { healthResponseSchema, type HealthResponse } from '@camprl/shared';

/** Erro vindo da API, com a mensagem pronta para mostrar ao usuário. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request(path: string, init?: RequestInit): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
      credentials: 'include',
    });
  } catch {
    throw new ApiError(0, 'Sem conexão com o servidor.');
  }

  const body: unknown = await res.json().catch(() => null);
  if (!res.ok && res.status !== 503) {
    const message =
      (body as { error?: { message?: string } } | null)?.error?.message ??
      `Erro na requisição (${res.status}).`;
    throw new ApiError(res.status, message);
  }
  return body;
}

export async function getHealth(): Promise<HealthResponse> {
  // A resposta é validada com o mesmo schema usado pela API (packages/shared).
  return healthResponseSchema.parse(await request('/health'));
}
