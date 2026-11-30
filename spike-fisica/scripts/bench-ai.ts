/**
 * Bancada da IA (sem navegador): `npm run bench:ai` (= npx vite-node scripts/bench-ai.ts).
 *   1) desempenho: corrida com 3 IAs 'normal' por 60 s simulados; ms de IA por quadro (soma das IAs)
 *      e do match.step inteiro — alvo: média ≤ 8 ms, p95 ≤ 12 ms.
 *      Orçamento real de relógio, uma vez de pensar por quadro desenhado (quadros atrasados com
 *      vários match.step só pensam no primeiro). Relata média, p95, p99 e máximo.
 *   2) força: 1v1 'hard' × 'easy', 5 sementes, gema a 20, orçamento por passos (determinístico:
 *      o resultado não depende da velocidade da máquina) — alvo: hard vence ≥ 4/5.
 * Sai com código 1 se algum alvo falhar.
 * Argumentos: `perf [easy|normal|hard]` ou `strength [time]` para rodar só uma parte.
 */
import type { Board, Input } from '../src/board';
import { DEFAULTS } from '../src/config';
import { EMPTY_INPUT, type Controller, type Difficulty, type MatchView } from '../src/controllers';
import { Match } from '../src/match';
import { AIController } from '../src/ai/aiController';

const DT = 1 / 60;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withSeed<T>(seed: number, fn: () => T): T {
  const orig = Math.random;
  Math.random = mulberry32(seed);
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

/** mede o tempo de cada poll do controlador embrulhado */
class Timed implements Controller {
  ms = 0;
  /** segundos da chegada de cada peça até o 1º plano dela */
  latency: number[] = [];
  /** peças que pousaram sem nunca ter tido um plano */
  unplanned = 0;
  private body: unknown = null;
  private since = 0;
  private hasPlan = false;
  constructor(readonly inner: AIController) {}
  wantsToThink(): boolean {
    return this.inner.wantsToThink();
  }
  poll(dt: number, board: Board, ctx: MatchView): Input {
    const t0 = performance.now();
    const out = this.inner.poll(dt, board, ctx);
    this.ms += performance.now() - t0;
    const body = board.active?.body ?? null;
    if (body !== this.body) {
      if (this.body && !this.hasPlan) this.unplanned++;
      this.body = body;
      this.since = 0;
      this.hasPlan = false;
    }
    this.since += dt;
    if (body && !this.hasPlan && this.inner.plan) {
      this.hasPlan = true;
      this.latency.push(this.since);
    }
    return out;
  }
}

const idle: Controller = { poll: () => EMPTY_INPUT };

function stats(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const avg = s.reduce((a, b) => a + b, 0) / Math.max(1, s.length);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  return { avg, p95: q(0.95), p99: q(0.99), max: s[s.length - 1] ?? 0 };
}
const fmt = (x: { avg: number; p95: number; p99: number; max: number }) =>
  `avg ${x.avg.toFixed(2)} ms · p95 ${x.p95.toFixed(2)} · p99 ${x.p99.toFixed(2)} · max ${x.max.toFixed(2)}`;

function perf(seed: number, seconds: number, difficulty: Difficulty) {
  return withSeed(seed, () => {
    const timed: Timed[] = [];
    const m = new Match({ ...DEFAULTS, gemHeight: 60 }, { mode: 'race', aiCount: 3, difficulty }, idle,
      (i, d) => { const t = new Timed(new AIController(d, mulberry32(seed * 10 + i))); timed.push(t); return t; });
    const ai: number[] = [];
    const step: number[] = [];
    let thinkers = 0;
    let simulated = 0;
    // quadros desenhados como no main.ts: em geral 1 passo fixo; a cada 15 quadros um quadro
    // atrasado com 3 passos de recuperação. Só o 1º passo de cada quadro dá a vez de pensar.
    for (let frame = 0; simulated < Math.round(seconds / DT); frame++) {
      for (const t of timed) t.ms = 0;
      const steps = frame % 15 === 14 ? 3 : 1;
      let frameThinkers = 0;
      for (let k = 0; k < steps; k++, simulated++) {
        const t0 = performance.now();
        m.step(DT, { think: k === 0 });
        step.push(performance.now() - t0);
        frameThinkers += timed.filter((t) => t.inner.thought).length;
      }
      ai.push(timed.reduce((s, t) => s + t.ms, 0));
      thinkers = Math.max(thinkers, frameThinkers);
    }
    const tops = m.players.slice(1).map((p) => `${p.board.towerTop.toFixed(1)}/${p.board.lost}`).join(' ');
    const sim = Math.max(...timed.map((t) => t.inner.planner.maxSimMs));
    const lat = stats(timed.flatMap((t) => t.latency).map((s) => s * 1000));
    const unplanned = timed.reduce((s, t) => s + t.unplanned, 0);
    const pieces = timed.reduce((s, t) => s + t.latency.length, 0) + unplanned;
    return { ai: stats(ai), step: stats(step), thinkers, tops, sim, lat, unplanned, pieces };
  });
}

function duel(seed: number, maxSeconds: number) {
  return withSeed(seed, () => {
    const hard = new Timed(new AIController('hard', mulberry32(seed * 7 + 1), { budget: duelBudget }));
    const easy = new Timed(new AIController('easy', mulberry32(seed * 7 + 2), { budget: duelBudget }));
    const m = new Match({ ...DEFAULTS, gemHeight: 20 }, { mode: 'race', aiCount: 1, difficulty: 'easy' }, hard,
      () => easy);
    let f = 0;
    const max = Math.round(maxSeconds / DT);
    while (m.state === 'playing' && f < max) {
      m.step(DT);
      f++;
    }
    const [h, e] = m.players.map((p) => p.board);
    return {
      winner: m.winner ? (m.winner.index === 0 ? 'hard' : 'easy') : 'none',
      time: f * DT,
      hard: `top ${h.towerTop.toFixed(1)} lost ${h.lost} placed ${h.placedCount} unplanned ${hard.unplanned} lat p50 ${med(hard.latency)}`,
      easy: `top ${e.towerTop.toFixed(1)} lost ${e.lost} placed ${e.placedCount} unplanned ${easy.unplanned} lat p50 ${med(easy.latency)}`,
    };
  });
}

const med = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return `${((s[Math.floor(s.length / 2)] ?? 0) * 1000).toFixed(0)} ms`;
};

