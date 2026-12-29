export type GameMode = 'title' | 'roam' | 'race' | 'garage' | 'photo';

export type TimeOfDayPreset = 'golden' | 'midday' | 'dusk' | 'night';

export type CameraMode = 'chase' | 'low' | 'hood';

export type CarId = 'apex_gtr' | 'strada_v12' | 'nomad_raid';

export type SurfaceType = 'asphalt' | 'dirt' | 'grass' | 'sand' | 'rock' | 'water';

export interface CarSpec {
  id: CarId;
  name: string;
  category: string;
  drivetrain: string;
  powerHp: number;
  weightKg: number;
  topSpeedKmh: number;
  accel: number;
  handling: number;
  offroadGrip: number;
  braking: number;
  width: number;
  length: number;
  wheelRadius: number;
  rideHeight: number;
  defaultColor: string;
}

export interface PaintSwatch {
  id: string;
  name: string;
  hex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export const CARS: CarSpec[] = [
  {
    id: 'apex_gtr',
    name: 'Apex GT-R',
    category: 'Hypercar',
    drivetrain: 'AWD',
    powerHp: 840,
    weightKg: 1380,
    topSpeedKmh: 342,
    accel: 34,
    handling: 1.08,
    offroadGrip: 0.72,
    braking: 44,
    width: 2.08,
    length: 4.65,
    wheelRadius: 0.37,
    rideHeight: 0.14,
    defaultColor: '#e0531f',
  },
  {
    id: 'strada_v12',
    name: 'Strada V12',
    category: 'Grand Tourer',
    drivetrain: 'RWD',
    powerHp: 760,
    weightKg: 1490,
    topSpeedKmh: 328,
    accel: 30,
    handling: 1.02,
    offroadGrip: 0.65,
    braking: 40,
    width: 2.02,
    length: 4.78,
    wheelRadius: 0.36,
    rideHeight: 0.15,
    defaultColor: '#1d4ed8',
  },
  {
    id: 'nomad_raid',
    name: 'Nomad Raid',
    category: 'Rally Raid',
    drivetrain: 'AWD',
    powerHp: 620,
    weightKg: 1640,
    topSpeedKmh: 268,
    accel: 28,
    handling: 0.94,
    offroadGrip: 1.04,
    braking: 36,
    width: 2.24,
    length: 4.55,
    wheelRadius: 0.48,
    rideHeight: 0.34,
    defaultColor: '#c9972c',
  },
];

export const PAINT_SWATCHES: PaintSwatch[] = [
  { id: 'sunset', name: 'Sunset Orange', hex: '#e0531f', metalness: 0.78, roughness: 0.24, clearcoat: 1.0 },
  { id: 'cobalt', name: 'Riviera Blue', hex: '#1d4ed8', metalness: 0.85, roughness: 0.2, clearcoat: 1.0 },
  { id: 'emerald', name: 'Alpine Green', hex: '#155e4b', metalness: 0.82, roughness: 0.22, clearcoat: 1.0 },
  { id: 'pearl', name: 'Glacier White', hex: '#e8ebf0', metalness: 0.28, roughness: 0.18, clearcoat: 1.0 },
  { id: 'crimson', name: 'Corsa Red', hex: '#b91c1c', metalness: 0.72, roughness: 0.22, clearcoat: 1.0 },
  { id: 'obsidian', name: 'Carbon Black', hex: '#1c2129', metalness: 0.65, roughness: 0.25, clearcoat: 1.0 },
  { id: 'ochre', name: 'Dune Gold', hex: '#c9972c', metalness: 0.78, roughness: 0.26, clearcoat: 0.95 },
];

export interface SpeedTrapDef {
  id: string;
  name: string;
  x: number;
  z: number;
  angle: number;
  width: number;
}

export interface DriftZoneDef {
  id: string;
  name: string;
  points: Array<{ x: number; z: number }>;
  halfWidth: number;
}

export interface RampDef {
  id: string;
  name: string;
  x: number;
  z: number;
  angle: number;
  width: number;
  length: number;
  height: number;
}

export interface BonusBoardDef {
  id: string;
  x: number;
  z: number;
  value: number;
}

export interface LandmarkDef {
  id: string;
  name: string;
  x: number;
  z: number;
  type: 'festival' | 'lighthouse' | 'summit' | 'canyon' | 'beach';
}

export interface FastTravelPoint {
  id: string;
  name: string;
  x: number;
  z: number;
  angle: number;
}

export interface SaveData {
  credits: number;
  xp: number;
  selectedCar: CarId;
  selectedPaint: string;
  timeOfDay: TimeOfDayPreset;
  bestSpeedTraps: Record<string, number>;
  bestDriftZones: Record<string, number>;
  bestRaceTime: number | null;
  smashedBoards: string[];
  longestJump: number;
}

export interface ActiveRaceState {
  phase: 'countdown' | 'racing' | 'finished';
  countdownTimer: number;
  elapsed: number;
  checkpointIndex: number;
  totalCheckpoints: number;
  position: number;
  totalRacers: number;
  finishTime: number | null;
}

export interface SkillToast {
  id: number;
  label: string;
  value: string;
  accent: 'amber' | 'sky' | 'emerald' | 'red';
}

export interface HudSnapshot {
  mode: GameMode;
  speedKmh: number;
  rpmNorm: number;
  gear: string;
  nitro: number;
  boosting: boolean;
  drifting: boolean;
  airborne: boolean;
  surface: SurfaceType;
  biome: string;
  headingRad: number;
  playerX: number;
  playerZ: number;
  carId: CarId;
  paintId: string;
  timeOfDay: TimeOfDayPreset;
  cameraMode: CameraMode;
  muted: boolean;
  skillPoints: number;
  skillMultiplier: number;
  skillLabel: string;
  activeDriftZone: string | null;
  driftZoneScore: number;
  credits: number;
  xp: number;
  boardsFound: number;
  boardsTotal: number;
  bestSpeedTraps: Record<string, number>;
  bestDriftZones: Record<string, number>;
  bestRaceTime: number | null;
  longestJump: number;
  race: ActiveRaceState | null;
  toast: SkillToast | null;
  aiPositions: Array<{ x: number; z: number; angle: number; isRacer: boolean }>;
  smashedBoards: string[];
  activeWaypoint: { x: number; z: number } | null;
}
