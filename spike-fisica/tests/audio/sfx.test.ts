import { describe, it, expect } from 'vitest';
import { VoiceGate, Sfx } from '../../src/audio/sfx';
import { RECIPES, type SfxName } from '../../src/audio/recipes';

const ALL: SfxName[] = ['move', 'rotate', 'softDrop', 'land', 'hit', 'lost', 'crumble', 'spellReady', 'curseReady', 'castAir', 'castEarth', 'castWater', 'castFire', 'bubblePop', 'curseLightning', 'curseQuake', 'curseSoap', 'curseFireball', 'curseCloud', 'curseWeed', 'curseStorm', 'curseMeteor', 'explode', 'lifeGained', 'lifeLost', 'countdownTick', 'channel', 'victory', 'defeat', 'click'];

describe('VoiceGate', () => {
  it('an AI sound does not swallow the human one within minInterval, same priority still throttled', () => {
    let t = 0;
    const g = new VoiceGate(12, () => t);
    expect(g.tryAcquire('land', 1, 60)).toBe(true);
    t = 30;
    expect(g.tryAcquire('land', 2, 60)).toBe(true);
    t = 40;
    expect(g.tryAcquire('land', 2, 60)).toBe(false);
  });
  it('caps at 12 voices', () => {
    const g = new VoiceGate(12, () => 0);
    for (let i = 0; i < 12; i++) expect(g.tryAcquire('land', 1, 0)).toBe(true);
    expect(g.active).toBe(12);
    expect(g.tryAcquire('land', 1, 0)).toBe(false);
    expect(g.active).toBe(12);
  });
  it('drops lower priority when full, accepts higher by stealing', () => {
    const g = new VoiceGate(2, () => 0);
    expect(g.tryAcquire('land', 2, 0)).toBe(true);
    expect(g.tryAcquire('land', 1, 0)).toBe(true);
    expect(g.tryAcquire('hit', 0, 0)).toBe(false);
    expect(g.tryAcquire('victory', 3, 0)).toBe(true);
    expect(g.active).toBe(2);
  });
  it('steal callback fires for the evicted voice', () => {
    const g = new VoiceGate(1, () => 0);
    let stolen = false;
    g.acquire('land', 1, 0, () => { stolen = true; });
    expect(g.acquire('victory', 3, 0)).not.toBeNull();
    expect(stolen).toBe(true);
  });
  it('enforces minInterval per name', () => {
    let t = 0;
    const g = new VoiceGate(12, () => t);
    expect(g.tryAcquire('land', 1, 60)).toBe(true);
    t = 30;
    expect(g.tryAcquire('land', 1, 60)).toBe(false);
    expect(g.tryAcquire('move', 1, 50)).toBe(true);
    t = 61;
    expect(g.tryAcquire('land', 1, 60)).toBe(true);
  });
  it('release frees a slot', () => {
    const g = new VoiceGate(1, () => 0);
    const id = g.acquire('land', 1, 0)!;
    expect(g.tryAcquire('land', 1, 0)).toBe(false);
    g.release(id);
    expect(g.active).toBe(0);
    expect(g.tryAcquire('land', 1, 0)).toBe(true);
  });
});

describe('Sfx headless', () => {
  it('never throws without an AudioContext', () => {
    const s = new Sfx({ ctxFactory: () => null });
    expect(() => {
      s.unlock();
      for (const n of ALL) s.play(n, { intensity: 0.5, pan: -0.5, priority: 2, arcane: true });
      s.startLoop('channel', 'a');
      s.setLoopParam('a', 0.5);
      s.stopLoop('a');
      s.startLoop('softDrop', 'b');
      s.stopAll();
      s.volume = 0.3;
      s.muted = true;
    }).not.toThrow();
  });
  it('does not take gate voices while the context is suspended, and retries resume on each unlock', () => {
    let resumes = 0;
    const fake = {
      state: 'suspended',
      sampleRate: 8000,
      destination: {},
      currentTime: 0,
      createGain: () => ({ gain: { value: 0 }, connect() {} }),
      createBuffer: (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
      resume: () => { resumes++; return Promise.resolve(); },
    };
    const s = new Sfx({ ctxFactory: () => fake as unknown as AudioContext });
    s.unlock();
    s.unlock();
    expect(resumes).toBe(2);
    for (let i = 0; i < 20; i++) s.play('land', { priority: 2 });
    s.startLoop('channel', 'k');
    const gate = (s as unknown as { gate: VoiceGate }).gate;
    expect(gate.active).toBe(0);
  });
  it('is a no-op before unlock', () => {
    const s = new Sfx({ ctxFactory: () => { throw new Error('must not be called'); } });
    expect(() => { s.play('land'); s.startLoop('channel', 'k'); s.stopAll(); }).not.toThrow();
  });
});

describe('recipes', () => {
  it('has a valid recipe for every SfxName', () => {
    for (const n of ALL) {
      const r = RECIPES[n];
      expect(r, n).toBeDefined();
      expect(r.dur).toBeGreaterThan(0);
      expect(r.vol).toBeGreaterThan(0);
      expect(r.minInterval).toBeGreaterThanOrEqual(0);
    }
    expect(Object.keys(RECIPES).sort()).toEqual([...ALL].sort());
  });
  it('land and move honor the global minimum intervals', () => {
    expect(RECIPES.land.minInterval).toBe(60);
    expect(RECIPES.move.minInterval).toBe(50);
    expect(RECIPES.rotate.minInterval).toBe(50);
  });
});

describe('loop restart', () => {
  it('minInterval 0 lets a loop restart right after release', () => {
    const g = new VoiceGate(12, () => 0);
    const id = g.acquire('softDrop', 2, 0)!;
    g.release(id);
    expect(g.acquire('softDrop', 2, 0)).not.toBeNull();
  });
});
