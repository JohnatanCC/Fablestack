// Cenário do tema 'cave' (Sobrevivência) em pixel art do PixelLab: o abismo do Fátuo, 32 px por bloco.
// De trás para a frente: parede azul da caverna, lado de fora no topo (céu escuro, lua, fumaça), fósseis
// gigantes desbotados e desfocados, serras de pedra, presas de osso com fogo azul em duas fileiras,
// morcegos-esqueleto, estalactites emoldurando o topo da tela; depois das torres: estacas, chamas azuis
// animadas (7 quadros) com brilho magenta por baixo e estacas grandes em primeiro plano.
// Cada camada tem um fator de parallax f: 1 = presa ao mundo, 0 = presa à tela.
// Tudo que é pesado (tintas, degradês, desfoque, ampliações) é feito uma vez ao carregar; por quadro só
// há drawImage e fillRect, sem gradiente novo.

import { PIT_Y } from './cave';
import type { SceneView } from './scenery';

/** px de sprite por bloco */
const PX = 32;
/** altura (blocos) em que a caverna termina e começa o céu de fora */
export const CAVE_TOP = 30;
/** parallax da borda entre a caverna e o lado de fora */
const TOP_F = 0.8;
/** blocos de céu à mostra para o lado de fora contar como totalmente aberto */
const OPEN_RAMP = 5;
/** subida da câmera (blocos) em que o parallax do chão para de crescer (como o mar do céu) */
const GROUND_RISE = 2.5;

/** azul da parede (véu azulado das camadas de fundo) e escuro do abismo */
const WALL: [number, number, number] = [70, 84, 190];
const DEEP: [number, number, number] = [28, 22, 78];

const FLAME_FRAMES = 7;
const FLAME_W = 180;
const FLAME_H = 63;
const BAT_FRAMES = 10;
const BAT_PX = 64;

/**
 * Quanto do lado de fora aparece (0 = caverna fechada, 1 = céu bem à mostra) para a câmera em camY
 * com viewHeight blocos de altura. Segue a mesma conta do desenho: a borda fica em CAVE_TOP e anda
 * com parallax TOP_F a partir da câmera em repouso (0,3 da altura da vista).
 */
export function caveOpen(camY: number, viewHeight: number): number {
  const edge = topY(viewHeight) + (camY - viewHeight * 0.3) * (1 - TOP_F);
  const k = (camY + viewHeight / 2 - edge) / OPEN_RAMP;
  return k <= 0 ? 0 : k >= 1 ? 1 : k;
}

/** vista (blocos) para a qual CAVE_TOP foi pensado */
const BASE_VIEW = 24;
/**
 * Altura da borda para uma vista de viewHeight blocos: com a câmera afastada (mais jogadores) a tela
 * mostra mais para cima, então a borda sobe junto e a caverna continua fechada no começo da partida.
 */
function topY(viewHeight: number) {
  return CAVE_TOP + Math.max(0, viewHeight - BASE_VIEW) * 0.8;
}

// ---------- carregamento ----------
const FILES = [
  'caverna/base', 'caverna/estacas', 'caverna/estalactites', 'caverna/presa-a', 'caverna/presa-b', 'caverna/presa-c',
  'caverna/fossil-cranio', 'caverna/fossil-espinha', 'caverna/fossil-garra', 'caverna/chamas', 'caverna/morcego', 'caverna/parede', 'caverna/coluna',
  'cenario/nuvem-longa', 'cenario/nuvem-g1',
] as const;
type Name = (typeof FILES)[number];
const img = new Map<Name, HTMLImageElement>();
let loaded = 0;
if (typeof Image !== 'undefined') {
  for (const f of FILES) {
    const im = new Image();
    im.onload = () => loaded++;
    im.src = `${import.meta.env.BASE_URL}sprites/${f}.png`;
    img.set(f, im);
  }
}
export function caveReady() {
  return loaded === FILES.length;
}

type Src = CanvasImageSource & { width: number; height: number };

