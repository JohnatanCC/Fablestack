// Cenário do tema 'céu' (Corrida/Treino) em pixel art do PixelLab, 32 px por bloco, em camadas.
// De trás para a frente: céu (escurece e ganha estrelas com a altura), brilho do horizonte, sol,
// nuvens, cordilheira desfocada, montanhas, névoa, morros, ilhas flutuantes (uma com cachoeira e
// arco-íris), pétalas, pássaros, borboletas, faixas do mar de trás com reflexos do sol; depois das
// torres: faixas da frente, faixas fundas e ondas desfocadas em primeiro plano.
// Cada camada tem um fator de parallax f: 1 = presa ao mundo, 0 = presa à tela.
// Tudo que é pesado (tintas, degradês, desfoque) é feito uma vez ao carregar.

import type { Cam } from './camera';

/** px de sprite por bloco */
const PX = 32;
const FOG: [number, number, number] = [214, 236, 255];
const DARK: [number, number, number] = [24, 48, 120];

// ---------- carregamento ----------
const FILES = [
  'agua', 'agua-frente', 'cordilheira', 'montanha-meio-a', 'montanha-meio-b', 'montanha-grande-a', 'montanha-grande-b',
  'morro', 'nuvem', 'nuvem-longa', 'nuvem-bola', 'nuvem-g1', 'nuvem-g2', 'nuvem-g3', 'ilha', 'ilha-arvores',
  'ilha-p', 'ilha-m', 'ilha-g', 'cachoeira', 'passaro', 'borboleta',
] as const;
type Name = (typeof FILES)[number];
const img = new Map<Name, HTMLImageElement>();
let loaded = 0;
if (typeof Image !== 'undefined') {
  for (const f of FILES) {
    const im = new Image();
    im.onload = () => loaded++;
    im.src = `${import.meta.env.BASE_URL}sprites/cenario/${f}.png`;
    img.set(f, im);
  }
}
export function sceneryReady() {
  return loaded === FILES.length;
}

/** cópia da imagem com uma tinta por cima (só onde há pixel); por padrão, névoa */
function tinted(src: CanvasImageSource & { width: number; height: number }, k: number, color = FOG): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext('2d')!;
  g.drawImage(src, 0, 0);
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
const mix = (a: number, b: number, k: number) => Math.round(a * (1 - k) + b * k);
/** azul fundo do mar misturado com uma tinta */
const deepColor = (k: number, c: [number, number, number]) => `rgb(${mix(0x2d, c[0], k)},${mix(0x63, c[1], k)},${mix(0xb5, c[2], k)})`;

