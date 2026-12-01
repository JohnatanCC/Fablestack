import './style.css';
import { DEFAULTS, loadParams, saveParams, SLIDERS, ParamKey } from './config';
import { CHANNEL_TIME, Match, type MatchConfig } from './match';
import { Sfx, type PlayOpts } from './audio/sfx';
import { cuesFor, panForIsland } from './audio/sfxMap';
import type { SfxName } from './audio/recipes';
import { RaceBar } from './racebar';
import { HumanController } from './controllers';
import { AIController } from './ai/aiController';
import { cameraTarget, type Cam } from './camera';
import { Controls } from './input';
import { isRace, render, View } from './render';
import { FloatTexts, isPerfect, PERFECT_DELAY, RecordTracker } from './feedback';
import type { Body } from 'planck';
import { Effects, hexToRgb } from './effects';
import { Music, nearGem, survivalIntense } from './music';
import { blinkAlpha, endText, SurvivalHud } from './survivalHud';
import { badgeHeight, CAST_ANIM, KnightState, swordTip } from './knight';
import { Beams, beamKind } from './beam';
import { CAST_WINDUP } from './board';
import { ARCANE_COLOR, ELEMENT_COLOR, ELEMENT_NAME, Element } from './spells';
import { ARCANE_CURSE_NAME, CURSE_COLOR, CURSE_NAME } from './curses';
import { AdaptiveScale, baseDpr } from './quality';
import { Lobby, loadChoice, saveChoice } from './lobby';

const params = loadParams();
const controls = new Controls();
const lobbyRoot = document.getElementById('lobby')!;
const match = new Match(params, loadChoice(localStorage), new HumanController(controls),
  (_i, d) => new AIController(d));
const fx = new Effects(params);
fx.theme = match.theme;
// depuração: expõe a partida no console (só em desenvolvimento)
if (import.meta.env.DEV) (window as any).match = match;

/** câmera solo (só a torre do jogador) ou global; só o Treino força a visão solo */
const isSolo = () => view.solo || match.mode === 'training';
const aspect = () => innerWidth / Math.max(1, innerHeight);

const view: View = {
  cam: { x: 0, y: params.viewHeight * 0.3, viewHeight: params.viewHeight },
  debug: false,
  time: 0,
  knights: [],
  texts: new FloatTexts(),
  beams: new Beams(),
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

// ---------- efeitos sonoros ----------
const sfx = new Sfx();
/** volume relativo das IAs na visão global */
const AI_GAIN = 0.35;
/** contador de depuração das chamadas a play (exposto em window.sfxStats) */
const sfxStats = { plays: 0, byName: {} as Partial<Record<SfxName, number>>, loops: new Set<string>() };
function playSfx(name: SfxName, o: PlayOpts) {
  sfxStats.plays++;
  sfxStats.byName[name] = (sfxStats.byName[name] ?? 0) + 1;
  sfx.play(name, o);
}
/** sons contínuos que o jogo quer ligados agora (chave → som); sfxStats.loops = os ligados */
type LoopWant = { name: SfxName; o: PlayOpts; param?: number };
function syncLoops(want: Map<string, LoopWant>) {
  for (const k of sfxStats.loops) {
    if (!want.has(k)) { sfx.stopLoop(k); sfxStats.loops.delete(k); }
  }
  for (const [k, w] of want) {
    sfx.startLoop(w.name, k, w.o); // não faz nada se já toca (ou antes do desbloqueio / no mudo)
    sfxStats.loops.add(k);
    if (w.param !== undefined) sfx.setLoopParam(k, w.param);
  }
}
/** silencia tudo na hora (pausa, reinício, aba escondida, fim de partida) */
function stopSfx() {
  sfxStats.loops.clear();
  sfx.stopAll();
}
// o AudioContext é criado no primeiro gesto e retomado em cada gesto enquanto não estiver tocando.
// No celular o toque só conta como ativação no fim (pointerup/touchend; os botões de toque chamam
// preventDefault e não geram click), então tenta em todos.
for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, () => sfx.unlock());

