import { SeededRng } from '../core/rng';
import { getHeroSpec, sanitizeHeroId } from './heroes';
import { TRAINING_MAP, circleCollidesWithMap, clampToBounds, pointInsideAnyWall, resolveWallPenetration, wallThickness } from './map';
import { WaypointGraph } from './systems/pathfinding';
import { WEAPON_IDS, WEAPONS, applyAttachment } from './weapons';
import type {
  BotDifficulty,
  FighterState,
  HeroAbilitySlot,
  HeroId,
  HeroRuntimeState,
  MatchEvent,
  MatchSettings,
  MatchSnapshot,
  MatchState,
  PlayerInput,
  RoundResult,
  Team,
  Vec2,
  WeaponId,
  WeaponRuntime,
  WeaponSpec,
} from './types';

const TRACE_STEP = 0.22;
const BOT_PATH_RECOMPUTE_INTERVAL = 1.0;
const PLAYER_MOVE_SPEED = 7.2;
const BOT_MOVE_SPEED = 5.6;
const BOT_REACTION_EPSILON = 1e-6;
const MOVE_SUBSTEP_DISTANCE = 0.2;
const MAX_MOVE_SUBSTEPS = 14;
const FIGHTER_SEPARATION_ITERATIONS = 3;
const SEPARATION_EPSILON = 1e-4;
const GRAVITY = 27;
const MAX_SPRINT_STAMINA = 100;
const MAX_ULTIMATE_CHARGE = 100;
const MELEE_RANGE = 2.2;
const MELEE_FRONT_DOT_THRESHOLD = -0.1;
const HEADSHOT_RADIUS_FACTOR = 0.3;
const HEADSHOT_MULTIPLIER = 2;
const THIN_WALL_THRESHOLD = 1.5;
const PENETRATION_DAMAGE_FACTOR = 0.5;
const WAVE_DELAY_SECONDS = 3;
const WAVE_MAX_BOTS = 8;

interface MovementCollisionOptions {
  collideWithFighters?: boolean;
}

interface BotStrafeState {
  direction: 1 | -1;
  holdSeconds: number;
}

type BotPeekPhase = 'peek' | 'cover';

interface BotPeekState {
  side: 1 | -1;
  phase: BotPeekPhase;
  holdSeconds: number;
}

interface BotDifficultyProfile {
  moveSpeedMultiplier: number;
  stopDistance: number;
  retreatDistance: number;
  strafeWeight: number;
  strafeHoldMinSeconds: number;
  strafeHoldMaxSeconds: number;
  peekHoldMinSeconds: number;
  peekHoldMaxSeconds: number;
  coverHoldMinSeconds: number;
  coverHoldMaxSeconds: number;
  aimJitter: number;
  reactionDelaySeconds: number;
}

export interface BotDifficultyTuning extends BotDifficultyProfile {}

const BOT_DIFFICULTY_PROFILES: Record<BotDifficulty, BotDifficultyProfile> = {
  easy: {
    moveSpeedMultiplier: 0.82,
    stopDistance: 6.2,
    retreatDistance: 2.6,
    strafeWeight: 0.24,
    strafeHoldMinSeconds: 0.55,
    strafeHoldMaxSeconds: 0.95,
    peekHoldMinSeconds: 0.58,
    peekHoldMaxSeconds: 0.94,
    coverHoldMinSeconds: 0.65,
    coverHoldMaxSeconds: 1.05,
    aimJitter: 0.22,
    reactionDelaySeconds: 0.32
  },
  normal: {
    moveSpeedMultiplier: 1,
    stopDistance: 5.1,
    retreatDistance: 2.2,
    strafeWeight: 0.35,
    strafeHoldMinSeconds: 0.32,
    strafeHoldMaxSeconds: 0.62,
    peekHoldMinSeconds: 0.38,
    peekHoldMaxSeconds: 0.68,
    coverHoldMinSeconds: 0.38,
    coverHoldMaxSeconds: 0.68,
    aimJitter: 0.12,
    reactionDelaySeconds: 0.16
  },
  hard: {
    moveSpeedMultiplier: 1.18,
    stopDistance: 4.2,
    retreatDistance: 1.8,
    strafeWeight: 0.44,
    strafeHoldMinSeconds: 0.18,
    strafeHoldMaxSeconds: 0.38,
    peekHoldMinSeconds: 0.24,
    peekHoldMaxSeconds: 0.46,
    coverHoldMinSeconds: 0.22,
    coverHoldMaxSeconds: 0.4,
    aimJitter: 0.05,
    reactionDelaySeconds: 0.06
  }
};

const DEFAULT_SETTINGS: MatchSettings = {
  seed: 1337,
  map: TRAINING_MAP,
  botDifficulty: 'normal',
  botCount: 3,
  roundSeconds: 90,
  playerHealth: 100,
  heroId: 'vanguard'
};

const DEFAULT_INPUT: PlayerInput = {
  moveForward: 0,
  moveRight: 0,
  lookYaw: 0,
  fire: false,
  aim: false,
  melee: false,
  reload: false,
  switchWeapon: null,
  switchHero: null,
  sprint: false,
  crouch: false,
  jump: false,
  abilityPrimary: false,
  abilitySecondary: false,
  abilityUltimate: false
};

export class TacticalSimulation {
  private readonly settings: MatchSettings;
  private readonly rng: SeededRng;
  private readonly state: MatchState;
  private readonly botReactionCooldown = new Map<string, number>();
  private readonly botStrafeState = new Map<string, BotStrafeState>();
  private readonly botPeekState = new Map<string, BotPeekState>();
  private readonly botProfiles = new Map<string, BotDifficultyProfile>();
  private readonly botPathCache = new Map<string, Vec2[]>();
  private readonly botPathCooldown = new Map<string, number>();
  private readonly waypointGraph = new WaypointGraph();
  private readonly weaponSpecs: Record<WeaponId, WeaponSpec>;
  private input: PlayerInput;

  public constructor(overrides: Partial<MatchSettings> = {}) {
    const map = overrides.map ?? DEFAULT_SETTINGS.map;
    const seed = Math.floor(finiteOrFallback(overrides.seed, DEFAULT_SETTINGS.seed));
    const botDifficulty = sanitizeBotDifficulty(overrides.botDifficulty);
    const heroId = sanitizeHeroId(overrides.heroId);
    const hero = getHeroSpec(heroId);
    const botCount = finiteOrFallback(overrides.botCount, DEFAULT_SETTINGS.botCount);
    const roundSeconds = finiteOrFallback(overrides.roundSeconds, DEFAULT_SETTINGS.roundSeconds);
    const fallbackHealth = finiteOrFallback(overrides.playerHealth, hero.baseHealth);

    this.settings = {
      ...DEFAULT_SETTINGS,
      ...overrides,
      seed,
      map,
      botDifficulty,
      heroId,
      botCount: clampInt(botCount, 0, map.botSpawns.length),
      roundSeconds: Math.max(20, Math.floor(roundSeconds)),
      playerHealth: Math.max(1, Math.floor(fallbackHealth))
    };
    this.rng = new SeededRng(this.settings.seed);
    this.input = { ...DEFAULT_INPUT };

    const attachments = this.settings.attachments ?? {};
    this.weaponSpecs = {} as Record<WeaponId, WeaponSpec>;
    for (const wid of WEAPON_IDS) {
      this.weaponSpecs[wid] = applyAttachment(WEAPONS[wid], attachments[wid] ?? null);
    }

    this.state = this.createInitialState();
  }