function hash(i: number) {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// ---------- medidas ----------
const STRIPS = 9;
/** faixas da frente (passam na frente das ilhas) */
const FRONT = 3;
/** faixas fundas extras, abaixo das da frente (enchem a parte de baixo da tela) */
const DEEP_STRIPS = 2;
const WATER_FRAMES = 5;
const WATER_W = 48; // largura de um tile (px do sprite)
const WATER_H = 32;
/** topo da faixa do fundo, em blocos (acima do chão da ilha: é o efeito 2.5D) */
const HORIZON_Y = 1.44;
const STRIP_STEP = 10 / PX;
/** parallax da faixa do fundo do mar (igual ao das montanhas: elas ficam sempre apoiadas no horizonte) */
const SEA_BACK_F = 0.4;
/** quanto a base das montanhas e morros afunda atrás da primeira faixa do mar (blocos) */
const SINK = 0.3;
/** subida da câmera (blocos) em que o parallax do mar e das montanhas para de crescer */
const GROUND_RISE = 2.5;
/** ondas desfocadas bem perto da câmera: topo (blocos) e parallax (> 1: passam mais rápido que o mundo) */
const NEAR_Y = -2.7;
const NEAR_F = 1.4;
const NEAR_W = 144;
const NEAR_H = 108;
/** ilhas flutuantes: parallax horizontal comum e posição da ilha das árvores (blocos acima do horizonte) */
const ISLE_FX = 0.5;
const SKY_ISLE_X = 3.5;
const SKY_ISLE_Y = 14.5;
const SKY_ISLE_F = 0.55;
/** cachoeira: cai pela frente da ilha das árvores, no vão entre a árvore roxa e a turquesa (px do sprite da ilha) */
const FALL_X = 131;
const FALL_Y = 79;
const FALL_W = 22;
const FALL_TILE = 64;
const FALL_LEN = 150;
/** arco-íris da ilha: raio e centro (px do sprite da ilha); os pés ficam na grama, um de cada lado */
const RAINBOW_R = 74;
/** altura do arco: mais alto que largo, para passar por cima das copas */
const RAINBOW_H = 104;
const RAINBOW_CX = 94;
const RAINBOW_BASE = 82;
/** altura (blocos acima do repouso) em que o céu chega ao tom mais escuro */
const SKY_DARK_AT = 30;
const SPRITE_FRAMES = 9; // pássaro e borboleta

/** [sprite, x (blocos, parallax ISLE_FX), topo (blocos acima do horizonte), parallax vertical, névoa] */
const ISLES: [Name, number, number, number, number][] = [
  ['ilha-p', -11, 9, 0.45, 0.3],
  ['ilha-m', 9.5, 21, 0.55, 0.05],
  ['ilha-m', -14, 30, 0.45, 0.28],
  ['ilha-g', -8, 26, 0.55, 0.05],
  ['ilha-p', 8, 31, 0.55, 0.05],
];
/** nuvens: [sprite, x inicial (px do sprite), altura (blocos acima do horizonte), velocidade (px do sprite/s), parallax, névoa] */
const CLOUDS: [Name, number, number, number, number, number][] = [
  ['nuvem-bola', 300, 5.5, 4, 0.15, 0.35], ['nuvem-longa', 150, 7.2, 6, 0.15, 0.25], ['nuvem', 40, 9.3, 9, 0.15, 0.15],
  ['nuvem-bola', 520, 11, 5, 0.15, 0.35], ['nuvem', 700, 8, 7, 0.15, 0.2],
  ['nuvem-g3', 900, 7, 5, 0.25, 0.12], ['nuvem-g1', 200, 12.5, 8, 0.3, 0], ['nuvem-g2', 1100, 18, 6, 0.3, 0.05],
  ['nuvem-g3', 500, 23, 10, 0.3, 0], ['nuvem-g1', 1500, 28, 7, 0.3, 0.05], ['nuvem-g2', 0, 33, 9, 0.3, 0],
];
const PETALS = ['#ff6b8a', '#ffb84a', '#ffe27a', '#a58fe0', '#5fd0d0'];

interface Built {
  water: HTMLCanvasElement[]; // uma folha (5 quadros) por faixa, já com a tinta da faixa
  deep: string[]; // cor da água funda de cada faixa
  near: HTMLCanvasElement;
  nearDeep: string;
  mid: HTMLCanvasElement[];
  big: HTMLCanvasElement[];
  clouds: HTMLCanvasElement[];
  isles: HTMLCanvasElement[];
  skyIsle: HTMLCanvasElement;
  rainbow: HTMLCanvasElement;
  fall: HTMLCanvasElement; // rascunho da cachoeira (refeito a cada quadro)
  fallFade: CanvasGradient;
  sun: HTMLCanvasElement;
  glow: HTMLCanvasElement; // brilho quente do horizonte
  haze: HTMLCanvasElement; // névoa no pé das montanhas
}
let built: Built | null = null;

/** arco-íris em faixas de 3 px, na resolução do sprite */
function buildRainbow(): HTMLCanvasElement {
  const R = RAINBOW_R, RH = RAINBOW_H;
  const c = document.createElement('canvas');
  c.width = R * 2;
  c.height = RH;
  const g = c.getContext('2d')!;
  const bands = ['#ff6b8a', '#ff8a3a', '#ffe27a', '#9be06a', '#5fd0d0', '#a58fe0'];
  for (let y = 0; y < RH; y++) for (let x = 0; x < R * 2; x++) {
    const d = Math.hypot((x + 0.5 - R) / R, (y + 0.5 - RH) / RH); // elipse: 1 = borda de fora
    const band = Math.floor(((1 - d) * R) / 3);
    if (d > 1 || band >= bands.length) continue;
    g.fillStyle = bands[band];
    g.fillRect(x, y, 1, 1);
  }
  return c;
}

/** sol: halo suave + disco em pixel (192 px do sprite de lado) */
function buildSun(): HTMLCanvasElement {
  const S = 192, R = 13;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d')!;
  const halo = g.createRadialGradient(S / 2, S / 2, R, S / 2, S / 2, S / 2);
  halo.addColorStop(0, 'rgba(255,244,200,0.55)');
  halo.addColorStop(0.35, 'rgba(255,236,190,0.18)');
  halo.addColorStop(1, 'rgba(255,236,190,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, S, S);
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const d = Math.hypot(x + 0.5, y + 0.5);
    if (d > R) continue;
    g.fillStyle = d > R - 2 ? '#ffe9a8' : '#fffbe6';
    g.fillRect(S / 2 + x, S / 2 + y, 1, 1);
  }
  return c;
}

function build(): Built {
  const water: HTMLCanvasElement[] = [];
  const deep: string[] = [];
  const sheet = img.get('agua')!;
  for (let i = 0; i < STRIPS; i++) {
    const k = 0.6 * Math.pow(1 - i / (STRIPS - 1), 1.3);
    water.push(tinted(sheet, k));
    deep.push(deepColor(k, FOG));
  }
  for (let j = 0; j < DEEP_STRIPS; j++) {
    const k = 0.22 + 0.16 * j;
    water.push(tinted(sheet, k, DARK));
    deep.push(deepColor(k, DARK));
  }
  // cachoeira: rascunho e degradê em degraus (some aos poucos, virando névoa)
  const fall = document.createElement('canvas');
  fall.width = FALL_W;
  fall.height = FALL_LEN;
  const fallFade = fall.getContext('2d')!.createLinearGradient(0, 0, 0, FALL_LEN);
  const steps = [1, 1, 1, 0.85, 0.7, 0.5, 0.3, 0.12];
  steps.forEach((a, i) => {
    fallFade.addColorStop(i / steps.length, `rgba(0,0,0,${a})`);
    fallFade.addColorStop((i + 1) / steps.length - 0.001, `rgba(0,0,0,${a})`);
  });
  return {
    water,
    deep,
    near: tinted(img.get('agua-frente')!, 0.5, DARK),
    nearDeep: deepColor(0.5, DARK),
    mid: [tinted(img.get('montanha-meio-a')!, 0.12), tinted(img.get('montanha-meio-b')!, 0.12)],
    big: [tinted(img.get('montanha-grande-a')!, 0.28), tinted(img.get('montanha-grande-b')!, 0.28)],
    clouds: CLOUDS.map(([n, , , , , fog]) => tinted(img.get(n)!, fog)),
    isles: ISLES.map(([n, , , , fog]) => tinted(img.get(n)!, fog)),
    skyIsle: tinted(img.get('ilha-arvores')!, 0.05),
    rainbow: buildRainbow(),
    fall,
    fallFade,
    sun: buildSun(),
    glow: gradStrip(128, [[0, 'rgba(255,214,196,0)'], [0.7, 'rgba(255,214,196,0.4)'], [1, 'rgba(255,226,206,0.6)']]),
    haze: gradStrip(64, [[0, `rgba(${FOG[0]},${FOG[1]},${FOG[2]},0)`], [1, `rgba(${FOG[0]},${FOG[1]},${FOG[2]},0.6)`]]),
  };
}

// ---------- céu ----------
const skyCache = new Map<number, HTMLCanvasElement>();
function skyStrip(h: number) {
  let c = skyCache.get(h);
  if (!c) {
    if (skyCache.size > 4) skyCache.clear();
    c = gradStrip(Math.max(1, Math.round(h)), [[0, '#8fa6e8'], [0.6, '#b9cbf4'], [1, '#d6ecff']]);
    skyCache.set(h, c);
  }
  return c;
}

export interface SceneView {
  w: number;
  h: number;
  cam: Cam;
  ppu: number;
  toY: (y: number) => number;
  time: number;
  /** cam.y em repouso (início da partida): é onde as camadas ficam como na prévia */
  refY: number;
  /** x (blocos) do centro do palco: o meio entre a primeira e a última ilha */
  centerX?: number;
}

/** y de tela de um ponto Y (blocos) numa camada com parallax f (céu: nuvens, ilhas flutuantes, sol) */
function py(v: SceneView, Y: number, f: number) {
  return v.toY(Y + (v.cam.y - v.refY) * (1 - f));
}

/**
 * Igual a py, para o que fica apoiado no mar (faixas, montanhas, morros): o parallax só vale nos
 * primeiros GROUND_RISE blocos de subida da câmera. Depois disso a camada anda junto com o mundo,
 * então o horizonte nunca sobe mais que GROUND_RISE * (1 - f) e o mar não cobre as ilhas.
 */
function pyGround(v: SceneView, Y: number, f: number) {
  return v.toY(Y + Math.min(v.cam.y - v.refY, GROUND_RISE) * (1 - f));
}

/** repete uma imagem na horizontal pela tela toda; base = y de tela da borda de baixo */
function tileRow(ctx: CanvasRenderingContext2D, v: SceneView, src: CanvasImageSource, sx: number, sw: number, sh: number, base: number, f: number, extra = 0, scale = 1) {
  const k = (v.ppu / PX) * scale;
  const tw = sw * k;
  const off = -(((v.cam.x * f * v.ppu + extra * k) % tw) + tw) % tw;
  for (let x = off - tw; x < v.w; x += tw) ctx.drawImage(src, sx, 0, sw, sh, Math.floor(x), base - sh * k, Math.ceil(tw) + 1, sh * k);
}

/** objetos soltos repetidos a cada `period` blocos (montanhas, morros) */
function scatter(ctx: CanvasRenderingContext2D, v: SceneView, src: HTMLCanvasElement | HTMLImageElement, period: number, phase: number, base: number, f: number) {
  const k = v.ppu / PX;
  const pw = period * v.ppu;
  const shift = v.cam.x * f * v.ppu;
  // primeiro n cuja cópia ainda toca a borda esquerda da tela (x + largura > 0)
  const start = Math.floor((shift - phase * v.ppu - v.w / 2 - (src.width * k) / 2) / pw);
  for (let n = start; ; n++) {
    const x = v.w / 2 + n * pw + phase * v.ppu - shift - (src.width * k) / 2;
    if (x > v.w) break;
    ctx.drawImage(src, Math.floor(x), Math.floor(base - src.height * k), Math.ceil(src.width * k) + 1, src.height * k);
  }
}

// ---------- mar ----------
/** topo (blocos) e parallax da faixa i; i >= STRIPS são as faixas fundas */
function stripGeom(v: SceneView, i: number): [number, number] {
  const wob = (Math.sin(v.time * Math.PI + i * 0.8) * 1.2) / PX;
  if (i < STRIPS) return [HORIZON_Y - i * STRIP_STEP + wob, Math.min(1, SEA_BACK_F + ((1 - SEA_BACK_F) * i) / (STRIPS - FRONT))];
  const j = i - STRIPS + 1;
  return [HORIZON_Y - (STRIPS - 1) * STRIP_STEP - j * 0.6 + wob, 1];
}

function strip(ctx: CanvasRenderingContext2D, v: SceneView, i: number) {
  const b = built!;
  const k = v.ppu / PX;
  const [top, f] = stripGeom(v, i);
  const y = pyGround(v, top, f);
  const frame = (Math.floor(v.time / 0.2) + i * 2) % WATER_FRAMES;
  const dx = Math.sin(v.time * Math.PI + i * 1.3) * 3 + i * 17;
  tileRow(ctx, v, b.water[i], frame * WATER_W, WATER_W, WATER_H, y + WATER_H * k, f, dx);
  // água funda embaixo da faixa até o fim da tela: com a câmera alta as faixas se afastam e isto
  // fecha o vão (a faixa seguinte, mais à frente, cobre o resto)
  const bottom = y + WATER_H * k;
  if (bottom < v.h) {
    ctx.fillStyle = b.deep[i];
    ctx.fillRect(0, Math.floor(bottom) - 1, v.w, v.h - bottom + 2);
  }
}

function sunX(v: SceneView) {
  return v.w * 0.74 - v.cam.x * 0.03 * v.ppu;
}

/** reflexos do sol: tracinhos brancos piscando nas faixas de trás, embaixo do sol */
function drawGlints(ctx: CanvasRenderingContext2D, v: SceneView) {
  const k = v.ppu / PX;
  const sx = sunX(v);
  const u = Math.max(1, Math.round(k));
  ctx.fillStyle = '#ffffff';
  for (let g = 0; g < 18; g++) {
    const a = Math.sin(v.time * 2.6 + g * 1.7);
    if (a <= 0) continue;
    const i = g % (STRIPS - FRONT);
    const [top, f] = stripGeom(v, i);
    const spread = (1.5 + i * 0.9) * v.ppu; // o reflexo abre em leque na direção da câmera
    ctx.globalAlpha = a * 0.85;
    ctx.fillRect(Math.round(sx + (hash(g) - 0.5) * 2 * spread), Math.round(pyGround(v, top, f) + (10 + hash(g + 9) * 6) * k), 3 * u, u);
  }
  ctx.globalAlpha = 1;
}

// ---------- ilhas flutuantes ----------
function isleX(v: SceneView, X: number, widthPx: number) {
  return Math.floor(v.w / 2 + (X - v.cam.x * ISLE_FX) * v.ppu - (widthPx / 2) * (v.ppu / PX));
}

function drawIsles(ctx: CanvasRenderingContext2D, v: SceneView) {
  const b = built!;
  const k = v.ppu / PX;
  for (let i = 0; i < ISLES.length; i++) {
    const [, X, Y, f] = ISLES[i];
    const im = b.isles[i];
    const x = isleX(v, X, im.width);
    if (x > v.w || x + im.width * k < 0) continue;
    const y = Math.floor(py(v, HORIZON_Y + Y, f) + Math.round(Math.sin(v.time * 0.8 + i * 2.1) * 2) * k);
    if (y > v.h || y + im.height * k < 0) continue;
    ctx.drawImage(im, x, y, im.width * k, im.height * k);
  }
}

/** ilha das árvores coloridas: flutua devagar; um arco-íris nasce da grama e passa por trás das árvores; da borda cai a cachoeira, que some em névoa */
function drawSkyIsland(ctx: CanvasRenderingContext2D, v: SceneView) {
  const b = built!;
  const k = v.ppu / PX;
  const im = b.skyIsle;
  const x = isleX(v, SKY_ISLE_X, im.width);
  if (x > v.w + 400 * k || x + im.width * k < 0) return;
  const y = Math.floor(py(v, HORIZON_Y + SKY_ISLE_Y, SKY_ISLE_F) + Math.round(Math.sin(v.time * 0.9) * 2) * k);
  if (y > v.h + RAINBOW_H * k || y + (FALL_Y + FALL_LEN) * k < 0) return;
  // cachoeira: textura descendo em loop, apagada em degraus
  const fg = b.fall.getContext('2d')!;
  fg.globalCompositeOperation = 'source-over';
  fg.clearRect(0, 0, FALL_W, FALL_LEN);
  const tile = img.get('cachoeira')!;
  const off = Math.floor((v.time * 70) % FALL_TILE);
  for (let ty = off - FALL_TILE; ty < FALL_LEN; ty += FALL_TILE) fg.drawImage(tile, 0, ty);
  fg.globalCompositeOperation = 'destination-in';
  fg.fillStyle = b.fallFade;
  fg.fillRect(0, 0, FALL_W, FALL_LEN);
  const fx = x + FALL_X * k, fy = y + FALL_Y * k;
  const fbot = fy + FALL_LEN * k;
  // arco-íris da própria ilha, atrás das árvores: os dois pés na grama
  ctx.globalAlpha = 0.72 + 0.08 * Math.sin(v.time * 1.7);
  ctx.drawImage(b.rainbow, x + (RAINBOW_CX - RAINBOW_R) * k, y + (RAINBOW_BASE - RAINBOW_H) * k, RAINBOW_R * 2 * k, RAINBOW_H * k);
  ctx.globalAlpha = 1;
  ctx.drawImage(im, x, y, im.width * k, im.height * k);
  // a água passa por cima da borda da ilha
  ctx.drawImage(b.fall, fx, fy, FALL_W * k, FALL_LEN * k);
  // espuma onde a água vira na borda e névoa (quadradinhos) onde ela some
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 5; i++) {
    const p = (v.time * 2 + hash(i)) % 1;
    ctx.globalAlpha = 0.9 * (1 - p);
    ctx.fillRect(Math.round(fx + (1 + hash(i + 5) * (FALL_W - 4)) * k), Math.round(fy + (p * 7 - 1) * k), 2 * k, 2 * k);
  }
  for (let i = 0; i < 9; i++) {
    const p = (v.time * 0.5 + hash(i + 20)) % 1;
    const sz = (3 + Math.floor(hash(i + 30) * 4)) * k;
    ctx.globalAlpha = 0.55 * Math.sin(p * Math.PI);
    ctx.fillRect(Math.round(fx + ((hash(i + 40) - 0.5) * 46 + FALL_W / 2) * k), Math.round(fbot - (hash(i + 50) * 30 + p * 26) * k), sz, sz);
  }
  // pétalas coloridas saindo das árvores e descendo com o vento
  for (let i = 0; i < 12; i++) {
    const p = (v.time * 0.07 + hash(i + 60)) % 1;
    ctx.globalAlpha = 0.9 * Math.sin(p * Math.PI);
    ctx.fillStyle = PETALS[i % PETALS.length];
    const px = x + (40 + hash(i + 70) * 90 - p * 420 + Math.sin(v.time * 1.3 + i) * 10) * k;
    const pyy = y + (40 + p * (140 + hash(i + 80) * 120) + Math.sin(v.time * 2.1 + i * 2) * 6) * k;
    ctx.fillRect(Math.round(px), Math.round(pyy), 2 * k, 2 * k);
  }
  ctx.globalAlpha = 1;
}

