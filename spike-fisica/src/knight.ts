// Cavaleiro provisório: bichinho (gato, raposa, coelho ou urso) de armadura numa nuvem roxa, desenhado em código.
// Será trocado pela arte do PixelLab; aqui só serve para sentir o jogo.

import type { Animal } from './match';

export interface KnightState {
  x: number; // mundo (centro da nuvem)
  y: number;
  t: number; // relógio para balançar
  castT: number; // >0 durante a animação de lançar (s)
  castColor: string;
  facing: 1 | -1; // 1 = olhando para a direita
  animal: Animal;
}

export const CAST_TIME = 0.7;

/** ponta da espada em coordenadas de mundo (de onde saem as magias) */
export function swordTip(k: KnightState) {
  const a = swordAngle(k);
  const hx = k.x + 0.5 * k.facing;
  const hy = k.y + bob(k) + 1.05;
  return { x: hx + Math.cos(a) * 1.5 * k.facing, y: hy + Math.sin(a) * 1.5 };
}

function bob(k: KnightState) {
  return Math.sin(k.t * 2.2) * 0.12;
}

/** ângulo da espada (rad, 0 = horizontal para frente, positivo = para cima) */
function swordAngle(k: KnightState) {
  const idle = 0.55 + Math.sin(k.t * 2.2 + 0.6) * 0.05;
  if (k.castT <= 0) return idle;
  const p = 1 - k.castT / CAST_TIME; // 0 -> 1
  if (p < 0.35) return idle + (1.45 - idle) * ease(p / 0.35); // ergue a espada
  if (p < 0.55) return 1.45 + (0.1 - 1.45) * ease((p - 0.35) / 0.2); // golpe para frente
  return 0.1 + (idle - 0.1) * ease((p - 0.55) / 0.45); // volta
}

function ease(x: number) {
  return x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
}

