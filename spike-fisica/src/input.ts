import type { Input } from './board';

// Atraso inicial e repetição ao segurar esquerda/direita (como no original).
const DAS_INITIAL = 0.17;
const DAS_REPEAT = 0.06;

type Btn = 'left' | 'right' | 'rotCW' | 'rotCCW' | 'down' | 'pushL' | 'pushR' | 'cast';

const KEYMAP: Record<string, Btn> = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'rotCW', KeyW: 'rotCW', KeyX: 'rotCW',
  KeyZ: 'rotCCW', KeyQ: 'rotCCW',
  ArrowDown: 'down', KeyS: 'down',
  KeyU: 'pushL', KeyI: 'pushR',
  KeyJ: 'cast',
};

export class Controls {
  private held = new Set<Btn>();
  private pressed = new Set<Btn>();
  private hold = { left: 0, right: 0 };
  /** pulsos acumulados desde o último takePulses() (sons de mover/girar da peça do humano) */
  private pulse = { moved: false, rotated: false };

  constructor() {
    addEventListener('keydown', (e) => {
      const b = KEYMAP[e.code];
      if (!b) return;
      e.preventDefault();
      if (!e.repeat) this.press(b);
    });
    addEventListener('keyup', (e) => {
      const b = KEYMAP[e.code];
      if (b) this.releaseBtn(b);
    });
    addEventListener('blur', () => this.held.clear());

    document.querySelectorAll<HTMLElement>('[data-btn]').forEach((el) => {
      const b = el.dataset.btn as Btn;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        el.classList.add('on');
        this.press(b);
      });
      const up = () => { el.classList.remove('on'); this.releaseBtn(b); };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
  }

  private press(b: Btn) {
    this.held.add(b);
    this.pressed.add(b);
    if (b === 'left' || b === 'right') this.hold[b] = 0;
  }
  private releaseBtn(b: Btn) {
    this.held.delete(b);
  }

  private repeat(b: 'left' | 'right', dt: number): boolean {
    if (this.pressed.has(b)) return true;
    if (!this.held.has(b)) return false;
    const before = this.hold[b];
    this.hold[b] += dt;
    if (this.hold[b] < DAS_INITIAL) return false;
    const n = (t: number) => Math.floor((t - DAS_INITIAL) / DAS_REPEAT);
    return before < DAS_INITIAL || n(this.hold[b]) > n(before);
  }

  poll(dt: number): Input {
    const input: Input = {
      moveLeft: this.repeat('left', dt),
      moveRight: this.repeat('right', dt),
      rotateCW: this.pressed.has('rotCW'),
      rotateCCW: this.pressed.has('rotCCW'),
      softDrop: this.held.has('down'),
      pushLeft: this.pressed.has('pushL'),
      pushRight: this.pressed.has('pushR'),
      cast: this.pressed.has('cast'),
    };
    this.pressed.clear();
    if (input.moveLeft || input.moveRight) this.pulse.moved = true;
    if (input.rotateCW || input.rotateCCW) this.pulse.rotated = true;
    return input;
  }

  /** pulsos de mover/girar desde a última chamada + se acelerar a queda está segurado; zera os pulsos */
  takePulses(): { moved: boolean; rotated: boolean; softDrop: boolean } {
    const p = { moved: this.pulse.moved, rotated: this.pulse.rotated, softDrop: this.held.has('down') };
    this.pulse.moved = this.pulse.rotated = false;
    return p;
  }
}
