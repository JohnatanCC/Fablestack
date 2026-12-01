// Arte das construções: sprites do PixelLab (32 px por bloco) quando carregados; senão, a arte
// antiga desenhada em código. Tudo no espaço local da peça: 1 bloco = u pixels, y para BAIXO (tela).
import type { PieceDef } from './pieces';

// ---------- sprites do PixelLab ----------
/** px do sprite por bloco; cada sprite tem 16 px de margem em volta das células (cabem os enfeites) */
const SPRITE_BLOCK = 32;
const pieceImgs = new Map<string, HTMLImageElement>();
const pieceReady = new Set<string>();
if (typeof Image !== 'undefined') {
  for (const name of ['O', 'T', 'L', 'J', 'I', 'S', 'Z', 'TW', 'H', 'G', 'W']) {
    const im = new Image();
    im.onload = () => pieceReady.add(name);
    im.src = `${import.meta.env.BASE_URL}sprites/pecas/${name}.png`;
    pieceImgs.set(name, im);
  }
}

/** desenha o sprite da peça centrado na origem; false se ainda não carregou */
function drawPieceSprite(ctx: CanvasRenderingContext2D, def: PieceDef, u: number): boolean {
  if (!pieceReady.has(def.name)) return false;
  const im = pieceImgs.get(def.name)!;
  const k = u / SPRITE_BLOCK;
  const prev = ctx.imageSmoothingEnabled;
  // ampliando: pixels nítidos; reduzindo (câmera afastada): suaviza para não "comer" o contorno
  ctx.imageSmoothingEnabled = k < 1;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(im, (-im.width / 2) * k, (-im.height / 2) * k, im.width * k, im.height * k);
  ctx.imageSmoothingEnabled = prev;
  return true;
}

