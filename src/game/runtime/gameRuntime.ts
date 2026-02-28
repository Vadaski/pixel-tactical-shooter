import * as THREE from 'three';
import type { FatalContext } from '../../core/safe';
import { withFailSafe } from '../../core/safe';
import { HERO_IDS, getHeroSpec } from '../heroes';
import { TacticalSimulation } from '../simulation';
import type { AttachmentId, BotDifficulty, HeroId, MatchEvent, MatchSnapshot, PlayerInput, TacticalMap, WeaponId } from '../types';
import { WEAPON_IDS, WEAPONS } from '../weapons';
import type { AudioSystem } from '../systems/audioSystem';
import { DecalSystem } from '../systems/decalSystem';
import { AtmosphereParticles } from '../systems/atmosphereParticles';
import { readGamepad, mergeGamepadInput } from '../systems/gamepadInput';
import type { ContractDef, ContractTracker } from '../contracts';
import { createTracker, updateTracker, evaluateContract, formatContractHud, pickRandomContract } from '../contracts';
import { buildWeaponModel, disposeWeaponModel } from './weaponViewModel';
import { MatchTelemetry, storeReport } from '../systems/telemetry';

export interface RuntimeStartOptions {
  seed: number;
  map: TacticalMap;
  botDifficulty: BotDifficulty;
  botCount: number;
  roundSeconds: number;
  mouseSensitivity: number;
  heroId: HeroId;
  renderScale?: number;
  telemetryEnabled?: boolean;
  attachments?: Partial<Record<WeaponId, AttachmentId | null>>;
}

export interface RuntimeHudState {
  health: number;
  maxHealth: number;
  heroName: string;
  heroTitle: string;
  weaponName: string;
  mapName: string;
  difficulty: BotDifficulty;
  ammoInMag: number;
  magSize: number;
  reserveAmmo: number;
  botsAlive: number;
  timeLeftSeconds: number;
  kills: number;
  deaths: number;
  crosshairGapPx: number;
  hitConfirmStrength: number;
  killConfirmStrength: number;
  damagePulseStrength: number;
  headshotFlashStrength: number;
  momentum: number;
  styleRank: StyleRank;
  score: number;
  streak: number;
  bestStreak: number;
  contractLabel: string;
  contractProgress: number;
  abilityPrimaryName: string;
  abilitySecondaryName: string;
  abilityUltimateName: string;
  abilityPrimaryCooldownSeconds: number;
  abilitySecondaryCooldownSeconds: number;
  abilityUltimateActiveSeconds: number;
  abilityPrimaryActiveSeconds: number;
  abilitySecondaryActiveSeconds: number;
  abilityUltimateCharge: number;
  abilityUltimateReady: boolean;
  sprintStamina: number;
  sprinting: boolean;
  crouching: boolean;
  aiming: boolean;
  meleeCooldownSeconds: number;
  jumpReady: boolean;
  abilityVfxColor: string;
  abilityVfxStrength: number;
  waveNumber: number;
}

export interface RuntimeCallbacks {
  onHudUpdate: (hud: RuntimeHudState) => void;
  onFeedLine: (line: string) => void;
  onRoundEnd: (snapshot: MatchSnapshot) => void;
  onFatal: (context: FatalContext) => void;
  onSnapshotUpdate?: (snapshot: MatchSnapshot) => void;
  onPauseChange?: (paused: boolean) => void;
}

export interface RenderViewport {
  width: number;
  height: number;
  aspect: number;
}

interface RuntimeEffect {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  lifeSeconds: number;
  maxLifeSeconds: number;
  baseScale: number;
}

interface BotVisual {
  root: THREE.Group;
  torsoMaterial: THREE.MeshStandardMaterial;
  accentMaterial: THREE.MeshStandardMaterial;
  phaseOffset: number;
}

interface FrameInputState {
  moveForward: number;
  moveRight: number;
  sprinting: boolean;
  crouching: boolean;
}

export type StyleRank = 'D' | 'C' | 'B' | 'A' | 'S';

interface WorldPalette {
  background: number;
  fog: number;
  sky: number;
  floor: number;
  grid: number;
  wall: number;
  wallAccent: number;
  perimeter: number;
  neonA: number;
  neonB: number;
}

export class GameRuntime {
  private readonly callbacks: RuntimeCallbacks;
  private readonly audio: AudioSystem;
  private readonly container: HTMLElement;

  private simulation: TacticalSimulation | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private loopHandle: number | null = null;
  private botMeshes = new Map<string, BotVisual>();
  private effects = new Set<RuntimeEffect>();
  private readonly decals = new DecalSystem();
  private readonly atmosphere = new AtmosphereParticles();
  private viewWeaponRoot: THREE.Group | null = null;
  private viewWeaponId: WeaponId | null = null;
  private cleanupEvents: Array<() => void> = [];
  private resizeCleanup: (() => void) | null = null;
  private running = false;
  private paused = false;
  private activeRenderScale = 0.75;
  private lastFrameMs = 0;
  private sceneTimeSeconds = 0;
  private yaw = 0;
  private pitch = 0;
  private viewKickPitch = 0;
  private viewKickYaw = 0;
  private viewShakeSeconds = 0;
  private crosshairKick = 0;
  private hitConfirmSeconds = 0;
  private killConfirmSeconds = 0;
  private damagePulseSeconds = 0;
  private headshotFlashSeconds = 0;
  private momentum = 0;
  private score = 0;
  private streak = 0;
  private bestStreak = 0;
  private streakTimeoutSeconds = 0;
  private highestAnnouncedStreak = 0;
  private lastCombatActionSeconds = 0;
  private wasUltimateReady = false;
  private roundDurationSeconds = 90;
  private contractTargetKills = 0;
  private contractDeadlineSeconds = 0;
  private contractCompleted = false;
  private contractExpired = false;
  private varietyContract: ContractDef | null = null;
  private varietyTracker: ContractTracker | null = null;
  private varietyContractCompleted = false;
  private varietyContractFailed = false;
  private frameInput: FrameInputState = { moveForward: 0, moveRight: 0, sprinting: false, crouching: false };
  private activeMap: TacticalMap | null = null;
  private activeDifficulty: BotDifficulty = 'normal';
  private currentHeroId: HeroId = 'vanguard';
  private currentWeaponId: WeaponId = 'rifle';
  private mouseDown = false;
  private mouseAimDown = false;
  private pendingReload = false;
  private pendingMelee = false;
  private pendingJump = false;
  private pendingAbilityPrimary = false;
  private pendingAbilitySecondary = false;
  private pendingAbilityUltimate = false;
  private pendingHeroSwap = false;
  private pendingDirectHeroId: HeroId | null = null;
  private queuedWeapon: WeaponId | null = null;
  private activeActions = new Set<GameplayAction>();
  private continuousActionSource = new Map<string, GameplayAction>();
  private continuousActionCounts = new Map<GameplayAction, number>();
  private telemetry: MatchTelemetry | null = null;

  public constructor(container: HTMLElement, audio: AudioSystem, callbacks: RuntimeCallbacks) {
    this.container = container;
    this.audio = audio;
    this.callbacks = callbacks;
  }

  public start(options: RuntimeStartOptions): void {
    this.stop();

    this.activeMap = options.map;
    this.activeDifficulty = options.botDifficulty;
    this.activeRenderScale = Number.isFinite(options.renderScale) && (options.renderScale as number) > 0
      ? (options.renderScale as number)
      : 0.75;
    this.ensureRenderer();
    this.createWorld(options.map);
    this.handleResize();

    this.simulation = new TacticalSimulation({
      seed: options.seed,
      map: options.map,
      botDifficulty: options.botDifficulty,
      botCount: options.botCount,
      roundSeconds: options.roundSeconds,
      heroId: options.heroId
    });

    const openingSnapshot = this.simulation.getSnapshot();
    this.yaw = openingSnapshot.player.facingYaw;
    this.currentWeaponId = openingSnapshot.player.weapon;
    this.pitch = 0;
    this.sceneTimeSeconds = 0;
    this.viewKickPitch = 0;
    this.viewKickYaw = 0;
    this.viewShakeSeconds = 0;
    this.crosshairKick = 0;
    this.hitConfirmSeconds = 0;
    this.killConfirmSeconds = 0;
    this.damagePulseSeconds = 0;
    this.headshotFlashSeconds = 0;
    this.momentum = 0;
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.streakTimeoutSeconds = 0;
    this.highestAnnouncedStreak = 0;
    this.lastCombatActionSeconds = 0;
    this.wasUltimateReady = false;
    this.roundDurationSeconds = options.roundSeconds;
    this.contractTargetKills = Math.max(1, Math.min(options.botCount, Math.ceil(options.botCount * 0.72)));
    this.contractDeadlineSeconds = clamp(Math.round(options.roundSeconds * 0.6), 18, options.roundSeconds);
    this.contractCompleted = false;
    this.contractExpired = false;
    this.varietyContract = pickRandomContract(options.seed);
    this.varietyTracker = createTracker();
    this.varietyContractCompleted = false;
    this.varietyContractFailed = false;
    this.frameInput = { moveForward: 0, moveRight: 0, sprinting: false, crouching: false };
    this.currentHeroId = options.heroId;

    if (options.telemetryEnabled) {
      this.telemetry = new MatchTelemetry();
      this.telemetry.start({
        seed: options.seed,
        map: options.map,
        botDifficulty: options.botDifficulty,
        botCount: options.botCount,
        roundSeconds: options.roundSeconds,
        playerHealth: 100,
        heroId: options.heroId,
        attachments: options.attachments,
      });
    } else {
      this.telemetry = null;
    }

    this.attachInput(options.mouseSensitivity);
    this.refreshBotMeshes(this.simulation.getSnapshot());

    this.running = true;
    this.lastFrameMs = performance.now();
    this.loopHandle = requestAnimationFrame(this.loop);
  }

