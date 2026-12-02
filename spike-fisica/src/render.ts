import type { Effects } from './effects';
import type { Cam } from './camera';
import { CHANNEL_TIME, type Match } from './match';
import { drawKnight, KnightState } from './knight';
import type { Beams } from './beam';
import { drawBoard } from './renderBoard';
import type { FloatTexts } from './feedback';
import { caveBackdrop, drawPit, drawTorches } from './cave';
import { drawCaveBack, drawCaveFront } from './caveScenery';
import { blinkAlpha } from './survivalHud';
import { drawSceneryBack, drawSceneryFront, type SceneView } from './scenery';

export interface View {
  cam: Cam; // câmera global (centro em unidades de mundo + altura vista)
  debug: boolean;
  time: number;
  knights: KnightState[]; // um por jogador, na mesma ordem de match.players
  solo: boolean;
  texts: FloatTexts; // "Perfeito!" / "Novo recorde!"
  /** feixes das magias (da ponta da arma até o alvo) */
  beams: Beams;
}

/** Corrida = modo corrida (o Treino só tem o jogador humano). */
export function isRace(match: Match) {
  return match.mode === 'race';
}

export function render(ctx: CanvasRenderingContext2D, w: number, h: number, match: Match, view: View, fx: Effects) {
  const cam = view.cam;
  const p = match.human.board.p;
  const ppu = h / cam.viewHeight; // pixels por bloco
  // a tremida da tela desloca o mundo inteiro
  const toX = (x: number) => w / 2 + (x - cam.x + fx.shakeX) * ppu;
  const toY = (y: number) => h / 2 - (y + fx.shakeY - cam.y) * ppu;

  const cave = match.theme === 'cave';
  // cenário do céu em pixel art (camadas com parallax); refY = altura da câmera em repouso para o
  // zoom atual (com mais jogadores a câmera afasta e o repouso fica mais alto)
  const centerX = (match.islandX(0) + match.islandX(match.players.length - 1)) / 2;
  const scene: SceneView = { w, h, cam, ppu, toY, time: view.time, refY: cam.viewHeight * 0.3, centerX };
  let sprites = false;
  if (cave) {
    // caverna em pixel art (abismo do Fátuo); enquanto os sprites não carregam, o fundo antigo em código
    sprites = drawCaveBack(ctx, scene);
    if (!sprites) {
      ctx.drawImage(caveBackdrop(w, h), 0, 0, w, h);
      drawTorches(ctx, w, h, toX, toY, ppu, view.time);
    }
  } else {
    sprites = drawSceneryBack(ctx, scene);
    // sem os sprites ainda: céu antigo (faixa de 1 px de largura, desenhada uma vez por altura e esticada)
    if (!sprites) ctx.drawImage(skyStrip(h), 0, 0, w, h);
  }

  // linhas de altura a cada 5 blocos (tracejado e números vêm de sprites em cache:
  // nada de setLineDash nem de trocar ctx.font a cada quadro)
  const fontPx = Math.max(8, Math.round(ppu * 0.5));
  const dash = dashStrip(w);
  if (cave) ctx.globalAlpha = 0.55; // linhas mais discretas na caverna
  for (let y = 5; y < cam.y + cam.viewHeight; y += 5) {
    const row = Math.round(toY(y));
    if (row + 0.5 < 0 || row + 0.5 > h) continue;
    ctx.drawImage(dash, 0, row);
    const lbl = label(y, fontPx);
    ctx.drawImage(lbl.c, 4, row - 3 - lbl.base);
  }
  if (cave) ctx.globalAlpha = 1;

  if (cave) {
    if (!sprites) drawPit(ctx, w, h, toX, toY, ppu, view.time);
  } else if (!sprites) {
    // água
    const waterY = toY(-1.4);
    ctx.fillStyle = '#4a5fb8';
    ctx.fillRect(0, waterY, w, h - waterY);
  }

  // Gema: linha tracejada sobre cada ilha (atrás das torres)
  const race = isRace(match);
  if (race) drawGemLines(ctx, match, toX, toY, p.gemHeight, p.islandWidth);

  // uma torre por jogador, cada uma na sua ilha
  const sv = match.survival;
  for (const pl of match.players) {
    // ilha pisca durante a invulnerabilidade
    const islandAlpha = sv ? blinkAlpha(sv.states[pl.index].invuln, view.time) : 1;
    drawBoard(ctx, h, pl.board, toX, toY, ppu, view, fx, match.islandX(pl.index), match.theme, islandAlpha);
  }
  // faixas da frente do mar: cobrem o pé das ilhas e as peças que caem na água
  // (na caverna: estacas e chamas do abismo)
  if (sprites) (cave ? drawCaveFront : drawSceneryFront)(ctx, scene);

  if (race) drawGemAndChannel(ctx, match, toX, toY, ppu, view.time, p.gemHeight);

  // cavaleiros por cima da nuvem/tempestade (eles não fazem parte da torre)
  for (const k of view.knights) drawKnight(ctx, k, toX, toY, ppu);
  // feixes por cima dos cavaleiros e das torres
  view.beams.draw(ctx, toX, toY, ppu, view.time);

  if (sv && match.state === 'playing') drawCountdowns(ctx, match, toX, toY, ppu);

  fx.drawDust(ctx, toX, toY, ppu);
  drawFloatTexts(ctx, view.texts, toX, toY, ppu);

  // clarão do raio
  if (fx.flash > 0) {
    ctx.globalAlpha = fx.flash * 0.55;
    ctx.fillStyle = '#fffff0';
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }
  // clarão azul (peça engolida pelas chamas do abismo): como o do raio, só que ciano e mais fraco
  if (fx.redFlash > 0) {
    ctx.globalAlpha = fx.redFlash * 0.22;
    ctx.fillStyle = '#4fd8ff';
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }
}