// ---------- bichos ----------
function drawSprite(ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, frame: number, x: number, y: number, size: number, flip: boolean) {
  if (flip) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(-1, 1);
    ctx.drawImage(sheet, frame * 32, 0, 32, 32, -size / 2, -size / 2, size, size);
    ctx.restore();
  } else ctx.drawImage(sheet, frame * 32, 0, 32, 32, Math.round(x - size / 2), Math.round(y - size / 2), size, size);
}

/** pássaros: cada um cruza a tela de tempos em tempos, em altura e sentido sorteados a cada passagem */
function drawBirds(ctx: CanvasRenderingContext2D, v: SceneView) {
  const sheet = img.get('passaro')!;
  const size = v.ppu;
  const periods = [17, 26, 37];
  const cross = 11; // segundos para atravessar
  for (let i = 0; i < periods.length; i++) {
    const t = v.time + i * 7.3;
    const cycle = Math.floor(t / periods[i]);
    const u = (t - cycle * periods[i]) / cross;
    if (u > 1) continue;
    const right = hash(cycle * 3 + i) > 0.5;
    const x = right ? -size + u * (v.w + 2 * size) : v.w + size - u * (v.w + 2 * size);
    const Y = HORIZON_Y + 6 + hash(cycle + i * 11) * 16;
    const y = py(v, Y, 0.3) + Math.sin(u * 12 + i) * 0.5 * v.ppu;
    drawSprite(ctx, sheet, Math.floor(v.time * 12 + i * 3) % SPRITE_FRAMES, x, y, size, !right);
  }
}

