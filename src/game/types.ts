export interface Vec2 {
  x: number;
  z: number;
}

export type Team = 'player' | 'bot';
export type RoundResult = 'victory' | 'defeat' | 'draw';
export type BotDifficulty = 'easy' | 'normal' | 'hard';
export type HeroId = 'vanguard' | 'striker' | 'support';
export type HeroAbilitySlot = 'primary' | 'secondary' | 'ultimate';

export type WeaponId = 'pistol' | 'rifle' | 'shotgun' | 'sniper' | 'smg';
export type AttachmentId = 'silencer' | 'scope' | 'extended-mag';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  damage: number;
  fireRate: number;
  spread: number;
  recoil: number;
  pellets: number;
  magazine: number;
  reserve: number;
  reloadSeconds: number;
  range: number;
  moveSpeedMultiplier: number;
}

export interface WallRect {
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
}

export interface TacticalMap {
  id: string;
  name: string;
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  walls: WallRect[];
  playerSpawn: Vec2;
  botSpawns: Vec2[];
}

export interface WeaponRuntime {
  ammoInMag: number;
  reserveAmmo: number;
  cooldownSeconds: number;
  reloadSecondsLeft: number;
}

export interface FighterState {
  id: string;
  team: Team;
  alive: boolean;
  position: Vec2;
  facingYaw: number;
  radius: number;
  health: number;
  maxHealth: number;
  weapon: WeaponId;
  arsenal: Record<WeaponId, WeaponRuntime>;
  kills: number;
  deaths: number;
}

export interface MatchSettings {
  seed: number;
  map: TacticalMap;
  botDifficulty: BotDifficulty;
  botCount: number;
  roundSeconds: number;
  playerHealth: number;
  heroId: HeroId;
  attachments?: Partial<Record<WeaponId, AttachmentId | null>>;
  waveMode?: boolean;
}

export interface MatchState {
  player: FighterState;
  bots: FighterState[];
  roundSeconds: number;
  elapsedSeconds: number;
  roundOver: boolean;
  result: RoundResult | null;
  resultReason: string | null;
  heroState: HeroRuntimeState;
  waveNumber: number;
  waveDelaySeconds: number;
}

export interface PlayerInput {
  moveForward: number;
  moveRight: number;
  lookYaw: number;
  fire: boolean;
  aim?: boolean;
  melee?: boolean;
  reload: boolean;
  switchWeapon: WeaponId | null;
  switchHero?: HeroId | null;
  sprint?: boolean;
  crouch?: boolean;
  jump?: boolean;
  abilityPrimary?: boolean;
  abilitySecondary?: boolean;
  abilityUltimate?: boolean;
}

export interface HeroRuntimeState {
  heroId: HeroId;
  primaryCooldownSeconds: number;
  secondaryCooldownSeconds: number;
  primaryActiveSeconds: number;
  secondaryActiveSeconds: number;
  ultimateCharge: number;
  ultimateActiveSeconds: number;
  sprintStamina: number;
  sprinting: boolean;
  crouching: boolean;
  aiming: boolean;
  meleeCooldownSeconds: number;
  verticalOffset: number;
  verticalVelocity: number;
  jumpCooldownSeconds: number;
}

export type MatchEvent =
  | { type: 'fire'; actorId: string; weapon: WeaponId }
  | { type: 'melee'; actorId: string }
  | { type: 'hit'; actorId: string; targetId: string; damage: number; remainingHealth: number; headshot: boolean }
  | { type: 'death'; actorId: string; targetId: string }
  | { type: 'round-end'; result: RoundResult; reason: string }
  | { type: 'ability'; actorId: string; heroId: HeroId; slot: HeroAbilitySlot; abilityName: string }
  | { type: 'hero-swap'; actorId: string; fromHeroId: HeroId; toHeroId: HeroId }
  | { type: 'wall-hit'; position: Vec2; yaw: number }
  | { type: 'resupply'; actorId: string; amounts: Record<string, number> }
  | { type: 'wave-start'; waveNumber: number; botCount: number };

export interface MatchSnapshot {
  player: FighterState;
  bots: FighterState[];
  timeLeftSeconds: number;
  roundOver: boolean;
  result: RoundResult | null;
  resultReason: string | null;
  heroState: HeroRuntimeState;
  waveNumber: number;
}
