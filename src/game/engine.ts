import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  type ActiveRaceState,
  type CameraMode,
  type CarId,
  CARS,
  type GameMode,
  type HudSnapshot,
  PAINT_SWATCHES,
  type SaveData,
  type SkillToast,
  type SurfaceType,
  type TimeOfDayPreset,
} from './types';
import { loadSaveData, persistSaveData } from './storage';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { buildVehicle, type BuiltVehicle } from './carBuilder';
import { buildWorld, type WorldObjects } from './worldBuilder';
import {
  BONUS_BOARDS,
  DRIFT_ZONES,
  getBiomeName,
  getRampHeightAt,
  getResetSpot,
  getSurfaceAt,
  groundHeightAt,
  groundNormalAt,
  MAIN_ROAD,
  PLAYER_SPAWN,
  RACE_CHECKPOINTS,
  SPEED_TRAPS,
  WATER_LEVEL,
} from './worldData';
import { EngineAudio } from './audio';

// Reusable scratch math objects (zero GC allocations inside render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();

interface LightingTarget {
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fogColor: THREE.Color;
  fogDensity: number;
  skyTop: THREE.Color;
  skyMid: THREE.Color;
  skyHorizon: THREE.Color;
  waterShallow: THREE.Color;
  waterDeep: THREE.Color;
  cloudOpacity: number;
  starIntensity: number;
  exposure: number;
  lampEmissive: number;
  headlightIntensity: number;
}

const TIME_PRESETS: Record<TimeOfDayPreset, LightingTarget> = {
  golden: {
    sunDir: new THREE.Vector3(0.76, 0.21, -0.61).normalize(),
    sunColor: new THREE.Color(0xffc987),
    sunIntensity: 3.1,
    hemiSky: new THREE.Color(0x88a9d1),
    hemiGround: new THREE.Color(0x52402d),
    hemiIntensity: 1.05,
    fogColor: new THREE.Color(0xe6b68d),
    fogDensity: 0.00125,
    skyTop: new THREE.Color(0x1f4978),
    skyMid: new THREE.Color(0x748fb0),
    skyHorizon: new THREE.Color(0xf2b579),
    waterShallow: new THREE.Color(0x1f828a),
    waterDeep: new THREE.Color(0x0c3454),
    cloudOpacity: 0.44,
    starIntensity: 0.0,
    exposure: 1.06,
    lampEmissive: 0.45,
    headlightIntensity: 0.2,
  },
  midday: {
    sunDir: new THREE.Vector3(0.35, 0.82, -0.45).normalize(),
    sunColor: new THREE.Color(0xfff8eb),
    sunIntensity: 3.4,
    hemiSky: new THREE.Color(0x9ec9f5),
    hemiGround: new THREE.Color(0x5c5b48),
    hemiIntensity: 1.25,
    fogColor: new THREE.Color(0xc5def0),
    fogDensity: 0.00095,
    skyTop: new THREE.Color(0x1d68b5),
    skyMid: new THREE.Color(0x6da8e0),
    skyHorizon: new THREE.Color(0xcfe4f5),
    waterShallow: new THREE.Color(0x1fa3a8),
    waterDeep: new THREE.Color(0x0d4f7a),
    cloudOpacity: 0.36,
    starIntensity: 0.0,
    exposure: 1.0,
    lampEmissive: 0.0,
    headlightIntensity: 0.0,
  },
  dusk: {
    sunDir: new THREE.Vector3(-0.78, 0.09, -0.62).normalize(),
    sunColor: new THREE.Color(0xff844f),
    sunIntensity: 2.1,
    hemiSky: new THREE.Color(0x4b5c8c),
    hemiGround: new THREE.Color(0x28212e),
    hemiIntensity: 0.85,
    fogColor: new THREE.Color(0x695a78),
    fogDensity: 0.00145,
    skyTop: new THREE.Color(0x111938),
    skyMid: new THREE.Color(0x404270),
    skyHorizon: new THREE.Color(0xc96c59),
    waterShallow: new THREE.Color(0x1f5266),
    waterDeep: new THREE.Color(0x0a1c36),
    cloudOpacity: 0.48,
    starIntensity: 0.35,
    exposure: 1.08,
    lampEmissive: 2.0,
    headlightIntensity: 1.0,
  },
  night: {
    sunDir: new THREE.Vector3(-0.42, 0.56, 0.71).normalize(),
    sunColor: new THREE.Color(0x7ca2e0),
    sunIntensity: 0.85,
    hemiSky: new THREE.Color(0x203152),
    hemiGround: new THREE.Color(0x10131a),
    hemiIntensity: 0.62,
    fogColor: new THREE.Color(0x121926),
    fogDensity: 0.00165,
    skyTop: new THREE.Color(0x050912),
    skyMid: new THREE.Color(0x0d1729),
    skyHorizon: new THREE.Color(0x1c2b45),
    waterShallow: new THREE.Color(0x0f2f40),
    waterDeep: new THREE.Color(0x061221),
    cloudOpacity: 0.22,
    starIntensity: 1.0,
    exposure: 1.12,
    lampEmissive: 3.2,
    headlightIntensity: 1.5,
  },
};

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  color: THREE.Color;
  active: boolean;
}

interface AiCar {
  vehicle: BuiltVehicle;
  t: number;
  speed: number;
  baseSpeed: number;
  laneOffset: number;
  isRacer: boolean;
  x: number;
  z: number;
  angle: number;
  wheelRot: number;
  raceProgress: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onWebglLost?: () => void;
}

