import * as THREE from 'three';
import type {
  BonusBoardDef,
  DriftZoneDef,
  FastTravelPoint,
  LandmarkDef,
  RampDef,
  SpeedTrapDef,
  SurfaceType,
} from './types';

export const WORLD_HALF = 560;
export const WATER_LEVEL = 0.0;
export const ASPHALT_HALF_WIDTH = 6.6;
export const PASS_HALF_WIDTH = 5.2;
export const DIRT_HALF_WIDTH = 5.6;

export interface RoadSample {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  dist: number;
  halfWidth: number;
  surface: 'asphalt' | 'dirt';
}

export interface RoadDef {
  id: string;
  closed: boolean;
  halfWidth: number;
  surface: 'asphalt' | 'dirt';
  curve: THREE.CatmullRomCurve3;
  samples: RoadSample[];
  totalLength: number;
}

// Smooth deterministic pseudo-noise for terrain sculpting
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, z: number): number {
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

export function fbm(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise(x * freq, z * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Base natural terrain elevation BEFORE road flattening
function rawTerrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);

  // Island envelope with coastal bay indentation in SE and dune headland in W
  const angle = Math.atan2(z, x);
  const coastWarp =
    Math.sin(angle * 2.0 + 0.5) * 34 +
    Math.cos(angle * 3.0 - 0.8) * 24 +
    Math.sin(angle * 5.0) * 10;
  const islandDist = r + coastWarp;
  const coastMask = 1 - smoothstep(375, 505, islandDist);

  // Gentle rolling base hills
  const hills = (fbm(x * 0.0048 + 4.1, z * 0.0048 - 2.3, 4) - 0.42) * 22;
  const micro = (fbm(x * 0.018 - 1.2, z * 0.018 + 3.7, 2) - 0.5) * 3.2;

  // Dramatic alpine massif in the North (z < -120)
  const northWeight = smoothstep(-20, -230, z) * smoothstep(380, 120, Math.abs(x));
  const peak1 = Math.exp(-((x + 40) * (x + 40) + (z + 290) * (z + 290)) / (135 * 135)) * 46;
  const peak2 = Math.exp(-((x - 165) * (x - 165) + (z + 245) * (z + 245)) / (115 * 115)) * 38;
  const peak3 = Math.exp(-((x + 215) * (x + 215) + (z + 185) * (z + 185)) / (105 * 105)) * 30;
  const ridgeDetail = fbm(x * 0.011 + 8.3, z * 0.011 - 5.1, 3) * 12 * northWeight;
  const alpine = (peak1 + peak2 + peak3 + ridgeDetail) * 0.92;

  // Western sandstone mesas & canyon dunes (x < -140)
  const westWeight = smoothstep(-90, -240, x) * smoothstep(260, 40, Math.abs(z - 40));
  const duneWave = Math.sin(x * 0.025 + z * 0.012) * 3.4 + 4.0;
  const mesa = Math.exp(-((x + 275) * (x + 275) + (z - 10) * (z - 10)) / (78 * 78)) * 16;

  // Southern Festival Hub flat meadow plateau around (0, 115)
  const hubFlat = Math.exp(-(x * x + (z - 115) * (z - 115)) / (95 * 95));

  // Scenic SE coastal cove / lagoon indentation
  const cove = Math.exp(-((x - 210) * (x - 210) + (z - 210) * (z - 210)) / (120 * 120));

  // Coastal Lighthouse rocky headland (280, 115)
  const lighthouseKnoll =
    Math.exp(-((x - 295) * (x - 295) + (z - 105) * (z - 105)) / (52 * 52)) * 14;

  let h = (6.8 + hills + micro + alpine + duneWave * westWeight + mesa + lighthouseKnoll) * coastMask;
  h -= 9.5 * (1 - coastMask);
  h -= cove * 11.5;

  // Blend Festival Hub plaza smoothly to flat ~6.2m
  h = h * (1 - hubFlat * 0.88) + 6.2 * (hubFlat * 0.88);

  return Math.max(-7.5, h);
}

// Hand-crafted sweeping Forza-style highway loops
const MAIN_LOOP_RAW: Array<[number, number]> = [
  [-50, 128],   // Festival Hub West approach
  [18, 128],    // Festival Main Straight / Start-Finish
  [92, 126],    // Hub East exit
  [175, 110],   // Bay overlook curve
  [250, 62],    // Coastal sweep south
  [298, -18],   // East headland curve
  [295, -110],  // North-East coastal straight
  [248, -195],  // Alpine approach sweeper
  [162, -252],  // High mountain bend
  [64, -278],   // Summit straight
  [-38, -268],  // Alpine crest hairpin entry
  [-136, -242], // West alpine descent
  [-228, -186], // Canyon overlook
  [-295, -108], // Sandstone highway
  [-320, -10],  // West desert fast sweep
  [-292, 92],   // Dune return curve
  [-212, 168],  // South-west palm boulevard
  [-132, 152],  // Festival west chicane
];

const PASS_ROAD_RAW: Array<[number, number]> = [
  [18, 128],    // Connects cleanly from Festival hub
  [24, 52],
  [54, -18],
  [18, -94],
  [-44, -162],
  [-38, -268],  // Connects to Alpine crest
];

const DIRT_LOOP_RAW: Array<[number, number]> = [
  [-132, 152],  // Branches off west highway
  [-142, 74],
  [-198, 22],
  [-188, -56],
  [-116, -98],
  [-48, -42],
  [-68, 42],
  [-50, 128],   // Loops back into Festival West
];

// Build smoothed spline heights from raw terrain first, then clamp min height above sea level
function buildRoadDef(
  id: string,
  coords: Array<[number, number]>,
  closed: boolean,
  halfWidth: number,
  surface: 'asphalt' | 'dirt',
  sampleCount: number,
): RoadDef {
  // First pass: sample raw XZ heights and smooth them heavily for silky-smooth road banking
  const rawHeights = coords.map(([x, z]) => Math.max(WATER_LEVEL + 3.2, rawTerrainHeight(x, z)));
  const smoothedHeights = rawHeights.map((_, i) => {
    let sum = 0;
    let wSum = 0;
    for (let k = -2; k <= 2; k++) {
      let idx = i + k;
      if (closed) {
        idx = (idx + rawHeights.length) % rawHeights.length;
      } else {
        idx = Math.max(0, Math.min(rawHeights.length - 1, idx));
      }
      const w = 3 - Math.abs(k);
      sum += rawHeights[idx] * w;
      wSum += w;
    }
    return Math.max(WATER_LEVEL + 3.4, sum / wSum);
  });

  // Keep Festival Hub straight dead level at 6.3m for clean staging
  const pts3 = coords.map(([x, z], i) => {
    let y = smoothedHeights[i];
    if (Math.hypot(x, z - 125) < 105) {
      y = 6.3;
    }
    // Keep lighthouse bay bridge gentle above water
    if (x > 160 && z > 40) {
      y = Math.max(4.4, Math.min(9.5, y));
    }
    return new THREE.Vector3(x, y, z);
  });

  const curve = new THREE.CatmullRomCurve3(pts3, closed, 'catmullrom', 0.5);
  const totalLength = curve.getLength();
  const samples: RoadSample[] = [];
  const tmpP = new THREE.Vector3();
  const tmpT = new THREE.Vector3();

  for (let i = 0; i <= sampleCount; i++) {
    const u = closed ? (i % sampleCount) / sampleCount : i / sampleCount;
    curve.getPointAt(u, tmpP);
    curve.getTangentAt(u, tmpT);
    const tl = Math.hypot(tmpT.x, tmpT.z) || 1;
    samples.push({
      x: tmpP.x,
      y: tmpP.y,
      z: tmpP.z,
      tx: tmpT.x / tl,
      tz: tmpT.z / tl,
      dist: u * totalLength,
      halfWidth,
      surface,
    });
  }

  return { id, closed, halfWidth, surface, curve, samples, totalLength };
}

export const MAIN_ROAD = buildRoadDef('main', MAIN_LOOP_RAW, true, ASPHALT_HALF_WIDTH, 'asphalt', 420);
export const PASS_ROAD = buildRoadDef('pass', PASS_ROAD_RAW, false, PASS_HALF_WIDTH, 'asphalt', 140);
export const DIRT_ROAD = buildRoadDef('dirt', DIRT_LOOP_RAW, false, DIRT_HALF_WIDTH, 'dirt', 180);

export const ALL_ROADS: RoadDef[] = [MAIN_ROAD, PASS_ROAD, DIRT_ROAD];

// Spatial hash grid for ultra-fast closest-road lookup during terrain gen & physics
const CELL_SIZE = 28;
const roadSpatialGrid = new Map<string, RoadSample[]>();

function cellKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

for (const road of ALL_ROADS) {
  for (const s of road.samples) {
    const cx = Math.floor(s.x / CELL_SIZE);
    const cz = Math.floor(s.z / CELL_SIZE);
    const key = cellKey(cx, cz);
    let bucket = roadSpatialGrid.get(key);
    if (!bucket) {
      bucket = [];
      roadSpatialGrid.set(key, bucket);
    }
    bucket.push(s);
  }
}

export interface ClosestRoadInfo {
  sample: RoadSample;
  distSq: number;
  dist: number;
}

export function findClosestRoad(x: number, z: number): ClosestRoadInfo | null {
  const cx = Math.floor(x / CELL_SIZE);
  const cz = Math.floor(z / CELL_SIZE);
  let best: RoadSample | null = null;
  let bestDistSq = Infinity;

  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      const bucket = roadSpatialGrid.get(cellKey(cx + ox, cz + oz));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const s = bucket[i];
        const dx = x - s.x;
        const dz = z - s.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          best = s;
        }
      }
    }
  }

  if (!best) return null;
  return { sample: best, distSq: bestDistSq, dist: Math.sqrt(bestDistSq) };
}

