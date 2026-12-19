import * as THREE from 'three';
import { GroundInfo, TerrainSystem } from '../world/TerrainSystem';
import { JointAngles, LocomotionState, SurfaceType, WATER_LEVEL } from '../types';
import { MicroDuckModel } from './MicroDuckModel';

export interface ControlInput {
  moveX: number; // -1..1 camera-relative right
  moveZ: number; // -1..1 camera-relative forward
  sprint: boolean;
  crouch: boolean;
  sit: boolean;
  jumpPressed: boolean;
  kickPressed: boolean;
  skateTogglePressed: boolean;
  quackPressed: boolean;
  cameraYaw: number;
  headLookYaw: number; // extra neck look in Duck-Eye mode
  headLookPitch: number;
  duckEyeMode: boolean;
}

export interface ControllerCallbacks {
  onFootstep?: (surface: SurfaceType, intensity: number) => void;
  onJump?: () => void;
  onKick?: (origin: THREE.Vector3, dir: THREE.Vector3) => void;
  onSkateToggle?: (on: boolean) => void;
  onQuack?: () => void;
  onStumble?: () => void;
  onRecovered?: () => void;
  onSplash?: (x: number, z: number, strength: number) => void;
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class MicroDuckController {
  public readonly model: MicroDuckModel;
  public readonly position = new THREE.Vector3(0, 4.7, 2.2);
  public readonly velocity = new THREE.Vector3();
  public heading = 0; // radians, 0 faces +Z
  public state: LocomotionState = 'IDLE';
  public skatesOn = false;
  public grounded = true;
  public currentGround: GroundInfo;
  public quackPulse = 0;
  public nfcPulse = 0;
  public lastImpactG = 1.0;

  private readonly terrain: TerrainSystem;
  private readonly callbacks: ControllerCallbacks;
  private gaitPhase = 0;
  private stepSign = 1;
  private stateTimer = 0;
  private kickFired = false;
  private lastSplashTime = 0;
  private elapsed = 0;
  private readonly smoothJoints: JointAngles = {
    lHipYaw: 0, lHipRoll: 0, lHipPitch: 0.52, lKneePitch: -1.08, lAnklePitch: 0.56,
    rHipYaw: 0, rHipRoll: 0, rHipPitch: 0.52, rKneePitch: -1.08, rAnklePitch: 0.56,
    neckPitch: 0.14, neckYaw: 0, headRoll: 0, headPitch: -0.10,
    beakJaw: 0,
  };
  private bodyTiltX = 0;
  private bodyTiltZ = 0;
  private bodyOffsetY = 0;

  constructor(model: MicroDuckModel, terrain: TerrainSystem, callbacks: ControllerCallbacks = {}) {
    this.model = model;
    this.terrain = terrain;
    this.callbacks = callbacks;
    this.currentGround = terrain.getGroundInfo(this.position.x, this.position.z, 20);
    this.position.y = this.currentGround.height;
    this.syncModelTransform();
  }

  public getDuckHeight(): number {
    if (this.state === 'CROUCH' || this.state === 'SIT') return 0.56;
    if (this.state === 'STUMBLE' || this.state === 'RECOVERING') return 0.45;
    return 1.0;
  }

  public getForwardVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  public triggerStumble(impulseDir?: THREE.Vector3): void {
    if (this.state === 'STUMBLE' || this.state === 'RECOVERING') return;
    this.state = 'STUMBLE';
    this.stateTimer = 0;
    this.lastImpactG = 2.6;
    if (impulseDir) {
      this.velocity.x = impulseDir.x * 3.0;
      this.velocity.z = impulseDir.z * 3.0;
    }
    this.callbacks.onStumble?.();
  }

  public toggleSkates(): boolean {
    this.skatesOn = !this.skatesOn;
    this.model.setSkatesVisible(this.skatesOn);
    if (this.skatesOn && this.state === 'SIT') this.state = 'IDLE';
    this.callbacks.onSkateToggle?.(this.skatesOn);
    return this.skatesOn;
  }

  public step(dt: number, input: ControlInput): void {
    this.elapsed += dt;
    this.stateTimer += dt;
    this.quackPulse = Math.max(0, this.quackPulse - dt * 2.2);
    this.nfcPulse = Math.max(0, this.nfcPulse - dt * 1.6);
    this.lastImpactG += (1.0 - this.lastImpactG) * Math.min(1, dt * 5);

    if (input.skateTogglePressed) {
      this.toggleSkates();
    }

    if (input.quackPressed) {
      this.quackPulse = 1.0;
      this.callbacks.onQuack?.();
    }

    // Immediate fall recovery trigger on Space if tumbled
    if (this.state === 'STUMBLE' && (input.jumpPressed || this.stateTimer > 0.72)) {
      this.state = 'RECOVERING';
      this.stateTimer = 0;
    }

    // Compute camera-relative desired movement vector
    const fwdX = -Math.sin(input.cameraYaw);
    const fwdZ = -Math.cos(input.cameraYaw);
    const rightX = Math.cos(input.cameraYaw);
    const rightZ = -Math.sin(input.cameraYaw);
    let desiredX = rightX * input.moveX + fwdX * input.moveZ;
    let desiredZ = rightZ * input.moveX + fwdZ * input.moveZ;
    const inputMag = Math.min(1, Math.hypot(desiredX, desiredZ));
    if (inputMag > 0.01) {
      const len = Math.hypot(desiredX, desiredZ) || 1;
      desiredX /= len;
      desiredZ /= len;
    }

    const ground = this.terrain.getGroundInfo(this.position.x, this.position.z, this.position.y);
    this.currentGround = ground;

    // Handle STUMBLE & autonomous RL get-up RECOVERY
    if (this.state === 'STUMBLE' || this.state === 'RECOVERING') {
      this.velocity.x *= Math.pow(0.84, dt * 50);
      this.velocity.z *= Math.pow(0.84, dt * 50);
      if (this.state === 'RECOVERING' && this.stateTimer > 1.25) {
        this.state = this.skatesOn ? 'SKATE' : 'IDLE';
        this.stateTimer = 0;
        this.callbacks.onRecovered?.();
      }
    } else if (this.state === 'KICK') {
      this.velocity.x *= Math.pow(0.86, dt * 50);
      this.velocity.z *= Math.pow(0.86, dt * 50);
      if (!this.kickFired && this.stateTimer >= 0.14) {
        this.kickFired = true;
        const dir = this.getForwardVector();
        const origin = this.position.clone().add(new THREE.Vector3(0, 0.35, 0)).addScaledVector(dir, 0.55);
        this.callbacks.onKick?.(origin, dir);
      }
      if (this.stateTimer >= 0.42) {
        this.state = this.skatesOn ? 'SKATE' : 'IDLE';
        this.stateTimer = 0;
      }
    } else {
      // Trigger Kick
      if (input.kickPressed && this.grounded) {
        this.state = 'KICK';
        this.stateTimer = 0;
        this.kickFired = false;
      } else if (input.sit && this.grounded && inputMag < 0.1 && !this.skatesOn) {
        this.state = 'SIT';
      } else if (this.skatesOn) {
        this.stepSkating(dt, desiredX, desiredZ, inputMag, input, ground);
      } else {
        this.stepWalking(dt, desiredX, desiredZ, inputMag, input, ground);
      }
    }

    // Gravity & vertical integration
    const gravity = 20.5;
    if (!this.grounded) {
      this.velocity.y -= gravity * dt;
    }

    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt;
    this.position.z += this.velocity.z * dt;

    // Resolve walls & crouch-only archways
    const bumped = this.terrain.resolveHorizontalCollisions(
      this.position,
      0.34,
      this.getDuckHeight()
    );
    const hSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (bumped && hSpeed > 8.2 && this.skatesOn) {
      // High-speed skate crash triggers playful tumble + RL recovery!
      this.triggerStumble();
    } else if (bumped) {
      this.velocity.x *= 0.45;
      this.velocity.z *= 0.45;
    }

    // Re-sample ground height after XZ movement
    const gAfter = this.terrain.getGroundInfo(this.position.x, this.position.z, this.position.y);
    this.currentGround = gAfter;
    const minFootY = Math.max(gAfter.height, WATER_LEVEL - 0.18);

    if (this.position.y <= minFootY + 0.02) {
      const impactV = -this.velocity.y;
      this.position.y = minFootY;
      if (!this.grounded && impactV > 11.2 && this.skatesOn) {
        this.triggerStumble();
      } else if (!this.grounded && impactV > 2.2) {
        this.lastImpactG = Math.min(2.8, 1 + impactV * 0.14);
        this.callbacks.onFootstep?.(gAfter.surfaceType, Math.min(1, impactV / 8));
      }
      this.velocity.y = 0;
      this.grounded = true;
    } else if (this.position.y > minFootY + 0.16) {
      this.grounded = false;
    }

    // Water splash ripple feedback in shallow Koi Pond / Cove
    if (this.position.y < WATER_LEVEL + 0.25 && gAfter.height < WATER_LEVEL + 0.1 && hSpeed > 0.8) {
      if (this.elapsed - this.lastSplashTime > 0.28) {
        this.lastSplashTime = this.elapsed;
        this.callbacks.onSplash?.(this.position.x, this.position.z, Math.min(1.2, hSpeed * 0.16));
      }
    }

    // Solve 15-DoF procedural joint targets
    this.solveProceduralPose(dt, input, hSpeed);
    this.syncModelTransform();
  }

  private stepWalking(
    dt: number,
    desiredX: number,
    desiredZ: number,
    inputMag: number,
    input: ControlInput,
    ground: GroundInfo
  ): void {
    const isCrouch = input.crouch;
    const maxSpeed = isCrouch ? 3.1 : input.sprint ? 7.8 : 5.1;

    if (inputMag > 0.02) {
      const targetHeading = Math.atan2(desiredX, desiredZ);
      this.heading = lerpAngle(this.heading, targetHeading, Math.min(1, dt * 10.5));
      const accel = this.grounded ? 26.0 : 10.0;
      this.velocity.x += (desiredX * maxSpeed - this.velocity.x) * Math.min(1, dt * accel * 0.35);
      this.velocity.z += (desiredZ * maxSpeed - this.velocity.z) * Math.min(1, dt * accel * 0.35);
    } else {
      const decel = this.grounded ? 14.0 : 2.5;
      this.velocity.x *= Math.max(0, 1 - decel * dt);
      this.velocity.z *= Math.max(0, 1 - decel * dt);
    }

    // Cozy water wading slowdown
    if (ground.inWater) {
      this.velocity.x *= 0.94;
      this.velocity.z *= 0.94;
    }

    if (input.jumpPressed && this.grounded) {
      this.velocity.y = 7.8;
      this.grounded = false;
      this.state = 'JUMP';
      this.callbacks.onJump?.();
      return;
    }

    if (!this.grounded) {
      this.state = 'JUMP';
    } else if (isCrouch) {
      this.state = 'CROUCH';
    } else if (inputMag > 0.08) {
      this.state = input.sprint ? 'SPRINT' : 'WALK';
    } else {
      this.state = 'IDLE';
    }
  }

  private stepSkating(
    dt: number,
    desiredX: number,
    desiredZ: number,
    inputMag: number,
    input: ControlInput,
    ground: GroundInfo
  ): void {
    this.state = input.crouch ? 'CROUCH' : 'SKATE';
    const smoothSurface = ground.surfaceType === 'wood' || ground.surfaceType === 'stone';
    const topSpeed = (input.sprint ? 14.2 : 11.4) * (smoothSurface ? 1.0 : 0.72);
    const pushAccel = smoothSurface ? 18.0 : 11.0;

    if (inputMag > 0.05) {
      const targetHeading = Math.atan2(desiredX, desiredZ);
      this.heading = lerpAngle(this.heading, targetHeading, Math.min(1, dt * 6.5));
      this.velocity.x += desiredX * pushAccel * dt;
      this.velocity.z += desiredZ * pushAccel * dt;
    }

    // Downhill gravity boost on ramps!
    if (this.grounded) {
      const slopeBoost = ground.isRamp ? 19.0 : 11.0;
      this.velocity.x += ground.normal.x * slopeBoost * dt;
      this.velocity.z += ground.normal.z * slopeBoost * dt;
    }

    // Carve grip vs. playful lateral drift
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const fwdSpeed = this.velocity.x * fx + this.velocity.z * fz;
    const latX = this.velocity.x - fx * fwdSpeed;
    const latZ = this.velocity.z - fz * fwdSpeed;
    const grip = smoothSurface ? 0.86 : 0.92;
    this.velocity.x = fx * fwdSpeed + latX * grip;
    this.velocity.z = fz * fwdSpeed + latZ * grip;

    // Surface rolling friction
    const friction = smoothSurface ? 0.992 : 0.962;
    this.velocity.x *= Math.pow(friction, dt * 50);
    this.velocity.z *= Math.pow(friction, dt * 50);

    // Clamp top speed
    const spd = Math.hypot(this.velocity.x, this.velocity.z);
    if (spd > topSpeed) {
      this.velocity.x = (this.velocity.x / spd) * topSpeed;
      this.velocity.z = (this.velocity.z / spd) * topSpeed;
    }

    // Jump off skate ramps!
    if (input.jumpPressed && this.grounded) {
      this.velocity.y = 8.9 + Math.min(2.2, spd * 0.16);
      this.grounded = false;
      this.callbacks.onJump?.();
    }

    // Spin skate wheels proportionally to ground speed
    this.model.spinSkateWheels(spd * dt * 5.2);
  }

  private solveProceduralPose(dt: number, input: ControlInput, speed: number): void {
    // Authentic digitigrade bird-leg resting stance matching pollen-robotics/microduck:
    // +hipPitch swings thighs BACKWARD, -kneePitch swings shins FORWARD, +anklePitch keeps soles FLAT!
    const t: JointAngles = {
      lHipYaw: 0, lHipRoll: 0.04, lHipPitch: 0.52, lKneePitch: -1.08, lAnklePitch: 0.56,
      rHipYaw: 0, rHipRoll: -0.04, rHipPitch: 0.52, rKneePitch: -1.08, rAnklePitch: 0.56,
      neckPitch: 0.14, neckYaw: 0, headRoll: 0, headPitch: -0.10,
      beakJaw: 0,
    };

    let targetTiltX = 0;
    let targetTiltZ = 0;
    let targetBodyY = this.skatesOn ? 0.08 : 0.0;

    if (this.state === 'WALK' || this.state === 'SPRINT') {
      const freq = this.state === 'SPRINT' ? 13.5 : 9.4;
      const amp = Math.min(1, speed / 5.0);
      this.gaitPhase += dt * freq;
      const s = Math.sin(this.gaitPhase);
      const c = Math.cos(this.gaitPhase);

      // Bouncy digitigrade duck waddle around the Z-bend stance!
      t.lHipPitch = 0.52 - s * 0.42 * amp;
      t.rHipPitch = 0.52 + s * 0.42 * amp;
      t.lKneePitch = -1.08 - Math.max(0, c) * 0.46 * amp;
      t.rKneePitch = -1.08 - Math.max(0, -c) * 0.46 * amp;
      t.lAnklePitch = -(t.lHipPitch + t.lKneePitch) * 0.96;
      t.rAnklePitch = -(t.rHipPitch + t.rKneePitch) * 0.96;

      targetTiltZ = s * 0.12 * amp;
      targetTiltX = 0.07 * amp;
      targetBodyY += Math.abs(c) * 0.038 * amp;
      t.headRoll = -s * 0.08 * amp;
      t.neckPitch = 0.18;
      t.headPitch = -0.15 + Math.abs(c) * 0.05 * amp;

      // Trigger surface footsteps cleanly at each zero-crossing
      if (s * this.stepSign < 0 && this.grounded) {
        this.stepSign = -this.stepSign;
        this.callbacks.onFootstep?.(this.currentGround.surfaceType, Math.min(1, speed / 7.5));
      }
    } else if (this.state === 'CROUCH') {
      // Deep cute duckling crouch to slip under the Greenhouse stone arch!
      t.lHipPitch = 0.98;
      t.rHipPitch = 0.98;
      t.lKneePitch = -1.82;
      t.rKneePitch = -1.82;
      t.lAnklePitch = 0.84;
      t.rAnklePitch = 0.84;
      t.neckPitch = 0.46;
      t.headPitch = -0.38;
      targetBodyY = -0.16;
      targetTiltX = 0.12;
      if (speed > 0.3) {
        this.gaitPhase += dt * 7.8;
        t.lHipPitch += Math.sin(this.gaitPhase) * 0.22;
        t.rHipPitch -= Math.sin(this.gaitPhase) * 0.22;
      }
    } else if (this.state === 'SIT') {
      // Iconic squad.webp sitting pose: plump bottom resting low, chunky colorful soles kicked forward!
      t.lHipPitch = -1.18;
      t.rHipPitch = -1.18;
      t.lHipRoll = 0.22;
      t.rHipRoll = -0.22;
      t.lKneePitch = -0.28;
      t.rKneePitch = -0.28;
      t.lAnklePitch = 0.18;
      t.rAnklePitch = 0.18;
      targetBodyY = -0.255;
      targetTiltX = -0.06;
      t.neckPitch = 0.08;
      t.headRoll = Math.sin(this.elapsed * 0.85) * 0.15;
      t.headPitch = -0.05;
    } else if (this.state === 'SKATE') {
      this.gaitPhase += dt * 4.4;
      const carve = Math.sin(this.gaitPhase) * Math.min(1, speed / 8.0);
      t.lHipPitch = 0.62 + carve * 0.16;
      t.rHipPitch = 0.62 - carve * 0.16;
      t.lKneePitch = -1.24;
      t.rKneePitch = -1.24;
      t.lAnklePitch = 0.62;
      t.rAnklePitch = 0.62;
      t.lHipRoll = 0.07 + carve * 0.08;
      t.rHipRoll = -0.07 + carve * 0.08;
      targetTiltX = Math.min(0.2, speed * 0.018);
      targetTiltZ = -input.moveX * 0.22;
      t.neckPitch = 0.22;
      t.headPitch = -0.24;
      if (this.currentGround.surfaceType === 'grass' || this.currentGround.surfaceType === 'sand') {
        targetTiltZ += Math.sin(this.elapsed * 18) * 0.06;
      }
      targetBodyY = 0.04;
    } else if (this.state === 'JUMP') {
      t.lHipPitch = 0.72;
      t.rHipPitch = 0.34;
      t.lKneePitch = -1.42;
      t.rKneePitch = -0.92;
      t.lAnklePitch = 0.7;
      t.rAnklePitch = 0.58;
      targetTiltX = -0.1;
      t.headPitch = -0.18;
    } else if (this.state === 'KICK') {
      const p = Math.min(1, this.stateTimer / 0.42);
      const kickSwing = Math.sin(p * Math.PI);
      t.rHipPitch = 0.52 - kickSwing * 1.45;
      t.rKneePitch = -1.08 + kickSwing * 0.72;
      t.rAnklePitch = 0.42;
      t.lHipPitch = 0.58;
      t.lKneePitch = -1.16;
      t.lAnklePitch = 0.58;
      targetTiltX = -kickSwing * 0.2;
      targetTiltZ = 0.14 * kickSwing;
    } else if (this.state === 'STUMBLE') {
      targetTiltX = 1.24;
      targetTiltZ = 0.32;
      targetBodyY = -0.18;
      t.lHipPitch = 0.2;
      t.rHipPitch = 0.85;
      t.lKneePitch = -0.6;
      t.rKneePitch = -1.3;
      t.neckPitch = -0.35;
      t.beakJaw = 0.44;
    } else if (this.state === 'RECOVERING') {
      const p = Math.min(1, this.stateTimer / 1.25);
      if (p < 0.4) {
        targetTiltX = 1.2 * (1 - p);
        targetBodyY = -0.18;
        t.lHipPitch = 0.95;
        t.rHipPitch = 0.95;
        t.lKneePitch = -1.85;
        t.rKneePitch = -1.85;
        t.neckPitch = -0.4;
      } else if (p < 0.8) {
        const k = (p - 0.4) / 0.4;
        targetTiltX = 0.7 * (1 - k);
        targetBodyY = -0.18 * (1 - k);
        t.lHipPitch = 0.95 - 0.43 * k;
        t.rHipPitch = 0.95 - 0.43 * k;
        t.lKneePitch = -1.85 + 0.77 * k;
        t.rKneePitch = -1.85 + 0.77 * k;
        t.lAnklePitch = -(t.lHipPitch + t.lKneePitch);
        t.rAnklePitch = -(t.rHipPitch + t.rKneePitch);
      } else {
        const k = (p - 0.8) / 0.2;
        t.headRoll = Math.sin(k * Math.PI * 4) * 0.28;
        t.beakJaw = 0.32 * Math.sin(k * Math.PI);
      }
    } else {
      // Adorable curious IDLE: breathing bob + playful dog/duck head tilts!
      t.headRoll = Math.sin(this.elapsed * 0.95) * 0.14;
      t.neckYaw = Math.sin(this.elapsed * 0.55) * 0.2;
      t.neckPitch = 0.16 + Math.sin(this.elapsed * 1.6) * 0.03;
      t.headPitch = -0.14 + Math.cos(this.elapsed * 1.2) * 0.04;
      targetBodyY += Math.sin(this.elapsed * 2.1) * 0.012;
    }

    // Duck-Eye Polaroid Camera mode drives the 4-DoF neck joints directly!
    if (input.duckEyeMode) {
      t.neckYaw = input.headLookYaw;
      t.headPitch = input.headLookPitch;
    } else if (this.state !== 'STUMBLE' && this.state !== 'RECOVERING') {
      t.headPitch -= targetTiltX * 0.4;
      t.headRoll -= targetTiltZ * 0.45;
    }

    // Happy wide-open duck bill on quack!
    if (this.quackPulse > 0.02) {
      t.beakJaw = Math.max(t.beakJaw, this.quackPulse * 0.46);
      t.headPitch -= this.quackPulse * 0.16;
    }

    // Smooth spring-damper servo interpolation (simulating Dynamixel XL330 response)
    const rate = Math.min(1, dt * 14);
    const keys = Object.keys(this.smoothJoints) as (keyof JointAngles)[];
    for (const k of keys) {
      this.smoothJoints[k] += (t[k] - this.smoothJoints[k]) * rate;
    }
    this.bodyTiltX += (targetTiltX - this.bodyTiltX) * Math.min(1, dt * 10);
    this.bodyTiltZ += (targetTiltZ - this.bodyTiltZ) * Math.min(1, dt * 10);
    this.bodyOffsetY += (targetBodyY - this.bodyOffsetY) * Math.min(1, dt * 12);

    this.model.applyJoints(this.smoothJoints);
  }

  public syncModelTransform(): void {
    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = this.heading;
    this.model.bodyTiltPivot.position.y = 0.42 + this.bodyOffsetY;
    this.model.bodyTiltPivot.rotation.set(this.bodyTiltX, 0, this.bodyTiltZ);
  }

  public getBodyTilt(): { pitch: number; roll: number; yaw: number } {
    return { pitch: this.bodyTiltX, roll: this.bodyTiltZ, yaw: this.heading };
  }
}

/**
 * Friendly autonomous AI companion MicroDuck (Lavender & Sky colorways!)
 * Waddles playfully around the Pavilion & Meadow, chirps back, and chases soccer balls.
 */
export class CompanionDuckAI {
  public readonly controller: MicroDuckController;
  private readonly home: THREE.Vector3;
  private target = new THREE.Vector3();
  private timer = 0;
  private readonly preferSit: boolean;

