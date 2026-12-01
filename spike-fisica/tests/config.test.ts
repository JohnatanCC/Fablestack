import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULTS, loadParams, SLIDERS } from '../src/config';

const guardado = (obj: unknown) =>
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(obj), setItem: () => {} });
afterEach(() => vi.unstubAllGlobals());

describe('loadParams', () => {
  it('descarta chaves desconhecidas e as antigas do lobby', () => {
    guardado({ gravity: 12, raceMode: 0, aiCount: 3, aiDifficulty: 2, lixo: 5 });
    const p = loadParams() as Record<string, unknown>;
    expect(p.gravity).toBe(12);
    for (const k of ['raceMode', 'aiCount', 'aiDifficulty', 'lixo']) expect(k in p).toBe(false);
  });
  it('ignora valores que não são número', () => {
    guardado({ gravity: 'x', friction: null });
    expect(loadParams()).toEqual(DEFAULTS);
  });
  it('todo slider tem um padrão', () => {
    for (const s of SLIDERS) expect(typeof DEFAULTS[s.key]).toBe('number');
  });
});
