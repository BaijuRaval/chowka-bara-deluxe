import { describe, it, expect } from 'vitest';
import {
  CENTER_COORD,
  coordsEqual,
  FINISH_STEP_INDEX,
  getCoordForStep,
  getReturnPathSegment,
  INNER_RING_START_STEP,
  isSafeSquare,
  SEAT_HOME_COORDS,
  SEAT_PATHS,
} from './boardTopology';
import { scoreCowrieShells, throwCowrieShells } from './cowrie';
import {
  applyCowrieRoll,
  computeLegalMoves,
  computeRankings,
  createInitialGameState,
  executeMove,
} from './gameEngine';
import { chooseAIMove } from './ai';
import { DEFAULT_RULES, PlayerSetupConfig } from './types';

const TWO_PLAYERS: PlayerSetupConfig[] = [
  { name: 'Aarav', color: 'ruby', isAI: false, aiDifficulty: 'medium' },
  { name: 'Diya', color: 'royal', isAI: true, aiDifficulty: 'hard' },
];

describe('Board Topology (5x5 Chowka Bara)', () => {
  it('defines 4 symmetrical 25-step paths covering every square once', () => {
    expect(SEAT_PATHS.length).toBe(4);
    for (let seat = 0; seat < 4; seat++) {
      const path = SEAT_PATHS[seat];
      expect(path.length).toBe(25);
      // Starts at seat home square
      expect(coordsEqual(path[0], SEAT_HOME_COORDS[seat])).toBe(true);
      // Ends at center finishing square (2,2)
      expect(coordsEqual(path[FINISH_STEP_INDEX], CENTER_COORD)).toBe(true);
      // All 25 coordinates are unique
      const unique = new Set(path.map((c) => `${c.row},${c.col}`));
      expect(unique.size).toBe(25);
      // Every consecutive step is orthogonally adjacent (Manhattan distance = 1)
      for (let i = 0; i < 24; i++) {
        const dist =
          Math.abs(path[i + 1].row - path[i].row) +
          Math.abs(path[i + 1].col - path[i].col);
        expect(dist).toBe(1);
      }
    }
  });

  it('marks the 4 starting squares and center square as safe zones', () => {
    expect(isSafeSquare({ row: 4, col: 2 })).toBe(true);
    expect(isSafeSquare({ row: 2, col: 4 })).toBe(true);
    expect(isSafeSquare({ row: 0, col: 2 })).toBe(true);
    expect(isSafeSquare({ row: 2, col: 0 })).toBe(true);
    expect(isSafeSquare({ row: 2, col: 2 })).toBe(true);
    expect(isSafeSquare({ row: 4, col: 3 })).toBe(false);
    expect(isSafeSquare({ row: 1, col: 1 })).toBe(false);
  });

  it('computes backward step-by-step return paths from any step down to home (step 0)', () => {
    for (let seat = 0; seat < 4; seat++) {
      expect(getReturnPathSegment(seat, 0)).toEqual([]);

      // Test returning from deep in the inner ring (step 20) back through outer ring to home (step 0)
      const fromStep = 20;
      const returnPath = getReturnPathSegment(seat, fromStep);
      expect(returnPath.length).toBe(fromStep);
      expect(coordsEqual(returnPath[returnPath.length - 1], SEAT_HOME_COORDS[seat])).toBe(true);

      let prev = getCoordForStep(seat, fromStep);
      for (let i = 0; i < returnPath.length; i++) {
        const expected = getCoordForStep(seat, fromStep - 1 - i);
        expect(coordsEqual(returnPath[i], expected)).toBe(true);
        const manhattan = Math.abs(returnPath[i].row - prev.row) + Math.abs(returnPath[i].col - prev.col);
        expect(manhattan).toBe(1);
        prev = returnPath[i];
      }
    }
  });
});

