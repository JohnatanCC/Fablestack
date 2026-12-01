import { World, Box, Body, Polygon } from 'planck';
import { Params } from './config';
import { Bag, PieceDef, PIECES, WATER_CELL, bevelRect, toRects } from './pieces';
import { Spells, Element, Spell, type SpellElement } from './spells';
import { Curses, Curse } from './curses';

/** Estados que mudam o "material" da peça (atrito/aderência). */
export interface PieceStatus {
  burned?: boolean; // queimada/carvão: gruda menos e se desfaz com peso demais
  soap?: boolean; // sabão: quase sem atrito nem aderência
  weed?: boolean; // erva daninha: gruda menos
  wet?: boolean; // molhada: escorrega
}

export interface PieceData {
  kind: 'piece';
  def: PieceDef;
  state: 'active' | 'placed';
  enchant?: Element; // feitiço aplicado (ar = flutua, terra = pedra fixa, água = blocos de água)
  /** blocos de água da mesma liquefação compartilham o número (contam como 1 peça de pé) */
  group?: number;
}
interface IslandData {
  kind: 'island';
}
type BodyData = PieceData | IslandData;

export interface Input {
  moveLeft: boolean; // pulso (uma vez por passo lateral)
  moveRight: boolean;
  rotateCW: boolean;
  rotateCCW: boolean;
  softDrop: boolean; // segurado
  pushLeft: boolean; // pulso: empurrão de 1 bloco
  pushRight: boolean;
  cast: boolean; // pulso: lançar o feitiço guardado
}

interface Active {
  body: Body;
  targetX: number;
  targetRot: number; // em quartos de volta
  touched: boolean;
  sideTime: number; // tempo encostada só de lado
  shoveTime: number; // >0 enquanto o empurrão (F/G) está ativo
  fixtureParity: number; // 0 = colisão montada na horizontal, 1 = girada 90°
  enchant: Element | null; // feitiço que será aplicado quando a peça assentar
  soap: boolean; // maldição do sabão
  cmdSpeed: number; // velocidade comandada no último passo (para medir a força da batida)
  hit: HitInfo | null; // o que fez a peça ser solta
}

interface HitInfo {
  other: Body | null;
  points: { x: number; y: number }[];
  nx: number; // normal do outro corpo para a peça
  ny: number;
  pushing: boolean;
}

/** Eventos para efeitos visuais (tremida, fumaça, tela tremendo). */
export type GameEvent =
  | { type: 'land'; points: { x: number; y: number }[]; strength: number; bodies: Body[] }
  | { type: 'hit'; points: { x: number; y: number }[]; strength: number; dir: number; bodies: Body[] }
  | { type: 'spellReady'; spell: Spell }
  | { type: 'castStart'; kind: 'spell' | 'curse'; element: SpellElement; arcane: boolean }
  /** lançamento pendente descartado (eliminação, fim de partida): a animação para sem feixe */
  | { type: 'castCancel' }
  | { type: 'cast'; spell: Spell; target?: { x: number; y: number } }
  | { type: 'explode'; x: number; y: number }
  | { type: 'bubblePop'; x: number; y: number }
  | { type: 'curseHit' }
  | { type: 'liquefy'; points: { x: number; y: number }[] }
  | { type: 'curseReady'; curse: Curse }
  | { type: 'curseSent'; curse: Curse }
  | { type: 'curseCast'; curse: Curse; blocked: boolean; target?: { x: number; y: number }; from?: number }
  | { type: 'lightning'; x: number; y: number }
  | { type: 'meteorHit'; x: number; y: number }
  | { type: 'crumble'; x: number; y: number; def: PieceDef }
  | { type: 'lost'; x: number; y: number };

/** tempo (s) entre lançar (J) e a magia fazer efeito: o quadro do disparo do feixe (quadro 5 a 9 fps) */
export const CAST_WINDUP = 5 / 9;

const LOST_Y = -12;
const SPAWN_DELAY = 0.3;
const STABLE_SPEED = 0.06;
/** distância (blocos) que a peça ainda quer andar em direção ao contato para contar como empurrão */
const PUSH_INTENT = 0.05;
/** encostada de lado por mais que isso (s), solta mesmo assim */
const SIDE_TIMEOUT = 0.25;
/** duração do empurrão (s): se bater em algo nesse tempo, transmite a força do empurrão */
const SHOVE_TIME = 0.3;
/**
 * Folga vertical da colisão. O motor mantém uma "pele" de ~0,01 em volta de cada forma, então
 * a colisão precisa ser um pouco menor que o desenho para a pilha ter a altura exata do desenho.
 * Valor calibrado medindo pilhas (erro < 0,005 bloco por peça).
 */
