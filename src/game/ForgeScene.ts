import * as ex from 'excalibur';
import { soundEngine } from '../audio/soundEngine';
import { FIGHTERS, FIGHTER_LIST, cloneStyle } from '../data/fighters';
import { getActiveFighterStyle, resetFighterStyle, setActiveFighterStyle } from '../data/progression';
import type { DojoProfile, FighterId, FighterPose, ParametricStyle } from '../data/types';
import { buildFighterVoxels, renderVoxelStackToContext } from '../engine/spriteStack';
import {
  drawDbzText,
  drawNineSlicePanel,
  drawSpriteBar,
  uiSprites,
} from '../engine/uiSprites';

interface ClickZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  onDown: (px: number, py: number) => void;
  onDrag?: (px: number, py: number) => void;
}

const POSES: { id: FighterPose; label: string }[] = [
  { id: 'idle', label: 'IDLE' },
  { id: 'punch1', label: 'STRIKE' },
  { id: 'spin_kick', label: 'SPIN' },
  { id: 'charge', label: 'CHARGE' },
  { id: 'beam_fire', label: 'BEAM' },
  { id: 'victory', label: 'VICTORY' },
];

const SWATCH_SETS: Record<string, string[]> = {
  primary: ['#EB5E1B', '#F1F5F9', '#3B2F7F', '#E2E8F0', '#DC2626', '#0EA5E9', '#10B981', '#18181B'],
  secondary: ['#1D4ED8', '#1E3A8A', '#F4F1EA', '#7E22CE', '#F59E0B', '#DC2626', '#14B8A6', '#0F172A'],
  hair: ['#1B1A24', '#F4F1EA', '#8B2FC9', '#DC2626', '#0284C7', '#16A34A', '#F59E0B'],
  superHair: ['#FFD84A', '#38BDF8', '#F43F5E', '#FB923C', '#E2E8F0', '#A855F7', '#4ADE80'],
  superAura: ['#FDE047', '#38BDF8', '#FB7185', '#FB923C', '#34D399', '#C084FC', '#FFFFFF'],
};

/**
 * 100% Pure-Canvas Console Parametric Voxel Forge Scene (Zero HTML inputs!).
 * Adapts the Forge UI8 Parametric Sprite Stacking workflow natively inside Excalibur.js.
 */
export class ForgeScene extends ex.Scene {
  private profile!: DojoProfile;
  private onExit!: () => void;

  private activeFighter: FighterId = 'kairo';
  private workingStyle!: ParametricStyle;
  private viewMode: 'turntable' | 'sheet' = 'turntable';
  private poseIndex = 0;
  private previewAwakened = false;

  private yaw = 0.45;
  private autoSpin = true;
  private animTime = 0;
  private statusMsg = 'DRAG STAGE TO SPIN 360°';

  private zones: ClickZone[] = [];
  private activeDragZone: ClickZone | null = null;
  private draggingStage = false;
  private dragStartX = 0;
  private dragStartYaw = 0;

  private boundDown?: (e: PointerEvent) => void;
  private boundMove?: (e: PointerEvent) => void;
  private boundUp?: () => void;
  private boundKey?: (e: KeyboardEvent) => void;

  configure(profile: DojoProfile, fighterId: FighterId, onExit: () => void): void {
    this.profile = profile;
    this.activeFighter = fighterId;
    this.workingStyle = getActiveFighterStyle(profile, fighterId);
    this.onExit = onExit;
    this.viewMode = 'turntable';
    this.poseIndex = 0;
    this.previewAwakened = false;
    this.autoSpin = true;
    this.statusMsg = 'DRAG STAGE TO SPIN 360°';
  }

