import { ARENA_LIST } from '../data/arenas';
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
import { soundEngine } from '../audio/soundEngine';

export class MenuController {
  private root: HTMLElement;
  private profile: DojoProfile;
  private onStartMatch: (cfg: MatchConfig) => void;
  private onOpenForge: (fighterId: FighterId) => void;

  private p1Id: FighterId = 'kairo';
  private p2Id: FighterId = 'vexor';
  private arenaId: ArenaId = 'namek';
  private mode: GameMode = 'escalation';
  private difficulty: AIDifficulty = 'warrior';
  private selectingSlot: 1 | 2 = 1;

  private showcaseCanvas: HTMLCanvasElement;
  private showcaseCtx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private animTime = 0;
  private lastTs = 0;

  constructor(
    root: HTMLElement,
    profile: DojoProfile,
    onStartMatch: (cfg: MatchConfig) => void,
    onOpenForge: (fighterId: FighterId) => void
  ) {
    this.root = root;
    this.profile = profile;
    this.onStartMatch = onStartMatch;
    this.onOpenForge = onOpenForge;

    this.showcaseCanvas = root.querySelector('#menu-showcase-canvas') as HTMLCanvasElement;
    this.showcaseCtx = this.showcaseCanvas.getContext('2d')!;

    this.bindEvents();
    this.renderAll();
    this.startShowcase();
  }

  show(): void {
    this.root.classList.remove('hidden');
    this.renderAll();
    this.startShowcase();
  }

