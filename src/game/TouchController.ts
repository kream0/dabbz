import { soundEngine } from '../audio/soundEngine';
import { FIGHTERS } from '../data/fighters';
import type { MatchHudState } from '../data/types';
import {
  drawAbilityEmblem,
  drawDbzText,
  drawDragonStar,
  drawNineSlicePanel,
  drawSpriteBar,
  uiSprites,
  type UiSpriteName,
} from '../engine/uiSprites';
import type { FighterInputState } from './FighterActor';

export type PadAction = 'light' | 'heavy' | 'guard' | 'charge' | 'vanish' | 'ab0' | 'ab1' | 'ab2';

interface TouchButtonDef {
  action: PadAction;
  label: string;
  x: number;
  y: number;
  r: number;
  bgSprite: UiSpriteName;
  iconSprite?: UiSpriteName;
  accent: string;
}

interface MenuDeckBtn {
  keyCode: string;
  label: string;
  x: number;
  y: number;
  r: number;
  bgSprite: UiSpriteName;
  accent: string;
}

/**
 * Ergonomic Multi-Touch Mobile Arcade Controller (Zero HTML buttons!).
 * - Landscape phones/tablets: translucent floating left joystick + right-thumb 5-button arc
 *   + direct-tap Ability I/II/III medallions rendered directly inside the 1280x720 canvas.
 * - Portrait phones: dedicated Nintendo DS-style pure-canvas sprite gamepad deck below the 16:9 arena,
 *   keeping the battlefield 100% unobstructed by thumbs!
 */
class TouchController {
  private frameEl: HTMLElement | null = null;
  private gameCanvas: HTMLCanvasElement | null = null;
  private deckCanvas: HTMLCanvasElement | null = null;
  private deckCtx: CanvasRenderingContext2D | null = null;

  private touchCapable = false;
  private manualOverride: boolean | null = null;
  private inBattle = false;
  private latestHud: MatchHudState | null = null;

  // Multi-touch state
  private stickPointerId: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;
  private stickCurX = 0;
  private stickCurY = 0;
  private stickDx = 0; // -1..1
  private stickDy = 0; // -1..1

  private heldPointers = new Map<number, PadAction>();
  private heldActions = new Set<PadAction>();
  private pressedLatch = new Set<PadAction>();

  // Portrait deck menu button press visual feedback
  private activeMenuPointer = new Map<number, string>();
  private deckRafId: number | null = null;

  // Dynamic cached button rects for landscape canvas overlay
  private landscapeButtons: TouchButtonDef[] = [];
  private landscapeAbilityRects: { slot: 0 | 1 | 2; x: number; y: number; w: number; h: number }[] = [];

  // Dynamic cached button rects for portrait deck canvas (in CSS px)
  private deckStickRest = { x: 100, y: 240, r: 62 };
  private deckButtons: TouchButtonDef[] = [];
  private deckAbilityRects: { slot: 0 | 1 | 2; x: number; y: number; w: number; h: number }[] = [];
  private deckMenuButtons: MenuDeckBtn[] = [];

