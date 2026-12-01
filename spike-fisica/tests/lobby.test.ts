import { describe, expect, it } from 'vitest';
import { LOBBY_KEY, loadChoice, saveChoice } from '../src/lobby';
import type { MatchConfig } from '../src/match';

const PADRAO: MatchConfig = { mode: 'race', aiCount: 1, difficulty: 'normal' };
const memoria = (raw?: string) => {
  const m = new Map<string, string>();
  if (raw !== undefined) m.set(LOBBY_KEY, raw);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('escolha do lobby', () => {
  it('sem nada guardado devolve o padrão', () => {
    expect(loadChoice(memoria())).toEqual(PADRAO);
  });
  it('salvar e carregar devolve o mesmo valor', () => {
    const s = memoria();
    const c: MatchConfig = { mode: 'training', aiCount: 2, difficulty: 'easy' };
    saveChoice(s, c);
    expect(loadChoice(s)).toEqual(c);
  });
  it('campos fora do domínio voltam ao padrão, campo a campo', () => {
    expect(loadChoice(memoria('{"mode":"x","aiCount":9}'))).toEqual(PADRAO);
    expect(loadChoice(memoria('{"mode":"survival","aiCount":9,"difficulty":"hard"}')))
      .toEqual({ mode: 'survival', aiCount: 1, difficulty: 'hard' });
  });
  it('lixo ou JSON de outro tipo devolve o padrão', () => {
    expect(loadChoice(memoria('lixo'))).toEqual(PADRAO);
    expect(loadChoice(memoria('null'))).toEqual(PADRAO);
    expect(loadChoice(memoria('[1]'))).toEqual(PADRAO);
  });
  it('preserva Sobrevivência / 3 IAs / difícil', () => {
    const s = memoria();
    const c: MatchConfig = { mode: 'survival', aiCount: 3, difficulty: 'hard' };
    saveChoice(s, c);
    expect(loadChoice(s)).toEqual(c);
  });
  it('storage que lança erro não quebra', () => {
    const ruim = { getItem: () => { throw new Error('x'); } };
    expect(loadChoice(ruim)).toEqual(PADRAO);
  });
});
