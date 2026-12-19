import { describe, it, expect } from 'vitest';
import { MicroDuckModel } from '../robot/MicroDuckModel';
import { MicroDuckController } from '../robot/MicroDuckController';
import { MicroDuckSensors } from '../robot/MicroDuckSensors';
import { TerrainSystem } from '../world/TerrainSystem';

describe('MicroDuckSensors', () => {
  it('outputs a 64-element 8x8 ToF LiDAR matrix and dual IMU snapshot', () => {
    const terrain = new TerrainSystem(1);
    const model = new MicroDuckModel('lavender');
    const ctrl = new MicroDuckController(model, terrain);
    const sensors = new MicroDuckSensors();

    const snap = sensors.snapshot(ctrl);
    expect(snap.lidarGrid.length).toBe(64);
    expect(Number.isFinite(snap.imu.bodyPitch)).toBe(true);
    expect(Number.isFinite(snap.imu.headRoll)).toBe(true);
  });

  it('recharges NP-F550 battery on the solar pad and clamps within [8, 100]', () => {
    const terrain = new TerrainSystem(1);
    const model = new MicroDuckModel('cream');
    const ctrl = new MicroDuckController(model, terrain);
    const sensors = new MicroDuckSensors();
    sensors.batteryPct = 40;

    sensors.update(1.0, ctrl, terrain, 1.0, true);
    expect(sensors.isCharging).toBe(true);
    expect(sensors.batteryPct).toBeGreaterThan(50);

    sensors.rechargeFull();
    expect(sensors.batteryPct).toBe(100);
  });
});
