import { Body, Box } from 'planck';
import type { Board, PieceData } from './board';
import { WATER_CELL } from './pieces';

export type Element = 'air' | 'earth' | 'water' | 'fire';
/** Vida não é elemento de maldição: só existe como magia da Sobrevivência */
export type SpellElement = Element | 'life';
export interface Spell {
  element: SpellElement;
  arcane: boolean;
}

export const ELEMENTS: Element[] = ['air', 'earth', 'water', 'fire'];
export const ELEMENT_COLOR: Record<SpellElement, string> = {
  air: '#bfeaff',
  earth: '#9ccc4f',
  water: '#4aa8ff',
  fire: '#ff7a2a',
  life: '#4ee07a',
};
export const ARCANE_COLOR = '#c07bff';
export const ELEMENT_NAME: Record<SpellElement, string> = { air: 'Ar', earth: 'Terra', water: 'Água', fire: 'Fogo', life: 'Vida' };

export interface FloatIslandData {
  kind: 'floatIsland';
  w: number;
  h: number;
}

interface Floaty {
  anchorX: number;
  anchorY: number;
  angle: number;
  t: number;
  /** segundos de levitação que ainda restam */
  life: number;
}

/** últimos segundos em que a sustentação vai sumindo (a peça desce devagar em vez de despencar) */
export const FLOAT_FADE = 1.5;
/** a peça pisca nestes últimos segundos avisando que vai cair */
export const FLOAT_WARN = 3;

/** quanto da sustentação ainda existe (1 = flutua firme, 0 = peça normal) */
export function floatStrength(f: { life: number }) {
  return Math.max(0, Math.min(1, f.life / FLOAT_FADE));
}

export interface Fireball {
  sx: number;
  sy: number;
  x: number;
  y: number;
  target: Body;
  delay: number;
  t: number;
  dur: number;
  trail: { x: number; y: number }[];
}

const BUBBLE_TIME = 30;
const FLOAT_LIFT = 0.08; // quanto a peça de ar "descola" para flutuar
const FLOAT_BOB = 0.05;

/** deslocamento vertical só visual de uma peça flutuante (balanço suave) */
export function floatBob(t: number) {
  return Math.sin(t * Math.PI) * FLOAT_BOB;
}
const FLOAT_STIFF = 60; // rigidez da mola que segura a peça de ar
const ARCANE_COUNT = 3;
const WATER_SETTLE_TIME = 3; // segundos em que o bloco de água ainda procura buracos

/** Feitiços: o jogador ganha 1 a cada N segundos e lança com E. */
export class Spells {
  slot: Spell | null = null;
  charge = 0;
  bubbleTime = 0;
  /** feitiço arcano que encanta as próximas peças */
  queued: { element: Element; count: number } | null = null;
  floaties = new Map<Body, Floaty>();
  fireballs: Fireball[] = [];
  floatIslands: Body[] = [];
  /** blocos de água recém-formados: por alguns segundos escorregam para buracos logo abaixo */
  waterCells = new Map<Body, number>();
  /** contador de liquefações (número de grupo das células de água) */
  private waterGroupSeq = 0;
  /** de onde saem as bolas de fogo (espada do cavaleiro), atualizado pela tela */
  origin = { x: -6, y: 8 };

  constructor(private g: Board) {}

  reset() {
    this.slot = null;
    this.charge = 0;
    this.bubbleTime = 0;
    this.queued = null;
    this.floaties.clear();
    this.fireballs = [];
    this.floatIslands = [];
    this.waterCells.clear();
  }

  get chargeRatio() {
    return this.slot ? 1 : Math.min(1, this.charge / this.g.p.spellInterval);
  }

  grant(spell?: Spell) {
    if (!spell) {
      const element = ELEMENTS[Math.floor(this.g.rng() * ELEMENTS.length)];
      spell = { element, arcane: this.g.rng() < this.g.p.arcaneChance };
    }
    this.slot = spell;
    this.charge = 0;
    this.g.events.push({ type: 'spellReady', spell });
  }

  /** chamado pelo jogo quando uma peça nova nasce: aplica encantamento arcano em fila */
  takeQueuedEnchant(): Element | null {
    if (!this.queued) return null;
    const e = this.queued.element;
    if (--this.queued.count <= 0) this.queued = null;
    return e;
  }

