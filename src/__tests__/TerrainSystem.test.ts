import { describe, it, expect } from 'vitest';
import { getBiomeAt, getTerrainHeight, getTerrainNormal, TerrainSystem } from '../world/TerrainSystem';
import { WATER_LEVEL } from '../types';

describe('TerrainSystem', () => {
  it('produces finite heights and normalized normals across Pollen Valley', () => {
    for (let x = -110; x <= 110; x += 22) {
      for (let z = -110; z <= 110; z += 22) {
        const h = getTerrainHeight(x, z);
        const n = getTerrainNormal(x, z);
        expect(Number.isFinite(h)).toBe(true);
        expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 3);
        expect(n.y).toBeGreaterThan(0);
      }
    }
  });

  it('carves the Koi Pond basin below water level and elevates Observatory Ridge', () => {
    expect(getTerrainHeight(-44, 34)).toBeLessThan(WATER_LEVEL - 0.5);
    expect(getTerrainHeight(40, -52)).toBeGreaterThan(10.0);
  });

  it('classifies all key Pollen Valley biomes accurately', () => {
    expect(getBiomeAt(0, -2)).toBe('pavilion');
    expect(getBiomeAt(0, 34)).toBe('meadow');
    expect(getBiomeAt(50, 14)).toBe('skatepark');
    expect(getBiomeAt(-44, 34)).toBe('pond');
    expect(getBiomeAt(-46, -26)).toBe('greenhouse');
    expect(getBiomeAt(40, -52)).toBe('observatory');
    expect(getBiomeAt(64, 62)).toBe('cove');
  });

  it('enforces low crouch-only archway collisions while allowing crouched ducks through', () => {
    const terrain = new TerrainSystem(1);
    terrain.addCollider({
      id: 'test_arch',
      minX: -1,
      maxX: 1,
      minZ: -1,
      maxZ: 1,
      baseY: 3.85,
      topY: 5.0,
      getTopY: () => 5.0,
      getNormal: () => ({ x: 0, y: 1, z: 0 }),
      surfaceType: 'stone',
      overheadArch: true,
    });

    const standingPos = { x: 0, y: 3.0, z: 0.9 };
    const blocked = terrain.resolveHorizontalCollisions(standingPos, 0.34, 1.0);
    expect(blocked).toBe(true);

    const crouchPos = { x: 0, y: 3.0, z: 0.9 };
    const passed = terrain.resolveHorizontalCollisions(crouchPos, 0.34, 0.56);
    expect(passed).toBe(false);
  });
});