const VERTICAL_INSET = 0.0095;
/** pontos onde a aderência está agindo (para a depuração) */
export interface StickPoint {
  x: number;
  y: number;
}

export class Board {
  world: World;
  island!: Body;
  active: Active | null = null;
  placed = new Set<Body>();
  /**
   * fonte de sorteio deste tabuleiro (saco de peças, magias, maldições, estilhaço). As cópias
   * da IA recebem a sua própria, para nunca consumir o sorteio do jogo real.
   */
  readonly rng: () => number;
  bag: Bag;
  next: PieceDef;
  spawnTimer = 0.2;
  placedCount = 0;
  /** última peça solta pelo jogador (antes do feitiço; a Água a destrói) */
  lastReleased: Body | null = null;
  releaseSeq = 0;
  lost = 0;
  towerTop = 0; // altura do topo da torre (blocos acima da ilha)
  bestHeight = 0;
  stableTime = 0;
  maxSpeed = 0;
  lastImpact = 0;
  stickPoints: StickPoint[] = [];
  events: GameEvent[] = [];
  /** magia lançada esperando o disparo do feixe (t = segundos até aplicar) */
  pendingCast: { kind: 'spell'; spell: Spell; t: number } | { kind: 'curse'; curse: Curse; t: number } | null = null;
  spells: Spells;
  curses: Curses;
  status = new Map<Body, PieceStatus>();
  /** true: não nasce peça nova (a ativa continua caindo) */
  spawnPaused = false;
  /** quantas peças o saco ainda pode soltar no total (Sobrevivência: pilha finita) */
  spawnLimit = Infinity;
  /** peças tiradas do saco por spawn() (sabão devolvido não conta) */
  spawnCount = 0;
  /** chamado junto de cada evento 'lost' (peça colocada ou ativa, inclusive sabão) */
  onLost: (x: number, y: number) => void = () => {};
  /** chamado quando a magia de Vida é lançada */
  onLifeSpell: (arcane: boolean) => void = () => {};
  /** para onde vai a maldição lançada; por padrão, a própria torre (treino) */
  onCurseCast: (c: Curse) => void = (c) => { this.receiveCurse(c); };
  /** peças na ordem em que foram colocadas (para o feitiço de fogo) */
  placedOrder: Body[] = [];

  constructor(public p: Params, opts: { rng?: () => number } = {}) {
    this.rng = opts.rng ?? Math.random;
    this.bag = new Bag(this.rng);
    this.world = new World({ gravity: { x: 0, y: -p.gravity } });
    this.next = this.bag.next();
    this.buildIsland();
    this.spells = new Spells(this);
    this.curses = new Curses(this);
  }

  statusOf(b: Body): PieceStatus {
    let s = this.status.get(b);
    if (!s) this.status.set(b, (s = {}));
    return s;
  }

  /** atrito conforme o estado da peça */
  private frictionOf(b: Body) {
    const s = this.status.get(b);
    if (!s) return this.p.friction;
    if (s.soap) return 0.03;
    let k = 1;
    if (s.burned) k *= 0.6;
    if (s.weed) k *= 0.6;
    if (s.wet) k *= 0.3;
    return this.p.friction * k;
  }

  /** quanto a peça gruda (multiplica a aderência) */
  adhesionOf(b: Body) {
    const s = this.status.get(b);
    if (!s) return 1;
    if (s.soap) return 0;
    let k = 1;
    if (s.burned) k *= 0.3;
    if (s.weed) k *= 0.3;
    if (s.wet) k *= 0.4;
    return k;
  }

  /** reaplica o atrito nas formas e nos contatos já existentes */
  refreshMaterial(b: Body) {
    const fr = this.frictionOf(b);
    for (let f = b.getFixtureList(); f; f = f.getNext()) f.setFriction(fr);
    for (let ce = b.getContactList(); ce; ce = ce.next) ce.contact.resetFriction();
    b.setAwake(true);
  }

  /** x de nascimento alinhado à grade para a peça na orientação inicial */
  spawnX(a: { body: Body }) {
    const def = (a.body.getUserData() as PieceData).def;
    const xs = def.cells.map((c) => c[0]);
    const width = Math.max(...xs) - Math.min(...xs) + 1;
    return width % 2 === 0 ? 0 : 0.5;
  }

