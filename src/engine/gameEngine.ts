import {
  COLOR_ORDER,
  CowrieRoll,
  DEFAULT_RULES,
  GameMode,
  GameState,
  HistoryEntry,
  LegalMove,
  MoveResult,
  PlayerRanking,
  PlayerSetupConfig,
  PlayerState,
  RulesConfig,
  TokenState,
} from './types';
import {
  coordsEqual,
  FINISH_STEP_INDEX,
  getCoordForStep,
  getDefaultSeatsForCount,
  getPathSegment,
  INNER_RING_START_STEP,
  isSafeSquare,
} from './boardTopology';
import { throwCowrieShells } from './cowrie';

let nextHistoryId = 1;

function createHistoryEntry(
  turnNumber: number,
  player: PlayerState,
  message: string,
  kind: HistoryEntry['kind']
): HistoryEntry {
  return {
    id: nextHistoryId++,
    turnNumber,
    playerId: player.id,
    playerName: player.name,
    playerColor: player.color,
    message,
    kind,
  };
}

export function createInitialGameState(
  setupPlayers: PlayerSetupConfig[],
  mode: GameMode,
  rules: RulesConfig = DEFAULT_RULES
): GameState {
  const count = Math.max(2, Math.min(4, setupPlayers.length));
  const defaultSeats = getDefaultSeatsForCount(count);

  const players: PlayerState[] = setupPlayers.slice(0, count).map((cfg, idx) => {
    const seatIndex = cfg.seatIndex !== undefined ? cfg.seatIndex : defaultSeats[idx];
    const color = cfg.color || COLOR_ORDER[idx % COLOR_ORDER.length];
    const tokens: TokenState[] = [0, 1, 2, 3].map((tokenIndex) => ({
      id: `p${idx}_t${tokenIndex}`,
      playerId: idx,
      tokenIndex,
      stepIndex: 0,
    }));
    return {
      id: idx,
      seatIndex,
      name: cfg.name.trim() || `Player ${idx + 1}`,
      color,
      isAI: cfg.isAI,
      aiDifficulty: cfg.aiDifficulty || 'medium',
      captures: 0,
      tokens,
      hasFinished: false,
      finishOrder: null,
    };
  });

  const first = players[0];
  return {
    mode,
    rules: { ...rules },
    players,
    currentPlayerIndex: 0,
    phase: 'AWAITING_THROW',
    lastRoll: null,
    legalMoves: [],
    consecutiveBonusThrows: 0,
    turnNumber: 1,
    winnerId: null,
    history: [
      createHistoryEntry(1, first, `Match started! ${first.name} throws first.`, 'roll'),
    ],
    statusMessage: `${first.name}'s turn — Throw the cowrie shells!`,
  };
}

export function getCurrentPlayer(state: GameState): PlayerState {
  return state.players[state.currentPlayerIndex];
}

export function getTokenCoord(state: GameState, token: TokenState) {
  const player = state.players[token.playerId];
  return getCoordForStep(player.seatIndex, token.stepIndex);
}

/**
 * Compute all legal moves for the current player given `steps`.
 */
