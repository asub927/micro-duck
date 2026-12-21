import * as THREE from 'three';
import { MicroDuckModel } from '../robot/MicroDuckModel';
import type { SolidWorld } from './Solids';
import { Wings } from './Wings';
import { floor, maxAltitude, minAltitude, sites, worldRadius } from './map';

export const waterLevel = -6;
const surfaceFloatHeight = waterLevel - 0.47;
const waterContact = (height: number) => 1 - THREE.MathUtils.smoothstep(height, waterLevel - 0.78, waterLevel + 0.12);
const groundClearance = 0.06;
const modelScale = 1.65;
const soleDepth = 0.058 * modelScale;
const walkingSpeed = 3.6;
const stepTime = 0.155;
const up = THREE.Object3D.DEFAULT_UP;
const smooth = (amount: number) => amount * amount * (3 - 2 * amount);
const angleDelta = (target: number, current: number) =>
  Math.atan2(Math.sin(target - current), Math.cos(target - current));
const blend = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

type Landing = (typeof sites)[number];
type Leg = MicroDuckModel['leftLeg'];

function footstep() {
  return {
    position: new THREE.Vector3(),
    start: new THREE.Vector3(),
    end: new THREE.Vector3(),
    heading: Math.PI,
    startHeading: Math.PI,
    endHeading: Math.PI,
  };
}
const keys = [
  { north: 'KeyW', south: 'KeyS', west: 'KeyA', east: 'KeyD', rise: 'Space', dive: 'ShiftLeft' },
  { north: 'ArrowUp', south: 'ArrowDown', west: 'ArrowLeft', east: 'ArrowRight', rise: 'Slash', dive: 'Period' },
];

export class Flyer {
  readonly duck: MicroDuckModel;
  readonly position = new THREE.Vector3(0, 0.06, 7);
  readonly velocity = new THREE.Vector3();
  readonly targetVelocity = new THREE.Vector3();
  private readonly wings: Wings;
  private readonly neutralJoints;
  private lift = 0;
  private dive = 0;
  private pitch = 0;
  private readonly feet = [footstep(), footstep()];
  private readonly localFoot = new THREE.Vector3();
  private readonly footFacing = new THREE.Quaternion();
  private readonly parentRotation = new THREE.Quaternion();
  private walking = false;
  private swing = 0;
  private stepProgress = 1;
  private landingCompression = 0;
  private bodyHeight = 0.42;
  private bank = 0;
  private island?: Landing;
  stepLanded = false;
  grounded = true;
  heading = Math.PI;

  constructor(scene: THREE.Scene, private readonly id: number, private readonly solids?: SolidWorld) {
    this.duck = new MicroDuckModel(id === 0 ? 'cream' : 'lavender', id > 0);
    this.duck.root.scale.setScalar(modelScale);
    this.neutralJoints = this.duck.getJointAngles();
    this.wings = new Wings(this.duck.bodyTiltPivot, id > 0);
    scene.add(this.duck.root);
    this.place(id === 0 ? 0 : 1.6, 0.06, 7);
  }

  place(x: number, y: number, z: number) {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.targetVelocity.set(0, 0, 0);
    this.grounded = Math.abs(y - floor(x, z) - groundClearance) < 0.1;
    this.island = this.grounded ? this.findIsland(x, z, y) : undefined;
    this.walking = false;
    this.stepProgress = 1;
    this.landingCompression = 0;
    this.bodyHeight = 0.42;
    this.bank = 0;
    this.lift = 0;
    this.dive = 0;
    this.pitch = 0;
    this.wings.reset();
    this.duck.root.position.copy(this.position);
  }

