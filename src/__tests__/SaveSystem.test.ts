import { describe, it, expect, beforeEach } from 'vitest';
import { createDefaultSave, loadSaveData, persistSaveData } from '../game/SaveSystem';

function installMemoryStorage(): void {
  const store = new Map<string, string>();
  const mock: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
  Object.defineProperty(window, 'localStorage', { value: mock, configurable: true });
}

describe('SaveSystem', () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  it('round-trips discoveries, colorway, and skate PB cleanly', () => {
    const s = createDefaultSave();
    s.colorway = 'lavender';
    s.scannedShrines.push('shrine_pavilion');
    s.soccerGoals = 3;
    s.bestSkateTimeSec = 14.2;
    persistSaveData(s);

    const loaded = loadSaveData();
    expect(loaded.colorway).toBe('lavender');
    expect(loaded.scannedShrines).toContain('shrine_pavilion');
    expect(loaded.soccerGoals).toBe(3);
    expect(loaded.bestSkateTimeSec).toBeCloseTo(14.2, 2);
  });
});