describe('Cowrie Shell Scoring', () => {
  it('scores 0 open = 8 (Ashta), 1=1, 2=2, 3=3, 4=4 (Chowka)', () => {
    const r0 = scoreCowrieShells([false, false, false, false]);
    expect(r0.steps).toBe(8);
    expect(r0.isBonusRoll).toBe(true);

    const r1 = scoreCowrieShells([true, false, false, false]);
    expect(r1.steps).toBe(1);
    expect(r1.isBonusRoll).toBe(false);

    const r2 = scoreCowrieShells([true, true, false, false]);
    expect(r2.steps).toBe(2);
    expect(r2.isBonusRoll).toBe(false);

    const r3 = scoreCowrieShells([true, true, true, false]);
    expect(r3.steps).toBe(3);
    expect(r3.isBonusRoll).toBe(false);

    const r4 = scoreCowrieShells([true, true, true, true]);
    expect(r4.steps).toBe(4);
    expect(r4.isBonusRoll).toBe(true);
  });

  it('supports deterministic RNG injection', () => {
    const rollAllClosed = throwCowrieShells(() => 0.9);
    expect(rollAllClosed.steps).toBe(8);
    const rollAllOpen = throwCowrieShells(() => 0.1);
    expect(rollAllOpen.steps).toBe(4);
  });
});