/** fumacinha subindo de (x, y) */
function smoke(ctx: CanvasRenderingContext2D, x: number, y: number, u: number, time: number) {
  for (let i = 0; i < 3; i++) {
    const t = (time * 0.6 + i / 3) % 1;
    ctx.fillStyle = `rgba(235,235,240,${(0.5 * (1 - t)).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x + Math.sin(t * 6 + i) * u * 0.1, y - t * u * 0.9, u * (0.1 + t * 0.15), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** halo do lampião, tremulando, centrado em (x, y) */
function lampHalo(ctx: CanvasRenderingContext2D, x: number, y: number, u: number, time: number) {
  const flick = 0.85 + 0.15 * Math.sin(time * 9) * Math.sin(time * 5.3);
  const halo = ctx.createRadialGradient(x, y, 0, x, y, u * 1.1);
  halo.addColorStop(0, `rgba(255,215,106,${(0.45 * flick).toFixed(2)})`);
  halo.addColorStop(1, 'rgba(255,215,106,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(x - u * 1.1, y - u * 1.1, u * 2.2, u * 2.2);
}

const C = {
  outline: '#2a1d1a',
  stone: '#9a9da6',
  stoneDark: '#7c7f89',
  stoneLight: '#bfc2ca',
  wood: '#a4693a',
  woodDark: '#764623',
  woodLight: '#c99159',
  iron: '#5c6068',
  roof: '#c2413b',
  roofDark: '#8f2e2a',
  plaster: '#efe2c4',
  glow: '#ffd76a',
};

/** Grade da peça: converte coordenada de grade (gx, gy com y para cima) em pixel do canto superior esquerdo. */
function grid(def: PieceDef, u: number) {
  const xs = def.cells.map((c) => c[0]);
  const ys = def.cells.map((c) => c[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const has = new Set(def.cells.map(([x, y]) => `${Math.round(x - minX)},${Math.round(y - minY)}`));
  return {
    /** canto superior esquerdo da célula (gx, gy) */
    at: (gx: number, gy: number) => ({ x: (minX + gx) * u - u / 2, y: -(minY + gy) * u - u / 2 }),
    has: (gx: number, gy: number) => has.has(`${gx},${gy}`),
    cells: def.cells.map(([x, y]) => [Math.round(x - minX), Math.round(y - minY)] as [number, number]),
    rows: Math.round(maxY - minY) + 1,
    /** vértice (vx, vy) da grade (y para cima) em pixels */
    corner: (vx: number, vy: number) => ({ x: (minX + vx) * u - u / 2, y: -(minY + vy) * u + u / 2 }),
  };
}

type Grid = ReturnType<typeof grid>;

/**
 * Contorno da UNIÃO dos blocos como um único caminho, com todos os cantos arredondados
 * (convexos e côncavos) — assim as partes de uma construção parecem uma peça só.
 */
function unionPath(ctx: CanvasRenderingContext2D, g: Grid, u: number, radius: number) {
  // arestas de borda orientadas (interior à esquerda, com y para cima)
  const next = new Map<string, [number, number]>();
  const key = (x: number, y: number) => x + ',' + y;
  for (const [x, y] of g.cells) {
    if (!g.has(x, y - 1)) next.set(key(x, y), [x + 1, y]);
    if (!g.has(x + 1, y)) next.set(key(x + 1, y), [x + 1, y + 1]);
    if (!g.has(x, y + 1)) next.set(key(x + 1, y + 1), [x, y + 1]);
    if (!g.has(x - 1, y)) next.set(key(x, y + 1), [x, y]);
  }
  ctx.beginPath();
  const used = new Set<string>();
  for (const startKey of next.keys()) {
    if (used.has(startKey)) continue;
    // percorre o laço
    const loop: [number, number][] = [];
    let k = startKey;
    while (!used.has(k)) {
      used.add(k);
      const [x, y] = k.split(',').map(Number);
      loop.push([x, y]);
      const n = next.get(k);
      if (!n) break;
      k = key(n[0], n[1]);
    }
    // remove pontos colineares
    const pts = loop.filter((p, i) => {
      const a = loop[(i - 1 + loop.length) % loop.length];
      const b = loop[(i + 1) % loop.length];
      return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
    }).map(([x, y]) => g.corner(x, y));
    if (pts.length < 3) continue;
    const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const start = mid(pts[pts.length - 1], pts[0]);
    ctx.moveTo(start.x, start.y);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const n2 = pts[(i + 1) % pts.length];
      const m = mid(p, n2);
      ctx.arcTo(p.x, p.y, m.x, m.y, Math.min(radius, u * 0.5));
    }
    ctx.closePath();
  }
}

/**
 * Construção de pedra desenhada como UMA forma: tijolos contínuos, chanfro de luz/sombra
 * acompanhando o contorno e contorno só na borda externa.
 */
function stoneShape(ctx: CanvasRenderingContext2D, g: Grid, u: number, lw: number, inside?: () => void) {
  const r = u * 0.16;
  // limites em pixels
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [gx, gy] of g.cells) {
    const p = g.at(gx, gy);
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + u); y1 = Math.max(y1, p.y + u);
  }
  ctx.save();
  unionPath(ctx, g, u, r);
  ctx.clip();
  ctx.fillStyle = C.stone;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  // tijolos alinhados à grade (contínuos entre as partes)
  ctx.strokeStyle = C.stoneDark;
  ctx.lineWidth = Math.max(1, lw * 0.6);
  ctx.beginPath();
  const rowH = u / 2;
  for (let r2 = 0, y = y0; y < y1 - 0.5; r2++, y += rowH) {
    if (r2 > 0) (ctx.moveTo(x0, y), ctx.lineTo(x1, y));
    const off = r2 % 2 ? u * 0.25 : u * 0.75;
    for (let vx = x0 + off; vx < x1 - 1; vx += u) (ctx.moveTo(vx, y), ctx.lineTo(vx, y + rowH));
  }
  ctx.stroke();
  inside?.();
  // chanfro: luz em cima/esquerda e sombra embaixo/direita, seguindo o contorno
  const b = Math.max(1, lw * 1.6);
  ctx.save();
  ctx.translate(b, b);
  unionPath(ctx, g, u, r);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = b * 2;
  ctx.stroke();
  ctx.save();
  ctx.translate(-b, -b);
  unionPath(ctx, g, u, r);
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = b * 2;
  ctx.stroke();
  ctx.restore();
  // contorno externo único
  unionPath(ctx, g, u, r);
  ctx.strokeStyle = C.outline;
  ctx.lineWidth = lw * 1.2;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** caminho de retângulo com cantos arredondados */
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Bloco polido: preenche, aplica textura (recortada no formato), chanfro claro em cima/esquerda
 * e escuro embaixo/direita, e contorno com cantos arredondados.
 */
function block(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, lw: number,
  fill: string, texture?: () => void, round = 0.14,
) {
  const r = Math.min(w, h) * round + lw * 0.5;
  ctx.save();
  rr(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  texture?.();
  const b = Math.max(1, lw * 1.5);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(x, y, w, b);
  ctx.fillRect(x, y, b, h);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(x, y + h - b * 1.2, w, b * 1.2);
  ctx.fillRect(x + w - b, y, b, h);
  ctx.restore();
  rr(ctx, x + lw / 2, y + lw / 2, w - lw, h - lw, r);
  ctx.strokeStyle = C.outline;
  ctx.lineWidth = lw;
  ctx.stroke();
}

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, lw: number) {
  block(ctx, x, y, w, h, lw, fill, undefined, 0.2);
}

/** bloco de pedra com juntas de tijolo */
function stone(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, u: number, lw: number) {
  block(ctx, x, y, w, h, lw, C.stone, () => {
    ctx.strokeStyle = C.stoneDark;
    ctx.lineWidth = Math.max(1, lw * 0.6);
    const rowH = u / 2;
    ctx.beginPath();
    for (let r = 1; r * rowH < h - 0.5; r++) (ctx.moveTo(x, y + r * rowH), ctx.lineTo(x + w, y + r * rowH));
    for (let r = 0; r * rowH < h - 0.5; r++) {
      const off = r % 2 ? u * 0.25 : u * 0.75;
      for (let vx = x + off; vx < x + w - 1; vx += u) (ctx.moveTo(vx, y + r * rowH), ctx.lineTo(vx, Math.min(y + h, y + (r + 1) * rowH)));
    }
    ctx.stroke();
  }, 0.1);
}

/** painel de tábuas de madeira */
function planks(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, u: number, lw: number, vertical = false) {
  block(ctx, x, y, w, h, lw, C.wood, () => {
    ctx.strokeStyle = C.woodDark;
    ctx.lineWidth = Math.max(1, lw * 0.6);
    ctx.beginPath();
    const step = u / 3;
    if (vertical) for (let vx = x + step; vx < x + w - 1; vx += step) (ctx.moveTo(vx, y), ctx.lineTo(vx, y + h));
    else for (let vy = y + step; vy < y + h - 1; vy += step) (ctx.moveTo(x, vy), ctx.lineTo(x + w, vy));
    ctx.stroke();
  });
}

/** viga diagonal (mão-francesa) com contorno */
function brace(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, u: number, lw: number) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = C.outline;
  ctx.lineWidth = u * 0.16 + lw * 2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.strokeStyle = C.woodDark;
  ctx.lineWidth = u * 0.16;
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/** prego/cavilha de ferro */
function peg(ctx: CanvasRenderingContext2D, x: number, y: number, u: number) {
  ctx.fillStyle = C.iron;
  ctx.beginPath();
  ctx.arc(x, y, u * 0.06, 0, Math.PI * 2);
  ctx.fill();
}

/** Desenha a construção (parte com colisão). */
export function drawPieceArt(ctx: CanvasRenderingContext2D, def: PieceDef, u: number, time: number) {
  void time; // o corpo da peça é estático: vem de um sprite em cache
  if (drawPieceSprite(ctx, def, u)) return;
  const s = pieceSprite(def, u);
  const k = u / s.u;
  ctx.drawImage(s.c, -s.ox * k, -s.oy * k, s.c.width * k, s.c.height * k);
}

function drawPieceVector(ctx: CanvasRenderingContext2D, def: PieceDef, u: number) {
  drawPieceBody(ctx, def, u, 0);
  if (def.art === 'pillar') drawSeams(ctx, def, u);
}

// ---------- cache de sprites das construções ----------
// O corpo da peça só depende da forma e do tamanho do bloco (u). Desenhá-lo em vetor a cada quadro
// custava centenas de caminhos, recortes (clip) e arcos por quadro. O sprite é refeito quando u
// muda de degrau (3% por degrau, sempre arredondando para cima, então só é reduzido ao desenhar).
interface Sprite { c: HTMLCanvasElement; u: number; ox: number; oy: number }
const SPRITE_STEP = Math.log(1.03);
const spriteCache = new WeakMap<PieceDef, Map<number, Sprite>>();

function pieceSprite(def: PieceDef, u: number): Sprite {
  const step = Math.ceil(Math.log(Math.max(1, u)) / SPRITE_STEP - 1e-9);
  let byStep = spriteCache.get(def);
  if (!byStep) spriteCache.set(def, (byStep = new Map()));
  let s = byStep.get(step);
  if (s) {
    // LRU: o degrau usado vai para o fim da ordem de inserção (o despejo tira o mais antigo)
    if (byStep.size > 1) {
      byStep.delete(step);
      byStep.set(step, s);
    }
  } else {
    const su = Math.exp(step * SPRITE_STEP);
    const xs = def.cells.map((c) => c[0]);
    const ys = def.cells.map((c) => c[1]);
    const pad = Math.ceil(su * 0.25) + 2; // contornos e chanfros passam um pouco da célula
    const ox = (0.5 - Math.min(...xs)) * su + pad;
    const oy = (Math.max(...ys) + 0.5) * su + pad;
    const c = document.createElement('canvas');
    c.width = Math.ceil((Math.max(...xs) - Math.min(...xs) + 1) * su + pad * 2);
    c.height = Math.ceil((Math.max(...ys) - Math.min(...ys) + 1) * su + pad * 2);
    const g = c.getContext('2d')!;
    g.translate(ox, oy);
    drawPieceVector(g, def, su);
    s = { c, u: su, ox, oy };
    // guarda poucos degraus por peça (zoom da câmera passa por vários)
    if (byStep.size >= 4) byStep.delete(byStep.keys().next().value!);
    byStep.set(step, s);
  }
  return s;
}

function drawPieceBody(ctx: CanvasRenderingContext2D, def: PieceDef, u: number, time: number) {
  const g = grid(def, u);
  const lw = Math.max(1, u * 0.07);
  void time;
  switch (def.art) {
    case 'crate': {
      const p = g.at(0, 1);
      const s = u * 2;
      planks(ctx, p.x, p.y, s, s, u, lw, true);
      // moldura e X
      ctx.strokeStyle = C.woodDark;
      ctx.lineWidth = u * 0.16;
      ctx.strokeRect(p.x + u * 0.12, p.y + u * 0.12, s - u * 0.24, s - u * 0.24);
      ctx.lineWidth = u * 0.2;
      ctx.beginPath();
      ctx.moveTo(p.x + u * 0.2, p.y + u * 0.2);
      ctx.lineTo(p.x + s - u * 0.2, p.y + s - u * 0.2);
      ctx.moveTo(p.x + s - u * 0.2, p.y + u * 0.2);
      ctx.lineTo(p.x + u * 0.2, p.y + s - u * 0.2);
      ctx.stroke();
      ctx.strokeStyle = C.woodLight;
      ctx.lineWidth = u * 0.06;
      ctx.stroke();
      for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        rect(ctx, p.x + cx * (s - u * 0.32), p.y + cy * (s - u * 0.32), u * 0.32, u * 0.32, C.iron, lw * 0.7);
      }
      break;
    }
    case 'bridge': {
      // largura 3 e altura 2 exatas: tabuleiro no topo (encosta na borda de cima),
      // pilar descendo até a borda de baixo, mãos-francesas no meio
      const pl = g.at(1, 0);
      const d = g.at(0, 1);
      const deckH = u * 0.6;
      stone(ctx, pl.x + u * 0.12, d.y + deckH - lw, u * 0.76, u * 2 - deckH + lw, u, lw);
      brace(ctx, pl.x + u * 0.14, pl.y + u * 0.2, pl.x - u * 0.55, d.y + deckH, u, lw);
      brace(ctx, pl.x + u * 0.86, pl.y + u * 0.2, pl.x + u * 1.55, d.y + deckH, u, lw);
      planks(ctx, d.x, d.y, u * 3, deckH, u, lw);
      // guarda-corpo baixo desenhado dentro do tabuleiro
      ctx.fillStyle = C.woodDark;
      for (let i = 0; i <= 6; i++) ctx.fillRect(d.x + u * 0.14 + i * (u * 3 - u * 0.4) / 6, d.y + u * 0.1, u * 0.12, u * 0.22);
      for (const px of [0.25, 1.5, 2.75]) peg(ctx, d.x + px * u, d.y + deckH * 0.72, u);
      break;
    }
    case 'pillar': {
      // 4 blocos inteiros de pedra; capitel e base são faixas dentro do primeiro/último bloco
      const top = g.at(0, 3);
      stone(ctx, top.x, top.y, u, u * 4, u, lw);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(top.x + u * 0.1, top.y + u * 0.3, u * 0.12, u * 3.4);
      rect(ctx, top.x, top.y, u, u * 0.28, C.stoneLight, lw); // capitel
      rect(ctx, top.x, top.y + u * 4 - u * 0.28, u, u * 0.28, C.stoneLight, lw); // base
      break;
    }
    case 'lamp':
    case 'banner': {
      const postX = def.art === 'lamp' ? 0 : 1;
      const armX = def.art === 'lamp' ? 1 : 0;
      // largura 2 e altura 3 exatas: poste ocupa a altura toda, braço vai até a borda de fora
      const top = g.at(postX, 2);
      const arm = g.at(armX, 2);
      const right = armX > postX;
      const postW = u * 0.72;
      const postL = top.x + (u - postW) / 2;
      // mão-francesa ligando poste e braço (atrás)
      brace(ctx, right ? postL + postW : postL, top.y + u * 1.05, right ? arm.x + u * 0.55 : arm.x + u * 0.45, arm.y + u * 0.4, u, lw);
      // poste
      planks(ctx, postL, top.y + u * 0.1, postW, u * 3 - u * 0.1, u, lw, true);
      // braço: uma viga contínua que nasce em cima do poste e vai até a borda de fora
      const beamX = right ? postL : arm.x;
      const beamW = right ? arm.x + u - postL : postL + postW - arm.x;
      planks(ctx, beamX, top.y, beamW, u * 0.42, u, lw);
      // cavilhas na junção poste/braço
      peg(ctx, postL + postW * 0.3, top.y + u * 0.21, u);
      peg(ctx, postL + postW * 0.7, top.y + u * 0.21, u);
      // base de pedra no pé do poste (largura do bloco)
      const b = g.at(postX, 0);
      rect(ctx, b.x, b.y + u * 0.62, u, u * 0.38, C.stoneLight, lw);
      break;
    }
    case 'stairsR':
    case 'stairsL': {
      stoneShape(ctx, g, u, lw, () => {
        // pisos dos degraus: faixa clara no topo de cada bloco sem bloco acima
        ctx.fillStyle = C.stoneLight;
        for (const [gx, gy] of g.cells) {
          if (g.has(gx, gy + 1)) continue;
          const p = g.at(gx, gy);
          ctx.fillRect(p.x, p.y, u, u * 0.2);
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.fillRect(p.x, p.y + u * 0.2, u, Math.max(1, lw * 0.8));
          ctx.fillStyle = C.stoneLight;
        }
      });
      break;
    }
    case 'watchtower': {
      const b = g.at(0, 1);
      stoneShape(ctx, g, u, lw, () => {
        // topo claro das ameias e cornija contínua
        ctx.fillStyle = C.stoneLight;
        for (const gx of [0, 2]) {
          const m = g.at(gx, 2);
          ctx.fillRect(m.x, m.y, u, u * 0.2);
        }
        ctx.fillRect(b.x, b.y, u * 3, u * 0.18);
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(b.x, b.y + u * 0.18, u * 3, Math.max(1, lw * 0.8));
      });
      // janelinha em arco, acesa
      const wx = b.x + u * 1.5;
      const wy = b.y + u * 0.55;
      ctx.fillStyle = C.outline;
      ctx.beginPath();
      ctx.moveTo(wx - u * 0.24, wy + u * 0.6);
      ctx.lineTo(wx - u * 0.24, wy);
      ctx.arc(wx, wy, u * 0.24, Math.PI, 0);
      ctx.lineTo(wx + u * 0.24, wy + u * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = C.glow;
      ctx.beginPath();
      ctx.moveTo(wx - u * 0.15, wy + u * 0.52);
      ctx.lineTo(wx - u * 0.15, wy);
      ctx.arc(wx, wy, u * 0.15, Math.PI, 0);
      ctx.lineTo(wx + u * 0.15, wy + u * 0.52);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'cottage': {
      const wall = g.at(0, 0);
      rect(ctx, wall.x, wall.y, u * 3, u, C.plaster, lw);
      // enxaimel
      ctx.strokeStyle = C.woodDark;
      ctx.lineWidth = u * 0.1;
      ctx.beginPath();
      for (const vx of [0.05, 1, 2, 2.95]) (ctx.moveTo(wall.x + vx * u, wall.y), ctx.lineTo(wall.x + vx * u, wall.y + u));
      ctx.moveTo(wall.x, wall.y + u * 0.08);
      ctx.lineTo(wall.x + u * 3, wall.y + u * 0.08);
      ctx.stroke();
      // porta
      rect(ctx, wall.x + u * 1.25, wall.y + u * 0.3, u * 0.5, u * 0.7, C.woodDark, lw * 0.8);
      ctx.fillStyle = C.glow;
      ctx.fillRect(wall.x + u * 1.62, wall.y + u * 0.62, u * 0.07, u * 0.07);
      // janelas acesas
      for (const wx of [0.3, 2.3]) rect(ctx, wall.x + wx * u, wall.y + u * 0.3, u * 0.4, u * 0.35, C.glow, lw * 0.8);
      // telhado (linha de cima)
      const r = g.at(0, 1);
      ctx.save();
      rr(ctx, r.x, r.y, u * 3, u, u * 0.14);
      ctx.clip();
      ctx.fillStyle = C.roof;
      ctx.fillRect(r.x, r.y, u * 3, u);
      // fileiras de telhas (escamas)
      ctx.strokeStyle = C.roofDark;
      ctx.lineWidth = Math.max(1, lw * 0.6);
      ctx.beginPath();
      for (let row = 0; row < 3; row++) {
        const ty = r.y + (row + 1) * (u / 3);
        const off = row % 2 ? u / 6 : 0;
        for (let tx = r.x + off; tx < r.x + u * 3 - 1; tx += u / 3) {
          ctx.moveTo(tx, ty);
          ctx.arc(tx + u / 6, ty, u / 6, Math.PI, 0, true);
        }
      }
      ctx.stroke();
      // cumeeira clara em cima e beiral escuro embaixo, dentro do bloco
      rect(ctx, r.x, r.y, u * 3, u * 0.14, '#e0675f', lw * 0.7);
      rect(ctx, r.x, r.y + u * 0.86, u * 3, u * 0.14, C.roofDark, lw * 0.7);
      ctx.restore();
      rr(ctx, r.x + lw / 2, r.y + lw / 2, u * 3 - lw, u - lw, u * 0.14);
      ctx.strokeStyle = C.outline;
      ctx.lineWidth = lw;
      ctx.stroke();
      break;
    }
    case 'gate': {
      const t = g.at(0, 1);
      stoneShape(ctx, g, u, lw);
      // arco sobre o vão
      const cx = t.x + u * 1.5;
      const cy = t.y + u * 1.05;
      ctx.fillStyle = C.stoneLight;
      ctx.beginPath();
      ctx.arc(cx, cy, u * 0.62, Math.PI, 0);
      ctx.arc(cx, cy, u * 0.42, 0, Math.PI, true);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = C.outline;
      ctx.lineWidth = lw;
      ctx.stroke();
      // pequenas bandeiras nas colunas
      for (const gx of [0, 2]) {
        const p = g.at(gx, 1);
        ctx.fillStyle = C.roof;
        ctx.beginPath();
        ctx.moveTo(p.x + u * 0.32, p.y + u * 0.25);
        ctx.lineTo(p.x + u * 0.68, p.y + u * 0.25);
        ctx.lineTo(p.x + u * 0.68, p.y + u * 0.95);
        ctx.lineTo(p.x + u * 0.5, p.y + u * 0.82);
        ctx.lineTo(p.x + u * 0.32, p.y + u * 0.95);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = C.glow;
        ctx.fillRect(p.x + u * 0.46, p.y + u * 0.45, u * 0.08, u * 0.18);
      }
      break;
    }
    case 'water':
    default: {
      for (const [gx, gy] of g.cells) {
        const p = g.at(gx, gy);
        if (def.art === 'water') rect(ctx, p.x, p.y, u, u, 'rgba(80,170,255,0.8)', lw);
        else stone(ctx, p.x, p.y, u, u, u, lw);
      }
    }
  }
}

/** Emendas sutis nas bordas internas entre blocos de colisão (ajuda a "contar os quadrados"). */
function drawSeams(ctx: CanvasRenderingContext2D, def: PieceDef, u: number) {
  const g = grid(def, u);
  ctx.strokeStyle = 'rgba(25,15,10,0.3)';
  ctx.lineWidth = Math.max(1, u * 0.04);
  ctx.beginPath();
  for (const [gx, gy] of g.cells) {
    const p = g.at(gx, gy);
    if (g.has(gx + 1, gy)) (ctx.moveTo(p.x + u, p.y + u * 0.1), ctx.lineTo(p.x + u, p.y + u * 0.9));
    if (g.has(gx, gy + 1)) (ctx.moveTo(p.x + u * 0.1, p.y), ctx.lineTo(p.x + u * 0.9, p.y));
  }
  ctx.stroke();
}

/** Enfeites SEM colisão, desenhados numa camada por cima de todas as peças. */
export function drawPieceDeco(ctx: CanvasRenderingContext2D, def: PieceDef, u: number, time: number) {
  if (pieceReady.has(def.name)) {
    // o sprite já traz lampião, estandarte e chaminé: aqui só o que se mexe
    // (posições medidas nos sprites, relativas ao centro, em blocos)
    if (def.art === 'lamp') lampHalo(ctx, 0.55 * u, -0.2 * u, u, time);
    else if (def.art === 'cottage') smoke(ctx, -0.92 * u, -1.25 * u, u, time);
    return;
  }
  const g = grid(def, u);
  const lw = Math.max(1, u * 0.07);
  switch (def.art) {
    case 'lamp': {
      // lampião pendurado embaixo do braço
      const arm = g.at(1, 2);
      const lx = arm.x + u * 0.55;
      const top = arm.y + u * 0.42;
      ctx.strokeStyle = C.outline;
      ctx.lineWidth = Math.max(1, lw * 0.7);
      ctx.beginPath();
      ctx.moveTo(lx, top);
      ctx.lineTo(lx, top + u * 0.25);
      ctx.stroke();
      const flick = 0.85 + 0.15 * Math.sin(time * 9) * Math.sin(time * 5.3);
      const halo = ctx.createRadialGradient(lx, top + u * 0.6, 0, lx, top + u * 0.6, u * 1.1);
      halo.addColorStop(0, `rgba(255,215,106,${(0.45 * flick).toFixed(2)})`);
      halo.addColorStop(1, 'rgba(255,215,106,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(lx - u * 1.1, top - u * 0.5, u * 2.2, u * 2.2);
      rect(ctx, lx - u * 0.22, top + u * 0.25, u * 0.44, u * 0.58, C.glow, lw * 0.8);
      rect(ctx, lx - u * 0.28, top + u * 0.2, u * 0.56, u * 0.1, C.iron, lw * 0.6);
      rect(ctx, lx - u * 0.18, top + u * 0.83, u * 0.36, u * 0.1, C.iron, lw * 0.6);
      break;
    }
    case 'banner': {
      // estandarte pendurado embaixo do braço, balançando de leve
      const arm = g.at(0, 2);
      const bx = arm.x + u * 0.15;
      const by = arm.y + u * 0.42;
      const w = u * 0.7;
      const h = u * 1.35;
      const sway = Math.sin(time * 2) * u * 0.05;
      ctx.fillStyle = C.roof;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + w, by);
      ctx.lineTo(bx + w + sway, by + h);
      ctx.lineTo(bx + w / 2 + sway, by + h - u * 0.25);
      ctx.lineTo(bx + sway, by + h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = C.outline;
      ctx.lineWidth = lw;
      ctx.stroke();
      // emblema dourado (losango)
      ctx.fillStyle = C.glow;
      const ex = bx + w / 2 + sway * 0.5;
      const ey = by + h * 0.42;
      ctx.beginPath();
      ctx.moveTo(ex, ey - u * 0.2);
      ctx.lineTo(ex + u * 0.14, ey);
      ctx.lineTo(ex, ey + u * 0.2);
      ctx.lineTo(ex - u * 0.14, ey);
      ctx.closePath();
      ctx.fill();
      rect(ctx, bx - u * 0.05, by - u * 0.05, w + u * 0.1, u * 0.1, C.woodDark, lw * 0.6);
      break;
    }
    case 'cottage': {
      // chaminé saindo do telhado, com fumacinha
      const r = g.at(2, 1);
      const cx = r.x + u * 0.25;
      rect(ctx, cx, r.y - u * 0.4, u * 0.3, u * 0.55, C.stone, lw * 0.8);
      for (let i = 0; i < 3; i++) {
        const t = (time * 0.6 + i / 3) % 1;
        ctx.fillStyle = `rgba(235,235,240,${(0.5 * (1 - t)).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(cx + u * 0.15 + Math.sin(t * 6 + i) * u * 0.1, r.y - u * 0.5 - t * u * 0.9, u * (0.1 + t * 0.15), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }
}
