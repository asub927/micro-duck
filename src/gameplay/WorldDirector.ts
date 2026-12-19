import * as THREE from 'three';
import { LandmarksBuilder, PlanterNode, ShrineNode } from '../world/LandmarksBuilder';
import { PhysicsObjects } from '../world/PhysicsObjects';
import { BiomeId, SaveData, WorldProgressSnapshot } from '../types';

export interface DirectorCallbacks {
  onToast: (tag: string, message: string, tone?: 'orange' | 'cyan' | 'gold' | 'green') => void;
  onShrineScanned: (shrine: ShrineNode) => void;
  onGoalScored: (totalGoals: number) => void;
  onChimeRung: (freqHz: number, allRung: boolean) => void;
  onPlanterBloomed: (planter: PlanterNode) => void;
  onSkateGate: (idx: number, total: number, finished: boolean, timeSec: number) => void;
}

export class WorldDirector {
  public readonly scannedShrines = new Set<string>();
  public readonly plantedPlanters = new Set<string>();
  public readonly rungChimes = new Set<string>();
  public readonly visitedBiomes = new Set<BiomeId>();
  public soccerGoals = 0;
  public bestSkateTimeSec: number | null = null;
  public skateTrialActive = false;
  public skateGateIndex = 0;
  public skateTrialTimeSec = 0;
  public harmonyUnlocked = false;

  private readonly landmarks: LandmarksBuilder;
  private readonly props: PhysicsObjects;
  private readonly callbacks: DirectorCallbacks;
  private readonly confettiPool: {
    points: THREE.Points;
    vels: Float32Array;
    timer: number;
  };
  private goalCooldown = 0;

  constructor(
    scene: THREE.Scene,
    landmarks: LandmarksBuilder,
    props: PhysicsObjects,
    initialSave: SaveData,
    callbacks: DirectorCallbacks
  ) {
    this.landmarks = landmarks;
    this.props = props;
    this.callbacks = callbacks;

    // Restore persisted progress
    initialSave.scannedShrines.forEach((id) => {
      this.scannedShrines.add(id);
      const s = landmarks.shrines.find((x) => x.id === id);
      if (s) landmarks.markShrineScanned(s);
    });
    initialSave.plantedPlanters.forEach((id) => {
      this.plantedPlanters.add(id);
      const p = landmarks.planters.find((x) => x.id === id);
      if (p) {
        p.planted = true;
        p.bloomProgress = 1;
        p.bloomGroup.scale.setScalar(1);
      }
    });
    initialSave.rungChimes.forEach((id) => {
      this.rungChimes.add(id);
      const c = landmarks.chimes.find((x) => x.id === id);
      if (c) c.rung = true;
    });
    initialSave.visitedBiomes.forEach((b) => this.visitedBiomes.add(b));
    this.soccerGoals = initialSave.soccerGoals;
    this.bestSkateTimeSec = initialSave.bestSkateTimeSec;
    this.harmonyUnlocked = initialSave.harmonyUnlocked;

    // Reusable confetti particle burst for goals, shrines & skate finishes!
    const count = 80;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const vels = new Float32Array(count * 3);
    const palette = [0xff6b2b, 0xf7cf2c, 0x24d0d9, 0x62f5a8, 0xff9ec2];
    const tmp = new THREE.Color();
    for (let i = 0; i < count; i++) {
      tmp.setHex(palette[i % palette.length]);
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.34,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    scene.add(points);
    this.confettiPool = { points, vels, timer: 0 };
  }

  public burstConfetti(origin: THREE.Vector3): void {
    const pos = this.confettiPool.points.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < 80; i++) {
      pos.setXYZ(i, origin.x, origin.y + 0.6, origin.z);
      const a = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 5.2;
      this.confettiPool.vels[i * 3] = Math.cos(a) * spd;
      this.confettiPool.vels[i * 3 + 1] = 4.5 + Math.random() * 5.5;
      this.confettiPool.vels[i * 3 + 2] = Math.sin(a) * spd;
    }
    pos.needsUpdate = true;
    this.confettiPool.timer = 2.1;
  }

