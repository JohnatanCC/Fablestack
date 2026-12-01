import { describe, it, expect } from 'vitest';
import { castRecoil } from '../src/sprites';
import { CAST_ANIM, castFrame, type KnightState } from '../src/knight';
import { CAST_WINDUP } from '../src/board';

const kn = (castT: number) => ({ castT }) as KnightState;

describe('animação de lançar', () => {
  it('quadro do lançar segue castT e fica em 0..11', () => {
    expect(castFrame(kn(0))).toBeUndefined();
    expect(castFrame(kn(CAST_ANIM))).toBe(0);
    expect(castFrame(kn(1e-6))).toBe(11);
  });

  it('o feixe dispara no quadro 5, o da reação da montaria', () => {
    expect(castFrame(kn(CAST_ANIM - CAST_WINDUP))).toBe(5);
  });

  it('recuo: 1 no disparo, caindo até zerar no quadro 8', () => {
    expect(castRecoil(4)).toBe(0);
    expect(castRecoil(5)).toBe(1);
    expect(castRecoil(6)).toBeCloseTo(2 / 3);
    expect(castRecoil(7)).toBeCloseTo(1 / 3);
    expect(castRecoil(8)).toBe(0);
  });
});
