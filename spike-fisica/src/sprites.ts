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
}

const RIDERS: Record<RiderId, RiderDef> = {
  // Dom Bento, a capivara cavaleira (espada horizontal)
  bento: { file: 'dom-bento-montado-idle.png', w: 86, h: 98, seatX: 46, seatY: 74, tipX: 78, tipY: 66, head: [20, 3, 58, 56] },
  // Bordô, a raposa arqueira (arco erguido, flecha encaixada)
  bordo: { file: 'bordo-montada-idle.png', w: 98, h: 102, seatX: 56, seatY: 78, tipX: 91, tipY: 58, head: [15, 3, 74, 58] },
};

/** quem monta no lugar de cada bicho antigo (os outros continuam com a arte em código) */
const RIDER_OF: Partial<Record<Animal, RiderId>> = { cat: 'bento', fox: 'bordo' };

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
for (const r of Object.values(RIDERS)) load(r.file);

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

/** monta os 12 quadros do conjunto já com o contorno branco de 1 px em volta da união */
const caches = new Map<RiderId, HTMLCanvasElement[]>();
function buildCache(id: RiderId): HTMLCanvasElement[] {
  const r = RIDERS[id];
  const m = MOUNTS[MOUNT_OF[id]];
  const rider = images.get(r.file)!;
  const mount = images.get(m.file)!;
  const out: HTMLCanvasElement[] = [];
  for (let f = 0; f < FRAMES; f++) {
    const body = document.createElement('canvas');
    body.width = m.group.w;
    body.height = m.group.h;
    const b = body.getContext('2d')!;
    b.imageSmoothingEnabled = false;
    b.drawImage(mount, f * m.w, 0, m.w, m.h, m.group.mountX, m.group.mountY, m.w, m.h);
    const o = riderOffset(r, m, f);
    b.drawImage(rider, f * r.w, 0, r.w, r.h, o.x, o.y, r.w, r.h);
    out.push(withOutline(body));
  }
  return out;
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
export function riderTipLocal(id: RiderId, t = 0) {
  const r = RIDERS[id];
  const m = MOUNTS[MOUNT_OF[id]];
  const f = mountedFrame(t);
  const o = riderOffset(r, m, f);
  return {
    x: (o.x + r.tipX - m.group.anchorX) * SPRITE_PX,
    y: (m.group.anchorY - (o.y + r.tipY + m.bob[f])) * SPRITE_PX,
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
export function drawMounted(ctx: CanvasRenderingContext2D, id: RiderId, t: number, u: number, grey: boolean) {
  let cache = caches.get(id);
  if (!cache) caches.set(id, (cache = buildCache(id)));
  const m = MOUNTS[MOUNT_OF[id]];
  const g = m.group;
  const s = SPRITE_PX * u; // px de tela por px do sprite
  const f = mountedFrame(t);
  ctx.save();
  if (grey) ctx.filter = 'grayscale(1) brightness(0.85)';
  drawMagicGlow(ctx, m, t, u, false);
  // ampliando: pixels nítidos; reduzindo (câmera afastada): suaviza para não "comer" o contorno
  ctx.imageSmoothingEnabled = s < 1;
  ctx.imageSmoothingQuality = 'high';
  // impulso do corpo, de pixel em pixel do sprite
  ctx.drawImage(cache[f], -g.anchorX * s, (m.bob[f] - g.anchorY) * s, g.w * s, g.h * s);
  drawMagicGlow(ctx, m, t, u, true);
  ctx.restore();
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
