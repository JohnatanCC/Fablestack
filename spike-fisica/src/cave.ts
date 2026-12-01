/**
 * Cenário da caverna (tema 'cave' da Sobrevivência): fundo de rocha, buraco de espinhos no lugar do mar
 * e tochas/cristais. Tudo que é pesado fica em cache (fundo e sprites de brilho); por quadro só há
 * fillRect/drawImage e um único caminho de espinhos, sem gradiente novo nem save/restore.
 */

/** mesmo nível do mar da Corrida: aqui é a borda do buraco */
export const PIT_Y = -1.4;

/** hash determinístico barato (0..1): a forma depende só do índice, nunca da câmera */
function hash(i: number, salt = 0) {
  const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// ---------- fundo em cache ----------
const backCache = new Map<string, HTMLCanvasElement>();
/** gradiente marrom-arroxeado + estalactites em duas camadas; desenhado uma vez por tamanho */
export function caveBackdrop(w: number, h: number): HTMLCanvasElement {
  const cw = Math.max(1, Math.round(w));
  const ch = Math.max(1, Math.round(h));
  const key = `${cw}x${ch}`;
  let c = backCache.get(key);
  if (!c) {
    if (backCache.size > 4) backCache.clear();
    c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const g = c.getContext('2d')!;
    // fundo um pouco mais claro que "preto": as peças precisam continuar legíveis
    const bg = g.createLinearGradient(0, 0, 0, ch);
    bg.addColorStop(0, '#3a2c4e');
    bg.addColorStop(0.55, '#4b3a5c');
    bg.addColorStop(1, '#5e4856');
    g.fillStyle = bg;
    g.fillRect(0, 0, cw, ch);
    // estalactites: camada de trás (mais clara e curta), camada da frente (mais escura e longa)
    stalactites(g, cw, ch, 0.12, 0.2, '#4f3f66', 1);
    stalactites(g, cw, ch, 0.2, 0.3, '#2c2139', 2);
    backCache.set(key, c);
  }
  return c;
}

function stalactites(g: CanvasRenderingContext2D, w: number, h: number, minH: number, maxH: number, color: string, salt: number) {
  const step = Math.max(28, h * 0.075);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, 0);
  for (let x = 0, i = 0; x < w + step; x += step * (0.7 + hash(i, salt) * 0.7), i++) {
    const len = h * (minH + hash(i, salt + 5) * (maxH - minH)) * (0.4 + hash(i + 77, salt) * 0.6);
    const half = step * (0.28 + hash(i, salt + 9) * 0.2);
    g.lineTo(x - half, 0);
    g.lineTo(x, len);
    g.lineTo(x + half, 0);
  }
  g.lineTo(w, 0);
  g.closePath();
  g.fill();
}

// ---------- buraco com espinhos ----------
const SPIKE_STEP = 1.1; // largura de uma coluna de mundo, em blocos

/** Escuro abaixo da borda do buraco e espinhos de pedra apontando para cima (forma fixa por coluna de mundo). */
export function drawPit(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  toX: (x: number) => number,
  toY: (y: number) => number,
  ppu: number,
  time: number,
) {
  const top = toY(PIT_Y);
  if (top >= h) return;
  const y0 = Math.max(0, top);
  ctx.fillStyle = '#150e1c';
  ctx.fillRect(0, y0, w, h - y0);

  // colunas de mundo visíveis
  const x0 = toX(0);
  const first = Math.floor((0 - x0) / ppu / SPIKE_STEP) - 1;
  const last = Math.ceil((w - x0) / ppu / SPIKE_STEP) + 1;
  const base = top + ppu * 4; // pé dos espinhos, bem fundo (some no escuro)
  ctx.fillStyle = '#6a5d74';
  ctx.beginPath();
  for (let i = first; i <= last; i++) {
    const cx = x0 + (i + 0.5 * hash(i, 3)) * SPIKE_STEP * ppu;
    const tip = top + ppu * (0.15 + hash(i, 1) * 0.9);
    const half = SPIKE_STEP * ppu * (0.4 + hash(i, 2) * 0.15);
    ctx.moveTo(cx - half, base);
    ctx.lineTo(cx, tip);
    ctx.lineTo(cx + half, base);
  }
  ctx.fill();
  // face clara de cada espinho (metade esquerda), num segundo caminho só
  ctx.fillStyle = '#8c7e98';
  ctx.beginPath();
  for (let i = first; i <= last; i++) {
    const cx = x0 + (i + 0.5 * hash(i, 3)) * SPIKE_STEP * ppu;
    const tip = top + ppu * (0.15 + hash(i, 1) * 0.9);
    const half = SPIKE_STEP * ppu * (0.4 + hash(i, 2) * 0.15);
    ctx.moveTo(cx - half, base);
    ctx.lineTo(cx, tip);
    ctx.lineTo(cx - half * 0.25, base);
  }
  ctx.fill();
  // borda do buraco com um brilho avermelhado que pulsa de leve
  ctx.globalAlpha = 0.25 + 0.1 * Math.sin(time * 2.5);
  ctx.fillStyle = '#c0394f';
  ctx.fillRect(0, Math.round(top), w, Math.max(1, Math.round(ppu * 0.12)));
  ctx.globalAlpha = 1;
}