/** cópia com uma tinta por cima (só onde há pixel), ampliada e/ou desfocada: feita uma vez */
function layer(src: Src, k: number, color: [number, number, number], scale = 1, blur = 0): HTMLCanvasElement {
  const pad = Math.ceil(blur * 2);
  const c = document.createElement('canvas');
  c.width = Math.round(src.width * scale) + pad * 2;
  c.height = Math.round(src.height * scale) + pad * 2;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  if (blur > 0) g.filter = `blur(${blur}px)`;
  g.drawImage(src, pad, pad, src.width * scale, src.height * scale);
  g.filter = 'none';
  if (k > 0) {
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${k})`;
    g.fillRect(0, 0, c.width, c.height);
  }
  return c;
}

/**
 * Como layer, para imagens que se repetem (na horizontal, na vertical ou nas duas): o desfoque é feito
 * com as cópias vizinhas já no lugar, então as bordas não escurecem e a emenda continua invisível.
 */
function tiledLayer(src: Src, k: number, color: [number, number, number], scale: number, blur: number, tx: boolean, ty: boolean): HTMLCanvasElement {
  const w = Math.round(src.width * scale), h = Math.round(src.height * scale);
  const padX = tx ? 0 : Math.ceil(blur * 2);
  const c = document.createElement('canvas');
  c.width = w + padX * 2;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  if (blur > 0) g.filter = `blur(${blur}px)`;
  for (let j = ty ? -1 : 0; j <= (ty ? 1 : 0); j++) for (let i = tx ? -1 : 0; i <= (tx ? 1 : 0); i++) g.drawImage(src, padX + i * w, j * h, w, h);
  g.filter = 'none';
  if (k > 0) {
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${k})`;
    g.fillRect(0, 0, c.width, c.height);
  }
  return c;
}

/** faixa de 1 px de largura com um degradê vertical */
function gradStrip(h: number, stops: [number, string][]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = h;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, h);
  for (const [p, col] of stops) gr.addColorStop(p, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, 1, h);
  return c;
}

