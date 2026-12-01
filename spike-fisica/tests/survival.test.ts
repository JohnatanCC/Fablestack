import { describe, it, expect } from 'vitest';
import { DEFAULTS } from '../src/config';
import { EMPTY_INPUT, type Controller } from '../src/controllers';
import { Match, type MatchConfig } from '../src/match';
import { SURVIVAL_TIME, SURVIVAL_PILE } from '../src/modes/survival';

const DT = 1 / 60;
const idle: Controller = { poll: () => EMPTY_INPUT };
const cfg: MatchConfig = { mode: 'survival', aiCount: 2, difficulty: 'normal' };
const mk = (c: MatchConfig = cfg) => new Match({ ...DEFAULTS }, c, idle, () => idle);
const run = (m: Match, n: number) => { for (let i = 0; i < n; i++) m.step(DT); };
const lose = (m: Match, i: number) => m.players[i].board.onLost(0, -13);
/** força o nº de peças de pé de um jogador */
const stand = (m: Match, i: number, n: number) => {
  m.players[i].board.standingPieces = () => n;
};

describe('Sobrevivência', () => {
  it('começa com 2:30, 3 vidas, pilha 66, tema caverna', () => {
    const m = mk();
    const s = m.survival!;
    expect(s.timeLeft).toBe(SURVIVAL_TIME);
    expect(SURVIVAL_TIME).toBe(150);
    expect(m.players.length).toBe(3);
    for (let i = 0; i < 3; i++) {
      expect(s.states[i].lives).toBe(3);
      expect(m.players[i].board.spawnLimit).toBe(SURVIVAL_PILE);
    }
    expect(m.theme).toBe('cave');
    expect(mk({ mode: 'race', aiCount: 1, difficulty: 'normal' }).survival).toBeNull();
  });

  it('perder vida liga 1,5 s de invulnerabilidade', () => {
    const m = mk();
    const s = m.survival!;
    lose(m, 0); lose(m, 0);
    expect(s.states[0].lives).toBe(2);
    expect(m.events.filter((e) => e.type === 'lifeLost').length).toBe(1);
    run(m, 91); // 1,52 s
    lose(m, 0);
    expect(s.states[0].lives).toBe(1);
  });

  it('3 vidas perdidas → eliminado, congelado e sem magia', () => {
    const m = mk();
    const s = m.survival!;
    lose(m, 1);
    run(m, 91); lose(m, 1);
    run(m, 91); lose(m, 1);
    expect(s.states[1].eliminated).toBe(true);
    expect(m.events).toContainEqual({ type: 'eliminated', player: 1 });
    m.step(DT);
    expect(m.rules.frozen(m.players[1])).toBe(true);
    expect(m.rules.receivesMagic(m.players[1])).toBe(false);
    expect(m.players[1].board.active).toBeNull();
    expect(m.state).toBe('playing');
  });

  it('humano eliminado encerra com derrota', () => {
    const m = mk();
    lose(m, 0); run(m, 91); lose(m, 0); run(m, 91); lose(m, 0);
    m.step(DT);
    expect(m.state).toBe('ended');
    expect(m.result).toEqual({ winner: null, reason: 'eliminated' });
  });

  it('último de pé vence na hora', () => {
    const m = mk();
    for (const i of [1, 2]) { lose(m, i); run(m, 91); lose(m, i); run(m, 91); lose(m, i); }
    m.step(DT);
    expect(m.result).toEqual({ winner: 0, reason: 'lastStanding' });
  });

  it('todos eliminados no mesmo passo: mais peças de pé, ou empate', () => {
    const m = mk({ mode: 'survival', aiCount: 1, difficulty: 'normal' });
    m.survival!.states.forEach((s) => { s.lives = 1; });
    stand(m, 0, 5); stand(m, 1, 9);
    lose(m, 0); lose(m, 1);
    m.step(DT);
    expect(m.result).toEqual({ winner: 1, reason: 'eliminated' });
    const m2 = mk({ mode: 'survival', aiCount: 1, difficulty: 'normal' });
    m2.survival!.states.forEach((s) => { s.lives = 1; });
    lose(m2, 0); lose(m2, 1);
    m2.step(DT);
    expect(m2.result).toEqual({ winner: null, reason: 'eliminated' });
  });

  it('pilha terminada + 3 s vivo vence; contagem emite 3,2,1', () => {
    const m = mk();
    const b = m.players[1].board;
    b.spawnLimit = 0; // sem peça nova: pilha concluída
    m.step(DT);
    expect(m.survival!.states[1].countdown).not.toBeNull();
    run(m, 200);
    const ns = m.events.filter((e) => e.type === 'countdown').map((e) => (e as { n: number }).n);
    expect(ns).toEqual([3, 2, 1]);
    expect(m.state).toBe('ended');
    expect(m.result).toEqual({ winner: 1, reason: 'pile' });
  });

  it('fim do tempo: mais peças de pé; empate → mais vidas; senão empate', () => {
    const m = mk();
    stand(m, 0, 10); stand(m, 1, 31); stand(m, 2, 27);
    m.survival!.timeLeft = DT / 2;
    m.step(DT);
    expect(m.result).toEqual({ winner: 1, reason: 'time', detail: '31 × 27' });

    const m2 = mk();
    stand(m2, 0, 20); stand(m2, 1, 20); stand(m2, 2, 5);
    m2.survival!.states[1].lives = 2;
    m2.survival!.timeLeft = DT / 2;
    m2.step(DT);
    expect(m2.result!.winner).toBe(0);
    expect(m2.result!.reason).toBe('time');

    const m3 = mk();
    stand(m3, 0, 20); stand(m3, 1, 20); stand(m3, 2, 5);
    m3.survival!.timeLeft = DT / 2;
    m3.step(DT);
    expect(m3.result!.winner).toBeNull();
    expect(m3.result!.reason).toBe('time');
  });

  it('o relógio vence uma contagem que ainda está rodando', () => {
    const m = mk();
    stand(m, 0, 3); stand(m, 1, 8); stand(m, 2, 2);
    m.players[1].board.spawnLimit = 0;
    m.step(DT);
    m.survival!.timeLeft = DT / 2;
    m.step(DT);
    expect(m.result!.reason).toBe('time');
    expect(m.result!.winner).toBe(1);
  });

  it('relógio só anda com step', () => {
    const m = mk();
    const s = m.survival!;
    lose(m, 0);
    expect(s.timeLeft).toBe(SURVIVAL_TIME);
    m.step(0.5);
    expect(s.timeLeft).toBeCloseTo(SURVIVAL_TIME - 0.5, 6);
    expect(s.states[0].invuln).toBeCloseTo(1.0, 6);
  });

  it('Vida só no sorteio de quem perdeu vida; arcana dá 3 s', () => {
    const m = mk();
    const s = m.survival!;
    const pl = m.players[0];
    (pl.board as { rng: () => number }).rng = () => 0;
    expect(m.rules.pickSpell(m, pl)).toBeUndefined(); // 3 vidas
    lose(m, 0);
    expect(m.rules.pickSpell(m, pl)).toEqual({ element: 'life', arcane: true });
    (pl.board as { rng: () => number }).rng = () => 0.5;
    expect(m.rules.pickSpell(m, pl)).toBeUndefined();

    pl.board.onLifeSpell(false);
    expect(s.states[0].lives).toBe(3);
    expect(m.events).toContainEqual({ type: 'lifeGained', player: 0 });
    pl.board.onLifeSpell(false);
    expect(s.states[0].lives).toBe(3);
    pl.board.onLifeSpell(true);
    expect(s.states[0].invuln).toBe(3);
  });

  it('maldição mira o vivo com mais peças de pé', () => {
    const m = mk();
    stand(m, 0, 5); stand(m, 1, 12); stand(m, 2, 20);
    expect(m.curseTarget(m.players[0])).toBe(m.players[2]);
    expect(m.curseTarget(m.players[2])).toBe(m.players[1]);
    m.survival!.states[2].eliminated = true;
    expect(m.curseTarget(m.players[0])).toBe(m.players[1]);
    m.survival!.states[1].eliminated = true;
    expect(m.curseTarget(m.players[0])).toBeNull();
  });

  it('restart no meio da contagem zera tudo', () => {
    const m = mk();
    m.players[1].board.spawnLimit = 0;
    m.step(DT);
    lose(m, 0);
    m.restart();
    const s = m.survival!;
    expect(s.timeLeft).toBe(150);
    for (let i = 0; i < 3; i++) {
      expect(s.states[i].lives).toBe(3);
      expect(s.states[i].countdown).toBeNull();
      expect(m.players[i].board.spawnLimit).toBe(66);
      expect(m.rules.frozen(m.players[i])).toBe(false);
    }
    expect(m.result).toBeNull();
    expect(m.state).toBe('playing');
  });
});


