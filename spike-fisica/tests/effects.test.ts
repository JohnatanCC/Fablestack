import { describe, it, expect } from 'vitest';
import type { Body } from 'planck';
import { Effects, materialOf, MAX_PARTICLES } from '../src/effects';
import { DEFAULTS } from '../src/config';

const fakeBody = (art: string) => ({ getUserData: () => ({ kind: 'piece', def: { art } }) }) as unknown as Body;
const pts = [{ x: 0, y: 1 }, { x: 1, y: 1 }];

describe('materialOf', () => {
  it('classifies wood and stone', () => {
    for (const a of ['crate', 'bridge', 'lamp', 'banner'] as const) expect(materialOf(a)).toBe('wood');
    for (const a of ['pillar', 'stairsR', 'stairsL', 'watchtower', 'cottage', 'gate', 'water'] as const) expect(materialOf(a)).toBe('stone');
  });
});

describe('Effects', () => {
  it('never exceeds the particle cap (10 explosions + 50 landings)', () => {
    const fx = new Effects({ ...DEFAULTS });
    for (let i = 0; i < 10; i++) fx.handle({ type: 'explode', x: i, y: 2 } as never, 0);
    for (let i = 0; i < 50; i++) {
      fx.handle({ type: 'land', points: pts, strength: 1, bodies: [fakeBody('crate')] }, 0);
      expect(fx.particleCount).toBeLessThanOrEqual(MAX_PARTICLES);
    }
    expect(fx.particleCount).toBe(MAX_PARTICLES);
  });

  it('holds the cap with 4 boards worth of simultaneous bursts', () => {
    const fx = new Effects({ ...DEFAULTS });
    for (let b = 0; b < 4; b++) for (let i = 0; i < 40; i++) fx.handle({ type: 'crumble', x: i, y: 1 } as never, b * 20);
    expect(fx.particleCount).toBeLessThanOrEqual(MAX_PARTICLES);
  });

  it('evicts the oldest first', () => {
    const fx = new Effects({ ...DEFAULTS });
    fx.handle({ type: 'explode', x: -100, y: 2 } as never, 0); // antigas, x = -100
    for (let i = 0; i < 40; i++) fx.handle({ type: 'crumble', x: 5, y: 1 } as never, 0);
    expect(fx.particleCount).toBe(MAX_PARTICLES);
    expect(fx.particleXs().every((x) => x > -50)).toBe(true);
  });

  it('creates a ring on explode, meteorHit and lightning, and removes it after its life', () => {
    const fx = new Effects({ ...DEFAULTS });
    for (const type of ['explode', 'meteorHit', 'lightning'] as const) {
      fx.clear();
      fx.handle({ type, x: 0, y: 2 } as never, 0);
      expect(fx.ringCount).toBe(1);
      fx.update(0.1);
      expect(fx.ringCount).toBe(1);
      fx.update(2);
      expect(fx.ringCount).toBe(0);
    }
  });

  it('per-frame emitters (trail, sparkle, channel) respect the 400 cap', () => {
    const fx = new Effects({ ...DEFAULTS });
    for (let i = 0; i < 600; i++) {
      fx.trail(0, 5, '255,0,0', 1 / 30);
      fx.sparkle(0, 5, '0,255,0', 0.5);
      fx.channel(0, 5, 10, 1, 0.5);
      expect(fx.particleCount).toBeLessThanOrEqual(MAX_PARTICLES);
    }
    expect(fx.particleCount).toBe(MAX_PARTICLES);
  });

  it('victory makes a beam that expires, and keeps the cap', () => {
    const fx = new Effects({ ...DEFAULTS });
    fx.victory(13, { x: 0, top: 10 }, [{ x: 20, top: 8 }, { x: 40, top: 6 }, { x: 60, top: 7 }]);
    expect(fx.beamCount).toBe(1);
    expect(fx.particleCount).toBeLessThanOrEqual(MAX_PARTICLES);
    expect(fx.flash).toBe(1);
    fx.update(2);
    expect(fx.beamCount).toBe(0);
  });

  it('lost makes a splash at sea level', () => {
    const fx = new Effects({ ...DEFAULTS });
    fx.handle({ type: 'lost', x: 3, y: -12 }, 10);
    expect(fx.particleCount).toBeGreaterThan(0);
    expect(fx.particleYs().every((y) => Math.abs(y - -1.4) < 0.5)).toBe(true);
    expect(fx.particleXs().every((x) => Math.abs(x - 13) < 1)).toBe(true);
  });

  it('na caverna, lost gera poeira de pedra (sem água) e clarão vermelho', () => {
    const fx = new Effects({ ...DEFAULTS });
    fx.theme = 'cave';
    fx.handle({ type: 'lost', x: 0, y: -13 }, 0, 1);
    expect(fx.particleCount).toBeGreaterThan(0);
    expect(fx.particleColors()).not.toContain('60,150,255');
    expect(fx.particleColors()).not.toContain('255,255,255');
    expect(fx.redFlash).toBeGreaterThan(0);
    fx.update(0.5);
    expect(fx.redFlash).toBe(0);
  });

  it('no céu, lost continua com splash e sem clarão vermelho', () => {
    const fx = new Effects({ ...DEFAULTS });
    fx.theme = 'sky';
    fx.handle({ type: 'lost', x: 0, y: -13 }, 0, 1);
    expect(fx.particleColors()).toContain('60,150,255');
    expect(fx.redFlash).toBe(0);
  });

  it('land dust is coloured by material; hit emits sparks', () => {
    const fx = new Effects({ ...DEFAULTS });
    fx.handle({ type: 'land', points: pts, strength: 1, bodies: [fakeBody('crate')] }, 0);
    const wood = new Set(fx.particleColors());
    fx.clear();
    fx.handle({ type: 'land', points: pts, strength: 1, bodies: [fakeBody('pillar')] }, 0);
    const stone = new Set(fx.particleColors());
    expect([...wood].some((c) => stone.has(c))).toBe(false);
    fx.clear();
    fx.handle({ type: 'hit', points: pts, strength: 1, dir: 1, bodies: [fakeBody('crate')] }, 0);
    expect(fx.particleColors()).toContain('255,240,150');
  });
});
