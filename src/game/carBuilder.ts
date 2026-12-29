import * as THREE from 'three';
import type { CarId, CarSpec, PaintSwatch } from './types';
import { CARS, PAINT_SWATCHES } from './types';
import type { ProceduralTextureSet } from './textures';

export interface BuiltVehicle {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheelPivots: THREE.Group[];   // [FL, FR, RL, RR] — steering (front) + suspension Y
  wheelSpinners: THREE.Group[]; // [FL, FR, RL, RR] — rolling X rotation
  paintMaterials: THREE.MeshPhysicalMaterial[];
  brakeLightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  lightBeams: THREE.Mesh[];
  headlightSpot: THREE.SpotLight | null;
  boostFlames: THREE.Mesh[];
  contactShadow: THREE.Mesh;
  spec: CarSpec;
  setPaint: (swatch: PaintSwatch) => void;
  dispose: () => void;
}

function makeRoundedShape(pts: Array<[number, number]>): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  return shape;
}

function createBodyProfile(id: CarId): { shape: THREE.Shape; width: number; bevel: number } {
  if (id === 'apex_gtr') {
    // Low-slung mid-engine hypercar side profile (X = length along +Z, Y = height)
    const shape = new THREE.Shape();
    shape.moveTo(-2.22, 0.24);
    shape.lineTo(-2.30, 0.42);
    shape.quadraticCurveTo(-2.25, 0.72, -1.96, 0.84);
    shape.lineTo(-1.12, 0.90);
    shape.quadraticCurveTo(-0.72, 1.18, -0.18, 1.24); // teardrop canopy peak
    shape.quadraticCurveTo(0.45, 1.22, 0.98, 0.86);   // sloped windshield
    shape.quadraticCurveTo(1.62, 0.78, 2.18, 0.56);   // low aero hood
    shape.quadraticCurveTo(2.36, 0.44, 2.34, 0.26);   // sculpted nose splitter
    shape.lineTo(1.88, 0.20);
    shape.lineTo(-1.90, 0.20);
    shape.closePath();
    return { shape, width: 1.72, bevel: 0.14 };
  }

  if (id === 'strada_v12') {
    // Long-hood Italian Grand Tourer fastback profile
    const shape = new THREE.Shape();
    shape.moveTo(-2.28, 0.26);
    shape.lineTo(-2.34, 0.52);
    shape.quadraticCurveTo(-2.22, 0.84, -1.78, 0.92);
    shape.quadraticCurveTo(-1.12, 1.20, -0.45, 1.28);
    shape.quadraticCurveTo(0.05, 1.28, 0.42, 0.92);
    shape.quadraticCurveTo(1.36, 0.90, 2.12, 0.68);
    shape.quadraticCurveTo(2.38, 0.54, 2.36, 0.28);
    shape.lineTo(-2.28, 0.26);
    shape.closePath();
    return { shape, width: 1.70, bevel: 0.13 };
  }

  // Nomad Raid trophy buggy / rally SUV
  const shape = makeRoundedShape([
    [-2.05, 0.42],
    [-2.14, 0.88],
    [-1.65, 1.32],
    [-0.95, 1.62],
    [0.35, 1.62],
    [0.88, 1.18],
    [1.92, 1.06],
    [2.16, 0.72],
    [2.10, 0.42],
  ]);
  return { shape, width: 1.66, bevel: 0.10 };
}

