import gsap from 'gsap';
import {
  BOARD_SIZE,
  CENTER_COORD,
  coordKey,
  FINISH_STEP_INDEX,
  getCoordForStep,
  getHomeSeatAtCoord,
  getReturnPathSegment,
  isCenterSquare,
  isHomeSquare,
} from '../engine/boardTopology';
import {
  Coord,
  GameState,
  LegalMove,
  MoveResult,
  PLAYER_COLORS,
  PlayerState,
  TokenState,
} from '../engine/types';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOARD_PADDING = 28;
const CELL_SIZE = 104;
const GRID_PX = BOARD_SIZE * CELL_SIZE; // 520
const VIEWBOX_SIZE = GRID_PX + BOARD_PADDING * 2; // 576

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

export function cellCenter(coord: Coord): { x: number; y: number } {
  return {
    x: BOARD_PADDING + coord.col * CELL_SIZE + CELL_SIZE / 2,
    y: BOARD_PADDING + coord.row * CELL_SIZE + CELL_SIZE / 2,
  };
}

/**
 * Stack offsets when multiple tokens share a square so every token stays legible & tappable.
 */
function getStackOffset(indexInCell: number, totalInCell: number): { dx: number; dy: number; scale: number } {
  if (totalInCell <= 1) return { dx: 0, dy: 0, scale: 1 };
  if (totalInCell === 2) {
    return {
      dx: indexInCell === 0 ? -18 : 18,
      dy: indexInCell === 0 ? -10 : 10,
      scale: 0.84,
    };
  }
  if (totalInCell === 3) {
    const pts = [
      { dx: 0, dy: -19 },
      { dx: -20, dy: 15 },
      { dx: 20, dy: 15 },
    ];
    return { ...pts[indexInCell % 3], scale: 0.78 };
  }
  if (totalInCell === 4) {
    const pts = [
      { dx: -19, dy: -19 },
      { dx: 19, dy: -19 },
      { dx: -19, dy: 19 },
      { dx: 19, dy: 19 },
    ];
    return { ...pts[indexInCell % 4], scale: 0.74 };
  }
  // 5+ tokens (e.g. center finish or busy safe square)
  const angle = (Math.PI * 2 * indexInCell) / totalInCell - Math.PI / 2;
  const radius = 24;
  return {
    dx: Math.cos(angle) * radius,
    dy: Math.sin(angle) * radius,
    scale: 0.64,
  };
}

export interface BoardViewCallbacks {
  onTokenSelect: (tokenId: string) => void;
  onTokenHover?: (move: LegalMove | null) => void;
}

let nextBoardUid = 1;

/**
 * Ornate, responsive 5x5 SVG Chowka Bara board with folk-art safe squares,
 * golden lotus finish center, directional path previews, and 3D-styled jewel tokens.
 */
export class BoardView {
  private container: HTMLElement;
  private svg: SVGSVGElement;
  private uid: string;
  private cellsGroup: SVGGElement;
  private pathHintGroup: SVGGElement;
  private tokensGroup: SVGGElement;
  private fxGroup: SVGGElement;
  private tokenNodes = new Map<string, SVGGElement>();
  private callbacks: BoardViewCallbacks;
  private currentState: GameState | null = null;
  private hoveredTokenId: string | null = null;
  private showPathHints = true;
  private animationsEnabled = true;
  private activeTimelines = new Set<gsap.core.Timeline>();
  private pendingResolvers = new Set<() => void>();
  private activeFxNodes = new Set<SVGElement>();

  constructor(container: HTMLElement, callbacks: BoardViewCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.uid = `b${nextBoardUid++}`;

    this.svg = svgEl('svg', {
      viewBox: `0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`,
      class: 'cb-board-svg',
      role: 'img',
      'aria-label': 'Chowka Bara 5 by 5 Game Board',
    });

    this.buildDefs();
    this.buildFrame();

    this.cellsGroup = svgEl('g', { class: 'cb-cells-layer' });
    this.pathHintGroup = svgEl('g', { class: 'cb-path-hint-layer' });
    this.tokensGroup = svgEl('g', { class: 'cb-tokens-layer' });
    this.fxGroup = svgEl('g', { class: 'cb-fx-layer' });

    this.svg.appendChild(this.cellsGroup);
    this.svg.appendChild(this.pathHintGroup);
    this.svg.appendChild(this.tokensGroup);
    this.svg.appendChild(this.fxGroup);

    this.container.innerHTML = '';
    this.container.appendChild(this.svg);
  }

