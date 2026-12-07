import * as ex from 'excalibur';
import { soundEngine } from '../audio/soundEngine';
import { FIGHTERS } from '../data/fighters';
import type { DojoFighterRecord, FighterHudSnapshot, MatchConfig, MatchHudState } from '../data/types';
import {
  drawAbilityEmblem,
  drawDbzText,
  drawDragonStar,
  drawNineSlicePanel,
  drawSpriteBar,
} from '../engine/uiSprites';
import type { AbilityUnlockEvent } from './FighterActor';
import { touchController } from './TouchController';

export interface HudHitZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  onClick: () => void;
}

export interface VictoryOverlayData {
  winner: 1 | 2 | 0;
  p1Mastery: number;
  p1MaxCombo: number;
  p1ClashesWon: number;
  record: DojoFighterRecord;
  config: MatchConfig;
  isArcadeNext: boolean;
}

/**
 * 100% Pure-Canvas Excalibur ScreenElement HUD (Zero HTML elements!).
 * Renders CC0 Kenney 3-slice sprite bars, metallic plates, Dragon Spheres,
 * chained ability medallions, ergonomic mobile touch gamepad overlay,
 * comic unlock banners, Beam Clash meter, Pause menu, and Victory screen.
 */
export class BattleHudActor extends ex.ScreenElement {
  state: MatchHudState | null = null;
  paused = false;
  victory: VictoryOverlayData | null = null;
  hitZones: HudHitZone[] = [];

  // Smooth white damage trail bars
  private p1HpTrail = 1;
  private p2HpTrail = 1;

  // Unlock / Awakening callout banner timer
  private unlockEvent: AbilityUnlockEvent | null = null;
  private unlockTimer = 0;

  // Callbacks wired by BattleScene
  onTogglePause?: () => void;
  onRematch?: () => void;
  onNextArcade?: () => void;
  onReturnSelect?: () => void;
  onOpenForge?: () => void;
  onTrainUnlock?: () => void;
  onTrainRefill?: () => void;

  constructor() {
    super({
      pos: ex.vec(0, 0),
      width: 1280,
      height: 720,
      anchor: ex.vec(0, 0),
      z: 50,
    });
  }

  override onInitialize(): void {
    const canvas = new ex.Canvas({
      width: 1280,
      height: 720,
      cache: false,
      draw: (ctx) => this.drawHud(ctx),
    });
    this.graphics.use(canvas);
  }

  triggerUnlockBanner(ev: AbilityUnlockEvent): void {
    this.unlockEvent = ev;
    this.unlockTimer = 2.5;
  }

  resetMatch(): void {
    this.p1HpTrail = 1;
    this.p2HpTrail = 1;
    this.unlockEvent = null;
    this.unlockTimer = 0;
    this.paused = false;
    this.victory = null;
  }

