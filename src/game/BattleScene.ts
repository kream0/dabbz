import * as ex from 'excalibur';
import { soundEngine } from '../audio/soundEngine';
import { ARENAS } from '../data/arenas';
import type {
  AbilityDef,
  ArenaConfig,
  ClashSnapshot,
  MatchConfig,
  MatchHudState,
  ParametricStyle,
} from '../data/types';
import { VfxManager, type ActiveBeamVfx } from '../engine/vfxCanvas';
import { AIController } from './AIController';
import { BattleHudActor, type VictoryOverlayData } from './BattleHudActor';
import {
  ARENA_GROUND_Y,
  ARENA_LEFT,
  ARENA_RIGHT,
  FighterActor,
  emptyInput,
  type AbilityUnlockEvent,
  type AttackHitbox,
  type FighterInputState,
} from './FighterActor';
import { ProjectileActor } from './ProjectileActor';
import { PropActor } from './PropActor';
import { touchController } from './TouchController';

export interface BattleCallbacks {
  onMatchEnd: (result: {
    winner: 1 | 2 | 0;
    p1Mastery: number;
    p1MaxCombo: number;
    p1ClashesWon: number;
    p2Mastery: number;
    config: MatchConfig;
  }) => VictoryOverlayData;
  onRematch: () => void;
  onNextArcade: () => void;
  onReturnSelect: () => void;
  onOpenForge: () => void;
}

interface ActiveBeamState {
  owner: FighterActor;
  ability: AbilityDef;
  vfx: ActiveBeamVfx;
  hitTick: number;
  guardBreak: boolean;
}

export class BattleScene extends ex.Scene {
  private config!: MatchConfig;
  private p1Style!: ParametricStyle;
  private p2Style!: ParametricStyle;
  private callbacks!: BattleCallbacks;

  private arena!: ArenaConfig;
  private vfx = new VfxManager();
  private hud!: BattleHudActor;
  private p1!: FighterActor;
  private p2!: FighterActor;
  private props: PropActor[] = [];
  private projectiles: ProjectileActor[] = [];
  private activeBeams: ActiveBeamState[] = [];
  private aiController: AIController | null = null;

  private matchTimer = 99;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private roundOver = false;
  private roundOverDelay = 0;
  private winner: 1 | 2 | 0 | null = null;
  private paused = false;

  // Beam clash state
  private clash: ClashSnapshot = {
    active: false,
    balance: 0,
    timeLeft: 0,
    p1Color: '#38BDF8',
    p2Color: '#FACC15',
  };
  private clashAiPushTimer = 0;

  // Input edge tracking
  private prevKeys = new Set<ex.Keys>();
  private hudEmitAccum = 0;
  private boundPointerDown?: (e: PointerEvent) => void;
  private boundKeyDown?: (e: KeyboardEvent) => void;

  configure(
    config: MatchConfig,
    p1Style: ParametricStyle,
    p2Style: ParametricStyle,
    callbacks: BattleCallbacks
  ): void {
    this.config = config;
    this.p1Style = p1Style;
    this.p2Style = p2Style;
    this.callbacks = callbacks;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (this.hud) this.hud.paused = paused;
  }

  /** Allows Training / Sandbox quick-unlock or style live update */
  unlockAllForPlayer(slot: 1 | 2): void {
    const f = slot === 1 ? this.p1 : this.p2;
    if (!f) return;
    f.addMasteryXp(600);
    f.ki = f.maxKi;
  }

  refillBoth(): void {
    if (!this.p1 || !this.p2) return;
    this.p1.hp = this.p1.maxHp;
    this.p1.ki = this.p1.maxKi;
    this.p2.hp = this.p2.maxHp;
    this.p2.ki = this.p2.maxKi;
  }

  override onActivate(ctx: ex.SceneActivationContext): void {
    this.clear();
    this.vfx.clear();
    this.props = [];
    this.projectiles = [];
    this.activeBeams = [];
    this.prevKeys.clear();
    this.matchTimer = 99;
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;
    this.roundOver = false;
    this.roundOverDelay = 0;
    this.winner = null;
    this.paused = false;
    this.clash.active = false;
    this.clash.balance = 0;

    this.arena = ARENAS[this.config.arenaId];

    // Kick off CC0 battle music (or Boss track on Arcade Final Stage!)
    soundEngine.setMusic(
      this.config.mode === 'arcade' && (this.config.arcadeStage ?? 0) >= 2 ? 'boss' : 'battle'
    );

    // 1. Arena Backdrop Excalibur Actor (z = 0)
    const backdrop = new ex.Actor({
      pos: ex.vec(640, 360),
      width: 1280,
      height: 720,
      anchor: ex.vec(0.5, 0.5),
      collisionType: ex.CollisionType.PreventCollision,
      z: 0,
    });
    backdrop.graphics.use(
      new ex.Canvas({
        width: 1280,
        height: 720,
        cache: true,
        draw: (c) => this.drawArenaBackdrop(c, this.arena),
      })
    );
    this.add(backdrop);

    // 2. Back VFX Actor (craters + vanish afterimages, z = 5)
    const backVfx = new ex.Actor({
      pos: ex.vec(640, 360),
      width: 1280,
      height: 720,
      anchor: ex.vec(0.5, 0.5),
      collisionType: ex.CollisionType.PreventCollision,
      z: 5,
    });
    backVfx.graphics.use(
      new ex.Canvas({
        width: 1280,
        height: 720,
        cache: false,
        draw: (c) => this.vfx.drawBackLayer(c),
      })
    );
    this.add(backVfx);

    // 3. Destructible Sprite-Stacked Arena Props (z = 3)
    for (const ps of this.arena.props) {
      const prop = new PropActor(ps.kind, ps.x, ARENA_GROUND_Y + ps.yOffset, ps.scale, ps.hp);
      this.props.push(prop);
      this.add(prop);
    }

    // 4. Fighters (z = 11, 12)
    this.p1 = new FighterActor(1, this.config.p1Id, this.p1Style, 360, this.config.startUnlocked);
    this.p2 = new FighterActor(2, this.config.p2Id, this.p2Style, 920, this.config.startUnlocked);
    this.wireFighter(this.p1);
    this.wireFighter(this.p2);
    this.add(this.p1);
    this.add(this.p2);

    // 5. Front VFX Actor (beams, clash sphere, sparks, bursts, speedlines, z = 25)
    const frontVfx = new ex.Actor({
      pos: ex.vec(640, 360),
      width: 1280,
      height: 720,
      anchor: ex.vec(0.5, 0.5),
      collisionType: ex.CollisionType.PreventCollision,
      z: 25,
    });
    frontVfx.graphics.use(
      new ex.Canvas({
        width: 1280,
        height: 720,
        cache: false,
        draw: (c) => {
          const clashPt = this.getClashPoint();
          this.vfx.drawFrontLayer(c, clashPt);
          this.vfx.drawScreenOverlay(c, 1280, 720);
        },
      })
    );
    this.add(frontVfx);

    // 6. Pure-Canvas Screen-Space Sprite Battle HUD (z = 50, unaffected by camera zoom/shake!)
    this.hud = new BattleHudActor();
    this.hud.resetMatch();
    this.hud.onTogglePause = () => this.setPaused(!this.paused);
    this.hud.onRematch = () => this.callbacks.onRematch();
    this.hud.onNextArcade = () => this.callbacks.onNextArcade();
    this.hud.onReturnSelect = () => this.callbacks.onReturnSelect();
    this.hud.onOpenForge = () => this.callbacks.onOpenForge();
    this.hud.onTrainUnlock = () => {
      this.unlockAllForPlayer(1);
      this.unlockAllForPlayer(2);
    };
    this.hud.onTrainRefill = () => this.refillBoth();
    this.add(this.hud);

    this.aiController =
      this.config.mode === 'versus2p' ? null : new AIController(this.config.difficulty);

    this.camera.pos = ex.vec(640, 360);
    this.camera.zoom = 1;
    touchController.setInBattle(true);
    this.emitHud();

    // Pointer clicks for HUD Sprite buttons, Pause menu, and Victory screen
    const canvas = ctx.engine.canvas;
    this.boundPointerDown = (e: PointerEvent) => {
      soundEngine.unlock();
      const rect = canvas.getBoundingClientRect();
      const lx = ((e.clientX - rect.left) / rect.width) * 1280;
      const ly = ((e.clientY - rect.top) / rect.height) * 720;
      this.hud.handlePointerDown(lx, ly);
    };
    this.boundKeyDown = (e: KeyboardEvent) => {
      soundEngine.unlock();
      if (e.code === 'Escape' && !this.hud.victory) {
        this.setPaused(!this.paused);
        soundEngine.playUiClick();
      } else if (e.code === 'KeyM') {
        soundEngine.toggleMute();
      } else if (e.code === 'Enter' && this.hud.victory) {
        if (this.hud.victory.isArcadeNext) this.callbacks.onNextArcade();
        else this.callbacks.onRematch();
      }
    };
    canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('keydown', this.boundKeyDown);
  }

