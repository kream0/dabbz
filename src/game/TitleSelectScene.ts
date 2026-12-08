import * as ex from 'excalibur';
import { soundEngine } from '../audio/soundEngine';
import { ARENA_LIST, ARENAS } from '../data/arenas';
import { FIGHTERS, FIGHTER_LIST } from '../data/fighters';
import { getActiveFighterStyle } from '../data/progression';
import type {
  AIDifficulty,
  ArenaId,
  DojoProfile,
  FighterId,
  GameMode,
  MatchConfig,
} from '../data/types';
import { buildFighterVoxels, renderVoxelStackToContext } from '../engine/spriteStack';
import {
  drawAbilityEmblem,
  drawArcadePointer,
  drawDbzText,
  drawDragonStar,
  drawNineSlicePanel,
  uiSprites,
} from '../engine/uiSprites';
import { AI_DIFFICULTY_ORDER, AI_PROFILES } from './AIController';

interface HitRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  onClick: () => void;
  onHover?: () => void;
}

const TITLE_MODES: { id: GameMode | 'forge'; label: string; sub: string }[] = [
  { id: 'escalation', label: 'Z-ESCALATION', sub: '1P · UNLOCK 3 ABILITIES LIVE IN COMBAT' },
  { id: 'arcade', label: 'ARCADE GAUNTLET', sub: '3-STAGE TOURNAMENT ACROSS ALL ARENAS' },
  { id: 'versus2p', label: '2P VERSUS', sub: 'LOCAL TWO-PLAYER KEYBOARD SHOWDOWN' },
  { id: 'training', label: 'TRAINING DOJO', sub: 'ALL 3 ABILITIES UNLOCKED · FREE PRACTICE' },
  { id: 'forge', label: 'VOXEL FORGE', sub: 'PARAMETRIC 3D SPRITE-STACK STUDIO' },
];

const DIFFICULTIES: readonly AIDifficulty[] = AI_DIFFICULTY_ORDER;

export class TitleSelectScene extends ex.Scene {
  private profile!: DojoProfile;
  private onStartMatch!: (cfg: MatchConfig) => void;
  private onOpenForge!: (fighterId: FighterId) => void;

  private phase: 'title' | 'select' = 'title';
  private titleIndex = 0;

  private mode: GameMode = 'escalation';
  private difficulty: AIDifficulty = 'normal';
  private p1Id: FighterId = 'kairo';
  private p2Id: FighterId = 'vexor';
  private arenaIndex = 0;
  private activeSlot: 1 | 2 = 1;
  private previewSuper = false;

  private animTime = 0;
  private mouseX = -100;
  private mouseY = -100;
  private hoveredId = '';
  private hitRects: HitRect[] = [];

  private boundMove?: (e: PointerEvent) => void;
  private boundDown?: (e: PointerEvent) => void;
  private boundKey?: (e: KeyboardEvent) => void;

  configure(
    profile: DojoProfile,
    onStartMatch: (cfg: MatchConfig) => void,
    onOpenForge: (fighterId: FighterId) => void,
    initialPhase: 'title' | 'select' = 'title'
  ): void {
    this.profile = profile;
    this.onStartMatch = onStartMatch;
    this.onOpenForge = onOpenForge;
    this.phase = initialPhase;
  }

  setPhase(phase: 'title' | 'select'): void {
    this.phase = phase;
  }

  getSelectedFighter(): FighterId {
    return this.activeSlot === 1 ? this.p1Id : this.p2Id;
  }

