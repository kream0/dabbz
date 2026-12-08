import type { AIDifficulty } from '../data/types';
import { emptyInput, type FighterActor, type FighterInputState } from './FighterActor';

export interface AIDifficultyProfile {
  label: string;
  stars: number;
  decisionInterval: number; // seconds between AI tactical choices
  meleeCooldown: number; // minimum gap between melee strikes
  maxComboBurst: number; // hits before AI takes a readable breather
  breatherDuration: number; // pause after finishing a burst so player can counter
  abilityInterval: number; // seconds between ability cast attempts
  abilityChance: number; // probability when abilityInterval ticks
  guardChance: number; // probability to hold guard in close range
  parryChance: number; // probability to time a perfect deflect when guarding
  beamReactChance: number; // probability to react to player beam with clash/guard
  vanishEscapeRate: number; // per-second probability to Z-vanish out of hitstun
  aggression: number; // 0..1 pressure bias vs neutral/idle
  clashPushInterval: number; // seconds between AI beam-clash mashes
}

export const AI_DIFFICULTY_ORDER: readonly AIDifficulty[] = [
  'rookie',
  'normal',
  'warrior',
  'elite',
  'demonic',
];

export const AI_PROFILES: Record<AIDifficulty, AIDifficultyProfile> = {
  rookie: {
    label: 'ROOKIE',
    stars: 1,
    decisionInterval: 0.9,
    meleeCooldown: 0.92,
    maxComboBurst: 2,
    breatherDuration: 1.05,
    abilityInterval: 3.4,
    abilityChance: 0.35,
    guardChance: 0.08,
    parryChance: 0.0,
    beamReactChance: 0.12,
    vanishEscapeRate: 0.0,
    aggression: 0.34,
    clashPushInterval: 0.46,
  },
  normal: {
    label: 'NORMAL',
    stars: 2,
    decisionInterval: 0.62,
    meleeCooldown: 0.58,
    maxComboBurst: 2,
    breatherDuration: 0.72,
    abilityInterval: 2.35,
    abilityChance: 0.5,
    guardChance: 0.18,
    parryChance: 0.06,
    beamReactChance: 0.32,
    vanishEscapeRate: 0.08,
    aggression: 0.5,
    clashPushInterval: 0.31,
  },
  warrior: {
    label: 'WARRIOR',
    stars: 3,
    decisionInterval: 0.4,
    meleeCooldown: 0.38,
    maxComboBurst: 3,
    breatherDuration: 0.46,
    abilityInterval: 1.55,
    abilityChance: 0.65,
    guardChance: 0.28,
    parryChance: 0.16,
    beamReactChance: 0.55,
    vanishEscapeRate: 0.28,
    aggression: 0.66,
    clashPushInterval: 0.22,
  },
  elite: {
    label: 'ELITE',
    stars: 4,
    decisionInterval: 0.26,
    meleeCooldown: 0.26,
    maxComboBurst: 4,
    breatherDuration: 0.26,
    abilityInterval: 1.0,
    abilityChance: 0.78,
    guardChance: 0.38,
    parryChance: 0.3,
    beamReactChance: 0.76,
    vanishEscapeRate: 0.58,
    aggression: 0.8,
    clashPushInterval: 0.16,
  },
  demonic: {
    label: 'DEMONIC',
    stars: 5,
    decisionInterval: 0.15,
    meleeCooldown: 0.17,
    maxComboBurst: 6,
    breatherDuration: 0.1,
    abilityInterval: 0.62,
    abilityChance: 0.9,
    guardChance: 0.48,
    parryChance: 0.45,
    beamReactChance: 0.92,
    vanishEscapeRate: 1.15,
    aggression: 0.92,
    clashPushInterval: 0.12,
  },
};

export function getAiClashInterval(difficulty: AIDifficulty): number {
  return AI_PROFILES[difficulty].clashPushInterval;
}

export class AIController {
  private profile: AIDifficultyProfile;
  private decisionTimer = 0.45;
  private mode: 'idle' | 'approach' | 'pressure' | 'charge' | 'evade' | 'guard' = 'approach';
  private meleeCooldown = 0.5;
  private abilityTimer = 1.6;
  private beamReactTimer = 0;
  private parryCooldown = 0;
  private breatherTimer = 0;
  private comboBurstCount = 0;

  constructor(difficulty: AIDifficulty) {
    this.profile = AI_PROFILES[difficulty];
    this.abilityTimer = this.profile.abilityInterval;
  }

