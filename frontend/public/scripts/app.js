import { BYE, displayName } from './bracket.js';
import { formatPoints } from './ranking.js';
import * as api from './api.js';

const SCORE_MAX_DIGITS = 2;
const SYNC_DEBOUNCE_MS = 300;
// Mesmos limites validados no backend (backend/src/services/tournament.js).
const TOURNAMENT_NAME_MAX_LENGTH = 100;
const PLAYER_NAME_MAX_LENGTH = 60;
const ERROR_TOAST_MS = 5000;

// Últimos dados conhecidos vindos do servidor.
let tournament = null;
let bracket = null;
let rankingEntries = [];

let tournamentNameDebounce = null;
const nameDebounceTimers = new Map();
const scoreDebounceTimers = new Map();

// Valores digitados que ainda não foram confirmados pelo servidor. Uma resposta
// de outra requisição não pode sobrescrevê-los (senão o que foi digitado "some").
let pendingTournamentName = null;
const pendingNames = new Map();
const pendingScores = new Map();

// Cada requisição recebe um número; respostas mais antigas que a última aplicada
// são descartadas, evitando que uma resposta atrasada volte a tela para um estado velho.
let requestSeq = 0;
let lastAppliedSeq = 0;

let errorToastTimer = null;

function showError(message) {
  let toast = document.getElementById('errorToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'errorToast';
    toast.className = 'errorToast';
    toast.setAttribute('role', 'alert');
    document.body.append(toast);
  }
  toast.textContent = message || 'Algo deu errado. Tente novamente.';
  toast.classList.add('visible');
  if (errorToastTimer) clearTimeout(errorToastTimer);
  errorToastTimer = setTimeout(() => toast.classList.remove('visible'), ERROR_TOAST_MS);
}

/**
 * Executa uma chamada à API mostrando o erro ao usuário em vez de falhar em silêncio.
 * Retorna { data, seq } ou null em caso de erro.
 */
async function callApi(fn) {
  const seq = ++requestSeq;
  try {
    const data = await fn();
    return { data, seq };
  } catch (err) {
    showError(
      err instanceof TypeError
        ? 'Sem conexão com o servidor. Verifique se o backend está rodando.'
        : err.message
    );
    return null;
  }
}

const els = {
  tournamentTitle: document.getElementById('tournamentTitle'),
  tournamentName: document.getElementById('tournamentName'),
  playersCount: document.getElementById('playersCount'),
  playersGrid: document.getElementById('playersGrid'),
  playersMeta: document.getElementById('playersMeta'),
  bracketMeta: document.getElementById('bracketMeta'),
  bracket: document.getElementById('bracket'),
  resetBtn: document.getElementById('resetBtn'),
  shuffleBtn: document.getElementById('shuffleBtn'),
  rankingBody: document.getElementById('rankingBody'),
  rankingEmpty: document.getElementById('rankingEmpty'),
  rankingResetBtn: document.getElementById('rankingResetBtn'),
};

/**
 * Aplica a resposta do servidor. Retorna false se ela for mais antiga que a última
 * já aplicada (nesse caso é ignorada).
 */
function applyResponse(result) {
  if (!result) return false;
  const { data, seq } = result;
  if (seq < lastAppliedSeq) return false;
  lastAppliedSeq = seq;

  tournament = data.state;
  bracket = data.bracket;

  // Reaplica por cima o que o usuário digitou e ainda está a caminho do servidor.
  if (pendingTournamentName !== null) tournament.tournamentName = pendingTournamentName;
  for (const [index, value] of pendingNames) {
    if (index < tournament.playersCount) tournament.players[index] = value;
  }
  for (const [key, value] of pendingScores) {
    const [r, m, slot] = key.split('-').map(Number);
    if (tournament.scores?.[r]?.[m]) tournament.scores[r][m][slot] = value;
  }

  if (data.rankingChanged) refreshRanking();
  return true;
}

function clearPendingEdits() {
  if (tournamentNameDebounce) clearTimeout(tournamentNameDebounce);
  tournamentNameDebounce = null;
  pendingTournamentName = null;
  for (const timer of nameDebounceTimers.values()) clearTimeout(timer);
  nameDebounceTimers.clear();
  pendingNames.clear();
  for (const timer of scoreDebounceTimers.values()) clearTimeout(timer);
  scoreDebounceTimers.clear();
  pendingScores.clear();
}

