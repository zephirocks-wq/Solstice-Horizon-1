import * as THREE from 'three';
import {
  ALL_ROADS,
  BONUS_BOARDS,
  DRIFT_ZONES,
  findClosestRoad,
  groundHeightAt,
  LANDMARKS,
  MAIN_ROAD,
  RACE_CHECKPOINTS,
  RAMPS,
  SPEED_TRAPS,
  WATER_LEVEL,
  type RoadDef,
} from './worldData';
import type { ProceduralTextureSet } from './textures';

export interface WorldObjects {
  skyUniforms: {
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uCloudOpacity: { value: number };
    uStarIntensity: { value: number };
    uTime: { value: number };
  };
  waterUniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uShallowColor: { value: THREE.Color };
    uDeepColor: { value: THREE.Color };
    uSkyColor: { value: THREE.Color };
  };
  ferrisWheel: THREE.Group;
  lighthouseBeam: THREE.Group;
  lampBulbMat: THREE.MeshStandardMaterial;
  festivalAccentMat: THREE.MeshStandardMaterial;
  bonusBoardMeshes: Map<string, THREE.Group>;
  checkpointMeshes: THREE.Group[];
  speedTrapMeshes: Map<string, THREE.Group>;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Build smooth terrain mesh with elevation + slope PBR vertex coloring
