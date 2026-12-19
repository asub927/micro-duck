import * as THREE from 'three';
import { PropKind, WATER_LEVEL } from '../types';
import { TerrainSystem } from './TerrainSystem';

export interface PhysicsProp {
  id: string;
  kind: PropKind;
  label: string;
  mesh: THREE.Object3D;
  radius: number;
  velocity: THREE.Vector3;
  held: boolean;
  consumed: boolean;
}

export class PhysicsObjects {
  public readonly group = new THREE.Group();
  public readonly props: PhysicsProp[] = [];
  public readonly laserDotMesh: THREE.Mesh;
  public readonly laserBeamLine: THREE.Line;
  private readonly terrain: TerrainSystem;
  private readonly beamPositions = new Float32Array(6);

  constructor(scene: THREE.Scene, terrain: TerrainSystem) {
    this.terrain = terrain;
    this.group.name = 'PollenValleyProps';

    // Laser pointer projected dot + translucent red line
    this.laserDotMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xff2b2b })
    );
    this.laserDotMesh.visible = false;
    scene.add(this.laserDotMesh);

    const beamGeo = new THREE.BufferGeometry();
    beamGeo.setAttribute('position', new THREE.BufferAttribute(this.beamPositions, 3));
    this.laserBeamLine = new THREE.Line(
      beamGeo,
      new THREE.LineBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.62 })
    );
    this.laserBeamLine.visible = false;
    scene.add(this.laserBeamLine);

    this.spawnAll();
    scene.add(this.group);
  }

  private spawnProp(id: string, kind: PropKind, label: string, mesh: THREE.Object3D, x: number, z: number, radius: number): void {
    const g = this.terrain.getGroundInfo(x, z, 20);
    mesh.position.set(x, g.height + radius, z);
    mesh.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.group.add(mesh);
    this.props.push({
      id,
      kind,
      label,
      mesh,
      radius,
      velocity: new THREE.Vector3(),
      held: false,
      consumed: false,
    });
  }

  private spawnAll(): void {
    // 2 Kickable Accessory Soccer Balls!
    const makeBall = (c1: number, c2: number) => {
      const g = new THREE.Group();
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.46, 20, 16),
        new THREE.MeshStandardMaterial({ color: c1, roughness: 0.42 })
      );
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.44, 0.06, 8, 24),
        new THREE.MeshStandardMaterial({ color: c2, roughness: 0.4 })
      );
      const band2 = band.clone();
      band2.rotation.y = Math.PI / 2;
      g.add(sphere, band, band2);
      return g;
    };
    this.spawnProp('ball_meadow', 'ball', 'MicroDuck Ball', makeBall(0xff6b2b, 0xfff8ea), 0, 31, 0.46);
    this.spawnProp('ball_pavilion', 'ball', 'Accessory Ball', makeBall(0xf7cf2c, 0x262b30), 3.6, 0.2, 0.46);

    // 4 Carryable NFC Relic Discs
    const relicCoords: [number, number][] = [
      [-5.2, -1.8],
      [-28, 24],
      [44, 18],
      [-40, -24],
    ];
    relicCoords.forEach(([rx, rz], i) => {
      const g = new THREE.Group();
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.1, 20),
        new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.35 })
      );
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.22, 0.04, 8, 20),
        new THREE.MeshStandardMaterial({ color: 0x24d0d9, emissive: 0x0ca4b8, emissiveIntensity: 0.9 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.05;
      g.add(disc, ring);
      this.spawnProp(`relic_${i}`, 'relic', 'NFC Relic Disc', g, rx, rz, 0.24);
    });

    // 6 Golden Botanical Seeds (plant inside Greenhouse Planters!)
    const seedCoords: [number, number][] = [
      [-40, -19],
      [-50, -19],
      [-42, -32],
      [-14, 14],
      [18, 26],
      [-32, 26],
    ];
    seedCoords.forEach(([sx, sz], i) => {
      const seed = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.26, 1),
        new THREE.MeshStandardMaterial({
          color: 0xffd84a,
          emissive: 0xff9e00,
          emissiveIntensity: 0.55,
          roughness: 0.25,
          metalness: 0.35,
        })
      );
      this.spawnProp(`seed_${i}`, 'seed', 'Golden Seed', seed, sx, sz, 0.26);
    });

    // 3 Spare NP-F550 Battery Packs
    const batCoords: [number, number][] = [
      [5.4, -2.0],
      [48, 8],
      [-48, -26],
    ];
    batCoords.forEach(([bx, bz], i) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.2, 0.52),
        new THREE.MeshStandardMaterial({ color: 0x2b3138, roughness: 0.48, metalness: 0.3 })
      );
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.37, 0.06, 0.14),
        new THREE.MeshStandardMaterial({ color: 0x62f5a8, emissive: 0x2ea86f, emissiveIntensity: 0.9 })
      );
      stripe.position.y = 0.08;
      g.add(body, stripe);
      this.spawnProp(`battery_${i}`, 'battery', 'NP-F550 Battery', g, bx, bz, 0.24);
    });

    // 1 Interactive Laser Pointer Toy (right on Pavilion edge!)
    const laserG = new THREE.Group();
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.56, 12),
      new THREE.MeshStandardMaterial({ color: 0xe6e6e6, metalness: 0.72, roughness: 0.28 })
    );
    tube.rotation.x = Math.PI / 2;
    const tip = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff2b2b, emissiveIntensity: 1.4 })
    );
    tip.position.z = 0.29;
    laserG.add(tube, tip);
    this.spawnProp('laser_toy', 'laser', 'Laser Pointer', laserG, -1.6, 1.4, 0.2);
  }

  public getNearestProp(pos: THREE.Vector3, maxDist: number, excludeHeld = true): PhysicsProp | null {
    let best: PhysicsProp | null = null;
    let bestD = maxDist;
    for (const p of this.props) {
      if (p.consumed || (excludeHeld && p.held)) continue;
      const d = p.mesh.position.distanceTo(pos);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  public updateLaserBeam(active: boolean, origin: THREE.Vector3, target: THREE.Vector3): void {
    this.laserDotMesh.visible = active;
    this.laserBeamLine.visible = active;
    if (!active) return;
    this.laserDotMesh.position.copy(target);
    this.beamPositions[0] = origin.x;
    this.beamPositions[1] = origin.y;
    this.beamPositions[2] = origin.z;
    this.beamPositions[3] = target.x;
    this.beamPositions[4] = target.y;
    this.beamPositions[5] = target.z;
    (this.laserBeamLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public update(dt: number, elapsed: number): void {
    for (const p of this.props) {
      if (p.consumed || p.held) continue;

      // Apply gravity & velocity
      p.velocity.y -= 18.0 * dt;
      p.mesh.position.addScaledVector(p.velocity, dt);

      const g = this.terrain.getGroundInfo(p.mesh.position.x, p.mesh.position.z, p.mesh.position.y);
      const minY = Math.max(g.height, WATER_LEVEL - 0.1) + p.radius;

      if (p.mesh.position.y <= minY) {
        p.mesh.position.y = minY;
        if (p.velocity.y < -1.5) {
          p.velocity.y = -p.velocity.y * (p.kind === 'ball' ? 0.62 : 0.25);
        } else {
          p.velocity.y = 0;
        }
        // Slope roll for balls
        if (p.kind === 'ball') {
          p.velocity.x += g.normal.x * 14 * dt;
          p.velocity.z += g.normal.z * 14 * dt;
          p.mesh.rotation.x += p.velocity.z * dt * 2.0;
          p.mesh.rotation.z -= p.velocity.x * dt * 2.0;
        }
        const drag = p.kind === 'ball' ? 0.985 : 0.91;
        p.velocity.x *= Math.pow(drag, dt * 60);
        p.velocity.z *= Math.pow(drag, dt * 60);
      }

      if (p.kind === 'seed' || p.kind === 'relic') {
        p.mesh.rotation.y += dt * 1.4;
        if (Math.abs(p.velocity.y) < 0.05) {
          p.mesh.position.y = minY + Math.sin(elapsed * 3.0 + p.mesh.position.x) * 0.06;
        }
      }

      // Soft boundary keep-in
      const r = Math.hypot(p.mesh.position.x, p.mesh.position.z);
      if (r > 96) {
        p.mesh.position.x *= 96 / r;
        p.mesh.position.z *= 96 / r;
        p.velocity.multiplyScalar(-0.4);
      }
    }
  }
}
