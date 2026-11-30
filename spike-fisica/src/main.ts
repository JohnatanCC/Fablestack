import './style.css';
import { DEFAULTS, loadParams, saveParams, SLIDERS, ParamKey } from './config';
import { Match, type Animal, type MatchConfig } from './match';
import { RaceBar } from './racebar';
import { HumanController, type Difficulty } from './controllers';
import { AIController } from './ai/aiController';
import { cameraTarget, type Cam } from './camera';
import { Controls } from './input';
import { isRace, render, View } from './render';
import { Effects } from './effects';
import { Music, nearGem } from './music';
import { CAST_TIME, KnightState, swordTip } from './knight';
import { ARCANE_COLOR, ELEMENT_COLOR, ELEMENT_NAME, Element } from './spells';
import { ARCANE_CURSE_NAME, CURSE_COLOR, CURSE_NAME } from './curses';

const params = loadParams();
const controls = new Controls();
/** modo e nº de IAs vêm dos parâmetros salvos (botões do painel) */
const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
const DIFFICULTY_LABELS = ['Fácil', 'Normal', 'Difícil'];
const difficultyIndex = () => Math.min(2, Math.max(0, Math.round(params.aiDifficulty)));
const configFromParams = (): MatchConfig => ({
  mode: params.raceMode ? 'race' : 'training',
  aiCount: Math.min(3, Math.max(1, Math.round(params.aiCount))) as 1 | 2 | 3,
  difficulty: DIFFICULTIES[difficultyIndex()],
});
const match = new Match(params, configFromParams(), new HumanController(controls),
  (_i, d) => new AIController(d));
const fx = new Effects(params);

/** câmera solo (só a torre do jogador) ou global; o Treino é sempre solo */
const isSolo = () => view.solo || !isRace(match);
const aspect = () => innerWidth / Math.max(1, innerHeight);

const view: View = {
  cam: { x: 0, y: params.viewHeight * 0.3, viewHeight: params.viewHeight },
  debug: false,
  time: 0,
  knights: [],
  solo: matchMedia('(pointer: coarse)').matches, // celular começa na visão solo
};
Object.assign(view.cam, cameraTarget(match, aspect(), isSolo(), params));
// alvo suavizado (primeiro estágio da suavização da câmera)
const camTarget: Cam = { ...view.cam };

/** X do cavaleiro: ao lado esquerdo da ilha do jogador */
const knightX = (i: number) => match.islandX(i) - (params.islandWidth / 2 + 3.2);
/** altura em que o cavaleiro flutua: um pouco acima do topo da própria torre */
function knightY(i: number) {
  const vh = params.viewHeight;
  return Math.max(vh * 0.3, match.players[i].board.towerTop + vh * 0.1) + vh * 0.04;
}

/** um cavaleiro por jogador (refeito quando a partida muda de jogadores) */
function syncKnights() {
  const ok = view.knights.length === match.players.length &&
    match.players.every((pl, i) => view.knights[i].animal === pl.animal);
  if (ok) return;
  view.knights = match.players.map((pl, i): KnightState => ({
    x: knightX(i), y: knightY(i), t: i * 1.3, castT: 0, castColor: '#fff', facing: 1, animal: pl.animal,
  }));
}
syncKnights();

// trilha: calma em loop, frenética perto da Gema
const music = new Music(`${import.meta.env.BASE_URL}audio/corrida.mp3`, `${import.meta.env.BASE_URL}audio/corrida-frenetico.mp3`);
let musicIntense = false;

function restartMatch(cfg?: MatchConfig) {
  match.restart(cfg);
  music.restart();
  musicIntense = false;
  fx.clear();
  view.knights = [];
  syncKnights();
}

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const low = document.createElement('canvas');
const lowCtx = low.getContext('2d')!;
let pixelMode = false;
let paused = false;

const $ = (id: string) => document.getElementById(id)!;

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  // resolução baixa fixa de 270 linhas no modo pixel
  low.height = 270;
  low.width = Math.round(270 * (innerWidth / innerHeight));
}
addEventListener('resize', resize);
resize();

// ---------- painel ----------
function buildPanel() {
  const root = $('sliders');
  root.innerHTML = '';
  let group = '';
  for (const s of SLIDERS) {
    if (s.group !== group) {
      group = s.group;
      const h = document.createElement('h4');
      h.textContent = group;
      root.appendChild(h);
    }
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<label>${s.label}<span>${params[s.key]}</span></label>
      <input type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${params[s.key]}">`;
    const input = row.querySelector('input')!;
    const out = row.querySelector('span')!;
    input.addEventListener('input', () => {
      setParam(s.key, Number(input.value));
      out.textContent = input.value;
    });
    root.appendChild(row);
  }
}