function buildWheelAssembly(
  radius: number,
  width: number,
  caliperColor: number,
  rimMat: THREE.MeshStandardMaterial,
  tireMat: THREE.MeshStandardMaterial,
  rotorMat: THREE.MeshStandardMaterial,
  offroad: boolean,
): { pivot: THREE.Group; spinner: THREE.Group } {
  const pivot = new THREE.Group();
  const spinner = new THREE.Group();
  pivot.add(spinner);

  // Sculpted tire cylinder aligned along X axis
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, offroad ? 20 : 28);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  spinner.add(tire);

  // Off-road knobby tread lugs around circumference
  if (offroad) {
    const lugGeo = new THREE.BoxGeometry(width * 0.92, 0.045, 0.08);
    const lugCount = 16;
    for (let i = 0; i < lugCount; i++) {
      const a = (i / lugCount) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, tireMat);
      lug.position.set(0, Math.sin(a) * (radius - 0.005), Math.cos(a) * (radius - 0.005));
      lug.rotation.x = -a;
      spinner.add(lug);
    }
  }

  // Rim outer barrel
  const rimRadius = radius * (offroad ? 0.56 : 0.68);
  const rimLipGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, width + 0.015, 24);
  rimLipGeo.rotateZ(Math.PI / 2);
  const rimLip = new THREE.Mesh(rimLipGeo, new THREE.MeshStandardMaterial({
    color: 0x0e1116,
    roughness: 0.35,
    metalness: 0.7,
  }));
  spinner.add(rimLip);

  // Bright forged rim ring
  const ringGeo = new THREE.TorusGeometry(rimRadius * 0.92, 0.022, 8, 24);
  ringGeo.rotateY(Math.PI / 2);
  const outerRing = new THREE.Mesh(ringGeo, rimMat);
  outerRing.position.x = width * 0.46;
  spinner.add(outerRing);
  const innerRing = outerRing.clone();
  innerRing.position.x = -width * 0.46;
  spinner.add(innerRing);

  // 5 twin Y-spokes on both faces
  const spokeGeo = new THREE.BoxGeometry(0.032, rimRadius * 1.72, 0.038);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI;
    const spokeA = new THREE.Mesh(spokeGeo, rimMat);
    spokeA.rotation.x = a;
    spokeA.position.x = width * 0.43;
    spinner.add(spokeA);

    const spokeB = spokeA.clone();
    spokeB.position.x = -width * 0.43;
    spinner.add(spokeB);
  }

  // Center hub cap
  const hubGeo = new THREE.CylinderGeometry(rimRadius * 0.22, rimRadius * 0.25, width + 0.04, 14);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  spinner.add(hub);

  // Slotted brake rotor (inside spinner)
  const rotorGeo = new THREE.CylinderGeometry(rimRadius * 0.78, rimRadius * 0.78, 0.04, 24);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  rotor.position.x = 0.03;
  spinner.add(rotor);

  // Fixed brake caliper attached to steering pivot (does NOT spin!)
  const caliperMat = new THREE.MeshStandardMaterial({
    color: caliperColor,
    roughness: 0.28,
    metalness: 0.35,
  });
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.11, rimRadius * 0.56, 0.14), caliperMat);
  caliper.position.set(0.02, rimRadius * 0.1, -rimRadius * 0.55);
  pivot.add(caliper);

  return { pivot, spinner };
}