function buildTerrain(): THREE.Mesh {
  const size = 1220;
  const segs = 168;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, groundHeightAt(x, z));
  }
  geo.computeVertexNormals();

  const normals = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const cWetSand = new THREE.Color(0x8e7c61);
  const cDrySand = new THREE.Color(0xcab48b);
  const cGrass = new THREE.Color(0x4b6e3c);
  const cMeadow = new THREE.Color(0x647d43);
  const cForest = new THREE.Color(0x365031);
  const cRock = new THREE.Color(0x746d64);
  const cRedRock = new THREE.Color(0x9b684a);
  const cSnow = new THREE.Color(0xe6ecf2);
  const cSeabed = new THREE.Color(0x284e57);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = normals.getY(i);
    const slope = 1 - Math.max(0, Math.min(1, ny));

    const noiseVar = Math.sin(x * 0.047) * Math.cos(z * 0.053) * 0.5 + 0.5;
    const isDesert = x < -140 && z > -150 && z < 210;

    if (y < WATER_LEVEL - 0.6) {
      c.copy(cSeabed).lerp(cWetSand, Math.max(0, (y + 5) / 4.4));
    } else if (y < 2.2) {
      c.copy(cWetSand).lerp(cDrySand, Math.min(1, Math.max(0, (y - 0.2) / 2.0)));
    } else if (isDesert && y < 22) {
      c.copy(cDrySand).lerp(cRedRock, Math.min(1, slope * 2.8 + noiseVar * 0.28));
    } else if (y < 14) {
      c.copy(cGrass).lerp(cMeadow, noiseVar * 0.65);
      if (x < -40 && z < 40) c.lerp(cForest, 0.45);
    } else if (y < 26) {
      c.copy(cForest).lerp(cRock, Math.min(1, (y - 14) / 14 + slope * 1.4));
    } else {
      c.copy(cRock).lerp(cSnow, Math.min(1, (y - 29) / 11) * Math.max(0, 1 - slope * 1.8));
    }

    // Steep cliff rock blend
    if (slope > 0.26) {
      const rockBlend = Math.min(1, (slope - 0.26) * 3.5);
      c.lerp(isDesert ? cRedRock : cRock, rockBlend);
    }

    // Subtle dirt shoulder tint around roads
    const road = findClosestRoad(x, z);
    if (road && road.dist < road.sample.halfWidth + 5.5) {
      const shoulder = 1 - Math.min(1, Math.max(0, (road.dist - road.sample.halfWidth) / 5.5));
      c.lerp(road.sample.surface === 'dirt' ? new THREE.Color(0x7c5e42) : new THREE.Color(0x52524c), shoulder * 0.55);
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

// Build smooth road ribbon mesh lifted slightly above terrain with polygonOffset
function buildRoadRibbon(road: RoadDef, textures: ProceduralTextureSet): THREE.Mesh {
  const segs = road.closed ? 480 : 220;
  const hw = road.halfWidth;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  let accumLen = 0;
  const prevP = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const u = road.closed ? (i % segs) / segs : i / segs;
    road.curve.getPointAt(u, p);
    road.curve.getTangentAt(u, tan);
    if (i > 0) accumLen += p.distanceTo(prevP);
    prevP.copy(p);

    side.set(-tan.z, 0, tan.x).normalize();

    const lx = p.x + side.x * hw;
    const lz = p.z + side.z * hw;
    const rx = p.x - side.x * hw;
    const rz = p.z - side.z * hw;

    // Road sits cleanly on top of flattened terrain with zero Z-fighting
    const yL = Math.max(p.y, groundHeightAt(lx, lz)) + 0.09;
    const yR = Math.max(p.y, groundHeightAt(rx, rz)) + 0.09;

    positions.push(lx, yL, lz, rx, yR, rz);
    const vCoord = accumLen / (road.surface === 'asphalt' ? 18 : 16);
    uvs.push(0, vCoord, 1, vCoord);

    if (i < segs) {
      const a = i * 2;
      const b = a + 1;
      const cIdx = a + 2;
      const d = a + 3;
      indices.push(a, cIdx, b, b, cIdx, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat =
    road.surface === 'asphalt'
      ? new THREE.MeshStandardMaterial({
          map: textures.asphaltMap,
          roughnessMap: textures.asphaltRoughness,
          bumpMap: textures.asphaltBump,
          bumpScale: 0.05,
          roughness: 0.85,
          metalness: 0.08,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -2,
        })
      : new THREE.MeshStandardMaterial({
          map: textures.dirtMap,
          bumpMap: textures.dirtBump,
          bumpScale: 0.09,
          roughness: 0.96,
          metalness: 0.0,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -2,
        });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

// Atmospheric sky dome with Rayleigh gradient, glowing sun halo, clouds, and stars
function buildSkyDome() {
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(0x1f4e82) },
    uMidColor: { value: new THREE.Color(0x6e8fb3) },
    uHorizonColor: { value: new THREE.Color(0xf6b97d) },
    uSunDir: { value: new THREE.Vector3(0.75, 0.24, -0.62).normalize() },
    uSunColor: { value: new THREE.Color(0xffe1ad) },
    uCloudOpacity: { value: 0.42 },
    uStarIntensity: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  const skyGeo = new THREE.SphereGeometry(2200, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uCloudOpacity;
      uniform float uStarIntensity;
      uniform float uTime;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);

        vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        sky = mix(sky, uTopColor, smoothstep(0.22, 0.85, h));

        // Mie atmospheric sun halo & disc
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float halo = pow(sunDot, 12.0) * 0.45 + pow(sunDot, 96.0) * 0.65;
        float disc = smoothstep(0.9991, 0.9996, sunDot) * 2.4;
        sky += uSunColor * (halo + disc);

        // Wispy layered drifting clouds above horizon
        if (dir.y > 0.02 && uCloudOpacity > 0.01) {
          vec2 cuv = dir.xz / (dir.y + 0.16) * 1.4 + vec2(uTime * 0.008, uTime * 0.003);
          float cl = fbm(cuv);
          float cloudMask = smoothstep(0.46, 0.78, cl) * smoothstep(0.02, 0.22, dir.y);
          vec3 cloudCol = mix(uMidColor * 1.05, uSunColor * 1.15, pow(sunDot, 3.0) * 0.7 + 0.25);
          sky = mix(sky, cloudCol, cloudMask * uCloudOpacity);
        }

        // Subtle starfield at night
        if (uStarIntensity > 0.01 && dir.y > 0.05) {
          vec2 suv = floor(dir.xz / (dir.y + 0.25) * 180.0);
          float star = pow(hash(suv), 24.0) * smoothstep(0.05, 0.35, dir.y);
          sky += vec3(0.85, 0.92, 1.0) * star * uStarIntensity * 1.8;
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(skyGeo, skyMat);
  return { mesh, skyUniforms };
}

// Animated shimmering ocean bay shader with Fresnel sky reflection & sun glitter
function buildOcean() {
  const waterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.75, 0.24, -0.62).normalize() },
    uSunColor: { value: new THREE.Color(0xffe1ad) },
    uShallowColor: { value: new THREE.Color(0x1f858d) },
    uDeepColor: { value: new THREE.Color(0x0c3452) },
    uSkyColor: { value: new THREE.Color(0xf6b97d) },
  };

  const geo = new THREE.PlaneGeometry(4200, 4200, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    transparent: true,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSkyColor;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vWorldPos.xz;
        float w1 = sin(p.x * 0.14 + uTime * 1.2) * cos(p.y * 0.11 - uTime * 0.8);
        float w2 = sin((p.x + p.y) * 0.26 - uTime * 1.7);
        vec3 n = normalize(vec3(w1 * 0.065 + w2 * 0.035, 1.0, w2 * 0.055 - w1 * 0.04));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.4);

        float dist = length(p);
        vec3 baseCol = mix(uShallowColor, uDeepColor, smoothstep(280.0, 620.0, dist));
        vec3 color = mix(baseCol, uSkyColor, fresnel * 0.72);

        // Specular sun sparkle path across waves
        vec3 refl = reflect(-normalize(uSunDir), n);
        float spec = pow(max(dot(viewDir, refl), 0.0), 86.0);
        color += uSunColor * spec * 1.45;

        // Horizon atmospheric fade
        float fog = smoothstep(550.0, 1750.0, dist);
        color = mix(color, uSkyColor, fog * 0.88);

        gl_FragColor = vec4(color, 0.92);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_LEVEL;
  return { mesh, waterUniforms };
}

export function buildWorld(scene: THREE.Scene, textures: ProceduralTextureSet): WorldObjects {
  const group = new THREE.Group();
  scene.add(group);

  // 1. Sky Dome
  const { mesh: skyMesh, skyUniforms } = buildSkyDome();
  group.add(skyMesh);

  // 2. Terrain
  const terrain = buildTerrain();
  group.add(terrain);

  // 3. Ocean
  const { mesh: ocean, waterUniforms } = buildOcean();
  group.add(ocean);

  // 4. Road ribbons
  for (const road of ALL_ROADS) {
    const ribbon = buildRoadRibbon(road, textures);
    group.add(ribbon);
  }

  // Shared materials for world landmarks
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2a313c, metalness: 0.72, roughness: 0.36 });
  const whiteStucco = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.78, metalness: 0.04 });
  const redPaint = new THREE.MeshStandardMaterial({ color: 0xb92c28, roughness: 0.45, metalness: 0.1 });
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff5db,
    emissive: 0xffd28a,
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });
  const festivalAccentMat = new THREE.MeshStandardMaterial({
    color: 0xff7a29,
    emissive: 0xff621a,
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });

  // 5. Highway Guardrails along elevated cliff bends (InstancedMesh posts + rails)
  const postGeo = new THREE.BoxGeometry(0.16, 0.92, 0.16);
  const railGeo = new THREE.BoxGeometry(0.12, 0.34, 4.4);
  const postMatrices: THREE.Matrix4[] = [];
  const railMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < MAIN_ROAD.samples.length; i += 2) {
    const s = MAIN_ROAD.samples[i];
    if (s.y > 7.5 || Math.hypot(s.x - 18, s.z - 128) < 42) {
      const sideX = -s.tz;
      const sideZ = s.tx;
      const angle = Math.atan2(s.tx, s.tz);
      for (const dir of [-1, 1]) {
        // Leave Festival hub apron open on inner side
        if (Math.hypot(s.x - 18, s.z - 128) < 55 && dir === 1) continue;
        const px = s.x + sideX * dir * (s.halfWidth + 0.75);
        const pz = s.z + sideZ * dir * (s.halfWidth + 0.75);
        const py = groundHeightAt(px, pz);
        dummy.position.set(px, py + 0.46, pz);
        dummy.rotation.set(0, angle, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postMatrices.push(dummy.matrix.clone());

        dummy.position.set(px, py + 0.68, pz);
        dummy.updateMatrix();
        railMatrices.push(dummy.matrix.clone());
      }
    }
  }

  const guardRailMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ae, metalness: 0.62, roughness: 0.48 });
  const postsInst = new THREE.InstancedMesh(postGeo, steelMat, postMatrices.length);
  const railsInst = new THREE.InstancedMesh(railGeo, guardRailMat, railMatrices.length);
  postMatrices.forEach((m, i) => postsInst.setMatrixAt(i, m));
  railMatrices.forEach((m, i) => railsInst.setMatrixAt(i, m));
  postsInst.computeBoundingSphere();
  railsInst.computeBoundingSphere();
  group.add(postsInst, railsInst);

  // 6. Highway Streetlights (Festival Hub + Coastal Highway)
  const lampPositions: Array<{ x: number; z: number; angle: number }> = [];
  for (let i = 0; i < MAIN_ROAD.samples.length; i += 10) {
    const s = MAIN_ROAD.samples[i];
    const sideX = -s.tz;
    const sideZ = s.tx;
    const sideDir = i % 20 === 0 ? 1 : -1;
    lampPositions.push({
      x: s.x + sideX * sideDir * (s.halfWidth + 2.2),
      z: s.z + sideZ * sideDir * (s.halfWidth + 2.2),
      angle: Math.atan2(-sideX * sideDir, -sideZ * sideDir),
    });
  }
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.6, 8);
  const armGeo = new THREE.BoxGeometry(0.12, 0.12, 2.2);
  const bulbGeo = new THREE.BoxGeometry(0.32, 0.14, 0.72);
  const poleInst = new THREE.InstancedMesh(poleGeo, steelMat, lampPositions.length);
  const armInst = new THREE.InstancedMesh(armGeo, steelMat, lampPositions.length);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, lampBulbMat, lampPositions.length);
  lampPositions.forEach((lp, i) => {
    const y = groundHeightAt(lp.x, lp.z);
    dummy.position.set(lp.x, y + 3.8, lp.z);
    dummy.rotation.set(0, lp.angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lp.x + Math.sin(lp.angle) * 0.95, y + 7.55, lp.z + Math.cos(lp.angle) * 0.95);
    dummy.updateMatrix();
    armInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lp.x + Math.sin(lp.angle) * 1.75, y + 7.45, lp.z + Math.cos(lp.angle) * 1.75);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
  });
  poleInst.computeBoundingSphere();
  armInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  group.add(poleInst, armInst, bulbInst);

  // 7. Solstice Festival Hub Landmark (Start/Finish Gantry, Main Stage, Rotating Ferris Wheel)
  const hubX = 18;
  const hubZ = 128;
  const hubY = groundHeightAt(hubX, hubZ);
  const gantry = new THREE.Group();
  gantry.position.set(hubX, hubY, hubZ);
  gantry.rotation.y = Math.PI / 2;

  const legGeo = new THREE.BoxGeometry(1.1, 11.5, 1.1);
  const legL = new THREE.Mesh(legGeo, steelMat);
  legL.position.set(-8.6, 5.75, 0);
  legL.castShadow = true;
  const legR = legL.clone();
  legR.position.x = 8.6;
  gantry.add(legL, legR);

  const bannerMat = new THREE.MeshStandardMaterial({
    map: textures.festivalBanner,
    roughness: 0.4,
    metalness: 0.1,
    emissive: 0x331c0b,
    emissiveIntensity: 0.45,
  });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(18.6, 3.0, 1.4), bannerMat);
  banner.position.set(0, 10.6, 0);
  banner.castShadow = true;
  gantry.add(banner);

  // Accent light strips along legs
  const stripGeo = new THREE.BoxGeometry(0.18, 9.2, 0.18);
  const sL = new THREE.Mesh(stripGeo, festivalAccentMat);
  sL.position.set(-8.0, 4.9, 0.56);
  const sR = sL.clone();
  sR.position.x = 8.0;
  gantry.add(sL, sR);
  group.add(gantry);

  // Festival Stage Pavilions beside hub straight
  const stageBaseY = groundHeightAt(12, 152);
  const stageGroup = new THREE.Group();
  stageGroup.position.set(12, stageBaseY, 152);
  const stageDeck = new THREE.Mesh(new THREE.BoxGeometry(28, 1.6, 12), steelMat);
  stageDeck.position.y = 0.8;
  stageDeck.receiveShadow = true;
  stageGroup.add(stageDeck);

  const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(30, 0.9, 13.5), whiteStucco);
  canopyRoof.position.set(0, 11.2, 0);
  canopyRoof.rotation.x = 0.08;
  canopyRoof.castShadow = true;
  stageGroup.add(canopyRoof);

  for (const px of [-12, 0, 12]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 11, 10), steelMat);
    col.position.set(px, 5.6, -5.2);
    col.castShadow = true;
    stageGroup.add(col);
  }
  const screenMat = new THREE.MeshStandardMaterial({
    map: textures.festivalBanner,
    emissive: 0xff8033,
    emissiveIntensity: 0.4,
    roughness: 0.25,
  });
  const stageScreen = new THREE.Mesh(new THREE.BoxGeometry(22, 6.2, 0.5), screenMat);
  stageScreen.position.set(0, 5.6, 4.8);
  stageGroup.add(stageScreen);
  group.add(stageGroup);

  // Rotating Ferris Wheel overlooking the Festival & Bay
  const fwX = 62;
  const fwZ = 166;
  const fwY = groundHeightAt(fwX, fwZ);
  const ferrisGroup = new THREE.Group();
  ferrisGroup.position.set(fwX, fwY, fwZ);
  ferrisGroup.rotation.y = -0.35;

  for (const sx of [-1, 1]) {
    const strutA = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 29, 8), steelMat);
    strutA.position.set(sx * 7, 13, 0);
    strutA.rotation.z = sx * 0.24;
    strutA.castShadow = true;
    ferrisGroup.add(strutA);
  }

  const ferrisWheel = new THREE.Group();
  ferrisWheel.position.set(0, 26, 0);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(20, 0.55, 10, 32), whiteStucco);
  rim.castShadow = true;
  ferrisWheel.add(rim);
  const innerRim = new THREE.Mesh(new THREE.TorusGeometry(13.5, 0.32, 8, 28), festivalAccentMat);
  ferrisWheel.add(innerRim);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 40, 6), steelMat);
    spoke.rotation.z = a;
    ferrisWheel.add(spoke);

    const pod = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.2, 2.4), i % 2 === 0 ? festivalAccentMat : lampBulbMat);
    pod.position.set(Math.cos(a) * 20, Math.sin(a) * 20, 0);
    ferrisWheel.add(pod);
  }
  ferrisGroup.add(ferrisWheel);
  group.add(ferrisGroup);

  // 8. Coastal Lighthouse Landmark (Capo Headland)
  const lhInfo = LANDMARKS.find((l) => l.type === 'lighthouse')!;
  const lhY = groundHeightAt(lhInfo.x, lhInfo.z);
  const lhGroup = new THREE.Group();
  lhGroup.position.set(lhInfo.x, lhY, lhInfo.z);

  const lhTower1 = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 8, 16), whiteStucco);
  lhTower1.position.y = 4;
  lhTower1.castShadow = true;
  const lhTower2 = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 6, 16), redPaint);
  lhTower2.position.y = 11;
  lhTower2.castShadow = true;
  const lhTower3 = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.6, 6, 16), whiteStucco);
  lhTower3.position.y = 17;
  lhTower3.castShadow = true;
  const lhLantern = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 2.8, 12), lampBulbMat);
  lhLantern.position.y = 21.4;
  const lhCap = new THREE.Mesh(new THREE.ConeGeometry(2.4, 2.6, 14), redPaint);
  lhCap.position.y = 24;
  lhGroup.add(lhTower1, lhTower2, lhTower3, lhLantern, lhCap);

  const lighthouseBeam = new THREE.Group();
  lighthouseBeam.position.y = 21.4;
  const beamGeo = new THREE.ConeGeometry(6.5, 65, 16, 1, true);
  beamGeo.rotateZ(Math.PI / 2);
  beamGeo.translate(32.5, 0, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff3c4,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  lighthouseBeam.add(new THREE.Mesh(beamGeo, beamMat));
  lhGroup.add(lighthouseBeam);
  group.add(lhGroup);

  // 9. Redrock Natural Sandstone Arch spanning western canyon highway
  const canyon = LANDMARKS.find((l) => l.type === 'canyon')!;
  const archRoad = findClosestRoad(canyon.x, canyon.z);
  const archAngle = archRoad ? Math.atan2(archRoad.sample.tx, archRoad.sample.tz) : 0;
  const archY = groundHeightAt(canyon.x, canyon.z);
  const archGroup = new THREE.Group();
  archGroup.position.set(canyon.x, archY, canyon.z);
  archGroup.rotation.y = archAngle;
  const sandstoneMat = new THREE.MeshStandardMaterial({ color: 0xa26646, roughness: 0.94, metalness: 0.02 });
  const archMesh = new THREE.Mesh(new THREE.TorusGeometry(15.5, 3.6, 10, 22, Math.PI), sandstoneMat);
  archMesh.position.y = -0.5;
  archMesh.castShadow = true;
  archMesh.receiveShadow = true;
  archGroup.add(archMesh);
  group.add(archGroup);

  // 10. Stunt Jump Ramps
  const rampMat = new THREE.MeshStandardMaterial({
    color: 0x262d38,
    roughness: 0.6,
    metalness: 0.25,
  });
  const chevronMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.6,
    roughness: 0.35,
  });
  for (const r of RAMPS) {
    const baseY = groundHeightAt(r.x, r.z);
    const rg = new THREE.Group();
    rg.position.set(r.x, baseY, r.z);
    rg.rotation.y = r.angle;

    // Build curved extruded ramp wedge
    const shape = new THREE.Shape();
    shape.moveTo(-r.length * 0.5, 0);
    shape.lineTo(r.length * 0.5, 0);
    shape.lineTo(r.length * 0.5, r.height);
    const steps = 10;
    for (let s = steps; s >= 0; s--) {
      const p = s / steps;
      shape.lineTo(-r.length * 0.5 + p * r.length, Math.pow(p, 1.35) * r.height);
    }
    shape.closePath();

    const rGeo = new THREE.ExtrudeGeometry(shape, { depth: r.width, bevelEnabled: false });
    rGeo.translate(0, 0, -r.width * 0.5);
    rGeo.rotateY(-Math.PI / 2);
    rGeo.computeVertexNormals();
    const rMesh = new THREE.Mesh(rGeo, rampMat);
    rMesh.castShadow = true;
    rMesh.receiveShadow = true;
    rg.add(rMesh);

    // Amber safety side rails
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, r.length * 0.96), chevronMat);
      strip.position.set(side * (r.width * 0.5 - 0.1), r.height * 0.45, 0);
      strip.rotation.x = -Math.atan2(r.height, r.length);
      rg.add(strip);
    }
    group.add(rg);
  }

  // 11. Speed Trap Gates
  const speedTrapMeshes = new Map<string, THREE.Group>();
  const trapGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  for (const st of SPEED_TRAPS) {
    const sy = groundHeightAt(st.x, st.z);
    const g = new THREE.Group();
    g.position.set(st.x, sy, st.z);
    g.rotation.y = st.angle;
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.65, 8.2, 0.65), steelMat);
      p.position.set(side * (st.width * 0.55), 4.1, 0);
      p.castShadow = true;
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.2, 0.28), trapGlowMat);
      glow.position.set(side * (st.width * 0.55 - 0.38), 4.0, 0);
      g.add(p, glow);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(st.width * 1.12, 0.65, 0.65), trapGlowMat);
    bar.position.y = 8.2;
    g.add(bar);
    group.add(g);
    speedTrapMeshes.set(st.id, g);
  }

  // 12. Drift Zone Flag Pylons
  const driftFlagMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.7,
    roughness: 0.35,
  });
  for (const dz of DRIFT_ZONES) {
    for (const pt of dz.points) {
      const road = findClosestRoad(pt.x, pt.z);
      const sx = road ? -road.sample.tz : 1;
      const sz = road ? road.sample.tx : 0;
      const hw = road ? road.sample.halfWidth + 1.8 : 9;
      for (const side of [-1, 1]) {
        const fx = pt.x + sx * side * hw;
        const fz = pt.z + sz * side * hw;
        const fy = groundHeightAt(fx, fz);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.4, 8), steelMat);
        pole.position.set(fx, fy + 2.2, fz);
        const flag = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.35, 1.05), driftFlagMat);
        flag.position.set(fx, fy + 3.6, fz);
        group.add(pole, flag);
      }
    }
  }

  // 13. Smashable Horizon Bonus Boards
  const bonusBoardMeshes = new Map<string, THREE.Group>();
  const boardFaceMat = new THREE.MeshStandardMaterial({
    map: textures.bonusBoardMap,
    emissive: 0xd97706,
    emissiveIntensity: 0.38,
    roughness: 0.28,
  });
  for (const b of BONUS_BOARDS) {
    const by = groundHeightAt(b.x, b.z);
    const bg = new THREE.Group();
    bg.position.set(b.x, by, b.z);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.8, 0.24), boardFaceMat);
    panel.position.y = 1.9;
    panel.castShadow = true;
    bg.add(panel);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.2, 8), steelMat);
    stand.position.y = 0.6;
    bg.add(stand);
    group.add(bg);
    bonusBoardMeshes.set(b.id, bg);
  }

  // 14. Race Checkpoint Gates (toggled visible during active Sprint Race)
  const checkpointMeshes: THREE.Group[] = [];
  const cpMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 1.5,
    transparent: true,
    opacity: 0.85,
  });
  for (const cp of RACE_CHECKPOINTS) {
    const cy = groundHeightAt(cp.x, cp.z);
    const cg = new THREE.Group();
    cg.position.set(cp.x, cy, cp.z);
    cg.rotation.y = cp.angle;
    for (const side of [-1, 1]) {
      const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 9.5, 10), cpMat);
      flagPole.position.set(side * 7.8, 4.75, 0);
      cg.add(flagPole);
    }
    const archBeam = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.55, 0.55), cpMat);
    archBeam.position.y = 9.3;
    cg.add(archBeam);
    cg.visible = false;
    group.add(cg);
    checkpointMeshes.push(cg);
  }

  // 15. Instanced Forests (Alpine Pines, Coastal Palms, Geology Boulders)
  const rng = seededRand(202607);
  const pinePositions: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number }> = [];
  const palmPositions: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number }> = [];
  const rockPositions: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number }> = [];

  for (let i = 0; i < 2600; i++) {
    const rx = (rng() - 0.5) * 900;
    const rz = (rng() - 0.5) * 900;
    const h = groundHeightAt(rx, rz);
    if (h < WATER_LEVEL + 0.8) continue;

    // Keep roads, festival hub, and bonus boards unobstructed
    if (Math.hypot(rx - 18, rz - 128) < 58) continue;
    const road = findClosestRoad(rx, rz);
    if (road && road.dist < road.sample.halfWidth + 7.2) continue;

    const isDesert = rx < -150 && rz > -130 && rz < 190;
    if (h < 3.4 && rz > 20 && palmPositions.length < 220) {
      palmPositions.push({ x: rx, y: h, z: rz, s: 0.82 + rng() * 0.42, rot: rng() * Math.PI * 2, tint: rng() });
    } else if (!isDesert && h >= 3.2 && h < 24 && pinePositions.length < 620) {
      pinePositions.push({ x: rx, y: h, z: rz, s: 0.78 + rng() * 0.58, rot: rng() * Math.PI * 2, tint: rng() });
    } else if (rockPositions.length < 260 && (isDesert || h > 16 || h < 4.2)) {
      rockPositions.push({ x: rx, y: h, z: rz, s: 0.8 + rng() * 1.9, rot: rng() * Math.PI * 2, tint: rng() });
    }
  }

  // Multi-tier Alpine Pines (trunk + lower boughs + upper crown = 3 InstancedMeshes)
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.46, 3.6, 6);
  const tier1Geo = new THREE.ConeGeometry(2.6, 5.8, 7);
  const tier2Geo = new THREE.ConeGeometry(1.9, 5.2, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4d3a2c, roughness: 0.96 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.0 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, pinePositions.length);
  const t1Inst = new THREE.InstancedMesh(tier1Geo, pineMat, pinePositions.length);
  const t2Inst = new THREE.InstancedMesh(tier2Geo, pineMat, pinePositions.length);
  t1Inst.castShadow = true;
  const col = new THREE.Color();

  pinePositions.forEach((p, i) => {
    dummy.position.set(p.x, p.y + 1.8 * p.s, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x, p.y + 5.1 * p.s, p.z);
    dummy.updateMatrix();
    t1Inst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x, p.y + 8.1 * p.s, p.z);
    dummy.updateMatrix();
    t2Inst.setMatrixAt(i, dummy.matrix);

    col.setHSL(0.32 + p.tint * 0.06, 0.34, 0.16 + p.tint * 0.09);
    t1Inst.setColorAt(i, col);
    t2Inst.setColorAt(i, col.clone().multiplyScalar(1.12));
  });
  [trunkInst, t1Inst, t2Inst].forEach((m) => {
    m.computeBoundingSphere();
    group.add(m);
  });

  // Coastal Palms (curved trunk + radiating crown fronds)
  const palmTrunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 8.2, 6);
  const palmCrownGeo = new THREE.ConeGeometry(3.2, 2.2, 7);
  palmCrownGeo.scale(1, -0.55, 1);
  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, new THREE.MeshStandardMaterial({ color: 0x7d654e, roughness: 0.94 }), palmPositions.length);
  const palmCrownInst = new THREE.InstancedMesh(palmCrownGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 }), palmPositions.length);
  palmPositions.forEach((p, i) => {
    dummy.position.set(p.x, p.y + 3.9 * p.s, p.z);
    dummy.rotation.set(0.08, p.rot, 0.05);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    palmTrunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x + Math.sin(p.rot) * 0.2, p.y + 8.0 * p.s, p.z + Math.cos(p.rot) * 0.2);
    dummy.updateMatrix();
    palmCrownInst.setMatrixAt(i, dummy.matrix);
    col.setHSL(0.25 + p.tint * 0.06, 0.42, 0.24 + p.tint * 0.1);
    palmCrownInst.setColorAt(i, col);
  });
  palmTrunkInst.computeBoundingSphere();
  palmCrownInst.computeBoundingSphere();
  group.add(palmTrunkInst, palmCrownInst);

  // Sculpted Boulders & Outcrops
  const rockGeo = new THREE.DodecahedronGeometry(1.4, 1);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.02 });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockPositions.length);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  rockPositions.forEach((r, i) => {
    dummy.position.set(r.x, r.y + r.s * 0.45, r.z);
    dummy.rotation.set(r.rot * 0.5, r.rot, r.rot * 0.3);
    dummy.scale.set(r.s * 1.25, r.s * 0.72, r.s);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
    const isRed = r.x < -140;
    col.set(isRed ? 0x9e6a4a : 0x727470).offsetHSL(0, 0, (r.tint - 0.5) * 0.12);
    rockInst.setColorAt(i, col);
  });
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material.dispose();
      }
    });
    scene.remove(group);
  };

  return {
    skyUniforms,
    waterUniforms,
    ferrisWheel,
    lighthouseBeam,
    lampBulbMat,
    festivalAccentMat,
    bonusBoardMeshes,
    checkpointMeshes,
    speedTrapMeshes,
    dispose,
  };
}
