import * as ex from 'excalibur';
import { getRazorSaucerVoxels, getSupernovaVoxels } from '../engine/propStack';
import { renderVoxelStackToContext } from '../engine/spriteStack';

export type ProjectileKind = 'ki_orb' | 'hellzone_orb' | 'razor_saucer' | 'supernova';

export interface ProjectileConfig {
  ownerSlot: 1 | 2;
  kind: ProjectileKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  color: string;
  coreColor?: string;
  homingStrength?: number;
  hoverDelay?: number;
  piercesGuard?: boolean;
  boomerang?: boolean;
  life: number;
}

export class ProjectileActor extends ex.Actor {
  ownerSlot: 1 | 2;
  readonly kind: ProjectileKind;
  readonly hitRadius: number;
  damage: number;
  energyColor: string;
  coreColor: string;
  homingStrength: number;
  hoverDelay: number;
  piercesGuard: boolean;
  boomerang: boolean;
  life: number;
  maxLife: number;
  spinAngle = 0;
  deflected = false;
  private hasBoomeranged = false;
  private targetGetter: () => ex.Vector | null;

  constructor(cfg: ProjectileConfig, targetGetter: () => ex.Vector | null) {
    super({
      pos: ex.vec(cfg.x, cfg.y),
      vel: ex.vec(cfg.vx, cfg.vy),
      width: cfg.radius * 2,
      height: cfg.radius * 2,
      anchor: ex.vec(0.5, 0.5),
      collisionType: ex.CollisionType.PreventCollision,
      z: 18,
    });
    this.ownerSlot = cfg.ownerSlot;
    this.kind = cfg.kind;
    this.hitRadius = cfg.radius;
    this.damage = cfg.damage;
    this.energyColor = cfg.color;
    this.coreColor = cfg.coreColor ?? '#FFFFFF';
    this.homingStrength = cfg.homingStrength ?? 0;
    this.hoverDelay = cfg.hoverDelay ?? 0;
    this.piercesGuard = cfg.piercesGuard ?? false;
    this.boomerang = cfg.boomerang ?? false;
    this.life = cfg.life;
    this.maxLife = cfg.life;
    this.targetGetter = targetGetter;
  }

  override onInitialize(): void {
    const dim = this.kind === 'supernova' ? 180 : this.kind === 'razor_saucer' ? 110 : 64;
    const canvas = new ex.Canvas({
      width: dim,
      height: dim,
      cache: false,
      draw: (ctx) => {
        const cx = dim * 0.5;
        const cy = dim * 0.5;
        if (this.kind === 'razor_saucer') {
          // Spinning sprite-stacked razor plasma disc!
          renderVoxelStackToContext(ctx, getRazorSaucerVoxels(), cx, cy + 16, {
            yaw: this.spinAngle,
            shading: 0.3,
            lightAngleDeg: 150,
            outlineColor: '#1D1726',
            outlineThickness: 1,
            scale: 3,
            drawShadow: false,
            gridW: 32,
            gridH: 26,
            originYRatio: 0.72,
          });
        } else if (this.kind === 'supernova') {
          // Colossal rotating voxel magma star!
          const glow = ctx.createRadialGradient(cx, cy, 12, cx, cy, dim * 0.48);
          glow.addColorStop(0, 'rgba(255, 240, 180, 0.85)');
          glow.addColorStop(0.55, 'rgba(249, 115, 22, 0.45)');
          glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(cx, cy, dim * 0.48, 0, Math.PI * 2);
          ctx.fill();

          renderVoxelStackToContext(ctx, getSupernovaVoxels(), cx, cy + 36, {
            yaw: this.spinAngle,
            shading: 0.45,
            lightAngleDeg: 150,
            outlineColor: '#1D1726',
            outlineThickness: 1,
            scale: 4,
            drawShadow: false,
            gridW: 38,
            gridH: 38,
            originYRatio: 0.78,
          });
        } else {
          // Crisp anime Ki orb with bright core & tail glow
          const r = this.hitRadius;
          const grad = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.9);
          grad.addColorStop(0, this.coreColor);
          grad.addColorStop(0.42, this.energyColor);
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#1D1726';
          ctx.beginPath();
          ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = this.energyColor;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = this.coreColor;
          ctx.beginPath();
          ctx.arc(cx - r * 0.18, cy - r * 0.18, r * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    });
    this.graphics.use(canvas);
  }

  deflect(newOwner: 1 | 2): void {
    this.ownerSlot = newOwner;
    this.deflected = true;
    this.vel = this.vel.scale(-1.25);
    this.damage = Math.round(this.damage * 1.25);
    this.life = Math.min(this.maxLife, this.life + 1.0);
  }

  override onPreUpdate(_engine: ex.Engine, delta: number): void {
    const dt = delta / 1000;
    this.life -= dt;
    this.spinAngle += dt * (this.kind === 'razor_saucer' ? 16 : 5.5);

    if (this.life <= 0) {
      this.kill();
      return;
    }

    // Hellzone Orb: hover menacingly, then snap straight toward target!
    if (this.hoverDelay > 0) {
      this.hoverDelay -= dt;
      this.vel = this.vel.scale(0.9);
      if (this.hoverDelay <= 0) {
        const target = this.targetGetter();
        if (target) {
          const dir = target.sub(this.pos).normalize();
          this.vel = dir.scale(680);
        }
      }
      return;
    }

    // Boomerang Razor Saucer reverses halfway through its flight
    if (this.boomerang && !this.hasBoomeranged && this.life < this.maxLife * 0.48) {
      this.hasBoomeranged = true;
      const target = this.targetGetter();
      if (target) {
        const dir = target.sub(this.pos).normalize();
        this.vel = dir.scale(560);
      } else {
        this.vel = this.vel.scale(-1);
      }
    }

    // Homing steering for Solar Ki Volley & Supernova
    if (this.homingStrength > 0) {
      const target = this.targetGetter();
      if (target) {
        const desired = target.sub(this.pos).normalize();
        const speed = Math.max(260, Math.hypot(this.vel.x, this.vel.y));
        const cur = this.vel.normalize();
        const blended = cur.add(desired.scale(this.homingStrength * dt)).normalize();
        this.vel = blended.scale(speed);
      }
    }
  }
}
