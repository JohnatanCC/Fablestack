import { Body, Box, Polygon, PolygonShape } from 'planck';
import { Board, type PieceData } from '../board';
import type { Params } from '../config';
import type { FloatIslandData } from '../spells';

/**
 * Cópia invisível da torre para a IA testar jogadas. Cria corpos só no mundo da cópia:
 * nada é compartilhado com o tabuleiro real, então simular aqui nunca mexe no jogo.
 */
export function cloneBoard(real: Board, simParams: Partial<Params> = { substeps: 2 }): Board {
  // sorteio próprio e fixo: a cópia nunca consome o sorteio do jogo (Math.random ou o do tabuleiro
  // real), então quantas cópias a IA faz não muda as peças que o jogo sorteia
  const sim = new Board({ ...real.p, ...simParams }, { rng: cloneRng() });
  sim.spawnPaused = true;
  sim.active = null;

  const map = new Map<Body, Body>();
  // na ordem de colocação; depois qualquer peça que esteja em placed mas não em placedOrder
  for (const src of [...real.placedOrder, ...real.placed]) {
    if (!real.placed.has(src) || map.has(src)) continue;
    const dst = copyPiece(sim, src);
    map.set(src, dst);
    sim.addPlaced(dst);
    const st = real.status.get(src);
    if (st) {
      sim.status.set(dst, { ...st });
      sim.refreshMaterial(dst);
    }
  }

  for (const [src, f] of real.spells.floaties) {
    const dst = map.get(src);
    if (dst) sim.spells.floaties.set(dst, { ...f });
  }
  for (const [src, t] of real.spells.waterCells) {
    const dst = map.get(src);
    if (dst) sim.spells.waterCells.set(dst, t);
  }
  for (const isl of real.spells.floatIslands) {
    const d = isl.getUserData() as FloatIslandData;
    const body = sim.world.createBody({ type: 'static', position: isl.getPosition(), angle: isl.getAngle() });
    body.createFixture({ shape: new Box(d.w / 2, d.h / 2), friction: sim.p.friction });
    body.setUserData({ kind: 'floatIsland', w: d.w, h: d.h } satisfies FloatIslandData);
    sim.spells.floatIslands.push(body);
  }
  sim.curses.quakeTime = real.curses.quakeTime;
  sim.towerTop = real.towerTop;
  return sim;
}

/** recria uma peça colocada no mundo da cópia com as mesmas formas, massa, posição e velocidade */
function copyPiece(sim: Board, src: Body): Body {
  const data = src.getUserData() as PieceData;
  const dst = sim.world.createBody({
    type: src.isStatic() ? 'static' : 'dynamic',
    position: src.getPosition(),
    angle: src.getAngle(),
    linearDamping: src.getLinearDamping(),
    angularDamping: src.getAngularDamping(),
    bullet: src.isBullet(),
    fixedRotation: src.isFixedRotation(),
  });
  // as formas guardam a paridade da colisão (folga no eixo certo): copia vértice a vértice
  for (let f = src.getFixtureList(); f; f = f.getNext()) {
    const shape = f.getShape() as PolygonShape;
    dst.createFixture({
      shape: new Polygon(shape.m_vertices.map((v) => ({ x: v.x, y: v.y }))),
      density: f.getDensity(),
      friction: f.getFriction(),
      restitution: f.getRestitution(),
    });
  }
  dst.resetMassData();
  dst.setGravityScale(src.getGravityScale());
  dst.setUserData({ ...data } satisfies PieceData);
  if (!dst.isStatic()) {
    const v = src.getLinearVelocity();
    dst.setLinearVelocity({ x: v.x, y: v.y });
    dst.setAngularVelocity(src.getAngularVelocity());
  }
  dst.setAwake(src.isAwake());
  return dst;
}

/** gerador fixo (sempre a mesma sequência) para as cópias: simulações reproduzíveis */
function cloneRng(): () => number {
  let a = 0x9e3779b9;
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return a / 4294967296;
  };
}
