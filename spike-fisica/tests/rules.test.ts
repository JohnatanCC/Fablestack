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
