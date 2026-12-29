import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Car, Flag, Play } from 'lucide-react';
import { SolsticeEngine } from './game/engine';
import { CARS, type HudSnapshot, PAINT_SWATCHES } from './game/types';
import { Hud } from './components/Hud';
import { WorldMapModal } from './components/WorldMapModal';
import { GaragePanel } from './components/GaragePanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const INITIAL_HUD: HudSnapshot = {
  mode: 'title',
  speedKmh: 0,
  rpmNorm: 0.2,
  gear: 'N',
  nitro: 100,
  boosting: false,
  drifting: false,
  airborne: false,
  surface: 'asphalt',
  biome: 'Solstice Festival',
  headingRad: 0,
  playerX: 0,
  playerZ: 128,
  carId: 'apex_gtr',
  paintId: 'sunset',
  timeOfDay: 'golden',
  cameraMode: 'chase',
  muted: false,
  skillPoints: 0,
  skillMultiplier: 1,
  skillLabel: '',
  activeDriftZone: null,
  driftZoneScore: 0,
  credits: 45000,
  xp: 0,
  boardsFound: 0,
  boardsTotal: 12,
  bestSpeedTraps: {},
  bestDriftZones: {},
  bestRaceTime: null,
  longestJump: 0,
  race: null,
  toast: null,
  aiPositions: [],
  smashedBoards: [],
  activeWaypoint: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SolsticeEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [mapOpen, setMapOpen] = useState(false);
  const [webglLost, setWebglLost] = useState(false);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new SolsticeEngine(el, {
      onHudUpdate: (snap) => setHud(snap),
      onWebglLost: () => setWebglLost(true),
    });
    engineRef.current = engine;

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyM' && !e.repeat) {
        setMapOpen((prev) => !prev);
      } else if (e.code === 'Escape') {
        setMapOpen(false);
        engine.setMode('roam');
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const activeCar = CARS.find((c) => c.id === hud.carId) ?? CARS[0];

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b0e14]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {webglLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0e14] text-center p-8">
          <div className="max-w-md space-y-3">
            <h1 className="font-display text-3xl font-bold italic text-white">Graphics Context Lost</h1>
            <p className="text-sm text-white/70">
              Your browser reset the WebGL renderer. Reload the page to resume Solstice Horizon.
            </p>
          </div>
        </div>
      )}

      {/* Live Full-Screen Title Overlay (obstructs zero center viewport!) */}
      {hud.mode === 'title' && (
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-7 sm:p-12">
          <div className="flex flex-col gap-1.5">
            <h1 className="font-display text-6xl sm:text-7xl font-extrabold italic tracking-tight text-white leading-[0.9] drop-shadow-[0_6px_28px_rgba(0,0,0,0.6)]">
              Solstice
              <span className="text-amber-400"> Horizon</span>
            </h1>
            <p className="text-sm sm:text-base text-white/85 drop-shadow max-w-md">
              Coastal highways, alpine switchbacks, and desert dunes. Drive anywhere.
            </p>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-end justify-between gap-6">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.startDriving()}
                className="flex items-center gap-2.5 px-7 py-3.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-white font-display text-2xl font-extrabold italic tracking-wide shadow-2xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-5 h-5 fill-current" />
                Drive
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.startSprintRace()}
                className="hud-panel hover:bg-white/15 flex items-center gap-2 px-5 py-3.5 rounded-lg text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Flag className="w-4 h-4 text-emerald-400" />
                Sprint Race
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.setMode('garage')}
                className="hud-panel hover:bg-white/15 flex items-center gap-2 px-5 py-3.5 rounded-lg text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Car className="w-4 h-4 text-amber-400" />
                Garage
              </button>
              <PWAInstallButton />
            </div>

            <div className="hud-panel rounded-lg px-4 py-2.5 flex items-center gap-4">
              <div className="flex flex-col">
                <span className="font-display text-lg font-bold italic text-white leading-none">
                  {activeCar.name}
                </span>
                <span className="text-[11px] text-white/60">
                  {activeCar.powerHp} HP · {activeCar.drivetrain} · {activeCar.topSpeedKmh} km/h
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {PAINT_SWATCHES.slice(0, 5).map((sw) => (
                  <button
                    key={sw.id}
                    type="button"
                    onClick={() => engineRef.current?.selectPaint(sw.id)}
                    aria-label={sw.name}
                    className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                      hud.paintId === sw.id ? 'ring-2 ring-white scale-110' : 'ring-1 ring-white/30'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Driving HUD */}
      {(hud.mode === 'roam' || hud.mode === 'race') && (
        <Hud
          hud={hud}
          onOpenMap={() => setMapOpen(true)}
          onOpenGarage={() => engineRef.current?.setMode('garage')}
          onCycleCamera={() => engineRef.current?.cycleCamera()}
          onSetTimeOfDay={(t) => engineRef.current?.setTimeOfDay(t)}
          onToggleRace={() => {
            if (hud.race) engineRef.current?.stopSprintRace();
            else engineRef.current?.startSprintRace();
          }}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onReset={() => engineRef.current?.resetCarToRoad()}
          onTogglePhoto={() => engineRef.current?.setMode('photo')}
        />
      )}

      {/* Mobile Touch Steering Overlay */}
      {(hud.mode === 'roam' || hud.mode === 'race') && (
        <div className="md:hidden fixed bottom-24 inset-x-4 z-20 flex justify-between pointer-events-none">
          <div className="flex gap-2 pointer-events-auto">
            <button
              type="button"
              onPointerDown={() => engineRef.current?.setTouchControls({ steer: 1 })}
              onPointerUp={() => engineRef.current?.setTouchControls({ steer: 0 })}
              onPointerLeave={() => engineRef.current?.setTouchControls({ steer: 0 })}
              className="hud-panel w-14 h-14 rounded-xl text-white font-bold text-xl"
            >
              ‹
            </button>
            <button
              type="button"
              onPointerDown={() => engineRef.current?.setTouchControls({ steer: -1 })}
              onPointerUp={() => engineRef.current?.setTouchControls({ steer: 0 })}
              onPointerLeave={() => engineRef.current?.setTouchControls({ steer: 0 })}
              className="hud-panel w-14 h-14 rounded-xl text-white font-bold text-xl"
            >
              ›
            </button>
          </div>
          <div className="flex gap-2 pointer-events-auto">
            <button
              type="button"
              onPointerDown={() => engineRef.current?.setTouchControls({ brake: 1 })}
              onPointerUp={() => engineRef.current?.setTouchControls({ brake: 0 })}
              onPointerLeave={() => engineRef.current?.setTouchControls({ brake: 0 })}
              className="hud-panel px-4 h-14 rounded-xl text-red-300 font-semibold text-xs"
            >
              Brake
            </button>
            <button
              type="button"
              onPointerDown={() => engineRef.current?.setTouchControls({ throttle: 1 })}
              onPointerUp={() => engineRef.current?.setTouchControls({ throttle: 0 })}
              onPointerLeave={() => engineRef.current?.setTouchControls({ throttle: 0 })}
              className="bg-orange-500/90 px-5 h-14 rounded-xl text-white font-semibold text-xs"
            >
              Gas
            </button>
          </div>
        </div>
      )}

      {/* Garage Studio Bar */}
      {hud.mode === 'garage' && (
        <GaragePanel
          hud={hud}
          onSelectCar={(id) => engineRef.current?.selectCar(id)}
          onSelectPaint={(id) => engineRef.current?.selectPaint(id)}
          onClose={() => engineRef.current?.setMode('roam')}
        />
      )}

      {/* Photo Mode Minimal Exit Hint */}
      {hud.mode === 'photo' && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 hud-panel-strong rounded-lg px-4 py-2 flex items-center gap-4">
          <span className="text-xs text-white/75">Photo Mode · Drag to orbit · Scroll to zoom</span>
          <button
            type="button"
            onClick={() => engineRef.current?.setMode('roam')}
            className="flex items-center gap-1.5 px-3 py-1 rounded bg-white/15 hover:bg-white/25 text-xs font-semibold text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Resume
          </button>
        </div>
      )}

      {/* Full-Screen Interactive Open-World Map */}
      {mapOpen && (
        <WorldMapModal
          hud={hud}
          onClose={() => setMapOpen(false)}
          onFastTravel={(x, z, angle) => engineRef.current?.fastTravel(x, z, angle)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
