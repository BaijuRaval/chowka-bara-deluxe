import gsap from 'gsap';
import { CowrieRoll } from '../engine/types';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {}
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/**
 * Renders a realistic SVG Cowrie Shell (open = slit side up, closed = glossy back up).
 */
function buildCowrieShellSvg(isOpen: boolean, uid: string): SVGGElement {
  const g = svgEl('g', { class: 'cb-cowrie-shell' });

  // Soft ground shadow beneath shell
  g.appendChild(
    svgEl('ellipse', {
      cx: 2,
      cy: 6,
      rx: 21,
      ry: 14,
      fill: 'rgba(5, 8, 18, 0.45)',
    })
  );

  if (isOpen) {
    // Open cowrie shell (flat toothed aperture facing UP)
    g.appendChild(
      svgEl('ellipse', {
        cx: 0,
        cy: 0,
        rx: 21,
        ry: 14,
        fill: '#FAF3E0',
        stroke: '#C8A97E',
        'stroke-width': 1.8,
      })
    );
    // Warm recessed mouth shadow
    g.appendChild(
      svgEl('ellipse', {
        cx: 0,
        cy: 0,
        rx: 15,
        ry: 7,
        fill: '#E8D5B5',
      })
    );
    // Distinctive dark central slit
    g.appendChild(
      svgEl('path', {
        d: 'M -13 0 Q -6 -3.2 0 -2.4 Q 6 -3.2 13 0 Q 6 3.2 0 2.4 Q -6 3.2 -13 0 Z',
        fill: '#3B2314',
      })
    );
    // Natural cowrie ridge teeth along the slit
    const teethX = [-9, -5, -1, 3, 7, 10];
    for (const tx of teethX) {
      g.appendChild(
        svgEl('line', {
          x1: tx,
          y1: -5.5,
          x2: tx,
          y2: -2.2,
          stroke: '#B59063',
          'stroke-width': 1.2,
          'stroke-linecap': 'round',
        })
      );
      g.appendChild(
        svgEl('line', {
          x1: tx,
          y1: 2.2,
          x2: tx,
          y2: 5.5,
          stroke: '#B59063',
          'stroke-width': 1.2,
          'stroke-linecap': 'round',
        })
      );
    }
  } else {
    // Closed cowrie shell (smooth glossy domed back facing UP)
    g.appendChild(
      svgEl('ellipse', {
        cx: 0,
        cy: 0,
        rx: 21,
        ry: 14,
        fill: `url(#cb-cowrie-back-${uid})`,
        stroke: '#A17C4E',
        'stroke-width': 1.6,
      })
    );
    // Subtle organic mottled shell band
    g.appendChild(
      svgEl('path', {
        d: 'M -15 -3 Q 0 -9 15 -3',
        fill: 'none',
        stroke: '#C49A6C',
        'stroke-width': 2.2,
        'stroke-opacity': 0.45,
        'stroke-linecap': 'round',
      })
    );
    // Glossy porcelain specular highlight
    g.appendChild(
      svgEl('ellipse', {
        cx: -5,
        cy: -5,
        rx: 9,
        ry: 3.8,
        fill: 'rgba(255, 255, 255, 0.58)',
        transform: 'rotate(-14 -5 -5)',
      })
    );
  }

  return g;
}

const REST_POSITIONS = [
  { x: 76, y: 58, rot: -18 },
  { x: 144, y: 56, rot: 22 },
  { x: 82, y: 108, rot: 14 },
  { x: 148, y: 106, rot: -26 },
];

let nextTrayUid = 1;

/**
 * Animated 4-cowrie-shell throwing tray with GSAP tumble, bounce, and natural settle.
 */
export class CowrieTray {
  private container: HTMLElement;
  private svg: SVGSVGElement;
  private uid: string;
  private shellsGroup: SVGGElement;
  private shellNodes: SVGGElement[] = [];
  private animationsEnabled = true;

  constructor(container: HTMLElement) {
    this.container = container;
    this.uid = `t${nextTrayUid++}`;
    this.svg = svgEl('svg', {
      viewBox: '0 0 224 162',
      class: 'cb-cowrie-svg',
      role: 'img',
      'aria-label': 'Four Cowrie Shells',
    });

    this.buildDefs();
    this.buildBowl();
    this.shellsGroup = svgEl('g', { class: 'cb-shells-layer' });
    this.svg.appendChild(this.shellsGroup);

    this.container.innerHTML = '';
    this.container.appendChild(this.svg);

    this.setShells([true, false, true, false]);
  }

  public setAnimationsEnabled(enabled: boolean): void {
    this.animationsEnabled = enabled;
  }

