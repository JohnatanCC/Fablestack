import { RECIPES, type Recipe, type SfxName } from './recipes';

const VOL_KEY = 'fablestack-sfx-volume';
const MUTE_KEY = 'fablestack-sfx-muted';
const MAX_VOICES = 12;

interface Voice { name: SfxName; priority: number; onSteal?: () => void }

/** Pure voice limiter: global cap, priority stealing, per-name minimum interval. Clock injected. */
export class VoiceGate {
  private voices = new Map<number, Voice>();
  private last = new Map<string, number>();
  private nextId = 1;
  constructor(private max = MAX_VOICES, private now: () => number = () => Date.now()) {}

  get active(): number { return this.voices.size; }

  /** Returns a voice id, or null if the sound is dropped. */
  acquire(name: SfxName, priority: number, minInterval: number, onSteal?: () => void): number | null {
    const t = this.now();
    // interval keyed by name+priority: a quiet AI sound must not swallow the human's
    const key = `${name}:${priority}`;
    const prev = this.last.get(key);
    if (prev !== undefined && t - prev < minInterval) return null;
    if (this.voices.size >= this.max) {
      let victim = -1;
      let vp = Infinity;
      for (const [id, v] of this.voices) {
        if (v.priority < vp) { vp = v.priority; victim = id; }
      }
      if (victim < 0 || priority <= vp) return null; // must be strictly higher than the lowest playing
      const v = this.voices.get(victim)!;
      this.voices.delete(victim);
      v.onSteal?.();
    }
    const id = this.nextId++;
    this.voices.set(id, { name, priority, onSteal });
    this.last.set(key, t);
    return id;
  }

  tryAcquire(name: SfxName, priority: number, minInterval: number): boolean {
    return this.acquire(name, priority, minInterval) !== null;
  }

  release(id: number): void { this.voices.delete(id); }
}

/** gain (0..1, default 1) multiplies the final output level without touching pitch/timbre (e.g. AI volume x0.35) */
export interface PlayOpts { intensity?: number; pan?: number; priority?: number; arcane?: boolean; gain?: number }

