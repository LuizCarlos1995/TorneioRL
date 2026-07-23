// A derivação da chave (deriveBracket) agora vive no backend
// (backend/src/services/bracket.js). Aqui ficam só os helpers de exibição.
export const BYE = '__BYE__';

export function displayName(value) {
  if (value === BYE) return 'BYE';
  if (!value) return 'TBD';
  return value;
}
