import { describe, it, expect } from 'vitest';
import { cuesFor, panForIsland } from '../../src/audio/sfxMap';
import { Board, type GameEvent, type Input } from '../../src/board';
import { DEFAULTS } from '../../src/config';
import { PIECES } from '../../src/pieces';

const H = { human: true, solo: false, pan: 0 };
const AI = { human: false, solo: false, pan: 0.8 };
const pts = [{ x: 0, y: 0 }];

describe('cuesFor', () => {
  it('land intensity equals strength, human priority 2', () => {
    const c = cuesFor({ type: 'land', points: pts, strength: 0.7, bodies: [] }, H);
    expect(c).toEqual([{ name: 'land', intensity: 0.7, pan: 0, priority: 2 }]);
  });
  it('AI cues priority 1, not pre-multiplied, carry pan', () => {
    const c = cuesFor({ type: 'land', points: pts, strength: 0.7, bodies: [] }, AI);
    expect(c[0]).toMatchObject({ name: 'land', intensity: 0.7, pan: 0.8, priority: 1 });
  });
  it('cast maps element and arcane', () => {
    const names = { air: 'castAir', earth: 'castEarth', water: 'castWater', fire: 'castFire' } as const;
    for (const el of Object.keys(names) as (keyof typeof names)[]) {
      const c = cuesFor({ type: 'cast', spell: { element: el, arcane: true } }, H);
      expect(c[0].name).toBe(names[el]);
      expect(c[0].arcane).toBe(true);
    }
    expect(cuesFor({ type: 'cast', spell: { element: 'air', arcane: false } }, H)[0].arcane).toBeFalsy();
  });
  it('curseCast maps curse sounds; blocked is bubblePop', () => {
    const exp: Record<string, string> = {
      'air:false': 'curseLightning', 'earth:false': 'curseQuake', 'water:false': 'curseSoap', 'fire:false': 'curseFireball',
      'air:true': 'curseCloud', 'earth:true': 'curseWeed', 'water:true': 'curseStorm', 'fire:true': 'curseMeteor',
    };
    for (const [k, v] of Object.entries(exp)) {
      const [element, a] = k.split(':');
      const curse = { element: element as any, arcane: a === 'true' };
      expect(cuesFor({ type: 'curseCast', curse, blocked: false }, H)[0].name).toBe(v);
      expect(cuesFor({ type: 'curseCast', curse, blocked: true }, H)[0].name).toBe('bubblePop');
    }
  });
  it('curseReady (received) vs curseSent (launched)', () => {
    expect(cuesFor({ type: 'curseReady', curse: { element: 'air', arcane: false } }, H)[0].name).toBe('curseReady');
    expect(cuesFor({ type: 'curseSent', curse: { element: 'water', arcane: true } }, H)[0]).toMatchObject({ name: 'castWater', arcane: true });
    expect(cuesFor({ type: 'curseSent', curse: { element: 'air', arcane: false } }, H)[0].name).toBe('castAir');
    expect(cuesFor({ type: 'spellReady', spell: { element: 'air', arcane: false } }, H)[0].name).toBe('spellReady');
  });
  it('simple events', () => {
    const m = (ev: GameEvent) => cuesFor(ev, H)[0].name;
    expect(m({ type: 'hit', points: pts, strength: 1, dir: 1, bodies: [] })).toBe('hit');
    expect(m({ type: 'explode', x: 0, y: 0 })).toBe('explode');
    expect(m({ type: 'meteorHit', x: 0, y: 0 })).toBe('explode');
    expect(cuesFor({ type: 'lightning', x: 0, y: 0 }, H)).toEqual([]);
    expect(m({ type: 'crumble', x: 0, y: 0, def: PIECES[0] })).toBe('crumble');
    expect(m({ type: 'lost', x: 0, y: 0 })).toBe('lost');
    expect(m({ type: 'bubblePop', x: 0, y: 0 })).toBe('bubblePop');
  });
  it('solo view drops AI events, keeps human', () => {
    const ev: GameEvent = { type: 'explode', x: 0, y: 0 };
    expect(cuesFor(ev, { human: false, solo: true, pan: 0 })).toEqual([]);
    expect(cuesFor(ev, { human: true, solo: true, pan: 0 })).toHaveLength(1);
  });
  it('every event type is handled without throwing', () => {
    const evs: GameEvent[] = [
      { type: 'land', points: pts, strength: 1, bodies: [] },
      { type: 'hit', points: pts, strength: 1, dir: 1, bodies: [] },
      { type: 'spellReady', spell: { element: 'fire', arcane: false } },
      { type: 'cast', spell: { element: 'fire', arcane: false } },
      { type: 'explode', x: 0, y: 0 }, { type: 'bubblePop', x: 0, y: 0 }, { type: 'curseHit' },
      { type: 'liquefy', points: pts }, { type: 'curseSent', curse: { element: 'fire', arcane: false } }, { type: 'curseReady', curse: { element: 'fire', arcane: false } },
      { type: 'curseCast', curse: { element: 'fire', arcane: false }, blocked: false },
      { type: 'lightning', x: 0, y: 0 }, { type: 'meteorHit', x: 0, y: 0 },
      { type: 'crumble', x: 0, y: 0, def: PIECES[0] }, { type: 'lost', x: 0, y: 0 },
    ];
    for (const e of evs) expect(() => cuesFor(e, H)).not.toThrow();
    expect(cuesFor({ type: 'nope' } as any, H)).toEqual([]);
  });
});

describe('panForIsland', () => {
  it('spreads -0.8..0.8', () => {
    expect(panForIsland(0, 4)).toBeCloseTo(-0.8);
    expect(panForIsland(3, 4)).toBeCloseTo(0.8);
    expect(panForIsland(0, 1)).toBe(0);
  });
});

describe('Board lost event', () => {
  it('emits lost when a piece falls below the sea', () => {
    const NONE: Input = { moveLeft: false, moveRight: false, rotateCW: false, rotateCCW: false, softDrop: false, pushLeft: false, pushRight: false, cast: false };
    const b = new Board({ ...DEFAULTS });
    for (let i = 0; i < 300 && !b.active; i++) b.step(1 / 60, NONE);
    b.active!.body.setPosition({ x: 30, y: -20 });
    b.events.length = 0;
    b.step(1 / 60, NONE);
    expect(b.events.some((e) => e.type === 'lost')).toBe(true);
  });
});