  public stop(): void {
    this.running = false;
    this.paused = false;
    this.audio.setPauseMode(false);

    if (this.loopHandle !== null) {
      cancelAnimationFrame(this.loopHandle);
      this.loopHandle = null;
    }

    for (const dispose of this.cleanupEvents) {
      dispose();
    }
    this.cleanupEvents = [];

    if (this.renderer && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }

    this.resetTransientInputState();

    this.decals.detach();
    this.atmosphere.detach();

    if (this.scene) {
      this.disposeScene(this.scene);
    }

    this.botMeshes.clear();
    this.effects.clear();
    this.viewWeaponRoot = null;
    this.viewWeaponId = null;
    this.scene = null;
    this.camera = null;
    this.simulation = null;
    this.activeMap = null;
  }

  public pause(): void {
    if (!this.running || this.paused) {
      return;
    }
    this.paused = true;
    this.audio.setPauseMode(true);
    if (this.renderer && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.callbacks.onPauseChange?.(true);
  }

  public resume(): void {
    if (!this.running || !this.paused) {
      return;
    }
    this.paused = false;
    this.audio.setPauseMode(false);
    this.lastFrameMs = performance.now();
    if (this.renderer) {
      void this.renderer.domElement.requestPointerLock().catch(() => undefined);
    }
    this.callbacks.onPauseChange?.(false);
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public dispose(): void {
    this.stop();
    this.decals.dispose();
    this.atmosphere.dispose();

    if (this.resizeCleanup) {
      this.resizeCleanup();
      this.resizeCleanup = null;
    }

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
      this.renderer = null;
    }

    this.container.innerHTML = '';
  }

  private resetTransientInputState(): void {
    this.activeActions.clear();
    this.continuousActionSource.clear();
    this.continuousActionCounts.clear();
    this.frameInput.moveForward = 0;
    this.frameInput.moveRight = 0;
    this.frameInput.sprinting = false;
    this.frameInput.crouching = false;
    this.mouseDown = false;
    this.mouseAimDown = false;
    this.pendingReload = false;
    this.pendingMelee = false;
    this.pendingJump = false;
    this.pendingAbilityPrimary = false;
    this.pendingAbilitySecondary = false;
    this.pendingAbilityUltimate = false;
    this.pendingHeroSwap = false;
    this.pendingDirectHeroId = null;
    this.queuedWeapon = null;
    this.highestAnnouncedStreak = 0;
    this.wasUltimateReady = false;
  }

  private loop = (timestampMs: number): void => {
    if (!this.running) {
      return;
    }

    withFailSafe(
      'runtime-frame',
      (context) => {
        this.running = false;
        this.callbacks.onFatal(context);
      },
      () => this.frame(timestampMs)
    );

    if (this.running) {
      this.loopHandle = requestAnimationFrame(this.loop);
    }
  };

  private frame(timestampMs: number): void {
    if (!this.simulation || !this.scene || !this.camera || !this.renderer) {
      throw new Error('Runtime not initialized');
    }

    const dt = clamp((timestampMs - this.lastFrameMs) / 1000, 0, 0.05);
    this.lastFrameMs = timestampMs;

    if (this.paused) {
      // When paused: skip simulation advancement and event processing,
      // but still render the frozen scene so the overlay appears over the 3D view.
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.simulation.setInput(this.buildInput());
    const events = this.simulation.step(dt);
    const snapshot = this.simulation.getSnapshot();
    if (this.varietyTracker) {
      updateTracker(this.varietyTracker, events, dt);
    }
    this.processEvents(events, snapshot);
    if (this.telemetry && events.length > 0) {
      const elapsed = this.roundDurationSeconds - snapshot.timeLeftSeconds;
      this.telemetry.recordEvents(events, elapsed);
    }
    this.updateEffects(dt);
    this.decals.update(dt);
    this.atmosphere.update(dt);
    this.updateCameraKick(dt);
    this.syncScene(snapshot);
    this.updateHud(snapshot);
    this.audio.setCombatMix(
      computeCombatMix({
        momentum: this.momentum,
        streak: this.streak,
        roundProgress: 1 - snapshot.timeLeftSeconds / Math.max(1, this.roundDurationSeconds),
        underFire: clamp(this.damagePulseSeconds / 0.24, 0, 1),
        contractCompleted: this.contractCompleted,
        contractExpired: this.contractExpired
      })
    );

    this.renderer.render(this.scene, this.camera);

    if (snapshot.roundOver) {
      this.running = false;
      if (this.telemetry) {
        const result = snapshot.result ?? "draw";
        this.telemetry.finish(result, this.score, null);
        storeReport(this.telemetry.export());
      }
      this.callbacks.onRoundEnd(snapshot);
    }
  }

  private buildInput(): PlayerInput {
    // Read gamepad state (if connected) — apply yaw delta and handle pause toggle.
    const gpResult = readGamepad(this.currentWeaponId);
    if (gpResult) {
      this.yaw += gpResult.input.lookYaw ?? 0;
      if (gpResult.heroSwap) {
        gpResult.input.switchHero = getNextHeroId(this.currentHeroId);
      }
      if (gpResult.pause) {
        if (this.paused) {
          this.resume();
        } else {
          this.pause();
        }
      }
      gpResult.input.lookYaw = 0;
    }

    const moveForward = Number(this.activeActions.has('move-forward')) - Number(this.activeActions.has('move-back'));
    const moveRight = Number(this.activeActions.has('move-right')) - Number(this.activeActions.has('move-left'));
    const sprint = this.activeActions.has('sprint');
    const crouch = this.activeActions.has('crouch');
    const reload = this.pendingReload;
    const melee = this.pendingMelee;
    const jump = this.pendingJump;
    const abilityPrimary = this.pendingAbilityPrimary;
    const abilitySecondary = this.pendingAbilitySecondary;
    const abilityUltimate = this.pendingAbilityUltimate;
    const switchWeapon = this.queuedWeapon;
    let switchHero: HeroId | null = null;
    if (this.pendingDirectHeroId && this.pendingDirectHeroId !== this.currentHeroId) {
      switchHero = this.pendingDirectHeroId;
    } else if (this.pendingHeroSwap) {
      switchHero = getNextHeroId(this.currentHeroId);
    }

    this.pendingReload = false;
    this.pendingMelee = false;
    this.pendingJump = false;
    this.pendingAbilityPrimary = false;
    this.pendingAbilitySecondary = false;
    this.pendingAbilityUltimate = false;
    this.pendingHeroSwap = false;
    this.pendingDirectHeroId = null;
    this.queuedWeapon = null;

    const kbInput: PlayerInput = {
      moveForward,
      moveRight,
      lookYaw: this.yaw,
      fire: this.mouseDown,
      aim: this.mouseAimDown,
      melee,
      reload,
      switchWeapon,
      switchHero,
      sprint,
      crouch,
      jump,
      abilityPrimary,
      abilitySecondary,
      abilityUltimate
    };

    const merged = gpResult ? mergeGamepadInput(kbInput, gpResult.input) : kbInput;

    this.frameInput.moveForward = merged.moveForward;
    this.frameInput.moveRight = merged.moveRight;
    this.frameInput.sprinting = (merged.sprint ?? false) && !(merged.crouch ?? false);
    this.frameInput.crouching = merged.crouch ?? false;

    return merged;
  }

  private processEvents(events: MatchEvent[], snapshot: MatchSnapshot): void {
    this.updateContractState(snapshot);

    for (const event of events) {
      this.audio.emit(event);

      switch (event.type) {
        case 'fire':
          this.lastCombatActionSeconds = 0;
          this.applyFireFeedback(event);
          this.spawnMuzzleEffect(snapshot, event.actorId);
          break;
        case 'melee':
          if (event.actorId === 'player') {
            this.lastCombatActionSeconds = 0;
            this.viewShakeSeconds = Math.max(this.viewShakeSeconds, 0.12);
            this.crosshairKick = clamp(this.crosshairKick + 0.018, 0, 0.08);
            this.addMomentum(5);
            this.score += 14;
            this.spawnMeleeEffect(snapshot, event.actorId);
            this.callbacks.onFeedLine('Melee slash');
          }
          break;
        case 'hit':
          this.spawnHitEffect(snapshot, event.targetId, event.headshot);
          if (event.actorId === 'player') {
            this.lastCombatActionSeconds = 0;
            const hsBonus = event.headshot ? 2 : 1;
            this.hitConfirmSeconds = Math.max(this.hitConfirmSeconds, event.headshot ? 0.25 : 0.15);
            if (event.headshot) {
              this.headshotFlashSeconds = 0.35;
            }
            this.score += 35 * hsBonus;
            this.addMomentum(6 * hsBonus);
          }
          if (event.targetId === 'player') {
            this.lastCombatActionSeconds = 0;
            this.viewShakeSeconds = Math.max(this.viewShakeSeconds, 0.18);
            this.damagePulseSeconds = Math.max(this.damagePulseSeconds, 0.24);
            this.addMomentum(-12);
            this.streakTimeoutSeconds = Math.max(0, this.streakTimeoutSeconds - 1.4);
            if (this.streakTimeoutSeconds === 0) {
              this.streak = 0;
            }
          }
          {
            const hsTag = event.headshot ? ' HEADSHOT' : '';
            this.callbacks.onFeedLine(`${event.actorId} hit ${event.targetId} for ${event.damage}${hsTag}`);
          }
          break;
        case 'death':
          this.spawnDeathEffect(snapshot, event.targetId);
          if (event.actorId === 'player') {
            this.lastCombatActionSeconds = 0;
            this.killConfirmSeconds = Math.max(this.killConfirmSeconds, 0.33);
            this.hitConfirmSeconds = Math.max(this.hitConfirmSeconds, 0.24);
            this.score += 220 + Math.max(0, this.streak - 1) * 65;
            this.streak += 1;
            this.bestStreak = Math.max(this.bestStreak, this.streak);
            this.streakTimeoutSeconds = 8;
            this.addMomentum(24 + Math.min(14, this.streak * 2));
            const streakCallout = resolveStreakCallout(this.streak, this.highestAnnouncedStreak);
            if (streakCallout) {
              this.highestAnnouncedStreak = this.streak;
              this.callbacks.onFeedLine(streakCallout);
              this.killConfirmSeconds = Math.max(this.killConfirmSeconds, 0.4);
            }
            if (this.streak >= 3) {
              this.callbacks.onFeedLine(`Style chain x${this.streak}`);
            }
          }
          if (event.targetId === 'player') {
            this.lastCombatActionSeconds = 0;
            this.score = Math.max(0, this.score - 180);
            this.streak = 0;
            this.streakTimeoutSeconds = 0;
            this.highestAnnouncedStreak = 0;
            this.addMomentum(-34);
          }
          this.callbacks.onFeedLine(`${event.actorId} eliminated ${event.targetId}`);
          break;
        case 'resupply':
          this.callbacks.onFeedLine('AMMO+');
          break;
        case 'wall-hit':
          this.spawnWallHitEffect(event.position, event.yaw);
          this.decals.spawn(event.position, event.yaw);
          break;
        case 'round-end':
          if (event.result === 'victory') {
            this.score += this.contractCompleted ? 420 : 220;
            this.addMomentum(18);
          }
          this.decals.removeAll();
          this.callbacks.onFeedLine(`Round ended: ${event.result}`);
          break;
        case 'ability':
          if (event.actorId === 'player') {
            this.lastCombatActionSeconds = 0;
            const isUltimate = event.slot === 'ultimate';
            this.addMomentum(isUltimate ? 18 : 8);
            this.score += isUltimate ? 120 : 28;
            this.spawnAbilityEffect(snapshot, event);
            this.callbacks.onFeedLine(`${event.abilityName} ${isUltimate ? 'ULTIMATE' : 'activated'}`);
          }
          break;
        case 'hero-swap':
          if (event.actorId === 'player') {
            this.currentHeroId = event.toHeroId;
            this.addMomentum(14);
            this.score += 64;
            this.spawnHeroSwapEffect(snapshot, event);
            const fromHero = getHeroSpec(event.fromHeroId).name;
            const toHero = getHeroSpec(event.toHeroId).name;
            this.callbacks.onFeedLine(`Hero swap: ${fromHero} -> ${toHero}`);
          }
          break;
        case 'wave-start':
          this.addMomentum(12);
          this.score += 80;
          this.callbacks.onFeedLine(`Wave ${event.waveNumber} — ${event.botCount} bots incoming`);
          break;
        default:
          break;
      }
    }
  }

  private updateHud(snapshot: MatchSnapshot): void {
    const player = snapshot.player;
    if (player.weapon !== this.viewWeaponId) {
      this.createViewWeapon(player.weapon);
    }
    this.currentWeaponId = player.weapon;
    const hero = getHeroSpec(snapshot.heroState.heroId);
    this.currentHeroId = snapshot.heroState.heroId;
    const weaponSpec = WEAPONS[player.weapon];
    const weaponState = player.arsenal[player.weapon];
    const moveMagnitude = Math.min(
      1,
      Math.hypot(this.frameInput.moveForward, this.frameInput.moveRight) + (snapshot.heroState.sprinting ? 0.25 : 0)
    );
    const crouchStability = snapshot.heroState.crouching ? 0.78 : 1;
    const adsStability = snapshot.heroState.aiming ? 0.58 : 1;
    const contractState = this.updateContractState(snapshot);
    const styleRank = computeStyleRank(this.momentum, this.streak);
    const ultimateReady = snapshot.heroState.ultimateCharge >= 100;

    if (ultimateReady && !this.wasUltimateReady && snapshot.player.alive && !snapshot.roundOver) {
      this.callbacks.onFeedLine(`${hero.ultimate.name} READY`);
      this.hitConfirmSeconds = Math.max(this.hitConfirmSeconds, 0.22);
      this.spawnUltimateReadyEffect(snapshot);
    }
    this.wasUltimateReady = ultimateReady;

    this.callbacks.onHudUpdate({
      health: player.health,
      maxHealth: player.maxHealth,
      heroName: hero.name,
      heroTitle: hero.title,
      weaponName: weaponSpec.name,
      mapName: this.activeMap?.name ?? 'Unknown Arena',
      difficulty: this.activeDifficulty,
      ammoInMag: weaponState.ammoInMag,
      magSize: weaponSpec.magazine,
      reserveAmmo: weaponState.reserveAmmo,
      botsAlive: snapshot.bots.filter((bot) => bot.alive).length,
      timeLeftSeconds: snapshot.timeLeftSeconds,
      kills: player.kills,
      deaths: player.deaths,
      crosshairGapPx: computeCrosshairGapPx(
        moveMagnitude * crouchStability * adsStability,
        this.crosshairKick * crouchStability * adsStability,
        player.weapon
      ),
      hitConfirmStrength: clamp(this.hitConfirmSeconds / 0.15, 0, 1),
      killConfirmStrength: clamp(this.killConfirmSeconds / 0.33, 0, 1),
      damagePulseStrength: clamp(this.damagePulseSeconds / 0.24, 0, 1),
      headshotFlashStrength: clamp(this.headshotFlashSeconds / 0.35, 0, 1),
      momentum: this.momentum,
      styleRank,
      score: this.score,
      streak: this.streak,
      bestStreak: this.bestStreak,
      contractLabel: contractState.label,
      contractProgress: contractState.progress,
      abilityPrimaryName: hero.primary.name,
      abilitySecondaryName: hero.secondary.name,
      abilityUltimateName: hero.ultimate.name,
      abilityPrimaryCooldownSeconds: snapshot.heroState.primaryCooldownSeconds,
      abilitySecondaryCooldownSeconds: snapshot.heroState.secondaryCooldownSeconds,
      abilityUltimateActiveSeconds: snapshot.heroState.ultimateActiveSeconds,
      abilityPrimaryActiveSeconds: snapshot.heroState.primaryActiveSeconds,
      abilitySecondaryActiveSeconds: snapshot.heroState.secondaryActiveSeconds,
      abilityUltimateCharge: snapshot.heroState.ultimateCharge,
      abilityUltimateReady: ultimateReady,
      sprintStamina: snapshot.heroState.sprintStamina,
      sprinting: snapshot.heroState.sprinting,
      crouching: snapshot.heroState.crouching,
      aiming: snapshot.heroState.aiming,
      meleeCooldownSeconds: snapshot.heroState.meleeCooldownSeconds,
      jumpReady: snapshot.heroState.jumpCooldownSeconds <= 0 && snapshot.heroState.verticalOffset <= 0,
      waveNumber: snapshot.waveNumber,
      ...computeAbilityVfx(
        snapshot.heroState.heroId,
        snapshot.heroState.primaryActiveSeconds,
        snapshot.heroState.secondaryActiveSeconds,
        snapshot.heroState.ultimateActiveSeconds
      )
    });

    this.callbacks.onSnapshotUpdate?.(snapshot);
  }

  private syncScene(snapshot: MatchSnapshot): void {
    if (!this.camera) {
      return;
    }

    const player = snapshot.player;
    const moveMagnitude = Math.min(1, Math.hypot(this.frameInput.moveForward, this.frameInput.moveRight));
    const sprintBlend = snapshot.heroState.sprinting ? 1 : 0;
    const bobAmount = moveMagnitude > 0.05 ? 0.014 : 0.004;
    const bobFrequency = moveMagnitude > 0.05 ? 13 : 7;
    const cameraBob = Math.sin(this.sceneTimeSeconds * bobFrequency) * bobAmount * moveMagnitude;

    const shakeFactor = clamp(this.viewShakeSeconds / 0.24, 0, 1);
    const shakeYaw = Math.sin(this.sceneTimeSeconds * 56) * 0.006 * shakeFactor;
    const shakePitch = Math.cos(this.sceneTimeSeconds * 49) * 0.005 * shakeFactor;
    const strafeLean = clamp(this.frameInput.moveRight, -1, 1) * 0.035;
    const momentumBoost = clamp(this.momentum / 100, 0, 1);
    const jumpOffset = snapshot.heroState.verticalOffset;
    const sprintFovKick = sprintBlend * 2.6;
    const ultimateBlend = clamp(snapshot.heroState.ultimateActiveSeconds / 8.4, 0, 1);
    const crouchBlend = snapshot.heroState.crouching ? 1 : 0;
    const adsBlend = snapshot.heroState.aiming ? 1 : 0;
    const crouchOffset = crouchBlend * 0.32;
    const crouchFov = crouchBlend * 1.2;
    const adsFov = adsBlend * 8.8;

    this.camera.position.set(player.position.x, 1.62 - crouchOffset + jumpOffset + cameraBob, player.position.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = simulationYawToCameraYaw(this.yaw) + this.viewKickYaw + shakeYaw;
    this.camera.rotation.x = clamp(this.pitch + this.viewKickPitch + shakePitch, -1.35, 1.35);
    this.camera.rotation.z = strafeLean + sprintBlend * 0.01;
    this.camera.fov = 74 + momentumBoost * 3.2 + moveMagnitude * 1.6 + sprintFovKick + ultimateBlend * 1.8 - crouchFov - adsFov;
    this.camera.updateProjectionMatrix();

    if (this.viewWeaponRoot) {
      const idleX = Math.sin(this.sceneTimeSeconds * 1.8) * 0.003;
      const idleY = Math.cos(this.sceneTimeSeconds * 2.4) * 0.004;
      const swayX = Math.sin(this.sceneTimeSeconds * 8.4) * 0.016 * moveMagnitude + idleX;
      const swayY = Math.cos(this.sceneTimeSeconds * 7.6) * 0.012 * moveMagnitude + idleY;
      const recoil = clamp(this.crosshairKick * 14.5, 0, 0.24);
      this.viewWeaponRoot.position.set(
        0.36 - adsBlend * 0.29 + swayX * (1 - adsBlend * 0.78),
        -0.34 - adsBlend * 0.06 + swayY * (1 - adsBlend * 0.78) - jumpOffset * 0.18,
        -0.56 + adsBlend * 0.18 + recoil * 0.34
      );
      this.viewWeaponRoot.rotation.set(
        -0.19 - recoil * 0.2 + swayY * 0.2 + adsBlend * 0.06,
        0.29 - swayX * 0.26 - adsBlend * 0.14,
        0.06 + swayX * 0.5 - adsBlend * 0.05
      );
      const coreMaterial = this.viewWeaponRoot.userData.coreMaterial as THREE.MeshStandardMaterial | undefined;
      if (coreMaterial) {
        const abilityGlow = snapshot.heroState.secondaryActiveSeconds > 0 ? 0.42 : 0;
        const ultimateGlow = snapshot.heroState.ultimateActiveSeconds > 0 ? 0.7 : 0;
        coreMaterial.emissiveIntensity = 0.34 + momentumBoost * 0.52 + abilityGlow + ultimateGlow;
      }
    }

    for (const bot of snapshot.bots) {
      const visual = this.botMeshes.get(bot.id);
      if (!visual) {
        continue;
      }

      visual.root.visible = bot.alive;
      if (!bot.alive) {
        continue;
      }

      const hover = Math.sin(this.sceneTimeSeconds * 4.8 + visual.phaseOffset) * 0.035;
      const pulse = 0.56 + Math.sin(this.sceneTimeSeconds * 7 + visual.phaseOffset) * 0.11;

      visual.root.position.set(bot.position.x, hover, bot.position.z);
      visual.root.rotation.y = simulationYawToCameraYaw(bot.facingYaw);
      visual.torsoMaterial.color.setHex(0xc94545);
      visual.accentMaterial.emissiveIntensity = pulse;
    }
  }

  private updateCameraKick(dt: number): void {
    this.sceneTimeSeconds += dt;
    const viewKickDamping = Math.exp(-dt * 14);
    const crosshairDamping = Math.exp(-dt * 12);
    this.viewKickPitch *= viewKickDamping;
    this.viewKickYaw *= viewKickDamping;
    this.crosshairKick *= crosshairDamping;
    this.viewShakeSeconds = Math.max(0, this.viewShakeSeconds - dt);
    this.hitConfirmSeconds = Math.max(0, this.hitConfirmSeconds - dt);
    this.killConfirmSeconds = Math.max(0, this.killConfirmSeconds - dt);
    this.damagePulseSeconds = Math.max(0, this.damagePulseSeconds - dt);
    this.headshotFlashSeconds = Math.max(0, this.headshotFlashSeconds - dt);
    this.lastCombatActionSeconds += dt;
    const idlePenalty = this.lastCombatActionSeconds > 3 ? 4 : 0;
    const decayRate = 9.5 - Math.min(2.1, this.streak * 0.18) + idlePenalty;
    this.momentum = Math.max(0, this.momentum - dt * decayRate);
    if (this.streakTimeoutSeconds > 0) {
      this.streakTimeoutSeconds = Math.max(0, this.streakTimeoutSeconds - dt);
      if (this.streakTimeoutSeconds === 0) {
        this.streak = 0;
        this.highestAnnouncedStreak = 0;
      }
    }
  }

  private updateEffects(dt: number): void {
    if (!this.scene || this.effects.size === 0) {
      return;
    }

    const damp = Math.exp(-dt * 8);
    for (const effect of this.effects) {
      effect.lifeSeconds -= dt;
      if (effect.lifeSeconds <= 0) {
        this.scene.remove(effect.mesh);
        effect.mesh.geometry.dispose();
        (effect.mesh.material as THREE.Material).dispose();
        this.effects.delete(effect);
        continue;
      }

      effect.velocity.multiplyScalar(damp);
      effect.mesh.position.addScaledVector(effect.velocity, dt);

      const lifeRatio = clamp(effect.lifeSeconds / effect.maxLifeSeconds, 0, 1);
      const material = effect.mesh.material as THREE.MeshStandardMaterial;
      material.opacity = lifeRatio;
      const scale = effect.baseScale * (1 + (1 - lifeRatio) * 1.4);
      effect.mesh.scale.setScalar(scale);
    }
  }

  private applyFireFeedback(event: Extract<MatchEvent, { type: 'fire' }>): void {
    if (event.actorId !== 'player') {
      return;
    }

    const weapon = WEAPONS[event.weapon];
    const recoilStrength = clamp(weapon.recoil * 1.8, 0.004, 0.03);
    this.viewKickPitch = clamp(this.viewKickPitch - recoilStrength, -0.18, 0.18);

    const yawSign = weapon.id === 'shotgun' ? 1 : -1;
    this.viewKickYaw = clamp(this.viewKickYaw + yawSign * recoilStrength * 0.35, -0.08, 0.08);
    this.viewShakeSeconds = Math.max(this.viewShakeSeconds, 0.08);
    this.crosshairKick = clamp(this.crosshairKick + recoilStrength * 1.28, 0, 0.068);
  }

  private spawnMuzzleEffect(snapshot: MatchSnapshot, actorId: string): void {
    const position = this.resolveFighterPosition(snapshot, actorId, 1.35);
    if (!position) {
      return;
    }

    // Bright core flash
    this.spawnEffect(position.clone(), 0xffffff, 0.18, 0.05, new THREE.Vector3(0, 0.3, 0));
    // Orange glow
    this.spawnEffect(position.clone(), 0xffc57a, 0.14, 0.08, new THREE.Vector3(0, 1.8, 0));
    // Side sparks
    for (let i = 0; i < 3; i++) {
      const angle = (i / 3) * Math.PI * 2 + this.sceneTimeSeconds * 4;
      this.spawnEffect(
        position.clone(),
        0xffaa44,
        0.06,
        0.1,
        new THREE.Vector3(Math.cos(angle) * 1.2, 2.5, Math.sin(angle) * 1.2)
      );
    }

    // Flash point light
    if (this.scene) {
      const light = new THREE.PointLight(0xffc57a, 3, 8);
      light.position.copy(position);
      this.scene.add(light);
      setTimeout(() => {
        this.scene?.remove(light);
        light.dispose();
      }, 50);
    }
  }

  private spawnHitEffect(snapshot: MatchSnapshot, targetId: string, headshot = false): void {
    const position = this.resolveFighterPosition(snapshot, targetId, 1);
    if (!position) {
      return;
    }

    if (headshot) {
      // Headshot: bright yellow burst
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        this.spawnEffect(
          position.clone().add(new THREE.Vector3(0, 0.5, 0)),
          0xffff44,
          0.1,
          0.2,
          new THREE.Vector3(Math.cos(angle) * 2.2, 2.0 + (i % 3) * 0.4, Math.sin(angle) * 2.2)
        );
      }
      this.spawnEffect(position.clone().add(new THREE.Vector3(0, 0.5, 0)), 0xffffff, 0.25, 0.08, new THREE.Vector3(0, 0.5, 0));
    } else {
      // Normal hit: red-orange impact sparks
      for (let i = 0; i < 5; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.2 + Math.random() * 1.0;
        this.spawnEffect(
          position.clone(),
          i % 2 === 0 ? 0xff6f58 : 0xff4444,
          0.08,
          0.15,
          new THREE.Vector3(Math.cos(angle) * speed, 1.4 + Math.random() * 0.6, Math.sin(angle) * speed)
        );
      }
    }
  }

  private spawnDeathEffect(snapshot: MatchSnapshot, targetId: string): void {
    const base = this.resolveFighterPosition(snapshot, targetId, 0.8);
    if (!base) {
      return;
    }

    // Large burst with more particles
    for (let i = 0; i < 14; i += 1) {
      const angle = (i / 14) * Math.PI * 2;
      const speed = 1.6 + (i % 3) * 0.8;
      const colors = [0xff6644, 0xffaa44, 0xffdd88, 0xff4422];
      const velocity = new THREE.Vector3(Math.cos(angle) * speed, 1.0 + (i % 4) * 0.5, Math.sin(angle) * speed);
      this.spawnEffect(base.clone(), colors[i % colors.length], 0.12 + (i % 3) * 0.03, 0.3, velocity);
    }

    // Central bright flash
    this.spawnEffect(base.clone().add(new THREE.Vector3(0, 0.3, 0)), 0xffffff, 0.3, 0.1, new THREE.Vector3(0, 1, 0));

    // Screen shake on visible death
    this.viewShakeSeconds = Math.max(this.viewShakeSeconds, 0.22);
  }

  private spawnWallHitEffect(position: { x: number; z: number }, yaw: number): void {
    if (!this.scene) return;

    const pos = new THREE.Vector3(position.x, 1.0, position.z);

    // Spark burst perpendicular to bullet direction
    const normalX = -Math.sin(yaw);
    const normalZ = Math.cos(yaw);

    for (let i = 0; i < 6; i++) {
      const spread = (i - 2.5) / 2.5;
      const vx = normalX * (1.0 + Math.abs(spread) * 0.8) + Math.cos(yaw) * -0.3;
      const vz = normalZ * (1.0 + Math.abs(spread) * 0.8) + Math.sin(yaw) * -0.3;
      this.spawnEffect(
        pos.clone(),
        i % 2 === 0 ? 0xffcc66 : 0xffffff,
        0.04,
        0.12,
        new THREE.Vector3(vx * 1.6, 0.8 + Math.random() * 0.6, vz * 1.6)
      );
    }
  }

  private spawnMeleeEffect(snapshot: MatchSnapshot, actorId: string): void {
    const base = this.resolveFighterPosition(snapshot, actorId, 1.05);
    if (!base) {
      return;
    }

    const actor = actorId === 'player' ? snapshot.player : snapshot.bots.find((bot) => bot.id === actorId);
    const yaw = actor ? actor.facingYaw : 0;
    const forward = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const right = new THREE.Vector3(-forward.z, 0, forward.x);

    for (let i = -3; i <= 3; i += 1) {
      const t = i / 3;
      const swingPos = base
        .clone()
        .add(forward.clone().multiplyScalar(0.9 + Math.abs(t) * 0.35))
        .add(right.clone().multiplyScalar(t * 0.9));
      const velocity = forward
        .clone()
        .multiplyScalar(2.4 + Math.abs(t) * 0.7)
        .add(new THREE.Vector3(0, 0.8 + (1 - Math.abs(t)) * 0.45, 0));
      this.spawnEffect(swingPos, 0xffd28c, 0.1, 0.2, velocity);
    }
  }

  private spawnUltimateReadyEffect(snapshot: MatchSnapshot): void {
    const base = this.resolveFighterPosition(snapshot, 'player', 1.12);
    if (!base) {
      return;
    }

    const burstCount = 16;
    for (let i = 0; i < burstCount; i += 1) {
      const angle = (i / burstCount) * Math.PI * 2;
      const velocity = new THREE.Vector3(Math.cos(angle) * 2.6, 0.95 + (i % 3) * 0.25, Math.sin(angle) * 2.6);
      this.spawnEffect(base.clone(), 0xffdd7c, 0.11, 0.28, velocity);
    }
  }

  private spawnAbilityEffect(snapshot: MatchSnapshot, event: Extract<MatchEvent, { type: 'ability' }>): void {
    const base = this.resolveFighterPosition(snapshot, event.actorId, 1.1);
    if (!base) {
      return;
    }

    if (event.heroId === 'vanguard' && event.slot === 'primary') {
      // Fortify: blue shield dome effect
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2;
        const height = 0.3 + Math.sin((i / 12) * Math.PI) * 1.2;
        this.spawnEffect(
          base.clone().add(new THREE.Vector3(Math.cos(angle) * 1.2, height, Math.sin(angle) * 1.2)),
          0x44ccff,
          0.1,
          0.4,
          new THREE.Vector3(Math.cos(angle) * 0.3, 0.5, Math.sin(angle) * 0.3)
        );
      }
    } else if (event.heroId === 'striker' && event.slot === 'primary') {
      // Blink: trail of afterimage particles
      const yaw = snapshot.player.facingYaw;
      for (let i = 0; i < 10; i++) {
        const t = i / 10;
        const trailPos = base.clone().add(
          new THREE.Vector3(-Math.cos(yaw) * t * 4, 0.2 + Math.random() * 0.3, -Math.sin(yaw) * t * 4)
        );
        this.spawnEffect(trailPos, 0xffa061, 0.08, 0.2 + t * 0.15, new THREE.Vector3(0, 0.4, 0));
      }
    } else if (event.heroId === 'support' && event.slot === 'primary') {
      // Heal: green rising particles
      for (let i = 0; i < 10; i++) {
        const angle = (i / 10) * Math.PI * 2;
        const radius = 0.3 + Math.random() * 0.5;
        this.spawnEffect(
          base.clone().add(new THREE.Vector3(Math.cos(angle) * radius, -0.3, Math.sin(angle) * radius)),
          0x66ff88,
          0.08,
          0.5,
          new THREE.Vector3(0, 2.2 + Math.random() * 0.5, 0)
        );
      }
    } else {
      // Generic ability burst
      const color = event.slot === 'ultimate' ? 0xffe074 : event.slot === 'primary' ? 0x7cf6ff : 0xff9d67;
      const burstCount = event.slot === 'ultimate' ? 16 : 8;
      for (let i = 0; i < burstCount; i += 1) {
        const angle = (i / burstCount) * Math.PI * 2;
        const velocityScale = event.slot === 'ultimate' ? 3.2 : 2.2;
        const life = event.slot === 'ultimate' ? 0.38 : 0.22;
        this.spawnEffect(
          base.clone(),
          color,
          event.slot === 'ultimate' ? 0.14 : 0.11,
          life,
          new THREE.Vector3(Math.cos(angle) * velocityScale, 0.9, Math.sin(angle) * velocityScale)
        );
      }
    }
  }

  private spawnHeroSwapEffect(snapshot: MatchSnapshot, event: Extract<MatchEvent, { type: 'hero-swap' }>): void {
    const base = this.resolveFighterPosition(snapshot, event.actorId, 1.1);
    if (!base) {
      return;
    }

    const fromColor = heroSwapColor(event.fromHeroId);
    const toColor = heroSwapColor(event.toHeroId);
    const burstCount = 18;
    for (let i = 0; i < burstCount; i += 1) {
      const angle = (i / burstCount) * Math.PI * 2;
      const up = (i % 3) * 0.35 + 0.75;
      const color = i % 2 === 0 ? fromColor : toColor;
      this.spawnEffect(
        base.clone(),
        color,
        0.12,
        0.3,
        new THREE.Vector3(Math.cos(angle) * 2.9, up, Math.sin(angle) * 2.9)
      );
    }
  }

  private resolveFighterPosition(snapshot: MatchSnapshot, id: string, height: number): THREE.Vector3 | null {
    if (id === 'player') {
      return new THREE.Vector3(snapshot.player.position.x, height, snapshot.player.position.z);
    }

    const bot = snapshot.bots.find((fighter) => fighter.id === id);
    if (!bot) {
      return null;
    }
    return new THREE.Vector3(bot.position.x, height, bot.position.z);
  }

  private spawnEffect(
    position: THREE.Vector3,
    color: number,
    radius: number,
    lifeSeconds: number,
    velocity: THREE.Vector3
  ): void {
    if (!this.scene) {
      return;
    }

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 10, 10),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.8,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        roughness: 0.3,
        metalness: 0
      })
    );
    mesh.position.copy(position);
    mesh.castShadow = false;
    mesh.receiveShadow = false;

    this.scene.add(mesh);
    this.effects.add({
      mesh,
      velocity,
      lifeSeconds,
      maxLifeSeconds: lifeSeconds,
      baseScale: 1
    });
  }

  private ensureRenderer(): void {
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(1);
      this.renderer.setClearColor(0x0f1722, 1);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.domElement.style.imageRendering = 'pixelated';
      this.renderer.domElement.style.width = '100%';
      this.renderer.domElement.style.height = '100%';
    }

    if (!this.resizeCleanup) {
      const onResize = (): void => this.handleResize();
      window.addEventListener('resize', onResize);
      this.resizeCleanup = () => window.removeEventListener('resize', onResize);
    }

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);
  }

  private createWorld(map: TacticalMap): void {
    const palette = worldPaletteForMap(map.id);
    this.scene = new THREE.Scene();
    this.decals.attach(this.scene);
    this.atmosphere.attach(this.scene, map.bounds);
    this.scene.background = new THREE.Color(palette.background);
    this.scene.fog = new THREE.FogExp2(palette.fog, 0.023);

    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 150);
    this.scene.add(this.camera);

    const hemi = new THREE.HemisphereLight(0xa6c8ff, 0x111827, 0.72);
    this.scene.add(hemi);

    const ambient = new THREE.AmbientLight(0x8096ba, 0.26);
    this.scene.add(ambient);

    const key = new THREE.DirectionalLight(0xfff2d0, 1.16);
    key.position.set(16, 26, 10);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 100;
    key.shadow.camera.left = -30;
    key.shadow.camera.right = 30;
    key.shadow.camera.top = 30;
    key.shadow.camera.bottom = -30;
    key.shadow.bias = -0.00025;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(palette.neonA, 0.5);
    fill.position.set(-14, 12, -16);
    this.scene.add(fill);

    const mapWidth = map.bounds.maxX - map.bounds.minX;
    const mapDepth = map.bounds.maxZ - map.bounds.minZ;
    const mapCenterX = (map.bounds.minX + map.bounds.maxX) / 2;
    const mapCenterZ = (map.bounds.minZ + map.bounds.maxZ) / 2;

    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(96, 16, 14),
      new THREE.MeshBasicMaterial({
        color: palette.sky,
        side: THREE.BackSide,
        fog: false
      })
    );
    skyDome.position.set(mapCenterX, 12, mapCenterZ);
    this.scene.add(skyDome);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(mapWidth, mapDepth),
      new THREE.MeshStandardMaterial({
        color: palette.floor,
        roughness: 0.82,
        metalness: 0.11
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(mapCenterX, 0, mapCenterZ);
    floor.receiveShadow = true;
    this.scene.add(floor);

    const gridSize = Math.max(mapWidth, mapDepth);
    const gridDivisions = Math.max(8, Math.floor(gridSize / 1.5));
    const grid = new THREE.GridHelper(gridSize, gridDivisions, palette.grid, palette.grid);
    grid.position.set(mapCenterX, 0, mapCenterZ);
    if (Array.isArray(grid.material)) {
      for (const material of grid.material) {
        material.transparent = true;
        material.opacity = 0.44;
      }
    } else {
      grid.material.transparent = true;
      grid.material.opacity = 0.44;
    }
    this.scene.add(grid);

    for (const wall of map.walls) {
      const width = wall.xMax - wall.xMin;
      const depth = wall.zMax - wall.zMin;
      const wallMesh = new THREE.Mesh(
        new THREE.BoxGeometry(width, 3, depth),
        new THREE.MeshStandardMaterial({
          color: palette.wall,
          roughness: 0.7,
          metalness: 0.14
        })
      );
      wallMesh.position.set((wall.xMin + wall.xMax) / 2, 1.5, (wall.zMin + wall.zMax) / 2);
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      this.scene.add(wallMesh);
    }

    this.addPerimeterWalls(map, mapCenterX, mapCenterZ, palette);
    this.addDecorClusters(map, mapCenterX, mapCenterZ, palette);
    this.addAtmosphereParticles(mapCenterX, mapCenterZ, palette);
    this.createViewWeapon(this.currentWeaponId);
  }

  private refreshBotMeshes(snapshot: MatchSnapshot): void {
    if (!this.scene) {
      return;
    }

    this.botMeshes.clear();

    for (const bot of snapshot.bots) {
      const visual = this.createBotVisual(bot.id);
      visual.root.position.set(bot.position.x, 0, bot.position.z);
      visual.root.rotation.y = simulationYawToCameraYaw(bot.facingYaw);
      this.scene.add(visual.root);
      this.botMeshes.set(bot.id, visual);
    }
  }

  private createBotVisual(botId: string): BotVisual {
    const root = new THREE.Group();

    const torsoMaterial = new THREE.MeshStandardMaterial({
      color: 0xc94545,
      roughness: 0.52,
      metalness: 0.16,
      emissive: 0x290909,
      emissiveIntensity: 0.55
    });
    const accentMaterial = new THREE.MeshStandardMaterial({
      color: 0x7f95b2,
      roughness: 0.34,
      metalness: 0.22,
      emissive: 0x1b2e49,
      emissiveIntensity: 0.56
    });
    const limbMaterial = torsoMaterial.clone();
    limbMaterial.color.setHex(0x9e3b3b);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.82, 0.44), torsoMaterial);
    torso.position.set(0, 1.18, 0);
    root.add(torso);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), accentMaterial);
    head.position.set(0, 1.88, 0);
    root.add(head);

    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.18, 0.58), accentMaterial);
    helmet.position.set(0, 2.14, 0);
    root.add(helmet);

    const legLeft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.24), limbMaterial);
    legLeft.position.set(-0.17, 0.38, 0);
    root.add(legLeft);

    const legRight = legLeft.clone();
    legRight.position.x = 0.17;
    root.add(legRight);

    const weapon = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.18), accentMaterial);
    weapon.position.set(0.18, 1.06, -0.34);
    weapon.rotation.y = -0.15;
    root.add(weapon);

    root.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.geometry || !mesh.material) {
        return;
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });

    return {
      root,
      torsoMaterial,
      accentMaterial,
      phaseOffset: (hashString(botId) % 720) * (Math.PI / 180)
    };
  }

  private addPerimeterWalls(map: TacticalMap, centerX: number, centerZ: number, palette: WorldPalette): void {
    if (!this.scene) {
      return;
    }

    const thickness = 0.9;
    const height = 3.4;
    const mapWidth = map.bounds.maxX - map.bounds.minX;
    const mapDepth = map.bounds.maxZ - map.bounds.minZ;

    const perimeterMaterial = new THREE.MeshStandardMaterial({
      color: palette.perimeter,
      roughness: 0.58,
      metalness: 0.22,
      emissive: palette.wallAccent,
      emissiveIntensity: 0.2
    });

    const north = new THREE.Mesh(new THREE.BoxGeometry(mapWidth + thickness * 2, height, thickness), perimeterMaterial);
    north.position.set(centerX, height * 0.5, map.bounds.minZ - thickness * 0.5);
    north.castShadow = true;
    north.receiveShadow = true;
    this.scene.add(north);

    const south = north.clone();
    south.position.z = map.bounds.maxZ + thickness * 0.5;
    this.scene.add(south);

    const west = new THREE.Mesh(new THREE.BoxGeometry(thickness, height, mapDepth), perimeterMaterial.clone());
    west.position.set(map.bounds.minX - thickness * 0.5, height * 0.5, centerZ);
    west.castShadow = true;
    west.receiveShadow = true;
    this.scene.add(west);

    const east = west.clone();
    east.position.x = map.bounds.maxX + thickness * 0.5;
    this.scene.add(east);
  }

  private createViewWeapon(weaponId: WeaponId): void {
    if (!this.scene || !this.camera) {
      return;
    }

    if (this.viewWeaponRoot) {
      this.camera.remove(this.viewWeaponRoot);
      disposeWeaponModel(this.viewWeaponRoot);
      this.viewWeaponRoot = null;
    }

    const root = buildWeaponModel(weaponId);
    root.position.set(0.36, -0.34, -0.56);
    root.rotation.set(-0.2, 0.29, 0.06);

    this.viewWeaponRoot = root;
    this.viewWeaponId = weaponId;
    this.camera.add(root);
  }

  private addDecorClusters(map: TacticalMap, centerX: number, centerZ: number, palette: WorldPalette): void {
    if (!this.scene) {
      return;
    }

    const mapWidth = map.bounds.maxX - map.bounds.minX;
    const mapDepth = map.bounds.maxZ - map.bounds.minZ;
    const offsetX = mapWidth * 0.27;
    const offsetZ = mapDepth * 0.27;
    const anchors: Array<[number, number]> = [
      [centerX - offsetX, centerZ - offsetZ],
      [centerX + offsetX, centerZ - offsetZ],
      [centerX - offsetX, centerZ + offsetZ],
      [centerX + offsetX, centerZ + offsetZ]
    ];

    for (const [x, z] of anchors) {
      const column = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 3.3, 1.15),
        new THREE.MeshStandardMaterial({
          color: palette.wall,
          roughness: 0.42,
          metalness: 0.3
        })
      );
      column.position.set(x, 1.65, z);
      column.castShadow = true;
      column.receiveShadow = true;
      this.scene.add(column);

      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 2.6, 8),
        new THREE.MeshStandardMaterial({
          color: palette.neonA,
          emissive: palette.neonA,
          emissiveIntensity: 0.9,
          roughness: 0.12,
          metalness: 0.08
        })
      );
      beacon.position.set(x, 2.1, z);
      this.scene.add(beacon);
    }

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(Math.max(mapWidth, mapDepth) * 0.26, 0.11, 12, 36),
      new THREE.MeshStandardMaterial({
        color: palette.neonB,
        emissive: palette.neonB,
        emissiveIntensity: 0.5,
        roughness: 0.15,
        metalness: 0.12
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(centerX, 0.06, centerZ);
    this.scene.add(ring);
  }

  private addAtmosphereParticles(centerX: number, centerZ: number, palette: WorldPalette): void {
    if (!this.scene) {
      return;
    }

    const points = new Float32Array(360 * 3);
    for (let i = 0; i < 360; i += 1) {
      const stride = i * 3;
      const angle = (i / 360) * Math.PI * 2;
      const radius = 28 + (i % 17) * 0.7;
      points[stride] = centerX + Math.cos(angle) * radius;
      points[stride + 1] = 8 + (i % 11) * 0.7;
      points[stride + 2] = centerZ + Math.sin(angle) * radius;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
    const material = new THREE.PointsMaterial({
      color: palette.neonB,
      size: 0.18,
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    });

    const cloud = new THREE.Points(geometry, material);
    this.scene.add(cloud);
  }

  private updateContractState(snapshot: MatchSnapshot): { label: string; progress: number } {
    const playerKills = snapshot.player.kills;
    const elapsed = this.roundDurationSeconds - snapshot.timeLeftSeconds;
    const safeTarget = Math.max(1, this.contractTargetKills);

    if (!this.contractCompleted && !this.contractExpired) {
      if (playerKills >= safeTarget && elapsed <= this.contractDeadlineSeconds) {
        this.contractCompleted = true;
        this.score += 300;
        this.addMomentum(16);
        this.callbacks.onFeedLine('Contract complete: high value bonus secured');
      } else if (elapsed > this.contractDeadlineSeconds) {
        this.contractExpired = true;
        this.callbacks.onFeedLine('Contract failed: pace target missed');
      }
    }

    // Evaluate variety contract (headshot-hunter / blade-master / survivor)
    const varietyHud = this.updateVarietyContract();

    // Once the kill-pace contract is resolved, show the variety contract instead
    if ((this.contractCompleted || this.contractExpired) && varietyHud) {
      return varietyHud;
    }

    if (this.contractCompleted) {
      return {
        label: `Contract Complete +300`,
        progress: 1
      };
    }

    const baseProgress = clamp(playerKills / safeTarget, 0, 1);
    if (this.contractExpired) {
      return {
        label: `Contract Missed (${playerKills}/${safeTarget})`,
        progress: baseProgress * 0.88
      };
    }

    return {
      label: `Contract: ${playerKills}/${safeTarget} before ${Math.max(0, Math.ceil(this.contractDeadlineSeconds - elapsed))}s`,
      progress: baseProgress
    };
  }

  private updateVarietyContract(): { label: string; progress: number } | null {
    if (!this.varietyContract || !this.varietyTracker) {
      return null;
    }

    const progress = evaluateContract(this.varietyContract, this.varietyTracker);

    if (!this.varietyContractCompleted && !this.varietyContractFailed) {
      if (progress.completed) {
        this.varietyContractCompleted = true;
        this.score += this.varietyContract.bonus;
        this.addMomentum(20);
        this.callbacks.onFeedLine(`${this.varietyContract.label} complete! +${this.varietyContract.bonus}`);
      } else if (progress.failed) {
        this.varietyContractFailed = true;
        this.callbacks.onFeedLine(`${this.varietyContract.label} failed`);
      }
    }

    return formatContractHud(progress);
  }

  private addMomentum(delta: number): void {
    this.momentum = clamp(this.momentum + delta, 0, 100);
  }

  private attachInput(mouseSensitivity: number): void {
    if (!this.renderer) {
      return;
    }

    const canvas = this.renderer.domElement;

    const onKeyDown = (event: KeyboardEvent): void => {
      // Escape toggles pause — handle before gameplay action resolution.
      if ((event.key === 'Escape' || event.code === 'Escape') && !event.repeat && !hasGameplayModifier(event)) {
        const snapshot = this.simulation?.getSnapshot();
        const roundOver = snapshot?.roundOver ?? false;
        if (!roundOver) {
          if (this.paused) {
            this.resume();
          } else {
            this.pause();
          }
        }
        return;
      }

      if (shouldSuppressGameplayKeyDefault(event)) {
        event.preventDefault();
      }
      if (hasGameplayModifier(event)) {
        return;
      }
      // Block gameplay input when paused so no actions queue up.
      if (this.paused) {
        return;
      }
      const action = resolveGameplayAction(event);
      if (!action) {
        return;
      }

      if (isContinuousAction(action)) {
        const source = resolveGameplaySource(event);
        if (!this.continuousActionSource.has(source)) {
          this.continuousActionSource.set(source, action);
          const nextCount = (this.continuousActionCounts.get(action) ?? 0) + 1;
          this.continuousActionCounts.set(action, nextCount);
          this.activeActions.add(action);
        }
      }

      if (event.repeat) {
        return;
      }

      if (action === 'reload') {
        this.pendingReload = true;
      } else if (action === 'melee') {
        this.pendingMelee = true;
      } else if (action === 'jump') {
        this.pendingJump = true;
      } else if (action === 'ability-primary') {
        this.pendingAbilityPrimary = true;
      } else if (action === 'ability-secondary') {
        this.pendingAbilitySecondary = true;
      } else if (action === 'ability-ultimate') {
        this.pendingAbilityUltimate = true;
      } else if (action === 'hero-next') {
        this.pendingHeroSwap = true;
      } else if (action === 'hero-1') {
        this.pendingDirectHeroId = 'vanguard';
      } else if (action === 'hero-2') {
        this.pendingDirectHeroId = 'striker';
      } else if (action === 'hero-3') {
        this.pendingDirectHeroId = 'support';
      } else if (action === 'weapon-1') {
        this.queuedWeapon = 'pistol';
      } else if (action === 'weapon-2') {
        this.queuedWeapon = 'rifle';
      } else if (action === 'weapon-3') {
        this.queuedWeapon = 'shotgun';
      } else if (action === 'weapon-4') {
        this.queuedWeapon = 'sniper';
      } else if (action === 'weapon-5') {
        this.queuedWeapon = 'smg';
      }
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      if (shouldSuppressGameplayKeyDefault(event)) {
        event.preventDefault();
      }
      const action = resolveGameplayAction(event);
      if (!action || !isContinuousAction(action)) {
        return;
      }
      const source = resolveGameplaySource(event);
      const trackedAction = this.continuousActionSource.get(source);
      if (!trackedAction) {
        return;
      }

      this.continuousActionSource.delete(source);
      const nextCount = Math.max(0, (this.continuousActionCounts.get(trackedAction) ?? 1) - 1);
      if (nextCount <= 0) {
        this.continuousActionCounts.delete(trackedAction);
        this.activeActions.delete(trackedAction);
      } else {
        this.continuousActionCounts.set(trackedAction, nextCount);
      }
    };

    const onMouseDown = (event: MouseEvent): void => {
      if (isPrimaryFireButton(event.button)) {
        this.mouseDown = true;
      } else if (isAimButton(event.button)) {
        this.mouseAimDown = true;
        event.preventDefault();
      } else {
        return;
      }

      if (document.pointerLockElement !== canvas) {
        void canvas.requestPointerLock().catch(() => undefined);
      }
      void this.audio.resumeIfNeeded().catch(() => undefined);
    };

    const onMouseUp = (event: MouseEvent): void => {
      if (isPrimaryFireButton(event.button)) {
        this.mouseDown = false;
      } else if (isAimButton(event.button)) {
        this.mouseAimDown = false;
      }
    };

    const onMouseMove = (event: MouseEvent): void => {
      if (document.pointerLockElement !== canvas) {
        return;
      }

      this.yaw += event.movementX * mouseSensitivity;
      this.pitch = clamp(this.pitch - event.movementY * mouseSensitivity, -1.3, 1.3);
    };

    const onWheel = (event: WheelEvent): void => {
      if (hasGameplayModifier(event)) {
        return;
      }
      if (event.deltaY === 0) {
        return;
      }
      event.preventDefault();
      this.queuedWeapon = rotateWeapon(this.currentWeaponId, event.deltaY > 0 ? 1 : -1);
    };

    const onPointerLockChange = (): void => {
      if (document.pointerLockElement !== canvas) {
        this.mouseDown = false;
        this.mouseAimDown = false;
      }
    };

    const onContextMenu = (event: MouseEvent): void => {
      event.preventDefault();
    };

    const onWindowBlur = (): void => {
      this.resetTransientInputState();
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState !== 'visible') {
        this.resetTransientInputState();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    this.cleanupEvents.push(
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => canvas.removeEventListener('mousedown', onMouseDown),
      () => canvas.removeEventListener('contextmenu', onContextMenu),
      () => window.removeEventListener('mouseup', onMouseUp),
      () => window.removeEventListener('mousemove', onMouseMove),
      () => canvas.removeEventListener('wheel', onWheel),
      () => document.removeEventListener('pointerlockchange', onPointerLockChange),
      () => window.removeEventListener('blur', onWindowBlur),
      () => document.removeEventListener('visibilitychange', onVisibilityChange)
    );
  }

  private handleResize(): void {
    if (!this.renderer || !this.camera) {
      return;
    }

    const viewport = computeRenderViewport(window.innerWidth, window.innerHeight, this.activeRenderScale);
    this.renderer.setSize(viewport.width, viewport.height, false);
    this.camera.aspect = viewport.aspect;
    this.camera.updateProjectionMatrix();
  }

  private disposeScene(scene: THREE.Scene): void {
    scene.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.geometry || !mesh.material) {
        return;
      }

      mesh.geometry.dispose();

      if (Array.isArray(mesh.material)) {
        for (const material of mesh.material) {
          material.dispose();
        }
      } else {
        mesh.material.dispose();
      }
    });

    scene.clear();
  }
}

