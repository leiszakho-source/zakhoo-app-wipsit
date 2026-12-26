import { useEffect, useState, type FormEvent } from 'react';
import {
  CalendarClock,
  Check,
  Flashlight,
  Lock,
  LogOut,
  Play,
  QrCode,
  ShieldCheck,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  ActiveLightMode,
  AdminStatusResponse,
  PresenceStats,
  ServerShowState,
} from '../types.ts';
import {
  formatDateTimeReadable,
  getCountdownParts,
  getModeLabel,
  LIGHT_MODES,
  pad2,
  toLocalDateInputValue,
  type Locale,
} from '../lib/i18n.ts';
import { ModeSwatch } from './ModeSwatch.tsx';

interface AdminConsoleProps {
  showState: ServerShowState;
  setShowState: (s: ServerShowState) => void;
  presence: PresenceStats;
  getServerNow: () => number;
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  onOpenShare: () => void;
  onRunLocalTest: (mode: ActiveLightMode, speedMs: number, torchEnabled: boolean) => void;
  locale: Locale;
}

const SPEED_PRESETS = [
  { labelKu: 'گەلەک لەز', labelEn: 'Rapid', value: 120 },
  { labelKu: 'لەز', labelEn: 'Fast', value: 250 },
  { labelKu: 'ئاسایی', labelEn: 'Normal', value: 450 },
  { labelKu: 'هێدی', labelEn: 'Slow', value: 900 },
];

const DURATION_PRESETS = [
  { labelKu: '١٠ چرکە', labelEn: '10s', value: 10 },
  { labelKu: '٣٠ چرکە', labelEn: '30s', value: 30 },
  { labelKu: '١ خولەک', labelEn: '1m', value: 60 },
  { labelKu: '٥ خولەک', labelEn: '5m', value: 300 },
  { labelKu: 'هەتا ڕاوەستاندنێ', labelEn: 'Manual stop', value: 0 },
];

