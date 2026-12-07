import { FIGHTERS } from '../data/fighters';
import type { FighterHudSnapshot, MatchHudState } from '../data/types';
import type { AbilityUnlockEvent } from '../game/FighterActor';

export class BattleHUD {
  private root: HTMLElement;
  private bannerEl: HTMLElement;
  private clashOverlay: HTMLElement;
  private clashBarP1: HTMLElement;
  private clashTimerEl: HTMLElement;
  private timerEl: HTMLElement;
  private modeBadgeEl: HTMLElement;
  private trainingBar: HTMLElement;
  private bannerTimeout: number | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.bannerEl = root.querySelector('#unlock-banner') as HTMLElement;
    this.clashOverlay = root.querySelector('#beam-clash-overlay') as HTMLElement;
    this.clashBarP1 = root.querySelector('#clash-fill-p1') as HTMLElement;
    this.clashTimerEl = root.querySelector('#clash-timer') as HTMLElement;
    this.timerEl = root.querySelector('#hud-timer') as HTMLElement;
    this.modeBadgeEl = root.querySelector('#hud-mode-badge') as HTMLElement;
    this.trainingBar = root.querySelector('#training-toolbar') as HTMLElement;
  }

  show(): void {
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.root.classList.add('hidden');
  }

  update(state: MatchHudState): void {
    this.timerEl.textContent =
      state.mode === 'training' ? '∞' : String(state.timer).padStart(2, '0');
    this.modeBadgeEl.textContent =
      state.mode === 'arcade'
        ? `ARCADE STAGE ${state.arcadeStage + 1}/3`
        : state.mode === 'versus2p'
          ? '2P LOCAL VERSUS'
          : state.mode === 'training'
            ? 'TRAINING LAB'
            : 'Z-ESCALATION';

    this.trainingBar.classList.toggle('hidden', state.mode !== 'training');

    this.updateSide(1, state.p1, state.mode === 'versus2p');
    this.updateSide(2, state.p2, state.mode === 'versus2p');

    // Beam Clash Meter!
    if (state.clash.active) {
      this.clashOverlay.classList.remove('hidden');
      const pct = Math.round(((state.clash.balance + 1) * 0.5) * 100);
      this.clashBarP1.style.width = `${pct}%`;
      this.clashBarP1.style.background = state.clash.p1Color;
      const parent = this.clashBarP1.parentElement as HTMLElement;
      parent.style.background = state.clash.p2Color;
      this.clashTimerEl.textContent = `${state.clash.timeLeft.toFixed(1)}s`;
    } else {
      this.clashOverlay.classList.add('hidden');
    }
  }

  private updateSide(slot: 1 | 2, snap: FighterHudSnapshot, is2P: boolean): void {
    const prefix = slot === 1 ? 'p1' : 'p2';
    const fighter = FIGHTERS[snap.id];

    const nameEl = this.root.querySelector(`#${prefix}-name`) as HTMLElement;
    const plEl = this.root.querySelector(`#${prefix}-pl`) as HTMLElement;
    const hpFill = this.root.querySelector(`#${prefix}-hp-fill`) as HTMLElement;
    const hpText = this.root.querySelector(`#${prefix}-hp-text`) as HTMLElement;
    const kiFill = this.root.querySelector(`#${prefix}-ki-fill`) as HTMLElement;
    const xpFill = this.root.querySelector(`#${prefix}-xp-fill`) as HTMLElement;
    const xpLabel = this.root.querySelector(`#${prefix}-xp-label`) as HTMLElement;
    const comboEl = this.root.querySelector(`#${prefix}-combo`) as HTMLElement;
    const formBadge = this.root.querySelector(`#${prefix}-form-badge`) as HTMLElement;

    nameEl.textContent = snap.name;
    plEl.textContent = `PL ${snap.powerLevel.toLocaleString()}`;

    const hpPct = Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100));
    hpFill.style.width = `${hpPct}%`;
    hpFill.dataset.low = hpPct < 26 ? 'true' : 'false';
    hpText.textContent = `${snap.hp} / ${snap.maxHp}`;

    const kiPct = Math.max(0, Math.min(100, (snap.ki / snap.maxKi) * 100));
    kiFill.style.width = `${kiPct}%`;

    // Mastery XP bar toward next ability unlock!
    if (snap.nextUnlockXp !== null) {
      const prevThreshold = snap.unlockedTier === 0 ? 0 : fighter.abilities[snap.unlockedTier - 1].unlockXp;
      const span = Math.max(1, snap.nextUnlockXp - prevThreshold);
      const prog = Math.max(0, Math.min(100, ((snap.masteryXp - prevThreshold) / span) * 100));
      xpFill.style.width = `${prog}%`;
      xpLabel.textContent = `NEXT ABILITY: ${snap.masteryXp} / ${snap.nextUnlockXp} XP`;
    } else {
      xpFill.style.width = '100%';
      xpLabel.textContent = `MAX MASTERY · ${snap.awakeningTitle}`;
    }

    formBadge.textContent = snap.awakened ? snap.awakeningTitle : `LV ${snap.unlockedTier} / 3`;
    formBadge.classList.toggle('is-awakened', snap.awakened);

    if (snap.comboCount >= 2) {
      comboEl.textContent = `${snap.comboCount} HIT COMBO`;
      comboEl.classList.remove('hidden');
    } else {
      comboEl.classList.add('hidden');
    }

    // Update the 3 Progressively Unlockable Ability Cards!
    const dock = this.root.querySelector(`#${prefix}-abilities`) as HTMLElement;
    const cards = dock.querySelectorAll<HTMLElement>('.ability-card');

    fighter.abilities.forEach((ab, idx) => {
      const card = cards[idx];
      if (!card) return;
      const unlocked = snap.unlockedTier >= idx + 1;
      const cd = snap.abilityCooldowns[idx];
      const maxCd = snap.abilityMaxCooldowns[idx];
      const hasKi = snap.ki >= ab.kiCost;
      const ready = unlocked && cd <= 0.05 && hasKi;

      card.classList.toggle('is-locked', !unlocked);
      card.classList.toggle('is-unlocked', unlocked);
      card.classList.toggle('is-ready', ready);
      card.classList.toggle('is-ultimate', Boolean(ab.isUltimate));

      const tierEl = card.querySelector('.ab-tier') as HTMLElement;
      const titleEl = card.querySelector('.ab-name') as HTMLElement;
      const metaEl = card.querySelector('.ab-meta') as HTMLElement;
      const keyEl = card.querySelector('.ab-key') as HTMLElement;
      const barEl = card.querySelector('.ab-progress') as HTMLElement;

      tierEl.textContent = unlocked ? `TIER ${ab.tierLabel}` : `LOCK · ${ab.unlockXp}`;
      titleEl.textContent = ab.shortName;
      keyEl.textContent = slot === 1 ? ab.keyHintP1 : is2P ? `N${idx + 4}` : 'AI';

      if (!unlocked) {
        const pct = Math.max(0, Math.min(100, (snap.masteryXp / ab.unlockXp) * 100));
        barEl.style.width = `${pct}%`;
        barEl.style.background = '#DA3A00';
        metaEl.textContent = `${Math.min(snap.masteryXp, ab.unlockXp)} / ${ab.unlockXp} XP`;
      } else if (cd > 0.05) {
        const cdPct = Math.max(0, Math.min(100, (1 - cd / maxCd) * 100));
        barEl.style.width = `${cdPct}%`;
        barEl.style.background = '#64748B';
        metaEl.textContent = `CD ${cd.toFixed(1)}s`;
      } else {
        barEl.style.width = '100%';
        barEl.style.background = hasKi ? ab.accentColor : '#52525B';
        metaEl.textContent = hasKi ? `READY · ${ab.kiCost} KI` : `NEED ${ab.kiCost} KI`;
      }
    });
  }

  showUnlockBanner(ev: AbilityUnlockEvent): void {
    const kicker = this.bannerEl.querySelector('#unlock-kicker') as HTMLElement;
    const title = this.bannerEl.querySelector('#unlock-title') as HTMLElement;
    const sub = this.bannerEl.querySelector('#unlock-sub') as HTMLElement;

    const sideLabel = ev.slot === 1 ? 'P1' : 'P2';
    if (ev.tier === 3) {
      kicker.textContent = `${sideLabel} · ${ev.fighterName} AWAKENING`;
      title.textContent = `${ev.awakeningTitle ?? 'ULTIMATE'} UNLOCKED`;
      sub.textContent = `Ability III Ready: ${ev.ability.name} [${ev.slot === 1 ? ev.ability.keyHintP1 : 'ULT'}]`;
      this.bannerEl.classList.add('is-awakening');
    } else {
      kicker.textContent = `${sideLabel} · ${ev.fighterName} TIER ${ev.ability.tierLabel} UNLOCKED`;
      title.textContent = ev.ability.name.toUpperCase();
      sub.textContent = ev.ability.description;
      this.bannerEl.classList.remove('is-awakening');
    }

    this.bannerEl.classList.remove('hidden');
    this.bannerEl.classList.remove('pop-in');
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('pop-in');

    if (this.bannerTimeout !== null) {
      window.clearTimeout(this.bannerTimeout);
    }
    this.bannerTimeout = window.setTimeout(() => {
      this.bannerEl.classList.add('hidden');
    }, 2400);
  }
}
