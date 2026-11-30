import type { Body } from 'planck';
import type { GameEvent } from './board';
import type { Params } from './config';
import { ARCANE_COLOR, ELEMENT_COLOR } from './spells';

interface Wobble {
  t: number;
  dur: number;
  amp: number; // em blocos
  phase: number;
}

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number; // raio em blocos
  color: string; // "r,g,b"
  gravity: number; // blocos/s² (negativo = sobe)
  grow: boolean; // fumaça cresce; faísca encolhe
}

const WOBBLE_FREQ = 28; // tremidas por segundo (rápido, estilo "boing")
const SHAKE_DUR = 0.22;

/** Efeitos só visuais: não mexem na física. */
export class Effects {
  private wobbles = new Map<Body, Wobble>();
  private puffs: Puff[] = [];
  private shakeT = 0;
  private shakeAmp = 0;
  shakeX = 0;
  shakeY = 0;
  /** clarão branco na tela (0..1), usado pelo raio */
  flash = 0;

  constructor(private p: Params) {}

  /** offsetX: posição da ilha do tabuleiro que gerou o evento (as posições do evento são locais) */
  handle(ev: GameEvent, offsetX: number, shakeWeight = 1) {
    const p = this.p;
    const sw = shakeWeight;
    switch (ev.type) {
      case 'land':
      case 'hit':
        return this.handleImpact(ev, offsetX, sw);
      case 'explode':
        this.shake(0.15 * p.shakeAmount * sw);
        this.burst(ev.x + offsetX, ev.y, 18, '255,140,40', 4, 0.35, -2, false);
        this.burst(ev.x + offsetX, ev.y, 10, '255,220,120', 3, 0.25, -1, false);
        this.burst(ev.x + offsetX, ev.y, 8, '90,80,90', 1.5, 0.35, -1.5, true);
        return;
      case 'bubblePop':
        this.shake(0.06 * p.shakeAmount * sw);
        this.burst(ev.x + offsetX, ev.y, 24, '120,190,255', 5, 0.2, 6, false);
        return;
      case 'liquefy':
        for (const pt of ev.points) this.burst(pt.x + offsetX, pt.y, 5, '110,190,255', 2.5, 0.18, 6, false);
        return;
      case 'curseCast':
        if (!ev.blocked && ev.target) this.burst(ev.target.x + offsetX, ev.target.y, 10, '214,48,74', 2.5, 0.16, -1, false);
        return;
      case 'curseSent':
        return;
      case 'lightning':
        this.flash = 1;
        this.shake(0.2 * p.shakeAmount * sw);
        this.burst(ev.x + offsetX, ev.y, 20, '255,250,200', 6, 0.15, 4, false);
        this.burst(ev.x + offsetX, ev.y, 8, '60,55,60', 1.5, 0.3, -1.5, true);
        return;
      case 'meteorHit':
        this.shake(0.16 * p.shakeAmount * sw);
        this.burst(ev.x + offsetX, ev.y, 16, '255,120,30', 4.5, 0.22, 5, false);
        this.burst(ev.x + offsetX, ev.y, 10, '70,60,60', 1.5, 0.35, -1.2, true);
        return;
      case 'crumble':
        this.burst(ev.x + offsetX, ev.y, 26, '70,65,65', 2.2, 0.18, 2.5, false);
        this.burst(ev.x + offsetX, ev.y, 10, '150,145,140', 1.2, 0.3, -0.8, true);
        return;
      case 'cast': {
        const c = hexToRgb(ev.spell.arcane ? ARCANE_COLOR : ELEMENT_COLOR[ev.spell.element]);
        if (ev.target) this.burst(ev.target.x + offsetX, ev.target.y, ev.spell.arcane ? 22 : 12, c, 3, 0.18, -1, false);
        return;
      }
      default:
        return;
    }
  }