export function toFatalContext(error: unknown): FatalContext {
  return {
    scope: 'runtime',
    error
  };
}

export function simulationYawToCameraYaw(simulationYaw: number): number {
  return -simulationYaw - Math.PI / 2;
}

export function isPrimaryFireButton(button: number): boolean {
  return button === 0;
}

function isAimButton(button: number): boolean {
  return button === 2;
}

export function isGameplayKey(key: string): boolean {
  return GAMEPLAY_KEYS.has(key.toLowerCase());
}

export function shouldSuppressGameplayKeyDefault(event: {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}): boolean {
  const hasModifier = hasGameplayModifier(event);
  if (hasModifier) {
    return false;
  }

  if (event.code && GAMEPLAY_KEY_CODES.has(event.code)) {
    return true;
  }
  return isGameplayKey(event.key);
}

function hasGameplayModifier(event: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): boolean {
  return Boolean(event.ctrlKey || event.metaKey || event.altKey);
}

export function computeRenderViewport(windowWidth: number, windowHeight: number, renderScale = 0.75): RenderViewport {
  const safeScale = Number.isFinite(renderScale) && renderScale > 0 ? renderScale : 1;
  const safeWindowWidth = Number.isFinite(windowWidth) ? Math.max(0, windowWidth) : 0;
  const safeWindowHeight = Number.isFinite(windowHeight) ? Math.max(0, windowHeight) : 0;

  const width = Math.max(320, Math.floor(safeWindowWidth * safeScale));
  const height = Math.max(200, Math.floor(safeWindowHeight * safeScale));

  return {
    width,
    height,
    aspect: width / height
  };
}

