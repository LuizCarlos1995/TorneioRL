// Lógica pura de geração e avanço de chaves (portada de frontend/public/scripts/bracket.js).
export const BYE = '__BYE__';

export function nextPowerOfTwo(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

export function roundLabel(playersInRound) {
  if (playersInRound === 2) return 'Final';
  if (playersInRound === 4) return 'Semifinal';
  if (playersInRound === 8) return 'Quartas';
  if (playersInRound === 16) return 'Oitavas';
  return `Rodada de ${playersInRound}`;
}

export function displayName(value) {
  if (value === BYE) return 'BYE';
  if (!value) return 'TBD';
  return value;
}

export function autoWinnerIndex(p1, p2) {
  const p1IsBye = p1 === BYE;
  const p2IsBye = p2 === BYE;

  if (p1IsBye && p2IsBye) return null;
  if (p1IsBye && p2) return 1;
  if (p2IsBye && p1) return 0;
  return null;
}

export function safePickedIndex(p1, p2, pickedIndex) {
  if (pickedIndex !== 0 && pickedIndex !== 1) return null;
  const picked = pickedIndex === 0 ? p1 : p2;
  if (!picked || picked === BYE) return null;
  return pickedIndex;
}

export function normalizePlayers(players, playersCount) {
  return players.slice(0, playersCount).map((p) => {
    const t = String(p ?? '').trim();
    return t ? t : null;
  });
}

export function deriveBracket({ players, playersCount, bracketSize, roundsCount, winners }) {
  const normalized = normalizePlayers(players, playersCount);
  const byes = bracketSize - playersCount;
  const rounds = [];

  let prevWinnerNames = [];
  let playerIndex = 0;

  // Round 0
  const r0MatchesCount = bracketSize / 2;
  const r0Matches = [];
  const r0WinnerNames = Array(r0MatchesCount).fill(null);

  for (let m = 0; m < r0MatchesCount; m++) {
    let p1;
    let p2;

    if (m < byes) {
      p1 = normalized[playerIndex++] ?? null;
      p2 = BYE;
    } else {
      p1 = normalized[playerIndex++] ?? null;
      p2 = normalized[playerIndex++] ?? null;
    }

    const auto = autoWinnerIndex(p1, p2);
    const canPick =
      auto === null &&
      !!p1 &&
      !!p2 &&
      p1 !== BYE &&
      p2 !== BYE;

    let winnerIndex = null;
    if (auto !== null) {
      winnerIndex = auto;
    } else if (p1 && p2) {
      winnerIndex = safePickedIndex(p1, p2, winners[0]?.[m]);
    }

    r0Matches.push({ players: [p1, p2], winnerIndex, canPick });
    r0WinnerNames[m] =
      winnerIndex === null ? null : winnerIndex === 0 ? p1 : p2;
  }

  rounds.push({ label: roundLabel(bracketSize), matches: r0Matches });
  prevWinnerNames = r0WinnerNames;

  // Next rounds
  for (let r = 1; r < roundsCount; r++) {
    const matchesCount = bracketSize / 2 ** (r + 1);
    const roundMatches = [];
    const winnerNames = Array(matchesCount).fill(null);

    for (let m = 0; m < matchesCount; m++) {
      const p1 = prevWinnerNames[m * 2] ?? null;
      const p2 = prevWinnerNames[m * 2 + 1] ?? null;

      const auto = autoWinnerIndex(p1, p2);
      const canPick =
        auto === null &&
        !!p1 &&
        !!p2 &&
        p1 !== BYE &&
        p2 !== BYE;

      let winnerIndex = null;
      if (auto !== null) {
        winnerIndex = auto;
      } else if (p1 && p2) {
        winnerIndex = safePickedIndex(p1, p2, winners[r]?.[m]);
      }

      roundMatches.push({ players: [p1, p2], winnerIndex, canPick });
      winnerNames[m] =
        winnerIndex === null ? null : winnerIndex === 0 ? p1 : p2;
    }

    const playersInRound = bracketSize / 2 ** r;
    rounds.push({ label: roundLabel(playersInRound), matches: roundMatches });
    prevWinnerNames = winnerNames;
  }

  return {
    bracketSize,
    roundsCount,
    byes,
    rounds,
    championName: prevWinnerNames[0] ?? null,
  };
}
