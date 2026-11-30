import { Body } from 'planck';
import type { Game, PieceData } from './game';
import type { PieceDef } from './pieces';
import { ELEMENTS, Element } from './spells';

export interface Curse {
  element: Element;
  arcane: boolean;
}

export const CURSE_NAME: Record<Element, string> = { air: 'Raio', earth: 'Terremoto', water: 'Sabão', fire: 'Bola de fogo' };
export const ARCANE_CURSE_NAME: Record<Element, string> = {
  air: 'Nuvem densa', earth: 'Erva daninha', water: 'Tempestade', fire: 'Chuva de meteoros',
};
export const CURSE_COLOR = '#d6304a';

const QUAKE_TIME = 3;
const QUAKE_DEPTH = 3; // blocos abaixo do topo que tremem
const QUAKE_ACCEL = 20; // força do tremor (blocos/s²) — calibrado: topo balança ~0,15 bloco sem desabar
const QUAKE_FREQ = 3; // tremidas por segundo (mais rápido que isso quase não move as peças)
const SOAP_COUNT = 3;
const CLOUD_TIME = 8;
const WEED_TIME = 4.5;
const WEED_SPREAD = 1;
const STORM_TIME = 4.5;
const STORM_DEPTH = 3; // a tempestade molha só as peças nos últimos N blocos do topo
const STORM_MAX = 4; // ... e no máximo essa quantidade ao lançar
const CRUMBLE_FACTOR = 2.5; // peça queimada se desfaz se sustentar mais que isso × o próprio peso
const CRUMBLE_HOLD = 0.3; // ... por esse tempo (s)

export interface Projectile {
  kind: 'fireball' | 'meteor';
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

export interface Bolt {
  x: number;
  yTop: number;
  yBottom: number;
  t: number;
  seed: number;
}

/** Maldições (alvo: torre inimiga; no protótipo, a própria torre). */
export class Curses {
  slot: Curse | null = null;
  charge = 0;
  quakeTime = 0;
  cloudTime = 0;
  weedTime = 0;
  stormTime = 0;
  soapQueued = 0;
  /** peças de sabão que caíram: voltam como próxima peça */
  returnQueue: PieceDef[] = [];
  projectiles: Projectile[] = [];
  bolt: Bolt | null = null;
  private weedSpreadT = 0;
  private crumbleT = new Map<Body, number>();

  constructor(private g: Game) {}

  reset() {
    this.slot = null;
    this.charge = 0;
    this.quakeTime = this.cloudTime = this.weedTime = this.stormTime = 0;
    this.soapQueued = 0;
    this.returnQueue = [];
    this.projectiles = [];
    this.bolt = null;
    this.crumbleT.clear();
  }

  get chargeRatio() {
    return this.slot ? 1 : Math.min(1, this.charge / this.g.p.spellInterval);
  }

  grant(curse?: Curse) {
    if (!curse) {
      const element = ELEMENTS[Math.floor(Math.random() * ELEMENTS.length)];
      curse = { element, arcane: Math.random() < this.g.p.arcaneChance };
    }
    this.slot = curse;
    this.charge = 0;
  }

  /** peça nova nasce: é de sabão? (fila do sabão ou peça de sabão que caiu e voltou) */
  takeSoap(): boolean {
    if (this.soapQueued > 0) {
      this.soapQueued--;
      return true;
    }
    return false;
  }

