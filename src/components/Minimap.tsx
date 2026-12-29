import { useEffect, useRef } from 'react';
import type { HudSnapshot } from '../game/types';
import {
  ALL_ROADS,
  BONUS_BOARDS,
  DRIFT_ZONES,
  SPEED_TRAPS,
} from '../game/worldData';

interface MinimapProps {
  hud: HudSnapshot;
  onOpenMap: () => void;
}

export function Minimap({ hud, onOpenMap }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 168;
    const r = size / 2;
    const scale = 0.28; // pixels per world meter

    ctx.clearRect(0, 0, size, size);
    ctx.save();

    // Circular clip
    ctx.beginPath();
    ctx.arc(r, r, r - 2, 0, Math.PI * 2);
    ctx.clip();

    // Deep slate water base
    ctx.fillStyle = '#0e1b29';
    ctx.fillRect(0, 0, size, size);

    // Transform into player-centered, heading-up view (forward -> UP, right -> RIGHT)
    const cosH = Math.cos(hud.headingRad);
    const sinH = Math.sin(hud.headingRad);
    ctx.transform(-cosH * scale, -sinH * scale, sinH * scale, -cosH * scale, r, r);
    ctx.translate(-hud.playerX, -hud.playerZ);

    // Approximate island footprint for fast crisp silhouette
    ctx.fillStyle = '#1f2b27';
    ctx.beginPath();
    ctx.arc(0, 0, 415, 0, Math.PI * 2);
    ctx.fill();

    // Subtle roads
    for (const road of ALL_ROADS) {
      ctx.beginPath();
      road.samples.forEach((s, i) => {
        if (i === 0) ctx.moveTo(s.x, s.z);
        else ctx.lineTo(s.x, s.z);
      });
      if (road.closed) ctx.closePath();
      ctx.strokeStyle = road.surface === 'asphalt' ? '#9aa3b2' : '#9c7853';
      ctx.lineWidth = road.halfWidth * 2.1;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Active waypoint / race line
    if (hud.activeWaypoint) {
      ctx.beginPath();
      ctx.moveTo(hud.playerX, hud.playerZ);
      ctx.lineTo(hud.activeWaypoint.x, hud.activeWaypoint.z);
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 6;
      ctx.stroke();

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(hud.activeWaypoint.x, hud.activeWaypoint.z, 13, 0, Math.PI * 2);
      ctx.fill();
    }

    // Speed traps
    for (const st of SPEED_TRAPS) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(st.x, st.z, 9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Drift zones
    for (const dz of DRIFT_ZONES) {
      const p = dz.points[Math.floor(dz.points.length / 2)];
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(p.x, p.z, 9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Unsmashed bonus boards
    for (const b of BONUS_BOARDS) {
      if (hud.smashedBoards.includes(b.id)) continue;
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(b.x - 6, b.z - 6, 12, 12);
    }

    // AI traffic / rivals
    for (const ai of hud.aiPositions) {
      ctx.fillStyle = ai.isRacer ? '#ef4444' : '#e2e8f0';
      ctx.beginPath();
      ctx.arc(ai.x, ai.z, ai.isRacer ? 9 : 6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Rim ring
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(r, r, r - 1.5, 0, Math.PI * 2);
    ctx.stroke();

    // Player chevron fixed at center pointing up
    ctx.save();
    ctx.translate(r, r);
    ctx.fillStyle = '#f97316';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud]);

  return (
    <button
      type="button"
      onClick={onOpenMap}
      title="Open World Map (M)"
      className="group relative flex flex-col items-start focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-full cursor-pointer"
    >
      <div className="relative rounded-full shadow-2xl overflow-hidden bg-[#0e1b29]">
        <canvas ref={canvasRef} width={168} height={168} className="block w-[156px] h-[156px] sm:w-[168px] sm:h-[168px]" />
      </div>
      <div className="mt-2 pl-2 flex items-center gap-2 text-xs font-medium text-white/90 tracking-wide drop-shadow">
        <span>{hud.biome}</span>
        <span aria-hidden="true" className="text-white/40">·</span>
        <span className="text-white/60 group-hover:text-amber-300 transition-colors">Map (M)</span>
      </div>
    </button>
  );
}