/** borboletas: zanzam em volta de um ponto (dois morros e a ilha das árvores) */
function drawButterflies(ctx: CanvasRenderingContext2D, v: SceneView) {
  const sheet = img.get('borboleta')!;
  const size = v.ppu * 0.5;
  const t = v.time;
  const base = pyGround(v, HORIZON_Y - SINK + 1.6, SEA_BACK_F);
  const isleCx = v.w / 2 + (SKY_ISLE_X - v.cam.x * ISLE_FX) * v.ppu;
  const isleY = py(v, HORIZON_Y + SKY_ISLE_Y, SKY_ISLE_F) + 2.2 * v.ppu;
  const anchors: [number, number][] = [
    [v.w / 2 + (-7 - v.cam.x * 0.6) * v.ppu, base], [v.w / 2 + (6 - v.cam.x * 0.6) * v.ppu, base],
    [isleCx - 1.2 * v.ppu, isleY], [isleCx + 0.8 * v.ppu, isleY - 0.6 * v.ppu],
  ];
  for (let i = 0; i < anchors.length; i++) {
    const a = i * 2.4;
    const dx = Math.sin(t * 0.7 + a) * 1.5 + Math.sin(t * 1.9 + a * 2) * 0.45;
    const dy = Math.sin(t * 1.1 + a * 3) * 0.55 + Math.sin(t * 2.3 + a) * 0.22;
    const vx = Math.cos(t * 0.7 + a) * 1.05 + Math.cos(t * 1.9 + a * 2) * 0.86;
    drawSprite(ctx, sheet, Math.floor(t * 14 + i * 2) % SPRITE_FRAMES, anchors[i][0] + dx * v.ppu, anchors[i][1] + dy * v.ppu, size, vx < 0);
  }
}

