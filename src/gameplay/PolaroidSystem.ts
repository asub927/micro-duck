import * as THREE from 'three';
import { BiomeId, POLAROID_PROMPTS, PolaroidPhoto } from '../types';
import { LandmarksBuilder } from '../world/LandmarksBuilder';
import { CompanionDuckAI } from '../robot/MicroDuckController';

export interface SubjectDetection {
  label: string;
  tag: string;
  promptId: string | null;
}

export class PolaroidSystem {
  public readonly photos: PolaroidPhoto[];
  public readonly completedPrompts: Set<string>;
  private readonly frustum = new THREE.Frustum();
  private readonly projScreen = new THREE.Matrix4();

  constructor(initialPhotos: PolaroidPhoto[], initialPrompts: string[]) {
    this.photos = [...initialPhotos];
    this.completedPrompts = new Set(initialPrompts);
  }

  /**
   * Analyzes what landmark or companion MicroDuck is currently framed inside Duck-Eye Camera!
   */
  public detectSubject(
    camera: THREE.PerspectiveCamera,
    landmarks: LandmarksBuilder,
    companions: CompanionDuckAI[],
    biome: BiomeId
  ): SubjectDetection {
    camera.updateMatrixWorld();
    this.projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen);

    const camPos = camera.position;

    // Prioritize nearby companions!
    for (const c of companions) {
      const p = c.controller.position.clone().add(new THREE.Vector3(0, 0.55, 0));
      if (camPos.distanceTo(p) < 22 && this.frustum.containsPoint(p)) {
        return { label: 'Companion MicroDuck', tag: 'companion', promptId: 'companion' };
      }
    }

    const checks: { pos: THREE.Vector3; dist: number; label: string; tag: string; promptId: string }[] = [
      { pos: landmarks.anchors.pavilionCenter, dist: 38, label: 'Robotics Pavilion', tag: 'pavilion', promptId: 'pavilion' },
      { pos: landmarks.anchors.pondCenter, dist: 45, label: 'Mirror Koi Pond', tag: 'pond', promptId: 'pond' },
      { pos: landmarks.anchors.skateparkCenter, dist: 45, label: 'Boardwalk Bowls', tag: 'skatepark', promptId: 'skatepark' },
      { pos: landmarks.anchors.greenhouseCenter, dist: 42, label: 'Glass Conservatory', tag: 'greenhouse', promptId: 'greenhouse' },
      { pos: landmarks.anchors.observatoryCenter, dist: 50, label: 'Brass Wind-Chimes', tag: 'chimes', promptId: 'chimes' },
      { pos: landmarks.anchors.soccerCenter, dist: 38, label: 'Clover Soccer Pitch', tag: 'soccer', promptId: 'soccer' },
      { pos: landmarks.anchors.coveCenter, dist: 48, label: 'Golden Cove', tag: 'cove', promptId: 'cove' },
    ];

    let best: SubjectDetection | null = null;
    let bestScore = Infinity;
    for (const ch of checks) {
      const d = camPos.distanceTo(ch.pos);
      if (d < ch.dist && this.frustum.containsPoint(ch.pos) && d < bestScore) {
        bestScore = d;
        best = { label: ch.label, tag: ch.tag, promptId: ch.promptId };
      }
    }
    if (best) return best;

    return {
      label: `Pollen Valley (${biome})`,
      tag: biome,
      promptId: null,
    };
  }

  /**
   * Synchronously renders the scene right before canvas readback so snapshots are NEVER blank!
   */
  public capture(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    landmarks: LandmarksBuilder,
    companions: CompanionDuckAI[],
    biome: BiomeId
  ): { photo: PolaroidPhoto; newPromptLabel: string | null } {
    renderer.render(scene, camera);

    // Downscale cleanly to 480x360 JPEG for crisp localStorage persistence
    const src = renderer.domElement;
    const out = document.createElement('canvas');
    out.width = 480;
    out.height = 360;
    const ctx = out.getContext('2d');
    if (ctx) {
      const srcRatio = src.width / Math.max(1, src.height);
      const targetRatio = 4 / 3;
      let sx = 0, sy = 0, sw = src.width, sh = src.height;
      if (srcRatio > targetRatio) {
        sw = src.height * targetRatio;
        sx = (src.width - sw) * 0.5;
      } else {
        sh = src.width / targetRatio;
        sy = (src.height - sh) * 0.5;
      }
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, 480, 360);
    }

    const dataUrl = out.toDataURL('image/jpeg', 0.85);
    const detected = this.detectSubject(camera, landmarks, companions, biome);

    let newPromptLabel: string | null = null;
    if (detected.promptId && !this.completedPrompts.has(detected.promptId)) {
      this.completedPrompts.add(detected.promptId);
      const pDef = POLAROID_PROMPTS.find((p) => p.id === detected.promptId);
      if (pDef) newPromptLabel = pDef.label;
    }

    const photo: PolaroidPhoto = {
      id: `pol_${Date.now()}`,
      dataUrl,
      title: detected.label,
      subjectTag: detected.tag,
      promptId: detected.promptId,
      biome,
      timestamp: Date.now(),
    };
    this.photos.unshift(photo);
    // Keep up to 16 newest Polaroids within localStorage limits
    if (this.photos.length > 16) this.photos.pop();

    return { photo, newPromptLabel };
  }
}