  addPlaced(b: Body) {
    this.placed.add(b);
    this.placedOrder.push(b);
    if (this.placedOrder.length > 200) this.placedOrder = this.placedOrder.filter((x) => this.placed.has(x));
  }

  /**
   * Decide se a peça controlada deve ser solta:
   * - apoiou em algo por baixo (inclusive quinas chanfradas) -> solta
   * - bateu de lado vindo com velocidade lateral -> solta (empurrão)
   * - só raspou de lado enquanto desce -> continua descendo (encaixe justo)
   */
  private checkActiveContacts(dt: number) {
    const a = this.active;
    if (!a) return;
    let side = false;
    for (let ce = a.body.getContactList(); ce; ce = ce.next) {
      const c = ce.contact;
      if (!c.isTouching()) continue;
      const wm = c.getWorldManifold(null);
      if (!wm || wm.pointCount === 0) continue;
      // normal apontando do outro corpo para a peça ativa
      const sign = c.getFixtureA().getBody() === a.body ? -1 : 1;
      const nx = wm.normal.x * sign;
      const ny = wm.normal.y * sign;
      const v = a.body.getLinearVelocity();
      const ov = ce.other ? ce.other.getLinearVelocity() : { x: 0, y: 0 };
      // o jogador ainda está mandando a peça na direção do que ela tocou? então é empurrão
      const wantDx = a.targetX - a.body.getPosition().x;
      const pushing = wantDx * -nx > PUSH_INTENT;
      if (ny > 0.5 || ny < -0.5 || pushing) {
        this.lastImpact = Math.hypot(v.x - ov.x, v.y - ov.y);
        a.touched = true;
        const pts = [];
        for (let i = 0; i < wm.pointCount; i++) pts.push({ x: wm.points[i].x, y: wm.points[i].y });
        a.hit = { other: ce.other, points: pts, nx, ny, pushing: pushing && !(ny > 0.5) };
        return;
      }
      side = true;
    }
    a.sideTime = side ? a.sideTime + dt : 0;
    if (a.sideTime > SIDE_TIMEOUT) a.touched = true;
  }

  buildIsland() {
    if (this.island) this.world.destroyBody(this.island);
    this.island = this.world.createBody({ type: 'static', position: { x: 0, y: -1 } });
    this.island.createFixture({
      shape: new Box(this.p.islandWidth / 2, 1),
      friction: this.p.friction,
    });
    this.island.setUserData({ kind: 'island' } satisfies BodyData);
  }

  reset() {
    for (let b = this.world.getBodyList(); b; ) {
      const nextB = b.getNext();
      if (b !== this.island) this.world.destroyBody(b);
      b = nextB;
    }
    this.active = null;
    this.placed.clear();
    this.stickPoints = [];
    this.events = [];
    this.placedOrder = [];
    this.status.clear();
    this.spells?.reset();
    this.curses?.reset();
    this.pendingCast = null;
    this.bag = new Bag(this.rng);
    this.next = this.bag.next();
    this.spawnTimer = 0.2;
    this.spawnPaused = false;
    this.spawnCount = 0;
    this.placedCount = 0;
    this.lastReleased = null; // releaseSeq segue crescente (o main só compara com o já visto)
    this.lost = 0;
    this.towerTop = 0;
    this.bestHeight = 0;
    this.stableTime = 0;
  }

  createPieceBody(def: PieceDef, x: number, y: number, angle = 0): Body {
    const body = this.world.createBody({
      type: 'dynamic',
      position: { x, y },
      angle,
      linearDamping: this.p.linearDamping,
      angularDamping: this.p.angularDamping,
      bullet: true,
    });
    this.buildFixtures(body, def, 0, this.p.density);
    return body;
  }

  /**
   * Monta a colisão: folga só no sentido horizontal do mundo (para deslizar em vãos justos)
   * e altura exata no vertical (para pilhas ficarem niveladas). Como a peça gira, a folga
   * troca de eixo local quando ela está a 90°/270° (parity = 1).
   */
  private buildFixtures(body: Body, def: PieceDef, parity: number, density: number) {
    for (let f = body.getFixtureList(); f; ) {
      const next = f.getNext();
      body.destroyFixture(f);
      f = next;
    }
    const side = this.p.hitboxInset;
    const ix = parity ? VERTICAL_INSET : side;
    const iy = parity ? side : VERTICAL_INSET;
    for (const r of toRects(def.cells)) {
      body.createFixture({
        shape: new Polygon(bevelRect(r, ix, iy, this.p.hitboxBevel)),
        density,
        friction: this.p.friction,
        restitution: this.p.restitution,
      });
    }
    body.resetMassData();
  }

