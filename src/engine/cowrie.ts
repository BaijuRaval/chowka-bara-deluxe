import { CowrieRoll } from './types';

/**
 * Beginner-friendly Chowka Bara cowrie shell scoring:
 * 0 open = 8 steps (Ashta / Bara — bonus throw)
 * 1 open = 1 step
 * 2 open = 2 steps
 * 3 open = 3 steps
 * 4 open = 4 steps (Chowka — bonus throw)
 */
export function scoreCowrieShells(shells: [boolean, boolean, boolean, boolean]): CowrieRoll {
  let openCount = 0;
  for (let i = 0; i < 4; i++) {
    if (shells[i]) openCount++;
  }

  let steps: number;
  let label: string;
  let isBonusRoll = false;

  switch (openCount) {
    case 0:
      steps = 8;
      label = 'Ashta (8)';
      isBonusRoll = true;
      break;
    case 4:
      steps = 4;
      label = 'Chowka (4)';
      isBonusRoll = true;
      break;
    case 1:
      steps = 1;
      label = '1 Step';
      break;
    case 2:
      steps = 2;
      label = '2 Steps';
      break;
    default:
      steps = 3;
      label = '3 Steps';
      break;
  }

  return {
    shells: [...shells] as [boolean, boolean, boolean, boolean],
    openCount,
    steps,
    label,
    isBonusRoll,
  };
}

/**
 * Roll 4 independent cowrie shells.
 * Accepts an optional RNG function () => [0, 1) for deterministic testing.
 */
export function throwCowrieShells(rng: () => number = Math.random): CowrieRoll {
  const shells: [boolean, boolean, boolean, boolean] = [
    rng() < 0.5,
    rng() < 0.5,
    rng() < 0.5,
    rng() < 0.5,
  ];
  return scoreCowrieShells(shells);
}