  init(gameCanvas: HTMLCanvasElement): void {
    this.gameCanvas = gameCanvas;
    this.frameEl = document.getElementById('arcade-frame');
    this.deckCanvas = document.getElementById('mobile-deck-canvas') as HTMLCanvasElement | null;
    this.deckCtx = this.deckCanvas?.getContext('2d') ?? null;

    this.touchCapable =
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      window.matchMedia?.('(pointer: coarse)').matches === true;

    this.buildLandscapeLayout();

    // Auto-detect first touch on hybrid devices (Surface, iPad + keyboard, Chromebooks)
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch' && !this.touchCapable) {
          this.touchCapable = true;
          this.syncLayoutMode();
        }
      },
      { passive: true }
    );

    window.addEventListener('resize', () => this.syncLayoutMode());
    window.addEventListener('orientationchange', () => setTimeout(() => this.syncLayoutMode(), 80));

    this.bindGameCanvasTouch(gameCanvas);
    if (this.deckCanvas) {
      this.bindDeckCanvasTouch(this.deckCanvas);
    }

    this.syncLayoutMode();
    this.startDeckLoop();
  }

  setInBattle(active: boolean): void {
    this.inBattle = active;
    if (!active) {
      this.clearAllTouches();
      this.latestHud = null;
    }
    this.syncLayoutMode();
  }

  setHudState(state: MatchHudState | null): void {
    this.latestHud = state;
  }

  isPadEnabled(): boolean {
    if (this.manualOverride !== null) return this.manualOverride;
    return this.touchCapable;
  }

  togglePad(): boolean {
    this.manualOverride = !this.isPadEnabled();
    if (!this.manualOverride) this.clearAllTouches();
    this.syncLayoutMode();
    return this.manualOverride;
  }

  /** True when phone is held vertically and touch pad is enabled -> uses bottom handheld deck */
  isPortraitDeckActive(): boolean {
    if (!this.isPadEnabled()) return false;
    return window.innerHeight > window.innerWidth * 1.05;
  }

  /** True when touch pad should draw translucent overlay controls directly on the 1280x720 battle canvas */
  isLandscapeOverlayActive(): boolean {
    return this.inBattle && this.isPadEnabled() && !this.isPortraitDeckActive();
  }

  haptic(pattern: number | number[]): void {
    try {
      if (this.isPadEnabled() && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // ignore unsupported browsers
    }
  }

  clearAllTouches(): void {
    this.stickPointerId = null;
    this.stickDx = 0;
    this.stickDy = 0;
    this.heldPointers.clear();
    this.heldActions.clear();
    this.pressedLatch.clear();
    this.activeMenuPointer.clear();
  }

  /** Merge live multi-touch joystick & buttons cleanly into P1 FighterInputState */
  mergeIntoInput(inp: FighterInputState): void {
    if (!this.isPadEnabled()) return;

    if (this.stickDx < -0.26) inp.left = true;
    if (this.stickDx > 0.26) inp.right = true;
    if (this.stickDy < -0.3) inp.up = true;
    if (this.stickDy > 0.42) inp.down = true;

    if (this.heldActions.has('guard')) inp.guardHeld = true;
    if (this.heldActions.has('charge')) inp.chargeHeld = true;

    if (this.pressedLatch.has('light')) inp.lightPressed = true;
    if (this.pressedLatch.has('heavy')) inp.heavyPressed = true;
    if (this.pressedLatch.has('guard')) inp.guardJustPressed = true;
    if (this.pressedLatch.has('vanish')) inp.vanishPressed = true;
    if (this.pressedLatch.has('ab0')) inp.abilityPressed[0] = true;
    if (this.pressedLatch.has('ab1')) inp.abilityPressed[1] = true;
    if (this.pressedLatch.has('ab2')) inp.abilityPressed[2] = true;

    this.pressedLatch.clear();
  }

  private syncLayoutMode(): void {
    const portrait = this.isPortraitDeckActive();
    if (this.frameEl) {
      this.frameEl.classList.toggle('is-portrait-deck', portrait);
    }
    if (this.deckCanvas) {
      this.deckCanvas.classList.toggle('hidden', !portrait);
      if (portrait) {
        this.resizeDeckCanvas();
      }
    }
  }

  private resizeDeckCanvas(): void {
    if (!this.deckCanvas) return;
    const rect = this.deckCanvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (this.deckCanvas.width !== w || this.deckCanvas.height !== h) {
      this.deckCanvas.width = w;
      this.deckCanvas.height = h;
    }
    this.buildPortraitDeckLayout(rect.width, rect.height);
  }

  private buildLandscapeLayout(): void {
    // Ergonomic Right-Thumb Arcade Arc inside 1280x720 logical coordinates
    this.landscapeButtons = [
      {
        action: 'light',
        label: 'ATK',
        x: 1170,
        y: 594,
        r: 48,
        bgSprite: 'mobile/button_circle',
        iconSprite: 'mobile/icon_hand',
        accent: '#F97316',
      },
      {
        action: 'heavy',
        label: 'HVY',
        x: 1066,
        y: 534,
        r: 40,
        bgSprite: 'mobile/button_hexagon',
        iconSprite: 'mobile/icon_burst',
        accent: '#EF4444',
      },
      {
        action: 'guard',
        label: 'GRD',
        x: 1052,
        y: 634,
        r: 38,
        bgSprite: 'mobile/button_diamond',
        accent: '#FACC15',
      },
      {
        action: 'charge',
        label: 'KI',
        x: 1184,
        y: 484,
        r: 40,
        bgSprite: 'mobile/button_circle',
        iconSprite: 'mobile/icon_fire',
        accent: '#38BDF8',
      },
      {
        action: 'vanish',
        label: 'Z-VAN',
        x: 966,
        y: 582,
        r: 35,
        bgSprite: 'mobile/button_hexagon',
        iconSprite: 'mobile/icon_arrow_curved',
        accent: '#38BDF8',
      },
    ];

    // Centered direct-tap Ability I / II / III medallions clear of both thumbs!
    const cardW = 164;
    const cardH = 70;
    const gap = 10;
    const total = cardW * 3 + gap * 2;
    const startX = 602 - total * 0.5;
    this.landscapeAbilityRects = [0, 1, 2].map((slot) => ({
      slot: slot as 0 | 1 | 2,
      x: startX + slot * (cardW + gap),
      y: 622,
      w: cardW,
      h: cardH,
    }));
  }

  private buildPortraitDeckLayout(w: number, h: number): void {
    // Top row: 3 wide direct-tap Ability I / II / III Medallions
    const padX = 12;
    const gap = 8;
    const abY = 12;
    const abH = Math.min(72, Math.max(54, Math.round(h * 0.2)));
    const abW = (w - padX * 2 - gap * 2) / 3;
    this.deckAbilityRects = [0, 1, 2].map((slot) => ({
      slot: slot as 0 | 1 | 2,
      x: padX + slot * (abW + gap),
      y: abY,
      w: abW,
      h: abH,
    }));

    // Lower deck area: Left 360° Thumbstick + Right 5-Button Ergonomic Arcade Cluster
    // Keeps Left Thumb (x <= 42% w) and Right Thumb (x >= 55% w) cleanly separated!
    const ctrlTop = abY + abH + 18;
    const ctrlH = Math.max(180, h - ctrlTop - 16);
    const midY = ctrlTop + ctrlH * 0.52;

    const stickR = Math.min(56, Math.max(44, Math.round(Math.min(w * 0.145, ctrlH * 0.26))));
    this.deckStickRest = {
      x: Math.round(w * 0.22),
      y: Math.round(midY + 6),
      r: stickR,
    };

    const atkR = Math.min(38, Math.max(29, Math.round(Math.min(w * 0.095, ctrlH * 0.17))));
    const subR = Math.round(atkR * 0.8);
    const rx = Math.round(w * 0.84);
    const ry = Math.round(midY + 24);
    const innerX = Math.round(w * 0.64);

    this.deckButtons = [
      {
        action: 'light',
        label: 'ATK',
        x: rx,
        y: ry,
        r: atkR,
        bgSprite: 'mobile/button_circle',
        iconSprite: 'mobile/icon_hand',
        accent: '#F97316',
      },
      {
        action: 'heavy',
        label: 'HVY',
        x: innerX,
        y: ry - Math.round(atkR * 0.82),
        r: subR,
        bgSprite: 'mobile/button_hexagon',
        iconSprite: 'mobile/icon_burst',
        accent: '#EF4444',
      },
      {
        action: 'guard',
        label: 'GRD',
        x: innerX,
        y: ry + Math.round(atkR * 0.92),
        r: subR,
        bgSprite: 'mobile/button_diamond',
        accent: '#FACC15',
      },
      {
        action: 'charge',
        label: 'KI',
        x: rx,
        y: ry - Math.round(atkR * 2.15),
        r: subR,
        bgSprite: 'mobile/button_circle',
        iconSprite: 'mobile/icon_fire',
        accent: '#38BDF8',
      },
      {
        action: 'vanish',
        label: 'Z-VAN',
        x: innerX,
        y: ry - Math.round(atkR * 2.55),
        r: Math.round(subR * 0.94),
        bgSprite: 'mobile/button_hexagon',
        iconSprite: 'mobile/icon_arrow_curved',
        accent: '#38BDF8',
      },
    ];

    // Menu Navigation Gamepad (Title / Character Select / Forge in Portrait!)
    const dcx = Math.round(w * 0.26);
    const dcy = Math.round(h * 0.54);
    const dStep = Math.min(54, Math.max(40, Math.round(w * 0.13)));
    const dR = Math.round(dStep * 0.56);
    const acx = Math.round(w * 0.76);
    const acy = Math.round(h * 0.54);

    this.deckMenuButtons = [
      { keyCode: 'ArrowUp', label: '▲', x: dcx, y: dcy - dStep, r: dR, bgSprite: 'mobile/button_hexagon', accent: '#E2E8F0' },
      { keyCode: 'ArrowDown', label: '▼', x: dcx, y: dcy + dStep, r: dR, bgSprite: 'mobile/button_hexagon', accent: '#E2E8F0' },
      { keyCode: 'ArrowLeft', label: '◄', x: dcx - dStep, y: dcy, r: dR, bgSprite: 'mobile/button_hexagon', accent: '#E2E8F0' },
      { keyCode: 'ArrowRight', label: '►', x: dcx + dStep, y: dcy, r: dR, bgSprite: 'mobile/button_hexagon', accent: '#E2E8F0' },
      { keyCode: 'Enter', label: 'GO', x: acx + dStep * 0.72, y: acy + 8, r: Math.round(dR * 1.3), bgSprite: 'mobile/button_circle', accent: '#FACC15' },
      { keyCode: 'Escape', label: 'BACK', x: acx - dStep * 0.95, y: acy + 18, r: Math.round(dR * 0.98), bgSprite: 'mobile/button_circle', accent: '#EF4444' },
      { keyCode: 'KeyF', label: 'FORGE', x: acx - dStep * 0.12, y: acy - dStep * 1.15, r: Math.round(dR * 0.98), bgSprite: 'mobile/button_hexagon', accent: '#38BDF8' },
      { keyCode: 'Tab', label: 'P1/P2', x: acx - dStep * 1.4, y: acy - dStep * 0.95, r: Math.round(dR * 0.88), bgSprite: 'mobile/button_diamond', accent: '#F59E0B' },
    ];
  }

  /** Multi-touch pointer bindings for Landscape In-Canvas Overlay on #game-canvas */
  private bindGameCanvasTouch(canvas: HTMLCanvasElement): void {
    const toLogical = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * 1280,
        y: ((e.clientY - rect.top) / rect.height) * 720,
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!this.isLandscapeOverlayActive()) return;
      if (this.latestHud?.roundOver) return;
      soundEngine.unlock();
      const pt = toLogical(e);

      // Ignore top HUD bar (clock/pause/sound/training buttons)
      if (pt.y < 150) return;

      // Beam Clash: tapping anywhere on the right half counts as rapid Clash Mash!
      if (this.latestHud?.clash.active && pt.x > 460) {
        this.pressedLatch.add('light');
        this.haptic(12);
        return;
      }

      // 1. Check Direct-Tap Ability I / II / III Medallions
      for (const ab of this.landscapeAbilityRects) {
        if (pt.x >= ab.x && pt.x <= ab.x + ab.w && pt.y >= ab.y && pt.y <= ab.y + ab.h) {
          const act = (`ab${ab.slot}`) as PadAction;
          this.heldPointers.set(e.pointerId, act);
          this.heldActions.add(act);
          this.pressedLatch.add(act);
          this.haptic(20);
          return;
        }
      }

      // 2. Check Right-Thumb Ergonomic Action Arc
      for (const btn of this.landscapeButtons) {
        if (Math.hypot(pt.x - btn.x, pt.y - btn.y) <= btn.r + 16) {
          this.heldPointers.set(e.pointerId, btn.action);
          this.heldActions.add(btn.action);
          this.pressedLatch.add(btn.action);
          this.haptic(btn.action === 'heavy' ? 20 : 12);
          return;
        }
      }

      // 3. Left Floating Thumbstick Zone (anywhere lower-left!)
      if (pt.x < 430 && pt.y > 260 && this.stickPointerId === null) {
        this.stickPointerId = e.pointerId;
        this.stickOriginX = Math.max(88, Math.min(250, pt.x));
        this.stickOriginY = Math.max(430, Math.min(625, pt.y));
        this.stickCurX = pt.x;
        this.stickCurY = pt.y;
        this.updateStickVector(72);
      }
    });

    const onMove = (e: PointerEvent) => {
      if (!this.isLandscapeOverlayActive()) return;
      if (e.pointerId === this.stickPointerId) {
        const pt = toLogical(e);
        this.stickCurX = pt.x;
        this.stickCurY = pt.y;
        this.updateStickVector(72);
      }
    };

    const onRelease = (e: PointerEvent) => {
      if (e.pointerId === this.stickPointerId) {
        this.stickPointerId = null;
        this.stickDx = 0;
        this.stickDy = 0;
      }
      const act = this.heldPointers.get(e.pointerId);
      if (act) {
        this.heldPointers.delete(e.pointerId);
        this.rebuildHeldActions();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onRelease);
    window.addEventListener('pointercancel', onRelease);
  }

  /** Multi-touch pointer bindings for Portrait Handheld Controller Deck (#mobile-deck-canvas) */
  private bindDeckCanvasTouch(deck: HTMLCanvasElement): void {
    const toDeckCss = (e: PointerEvent) => {
      const rect = deck.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top, w: rect.width, h: rect.height };
    };

    deck.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      soundEngine.unlock();
      const pt = toDeckCss(e);

      if (!this.inBattle) {
        // Menu navigation pad!
        for (const mb of this.deckMenuButtons) {
          if (Math.hypot(pt.x - mb.x, pt.y - mb.y) <= mb.r + 12) {
            this.activeMenuPointer.set(e.pointerId, mb.keyCode);
            this.haptic(14);
            window.dispatchEvent(new KeyboardEvent('keydown', { code: mb.keyCode, bubbles: true }));
            return;
          }
        }
        return;
      }

      // Beam Clash giant mash anywhere on deck!
      if (this.latestHud?.clash.active) {
        this.pressedLatch.add('light');
        this.haptic(14);
        return;
      }

      // 1. Direct-Tap Ability I / II / III Medallions along top of deck
      for (const ab of this.deckAbilityRects) {
        if (pt.x >= ab.x && pt.x <= ab.x + ab.w && pt.y >= ab.y && pt.y <= ab.y + ab.h) {
          const act = (`ab${ab.slot}`) as PadAction;
          this.heldPointers.set(e.pointerId, act);
          this.heldActions.add(act);
          this.pressedLatch.add(act);
          this.haptic(22);
          return;
        }
      }

      // 2. Right-Thumb 5-Button Arcade Arc
      for (const btn of this.deckButtons) {
        if (Math.hypot(pt.x - btn.x, pt.y - btn.y) <= btn.r + 14) {
          this.heldPointers.set(e.pointerId, btn.action);
          this.heldActions.add(btn.action);
          this.pressedLatch.add(btn.action);
          this.haptic(btn.action === 'heavy' ? 20 : 12);
          return;
        }
      }

      // 3. Left Floating Thumbstick (left half of deck below abilities)
      if (pt.x < pt.w * 0.48 && pt.y > 70 && this.stickPointerId === null) {
        this.stickPointerId = e.pointerId;
        this.stickOriginX = Math.max(54, Math.min(pt.w * 0.36, pt.x));
        this.stickOriginY = Math.max(125, Math.min(pt.h - 56, pt.y));
        this.stickCurX = pt.x;
        this.stickCurY = pt.y;
        this.updateStickVector(this.deckStickRest.r);
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isPortraitDeckActive() || !this.inBattle) return;
      if (e.pointerId === this.stickPointerId) {
        const pt = toDeckCss(e);
        this.stickCurX = pt.x;
        this.stickCurY = pt.y;
        this.updateStickVector(this.deckStickRest.r);
      }
    });

    const releaseDeck = (e: PointerEvent) => {
      this.activeMenuPointer.delete(e.pointerId);
      if (e.pointerId === this.stickPointerId && this.isPortraitDeckActive()) {
        this.stickPointerId = null;
        this.stickDx = 0;
        this.stickDy = 0;
      }
      const act = this.heldPointers.get(e.pointerId);
      if (act) {
        this.heldPointers.delete(e.pointerId);
        this.rebuildHeldActions();
      }
    };

    window.addEventListener('pointerup', releaseDeck);
    window.addEventListener('pointercancel', releaseDeck);
  }

  private updateStickVector(maxR: number): void {
    const dx = this.stickCurX - this.stickOriginX;
    const dy = this.stickCurY - this.stickOriginY;
    const dist = Math.hypot(dx, dy);
    if (dist < 10) {
      this.stickDx = 0;
      this.stickDy = 0;
      return;
    }
    const clamped = Math.min(maxR, dist);
    this.stickDx = ((dx / dist) * clamped) / maxR;
    this.stickDy = ((dy / dist) * clamped) / maxR;
  }

  private rebuildHeldActions(): void {
    this.heldActions.clear();
    for (const act of this.heldPointers.values()) {
      this.heldActions.add(act);
    }
  }

  /** Renders translucent ergonomic CC0 Kenney Sprite controls on the 1280x720 Landscape Battle HUD */
  drawLandscapeOverlay(ctx: CanvasRenderingContext2D, hud: MatchHudState): void {
    if (!this.isLandscapeOverlayActive()) return;

    // 1. Floating Left 360° Joystick
    const sx = this.stickPointerId !== null ? this.stickOriginX : 138;
    const sy = this.stickPointerId !== null ? this.stickOriginY : 580;
    const sr = 72;
    this.drawJoystickSprite(ctx, sx, sy, sr, this.stickDx, this.stickDy, this.stickPointerId !== null ? 0.92 : 0.62);

    // 2. Ergonomic Right-Thumb 5-Button Arc
    const kiReady = hud.p1.ki >= 24;
    for (const btn of this.landscapeButtons) {
      const active = this.heldActions.has(btn.action);
      const dimmed = btn.action === 'vanish' && !kiReady;
      this.drawArcadeButton(ctx, btn, active, dimmed ? 0.38 : active ? 0.98 : 0.72);
    }

    // 3. Centered Direct-Tap Ability I / II / III Medallions!
    const fighter = FIGHTERS[hud.p1.id];
    for (const rect of this.landscapeAbilityRects) {
      const ab = fighter.abilities[rect.slot];
      const unlocked = hud.p1.unlockedTier >= rect.slot + 1;
      const cd = hud.p1.abilityCooldowns[rect.slot];
      const maxCd = hud.p1.abilityMaxCooldowns[rect.slot];
      const hasKi = hud.p1.ki >= ab.kiCost;
      const ready = unlocked && cd <= 0.05 && hasKi;
      const pressed = this.heldActions.has(`ab${rect.slot}` as PadAction);

      const panelKey = !unlocked
        ? 'glassPanel_corners'
        : ready
          ? ab.isUltimate
            ? 'metalPanel_yellowCorner'
            : 'metalPanel_blueCorner'
          : 'metalPanel_plate';

      const yOff = pressed ? 2 : 0;
      drawNineSlicePanel(
        ctx,
        panelKey,
        rect.x,
        rect.y + yOff,
        rect.w,
        rect.h,
        unlocked ? 0.94 : 0.7,
        unlocked ? 'rgba(14, 12, 24, 0.9)' : 'rgba(12, 11, 18, 0.76)'
      );
      drawAbilityEmblem(ctx, ab.id, rect.x + 25, rect.y + yOff + 28, 17, ab.accentColor, !unlocked);
      drawDragonStar(ctx, rect.x + 12, rect.y + yOff + 13, 8, rect.slot + 1, unlocked);

      drawDbzText(ctx, ab.shortName, rect.x + 48, rect.y + yOff + 20, 16, {
        align: 'left',
        font: 'bangers',
        fill: ready ? 'gold-flame' : unlocked ? '#F4F1EA' : '#94A3B8',
        strokeWidth: 4,
      });

      const ratio = !unlocked
        ? Math.min(1, hud.p1.masteryXp / ab.unlockXp)
        : cd > 0.05
          ? 1 - cd / maxCd
          : Math.min(1, hud.p1.ki / ab.kiCost);
      const barCol = !unlocked ? 'red' : cd > 0.05 ? 'blue' : ready ? (ab.isUltimate ? 'yellow' : 'green') : 'blue';
      const subTxt = !unlocked
        ? `${Math.min(hud.p1.masteryXp, ab.unlockXp)}/${ab.unlockXp} XP`
        : cd > 0.05
          ? `WAIT ${cd.toFixed(1)}S`
          : ready
            ? `TAP! · ${ab.kiCost} KI`
            : `NEED ${ab.kiCost} KI`;

      drawSpriteBar(ctx, rect.x + 48, rect.y + yOff + 34, rect.w - 58, 11, ratio, barCol, { outline: false });
      drawDbzText(ctx, subTxt, rect.x + 48, rect.y + yOff + 56, 10, {
        align: 'left',
        font: 'russo',
        fill: ready ? '#FEF08A' : '#CBD5E1',
        strokeWidth: 3,
        slant: 0,
      });
    }
  }

  private drawJoystickSprite(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    dx: number,
    dy: number,
    alpha: number
  ): void {
    const padImg = uiSprites.get('mobile/joystick_circle_pad_a');
    const nubImg = uiSprites.get('mobile/joystick_circle_nub_a');
    ctx.save();
    ctx.globalAlpha = alpha;
    if (padImg) {
      ctx.drawImage(padImg, cx - r, cy - r, r * 2, r * 2);
    } else {
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Direction hint chevrons (MOVE / Z-FLY)
    const nubX = cx + dx * (r * 0.56);
    const nubY = cy + dy * (r * 0.56);
    const nubR = r * 0.44;
    if (nubImg) {
      ctx.drawImage(nubImg, nubX - nubR, nubY - nubR, nubR * 2, nubR * 2);
    } else {
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.arc(nubX, nubY, nubR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    drawDbzText(ctx, 'MOVE / Z-FLY', cx, cy + r + 14, 11, {
      align: 'center',
      font: 'russo',
      fill: 'rgba(244, 241, 234, 0.72)',
      strokeWidth: 3,
      slant: 0,
    });
  }

  private drawArcadeButton(
    ctx: CanvasRenderingContext2D,
    btn: TouchButtonDef,
    active: boolean,
    alpha: number
  ): void {
    const bg = uiSprites.get(btn.bgSprite);
    const icon = btn.iconSprite ? uiSprites.get(btn.iconSprite) : null;
    const scale = active ? 0.92 : 1;
    const r = btn.r * scale;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Subtle colored energy ring behind Kenney sprite button
    ctx.fillStyle = active ? btn.accent : btn.accent + '55';
    ctx.beginPath();
    ctx.arc(btn.x, btn.y, r + 3, 0, Math.PI * 2);
    ctx.fill();

    if (bg) {
      ctx.drawImage(bg, btn.x - r, btn.y - r, r * 2, r * 2);
    } else {
      ctx.fillStyle = '#1D1726';
      ctx.beginPath();
      ctx.arc(btn.x, btn.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (icon) {
      const ir = r * 0.68;
      ctx.drawImage(icon, btn.x - ir, btn.y - ir - 5, ir * 2, ir * 2);
    }
    ctx.restore();

    drawDbzText(ctx, btn.label, btn.x, icon ? btn.y + r * 0.46 : btn.y + 1, Math.max(12, Math.round(r * 0.42)), {
      align: 'center',
      font: 'bangers',
      fill: active ? 'gold-flame' : '#FFF8E7',
      strokeWidth: 4,
      shadowOffset: 2,
    });
  }

  /** Renders the dedicated Nintendo DS-style Portrait Handheld Gamepad Deck */
  private startDeckLoop(): void {
    const tick = () => {
      if (this.isPortraitDeckActive() && this.deckCanvas && this.deckCtx) {
        this.resizeDeckCanvas();
        this.renderPortraitDeck();
      }
      this.deckRafId = requestAnimationFrame(tick);
    };
    this.deckRafId = requestAnimationFrame(tick);
  }

  private renderPortraitDeck(): void {
    const canvas = this.deckCanvas!;
    const ctx = this.deckCtx!;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (w < 10 || h < 10) return;

    const dpr = canvas.width / w;
    ctx.save();
    ctx.scale(dpr, dpr);

    // Metallic handheld controller chassis backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#161322');
    bg.addColorStop(1, '#0B0912');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle console trim line
    ctx.fillStyle = '#F5A623';
    ctx.fillRect(0, 0, w, 2);

    if (!this.inBattle) {
      // Portrait Console Menu Navigation Deck!
      drawDbzText(ctx, 'ARCADE PAD  ·  OR TAP SCREEN ABOVE', w * 0.5, 22, 13, {
        align: 'center',
        font: 'russo',
        fill: '#94A3B8',
        strokeWidth: 3,
        slant: 0,
      });

      const activeCodes = new Set(this.activeMenuPointer.values());
      for (const mb of this.deckMenuButtons) {
        const act = activeCodes.has(mb.keyCode);
        const bgImg = uiSprites.get(mb.bgSprite);
        const r = mb.r * (act ? 0.92 : 1);
        ctx.save();
        ctx.fillStyle = act ? mb.accent : mb.accent + '44';
        ctx.beginPath();
        ctx.arc(mb.x, mb.y, r + 3, 0, Math.PI * 2);
        ctx.fill();
        if (bgImg) ctx.drawImage(bgImg, mb.x - r, mb.y - r, r * 2, r * 2);
        ctx.restore();
        drawDbzText(ctx, mb.label, mb.x, mb.y + 1, Math.max(14, Math.round(r * 0.58)), {
          align: 'center',
          font: 'bangers',
          fill: act ? 'gold-flame' : '#FFF8E7',
          strokeWidth: 4,
        });
      }
      ctx.restore();
      return;
    }

    const hud = this.latestHud;
    if (hud?.clash.active) {
      // Giant full-deck Beam Clash Mash Banner!
      drawNineSlicePanel(ctx, 'metalPanel_yellowCorner', 16, 18, w - 32, h - 36, 0.98, 'rgba(180, 83, 9, 0.88)');
      drawDbzText(ctx, 'BEAM CLASH!!', w * 0.5, h * 0.36, 48, {
        align: 'center',
        font: 'bangers',
        fill: 'gold-flame',
        strokeWidth: 8,
      });
      drawDbzText(ctx, 'TAP RAPIDLY ANYWHERE!!', w * 0.5, h * 0.62, 24, {
        align: 'center',
        font: 'russo',
        fill: '#FFFBEB',
        strokeWidth: 5,
        slant: 0,
      });
      ctx.restore();
      return;
    }

    // 1. Top row: 3 Direct-Tap Ability I / II / III Medallions!
    if (hud) {
      const fighter = FIGHTERS[hud.p1.id];
      for (const rectAb of this.deckAbilityRects) {
        const ab = fighter.abilities[rectAb.slot];
        const unlocked = hud.p1.unlockedTier >= rectAb.slot + 1;
        const cd = hud.p1.abilityCooldowns[rectAb.slot];
        const maxCd = hud.p1.abilityMaxCooldowns[rectAb.slot];
        const hasKi = hud.p1.ki >= ab.kiCost;
        const ready = unlocked && cd <= 0.05 && hasKi;
        const pressed = this.heldActions.has(`ab${rectAb.slot}` as PadAction);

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
          rectAb.x,
          rectAb.y + (pressed ? 2 : 0),
          rectAb.w,
          rectAb.h,
          unlocked ? 0.98 : 0.72
        );
        drawAbilityEmblem(ctx, ab.id, rectAb.x + 22, rectAb.y + rectAb.h * 0.45, 14, ab.accentColor, !unlocked);
        drawDragonStar(ctx, rectAb.x + 11, rectAb.y + 12, 7, rectAb.slot + 1, unlocked);

        drawDbzText(ctx, ab.shortName, rectAb.x + 40, rectAb.y + 18, 15, {
          align: 'left',
          font: 'bangers',
          fill: ready ? 'gold-flame' : unlocked ? '#FFF8E7' : '#94A3B8',
          strokeWidth: 4,
        });

        const ratio = !unlocked
          ? Math.min(1, hud.p1.masteryXp / ab.unlockXp)
          : cd > 0.05
            ? 1 - cd / maxCd
            : Math.min(1, hud.p1.ki / ab.kiCost);
        const barCol = !unlocked ? 'red' : cd > 0.05 ? 'blue' : ready ? (ab.isUltimate ? 'yellow' : 'green') : 'blue';
        drawSpriteBar(ctx, rectAb.x + 40, rectAb.y + 30, rectAb.w - 48, 10, ratio, barCol, { outline: false });

        const sub = !unlocked
          ? `${Math.min(hud.p1.masteryXp, ab.unlockXp)}/${ab.unlockXp}`
          : cd > 0.05
            ? `${cd.toFixed(1)}S`
            : ready
              ? `TAP · ${ab.kiCost}KI`
              : `${ab.kiCost} KI`;
        drawDbzText(ctx, sub, rectAb.x + 40, rectAb.y + rectAb.h - 11, 10, {
          align: 'left',
          font: 'russo',
          fill: ready ? '#FEF08A' : '#CBD5E1',
          strokeWidth: 3,
          slant: 0,
        });
      }
    }

    // 2. Left Floating Thumbstick
    const sx = this.stickPointerId !== null ? this.stickOriginX : this.deckStickRest.x;
    const sy = this.stickPointerId !== null ? this.stickOriginY : this.deckStickRest.y;
    this.drawJoystickSprite(ctx, sx, sy, this.deckStickRest.r, this.stickDx, this.stickDy, 0.96);

    // 3. Right 5-Button Ergonomic Arcade Arc
    const kiReady = (hud?.p1.ki ?? 0) >= 24;
    for (const btn of this.deckButtons) {
      const active = this.heldActions.has(btn.action);
      const dimmed = btn.action === 'vanish' && !kiReady;
      this.drawArcadeButton(ctx, btn, active, dimmed ? 0.42 : 0.98);
    }

    ctx.restore();
  }
}

export const touchController = new TouchController();
