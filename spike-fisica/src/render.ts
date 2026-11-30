import type { Effects } from './effects';
import type { Cam } from './camera';
import { CHANNEL_TIME, type Match } from './match';
import { drawKnight, KnightState } from './knight';
import { drawBoard } from './renderBoard';

export interface View {
  cam: Cam; // câmera global (centro em unidades de mundo + altura vista)
  debug: boolean;
  time: number;
  knights: KnightState[]; // um por jogador, na mesma ordem de match.players
  solo: boolean;
}

/** Corrida = mais de uma ilha (o Treino só tem o jogador humano). */
export function isRace(match: Match) {
  return match.players.length > 1;
}

export function render(ctx: CanvasRenderingContext2D, w: number, h: number, match: Match, view: View, fx: Effects) {
  const cam = view.cam;
  const p = match.human.board.p;
  const ppu = h / cam.viewHeight; // pixels por bloco
  // a tremida da tela desloca o mundo inteiro
  const toX = (x: number) => w / 2 + (x - cam.x + fx.shakeX) * ppu;
  const toY = (y: number) => h / 2 - (y + fx.shakeY - cam.y) * ppu;

  // céu
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#6f86d6');
  sky.addColorStop(1, '#b9c6f2');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // linhas de altura a cada 5 blocos
  ctx.font = `${Math.max(8, Math.round(ppu * 0.5))}px monospace`;
  for (let y = 5; y < cam.y + cam.viewHeight; y += 5) {
    const sy = Math.round(toY(y)) + 0.5;
    if (sy < 0 || sy > h) continue;
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText(`${y}`, 4, sy - 3);
  }

  // água
  const waterY = toY(-1.4);
  ctx.fillStyle = '#4a5fb8';
  ctx.fillRect(0, waterY, w, h - waterY);

  // Gema: linha tracejada sobre cada ilha (atrás das torres)
  const race = isRace(match);
  if (race) drawGemLines(ctx, match, toX, toY, p.gemHeight, p.islandWidth);

  // uma torre por jogador, cada uma na sua ilha
  for (const pl of match.players) drawBoard(ctx, h, pl.board, toX, toY, ppu, view, fx, match.islandX(pl.index));

  if (race) drawGemAndChannel(ctx, match, toX, toY, ppu, view.time, p.gemHeight);

  // cavaleiros por cima da nuvem/tempestade (eles não fazem parte da torre)
  for (const k of view.knights) drawKnight(ctx, k, toX, toY, ppu);

  fx.drawDust(ctx, toX, toY, ppu);

  // clarão do raio
  if (fx.flash > 0) {
    ctx.fillStyle = `rgba(255,255,240,${(fx.flash * 0.55).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
}

function drawGemLines(
  ctx: CanvasRenderingContext2D,
  match: Match,
  toX: (x: number) => number,
  toY: (y: number) => number,
  gemHeight: number,
  islandWidth: number,
) {
  const sy = Math.round(toY(gemHeight)) + 0.5;
  const half = islandWidth / 2 + 4;
  ctx.strokeStyle = 'rgba(214,150,255,0.9)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  for (const pl of match.players) {
    const cx = match.islandX(pl.index);
    ctx.beginPath(); ctx.moveTo(toX(cx - half), sy); ctx.lineTo(toX(cx + half), sy); ctx.stroke();
  }
  ctx.setLineDash([]);
}

function drawGemAndChannel(
  ctx: CanvasRenderingContext2D,
  match: Match,
  toX: (x: number) => number,
  toY: (y: number) => number,
  ppu: number,
  time: number,
  gemHeight: number,
) {
  // cristal roxo sobre a ilha de quem está na frente
  let leader = match.players[0];
  for (const pl of match.players) if (pl.board.towerTop > leader.board.towerTop) leader = pl;
  const gx = toX(match.islandX(leader.index));
  const gy = toY(gemHeight + 3.4 + Math.sin(time * 2) * 0.15);
  const r = ppu * 0.9;
  ctx.fillStyle = `rgba(200,120,255,${(0.25 + 0.1 * Math.sin(time * 3)).toFixed(3)})`;
  ctx.beginPath(); ctx.arc(gx, gy, r * 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#3b1f5c';
  ctx.lineWidth = Math.max(1, ppu * 0.08);
  ctx.fillStyle = '#9b4fe0';
  ctx.beginPath();
  ctx.moveTo(gx, gy - r * 1.3);
  ctx.lineTo(gx + r * 0.8, gy - r * 0.3);
  ctx.lineTo(gx, gy + r * 1.1);
  ctx.lineTo(gx - r * 0.8, gy - r * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // faces claras
  ctx.fillStyle = '#d7a8ff';
  ctx.beginPath();
  ctx.moveTo(gx, gy - r * 1.3);
  ctx.lineTo(gx - r * 0.8, gy - r * 0.3);
  ctx.lineTo(gx - r * 0.25, gy - r * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath(); ctx.arc(gx - r * 0.25, gy - r * 0.6, Math.max(1, r * 0.12), 0, Math.PI * 2); ctx.fill();

  // anel de canalização no topo de cada torre que chegou à Gema
  for (const pl of match.players) {
    if (pl.channel <= 0) continue;
    const cx = toX(match.islandX(pl.index));
    const cy = toY(pl.board.towerTop + 1.2);
    const rr = ppu * 0.8;
    ctx.lineWidth = Math.max(2, ppu * 0.18);
    ctx.strokeStyle = 'rgba(40,20,60,0.45)';
    ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#c27bff';
    ctx.beginPath();
    ctx.arc(cx, cy, rr, -Math.PI / 2, -Math.PI / 2 + (Math.min(pl.channel, CHANNEL_TIME) / CHANNEL_TIME) * Math.PI * 2);
    ctx.stroke();
  }
}