  override onActivate(ctx: ex.SceneActivationContext): void {
    this.clear();
    uiSprites.preload();
    soundEngine.setMusic('title');

    const root = new ex.Actor({
      pos: ex.vec(640, 360),
      width: 1280,
      height: 720,
      anchor: ex.vec(0.5, 0.5),
      collisionType: ex.CollisionType.PreventCollision,
      z: 1,
    });
    root.graphics.use(
      new ex.Canvas({
        width: 1280,
        height: 720,
        cache: false,
        draw: (c) => this.renderForge(c),
      })
    );
    this.add(root);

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

    this.boundDown = (e: PointerEvent) => {
      soundEngine.unlock();
      const pt = toLogical(e);
      for (const z of this.zones) {
        if (pt.x >= z.x && pt.x <= z.x + z.w && pt.y >= z.y && pt.y <= z.y + z.h) {
          z.onDown(pt.x, pt.y);
          if (z.onDrag) this.activeDragZone = z;
          return;
        }
      }
      // Dragging the left stage rotates the 3D sprite-stack!
      if (pt.x < 840 && pt.y > 82 && pt.y < 640 && this.viewMode === 'turntable') {
        this.draggingStage = true;
        this.autoSpin = false;
        this.dragStartX = pt.x;
        this.dragStartYaw = this.yaw;
      }
    };

    this.boundMove = (e: PointerEvent) => {
      const pt = toLogical(e);
      if (this.activeDragZone?.onDrag) {
        this.activeDragZone.onDrag(pt.x, pt.y);
      } else if (this.draggingStage) {
        this.yaw = this.dragStartYaw + (pt.x - this.dragStartX) * 0.014;
      }
    };

    this.boundUp = () => {
      this.activeDragZone = null;
      this.draggingStage = false;
    };

    this.boundKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        soundEngine.playUiClick();
        this.onExit();
      }
    };

    canvas.addEventListener('pointerdown', this.boundDown);
    window.addEventListener('pointermove', this.boundMove);
    window.addEventListener('pointerup', this.boundUp);
    window.addEventListener('keydown', this.boundKey);
  }

  override onDeactivate(ctx: ex.SceneActivationContext): void {
    const canvas = ctx.engine.canvas;
    if (this.boundDown) canvas.removeEventListener('pointerdown', this.boundDown);
    if (this.boundMove) window.removeEventListener('pointermove', this.boundMove);
    if (this.boundUp) window.removeEventListener('pointerup', this.boundUp);
    if (this.boundKey) window.removeEventListener('keydown', this.boundKey);
  }

  override onPreUpdate(_engine: ex.Engine, delta: number): void {
    const dt = Math.min(0.05, delta / 1000);
    this.animTime += dt;
    if (this.autoSpin && !this.draggingStage) {
      this.yaw += dt * 0.9;
    }
  }

  private renderForge(ctx: CanvasRenderingContext2D): void {
    this.zones = [];

    // Deep Dojo Spotlight Backdrop
    const bg = ctx.createRadialGradient(430, 360, 40, 430, 360, 620);
    bg.addColorStop(0, '#2C2838');
    bg.addColorStop(0.55, '#191722');
    bg.addColorStop(1, '#0D0B12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1280, 720);

    // --- TOP CONSOLE BAR (FIGHTER TABS + VIEW MODE + BACK) ---
    drawNineSlicePanel(ctx, 'glassPanel_corners', 24, 18, 124, 44, 0.94);
    drawDbzText(ctx, '◄ BACK', 86, 41, 24, {
      align: 'center',
      font: 'bangers',
      fill: '#F4F1EA',
      strokeWidth: 5,
    });
    this.zones.push({
      id: 'forge_back',
      x: 24,
      y: 18,
      w: 124,
      h: 44,
      onDown: () => {
        soundEngine.playUiClick();
        this.onExit();
      },
    });

    FIGHTER_LIST.forEach((f, idx) => {
      const fx = 166 + idx * 124;
      const active = this.activeFighter === f.id;
      drawNineSlicePanel(
        ctx,
        active ? 'metalPanel_yellowCorner' : 'metalPanel_plate',
        fx,
        18,
        116,
        44,
        0.95
      );
      drawDbzText(ctx, f.name, fx + 58, 41, 24, {
        align: 'center',
        font: 'bangers',
        fill: active ? 'gold-flame' : '#CBD5E1',
        strokeWidth: 5,
      });
      this.zones.push({
        id: `ftab_${f.id}`,
        x: fx,
        y: 18,
        w: 116,
        h: 44,
        onDown: () => {
          soundEngine.playUiClick();
          this.activeFighter = f.id;
          this.workingStyle = getActiveFighterStyle(this.profile, f.id);
        },
      });
    });

    // Turntable vs 8-Dir Sheet toggle
    drawNineSlicePanel(
      ctx,
      this.viewMode === 'turntable' ? 'metalPanel_blueCorner' : 'metalPanel_yellowCorner',
      676,
      18,
      166,
      44,
      0.95
    );
    drawDbzText(
      ctx,
      this.viewMode === 'turntable' ? 'VIEW: 360° SPIN' : 'VIEW: 8-DIR SHEET',
      759,
      41,
      14,
      { align: 'center', font: 'russo', fill: '#FFFFFF', strokeWidth: 4, slant: 0 }
    );
    this.zones.push({
      id: 'toggle_view',
      x: 676,
      y: 18,
      w: 166,
      h: 44,
      onDown: () => {
        soundEngine.playUiClick();
        this.viewMode = this.viewMode === 'turntable' ? 'sheet' : 'turntable';
      },
    });

    // --- LEFT CENTERPIECE: LIVE 3D VOXEL STAGE ---
    const pose = POSES[this.poseIndex].id;
    const voxels = buildFighterVoxels(this.activeFighter, this.workingStyle, {
      pose,
      animTime: this.animTime,
      yaw: this.yaw,
      facing: 1,
      awakened: this.previewAwakened,
      charging: pose === 'charge',
      guarding: false,
      hurtFlash: 0,
      superFlash: 0,
      squashX: 1,
      squashY: 1,
    });

    if (this.viewMode === 'turntable') {
      // Glowing Dojo Pedestal
      ctx.save();
      ctx.fillStyle = 'rgba(10, 8, 16, 0.72)';
      ctx.beginPath();
      ctx.ellipse(434, 545, 175, 42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = this.previewAwakened ? '#FFD83B' : '#38BDF8';
      ctx.lineWidth = 3;
      ctx.stroke();

      if (this.previewAwakened || pose === 'charge') {
        const col = this.previewAwakened
          ? this.workingStyle.palette.superAura
          : this.workingStyle.palette.aura;
        const g = ctx.createRadialGradient(434, 370, 20, 434, 370, 210);
        g.addColorStop(0, col + '88');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(434, 370, 210, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      renderVoxelStackToContext(ctx, voxels, 434, 536, {
        yaw: this.yaw,
        shading: this.workingStyle.shading,
        lightAngleDeg: this.workingStyle.lightAngleDeg,
        outlineColor: this.workingStyle.palette.outline,
        outlineThickness: this.workingStyle.outlineThickness,
        scale: Math.max(5, this.workingStyle.voxelScale + 4),
        drawShadow: true,
      });

      const deg = Math.round((((this.yaw * 180) / Math.PI) % 360 + 360) % 360);
      drawDbzText(
        ctx,
        `${FIGHTERS[this.activeFighter].name} · YAW ${String(deg).padStart(3, '0')}° · ${voxels.length} VOXELS`,
        434,
        106,
        24,
        { align: 'center', font: 'bangers', fill: 'gold-flame', strokeWidth: 6 }
      );
      drawDbzText(ctx, this.statusMsg, 434, 608, 14, {
        align: 'center',
        font: 'russo',
        fill: '#94A3B8',
        strokeWidth: 4,
        slant: 0,
      });
    } else {
      // 8-DIRECTION SPRITE SHEET PREVIEW!
      const cols = 4;
      const cellW = 196;
      const cellH = 236;
      const ox = 42;
      const oy = 96;
      const labels = ['E 0°', 'SE 45°', 'S 90°', 'SW 135°', 'W 180°', 'NW 225°', 'N 270°', 'NE 315°'];
      for (let i = 0; i < 8; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = ox + col * cellW;
        const cy = oy + row * cellH;
        drawNineSlicePanel(ctx, 'glassPanel_corners', cx, cy, cellW - 10, cellH - 12, 0.65, 'rgba(18,16,28,0.6)');
        renderVoxelStackToContext(ctx, voxels, cx + (cellW - 10) * 0.5, cy + cellH - 46, {
          yaw: (i / 8) * Math.PI * 2,
          shading: this.workingStyle.shading,
          lightAngleDeg: this.workingStyle.lightAngleDeg,
          outlineColor: this.workingStyle.palette.outline,
          outlineThickness: this.workingStyle.outlineThickness,
          scale: 3,
          drawShadow: true,
        });
        drawDbzText(ctx, labels[i], cx + 14, cy + 20, 13, {
          align: 'left',
          font: 'russo',
          fill: '#E2E8F0',
          strokeWidth: 3,
          slant: 0,
        });
      }
    }

    // Bottom Pose Strip + Super Form Toggle
    POSES.forEach((p, idx) => {
      const px = 28 + idx * 108;
      const act = this.poseIndex === idx;
      drawNineSlicePanel(
        ctx,
        act ? 'metalPanel_yellowCorner' : 'glassPanel_corners',
        px,
        652,
        100,
        42,
        0.92
      );
      drawDbzText(ctx, p.label, px + 50, 674, 14, {
        align: 'center',
        font: 'russo',
        fill: act ? '#FFD83B' : '#CBD5E1',
        strokeWidth: 3,
        slant: 0,
      });
      this.zones.push({
        id: `pose_${p.id}`,
        x: px,
        y: 652,
        w: 100,
        h: 42,
        onDown: () => {
          soundEngine.playUiMove();
          this.poseIndex = idx;
        },
      });
    });

    // Super Form toggle button next to poses
    drawNineSlicePanel(
      ctx,
      this.previewAwakened ? 'metalPanel_yellowCorner' : 'metalPanel_redCorner',
      684,
      652,
      158,
      42,
      0.95
    );
    drawDbzText(ctx, this.previewAwakened ? 'FORM: SUPER' : 'FORM: BASE', 763, 674, 15, {
      align: 'center',
      font: 'russo',
      fill: '#FFFBEB',
      strokeWidth: 4,
      slant: 0,
    });
    this.zones.push({
      id: 'forge_super',
      x: 684,
      y: 652,
      w: 158,
      h: 42,
      onDown: () => {
        soundEngine.playAbilityUnlock(this.previewAwakened ? 1 : 3);
        this.previewAwakened = !this.previewAwakened;
      },
    });

    // --- RIGHT METALLIC KENNEY SPRITE CONTROL BOARD ---
    const panelX = 860;
    const panelW = 396;
    drawNineSlicePanel(ctx, 'metalPanel_plate', panelX, 18, panelW, 676, 0.96, 'rgba(14, 12, 22, 0.92)');

    drawDbzText(ctx, 'PARAMETRIC FORGE', panelX + panelW * 0.5, 48, 34, {
      align: 'center',
      font: 'bangers',
      fill: 'gold-flame',
      strokeWidth: 6,
    });

    // 1. Color Swatch Pickers
    let cy = 84;
    const swatchRows: { key: keyof ParametricStyle['palette']; label: string }[] = [
      { key: 'primary', label: 'GI / ARMOR' },
      { key: 'secondary', label: 'TRIM' },
      { key: 'hair', label: 'BASE HAIR' },
      { key: 'superHair', label: 'SUPER HAIR' },
      { key: 'superAura', label: 'AURA' },
    ];
    for (const row of swatchRows) {
      drawDbzText(ctx, row.label, panelX + 20, cy + 12, 13, {
        align: 'left',
        font: 'russo',
        fill: '#CBD5E1',
        strokeWidth: 3,
        slant: 0,
      });
      const palette = SWATCH_SETS[row.key];
      const curHex = this.workingStyle.palette[row.key].toUpperCase();
      palette.forEach((hex, sIdx) => {
        const sx = panelX + 148 + sIdx * 29;
        const selected = curHex === hex.toUpperCase();
        ctx.fillStyle = selected ? '#FFFFFF' : '#140F1F';
        ctx.fillRect(sx - 2, cy - 2, 24, 24);
        ctx.fillStyle = hex;
        ctx.fillRect(sx, cy, 20, 20);
        this.zones.push({
          id: `sw_${row.key}_${sIdx}`,
          x: sx - 2,
          y: cy - 2,
          w: 24,
          h: 24,
          onDown: () => {
            soundEngine.playUiMove();
            this.workingStyle.palette[row.key] = hex;
            this.statusMsg = 'MODIFIED · CLICK SAVE TO APPLY';
          },
        });
      });
      cy += 34;
    }

    // 2. Real CC0 Kenney Sprite Slider Bars (Click or Drag!)
    cy += 12;
    this.drawSpriteSlider(
      ctx,
      panelX + 20,
      cy,
      panelW - 40,
      'SHADING',
      this.workingStyle.shading.toFixed(2),
      this.workingStyle.shading,
      'yellow',
      (t) => {
        this.workingStyle.shading = Math.round(t * 20) / 20;
      }
    );
    cy += 50;
    this.drawSpriteSlider(
      ctx,
      panelX + 20,
      cy,
      panelW - 40,
      'LIGHT ANGLE',
      `${this.workingStyle.lightAngleDeg}°`,
      this.workingStyle.lightAngleDeg / 360,
      'blue',
      (t) => {
        this.workingStyle.lightAngleDeg = Math.round((t * 360) / 5) * 5;
      }
    );
    cy += 50;
    this.drawSpriteSlider(
      ctx,
      panelX + 20,
      cy,
      panelW - 40,
      'HAIR SPIKES',
      `${this.workingStyle.hairSpikeScale.toFixed(2)}X`,
      (this.workingStyle.hairSpikeScale - 0.65) / 0.9,
      'red',
      (t) => {
        this.workingStyle.hairSpikeScale = Math.round((0.65 + t * 0.9) * 20) / 20;
      }
    );
    cy += 50;
    this.drawSpriteSlider(
      ctx,
      panelX + 20,
      cy,
      panelW - 40,
      'VOXEL SCALE',
      `${this.workingStyle.voxelScale}X`,
      (this.workingStyle.voxelScale - 2) / 2,
      'green',
      (t) => {
        this.workingStyle.voxelScale = Math.round(2 + t * 2);
      }
    );

    // 3. Sprite Gear Toggle Pips (dotYellow / dot_shadow)
    cy += 56;
    const gearItems: {
      key: 'showCape' | 'showScouter' | 'showHalo' | 'showTail' | 'battleDamaged';
      label: string;
    }[] = [
      { key: 'showCape', label: 'WEIGHTED CAPE' },
      { key: 'showScouter', label: 'POWER SCOUTER' },
      { key: 'showHalo', label: 'OTHERWORLD HALO' },
      { key: 'showTail', label: 'SAIYAN / EMPEROR TAIL' },
      { key: 'battleDamaged', label: 'BATTLE-DAMAGED GI' },
    ];

    const dotOn = uiSprites.get('dotYellow');
    const dotOff = uiSprites.get('dot_shadow');

    for (const g of gearItems) {
      const val = this.workingStyle[g.key];
      drawDbzText(ctx, g.label, panelX + 22, cy + 12, 13, {
        align: 'left',
        font: 'russo',
        fill: val ? '#FEF08A' : '#94A3B8',
        strokeWidth: 3,
        slant: 0,
      });
      const dotImg = val ? dotOn : dotOff;
      if (dotImg) {
        ctx.drawImage(dotImg, panelX + panelW - 48, cy + 1, 22, 22);
      } else {
        ctx.fillStyle = val ? '#FACC15' : '#334155';
        ctx.beginPath();
        ctx.arc(panelX + panelW - 37, cy + 12, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      this.zones.push({
        id: `gear_${g.key}`,
        x: panelX + 16,
        y: cy - 2,
        w: panelW - 32,
        h: 28,
        onDown: () => {
          soundEngine.playUiClick();
          this.workingStyle[g.key] = !this.workingStyle[g.key];
          this.statusMsg = 'MODIFIED · CLICK SAVE TO APPLY';
        },
      });
      cy += 32;
    }

    // 4. Bottom Reset & Save Buttons
    const btnY = 626;
    drawNineSlicePanel(ctx, 'metalPanel_redCorner', panelX + 20, btnY, 128, 48, 0.95);
    drawDbzText(ctx, 'RESET', panelX + 84, btnY + 25, 26, {
      align: 'center',
      font: 'bangers',
      fill: '#FECACA',
      strokeWidth: 5,
    });
    this.zones.push({
      id: 'forge_reset',
      x: panelX + 20,
      y: btnY,
      w: 128,
      h: 48,
      onDown: () => {
        soundEngine.playUiClick();
        this.workingStyle = resetFighterStyle(this.profile, this.activeFighter);
        this.statusMsg = 'RESET TO DEFAULT PRESET';
      },
    });

    drawNineSlicePanel(
      ctx,
      'metalPanel_yellowCorner',
      panelX + 160,
      btnY,
      216,
      48,
      1,
      'rgba(180, 83, 9, 0.85)'
    );
    drawDbzText(ctx, 'SAVE & APPLY', panelX + 268, btnY + 25, 30, {
      align: 'center',
      font: 'bangers',
      fill: 'gold-flame',
      strokeWidth: 6,
    });
    this.zones.push({
      id: 'forge_save',
      x: panelX + 160,
      y: btnY,
      w: 216,
      h: 48,
      onDown: () => {
        soundEngine.playAbilityUnlock(1);
        setActiveFighterStyle(this.profile, this.activeFighter, cloneStyle(this.workingStyle));
        this.statusMsg = 'SAVED TO DOJO PROFILE!';
        setTimeout(() => this.onExit(), 220);
      },
    });
  }

  private drawSpriteSlider(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    label: string,
    valText: string,
    ratio: number,
    color: 'green' | 'red' | 'blue' | 'yellow',
    onChange: (t: number) => void
  ): void {
    drawDbzText(ctx, label, x, y + 6, 13, {
      align: 'left',
      font: 'russo',
      fill: '#CBD5E1',
      strokeWidth: 3,
      slant: 0,
    });
    drawDbzText(ctx, valText, x + w, y + 6, 13, {
      align: 'right',
      font: 'russo',
      fill: '#FDE047',
      strokeWidth: 3,
      slant: 0,
    });
    drawSpriteBar(ctx, x, y + 18, w, 18, ratio, color);

    const applyAt = (px: number) => {
      const t = Math.max(0, Math.min(1, (px - x) / w));
      onChange(t);
      this.statusMsg = 'MODIFIED · CLICK SAVE TO APPLY';
    };

    this.zones.push({
      id: `slider_${label}`,
      x: x - 4,
      y: y + 12,
      w: w + 8,
      h: 30,
      onDown: (px) => {
        soundEngine.playUiMove();
        applyAt(px);
      },
      onDrag: (px) => applyAt(px),
    });
  }
}