  public setInput(input: PlayerInput): void {
    this.input = {
      moveForward: safeAxis(input.moveForward),
      moveRight: safeAxis(input.moveRight),
      lookYaw: Number.isFinite(input.lookYaw) ? input.lookYaw : 0,
      fire: Boolean(input.fire),
      aim: Boolean(input.aim),
      melee: Boolean(input.melee),
      reload: Boolean(input.reload),
      switchWeapon: input.switchWeapon ?? null,
      switchHero: input.switchHero ? sanitizeHeroId(input.switchHero) : null,
      sprint: Boolean(input.sprint),
      crouch: Boolean(input.crouch),
      jump: Boolean(input.jump),
      abilityPrimary: Boolean(input.abilityPrimary),
      abilitySecondary: Boolean(input.abilitySecondary),
      abilityUltimate: Boolean(input.abilityUltimate)
    };
  }

  public step(dtSeconds: number): MatchEvent[] {
    const frameEvents: MatchEvent[] = [];

    if (this.state.roundOver) {
      return frameEvents;
    }

    const dt = clamp(dtSeconds, 0, 0.1);

    this.state.elapsedSeconds += dt;

    this.tickFighterTimers(this.state.player, dt);
    for (const bot of this.state.bots) {
      this.tickFighterTimers(bot, dt);
    }
    this.tickHeroState(dt);

    if (this.state.player.alive) {
      this.state.player.facingYaw = this.input.lookYaw;

      if (this.input.switchWeapon !== null) {
        this.switchWeapon(this.state.player, this.input.switchWeapon);
      }

      if (this.input.switchHero) {
        this.trySwitchHero(this.input.switchHero, frameEvents);
      }

      if (this.input.abilityPrimary) {
        this.activateHeroAbility('primary', frameEvents);
      }

      if (this.input.abilitySecondary) {
        this.activateHeroAbility('secondary', frameEvents);
      }

      if (this.input.abilityUltimate) {
        this.activateHeroAbility('ultimate', frameEvents);
      }

      if (this.input.jump) {
        this.tryJump();
      }

      this.movePlayer(this.state.player, dt);

      if (this.input.melee) {
        this.tryMelee(frameEvents);
      }

      if (this.input.reload) {
        this.startReload(this.state.player);
      }

      if (this.input.fire) {
        this.tryFire(this.state.player, this.state.player.facingYaw, frameEvents);
      }
    }

    for (const bot of this.state.bots) {
      this.updateBot(bot, dt, frameEvents);
    }

    this.resolveFighterOverlaps();
    this.resolveAllWallPenetrations();
    this.tickWaveMode(dt, frameEvents);
    this.evaluateRoundEnd(frameEvents);

    return frameEvents;
  }

  public getSnapshot(): MatchSnapshot {
    const timeLeftSeconds = Math.max(0, this.state.roundSeconds - this.state.elapsedSeconds);
    return {
      player: cloneFighter(this.state.player),
      bots: this.state.bots.map(cloneFighter),
      timeLeftSeconds,
      roundOver: this.state.roundOver,
      result: this.state.result,
      resultReason: this.state.resultReason,
      heroState: cloneHeroState(this.state.heroState),
      waveNumber: this.state.waveNumber,
    };
  }

  public getDebugState(): MatchState {
    return {
      player: cloneFighter(this.state.player),
      bots: this.state.bots.map(cloneFighter),
      roundSeconds: this.state.roundSeconds,
      elapsedSeconds: this.state.elapsedSeconds,
      roundOver: this.state.roundOver,
      result: this.state.result,
      resultReason: this.state.resultReason,
      heroState: cloneHeroState(this.state.heroState),
      waveNumber: this.state.waveNumber,
      waveDelaySeconds: this.state.waveDelaySeconds,
    };
  }

  private createInitialState(): MatchState {
    const map = this.settings.map;
    const hero = getHeroSpec(this.settings.heroId);
    const playerHealth = Math.max(1, this.settings.playerHealth || hero.baseHealth);
    const player = this.createFighter('player', 'player', map.playerSpawn, playerHealth, 'rifle');

    const bots: FighterState[] = [];
    this.botReactionCooldown.clear();
    this.botStrafeState.clear();
    this.botPeekState.clear();
    this.botProfiles.clear();
    this.botPathCache.clear();
    this.botPathCooldown.clear();
    this.waypointGraph.buildFromMap(map, 0.45);
    const baseProfile = BOT_DIFFICULTY_PROFILES[this.settings.botDifficulty];
    for (let i = 0; i < this.settings.botCount; i += 1) {
      const spawn = map.botSpawns[i];
      const botWeapon: WeaponId = WEAPON_IDS[i % WEAPON_IDS.length];
      const bot = this.createFighter('bot', `bot-${i + 1}`, spawn, 100, botWeapon);
      const varianceRng = new SeededRng(Math.imul(this.settings.seed, 1000003) + Math.imul(i + 1, 2654435761));
      const profile = applyProfileVariance(baseProfile, varianceRng);
      bots.push(bot);
      this.botProfiles.set(bot.id, profile);
      this.botReactionCooldown.set(bot.id, 0);
      this.botStrafeState.set(bot.id, {
        direction: this.rng.next() > 0.5 ? 1 : -1,
        holdSeconds: this.rng.range(profile.strafeHoldMinSeconds, profile.strafeHoldMaxSeconds)
      });
      this.botPeekState.set(bot.id, {
        side: this.rng.next() > 0.5 ? 1 : -1,
        phase: 'peek',
        holdSeconds: this.rng.range(profile.peekHoldMinSeconds, profile.peekHoldMaxSeconds)
      });
    }

    return {
      player,
      bots,
      roundSeconds: this.settings.roundSeconds,
      elapsedSeconds: 0,
      roundOver: false,
      result: null,
      resultReason: null,
      waveNumber: 1,
      waveDelaySeconds: 0,
      heroState: {
        heroId: this.settings.heroId,
        primaryCooldownSeconds: 0,
        secondaryCooldownSeconds: 0,
        primaryActiveSeconds: 0,
        secondaryActiveSeconds: 0,
        ultimateCharge: 0,
        ultimateActiveSeconds: 0,
        sprintStamina: MAX_SPRINT_STAMINA,
        sprinting: false,
        crouching: false,
        aiming: false,
        meleeCooldownSeconds: 0,
        verticalOffset: 0,
        verticalVelocity: 0,
        jumpCooldownSeconds: 0
      }
    };
  }

  private createFighter(team: Team, id: string, position: Vec2, health: number, weapon: WeaponId): FighterState {
    const arsenal = this.createArsenal();

    return {
      id,
      team,
      alive: true,
      position: { ...position },
      facingYaw: team === 'player' ? 0 : Math.PI,
      radius: 0.5,
      health,
      maxHealth: health,
      weapon,
      arsenal,
      kills: 0,
      deaths: 0
    };
  }

  private createArsenal(): Record<WeaponId, WeaponRuntime> {
    return {
      pistol: createWeaponRuntime(this.weaponSpecs.pistol),
      rifle: createWeaponRuntime(this.weaponSpecs.rifle),
      shotgun: createWeaponRuntime(this.weaponSpecs.shotgun),
      sniper: createWeaponRuntime(this.weaponSpecs.sniper),
      smg: createWeaponRuntime(this.weaponSpecs.smg),
    };
  }

  private tickFighterTimers(fighter: FighterState, dt: number): void {
    for (const weaponId of WEAPON_IDS) {
      const state = fighter.arsenal[weaponId];

      state.cooldownSeconds = Math.max(0, state.cooldownSeconds - dt);

      if (state.reloadSecondsLeft > 0) {
        state.reloadSecondsLeft = Math.max(0, state.reloadSecondsLeft - dt);
        if (state.reloadSecondsLeft === 0) {
          this.finishReload(fighter, weaponId);
        }
      }
    }
  }

