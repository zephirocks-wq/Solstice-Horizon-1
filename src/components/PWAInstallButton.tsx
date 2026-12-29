import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from './usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? 'flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium text-amber-300 hover:bg-white/10 hover:text-amber-200 cursor-pointer transition-colors whitespace-nowrap'
            : 'hud-panel hover:bg-white/15 flex items-center gap-2 px-5 py-3.5 rounded-lg text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap'
        }
      >
        <Download className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4 text-amber-400'} />
        Install
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium text-amber-300 hover:bg-white/10 hover:text-amber-200 cursor-pointer transition-colors whitespace-nowrap'
              : 'hud-panel hover:bg-white/15 flex items-center gap-2 px-5 py-3.5 rounded-lg text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap'
          }
        >
          <Download className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4 text-amber-400'} />
          Install
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070a10]/85 p-4 pointer-events-auto">
            <div className="hud-panel-strong w-full max-w-sm rounded-xl p-6 text-white shadow-2xl">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-2xl font-bold italic">Install Solstice</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close guide"
                  className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-white/80 leading-relaxed">
                Tap the <strong className="text-white">Share</strong> button in Safari, then choose{' '}
                <strong className="text-white">Add to Home Screen</strong> to launch Solstice Horizon in standalone mode.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full py-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
