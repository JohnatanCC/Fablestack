import { describe, it, expect } from 'vitest';
import { BEAM_FADE, BEAM_FIRE, Beams, beamCells, beamKind } from '../src/beam';

describe('feixe mágico', () => {
  it('beamKind: maldição > arcano > elemento', () => {
    expect(beamKind('fire', false, false)).toBe('fire');
    expect(beamKind('fire', true, false)).toBe('arcane');
    expect(beamKind('fire', true, true)).toBe('curse');
    expect(beamKind('life', false, false)).toBe('life');
  });

  it('beamCells cobre o segmento em passos de um pixel de sprite', () => {
    const c = beamCells(0, 0, 1, 0, 1 / 32);
    expect(c[0]).toEqual({ x: 0, y: 0 });
    expect(c[c.length - 1].x).toBeCloseTo(1, 5);
    expect(c.length).toBe(33);
  });

  it('beamCells em diagonal não repete células e termina no alvo', () => {
    const c = beamCells(0, 0, 2, 1, 1 / 32);
    const keys = new Set(c.map((p) => `${Math.round(p.x * 32)},${Math.round(p.y * 32)}`));
    expect(keys.size).toBe(c.length);
    expect(c[c.length - 1].x).toBeCloseTo(2, 5);
    expect(c[c.length - 1].y).toBeCloseTo(1, 5);
  });

  it('feixes expiram depois de BEAM_FIRE + BEAM_FADE', () => {
    const b = new Beams();
    for (let i = 0; i < 4; i++) b.add({ x0: 0, y0: 0, x1: 5, y1: 5, kind: 'fire' });
    expect(b.count).toBe(4);
    b.update(BEAM_FIRE + BEAM_FADE + 0.01);
    expect(b.count).toBe(0);
  });

  it('partículas de carga também expiram', () => {
    const b = new Beams();
    for (let i = 0; i < 60; i++) b.charge(0, 0, 'water', 1 / 60);
    expect(b.particleCount).toBeGreaterThan(0);
    b.update(2);
    expect(b.particleCount).toBe(0);
  });
});