  constructor(model: MicroDuckModel, terrain: TerrainSystem, startX: number, startZ: number, preferSit = false) {
    this.controller = new MicroDuckController(model, terrain);
    this.controller.position.x = startX;
    this.controller.position.z = startZ;
    const g = terrain.getGroundInfo(startX, startZ, 20);
    this.controller.position.y = g.height;
    this.home = this.controller.position.clone();
    this.target.copy(this.home);
    this.preferSit = preferSit;
  }

  public excite(): void {
    this.controller.quackPulse = 1.0;
    this.timer = Math.min(this.timer, 0.4);
  }

  public step(dt: number, elapsed: number, playerPos: THREE.Vector3, ballPos: THREE.Vector3 | null): void {
    if (this.preferSit) {
      // Adorable perched sitting companion showing off colorful soles & curious head tilts!
      this.controller.step(dt, {
        moveX: 0,
        moveZ: 0,
        sprint: false,
        crouch: false,
        sit: true,
        jumpPressed: false,
        kickPressed: false,
        skateTogglePressed: false,
        quackPressed: false,
        cameraYaw: 0,
        headLookYaw: 0,
        headLookPitch: 0,
        duckEyeMode: false,
      });
      this.controller.model.updateIndicators({
        batteryPct: 92,
        isCharging: false,
        recActive: false,
        flashlightOn: false,
        nfcPulse: 0,
        quackPulse: this.controller.quackPulse,
        elapsed,
      });
      return;
    }

    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 2.5 + Math.random() * 3.5;
      if (ballPos && ballPos.distanceTo(this.home) < 20 && Math.random() < 0.6) {
        this.target.copy(ballPos);
      } else if (playerPos.distanceTo(this.home) < 15 && Math.random() < 0.5) {
        this.target.copy(playerPos).add(new THREE.Vector3((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4));
      } else {
        this.target.set(
          this.home.x + (Math.random() - 0.5) * 9,
          this.home.y,
          this.home.z + (Math.random() - 0.5) * 9
        );
      }
    }

    const dx = this.target.x - this.controller.position.x;
    const dz = this.target.z - this.controller.position.z;
    const dist = Math.hypot(dx, dz);

    let mx = 0;
    let mz = 0;
    if (dist > 1.8) {
      mx = dx / dist;
      mz = -dz / dist;
    }

    this.controller.step(dt, {
      moveX: mx,
      moveZ: mz,
      sprint: false,
      crouch: false,
      sit: false,
      jumpPressed: false,
      kickPressed: dist < 1.2 && ballPos !== null && ballPos.distanceTo(this.controller.position) < 1.4,
      skateTogglePressed: false,
      quackPressed: false,
      cameraYaw: 0,
      headLookYaw: 0,
      headLookPitch: 0,
      duckEyeMode: false,
    });

    this.controller.model.updateIndicators({
      batteryPct: 88,
      isCharging: false,
      recActive: false,
      flashlightOn: false,
      nfcPulse: 0,
      quackPulse: this.controller.quackPulse,
      elapsed,
    });
  }
}
