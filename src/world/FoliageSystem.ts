import * as THREE from 'three';
import { getBiomeAt, getTerrainHeight, isOnStonePath, TerrainSystem } from './TerrainSystem';
import { loadArtTexture, loadTiledTexture } from './TextureProcessor';
import { WATER_LEVEL } from '../types';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Smooth 3D pseudo-noise for organic displaced boulders (zero faceted low-poly look). */
function boulderNoise(x: number, y: number, z: number): number {
  return (
    Math.sin(x * 2.1 + y * 1.7) * 0.14 +
    Math.cos(y * 2.8 - z * 2.3) * 0.11 +
    Math.sin(z * 3.9 + x * 3.1) * 0.06
  );
}

export class FoliageSystem {
  public readonly group = new THREE.Group();
  private readonly uTime = { value: 0 };
  private readonly uDuckPos = { value: new THREE.Vector3(0, 0, 0) };
  public readonly lilypads: { x: number; z: number; radius: number; mesh: THREE.Mesh }[] = [];
  public readonly pollenMotes: THREE.Points;
  private readonly pollenBase: Float32Array;
  private readonly pollenPhases: Float32Array;

  constructor(scene: THREE.Scene, terrain: TerrainSystem, anisotropy = 8) {
    this.group.name = 'PollenValleyFoliage';
    const rand = seededRand(1337);

    this.buildWindGrass(rand);
    this.buildCloverPatches(rand, anisotropy);
    this.buildFernClusters(rand, anisotropy);
    this.buildOrganicTreesAndBoulders(rand, terrain, anisotropy);
    this.buildWildflowers(rand);
    this.buildLilypads(terrain);
    const motes = this.buildPollenMotes(rand);
    this.pollenMotes = motes.points;
    this.pollenBase = motes.base;
    this.pollenPhases = motes.phases;

    scene.add(this.group);
  }

