import type { HeroId } from './types';

export interface HeroAbilitySpec {
  name: string;
  cooldownSeconds: number;
  activeSeconds: number;
  description: string;
}

export interface HeroSpec {
  id: HeroId;
  name: string;
  title: string;
  description: string;
  baseHealth: number;
  moveSpeedMultiplier: number;
  sprintBoostMultiplier: number;
  sprintDrainPerSecond: number;
  sprintRecoverPerSecond: number;
  jumpVelocity: number;
  primary: HeroAbilitySpec;
  secondary: HeroAbilitySpec;
  ultimate: HeroAbilitySpec;
}

export const HERO_IDS: HeroId[] = ['vanguard', 'striker', 'support'];

export const HERO_SPECS: Record<HeroId, HeroSpec> = {
  vanguard: {
    id: 'vanguard',
    name: 'Vanguard',
    title: 'Frontline Bruiser',
    description: 'High health initiator with impact dash and mitigation mode.',
    baseHealth: 140,
    moveSpeedMultiplier: 0.97,
    sprintBoostMultiplier: 1.3,
    sprintDrainPerSecond: 30,
    sprintRecoverPerSecond: 19,
    jumpVelocity: 7.4,
    primary: {
      name: 'Ram Dash',
      cooldownSeconds: 6.5,
      activeSeconds: 0,
      description: 'Dash forward and slam nearby enemies.'
    },
    secondary: {
      name: 'Fortify',
      cooldownSeconds: 15,
      activeSeconds: 4.2,
      description: 'Reduce incoming damage for a short duration.'
    },
    ultimate: {
      name: 'Earthshatter',
      cooldownSeconds: 0,
      activeSeconds: 5.8,
      description: 'Massive slam that damages nearby enemies and hardens armor.'
    }
  },
  striker: {
    id: 'striker',
    name: 'Striker',
    title: 'Flank Duelist',
    description: 'Fast skirmisher with blink mobility and overclock burst.',
    baseHealth: 112,
    moveSpeedMultiplier: 1.08,
    sprintBoostMultiplier: 1.4,
    sprintDrainPerSecond: 35,
    sprintRecoverPerSecond: 24,
    jumpVelocity: 7.9,
    primary: {
      name: 'Blink Step',
      cooldownSeconds: 5.5,
      activeSeconds: 0,
      description: 'Teleport forward to break line-of-sight instantly.'
    },
    secondary: {
      name: 'Overclock',
      cooldownSeconds: 13.5,
      activeSeconds: 5.2,
      description: 'Boost movement and fire cadence temporarily.'
    },
    ultimate: {
      name: 'Chrono Overdrive',
      cooldownSeconds: 0,
      activeSeconds: 8.4,
      description: 'Extreme speed/firerate surge with instant stamina refill.'
    }
  },
  support: {
    id: 'support',
    name: 'Support',
    title: 'Combat Medic',
    description: 'Sustain specialist with self-heal and disruptive pulse.',
    baseHealth: 124,
    moveSpeedMultiplier: 1.01,
    sprintBoostMultiplier: 1.33,
    sprintDrainPerSecond: 29,
    sprintRecoverPerSecond: 26,
    jumpVelocity: 7.6,
    primary: {
      name: 'Biotic Pulse',
      cooldownSeconds: 9,
      activeSeconds: 0,
      description: 'Restore health and stamina instantly.'
    },
    secondary: {
      name: 'Arc Burst',
      cooldownSeconds: 12.5,
      activeSeconds: 0,
      description: 'Emit an electric pulse that damages nearby enemies.'
    },
    ultimate: {
      name: 'Nano Surge',
      cooldownSeconds: 0,
      activeSeconds: 6.2,
      description: 'Full self-heal, full ammo refresh, and a heavy healing wave.'
    }
  }
};

export function getHeroSpec(heroId: HeroId): HeroSpec {
  return HERO_SPECS[heroId];
}

export function sanitizeHeroId(value: HeroId | string | undefined): HeroId {
  switch (value) {
    case 'vanguard':
    case 'striker':
    case 'support':
      return value;
    default:
      return 'vanguard';
  }
}
