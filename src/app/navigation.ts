export type ScreenName = 'menu' | 'tutorial' | 'settings' | 'playing' | 'round-end' | 'fatal';

const validTransitions: Record<ScreenName, ScreenName[]> = {
  menu: ['tutorial', 'settings', 'playing', 'fatal'],
  tutorial: ['menu', 'settings', 'playing', 'fatal'],
  settings: ['menu', 'tutorial', 'playing', 'fatal'],
  playing: ['round-end', 'menu', 'fatal'],
  'round-end': ['menu', 'playing', 'fatal'],
  fatal: ['menu']
};

export class NavigationMachine {
  private screen: ScreenName = 'menu';

  public get current(): ScreenName {
    return this.screen;
  }

  public transition(next: ScreenName): boolean {
    if (next === this.screen) {
      return true;
    }

    const allowed = validTransitions[this.screen];
    if (!allowed.includes(next)) {
      return false;
    }

    this.screen = next;
    return true;
  }

  public reset(): void {
    this.screen = 'menu';
  }

  public force(next: ScreenName): void {
    this.screen = next;
  }
}
