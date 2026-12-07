import { FIGHTERS, cloneStyle } from './fighters';
import type { DojoFighterRecord, DojoProfile, FighterId, ParametricStyle } from './types';

const STORAGE_KEY = 'dabbz_dojo_profile_v1';

function defaultRecord(): DojoFighterRecord {
  return {
    wins: 0,
    matches: 0,
    totalMasteryXp: 0,
    highestCombo: 0,
    beamClashesWon: 0,
    rank: 1,
  };
}

function createDefaultProfile(): DojoProfile {
  return {
    records: {
      kairo: defaultRecord(),
      vexor: defaultRecord(),
      zelos: defaultRecord(),
      kryos: defaultRecord(),
    },
    customStyles: {},
  };
}

export function computeDojoRank(totalMasteryXp: number): number {
  return Math.min(99, 1 + Math.floor(totalMasteryXp / 450));
}

export function loadDojoProfile(): DojoProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<DojoProfile>;
    const base = createDefaultProfile();
    if (parsed.records) {
      for (const id of Object.keys(base.records) as FighterId[]) {
        if (parsed.records[id]) {
          base.records[id] = { ...defaultRecord(), ...parsed.records[id] };
        }
      }
    }
    if (parsed.customStyles) {
      base.customStyles = parsed.customStyles;
    }
    return base;
  } catch {
    return createDefaultProfile();
  }
}

export function saveDojoProfile(profile: DojoProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota failures
  }
}

export function getActiveFighterStyle(profile: DojoProfile, id: FighterId): ParametricStyle {
  const saved = profile.customStyles[id];
  if (saved) {
    return cloneStyle(saved);
  }
  return cloneStyle(FIGHTERS[id].defaultStyle);
}

export function setActiveFighterStyle(
  profile: DojoProfile,
  id: FighterId,
  style: ParametricStyle
): DojoProfile {
  profile.customStyles[id] = cloneStyle(style);
  saveDojoProfile(profile);
  return profile;
}

export function resetFighterStyle(profile: DojoProfile, id: FighterId): ParametricStyle {
  delete profile.customStyles[id];
  saveDojoProfile(profile);
  return cloneStyle(FIGHTERS[id].defaultStyle);
}

export function recordMatchResult(
  profile: DojoProfile,
  id: FighterId,
  won: boolean,
  masteryEarned: number,
  maxCombo: number,
  beamClashesWon: number
): DojoFighterRecord {
  const rec = profile.records[id];
  rec.matches += 1;
  if (won) rec.wins += 1;
  rec.totalMasteryXp += Math.round(masteryEarned);
  if (maxCombo > rec.highestCombo) rec.highestCombo = maxCombo;
  rec.beamClashesWon += beamClashesWon;
  rec.rank = computeDojoRank(rec.totalMasteryXp);
  saveDojoProfile(profile);
  return rec;
}