  /**
   * Ponto mais alto de QUALQUER peça perto da ilha, inclusive as que ainda estão se mexendo.
   * (towerTop ignora peças em movimento; usar ele para nascer fazia a peça nova aparecer
   * dentro da pilha quando o jogador colocava peças muito rápido.)
   */
  private highestPoint() {
    let hi = 0;
    const range = this.p.islandWidth / 2 + 6;
    for (const b of this.placed) {
      if (Math.abs(b.getPosition().x) > range) continue;
      for (let f = b.getFixtureList(); f; f = f.getNext()) hi = Math.max(hi, f.getAABB(0).upperBound.y);
    }
    return hi;
  }

  /** a pilha acabou: tudo foi solto, nada na mão e nenhum sabão esperando para voltar */
  get pileDone(): boolean {
    return this.spawnCount >= this.spawnLimit && !this.active && this.curses.returnQueue.length === 0;
  }

  /** destrói a peça ativa sem evento e sem contar como perdida */
  discardActive(): void {
    if (!this.active) return;
    this.world.destroyBody(this.active.body);
    this.active = null;
  }

  /** peças de pé: corpos de peça (fora blocos de água) + um por grupo de água ainda no tabuleiro */
  standingPieces(): number {
    let n = 0;
    const groups = new Set<number>();
    for (const b of this.placed) {
      const d = b.getUserData() as BodyData;
      if (d.kind !== 'piece') continue;
      if (d.def !== WATER_CELL) n++;
      else if (d.group !== undefined) groups.add(d.group);
      else n++; // bloco de água sem grupo: conta por si
    }
    return n + groups.size;
  }

  spawnHeight() {
    return Math.max(this.towerTop, this.highestPoint(), 0) + Math.max(8, this.p.viewHeight * 0.4);
  }

  /**
   * J: começa a lançar a magia guardada. Ela sai do espaço na hora e só faz efeito depois de
   * CAST_WINDUP (quando o feixe dispara): feitiço age aqui, maldição sai para onCurseCast.
   */
  castMagic() {
    if (this.pendingCast) return;
    if (this.spells.slot) {
      const spell = this.spells.slot;
      this.spells.slot = null;
      this.pendingCast = { kind: 'spell', spell, t: CAST_WINDUP };
      this.events.push({ type: 'castStart', kind: 'spell', element: spell.element, arcane: spell.arcane });
    } else if (this.curses.slot) {
      const curse = this.curses.slot;
      this.curses.slot = null;
      this.pendingCast = { kind: 'curse', curse, t: CAST_WINDUP };
      this.events.push({ type: 'castStart', kind: 'curse', element: curse.element, arcane: curse.arcane });
    }
  }

  /** aplica agora a magia pendente (o step chama ao fim do atraso; testes podem chamar direto) */
  resolvePendingCast() {
    const p = this.pendingCast;
    if (!p) return;
    this.pendingCast = null;
    if (p.kind === 'spell') this.spells.cast(p.spell);
    else {
      this.events.push({ type: 'curseSent', curse: p.curse });
      this.onCurseCast(p.curse);
    }
  }

  /** descarta a magia pendente (fim de partida, eliminação) */
  cancelPendingCast() {
    if (!this.pendingCast) return;
    this.pendingCast = null;
    this.events.push({ type: 'castCancel' });
  }

  /** uma maldição chegou nesta torre. Retorna false se a bolha bloqueou. */
  receiveCurse(c: Curse, from?: number): boolean {
    if (this.spells.blockCurse()) {
      this.events.push({ type: 'curseCast', curse: c, blocked: true, from });
      return false;
    }
    const target = this.curses.apply(c);
    this.resetHeldPiece();
    this.events.push({ type: 'curseCast', curse: c, blocked: false, target, from });
    return true;
  }

  /** maldição aplicada: a peça na mão volta para o ponto de nascimento */
  private resetHeldPiece() {
    const a = this.active;
    if (!a) return;
    const x = this.spawnX(a);
    a.body.setTransform({ x, y: this.spawnHeight() }, 0);
    a.body.setLinearVelocity({ x: 0, y: 0 });
    a.body.setAngularVelocity(0);
    a.targetX = x;
    a.targetRot = 0;
  }

  /** derruba a torre: toda peça vira dinâmica e é lançada para cima/lados */
  shatter() {
    for (const b of this.placed) {
      if (!b.isDynamic()) b.setDynamic();
      b.setAwake(true);
      b.setLinearVelocity({ x: (this.rng() * 2 - 1) * 6, y: 4 + this.rng() * 6 });
    }
    this.events.push({ type: 'explode', x: 0, y: this.towerTop });
  }