  public findNearbyShrine(pos: THREE.Vector3, maxDist = 2.8): ShrineNode | null {
    for (const s of this.landmarks.shrines) {
      if (pos.distanceTo(s.position) <= maxDist) return s;
    }
    return null;
  }

  public findNearbyPlanter(pos: THREE.Vector3, maxDist = 2.8): PlanterNode | null {
    for (const p of this.landmarks.planters) {
      if (!p.planted && pos.distanceTo(p.position) <= maxDist) return p;
    }
    return null;
  }

  public tryScanShrine(pos: THREE.Vector3, hasRelic: boolean): ShrineNode | null {
    const s = this.findNearbyShrine(pos, 3.6);
    if (!s || s.scanned) return null;
    if (s.requiresRelic && !hasRelic) {
      this.callbacks.onToast('NFC', 'Bring an NFC Relic disc in your beak!', 'orange');
      return null;
    }
    this.scannedShrines.add(s.id);
    this.landmarks.markShrineScanned(s);
    this.burstConfetti(s.position);
    this.callbacks.onShrineScanned(s);

    const extra =
      s.unlockTarget === 'bridge_pond'
        ? ' • Koi Pond Bridge Raised!'
        : s.unlockTarget === 'bridge_cove'
          ? ' • Cove Pier Unlocked!'
          : s.unlockTarget === 'rainbow'
            ? ' • Greenhouse Rainbow Active!'
            : '';
    this.callbacks.onToast('NFC TAG', `${s.label}${extra}`, 'cyan');
    return s;
  }

  public plantSeed(planter: PlanterNode): void {
    if (planter.planted) return;
    planter.planted = true;
    this.plantedPlanters.add(planter.id);
    this.burstConfetti(planter.position);
    this.callbacks.onPlanterBloomed(planter);
    this.callbacks.onToast('SPROUT', `Golden flower planted (${this.plantedPlanters.size}/6)`, 'green');
  }

  public ringChimesNear(origin: THREE.Vector3, radius: number, strength: number): void {
    for (const c of this.landmarks.chimes) {
      if (origin.distanceTo(c.position) <= radius) {
        c.swingVel += strength * (Math.random() > 0.5 ? 1 : -1);
        c.rung = true;
        this.rungChimes.add(c.id);
        const allRung = this.rungChimes.size >= this.landmarks.chimes.length;
        if (allRung && !this.harmonyUnlocked) {
          this.harmonyUnlocked = true;
          this.burstConfetti(this.landmarks.anchors.observatoryCenter);
          this.callbacks.onToast('HARMONY', 'All 5 brass chimes resonate across Pollen Valley!', 'gold');
        }
        this.callbacks.onChimeRung(c.freqHz, allRung);
      }
    }
  }

  public update(dt: number, duckPos: THREE.Vector3, skatesOn: boolean, currentBiome: BiomeId): void {
    this.goalCooldown = Math.max(0, this.goalCooldown - dt);
    this.visitedBiomes.add(currentBiome);

    // Update confetti burst particles
    if (this.confettiPool.timer > 0) {
      this.confettiPool.timer = Math.max(0, this.confettiPool.timer - dt);
      const mat = this.confettiPool.points.material as THREE.PointsMaterial;
      mat.opacity = Math.min(1, this.confettiPool.timer);
      const pos = this.confettiPool.points.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < 80; i++) {
        this.confettiPool.vels[i * 3 + 1] -= 13.5 * dt;
        pos.setXYZ(
          i,
          pos.getX(i) + this.confettiPool.vels[i * 3] * dt,
          pos.getY(i) + this.confettiPool.vels[i * 3 + 1] * dt,
          pos.getZ(i) + this.confettiPool.vels[i * 3 + 2] * dt
        );
      }
      pos.needsUpdate = true;
    }

