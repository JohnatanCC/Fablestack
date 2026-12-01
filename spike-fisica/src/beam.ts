// Feixe mágico em pixel art: da ponta da arma do cavaleiro até o alvo da magia.
// Tudo é desenhado em "pixels de sprite" (quadrados de ppu / 32, a escala das peças e do cenário),
// sem gradiente nem linha suave. Fases: carga (partículas indo para a ponta da arma, durante o atraso
// do lançamento) → disparo (BEAM_FIRE: grosso, miolo branco, clarão no alvo) → dissipação (BEAM_FADE:
// afina e some).

import type { SpellElement } from './spells';

export type BeamKind = 'fire' | 'water' | 'air' | 'earth' | 'life' | 'arcane' | 'curse';

/** maldição ganha de arcano, que ganha do elemento */
export function beamKind(element: SpellElement, arcane: boolean, curse: boolean): BeamKind {
  if (curse) return 'curse';
  if (arcane) return 'arcane';
  return element;
}

export const BEAM_FIRE = 0.15;
export const BEAM_FADE = 0.2;
const BEAM_LIFE = BEAM_FIRE + BEAM_FADE;
/** 1 pixel de sprite em blocos */
const SP = 1 / 32;

/**
 * Pontos ao longo do segmento, um por "célula" de lado `cell` no eixo que mais anda (algoritmo DDA):
 * o primeiro é a origem, o último é o alvo, e duas células seguidas nunca são a mesma.
 */
export function beamCells(x0: number, y0: number, x1: number, y1: number, cell: number): { x: number; y: number }[] {
  const dx = x1 - x0, dy = y1 - y0;
  const n = Math.max(1, Math.round(Math.max(Math.abs(dx), Math.abs(dy)) / cell));
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i <= n; i++) out.push({ x: x0 + (dx * i) / n, y: y0 + (dy * i) / n });
  return out;
}

interface Palette { edge: string; body: string; core: string; accent: string; thick: number }
const PALETTE: Record<BeamKind, Palette> = {
  fire: { edge: '#8a1e0a', body: '#ff7a2a', core: '#ffe27a', accent: '#ffb84a', thick: 14 },
  water: { edge: '#16408a', body: '#4aa8ff', core: '#d6f0ff', accent: '#a9d4f5', thick: 12 },
  air: { edge: '#5a8fb0', body: '#bfeaff', core: '#ffffff', accent: '#ffffff', thick: 11 },
  earth: { edge: '#3f5a1a', body: '#9ccc4f', core: '#eaffc0', accent: '#8a5a2a', thick: 14 },
  life: { edge: '#1f7a3a', body: '#4ee07a', core: '#eaffe8', accent: '#ffffff', thick: 12 },
  arcane: { edge: '#4a1f8a', body: '#c07bff', core: '#f4e8ff', accent: '#ffe27a', thick: 18 },
  curse: { edge: '#2a0a12', body: '#d6304a', core: '#120408', accent: '#ff6b8a', thick: 10 },
};

interface Beam { x0: number; y0: number; x1: number; y1: number; kind: BeamKind; age: number; seed: number }
interface Particle { x: number; y: number; tx: number; ty: number; age: number; life: number; color: string }

