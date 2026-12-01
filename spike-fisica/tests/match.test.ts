import { CAST_WINDUP, type Board } from '../src/board';
import { describe, it, expect, vi } from 'vitest';
import { DEFAULTS } from '../src/config';
import { DropAI, EMPTY_INPUT, type Controller } from '../src/controllers';
import { Match, type MatchConfig } from '../src/match';

const DT = 1 / 60;
const idle: Controller = { poll: () => EMPTY_INPUT };
const mk = (cfg: MatchConfig, over: Partial<typeof DEFAULTS> = {}) =>
  new Match({ ...DEFAULTS, ...over }, cfg, idle, () => new DropAI());
const run = (m: Match, n: number) => { for (let i = 0; i < n; i++) m.step(DT); };
const race1 = (): MatchConfig => ({ mode: 'race', aiCount: 1, difficulty: 'normal' });

describe('Match', () => {
  it('race 1v1 has two players, training has one', () => {
    expect(mk(race1()).players.length).toBe(2);
    expect(mk({ mode: 'training', aiCount: 1, difficulty: 'normal' }).players.length).toBe(1);
  });

  it('exposes mode and aiCount', () => {
    const m = mk({ mode: 'race', aiCount: 3, difficulty: 'normal' });
    expect(m.mode).toBe('race');
    expect(m.aiCount).toBe(3);
    m.restart({ mode: 'training', aiCount: 2, difficulty: 'normal' });
    expect(m.mode).toBe('training');
    expect(m.aiCount).toBe(2);
  });

  it('magic clock grants every player at the same time', () => {
    // AIs idle here: DropAI would cast (and empty) its slot on the frame after the grant
    const m = new Match({ ...DEFAULTS, spellInterval: 1 }, { mode: 'race', aiCount: 2, difficulty: 'normal' }, idle, () => idle);
    run(m, 61);
    for (const pl of m.players) expect(pl.board.spells.slot).not.toBeNull();
  });

  it('rhythm 3 spells then 1 curse', () => {
    const m = mk(race1(), { spellInterval: 1 });
    const b = m.players[0].board;
    const seq: string[] = [];
    for (let i = 0; i < 8; i++) {
      for (const pl of m.players) { pl.board.spells.slot = null; pl.board.curses.slot = null; }
      run(m, 61);
      seq.push(b.curses.slot ? 'C' : b.spells.slot ? 'S' : '?');
    }
    expect(seq).toEqual(['S', 'S', 'S', 'C', 'S', 'S', 'S', 'C']);
  });

  it('curse goes to the opponent', () => {
    const m = mk(race1());
    m.players[0].board.curses.grant({ element: 'earth', arcane: false });
    m.players[0].board.castMagic();
    m.players[0].board.resolvePendingCast();
    expect(m.players[1].board.curses.quakeTime).toBe(3);
    expect(m.players[0].board.curses.quakeTime).toBe(0);
  });

  it('curseCast diz de quem veio a maldição', () => {
    const m = mk(race1());
    m.players[0].board.curses.grant({ element: 'earth', arcane: false });
    m.players[0].board.castMagic();
    m.players[0].board.resolvePendingCast();
    const ev = m.players[1].board.events.find((e) => e.type === 'curseCast');
    expect(ev && 'from' in ev ? ev.from : undefined).toBe(0);
  });

  it('maldição pendente não cai depois do fim da partida', () => {
    const m = mk(race1());
    m.players[0].board.curses.grant({ element: 'earth', arcane: false });
    m.players[0].board.castMagic();
    m.end({ winner: 0, reason: 'gem' });
    run(m, Math.ceil(CAST_WINDUP / DT) + 2);
    expect(m.players[1].board.curses.quakeTime).toBe(0);
  });

  it('Sobrevivência: quem é eliminado durante o atraso não termina de lançar a maldição', () => {
    const m = mk({ mode: 'survival', aiCount: 2, difficulty: 'normal' });
    const caster = m.players[0];
    const st = m.survival!.states[0];
    st.lives = 1;
    caster.board.curses.grant({ element: 'earth', arcane: false });
    caster.board.castMagic();
    expect(caster.board.pendingCast).not.toBeNull();
    caster.board.onLost?.(0, 0); // perde a última vida antes do feixe chegar
    expect(m.events.some((e) => e.type === 'eliminated')).toBe(true);
    // o lançamento é descartado (o tabuleiro congelado também não avança, mas nada fica pendurado)
    expect(caster.board.pendingCast).toBeNull();
    run(m, Math.ceil(CAST_WINDUP / DT) + 2);
    for (const pl of m.players.slice(1)) {
      expect(pl.board.events.some((e) => e.type === 'curseCast')).toBe(false);
      expect(pl.board.curses.quakeTime).toBe(0);
    }
  });

  it('curse target is the tallest other tower', () => {
    const m = mk({ mode: 'race', aiCount: 2, difficulty: 'normal' });
    m.players[2].board.stressTower(2);
    m.players[1].board.stressTower(1);
    run(m, 60);
    expect(m.curseTarget(m.players[0])!.index).toBe(2);
    expect(m.curseTarget(m.players[2])!.index).toBe(1);
  });

  it('opponent bubble blocks the curse', () => {
    const m = mk(race1());
    const [a, b] = [m.players[0].board, m.players[1].board];
    run(m, 30);
    b.spells.grant({ element: 'water', arcane: false });
    b.castMagic();
    b.resolvePendingCast();
    expect(b.spells.bubbleTime).toBeGreaterThan(0);
    expect(b.active).not.toBeNull();
    b.active!.body.setTransform({ x: 3, y: b.active!.body.getPosition().y }, 0);
    b.active!.targetX = 3;
    a.curses.grant({ element: 'earth', arcane: false });
    a.castMagic();
    a.resolvePendingCast();
    expect(b.curses.quakeTime).toBe(0);
    expect(b.spells.bubbleTime).toBe(0);
    expect(b.active!.body.getPosition().x).toBeCloseTo(3, 1);
    expect(b.active!.body.getPosition().y).toBeLessThan(b.spawnHeight());
  });

  it('training curse hits own tower', () => {
    const m = mk({ mode: 'training', aiCount: 1, difficulty: 'normal' });
    const b = m.players[0].board;
    b.curses.grant({ element: 'earth', arcane: false });
    b.castMagic();
    b.resolvePendingCast();
    expect(b.curses.quakeTime).toBe(3);
  });
});

