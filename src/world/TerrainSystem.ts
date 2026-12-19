import * as THREE from 'three';
import { BiomeId, SurfaceType, WATER_LEVEL, WORLD_HALF } from '../types';
import { loadTiledTexture } from './TextureProcessor';

export interface SurfaceCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Bottom Y of the solid slab / structure */
  baseY: number;
  /** Height at (x, z) — constant for decks/lilypads, sloped for ramps */
  getTopY: (x: number, z: number) => number;
  /** Unit normal at (x, z) */
  getNormal: (x: number, z: number) => { x: number; y: number; z: number };
  surfaceType: SurfaceType;
  isRamp?: boolean;
  /** If true, MicroDuck can walk UNDER it when crouching (clearance = baseY - groundY) */
  overheadArch?: boolean;
  /** If true, blocks horizontally when standing above floor but cannot be climbed onto */
  solidWall?: boolean;
  topY?: number;
  enabled?: boolean;
}

export interface GroundInfo {
  height: number;
  normal: { x: number; y: number; z: number };
  surfaceType: SurfaceType;
  isRamp: boolean;
  colliderId: string | null;
  biome: BiomeId;
  inWater: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function gaussian(x: number, z: number, cx: number, cz: number, rx: number, rz: number): number {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return Math.exp(-(dx * dx + dz * dz));
}

function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number): number {
  return (
    valueNoise2D(x * 0.025, z * 0.025) * 0.55 +
    valueNoise2D(x * 0.06 + 11.3, z * 0.06 - 5.1) * 0.3 +
    valueNoise2D(x * 0.14 - 7.7, z * 0.14 + 3.9) * 0.15
  );
}

/**
 * Pure analytical terrain heightfield for Pollen Valley (260 x 260 units, 1 unit = 25 cm).
 * Shared cleanly across Three.js mesh generation, physics, foliage, wildlife, and unit tests.
 */
export function getTerrainHeight(x: number, z: number): number {
  // Base gently rolling valley meadow
  let h = 2.0 + (fbm(x, z) - 0.45) * 2.1;

  // 1. Robotics Pavilion Plateau (center-north overlook at (0, -2))
  const pavW = gaussian(x, z, 0, -2, 18, 16);
  h = h * (1 - pavW * 0.92) + 4.35 * (pavW * 0.92);

  // Smooth overlook ramp area from pavilion down toward meadow soccer bowl
  const rampBlend = gaussian(x, z, 0, 14, 14, 10);
  h = h * (1 - rampBlend * 0.45) + 2.9 * (rampBlend * 0.45);

  // 2. Clover Meadow & Soccer Pitch (flat central bowl at (0, 34))
  const meadowW = gaussian(x, z, 0, 34, 24, 19);
  h = h * (1 - meadowW * 0.92) + 2.15 * (meadowW * 0.92);

  // 3. Boardwalk Skate Park Plaza (east at (50, 14))
  const skateW = gaussian(x, z, 50, 14, 24, 22);
  h = h * (1 - skateW * 0.88) + 2.85 * (skateW * 0.88);

  // 4. Mirror Koi Pond Basin (south-west at (-44, 34)) -> drops below WATER_LEVEL (0.0)
  const pondDist = Math.hypot((x + 44) / 23, (z - 34) / 19);
  const pondCarve = 1 - smoothstep(0.42, 1.08, pondDist);
  h -= pondCarve * 4.9;
  // Gentle pond shore shelf
  const pondRim = Math.exp(-Math.pow((pondDist - 1.12) / 0.25, 2));
  h += pondRim * 0.38;

  // 5. Sunken Greenhouse Ruins Courtyard (north-west at (-46, -26))
  const greenW = gaussian(x, z, -46, -26, 22, 20);
  h = h * (1 - greenW * 0.88) + 3.0 * (greenW * 0.88);

  // 6. Wind-Chime Observatory Ridge (north-east at (40, -52)) -> scenic terraced summit
  const ridgeMain = gaussian(x, z, 40, -52, 25, 23);
  const ridgeTop = gaussian(x, z, 40, -52, 11, 11);
  h += ridgeMain * 10.6;
  // Flatten the stone summit terrace
  h = h * (1 - ridgeTop * 0.85) + 13.8 * (ridgeTop * 0.85);

  // 7. Golden Cove & Turquoise Lagoon (south-east at (62, 62))
  const beachDist = Math.hypot((x - 58) / 28, (z - 58) / 24);
  const beachFlatten = 1 - smoothstep(0.55, 1.15, beachDist);
  h = h * (1 - beachFlatten * 0.72) + 0.85 * (beachFlatten * 0.72);
  const coveDist = Math.hypot((x - 74) / 22, (z - 72) / 20);
  const coveCarve = 1 - smoothstep(0.32, 0.98, coveDist);
  h -= coveCarve * 3.4;

  // Natural sanctuary valley ring hills around the perimeter so the world feels cradled
  const edgeR = Math.hypot(x, z);
  const rim = smoothstep(88, 126, edgeR);
  h += rim * (11.0 + fbm(x * 1.4, z * 1.4) * 9.5);

  return h;
}