  private tickHeroState(dt: number): void {
    const heroState = this.state.heroState;

    heroState.primaryCooldownSeconds = Math.max(0, heroState.primaryCooldownSeconds - dt);
    heroState.secondaryCooldownSeconds = Math.max(0, heroState.secondaryCooldownSeconds - dt);
    heroState.primaryActiveSeconds = Math.max(0, heroState.primaryActiveSeconds - dt);
    heroState.secondaryActiveSeconds = Math.max(0, heroState.secondaryActiveSeconds - dt);
    heroState.ultimateActiveSeconds = Math.max(0, heroState.ultimateActiveSeconds - dt);
    heroState.jumpCooldownSeconds = Math.max(0, heroState.jumpCooldownSeconds - dt);
    heroState.meleeCooldownSeconds = Math.max(0, heroState.meleeCooldownSeconds - dt);
    this.addUltimateCharge(dt * 1.65);

    if (heroState.verticalOffset > 0 || heroState.verticalVelocity > 0) {
      heroState.verticalVelocity -= GRAVITY * dt;
      heroState.verticalOffset = Math.max(0, heroState.verticalOffset + heroState.verticalVelocity * dt);
      if (heroState.verticalOffset === 0) {
        heroState.verticalVelocity = 0;
      }
      heroState.crouching = false;
      heroState.aiming = false;
    } else {
      heroState.verticalOffset = 0;
      heroState.verticalVelocity = 0;
    }
  }

  private tryJump(): void {
    const hero = getHeroSpec(this.state.heroState.heroId);
    const heroState = this.state.heroState;
    if (heroState.jumpCooldownSeconds > 0 || heroState.verticalOffset > 0.02 || heroState.crouching) {
      return;
    }

    heroState.verticalVelocity = hero.jumpVelocity;
    heroState.jumpCooldownSeconds = 0.18;
    heroState.aiming = false;
  }

  private activateHeroAbility(slot: HeroAbilitySlot, frameEvents: MatchEvent[]): void {
    const heroState = this.state.heroState;
    const hero = getHeroSpec(heroState.heroId);

    if (slot === 'primary' && heroState.primaryCooldownSeconds > 0) {
      return;
    }
    if (slot === 'secondary' && heroState.secondaryCooldownSeconds > 0) {
      return;
    }
    if (slot === 'ultimate' && heroState.ultimateCharge < MAX_ULTIMATE_CHARGE) {
      return;
    }

    switch (hero.id) {
      case 'vanguard':
        if (slot === 'primary') {
          this.vanguardDash(frameEvents);
        } else if (slot === 'secondary') {
          heroState.secondaryActiveSeconds = hero.secondary.activeSeconds;
        } else {
          this.vanguardEarthshatter(frameEvents);
        }
        break;
      case 'striker':
        if (slot === 'primary') {
          this.strikerBlink();
        } else if (slot === 'secondary') {
          heroState.secondaryActiveSeconds = hero.secondary.activeSeconds;
          heroState.sprintStamina = Math.min(MAX_SPRINT_STAMINA, heroState.sprintStamina + 25);
        } else {
          this.strikerChronoOverdrive();
        }
        break;
      case 'support':
        if (slot === 'primary') {
          this.supportPulse();
        } else if (slot === 'secondary') {
          this.supportArcBurst(frameEvents);
        } else {
          this.supportNanoSurge(frameEvents);
        }
        break;
      default:
        return;
    }

    if (slot === 'primary') {
      heroState.primaryCooldownSeconds = hero.primary.cooldownSeconds;
      heroState.primaryActiveSeconds = hero.primary.activeSeconds;
    } else if (slot === 'secondary') {
      heroState.secondaryCooldownSeconds = hero.secondary.cooldownSeconds;
      heroState.secondaryActiveSeconds = hero.secondary.activeSeconds;
    } else {
      heroState.ultimateCharge = 0;
      heroState.ultimateActiveSeconds = hero.ultimate.activeSeconds;
    }

    frameEvents.push({
      type: 'ability',
      actorId: this.state.player.id,
      heroId: hero.id,
      slot,
      abilityName: getHeroAbilityName(hero, slot)
    });
  }

  private trySwitchHero(nextHeroId: HeroId, frameEvents: MatchEvent[]): void {
    const heroState = this.state.heroState;
    const fromHeroId = heroState.heroId;
    const toHeroId = sanitizeHeroId(nextHeroId);
    if (fromHeroId === toHeroId) {
      return;
    }

    const player = this.state.player;
    const nextHero = getHeroSpec(toHeroId);
    const healthRatio = player.maxHealth > 0 ? player.health / player.maxHealth : 1;

    player.maxHealth = nextHero.baseHealth;
    player.health = Math.max(1, Math.min(player.maxHealth, Math.round(player.maxHealth * healthRatio)));

    heroState.heroId = toHeroId;
    heroState.primaryCooldownSeconds = 1.2;
    heroState.secondaryCooldownSeconds = 1.6;
    heroState.primaryActiveSeconds = 0;
    heroState.secondaryActiveSeconds = 0;
    heroState.ultimateCharge = 0;
    heroState.ultimateActiveSeconds = 0;
    heroState.sprintStamina = Math.min(MAX_SPRINT_STAMINA, heroState.sprintStamina);
    heroState.sprinting = false;
    heroState.crouching = false;
    heroState.aiming = false;
    heroState.meleeCooldownSeconds = 0;

    this.settings.heroId = toHeroId;
    frameEvents.push({
      type: 'hero-swap',
      actorId: player.id,
      fromHeroId,
      toHeroId
    });
  }

  private vanguardDash(frameEvents: MatchEvent[]): void {
    const player = this.state.player;
    const headingX = Math.cos(player.facingYaw);
    const headingZ = Math.sin(player.facingYaw);
    this.moveWithCollision(player, headingX * 4.1, headingZ * 4.1, {
      collideWithFighters: false
    });

    for (const bot of this.state.bots) {
      if (!bot.alive) {
        continue;
      }
      const dx = bot.position.x - player.position.x;
      const dz = bot.position.z - player.position.z;
      if (dx * dx + dz * dz <= 1.45 * 1.45) {
        this.applyDamage(player, bot, 44, frameEvents);
      }
    }
  }

  private strikerBlink(): void {
    const player = this.state.player;
    const headingX = Math.cos(player.facingYaw);
    const headingZ = Math.sin(player.facingYaw);
    const destination = {
      x: player.position.x + headingX * 5.4,
      z: player.position.z + headingZ * 5.4
    };

    for (let ratio = 1; ratio >= 0.2; ratio -= 0.1) {
      const candidate = clampToBounds(
        {
          x: player.position.x + (destination.x - player.position.x) * ratio,
          z: player.position.z + (destination.z - player.position.z) * ratio
        },
        player.radius,
        this.settings.map
      );

      if (!this.canOccupyPosition(player, candidate, true)) {
        continue;
      }
      player.position = candidate;
      return;
    }
  }

  private supportPulse(): void {
    const player = this.state.player;
    player.health = Math.min(player.maxHealth, player.health + 42);
    this.state.heroState.sprintStamina = Math.min(MAX_SPRINT_STAMINA, this.state.heroState.sprintStamina + 55);
    player.arsenal[player.weapon].reloadSecondsLeft = 0;
    this.finishReload(player, player.weapon);
  }