  private buildWindGrass(rand: () => number): void {
    const count = 8200;
    const bladeGeo = new THREE.PlaneGeometry(0.16, 0.62, 1, 3);
    bladeGeo.translate(0, 0.31, 0);
    const bp = bladeGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bp.count; i++) {
      const y = bp.getY(i);
      const t = y / 0.62;
      // Graceful curved taper matching natural meadow blades
      bp.setX(i, bp.getX(i) * (1.0 - t * 0.86));
      bp.setZ(i, t * t * 0.12);
    }
    bladeGeo.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uTime: this.uTime,
        uDuckPos: this.uDuckPos,
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uDuckPos;
        varying float vH;
        varying vec3 vColor;
        void main() {
          vH = clamp(position.y / 0.62, 0.0, 1.0);
          vec4 worldBase = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec3 p = position;

          float gust = sin(uTime * 1.45 + worldBase.x * 0.16 + worldBase.z * 0.12) * 0.5 + 0.5;
          float sway = sin(uTime * 2.1 + worldBase.x * 0.34 + worldBase.z * 0.25) * (0.09 + 0.08 * gust);
          p.x += sway * vH * vH;
          p.z += cos(uTime * 1.3 + worldBase.z * 0.38) * 0.045 * vH * vH;

          vec4 worldPos = modelMatrix * instanceMatrix * vec4(p, 1.0);

          // MicroDuck interactive proximity parting!
          vec2 toGrass = worldPos.xz - uDuckPos.xz;
          float d = length(toGrass);
          float dy = abs(worldBase.y - uDuckPos.y);
          if (d < 1.9 && d > 0.001 && dy < 1.8) {
            float push = (1.0 - d / 1.9) * 0.68 * vH;
            worldPos.xz += normalize(toGrass) * push;
            worldPos.y -= push * 0.36;
          }

          #ifdef USE_INSTANCING_COLOR
            vColor = instanceColor;
          #else
            vColor = vec3(0.32, 0.56, 0.24);
          #endif
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vH;
        varying vec3 vColor;
        void main() {
          // Ground contact ambient occlusion fading to warm sunlit tips
          vec3 rootAO = vColor * 0.42;
          vec3 sunlitTip = vColor * vec3(1.26, 1.24, 0.96);
          vec3 col = mix(rootAO, sunlitTip, smoothstep(0.0, 0.92, vH));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const mesh = new THREE.InstancedMesh(bladeGeo, mat, count);
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 5) {
      attempts++;
      const a = rand() * Math.PI * 2;
      const r = 6 + Math.sqrt(rand()) * 88;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = getTerrainHeight(x, z);
      if (y < WATER_LEVEL + 0.35 || y > 13.0) continue;
      if (isOnStonePath(x, z)) continue;

      const biome = getBiomeAt(x, z);
      if (biome === 'pavilion' && Math.hypot(x, z + 2) < 9.5) continue;
      if (biome === 'skatepark' && Math.hypot(x - 50, z - 14) < 16) continue;
      if (biome === 'observatory' && Math.hypot(x - 40, z + 52) < 10.5) continue;
      if (biome === 'cove' && y < 2.2) continue;
      if (biome === 'greenhouse' && Math.hypot(x + 46, z + 26) < 11) continue;
      if (Math.abs(x) < 10.5 && z > 25 && z < 43) continue;

      const scale = 0.52 + rand() * 0.95;
      dummy.position.set(x, y - 0.05, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, (rand() - 0.5) * 0.24);
      dummy.scale.set(scale * (0.85 + rand() * 0.45), scale, scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);

      // Natural olive/sage/emerald botanical variation
      col.setHSL(0.245 + (rand() - 0.5) * 0.065, 0.38 + rand() * 0.22, 0.34 + rand() * 0.16);
      mesh.setColorAt(placed, col);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
  }

  private buildCloverPatches(rand: () => number, anisotropy: number): void {
    const tex = loadArtTexture('./assets/textures/tex_clover_card.png', anisotropy);
    const geo = new THREE.PlaneGeometry(1.15, 1.15);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.45,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const count = 320;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < count * 5 && placed < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = 9 + Math.sqrt(rand()) * 72;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = getTerrainHeight(x, z);
      if (y < 0.65 || y > 11.5 || isOnStonePath(x, z)) continue;
      if (Math.hypot(x, z + 2) < 11) continue;
      if (Math.hypot(x - 50, z - 14) < 17) continue;
      if (Math.abs(x) < 11.5 && z > 24 && z < 44) continue;
      const s = 0.75 + rand() * 0.9;
      dummy.position.set(x, y + 0.06, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed++, dummy.matrix);
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);
  }

