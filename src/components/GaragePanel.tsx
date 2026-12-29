import { ArrowLeft } from 'lucide-react';
import { CARS, type CarId, type HudSnapshot, PAINT_SWATCHES } from '../game/types';

interface GaragePanelProps {
  hud: HudSnapshot;
  onSelectCar: (id: CarId) => void;
  onSelectPaint: (id: string) => void;
  onClose: () => void;
}

export function GaragePanel({ hud, onSelectCar, onSelectPaint, onClose }: GaragePanelProps) {
  const activeCar = CARS.find((c) => c.id === hud.carId) ?? CARS[0];

  return (
    <div className="fixed inset-x-0 bottom-5 z-30 flex justify-center px-4 pointer-events-none">
      <div className="pointer-events-auto hud-panel-strong rounded-xl px-5 py-4 w-full max-w-4xl shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-white/10">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Drive
            </button>
            <div className="flex items-baseline gap-2.5">
              <h2 className="font-display text-2xl font-bold italic text-white leading-none">
                {activeCar.name}
              </h2>
              <span className="text-xs text-white/55">
                {activeCar.category} · {activeCar.drivetrain} · {activeCar.powerHp} HP · {activeCar.topSpeedKmh} km/h
              </span>
            </div>
          </div>
          <span className="text-xs text-white/45">Drag screen to orbit · Scroll to zoom</span>
        </div>

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            {CARS.map((car) => {
              const selected = car.id === hud.carId;
              return (
                <button
                  key={car.id}
                  type="button"
                  onClick={() => onSelectCar(car.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    selected
                      ? 'bg-orange-500 text-white'
                      : 'bg-white/5 text-white/75 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  {car.name}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-white/55 mr-1">Paint</span>
            {PAINT_SWATCHES.map((sw) => {
              const active = sw.id === hud.paintId;
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => onSelectPaint(sw.id)}
                  title={sw.name}
                  aria-label={sw.name}
                  className={`w-7 h-7 rounded-full transition-transform cursor-pointer ${
                    active ? 'ring-2 ring-white scale-110' : 'ring-1 ring-white/25 hover:scale-105'
                  }`}
                  style={{ backgroundColor: sw.hex }}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
