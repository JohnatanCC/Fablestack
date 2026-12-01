import { describe, expect, it } from 'vitest';
import type { Body } from 'planck';
import { Board } from '../src/board';
import { DEFAULTS } from '../src/config';
import { EMPTY_INPUT } from '../src/controllers';
import { PIECES } from '../src/pieces';

const DT = 1 / 60;
const def = (n: string) => PIECES.find((p) => p.name === n)!;
const steps = (b: Board, n: number) => { for (let i = 0; i < n; i++) b.step(DT, EMPTY_INPUT); };
function drop(b: Board, name: string, x: number, rot = 0, enchant?: 'air' | 'water') {
  b.placeTestPiece(def(name), x, rot, Math.max(b.towerTop, 0) + 4, { enchant });
  for (let i = 0; i < 900 && b.active; i++) b.step(DT, EMPTY_INPUT);
}
const worldBodies = (b: Board) => {
  const s = new Set<Body>();
  for (let x = b.world.getBodyList(); x; x = x.getNext()) s.add(x);
  return s;
};

describe('regras: estabilidade e altura com feitiços', () => {
  it('peça transformada em água não deixa um "fantasma" na lista de peças', () => {
    const b = new Board({ ...DEFAULTS });
    b.spawnPaused = true;
    drop(b, 'O', 0);
    drop(b, 'I', 0.5, 1, 'water');
    const alive = worldBodies(b);
    for (const p of b.placed) expect(alive.has(p)).toBe(true);
  });

  it('torre com peça flutuante (Ar) consegue ficar parada', () => {
    const b = new Board({ ...DEFAULTS });
    b.spawnPaused = true;
    drop(b, 'O', 0);
    drop(b, 'I', 2, 1, 'air');
    steps(b, 240);
    expect(b.stableTime).toBeGreaterThan(1);
  });

  it('peça flutuante conta como chão para a altura da torre', () => {
    const b = new Board({ ...DEFAULTS });
    b.spawnPaused = true;
    drop(b, 'I', 2.5, 1, 'air'); // flutuante sozinha, sem nada encostado
    steps(b, 120);
    const floaty = [...b.placed][0];
    expect(b.spells.floaties.has(floaty)).toBe(true);
    expect(b.towerTop).toBeGreaterThan(0.9); // o topo da peça flutuante (~1) conta
  });

  it('a levitação do Ar passa com o tempo: a peça sem apoio cai', () => {
    const b = new Board({ ...DEFAULTS, airFloatTime: 3 });
    b.spawnPaused = true;
    drop(b, 'O', 0);
    const base = b.lastReleased!;
    drop(b, 'I', 0, 0, 'air');
    const piece = b.lastReleased!;
    b.removePiece(base); // tira o apoio: a peça de Ar fica sozinha no ar
    const y0 = piece.getPosition().y;
    steps(b, 60 * 2); // ainda dentro do tempo: continua no ar
    expect(b.spells.floaties.has(piece)).toBe(true);
    expect(piece.getPosition().y).toBeGreaterThan(y0 - 0.05);
    steps(b, 60 * 3); // passou de 3 s: virou peça comum e caiu na ilha
    expect(b.spells.floaties.has(piece)).toBe(false);
    expect((piece.getUserData() as { enchant?: string }).enchant).toBeUndefined();
    expect(piece.getPosition().y).toBeLessThan(y0 - 1.5);
  });

  it('peça de Ar bem apoiada continua no lugar quando a levitação acaba', () => {
    const b = new Board({ ...DEFAULTS, airFloatTime: 2 });
    b.spawnPaused = true;
    drop(b, 'O', 0);
    drop(b, 'O', 0, 0, 'air'); // em cima da outra, bem apoiada
    const air = [...b.placed].find((p) => (p.getUserData() as { enchant?: string }).enchant === 'air')!;
    const y0 = air.getPosition().y;
    steps(b, 60 * 4);
    expect(b.spells.floaties.has(air)).toBe(false);
    expect(air.getPosition().y).toBeGreaterThan(y0 - 0.2); // só assentou os 0,08 que tinha subido
    expect(b.placed.has(air)).toBe(true);
  });
});

describe('feedback: peça solta', () => {
  it('lastReleased é a peça solta, não um bloco de água', () => {
    const b = new Board({ ...DEFAULTS });
    b.spawnPaused = true;
    drop(b, 'O', 0);
    const seq = b.releaseSeq;
    drop(b, 'I', 0.5, 1, 'water');
    expect(b.releaseSeq).toBe(seq + 1);
    const rel = b.lastReleased!;
    expect((rel.getUserData() as { def: { name: string } }).def.name).toBe('I');
    expect(b.placed.has(rel)).toBe(false); // destruída: nenhum "Perfeito!" agendado
  });
});

describe('regras: peças de pé', () => {
  it('Água arcana conta 1, peça destruída sai da conta', () => {
    const b = new Board({ ...DEFAULTS });
    b.spawnPaused = true;
    drop(b, 'O', 0);
    drop(b, 'I', 0.5, 1, 'water');
    expect(b.standingPieces()).toBe(2);
    const first = [...b.placed].find((p) => (p.getUserData() as { def: { name: string } }).def.name === 'O')!;
    b.removePiece(first);
    expect(b.standingPieces()).toBe(1);
  });

  it('peça fora da ilha que caiu não conta', () => {
    const b = new Board({ ...DEFAULTS });
    b.spawnPaused = true;
    drop(b, 'O', 0);
    expect(b.standingPieces()).toBe(1);
    b.removePiece([...b.placed][0]);
    expect(b.standingPieces()).toBe(0);
  });
});