/**
 * Global deterministic heightfield used by terrain mesh, road embankments,
 * vehicle suspension grounding, AI, trees, rocks, arches, and ramps.
 */
export function groundHeightAt(x: number, z: number): number {
  let h = rawTerrainHeight(x, z);
  const closest = findClosestRoad(x, z);
  if (closest) {
    const s = closest.sample;
    const inner = s.halfWidth + 1.2;
    const outer = s.halfWidth + 9.5;
    if (closest.dist < outer) {
      const blend = 1 - smoothstep(inner, outer, closest.dist);
      // Slight dip under asphalt edges so road mesh (+0.07) never Z-fights
      const targetY = s.y - 0.05;
      h = h * (1 - blend) + targetY * blend;
    }
  }
  return h;
}

export function groundNormalAt(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const e = 0.85;
  const hl = groundHeightAt(x - e, z);
  const hr = groundHeightAt(x + e, z);
  const hd = groundHeightAt(x, z - e);
  const hu = groundHeightAt(x, z + e);
  out.set(hl - hr, 2 * e, hd - hu).normalize();
  return out;
}

export function getSurfaceAt(x: number, z: number): SurfaceType {
  const h = groundHeightAt(x, z);
  if (h < WATER_LEVEL - 0.15) return 'water';

  const closest = findClosestRoad(x, z);
  if (closest && closest.dist <= closest.sample.halfWidth + 0.5) {
    return closest.sample.surface;
  }

  if (h < 2.8) return 'sand';
  if (x < -170 && Math.abs(z - 10) < 150 && h < 18) return 'sand';
  if (h > 21) return 'rock';
  return 'grass';
}

