import { AIDifficulty, Coord, GameState, LegalMove } from './types';
import {
  coordsEqual,
  FINISH_STEP_INDEX,
  getCoordForStep,
  INNER_RING_START_STEP,
  isSafeSquare,
} from './boardTopology';

const POSSIBLE_ROLLS = [1, 2, 3, 4, 8];
// Binomial probabilities for 4 fair shells: 1(4/16), 2(6/16), 3(4/16), 4(1/16), 8(1/16)
const ROLL_WEIGHTS: Record<number, number> = {
  1: 4 / 16,
  2: 6 / 16,
  3: 4 / 16,
  4: 1 / 16,
  8: 1 / 16,
};

/**
 * Estimate capture danger at `coord` for `playerId` based on opponent tokens
 * that can reach `coord` in 1, 2, 3, 4, or 8 steps.
 */
function estimateDangerAt(state: GameState, playerId: number, coord: Coord): number {
  if (isSafeSquare(coord, state.rules.safeSquaresEnabled)) {
    return 0;
  }

  let danger = 0;
  for (const opp of state.players) {
    if (opp.id === playerId) continue;
    for (const token of opp.tokens) {
      if (token.stepIndex >= FINISH_STEP_INDEX) continue;
      for (const roll of POSSIBLE_ROLLS) {
        const targetStep = token.stepIndex + roll;
        if (targetStep >= FINISH_STEP_INDEX) continue;
        if (
          state.rules.requireCaptureForInnerRing &&
          opp.captures === 0 &&
          targetStep >= INNER_RING_START_STEP
        ) {
          continue;
        }
        const targetCoord = getCoordForStep(opp.seatIndex, targetStep);
        if (coordsEqual(targetCoord, coord)) {
          danger += ROLL_WEIGHTS[roll];
        }
      }
    }
  }
  return danger;
}

export function chooseAIMove(
  state: GameState,
  difficulty: AIDifficulty,
  rng: () => number = Math.random
): LegalMove | null {
  const moves = state.legalMoves;
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  const player = state.players[state.currentPlayerIndex];

  if (difficulty === 'easy') {
    // Easy AI: 50% random legal move, 50% simple priority (finish > capture > random)
    if (rng() < 0.5) {
      return moves[Math.floor(rng() * moves.length)];
    }
    const finishMove = moves.find((m) => m.willFinish);
    if (finishMove) return finishMove;
    const captureMove = moves.find((m) => m.willCapture.length > 0);
    if (captureMove) return captureMove;
    return moves[Math.floor(rng() * moves.length)];
  }

  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (const move of moves) {
    let score = 0;

    // 1. Finishing a token is highest priority
    if (move.willFinish) {
      score += 120;
    }

    // 2. Capturing opponent tokens (especially high-progress ones!)
    if (move.willCapture.length > 0) {
      const victimProgress = move.willCapture.reduce((s, t) => s + t.stepIndex, 0);
      score += 75 * move.willCapture.length + victimProgress * 2.2;
      if (state.rules.extraTurnOnCapture) {
        score += 15;
      }
      // Huge bonus if capture unlocks inner ring
      if (state.rules.requireCaptureForInnerRing && player.captures === 0) {
        score += 60;
      }
    }

    // 3. Landing on a safe square
    if (move.willLandSafe && !move.willFinish) {
      score += 32;
    }

    // 4. Entering the inner ring
    if (move.fromStep < INNER_RING_START_STEP && move.toStep >= INNER_RING_START_STEP) {
      score += 24;
    }

    // 5. General forward progress (slight preference for advancing lead tokens)
    score += move.toStep * 1.1;

    // 6. Leaving home square (spreads tokens out cleanly)
    if (move.fromStep === 0) {
      score += 10;
    }

    // 7. Hard AI: Danger & safety evaluation
    if (difficulty === 'hard') {
      const fromCoord = getCoordForStep(player.seatIndex, move.fromStep);
      const currentDanger = estimateDangerAt(state, player.id, fromCoord);
      const nextDanger = estimateDangerAt(state, player.id, move.destination);

      // Escaping high danger is great; walking into danger with a high-progress token is bad
      score += currentDanger * (25 + move.fromStep * 1.5);
      score -= nextDanger * (22 + move.toStep * 1.8);

      // Avoid leaving a safe square unless capturing, finishing, or entering inner ring
      const fromIsSafe = isSafeSquare(fromCoord, state.rules.safeSquaresEnabled);
      if (fromIsSafe && move.fromStep > 0 && !move.willLandSafe && move.willCapture.length === 0) {
        score -= 14;
      }
    } else {
      // Medium AI: add slight variance so games feel natural
      score += rng() * 8;
    }

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}