function hash(i: number) {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** azul dos patamares distantes */
const FAR: [number, number, number] = [80, 102, 210];
const RANGE_FADE = 260;
/**
 * serras do fundo, da mais distante para a mais próxima:
 * [ampliação, desfoque (px), cor, força da tinta, parallax, base (blocos acima do buraco), deslocamento]
 */
const RANGES: [number, number, [number, number, number], number, number, number, number][] = [
  [3, 3.2, [32, 38, 114], 0.95, 0.14, -1.5, 0],
  [2.3, 2.2, [38, 44, 126], 0.92, 0.22, -1.6, 420],
  [1.7, 1.1, [44, 50, 138], 0.86, 0.32, -1.7, 150],
];
/** patamar: a serra em cima e, embaixo dela, a rocha se desfazendo na névoa da parede */
function terrace(ridge: HTMLCanvasElement, col: [number, number, number], fadeH: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = ridge.width;
  c.height = ridge.height + fadeH;
  const g = c.getContext('2d')!;
  const fade = g.createLinearGradient(0, ridge.height - 6, 0, c.height);
  fade.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0.92)`);
  fade.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
  g.fillStyle = fade;
  g.fillRect(0, ridge.height - 6, c.width, fadeH + 6);
  g.drawImage(ridge, 0, 0);
  return c;
}

/** lua crescente em pixels grandes, com um halo */
function buildMoon(): HTMLCanvasElement {
  const S = 96, P = 3;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const halo = g.createRadialGradient(S / 2, S / 2, 6, S / 2, S / 2, S / 2);
  halo.addColorStop(0, 'rgba(150,210,255,0.45)');
  halo.addColorStop(1, 'rgba(150,210,255,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += P) for (let x = 0; x < S; x += P) {
    const dx = x + P / 2 - S / 2, dy = y + P / 2 - S / 2;
    const inside = dx * dx + dy * dy < 19 * 19;
    const cut = (dx - 9) * (dx - 9) + (dy + 5) * (dy + 5) < 17 * 17;
    if (inside && !cut) {
      g.fillStyle = dx * dx + dy * dy < 15 * 15 ? '#eafcff' : '#9fe6ff';
      g.fillRect(x, y, P, P);
    }
  }
  return c;
}

interface Built {
  wall: HTMLCanvasElement;
  rock: HTMLCanvasElement;
  columns: HTMLCanvasElement[];
  ranges: HTMLCanvasElement[];
  tusksHuge: HTMLCanvasElement[];
  sky: HTMLCanvasElement;
  light: HTMLCanvasElement;
  moon: HTMLCanvasElement;
  smoke: HTMLCanvasElement[];
  rim: HTMLCanvasElement;
  fossils: HTMLCanvasElement[];
  ridge: HTMLCanvasElement;
  tusksBack: HTMLCanvasElement[];
  tusksFront: HTMLCanvasElement[];
  ceiling: HTMLCanvasElement;
  stakesBack: HTMLCanvasElement;
  stakesNear: HTMLCanvasElement;
  flamesBack: HTMLCanvasElement;
  ember: HTMLCanvasElement;
  deep: HTMLCanvasElement;
}
let built: Built | null = null;

function build(): Built {
  const g = (n: Name) => img.get(n)!;
  const tusks = [g('caverna/presa-a'), g('caverna/presa-b'), g('caverna/presa-c')];
  return {
    // parede: teto mais escuro, névoa clara no meio (como luz ao fundo da caverna), violeta embaixo
    wall: gradStrip(256, [[0, '#1c2270'], [0.3, '#262f8a'], [0.58, '#2f409e'], [0.82, '#262680'], [1, '#1e1762']]),
    // rocha da parede do fundo (grande e desbotada pela névoa) e colunas que ligam o chão ao teto
    rock: tiledLayer(g('caverna/parede'), 0.55, [40, 48, 134], 2, 2.6, true, true),
    columns: COLUMNS.map(([scale, , , tint, , blur, color]) => tiledLayer(g('caverna/coluna'), tint, color, scale, blur, false, true)),
    // serras em profundidade: quanto mais longe, maior, mais clara e mais fora de foco
    ranges: RANGES.map(([scale, blur, color, tint]) => terrace(layer(g('caverna/estacas'), tint, color, scale, blur), color, RANGE_FADE)),
    tusksHuge: tusks.map((t) => layer(t, 0.86, [46, 54, 140], 2.6, 2.2)),
    sky: gradStrip(128, [[0, '#0e1238'], [0.6, '#1c2a6a'], [1, '#34509c']]),
    // claridade fria que entra pela boca da caverna
    light: gradStrip(128, [[0, 'rgba(120,180,255,0.4)'], [1, 'rgba(120,180,255,0)']]),
    moon: buildMoon(),
    smoke: [layer(g('cenario/nuvem-longa'), 0.72, [58, 70, 140]), layer(g('cenario/nuvem-g1'), 0.8, [44, 54, 120])],
    rim: layer(g('caverna/estacas'), 0.9, [34, 42, 124], 2),
    // fósseis presos à parede do fundo: grandes, na cor da névoa, levemente fora de foco
    fossils: [
      layer(g('caverna/fossil-cranio'), 0.76, FOSSIL, 3.4, 1.9),
      layer(g('caverna/fossil-espinha'), 0.78, FOSSIL, 3.4, 1.9),
      layer(g('caverna/fossil-garra'), 0.77, FOSSIL, 3, 1.9),
    ],
    ridge: layer(g('caverna/estacas'), 0.66, [46, 46, 140], 1.5),
    tusksBack: tusks.map((t) => layer(t, 0.66, [52, 56, 150], 1.5)),
    tusksFront: tusks.map((t) => layer(t, 0.42, [58, 60, 160])),
    ceiling: layer(g('caverna/estalactites'), 0.18, DEEP, 1.5),
    stakesBack: layer(g('caverna/estacas'), 0.28, DEEP),
    stakesNear: layer(g('caverna/estacas'), 0.5, DEEP, 1.5, 0.8),
    flamesBack: layer(g('caverna/chamas'), 0.4, [40, 60, 200]),
    // brilho magenta/vermelho que sobe do fundo, por trás das chamas
    ember: gradStrip(64, [[0, 'rgba(255,60,150,0)'], [1, 'rgba(255,60,150,0.5)']]),
    deep: gradStrip(64, [[0, '#78f0ff'], [0.25, '#2f8fe8'], [0.6, '#3a2ea0'], [1, '#1c164e']]),
  };
}

// ---------- geometria ----------
/**
 * Um objeto do fundo com a borda de baixo em bottomY (y de tela) ainda tem alguma parte dentro da
 * caverna? A borda da caverna está em edgeY; acima dela (y menor) é o céu de fora.
 */
export function insideCave(bottomY: number, edgeY: number): boolean {
  return bottomY > edgeY;
}

/** y de tela de um ponto Y (blocos) numa camada com parallax f */
function py(v: SceneView, Y: number, f: number) {
  return v.toY(Y + (v.cam.y - v.refY) * (1 - f));
}
/** igual a py para o que fica apoiado no chão do abismo: o parallax para de crescer em GROUND_RISE */
function pyGround(v: SceneView, Y: number, f: number) {
  return v.toY(Y + Math.min(v.cam.y - v.refY, GROUND_RISE) * (1 - f));
}

/** repete uma imagem na horizontal pela tela toda; base = y de tela da borda de baixo */
function tileRow(ctx: CanvasRenderingContext2D, v: SceneView, src: CanvasImageSource, sx: number, sw: number, sh: number, base: number, f: number, extra = 0) {
  const k = v.ppu / PX;
  const tw = sw * k;
  const off = -(((v.cam.x * f * v.ppu + extra * k) % tw) + tw) % tw;
  for (let x = off - tw; x < v.w; x += tw) ctx.drawImage(src, sx, 0, sw, sh, Math.floor(x), Math.floor(base - sh * k), Math.ceil(tw) + 1, Math.ceil(sh * k));
}

/** objetos soltos repetidos a cada `period` blocos */
function scatter(ctx: CanvasRenderingContext2D, v: SceneView, src: HTMLCanvasElement, period: number, phase: number, base: number, f: number) {
  const k = v.ppu / PX;
  if (base - src.height * k > v.h || base < 0) return;
  const pw = period * v.ppu;
  const shift = v.cam.x * f * v.ppu;
  const start = Math.floor((shift - phase * v.ppu - v.w / 2 - (src.width * k) / 2) / pw);
  for (let n = start; ; n++) {
    const x = v.w / 2 + n * pw + phase * v.ppu - shift - (src.width * k) / 2;
    if (x > v.w) break;
    ctx.drawImage(src, Math.floor(x), Math.floor(base - src.height * k), Math.ceil(src.width * k), Math.ceil(src.height * k));
  }
}

/** cor dos fósseis na parede (osso visto através da névoa azul) */
const FOSSIL: [number, number, number] = [62, 74, 168];
/**
 * A parede do fundo é um só plano: tudo que está preso nela anda com o mesmo parallax, nos dois eixos,
 * para nada parecer solto. Com esse parallax a parede só desliza ~0,3 bloco por bloco de subida, então
 * a composição inteira (do chão ao topo) cabe em uns 35 blocos de parede.
 */
const WALL_F = 0.3;
/** força da névoa (degradê claro no meio) por cima da rocha da parede */
const WALL_VEIL = 0.5;
/**
 * colunas de rocha do chão ao teto, da mais distante para a mais próxima:
 * [ampliação, parallax, distância entre elas (blocos), tinta, fase, desfoque (px), cor]
 * A primeira é uma camada só de vultos: pilares enormes, bem escuros e fora de foco, colados na parede.
 */
const COLUMNS: [number, number, number, number, number, number, [number, number, number]][] = [
  [4.2, 0.32, 58, 0.86, 26, 3, [30, 34, 108]],
  [1.6, 0.38, 27, 0.62, 11, 1.4, [38, 44, 126]],
  [2.4, 0.5, 43, 0.4, -16, 0.6, [38, 44, 126]],
];
/** marca o fóssil que fica encostado na borda direita da tela, em vez de numa posição fixa */
const SKULL_AT_EDGE = Infinity;
/** quanto do fóssil da borda passa para fora da tela (blocos, na vista de BASE_VIEW) */
const EDGE_OVERFLOW = 5.5;
/**
 * O fóssil é o foco único do fundo: um só monstro (espinha, crânio e garra), uma vez, no centro do
 * palco. Nada dele se repete. [fóssil, x a partir do centro (blocos), base (blocos acima do buraco)],
 * medidos para a vista de BASE_VIEW blocos; com a câmera afastada a composição cresce junto.
 */
const FOSSILS: [number, number, number][] = [
  [1, -3, 1.5], // espinha em arco, no centro
  [0, SKULL_AT_EDGE, 9.5], // crânio de dragão, à direita: o pescoço sai pela borda da tela
  [2, -17, -2.5], // garra, à esquerda: sai do chão do abismo, por trás das serras
];

/**
 * x de tela do centro de um fóssil: w = largura da tela, X = posição a partir do centro do palco,
 * z = ampliação da composição. A parede só acompanha WALL_F do movimento da câmera.
 */
export function fossilCenterX(w: number, ppu: number, camX: number, centerX: number, X: number, z: number): number {
  return w / 2 + (centerX - camX) * WALL_F * ppu + X * z * ppu;
}
/** [presa, período, fase, parallax] */
const TUSKS_BACK: [number, number, number][] = [[0, 13, 2], [1, 17, 8], [2, 11, -3]];
const TUSKS_FRONT: [number, number, number][] = [[1, 19, 5], [0, 23, -8], [2, 29, 12]];

/** morcegos: cada um cruza a tela de tempos em tempos, em altura e sentido sorteados a cada passagem */
function drawBats(ctx: CanvasRenderingContext2D, v: SceneView, edge: number) {
  const sheet = img.get('caverna/morcego')!;
  const size = v.ppu * 2;
  const periods = [15, 23, 34];
  const cross = 9;
  for (let i = 0; i < periods.length; i++) {
    const t = v.time + i * 6.1;
    const cycle = Math.floor(t / periods[i]);
    const u = (t - cycle * periods[i]) / cross;
    if (u > 1) continue;
    const right = hash(cycle * 3 + i) > 0.5;
    const x = right ? -size + u * (v.w + 2 * size) : v.w + size - u * (v.w + 2 * size);
    const y = v.h * (0.12 + hash(cycle + i * 11) * 0.42) + Math.sin(u * 14 + i) * 0.6 * v.ppu;
    if (!insideCave(y - size / 2, edge)) continue; // morcego não sai da caverna
    const frame = Math.floor(v.time * 12 + i * 3) % BAT_FRAMES;
    ctx.drawImage(sheet, frame * BAT_PX, 0, BAT_PX, BAT_PX, Math.round(x - size / 2), Math.round(y - size / 2), size, size);
  }
}

/** fósseis encravados na parede */
function drawFossils(ctx: CanvasRenderingContext2D, v: SceneView, b: Built, edge: number) {
  const z = Math.max(1, v.cam.viewHeight / BASE_VIEW);
  const k = (v.ppu / PX) * z;
  for (const [i, X, Y] of FOSSILS) {
    const src = b.fossils[i];
    const base = py(v, PIT_Y + Y * z, WALL_F);
    const wpx = src.width * k, hpx = src.height * k;
    // o da borda: a ponta direita (o pescoço) fica EDGE_OVERFLOW para fora, em qualquer largura de tela
    const Xc = X === SKULL_AT_EDGE ? (v.w / 2 + EDGE_OVERFLOW * z * v.ppu - wpx / 2) / (z * v.ppu) : X;
    const x = fossilCenterX(v.w, v.ppu, v.cam.x, v.centerX ?? v.cam.x, Xc, z) - wpx / 2;
    if (!insideCave(base, edge) || base - hpx > v.h || x > v.w || x + wpx < 0) continue;
    ctx.drawImage(src, Math.floor(x), Math.floor(base - hpx), Math.ceil(wpx), Math.ceil(hpx));
  }
}

/** uma serra do fundo (com a rocha se desfazendo na névoa por baixo, para não aparecer um corte quando a câmera sobe) */
function range(ctx: CanvasRenderingContext2D, v: SceneView, b: Built, i: number, k: number) {
  const src = b.ranges[i];
  const f = RANGES[i][4];
  const base = pyGround(v, PIT_Y + RANGES[i][5], f) + RANGE_FADE * k;
  if (base < 0 || base - src.height * k > v.h) return;
  // sem a margem transparente que o desfoque deixa nas laterais, para as cópias emendarem
  const m = Math.ceil(RANGES[i][1] * 2) + 2;
  tileRow(ctx, v, src, m, src.width - 2 * m, src.height, base, f, RANGES[i][6]);
}

/** fundo da caverna, até antes das torres. false se os sprites ainda não carregaram */
export function drawCaveBack(ctx: CanvasRenderingContext2D, v: SceneView): boolean {
  if (!caveReady()) return false;
  const b = built ?? (built = build());
  const k = v.ppu / PX;
  const prev = ctx.imageSmoothingEnabled;
  const prevQ = ctx.imageSmoothingQuality;
  // fundo já é desfocado/degradê: suavização barata basta
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'low';

  // parede: rocha em blocos que anda com o parallax da parede nos dois eixos, e a névoa clara por cima
  {
    const tw = b.rock.width * k, th = b.rock.height * k;
    const ox = -((((v.cam.x * WALL_F * v.ppu) % tw) + tw) % tw);
    const oy = (((py(v, 0, WALL_F) % th) + th) % th) - th;
    for (let y = oy; y < v.h; y += th) for (let x = ox; x < v.w; x += tw) ctx.drawImage(b.rock, Math.floor(x), Math.floor(y), Math.ceil(tw) + 1, Math.ceil(th) + 1);
    ctx.globalAlpha = WALL_VEIL;
    ctx.drawImage(b.wall, 0, 0, v.w, v.h);
    ctx.globalAlpha = 1;
  }

  // lado de fora: tudo acima da borda (céu, lua, fumaça) e a crista de pedra recortada contra o céu
  const open = caveOpen(v.cam.y, v.cam.viewHeight);
  const edge = py(v, topY(v.cam.viewHeight), TOP_F);
  if (edge > 0) {
    ctx.drawImage(b.sky, 0, 0, v.w, Math.ceil(edge));
    const ms = 4 * v.ppu;
    ctx.drawImage(b.moon, v.w * 0.62 - ms / 2, edge - 7.5 * v.ppu - ms / 2, ms, ms);
    for (let i = 0; i < 5; i++) {
      const s = b.smoke[i % 2];
      const sw = s.width * k * 1.6, sh = s.height * k * 1.6;
      const span = v.w + sw;
      const x = ((((hash(i) * span + v.time * (6 + i * 2) * k - v.cam.x * 0.3 * v.ppu) % span) + span) % span) - sw;
      const y = edge - (4 + i * 2.3) * v.ppu - sh / 2;
      if (y + sh < 0 || y > edge) continue;
      ctx.globalAlpha = 0.75;
      ctx.drawImage(s, Math.floor(x), Math.floor(y), sw, sh);
    }
    ctx.globalAlpha = 1;
    tileRow(ctx, v, b.rim, 0, b.rim.width, b.rim.height, edge + 1.2 * v.ppu, TOP_F * 0.6);
  }

  // fósseis gigantes, desbotados e fora de foco
  // (recortados pela borda: nada de fóssil flutuando no céu de fora quando a torre fica muito alta)
  const clip = edge > 0;
  if (clip) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, edge, v.w, v.h - edge);
    ctx.clip();
  }
  // colunas de rocha ao longe: do teto (ou da borda da caverna) até sumirem atrás do chão
  for (let c = 0; c < COLUMNS.length; c++) {
    const [, f, period, , phase] = COLUMNS[c];
    if (c === 1) drawFossils(ctx, v, b, edge); // os fósseis ficam entre os vultos e as colunas
    const src = b.columns[c];
    const cw = src.width * k, chh = src.height * k;
    const pw = period * v.ppu;
    const shift = v.cam.x * f * v.ppu;
    const oy = (((py(v, 0, f) % chh) + chh) % chh) - chh;
    const start = Math.floor((shift - phase * v.ppu - v.w / 2 - cw) / pw);
    for (let n = start; ; n++) {
      // cada coluna sai um pouco da grade, para não parecerem postes em fila
      const x = v.w / 2 + n * pw + (phase + (hash(n * 7 + c * 31) - 0.5) * period * 0.45) * v.ppu - shift - cw / 2;
      if (x > v.w) break;
      if (x + cw < 0) continue;
      for (let y = oy; y < v.h; y += chh) ctx.drawImage(src, Math.floor(x), Math.floor(y), Math.ceil(cw), Math.ceil(chh) + 1);
    }
  }
  if (clip) ctx.restore();

  // serras e presas enormes ao longe, apoiadas no chão do abismo (descem com ele quando a torre sobe)
  range(ctx, v, b, 0, k);
  for (let i = 0; i < 3; i++) scatter(ctx, v, b.tusksHuge[i], 31 + i * 9, i * 13 - 7, pyGround(v, PIT_Y - 1, 0.18), 0.18);
  range(ctx, v, b, 1, k);
  range(ctx, v, b, 2, k);

  // serra de pedra e presas de trás
  ctx.imageSmoothingEnabled = k < 1;
  ctx.imageSmoothingQuality = 'high';
  tileRow(ctx, v, b.ridge, 0, b.ridge.width, b.ridge.height, pyGround(v, PIT_Y - 1.4, 0.45), 0.45, 70);
  for (const [i, period, phase] of TUSKS_BACK) scatter(ctx, v, b.tusksBack[i], period, phase, pyGround(v, PIT_Y - 1.2, 0.55), 0.55);
  // presas da frente, nítidas
  for (const [i, period, phase] of TUSKS_FRONT) scatter(ctx, v, b.tusksFront[i], period, phase, pyGround(v, PIT_Y - 1.6, 0.8), 0.8);

  drawBats(ctx, v, edge);

  // claridade de fora e estalactites emoldurando o topo (somem para cima quando a caverna abre)
  if (open > 0) {
    ctx.globalAlpha = open * 0.6;
    ctx.drawImage(b.light, 0, 0, v.w, v.h * 0.6);
    ctx.globalAlpha = 1;
  }
  if (open < 1) {
    const ch = b.ceiling.height * k;
    tileRow(ctx, v, b.ceiling, 0, b.ceiling.width, b.ceiling.height, ch * (1 - open * 1.2) - 0.25 * v.ppu, 0.9);
  }
  ctx.imageSmoothingEnabled = prev;
  ctx.imageSmoothingQuality = prevQ;
  return true;
}

/** chão do abismo por cima do pé das bases e das peças que caem: estacas, chamas e primeiro plano */
export function drawCaveFront(ctx: CanvasRenderingContext2D, v: SceneView) {
  if (!built) return;
  const b = built;
  const k = v.ppu / PX;
  const prev = ctx.imageSmoothingEnabled;
  const prevQ = ctx.imageSmoothingQuality;
  ctx.imageSmoothingEnabled = k < 1;
  ctx.imageSmoothingQuality = 'high';
  const frame = Math.floor(v.time * 9) % FLAME_FRAMES;
  const sway = Math.sin(v.time * 1.7) * 0.05;

  // estacas de trás e a fileira de chamas mais funda (mais escura, defasada)
  tileRow(ctx, v, b.stakesBack, 0, b.stakesBack.width, b.stakesBack.height, pyGround(v, PIT_Y - 3.1, 0.85), 0.85, 150);
  const backBase = pyGround(v, PIT_Y - 2.7 + sway, 0.92);
  tileRow(ctx, v, b.flamesBack, ((frame + 3) % FLAME_FRAMES) * FLAME_W, FLAME_W, FLAME_H, backBase, 0.92, 94);

  // chamas principais, presas ao mundo (não sobem com a câmera), e o fundo que se apaga para baixo
  const base = pyGround(v, PIT_Y - 3.3 - sway, 1);
  if (base - FLAME_H * k < v.h) {
    tileRow(ctx, v, img.get('caverna/chamas')!, frame * FLAME_W, FLAME_W, FLAME_H, base, 1);
    if (base < v.h) {
      ctx.drawImage(b.deep, 0, Math.floor(base) - 1, v.w, Math.max(v.h - base + 2, 6 * v.ppu));
      ctx.drawImage(b.ember, 0, Math.floor(base) - 1, v.w, 3.5 * v.ppu);
    }
  }
  // estacas grandes e escuras em primeiro plano, levemente fora de foco
  const near = pyGround(v, PIT_Y - 4.6, 1.3);
  if (near - b.stakesNear.height * k < v.h) {
    ctx.imageSmoothingEnabled = true;
    tileRow(ctx, v, b.stakesNear, 0, b.stakesNear.width, b.stakesNear.height, near + b.stakesNear.height * k * 0.55, 1.3, 40);
    const bottom = near + b.stakesNear.height * k * 0.55;
    if (bottom < v.h) {
      ctx.fillStyle = '#231c5a';
      ctx.fillRect(0, Math.floor(bottom) - 1, v.w, v.h - bottom + 2);
    }
  }
  ctx.imageSmoothingEnabled = prev;
  ctx.imageSmoothingQuality = prevQ;
}

/** base da torre (rocha suspensa por ossos): o topo plano (linha 0 do sprite) fica no chão das peças */
export function drawCaveBase(
  ctx: CanvasRenderingContext2D,
  x0: number, // tela: borda esquerda da ilha (y = 0)
  y0: number, // tela: chão da ilha
  islandWidth: number,
  ppu: number,
): boolean {
  if (!caveReady()) return false;
  const im = img.get('caverna/base')!;
  const k = ppu / PX;
  const sx = (islandWidth * PX) / 192; // o sprite (197 px) foi feito para 6 blocos
  const prev = ctx.imageSmoothingEnabled;
  const prevQ = ctx.imageSmoothingQuality;
  ctx.imageSmoothingEnabled = k * sx < 1;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(im, x0 - 2.5 * k * sx, y0, im.width * k * sx, im.height * k);
  ctx.imageSmoothingEnabled = prev;
  ctx.imageSmoothingQuality = prevQ;
  return true;
}