// ---------- textos flutuantes: "Perfeito!" e "Novo recorde!" (só o humano) ----------
const pendingPerfect: { body: Body; at: number }[] = [];
const records = new RecordTracker();
let seenRelease = 0;
function trackFeedback() {
  if (halted() || match.state !== 'playing') return;
  const board = match.human.board;
  const ox = match.islandX(match.human.index);
  if (board.releaseSeq < seenRelease) seenRelease = board.releaseSeq;
  if (board.releaseSeq > seenRelease) {
    seenRelease = board.releaseSeq;
    const b = board.lastReleased; // não o último de placedOrder: a Água o troca por blocos
    if (b && board.placed.has(b)) pendingPerfect.push({ body: b, at: view.time });
  }
  for (let i = pendingPerfect.length - 1; i >= 0; i--) {
    const pp = pendingPerfect[i];
    if (!board.placed.has(pp.body)) { pendingPerfect.splice(i, 1); continue; } // perdida ou desfeita
    if (view.time - pp.at < PERFECT_DELAY) continue;
    pendingPerfect.splice(i, 1);
    if (isPerfect(board, pp.body)) {
      const pos = pp.body.getPosition();
      view.texts.add('Perfeito!', ox + pos.x, pos.y + 2, '#ffe27a');
      playSfx('spellReady', { priority: 2, arcane: true });
    }
  }
  if (records.update(board.bestHeight)) view.texts.add('Novo recorde!', ox, board.towerTop + 4, '#9dffb0', 1.8);
}

function restartMatch(cfg?: MatchConfig) {
  stopSfx();
  match.restart(cfg);
  music.restart();
  musicIntense = false;
  fx.clear();
  fx.theme = match.theme;
  view.texts.clear();
  pendingPerfect.length = 0;
  records.reset();
  seenRelease = match.human.board.releaseSeq;
  view.knights = [];
  view.beams.clear();
  syncKnights();
}

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const low = document.createElement('canvas');
const lowCtx = low.getContext('2d')!;
let pixelMode = false;
let paused = false;
/** partida parada: pausa ou lobby aberto (nada roda por trás do menu) */
const halted = () => paused || lobby.isOpen;

const $ = (id: string) => document.getElementById(id)!;

/** escala adaptativa da resolução (só no modo normal; o modo pixel tem resolução fixa) */
const quality = new AdaptiveScale();

/**
 * Tamanho do backing store: razão de pixels do aparelho limitada a ~2,1 M pixels, vezes a escala
 * adaptativa. O mundo é desenhado em função de canvas.width/height e o CSS estica o canvas para a
 * janela inteira, então a conversão mundo→tela e o ícone de magia (em px CSS) não dependem disso.
 */
