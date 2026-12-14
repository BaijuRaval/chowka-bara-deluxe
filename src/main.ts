import './ui/styles.css';
import {
  AppSettings,
  DEFAULT_SETTINGS,
  GameMode,
  GameState,
  PLAYER_COLORS,
  PlayerSetupConfig,
  ScreenName,
} from './engine/types';
import { FINISH_STEP_INDEX, getCoordForStep } from './engine/boardTopology';
import {
  applyCowrieRoll,
  computeRankings,
  createInitialGameState,
  executeMove,
  getCurrentPlayer,
} from './engine/gameEngine';
import { chooseAIMove } from './engine/ai';
import { throwCowrieShells } from './engine/cowrie';
import { soundManager } from './audio/soundManager';
import {
  DEFAULT_STATS,
  LifetimeStats,
  loadSettings,
  loadStats,
  saveSettings,
  saveStats,
  vibrate,
} from './platform';
import { BoardView } from './ui/boardView';
import { CowrieTray } from './ui/cowrieTray';
import { ParticleSystem } from './ui/particles';
import { SetupView } from './ui/setupView';
import { TutorialView } from './ui/tutorialView';
import { RulesModal } from './ui/rulesModal';

class ChowkaBaraApp {
  private screen: ScreenName = 'title';
  private previousScreen: ScreenName = 'title';
  private settings: AppSettings = structuredClone(DEFAULT_SETTINGS);
  private stats: LifetimeStats = { ...DEFAULT_STATS };
  private gameState: GameState | null = null;
  private lastSetup: { players: PlayerSetupConfig[]; mode: GameMode } = {
    players: [
      { name: 'Aarav', color: 'ruby', isAI: false, aiDifficulty: 'medium' },
      { name: 'AI • Diya', color: 'royal', isAI: true, aiDifficulty: 'medium' },
    ],
    mode: 'ai',
  };

  private paused = false;
  private isBusy = false;
  private matchGeneration = 0;
  private aiTimer: number | null = null;
  private toastTimer: number | null = null;

  private particles!: ParticleSystem;
  private titleBoard!: BoardView;
  private playBoard!: BoardView;
  private cowrieTray!: CowrieTray;
  private setupView!: SetupView;
  private tutorialView!: TutorialView;
  private rulesModal!: RulesModal;

  // DOM refs
  private screenEls!: Record<ScreenName, HTMLElement>;
  private pauseModalEl!: HTMLElement;
  private playersListEl!: HTMLElement;
  private turnPillEl!: HTMLElement;
  private shellCaptionEl!: HTMLElement;
  private throwBtnEl!: HTMLButtonElement;
  private soundToggleEl!: HTMLButtonElement;
  private musicToggleEl!: HTMLButtonElement;
  private toastEl!: HTMLElement;
  private statsStripEl!: HTMLElement;
  private resultContainerEl!: HTMLElement;

  public async init(): Promise<void> {
    this.buildShell();
    this.registerWindowHandle();
    this.bindGlobalInput();
    this.setupBackButton();

    // Render live title backdrop immediately without waiting on async storage
    this.titleBoard.renderPreviewBoard();
    this.showScreen('title');

    // Hydrate saved settings & lifetime stats asynchronously
    const [loadedSettings, loadedStats] = await Promise.all([loadSettings(), loadStats()]);
    this.settings = loadedSettings;
    this.stats = loadedStats;
    this.applySettings();
    this.renderTitleStats();
  }

