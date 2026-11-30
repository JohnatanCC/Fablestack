import { describe, it, expect } from 'vitest';
import { AdaptiveScale, baseDpr, SCALE_STEPS, MAX_CANVAS_PIXELS } from '../src/quality';

/** alimenta n segundos de quadros com o mesmo intervalo/trabalho; devolve quantas trocas houve */
function feed(a: AdaptiveScale, seconds: number, gapMs: number, workMs = gapMs) {
  let changes = 0;
  for (let t = 0; t < seconds * 1000; t += gapMs) if (a.sample(gapMs, workMs)) changes++;
  return changes;
}

/** alimenta quadros iguais até a escala mudar; devolve os segundos passados */
function until(a: AdaptiveScale, gapMs: number, workMs: number, maxS = 60) {
  for (let t = 0; t < maxS * 1000; t += gapMs) if (a.sample(gapMs, workMs)) return (t + gapMs) / 1000;
  return Infinity;
}

describe('baseDpr', () => {
  it('caps the backing store at ~2.1 M pixels', () => {
    const d = baseDpr(1280, 720, 2);
    expect(1280 * d * 720 * d).toBeLessThanOrEqual(MAX_CANVAS_PIXELS + 1);
    expect(d).toBeGreaterThan(1.4);
  });
  it('keeps the device ratio when the screen is small', () => {
    expect(baseDpr(800, 450, 2)).toBe(2);
    expect(baseDpr(1280, 720, 1)).toBe(1);
  });
  it('never exceeds 2', () => {
    expect(baseDpr(400, 300, 3)).toBe(2);
  });
});

describe('AdaptiveScale', () => {
  it('starts at full scale', () => {
    expect(new AdaptiveScale().scale).toBe(1);
  });

  it('lowers one step per 2 s window while the average is above 18 ms', () => {
    const a = new AdaptiveScale();
    expect(feed(a, 1.9, 25)).toBe(0);
    expect(a.scale).toBe(1);
    feed(a, 0.2, 25);
    expect(a.scale).toBe(SCALE_STEPS[1]);
    feed(a, 2.1, 25);
    expect(a.scale).toBe(SCALE_STEPS[2]);
    feed(a, 10, 25);
    expect(a.scale).toBe(SCALE_STEPS[SCALE_STEPS.length - 1]);
  });

  it('does not change between the thresholds (hysteresis)', () => {
    const a = new AdaptiveScale();
    feed(a, 2.1, 25);
    expect(a.scale).toBe(SCALE_STEPS[1]);
    expect(feed(a, 30, 16.7, 15)).toBe(0);
    expect(a.scale).toBe(SCALE_STEPS[1]);
  });

  it('raises only after ~4 s of headroom', () => {
    const a = new AdaptiveScale();
    feed(a, 2.1, 25);
    expect(feed(a, 3, 16.7, 6)).toBe(0);
    feed(a, 1.5, 16.7, 6);
    expect(a.scale).toBe(1);
  });

  it('backs off: raising and immediately lowering again doubles the wait to raise', () => {
    const a = new AdaptiveScale();
    until(a, 25, 25);
    expect(a.scale).toBe(SCALE_STEPS[1]);
    const first = until(a, 16.7, 6);
    expect(a.scale).toBe(1);
    expect(first).toBeGreaterThan(3.9);
    expect(first).toBeLessThan(4.5);
    until(a, 25, 25); // cai de novo logo depois de subir
    expect(a.scale).toBe(SCALE_STEPS[1]);
    const second = until(a, 16.7, 6); // 4 s já não bastam
    expect(a.scale).toBe(1);
    expect(second).toBeGreaterThan(7.9);
    expect(second).toBeLessThan(8.5);
  });

  it('ignores stalls (tab switches) longer than 250 ms', () => {
    const a = new AdaptiveScale();
    for (let i = 0; i < 20; i++) a.sample(1000, 1);
    feed(a, 2.1, 16.7);
    expect(a.scale).toBe(1);
  });
});
