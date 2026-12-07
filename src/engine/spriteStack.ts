import type { FighterId, FighterRenderState, ParametricStyle } from '../data/types';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface Voxel {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  emissive?: boolean;
}

const hexCache = new Map<string, RGB>();

export function hexToRgb(hex: string): RGB {
  const cached = hexCache.get(hex);
  if (cached) return cached;
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = parseInt(full, 16);
  const rgb: RGB = {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
  hexCache.set(hex, rgb);
  return rgb;
}

/**
 * Composable parametric voxel builder inspired by Forge Parametric Sprite Stacking.
 * Coordinates:
 *   x: forward (+x = facing front of fighter)
 *   y: lateral (-y = left side, +y = right side)
 *   z: vertical (0 = ground soles, +z = upward)
 */
export class VoxelBuilder {
  private map = new Map<number, Voxel>();

  private key(x: number, y: number, z: number): number {
    const ix = Math.round(x) + 64;
    const iy = Math.round(y) + 64;
    const iz = Math.round(z) + 32;
    return (iz << 16) | (iy << 8) | ix;
  }

  set(x: number, y: number, z: number, color: RGB, emissive = false): void {
    const rx = Math.round(x);
    const ry = Math.round(y);
    const rz = Math.round(z);
    if (rz < 0) return;
    this.map.set(this.key(rx, ry, rz), {
      x: rx,
      y: ry,
      z: rz,
      r: color.r,
      g: color.g,
      b: color.b,
      emissive,
    });
  }

  box(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    color: RGB,
    emissive = false
  ): void {
    const ax = Math.min(Math.round(x0), Math.round(x1));
    const bx = Math.max(Math.round(x0), Math.round(x1));
    const ay = Math.min(Math.round(y0), Math.round(y1));
    const by = Math.max(Math.round(y0), Math.round(y1));
    const az = Math.min(Math.round(z0), Math.round(z1));
    const bz = Math.max(Math.round(z0), Math.round(z1));
    for (let z = az; z <= bz; z++) {
      for (let y = ay; y <= by; y++) {
        for (let x = ax; x <= bx; x++) {
          this.set(x, y, z, color, emissive);
        }
      }
    }
  }

  ellipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    color: RGB,
    emissive = false
  ): void {
    for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++) {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          const dz = (z - cz) / rz;
          if (dx * dx + dy * dy + dz * dz <= 1.05) {
            this.set(x, y, z, color, emissive);
          }
        }
      }
    }
  }

  segment(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    radius: number,
    color: RGB,
    emissive = false
  ): void {
    const dist = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    const steps = Math.max(1, Math.ceil(dist * 1.4));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      const pz = z0 + (z1 - z0) * t;
      if (radius <= 0.7) {
        this.set(px, py, pz, color, emissive);
      } else {
        this.ellipsoid(px, py, pz, radius, radius, radius, color, emissive);
      }
    }
  }

  spike(
    bx: number,
    by: number,
    bz: number,
    tx: number,
    ty: number,
    tz: number,
    baseRadius: number,
    color: RGB,
    emissive = false
  ): void {
    const dist = Math.hypot(tx - bx, ty - by, tz - bz);
    const steps = Math.max(2, Math.ceil(dist * 1.6));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const rad = Math.max(0.55, baseRadius * (1 - t * 0.85));
      const px = bx + (tx - bx) * t;
      const py = by + (ty - by) * t;
      const pz = bz + (tz - bz) * t;
      this.ellipsoid(px, py, pz, rad, rad, rad, color, emissive);
    }
  }

  toArray(): Voxel[] {
    return Array.from(this.map.values());
  }
}

/**
 * Builds an articulated DBZ fighter voxel model for the current frame, pose, and parametric style.
 */
