/**
 * Open-Source CC0 Audio & Music Engine
 * Plays bundled CC0 Kenney/Freesound/OpenGameArt SFX via Web Audio AudioBuffers
 * and loops CC0 Juhani Junkala arcade tracks (title, battle, boss/awakening).
 */

type SfxId =
  | 'punch_light'
  | 'punch_heavy'
  | 'heavy_smash'
  | 'beam_blast'
  | 'ko_drop'
  | 'vanish'
  | 'ki_blast'
  | 'ki_charge'
  | 'ability_unlock'
  | 'awakening_thunder'
  | 'deflect'
  | 'ui_confirm'
  | 'ui_move'
  | 'prop_shatter'
  | 'victory_fanfare'
  | 'defeat_sting';

export type MusicTrack = 'title' | 'battle' | 'boss' | 'none';

const SFX_PATHS: Record<SfxId, string> = {
  punch_light: './assets/audio/sfx/punch_light.ogg',
  punch_heavy: './assets/audio/sfx/punch_heavy.ogg',
  heavy_smash: './assets/audio/sfx/heavy_smash.ogg',
  beam_blast: './assets/audio/sfx/beam_blast.ogg',
  ko_drop: './assets/audio/sfx/ko_drop.ogg',
  vanish: './assets/audio/sfx/vanish.ogg',
  ki_blast: './assets/audio/sfx/ki_blast.ogg',
  ki_charge: './assets/audio/sfx/ki_charge.ogg',
  ability_unlock: './assets/audio/sfx/ability_unlock.ogg',
  awakening_thunder: './assets/audio/sfx/awakening_thunder.wav',
  deflect: './assets/audio/sfx/deflect.ogg',
  ui_confirm: './assets/audio/sfx/ui_confirm.ogg',
  ui_move: './assets/audio/sfx/ui_move.ogg',
  prop_shatter: './assets/audio/sfx/prop_shatter.ogg',
  victory_fanfare: './assets/audio/sfx/victory_fanfare.wav',
  defeat_sting: './assets/audio/sfx/defeat_sting.wav',
};

const MUSIC_PATHS: Record<Exclude<MusicTrack, 'none'>, string> = {
  title: './assets/audio/music/title_theme.ogg',
  battle: './assets/audio/music/battle_theme.mp3',
  boss: './assets/audio/music/boss_theme.ogg',
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private buffers = new Map<SfxId, AudioBuffer>();
  private loadingStarted = false;
  private muted = false;
  private musicMuted = false;

  private currentTrack: MusicTrack = 'none';
  private desiredTrack: MusicTrack = 'title';
  private bgmEl: HTMLAudioElement | null = null;
  private unlocked = false;
  private lastChargeTick = 0;

  /** Call on first user gesture (click / keydown) to unlock audio & start BGM cleanly */
  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
    this.unlocked = true;
    this.preloadAllSfx();
    if (this.desiredTrack !== 'none' && this.currentTrack !== this.desiredTrack) {
      this.startTrack(this.desiredTrack);
    } else if (this.bgmEl && this.bgmEl.paused && !this.muted && !this.musicMuted) {
      void this.bgmEl.play().catch(() => {});
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  preloadAllSfx(): void {
    if (this.loadingStarted) return;
    this.loadingStarted = true;
    const ctx = this.ensureContext();
    if (!ctx) return;

    for (const [id, url] of Object.entries(SFX_PATHS) as [SfxId, string][]) {
      fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('http'))))
        .then((ab) => ctx.decodeAudioData(ab))
        .then((buf) => {
          this.buffers.set(id, buf);
        })
        .catch(() => {
          // Graceful silence/fallback if audio format unsupported
        });
    }
  }

  setMusic(track: MusicTrack): void {
    this.desiredTrack = track;
    if (track === 'none') {
      this.stopMusic();
      return;
    }
    if (this.currentTrack === track && this.bgmEl && !this.bgmEl.paused) return;
    if (this.unlocked) {
      this.startTrack(track);
    }
  }

  private startTrack(track: Exclude<MusicTrack, 'none'>): void {
    if (this.bgmEl) {
      this.bgmEl.pause();
      this.bgmEl.currentTime = 0;
    }
    const audio = new Audio(MUSIC_PATHS[track]);
    audio.loop = true;
    audio.volume = this.muted || this.musicMuted ? 0 : track === 'title' ? 0.34 : 0.38;
    this.bgmEl = audio;
    this.currentTrack = track;
    if (!this.muted && !this.musicMuted) {
      void audio.play().catch(() => {});
    }
  }

  stopMusic(): void {
    if (this.bgmEl) {
      this.bgmEl.pause();
      this.bgmEl.currentTime = 0;
    }
    this.currentTrack = 'none';
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.bgmEl) {
      this.bgmEl.volume = this.muted || this.musicMuted ? 0 : 0.36;
      if (this.muted) {
        this.bgmEl.pause();
      } else if (this.desiredTrack !== 'none') {
        void this.bgmEl.play().catch(() => {});
      }
    }
    return this.muted;
  }

  private playBuffer(id: SfxId, volume = 0.5, rateJitter = 0.08, baseRate = 1.0): boolean {
    if (this.muted) return true;
    const ctx = this.ensureContext();
    const buf = this.buffers.get(id);
    if (!ctx || !buf) return false;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = baseRate + (Math.random() - 0.5) * 2 * rateJitter;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    return true;
  }

  playHit(heavy = false): void {
    if (heavy) {
      this.playBuffer('punch_heavy', 0.65, 0.09);
      this.playBuffer('heavy_smash', 0.42, 0.06);
    } else {
      this.playBuffer('punch_light', 0.56, 0.12);
    }
  }

  playVanish(): void {
    this.playBuffer('vanish', 0.58, 0.07, 1.18);
  }

  playKiChargeTick(kiRatio: number): void {
    const nowMs = performance.now();
    if (nowMs - this.lastChargeTick < 190) return;
    this.lastChargeTick = nowMs;
    this.playBuffer('ki_charge', 0.24, 0.03, 0.85 + kiRatio * 0.45);
  }

  playKiBlast(): void {
    this.playBuffer('ki_blast', 0.48, 0.1, 1.05);
  }

  playBeamFire(): void {
    this.playBuffer('beam_blast', 0.72, 0.04, 1.0);
    this.playBuffer('awakening_thunder', 0.35, 0.04, 1.12);
  }

  playDeflect(): void {
    this.playBuffer('deflect', 0.62, 0.08, 1.25);
  }

  playAbilityUnlock(tier: 1 | 2 | 3): void {
    this.playBuffer('ability_unlock', tier === 3 ? 0.78 : 0.58, 0.02, tier === 3 ? 1.12 : 0.95 + tier * 0.06);
    if (tier === 3) {
      this.playBuffer('awakening_thunder', 0.65, 0.02, 1.0);
    }
  }

  playPropShatter(): void {
    this.playBuffer('prop_shatter', 0.52, 0.12);
  }

  playKO(): void {
    this.playBuffer('ko_drop', 0.82, 0.03);
  }

  playVictory(won: boolean): void {
    this.playBuffer(won ? 'victory_fanfare' : 'defeat_sting', 0.55, 0);
  }

  playUiMove(): void {
    this.playBuffer('ui_move', 0.38, 0.05);
  }

  playUiClick(): void {
    this.playBuffer('ui_confirm', 0.46, 0.04);
  }
}

export const soundEngine = new SoundEngine();
