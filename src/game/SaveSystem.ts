import { SaveData } from '../types';

const STORAGE_KEY = 'microduck_pollen_valley_v1';

export function createDefaultSave(): SaveData {
  return {
    colorway: 'cream',
    scannedShrines: [],
    plantedPlanters: [],
    rungChimes: [],
    soccerGoals: 0,
    bestSkateTimeSec: null,
    polaroids: [],
    completedPrompts: [],
    visitedBiomes: ['pavilion'],
    harmonyUnlocked: false,
  };
}

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...createDefaultSave(),
      ...parsed,
      scannedShrines: Array.isArray(parsed.scannedShrines) ? parsed.scannedShrines : [],
      plantedPlanters: Array.isArray(parsed.plantedPlanters) ? parsed.plantedPlanters : [],
      rungChimes: Array.isArray(parsed.rungChimes) ? parsed.rungChimes : [],
      polaroids: Array.isArray(parsed.polaroids) ? parsed.polaroids : [],
      completedPrompts: Array.isArray(parsed.completedPrompts) ? parsed.completedPrompts : [],
      visitedBiomes: Array.isArray(parsed.visitedBiomes) ? parsed.visitedBiomes : ['pavilion'],
    };
  } catch {
    return createDefaultSave();
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
