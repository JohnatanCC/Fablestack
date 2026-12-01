import { describe, it, expect, vi } from 'vitest';
import { Board, type Input, type PieceData } from '../../src/board';
import { DEFAULTS } from '../../src/config';
import { PIECES } from '../../src/pieces';
import { cloneBoard } from '../../src/ai/snapshot';

const NONE: Input = {
  moveLeft: false, moveRight: false, rotateCW: false, rotateCCW: false,
  softDrop: false, pushLeft: false, pushRight: false, cast: false,
};
const DT = 1 / 60;
const run = (b: Board, n: number) => { for (let i = 0; i < n; i++) b.step(DT, NONE); };
const I_DEF = PIECES.find((p) => p.name === 'I')!;

function tower(n = 3) {
  const b = new Board({ ...DEFAULTS });
  b.spawnPaused = true;
  b.stressTower(n);
  run(b, 60);
  return b;
}

describe('cloneBoard', () => {
  it('clone has the same pieces in the same places', () => {
    const real = tower(3);
    const sim = cloneBoard(real);
    expect(sim).not.toBe(real);
    expect(sim.world).not.toBe(real.world);
    expect(sim.spawnPaused).toBe(true);
    expect(sim.active).toBeNull();
    expect(sim.p.substeps).toBe(2);
    expect(sim.placed.size).toBe(real.placed.size);
    expect(sim.placedOrder.length).toBe(real.placedOrder.length);
    real.placedOrder.forEach((src, i) => {
      const dst = sim.placedOrder[i];
      expect(real.placed.has(dst)).toBe(false);
      expect(dst.getWorld()).toBe(sim.world);
      expect((dst.getUserData() as PieceData).def).toBe((src.getUserData() as PieceData).def);
      expect(Math.abs(dst.getPosition().x - src.getPosition().x)).toBeLessThan(0.001);
      expect(Math.abs(dst.getPosition().y - src.getPosition().y)).toBeLessThan(0.001);
      expect(Math.abs(dst.getAngle() - src.getAngle())).toBeLessThan(0.001);
    });
    expect(sim.towerTop).toBe(real.towerTop);
  });

  it('stepping the clone never touches the real board', () => {
    const real = tower(3);
    const before = [...real.placed].map((b) => ({ x: b.getPosition().x, y: b.getPosition().y, a: b.getAngle() }));
    const size = real.placed.size;
    const events = real.events.length;
    const lost = real.lost;
    const bodyCount = real.world.getBodyCount();
    const sim = cloneBoard(real);
    sim.placeTestPiece(I_DEF, 0.5, 0, real.towerTop + 3);
    run(sim, 120);
    expect(real.placed.size).toBe(size);
    expect(real.events.length).toBe(events);
    expect(real.lost).toBe(lost);
    expect(real.active).toBeNull();
    expect(real.world.getBodyCount()).toBe(bodyCount);
    [...real.placed].forEach((b, i) => {
      expect(b.getPosition().x).toBe(before[i].x);
      expect(b.getPosition().y).toBe(before[i].y);
      expect(b.getAngle()).toBe(before[i].a);
    });
  });

  it('statuses, hardened and floating pieces are copied', () => {
    const real = tower(4);
    const [a, b, c, d] = real.placedOrder;
    real.statusOf(a).soap = true;
    real.refreshMaterial(a);
    real.statusOf(b).burned = true;
    real.refreshMaterial(b);
    c.setStatic();
    const pos = d.getPosition();
    real.spells.floaties.set(d, { anchorX: pos.x, anchorY: pos.y + 0.08, angle: 0, t: 1, life: 10 });
    real.curses.quakeTime = 1.5;

    const sim = cloneBoard(real);
    const [sa, sb, sc, sd] = sim.placedOrder;
    expect(sim.status.get(sa)?.soap).toBe(true);
    expect(sim.status.get(sb)?.burned).toBe(true);
    expect(sc.isStatic()).toBe(true);
    expect(sd.isStatic()).toBe(false);
    const fl = sim.spells.floaties.get(sd);
    expect(fl).toBeDefined();
    expect(fl!.anchorX).toBe(pos.x);
    expect(fl!.anchorY).toBe(pos.y + 0.08);
    expect(sim.curses.quakeTime).toBe(1.5);
    for (const [src, dst] of [[a, sa], [b, sb], [c, sc], [d, sd]]) {
      expect(dst.getFixtureList()!.getFriction()).toBe(src.getFixtureList()!.getFriction());
    }
  });

  it('placeTestPiece creates a controllable piece', () => {
    const b = new Board({ ...DEFAULTS });
    b.spawnPaused = true;
    b.placeTestPiece(I_DEF, 1.5, 1, 6);
    expect(b.active).not.toBeNull();
    expect(Math.abs(b.active!.body.getAngle() - Math.PI / 2)).toBeLessThan(1e-6);
    expect(b.active!.targetX).toBe(1.5);
    run(b, 300);
    expect(b.active).toBeNull();
    expect(b.placed.size).toBe(1);
  });

  it('gridX snaps to the half-block grid for the rotation', () => {
    // passo de 1 bloco para a diferença de meio-bloco aparecer
    const b = new Board({ ...DEFAULTS, moveStep: 1 });
    // I vertical (rot 0): 1 wide -> half-block centers
    expect(b.gridX(I_DEF, 0, 0.1)).toBe(0.5);
    // I horizontal (rot 1): 4 wide -> whole-block centers
    expect(b.gridX(I_DEF, 1, 0.1)).toBe(0);
  });
});

describe('random isolation', () => {
  it('Board draws its bag from the injected rng', () => {
    const seq = (seed: number) => {
      let a = seed;
      const rng = () => ((a = (a * 16807) % 2147483647) / 2147483647);
      const b = new Board({ ...DEFAULTS }, { rng });
      const out: string[] = [];
      for (let i = 0; i < 20; i++) out.push(b.bag.next().name);
      return out.join(',');
    };
    const spy = vi.spyOn(Math, 'random');
    try {
      expect(seq(7)).toBe(seq(7));
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('cloning and simulating never consume Math.random nor the real board rng', () => {
    let realCalls = 0;
    const real = new Board({ ...DEFAULTS }, { rng: () => { realCalls++; return 0.3; } });
    real.spawnPaused = true;
    real.stressTower(3);
    run(real, 30);
    const before = realCalls;
    const spy = vi.spyOn(Math, 'random');
    try {
      const sim = cloneBoard(real);
      sim.placeTestPiece(I_DEF, 0, 0, 10, { enchant: 'air' });
      for (let i = 0; i < 90; i++) sim.step(1 / 30, NONE);
      sim.shatter();
      sim.spells.grant();
      sim.curses.grant();
      expect(spy).not.toHaveBeenCalled();
      expect(realCalls).toBe(before);
    } finally {
      spy.mockRestore();
    }
  });
});
