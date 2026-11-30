// Qualidade de renderização: limite de resolução do canvas e escala adaptativa.

/** teto de pixels do backing store do canvas (≈ 1920×1080) */
export const MAX_CANVAS_PIXELS = 2_100_000;
/** degraus da escala adaptativa (multiplica a resolução base) */
export const SCALE_STEPS = [1, 0.85, 0.7, 0.6];

/** razão de pixels base: a do aparelho (no máx. 2), reduzida para caber em MAX_CANVAS_PIXELS */
export function baseDpr(cssW: number, cssH: number, deviceRatio: number) {
  const dpr = Math.min(deviceRatio || 1, 2);
  const fit = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, cssW * cssH));
  return Math.min(dpr, fit);
}

const WINDOW_S = 2; // janela da média
const SLOW_MS = 18; // média de intervalo acima disso → baixa um degrau
const FAST_MS = 13; // trabalho médio abaixo disso → há folga para subir
const RAISE_AFTER_S = 4; // tempo com folga antes de subir
const MAX_RAISE_AFTER_S = 32;
const BOUNCE_S = 10; // cair de novo até 10 s depois de subir dobra a espera
const STALL_MS = 250; // intervalos maiores (troca de aba, travada) são ignorados

/**
 * Escala adaptativa em degraus discretos com histerese.
 * - Baixa um degrau quando o intervalo médio entre quadros numa janela de 2 s passa de 18 ms.
 * - Sobe um degrau só depois de ~4 s seguidos com folga: intervalo médio sem atraso e trabalho
 *   médio do quadro (tempo de JS) abaixo de 13 ms. O intervalo sozinho não serve para subir: numa
 *   tela de 60 Hz ele nunca fica abaixo de 16,7 ms.
 * - Se subir e precisar baixar logo em seguida, a espera para subir de novo dobra (até 32 s),
 *   para não oscilar quando o gargalo é a GPU (que o tempo de JS não enxerga).
 */
export class AdaptiveScale {
  step = 0;
  private gapSum = 0;
  private workSum = 0;
  private n = 0;
  private winT = 0;
  private goodT = 0;
  private raiseAfter = RAISE_AFTER_S;
  private sinceRaise = Infinity;

  get scale() {
    return SCALE_STEPS[this.step];
  }

  /** gapMs: intervalo desde o quadro anterior; workMs: tempo de JS do quadro. true = escala mudou */
  sample(gapMs: number, workMs: number): boolean {
    if (!(gapMs > 0) || gapMs > STALL_MS) return false;
    this.gapSum += gapMs;
    this.workSum += workMs;
    this.n++;
    this.winT += gapMs / 1000;
    this.sinceRaise += gapMs / 1000;
    if (this.winT < WINDOW_S) return false;

    const gap = this.gapSum / this.n;
    const work = this.workSum / this.n;
    const winT = this.winT;
    this.gapSum = this.workSum = this.n = this.winT = 0;

    if (gap > SLOW_MS) {
      this.goodT = 0;
      if (this.step >= SCALE_STEPS.length - 1) return false;
      if (this.sinceRaise < BOUNCE_S) this.raiseAfter = Math.min(MAX_RAISE_AFTER_S, this.raiseAfter * 2);
      this.step++;
      return true;
    }
    if (this.sinceRaise > BOUNCE_S * 2) this.raiseAfter = RAISE_AFTER_S;
    if (work < FAST_MS) this.goodT += winT;
    else this.goodT = 0;
    if (this.step > 0 && this.goodT >= this.raiseAfter - 1e-6) {
      this.step--;
      this.goodT = 0;
      this.sinceRaise = 0;
      return true;
    }
    return false;
  }

  /** zera a medição (ex.: ao trocar de modo ou redimensionar) sem mudar o degrau */
  resetWindow() {
    this.gapSum = this.workSum = this.n = this.winT = 0;
    this.goodT = 0;
  }
}
