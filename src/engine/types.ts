export type PlayerColor = 'ruby' | 'emerald' | 'royal' | 'gold';

export type AIDifficulty = 'easy' | 'medium' | 'hard';

export type GameMode = 'local' | 'ai' | 'practice';

export type ScreenName = 'title' | 'setup' | 'playing' | 'tutorial' | 'rules' | 'gameover';

export type TurnPhase =
  | 'AWAITING_THROW'
  | 'THROWING'
  | 'SELECTING_MOVE'
  | 'ANIMATING_MOVE'
  | 'GAME_OVER';

export interface Coord {
  row: number;
  col: number;
}

export interface ColorPalette {
  id: PlayerColor;
  label: string;
  primary: string;
  light: string;
  dark: string;
  glow: string;
  surface: string;
  border: string;
  emoji: string;
}

export const PLAYER_COLORS: Record<PlayerColor, ColorPalette> = {
  ruby: {
    id: 'ruby',
    label: 'Ruby Red',
    primary: '#E11D48',
    light: '#FB7185',
    dark: '#9F1239',
    glow: 'rgba(225, 29, 72, 0.55)',
    surface: 'rgba(225, 29, 72, 0.14)',
    border: 'rgba(251, 113, 133, 0.45)',
    emoji: '♦',
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald Green',
    primary: '#059669',
    light: '#34D399',
    dark: '#065F46',
    glow: 'rgba(5, 150, 105, 0.55)',
    surface: 'rgba(5, 150, 105, 0.14)',
    border: 'rgba(52, 211, 153, 0.45)',
    emoji: '♣',
  },
  royal: {
    id: 'royal',
    label: 'Royal Blue',
    primary: '#2563EB',
    light: '#60A5FA',
    dark: '#1E40AF',
    glow: 'rgba(37, 99, 235, 0.55)',
    surface: 'rgba(37, 99, 235, 0.14)',
    border: 'rgba(96, 165, 250, 0.45)',
    emoji: '♠',
  },
  gold: {
    id: 'gold',
    label: 'Golden Yellow',
    primary: '#D97706',
    light: '#FBBF24',
    dark: '#92400E',
    glow: 'rgba(245, 158, 11, 0.55)',
    surface: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(251, 191, 36, 0.45)',
    emoji: '★',
  },
};

export const COLOR_ORDER: PlayerColor[] = ['ruby', 'emerald', 'royal', 'gold'];

export interface RulesConfig {
  /** Require exact roll to enter the central finishing square (2,2). */
  exactFinish: boolean;
  /** Grant an extra throw when rolling 4 (Chowka) or 8 (Ashta). */
  extraTurnOnFourOrEight: boolean;
  /** Grant an extra throw upon capturing an opponent's token. */
  extraTurnOnCapture: boolean;
  /** Traditional variant: must capture at least 1 opponent token before entering inner 3x3 ring. */
  requireCaptureForInnerRing: boolean;
  /** The 4 starting squares + center square protect tokens from capture. */
  safeSquaresEnabled: boolean;
  /** Allow multiple friendly tokens to share a non-safe square. */
  allowFriendlyStacking: boolean;
  /** Cap consecutive bonus throws to avoid infinite loops (0 = unlimited). */
  maxConsecutiveBonusThrows: number;
}

export const DEFAULT_RULES: RulesConfig = {
  exactFinish: true,
  extraTurnOnFourOrEight: true,
  extraTurnOnCapture: true,
  requireCaptureForInnerRing: false,
  safeSquaresEnabled: true,
  allowFriendlyStacking: true,
  maxConsecutiveBonusThrows: 3,
};

export interface PlayerSetupConfig {
  name: string;
  color: PlayerColor;
  isAI: boolean;
  aiDifficulty: AIDifficulty;
  seatIndex?: number; // 0=Bottom, 1=Right, 2=Top, 3=Left
}

export interface TokenState {
  id: string;
  playerId: number;
  tokenIndex: number; // 0..3
  /** 0 = starting home square, 1..15 = outer ring, 16..23 = inner ring, 24 = center finish */
  stepIndex: number;
}

export interface PlayerState {
  id: number;
  seatIndex: number; // 0=Bottom, 1=Right, 2=Top, 3=Left
  name: string;
  color: PlayerColor;
  isAI: boolean;
  aiDifficulty: AIDifficulty;
  captures: number;
  tokens: TokenState[];
  hasFinished: boolean;
  finishOrder: number | null;
}

export interface CowrieRoll {
  shells: [boolean, boolean, boolean, boolean]; // true = open (slit up), false = closed (back up)
  openCount: number;
  steps: number;
  label: string;
  isBonusRoll: boolean;
}

export interface LegalMove {
  tokenId: string;
  fromStep: number;
  toStep: number;
  pathCoords: Coord[];
  destination: Coord;
  willCapture: TokenState[];
  willFinish: boolean;
  willLandSafe: boolean;
}

export interface MoveResult {
  movedTokenId: string;
  playerId: number;
  fromStep: number;
  toStep: number;
  pathCoords: Coord[];
  capturedTokens: TokenState[];
  tokenFinished: boolean;
  grantedExtraTurn: boolean;
  extraTurnReason: 'roll' | 'capture' | null;
  winnerId: number | null;
}

export interface HistoryEntry {
  id: number;
  turnNumber: number;
  playerId: number;
  playerName: string;
  playerColor: PlayerColor;
  message: string;
  kind: 'roll' | 'move' | 'capture' | 'finish' | 'pass' | 'win' | 'bonus';
}

export interface GameState {
  mode: GameMode;
  rules: RulesConfig;
  players: PlayerState[];
  currentPlayerIndex: number;
  phase: TurnPhase;
  lastRoll: CowrieRoll | null;
  legalMoves: LegalMove[];
  consecutiveBonusThrows: number;
  turnNumber: number;
  winnerId: number | null;
  history: HistoryEntry[];
  statusMessage: string;
}

export interface PlayerRanking {
  rank: number;
  player: PlayerState;
  finishedCount: number;
  totalProgress: number;
  captures: number;
}

export interface AppSettings {
  soundEnabled: boolean;
  musicEnabled: boolean;
  animationsEnabled: boolean;
  showPathHints: boolean;
  rules: RulesConfig;
}

export const DEFAULT_SETTINGS: AppSettings = {
  soundEnabled: true,
  musicEnabled: true,
  animationsEnabled: true,
  showPathHints: true,
  rules: { ...DEFAULT_RULES },
};

export interface GameHandle {
  state: {
    screen: ScreenName;
    score: number;
    lives: number;
    player: string;
    phase: TurnPhase;
    turnNumber: number;
    lastSteps: number | null;
    legalMoveCount: number;
    winnerId: number | null;
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startQuickMatch(): void;
  throwShells(): void;
  selectFirstLegalMove(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get<T>(key: string, defaultValue?: T): Promise<T>;
        set(key: string, value: unknown): Promise<void>;
        delete(key: string): Promise<void>;
        onAutoSave?(cb: () => Record<string, unknown>, opts?: { intervalMs?: number }): () => void;
      };
      gamepad?: {
        setControls?(config: unknown): void;
      };
    };
  }
}