    // Meadow Duck-Soccer Goal Detection
    if (this.goalCooldown <= 0) {
      for (const p of this.props.props) {
        if (p.kind !== 'ball') continue;
        for (const g of this.landmarks.goals) {
          const bp = p.mesh.position;
          if (
            bp.x >= g.minX &&
            bp.x <= g.maxX &&
            bp.z >= g.minZ &&
            bp.z <= g.maxZ &&
            bp.y <= g.maxY
          ) {
            this.soccerGoals++;
            this.goalCooldown = 2.5;
            g.beaconMat.emissiveIntensity = 3.0;
            setTimeout(() => {
              g.beaconMat.emissiveIntensity = 0.4;
            }, 900);
            this.burstConfetti(bp.clone());
            // Reset ball nicely to kickoff spot
            p.mesh.position.set(0, 2.8, 34);
            p.velocity.set(0, 1.5, 0);
            this.callbacks.onGoalScored(this.soccerGoals);
            this.callbacks.onToast('GOAL!', `MicroDuck Soccer Goal #${this.soccerGoals}!`, 'orange');
            break;
          }
        }
      }
    }

    // Boardwalk 8-Gate Skate Time-Trial
    if (this.skateTrialActive) {
      this.skateTrialTimeSec += dt;
    }
    const gates = this.landmarks.skateGates;
    if (gates.length > 0 && skatesOn) {
      const targetGate = gates[this.skateGateIndex];
      if (duckPos.distanceTo(targetGate.position) < 2.8) {
        if (!this.skateTrialActive && this.skateGateIndex === 0) {
          this.skateTrialActive = true;
          this.skateTrialTimeSec = 0;
          this.callbacks.onToast('SKATE TRIAL', '8-Gate Boardwalk run started!', 'gold');
        }
        targetGate.passed = true;
        (targetGate.ringMesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x62f5a8);
        const finished = this.skateGateIndex === gates.length - 1;
        this.callbacks.onSkateGate(this.skateGateIndex + 1, gates.length, finished, this.skateTrialTimeSec);
        if (finished) {
          const finalT = this.skateTrialTimeSec;
          const isBest = this.bestSkateTimeSec === null || finalT < this.bestSkateTimeSec;
          if (isBest) this.bestSkateTimeSec = finalT;
          this.skateTrialActive = false;
          this.skateGateIndex = 0;
          gates.forEach((gt, i) => {
            gt.passed = false;
            (gt.ringMesh.material as THREE.MeshStandardMaterial).emissive.setHex(
              i === 0 ? 0xffa800 : 0x0ca4b8
            );
          });
          this.burstConfetti(duckPos.clone());
          this.callbacks.onToast(
            'FINISH!',
            `Boardwalk Trial: ${finalT.toFixed(1)}s${isBest ? ' (New Best!)' : ''}`,
            'gold'
          );
        } else {
          this.skateGateIndex++;
        }
      }
    }
  }

  public getProgress(promptsDone: number, promptsTotal: number): WorldProgressSnapshot {
    return {
      shrinesScanned: this.scannedShrines.size,
      shrinesTotal: this.landmarks.shrines.length,
      plantersPlanted: this.plantedPlanters.size,
      plantersTotal: this.landmarks.planters.length,
      chimesRung: this.rungChimes.size,
      chimesTotal: this.landmarks.chimes.length,
      soccerGoals: this.soccerGoals,
      skateTrialActive: this.skateTrialActive,
      skateGateIndex: this.skateGateIndex,
      skateGatesTotal: this.landmarks.skateGates.length,
      skateTrialTimeSec: this.skateTrialTimeSec,
      bestSkateTimeSec: this.bestSkateTimeSec,
      polaroidPromptsDone: promptsDone,
      polaroidPromptsTotal: promptsTotal,
      visitedBiomes: Array.from(this.visitedBiomes),
      harmonyUnlocked: this.harmonyUnlocked,
    };
  }
}
