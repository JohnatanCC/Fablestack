import type { Body } from 'planck';
import type { Board, Input, PieceData } from '../board';
import { EMPTY_INPUT, type Controller, type Difficulty, type MatchView } from '../controllers';
import type { PieceDef } from '../pieces';
import type { Candidate } from './candidates';
import { DIFFICULTY, pickIndex, type DifficultyProfile } from './difficulty';
import type { SimResult } from './evaluate';
import { Planner } from './planner';
import { shouldCast } from './spellBrain';
import type { Element } from '../spells';

export interface ChosenPlan {
  c: Candidate;
  r: SimResult;
}

/** quadros entre dois pulsos (giro ou passo lateral) */
const PULSE_FRAMES = 6;
/** replaneja a cada tanto tempo mesmo sem nada acontecer */
const REPLAN_EVERY = 2;
/** a peça na mão subiu mais que isso de um quadro para o outro: maldição a mandou de volta */
const RESET_JUMP = 2;
const QUARTER = Math.PI / 2;
/** para de acelerar a queda a esta altura (blocos) acima do pouso previsto */
const SOFT_DROP_CLEARANCE = 3;
/** abaixo desta altura (blocos) acima do pouso previsto o plano fica travado */
const COMMIT_HEIGHT = 4;
/** diferença de nota (blocos de altura) que justifica trocar de plano na mesma peça */
const KEEP_MARGIN = 1;
/** intervalo entre decisões de feitiço (s); maldições saem na hora */
const SPELL_EVERY = 0.5;
/** no modo de orçamento por passos, quanto um start() (raios + cópia da torre) desconta da vez */
const START_COST_STEPS = 4;

/**
 * Oponente controlado pelo computador: planeja em fatias de tempo a cada quadro e guia a peça
 * com os mesmos pulsos de Input que um jogador humano produz.
 */
export class AIController implements Controller {
  readonly planner = new Planner();
  private readonly profile: DifficultyProfile;
  private chosen: ChosenPlan | null = null;
  /** plano anterior da mesma peça: seguido durante o tempo de reação do novo */
  private previous: ChosenPlan | null = null;
  private sincePick = 0;
  /** segundos desde que o plano atual terminou (o relógio para enquanto ele é calculado) */
  private sincePlanDone = 0;
  private body: Body | null = null;
  private lastY = 0;
  private lastLost = 0;
  private lastPlaced = 0;
  private cooldown = 0;
  /** sorteio da peça atual (0..1) usado para escolher entre os melhores planos */
  private roll = 0;
  private sinceSpell = SPELL_EVERY;
  /** o último poll rodou simulações do planejador */
  thought = false;

  /**
   * @param opts.budget 'time' (padrão, o jogo): cada vez de pensar gasta até budgetMs de relógio;
   *   'steps': gasta budgetSteps passos de simulação, independente da velocidade da máquina
   *   (testes e bancada reproduzíveis).
   */
  constructor(difficulty: Difficulty, private rng: () => number = Math.random,
    opts: { budget?: 'time' | 'steps' } = {}) {
    this.profile = DIFFICULTY[difficulty];
    this.stepBudget = opts.budget === 'steps';
  }

  private readonly stepBudget: boolean;
  /** um replanejamento foi pedido e o start() espera a vez desta IA pensar */
  private pending = false;
  /** a peça para a qual o planejador tem candidatos (o start() mais recente) */
  private probeBody: Body | null = null;
  private enchant: Element | null = null;
  private soap = false;

  /** o plano escolhido para a peça na mão (null enquanto ainda não há um) */
  get plan(): ChosenPlan | null {
    return this.chosen;
  }

  /** há uma peça na mão com planejamento por começar ou por terminar */
  wantsToThink(): boolean {
    return this.body !== null && (this.pending || !this.planner.done);
  }

  poll(dt: number, board: Board, ctx: MatchView): Input {
    this.thought = false;
    const input: Input = { ...EMPTY_INPUT, cast: this.decideCast(dt, board, ctx) };
    const a = board.active;
    const lostMore = board.lost > this.lastLost || board.placed.size < this.lastPlaced;
    this.lastLost = board.lost;
    this.lastPlaced = board.placed.size;
    if (this.cooldown > 0) this.cooldown--;
    if (!a) {
      this.body = null;
      this.pending = false;
      return input;
    }

    const def = (a.body.getUserData() as PieceData).def;
    const y = a.body.getPosition().y;
    let replan = lostMore;
    if (a.body !== this.body) {
      this.body = a.body;
      this.chosen = this.previous = null;
      this.roll = this.rng();
      replan = true;
    } else if (y > this.lastY + RESET_JUMP) {
      replan = true;
    } else if (a.enchant !== this.enchant || a.soap !== this.soap) {
      // feitiço (terra/ar) ou sabão aplicado na peça na mão: o plano antigo não vale mais
      replan = true;
    }
    this.enchant = a.enchant;
    this.soap = a.soap;
    this.lastY = y;
    const idle = this.planner.done && !this.pending;
    // o relógio do replanejamento periódico só anda com o plano já terminado: conta a partir do
    // fim do plano, então um plano lento (dividido com outras IAs) não é refeito logo ao acabar
    if (idle) this.sincePlanDone += dt;
    // replanejamento periódico só enquanto ainda dá tempo de mudar de ideia
    if (this.sincePlanDone >= REPLAN_EVERY && idle && !this.committed(y)) replan = true;

    if (replan) {
      // o start() (raios + cópia da torre) também é trabalho: fica para a vez desta IA pensar
      this.pending = true;
      this.sincePlanDone = 0;
    }
    // planejamento só na vez desta IA; fora dela segue guiando pelo plano atual
    if ((this.pending || !this.planner.done) && ctx.mayThink !== false) this.think(board, def, y, ctx);

    this.sincePick += dt;
    const target = this.sincePick >= this.profile.reaction ? this.chosen : this.previous;
    // sem plano simulado ainda (peça nova): segue o melhor candidato pela sondagem geométrica
    // barata do start(), para a peça não cair sem rumo no x de nascimento enquanto simula
    const probe = this.probeBody === this.body && !this.chosen ? this.planner.bestProbe : null;
    const c = target?.c ?? probe;
    // (só pela sondagem nunca acelera a queda: dá tempo de a simulação terminar)
    if (c) this.steer(board, def, c, input, c === target?.c);
    return input;
  }