  override onDeactivate(ctx: ex.SceneActivationContext): void {
    touchController.setInBattle(false);
    const canvas = ctx.engine.canvas;
    if (this.boundPointerDown) canvas.removeEventListener('pointerdown', this.boundPointerDown);
    if (this.boundKeyDown) window.removeEventListener('keydown', this.boundKeyDown);
  }

  private wireFighter(fighter: FighterActor): void {
    fighter.onMeleeHitCheck = (attacker, hitbox) => this.handleMeleeHit(attacker, hitbox);
    fighter.onAbilityCast = (caster, ab) => this.handleNonBeamAbility(caster, ab);
    fighter.onBeamReleased = (caster, ab) => this.handleBeamReleased(caster, ab);
    fighter.onVanish = (caster) => this.handleVanish(caster);
    fighter.onAbilityUnlocked = (ev) => {
      soundEngine.playAbilityUnlock(ev.tier);
      touchController.haptic(ev.tier === 3 ? [35, 30, 60] : 28);
      this.vfx.triggerFlash(ev.tier === 3 ? '#FDE047' : ev.ability.accentColor, ev.tier === 3 ? 0.55 : 0.28);
      this.vfx.spawnHitSparks(fighter.pos.x, fighter.pos.y - 50, ev.ability.accentColor, ev.tier === 3 ? 28 : 16, true);
      if (ev.tier === 3) {
        this.shakeIntensity = Math.max(this.shakeIntensity, 14);
        this.vfx.speedlineIntensity = 1.0;
        this.hitstopTimer = 0.09;
        soundEngine.setMusic('boss');
      }
      this.hud.triggerUnlockBanner(ev);
    };
    fighter.onAuraEmit = (caster, charging) => {
      const col = caster.awakened ? caster.style.palette.superAura : caster.style.palette.aura;
      this.vfx.spawnAuraFlame(caster.pos.x, caster.pos.y, col, caster.awakened);
      if (charging) {
        soundEngine.playKiChargeTick(caster.ki / caster.maxKi);
        this.shakeIntensity = Math.max(this.shakeIntensity, caster.awakened ? 2.5 : 1.3);
      }
    };
    fighter.onStepDust = (caster, dir) => {
      this.vfx.spawnDust(caster.pos.x, caster.pos.y, dir, 3);
    };
    fighter.onGroundSlam = (caster) => {
      soundEngine.playHit(true);
      this.shakeIntensity = Math.max(this.shakeIntensity, 12);
      this.vfx.spawnCrater(caster.pos.x, ARENA_GROUND_Y, 56);
      this.vfx.spawnHitSparks(caster.pos.x, ARENA_GROUND_Y - 6, '#F59E0B', 16, true);
      this.vfx.spawnImpactBurst(caster.pos.x, ARENA_GROUND_Y - 38, 'CRATER!', '#FBBF24', 1.05);
    };
  }

  private getOpponent(f: FighterActor): FighterActor {
    return f.playerSlot === 1 ? this.p2 : this.p1;
  }

  private handleVanish(caster: FighterActor): void {
    const opp = this.getOpponent(caster);
    soundEngine.playVanish();
    this.vfx.spawnAfterimage(
      caster.pos.x,
      caster.pos.y,
      caster.awakened ? caster.style.palette.superAura : caster.style.palette.aura,
      caster.facing
    );
    const behindX = Math.max(
      ARENA_LEFT + 20,
      Math.min(ARENA_RIGHT - 20, opp.pos.x - opp.facing * 92)
    );
    caster.pos.x = behindX;
    caster.pos.y = opp.pos.y;
    caster.vel = ex.vec(0, 0);
    caster.facing = opp.pos.x >= caster.pos.x ? 1 : -1;
    caster.isGrounded = opp.isGrounded;
    caster.isFlying = !opp.isGrounded;
    this.vfx.spawnHitSparks(caster.pos.x, caster.pos.y - 48, '#FFFFFF', 10, false);
    this.vfx.speedlineIntensity = Math.max(this.vfx.speedlineIntensity, 0.55);
  }