  private supportArcBurst(frameEvents: MatchEvent[]): void {
    const player = this.state.player;
    for (const bot of this.state.bots) {
      if (!bot.alive) {
        continue;
      }

      const dx = bot.position.x - player.position.x;
      const dz = bot.position.z - player.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 6.4) {
        continue;
      }

      const falloff = 1 - distance / 6.4;
      const damage = Math.round(24 + 26 * falloff);
      this.applyDamage(player, bot, damage, frameEvents);
    }
  }

  private vanguardEarthshatter(frameEvents: MatchEvent[]): void {
    const player = this.state.player;
    this.state.heroState.secondaryActiveSeconds = Math.max(this.state.heroState.secondaryActiveSeconds, 5.4);
    for (const bot of this.state.bots) {
      if (!bot.alive) {
        continue;
      }

      const dx = bot.position.x - player.position.x;
      const dz = bot.position.z - player.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 5.6) {
        continue;
      }

      const falloff = 1 - distance / 5.6;
      const damage = Math.round(42 + 40 * falloff);
      this.applyDamage(player, bot, damage, frameEvents);
    }
  }

  private strikerChronoOverdrive(): void {
    const heroState = this.state.heroState;
    heroState.secondaryActiveSeconds = Math.max(heroState.secondaryActiveSeconds, 8.4);
    heroState.sprintStamina = MAX_SPRINT_STAMINA;
    heroState.jumpCooldownSeconds = 0;
  }

  private supportNanoSurge(frameEvents: MatchEvent[]): void {
    const player = this.state.player;
    player.health = player.maxHealth;
    this.refillAllAmmo(player);
    this.state.heroState.sprintStamina = MAX_SPRINT_STAMINA;

    for (const bot of this.state.bots) {
      if (!bot.alive) {
        continue;
      }
      const dx = bot.position.x - player.position.x;
      const dz = bot.position.z - player.position.z;
      if (dx * dx + dz * dz > 8.2 * 8.2) {
        continue;
      }
      this.applyDamage(player, bot, 58, frameEvents);
    }
  }

  private tryMelee(frameEvents: MatchEvent[]): void {
    const player = this.state.player;
    const heroState = this.state.heroState;
    if (!player.alive || heroState.meleeCooldownSeconds > 0 || heroState.verticalOffset > 0.04) {
      return;
    }

    heroState.meleeCooldownSeconds = 0.68;
    frameEvents.push({ type: 'melee', actorId: player.id });

    const headingX = Math.cos(player.facingYaw);
    const headingZ = Math.sin(player.facingYaw);
    for (const bot of this.state.bots) {
      if (!bot.alive) {
        continue;
      }

      const dx = bot.position.x - player.position.x;
      const dz = bot.position.z - player.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance > MELEE_RANGE) {
        continue;
      }

      const normalizedDx = distance > 0 ? dx / distance : headingX;
      const normalizedDz = distance > 0 ? dz / distance : headingZ;
      const forwardDot = normalizedDx * headingX + normalizedDz * headingZ;
      if (forwardDot < MELEE_FRONT_DOT_THRESHOLD) {
        continue;
      }

      const falloff = 1 - distance / MELEE_RANGE;
      const damage = Math.round(34 + 28 * falloff);
      this.applyDamage(player, bot, damage, frameEvents);
    }
  }

  private movePlayer(player: FighterState, dt: number): void {
    const forwardX = Math.cos(player.facingYaw);
    const forwardZ = Math.sin(player.facingYaw);
    const rightX = Math.cos(player.facingYaw + Math.PI / 2);
    const rightZ = Math.sin(player.facingYaw + Math.PI / 2);

    let moveX = forwardX * this.input.moveForward + rightX * this.input.moveRight;
    let moveZ = forwardZ * this.input.moveForward + rightZ * this.input.moveRight;

    const mag = Math.hypot(moveX, moveZ);
    if (mag > 0) {
      moveX /= mag;
      moveZ /= mag;
    }

    const hero = getHeroSpec(this.state.heroState.heroId);
    const moveInputMagnitude = Math.min(1, Math.hypot(this.input.moveForward, this.input.moveRight));
    const weapon = this.weaponSpecs[player.weapon];
    const heroState = this.state.heroState;
    const crouching = Boolean(this.input.crouch) && heroState.verticalOffset <= 0.02;
    const aiming = Boolean(this.input.aim) && heroState.verticalOffset <= 0.02 && !Boolean(this.input.sprint);
    heroState.crouching = crouching;
    heroState.aiming = aiming;
    let movementMultiplier = hero.moveSpeedMultiplier;

    if (hero.id === 'striker' && this.state.heroState.secondaryActiveSeconds > 0) {
      movementMultiplier *= 1.2;
    }
    if (hero.id === 'striker' && this.state.heroState.ultimateActiveSeconds > 0) {
      movementMultiplier *= 1.26;
    }
    if (crouching) {
      movementMultiplier *= 0.64;
    }
    if (aiming) {
      movementMultiplier *= 0.82;
    }

    if (this.input.sprint && !crouching && !aiming) {
      if (moveInputMagnitude > 0.05 && heroState.sprintStamina > 0) {
        const spent = hero.sprintDrainPerSecond * dt;
        heroState.sprintStamina = Math.max(0, heroState.sprintStamina - spent);
        movementMultiplier *= hero.sprintBoostMultiplier;
        heroState.sprinting = true;
      } else {
        heroState.sprinting = false;
      }
    } else {
      const recovered = hero.sprintRecoverPerSecond * dt * (crouching ? 0.88 : 1);
      heroState.sprintStamina = Math.min(
        MAX_SPRINT_STAMINA,
        heroState.sprintStamina + recovered
      );
      heroState.sprinting = false;
    }

    const movement = PLAYER_MOVE_SPEED * weapon.moveSpeedMultiplier * movementMultiplier * dt;

    this.moveWithCollision(player, moveX * movement, moveZ * movement);
  }

  private updateBot(bot: FighterState, dt: number, frameEvents: MatchEvent[]): void {
    if (!bot.alive || !this.state.player.alive || this.state.roundOver) {
      return;
    }

    const profile = this.botProfiles.get(bot.id) ?? BOT_DIFFICULTY_PROFILES[this.settings.botDifficulty];
    const toPlayerX = this.state.player.position.x - bot.position.x;
    const toPlayerZ = this.state.player.position.z - bot.position.z;
    const distance = Math.hypot(toPlayerX, toPlayerZ);

    if (distance === 0) {
      return;
    }

    const dirX = toPlayerX / distance;
    const dirZ = toPlayerZ / distance;

    bot.facingYaw = Math.atan2(dirZ, dirX);
    const weapon = this.weaponSpecs[bot.weapon];
    const hasLineOfSightBeforeMove = this.hasLineOfSight(bot.position, this.state.player.position, weapon.range + 4);
    const peekState = this.nextBotPeekState(bot, dt, profile, hasLineOfSightBeforeMove);

    // --- Waypoint pathfinding: steer toward next waypoint when LOS is blocked ---
    let steerX = dirX;
    let steerZ = dirZ;
    if (!hasLineOfSightBeforeMove) {
      const pathCooldownLeft = (this.botPathCooldown.get(bot.id) ?? 0) - dt;
      this.botPathCooldown.set(bot.id, Math.max(0, pathCooldownLeft));
      if (pathCooldownLeft <= 0) {
        const newPath = this.waypointGraph.findPath(bot.position, this.state.player.position);
        this.botPathCache.set(bot.id, newPath);
        this.botPathCooldown.set(bot.id, BOT_PATH_RECOMPUTE_INTERVAL);
      }
      const cachedPath = this.botPathCache.get(bot.id) ?? [];
      if (cachedPath.length > 0) {
        const wpDx = cachedPath[0].x - bot.position.x;
        const wpDz = cachedPath[0].z - bot.position.z;
        const wpDist = Math.hypot(wpDx, wpDz);
        if (wpDist < 0.6) {
          cachedPath.shift();
        }
        if (cachedPath.length > 0) {
          const wp = cachedPath[0];
          const dx2 = wp.x - bot.position.x;
          const dz2 = wp.z - bot.position.z;
          const d2 = Math.hypot(dx2, dz2);
          if (d2 > 0) {
            steerX = dx2 / d2;
            steerZ = dz2 / d2;
          }
        }
      }
    } else {
      // Has LOS — clear stale path so it recomputes fresh when blocked again.
      this.botPathCache.set(bot.id, []);
      this.botPathCooldown.set(bot.id, 0);
    }

    let moveForward = distance > profile.stopDistance ? 1 : -0.1;
    if (distance < profile.retreatDistance) {
      moveForward = -0.35;
    }

    const cadenceStrafeDirection = this.nextBotStrafeDirection(bot, dt, profile);
    if (peekState.phase === 'cover') {
      moveForward = Math.min(moveForward, -0.24);
    } else if (!hasLineOfSightBeforeMove) {
      moveForward = Math.max(moveForward, 0.42);
    }

    const tacticalStrafeDrive =
      peekState.phase === 'peek'
        ? peekState.side * 0.72 + cadenceStrafeDirection * 0.28
        : -peekState.side * 0.58 + cadenceStrafeDirection * 0.42;
    const strafeWeight = profile.strafeWeight * (peekState.phase === 'peek' ? 1.06 : 0.64);
    const strafeX = -steerZ * strafeWeight * tacticalStrafeDrive;
    const strafeZ = steerX * strafeWeight * tacticalStrafeDrive;

    let moveX = steerX * moveForward + strafeX;
    let moveZ = steerZ * moveForward + strafeZ;

    const moveMagnitude = Math.hypot(moveX, moveZ);
    if (moveMagnitude > 0) {
      moveX /= moveMagnitude;
      moveZ /= moveMagnitude;
    }

    const movement = BOT_MOVE_SPEED * profile.moveSpeedMultiplier * weapon.moveSpeedMultiplier * dt;
    this.moveWithCollision(bot, moveX * movement, moveZ * movement);

    const postMoveDx = this.state.player.position.x - bot.position.x;
    const postMoveDz = this.state.player.position.z - bot.position.z;
    const postMoveDistance = Math.hypot(postMoveDx, postMoveDz);
    const hasLineOfSightAfterMove = this.hasLineOfSight(bot.position, this.state.player.position, weapon.range);
    const readyIn = Math.max(0, (this.botReactionCooldown.get(bot.id) ?? 0) - dt);
    this.botReactionCooldown.set(bot.id, readyIn);

    if (postMoveDistance <= weapon.range && hasLineOfSightAfterMove) {
      const canTakeShot = peekState.phase === 'peek' || postMoveDistance <= profile.retreatDistance + 0.75;
      if (readyIn <= BOT_REACTION_EPSILON) {
        if (canTakeShot) {
          const aimYaw = bot.facingYaw + this.rng.range(-profile.aimJitter, profile.aimJitter);
          this.tryFire(bot, aimYaw, frameEvents);
          this.botReactionCooldown.set(bot.id, profile.reactionDelaySeconds);
        }
      }
    }
  }

  private moveWithCollision(
    fighter: FighterState,
    deltaX: number,
    deltaZ: number,
    options: MovementCollisionOptions = {}
  ): void {
    const totalDistance = Math.hypot(deltaX, deltaZ);
    if (totalDistance === 0) {
      return;
    }

    const collideWithFighters = options.collideWithFighters ?? true;
    const stepCount = clampInt(
      Math.ceil(totalDistance / MOVE_SUBSTEP_DISTANCE),
      1,
      MAX_MOVE_SUBSTEPS
    );
    const stepX = deltaX / stepCount;
    const stepZ = deltaZ / stepCount;

    for (let step = 0; step < stepCount; step += 1) {
      this.moveWithCollisionStep(fighter, stepX, stepZ, collideWithFighters);
    }
  }

  private nextBotStrafeDirection(bot: FighterState, dt: number, profile: BotDifficultyProfile): 1 | -1 {
    const state = this.botStrafeState.get(bot.id);
    if (!state) {
      const fallbackDirection: 1 | -1 = this.rng.next() > 0.5 ? 1 : -1;
      this.botStrafeState.set(bot.id, {
        direction: fallbackDirection,
        holdSeconds: this.rng.range(profile.strafeHoldMinSeconds, profile.strafeHoldMaxSeconds)
      });
      return fallbackDirection;
    }

    state.holdSeconds -= dt;
    if (state.holdSeconds <= 0) {
      if (this.rng.next() > 0.56) {
        state.direction = state.direction === 1 ? -1 : 1;
      }
      state.holdSeconds = this.rng.range(profile.strafeHoldMinSeconds, profile.strafeHoldMaxSeconds);
    }

    return state.direction;
  }

  private nextBotPeekState(
    bot: FighterState,
    dt: number,
    profile: BotDifficultyProfile,
    hasLineOfSight: boolean
  ): BotPeekState {
    const state = this.botPeekState.get(bot.id);
    if (!state) {
      const fallbackState: BotPeekState = {
        side: this.rng.next() > 0.5 ? 1 : -1,
        phase: 'peek',
        holdSeconds: this.rng.range(profile.peekHoldMinSeconds, profile.peekHoldMaxSeconds)
      };
      this.botPeekState.set(bot.id, fallbackState);
      return fallbackState;
    }

    state.holdSeconds -= dt;
    if (!hasLineOfSight && state.phase === 'cover') {
      state.holdSeconds -= dt * 0.9;
    }

    if (state.holdSeconds <= 0) {
      if (state.phase === 'peek') {
        state.phase = 'cover';
        state.holdSeconds = this.rng.range(profile.coverHoldMinSeconds, profile.coverHoldMaxSeconds);
      } else {
        if (this.rng.next() > 0.58) {
          state.side = state.side === 1 ? -1 : 1;
        }
        state.phase = 'peek';
        state.holdSeconds = this.rng.range(profile.peekHoldMinSeconds, profile.peekHoldMaxSeconds);
      }
    }

    return state;
  }

  private moveWithCollisionStep(
    fighter: FighterState,
    stepX: number,
    stepZ: number,
    collideWithFighters: boolean
  ): void {
    const targetPosition = {
      x: fighter.position.x + stepX,
      z: fighter.position.z + stepZ
    };

    if (this.canOccupyPosition(fighter, targetPosition, collideWithFighters)) {
      fighter.position = targetPosition;
      fighter.position = clampToBounds(fighter.position, fighter.radius, this.settings.map);
      return;
    }

    const positionX = { x: fighter.position.x + stepX, z: fighter.position.z };

    if (this.canOccupyPosition(fighter, positionX, collideWithFighters)) {
      fighter.position.x = positionX.x;
    }

    const positionZ = { x: fighter.position.x, z: fighter.position.z + stepZ };

    if (this.canOccupyPosition(fighter, positionZ, collideWithFighters)) {
      fighter.position.z = positionZ.z;
    }

    fighter.position = resolveWallPenetration(fighter.position, fighter.radius, this.settings.map);
    fighter.position = clampToBounds(fighter.position, fighter.radius, this.settings.map);
  }

  private canOccupyPosition(
    fighter: FighterState,
    position: Vec2,
    collideWithFighters: boolean
  ): boolean {
    if (circleCollidesWithMap(position, fighter.radius, this.settings.map)) {
      return false;
    }

    if (!collideWithFighters) {
      return true;
    }

    return !this.circleCollidesWithOtherFighters(fighter, position);
  }

  private circleCollidesWithOtherFighters(fighter: FighterState, position: Vec2): boolean {
    const collidesWith = (other: FighterState): boolean => {
      if (!other.alive || other.id === fighter.id) {
        return false;
      }

      const dx = position.x - other.position.x;
      const dz = position.z - other.position.z;
      const minDistance = fighter.radius + other.radius - SEPARATION_EPSILON;
      return dx * dx + dz * dz < minDistance * minDistance;
    };

    if (this.state.player.alive && collidesWith(this.state.player)) {
      return true;
    }

    for (const bot of this.state.bots) {
      if (collidesWith(bot)) {
        return true;
      }
    }

    return false;
  }

  private resolveFighterOverlaps(): void {
    const fighters = this.collectAliveFighters();
    if (fighters.length < 2) {
      return;
    }

    for (let iteration = 0; iteration < FIGHTER_SEPARATION_ITERATIONS; iteration += 1) {
      let changed = false;

      for (let i = 0; i < fighters.length - 1; i += 1) {
        for (let j = i + 1; j < fighters.length; j += 1) {
          if (this.separateFighterPair(fighters[i], fighters[j])) {
            changed = true;
          }
        }
      }

      if (!changed) {
        return;
      }
    }
  }

  private resolveAllWallPenetrations(): void {
    const map = this.settings.map;
    for (const fighter of this.collectAliveFighters()) {
      fighter.position = resolveWallPenetration(fighter.position, fighter.radius, map);
    }
  }

  private collectAliveFighters(): FighterState[] {
    const fighters: FighterState[] = [];
    if (this.state.player.alive) {
      fighters.push(this.state.player);
    }
    for (const bot of this.state.bots) {
      if (bot.alive) {
        fighters.push(bot);
      }
    }
    return fighters;
  }

  private separateFighterPair(a: FighterState, b: FighterState): boolean {
    const deltaX = b.position.x - a.position.x;
    const deltaZ = b.position.z - a.position.z;
    const centerDistance = Math.hypot(deltaX, deltaZ);
    const minimumDistance = a.radius + b.radius;

    if (centerDistance >= minimumDistance) {
      return false;
    }

    let normalX: number;
    let normalZ: number;
    if (centerDistance < SEPARATION_EPSILON) {
      ({ x: normalX, z: normalZ } = this.chooseCoincidentSeparationNormal(a.position));
    } else {
      normalX = deltaX / centerDistance;
      normalZ = deltaZ / centerDistance;
    }

    const overlap = minimumDistance - centerDistance;
    const splitCorrection = overlap * 0.5;
    let resolvedDistance = 0;

    resolvedDistance += this.pushFighterAlongNormal(a, -normalX, -normalZ, splitCorrection);
    resolvedDistance += this.pushFighterAlongNormal(b, normalX, normalZ, splitCorrection);

    let remainingOverlap = overlap - resolvedDistance;
    if (remainingOverlap > SEPARATION_EPSILON) {
      resolvedDistance += this.pushFighterAlongNormal(a, -normalX, -normalZ, remainingOverlap);
      remainingOverlap = overlap - resolvedDistance;
    }
    if (remainingOverlap > SEPARATION_EPSILON) {
      resolvedDistance += this.pushFighterAlongNormal(b, normalX, normalZ, remainingOverlap);
    }

    const updatedDeltaX = b.position.x - a.position.x;
    const updatedDeltaZ = b.position.z - a.position.z;
    const updatedDistance = Math.hypot(updatedDeltaX, updatedDeltaZ);
    return updatedDistance > centerDistance + SEPARATION_EPSILON;
  }

  private pushFighterAlongNormal(
    fighter: FighterState,
    normalX: number,
    normalZ: number,
    desiredDistance: number
  ): number {
    if (desiredDistance <= 0) {
      return 0;
    }

    const startX = fighter.position.x;
    const startZ = fighter.position.z;
    this.moveWithCollision(fighter, normalX * desiredDistance, normalZ * desiredDistance, {
      collideWithFighters: false
    });

    const movedX = fighter.position.x - startX;
    const movedZ = fighter.position.z - startZ;
    const movedAlongNormal = movedX * normalX + movedZ * normalZ;
    return Math.max(0, movedAlongNormal);
  }

  private chooseCoincidentSeparationNormal(position: Vec2): Vec2 {
    const map = this.settings.map;
    const centerX = (map.bounds.minX + map.bounds.maxX) * 0.5;
    const centerZ = (map.bounds.minZ + map.bounds.maxZ) * 0.5;
    const toCenterX = centerX - position.x;
    const toCenterZ = centerZ - position.z;
    const toCenterLength = Math.hypot(toCenterX, toCenterZ);

    if (toCenterLength > SEPARATION_EPSILON) {
      return {
        x: toCenterX / toCenterLength,
        z: toCenterZ / toCenterLength
      };
    }

    const randomAngle = this.rng.range(0, Math.PI * 2);
    return {
      x: Math.cos(randomAngle),
      z: Math.sin(randomAngle)
    };
  }

  private switchWeapon(fighter: FighterState, weapon: WeaponId): void {
    if (!fighter.alive || fighter.weapon === weapon) {
      return;
    }

    fighter.weapon = weapon;
  }

  private startReload(fighter: FighterState): void {
    const activeWeapon = fighter.weapon;
    const activeState = fighter.arsenal[activeWeapon];
    const spec = this.weaponSpecs[activeWeapon];

    if (activeState.reloadSecondsLeft > 0 || activeState.ammoInMag >= spec.magazine || activeState.reserveAmmo <= 0) {
      return;
    }

    activeState.reloadSecondsLeft = spec.reloadSeconds;
  }

  private finishReload(fighter: FighterState, weaponId: WeaponId): void {
    const state = fighter.arsenal[weaponId];
    const spec = this.weaponSpecs[weaponId];

    if (state.reserveAmmo <= 0) {
      return;
    }

    const capacity = spec.magazine - state.ammoInMag;
    if (capacity <= 0) {
      return;
    }

    const transfer = Math.min(capacity, state.reserveAmmo);
    state.ammoInMag += transfer;
    state.reserveAmmo -= transfer;
  }

  private getPlayerFireRateMultiplier(shooter: FighterState): number {
    if (shooter.id !== this.state.player.id) {
      return 1;
    }

    const heroState = this.state.heroState;
    let multiplier = 1;
    if (heroState.heroId === 'striker' && heroState.ultimateActiveSeconds > 0) {
      multiplier *= 1.58;
    } else if (heroState.heroId === 'striker' && heroState.secondaryActiveSeconds > 0) {
      multiplier *= 1.34;
    }
    if (heroState.aiming) {
      multiplier *= 0.92;
    }
    return multiplier;
  }

  private getPlayerDamageMultiplier(shooter: FighterState): number {
    if (shooter.id !== this.state.player.id) {
      return 1;
    }

    const heroState = this.state.heroState;
    if (heroState.heroId === 'striker' && heroState.ultimateActiveSeconds > 0) {
      return 1.18;
    }
    return 1;
  }

  private getPlayerSpreadMultiplier(shooter: FighterState): number {
    if (shooter.id !== this.state.player.id) {
      return 1;
    }

    const heroState = this.state.heroState;
    let multiplier = 1;
    if (heroState.crouching) {
      multiplier *= 0.72;
    }
    if (heroState.aiming) {
      multiplier *= 0.62;
    }
    return multiplier;
  }

  private tryFire(shooter: FighterState, yaw: number, frameEvents: MatchEvent[]): void {
    if (!shooter.alive) {
      return;
    }

    const weaponId = shooter.weapon;
    const weapon = this.weaponSpecs[weaponId];
    const runtime = shooter.arsenal[weaponId];

    if (runtime.reloadSecondsLeft > 0 || runtime.cooldownSeconds > 0) {
      return;
    }

    if (runtime.ammoInMag <= 0) {
      this.startReload(shooter);
      return;
    }

    runtime.ammoInMag -= 1;
    runtime.cooldownSeconds = 1 / (weapon.fireRate * this.getPlayerFireRateMultiplier(shooter));
    const spreadMultiplier = this.getPlayerSpreadMultiplier(shooter);

    frameEvents.push({ type: 'fire', actorId: shooter.id, weapon: weaponId });

    for (let pellet = 0; pellet < weapon.pellets; pellet += 1) {
      const spread =
        this.rng.range(-weapon.spread, weapon.spread) * spreadMultiplier +
        this.rng.range(-weapon.recoil, weapon.recoil) * spreadMultiplier;
      const pelletYaw = yaw + spread;

      const trace = this.traceShot(shooter.team, shooter.position, pelletYaw, weapon.range, frameEvents);
      if (!trace) {
        continue;
      }

      const damageMultiplier = 1 - Math.min(0.35, trace.distance / weapon.range * 0.35);
      const headshotMultiplier = trace.headshot ? HEADSHOT_MULTIPLIER : 1;
      const penaltyMultiplier = trace.penetrated ? PENETRATION_DAMAGE_FACTOR : 1;
      const damage = Math.max(1, Math.round(
        weapon.damage * damageMultiplier * headshotMultiplier * penaltyMultiplier * this.getPlayerDamageMultiplier(shooter)
      ));

      this.applyDamage(shooter, trace.target, damage, frameEvents, trace.headshot);
    }
  }

  private traceShot(
    team: Team,
    origin: Vec2,
    yaw: number,
    range: number,
    frameEvents: MatchEvent[]
  ): { target: FighterState; distance: number; headshot: boolean; penetrated: boolean } | null {
    const directionX = Math.cos(yaw);
    const directionZ = Math.sin(yaw);
    const map = this.settings.map;
    const enemies = team === 'player' ? this.state.bots : [this.state.player];
    let penetrated = false;

    for (let distance = 0; distance <= range; distance += TRACE_STEP) {
      const point = {
        x: origin.x + directionX * distance,
        z: origin.z + directionZ * distance
      };

      if (pointInsideAnyWall(point, map)) {
        const hitWall = this.findWallAtPoint(point);
        if (hitWall && wallThickness(hitWall) <= THIN_WALL_THRESHOLD && !penetrated) {
          penetrated = true;
          const skipDist = wallThickness(hitWall) + TRACE_STEP;
          distance += skipDist;
          frameEvents.push({ type: 'wall-hit', position: { ...point }, yaw });
          continue;
        }
        if (!penetrated) {
          frameEvents.push({ type: 'wall-hit', position: { ...point }, yaw });
        }
        return null;
      }

      for (const enemy of enemies) {
        if (!enemy.alive) {
          continue;
        }

        const dx = point.x - enemy.position.x;
        const dz = point.z - enemy.position.z;
        const distSq = dx * dx + dz * dz;
        if (distSq <= enemy.radius * enemy.radius) {
          const headshot = distSq <= (enemy.radius * HEADSHOT_RADIUS_FACTOR) ** 2;
          return { target: enemy, distance, headshot, penetrated };
        }
      }
    }

    return null;
  }

  private findWallAtPoint(point: Vec2): import('./types').WallRect | null {
    for (const wall of this.settings.map.walls) {
      if (point.x >= wall.xMin && point.x <= wall.xMax && point.z >= wall.zMin && point.z <= wall.zMax) {
        return wall;
      }
    }
    return null;
  }

  private hasLineOfSight(from: Vec2, to: Vec2, maxDistance: number): boolean {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const distance = Math.hypot(dx, dz);

    if (distance > maxDistance || distance === 0) {
      return false;
    }

    const directionX = dx / distance;
    const directionZ = dz / distance;

    for (let sampled = TRACE_STEP; sampled < distance; sampled += TRACE_STEP) {
      const point = {
        x: from.x + directionX * sampled,
        z: from.z + directionZ * sampled
      };
      if (pointInsideAnyWall(point, this.settings.map)) {
        return false;
      }
    }

    return true;
  }

  private applyDamage(
    shooter: FighterState,
    target: FighterState,
    damage: number,
    frameEvents: MatchEvent[],
    headshot = false
  ): void {
    if (!target.alive || damage <= 0) {
      return;
    }

    const finalDamage = this.resolveIncomingDamage(target, damage);
    target.health = Math.max(0, target.health - finalDamage);

    if (shooter.id === this.state.player.id && target.id !== shooter.id) {
      this.addUltimateCharge(finalDamage * 0.35);
    } else if (target.id === this.state.player.id && shooter.id !== target.id) {
      this.addUltimateCharge(finalDamage * 0.16);
    }

    frameEvents.push({
      type: 'hit',
      actorId: shooter.id,
      targetId: target.id,
      damage: finalDamage,
      remainingHealth: target.health,
      headshot
    });

    if (target.health === 0 && target.alive) {
      target.alive = false;
      target.deaths += 1;
      shooter.kills += 1;
      if (shooter.id === this.state.player.id) {
        this.addUltimateCharge(22);
      }
      frameEvents.push({ type: 'death', actorId: shooter.id, targetId: target.id });

      // Ammo resupply on player kill
      if (shooter.id === this.state.player.id && target.team === 'bot') {
        const amounts: Record<string, number> = {};
        const currentWeapon = shooter.weapon;
        for (const wid of WEAPON_IDS) {
          const spec = this.weaponSpecs[wid];
          const rt = shooter.arsenal[wid];
          const pct = wid === currentWeapon ? 0.5 : 0.25;
          const restore = Math.ceil(spec.magazine * pct);
          const capped = Math.min(restore, spec.reserve - rt.reserveAmmo);
          if (capped > 0) {
            rt.reserveAmmo += capped;
            amounts[wid] = capped;
          }
        }
        if (Object.keys(amounts).length > 0) {
          frameEvents.push({ type: 'resupply', actorId: shooter.id, amounts });
        }
      }
    }
  }

  private resolveIncomingDamage(target: FighterState, baseDamage: number): number {
    let damage = baseDamage;

    if (
      target.id === this.state.player.id &&
      this.state.heroState.heroId === 'vanguard' &&
      this.state.heroState.secondaryActiveSeconds > 0
    ) {
      damage *= 0.62;
    }
    if (
      target.id === this.state.player.id &&
      this.state.heroState.heroId === 'vanguard' &&
      this.state.heroState.ultimateActiveSeconds > 0
    ) {
      damage *= 0.68;
    }

    return Math.max(1, Math.round(damage));
  }

  private addUltimateCharge(delta: number): void {
    if (!this.state.player.alive || delta <= 0) {
      return;
    }

    const heroState = this.state.heroState;
    heroState.ultimateCharge = clamp(heroState.ultimateCharge + delta, 0, MAX_ULTIMATE_CHARGE);
  }

  private refillAllAmmo(fighter: FighterState): void {
    for (const weaponId of WEAPON_IDS) {
      const spec = this.weaponSpecs[weaponId];
      const runtime = fighter.arsenal[weaponId];
      runtime.ammoInMag = spec.magazine;
      runtime.reserveAmmo = spec.reserve;
      runtime.reloadSecondsLeft = 0;
    }
  }

  private tickWaveMode(dt: number, frameEvents: MatchEvent[]): void {
    if (!this.settings.waveMode || this.state.roundOver) {
      return;
    }

    const aliveBots = this.state.bots.filter((bot) => bot.alive).length;

    if (aliveBots > 0) {
      this.state.waveDelaySeconds = 0;
      return;
    }

    this.state.waveDelaySeconds += dt;

    if (this.state.waveDelaySeconds < WAVE_DELAY_SECONDS) {
      return;
    }

    this.state.waveDelaySeconds = 0;
    this.state.waveNumber += 1;

    const map = this.settings.map;
    const nextBotCount = Math.min(
      this.settings.botCount + (this.state.waveNumber - 1),
      WAVE_MAX_BOTS,
      map.botSpawns.length,
    );

    const baseProfile = BOT_DIFFICULTY_PROFILES[this.settings.botDifficulty];
    const newBots: FighterState[] = [];

    for (let i = 0; i < nextBotCount; i += 1) {
      const spawn = map.botSpawns[i % map.botSpawns.length];
      const botWeapon: WeaponId = WEAPON_IDS[i % WEAPON_IDS.length];
      const botId = `bot-w${this.state.waveNumber}-${i + 1}`;
      const bot = this.createFighter("bot", botId, spawn, 100, botWeapon);
      const varianceRng = new SeededRng(
        Math.imul(this.settings.seed, 1000003) +
          Math.imul(this.state.waveNumber * 100 + i + 1, 2654435761),
      );
      const profile = applyProfileVariance(baseProfile, varianceRng);
      newBots.push(bot);
      this.botProfiles.set(bot.id, profile);
      this.botReactionCooldown.set(bot.id, 0);
      this.botStrafeState.set(bot.id, {
        direction: this.rng.next() > 0.5 ? 1 : -1,
        holdSeconds: this.rng.range(profile.strafeHoldMinSeconds, profile.strafeHoldMaxSeconds),
      });
      this.botPeekState.set(bot.id, {
        side: this.rng.next() > 0.5 ? 1 : -1,
        phase: "peek",
        holdSeconds: this.rng.range(profile.peekHoldMinSeconds, profile.peekHoldMaxSeconds),
      });
    }

    this.state.bots = newBots;
    frameEvents.push({
      type: "wave-start",
      waveNumber: this.state.waveNumber,
      botCount: nextBotCount,
    });
  }

  private evaluateRoundEnd(frameEvents: MatchEvent[]): void {
    if (this.state.roundOver) {
      return;
    }

    const timeLeft = this.state.roundSeconds - this.state.elapsedSeconds;
    const aliveBots = this.state.bots.filter((bot) => bot.alive).length;

    if (!this.state.player.alive) {
      this.finishRound('defeat', 'player-eliminated', frameEvents);
      return;
    }

    if (aliveBots === 0 && !this.settings.waveMode) {
      this.finishRound('victory', 'all-bots-eliminated', frameEvents);
      return;
    }

    if (timeLeft <= 0) {
      this.finishRound(this.settings.waveMode ? 'victory' : 'defeat', 'time-expired', frameEvents);
    }
  }

  private finishRound(result: RoundResult, reason: string, frameEvents: MatchEvent[]): void {
    this.state.roundOver = true;
    this.state.result = result;
    this.state.resultReason = reason;
    frameEvents.push({ type: 'round-end', result, reason });
  }
}

