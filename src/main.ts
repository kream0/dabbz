import './styles/main.css';
import * as ex from 'excalibur';
import { soundEngine } from './audio/soundEngine';
import { ARENA_LIST } from './data/arenas';
import {
  getActiveFighterStyle,
  loadDojoProfile,
  recordMatchResult,
} from './data/progression';
import type { FighterId, MatchConfig } from './data/types';
import { uiSprites } from './engine/uiSprites';
import { BattleScene } from './game/BattleScene';
import { ForgeScene } from './game/ForgeScene';
import { TitleSelectScene } from './game/TitleSelectScene';
import { touchController } from './game/TouchController';

const profile = loadDojoProfile();
uiSprites.preload();
soundEngine.preloadAllSfx();

// Native Excalibur Canvas2D context for crisp pixel sprite-stacking and locked 60 FPS
ex.Flags.useCanvasGraphicsContext();

const engine = new ex.Engine({
  canvasElementId: 'game-canvas',
  width: 1280,
  height: 720,
  displayMode: ex.DisplayMode.Fixed,
  antialiasing: false,
  suppressPlayButton: true,
  backgroundColor: ex.Color.fromHex('#0B0A14'),
});

touchController.init(engine.canvas);

const titleSelectScene = new TitleSelectScene();
const forgeScene = new ForgeScene();
const battleScene = new BattleScene();

engine.addScene('title', titleSelectScene);
engine.addScene('forge', forgeScene);
engine.addScene('battle', battleScene);

let activeMatchConfig: MatchConfig | null = null;

function openTitleOrSelect(phase: 'title' | 'select'): void {
  titleSelectScene.configure(
    profile,
    (cfg) => startMatch(cfg),
    (fighterId) => openForge(fighterId, phase),
    phase
  );
  void engine.goToScene('title');
}

function openForge(fighterId: FighterId, returnPhase: 'title' | 'select'): void {
  forgeScene.configure(profile, fighterId, () => {
    openTitleOrSelect(returnPhase);
  });
  void engine.goToScene('forge');
}

function startMatch(cfg: MatchConfig): void {
  activeMatchConfig = cfg;
  const p1Style = getActiveFighterStyle(profile, cfg.p1Id);
  const p2Style = getActiveFighterStyle(profile, cfg.p2Id);

  battleScene.configure(cfg, p1Style, p2Style, {
    onMatchEnd: (res) => {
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
      const isArcadeNext =
        res.config.mode === 'arcade' &&
        res.winner === 1 &&
        (res.config.arcadeStage ?? 0) < 2;
      return {
        winner: res.winner,
        p1Mastery: res.p1Mastery,
        p1MaxCombo: res.p1MaxCombo,
        p1ClashesWon: res.p1ClashesWon,
        record: rec,
        config: res.config,
        isArcadeNext,
      };
    },
    onRematch: () => {
      if (activeMatchConfig) startMatch(activeMatchConfig);
    },
    onNextArcade: () => {
      if (!activeMatchConfig || !activeMatchConfig.arcadeRoster) return;
      const nextStage = (activeMatchConfig.arcadeStage ?? 0) + 1;
      startMatch({
        ...activeMatchConfig,
        arcadeStage: nextStage,
        p2Id: activeMatchConfig.arcadeRoster[nextStage] ?? activeMatchConfig.p2Id,
        arenaId: ARENA_LIST[nextStage % ARENA_LIST.length].id,
      });
    },
    onReturnSelect: () => openTitleOrSelect('select'),
    onOpenForge: () => openForge(activeMatchConfig?.p1Id ?? 'kairo', 'select'),
  });

  void engine.goToScene('battle');
}

// Start directly in the pure-console Excalibur Title Scene!
titleSelectScene.configure(
  profile,
  (cfg) => startMatch(cfg),
  (fighterId) => openForge(fighterId, 'select'),
  'title'
);

void engine.start().then(() => {
  void engine.goToScene('title');
});