describe('Sobrevivência: depois do fim', () => {
  it('fim por tempo congela vidas, invulnerabilidade, peças e eventos', () => {
    const m = mk();
    const s = m.survival!;
    run(m, 5);
    s.timeLeft = 0.01;
    run(m, 2);
    expect(m.state).toBe('ended');
    m.events.length = 0;
    const snap = () => m.players.map((pl, i) => ({
      lives: s.states[i].lives, invuln: s.states[i].invuln, stand: pl.board.standingPieces(), spawned: pl.board.spawnCount,
    }));
    // uma perda tardia (peça que ainda escorrega) não pode contar
    m.players[0].board.onLost(0, -13);
    const before = snap();
    run(m, 60 * 10);
    expect(snap()).toEqual(before);
    expect(m.events.filter((e) => e.type === 'lifeLost' || e.type === 'eliminated')).toEqual([]);
    for (const pl of m.players) {
      expect(pl.board.spawnPaused).toBe(true);
      expect(pl.board.active).toBeNull();
    }
  });

  it('humano eliminado: sem invulnerabilidade presa depois do fim', () => {
    const m = mk();
    const s = m.survival!;
    lose(m, 0); run(m, 91); lose(m, 0); run(m, 91); lose(m, 0);
    run(m, 2);
    expect(m.state).toBe('ended');
    expect(s.states[0].invuln).toBe(0);
    run(m, 60 * 5);
    expect(s.states.every((st) => st.invuln === 0)).toBe(true);
  });
});
