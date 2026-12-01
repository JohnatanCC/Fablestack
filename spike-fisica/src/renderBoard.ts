import { drawIslandSprite } from './scenery';
import { drawCaveBase } from './caveScenery';
import type { Board, PieceData } from './board';
import type { Body } from 'planck';
import type { Effects } from './effects';
import { drawPieceArt, drawPieceDeco } from './art';
import { ELEMENT_COLOR, FLOAT_WARN, FloatIslandData, floatBob, floatStrength } from './spells';
import type { Projectile } from './curses';
import type { Theme } from './modes/types';

/**
 * Desenha uma torre (ilha, peças, enfeites, feitiços e maldições) de um tabuleiro.
 * `toXg`/`toY` são as conversões globais da cena; `offsetX` é a posição da ilha no mundo,
 * somada a todo x local do tabuleiro.
 */
export function drawBoard(
  ctx: CanvasRenderingContext2D,
  h: number,
  g: Board,
  toXg: (x: number) => number,
  toY: (y: number) => number,
  ppu: number,
  view: { debug: boolean; time: number },
  fx: Effects,
  offsetX: number,
  theme: Theme = 'sky',
  islandAlpha = 1,
) {
  const toX = (x: number) => toXg(x + offsetX);

  // recorde de altura (só sobre a área desta ilha)
  if (g.bestHeight > 0.5) {
    const sy = Math.round(toY(g.bestHeight)) + 0.5;
    const half = g.p.islandWidth / 2 + 4;
    ctx.strokeStyle = 'rgba(255,215,90,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(toX(-half), sy); ctx.lineTo(toX(half), sy); ctx.stroke();
  }

  // ilha
  const iw = g.p.islandWidth;
  // céu: terra com grama; caverna: plataforma de pedra com borda clara
  const cave = theme === 'cave';
  ctx.fillStyle = cave ? '#5d6068' : '#7b5a3c';
  if (islandAlpha !== 1) ctx.globalAlpha = islandAlpha;
  // sem os sprites carregados: os retângulos antigos
  // caverna: rocha suspensa por ossos (sprite); céu: ilha em sprite
  const drawn = cave ? drawCaveBase(ctx, toX(-iw / 2), toY(0), iw, ppu) : drawIslandSprite(ctx, toX(-iw / 2), toY(0), iw, ppu);
  if (!drawn) {
    ctx.fillRect(toX(-iw / 2), toY(0), iw * ppu, 2 * ppu);
    ctx.fillStyle = cave ? '#b4bac6' : '#5fae4e';
    ctx.fillRect(toX(-iw / 2), toY(0), iw * ppu, Math.max(2, ppu * 0.25));
  }
  if (islandAlpha !== 1) ctx.globalAlpha = 1;

  // ilhas flutuantes (Terra arcana)
  for (const fb of g.spells.floatIslands) {
    const d = fb.getUserData() as FloatIslandData;
    const p = fb.getPosition();
    const x0 = toX(p.x - d.w / 2), x1 = toX(p.x + d.w / 2), yt = toY(p.y + d.h / 2), yb = toY(p.y - d.h / 2);
    ctx.fillStyle = 'rgba(192,123,255,0.25)';
    ctx.beginPath();
    ctx.ellipse(toX(p.x), yb + ppu * 0.5, (x1 - x0) * 0.45, ppu * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cave ? '#5d6068' : '#7b5a3c';
    ctx.beginPath();
    ctx.moveTo(x0, yt);
    ctx.lineTo(x1, yt);
    ctx.lineTo(x1 - ppu * 0.3, yb);
    ctx.lineTo(toX(p.x), yb + ppu * 0.55);
    ctx.lineTo(x0 + ppu * 0.3, yb);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = cave ? '#b4bac6' : '#5fae4e';
    ctx.fillRect(x0, yt, x1 - x0, Math.max(2, ppu * 0.22));
  }

  // guia vertical da peça ativa
  if (g.active) {
    const [minX, maxX, minY] = bodyBounds(g.active.body);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(toX(minX), toY(minY), (maxX - minX) * ppu, h);
  }

  // peças
  for (let b = g.world.getBodyList(); b; b = b.getNext()) {
    const data = b.getUserData() as PieceData | undefined;
    if (!data || data.kind !== 'piece') continue;
    const pos = b.getPosition();
    const wob = fx.offset(b);
    ctx.save();
    // peça flutuante (Ar) balança só no desenho
    const fl = g.spells.floaties.get(b);
    ctx.translate(toX(pos.x + wob.dx), toY(pos.y + (fl ? floatBob(fl.t) * floatStrength(fl) : 0)));
    ctx.rotate(-b.getAngle() - wob.rot);
    const lw = Math.max(1, Math.round(ppu * 0.08));
    const ench = data.enchant;
    let placedEnch = data.state === 'placed' ? ench : undefined;
    // levitação acabando: o brilho do Ar pisca, cada vez mais rápido, avisando que a peça vai cair
    if (fl && fl.life < FLOAT_WARN) {
      const left = Math.max(0, fl.life);
      const phase = (FLOAT_WARN - left) * (3 + (FLOAT_WARN - left) * 2);
      if (Math.sin(phase * Math.PI * 2) < 0) placedEnch = undefined;
    }
    const st = g.status.get(b);
    // a construção em si
    drawPieceArt(ctx, data.def, ppu, view.time);
    // tinta por cima da arte conforme feitiço/maldição
    const tint =
      st?.burned ? 'rgba(30,25,25,0.72)' :
      st?.soap ? 'rgba(245,215,245,0.62)' :
      placedEnch === 'earth' ? 'rgba(105,110,120,0.55)' :
      placedEnch === 'air' ? 'rgba(235,250,255,0.42)' : null;
    for (const [cx, cy] of data.def.cells) {
      const x = cx * ppu - ppu / 2;
      const y = -cy * ppu - ppu / 2;
      if (tint) {
        ctx.fillStyle = tint;
        ctx.fillRect(x, y, ppu, ppu);
      }
      if (st?.burned) {
        // carvão: brasas alaranjadas nas rachaduras
        ctx.globalAlpha = 0.45 + 0.35 * Math.sin(view.time * 5 + cx * 3 + cy);
        ctx.strokeStyle = '#ff7828';
        ctx.lineWidth = Math.max(1, lw * 0.7);
        ctx.beginPath();
        ctx.moveTo(x + ppu * 0.2, y + ppu * 0.3);
        ctx.lineTo(x + ppu * 0.5, y + ppu * 0.5);
        ctx.lineTo(x + ppu * 0.75, y + ppu * 0.35);
        ctx.moveTo(x + ppu * 0.5, y + ppu * 0.5);
        ctx.lineTo(x + ppu * 0.45, y + ppu * 0.8);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (st?.soap) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(x + ppu * 0.3, y + ppu * 0.35, ppu * 0.12, 0, Math.PI * 2);
        ctx.arc(x + ppu * 0.65, y + ppu * 0.62, ppu * 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
      if (st?.wet) {
        ctx.fillStyle = 'rgba(120,190,255,0.35)';
        ctx.fillRect(x, y, ppu, ppu);
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        const d = ((view.time * 1.5 + cx * 0.37) % 1) * ppu;
        ctx.fillRect(x + ppu * 0.7, y + d * 0.8, Math.max(1, ppu * 0.06), ppu * 0.18);
      }
      if (st?.weed) {
        // tufos de erva daninha
        ctx.fillStyle = '#4c9a2a';
        for (let i = 0; i < 3; i++) {
          const bx = x + ppu * (0.2 + i * 0.3);
          const sway = Math.sin(view.time * 4 + i + cx) * ppu * 0.04;
          ctx.beginPath();
          ctx.moveTo(bx - ppu * 0.08, y + ppu * 0.15);
          ctx.lineTo(bx + sway, y - ppu * 0.22);
          ctx.lineTo(bx + ppu * 0.08, y + ppu * 0.15);
          ctx.closePath();
          ctx.fill();
        }
      }
      if (placedEnch === 'earth') {
        // rachaduras de pedra
        ctx.strokeStyle = 'rgba(40,40,50,0.6)';
        ctx.lineWidth = Math.max(1, lw * 0.6);
        ctx.beginPath();
        ctx.moveTo(x + ppu * 0.25, y + ppu * 0.2);
        ctx.lineTo(x + ppu * 0.45, y + ppu * 0.5);
        ctx.lineTo(x + ppu * 0.35, y + ppu * 0.8);
        ctx.stroke();
      } else if (placedEnch === 'water') {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        const wv = Math.sin(view.time * 4 + cx * 2) * ppu * 0.05;
        ctx.fillRect(x + ppu * 0.15, y + ppu * 0.2 + wv, ppu * 0.5, Math.max(1, ppu * 0.08));
      } else if (placedEnch === 'air') {
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = Math.max(1, lw * 0.6);
        ctx.beginPath();
        ctx.arc(x + ppu * 0.5, y + ppu * 0.55, ppu * 0.18, Math.PI * 0.2, Math.PI * 1.4);
        ctx.stroke();
      }
    }
    // peça controlada amaldiçoada com sabão: contorno rosado
    if (data.state === 'active' && g.active?.soap) {
      ctx.globalAlpha = 0.55 + 0.45 * Math.sin(view.time * 6);
      ctx.strokeStyle = '#f082dc';
      ctx.lineWidth = Math.max(2, ppu * 0.12);
      for (const [cx, cy] of data.def.cells) ctx.strokeRect(cx * ppu - ppu / 2, -cy * ppu - ppu / 2, ppu, ppu);
      ctx.globalAlpha = 1;
    }
    // peça controlada encantada: contorno brilhante na cor do elemento
    if (data.state === 'active' && g.active?.enchant) {
      ctx.globalAlpha = 0.55 + 0.45 * Math.sin(view.time * 8);
      ctx.strokeStyle = ELEMENT_COLOR[g.active.enchant];
      ctx.lineWidth = Math.max(2, ppu * 0.14);
      for (const [cx, cy] of data.def.cells) ctx.strokeRect(cx * ppu - ppu / 2, -cy * ppu - ppu / 2, ppu, ppu);
      ctx.globalAlpha = 1;
    }
    if (view.debug) {
      ctx.strokeStyle = b.isAwake() ? (data.state === 'active' ? '#fff' : '#ff3') : '#3f3';
      ctx.lineWidth = 1;
      // formas reais de colisão
      for (let f = b.getFixtureList(); f; f = f.getNext()) {
        const verts = (f.getShape() as unknown as { m_vertices: { x: number; y: number }[] }).m_vertices;
        ctx.beginPath();
        verts.forEach((v, i) => (i ? ctx.lineTo(v.x * ppu, -v.y * ppu) : ctx.moveTo(v.x * ppu, -v.y * ppu)));
        ctx.closePath();
        ctx.stroke();
      }
      const c = b.getLocalCenter();
      ctx.fillStyle = '#f0f';
      ctx.fillRect(c.x * ppu - 2, -c.y * ppu - 2, 4, 4);
    }
    ctx.restore();
  }

  // enfeites (lampião, estandarte, chaminé): sem colisão, sempre por cima das outras peças
  for (let b = g.world.getBodyList(); b; b = b.getNext()) {
    const data = b.getUserData() as PieceData | undefined;
    if (!data || data.kind !== 'piece') continue;
    const pos = b.getPosition();
    const wob = fx.offset(b);
    ctx.save();
    // peça flutuante (Ar) balança só no desenho
    const fl = g.spells.floaties.get(b);
    ctx.translate(toX(pos.x + wob.dx), toY(pos.y + (fl ? floatBob(fl.t) * floatStrength(fl) : 0)));
    ctx.rotate(-b.getAngle() - wob.rot);
    if (g.status.get(b)?.burned) ctx.globalAlpha = 0.55;
    drawPieceDeco(ctx, data.def, ppu, view.time);
    ctx.restore();
  }

  // bolha d'água em volta da torre
  const bt = g.spells.bubbleTime;
  if (bt > 0 && (bt > 3 || Math.sin(view.time * 18) > -0.3)) {
    const rx = (g.p.islandWidth / 2 + 1.2) * ppu;
    const ry = (Math.max(g.towerTop, 2) / 2 + 1.6) * ppu;
    const cy = toY(Math.max(g.towerTop, 2) / 2 - 0.3);
    ctx.fillStyle = 'rgba(120,190,255,0.13)';
    ctx.strokeStyle = 'rgba(180,225,255,0.75)';
    ctx.lineWidth = Math.max(2, ppu * 0.08);
    ctx.beginPath();
    ctx.ellipse(toX(0), cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.ellipse(toX(0), cy, rx * 0.85, ry * 0.88, 0, Math.PI * 1.1, Math.PI * 1.35);
    ctx.stroke();
  }

  // bolas de fogo
  for (const fb of g.spells.fireballs) {
    if (fb.delay > 0) continue;
    // rastro (do mais velho para o mais novo)
    for (let i = fb.trail.length - 1; i >= 1; i--) {
      const pt = fb.trail[i];
      const k = 1 - i / fb.trail.length;
      ctx.globalAlpha = 0.15 + 0.6 * k;
      ctx.fillStyle = trailColor(Math.round(90 + 60 * k));
      ctx.beginPath();
      ctx.arc(toX(pt.x), toY(pt.y), ppu * (0.12 + 0.25 * k), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // bola: borda laranja, miolo amarelo
    ctx.fillStyle = '#ff7a2a';
    ctx.beginPath();
    ctx.arc(toX(fb.x), toY(fb.y), ppu * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.arc(toX(fb.x), toY(fb.y), ppu * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }

  // projéteis das maldições (bola de fogo e meteoros)
  for (const pr of g.curses.projectiles) if (pr.delay <= 0) drawProjectile(ctx, pr, toX, toY, ppu);

  // raio
  const bolt = g.curses.bolt;
  if (bolt) {
    let seed = bolt.seed;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const pts: [number, number][] = [];
    const n = 12;
    for (let i = 0; i <= n; i++) {
      const y = bolt.yTop + (bolt.yBottom - bolt.yTop) * (i / n);
      pts.push([bolt.x + (i === 0 || i === n ? 0 : (rnd() - 0.5) * 1.4), y]);
    }
    for (const [w, c] of [[0.5, 'rgba(255,240,150,0.5)'], [0.18, '#fffbe0']] as [number, string][]) {
      ctx.strokeStyle = c;
      ctx.lineWidth = Math.max(2, ppu * w);
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(toX(x), toY(y)) : ctx.moveTo(toX(x), toY(y))));
      ctx.stroke();
    }
  }


  // tempestade: nuvem escura + chuva sobre a torre
  const cu = g.curses;
  if (cu.stormTime > 0) {
    const topY = Math.max(g.towerTop, 2) + 5;
    const a = Math.min(1, cu.stormTime * 2);
    ctx.globalAlpha = 0.85 * a;
    ctx.fillStyle = '#3c405a';
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(toX(i * 1.3), toY(topY + Math.sin(i * 1.7) * 0.4), ppu * (1.4 + (i % 2) * 0.3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.7 * a;
    ctx.strokeStyle = '#aac8ff';
    ctx.lineWidth = Math.max(1, ppu * 0.05);
    ctx.beginPath();
    const floor = Math.max(cu.stormFloor, -0.5);
    for (let i = 0; i < 60; i++) {
      const rx = ((i * 0.618) % 1) * (g.p.islandWidth + 3) - (g.p.islandWidth + 3) / 2;
      const fall = (view.time * 14 + i * 3.7) % (topY - floor);
      const ry = topY - 0.5 - fall;
      ctx.moveTo(toX(rx), toY(ry));
      ctx.lineTo(toX(rx - 0.15), toY(ry - 0.6));
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // nuvem densa (Ar arcano): uma massa de nuvem grande e quase opaca sobre a torre inteira
  if (cu.cloudTime > 0) {
    const a = Math.min(1, cu.cloudTime * 1.5, (8 - cu.cloudTime) * 3);
    const halfW = g.p.islandWidth / 2 + 2.5;
    const y0 = -0.8;
    const y1 = Math.max(g.towerTop, 2) + 3.5;
    // miolo sólido
    ctx.globalAlpha = 0.94 * a;
    ctx.fillStyle = '#e2e6f0';
    ctx.fillRect(toX(-halfW), toY(y1), halfW * 2 * ppu, (y1 - y0) * ppu);
    // borda fofa (silhueta de nuvem) em volta do miolo
    const puff = (x: number, y: number, r: number) => {
      ctx.beginPath();
      ctx.arc(toX(x), toY(y), r * ppu, 0, Math.PI * 2);
      ctx.fill();
    };
    for (let x = -halfW; x <= halfW + 0.01; x += 1.2) {
      const wob = Math.sin(view.time * 0.8 + x) * 0.15;
      puff(x, y1 + wob, 1.1);
      puff(x + 0.6, y0 - 0.2 - wob, 0.9);
    }
    for (let y = y0; y <= y1 + 0.01; y += 1.2) {
      const wob = Math.cos(view.time * 0.7 + y) * 0.15;
      puff(-halfW + wob, y, 1.1);
      puff(halfW - wob, y + 0.6, 1.1);
    }
    // sombras internas que se movem devagar (dá volume e "rodamoinho")
    for (let i = 0; i < 14; i++) {
      const cx = ((i * 0.37) % 1 - 0.5) * halfW * 1.6 + Math.sin(view.time * 0.5 + i) * 0.6;
      const cy = y0 + ((i * 0.53) % 1) * (y1 - y0) + Math.cos(view.time * 0.4 + i * 2) * 0.4;
      ctx.globalAlpha = 0.35 * a;
      ctx.fillStyle = '#bec4d6';
      puff(cx, cy, 1.2 + (i % 3) * 0.4);
      ctx.globalAlpha = 0.5 * a;
      ctx.fillStyle = '#fafbff';
      puff(cx + 0.4, cy + 0.4, 0.8);
    }
    ctx.globalAlpha = 1;
  }
  // pontos onde a aderência age (depuração)
  if (view.debug) {
    ctx.fillStyle = '#ff8a00';
    for (const pt of g.stickPoints) ctx.fillRect(toX(pt.x) - 3, toY(pt.y) - 3, 6, 6);
  }
}

/** [minX, maxX, minY, maxY] em unidades de mundo. */
export function bodyBounds(b: Body): [number, number, number, number] {
  const data = b.getUserData() as PieceData;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [cx, cy] of data.def.cells) {
    for (const [ox, oy] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      const p = b.getWorldPoint({ x: cx + ox, y: cy + oy });
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
  }
  return [minX, maxX, minY, maxY];
}


/** cores dos rastros de fogo, uma string por tom de verde (sem montar rgba() a cada partícula) */
const trailColors = new Map<number, string>();
function trailColor(green: number) {
  let c = trailColors.get(green);
  if (!c) trailColors.set(green, (c = `rgb(255,${green},30)`));
  return c;
}

function drawProjectile(
  ctx: CanvasRenderingContext2D,
  pr: Projectile,
  toX: (x: number) => number,
  toY: (y: number) => number,
  ppu: number,
) {
  for (let i = pr.trail.length - 1; i >= 1; i--) {
    const pt = pr.trail[i];
    const k = 1 - i / pr.trail.length;
    ctx.globalAlpha = 0.12 + 0.6 * k;
    ctx.fillStyle = trailColor(Math.round(80 + 70 * k));
    ctx.beginPath();
    ctx.arc(toX(pt.x), toY(pt.y), ppu * (0.12 + (pr.kind === 'meteor' ? 0.4 : 0.25) * k), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (pr.kind === 'meteor') {
    ctx.fillStyle = '#ff7a2a';
    ctx.beginPath();
    ctx.arc(toX(pr.x), toY(pr.y), ppu * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5a4a44';
    ctx.beginPath();
    ctx.arc(toX(pr.x), toY(pr.y), ppu * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a675f';
    ctx.beginPath();
    ctx.arc(toX(pr.x - 0.1), toY(pr.y + 0.1), ppu * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#d6304a';
    ctx.beginPath();
    ctx.arc(toX(pr.x), toY(pr.y), ppu * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffb35a';
    ctx.beginPath();
    ctx.arc(toX(pr.x), toY(pr.y), ppu * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
}
