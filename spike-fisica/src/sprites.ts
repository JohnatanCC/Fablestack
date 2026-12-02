// Sprites de personagem em pixel art (PixelLab): cavaleiros montados (Pirulito e Fátuo).
// Cavaleiro e montaria são folhas separadas; o cavaleiro se prende à sela, que muda de lugar a cada quadro,
// então qualquer cavaleiro com o ponto da sela marcado monta qualquer montaria com a sela marcada.
// O contorno branco é feito em volta do CONJUNTO (não de cada camada) e guardado por quadro.

import type { Animal } from './match';

const FRAMES = 12;
const FRAME_S = 1 / 9; // 9 quadros por segundo

export type RiderId = 'bento' | 'bordo';

interface RiderDef {
  file: string;
  /** quadro (sem contorno, com a margem da animação) */
  w: number;
  h: number;
  /** ponto da sela no quadro */
  seatX: number;
  seatY: number;
  /** de onde saem as magias (ponta da espada ou da flecha) */
  tipX: number;
  tipY: number;
  /** recorte da cabeça no quadro 0, para os cartões e a barra da corrida */
  head: [number, number, number, number];
  /** animação de lançar (12 quadros do mesmo tamanho e com a mesma sela do Idle) */
  castFile: string;
  /** ponta da arma em cada quadro do lançar */
  castTips: [number, number][];
}

const RIDERS: Record<RiderId, RiderDef> = {
  // Dom Bento, a capivara cavaleira (espada horizontal)
  bento: {
    file: 'dom-bento-montado-idle.png', w: 86, h: 98, seatX: 46, seatY: 74, tipX: 78, tipY: 66, head: [20, 3, 58, 56],
    // ergue a espada e grita; o feixe sai da ponta erguida (quadro 5)
    castFile: 'dom-bento-lancar.png',
    castTips: [[81, 64], [27, 13], [13, 13], [9, 15], [9, 15], [9, 15], [12, 18], [21, 29], [78, 71], [79, 64], [78, 66], [78, 66]],
  },
  // Bordô, a raposa arqueira (arco erguido, flecha encaixada)
  bordo: {
    file: 'bordo-montada-idle.png', w: 98, h: 102, seatX: 56, seatY: 78, tipX: 91, tipY: 58, head: [15, 3, 74, 58],
    // estica a corda, solta a flecha mágica e abre um sorriso triunfante
    castFile: 'bordo-lancar.png',
    castTips: [[88, 60], [88, 59], [88, 59], [88, 59], [88, 59], [88, 60], [87, 61], [85, 61], [83, 61], [89, 59], [87, 59], [91, 59]],
  },
};

/** quem monta no lugar de cada bicho antigo (sem entrada aqui, o bicho usaria a arte em código) */
// coelho e urso ainda não têm personagem próprio: repetem os que existem (alternados, para vizinhos não ficarem iguais)
const RIDER_OF: Partial<Record<Animal, RiderId>> = { cat: 'bento', fox: 'bordo', rabbit: 'bento', bear: 'bordo' };

export type MountId = 'pirulito' | 'fatuo';

interface MountDef {
  file: string;
  /** quadro (sem contorno) */
  w: number;
  h: number;
  /** posição da sela em cada quadro */
  seat: [number, number][];
  /** impulso do corpo inteiro (montaria + cavaleiro) em px do sprite por quadro; + = para baixo */
  bob: number[];
  /** quadro do conjunto: tamanho, onde a montaria fica e qual pixel é o centro (k.x, k.y) */
  group: { w: number; h: number; mountX: number; mountY: number; anchorX: number; anchorY: number };
  /** cores do brilho de flutuação: halo atrás e luz embaixo da barriga (r, g, b) */
  halo: [number, number, number];
  pad: [number, number, number];
  /** halo extra no disparo da magia (centro e raio em px do sprite no quadro 0 da montaria, cor) */
  castHalo?: { x: number; y: number; r: number; color: [number, number, number] };
}

