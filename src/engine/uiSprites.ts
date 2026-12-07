import type { AbilityKind } from '../data/types';

/**
 * CC0 Kenney UI Pack (Sci-Fi) Sprite Loader + Pure-Canvas DBZ Arcade Drawing Toolkit.
 * Renders real 3-slice sprite health/ki/mastery bars, 9-slice metallic panels,
 * glowing Dragon Spheres, pixel ability medallions, and bold slanted DBZ lettering.
 */

export type BarColor = 'green' | 'red' | 'blue' | 'yellow' | 'white' | 'shadow';
export type PanelSpriteKey =
  | 'metalPanel_plate'
  | 'metalPanel_yellowCorner'
  | 'metalPanel_redCorner'
  | 'metalPanel_blueCorner'
  | 'metalPanel_greenCorner'
  | 'glassPanel_corners'
  | 'glassPanel_projection';

const UI_SPRITE_FILES = [
  'barHorizontal_green_left',
  'barHorizontal_green_mid',
  'barHorizontal_green_right',
  'barHorizontal_red_left',
  'barHorizontal_red_mid',
  'barHorizontal_red_right',
  'barHorizontal_blue_left',
  'barHorizontal_blue_mid',
  'barHorizontal_blue_right',
  'barHorizontal_yellow_left',
  'barHorizontal_yellow_mid',
  'barHorizontal_yellow_right',
  'barHorizontal_white_left',
  'barHorizontal_white_mid',
  'barHorizontal_white_right',
  'barHorizontal_shadow_left',
  'barHorizontal_shadow_mid',
  'barHorizontal_shadow_right',
  'metalPanel_plate',
  'metalPanel_yellowCorner',
  'metalPanel_redCorner',
  'metalPanel_blueCorner',
  'metalPanel_greenCorner',
  'glassPanel_corners',
  'glassPanel_projection',
  'dotYellow',
  'dotBlue',
  'dotRed',
  'dot_shadow',
  'cursor_pointer3D',
  'mobile/joystick_circle_pad_a',
  'mobile/joystick_circle_nub_a',
  'mobile/button_circle',
  'mobile/button_hexagon',
  'mobile/button_diamond',
  'mobile/button_bean',
  'mobile/icon_burst',
  'mobile/icon_fire',
  'mobile/icon_hand',
  'mobile/icon_arrow_curved',
  'mobile/icon_lock',
  'mobile/icon_music',
  'mobile/icon_music_disabled',
  'mobile/icon_pause',
] as const;

export type UiSpriteName = (typeof UI_SPRITE_FILES)[number];

class UiSpriteAtlas {
  private images = new Map<UiSpriteName, HTMLImageElement>();
  private loaded = false;

  preload(): void {
    if (this.loaded) return;
    this.loaded = true;
    for (const name of UI_SPRITE_FILES) {
      const img = new Image();
      img.src = `./assets/ui/${name}.png`;
      this.images.set(name, img);
    }
  }

  get(name: UiSpriteName): HTMLImageElement | null {
    const img = this.images.get(name);
    if (!img || !img.complete || img.naturalWidth === 0) return null;
    return img;
  }
}

export const uiSprites = new UiSpriteAtlas();

/** Draw a 3-slice CC0 Kenney horizontal bar sprite */
function drawThreeSlice(
  ctx: CanvasRenderingContext2D,
  color: BarColor,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  if (w <= 1) return;
  const left = uiSprites.get(`barHorizontal_${color}_left` as UiSpriteName);
  const mid = uiSprites.get(`barHorizontal_${color}_mid` as UiSpriteName);
  const right = uiSprites.get(`barHorizontal_${color}_right` as UiSpriteName);

  if (!left || !mid || !right) {
    // Minimal fallback while image decodes on frame 1
    const fallback: Record<BarColor, string> = {
      green: '#22C55E',
      red: '#EF4444',
      blue: '#38BDF8',
      yellow: '#FACC15',
      white: '#F8FAFC',
      shadow: '#1D1726',
    };
    ctx.fillStyle = fallback[color];
    ctx.fillRect(x, y, w, h);
    return;
  }

  const capW = Math.min(w * 0.45, Math.round((left.naturalWidth / left.naturalHeight) * h));
  const midW = Math.max(0, w - capW * 2);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(left, x, y, capW, h);
  if (midW > 0) {
    ctx.drawImage(mid, x + capW - 0.5, y, midW + 1, h);
  }
  ctx.drawImage(right, x + w - capW, y, capW, h);
  ctx.restore();
}

