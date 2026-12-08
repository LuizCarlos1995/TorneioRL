/** Erro de negócio com status HTTP: a mensagem é segura para mostrar ao usuário. */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code = 'APP_ERROR',
  ) {
    super(message);
    this.name = 'AppError';
  }
}
