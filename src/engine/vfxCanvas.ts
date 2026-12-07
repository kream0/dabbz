export interface VfxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  kind: 'spark' | 'voxel' | 'ring' | 'dust' | 'flame' | 'lightning';
  rotation?: number;
  rotSpeed?: number;
}

export interface ImpactBurst {
  x: number;
  y: number;
  label: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface Afterimage {
  x: number;
  y: number;
  color: string;
  life: number;
  maxLife: number;
  facing: 1 | -1;
}

export interface GroundCrater {
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

export interface ActiveBeamVfx {
  ownerSlot: 1 | 2;
  originX: number;
  originY: number;
  endX: number;
  endY: number;
  width: number;
  color: string;
  coreColor: string;
  isSpiral?: boolean;
  life: number;
  maxLife: number;
}

export interface HitscanLaserVfx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
  maxLife: number;
}

export class VfxManager {
  particles: VfxParticle[] = [];
  bursts: ImpactBurst[] = [];
  afterimages: Afterimage[] = [];
  craters: GroundCrater[] = [];
  beams: ActiveBeamVfx[] = [];
  lasers: HitscanLaserVfx[] = [];
  screenFlashAlpha = 0;
  screenFlashColor = '#FFFFFF';
  speedlineIntensity = 0;

  clear(): void {
    this.particles.length = 0;
    this.bursts.length = 0;
    this.afterimages.length = 0;
    this.craters.length = 0;
    this.beams.length = 0;
    this.lasers.length = 0;
    this.screenFlashAlpha = 0;
    this.speedlineIntensity = 0;
  }

  triggerFlash(color: string, alpha = 0.55): void {
    this.screenFlashColor = color;
    this.screenFlashAlpha = Math.max(this.screenFlashAlpha, alpha);
  }