/** Draw a complete CC0 Kenney sprite progress bar (backplate + fill + optional trailing flash) */
export function drawSpriteBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  fillColor: BarColor,
  opts?: { rtl?: boolean; trailRatio?: number; outline?: boolean }
): void {
  const clamped = Math.max(0, Math.min(1, ratio));
  if (opts?.outline !== false) {
    ctx.fillStyle = '#120E1A';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  }

  drawThreeSlice(ctx, 'shadow', x, y, w, h);

  if (opts?.trailRatio !== undefined && opts.trailRatio > clamped) {
    const tw = Math.round(w * Math.min(1, opts.trailRatio));
    const tx = opts.rtl ? x + w - tw : x;
    drawThreeSlice(ctx, 'white', tx, y, tw, h);
  }

  if (clamped > 0.005) {
    const fw = Math.max(6, Math.round(w * clamped));
    const fx = opts?.rtl ? x + w - fw : x;
    drawThreeSlice(ctx, fillColor, fx, y, fw, h);
  }
}

/** Draw a crisp 9-slice CC0 Kenney metallic/glass arcade panel */
export function drawNineSlicePanel(
  ctx: CanvasRenderingContext2D,
  panel: PanelSpriteKey,
  x: number,
  y: number,
  w: number,
  h: number,
  tintAlpha = 1,
  darkBackdrop = 'rgba(14, 12, 22, 0.84)'
): void {
  const img = uiSprites.get(panel);
  ctx.save();
  if (darkBackdrop) {
    ctx.fillStyle = darkBackdrop;
    ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
  }
  if (!img) {
    ctx.strokeStyle = '#F5A623';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
    return;
  }

  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  const c = 18; // corner slice in source pixels
  const dc = Math.min(18, Math.floor(Math.min(w, h) * 0.35));

  ctx.globalAlpha = tintAlpha;
  ctx.imageSmoothingEnabled = false;
  // 4 corners
  ctx.drawImage(img, 0, 0, c, c, x, y, dc, dc);
  ctx.drawImage(img, sw - c, 0, c, c, x + w - dc, y, dc, dc);
  ctx.drawImage(img, 0, sh - c, c, c, x, y + h - dc, dc, dc);
  ctx.drawImage(img, sw - c, sh - c, c, c, x + w - dc, y + h - dc, dc, dc);
  // Edges
  ctx.drawImage(img, c, 0, sw - c * 2, c, x + dc, y, w - dc * 2, dc);
  ctx.drawImage(img, c, sh - c, sw - c * 2, c, x + dc, y + h - dc, w - dc * 2, dc);
  ctx.drawImage(img, 0, c, c, sh - c * 2, x, y + dc, dc, h - dc * 2);
  ctx.drawImage(img, sw - c, c, c, sh - c * 2, x + w - dc, y + dc, dc, h - dc * 2);
  // Center
  ctx.drawImage(img, c, c, sw - c * 2, sh - c * 2, x + dc, y + dc, w - dc * 2, h - dc * 2);
  ctx.restore();
}

export interface DbzTextOptions {
  align?: CanvasTextAlign;
  font?: 'bangers' | 'russo';
  fill?: string | 'gold-flame' | 'cyan-ki' | 'crimson-power';
  stroke?: string;
  strokeWidth?: number;
  shadowOffset?: number;
  slant?: number; // italic battle skew (e.g. -0.14)
}

