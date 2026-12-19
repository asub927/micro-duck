import * as THREE from 'three';
import { getTerrainHeight, TerrainSystem } from './TerrainSystem';
import { loadArtTexture, loadTiledTexture } from './TextureProcessor';
import { ColorwayId, COLORWAYS, WATER_LEVEL } from '../types';

export interface ShrineNode {
  id: string;
  label: string;
  position: THREE.Vector3;
  ringMesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  scanned: boolean;
  requiresRelic?: boolean;
  unlockTarget?: 'bridge_pond' | 'bridge_cove' | 'rainbow' | 'skate_boost';
}

export interface SkateGateNode {
  index: number;
  position: THREE.Vector3;
  ringMesh: THREE.Mesh;
  passed: boolean;
}

export interface ChimeNode {
  id: string;
  pivot: THREE.Group;
  position: THREE.Vector3;
  freqHz: number;
  swingVel: number;
  swingAngle: number;
  rung: boolean;
  tubeMat: THREE.MeshStandardMaterial;
}

export interface PlanterNode {
  id: string;
  position: THREE.Vector3;
  group: THREE.Group;
  bloomGroup: THREE.Group;
  planted: boolean;
  bloomProgress: number;
}

export interface SoccerGoalDef {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  beaconMat: THREE.MeshStandardMaterial;
}

export interface LandmarkAnchors {
  pavilionCenter: THREE.Vector3;
  solarPad: THREE.Vector3;
  pondCenter: THREE.Vector3;
  skateparkCenter: THREE.Vector3;
  greenhouseCenter: THREE.Vector3;
  observatoryCenter: THREE.Vector3;
  coveCenter: THREE.Vector3;
  soccerCenter: THREE.Vector3;
}

export class LandmarksBuilder {
  public readonly group = new THREE.Group();
  public readonly shrines: ShrineNode[] = [];
  public readonly skateGates: SkateGateNode[] = [];
  public readonly chimes: ChimeNode[] = [];
  public readonly planters: PlanterNode[] = [];
  public readonly goals: SoccerGoalDef[] = [];
  public readonly anchors: LandmarkAnchors;

  private readonly pondBridgeGroup = new THREE.Group();
  private readonly coveBridgeGroup = new THREE.Group();
  private readonly rainbowMesh: THREE.Mesh;
  private pondBridgeTargetY = -1.6;
  private coveBridgeTargetY = -1.5;
  private solarRingMat!: THREE.MeshStandardMaterial;
  private readonly lanternMats: THREE.MeshStandardMaterial[] = [];
  private readonly lanternLights: THREE.PointLight[] = [];
  private readonly terrain: TerrainSystem;