export function getBiomeName(x: number, z: number): string {
  const h = groundHeightAt(x, z);
  if (Math.hypot(x - 18, z - 128) < 95) return 'Solstice Festival';
  if (h < 3.0 && z > 20) return 'Costa Azure';
  if (x > 210 && z > 10) return 'Lighthouse Headland';
  if (z < -150 && h > 13) return 'Alpine Ridge';
  if (x < -150 && z > -130) return 'Redrock Dunes';
  if (x < -30 && z < 80) return 'Timber Valley';
  return 'Suncrest Highlands';
}

// Helper to snap a feature cleanly along MAIN_ROAD by normalized progress t
function roadSpot(t: number, road: RoadDef = MAIN_ROAD) {
  const p = road.curve.getPointAt(((t % 1) + 1) % 1);
  const tan = road.curve.getTangentAt(((t % 1) + 1) % 1);
  const angle = Math.atan2(tan.x, tan.z);
  return { x: p.x, y: p.y, z: p.z, tx: tan.x, tz: tan.z, angle };
}

export const SPEED_TRAPS: SpeedTrapDef[] = [
  (() => {
    const s = roadSpot(0.16);
    return { id: 'coast_trap', name: 'Costa Straight', x: s.x, z: s.z, angle: s.angle, width: 14 };
  })(),
  (() => {
    const s = roadSpot(0.45);
    return { id: 'alpine_trap', name: 'Alpine Sprint', x: s.x, z: s.z, angle: s.angle, width: 14 };
  })(),
  (() => {
    const s = roadSpot(0.75);
    return { id: 'canyon_trap', name: 'Dune Corridor', x: s.x, z: s.z, angle: s.angle, width: 14 };
  })(),
];

