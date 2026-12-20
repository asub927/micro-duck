import * as THREE from 'three';
import { MicroDuckModel } from '../robot/MicroDuckModel';
import { floor } from './map';

export const waterLevel = -6;
const keys = [
  { north: 'KeyW', south: 'KeyS', west: 'KeyA', east: 'KeyD', rise: 'Space', dive: 'ShiftLeft' },
  { north: 'ArrowUp', south: 'ArrowDown', west: 'ArrowLeft', east: 'ArrowRight', rise: 'Slash', dive: 'Period' },
];

export class Flyer {
  readonly duck: MicroDuckModel;
  readonly position = new THREE.Vector3(0, 0.06, 7);
  readonly velocity = new THREE.Vector3();
  readonly targetVelocity = new THREE.Vector3();
  readonly trail: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly trailPositions = new Float32Array(28 * 3);
  private readonly neutralJoints;
  private trailHead = 0;
  private trailClock = 0;
  private walk = 0;
  grounded = true;
  heading = Math.PI;

  constructor(scene: THREE.Scene, private readonly id: number) {
    this.duck = new MicroDuckModel(id === 0 ? 'cream' : 'lavender', id > 0);
    this.duck.root.scale.setScalar(1.65);
    this.neutralJoints = this.duck.getJointAngles();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3).setUsage(THREE.DynamicDrawUsage));
    this.trail = new THREE.Points(geometry, new THREE.PointsMaterial({
      color: id === 0 ? 0xffdd8c : 0xbaffee,
      size: 0.11,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.trail.frustumCulled = false;
    scene.add(this.duck.root, this.trail);
    this.place(id === 0 ? 0 : 1.6, 0.06, 7);
  }

  place(x: number, y: number, z: number) {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    for (let i = 0; i < this.trailPositions.length; i += 3) {
      this.position.toArray(this.trailPositions, i);
    }
    this.trail.geometry.attributes.position.needsUpdate = true;
    this.duck.root.position.copy(this.position);
  }

  update(dt: number, held: ReadonlySet<string>, yaw: number, t: number) {
    const key = keys[this.id];
    const down = (code: string) => Number(held.has(code));
    const x = down(key.east) - down(key.west);
    const z = down(key.south) - down(key.north);
    const y = down(key.rise) - Math.max(down(key.dive), this.id === 0 ? down('ControlLeft') : 0);
    const underwater = this.position.y < waterLevel;
    const speed = underwater ? 13.2 : this.grounded && !y ? 8.5 : 16.5;
    this.targetVelocity.set(x, 0, z).normalize().multiplyScalar(speed);
    this.targetVelocity.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    this.targetVelocity.y = y * (underwater ? 9.4 : 11.8);
    this.velocity.lerp(this.targetVelocity, 1 - Math.exp(-dt * (this.grounded ? 12 : 5.8)));

    const { x: previousX, y: previousY, z: previousZ } = this.position;
    const groundBefore = floor(this.position.x, this.position.z);
    this.position.addScaledVector(this.velocity, dt);
    this.position.x = THREE.MathUtils.clamp(this.position.x, -112, 112);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -112, 112);
    this.position.y = THREE.MathUtils.clamp(this.position.y, -48, 62);
    let ground = floor(this.position.x, this.position.z);
    if (ground > previousY + 0.18 && ground > groundBefore + 0.1) {
      this.position.x = previousX;
      this.position.z = previousZ;
      this.velocity.x *= 0.35;
      this.velocity.z *= 0.35;
      ground = groundBefore;
    }
    // A terrace only supports a landing made from above its surface.
    this.grounded = ground + 0.09 >= this.position.y && previousY >= ground - 0.15 && this.velocity.y <= 0;
    if (this.grounded) {
      this.position.y = ground + 0.06;
      this.velocity.y = 0;
    } else if (this.position.y < ground && previousY >= groundBefore - 0.1 && Math.abs(ground - groundBefore) < 0.1) {
      this.position.y = ground + 0.06;
    }
    this.pose(dt, t);
  }

  pose(dt: number, t: number, title = false) {
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    if (speed > 0.2) {
      const target = Math.atan2(this.velocity.x, this.velocity.z);
      const delta = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading));
      this.heading += delta * (1 - Math.exp(-dt * 12));
    }
    const root = this.duck.root;
    root.position.copy(this.position);
    if (!this.grounded) root.position.y += Math.sin(t * 3.4 + this.id) * 0.055;
    root.rotation.y = this.heading;
    this.walk += dt * speed * 2.3;
    const stride = this.grounded ? Math.min(speed / 5, 1) * Math.sin(this.walk) * 0.35 : Math.sin(t * 6.5) * 0.15;
    this.duck.applyJoints({
      ...this.neutralJoints,
      lHipPitch: this.neutralJoints.lHipPitch + stride,
      rHipPitch: this.neutralJoints.rHipPitch - stride,
      lKneePitch: this.neutralJoints.lKneePitch + Math.max(0, -stride),
      rKneePitch: this.neutralJoints.rKneePitch + Math.max(0, stride),
      neckYaw: title ? Math.sin(t * 0.9) * 0.18 : 0,
      headPitch: this.neutralJoints.headPitch + Math.sin(t * 2.5) * 0.04,
    });
    this.duck.bodyTiltPivot.rotation.x = Math.min(0.14, speed * 0.012) - this.velocity.y * 0.018;
    this.trail.visible = !title && !this.grounded && this.velocity.lengthSq() > 6;
    this.trailClock += dt;
    if (this.trailClock > 0.023) {
      this.trailClock = 0;
      this.position.toArray(this.trailPositions, this.trailHead * 3);
      this.trailPositions[this.trailHead * 3 + 1] += 0.46;
      this.trailHead = (this.trailHead + 1) % (this.trailPositions.length / 3);
      this.trail.geometry.attributes.position.needsUpdate = true;
    }
  }
}
