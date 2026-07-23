// O cálculo e a persistência do ranking agora vivem no backend
// (backend/src/services/ranking.js + backend/src/repositories/rankingRepository.js).
// Aqui fica só a formatação de exibição.
export function formatPoints(value) {
  const numeric = Number(value ?? 0);
  return Number.isInteger(numeric) ? String(numeric) : numeric.toFixed(1);
}