const which = process.argv[2];
let failed = false;
// `strength time`: duelos com o orçamento de relógio do jogo (diagnóstico; não é reproduzível).
// SEEDS=1,2,3 muda as sementes dos duelos (padrão 1..5; alvo: hard vence ≥ 80%).
const SEEDS = (process.env.SEEDS ?? '1,2,3,4,5').split(',').map(Number);
const duelBudget = process.argv[3] === 'time' ? 'time' : 'steps';
if (which !== 'strength') {
  const level = (process.argv[3] ?? 'normal') as Difficulty;
  console.log(`== desempenho: 3 IAs ${level}, 60 s simulados (gema 60) ==`);
  const r = perf(1234, 60, level);
  console.log(`IA por quadro desenhado (soma, com recuperação a cada 15): ${fmt(r.ai)}`);
  console.log(`match.step inteiro (por passo):  ${fmt(r.step)}`);
  console.log(`máx. vezes de pensar no mesmo quadro desenhado: ${r.thinkers} · simulação mais lenta ${r.sim.toFixed(2)} ms`);
  console.log(`torres (topo/perdidas): ${r.tops}`);
  console.log(`espera até o 1º plano da peça: ${fmt(r.lat)} · peças sem plano ${r.unplanned}/${r.pieces}`);
  const ok = r.ai.avg <= 8 && r.ai.p95 <= 12;
  if (!ok) failed = true;
  console.log(`alvo (média ≤ 8, p95 ≤ 12): ${ok ? 'OK' : 'FALHOU'}`);
}
if (which !== 'perf') {
  console.log(`== força: hard × easy, gema 20, ${SEEDS.length} sementes, orçamento ${duelBudget === 'steps' ? 'por passos (determinístico)' : 'de relógio (NÃO reproduzível)'} ==`);
  let wins = 0;
  for (const seed of SEEDS) {
    const r = duel(seed, 300);
    if (r.winner === 'hard') wins++;
    console.log(`semente ${seed}: vencedor ${r.winner} em ${r.time.toFixed(1)} s | hard ${r.hard} | easy ${r.easy}`);
  }
  const need = Math.ceil(0.8 * SEEDS.length);
  if (wins < need) failed = true;
  console.log(`hard venceu ${wins}/${SEEDS.length} (alvo ≥ ${need}): ${wins >= need ? 'OK' : 'FALHOU'}`);
}
if (failed) {
  console.log('ALVO FALHOU');
  process.exit(1);
}
