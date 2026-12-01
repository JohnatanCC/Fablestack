import type { GameEvent } from '../board';
import type { Element } from '../spells';
import type { SfxName } from './recipes';

export interface Cue {
  name: SfxName;
  intensity: number;
  pan: number;
  priority: number;
  arcane?: boolean;
}

const CAST: Record<Element, SfxName> = { air: 'castAir', earth: 'castEarth', water: 'castWater', fire: 'castFire' };
const CURSE: Record<Element, SfxName> = { air: 'curseLightning', earth: 'curseQuake', water: 'curseSoap', fire: 'curseFireball' };
const ARCANE_CURSE: Record<Element, SfxName> = { air: 'curseCloud', earth: 'curseWeed', water: 'curseStorm', fire: 'curseMeteor' };

/** pan across the islands: first island -0.8, last +0.8 */
export function panForIsland(index: number, count: number): number {
  if (count <= 1) return 0;
  return -0.8 + (1.6 * index) / (count - 1);
}

/**
 * Maps a board event to sound cues. `who.human`: the event belongs to the human's board.
 * AI intensity is NOT pre-attenuated; the caller applies x0.35 in global view.
 */
export function cuesFor(ev: GameEvent, who: { human: boolean; solo: boolean; pan: number }): Cue[] {
  if (who.solo && !who.human) return [];
  const priority = who.human ? 2 : 1;
  const mk = (name: SfxName, intensity = 1, arcane?: boolean): Cue[] => {
    const c: Cue = { name, intensity, pan: who.pan, priority };
    if (arcane) c.arcane = true;
    return [c];
  };
  switch (ev.type) {
    case 'land': return mk('land', ev.strength);
    case 'hit': return mk('hit', ev.strength);
    case 'spellReady': return mk('spellReady');
    case 'cast': return mk(ev.spell.element === 'life' ? 'lifeGained' : CAST[ev.spell.element], 1, ev.spell.arcane);
    case 'explode': return mk('explode');
    case 'meteorHit': return mk('explode');
    case 'bubblePop': return mk('bubblePop');
    case 'lightning': return []; // curseCast already plays the crack
    case 'crumble': return mk('crumble');
    case 'lost': return mk('lost');
    case 'curseReady': return mk('curseReady');
    case 'curseSent': return mk(CAST[ev.curse.element], 1, ev.curse.arcane);
    case 'curseCast':
      if (ev.blocked) return mk('bubblePop');
      return mk((ev.curse.arcane ? ARCANE_CURSE : CURSE)[ev.curse.element]);
    case 'curseHit':
    case 'liquefy':
      return [];
    default:
      return [];
  }
}