export function AdminConsole({
  showState,
  setShowState,
  presence,
  getServerNow,
  adminToken,
  onSetAdminToken,
  onOpenShare,
  onRunLocalTest,
  locale,
}: AdminConsoleProps) {
  const isKu = locale === 'ku';

  const [status, setStatus] = useState<AdminStatusResponse | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Light control state
  const [selectedMode, setSelectedMode] = useState<ActiveLightMode>('alternate');
  const [torchEnabled, setTorchEnabled] = useState(true);
  const [speedMs, setSpeedMs] = useState(450);
  const [durationSec, setDurationSec] = useState(60);
  const [message, setMessage] = useState('');

  // Exact Date / Hour / Minute / Second scheduler inputs
  const initFuture = getServerNow() + 60_000;
  const initDate = new Date(initFuture);
  const [schedDate, setSchedDate] = useState(() => toLocalDateInputValue(initFuture));
  const [schedHour, setSchedHour] = useState(() => pad2(initDate.getHours()));
  const [schedMinute, setSchedMinute] = useState(() => pad2(initDate.getMinutes()));
  const [schedSecond, setSchedSecond] = useState(() => pad2(initDate.getSeconds()));

  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState(() => getServerNow());

  useEffect(() => {
    const t = setInterval(() => setNowMs(getServerNow()), 250);
    return () => clearInterval(t);
  }, [getServerNow]);

  const fetchAdminStatus = async (tokenToCheck: string | null) => {
    try {
      const headers: HeadersInit = tokenToCheck
        ? { Authorization: `Bearer ${tokenToCheck}` }
        : {};
      const res = await fetch('/api/admin/status', { headers, cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as AdminStatusResponse;
      setStatus(data);
      if (tokenToCheck && !data.authenticated) {
        onSetAdminToken(null);
      }
    } catch {
      // Ignore transient network errors
    }
  };

  useEffect(() => {
    void fetchAdminStatus(adminToken);
  }, [adminToken]);

  const flashFeedback = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const handleSetup = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const trimmed = passcodeInput.trim();
    if (trimmed.length < 4) {
      setAuthError(
        isKu
          ? 'پاسپۆرد پێدڤییە هەرە کێم ٤ ژمارە یان پیت بن.'
          : 'Passcode must be at least 4 characters.'
      );
      return;
    }
    if (trimmed !== confirmPasscode.trim()) {
      setAuthError(
        isKu ? 'هەردوو پاسپۆرد وەک ئێک نینن!' : 'Passcodes do not match.'
      );
      return;
    }

    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error ?? (isKu ? 'خەلەتی چێبوو' : 'Setup failed'));
        return;
      }
      onSetAdminToken(data.token);
      setPasscodeInput('');
      setConfirmPasscode('');
      setStatus({ configured: true, needsSetup: false, authenticated: true });
    } catch {
      setAuthError(isKu ? 'پەیوەندی دگەل سێرڤەری نەهاتە کرن.' : 'Connection error.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = (await res.json()) as {
        token?: string;
        error?: string;
        needsSetup?: boolean;
      };
      if (data.needsSetup) {
        setStatus({ configured: false, needsSetup: true, authenticated: false });
        return;
      }
      if (!res.ok || !data.token) {
        setAuthError(data.error ?? (isKu ? 'پاسپۆرد شاشە' : 'Invalid passcode'));
        return;
      }
      onSetAdminToken(data.token);
      setPasscodeInput('');
      setStatus({ configured: true, needsSetup: false, authenticated: true });
    } catch {
      setAuthError(isKu ? 'پەیوەندی دگەل سێرڤەری نەهاتە کرن.' : 'Connection error.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    onSetAdminToken(null);
    setStatus((prev) => (prev ? { ...prev, authenticated: false } : null));
  };

  const applyQuickOffset = (offsetSec: number) => {
    const target = new Date(getServerNow() + offsetSec * 1000);
    setSchedDate(toLocalDateInputValue(target.getTime()));
    setSchedHour(pad2(target.getHours()));
    setSchedMinute(pad2(target.getMinutes()));
    setSchedSecond(pad2(target.getSeconds()));
  };

  const handleTriggerNow = async () => {
    if (!adminToken) return;
    setActionBusy(true);
    try {
      const res = await fetch('/api/admin/trigger', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          mode: selectedMode,
          torchEnabled,
          speedMs,
          durationSec,
          message,
        }),
      });
      const data = (await res.json()) as { state?: ServerShowState; error?: string };
      if (!res.ok) {
        if (res.status === 401) onSetAdminToken(null);
        flashFeedback('err', data.error ?? 'Error');
        return;
      }
      if (data.state) setShowState(data.state);
      flashFeedback(
        'ok',
        isKu
          ? `هاتە هەلکرن ل سەر هەمو ${presence.onlineCount} ئامیرێن ئۆنلاین!`
          : `Broadcast started for ${presence.onlineCount} connected devices!`
      );
    } catch {
      flashFeedback('err', isKu ? 'خەلەتی د پەیوەندیێ دا چێبوو.' : 'Network error.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleStopNow = async () => {
    if (!adminToken) return;
    setActionBusy(true);
    try {
      const res = await fetch('/api/admin/stop', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ clearSchedule: false }),
      });
      const data = (await res.json()) as { state?: ServerShowState; error?: string };
      if (!res.ok) {
        if (res.status === 401) onSetAdminToken(null);
        flashFeedback('err', data.error ?? 'Error');
        return;
      }
      if (data.state) setShowState(data.state);
      flashFeedback('ok', isKu ? 'فلاش و ڕۆناهی ل سەر هەمو ئامیران هاتە ڤەمراندن.' : 'Light show stopped.');
    } catch {
      flashFeedback('err', isKu ? 'خەلەتی د پەیوەندیێ دا چێبوو.' : 'Network error.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSetSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;

    const h = Number(schedHour);
    const m = Number(schedMinute);
    const s = Number(schedSecond);
    if (
      !schedDate ||
      !Number.isInteger(h) ||
      h < 0 ||
      h > 23 ||
      !Number.isInteger(m) ||
      m < 0 ||
      m > 59 ||
      !Number.isInteger(s) ||
      s < 0 ||
      s > 59
    ) {
      flashFeedback(
        'err',
        isKu ? 'تکایە بەروار، دەمژمێر، خولەک و چرکە ب دروستی بنڤیسە.' : 'Enter valid date, hour, minute, and second.'
      );
      return;
    }

    const [year, month, day] = schedDate.split('-').map(Number);
    const localDate = new Date(year, month - 1, day, h, m, s, 0);
    const targetTimestamp = localDate.getTime();

    if (targetTimestamp <= getServerNow() + 1500) {
      flashFeedback(
        'err',
        isKu
          ? 'دەمێ دیارکری پێدڤییە ل پاشەرۆژێ بیت (هەرە کێم ٢ چرکە ژ نوکە پاشتر).'
          : 'Selected timestamp must be in the future.'
      );
      return;
    }

    setActionBusy(true);
    try {
      const res = await fetch('/api/admin/schedule', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          targetTimestamp,
          mode: selectedMode,
          torchEnabled,
          speedMs,
          durationSec,
          message,
        }),
      });
      const data = (await res.json()) as { state?: ServerShowState; error?: string };
      if (!res.ok) {
        if (res.status === 401) onSetAdminToken(null);
        flashFeedback('err', data.error ?? 'Error');
        return;
      }
      if (data.state) setShowState(data.state);
      flashFeedback(
        'ok',
        isKu
          ? `دەم هاتە تۆمارکرن: ${formatDateTimeReadable(targetTimestamp, locale)}`
          : `Scheduled for ${formatDateTimeReadable(targetTimestamp, locale)}`
      );
    } catch {
      flashFeedback('err', isKu ? 'خەلەتی د پەیوەندیێ دا چێبوو.' : 'Network error.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancelSchedule = async () => {
    if (!adminToken) return;
    setActionBusy(true);
    try {
      const res = await fetch('/api/admin/schedule', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as { state?: ServerShowState; error?: string };
      if (!res.ok) {
        if (res.status === 401) onSetAdminToken(null);
        flashFeedback('err', data.error ?? 'Error');
        return;
      }
      if (data.state) setShowState(data.state);
      flashFeedback('ok', isKu ? 'دەمێ دیارکری هاتە هەلوەشاندن.' : 'Schedule cancelled.');
    } catch {
      flashFeedback('err', isKu ? 'خەلەتی چێبوو.' : 'Network error.');
    } finally {
      setActionBusy(false);
    }
  };

  // --- Unauthenticated View: Setup or Login ---
  if (!adminToken || (status && !status.authenticated)) {
    const needsSetup = status?.needsSetup ?? false;

    return (
      <div className="w-full max-w-md mx-auto px-4 py-12 sm:py-16">
        <div className="bg-[#12141A] rounded-3xl border border-white/[0.08] p-7 sm:p-8">
          <div className="w-12 h-12 rounded-2xl bg-[#EF233C]/15 border border-[#EF233C]/30 flex items-center justify-center mb-5">
            {needsSetup ? (
              <ShieldCheck className="w-6 h-6 text-[#FF5A6E]" />
            ) : (
              <Lock className="w-6 h-6 text-[#FF5A6E]" />
            )}
          </div>

          <h1 className="font-display text-2xl font-extrabold text-white">
            {needsSetup
              ? isKu
                ? 'دانانا پاسپۆردێ ئەدمینی'
                : 'Set up admin passcode'
              : isKu
                ? 'چوونەژوورێ بۆ ئەدمینی'
                : 'Admin sign in'}
          </h1>
          <p className="mt-2 text-sm text-[#9AA0AC] leading-relaxed">
            {needsSetup
              ? isKu
                ? 'جاران یا ئێکێ یە پاسپۆردێ تایبەت یێ ئەدمینی تۆمار بکە دا تەنێ تو بشێی فلاش و ڕۆناهیا هەمو ئامیران کۆنترۆل بکەی.'
                : 'Create your admin passcode once so only you can control connected devices.'
              : isKu
                ? 'پاسپۆردێ ئەدمینی بنڤیسە بۆ کۆنترۆلکرنا فلاشا هەمو ئامیرێن ئۆنلاین و دیارکرنا دەمێ.'
                : 'Enter the admin passcode to broadcast live lights or schedule an exact time.'}
          </p>

          <form onSubmit={needsSetup ? handleSetup : handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#D5D8DF] mb-2">
                {isKu ? 'پاسپۆرد' : 'Passcode'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="••••••"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#090A0D] border border-white/[0.12] text-white font-mono-tabular tracking-widest focus:outline-none focus:border-[#EF233C]"
                required
              />
            </div>

            {needsSetup && (
              <div>
                <label className="block text-xs font-medium text-[#D5D8DF] mb-2">
                  {isKu ? 'دووبارەکرنا پاسپۆردی' : 'Confirm passcode'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="••••••"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#090A0D] border border-white/[0.12] text-white font-mono-tabular tracking-widest focus:outline-none focus:border-[#EF233C]"
                  required
                />
              </div>
            )}

            {authError && (
              <p className="text-xs text-[#FF6B7D] font-medium">{authError}</p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full min-h-[48px] rounded-xl bg-[#EF233C] hover:bg-[#FF3049] disabled:opacity-60 text-white font-bold text-sm transition-colors active:scale-[0.98]"
            >
              {authLoading
                ? isKu
                  ? 'چاڤەڕێ بە…'
                  : 'Verifying…'
                : needsSetup
                  ? isKu
                    ? 'تۆمارکرن و چوونەژوور'
                    : 'Save passcode & enter'
                  : isKu
                    ? 'چوونەژوور'
                    : 'Unlock console'}
            </button>
          </form>

          <p className="mt-5 text-[11px] text-[#9AA0AC] leading-relaxed">
            {isKu
              ? 'پاسپۆرد ب شێوەیەکێ پاراستی ل سەر سێرڤەری دهێتە پشتڕاستکرن و قەت ل سەر شاشەیا بەژداربوویان دیار نابیت.'
              : 'Your passcode is verified server-side only and never exposed to audience devices.'}
          </p>
        </div>
      </div>
    );
  }

  // --- Authenticated Admin Broadcast Console ---
  const activeSchedule = showState.schedule;
  const schedCountdown = activeSchedule
    ? getCountdownParts(activeSchedule.targetTimestamp, nowMs)
    : null;

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
            {isKu ? 'پەنێلا کۆنترۆلا ئەدمینی' : 'Admin Broadcast Console'}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#9AA0AC] tabular-nums">
            <span>
              {isKu ? `${presence.onlineCount} ئۆنلاین` : `${presence.onlineCount} online`}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isKu ? `${presence.readyCount} ئامادە` : `${presence.readyCount} ready`}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isKu
                ? `${presence.torchCapableCount} پشتگیریا LED`
                : `${presence.torchCapableCount} LED capable`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenShare}
            className="min-h-[44px] px-4 rounded-xl bg-[#191C24] hover:bg-[#222631] border border-white/[0.08] text-xs font-semibold text-white flex items-center gap-2"
          >
            <QrCode className="w-4 h-4" />
            <span className="whitespace-nowrap">{isKu ? 'QR کۆد' : 'QR Code'}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[44px] px-4 rounded-xl bg-[#191C24] hover:bg-[#222631] border border-white/[0.08] text-xs font-semibold text-[#D5D8DF] flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span className="whitespace-nowrap">{isKu ? 'دەرکەفتن' : 'Lock'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`mt-5 px-4 py-3 rounded-xl text-sm font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-200'
              : 'bg-[#EF233C]/12 border-[#EF233C]/40 text-[#FF8A98]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left / Main Control Column */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1. Light Pattern Picker */}
          <section className="bg-[#12141A] rounded-3xl border border-white/[0.08] p-6">
            <h2 className="text-sm font-bold text-white">
              {isKu ? '١. ڕەنگ و جۆرێ ڕۆناهیێ هەلبژێرە' : '1. Choose light color & pattern'}
            </h2>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {LIGHT_MODES.map((m) => {
                const active = selectedMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMode(m.id)}
                    className={`min-h-[60px] p-3 rounded-2xl border flex items-center gap-3 text-start transition-colors ${
                      active
                        ? 'bg-white/[0.08] border-[#EF233C] text-white'
                        : 'bg-[#090A0D] border-white/[0.07] text-[#D5D8DF] hover:border-white/20'
                    }`}
                  >
                    <ModeSwatch swatch={m.swatch} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">
                        {isKu ? m.labelKu : m.labelEn}
                      </div>
                      <div className="text-[11px] text-[#9AA0AC] truncate">
                        {isKu ? m.descKu : m.descEn}
                      </div>
                    </div>
                    {active && <Check className="w-4 h-4 text-[#EF233C] shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Hardware Torch, Speed, Duration, Message */}
            <div className="mt-6 pt-6 border-t border-white/[0.06] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-white">
                    {isKu ? 'فلاشا کامیرایێ (LED)' : 'Hardware camera LED torch'}
                  </div>
                  <div className="text-xs text-[#9AA0AC]">
                    {isKu
                      ? 'دگەل شاشەیێ فلاشا پشتا مۆبایلان ژی هەلکە'
                      : 'Turn on rear LED flash alongside screen glow'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTorchEnabled((prev) => !prev)}
                  className={`min-h-[44px] px-4 rounded-xl text-xs font-bold border flex items-center gap-2 transition-colors ${
                    torchEnabled
                      ? 'bg-[#EF233C] border-[#EF233C] text-white'
                      : 'bg-[#090A0D] border-white/[0.12] text-[#9AA0AC]'
                  }`}
                >
                  <Flashlight className="w-4 h-4" />
                  <span>
                    {torchEnabled
                      ? isKu
                        ? 'چالاکە'
                        : 'Enabled'
                      : isKu
                        ? 'نەچالاکە'
                        : 'Off'}
                  </span>
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="text-[#D5D8DF] font-medium">
                    {isKu ? 'لەزا گوهۆڕینا ڕەنگان' : 'Flash / alternate speed'}
                  </span>
                  <span className="font-mono-tabular text-[#9AA0AC]">{speedMs}ms</span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {SPEED_PRESETS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => setSpeedMs(p.value)}
                      className={`min-h-[40px] rounded-xl text-xs font-medium border transition-colors ${
                        speedMs === p.value
                          ? 'bg-white text-[#090A0D] border-white'
                          : 'bg-[#090A0D] text-[#D5D8DF] border-white/[0.08] hover:border-white/25'
                      }`}
                    >
                      {isKu ? p.labelKu : p.labelEn}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs text-[#D5D8DF] font-medium mb-2">
                  {isKu ? 'ماوێ هەلبوونێ' : 'Auto-stop duration'}
                </div>
                <div className="flex flex-wrap gap-2">
                  {DURATION_PRESETS.map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => setDurationSec(d.value)}
                      className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium border transition-colors ${
                        durationSec === d.value
                          ? 'bg-white text-[#090A0D] border-white'
                          : 'bg-[#090A0D] text-[#D5D8DF] border-white/[0.08] hover:border-white/25'
                      }`}
                    >
                      {isKu ? d.labelKu : d.labelEn}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#D5D8DF] font-medium mb-2">
                  {isKu
                    ? 'ناما سەر شاشەیێ (دڵخواز)'
                    : 'Optional on-screen message'}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={
                    isKu
                      ? 'بۆ نموونە: هەمو پێکڤە بژیت کوردستان'
                      : 'e.g. Everyone hands up!'
                  }
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#090A0D] border border-white/[0.12] text-sm text-white placeholder:text-[#666C7A] focus:outline-none focus:border-[#EF233C]"
                />
              </div>
            </div>

            {/* Instant Live Trigger Buttons */}
            <div className="mt-6 pt-6 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleTriggerNow}
                className="min-h-[52px] px-5 rounded-xl bg-[#EF233C] hover:bg-[#FF3049] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span className="whitespace-nowrap">
                  {isKu ? 'هەلکرنا ئێکسەر بۆ هەمیا' : 'Start live for everyone'}
                </span>
              </button>

              <button
                type="button"
                disabled={actionBusy || !showState.active}
                onClick={handleStopNow}
                className="min-h-[52px] px-5 rounded-xl bg-[#191C24] hover:bg-[#232732] disabled:opacity-40 border border-white/[0.1] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
              >
                <Square className="w-4 h-4 fill-current shrink-0" />
                <span className="whitespace-nowrap">
                  {isKu ? 'ڤەمراندن بۆ هەمیا' : 'Stop all lights'}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onRunLocalTest(selectedMode, speedMs, torchEnabled)}
              className="mt-3 w-full min-h-[42px] rounded-xl bg-transparent hover:bg-white/[0.04] border border-white/[0.08] text-xs font-medium text-[#D5D8DF]"
            >
              {isKu
                ? 'پێشبینین و تاقیکرن تەنێ ل سەر مۆبایلا من (٣ چرکە)'
                : 'Preview on my phone only (3 seconds)'}
            </button>
          </section>
        </div>

        {/* Right Column: Exact Date/Hour/Minute/Second Scheduler & History */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-[#12141A] rounded-3xl border border-white/[0.08] p-6">
            <div className="flex items-center gap-2.5">
              <CalendarClock className="w-5 h-5 text-[#EF233C] shrink-0" />
              <h2 className="text-sm font-bold text-white">
                {isKu
                  ? '٢. دیارکرنا بەروار، دەمژمێر، خولەک و چرکە'
                  : '2. Schedule exact date & second'}
              </h2>
            </div>
            <p className="mt-2 text-xs text-[#9AA0AC] leading-relaxed">
              {isKu
                ? 'دەمەکی دیار بکە، هەمو ئامیرێن ئۆنلاین دێ د هەمان چرکە دا فلاشا مۆبایلێ و ڕۆناهیا شاشەیێ هەلکەن.'
                : 'Every connected phone automatically triggers at the exact scheduled second.'}
            </p>

            {/* Active Schedule Box */}
            {activeSchedule && schedCountdown && (
              <div className="mt-4 p-4 rounded-2xl bg-[#EF233C]/10 border border-[#EF233C]/35">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#FF8A98]">
                      {isKu ? 'دەمێ چالاک یێ چاڤەڕێکری' : 'Active scheduled trigger'}
                    </div>
                    <div className="mt-1 font-mono-tabular text-xl font-bold text-white" dir="ltr">
                      {pad2(schedCountdown.days)}d : {pad2(schedCountdown.hours)}h :{' '}
                      {pad2(schedCountdown.minutes)}m : {pad2(schedCountdown.seconds)}s
                    </div>
                    <div className="mt-1 text-[11px] text-[#D5D8DF]">
                      {formatDateTimeReadable(activeSchedule.targetTimestamp, locale)} ·{' '}
                      {getModeLabel(activeSchedule.mode, locale)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelSchedule}
                    disabled={actionBusy}
                    aria-label={isKu ? 'هەلوەشاندنا دەمێ' : 'Cancel schedule'}
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-black/30 hover:bg-black/50 text-white flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleSetSchedule} className="mt-5 space-y-4">
              {/* Quick Test Presets */}
              <div className="flex flex-wrap gap-2">
                {[
                  { label: '+10s', sec: 10 },
                  { label: '+30s', sec: 30 },
                  { label: '+1m', sec: 60 },
                  { label: '+5m', sec: 300 },
                ].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => applyQuickOffset(q.sec)}
                    className="min-h-[36px] px-3 rounded-lg bg-[#090A0D] hover:bg-[#191C24] border border-white/[0.1] text-xs font-mono-tabular text-[#D5D8DF]"
                  >
                    {q.label}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs text-[#D5D8DF] font-medium mb-1.5">
                  {isKu ? 'بەروار (ڕۆژ / مەهـ / سال)' : 'Date'}
                </label>
                <input
                  type="date"
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#090A0D] border border-white/[0.12] text-sm font-mono-tabular text-white focus:outline-none focus:border-[#EF233C]"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5" dir="ltr">
                <div>
                  <label className="block text-xs text-[#D5D8DF] font-medium mb-1.5 text-center">
                    {isKu ? 'دەمژمێر' : 'Hour'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={schedHour}
                    onChange={(e) => setSchedHour(e.target.value)}
                    className="w-full min-h-[46px] px-2 rounded-xl bg-[#090A0D] border border-white/[0.12] text-center font-mono-tabular text-lg font-bold text-white focus:outline-none focus:border-[#EF233C]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#D5D8DF] font-medium mb-1.5 text-center">
                    {isKu ? 'خولەک' : 'Min'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={schedMinute}
                    onChange={(e) => setSchedMinute(e.target.value)}
                    className="w-full min-h-[46px] px-2 rounded-xl bg-[#090A0D] border border-white/[0.12] text-center font-mono-tabular text-lg font-bold text-white focus:outline-none focus:border-[#EF233C]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#D5D8DF] font-medium mb-1.5 text-center">
                    {isKu ? 'چرکە' : 'Sec'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={schedSecond}
                    onChange={(e) => setSchedSecond(e.target.value)}
                    className="w-full min-h-[46px] px-2 rounded-xl bg-[#090A0D] border border-white/[0.12] text-center font-mono-tabular text-lg font-bold text-white focus:outline-none focus:border-[#EF233C]"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={actionBusy}
                className="w-full min-h-[48px] rounded-xl bg-white text-[#090A0D] hover:bg-neutral-200 disabled:opacity-60 font-bold text-sm transition-colors active:scale-[0.98]"
              >
                {isKu ? 'تۆمارکرنا دەمێ بۆ هەمیا' : 'Schedule for everyone'}
              </button>
            </form>
          </section>

          {/* History Log */}
          <section className="bg-[#12141A] rounded-3xl border border-white/[0.08] p-6">
            <h2 className="text-sm font-bold text-white">
              {isKu ? 'تۆمارا چالاکیان' : 'Recent events'}
            </h2>
            {showState.history.length === 0 ? (
              <p className="mt-3 text-xs text-[#9AA0AC]">
                {isKu
                  ? 'هێشتا هیچ فەرمانەک نەهاتییە ناردن.'
                  : 'No triggers recorded yet.'}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-white/[0.06] text-xs max-h-56 overflow-y-auto">
                {showState.history.slice(0, 8).map((entry) => (
                  <li
                    key={entry.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-white">
                        {entry.type === 'trigger'
                          ? isKu
                            ? 'هەلکرنا ئێکسەر'
                            : 'Live trigger'
                          : entry.type === 'schedule'
                            ? isKu
                              ? 'دەم هاتە دانان'
                              : 'Scheduled'
                            : entry.type === 'complete'
                              ? isKu
                                ? 'ب دوماهیک هات'
                                : 'Completed'
                              : isKu
                                ? 'ڤەمراندن'
                                : 'Stopped'}
                      </span>
                      <span className="mx-1.5 text-[#666C7A]">·</span>
                      <span className="text-[#9AA0AC]">
                        {getModeLabel(entry.mode, locale)}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-[#9AA0AC] shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                        hour12: false,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
