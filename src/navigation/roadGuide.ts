import type { RoadNote } from '../world/worldFormat';
import { Navigator, type Place, type RoadMap, type Route } from './roadMap';

/** Names of the roads that are loaded, and the way to a chosen place. */
export class RoadGuide {
  private readonly sectors = new Map<string, Record<string, RoadNote>>();
  private loading: Promise<Navigator> | null = null;
  navigator: Navigator | null = null;
  goal: Place | null = null;
  route: Route | null = null;

  constructor(private readonly load: (() => Promise<RoadMap>) | null) {}

  get available(): boolean {
    return this.load !== null;
  }

  add(sector: string, about: Record<string, RoadNote>): void {
    this.sectors.set(sector, about);
  }

  remove(sector: string): void {
    this.sectors.delete(sector);
  }

  about(roadId: string | null): RoadNote | null {
    if (!roadId) return null;
    for (const s of this.sectors.values()) if (s[roadId]) return s[roadId];
    return null;
  }

  /** The map is fetched the first time that somebody opens it. */
  async open(): Promise<Navigator> {
    if (!this.load) throw new Error('This world has no map');
    this.loading ??= this.load().then((map) => new Navigator(map));
    try {
      return (this.navigator = await this.loading);
    } catch (error) {
      this.loading = null;
      throw error;
    }
  }

  /** Finds the way from the car to the goal; false when there is none. */
  plan(x: number, z: number, heading: number): boolean {
    const nav = this.navigator;
    if (!nav || !this.goal) return false;
    const start = nav.locate(x, z, heading);
    this.route = start && nav.route(start, this.goal, heading);
    return this.route !== null;
  }

  /**
   * What to do next, in words. Plans again when the car has left the way. Null without a goal.
   */
  follow(x: number, z: number, heading: number): string | null {
    const { navigator: nav, goal } = this;
    if (!nav || !goal) return null;
    if (Math.hypot(goal.x - x, goal.z - z) < 28) return 'You have arrived';
    const here = nav.locate(x, z, heading, 60);
    if (!here) return this.route ? 'Drive back to the road' : null;
    let at = this.route?.steps.findIndex((s) => s.link === here.link) ?? -1;
    if (at < 0) {
      if (!this.plan(x, z, heading)) return 'No way leads there from here';
      at = 0;
    }
    const { steps } = this.route!;
    if (at > 0) steps.splice(0, at);
    const { links } = nav.map;
    const own = nav.nameOf(steps[0].link);
    let metres = steps[0].forward ? links[steps[0].link][5] - here.along : here.along;
    for (let i = 1; i < steps.length; i++) {
      const [before, after] = [steps[i - 1], steps[i]];
      const turn = nav.turn(before, after);
      const name = nav.nameOf(after.link);
      if (Math.abs(turn) > 0.6 || (name && name !== own && links[after.link][5] > 60)) {
        const way = Math.abs(turn) < 0.35 ? 'keep on' : turn < 0 ? 'left' : 'right';
        const far = metres > 950 ? `${(metres / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(metres / 10) * 10)} m`; // prettier-ignore
        return `In ${far} ${way}${name ? `: ${name}` : ''}`;
      }
      metres += links[after.link][5];
    }
    return `Goal in ${metres > 950 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres / 10) * 10} m`}`; // prettier-ignore
  }

  clear(): void {
    this.goal = null;
    this.route = null;
  }
}