  /** aplica o feitiço (o Board já tirou do espaço ao começar a lançar) */
  cast(s: Spell) {
    const g = this.g;
    let target: { x: number; y: number } | undefined;
    const active = g.active;
    const enchantActiveOrQueue = (el: Element, count: number) => {
      if (active && !active.enchant) {
        active.enchant = el;
        count--;
        target = active.body.getPosition();
      }
      if (count > 0) this.queued = { element: el, count };
    };

    switch (s.element) {
      case 'life':
        g.onLifeSpell(s.arcane);
        break;
      case 'air':
        enchantActiveOrQueue('air', s.arcane ? ARCANE_COUNT : 1);
        break;
      case 'earth':
        if (s.arcane) target = this.spawnFloatIsland() ?? undefined;
        else enchantActiveOrQueue('earth', 1);
        break;
      case 'water':
        if (s.arcane) enchantActiveOrQueue('water', ARCANE_COUNT);
        else {
          this.bubbleTime = BUBBLE_TIME;
          target = { x: 0, y: g.towerTop / 2 };
        }
        break;
      case 'fire': {
        const targets = s.arcane ? this.topPieces(ARCANE_COUNT) : this.lastPlacedPiece();
        targets.forEach((b, i) => {
          this.fireballs.push({
            sx: this.origin.x, sy: this.origin.y, x: this.origin.x, y: this.origin.y,
            target: b, delay: i * 0.18, t: 0, dur: 0.55, trail: [],
          });
        });
        if (targets[0]) target = targets[0].getPosition();
        break;
      }
    }
    g.events.push({ type: 'cast', spell: s, target: target ? { x: target.x, y: target.y } : undefined });
  }

  /** Uma maldição chegou: a bolha bloqueia e estoura. Retorna true se bloqueou. */
  blockCurse(): boolean {
    if (this.bubbleTime > 0) {
      this.bubbleTime = 0;
      this.g.events.push({ type: 'bubblePop', x: 0, y: this.g.towerTop / 2 });
      return true;
    }
    return false;
  }

  /** A peça encantada acabou de assentar. Pode trocar o corpo (água). */
  onRelease(body: Body, enchant: Element | null) {
    if (!enchant) return;
    const g = this.g;
    const data = body.getUserData() as PieceData;
    data.enchant = enchant;
    if (enchant === 'air') {
      // leve e flutuando: uma mola segura a peça um pouquinho acima de onde pousou
      const pos = body.getPosition();
      const quarter = Math.round(body.getAngle() / (Math.PI / 2)) * (Math.PI / 2);
      g.setBodyDensity(body, g.p.density * 0.5);
      this.floaties.set(body, {
        anchorX: pos.x, anchorY: pos.y + FLOAT_LIFT, angle: quarter, t: this.g.rng() * 6, life: g.p.airFloatTime,
      });
    } else if (enchant === 'earth') {
      // 100% endurecida: vira parte fixa do mundo
      body.setLinearVelocity({ x: 0, y: 0 });
      body.setAngularVelocity(0);
      body.setStatic();
    } else if (enchant === 'water') {
      this.liquefy(body);
    }
  }

  /** Água arcana: a peça se desfaz em blocos que descem para preencher os buracos embaixo. */
  private liquefy(body: Body) {
    const g = this.g;
    const def = (body.getUserData() as PieceData).def;
    const group = ++this.waterGroupSeq;
    const pts: { x: number; y: number }[] = [];
    for (const [cx, cy] of def.cells) {
      const wp = body.getWorldPoint({ x: cx, y: cy });
      pts.push({ x: Math.round(wp.x * 2) / 2, y: wp.y });
    }
    g.removePiece(body);
    // a água se acomoda: desloca o grupo até meio bloco se isso fizer mais blocos caírem num buraco
    let bestShift = 0;
    let bestScore = 0;
    for (const s of [-0.5, 0.5]) {
      let score = 0;
      let ok = true;
      for (const pt of pts) {
        const x = pt.x + s;
        if (this.boxBlocked(null, x, pt.y)) {
          ok = false;
          break;
        }
        const yb = pt.y - 0.45;
        if (this.depthBelow(null, x - 0.44, yb) > 0.6 && this.depthBelow(null, x + 0.44, yb) > 0.6) score++;
      }
      if (ok && score > bestScore) {
        bestScore = score;
        bestShift = s;
      }
    }
    // só desloca se hoje nenhum bloco cairia no buraco sozinho
    const scoreNow = pts.filter((pt) => {
      const yb = pt.y - 0.45;
      return this.depthBelow(null, pt.x - 0.44, yb) > 0.6 && this.depthBelow(null, pt.x + 0.44, yb) > 0.6;
    }).length;
    if (bestScore > scoreNow) for (const pt of pts) pt.x += bestShift;
    for (const pt of pts) {
      const cell = g.createPieceBody(WATER_CELL, pt.x, pt.y);
      cell.setFixedRotation(true);
      cell.setUserData({ kind: 'piece', def: WATER_CELL, state: 'placed', enchant: 'water', group } satisfies PieceData);
      g.addPlaced(cell);
      this.waterCells.set(cell, WATER_SETTLE_TIME);
    }
    g.events.push({ type: 'liquefy', points: pts });
  }