export const DRIFT_ZONES: DriftZoneDef[] = [
  {
    id: 'sunset_hairpins',
    name: 'Bayview Curves',
    halfWidth: 11,
    points: [0.22, 0.25, 0.28, 0.31, 0.34].map((t) => {
      const s = roadSpot(t);
      return { x: s.x, z: s.z };
    }),
  },
  {
    id: 'highland_dirt',
    name: 'Timber Rally Drift',
    halfWidth: 11,
    points: [0.25, 0.35, 0.45, 0.55, 0.65].map((t) => {
      const s = roadSpot(t, DIRT_ROAD);
      return { x: s.x, z: s.z };
    }),
  },
];

export const RAMPS: RampDef[] = [
  (() => {
    const s = roadSpot(0.08);
    return {
      id: 'festival_kicker',
      name: 'Bay Jump',
      x: s.x + s.tz * 3.0,
      z: s.z - s.tx * 3.0,
      angle: s.angle,
      width: 6.2,
      length: 12.5,
      height: 3.1,
    };
  })(),
  (() => {
    const s = roadSpot(0.32);
    return {
      id: 'coast_launch',
      name: 'Horizon Leap',
      x: s.x + s.tz * 2.5,
      z: s.z - s.tx * 2.5,
      angle: s.angle,
      width: 6.4,
      length: 13.0,
      height: 3.4,
    };
  })(),
  (() => {
    const s = roadSpot(0.62);
    return {
      id: 'summit_drop',
      name: 'Alpine Drop',
      x: s.x - s.tz * 2.2,
      z: s.z + s.tx * 2.2,
      angle: s.angle,
      width: 6.4,
      length: 12.0,
      height: 3.0,
    };
  })(),
  (() => {
    const s = roadSpot(0.42, DIRT_ROAD);
    return {
      id: 'dune_kicker',
      name: 'Dune Launch',
      x: s.x,
      z: s.z,
      angle: s.angle,
      width: 7.0,
      length: 13.5,
      height: 3.8,
    };
  })(),
];

