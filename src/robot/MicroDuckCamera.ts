import * as THREE from 'three';
import { TerrainSystem } from '../world/TerrainSystem';
import { MicroDuckController } from './MicroDuckController';

export class MicroDuckCamera {
  public readonly camera: THREE.PerspectiveCamera;
  public yaw = Math.PI; // looking from +Z toward pavilion / duck front
  public pitch = 0.28;
  public distance = 5.4;
  public duckEyeMode = false;
  public headLookYaw = 0;
  public headLookPitch = 0;

  private readonly currentPos = new THREE.Vector3(2.8, 6.2, 6.5);
  private readonly currentLook = new THREE.Vector3(0, 5.2, 2.0);
  private shakeTime = 0;
  private shakeIntensity = 0;
  private titleAngle = 0.58;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(54, aspect, 0.1, 320);
  }

  public addShake(intensity: number, duration = 0.22): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  public orbit(dx: number, dy: number): void {
    if (this.duckEyeMode) {
      this.headLookYaw = Math.max(-0.95, Math.min(0.95, this.headLookYaw - dx * 0.005));
      this.headLookPitch = Math.max(-0.52, Math.min(0.55, this.headLookPitch + dy * 0.005));
      return;
    }
    this.yaw -= dx * 0.0055;
    this.pitch = Math.max(0.06, Math.min(1.05, this.pitch + dy * 0.0045));
  }

  public zoom(delta: number): void {
    this.distance = Math.max(2.6, Math.min(11.5, this.distance + delta * 0.004));
  }

  public setDuckEyeMode(on: boolean): void {
    this.duckEyeMode = on;
    if (on) {
      this.headLookYaw = 0;
      this.headLookPitch = 0;
    }
  }

  public update(
    dt: number,
    controller: MicroDuckController,
    terrain: TerrainSystem,
    isTitleScreen: boolean
  ): void {
    if (isTitleScreen) {
      // Adorable 3/4 hero close-up (inspired by closeup.webp!) showing off the arched dome head, eye ring & digitigrade legs!
      this.titleAngle += dt * 0.14;
      const sway = Math.sin(this.titleAngle) * 0.48 + 0.52;
      const target = controller.position.clone().add(new THREE.Vector3(-0.72, 0.52, -0.1));
      const camPos = new THREE.Vector3(
        controller.position.x + Math.sin(sway) * 2.15 + 0.28,
        controller.position.y + 0.72 + Math.sin(this.titleAngle * 0.7) * 0.08,
        controller.position.z + Math.cos(sway) * 2.25
      );
      this.currentPos.lerp(camPos, Math.min(1, dt * 4));
      this.currentLook.lerp(target, Math.min(1, dt * 4));
      this.camera.fov += (44 - this.camera.fov) * Math.min(1, dt * 4);
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLook);
      return;
    }

    if (this.duckEyeMode) {
      // True Duck-Eye wide-angle camera attached to MicroDuck's front camera lens!
      const anchorPos = new THREE.Vector3();
      const anchorQuat = new THREE.Quaternion();
      controller.model.cameraAnchor.getWorldPosition(anchorPos);
      controller.model.cameraAnchor.getWorldQuaternion(anchorQuat);

      const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(anchorQuat);
      this.camera.fov += (80 - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(anchorPos);
      this.camera.lookAt(anchorPos.clone().addScaledVector(forward, 10));
      return;
    }

    // Dynamic FOV widens slightly while carving fast on yellow roller skates!
    const hSpeed = Math.hypot(controller.velocity.x, controller.velocity.z);
    const targetFov = controller.skatesOn ? 56 + Math.min(16, hSpeed * 1.15) : 54;
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5);
    this.camera.updateProjectionMatrix();

    const focus = controller.position.clone().add(new THREE.Vector3(0, 0.72, 0));
    const horiz = Math.cos(this.pitch) * this.distance;
    const ideal = new THREE.Vector3(
      focus.x + Math.sin(this.yaw) * horiz,
      focus.y + Math.sin(this.pitch) * this.distance + 0.55,
      focus.z + Math.cos(this.yaw) * horiz
    );

    // Keep camera above terrain
    const groundY = terrain.getGroundInfo(ideal.x, ideal.z, ideal.y + 4).height;
    if (ideal.y < groundY + 0.85) {
      ideal.y = groundY + 0.85;
    }

    this.currentPos.lerp(ideal, Math.min(1, dt * 8.5));
    this.currentLook.lerp(focus, Math.min(1, dt * 11.0));

    // Gentle juicy impact shake
    let sx = 0;
    let sy = 0;
    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      sx = (Math.random() - 0.5) * this.shakeIntensity;
      sy = (Math.random() - 0.5) * this.shakeIntensity;
      if (this.shakeTime <= 0) this.shakeIntensity = 0;
    }

    this.camera.position.set(this.currentPos.x + sx, this.currentPos.y + sy, this.currentPos.z);
    this.camera.lookAt(this.currentLook);
  }
}