// ---------- desenho ----------
/** tudo que fica atrás das ilhas. Retorna false se os sprites ainda não carregaram. */
export function drawSceneryBack(ctx: CanvasRenderingContext2D, v: SceneView): boolean {
  if (!sceneryReady()) return false;
  built ??= build();
  const prev = ctx.imageSmoothingEnabled;
  const b = built;
  const k = v.ppu / PX;
  ctx.drawImage(skyStrip(v.h), 0, 0, v.w, v.h);
  // quanto mais alto, mais fundo o azul; perto do topo aparecem estrelas
  const alt = Math.min(1, Math.max(0, (v.cam.y - v.refY) / SKY_DARK_AT));
  if (alt > 0.01) {
    ctx.fillStyle = `rgba(38,40,120,${(0.55 * alt).toFixed(3)})`;
    ctx.fillRect(0, 0, v.w, v.h);
    const sa = Math.min(1, Math.max(0, (alt - 0.3) / 0.5));
    if (sa > 0) {
      const u = Math.max(1, Math.round(k));
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 60; i++) {
        ctx.globalAlpha = sa * (0.45 + 0.55 * Math.abs(Math.sin(v.time * (0.6 + hash(i) * 1.4) + i)));
        const s = hash(i + 200) > 0.8 ? 2 * u : u;
        ctx.fillRect(Math.round(hash(i + 100) * v.w), Math.round(hash(i + 300) * v.h * 0.8), s, s);
      }
      ctx.globalAlpha = 1;
    }
  }
  // brilho quente logo acima do horizonte e sol
  const hy = pyGround(v, HORIZON_Y - SINK, SEA_BACK_F);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(b.glow, 0, hy - 9 * v.ppu, v.w, 9 * v.ppu);
  ctx.imageSmoothingEnabled = k < 1;
  ctx.imageSmoothingQuality = 'high';
  const sunS = b.sun.width * k;
  ctx.drawImage(b.sun, Math.round(sunX(v) - sunS / 2), Math.round(py(v, HORIZON_Y + 11, 0.2) - sunS / 2), sunS, sunS);
  // nuvens: andam sozinhas; as pequenas ficam longe, as grandes mais perto
  for (let i = 0; i < CLOUDS.length; i++) {
    const [, x0, hyc, sp, f] = CLOUDS[i];
    const im = b.clouds[i];
    const iw = im.width * k;
    const y = Math.floor(py(v, HORIZON_Y + hyc, f));
    if (y > v.h || y + im.height * k < 0) continue;
    const span = v.w + iw + 300 * k;
    const x = ((((x0 + v.time * sp) * k - v.cam.x * f * 0.5 * v.ppu) % span) + span) % span - iw;
    ctx.drawImage(im, Math.floor(x), y, iw, im.height * k);
  }
  // cordilheira de fundo (desfocada: sempre suavizada)
  const range = img.get('cordilheira')!;
  ctx.imageSmoothingEnabled = true;
  tileRow(ctx, v, range, 0, range.width, range.height, hy, 0.3, 0, 2.5);
  ctx.imageSmoothingEnabled = k < 1;
  // maciço de montanhas grandes de ponta a ponta (A e B alternadas, lado a lado), com as menores
  // na frente de cada emenda; todas com a base afundada atrás da primeira faixa do mar
  scatter(ctx, v, b.big[0], 15.5, 0, hy, 0.45);
  scatter(ctx, v, b.big[1], 15.5, 7.75, hy, 0.45);
  scatter(ctx, v, b.mid[0], 15.5, 3.875, hy, 0.45);
  scatter(ctx, v, b.mid[1], 15.5, -3.875, hy, 0.45);
  // névoa no pé das montanhas (separa o maciço dos morros e do mar)
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(b.haze, 0, hy - 2.6 * v.ppu, v.w, 2.6 * v.ppu);
  ctx.imageSmoothingEnabled = k < 1;
  scatter(ctx, v, img.get('morro')!, 13, -7, hy, 0.6);
  drawIsles(ctx, v);
  drawSkyIsland(ctx, v);
  drawBirds(ctx, v);
  drawButterflies(ctx, v);
  // faixas do mar de trás, com os reflexos do sol
  for (let i = 0; i < STRIPS - FRONT; i++) strip(ctx, v, i);
  drawGlints(ctx, v);
  ctx.imageSmoothingEnabled = prev;
  return true;
}