  private buildShell(): void {
    const root = document.getElementById('app');
    if (!root) throw new Error('#app container missing');

    root.innerHTML = `
      <div class="cb-bg-ornament"></div>
      <canvas id="cb-particle-canvas"></canvas>
      <div class="cb-toast" id="cb-toast" role="status" aria-live="polite"></div>

      <!-- TITLE / HOME SCREEN -->
      <section class="cb-screen active" id="screen-title">
        <div class="cb-title-backdrop" id="cb-title-board-host"></div>
        <div class="cb-title-card">
          <div class="cb-crest-badge">✦ Traditional 5×5 Indian Strategy ✦</div>
          <h1 class="cb-logo-title">CHOWKA BARA</h1>
          <p class="cb-tagline">An ancient game. A timeless battle.</p>
          <div class="cb-jewel-row">
            <span class="cb-jewel-dot" style="background:#E11D48" title="Ruby Red"></span>
            <span class="cb-jewel-dot" style="background:#059669" title="Emerald Green"></span>
            <span class="cb-jewel-dot" style="background:#2563EB" title="Royal Blue"></span>
            <span class="cb-jewel-dot" style="background:#D97706" title="Golden Yellow"></span>
          </div>
          <div class="cb-title-actions">
            <button class="cb-btn cb-btn-gold cb-btn-lg" id="btn-play-now">Play Now</button>
            <button class="cb-btn cb-btn-secondary" id="btn-custom-setup">Match Setup (2–4 Players / AI)</button>
            <div class="cb-title-subactions">
              <button class="cb-btn cb-btn-ghost" id="btn-open-tutorial">How to Play</button>
              <button class="cb-btn cb-btn-ghost" id="btn-open-rules">Rules &amp; Settings</button>
            </div>
          </div>
          <div class="cb-stats-strip" id="cb-stats-strip"></div>
        </div>
      </section>

      <!-- PLAYER SETUP SCREEN -->
      <section class="cb-screen cb-modal-overlay" id="screen-setup"></section>

      <!-- INTERACTIVE TUTORIAL SCREEN -->
      <section class="cb-screen cb-modal-overlay" id="screen-tutorial"></section>

      <!-- RULES & SETTINGS SCREEN -->
      <section class="cb-screen cb-modal-overlay" id="screen-rules"></section>

      <!-- MAIN GAMEPLAY SCREEN -->
      <section class="cb-screen" id="screen-gameplay">
        <header class="cb-topbar">
          <div class="cb-topbar-brand">
            <span class="cb-topbar-title">CHOWKA BARA</span>
            <div class="cb-turn-pill" id="cb-turn-pill">
              <span class="cb-turn-dot"></span>
              <span>Ready</span>
            </div>
          </div>
          <div class="cb-topbar-controls">
            <button class="cb-btn-icon" id="btn-toggle-sound" title="Toggle Sound Effects" aria-label="Toggle Sound Effects">🔊</button>
            <button class="cb-btn-icon" id="btn-toggle-music" title="Toggle Background Music" aria-label="Toggle Background Music">🎵</button>
            <button class="cb-btn-icon" id="btn-game-help" title="How to Play" aria-label="How to Play">?</button>
            <button class="cb-btn-icon" id="btn-game-pause" title="Pause &amp; Menu" aria-label="Pause Menu">☰</button>
          </div>
        </header>

        <main class="cb-arena">
          <div class="cb-players-grid" id="cb-players-list"></div>

          <div class="cb-board-stage">
            <div class="cb-board-wrap" id="cb-play-board-host"></div>
          </div>

          <div class="cb-shells-dock">
            <button class="cb-shells-trigger" id="btn-throw-shells" type="button" aria-label="Throw Cowrie Shells">
              <div id="cb-cowrie-tray-host"></div>
              <span class="cb-shell-caption" id="cb-shell-caption">Throw Shells</span>
            </button>
          </div>
        </main>
      </section>

      <!-- GAME RESULT SCREEN -->
      <section class="cb-screen cb-modal-overlay" id="screen-gameover"></section>

      <!-- PAUSE OVERLAY -->
      <div class="cb-screen cb-modal-overlay" id="cb-pause-modal">
        <div class="cb-modal-card" style="max-width:380px; text-align:center;">
          <span class="cb-pill-gold" style="margin:0 auto 4px">Match Paused</span>
          <h2 class="cb-heading">CHOWKA BARA</h2>
          <div style="display:flex; flex-direction:column; gap:10px; margin-top:8px;">
            <button class="cb-btn cb-btn-gold" id="btn-resume-game">Resume Match</button>
            <button class="cb-btn cb-btn-secondary" id="btn-pause-rules">Rules &amp; Settings</button>
            <button class="cb-btn cb-btn-secondary" id="btn-pause-restart">Restart Match</button>
            <button class="cb-btn cb-btn-ghost" id="btn-pause-home">Return to Home</button>
          </div>
        </div>
      </div>
    `;

    this.particles = new ParticleSystem(
      document.getElementById('cb-particle-canvas') as HTMLCanvasElement
    );

    this.screenEls = {
      title: document.getElementById('screen-title') as HTMLElement,
      setup: document.getElementById('screen-setup') as HTMLElement,
      playing: document.getElementById('screen-gameplay') as HTMLElement,
      tutorial: document.getElementById('screen-tutorial') as HTMLElement,
      rules: document.getElementById('screen-rules') as HTMLElement,
      gameover: document.getElementById('screen-gameover') as HTMLElement,
    };

    this.pauseModalEl = document.getElementById('cb-pause-modal') as HTMLElement;
    this.playersListEl = document.getElementById('cb-players-list') as HTMLElement;
    this.turnPillEl = document.getElementById('cb-turn-pill') as HTMLElement;
    this.shellCaptionEl = document.getElementById('cb-shell-caption') as HTMLElement;
    this.throwBtnEl = document.getElementById('btn-throw-shells') as HTMLButtonElement;
    this.soundToggleEl = document.getElementById('btn-toggle-sound') as HTMLButtonElement;
    this.musicToggleEl = document.getElementById('btn-toggle-music') as HTMLButtonElement;
    this.toastEl = document.getElementById('cb-toast') as HTMLElement;
    this.statsStripEl = document.getElementById('cb-stats-strip') as HTMLElement;
    this.resultContainerEl = document.getElementById('screen-gameover') as HTMLElement;

    this.titleBoard = new BoardView(
      document.getElementById('cb-title-board-host') as HTMLElement,
      { onTokenSelect: () => {} }
    );

    this.playBoard = new BoardView(
      document.getElementById('cb-play-board-host') as HTMLElement,
      {
        onTokenSelect: (tokenId) => {
          void this.handleTokenSelect(tokenId);
        },
      }
    );

    this.cowrieTray = new CowrieTray(
      document.getElementById('cb-cowrie-tray-host') as HTMLElement
    );

    this.setupView = new SetupView(this.screenEls.setup, {
      onBack: () => this.showScreen('title'),
      onStart: (players, mode) => this.startMatch(players, mode),
    });

    this.tutorialView = new TutorialView(this.screenEls.tutorial, {
      onBack: () => this.showScreen(this.previousScreen === 'playing' ? 'playing' : 'title'),
      onStartPractice: () => {
        this.startMatch(
          [
            { name: 'You', color: 'ruby', isAI: false, aiDifficulty: 'easy' },
            { name: 'Practice Guide', color: 'emerald', isAI: true, aiDifficulty: 'easy' },
          ],
          'practice'
        );
      },
    });

    this.rulesModal = new RulesModal(this.screenEls.rules, this.settings, {
      onClose: () => this.showScreen(this.previousScreen === 'playing' ? 'playing' : 'title'),
      onChange: (next) => {
        this.settings = next;
        this.applySettings();
        void saveSettings(this.settings);
      },
    });

    // Wire Title Screen buttons
    document.getElementById('btn-play-now')?.addEventListener('click', () => {
      soundManager.unlock();
      soundManager.playClick();
      this.startMatch(this.lastSetup.players, this.lastSetup.mode);
    });

    document.getElementById('btn-custom-setup')?.addEventListener('click', () => {
      soundManager.unlock();
      soundManager.playClick();
      this.setupView.open();
      this.showScreen('setup');
    });

    document.getElementById('btn-open-tutorial')?.addEventListener('click', () => {
      soundManager.unlock();
      soundManager.playClick();
      this.previousScreen = 'title';
      this.tutorialView.open(0);
      this.showScreen('tutorial');
    });

    document.getElementById('btn-open-rules')?.addEventListener('click', () => {
      soundManager.unlock();
      soundManager.playClick();
      this.previousScreen = 'title';
      this.rulesModal.open(this.settings);
      this.showScreen('rules');
    });

    // Wire Gameplay Controls
    this.throwBtnEl.addEventListener('click', () => {
      soundManager.unlock();
      void this.handleThrowClick();
    });

    this.soundToggleEl.addEventListener('click', () => {
      soundManager.unlock();
      this.settings.soundEnabled = !this.settings.soundEnabled;
      this.applySettings();
      void saveSettings(this.settings);
      if (this.settings.soundEnabled) soundManager.playClick();
    });

    this.musicToggleEl.addEventListener('click', () => {
      soundManager.unlock();
      this.settings.musicEnabled = !this.settings.musicEnabled;
      this.applySettings();
      void saveSettings(this.settings);
      soundManager.playClick();
    });

    document.getElementById('btn-game-help')?.addEventListener('click', () => {
      soundManager.playClick();
      this.previousScreen = 'playing';
      this.tutorialView.open(0);
      this.showScreen('tutorial');
    });

    document.getElementById('btn-game-pause')?.addEventListener('click', () => {
      soundManager.playClick();
      this.setPaused(true);
    });

    // Wire Pause Modal buttons
    document.getElementById('btn-resume-game')?.addEventListener('click', () => {
      soundManager.playClick();
      this.setPaused(false);
    });

    document.getElementById('btn-pause-rules')?.addEventListener('click', () => {
      soundManager.playClick();
      this.setPaused(false);
      this.previousScreen = 'playing';
      this.rulesModal.open(this.settings);
      this.showScreen('rules');
    });

    document.getElementById('btn-pause-restart')?.addEventListener('click', () => {
      soundManager.playClick();
      this.setPaused(false);
      this.startMatch(this.lastSetup.players, this.lastSetup.mode);
    });

    document.getElementById('btn-pause-home')?.addEventListener('click', () => {
      soundManager.playClick();
      this.setPaused(false);
      this.matchGeneration += 1;
      this.isBusy = false;
      this.clearAITimer();
      this.playBoard.cancelAnimations();
      this.showScreen('title');
      this.renderTitleStats();
    });
  }