  /** Terra arcana: mini ilha flutuante ao lado da torre, nunca dentro de peças. */
  private spawnFloatIsland(): { x: number; y: number } | null {
    const g = this.g;
    const w = 3;
    const h = 0.8;
    let minX = -g.p.islandWidth / 2;
    let maxX = g.p.islandWidth / 2;
    for (const b of g.placed) {
      for (let f = b.getFixtureList(); f; f = f.getNext()) {
        const bb = f.getAABB(0);
        if (Math.abs(bb.lowerBound.x) < g.p.islandWidth / 2 + 4) {
          minX = Math.min(minX, bb.lowerBound.x);
          maxX = Math.max(maxX, bb.upperBound.x);
        }
      }
    }
    const reach = g.p.islandWidth / 2 + 5 - w / 2; // a peça controlada alcança até aqui
    const top = Math.max(g.towerTop, 1);
    const heights = [top - 0.5, top - 1.5, top + 0.5, top - 2.5, top + 1.5, top - 3.5];
    const sides = [1, -1]; // prefere o lado oposto ao cavaleiro (que fica à esquerda)
    for (const y of heights) {
      if (y < 1) continue;
      for (const side of sides) {
        const x = side > 0 ? Math.min(maxX + w / 2 + 0.6, reach) : Math.max(minX - w / 2 - 0.6, -reach);
        const m = 0.3;
        if (g.areaOccupied(x - w / 2 - m, y - h / 2 - m, x + w / 2 + m, y + h / 2 + m)) continue;
        const body = g.world.createBody({ type: 'static', position: { x, y } });
        body.createFixture({ shape: new Box(w / 2, h / 2), friction: g.p.friction });
        body.setUserData({ kind: 'floatIsland', w, h } satisfies FloatIslandData);
        this.floatIslands.push(body);
        return { x, y };
      }
    }
    return null;
  }

  private lastPlacedPiece(): Body[] {
    const list = this.g.placedOrder;
    for (let i = list.length - 1; i >= 0; i--) {
      if (this.g.placed.has(list[i]) && !list[i].isStatic()) return [list[i]];
    }
    return [];
  }

  private topPieces(n: number): Body[] {
    return [...this.g.placed]
      .filter((b) => !b.isStatic())
      .map((b) => {
        let hi = -1e9;
        for (let f = b.getFixtureList(); f; f = f.getNext()) hi = Math.max(hi, f.getAABB(0).upperBound.y);
        return { b, hi };
      })
      .sort((a, b) => b.hi - a.hi)
      .slice(0, n)
      .map((e) => e.b);
  }

  /** forças contínuas (peças de ar). Chamado a cada subpasso, antes do passo da física. */
  applyForces(dt: number) {
    const gr = this.g.p.gravity;
    for (const [b, f] of this.floaties) {
      if (!this.g.placed.has(b)) {
        this.floaties.delete(b);
        continue;
      }
      f.t += dt;
      f.life -= dt;
      if (f.life <= 0) {
        // a levitação acabou: volta a ser uma peça comum (peso normal, cai se não tiver apoio)
        this.floaties.delete(b);
        this.g.setBodyDensity(b, this.g.p.density);
        const data = b.getUserData() as PieceData;
        data.enchant = undefined;
        b.setAwake(true);
        continue;
      }
      // nos últimos instantes a sustentação vai sumindo: a peça desce devagar até se apoiar
      const s = floatStrength(f);
      const m = b.getMass();
      const pos = b.getPosition();
      const v = b.getLinearVelocity();
      const k = FLOAT_STIFF * m * s;
      const c = 2 * Math.sqrt(FLOAT_STIFF) * 0.9 * m * s;
      // a física fica parada na âncora; o "balanço" é só visual (floatBob) — se fosse físico,
      // a peça nunca ficaria parada e a torre nunca poderia canalizar a Gema
      const ty = f.anchorY;
      b.applyForceToCenter(
        { x: k * (f.anchorX - pos.x) - c * v.x, y: s * m * gr + k * (ty - pos.y) - c * v.y },
        true,
      );
      const I = b.getInertia();
      const da = f.angle - b.getAngle();
      b.applyTorque(s * I * (FLOAT_STIFF * da - 2 * Math.sqrt(FLOAT_STIFF) * b.getAngularVelocity()), true);
    }
  }