/** faixas da frente do mar, por cima do pé das ilhas (e das peças que caem na água) */
export function drawSceneryFront(ctx: CanvasRenderingContext2D, v: SceneView) {
  if (!built) return;
  const b = built;
  const k = v.ppu / PX;
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = k < 1;
  ctx.imageSmoothingQuality = 'high';
  for (let i = STRIPS - FRONT; i < STRIPS + DEEP_STRIPS; i++) strip(ctx, v, i);
  // ondas grandes e desfocadas em primeiro plano (fora de foco, como algo perto da lente)
  const top = pyGround(v, NEAR_Y + Math.sin(v.time * 1.3) * 0.08, NEAR_F);
  if (top < v.h) {
    ctx.imageSmoothingEnabled = true;
    const frame = Math.floor(v.time / 0.25) % WATER_FRAMES;
    tileRow(ctx, v, b.near, frame * NEAR_W, NEAR_W, NEAR_H, top + NEAR_H * k, NEAR_F, v.time * 14);
    const bottom = top + NEAR_H * k;
    if (bottom < v.h) {
      ctx.fillStyle = b.nearDeep;
      ctx.fillRect(0, Math.floor(bottom) - 1, v.w, v.h - bottom + 2);
    }
  }
  ctx.imageSmoothingEnabled = prev;
}

/** ilha em sprite: o topo da grama (linha 8 do sprite) fica no chão das peças (y = 0) */
export function drawIslandSprite(
  ctx: CanvasRenderingContext2D,
  x0: number, // tela: borda esquerda da ilha (y = 0)
  y0: number, // tela: chão da ilha
  islandWidth: number,
  ppu: number,
): boolean {
  if (!sceneryReady()) return false;
  const im = img.get('ilha')!;
  const k = ppu / PX;
  const sx = (islandWidth * ppu) / (192 * k); // o sprite foi feito para 6 blocos (192 px)
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = k * sx < 1;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(im, x0 - 4 * k * sx, y0 - 8 * k, im.width * k * sx, im.height * k);
  ctx.imageSmoothingEnabled = prev;
  return true;
}