export function buildFighterVoxels(
  id: FighterId,
  style: ParametricStyle,
  state: FighterRenderState
): Voxel[] {
  const vb = new VoxelBuilder();
  const p = style.palette;

  const skin = hexToRgb(p.skin);
  const hair = hexToRgb(state.awakened ? p.superHair : p.hair);
  const primary = hexToRgb(
    id === 'kryos' && state.awakened ? '#F5B82E' : id === 'zelos' && state.awakened ? '#E67E22' : p.primary
  );
  const secondary = hexToRgb(
    id === 'kryos' && state.awakened ? '#9333EA' : p.secondary
  );
  const accent = hexToRgb(p.accent);
  const bootColor = id === 'kairo' ? secondary : id === 'vexor' ? hexToRgb('#F1F5F9') : id === 'zelos' ? hexToRgb('#78350F') : primary;
  const eyeColor = state.awakened
    ? id === 'kryos'
      ? hexToRgb('#EF4444')
      : hexToRgb('#22D3EE')
    : id === 'kryos'
      ? hexToRgb('#DC2626')
      : hexToRgb('#111827');
  const white = hexToRgb('#F8FAFC');
  const darkBelt = hexToRgb('#1E293B');

  const t = state.animTime;
  const pose = state.pose;

  // Pose articulation parameters
  let bodyTiltX = 0;
  let bodyZOffset = 0;
  let headOffsetX = 0;
  let leftLeg: [number, number, number] = [-1, -2.5, 0];
  let rightLeg: [number, number, number] = [2, 2.5, 0];
  let leftArm: [number, number, number] = [3.5, -5.2, 13.5];
  let rightArm: [number, number, number] = [4.5, 5.2, 14.5];
  let hairFlare = style.hairSpikeScale * (state.awakened ? 1.28 : 1.0);
  let auraEnergyHands = false;

  if (pose === 'idle') {
    const bob = Math.sin(t * 5.5) * 0.7;
    bodyZOffset = bob;
    leftLeg = [-2.2, -3, 0];
    rightLeg = [2.4, 3, 0];
    leftArm = [4.5, -5.0, 14 + bob];
    rightArm = [6.2, 4.4, 15.2 + bob];
  } else if (pose === 'run' || pose === 'fly') {
    bodyTiltX = pose === 'fly' ? 3.5 : 2.2;
    const stride = Math.sin(t * 15) * (pose === 'fly' ? 1.0 : 4.2);
    bodyZOffset = pose === 'fly' ? 2 + Math.sin(t * 7) * 0.8 : Math.abs(Math.cos(t * 15)) * 1.2;
    leftLeg = [-2.5 - stride, -2.5, pose === 'fly' ? 2.5 : 0];
    rightLeg = [-1.5 + stride, 2.5, pose === 'fly' ? 1.5 : 0];
    leftArm = [-3.0 + stride * 0.4, -5.2, 13.5 + bodyZOffset];
    rightArm = [5.0 - stride * 0.4, 5.2, 14.2 + bodyZOffset];
  } else if (pose === 'punch1') {
    bodyTiltX = 2.0;
    leftLeg = [-2.5, -3.2, 0];
    rightLeg = [3.5, 3.0, 0];
    leftArm = [-2.5, -5.5, 14.5];
    rightArm = [12.5, 2.2, 15.8];
  } else if (pose === 'punch2') {
    bodyTiltX = 2.6;
    leftLeg = [-3.0, -3.0, 0];
    rightLeg = [3.8, 3.2, 0];
    leftArm = [13.2, -1.8, 16.0];
    rightArm = [-2.8, 5.5, 13.8];
  } else if (pose === 'spin_kick') {
    bodyTiltX = -1.5;
    bodyZOffset = 2.2;
    leftLeg = [-1.5, -2.5, 2.0];
    rightLeg = [12.5, 1.5, 13.5];
    leftArm = [-4.5, -5.5, 16.5];
    rightArm = [-3.0, 5.5, 15.5];
  } else if (pose === 'heavy_smash') {
    bodyTiltX = 3.2;
    bodyZOffset = 1.5;
    leftLeg = [-3.2, -3.5, 0];
    rightLeg = [4.0, 3.5, 0];
    leftArm = [11.5, -2.0, 18.5];
    rightArm = [12.2, 2.0, 18.5];
  } else if (pose === 'guard') {
    bodyTiltX = -1.0;
    bodyZOffset = -0.8;
    leftLeg = [-2.8, -3.2, 0];
    rightLeg = [2.2, 3.2, 0];
    leftArm = [5.5, -2.2, 16.5];
    rightArm = [5.5, 2.2, 16.5];
  } else if (pose === 'charge') {
    const tremor = Math.sin(t * 42) * 0.45;
    bodyTiltX = -0.8;
    bodyZOffset = -1.4 + tremor;
    hairFlare *= 1.24;
    leftLeg = [-3.2, -4.2, 0];
    rightLeg = [3.0, 4.2, 0];
    leftArm = [-2.0, -6.8, 12.2];
    rightArm = [-2.0, 6.8, 12.2];
  } else if (pose === 'beam_charge') {
    bodyTiltX = -1.4;
    bodyZOffset = -1.0;
    hairFlare *= 1.22;
    leftLeg = [-3.5, -3.8, 0];
    rightLeg = [3.5, 3.8, 0];
    // Iconic Kamehameha / Galick side-hip cupped hands!
    leftArm = [-2.5, -5.8, 12.5];
    rightArm = [-1.8, -3.2, 13.8];
    auraEnergyHands = true;
  } else if (pose === 'beam_fire') {
    bodyTiltX = 2.8;
    bodyZOffset = -0.6;
    hairFlare *= 1.3;
    leftLeg = [-4.0, -3.6, 0];
    rightLeg = [4.2, 3.6, 0];
    leftArm = [11.2, -1.8, 15.2];
    rightArm = [11.2, 1.8, 15.2];
    auraEnergyHands = true;
  } else if (pose === 'hurt') {
    bodyTiltX = -3.4;
    bodyZOffset = 1.2;
    headOffsetX = -1.8;
    leftLeg = [2.5, -3.2, 1.5];
    rightLeg = [4.2, 3.0, 2.2];
    leftArm = [-4.2, -6.4, 17.5];
    rightArm = [-4.2, 6.4, 17.5];
  } else if (pose === 'ko') {
    bodyTiltX = -5.5;
    bodyZOffset = -6.0;
    leftLeg = [6.0, -3.0, 1.0];
    rightLeg = [7.5, 3.0, 1.0];
    leftArm = [-5.0, -7.0, 5.0];
    rightArm = [-5.0, 7.0, 5.0];
  } else if (pose === 'victory') {
    const bob = Math.sin(t * 4.5) * 0.6;
    bodyZOffset = 0.8 + bob;
    leftLeg = [-1.8, -3.2, 0];
    rightLeg = [2.0, 3.2, 0];
    leftArm = [1.0, -5.8, 13.5 + bob];
    rightArm = [2.0, 5.4, 24.5 + bob];
  }

  const hipZ = Math.max(2, 9 + bodyZOffset);
  const chestZ = Math.max(5, 16 + bodyZOffset);
  const headZ = Math.max(9, 22 + bodyZOffset);

  // --- LEGS & BOOTS ---
  const pantsColor = id === 'vexor' ? secondary : primary;
  vb.segment(bodyTiltX * 0.2, -2.6, hipZ, leftLeg[0], leftLeg[1], leftLeg[2] + 2.2, 1.7, pantsColor);
  vb.segment(bodyTiltX * 0.2, 2.6, hipZ, rightLeg[0], rightLeg[1], rightLeg[2] + 2.2, 1.7, pantsColor);
  // Boots
  vb.box(leftLeg[0] - 1.5, leftLeg[0] + 2.2, leftLeg[1] - 1.5, leftLeg[1] + 1.5, leftLeg[2], leftLeg[2] + 3.2, bootColor);
  vb.box(rightLeg[0] - 1.5, rightLeg[0] + 2.2, rightLeg[1] - 1.5, rightLeg[1] + 1.5, rightLeg[2], rightLeg[2] + 3.2, bootColor);
  if (id === 'kairo' || id === 'vexor') {
    vb.box(leftLeg[0] - 1.4, leftLeg[0] + 2.0, leftLeg[1] - 1.4, leftLeg[1] + 1.4, leftLeg[2] + 2.6, leftLeg[2] + 3.3, accent);
    vb.box(rightLeg[0] - 1.4, rightLeg[0] + 2.0, rightLeg[1] - 1.4, rightLeg[1] + 1.4, rightLeg[2] + 2.6, rightLeg[2] + 3.3, accent);
  }

  // --- TORSO / ARMOR / GI ---
  const tx = bodyTiltX * 0.5;
  // Waist & Belt
  vb.box(tx - 2.6, tx + 2.6, -4.0, 4.0, hipZ - 0.5, hipZ + 2.0, id === 'zelos' ? accent : id === 'kairo' ? secondary : darkBelt);

  // Chest
  const chestColor = style.battleDamaged && id === 'kairo' ? secondary : primary;
  vb.box(tx - 2.8, tx + 3.0, -4.6, 4.6, hipZ + 2.0, chestZ + 1.8, chestColor);

  // Character-specific chest detail
  if (id === 'kairo') {
    // Undershirt V-neck & chest emblem
    vb.box(tx + 1.6, tx + 3.2, -2.0, 2.0, chestZ - 0.5, chestZ + 2.0, secondary);
    vb.box(tx + 2.5, tx + 3.3, -1.0, 1.0, chestZ - 2.4, chestZ - 1.0, white);
    if (style.battleDamaged) {
      // Torn shoulder exposure
      vb.box(tx - 1.5, tx + 2.6, 1.5, 4.5, chestZ - 1.5, chestZ + 1.6, skin);
    }
  } else if (id === 'vexor') {
    // Saiyan battle armor gold ridges & shoulder pads!
    vb.box(tx - 3.0, tx + 3.2, -5.8, -3.5, chestZ + 0.5, chestZ + 2.5, primary);
    vb.box(tx - 3.0, tx + 3.2, 3.5, 5.8, chestZ + 0.5, chestZ + 2.5, primary);
    vb.box(tx - 1.5, tx + 3.3, -4.2, 4.2, chestZ - 1.6, chestZ - 0.6, accent);
    vb.box(tx - 1.5, tx + 3.3, -4.2, 4.2, chestZ + 0.4, chestZ + 1.3, accent);
  } else if (id === 'zelos') {
    // Deep V gi opening + weighted collar
    vb.box(tx + 1.8, tx + 3.2, -1.5, 1.5, chestZ - 1.0, chestZ + 1.8, skin);
    if (style.showCape) {
      // Iconic white weighted shoulder pads & flowing cape!
      vb.box(tx - 3.5, tx + 2.5, -6.5, 6.5, chestZ + 0.6, chestZ + 3.0, secondary);
      const capeWave = Math.sin(t * 7) * 1.4;
      for (let cz = chestZ; cz >= Math.max(2, hipZ - 6); cz -= 1.2) {
        const drop = (chestZ - cz) / 12;
        const backX = tx - 3.6 - drop * 3.8 + capeWave * drop;
        vb.box(backX - 0.8, backX + 0.6, -5.6 - drop * 1.2, 5.6 + drop * 1.2, cz, cz + 1.2, secondary);
      }
    }
  } else if (id === 'kryos') {
    // Bio-armor chest gem & sleek shoulders
    vb.ellipsoid(tx + 2.6, 0, chestZ - 0.4, 1.2, 2.4, 2.2, secondary);
    vb.box(tx - 2.6, tx + 2.8, -5.2, -3.6, chestZ, chestZ + 1.8, secondary);
    vb.box(tx - 2.6, tx + 2.8, 3.6, 5.2, chestZ, chestZ + 1.8, secondary);
  }

  // Optional cape on any other fighter when toggled in Forge Studio!
  if (style.showCape && id !== 'zelos') {
    const capeWave = Math.sin(t * 7.5) * 1.4;
    for (let cz = chestZ + 1; cz >= Math.max(2, hipZ - 5); cz -= 1.2) {
      const drop = (chestZ - cz) / 12;
      const backX = tx - 3.5 - drop * 3.6 + capeWave * drop;
      vb.box(backX - 0.7, backX + 0.6, -5.0 - drop, 5.0 + drop, cz, cz + 1.2, accent);
    }
  }

  // Optional articulated whipping tail (default on Kryos, toggleable on any fighter in Forge Studio!)
  if (style.showTail) {
    const tailColor = id === 'kryos' ? primary : hexToRgb('#6B3D2A');
    const wag = Math.sin(t * 6.5) * 2.5;
    vb.segment(tx - 2.5, 0, hipZ + 0.5, tx - 7.5, wag * 0.5, hipZ + 1.8, 1.1, tailColor);
    vb.segment(tx - 7.5, wag * 0.5, hipZ + 1.8, tx - 11.5, wag * 1.3, hipZ + 4.8 + Math.cos(t * 6.5), 0.9, tailColor);
    if (id === 'kryos') {
      vb.ellipsoid(tx - 11.5, wag * 1.3, hipZ + 4.8 + Math.cos(t * 6.5), 1.3, 1.3, 1.3, secondary);
    }
  }

  // --- ARMS & FISTS ---
  const armSkin = id === 'vexor' ? secondary : skin;
  vb.segment(tx, -4.8, chestZ + 0.6, leftArm[0], leftArm[1], leftArm[2], 1.4, armSkin);
  vb.segment(tx, 4.8, chestZ + 0.6, rightArm[0], rightArm[1], rightArm[2], 1.4, armSkin);
  // Wristbands / Gloves
  const handColor = id === 'vexor' ? hexToRgb('#F8FAFC') : id === 'kairo' ? secondary : skin;
  vb.ellipsoid(leftArm[0], leftArm[1], leftArm[2], 1.7, 1.7, 1.7, handColor);
  vb.ellipsoid(rightArm[0], rightArm[1], rightArm[2], 1.7, 1.7, 1.7, handColor);

  // Energy palm glow when charging / firing beams!
  if (auraEnergyHands) {
    const orbColor = hexToRgb(state.awakened ? p.superAura : p.aura);
    const mx = (leftArm[0] + rightArm[0]) * 0.5 + (pose === 'beam_fire' ? 1.8 : 0.4);
    const my = (leftArm[1] + rightArm[1]) * 0.5;
    const mz = (leftArm[2] + rightArm[2]) * 0.5;
    const pulse = 2.2 + Math.sin(t * 28) * 0.6;
    vb.ellipsoid(mx, my, mz, pulse, pulse, pulse, orbColor, true);
    vb.ellipsoid(mx, my, mz, pulse * 0.55, pulse * 0.55, pulse * 0.55, white, true);
  }

  // --- HEAD, FACE & EYES ---
  const hx = tx + headOffsetX + 0.5;
  vb.ellipsoid(hx, 0, headZ, 3.6, 3.6, 3.8, skin);
  // Eyes (front face +x)
  vb.box(hx + 2.8, hx + 3.7, -2.0, -0.7, headZ + 0.2, headZ + 1.1, white, state.awakened);
  vb.box(hx + 2.8, hx + 3.7, 0.7, 2.0, headZ + 0.2, headZ + 1.1, white, state.awakened);
  vb.set(hx + 3.8, -1.2, headZ + 0.5, eyeColor, state.awakened);
  vb.set(hx + 3.8, 1.2, headZ + 0.5, eyeColor, state.awakened);

  // Fierce brow ridge
  vb.box(hx + 2.8, hx + 3.7, -2.2, 2.2, headZ + 1.4, headZ + 1.9, id === 'zelos' ? skin : hair);

  // --- SIGNATURE HAIR / HELM / ANTENNAE ---
  if (id === 'kairo') {
    // Classic spiky DBZ hair — flares sharply when Super Awakened!
    vb.ellipsoid(hx - 0.6, 0, headZ + 2.0, 3.8, 3.9, 2.5, hair, state.awakened);
    const s = hairFlare;
    vb.spike(hx - 1.0, 0, headZ + 3.2, hx - 2.0 * s, 0, headZ + 9.2 * s, 2.1, hair, state.awakened);
    vb.spike(hx + 0.6, -2.2, headZ + 2.8, hx + 1.2, -6.2 * s, headZ + 7.2 * s, 1.8, hair, state.awakened);
    vb.spike(hx + 0.6, 2.2, headZ + 2.8, hx + 1.2, 6.2 * s, headZ + 7.2 * s, 1.8, hair, state.awakened);
    vb.spike(hx - 2.2, -2.0, headZ + 2.2, hx - 6.8 * s, -4.5 * s, headZ + 5.6 * s, 1.7, hair, state.awakened);
    vb.spike(hx - 2.2, 2.0, headZ + 2.2, hx - 6.8 * s, 4.5 * s, headZ + 5.6 * s, 1.7, hair, state.awakened);
    // Front bangs
    vb.spike(hx + 2.4, -1.0, headZ + 2.5, hx + 4.2, -1.4, headZ + 0.2, 1.0, hair, state.awakened);
    vb.spike(hx + 2.4, 1.2, headZ + 2.5, hx + 4.2, 1.6, headZ + 0.6, 1.0, hair, state.awakened);
  } else if (id === 'vexor') {
    // Tall flame-swept royal Saiyan hair!
    const s = hairFlare;
    vb.ellipsoid(hx - 0.6, 0, headZ + 2.6, 3.7, 3.7, 3.0, hair, state.awakened);
    vb.spike(hx - 0.5, 0, headZ + 3.6, hx - 1.2, 0, headZ + 11.4 * s, 2.7, hair, state.awakened);
    vb.spike(hx - 1.2, -2.2, headZ + 3.0, hx - 2.4, -4.8 * s, headZ + 9.0 * s, 1.9, hair, state.awakened);
    vb.spike(hx - 1.2, 2.2, headZ + 3.0, hx - 2.4, 4.8 * s, headZ + 9.0 * s, 1.9, hair, state.awakened);
    vb.spike(hx - 2.8, 0, headZ + 2.4, hx - 6.0 * s, 0, headZ + 7.5 * s, 1.8, hair, state.awakened);
  } else if (id === 'zelos') {
    if (style.showCape && !state.awakened) {
      // Crisp white Namekian turban
      vb.ellipsoid(hx - 0.3, 0, headZ + 3.0, 4.4, 4.5, 3.0, secondary);
      vb.box(hx + 1.8, hx + 4.4, -1.5, 1.5, headZ + 2.5, headZ + 4.8, accent);
    } else {
      // Twin Namekian antennae + pointed ears!
      vb.segment(hx + 2.4, -1.4, headZ + 3.2, hx + 5.2, -2.2, headZ + 5.4, 0.7, skin);
      vb.segment(hx + 2.4, 1.4, headZ + 3.2, hx + 5.2, 2.2, headZ + 5.4, 0.7, skin);
    }
    vb.spike(hx - 0.5, -3.6, headZ + 0.2, hx - 2.4, -6.2, headZ + 1.4, 1.1, skin);
    vb.spike(hx - 0.5, 3.6, headZ + 0.2, hx - 2.4, 6.2, headZ + 1.4, 1.1, skin);
  } else if (id === 'kryos') {
    // Sleek glossy bio-dome crown + ear pods
    vb.ellipsoid(hx - 0.2, 0, headZ + 2.2, 3.5, 3.5, 2.6, hair, state.awakened);
    vb.ellipsoid(hx - 0.2, -3.7, headZ + 0.3, 1.1, 0.9, 1.3, secondary);
    vb.ellipsoid(hx - 0.2, 3.7, headZ + 0.3, 1.1, 0.9, 1.3, secondary);
  }

  // Optional Power Scouter Visor (toggleable in Forge Studio!)
  if (style.showScouter) {
    const scouterGreen = hexToRgb('#22C55E');
    const scouterFrame = hexToRgb('#E2E8F0');
    vb.box(hx + 0.5, hx + 3.6, -4.3, -3.4, headZ - 0.2, headZ + 1.4, scouterFrame);
    vb.box(hx + 3.5, hx + 4.3, -3.6, -0.4, headZ - 0.2, headZ + 1.5, scouterGreen, true);
  }

  // Optional Golden Otherworld Halo (toggleable in Forge Studio!)
  if (style.showHalo) {
    const haloColor = hexToRgb('#FDE047');
    const hz = headZ + 9.5 + Math.sin(t * 5) * 0.6;
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      vb.set(hx + Math.cos(ang) * 3.8, Math.sin(ang) * 3.8, hz, haloColor, true);
    }
  }

  return vb.toArray();
}

