import type { Body } from 'planck';
import type { Board } from '../board';
import { EMPTY_INPUT } from '../controllers';
import type { PieceDef } from '../pieces';
import type { Element } from '../spells';
import type { Candidate } from './candidates';
import { cloneBoard } from './snapshot';

export interface SimResult {
  /** a peça de teste foi solta e ficou apoiada em cima da ilha (não caiu no mar) */
  landed: boolean;
  /** peças perdidas durante a simulação (removidas ou com o centro abaixo da ilha) */
  lost: number;
  heightGain: number;
  top: number;
  /** Σ|ângulo − quarto de volta mais próximo| das peças não estáticas (radianos) */
  tilt: number;
  /** maior velocidade das peças no fim (torre ainda balançando) */
  residual: number;
  roughness: number;
  holes: number;
  support: number;
}

export interface Weights {
  height: number; lost: number; tilt: number; residual: number;
  roughness: number; holes: number; support: number; gem: number;
}

/**
 * height 1.0 → 0.3 e roughness 0.35 → 0.5 (bancada determinística, 24 sementes hard × easy):
 * com a altura pesando mais que a aspereza, a IA erguia uma coluna fina na borda da ilha, que
 * passa no assentamento de 1 s e tomba depois (15/24 vitórias, 166 peças perdidas). Com estes
 * pesos ela alarga a base antes de subir: 23/24, 19 perdidas. Perto da Gema o bônus gem continua
 * puxando para cima.
 */
export const DEFAULT_WEIGHTS: Weights = {
  height: 0.3, lost: 12, tilt: 4, residual: 2, roughness: 0.5, holes: 1.0, support: 0.8, gem: 1.5,
};

/**
 * Pesos da IA na Sobrevivência: não persegue altura nem Gema, só evita perder peças. Ponto de
 * partida (height 0.05, support 1.5): a hard perdia 1,5 vida por partida e era eliminada em 4/10
 * (bancada `survival`, 5 sementes × 2 lados): a torre da hard chegava a ~26 de altura e, depois
 * de uma maldição de ar por volta dos 2 min, soltava peças em sequência. Com height NEGATIVO
 * (-0.15: prefere assentar baixo e largo) e support 2.5: 0,6 vida perdida por partida, hard
 * eliminada 0/10 (easy 4/10), hard vence 9/10 e empata 1. Variantes testadas (vidas perdidas por
 * partida / eliminações da hard em 10): height 0 + roughness 1 + residual 6 + tilt 10 + support
 * 2.5 → 1.7/2; height -0.15 → 1.1/2; -0.3 → 1.5/4; -0.6 → 1.7/4; -0.08 → 0.9/2 (bateu os alvos
 * por pouco); -0.15 com support 2.5 → 0.6/0.
 */
export const SAFE_WEIGHTS: Weights = {
  height: -0.15, lost: 40, tilt: 6, residual: 3, roughness: 0.5, holes: 1.0, support: 2.5, gem: 0,
};

const DT = 1 / 30;
const MAX_FALL_STEPS = Math.round(1.5 / DT); // espera a peça ser solta (no máx. 1,5 s)
const SETTLE_STEPS = Math.round(1.0 / DT); // depois deixa assentar 1,0 s
const DROP_ABOVE = 1.2;
const PROFILE_STEP = 0.5;
const PROBE_STEP = 0.25;
const HOLE_MIN = 0.9;
const QUARTER = Math.PI / 2;

/** Solta o candidato numa cópia invisível da torre, deixa a física assentar e mede o resultado. */
export function simulate(real: Board, def: PieceDef, c: Candidate,
  opts: { enchant?: Element | null; soap?: boolean } = {}): SimResult {
  const s = new Simulation(real, def, c, opts);
  s.advance(Infinity);
  return s.result();
}

/**
 * A mesma simulação de simulate(), mas retomável: advance() roda passos de física até um prazo,
 * para o planejador poder espalhar uma simulação longa (torre alta) por vários quadros.
 */
export class Simulation {
  private readonly sim: Board;
  private readonly test: Body;
  private readonly lost0: number;
  private readonly baseTop: number;
  private readonly support: number;
  private fallSteps = 0;
  private settleSteps = 0;
  private stepCount = 0;

  constructor(real: Board, def: PieceDef, c: Candidate, opts: { enchant?: Element | null; soap?: boolean } = {}) {
    this.sim = cloneBoard(real);
    this.lost0 = this.sim.lost;
    this.baseTop = real.towerTop;
    this.support = c.support;
    this.sim.placeTestPiece(def, c.x, c.rot, c.landY + DROP_ABOVE, opts);
    this.test = this.sim.active!.body;
  }

  get done(): boolean {
    return this.settleSteps >= SETTLE_STEPS;
  }

