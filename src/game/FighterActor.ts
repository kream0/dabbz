import * as ex from 'excalibur';
import { FIGHTERS, UNLOCK_THRESHOLDS } from '../data/fighters';
import type {
  AbilityDef,
  AbilitySlotIndex,
  FighterConfig,
  FighterHudSnapshot,
  FighterId,
  FighterPose,
  FighterRenderState,
  ParametricStyle,
} from '../data/types';
import { buildFighterVoxels, renderVoxelStackToContext } from '../engine/spriteStack';

export interface FighterInputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  lightPressed: boolean;
  heavyPressed: boolean;
  guardHeld: boolean;
  guardJustPressed: boolean;
  chargeHeld: boolean;
  vanishPressed: boolean;
  abilityPressed: [boolean, boolean, boolean];
}

export function emptyInput(): FighterInputState {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    lightPressed: false,
    heavyPressed: false,
    guardHeld: false,
    guardJustPressed: false,
    chargeHeld: false,
    vanishPressed: false,
    abilityPressed: [false, false, false],
  };
}

export interface AttackHitbox {
  x: number;
  y: number;
  radius: number;
  damage: number;
  knockbackX: number;
  knockbackY: number;
  heavy: boolean;
  hitstop: number;
  label: string;
  guardBreak?: boolean;
}

export interface AbilityUnlockEvent {
  slot: 1 | 2;
  tier: 1 | 2 | 3;
  ability: AbilityDef;
  fighterName: string;
  awakeningTitle?: string;
}

export const ARENA_LEFT = 74;
export const ARENA_RIGHT = 1206;
export const ARENA_CEILING = 126;
export const ARENA_GROUND_Y = 588;

export class FighterActor extends ex.Actor {
  readonly playerSlot: 1 | 2;
  readonly config: FighterConfig;
  style: ParametricStyle;

  hp: number;
  maxHp: number;
  ki: number;
  maxKi: number;

  // 3 Progressively Unlockable Abilities Mastery System!
  masteryXp = 0;
  unlockedTier: 0 | 1 | 2 | 3 = 0;
  awakened = false;

  // Combat state
  facing: 1 | -1;
  yaw: number;
  pose: FighterPose = 'idle';
  animTime = 0;
  isGrounded = true;
  isFlying = false;
  flyStamina = 0;

  // Timers
  actionTimer = 0;
  actionDuration = 0;
  actionKind:
    | 'none'
    | 'combo1'
    | 'combo2'
    | 'combo3'
    | 'combo4'
    | 'heavy'
    | 'beam_charge'
    | 'beam_fire'
    | 'ability_cast'
    | 'hurt'
    | 'ko'
    | 'victory' = 'none';
  hasDeliveredHit = false;
  comboStep = 0;
  comboResetTimer = 0;
  hitstunTimer = 0;
  invulnTimer = 0;
  perfectGuardWindow = 0;
  hurtFlash = 0;
  superFlash = 0;
  spinSpeed = 0;
  squashX = 1;
  squashY = 1;

  // Combo tracking & stats
  comboCounter = 0;
  comboDecayTimer = 0;
  maxComboAchieved = 0;
  beamClashesWon = 0;

  abilityCooldowns: [number, number, number] = [0, 0, 0];
  pendingBeamAbility: AbilityDef | null = null;
  activeBeamTimer = 0;

  // Callbacks wired by BattleScene
  onMeleeHitCheck?: (attacker: FighterActor, hitbox: AttackHitbox) => void;
  onAbilityCast?: (caster: FighterActor, ability: AbilityDef) => void;
  onBeamReleased?: (caster: FighterActor, ability: AbilityDef) => void;
  onVanish?: (caster: FighterActor) => void;
  onAbilityUnlocked?: (ev: AbilityUnlockEvent) => void;
  onAuraEmit?: (caster: FighterActor, charging: boolean) => void;
  onStepDust?: (caster: FighterActor, dir: number) => void;
  onGroundSlam?: (caster: FighterActor) => void;

  private lastGuardHeld = false;
  private auraTick = 0;
  private cachedVoxelKey = '';
  private cachedVoxels: ReturnType<typeof buildFighterVoxels> = [];