const MOUNTS: Record<MountId, MountDef> = {
  // Pirulito, o pônei-dragão: flutua de leve (a própria animação sobe e desce)
  pirulito: {
    file: 'pirulito-idle.png', w: 134, h: 102,
    seat: [[64, 48], [64, 48], [64, 47], [64, 46], [64, 46], [64, 46], [64, 46], [64, 46], [64, 46], [64, 46], [64, 47], [64, 48]],
    bob: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    group: { w: 148, h: 140, mountX: 2, mountY: 38, anchorX: 69, anchorY: 92 },
    halo: [170, 140, 255], pad: [150, 255, 215],
  },
  // Fátuo, o pterossauro de ossos: as asas descem rápido nos quadros 4-5 e o corpo dá um impulso
  // para cima logo depois, afundando devagar enquanto as asas sobem
  fatuo: {
    file: 'fatuo-idle.png', w: 176, h: 124,
    seat: [[86, 64], [87, 66], [88, 67], [88, 67], [87, 66], [86, 64], [86, 64], [86, 64], [86, 64], [86, 64], [86, 64], [86, 64]],
    bob: [0, 0, 1, 1, 0, -2, -4, -4, -3, -2, -1, 0],
    group: { w: 190, h: 156, mountX: 6, mountY: 30, anchorX: 95, anchorY: 100 },
    halo: [110, 210, 255], pad: [90, 230, 255],
    // o fogo-fátuo do crânio se acende quando a magia dispara
    castHalo: { x: 123, y: 53, r: 24, color: [90, 230, 255] },
  },
};

/** montaria de cada cavaleiro */
const MOUNT_OF: Record<RiderId, MountId> = { bento: 'pirulito', bordo: 'fatuo' };
/** tamanho de 1 px do sprite em blocos do mundo: 32 px por bloco, a mesma escala das peças e do cenário */
export const SPRITE_PX = 1 / 32;

const images = new Map<string, HTMLImageElement>();
const ready = new Set<string>();
function load(file: string) {
  if (typeof Image === 'undefined' || images.has(file)) return;
  const im = new Image();
  im.onload = () => ready.add(file);
  im.src = `${import.meta.env.BASE_URL}sprites/${file}`;
  images.set(file, im);
}
for (const m of Object.values(MOUNTS)) load(m.file);
for (const r of Object.values(RIDERS)) {
  load(r.file);
  load(r.castFile);
}

/** cavaleiro em sprite deste bicho, se ele e a montaria já carregaram */
export function riderFor(animal: Animal): RiderId | null {
  const id = RIDER_OF[animal];
  if (!id || !ready.has(RIDERS[id].file) || !ready.has(MOUNTS[MOUNT_OF[id]].file)) return null;
  return id;
}

/** quadro da animação para o relógio t (s) */
export function mountedFrame(t: number): number {
  const f = Math.floor(t / FRAME_S) % FRAMES;
  return f < 0 ? f + FRAMES : f;
}

/** canto do quadro do cavaleiro dentro do quadro do conjunto */
function riderOffset(r: RiderDef, m: MountDef, f: number) {
  const [sx, sy] = m.seat[f];
  return { x: m.group.mountX + sx - r.seatX, y: m.group.mountY + sy - r.seatY };
}

/** um quadro do conjunto (montaria no quadro f + cavaleiro no quadro rf da folha dada), com o contorno branco em volta da união */
function buildFrame(id: RiderId, f: number, riderFile: string, rf: number): HTMLCanvasElement {
  const r = RIDERS[id];
  const m = MOUNTS[MOUNT_OF[id]];
  const body = document.createElement('canvas');
  body.width = m.group.w;
  body.height = m.group.h;
  const b = body.getContext('2d')!;
  b.imageSmoothingEnabled = false;
  b.drawImage(images.get(m.file)!, f * m.w, 0, m.w, m.h, m.group.mountX, m.group.mountY, m.w, m.h);
  const o = riderOffset(r, m, f);
  b.drawImage(images.get(riderFile)!, rf * r.w, 0, r.w, r.h, o.x, o.y, r.w, r.h);
  return withOutline(body);
}

/** os 12 quadros do Idle do conjunto */
const caches = new Map<RiderId, HTMLCanvasElement[]>();
function buildCache(id: RiderId): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [];
  for (let f = 0; f < FRAMES; f++) out.push(buildFrame(id, f, RIDERS[id].file, f));
  return out;
}

/**
 * Quadros do lançar: o cavaleiro anda no próprio quadro e a montaria segue o relógio dela, então a combinação
 * (quadro do lançar, quadro da montaria) varia; monta sob demanda e guarda os mais recentes.
 */
const castCache = new Map<string, HTMLCanvasElement>();
const CAST_CACHE_MAX = 64;
function castFrameCanvas(id: RiderId, f: number, cf: number): HTMLCanvasElement {
  const key = id + ':' + cf + ':' + f;
  let c = castCache.get(key);
  if (c) {
    castCache.delete(key);
  } else {
    c = buildFrame(id, f, RIDERS[id].castFile, cf);
    if (castCache.size >= CAST_CACHE_MAX) castCache.delete(castCache.keys().next().value!);
  }
  castCache.set(key, c);
  return c;
}

