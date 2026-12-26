import type { ActiveLightMode, LightMode } from '../types.ts';

export type Locale = 'ku' | 'en';

export interface ModeMeta {
  id: ActiveLightMode;
  labelKu: string;
  labelEn: string;
  descKu: string;
  descEn: string;
  swatch: 'white' | 'red' | 'rw' | 'strobe_w' | 'strobe_r' | 'pulse' | 'sos';
}

export const LIGHT_MODES: ModeMeta[] = [
  {
    id: 'alternate',
    labelKu: 'سور و سپی',
    labelEn: 'Red & White',
    descKu: 'دگەل ئێک د ناڤبەرا سور و سپی دا دگوهۆریت',
    descEn: 'Alternates between pure red and white in sync',
    swatch: 'rw',
  },
  {
    id: 'white',
    labelKu: 'سپی یێ فول',
    labelEn: 'Pure White',
    descKu: 'ڕۆناهیا شاشەیێ ب تەمامی سپی یا بهێز',
    descEn: 'Full-intensity solid white screen',
    swatch: 'white',
  },
  {
    id: 'red',
    labelKu: 'سورێ فول',
    labelEn: 'Pure Red',
    descKu: 'ڕۆناهیا شاشەیێ ب تەمامی سور یا بهێز',
    descEn: 'Full-intensity vivid red screen',
    swatch: 'red',
  },
  {
    id: 'strobe_white',
    labelKu: 'فلاشا سپی',
    labelEn: 'White Strobe',
    descKu: 'سپی و تاریک ب لەز و ب ئێک دەم',
    descEn: 'Synchronized white strobe flash',
    swatch: 'strobe_w',
  },
  {
    id: 'strobe_red',
    labelKu: 'فلاشا سور',
    labelEn: 'Red Strobe',
    descKu: 'سور و تاریک ب لەز و ب ئێک دەم',
    descEn: 'Synchronized red strobe flash',
    swatch: 'strobe_r',
  },
  {
    id: 'pulse_rw',
    labelKu: 'لەرینەڤا نەرم',
    labelEn: 'Pulse Wave',
    descKu: 'هەلبوون و ڤەمریانا نەرم یا سور و سپی',
    descEn: 'Smooth breathing pulse across red and white',
    swatch: 'pulse',
  },
  {
    id: 'sos',
    labelKu: 'نیشانا SOS',
    labelEn: 'SOS Signal',
    descKu: 'سێ کورت · سێ درێژ · سێ کورت ب فلاشێ',
    descEn: 'Classic synchronized SOS flash rhythm',
    swatch: 'sos',
  },
];

export function getModeLabel(mode: LightMode, locale: Locale): string {
  if (mode === 'off') return locale === 'ku' ? 'ڤەمری' : 'Off';
  const found = LIGHT_MODES.find((m) => m.id === mode);
  if (!found) return mode;
  return locale === 'ku' ? found.labelKu : found.labelEn;
}

export function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  tenths: number;
  totalMs: number;
}

export function getCountdownParts(targetMs: number, nowMs: number): CountdownParts {
  const totalMs = Math.max(0, targetMs - nowMs);
  const days = Math.floor(totalMs / 86_400_000);
  const hours = Math.floor((totalMs % 86_400_000) / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMs % 60_000) / 1000);
  const tenths = Math.floor((totalMs % 1000) / 100);
  return { days, hours, minutes, seconds, tenths, totalMs };
}

