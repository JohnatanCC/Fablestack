import { describe, it, expect } from 'vitest';
import { DEFAULTS } from '../src/config';
import { DropAI, EMPTY_INPUT, type Controller } from '../src/controllers';
import { Match, type MatchConfig } from '../src/match';

const DT = 1 / 60;
const idle: Controller = { poll: () => EMPTY_INPUT };
const mk = (cfg: MatchConfig, over: Partial<typeof DEFAULTS> = {}) =>
  new Match({ ...DEFAULTS, ...over }, cfg, idle, () => new DropAI());
const run = (m: Match, n: number) => { for (let i = 0; i < n; i++) m.step(DT); };
const race1 = (): MatchConfig => ({ mode: 'race', aiCount: 1 });

describe('Match', () => {
  it('race 1v1 has two players, training has one', () => {
    expect(mk(race1()).players.length).toBe(2);
    expect(mk({ mode: 'training', aiCount: 1 }).players.length).toBe(1);
  });

  it('magic clock grants every player at the same time', () => {
    // AIs idle here: DropAI would cast (and empty) its slot on the frame after the grant
    const m = new Match({ ...DEFAULTS, spellInterval: 1 }, { mode: 'race', aiCount: 2 }, idle, () => idle);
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
    expect(m.players[1].board.curses.quakeTime).toBe(3);
    expect(m.players[0].board.curses.quakeTime).toBe(0);
  });

  it('curse target is the tallest other tower', () => {
    const m = mk({ mode: 'race', aiCount: 2 });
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
    expect(b.spells.bubbleTime).toBeGreaterThan(0);
    const x0 = b.active?.body.getPosition().x;
    a.curses.grant({ element: 'earth', arcane: false });
    a.castMagic();
    expect(b.curses.quakeTime).toBe(0);
    expect(b.spells.bubbleTime).toBe(0);
    expect(b.active?.body.getPosition().x).toBe(x0);
  });

  it('training curse hits own tower', () => {
    const m = mk({ mode: 'training', aiCount: 1 });
    const b = m.players[0].board;
    b.curses.grant({ element: 'earth', arcane: false });
    b.castMagic();
    expect(b.curses.quakeTime).toBe(3);
  });
});