function resize() {
  const scale = pixelMode ? 1 : quality.scale;
  const dpr = baseDpr(innerWidth, innerHeight, devicePixelRatio) * scale;
  const w = Math.max(1, Math.round(innerWidth * dpr));
  const h = Math.max(1, Math.round(innerHeight * dpr));
  // só redimensiona se mudou (redimensionar zera o canvas e o estado do contexto)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  // resolução baixa fixa de 270 linhas no modo pixel
  const lw = Math.round(270 * (innerWidth / innerHeight));
  if (low.height !== 270 || low.width !== lw) {
    low.height = 270;
    low.width = lw;
  }
  quality.resetWindow();
}
addEventListener('resize', resize);
resize();
// aba escondida/visível: os quadros de recuperação não entram na medição da escala adaptativa
// e os sons contínuos param ao esconder a aba (voltam sozinhos no próximo quadro, se a causa continuar)
document.addEventListener('visibilitychange', () => {
  quality.interrupt();
  if (document.hidden) stopSfx();
});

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
const survivalHud = new SurvivalHud($('survival-hud'));
const syncSoloButton = () => { toggleBtn('b-solo', view.solo); };
const toggleSolo = () => { view.solo = !view.solo; syncSoloButton(); };
$('b-solo').onclick = toggleSolo;
addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleSolo(); });
const syncMusicButton = () => { $('b-music').textContent = music.muted ? 'Música: desligada' : 'Música: ligada'; };
const toggleMusic = () => { music.toggleMute(); syncMusicButton(); };
$('b-music').onclick = toggleMusic;
addEventListener('keydown', (e) => { if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleMusic(); });
syncMusicButton();
syncSoloButton();
// efeitos: volume e mudo próprios (persistidos pelo Sfx; "Valores padrão" não mexe neles)
const sfxVol = $('sfx-vol') as HTMLInputElement;
const syncSfxControls = () => {
  sfxVol.value = String(sfx.volume);
  $('sfx-vol-val').textContent = sfx.volume.toFixed(2);
  $('b-sfx').textContent = sfx.muted ? 'Efeitos: desligados' : 'Efeitos: ligados';
};
sfxVol.addEventListener('input', () => {
  sfx.volume = Number(sfxVol.value);
  $('sfx-vol-val').textContent = sfx.volume.toFixed(2);
});
$('b-sfx').onclick = () => { sfx.muted = !sfx.muted; syncSfxControls(); };
syncSfxControls();
// clique nos botões do painel (depois dos handlers, para o stopAll do reiniciar não cortá-lo)
document.querySelectorAll<HTMLElement>('#panel button:not(#b-menu), #panel-toggle').forEach((btn) =>
  btn.addEventListener('click', () => setTimeout(() => playSfx('click', { priority: 2 }), 0)));

