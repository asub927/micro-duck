export type ColorwayId = 'cream' | 'graphite' | 'lavender' | 'sky';

export interface ColorwaySpec {
  id: ColorwayId;
  label: string;
  shell: number;
  shellHex: string;
  trim: number;
  trimHex: string;
  eyeRing: number;
  eyeRingHex: string;
  facePlate: number;
  accent: number;
  accentHex: string;
  dark: number;
  labelInk: string;
  metal: number;
}

export const COLORWAYS: Record<ColorwayId, ColorwaySpec> = {
  cream: {
    id: 'cream',
    label: 'Cream',
    shell: 0xf0ebe1,
    shellHex: '#f0ebe1',
    trim: 0xf06529,
    trimHex: '#f06529',
    eyeRing: 0xf5a623,
    eyeRingHex: '#f5a623',
    facePlate: 0x7b8085,
    accent: 0xf5a623,
    accentHex: '#f5a623',
    dark: 0x22252a,
    labelInk: '#25282c',
    metal: 0x9aa0a6,
  },
  graphite: {
    id: 'graphite',
    label: 'Graphite',
    shell: 0x4b4f56,
    shellHex: '#4b4f56',
    trim: 0xf5d43d,
    trimHex: '#f5d43d',
    eyeRing: 0x8f74d4,
    eyeRingHex: '#8f74d4',
    facePlate: 0x62666d,
    accent: 0x8f74d4,
    accentHex: '#8f74d4',
    dark: 0x1a1d21,
    labelInk: '#f4f1ea',
    metal: 0x8a9099,
  },
  lavender: {
    id: 'lavender',
    label: 'Lavender',
    shell: 0xb7a6df,
    shellHex: '#b7a6df',
    trim: 0xf5d43d,
    trimHex: '#f5d43d',
    eyeRing: 0x8ad0e8,
    eyeRingHex: '#8ad0e8',
    facePlate: 0x767b82,
    accent: 0x8ad0e8,
    accentHex: '#8ad0e8',
    dark: 0x22202b,
    labelInk: '#252130',
    metal: 0x9aa0a6,
  },
  sky: {
    id: 'sky',
    label: 'Sky',
    shell: 0x9cd6ea,
    shellHex: '#9cd6ea',
    trim: 0xf06529,
    trimHex: '#f06529',
    eyeRing: 0xf5a623,
    eyeRingHex: '#f5a623',
    facePlate: 0x7a8188,
    accent: 0xf5a623,
    accentHex: '#f5a623',
    dark: 0x1e262e,
    labelInk: '#1d2b36',
    metal: 0x9aa0a6,
  },
};

export type BiomeId =
  | 'pavilion'
  | 'meadow'
  | 'skatepark'
  | 'pond'
  | 'greenhouse'
  | 'observatory'
  | 'cove';

export const BIOME_LABELS: Record<BiomeId, string> = {
  pavilion: 'Robotics Pavilion',
  meadow: 'Clover Meadow',
  skatepark: 'Boardwalk Skate Park',
  pond: 'Mirror Koi Pond',
  greenhouse: 'Greenhouse Ruins',
  observatory: 'Wind-Chime Ridge',
  cove: 'Golden Cove',
};

export type SurfaceType = 'grass' | 'stone' | 'wood' | 'sand' | 'water';

export type LocomotionState =
  | 'IDLE'
  | 'WALK'
  | 'SPRINT'
  | 'CROUCH'
  | 'SIT'
  | 'JUMP'
  | 'KICK'
  | 'SKATE'
  | 'STUMBLE'
  | 'RECOVERING';

export interface JointAngles {
  // Left leg (5 DoF)
  lHipYaw: number;
  lHipRoll: number;
  lHipPitch: number;
  lKneePitch: number;
  lAnklePitch: number;
  // Right leg (5 DoF)
  rHipYaw: number;
  rHipRoll: number;
  rHipPitch: number;
  rKneePitch: number;
  rAnklePitch: number;
  // Neck & head (4 DoF)
  neckPitch: number;
  neckYaw: number;
  headRoll: number;
  headPitch: number;
  // Articulated beak (1 DoF)
  beakJaw: number;
}