export function drawKnight(
  ctx: CanvasRenderingContext2D,
  k: KnightState,
  toX: (x: number) => number,
  toY: (y: number) => number,
  ppu: number,
) {
  const u = ppu; // 1 bloco
  const by = bob(k);
  ctx.save();
  ctx.translate(toX(k.x), toY(k.y + by));
  ctx.scale(k.facing, 1);
  const lw = Math.max(1, u * 0.06);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const outline = '#2a1d3a';

  const casting = k.castT > 0;
  const glow = casting ? Math.sin((1 - k.castT / CAST_TIME) * Math.PI) : 0;

  // capa
  ctx.fillStyle = '#c2413b';
  ctx.strokeStyle = outline;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.moveTo(-0.35 * u, -1.35 * u);
  ctx.quadraticCurveTo(-0.95 * u, -0.7 * u, -0.85 * u, -0.25 * u);
  ctx.lineTo(-0.05 * u, -0.3 * u);
  ctx.lineTo(0.05 * u, -1.35 * u);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // corpo de armadura
  const armor = ctx.createLinearGradient(-0.45 * u, 0, 0.45 * u, 0);
  armor.addColorStop(0, '#9aa6b8');
  armor.addColorStop(0.5, '#e3e9f2');
  armor.addColorStop(1, '#a9b4c5');
  ctx.fillStyle = armor;
  roundRect(ctx, -0.42 * u, -1.4 * u, 0.84 * u, 1.05 * u, 0.22 * u);
  ctx.fill();
  ctx.stroke();
  // cinto e emblema
  ctx.fillStyle = '#6b4226';
  ctx.fillRect(-0.42 * u, -0.72 * u, 0.84 * u, 0.12 * u);
  ctx.fillStyle = '#e0303a';
  ctx.beginPath();
  ctx.arc(0, -1.05 * u, 0.09 * u, 0, Math.PI * 2);
  ctx.fill();

  // nuvem roxa (por cima das pernas)
  const puffs: [number, number, number][] = [[-0.75, -0.05, 0.42], [-0.25, 0.08, 0.5], [0.3, 0.05, 0.48], [0.8, -0.05, 0.4]];
  ctx.fillStyle = '#6a4bb0';
  for (const [x, y, r] of puffs) circle(ctx, x * u, (-y + 0.12) * u, r * u);
  ctx.fillStyle = '#9a78e0';
  for (const [x, y, r] of puffs) circle(ctx, x * u, -y * u, r * u * 0.92);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (const [x, y, r] of puffs) circle(ctx, (x - 0.1) * u, (-y - 0.15) * u, r * u * 0.35);

  // cabeça do bicho com elmo
  drawHead(ctx, k.animal, 0, -1.85 * u, 0.5 * u);

  // braço + espada
  const a = swordAngle(k);
  ctx.save();
  ctx.translate(0.5 * u, -1.05 * u);
  ctx.rotate(-a);
  ctx.lineWidth = lw;
  ctx.strokeStyle = outline;
  // aura da magia
  if (casting) {
    ctx.fillStyle = withAlpha(k.castColor, 0.35 * glow);
    circle(ctx, 0.9 * u, 0, (0.6 + glow * 0.4) * u);
  }
  // lâmina
  ctx.fillStyle = '#eef3fa';
  ctx.beginPath();
  ctx.moveTo(0.2 * u, -0.07 * u);
  ctx.lineTo(1.35 * u, -0.07 * u);
  ctx.lineTo(1.55 * u, 0);
  ctx.lineTo(1.35 * u, 0.07 * u);
  ctx.lineTo(0.2 * u, 0.07 * u);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // guarda dourada
  ctx.fillStyle = '#e8b931';
  roundRect(ctx, 0.12 * u, -0.22 * u, 0.1 * u, 0.44 * u, 0.04 * u);
  ctx.fill();
  ctx.stroke();
  // cabo
  ctx.fillStyle = '#6b4226';
  ctx.fillRect(-0.12 * u, -0.05 * u, 0.24 * u, 0.1 * u);
  // joia vermelha na base (brilha na cor da magia ao lançar)
  ctx.fillStyle = casting ? k.castColor : '#e0303a';
  circle(ctx, -0.16 * u, 0, (0.1 + glow * 0.05) * u);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  circle(ctx, -0.18 * u, -0.03 * u, 0.03 * u);
  // patinha segurando
  ctx.fillStyle = furColor(k.animal);
  circle(ctx, 0.0, 0, 0.12 * u);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
  ctx.fill();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function withAlpha(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a.toFixed(3)})`;
}

interface AnimalLook {
  fur: string;
  inner: string; // dentro da orelha
  muzzle?: string; // focinho claro
  nose: string;
  ears: 'pointed' | 'fox' | 'long' | 'round';
  whiskers: boolean;
}

const LOOKS: Record<Animal, AnimalLook> = {
  cat: { fur: '#f2a24e', inner: '#f5b8c4', nose: '#e06b7a', ears: 'pointed', whiskers: true },
  fox: { fur: '#e2582a', inner: '#fff1e6', muzzle: '#fff8f0', nose: '#2a1d3a', ears: 'fox', whiskers: false },
  rabbit: { fur: '#f6f2ee', inner: '#f5b8c4', nose: '#e06b7a', ears: 'long', whiskers: true },
  bear: { fur: '#8a5a34', inner: '#c9946a', muzzle: '#d9b48a', nose: '#2a1d3a', ears: 'round', whiskers: false },
};

/** cor do pelo (para a patinha que segura a espada) */
export function furColor(animal: Animal) {
  return LOOKS[animal].fur;
}

/**
 * Cabeça do bicho com elmo, olhando para a direita. (cx, cy) = centro da cabeça em pixels,
 * r = meia largura da cabeça em pixels. Usada pelo cavaleiro e pela barra lateral.
 */
export function drawHead(ctx: CanvasRenderingContext2D, animal: Animal, cx: number, cy: number, r: number) {
  const look = LOOKS[animal];
  const u = r * 2; // 1 bloco no desenho do cavaleiro
  const lw = Math.max(1, u * 0.06);
  const outline = '#2a1d3a';
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = lw;
  const hy = 0;
  ctx.fillStyle = look.fur;
  ctx.strokeStyle = outline;
  // orelhas
  for (const s of [-1, 1]) {
    if (look.ears === 'pointed') {
      ctx.beginPath();
      ctx.moveTo(s * 0.18 * u, hy - 0.38 * u);
      ctx.lineTo(s * 0.42 * u, hy - 0.72 * u);
      ctx.lineTo(s * 0.48 * u, hy - 0.2 * u);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = look.inner;
      ctx.beginPath();
      ctx.moveTo(s * 0.26 * u, hy - 0.4 * u);
      ctx.lineTo(s * 0.41 * u, hy - 0.6 * u);
      ctx.lineTo(s * 0.43 * u, hy - 0.3 * u);
      ctx.closePath();
      ctx.fill();
    } else if (look.ears === 'fox') {
      // orelhas mais altas e finas, ponta escura
      ctx.beginPath();
      ctx.moveTo(s * 0.14 * u, hy - 0.36 * u);
      ctx.lineTo(s * 0.4 * u, hy - 0.92 * u);
      ctx.lineTo(s * 0.5 * u, hy - 0.18 * u);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = look.inner;
      ctx.beginPath();
      ctx.moveTo(s * 0.24 * u, hy - 0.38 * u);
      ctx.lineTo(s * 0.39 * u, hy - 0.74 * u);
      ctx.lineTo(s * 0.44 * u, hy - 0.28 * u);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = outline;
      ctx.beginPath();
      ctx.moveTo(s * 0.33 * u, hy - 0.75 * u);
      ctx.lineTo(s * 0.4 * u, hy - 0.92 * u);
      ctx.lineTo(s * 0.44 * u, hy - 0.72 * u);
      ctx.closePath();
      ctx.fill();
    } else if (look.ears === 'long') {
      // orelhas compridas de coelho, levemente abertas
      ctx.beginPath();
      ctx.ellipse(s * 0.2 * u, hy - 0.85 * u, 0.13 * u, 0.5 * u, s * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = look.inner;
      ctx.beginPath();
      ctx.ellipse(s * 0.2 * u, hy - 0.85 * u, 0.06 * u, 0.36 * u, s * 0.18, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // orelhas redondas de urso
      ctx.beginPath();
      ctx.arc(s * 0.36 * u, hy - 0.34 * u, 0.17 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = look.inner;
      circle(ctx, s * 0.36 * u, hy - 0.34 * u, 0.09 * u);
    }
    ctx.fillStyle = look.fur;
  }
  ctx.beginPath();
  ctx.ellipse(0, hy, 0.5 * u, 0.44 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // focinho claro (raposa e urso)
  if (look.muzzle) {
    ctx.fillStyle = look.muzzle;
    ctx.beginPath();
    ctx.ellipse(0.24 * u, hy + 0.2 * u, 0.24 * u, 0.17 * u, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // elmo (faixa de metal na testa) com pluma
  ctx.fillStyle = '#cfd7e3';
  ctx.beginPath();
  ctx.ellipse(0, hy - 0.12 * u, 0.5 * u, 0.33 * u, 0, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#c2413b';
  ctx.beginPath();
  ctx.ellipse(-0.05 * u, hy - 0.5 * u, 0.1 * u, 0.22 * u, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // rosto
  ctx.fillStyle = outline;
  circle(ctx, 0.07 * u, hy + 0.05 * u, 0.07 * u);
  circle(ctx, 0.3 * u, hy + 0.05 * u, 0.07 * u);
  ctx.fillStyle = '#fff';
  circle(ctx, 0.09 * u, hy + 0.03 * u, 0.025 * u);
  circle(ctx, 0.32 * u, hy + 0.03 * u, 0.025 * u);
  ctx.fillStyle = look.nose;
  circle(ctx, 0.19 * u, hy + 0.15 * u, 0.04 * u);
  if (look.whiskers) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = lw * 0.6;
    for (const dy of [0.16, 0.22]) {
      ctx.beginPath();
      ctx.moveTo(0.45 * u, hy + dy * u);
      ctx.lineTo(0.62 * u, hy + (dy - 0.03) * u);
      ctx.stroke();
    }
  }
  ctx.restore();
}