/** quadro do lançar em que a magia dispara e a montaria recua */
const RECOIL_FROM = 5;
/** quadro em que o recuo e o brilho já voltaram a zero */
const RECOIL_TO = 8;
/** recuo no disparo, em px do sprite: para trás e para cima */
const RECOIL_X = 3;
const RECOIL_Y = 2;
/** força da reação ao disparo no quadro cf do lançar: 1 no disparo, caindo a 0 */
export function castRecoil(cf: number): number {
  if (cf < RECOIL_FROM || cf >= RECOIL_TO) return 0;
  return (RECOIL_TO - cf) / (RECOIL_TO - RECOIL_FROM);
}

/** cópia com contorno branco de 1 px por fora da silhueta */
function withOutline(src: HTMLCanvasElement): HTMLCanvasElement {
  const white = document.createElement('canvas');
  white.width = src.width;
  white.height = src.height;
  const w = white.getContext('2d')!;
  w.drawImage(src, 0, 0);
  w.globalCompositeOperation = 'source-in';
  w.fillStyle = '#fff';
  w.fillRect(0, 0, src.width, src.height);
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext('2d')!;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) g.drawImage(white, dx, dy);
  g.drawImage(src, 0, 0);
  return c;
}

/** ponta da arma no espaço local do cavaleiro (blocos, y para cima, olhando para a direita) */
export function riderTipLocal(id: RiderId, t = 0, castFrame?: number) {
  const r = RIDERS[id];
  const m = MOUNTS[MOUNT_OF[id]];
  const f = mountedFrame(t);
  const o = riderOffset(r, m, f);
  const casting = castFrame !== undefined && ready.has(r.castFile);
  const cf = casting ? Math.max(0, Math.min(FRAMES - 1, castFrame)) : 0;
  const [tx, ty] = casting ? r.castTips[cf] : [r.tipX, r.tipY];
  const k = casting ? castRecoil(cf) : 0;
  return {
    x: (o.x + tx - Math.round(RECOIL_X * k) - m.group.anchorX) * SPRITE_PX,
    y: (m.group.anchorY - (o.y + ty + m.bob[f] - Math.round(RECOIL_Y * k))) * SPRITE_PX,
  };
}