  update(dt: number, held: ReadonlySet<string>, yaw: number, t: number) {
    this.stepLanded = false;
    const key = keys[this.id];
    const down = (code: string) => Number(held.has(code));
    const x = down(key.east) - down(key.west);
    const z = down(key.south) - down(key.north);
    const y = down(key.rise) - Math.max(down(key.dive), this.id === 0 ? down('ControlLeft') : 0);
    const immersion = waterContact(this.position.y);
    const takingOff = this.grounded && y > 0;
    const onFoot = this.grounded && !takingOff;
    const navigating = x !== 0 || z !== 0;
    this.lift = THREE.MathUtils.lerp(this.lift, Number(y > 0), blend(dt, 9));
    this.dive = THREE.MathUtils.lerp(this.dive, onFoot ? 0 : Number(y < 0), blend(dt, 7));
    const diveSpeed = Math.max(0, -this.velocity.y) * this.dive * 0.22;
    const speed = onFoot ? walkingSpeed : THREE.MathUtils.lerp(21 + diveSpeed, 10.8, immersion);
    this.targetVelocity.set(x, 0, z).normalize().multiplyScalar(speed);
    this.targetVelocity.applyAxisAngle(up, yaw);
    this.targetVelocity.y = onFoot ? 0 : y * THREE.MathUtils.lerp(y < 0 ? 14.2 : 11.8, 8.6, immersion);
    if (!onFoot && y === 0 && this.position.y < surfaceFloatHeight) {
      const depth = surfaceFloatHeight - this.position.y;
      const surfaceInfluence = 1 - THREE.MathUtils.smoothstep(depth, 1.85, 3.25);
      this.targetVelocity.y = Math.min(2.7, depth * 2.6) * surfaceInfluence;
    }
    const steeringRate = onFoot ? (navigating ? 10 : 16) :
      THREE.MathUtils.lerp(navigating ? 4.5 : 6.8, 5.5, immersion);
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, this.targetVelocity.x, blend(dt, steeringRate));
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, this.targetVelocity.z, blend(dt, steeringRate));
    const verticalRate = takingOff ? 11 : y < 0 ? 3.6 : y > 0 ? 5.6 : this.dive > 0.2 ? 5.3 : 7;
    this.velocity.y = THREE.MathUtils.lerp(this.velocity.y, this.targetVelocity.y, blend(dt, verticalRate));

    const { x: previousX, y: previousY, z: previousZ } = this.position;
    const groundBefore = floor(previousX, previousZ);
    this.position.addScaledVector(this.velocity, dt);
    this.solids?.resolve(this.position, this.velocity, previousX, previousY, previousZ, onFoot);
    if (onFoot && this.island) {
      this.clampRadius(this.island.x, this.island.z, this.island.r - 0.6);
    }
    this.clampRadius(0, 0, worldRadius);
    this.position.y = THREE.MathUtils.clamp(this.position.y, minAltitude, maxAltitude);
    if ((this.position.y === maxAltitude && this.velocity.y > 0) ||
        (this.position.y === minAltitude && this.velocity.y < 0)) {
      this.velocity.y = 0;
    }

    let ground = floor(this.position.x, this.position.z);
    if (ground > previousY + 0.18 && ground > groundBefore + 0.1) {
      this.position.x = previousX;
      this.position.z = previousZ;
      this.velocity.x *= 0.35;
      this.velocity.z *= 0.35;
      ground = groundBefore;
    }
    // Platforms support a landing from above their surface.
    this.grounded = !takingOff && ground + 0.09 >= this.position.y &&
      previousY >= ground - 0.15 && this.velocity.y <= 0;
    if (this.grounded) {
      if (!onFoot) {
        this.landingCompression = Math.min(0.075, -this.velocity.y * 0.008);
        const landingSpeed = Math.hypot(this.velocity.x, this.velocity.z);
        if (landingSpeed > walkingSpeed) {
          this.velocity.x *= walkingSpeed / landingSpeed;
          this.velocity.z *= walkingSpeed / landingSpeed;
        }
      }
      this.position.y = ground + groundClearance;
      this.velocity.y = 0;
      this.island = this.findIsland(this.position.x, this.position.z, this.position.y);
    } else {
      this.island = undefined;
    }
    this.pose(dt, t);
  }

  private findIsland(x: number, z: number, y: number) {
    return sites.find(site => Math.abs(site.y + groundClearance - y) < 0.15 &&
      Math.hypot(x - site.x, z - site.z) <= site.r + 0.03);
  }

  private clampRadius(x: number, z: number, radius: number) {
    const dx = this.position.x - x;
    const dz = this.position.z - z;
    const distance = Math.hypot(dx, dz);
    if (distance <= radius) return;
    const nx = dx / distance;
    const nz = dz / distance;
    this.position.x = x + radius * nx;
    this.position.z = z + radius * nz;
    const outwardSpeed = Math.max(0, this.velocity.x * nx + this.velocity.z * nz);
    this.velocity.x -= outwardSpeed * nx;
    this.velocity.z -= outwardSpeed * nz;
  }

  private stepTarget(index: number, lead: number, target: THREE.Vector3) {
    const side = index === 0 ? 0.25 : -0.25;
    target.set(side, 0, 0.015).applyAxisAngle(up, this.heading).add(this.position);
    target.x += this.velocity.x * lead;
    target.z += this.velocity.z * lead;
    if (this.island) {
      const dx = target.x - this.island.x;
      const dz = target.z - this.island.z;
      const reach = Math.hypot(dx, dz);
      if (reach > this.island.r) {
        target.x = this.island.x + dx * (this.island.r - .01) / reach;
        target.z = this.island.z + dz * (this.island.r - .01) / reach;
      }
    }
    target.y = this.island ? floor(target.x, target.z) + soleDepth : this.position.y - groundClearance + soleDepth;
  }

  private plantFeet(dt: number, speed: number) {
    if (!this.walking) {
      this.feet.forEach((foot, index) => {
        this.stepTarget(index, 0, foot.position);
        foot.heading = this.heading;
      });
      this.walking = true;
      this.swing = 1;
      this.stepProgress = 1;
    }

    // Aim one swing plus half a stance ahead so the planted ankle stays in reach.
    const lead = Math.min(stepTime * 1.5, speed / 12);
    if (this.stepProgress >= 1) {
      const next = 1 - this.swing;
      for (const index of [next, this.swing]) {
        const foot = this.feet[index];
        this.stepTarget(index, lead, foot.end);
        if (speed < 0.30 && foot.position.distanceToSquared(foot.end) < 0.0025 &&
            Math.abs(angleDelta(this.heading, foot.heading)) < 0.23) continue;
        this.swing = index;
        this.stepProgress = 0;
        foot.start.copy(foot.position);
        foot.startHeading = foot.heading;
        foot.endHeading = this.heading;
        break;
      }
    }
    if (this.stepProgress < 1) {
      const foot = this.feet[this.swing];
      this.stepProgress = Math.min(1, this.stepProgress + dt / stepTime);
      this.stepLanded = this.stepProgress === 1 && speed > .4;
      const progress = this.stepProgress;
      foot.position.lerpVectors(foot.start, foot.end, smooth(progress));
      foot.heading = foot.startHeading + angleDelta(foot.endHeading, foot.startHeading) * smooth(progress);
      foot.position.y += Math.sin(progress * Math.PI) * (0.065 + speed * 0.025);
    }
  }

  private solveLeg(leg: Leg, target: THREE.Vector3) {
    const hip = this.localFoot.copy(target);
    leg.hipYaw.parent!.worldToLocal(hip).sub(leg.hipYaw.position);
    const offset = leg.kneePitch.position.x;
    const thigh = -leg.kneePitch.position.y;
    const shin = -leg.anklePitch.position.y;
    // The thigh has a fixed sideways offset at the knee. Resolve it before the sagittal IK.
    const lateralDistance = Math.hypot(hip.x, hip.y);
    const roll = Math.atan2(hip.x, -hip.y) -
      Math.asin(THREE.MathUtils.clamp(offset / Math.max(lateralDistance, 0.001), -1, 1));
    const down = Math.sqrt(Math.max(0, lateralDistance ** 2 - offset ** 2));
    const length = Math.hypot(down, hip.z);
    const knee = -Math.acos(THREE.MathUtils.clamp((length ** 2 - thigh ** 2 - shin ** 2) /
      (2 * thigh * shin), -1, 1));
    const pitch = Math.atan2(-hip.z, down) - Math.atan2(shin * Math.sin(knee), thigh + shin * Math.cos(knee));
    return { roll, pitch, knee };
  }

  poseOnPlatform(dt: number, t: number, x: number, y: number, z: number, vx: number, vy: number, landed: boolean) {
    this.island = undefined;
    this.position.set(x, y + groundClearance, z);
    this.velocity.set(vx, vy, 0);
    this.grounded = landed;
    this.pose(dt, t);
  }

  pose(dt: number, t: number, title = false) {
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    const destination = speed > 0.2 ? Math.atan2(this.velocity.x, this.velocity.z) : this.heading;
    const turn = angleDelta(destination, this.heading);
    this.heading += turn * blend(dt, this.grounded ? 12 : 8);
    const root = this.duck.root;
    root.position.copy(this.position);
    root.rotation.y = this.heading;
    const immersion = waterContact(this.position.y);
    const walkingSpeedRatio = Math.min(1, speed / walkingSpeed);
    if (this.grounded && !title) this.plantFeet(dt, speed);
    else this.walking = false;
    const stepping = this.walking && this.stepProgress < 1;
    const stepLift = stepping ? Math.sin(this.stepProgress * Math.PI) : 0;
    this.landingCompression *= Math.exp(-12 * dt);
    const stanceLean = stepping ? (this.swing === 0 ? -1 : 1) * stepLift * 0.075 : 0;
    this.bank = THREE.MathUtils.lerp(this.bank, this.grounded ? stanceLean : Math.sin(turn) * THREE.MathUtils.lerp(0.46, 0.24, immersion), blend(dt, 10));
    this.bodyHeight = THREE.MathUtils.lerp(this.bodyHeight,
      0.42 - (this.walking ? groundClearance / modelScale + 0.092 * walkingSpeedRatio + this.landingCompression - stepLift * 0.018 : 0),
      blend(dt, 16));
    const body = this.duck.bodyTiltPivot;
    body.position.y = this.bodyHeight;
    body.rotation.z = this.bank;
    const flightPath = Math.atan2(-this.velocity.y, Math.max(5, speed));
    const pathPitch = THREE.MathUtils.clamp(flightPath, -0.46, 0.95);
    const flightPitch = pathPitch + 0.16 * this.dive + 0.11 * immersion * Math.min(speed / 10, 1);
    this.pitch = THREE.MathUtils.lerp(this.pitch, this.grounded ? walkingSpeedRatio * 0.09 : flightPitch,
      blend(dt, 9));
    body.rotation.x = this.pitch;
    if (!this.grounded) {
      const bob = Math.sin(t * THREE.MathUtils.lerp(3.4, 5, immersion) + this.id);
      const hover = 1 - Math.min(1, this.velocity.length() / 7);
      root.position.y += bob * hover * 0.035;
    }
    this.wings.update(dt, this.grounded || title, immersion, speed, this.lift, this.dive, this.bank);
    const joints = {
      ...this.neutralJoints,
      neckYaw: title ? Math.sin(t * 0.9) * 0.18 : THREE.MathUtils.clamp(turn * 0.26, -0.3, 0.3),
      headPitch: this.neutralJoints.headPitch - this.pitch * 0.27 + Math.sin(t * 2.5) * 0.035,
    };
    if (this.walking) {
      const left = this.solveLeg(this.duck.leftLeg, this.feet[0].position);
      const right = this.solveLeg(this.duck.rightLeg, this.feet[1].position);
      Object.assign(joints, {
        lHipYaw: 0, lHipRoll: left.roll, lHipPitch: left.pitch, lKneePitch: left.knee,
        rHipYaw: 0, rHipRoll: right.roll, rHipPitch: right.pitch, rKneePitch: right.knee,
      });
    } else if (!this.grounded) {
      const kick = immersion * Math.sin(t * 12 + this.id) * Math.min(0.42, this.velocity.length() * 0.05);
      joints.lHipPitch += 0.23 + kick;
      joints.rHipPitch += 0.23 - kick;
      joints.lKneePitch -= 0.25 + kick * 0.45;
      joints.rKneePitch -= 0.25 - kick * 0.45;
      joints.lAnklePitch += 0.15;
      joints.rAnklePitch += 0.15;
    }
    this.duck.applyJoints(joints);
    if (this.walking) {
      [this.duck.leftLeg, this.duck.rightLeg].forEach((leg, index) => {
        this.footFacing.setFromAxisAngle(up, this.feet[index].heading);
        leg.kneePitch.getWorldQuaternion(this.parentRotation);
        leg.anklePitch.quaternion.copy(this.parentRotation.invert()).multiply(this.footFacing);
      });
    }
  }
}