let countFont = '';
let countPx = 0;
/** números grandes 3 · 2 · 1 sobre a ilha de quem terminou a pilha (fonte em cache: só muda com o zoom) */
function drawCountdowns(ctx: CanvasRenderingContext2D, match: Match, toX: (x: number) => number, toY: (y: number) => number, ppu: number) {
  const sv = match.survival!;
  let set = false;
  for (const pl of match.players) {
    const st = sv.states[pl.index];
    if (st.eliminated || st.countdown === null || st.countdown <= 0) continue;
    if (!set) {
      set = true;
      const px = Math.max(24, Math.round(ppu * 3));
      if (px !== countPx) { countPx = px; countFont = `bold ${px}px sans-serif`; }
      ctx.font = countFont;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(4, countPx * 0.12);
      ctx.strokeStyle = 'rgba(40,24,10,0.9)';
      ctx.fillStyle = '#ffe27a';
    }
    const frac = st.countdown - Math.floor(st.countdown - 1e-9); // 1 → 0 dentro de cada segundo
    ctx.globalAlpha = 0.55 + 0.45 * Math.min(1, frac);
    const x = toX(match.islandX(pl.index));
    const y = toY(Math.max(pl.board.towerTop, 0) + 6);
    const n = String(Math.ceil(st.countdown));
    ctx.strokeText(n, x, y);
    ctx.fillText(n, x, y);
  }
  if (set) {
    ctx.globalAlpha = 1;
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }
}

let floatFont = '';
let floatPx = 0;
/** textos que sobem e somem (fonte em cache: só muda com o zoom) */
function drawFloatTexts(ctx: CanvasRenderingContext2D, texts: FloatTexts, toX: (x: number) => number, toY: (y: number) => number, ppu: number) {
  if (texts.items.length === 0) return;
  const px = Math.max(14, Math.round(ppu * 0.9));
  if (px !== floatPx) { floatPx = px; floatFont = `bold ${px}px sans-serif`; }
  ctx.font = floatFont;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, px * 0.18);
  ctx.strokeStyle = 'rgba(40,24,10,0.85)';
  for (const t of texts.items) {
    const age = 1 - t.life / t.max; // 0..1
    ctx.globalAlpha = Math.min(1, t.life / (t.max * 0.4));
    const x = toX(t.x);
    const y = toY(t.y + age * 1.8);
    ctx.strokeText(t.text, x, y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, x, y);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

const GEM_DASH = [8, 6];
const NO_DASH: number[] = [];

// ---------- camadas estáticas em cache (refeitas só quando o tamanho muda) ----------
const skyCache = new Map<number, HTMLCanvasElement>();
/** gradiente do céu numa faixa de 1 px de largura e h de altura */
function skyStrip(h: number) {
  let c = skyCache.get(h);
  if (!c) {
    if (skyCache.size > 4) skyCache.clear();
    c = document.createElement('canvas');
    c.width = 1;
    c.height = Math.max(1, Math.round(h));
    const g = c.getContext('2d')!;
    const sky = g.createLinearGradient(0, 0, 0, c.height);
    sky.addColorStop(0, '#6f86d6');
    sky.addColorStop(1, '#b9c6f2');
    g.fillStyle = sky;
    g.fillRect(0, 0, 1, c.height);
    skyCache.set(h, c);
  }
  return c;
}

const dashCache = new Map<number, HTMLCanvasElement>();
/** linha tracejada [4, 6] de 1 px de altura e w de largura (igual ao antigo stroke com setLineDash) */
function dashStrip(w: number) {
  const key = Math.max(1, Math.round(w));
  let c = dashCache.get(key);
  if (!c) {
    if (dashCache.size > 4) dashCache.clear();
    c = document.createElement('canvas');
    c.width = key;
    c.height = 1;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(255,255,255,0.25)';
    for (let x = 0; x < key; x += 10) g.fillRect(x, 0, 4, 1);
    dashCache.set(key, c);
  }
  return c;
}

interface Label { c: HTMLCanvasElement; base: number }
const labelCache = new Map<number, Label>();
let labelPx = 0;
/**
 * Número da linha de altura num canvas fora do documento. Trocar ctx.font no canvas visível
 * força recálculo de estilo (reflow) sempre que o tamanho muda com o zoom da câmera.
 */
function label(n: number, px: number): Label {
  if (px !== labelPx) {
    labelCache.clear();
    labelPx = px;
  }
  let l = labelCache.get(n);
  if (!l) {
    const text = String(n);
    const font = `${px}px monospace`;
    const c = document.createElement('canvas');
    const g = c.getContext('2d')!;
    g.font = font;
    const m = g.measureText(text);
    const asc = Math.ceil(m.actualBoundingBoxAscent || px) + 1;
    const desc = Math.ceil(m.actualBoundingBoxDescent || 0) + 1;
    c.width = Math.max(1, Math.ceil(m.width) + 2);
    c.height = asc + desc;
    g.font = font; // redimensionar zera o estado do contexto
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.fillText(text, 0, asc);
    l = { c, base: asc };
    labelCache.set(n, l);
  }
  return l;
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
  ctx.setLineDash(GEM_DASH);
  for (const pl of match.players) {
    const cx = match.islandX(pl.index);
    ctx.beginPath(); ctx.moveTo(toX(cx - half), sy); ctx.lineTo(toX(cx + half), sy); ctx.stroke();
  }
  ctx.setLineDash(NO_DASH);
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
  ctx.globalAlpha = 0.25 + 0.1 * Math.sin(time * 3);
  ctx.fillStyle = '#c878ff';
  ctx.beginPath(); ctx.arc(gx, gy, r * 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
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
