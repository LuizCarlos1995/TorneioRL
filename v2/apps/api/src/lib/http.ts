import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Encaminha erros de handlers assíncronos para o errorHandler (Express 4 não faz isso sozinho). */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

/** Usuário autenticado garantido (use somente depois de requireAuth/requireOnboarded). */
export function authOf(req: Request) {
  if (!req.auth) throw new Error('authOf() chamado sem requireAuth');
  return req.auth;
}