// Reusable tiny offscreen rasterizer for zero-GC pixel-outline rendering
interface RasterScratch {
  w: number;
  h: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  imgData: ImageData;
  depthBuf: Float32Array;
  occBuf: Uint8Array;
}

const scratchPool = new Map<string, RasterScratch>();

function getScratch(w: number, h: number): RasterScratch {
  const key = `${w}x${h}`;
  let s = scratchPool.get(key);
  if (s) return s;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(w, h);
  s = {
    w,
    h,
    canvas,
    ctx,
    imgData,
    depthBuf: new Float32Array(w * h),
    occBuf: new Uint8Array(w * h),
  };
  scratchPool.set(key, s);
  return s;
}

export interface StackRenderOptions {
  yaw: number; // radians: 0 faces right (+X on screen), Math.PI faces left (-X on screen)
  shading: number; // 0..1 (Forge default 0.85)
  lightAngleDeg: number; // Forge default 150
  outlineColor: string; // Forge default #1D1726
  outlineThickness: number; // 0 | 1 | 2
  scale: number; // integer pixel scale (e.g., 3 or 4)
  drawShadow?: boolean;
  hurtFlash?: number;
  superFlash?: number;
  tintOverride?: RGB | null;
  gridW?: number;
  gridH?: number;
  originYRatio?: number;
  squashX?: number;
  squashY?: number;
}

