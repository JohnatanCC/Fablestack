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
const VSYNC_WINDOWS = 15; // a estimativa do refresh olha as últimas ~30 s
const VSYNC_PCT = 0.1; // percentil baixo do intervalo em cada janela
const SLOW_RATIO = 1.25; // intervalo médio > 1,25 × refresh → baixa um degrau
const OK_RATIO = 1.15; // intervalo médio ≤ 1,15 × refresh → sem atraso (pode subir)
const BUSY_RATIO = 0.9; // trabalho de JS > 90% do refresh também conta como lento
const FAST_MS = 13; // trabalho médio abaixo disso → há folga para subir
const RAISE_AFTER_S = 4; // tempo com folga antes de subir
const HOLD_S = 30; // degrau que falhou fica bloqueado por esse tempo...
const MAX_HOLD_S = 600; // ...que dobra a cada nova falha logo depois de subir (até 10 min)
const BOUNCE_S = 10; // cair até 10 s depois de subir = o degrau de cima não aguenta
const STALL_MS = 250; // intervalos maiores (troca de aba, travada) são ignorados

/**
 * Escala adaptativa em degraus discretos com histerese.
 * - O intervalo de refresh da tela é estimado (percentil baixo do intervalo entre quadros nas
 *   últimas ~30 s), então telas de 50 Hz ou navegador limitado a 30 fps não contam como lentos.
 * - Baixa um degrau quando o intervalo médio de uma janela de 2 s passa de 1,25 × o refresh, ou
 *   quando o trabalho de JS ocupa mais de 90% do refresh.
 * - Sobe um degrau depois de ~4 s seguidos sem atraso e com trabalho médio abaixo de 13 ms.
 * - O degrau de onde caiu fica bloqueado por um tempo (30 s). Se cair de novo logo depois de voltar
 *   a ele, o bloqueio dobra (até 10 min): numa máquina limitada pela GPU (que o tempo de JS não
 *   enxerga) a escala não fica oscilando.
 */
export class AdaptiveScale {
  step = 0;
  private gaps: number[] = [];
  private workSum = 0;
  private winT = 0;
  private goodT = 0;
  private lows: number[] = []; // percentil baixo de cada janela recente
  private sinceRaise = Infinity;
  private hold = HOLD_S;
  private blockedStep = -1; // degrau que falhou (não sobe até ele enquanto bloqueado)
  private blockedT = 0;

  get scale() {
    return SCALE_STEPS[this.step];
  }

  /** intervalo de refresh estimado (ms) */
  get vsync() {
    return this.lows.length ? Math.min(...this.lows) : 1000 / 60;
  }

  /** gapMs: intervalo desde o quadro anterior; workMs: tempo de JS do quadro. true = escala mudou */
  sample(gapMs: number, workMs: number): boolean {
    if (!(gapMs > 0) || gapMs > STALL_MS) return false;
    this.gaps.push(gapMs);
    this.workSum += workMs;
    this.winT += gapMs / 1000;
    this.sinceRaise += gapMs / 1000;
    this.blockedT = Math.max(0, this.blockedT - gapMs / 1000);
    if (this.winT < WINDOW_S) return false;

    const gaps = this.gaps;
    const n = gaps.length;
    const gap = gaps.reduce((a, b) => a + b, 0) / n;
    const work = this.workSum / n;
    const winT = this.winT;
    const sorted = gaps.slice().sort((a, b) => a - b);
    this.lows.push(sorted[Math.floor((n - 1) * VSYNC_PCT)]);
    if (this.lows.length > VSYNC_WINDOWS) this.lows.shift();
    this.gaps = [];
    this.workSum = this.winT = 0;
    const vsync = this.vsync;

    if (gap > vsync * SLOW_RATIO || work > vsync * BUSY_RATIO) {
      this.goodT = 0;
      if (this.step >= SCALE_STEPS.length - 1) return false;
      // o degrau atual não aguentou: bloqueia; se acabou de subir para ele, bloqueia por mais tempo
      this.hold = this.sinceRaise < BOUNCE_S ? Math.min(MAX_HOLD_S, this.hold * 2) : HOLD_S;
      this.blockedStep = this.step;
      this.blockedT = this.hold;
      this.step++;
      return true;
    }
    if (gap <= vsync * OK_RATIO && work < FAST_MS) this.goodT += winT;
    else this.goodT = 0;
    const target = this.step - 1;
    const blocked = target <= this.blockedStep && this.blockedT > 0;
    if (this.step > 0 && !blocked && this.goodT >= RAISE_AFTER_S - 1e-6) {
      this.step = target;
      this.goodT = 0;
      this.sinceRaise = 0;
      return true;
    }
    return false;
  }

  /** zera a medição (ex.: ao trocar de modo ou redimensionar) sem mudar o degrau */
  resetWindow() {
    this.gaps = [];
    this.workSum = this.winT = 0;
    this.goodT = 0;
  }
}