// lobby: "Jogar" lembra a escolha, reinicia a partida e fecha (o toque libera o áudio)
const lobby = new Lobby(lobbyRoot, (choice) => {
  saveChoice(localStorage, choice);
  paused = false;
  toggleBtn('b-pause', false, 'Pausar');
  restartMatch(choice);
  lobby.close();
  sfx.unlock();
});
const openMenu = () => {
  paused = false;
  toggleBtn('b-pause', false, 'Pausar');
  stopSfx();
  music.stop();
  lobby.open();
};
lobby.open(); // o jogo abre no lobby: nenhuma partida roda antes do "Jogar"
$('b-menu').onclick = () => { $('panel').classList.add('hidden'); openMenu(); };
// fim de partida
$('end-again').onclick = () => restartMatch();
$('end-menu').onclick = openMenu;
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
$('b-stress').onclick = () => {
  const b = match.human.board;
  b.reset();
  b.stressTower();
  pendingPerfect.length = 0;
  records.reset();
  seenRelease = b.releaseSeq;
};
$('b-pause').onclick = () => {
  paused = !paused;
  if (paused) stopSfx();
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
  // ao sair do modo pixel o contexto principal volta a suavizar imagens
  if (!pixelMode) ctx.imageSmoothingEnabled = true;
  resize();
};
$('b-defaults').onclick = () => {
  Object.assign(params, DEFAULTS);
  saveParams(params);
  for (const pl of match.players) {
    pl.board.buildIsland();
    pl.board.applyParams();
  }
  buildPanel();
  syncSoloButton();
  restartMatch();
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

/** som de um evento da partida: o humano no centro, as IAs mais baixas e pela ilha (nada na visão solo) */
function matchSfx(name: SfxName, pl: Match['players'][number]) {
  if (match.state !== 'playing') return;
  if (pl.human) playSfx(name, { intensity: 1, pan: 0, priority: 2 });
  else if (!isSolo()) playSfx(name, { intensity: 1, gain: AI_GAIN, pan: panForIsland(pl.index, match.players.length), priority: 1 });
}

/** Único consumidor de match.events: vitória/derrota (efeito visual + jingle). */
function handleMatchEvents() {
  for (const ev of match.events) {
    if (ev.type === 'victory') {
      const w = match.players[ev.winner];
      if (w) {
        fx.victory(
          params.gemHeight + 3.4,
          { x: match.islandX(w.index), top: w.board.towerTop },
          match.players.filter((pl) => pl !== w).map((pl) => ({ x: match.islandX(pl.index), top: pl.board.towerTop })),
        );
      }
    } else if (ev.type === 'lifeLost' || ev.type === 'lifeGained') {
      const pl = match.players[ev.player];
      const lost = ev.type === 'lifeLost';
      view.texts.add(lost ? '-1 ♥' : '+1 ♥', match.islandX(pl.index), Math.max(pl.board.towerTop, 0) + 3, lost ? '#ff5a5a' : '#7dff9a', 1.2);
      // o som de vida ganha já vem do cast do feitiço (sfxMap)
      if (lost) matchSfx('lifeLost', pl);
    } else if (ev.type === 'countdown') {
      matchSfx('countdownTick', match.players[ev.player]);
    } else if (ev.type === 'ended') {
      stopSfx();
      const won = ev.result.winner !== null && !!match.players[ev.result.winner]?.human;
      playSfx(won ? 'victory' : 'defeat', { priority: 3 });
    }
  }
  match.events.length = 0;
}

/**
 * Sons por quadro fora de board.events: vitória/derrota, mover/girar do humano e os sons contínuos
 * (acelerar a queda, canalização, tempestade, terremoto). Fora do jogo (pausa ou fim) nada contínuo toca.
 */
function updateSfx(pulses: { moved: boolean; rotated: boolean; softDrop: boolean }, live: boolean, solo: boolean) {
  const want = new Map<string, LoopWant>();
  if (live) {
    const hb = match.human.board;
    if (hb.active) {
      if (pulses.moved) playSfx('move', { priority: 2 });
      if (pulses.rotated) playSfx('rotate', { priority: 2 });
      if (pulses.softDrop) want.set('softDrop', { name: 'softDrop', o: { priority: 2 } });
    }
    const n = match.players.length;
    for (const pl of match.players) {
      if (!pl.human && solo) continue; // visão solo: só o que é seu
      const i = pl.index;
      const o: PlayOpts = pl.human
        ? { intensity: 1, pan: 0, priority: 2 }
        : { intensity: 1, gain: AI_GAIN, pan: panForIsland(i, n), priority: 1 };
      if (pl.channel > 0) want.set(`channel-${i}`, { name: 'channel', o, param: pl.channel / CHANNEL_TIME });
      if (pl.board.curses.stormTime > 0) want.set(`storm-${i}`, { name: 'curseStorm', o });
      if (pl.board.curses.quakeTime > 0) want.set(`quake-${i}`, { name: 'curseQuake', o });
    }
  }
  syncLoops(want);
}

// ---------- laço principal ----------
const DT = 1 / 60;
let acc = 0;
let last = performance.now();
let fpsT = 0;
let fpsN = 0;

/** suavização exponencial de um valor em direção ao alvo */
const approach = (v: number, target: number, k: number) => v + (target - v) * k;

function frame(now: number) {
  const gapMs = now - last;
  const elapsed = Math.min(0.1, gapMs / 1000);
  last = now;
  // escala adaptativa: usa o intervalo deste quadro e o trabalho de JS do quadro anterior
  if (!pixelMode && quality.sample(gapMs, lastWorkMs)) resize();

  if (!halted()) {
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
  if (halted() || match.state !== 'playing') controls.poll(0);
  const pulses = controls.takePulses();
  const live = !halted() && match.state === 'playing' && !document.hidden;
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
  const dtv = halted() ? 0 : elapsed * params.timeScale;
  const solo = isSolo();
  const nPlayers = match.players.length;
  view.time += dtv;
  view.beams.update(dtv);
  for (const pl of match.players) {
    const i = pl.index;
    const kn = view.knights[i];
    kn.t += dtv;
    kn.castT = Math.max(0, kn.castT - dtv);
    kn.x = knightX(i);
    kn.y += (knightY(i) - kn.y) * (1 - Math.exp(-elapsed * 2));
    const st = match.survival?.states[i];
    kn.grey = !!st?.eliminated;
    kn.alpha = st ? blinkAlpha(st.invuln, view.time) : 1;
    // as magias saem da ponta da espada (coordenadas locais do tabuleiro)
    const tip = swordTip(kn);
    pl.board.spells.origin = { x: tip.x - match.islandX(i), y: tip.y };

    const ox = match.islandX(i);
    if (dtv > 0 && match.state === 'playing') {
      if (kn.castT > 0 && kn.castKind && CAST_ANIM - kn.castT < CAST_WINDUP) view.beams.charge(tip.x, tip.y, kn.castKind, dtv);
      const act = pl.board.active;
      if (act?.enchant) {
        const bp = act.body.getPosition();
        fx.sparkle(bp.x + ox, bp.y, hexToRgb(ELEMENT_COLOR[act.enchant]), dtv);
      }
      if (isRace(match) && pl.channel > 0) fx.channel(ox, pl.board.towerTop + 1.2, params.gemHeight + 3.4, pl.channel / CHANNEL_TIME, dtv);
    }
    // sons: o humano no centro, as IAs pela posição fixa da ilha (e mais baixas)
    const who = { human: pl.human, solo, pan: pl.human ? 0 : panForIsland(i, nPlayers) };
    const gain = pl.human ? 1 : AI_GAIN; // volume das IAs (só na visão global: na solo cuesFor já as cala)
    for (const ev of pl.board.events) {
      // depois do fim da partida a torre estilhaçada não faz mais barulho (os efeitos visuais continuam)
      if (match.state === 'playing') {
        for (const c of cuesFor(ev, who)) {
          // terremoto e tempestade tocam como sons contínuos (abaixo) enquanto a maldição dura
          if (c.name === 'curseQuake' || c.name === 'curseStorm') continue;
          playSfx(c.name, { intensity: c.intensity, gain, pan: c.pan, priority: c.priority, arcane: c.arcane });
        }
      }
      if (ev.type === 'castStart') {
        // começa a animação de lançar; o feixe dispara quando a regra aplica a magia (CAST_WINDUP)
        const curse = ev.kind === 'curse';
        kn.castT = CAST_ANIM;
        kn.castKind = beamKind(ev.element, ev.arcane, curse);
        kn.castColor = curse ? CURSE_COLOR : ev.arcane ? ARCANE_COLOR : ELEMENT_COLOR[ev.element];
      } else if (ev.type === 'castCancel') {
        // lançamento descartado antes do disparo: guarda a arma, sem recuo nem feixe
        kn.castT = 0;
      } else if (ev.type === 'cast') {
        // feitiço aplicado: feixe da ponta da arma até o alvo (sem alvo: topo da própria torre)
        const to = ev.target ? { x: ev.target.x + ox, y: ev.target.y } : { x: ox, y: pl.board.towerTop + 1 };
        view.beams.add({ x0: tip.x, y0: tip.y, x1: to.x, y1: to.y, kind: beamKind(ev.spell.element, ev.spell.arcane, false) });
      } else if (ev.type === 'curseCast') {
        // maldição chegou nesta torre: feixe da arma de quem lançou (bloqueada: até a bolha)
        const src = view.knights[ev.from ?? i] ?? kn;
        const from = swordTip(src);
        const to = ev.blocked || !ev.target
          ? { x: ox, y: ev.blocked ? pl.board.towerTop / 2 : pl.board.towerTop + 1 }
          : { x: ev.target.x + ox, y: ev.target.y };
        view.beams.add({ x0: from.x, y0: from.y, x1: to.x, y1: to.y, kind: 'curse' });
      }
      fx.handle(ev, ox, pl.human ? 1 : view.solo ? 0 : 0.3);
    }
    pl.board.events.length = 0;
  }
  handleMatchEvents();
  updateSfx(pulses, live, solo);
  trackFeedback();
  view.texts.update(dtv);
  fx.update(halted() ? 0 : elapsed * params.timeScale);

  // música: frenética quando alguém está perto da Gema (só na corrida, durante a partida)
  if (match.mode === 'race' && match.state === 'playing') {
    musicIntense = nearGem(match.players.map((pl) => pl.board.towerTop), match.players.some((pl) => pl.channel > 0), params.gemHeight, musicIntense);
  } else if (match.survival && match.state === 'playing') {
    musicIntense = survivalIntense(match.survival.timeLeft, match.survival.states[0].lives);
  } else musicIntense = false;
  // com o lobby aberto a música já foi parada: não recalcula nem religa a faixa frenética
  if (!lobby.isOpen) music.setIntense(musicIntense);
  music.update(elapsed);

  if (pixelMode) {
    render(lowCtx, low.width, low.height, match, view, fx);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(low, 0, 0, canvas.width, canvas.height);
  } else {
    render(ctx, canvas.width, canvas.height, match, view, fx);
  }

  fpsN++;
  fpsT += elapsed;
  updateBadge(now);
  raceBar.update(match, params.gemHeight);
  if (now - hudAt >= HUD_INTERVAL_MS) {
    hudAt = now;
    survivalHud.update(match);
    updateHud();
  }
  lastWorkMs = performance.now() - now;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- HUD e textos (no máx. 10× por segundo, só escreve o que mudou) ----------
const HUD_INTERVAL_MS = 100;
let hudAt = -Infinity;
let lastWorkMs = 0;
const textCache = new Map<string, string>();
function setText(id: string, value: string) {
  if (textCache.get(id) === value) return;
  textCache.set(id, value);
  $(id).textContent = value;
}
const styleCache = new Map<string, string>();
/** muda uma propriedade de estilo só quando o valor muda */
function setStyle(el: HTMLElement, prop: string, value: string) {
  const k = el.id + '|' + prop;
  if (styleCache.get(k) === value) return;
  styleCache.set(k, value);
  el.style.setProperty(prop, value);
}

let endShown = false;
function updateHud() {
  const ended = match.state === 'ended' && match.result !== null;
  if (ended !== endShown) {
    endShown = ended;
    $('end-screen').classList.toggle('hidden', !ended);
  }
  if (ended) {
    const t = endText(match.result!, match);
    setText('end-title', t.title);
    setText('end-sub', t.sub);
  }

  // HUD (tabuleiro do jogador humano)
  const game = match.human.board;
  setText('h-height', game.towerTop.toFixed(1));
  setText('h-best', game.bestHeight.toFixed(1));
  setText('h-placed', String(game.placedCount));
  setText('h-lost', String(game.lost));
  setText('h-next', game.next.label);
  setText('h-impact', game.lastImpact.toFixed(1));
  const st = Math.min(game.stableTime, 3);
  // barra de estabilidade por transform (sem layout)
  setStyle($('h-stable'), 'transform', `scaleX(${(st / 3).toFixed(3)})`);
  setText('h-stable-s', `${game.stableTime.toFixed(1)}s`);
  const sp = game.spells;
  setText('h-spell',
    (sp.slot ? `${ELEMENT_NAME[sp.slot.element]}${sp.slot.arcane ? ' arcano' : ''} pronto (J)`
      : game.curses.slot ? '—' : 'nenhum') +
    ` · troca em ${Math.ceil(params.spellInterval - match.magicCharge)}s → ${match.nextIsCurse ? 'maldição' : `feitiço ${match.spellsSinceCurse + 1}/3`}` +
    (sp.bubbleTime > 0 ? ` · bolha ${Math.ceil(sp.bubbleTime)}s` : '') +
    (sp.queued ? ` · próximas ${sp.queued.count}: ${ELEMENT_NAME[sp.queued.element]}` : ''));
  const cu = game.curses;
  const active: string[] = [];
  if (cu.quakeTime > 0) active.push(`terremoto ${cu.quakeTime.toFixed(1)}s`);
  if (cu.cloudTime > 0) active.push(`nuvem ${cu.cloudTime.toFixed(1)}s`);
  if (cu.weedTime > 0) active.push(`erva ${cu.weedTime.toFixed(1)}s`);
  if (cu.stormTime > 0) active.push(`tempestade ${cu.stormTime.toFixed(1)}s`);
  if (cu.soapQueued > 0 || game.active?.soap) active.push(`sabão (+${cu.soapQueued})`);
  setText('h-curse',
    (cu.slot ? `${cu.slot.arcane ? ARCANE_CURSE_NAME[cu.slot.element] : CURSE_NAME[cu.slot.element]} pronta (J)` : '—') +
    (active.length ? ' · ' + active.join(' · ') : ''));
  if (fpsT > 0.5) {
    const bodies = match.players.reduce((n, pl) => n + pl.board.placed.size, 0);
    const res = pixelMode ? '' : ` · ${canvas.width}×${canvas.height}`;
    setText('h-fps', `${Math.round(fpsN / fpsT)} fps${res} · ${bodies} corpos · ${game.stickPoints.length} pontos de aderência`);
    fpsN = 0;
    fpsT = 0;
  }
}

// ---------- ícone de magia sobre a cabeça do cavaleiro do jogador ----------
let badgeKey = '';
let curseKey = '';
let ringAt = -Infinity;
function updateBadge(now: number) {
  const game = match.human.board;
  const badge = $('spell-badge');
  const k = view.knights[match.human.index];
  const cam = view.cam;
  const ppuCss = innerHeight / cam.viewHeight;
  const sx = innerWidth / 2 + (k.x - cam.x + fx.shakeX) * ppuCss;
  const sy = innerHeight / 2 - (k.y + badgeHeight(k) + fx.shakeY - cam.y) * ppuCss;
  // posição só por transform, e só quando muda (arredondada a 0,1 px)
  const pos = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%)`;
  setStyle(badge, 'transform', pos);
  const s = game.spells.slot;
  const key = s ? `${s.element}:${s.arcane}` : 'charging';
  if (key !== badgeKey) {
    badgeKey = key;
    badge.className = s ? `ready${s.arcane ? ' arcane' : ''}` : 'charging';
    $('spell-icon').className = s ? `ic ic-${s.element}` : 'ic';
    badge.title = s ? `${ELEMENT_NAME[s.element]}${s.arcane ? ' arcano' : ''} — aperte J` : '';
  }
  // anel de carga (conic-gradient repinta o ícone): no máx. 10× por segundo, em graus inteiros
  const cb = $('curse-badge');
  if (now - ringAt >= HUD_INTERVAL_MS) {
    ringAt = now;
    const ring = `${Math.round(match.magicRatio * 360)}deg`;
    setStyle(badge, '--p', ring);
    setStyle(cb, '--p', ring);
  }

  // um ícone só: quando a magia guardada é maldição, o ícone de maldição toma o lugar
  setStyle(cb, 'transform', pos);
  // o ícone escondido também pausa suas animações (--run é lido pelo CSS)
  const curse = !!game.curses.slot;
  setStyle(badge, 'visibility', curse ? 'hidden' : 'visible');
  setStyle(badge, '--run', curse ? 'paused' : 'running');
  setStyle(cb, 'visibility', curse ? 'visible' : 'hidden');
  setStyle(cb, '--run', curse ? 'running' : 'paused');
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
Object.assign(window as unknown as Record<string, unknown>, { fx, view, music, quality, sfx, sfxStats });
