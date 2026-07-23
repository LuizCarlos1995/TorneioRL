// Camada de chamadas fetch para a API do backend.
const BASE_URL = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Erro na requisição: ${res.status}`);
  }

  return res.json();
}

export function getTournament() {
  return request('/tournament');
}

export function setTournamentName(tournamentName) {
  return request('/tournament', {
    method: 'PUT',
    body: JSON.stringify({ tournamentName }),
  });
}

export function setPlayersCount(playersCount) {
  return request('/tournament/players-count', {
    method: 'POST',
    body: JSON.stringify({ playersCount }),
  });
}

export function setPlayerName(index, name) {
  return request(`/tournament/players/${index}`, {
    method: 'PUT',
    body: JSON.stringify({ name }),
  });
}

export function shufflePlayers() {
  return request('/tournament/shuffle', { method: 'POST' });
}

export function setWinner(roundIndex, matchIndex, winnerSlot) {
  return request('/tournament/winner', {
    method: 'POST',
    body: JSON.stringify({ roundIndex, matchIndex, winnerSlot }),
  });
}

export function setScore(roundIndex, matchIndex, slot, value) {
  return request('/tournament/score', {
    method: 'POST',
    body: JSON.stringify({ roundIndex, matchIndex, slot, value }),
  });
}

export function resetTournament() {
  return request('/tournament/reset', { method: 'POST' });
}

export function getRanking() {
  return request('/ranking');
}

export function resetRanking() {
  return request('/ranking/reset', { method: 'POST' });
}