export function computeLegalMoves(state: GameState, steps: number): LegalMove[] {
  const player = getCurrentPlayer(state);
  const { rules } = state;
  const moves: LegalMove[] = [];

  for (const token of player.tokens) {
    // Already finished in center square
    if (token.stepIndex >= FINISH_STEP_INDEX) {
      continue;
    }

    let toStep = token.stepIndex + steps;

    // Exact finish check
    if (toStep > FINISH_STEP_INDEX) {
      if (rules.exactFinish) {
        continue;
      }
      toStep = FINISH_STEP_INDEX;
    }

    // Traditional inner-ring capture gate (if enabled in rules)
    if (
      rules.requireCaptureForInnerRing &&
      player.captures === 0 &&
      toStep >= INNER_RING_START_STEP
    ) {
      continue;
    }

    const destination = getCoordForStep(player.seatIndex, toStep);
    const destIsSafe = isSafeSquare(destination, rules.safeSquaresEnabled);

    // Friendly stacking check on non-safe squares
    if (!rules.allowFriendlyStacking && !destIsSafe) {
      const hasFriendlyAtDest = player.tokens.some(
        (other) =>
          other.id !== token.id &&
          other.stepIndex < FINISH_STEP_INDEX &&
          coordsEqual(getCoordForStep(player.seatIndex, other.stepIndex), destination)
      );
      if (hasFriendlyAtDest) {
        continue;
      }
    }

    // Find capturable opponent tokens at destination
    const willCapture: TokenState[] = [];
    if (!destIsSafe) {
      for (const opponent of state.players) {
        if (opponent.id === player.id) continue;
        for (const oppToken of opponent.tokens) {
          if (oppToken.stepIndex >= FINISH_STEP_INDEX) continue;
          const oppCoord = getCoordForStep(opponent.seatIndex, oppToken.stepIndex);
          if (coordsEqual(oppCoord, destination)) {
            willCapture.push(oppToken);
          }
        }
      }
    }

    moves.push({
      tokenId: token.id,
      fromStep: token.stepIndex,
      toStep,
      pathCoords: getPathSegment(player.seatIndex, token.stepIndex, toStep),
      destination,
      willCapture,
      willFinish: toStep === FINISH_STEP_INDEX,
      willLandSafe: destIsSafe,
    });
  }

  return moves;
}

/**
 * Apply a cowrie roll to the game state.
 * Prevents double-throws by verifying phase === 'AWAITING_THROW' or 'THROWING'.
 */
export function applyCowrieRoll(
  state: GameState,
  forcedRoll?: CowrieRoll,
  rng: () => number = Math.random
): { state: GameState; roll: CowrieRoll; hasLegalMoves: boolean } {
  if (state.phase !== 'AWAITING_THROW' && state.phase !== 'THROWING') {
    throw new Error(`Cannot throw cowrie shells during phase "${state.phase}"`);
  }

  const roll = forcedRoll ?? throwCowrieShells(rng);
  const player = getCurrentPlayer(state);
  const legalMoves = computeLegalMoves(state, roll.steps);

  const rollEntry = createHistoryEntry(
    state.turnNumber,
    player,
    `${player.name} threw ${roll.label} (${roll.openCount} open).`,
    'roll'
  );

  if (legalMoves.length === 0) {
    // No legal moves: auto-pass turn to next active player
    const nextIndex = getNextPlayerIndex(state, state.currentPlayerIndex);
    const nextPlayer = state.players[nextIndex];
    const passEntry = createHistoryEntry(
      state.turnNumber,
      player,
      `No legal moves for ${player.name}. Turn passes to ${nextPlayer.name}.`,
      'pass'
    );

    const nextState: GameState = {
      ...state,
      lastRoll: roll,
      legalMoves: [],
      currentPlayerIndex: nextIndex,
      phase: 'AWAITING_THROW',
      consecutiveBonusThrows: 0,
      turnNumber: state.turnNumber + 1,
      history: [passEntry, rollEntry, ...state.history].slice(0, 40),
      statusMessage: `No legal moves for ${player.name}. ${nextPlayer.name}'s turn!`,
    };
    return { state: nextState, roll, hasLegalMoves: false };
  }

  const nextState: GameState = {
    ...state,
    lastRoll: roll,
    legalMoves,
    phase: 'SELECTING_MOVE',
    history: [rollEntry, ...state.history].slice(0, 40),
    statusMessage: `${player.name} rolled ${roll.steps}! Select a highlighted token.`,
  };

  return { state: nextState, roll, hasLegalMoves: true };
}

/**
 * Execute a selected legal move and resolve captures, extra turns, and victory.
 */