export function computeCrosshairGapPx(moveMagnitude: number, recoilKick: number, weapon: WeaponId): number {
  const safeMove = clamp(moveMagnitude, 0, 1);
  const safeKick = Math.max(0, recoilKick);
  const spec = WEAPONS[weapon];

  const base = 7.4 + Math.min(2.8, spec.spread * 11.5);
  const movement = safeMove * (8.4 + spec.spread * 14 + (1 - spec.moveSpeedMultiplier) * 4.5);
  const recoil = safeKick * (310 + spec.recoil * 900);
  return clamp(base + movement + recoil, 7.2, 28.5);
}

function worldPaletteForMap(mapId: string): WorldPalette {
  if (mapId === 'crossfire-depot') {
    return {
      background: 0x0f1a29,
      fog: 0x0b1521,
      sky: 0x203a5b,
      floor: 0x30485f,
      grid: 0x2a4f73,
      wall: 0x324f6d,
      wallAccent: 0x1f3d5a,
      perimeter: 0x273f5d,
      neonA: 0x72f3ff,
      neonB: 0xffb347
    };
  }

  return {
    background: 0x171f32,
    fog: 0x0f1625,
    sky: 0x2b436b,
    floor: 0x3f5a72,
    grid: 0x345879,
    wall: 0x35506f,
    wallAccent: 0x22334d,
    perimeter: 0x2b4460,
    neonA: 0x75f7ff,
    neonB: 0xff8f6b
  };
}