  /**
   * A vez desta IA pensar: começa o plano pendente (se houver) e avança as simulações, tudo
   * dentro de um único orçamento (budgetMs de relógio, ou budgetSteps passos no modo 'steps').
   */
  private think(board: Board, def: PieceDef, y: number, ctx: MatchView) {
    this.thought = true;
    const t0 = performance.now();
    let steps = this.profile.budgetSteps;
    if (this.pending) {
      this.pending = false;
      const a = board.active!;
      this.planner.start(board, def, { enchant: a.enchant, soap: a.soap }, this.profile.candidates, ctx.gemHeight, ctx.weights);
      this.probeBody = a.body;
      steps -= START_COST_STEPS;
      if (this.planner.done) {
        this.pick(y);
        return;
      }
    }
    let done: boolean;
    if (this.stepBudget) {
      done = this.planner.work({ steps: Math.max(1, steps) });
    } else {
      const left = this.profile.budgetMs - (performance.now() - t0);
      // o start() já gastou a vez inteira: as simulações começam na próxima
      if (left <= 0) return;
      done = this.planner.work({ ms: left });
    }
    if (done) this.pick(y);
  }

  /** a peça já está perto de pousar no plano atual: trocar agora a arrastaria pela torre */
  private committed(y: number): boolean {
    if (!this.chosen) return false;
    // só trava enquanto a peça ainda está acima do pouso previsto; abaixo dele (a torre
    // desabou por baixo) o plano não vale mais e pode ser trocado
    const above = y - this.chosen.c.landY;
    return above >= 0 && above < COMMIT_HEIGHT;
  }

  /** escolhe entre os melhores planos segundo pickWeights (um sorteio por peça) */
  private pick(y: number) {
    const ranked = this.planner.ranked();
    if (!ranked.length || this.committed(y)) return;
    const best = ranked[pickIndex(this.profile.pickWeights, ranked.length, this.roll)];
    // o plano atual continua quase tão bom? fica com ele (evita ficar indo e voltando por ruído)
    const cur = this.chosen;
    const same = cur && ranked.find((q) => q.c.rot === cur.c.rot && Math.abs(q.c.x - cur.c.x) < 1e-6);
    if (same && same.s >= best.s - KEEP_MARGIN) {
      this.chosen = { c: same.c, r: same.r };
      return;
    }
    this.previous = this.chosen;
    this.chosen = { c: best.c, r: best.r };
    this.sincePick = 0;
  }

  /** gira pelo caminho mais curto, depois anda até o x do plano; acelera a queda quando alinhada */
  private steer(board: Board, def: PieceDef, c: Candidate, input: Input, mayDrop: boolean) {
    const a = board.active!;
    const rotDiff = (((c.rot - a.targetRot) % 4) + 4) % 4;
    const planX = board.gridX(def, c.rot, c.x);
    if (rotDiff !== 0) {
      if (this.cooldown === 0) {
        if (rotDiff === 3) input.rotateCW = true;
        else input.rotateCCW = true;
        this.cooldown = PULSE_FRAMES;
      }
    } else if (Math.abs(a.targetX - planX) > 1e-6) {
      if (this.cooldown === 0) {
        if (planX > a.targetX) input.moveRight = true;
        else input.moveLeft = true;
        this.cooldown = PULSE_FRAMES;
      }
    } else if (this.profile.softDrop && mayDrop) {
      const pos = a.body.getPosition();
      let ang = (a.body.getAngle() - a.targetRot * QUARTER) % (2 * Math.PI);
      if (ang > Math.PI) ang -= 2 * Math.PI;
      if (ang < -Math.PI) ang += 2 * Math.PI;
      // acelera só enquanto está longe de pousar: a batida em alta velocidade derruba a torre
      input.softDrop = Math.abs(pos.x - a.targetX) < 0.05 && Math.abs(ang) < 0.05
        && pos.y > c.landY + SOFT_DROP_CLEARANCE;
    }
  }

  /** maldição: na hora; feitiço: o SpellBrain decide, no máximo a cada SPELL_EVERY segundos */
  private decideCast(dt: number, board: Board, ctx: MatchView): boolean {
    if (board.curses.slot) return true;
    if (!board.spells.slot) {
      this.sinceSpell = SPELL_EVERY;
      return false;
    }
    this.sinceSpell += dt;
    if (this.sinceSpell < SPELL_EVERY) return false;
    this.sinceSpell = 0;
    return shouldCast(board, ctx, this.chosen, this.rng, this.profile.spellSkip);
  }
}