  spawnHitSparks(x: number, y: number, color: string, count = 14, heavy = false): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (heavy ? 190 : 120) + Math.random() * (heavy ? 360 : 210);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: (heavy ? 4 : 3) + Math.random() * 4,
        color: i % 3 === 0 ? '#FFFFFF' : color,
        life: 0.22 + Math.random() * 0.24,
        maxLife: 0.46,
        gravity: 220,
        kind: 'spark',
      });
    }
    // Shockwave ring
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: heavy ? 78 : 42,
      color,
      life: heavy ? 0.34 : 0.22,
      maxLife: heavy ? 0.34 : 0.22,
      gravity: 0,
      kind: 'ring',
    });
  }

  spawnVoxelDebris(x: number, y: number, colors: string[], count = 18): void {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
      const spd = 140 + Math.random() * 340;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 32,
        y: y - Math.random() * 45,
        vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 140,
        vy: Math.sin(ang) * spd - 60,
        size: 5 + Math.random() * 7,
        color: colors[i % colors.length],
        life: 0.8 + Math.random() * 0.65,
        maxLife: 1.45,
        gravity: 780,
        kind: 'voxel',
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 14,
      });
    }
  }

  spawnAuraFlame(x: number, y: number, color: string, awakened: boolean): void {
    const count = awakened ? 3 : 2;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 56,
        y: y - Math.random() * 24,
        vx: (Math.random() - 0.5) * 38,
        vy: -130 - Math.random() * (awakened ? 210 : 130),
        size: 8 + Math.random() * (awakened ? 14 : 9),
        color: Math.random() < 0.25 ? '#FFFBEB' : color,
        life: 0.26 + Math.random() * 0.22,
        maxLife: 0.48,
        gravity: -40,
        kind: 'flame',
      });
    }
    if (awakened && Math.random() < 0.45) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 64,
        y: y - 20 - Math.random() * 68,
        vx: (Math.random() - 0.5) * 30,
        vy: -20,
        size: 18 + Math.random() * 18,
        color: '#E0F2FE',
        life: 0.12,
        maxLife: 0.12,
        gravity: 0,
        kind: 'lightning',
      });
    }
  }

  spawnDust(x: number, y: number, dir: number, count = 5): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 20,
        y: y - 2,
        vx: dir * (40 + Math.random() * 90),
        vy: -25 - Math.random() * 55,
        size: 6 + Math.random() * 8,
        color: '#E5E7EB',
        life: 0.28 + Math.random() * 0.2,
        maxLife: 0.48,
        gravity: -15,
        kind: 'dust',
      });
    }
  }

  spawnImpactBurst(x: number, y: number, label: string, color: string, scale = 1): void {
    this.bursts.push({
      x,
      y,
      label,
      color,
      life: 0.48,
      maxLife: 0.48,
      scale,
    });
  }

  spawnAfterimage(x: number, y: number, color: string, facing: 1 | -1): void {
    this.afterimages.push({
      x,
      y,
      color,
      life: 0.26,
      maxLife: 0.26,
      facing,
    });
  }

  spawnCrater(x: number, y: number, radius: number): void {
    this.craters.push({ x, y, radius, alpha: 0.85 });
    if (this.craters.length > 10) this.craters.shift();
  }

  spawnLaser(x1: number, y1: number, x2: number, y2: number, color: string): void {
    this.lasers.push({ x1, y1, x2, y2, color, life: 0.26, maxLife: 0.26 });
  }

  update(dt: number, groundY: number): void {
    this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 2.4);
    this.speedlineIntensity = Math.max(0, this.speedlineIntensity - dt * 2.8);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.rotation !== undefined && p.rotSpeed !== undefined) {
        p.rotation += p.rotSpeed * dt;
      }
      if (p.kind === 'voxel' && p.y > groundY) {
        p.y = groundY;
        p.vy *= -0.45;
        p.vx *= 0.72;
      }
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      this.bursts[i].life -= dt;
      this.bursts[i].y -= dt * 28;
      if (this.bursts[i].life <= 0) this.bursts.splice(i, 1);
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }

    for (let i = this.lasers.length - 1; i >= 0; i--) {
      this.lasers[i].life -= dt;
      if (this.lasers[i].life <= 0) this.lasers.splice(i, 1);
    }

    for (let i = this.craters.length - 1; i >= 0; i--) {
      this.craters[i].alpha -= dt * 0.035;
      if (this.craters[i].alpha <= 0) this.craters.splice(i, 1);
    }
  }

  drawBackLayer(ctx: CanvasRenderingContext2D): void {
    // Ground craters
    for (const c of this.craters) {
      ctx.save();
      ctx.globalAlpha = c.alpha;
      ctx.fillStyle = '#1D1726';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + 4, c.radius, c.radius * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Z-Vanish afterimages
    for (const a of this.afterimages) {
      const alpha = (a.life / a.maxLife) * 0.52;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = a.color;
      ctx.beginPath();
      ctx.ellipse(a.x, a.y - 44, 22, 42, a.facing * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawFrontLayer(
    ctx: CanvasRenderingContext2D,
    clashPoint: { x: number; y: number; color1: string; color2: string; radius: number } | null
  ): void {
    // Active Beams (Kame-Wave, Final Nova, Galick Breaker, Spiral Beam Cannon!)
    for (const b of this.beams) {
      const t = Math.max(0, b.life / b.maxLife);
      const pulse = 1 + Math.sin(performance.now() * 0.045) * 0.14;
      const w = b.width * pulse * Math.min(1, t * 3.5);
      const dx = b.endX - b.originX;
      const dy = b.endY - b.originY;
      const len = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);

      ctx.save();
      ctx.translate(b.originX, b.originY);
      ctx.rotate(angle);

      // Outer energy glow
      ctx.fillStyle = b.color;
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.roundRect(0, -w * 0.82, len, w * 1.64, w * 0.8);
      ctx.fill();

      // Main beam body
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.roundRect(0, -w * 0.5, len, w, w * 0.5);
      ctx.fill();

      // Blinding white-hot core
      ctx.globalAlpha = 1;
      ctx.fillStyle = b.coreColor;
      ctx.beginPath();
      ctx.roundRect(0, -w * 0.24, len, w * 0.48, w * 0.24);
      ctx.fill();

      // Origin sphere
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.85, 0, Math.PI * 2);
      ctx.fillStyle = b.color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.48, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      // Impact head sphere
      ctx.beginPath();
      ctx.arc(len, 0, w * 0.78, 0, Math.PI * 2);
      ctx.fillStyle = b.color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(len, 0, w * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      // Helical rings for Zelos's Spiral Beam Cannon!
      if (b.isSpiral) {
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 4;
        ctx.beginPath();
        const phase = performance.now() * 0.03;
        for (let px = 0; px <= len; px += 14) {
          const sy = Math.sin(px * 0.055 - phase) * w * 0.9;
          if (px === 0) ctx.moveTo(px, sy);
          else ctx.lineTo(px, sy);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Instant Hitscan Lasers (Kryos Death Laser)
    for (const l of this.lasers) {
      const ratio = l.life / l.maxLife;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = l.color;
      ctx.globalAlpha = ratio * 0.55;
      ctx.lineWidth = 18 * ratio;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.globalAlpha = ratio;
      ctx.lineWidth = 6 * ratio;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();
      ctx.restore();
    }

    // Beam Clash Blazing Plasma Core!!
    if (clashPoint) {
      const now = performance.now() * 0.02;
      const r = clashPoint.radius * (1 + Math.sin(now * 2.5) * 0.14);
      ctx.save();
      const grad = ctx.createRadialGradient(
        clashPoint.x,
        clashPoint.y,
        r * 0.1,
        clashPoint.x,
        clashPoint.y,
        r * 1.9
      );
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.38, clashPoint.color1);
      grad.addColorStop(0.7, clashPoint.color2);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(clashPoint.x, clashPoint.y, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Crackling clash lightning arcs
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + now * 0.6;
        ctx.beginPath();
        ctx.moveTo(clashPoint.x, clashPoint.y);
        const mx = clashPoint.x + Math.cos(a) * r * 0.9 + (Math.random() - 0.5) * 24;
        const my = clashPoint.y + Math.sin(a) * r * 0.9 + (Math.random() - 0.5) * 24;
        ctx.lineTo(mx, my);
        ctx.lineTo(clashPoint.x + Math.cos(a) * r * 1.75, clashPoint.y + Math.sin(a) * r * 1.75);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === 'ring') {
        const progress = 1 - alpha;
        const rad = Math.max(4, p.size * (0.25 + progress * 1.05));
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(2, 7 * alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'voxel') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation ?? 0);
        ctx.fillStyle = '#1D1726';
        ctx.fillRect(-p.size * 0.5 - 1.5, -p.size * 0.5 - 1.5, p.size + 3, p.size + 3);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size);
      } else if (p.kind === 'flame') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - p.size * 1.3);
        ctx.lineTo(p.x + p.size * 0.65, p.y + p.size * 0.3);
        ctx.lineTo(p.x, p.y + p.size * 0.7);
        ctx.lineTo(p.x - p.size * 0.65, p.y + p.size * 0.3);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'lightning') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - p.size);
        ctx.lineTo(p.x + (Math.random() - 0.5) * 14, p.y);
        ctx.lineTo(p.x + (Math.random() - 0.5) * 18, p.y + p.size);
        ctx.stroke();
      } else if (p.kind === 'dust') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.3 - alpha * 0.4), 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Spark
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      }
      ctx.restore();
    }

    // Comic Impact Bursts ("SMASH!", "DEFLECT!", "BREAK!")
    for (const b of this.bursts) {
      const alpha = Math.min(1, (b.life / b.maxLife) * 1.6);
      const pop = 1 + (1 - b.life / b.maxLife) * 0.35;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(b.scale * pop, b.scale * pop);
      ctx.globalAlpha = alpha;
      ctx.font = '900 19px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#1D1726';
      ctx.strokeText(b.label, 0, 0);
      ctx.fillStyle = b.color;
      ctx.fillText(b.label, 0, 0);
      ctx.restore();
    }
  }

  drawScreenOverlay(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // Anime speedlines during dashes, beam clashes, and awakenings!
    if (this.speedlineIntensity > 0.02) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 255, 255, ${this.speedlineIntensity * 0.35})`;
      ctx.lineWidth = 2;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const lines = 28;
      const phase = Math.floor(performance.now() / 45);
      for (let i = 0; i < lines; i++) {
        const ang = (i / lines) * Math.PI * 2 + (phase % 7) * 0.09;
        const inner = Math.min(w, h) * (0.34 + ((i * 19 + phase) % 10) * 0.02);
        const outer = Math.max(w, h) * 0.78;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
        ctx.lineTo(cx + Math.cos(ang) * outer, cy + Math.sin(ang) * outer);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (this.screenFlashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.screenFlashAlpha;
      ctx.fillStyle = this.screenFlashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }
}