  public cancelAnimations(): void {
    for (const tl of this.activeTimelines) {
      tl.kill();
    }
    this.activeTimelines.clear();
    for (const fx of this.activeFxNodes) {
      fx.remove();
    }
    this.activeFxNodes.clear();
    const resolvers = Array.from(this.pendingResolvers);
    this.pendingResolvers.clear();
    for (const resolve of resolvers) {
      resolve();
    }
  }

  public setOptions(opts: { showPathHints: boolean; animationsEnabled: boolean }): void {
    this.showPathHints = opts.showPathHints;
    this.animationsEnabled = opts.animationsEnabled;
    if (this.currentState) {
      this.renderPathHints(this.currentState);
    }
  }

  public getCellScreenPosition(coord: Coord): { x: number; y: number } {
    const rect = this.svg.getBoundingClientRect();
    const { x, y } = cellCenter(coord);
    return {
      x: rect.left + (x / VIEWBOX_SIZE) * rect.width,
      y: rect.top + (y / VIEWBOX_SIZE) * rect.height,
    };
  }

  private buildDefs(): void {
    const defs = svgEl('defs');
    const u = this.uid;

    // Warm ivory board gradient
    const boardGrad = svgEl('linearGradient', { id: `cb-ivory-grad-${u}`, x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
    boardGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#FDF8EB' }));
    boardGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#F2E5C7' }));
    defs.appendChild(boardGrad);

    // Safe square subtle warm gold tint
    const safeGrad = svgEl('radialGradient', { id: `cb-safe-grad-${u}`, cx: '50%', cy: '50%', r: '65%' });
    safeGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#FFFDF5' }));
    safeGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#F4DFB4' }));
    defs.appendChild(safeGrad);

    // Center lotus gold gradient
    const centerGrad = svgEl('radialGradient', { id: `cb-center-grad-${u}`, cx: '50%', cy: '50%', r: '65%' });
    centerGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#FEF9C3' }));
    centerGrad.appendChild(svgEl('stop', { offset: '60%', 'stop-color': '#FDE68A' }));
    centerGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#EAB308', 'stop-opacity': '0.68' }));
    defs.appendChild(centerGrad);

    // Frame mahogany/navy-gold bevel
    const frameGrad = svgEl('linearGradient', { id: `cb-frame-grad-${u}`, x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
    frameGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#2B1D14' }));
    frameGrad.appendChild(svgEl('stop', { offset: '50%', 'stop-color': '#1B130F' }));
    frameGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#2E1E14' }));
    defs.appendChild(frameGrad);

    // Gold border gradient
    const goldGrad = svgEl('linearGradient', { id: `cb-gold-grad-${u}`, x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
    goldGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#FDE68A' }));
    goldGrad.appendChild(svgEl('stop', { offset: '45%', 'stop-color': '#D4AF37' }));
    goldGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#926B18' }));
    defs.appendChild(goldGrad);

    // 3D Jewel Token Gradients for each color
    for (const [key, pal] of Object.entries(PLAYER_COLORS)) {
      const grad = svgEl('radialGradient', {
        id: `cb-token-${key}-${u}`,
        cx: '34%',
        cy: '28%',
        r: '72%',
      });
      grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': pal.light }));
      grad.appendChild(svgEl('stop', { offset: '52%', 'stop-color': pal.primary }));
      grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': pal.dark }));
      defs.appendChild(grad);
    }

    // Drop shadow filter for 3D tokens
    const shadow = svgEl('filter', {
      id: `cb-token-shadow-${u}`,
      x: '-30%',
      y: '-30%',
      width: '160%',
      height: '160%',
    });
    shadow.appendChild(svgEl('feDropShadow', { dx: '0', dy: '4', stdDeviation: '3', 'flood-color': '#090D16', 'flood-opacity': '0.45' }));
    defs.appendChild(shadow);

    this.svg.appendChild(defs);
  }

  private buildFrame(): void {
    const u = this.uid;
    const frameGroup = svgEl('g', { class: 'cb-board-frame' });

    // Outer rich wooden-gold frame
    frameGroup.appendChild(
      svgEl('rect', {
        x: 4,
        y: 4,
        width: VIEWBOX_SIZE - 8,
        height: VIEWBOX_SIZE - 8,
        rx: 26,
        fill: `url(#cb-frame-grad-${u})`,
        stroke: `url(#cb-gold-grad-${u})`,
        'stroke-width': 3.5,
      })
    );

    // Inner decorative gold pinstripe
    frameGroup.appendChild(
      svgEl('rect', {
        x: 15,
        y: 15,
        width: VIEWBOX_SIZE - 30,
        height: VIEWBOX_SIZE - 30,
        rx: 18,
        fill: 'none',
        stroke: '#D4AF37',
        'stroke-opacity': 0.35,
        'stroke-width': 1.2,
      })
    );

    // Corner folk-art diamond ornaments
    const corners = [
      [18, 18],
      [VIEWBOX_SIZE - 18, 18],
      [18, VIEWBOX_SIZE - 18],
      [VIEWBOX_SIZE - 18, VIEWBOX_SIZE - 18],
    ];
    for (const [cx, cy] of corners) {
      frameGroup.appendChild(
        svgEl('polygon', {
          points: `${cx},${cy - 5} ${cx + 5},${cy} ${cx},${cy + 5} ${cx - 5},${cy}`,
          fill: '#D4AF37',
          opacity: 0.75,
        })
      );
    }

    // Main ivory board surface
    frameGroup.appendChild(
      svgEl('rect', {
        x: BOARD_PADDING,
        y: BOARD_PADDING,
        width: GRID_PX,
        height: GRID_PX,
        rx: 10,
        fill: `url(#cb-ivory-grad-${u})`,
        stroke: '#B08943',
        'stroke-width': 2.2,
      })
    );

    this.svg.appendChild(frameGroup);
  }

  /**
   * Render all 25 squares with traditional folk-art crossed safe squares,
   * player seat home badges, subtle path flow markers, and central golden lotus.
   */
  private renderCells(state: GameState | null): void {
    const u = this.uid;
    this.cellsGroup.innerHTML = '';

    const seatColorMap = new Map<number, string>();
    if (state) {
      for (const p of state.players) {
        seatColorMap.set(p.seatIndex, PLAYER_COLORS[p.color].primary);
      }
    } else {
      // Decorative preview colors for title backdrop
      seatColorMap.set(0, PLAYER_COLORS.ruby.primary);
      seatColorMap.set(1, PLAYER_COLORS.emerald.primary);
      seatColorMap.set(2, PLAYER_COLORS.royal.primary);
      seatColorMap.set(3, PLAYER_COLORS.gold.primary);
    }

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const coord = { row: r, col: c };
        const x = BOARD_PADDING + c * CELL_SIZE;
        const y = BOARD_PADDING + r * CELL_SIZE;
        const cx = x + CELL_SIZE / 2;
        const cy = y + CELL_SIZE / 2;

        const isCenter = isCenterSquare(coord);
        const isHome = isHomeSquare(coord);
        const isInnerRing = r >= 1 && r <= 3 && c >= 1 && c <= 3 && !isCenter;

        const cellG = svgEl('g', {
          class: `cb-cell ${isCenter ? 'cb-cell-center' : isHome ? 'cb-cell-safe' : ''}`,
          'data-row': r,
          'data-col': c,
        });

        // Base square fill
        let fill = (r + c) % 2 === 0 ? '#FAF3E0' : '#F3E7CC';
        if (isInnerRing) {
          fill = (r + c) % 2 === 0 ? '#F7EBD1' : '#EFE0BE';
        }
        if (isHome) fill = `url(#cb-safe-grad-${u})`;
        if (isCenter) fill = `url(#cb-center-grad-${u})`;

        cellG.appendChild(
          svgEl('rect', {
            x: x + 1,
            y: y + 1,
            width: CELL_SIZE - 2,
            height: CELL_SIZE - 2,
            rx: 4,
            fill,
            stroke: '#C5A367',
            'stroke-width': 1.2,
          })
        );

        if (isHome) {
          const seatIdx = getHomeSeatAtCoord(coord);
          const seatColor = seatColorMap.get(seatIdx) || '#B45309';

          // Subtle colored border frame for active player's home square
          cellG.appendChild(
            svgEl('rect', {
              x: x + 5,
              y: y + 5,
              width: CELL_SIZE - 10,
              height: CELL_SIZE - 10,
              rx: 5,
              fill: 'none',
              stroke: seatColor,
              'stroke-opacity': seatColorMap.has(seatIdx) ? 0.55 : 0.25,
              'stroke-width': 2.2,
            })
          );

          // Traditional Chowka Bara diagonal X cross (safe square symbol)
          cellG.appendChild(
            svgEl('line', {
              x1: x + 10,
              y1: y + 10,
              x2: x + CELL_SIZE - 10,
              y2: y + CELL_SIZE - 10,
              stroke: '#B45309',
              'stroke-opacity': 0.42,
              'stroke-width': 2,
            })
          );
          cellG.appendChild(
            svgEl('line', {
              x1: x + CELL_SIZE - 10,
              y1: y + 10,
              x2: x + 10,
              y2: y + CELL_SIZE - 10,
              stroke: '#B45309',
              'stroke-opacity': 0.42,
              'stroke-width': 2,
            })
          );

          // Folk-art lotus diamond rosette in center of safe square
          const rosette = svgEl('g', { opacity: 0.55 });
          rosette.appendChild(
            svgEl('polygon', {
              points: `${cx},${cy - 18} ${cx + 18},${cy} ${cx},${cy + 18} ${cx - 18},${cy}`,
              fill: 'none',
              stroke: seatColor,
              'stroke-width': 1.6,
            })
          );
          rosette.appendChild(
            svgEl('circle', {
              cx,
              cy,
              r: 6,
              fill: seatColor,
              opacity: 0.45,
            })
          );
          cellG.appendChild(rosette);

          // Small "SAFE" / Home edge notch indicator outside the square
          const edgeOffsets: Record<number, { x: number; y: number }> = {
            0: { x: cx, y: y + CELL_SIZE + 12 },
            1: { x: x + CELL_SIZE + 12, y: cy },
            2: { x: cx, y: y - 12 },
            3: { x: x - 12, y: cy },
          };
          const dot = edgeOffsets[seatIdx];
          if (dot && seatColorMap.has(seatIdx)) {
            cellG.appendChild(
              svgEl('circle', {
                cx: dot.x,
                cy: dot.y,
                r: 5.5,
                fill: seatColor,
                stroke: '#FDE68A',
                'stroke-width': 1.5,
              })
            );
          }
        } else if (isCenter) {
          // Ornate Central Finishing Square — Golden 8-Petal Lotus Mandala
          cellG.appendChild(
            svgEl('rect', {
              x: x + 4,
              y: y + 4,
              width: CELL_SIZE - 8,
              height: CELL_SIZE - 8,
              rx: 6,
              fill: 'none',
              stroke: '#B45309',
              'stroke-width': 2,
              'stroke-opacity': 0.7,
            })
          );

          // Diagonal X under the lotus
          cellG.appendChild(
            svgEl('line', {
              x1: x + 10,
              y1: y + 10,
              x2: x + CELL_SIZE - 10,
              y2: y + CELL_SIZE - 10,
              stroke: '#B45309',
              'stroke-opacity': 0.3,
              'stroke-width': 1.5,
            })
          );
          cellG.appendChild(
            svgEl('line', {
              x1: x + CELL_SIZE - 10,
              y1: y + 10,
              x2: x + 10,
              y2: y + CELL_SIZE - 10,
              stroke: '#B45309',
              'stroke-opacity': 0.3,
              'stroke-width': 1.5,
            })
          );

          // 8 Lotus petals
          for (let i = 0; i < 8; i++) {
            const angle = i * 45;
            cellG.appendChild(
              svgEl('ellipse', {
                cx,
                cy: cy - 20,
                rx: 8,
                ry: 17,
                fill: i % 2 === 0 ? '#D97706' : '#F59E0B',
                'fill-opacity': 0.32,
                stroke: '#92400E',
                'stroke-width': 1.1,
                'stroke-opacity': 0.55,
                transform: `rotate(${angle} ${cx} ${cy})`,
              })
            );
          }
          // Center jewel
          cellG.appendChild(
            svgEl('circle', {
              cx,
              cy,
              r: 12,
              fill: '#FEF3C7',
              stroke: '#B45309',
              'stroke-width': 2,
            })
          );
          cellG.appendChild(
            svgEl('circle', {
              cx,
              cy,
              r: 5,
              fill: '#D97706',
            })
          );
        } else {
          // Subtle inner corner dot motif on regular squares
          cellG.appendChild(
            svgEl('circle', {
              cx,
              cy,
              r: 2.2,
              fill: '#B08943',
              opacity: 0.25,
            })
          );
        }

        this.cellsGroup.appendChild(cellG);
      }
    }

    // Subtle divider border around inner 3x3 ring to highlight outer vs inner track
    this.cellsGroup.appendChild(
      svgEl('rect', {
        x: BOARD_PADDING + CELL_SIZE,
        y: BOARD_PADDING + CELL_SIZE,
        width: CELL_SIZE * 3,
        height: CELL_SIZE * 3,
        rx: 4,
        fill: 'none',
        stroke: '#92400E',
        'stroke-opacity': 0.45,
        'stroke-width': 2.5,
        'stroke-dasharray': '8 5',
      })
    );
  }

  public renderPreviewBoard(): void {
    this.currentState = null;
    this.renderCells(null);
    this.pathHintGroup.innerHTML = '';
    this.tokensGroup.innerHTML = '';
    this.tokenNodes.clear();

    // Place 4 decorative tokens on the 4 home squares for the live title backdrop
    const seats = [
      { seat: 0, color: 'ruby' as const },
      { seat: 1, color: 'emerald' as const },
      { seat: 2, color: 'royal' as const },
      { seat: 3, color: 'gold' as const },
    ];
    for (const s of seats) {
      const coord = getCoordForStep(s.seat, 0);
      const center = cellCenter(coord);
      for (let t = 0; t < 4; t++) {
        const off = getStackOffset(t, 4);
        const node = this.createTokenSvg(s.color, t + 1, false);
        node.setAttribute('transform', `translate(${center.x + off.dx}, ${center.y + off.dy}) scale(${off.scale})`);
        this.tokensGroup.appendChild(node);
      }
    }
  }

  public render(state: GameState): void {
    this.currentState = state;
    this.renderCells(state);
    this.renderPathHints(state);
    this.renderTokens(state);
  }

  private renderPathHints(state: GameState): void {
    this.pathHintGroup.innerHTML = '';
    if (!this.showPathHints) return;
    if (state.phase !== 'SELECTING_MOVE' || state.legalMoves.length === 0) return;

    const activePlayer = state.players[state.currentPlayerIndex];
    if (activePlayer.isAI) return;

    const hoveredMove = this.hoveredTokenId
      ? state.legalMoves.find((m) => m.tokenId === this.hoveredTokenId)
      : null;

    // Highlight all legal destination squares subtly
    for (const move of state.legalMoves) {
      const destCenter = cellCenter(move.destination);
      const isFocused = hoveredMove?.tokenId === move.tokenId;
      const isCapture = move.willCapture.length > 0;
      const ringColor = isCapture ? '#E11D48' : move.willFinish ? '#F59E0B' : '#059669';

      const destG = svgEl('g', { class: 'cb-dest-indicator', style: 'cursor:pointer' });
      destG.appendChild(
        svgEl('rect', {
          x: destCenter.x - CELL_SIZE / 2 + 5,
          y: destCenter.y - CELL_SIZE / 2 + 5,
          width: CELL_SIZE - 10,
          height: CELL_SIZE - 10,
          rx: 8,
          fill: ringColor,
          'fill-opacity': isFocused ? 0.24 : 0.12,
          stroke: ringColor,
          'stroke-width': isFocused ? 3.2 : 2,
          'stroke-dasharray': isFocused ? 'none' : '6 4',
        })
      );

      // Clicking destination directly also executes that move when unambiguous
      destG.addEventListener('click', () => {
        this.callbacks.onTokenSelect(move.tokenId);
      });
      this.pathHintGroup.appendChild(destG);
    }

    // Draw step-by-step dotted trail for hovered (or single) legal move
    const focusMove = hoveredMove ?? (state.legalMoves.length === 1 ? state.legalMoves[0] : null);
    if (focusMove && focusMove.pathCoords.length > 0) {
      const startCoord = getCoordForStep(activePlayer.seatIndex, focusMove.fromStep);
      const pts = [startCoord, ...focusMove.pathCoords].map(cellCenter);
      const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

      this.pathHintGroup.appendChild(
        svgEl('path', {
          d,
          fill: 'none',
          stroke: PLAYER_COLORS[activePlayer.color].primary,
          'stroke-width': 4,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'stroke-dasharray': '8 8',
          opacity: 0.78,
        })
      );
    }
  }

  private renderTokens(state: GameState): void {
    const legalByToken = new Map<string, LegalMove>();
    const currentPlayer = state.players[state.currentPlayerIndex];
    const allowClick = state.phase === 'SELECTING_MOVE' && !currentPlayer.isAI;

    if (allowClick) {
      for (const m of state.legalMoves) {
        legalByToken.set(m.tokenId, m);
      }
    }

    // Group tokens by board square for neat stacking
    const cellBuckets = new Map<string, { token: TokenState; player: PlayerState }[]>();
    for (const player of state.players) {
      for (const token of player.tokens) {
        const coord = getCoordForStep(player.seatIndex, token.stepIndex);
        const key = coordKey(coord);
        const list = cellBuckets.get(key) ?? [];
        list.push({ token, player });
        cellBuckets.set(key, list);
      }
    }

    this.tokensGroup.innerHTML = '';
    this.tokenNodes.clear();

    // Render non-movable tokens first, then movable tokens on top so they're always easy to tap
    const drawQueue: {
      token: TokenState;
      player: PlayerState;
      x: number;
      y: number;
      scale: number;
      legalMove: LegalMove | undefined;
    }[] = [];

    for (const [, bucket] of cellBuckets) {
      bucket.forEach((item, idx) => {
        const coord = getCoordForStep(item.player.seatIndex, item.token.stepIndex);
        const center = cellCenter(coord);
        const off = getStackOffset(idx, bucket.length);
        drawQueue.push({
          ...item,
          x: center.x + off.dx,
          y: center.y + off.dy,
          scale: off.scale,
          legalMove: legalByToken.get(item.token.id),
        });
      });
    }

    drawQueue.sort((a, b) => Number(Boolean(a.legalMove)) - Number(Boolean(b.legalMove)));

    for (const item of drawQueue) {
      const isSelectable = Boolean(item.legalMove);
      const isFinished = item.token.stepIndex >= FINISH_STEP_INDEX;
      const g = this.createTokenSvg(item.player.color, item.token.tokenIndex + 1, isSelectable, isFinished);
      g.setAttribute('transform', `translate(${item.x}, ${item.y}) scale(${item.scale})`);
      g.setAttribute('data-token-id', item.token.id);

      if (isSelectable && item.legalMove) {
        g.style.cursor = 'pointer';
        const move = item.legalMove;
        g.addEventListener('click', (e) => {
          e.stopPropagation();
          this.hoveredTokenId = null;
          this.callbacks.onTokenSelect(move.tokenId);
        });
        g.addEventListener('pointerenter', () => {
          this.hoveredTokenId = move.tokenId;
          this.renderPathHints(state);
          this.callbacks.onTokenHover?.(move);
        });
        g.addEventListener('pointerleave', () => {
          if (this.hoveredTokenId === move.tokenId) {
            this.hoveredTokenId = null;
            this.renderPathHints(state);
            this.callbacks.onTokenHover?.(null);
          }
        });
      }

      this.tokensGroup.appendChild(g);
      this.tokenNodes.set(item.token.id, g);
    }
  }

  private createTokenSvg(
    color: PlayerState['color'],
    numberLabel: number,
    isSelectable: boolean,
    isFinished = false
  ): SVGGElement {
    const pal = PLAYER_COLORS[color];
    const g = svgEl('g', {
      class: `cb-token ${isSelectable ? 'cb-token-selectable' : ''} ${isFinished ? 'cb-token-finished' : ''}`,
    });

    // Pulsing golden selection halo for legal moves
    if (isSelectable) {
      g.appendChild(
        svgEl('circle', {
          cx: 0,
          cy: 0,
          r: 29,
          fill: 'none',
          stroke: '#F59E0B',
          'stroke-width': 3.5,
          class: 'cb-token-pulse',
        })
      );
      // Enlarged invisible hit area for effortless mobile tapping
      g.appendChild(
        svgEl('circle', {
          cx: 0,
          cy: 0,
          r: 34,
          fill: 'transparent',
        })
      );
    }

    // 3D base rim / pedestal shadow
    g.appendChild(
      svgEl('circle', {
        cx: 0,
        cy: 3.5,
        r: 22,
        fill: pal.dark,
        filter: `url(#cb-token-shadow-${this.uid})`,
      })
    );

    // Metallic gold outer bezel
    g.appendChild(
      svgEl('circle', {
        cx: 0,
        cy: 0,
        r: 22,
        fill: `url(#cb-token-${color}-${this.uid})`,
        stroke: isSelectable ? '#FEF08A' : '#F3D078',
        'stroke-width': isSelectable ? 3 : 2.2,
      })
    );

    // Inner recessed jewel ring
    g.appendChild(
      svgEl('circle', {
        cx: 0,
        cy: 0,
        r: 14.5,
        fill: 'none',
        stroke: 'rgba(255,255,255,0.45)',
        'stroke-width': 1.4,
      })
    );

    // Top-left glossy specular highlight
    g.appendChild(
      svgEl('ellipse', {
        cx: -6.5,
        cy: -7.5,
        rx: 7,
        ry: 4.2,
        fill: 'rgba(255,255,255,0.48)',
        transform: 'rotate(-28 -6.5 -7.5)',
      })
    );

    // Subtle token index or crown star if finished
    const txt = svgEl('text', {
      x: 0,
      y: 4.5,
      'text-anchor': 'middle',
      fill: '#FFFFFF',
      'font-size': isFinished ? '14' : '12',
      'font-weight': '700',
      'font-family': "'Varela Round', sans-serif",
      style: 'pointer-events:none; text-shadow: 0 1px 2px rgba(0,0,0,0.65);',
    });
    txt.textContent = isFinished ? '★' : String(numberLabel);
    g.appendChild(txt);

    return g;
  }

  /**
   * Animate a token hopping square-by-square along its path using GSAP,
   * and if opponent tokens are captured, step them backward along their own path back to home.
   */
  public async animateMove(
    result: MoveResult,
    onStepHop?: (stepIdx: number) => void,
    onCaptureImpact?: () => void,
    onCaptureStep?: (stepIdx: number, totalSteps: number) => void
  ): Promise<void> {
    if (!this.animationsEnabled || result.pathCoords.length === 0) {
      if (result.capturedTokens.length > 0) {
        onCaptureImpact?.();
      }
      return;
    }

    const node = this.tokenNodes.get(result.movedTokenId);
    if (!node) return;

    // Bring moving token to front
    this.tokensGroup.appendChild(node);

    const hopDuration = result.pathCoords.length > 4 ? 0.11 : 0.14;

    for (let i = 0; i < result.pathCoords.length; i++) {
      const target = cellCenter(result.pathCoords[i]);
      onStepHop?.(i);

      await new Promise<void>((resolve) => {
        const finish = () => {
          this.pendingResolvers.delete(finish);
          this.activeTimelines.delete(tl);
          resolve();
        };
        this.pendingResolvers.add(finish);
        const tl = gsap.timeline({ onComplete: finish });
        this.activeTimelines.add(tl);
        tl.to(node, {
          attr: { transform: `translate(${target.x}, ${target.y - 16}) scale(1.14)` },
          duration: hopDuration * 0.52,
          ease: 'power2.out',
        });
        tl.to(node, {
          attr: { transform: `translate(${target.x}, ${target.y}) scale(1.0)` },
          duration: hopDuration * 0.48,
          ease: 'bounce.out',
        });
      });
    }

    const dest = result.pathCoords[result.pathCoords.length - 1] ?? CENTER_COORD;

    // If opponent tokens were captured, fire impact feedback and step them backward along their path to home
    if (result.capturedTokens.length > 0) {
      this.spawnRingFlash(dest, '#E11D48');
      onCaptureImpact?.();
      await this.animateCapturedReturnHome(result.capturedTokens, dest, onCaptureStep);
    } else if (result.tokenFinished) {
      this.spawnRingFlash(dest, '#F59E0B');
    }
  }

  /**
   * Animates captured tokens stepping backward square-by-square along their own
   * predefined movement path from their current step index down to 0 (home square).
   */
  private async animateCapturedReturnHome(
    capturedTokens: TokenState[],
    fromCoord: Coord,
    onCaptureStep?: (stepIdx: number, totalSteps: number) => void
  ): Promise<void> {
    if (!this.currentState) return;
    const startPt = cellCenter(fromCoord);

    const retreats = capturedTokens.map((cap, idx) => {
      const capNode = this.tokenNodes.get(cap.id);
      const owner = this.currentState?.players.find((p) => p.id === cap.playerId);
      if (!capNode || !owner) return Promise.resolve();

      const returnCoords = getReturnPathSegment(owner.seatIndex, cap.stepIndex);
      const homeCoord = getCoordForStep(owner.seatIndex, 0);
      const homeCenter = cellCenter(homeCoord);
      const offset = getStackOffset(cap.tokenIndex, 4);
      const endPt = { x: homeCenter.x + offset.dx, y: homeCenter.y + offset.dy };
      const pal = PLAYER_COLORS[owner.color];

      // Bring captured chip above all other tokens so its retreat along the path is clearly visible
      this.tokensGroup.appendChild(capNode);

      // Subtle dashed polyline tracing the exact backward movement path to home
      let trailPath: SVGPathElement | null = null;
      if (returnCoords.length > 0) {
        const trailPoints = [
          startPt,
          ...returnCoords.slice(0, -1).map(cellCenter),
          endPt,
        ];
        const d = trailPoints
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(' ');
        trailPath = svgEl('path', {
          d,
          fill: 'none',
          stroke: pal.light,
          'stroke-width': 3.2,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'stroke-dasharray': '6 6',
          opacity: 0.72,
        });
        this.fxGroup.appendChild(trailPath);
        this.activeFxNodes.add(trailPath);
      }

      return new Promise<void>((resolve) => {
        const cleanupTrail = () => {
          if (trailPath) {
            this.activeFxNodes.delete(trailPath);
            trailPath.remove();
          }
        };

        const finish = () => {
          this.pendingResolvers.delete(finish);
          this.activeTimelines.delete(tl);
          cleanupTrail();
          this.spawnRingFlash(homeCoord, pal.primary);
          resolve();
        };

        this.pendingResolvers.add(finish);
        const tl = gsap.timeline({
          delay: idx * 0.06,
          onComplete: finish,
        });
        this.activeTimelines.add(tl);

        // Quick knockback pop on capture impact
        tl.to(capNode, {
          attr: { transform: `translate(${startPt.x}, ${startPt.y - 10}) scale(1.18)` },
          duration: 0.09,
          ease: 'power2.out',
        });

        if (returnCoords.length === 0) {
          tl.to(capNode, {
            attr: { transform: `translate(${endPt.x}, ${endPt.y}) scale(${offset.scale})` },
            duration: 0.16,
            ease: 'bounce.out',
          });
          return;
        }

        // Dynamic snappy per-step duration: crisp for short retreats, fast enough to never stall on long retreats
        const stepDuration = Math.max(0.045, Math.min(0.09, 1.05 / returnCoords.length));

        for (let i = 0; i < returnCoords.length; i++) {
          const isFinal = i === returnCoords.length - 1;
          const target = isFinal ? endPt : cellCenter(returnCoords[i]);
          const targetScale = isFinal ? offset.scale : 0.96;
          const hopLift = isFinal ? 12 : 9;
          const hopScale = isFinal ? 1.08 : 1.05;

          if (
            idx === 0 &&
            onCaptureStep &&
            (returnCoords.length <= 10 || i % 2 === 0 || isFinal)
          ) {
            const stepIdx = i;
            const totalSteps = returnCoords.length;
            tl.call(() => onCaptureStep(stepIdx, totalSteps));
          }

          tl.to(capNode, {
            attr: {
              transform: `translate(${target.x.toFixed(1)}, ${(target.y - hopLift).toFixed(1)}) scale(${hopScale})`,
            },
            duration: stepDuration * 0.48,
            ease: 'power2.out',
          });

          tl.to(capNode, {
            attr: {
              transform: `translate(${target.x.toFixed(1)}, ${target.y.toFixed(1)}) scale(${targetScale})`,
            },
            duration: stepDuration * 0.52,
            ease: isFinal ? 'bounce.out' : 'power2.in',
          });
        }

        if (trailPath) {
          const fadeDuration = Math.min(0.35, stepDuration * returnCoords.length * 0.5);
          tl.to(
            trailPath,
            {
              opacity: 0,
              duration: fadeDuration,
              ease: 'power1.in',
            },
            `-=${fadeDuration}`
          );
        }
      });
    });

    await Promise.all(retreats);
  }

  private spawnRingFlash(coord: Coord, color: string): void {
    const { x, y } = cellCenter(coord);
    const ring = svgEl('circle', {
      cx: x,
      cy: y,
      r: 16,
      fill: 'none',
      stroke: color,
      'stroke-width': 4,
      opacity: 0.95,
    });
    this.fxGroup.appendChild(ring);
    gsap.to(ring, {
      attr: { r: 54 },
      opacity: 0,
      duration: 0.55,
      ease: 'power2.out',
      onComplete: () => ring.remove(),
    });
  }
}
