import { describe, it, expect } from 'vitest';
import { CAVE_TOP, caveOpen, caveReady } from '../src/caveScenery';

describe('cenário da caverna', () => {
  it('lado de fora só aparece perto do topo', () => {
    expect(caveOpen(0, 20)).toBe(0);
    expect(caveOpen(CAVE_TOP, 20)).toBe(1);
    const a = caveOpen(CAVE_TOP - 15, 20), b = caveOpen(CAVE_TOP - 5, 20);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(b).toBeGreaterThan(a);
  });

  it('câmera afastada (4 jogadores) também começa fechada e abre no topo', () => {
    expect(caveOpen(40 * 0.3, 40)).toBe(0);
    expect(caveOpen(CAVE_TOP + 10, 40)).toBe(1);
  });

  it('sem imagens carregadas (fora do navegador) o cenário não está pronto', () => {
    expect(caveReady()).toBe(false);
  });
});

describe('fundo da caverna não vaza para o céu de fora', () => {
  it('só desenha o que ainda tem parte abaixo da borda', async () => {
    const { insideCave } = await import('../src/caveScenery');
    expect(insideCave(120, 50)).toBe(true); // base do fóssil abaixo da borda
    expect(insideCave(40, 50)).toBe(false); // fóssil inteiro acima da borda: seria desenhado no céu
    expect(insideCave(40, -10)).toBe(true); // borda fora da tela, lá em cima
  });
});

describe('fósseis: um foco único no centro do cenário', () => {
  it('ficam no centro do palco e só deslizam um pouco com a câmera', async () => {
    const { fossilCenterX } = await import('../src/caveScenery');
    // câmera no centro do palco: o fóssil de X = 0 fica no meio da tela
    expect(fossilCenterX(1000, 20, 30, 30, 0, 1)).toBe(500);
    // câmera 10 blocos à direita do centro: a parede desliza 30% disso para a esquerda
    expect(fossilCenterX(1000, 20, 40, 30, 0, 1)).toBeCloseTo(440);
    // câmera afastada (vista 2x maior): a composição abre na mesma proporção
    expect(fossilCenterX(1000, 10, 30, 30, 12, 2)).toBeCloseTo(500 + 12 * 2 * 10);
  });
});