export interface DualIMUData {
  bodyPitch: number;
  bodyRoll: number;
  bodyYaw: number;
  headPitch: number;
  headRoll: number;
  headYaw: number;
  accelG: number;
  tiltMagnitude: number;
}

export interface SensorSnapshot {
  lidarGrid: Float32Array; // 64 values (8x8), meters
  lidarMinM: number;
  lidarAvgM: number;
  lidarActive: boolean;
  imu: DualIMUData;
  batteryPct: number; // 0..100
  isCharging: boolean;
  recActive: boolean;
  flashlightOn: boolean;
  nfcHeadActive: boolean;
  nfcBeakActive: boolean;
  nearbyShrineId: string | null;
  heldItemId: string | null;
  heldItemKind: PropKind | null;
  laserActive: boolean;
}

export type PropKind = 'ball' | 'relic' | 'seed' | 'battery' | 'laser';

export interface PolaroidPhoto {
  id: string;
  dataUrl: string;
  title: string;
  subjectTag: string;
  promptId: string | null;
  biome: BiomeId;
  timestamp: number;
}

export interface PolaroidPromptDef {
  id: string;
  label: string;
  hint: string;
  matchTag: string;
}

export const POLAROID_PROMPTS: PolaroidPromptDef[] = [
  { id: 'pavilion', label: 'Robotics Pavilion', hint: 'Frame the timber solar pergola', matchTag: 'pavilion' },
  { id: 'companion', label: 'Companion Duck', hint: 'Snap a fellow MicroDuck', matchTag: 'companion' },
  { id: 'pond', label: 'Mirror Koi Pond', hint: 'Capture lilypads or swimming koi', matchTag: 'pond' },
  { id: 'skatepark', label: 'Boardwalk Bowls', hint: 'Frame the cedar skate ramps', matchTag: 'skatepark' },
  { id: 'greenhouse', label: 'Glass Conservatory', hint: 'Photograph the mossy arches', matchTag: 'greenhouse' },
  { id: 'chimes', label: 'Brass Wind-Chimes', hint: 'Catch the ridge chime tower', matchTag: 'chimes' },
  { id: 'soccer', label: 'Clover Soccer Pitch', hint: 'Frame the goals & ball', matchTag: 'soccer' },
  { id: 'cove', label: 'Golden Cove', hint: 'Snap the sandy turquoise shore', matchTag: 'cove' },
];

export interface SaveData {
  colorway: ColorwayId;
  scannedShrines: string[];
  plantedPlanters: string[];
  rungChimes: string[];
  soccerGoals: number;
  bestSkateTimeSec: number | null;
  polaroids: PolaroidPhoto[];
  completedPrompts: string[];
  visitedBiomes: BiomeId[];
  harmonyUnlocked: boolean;
}

export interface TelemetryFrame {
  state: LocomotionState;
  skatesOn: boolean;
  speedMs: number;
  loopHz: number;
  joints: JointAngles;
  sensors: SensorSnapshot;
  biome: BiomeId;
  surface: SurfaceType;
  timeOfDay: number;
  position: { x: number; y: number; z: number };
}

export interface InteractionPrompt {
  key: string;
  label: string;
  accent?: 'orange' | 'cyan' | 'gold' | 'green';
}

export interface WorldProgressSnapshot {
  shrinesScanned: number;
  shrinesTotal: number;
  plantersPlanted: number;
  plantersTotal: number;
  chimesRung: number;
  chimesTotal: number;
  soccerGoals: number;
  skateTrialActive: boolean;
  skateGateIndex: number;
  skateGatesTotal: number;
  skateTrialTimeSec: number;
  bestSkateTimeSec: number | null;
  polaroidPromptsDone: number;
  polaroidPromptsTotal: number;
  visitedBiomes: BiomeId[];
  harmonyUnlocked: boolean;
}

export const WORLD_HALF = 130;
export const WATER_LEVEL = 0.0;
export const POLICY_DT = 1 / 50; // Authentic 50 Hz MicroDuck onboard policy loop