function computeStyleRank(momentum: number, streak: number): StyleRank {
  const score = momentum + streak * 11.5;
  if (score >= 90) {
    return 'S';
  }
  if (score >= 70) {
    return 'A';
  }
  if (score >= 50) {
    return 'B';
  }
  if (score >= 30) {
    return 'C';
  }
  return 'D';
}

function getNextHeroId(currentHeroId: HeroId): HeroId {
  const index = HERO_IDS.indexOf(currentHeroId);
  if (index < 0) {
    return HERO_IDS[0];
  }
  return HERO_IDS[(index + 1) % HERO_IDS.length];
}

interface AbilityVfx {
  abilityVfxColor: string;
  abilityVfxStrength: number;
}

function computeAbilityVfx(heroId: HeroId, primary: number, secondary: number, ultimate: number): AbilityVfx {
  // Ultimate takes priority — gold glow
  if (ultimate > 0.05) {
    const spec = getHeroSpec(heroId);
    const maxActive = spec.ultimate.activeSeconds || 8;
    return { abilityVfxColor: "rgba(255,215,0,0.6)", abilityVfxStrength: clamp(ultimate / maxActive, 0.15, 1) };
  }

  // Primary ability active
  if (primary > 0.05) {
    const spec = getHeroSpec(heroId);
    const maxActive = spec.primary.activeSeconds || 5;
    const s = clamp(primary / maxActive, 0.15, 1);
    if (heroId === "vanguard") return { abilityVfxColor: "rgba(100,160,255,0.5)", abilityVfxStrength: s };
    if (heroId === "striker") return { abilityVfxColor: "rgba(0,230,255,0.5)", abilityVfxStrength: s };
    return { abilityVfxColor: "rgba(80,255,140,0.5)", abilityVfxStrength: s };
  }

  // Secondary ability active
  if (secondary > 0.05) {
    const spec = getHeroSpec(heroId);
    const maxActive = spec.secondary.activeSeconds || 5;
    const s = clamp(secondary / maxActive, 0.15, 1);
    if (heroId === "vanguard") return { abilityVfxColor: "rgba(255,165,60,0.5)", abilityVfxStrength: s };
    if (heroId === "striker") return { abilityVfxColor: "rgba(255,60,60,0.5)", abilityVfxStrength: s };
    return { abilityVfxColor: "rgba(255,230,60,0.5)", abilityVfxStrength: s };
  }

  return { abilityVfxColor: "transparent", abilityVfxStrength: 0 };
}