/**
 * Projects a Voxel array into a crisp sprite-stacked pixel-art image with:
 * - Continuous 360° fake-3D rotation (yaw)
 * - Stepped directional voxel shading (lightAngleDeg + shading)
 * - Crisp dark pixel silhouette outline (#1D1726)
 * - Grounded directional cast shadow
 */
export function renderVoxelStackToContext(
  targetCtx: CanvasRenderingContext2D,
  voxels: Voxel[],
  centerX: number,
  groundY: number,
  opts: StackRenderOptions
): void {
  const gw = opts.gridW ?? 52;
  const gh = opts.gridH ?? 58;
  const scratch = getScratch(gw, gh);
  const { imgData, depthBuf, occBuf } = scratch;
  const data = imgData.data;

  data.fill(0);
  depthBuf.fill(-99999);
  occBuf.fill(0);

  const cosY = Math.cos(opts.yaw);
  const sinY = Math.sin(opts.yaw);

  // Light vector (Forge uses 150° directional light from top-left)
  const lightRad = (opts.lightAngleDeg * Math.PI) / 180;
  const lx = Math.cos(lightRad);
  const ly = Math.sin(lightRad);

  const cx = Math.floor(gw * 0.5);
  const baseRow = Math.floor(gh * (opts.originYRatio ?? 0.86));
  const tiltY = 0.28; // pseudo-3D vertical projection of depth
  const stackStep = 1.08; // crisp voxel slice height

  const hurt = opts.hurtFlash ?? 0;
  const sflash = opts.superFlash ?? 0;
  const shadeAmt = Math.max(0, Math.min(1, opts.shading));

  for (let i = 0; i < voxels.length; i++) {
    const v = voxels[i];
    // Rotate horizontal plane (x = forward, y = lateral) by yaw
    // yaw = 0 => +x projects to +screenX (facing right!)
    // yaw = PI => +x projects to -screenX (facing left!)
    const sx = v.x * cosY - v.y * sinY;
    const depth = v.x * sinY + v.y * cosY; // positive = closer to camera

    const px = Math.round(cx + sx);
    const py = Math.round(baseRow - v.z * stackStep + depth * tiltY);

    if (px < 1 || px >= gw - 1 || py < 1 || py >= gh - 1) continue;

    // Depth score combines camera depth and vertical slice priority
    const zScore = depth * 1.15 + v.z * 0.14;
    const idx = py * gw + px;

    if (zScore >= depthBuf[idx]) {
      depthBuf[idx] = zScore;
      occBuf[idx] = 1;

      let r = v.r;
      let g = v.g;
      let b = v.b;

      if (opts.tintOverride) {
        r = opts.tintOverride.r;
        g = opts.tintOverride.g;
        b = opts.tintOverride.b;
      } else if (!v.emissive) {
        // Stepped Forge-style voxel lighting (height AO + directional light quantized into crisp bands)
        const heightFactor = Math.min(1, v.z / 26);
        const dirDot = (sx * lx + depth * ly) / 9;
        const rawLight = 0.62 + heightFactor * 0.32 + dirDot * 0.24;
        // Quantize to 4 crisp retro shading steps
        const stepped = Math.round(rawLight * 4.5) / 4.5;
        const mult = 1 - shadeAmt + shadeAmt * Math.max(0.46, Math.min(1.22, stepped));
        r = Math.min(255, Math.round(r * mult));
        g = Math.min(255, Math.round(g * mult));
        b = Math.min(255, Math.round(b * mult));
      }

      if (hurt > 0.05) {
        r = Math.round(r + (255 - r) * hurt);
        g = Math.round(g + (255 - g) * hurt);
        b = Math.round(b + (255 - b) * hurt);
      } else if (sflash > 0.05) {
        r = Math.round(r + (255 - r) * sflash);
        g = Math.round(g + (235 - g) * sflash);
        b = Math.round(b + (120 - b) * sflash);
      }

      const off = idx * 4;
      data[off] = r;
      data[off + 1] = g;
      data[off + 2] = b;
      data[off + 3] = 255;
    }
  }

  // Crisp #1D1726 pixel outline pass (4-neighbor silhouette)
  if (opts.outlineThickness > 0) {
    const outRgb = hexToRgb(opts.outlineColor);
    const passes = Math.min(2, opts.outlineThickness);
    for (let pass = 0; pass < passes; pass++) {
      const toOutline: number[] = [];
      for (let y = 1; y < gh - 1; y++) {
        for (let x = 1; x < gw - 1; x++) {
          const idx = y * gw + x;
          if (occBuf[idx] === 0) {
            if (
              occBuf[idx - 1] ||
              occBuf[idx + 1] ||
              occBuf[idx - gw] ||
              occBuf[idx + gw]
            ) {
              toOutline.push(idx);
            }
          }
        }
      }
      for (let i = 0; i < toOutline.length; i++) {
        const idx = toOutline[i];
        occBuf[idx] = 2;
        const off = idx * 4;
        data[off] = outRgb.r;
        data[off + 1] = outRgb.g;
        data[off + 2] = outRgb.b;
        data[off + 3] = 255;
      }
    }
  }

  scratch.ctx.putImageData(imgData, 0, 0);

  const scale = opts.scale;
  const sxScale = (opts.squashX ?? 1) * scale;
  const syScale = (opts.squashY ?? 1) * scale;
  const drawW = gw * sxScale;
  const drawH = gh * syScale;

  // Grounded angled cast shadow (signature Forge Sprite Stacking touch)
  if (opts.drawShadow !== false) {
    targetCtx.save();
    targetCtx.fillStyle = 'rgba(29, 23, 38, 0.38)';
    targetCtx.beginPath();
    targetCtx.ellipse(centerX + 4, groundY + 2, 11 * scale, 3.6 * scale, 0.08, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.restore();
  }

  targetCtx.save();
  targetCtx.imageSmoothingEnabled = false;
  targetCtx.drawImage(
    scratch.canvas,
    Math.round(centerX - drawW * 0.5),
    Math.round(groundY - baseRow * syScale),
    Math.round(drawW),
    Math.round(drawH)
  );
  targetCtx.restore();
}