interface Handle { stop(): void; setParam?(v: number): void }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function readStorage(key: string): string | null {
  try { return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null; } catch { return null; }
}
function writeStorage(key: string, v: string): void {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(key, v); } catch { /* ignore */ }
}

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private unlocked = false;
  private gate: VoiceGate;
  private loops = new Map<string, { handle: Handle; id: number }>();
  private active = new Set<Handle>();
  private ctxFactory: () => AudioContext | null;
  private _volume = 0.7;
  private _muted = false;

  constructor(opts: { ctxFactory?: () => AudioContext | null } = {}) {
    this.ctxFactory = opts.ctxFactory ?? (() => (typeof AudioContext !== 'undefined' ? new AudioContext() : null));
    this.gate = new VoiceGate(MAX_VOICES, () => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const v = readStorage(VOL_KEY);
    if (v !== null && Number.isFinite(parseFloat(v))) this._volume = clamp(parseFloat(v), 0, 1);
    this._muted = readStorage(MUTE_KEY) === '1';
  }

  get volume(): number { return this._volume; }
  set volume(v: number) {
    this._volume = clamp(Number.isFinite(v) ? v : 0, 0, 1);
    writeStorage(VOL_KEY, String(this._volume));
    this.applyMaster();
  }
  get muted(): boolean { return this._muted; }
  set muted(m: boolean) {
    this._muted = !!m;
    writeStorage(MUTE_KEY, this._muted ? '1' : '0');
    if (this._muted) this.stopAll();
    this.applyMaster();
  }

  private applyMaster(): void {
    if (this.master && this.ctx) this.master.gain.value = this._muted ? 0 : this._volume;
  }

  /** Call from the first user gesture. Safe to call repeatedly. */
  unlock(): void {
    if (!this.unlocked) {
      try {
        const ctx = this.ctxFactory();
        if (!ctx) return;
        this.ctx = ctx;
        this.master = ctx.createGain();
        this.master.connect(ctx.destination);
        const len = Math.floor(ctx.sampleRate * 0.5);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noise = buf;
        this.unlocked = true;
        this.applyMaster();
      } catch { this.ctx = null; this.master = null; return; }
    }
    // retry on every gesture until running (suspended, or iOS 'interrupted')
    try { if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') void this.ctx.resume().catch(() => {}); } catch { /* ignore */ }
  }

  /** only while the context is actually running: a suspended context never fires onended, so voices would leak in the gate */
  private ready(): boolean { return this.unlocked && !!this.ctx && this.ctx.state === 'running' && !!this.master && !this._muted; }

  play(name: SfxName, o: PlayOpts = {}): void {
    if (!this.ready()) return;
    try {
      const r = RECIPES[name];
      let handle: Handle | null = null;
      const id = this.gate.acquire(name, o.priority ?? 2, r.minInterval, () => handle?.stop());
      if (id === null) return;
      try {
        handle = this.build(name, r, o, false, () => { this.gate.release(id); });
      } catch (e) { this.gate.release(id); throw e; }
      this.active.add(handle);
    } catch { /* never let audio break the game */ }
  }

  startLoop(name: SfxName, key: string, o: PlayOpts = {}): void {
    if (!this.ready() || this.loops.has(key)) return;
    try {
      const r = RECIPES[name];
      const id = this.gate.acquire(name, o.priority ?? 2, 0, () => this.stopLoop(key));
      if (id === null) return;
      let handle: Handle;
      try {
        handle = this.build(name, r, o, true, () => { this.gate.release(id); });
      } catch (e) { this.gate.release(id); throw e; }
      this.loops.set(key, { handle, id });
      this.active.add(handle);
    } catch { /* ignore */ }
  }

  /** value in 0..1 (e.g. channel ring progress): moves the loop pitch/cutoff between f0 and f1. */
  setLoopParam(key: string, value: number): void {
    this.loops.get(key)?.handle.setParam?.(clamp(value, 0, 1));
  }

  stopLoop(key: string): void {
    const l = this.loops.get(key);
    if (!l) return;
    this.loops.delete(key);
    l.handle.stop();
  }

  stopAll(): void {
    for (const key of [...this.loops.keys()]) this.stopLoop(key);
    for (const h of [...this.active]) h.stop();
    this.active.clear();
  }

  private build(name: SfxName, r: Recipe, o: PlayOpts, loop: boolean, onEnd: () => void): Handle {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime;
    const intensity = clamp(o.intensity ?? 1, 0, 1);
    const arcane = !!o.arcane;
    let pitchMul = arcane ? 2 : 1;
    if (name === 'land') pitchMul *= 1 - 0.3 * intensity; // harder impacts are deeper
    const gain = clamp(o.gain ?? 1, 0, 1);
    const level = gain * r.vol * (name === 'land' ? 0.4 + 0.6 * intensity : 0.3 + 0.7 * intensity);
    const attack = r.attack ?? 0.005;
    const dur = r.dur;

    const out = ctx.createGain();
    let panner: StereoPannerNode | null = null;
    if (o.pan !== undefined && typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.value = clamp(o.pan, -1, 1);
      out.connect(panner);
      panner.connect(this.master!);
    } else {
      out.connect(this.master!);
    }

    out.gain.setValueAtTime(0.0001, t0);
    out.gain.linearRampToValueAtTime(level, t0 + attack);
    if (!loop) {
      const end = t0 + dur;
      out.gain.setValueAtTime(level, Math.max(t0 + attack, end - (r.decay ?? dur * 0.6)));
      out.gain.exponentialRampToValueAtTime(0.0001, end);
    }

    const nodes: AudioScheduledSourceNode[] = [];
    const f0 = r.f0 * pitchMul;
    const f1 = (r.f1 ?? r.f0) * pitchMul;
    let param: AudioParam;
    let src: AudioScheduledSourceNode;

    if (r.wave === 'noise') {
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      s.connect(filter);
      filter.connect(out);
      param = filter.frequency;
      src = s;
    } else {
      const s = ctx.createOscillator();
      s.type = r.wave;
      s.connect(out);
      param = s.frequency;
      src = s;
      if (r.vib) {
        const lfo = ctx.createOscillator();
        const lg = ctx.createGain();
        lfo.frequency.value = r.vib.rate;
        lg.gain.value = r.vib.depth * pitchMul;
        lfo.connect(lg);
        lg.connect(s.frequency);
        nodes.push(lfo);
      }
    }
    nodes.push(src);

    if (loop) {
      param.setValueAtTime(f0, t0);
    } else if (r.arp && r.arp.length > 0) {
      const step = dur / r.arp.length;
      r.arp.forEach((n, i) => param.setValueAtTime(f0 * Math.pow(2, n / 12), t0 + i * step));
    } else {
      param.setValueAtTime(f0, t0);
      if (f1 !== f0) param.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    }

    // arcane: short sparkle arpeggio on top
    if (arcane && !loop) {
      const sp = ctx.createOscillator();
      const sg = ctx.createGain();
      sp.type = 'square';
      [0, 4, 7, 12].forEach((n, i) => sp.frequency.setValueAtTime(1318 * Math.pow(2, n / 12), t0 + i * 0.05));
      sg.gain.setValueAtTime(0.0001, t0);
      sg.gain.linearRampToValueAtTime(level * 0.35, t0 + 0.01);
      sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      sp.connect(sg);
      sg.connect(out);
      nodes.push(sp);
    }

    let stopped = false;
    let fading = false;
    const finish = () => {
      if (stopped) return;
      stopped = true;
      this.active.delete(handle);
      onEnd();
      const disc = () => { try { out.disconnect(); panner?.disconnect(); } catch { /* ignore */ } };
      if (fading) setTimeout(disc, 40); else disc();
    };
    const stopAt = (when: number) => {
      for (const n of nodes) { try { n.stop(when); } catch { /* already stopped */ } }
    };
    const handle: Handle = {
      stop: () => {
        if (stopped) return;
        fading = true;
        const now = ctx.currentTime;
        try {
          out.gain.cancelScheduledValues(now);
          out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), now);
          out.gain.linearRampToValueAtTime(0.0001, now + 0.03);
        } catch { /* ignore */ }
        stopAt(now + 0.04);
        finish();
      },
      setParam: loop
        ? (v: number) => {
            try { param.setTargetAtTime(f0 + (f1 - f0) * v, ctx.currentTime, 0.03); } catch { /* ignore */ }
          }
        : undefined,
    };

    for (const n of nodes) n.start(t0);
    if (!loop) {
      stopAt(t0 + dur + 0.05);
      src.onended = () => finish();
    }
    return handle;
  }
}