  constructor(
    playerSlot: 1 | 2,
    id: FighterId,
    style: ParametricStyle,
    startX: number,
    startUnlocked: boolean
  ) {
    super({
      pos: ex.vec(startX, ARENA_GROUND_Y),
      width: 58,
      height: 102,
      anchor: ex.vec(0.5, 1),
      collisionType: ex.CollisionType.PreventCollision,
      z: 10 + playerSlot,
    });
    this.playerSlot = playerSlot;
    this.config = FIGHTERS[id];
    this.style = style;
    this.maxHp = this.config.stats.maxHp;
    this.hp = this.maxHp;
    this.maxKi = this.config.stats.maxKi;
    this.ki = startUnlocked ? 85 : 30;
    this.facing = playerSlot === 1 ? 1 : -1;
    this.yaw = this.facing === 1 ? 0.18 : Math.PI - 0.18;

    if (startUnlocked) {
      this.masteryXp = UNLOCK_THRESHOLDS[2];
      this.unlockedTier = 3;
      this.awakened = true;
    }
  }

  override onInitialize(): void {
    const canvas = new ex.Canvas({
      width: 220,
      height: 220,
      cache: false,
      draw: (ctx) => {
        const cx = 110;
        const groundY = 192;

        // Aura glow behind sprite-stack when charging or Tier 3 Awakened!
        if (this.pose === 'charge' || this.awakened || this.actionKind === 'beam_charge') {
          const auraCol = this.awakened ? this.style.palette.superAura : this.style.palette.aura;
          const pulse = 1 + Math.sin(this.animTime * 18) * 0.14;
          const rad = (this.pose === 'charge' ? 68 : 54) * pulse;
          ctx.save();
          const grad = ctx.createRadialGradient(cx, groundY - 46, 10, cx, groundY - 46, rad);
          grad.addColorStop(0, 'rgba(255,255,255,0.65)');
          grad.addColorStop(0.45, auraCol + '88');
          grad.addColorStop(1, auraCol + '00');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(cx, groundY - 46, rad * 0.85, rad * 1.15, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        const animBucket = Math.floor(this.animTime * 16);
        const voxelKey = `${this.pose}:${animBucket}:${this.awakened ? 1 : 0}`;
        if (voxelKey !== this.cachedVoxelKey) {
          this.cachedVoxelKey = voxelKey;
          const renderState: FighterRenderState = {
            pose: this.pose,
            animTime: animBucket / 16,
            yaw: this.yaw,
            facing: this.facing,
            awakened: this.awakened,
            charging: this.pose === 'charge',
            guarding: this.pose === 'guard',
            hurtFlash: this.hurtFlash,
            superFlash: this.superFlash,
            squashX: this.squashX,
            squashY: this.squashY,
          };
          this.cachedVoxels = buildFighterVoxels(this.config.id, this.style, renderState);
        }

        renderVoxelStackToContext(ctx, this.cachedVoxels, cx, groundY, {
          yaw: this.yaw,
          shading: this.style.shading,
          lightAngleDeg: this.style.lightAngleDeg,
          outlineColor: this.style.palette.outline,
          outlineThickness: this.style.outlineThickness,
          scale: this.style.voxelScale,
          drawShadow: this.isGrounded,
          hurtFlash: this.hurtFlash,
          superFlash: this.superFlash,
          squashX: this.squashX,
          squashY: this.squashY,
        });

        // Hexagonal Ki Guard Barrier!
        if (this.pose === 'guard') {
          ctx.save();
          const shieldX = cx + this.facing * 26;
          const shieldY = groundY - 50;
          ctx.strokeStyle = this.perfectGuardWindow > 0 ? '#38BDF8' : '#FACC15';
          ctx.fillStyle =
            this.perfectGuardWindow > 0
              ? 'rgba(56, 189, 248, 0.25)'
              : 'rgba(250, 204, 21, 0.16)';
          ctx.lineWidth = this.perfectGuardWindow > 0 ? 4 : 2.5;
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
            const px = shieldX + Math.cos(a) * 26;
            const py = shieldY + Math.sin(a) * 42;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      },
    });
    this.graphics.use(canvas);
  }

  getCenter(): ex.Vector {
    return ex.vec(this.pos.x, this.pos.y - 48);
  }

  getPowerLevel(): number {
    const base = 9000 + Math.round(this.masteryXp * 38);
    const tierMult = this.awakened ? 4.2 : 1 + this.unlockedTier * 0.55;
    const kiBonus = Math.round(this.ki * 45);
    return Math.round(base * tierMult + kiBonus);
  }

  addMasteryXp(amount: number): void {
    if (amount <= 0) return;
    this.masteryXp = Math.min(999, this.masteryXp + amount);
    const thresholds = UNLOCK_THRESHOLDS;

    for (let t = 0; t < 3; t++) {
      const targetTier = (t + 1) as 1 | 2 | 3;
      if (this.unlockedTier < targetTier && this.masteryXp >= thresholds[t]) {
        this.unlockedTier = targetTier;
        const ability = this.config.abilities[t];
        this.ki = Math.min(this.maxKi, this.ki + (targetTier === 3 ? 45 : 22));
        this.superFlash = 1.0;

        if (targetTier === 3) {
          this.awakened = true;
        }

        this.onAbilityUnlocked?.({
          slot: this.playerSlot,
          tier: targetTier,
          ability,
          fighterName: this.config.name,
          awakeningTitle: targetTier === 3 ? this.config.awakeningTitle : undefined,
        });
      }
    }
  }

  isAbilityUnlocked(slot: AbilitySlotIndex): boolean {
    return this.unlockedTier >= slot + 1;
  }

  canUseAbility(slot: AbilitySlotIndex): boolean {
    if (!this.isAbilityUnlocked(slot)) return false;
    if (this.abilityCooldowns[slot] > 0) return false;
    const def = this.config.abilities[slot];
    if (this.ki < def.kiCost) return false;
    return (
      this.actionKind === 'none' ||
      this.actionKind === 'combo1' ||
      this.actionKind === 'combo2' ||
      this.actionKind === 'combo3'
    );
  }

  isGuardingAgainst(attackerX: number): boolean {
    if (this.pose !== 'guard') return false;
    const towardAttacker = attackerX >= this.pos.x ? 1 : -1;
    return towardAttacker === this.facing;
  }

  registerComboHit(): void {
    this.comboCounter += 1;
    this.comboDecayTimer = 2.0;
    if (this.comboCounter > this.maxComboAchieved) {
      this.maxComboAchieved = this.comboCounter;
    }
  }

  takeHit(
    rawDamage: number,
    knockbackX: number,
    knockbackY: number,
    attackerX: number,
    guardBreak = false,
    hitstun = 0.28
  ): 'hit' | 'blocked' | 'deflected' | 'ignored' {
    if (this.actionKind === 'ko' || this.invulnTimer > 0) return 'ignored';

    // Check Guard & Perfect Deflect!
    if (!guardBreak && this.isGuardingAgainst(attackerX)) {
      if (this.perfectGuardWindow > 0) {
        this.addMasteryXp(42);
        this.ki = Math.min(this.maxKi, this.ki + 18);
        this.superFlash = 0.7;
        return 'deflected';
      }
      const chip = Math.max(4, Math.round((rawDamage * 0.16) / this.config.stats.defense));
      this.hp = Math.max(1, this.hp - chip);
      this.vel.x = knockbackX * 0.35;
      this.addMasteryXp(10);
      return 'blocked';
    }

    const dmg = Math.max(8, Math.round(rawDamage / this.config.stats.defense));
    this.hp = Math.max(0, this.hp - dmg);
    this.hurtFlash = 1.0;
    this.squashX = 0.82;
    this.squashY = 1.18;
    // Zenkai Boost comeback mastery XP!
    this.addMasteryXp(13 + dmg * 0.08);
    this.pendingBeamAbility = null;

    if (this.hp <= 0) {
      this.actionKind = 'ko';
      this.pose = 'ko';
      this.vel.x = knockbackX * 1.15;
      this.vel.y = Math.min(-240, knockbackY);
      this.isGrounded = false;
      this.isFlying = false;
      return 'hit';
    }

    this.actionKind = 'hurt';
    this.pose = 'hurt';
    this.hitstunTimer = hitstun;
    this.actionTimer = hitstun;
    this.vel.x = knockbackX;
    this.vel.y = knockbackY;
    if (knockbackY < -40) {
      this.isGrounded = false;
      this.isFlying = false;
    }
    this.spinSpeed = Math.abs(knockbackX) > 360 ? (knockbackX > 0 ? 11 : -11) : 0;
    return 'hit';
  }

  stepFighter(dt: number, input: FighterInputState, opponent: FighterActor, frozenByClash: boolean): void {
    this.animTime += dt;
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 5.2);
    this.superFlash = Math.max(0, this.superFlash - dt * 2.5);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.perfectGuardWindow = Math.max(0, this.perfectGuardWindow - dt);
    this.squashX += (1 - this.squashX) * Math.min(1, dt * 14);
    this.squashY += (1 - this.squashY) * Math.min(1, dt * 14);

    for (let i = 0; i < 3; i++) {
      this.abilityCooldowns[i] = Math.max(0, this.abilityCooldowns[i] - dt);
    }

    if (this.comboDecayTimer > 0) {
      this.comboDecayTimer -= dt;
      if (this.comboDecayTimer <= 0) this.comboCounter = 0;
    }

    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }

    // Passive Ki flow (boosted when Tier 3 Awakened!)
    if (this.actionKind !== 'ko' && !frozenByClash) {
      this.ki = Math.min(this.maxKi, this.ki + (this.awakened ? 7.5 : 3.2) * dt);
    }

    // Emit awakened aura particles passively
    if (this.awakened && this.actionKind !== 'ko') {
      this.auraTick += dt;
      if (this.auraTick >= 0.085) {
        this.auraTick = 0;
        this.onAuraEmit?.(this, this.pose === 'charge');
      }
    }

    if (frozenByClash) {
      this.vel = ex.vec(0, 0);
      this.pose = 'beam_fire';
      this.facing = opponent.pos.x >= this.pos.x ? 1 : -1;
      this.yaw = this.facing === 1 ? 0.14 : Math.PI - 0.14;
      return;
    }

    // Victory / KO states
    if (this.actionKind === 'ko') {
      this.applyPhysics(dt);
      this.pose = 'ko';
      return;
    }
    if (this.actionKind === 'victory') {
      this.vel.x *= 0.85;
      this.applyPhysics(dt);
      this.pose = 'victory';
      // Gently turn toward camera in victory!
      this.yaw += (Math.PI * 0.5 - this.yaw) * Math.min(1, dt * 5);
      return;
    }

    // Detect guard press edge for Perfect Deflect window
    if (input.guardJustPressed || (input.guardHeld && !this.lastGuardHeld)) {
      this.perfectGuardWindow = 0.17;
    }
    this.lastGuardHeld = input.guardHeld;

    // Z-Vanish can escape hitstun OR reposition during neutral/combos!
    if (input.vanishPressed && this.ki >= 24 && this.actionKind !== 'beam_fire') {
      this.ki -= 24;
      this.actionKind = 'none';
      this.hitstunTimer = 0;
      this.invulnTimer = 0.24;
      this.spinSpeed = 0;
      this.addMasteryXp(24);
      this.onVanish?.(this);
      return;
    }

    // Hitstun recovery
    if (this.actionKind === 'hurt') {
      this.hitstunTimer -= dt;
      this.yaw += this.spinSpeed * dt;
      if (this.hitstunTimer <= 0) {
        this.actionKind = 'none';
        this.spinSpeed = 0;
      }
      this.applyPhysics(dt);
      return;
    }

    // Face opponent smoothly unless spinning
    if (this.actionKind === 'none' || this.actionKind === 'beam_charge') {
      this.facing = opponent.pos.x >= this.pos.x ? 1 : -1;
    }

    // Beam Charge -> Beam Release!
    if (this.actionKind === 'beam_charge') {
      this.actionTimer -= dt;
      this.vel = this.vel.scale(0.84);
      this.pose = 'beam_charge';
      this.auraTick += dt;
      if (this.auraTick >= 0.045) {
        this.auraTick = 0;
        this.onAuraEmit?.(this, true);
      }
      if (this.actionTimer <= 0 && this.pendingBeamAbility) {
        const ab = this.pendingBeamAbility;
        this.pendingBeamAbility = null;
        this.actionKind = 'beam_fire';
        this.actionTimer = ab.isUltimate ? 0.95 : 0.62;
        this.activeBeamTimer = this.actionTimer;
        this.pose = 'beam_fire';
        this.onBeamReleased?.(this, ab);
      }
      this.updateYaw(dt);
      this.applyPhysics(dt);
      return;
    }

    if (this.actionKind === 'beam_fire') {
      this.actionTimer -= dt;
      this.vel = this.vel.scale(0.82);
      this.pose = 'beam_fire';
      if (this.actionTimer <= 0) {
        this.actionKind = 'none';
      }
      this.updateYaw(dt);
      this.applyPhysics(dt);
      return;
    }

    // Ability cast animation
    if (this.actionKind === 'ability_cast') {
      this.actionTimer -= dt;
      this.vel = this.vel.scale(0.86);
      if (this.actionTimer <= 0) {
        this.actionKind = 'none';
      }
      this.updateYaw(dt);
      this.applyPhysics(dt);
      return;
    }

    // Check 3 Progressively Unlockable Ability triggers (can cancel light combos!)
    for (let slot = 0; slot < 3; slot++) {
      const idx = slot as AbilitySlotIndex;
      if (input.abilityPressed[idx] && this.canUseAbility(idx)) {
        const def = this.config.abilities[idx];
        this.ki -= def.kiCost;
        this.abilityCooldowns[idx] = def.cooldown;
        this.facing = opponent.pos.x >= this.pos.x ? 1 : -1;
        this.spinSpeed = 0;

        if (def.isBeam) {
          this.actionKind = 'beam_charge';
          this.actionTimer = def.isUltimate ? 0.36 : 0.24;
          this.pendingBeamAbility = def;
          this.pose = 'beam_charge';
          this.vel = ex.vec(0, 0);
        } else {
          this.actionKind = 'ability_cast';
          this.actionTimer = 0.28;
          this.pose = 'beam_fire';
          this.onAbilityCast?.(this, def);
        }
        return;
      }
    }

    // Active melee attacks
    if (
      this.actionKind === 'combo1' ||
      this.actionKind === 'combo2' ||
      this.actionKind === 'combo3' ||
      this.actionKind === 'combo4' ||
      this.actionKind === 'heavy'
    ) {
      this.actionTimer -= dt;
      const elapsed = this.actionDuration - this.actionTimer;

      if (this.actionKind === 'combo3') {
        // Real 360° fake-3D voxel spin-kick!!
        this.yaw += this.facing * dt * 22;
      }

      if (!this.hasDeliveredHit && elapsed >= this.actionDuration * 0.34) {
        this.hasDeliveredHit = true;
        const powerMult = this.config.stats.meleePower * (this.awakened ? 1.18 : 1.0);
        const isHeavy = this.actionKind === 'heavy' || this.actionKind === 'combo4';
        const isLauncher = this.actionKind === 'heavy' && input.up;
        const isAirSpike = this.actionKind === 'heavy' && !this.isGrounded && !input.up;

        const baseDmg =
          this.actionKind === 'combo1'
            ? 34
            : this.actionKind === 'combo2'
              ? 40
              : this.actionKind === 'combo3'
                ? 48
                : this.actionKind === 'combo4'
                  ? 72
                  : 82;

        const kbX =
          this.actionKind === 'combo4'
            ? this.facing * 520
            : this.actionKind === 'heavy'
              ? this.facing * (isLauncher ? 150 : 420)
              : this.facing * 145;
        const kbY = isLauncher
          ? -560
          : isAirSpike
            ? 560
            : this.actionKind === 'combo4'
              ? -240
              : -70;

        this.onMeleeHitCheck?.(this, {
          x: this.pos.x + this.facing * 58,
          y: this.pos.y - 52,
          radius: isHeavy ? 64 : 54,
          damage: Math.round(baseDmg * powerMult),
          knockbackX: kbX,
          knockbackY: kbY,
          heavy: isHeavy,
          hitstop: isHeavy ? 0.075 : 0.038,
          label: isLauncher
            ? 'LAUNCH!'
            : isAirSpike
              ? 'SPIKE!'
              : this.actionKind === 'combo4'
                ? 'SMASH!'
                : this.actionKind === 'combo3'
                  ? 'SPIN!'
                  : 'POW!',
          guardBreak: this.actionKind === 'heavy',
        });
      }

      this.vel.x *= 0.84;
      if (this.actionTimer <= 0) {
        this.actionKind = 'none';
      }
      this.applyPhysics(dt);
      return;
    }

    // --- NEUTRAL STATE ACTIONS ---

    // Ki Charge!
    if (input.chargeHeld) {
      this.pose = 'charge';
      this.vel.x *= 0.78;
      if (this.isFlying) this.vel.y *= 0.78;
      this.ki = Math.min(this.maxKi, this.ki + this.config.stats.kiChargeRate * dt);
      this.addMasteryXp(28 * dt);
      this.auraTick += dt;
      if (this.auraTick >= 0.04) {
        this.auraTick = 0;
        this.onAuraEmit?.(this, true);
      }
      this.updateYaw(dt);
      this.applyPhysics(dt);
      return;
    }

    // Guard!
    if (input.guardHeld) {
      this.pose = 'guard';
      this.vel.x *= 0.72;
      if (this.isFlying) this.vel.y *= 0.72;
      this.updateYaw(dt);
      this.applyPhysics(dt);
      return;
    }

    // Start Melee Light Auto-Combo (4 hits with spin-kick on hit 3!)
    if (input.lightPressed) {
      this.facing = opponent.pos.x >= this.pos.x ? 1 : -1;
      this.comboStep = (this.comboStep % 4) + 1;
      this.comboResetTimer = 0.72;
      this.hasDeliveredHit = false;
      this.vel.x = this.facing * 240;
      this.squashX = 1.15;
      this.squashY = 0.9;

      if (this.comboStep === 1) {
        this.actionKind = 'combo1';
        this.pose = 'punch1';
        this.actionDuration = 0.21;
      } else if (this.comboStep === 2) {
        this.actionKind = 'combo2';
        this.pose = 'punch2';
        this.actionDuration = 0.22;
      } else if (this.comboStep === 3) {
        this.actionKind = 'combo3';
        this.pose = 'spin_kick';
        this.actionDuration = 0.28;
      } else {
        this.actionKind = 'combo4';
        this.pose = 'heavy_smash';
        this.actionDuration = 0.34;
      }
      this.actionTimer = this.actionDuration;
      this.applyPhysics(dt);
      return;
    }

    // Start Heavy Guard-Break / Launcher / Spike
    if (input.heavyPressed) {
      this.facing = opponent.pos.x >= this.pos.x ? 1 : -1;
      this.actionKind = 'heavy';
      this.pose = 'heavy_smash';
      this.actionDuration = 0.34;
      this.actionTimer = this.actionDuration;
      this.hasDeliveredHit = false;
      this.vel.x = this.facing * 280;
      this.squashX = 1.18;
      this.squashY = 0.86;
      this.applyPhysics(dt);
      return;
    }

    // Movement + True DBZ Aerial Z-Flight!
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const speed = this.isGrounded ? this.config.stats.moveSpeed : this.config.stats.flySpeed;

    if (moveDir !== 0) {
      this.vel.x = moveDir * speed;
      if (this.isGrounded && Math.random() < dt * 10) {
        this.onStepDust?.(this, -moveDir);
      }
    } else {
      this.vel.x *= Math.pow(0.001, dt);
      if (Math.abs(this.vel.x) < 12) this.vel.x = 0;
    }

    if (input.up) {
      if (this.isGrounded) {
        this.vel.y = -470;
        this.isGrounded = false;
        this.isFlying = true;
        this.squashX = 0.85;
        this.squashY = 1.18;
        this.onStepDust?.(this, 0);
      } else {
        // Z-Flight upward thrust!
        this.isFlying = true;
        this.vel.y = Math.max(-380, this.vel.y - 1250 * dt);
      }
    } else if (input.down && !this.isGrounded) {
      this.isFlying = false;
      this.vel.y = Math.min(580, this.vel.y + 1500 * dt);
    } else if (this.isFlying && !this.isGrounded) {
      // Hover smoothly in mid-air like DBZ!
      this.vel.y *= Math.pow(0.004, dt);
    }

    this.pose = !this.isGrounded ? 'fly' : Math.abs(this.vel.x) > 40 ? 'run' : 'idle';
    this.updateYaw(dt);
    this.applyPhysics(dt);
  }

  private updateYaw(dt: number): void {
    const targetYaw = this.facing === 1 ? 0.18 : Math.PI - 0.18;
    let diff = targetYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * 14);
  }

