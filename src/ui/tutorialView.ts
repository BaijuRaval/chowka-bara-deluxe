import { throwCowrieShells } from '../engine/cowrie';
import { soundManager } from '../audio/soundManager';
import { CowrieTray } from './cowrieTray';

interface TutorialStep {
  title: string;
  badge: string;
  description: string;
  tip: string;
  visualType: 'board' | 'cowrie' | 'path' | 'capture' | 'win';
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: 'Welcome to Chowka Bara',
    badge: 'Step 1 of 5 • The Ancient 5×5 Board',
    description:
      'Chowka Bara is a classic Indian race-and-capture strategy game played on a 5×5 grid. Each player commands 4 jewel tokens starting from their edge home square, racing to be the first to bring all 4 tokens to the golden lotus at the center.',
    tip: 'Crossed squares (X) at the 4 edges and the center lotus are Safe Zones.',
    visualType: 'board',
  },
  {
    title: 'Throwing Four Cowrie Shells',
    badge: 'Step 2 of 5 • Cowrie Shell Scoring',
    description:
      'Instead of dice, players throw 4 cowrie shells. Count how many shells land OPEN (slit facing up): 1, 2, 3, or 4 steps — and if ALL 4 land CLOSED (0 open), you score a mighty ASHTA (8 steps)!',
    tip: 'Rolling 4 (Chowka) or 8 (Ashta) grants an immediate EXTRA THROW!',
    visualType: 'cowrie',
  },
  {
    title: 'The Spiral Path to the Center',
    badge: 'Step 3 of 5 • Outer & Inner Rings',
    description:
      'Your tokens travel counter-clockwise around all 16 outer squares, then step inward into the 3×3 inner ring moving clockwise, and finally enter the central golden lotus (step 24).',
    tip: 'Hover or tap any highlighted token during your turn to preview its exact path.',
    visualType: 'path',
  },
  {
    title: 'Captures & Safe Squares',
    badge: 'Step 4 of 5 • Tactical Battles',
    description:
      'Landing on an opponent’s token on an ordinary square CAPTURES it, sending it back to its starting square and earning you an extra throw! Crossed safe squares protect all tokens from capture.',
    tip: 'You can safely share crossed squares with opponents — use them as shelters!',
    visualType: 'capture',
  },
  {
    title: 'Reaching the Golden Lotus',
    badge: 'Step 5 of 5 • Victory',
    description:
      'By default, you need an exact roll to enter the central lotus square. The first player to bring all 4 of their tokens safely into the center wins the match!',
    tip: 'Ready to try? Launch Practice Mode to play a relaxed game with path hints on.',
    visualType: 'win',
  },
];

export class TutorialView {
  private container: HTMLElement;
  private stepIndex = 0;
  private onBack: () => void;
  private onStartPractice: () => void;
  private demoTray: CowrieTray | null = null;

  constructor(
    container: HTMLElement,
    callbacks: { onBack: () => void; onStartPractice: () => void }
  ) {
    this.container = container;
    this.onBack = callbacks.onBack;
    this.onStartPractice = callbacks.onStartPractice;
  }

  public open(step = 0): void {
    this.stepIndex = step;
    this.render();
  }

