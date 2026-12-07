import { FIGHTERS, FIGHTER_LIST, cloneStyle } from '../data/fighters';
import { getActiveFighterStyle, resetFighterStyle, setActiveFighterStyle } from '../data/progression';
import type { DojoProfile, FighterId, FighterPose, ParametricStyle } from '../data/types';
import { buildFighterVoxels, renderVoxelStackToContext } from '../engine/spriteStack';
import { soundEngine } from '../audio/soundEngine';

const STUDIO_POSES: { id: FighterPose; label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'punch1', label: 'Strike' },
  { id: 'spin_kick', label: 'Spin Kick' },
  { id: 'charge', label: 'Ki Charge' },
  { id: 'beam_fire', label: 'Beam Fire' },
  { id: 'victory', label: 'Victory' },
];

export class ForgeStudio {
  private overlay: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private controlsEl: HTMLElement;
  private tabsEl: HTMLElement;
  private modeTurntableBtn: HTMLButtonElement;
  private modeSheetBtn: HTMLButtonElement;
  private superToggleBtn: HTMLButtonElement;
  private poseSelectEl: HTMLElement;
  private statusLabel: HTMLElement;

  private profile: DojoProfile;
  private onSaveCallback: (id: FighterId, style: ParametricStyle) => void;
  private onCloseCallback: () => void;

  private activeFighter: FighterId = 'kairo';
  private workingStyle: ParametricStyle;
  private viewMode: 'turntable' | 'sheet' = 'turntable';
  private previewPose: FighterPose = 'idle';
  private previewAwakened = false;
  private yaw = 0.45;
  private autoSpin = true;
  private isDragging = false;
  private dragStartX = 0;
  private dragStartYaw = 0;
  private animTime = 0;
  private rafId: number | null = null;
  private lastTs = 0;

