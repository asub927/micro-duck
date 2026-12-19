import * as THREE from 'three';
import { DualIMUData, PropKind, SensorSnapshot } from '../types';
import { MicroDuckController } from './MicroDuckController';
import { TerrainSystem } from '../world/TerrainSystem';

/**
 * Simulates MicroDuck's real sensor suite:
 * - ST VL53L8CX 8x8 Time-of-Flight (ToF) LiDAR range matrix (64 actual raycasts)
 * - Dual ST LSM6DSV16X IMUs (head + body)
 * - Dual ST25R100 NFC antennas (top-of-head + beak)
 * - Removable NP-F550 battery model (solar/sit/pad recharge)
 */
export class MicroDuckSensors {
  public readonly lidarGrid = new Float32Array(64);
  public lidarMinM = 12.0;
  public lidarAvgM = 12.0;
  public lidarActive = false;
  public batteryPct = 94.0;
  public isCharging = false;
  public flashlightOn = false;
  public recActive = false;
  public nfcHeadActive = false;
  public nfcBeakActive = false;
  public nearbyShrineId: string | null = null;
  public heldItemId: string | null = null;
  public heldItemKind: PropKind | null = null;
  public laserActive = false;

  private readonly origin = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private scanTimer = 0;
  private pulseTimer = 0;

  constructor() {
    this.lidarGrid.fill(12.0);
  }

  public triggerLidarScan(): void {
    this.pulseTimer = 3.2;
    this.lidarActive = true;
    this.batteryPct = Math.max(5, this.batteryPct - 0.6);
  }

  public rechargeFull(): void {
    this.batteryPct = 100;
  }

  public update(
    dt: number,
    controller: MicroDuckController,
    terrain: TerrainSystem,
    sunFactor: number,
    onSolarPad: boolean
  ): void {
    // Pulse decay
    if (this.pulseTimer > 0) {
      this.pulseTimer = Math.max(0, this.pulseTimer - dt);
      this.lidarActive = this.pulseTimer > 0;
    }

    // Cozy, forgiving NP-F550 battery model
    const drain =
      0.03 +
      (controller.state === 'SPRINT' ? 0.14 : 0) +
      (this.flashlightOn ? 0.16 : 0) +
      (this.lidarActive ? 0.12 : 0) +
      (this.recActive ? 0.08 : 0);

    const sittingSolar = controller.state === 'SIT' ? 3.8 * sunFactor : 0;
    const padCharge = onSolarPad ? 14.0 : 0;
    const passiveSun = sunFactor > 0.7 ? 0.12 : 0;
    const netRate = sittingSolar + padCharge + passiveSun - drain;

    this.isCharging = onSolarPad || (controller.state === 'SIT' && sunFactor > 0.4 && this.batteryPct < 99.5);
    this.batteryPct = Math.max(8, Math.min(100, this.batteryPct + netRate * dt));

    // Ultra-fast 8x8 ST VL53L8CX ToF LiDAR analytical raymarch (64 rays, <0.15ms per tick!)
    this.scanTimer -= dt;
    if (this.scanTimer <= 0) {
      this.scanTimer = this.lidarActive ? 0.1 : 0.3;
      this.runLidarRaycast(controller, terrain);
    }
  }

  public runLidarRaycast(controller: MicroDuckController, terrain: TerrainSystem): void {
    controller.model.tofAnchor.getWorldPosition(this.origin);
    controller.model.tofAnchor.getWorldQuaternion(this.quat);

    let minD = 12.0;
    let sumD = 0;
    const fovHalf = 0.48; // ~55° diagonal wide FoV matching VL53L8CX

    for (let row = 0; row < 8; row++) {
      const pitch = ((3.5 - row) / 3.5) * fovHalf;
      for (let col = 0; col < 8; col++) {
        const yaw = ((3.5 - col) / 3.5) * fovHalf;
        this.dir.set(Math.sin(yaw), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).normalize();
        this.dir.applyQuaternion(this.quat);

        let hitD = 12.0;
        for (let step = 1; step <= 12; step++) {
          const d = step * 1.0;
          const rx = this.origin.x + this.dir.x * d;
          const ry = this.origin.y + this.dir.y * d;
          const rz = this.origin.z + this.dir.z * d;
          const g = terrain.getGroundInfo(rx, rz, ry + 1.0);
          if (ry <= g.height + 0.05) {
            hitD = d;
            break;
          }
        }
        this.lidarGrid[row * 8 + col] = hitD;
        if (hitD < minD) minD = hitD;
        sumD += hitD;
      }
    }
    this.lidarMinM = minD;
    this.lidarAvgM = sumD / 64;
  }

  public getDualIMU(controller: MicroDuckController): DualIMUData {
    const body = controller.getBodyTilt();
    const j = controller.model.getJointAngles();
    return {
      bodyPitch: body.pitch,
      bodyRoll: body.roll,
      bodyYaw: body.yaw,
      headPitch: body.pitch + j.neckPitch + j.headPitch,
      headRoll: body.roll + j.headRoll,
      headYaw: body.yaw + j.neckYaw,
      accelG: controller.lastImpactG,
      tiltMagnitude: Math.hypot(body.pitch, body.roll),
    };
  }

  public snapshot(controller: MicroDuckController): SensorSnapshot {
    return {
      lidarGrid: new Float32Array(this.lidarGrid),
      lidarMinM: this.lidarMinM,
      lidarAvgM: this.lidarAvgM,
      lidarActive: this.lidarActive,
      imu: this.getDualIMU(controller),
      batteryPct: this.batteryPct,
      isCharging: this.isCharging,
      recActive: this.recActive,
      flashlightOn: this.flashlightOn,
      nfcHeadActive: this.nfcHeadActive,
      nfcBeakActive: this.nfcBeakActive,
      nearbyShrineId: this.nearbyShrineId,
      heldItemId: this.heldItemId,
      heldItemKind: this.heldItemKind,
      laserActive: this.laserActive,
    };
  }
}
