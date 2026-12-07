import type { AIDifficulty } from '../data/types';
import { emptyInput, type FighterActor, type FighterInputState } from './FighterActor';

export class AIController {
  private difficulty: AIDifficulty;
  private decisionTimer = 0;
  private mode: 'approach' | 'pressure' | 'charge' | 'evade' | 'guard' = 'approach';
  private attackCooldown = 0;

  constructor(difficulty: AIDifficulty) {
    this.difficulty = difficulty;
  }

  computeInput(dt: number, self: FighterActor, opponent: FighterActor): FighterInputState {
    const inp = emptyInput();
    if (self.actionKind === 'ko' || opponent.actionKind === 'ko') return inp;

    const dx = opponent.pos.x - self.pos.x;
    const dy = opponent.pos.y - self.pos.y;
    const dist = Math.hypot(dx, dy);

    const reactSpeed = this.difficulty === 'ascended' ? 0.14 : this.difficulty === 'warrior' ? 0.24 : 0.4;
    const aggression = this.difficulty === 'ascended' ? 0.85 : this.difficulty === 'warrior' ? 0.62 : 0.4;

    this.decisionTimer -= dt;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);

    // EPIC BEAM CLASH RESPONSE: if opponent is charging a beam and AI has a beam ready, fire back!
    if (
      (opponent.actionKind === 'beam_charge' || opponent.actionKind === 'beam_fire') &&
      Math.abs(dy) < 90
    ) {
      if (self.canUseAbility(2) && self.config.abilities[2].isBeam && Math.random() < 0.72) {
        inp.abilityPressed[2] = true;
        return inp;
      }
      if (self.canUseAbility(1) && self.config.abilities[1].isBeam && Math.random() < 0.65) {
        inp.abilityPressed[1] = true;
        return inp;
      }
      // Otherwise guard or vanish!
      if (self.ki >= 28 && Math.random() < 0.18 * aggression) {
        inp.vanishPressed = true;
        return inp;
      }
      inp.guardHeld = true;
      return inp;
    }

    // Z-Vanish escape from long hitstun on higher difficulties
    if (self.actionKind === 'hurt' && self.ki >= 32 && Math.random() < dt * aggression * 1.4) {
      inp.vanishPressed = true;
      return inp;
    }

    if (this.decisionTimer <= 0) {
      this.decisionTimer = reactSpeed + Math.random() * 0.25;
      if (self.ki < 28 && dist > 260) {
        this.mode = 'charge';
      } else if (dist > 140) {
        this.mode = Math.random() < 0.18 ? 'charge' : 'approach';
      } else {
        const roll = Math.random();
        if (roll < aggression * 0.78) this.mode = 'pressure';
        else if (roll < 0.88) this.mode = 'guard';
        else this.mode = 'evade';
      }
    }

    // Match opponent altitude for dynamic aerial DBZ battles!
    if (dy < -70) {
      inp.up = true;
    } else if (dy > 90 && !self.isGrounded) {
      inp.down = true;
    }

    // Use unlocked abilities intelligently!
    if (this.attackCooldown <= 0) {
      if (self.canUseAbility(2) && dist > 140 && dist < 820 && Math.random() < 0.28 * aggression) {
        inp.abilityPressed[2] = true;
        this.attackCooldown = 0.65;
        return inp;
      }
      if (self.canUseAbility(1) && dist < 560 && Math.random() < 0.24 * aggression) {
        inp.abilityPressed[1] = true;
        this.attackCooldown = 0.55;
        return inp;
      }
      if (self.canUseAbility(0) && dist > 150 && Math.random() < 0.3 * aggression) {
        inp.abilityPressed[0] = true;
        this.attackCooldown = 0.5;
        return inp;
      }
    }

    if (this.mode === 'charge') {
      if (dist < 180) {
        this.mode = 'guard';
      } else {
        inp.chargeHeld = true;
        return inp;
      }
    }

    if (this.mode === 'guard') {
      inp.guardHeld = true;
      if (opponent.actionKind.startsWith('combo') || opponent.actionKind === 'heavy') {
        inp.guardJustPressed = Math.random() < 0.25 * aggression;
      }
      return inp;
    }

    if (this.mode === 'evade') {
      if (dx > 0) inp.left = true;
      else inp.right = true;
      if (Math.random() < 0.12) inp.up = true;
      return inp;
    }

    // Approach or pressure
    if (Math.abs(dx) > 76) {
      if (dx > 0) inp.right = true;
      else inp.left = true;
    }

    if (dist < 108 && this.attackCooldown <= 0) {
      if (Math.random() < 0.24) {
        inp.heavyPressed = true;
        inp.up = Math.random() < 0.4;
      } else {
        inp.lightPressed = true;
      }
      this.attackCooldown = this.difficulty === 'ascended' ? 0.16 : this.difficulty === 'warrior' ? 0.26 : 0.42;
    }

    return inp;
  }
}
