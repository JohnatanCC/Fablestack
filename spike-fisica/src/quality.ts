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
/** intervalos de refresh comuns (ms): a estimativa encosta neles quando está a até 8% */
const COMMON_REFRESH_MS = [144, 120, 90, 75, 60, 50, 30].map((hz) => 1000 / hz);
const SNAP_TOL = 0.08;
const MAX_REFRESH_MS = 33.4; // teto da estimativa (piso de 30 Hz)
const SLOW_RATIO = 1.25; // intervalo médio > 1,25 × refresh → baixa um degrau
const OK_RATIO = 1.15; // intervalo médio ≤ 1,15 × refresh (ou refresh + 2,5 ms) → sem atraso
const OK_MARGIN_MS = 2.5;
const BUSY_RATIO = 0.9; // trabalho de JS > 90% do refresh também conta como lento
const FAST_MS = 13; // trabalho médio abaixo disso → há folga para subir
const RAISE_AFTER_S = 4; // tempo com folga antes de subir
const HOLD_S = 30; // degrau que falhou fica bloqueado por esse tempo...
const MAX_HOLD_S = 600; // ...que dobra a cada nova falha logo depois de subir (até 10 min)
const BOUNCE_S = 10; // cair até 10 s depois de subir = o degrau de cima não aguenta
const STALL_MS = 250; // intervalos maiores são ignorados (engasgo: só o quadro)
const LONG_STALL_MS = 1000; // a partir daqui também descarta a janela atual e a seguinte

/**
 * Escala adaptativa em degraus discretos com histerese.
 * - O intervalo de refresh da tela é estimado de forma robusta: percentil baixo do intervalo em
 *   cada janela de 2 s, mediana (alta) dessas janelas nas últimas ~30 s, encostada no refresh
 *   comum mais próximo (144…30 Hz) quando está a até 8%. Telas de 50 Hz ou navegador limitado a
 *   30 fps não contam como lentos, e uma janela isolada de quadros curtos não puxa a estimativa.
 * - Intervalos de 250 ms a 1 s (engasgos) são ignorados um a um. Depois de uma travada longa
 *   (≥ 1 s) ou de a aba voltar a ficar visível, a janela atual e a seguinte são descartadas (os
 *   quadros de recuperação não contam).
 * - Baixa um degrau quando o intervalo médio de uma janela passa de 1,25 × o refresh, ou quando o
 *   trabalho de JS ocupa mais de 90% do refresh. Nunca decide com uma única janela medida.
 * - Sobe um degrau depois de ~4 s seguidos sem atraso (≤ 1,15 × refresh ou refresh + 2,5 ms) e
 *   com trabalho médio abaixo de 13 ms.
 * - Cada degrau de onde caiu fica bloqueado por um tempo (30 s). Se cair de novo logo depois de
 *   voltar a ele, o bloqueio dobra (até 10 min): numa máquina limitada pela GPU (que o tempo de JS
 *   não enxerga) a escala não fica oscilando.
 */
export class AdaptiveScale {
  step = 0;
  private gaps: number[] = [];
  private workSum = 0;
  private winT = 0;
  private goodT = 0;
  private skip = 0; // janelas completas a descartar
  private lows: number[] = []; // percentil baixo de cada janela recente
  private sinceRaise = Infinity;
  private hold = HOLD_S;
  /** degrau → segundos que ainda faltam para poder voltar a ele */
  private blocks = new Map<number, number>();

  get scale() {
    return SCALE_STEPS[this.step];
  }

  /** intervalo de refresh estimado (ms) */
  get vsync() {
    if (!this.lows.length) return 1000 / 60;
    const sorted = this.lows.slice().sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)]; // mediana alta: resiste a janelas curtas
    let best = med;
    let bestErr = SNAP_TOL;
    for (const r of COMMON_REFRESH_MS) {
      const err = Math.abs(med - r) / r;
      if (err <= bestErr) {
        best = r;
        bestErr = err;
      }
    }
    // nenhuma tela real atualiza abaixo de 30 Hz: quadros mais lentos que isso são sobrecarga
    return Math.min(best, MAX_REFRESH_MS);
  }

  /** travada, troca de aba etc.: descarta a janela atual e a seguinte */
  interrupt() {
    this.resetWindow();
    this.skip = 1;
  }

  /** gapMs: intervalo desde o quadro anterior; workMs: tempo de JS do quadro. true = escala mudou */
  sample(gapMs: number, workMs: number): boolean {
    if (!(gapMs > 0)) return false;
    // travada longa (aba em segundo plano, máquina suspensa): descarta a janela e a seguinte;
    // engasgo curto (GC, compilação de shader): só ignora este quadro, a janela continua
    if (gapMs >= LONG_STALL_MS) {
      this.interrupt();
      return false;
    }
    if (gapMs > STALL_MS) return false;
    this.gaps.push(gapMs);
    this.workSum += workMs;
    this.winT += gapMs / 1000;
    this.sinceRaise += gapMs / 1000;
    if (this.winT < WINDOW_S) return false;

    const gaps = this.gaps;
    const n = gaps.length;
    const gap = gaps.reduce((a, b) => a + b, 0) / n;
    const work = this.workSum / n;
    const winT = this.winT;
    this.gaps = [];
    this.workSum = this.winT = 0;
    for (const [st, t] of this.blocks) {
      if (t - winT <= 0) this.blocks.delete(st);
      else this.blocks.set(st, t - winT);
    }
    if (this.skip > 0) {
      this.skip--;
      return false;
    }
    const sorted = gaps.slice().sort((a, b) => a - b);
    this.lows.push(sorted[Math.floor((n - 1) * VSYNC_PCT)]);
    if (this.lows.length > VSYNC_WINDOWS) this.lows.shift();
    if (this.lows.length < 2) return false; // aquecimento: não decide com uma janela só
    const vsync = this.vsync;

    if (gap > vsync * SLOW_RATIO || work > vsync * BUSY_RATIO) {
      this.goodT = 0;
      if (this.step >= SCALE_STEPS.length - 1) return false;
      // o degrau atual não aguentou: bloqueia; se acabou de subir para ele, bloqueia por mais tempo
      this.hold = this.sinceRaise < BOUNCE_S ? Math.min(MAX_HOLD_S, this.hold * 2) : HOLD_S;
      this.blocks.set(this.step, this.hold);
      this.step++;
      return true;
    }
    if (gap <= Math.max(vsync * OK_RATIO, vsync + OK_MARGIN_MS) && work < FAST_MS) this.goodT += winT;
    else this.goodT = 0;
    const target = this.step - 1;
    if (this.step > 0 && !this.blocks.has(target) && this.goodT >= RAISE_AFTER_S - 1e-6) {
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