  /** peças apoiadas: alcançáveis a partir da ilha (ou ilha flutuante) por contatos encostados */
  private connectedToGround(): Set<Body> {
    const seen = new Set<Body>();
    // peças endurecidas (estáticas) também valem como chão: o motor não cria contato entre corpos fixos
    // peças flutuantes (Ar) ficam presas por magia, sem encostar em nada: também valem como chão
    const fixedPieces = [...this.placed].filter((b) => b.isStatic() || this.spells.floaties.has(b));
    for (const b of fixedPieces) seen.add(b);
    const queue: Body[] = [this.island, ...this.spells.floatIslands, ...fixedPieces];
    while (queue.length) {
      const b = queue.pop()!;
      for (let ce = b.getContactList(); ce; ce = ce.next) {
        const o = ce.other;
        if (!o || seen.has(o) || !this.placed.has(o) || !ce.contact.isTouching()) continue;
        seen.add(o);
        queue.push(o);
      }
    }
    return seen;
  }

  /** algo do mundo ocupa esta caixa? */
  areaOccupied(minX: number, minY: number, maxX: number, maxY: number) {
    let hit = false;
    this.world.queryAABB({ lowerBound: { x: minX, y: minY }, upperBound: { x: maxX, y: maxY } }, () => {
      hit = true;
      return false; // basta um
    });
    return hit;
  }

  private spawn() {
    // peça de sabão que caiu volta antes da próxima
    const returned = this.curses.returnQueue.shift();
    const def = returned ?? this.next;
    if (!returned) {
      this.next = this.bag.next();
      this.spawnCount++;
    }
    // alinha à grade de meio bloco conforme a largura da peça
    const xs = def.cells.map((c) => c[0]);
    const width = Math.max(...xs) - Math.min(...xs) + 1;
    const x = width % 2 === 0 ? 0 : 0.5;
    // nunca nascer em cima de outra peça: sobe até achar espaço livre
    const ys = def.cells.map((c) => c[1]);
    const halfW = width / 2 + 0.1;
    const halfH = (Math.max(...ys) - Math.min(...ys) + 1) / 2 + 0.1;
    let y = this.spawnHeight();
    for (let i = 0; i < 40 && this.areaOccupied(x - halfW, y - halfH, x + halfW, y + halfH); i++) y += 1;
    const body = this.createPieceBody(def, x, y);
    body.setGravityScale(0);
    // enquanto controlada, a peça é "leve": empurra pouco o que já está na torre
    this.setBodyDensity(body, this.p.density * this.p.impactForce);
    body.setUserData({ kind: 'piece', def, state: 'active' } satisfies PieceData);
    this.active = { body, targetX: x, targetRot: 0, touched: false, sideTime: 0, shoveTime: 0, cmdSpeed: 0, hit: null, fixtureParity: 0, enchant: this.spells.takeQueuedEnchant(), soap: !!returned || this.curses.takeSoap() };
  }

  /** peças de largura ímpar ficam no meio-bloco; pares no bloco inteiro */
  private gridOffset(a: Active): number {
    return gridOffsetOf((a.body.getUserData() as PieceData).def, a.targetRot);
  }

  /** x alinhado à grade de meio bloco que a peça controlada usa nessa rotação */
  gridX(def: PieceDef, rot: number, x: number): number {
    const off = gridOffsetOf(def, rot);
    return Math.round((x - off) / this.p.moveStep) * this.p.moveStep + off;
  }

  /**
   * Coloca uma peça controlada (como spawn() faria) numa posição/rotação escolhida, sem mexer
   * no saco nem na próxima peça. Usado pela simulação da IA.
   */
  placeTestPiece(def: PieceDef, x: number, rot: number, y: number,
    opts: { enchant?: Element | null; soap?: boolean } = {}): void {
    if (this.active) this.world.destroyBody(this.active.body);
    const parity = Math.abs(rot) % 2;
    const body = this.createPieceBody(def, x, y, rot * (Math.PI / 2));
    if (parity) this.buildFixtures(body, def, parity, this.p.density);
    body.setGravityScale(0);
    // controlada = leve, igual ao spawn()
    this.setBodyDensity(body, this.p.density * this.p.impactForce);
    body.setUserData({ kind: 'piece', def, state: 'active' } satisfies PieceData);
    this.active = {
      body, targetX: x, targetRot: rot, touched: false, sideTime: 0, shoveTime: 0, cmdSpeed: 0, hit: null,
      fixtureParity: parity, enchant: opts.enchant ?? null, soap: !!opts.soap,
    };
  }

