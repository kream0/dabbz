export type FighterId = 'kairo' | 'vexor' | 'zelos' | 'kryos';
export type ArenaId = 'namek' | 'tournament' | 'hyperbolic';
export type GameMode = 'escalation' | 'arcade' | 'versus2p' | 'training';
export type AIDifficulty = 'rookie' | 'normal' | 'warrior' | 'elite' | 'demonic';

export type AbilitySlotIndex = 0 | 1 | 2;

export type AbilityKind =
  | 'ki_volley'
  | 'instant_strike'
  | 'kame_wave'
  | 'royal_barrage'
  | 'galick_breaker'
  | 'final_nova'
  | 'hellzone_orbs'
  | 'demon_slam'
  | 'spiral_cannon'
  | 'death_laser'
  | 'razor_saucer'
  | 'supernova_core';

export interface AbilityDef {
  slot: AbilitySlotIndex;
  id: AbilityKind;
  name: string;
  shortName: string;
  tierLabel: 'I' | 'II' | 'III';
  unlockXp: number; // 100, 280, 500
  kiCost: number;
  cooldown: number; // seconds
  damage: number;
  isBeam?: boolean;
  isUltimate?: boolean;
  accentColor: string;
  description: string;
  keyHintP1: string;
  keyHintP2: string;
}

export interface ParametricPalette {
  skin: string;
  hair: string;
  superHair: string;
  primary: string;
  secondary: string;
  accent: string;
  aura: string;
  superAura: string;
  outline: string;
}

export interface ParametricStyle {
  palette: ParametricPalette;
  shading: number; // 0..1 (Forge default 0.85)
  lightAngleDeg: number; // Forge default 150
  outlineThickness: number; // 0 | 1 | 2
  hairSpikeScale: number; // 0.6..1.6
  voxelScale: number; // 2..5
  showCape: boolean;
  showScouter: boolean;
  showHalo: boolean;
  showTail: boolean;
  battleDamaged: boolean;
}

export interface FighterStats {
  maxHp: number;
  maxKi: number;
  moveSpeed: number;
  flySpeed: number;
  meleePower: number;
  kiChargeRate: number;
  defense: number;
}

export interface FighterConfig {
  id: FighterId;
  name: string;
  title: string;
  archetype: string;
  tagline: string;
  awakeningTitle: string;
  stats: FighterStats;
  defaultStyle: ParametricStyle;
  abilities: [AbilityDef, AbilityDef, AbilityDef];
}

export type PropKind = 'ajisa_tree' | 'namek_spire' | 'dragon_pillar' | 'hourglass' | 'crystal_cluster';

export interface ArenaPropSpawn {
  kind: PropKind;
  x: number;
  yOffset: number; // offset from groundY
  scale: number;
  hp: number;
}

export interface ArenaConfig {
  id: ArenaId;
  name: string;
  subtitle: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sunColor: string;
  sunGlow: string;
  farHillColor: string;
  midHillColor: string;
  groundTop: string;
  groundTrim: string;
  groundDeep: string;
  ambientTint: string;
  props: ArenaPropSpawn[];
}

export type FighterPose =
  | 'idle'
  | 'run'
  | 'fly'
  | 'punch1'
  | 'punch2'
  | 'spin_kick'
  | 'heavy_smash'
  | 'guard'
  | 'charge'
  | 'beam_charge'
  | 'beam_fire'
  | 'hurt'
  | 'ko'
  | 'victory';

export interface FighterRenderState {
  pose: FighterPose;
  animTime: number;
  yaw: number; // radians, 0 = facing right, PI = facing left
  facing: 1 | -1;
  awakened: boolean; // Tier 3 transformation active!
  charging: boolean;
  guarding: boolean;
  hurtFlash: number; // 0..1
  superFlash: number; // 0..1
  squashX: number;
  squashY: number;
}

export interface MatchConfig {
  mode: GameMode;
  p1Id: FighterId;
  p2Id: FighterId;
  arenaId: ArenaId;
  difficulty: AIDifficulty;
  startUnlocked: boolean; // true in training or sandbox
  arcadeStage?: number; // 0, 1, 2
  arcadeRoster?: FighterId[];
}

export interface FighterHudSnapshot {
  id: FighterId;
  name: string;
  title: string;
  awakeningTitle: string;
  hp: number;
  maxHp: number;
  ki: number;
  maxKi: number;
  masteryXp: number;
  nextUnlockXp: number | null;
  unlockedTier: 0 | 1 | 2 | 3;
  awakened: boolean;
  comboCount: number;
  powerLevel: number;
  abilityCooldowns: [number, number, number];
  abilityMaxCooldowns: [number, number, number];
  abilityKiCosts: [number, number, number];
  accentColor: string;
}

export interface ClashSnapshot {
  active: boolean;
  balance: number; // -1 (P2 wins) to +1 (P1 wins), starts at 0
  timeLeft: number;
  p1Color: string;
  p2Color: string;
}

export interface MatchHudState {
  p1: FighterHudSnapshot;
  p2: FighterHudSnapshot;
  timer: number;
  roundOver: boolean;
  winner: 1 | 2 | 0 | null;
  clash: ClashSnapshot;
  mode: GameMode;
  arcadeStage: number;
}

export interface DojoFighterRecord {
  wins: number;
  matches: number;
  totalMasteryXp: number;
  highestCombo: number;
  beamClashesWon: number;
  rank: number;
}

export interface DojoProfile {
  records: Record<FighterId, DojoFighterRecord>;
  customStyles: Partial<Record<FighterId, ParametricStyle>>;
}
