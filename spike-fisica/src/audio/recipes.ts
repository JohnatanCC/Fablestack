// Data table of retro sound recipes. Values are tuned by ear; keep all tuning here.
// For wave 'noise', f0/f1 are the low-pass cutoff (Hz) sweep instead of a pitch.
// `arp` notes are semitone offsets from f0, stepped evenly across `dur`.
export type SfxName =
  | 'move' | 'rotate' | 'softDrop' | 'land' | 'hit' | 'lost' | 'crumble'
  | 'spellReady' | 'curseReady'
  | 'castAir' | 'castEarth' | 'castWater' | 'castFire' | 'bubblePop'
  | 'curseLightning' | 'curseQuake' | 'curseSoap' | 'curseFireball' | 'curseCloud'
  | 'curseWeed' | 'curseStorm' | 'curseMeteor' | 'explode'
  | 'lifeGained' | 'lifeLost' | 'countdownTick' | 'channel' | 'victory' | 'defeat' | 'click';

export interface Recipe {
  wave: 'square' | 'triangle' | 'sawtooth' | 'sine' | 'noise';
  f0: number;
  f1?: number;
  dur: number; // seconds
  attack?: number; // seconds
  decay?: number; // seconds of release tail (defaults to 60% of dur)
  vib?: { rate: number; depth: number }; // depth in Hz
  arp?: number[];
  vol: number; // 0..1 before master volume
  minInterval: number; // ms
  sustained?: boolean; // meant to be used with startLoop
}

export const RECIPES: Record<SfxName, Recipe> = {
  move: { wave: 'square', f0: 520, f1: 480, dur: 0.04, attack: 0.002, vol: 0.12, minInterval: 50 },
  rotate: { wave: 'square', f0: 400, f1: 760, dur: 0.07, attack: 0.002, vol: 0.14, minInterval: 50 },
  softDrop: { wave: 'noise', f0: 1800, f1: 1400, dur: 0.25, attack: 0.04, vol: 0.12, minInterval: 100, sustained: true },
  land: { wave: 'square', f0: 140, f1: 55, dur: 0.16, attack: 0.002, vol: 0.4, minInterval: 60 },
  hit: { wave: 'square', f0: 1100, f1: 700, dur: 0.07, attack: 0.001, vol: 0.22, minInterval: 60, vib: { rate: 60, depth: 80 } },
  lost: { wave: 'sawtooth', f0: 600, f1: 90, dur: 0.5, attack: 0.005, vol: 0.28, minInterval: 150 },
  crumble: { wave: 'noise', f0: 5000, f1: 600, dur: 0.45, attack: 0.005, vol: 0.2, minInterval: 80 },
  spellReady: { wave: 'square', f0: 523, dur: 0.3, attack: 0.002, arp: [0, 4, 7], vol: 0.2, minInterval: 150 },
  curseReady: { wave: 'square', f0: 659, dur: 0.36, attack: 0.002, arp: [0, -3, -7], vol: 0.2, minInterval: 150 },
  castAir: { wave: 'noise', f0: 400, f1: 4000, dur: 0.4, attack: 0.1, vol: 0.2, minInterval: 100 },
  castEarth: { wave: 'triangle', f0: 110, f1: 50, dur: 0.3, attack: 0.003, vol: 0.45, minInterval: 100 },
  castWater: { wave: 'sine', f0: 400, dur: 0.3, attack: 0.002, arp: [0, 5, 9, 14, 9, 17], vol: 0.25, minInterval: 100 },
  castFire: { wave: 'noise', f0: 3500, f1: 500, dur: 0.35, attack: 0.002, vol: 0.28, minInterval: 100 },
  lifeGained: { wave: 'square', f0: 784, dur: 0.32, attack: 0.002, arp: [0, 4, 7, 12], vol: 0.2, minInterval: 150 },
  lifeLost: { wave: 'sawtooth', f0: 330, f1: 70, dur: 0.45, attack: 0.003, vol: 0.3, minInterval: 200 },
  countdownTick: { wave: 'square', f0: 880, dur: 0.09, attack: 0.002, vol: 0.18, minInterval: 300 },
  bubblePop: { wave: 'sine', f0: 900, f1: 1800, dur: 0.06, attack: 0.001, vol: 0.2, minInterval: 40 },
  curseLightning: { wave: 'noise', f0: 8000, f1: 800, dur: 0.3, attack: 0.001, vol: 0.5, minInterval: 100 },
  curseQuake: { wave: 'sawtooth', f0: 38, f1: 30, dur: 1.4, attack: 0.1, vol: 0.5, minInterval: 200, vib: { rate: 14, depth: 6 }, sustained: true },
  curseSoap: { wave: 'sine', f0: 900, f1: 2200, dur: 0.18, attack: 0.005, vol: 0.22, minInterval: 100, vib: { rate: 30, depth: 150 } },
  curseFireball: { wave: 'noise', f0: 2500, f1: 120, dur: 0.6, attack: 0.002, vol: 0.55, minInterval: 100 },
  curseCloud: { wave: 'noise', f0: 700, f1: 1800, dur: 0.6, attack: 0.2, vol: 0.2, minInterval: 150 },
  curseWeed: { wave: 'noise', f0: 3000, f1: 1200, dur: 0.18, attack: 0.002, vol: 0.28, minInterval: 80 },
  curseStorm: { wave: 'noise', f0: 2200, f1: 2200, dur: 1.5, attack: 0.3, vol: 0.2, minInterval: 200, sustained: true },
  curseMeteor: { wave: 'sawtooth', f0: 1400, f1: 120, dur: 0.7, attack: 0.005, vol: 0.3, minInterval: 100 },
  explode: { wave: 'noise', f0: 3000, f1: 80, dur: 0.7, attack: 0.002, vol: 0.6, minInterval: 80 },
  channel: { wave: 'triangle', f0: 220, f1: 880, dur: 3, attack: 0.1, vol: 0.22, minInterval: 100, vib: { rate: 6, depth: 6 }, sustained: true },
  victory: { wave: 'square', f0: 523, dur: 1.1, attack: 0.005, arp: [0, 4, 7, 12, 7, 12, 16], vol: 0.28, minInterval: 500 },
  defeat: { wave: 'square', f0: 392, dur: 1.2, attack: 0.005, arp: [0, -3, -7, -12, -15], vol: 0.28, minInterval: 500 },
  click: { wave: 'square', f0: 900, f1: 600, dur: 0.03, attack: 0.001, vol: 0.12, minInterval: 30 },
};
