import { WEATHER_KINDS, type WeatherKind } from '../environment/weather';

/** What a player may choose. Kept in the browser between visits. */
export interface GameSettings {
  quality: 'auto' | 'low' | 'medium' | 'high';
  /** Loudness of everything, then of its parts, 0 to 1. */
  volume: number;
  volumeEngine: number;
  volumeEnvironment: number;
  volumeTraffic: number;
  volumeEffects: number;
  muted: boolean;
  traffic: 'none' | 'light' | 'normal' | 'dense';
  gearbox: 'automatic' | 'manual';
  /** Mouse and stick speed for looking around. */
  look: number;
  /** Minutes of real time for one day in the game; 0 stops the clock. */
  dayMinutes: number;
  hours: number;
  weather: WeatherKind;
  vehicle: string;
  paint: string;
  start: string;
  developer: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'auto',
  volume: 0.7,
  volumeEngine: 1,
  volumeEnvironment: 1,
  volumeTraffic: 1,
  volumeEffects: 1,
  muted: false,
  traffic: 'normal',
  gearbox: 'automatic',
  look: 1,
  dayMinutes: 0,
  hours: 16.5,
  weather: 'clear',
  vehicle: 'double-cab-pickup',
  paint: '#8d1016',
  start: '',
  developer: false,
};

/** Vehicles per lane and kilometre, as a share of the assumed normal density (ASM-030). */
export const TRAFFIC_SHARE: Record<GameSettings['traffic'], number> = {
  none: 0,
  light: 0.5,
  normal: 1,
  dense: 2,
};

const KEY = 'pcm-racing.settings.1';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

const CHOICES: { [K in keyof GameSettings]?: readonly GameSettings[K][] } = {
  quality: ['auto', 'low', 'medium', 'high'],
  traffic: ['none', 'light', 'normal', 'dense'],
  gearbox: ['automatic', 'manual'],
  weather: WEATHER_KINDS,
};
const RANGES: { [K in keyof GameSettings]?: [number, number] } = {
  volume: [0, 1],
  volumeEngine: [0, 1],
  volumeEnvironment: [0, 1],
  volumeTraffic: [0, 1],
  volumeEffects: [0, 1],
  look: [0.2, 3],
  dayMinutes: [0, 240],
  hours: [0, 24],
};

/** Accepts only known keys with sensible values; anything else keeps its default. */
export function parseSettings(json: unknown): GameSettings {
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  if (json && typeof json === 'object') {
    for (const [key, value] of Object.entries(json)) {
      if (!(key in DEFAULT_SETTINGS)) continue;
      const k = key as keyof GameSettings;
      if (typeof value !== typeof DEFAULT_SETTINGS[k]) continue;
      const choices = CHOICES[k] as readonly unknown[] | undefined;
      if (choices && !choices.includes(value)) continue;
      const range = RANGES[k];
      if (range && !((value as number) >= range[0] && (value as number) <= range[1])) continue;
      if (k === 'paint' && !/^#[0-9a-f]{6}$/i.test(value as string)) continue;
      out[k] = value;
    }
  }
  return out as unknown as GameSettings;
}

const browserStore = (): Store | null => {
  try {
    return window.localStorage;
  } catch {
    // Blocked in some privacy modes; the game then forgets settings.
    return null;
  }
};

export function loadSettings(store: Store | null = browserStore()): GameSettings {
  try {
    return parseSettings(JSON.parse(store?.getItem(KEY) ?? 'null'));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: GameSettings, store: Store | null = browserStore()): void {
  try {
    store?.setItem(KEY, JSON.stringify(s));
  } catch {
    // A full or blocked store must not stop the game.
  }
}