export function executeMove(
  state: GameState,
  tokenId: string
): { state: GameState; result: MoveResult } {
  if (state.phase !== 'SELECTING_MOVE' && state.phase !== 'ANIMATING_MOVE') {
    throw new Error(`Cannot move token during phase "${state.phase}"`);
  }

  const move = state.legalMoves.find((m) => m.tokenId === tokenId);
  if (!move) {
    throw new Error(`Illegal move for token "${tokenId}"`);
  }

  const currentPlayer = getCurrentPlayer(state);
  const capturedIds = new Set(move.willCapture.map((t) => t.id));
  const newHistory: HistoryEntry[] = [];

  // Deep-clone players & tokens with updates
  const nextPlayers: PlayerState[] = state.players.map((p) => {
    const updatedTokens = p.tokens.map((t) => {
      if (t.id === move.tokenId) {
        return { ...t, stepIndex: move.toStep };
      }
      if (capturedIds.has(t.id)) {
        return { ...t, stepIndex: 0 }; // Return captured token to its starting square
      }
      return { ...t };
    });

    const addedCaptures = p.id === currentPlayer.id ? move.willCapture.length : 0;
    const finishedCount = updatedTokens.filter((t) => t.stepIndex >= FINISH_STEP_INDEX).length;
    const hasFinished = finishedCount === 4;

    return {
      ...p,
      captures: p.captures + addedCaptures,
      tokens: updatedTokens,
      hasFinished,
      finishOrder: hasFinished && p.finishOrder === null ? 1 : p.finishOrder,
    };
  });

  const updatedCurrentPlayer = nextPlayers[state.currentPlayerIndex];

  // Record capture history
  if (move.willCapture.length > 0) {
    const victimNames = Array.from(
      new Set(move.willCapture.map((t) => state.players[t.playerId].name))
    ).join(', ');
    newHistory.push(
      createHistoryEntry(
        state.turnNumber,
        updatedCurrentPlayer,
        `${updatedCurrentPlayer.name} captured ${victimNames}'s token!`,
        'capture'
      )
    );
  }

  // Record finish history
  if (move.willFinish) {
    const doneCount = updatedCurrentPlayer.tokens.filter(
      (t) => t.stepIndex >= FINISH_STEP_INDEX
    ).length;
    newHistory.push(
      createHistoryEntry(
        state.turnNumber,
        updatedCurrentPlayer,
        `${updatedCurrentPlayer.name} reached the center! (${doneCount}/4 home)`,
        'finish'
      )
    );
  } else if (move.willCapture.length === 0) {
    newHistory.push(
      createHistoryEntry(
        state.turnNumber,
        updatedCurrentPlayer,
        `${updatedCurrentPlayer.name} moved token #${Number(move.tokenId.slice(-1)) + 1} forward ${move.toStep - move.fromStep}.`,
        'move'
      )
    );
  }

  // Check victory
  if (updatedCurrentPlayer.hasFinished) {
    newHistory.unshift(
      createHistoryEntry(
        state.turnNumber,
        updatedCurrentPlayer,
        `${updatedCurrentPlayer.name} wins CHOWKA BARA!`,
        'win'
      )
    );

    const nextState: GameState = {
      ...state,
      players: nextPlayers,
      phase: 'GAME_OVER',
      legalMoves: [],
      winnerId: updatedCurrentPlayer.id,
      history: [...newHistory, ...state.history].slice(0, 40),
      statusMessage: `${updatedCurrentPlayer.name} is victorious!`,
    };

    return {
      state: nextState,
      result: {
        movedTokenId: move.tokenId,
        playerId: updatedCurrentPlayer.id,
        fromStep: move.fromStep,
        toStep: move.toStep,
        pathCoords: move.pathCoords,
        capturedTokens: move.willCapture,
        tokenFinished: move.willFinish,
        grantedExtraTurn: false,
        extraTurnReason: null,
        winnerId: updatedCurrentPlayer.id,
      },
    };
  }

  // Determine extra turn eligibility
  const rollGrantsBonus =
    state.rules.extraTurnOnFourOrEight && Boolean(state.lastRoll?.isBonusRoll);
  const captureGrantsBonus =
    state.rules.extraTurnOnCapture && move.willCapture.length > 0;
  const maxBonus = state.rules.maxConsecutiveBonusThrows;
  const underCap = maxBonus === 0 || state.consecutiveBonusThrows < maxBonus;

  let grantedExtraTurn = false;
  let extraTurnReason: 'roll' | 'capture' | null = null;

  if ((captureGrantsBonus || rollGrantsBonus) && underCap) {
    grantedExtraTurn = true;
    extraTurnReason = captureGrantsBonus ? 'capture' : 'roll';
  }

  let nextPlayerIndex = state.currentPlayerIndex;
  let nextConsecutiveBonus = state.consecutiveBonusThrows;
  let statusMessage: string;

  if (grantedExtraTurn) {
    nextConsecutiveBonus += 1;
    const reasonText =
      extraTurnReason === 'capture'
        ? 'Capture Bonus!'
        : `${state.lastRoll?.label} Bonus!`;
    newHistory.unshift(
      createHistoryEntry(
        state.turnNumber,
        updatedCurrentPlayer,
        `${reasonText} ${updatedCurrentPlayer.name} gets an extra throw!`,
        'bonus'
      )
    );
    statusMessage = `${reasonText} ${updatedCurrentPlayer.name} throws again!`;
  } else {
    nextPlayerIndex = getNextPlayerIndex(
      { ...state, players: nextPlayers },
      state.currentPlayerIndex
    );
    nextConsecutiveBonus = 0;
    const nextPlayer = nextPlayers[nextPlayerIndex];
    statusMessage = `${nextPlayer.name}'s turn — Throw the cowrie shells!`;
  }

  const nextState: GameState = {
    ...state,
    players: nextPlayers,
    currentPlayerIndex: nextPlayerIndex,
    phase: 'AWAITING_THROW',
    legalMoves: [],
    consecutiveBonusThrows: nextConsecutiveBonus,
    turnNumber: state.turnNumber + 1,
    history: [...newHistory, ...state.history].slice(0, 40),
    statusMessage,
  };

  return {
    state: nextState,
    result: {
      movedTokenId: move.tokenId,
      playerId: updatedCurrentPlayer.id,
      fromStep: move.fromStep,
      toStep: move.toStep,
      pathCoords: move.pathCoords,
      capturedTokens: move.willCapture,
      tokenFinished: move.willFinish,
      grantedExtraTurn,
      extraTurnReason,
      winnerId: null,
    },
  };
}

export function getNextPlayerIndex(state: GameState, fromIndex: number): number {
  const n = state.players.length;
  for (let offset = 1; offset <= n; offset++) {
    const idx = (fromIndex + offset) % n;
    if (!state.players[idx].hasFinished) {
      return idx;
    }
  }
  return fromIndex;
}

export function computeRankings(state: GameState): PlayerRanking[] {
  const entries = state.players.map((player) => {
    const finishedCount = player.tokens.filter((t) => t.stepIndex >= FINISH_STEP_INDEX).length;
    const totalProgress = player.tokens.reduce((sum, t) => sum + t.stepIndex, 0);
    return {
      rank: 1,
      player,
      finishedCount,
      totalProgress,
      captures: player.captures,
    };
  });

  entries.sort((a, b) => {
    if (a.player.id === state.winnerId) return -1;
    if (b.player.id === state.winnerId) return 1;
    if (b.finishedCount !== a.finishedCount) return b.finishedCount - a.finishedCount;
    if (b.totalProgress !== a.totalProgress) return b.totalProgress - a.totalProgress;
    return b.captures - a.captures;
  });

  return entries.map((e, i) => ({ ...e, rank: i + 1 }));
}
