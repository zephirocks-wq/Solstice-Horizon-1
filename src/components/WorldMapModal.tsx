import { useEffect, useRef } from 'react';
import { X, Navigation } from 'lucide-react';
import type { HudSnapshot } from '../game/types';
import {
  ALL_ROADS,
  BONUS_BOARDS,
  DRIFT_ZONES,
  FAST_TRAVEL_POINTS,
  groundHeightAt,
  LANDMARKS,
  SPEED_TRAPS,
  WATER_LEVEL,
  WORLD_HALF,
} from '../game/worldData';

interface WorldMapModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onFastTravel: (x: number, z: number, angle?: number) => void;
}

export function WorldMapModal({ hud, onClose, onFastTravel }: WorldMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const span = WORLD_HALF * 1.92;
    const toScreenX = (wx: number) => ((wx + span * 0.5) / span) * w;
    const toScreenY = (wz: number) => ((wz + span * 0.5) / span) * h;

    // 1. Render crisp procedural topographic island contour map
    const step = 6;
    ctx.fillStyle = '#0c1f33';
    ctx.fillRect(0, 0, w, h);

    for (let sy = 0; sy < h; sy += step) {
      const wz = (sy / h) * span - span * 0.5;
      for (let sx = 0; sx < w; sx += step) {
        const wx = (sx / w) * span - span * 0.5;
        const elev = groundHeightAt(wx, wz);
        if (elev < WATER_LEVEL) {
          ctx.fillStyle = elev < -3.5 ? '#0b1e30' : '#12384d';
        } else if (elev < 2.4) {
          ctx.fillStyle = '#8b7e63';
        } else if (wx < -145 && wz > -130 && wz < 190 && elev < 20) {
          ctx.fillStyle = '#75563f';
        } else if (elev < 14) {
          ctx.fillStyle = '#2e4934';
        } else if (elev < 26) {
          ctx.fillStyle = '#475447';
        } else {
          ctx.fillStyle = '#9aa6b2';
        }
        ctx.fillRect(sx, sy, step, step);
      }
    }

    // 2. Draw all road networks
    for (const road of ALL_ROADS) {
      ctx.beginPath();
      road.samples.forEach((s, i) => {
        const sx = toScreenX(s.x);
        const sy = toScreenY(s.z);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      if (road.closed) ctx.closePath();
      ctx.strokeStyle = road.surface === 'asphalt' ? '#141820' : '#63462c';
      ctx.lineWidth = road.surface === 'asphalt' ? 11 : 8;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.strokeStyle = road.surface === 'asphalt' ? '#e5e7eb' : '#d6b084';
      ctx.lineWidth = road.surface === 'asphalt' ? 4.5 : 3.5;
      ctx.stroke();
    }

    // 3. Draw Landmarks
    ctx.font = '600 12px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    for (const lm of LANDMARKS) {
      const sx = toScreenX(lm.x);
      const sy = toScreenY(lm.z);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(sx - 44, sy + 9, 88, 18);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(lm.name, sx, sy + 22);

      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 4. Speed Traps
    for (const st of SPEED_TRAPS) {
      const sx = toScreenX(st.x);
      const sy = toScreenY(st.z);
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.arc(sx, sy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 5. Drift Zones
    for (const dz of DRIFT_ZONES) {
      const p = dz.points[Math.floor(dz.points.length / 2)];
      const sx = toScreenX(p.x);
      const sy = toScreenY(p.z);
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(sx, sy - 8);
      ctx.lineTo(sx + 8, sy);
      ctx.lineTo(sx, sy + 8);
      ctx.lineTo(sx - 8, sy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // 6. Bonus Boards
    for (const b of BONUS_BOARDS) {
      const found = hud.smashedBoards.includes(b.id);
      const sx = toScreenX(b.x);
      const sy = toScreenY(b.z);
      ctx.fillStyle = found ? 'rgba(148,163,184,0.35)' : '#fbbf24';
      ctx.fillRect(sx - 4, sy - 4, 8, 8);
    }

    // 7. Player marker
    const px = toScreenX(hud.playerX);
    const py = toScreenY(hud.playerZ);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-hud.headingRad + Math.PI);
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const span = WORLD_HALF * 1.92;
    const wx = nx * span - span * 0.5;
    const wz = ny * span - span * 0.5;
    onFastTravel(wx, wz);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#070a10]/92 p-4 sm:p-8">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-6 items-stretch">
        <div className="hud-panel-strong rounded-xl overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-2xl font-bold italic tracking-wide text-white">
                Solstice Island
              </h2>
              <span className="text-xs text-white/50">Click anywhere on the map to fast travel</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close map"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="relative bg-[#0c1f33] flex-1 min-h-[360px] flex items-center justify-center">
            <canvas
              ref={canvasRef}
              width={720}
              height={540}
              onClick={handleCanvasClick}
              className="w-full h-full max-h-[68vh] object-contain cursor-crosshair"
            />
          </div>
          <div className="flex flex-wrap items-center gap-5 px-5 py-3 border-t border-white/10 text-xs text-white/70">
            <span className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-sky-500 inline-block" /> Speed Trap</span>
            <span className="flex items-center gap-2"><span className="w-2.5 h-2.5 rotate-45 bg-orange-500 inline-block" /> Drift Zone</span>
            <span className="flex items-center gap-2"><span className="w-2.5 h-2.5 bg-amber-400 inline-block" /> Bonus Board</span>
            <span className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" /> You</span>
          </div>
        </div>

        <div className="hud-panel-strong rounded-xl p-5 flex flex-col justify-between gap-6">
          <div>
            <h3 className="font-display text-xl font-bold italic text-white mb-3">Fast Travel</h3>
            <div className="flex flex-col gap-1.5">
              {FAST_TRAVEL_POINTS.map((ft) => (
                <button
                  key={ft.id}
                  type="button"
                  onClick={() => {
                    onFastTravel(ft.x, ft.z, ft.angle);
                    onClose();
                  }}
                  className="flex items-center justify-between px-3 py-2.5 rounded-lg text-left text-sm text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <span>{ft.name}</span>
                  <Navigation className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-white/10 pt-4 space-y-2.5 text-xs">
            <h4 className="font-semibold text-white/85">Personal Records</h4>
            <div className="flex justify-between text-white/65">
              <span>Bonus Boards</span>
              <span className="font-mono-num text-white">{hud.boardsFound} / {hud.boardsTotal}</span>
            </div>
            <div className="flex justify-between text-white/65">
              <span>Longest Jump</span>
              <span className="font-mono-num text-white">{hud.longestJump} m</span>
            </div>
            <div className="flex justify-between text-white/65">
              <span>Best Sprint</span>
              <span className="font-mono-num text-white">
                {hud.bestRaceTime !== null ? `${hud.bestRaceTime.toFixed(1)}s` : '—'}
              </span>
            </div>
            {SPEED_TRAPS.map((st) => (
              <div key={st.id} className="flex justify-between text-white/65">
                <span className="truncate pr-2">{st.name}</span>
                <span className="font-mono-num text-sky-300">
                  {hud.bestSpeedTraps[st.id] ? `${hud.bestSpeedTraps[st.id]} km/h` : '—'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
