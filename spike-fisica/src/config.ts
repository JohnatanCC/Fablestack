// Parâmetros ajustáveis ao vivo pelo painel. Unidade de mundo: 1 = um bloco.
export const DEFAULTS = {
  gravity: 10,
  friction: 1.2,
  density: 1,
  restitution: 0,
  linearDamping: 0.5,
  angularDamping: 2,
  impactForce: 0.2,
  pushForce: 0.6,
  recoil: 1.5,
  shakeAmount: 1,
  spellInterval: 30,
  arcaneChance: 0.2,
  airFloatTime: 10, // segundos que uma peça de Ar fica levitando antes de cair
  wobbleAmount: 1,
  dustAmount: 1,
  adhesion: 0.5,
  hitboxInset: 0.03,
  hitboxBevel: 0.08,
  fallSpeed: 2.5,
  softDropSpeed: 12,
  moveStep: 0.5,
  islandWidth: 6,
  velIters: 15,
  posIters: 10,
  substeps: 3,
  timeScale: 1,
  viewHeight: 24,
  cameraSmooth: 0.8,
  gemHeight: 30,
  raceMode: 1, // 1 = corrida, 0 = treino (botão do painel)
  aiCount: 1, // 1–3 IAs (botão do painel)
  aiDifficulty: 1, // 0 fácil, 1 normal, 2 difícil (botão do painel)
};

export type Params = typeof DEFAULTS;
export type ParamKey = keyof Params;

export interface SliderDef {
  key: ParamKey;
  label: string;
  min: number;
  max: number;
  step: number;
  group: string;
}

export const SLIDERS: SliderDef[] = [
  { key: 'gravity', label: 'Gravidade', min: 2, max: 40, step: 0.5, group: 'Física' },
  { key: 'friction', label: 'Atrito', min: 0, max: 1.5, step: 0.05, group: 'Física' },
  { key: 'density', label: 'Peso (densidade)', min: 0.2, max: 5, step: 0.1, group: 'Física' },
  { key: 'restitution', label: 'Quique', min: 0, max: 0.8, step: 0.02, group: 'Física' },
  { key: 'linearDamping', label: 'Amortecimento', min: 0, max: 2, step: 0.05, group: 'Física' },
  { key: 'angularDamping', label: 'Amort. de giro', min: 0, max: 3, step: 0.05, group: 'Física' },
  { key: 'adhesion', label: 'Aderência (0 = desligada)', min: 0, max: 3, step: 0.05, group: 'Física' },
  { key: 'hitboxInset', label: 'Folga da colisão (novas peças)', min: 0, max: 0.1, step: 0.005, group: 'Física' },
  { key: 'hitboxBevel', label: 'Chanfro dos cantos (novas peças)', min: 0, max: 0.25, step: 0.01, group: 'Física' },
  { key: 'velIters', label: 'Iterações vel.', min: 1, max: 30, step: 1, group: 'Física' },
  { key: 'posIters', label: 'Iterações pos.', min: 1, max: 30, step: 1, group: 'Física' },
  { key: 'substeps', label: 'Subpassos', min: 1, max: 6, step: 1, group: 'Física' },
  { key: 'impactForce', label: 'Força do impacto', min: 0.05, max: 1, step: 0.05, group: 'Controle' },
  { key: 'pushForce', label: 'Força do empurrão (F/G)', min: 0.1, max: 1.5, step: 0.05, group: 'Controle' },
  { key: 'fallSpeed', label: 'Queda normal', min: 0.5, max: 8, step: 0.1, group: 'Controle' },
  { key: 'softDropSpeed', label: 'Queda acelerada', min: 3, max: 30, step: 0.5, group: 'Controle' },
  { key: 'moveStep', label: 'Passo lateral', min: 0.25, max: 1, step: 0.25, group: 'Controle' },
  { key: 'recoil', label: 'Recuo na batida', min: 0, max: 5, step: 0.1, group: 'Efeitos' },
  { key: 'wobbleAmount', label: 'Tremida da peça', min: 0, max: 3, step: 0.1, group: 'Efeitos' },
  { key: 'shakeAmount', label: 'Tremida da tela', min: 0, max: 3, step: 0.1, group: 'Efeitos' },
  { key: 'dustAmount', label: 'Fumaça', min: 0, max: 3, step: 0.1, group: 'Efeitos' },
  { key: 'spellInterval', label: 'Recarga da magia (s)', min: 3, max: 60, step: 1, group: 'Magias' },
  { key: 'arcaneChance', label: 'Chance de Arcano', min: 0, max: 1, step: 0.05, group: 'Magias' },
  { key: 'airFloatTime', label: 'Levitação do Ar (s)', min: 2, max: 30, step: 1, group: 'Magias' },
  { key: 'gemHeight', label: 'Altura da Gema', min: 8, max: 60, step: 1, group: 'Corrida' },
  { key: 'islandWidth', label: 'Largura da ilha', min: 3, max: 12, step: 0.5, group: 'Mundo' },
  { key: 'viewHeight', label: 'Zoom (altura vista mínima)', min: 10, max: 40, step: 1, group: 'Mundo' },
  { key: 'cameraSmooth', label: 'Suavidade da câmera (s)', min: 0.1, max: 2.5, step: 0.05, group: 'Mundo' },
  { key: 'timeScale', label: 'Velocidade do tempo', min: 0.1, max: 2, step: 0.05, group: 'Mundo' },
];

const STORAGE = 'fablestack-spike-params-v12';

export function loadParams(): Params {
  try {
    const raw = localStorage.getItem(STORAGE);
    if (raw) {
      // só chaves conhecidas: valores antigos (raceMode, aiCount, aiDifficulty) são descartados
      const saved = JSON.parse(raw) as Record<string, unknown>;
      const p: Params = { ...DEFAULTS };
      for (const k of Object.keys(DEFAULTS) as ParamKey[]) {
        if (typeof saved[k] === 'number' && Number.isFinite(saved[k])) p[k] = saved[k] as number;
      }
      return p;
    }
  } catch { /* ignora */ }
  return { ...DEFAULTS };
}

export function saveParams(p: Params) {
  localStorage.setItem(STORAGE, JSON.stringify(p));
}
