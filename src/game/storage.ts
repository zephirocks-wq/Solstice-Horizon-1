import type { SaveData } from './types';

const STORAGE_KEY = 'solstice_horizon_save_v1';

export const DEFAULT_SAVE: SaveData = {
  credits: 45000,
  xp: 0,
  selectedCar: 'apex_gtr',
  selectedPaint: 'sunset',
  timeOfDay: 'golden',
  bestSpeedTraps: {},
  bestDriftZones: {},
  bestRaceTime: null,
  smashedBoards: [],
  longestJump: 0,
};

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      credits: typeof parsed.credits === 'number' ? parsed.credits : DEFAULT_SAVE.credits,
      xp: typeof parsed.xp === 'number' ? parsed.xp : DEFAULT_SAVE.xp,
      selectedCar: parsed.selectedCar ?? DEFAULT_SAVE.selectedCar,
      selectedPaint: parsed.selectedPaint ?? DEFAULT_SAVE.selectedPaint,
      timeOfDay: parsed.timeOfDay ?? DEFAULT_SAVE.timeOfDay,
      bestSpeedTraps:
        parsed.bestSpeedTraps && typeof parsed.bestSpeedTraps === 'object'
          ? parsed.bestSpeedTraps
          : {},
      bestDriftZones:
        parsed.bestDriftZones && typeof parsed.bestDriftZones === 'object'
          ? parsed.bestDriftZones
          : {},
      bestRaceTime: typeof parsed.bestRaceTime === 'number' ? parsed.bestRaceTime : null,
      smashedBoards: Array.isArray(parsed.smashedBoards) ? parsed.smashedBoards : [],
      longestJump: typeof parsed.longestJump === 'number' ? parsed.longestJump : 0,
    };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota or storage restrictions silently
  }
}
