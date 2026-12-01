// Interface da Sobrevivência: relógio no topo, um cartão por jogador (cabeça, corações, peças)
// e os textos da tela de fim (que a Corrida também usa).

import { riderFor } from './sprites';
import { drawHead } from './knight';
import type { Animal, Match } from './match';
import type { MatchResult } from './modes/types';
import { MAX_LIVES } from './modes/survival';

const ANIMAL_PT: Record<Animal, string> = { cat: 'gato', fox: 'raposa', rabbit: 'coelho', bear: 'urso' };
const ARTIGO: Record<Animal, string> = { cat: 'o', fox: 'a', rabbit: 'o', bear: 'o' };
const HEAD = 34; // lado do canvas da cabeça (px CSS); o cartão do humano usa HEAD_ME
const HEAD_ME = 46;
const WARN_TIME = 10; // últimos segundos em que o relógio pisca

/** relógio m:ss, arredondando para cima (9,2 s → 0:10) */
export function formatClock(s: number): string {
  const t = Math.max(0, Math.ceil(s - 1e-9));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

/** corações cheios e vazios: 2 vidas → ♥♥♡ */
export function hearts(lives: number): string {
  const n = Math.max(0, Math.min(MAX_LIVES, lives));
  return '♥'.repeat(n) + '♡'.repeat(MAX_LIVES - n);
}

export function cardLine(standing: number, pile: number): string {
  return `${standing} de pé · ${pile} na pilha`;
}

/** título e motivo da tela de fim (Corrida e Sobrevivência) */
export function endText(result: MatchResult, match: Match): { title: string; sub: string } {
  const w = result.winner === null ? null : match.players[result.winner];
  if (match.mode === 'race') {
    if (!w) return { title: 'Empate!', sub: '' };
    return w.human
      ? { title: 'Vitória!', sub: 'Você canalizou a Gema' }
      : { title: `Derrota — a ${ANIMAL_PT[w.animal]} canalizou a Gema`, sub: '' };
  }
  const humanOut = match.survival?.states[0]?.eliminated ?? false;
  const detail = result.detail ? `: ${result.detail}` : '';
  if (w?.human) {
    switch (result.reason) {
      case 'pile': return { title: 'Vitória!', sub: 'Você terminou a pilha' };
      case 'time': return { title: 'Vitória!', sub: `Mais peças de pé${detail}` };
      case 'eliminated': return { title: 'Vitória!', sub: 'Mais peças de pé' };
      default: return { title: 'Vitória!', sub: 'Último de pé' };
    }
  }
  if (humanOut && result.reason === 'eliminated') return { title: 'Derrota', sub: 'Você perdeu as 3 vidas' };
  if (!w) {
    const sub = result.reason === 'pile' ? 'Terminaram a pilha juntos'
      : result.reason === 'time' ? `Mesmas peças de pé e vidas${detail}`
      : 'Ninguém ficou de pé';
    return { title: 'Empate!', sub };
  }
  const who = `${ARTIGO[w.animal]} ${ANIMAL_PT[w.animal]}`;
  switch (result.reason) {
    case 'pile': return { title: 'Derrota', sub: `${who} terminou a pilha` };
    case 'time': return { title: 'Derrota', sub: `${who} tinha mais peças de pé${detail}` };
    case 'eliminated': return { title: 'Derrota', sub: `${who} ficou com mais peças de pé` };
    default: return { title: 'Derrota', sub: `${who} foi ${ARTIGO[w.animal] === 'a' ? 'a última' : 'o último'} de pé` };
  }
}

interface Card {
  el: HTMLElement;
  hearts: HTMLElement;
  line: HTMLElement;
  lastHearts: string;
  lastLine: string;
  lastOut: boolean;
}

/** HUD da Sobrevivência: só escreve no DOM o que mudou (chamado no ritmo de 100 ms) */
export class SurvivalHud {
  private clock: HTMLElement;
  private cards: HTMLElement;
  private list: Card[] = [];
  private key = '';
  private visible: boolean | null = null;
  private lastClock = '';
  private warn = false;

  constructor(private root: HTMLElement) {
    this.clock = document.createElement('div');
    this.clock.className = 'sv-clock';
    this.cards = document.createElement('div');
    this.cards.className = 'sv-cards';
    root.append(this.clock, this.cards);
  }

  update(match: Match) {
    const sv = match.survival;
    if ((sv !== null) !== this.visible) {
      this.visible = sv !== null;
      this.root.classList.toggle('hidden', !this.visible);
    }
    if (!sv) return;
    this.sync(match);
    const text = formatClock(sv.timeLeft);
    if (text !== this.lastClock) {
      this.lastClock = text;
      this.clock.textContent = text;
    }
    // o pisca é de CSS (animação); aqui só liga/desliga a classe
    const warn = match.state === 'playing' && sv.timeLeft <= WARN_TIME;
    if (warn !== this.warn) {
      this.warn = warn;
      this.clock.classList.toggle('warn', warn);
    }
    for (const pl of match.players) {
      const card = this.list[pl.index];
      const st = sv.states[pl.index];
      if (!card || !st) continue;
      const h = hearts(st.lives);
      if (h !== card.lastHearts) {
        // coração que sumiu: reinicia a animação de "estalo" (força um reflow só quando muda)
        if (card.lastHearts && st.lives < card.lastHearts.split('♥').length - 1) {
          card.hearts.classList.remove('pop');
          void card.hearts.offsetWidth;
          card.hearts.classList.add('pop');
        }
        card.lastHearts = h;
        card.hearts.textContent = h;
      }
      const line = cardLine(pl.board.standingPieces(), Math.max(0, pl.board.spawnLimit - pl.board.spawnCount));
      if (line !== card.lastLine) {
        card.lastLine = line;
        card.line.textContent = line;
      }
      if (st.eliminated !== card.lastOut) {
        card.lastOut = st.eliminated;
        card.el.classList.toggle('out', st.eliminated);
      }
    }
  }

  /** recria os cartões quando os jogadores mudam (cabeças desenhadas uma vez) */
  private sync(match: Match) {
    // inclui se o sprite do cavaleiro já carregou: quando carregar, as cabeças são redesenhadas
    const key = match.players.map((p) => p.animal + (riderFor(p.animal) ? '*' : '')).join(',');
    if (key === this.key) return;
    this.key = key;
    this.cards.textContent = '';
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.list = match.players.map((pl) => {
      const el = document.createElement('div');
      el.className = 'sv-card' + (pl.human ? ' me' : '');
      const size = pl.human ? HEAD_ME : HEAD;
      const c = document.createElement('canvas');
      c.width = c.height = Math.round(size * dpr);
      c.style.width = c.style.height = `${size}px`;
      drawHead(c.getContext('2d')!, pl.animal, c.width / 2, c.height * 0.55, c.width * 0.34);
      const info = document.createElement('div');
      const hr = document.createElement('div');
      hr.className = 'sv-hearts';
      const line = document.createElement('div');
      line.className = 'sv-line';
      info.append(hr, line);
      el.append(c, info);
      this.cards.appendChild(el);
      return { el, hearts: hr, line, lastHearts: '', lastLine: '', lastOut: false };
    });
  }
}

const BLINK_PERIOD = 0.1; // s por fase do pisca da invulnerabilidade
const BLINK_ALPHA = 0.35;

/** opacidade da ilha/cavaleiro: alterna por tempo enquanto há invulnerabilidade (sem gradiente nem custo extra) */
export function blinkAlpha(invuln: number, time: number): number {
  return invuln > 0 && Math.floor(time / BLINK_PERIOD) % 2 === 0 ? BLINK_ALPHA : 1;
}