  private release() {
    const a = this.active!;
    a.body.setGravityScale(1);
    // ao assentar, volta ao peso de pedra e perde parte do embalo
    this.setBodyDensity(a.body, this.p.density);
    const v = a.body.getLinearVelocity();
    // se estava no meio de um empurrão (F/G), mantém mais do embalo
    const k = a.shoveTime > 0 ? this.p.pushForce : this.p.impactForce;
    a.body.setLinearVelocity({ x: v.x * k, y: v.y * k });
    // o giro era só do controle: a peça assenta sem rodopiar
    a.body.setAngularVelocity(0);
    this.emitImpact(a);
    if (a.soap) {
      this.statusOf(a.body).soap = true;
      this.refreshMaterial(a.body);
    }
    // entra na lista ANTES do feitiço: a Água destrói a peça (vira blocos) e, se fosse depois,
    // o corpo destruído voltava para a lista como "fantasma" (com velocidade congelada, a torre
    // nunca mais contava como parada)
    (a.body.getUserData() as PieceData).state = 'placed';
    this.addPlaced(a.body);
    this.placedCount++;
    this.lastReleased = a.body;
    this.releaseSeq++;
    this.spells.onRelease(a.body, a.enchant);
    this.active = null;
    this.spawnTimer = SPAWN_DELAY;
  }

  /** Recuo das duas peças numa batida lateral + eventos para os efeitos. */
  private emitImpact(a: Active) {
    const h = a.hit;
    if (!h) return;
    const other = h.other && h.other !== this.island ? h.other : null;
    const bodies = other ? [a.body, other] : [a.body];
    if (h.pushing) {
      const dir = -Math.sign(h.nx) || 1; // direção em que a peça estava indo
      const shove = a.shoveTime > 0;
      const strength = shove ? 1 : 0.5;
      const r = this.p.recoil * strength;
      // a peça que bateu volta um pouco (a atingida já recebe o empurrão pela própria física)
      const v = a.body.getLinearVelocity();
      a.body.setLinearVelocity({ x: -dir * r, y: v.y });
      this.events.push({ type: 'hit', points: h.points, strength, dir, bodies });
    } else {
      const strength = Math.min(1, Math.max(0.25, a.cmdSpeed / Math.max(1, this.p.softDropSpeed)));
      this.events.push({ type: 'land', points: h.points, strength, bodies });
    }
  }

  /** Empilha uma coluna de peças O para testar se torres altas afundam ou tremem. */
  stressTower(count = 15) {
    const o = PIECES.find((p) => p.art === 'crate')!;
    for (let i = 0; i < count; i++) {
      const x = i % 2 === 0 ? 0 : 0.5;
      const b = this.createPieceBody(o, x, Math.max(this.towerTop, 0) + 1 + i * 2.02);
      b.setUserData({ kind: 'piece', def: o, state: 'placed' } satisfies PieceData);
      this.addPlaced(b);
    }
  }

