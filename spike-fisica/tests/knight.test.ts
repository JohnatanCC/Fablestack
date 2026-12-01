import { describe, it, expect } from 'vitest';
import { greyOf } from '../src/knight';

const parse = (s: string) => /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(s)!.slice(1).map(Number);

describe('greyOf', () => {
  it('rgba preserva o alpha e vira cinza (r=g=b)', () => {
    const [r, g, b, a] = parse(greyOf('rgba(255,255,255,0.35)'));
    expect(a).toBe(0.35);
    expect(r).toBe(g);
    expect(g).toBe(b);
    expect(r).toBeGreaterThan(128); // branco continua claro, não vira o cinza médio padrão
  });
  it('rgb sem alpha fica opaco', () => {
    const [r, g, b, a] = parse(greyOf('rgb(0, 0, 0)'));
    expect(a).toBe(1);
    expect(r).toBe(g);
    expect(g).toBe(b);
    expect(r).toBeLessThan(60);
  });
  it('hex de 6 e de 3 dígitos', () => {
    const [r, g, b, a] = parse(greyOf('#ffffff'));
    expect([r === g, g === b, a]).toEqual([true, true, 1]);
    expect(greyOf('#fff')).toBe(greyOf('#ffffff'));
    expect(parse(greyOf('#2a1d3a'))[0]).toBeLessThan(r);
  });
});
