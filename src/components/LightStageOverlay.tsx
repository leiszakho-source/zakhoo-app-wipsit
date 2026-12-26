import { useEffect, useRef, useState } from 'react';
import { Flashlight, Minimize2, X } from 'lucide-react';
import type { ActiveLightMode } from '../types.ts';
import { computeLightFrame, getModeLabel, type Locale } from '../lib/i18n.ts';

interface LightStageOverlayProps {
  mode: ActiveLightMode;
  startedAt: number;
  speedMs: number;
  torchEnabled: boolean;
  torchSupported: boolean;
  message: string;
  endsAt: number | null;
  getServerNow: () => number;
  onTorchFrame: (on: boolean) => void;
  onDismissLocal: () => void;
  isLocalTest?: boolean;
  locale: Locale;
}

export function LightStageOverlay({
  mode,
  startedAt,
  speedMs,
  torchEnabled,
  torchSupported,
  message,
  endsAt,
  getServerNow,
  onTorchFrame,
  onDismissLocal,
  isLocalTest = false,
  locale,
}: LightStageOverlayProps) {
  const [frame, setFrame] = useState(() =>
    computeLightFrame(mode, getServerNow() - startedAt, speedMs)
  );
  const [showHud, setShowHud] = useState(true);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const lastTorchRef = useRef<boolean | null>(null);
  const hudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resetHudTimer = () => {
    setShowHud(true);
    if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
    hudTimerRef.current = setTimeout(() => {
      setShowHud(false);
    }, 3200);
  };

  useEffect(() => {
    resetHudTimer();
    return () => {
      if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const now = getServerNow();
      const elapsed = Math.max(0, now - startedAt);
      const next = computeLightFrame(mode, elapsed, speedMs);
      setFrame(next);

      const shouldTorch = torchEnabled && next.torchOn;
      if (lastTorchRef.current !== shouldTorch) {
        lastTorchRef.current = shouldTorch;
        onTorchFrame(shouldTorch);
      }

      if (endsAt !== null) {
        setRemainingSec(Math.max(0, Math.ceil((endsAt - now) / 1000)));
      } else {
        setRemainingSec(null);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      onTorchFrame(false);
      lastTorchRef.current = null;
    };
  }, [endsAt, getServerNow, mode, onTorchFrame, speedMs, startedAt, torchEnabled]);

  const isDarkText = frame.labelColor === '#090A0D';

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-between select-none touch-none"
      style={{ backgroundColor: frame.background }}
      onClick={resetHudTimer}
      role="dialog"
      aria-label={locale === 'ku' ? 'ڕۆناهیا شاشەیێ یا چالاک' : 'Active light stage'}
    >
      {/* Top minimal control bar — auto-fades for pure uninterrupted light */}
      <div
        className={`w-full safe-top px-5 pt-4 flex items-center justify-between transition-opacity duration-200 ${
          showHud ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          className={`flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-full backdrop-blur-sm ${
            isDarkText
              ? 'bg-black/10 text-black'
              : 'bg-black/35 text-white'
          }`}
        >
          <Flashlight className="w-3.5 h-3.5 shrink-0" />
          <span className="whitespace-nowrap">
            {isLocalTest
              ? locale === 'ku'
                ? 'تاقیکرنا ناوخۆیی'
                : 'Local Test'
              : getModeLabel(mode, locale)}
            {torchEnabled && torchSupported ? ' · LED ON' : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismissLocal();
          }}
          className={`min-h-[44px] px-4 rounded-full text-xs font-semibold flex items-center gap-1.5 backdrop-blur-sm transition-transform active:scale-95 ${
            isDarkText
              ? 'bg-black/15 text-black hover:bg-black/25'
              : 'bg-black/45 text-white hover:bg-black/60'
          }`}
        >
          {isLocalTest ? <X className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
          <span className="whitespace-nowrap">
            {isLocalTest
              ? locale === 'ku'
                ? 'گرتن'
                : 'Close'
              : locale === 'ku'
                ? 'بچویککرن'
                : 'Hide'}
          </span>
        </button>
      </div>

      {/* Center optional broadcast message */}
      <div
        className={`px-6 text-center transition-opacity duration-300 ${
          showHud || message ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {message && (
          <p
            className="font-display text-2xl sm:text-4xl font-extrabold leading-snug max-w-xl mx-auto"
            style={{ color: frame.labelColor }}
          >
            {message}
          </p>
        )}
        {remainingSec !== null && (
          <p
            className="mt-3 font-mono-tabular text-sm sm:text-base font-semibold opacity-80"
            style={{ color: frame.labelColor }}
          >
            {remainingSec}s
          </p>
        )}
      </div>

      {/* Bottom subtle hint */}
      <div
        className={`w-full safe-bottom pb-6 px-5 text-center transition-opacity duration-200 ${
          showHud ? 'opacity-80' : 'opacity-0 pointer-events-none'
        }`}
      >
        <p className="text-xs font-medium" style={{ color: frame.labelColor }}>
          {locale === 'ku'
            ? 'ڕۆناهیا شاشەیا مۆبایلا خۆ ل سەر ١٠٠٪ بدانە دا بهێزتر بیت · دەستێ خۆ ل شاشەیێ بدە دا کۆنترۆل دیار بن'
            : 'Set phone brightness to 100% for maximum glow · Tap screen to show controls'}
        </p>
      </div>
    </div>
  );
}