function createWeaponRuntime(spec: WeaponSpec): WeaponRuntime {
  return {
    ammoInMag: spec.magazine,
    reserveAmmo: spec.reserve,
    cooldownSeconds: 0,
    reloadSecondsLeft: 0
  };
}

function cloneFighter(fighter: FighterState): FighterState {
  return {
    ...fighter,
    position: { ...fighter.position },
    arsenal: {
      pistol: { ...fighter.arsenal.pistol },
      rifle: { ...fighter.arsenal.rifle },
      shotgun: { ...fighter.arsenal.shotgun },
      sniper: { ...fighter.arsenal.sniper },
      smg: { ...fighter.arsenal.smg }
    }
  };
}

function cloneHeroState(heroState: HeroRuntimeState): HeroRuntimeState {
  return {
    heroId: heroState.heroId,
    primaryCooldownSeconds: heroState.primaryCooldownSeconds,
    secondaryCooldownSeconds: heroState.secondaryCooldownSeconds,
    primaryActiveSeconds: heroState.primaryActiveSeconds,
    secondaryActiveSeconds: heroState.secondaryActiveSeconds,
    ultimateCharge: heroState.ultimateCharge,
    ultimateActiveSeconds: heroState.ultimateActiveSeconds,
    sprintStamina: heroState.sprintStamina,
    sprinting: heroState.sprinting,
    crouching: heroState.crouching,
    aiming: heroState.aiming,
    meleeCooldownSeconds: heroState.meleeCooldownSeconds,
    verticalOffset: heroState.verticalOffset,
    verticalVelocity: heroState.verticalVelocity,
    jumpCooldownSeconds: heroState.jumpCooldownSeconds
  };
}