export class SolsticeEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private pmrem: THREE.PMREMGenerator;
  private textures: ProceduralTextureSet;
  private world: WorldObjects;
  private audio = new EngineAudio();

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;

  private playerCar!: BuiltVehicle;
  private aiCars: AiCar[] = [];
  private save: SaveData;

  private mode: GameMode = 'title';
  private cameraMode: CameraMode = 'chase';
  private timeOfDay: TimeOfDayPreset;
  private curLight: LightingTarget;

  // Player physics state
  private px = PLAYER_SPAWN.x;
  private py = 6.3;
  private pz = PLAYER_SPAWN.z;
  private heading = PLAYER_SPAWN.angle;
  private vx = 0;
  private vz = 0;
  private vy = 0;
  private airborne = false;
  private jumpStartX = 0;
  private jumpStartZ = 0;
  private steerAngle = 0;
  private wheelSpin = 0;
  private pitch = 0;
  private roll = 0;
  private nitro = 100;
  private boosting = false;
  private gearIdx = 0;
  private rpmNorm = 0.2;
  private prevSpeedKmh = 0;
  private surface: SurfaceType = 'asphalt';
  private groundN = new THREE.Vector3(0, 1, 0);

  // Skill chain & events
  private skillPoints = 0;
  private skillMultiplier = 1;
  private skillLabel = '';
  private skillTimer = 0;
  private activeDriftZone: string | null = null;
  private driftZoneScore = 0;
  private trapCooldown = new Map<string, number>();
  private nearMissCooldown = 0;
  private race: ActiveRaceState | null = null;
  private toast: SkillToast | null = null;
  private toastTimer = 0;
  private toastIdSeq = 1;
  private activeWaypoint: { x: number; z: number } | null = null;

  // Particles & skid marks
  private particleMesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private particleCursor = 0;
  private skidMesh: THREE.InstancedMesh;
  private skidCursor = 0;
  private skidTimer = 0;

  // Orbit control state for garage / photo mode
  private orbitYaw = 0.65;
  private orbitPitch = 0.28;
  private orbitDist = 7.4;
  private pointerDown = false;
  private lastPx = 0;
  private lastPy = 0;

  // Smoothed camera state
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private titleAngle = 0;
  private clockTime = 0;
  private lastFrameMs = 0;
  private hudEmitAccum = 0;
  private frameId = 0;
  private disposed = false;

  // Input flags
  private keys = new Set<string>();
  private touchControls = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.save = loadSaveData();
    this.timeOfDay = this.save.timeOfDay;
    this.curLight = this.cloneLighting(TIME_PRESETS[this.timeOfDay]);

    // Software WebGL probe (used strictly for rendering cost!)
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.curLight.exposure;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    // Scene & Fog
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(this.curLight.fogColor.getHex(), this.curLight.fogDensity);
    this.scene.fog = this.fog;

    // Camera
    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.2, 2600);

    // Studio Environment Reflection (RoomEnvironment via PMREMGenerator on every device)
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    // Lighting rig: Warm directional sun + cool hemisphere sky/ground fill
    this.hemiLight = new THREE.HemisphereLight(
      this.curLight.hemiSky,
      this.curLight.hemiGround,
      this.curLight.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(this.curLight.sunColor, this.curLight.sunIntensity);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 280;
    const d = 70;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Procedural Textures & World
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildWorld(this.scene, this.textures);
    this.syncBonusBoardVisibility();

    // Particle pool (smoke, dust, water splash, boost sparks, board confetti)
    const pGeo = new THREE.PlaneGeometry(1, 1);
    const pMat = new THREE.MeshBasicMaterial({
      map: this.textures.particlePuff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const maxParticles = 260;
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, maxParticles);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxParticles * 3), 3);
    for (let i = 0; i < maxParticles; i++) {
      this.particles.push({
        x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0,
        age: 1, life: 1, size: 1, color: new THREE.Color(0xffffff), active: false,
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.particleMesh);

    // Persistent Skid Mark pool
    const skGeo = new THREE.PlaneGeometry(0.42, 1.35);
    skGeo.rotateX(-Math.PI / 2);
    const skMat = new THREE.MeshBasicMaterial({
      map: this.textures.skidMark,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -3,
    });
    const maxSkids = 280;
    this.skidMesh = new THREE.InstancedMesh(skGeo, skMat, maxSkids);
    this.skidMesh.frustumCulled = false;
    for (let i = 0; i < maxSkids; i++) {
      _mat4.makeScale(0, 0, 0);
      this.skidMesh.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.skidMesh);

    // Build Hero Player Car
    this.spawnPlayerCar(this.save.selectedCar, this.save.selectedPaint);
    this.py = groundHeightAt(this.px, this.pz);

    // Spawn 6 Ambient Festival Cruisers along MAIN_ROAD
    this.spawnAiTraffic();

    // Post-processing selective bloom (GPU only; skip on software WebGL)
    if (!this.isSoftwareGl) {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.28, 0.35, 0.92);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.applyLightingImmediate(this.curLight);

    // Initial camera pose for dramatic live title shot
    this.camPos.set(this.px + 7.5, this.py + 2.8, this.pz + 6.5);
    this.camLook.set(this.px, this.py + 1.0, this.pz);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.lastFrameMs = performance.now();
    this.tick();
  }

  private cloneLighting(src: LightingTarget): LightingTarget {
    return {
      ...src,
      sunDir: src.sunDir.clone(),
      sunColor: src.sunColor.clone(),
      hemiSky: src.hemiSky.clone(),
      hemiGround: src.hemiGround.clone(),
      fogColor: src.fogColor.clone(),
      skyTop: src.skyTop.clone(),
      skyMid: src.skyMid.clone(),
      skyHorizon: src.skyHorizon.clone(),
      waterShallow: src.waterShallow.clone(),
      waterDeep: src.waterDeep.clone(),
    };
  }

  private spawnPlayerCar(carId: CarId, paintId: string): void {
    if (this.playerCar) {
      this.scene.remove(this.playerCar.root);
      this.playerCar.dispose();
    }
    const swatch = PAINT_SWATCHES.find((p) => p.id === paintId) ?? PAINT_SWATCHES[0];
    this.playerCar = buildVehicle(carId, swatch, this.textures, true);
    this.playerCar.root.position.set(this.px, this.py, this.pz);
    this.playerCar.root.rotation.set(0, this.heading, 0);
    this.scene.add(this.playerCar.root);
  }

  private spawnAiTraffic(): void {
    const configs: Array<{ carId: CarId; paintId: string; t: number; speed: number; lane: number; racer: boolean }> = [
      { carId: 'strada_v12', paintId: 'cobalt', t: 0.14, speed: 24, lane: 3.1, racer: false },
      { carId: 'apex_gtr', paintId: 'pearl', t: 0.29, speed: 26, lane: -3.1, racer: false },
      { carId: 'nomad_raid', paintId: 'emerald', t: 0.44, speed: 21, lane: 3.1, racer: false },
      { carId: 'strada_v12', paintId: 'crimson', t: 0.61, speed: 25, lane: -3.1, racer: false },
      { carId: 'apex_gtr', paintId: 'obsidian', t: 0.78, speed: 28, lane: 3.1, racer: false },
      { carId: 'strada_v12', paintId: 'ochre', t: 0.90, speed: 23, lane: -3.1, racer: false },
    ];
    for (const cfg of configs) {
      const swatch = PAINT_SWATCHES.find((p) => p.id === cfg.paintId);
      const vehicle = buildVehicle(cfg.carId, swatch, this.textures, false);
      this.scene.add(vehicle.root);
      this.aiCars.push({
        vehicle,
        t: cfg.t,
        speed: cfg.speed,
        baseSpeed: cfg.speed,
        laneOffset: cfg.lane,
        isRacer: cfg.racer,
        x: 0,
        z: 0,
        angle: 0,
        wheelRot: 0,
        raceProgress: 0,
      });
    }
  }

  private syncBonusBoardVisibility(): void {
    for (const b of BONUS_BOARDS) {
      const mesh = this.world.bonusBoardMeshes.get(b.id);
      if (mesh) {
        mesh.visible = !this.save.smashedBoards.includes(b.id);
      }
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: true });
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onWebglLost?.();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.keys.add(code);
    this.audio.unlock();

    if (e.repeat) return;
    if (code === 'KeyC' && (this.mode === 'roam' || this.mode === 'race')) {
      this.cycleCamera();
    } else if (code === 'KeyR' && (this.mode === 'roam' || this.mode === 'race')) {
      this.resetCarToRoad();
    } else if (code === 'KeyP' && (this.mode === 'roam' || this.mode === 'photo')) {
      this.setMode(this.mode === 'photo' ? 'roam' : 'photo');
    } else if (code === 'KeyT') {
      this.cycleTimeOfDay();
    } else if (code === 'Enter' && this.mode === 'title') {
      this.startDriving();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    if (this.mode === 'garage' || this.mode === 'photo' || this.mode === 'title') {
      this.pointerDown = true;
      this.lastPx = e.clientX;
      this.lastPy = e.clientY;
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.pointerDown) return;
    const dx = e.clientX - this.lastPx;
    const dy = e.clientY - this.lastPy;
    this.lastPx = e.clientX;
    this.lastPy = e.clientY;
    this.orbitYaw -= dx * 0.007;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.005, 0.08, 0.85);
  };

  private handlePointerUp = () => {
    this.pointerDown = false;
  };

  private handleWheel = (e: WheelEvent) => {
    if (this.mode === 'garage' || this.mode === 'photo') {
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.006, 4.2, 16.0);
    }
  };

  // Public API called by React UI
  public startDriving(): void {
    this.audio.unlock();
    this.mode = 'roam';
    this.emitHud();
  }

  public setMode(next: GameMode): void {
    this.audio.unlock();
    if (next === 'garage' || next === 'photo') {
      this.orbitYaw = this.heading + 0.7;
      this.orbitPitch = 0.24;
      this.orbitDist = next === 'garage' ? 6.8 : 8.5;
    }
    this.mode = next;
    this.emitHud();
  }

  public setTouchControls(partial: Partial<typeof this.touchControls>): void {
    this.audio.unlock();
    Object.assign(this.touchControls, partial);
  }

  public selectCar(carId: CarId): void {
    if (this.save.selectedCar === carId) return;
    this.save.selectedCar = carId;
    persistSaveData(this.save);
    this.spawnPlayerCar(carId, this.save.selectedPaint);
    this.emitHud();
  }

  public selectPaint(paintId: string): void {
    const swatch = PAINT_SWATCHES.find((p) => p.id === paintId);
    if (!swatch) return;
    this.save.selectedPaint = paintId;
    persistSaveData(this.save);
    this.playerCar.setPaint(swatch);
    this.emitHud();
  }

  public setTimeOfDay(preset: TimeOfDayPreset): void {
    this.timeOfDay = preset;
    this.save.timeOfDay = preset;
    persistSaveData(this.save);
    this.emitHud();
  }

  public cycleTimeOfDay(): void {
    const order: TimeOfDayPreset[] = ['golden', 'midday', 'dusk', 'night'];
    const next = order[(order.indexOf(this.timeOfDay) + 1) % order.length];
    this.setTimeOfDay(next);
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'low', 'hood'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  public resetCarToRoad(): void {
    const spot = getResetSpot(this.px, this.pz);
    this.px = spot.x;
    this.pz = spot.z;
    this.py = groundHeightAt(this.px, this.pz);
    this.heading = spot.angle;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.airborne = false;
    this.pitch = 0;
    this.roll = 0;
    this.showToast('Reset', 'Returned to road', 'sky');
    this.emitHud();
  }

  public fastTravel(x: number, z: number, angle?: number): void {
    const spot = angle !== undefined ? { x, z, angle } : getResetSpot(x, z);
    this.px = spot.x;
    this.pz = spot.z;
    this.py = groundHeightAt(this.px, this.pz);
    this.heading = spot.angle;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.airborne = false;
    this.activeWaypoint = null;
    if (this.mode === 'garage' || this.mode === 'photo') {
      this.mode = 'roam';
    }
    this.showToast('Fast Travel', getBiomeName(spot.x, spot.z), 'emerald');
    this.emitHud();
  }

  public startSprintRace(): void {
    this.audio.unlock();
    const startPt = MAIN_ROAD.curve.getPointAt(0.04);
    const startTan = MAIN_ROAD.curve.getTangentAt(0.04);
    const startAngle = Math.atan2(startTan.x, startTan.z);

    this.px = startPt.x - startTan.z * 2.4;
    this.pz = startPt.z + startTan.x * 2.4;
    this.py = groundHeightAt(this.px, this.pz);
    this.heading = startAngle;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.airborne = false;
    this.nitro = 100;

    // Assign first 3 AI cars as rival Sprint racers right beside/ahead on grid
    for (let i = 0; i < this.aiCars.length; i++) {
      const ai = this.aiCars[i];
      if (i < 3) {
        ai.isRacer = true;
        ai.t = 0.041 + (i === 0 ? 0.002 : i === 1 ? 0.005 : 0.008);
        ai.laneOffset = i % 2 === 0 ? -2.4 : 2.4;
        ai.baseSpeed = 50 + i * 4.5;
        ai.speed = 0;
        ai.raceProgress = 0;
      } else {
        ai.isRacer = false;
      }
    }

    this.race = {
      phase: 'countdown',
      countdownTimer: 3.0,
      elapsed: 0,
      checkpointIndex: 0,
      totalCheckpoints: RACE_CHECKPOINTS.length,
      position: 4,
      totalRacers: 4,
      finishTime: null,
    };
    this.mode = 'race';
    this.updateCheckpointVisibility();
    this.audio.playTone(440, 0.2, 'triangle', 0.22);
    this.emitHud();
  }

  public stopSprintRace(): void {
    this.race = null;
    this.aiCars.forEach((ai, i) => {
      ai.isRacer = false;
      ai.baseSpeed = 22 + (i % 3) * 3;
    });
    this.world.checkpointMeshes.forEach((m) => (m.visible = false));
    this.activeWaypoint = null;
    if (this.mode === 'race') this.mode = 'roam';
    this.emitHud();
  }

  private updateCheckpointVisibility(): void {
    if (!this.race || this.race.phase === 'finished') {
      this.world.checkpointMeshes.forEach((m) => (m.visible = false));
      this.activeWaypoint = null;
      return;
    }
    const idx = this.race.checkpointIndex;
    this.world.checkpointMeshes.forEach((m, i) => {
      m.visible = i === idx || i === (idx + 1) % RACE_CHECKPOINTS.length;
      const scale = i === idx ? 1.0 : 0.72;
      m.scale.set(scale, scale, scale);
    });
    const cp = RACE_CHECKPOINTS[idx];
    this.activeWaypoint = { x: cp.x, z: cp.z };
  }

  private showToast(label: string, value: string, accent: SkillToast['accent']): void {
    this.toast = { id: this.toastIdSeq++, label, value, accent };
    this.toastTimer = 2.6;
  }

  private spawnParticle(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, colorHex: number): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.life = life;
    p.size = size;
    p.color.setHex(colorHex);
    p.active = true;
  }

  private placeSkidMark(x: number, y: number, z: number, angle: number): void {
    _quat.setFromAxisAngle(_up, angle);
    _v1.set(x, y + 0.08, z);
    _v2.set(1, 1, 1);
    _mat4.compose(_v1, _quat, _v2);
    this.skidMesh.setMatrixAt(this.skidCursor, _mat4);
    this.skidCursor = (this.skidCursor + 1) % this.skidMesh.count;
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  private applyLightingImmediate(l: LightingTarget): void {
    this.sunLight.color.copy(l.sunColor);
    this.sunLight.intensity = l.sunIntensity;
    this.hemiLight.color.copy(l.hemiSky);
    this.hemiLight.groundColor.copy(l.hemiGround);
    this.hemiLight.intensity = l.hemiIntensity;
    this.fog.color.copy(l.fogColor);
    this.fog.density = l.fogDensity;
    this.renderer.toneMappingExposure = l.exposure;

    this.world.skyUniforms.uTopColor.value.copy(l.skyTop);
    this.world.skyUniforms.uMidColor.value.copy(l.skyMid);
    this.world.skyUniforms.uHorizonColor.value.copy(l.skyHorizon);
    this.world.skyUniforms.uSunDir.value.copy(l.sunDir);
    this.world.skyUniforms.uSunColor.value.copy(l.sunColor);
    this.world.skyUniforms.uCloudOpacity.value = l.cloudOpacity;
    this.world.skyUniforms.uStarIntensity.value = l.starIntensity;

    this.world.waterUniforms.uSunDir.value.copy(l.sunDir);
    this.world.waterUniforms.uSunColor.value.copy(l.sunColor);
    this.world.waterUniforms.uShallowColor.value.copy(l.waterShallow);
    this.world.waterUniforms.uDeepColor.value.copy(l.waterDeep);
    this.world.waterUniforms.uSkyColor.value.copy(l.skyHorizon);

    this.world.lampBulbMat.emissiveIntensity = l.lampEmissive;
    this.world.festivalAccentMat.emissiveIntensity = 0.55 + l.lampEmissive * 0.45;

    // Player headlight cones & real spotlight
    const beamOn = l.headlightIntensity > 0.35;
    this.playerCar.lightBeams.forEach((b) => {
      b.visible = beamOn;
      (b.material as THREE.MeshBasicMaterial).opacity = beamOn ? Math.min(0.16, l.headlightIntensity * 0.1) : 0;
    });
    if (this.playerCar.headlightSpot) {
      this.playerCar.headlightSpot.intensity = l.headlightIntensity * 38;
    }
    this.aiCars.forEach((ai) => {
      ai.vehicle.lightBeams.forEach((b) => {
        b.visible = beamOn;
        (b.material as THREE.MeshBasicMaterial).opacity = beamOn ? Math.min(0.12, l.headlightIntensity * 0.08) : 0;
      });
    });
  }

  private updateLighting(dt: number): void {
    const tgt = TIME_PRESETS[this.timeOfDay];
    const k = 1 - Math.exp(-2.8 * dt);
    const c = this.curLight;
    c.sunDir.lerp(tgt.sunDir, k).normalize();
    c.sunColor.lerp(tgt.sunColor, k);
    c.sunIntensity = THREE.MathUtils.lerp(c.sunIntensity, tgt.sunIntensity, k);
    c.hemiSky.lerp(tgt.hemiSky, k);
    c.hemiGround.lerp(tgt.hemiGround, k);
    c.hemiIntensity = THREE.MathUtils.lerp(c.hemiIntensity, tgt.hemiIntensity, k);
    c.fogColor.lerp(tgt.fogColor, k);
    c.fogDensity = THREE.MathUtils.lerp(c.fogDensity, tgt.fogDensity, k);
    c.skyTop.lerp(tgt.skyTop, k);
    c.skyMid.lerp(tgt.skyMid, k);
    c.skyHorizon.lerp(tgt.skyHorizon, k);
    c.waterShallow.lerp(tgt.waterShallow, k);
    c.waterDeep.lerp(tgt.waterDeep, k);
    c.cloudOpacity = THREE.MathUtils.lerp(c.cloudOpacity, tgt.cloudOpacity, k);
    c.starIntensity = THREE.MathUtils.lerp(c.starIntensity, tgt.starIntensity, k);
    c.exposure = THREE.MathUtils.lerp(c.exposure, tgt.exposure, k);
    c.lampEmissive = THREE.MathUtils.lerp(c.lampEmissive, tgt.lampEmissive, k);
    c.headlightIntensity = THREE.MathUtils.lerp(c.headlightIntensity, tgt.headlightIntensity, k);

    this.applyLightingImmediate(c);

    // Move sun shadow frustum to follow player smoothly
    this.sunLight.target.position.set(this.px, this.py, this.pz);
    this.sunLight.position.set(
      this.px + c.sunDir.x * 110,
      this.py + c.sunDir.y * 110,
      this.pz + c.sunDir.z * 110,
    );
  }

  private addSkillPoints(points: number, label: string, bumpMult = false): void {
    this.skillPoints += points;
    this.skillLabel = label;
    if (bumpMult) {
      this.skillMultiplier = Math.min(5, +(this.skillMultiplier + 0.05).toFixed(2));
    }
    this.skillTimer = 2.6;
  }

  private bankSkillChain(): void {
    if (this.skillPoints >= 50) {
      const total = Math.round(this.skillPoints * this.skillMultiplier);
      this.save.xp += total;
      this.save.credits += Math.round(total * 0.45);
      persistSaveData(this.save);
      this.showToast('Skill Banked', `+${total.toLocaleString()} XP`, 'amber');
    }
    this.skillPoints = 0;
    this.skillMultiplier = 1;
    this.skillLabel = '';
    this.skillTimer = 0;
  }

  private updatePhysics(dt: number): void {
    const spec = this.playerCar.spec;
    const isDriving = this.mode === 'roam' || (this.mode === 'race' && this.race?.phase !== 'countdown');

    const throttle = isDriving
      ? Math.max(
          this.touchControls.throttle,
          this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0,
        )
      : 0;
    const brake = isDriving
      ? Math.max(
          this.touchControls.brake,
          this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0,
        )
      : 0;
    const steerInput = isDriving
      ? THREE.MathUtils.clamp(
          this.touchControls.steer +
            (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
            (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0),
          -1,
          1,
        )
      : 0;
    const handbrake = isDriving && (this.keys.has('Space') || this.touchControls.handbrake);
    const wantBoost = isDriving && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchControls.boost);

    // Smooth steering angle response
    const maxSteer = 0.52;
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, steerInput * maxSteer, 9.5, dt);

    // Forward & right unit vectors on XZ plane (+Z is car forward)
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const rx = fz;
    const rz = -fx;

    let fwdSpeed = this.vx * fx + this.vz * fz;
    let latSpeed = this.vx * rx + this.vz * rz;

    // Determine surface under car
    this.surface = getSurfaceAt(this.px, this.pz);
    const gripScale =
      this.surface === 'asphalt'
        ? 1.0
        : this.surface === 'dirt'
        ? 0.72 * spec.offroadGrip
        : this.surface === 'sand'
        ? 0.64 * spec.offroadGrip
        : this.surface === 'water'
        ? 0.52
        : 0.78 * spec.offroadGrip;

    const dragCoeff =
      this.surface === 'asphalt' ? 0.24 : this.surface === 'water' ? 2.1 : this.surface === 'sand' ? 0.72 : 0.48;

    // Nitro boost
    this.boosting = wantBoost && this.nitro > 4 && throttle > 0.1;
    if (this.boosting) {
      this.nitro = Math.max(0, this.nitro - 28 * dt);
    } else {
      this.nitro = Math.min(100, this.nitro + (Math.abs(latSpeed) > 6 ? 14 : 6.5) * dt);
    }

    const topSpeedMs = (spec.topSpeedKmh / 3.6) * (this.boosting ? 1.18 : 1.0) * (this.surface === 'asphalt' ? 1.0 : this.surface === 'water' ? 0.45 : 0.85 * Math.min(1.12, spec.offroadGrip));

    // Acceleration / Braking / Reverse
    if (throttle > 0 && !this.airborne) {
      const accelBoost = this.boosting ? 1.52 : 1.0;
      const powerFalloff = 1 - Math.pow(Math.max(0, fwdSpeed) / Math.max(10, topSpeedMs), 2.1) * 0.72;
      fwdSpeed += spec.accel * throttle * accelBoost * powerFalloff * (0.72 + gripScale * 0.28) * dt;
    }

    if (brake > 0 && !this.airborne) {
      if (fwdSpeed > 2.0) {
        fwdSpeed = Math.max(0, fwdSpeed - spec.braking * brake * dt);
      } else {
        fwdSpeed = Math.max(-22, fwdSpeed - spec.accel * 0.55 * brake * dt);
      }
    }

    if (handbrake && !this.airborne) {
      fwdSpeed *= Math.max(0, 1 - 1.5 * dt);
    }

    // Rolling resistance & aerodynamic drag
    if (!this.airborne) {
      const drag = dragCoeff + Math.abs(fwdSpeed) * 0.0085;
      fwdSpeed *= Math.max(0, 1 - drag * dt);
    }

    // Steering angular response (responsive & driftable)
    const speedFactor = THREE.MathUtils.clamp(Math.abs(fwdSpeed) / 14, 0, 1) * (1 - THREE.MathUtils.clamp(Math.abs(fwdSpeed) / 95, 0, 0.32));
    const revSign = fwdSpeed >= -0.4 ? 1 : -1;
    const driftTurnBoost = handbrake ? 1.48 : 1.0;
    if (!this.airborne) {
      this.heading += steerInput * spec.handling * 2.15 * speedFactor * driftTurnBoost * revSign * dt;
    }

    // Lateral tire slip damping (lower when handbraking -> gorgeous sweeping drifts!)
    const latGrip = this.airborne ? 0.15 : (handbrake ? 1.75 : 7.8) * gripScale;
    latSpeed *= Math.exp(-latGrip * dt);

    // Recompose world XZ velocity with new heading
    const nfx = Math.sin(this.heading);
    const nfz = Math.cos(this.heading);
    const nrx = nfz;
    const nrz = -nfx;
    this.vx = nfx * fwdSpeed + nrx * latSpeed;
    this.vz = nfz * fwdSpeed + nrz * latSpeed;

    // Integrate position
    this.px += this.vx * dt;
    this.pz += this.vz * dt;

    // Gentle island perimeter pushback (deep ocean boundary)
    const distFromOrigin = Math.hypot(this.px, this.pz);
    if (distFromOrigin > 520) {
      const pull = (distFromOrigin - 520) * 0.35;
      this.px -= (this.px / distFromOrigin) * pull;
      this.pz -= (this.pz / distFromOrigin) * pull;
      this.vx *= 0.85;
      this.vz *= 0.85;
    }

    // Vertical terrain + ramp elevation + jump physics
    const terrainY = Math.max(WATER_LEVEL - 0.65, groundHeightAt(this.px, this.pz));
    const rampInfo = getRampHeightAt(this.px, this.pz);
    const surfaceY = rampInfo.onRamp ? Math.max(terrainY, rampInfo.height) : terrainY;
    const prevGroundY = this.py;

    if (!this.airborne) {
      const slopeVelY = (surfaceY - prevGroundY) / Math.max(0.008, dt);
      if (rampInfo.onRamp && slopeVelY > 3.5) {
        this.vy = Math.min(20, slopeVelY * 1.15);
      }
      if (prevGroundY > surfaceY + 0.55 && this.vy > 2.2) {
        this.airborne = true;
        this.jumpStartX = this.px;
        this.jumpStartZ = this.pz;
      } else {
        this.py = surfaceY;
        this.vy = Math.min(this.vy, 0);
      }
    }

    if (this.airborne) {
      this.vy -= 21.5 * dt; // punchy arcade gravity
      this.py += this.vy * dt;
      if (this.py <= surfaceY) {
        const jumpDist = Math.round(Math.hypot(this.px - this.jumpStartX, this.pz - this.jumpStartZ));
        this.py = surfaceY;
        this.vy = 0;
        this.airborne = false;
        if (jumpDist >= 10) {
          this.audio.playTone(120, 0.22, 'sine', 0.32);
          this.addSkillPoints(jumpDist * 28, `Air ${jumpDist}m`, true);
          if (jumpDist > this.save.longestJump) {
            this.save.longestJump = jumpDist;
            persistSaveData(this.save);
            this.showToast('Jump Record', `${jumpDist} m`, 'emerald');
          }
          for (let i = 0; i < 10; i++) {
            this.spawnParticle(
              this.px + (Math.random() - 0.5) * 2.2,
              this.py + 0.25,
              this.pz + (Math.random() - 0.5) * 2.2,
              (Math.random() - 0.5) * 4,
              1.2 + Math.random() * 2.5,
              (Math.random() - 0.5) * 4,
              1.1,
              0.55,
              this.surface === 'asphalt' ? 0xd8dee6 : 0xc29e74,
            );
          }
        }
      }
    }

    // RPM & 7-speed automatic transmission simulation
    const speedMs = Math.hypot(this.vx, this.vz);
    const speedKmh = speedMs * 3.6;
    const gearRatios = [0, 52, 96, 144, 196, 248, 300, 360];
    const prevGear = this.gearIdx;
    if (fwdSpeed < -1.5) {
      this.gearIdx = -1;
      this.rpmNorm = THREE.MathUtils.clamp(Math.abs(fwdSpeed) / 22, 0.2, 0.92);
    } else {
      let g = 0;
      for (let i = 1; i < gearRatios.length; i++) {
        if (speedKmh > gearRatios[i - 1]) g = i - 1;
      }
      this.gearIdx = g;
      const lo = gearRatios[g];
      const hi = gearRatios[g + 1];
      this.rpmNorm = THREE.MathUtils.clamp(0.18 + ((speedKmh - lo) / Math.max(10, hi - lo)) * 0.78 + (this.boosting ? 0.1 : 0), 0.16, 1.0);
      if (this.gearIdx > prevGear && prevGear >= 0 && speedKmh > 40) {
        this.audio.playShiftPop();
      }
    }

    // Chassis weight transfer (squat/dive/roll)
    const accelDelta = (speedKmh - this.prevSpeedKmh) / Math.max(0.01, dt);
    this.prevSpeedKmh = speedKmh;
    const targetPitch = this.airborne
      ? THREE.MathUtils.clamp(-this.vy * 0.024, -0.26, 0.26)
      : THREE.MathUtils.clamp(-accelDelta * 0.0014, -0.055, 0.055);
    const targetRoll = this.airborne ? 0 : THREE.MathUtils.clamp(steerInput * (speedMs / 32) * 0.065, -0.085, 0.085);
    this.pitch = THREE.MathUtils.damp(this.pitch, targetPitch, 8, dt);
    this.roll = THREE.MathUtils.damp(this.roll, targetRoll, 8, dt);

    // Wheel rotation
    this.wheelSpin += (fwdSpeed / spec.wheelRadius) * dt;

    // Ground normal alignment
    if (!this.airborne) {
      groundNormalAt(this.px, this.pz, _v1);
      this.groundN.lerp(_v1, 1 - Math.exp(-10 * dt)).normalize();
    } else {
      this.groundN.lerp(_up, 1 - Math.exp(-3 * dt)).normalize();
    }

    // Apply transform to player vehicle mesh
    this.playerCar.root.position.set(this.px, this.py, this.pz);
    _targetQuat.setFromUnitVectors(_up, this.groundN);
    _quat.setFromAxisAngle(_up, this.heading);
    _targetQuat.multiply(_quat);
    this.playerCar.root.quaternion.slerp(_targetQuat, 1 - Math.exp(-14 * dt));

    this.playerCar.bodyGroup.rotation.set(this.pitch, 0, this.roll);
    this.playerCar.brakeLightMat.emissiveIntensity = brake > 0.1 || handbrake ? 4.2 : 0.75;
    this.playerCar.contactShadow.visible = !this.airborne || this.py - surfaceY < 3.5;

    // Exhaust boost flames
    this.playerCar.boostFlames.forEach((fl) => {
      fl.visible = this.boosting;
      if (this.boosting) {
        const s = 0.8 + Math.random() * 0.7;
        fl.scale.set(1, 1, s);
      }
    });

    // Update 4 articulated wheels
    this.playerCar.wheelPivots.forEach((pivot, i) => {
      if (i < 2) pivot.rotation.y = this.steerAngle;
      this.playerCar.wheelSpinners[i].rotation.x = this.wheelSpin;
    });

    // Drift smoke, dirt spray, water splash & skid marks
    const absLat = Math.abs(latSpeed);
    const drifting = !this.airborne && speedKmh > 26 && (absLat > 4.2 || (handbrake && speedKmh > 20));
    const offroadSpray = !this.airborne && this.surface !== 'asphalt' && speedKmh > 22 ? Math.min(1, speedKmh / 90) : 0;

    if (drifting || offroadSpray > 0.15) {
      this.skidTimer += dt;
      if (this.skidTimer >= 0.045) {
        this.skidTimer = 0;
        for (const side of [-1, 1]) {
          const wx = this.px - nfx * 1.35 + nrx * side * (spec.width * 0.43);
          const wz = this.pz - nfz * 1.35 + nrz * side * (spec.width * 0.43);
          if (drifting && this.surface === 'asphalt') {
            this.placeSkidMark(wx, this.py, wz, this.heading);
          }
          const puffColor =
            this.surface === 'water'
              ? 0xd9f2ff
              : this.surface === 'dirt'
              ? 0xb5895a
              : this.surface === 'sand'
              ? 0xd9be8c
              : this.surface === 'grass'
              ? 0x7d8c66
              : 0xe2e8f0;
          this.spawnParticle(
            wx,
            this.py + 0.18,
            wz,
            -this.vx * 0.1 + (Math.random() - 0.5) * 1.8,
            0.8 + Math.random() * 1.4,
            -this.vz * 0.1 + (Math.random() - 0.5) * 1.8,
            drifting ? 1.25 : 0.9,
            0.55 + Math.random() * 0.35,
            puffColor,
          );
        }
      }
    }

    // Skill Chain scoring
    if (drifting) {
      this.addSkillPoints(Math.round(absLat * 22 * dt * 10), 'Drift', true);
    } else if (!this.airborne && speedKmh > 215 && this.surface === 'asphalt') {
      this.addSkillPoints(Math.round((speedKmh - 190) * dt * 8), 'Speed', false);
    }
    if (this.skillTimer > 0) {
      this.skillTimer -= dt;
      if (this.skillTimer <= 0) this.bankSkillChain();
    }

    // Update Web Audio engine synth
    this.audio.update(
      isDriving,
      this.rpmNorm,
      throttle,
      drifting && this.surface === 'asphalt' ? Math.min(1, absLat / 12) : 0,
      offroadSpray,
      this.boosting,
    );

    // Check interactive Open-World Events
    this.checkEvents(dt, speedKmh, drifting, absLat);
  }

  private checkEvents(dt: number, speedKmh: number, drifting: boolean, absLat: number): void {
    // 1. Speed Traps
    this.trapCooldown.forEach((v, k) => {
      if (v > 0) this.trapCooldown.set(k, v - dt);
    });
    for (const st of SPEED_TRAPS) {
      const dist = Math.hypot(this.px - st.x, this.pz - st.z);
      if (dist < st.width * 0.65 && (this.trapCooldown.get(st.id) ?? 0) <= 0 && speedKmh > 40) {
        this.trapCooldown.set(st.id, 6);
        const rounded = Math.round(speedKmh);
        const prev = this.save.bestSpeedTraps[st.id] ?? 0;
        this.audio.playSpeedTrap();
        if (rounded > prev) {
          this.save.bestSpeedTraps[st.id] = rounded;
          this.save.credits += 3500;
          this.save.xp += 1200;
          persistSaveData(this.save);
          this.showToast(`${st.name} PB`, `${rounded} km/h`, 'sky');
        } else {
          this.showToast(st.name, `${rounded} km/h`, 'sky');
        }
      }
    }

    // 2. Drift Zones
    let insideZone: string | null = null;
    for (const dz of DRIFT_ZONES) {
      for (const pt of dz.points) {
        if (Math.hypot(this.px - pt.x, this.pz - pt.z) < 28) {
          insideZone = dz.id;
          break;
        }
      }
      if (insideZone) break;
    }
    if (insideZone) {
      if (this.activeDriftZone !== insideZone) {
        this.activeDriftZone = insideZone;
        this.driftZoneScore = 0;
      }
      if (drifting) {
        this.driftZoneScore += Math.round(absLat * 48 * dt * 10);
      }
    } else if (this.activeDriftZone) {
      const zoneId = this.activeDriftZone;
      const zName = DRIFT_ZONES.find((z) => z.id === zoneId)?.name ?? 'Drift Zone';
      const prev = this.save.bestDriftZones[zoneId] ?? 0;
      if (this.driftZoneScore >= 500 && this.driftZoneScore > prev) {
        this.save.bestDriftZones[zoneId] = this.driftZoneScore;
        this.save.credits += 4000;
        this.save.xp += 1500;
        persistSaveData(this.save);
        this.showToast(`${zName} PB`, this.driftZoneScore.toLocaleString(), 'amber');
      }
      this.activeDriftZone = null;
      this.driftZoneScore = 0;
    }

    // 3. Smashable Bonus Boards
    for (const b of BONUS_BOARDS) {
      if (this.save.smashedBoards.includes(b.id)) continue;
      if (Math.hypot(this.px - b.x, this.pz - b.z) < 3.6) {
        this.save.smashedBoards.push(b.id);
        this.save.credits += b.value;
        this.save.xp += 1000;
        persistSaveData(this.save);
        const mesh = this.world.bonusBoardMeshes.get(b.id);
        if (mesh) mesh.visible = false;
        this.audio.playBoardSmash();
        this.showToast('Bonus Board', `+${b.value.toLocaleString()} CR`, 'amber');
        for (let i = 0; i < 20; i++) {
          this.spawnParticle(
            b.x,
            groundHeightAt(b.x, b.z) + 1.8,
            b.z,
            (Math.random() - 0.5) * 10,
            2 + Math.random() * 6,
            (Math.random() - 0.5) * 10,
            0.95,
            0.85,
            i % 2 === 0 ? 0xf59e0b : 0xfef3c7,
          );
        }
      }
    }

    // 4. Sprint Race Logic
    if (this.race && this.mode === 'race') {
      if (this.race.phase === 'countdown') {
        const prevSec = Math.ceil(this.race.countdownTimer);
        this.race.countdownTimer -= dt;
        const curSec = Math.ceil(this.race.countdownTimer);
        if (curSec !== prevSec && curSec > 0) {
          this.audio.playTone(440, 0.16, 'triangle', 0.22);
        }
        if (this.race.countdownTimer <= 0) {
          this.race.phase = 'racing';
          this.race.countdownTimer = 0;
          this.audio.playTone(880, 0.3, 'triangle', 0.28);
          this.showToast('Race Start', 'Go!', 'emerald');
        }
      } else if (this.race.phase === 'racing') {
        this.race.elapsed += dt;
        const cp = RACE_CHECKPOINTS[this.race.checkpointIndex];
        if (Math.hypot(this.px - cp.x, this.pz - cp.z) < 12.5) {
          this.audio.playCheckpoint();
          this.race.checkpointIndex++;
          if (this.race.checkpointIndex >= RACE_CHECKPOINTS.length) {
            this.race.phase = 'finished';
            this.race.finishTime = this.race.elapsed;
            const prize = this.race.position === 1 ? 15000 : this.race.position === 2 ? 9000 : 5000;
            this.save.credits += prize;
            this.save.xp += 2500;
            if (this.save.bestRaceTime === null || this.race.elapsed < this.save.bestRaceTime) {
              this.save.bestRaceTime = this.race.elapsed;
            }
            persistSaveData(this.save);
            this.showToast(`Finished #${this.race.position}`, `+${prize.toLocaleString()} CR`, 'emerald');
          }
          this.updateCheckpointVisibility();
        }
        // Compute rough race position vs rival AI
        const playerProgress = this.race.checkpointIndex + (1 - Math.min(1, Math.hypot(this.px - cp.x, this.pz - cp.z) / 220));
        let ahead = 0;
        for (const ai of this.aiCars) {
          if (ai.isRacer && ai.raceProgress > playerProgress) ahead++;
        }
        this.race.position = ahead + 1;
      }
    }

    // 5. Toast timer
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast = null;
    }

    // 6. Near Miss check
    if (this.nearMissCooldown > 0) this.nearMissCooldown -= dt;
  }

  private updateAiCars(dt: number): void {
    const isCountdown = this.race?.phase === 'countdown';
    for (const ai of this.aiCars) {
      if (ai.isRacer && isCountdown) {
        ai.speed = 0;
      } else {
        ai.speed = THREE.MathUtils.damp(ai.speed, ai.baseSpeed, 1.8, dt);
      }

      ai.t = (ai.t + (ai.speed * dt) / MAIN_ROAD.totalLength) % 1;
      if (ai.isRacer && !isCountdown) {
        ai.raceProgress += (ai.speed * dt) / (MAIN_ROAD.totalLength / RACE_CHECKPOINTS.length);
      }

      MAIN_ROAD.curve.getPointAt(ai.t, _v1);
      MAIN_ROAD.curve.getTangentAt(ai.t, _v2);
      const sx = -_v2.z;
      const sz = _v2.x;
      const sl = Math.hypot(sx, sz) || 1;
      ai.x = _v1.x + (sx / sl) * ai.laneOffset;
      ai.z = _v1.z + (sz / sl) * ai.laneOffset;
      ai.angle = Math.atan2(_v2.x, _v2.z);
      const ay = groundHeightAt(ai.x, ai.z);

      ai.vehicle.root.position.set(ai.x, ay, ai.z);
      ai.vehicle.root.rotation.set(0, ai.angle, 0);
      ai.wheelRot += (ai.speed / ai.vehicle.spec.wheelRadius) * dt;
      ai.vehicle.wheelSpinners.forEach((sp) => (sp.rotation.x = ai.wheelRot));

      // Gentle player-AI bump collision & Near Miss reward
      const dx = this.px - ai.x;
      const dz = this.pz - ai.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 3.6 && dist > 0.01) {
        const push = (3.6 - dist) * 0.55;
        this.px += (dx / dist) * push;
        this.pz += (dz / dist) * push;
        this.vx *= 0.8;
        this.vz *= 0.8;
        this.audio.playTone(95, 0.14, 'sawtooth', 0.22);
      } else if (dist < 6.2 && Math.hypot(this.vx, this.vz) * 3.6 > 105 && this.nearMissCooldown <= 0 && !ai.isRacer) {
        this.nearMissCooldown = 1.8;
        this.addSkillPoints(350, 'Near Miss', true);
      }
    }
  }

  private updateParticles(dt: number): void {
    const camPos = this.camera.position;
    let dirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        dirty = true;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= 0.96;
      p.vz *= 0.96;
      const t = p.age / p.life;
      const s = p.size * (0.7 + t * 2.1) * (1 - t * 0.65);

      _v1.set(p.x, p.y, p.z);
      _mat4.lookAt(camPos, _v1, _up);
      _quat.setFromRotationMatrix(_mat4);
      _v2.set(s, s, s);
      _mat4.compose(_v1, _quat, _v2);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
      dirty = true;
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateCamera(dt: number): void {
    if (this.mode === 'title') {
      this.titleAngle += dt * 0.2;
      const radius = 8.4;
      const tx = this.px + Math.sin(this.heading + 0.55 + this.titleAngle) * radius;
      const tz = this.pz + Math.cos(this.heading + 0.55 + this.titleAngle) * radius;
      const ty = Math.max(groundHeightAt(tx, tz) + 1.4, this.py + 2.35 + Math.sin(this.titleAngle * 1.4) * 0.45);
      _v1.set(tx, ty, tz);
      _v2.set(this.px, this.py + 0.85, this.pz);
      this.camPos.lerp(_v1, 1 - Math.exp(-3.5 * dt));
      this.camLook.lerp(_v2, 1 - Math.exp(-5 * dt));
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 48, 4, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.mode === 'garage' || this.mode === 'photo') {
      if (this.mode === 'garage' && !this.pointerDown) {
        this.orbitYaw += dt * 0.22;
      }
      const ox = this.px + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;
      const oz = this.pz + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;
      const oy = Math.max(groundHeightAt(ox, oz) + 0.8, this.py + 0.9 + Math.sin(this.orbitPitch) * this.orbitDist);
      _v1.set(ox, oy, oz);
      _v2.set(this.px, this.py + 0.85, this.pz);
      this.camPos.lerp(_v1, 1 - Math.exp(-8 * dt));
      this.camLook.lerp(_v2, 1 - Math.exp(-10 * dt));
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 44, 5, dt);
      this.camera.updateProjectionMatrix();
    } else {
      const fx = Math.sin(this.heading);
      const fz = Math.cos(this.heading);
      const speedKmh = Math.hypot(this.vx, this.vz) * 3.6;

      if (this.cameraMode === 'hood') {
        _v1.set(this.px + fx * 0.5, this.py + 1.24, this.pz + fz * 0.5);
        _v2.set(this.px + fx * 22, this.py + 0.9, this.pz + fz * 22);
        this.camPos.copy(_v1);
        this.camLook.copy(_v2);
      } else {
        const dist = this.cameraMode === 'low' ? 6.1 : 8.2 + Math.min(1.6, speedKmh / 240);
        const height = this.cameraMode === 'low' ? 1.85 : 3.05;
        const desiredX = this.px - fx * dist - this.vx * 0.045;
        const desiredZ = this.pz - fz * dist - this.vz * 0.045;
        const groundUnderCam = groundHeightAt(desiredX, desiredZ);
        const desiredY = Math.max(groundUnderCam + 1.25, this.py + height);
        _v1.set(desiredX, desiredY, desiredZ);
        _v2.set(this.px + fx * 6.5, this.py + 1.15, this.pz + fz * 6.5);
        this.camPos.lerp(_v1, 1 - Math.exp(-7.5 * dt));
        this.camLook.lerp(_v2, 1 - Math.exp(-11 * dt));
      }

      const targetFov = (this.cameraMode === 'hood' ? 72 : 60) + Math.min(18, speedKmh / 18) + (this.boosting ? 7 : 0);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.5, dt);
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private emitHud(): void {
    const speedKmh = Math.round(Math.hypot(this.vx, this.vz) * 3.6);
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const rx = fz;
    const rz = -fx;
    const lat = Math.abs(this.vx * rx + this.vz * rz);

    this.callbacks.onHudUpdate({
      mode: this.mode,
      speedKmh,
      rpmNorm: this.rpmNorm,
      gear: this.gearIdx === -1 ? 'R' : speedKmh < 1 ? 'N' : String(this.gearIdx + 1),
      nitro: Math.round(this.nitro),
      boosting: this.boosting,
      drifting: !this.airborne && speedKmh > 26 && lat > 4.2,
      airborne: this.airborne,
      surface: this.surface,
      biome: getBiomeName(this.px, this.pz),
      headingRad: this.heading,
      playerX: this.px,
      playerZ: this.pz,
      carId: this.save.selectedCar,
      paintId: this.save.selectedPaint,
      timeOfDay: this.timeOfDay,
      cameraMode: this.cameraMode,
      muted: this.audio.isMuted(),
      skillPoints: this.skillPoints,
      skillMultiplier: this.skillMultiplier,
      skillLabel: this.skillLabel,
      activeDriftZone: this.activeDriftZone,
      driftZoneScore: this.driftZoneScore,
      credits: this.save.credits,
      xp: this.save.xp,
      boardsFound: this.save.smashedBoards.length,
      boardsTotal: BONUS_BOARDS.length,
      bestSpeedTraps: { ...this.save.bestSpeedTraps },
      bestDriftZones: { ...this.save.bestDriftZones },
      bestRaceTime: this.save.bestRaceTime,
      longestJump: this.save.longestJump,
      race: this.race ? { ...this.race } : null,
      toast: this.toast,
      aiPositions: this.aiCars.map((a) => ({ x: a.x, z: a.z, angle: a.angle, isRacer: a.isRacer })),
      smashedBoards: [...this.save.smashedBoards],
      activeWaypoint: this.activeWaypoint,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;
    this.clockTime += dt;

    // Animated world shaders & landmarks
    this.world.skyUniforms.uTime.value = this.clockTime;
    this.world.waterUniforms.uTime.value = this.clockTime;
    this.world.ferrisWheel.rotation.z += dt * 0.14;
    this.world.lighthouseBeam.rotation.y += dt * 0.9;

    // Slowly float/rotate bonus boards so they catch the sunlight
    this.world.bonusBoardMeshes.forEach((m) => {
      if (m.visible) m.rotation.y += dt * 0.85;
    });

    this.updateLighting(dt);

    if (this.mode !== 'photo') {
      this.updatePhysics(dt);
      this.updateAiCars(dt);
      this.updateParticles(dt);
    }

    this.updateCamera(dt);

    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.06) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);

    this.audio.dispose();
    this.playerCar.dispose();
    this.aiCars.forEach((ai) => ai.vehicle.dispose());
    this.world.dispose();
    this.textures.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
    this.pmrem.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