  /** distância até o primeiro obstáculo abaixo de (x, y), ignorando o próprio corpo */
  private depthBelow(self: Body | null, x: number, y: number, max = 3) {
    let frac = 1;
    this.g.world.rayCast({ x, y }, { x, y: y - max }, (fixture, _p, _n, fraction) => {
      if (fixture.getBody() === self) return -1;
      frac = Math.min(frac, fraction);
      return fraction;
    });
    return frac * max;
  }

  /**
   * Água: não escorre como líquido; só se houver um buraco embaixo de parte do bloco
   * ele desliza para dentro dele (preenchendo o vão).
   */
  private settleWater(dt: number) {
    // cada buraco só pode ser "reivindicado" por um bloco (senão dois se travam tentando entrar)
    const claimed: number[] = [];
    for (const [b, t] of this.waterCells) {
      if (!this.g.placed.has(b) || t <= 0) {
        this.waterCells.delete(b);
        continue;
      }
      this.waterCells.set(b, t - dt);
      const v = b.getLinearVelocity();
      if (Math.abs(v.y) > 0.5) continue; // ainda caindo
      const p = b.getPosition();
      const y = p.y - 0.45;
      // já tem chão firme embaixo inteiro? então fica (água não escorre à toa)
      if (this.depthBelow(b, p.x - 0.4, y) < 0.3 && this.depthBelow(b, p.x + 0.4, y) < 0.3) continue;
      // procura, a até meio bloco de distância, uma posição onde o bloco inteiro cabe no buraco
      let best: number | null = null;
      for (let i = 0; i <= 10; i++) {
        for (const s of i === 0 ? [0] : [-1, 1]) {
          const x = p.x + s * i * 0.05;
          if (best !== null) break;
          if (claimed.some((cx) => Math.abs(cx - x) < 0.9)) continue;
          const deep = this.depthBelow(b, x - 0.44, y) > 0.6 && this.depthBelow(b, x + 0.44, y) > 0.6;
          if (deep && !this.boxBlocked(b, x, p.y)) best = x;
        }
        if (best !== null) break;
      }
      if (best === null) continue;
      claimed.push(best);
      // "escorre" para o buraco: alinha e deixa cair
      b.setTransform({ x: best, y: p.y }, 0);
      b.setLinearVelocity({ x: 0, y: Math.min(v.y, -1) });
      b.setAwake(true);
    }
  }

  /** algum outro corpo ocupa o quadrado de 1 bloco centrado em (x, y)? */
  private boxBlocked(self: Body | null, x: number, y: number) {
    let hit = false;
    const h = 0.44;
    this.g.world.queryAABB({ lowerBound: { x: x - h, y: y - h }, upperBound: { x: x + h, y: y + h } }, (fixture) => {
      const body = fixture.getBody();
      if (body === self) return true;
      // a busca rápida usa caixas "engordadas"; confere com os limites exatos da forma
      const verts = (fixture.getShape() as unknown as { m_vertices?: { x: number; y: number }[] }).m_vertices;
      if (verts) {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const v of verts) {
          const w = body.getWorldPoint(v);
          x0 = Math.min(x0, w.x); x1 = Math.max(x1, w.x); y0 = Math.min(y0, w.y); y1 = Math.max(y1, w.y);
        }
        if (x1 <= x - h || x0 >= x + h || y1 <= y - h || y0 >= y + h) return true;
      }
      hit = true;
      return false;
    });
    return hit;
  }

  update(dt: number) {
    const g = this.g;
    this.settleWater(dt);
    void g;
    if (this.bubbleTime > 0) this.bubbleTime = Math.max(0, this.bubbleTime - dt);

    for (const fb of this.fireballs) {
      if (fb.delay > 0) {
        fb.delay -= dt;
        continue;
      }
      fb.t += dt;
      if (!g.placed.has(fb.target)) {
        fb.t = fb.dur; // alvo sumiu (caiu): a bola apaga
        continue;
      }
      const tp = fb.target.getPosition();
      const k = Math.min(1, fb.t / fb.dur);
      // arco: sai da espada, sobe um pouco e mergulha no alvo
      fb.x = fb.sx + (tp.x - fb.sx) * k;
      fb.y = fb.sy + (tp.y - fb.sy) * k + Math.sin(k * Math.PI) * 1.5;
      fb.trail.unshift({ x: fb.x, y: fb.y });
      if (fb.trail.length > 8) fb.trail.pop();
      if (k >= 1) {
        g.events.push({ type: 'explode', x: tp.x, y: tp.y });
        g.removePiece(fb.target);
      }
    }
    this.fireballs = this.fireballs.filter((fb) => fb.t < fb.dur);
  }
}