  private render(): void {
    const step = TUTORIAL_STEPS[this.stepIndex];
    const isFirst = this.stepIndex === 0;
    const isLast = this.stepIndex === TUTORIAL_STEPS.length - 1;

    this.container.innerHTML = `
      <div class="cb-modal-card cb-tutorial-card">
        <div class="cb-modal-header">
          <div>
            <span class="cb-pill-gold">${step.badge}</span>
            <h2 class="cb-heading">${step.title}</h2>
          </div>
          <button class="cb-btn-icon" data-action="close" aria-label="Close tutorial">✕</button>
        </div>

        <div class="cb-tutorial-visual" id="cb-tut-visual"></div>

        <p class="cb-tutorial-desc">${step.description}</p>
        <div class="cb-tutorial-tip">
          <span class="cb-tip-icon">✦</span>
          <span>${step.tip}</span>
        </div>

        <div class="cb-tutorial-dots">
          ${TUTORIAL_STEPS.map(
            (_, idx) =>
              `<button class="cb-dot ${idx === this.stepIndex ? 'active' : ''}" data-step="${idx}" aria-label="Go to step ${idx + 1}"></button>`
          ).join('')}
        </div>

        <div class="cb-tutorial-actions">
          <button class="cb-btn cb-btn-ghost" data-action="prev" ${isFirst ? 'disabled' : ''}>← Previous</button>
          ${
            isLast
              ? `<button class="cb-btn cb-btn-gold" data-action="practice">Start Practice Match</button>`
              : `<button class="cb-btn cb-btn-gold" data-action="next">Next →</button>`
          }
        </div>
      </div>
    `;

    this.renderVisual(step.visualType);

    this.container.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      soundManager.playClick();
      this.onBack();
    });
    this.container.querySelector('[data-action="prev"]')?.addEventListener('click', () => {
      soundManager.playClick();
      if (this.stepIndex > 0) {
        this.stepIndex--;
        this.render();
      }
    });
    this.container.querySelector('[data-action="next"]')?.addEventListener('click', () => {
      soundManager.playClick();
      if (this.stepIndex < TUTORIAL_STEPS.length - 1) {
        this.stepIndex++;
        this.render();
      }
    });
    this.container.querySelector('[data-action="practice"]')?.addEventListener('click', () => {
      soundManager.playClick();
      this.onStartPractice();
    });
    this.container.querySelectorAll('[data-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        soundManager.playClick();
        this.stepIndex = Number((btn as HTMLElement).dataset.step);
        this.render();
      });
    });
  }

  private renderVisual(type: TutorialStep['visualType']): void {
    const el = this.container.querySelector('#cb-tut-visual') as HTMLElement;
    if (!el) return;

    if (type === 'cowrie') {
      el.innerHTML = `
        <div class="cb-tut-cowrie-demo">
          <div class="cb-tut-tray" id="cb-tut-tray"></div>
          <div class="cb-tut-cowrie-side">
            <div class="cb-score-table">
              <div><span>0 Open</span><strong>8 Steps ★</strong></div>
              <div><span>1 Open</span><strong>1 Step</strong></div>
              <div><span>2 Open</span><strong>2 Steps</strong></div>
              <div><span>3 Open</span><strong>3 Steps</strong></div>
              <div><span>4 Open</span><strong>4 Steps ★</strong></div>
            </div>
            <button class="cb-btn cb-btn-gold cb-btn-sm" id="cb-tut-throw-btn">Try Throwing!</button>
            <div class="cb-tut-roll-readout" id="cb-tut-roll-readout">Tap to toss the shells</div>
          </div>
        </div>
      `;
      const trayHost = el.querySelector('#cb-tut-tray') as HTMLElement;
      const readout = el.querySelector('#cb-tut-roll-readout') as HTMLElement;
      const throwBtn = el.querySelector('#cb-tut-throw-btn') as HTMLButtonElement;
      this.demoTray = new CowrieTray(trayHost);
      let throwing = false;
      throwBtn.addEventListener('click', async () => {
        if (throwing) return;
        throwing = true;
        soundManager.unlock();
        soundManager.playShellThrow();
        const roll = throwCowrieShells();
        await this.demoTray?.animateThrow(roll);
        readout.textContent = `${roll.label} (${roll.openCount} open)${roll.isBonusRoll ? ' • Extra Turn!' : ''}`;
        if (roll.isBonusRoll) soundManager.playExtraTurn();
        throwing = false;
      });
      return;
    }

    if (type === 'board' || type === 'path' || type === 'capture' || type === 'win') {
      el.innerHTML = this.buildMiniDiagramSvg(type);
    }
  }

  private buildMiniDiagramSvg(type: 'board' | 'path' | 'capture' | 'win'): string {
    const cells: string[] = [];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const x = 10 + c * 36;
        const y = 10 + r * 36;
        const isCenter = r === 2 && c === 2;
        const isSafe = (r === 4 && c === 2) || (r === 2 && c === 4) || (r === 0 && c === 2) || (r === 2 && c === 0);
        const fill = isCenter ? '#FDE68A' : isSafe ? '#F5E3BE' : '#FAF3E0';
        cells.push(`<rect x="${x}" y="${y}" width="34" height="34" rx="4" fill="${fill}" stroke="#C5A367" stroke-width="1.2"/>`);
        if (isSafe) {
          cells.push(`<line x1="${x + 5}" y1="${y + 5}" x2="${x + 29}" y2="${y + 29}" stroke="#B45309" stroke-opacity="0.5" stroke-width="1.5"/>`);
          cells.push(`<line x1="${x + 29}" y1="${y + 5}" x2="${x + 5}" y2="${y + 29}" stroke="#B45309" stroke-opacity="0.5" stroke-width="1.5"/>`);
        }
        if (isCenter) {
          cells.push(`<circle cx="${x + 17}" cy="${y + 17}" r="9" fill="#F59E0B" opacity="0.45"/><circle cx="${x + 17}" cy="${y + 17}" r="4" fill="#B45309"/>`);
        }
      }
    }

    let overlay = '';
    if (type === 'board') {
      overlay = `
        <circle cx="99" cy="171" r="9" fill="#E11D48" stroke="#FDE68A" stroke-width="2"/>
        <circle cx="171" cy="99" r="9" fill="#059669" stroke="#FDE68A" stroke-width="2"/>
        <circle cx="99" cy="27" r="9" fill="#2563EB" stroke="#FDE68A" stroke-width="2"/>
        <circle cx="27" cy="99" r="9" fill="#D97706" stroke="#FDE68A" stroke-width="2"/>
      `;
    } else if (type === 'path') {
      overlay = `
        <path d="M 99 171 L 171 171 L 171 27 L 27 27 L 27 171 L 63 171 L 63 63 L 135 63 L 135 135 L 99 135 L 99 99"
          fill="none" stroke="#E11D48" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="6 5"/>
        <circle cx="99" cy="171" r="7" fill="#E11D48" stroke="#fff" stroke-width="2"/>
        <circle cx="99" cy="99" r="7" fill="#F59E0B" stroke="#fff" stroke-width="2"/>
      `;
    } else if (type === 'capture') {
      overlay = `
        <circle cx="171" cy="171" r="10" fill="#2563EB" stroke="#fff" stroke-width="2" opacity="0.45"/>
        <circle cx="135" cy="171" r="10" fill="#E11D48" stroke="#FDE68A" stroke-width="2"/>
        <path d="M 145 171 L 161 171" stroke="#E11D48" stroke-width="3" marker-end="url(#arrow)"/>
        <path d="M 171 160 Q 155 70 99 27" fill="none" stroke="#2563EB" stroke-width="2.2" stroke-dasharray="4 4"/>
      `;
    } else if (type === 'win') {
      overlay = `
        <circle cx="91" cy="91" r="7.5" fill="#E11D48" stroke="#FDE68A" stroke-width="1.8"/>
        <circle cx="107" cy="91" r="7.5" fill="#E11D48" stroke="#FDE68A" stroke-width="1.8"/>
        <circle cx="91" cy="107" r="7.5" fill="#E11D48" stroke="#FDE68A" stroke-width="1.8"/>
        <circle cx="107" cy="107" r="7.5" fill="#E11D48" stroke="#FDE68A" stroke-width="1.8"/>
      `;
    }

    return `
      <svg viewBox="0 0 198 198" class="cb-mini-board-svg">
        <rect x="2" y="2" width="194" height="194" rx="14" fill="#1E1510" stroke="#D4AF37" stroke-width="2"/>
        ${cells.join('')}
        ${overlay}
      </svg>
    `;
  }
}