function isAllNamesFilled() {
  for (let i = 0; i < tournament.playersCount; i++) {
    if (!String(tournament.players[i] ?? '').trim()) return false;
  }
  return true;
}

function updateShuffleButtonState() {
  if (!els.shuffleBtn || !tournament) return;
  els.shuffleBtn.disabled = !isAllNamesFilled();
}

function getScore(roundIndex, matchIndex, slot) {
  return tournament.scores?.[roundIndex]?.[matchIndex]?.[slot] ?? '';
}

function scheduleTournamentNameSync(value) {
  pendingTournamentName = value;
  if (tournamentNameDebounce) clearTimeout(tournamentNameDebounce);
  tournamentNameDebounce = setTimeout(async () => {
    tournamentNameDebounce = null;
    const result = await callApi(() => api.setTournamentName(value));
    // Só libera o valor pendente se o usuário não digitou nada novo nesse meio-tempo.
    if (pendingTournamentName === value) pendingTournamentName = null;
    applyResponse(result);
  }, SYNC_DEBOUNCE_MS);
}

function scheduleNameSync(index, value) {
  const key = index;
  pendingNames.set(key, value);
  if (nameDebounceTimers.has(key)) clearTimeout(nameDebounceTimers.get(key));
  const timer = setTimeout(async () => {
    nameDebounceTimers.delete(key);
    const result = await callApi(() => api.setPlayerName(index, value));
    if (pendingNames.get(key) === value) pendingNames.delete(key);
    if (applyResponse(result)) {
      renderBracket();
      updateShuffleButtonState();
    }
  }, SYNC_DEBOUNCE_MS);
  nameDebounceTimers.set(key, timer);
}

function scheduleScoreSync(roundIndex, matchIndex, slot, value) {
  const key = `${roundIndex}-${matchIndex}-${slot}`;
  pendingScores.set(key, value);
  if (scoreDebounceTimers.has(key)) clearTimeout(scoreDebounceTimers.get(key));
  const timer = setTimeout(async () => {
    scoreDebounceTimers.delete(key);
    const result = await callApi(() => api.setScore(roundIndex, matchIndex, slot, value));
    if (pendingScores.get(key) === value) pendingScores.delete(key);
    applyResponse(result);
  }, SYNC_DEBOUNCE_MS);
  scoreDebounceTimers.set(key, timer);
}

function buildPlayersInputs() {
  els.playersGrid.textContent = '';

  for (let i = 0; i < tournament.playersCount; i++) {
    const card = document.createElement('div');
    card.className = 'playerCard';

    const label = document.createElement('label');
    label.textContent = `Jogador ${i + 1}`;
    label.htmlFor = `player-${i}`;

    const input = document.createElement('input');
    input.id = `player-${i}`;
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.maxLength = PLAYER_NAME_MAX_LENGTH;
    input.placeholder = `Jogador ${i + 1}`;
    input.value = tournament.players[i] ?? '';
    input.addEventListener('input', () => {
      tournament.players[i] = input.value;
      updateShuffleButtonState();
      scheduleNameSync(i, input.value);
    });

    card.append(label, input);
    els.playersGrid.append(card);
  }

  updateShuffleButtonState();
}

async function handleSetWinner(roundIndex, matchIndex, slot) {
  const result = await callApi(() => api.setWinner(roundIndex, matchIndex, slot));
  if (applyResponse(result)) renderBracket();
}

function renderHeader() {
  const name = String(tournament.tournamentName ?? '').trim();
  els.tournamentTitle.textContent = name || tournament.tournamentName;
  document.title = name || tournament.tournamentName;
}

function roundColorClass(roundIndex) {
  // Mantém a vibe do layout antigo: cinza -> azul -> laranja -> vermelho
  if (roundIndex === 1) return 'blue';
  if (roundIndex === 2) return 'orange';
  if (roundIndex === 3) return 'red';
  return '';
}