/**
 * Unmistakable Dragon Ball Z arcade / Shonen manga lettering:
 * thick ink stroke, hard arcade drop shadow, optional vertical flame gradient & battle slant.
 */
export function drawDbzText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  opts?: DbzTextOptions
): void {
  const fontFamily = opts?.font === 'russo' ? '"Russo One", sans-serif' : '"Bangers", sans-serif';
  const align = opts?.align ?? 'left';
  const stroke = opts?.stroke ?? '#140F1F';
  const strokeW = opts?.strokeWidth ?? Math.max(4, Math.round(size * 0.16));
  const shadow = opts?.shadowOffset ?? Math.max(2, Math.round(size * 0.08));
  const slant = opts?.slant ?? (opts?.font === 'russo' ? -0.1 : -0.06);

  ctx.save();
  ctx.translate(x, y);
  if (slant !== 0) {
    ctx.transform(1, 0, slant, 1, 0, 0);
  }
  ctx.font = `${size}px ${fontFamily}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  // Hard 3D arcade shadow
  if (shadow > 0) {
    ctx.fillStyle = '#090610';
    ctx.fillText(text, shadow, shadow);
  }

  // Thick anime outline
  ctx.lineWidth = strokeW;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, 0, 0);

  // Fill (solid or iconic DBZ vertical gradient!)
  const fillOpt = opts?.fill ?? '#FFF8E7';
  if (fillOpt === 'gold-flame') {
    const g = ctx.createLinearGradient(0, -size * 0.55, 0, size * 0.52);
    g.addColorStop(0, '#FFFBEB');
    g.addColorStop(0.38, '#FFD83B');
    g.addColorStop(0.75, '#F97316');
    g.addColorStop(1, '#DC2626');
    ctx.fillStyle = g;
  } else if (fillOpt === 'cyan-ki') {
    const g = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.45, '#7DD3FC');
    g.addColorStop(1, '#0284C7');
    ctx.fillStyle = g;
  } else if (fillOpt === 'crimson-power') {
    const g = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
    g.addColorStop(0, '#FEF08A');
    g.addColorStop(0.45, '#F97316');
    g.addColorStop(1, '#B91C1C');
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = fillOpt;
  }

  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** Iconic glowing Dragon Sphere with 1..7 crimson stars */
export function drawDragonStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  starCount: number,
  lit = true
): void {
  ctx.save();
  if (lit) {
    const glow = ctx.createRadialGradient(cx, cy, radius * 0.3, cx, cy, radius * 1.7);
    glow.addColorStop(0, 'rgba(255, 200, 50, 0.55)');
    glow.addColorStop(1, 'rgba(255, 160, 20, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ink outline
  ctx.fillStyle = '#140F1F';
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 2, 0, Math.PI * 2);
  ctx.fill();

  // Amber crystal body
  const sphereGrad = ctx.createRadialGradient(
    cx - radius * 0.3,
    cy - radius * 0.3,
    radius * 0.12,
    cx,
    cy,
    radius
  );
  if (lit) {
    sphereGrad.addColorStop(0, '#FFF7B8');
    sphereGrad.addColorStop(0.45, '#F59E0B');
    sphereGrad.addColorStop(1, '#B45309');
  } else {
    sphereGrad.addColorStop(0, '#4B5563');
    sphereGrad.addColorStop(1, '#1F2937');
  }
  ctx.fillStyle = sphereGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Specular shine
  ctx.fillStyle = lit ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.2)';
  ctx.beginPath();
  ctx.ellipse(cx - radius * 0.32, cy - radius * 0.34, radius * 0.28, radius * 0.16, -0.5, 0, Math.PI * 2);
  ctx.fill();

  // Crimson stars inside the sphere
  ctx.fillStyle = lit ? '#DC2626' : '#374151';
  const rStar = Math.max(2, radius * 0.22);
  if (starCount === 1) {
    drawTinyStar(ctx, cx, cy, rStar);
  } else if (starCount === 2) {
    drawTinyStar(ctx, cx - radius * 0.28, cy, rStar * 0.9);
    drawTinyStar(ctx, cx + radius * 0.28, cy, rStar * 0.9);
  } else if (starCount === 3) {
    drawTinyStar(ctx, cx, cy - radius * 0.28, rStar * 0.85);
    drawTinyStar(ctx, cx - radius * 0.3, cy + radius * 0.24, rStar * 0.85);
    drawTinyStar(ctx, cx + radius * 0.3, cy + radius * 0.24, rStar * 0.85);
  } else {
    for (let i = 0; i < Math.min(7, starCount); i++) {
      const a = (i / Math.min(7, starCount)) * Math.PI * 2 - Math.PI / 2;
      const d = starCount > 4 && i === 0 ? 0 : radius * 0.38;
      drawTinyStar(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, rStar * 0.72);
    }
  }
  ctx.restore();
}

function drawTinyStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

/** Custom arcade icon sprite for each of the 12 abilities + pixel padlock when locked */
export function drawAbilityEmblem(
  ctx: CanvasRenderingContext2D,
  kind: AbilityKind,
  cx: number,
  cy: number,
  r: number,
  accent: string,
  locked: boolean
): void {
  ctx.save();
  // Emblem backing circle
  ctx.fillStyle = locked ? '#1A1724' : '#120E1D';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = locked ? '#4B5563' : accent;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  if (locked) {
    // Pixel-art Padlock + X-chains
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.68, cy - r * 0.68);
    ctx.lineTo(cx + r * 0.68, cy + r * 0.68);
    ctx.moveTo(cx + r * 0.68, cy - r * 0.68);
    ctx.lineTo(cx - r * 0.68, cy + r * 0.68);
    ctx.stroke();

    // Shackle
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy - 3, 5, Math.PI, 0);
    ctx.stroke();
    // Lock body
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(cx - 7, cy - 2, 14, 11);
    ctx.strokeStyle = '#140F1F';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - 7, cy - 2, 14, 11);
    ctx.fillStyle = '#140F1F';
    ctx.fillRect(cx - 1.5, cy + 1.5, 3, 4);
    ctx.restore();
    return;
  }

  // Unlocked distinct move icon
  ctx.fillStyle = accent;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;

  if (kind === 'ki_volley' || kind === 'royal_barrage' || kind === 'hellzone_orbs') {
    const pts =
      kind === 'hellzone_orbs'
        ? [
            [-6, -6],
            [6, -6],
            [-6, 6],
            [6, 6],
          ]
        : [
            [-6, -4],
            [5, 0],
            [-5, 6],
          ];
    for (const [ox, oy] of pts) {
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (kind === 'instant_strike' || kind === 'death_laser') {
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy + 4);
    ctx.lineTo(cx + 1, cy - 9);
    ctx.lineTo(cx + 1, cy - 1);
    ctx.lineTo(cx + 9, cy - 3);
    ctx.lineTo(cx - 1, cy + 10);
    ctx.lineTo(cx - 1, cy + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'razor_saucer') {
    ctx.beginPath();
    ctx.ellipse(cx, cy, 10, 4.5, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'demon_slam' || kind === 'supernova_core') {
    ctx.beginPath();
    ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, cy, 11.5, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Iconic Beam Cannon emblem!
    ctx.beginPath();
    ctx.roundRect(cx - 9, cy - 4.5, 19, 9, 4);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(cx - 7, cy - 2, 16, 4, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx - 7, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawArcadePointer(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
  const bob = Math.sin(time * 9) * 4;
  const ptr = uiSprites.get('cursor_pointer3D');
  ctx.save();
  if (ptr) {
    ctx.drawImage(ptr, x + bob, y - 12, 24, 24);
  } else {
    ctx.fillStyle = '#FFD83B';
    ctx.strokeStyle = '#140F1F';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + bob, y - 9);
    ctx.lineTo(x + bob + 16, y);
    ctx.lineTo(x + bob, y + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