  private applyPhysics(dt: number): void {
    if (!this.isGrounded && !this.isFlying) {
      this.vel.y += 1260 * dt;
    }

    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;

    // Arena horizontal walls
    if (this.pos.x < ARENA_LEFT) {
      this.pos.x = ARENA_LEFT;
      if (this.actionKind === 'hurt' && this.vel.x < -280) {
        this.vel.x *= -0.55;
      } else {
        this.vel.x = 0;
      }
    } else if (this.pos.x > ARENA_RIGHT) {
      this.pos.x = ARENA_RIGHT;
      if (this.actionKind === 'hurt' && this.vel.x > 280) {
        this.vel.x *= -0.55;
      } else {
        this.vel.x = 0;
      }
    }

    // Ceiling clamp
    if (this.pos.y < ARENA_CEILING) {
      this.pos.y = ARENA_CEILING;
      this.vel.y = Math.max(0, this.vel.y);
    }

    // Ground collision + bounce on spikes!
    if (this.pos.y >= ARENA_GROUND_Y) {
      if (!this.isGrounded && this.vel.y > 420 && this.actionKind === 'hurt') {
        // Dramatic DBZ floor bounce & crater!
        this.pos.y = ARENA_GROUND_Y;
        this.vel.y = -this.vel.y * 0.48;
        this.onGroundSlam?.(this);
      } else {
        if (!this.isGrounded) {
          this.squashX = 1.16;
          this.squashY = 0.86;
        }
        this.pos.y = ARENA_GROUND_Y;
        this.vel.y = 0;
        this.isGrounded = true;
        this.isFlying = false;
      }
    }
  }

