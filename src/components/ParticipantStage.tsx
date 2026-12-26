import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Flashlight,
  Maximize2,
  QrCode,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PresenceStats, ServerShowState } from '../types.ts';
import {
  formatClockTime,
  formatDateTimeReadable,
  getCountdownParts,
  getModeLabel,
  pad2,
  type Locale,
} from '../lib/i18n.ts';

interface ParticipantStageProps {
  showState: ServerShowState;
  presence: PresenceStats;
  connected: boolean;
  clockOffsetMs: number;
  rttMs: number | null;
  getServerNow: () => number;
  isReady: boolean;
  torchSupported: boolean;
  wakeLockActive: boolean;
  permissionError: string | null;
  soundEnabled: boolean;
  minimizedLive: boolean;
  onArmDevice: () => void;
  onDisarmDevice: () => void;
  onToggleSound: () => void;
  onReopenLive: () => void;
  onRunLocalTest: () => void;
  onOpenShare: () => void;
  onGoToAdmin: () => void;
  locale: Locale;
}

export function ParticipantStage({
  showState,
  presence,
  connected,
  clockOffsetMs,
  rttMs,
  getServerNow,
  isReady,
  torchSupported,
  wakeLockActive,
  permissionError,
  soundEnabled,
  minimizedLive,
  onArmDevice,
  onDisarmDevice,
  onToggleSound,
  onReopenLive,
  onRunLocalTest,
  onOpenShare,
  onGoToAdmin,
  locale,
}: ParticipantStageProps) {
  const [nowMs, setNowMs] = useState(() => getServerNow());
  const lastBeepSecRef = useRef<number | null>(null);

  useEffect(() => {
    const interval = setInterval(() => {
      setNowMs(getServerNow());
    }, 100);
    return () => clearInterval(interval);
  }, [getServerNow]);

  const schedule = showState.schedule;
  const countdown = schedule ? getCountdownParts(schedule.targetTimestamp, nowMs) : null;

  // Track last 5 seconds for visual urgency
  const isFinalCountdown =
    countdown !== null && countdown.totalMs > 0 && countdown.totalMs <= 5000;

  useEffect(() => {
    if (!countdown) {
      lastBeepSecRef.current = null;
      return;
    }
    const secLeft = Math.ceil(countdown.totalMs / 1000);
    if (secLeft >= 1 && secLeft <= 3 && lastBeepSecRef.current !== secLeft) {
      lastBeepSecRef.current = secLeft;
    }
  }, [countdown]);

  const isKu = locale === 'ku';

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
      {/* Main 2-column balanced desktop hero / single-column mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        {/* Dominant Focal Anchor: Clock / Countdown Stage */}
        <section className="lg:col-span-7 flex flex-col justify-between bg-[#12141A] rounded-3xl border border-white/[0.08] p-6 sm:p-8 lg:p-10">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#9AA0AC]">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block w-2 h-2 rounded-full ${
                    connected ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {connected
                    ? isKu
                      ? 'گرێدای ب سێرڤەرێ ئۆنلاین'
                      : 'Connected live'
                    : isKu
                      ? 'د هەولا گرێدانێ دا…'
                      : 'Reconnecting…'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {rttMs !== null ? `${rttMs}ms` : '—'}
                </span>
              </div>
              <span className="font-mono-tabular text-[#9AA0AC]">
                {formatClockTime(nowMs)}
              </span>
            </div>

            {showState.active ? (
              <div className="mt-8 sm:mt-10">
                <p className="text-xs font-medium text-[#EF233C]">
                  {isKu ? 'شۆیا ڕۆناهیێ نوکە چالاکە' : 'Live light show active'}
                </p>
                <h1 className="mt-2 font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.15]">
                  {getModeLabel(showState.mode, locale)}
                </h1>
                {showState.message && (
                  <p className="mt-3 text-base sm:text-lg text-[#D5D8DF] max-w-xl">
                    {showState.message}
                  </p>
                )}
                <div className="mt-8 flex flex-wrap gap-3">
                  {minimizedLive && (
                    <button
                      type="button"
                      onClick={onReopenLive}
                      className="min-h-[48px] px-6 rounded-xl bg-[#EF233C] hover:bg-[#FF3049] text-white font-semibold text-sm flex items-center gap-2 transition-colors active:scale-[0.98]"
                    >
                      <Maximize2 className="w-4 h-4 shrink-0" />
                      <span className="whitespace-nowrap">
                        {isKu ? 'ڤەکرنا ڕۆناهیا فول شاشە' : 'Open full-screen light'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            ) : schedule && countdown ? (
              <div className="mt-8 sm:mt-10">
                <p className="text-xs font-medium text-[#EF233C]">
                  {isKu ? 'دەمێ هەلبوونا فلاشێ هاتییە دیارکرن' : 'Scheduled synchronized trigger'}
                </p>
                <h1 className="mt-2 font-display text-2xl sm:text-4xl font-extrabold text-white text-balance">
                  {schedule.message ||
                    (isKu ? 'هەمو پێکڤە د ڤی دەمێ دا' : 'All devices flash together')}
                </h1>

                {/* Precision Tabular Countdown */}
                <div
                  className={`mt-7 grid grid-cols-4 gap-2 sm:gap-3 text-center transition-colors ${
                    isFinalCountdown ? 'text-[#FF4D62]' : 'text-white'
                  }`}
                  dir="ltr"
                >
                  <div className="bg-[#090A0D] border border-white/[0.08] rounded-2xl py-4 px-2">
                    <div className="font-mono-tabular text-3xl sm:text-5xl font-bold leading-none">
                      {pad2(countdown.days)}
                    </div>
                    <div className="mt-2 text-[11px] sm:text-xs text-[#9AA0AC]">
                      {isKu ? 'ڕۆژ' : 'Days'}
                    </div>
                  </div>
                  <div className="bg-[#090A0D] border border-white/[0.08] rounded-2xl py-4 px-2">
                    <div className="font-mono-tabular text-3xl sm:text-5xl font-bold leading-none">
                      {pad2(countdown.hours)}
                    </div>
                    <div className="mt-2 text-[11px] sm:text-xs text-[#9AA0AC]">
                      {isKu ? 'دەمژمێر' : 'Hours'}
                    </div>
                  </div>
                  <div className="bg-[#090A0D] border border-white/[0.08] rounded-2xl py-4 px-2">
                    <div className="font-mono-tabular text-3xl sm:text-5xl font-bold leading-none">
                      {pad2(countdown.minutes)}
                    </div>
                    <div className="mt-2 text-[11px] sm:text-xs text-[#9AA0AC]">
                      {isKu ? 'خولەک' : 'Min'}
                    </div>
                  </div>
                  <div
                    className={`rounded-2xl py-4 px-2 border ${
                      isFinalCountdown
                        ? 'bg-[#EF233C]/15 border-[#EF233C]/60'
                        : 'bg-[#090A0D] border-white/[0.08]'
                    }`}
                  >
                    <div className="font-mono-tabular text-3xl sm:text-5xl font-bold leading-none">
                      {pad2(countdown.seconds)}
                    </div>
                    <div className="mt-2 text-[11px] sm:text-xs text-[#9AA0AC]">
                      {isKu ? 'چرکە' : 'Sec'}
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#9AA0AC]">
                  <span>{formatDateTimeReadable(schedule.targetTimestamp, locale)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-white font-medium">
                    {getModeLabel(schedule.mode, locale)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {schedule.torchEnabled
                      ? isKu
                        ? 'دگەل فلاشا کامیرایێ'
                        : 'Camera LED ON'
                      : isKu
                        ? 'تەنێ شاشە'
                        : 'Screen only'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-8 sm:mt-10">
                <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.2] text-balance">
                  {isKu
                    ? 'هەمو مۆبایل پێکڤە ب ڕەنگێ سور و سپی د ئێک چرکە دا'
                    : 'Every phone flashes red and white in exact sync'}
                </h1>
                <p className="mt-4 text-sm sm:text-base text-[#9AA0AC] leading-relaxed max-w-xl">
                  {isKu
                    ? 'فلاشا مۆبایلا خۆ ئامادە بکە و چاڤەڕێی فەرمانا ئەدمینی یان دەمێ دیارکری بە. دەمێ هاتە چالاککرن، هەمو ئامیرێن گرێدای د هەمان چرکە دا دێ هەلبن.'
                    : 'Prepare your camera flashlight and keep your screen awake. The instant the admin triggers or the scheduled second arrives, every connected phone lights up together.'}
                </p>

                <div className="mt-8 inline-flex items-baseline gap-3 border-t border-white/[0.08] pt-5">
                  <Clock className="w-4 h-4 text-[#9AA0AC] self-center" />
                  <span className="font-mono-tabular text-3xl sm:text-4xl font-bold text-white tracking-tight" dir="ltr">
                    {formatClockTime(nowMs)}
                  </span>
                  <span className="text-xs text-[#9AA0AC]">
                    {isKu ? 'دەمێ سێرڤەری' : 'Server clock'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Primary Participant Action Bar */}
          <div className="mt-8 pt-6 border-t border-white/[0.08] flex flex-col sm:flex-row gap-3">
            {!isReady ? (
              <button
                type="button"
                onClick={onArmDevice}
                className="flex-1 min-h-[52px] px-6 rounded-xl bg-white text-[#090A0D] hover:bg-neutral-200 font-bold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
              >
                <Flashlight className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">
                  {isKu ? 'ئامادەکرنا فلاشێ و شاشەیێ' : 'Enable flash & wake lock'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onDisarmDevice}
                className="flex-1 min-h-[52px] px-6 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/20 font-semibold text-sm flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">
                  {isKu ? 'ئامادە یە · ڤەبڕینا فلاشێ' : 'Device ready · Disarm'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onRunLocalTest}
              className="min-h-[52px] px-5 rounded-xl bg-[#191C24] hover:bg-[#222631] border border-white/[0.08] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
            >
              <Sparkles className="w-4 h-4 shrink-0 text-[#EF233C]" />
              <span className="whitespace-nowrap">
                {isKu ? 'تاقیکرن (٣ چرکە)' : 'Test 3s'}
              </span>
            </button>
          </div>

          {permissionError && (
            <p className="mt-4 text-xs text-amber-300 leading-relaxed">
              {permissionError}
            </p>
          )}
        </section>

        {/* Secondary Info Column: Device Readiness + Live Audience */}
        <aside className="lg:col-span-5 flex flex-col gap-6">
          {/* Live Online Presence Stats */}
          <div className="bg-[#12141A] rounded-3xl border border-white/[0.08] p-6">
            <h2 className="text-sm font-semibold text-white">
              {isKu ? 'ئامارێن گرێدانێ یا لایڤ' : 'Live connected devices'}
            </h2>
            <div className="mt-5 grid grid-cols-3 gap-4 border-t border-white/[0.06] pt-5">
              <div>
                <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-white">
                  {presence.onlineCount}
                </div>
                <div className="mt-1 text-xs text-[#9AA0AC]">
                  {isKu ? 'ئۆنلاین' : 'Online'}
                </div>
              </div>
              <div>
                <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-white">
                  {presence.readyCount}
                </div>
                <div className="mt-1 text-xs text-[#9AA0AC]">
                  {isKu ? 'ئامادە' : 'Ready'}
                </div>
              </div>
              <div>
                <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-white">
                  {presence.torchCapableCount}
                </div>
                <div className="mt-1 text-xs text-[#9AA0AC]">
                  {isKu ? 'پشتگیریا LED' : 'LED Ready'}
                </div>
              </div>
            </div>
            <p className="mt-4 text-xs text-[#9AA0AC] font-mono-tabular">
              {isKu
                ? `جیاوازیا دەمژمێرا تە دگەل سێرڤەری: ${clockOffsetMs > 0 ? '+' : ''}${clockOffsetMs}ms`
                : `Clock offset synced: ${clockOffsetMs > 0 ? '+' : ''}${clockOffsetMs}ms`}
            </p>
          </div>

          {/* Device Status Checklist */}
          <div className="bg-[#12141A] rounded-3xl border border-white/[0.08] p-6 flex-1 flex flex-col justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                {isKu ? 'ڕەوشا ئامیرا تە' : 'Your device setup'}
              </h2>

              <div className="mt-4 divide-y divide-white/[0.06] text-sm">
                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[#9AA0AC]">
                    {isKu ? 'فلاشا کامیرایێ (LED)' : 'Camera LED torch'}
                  </span>
                  <span className="font-medium text-white whitespace-nowrap">
                    {!isReady
                      ? isKu
                        ? 'نەچالاککری'
                        : 'Not enabled'
                      : torchSupported
                        ? isKu
                          ? 'پشتگیری دکەت'
                          : 'Supported'
                        : isKu
                          ? 'شاشەیا فول ڕۆناهی'
                          : 'Screen fallback'}
                  </span>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[#9AA0AC]">
                    {isKu ? 'نەڤەمریانا شاشەیێ' : 'Screen wake lock'}
                  </span>
                  <span className="font-medium text-white whitespace-nowrap">
                    {wakeLockActive
                      ? isKu
                        ? 'چالاکە'
                        : 'Active'
                      : isKu
                        ? 'نەچالاکە'
                        : 'Inactive'}
                  </span>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <span className="text-[#9AA0AC]">
                    {isKu ? 'دەنگێ ژماردنا پاشڤە (٣-٢-١)' : 'Countdown beep (3-2-1)'}
                  </span>
                  <button
                    type="button"
                    onClick={onToggleSound}
                    className="min-h-[36px] px-3 rounded-lg bg-[#191C24] border border-white/[0.08] text-xs font-medium text-white flex items-center gap-1.5 hover:bg-[#232732]"
                  >
                    {soundEnabled ? (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{isKu ? 'هەلبوویە' : 'On'}</span>
                      </>
                    ) : (
                      <>
                        <VolumeX className="w-3.5 h-3.5 text-[#9AA0AC]" />
                        <span>{isKu ? 'بێ دەنگ' : 'Muted'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-white/[0.06] flex items-start gap-2.5 text-xs text-[#9AA0AC] leading-relaxed">
                <Sun className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <p>
                  {isKu
                    ? 'بۆ بهێزترین ڕۆناهی، ڕۆناهیا شاشەیا مۆبایلا خۆ ل سەر ١٠٠٪ بدانە. ل سەر Android Chrome فلاشا کامیرایێ و شاشە پێکڤە هەلدبن، و ل سەر iPhone شاشە دێ ب تەمامی ب ڕەنگێ سور و سپی یێ فول ڕۆناهی بیت.'
                    : 'Turn your phone brightness up to 100% for maximum glow. Android Chrome drives both the rear camera LED and full-screen light; iOS Safari uses maximum-brightness red and white screen light.'}
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={onOpenShare}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#191C24] hover:bg-[#222631] border border-white/[0.08] text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors"
              >
                <QrCode className="w-4 h-4" />
                <span className="whitespace-nowrap">
                  {isKu ? 'پارڤەکرن و QR' : 'Share QR'}
                </span>
              </button>
              <button
                type="button"
                onClick={onGoToAdmin}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#EF233C]/12 hover:bg-[#EF233C]/20 border border-[#EF233C]/30 text-xs font-semibold text-[#FF6B7D] flex items-center justify-center gap-2 transition-colors"
              >
                <span className="whitespace-nowrap">
                  {isKu ? 'پەنێلا ئەدمینی' : 'Admin Console'}
                </span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