describe('Game Engine: Movement, Captures, Safe Zones & Victory', () => {
  it('prevents double-throws and illegal token moves', () => {
    let state = createInitialGameState(TWO_PLAYERS, 'local');
    const roll2 = scoreCowrieShells([true, true, false, false]);
    const rolled = applyCowrieRoll(state, roll2);
    state = rolled.state;

    // Cannot throw again while selecting a move
    expect(() => applyCowrieRoll(state, roll2)).toThrow();
    // Cannot move an opponent's token
    expect(() => executeMove(state, 'p1_t0')).toThrow();

    const moved = executeMove(state, 'p0_t0');
    expect(moved.state.players[0].tokens[0].stepIndex).toBe(2);
    expect(moved.state.currentPlayerIndex).toBe(1);
    expect(moved.state.phase).toBe('AWAITING_THROW');
  });

  it('grants an extra turn on rolling 4 (Chowka) or 8 (Ashta)', () => {
    const state = createInitialGameState(TWO_PLAYERS, 'local');
    const roll4 = scoreCowrieShells([true, true, true, true]);
    const { state: afterRoll } = applyCowrieRoll(state, roll4);
    const { state: afterMove, result } = executeMove(afterRoll, 'p0_t0');

    expect(result.grantedExtraTurn).toBe(true);
    expect(result.extraTurnReason).toBe('roll');
    expect(afterMove.currentPlayerIndex).toBe(0);
    expect(afterMove.phase).toBe('AWAITING_THROW');
  });

  it('captures opponent token on non-safe square and returns it to step 0', () => {
    const state = createInitialGameState(TWO_PLAYERS, 'local');
    // Seat 0 step 2 is (4,4). Seat 2 (Top) step 10 is also (4,4)!
    // Verify both seats meet at (4,4)
    expect(coordsEqual(getCoordForStep(0, 2), getCoordForStep(2, 10))).toBe(true);
    expect(isSafeSquare(getCoordForStep(0, 2))).toBe(false);

    // Place Player 1 (Seat 2) token at step 10 => (4,4)
    state.players[1].tokens[0].stepIndex = 10;

    const roll2 = scoreCowrieShells([true, true, false, false]);
    const { state: afterRoll } = applyCowrieRoll(state, roll2);
    const { state: afterMove, result } = executeMove(afterRoll, 'p0_t0');

    expect(result.capturedTokens.length).toBe(1);
    expect(result.capturedTokens[0].id).toBe('p1_t0');
    expect(afterMove.players[1].tokens[0].stepIndex).toBe(0);
    expect(afterMove.players[0].captures).toBe(1);
    // Capture grants extra turn by default
    expect(result.grantedExtraTurn).toBe(true);
    expect(result.extraTurnReason).toBe('capture');
    expect(afterMove.currentPlayerIndex).toBe(0);
  });

  it('protects tokens on safe squares from capture', () => {
    const state = createInitialGameState(TWO_PLAYERS, 'local');
    // Seat 0 step 8 is (0,2), which is Seat 2's home safe square (step 0)
    expect(coordsEqual(getCoordForStep(0, 8), getCoordForStep(2, 0))).toBe(true);
    expect(isSafeSquare(getCoordForStep(0, 8))).toBe(true);

    const roll8 = scoreCowrieShells([false, false, false, false]);
    const { state: afterRoll } = applyCowrieRoll(state, roll8);
    const { state: afterMove, result } = executeMove(afterRoll, 'p0_t0');

    expect(result.capturedTokens.length).toBe(0);
    expect(afterMove.players[0].captures).toBe(0);
    // Opponent tokens still safely at step 0
    expect(afterMove.players[1].tokens[0].stepIndex).toBe(0);
  });

  it('enforces exact roll to finish when exactFinish is true and auto-passes if no legal move', () => {
    const state = createInitialGameState(TWO_PLAYERS, 'local', {
      ...DEFAULT_RULES,
      exactFinish: true,
    });
    // Put all 4 of Player 0's tokens at step 23 (1 step from finish)
    state.players[0].tokens.forEach((t) => {
      t.stepIndex = 23;
    });

    const roll3 = scoreCowrieShells([true, true, true, false]);
    const legal = computeLegalMoves(state, 3);
    expect(legal.length).toBe(0);

    const { state: afterRoll, hasLegalMoves } = applyCowrieRoll(state, roll3);
    expect(hasLegalMoves).toBe(false);
    expect(afterRoll.currentPlayerIndex).toBe(1);
    expect(afterRoll.phase).toBe('AWAITING_THROW');
  });

  it('enforces inner ring capture gate when requireCaptureForInnerRing is true', () => {
    const state = createInitialGameState(TWO_PLAYERS, 'local', {
      ...DEFAULT_RULES,
      requireCaptureForInnerRing: true,
    });
    state.players[0].tokens.forEach((t) => {
      t.stepIndex = INNER_RING_START_STEP - 1; // step 15
    });

    // With 0 captures, cannot enter step 16
    expect(computeLegalMoves(state, 1).length).toBe(0);

    // With 1 capture, can enter step 16
    state.players[0].captures = 1;
    expect(computeLegalMoves(state, 1).length).toBe(4);
  });

  it('detects victory when all 4 tokens reach center (step 24)', () => {
    const state = createInitialGameState(TWO_PLAYERS, 'local');
    state.players[0].tokens[0].stepIndex = 24;
    state.players[0].tokens[1].stepIndex = 24;
    state.players[0].tokens[2].stepIndex = 24;
    state.players[0].tokens[3].stepIndex = 22;

    const roll2 = scoreCowrieShells([true, true, false, false]);
    const { state: afterRoll } = applyCowrieRoll(state, roll2);
    const { state: afterMove, result } = executeMove(afterRoll, 'p0_t3');

    expect(result.tokenFinished).toBe(true);
    expect(result.winnerId).toBe(0);
    expect(afterMove.phase).toBe('GAME_OVER');
    expect(afterMove.winnerId).toBe(0);

    const rankings = computeRankings(afterMove);
    expect(rankings[0].player.id).toBe(0);
    expect(rankings[0].finishedCount).toBe(4);
  });

  it('Hard AI prioritizes finishing and capturing moves', () => {
    const state = createInitialGameState(TWO_PLAYERS, 'ai');
    state.players[0].tokens[0].stepIndex = 0;
    state.players[0].tokens[1].stepIndex = 22; // 2 steps from finish!
    const roll2 = scoreCowrieShells([true, true, false, false]);
    const { state: afterRoll } = applyCowrieRoll(state, roll2);
    const chosen = chooseAIMove(afterRoll, 'hard', () => 0.5);
    expect(chosen?.tokenId).toBe('p0_t1');
    expect(chosen?.willFinish).toBe(true);
  });
});
