/** Tracks held keys by physical position (`KeyboardEvent.code`), so layouts do not matter. */
export class Keyboard {
  private readonly held = new Set<string>();
  private readonly abort = new AbortController();

  constructor(target: Window, onPress: (code: string) => void) {
    const { signal } = this.abort;
    target.addEventListener(
      'keydown',
      (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.target instanceof HTMLElement && e.target.closest('input, select, textarea')) return;
        if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
        if (!this.held.has(e.code)) onPress(e.code);
        this.held.add(e.code);
      },
      { signal },
    );
    target.addEventListener('keyup', (e) => this.held.delete(e.code), { signal });
    // A key released while the window is unfocused never sends keyup.
    target.addEventListener('blur', () => this.held.clear(), { signal });
  }

  isDown(...codes: string[]): boolean {
    return codes.some((c) => this.held.has(c));
  }

  axis(negative: string, positive: string): number {
    return Number(this.held.has(positive)) - Number(this.held.has(negative));
  }

  dispose(): void {
    this.abort.abort();
    this.held.clear();
  }
}
