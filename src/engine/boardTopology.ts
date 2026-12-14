import { Coord } from './types';

export const BOARD_SIZE = 5;
export const FINISH_STEP_INDEX = 24;
export const INNER_RING_START_STEP = 16;

export const CENTER_COORD: Coord = { row: 2, col: 2 };

/**
 * The 4 traditional starting & safe squares at the outer edge midpoints:
 * Seat 0 (Bottom): (4, 2)
 * Seat 1 (Right):  (2, 4)
 * Seat 2 (Top):    (0, 2)
 * Seat 3 (Left):   (2, 0)
 */
export const SEAT_HOME_COORDS: readonly Coord[] = [
  { row: 4, col: 2 },
  { row: 2, col: 4 },
  { row: 0, col: 2 },
  { row: 2, col: 0 },
];

export const SAFE_COORDS: readonly Coord[] = [
  ...SEAT_HOME_COORDS,
  CENTER_COORD,
];

/**
 * Base 25-step path for Seat 0 (Bottom):
 * - Index 0: (4,2) Home Square (Safe)
 * - Indices 0..15: All 16 outer-ring squares in counter-clockwise order
 * - Indices 16..23: All 8 inner 3x3 ring squares in clockwise order, entering at (3,1)
 * - Index 24: (2,2) Central Finishing Square (Safe)
 */
const SEAT_0_PATH: readonly Coord[] = [
  // Outer ring (16 squares, counter-clockwise from bottom midpoint)
  { row: 4, col: 2 }, // 0  - Bottom Home (Safe)
  { row: 4, col: 3 }, // 1
  { row: 4, col: 4 }, // 2
  { row: 3, col: 4 }, // 3
  { row: 2, col: 4 }, // 4  - Right Home (Safe)
  { row: 1, col: 4 }, // 5
  { row: 0, col: 4 }, // 6
  { row: 0, col: 3 }, // 7
  { row: 0, col: 2 }, // 8  - Top Home (Safe)
  { row: 0, col: 1 }, // 9
  { row: 0, col: 0 }, // 10
  { row: 1, col: 0 }, // 11
  { row: 2, col: 0 }, // 12 - Left Home (Safe)
  { row: 3, col: 0 }, // 13
  { row: 4, col: 0 }, // 14
  { row: 4, col: 1 }, // 15 - Entry turn before inner ring
  // Inner 3x3 ring (8 squares, clockwise)
  { row: 3, col: 1 }, // 16
  { row: 2, col: 1 }, // 17
  { row: 1, col: 1 }, // 18
  { row: 1, col: 2 }, // 19
  { row: 1, col: 3 }, // 20
  { row: 2, col: 3 }, // 21
  { row: 3, col: 3 }, // 22
  { row: 3, col: 2 }, // 23
  // Center Finishing Square
  { row: 2, col: 2 }, // 24 - Center Finish (Safe)
];

/** Rotate a 5x5 grid coordinate 90 degrees counter-clockwise: (r, c) -> (4 - c, r). */
function rotateCCW90(coord: Coord): Coord {
  return { row: 4 - coord.col, col: coord.row };
}

function rotatePathCCW(path: readonly Coord[], times: number): Coord[] {
  return path.map((c) => {
    let cur = { ...c };
    for (let i = 0; i < times; i++) {
      cur = rotateCCW90(cur);
    }
    return cur;
  });
}

export const SEAT_PATHS: readonly (readonly Coord[])[] = [
  SEAT_0_PATH,
  rotatePathCCW(SEAT_0_PATH, 1),
  rotatePathCCW(SEAT_0_PATH, 2),
  rotatePathCCW(SEAT_0_PATH, 3),
];

export function coordsEqual(a: Coord, b: Coord): boolean {
  return a.row === b.row && a.col === b.col;
}

export function coordKey(c: Coord): string {
  return `${c.row},${c.col}`;
}

export function isCenterSquare(c: Coord): boolean {
  return c.row === CENTER_COORD.row && c.col === CENTER_COORD.col;
}

export function isHomeSquare(c: Coord): boolean {
  return SEAT_HOME_COORDS.some((h) => coordsEqual(h, c));
}

export function getHomeSeatAtCoord(c: Coord): number {
  return SEAT_HOME_COORDS.findIndex((h) => coordsEqual(h, c));
}

export function isSafeSquare(c: Coord, safeSquaresEnabled = true): boolean {
  if (isCenterSquare(c)) return true;
  if (!safeSquaresEnabled) return false;
  return isHomeSquare(c);
}

export function getCoordForStep(seatIndex: number, stepIndex: number): Coord {
  const path = SEAT_PATHS[seatIndex];
  const clamped = Math.max(0, Math.min(FINISH_STEP_INDEX, stepIndex));
  return path[clamped];
}

export function getPathSegment(seatIndex: number, fromStep: number, toStep: number): Coord[] {
  const path = SEAT_PATHS[seatIndex];
  const segment: Coord[] = [];
  for (let i = fromStep + 1; i <= toStep; i++) {
    segment.push(path[i]);
  }
  return segment;
}

/**
 * Return the backward step-by-step path from `fromStep - 1` down to `0` (home square)
 * along a seat's predefined movement path.
 */
export function getReturnPathSegment(seatIndex: number, fromStep: number): Coord[] {
  const path = SEAT_PATHS[seatIndex];
  const clampedStart = Math.max(0, Math.min(FINISH_STEP_INDEX, fromStep));
  const segment: Coord[] = [];
  for (let i = clampedStart - 1; i >= 0; i--) {
    segment.push(path[i]);
  }
  return segment;
}

/**
 * Choose balanced default seat indices for 2, 3, or 4 players.
 * 2 players sit directly opposite (Bottom=0, Top=2).
 * 3 players sit Bottom=0, Right=1, Top=2.
 * 4 players sit Bottom=0, Right=1, Top=2, Left=3.
 */
export function getDefaultSeatsForCount(playerCount: number): number[] {
  if (playerCount <= 2) return [0, 2];
  if (playerCount === 3) return [0, 1, 2];
  return [0, 1, 2, 3];
}
