import { h } from './dom';

export interface TouchState {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
}
export type TouchAction = 'camera' | 'reset' | 'pause';

/** Pedals and steering for phones and tablets. They appear with the first touch. */
export class TouchControls {
  readonly root = h('div', { class: 'touch', hidden: true });
  readonly state: TouchState = { left: false, right: false, gas: false, brake: false };
  private readonly cleanup = new AbortController();
  private used = false;
  private driving = false;

  constructor(parent: HTMLElement, onAction: (action: TouchAction) => void) {
    const pedal = (name: keyof TouchState, label: string, text: string) => {
      const b = h('button', { type: 'button', class: `touch-${name}`, 'aria-label': label }, text);
      const set = (on: boolean) => {
        this.state[name] = on;
        b.classList.toggle('on', on);
      };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        // Keeps the pedal pressed when the finger slides off it.
        b.setPointerCapture(e.pointerId);
        set(true);
      });
      for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
        b.addEventListener(end, () => set(false));
      }
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      return b;
    };
    const action = (name: TouchAction, text: string) =>
      h('button', { type: 'button', onclick: () => onAction(name) }, text);
    this.root.append(
      h('div', { class: 'touch-steer' }, pedal('left', 'Steer left', '◀'), pedal('right', 'Steer right', '▶')), // prettier-ignore
      h('div', { class: 'touch-pedals' }, pedal('brake', 'Brake and reverse', 'Brake'), pedal('gas', 'Accelerate', 'Gas')), // prettier-ignore
      h('div', { class: 'touch-row' }, action('camera', 'Camera'), action('reset', 'Reset'), action('pause', 'Pause')), // prettier-ignore
    );
    parent.append(this.root);
    const { signal } = this.cleanup;
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType !== 'touch') return;
        this.used = true;
        this.refresh();
      },
      { signal, capture: true },
    );
    window.addEventListener('keydown', () => this.hide(), { signal });
    this.used = matchMedia('(pointer: coarse)').matches;
  }

  /** Shown only while driving. */
  set active(driving: boolean) {
    this.driving = driving;
    this.refresh();
  }

  private hide(): void {
    this.used = false;
    this.refresh();
  }

  private refresh(): void {
    const shown = this.used && this.driving;
    this.root.hidden = !shown;
    document.body.classList.toggle('touching', shown);
    if (!shown) {
      Object.assign(this.state, { left: false, right: false, gas: false, brake: false });
      this.root.querySelectorAll('.on').forEach((b) => b.classList.remove('on'));
    }
  }

  dispose(): void {
    this.cleanup.abort();
    this.root.remove();
  }
}