function heroSwapColor(heroId: HeroId): number {
  if (heroId === 'vanguard') {
    return 0x78f5ff;
  }
  if (heroId === 'striker') {
    return 0xffa061;
  }
  return 0xa7ffb6;
}

export function rotateWeapon(current: WeaponId, step: 1 | -1): WeaponId {
  const index = WEAPON_IDS.indexOf(current);
  const safeIndex = index >= 0 ? index : 0;
  const nextIndex = (safeIndex + step + WEAPON_IDS.length) % WEAPON_IDS.length;
  return WEAPON_IDS[nextIndex];
}

function resolveStreakCallout(streak: number, highestAnnouncedStreak: number): string | null {
  if (streak <= highestAnnouncedStreak) {
    return null;
  }
  if (streak >= 7) {
    return `MONSTER STREAK x${streak}`;
  }
  if (streak === 6) {
    return 'UNSTOPPABLE';
  }
  if (streak === 5) {
    return 'RAMPAGE';
  }
  if (streak === 4) {
    return 'QUAD KILL';
  }
  if (streak === 3) {
    return 'TRIPLE KILL';
  }
  if (streak === 2) {
    return 'DOUBLE KILL';
  }
  return null;
}

interface CombatMixInput {
  momentum: number;
  streak: number;
  roundProgress: number;
  underFire: number;
  contractCompleted: boolean;
  contractExpired: boolean;
}