function renderRanking() {
  if (!els.rankingBody || !els.rankingEmpty) return;

  els.rankingBody.textContent = '';
  rankingEntries.forEach((entry, index) => {
    const row = document.createElement('tr');

    const pos = document.createElement('td');
    pos.className = 'rankPos';
    pos.textContent = String(index + 1);

    const name = document.createElement('td');
    name.textContent = entry.name ?? '';

    const points = document.createElement('td');
    points.className = 'rankPoints';
    points.textContent = formatPoints(entry.points);

    const tournaments = document.createElement('td');
    tournaments.className = 'rankTournaments';
    tournaments.textContent = String(entry.tournaments ?? 0);

    row.append(pos, name, points, tournaments);
    els.rankingBody.append(row);
  });

  els.rankingEmpty.style.display = rankingEntries.length ? 'none' : 'block';
}

async function refreshRanking() {
  try {
    const data = await api.getRanking();
    rankingEntries = data.entries;
    renderRanking();
  } catch (err) {
    showError(`Não foi possível carregar o ranking: ${err.message}`);
  }
}

async function handleResetRanking() {
  if (!confirm('Tem certeza que deseja resetar o ranking?')) return;
  const result = await callApi(() => api.resetRanking());
  if (!result) return;
  rankingEntries = [];
  renderRanking();
}

function renderBracket() {
  const data = bracket;

  const firstRoundMatches = data.bracketSize / 2;
  const bracketHeight = Math.max(720, firstRoundMatches * 102);
  els.bracket.style.setProperty('--bracket-height', `${bracketHeight}px`);

  // Corrige plural sem complicar
  const plural = tournament.playersCount === 1 ? '' : 'es';
  els.playersMeta.textContent = `${tournament.playersCount} jogador${plural}`;

  if (data.byes > 0) {
    const byPlural = data.byes === 1 ? '' : 's';
    els.bracketMeta.textContent = `Chave ${data.bracketSize} (${data.byes} bye${byPlural})`;
  } else {
    els.bracketMeta.textContent = `Chave ${data.bracketSize}`;
  }

  els.bracket.textContent = '';

  let matchNum = 1;

  for (let r = 0; r < data.rounds.length; r++) {
    const round = data.rounds[r];
    const col = document.createElement('div');
    col.className = 'round';

    const title = document.createElement('h3');
    title.className = `roundTitle ${roundColorClass(r)}`.trim();
    title.textContent = round.label;

    const matchesWrap = document.createElement('div');
    matchesWrap.className = 'roundMatches';

    for (let m = 0; m < round.matches.length; m++) {
      const match = round.matches[m];
      const matchEl = document.createElement('div');
      matchEl.className = 'match';

      const numEl = document.createElement('div');
      numEl.className = 'matchNum';
      numEl.textContent = `M${matchNum}`;

      const [p1, p2] = match.players;

      const makePlayerRow = (slot, playerName, winnerIndex) => {
        const row = document.createElement('div');
        row.className = 'playerBtn';
        row.dataset.slot = String(slot);
        row.setAttribute('role', 'button');
        row.setAttribute('aria-disabled', match.canPick ? 'false' : 'true');
        row.tabIndex = match.canPick ? 0 : -1;
        if (!match.canPick) row.classList.add('isDisabled');
        if (winnerIndex === slot) row.classList.add('winner');

        row.addEventListener('click', () => handleSetWinner(r, m, slot));
        row.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleSetWinner(r, m, slot);
          }
        });

        const score = document.createElement('input');
        score.className = 'scoreInput';
        score.type = 'text';
        score.inputMode = 'numeric';
        score.maxLength = SCORE_MAX_DIGITS;
        score.placeholder = '-';
        score.value = getScore(r, m, slot);
        score.disabled = !playerName || playerName === BYE;

        const stop = (ev) => ev.stopPropagation();
        score.addEventListener('click', stop);
        score.addEventListener('mousedown', stop);
        score.addEventListener('keydown', stop);

        score.addEventListener('input', () => {
          const digits = score.value.replace(/\D/g, '').slice(0, SCORE_MAX_DIGITS);
          if (score.value !== digits) score.value = digits;
          tournament.scores[r][m][slot] = digits;
          scheduleScoreSync(r, m, slot, digits);
        });

        const name = document.createElement('span');
        name.className = 'playerName';
        name.textContent = displayName(playerName);

        const marker = document.createElement('span');
        marker.className = 'marker';
        marker.textContent = winnerIndex === slot ? '✓' : '';

        row.append(score, name, marker);
        return row;
      };

      const r1 = makePlayerRow(0, p1, match.winnerIndex);
      const r2 = makePlayerRow(1, p2, match.winnerIndex);

      matchEl.append(numEl, r1, r2);
      matchesWrap.append(matchEl);
      matchNum++;
    }

    col.append(title, matchesWrap);
    els.bracket.append(col);
  }

  const champCol = document.createElement('div');
  champCol.className = 'championCol';

  const champTitle = document.createElement('h3');
  champTitle.className = 'roundTitle yellow';
  champTitle.textContent = 'Campeão';

  const champCard = document.createElement('div');
  champCard.className = `champCard ${data.championName ? 'active' : 'inactive'}`;

  const champIcon = document.createElement('div');
  champIcon.className = 'champIcon';
  champIcon.setAttribute('aria-hidden', 'true');
  champIcon.textContent = '🏆';

  const champName = document.createElement('div');
  champName.className = 'champName';
  champName.textContent = data.championName || '???';

  champCard.append(champIcon, champName);
  champCol.append(champTitle, champCard);
  els.bracket.append(champCol);
}

