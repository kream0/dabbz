import type { PropKind } from '../data/types';
import { VoxelBuilder, hexToRgb, type Voxel } from './spriteStack';

const propVoxelCache = new Map<PropKind, Voxel[]>();

/**
 * Builds sprite-stacked voxel models for destructible DBZ arena props!
 */
export function getPropVoxels(kind: PropKind): Voxel[] {
  const cached = propVoxelCache.get(kind);
  if (cached) return cached;

  const vb = new VoxelBuilder();

  if (kind === 'ajisa_tree') {
    const trunk = hexToRgb('#D6C8A5');
    const leafDark = hexToRgb('#1E824C');
    const leafLight = hexToRgb('#4CD98B');
    // Slender curved Namekian trunk
    vb.segment(0, 0, 0, 1, 0, 14, 1.3, trunk);
    vb.segment(1, 0, 14, 0, 0, 22, 1.1, trunk);
    // Iconic bulbous emerald foliage crown
    vb.ellipsoid(0, 0, 24, 6.2, 6.2, 5.4, leafDark);
    vb.ellipsoid(-1, 1, 26, 4.4, 4.4, 3.6, leafLight);
  } else if (kind === 'namek_spire') {
    const rock = hexToRgb('#9BB5A8');
    const moss = hexToRgb('#3AA874');
    vb.box(-5, 5, -4, 4, 0, 7, rock);
    vb.box(-4, 4, -3, 3, 8, 15, rock);
    vb.box(-3, 2, -2, 2, 16, 22, rock);
    vb.box(-2, 1, -1, 1, 23, 26, moss);
    vb.box(-4, 4, -3, 3, 7, 8, moss);
  } else if (kind === 'dragon_pillar') {
    const stone = hexToRgb('#D8CCB8');
    const crimson = hexToRgb('#C8322B');
    const gold = hexToRgb('#F2B830');
    // Tenkaichi Budokai ornate pillar
    vb.box(-5, 5, -5, 5, 0, 3, stone);
    vb.box(-4, 4, -4, 4, 4, 22, crimson);
    // Gold dragon bands
    vb.box(-4.4, 4.4, -4.4, 4.4, 6, 8, gold);
    vb.box(-4.4, 4.4, -4.4, 4.4, 15, 17, gold);
    // Ornate roof cap
    vb.box(-6, 6, -6, 6, 23, 25, stone);
    vb.box(-4, 4, -4, 4, 26, 28, gold);
  } else if (kind === 'hourglass') {
    const gold = hexToRgb('#E2A93B');
    const crimson = hexToRgb('#B91C1C');
    const glass = hexToRgb('#BAE6FD');
    const sand = hexToRgb('#FDE68A');
    // Hyperbolic Time Chamber celestial hourglass spire
    vb.box(-5, 5, -5, 5, 0, 3, gold);
    vb.box(-4, 4, -4, 4, 4, 5, crimson);
    vb.ellipsoid(0, 0, 10, 4.0, 4.0, 4.5, glass);
    vb.ellipsoid(0, 0, 8, 2.8, 2.8, 2.5, sand, true);
    vb.box(-1.5, 1.5, -1.5, 1.5, 13, 15, gold);
    vb.ellipsoid(0, 0, 19, 4.0, 4.0, 4.5, glass);
    vb.ellipsoid(0, 0, 18, 2.2, 2.2, 1.8, sand, true);
    vb.box(-4, 4, -4, 4, 23, 24, crimson);
    vb.box(-5, 5, -5, 5, 25, 27, gold);
  } else if (kind === 'crystal_cluster') {
    const c1 = hexToRgb('#2DD4BF');
    const c2 = hexToRgb('#99F6E4');
    const base = hexToRgb('#334155');
    vb.box(-5, 5, -4, 4, 0, 3, base);
    vb.spike(0, 0, 3, 0, 0, 19, 2.8, c1, true);
    vb.spike(-3, 2, 3, -6, 4, 14, 2.0, c2, true);
    vb.spike(3, -2, 3, 6, -3, 13, 1.9, c1, true);
  }

  const arr = vb.toArray();
  propVoxelCache.set(kind, arr);
  return arr;
}

let saucerCache: Voxel[] | null = null;
export function getRazorSaucerVoxels(): Voxel[] {
  if (saucerCache) return saucerCache;
  const vb = new VoxelBuilder();
  const outer = hexToRgb('#FB7185');
  const mid = hexToRgb('#F43F5E');
  const core = hexToRgb('#FFF1F2');
  for (let x = -8; x <= 8; x++) {
    for (let y = -8; y <= 8; y++) {
      const r = Math.hypot(x, y);
      if (r <= 8.2) {
        const col = r < 3 ? core : r < 6 ? mid : outer;
        vb.set(x, y, 4, col, true);
        if (r < 6.5) vb.set(x, y, 5, col, true);
      }
    }
  }
  saucerCache = vb.toArray();
  return saucerCache;
}

let supernovaCache: Voxel[] | null = null;
export function getSupernovaVoxels(): Voxel[] {
  if (supernovaCache) return supernovaCache;
  const vb = new VoxelBuilder();
  const outer = hexToRgb('#EA580C');
  const mid = hexToRgb('#F97316');
  const bright = hexToRgb('#FDE047');
  const core = hexToRgb('#FFFBEB');
  vb.ellipsoid(0, 0, 10, 8.5, 8.5, 8.5, outer, true);
  vb.ellipsoid(0, 0, 10, 6.5, 6.5, 6.5, mid, true);
  vb.ellipsoid(0, 0, 10, 4.5, 4.5, 4.5, bright, true);
  vb.ellipsoid(0, 0, 10, 2.5, 2.5, 2.5, core, true);
  // Solar flare spikes
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    vb.spike(
      Math.cos(a) * 6,
      Math.sin(a) * 6,
      10,
      Math.cos(a) * 11,
      Math.sin(a) * 11,
      10 + (i % 2 === 0 ? 3 : -3),
      1.6,
      bright,
      true
    );
  }
  supernovaCache = vb.toArray();
  return supernovaCache;
}