function computeCombatMix(input: CombatMixInput): number {
  const momentumMix = clamp(input.momentum / 100, 0, 1);
  const streakMix = clamp(input.streak / 6, 0, 1);
  const roundTension = clamp(input.roundProgress, 0, 1) * 0.42;
  const underFire = clamp(input.underFire, 0, 1) * 0.36;
  const contractState = input.contractCompleted ? -0.12 : input.contractExpired ? 0.16 : 0;
  return clamp(momentumMix * 0.62 + streakMix * 0.34 + roundTension + underFire + contractState, 0, 1);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

type GameplayAction =
  | 'move-forward'
  | 'move-back'
  | 'move-left'
  | 'move-right'
  | 'sprint'
  | 'crouch'
  | 'jump'
  | 'reload'
  | 'melee'
  | 'weapon-1'
  | 'weapon-2'
  | 'weapon-3'
  | 'weapon-4'
  | 'weapon-5'
  | 'hero-next'
  | 'hero-1'
  | 'hero-2'
  | 'hero-3'
  | 'ability-primary'
  | 'ability-secondary'
  | 'ability-ultimate';

function resolveGameplayAction(event: { key: string; code?: string }): GameplayAction | null {
  if (event.code && GAMEPLAY_ACTIONS_BY_CODE[event.code]) {
    return GAMEPLAY_ACTIONS_BY_CODE[event.code] ?? null;
  }

  const normalizedKey = event.key.toLowerCase();
  return GAMEPLAY_ACTIONS_BY_KEY[normalizedKey] ?? null;
}

function resolveGameplaySource(event: { key: string; code?: string }): string {
  if (event.code && event.code.length > 0) {
    return `code:${event.code}`;
  }
  return `key:${event.key.toLowerCase()}`;
}

function isContinuousAction(action: GameplayAction): boolean {
  return CONTINUOUS_ACTIONS.has(action);
}

const GAMEPLAY_KEYS = new Set([
  'w',
  'a',
  's',
  'd',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'shift',
  'c',
  ' ',
  'space',
  'spacebar',
  'r',
  'v',
  '1',
  '2',
  '3',
  '4',
  '5',
  'x',
  'q',
  'e',
  'f',
  'f1',
  'f2',
  'f3'
]);

const GAMEPLAY_KEY_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
  'KeyC',
  'Space',
  'KeyR',
  'KeyV',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Digit5',
  'KeyX',
  'KeyQ',
  'KeyE',
  'KeyF',
  'F1',
  'F2',
  'F3'
]);

