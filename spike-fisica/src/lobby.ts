// Lobby: tela em HTML para escolher modo, nº de IAs e dificuldade antes da partida.
import type { MatchConfig } from './match';

export const LOBBY_KEY = 'fablestack-lobby';

const MODES: MatchConfig['mode'][] = ['race', 'survival', 'training'];
const AI_COUNTS: MatchConfig['aiCount'][] = [1, 2, 3];
const DIFFICULTIES: MatchConfig['difficulty'][] = ['easy', 'normal', 'hard'];
const DEFAULT_CHOICE: MatchConfig = { mode: 'race', aiCount: 1, difficulty: 'normal' };

/** Lê a última escolha; JSON inválido ou campo fora do domínio usa o padrão daquele campo. */
export function loadChoice(storage: Pick<Storage, 'getItem'>): MatchConfig {
  let o: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(storage.getItem(LOBBY_KEY) ?? 'null');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) o = parsed as Record<string, unknown>;
  } catch { /* usa o padrão */ }
  const pick = <T>(list: readonly T[], v: unknown, def: T): T => (list.includes(v as T) ? (v as T) : def);
  return {
    mode: pick(MODES, o.mode, DEFAULT_CHOICE.mode),
    aiCount: pick(AI_COUNTS, o.aiCount, DEFAULT_CHOICE.aiCount),
    difficulty: pick(DIFFICULTIES, o.difficulty, DEFAULT_CHOICE.difficulty),
  };
}

export function saveChoice(storage: Pick<Storage, 'setItem'>, c: MatchConfig): void {
  try {
    storage.setItem(LOBBY_KEY, JSON.stringify(c));
  } catch { /* sem armazenamento: só não lembra */ }
}

/** Controla o HTML de `#lobby`: cartões de modo, linhas de IAs e dificuldade e o botão Jogar. */
export class Lobby {
  private choice: MatchConfig = { ...DEFAULT_CHOICE };

  constructor(private root: HTMLElement, private onPlay: (c: MatchConfig) => void) {
    root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-mode], [data-ais], [data-diff], #lobby-play');
      if (!el) return;
      if (el.dataset.mode) this.choice.mode = el.dataset.mode as MatchConfig['mode'];
      else if (el.dataset.ais) this.choice.aiCount = Number(el.dataset.ais) as MatchConfig['aiCount'];
      else if (el.dataset.diff) this.choice.difficulty = el.dataset.diff as MatchConfig['difficulty'];
      else { this.onPlay({ ...this.choice }); return; }
      this.sync();
    });
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  /** Abre já com a última escolha lembrada. */
  open(): void {
    this.choice = loadChoice(localStorage);
    this.sync();
    this.root.classList.remove('hidden');
  }

  close(): void {
    this.root.classList.add('hidden');
  }

  private sync(): void {
    const c = this.choice;
    const mark = (sel: string, active: (el: HTMLElement) => boolean) =>
      this.root.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        const on = active(el);
        el.classList.toggle('on', on);
        el.setAttribute('aria-pressed', String(on));
      });
    mark('[data-mode]', (el) => el.dataset.mode === c.mode);
    mark('[data-ais]', (el) => Number(el.dataset.ais) === c.aiCount);
    mark('[data-diff]', (el) => el.dataset.diff === c.difficulty);
    // Treino é solo: sem IAs nem dificuldade
    this.root.querySelectorAll<HTMLElement>('.lobby-opt').forEach((el) =>
      el.classList.toggle('hidden', c.mode === 'training'));
  }
}
