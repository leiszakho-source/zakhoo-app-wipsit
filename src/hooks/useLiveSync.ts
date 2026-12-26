import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientMessage,
  PresenceStats,
  ServerMessage,
  ServerShowState,
} from '../types.ts';

const INITIAL_STATE: ServerShowState = {
  active: false,
  mode: 'off',
  torchEnabled: true,
  speedMs: 400,
  startedAt: null,
  endsAt: null,
  message: '',
  schedule: null,
  revision: 0,
  history: [],
};

const INITIAL_PRESENCE: PresenceStats = {
  onlineCount: 0,
  readyCount: 0,
  torchCapableCount: 0,
};

export function useLiveSync() {
  const [showState, setShowState] = useState<ServerShowState>(INITIAL_STATE);
  const [presence, setPresence] = useState<PresenceStats>(INITIAL_PRESENCE);
  const [connected, setConnected] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [rttMs, setRttMs] = useState<number | null>(null);

  const offsetRef = useRef(0);
  const bestRttRef = useRef(Infinity);
  const wsRef = useRef<WebSocket | null>(null);
  const latestPresenceRef = useRef<{ ready: boolean; torchCapable: boolean }>({
    ready: false,
    torchCapable: false,
  });

  const applyOffsetSample = useCallback((clientSentAt: number, serverTime: number, clientReceivedAt: number) => {
    const rtt = clientReceivedAt - clientSentAt;
    if (rtt < 0 || rtt > 5000) return;
    const sampleOffset = serverTime - (clientSentAt + rtt / 2);

    // Favor lower RTT samples for tight millisecond accuracy across devices
    if (rtt <= bestRttRef.current * 1.35 || bestRttRef.current === Infinity) {
      const nextOffset =
        bestRttRef.current === Infinity ? sampleOffset : offsetRef.current * 0.4 + sampleOffset * 0.6;
      offsetRef.current = Math.round(nextOffset);
      bestRttRef.current = Math.min(bestRttRef.current, rtt);
      setClockOffsetMs(offsetRef.current);
      setRttMs(Math.round(rtt));
    }
  }, []);

  const getServerNow = useCallback(() => {
    return Date.now() + offsetRef.current;
  }, []);

  const sendPresence = useCallback((ready: boolean, torchCapable: boolean) => {
    latestPresenceRef.current = { ready, torchCapable };
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const msg: ClientMessage = {
        type: 'presence:update',
        ready,
        torchCapable,
      };
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const syncClockHttp = useCallback(async () => {
    for (let i = 0; i < 3; i++) {
      try {
        const t0 = Date.now();
        const res = await fetch('/api/time', { cache: 'no-store' });
        const t1 = Date.now();
        if (!res.ok) break;
        const data = (await res.json()) as { serverTime: number };
        applyOffsetSample(t0, data.serverTime, t1);
      } catch {
        break;
      }
      await new Promise((r) => setTimeout(r, 120));
    }
  }, [applyOffsetSample]);

  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let retryDelay = 600;

    // Seed initial state via HTTP in case WebSocket takes a moment
    void (async () => {
      try {
        const res = await fetch('/api/state', { cache: 'no-store' });
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          state: ServerShowState;
          presence: PresenceStats;
          serverTime: number;
        };
        setShowState((prev) => (data.state.revision >= prev.revision ? data.state : prev));
        setPresence(data.presence);
        void syncClockHttp();
      } catch {
        // Will recover via WebSocket
      }
    })();

    const connect = () => {
      if (!active) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.addEventListener('open', () => {
        if (!active) return;
        setConnected(true);
        retryDelay = 600;

        // Re-announce local readiness after reconnect
        const p = latestPresenceRef.current;
        ws.send(
          JSON.stringify({
            type: 'presence:update',
            ready: p.ready,
            torchCapable: p.torchCapable,
          } satisfies ClientMessage)
        );

        // Immediately send a ping sample
        ws.send(JSON.stringify({ type: 'ping', clientSentAt: Date.now() } satisfies ClientMessage));
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({ type: 'ping', clientSentAt: Date.now() } satisfies ClientMessage)
            );
          }
        }, 12000);
      });

      ws.addEventListener('message', (event) => {
        if (!active) return;
        try {
          const msg = JSON.parse(String(event.data)) as ServerMessage;
          if (msg.type === 'init') {
            setShowState((prev) => (msg.state.revision >= prev.revision ? msg.state : prev));
            setPresence(msg.presence);
            applyOffsetSample(Date.now() - 20, msg.serverTime, Date.now());
          } else if (msg.type === 'state:updated') {
            setShowState((prev) => (msg.state.revision >= prev.revision ? msg.state : prev));
          } else if (msg.type === 'presence:updated') {
            setPresence(msg.presence);
          } else if (msg.type === 'pong') {
            applyOffsetSample(msg.clientSentAt, msg.serverTime, Date.now());
          }
        } catch {
          // Ignore invalid payloads
        }
      });

      const handleClose = () => {
        if (!active) return;
        setConnected(false);
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        reconnectTimer = setTimeout(connect, retryDelay);
        retryDelay = Math.min(5000, Math.round(retryDelay * 1.5));
      };

      ws.addEventListener('close', handleClose);
      ws.addEventListener('error', () => {
        ws.close();
      });
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [applyOffsetSample, syncClockHttp]);

  return {
    showState,
    setShowState,
    presence,
    connected,
    clockOffsetMs,
    rttMs,
    getServerNow,
    sendPresence,
    syncClockHttp,
  };
}
