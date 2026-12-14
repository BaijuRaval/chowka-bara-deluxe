import { AppSettings, DEFAULT_RULES, DEFAULT_SETTINGS, RulesConfig } from '../engine/types';
import { soundManager } from '../audio/soundManager';

export interface RulesModalCallbacks {
  onClose: () => void;
  onChange: (settings: AppSettings) => void;
}

export class RulesModal {
  private container: HTMLElement;
  private callbacks: RulesModalCallbacks;
  private settings: AppSettings;

  constructor(container: HTMLElement, settings: AppSettings, callbacks: RulesModalCallbacks) {
    this.container = container;
    this.settings = structuredClone(settings);
    this.callbacks = callbacks;
  }

  public open(settings: AppSettings): void {
    this.settings = structuredClone(settings);
    this.render();
  }

  private render(): void {
    const r = this.settings.rules;

    const ruleToggles: { key: keyof RulesConfig; title: string; desc: string }[] = [
      {
        key: 'exactFinish',
        title: 'Exact Roll to Finish',
        desc: 'Tokens must roll the exact step count to enter the central lotus square.',
      },
      {
        key: 'extraTurnOnFourOrEight',
        title: 'Extra Throw on 4 or 8',
        desc: 'Rolling Chowka (4) or Ashta (8) grants an immediate bonus throw.',
      },
      {
        key: 'extraTurnOnCapture',
        title: 'Extra Throw on Capture',
        desc: 'Capturing an opponent token rewards you with an extra throw.',
      },
      {
        key: 'safeSquaresEnabled',
        title: 'Safe Squares Protection',
        desc: 'The 4 crossed starting squares protect all tokens on them from capture.',
      },
      {
        key: 'requireCaptureForInnerRing',
        title: 'Capture Gate for Inner Ring',
        desc: 'Traditional variant: capture at least 1 opponent token before entering the inner 3×3 ring.',
      },
      {
        key: 'allowFriendlyStacking',
        title: 'Friendly Token Stacking',
        desc: 'Allow multiple friendly tokens to share the same non-safe square.',
      },
    ];

    this.container.innerHTML = `
      <div class="cb-modal-card cb-rules-card">
        <div class="cb-modal-header">
          <div>
            <span class="cb-pill-gold">Rules &amp; Preferences</span>
            <h2 class="cb-heading">Ruleset &amp; Settings</h2>
          </div>
          <button class="cb-btn-icon" data-action="close" aria-label="Close settings">✕</button>
        </div>

        <div class="cb-rules-scroll">
          <div class="cb-settings-group">
            <h3 class="cb-subheading">Audio &amp; Visuals</h3>
            <div class="cb-toggle-grid">
              ${this.renderToggle('soundEnabled', 'Sound Effects', 'Shell clatter, hops, captures & fanfares', this.settings.soundEnabled)}
              ${this.renderToggle('musicEnabled', 'Ambient Music', 'Calm traditional instrumental loop', this.settings.musicEnabled)}
              ${this.renderToggle('animationsEnabled', 'Smooth Animations', 'Tumbling cowrie shells & hopping tokens', this.settings.animationsEnabled)}
              ${this.renderToggle('showPathHints', 'Move Path Hints', 'Highlight legal destinations & path trails', this.settings.showPathHints)}
            </div>
          </div>

          <div class="cb-settings-group">
            <h3 class="cb-subheading">Regional Chowka Bara Rules</h3>
            <div class="cb-toggle-grid">
              ${ruleToggles
                .map((item) =>
                  this.renderToggle(`rule:${item.key}`, item.title, item.desc, Boolean(r[item.key]))
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="cb-setup-footer">
          <button class="cb-btn cb-btn-ghost" data-action="reset">Reset Defaults</button>
          <button class="cb-btn cb-btn-gold" data-action="close">Save &amp; Close</button>
        </div>
      </div>
    `;

    this.container.querySelectorAll('[data-action="close"]').forEach((btn) =>
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this.callbacks.onClose();
      })
    );

    this.container.querySelector('[data-action="reset"]')?.addEventListener('click', () => {
      soundManager.playClick();
      this.settings = {
        ...structuredClone(DEFAULT_SETTINGS),
        rules: { ...DEFAULT_RULES },
      };
      this.callbacks.onChange(structuredClone(this.settings));
      this.render();
    });

    this.container.querySelectorAll<HTMLInputElement>('[data-toggle-id]').forEach((input) => {
      input.addEventListener('change', () => {
        soundManager.playClick();
        const id = input.dataset.toggleId || '';
        const checked = input.checked;
        if (id.startsWith('rule:')) {
          const ruleKey = id.slice(5) as keyof RulesConfig;
          if (typeof this.settings.rules[ruleKey] === 'boolean') {
            (this.settings.rules as unknown as Record<string, boolean>)[ruleKey] = checked;
          }
        } else {
          (this.settings as unknown as Record<string, boolean>)[id] = checked;
        }
        this.callbacks.onChange(structuredClone(this.settings));
      });
    });
  }

  private renderToggle(id: string, title: string, desc: string, checked: boolean): string {
    return `
      <label class="cb-toggle-item">
        <div class="cb-toggle-text">
          <strong>${title}</strong>
          <span>${desc}</span>
        </div>
        <span class="cb-switch">
          <input type="checkbox" data-toggle-id="${id}" ${checked ? 'checked' : ''} />
          <span class="cb-slider"></span>
        </span>
      </label>
    `;
  }
}