  step(dt: number, input: Input) {
    const p = this.p;
    if (!this.active && !this.spawnPaused && (this.spawnCount < this.spawnLimit || this.curses.returnQueue.length > 0)) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) this.spawn();
    }

    if (input.cast) this.castMagic();
    if (this.pendingCast) {
      this.pendingCast.t -= dt;
      if (this.pendingCast.t <= 0) this.resolvePendingCast();
    }

    const a = this.active;
    if (a) {
      if (a.touched) {
        this.release();
      } else {
        const limit = p.islandWidth / 2 + 5;
        // no máximo 1 giro e 2 passos "na fila": apertar várias vezes não acumula voltas
        const curX = a.body.getPosition().x;
        if (input.moveLeft) a.targetX = Math.max(-limit, curX - 2 * p.moveStep, a.targetX - p.moveStep);
        if (input.moveRight) a.targetX = Math.min(limit, curX + 2 * p.moveStep, a.targetX + p.moveStep);
        // empurrão: tranco de 1 bloco com peso "médio" — se bater, empurra de verdade
        if (input.pushLeft || input.pushRight) {
          const dir = input.pushLeft ? -1 : 1;
          a.targetX = clamp(curX + dir, -limit, limit);
          a.shoveTime = SHOVE_TIME;
          this.setBodyDensity(a.body, p.density * p.pushForce);
        } else if (a.shoveTime > 0) {
          a.shoveTime -= dt;
          if (a.shoveTime <= 0) this.setBodyDensity(a.body, p.density * p.impactForce);
        }
        // giro pendente em quartos de volta; o motor "dá a volta" no ângulo (±180°), então comparamos módulo 360°
        const pending = wrapAngle(a.targetRot * (Math.PI / 2) - a.body.getAngle()) / (Math.PI / 2);
        if (input.rotateCW && pending > -0.6) a.targetRot -= 1;
        if (input.rotateCCW && pending < 0.6) a.targetRot += 1;
        // girou para outro eixo? remonta a colisão com a folga no eixo certo
        const parity = Math.abs(a.targetRot) % 2;
        if (parity !== a.fixtureParity) {
          const shoving = a.shoveTime > 0;
          this.buildFixtures(a.body, (a.body.getUserData() as PieceData).def, parity,
            p.density * (shoving ? p.pushForce : p.impactForce));
          a.fixtureParity = parity;
        }
        const off = this.gridOffset(a);
        a.targetX = Math.round((a.targetX - off) / p.moveStep) * p.moveStep + off;

        // encaixa exatamente na grade quando chega perto (evita raspar por erro de 0,01)
        const pos = a.body.getPosition();
        const angDiff = wrapAngle(a.targetRot * (Math.PI / 2) - a.body.getAngle());
        const snapX = Math.abs(a.targetX - pos.x) < 0.02;
        const snapA = Math.abs(angDiff) < 0.02;
        if ((snapX && pos.x !== a.targetX) || (snapA && angDiff !== 0)) {
          a.body.setTransform(
            { x: snapX ? a.targetX : pos.x, y: pos.y },
            a.body.getAngle() + (snapA ? angDiff : 0),
          );
        }
        const px = a.body.getPosition().x;
        const vx = clamp((a.targetX - px) * 25, -12, 12);
        const vy = -(input.softDrop ? p.softDropSpeed : p.fallSpeed);
        const w = snapA ? 0 : clamp(angDiff * 22, -30, 30);
        a.body.setLinearVelocity({ x: vx, y: vy });
        a.cmdSpeed = Math.hypot(vx, vy);
        a.body.setAngularVelocity(w);
      }
    }

    // subpassos: torres altas e desalinhadas precisam disso para não desabar sozinhas
    const sub = Math.max(1, Math.round(p.substeps));
    for (let s = 0; s < sub; s++) {
      this.applyAdhesion(s === sub - 1);
      this.spells.applyForces(dt / sub);
      this.curses.applyForces(dt / sub);
      this.world.step(dt / sub, p.velIters, p.posIters);
      if (this.active && !this.active.touched) this.checkActiveContacts(dt / sub);
    }

    // peças perdidas
    for (const b of [...this.placed]) {
      if (b.getPosition().y < LOST_Y) {
        // peça já posicionada que caiu conta como perdida (inclusive sabão)
        const lp = b.getPosition();
        this.events.push({ type: 'lost', x: lp.x, y: lp.y });
        this.onLost(lp.x, lp.y);
        this.removePiece(b);
        this.lost++;
      }
    }
    if (this.active && this.active.body.getPosition().y < LOST_Y) {
      const a = this.active;
      const ap = a.body.getPosition();
      this.events.push({ type: 'lost', x: ap.x, y: ap.y });
      this.onLost(ap.x, ap.y);
      this.world.destroyBody(a.body);
      this.active = null;
      // sabão descartado sem nunca ter encostado na torre: volta como próxima peça
      if (a.soap) this.curses.returnQueue.push((a.body.getUserData() as PieceData).def);
      else this.lost++;
      this.spawnTimer = SPAWN_DELAY;
    }

    // topo da torre: só peças quase paradas E ligadas à ilha por uma cadeia de contatos
    // (peça flutuando sozinha depois de um desabamento não conta)
    const connected = this.connectedToGround();
    let top = 0;
    let maxSpeed = 0;
    for (const b of this.placed) {
      const v = b.getLinearVelocity();
      const speed = Math.hypot(v.x, v.y) + Math.abs(b.getAngularVelocity()) * 0.5;
      maxSpeed = Math.max(maxSpeed, speed);
      if (speed > 1 || !connected.has(b)) continue;
      const def = (b.getUserData() as PieceData).def;
      const ang = b.getAngle();
      const ext = 0.5 * (Math.abs(Math.cos(ang)) + Math.abs(Math.sin(ang)));
      for (const [cx, cy] of def.cells) {
        const wp = b.getWorldPoint({ x: cx, y: cy });
        if (Math.abs(wp.x) < p.islandWidth / 2 + 6) top = Math.max(top, wp.y + ext);
      }
    }
    this.towerTop = top;
    this.bestHeight = Math.max(this.bestHeight, top);
    this.maxSpeed = maxSpeed;
    this.stableTime = maxSpeed < STABLE_SPEED && this.placed.size > 0 ? this.stableTime + dt : 0;
    this.spells.update(dt);
    this.curses.update(dt);
  }

  removePiece(b: Body) {
    this.placed.delete(b);
    this.status.delete(b);
    this.world.destroyBody(b);
  }

  /**
   * Aderência: peças já colocadas que se tocam se puxam levemente nos pontos de contato.
   * Isso cria um "torque de resistência": uma peça meio pendurada só tomba se a alavanca
   * do peso dela (ou de peças em cima) vencer essa puxada. Quando a borda descola, a puxada
   * some e ela cai normalmente — sem juntas rígidas, sem efeito cascata.
   * Força por contato = aderência × peso da peça mais leve, dividida entre os pontos.
   */
  private applyAdhesion(record: boolean) {
    if (record) this.stickPoints = [];
    const k = this.p.adhesion;
    if (k <= 0) return;
    const activeBody = this.active?.body;
    for (let c = this.world.getContactList(); c; c = c.getNext()) {
      if (!c.isTouching()) continue;
      const a = c.getFixtureA().getBody();
      const b = c.getFixtureB().getBody();
      if (a === activeBody || b === activeBody) continue;
      // água recém-formada ainda está se acomodando: não gruda
      if (this.spells.waterCells.has(a) || this.spells.waterCells.has(b)) continue;
      const ma = a.isStatic() ? Infinity : a.getMass();
      const mb = b.isStatic() ? Infinity : b.getMass();
      const m = Math.min(ma, mb);
      if (!isFinite(m)) continue;
      const wm = c.getWorldManifold(null);
      if (!wm || wm.pointCount === 0) continue;
      const f = (k * Math.min(this.adhesionOf(a), this.adhesionOf(b)) * m * this.p.gravity) / wm.pointCount;
      if (f <= 0) continue;
      const n = wm.normal; // de A para B
      for (let i = 0; i < wm.pointCount; i++) {
        const pt = wm.points[i];
        if (!a.isStatic()) a.applyForce({ x: n.x * f, y: n.y * f }, pt, false);
        if (!b.isStatic()) b.applyForce({ x: -n.x * f, y: -n.y * f }, pt, false);
        if (record) this.stickPoints.push({ x: pt.x, y: pt.y });
      }
    }
  }

  setBodyDensity(b: Body, density: number) {
    for (let f = b.getFixtureList(); f; f = f.getNext()) f.setDensity(density);
    b.resetMassData();
  }

  /** Aplica parâmetros de física alterados no painel a todos os corpos existentes. */
  applyParams() {
    const p = this.p;
    this.world.setGravity({ x: 0, y: -p.gravity });
    for (let b = this.world.getBodyList(); b; b = b.getNext()) {
      for (let f = b.getFixtureList(); f; f = f.getNext()) {
        f.setFriction(b === this.island ? p.friction : this.frictionOf(b));
        f.setRestitution(p.restitution);
        if (b !== this.island) {
          const isActive = this.active?.body === b;
          const shoving = isActive && this.active!.shoveTime > 0;
          f.setDensity(isActive ? p.density * (shoving ? p.pushForce : p.impactForce) : p.density);
        }
      }
      if (b !== this.island) {
        b.setLinearDamping(p.linearDamping);
        b.setAngularDamping(p.angularDamping);
        b.resetMassData();
        b.setAwake(true);
      }
    }
  }
}

/** meio bloco para spans ímpares (na rotação dada), zero para pares */
function gridOffsetOf(def: PieceDef, rot: number): number {
  const xs = def.cells.map((c) => c[0]);
  const ys = def.cells.map((c) => c[1]);
  const vertical = Math.abs(rot) % 2 === 1;
  const span = vertical ? Math.max(...ys) - Math.min(...ys) + 1 : Math.max(...xs) - Math.min(...xs) + 1;
  return span % 2 === 0 ? 0 : 0.5;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

/** ângulo equivalente em (-π, π] */
function wrapAngle(a: number) {
  const t = Math.PI * 2;
  a = ((a % t) + t) % t;
  return a > Math.PI ? a - t : a;
}
