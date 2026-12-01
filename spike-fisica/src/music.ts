// Trilha da corrida: versão normal em loop; perto da Gema troca (crossfade) para a frenética.
// Navegadores só tocam áudio depois de uma interação do jogador, então a música começa no
// primeiro toque/tecla.

const FADE_TIME = 1.5; // segundos do crossfade
const VOLUME = 0.55;
const MUTE_KEY = 'fablestack-music-muted';

class Track {
  el: HTMLAudioElement;
  vol = 0; // volume atual 0..1 (antes do volume mestre)
  target = 0;

  constructor(src: string) {
    this.el = new Audio(src);
    this.el.loop = true;
    this.el.preload = 'auto';
    this.el.volume = 0;
  }

  update(dt: number, master: number) {
    const step = dt / FADE_TIME;
    if (this.vol < this.target) this.vol = Math.min(this.target, this.vol + step);
    else if (this.vol > this.target) this.vol = Math.max(this.target, this.vol - step);
    this.el.volume = Math.max(0, Math.min(1, this.vol * master));
    // pausa a faixa que terminou de sumir (economiza CPU/bateria)
    if (this.vol === 0 && this.target === 0 && !this.el.paused) this.el.pause();
  }

  fadeIn(restart: boolean) {
    if (restart) this.el.currentTime = 0;
    this.target = 1;
    if (this.el.paused) void this.el.play().catch(() => {});
  }

  fadeOut() {
    this.target = 0;
  }
}

export class Music {
  private calm: Track;
  private intense: Track;
  private started = false;
  private intenseOn = false;
  muted: boolean;

  constructor(calmSrc: string, intenseSrc: string) {
    this.calm = new Track(calmSrc);
    this.intense = new Track(intenseSrc);
    this.muted = localStorage.getItem(MUTE_KEY) === '1';
    const unlock = () => {
      this.start();
      removeEventListener('pointerdown', unlock);
      removeEventListener('keydown', unlock);
    };
    addEventListener('pointerdown', unlock);
    addEventListener('keydown', unlock);
  }

  /** começa a tocar (chamado na primeira interação do jogador) */
  private start() {
    if (this.started) return;
    this.started = true;
    (this.intenseOn ? this.intense : this.calm).fadeIn(false);
  }

  /** liga/desliga a versão frenética (perto da linha da Gema) */
  setIntense(on: boolean) {
    if (on === this.intenseOn) return;
    this.intenseOn = on;
    if (!this.started) return;
    if (on) {
      this.calm.fadeOut();
      this.intense.fadeIn(true); // a frenética sempre começa do início, com impacto
    } else {
      this.intense.fadeOut();
      this.calm.fadeIn(false); // a calma continua de onde parou
    }
  }

  /** volta ao começo da trilha calma (nova partida) */
  restart() {
    this.intenseOn = false;
    this.intense.fadeOut();
    if (this.started) this.calm.fadeIn(true);
  }

  /** silencia as duas faixas (volta ao Menu); o próximo restart() retoma a calma */
  stop() {
    this.intenseOn = false;
    this.calm.fadeOut();
    this.intense.fadeOut();
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
  }

  update(dt: number) {
    const master = this.muted ? 0 : VOLUME;
    this.calm.update(dt, master);
    this.intense.update(dt, master);
  }
}

/** Regra de intensidade com histerese: liga perto da Gema, só desliga bem abaixo dela. */
export function nearGem(tops: number[], channeling: boolean, gemHeight: number, wasOn: boolean): boolean {
  if (channeling) return true;
  const best = Math.max(0, ...tops);
  return wasOn ? best >= gemHeight - 9 : best >= gemHeight - 6;
}

/** Sobrevivência: frenética nos últimos 30 s ou quando o humano fica com 1 vida. */
export function survivalIntense(timeLeft: number, humanLives: number): boolean {
  return timeLeft <= 30 || humanLives === 1;
}