  /**
   * roda passos até terminar, até performance.now() passar de deadline ou até gastar maxSteps
   * passos (sempre ao menos um); true quando terminou
   */
  advance(deadline: number, maxSteps = Infinity): boolean {
    let n = 0;
    do {
      if (this.done) return true;
      if (this.fallSteps < MAX_FALL_STEPS && this.sim.active) this.fallSteps++;
      else this.settleSteps++;
      this.sim.step(DT, EMPTY_INPUT);
      this.stepCount++;
    } while (++n < maxSteps && performance.now() < deadline);
    return this.done;
  }

  /** passos de física já rodados nesta simulação */
  get steps(): number {
    return this.stepCount;
  }

  result(): SimResult {
    return measure(this.sim, this.test, this.lost0, this.baseTop, this.support);
  }
}

function measure(sim: Board, test: Body, lost0: number, baseTop: number, support: number): SimResult {
  let lost = sim.lost - lost0;
  let tilt = 0;
  for (const b of sim.placed) {
    if (b.getPosition().y < 0) lost++;
    if (b.isStatic()) continue;
    const a = b.getAngle();
    tilt += Math.abs(a - Math.round(a / QUARTER) * QUARTER);
  }
  // peça de teste ainda caindo (nunca encostou em nada) e já abaixo da ilha
  if (sim.active && sim.active.body.getPosition().y < 0) lost++;

  const landed = sim.active === null && sim.placed.has(test) && test.getPosition().y >= 0;
  const { roughness, holes } = profile(sim);

  return {
    landed,
    lost,
    heightGain: sim.towerTop - baseTop,
    top: sim.towerTop,
    tilt,
    residual: sim.maxSpeed,
    roughness,
    holes,
    support,
  };
}

export function score(r: SimResult, gemHeight: number, w: Weights = DEFAULT_WEIGHTS): number {
  return w.height * r.heightGain
    - w.lost * r.lost
    - w.tilt * r.tilt
    - w.residual * r.residual
    - w.roughness * r.roughness
    - w.holes * r.holes
    + w.support * r.support
    + (r.top >= gemHeight - 6 ? w.gem * r.heightGain : 0)
    - (r.landed ? 0 : 50);
}

/** perfil do topo a cada 0,5 bloco sobre a ilha: aspereza e colunas com buraco embaixo */
function profile(sim: Board): { roughness: number; holes: number } {
  const half = sim.p.islandWidth / 2;
  const n = Math.max(1, Math.round(sim.p.islandWidth / PROFILE_STEP));
  const skip = sim.active?.body ?? null;
  const fromY = highest(sim) + 2;
  const hs: number[] = [];
  let holes = 0;
  for (let i = 0; i < n; i++) {
    const x = -half + PROFILE_STEP * (i + 0.5);
    const h = surface(sim, x, fromY, skip);
    hs.push(h);
    if (hasHole(sim, x, h, skip)) holes++;
  }
  let roughness = 0;
  for (let i = 0; i + 1 < hs.length; i++) roughness += Math.abs(hs[i] - hs[i + 1]);
  return { roughness, holes };
}

function highest(sim: Board): number {
  let hi = Math.max(0, sim.towerTop);
  for (const b of sim.placed) {
    for (let f = b.getFixtureList(); f; f = f.getNext()) hi = Math.max(hi, f.getAABB(0).upperBound.y);
  }
  return hi;
}

/** altura da superfície mais alta sob x (topo da ilha = 0 se não houver nada) */
function surface(sim: Board, x: number, fromY: number, skip: Body | null): number {
  let best = 0;
  sim.world.rayCast({ x, y: fromY }, { x, y: 0 }, (fixture, point, _n, fraction) => {
    if (fixture.isSensor() || fixture.getBody() === skip) return -1;
    best = point.y;
    return fraction;
  });
  return Math.max(0, best);
}

/** há um vão vazio de ≥ 0,9 bloco entre o topo da ilha (y 0) e a superfície da coluna? */
function hasHole(sim: Board, x: number, top: number, skip: Body | null): boolean {
  let run = 0;
  for (let y = PROBE_STEP / 2; y < top; y += PROBE_STEP) {
    if (occupied(sim, x, y, skip)) {
      run = 0;
    } else {
      run++;
      if (run * PROBE_STEP >= HOLE_MIN) return true;
    }
  }
  return false;
}

function occupied(sim: Board, x: number, y: number, skip: Body | null): boolean {
  const e = 1e-3;
  let hit = false;
  sim.world.queryAABB({ lowerBound: { x: x - e, y: y - e }, upperBound: { x: x + e, y: y + e } }, (fixture) => {
    if (fixture.isSensor() || fixture.getBody() === skip) return true;
    if (fixture.testPoint({ x, y })) {
      hit = true;
      return false;
    }
    return true;
  });
  return hit;
}
