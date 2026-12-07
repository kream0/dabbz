import * as ex from 'excalibur';
import type { PropKind } from '../data/types';
import { getPropVoxels } from '../engine/propStack';
import { renderVoxelStackToContext } from '../engine/spriteStack';

const PROP_DEBRIS_COLORS: Record<PropKind, string[]> = {
  ajisa_tree: ['#4CD98B', '#1E824C', '#D6C8A5'],
  namek_spire: ['#9BB5A8', '#3AA874', '#64748B'],
  dragon_pillar: ['#C8322B', '#F2B830', '#D8CCB8'],
  hourglass: ['#E2A93B', '#B91C1C', '#BAE6FD', '#FDE68A'],
  crystal_cluster: ['#2DD4BF', '#99F6E4', '#334155'],
};

export class PropActor extends ex.Actor {
  readonly propKind: PropKind;
  hp: number;
  maxHp: number;
  destroyed = false;
  wobbleTimer = 0;
  private stackScale: number;
  private yaw: number;

  constructor(kind: PropKind, x: number, groundY: number, scale: number, hp: number) {
    super({
      pos: ex.vec(x, groundY),
      width: 54,
      height: 92,
      anchor: ex.vec(0.5, 1),
      collisionType: ex.CollisionType.PreventCollision,
      z: 3,
    });
    this.propKind = kind;
    this.hp = hp;
    this.maxHp = hp;
    this.stackScale = scale;
    this.yaw = (Math.random() - 0.5) * 0.6;
  }

  override onInitialize(): void {
    const voxels = getPropVoxels(this.propKind);
    const canvas = new ex.Canvas({
      width: 190,
      height: 190,
      cache: true,
      draw: (ctx) => {
        renderVoxelStackToContext(ctx, voxels, 95, 168, {
          yaw: this.yaw,
          shading: 0.85,
          lightAngleDeg: 150,
          outlineColor: '#1D1726',
          outlineThickness: 1,
          scale: this.stackScale,
          drawShadow: true,
          gridW: 48,
          gridH: 52,
          originYRatio: 0.88,
        });
      },
    });
    this.graphics.use(canvas);
  }

  takeDamage(amount: number): string[] | null {
    if (this.destroyed) return null;
    this.hp -= amount;
    this.wobbleTimer = 0.25;
    if (this.hp <= 0) {
      this.destroyed = true;
      this.kill();
      return PROP_DEBRIS_COLORS[this.propKind];
    }
    return null;
  }

  override onPreUpdate(_engine: ex.Engine, delta: number): void {
    const dt = delta / 1000;
    if (this.wobbleTimer > 0) {
      this.wobbleTimer = Math.max(0, this.wobbleTimer - dt);
      this.rotation = Math.sin(this.wobbleTimer * 52) * 0.14 * (this.wobbleTimer / 0.25);
    } else {
      this.rotation = 0;
    }
  }
}