/** pseudo-aleatório estável por índice */
function hash(i: number) {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Brilho mágico que faz o conjunto flutuar: halo suave pulsando atrás, brilho embaixo da montaria
 * e faíscas em pixel caindo. Espaço local já transladado/espelhado (1 bloco = u px, y para baixo).
 */
function drawMagicGlow(ctx: CanvasRenderingContext2D, m: MountDef, t: number, u: number, front: boolean) {
  const [hr, hg, hb] = m.halo;
  const [pr, pg, pb] = m.pad;
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
  if (!front) {
    // halo atrás do conjunto
    const cx = 0, cy = -0.35 * u, r = (2.1 + pulse * 0.15) * u;
    const halo = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
    halo.addColorStop(0, `rgba(${hr},${hg},${hb},${0.32 + 0.1 * pulse})`);
    halo.addColorStop(0.55, `rgba(${hr},${hg},${hb},${0.12 + 0.05 * pulse})`);
    halo.addColorStop(1, `rgba(${hr},${hg},${hb},0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    // "almofada" de luz menta embaixo da barriga
    ctx.save();
    ctx.translate(0, 1.05 * u);
    ctx.scale(1, 0.32);
    const pad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.3 * u);
    pad.addColorStop(0, `rgba(${pr},${pg},${pb},${0.45 + 0.15 * pulse})`);
    pad.addColorStop(1, `rgba(${pr},${pg},${pb},0)`);
    ctx.fillStyle = pad;
    ctx.beginPath();
    ctx.arc(0, 0, 1.3 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  // faíscas quadradas (pixel) caindo de baixo da montaria
  const px = Math.max(1, SPRITE_PX * u * 2);
  for (let i = 0; i < 8; i++) {
    const p = (t * 0.7 + hash(i)) % 1; // 0 -> 1 ao longo da queda
    const x = (hash(i + 10) - 0.5) * 2.2 * u + Math.sin(t * 3 + i) * 0.08 * u;
    const y = (0.75 + p * 1.1) * u;
    const a = Math.sin(p * Math.PI) * 0.9;
    ctx.fillStyle = i % 3 === 0 ? `rgba(255,255,255,${a})` : i % 3 === 1 ? `rgba(${pr},${pg},${pb},${a})` : `rgba(${hr},${hg},${hb},${a})`;
    ctx.fillRect(Math.round(x - px / 2), Math.round(y - px / 2), px, px);
  }
}

/**
 * Desenha o cavaleiro montado na sua montaria, com o brilho mágico, no espaço local já
 * transladado/espelhado do cavaleiro (1 bloco = u px, y para baixo). A origem é (k.x, k.y).
 */
export function drawMounted(
  ctx: CanvasRenderingContext2D,
  id: RiderId,
  t: number,
  u: number,
  grey: boolean,
  cast?: { frame: number; color: string },
) {
  let cache = caches.get(id);
  if (!cache) caches.set(id, (cache = buildCache(id)));
  const m = MOUNTS[MOUNT_OF[id]];
  const g = m.group;
  const s = SPRITE_PX * u; // px de tela por px do sprite
  const f = mountedFrame(t);
  const casting = !!cast && ready.has(RIDERS[id].castFile);
  const cf = casting ? Math.max(0, Math.min(FRAMES - 1, cast!.frame)) : 0;
  const k = casting ? castRecoil(cf) : 0;
  ctx.save();
  if (grey) ctx.filter = 'grayscale(1) brightness(0.85)';
  drawMagicGlow(ctx, m, t, u, false);
  // recuo do disparo (px inteiros do sprite, para não tremer)
  const rx = -Math.round(RECOIL_X * k), ry = -Math.round(RECOIL_Y * k);
  if (k > 0) drawCastGlow(ctx, m, f, s, k, cast!.color, rx, ry);
  // ampliando: pixels nítidos; reduzindo (câmera afastada): suaviza para não "comer" o contorno
  ctx.imageSmoothingEnabled = s < 1;
  ctx.imageSmoothingQuality = 'high';
  // impulso do corpo, de pixel em pixel do sprite
  const img = casting ? castFrameCanvas(id, f, cf) : cache[f];
  ctx.drawImage(img, (rx - g.anchorX) * s, (m.bob[f] + ry - g.anchorY) * s, g.w * s, g.h * s);
  drawMagicGlow(ctx, m, t, u, true);
  ctx.restore();
}

/** brilho da cor da magia em volta do conjunto (e o halo extra da montaria) logo depois do disparo */
function drawCastGlow(ctx: CanvasRenderingContext2D, m: MountDef, f: number, s: number, k: number, color: string, rx: number, ry: number) {
  const g = m.group;
  const R = 2.3 * 32 * s;
  const cy = (-0.35 * 32 + ry) * s;
  ctx.save();
  ctx.globalAlpha = 0.5 * k;
  ctx.drawImage(glowSprite(hexRgb(color), 0.1), rx * s - R, cy - R, R * 2, R * 2);
  const h = m.castHalo;
  if (h) {
    // segue a cabeça pelo deslocamento da sela neste quadro
    const hx = (g.mountX + h.x + m.seat[f][0] - m.seat[0][0] - g.anchorX + rx) * s;
    const hy = (g.mountY + h.y + m.seat[f][1] - m.seat[0][1] + m.bob[f] - g.anchorY + ry) * s;
    const hr = h.r * s;
    ctx.globalAlpha = 0.6 * k;
    ctx.drawImage(glowSprite(h.color, 0), hx - hr, hy - hr, hr * 2, hr * 2);
  }
  ctx.restore();
}

/** círculo de brilho (cor cheia no centro, sumindo na borda) desenhado uma vez por cor e reaproveitado */
const glowSprites = new Map<string, HTMLCanvasElement>();
function glowSprite([r, g, b]: [number, number, number], inner: number): HTMLCanvasElement {
  const key = r + ',' + g + ',' + b + ',' + inner;
  let c = glowSprites.get(key);
  if (!c) {
    const S = 64;
    c = document.createElement('canvas');
    c.width = c.height = S;
    const x = c.getContext('2d')!;
    const grad = x.createRadialGradient(S / 2, S / 2, (S / 2) * inner, S / 2, S / 2, S / 2);
    grad.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',1)');
    grad.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
    x.fillStyle = grad;
    x.fillRect(0, 0, S, S);
    glowSprites.set(key, c);
  }
  return c;
}

function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** cabeças recortadas (com contorno branco), para os cartões e a barra da corrida */
const heads = new Map<RiderId, HTMLCanvasElement>();
/** desenha a cabeça do cavaleiro em sprite centrada em (cx, cy), cabendo num quadrado de lado 2r */
export function drawRiderHead(ctx: CanvasRenderingContext2D, id: RiderId, cx: number, cy: number, r: number) {
  let c = heads.get(id);
  if (!c) {
    const d = RIDERS[id];
    const [x, y, w, h] = d.head;
    const crop = document.createElement('canvas');
    crop.width = w + 2;
    crop.height = h + 2;
    crop.getContext('2d')!.drawImage(images.get(d.file)!, x, y, w, h, 1, 1, w, h);
    heads.set(id, (c = withOutline(crop)));
  }
  const k = (r * 2.3) / Math.max(c.width, c.height);
  ctx.save();
  ctx.imageSmoothingEnabled = k < 1;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, cx - (c.width * k) / 2, cy - (c.height * k) / 2, c.width * k, c.height * k);
  ctx.restore();
}