async function handlePlayersCountChange() {
  const parsed = Number.parseInt(els.playersCount.value, 10);
  const result = await callApi(() => api.setPlayersCount(parsed));
  if (!applyResponse(result)) {
    els.playersCount.value = String(tournament.playersCount);
    return;
  }
  els.playersCount.value = String(tournament.playersCount);

  buildPlayersInputs();
  renderBracket();
  updateShuffleButtonState();
}

async function handleShuffle() {
  if (!isAllNamesFilled()) {
    alert('Preencha todos os nomes dos jogadores antes de sortear.');
    return;
  }

  // O sorteio deve usar os nomes mais recentes: descarta os timers e envia já
  // os nomes ainda pendentes antes de sortear.
  const pending = [...pendingNames.entries()];
  for (const timer of nameDebounceTimers.values()) clearTimeout(timer);
  nameDebounceTimers.clear();
  for (const [index, value] of pending) {
    const saved = await callApi(() => api.setPlayerName(index, value));
    if (!saved) return;
    pendingNames.delete(index);
  }

  const result = await callApi(() => api.shufflePlayers());
  if (!applyResponse(result)) return;
  buildPlayersInputs();
  renderBracket();
  updateShuffleButtonState();
}

async function handleReset() {
  if (!confirm('Tem certeza que deseja zerar o campeonato? Todos os dados serão perdidos.')) {
    return;
  }

  clearPendingEdits();
  const result = await callApi(() => api.resetTournament());
  if (!applyResponse(result)) return;

  els.tournamentName.value = tournament.tournamentName;
  els.playersCount.value = String(tournament.playersCount);

  buildPlayersInputs();
  renderHeader();
  renderBracket();
  updateShuffleButtonState();
}

async function bootstrap() {
  els.tournamentName.addEventListener('input', () => {
    if (!tournament) return;
    tournament.tournamentName = els.tournamentName.value;
    renderHeader();
    scheduleTournamentNameSync(els.tournamentName.value);
  });

  els.playersCount.addEventListener('change', handlePlayersCountChange);
  els.resetBtn.addEventListener('click', handleReset);
  els.shuffleBtn.addEventListener('click', handleShuffle);
  els.rankingResetBtn.addEventListener('click', handleResetRanking);

  els.tournamentName.maxLength = TOURNAMENT_NAME_MAX_LENGTH;

  const result = await callApi(() => api.getTournament());
  if (!applyResponse(result)) return;

  els.tournamentName.value = tournament.tournamentName;
  els.playersCount.value = String(tournament.playersCount);

  buildPlayersInputs();
  renderHeader();
  renderBracket();
  updateShuffleButtonState();

  await refreshRanking();
}

bootstrap();