function setParam(key: ParamKey, value: number) {
  params[key] = value;
  saveParams(params);
  for (const pl of match.players) {
    if (key === 'islandWidth') pl.board.buildIsland();
    pl.board.applyParams();
  }
  if (key === 'gemHeight' && match.mode === 'race') restartMatch();
}

function toggleBtn(id: string, on: boolean, label?: string) {
  const el = $(id);
  el.classList.toggle('on', on);
  if (label) el.textContent = label;
}

buildPanel();
document.querySelectorAll<HTMLElement>('#panel button').forEach((btn) =>
  btn.addEventListener('click', (e) => (e.currentTarget as HTMLElement).blur()));
$('panel-toggle').onclick = () => $('panel').classList.toggle('hidden');
$('b-reset').onclick = () => restartMatch();
const raceBar = new RaceBar($('racebar'));
const syncRaceButtons = () => {
  $('b-mode').textContent = `Modo: ${params.raceMode ? 'Corrida' : 'Treino'}`;
  $('b-ais').textContent = `IAs: ${params.aiCount}`;
  ($('b-ais') as HTMLButtonElement).disabled = !params.raceMode;
  $('b-diff').textContent = `Dificuldade: ${DIFFICULTY_LABELS[difficultyIndex()]}`;
  ($('b-diff') as HTMLButtonElement).disabled = !params.raceMode;
  toggleBtn('b-solo', view.solo);
};
$('b-mode').onclick = () => {
  params.raceMode = params.raceMode ? 0 : 1;
  saveParams(params);
  syncRaceButtons();
  restartMatch(configFromParams());
};
$('b-ais').onclick = () => {
  params.aiCount = (params.aiCount % 3) + 1;
  saveParams(params);
  syncRaceButtons();
  restartMatch(configFromParams());
};
$('b-diff').onclick = () => {
  params.aiDifficulty = (difficultyIndex() + 1) % 3;
  saveParams(params);
  syncRaceButtons();
  restartMatch(configFromParams());
};
const toggleSolo = () => { view.solo = !view.solo; syncRaceButtons(); };
$('b-solo').onclick = toggleSolo;
addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleSolo(); });
const syncMusicButton = () => { $('b-music').textContent = music.muted ? 'Música: desligada' : 'Música: ligada'; };
const toggleMusic = () => { music.toggleMute(); syncMusicButton(); };
$('b-music').onclick = toggleMusic;
addEventListener('keydown', (e) => { if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleMusic(); });
syncMusicButton();
syncRaceButtons();

// fim de partida
const ANIMAL_PT: Record<Animal, string> = { cat: 'gato', fox: 'raposa', rabbit: 'coelho', bear: 'urso' };
$('end-again').onclick = () => restartMatch();
document.querySelectorAll<HTMLElement>('[data-spell]').forEach((el) => {
  el.onclick = () => {
    const [element, arc] = el.dataset.spell!.split(':');
    match.human.board.spells.grant({ element: element as Element, arcane: arc === 'arcano' });
  };
});
document.querySelectorAll<HTMLElement>('[data-curse]').forEach((el) => {
  el.onclick = () => {
    const [element, arc] = el.dataset.curse!.split(':');
    match.human.board.curses.grant({ element: element as Element, arcane: arc === 'arcano' });
  };
});
for (const id of ['spell-badge', 'curse-badge']) {
  $(id).addEventListener('pointerdown', (e) => {
    e.preventDefault();
    match.human.board.castMagic();
  });
}
$('b-stress').onclick = () => { match.human.board.reset(); match.human.board.stressTower(); };
$('b-pause').onclick = () => {
  paused = !paused;
  toggleBtn('b-pause', paused, paused ? 'Continuar' : 'Pausar');
};
$('b-debug').onclick = () => {
  view.debug = !view.debug;
  toggleBtn('b-debug', view.debug);
};
$('b-pixel').onclick = () => {
  pixelMode = !pixelMode;
  canvas.classList.toggle('pixel', pixelMode);
  toggleBtn('b-pixel', pixelMode);
};
$('b-defaults').onclick = () => {
  Object.assign(params, DEFAULTS);
  saveParams(params);
  for (const pl of match.players) {
    pl.board.buildIsland();
    pl.board.applyParams();
  }
  buildPanel();
  syncRaceButtons();
  restartMatch(configFromParams());
};
$('b-copy').onclick = async () => {
  const text = JSON.stringify(params, null, 2);
  try {
    await navigator.clipboard.writeText(text);
    $('b-copy').textContent = 'Copiado!';
  } catch {
    prompt('Copie os valores:', text);
  }
  setTimeout(() => ($('b-copy').textContent = 'Copiar valores'), 1200);
};