describe('Gem and victory', () => {
  const gemMatch = (over: Partial<typeof DEFAULTS> = {}) => {
    const m = new Match({ ...DEFAULTS, gemHeight: 6, ...over }, race1(), idle, () => idle);
    return m;
  };
  const reachGem = (m: Match) => { m.players[1].board.stressTower(4); run(m, 240); };
  const win = (m: Match) => { for (let i = 0; i < 600 && m.state !== 'ended'; i++) m.step(DT); };

  it('spawning stops at the Gem line', () => {
    const m = gemMatch();
    m.players[1].board.stressTower(4);
    run(m, 60); // at the line, before the 3 s channel completes and the match ends
    expect(m.players[1].board.spawnPaused).toBe(true);
    expect(m.players[0].board.spawnPaused).toBe(false);
  });

  it('channel fills while stable and wins', () => {
    const m = gemMatch();
    reachGem(m);
    win(m);
    expect(m.state).toBe('ended');
    expect(m.winner!.index).toBe(1);
    expect(m.events).toContainEqual({ type: 'victory', winner: 1 });
    for (const pl of m.players) expect(pl.board.spawnPaused).toBe(true);
  });

  it('losers shatter', () => {
    // shatter() throws pieces with Math.random: pinned so every piece flies far right and high (kept for determinism)
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    try {
      const m = gemMatch();
      m.players[0].board.stressTower(2);
      reachGem(m);
      win(m);
      run(m, 120);
      // < 3, not < 2: the piece already falling at the end (not despawned) still lands (~2.05); stress crates alone would be ~4
      expect(m.players[0].board.towerTop).toBeLessThan(3);
    } finally {
      spy.mockRestore();
    }
  });

  it('collapse below the line resumes spawning and zeroes the ring', () => {
    const m = gemMatch();
    m.players[1].board.stressTower(4);
    run(m, 60); // at the line, but short of the 3 s channel
    const b = m.players[1].board;
    expect(b.spawnPaused).toBe(true);
    const top = b.placedOrder.filter((x) => b.placed.has(x)).slice(-2);
    for (const x of top) b.removePiece(x);
    run(m, 60);
    expect(b.spawnPaused).toBe(false);
    expect(m.players[1].channel).toBe(0);
  });

  it('no magic after the end', () => {
    const m = gemMatch();
    reachGem(m);
    win(m);
    expect(m.state).toBe('ended');
    m.players.forEach((pl) => { pl.board.spells.slot = null; pl.board.curses.slot = null; });
    (m as any).p.spellInterval = 1;
    run(m, 120);
    for (const pl of m.players) {
      expect(pl.board.spells.slot).toBeNull();
      expect(pl.board.curses.slot).toBeNull();
    }
  });

  it('restart resets everything', () => {
    const m = gemMatch();
    reachGem(m);
    win(m);
    m.restart();
    expect(m.state).toBe('playing');
    expect(m.winner).toBeNull();
    expect(m.magicCharge).toBe(0);
    for (const pl of m.players) {
      expect(pl.board.placed.size).toBe(0);
      expect(pl.channel).toBe(0);
      expect(pl.board.spawnPaused).toBe(false);
    }
  });
});

describe('controller context', () => {
  it('ctx lists the other boards as opponents', () => {
    let seen: Board[] = [];
    const spy: Controller = { poll: (_dt, _b, ctx) => { seen = ctx.opponents; return EMPTY_INPUT; } };
    let i = 0;
    const m = new Match({ ...DEFAULTS }, { mode: 'race', aiCount: 2, difficulty: 'normal' }, idle,
      () => (++i === 1 ? spy : idle));
    m.step(1 / 60);
    expect(seen).toEqual([m.players[0].board, m.players[2].board]);
    expect(seen.length).toBe(2);
    expect(seen[0]).toBe(m.players[0].board);
    expect(seen[1]).toBe(m.players[2].board);
  });

  it('ctx.timeToSwap counts down', () => {
    let t = -1;
    const spy: Controller = { poll: (_dt, _b, ctx) => { t = ctx.timeToSwap; return EMPTY_INPUT; } };
    const m = new Match({ ...DEFAULTS }, race1(), spy, () => idle);
    for (let k = 0; k < 60; k++) m.step(1 / 60);
    expect(t).toBeCloseTo(DEFAULTS.spellInterval - 1, 1);
  });

  it('makeAI receives index and difficulty', () => {
    const calls: [number, string][] = [];
    new Match({ ...DEFAULTS }, { mode: 'race', aiCount: 2, difficulty: 'normal' }, idle,
      (index, difficulty) => { calls.push([index, difficulty]); return idle; });
    expect(calls).toEqual([[1, 'normal'], [2, 'normal']]);
  });
});