export const BONUS_BOARDS: BonusBoardDef[] = [
  { id: 'b1', x: 54, z: 148, value: 2500 },
  { id: 'b2', x: 145, z: 145, value: 3000 },
  { id: 'b3', x: 288, z: 96, value: 5000 },
  { id: 'b4', x: 312, z: -65, value: 3000 },
  { id: 'b5', x: 205, z: -222, value: 4000 },
  { id: 'b6', x: 12, z: -252, value: 5000 },
  { id: 'b7', x: -168, z: -225, value: 4000 },
  { id: 'b8', x: -292, z: -48, value: 3000 },
  { id: 'b9', x: -232, z: 128, value: 3500 },
  { id: 'b10', x: -158, z: 12, value: 4500 },
  { id: 'b11', x: 46, z: -55, value: 3000 },
  { id: 'b12', x: -72, z: 8, value: 5000 },
];

export const LANDMARKS: LandmarkDef[] = [
  { id: 'festival', name: 'Solstice Festival', x: 18, z: 128, type: 'festival' },
  { id: 'lighthouse', name: 'Capo Lighthouse', x: 295, z: 105, type: 'lighthouse' },
  { id: 'summit', name: 'Alpine Pass', x: 12, z: -275, type: 'summit' },
  { id: 'canyon', name: 'Redrock Arch', x: -295, z: -12, type: 'canyon' },
  { id: 'beach', name: 'Azure Cove', x: 185, z: 185, type: 'beach' },
];

export const FAST_TRAVEL_POINTS: FastTravelPoint[] = [
  (() => {
    const s = roadSpot(0.045);
    return { id: 'ft_festival', name: 'Solstice Festival Hub', x: s.x, z: s.z, angle: s.angle };
  })(),
  (() => {
    const s = roadSpot(0.2);
    return { id: 'ft_coast', name: 'Costa Headland', x: s.x, z: s.z, angle: s.angle };
  })(),
  (() => {
    const s = roadSpot(0.49);
    return { id: 'ft_alpine', name: 'Alpine Ridge Pass', x: s.x, z: s.z, angle: s.angle };
  })(),
  (() => {
    const s = roadSpot(0.76);
    return { id: 'ft_canyon', name: 'Redrock Dunes', x: s.x, z: s.z, angle: s.angle };
  })(),
  (() => {
    const s = roadSpot(0.45, DIRT_ROAD);
    return { id: 'ft_rally', name: 'Timber Rally Trail', x: s.x, z: s.z, angle: s.angle };
  })(),
];

export const PLAYER_SPAWN = (() => {
  const s = roadSpot(0.042);
  return { x: s.x, z: s.z, angle: s.angle };
})();

// Race checkpoints evenly distributed around MAIN_ROAD
export const RACE_CHECKPOINTS = Array.from({ length: 10 }, (_, i) => {
  const t = (0.06 + i * 0.095) % 1;
  const s = roadSpot(t);
  return { index: i, t, x: s.x, z: s.z, angle: s.angle };
});

// Evaluate ramp elevation boost if car is over a jump ramp
export function getRampHeightAt(x: number, z: number): { height: number; onRamp: boolean; ramp?: RampDef } {
  for (let i = 0; i < RAMPS.length; i++) {
    const r = RAMPS[i];
    const dx = x - r.x;
    const dz = z - r.z;
    const sin = Math.sin(r.angle);
    const cos = Math.cos(r.angle);
    // Transform into ramp local frame: localZ runs forward up the ramp
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    const halfW = r.width * 0.5;
    const halfL = r.length * 0.5;
    if (Math.abs(localX) <= halfW && Math.abs(localZ) <= halfL) {
      const progress = (localZ + halfL) / r.length; // 0 at base, 1 at lip
      // Smooth curved kicker profile
      const baseH = groundHeightAt(r.x, r.z);
      const rampY = baseH + Math.pow(progress, 1.35) * r.height;
      return { height: rampY, onRamp: true, ramp: r };
    }
  }
  return { height: -Infinity, onRamp: false };
}

// Compute nearest road point for Reset ('R')
export function getResetSpot(x: number, z: number): { x: number; z: number; angle: number } {
  const c = findClosestRoad(x, z);
  if (!c) return PLAYER_SPAWN;
  return {
    x: c.sample.x,
    z: c.sample.z,
    angle: Math.atan2(c.sample.tx, c.sample.tz),
  };
}