// ---------- tochas e cristais ----------
const glowCache = new Map<string, HTMLCanvasElement>();
/** sprite de brilho (gradiente radial feito uma vez por cor) */
function glowSprite(rgb: string): HTMLCanvasElement {
  let c = glowCache.get(rgb);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, `rgba(${rgb},0.55)`);
    r.addColorStop(0.4, `rgba(${rgb},0.18)`);
    r.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    glowCache.set(rgb, c);
  }
  return c;
}

const CELL_X = 15; // uma tocha/cristal possível por célula de mundo
const CELL_Y = 11;

/** Tochas (laranja) e cristais (azul/violeta) em posições fixas do mundo, com brilho suave em cache. */
export function drawTorches(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  toX: (x: number) => number,
  toY: (y: number) => number,
  ppu: number,
  time: number,
) {
  const x0 = toX(0);
  const y0 = toY(0);
  const cx0 = Math.floor((0 - x0) / ppu / CELL_X) - 1;
  const cx1 = Math.ceil((w - x0) / ppu / CELL_X) + 1;
  const cy0 = Math.floor((y0 - h) / ppu / CELL_Y) - 1;
  const cy1 = Math.ceil(y0 / ppu / CELL_Y) + 1;
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const id = cx * 131 + cy * 17;
      if (hash(id, 4) < 0.35) continue;
      const wx = (cx + 0.15 + hash(id, 5) * 0.7) * CELL_X;
      const wy = (cy + 0.15 + hash(id, 6) * 0.7) * CELL_Y;
      if (wy < PIT_Y + 3) continue; // nada dentro do buraco nem colado no chão
      const px = x0 + wx * ppu;
      const py = y0 - wy * ppu;
      const crystal = hash(id, 7) < 0.4;
      const flick = 0.85 + 0.15 * Math.sin(time * (crystal ? 1.6 : 7) + id);
      const glowR = ppu * (crystal ? 5 : 6.5) * flick;
      ctx.globalAlpha = crystal ? 0.8 : flick;
      ctx.drawImage(glowSprite(crystal ? '150,170,255' : '255,170,70'), px - glowR, py - glowR, glowR * 2, glowR * 2);
      ctx.globalAlpha = 1;
      if (crystal) {
        const r = ppu * 0.55;
        ctx.fillStyle = '#9fb4ff';
        ctx.beginPath();
        ctx.moveTo(px, py - r * 1.5); ctx.lineTo(px + r * 0.6, py); ctx.lineTo(px, py + r * 0.9); ctx.lineTo(px - r * 0.6, py);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e4ebff';
        ctx.fillRect(px - r * 0.12, py - r * 0.9, Math.max(1, r * 0.2), r * 0.9);
      } else {
        ctx.fillStyle = '#4a3322';
        ctx.fillRect(px - ppu * 0.12, py, ppu * 0.24, ppu * 0.9);
        ctx.fillStyle = '#ffb04a';
        ctx.beginPath();
        ctx.ellipse(px, py - ppu * 0.2, ppu * 0.28, ppu * 0.5 * flick, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff1b0';
        ctx.fillRect(px - ppu * 0.08, py - ppu * 0.2, ppu * 0.16, ppu * 0.3);
      }
    }
  }
}
