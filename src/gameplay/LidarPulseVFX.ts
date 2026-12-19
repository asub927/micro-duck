import * as THREE from 'three';

/**
 * Expanding holographic ST VL53L8CX Time-of-Flight depth-scan pulse wave.
 */
export class LidarPulseVFX {
  private readonly sphere: THREE.Mesh;
  private readonly groundRing: THREE.Mesh;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private active = false;
  private timer = 0;
  private readonly duration = 1.6;

  constructor(scene: THREE.Scene) {
    this.mat = new THREE.MeshBasicMaterial({
      color: 0x24d0d9,
      wireframe: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0, 2), this.mat);
    this.sphere.visible = false;
    scene.add(this.sphere);

    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0x62f5f5,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.groundRing = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.0, 48), this.ringMat);
    this.groundRing.rotation.x = -Math.PI / 2;
    this.groundRing.visible = false;
    scene.add(this.groundRing);
  }

  public trigger(origin: THREE.Vector3): void {
    this.active = true;
    this.timer = 0;
    this.sphere.position.copy(origin);
    this.sphere.scale.setScalar(0.5);
    this.sphere.visible = true;
    this.groundRing.position.set(origin.x, origin.y - 0.15, origin.z);
    this.groundRing.scale.setScalar(0.5);
    this.groundRing.visible = true;
  }

  public update(dt: number): void {
    if (!this.active) return;
    this.timer += dt;
    const p = this.timer / this.duration;
    if (p >= 1) {
      this.active = false;
      this.sphere.visible = false;
      this.groundRing.visible = false;
      return;
    }
    const eased = 1 - Math.pow(1 - p, 2.5);
    const radius = 0.6 + eased * 28.0;
    this.sphere.scale.setScalar(radius);
    this.mat.opacity = (1 - p) * 0.24;
    this.groundRing.scale.setScalar(radius * 1.15);
    this.ringMat.opacity = (1 - p) * 0.72;
  }
}
