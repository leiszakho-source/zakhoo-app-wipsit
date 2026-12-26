import { useCallback, useEffect, useRef, useState } from 'react';

type TorchTrackCapabilities = MediaTrackCapabilities & { torch?: boolean };
type TorchConstraintSet = MediaTrackConstraintSet & { torch?: boolean };

export interface TorchState {
  isReady: boolean;
  cameraActive: boolean;
  torchSupported: boolean;
  torchOn: boolean;
  wakeLockActive: boolean;
  permissionError: string | null;
  soundEnabled: boolean;
  isFullscreen: boolean;
}

export function useTorchAndWakeLock() {
  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastTorchValueRef = useRef<boolean | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const requestWakeLock = useCallback(async (): Promise<boolean> => {
    try {
      if ('wakeLock' in navigator && navigator.wakeLock) {
        if (wakeLockRef.current && !wakeLockRef.current.released) {
          setWakeLockActive(true);
          return true;
        }
        const sentinel = await navigator.wakeLock.request('screen');
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener('release', () => {
          setWakeLockActive(false);
        });
        return true;
      }
    } catch {
      // Wake lock denied or unsupported (e.g. low battery mode)
    }
    setWakeLockActive(false);
    return false;
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        await wakeLockRef.current.release();
      }
    } catch {
      // Ignore
    }
    wakeLockRef.current = null;
    setWakeLockActive(false);
  }, []);

  const setTorch = useCallback(async (on: boolean) => {
    const track = trackRef.current;
    if (!track || track.readyState !== 'live') {
      setTorchOn(false);
      lastTorchValueRef.current = false;
      return;
    }
    if (lastTorchValueRef.current === on) return;

    const capabilities = (track.getCapabilities?.() ?? {}) as TorchTrackCapabilities;
    if (!capabilities.torch) {
      setTorchOn(false);
      return;
    }

    try {
      const constraint: TorchConstraintSet = { torch: on };
      await track.applyConstraints({
        advanced: [constraint],
      });
      lastTorchValueRef.current = on;
      setTorchOn(on);
    } catch {
      // Some Android devices momentarily reject rapid applyConstraints calls
    }
  }, []);

  const armDevice = useCallback(async (): Promise<{
    ready: boolean;
    torchCapable: boolean;
  }> => {
    setPermissionError(null);
    let supported = false;
    let camOk = false;

    // 1. Keep screen awake while waiting for scheduled time
    await requestWakeLock();

    // 2. Request rear camera for hardware LED flashlight control
    if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
      try {
        if (!streamRef.current || !trackRef.current || trackRef.current.readyState !== 'live') {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 320 },
              height: { ideal: 240 },
            },
            audio: false,
          });
          streamRef.current = stream;
          const videoTrack = stream.getVideoTracks()[0] ?? null;
          trackRef.current = videoTrack;
          camOk = Boolean(videoTrack);

          if (videoTrack) {
            const caps = (videoTrack.getCapabilities?.() ?? {}) as TorchTrackCapabilities;
            supported = Boolean(caps.torch);
            videoTrack.addEventListener('ended', () => {
              setCameraActive(false);
              setTorchSupported(false);
              setTorchOn(false);
              lastTorchValueRef.current = null;
            });
          }
        } else {
          camOk = true;
          const caps = (trackRef.current.getCapabilities?.() ?? {}) as TorchTrackCapabilities;
          supported = Boolean(caps.torch);
        }
      } catch (err) {
        const message =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'ڕێگە ب کامیرایێ نەهاتە دان — شاشە دێ ب ڕەنگێ سور و سپی یێ فول کار کەت.'
            : 'فلاشا کامیرایێ ل سەر ڤێ ئامیرێ یان گەڕۆکێ نەبەردەستە — شاشە دێ ب ڕۆناهیا فول کار کەت.';
        setPermissionError(message);
      }
    } else {
      setPermissionError(
        'ئەڤ گەڕۆکە پشتگیریا فلاشا کامیرایێ ناکەت — شاشە دێ ب ڕۆناهیا فول یا سور و سپی کار کەت.'
      );
    }

    setCameraActive(camOk);
    setTorchSupported(supported);
    setIsReady(true);
    return { ready: true, torchCapable: supported };
  }, [requestWakeLock]);

  const disarmDevice = useCallback(async () => {
    await setTorch(false);
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    trackRef.current = null;
    lastTorchValueRef.current = null;
    await releaseWakeLock();
    setCameraActive(false);
    setTorchSupported(false);
    setTorchOn(false);
    setIsReady(false);
    setPermissionError(null);
  }, [releaseWakeLock, setTorch]);

  const playBeep = useCallback(
    (frequency = 880, durationSec = 0.09) => {
      if (!soundEnabled) return;
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = frequency;
        gain.gain.setValueAtTime(0.001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + durationSec + 0.02);
      } catch {
        // Ignore audio errors
      }
    },
    [soundEnabled]
  );

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) {
        try {
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
            void audioCtxRef.current.resume();
          }
        } catch {
          // Ignore
        }
      }
      return next;
    });
  }, []);

  const enterFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // iOS Safari may block programmatic fullscreen without gesture
    }
  }, []);

  const exitFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore
    }
  }, []);

  // Re-acquire WakeLock when returning to tab
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && isReady) {
        void requestWakeLock();
      }
    };
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [isReady, requestWakeLock]);

  // Clean up camera tracks and wake lock on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        void wakeLockRef.current.release();
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  return {
    isReady,
    cameraActive,
    torchSupported,
    torchOn,
    wakeLockActive,
    permissionError,
    soundEnabled,
    isFullscreen,
    armDevice,
    disarmDevice,
    setTorch,
    playBeep,
    toggleSound,
    enterFullscreen,
    exitFullscreen,
  };
}