const CONTINUOUS_ACTIONS = new Set<GameplayAction>([
  'move-forward',
  'move-back',
  'move-left',
  'move-right',
  'sprint',
  'crouch'
]);

const GAMEPLAY_ACTIONS_BY_CODE: Record<string, GameplayAction | undefined> = {
  KeyW: 'move-forward',
  ArrowUp: 'move-forward',
  KeyS: 'move-back',
  ArrowDown: 'move-back',
  KeyA: 'move-left',
  ArrowLeft: 'move-left',
  KeyD: 'move-right',
  ArrowRight: 'move-right',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  KeyC: 'crouch',
  Space: 'jump',
  KeyR: 'reload',
  KeyV: 'melee',
  Digit1: 'weapon-1',
  Digit2: 'weapon-2',
  Digit3: 'weapon-3',
  Digit4: 'weapon-4',
  Digit5: 'weapon-5',
  KeyX: 'hero-next',
  F1: 'hero-1',
  F2: 'hero-2',
  F3: 'hero-3',
  KeyQ: 'ability-primary',
  KeyE: 'ability-secondary',
  KeyF: 'ability-ultimate'
};

const GAMEPLAY_ACTIONS_BY_KEY: Record<string, GameplayAction | undefined> = {
  w: 'move-forward',
  arrowup: 'move-forward',
  s: 'move-back',
  arrowdown: 'move-back',
  a: 'move-left',
  arrowleft: 'move-left',
  d: 'move-right',
  arrowright: 'move-right',
  shift: 'sprint',
  c: 'crouch',
  ' ': 'jump',
  space: 'jump',
  spacebar: 'jump',
  r: 'reload',
  v: 'melee',
  '1': 'weapon-1',
  '2': 'weapon-2',
  '3': 'weapon-3',
  '4': 'weapon-4',
  '5': 'weapon-5',
  x: 'hero-next',
  f1: 'hero-1',
  f2: 'hero-2',
  f3: 'hero-3',
  q: 'ability-primary',
  e: 'ability-secondary',
  f: 'ability-ultimate'
};
