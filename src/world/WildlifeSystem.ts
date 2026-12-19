import * as THREE from 'three';
import { WATER_LEVEL } from '../types';

interface Butterfly {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  center: THREE.Vector3;
  phase: number;
  radius: number;
  speed: number;
  excited: number;
}

interface KoiFish {
  group: THREE.Group;
  tail: THREE.Mesh;
  phase: number;
  radiusX: number;
  radiusZ: number;
  speed: number;
}

export class WildlifeSystem {
  public readonly group = new THREE.Group();
  public readonly butterflies: Butterfly[] = [];
  public readonly koi: KoiFish[] = [];
  private readonly laserTarget = new THREE.Vector3();
  private laserActive = false;

  constructor(scene: THREE.Scene) {
    this.group.name = 'PollenValleyWildlife';
    this.buildButterflies();
    this.buildKoi();
    scene.add(this.group);
  }

  private buildButterflies(): void {
    const colors = [0xffe066, 0xff9ec2, 0x8be9fd, 0xffb347, 0xd4a4ff];
    const wingGeo = new THREE.PlaneGeometry(0.24, 0.16);
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        side: THREE.DoubleSide,
      });
      const g = new THREE.Group();
      const wingL = new THREE.Mesh(wingGeo, mat);
      wingL.position.x = -0.12;
      const wingR = new THREE.Mesh(wingGeo, mat);
      wingR.position.x = 0.12;
      g.add(wingL, wingR);

      const angle = (i / 24) * Math.PI * 2;
      const dist = 5 + (i % 5) * 9.5;
      const center = new THREE.Vector3(Math.cos(angle) * dist, 4.2 + (i % 3) * 0.9, Math.sin(angle) * dist + 14);
      g.position.copy(center);
      this.group.add(g);
      this.butterflies.push({
        group: g,
        wingL,
        wingR,
        center,
        phase: i * 0.9,
        radius: 3.0 + (i % 4) * 1.4,
        speed: 0.55 + (i % 3) * 0.22,
        excited: 0,
      });
    }
  }

  private buildKoi(): void {
    const palette = [0xff6b2b, 0xfff3e0, 0xf7cf2c, 0xff4f4f];
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({
        color: palette[i % palette.length],
        emissive: palette[i % palette.length],
        emissiveIntensity: 0.25,
        roughness: 0.35,
      });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.58, 4, 8), bodyMat);
      body.rotation.x = Math.PI / 2;
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 4), bodyMat);
      tail.rotation.x = -Math.PI / 2;
      tail.position.z = -0.48;
      g.add(body, tail);
      g.position.set(-44, WATER_LEVEL - 0.32, 34);
      this.group.add(g);

      this.koi.push({
        group: g,
        tail,
        phase: i * 0.72,
        radiusX: 6.5 + (i % 4) * 2.6,
        radiusZ: 5.5 + (i % 3) * 2.4,
        speed: 0.28 + (i % 3) * 0.08,
      });
    }
  }

  public onQuack(origin: THREE.Vector3): void {
    for (const b of this.butterflies) {
      if (b.group.position.distanceTo(origin) < 18) {
        b.excited = 3.0;
      }
    }
  }

  public setLaserDot(active: boolean, pos: THREE.Vector3): void {
    this.laserActive = active;
    if (active) this.laserTarget.copy(pos);
  }

  public update(dt: number, elapsed: number): void {
    for (const b of this.butterflies) {
      const speedMult = b.excited > 0 ? 2.4 : 1.0;
      b.excited = Math.max(0, b.excited - dt);
      const t = elapsed * b.speed * speedMult + b.phase;

      let tx = b.center.x + Math.cos(t) * b.radius;
      let tz = b.center.z + Math.sin(t * 1.4) * b.radius;
      let ty = b.center.y + Math.sin(t * 2.3) * 0.9 + (b.excited > 0 ? 1.2 : 0);

      // Chase the red laser pointer dot when nearby!
      if (this.laserActive && b.group.position.distanceTo(this.laserTarget) < 22) {
        tx = this.laserTarget.x + Math.cos(elapsed * 3.5 + b.phase) * 0.9;
        tz = this.laserTarget.z + Math.sin(elapsed * 3.5 + b.phase) * 0.9;
        ty = this.laserTarget.y + 0.65 + Math.sin(elapsed * 6 + b.phase) * 0.25;
      }

      const prev = b.group.position.clone();
      b.group.position.lerp(new THREE.Vector3(tx, ty, tz), Math.min(1, dt * 3.2));
      b.group.lookAt(
        b.group.position.x + (b.group.position.x - prev.x),
        b.group.position.y,
        b.group.position.z + (b.group.position.z - prev.z)
      );
      const flap = Math.sin(elapsed * (b.excited > 0 ? 28 : 16) + b.phase) * 1.05;
      b.wingL.rotation.y = flap;
      b.wingR.rotation.y = -flap;
    }

    for (const k of this.koi) {
      const t = elapsed * k.speed + k.phase;
      const x = -44 + Math.cos(t) * k.radiusX;
      const z = 34 + Math.sin(t * 1.15) * k.radiusZ;
      const nx = -44 + Math.cos(t + 0.05) * k.radiusX;
      const nz = 34 + Math.sin((t + 0.05) * 1.15) * k.radiusZ;
      k.group.position.set(x, WATER_LEVEL - 0.34 + Math.sin(elapsed * 1.8 + k.phase) * 0.06, z);
      k.group.lookAt(nx, k.group.position.y, nz);
      k.tail.rotation.y = Math.sin(elapsed * 9.5 + k.phase) * 0.35;
    }
  }
}
