import type { DriverIntent } from './driverControls';

export interface PadState {
  /** Analogue values; null when no pad is connected. */
  intent: Partial<DriverIntent> & { steer: number; gas: number; brakePedal: number };
  lookX: number;
  lookY: number;
}

const DEAD = 0.12;
const curve = (v: number): number => {
  const a = Math.abs(v);
  if (a < DEAD) return 0;
  // Softer around the middle, where most driving happens.
  return Math.sign(v) * ((a - DEAD) / (1 - DEAD)) ** 1.6;
};

/** Reads the first pad with the standard layout and reports new button presses once. */
export class Gamepads {
  private pressed: boolean[] = [];

  constructor(
    private readonly onPress: (action: 'camera' | 'reset' | 'pause' | 'up' | 'down') => void,
    private readonly source: () => (Gamepad | null)[] = () =>
      typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()] : [],
  ) {}

  read(): PadState | null {
    const pad = this.source().find((p) => p?.connected && p.mapping === 'standard');
    if (!pad) return null;
    const now = pad.buttons.map((b) => b.pressed);
    const press = (i: number) => now[i] && !this.pressed[i];
    if (press(3)) this.onPress('camera');
    if (press(8)) this.onPress('reset');
    if (press(9)) this.onPress('pause');
    if (press(5)) this.onPress('up');
    if (press(4)) this.onPress('down');
    this.pressed = now;
    return {
      intent: {
        steer: curve(pad.axes[0] ?? 0),
        gas: pad.buttons[7]?.value ?? 0,
        brakePedal: pad.buttons[6]?.value ?? 0,
        handbrake: now[0] ?? false,
      },
      lookX: curve(pad.axes[2] ?? 0),
      lookY: curve(pad.axes[3] ?? 0),
    };
  }
}