  private handleMeleeHit(attacker: FighterActor, hb: AttackHitbox): void {
    const opp = this.getOpponent(attacker);

    // Check destructible props in melee range!
    this.damagePropsAt(hb.x, hb.y, hb.radius + 14, hb.damage * 0.8);

    const oppCenter = opp.getCenter();
    const dist = Math.hypot(oppCenter.x - hb.x, oppCenter.y - hb.y);
    if (dist > hb.radius + 36) return;

    const outcome = opp.takeHit(
      hb.damage,
      hb.knockbackX,
      hb.knockbackY,
      attacker.pos.x,
      hb.guardBreak,
      hb.heavy ? 0.42 : 0.24
    );

    if (outcome === 'hit') {
      soundEngine.playHit(hb.heavy);
      attacker.registerComboHit();
      attacker.ki = Math.min(attacker.maxKi, attacker.ki + (hb.heavy ? 11 : 6));
      attacker.addMasteryXp((hb.heavy ? 30 : 20) + Math.min(18, attacker.comboCounter * 3));
      this.hitstopTimer = Math.max(this.hitstopTimer, hb.hitstop);
      this.shakeIntensity = Math.max(this.shakeIntensity, hb.heavy ? 12 : 4.5);
      const sparkCol = attacker.awakened
        ? attacker.style.palette.superAura
        : attacker.style.palette.accent;
      this.vfx.spawnHitSparks(oppCenter.x, oppCenter.y, sparkCol, hb.heavy ? 20 : 11, hb.heavy);
      this.vfx.spawnImpactBurst(
        oppCenter.x + (Math.random() - 0.5) * 24,
        oppCenter.y - 34,
        hb.label,
        hb.heavy ? '#FACC15' : '#F8FAFC',
        hb.heavy ? 1.2 : 0.92
      );
      if (hb.heavy) {
        this.vfx.speedlineIntensity = Math.max(this.vfx.speedlineIntensity, 0.65);
      }
    } else if (outcome === 'blocked') {
      soundEngine.playHit(false);
      this.vfx.spawnHitSparks(oppCenter.x, oppCenter.y, '#FACC15', 8, false);
      this.vfx.spawnImpactBurst(oppCenter.x, oppCenter.y - 32, 'GUARD', '#FDE047', 0.85);
    } else if (outcome === 'deflected') {
      soundEngine.playDeflect();
      attacker.vel.x = -attacker.facing * 240;
      this.hitstopTimer = 0.08;
      this.vfx.spawnHitSparks(oppCenter.x, oppCenter.y, '#38BDF8', 18, true);
      this.vfx.spawnImpactBurst(oppCenter.x, oppCenter.y - 36, 'PARRY!', '#38BDF8', 1.15);
    }
  }

  private handleNonBeamAbility(caster: FighterActor, ab: AbilityDef): void {
    const opp = this.getOpponent(caster);
    const origin = caster.getCenter();
    const dir = caster.facing;

    if (ab.id === 'ki_volley') {
      // Kairo Ability I: 3 homing golden Ki orbs!
      soundEngine.playKiBlast();
      for (let i = -1; i <= 1; i++) {
        this.spawnProjectile({
          ownerSlot: caster.playerSlot,
          kind: 'ki_orb',
          x: origin.x + dir * 42,
          y: origin.y + i * 24,
          vx: dir * 470,
          vy: i * 155,
          radius: 13,
          damage: Math.round(ab.damage / 2.6),
          color: ab.accentColor,
          homingStrength: 5.5,
          life: 2.3,
        });
      }
    } else if (ab.id === 'instant_strike') {
      // Kairo Ability II: Instant Transmission behind opponent + crushing spike!
      soundEngine.playVanish();
      this.vfx.spawnAfterimage(caster.pos.x, caster.pos.y, '#38BDF8', caster.facing);
      caster.pos.x = Math.max(ARENA_LEFT + 30, Math.min(ARENA_RIGHT - 30, opp.pos.x - opp.facing * 68));
      caster.pos.y = Math.max(ARENA_GROUND_Y - 260, opp.pos.y - 40);
      caster.facing = opp.pos.x >= caster.pos.x ? 1 : -1;
      this.vfx.triggerFlash('#38BDF8', 0.25);
      this.vfx.speedlineIntensity = 0.85;
      this.handleMeleeHit(caster, {
        x: opp.pos.x,
        y: opp.pos.y - 48,
        radius: 95,
        damage: Math.round(ab.damage * (caster.awakened ? 1.18 : 1)),
        knockbackX: caster.facing * 420,
        knockbackY: 540,
        heavy: true,
        hitstop: 0.09,
        label: 'Z-SPIKE!',
        guardBreak: true,
      });
    } else if (ab.id === 'royal_barrage') {
      // Vexor Ability I: 6-shot rapid golden barrage fan!
      soundEngine.playKiBlast();
      for (let i = 0; i < 6; i++) {
        const spread = (i - 2.5) * 0.14;
        const spd = 540 + (i % 2) * 90;
        this.spawnProjectile({
          ownerSlot: caster.playerSlot,
          kind: 'ki_orb',
          x: origin.x + dir * 44,
          y: origin.y + (i - 2.5) * 10,
          vx: Math.cos(spread) * dir * spd,
          vy: Math.sin(spread) * spd,
          radius: 11,
          damage: Math.round(ab.damage / 4.2),
          color: ab.accentColor,
          homingStrength: 1.4,
          life: 1.7,
        });
      }
    } else if (ab.id === 'hellzone_orbs') {
      // Zelos Ability I: 4 floating trap orbs placed around opponent that converge!
      soundEngine.playKiBlast();
      const targetPos = opp.getCenter();
      const offsets: [number, number][] = [
        [-135, -75],
        [135, -75],
        [-125, 55],
        [125, 55],
      ];
      for (const [ox, oy] of offsets) {
        this.spawnProjectile({
          ownerSlot: caster.playerSlot,
          kind: 'hellzone_orb',
          x: Math.max(ARENA_LEFT, Math.min(ARENA_RIGHT, targetPos.x + ox)),
          y: Math.max(130, Math.min(ARENA_GROUND_Y - 24, targetPos.y + oy)),
          vx: 0,
          vy: 0,
          radius: 14,
          damage: Math.round(ab.damage / 3.1),
          color: ab.accentColor,
          hoverDelay: 0.65,
          life: 2.6,
        });
      }
      this.vfx.spawnImpactBurst(targetPos.x, targetPos.y - 90, 'HELLZONE!', '#FDE047', 1.0);
    } else if (ab.id === 'demon_slam') {
      // Zelos Ability II: Expanding emerald pulse that reflects projectiles & breaks guard!
      soundEngine.playBeamFire();
      this.shakeIntensity = Math.max(this.shakeIntensity, 12);
      this.vfx.spawnHitSparks(origin.x, origin.y, '#34D399', 26, true);
      // Reflect all enemy projectiles within 240px!
      for (const p of this.projectiles) {
        if (!p.isKilled && p.ownerSlot !== caster.playerSlot) {
          if (p.pos.distance(origin) < 250) {
            p.deflect(caster.playerSlot);
            soundEngine.playDeflect();
          }
        }
      }
      this.handleMeleeHit(caster, {
        x: origin.x,
        y: origin.y,
        radius: 175,
        damage: Math.round(ab.damage * (caster.awakened ? 1.18 : 1)),
        knockbackX: (opp.pos.x >= caster.pos.x ? 1 : -1) * 540,
        knockbackY: -360,
        heavy: true,
        hitstop: 0.085,
        label: 'DEMON PULSE!',
        guardBreak: true,
      });
    } else if (ab.id === 'death_laser') {
      // Kryos Ability I: Instant full-arena pinpoint ruby finger laser!
      soundEngine.playKiBlast();
      const targetY = origin.y - 8;
      const endX = dir === 1 ? ARENA_RIGHT + 40 : ARENA_LEFT - 40;
      this.vfx.spawnLaser(origin.x + dir * 32, targetY, endX, targetY, ab.accentColor);
      this.damagePropsAlongRow(origin.x, endX, targetY, 60);

      const oppC = opp.getCenter();
      const inFront = dir === 1 ? oppC.x >= origin.x : oppC.x <= origin.x;
      if (inFront && Math.abs(oppC.y - targetY) < 62) {
        const res = opp.takeHit(
          Math.round(ab.damage * (caster.awakened ? 1.18 : 1)),
          dir * 260,
          -90,
          caster.pos.x,
          false,
          0.32
        );
        if (res === 'hit') {
          soundEngine.playHit(true);
          caster.registerComboHit();
          caster.addMasteryXp(28);
          this.vfx.spawnHitSparks(oppC.x, targetY, '#F43F5E', 16, true);
          this.vfx.spawnImpactBurst(oppC.x, targetY - 28, 'SNIPED!', '#FB7185', 1.0);
        }
      }
    } else if (ab.id === 'razor_saucer') {
      // Kryos Ability II: Spinning voxel-stacked guard-piercing boomerang disc!
      soundEngine.playKiBlast();
      this.spawnProjectile({
        ownerSlot: caster.playerSlot,
        kind: 'razor_saucer',
        x: origin.x + dir * 48,
        y: origin.y - 10,
        vx: dir * 560,
        vy: -30,
        radius: 26,
        damage: Math.round(ab.damage * (caster.awakened ? 1.18 : 1)),
        color: ab.accentColor,
        piercesGuard: true,
        boomerang: true,
        life: 2.2,
      });
    } else if (ab.id === 'supernova_core') {
      // Kryos Ability III: Colossal rotating voxel magma star!
      soundEngine.playBeamFire();
      this.vfx.triggerFlash('#FB923C', 0.35);
      this.vfx.speedlineIntensity = 1.0;
      this.shakeIntensity = Math.max(this.shakeIntensity, 14);
      const targetVec = opp.getCenter().sub(ex.vec(origin.x, origin.y - 90)).normalize();
      this.spawnProjectile({
        ownerSlot: caster.playerSlot,
        kind: 'supernova',
        x: origin.x + dir * 32,
        y: Math.max(150, origin.y - 95),
        vx: targetVec.x * 360,
        vy: targetVec.y * 360,
        radius: 56,
        damage: Math.round(ab.damage * 1.15),
        color: '#F97316',
        homingStrength: 2.2,
        piercesGuard: true,
        life: 3.4,
      });
      this.vfx.spawnImpactBurst(origin.x, origin.y - 135, 'SUPERNOVA!', '#FB923C', 1.35);
    }
  }

