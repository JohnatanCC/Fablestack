// Sprites de personagem em pixel art (PixelLab). Por enquanto: Dom Bento montado no Pirulito, em teste.
// Cavaleiro e montaria são folhas separadas; o cavaleiro se prende à sela, que muda de lugar a cada quadro.
// O contorno branco é feito em volta do CONJUNTO (não de cada camada) e guardado por quadro.

const FRAMES = 12;
const FRAME_S = 1 / 9; // 9 quadros por segundo

/** Dom Bento montado (sem contorno): quadros de 86x98; sela no quadro em (46, 74) */
const RIDER = { w: 86, h: 98, seatX: 46, seatY: 74, tipX: 78, tipY: 66 };
/** Pirulito (sem contorno): quadros de 134x102; posição da sela em cada quadro */
const MOUNT = { w: 134, h: 102 };
const MOUNT_SEAT: [number, number][] = [
  [64, 48], [64, 48], [64, 47], [64, 46], [64, 46], [64, 46],
  [64, 46], [64, 46], [64, 46], [64, 46], [64, 47], [64, 48],
];

/** quadro do conjunto (px do sprite): onde a montaria fica e qual pixel é o "centro" (k.x, k.y) */
const GROUP = { w: 140, h: 140, mountX: 2, mountY: 38, anchorX: 69, anchorY: 92 };
/** tamanho de 1 px do sprite em blocos do mundo (mesma densidade do Dom Bento de 96 px = 2,6 blocos) */
export const SPRITE_PX = 2.6 / 98;

let rider: HTMLImageElement | null = null;
let mount: HTMLImageElement | null = null;
let loaded = 0;
let cache: HTMLCanvasElement[] | null = null;

if (typeof Image !== 'undefined') {
  const load = (file: string) => {
    const im = new Image();
    im.onload = () => loaded++;
    im.src = `${import.meta.env.BASE_URL}sprites/${file}`;
    return im;
  };
  rider = load('dom-bento-montado-idle.png');
  mount = load('pirulito-idle.png');
}

export function bentoReady() {
  return loaded === 2;
}

/** quadro da animação para o relógio t (s) */
export function mountedFrame(t: number): number {
  const f = Math.floor(t / FRAME_S) % FRAMES;
  return f < 0 ? f + FRAMES : f;
}

/** canto do quadro do cavaleiro dentro do quadro do conjunto */
function riderOffset(f: number) {
  const [sx, sy] = MOUNT_SEAT[f];
  return { x: GROUP.mountX + sx - RIDER.seatX, y: GROUP.mountY + sy - RIDER.seatY };
}

/** monta os 12 quadros do conjunto já com o contorno branco de 1 px em volta da união */
function buildCache(): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [];
  for (let f = 0; f < FRAMES; f++) {
    const body = document.createElement('canvas');
    body.width = GROUP.w;
    body.height = GROUP.h;
    const b = body.getContext('2d')!;
    b.imageSmoothingEnabled = false;
    b.drawImage(mount!, f * MOUNT.w, 0, MOUNT.w, MOUNT.h, GROUP.mountX, GROUP.mountY, MOUNT.w, MOUNT.h);
    const r = riderOffset(f);
    b.drawImage(rider!, f * RIDER.w, 0, RIDER.w, RIDER.h, r.x, r.y, RIDER.w, RIDER.h);
    // silhueta branca
    const white = document.createElement('canvas');
    white.width = GROUP.w;
    white.height = GROUP.h;
    const w = white.getContext('2d')!;
    w.drawImage(body, 0, 0);
    w.globalCompositeOperation = 'source-in';
    w.fillStyle = '#fff';
    w.fillRect(0, 0, GROUP.w, GROUP.h);
    // contorno = silhueta deslocada nos 8 vizinhos, por baixo do corpo
    const c = document.createElement('canvas');
    c.width = GROUP.w;
    c.height = GROUP.h;
    const g = c.getContext('2d')!;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) g.drawImage(white, dx, dy);
    g.drawImage(body, 0, 0);
    out.push(c);
  }
  return out;
}

/** ponta da espada no espaço local do cavaleiro (blocos, y para cima, olhando para a direita) */
export function bentoTipLocal(t = 0) {
  const r = riderOffset(mountedFrame(t));
  return {
    x: (r.x + RIDER.tipX - GROUP.anchorX) * SPRITE_PX,
    y: (GROUP.anchorY - (r.y + RIDER.tipY)) * SPRITE_PX,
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
function drawMagicGlow(ctx: CanvasRenderingContext2D, t: number, u: number, front: boolean) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
  if (!front) {
    // halo atrás do conjunto
    const cx = 0, cy = -0.35 * u, r = (2.1 + pulse * 0.15) * u;
    const halo = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
    halo.addColorStop(0, `rgba(190,160,255,${0.32 + 0.1 * pulse})`);
    halo.addColorStop(0.55, `rgba(150,120,255,${0.12 + 0.05 * pulse})`);
    halo.addColorStop(1, 'rgba(150,120,255,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    // "almofada" de luz menta embaixo da barriga
    ctx.save();
    ctx.translate(0, 1.05 * u);
    ctx.scale(1, 0.32);
    const pad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.3 * u);
    pad.addColorStop(0, `rgba(150,255,215,${0.45 + 0.15 * pulse})`);
    pad.addColorStop(1, 'rgba(150,255,215,0)');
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
    ctx.fillStyle = i % 3 === 0 ? `rgba(255,255,255,${a})` : i % 3 === 1 ? `rgba(150,255,215,${a})` : `rgba(200,170,255,${a})`;
    ctx.fillRect(Math.round(x - px / 2), Math.round(y - px / 2), px, px);
  }
}

/**
 * Desenha o Dom Bento montado no Pirulito, com o brilho mágico, no espaço local já
 * transladado/espelhado do cavaleiro (1 bloco = u px, y para baixo). A origem é (k.x, k.y).
 */
export function drawBento(ctx: CanvasRenderingContext2D, t: number, u: number, grey: boolean) {
  if (!bentoReady()) return;
  cache ??= buildCache();
  const s = SPRITE_PX * u; // px de tela por px do sprite
  const f = mountedFrame(t);
  ctx.save();
  if (grey) ctx.filter = 'grayscale(1) brightness(0.85)';
  drawMagicGlow(ctx, t, u, false);
  // ampliando: pixels nítidos; reduzindo (câmera afastada): suaviza para não "comer" o contorno
  ctx.imageSmoothingEnabled = s < 1;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cache[f], -GROUP.anchorX * s, -GROUP.anchorY * s, GROUP.w * s, GROUP.h * s);
  drawMagicGlow(ctx, t, u, true);
  ctx.restore();
}