  constructor(
    overlay: HTMLElement,
    profile: DojoProfile,
    onSave: (id: FighterId, style: ParametricStyle) => void,
    onClose: () => void
  ) {
    this.overlay = overlay;
    this.profile = profile;
    this.onSaveCallback = onSave;
    this.onCloseCallback = onClose;

    this.canvas = overlay.querySelector('#forge-preview-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.controlsEl = overlay.querySelector('#forge-controls-body') as HTMLElement;
    this.tabsEl = overlay.querySelector('#forge-fighter-tabs') as HTMLElement;
    this.modeTurntableBtn = overlay.querySelector('#forge-mode-turntable') as HTMLButtonElement;
    this.modeSheetBtn = overlay.querySelector('#forge-mode-sheet') as HTMLButtonElement;
    this.superToggleBtn = overlay.querySelector('#forge-toggle-super') as HTMLButtonElement;
    this.poseSelectEl = overlay.querySelector('#forge-pose-strip') as HTMLElement;
    this.statusLabel = overlay.querySelector('#forge-status-pill') as HTMLElement;

    this.workingStyle = getActiveFighterStyle(this.profile, this.activeFighter);
    this.bindStaticEvents();
  }

  private bindStaticEvents(): void {
    this.overlay.querySelector('#forge-close-btn')?.addEventListener('click', () => {
      soundEngine.playUiClick();
      this.close();
    });

    this.overlay.querySelector('#forge-apply-btn')?.addEventListener('click', () => {
      soundEngine.playAbilityUnlock(1);
      setActiveFighterStyle(this.profile, this.activeFighter, this.workingStyle);
      this.onSaveCallback(this.activeFighter, cloneStyle(this.workingStyle));
      this.statusLabel.textContent = 'Saved to Dojo · Active in Battle';
      setTimeout(() => this.close(), 260);
    });

    this.overlay.querySelector('#forge-reset-btn')?.addEventListener('click', () => {
      soundEngine.playUiClick();
      this.workingStyle = resetFighterStyle(this.profile, this.activeFighter);
      this.onSaveCallback(this.activeFighter, cloneStyle(this.workingStyle));
      this.renderControls();
      this.statusLabel.textContent = 'Reset to default parametric preset';
    });

    this.modeTurntableBtn.addEventListener('click', () => {
      soundEngine.playUiClick();
      this.viewMode = 'turntable';
      this.syncModeButtons();
    });

    this.modeSheetBtn.addEventListener('click', () => {
      soundEngine.playUiClick();
      this.viewMode = 'sheet';
      this.syncModeButtons();
    });

    this.superToggleBtn.addEventListener('click', () => {
      soundEngine.playUiClick();
      this.previewAwakened = !this.previewAwakened;
      this.superToggleBtn.classList.toggle('is-active', this.previewAwakened);
      this.superToggleBtn.textContent = this.previewAwakened ? 'Form: Tier III Awakened' : 'Form: Base State';
    });

    // Drag to spin the fake-3D voxel fighter manually!
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.viewMode !== 'turntable') return;
      this.isDragging = true;
      this.autoSpin = false;
      this.dragStartX = e.clientX;
      this.dragStartYaw = this.yaw;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      this.yaw = this.dragStartYaw + (e.clientX - this.dragStartX) * 0.015;
    });
    this.canvas.addEventListener('pointerup', () => {
      this.isDragging = false;
    });
    this.canvas.addEventListener('dblclick', () => {
      this.autoSpin = !this.autoSpin;
    });
  }

  open(fighterId: FighterId): void {
    this.activeFighter = fighterId;
    this.workingStyle = getActiveFighterStyle(this.profile, fighterId);
    this.previewPose = 'idle';
    this.previewAwakened = false;
    this.autoSpin = true;
    this.viewMode = 'turntable';

    this.superToggleBtn.classList.remove('is-active');
    this.superToggleBtn.textContent = 'Form: Base State';
    this.statusLabel.textContent = 'Drag to spin · Double-click to toggle turntable';

    this.renderFighterTabs();
    this.renderPoseStrip();
    this.renderControls();
    this.syncModeButtons();

    this.overlay.classList.remove('hidden');
    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  close(): void {
    this.overlay.classList.add('hidden');
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.onCloseCallback();
  }

  private syncModeButtons(): void {
    this.modeTurntableBtn.classList.toggle('is-active', this.viewMode === 'turntable');
    this.modeSheetBtn.classList.toggle('is-active', this.viewMode === 'sheet');
  }

  private renderFighterTabs(): void {
    this.tabsEl.innerHTML = '';
    for (const f of FIGHTER_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `forge-tab ${f.id === this.activeFighter ? 'is-active' : ''}`;
      btn.textContent = f.name;
      btn.addEventListener('click', () => {
        soundEngine.playUiClick();
        this.activeFighter = f.id;
        this.workingStyle = getActiveFighterStyle(this.profile, f.id);
        this.renderFighterTabs();
        this.renderControls();
      });
      this.tabsEl.appendChild(btn);
    }
  }

  private renderPoseStrip(): void {
    this.poseSelectEl.innerHTML = '';
    for (const p of STUDIO_POSES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `forge-chip ${p.id === this.previewPose ? 'is-active' : ''}`;
      btn.textContent = p.label;
      btn.addEventListener('click', () => {
        soundEngine.playUiClick();
        this.previewPose = p.id;
        this.renderPoseStrip();
      });
      this.poseSelectEl.appendChild(btn);
    }
  }

  private renderControls(): void {
    const s = this.workingStyle;
    const p = s.palette;
    const cfg = FIGHTERS[this.activeFighter];

    this.controlsEl.innerHTML = `
      <div class="forge-section">
        <div class="forge-section-title">Model · ${cfg.name}</div>
        <p class="forge-hint">Live parametric voxel builder · edits apply directly in Excalibur battle</p>
      </div>

      <div class="forge-section">
        <div class="forge-section-title">Palette</div>
        ${this.colorRow('Primary Gi / Armor', 'primary', p.primary)}
        ${this.colorRow('Secondary Trim', 'secondary', p.secondary)}
        ${this.colorRow('Base Hair / Crown', 'hair', p.hair)}
        ${this.colorRow('Super Hair (Tier III)', 'superHair', p.superHair)}
        ${this.colorRow('Ki Aura', 'aura', p.aura)}
        ${this.colorRow('Super Aura', 'superAura', p.superAura)}
        ${this.colorRow('Pixel Outline', 'outline', p.outline)}
      </div>

      <div class="forge-section">
        <div class="forge-section-title">Sprite Stack Geometry</div>
        ${this.sliderRow('Stepped Shading', 'shading', s.shading, 0, 1, 0.05, s.shading.toFixed(2))}
        ${this.sliderRow('Light Angle', 'lightAngleDeg', s.lightAngleDeg, 0, 360, 5, `${s.lightAngleDeg}°`)}
        ${this.sliderRow('Hair Spike Scale', 'hairSpikeScale', s.hairSpikeScale, 0.65, 1.55, 0.05, `${s.hairSpikeScale.toFixed(2)}x`)}
        ${this.sliderRow('Outline Width', 'outlineThickness', s.outlineThickness, 0, 2, 1, `${s.outlineThickness}px`)}
        ${this.sliderRow('Voxel Pixel Scale', 'voxelScale', s.voxelScale, 2, 4, 1, `${s.voxelScale}x`)}
      </div>

      <div class="forge-section">
        <div class="forge-section-title">Parametric Gear</div>
        ${this.toggleRow('Weighted Cape', 'showCape', s.showCape)}
        ${this.toggleRow('Power Scouter Visor', 'showScouter', s.showScouter)}
        ${this.toggleRow('Otherworld Halo', 'showHalo', s.showHalo)}
        ${this.toggleRow('Articulated Tail', 'showTail', s.showTail)}
        ${this.toggleRow('Battle-Damaged Gi', 'battleDamaged', s.battleDamaged)}
      </div>
    `;

    // Wire color inputs
    this.controlsEl.querySelectorAll<HTMLInputElement>('input[data-color-key]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.colorKey as keyof ParametricStyle['palette'];
        this.workingStyle.palette[key] = input.value.toUpperCase();
        const hexSpan = input.parentElement?.querySelector('.forge-hex');
        if (hexSpan) hexSpan.textContent = input.value.toUpperCase();
        this.statusLabel.textContent = 'Modified · Click Save & Apply to keep';
      });
    });

    // Wire sliders
    this.controlsEl.querySelectorAll<HTMLInputElement>('input[data-slider-key]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.sliderKey as
          | 'shading'
          | 'lightAngleDeg'
          | 'hairSpikeScale'
          | 'outlineThickness'
          | 'voxelScale';
        const val = parseFloat(input.value);
        this.workingStyle[key] = val;
        const valSpan = input.parentElement?.previousElementSibling?.querySelector('.forge-num');
        if (valSpan) {
          valSpan.textContent =
            key === 'lightAngleDeg'
              ? `${val}°`
              : key === 'hairSpikeScale'
                ? `${val.toFixed(2)}x`
                : key === 'outlineThickness'
                  ? `${val}px`
                  : key === 'voxelScale'
                    ? `${val}x`
                    : val.toFixed(2);
        }
        this.statusLabel.textContent = 'Modified · Click Save & Apply to keep';
      });
    });

    // Wire toggles
    this.controlsEl.querySelectorAll<HTMLInputElement>('input[data-toggle-key]').forEach((input) => {
      input.addEventListener('change', () => {
        const key = input.dataset.toggleKey as
          | 'showCape'
          | 'showScouter'
          | 'showHalo'
          | 'showTail'
          | 'battleDamaged';
        this.workingStyle[key] = input.checked;
        soundEngine.playUiClick();
        this.statusLabel.textContent = 'Modified · Click Save & Apply to keep';
      });
    });
  }

  private colorRow(label: string, key: string, value: string): string {
    return `
      <label class="forge-color-row">
        <span>${label}</span>
        <span class="forge-color-right">
          <span class="forge-hex">${value.toUpperCase()}</span>
          <input type="color" data-color-key="${key}" value="${value}" />
        </span>
      </label>
    `;
  }

  private sliderRow(
    label: string,
    key: string,
    val: number,
    min: number,
    max: number,
    step: number,
    display: string
  ): string {
    return `
      <div class="forge-slider-block">
        <div class="forge-slider-head">
          <span>${label}</span>
          <span class="forge-num">${display}</span>
        </div>
        <div class="forge-slider-wrap">
          <input type="range" data-slider-key="${key}" min="${min}" max="${max}" step="${step}" value="${val}" />
        </div>
      </div>
    `;
  }

  private toggleRow(label: string, key: string, checked: boolean): string {
    return `
      <label class="forge-toggle-row">
        <span>${label}</span>
        <input type="checkbox" class="forge-switch" data-toggle-key="${key}" ${checked ? 'checked' : ''} />
      </label>
    `;
  }

  private loop = (ts: number): void => {
    const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    this.animTime += dt;
    if (this.autoSpin && !this.isDragging) {
      this.yaw += dt * 0.95;
    }

    this.renderPreview();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private renderPreview(): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    // Signature Forge #2B2B2B stage backdrop with subtle radial spotlight
    ctx.fillStyle = '#252528';
    ctx.fillRect(0, 0, w, h);

    const spot = ctx.createRadialGradient(w * 0.5, h * 0.52, 20, w * 0.5, h * 0.52, w * 0.55);
    spot.addColorStop(0, '#323238');
    spot.addColorStop(1, '#1C1C20');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);

    const voxels = buildFighterVoxels(this.activeFighter, this.workingStyle, {
      pose: this.previewPose,
      animTime: this.animTime,
      yaw: this.yaw,
      facing: 1,
      awakened: this.previewAwakened,
      charging: this.previewPose === 'charge',
      guarding: false,
      hurtFlash: 0,
      superFlash: 0,
      squashX: 1,
      squashY: 1,
    });

    if (this.viewMode === 'turntable') {
      // Turntable pedestal ellipse
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.77, 130, 36, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Aura glow if Super Awakened
      if (this.previewAwakened || this.previewPose === 'charge') {
        const auraCol = this.previewAwakened
          ? this.workingStyle.palette.superAura
          : this.workingStyle.palette.aura;
        const g = ctx.createRadialGradient(w * 0.5, h * 0.55, 16, w * 0.5, h * 0.55, 145);
        g.addColorStop(0, auraCol + '77');
        g.addColorStop(1, auraCol + '00');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.55, 145, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      renderVoxelStackToContext(ctx, voxels, w * 0.5, h * 0.76, {
        yaw: this.yaw,
        shading: this.workingStyle.shading,
        lightAngleDeg: this.workingStyle.lightAngleDeg,
        outlineColor: this.workingStyle.palette.outline,
        outlineThickness: this.workingStyle.outlineThickness,
        scale: Math.max(4, this.workingStyle.voxelScale + 2),
        drawShadow: true,
      });

      // Angle telemetry pill
      const deg = Math.round((((this.yaw * 180) / Math.PI) % 360 + 360) % 360);
      ctx.fillStyle = 'rgba(20, 20, 22, 0.78)';
      ctx.beginPath();
      ctx.roundRect(18, h - 42, 175, 28, 8);
      ctx.fill();
      ctx.fillStyle = '#E5E5EA';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillText(`YAW ${String(deg).padStart(3, '0')}° · ${voxels.length} VOX`, 28, h - 24);
    } else {
      // 8-Direction Sprite Sheet mode (just like Forge's Sheet view!)
      const cols = 4;
      const rows = 2;
      const cellW = w / cols;
      const cellH = h / rows;
      const dirLabels = ['E 0°', 'SE 45°', 'S 90°', 'SW 135°', 'W 180°', 'NW 225°', 'N 270°', 'NE 315°'];

      for (let i = 0; i < 8; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = col * cellW + cellW * 0.5;
        const cy = row * cellH + cellH * 0.8;
        const angle = (i / 8) * Math.PI * 2;

        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.strokeRect(col * cellW + 8, row * cellH + 8, cellW - 16, cellH - 16);

        renderVoxelStackToContext(ctx, voxels, cx, cy, {
          yaw: angle,
          shading: this.workingStyle.shading,
          lightAngleDeg: this.workingStyle.lightAngleDeg,
          outlineColor: this.workingStyle.palette.outline,
          outlineThickness: this.workingStyle.outlineThickness,
          scale: 3,
          drawShadow: true,
        });

        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.font = '500 11px "JetBrains Mono", monospace';
        ctx.fillText(dirLabels[i], col * cellW + 16, row * cellH + 26);
      }
    }
  }
}