  constructor(scene: THREE.Scene, terrain: TerrainSystem, anisotropy = 8) {
    this.terrain = terrain;
    this.group.name = 'PollenValleyLandmarks';

    this.anchors = {
      pavilionCenter: new THREE.Vector3(0, 4.35, -2),
      solarPad: new THREE.Vector3(4.2, 4.66, -3.2),
      pondCenter: new THREE.Vector3(-44, 0.2, 34),
      skateparkCenter: new THREE.Vector3(50, 2.9, 14),
      greenhouseCenter: new THREE.Vector3(-46, 3.0, -26),
      observatoryCenter: new THREE.Vector3(40, 13.8, -52),
      coveCenter: new THREE.Vector3(64, 0.6, 62),
      soccerCenter: new THREE.Vector3(0, 2.15, 34),
    };

    const cedarTex = loadTiledTexture('./assets/textures/tex_cedar_planks.png', 2, 2, anisotropy, '#b8875a');
    const stoneTex = loadTiledTexture('./assets/textures/tex_limestone_cobble.png', 2, 2, anisotropy, '#d4cab3');
    const consTex = loadTiledTexture('./assets/textures/tex_conservatory_stone.png', 2, 2, anisotropy, '#c89b80');

    const cedarMat = new THREE.MeshStandardMaterial({
      map: cedarTex.map,
      bumpMap: cedarTex.bumpMap,
      bumpScale: 0.11,
      roughness: 0.86,
      metalness: 0.02,
    });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x453122, roughness: 0.9, metalness: 0.02 });
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stoneTex.map,
      bumpMap: stoneTex.bumpMap,
      bumpScale: 0.13,
      roughness: 0.9,
      metalness: 0.02,
    });
    const consMat = new THREE.MeshStandardMaterial({
      map: consTex.map,
      bumpMap: consTex.bumpMap,
      bumpScale: 0.12,
      roughness: 0.85,
      metalness: 0.02,
    });

    this.buildRoboticsPavilion(cedarMat, darkWoodMat, anisotropy);
    this.buildMeadowSoccerPitch(darkWoodMat);
    this.buildBoardwalkSkatePark(cedarMat, darkWoodMat);
    this.buildGreenhouseRuins(consMat, stoneMat);
    this.buildObservatoryRidge(stoneMat);
    this.buildRisingBridges(stoneMat, cedarMat);
    this.rainbowMesh = this.buildGreenhouseRainbow();
    this.buildAllShrines(stoneMat);

    scene.add(this.group);
  }

  private addRamp(
    id: string,
    centerX: number,
    centerZ: number,
    width: number,
    length: number,
    yStart: number,
    yEnd: number,
    axis: 'x' | 'z',
    mat: THREE.Material,
    surfaceType: 'wood' | 'stone'
  ): void {
    const minX = centerX - (axis === 'x' ? length / 2 : width / 2);
    const maxX = centerX + (axis === 'x' ? length / 2 : width / 2);
    const minZ = centerZ - (axis === 'z' ? length / 2 : width / 2);
    const maxZ = centerZ + (axis === 'z' ? length / 2 : width / 2);

    const rise = yEnd - yStart;
    const slopeLen = Math.hypot(length, rise);
    const angle = Math.atan2(rise, length);

    const geo = new THREE.BoxGeometry(
      axis === 'x' ? slopeLen : width,
      0.34,
      axis === 'z' ? slopeLen : width
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(centerX, (yStart + yEnd) * 0.5 - 0.14, centerZ);
    if (axis === 'z') mesh.rotation.x = -angle;
    else mesh.rotation.z = angle;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    const nLen = Math.hypot(rise, length) || 1;
    const normal =
      axis === 'z'
        ? { x: 0, y: length / nLen, z: -rise / nLen }
        : { x: -rise / nLen, y: length / nLen, z: 0 };

    this.terrain.addCollider({
      id,
      minX,
      maxX,
      minZ,
      maxZ,
      baseY: Math.min(yStart, yEnd) - 2,
      isRamp: true,
      surfaceType,
      getTopY: (x, z) => {
        const t = axis === 'z' ? (z - minZ) / (maxZ - minZ) : (x - minX) / (maxX - minX);
        return yStart + (yEnd - yStart) * Math.max(0, Math.min(1, t));
      },
      getNormal: () => normal,
    });
  }

  private buildRoboticsPavilion(
    cedarMat: THREE.Material,
    darkWoodMat: THREE.Material,
    anisotropy: number
  ): void {
    const pav = new THREE.Group();
    const baseY = 4.35;
    pav.position.set(0, baseY, -2);

    // Timber deck platform
    const deck = new THREE.Mesh(new THREE.BoxGeometry(16, 0.55, 13), cedarMat);
    deck.position.set(0, 0.02, 0);
    deck.receiveShadow = true;
    deck.castShadow = true;
    pav.add(deck);

    this.terrain.addCollider({
      id: 'pavilion_deck',
      minX: -8,
      maxX: 8,
      minZ: -8.5,
      maxZ: 4.5,
      baseY: baseY - 1,
      getTopY: () => baseY + 0.3,
      getNormal: () => ({ x: 0, y: 1, z: 0 }),
      surfaceType: 'wood',
    });

    // Front ramp descending toward Clover Meadow (+Z)
    this.addRamp('pavilion_ramp_s', 0, 7.2, 5.2, 5.6, baseY + 0.3, getTerrainHeight(0, 10.0), 'z', cedarMat, 'wood');
    // Side ramps to Greenhouse (-X) and Observatory (+X)
    this.addRamp('pavilion_ramp_w', -10.5, -2, 4.4, 5.2, getTerrainHeight(-13.1, -2), baseY + 0.3, 'x', cedarMat, 'wood');
    this.addRamp('pavilion_ramp_e', 10.5, -2, 4.4, 5.2, baseY + 0.3, getTerrainHeight(13.1, -2), 'x', cedarMat, 'wood');

    // Pergola timber pillars & airy glass-slat roof beams
    const posts: [number, number][] = [
      [-6.8, -5.2],
      [6.8, -5.2],
      [-6.8, 3.2],
      [6.8, 3.2],
    ];
    for (const [px, pz] of posts) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.46, 5.2, 0.46), darkWoodMat);
      post.position.set(px, 2.85, pz);
      post.castShadow = true;
      pav.add(post);

      // Warm dusk-activated brass lantern hanging cleanly off each Pavilion corner pillar
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.14, 8), darkWoodMat);
      cap.position.set(px * 0.92, 4.4, pz * 0.9);
      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xffefc2,
        emissive: 0xffad42,
        emissiveIntensity: 0.25,
        roughness: 0.25,
      });
      this.lanternMats.push(bulbMat);
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.34, 8), bulbMat);
      bulb.position.set(px * 0.92, 4.18, pz * 0.9);
      pav.add(cap, bulb);
      if (px > 0 && pz > 0) {
        const pl = new THREE.PointLight(0xffb85c, 0.0, 18, 1.8);
        pl.position.set(px * 0.92, 4.1, pz * 0.9);
        this.lanternLights.push(pl);
        pav.add(pl);
      }
    }

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6f6fa,
      transparent: true,
      opacity: 0.24,
      roughness: 0.12,
      metalness: 0.08,
    });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.14, 10.2), glassMat);
    canopy.position.set(0, 5.45, -1);
    pav.add(canopy);

    for (let z = -5.6; z <= 3.6; z += 1.52) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(15.8, 0.26, 0.28), darkWoodMat);
      beam.position.set(0, 5.3, z);
      beam.castShadow = true;
      pav.add(beam);
    }

    // Glowing Solar Charging Pad on right side of deck
    const padBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.9, 0.14, 24),
      new THREE.MeshStandardMaterial({ color: 0x262d34, roughness: 0.5, metalness: 0.4 })
    );
    padBase.position.set(4.2, 0.32, -1.2);
    pav.add(padBase);
    this.solarRingMat = new THREE.MeshStandardMaterial({
      color: 0x62f5a8,
      emissive: 0x2ea86f,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });
    const padRing = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.08, 10, 32), this.solarRingMat);
    padRing.rotation.x = Math.PI / 2;
    padRing.position.set(4.2, 0.42, -1.2);
    pav.add(padRing);

    // Mounted real Nano Banana Blueprint Poster on Pavilion back wall frame!
    const frameBack = new THREE.Mesh(new THREE.BoxGeometry(4.0, 5.0, 0.22), darkWoodMat);
    frameBack.position.set(-3.4, 2.75, -5.0);
    frameBack.castShadow = true;
    pav.add(frameBack);

    const bpTex = loadArtTexture('./assets/art/poster_blueprint.png', anisotropy);
    const bpPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.45, 4.55),
      new THREE.MeshStandardMaterial({ map: bpTex, roughness: 0.55 })
    );
    bpPlane.position.set(-3.4, 2.75, -4.87);
    pav.add(bpPlane);

    // Mounted Valley Trail Map easel near the front-left corner
    const mapFrame = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.7, 0.18), darkWoodMat);
    mapFrame.position.set(-4.8, 1.85, 2.5);
    mapFrame.rotation.y = 0.58;
    mapFrame.castShadow = true;

    const mapTex = loadArtTexture('./assets/art/sign_valley_map.png', anisotropy);
    const mapPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 2.35),
      new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.65 })
    );
    mapPlane.position.set(0, 0, 0.10);
    mapFrame.add(mapPlane);
    pav.add(mapFrame);

    // Decorative Yellow Roller Skate Rack near front-right
    const rackBase = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.28, 0.85), darkWoodMat);
    rackBase.position.set(4.5, 0.42, 2.7);
    pav.add(rackBase);
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf7cf2c, roughness: 0.4 });
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xff6b2b, roughness: 0.45 });
    for (const sx of [-0.55, 0.55]) {
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.28, 0.38), yellowMat);
      boot.position.set(4.5 + sx, 0.72, 2.7);
      pav.add(boot);
      for (const wx of [-0.22, 0.22]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.46, 12), orangeMat);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(4.5 + sx + wx, 0.58, 2.7);
        pav.add(wheel);
      }
    }

    // 4-colorway swatch totems flanking the blueprint
    const cids: ColorwayId[] = ['cream', 'graphite', 'lavender', 'sky'];
    cids.forEach((cid, i) => {
      const spec = COLORWAYS[cid];
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.36, 0.55, 16),
        new THREE.MeshStandardMaterial({ color: spec.shell, roughness: 0.45 })
      );
      ped.position.set(0.2 + i * 0.95, 0.58, -4.6);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.12, 16),
        new THREE.MeshStandardMaterial({ color: spec.trim, roughness: 0.35 })
      );
      cap.position.set(0.2 + i * 0.95, 0.9, -4.6);
      pav.add(ped, cap);
    });

    this.group.add(pav);
  }

  private buildMeadowSoccerPitch(woodMat: THREE.Material): void {
    const pitchY = getTerrainHeight(0, 34);
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xf7f5ec, transparent: true, opacity: 0.65 });
    const centerRing = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.88, 32), lineMat);
    centerRing.rotation.x = -Math.PI / 2;
    centerRing.position.set(0, pitchY + 0.06, 34);
    this.group.add(centerRing);

    const buildGoal = (gx: number, id: string) => {
      const g = new THREE.Group();
      const gy = getTerrainHeight(gx, 34);
      g.position.set(gx, gy, 34);

      const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.0, 10), woodMat);
      postL.position.set(0, 1.5, -2.8);
      postL.castShadow = true;
      const postR = postL.clone();
      postR.position.set(0, 1.5, 2.8);
      const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 5.8, 10), woodMat);
      crossbar.rotation.x = Math.PI / 2;
      crossbar.position.set(0, 3.0, 0);
      crossbar.castShadow = true;

      const netMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        wireframe: true,
        transparent: true,
        opacity: 0.42,
      });
      const backNet = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.0, 5.6), netMat);
      backNet.position.set(gx > 0 ? 0.75 : -0.75, 1.5, 0);

      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xff6b2b,
        emissiveIntensity: 0.4,
      });
      const bL = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), beaconMat);
      bL.position.set(0, 3.22, -2.8);
      const bR = bL.clone();
      bR.position.set(0, 3.22, 2.8);

      g.add(postL, postR, crossbar, backNet, bL, bR);
      this.group.add(g);

      this.goals.push({
        id,
        minX: gx > 0 ? gx - 0.1 : gx - 1.8,
        maxX: gx > 0 ? gx + 1.8 : gx + 0.1,
        minZ: 31.2,
        maxZ: 36.8,
        maxY: gy + 3.0,
        beaconMat,
      });
    };

    buildGoal(-10.5, 'goal_west');
    buildGoal(10.5, 'goal_east');
  }

  private buildBoardwalkSkatePark(cedarMat: THREE.Material, darkWoodMat: THREE.Material): void {
    const cx = 50;
    const cz = 14;
    const deckY = 3.05;

    // Central raised cedar skate plaza
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(24, 0.55, 22), cedarMat);
    plaza.position.set(cx, deckY - 0.25, cz);
    plaza.receiveShadow = true;
    plaza.castShadow = true;
    this.group.add(plaza);

    this.terrain.addCollider({
      id: 'skate_plaza',
      minX: cx - 12,
      maxX: cx + 12,
      minZ: cz - 11,
      maxZ: cz + 11,
      baseY: deckY - 1.2,
      getTopY: () => deckY + 0.02,
      getNormal: () => ({ x: 0, y: 1, z: 0 }),
      surfaceType: 'wood',
    });

    // Entry ramp from meadow (-X)
    this.addRamp('skate_entry_w', cx - 15.2, cz, 7.0, 6.6, getTerrainHeight(cx - 18.5, cz), deckY + 0.02, 'x', cedarMat, 'wood');
    // South exit ramp toward Golden Cove (+Z)
    this.addRamp('skate_exit_s', cx, cz + 14.5, 6.4, 7.0, deckY + 0.02, getTerrainHeight(cx, cz + 18.0), 'z', cedarMat, 'wood');

    // Signature Half-Pipe Launch Ramps (on plaza!)
    this.addRamp('skate_ramp_n', cx, cz - 7.4, 12.0, 5.2, deckY + 0.02, deckY + 2.4, 'z', darkWoodMat, 'wood');
    this.addRamp('skate_ramp_e', cx + 7.6, cz + 1.5, 10.0, 5.2, deckY + 0.02, deckY + 2.6, 'x', darkWoodMat, 'wood');
    // Fun central spine kicker (double-sided)
    this.addRamp('skate_kicker_w', cx - 4.2, cz + 2.0, 5.0, 4.2, deckY + 0.02, deckY + 1.35, 'x', cedarMat, 'wood');
    this.addRamp('skate_kicker_e', cx, cz + 2.0, 5.0, 4.2, deckY + 1.35, deckY + 0.02, 'x', cedarMat, 'wood');

    // 8 glowing Skate Boost / Time-Trial Gates in a fun loop around the park
    const gateCoords: [number, number, number, number][] = [
      [cx - 10, cz + 6.5, deckY + 1.4, 0],
      [cx - 4, cz + 2.0, deckY + 2.8, Math.PI / 2],
      [cx + 6.5, cz + 1.5, deckY + 2.6, Math.PI / 2],
      [cx + 8, cz - 6.5, deckY + 1.5, 0],
      [cx, cz - 8.2, deckY + 3.2, 0],
      [cx - 9, cz - 6.5, deckY + 1.4, Math.PI / 2],
      [cx - 10, cz, deckY + 1.4, 0],
      [cx, cz + 8.5, deckY + 1.4, Math.PI / 2],
    ];

    gateCoords.forEach(([gx, gz, gy, rotY], idx) => {
      const mat = new THREE.MeshStandardMaterial({
        color: idx === 0 ? 0xf7cf2c : 0x24d0d9,
        emissive: idx === 0 ? 0xffa800 : 0x0ca4b8,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      });
      const torus = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.14, 10, 28, Math.PI), mat);
      torus.position.set(gx, gy - 1.35, gz);
      torus.rotation.y = rotY;
      this.group.add(torus);

      this.skateGates.push({
        index: idx,
        position: new THREE.Vector3(gx, gy - 0.5, gz),
        ringMesh: torus,
        passed: false,
      });
    });
  }

  private buildGreenhouseRuins(consMat: THREE.Material, stoneMat: THREE.Material): void {
    const cx = -46;
    const cz = -26;
    const baseY = 3.0;
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b4d47, roughness: 0.55, metalness: 0.5 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8f3ea,
      transparent: true,
      opacity: 0.28,
      roughness: 0.1,
    });

    // Paved conservatory courtyard
    const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 16), consMat);
    floor.position.set(cx, baseY - 0.05, cz);
    floor.receiveShadow = true;
    this.group.add(floor);

    this.terrain.addCollider({
      id: 'greenhouse_floor',
      minX: cx - 10,
      maxX: cx + 10,
      minZ: cz - 8,
      maxZ: cz + 8,
      baseY: baseY - 1,
      getTopY: () => baseY + 0.15,
      getNormal: () => ({ x: 0, y: 1, z: 0 }),
      surfaceType: 'stone',
    });

    // 4 soaring arched iron-and-glass ribs
    for (let i = 0; i < 4; i++) {
      const rx = cx - 7.5 + i * 5.0;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.22, 8, 28, Math.PI), ironMat);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(rx, baseY + 0.1, cz);
      arch.castShadow = true;
      this.group.add(arch);

      if (i < 3) {
        const panel = new THREE.Mesh(
          new THREE.CylinderGeometry(7.15, 7.15, 4.9, 18, 1, true, 0, Math.PI),
          glassMat
        );
        panel.rotation.z = Math.PI / 2;
        panel.rotation.x = Math.PI / 2;
        panel.position.set(rx + 2.5, baseY + 0.1, cz);
        this.group.add(panel);
      }
    }

    // Authentic LOW CROUCH-ONLY stone archway tunnel (clearance = 0.86 units -> standing 1.0 blocked, crouched 0.58 glides through!)
    const archX = cx + 9.2;
    const archZ = cz + 2.5;
    const pillarL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.9), stoneMat);
    pillarL.position.set(archX, baseY + 1.1, archZ - 1.8);
    pillarL.castShadow = true;
    const pillarR = pillarL.clone();
    pillarR.position.set(archX, baseY + 1.1, archZ + 1.8);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.95, 4.5), stoneMat);
    lintel.position.set(archX, baseY + 1.48, archZ);
    lintel.castShadow = true;
    this.group.add(pillarL, pillarR, lintel);

    this.terrain.addCollider({
      id: 'crouch_arch_greenhouse',
      minX: archX - 0.7,
      maxX: archX + 0.7,
      minZ: archZ - 1.9,
      maxZ: archZ + 1.9,
      baseY: baseY + 0.88, // Passable while crouching!
      topY: baseY + 2.0,
      getTopY: () => baseY + 2.0,
      getNormal: () => ({ x: 0, y: 1, z: 0 }),
      surfaceType: 'stone',
      overheadArch: true,
    });

    // 6 Botanical Planter Beds (plant Golden Seeds carried in MicroDuck's beak!)
    const planterCoords: [number, number][] = [
      [cx - 5.5, cz - 4.2],
      [cx, cz - 4.2],
      [cx + 5.5, cz - 4.2],
      [cx - 5.5, cz + 4.2],
      [cx, cz + 4.2],
      [cx + 5.5, cz + 4.2],
    ];
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.96 });
    const petalPalette = [0xffcf40, 0xff7eb6, 0x62f5a8, 0x8ad8ff, 0xff9f43, 0xd4a4ff];

    planterCoords.forEach(([px, pz], idx) => {
      const grp = new THREE.Group();
      grp.position.set(px, baseY + 0.16, pz);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.5, 0.42, 16), consMat);
      rim.position.y = 0.2;
      rim.castShadow = true;
      rim.receiveShadow = true;
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 0.44, 16), soilMat);
      soil.position.y = 0.21;
      grp.add(rim, soil);

      // Hidden giant glowing sprout that animates up when planted
      const bloomGroup = new THREE.Group();
      bloomGroup.position.y = 0.4;
      bloomGroup.scale.setScalar(0.001);
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.22, 2.2, 8),
        new THREE.MeshStandardMaterial({ color: 0x3ea65b, roughness: 0.6 })
      );
      stem.position.y = 1.1;
      const flowerHead = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.95, 1),
        new THREE.MeshStandardMaterial({
          color: petalPalette[idx],
          emissive: petalPalette[idx],
          emissiveIntensity: 0.35,
          roughness: 0.38,
        })
      );
      flowerHead.scale.set(1.25, 0.52, 1.25);
      flowerHead.position.y = 2.35;
      bloomGroup.add(stem, flowerHead);
      grp.add(bloomGroup);
      this.group.add(grp);

      this.planters.push({
        id: `planter_${idx}`,
        position: new THREE.Vector3(px, baseY + 0.5, pz),
        group: grp,
        bloomGroup,
        planted: false,
        bloomProgress: 0,
      });
    });
  }

  private buildObservatoryRidge(stoneMat: THREE.Material): void {
    const cx = 40;
    const cz = -52;
    const topY = getTerrainHeight(cx, cz);

    // Circular limestone panoramic overlook terrace
    const terrace = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 11.2, 1.2, 24), stoneMat);
    terrace.position.set(cx, topY - 0.35, cz);
    terrace.receiveShadow = true;
    terrace.castShadow = true;
    this.group.add(terrace);

    this.terrain.addCollider({
      id: 'observatory_terrace',
      minX: cx - 9,
      maxX: cx + 9,
      minZ: cz - 9,
      maxZ: cz + 9,
      baseY: topY - 1.5,
      getTopY: () => topY + 0.25,
      getNormal: () => ({ x: 0, y: 1, z: 0 }),
      surfaceType: 'stone',
    });

    // Overhead timber-brass frame holding 5 resonant pentatonic wind-chimes!
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x4b3b2c, roughness: 0.72 });
    const freqs = [261.63, 293.66, 329.63, 392.0, 440.0]; // C major pentatonic

    freqs.forEach((freq, i) => {
      const a = -0.8 + i * 0.4;
      const gx = cx + Math.sin(a) * 5.2;
      const gz = cz + Math.cos(a) * 5.2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4.4, 8), frameMat);
      post.position.set(gx, topY + 2.3, gz);
      post.castShadow = true;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.18, 0.18), frameMat);
      arm.position.set(gx, topY + 4.4, gz);
      this.group.add(post, arm);

      const pivot = new THREE.Group();
      pivot.position.set(gx, topY + 4.35, gz);
      const len = 2.6 - i * 0.26;
      const tubeMat = new THREE.MeshStandardMaterial({
        color: 0xe6b94c,
        metalness: 0.82,
        roughness: 0.24,
        emissive: 0x4d3408,
        emissiveIntensity: 0.2,
      });
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, len, 14), tubeMat);
      tube.position.y = -len * 0.5 - 0.35;
      tube.castShadow = true;
      const striker = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xff6b2b, roughness: 0.4 })
      );
      striker.position.y = -len - 0.6;
      pivot.add(tube, striker);
      this.group.add(pivot);

      this.chimes.push({
        id: `chime_${i}`,
        pivot,
        position: new THREE.Vector3(gx, topY + 1.4, gz),
        freqHz: freq,
        swingVel: 0,
        swingAngle: 0,
        rung: false,
        tubeMat,
      });
    });
  }

  private buildRisingBridges(stoneMat: THREE.Material, cedarMat: THREE.Material): void {
    // 1. Koi Pond NFC Stepping-Stone Bridge (rises from water when pond shrine scanned)
    this.pondBridgeGroup.position.y = this.pondBridgeTargetY;
    for (let i = 0; i < 6; i++) {
      const bx = -28 - i * 4.4;
      const bz = 34 + Math.sin(i * 0.8) * 1.4;
      const stone = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.9, 1.5, 12), stoneMat);
      stone.position.set(bx, WATER_LEVEL - 0.5, bz);
      stone.receiveShadow = true;
      stone.castShadow = true;
      this.pondBridgeGroup.add(stone);

      this.terrain.addCollider({
        id: `pond_bridge_${i}`,
        minX: bx - 1.7,
        maxX: bx + 1.7,
        minZ: bz - 1.7,
        maxZ: bz + 1.7,
        baseY: WATER_LEVEL - 1,
        getTopY: () => WATER_LEVEL + 0.25,
        getNormal: () => ({ x: 0, y: 1, z: 0 }),
        surfaceType: 'stone',
        enabled: false,
      });
    }
    this.group.add(this.pondBridgeGroup);

    // 2. Golden Cove Cedar Pier Bridge (rises when cove shrine scanned)
    this.coveBridgeGroup.position.y = this.coveBridgeTargetY;
    for (let i = 0; i < 4; i++) {
      const bx = 62 + i * 3.8;
      const bz = 62 + i * 2.2;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.5, 3.6), cedarMat);
      plank.position.set(bx, WATER_LEVEL + 0.1, bz);
      plank.receiveShadow = true;
      plank.castShadow = true;
      this.coveBridgeGroup.add(plank);

      this.terrain.addCollider({
        id: `cove_bridge_${i}`,
        minX: bx - 1.8,
        maxX: bx + 1.8,
        minZ: bz - 1.8,
        maxZ: bz + 1.8,
        baseY: WATER_LEVEL - 0.5,
        getTopY: () => WATER_LEVEL + 0.35,
        getNormal: () => ({ x: 0, y: 1, z: 0 }),
        surfaceType: 'wood',
        enabled: false,
      });
    }
    this.group.add(this.coveBridgeGroup);
  }

  private buildGreenhouseRainbow(): THREE.Mesh {
    const geo = new THREE.TorusGeometry(13.5, 0.55, 8, 48, Math.PI);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd1e8,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(-46, 2.8, -26);
    mesh.rotation.y = Math.PI / 4;
    this.group.add(mesh);
    return mesh;
  }

  private buildAllShrines(stoneMat: THREE.Material): void {
    const defs: {
      id: string;
      label: string;
      x: number;
      z: number;
      unlockTarget?: ShrineNode['unlockTarget'];
      requiresRelic?: boolean;
    }[] = [
      { id: 'shrine_pavilion', label: 'Pavilion Welcome Tag', x: -3.2, z: 1.6 },
      { id: 'shrine_meadow_n', label: 'Meadow Clover Relay', x: 0, z: 21 },
      { id: 'shrine_meadow_s', label: 'Soccer Fanfare Tag', x: 0, z: 46 },
      { id: 'shrine_pond_east', label: 'Koi Bridge Beacon', x: -24, z: 33.5, unlockTarget: 'bridge_pond' },
      { id: 'shrine_pond_west', label: 'Hidden Lotus Shrine', x: -62, z: 38, requiresRelic: true },
      { id: 'shrine_greenhouse_entry', label: 'Conservatory Gate Tag', x: -35, z: -22, unlockTarget: 'rainbow' },
      { id: 'shrine_greenhouse_deep', label: 'Botanical Arch Tag', x: -56, z: -30 },
      { id: 'shrine_skate_entry', label: 'Boardwalk Boost Tag', x: 35, z: 14, unlockTarget: 'skate_boost' },
      { id: 'shrine_skate_deck', label: 'Half-Pipe Summit Tag', x: 58, z: 8 },
      { id: 'shrine_observatory_path', label: 'Switchback Marker', x: 24, z: -28 },
      { id: 'shrine_observatory_top', label: 'Wind-Chime Crown Tag', x: 40, z: -52 },
      { id: 'shrine_cove', label: 'Golden Cove Pier Tag', x: 56, z: 58, unlockTarget: 'bridge_cove' },
    ];

    const colScan = 0x24d0d9;
    for (const def of defs) {
      const ground = this.terrain.getGroundInfo(def.x, def.z, 25);
      const g = new THREE.Group();
      g.position.set(def.x, ground.height, def.z);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.82, 0.72, 8), stoneMat);
      base.position.y = 0.36;
      base.castShadow = true;
      base.receiveShadow = true;

      const coreMat = new THREE.MeshStandardMaterial({
        color: def.requiresRelic ? 0xffb347 : colScan,
        emissive: def.requiresRelic ? 0xff6b2b : 0x0ea6b8,
        emissiveIntensity: 0.75,
        roughness: 0.28,
      });
      const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), coreMat);
      coreMesh.position.y = 1.38;
      coreMesh.castShadow = true;

      const ringMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: def.requiresRelic ? 0xff6b2b : colScan,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.75,
      });
      const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.055, 8, 28), ringMat);
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.position.y = 0.78;

      g.add(base, coreMesh, ringMesh);
      this.group.add(g);

      this.shrines.push({
        id: def.id,
        label: def.label,
        position: new THREE.Vector3(def.x, ground.height + 0.9, def.z),
        ringMesh,
        coreMesh,
        scanned: false,
        requiresRelic: def.requiresRelic,
        unlockTarget: def.unlockTarget,
      });
    }
  }

  public unlockBridge(target: 'bridge_pond' | 'bridge_cove' | 'rainbow'): void {
    if (target === 'bridge_pond') {
      this.pondBridgeTargetY = 0.0;
      for (let i = 0; i < 6; i++) {
        const c = this.terrain.getCollider(`pond_bridge_${i}`);
        if (c) c.enabled = true;
      }
    } else if (target === 'bridge_cove') {
      this.coveBridgeTargetY = 0.0;
      for (let i = 0; i < 4; i++) {
        const c = this.terrain.getCollider(`cove_bridge_${i}`);
        if (c) c.enabled = true;
      }
    } else if (target === 'rainbow') {
      (this.rainbowMesh.material as THREE.MeshBasicMaterial).opacity = 0.42;
    }
  }

  public markShrineScanned(shrine: ShrineNode): void {
    shrine.scanned = true;
    const cm = shrine.coreMesh.material as THREE.MeshStandardMaterial;
    cm.color.setHex(0x62f5a8);
    cm.emissive.setHex(0x2ea86f);
    cm.emissiveIntensity = 1.25;
    const rm = shrine.ringMesh.material as THREE.MeshStandardMaterial;
    rm.emissive.setHex(0x2ea86f);
    if (shrine.unlockTarget === 'bridge_pond' || shrine.unlockTarget === 'bridge_cove' || shrine.unlockTarget === 'rainbow') {
      this.unlockBridge(shrine.unlockTarget);
    }
  }

  public update(dt: number, elapsed: number, nightFactor = 0): void {
    // Warm golden lanterns glow smoothly as sunset fades to twilight
    const lGlow = 0.2 + nightFactor * 2.2;
    for (const lm of this.lanternMats) lm.emissiveIntensity = lGlow;
    for (const ll of this.lanternLights) ll.intensity = nightFactor * 7.5;
    // Animate rising NFC bridges smoothly
    this.pondBridgeGroup.position.y += (this.pondBridgeTargetY - this.pondBridgeGroup.position.y) * Math.min(1, dt * 2.2);
    this.coveBridgeGroup.position.y += (this.coveBridgeTargetY - this.coveBridgeGroup.position.y) * Math.min(1, dt * 2.2);

    // Pulse solar pad
    this.solarRingMat.emissiveIntensity = 1.15 + Math.sin(elapsed * 2.8) * 0.4;

    // Float & spin shrine cores
    for (let i = 0; i < this.shrines.length; i++) {
      const s = this.shrines[i];
      s.coreMesh.rotation.y += dt * (s.scanned ? 1.8 : 0.85);
      s.coreMesh.position.y = 1.38 + Math.sin(elapsed * 2.2 + i) * 0.14;
      s.ringMesh.rotation.z += dt * 0.5;
    }

    // Wind-chime damped pendulum physics
    for (const c of this.chimes) {
      const spring = -9.5 * c.swingAngle - 1.4 * c.swingVel;
      c.swingVel += spring * dt;
      c.swingAngle += c.swingVel * dt;
      c.pivot.rotation.z = c.swingAngle;
      c.pivot.rotation.x = Math.sin(elapsed * 0.7) * 0.03;
      if (c.rung) {
        c.tubeMat.emissiveIntensity = 0.55 + Math.sin(elapsed * 3.5) * 0.18;
      }
    }

    // Botanical planter sprout animation
    for (const p of this.planters) {
      if (p.planted && p.bloomProgress < 1) {
        p.bloomProgress = Math.min(1, p.bloomProgress + dt * 0.85);
        const ease = 1 - Math.pow(1 - p.bloomProgress, 3);
        p.bloomGroup.scale.setScalar(Math.max(0.001, ease));
      } else if (p.planted) {
        p.bloomGroup.rotation.z = Math.sin(elapsed * 1.4) * 0.05;
      }
    }

    // Gentle rainbow shimmer
    const rMat = this.rainbowMesh.material as THREE.MeshBasicMaterial;
    if (rMat.opacity > 0.02) {
      rMat.color.setHSL((elapsed * 0.06) % 1, 0.78, 0.75);
    }
  }
}
