import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Flashlight, Globe, Radio, ShieldCheck } from 'lucide-react';
import type { ActiveLightMode } from './types.ts';
import type { Locale } from './lib/i18n.ts';
import { useLiveSync } from './hooks/useLiveSync.ts';
import { useTorchAndWakeLock } from './hooks/useTorchAndWakeLock.ts';
import { ParticipantStage } from './components/ParticipantStage.tsx';
import { AdminConsole } from './components/AdminConsole.tsx';
import { GuideSection } from './components/GuideSection.tsx';
import { LightStageOverlay } from './components/LightStageOverlay.tsx';
import { ShareQrModal } from './components/ShareQrModal.tsx';

type ViewTab = 'stage' | 'admin' | 'guide';

interface LocalTestState {
  mode: ActiveLightMode;
  speedMs: number;
  torchEnabled: boolean;
  startedAt: number;
  endsAt: number;
}

export default function App() {
  const [locale, setLocale] = useState<Locale>(() => {
    try {
      const saved = window.localStorage.getItem('ronahiya_locale');
      return saved === 'en' ? 'en' : 'ku';
    } catch {
      return 'ku';
    }
  });
  const [tab, setTab] = useState<ViewTab>('stage');
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [minimizedLive, setMinimizedLive] = useState(false);
  const [localTest, setLocalTest] = useState<LocalTestState | null>(null);

  const live = useLiveSync();
  const device = useTorchAndWakeLock();

  const prevRevisionRef = useRef<number>(0);
  const prevActiveRef = useRef<boolean>(false);
  const lastBeepRef = useRef<number | null>(null);

  const isKu = locale === 'ku';

  // Keep HTML dir & lang synchronized with selected language
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ku' ? 'rtl' : 'ltr';
    try {
      window.localStorage.setItem('ronahiya_locale', locale);
    } catch {
      // Ignore storage errors
    }
  }, [locale]);

  // Keep server presence updated when participant arms/disarms their phone
  useEffect(() => {
    live.sendPresence(device.isReady, device.torchSupported);
  }, [device.isReady, device.torchSupported, live.sendPresence]);

  // Whenever server turns the live show ON, un-minimize so every phone lights up together!
  useEffect(() => {
    const nowActive = live.showState.active;
    const revChanged = live.showState.revision !== prevRevisionRef.current;

    if (nowActive && (!prevActiveRef.current || revChanged)) {
      setMinimizedLive(false);
      setLocalTest(null);
      device.playBeep(1174, 0.22);
      void device.enterFullscreen();
    } else if (!nowActive && prevActiveRef.current) {
      setMinimizedLive(false);
      void device.setTorch(false);
      void device.exitFullscreen();
    }

    prevActiveRef.current = nowActive;
    prevRevisionRef.current = live.showState.revision;
  }, [
    device.enterFullscreen,
    device.exitFullscreen,
    device.playBeep,
    device.setTorch,
    live.showState.active,
    live.showState.revision,
  ]);

  // Countdown audio tones (final 3, 2, 1 seconds)
  useEffect(() => {
    const schedule = live.showState.schedule;
    if (!schedule || !device.soundEnabled) {
      lastBeepRef.current = null;
      return;
    }

    const timer = setInterval(() => {
      const remaining = schedule.targetTimestamp - live.getServerNow();
      if (remaining > 0 && remaining <= 3200) {
        const sec = Math.ceil(remaining / 1000);
        if (sec >= 1 && sec <= 3 && lastBeepRef.current !== sec) {
          lastBeepRef.current = sec;
          device.playBeep(sec === 1 ? 880 : 660, 0.09);
        }
      }
    }, 80);

    return () => clearInterval(timer);
  }, [device.playBeep, device.soundEnabled, live.getServerNow, live.showState.schedule]);

  // Auto-stop local 3-second test
  useEffect(() => {
    if (!localTest) return;
    const delay = Math.max(0, localTest.endsAt - live.getServerNow());
    const t = setTimeout(() => {
      setLocalTest(null);
      void device.setTorch(false);
      void device.exitFullscreen();
    }, delay);
    return () => clearTimeout(t);
  }, [device.exitFullscreen, device.setTorch, live.getServerNow, localTest]);

  const handleArmDevice = useCallback(async () => {
    const result = await device.armDevice();
    live.sendPresence(result.ready, result.torchCapable);
  }, [device.armDevice, live.sendPresence]);

  const handleDisarmDevice = useCallback(async () => {
    await device.disarmDevice();
    live.sendPresence(false, false);
  }, [device.disarmDevice, live.sendPresence]);

  const handleRunLocalTest = useCallback(
    (mode: ActiveLightMode = 'alternate', speedMs = 350, torchEnabled = true) => {
      const now = live.getServerNow();
      setLocalTest({
        mode,
        speedMs,
        torchEnabled,
        startedAt: now,
        endsAt: now + 3000,
      });
      void device.enterFullscreen();
    },
    [device.enterFullscreen, live.getServerNow]
  );

  const handleTorchFrame = useCallback(
    (on: boolean) => {
      void device.setTorch(on);
    },
    [device.setTorch]
  );

  const handleCloseLocalTest = useCallback(() => {
    setLocalTest(null);
    void device.setTorch(false);
    void device.exitFullscreen();
  }, [device.exitFullscreen, device.setTorch]);

  const handleMinimizeLive = useCallback(() => {
    setMinimizedLive(true);
    void device.setTorch(false);
    void device.exitFullscreen();
  }, [device.exitFullscreen, device.setTorch]);

  const handleReopenLive = useCallback(() => {
    setMinimizedLive(false);
    void device.enterFullscreen();
  }, [device.enterFullscreen]);

  const showLiveOverlay =
    live.showState.active && live.showState.mode !== 'off' && !minimizedLive;

  return (
    <div className="min-h-dvh flex flex-col bg-[#090A0D] text-[#F4F5F7]">
      {/* Compact 3-zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 bg-[#090A0D]/90 backdrop-blur-md border-b border-white/[0.08] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-line Wordmark */}
        <button
          type="button"
          onClick={() => setTab('stage')}
          className="font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          {isKu ? 'ڕۆناهیا لایڤ' : 'Ronahiya Live'}
        </button>

        {/* Zone 2: Clean Text Nav Links (desktop) */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setTab('stage')}
            className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
              tab === 'stage'
                ? 'text-white border-b border-[#EF233C]'
                : 'text-[#9AA0AC] hover:text-white'
            }`}
          >
            {isKu ? 'سەرەکی' : 'Live Stage'}
          </button>
          <button
            type="button"
            onClick={() => setTab('guide')}
            className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
              tab === 'guide'
                ? 'text-white border-b border-[#EF233C]'
                : 'text-[#9AA0AC] hover:text-white'
            }`}
          >
            {isKu ? 'چەوانییا کارکرنێ' : 'Guide'}
          </button>
          <button
            type="button"
            onClick={() => setTab('admin')}
            className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
              tab === 'admin'
                ? 'text-white border-b border-[#EF233C]'
                : 'text-[#9AA0AC] hover:text-white'
            }`}
          >
            {isKu ? 'پەنێلا ئەدمینی' : 'Admin'}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          {!device.isReady ? (
            <button
              type="button"
              onClick={handleArmDevice}
              className="min-h-[40px] px-4 rounded-xl bg-[#EF233C] hover:bg-[#FF3049] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Flashlight className="w-3.5 h-3.5 shrink-0" />
              <span>{isKu ? 'چالاککرنا فلاشێ' : 'Enable flash'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleDisarmDevice}
              className="min-h-[40px] px-4 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-xs font-bold whitespace-nowrap shrink-0"
            >
              {isKu ? 'فلاش ئامادە یە' : 'Ready'}
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-20 md:pb-8">
        {tab === 'stage' && (
          <ParticipantStage
            showState={live.showState}
            presence={live.presence}
            connected={live.connected}
            clockOffsetMs={live.clockOffsetMs}
            rttMs={live.rttMs}
            getServerNow={live.getServerNow}
            isReady={device.isReady}
            torchSupported={device.torchSupported}
            wakeLockActive={device.wakeLockActive}
            permissionError={device.permissionError}
            soundEnabled={device.soundEnabled}
            minimizedLive={minimizedLive}
            onArmDevice={handleArmDevice}
            onDisarmDevice={handleDisarmDevice}
            onToggleSound={device.toggleSound}
            onReopenLive={handleReopenLive}
            onRunLocalTest={() => handleRunLocalTest('alternate', 350, true)}
            onOpenShare={() => setShareOpen(true)}
            onGoToAdmin={() => setTab('admin')}
            locale={locale}
          />
        )}

        {tab === 'admin' && (
          <AdminConsole
            showState={live.showState}
            setShowState={live.setShowState}
            presence={live.presence}
            getServerNow={live.getServerNow}
            adminToken={adminToken}
            onSetAdminToken={setAdminToken}
            onOpenShare={() => setShareOpen(true)}
            onRunLocalTest={handleRunLocalTest}
            locale={locale}
          />
        )}

        {tab === 'guide' && <GuideSection locale={locale} />}
      </main>

      {/* Subtle Footer with Language Switch (desktop) */}
      <footer className="hidden md:flex max-w-6xl w-full mx-auto px-8 py-6 border-t border-white/[0.06] items-center justify-between text-xs text-[#9AA0AC]">
        <span>
          {isKu
            ? 'ڕۆناهیا لایڤ · کۆنترۆلا ئۆنلاین یا فلاش و ڕۆناهیا شاشەیێ'
            : 'Ronahiya Live · Synchronized Mobile Flash & Screen Light'}
        </span>
        <button
          type="button"
          onClick={() => setLocale((prev) => (prev === 'ku' ? 'en' : 'ku'))}
          className="inline-flex items-center gap-1.5 text-[#D5D8DF] hover:text-white transition-colors"
        >
          <Globe className="w-3.5 h-3.5" />
          <span>{isKu ? 'English' : 'کوردی بادینی'}</span>
        </button>
      </footer>

      {/* Mobile Bottom Thumb-Zone Tab Bar (compact <= 64px to respect sticky cap) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 safe-bottom bg-[#090A0D]/95 backdrop-blur-md border-t border-white/[0.08] grid grid-cols-4 items-center"
        aria-label={isKu ? 'لیستا سەرەکی' : 'Mobile navigation'}
      >
        <button
          type="button"
          onClick={() => setTab('stage')}
          className={`h-full flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${
            tab === 'stage' ? 'text-[#EF233C]' : 'text-[#9AA0AC]'
          }`}
        >
          <Radio className="w-5 h-5" />
          <span>{isKu ? 'سەرەکی' : 'Live'}</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('admin')}
          className={`h-full flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${
            tab === 'admin' ? 'text-[#EF233C]' : 'text-[#9AA0AC]'
          }`}
        >
          <ShieldCheck className="w-5 h-5" />
          <span>{isKu ? 'ئەدمین' : 'Admin'}</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('guide')}
          className={`h-full flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${
            tab === 'guide' ? 'text-[#EF233C]' : 'text-[#9AA0AC]'
          }`}
        >
          <BookOpen className="w-5 h-5" />
          <span>{isKu ? 'ڕێبەر' : 'Guide'}</span>
        </button>

        <button
          type="button"
          onClick={() => setLocale((prev) => (prev === 'ku' ? 'en' : 'ku'))}
          className="h-full flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-[#9AA0AC]"
        >
          <Globe className="w-5 h-5" />
          <span>{isKu ? 'EN' : 'بادینی'}</span>
        </button>
      </nav>

      {/* Full-Screen Live Synchronized Red & White Light Wall */}
      {showLiveOverlay && (
        <LightStageOverlay
          mode={live.showState.mode as ActiveLightMode}
          startedAt={live.showState.startedAt ?? live.getServerNow()}
          speedMs={live.showState.speedMs}
          torchEnabled={live.showState.torchEnabled}
          torchSupported={device.torchSupported}
          message={live.showState.message}
          endsAt={live.showState.endsAt}
          getServerNow={live.getServerNow}
          onTorchFrame={handleTorchFrame}
          onDismissLocal={handleMinimizeLive}
          locale={locale}
        />
      )}

      {/* Local 3-Second Test Preview */}
      {!showLiveOverlay && localTest && (
        <LightStageOverlay
          mode={localTest.mode}
          startedAt={localTest.startedAt}
          speedMs={localTest.speedMs}
          torchEnabled={localTest.torchEnabled}
          torchSupported={device.torchSupported}
          message={isKu ? 'تاقیکرن — دێ د ٣ چرکان دا ڤەمریت' : 'Test preview — closes in 3s'}
          endsAt={localTest.endsAt}
          getServerNow={live.getServerNow}
          onTorchFrame={handleTorchFrame}
          onDismissLocal={handleCloseLocalTest}
          isLocalTest
          locale={locale}
        />
      )}

      {/* Scannable QR Code Share Modal */}
      <ShareQrModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        locale={locale}
      />
    </div>
  );
}