  private bindGlobalInput(): void {
    // Unlock audio on first pointer interaction anywhere
    const unlockOnce = () => {
      soundManager.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });

    // Keyboard shortcuts for desktop accessibility
    window.addEventListener('keydown', (e) => {
      if (this.screen !== 'playing' || this.paused || !this.gameState) return;
      if (
        e.code === 'Space' ||
        e.code === 'Enter' ||
        e.code === 'ArrowRight' ||
        e.code === 'KeyD'
      ) {
        if (this.gameState.phase === 'AWAITING_THROW' && !getCurrentPlayer(this.gameState).isAI) {
          e.preventDefault();
          void this.handleThrowClick();
        } else if (
          this.gameState.phase === 'SELECTING_MOVE' &&
          !getCurrentPlayer(this.gameState).isAI &&
          this.gameState.legalMoves.length > 0
        ) {
          e.preventDefault();
          void this.handleTokenSelect(this.gameState.legalMoves[0].tokenId);
        }
      } else if (e.key >= '1' && e.key <= '4') {
        if (this.gameState.phase === 'SELECTING_MOVE' && !getCurrentPlayer(this.gameState).isAI) {
          const idx = Number(e.key) - 1;
          const player = getCurrentPlayer(this.gameState);
          const tokenId = `p${player.id}_t${idx}`;
          if (this.gameState.legalMoves.some((m) => m.tokenId === tokenId)) {
            void this.handleTokenSelect(tokenId);
          }
        }
      } else if (e.code === 'Escape') {
        this.setPaused(!this.paused);
      }
    });
  }

  private applySettings(): void {
    soundManager.setSoundEnabled(this.settings.soundEnabled);
    soundManager.setMusicEnabled(false);
    this.particles.setEnabled(this.settings.animationsEnabled);
    this.cowrieTray.setAnimationsEnabled(this.settings.animationsEnabled);
    this.playBoard.setOptions({
      showPathHints: this.settings.showPathHints,
      animationsEnabled: this.settings.animationsEnabled,
    });

    this.soundToggleEl.textContent = this.settings.soundEnabled ? '🔊' : '🔇';
    this.musicToggleEl.textContent = this.settings.musicEnabled ? '🎵' : '🔕';
    this.soundToggleEl.style.opacity = this.settings.soundEnabled ? '1' : '0.55';
    this.musicToggleEl.style.opacity = this.settings.musicEnabled ? '1' : '0.55';

    // Update live match rules if a game is active without interrupting an in-flight board animation
    if (this.gameState) {
      this.gameState = {
        ...this.gameState,
        rules: { ...this.settings.rules },
      };
      if (this.gameState.phase !== 'ANIMATING_MOVE') {
        this.renderGameplay();
      }
    }
  }

  private renderTitleStats(): void {
    this.statsStripEl.innerHTML = `
      <span>Matches: <strong>${this.stats.matchesPlayed}</strong></span>
      <span>Wins: <strong>${this.stats.matchesWon}</strong></span>
      <span>Captures: <strong>${this.stats.totalCaptures}</strong></span>
    `;
  }

  private showScreen(name: ScreenName): void {
    this.screen = name;
    if (name !== 'title' && (history.state as { root?: boolean } | null)?.root) {
      history.pushState({ app: true }, '');
    }
    for (const [key, el] of Object.entries(this.screenEls)) {
      el.classList.toggle('active', key === name);
    }
    this.syncWindowHandle();
  }

  private setupBackButton(): void {
    history.replaceState({ root: true }, '');
    window.addEventListener('popstate', () => {
      if (this.screen === 'title') return;
      if (this.screen === 'playing') {
        this.setPaused(!this.paused);
        history.pushState({ app: true }, '');
        return;
      }
      if (this.screen === 'tutorial' || this.screen === 'rules') {
        this.showScreen(this.previousScreen === 'playing' ? 'playing' : 'title');
        return;
      }
      this.showScreen('title');
    });
  }

  private setPaused(paused: boolean): void {
    this.paused = paused;
    this.pauseModalEl.classList.toggle('active', paused);
    if (!paused) {
      this.maybeScheduleAI();
    } else {
      this.clearAITimer();
    }
  }

  private clearAITimer(): void {
    if (this.aiTimer !== null) {
      window.clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
  }

  private showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('show');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, 2200);
  }

  public startMatch(players: PlayerSetupConfig[], mode: GameMode): void {
    this.matchGeneration += 1;
    this.clearAITimer();
    this.playBoard.cancelAnimations();
    this.isBusy = false;
    this.paused = false;
    this.pauseModalEl.classList.remove('active');
    this.lastSetup = { players: structuredClone(players), mode };

    const rules =
      mode === 'practice'
        ? { ...this.settings.rules, requireCaptureForInnerRing: false }
        : { ...this.settings.rules };

    this.gameState = createInitialGameState(players, mode, rules);
    this.stats.matchesPlayed += 1;
    void saveStats(this.stats);

    this.showScreen('playing');
    this.renderGameplay();
    this.maybeScheduleAI();
  }

  private renderGameplay(): void {
    if (!this.gameState) return;
    const state = this.gameState;
    const activePlayer = getCurrentPlayer(state);
    const activePal = PLAYER_COLORS[activePlayer.color];

    // Update top turn pill
    this.turnPillEl.innerHTML = `
      <span class="cb-turn-dot" style="background:${activePal.primary}; box-shadow:0 0 8px ${activePal.primary}"></span>
      <span>${state.statusMessage}</span>
    `;

    // Update Top 2x2 Player Status Cards
    this.playersListEl.innerHTML = state.players
      .map((p, idx) => {
        const pal = PLAYER_COLORS[p.color];
        const isCurrent = idx === state.currentPlayerIndex && state.phase !== 'GAME_OVER';
        const finishedCount = p.tokens.filter((t) => t.stepIndex >= FINISH_STEP_INDEX).length;
        return `
          <div class="cb-player-card ${isCurrent ? 'active' : ''}"
               style="--p-color:${pal.primary}; --p-surface:${pal.surface}; --p-glow:${pal.glow}">
            <div class="cb-avatar-chip" style="background:${pal.primary}">${pal.emoji}</div>
            <div class="cb-player-info">
              <div class="cb-player-name-row">
                <span class="cb-player-name">${p.name}</span>
                ${isCurrent ? '<span class="cb-pill-gold" style="margin:0; padding:1px 6px; font-size:10px">TURN</span>' : ''}
              </div>
              <div class="cb-player-meta">
                <div class="cb-pips" title="${finishedCount} of 4 tokens finished">
                  ${[0, 1, 2, 3]
                    .map((i) => `<span class="cb-pip ${i < finishedCount ? 'done' : ''}"></span>`)
                    .join('')}
                </div>
                <span>⚔ ${p.captures}</span>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    // Update Board
    this.playBoard.render(state);

    // Update Centered Cowrie Shells trigger state
    const canHumanThrow =
      state.phase === 'AWAITING_THROW' && !activePlayer.isAI && !this.isBusy && !this.paused;
    this.throwBtnEl.disabled = !canHumanThrow;
    this.throwBtnEl.classList.toggle('cb-shells-ready', canHumanThrow);

    if (state.phase === 'THROWING') {
      this.shellCaptionEl.textContent = 'Throwing…';
    } else if (activePlayer.isAI && state.phase !== 'GAME_OVER') {
      this.shellCaptionEl.textContent =
        state.phase === 'SELECTING_MOVE' && state.lastRoll
          ? `${activePlayer.name}: ${state.lastRoll.label}`
          : `${activePlayer.name}'s Turn`;
    } else if (state.phase === 'SELECTING_MOVE' && state.lastRoll) {
      this.shellCaptionEl.textContent = `${state.lastRoll.label}${
        state.lastRoll.isBonusRoll ? ' ★' : ''
      } • Move a Token`;
    } else {
      this.shellCaptionEl.textContent = 'Throw Shells';
    }

    this.syncWindowHandle();
  }

  public async handleThrowClick(): Promise<void> {
    if (!this.gameState || this.isBusy || this.paused) return;
    if (this.gameState.phase !== 'AWAITING_THROW') return;

    const gen = this.matchGeneration;
    this.clearAITimer();
    this.isBusy = true;
    this.gameState = { ...this.gameState, phase: 'THROWING' };
    this.renderGameplay();

    const roll = throwCowrieShells();
    this.stats.totalRolls += 1;

    soundManager.playShellThrow();
    vibrate(15);
    await this.cowrieTray.animateThrow(roll);

    if (gen !== this.matchGeneration || !this.gameState) {
      this.isBusy = false;
      return;
    }

    const { state: nextState, hasLegalMoves } = applyCowrieRoll(this.gameState, roll);
    this.gameState = nextState;

    if (roll.isBonusRoll) {
      soundManager.playExtraTurn();
    }

    if (!hasLegalMoves) {
      this.showToast(`Rolled ${roll.steps} — No legal moves! Turn passed.`);
      this.isBusy = false;
      this.renderGameplay();
      this.maybeScheduleAI();
      return;
    }

    this.isBusy = false;
    this.renderGameplay();

    // Auto-execute if only 1 distinct movable position? Let player click for clarity,
    // except AI handles its own move via maybeScheduleAI.
    this.maybeScheduleAI();
  }

  public async handleTokenSelect(tokenId: string): Promise<void> {
    if (!this.gameState || this.isBusy || this.paused) return;
    if (this.gameState.phase !== 'SELECTING_MOVE') return;
    if (!this.gameState.legalMoves.some((m) => m.tokenId === tokenId)) return;

    const gen = this.matchGeneration;
    this.clearAITimer();
    this.isBusy = true;
    this.gameState = { ...this.gameState, phase: 'ANIMATING_MOVE' };
    this.syncWindowHandle();
    const { state: nextState, result } = executeMove(this.gameState, tokenId);

    const destCoord =
      result.pathCoords[result.pathCoords.length - 1] ??
      getCoordForStep(nextState.players[result.playerId].seatIndex, result.toStep);
    const moverPal = PLAYER_COLORS[nextState.players[result.playerId].color];
    let captureHandled = false;

    const triggerCaptureFeedback = () => {
      if (captureHandled || gen !== this.matchGeneration) return;
      captureHandled = true;
      const screenPt = this.playBoard.getCellScreenPosition(destCoord);
      soundManager.playCapture();
      vibrate([25, 30, 35]);
      this.particles.burstAt(screenPt.x, screenPt.y, [moverPal.primary, '#F59E0B', '#FAF3E0'], 30);
      this.showToast(`Captured! +1 Extra Throw!`);
      this.stats.totalCaptures += result.capturedTokens.length;
    };

    // Animate hop-by-hop along pathCoords, and step any captured tokens backward along their path to home
    await this.playBoard.animateMove(
      result,
      (stepIdx) => {
        soundManager.playTokenHop(stepIdx);
      },
      result.capturedTokens.length > 0 ? triggerCaptureFeedback : undefined,
      (stepIdx, totalSteps) => {
        soundManager.playCaptureRetreatTick(stepIdx, totalSteps);
      }
    );

    if (gen !== this.matchGeneration) {
      return;
    }

    this.gameState = nextState;

    // Trigger feedback for capture (fallback if animations disabled), finish, or bonus throw
    const screenPt = this.playBoard.getCellScreenPosition(destCoord);
    if (result.capturedTokens.length > 0) {
      triggerCaptureFeedback();
    } else if (result.tokenFinished) {
      soundManager.playTokenFinish();
      vibrate([20, 20, 30]);
      this.particles.burstAt(screenPt.x, screenPt.y, ['#F59E0B', '#FDE68A', moverPal.light], 34);
      this.showToast(`Token reached the Golden Lotus!`);
    } else if (result.grantedExtraTurn) {
      this.showToast(`Bonus Throw! Roll again!`);
    }

    this.isBusy = false;
    this.renderGameplay();

    if (nextState.phase === 'GAME_OVER' && nextState.winnerId !== null) {
      this.handleVictory(nextState);
      return;
    }

    this.maybeScheduleAI();
  }

  private handleVictory(state: GameState): void {
    this.clearAITimer();
    const winner = state.players.find((p) => p.id === state.winnerId) ?? state.players[0];
    if (!winner.isAI) {
      this.stats.matchesWon += 1;
    }
    void saveStats(this.stats);

    soundManager.playVictory();
    this.particles.launchVictoryConfetti();

    const rankings = computeRankings(state);
    const winPal = PLAYER_COLORS[winner.color];

    this.resultContainerEl.innerHTML = `
      <div class="cb-modal-card cb-result-card">
        <div class="cb-winner-crown">👑</div>
        <span class="cb-pill-gold" style="margin:0 auto">Victory!</span>
        <h2 class="cb-heading" style="color:${winPal.light}">${winner.name} Wins!</h2>
        <p style="margin:0; color:var(--text-muted); font-size:14px;">
          All 4 tokens reached the Golden Lotus in ${state.turnNumber} turns.
        </p>

        <div class="cb-rankings-list">
          ${rankings
            .map((r) => {
              const pal = PLAYER_COLORS[r.player.color];
              return `
                <div class="cb-rank-row ${r.rank === 1 ? 'first' : ''}">
                  <span class="cb-rank-num">#${r.rank}</span>
                  <div class="cb-avatar-chip" style="background:${pal.primary}">${pal.emoji}</div>
                  <div>
                    <strong style="color:var(--ivory)">${r.player.name}</strong>
                    <div style="font-size:12px; color:var(--text-muted)">${pal.label}</div>
                  </div>
                  <div class="cb-rank-stats">
                    <div><strong style="color:var(--gold-pale)">${r.finishedCount}/4</strong> Home</div>
                    <div>⚔ ${r.captures} Captures</div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        <div class="cb-setup-footer" style="margin-top:8px">
          <button class="cb-btn cb-btn-ghost" id="btn-result-home">Return Home</button>
          <button class="cb-btn cb-btn-gold" id="btn-result-again">Play Again</button>
        </div>
      </div>
    `;

    this.resultContainerEl.querySelector('#btn-result-home')?.addEventListener('click', () => {
      soundManager.playClick();
      this.particles.clear();
      this.showScreen('title');
      this.renderTitleStats();
    });

    this.resultContainerEl.querySelector('#btn-result-again')?.addEventListener('click', () => {
      soundManager.playClick();
      this.particles.clear();
      this.startMatch(this.lastSetup.players, this.lastSetup.mode);
    });

    this.showScreen('gameover');
  }

  private maybeScheduleAI(): void {
    this.clearAITimer();
    if (!this.gameState || this.paused || this.isBusy) return;
    if (this.gameState.phase === 'GAME_OVER') return;

    const current = getCurrentPlayer(this.gameState);
    if (!current.isAI) return;

    if (this.gameState.phase === 'AWAITING_THROW') {
      this.aiTimer = window.setTimeout(() => {
        void this.handleThrowClick();
      }, 650);
    } else if (this.gameState.phase === 'SELECTING_MOVE') {
      this.aiTimer = window.setTimeout(() => {
        if (!this.gameState) return;
        const move = chooseAIMove(this.gameState, current.aiDifficulty);
        if (move) {
          void this.handleTokenSelect(move.tokenId);
        }
      }, 580);
    }
  }

  private registerWindowHandle(): void {
    window.game = {
      state: {
        screen: this.screen,
        score: 0,
        lives: 4,
        player: '',
        phase: 'AWAITING_THROW',
        turnNumber: 0,
        lastSteps: null,
        legalMoveCount: 0,
        winnerId: null,
      },
      sim: (seconds: number) => {
        // Deterministic fast-forward hook for automated testing
        if (this.gameState && this.screen === 'playing' && seconds > 0) {
          const steps = Math.max(1, Math.floor(seconds));
          for (let i = 0; i < steps; i++) {
            if (!this.gameState || this.gameState.phase === 'GAME_OVER') break;
            if (this.gameState.phase === 'AWAITING_THROW') {
              const { state } = applyCowrieRoll(this.gameState);
              this.gameState = state;
            }
            if (this.gameState.phase === 'SELECTING_MOVE' && this.gameState.legalMoves.length > 0) {
              const chosen = chooseAIMove(this.gameState, 'medium') ?? this.gameState.legalMoves[0];
              const { state } = executeMove(this.gameState, chosen.tokenId);
              this.gameState = state;
            }
          }
          this.renderGameplay();
        }
      },
      pause: () => this.setPaused(true),
      resume: () => this.setPaused(false),
      startQuickMatch: () => this.startMatch(this.lastSetup.players, this.lastSetup.mode),
      throwShells: () => {
        void this.handleThrowClick();
      },
      selectFirstLegalMove: () => {
        if (this.gameState && this.gameState.legalMoves.length > 0) {
          void this.handleTokenSelect(this.gameState.legalMoves[0].tokenId);
        }
      },
    };
  }

  private syncWindowHandle(): void {
    if (!window.game) return;
    const gs = this.gameState;
    const active = gs ? getCurrentPlayer(gs) : null;
    const finished = gs
      ? gs.players[0].tokens.filter((t) => t.stepIndex >= FINISH_STEP_INDEX).length
      : 0;
    const totalSteps = gs ? gs.players[0].tokens.reduce((s, t) => s + t.stepIndex, 0) : 0;

    window.game.state = {
      screen: this.screen,
      score: totalSteps + (gs ? gs.players[0].captures * 25 : 0),
      lives: 4 - finished,
      player: active ? active.name : '',
      phase: gs ? gs.phase : 'AWAITING_THROW',
      turnNumber: gs ? gs.turnNumber : 0,
      lastSteps: gs?.lastRoll ? gs.lastRoll.steps : null,
      legalMoveCount: gs ? gs.legalMoves.length : 0,
      winnerId: gs ? gs.winnerId : null,
    };
  }
}

const app = new ChowkaBaraApp();
void app.init();
