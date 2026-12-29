import { useState } from 'react';
import {
  Camera,
  Car,
  ChevronDown,
  ChevronUp,
  Flag,
  Map as MapIcon,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { HudSnapshot, TimeOfDayPreset } from '../game/types';
import { Minimap } from './Minimap';
import { PWAInstallButton } from './PWAInstallButton';

interface HudProps {
  hud: HudSnapshot;
  onOpenMap: () => void;
  onOpenGarage: () => void;
  onCycleCamera: () => void;
  onSetTimeOfDay: (t: TimeOfDayPreset) => void;
  onToggleRace: () => void;
  onToggleMute: () => void;
  onReset: () => void;
  onTogglePhoto: () => void;
}

const TIME_LABELS: Record<TimeOfDayPreset, string> = {
  golden: 'Golden',
  midday: 'Midday',
  dusk: 'Dusk',
  night: 'Night',
};

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${ms}`;
}

export function Hud({
  hud,
  onOpenMap,
  onOpenGarage,
  onCycleCamera,
  onSetTimeOfDay,
  onToggleRace,
  onToggleMute,
  onReset,
  onTogglePhoto,
}: HudProps) {
  const [dockOpen, setDockOpen] = useState(true);

  // Tachometer SVG arc math
  const rpmClamped = Math.max(0, Math.min(1, hud.rpmNorm));
  const arcLen = 214;
  const arcOffset = arcLen * (1 - rpmClamped);
  const isRedline = rpmClamped > 0.85;

  const cardinalDeg = (((-hud.headingRad * 180) / Math.PI) % 360 + 360) % 360;
  const cardinal =
    cardinalDeg < 22.5 || cardinalDeg >= 337.5
      ? 'S'
      : cardinalDeg < 67.5
      ? 'SW'
      : cardinalDeg < 112.5
      ? 'W'
      : cardinalDeg < 157.5
      ? 'NW'
      : cardinalDeg < 202.5
      ? 'N'
      : cardinalDeg < 247.5
      ? 'NE'
      : cardinalDeg < 292.5
      ? 'E'
      : 'SE';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* Top-Left: Quiet unboxed brand & progression */}
      <div className="absolute top-4 left-5 flex flex-col gap-0.5">
        <div className="font-display text-xl font-extrabold italic tracking-wide text-white leading-none drop-shadow">
          Solstice Horizon
        </div>
        <div className="flex items-center gap-2 text-xs font-medium text-white/80 drop-shadow font-mono-num">
          <span>{hud.credits.toLocaleString()} CR</span>
          <span aria-hidden="true" className="text-white/40">·</span>
          <span>{hud.boardsFound}/{hud.boardsTotal} Boards</span>
          <span aria-hidden="true" className="text-white/40">·</span>
          <span>{cardinal}</span>
        </div>
      </div>

      {/* Top-Center: Race bar / Skill chain / Event toast */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
        {hud.race && (
          <div className="hud-panel rounded-lg px-5 py-2 flex items-center gap-5 text-white">
            <div className="flex items-baseline gap-1.5">
              <span className="text-xs text-white/55">Pos</span>
              <span className="font-display text-2xl font-extrabold italic leading-none text-amber-400">
                {hud.race.position}/{hud.race.totalRacers}
              </span>
            </div>
            <span aria-hidden="true" className="h-5 w-px bg-white/15" />
            <div className="flex items-baseline gap-1.5">
              <span className="text-xs text-white/55">Check</span>
              <span className="font-mono-num text-sm font-semibold">
                {Math.min(hud.race.checkpointIndex + 1, hud.race.totalCheckpoints)}/{hud.race.totalCheckpoints}
              </span>
            </div>
            <span aria-hidden="true" className="h-5 w-px bg-white/15" />
            <span className="font-mono-num text-sm font-semibold text-white">
              {formatTime(hud.race.elapsed)}
            </span>
          </div>
        )}

        {hud.race?.phase === 'countdown' && (
          <div className="mt-16 font-display text-8xl font-extrabold italic text-amber-400 drop-shadow-2xl">
            {Math.ceil(hud.race.countdownTimer)}
          </div>
        )}

        {hud.activeDriftZone && hud.driftZoneScore > 0 && (
          <div className="hud-panel rounded-lg px-4 py-1.5 flex items-center gap-3">
            <span className="text-xs font-semibold text-orange-400">Drift Zone</span>
            <span className="font-mono-num text-base font-bold text-white">
              {hud.driftZoneScore.toLocaleString()}
            </span>
          </div>
        )}

        {hud.skillPoints > 0 && (
          <div className="hud-panel rounded-lg px-4 py-1.5 flex items-baseline gap-2.5">
            <span className="font-display text-xl font-bold italic text-amber-300 leading-none">
              {hud.skillLabel}
            </span>
            <span className="font-mono-num text-sm font-bold text-white">
              {hud.skillPoints.toLocaleString()}
            </span>
            <span className="font-mono-num text-xs font-semibold text-orange-400">
              ×{hud.skillMultiplier.toFixed(1)}
            </span>
          </div>
        )}

        {hud.toast && (
          <div className="hud-panel-strong rounded-lg px-5 py-2 flex items-center gap-3">
            <span className="text-xs font-medium text-white/75">{hud.toast.label}</span>
            <span
              className={`font-display text-xl font-extrabold italic leading-none ${
                hud.toast.accent === 'sky'
                  ? 'text-sky-400'
                  : hud.toast.accent === 'emerald'
                  ? 'text-emerald-400'
                  : hud.toast.accent === 'red'
                  ? 'text-red-400'
                  : 'text-amber-400'
              }`}
            >
              {hud.toast.value}
            </span>
          </div>
        )}
      </div>

      {/* Bottom-Left: Rotating Minimap */}
      <div className="absolute bottom-5 left-5 pointer-events-auto">
        <Minimap hud={hud} onOpenMap={onOpenMap} />
      </div>

      {/* Bottom-Right: Forza-style Tachometer Arc & Digital Speedometer */}
      <div className="absolute bottom-5 right-5 flex flex-col items-end">
        <div className="hud-panel rounded-xl px-5 py-3.5 w-[210px] relative">
          <svg viewBox="0 0 180 68" className="w-full h-14 overflow-visible">
            <path
              d="M 12 60 A 84 84 0 0 1 168 60"
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <path
              d="M 12 60 A 84 84 0 0 1 168 60"
              fill="none"
              stroke={hud.boosting ? '#38bdf8' : isRedline ? '#ef4444' : '#f97316'}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={arcLen}
              strokeDashoffset={arcOffset}
            />
          </svg>

          <div className="-mt-7 flex items-end justify-between">
            <div className="flex flex-col items-center justify-center w-9 h-9 rounded-lg bg-white/10 border border-white/15">
              <span className="font-display text-xl font-extrabold italic leading-none text-white">
                {hud.gear}
              </span>
            </div>

            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-5xl font-extrabold italic leading-none text-white font-mono-num">
                {hud.speedKmh}
              </span>
              <span className="text-[11px] font-semibold text-white/60">KM/H</span>
            </div>
          </div>

          {/* Nitrous bar */}
          <div className="mt-3 flex items-center gap-2">
            <span className="text-[10px] font-semibold text-sky-300 tracking-wide">Boost</span>
            <div className="flex-1 h-1.5 bg-white/15 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-75"
                style={{ width: `${hud.nitro}%` }}
              />
            </div>
          </div>
        </div>
        <div className="mt-1.5 pr-1 text-[11px] text-white/60 drop-shadow">
          WASD drive · Space drift · Shift boost · R reset
        </div>
      </div>

      {/* Collapsible Bottom-Center Control Dock */}
      <div className="hidden md:flex flex-col items-center fixed bottom-5 left-1/2 -translate-x-1/2 pointer-events-auto">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="hud-panel px-3 py-0.5 rounded-t-md border-b-0 text-[11px] text-white/70 hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
        >
          {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          {dockOpen ? 'Hide' : 'Controls'}
        </button>
        {dockOpen && (
          <div className="hud-panel rounded-lg px-2 py-1.5 flex items-center gap-1 shadow-xl">
            <button
              type="button"
              onClick={onToggleRace}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                hud.race ? 'bg-emerald-600 text-white' : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              {hud.race ? 'Exit Race' : 'Sprint Race'}
            </button>
            <button
              type="button"
              onClick={onOpenGarage}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium text-white/80 hover:bg-white/10 hover:text-white cursor-pointer transition-colors whitespace-nowrap"
            >
              <Car className="w-3.5 h-3.5" />
              Garage
            </button>
            <button
              type="button"
              onClick={onOpenMap}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium text-white/80 hover:bg-white/10 hover:text-white cursor-pointer transition-colors whitespace-nowrap"
            >
              <MapIcon className="w-3.5 h-3.5" />
              Map
            </button>
            <span aria-hidden="true" className="h-4 w-px bg-white/15 mx-0.5" />
            <div className="flex items-center gap-0.5">
              <Sun className="w-3.5 h-3.5 text-amber-300 mx-1" />
              {(['golden', 'midday', 'dusk', 'night'] as TimeOfDayPreset[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onSetTimeOfDay(t)}
                  className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    hud.timeOfDay === t
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-white/70 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {TIME_LABELS[t]}
                </button>
              ))}
            </div>
            <span aria-hidden="true" className="h-4 w-px bg-white/15 mx-0.5" />
            <button
              type="button"
              onClick={onCycleCamera}
              title="Switch Camera (C)"
              className="px-2 py-1.5 rounded text-xs font-medium text-white/80 hover:bg-white/10 hover:text-white cursor-pointer transition-colors whitespace-nowrap"
            >
              Cam: {hud.cameraMode === 'chase' ? 'Chase' : hud.cameraMode === 'low' ? 'Low' : 'Hood'}
            </button>
            <button
              type="button"
              onClick={onTogglePhoto}
              title="Photo Mode (P)"
              className="p-1.5 rounded text-white/75 hover:bg-white/10 hover:text-white cursor-pointer transition-colors"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onReset}
              title="Reset to Road (R)"
              className="p-1.5 rounded text-white/75 hover:bg-white/10 hover:text-white cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              title="Mute / Unmute"
              className="p-1.5 rounded text-white/75 hover:bg-white/10 hover:text-white cursor-pointer transition-colors"
            >
              {hud.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <PWAInstallButton compact />
          </div>
        )}
      </div>
    </div>
  );
}