  private handleBeamReleased(caster: FighterActor, ab: AbilityDef): void {
    soundEngine.playBeamFire();
    this.shakeIntensity = Math.max(this.shakeIntensity, ab.isUltimate ? 16 : 10);
    this.vfx.triggerFlash(ab.accentColor, ab.isUltimate ? 0.35 : 0.2);
    this.vfx.speedlineIntensity = Math.max(this.vfx.speedlineIntensity, ab.isUltimate ? 1.0 : 0.7);

    const origin = caster.getCenter();
    const ox = origin.x + caster.facing * 42;
    const oy = origin.y - 6;
    const endX = caster.facing === 1 ? ARENA_RIGHT + 80 : ARENA_LEFT - 80;

    const beamVfx: ActiveBeamVfx = {
      ownerSlot: caster.playerSlot,
      originX: ox,
      originY: oy,
      endX,
      endY: oy,
      width: ab.isUltimate ? 64 : 38,
      color: ab.accentColor,
      coreColor: '#FFFFFF',
      isSpiral: ab.id === 'spiral_cannon',
      life: ab.isUltimate ? 0.95 : 0.62,
      maxLife: ab.isUltimate ? 0.95 : 0.62,
    };
    this.vfx.beams.push(beamVfx);
    this.activeBeams.push({
      owner: caster,
      ability: ab,
      vfx: beamVfx,
      hitTick: 0,
      guardBreak: ab.id === 'spiral_cannon' || Boolean(ab.isUltimate),
    });

    this.vfx.spawnImpactBurst(ox, oy - 48, ab.shortName + '!', ab.accentColor, ab.isUltimate ? 1.3 : 1.05);

    // Check if BOTH fighters have opposing active beams -> TRIGGER BEAM CLASH!!
    if (this.activeBeams.length >= 2) {
      const b1 = this.activeBeams.find((b) => b.owner.playerSlot === 1);
      const b2 = this.activeBeams.find((b) => b.owner.playerSlot === 2);
      if (b1 && b2 && b1.owner.facing !== b2.owner.facing && Math.abs(b1.vfx.originY - b2.vfx.originY) < 120) {
        this.startBeamClash(b1, b2);
      }
    }
  }

  private startBeamClash(b1: ActiveBeamState, b2: ActiveBeamState): void {
    this.clash.active = true;
    this.clash.balance = 0;
    this.clash.timeLeft = 3.2;
    this.clash.p1Color = b1.ability.accentColor;
    this.clash.p2Color = b2.ability.accentColor;
    b1.vfx.life = 3.4;
    b1.vfx.maxLife = 3.4;
    b2.vfx.life = 3.4;
    b2.vfx.maxLife = 3.4;
    this.vfx.triggerFlash('#FFFFFF', 0.65);
    this.vfx.speedlineIntensity = 1.0;
    this.shakeIntensity = 18;
    const midX = (b1.vfx.originX + b2.vfx.originX) * 0.5;
    const midY = (b1.vfx.originY + b2.vfx.originY) * 0.5;
    this.vfx.spawnImpactBurst(midX, midY - 60, 'BEAM CLASH!!', '#FFFFFF', 1.5);
  }