  cast() {
    const c = this.slot;
    if (!c) return;
    this.slot = null;
    const g = this.g;
    // bolha d'água protege e estoura
    if (g.spells.blockCurse()) {
      g.events.push({ type: 'curseCast', curse: c, blocked: true });
      return;
    }
    let target: { x: number; y: number } | undefined;
    const top = this.topPieces(1)[0];
    if (top) target = { x: top.getPosition().x, y: top.getPosition().y };

    if (!c.arcane) {
      switch (c.element) {
        case 'air':
          if (top) this.lightning(top);
          break;
        case 'earth':
          this.quakeTime = QUAKE_TIME;
          break;
        case 'water':
          this.soapQueued = SOAP_COUNT;
          if (g.active && !g.active.soap) {
            g.active.soap = true;
            this.soapQueued--;
          }
          break;
        case 'fire':
          if (top) this.launch('fireball', top, 0, g.spells.origin.x, g.spells.origin.y);
          break;
      }
    } else {
      switch (c.element) {
        case 'air':
          this.cloudTime = CLOUD_TIME;
          break;
        case 'earth':
          this.weedTime = WEED_TIME;
          this.weedSpreadT = WEED_SPREAD;
          for (const b of this.topPieces(2)) g.statusOf(b).weed = true, g.refreshMaterial(b);
          break;
        case 'water':
          this.stormTime = STORM_TIME;
          for (const b of this.topPieces(STORM_MAX)) if (this.inStormZone(b)) g.statusOf(b).wet = true, g.refreshMaterial(b);
          break;
        case 'fire': {
          const pool = this.topPieces(5);
          for (let i = 0; i < 3 && pool.length; i++) {
            const b = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
            const p = b.getPosition();
            this.launch('meteor', b, i * 0.45, p.x - 9, p.y + 14);
          }
          break;
        }
      }
    }
    this.resetHeldPiece();
    g.events.push({ type: 'curseCast', curse: c, blocked: false, target });
  }

  /** maldição aplicada: a peça na mão volta para o ponto de nascimento */
  private resetHeldPiece() {
    const a = this.g.active;
    if (!a) return;
    const x = this.g.spawnX(a);
    a.body.setTransform({ x, y: this.g.spawnHeight() }, 0);
    a.body.setLinearVelocity({ x: 0, y: 0 });
    a.body.setAngularVelocity(0);
    a.targetX = x;
    a.targetRot = 0;
  }

  private launch(kind: Projectile['kind'], target: Body, delay: number, sx: number, sy: number) {
    this.projectiles.push({ kind, sx, sy, x: sx, y: sy, target, delay, t: 0, dur: kind === 'meteor' ? 0.7 : 0.55, trail: [] });
  }

  /** queima a peça e as que encostam nela */
  private burnAround(b: Body) {
    const g = this.g;
    const hit = [b, ...this.touching(b)];
    for (const x of hit) {
      if (x.isStatic()) continue;
      g.statusOf(x).burned = true;
      g.refreshMaterial(x);
    }
    return hit;
  }

  private lightning(top: Body) {
    const p = top.getPosition();
    this.bolt = { x: p.x, yTop: p.y + 16, yBottom: p.y, t: 0.35, seed: Math.random() * 1000 };
    this.burnAround(top);
    this.g.events.push({ type: 'lightning', x: p.x, y: p.y });
  }

  private touching(b: Body): Body[] {
    const out: Body[] = [];
    for (let ce = b.getContactList(); ce; ce = ce.next) {
      const o = ce.other;
      if (o && ce.contact.isTouching() && this.g.placed.has(o) && !out.includes(o)) out.push(o);
    }
    return out;
  }

  /** a peça está na faixa do topo atingida pela tempestade? */
  inStormZone(b: Body) {
    let hi = -1e9;
    for (let f = b.getFixtureList(); f; f = f.getNext()) hi = Math.max(hi, f.getAABB(0).upperBound.y);
    return hi >= this.g.towerTop - STORM_DEPTH;
  }