  toHudSnapshot(): FighterHudSnapshot {
    const nextUnlockXp: number | null =
      this.unlockedTier < 3 ? UNLOCK_THRESHOLDS[this.unlockedTier as 0 | 1 | 2] : null;
    return {
      id: this.config.id,
      name: this.config.name,
      title: this.config.title,
      awakeningTitle: this.config.awakeningTitle,
      hp: Math.max(0, Math.round(this.hp)),
      maxHp: this.maxHp,
      ki: Math.round(this.ki),
      maxKi: this.maxKi,
      masteryXp: Math.round(this.masteryXp),
      nextUnlockXp,
      unlockedTier: this.unlockedTier,
      awakened: this.awakened,
      comboCount: this.comboCounter,
      powerLevel: this.getPowerLevel(),
      abilityCooldowns: [...this.abilityCooldowns] as [number, number, number],
      abilityMaxCooldowns: [
        this.config.abilities[0].cooldown,
        this.config.abilities[1].cooldown,
        this.config.abilities[2].cooldown,
      ],
      abilityKiCosts: [
        this.config.abilities[0].kiCost,
        this.config.abilities[1].kiCost,
        this.config.abilities[2].kiCost,
      ],
      accentColor: this.awakened ? this.style.palette.superAura : this.style.palette.primary,
    };
  }
}