  private getClashPoint(): { x: number; y: number; color1: string; color2: string; radius: number } | null {
    if (!this.clash.active) return null;
    const b1 = this.activeBeams.find((b) => b.owner.playerSlot === 1);
    const b2 = this.activeBeams.find((b) => b.owner.playerSlot === 2);
    if (!b1 || !b2) return null;
    const t = (this.clash.balance + 1) * 0.5; // 0 = at P1, 1 = at P2
    const x = b1.vfx.originX + (b2.vfx.originX - b1.vfx.originX) * t;
    const y = (b1.vfx.originY + b2.vfx.originY) * 0.5;
    return {
      x,
      y,
      color1: this.clash.p1Color,
      color2: this.clash.p2Color,
      radius: 48,
    };
  }

  private spawnProjectile(cfg: ConstructorParameters<typeof ProjectileActor>[0]): void {
    const targetFighter = cfg.ownerSlot === 1 ? this.p2 : this.p1;
    const proj = new ProjectileActor(cfg, () =>
      targetFighter && !targetFighter.isKilled ? targetFighter.getCenter() : null
    );
    this.projectiles.push(proj);
    this.add(proj);
  }

  private damagePropsAt(x: number, y: number, radius: number, damage: number): void {
    for (const prop of this.props) {
      if (prop.destroyed) continue;
      const px = prop.pos.x;
      const py = prop.pos.y - 44;
      if (Math.hypot(px - x, py - y) < radius + 34) {
        const debris = prop.takeDamage(damage);
        if (debris) {
          soundEngine.playPropShatter();
          this.vfx.spawnVoxelDebris(prop.pos.x, prop.pos.y, debris, 20);
          this.shakeIntensity = Math.max(this.shakeIntensity, 8);
        }
      }
    }
  }

  private damagePropsAlongRow(x1: number, x2: number, y: number, damage: number): void {
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    for (const prop of this.props) {
      if (prop.destroyed) continue;
      if (prop.pos.x >= minX && prop.pos.x <= maxX && Math.abs(prop.pos.y - 44 - y) < 88) {
        const debris = prop.takeDamage(damage);
        if (debris) {
          soundEngine.playPropShatter();
          this.vfx.spawnVoxelDebris(prop.pos.x, prop.pos.y, debris, 22);
        }
      }
    }
  }

  private readKeyboard(engine: ex.Engine, slot: 1 | 2): FighterInputState {
    const kb = engine.input.keyboard;
    const held = (k: ex.Keys) => kb.isHeld(k);
    const pressed = (k: ex.Keys) =>
      kb.wasPressed(k) || (kb.isHeld(k) && !this.prevKeys.has(k));

    const inp = emptyInput();
    if (slot === 1) {
      const singlePlayer = this.config.mode !== 'versus2p';
      inp.left = held(ex.Keys.A) || (singlePlayer && held(ex.Keys.Left));
      inp.right = held(ex.Keys.D) || (singlePlayer && held(ex.Keys.Right));
      inp.up = held(ex.Keys.W) || (singlePlayer && held(ex.Keys.Up));
      inp.down = held(ex.Keys.S) || (singlePlayer && held(ex.Keys.Down));
      inp.lightPressed = pressed(ex.Keys.J) || pressed(ex.Keys.F);
      inp.heavyPressed = pressed(ex.Keys.K) || pressed(ex.Keys.G);
      inp.chargeHeld = held(ex.Keys.L) || held(ex.Keys.H);
      inp.guardHeld = held(ex.Keys.Space) || held(ex.Keys.Q);
      inp.guardJustPressed = pressed(ex.Keys.Space) || pressed(ex.Keys.Q);
      inp.vanishPressed = pressed(ex.Keys.ShiftLeft) || pressed(ex.Keys.E);
      inp.abilityPressed = [
        pressed(ex.Keys.U) || pressed(ex.Keys.Digit1),
        pressed(ex.Keys.I) || pressed(ex.Keys.Digit2),
        pressed(ex.Keys.O) || pressed(ex.Keys.Digit3),
      ];
    } else {
      inp.left = held(ex.Keys.Left);
      inp.right = held(ex.Keys.Right);
      inp.up = held(ex.Keys.Up);
      inp.down = held(ex.Keys.Down);
      inp.lightPressed = pressed(ex.Keys.Numpad1) || pressed(ex.Keys.Comma);
      inp.heavyPressed = pressed(ex.Keys.Numpad2) || pressed(ex.Keys.Period);
      inp.chargeHeld = held(ex.Keys.Numpad3) || held(ex.Keys.Slash);
      inp.guardHeld = held(ex.Keys.Numpad0) || held(ex.Keys.Semicolon);
      inp.guardJustPressed = pressed(ex.Keys.Numpad0) || pressed(ex.Keys.Semicolon);
      inp.vanishPressed = pressed(ex.Keys.Enter) || pressed(ex.Keys.Quote);
      inp.abilityPressed = [
        pressed(ex.Keys.Numpad4) || pressed(ex.Keys.Digit7),
        pressed(ex.Keys.Numpad5) || pressed(ex.Keys.Digit8),
        pressed(ex.Keys.Numpad6) || pressed(ex.Keys.Digit9),
      ];
    }
    return inp;
  }

  private snapshotPrevKeys(engine: ex.Engine): void {
    const kb = engine.input.keyboard;
    this.prevKeys.clear();
    const watched: ex.Keys[] = [
      ex.Keys.A, ex.Keys.D, ex.Keys.W, ex.Keys.S,
      ex.Keys.J, ex.Keys.K, ex.Keys.L, ex.Keys.F, ex.Keys.G, ex.Keys.H,
      ex.Keys.U, ex.Keys.I, ex.Keys.O, ex.Keys.Q, ex.Keys.E,
      ex.Keys.Space, ex.Keys.ShiftLeft,
      ex.Keys.Digit1, ex.Keys.Digit2, ex.Keys.Digit3,
      ex.Keys.Digit7, ex.Keys.Digit8, ex.Keys.Digit9,
      ex.Keys.Left, ex.Keys.Right, ex.Keys.Up, ex.Keys.Down,
      ex.Keys.Numpad0, ex.Keys.Numpad1, ex.Keys.Numpad2, ex.Keys.Numpad3,
      ex.Keys.Numpad4, ex.Keys.Numpad5, ex.Keys.Numpad6,
      ex.Keys.Comma, ex.Keys.Period, ex.Keys.Slash, ex.Keys.Semicolon, ex.Keys.Quote, ex.Keys.Enter,
    ];
    for (const k of watched) {
      if (kb.isHeld(k)) this.prevKeys.add(k);
    }
  }

