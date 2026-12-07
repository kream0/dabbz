import './styles/main.css';
import * as ex from 'excalibur';
import { soundEngine } from './audio/soundEngine';
import { ARENA_LIST } from './data/arenas';
import { FIGHTERS } from './data/fighters';
import {
  getActiveFighterStyle,
  loadDojoProfile,
  recordMatchResult,
} from './data/progression';
import type { MatchConfig } from './data/types';
import { BattleScene } from './game/BattleScene';
import { BattleHUD } from './ui/BattleHUD';
import { ForgeStudio } from './ui/ForgeStudio';
import { MenuController } from './ui/MenuController';

const profile = loadDojoProfile();

// Use Excalibur's native 2D Canvas Graphics Context for razor-sharp sprite stacking
// and zero per-frame WebGL texture-upload overhead across all GPUs/browsers.
ex.Flags.useCanvasGraphicsContext();

// Initialize Excalibur.js v1.0.1 Engine mounted onto #game-canvas
const engine = new ex.Engine({
  canvasElementId: 'game-canvas',
  width: 1280,
  height: 720,
  displayMode: ex.DisplayMode.Fixed,
  antialiasing: false,
  suppressPlayButton: true,
  backgroundColor: ex.Color.fromHex('#141416'),
});

const battleScene = new BattleScene();
engine.addScene('battle', battleScene);

const menuEl = document.getElementById('menu-screen')!;
const hudEl = document.getElementById('battle-hud')!;
const forgeEl = document.getElementById('forge-overlay')!;
const pauseModal = document.getElementById('pause-modal')!;
const victoryModal = document.getElementById('victory-modal')!;

const battleHud = new BattleHUD(hudEl);
let activeMatchConfig: MatchConfig | null = null;
let inBattle = false;

const menuController = new MenuController(
  menuEl,
  profile,
  (cfg) => startMatch(cfg),
  (fighterId) => {
    forgeStudio.open(fighterId);
  }
);

const forgeStudio = new ForgeStudio(
  forgeEl,
  profile,
  () => {
    menuController.refresh();
  },
  () => {
    menuController.refresh();
  }
);

function startMatch(cfg: MatchConfig): void {
  activeMatchConfig = cfg;
  inBattle = true;
  menuController.hide();
  pauseModal.classList.add('hidden');
  victoryModal.classList.add('hidden');
  battleHud.show();

  const p1Style = getActiveFighterStyle(profile, cfg.p1Id);
  const p2Style = getActiveFighterStyle(profile, cfg.p2Id);

  battleScene.configure(cfg, p1Style, p2Style, {
    onHudUpdate: (snap) => battleHud.update(snap),
    onAbilityUnlocked: (ev) => battleHud.showUnlockBanner(ev),
    onMatchEnd: (res) => handleMatchEnd(res),
  });

  void engine.goToScene('battle');
}

function handleMatchEnd(res: {
  winner: 1 | 2 | 0;
  p1Mastery: number;
  p1MaxCombo: number;
  p1ClashesWon: number;
  p2Mastery: number;
  config: MatchConfig;
}): void {
  const rec = recordMatchResult(
    profile,
    res.config.p1Id,
    res.winner === 1,
    res.p1Mastery,
    res.p1MaxCombo,
    res.p1ClashesWon
  );
  if (res.config.mode === 'versus2p') {
    recordMatchResult(profile, res.config.p2Id, res.winner === 2, res.p2Mastery, 0, 0);
  }

  const p1Name = FIGHTERS[res.config.p1Id].name;
  const p2Name = FIGHTERS[res.config.p2Id].name;

  const kicker = document.getElementById('victory-kicker')!;
  const headline = document.getElementById('victory-headline')!;
  const sub = document.getElementById('victory-sub')!;
  const nextBtn = document.getElementById('btn-victory-next') as HTMLButtonElement;

  const isArcadeNext =
    res.config.mode === 'arcade' &&
    res.winner === 1 &&
    (res.config.arcadeStage ?? 0) < 2;

  if (res.winner === 1) {
    kicker.textContent = isArcadeNext
      ? `ARCADE STAGE ${(res.config.arcadeStage ?? 0) + 1} CLEARED`
      : res.config.mode === 'arcade'
        ? 'TOURNAMENT CHAMPION!!'
        : 'VICTORY';
    headline.textContent = `${p1Name} TRIUMPHS`;
    sub.textContent = isArcadeNext
      ? 'Next challenger awaits in the Arcade Gauntlet!'
      : 'Mastery XP recorded to your persistent Dojo profile.';
  } else if (res.winner === 2) {
    kicker.textContent = 'DEFEAT';
    headline.textContent = `${p2Name} PREVAILS`;
    sub.textContent = 'Zenkai experience gained — power up and challenge again!';
  } else {
    kicker.textContent = 'TIME UP';
    headline.textContent = 'DOUBLE DRAW';
    sub.textContent = 'Both fighters matched power to the final second.';
  }

  document.getElementById('stat-xp')!.textContent = `+${Math.round(res.p1Mastery)} XP`;
  document.getElementById('stat-combo')!.textContent = `${res.p1MaxCombo} HITS`;
  document.getElementById('stat-clashes')!.textContent = `${res.p1ClashesWon} WON`;
  document.getElementById('stat-rank')!.textContent = `RANK ${rec.rank}`;

  nextBtn.textContent = isArcadeNext ? 'Next Challenger' : 'Rematch';
  nextBtn.onclick = () => {
    soundEngine.playAbilityUnlock(1);
    if (isArcadeNext && res.config.arcadeRoster) {
      const nextStage = (res.config.arcadeStage ?? 0) + 1;
      startMatch({
        ...res.config,
        arcadeStage: nextStage,
        p2Id: res.config.arcadeRoster[nextStage] ?? res.config.p2Id,
        arenaId: ARENA_LIST[nextStage % ARENA_LIST.length].id,
      });
    } else {
      startMatch(res.config);
    }
  };

  victoryModal.classList.remove('hidden');
}

