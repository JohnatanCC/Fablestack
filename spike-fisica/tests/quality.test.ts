import { describe, it, expect } from 'vitest';
import { AdaptiveScale, baseDpr, SCALE_STEPS, MAX_CANVAS_PIXELS } from '../src/quality';

const VSYNC = 1000 / 60;
/** quadro: [intervalo ms, trabalho de JS ms] em função do índice e do degrau atual */
type Feed = (i: number, step: number) => [number, number];

/** roda `seconds` de quadros; devolve quantas vezes subiu e desceu */
function run(a: AdaptiveScale, seconds: number, feed: Feed) {
  let ups = 0, downs = 0, t = 0;
  for (let i = 0; t < seconds * 1000; i++) {
    const before = a.step;
    const [gap, work] = feed(i, a.step);
    t += gap;
    if (a.sample(gap, work)) (a.step < before ? ups++ : downs++);
  }
  return { ups, downs };
}

/** roda até a escala mudar; devolve os segundos passados */
function until(a: AdaptiveScale, feed: Feed, maxS = 120) {
  let t = 0;
  for (let i = 0; t < maxS * 1000; i++) {
    const [gap, work] = feed(i, a.step);
    t += gap;
    if (a.sample(gap, work)) return t / 1000;
  }
  return Infinity;
}

const steady = (gap: number, work = 4): Feed => () => [gap, work];
/** tela de 60 Hz perdendo quadros: 16,7 / 25 / 33 ms */
const dropping: Feed = (i) => [[VSYNC, 25, 2 * VSYNC][i % 3], 4];
/** limitado pela GPU: na escala cheia metade dos quadros perde o vsync; abaixo disso, tudo em dia */
const gpuBound: Feed = (i, step) => [step === 0 && i % 2 ? 2 * VSYNC : VSYNC, 3];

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

  it('lowers one step per 2 s window when a 60 Hz display drops to 25–33 ms frames', () => {
    const a = new AdaptiveScale();
    const t = until(a, dropping);
    expect(a.scale).toBe(SCALE_STEPS[1]);
    expect(t).toBeGreaterThan(1.9);
    expect(t).toBeLessThan(2.2);
    run(a, 10, dropping);
    expect(a.scale).toBe(SCALE_STEPS[SCALE_STEPS.length - 1]);
  });

  it('never lowers on a steady 50 Hz (20 ms) or 30 fps (33 ms) display with low work', () => {
    for (const gap of [20, 33.3]) {
      const a = new AdaptiveScale();
      expect(run(a, 120, steady(gap, 4)).downs).toBe(0);
      expect(a.scale).toBe(1);
    }
  });

  it('lowers when JS work alone fills the frame', () => {
    const a = new AdaptiveScale();
    until(a, steady(VSYNC, 16));
    expect(a.scale).toBe(SCALE_STEPS[1]);
  });

  it('does not change between the thresholds (hysteresis)', () => {
    const a = new AdaptiveScale();
    until(a, dropping);
    // sem atraso, mas trabalho de 14 ms: nem desce nem sobe
    expect(run(a, 60, steady(VSYNC, 14))).toEqual({ ups: 0, downs: 0 });
    expect(a.scale).toBe(SCALE_STEPS[1]);
  });

  it('raises after ~4 s of headroom once the hold on the failed step expires', () => {
    const a = new AdaptiveScale();
    until(a, dropping);
    const t = until(a, steady(VSYNC, 6));
    expect(a.scale).toBe(1);
    // o degrau que falhou fica bloqueado 30 s (a folga de 4 s já se acumulou nesse tempo)
    expect(t).toBeGreaterThan(29);
    expect(t).toBeLessThan(33);
  });

  it('raises lower steps without waiting for the hold on a higher one', () => {
    const a = new AdaptiveScale();
    run(a, 7, dropping); // desce até 0.6 (degrau 3); bloqueado o 2
    expect(a.step).toBe(3);
    // 3→2 está bloqueado por 30 s a partir da última queda
    const t = until(a, steady(VSYNC, 6));
    expect(a.step).toBe(2);
    expect(t).toBeGreaterThan(25);
  });

  it('GPU-bound machine: at most 3 raises in 5 minutes (no endless flip-flop)', () => {
    const a = new AdaptiveScale();
    const { ups, downs } = run(a, 300, gpuBound);
    expect(ups).toBeLessThanOrEqual(3);
    expect(downs).toBeLessThanOrEqual(ups + 1);
    expect(a.step).toBe(1);
  });

  it('a real improvement (not a bounce) resets the hold', () => {
    const a = new AdaptiveScale();
    run(a, 300, gpuBound); // hold já dobrou várias vezes
    // a GPU melhora: volta para a escala cheia e fica lá por 2 min
    run(a, 700, steady(VSYNC, 4));
    expect(a.step).toBe(0);
    // uma queda isolada, longe da última subida, só bloqueia 30 s
    until(a, dropping);
    const t = until(a, steady(VSYNC, 4));
    expect(a.step).toBe(0);
    expect(t).toBeLessThan(33);
  });

  it('ignores stalls (tab switches) longer than 250 ms', () => {
    const a = new AdaptiveScale();
    for (let i = 0; i < 20; i++) a.sample(1000, 1);
    run(a, 4, steady(VSYNC));
    expect(a.scale).toBe(1);
  });
});