  handlePointerDown(x: number, y: number): boolean {
    for (const z of this.hitZones) {
      if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
        z.onClick();
        return true;
      }
    }
    return false;
  }

  override onPreUpdate(_engine: ex.Engine, delta: number): void {
    const dt = Math.min(0.05, delta / 1000);
    if (this.unlockTimer > 0) {
      this.unlockTimer = Math.max(0, this.unlockTimer - dt);
      if (this.unlockTimer <= 0) this.unlockEvent = null;
    }
    if (this.state) {
      const r1 = this.state.p1.hp / this.state.p1.maxHp;
      const r2 = this.state.p2.hp / this.state.p2.maxHp;
      if (r1 < this.p1HpTrail) this.p1HpTrail = Math.max(r1, this.p1HpTrail - dt * 0.45);
      else this.p1HpTrail = r1;
      if (r2 < this.p2HpTrail) this.p2HpTrail = Math.max(r2, this.p2HpTrail - dt * 0.45);
      else this.p2HpTrail = r2;
    }
  }

  private drawHud(ctx: CanvasRenderingContext2D): void {
    this.hitZones = [];
    if (!this.state) return;
    const s = this.state;

    // --- TOP LEFT (P1) & TOP RIGHT (P2) SPRITE HEALTH / KI / MASTERY BARS ---
    this.drawFighterTopBar(ctx, 1, s.p1, this.p1HpTrail);
    this.drawFighterTopBar(ctx, 2, s.p2, this.p2HpTrail);

    // --- TOP CENTER ARCADE ROUND CLOCK + SOUND / PAD / MENU SPRITE BUTTONS ---
    drawNineSlicePanel(ctx, 'metalPanel_plate', 566, 12, 148, 92, 0.95, 'rgba(14, 12, 22, 0.9)');
    const modeLabel =
      s.mode === 'arcade'
        ? `STAGE ${s.arcadeStage + 1}/3`
        : s.mode === 'versus2p'
          ? '2P VERSUS'
          : s.mode === 'training'
            ? 'TRAINING'
            : 'ESCALATION';
    drawDbzText(ctx, modeLabel, 640, 25, 11, {
      align: 'center',
      font: 'russo',
      fill: '#94A3B8',
      strokeWidth: 3,
      shadowOffset: 1,
      slant: 0,
    });
    drawDbzText(ctx, s.mode === 'training' ? '∞' : String(s.timer).padStart(2, '0'), 640, 54, 42, {
      align: 'center',
      font: 'bangers',
      fill: s.timer <= 15 && s.mode !== 'training' ? 'crimson-power' : 'gold-flame',
      strokeWidth: 7,
      shadowOffset: 3,
    });

    // Clickable Sound, Touch-Pad, and Menu sprite tabs
    const miniBtns = [
      {
        id: 'hud_mute',
        x: 572,
        w: 42,
        txt: soundEngine.isMuted() ? 'OFF' : 'BGM',
        col: soundEngine.isMuted() ? '#FCA5A5' : '#FDE047',
        fn: () => soundEngine.toggleMute(),
      },
      {
        id: 'hud_pad',
        x: 618,
        w: 44,
        txt: 'PAD',
        col: touchController.isPadEnabled() ? '#38BDF8' : '#94A3B8',
        fn: () => {
          soundEngine.playUiClick();
          touchController.togglePad();
        },
      },
      {
        id: 'hud_pause',
        x: 666,
        w: 42,
        txt: 'MENU',
        col: '#F4F1EA',
        fn: () => {
          soundEngine.playUiClick();
          this.onTogglePause?.();
        },
      },
    ];
    for (const b of miniBtns) {
      drawNineSlicePanel(ctx, 'glassPanel_corners', b.x, 78, b.w, 22, 0.9);
      drawDbzText(ctx, b.txt, b.x + b.w * 0.5, 90, 9, {
        align: 'center',
        font: 'russo',
        fill: b.col,
        strokeWidth: 3,
        slant: 0,
      });
      this.hitZones.push({ id: b.id, x: b.x, y: 78, w: b.w, h: 22, onClick: b.fn });
    }

    // Training Dojo Quick Sprite Buttons (cleanly below clock!)
    if (s.mode === 'training' && !this.paused && !this.victory) {
      drawNineSlicePanel(ctx, 'metalPanel_yellowCorner', 488, 114, 150, 30, 0.92);
      drawDbzText(ctx, 'UNLOCK TIER III', 563, 130, 12, {
        align: 'center',
        font: 'russo',
        fill: '#FFFBEB',
        strokeWidth: 3,
        slant: 0,
      });
      this.hitZones.push({
        id: 'train_unlock',
        x: 488,
        y: 114,
        w: 150,
        h: 30,
        onClick: () => {
          soundEngine.playAbilityUnlock(3);
          this.onTrainUnlock?.();
        },
      });

      drawNineSlicePanel(ctx, 'metalPanel_blueCorner', 648, 114, 144, 30, 0.92);
      drawDbzText(ctx, 'REFILL HP + KI', 720, 130, 12, {
        align: 'center',
        font: 'russo',
        fill: '#E0F2FE',
        strokeWidth: 3,
        slant: 0,
      });
      this.hitZones.push({
        id: 'train_refill',
        x: 648,
        y: 114,
        w: 144,
        h: 30,
        onClick: () => {
          soundEngine.playUiClick();
          this.onTrainRefill?.();
        },
      });
    }

    // --- BOTTOM CONTROLS / ABILITY DOCKS (ADAPTS SEAMLESSLY FOR DESKTOP vs MOBILE!) ---
    if (touchController.isLandscapeOverlayActive() && !this.paused && !this.victory) {
      // Landscape mobile/tablet: Floating Left Joystick + Right Arcade Arc + Direct-Tap Center Abilities!
      touchController.drawLandscapeOverlay(ctx, s);
    } else if (touchController.isPortraitDeckActive()) {
      // Portrait handheld mode: Top 16:9 battlefield stays 100% unobstructed (controls live on bottom deck!)
    } else {
      // Desktop keyboard HUD: Dual P1 & P2 Ability Medallion Docks + compact keystrip
      this.drawAbilityDock(ctx, 1, s.p1, s.mode === 'versus2p');
      this.drawAbilityDock(ctx, 2, s.p2, s.mode === 'versus2p');
      drawDbzText(ctx, 'WASD FLY · J/K COMBO · L CHARGE · SPACE GUARD · SHIFT VANISH · U/I/O ABILITIES', 640, 704, 11, {
        align: 'center',
        font: 'russo',
        fill: 'rgba(244, 241, 234, 0.72)',
        strokeWidth: 3,
        shadowOffset: 1,
        slant: 0,
      });
    }

    // --- COMIC ABILITY UNLOCK / AWAKENING SLASH BANNER ---
    if (this.unlockEvent && this.unlockTimer > 0) {
      this.drawUnlockSlash(ctx, this.unlockEvent, this.unlockTimer);
    }

    // --- INTERACTIVE BEAM CLASH METER ---
    if (s.clash.active) {
      this.drawBeamClashMeter(ctx, s);
    }

    // --- PURE IN-CANVAS PAUSE MENU ---
    if (this.paused && !this.victory) {
      this.drawPauseOverlay(ctx);
    }

    // --- PURE IN-CANVAS VICTORY SCREEN ---
    if (this.victory) {
      this.drawVictoryOverlay(ctx, this.victory);
    }
  }

  private drawFighterTopBar(
    ctx: CanvasRenderingContext2D,
    slot: 1 | 2,
    snap: FighterHudSnapshot,
    hpTrail: number
  ): void {
    const isP1 = slot === 1;
    const panelX = isP1 ? 20 : 720;
    const panelW = 540;
    const panelY = 12;

    drawNineSlicePanel(
      ctx,
      snap.awakened
        ? 'metalPanel_yellowCorner'
        : isP1
          ? 'metalPanel_redCorner'
          : 'metalPanel_blueCorner',
      panelX,
      panelY,
      panelW,
      92,
      0.95,
      'rgba(14, 12, 22, 0.86)'
    );

    // Name + Scouter Power Level + 3 Glowing Dragon Spheres (Tier I / II / III status!)
    if (isP1) {
      drawDbzText(ctx, snap.name, panelX + 18, panelY + 22, 28, {
        align: 'left',
        font: 'bangers',
        fill: snap.awakened ? 'gold-flame' : '#FFF8E7',
        strokeWidth: 6,
      });
      // 3 Dragon Spheres showing progressive ability unlocks!
      for (let t = 0; t < 3; t++) {
        drawDragonStar(ctx, panelX + 148 + t * 28, panelY + 21, 10, t + 1, snap.unlockedTier >= t + 1);
      }
      if (snap.awakened) {
        drawDbzText(ctx, snap.awakeningTitle, panelX + 236, panelY + 22, 13, {
          align: 'left',
          font: 'russo',
          fill: '#FFD83B',
          strokeWidth: 3,
          slant: -0.1,
        });
      }
      drawDbzText(ctx, `PL ${snap.powerLevel.toLocaleString()}`, panelX + panelW - 18, panelY + 22, 15, {
        align: 'right',
        font: 'russo',
        fill: '#FDE047',
        strokeWidth: 4,
        slant: 0,
      });
    } else {
      drawDbzText(ctx, `PL ${snap.powerLevel.toLocaleString()}`, panelX + 18, panelY + 22, 15, {
        align: 'left',
        font: 'russo',
        fill: '#FDE047',
        strokeWidth: 4,
        slant: 0,
      });
      if (snap.awakened) {
        drawDbzText(ctx, snap.awakeningTitle, panelX + panelW - 236, panelY + 22, 13, {
          align: 'right',
          font: 'russo',
          fill: '#FFD83B',
          strokeWidth: 3,
          slant: -0.1,
        });
      }
      for (let t = 0; t < 3; t++) {
        drawDragonStar(
          ctx,
          panelX + panelW - 148 - t * 28,
          panelY + 21,
          10,
          t + 1,
          snap.unlockedTier >= t + 1
        );
      }
      drawDbzText(ctx, snap.name, panelX + panelW - 18, panelY + 22, 28, {
        align: 'right',
        font: 'bangers',
        fill: snap.awakened ? 'gold-flame' : '#FFF8E7',
        strokeWidth: 6,
      });
    }

    // Real CC0 Kenney 3-Slice HP Bar!
    const barX = panelX + 16;
    const barW = panelW - 32;
    const hpRatio = snap.hp / snap.maxHp;
    drawSpriteBar(ctx, barX, panelY + 40, barW, 22, hpRatio, hpRatio < 0.26 ? 'red' : 'green', {
      rtl: !isP1,
      trailRatio: hpTrail,
    });
    drawDbzText(ctx, `${snap.hp} / ${snap.maxHp}`, barX + barW * 0.5, panelY + 51, 13, {
      align: 'center',
      font: 'russo',
      fill: '#FFFFFF',
      strokeWidth: 4,
      shadowOffset: 1,
      slant: 0,
    });

    // Sub-bars: Ki Gauge (Blue/Yellow) & Mastery XP Gauge (Yellow/Red)
    const halfW = (barW - 12) * 0.5;
    const kiRatio = snap.ki / snap.maxKi;
    const fighter = FIGHTERS[snap.id];
    let xpRatio = 1;
    if (snap.nextUnlockXp !== null) {
      const prev = snap.unlockedTier === 0 ? 0 : fighter.abilities[snap.unlockedTier - 1].unlockXp;
      xpRatio = Math.max(0, Math.min(1, (snap.masteryXp - prev) / Math.max(1, snap.nextUnlockXp - prev)));
    }

    if (isP1) {
      drawSpriteBar(ctx, barX, panelY + 69, halfW, 14, kiRatio, kiRatio >= 0.99 ? 'yellow' : 'blue');
      drawSpriteBar(ctx, barX + halfW + 12, panelY + 69, halfW, 14, xpRatio, 'yellow');
    } else {
      drawSpriteBar(ctx, barX, panelY + 69, halfW, 14, xpRatio, 'yellow', { rtl: true });
      drawSpriteBar(ctx, barX + halfW + 12, panelY + 69, halfW, 14, kiRatio, kiRatio >= 0.99 ? 'yellow' : 'blue', {
        rtl: true,
      });
    }

    // Giant DBZ Combo Counter beneath top bar!
    if (snap.comboCount >= 2) {
      const cx = isP1 ? 115 : 1165;
      drawDbzText(ctx, `${snap.comboCount} HITS!!`, cx, 138, 42, {
        align: 'center',
        font: 'bangers',
        fill: 'gold-flame',
        strokeWidth: 8,
        shadowOffset: 4,
        slant: -0.14,
      });
    }
  }

  private drawAbilityDock(
    ctx: CanvasRenderingContext2D,
    slot: 1 | 2,
    snap: FighterHudSnapshot,
    is2P: boolean
  ): void {
    const fighter = FIGHTERS[snap.id];
    const cardW = 170;
    const cardH = 66;
    const gap = 8;
    const y = 622;
    const baseX = slot === 1 ? 18 : 1280 - 18 - (cardW * 3 + gap * 2);

    fighter.abilities.forEach((ab, idx) => {
      const x = baseX + idx * (cardW + gap);
      const unlocked = snap.unlockedTier >= idx + 1;
      const cd = snap.abilityCooldowns[idx];
      const maxCd = snap.abilityMaxCooldowns[idx];
      const hasKi = snap.ki >= ab.kiCost;
      const ready = unlocked && cd <= 0.05 && hasKi;

      const panelKey = !unlocked
        ? 'glassPanel_corners'
        : ready
          ? ab.isUltimate
            ? 'metalPanel_yellowCorner'
            : 'metalPanel_blueCorner'
          : 'metalPanel_plate';
      drawNineSlicePanel(
        ctx,
        panelKey,
        x,
        y,
        cardW,
        cardH,
        unlocked ? 0.96 : 0.72,
        unlocked ? 'rgba(14, 12, 24, 0.9)' : 'rgba(12, 11, 18, 0.78)'
      );

      // Ability Sprite Emblem / Pixel Padlock
      drawAbilityEmblem(ctx, ab.id, x + 24, y + 26, 16, ab.accentColor, !unlocked);

      // Move Name & Key Badge
      const keyTxt = slot === 1 ? ab.keyHintP1 : is2P ? `N${idx + 4}` : 'AI';
      drawDbzText(ctx, ab.shortName, x + 46, y + 18, 16, {
        align: 'left',
        font: 'bangers',
        fill: ready ? 'gold-flame' : unlocked ? '#F4F1EA' : '#94A3B8',
        strokeWidth: 4,
        shadowOffset: 2,
      });
      drawDbzText(ctx, keyTxt, x + cardW - 11, y + 18, 12, {
        align: 'right',
        font: 'russo',
        fill: ready ? '#FFD83B' : '#94A3B8',
        strokeWidth: 3,
        slant: 0,
      });

      // CC0 Kenney 3-Slice Mini Progress / Cooldown Bar
      let ratio = 1;
      let barCol: 'yellow' | 'blue' | 'red' | 'green' = 'blue';
      let subLabel = `${ab.kiCost} KI`;

      if (!unlocked) {
        ratio = Math.min(1, snap.masteryXp / ab.unlockXp);
        barCol = 'red';
        subLabel = `LOCK ${Math.min(snap.masteryXp, ab.unlockXp)}/${ab.unlockXp}`;
      } else if (cd > 0.05) {
        ratio = 1 - cd / maxCd;
        barCol = 'blue';
        subLabel = `WAIT ${cd.toFixed(1)}S`;
      } else if (hasKi) {
        ratio = 1;
        barCol = ab.isUltimate ? 'yellow' : 'green';
        subLabel = `READY · ${ab.kiCost} KI`;
      } else {
        ratio = snap.ki / ab.kiCost;
        barCol = 'blue';
        subLabel = `NEED ${ab.kiCost} KI`;
      }

      drawSpriteBar(ctx, x + 46, y + 32, cardW - 56, 10, ratio, barCol, { outline: false });
      drawDbzText(ctx, subLabel, x + 46, y + 53, 10, {
        align: 'left',
        font: 'russo',
        fill: ready ? '#FEF08A' : '#CBD5E1',
        strokeWidth: 3,
        shadowOffset: 1,
        slant: 0,
      });
    });
  }

  private drawUnlockSlash(ctx: CanvasRenderingContext2D, ev: AbilityUnlockEvent, timer: number): void {
    const alpha = Math.min(1, timer * 2.2);
    ctx.save();
    ctx.globalAlpha = alpha;

    // Angled anime energy slash banner across upper-middle screen
    const y = 164;
    ctx.fillStyle = ev.tier === 3 ? 'rgba(180, 83, 9, 0.92)' : 'rgba(16, 14, 28, 0.92)';
    ctx.beginPath();
    ctx.moveTo(210, y);
    ctx.lineTo(1090, y);
    ctx.lineTo(1062, y + 76);
    ctx.lineTo(182, y + 76);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = ev.tier === 3 ? '#FFD83B' : ev.ability.accentColor;
    ctx.lineWidth = 4;
    ctx.stroke();

    drawDragonStar(ctx, 250, y + 38, 20, ev.tier, true);
    drawDragonStar(ctx, 1022, y + 38, 20, ev.tier, true);

    const kicker =
      ev.tier === 3
        ? `P${ev.slot} · ${ev.fighterName} AWAKENING!!`
        : `P${ev.slot} · TIER ${ev.ability.tierLabel} UNLOCKED!`;
    drawDbzText(ctx, kicker, 640, y + 20, 17, {
      align: 'center',
      font: 'russo',
      fill: '#FEF08A',
      strokeWidth: 4,
      slant: -0.08,
    });
    drawDbzText(
      ctx,
      ev.tier === 3
        ? `${ev.awakeningTitle ?? 'SUPER FORM'} · ${ev.ability.name.toUpperCase()}`
        : ev.ability.name.toUpperCase(),
      640,
      y + 52,
      36,
      {
        align: 'center',
        font: 'bangers',
        fill: 'gold-flame',
        strokeWidth: 7,
      }
    );
    ctx.restore();
  }

  private drawBeamClashMeter(ctx: CanvasRenderingContext2D, s: MatchHudState): void {
    const cx = 640;
    const cy = 285;
    drawNineSlicePanel(ctx, 'metalPanel_yellowCorner', cx - 230, cy - 48, 460, 102, 0.96, 'rgba(12, 10, 20, 0.94)');

    drawDbzText(ctx, `BEAM CLASH!!  ${s.clash.timeLeft.toFixed(1)}S`, cx, cy - 24, 30, {
      align: 'center',
      font: 'bangers',
      fill: 'gold-flame',
      strokeWidth: 6,
    });

    const pct = (s.clash.balance + 1) * 0.5;
    drawSpriteBar(ctx, cx - 200, cy - 2, 400, 24, 1, 'yellow');
    drawSpriteBar(ctx, cx - 200, cy - 2, 400, 24, pct, 'blue', { outline: false });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(cx - 2, cy - 5, 4, 30);

    drawDbzText(ctx, 'MASH  [J / F / SPACE]  TO OVERPOWER!!', cx, cy + 36, 15, {
      align: 'center',
      font: 'russo',
      fill: '#FEF08A',
      strokeWidth: 4,
      slant: 0,
    });
  }

  private drawPauseOverlay(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(6, 5, 12, 0.72)';
    ctx.fillRect(0, 0, 1280, 720);

    const mx = 340;
    const my = 140;
    const mw = 600;
    const mh = 440;
    drawNineSlicePanel(ctx, 'metalPanel_plate', mx, my, mw, mh, 0.98, 'rgba(15, 13, 24, 0.96)');

    drawDbzText(ctx, 'BATTLE PAUSED', 640, my + 48, 54, {
      align: 'center',
      font: 'bangers',
      fill: 'gold-flame',
      strokeWidth: 9,
    });

    const lines = [
      'MOVE / Z-FLY:  WASD  (OR ARROWS IN 1P)',
      'LIGHT 4-HIT COMBO:  J  OR  F',
      'HEAVY LAUNCH / SPIKE:  K  OR  G  (+ W TO LAUNCH)',
      'CHARGE KI & XP:  HOLD  L  OR  H',
      'GUARD / PERFECT DEFLECT:  SPACE  OR  Q',
      'Z-VANISH TELEPORT:  LEFT SHIFT  OR  E',
      'ABILITIES I / II / III:  U / I / O   OR   1 / 2 / 3',
      '2P LOCAL:  ARROWS · NUMPAD 1/2/3/0/ENTER · 4/5/6',
    ];
    lines.forEach((line, i) => {
      drawDbzText(ctx, line, 640, my + 106 + i * 28, 14, {
        align: 'center',
        font: 'russo',
        fill: i === 6 ? '#FFD83B' : '#E2E8F0',
        strokeWidth: 3,
        shadowOffset: 1,
        slant: 0,
      });
    });

    const buttons = [
      { id: 'pause_resume', label: 'RESUME', panel: 'metalPanel_yellowCorner' as const, fn: () => this.onTogglePause?.() },
      { id: 'pause_rematch', label: 'REMATCH', panel: 'metalPanel_blueCorner' as const, fn: () => this.onRematch?.() },
      { id: 'pause_select', label: 'SELECT', panel: 'metalPanel_redCorner' as const, fn: () => this.onReturnSelect?.() },
    ];
    buttons.forEach((b, i) => {
      const bx = mx + 36 + i * 182;
      const by = my + mh - 74;
      drawNineSlicePanel(ctx, b.panel, bx, by, 164, 50, 0.96);
      drawDbzText(ctx, b.label, bx + 82, by + 26, 28, {
        align: 'center',
        font: 'bangers',
        fill: i === 0 ? 'gold-flame' : '#F4F1EA',
        strokeWidth: 6,
      });
      this.hitZones.push({
        id: b.id,
        x: bx,
        y: by,
        w: 164,
        h: 50,
        onClick: () => {
          soundEngine.playUiClick();
          b.fn();
        },
      });
    });
  }

  private drawVictoryOverlay(ctx: CanvasRenderingContext2D, v: VictoryOverlayData): void {
    ctx.fillStyle = 'rgba(6, 5, 12, 0.74)';
    ctx.fillRect(0, 0, 1280, 720);

    const mx = 310;
    const my = 152;
    const mw = 660;
    const mh = 416;
    drawNineSlicePanel(ctx, 'metalPanel_yellowCorner', mx, my, mw, mh, 0.98, 'rgba(16, 13, 24, 0.96)');

    const p1Name = FIGHTERS[v.config.p1Id].name;
    const p2Name = FIGHTERS[v.config.p2Id].name;

    const kicker =
      v.winner === 1
        ? v.isArcadeNext
          ? `STAGE ${(v.config.arcadeStage ?? 0) + 1} CLEARED!`
          : v.config.mode === 'arcade'
            ? 'TOURNAMENT CHAMPION!!'
            : 'VICTORY!!'
        : v.winner === 2
          ? 'DEFEAT'
          : 'TIME UP · DRAW';
    const headline =
      v.winner === 1 ? `${p1Name} TRIUMPHS!` : v.winner === 2 ? `${p2Name} PREVAILS` : 'DOUBLE DRAW';

    drawDbzText(ctx, kicker, 640, my + 42, 22, {
      align: 'center',
      font: 'russo',
      fill: '#FFD83B',
      strokeWidth: 4,
      slant: 0,
    });
    drawDbzText(ctx, headline, 640, my + 98, 66, {
      align: 'center',
      font: 'bangers',
      fill: 'gold-flame',
      strokeWidth: 10,
      shadowOffset: 5,
    });

    // 4 Arcade Stat Medallions
    const stats = [
      { label: 'MASTERY XP', val: `+${Math.round(v.p1Mastery)}` },
      { label: 'MAX COMBO', val: `${v.p1MaxCombo} HITS` },
      { label: 'CLASHES', val: `${v.p1ClashesWon} WON` },
      { label: 'DOJO RANK', val: `RANK ${v.record.rank}` },
    ];
    stats.forEach((st, i) => {
      const sx = mx + 30 + i * 154;
      const sy = my + 162;
      drawNineSlicePanel(ctx, 'glassPanel_corners', sx, sy, 142, 92, 0.92);
      drawDbzText(ctx, st.label, sx + 71, sy + 24, 12, {
        align: 'center',
        font: 'russo',
        fill: '#94A3B8',
        strokeWidth: 3,
        slant: 0,
      });
      drawDbzText(ctx, st.val, sx + 71, sy + 60, 28, {
        align: 'center',
        font: 'bangers',
        fill: '#FFF8E7',
        strokeWidth: 6,
      });
    });

    const buttons = [
      {
        id: 'vic_next',
        label: v.isArcadeNext ? 'NEXT RIVAL' : 'REMATCH',
        panel: 'metalPanel_yellowCorner' as const,
        fn: () => (v.isArcadeNext ? this.onNextArcade?.() : this.onRematch?.()),
      },
      {
        id: 'vic_forge',
        label: 'VOXEL FORGE',
        panel: 'metalPanel_blueCorner' as const,
        fn: () => this.onOpenForge?.(),
      },
      {
        id: 'vic_select',
        label: 'FIGHTERS',
        panel: 'metalPanel_plate' as const,
        fn: () => this.onReturnSelect?.(),
      },
    ];
    buttons.forEach((b, i) => {
      const bx = mx + 44 + i * 196;
      const by = my + mh - 84;
      drawNineSlicePanel(ctx, b.panel, bx, by, 180, 56, 0.96);
      drawDbzText(ctx, b.label, bx + 90, by + 29, 30, {
        align: 'center',
        font: 'bangers',
        fill: i === 0 ? 'gold-flame' : '#F4F1EA',
        strokeWidth: 6,
      });
      this.hitZones.push({
        id: b.id,
        x: bx,
        y: by,
        w: 180,
        h: 56,
        onClick: () => {
          soundEngine.playUiClick();
          b.fn();
        },
      });
    });
  }
}
