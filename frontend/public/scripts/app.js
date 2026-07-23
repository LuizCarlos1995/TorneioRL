import { BYE, displayName } from './bracket.js';
import { formatPoints } from './ranking.js';
import * as api from './api.js';

const SCORE_MAX_DIGITS = 2;
const SYNC_DEBOUNCE_MS = 300;

// Últimos dados conhecidos vindos do servidor.
let tournament = null;
let bracket = null;
let rankingEntries = [];

let tournamentNameDebounce = null;
const nameDebounceTimers = new Map();
const scoreDebounceTimers = new Map();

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

function applyResponse(data) {
  tournament = data.state;
  bracket = data.bracket;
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
  if (tournamentNameDebounce) clearTimeout(tournamentNameDebounce);
  tournamentNameDebounce = setTimeout(async () => {
    const data = await api.setTournamentName(value);
    applyResponse(data);
  }, SYNC_DEBOUNCE_MS);
}

function scheduleNameSync(index, value) {
  const key = index;
  if (nameDebounceTimers.has(key)) clearTimeout(nameDebounceTimers.get(key));
  const timer = setTimeout(async () => {
    nameDebounceTimers.delete(key);
    const data = await api.setPlayerName(index, value);
    applyResponse(data);
    renderBracket();
    updateShuffleButtonState();
  }, SYNC_DEBOUNCE_MS);
  nameDebounceTimers.set(key, timer);
}

function scheduleScoreSync(roundIndex, matchIndex, slot, value) {
  const key = `${roundIndex}-${matchIndex}-${slot}`;
  if (scoreDebounceTimers.has(key)) clearTimeout(scoreDebounceTimers.get(key));
  const timer = setTimeout(async () => {
    scoreDebounceTimers.delete(key);
    const data = await api.setScore(roundIndex, matchIndex, slot, value);
    applyResponse(data);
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
  const data = await api.setWinner(roundIndex, matchIndex, slot);
  applyResponse(data);
  renderBracket();
  await refreshRanking();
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
  const data = await api.getRanking();
  rankingEntries = data.entries;
  renderRanking();
}

async function handleResetRanking() {
  if (!confirm('Tem certeza que deseja resetar o ranking?')) return;
  await api.resetRanking();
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
  const data = await api.setPlayersCount(parsed);
  applyResponse(data);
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

  try {
    const data = await api.shufflePlayers();
    applyResponse(data);
    buildPlayersInputs();
    renderBracket();
    updateShuffleButtonState();
  } catch (err) {
    alert(err.message);
  }
}

async function handleReset() {
  if (!confirm('Tem certeza que deseja zerar o campeonato? Todos os dados serão perdidos.')) {
    return;
  }

  const data = await api.resetTournament();
  applyResponse(data);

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

  const data = await api.getTournament();
  applyResponse(data);

  els.tournamentName.value = tournament.tournamentName;
  els.playersCount.value = String(tournament.playersCount);

  buildPlayersInputs();
  renderHeader();
  renderBracket();
  updateShuffleButtonState();

  await refreshRanking();
}

bootstrap();
