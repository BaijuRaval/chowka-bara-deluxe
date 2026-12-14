interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
  rotation: number;
  vRot: number;
  shape: 'circle' | 'rect' | 'diamond';
  gravity: number;
}

/**
 * Lightweight full-viewport particle & confetti overlay for captures,
 * token finishes, extra turns, and victory celebrations.
 */
export class ParticleSystem {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private rafId: number | null = null;
  private lastTime = 0;
  private enabled = true;
  private resizeHandler: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D context unavailable for ParticleSystem');
    }
    this.ctx = ctx;
    this.resizeHandler = () => this.resize();
    this.resize();
    window.addEventListener('resize', this.resizeHandler);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clear();
    }
  }

  public resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public burstAt(
    x: number,
    y: number,
    colors: string[],
    count = 24,
    speed = 240
  ): void {
    if (!this.enabled) return;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = speed * (0.45 + Math.random() * 0.75);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 40,
        size: 4 + Math.random() * 5,
        color: colors[i % colors.length],
        alpha: 1,
        decay: 0.9 + Math.random() * 0.7,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
        shape: i % 3 === 0 ? 'diamond' : i % 3 === 1 ? 'circle' : 'rect',
        gravity: 340,
      });
    }
    this.startLoop();
  }

  public launchVictoryConfetti(): void {
    if (!this.enabled) return;
    const palette = ['#F59E0B', '#D4AF37', '#E11D48', '#059669', '#2563EB', '#FAF3E0'];
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < 110; i++) {
      const fromLeft = i % 2 === 0;
      const startX = fromLeft ? w * (0.1 + Math.random() * 0.25) : w * (0.65 + Math.random() * 0.25);
      const startY = h * (0.15 + Math.random() * 0.25);
      this.particles.push({
        x: startX,
        y: startY,
        vx: (Math.random() - 0.5) * 320,
        vy: -140 - Math.random() * 260,
        size: 6 + Math.random() * 6,
        color: palette[i % palette.length],
        alpha: 1,
        decay: 0.28 + Math.random() * 0.22,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 9,
        shape: i % 2 === 0 ? 'rect' : 'diamond',
        gravity: 260,
      });
    }
    this.startLoop();
  }

  public clear(): void {
    this.particles = [];
    this.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public destroy(): void {
    this.clear();
    window.removeEventListener('resize', this.resizeHandler);
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.update(dt);
      if (this.particles.length > 0) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = null;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.99;
      p.rotation += p.vRot * dt;
      p.alpha -= p.decay * dt;

      if (p.alpha <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;

      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'diamond') {
        const s = p.size * 0.65;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
      }
      ctx.restore();
    }
  }
}
