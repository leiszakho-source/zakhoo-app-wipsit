export type LightMode =
  | 'off'
  | 'white'
  | 'red'
  | 'alternate'
  | 'strobe_white'
  | 'strobe_red'
  | 'pulse_rw'
  | 'sos';

export type ActiveLightMode = Exclude<LightMode, 'off'>;

export interface ScheduleConfig {
  id: string;
  targetTimestamp: number; // Unix ms (server time)
  mode: ActiveLightMode;
  torchEnabled: boolean;
  speedMs: number; // Interval for alternating / strobe modes (80 - 2000ms)
  durationSec: number; // 0 = stay on until stopped
  message: string;
  createdAt: number;
}

export interface LiveEventEntry {
  id: string;
  type: 'trigger' | 'schedule' | 'stop' | 'complete';
  mode: LightMode;
  torchEnabled: boolean;
  message: string;
  timestamp: number;
}

export interface ServerShowState {
  active: boolean;
  mode: LightMode;
  torchEnabled: boolean;
  speedMs: number;
  startedAt: number | null; // Server timestamp when current show started
  endsAt: number | null; // Server timestamp when current show auto-stops (null = manual)
  message: string;
  schedule: ScheduleConfig | null;
  revision: number;
  history: LiveEventEntry[];
}

export interface PresenceStats {
  onlineCount: number;
  readyCount: number;
  torchCapableCount: number;
}

export type ServerMessage =
  | {
      type: 'init';
      state: ServerShowState;
      presence: PresenceStats;
      serverTime: number;
    }
  | {
      type: 'state:updated';
      state: ServerShowState;
      serverTime: number;
    }
  | {
      type: 'presence:updated';
      presence: PresenceStats;
    }
  | {
      type: 'pong';
      clientSentAt: number;
      serverTime: number;
    };

export type ClientMessage =
  | {
      type: 'presence:update';
      ready: boolean;
      torchCapable: boolean;
    }
  | {
      type: 'ping';
      clientSentAt: number;
    };

export interface AdminStatusResponse {
  configured: boolean;
  needsSetup: boolean;
  authenticated: boolean;
}