function returnToMenu(): void {
  inBattle = false;
  battleScene.setPaused(true);
  pauseModal.classList.add('hidden');
  victoryModal.classList.add('hidden');
  battleHud.hide();
  menuController.show();
}

// Wire HUD & Modal controls
document.getElementById('hud-pause-btn')?.addEventListener('click', () => {
  if (!inBattle) return;
  soundEngine.playUiClick();
  battleScene.setPaused(true);
  pauseModal.classList.remove('hidden');
});

document.getElementById('btn-resume')?.addEventListener('click', () => {
  soundEngine.playUiClick();
  pauseModal.classList.add('hidden');
  battleScene.setPaused(false);
});

document.getElementById('btn-restart')?.addEventListener('click', () => {
  soundEngine.playUiClick();
  if (activeMatchConfig) startMatch(activeMatchConfig);
});

document.getElementById('btn-to-menu')?.addEventListener('click', () => {
  soundEngine.playUiClick();
  returnToMenu();
});

document.getElementById('btn-victory-menu')?.addEventListener('click', () => {
  soundEngine.playUiClick();
  returnToMenu();
});

document.getElementById('btn-victory-forge')?.addEventListener('click', () => {
  soundEngine.playUiClick();
  returnToMenu();
  forgeStudio.open(activeMatchConfig?.p1Id ?? menuController.getSelectedP1());
});

// Training Lab helper buttons
document.getElementById('btn-train-unlock')?.addEventListener('click', (e) => {
  (e.currentTarget as HTMLButtonElement).blur();
  soundEngine.playAbilityUnlock(3);
  battleScene.unlockAllForPlayer(1);
  battleScene.unlockAllForPlayer(2);
});

document.getElementById('btn-train-refill')?.addEventListener('click', (e) => {
  (e.currentTarget as HTMLButtonElement).blur();
  soundEngine.playUiClick();
  battleScene.refillBoth();
});

// Sound Mute sync
function syncMuteButtons(): void {
  const muted = soundEngine.isMuted();
  const menuMute = document.getElementById('btn-menu-mute');
  const hudMute = document.getElementById('hud-mute-btn');
  if (menuMute) menuMute.textContent = muted ? 'Sound: OFF' : 'Sound: ON';
  if (hudMute) hudMute.textContent = muted ? 'MUTE' : 'SFX';
}

document.getElementById('btn-menu-mute')?.addEventListener('click', (e) => {
  (e.currentTarget as HTMLButtonElement).blur();
  soundEngine.toggleMute();
  syncMuteButtons();
});

document.getElementById('hud-mute-btn')?.addEventListener('click', (e) => {
  (e.currentTarget as HTMLButtonElement).blur();
  soundEngine.toggleMute();
  syncMuteButtons();
});

// ESC pauses/resumes during battle
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && inBattle && victoryModal.classList.contains('hidden')) {
    const isPaused = !pauseModal.classList.contains('hidden');
    if (isPaused) {
      pauseModal.classList.add('hidden');
      battleScene.setPaused(false);
    } else {
      battleScene.setPaused(true);
      pauseModal.classList.remove('hidden');
    }
  }
});

// Boot Excalibur.js Engine!
void engine.start();
