import { describe, it, expect } from 'vitest';
import { Board, type Input, type PieceData } from '../../src/board';
import { DEFAULTS } from '../../src/config';
import { DropAI, EMPTY_INPUT, type Controller, type MatchView } from '../../src/controllers';
import { Match } from '../../src/match';
import { AIController } from '../../src/ai/aiController';

const DT = 1 / 60;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** roda fn com Math.random fixado num gerador determinístico */
function withSeed<T>(seed: number, fn: () => T): T {
  const orig = Math.random;
  Math.random = mulberry32(seed);
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

const idle: Controller = { poll: () => EMPTY_INPUT };

/** envolve um controlador e guarda a saída de cada poll */
class Spy implements Controller {
  log: Input[] = [];
  constructor(public inner: Controller) {}
  poll(dt: number, board: Board, ctx: MatchView): Input {
    const out = this.inner.poll(dt, board, ctx);
    this.log.push(out);
    return out;
  }
}

function race(makeAI: () => Controller, seconds: number) {
  const m = new Match({ ...DEFAULTS, gemHeight: 60 }, { mode: 'race', aiCount: 1, difficulty: 'normal' },
    idle, () => makeAI());
  for (let i = 0; i < Math.round(seconds / DT); i++) m.step(DT);
  return m.players[1].board;
}

const isMove = (i: Input) => i.moveLeft || i.moveRight;
const isRotate = (i: Input) => i.rotateCW || i.rotateCCW;

describe('AIController', () => {
  it('builds a taller tower than DropAI and loses no more pieces', () => {
    const ai = withSeed(1234, () => race(() => new AIController('normal', mulberry32(99)), 60));
    const drop = withSeed(1234, () => race(() => new DropAI(), 60));
    console.log(`AI top ${ai.towerTop.toFixed(2)} lost ${ai.lost} | DropAI top ${drop.towerTop.toFixed(2)} lost ${drop.lost}`);
    expect(ai.towerTop).toBeGreaterThanOrEqual(drop.towerTop);
    expect(ai.lost).toBeLessThanOrEqual(drop.lost);
  }, 60_000);

  it('replans after a curse resets the held piece', () => {
    withSeed(7, () => {
      let castNow = false;
      const opponent: Controller = { poll: () => ({ ...EMPTY_INPUT, cast: castNow }) };
      const ai = new AIController('normal', mulberry32(5));
      const spy = new Spy(ai);
      const m = new Match({ ...DEFAULTS, gemHeight: 60 }, { mode: 'race', aiCount: 1, difficulty: 'normal' },
        opponent, () => spy);
      const b = m.players[1].board;

      // espera a 2ª peça (torre não vazia) descer > 3 blocos com um plano escolhido
      let pieces = 0;
      let body: unknown = null;
      let spawnY = 0;
      let frames = 0;
      for (; frames < 3000; frames++) {
        m.step(DT);
        const a = b.active;
        if (!a) continue;
        if (a.body !== body) {
          body = a.body;
          spawnY = a.body.getPosition().y;
          pieces++;
        }
        if (pieces >= 2 && ai.plan && spawnY - a.body.getPosition().y > 3) break;
      }
      expect(frames).toBeLessThan(3000);
      const held = b.active!.body;

      const startsBefore = ai.planner.starts;
      const planBefore = ai.plan;
      m.players[0].board.curses.grant({ element: 'earth', arcane: false });
      castNow = true;
      m.step(DT);
      castNow = false;
      expect(b.active?.body).toBe(held);
      m.step(DT);
      expect(ai.planner.starts).toBeGreaterThan(startsBefore);

      // espera o novo plano ser escolhido
      let k = 0;
      while ((ai.plan === planBefore || !ai.planner.done) && k++ < 300) m.step(DT);
      expect(ai.plan).not.toBe(planBefore);
      const plan = ai.plan!;
      const def = (held.getUserData() as PieceData).def;
      const planX = b.gridX(def, plan.c.rot, plan.c.x);

      // daqui em diante todo passo lateral vai na direção do x do novo plano (no tempo de reação
      // ainda pode seguir o plano anterior), e a peça chega a esse x antes de pousar
      const reactionFrames = Math.ceil(0.35 / DT) + 1;
      const prevX = planBefore ? b.gridX(def, planBefore.c.rot, planBefore.c.x) : planX;
      const needMove = Math.abs(b.active!.targetX - planX) > 1e-6;
      let pulses = 0;
      let reached = !needMove;
      // (um replanejamento que mantém o mesmo alvo troca o objeto, mas não o plano)
      const samePlan = () => !!ai.plan && ai.plan.c.rot === plan.c.rot && ai.plan.c.x === plan.c.x;
      for (let i = 0; i < 400 && b.active?.body === held && samePlan(); i++) {
        const before = b.active.targetX;
        m.step(DT);
        const out = spy.log[spy.log.length - 1];
        const dir = out.moveRight ? 1 : out.moveLeft ? -1 : 0;
        if (dir !== 0) {
          pulses++;
          const toNew = Math.sign(planX - before) === dir;
          const toOld = i < reactionFrames && Math.sign(prevX - before) === dir;
          expect(toNew || toOld).toBe(true);
        }
        if (b.active?.body === held && Math.abs(b.active.targetX - planX) < 1e-6) reached = true;
      }
      console.log(`replan: planX ${planX} prevX ${prevX} needMove ${needMove} pulses ${pulses} reached ${reached}`);
      if (needMove) expect(pulses).toBeGreaterThan(0);
      expect(reached).toBe(true);
    });
  }, 30_000);

  it('never moves without input', () => {
    withSeed(42, () => {
      const b = new Board({ ...DEFAULTS, gemHeight: 60 });
      const ai = new AIController('hard', mulberry32(3));
      const ctx: MatchView = { opponents: [], gemHeight: 60, timeToSwap: 30 };
      let moves = 0;
      for (let f = 0; f < 600; f++) {
        const a0 = b.active;
        const body0 = a0?.body;
        const x0 = a0?.targetX;
        const out = ai.poll(DT, b, ctx);
        b.step(DT, out);
        const a1 = b.active;
        if (isMove(out)) moves++;
        if (!a1 || a1.body !== body0 || a1.targetX === x0) continue;
        // targetX mudou na mesma peça: só pode ser por um passo lateral
        // (ou pelo giro, que realinha a peça à grade de meio bloco da nova rotação)
        expect(isMove(out) || isRotate(out)).toBe(true);
        if (!isMove(out)) expect(Math.abs(a1.targetX - x0!)).toBeLessThanOrEqual(0.5 + 1e-9);
      }
      expect(moves).toBeGreaterThan(0);
    });
  }, 30_000);

  it('with 3 AIs only one thinks per frame and all of them still finish a plan in 2 s', () => {
    withSeed(11, () => {
      const ais: AIController[] = [];
      const m = new Match({ ...DEFAULTS, gemHeight: 60 }, { mode: 'race', aiCount: 3, difficulty: 'normal' },
        idle, (i, d) => { const ai = new AIController(d, mulberry32(i)); ais.push(ai); return ai; });
      expect(ais.length).toBe(3);
      const planned = [false, false, false];
      let maxThinkers = 0;
      let thinkFrames = 0;
      for (let f = 0; f < 120; f++) {
        m.step(DT);
        const thinkers = ais.filter((ai) => ai.thought).length;
        maxThinkers = Math.max(maxThinkers, thinkers);
        if (thinkers) thinkFrames++;
        ais.forEach((ai, i) => { if (ai.plan && ai.planner.done) planned[i] = true; });
      }
      console.log(`scheduler: max thinkers/frame ${maxThinkers}, frames with thinking ${thinkFrames}/120`);
      expect(maxThinkers).toBe(1);
      expect(planned).toEqual([true, true, true]);
    });
  }, 60_000);

  it('periodic replan counts from when the plan finished, not from when it started', () => {
    withSeed(21, () => {
      const b = new Board({ ...DEFAULTS, gemHeight: 60 });
      const ai = new AIController('normal', mulberry32(4));
      const wait: MatchView = { opponents: [], gemHeight: 60, timeToSwap: 30, mayThink: false };
      const think: MatchView = { ...wait, mayThink: true };
      let f = 0;
      while (!b.active && f++ < 60) b.step(DT, EMPTY_INPUT);
      expect(b.active).not.toBeNull();
      // sem a vez de pensar por 2,5 s (a peça fica parada: o tabuleiro não avança)
      for (let i = 0; i < 150; i++) ai.poll(DT, b, wait);
      expect(ai.planner.starts).toBe(1);
      expect(ai.planner.done).toBe(false);
      for (let i = 0; i < 600 && !ai.planner.done; i++) ai.poll(DT, b, think);
      expect(ai.planner.done).toBe(true);
      expect(ai.plan).not.toBeNull();
      // logo depois de terminar não refaz o plano; só 2 s depois do fim
      for (let i = 0; i < 110; i++) ai.poll(DT, b, think);
      expect(ai.planner.starts).toBe(1);
      for (let i = 0; i < 20; i++) ai.poll(DT, b, think);
      expect(ai.planner.starts).toBe(2);
    });
  }, 30_000);

  describe('magic', () => {
    const ctx: MatchView = { opponents: [], gemHeight: 60, timeToSwap: 30 };

    it('casts a held curse on the very next poll right after declining a spell', () => {
      const b = new Board({ ...DEFAULTS, gemHeight: 60 });
      const ai = new AIController('normal', () => 0); // rng 0 < skip: o feitiço é recusado
      b.spells.slot = { element: 'water', arcane: false };
      expect(ai.poll(DT, b, ctx).cast).toBe(false);
      b.spells.slot = null;
      b.curses.slot = { element: 'earth', arcane: false };
      expect(ai.poll(DT, b, ctx).cast).toBe(true);
      // e também com um feitiço ainda na mão
      b.spells.slot = { element: 'water', arcane: false };
      expect(ai.poll(DT, b, ctx).cast).toBe(true);
    });

    it('releases the plan lock when the piece is below its landing target', () => {
      const b = new Board({ ...DEFAULTS, gemHeight: 60 });
      const ai = new AIController('hard', mulberry32(3));
      let f = 0;
      while ((!b.active || !ai.plan) && f++ < 600) b.step(DT, ai.poll(DT, b, ctx));
      expect(ai.plan).not.toBeNull();
      const landY = ai.plan!.c.landY;
      const body = b.active!.body;
      const place = (y: number) => { body.setPosition({ x: body.getPosition().x, y }); body.setLinearVelocity({ x: 0, y: 0 }); };
      // dentro da faixa de trava: replanejamento periódico não acontece
      place(landY + 2);
      ai.poll(DT, b, ctx);
      const locked = ai.planner.starts;
      ai.poll(3, b, ctx);
      expect(ai.planner.starts).toBe(locked);
      // abaixo do alvo: destrava e replaneja
      place(landY - 3);
      ai.poll(3, b, ctx);
      expect(ai.planner.starts).toBeGreaterThan(locked);
    });
  });
});
