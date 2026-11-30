import './style.css';
import { DEFAULTS, loadParams, saveParams, SLIDERS, ParamKey } from './config';
import { Board } from './board';
import { Controls } from './input';
import { render, View } from './render';
import { Effects } from './effects';
import { CAST_TIME, swordTip } from './knight';
import { ARCANE_COLOR, ELEMENT_COLOR, ELEMENT_NAME, Element } from './spells';
import { ARCANE_CURSE_NAME, CURSE_COLOR, CURSE_NAME } from './curses';

const params = loadParams();
const game = new Board(params);
const controls = new Controls();
const fx = new Effects(params);
const view: View = {
  camY: params.viewHeight * 0.3,
  debug: false,
  time: 0,
  knight: { x: -(params.islandWidth / 2 + 3.2), y: params.viewHeight * 0.45, t: 0, castT: 0, castColor: '#fff', facing: 1 },
};
let camTarget = view.camY;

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
  if (key === 'islandWidth') game.buildIsland();
  game.applyParams();
}

function toggleBtn(id: string, on: boolean, label?: string) {
  const el = $(id);
  el.classList.toggle('on', on);
  if (label) el.textContent = label;
}

buildPanel();
$('panel-toggle').onclick = () => $('panel').classList.toggle('hidden');
$('b-reset').onclick = () => { game.reset(); fx.clear(); };
document.querySelectorAll<HTMLElement>('[data-spell]').forEach((el) => {
  el.onclick = () => {
    const [element, arc] = el.dataset.spell!.split(':');
    game.spells.grant({ element: element as Element, arcane: arc === 'arcano' });
  };
});
document.querySelectorAll<HTMLElement>('[data-curse]').forEach((el) => {
  el.onclick = () => {
    const [element, arc] = el.dataset.curse!.split(':');
    game.curses.grant({ element: element as Element, arcane: arc === 'arcano' });
  };
});
for (const id of ['spell-badge', 'curse-badge']) {
  $(id).addEventListener('pointerdown', (e) => {
    e.preventDefault();
    game.castMagic();
  });
}
$('b-stress').onclick = () => { game.reset(); game.stressTower(); };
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
  game.buildIsland();
  game.applyParams();
  buildPanel();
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

function frame(now: number) {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;

  if (!paused) {
    acc += elapsed * params.timeScale;
    let steps = 0;
    while (acc >= DT && steps < 5) {
      game.step(DT, controls.poll(DT));
      acc -= DT;
      steps++;
    }
  } else {
    controls.poll(0);
  }

  // câmera segue o topo da torre suavemente
  // câmera suave em dois estágios (o alvo também é suavizado), sobe mais rápido do que desce
  const target = Math.max(params.viewHeight * 0.3, game.towerTop + params.viewHeight * 0.1);
  // desce na mesma velocidade que sobe (antes descia bem mais devagar e parecia "travada")
  const rate = 1.2 / Math.max(0.05, params.cameraSmooth);
  camTarget += (target - camTarget) * (1 - Math.exp(-rate * elapsed));
  view.camY += (camTarget - view.camY) * (1 - Math.exp(-elapsed / Math.max(0.05, params.cameraSmooth)));

  // cavaleiro: flutua ao lado da torre, um pouco acima do topo
  const k = view.knight;
  const dtv = paused ? 0 : elapsed * params.timeScale;
  view.time += dtv;
  k.t += dtv;
  k.castT = Math.max(0, k.castT - dtv);
  k.x = -(params.islandWidth / 2 + 3.2);
  const ky = view.camY + params.viewHeight * 0.04;
  k.y += (ky - k.y) * (1 - Math.exp(-elapsed * 2));
  game.spells.origin = swordTip(k);

  for (const ev of game.events) {
    if (ev.type === 'cast') {
      k.castT = CAST_TIME;
      k.castColor = ev.spell.arcane ? ARCANE_COLOR : ELEMENT_COLOR[ev.spell.element];
    } else if (ev.type === 'curseSent') {
      k.castT = CAST_TIME;
      k.castColor = CURSE_COLOR;
    }
    fx.handle(ev);
  }
  game.events.length = 0;
  fx.update(paused ? 0 : elapsed * params.timeScale);

  if (pixelMode) {
    render(lowCtx, low.width, low.height, game, view, fx);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(low, 0, 0, canvas.width, canvas.height);
  } else {
    render(ctx, canvas.width, canvas.height, game, view, fx);
  }

  updateBadge();

  // HUD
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
    // Task 5: ` · troca em ${Math.ceil(params.spellInterval - game.magicCharge)}s → ${game.nextIsCurse ? 'maldição' : `feitiço ${game.spellsSinceCurse + 1}/3`}` +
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
    (cu.slot ? `${cu.slot.arcane ? ARCANE_CURSE_NAME[cu.slot.element] : CURSE_NAME[cu.slot.element]} pronta (K)` : '—') +
    (active.length ? ' · ' + active.join(' · ') : '');
  fpsN++;
  fpsT += elapsed;
  if (fpsT > 0.5) {
    $('h-fps').textContent = `${Math.round(fpsN / fpsT)} fps · ${game.placed.size} corpos · ${game.stickPoints.length} pontos de aderência`;
    fpsN = 0;
    fpsT = 0;
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- ícone de magia sobre a cabeça do cavaleiro ----------
let badgeKey = '';
function updateBadge() {
  const badge = $('spell-badge');
  const k = view.knight;
  const ppuCss = innerHeight / params.viewHeight;
  const sx = innerWidth / 2 + (k.x + fx.shakeX) * ppuCss;
  const sy = innerHeight / 2 - (k.y + 2.75 + fx.shakeY - view.camY) * ppuCss;
  badge.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%)`;
  const s = game.spells.slot;
  const key = s ? `${s.element}:${s.arcane}` : 'charging';
  if (key !== badgeKey) {
    badgeKey = key;
    badge.className = s ? `ready${s.arcane ? ' arcane' : ''}` : 'charging';
    $('spell-icon').className = s ? `ic ic-${s.element}` : 'ic';
    badge.title = s ? `${ELEMENT_NAME[s.element]}${s.arcane ? ' arcano' : ''} — aperte J` : '';
  }
  badge.style.setProperty('--p', `${0 /* Task 5: magicRatio */ * 360}deg`);

  // um ícone só: quando a magia guardada é maldição, o ícone de maldição toma o lugar
  const cb = $('curse-badge');
  cb.style.setProperty('--p', `${0 /* Task 5: magicRatio */ * 360}deg`);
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
let curseKey = '';

// expõe para depuração no console
Object.assign(window as unknown as Record<string, unknown>, { game, fx, view });