  /** altura até onde a chuva cai (para o desenho) */
  get stormFloor() {
    return this.g.towerTop - STORM_DEPTH;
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

  /** forças contínuas (terremoto). Chamado a cada subpasso. */
  applyForces(dt: number) {
    if (this.quakeTime <= 0) return;
    const g = this.g;
    const t = QUAKE_TIME - this.quakeTime;
    const s = Math.sin(t * QUAKE_FREQ * Math.PI * 2);
    const minY = g.towerTop - QUAKE_DEPTH;
    for (const b of g.placed) {
      if (b.isStatic() || b.getPosition().y < minY) continue;
      const m = b.getMass();
      b.applyForceToCenter({ x: m * QUAKE_ACCEL * s, y: m * QUAKE_ACCEL * 0.3 * Math.abs(s) }, true);
    }
    void dt;
  }

  update(dt: number) {
    const g = this.g;

    if (this.bolt && (this.bolt.t -= dt) <= 0) this.bolt = null;
    if (this.quakeTime > 0) this.quakeTime = Math.max(0, this.quakeTime - dt);
    if (this.cloudTime > 0) this.cloudTime = Math.max(0, this.cloudTime - dt);

    // erva daninha: espalha a cada 1 s para peças encostadas; some quando a maldição acaba
    if (this.weedTime > 0) {
      this.weedTime -= dt;
      this.weedSpreadT -= dt;
      if (this.weedSpreadT <= 0) {
        this.weedSpreadT = WEED_SPREAD;
        const infected = [...g.placed].filter((b) => g.statusOf(b).weed);
        for (const b of infected) for (const o of this.touching(b)) g.statusOf(o).weed = true, g.refreshMaterial(o);
      }
      if (this.weedTime <= 0) {
        this.weedTime = 0;
        for (const b of g.placed) if (g.statusOf(b).weed) (g.statusOf(b).weed = false), g.refreshMaterial(b);
      }
    }
    // tempestade: tudo molhado enquanto dura (inclusive peças novas)
    if (this.stormTime > 0) {
      this.stormTime -= dt;
      // peças novas que chegam ao topo durante a chuva também se molham
      for (const b of g.placed) if (!g.statusOf(b).wet && this.inStormZone(b)) (g.statusOf(b).wet = true), g.refreshMaterial(b);
      if (this.stormTime <= 0) {
        this.stormTime = 0;
        for (const b of g.placed) if (g.statusOf(b).wet) (g.statusOf(b).wet = false), g.refreshMaterial(b);
      }
    }

    // projéteis (bola de fogo e meteoros)
    for (const pr of this.projectiles) {
      if (pr.delay > 0) {
        pr.delay -= dt;
        continue;
      }
      pr.t += dt;
      if (!g.placed.has(pr.target)) {
        pr.t = pr.dur;
        continue;
      }
      const tp = pr.target.getPosition();
      const k = Math.min(1, pr.t / pr.dur);
      pr.x = pr.sx + (tp.x - pr.sx) * k;
      pr.y = pr.sy + (tp.y - pr.sy) * (pr.kind === 'meteor' ? k * k : k) + (pr.kind === 'fireball' ? Math.sin(k * Math.PI) * 1.5 : 0);
      pr.trail.unshift({ x: pr.x, y: pr.y });
      if (pr.trail.length > 10) pr.trail.pop();
      if (k >= 1) {
        if (pr.kind === 'fireball') {
          // destrói a peça atingida e as que encostam nela
          const hit = [pr.target, ...this.touching(pr.target)].filter((b) => !b.isStatic());
          for (const b of hit) g.removePiece(b);
          g.events.push({ type: 'explode', x: tp.x, y: tp.y });
        } else {
          this.burnAround(pr.target);
          g.events.push({ type: 'meteorHit', x: tp.x, y: tp.y });
        }
      }
    }
    this.projectiles = this.projectiles.filter((pr) => pr.t < pr.dur);

    this.checkCrumble(dt);
  }

  /** peça queimada com peso demais em cima se desfaz */
  private checkCrumble(dt: number) {
    const g = this.g;
    const invDt = Math.max(1, Math.round(g.p.substeps)) / (1 / 60);
    for (const b of g.placed) {
      const st = g.status.get(b);
      if (!st?.burned) continue;
      let load = 0;
      for (let ce = b.getContactList(); ce; ce = ce.next) {
        const c = ce.contact;
        if (!c.isTouching() || !ce.other) continue;
        const wm = c.getWorldManifold(null);
        if (!wm) continue;
        const sign = c.getFixtureA().getBody() === b ? 1 : -1; // normal da peça para o outro
        if (wm.normal.y * sign < 0.5) continue; // só o que está EM CIMA dela
        const man = c.getManifold();
        for (let i = 0; i < man.pointCount; i++) load += man.points[i].normalImpulse * invDt;
      }
      const limit = CRUMBLE_FACTOR * b.getMass() * g.p.gravity;
      const t = load > limit ? (this.crumbleT.get(b) ?? 0) + dt : 0;
      this.crumbleT.set(b, t);
      if (t > CRUMBLE_HOLD) {
        const p = b.getPosition();
        this.crumbleT.delete(b);
        g.removePiece(b);
        g.events.push({ type: 'crumble', x: p.x, y: p.y, def: (b.getUserData() as PieceData).def });
      }
    }
  }
}
