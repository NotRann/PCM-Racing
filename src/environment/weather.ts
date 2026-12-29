import { clamp } from '../core/math';

export type WeatherKind = 'clear' | 'cloudy' | 'overcast' | 'rain';
export const WEATHER_KINDS: WeatherKind[] = ['clear', 'cloudy', 'overcast', 'rain'];

export interface WeatherState {
  /** 0 blue sky, 1 closed cloud. */
  cloud: number;
  /** 0 none, 1 heavy. */
  rain: number;
  /** Water on the road, 0-1. Follows rain and dries slowly. */
  wetness: number;
  /** Distance at which haze hides everything, metres. */
  visibility: number;
}

const TARGET: Record<WeatherKind, Omit<WeatherState, 'wetness'>> = {
  clear: { cloud: 0.12, rain: 0, visibility: 1500 },
  cloudy: { cloud: 0.5, rain: 0, visibility: 1400 },
  overcast: { cloud: 0.95, rain: 0, visibility: 1150 },
  rain: { cloud: 1, rain: 0.85, visibility: 700 },
};

/** Moves smoothly between kinds of weather and keeps track of water on the road. */
export class Weather {
  readonly state: WeatherState;
  constructor(public kind: WeatherKind = 'clear') {
    this.state = { ...TARGET[kind], wetness: kind === 'rain' ? 1 : 0 };
  }

  /** `at once` skips the change-over, for example when a drive starts. */
  set(kind: WeatherKind, atOnce = false): void {
    this.kind = kind;
    if (atOnce) Object.assign(this.state, TARGET[kind], { wetness: kind === 'rain' ? 1 : 0 });
  }

  update(dt: number): WeatherState {
    const s = this.state;
    const t = TARGET[this.kind];
    const move = (value: number, goal: number, perSecond: number) =>
      value + clamp(goal - value, -perSecond * dt, perSecond * dt);
    s.cloud = move(s.cloud, t.cloud, 0.12);
    s.visibility = move(s.visibility, t.visibility, 90);
    // Clouds come before the rain.
    s.rain = move(s.rain, s.cloud > 0.8 ? t.rain : 0, 0.14);
    s.wetness = clamp(s.wetness + (s.rain > 0.1 ? 0.07 * s.rain : -0.012) * dt, 0, 1);
    return s;
  }
}