  private buildDefs(): void {
    const defs = svgEl('defs');

    const bowlGrad = svgEl('radialGradient', { id: `cb-bowl-grad-${this.uid}`, cx: '50%', cy: '45%', r: '60%' });
    bowlGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#1E293B' }));
    bowlGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#090F1D' }));
    defs.appendChild(bowlGrad);

    const backGrad = svgEl('radialGradient', { id: `cb-cowrie-back-${this.uid}`, cx: '35%', cy: '30%', r: '72%' });
    backGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#FFFDF7' }));
    backGrad.appendChild(svgEl('stop', { offset: '55%', 'stop-color': '#E6D0AE' }));
    backGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#B68E5E' }));
    defs.appendChild(backGrad);

    this.svg.appendChild(defs);
  }

  private buildBowl(): void {
    // Velvet-navy recessed throwing tray with subtle gold rim
    this.svg.appendChild(
      svgEl('rect', {
        x: 6,
        y: 6,
        width: 212,
        height: 150,
        rx: 28,
        fill: `url(#cb-bowl-grad-${this.uid})`,
        stroke: '#D4AF37',
        'stroke-opacity': 0.45,
        'stroke-width': 2,
      })
    );
    // Subtle inner mandala ring inside tray
    this.svg.appendChild(
      svgEl('ellipse', {
        cx: 112,
        cy: 81,
        rx: 84,
        ry: 56,
        fill: 'none',
        stroke: '#D4AF37',
        'stroke-opacity': 0.16,
        'stroke-width': 1.4,
        'stroke-dasharray': '5 5',
      })
    );
  }

  public setShells(shells: [boolean, boolean, boolean, boolean]): void {
    this.shellsGroup.innerHTML = '';
    this.shellNodes = [];

    shells.forEach((isOpen, idx) => {
      const pos = REST_POSITIONS[idx];
      const wrap = svgEl('g', {
        transform: `translate(${pos.x}, ${pos.y}) rotate(${pos.rot})`,
      });
      wrap.appendChild(buildCowrieShellSvg(isOpen, this.uid));
      this.shellsGroup.appendChild(wrap);
      this.shellNodes.push(wrap);
    });
  }

  /**
   * Animate the 4 cowrie shells tumbling, spinning, bouncing, and settling
   * into their exact final open/closed positions.
   */
  public async animateThrow(roll: CowrieRoll): Promise<void> {
    if (!this.animationsEnabled) {
      this.setShells(roll.shells);
      return;
    }

    // Generate natural-looking final resting spots without overlapping
    const finalSpots = REST_POSITIONS.map((base) => ({
      x: base.x + (Math.random() - 0.5) * 18,
      y: base.y + (Math.random() - 0.5) * 14,
      rot: base.rot + (Math.random() - 0.5) * 44,
    }));

    // Phase 1: Toss shells up & tumble
    await new Promise<void>((resolve) => {
      const tl = gsap.timeline({ onComplete: resolve });
      this.shellNodes.forEach((node, idx) => {
        const midX = 112 + (Math.random() - 0.5) * 76;
        const midY = 58 + (Math.random() - 0.5) * 44;
        const spin = (idx % 2 === 0 ? 1 : -1) * (240 + Math.random() * 140);
        tl.to(
          node,
          {
            attr: { transform: `translate(${midX}, ${midY}) rotate(${spin}) scale(1.24)` },
            duration: 0.24,
            ease: 'power2.out',
          },
          idx * 0.025
        );
      });
    });

    // Mid-air swap to final open/closed orientation
    this.shellsGroup.innerHTML = '';
    this.shellNodes = [];
    roll.shells.forEach((isOpen, idx) => {
      const midX = 112 + (Math.random() - 0.5) * 60;
      const midY = 66 + (Math.random() - 0.5) * 38;
      const wrap = svgEl('g', {
        transform: `translate(${midX}, ${midY}) rotate(${(idx - 1.5) * 90}) scale(1.2)`,
      });
      wrap.appendChild(buildCowrieShellSvg(isOpen, this.uid));
      this.shellsGroup.appendChild(wrap);
      this.shellNodes.push(wrap);
    });

    // Phase 2: Bounce & settle naturally
    await new Promise<void>((resolve) => {
      const tl = gsap.timeline({ onComplete: resolve });
      this.shellNodes.forEach((node, idx) => {
        const spot = finalSpots[idx];
        tl.to(
          node,
          {
            attr: { transform: `translate(${spot.x}, ${spot.y}) rotate(${spot.rot}) scale(1)` },
            duration: 0.34,
            ease: 'bounce.out',
          },
          idx * 0.03
        );
      });
    });
  }
}