export function getTerrainNormal(x: number, z: number): { x: number; y: number; z: number } {
  const e = 0.55;
  const hL = getTerrainHeight(x - e, z);
  const hR = getTerrainHeight(x + e, z);
  const hD = getTerrainHeight(x, z - e);
  const hU = getTerrainHeight(x, z + e);
  const nx = hL - hR;
  const ny = 2 * e;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

export function getBiomeAt(x: number, z: number): BiomeId {
  if (Math.hypot(x - 0, z + 2) < 17) return 'pavilion';
  if (Math.hypot(x - 50, z - 14) < 25) return 'skatepark';
  if (Math.hypot(x + 44, z - 34) < 24) return 'pond';
  if (Math.hypot(x + 46, z + 26) < 23) return 'greenhouse';
  if (Math.hypot(x - 40, z + 52) < 24) return 'observatory';
  if (Math.hypot(x - 62, z - 60) < 28) return 'cove';
  return 'meadow';
}

export function getBaseSurfaceType(x: number, z: number): SurfaceType {
  const h = getTerrainHeight(x, z);
  if (h < WATER_LEVEL - 0.08) return 'water';
  const biome = getBiomeAt(x, z);
  if (biome === 'cove' && h < 2.2) return 'sand';
  if (biome === 'pond' && h < 0.75) return 'sand';
  if (biome === 'observatory' && Math.hypot(x - 40, z + 52) < 13) return 'stone';
  if (biome === 'greenhouse' && Math.hypot(x + 46, z + 26) < 14) return 'stone';
  // Limestone walking paths
  if (isOnStonePath(x, z)) return 'stone';
  return 'grass';
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const apx = px - ax;
  const apz = pz - az;
  const lenSq = abx * abx + abz * abz || 1;
  const t = clamp((apx * abx + apz * abz) / lenSq, 0, 1);
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

export function isOnStonePath(x: number, z: number): boolean {
  const segs: [number, number, number, number][] = [
    [0, 6, 0, 22],          // Pavilion -> Meadow
    [-6, -4, -36, -20],     // Pavilion -> Greenhouse
    [8, -6, 36, -44],       // Pavilion -> Observatory Ridge
    [12, 28, 34, 18],       // Meadow -> Skate Park
    [-12, 32, -26, 34],     // Meadow -> Koi Pond
    [52, 30, 56, 48],       // Skate Park -> Golden Cove
  ];
  for (const [ax, az, bx, bz] of segs) {
    if (distToSegment(x, z, ax, az, bx, bz) < 2.4) return true;
  }
  return false;
}

export class TerrainSystem {
  public readonly mesh: THREE.Mesh;
  public readonly colliders: SurfaceCollider[] = [];

  constructor(anisotropy = 8) {
    const size = WORLD_HALF * 2;
    const segs = 200;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const colGrass = new THREE.Color(0x88b364);
    const colLush = new THREE.Color(0x5b8e46);
    const colStone = new THREE.Color(0xd2c7b2);
    const colSand = new THREE.Color(0xdfd0a8);
    const colWetSoil = new THREE.Color(0x5c4f3d);
    const colTerra = new THREE.Color(0xba8d73);
    const colHill = new THREE.Color(0x5a7a4a);
    const temp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      // Rich painterly biome vertex tinting blended with Nano Banana meadow texture
      temp.copy(colGrass);
      const n = fbm(x * 1.8, z * 1.8);
      temp.lerp(colLush, n * 0.48);

      const biome = getBiomeAt(x, z);
      if (isOnStonePath(x, z)) {
        temp.lerp(colStone, 0.84);
      } else if (biome === 'observatory' && Math.hypot(x - 40, z + 52) < 13) {
        temp.lerp(colStone, 0.78);
      } else if (biome === 'greenhouse' && Math.hypot(x + 46, z + 26) < 15) {
        temp.lerp(colTerra, 0.65);
      } else if (biome === 'skatepark' && Math.hypot(x - 50, z - 14) < 17) {
        temp.lerp(colStone, 0.42);
      }

      if (y < 1.35 || (biome === 'cove' && y < 2.35)) {
        const sandT = 1 - smoothstep(0.15, 2.15, y);
        temp.lerp(colSand, clamp(sandT * 0.92 + (biome === 'cove' ? 0.35 : 0), 0, 0.95));
      }

      // Realistic damp shoreline soil darkening near waterline
      if (y < 0.48 && y > -0.6) {
        const wetT = 1 - smoothstep(-0.2, 0.48, y);
        temp.lerp(colWetSoil, wetT * 0.58);
      }

      if (y > 8.5) {
        temp.lerp(colHill, smoothstep(8.5, 20.0, y) * 0.6);
      }

      // Crisp soccer pitch stripe highlight in Clover Meadow
      if (Math.abs(x) < 11 && z > 25 && z < 43) {
        const stripe = Math.floor((z - 25) / 3) % 2 === 0 ? 0.14 : -0.05;
        temp.offsetHSL(0, 0.08, stripe * 0.55);
      }

      colors[i * 3] = temp.r;
      colors[i * 3 + 1] = temp.g;
      colors[i * 3 + 2] = temp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const grassTex = loadTiledTexture(
      './assets/textures/tex_meadow_grass.png',
      42,
      42,
      anisotropy,
      '#689648'
    );

    const mat = new THREE.MeshStandardMaterial({
      map: grassTex.map,
      bumpMap: grassTex.bumpMap,
      bumpScale: 0.14,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.01,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    this.mesh.name = 'PollenValleyTerrain';
  }

  public addCollider(collider: SurfaceCollider): void {
    if (collider.enabled === undefined) collider.enabled = true;
    this.colliders.push(collider);
  }

  public getCollider(id: string): SurfaceCollider | undefined {
    return this.colliders.find((c) => c.id === id);
  }

  public getGroundInfo(x: number, z: number, currentY = 10): GroundInfo {
    let bestH = getTerrainHeight(x, z);
    let bestN = getTerrainNormal(x, z);
    let bestSurf = getBaseSurfaceType(x, z);
    let bestRamp = false;
    let bestId: string | null = null;

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (!c.enabled || c.solidWall || c.overheadArch) continue;
      if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
      const top = c.getTopY(x, z);
      // Allow stepping up smoothly onto slabs/ramps within 1.15 units above current feet
      if (top > bestH && top <= currentY + 1.15) {
        bestH = top;
        bestN = c.getNormal(x, z);
        bestSurf = c.surfaceType;
        bestRamp = !!c.isRamp;
        bestId = c.id;
      }
    }

    return {
      height: bestH,
      normal: bestN,
      surfaceType: bestSurf,
      isRamp: bestRamp,
      colliderId: bestId,
      biome: getBiomeAt(x, z),
      inWater: bestH < WATER_LEVEL - 0.05 && bestSurf === 'water',
    };
  }

  /**
   * Resolves horizontal collisions against solid walls and low crouch-only archways.
   * Returns true if MicroDuck bumped sharply against something (useful for IMU stumble feedback).
   */
  public resolveHorizontalCollisions(
    pos: { x: number; y: number; z: number },
    radius: number,
    duckHeight: number
  ): boolean {
    let hit = false;

    // World soft boundary fence
    const maxR = WORLD_HALF - 18;
    const dist = Math.hypot(pos.x, pos.z);
    if (dist > maxR) {
      const scale = maxR / dist;
      pos.x *= scale;
      pos.z *= scale;
      hit = true;
    }

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (!c.enabled) continue;

      if (c.overheadArch) {
        // Low archway: blocks only if duck's head exceeds underside height (baseY)
        const headY = pos.y + duckHeight;
        if (headY <= c.baseY) continue;
        // Outside Y span of arch beam
        if (pos.y > (c.topY ?? c.baseY + 2.0)) continue;
      } else if (c.solidWall) {
        if (pos.y >= (c.topY ?? c.baseY + 3.0) - 0.15) continue;
        if (pos.y + duckHeight <= c.baseY) continue;
      } else {
        continue;
      }

      const cx = clamp(pos.x, c.minX, c.maxX);
      const cz = clamp(pos.z, c.minZ, c.maxZ);
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < radius * radius) {
        hit = true;
        if (dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const push = radius - d;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        } else {
          // Inside AABB: push out shortest axis
          const dl = Math.abs(pos.x - c.minX);
          const dr = Math.abs(c.maxX - pos.x);
          const db = Math.abs(pos.z - c.minZ);
          const df = Math.abs(c.maxZ - pos.z);
          const m = Math.min(dl, dr, db, df);
          if (m === dl) pos.x = c.minX - radius;
          else if (m === dr) pos.x = c.maxX + radius;
          else if (m === db) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }

    return hit;
  }
}