export function buildVehicle(
  carId: CarId,
  paintSwatch: PaintSwatch | undefined,
  textures: ProceduralTextureSet,
  withHeadlightSpot = false,
): BuiltVehicle {
  const spec = CARS.find((c) => c.id === carId) ?? CARS[0];
  const swatch = paintSwatch ?? PAINT_SWATCHES.find((p) => p.hex === spec.defaultColor) ?? PAINT_SWATCHES[0];

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(swatch.hex),
    metalness: swatch.metalness,
    roughness: swatch.roughness,
    clearcoat: swatch.clearcoat,
    clearcoatRoughness: 0.07,
    reflectivity: 1.0,
    envMapIntensity: 1.35,
  });
  const paintMaterials = [paintMat];

  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: 0x1b1f27,
    map: textures.carbonMap,
    metalness: 0.45,
    roughness: 0.28,
    clearcoat: 0.8,
    clearcoatRoughness: 0.14,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x101318,
    roughness: 0.52,
    metalness: 0.25,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1118,
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.86,
    envMapIntensity: 1.6,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe5e7eb,
    metalness: 0.96,
    roughness: 0.14,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: carId === 'strada_v12' ? 0xd4af37 : carId === 'nomad_raid' ? 0x262a31 : 0xd8dde5,
    metalness: 0.9,
    roughness: 0.2,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x15171b,
    roughness: 0.88,
    metalness: 0.04,
  });

  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    map: textures.brakeRotorMap,
    metalness: 0.82,
    roughness: 0.34,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff4d6,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x8f0d16,
    emissive: 0xff1e2d,
    emissiveIntensity: 0.9,
    roughness: 0.18,
  });

  // 1. Primary sculpted body extruded along X then rotated so +Z is forward!
  const { shape, width, bevel } = createBodyProfile(carId);
  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.65,
    bevelSegments: 4,
    curveSegments: 16,
  });
  bodyGeo.translate(0, 0, -(width - bevel * 2) * 0.5);
  // Rotate so shape X (+forward) aligns with +Z (car forward)
  bodyGeo.rotateY(-Math.PI / 2);
  bodyGeo.computeVertexNormals();
  const mainBody = new THREE.Mesh(bodyGeo, paintMat);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  bodyGroup.add(mainBody);

  // 2. Sculpted cabin greenhouse glass canopy
  const canopyLen = carId === 'apex_gtr' ? 2.15 : carId === 'strada_v12' ? 2.02 : 1.9;
  const canopyY = carId === 'nomad_raid' ? 1.34 : 0.98;
  const canopyH = carId === 'nomad_raid' ? 0.48 : 0.36;
  const canopyGeo = new THREE.BoxGeometry(width * 0.78, canopyH, canopyLen);
  const canopy = new THREE.Mesh(canopyGeo, glassMat);
  canopy.position.set(0, canopyY, carId === 'strada_v12' ? -0.34 : 0.02);
  // Taper slightly on top for aerodynamic silhouette
  const cPos = canopyGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    if (cPos.getY(i) > 0) {
      cPos.setX(i, cPos.getX(i) * 0.84);
      cPos.setZ(i, cPos.getZ(i) * 0.72);
    }
  }
  canopyGeo.computeVertexNormals();
  canopy.castShadow = true;
  bodyGroup.add(canopy);

  // Roof cap painted panel on top of canopy for authentic pillars
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.64, 0.07, canopyLen * 0.54),
    carId === 'apex_gtr' ? carbonMat : paintMat,
  );
  roofCap.position.set(0, canopyY + canopyH * 0.5, carId === 'strada_v12' ? -0.38 : -0.05);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  // 3. Lower Aero Trim: Front Splitter, Side Skirts, Rear Diffuser
  const yFloor = carId === 'nomad_raid' ? 0.40 : 0.16;
  const splitter = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.96, 0.06, 0.65),
    carbonMat,
  );
  splitter.position.set(0, yFloor, spec.length * 0.44);
  bodyGroup.add(splitter);

  const skirtGeo = new THREE.BoxGeometry(0.14, 0.10, 2.35);
  const skirtL = new THREE.Mesh(skirtGeo, carbonMat);
  skirtL.position.set(spec.width * 0.43, yFloor + 0.05, 0);
  bodyGroup.add(skirtL);
  const skirtR = skirtL.clone();
  skirtR.position.x = -skirtL.position.x;
  bodyGroup.add(skirtR);

  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.84, 0.18, 0.36),
    carbonMat,
  );
  diffuser.position.set(0, yFloor + 0.08, -spec.length * 0.47);
  bodyGroup.add(diffuser);

  // Flared wide wheel arches (4)
  const archOffsets: Array<[number, number]> = [
    [spec.width * 0.43, 1.38],
    [-spec.width * 0.43, 1.38],
    [spec.width * 0.45, -1.36],
    [-spec.width * 0.45, -1.36],
  ];
  const archGeo = new THREE.CylinderGeometry(
    spec.wheelRadius + 0.09,
    spec.wheelRadius + 0.09,
    0.26,
    18,
    1,
    false,
    0,
    Math.PI,
  );
  archGeo.rotateZ(Math.PI / 2);
  archGeo.rotateX(Math.PI / 2);
  for (const [ax, az] of archOffsets) {
    const arch = new THREE.Mesh(archGeo, carId === 'nomad_raid' ? trimMat : paintMat);
    arch.position.set(ax, spec.wheelRadius + 0.05, az);
    arch.castShadow = true;
    bodyGroup.add(arch);
  }

  // Front grille air intake
  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.62, 0.20, 0.12),
    trimMat,
  );
  grille.position.set(0, yFloor + 0.18, spec.length * 0.49);
  bodyGroup.add(grille);

  // 4. Car-specific hero silhouette accents
  if (carId === 'apex_gtr') {
    // Swan-neck carbon rear GT wing
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.05, 0.34), carbonMat);
    wingBlade.position.set(0, 1.18, -2.08);
    wingBlade.rotation.x = 0.09;
    wingBlade.castShadow = true;
    bodyGroup.add(wingBlade);

    const endplateGeo = new THREE.BoxGeometry(0.04, 0.22, 0.42);
    const epL = new THREE.Mesh(endplateGeo, paintMat);
    epL.position.set(0.97, 1.16, -2.08);
    bodyGroup.add(epL);
    const epR = epL.clone();
    epR.position.x = -0.97;
    bodyGroup.add(epR);

    const pylonGeo = new THREE.BoxGeometry(0.045, 0.38, 0.14);
    const pyL = new THREE.Mesh(pylonGeo, carbonMat);
    pyL.position.set(0.38, 1.0, -2.02);
    pyL.rotation.x = -0.25;
    bodyGroup.add(pyL);
    const pyR = pyL.clone();
    pyR.position.x = -0.38;
    bodyGroup.add(pyR);

    // Side aero mirror pods
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.14), carbonMat);
      m.position.set(side * 0.96, 0.92, 0.65);
      bodyGroup.add(m);
    }
  } else if (carId === 'strada_v12') {
    // Sleek ducktail spoiler & hood power bulge
    const duck = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 0.24), paintMat);
    duck.position.set(0, 0.94, -2.18);
    duck.rotation.x = -0.22;
    duck.castShadow = true;
    bodyGroup.add(duck);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 2.3), carbonMat);
    stripe.position.set(0, 0.89, 1.08);
    stripe.rotation.x = 0.09;
    bodyGroup.add(stripe);

    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.08, 0.13), paintMat);
      m.position.set(side * 0.95, 0.92, 0.56);
      bodyGroup.add(m);
    }
  } else {
    // Nomad Raid: Roof LED lightbar, tubular roll cage, rear spare wheel
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.09, 0.12), headlightMat);
    rack.position.set(0, 1.72, 0.55);
    bodyGroup.add(rack);
    const rackHousing = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.13, 0.16), trimMat);
    rackHousing.position.set(0, 1.72, 0.50);
    bodyGroup.add(rackHousing);

    // Spare wheel mounted diagonally on rear deck
    const spare = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.26, 18),
      tireMat,
    );
    spare.position.set(0, 1.18, -1.86);
    spare.rotation.x = Math.PI * 0.28;
    spare.castShadow = true;
    bodyGroup.add(spare);

    // Front bullbar
    const bull = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 0.18), chromeMat);
    bull.position.set(0, 0.72, 2.18);
    bodyGroup.add(bull);
  }

  // 5. Recessed LED Headlights & Full-width Rear Taillight Bar
  const hlY = carId === 'nomad_raid' ? 0.88 : 0.56;
  const hlZ = spec.length * 0.485;
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.10, 0.14), headlightMat);
    hl.position.set(side * 0.62, hlY, hlZ - 0.06);
    hl.rotation.y = side * -0.18;
    bodyGroup.add(hl);
  }

  const tailY = carId === 'nomad_raid' ? 0.92 : 0.68;
  const tailBar = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.78, 0.075, 0.09),
    brakeLightMat,
  );
  tailBar.position.set(0, tailY, -spec.length * 0.488);
  bodyGroup.add(tailBar);

  // Rear license plate
  const plateMat = new THREE.MeshStandardMaterial({
    map: textures.licensePlate,
    roughness: 0.4,
    metalness: 0.1,
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.14), plateMat);
  plate.position.set(0, tailY - 0.22, -spec.length * 0.495);
  plate.rotation.y = Math.PI;
  bodyGroup.add(plate);

  // 6. Quad chrome exhaust pipes + boost flames
  const exhaustGeo = new THREE.CylinderGeometry(0.052, 0.058, 0.2, 12);
  exhaustGeo.rotateX(Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.06, 0.62, 10);
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const boostFlames: THREE.Mesh[] = [];
  for (const ex of [-0.52, -0.36, 0.36, 0.52]) {
    const pipe = new THREE.Mesh(exhaustGeo, chromeMat);
    pipe.position.set(ex, yFloor + 0.12, -spec.length * 0.49);
    bodyGroup.add(pipe);

    if (Math.abs(ex) > 0.4) {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(ex, yFloor + 0.12, -spec.length * 0.49 - 0.34);
      flame.visible = false;
      bodyGroup.add(flame);
      boostFlames.push(flame);
    }
  }

  // Subtle volumetric headlight glow cones (shown at Dusk / Night)
  const lightBeams: THREE.Mesh[] = [];
  const beamGeo = new THREE.ConeGeometry(2.6, 18, 16, 1, true);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0, 9);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff5d6,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const side of [-1, 1]) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(side * 0.64, hlY - 0.04, hlZ);
    beam.rotation.x = 0.05;
    beam.visible = false;
    bodyGroup.add(beam);
    lightBeams.push(beam);
  }

  // Optional real SpotLight for player car illumination at dusk/night
  let headlightSpot: THREE.SpotLight | null = null;
  if (withHeadlightSpot) {
    headlightSpot = new THREE.SpotLight(0xfff1cc, 0, 72, Math.PI / 5.2, 0.55, 1.35);
    headlightSpot.position.set(0, hlY + 0.25, hlZ + 0.1);
    const target = new THREE.Object3D();
    target.position.set(0, 0.2, 28);
    bodyGroup.add(target);
    headlightSpot.target = target;
    bodyGroup.add(headlightSpot);
  }

  // 7. Four articulated multi-part wheel assemblies [FL, FR, RL, RR]
  const wheelWidth = carId === 'nomad_raid' ? 0.38 : 0.31;
  const caliperColor = swatch.id === 'crimson' ? 0xfbbf24 : swatch.id === 'cobalt' ? 0xf97316 : 0xef4444;
  const wheelCoords: Array<[number, number]> = [
    [spec.width * 0.43, 1.38],   // FL (note: +X is left in car forward=+Z right-handed frame)
    [-spec.width * 0.43, 1.38],  // FR
    [spec.width * 0.45, -1.36],  // RL
    [-spec.width * 0.45, -1.36], // RR
  ];
  const wheelPivots: THREE.Group[] = [];
  const wheelSpinners: THREE.Group[] = [];

  for (const [wx, wz] of wheelCoords) {
    const { pivot, spinner } = buildWheelAssembly(
      spec.wheelRadius,
      wheelWidth,
      caliperColor,
      rimMat,
      tireMat,
      rotorMat,
      carId === 'nomad_raid',
    );
    pivot.position.set(wx, spec.wheelRadius, wz);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelSpinners.push(spinner);
  }

  // 8. Soft radial contact shadow grounded beneath chassis
  const shadowGeo = new THREE.PlaneGeometry(spec.width * 1.48, spec.length * 1.28);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.04;
  root.add(contactShadow);

  const setPaint = (next: PaintSwatch) => {
    paintMat.color.set(next.hex);
    paintMat.metalness = next.metalness;
    paintMat.roughness = next.roughness;
    paintMat.clearcoat = next.clearcoat;
  };

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material.dispose();
        }
      }
    });
  };

  return {
    root,
    bodyGroup,
    wheelPivots,
    wheelSpinners,
    paintMaterials,
    brakeLightMat,
    headlightMat,
    lightBeams,
    headlightSpot,
    boostFlames,
    contactShadow,
    spec,
    setPaint,
    dispose,
  };
}