  override onActivate(ctx: ex.SceneActivationContext): void {
    this.clear();
    uiSprites.preload();
    soundEngine.setMusic('title');

    const rootActor = new ex.Actor({
      pos: ex.vec(640, 360),
      width: 1280,
      height: 720,
      anchor: ex.vec(0.5, 0.5),
      collisionType: ex.CollisionType.PreventCollision,
      z: 1,
    });
    rootActor.graphics.use(
      new ex.Canvas({
        width: 1280,
        height: 720,
        cache: false,
        draw: (c) => this.renderScene(c),
      })
    );
    this.add(rootActor);

    this.camera.pos = ex.vec(640, 360);
    this.camera.zoom = 1;

    const canvas = ctx.engine.canvas;
    const toLogical = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * 1280,
        y: ((e.clientY - rect.top) / rect.height) * 720,
      };
    };

    this.boundMove = (e: PointerEvent) => {
      const pt = toLogical(e);
      this.mouseX = pt.x;
      this.mouseY = pt.y;
      let found = '';
      for (const hr of this.hitRects) {
        if (pt.x >= hr.x && pt.x <= hr.x + hr.w && pt.y >= hr.y && pt.y <= hr.y + hr.h) {
          found = hr.id;
          hr.onHover?.();
          break;
        }
      }
      if (found !== this.hoveredId && found) {
        soundEngine.playUiMove();
      }
      this.hoveredId = found;
    };

    this.boundDown = (e: PointerEvent) => {
      soundEngine.unlock();
      const pt = toLogical(e);
      this.mouseX = pt.x;
      this.mouseY = pt.y;
      for (const hr of this.hitRects) {
        if (pt.x >= hr.x && pt.x <= hr.x + hr.w && pt.y >= hr.y && pt.y <= hr.y + hr.h) {
          hr.onClick();
          return;
        }
      }
    };

    this.boundKey = (e: KeyboardEvent) => {
      soundEngine.unlock();
      if (e.code === 'KeyM') {
        soundEngine.toggleMute();
        return;
      }
      if (this.phase === 'title') {
        if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          this.titleIndex = (this.titleIndex + TITLE_MODES.length - 1) % TITLE_MODES.length;
          soundEngine.playUiMove();
        } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          this.titleIndex = (this.titleIndex + 1) % TITLE_MODES.length;
          soundEngine.playUiMove();
        } else if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          this.activateTitleOption(this.titleIndex);
        }
      } else {
        const ids = FIGHTER_LIST.map((f) => f.id);
        const curId = this.activeSlot === 1 ? this.p1Id : this.p2Id;
        const idx = ids.indexOf(curId);
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          const next = ids[(idx + ids.length - 1) % ids.length];
          if (this.activeSlot === 1) this.p1Id = next;
          else this.p2Id = next;
          soundEngine.playUiMove();
        } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          const next = ids[(idx + 1) % ids.length];
          if (this.activeSlot === 1) this.p1Id = next;
          else this.p2Id = next;
          soundEngine.playUiMove();
        } else if (e.code === 'Tab') {
          e.preventDefault();
          this.activeSlot = this.activeSlot === 1 ? 2 : 1;
          soundEngine.playUiMove();
        } else if (e.code === 'KeyQ') {
          this.arenaIndex = (this.arenaIndex + ARENA_LIST.length - 1) % ARENA_LIST.length;
          soundEngine.playUiMove();
        } else if (e.code === 'KeyE') {
          this.arenaIndex = (this.arenaIndex + 1) % ARENA_LIST.length;
          soundEngine.playUiMove();
        } else if (e.code === 'KeyF') {
          soundEngine.playUiClick();
          this.onOpenForge(this.getSelectedFighter());
        } else if (e.code === 'Escape') {
          soundEngine.playUiClick();
          this.phase = 'title';
        } else if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          this.launchBattle();
        }
      }
    };

    canvas.addEventListener('pointermove', this.boundMove);
    canvas.addEventListener('pointerdown', this.boundDown);
    window.addEventListener('keydown', this.boundKey);
  }

  override onDeactivate(ctx: ex.SceneActivationContext): void {
    const canvas = ctx.engine.canvas;
    if (this.boundMove) canvas.removeEventListener('pointermove', this.boundMove);
    if (this.boundDown) canvas.removeEventListener('pointerdown', this.boundDown);
    if (this.boundKey) window.removeEventListener('keydown', this.boundKey);
  }

  override onPreUpdate(_engine: ex.Engine, delta: number): void {
    this.animTime += Math.min(0.05, delta / 1000);
  }

  private activateTitleOption(idx: number): void {
    soundEngine.playUiClick();
    const opt = TITLE_MODES[idx];
    if (opt.id === 'forge') {
      this.onOpenForge(this.p1Id);
    } else {
      this.mode = opt.id;
      this.phase = 'select';
    }
  }

  private launchBattle(): void {
    soundEngine.playAbilityUnlock(2);
    const arenaId: ArenaId = ARENA_LIST[this.arenaIndex].id;
    const roster = FIGHTER_LIST.map((f) => f.id).filter((id) => id !== this.p1Id);
    this.onStartMatch({
      mode: this.mode,
      p1Id: this.p1Id,
      p2Id: this.mode === 'arcade' ? roster[0] : this.p2Id,
      arenaId,
      difficulty: this.difficulty,
      startUnlocked: this.mode === 'training',
      arcadeStage: 0,
      arcadeRoster: roster,
    });
  }

  private renderScene(ctx: CanvasRenderingContext2D): void {
    this.hitRects = [];
    if (this.phase === 'title') {
      this.renderTitleScreen(ctx);
    } else {
      this.renderCharacterSelect(ctx);
    }
  }

  private drawAtmosphericStageBg(ctx: CanvasRenderingContext2D, arenaId: ArenaId): void {
    const arena = ARENAS[arenaId];
    const w = 1280;
    const h = 720;

    const sky = ctx.createLinearGradient(0, 0, 0, 560);
    sky.addColorStop(0, '#0B0A14');
    sky.addColorStop(0.42, arena.skyTop);
    sky.addColorStop(0.84, arena.skyMid);
    sky.addColorStop(1, arena.skyHorizon);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Sweeping anime sunbeams from top-center
    ctx.save();
    ctx.translate(640, 260);
    ctx.rotate(this.animTime * 0.06);
    for (let i = 0; i < 12; i++) {
      ctx.rotate((Math.PI * 2) / 12);
      ctx.fillStyle = 'rgba(255, 240, 180, 0.045)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-42, -900);
      ctx.lineTo(42, -900);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Distant silhouette ridges
    ctx.fillStyle = 'rgba(14, 12, 24, 0.45)';
    ctx.beginPath();
    ctx.moveTo(0, 560);
    for (let x = 0; x <= w; x += 110) {
      ctx.lineTo(x, 465 + Math.sin(x * 0.006 + 1.2) * 38);
    }
    ctx.lineTo(w, 580);
    ctx.lineTo(0, 580);
    ctx.closePath();
    ctx.fill();

    // Arena floor slab
    const floorGrad = ctx.createLinearGradient(0, 520, 0, h);
    floorGrad.addColorStop(0, '#221E30');
    floorGrad.addColorStop(1, '#0D0B14');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, 520, w, h - 520);

    // Perspective ground lines
    ctx.strokeStyle = 'rgba(255, 216, 74, 0.1)';
    ctx.lineWidth = 2;
    for (let i = -7; i <= 7; i++) {
      ctx.beginPath();
      ctx.moveTo(640 + i * 42, 520);
      ctx.lineTo(640 + i * 160, h);
      ctx.stroke();
    }
    ctx.fillStyle = '#F5A623';
    ctx.fillRect(0, 519, w, 3);

    // Floating Ki embers rising softly across the scene
    for (let i = 0; i < 22; i++) {
      const px = ((i * 97 + this.animTime * (18 + (i % 4) * 9)) % 1280);
      const py = 690 - ((i * 63 + this.animTime * (34 + (i % 5) * 14)) % 680);
      const sz = 2.5 + (i % 3) * 1.5;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 216, 74, 0.45)' : 'rgba(56, 189, 248, 0.35)';
      ctx.fillRect(px, py, sz, sz);
    }
  }

  private renderTitleScreen(ctx: CanvasRenderingContext2D): void {
    this.drawAtmosphericStageBg(ctx, 'namek');

    // Orbiting 7 Dragon Spheres framing the title logo!
    for (let i = 0; i < 7; i++) {
      const ang = this.animTime * 0.55 + (i / 7) * Math.PI * 2;
      const sx = 640 + Math.cos(ang) * 332;
      const sy = 184 + Math.sin(ang) * 86;
      drawDragonStar(ctx, sx, sy, 15, i + 1, true);
    }

    // Left & Right Giant Floating Voxel Fighters clashing on Title Screen!
    const kStyle = getActiveFighterStyle(this.profile, 'kairo');
    const vStyle = getActiveFighterStyle(this.profile, 'vexor');
    const floatL = Math.sin(this.animTime * 2.8) * 14;
    const floatR = Math.cos(this.animTime * 2.8) * 14;

    // Aura blooms
    const gL = ctx.createRadialGradient(230, 415 + floatL, 20, 230, 415 + floatL, 175);
    gL.addColorStop(0, kStyle.palette.superAura + '88');
    gL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gL;
    ctx.beginPath();
    ctx.arc(230, 415 + floatL, 175, 0, Math.PI * 2);
    ctx.fill();

    const gR = ctx.createRadialGradient(1050, 415 + floatR, 20, 1050, 415 + floatR, 175);
    gR.addColorStop(0, vStyle.palette.superAura + '77');
    gR.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gR;
    ctx.beginPath();
    ctx.arc(1050, 415 + floatR, 175, 0, Math.PI * 2);
    ctx.fill();

    const v1 = buildFighterVoxels('kairo', kStyle, {
      pose: 'beam_charge',
      animTime: this.animTime,
      yaw: 0.32 + Math.sin(this.animTime * 0.8) * 0.18,
      facing: 1,
      awakened: true,
      charging: true,
      guarding: false,
      hurtFlash: 0,
      superFlash: 0,
      squashX: 1,
      squashY: 1,
    });
    renderVoxelStackToContext(ctx, v1, 230, 565 + floatL, {
      yaw: 0.32 + Math.sin(this.animTime * 0.8) * 0.18,
      shading: kStyle.shading,
      lightAngleDeg: kStyle.lightAngleDeg,
      outlineColor: kStyle.palette.outline,
      outlineThickness: 1,
      scale: 6,
      drawShadow: false,
    });

    const v2 = buildFighterVoxels('vexor', vStyle, {
      pose: 'charge',
      animTime: this.animTime + 1,
      yaw: Math.PI - 0.32 - Math.sin(this.animTime * 0.8) * 0.18,
      facing: -1,
      awakened: true,
      charging: true,
      guarding: false,
      hurtFlash: 0,
      superFlash: 0,
      squashX: 1,
      squashY: 1,
    });
    renderVoxelStackToContext(ctx, v2, 1050, 565 + floatR, {
      yaw: Math.PI - 0.32 - Math.sin(this.animTime * 0.8) * 0.18,
      shading: vStyle.shading,
      lightAngleDeg: vStyle.lightAngleDeg,
      outlineColor: vStyle.palette.outline,
      outlineThickness: 1,
      scale: 6,
      drawShadow: false,
    });

    // GIANT DBZ ARCADE EMBLEM
    drawDbzText(ctx, 'DABBZ', 640, 148, 128, {
      align: 'center',
      font: 'bangers',
      fill: 'gold-flame',
      strokeWidth: 14,
      shadowOffset: 8,
      slant: -0.1,
    });
    drawDbzText(ctx, 'HYPER  STACK  Z', 640, 224, 34, {
      align: 'center',
      font: 'russo',
      fill: 'cyan-ki',
      strokeWidth: 7,
      shadowOffset: 4,
      slant: -0.14,
    });

    // Classic Console Seamless Menu List (Zero web boxes!)
    const startY = 328;
    const rowH = 60;
    TITLE_MODES.forEach((item, idx) => {
      const y = startY + idx * rowH;
      const selected = this.titleIndex === idx;
      const bx = 445;
      const bw = 390;

      if (selected) {
        // Slanted golden arcade highlight slash behind active item
        ctx.save();
        ctx.transform(1, 0, -0.18, 1, 0, 0);
        const sx = bx + y * 0.18;
        ctx.fillStyle = 'rgba(235, 94, 27, 0.28)';
        ctx.fillRect(sx, y - 24, bw, 48);
        ctx.fillStyle = '#FFD83B';
        ctx.fillRect(sx, y - 24, 8, 48);
        ctx.restore();
        drawArcadePointer(ctx, bx - 30, y, this.animTime);
      }

      drawDbzText(ctx, item.label, 640, y, selected ? 44 : 34, {
        align: 'center',
        font: 'bangers',
        fill: selected ? 'gold-flame' : '#E2E8F0',
        strokeWidth: selected ? 8 : 6,
        shadowOffset: 4,
      });

      this.hitRects.push({
        id: `title_${item.id}`,
        x: bx - 20,
        y: y - 26,
        w: bw + 40,
        h: 52,
        onHover: () => {
          this.titleIndex = idx;
        },
        onClick: () => this.activateTitleOption(idx),
      });
    });

    // Subtle console ticker for hovered option
    drawDbzText(ctx, TITLE_MODES[this.titleIndex].sub, 640, 654, 19, {
      align: 'center',
      font: 'russo',
      fill: '#FFD83B',
      strokeWidth: 5,
      shadowOffset: 2,
      slant: 0,
    });

    // Top-right sound sprite badge
    this.drawSoundTogglePill(ctx, 1152, 22);
  }

  private renderCharacterSelect(ctx: CanvasRenderingContext2D): void {
    const arena = ARENA_LIST[this.arenaIndex];
    this.drawAtmosphericStageBg(ctx, arena.id);

    const p1 = FIGHTERS[this.p1Id];
    const p2 = FIGHTERS[this.p2Id];
    const p1Style = getActiveFighterStyle(this.profile, this.p1Id);
    const p2Style = getActiveFighterStyle(this.profile, this.p2Id);
    const p1Rec = this.profile.records[this.p1Id];
    const p2Rec = this.profile.records[this.p2Id];

    // --- MASSIVE TRANSLUCENT ANIME NAME WATERMARKS BEHIND FIGHTERS ---
    ctx.save();
    ctx.globalAlpha = 0.14;
    drawDbzText(ctx, p1.name, 44, 240, 152, {
      align: 'left',
      font: 'bangers',
      fill: '#FFFFFF',
      strokeWidth: 4,
      shadowOffset: 0,
      slant: -0.14,
    });
    drawDbzText(ctx, p2.name, 1236, 240, 152, {
      align: 'right',
      font: 'bangers',
      fill: '#FFFFFF',
      strokeWidth: 4,
      shadowOffset: 0,
      slant: -0.14,
    });
    ctx.restore();

    // --- CENTERPIECE: HUGE LIVE ROTATING 3D VOXEL FIGHTERS ON GLOWING PEDESTALS ---
    this.drawSelectPedestal(ctx, 330, 488, p1Style.palette.primary, this.activeSlot === 1);
    this.drawSelectPedestal(ctx, 950, 488, p2Style.palette.primary, this.activeSlot === 2);

    const p1Awakened = this.previewSuper;
    const p2Awakened = this.previewSuper;

    // Aura flares behind center-stage fighters
    for (const [cx, st, awak] of [
      [330, p1Style, p1Awakened],
      [950, p2Style, p2Awakened],
    ] as const) {
      const col = awak ? st.palette.superAura : st.palette.aura;
      const pulse = 1 + Math.sin(this.animTime * 8) * 0.08;
      const g = ctx.createRadialGradient(cx, 355, 18, cx, 355, 175 * pulse);
      g.addColorStop(0, col + (awak ? 'AA' : '55'));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, 355, 175 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    const yaw1 = 0.34 + Math.sin(this.animTime * 1.1) * 0.52;
    const yaw2 = Math.PI - 0.34 - Math.sin(this.animTime * 1.1) * 0.52;

    const v1 = buildFighterVoxels(this.p1Id, p1Style, {
      pose: p1Awakened ? 'charge' : 'idle',
      animTime: this.animTime,
      yaw: yaw1,
      facing: 1,
      awakened: p1Awakened,
      charging: p1Awakened,
      guarding: false,
      hurtFlash: 0,
      superFlash: 0,
      squashX: 1,
      squashY: 1,
    });
    renderVoxelStackToContext(ctx, v1, 330, 488, {
      yaw: yaw1,
      shading: p1Style.shading,
      lightAngleDeg: p1Style.lightAngleDeg,
      outlineColor: p1Style.palette.outline,
      outlineThickness: p1Style.outlineThickness,
      scale: 6,
      drawShadow: true,
    });

    const v2 = buildFighterVoxels(this.p2Id, p2Style, {
      pose: p2Awakened ? 'charge' : 'idle',
      animTime: this.animTime + 1.1,
      yaw: yaw2,
      facing: -1,
      awakened: p2Awakened,
      charging: p2Awakened,
      guarding: false,
      hurtFlash: 0,
      superFlash: 0,
      squashX: 1,
      squashY: 1,
    });
    renderVoxelStackToContext(ctx, v2, 950, 488, {
      yaw: yaw2,
      shading: p2Style.shading,
      lightAngleDeg: p2Style.lightAngleDeg,
      outlineColor: p2Style.palette.outline,
      outlineThickness: p2Style.outlineThickness,
      scale: 6,
      drawShadow: true,
    });

    // Click either character pedestal directly to switch active P1/P2 slot!
    this.hitRects.push({
      id: 'pedestal_p1',
      x: 180,
      y: 160,
      w: 300,
      h: 340,
      onClick: () => {
        soundEngine.playUiMove();
        this.activeSlot = 1;
      },
    });
    this.hitRects.push({
      id: 'pedestal_p2',
      x: 800,
      y: 160,
      w: 300,
      h: 340,
      onClick: () => {
        soundEngine.playUiMove();
        this.activeSlot = 2;
      },
    });

    // Fighter Names & Dojo Ranks floating cleanly above each fighter (clear of tall Super hair!)
    drawDbzText(ctx, `P1 · ${p1.name}`, 330, 102, 52, {
      align: 'center',
      font: 'bangers',
      fill: this.activeSlot === 1 ? 'gold-flame' : '#F4F1EA',
      strokeWidth: 9,
      shadowOffset: 5,
    });
    drawDbzText(ctx, `${p1.archetype.toUpperCase()}  ·  RANK ${p1Rec.rank}`, 330, 138, 15, {
      align: 'center',
      font: 'russo',
      fill: '#CBD5E1',
      strokeWidth: 4,
      shadowOffset: 2,
      slant: 0,
    });

    const p2Heading = this.mode === 'arcade' ? 'GAUNTLET RIVAL' : `P2 · ${p2.name}`;
    drawDbzText(ctx, p2Heading, 950, 102, 52, {
      align: 'center',
      font: 'bangers',
      fill: this.activeSlot === 2 ? 'gold-flame' : '#F4F1EA',
      strokeWidth: 9,
      shadowOffset: 5,
    });
    drawDbzText(ctx, `${p2.archetype.toUpperCase()}  ·  RANK ${p2Rec.rank}`, 950, 138, 15, {
      align: 'center',
      font: 'russo',
      fill: '#CBD5E1',
      strokeWidth: 4,
      shadowOffset: 2,
      slant: 0,
    });

    // Dramatic Center VS Bolt + Super Form Preview Toggle
    drawDbzText(ctx, 'VS', 640, 315, 92, {
      align: 'center',
      font: 'bangers',
      fill: 'crimson-power',
      strokeWidth: 12,
      shadowOffset: 6,
      slant: -0.14,
    });

    // Super Form Preview Toggle Pill under VS
    const superX = 562;
    const superY = 382;
    drawNineSlicePanel(
      ctx,
      this.previewSuper ? 'metalPanel_yellowCorner' : 'glassPanel_corners',
      superX,
      superY,
      156,
      36,
      0.95,
      this.previewSuper ? 'rgba(180, 83, 9, 0.72)' : 'rgba(15, 14, 24, 0.75)'
    );
    drawDbzText(ctx, this.previewSuper ? 'SUPER FORM: ON' : 'PREVIEW SUPER', 640, superY + 19, 14, {
      align: 'center',
      font: 'russo',
      fill: this.previewSuper ? '#FFFBEB' : '#CBD5E1',
      strokeWidth: 4,
      shadowOffset: 1,
      slant: 0,
    });
    this.hitRects.push({
      id: 'toggle_super_preview',
      x: superX,
      y: superY,
      w: 156,
      h: 36,
      onClick: () => {
        soundEngine.playAbilityUnlock(this.previewSuper ? 1 : 3);
        this.previewSuper = !this.previewSuper;
      },
    });

    // --- 3 PROGRESSIVELY UNLOCKABLE ABILITY MEDALLIONS FOR P1 & P2 (SEAMLESS FLOATING) ---
    this.drawFighterAbilityRow(ctx, p1, 330, 526);
    this.drawFighterAbilityRow(ctx, p2, 950, 526);

    // --- SUBTLE SEAMLESS TOP CONSOLE STRIP ---
    // Back to Title
    drawNineSlicePanel(ctx, 'glassPanel_corners', 24, 20, 120, 40, 0.9);
    drawDbzText(ctx, '◄ TITLE', 84, 41, 22, {
      align: 'center',
      font: 'bangers',
      fill: this.hoveredId === 'back_title' ? 'gold-flame' : '#E2E8F0',
      strokeWidth: 5,
    });
    this.hitRects.push({
      id: 'back_title',
      x: 24,
      y: 20,
      w: 120,
      h: 40,
      onClick: () => {
        soundEngine.playUiClick();
        this.phase = 'title';
      },
    });

    // Mode + 5-Tier Difficulty cycler
    const diffProf = AI_PROFILES[this.difficulty];
    const stars = '★'.repeat(diffProf.stars) + '☆'.repeat(5 - diffProf.stars);
    const modeText =
      this.mode === 'versus2p'
        ? '2P LOCAL VERSUS'
        : `${this.mode.toUpperCase()} · ${diffProf.label} ${stars}`;
    const diffPanel =
      this.difficulty === 'demonic'
        ? 'metalPanel_redCorner'
        : this.difficulty === 'elite'
          ? 'metalPanel_yellowCorner'
          : 'metalPanel_blueCorner';
    drawNineSlicePanel(ctx, diffPanel, 156, 20, 356, 40, 0.92);
    drawDbzText(ctx, `◄  ${modeText}  ►`, 334, 41, 14, {
      align: 'center',
      font: 'russo',
      fill: this.difficulty === 'demonic' ? '#FCA5A5' : '#E0F2FE',
      strokeWidth: 4,
      shadowOffset: 1,
      slant: 0,
    });
    this.hitRects.push({
      id: 'cycle_diff',
      x: 156,
      y: 20,
      w: 356,
      h: 40,
      onClick: () => {
        soundEngine.playUiMove();
        if (this.mode === 'versus2p') {
          this.mode = 'escalation';
        } else {
          const i = DIFFICULTIES.indexOf(this.difficulty);
          this.difficulty = DIFFICULTIES[(i + 1) % DIFFICULTIES.length];
        }
      },
    });

    // Stage cycler (Top-Right)
    drawNineSlicePanel(ctx, 'metalPanel_greenCorner', 838, 20, 300, 40, 0.92);
    drawDbzText(ctx, `◄  STAGE: ${arena.name}  ►`, 988, 41, 15, {
      align: 'center',
      font: 'russo',
      fill: '#DCFCE7',
      strokeWidth: 4,
      shadowOffset: 1,
      slant: 0,
    });
    this.hitRects.push({
      id: 'cycle_stage',
      x: 838,
      y: 20,
      w: 300,
      h: 40,
      onClick: () => {
        soundEngine.playUiMove();
        this.arenaIndex = (this.arenaIndex + 1) % ARENA_LIST.length;
      },
    });

    this.drawSoundTogglePill(ctx, 1152, 20);

    // --- SEAMLESS CONSOLE BOTTOM FIGHTER PORTRAIT STRIP + FORGE + FIGHT! ---
    const stripY = 588;
    const tileW = 136;
    const tileH = 104;
    const gap = 12;
    const totalW = FIGHTER_LIST.length * tileW + (FIGHTER_LIST.length - 1) * gap;
    const startX = 640 - totalW * 0.5;

    FIGHTER_LIST.forEach((f, idx) => {
      const tx = startX + idx * (tileW + gap);
      const isP1 = this.p1Id === f.id;
      const isP2 = this.p2Id === f.id && this.mode !== 'arcade';
      const hov = this.hoveredId === `roster_${f.id}`;

      const panelKey = isP1
        ? 'metalPanel_redCorner'
        : isP2
          ? 'metalPanel_yellowCorner'
          : hov
            ? 'metalPanel_blueCorner'
            : 'metalPanel_plate';
      drawNineSlicePanel(ctx, panelKey, tx, stripY, tileW, tileH, 0.96, 'rgba(16, 14, 26, 0.9)');

      // Mini voxel fighter bust cleanly clipped inside the metallic portrait frame!
      const st = getActiveFighterStyle(this.profile, f.id);
      const miniVox = buildFighterVoxels(f.id, st, {
        pose: 'idle',
        animTime: this.animTime + idx,
        yaw: 0.4,
        facing: 1,
        awakened: this.previewSuper,
        charging: false,
        guarding: false,
        hurtFlash: 0,
        superFlash: 0,
        squashX: 1,
        squashY: 1,
      });
      ctx.save();
      ctx.beginPath();
      ctx.rect(tx + 6, stripY + 6, tileW - 12, tileH - 12);
      ctx.clip();
      renderVoxelStackToContext(ctx, miniVox, tx + tileW * 0.5, stripY + 86, {
        yaw: 0.4,
        shading: st.shading,
        lightAngleDeg: st.lightAngleDeg,
        outlineColor: st.palette.outline,
        outlineThickness: 1,
        scale: 2,
        drawShadow: false,
      });
      ctx.restore();

      drawDbzText(ctx, f.name, tx + tileW * 0.5, stripY + 90, 22, {
        align: 'center',
        font: 'bangers',
        fill: isP1 || isP2 ? 'gold-flame' : '#F4F1EA',
        strokeWidth: 5,
        shadowOffset: 2,
      });

      if (isP1) {
        drawDbzText(ctx, 'P1', tx + 18, stripY + 18, 19, {
          align: 'center',
          font: 'bangers',
          fill: '#FF5722',
          strokeWidth: 5,
        });
      }
      if (isP2) {
        drawDbzText(ctx, 'P2', tx + tileW - 18, stripY + 18, 19, {
          align: 'center',
          font: 'bangers',
          fill: '#FFD83B',
          strokeWidth: 5,
        });
      }

      this.hitRects.push({
        id: `roster_${f.id}`,
        x: tx,
        y: stripY,
        w: tileW,
        h: tileH,
        onClick: () => {
          soundEngine.playUiClick();
          if (this.activeSlot === 1) this.p1Id = f.id;
          else this.p2Id = f.id;
        },
      });
    });

    // Left of portrait strip: VOXEL FORGE button
    const forgeX = 48;
    const forgeW = 248;
    drawNineSlicePanel(
      ctx,
      this.hoveredId === 'open_forge' ? 'metalPanel_blueCorner' : 'metalPanel_plate',
      forgeX,
      stripY + 14,
      forgeW,
      74,
      0.96
    );
    drawDbzText(ctx, 'VOXEL FORGE', forgeX + forgeW * 0.5, stripY + 44, 34, {
      align: 'center',
      font: 'bangers',
      fill: 'cyan-ki',
      strokeWidth: 7,
      shadowOffset: 3,
    });
    drawDbzText(ctx, `CUSTOMIZE ${FIGHTERS[this.getSelectedFighter()].name} [F]`, forgeX + forgeW * 0.5, stripY + 72, 12, {
      align: 'center',
      font: 'russo',
      fill: '#CBD5E1',
      strokeWidth: 3,
      shadowOffset: 1,
      slant: 0,
    });
    this.hitRects.push({
      id: 'open_forge',
      x: forgeX,
      y: stripY + 14,
      w: forgeW,
      h: 74,
      onClick: () => {
        soundEngine.playUiClick();
        this.onOpenForge(this.getSelectedFighter());
      },
    });

    // Right of portrait strip: BLAZING FIGHT! LAUNCH BUTTON
    const fightX = 984;
    const fightW = 248;
    const pulse = Math.sin(this.animTime * 6) * 2;
    drawNineSlicePanel(
      ctx,
      'metalPanel_yellowCorner',
      fightX - pulse * 0.5,
      stripY + 10 - pulse * 0.5,
      fightW + pulse,
      82 + pulse,
      1,
      'rgba(185, 28, 28, 0.85)'
    );
    drawDbzText(ctx, 'FIGHT!!', fightX + fightW * 0.5, stripY + 46, 52, {
      align: 'center',
      font: 'bangers',
      fill: 'gold-flame',
      strokeWidth: 9,
      shadowOffset: 4,
    });
    drawDbzText(ctx, 'PRESS ENTER / CLICK', fightX + fightW * 0.5, stripY + 78, 12, {
      align: 'center',
      font: 'russo',
      fill: '#FEF08A',
      strokeWidth: 3,
      shadowOffset: 1,
      slant: 0,
    });
    this.hitRects.push({
      id: 'launch_fight',
      x: fightX,
      y: stripY + 10,
      w: fightW,
      h: 82,
      onClick: () => this.launchBattle(),
    });
  }

  private drawSelectPedestal(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    accent: string,
    active: boolean
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(10, 8, 18, 0.72)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 138, 30, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = active ? '#FFD83B' : accent;
    ctx.lineWidth = active ? 4 : 2.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 138, 30, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (active) {
      ctx.strokeStyle = 'rgba(255, 216, 59, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 152 + Math.sin(this.animTime * 6) * 4, 35, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFighterAbilityRow(
    ctx: CanvasRenderingContext2D,
    fighter: (typeof FIGHTERS)[FighterId],
    centerX: number,
    y: number
  ): void {
    const spacing = 148;
    const startX = centerX - spacing;
    fighter.abilities.forEach((ab, i) => {
      const ax = startX + i * spacing;
      drawAbilityEmblem(ctx, ab.id, ax - 42, y, 16, ab.accentColor, false);
      drawDragonStar(ctx, ax - 54, y - 12, 8, i + 1, true);
      drawDbzText(ctx, ab.shortName, ax - 18, y - 6, 17, {
        align: 'left',
        font: 'bangers',
        fill: ab.isUltimate ? 'gold-flame' : '#F4F1EA',
        strokeWidth: 4,
        shadowOffset: 2,
      });
      drawDbzText(ctx, `${ab.unlockXp} XP`, ax - 18, y + 11, 11, {
        align: 'left',
        font: 'russo',
        fill: '#94A3B8',
        strokeWidth: 3,
        shadowOffset: 1,
        slant: 0,
      });
    });
  }

  private drawSoundTogglePill(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const muted = soundEngine.isMuted();
    drawNineSlicePanel(
      ctx,
      muted ? 'metalPanel_redCorner' : 'glassPanel_corners',
      x,
      y,
      104,
      40,
      0.92
    );
    drawDbzText(ctx, muted ? 'SFX OFF' : 'BGM ON', x + 52, y + 21, 14, {
      align: 'center',
      font: 'russo',
      fill: muted ? '#FCA5A5' : '#FDE047',
      strokeWidth: 4,
      shadowOffset: 1,
      slant: 0,
    });
    this.hitRects.push({
      id: 'toggle_sound',
      x,
      y,
      w: 104,
      h: 40,
      onClick: () => {
        soundEngine.toggleMute();
      },
    });
  }
}