export function formatClockTime(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function formatDateTimeReadable(timestampMs: number, locale: Locale): string {
  const d = new Date(timestampMs);
  const datePart = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const timePart = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  return locale === 'ku' ? `${datePart} · دەمژمێر ${timePart}` : `${datePart} · ${timePart}`;
}

export function toLocalDateInputValue(timestampMs: number): string {
  const d = new Date(timestampMs);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Computes the deterministic visual light frame for any timestamp
 * so every connected phone flashes identically to the millisecond.
 */
export interface ComputedLightFrame {
  background: string;
  torchOn: boolean;
  labelColor: string;
}

// SOS timing in units (dots=1, dashes=3, gaps=1, letter gap=3, word gap=7)
const SOS_PATTERN: Array<{ on: boolean; units: number }> = [
  { on: true, units: 1 },
  { on: false, units: 1 },
  { on: true, units: 1 },
  { on: false, units: 1 },
  { on: true, units: 1 },
  { on: false, units: 3 },
  { on: true, units: 3 },
  { on: false, units: 1 },
  { on: true, units: 3 },
  { on: false, units: 1 },
  { on: true, units: 3 },
  { on: false, units: 3 },
  { on: true, units: 1 },
  { on: false, units: 1 },
  { on: true, units: 1 },
  { on: false, units: 1 },
  { on: true, units: 1 },
  { on: false, units: 7 },
];
const SOS_TOTAL_UNITS = SOS_PATTERN.reduce((acc, s) => acc + s.units, 0);

export function computeLightFrame(
  mode: LightMode,
  elapsedMs: number,
  speedMs: number
): ComputedLightFrame {
  const safeSpeed = Math.max(80, speedMs);
  const safeElapsed = Math.max(0, elapsedMs);

  switch (mode) {
    case 'white':
      return { background: '#FFFFFF', torchOn: true, labelColor: '#090A0D' };

    case 'red':
      return { background: '#F00018', torchOn: true, labelColor: '#FFFFFF' };

    case 'alternate': {
      const phase = Math.floor(safeElapsed / safeSpeed) % 2;
      return phase === 0
        ? { background: '#F00018', torchOn: true, labelColor: '#FFFFFF' }
        : { background: '#FFFFFF', torchOn: false, labelColor: '#090A0D' };
    }

    case 'strobe_white': {
      const phase = Math.floor(safeElapsed / safeSpeed) % 2;
      return phase === 0
        ? { background: '#FFFFFF', torchOn: true, labelColor: '#090A0D' }
        : { background: '#050507', torchOn: false, labelColor: '#FFFFFF' };
    }

    case 'strobe_red': {
      const phase = Math.floor(safeElapsed / safeSpeed) % 2;
      return phase === 0
        ? { background: '#FF0A1F', torchOn: true, labelColor: '#FFFFFF' }
        : { background: '#050507', torchOn: false, labelColor: '#FFFFFF' };
    }

    case 'pulse_rw': {
      const cycleMs = safeSpeed * 4;
      const t = (safeElapsed % cycleMs) / cycleMs; // 0..1
      const wave = 0.5 - 0.5 * Math.cos(t * Math.PI * 2); // 0..1..0
      // Interpolate between vivid red (240, 0, 24) and pure white (255, 255, 255)
      const r = Math.round(240 + (255 - 240) * wave);
      const g = Math.round(0 + 255 * wave);
      const b = Math.round(24 + (255 - 24) * wave);
      return {
        background: `rgb(${r}, ${g}, ${b})`,
        torchOn: wave > 0.5,
        labelColor: wave > 0.55 ? '#090A0D' : '#FFFFFF',
      };
    }

    case 'sos': {
      const unitMs = Math.max(90, Math.round(safeSpeed * 0.45));
      const pos = (safeElapsed / unitMs) % SOS_TOTAL_UNITS;
      let acc = 0;
      let on = false;
      for (const seg of SOS_PATTERN) {
        acc += seg.units;
        if (pos < acc) {
          on = seg.on;
          break;
        }
      }
      const isSecondHalf = pos > SOS_TOTAL_UNITS * 0.5;
      if (!on) {
        return { background: '#050507', torchOn: false, labelColor: '#FFFFFF' };
      }
      return isSecondHalf
        ? { background: '#FFFFFF', torchOn: true, labelColor: '#090A0D' }
        : { background: '#F00018', torchOn: true, labelColor: '#FFFFFF' };
    }

    case 'off':
    default:
      return { background: '#090A0D', torchOn: false, labelColor: '#FFFFFF' };
  }
}