  override onPreUpdate(engine: ex.Engine, delta: number): void {
    if (this.paused) {
      this.snapshotPrevKeys(engine);
      return;
    }

    const dt = Math.min(0.05, delta / 1000);

    // Hitstop freeze for crisp anime impact feel!
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateCamera(dt);
      this.snapshotPrevKeys(engine);
      return;
    }

    const p1Input = this.roundOver ? emptyInput() : this.readKeyboard(engine, 1);
    if (!this.roundOver) {
      touchController.mergeIntoInput(p1Input);
    }
    const p2Input = this.roundOver
      ? emptyInput()
      : this.aiController
        ? this.aiController.computeInput(dt, this.p2, this.p1)
        : this.readKeyboard(engine, 2);

    // --- BEAM CLASH TUG-OF-WAR ---
    if (this.clash.active) {
      this.updateBeamClash(dt, p1Input, p2Input);
    }

    // Step Fighters
    this.p1.stepFighter(dt, p1Input, this.p2, this.clash.active);
    this.p2.stepFighter(dt, p2Input, this.p1, this.clash.active);

    // Prevent fighter overlap when both are grounded & close
    const sep = this.p2.pos.x - this.p1.pos.x;
    if (Math.abs(sep) < 42 && Math.abs(this.p2.pos.y - this.p1.pos.y) < 60 && !this.roundOver) {
      const push = (42 - Math.abs(sep)) * 0.5 * (sep >= 0 ? 1 : -1);
      this.p1.pos.x = Math.max(ARENA_LEFT, this.p1.pos.x - push);
      this.p2.pos.x = Math.min(ARENA_RIGHT, this.p2.pos.x + push);
    }

    // Update Active Beams (if not locked in clash)
    if (!this.clash.active) {
      this.updateActiveBeams(dt);
    }

    // Update Projectiles & Collisions
    this.updateProjectiles();

    // Update VFX
    this.vfx.update(dt, ARENA_GROUND_Y);

    // Match timer & KO detection (Training mode auto-regenerates HP!)
    if (!this.roundOver && !this.clash.active) {
      if (this.config.mode === 'training') {
        if (this.p2.hp < this.p2.maxHp && this.p2.actionKind !== 'hurt') {
          this.p2.hp = Math.min(this.p2.maxHp, this.p2.hp + 160 * dt);
        }
        if (this.p1.hp < 150) this.p1.hp = this.p1.maxHp;
      } else {
        this.matchTimer = Math.max(0, this.matchTimer - dt);
        if (this.p1.hp <= 0 || this.p2.hp <= 0 || this.matchTimer <= 0) {
          this.concludeMatch();
        }
      }
    } else if (this.roundOver) {
      this.roundOverDelay -= dt;
    }

    this.updateCamera(dt);