  hide(): void {
    this.root.classList.add('hidden');
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  refresh(): void {
    this.renderAll();
  }

  getSelectedP1(): FighterId {
    return this.p1Id;
  }

  private bindEvents(): void {
    this.root.querySelector('#btn-start-battle')?.addEventListener('click', () => {
      soundEngine.playAbilityUnlock(2);
      const roster: FighterId[] = FIGHTER_LIST.map((f) => f.id).filter((id) => id !== this.p1Id);
      const cfg: MatchConfig = {
        mode: this.mode,
        p1Id: this.p1Id,
        p2Id: this.mode === 'arcade' ? roster[0] : this.p2Id,
        arenaId: this.arenaId,
        difficulty: this.difficulty,
        startUnlocked: this.mode === 'training',
        arcadeStage: 0,
        arcadeRoster: roster,
      };
      this.onStartMatch(cfg);
    });

    this.root.querySelector('#btn-open-forge')?.addEventListener('click', () => {
      soundEngine.playUiClick();
      this.onOpenForge(this.selectingSlot === 1 ? this.p1Id : this.p2Id);
    });

    this.root.querySelector('#slot-pick-p1')?.addEventListener('click', () => {
      soundEngine.playUiClick();
      this.selectingSlot = 1;
      this.renderAll();
    });

    this.root.querySelector('#slot-pick-p2')?.addEventListener('click', () => {
      soundEngine.playUiClick();
      this.selectingSlot = 2;
      this.renderAll();
    });

    // Mode buttons
    this.root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        soundEngine.playUiClick();
        this.mode = btn.dataset.mode as GameMode;
        this.renderAll();
      });
    });

    // Difficulty buttons
    this.root.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        soundEngine.playUiClick();
        this.difficulty = btn.dataset.diff as AIDifficulty;
        this.renderAll();
      });
    });
  }

  private renderAll(): void {
    // Sync mode & difficulty active states
    this.root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.mode === this.mode);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.diff === this.difficulty);
    });

    const diffGroup = this.root.querySelector('#difficulty-group') as HTMLElement;
    diffGroup.classList.toggle('is-muted', this.mode === 'versus2p');

    const slotP1Btn = this.root.querySelector('#slot-pick-p1') as HTMLElement;
    const slotP2Btn = this.root.querySelector('#slot-pick-p2') as HTMLElement;
    slotP1Btn.classList.toggle('is-active', this.selectingSlot === 1);
    slotP2Btn.classList.toggle('is-active', this.selectingSlot === 2);
    (this.root.querySelector('#slot-p1-name') as HTMLElement).textContent = FIGHTERS[this.p1Id].name;
    (this.root.querySelector('#slot-p2-name') as HTMLElement).textContent =
      this.mode === 'arcade' ? '3-STAGE GAUNTLET' : FIGHTERS[this.p2Id].name;

    this.renderRosterGrid();
    this.renderArenaGrid();
    this.renderSelectedFighterInspector();
  }

  private renderRosterGrid(): void {
    const grid = this.root.querySelector('#roster-grid') as HTMLElement;
    grid.innerHTML = '';

    for (const f of FIGHTER_LIST) {
      const rec = this.profile.records[f.id];
      const isP1 = this.p1Id === f.id;
      const isP2 = this.p2Id === f.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `roster-card ${isP1 ? 'is-p1' : ''} ${isP2 ? 'is-p2' : ''}`;
      card.innerHTML = `
        <div class="roster-card-top">
          <span class="roster-swatch" style="background:${f.defaultStyle.palette.primary}"></span>
          <span class="roster-rank">RANK ${rec.rank}</span>
        </div>
        <div class="roster-name">${f.name}</div>
        <div class="roster-role">${f.archetype}</div>
        <div class="roster-badges">
          ${isP1 ? '<span class="slot-tag tag-p1">P1</span>' : ''}
          ${isP2 && this.mode !== 'arcade' ? '<span class="slot-tag tag-p2">P2</span>' : ''}
        </div>
      `;
      card.addEventListener('click', () => {
        soundEngine.playUiClick();
        if (this.selectingSlot === 1) {
          this.p1Id = f.id;
        } else {
          this.p2Id = f.id;
        }
        this.renderAll();
      });
      grid.appendChild(card);
    }
  }

  private renderArenaGrid(): void {
    const grid = this.root.querySelector('#arena-grid') as HTMLElement;
    grid.innerHTML = '';
    for (const a of ARENA_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `arena-chip ${this.arenaId === a.id ? 'is-active' : ''}`;
      btn.innerHTML = `
        <span class="arena-dot" style="background:linear-gradient(135deg, ${a.skyMid}, ${a.groundTop})"></span>
        <span>
          <strong>${a.name}</strong>
          <small>${a.subtitle}</small>
        </span>
      `;
      btn.addEventListener('click', () => {
        soundEngine.playUiClick();
        this.arenaId = a.id;
        this.renderAll();
      });
      grid.appendChild(btn);
    }
  }

  private renderSelectedFighterInspector(): void {
    const focusId = this.selectingSlot === 1 ? this.p1Id : this.p2Id;
    const f = FIGHTERS[focusId];
    const rec = this.profile.records[focusId];

    (this.root.querySelector('#inspector-name') as HTMLElement).textContent = f.name;
    (this.root.querySelector('#inspector-title') as HTMLElement).textContent = `${f.title} · ${f.archetype}`;
    (this.root.querySelector('#inspector-tagline') as HTMLElement).textContent = f.tagline;
    (this.root.querySelector('#inspector-record') as HTMLElement).textContent =
      `DOJO RANK ${rec.rank} · ${rec.wins}W / ${rec.matches}M · BEST COMBO ${rec.highestCombo} · CLASHES ${rec.beamClashesWon}`;

    const list = this.root.querySelector('#inspector-abilities') as HTMLElement;
    list.innerHTML = '';
    for (const ab of f.abilities) {
      const el = document.createElement('div');
      el.className = `inspector-ab ${ab.isUltimate ? 'is-ult' : ''}`;
      el.innerHTML = `
        <div class="inspector-ab-head">
          <span class="inspector-tier" style="color:${ab.accentColor}">TIER ${ab.tierLabel} · ${ab.unlockXp} XP</span>
          <span class="inspector-key">${ab.keyHintP1} / ${ab.slot + 1}</span>
        </div>
        <div class="inspector-ab-name">${ab.name}</div>
        <div class="inspector-ab-desc">${ab.description}</div>
      `;
      list.appendChild(el);
    }
  }

  private startShowcase(): void {
    if (this.rafId !== null) return;
    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  private loop = (ts: number): void => {
    const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    this.animTime += dt;
    this.drawShowcase();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private drawShowcase(): void {
    const ctx = this.showcaseCtx;
    const w = this.showcaseCanvas.width;
    const h = this.showcaseCanvas.height;

    ctx.fillStyle = '#1E1E22';
    ctx.fillRect(0, 0, w, h);

    // Subtle dual spotlight
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.52, 14, w * 0.5, h * 0.52, w * 0.52);
    grad.addColorStop(0, '#2E2E36');
    grad.addColorStop(1, '#161619');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const p1Style = getActiveFighterStyle(this.profile, this.p1Id);
    const p2Style = getActiveFighterStyle(this.profile, this.p2Id);
    const showAwakened = Math.sin(this.animTime * 0.85) > 0.35;

    // P1 Spinning Fake-3D Voxel Showcase (Left)
    const v1 = buildFighterVoxels(this.p1Id, p1Style, {
      pose: showAwakened ? 'charge' : 'idle',
      animTime: this.animTime,
      yaw: 0.35 + Math.sin(this.animTime * 0.9) * 0.55,
      facing: 1,
      awakened: showAwakened,
      charging: showAwakened,
      guarding: false,
      hurtFlash: 0,
      superFlash: 0,
      squashX: 1,
      squashY: 1,
    });

    // P2 Spinning Fake-3D Voxel Showcase (Right)
    const v2 = buildFighterVoxels(this.p2Id, p2Style, {
      pose: 'idle',
      animTime: this.animTime + 1.2,
      yaw: Math.PI - 0.35 - Math.sin(this.animTime * 0.9) * 0.55,
      facing: -1,
      awakened: false,
      charging: false,
      guarding: false,
      hurtFlash: 0,
      superFlash: 0,
      squashX: 1,
      squashY: 1,
    });

    // Floor pedestals
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(w * 0.3, h * 0.8, 74, 18, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(w * 0.7, h * 0.8, 74, 18, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (showAwakened) {
      const aura = ctx.createRadialGradient(w * 0.3, h * 0.58, 12, w * 0.3, h * 0.58, 92);
      aura.addColorStop(0, p1Style.palette.superAura + '66');
      aura.addColorStop(1, p1Style.palette.superAura + '00');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(w * 0.3, h * 0.58, 92, 0, Math.PI * 2);
      ctx.fill();
    }

    renderVoxelStackToContext(ctx, v1, w * 0.3, h * 0.79, {
      yaw: 0.35 + Math.sin(this.animTime * 0.9) * 0.55,
      shading: p1Style.shading,
      lightAngleDeg: p1Style.lightAngleDeg,
      outlineColor: p1Style.palette.outline,
      outlineThickness: p1Style.outlineThickness,
      scale: 4,
      drawShadow: true,
    });

    renderVoxelStackToContext(ctx, v2, w * 0.7, h * 0.79, {
      yaw: Math.PI - 0.35 - Math.sin(this.animTime * 0.9) * 0.55,
      shading: p2Style.shading,
      lightAngleDeg: p2Style.lightAngleDeg,
      outlineColor: p2Style.palette.outline,
      outlineThickness: p2Style.outlineThickness,
      scale: 4,
      drawShadow: true,
    });

    // Center VS crest
    ctx.fillStyle = '#DA3A00';
    ctx.font = '800 22px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VS', w * 0.5, h * 0.56);

    ctx.fillStyle = 'rgba(244, 241, 234, 0.58)';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText(
      showAwakened ? 'LIVE VOXEL · TIER III AWAKENING PREVIEW' : 'LIVE PARAMETRIC SPRITE STACK · 60 FPS',
      w * 0.5,
      h - 14
    );
  }
}