  computeInput(dt: number, self: FighterActor, opponent: FighterActor): FighterInputState {
    const inp = emptyInput();
    if (self.actionKind === 'ko' || opponent.actionKind === 'ko') return inp;

    const p = this.profile;
    const dx = opponent.pos.x - self.pos.x;
    const dy = opponent.pos.y - self.pos.y;
    const dist = Math.hypot(dx, dy);

    this.decisionTimer -= dt;
    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    this.abilityTimer = Math.max(0, this.abilityTimer - dt);
    this.beamReactTimer = Math.max(0, this.beamReactTimer - dt);
    this.parryCooldown = Math.max(0, this.parryCooldown - dt);

    // Readable breather window after a combo burst (gives the player fair openings!)
    if (this.breatherTimer > 0) {
      this.breatherTimer -= dt;
      // Gently drift or hold neutral so player can punish/counter
      if (dist < 90 && Math.random() < dt * 2) {
        if (dx > 0) inp.left = true;
        else inp.right = true;
      }
      return inp;
    }

    // Time-gated Beam Clash / Defensive reaction (no frame-1 psychic auto-blocking!)
    if (
      (opponent.actionKind === 'beam_charge' || opponent.actionKind === 'beam_fire') &&
      Math.abs(dy) < 90 &&
      this.beamReactTimer <= 0
    ) {
      this.beamReactTimer = 0.55;
      if (Math.random() < p.beamReactChance) {
        if (self.canUseAbility(2) && self.config.abilities[2].isBeam && Math.random() < 0.7) {
          inp.abilityPressed[2] = true;
          this.abilityTimer = p.abilityInterval;
          return inp;
        }
        if (self.canUseAbility(1) && self.config.abilities[1].isBeam && Math.random() < 0.6) {
          inp.abilityPressed[1] = true;
          this.abilityTimer = p.abilityInterval;
          return inp;
        }
        if (self.ki >= 28 && p.vanishEscapeRate > 0.2 && Math.random() < 0.25) {
          inp.vanishPressed = true;
          return inp;
        }
        this.mode = 'guard';
        this.decisionTimer = 0.45;
      }
    }

    // Z-Vanish escape from hitstun (disabled on Rookie, rare on Normal, sharp on Elite/Demonic)
    if (
      self.actionKind === 'hurt' &&
      self.ki >= 32 &&
      p.vanishEscapeRate > 0 &&
      Math.random() < dt * p.vanishEscapeRate
    ) {
      inp.vanishPressed = true;
      return inp;
    }

    // Tactical state selection on human-paced interval
    if (this.decisionTimer <= 0) {
      this.decisionTimer = p.decisionInterval * (0.75 + Math.random() * 0.5);
      this.comboBurstCount = 0;

      if (self.ki < 26 && dist > 270 && Math.random() < 0.65) {
        this.mode = 'charge';
      } else if (dist > 155) {
        const roll = Math.random();
        if (roll < 0.18) this.mode = 'charge';
        else if (roll < 0.18 + (1 - p.aggression) * 0.45) this.mode = 'idle';
        else this.mode = 'approach';
      } else {
        const roll = Math.random();
        if (roll < p.aggression * 0.72) this.mode = 'pressure';
        else if (roll < p.aggression * 0.72 + p.guardChance) this.mode = 'guard';
        else if (roll < p.aggression * 0.72 + p.guardChance + 0.18) this.mode = 'evade';
        else this.mode = 'idle';
      }
    }

    // Altitude tracking (relaxed on lower tiers so aerial players feel agile)
    if (dy < -85 && this.mode !== 'idle') {
      inp.up = true;
    } else if (dy > 95 && !self.isGrounded) {
      inp.down = true;
    }

    // Time-gated Ability usage (rolls ONCE per abilityInterval, NOT 60 times/sec!)
    if (this.abilityTimer <= 0 && this.mode !== 'idle') {
      this.abilityTimer = p.abilityInterval * (0.8 + Math.random() * 0.5);
      if (Math.random() < p.abilityChance) {
        if (self.canUseAbility(2) && dist > 150 && dist < 820 && Math.random() < 0.55) {
          inp.abilityPressed[2] = true;
          this.breatherTimer = p.breatherDuration * 0.6;
          return inp;
        }
        if (self.canUseAbility(1) && dist < 560 && Math.random() < 0.58) {
          inp.abilityPressed[1] = true;
          this.breatherTimer = p.breatherDuration * 0.5;
          return inp;
        }
        if (self.canUseAbility(0) && dist > 140) {
          inp.abilityPressed[0] = true;
          return inp;
        }
      }
    }

    if (this.mode === 'idle') {
      return inp;
    }

    if (this.mode === 'charge') {
      if (dist < 175) {
        this.mode = Math.random() < p.guardChance ? 'guard' : 'evade';
      } else {
        inp.chargeHeld = true;
        return inp;
      }
    }

    if (this.mode === 'guard') {
      inp.guardHeld = true;
      if (
        this.parryCooldown <= 0 &&
        (opponent.actionKind.startsWith('combo') || opponent.actionKind === 'heavy')
      ) {
        this.parryCooldown = 0.65;
        if (Math.random() < p.parryChance) {
          inp.guardJustPressed = true;
        }
      }
      return inp;
    }

    if (this.mode === 'evade') {
      if (dx > 0) inp.left = true;
      else inp.right = true;
      if (Math.random() < dt * 2.5) inp.up = true;
      return inp;
    }

    // Approach or pressure
    if (Math.abs(dx) > 80) {
      if (dx > 0) inp.right = true;
      else inp.left = true;
    }

    if (dist < 106 && this.meleeCooldown <= 0) {
      if (Math.random() < 0.22) {
        inp.heavyPressed = true;
        inp.up = Math.random() < 0.35;
      } else {
        inp.lightPressed = true;
      }
      this.comboBurstCount += 1;
      this.meleeCooldown = p.meleeCooldown * (0.85 + Math.random() * 0.35);

      if (this.comboBurstCount >= p.maxComboBurst) {
        this.comboBurstCount = 0;
        this.breatherTimer = p.breatherDuration;
      }
    }

    return inp;
  }
}
