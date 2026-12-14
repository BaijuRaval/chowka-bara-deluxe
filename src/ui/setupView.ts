import {
  AIDifficulty,
  COLOR_ORDER,
  GameMode,
  PLAYER_COLORS,
  PlayerColor,
  PlayerSetupConfig,
} from '../engine/types';
import { soundManager } from '../audio/soundManager';

const DEFAULT_NAMES = ['Aarav', 'Diya', 'Kabir', 'Meera'];

export interface SetupCallbacks {
  onBack: () => void;
  onStart: (players: PlayerSetupConfig[], mode: GameMode) => void;
}

export class SetupView {
  private container: HTMLElement;
  private callbacks: SetupCallbacks;
  private mode: GameMode = 'ai';
  private playerCount = 2;
  private aiDifficulty: AIDifficulty = 'medium';
  private configs: PlayerSetupConfig[] = [
    { name: DEFAULT_NAMES[0], color: 'ruby', isAI: false, aiDifficulty: 'medium' },
    { name: 'AI • Diya', color: 'royal', isAI: true, aiDifficulty: 'medium' },
    { name: 'AI • Kabir', color: 'emerald', isAI: true, aiDifficulty: 'medium' },
    { name: 'AI • Meera', color: 'gold', isAI: true, aiDifficulty: 'medium' },
  ];

  constructor(container: HTMLElement, callbacks: SetupCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  public open(initialMode?: GameMode): void {
    if (initialMode) {
      this.setMode(initialMode);
    }
    this.render();
  }

  private setMode(mode: GameMode): void {
    this.mode = mode;
    this.configs = this.configs.map((cfg, idx) => {
      const isAI = mode === 'ai' && idx > 0;
      const baseName = cfg.name.replace(/^AI • /, '');
      return {
        ...cfg,
        isAI,
        aiDifficulty: this.aiDifficulty,
        name: isAI ? `AI • ${baseName}` : baseName,
      };
    });
  }

  private swapColor(playerIdx: number, newColor: PlayerColor): void {
    const oldColor = this.configs[playerIdx].color;
    if (oldColor === newColor) return;
    const conflictIdx = this.configs.findIndex((c, idx) => idx !== playerIdx && c.color === newColor);
    this.configs[playerIdx].color = newColor;
    if (conflictIdx !== -1) {
      this.configs[conflictIdx].color = oldColor;
    }
  }

  private render(): void {
    const activeConfigs = this.configs.slice(0, this.playerCount);

    this.container.innerHTML = `
      <div class="cb-modal-card cb-setup-card">
        <div class="cb-modal-header">
          <div>
            <span class="cb-pill-gold">Match Setup</span>
            <h2 class="cb-heading">Prepare the Battle</h2>
          </div>
          <button class="cb-btn-icon" data-action="back" aria-label="Back to Home">✕</button>
        </div>

        <div class="cb-setup-section">
          <label class="cb-label">Game Mode</label>
          <div class="cb-segmented">
            <button class="cb-seg-btn ${this.mode === 'ai' ? 'active' : ''}" data-mode="ai">Play vs AI</button>
            <button class="cb-seg-btn ${this.mode === 'local' ? 'active' : ''}" data-mode="local">Local Pass &amp; Play</button>
          </div>
        </div>

        <div class="cb-setup-row">
          <div class="cb-setup-section">
            <label class="cb-label">Players</label>
            <div class="cb-segmented">
              ${[2, 3, 4]
                .map(
                  (n) =>
                    `<button class="cb-seg-btn ${this.playerCount === n ? 'active' : ''}" data-count="${n}">${n} Players</button>`
                )
                .join('')}
            </div>
          </div>

          ${
            this.mode === 'ai'
              ? `
          <div class="cb-setup-section">
            <label class="cb-label">AI Difficulty</label>
            <div class="cb-segmented">
              ${(['easy', 'medium', 'hard'] as AIDifficulty[])
                .map(
                  (diff) =>
                    `<button class="cb-seg-btn ${this.aiDifficulty === diff ? 'active' : ''}" data-diff="${diff}">${diff[0].toUpperCase() + diff.slice(1)}</button>`
                )
                .join('')}
            </div>
          </div>`
              : ''
          }
        </div>

        <div class="cb-setup-section">
          <label class="cb-label">Players &amp; Jewel Colors</label>
          <div class="cb-player-setup-list">
            ${activeConfigs
              .map((cfg, idx) => {
                const pal = PLAYER_COLORS[cfg.color];
                return `
                  <div class="cb-player-setup-row" style="--p-color:${pal.primary}; --p-border:${pal.border}">
                    <div class="cb-avatar-chip" style="background:${pal.primary}">${pal.emoji}</div>
                    <input
                      type="text"
                      class="cb-name-input"
                      maxlength="16"
                      value="${cfg.name.replace(/"/g, '&quot;')}"
                      data-name-idx="${idx}"
                      aria-label="Player ${idx + 1} name"
                    />
                    <span class="cb-role-tag">${cfg.isAI ? 'AI' : 'Human'}</span>
                    <div class="cb-color-swatches">
                      ${COLOR_ORDER.map((cKey) => {
                        const cPal = PLAYER_COLORS[cKey];
                        const selected = cfg.color === cKey;
                        return `<button
                          class="cb-swatch ${selected ? 'selected' : ''}"
                          style="background:${cPal.primary}"
                          data-swatch-player="${idx}"
                          data-swatch-color="${cKey}"
                          title="${cPal.label}"
                          aria-label="Select ${cPal.label}"
                        ></button>`;
                      }).join('')}
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="cb-setup-footer">
          <button class="cb-btn cb-btn-ghost" data-action="back">Back</button>
          <button class="cb-btn cb-btn-gold cb-btn-lg" data-action="start">Start Match</button>
        </div>
      </div>
    `;

    this.container.querySelectorAll('[data-action="back"]').forEach((btn) =>
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this.callbacks.onBack();
      })
    );

    this.container.querySelectorAll('[data-mode]').forEach((btn) =>
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this.setMode((btn as HTMLElement).dataset.mode as GameMode);
        this.render();
      })
    );

    this.container.querySelectorAll('[data-count]').forEach((btn) =>
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this.playerCount = Number((btn as HTMLElement).dataset.count);
        this.render();
      })
    );

    this.container.querySelectorAll('[data-diff]').forEach((btn) =>
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this.aiDifficulty = (btn as HTMLElement).dataset.diff as AIDifficulty;
        this.configs = this.configs.map((c) => ({ ...c, aiDifficulty: this.aiDifficulty }));
        this.render();
      })
    );

    this.container.querySelectorAll<HTMLInputElement>('[data-name-idx]').forEach((input) => {
      input.addEventListener('input', () => {
        const idx = Number(input.dataset.nameIdx);
        this.configs[idx].name = input.value;
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-swatch-player]').forEach((btn) => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        const idx = Number(btn.dataset.swatchPlayer);
        const color = btn.dataset.swatchColor as PlayerColor;
        this.swapColor(idx, color);
        this.render();
      });
    });

    this.container.querySelector('[data-action="start"]')?.addEventListener('click', () => {
      soundManager.unlock();
      soundManager.playClick();
      const selected = this.configs.slice(0, this.playerCount).map((c, idx) => ({
        ...c,
        name: c.name.trim() || DEFAULT_NAMES[idx],
        aiDifficulty: this.aiDifficulty,
      }));
      this.callbacks.onStart(selected, this.mode);
    });
  }
}