function clamp(value: number, min: number, max: number): number {
  const normalized = Number.isFinite(value) ? value : min;
  return Math.max(min, Math.min(max, normalized));
}

function clampInt(value: number, min: number, max: number): number {
  return Math.floor(clamp(value, min, max));
}

function safeAxis(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return clamp(value, -1, 1);
}

function finiteOrFallback(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) ? (value as number) : fallback;
}

function sanitizeBotDifficulty(value: BotDifficulty | undefined): BotDifficulty {
  switch (value) {
    case 'easy':
    case 'normal':
    case 'hard':
      return value;
    default:
      return DEFAULT_SETTINGS.botDifficulty;
  }
}

export function getBotDifficultyTuning(difficulty: BotDifficulty): BotDifficultyTuning {
  const profile = BOT_DIFFICULTY_PROFILES[difficulty];
  return { ...profile };
}

const BOT_PROFILE_VARIANCE = 0.2;

function applyProfileVariance(base: BotDifficultyProfile, rng: SeededRng): BotDifficultyProfile {
  const v = (x: number): number => x * (1 + rng.range(-BOT_PROFILE_VARIANCE, BOT_PROFILE_VARIANCE));
  return {
    moveSpeedMultiplier: v(base.moveSpeedMultiplier),
    stopDistance: v(base.stopDistance),
    retreatDistance: v(base.retreatDistance),
    strafeWeight: v(base.strafeWeight),
    strafeHoldMinSeconds: v(base.strafeHoldMinSeconds),
    strafeHoldMaxSeconds: v(base.strafeHoldMaxSeconds),
    peekHoldMinSeconds: v(base.peekHoldMinSeconds),
    peekHoldMaxSeconds: v(base.peekHoldMaxSeconds),
    coverHoldMinSeconds: v(base.coverHoldMinSeconds),
    coverHoldMaxSeconds: v(base.coverHoldMaxSeconds),
    aimJitter: v(base.aimJitter),
    reactionDelaySeconds: v(base.reactionDelaySeconds)
  };
}

function getHeroAbilityName(hero: ReturnType<typeof getHeroSpec>, slot: HeroAbilitySlot): string {
  if (slot === 'primary') {
    return hero.primary.name;
  }
  if (slot === 'secondary') {
    return hero.secondary.name;
  }
  return hero.ultimate.name;
}