// ---------- laço principal ----------
const DT = 1 / 60;
let acc = 0;
let last = performance.now();
let fpsT = 0;
let fpsN = 0;

/** suavização exponencial de um valor em direção ao alvo */
const approach = (v: number, target: number, k: number) => v + (target - v) * k;

function frame(now: number) {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;

  if (!paused) {
    acc += elapsed * params.timeScale;
    let steps = 0;
    while (acc >= DT && steps < 5) {
      // só o primeiro passo do quadro dá a vez de pensar: quadros de recuperação (vários passos)
      // não multiplicam o tempo de IA
      match.step(DT, { think: steps === 0 });
      acc -= DT;
      steps++;
    }
  }
  // fora do jogo (pausa ou fim de partida) ninguém lê o controle: descarta toques acumulados
  if (paused || match.state !== 'playing') controls.poll(0);
  syncKnights();

  // câmera global em dois estágios (o alvo também é suavizado): x, y e altura vista (zoom)
  const target = cameraTarget(match, aspect(), isSolo(), params);
  const rate = 1.2 / Math.max(0.05, params.cameraSmooth);
  const k1 = 1 - Math.exp(-rate * elapsed);
  const k2 = 1 - Math.exp(-elapsed / Math.max(0.05, params.cameraSmooth));
  const cam = view.cam;
  camTarget.x = approach(camTarget.x, target.x, k1);
  camTarget.y = approach(camTarget.y, target.y, k1);
  camTarget.viewHeight = approach(camTarget.viewHeight, target.viewHeight, k1);
  cam.x = approach(cam.x, camTarget.x, k2);
  cam.y = approach(cam.y, camTarget.y, k2);
  cam.viewHeight = approach(cam.viewHeight, camTarget.viewHeight, k2);

  // cavaleiros: flutuam ao lado da própria torre, um pouco acima do topo
  const dtv = paused ? 0 : elapsed * params.timeScale;
  view.time += dtv;
  for (const pl of match.players) {
    const i = pl.index;
    const kn = view.knights[i];
    kn.t += dtv;
    kn.castT = Math.max(0, kn.castT - dtv);
    kn.x = knightX(i);
    kn.y += (knightY(i) - kn.y) * (1 - Math.exp(-elapsed * 2));
    // as magias saem da ponta da espada (coordenadas locais do tabuleiro)
    const tip = swordTip(kn);
    pl.board.spells.origin = { x: tip.x - match.islandX(i), y: tip.y };

    const ox = match.islandX(i);
    for (const ev of pl.board.events) {
      if (ev.type === 'cast') {
        kn.castT = CAST_TIME;
        kn.castColor = ev.spell.arcane ? ARCANE_COLOR : ELEMENT_COLOR[ev.spell.element];
      } else if (ev.type === 'curseSent') {
        kn.castT = CAST_TIME;
        kn.castColor = CURSE_COLOR;
      }
      fx.handle(ev, ox, pl.human ? 1 : view.solo ? 0 : 0.3);
    }
    pl.board.events.length = 0;
  }
  fx.update(paused ? 0 : elapsed * params.timeScale);

  // música: frenética quando alguém está perto da Gema (só na corrida, durante a partida)
  if (match.mode === 'race' && match.state === 'playing') {
    musicIntense = nearGem(match.players.map((pl) => pl.board.towerTop), match.players.some((pl) => pl.channel > 0), params.gemHeight, musicIntense);
  } else musicIntense = false;
  music.setIntense(musicIntense);
  music.update(elapsed);

  if (pixelMode) {
    render(lowCtx, low.width, low.height, match, view, fx);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(low, 0, 0, canvas.width, canvas.height);
  } else {
    render(ctx, canvas.width, canvas.height, match, view, fx);
  }

  updateBadge();
  raceBar.update(match, params.gemHeight);
  const ended = match.state === 'ended' && match.winner !== null;
  $('end-screen').classList.toggle('hidden', !ended);
  if (ended) {
    const w = match.winner!;
    $('end-title').textContent = w.human ? 'Vitória!' : `Derrota — a ${ANIMAL_PT[w.animal]} canalizou a Gema`;
    $('end-sub').textContent = w.human ? 'Você canalizou a Gema' : '';
  }

  // HUD (tabuleiro do jogador humano)
  const game = match.human.board;
  $('h-height').textContent = game.towerTop.toFixed(1);
  $('h-best').textContent = game.bestHeight.toFixed(1);
  $('h-placed').textContent = String(game.placedCount);
  $('h-lost').textContent = String(game.lost);
  $('h-next').textContent = game.next.label;
  $('h-impact').textContent = game.lastImpact.toFixed(1);
  const st = Math.min(game.stableTime, 3);
  $('h-stable').style.width = `${(st / 3) * 100}%`;
  $('h-stable-s').textContent = `${game.stableTime.toFixed(1)}s`;
  const sp = game.spells;
  $('h-spell').textContent =
    (sp.slot ? `${ELEMENT_NAME[sp.slot.element]}${sp.slot.arcane ? ' arcano' : ''} pronto (J)`
      : game.curses.slot ? '—' : 'nenhum') +
    ` · troca em ${Math.ceil(params.spellInterval - match.magicCharge)}s → ${match.nextIsCurse ? 'maldição' : `feitiço ${match.spellsSinceCurse + 1}/3`}` +
    (sp.bubbleTime > 0 ? ` · bolha ${Math.ceil(sp.bubbleTime)}s` : '') +
    (sp.queued ? ` · próximas ${sp.queued.count}: ${ELEMENT_NAME[sp.queued.element]}` : '');
  const cu = game.curses;
  const active: string[] = [];
  if (cu.quakeTime > 0) active.push(`terremoto ${cu.quakeTime.toFixed(1)}s`);
  if (cu.cloudTime > 0) active.push(`nuvem ${cu.cloudTime.toFixed(1)}s`);
  if (cu.weedTime > 0) active.push(`erva ${cu.weedTime.toFixed(1)}s`);
  if (cu.stormTime > 0) active.push(`tempestade ${cu.stormTime.toFixed(1)}s`);
  if (cu.soapQueued > 0 || game.active?.soap) active.push(`sabão (+${cu.soapQueued})`);
  $('h-curse').textContent =
    (cu.slot ? `${cu.slot.arcane ? ARCANE_CURSE_NAME[cu.slot.element] : CURSE_NAME[cu.slot.element]} pronta (J)` : '—') +
    (active.length ? ' · ' + active.join(' · ') : '');
  fpsN++;
  fpsT += elapsed;
  if (fpsT > 0.5) {
    const bodies = match.players.reduce((n, pl) => n + pl.board.placed.size, 0);
    $('h-fps').textContent = `${Math.round(fpsN / fpsT)} fps · ${bodies} corpos · ${game.stickPoints.length} pontos de aderência`;
    fpsN = 0;
    fpsT = 0;
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- ícone de magia sobre a cabeça do cavaleiro do jogador ----------
let badgeKey = '';
let curseKey = '';
function updateBadge() {
  const game = match.human.board;
  const badge = $('spell-badge');
  const k = view.knights[match.human.index];
  const cam = view.cam;
  const ppuCss = innerHeight / cam.viewHeight;
  const sx = innerWidth / 2 + (k.x - cam.x + fx.shakeX) * ppuCss;
  const sy = innerHeight / 2 - (k.y + 2.75 + fx.shakeY - cam.y) * ppuCss;
  badge.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%)`;
  const s = game.spells.slot;
  const key = s ? `${s.element}:${s.arcane}` : 'charging';
  if (key !== badgeKey) {
    badgeKey = key;
    badge.className = s ? `ready${s.arcane ? ' arcane' : ''}` : 'charging';
    $('spell-icon').className = s ? `ic ic-${s.element}` : 'ic';
    badge.title = s ? `${ELEMENT_NAME[s.element]}${s.arcane ? ' arcano' : ''} — aperte J` : '';
  }
  badge.style.setProperty('--p', `${match.magicRatio * 360}deg`);

  // um ícone só: quando a magia guardada é maldição, o ícone de maldição toma o lugar
  const cb = $('curse-badge');
  cb.style.setProperty('--p', `${match.magicRatio * 360}deg`);
  cb.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%)`;
  badge.style.visibility = game.curses.slot ? 'hidden' : 'visible';
  cb.style.visibility = game.curses.slot ? 'visible' : 'hidden';
  const c = game.curses.slot;
  const ckey = c ? `${c.element}:${c.arcane}` : 'charging';
  if (ckey !== curseKey) {
    curseKey = ckey;
    cb.className = 'curse ' + (c ? `ready${c.arcane ? ' arcane' : ''}` : 'charging');
    $('curse-icon').className = c ? `ic ic-${c.element}` : 'ic';
    cb.title = c ? `Maldição: ${c.arcane ? ARCANE_CURSE_NAME[c.element] : CURSE_NAME[c.element]} — aperte J` : '';
  }
}

// expõe para depuração no console
Object.assign(window as unknown as Record<string, unknown>, { match, fx, view, music });