  private burst(x: number, y: number, n: number, color: string, speed: number, size: number, gravity: number, grow: boolean) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.6);
      const max = 0.35 + Math.random() * 0.35;
      this.puffs.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: max, max,
        size: size * (0.6 + Math.random() * 0.6), color, gravity, grow,
      });
    }
  }

  private handleImpact(ev: Extract<GameEvent, { type: 'land' | 'hit' }>, offsetX: number, sw: number) {
    const points = offsetX ? ev.points.map((pt) => ({ x: pt.x + offsetX, y: pt.y })) : ev.points;
    const p = this.p;
    const s = ev.strength;
    if (ev.type === 'land') {
      this.shake(0.05 * s * p.shakeAmount * sw);
      for (const b of ev.bodies) this.wobble(b, 0.035 * s * p.wobbleAmount, 0.25);
      this.dust(points, Math.round((3 + 4 * s) * p.dustAmount), 0.8 + s);
    } else {
      this.shake(0.12 * s * p.shakeAmount * sw);
      for (const b of ev.bodies) this.wobble(b, 0.08 * s * p.wobbleAmount, 0.35);
      this.dust(points, Math.round((4 + 4 * s) * p.dustAmount), 1.2 + s);
    }
  }

  private shake(amp: number) {
    if (amp <= 0) return;
    this.shakeAmp = Math.max(this.shakeAmp * (this.shakeT / SHAKE_DUR), amp);
    this.shakeT = SHAKE_DUR;
  }

  private wobble(b: Body, amp: number, dur: number) {
    if (amp <= 0) return;
    this.wobbles.set(b, { t: dur, dur, amp, phase: Math.random() * Math.PI * 2 });
  }

  private dust(points: { x: number; y: number }[], count: number, spread: number) {
    if (count <= 0 || points.length === 0) return;
    for (let i = 0; i < count; i++) {
      const pt = points[i % points.length];
      const side = Math.random() < 0.5 ? -1 : 1;
      const max = 0.4 + Math.random() * 0.35;
      this.puffs.push({
        x: pt.x + (Math.random() - 0.5) * 0.3,
        y: pt.y + (Math.random() - 0.5) * 0.15,
        vx: side * (0.6 + Math.random()) * spread,
        vy: 0.3 + Math.random() * 0.7,
        life: max,
        max,
        size: 0.12 + Math.random() * 0.12,
        color: '245,240,230',
        gravity: 0,
        grow: true,
      });
    }
  }

  update(dt: number) {
    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      const k = this.shakeAmp * (this.shakeT / SHAKE_DUR);
      this.shakeX = (Math.random() * 2 - 1) * k;
      this.shakeY = (Math.random() * 2 - 1) * k;
    } else {
      this.shakeX = this.shakeY = 0;
    }
    for (const [b, w] of this.wobbles) {
      w.t -= dt;
      if (w.t <= 0) this.wobbles.delete(b);
    }
    for (const pf of this.puffs) {
      pf.life -= dt;
      pf.x += pf.vx * dt;
      pf.y += pf.vy * dt;
      const drag = Math.exp(-4 * dt);
      pf.vx *= drag;
      pf.vy = pf.vy * drag - pf.gravity * dt;
    }
    this.puffs = this.puffs.filter((pf) => pf.life > 0);
  }

  /** deslocamento visual (blocos) e giro (rad) de uma peça tremendo */
  offset(b: Body): { dx: number; rot: number } {
    const w = this.wobbles.get(b);
    if (!w) return { dx: 0, rot: 0 };
    const decay = w.t / w.dur;
    const osc = Math.sin((w.dur - w.t) * WOBBLE_FREQ * Math.PI * 2 + w.phase);
    return { dx: osc * w.amp * decay, rot: osc * w.amp * 0.4 * decay };
  }

  drawDust(ctx: CanvasRenderingContext2D, toX: (x: number) => number, toY: (y: number) => number, ppu: number) {
    // cor fixa (em cache) por partícula + globalAlpha: nada de montar rgba() a cada partícula
    let style = '';
    for (const pf of this.puffs) {
      const t = pf.life / pf.max; // 1 -> 0
      const r = Math.max(1, pf.size * (pf.grow ? 1.6 - 0.6 * t : t) * ppu);
      ctx.globalAlpha = (pf.grow ? 0.55 : 0.95) * t;
      const c = rgbStyle(pf.color);
      if (c !== style) ctx.fillStyle = style = c;
      const x = toX(pf.x), y = toY(pf.y);
      if (r < SMALL_PUFF_PX) {
        // partícula pequena: um quadrado de área parecida custa bem menos que um arco
        const s = r * 1.77;
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  clear() {
    this.wobbles.clear();
    this.puffs = [];
    this.shakeT = 0;
  }
}

/** raio (px) abaixo do qual a partícula vira fillRect */
const SMALL_PUFF_PX = 2.5;
const rgbCache = new Map<string, string>();
/** "r,g,b" → "rgb(r,g,b)", montado uma vez por cor */
function rgbStyle(color: string) {
  let s = rgbCache.get(color);
  if (!s) rgbCache.set(color, (s = `rgb(${color})`));
  return s;
}

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}