    // Push HUD snapshot smoothly (~30Hz)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.032) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.snapshotPrevKeys(engine);
  }

  private updateBeamClash(dt: number, p1In: FighterInputState, p2In: FighterInputState): void {
    this.clash.timeLeft -= dt;
    this.shakeIntensity = Math.max(this.shakeIntensity, 9);
    this.vfx.speedlineIntensity = 0.9;

    // P1 mash check (Light, Heavy, Guard, or Ability keys all count!)
    if (p1In.lightPressed || p1In.heavyPressed || p1In.guardJustPressed || p1In.abilityPressed.some(Boolean)) {
      this.clash.balance += 0.14;
      soundEngine.playKiBlast();
    }

    // P2 mash check (or AI clash push!)
    if (this.aiController) {
      this.clashAiPushTimer -= dt;
      if (this.clashAiPushTimer <= 0) {
        this.clashAiPushTimer =
          this.config.difficulty === 'ascended' ? 0.12 : this.config.difficulty === 'warrior' ? 0.19 : 0.28;
        this.clash.balance -= 0.11;
      }
    } else if (
      p2In.lightPressed ||
      p2In.heavyPressed ||
      p2In.guardJustPressed ||
      p2In.abilityPressed.some(Boolean)
    ) {
      this.clash.balance -= 0.14;
      soundEngine.playKiBlast();
    }

    this.clash.balance = Math.max(-1, Math.min(1, this.clash.balance));

    // Align both beams right into the plasma clash core!
    const cp = this.getClashPoint();
    if (cp) {
      for (const b of this.activeBeams) {
        b.vfx.endX = cp.x;
        b.vfx.endY = cp.y;
      }
      if (Math.random() < 0.65) {
        this.vfx.spawnHitSparks(cp.x, cp.y, Math.random() < 0.5 ? cp.color1 : cp.color2, 4, true);
      }
    }

    if (Math.abs(this.clash.balance) >= 0.96 || this.clash.timeLeft <= 0) {
      const winnerSlot: 1 | 2 = this.clash.balance >= 0 ? 1 : 2;
      const winFighter = winnerSlot === 1 ? this.p1 : this.p2;
      const loseFighter = winnerSlot === 1 ? this.p2 : this.p1;
      winFighter.beamClashesWon += 1;
      winFighter.addMasteryXp(120);
      winFighter.registerComboHit();

      soundEngine.playKO();
      this.vfx.triggerFlash('#FFFFFF', 0.8);
      this.shakeIntensity = 24;
      this.hitstopTimer = 0.14;
      const lc = loseFighter.getCenter();
      this.vfx.spawnHitSparks(lc.x, lc.y, winFighter.style.palette.superAura, 38, true);
      this.vfx.spawnCrater(loseFighter.pos.x, ARENA_GROUND_Y, 84);
      this.vfx.spawnImpactBurst(lc.x, lc.y - 45, 'CLASH WIN!!', '#FACC15', 1.5);
      loseFighter.takeHit(265, winFighter.facing * 640, -340, winFighter.pos.x, true, 0.72);

      this.clash.active = false;
      this.activeBeams.length = 0;
      this.vfx.beams.length = 0;
      this.p1.actionKind = this.p1.hp > 0 ? 'none' : 'ko';
      this.p2.actionKind = this.p2.hp > 0 ? 'none' : 'ko';
    }
  }

  private updateActiveBeams(dt: number): void {
    for (let i = this.activeBeams.length - 1; i >= 0; i--) {
      const b = this.activeBeams[i];
      b.vfx.life -= dt;
      b.hitTick -= dt;

      if (b.vfx.life <= 0) {
        const vidx = this.vfx.beams.indexOf(b.vfx);
        if (vidx >= 0) this.vfx.beams.splice(vidx, 1);
        this.activeBeams.splice(i, 1);
        continue;
      }

      const origin = b.owner.getCenter();
      b.vfx.originX = origin.x + b.owner.facing * 42;
      b.vfx.originY = origin.y - 6;
      b.vfx.endX = b.owner.facing === 1 ? ARENA_RIGHT + 80 : ARENA_LEFT - 80;
      b.vfx.endY = b.vfx.originY;

      // Destroy arena props caught in the beam!
      this.damagePropsAlongRow(b.vfx.originX, b.vfx.endX, b.vfx.originY, 160 * dt);

      if (b.hitTick <= 0) {
        b.hitTick = 0.14;
        const opp = this.getOpponent(b.owner);
        const oc = opp.getCenter();
        const inFront = b.owner.facing === 1 ? oc.x >= b.vfx.originX : oc.x <= b.vfx.originX;
        if (inFront && Math.abs(oc.y - b.vfx.originY) < b.vfx.width * 0.85 + 32) {
          const tickDmg = Math.round((b.ability.damage / 4.2) * (b.owner.awakened ? 1.15 : 1));
          const res = opp.takeHit(
            tickDmg,
            b.owner.facing * 360,
            -110,
            b.owner.pos.x,
            b.guardBreak,
            0.26
          );
          if (res === 'hit') {
            soundEngine.playHit(true);
            b.owner.registerComboHit();
            b.owner.addMasteryXp(18);
            this.shakeIntensity = Math.max(this.shakeIntensity, 9);
            this.vfx.spawnHitSparks(oc.x, oc.y, b.ability.accentColor, 14, true);
          } else if (res === 'blocked') {
            this.vfx.spawnHitSparks(oc.x, oc.y, '#FACC15', 8, false);
          }
        }
      }
    }
  }

  private updateProjectiles(): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.isKilled) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Arena bounds check
      if (p.pos.x < -80 || p.pos.x > 1360 || p.pos.y < -80 || p.pos.y > ARENA_GROUND_Y + 24) {
        if (p.kind === 'supernova' && p.pos.y >= ARENA_GROUND_Y - 24) {
          this.detonateSupernova(p);
        }
        p.kill();
        this.projectiles.splice(i, 1);
        continue;
      }

      // Check prop destruction
      this.damagePropsAt(p.pos.x, p.pos.y, p.hitRadius, p.damage);

      const target = p.ownerSlot === 1 ? this.p2 : this.p1;
      const shooter = p.ownerSlot === 1 ? this.p1 : this.p2;
      const tc = target.getCenter();
      const dist = Math.hypot(tc.x - p.pos.x, tc.y - p.pos.y);

      if (dist < p.hitRadius + 34) {
        const pushDir = p.vel.x >= 0 ? 1 : -1;
        const outcome = target.takeHit(
          p.damage,
          pushDir * (p.kind === 'supernova' ? 540 : 240),
          p.kind === 'supernova' ? -320 : -110,
          p.pos.x,
          p.piercesGuard,
          p.kind === 'supernova' ? 0.55 : 0.24
        );

        if (outcome === 'deflected') {
          soundEngine.playDeflect();
          p.deflect(target.playerSlot);
          this.vfx.spawnHitSparks(p.pos.x, p.pos.y, '#38BDF8', 16, true);
          this.vfx.spawnImpactBurst(p.pos.x, p.pos.y - 26, 'DEFLECT!', '#38BDF8', 1.1);
          this.hitstopTimer = 0.06;
          continue;
        }

        if (outcome === 'hit') {
          soundEngine.playHit(p.kind === 'supernova' || p.kind === 'razor_saucer');
          shooter.registerComboHit();
          shooter.addMasteryXp(p.kind === 'supernova' ? 45 : 18);
          this.shakeIntensity = Math.max(this.shakeIntensity, p.kind === 'supernova' ? 18 : 6);
          this.vfx.spawnHitSparks(p.pos.x, p.pos.y, p.energyColor, p.kind === 'supernova' ? 32 : 12, p.kind === 'supernova');
          if (p.kind === 'supernova') {
            this.detonateSupernova(p);
          }
        } else if (outcome === 'blocked') {
          soundEngine.playHit(false);
          this.vfx.spawnHitSparks(p.pos.x, p.pos.y, '#FACC15', 8, false);
        }

        if (p.kind !== 'razor_saucer') {
          p.kill();
          this.projectiles.splice(i, 1);
        } else {
          // Razor Saucer slices through once and slows slightly before boomerang!
          p.damage = Math.round(p.damage * 0.6);
        }
      }
    }
  }

  private detonateSupernova(p: ProjectileActor): void {
    soundEngine.playKO();
    this.vfx.triggerFlash('#FB923C', 0.55);
    this.vfx.spawnCrater(p.pos.x, ARENA_GROUND_Y, 96);
    this.vfx.spawnHitSparks(p.pos.x, p.pos.y, '#F97316', 36, true);
    this.vfx.spawnImpactBurst(p.pos.x, p.pos.y - 50, 'NOVA BLAST!', '#FDE047', 1.4);
    this.shakeIntensity = 22;
  }

  private concludeMatch(): void {
    this.roundOver = true;
    this.roundOverDelay = 1.6;
    soundEngine.playKO();
    this.vfx.triggerFlash('#FFFFFF', 0.65);
    this.shakeIntensity = 20;
    this.hitstopTimer = 0.16;

    if (this.p1.hp > this.p2.hp) {
      this.winner = 1;
      this.p1.actionKind = 'victory';
      this.vfx.spawnImpactBurst(this.p2.pos.x, this.p2.pos.y - 80, 'K.O.!!', '#FACC15', 1.65);
    } else if (this.p2.hp > this.p1.hp) {
      this.winner = 2;
      this.p2.actionKind = 'victory';
      this.vfx.spawnImpactBurst(this.p1.pos.x, this.p1.pos.y - 80, 'K.O.!!', '#FACC15', 1.65);
    } else {
      this.winner = 0;
    }

    this.emitHud();
    const w = this.winner;
    setTimeout(() => {
      if (!this.roundOver) return;
      soundEngine.playVictory(w === 1);
      this.hud.victory = this.callbacks.onMatchEnd({
        winner: w,
        p1Mastery: this.p1.masteryXp,
        p1MaxCombo: this.p1.maxComboAchieved,
        p1ClashesWon: this.p1.beamClashesWon,
        p2Mastery: this.p2.masteryXp,
        config: this.config,
      });
    }, 1500);
  }

  private updateCamera(dt: number): void {
    const midX = (this.p1.pos.x + this.p2.pos.x) * 0.5;
    const midY = (this.p1.pos.y + this.p2.pos.y) * 0.5 - 80;
    const dist = Math.hypot(this.p2.pos.x - this.p1.pos.x, this.p2.pos.y - this.p1.pos.y);

    const targetZoom = Math.max(1.0, Math.min(1.16, 1.2 - dist * 0.00028));
    this.camera.zoom += (targetZoom - this.camera.zoom) * Math.min(1, dt * 6);

    // Clamp camera so arena edges never reveal empty void
    const halfViewW = 640 / this.camera.zoom;
    const halfViewH = 360 / this.camera.zoom;
    const clampedX = Math.max(halfViewW, Math.min(1280 - halfViewW, midX));
    const clampedY = Math.max(halfViewH, Math.min(720 - halfViewH, midY));

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.2) {
      shakeX = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeIntensity *= Math.pow(0.015, dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.pos = ex.vec(
      this.camera.pos.x + (clampedX - this.camera.pos.x) * Math.min(1, dt * 8) + shakeX,
      this.camera.pos.y + (clampedY - this.camera.pos.y) * Math.min(1, dt * 8) + shakeY
    );
  }

  private emitHud(): void {
    if (!this.hud) return;
    const snap: MatchHudState = {
      p1: this.p1.toHudSnapshot(),
      p2: this.p2.toHudSnapshot(),
      timer: Math.ceil(this.matchTimer),
      roundOver: this.roundOver,
      winner: this.winner,
      clash: { ...this.clash },
      mode: this.config.mode,
      arcadeStage: this.config.arcadeStage ?? 0,
    };
    this.hud.state = snap;
    touchController.setHudState(snap);
  }

  private drawArenaBackdrop(ctx: CanvasRenderingContext2D, arena: ArenaConfig): void {
    const w = 1280;
    const h = 720;

    // Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, ARENA_GROUND_Y);
    sky.addColorStop(0, arena.skyTop);
    sky.addColorStop(0.58, arena.skyMid);
    sky.addColorStop(1, arena.skyHorizon);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Arena-specific sky landmarks!
    if (arena.id === 'namek') {
      // Twin Namekian Suns!
      for (const [sx, sy, sr] of [
        [980, 145, 58],
        [1080, 210, 32],
      ]) {
        const glow = ctx.createRadialGradient(sx, sy, sr * 0.2, sx, sy, sr * 2.6);
        glow.addColorStop(0, arena.sunColor);
        glow.addColorStop(0.4, arena.sunGlow);
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sx, sy, sr * 2.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = arena.sunColor;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      // Distant Namekian ridges & emerald sea
      ctx.fillStyle = arena.farHillColor;
      ctx.beginPath();
      ctx.moveTo(0, 495);
      for (let x = 0; x <= w; x += 90) {
        const y = 395 + Math.sin(x * 0.008) * 44 + Math.cos(x * 0.019) * 26;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, 550);
      ctx.lineTo(0, 550);
      ctx.closePath();
      ctx.fill();

      // Turquoise Namekian sea strip
      ctx.fillStyle = '#2BB5A4';
      ctx.fillRect(0, 470, w, 65);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      for (let x = 40; x < w; x += 140) {
        ctx.fillRect(x, 488 + (x % 3) * 9, 54, 4);
      }
    } else if (arena.id === 'tournament') {
      // Sunlit Tenkaichi sky + grand temple archway!
      const glow = ctx.createRadialGradient(640, 165, 20, 640, 165, 240);
      glow.addColorStop(0, arena.sunColor);
      glow.addColorStop(0.4, arena.sunGlow);
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(640, 165, 240, 0, Math.PI * 2);
      ctx.fill();

      // Distant hills
      ctx.fillStyle = arena.farHillColor;
      ctx.beginPath();
      ctx.moveTo(0, 520);
      for (let x = 0; x <= w; x += 120) {
        ctx.lineTo(x, 420 + Math.sin(x * 0.007) * 32);
      }
      ctx.lineTo(w, 550);
      ctx.lineTo(0, 550);
      ctx.closePath();
      ctx.fill();

      // Ornate Tenkaichi Temple Gate silhouette
      ctx.fillStyle = '#334155';
      ctx.fillRect(465, 345, 350, 165);
      ctx.fillStyle = '#B91C1C';
      ctx.fillRect(435, 325, 410, 26);
      ctx.fillStyle = '#F2B830';
      ctx.fillRect(455, 315, 370, 12);
      // Warm glowing arch doorway
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.roundRect(570, 395, 140, 115, [64, 64, 0, 0]);
      ctx.fill();

      // Spectator bleachers along horizon
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, 482, w, 46);
      for (let x = 18; x < w; x += 22) {
        ctx.fillStyle = x % 44 === 0 ? '#E2E8F0' : '#94A3B8';
        ctx.fillRect(x, 492 + (x % 3) * 4, 8, 12);
      }
    } else if (arena.id === 'hyperbolic') {
      // Surreal alabaster dome sanctuary in the infinite horizon
      ctx.fillStyle = '#E5E7EB';
      ctx.beginPath();
      ctx.arc(640, 520, 135, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#B91C1C';
      ctx.fillRect(515, 476, 250, 14);
      ctx.fillStyle = '#E2A93B';
      ctx.fillRect(535, 468, 210, 8);
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(580, 490, 120, 45);
    }

    // --- FIGHTING STAGE FLOOR (Perspective stone / grass platform) ---
    const groundTopY = ARENA_GROUND_Y - 56;
    ctx.fillStyle = arena.groundTop;
    ctx.fillRect(0, groundTopY, w, h - groundTopY);

    // Crisp perspective tile seams across the stage floor
    ctx.strokeStyle = 'rgba(29, 23, 38, 0.16)';
    ctx.lineWidth = 2;
    const vanishX = 640;
    const vanishY = groundTopY - 190;
    for (let i = -8; i <= 8; i++) {
      const bx = 640 + i * 115;
      ctx.beginPath();
      ctx.moveTo(vanishX + i * 38, groundTopY);
      ctx.lineTo(bx, h);
      ctx.stroke();
    }
    for (const rowY of [groundTopY + 18, groundTopY + 42, groundTopY + 74, groundTopY + 114]) {
      ctx.beginPath();
      ctx.moveTo(0, rowY);
      ctx.lineTo(w, rowY);
      ctx.stroke();
    }

    // Front stage lip & deep drop shadow
    ctx.fillStyle = arena.groundTrim;
    ctx.fillRect(0, ARENA_GROUND_Y + 48, w, 16);
    ctx.fillStyle = arena.groundDeep;
    ctx.fillRect(0, ARENA_GROUND_Y + 64, w, h - (ARENA_GROUND_Y + 64));

    // Subtle crisp horizon border line
    ctx.fillStyle = '#1D1726';
    ctx.fillRect(0, groundTopY - 2, w, 3);
  }
}