function hash(i: number) {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export class Beams {
  private beams: Beam[] = [];
  private parts: Particle[] = [];
  private seq = 0;
  private chargeAcc = 0;

  add(b: { x0: number; y0: number; x1: number; y1: number; kind: BeamKind }) {
    this.beams.push({ ...b, age: 0, seed: this.seq++ });
  }

  /** carga: quadradinhos da cor da magia sendo sugados para (x, y); chamar a cada quadro do atraso */
  charge(x: number, y: number, kind: BeamKind, dt: number) {
    this.chargeAcc += dt * 45;
    const pal = PALETTE[kind];
    while (this.chargeAcc >= 1) {
      this.chargeAcc -= 1;
      const a = Math.random() * Math.PI * 2;
      const r = 0.7 + Math.random() * 0.5;
      this.parts.push({
        x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, tx: x, ty: y, age: 0, life: 0.25 + Math.random() * 0.1,
        color: Math.random() < 0.3 ? pal.core : pal.body,
      });
    }
  }

  update(dt: number) {
    for (const b of this.beams) b.age += dt;
    this.beams = this.beams.filter((b) => b.age < BEAM_LIFE);
    for (const p of this.parts) p.age += dt;
    this.parts = this.parts.filter((p) => p.age < p.life);
  }

  get count() {
    return this.beams.length;
  }

  get particleCount() {
    return this.parts.length;
  }

  clear() {
    this.beams = [];
    this.parts = [];
  }

  draw(ctx: CanvasRenderingContext2D, toX: (x: number) => number, toY: (y: number) => number, ppu: number, time: number) {
    const px = Math.max(1, Math.round(ppu * SP));
    // partículas da carga
    for (const p of this.parts) {
      const k = p.age / p.life;
      const e = k * k; // acelera em direção à ponta
      const x = p.x + (p.tx - p.x) * e, y = p.y + (p.ty - p.y) * e;
      ctx.fillStyle = p.color;
      const s = px * (k < 0.7 ? 2 : 1);
      ctx.fillRect(Math.round(toX(x) - s / 2), Math.round(toY(y) - s / 2), s, s);
    }
    for (const b of this.beams) this.drawBeam(ctx, b, toX, toY, px, time);
  }

  private drawBeam(ctx: CanvasRenderingContext2D, b: Beam, toX: (x: number) => number, toY: (y: number) => number, px: number, time: number) {
    const pal = PALETTE[b.kind];
    const firing = b.age < BEAM_FIRE;
    // espessura em pixels de sprite: cheia no disparo, afinando até 1 na dissipação
    const fade = firing ? 0 : (b.age - BEAM_FIRE) / BEAM_FADE;
    const thick = Math.max(1, Math.round(pal.thick * (1 - fade * 0.85)));
    const sx0 = toX(b.x0), sy0 = toY(b.y0), sx1 = toX(b.x1), sy1 = toY(b.y1);
    const len = Math.hypot(sx1 - sx0, sy1 - sy0) || 1;
    // perpendicular na tela (para ondas, espiral e zigue-zague)
    const nx = -(sy1 - sy0) / len, ny = (sx1 - sx0) / len;
    // passo de 2 pixels de sprite: os quadrados se sobrepõem, então o feixe fica contínuo
    const cells = beamCells(sx0, sy0, sx1, sy1, px * 2);
    const zig = Math.floor(time / 0.05);
    const offsetAt = (i: number) => {
      switch (b.kind) {
        case 'water': return Math.round(Math.sin(i * 0.35 - time * 14)) * 2 * px;
        // raio: onda em triângulo (amplitude de 4 px de sprite) que troca de fase a cada 0,05 s
        case 'curse': return (i > 0 && i < cells.length - 1 ? Math.abs(((i + zig * 3) % 8) - 4) - 2 : 0) * 2 * px;
        default: return 0;
      }
    };
    const layer = (color: string, size: number) => {
      ctx.fillStyle = color;
      const s = size * px;
      for (let i = 0; i < cells.length; i++) {
        const o = offsetAt(i);
        ctx.fillRect(Math.round(cells[i].x + nx * o - s / 2), Math.round(cells[i].y + ny * o - s / 2), s, s);
      }
    };
    // aura translúcida em volta (dá o tamanho de "grande feixe" sem gradiente)
    ctx.globalAlpha = firing ? 0.35 : 0.35 * (1 - fade);
    layer(pal.body, thick + 10);
    ctx.globalAlpha = 1;
    layer(pal.edge, thick + 2);
    layer(pal.body, thick);
    if (thick > 2) layer(pal.core, Math.max(1, Math.round(thick * 0.45)));

    // enfeites do elemento
    const n = cells.length;
    ctx.fillStyle = pal.accent;
    switch (b.kind) {
      case 'fire': // brasas subindo do feixe
        for (let i = 0; i < n; i += 6) {
          const h = hash(b.seed * 31 + i);
          const rise = ((time * 2 + h) % 1) * 8 * px;
          ctx.fillRect(Math.round(cells[i].x + (h - 0.5) * 6 * px), Math.round(cells[i].y - thick * px - rise), px * 2, px * 2);
        }
        break;
      case 'air': // duas linhas finas em espiral em volta do corpo
        for (let i = 0; i < n; i++) {
          const w = Math.sin(i * 0.45 - time * 12) * (thick / 2 + 2) * px;
          ctx.fillRect(Math.round(cells[i].x + nx * w), Math.round(cells[i].y + ny * w), px, px);
          ctx.fillRect(Math.round(cells[i].x - nx * w), Math.round(cells[i].y - ny * w), px, px);
        }
        break;
      case 'earth': // pedrinhas soltas ao longo
        for (let i = 2; i < n; i += 7) {
          const h = hash(b.seed * 17 + i);
          const o = (h - 0.5) * (thick + 6) * px;
          const s = (2 + Math.floor(h * 2)) * px;
          ctx.fillRect(Math.round(cells[i].x + nx * o - s / 2), Math.round(cells[i].y + ny * o - s / 2), s, s);
        }
        break;
      case 'life': // cruzinhas brilhando
        for (let i = 4; i < n; i += 12) {
          const x = Math.round(cells[i].x), y = Math.round(cells[i].y - (thick + 3) * px);
          ctx.fillRect(x - px, y - 3 * px, px * 2, px * 6);
          ctx.fillRect(x - 3 * px, y - px, px * 6, px * 2);
        }
        break;
      case 'arcane': // estrelinhas piscando
        for (let i = 3; i < n; i += 10) {
          if (Math.sin(time * 20 + i) < 0) continue;
          const h = hash(b.seed * 13 + i);
          const o = (h - 0.5) * (thick + 8) * px;
          const x = Math.round(cells[i].x + nx * o), y = Math.round(cells[i].y + ny * o);
          ctx.fillRect(x - px, y - 2 * px, px * 2, px * 4);
          ctx.fillRect(x - 2 * px, y - px, px * 4, px * 2);
        }
        break;
      case 'water': // gotas soltas
        for (let i = 3; i < n; i += 9) {
          const h = hash(b.seed * 7 + i);
          const drop = ((time * 3 + h) % 1) * 6 * px;
          ctx.fillRect(Math.round(cells[i].x + (h - 0.5) * 4 * px), Math.round(cells[i].y + thick * px + drop), px * 2, px * 2);
        }
        break;
      case 'curse':
        break;
    }

    // clarão no alvo (só no disparo): quadrado branco encolhendo sobre um quadrado da cor
    if (firing) {
      const k = 1 - b.age / BEAM_FIRE;
      const outer = Math.round((10 + 8 * k) * px);
      const inner = Math.round((4 + 8 * k) * px);
      ctx.fillStyle = pal.body;
      ctx.fillRect(Math.round(sx1 - outer / 2), Math.round(sy1 - outer / 2), outer, outer);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(sx1 - inner / 2), Math.round(sy1 - inner / 2), inner, inner);
    }
  }
}