  private buildFernClusters(rand: () => number, anisotropy: number): void {
    const tex = loadArtTexture('./assets/textures/tex_fern_frond.png', anisotropy);
    const frondGeo = new THREE.PlaneGeometry(0.95, 1.35, 1, 3);
    frondGeo.translate(0, 0.65, 0);
    // Gentle outward botanical arch
    const fp = frondGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) {
      const t = fp.getY(i) / 1.35;
      fp.setZ(i, t * t * 0.58);
    }
    frondGeo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.42,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });

    const clusterCenters = 82;
    const frondsPer = 5;
    const mesh = new THREE.InstancedMesh(frondGeo, mat, clusterCenters * frondsPer);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    let placed = 0;

    for (let i = 0; i < clusterCenters * 4 && placed < clusterCenters * frondsPer; i++) {
      const a = rand() * Math.PI * 2;
      const r = 12 + rand() * 72;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = getTerrainHeight(x, z);
      if (y < 0.45 || y > 12.5 || isOnStonePath(x, z)) continue;
      if (Math.hypot(x, z + 2) < 12) continue;
      if (Math.hypot(x - 50, z - 14) < 18) continue;
      if (Math.abs(x) < 12 && z > 24 && z < 44) continue;

      const s = 0.75 + rand() * 0.65;
      for (let f = 0; f < frondsPer && placed < clusterCenters * frondsPer; f++) {
        dummy.position.set(x, y - 0.04, z);
        dummy.rotation.set(0.32 + rand() * 0.25, (f / frondsPer) * Math.PI * 2 + rand() * 0.4, 0);
        dummy.scale.setScalar(s * (0.85 + rand() * 0.3));
        dummy.updateMatrix();
        mesh.setMatrixAt(placed++, dummy.matrix);
      }
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);
  }

  private buildOrganicTreesAndBoulders(
    rand: () => number,
    terrain: TerrainSystem,
    anisotropy: number
  ): void {
    const barkTex = loadTiledTexture('./assets/textures/tex_bark_realistic.png', 1.5, 3, anisotropy, '#4a3525');
    const trunkMat = new THREE.MeshStandardMaterial({
      map: barkTex.map,
      bumpMap: barkTex.bumpMap,
      bumpScale: 0.16,
      roughness: 0.94,
      metalness: 0.0,
    });

    const leafTex = loadArtTexture('./assets/textures/tex_leaf_cluster.png', anisotropy);
    const leafCardGeo = new THREE.PlaneGeometry(3.2, 3.2);
    const leafMaterials = [0xffffff, 0xe8f5d6, 0xd4e8c4, 0xbfd8b0].map(
      (tint) =>
        new THREE.MeshStandardMaterial({
          map: leafTex,
          color: tint,
          alphaTest: 0.42,
          roughness: 0.82,
          metalness: 0.0,
          side: THREE.DoubleSide,
        })
    );

    const rockTex = loadTiledTexture('./assets/textures/tex_rock_mossy.png', 2, 2, anisotropy, '#72756e');
    const rockMat = new THREE.MeshStandardMaterial({
      map: rockTex.map,
      bumpMap: rockTex.bumpMap,
      bumpScale: 0.14,
      roughness: 0.92,
      metalness: 0.02,
    });

    const treePositions: [number, number][] = [];
    for (let i = 0; i < 66; i++) {
      const a = (i / 66) * Math.PI * 2 + (rand() - 0.5) * 0.14;
      const ring = i < 32 ? 48 + rand() * 24 : 72 + rand() * 28;
      const x = Math.cos(a) * ring;
      const z = Math.sin(a) * ring;
      const y = getTerrainHeight(x, z);
      if (y < 0.7) continue;
      if (Math.hypot(x, z + 2) < 16) continue;
      if (Math.hypot(x - 50, z - 14) < 20) continue;
      if (Math.hypot(x + 46, z + 26) < 18) continue;
      if (Math.hypot(x - 40, z + 52) < 17) continue;
      if (Math.hypot(x - 68, z - 66) < 24) continue;
      if (isOnStonePath(x, z)) continue;
      treePositions.push([x, z]);
    }
    treePositions.push([-15, -10], [16, -8], [-22, 18], [22, 34], [-18, 48]);

    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.68, 5.2, 12);
    const branchGeo = new THREE.CylinderGeometry(0.11, 0.24, 3.2, 8);
    branchGeo.translate(0, 1.6, 0);

    // Build realistic branching trunks + layered botanical leaf cards (no icosahedron balls!)
    for (const [x, z] of treePositions) {
      const y = getTerrainHeight(x, z);
      const scale = 0.85 + rand() * 0.72;
      const tree = new THREE.Group();
      tree.position.set(x, y - 0.35, z);
      tree.scale.setScalar(scale);

      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 2.5;
      trunk.rotation.z = (rand() - 0.5) * 0.08;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      tree.add(trunk);

      const leafMat = leafMaterials[Math.floor(rand() * leafMaterials.length)];
      const branchCount = 4;
      for (let b = 0; b < branchCount; b++) {
        const ba = (b / branchCount) * Math.PI * 2 + rand() * 0.55;
        const bough = new THREE.Mesh(branchGeo, trunkMat);
        bough.position.set(0, 3.5 + rand() * 1.1, 0);
        bough.rotation.set(0.45 + rand() * 0.32, ba, 0);
        bough.castShadow = true;
        tree.add(bough);

        // Tip cluster of crossed botanical leaf cards for lush dappled sunlight from every angle!
        const tipX = Math.sin(ba) * Math.sin(0.6) * 2.4;
        const tipZ = Math.cos(ba) * Math.sin(0.6) * 2.4;
        const tipY = 5.4 + rand() * 1.25;
        for (let c = 0; c < 4; c++) {
          const card = new THREE.Mesh(leafCardGeo, leafMat);
          const cs = 0.95 + rand() * 0.55;
          card.scale.setScalar(cs);
          card.position.set(
            tipX + (rand() - 0.5) * 1.4,
            tipY + (rand() - 0.5) * 1.0,
            tipZ + (rand() - 0.5) * 1.4
          );
          card.rotation.set((rand() - 0.5) * 0.85, (c / 4) * Math.PI + rand() * 0.6, (rand() - 0.5) * 0.5);
          card.castShadow = true;
          card.receiveShadow = true;
          tree.add(card);
        }
      }

      // Crown top leaf cards
      for (let top = 0; top < 4; top++) {
        const card = new THREE.Mesh(leafCardGeo, leafMat);
        card.scale.setScalar(1.25 + rand() * 0.35);
        card.position.set((rand() - 0.5) * 1.3, 6.8 + rand() * 0.8, (rand() - 0.5) * 1.3);
        card.rotation.set(0.25 + (rand() - 0.5) * 0.6, top * (Math.PI / 4) + rand() * 0.5, 0);
        card.castShadow = true;
        tree.add(card);
      }

      this.group.add(tree);

      const cr = 0.68 * scale;
      terrain.addCollider({
        id: `tree_${Math.round(x)}_${Math.round(z)}`,
        minX: x - cr,
        maxX: x + cr,
        minZ: z - cr,
        maxZ: z + cr,
        baseY: y - 1,
        topY: y + 5,
        getTopY: () => y + 5,
        getNormal: () => ({ x: 0, y: 1, z: 0 }),
        surfaceType: 'wood',
        solidWall: true,
      });
    }

    // Smooth organic fBM-displaced mossy boulders (replaces faceted dodecahedrons!)
    const rockGeo = new THREE.SphereGeometry(1.0, 14, 10);
    const rp = rockGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rp.count; i++) {
      const vx = rp.getX(i);
      const vy = rp.getY(i);
      const vz = rp.getZ(i);
      const d = 1.0 + boulderNoise(vx, vy, vz);
      rp.setXYZ(i, vx * d, vy * d * 0.72, vz * d);
    }
    rockGeo.computeVertexNormals();

    for (let i = 0; i < 34; i++) {
      const a = rand() * Math.PI * 2;
      const r = 18 + rand() * 72;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = getTerrainHeight(x, z);
      if (y < 0.2 || isOnStonePath(x, z)) continue;
      if (Math.hypot(x - 50, z - 14) < 17) continue;
      if (Math.abs(x) < 13 && z > 24 && z < 44) continue;

      const s = 0.65 + rand() * 1.18;
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(x, y + s * 0.16, z);
      rock.scale.set(s * (1.05 + rand() * 0.4), s, s * (0.9 + rand() * 0.35));
      rock.rotation.set(rand() * 0.2, rand() * Math.PI * 2, rand() * 0.2);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.group.add(rock);
    }
  }

  private buildWildflowers(rand: () => number): void {
    const count = 420;
    const petalGeo = new THREE.CircleGeometry(0.16, 7);
    petalGeo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.65, side: THREE.DoubleSide });
    const mesh = new THREE.InstancedMesh(petalGeo, mat, count);
    const dummy = new THREE.Object3D();
    const palette = [0xffe066, 0xfff8e6, 0xffa48c, 0xcab8ff, 0x99d9ff];
    const col = new THREE.Color();

    let placed = 0;
    for (let i = 0; i < count * 4 && placed < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = 10 + Math.sqrt(rand()) * 76;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = getTerrainHeight(x, z);
      if (y < 0.7 || y > 11.5 || isOnStonePath(x, z)) continue;
      if (Math.hypot(x, z + 2) < 11) continue;
      if (Math.hypot(x - 50, z - 14) < 17) continue;
      if (Math.abs(x) < 11.5 && z > 24 && z < 44) continue;

      dummy.position.set(x, y + 0.36 + rand() * 0.14, z);
      dummy.rotation.set((rand() - 0.5) * 0.5, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
      dummy.scale.setScalar(0.8 + rand() * 0.55);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      col.setHex(palette[Math.floor(rand() * palette.length)]);
      mesh.setColorAt(placed, col);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
  }

  private buildLilypads(terrain: TerrainSystem): void {
    const padMat = new THREE.MeshStandardMaterial({ color: 0x3b7a42, roughness: 0.58 });
    const lotusMat = new THREE.MeshStandardMaterial({
      color: 0xffc4dc,
      roughness: 0.42,
      emissive: 0x2e101c,
      emissiveIntensity: 0.18,
    });

    const coords: [number, number, number, boolean][] = [
      [-35, 31, 2.2, true],
      [-39, 36, 2.4, false],
      [-45, 38, 2.1, true],
      [-50, 32, 2.3, false],
      [-42, 27, 1.9, true],
      [-54, 40, 2.0, false],
      [-33, 41, 2.0, true],
    ];

    coords.forEach(([x, z, radius, hasFlower], idx) => {
      const geo = new THREE.CylinderGeometry(radius, radius * 0.96, 0.14, 24, 1, false, 0.22, Math.PI * 1.88);
      const mesh = new THREE.Mesh(geo, padMat);
      mesh.position.set(x, WATER_LEVEL + 0.08, z);
      mesh.rotation.y = idx * 1.1;
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      this.group.add(mesh);

      if (hasFlower) {
        const flower = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.5, 8), lotusMat);
        flower.rotation.x = Math.PI;
        flower.position.set(0.35, 0.3, 0.2);
        mesh.add(flower);
      }

      this.lilypads.push({ x, z, radius, mesh });

      terrain.addCollider({
        id: `lilypad_${idx}`,
        minX: x - radius * 0.9,
        maxX: x + radius * 0.9,
        minZ: z - radius * 0.9,
        maxZ: z + radius * 0.9,
        baseY: WATER_LEVEL - 0.1,
        getTopY: () => WATER_LEVEL + 0.16,
        getNormal: () => ({ x: 0, y: 1, z: 0 }),
        surfaceType: 'grass',
      });
    });
  }

  private buildPollenMotes(rand: () => number): {
    points: THREE.Points;
    base: Float32Array;
    phases: Float32Array;
  } {
    const count = 220;
    const positions = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = 3 + Math.sqrt(rand()) * 65;
      const px = Math.cos(a) * r;
      const pz = Math.sin(a) * r + 8;
      const py = getTerrainHeight(px, pz) + 0.6 + rand() * 5.2;
      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;
      base[i * 3] = px;
      base[i * 3 + 1] = py;
      base[i * 3 + 2] = pz;
      phases[i] = rand() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xfff3c8,
      size: 0.14,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    this.group.add(points);
    return { points, base, phases };
  }

  public update(elapsed: number, duckPos: THREE.Vector3): void {
    this.uTime.value = elapsed;
    this.uDuckPos.value.copy(duckPos);

    for (let i = 0; i < this.lilypads.length; i++) {
      const lp = this.lilypads[i];
      lp.mesh.position.y = WATER_LEVEL + 0.08 + Math.sin(elapsed * 1.3 + i * 1.1) * 0.035;
    }

    // Gentle sunlit floating pollen/dust motes across Pollen Valley
    const pos = this.pollenMotes.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.pollenPhases.length; i++) {
      const p = this.pollenPhases[i];
      pos.setXYZ(
        i,
        this.pollenBase[i * 3] + Math.sin(elapsed * 0.45 + p) * 1.2,
        this.pollenBase[i * 3 + 1] + Math.sin(elapsed * 0.72 + p * 1.7) * 0.45,
        this.pollenBase[i * 3 + 2] + Math.cos(elapsed * 0.38 + p * 1.2) * 1.1
      );
    }
    pos.needsUpdate = true;
  }
}
