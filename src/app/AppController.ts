import type { FatalContext } from '../core/safe';
import { toErrorMessage, withFailSafe } from '../core/safe';
import { HERO_IDS, getHeroSpec } from '../game/heroes';
import { ALL_MAPS, getMapById, TRAINING_MAP } from '../game/map';
import { GameRuntime, type RuntimeHudState } from '../game/runtime/gameRuntime';
import { AudioSystem } from '../game/systems/audioSystem';
import { MinimapRenderer } from '../game/systems/minimap';
import type { BotDifficulty, HeroId, MatchSnapshot } from '../game/types';
import { NavigationMachine, type ScreenName } from './navigation';
import {
  applyMatchToProfile,
  loadProfile,
  recordMatchResult,
  saveProfile,
  type CareerProfile,
  type MatchHistoryEntry,
} from './profile';
import {
  DEFAULT_SETTINGS,
  exportSettingsToJson,
  importSettingsFromJson,
  loadSettings,
  RENDER_SCALE_OPTIONS,
  sanitizeSettings,
  saveSettings,
  type UserSettings
} from './settings';

const MAX_FEED_LINES = 7;

interface ScreenRefs {
  menu: HTMLElement;
  tutorial: HTMLElement;
  settings: HTMLElement;
  playingHud: HTMLElement;
  roundEnd: HTMLElement;
  fatal: HTMLElement;
}

export class AppController {
  private readonly root: HTMLElement;
  private readonly nav = new NavigationMachine();
  private readonly audio = new AudioSystem();

  private runtime: GameRuntime | null = null;
  private settings: UserSettings;
  private profile: CareerProfile;

  private canvasRoot!: HTMLElement;
  private screens!: ScreenRefs;
  private profileMatches!: HTMLElement;
  private profileWinRate!: HTMLElement;
  private profileKills!: HTMLElement;
  private profileBestScore!: HTMLElement;
  private profileBestRank!: HTMLElement;
  private profileHistoryBody!: HTMLElement;
  private hudHealth!: HTMLElement;
  private hudHero!: HTMLElement;
  private hudWeapon!: HTMLElement;
  private hudMap!: HTMLElement;
  private hudDifficulty!: HTMLElement;
  private hudAmmo!: HTMLElement;
  private hudBots!: HTMLElement;
  private hudTimer!: HTMLElement;
  private hudKD!: HTMLElement;
  private hudMomentum!: HTMLElement;
  private hudRank!: HTMLElement;
  private hudScore!: HTMLElement;
  private hudStreak!: HTMLElement;
  private hudContract!: HTMLElement;
  private hudContractFill!: HTMLElement;
  private hudAbilityPrimary!: HTMLElement;
  private hudAbilitySecondary!: HTMLElement;
  private hudUltimate!: HTMLElement;
  private hudMelee!: HTMLElement;
  private hudMobility!: HTMLElement;
  private lastHudState: RuntimeHudState | null = null;
  private pauseOverlay!: HTMLElement;
  private pauseResumeBtn!: HTMLButtonElement;
  private pauseQuitBtn!: HTMLButtonElement;
  private feedRoot!: HTMLElement;
  private hudCrosshair!: HTMLElement;
  private hudHitConfirm!: HTMLElement;
  private hudKillConfirm!: HTMLElement;
  private hudDamageOverlay!: HTMLElement;
  private hudHeadshotFlash!: HTMLElement;
  private hudAbilityVfx!: HTMLElement;
  private hudHealthBarFill!: HTMLElement;
  private hudHealthBarText!: HTMLElement;
  private hudAmmoDotsContainer!: HTMLElement;
  private hudUltArc!: SVGElement;
  private endTitle!: HTMLElement;
  private endSubtitle!: HTMLElement;
  private endScoreboard!: HTMLElement;
  private endQuickHero!: HTMLSelectElement;
  private endQuickMap!: HTMLSelectElement;
  private endQuickDifficulty!: HTMLSelectElement;
  private fatalMessage!: HTMLElement;

  private minimapCanvas!: HTMLCanvasElement;
  private minimap: MinimapRenderer | null = null;

  private botCountInput!: HTMLInputElement;
  private roundSecondsInput!: HTMLInputElement;
  private mapInput!: HTMLSelectElement;
  private heroInput!: HTMLSelectElement;
  private difficultyInput!: HTMLSelectElement;
  private sensitivityInput!: HTMLInputElement;
  private sfxInput!: HTMLInputElement;
  private renderScaleInput!: HTMLSelectElement;
  private sensitivityValue!: HTMLElement;
  private sfxValue!: HTMLElement;
  private settingsIoStatus!: HTMLElement;

  public constructor(root: HTMLElement) {
    this.root = root;
    this.settings = loadSettings();
    this.profile = loadProfile();
  }

  public mount(): void {
    this.root.innerHTML = template;
    this.captureNodes();
    this.populateMapOptions();
    this.populateHeroOptions();
    this.populateRenderScaleOptions();
    this.populateQuickSettingsOptions();
    this.bindUI();
    this.applySettingsToInputs(this.settings);
    this.renderProfile();
    this.audio.setVolume(this.settings.sfxVolume);
    this.show('menu');
  }

  public dispose(): void {
    this.runtime?.dispose();
    this.runtime = null;
  }

  public handleFatal(context: FatalContext): void {
    this.runtime?.stop();
    const message = `${context.scope}\n${toErrorMessage(context.error)}`;
    const detail = context.error instanceof Error && context.error.stack ? `\n\n${context.error.stack}` : '';
    this.fatalMessage.textContent = `${message}${detail}`;
    this.show('fatal', true);
  }

  private captureNodes(): void {
    this.canvasRoot = queryNode<HTMLElement>(this.root, '#canvas-root');

    this.screens = {
      menu: queryNode<HTMLElement>(this.root, '#screen-menu'),
      tutorial: queryNode<HTMLElement>(this.root, '#screen-tutorial'),
      settings: queryNode<HTMLElement>(this.root, '#screen-settings'),
      playingHud: queryNode<HTMLElement>(this.root, '#screen-playing-hud'),
      roundEnd: queryNode<HTMLElement>(this.root, '#screen-round-end'),
      fatal: queryNode<HTMLElement>(this.root, '#screen-fatal')
    };

    this.profileMatches = queryNode(this.root, '#profile-matches');
    this.profileWinRate = queryNode(this.root, '#profile-win-rate');
    this.profileKills = queryNode(this.root, '#profile-kills');
    this.profileBestScore = queryNode(this.root, '#profile-best-score');
    this.profileBestRank = queryNode(this.root, '#profile-best-rank');
    this.profileHistoryBody = queryNode(this.root, '#profile-history-body');

    this.hudHealth = queryNode(this.root, '#hud-health');
    this.hudHero = queryNode(this.root, '#hud-hero');
    this.hudWeapon = queryNode(this.root, '#hud-weapon');
    this.hudMap = queryNode(this.root, '#hud-map');
    this.hudDifficulty = queryNode(this.root, '#hud-difficulty');
    this.hudAmmo = queryNode(this.root, '#hud-ammo');
    this.hudBots = queryNode(this.root, '#hud-bots');
    this.hudTimer = queryNode(this.root, '#hud-timer');
    this.hudKD = queryNode(this.root, '#hud-kd');
    this.hudMomentum = queryNode(this.root, '#hud-momentum');
    this.hudRank = queryNode(this.root, '#hud-rank');
    this.hudScore = queryNode(this.root, '#hud-score');
    this.hudStreak = queryNode(this.root, '#hud-streak');
    this.hudContract = queryNode(this.root, '#hud-contract');
    this.hudContractFill = queryNode(this.root, '#hud-contract-fill');
    this.hudAbilityPrimary = queryNode(this.root, '#hud-ability-primary');
    this.hudAbilitySecondary = queryNode(this.root, '#hud-ability-secondary');
    this.hudUltimate = queryNode(this.root, '#hud-ultimate');
    this.hudMelee = queryNode(this.root, '#hud-melee');
    this.hudMobility = queryNode(this.root, '#hud-mobility');
    this.feedRoot = queryNode(this.root, '#hud-feed');
    this.hudCrosshair = queryNode(this.root, '#hud-crosshair');
    this.hudHitConfirm = queryNode(this.root, '#hud-hit-confirm');
    this.hudKillConfirm = queryNode(this.root, '#hud-kill-confirm');
    this.hudDamageOverlay = queryNode(this.root, '#hud-damage-overlay');
    this.hudHeadshotFlash = queryNode(this.root, '#hud-headshot-flash');
    this.hudAbilityVfx = queryNode(this.root, '#hud-ability-vfx');
    this.hudHealthBarFill = queryNode(this.root, '#hud-health-bar-fill');
    this.hudHealthBarText = queryNode(this.root, '#hud-health-bar-text');
    this.hudAmmoDotsContainer = queryNode(this.root, '#hud-ammo-dots');
    this.hudUltArc = this.root.querySelector('#hud-ult-arc') as SVGElement;

    this.endTitle = queryNode(this.root, '#end-title');
    this.endSubtitle = queryNode(this.root, '#end-subtitle');
    this.endScoreboard = queryNode(this.root, '#end-scoreboard');
    this.endQuickHero = queryNode(this.root, '#end-quick-hero');
    this.endQuickMap = queryNode(this.root, '#end-quick-map');
    this.endQuickDifficulty = queryNode(this.root, '#end-quick-difficulty');
    this.fatalMessage = queryNode(this.root, '#fatal-message');
    this.minimapCanvas = queryNode<HTMLCanvasElement>(this.root, '#minimap');
    this.pauseOverlay = queryNode(this.root, '#pause-overlay');
    this.pauseResumeBtn = queryNode<HTMLButtonElement>(this.root, '#btn-pause-resume');
    this.pauseQuitBtn = queryNode<HTMLButtonElement>(this.root, '#btn-pause-quit');

    this.botCountInput = queryNode(this.root, '#setting-bots');
    this.roundSecondsInput = queryNode(this.root, '#setting-round-seconds');
    this.mapInput = queryNode(this.root, '#setting-map');
    this.heroInput = queryNode(this.root, '#setting-hero');
    this.difficultyInput = queryNode(this.root, '#setting-difficulty');
    this.sensitivityInput = queryNode(this.root, '#setting-sensitivity');
    this.sfxInput = queryNode(this.root, '#setting-volume');
    this.renderScaleInput = queryNode(this.root, '#setting-render-scale');
    this.sensitivityValue = queryNode(this.root, '#setting-sensitivity-value');
    this.sfxValue = queryNode(this.root, '#setting-volume-value');
    this.settingsIoStatus = queryNode(this.root, '#settings-io-status');
  }

  private bindUI(): void {
    queryNode<HTMLButtonElement>(this.root, '#btn-start').addEventListener('click', () => {
      withFailSafe('ui-start', (context) => this.handleFatal(context), () => {
        this.settings = this.readSettingsFromInputs();
        saveSettings(this.settings);
        this.audio.setVolume(this.settings.sfxVolume);
        void this.audio.resumeIfNeeded().catch(() => undefined);
        this.startMatch();
      });
    });

    queryNode<HTMLButtonElement>(this.root, '#btn-tutorial').addEventListener('click', () => {
      this.show('tutorial');
    });

    queryNode<HTMLButtonElement>(this.root, '#btn-settings').addEventListener('click', () => {
      this.show('settings');
    });

    queryNode<HTMLButtonElement>(this.root, '#btn-settings-save').addEventListener('click', () => {
      this.settings = this.readSettingsFromInputs();
      saveSettings(this.settings);
      this.audio.setVolume(this.settings.sfxVolume);
      this.applySettingsToInputs(this.settings);
      this.show('menu');
    });

    queryNode<HTMLButtonElement>(this.root, '#btn-settings-reset').addEventListener('click', () => {
      this.settings = { ...DEFAULT_SETTINGS };
      this.applySettingsToInputs(this.settings);
      saveSettings(this.settings);
      this.audio.setVolume(this.settings.sfxVolume);
    });

    for (const buttonId of ['btn-back-tutorial', 'btn-back-settings', 'btn-end-menu']) {
      queryNode<HTMLButtonElement>(this.root, `#${buttonId}`).addEventListener('click', () => this.show('menu', true));
    }

    queryNode<HTMLButtonElement>(this.root, '#btn-end-rematch').addEventListener('click', () => {
      this.startMatch();
    });

    this.endQuickHero.addEventListener('change', () => {
      this.settings.heroId = this.endQuickHero.value as HeroId;
      saveSettings(this.settings);
    });

    this.endQuickMap.addEventListener('change', () => {
      this.settings.mapId = this.endQuickMap.value;
      saveSettings(this.settings);
    });

    this.endQuickDifficulty.addEventListener('change', () => {
      this.settings.botDifficulty = this.endQuickDifficulty.value as BotDifficulty;
      saveSettings(this.settings);
    });

    queryNode<HTMLButtonElement>(this.root, '#btn-fatal-menu').addEventListener('click', () => {
      this.show('menu', true);
    });

    this.pauseResumeBtn.addEventListener('click', () => {
      this.runtime?.resume();
    });

    this.pauseQuitBtn.addEventListener('click', () => {
      this.runtime?.stop();
      this.show('menu', true);
    });

    this.sensitivityInput.addEventListener('input', () => {
      this.sensitivityValue.textContent = Number(this.sensitivityInput.value).toFixed(4);
    });

    this.sfxInput.addEventListener('input', () => {
      this.sfxValue.textContent = Number(this.sfxInput.value).toFixed(2);
    });

    this.mapInput.addEventListener('change', () => {
      this.syncBotCountBounds(this.mapInput.value);
    });

    queryNode<HTMLButtonElement>(this.root, '#btn-settings-export').addEventListener('click', () => {
      const current = this.readSettingsFromInputs();
      const json = exportSettingsToJson(current);
      navigator.clipboard.writeText(json).then(
        () => this.flashIoStatus('Copied!', 'var(--ok, #7fffbe)'),
        () => this.flashIoStatus('Clipboard write failed', 'var(--danger, #ff6464)')
      );
    });

    queryNode<HTMLButtonElement>(this.root, '#btn-settings-import').addEventListener('click', () => {
      navigator.clipboard.readText().then(
        (text) => {
          const result = importSettingsFromJson(text);
          if (!result.ok || !result.settings) {
            this.flashIoStatus(result.error ?? 'Import failed', 'var(--danger, #ff6464)');
            return;
          }
          this.settings = result.settings;
          saveSettings(this.settings);
          this.applySettingsToInputs(this.settings);
          this.audio.setVolume(this.settings.sfxVolume);
          this.flashIoStatus('Settings imported', 'var(--ok, #7fffbe)');
        },
        () => this.flashIoStatus('Clipboard read failed', 'var(--danger, #ff6464)')
      );
    });
  }

  private startMatch(): void {
    this.show('playing', true);
    this.feedRoot.innerHTML = '';
    this.lastHudState = null;
    const map = getMapById(this.settings.mapId) ?? TRAINING_MAP;

    this.minimap = new MinimapRenderer(this.minimapCanvas, map);

    this.pauseOverlay.classList.add('hidden');
    this.runtime?.dispose();
    this.runtime = new GameRuntime(this.canvasRoot, this.audio, {
      onHudUpdate: (hud) => this.renderHud(hud),
      onFeedLine: (line) => this.pushFeed(line),
      onRoundEnd: (snapshot) => this.renderRoundEnd(snapshot),
      onFatal: (context) => this.handleFatal(context),
      onSnapshotUpdate: (snapshot) => this.renderMinimap(snapshot),
      onPauseChange: (paused) => this.handlePauseChange(paused)
    });

    this.runtime.start({
      seed: Date.now() & 0x7fffffff,
      map,
      botDifficulty: this.settings.botDifficulty,
      botCount: this.settings.botCount,
      roundSeconds: this.settings.roundSeconds,
      mouseSensitivity: this.settings.mouseSensitivity,
      heroId: this.settings.heroId,
      renderScale: this.settings.renderScale,
      telemetryEnabled: this.settings.telemetryEnabled,
      attachments: this.settings.attachments,
    });

    this.hudDamageOverlay.style.opacity = '0';
    this.hudCrosshair.style.setProperty('--crosshair-gap', '8px');
    this.hudCrosshair.classList.remove('hit-confirm', 'kill-confirm', 'ads-active');
    this.hudHitConfirm.style.opacity = '0';
    this.hudKillConfirm.style.opacity = '0';
    this.hudHeadshotFlash.style.opacity = '0';
    this.hudAbilityVfx.style.opacity = '0';
    this.hudRank.className = 'hud-value hud-rank-value';
    this.hudContractFill.style.transform = 'scaleX(0)';
  }

  private renderMinimap(snapshot: MatchSnapshot): void {
    this.minimap?.render(snapshot.player.position, snapshot.player.facingYaw, snapshot.bots);
  }

  private handlePauseChange(paused: boolean): void {
    this.pauseOverlay.classList.toggle('hidden', !paused);
  }

  private renderHud(hud: RuntimeHudState): void {
    this.lastHudState = hud;
    this.hudHealth.textContent = `${hud.health} / ${hud.maxHealth}`;
    this.hudHero.textContent = `${hud.heroName} · ${hud.heroTitle} · X swap`;
    this.hudWeapon.textContent = hud.weaponName;
    this.hudMap.textContent = hud.mapName;
    this.hudDifficulty.textContent = hud.difficulty.toUpperCase();
    this.hudAmmo.textContent = `${hud.ammoInMag} | ${hud.reserveAmmo}`;
    this.hudBots.textContent = `${hud.botsAlive}`;
    this.hudTimer.textContent = `${Math.ceil(hud.timeLeftSeconds)}s`;
    this.hudKD.textContent = `${hud.kills}/${hud.deaths}`;
    this.hudMomentum.textContent = `${Math.round(hud.momentum)}%`;
    this.hudRank.textContent = hud.styleRank;
    this.hudScore.textContent = hud.score.toLocaleString('en-US');
    this.hudStreak.textContent = `${hud.streak} (best ${hud.bestStreak})`;
    this.hudContract.textContent = hud.contractLabel;
    this.hudContractFill.style.transform = `scaleX(${hud.contractProgress.toFixed(3)})`;
    this.hudAbilityPrimary.textContent = formatAbilityState(
      hud.abilityPrimaryName,
      hud.abilityPrimaryCooldownSeconds,
      hud.abilityPrimaryActiveSeconds
    );
    this.hudAbilitySecondary.textContent = formatAbilityState(
      hud.abilitySecondaryName,
      hud.abilitySecondaryCooldownSeconds,
      hud.abilitySecondaryActiveSeconds
    );
    this.hudUltimate.textContent = formatUltimateState(
      hud.abilityUltimateName,
      hud.abilityUltimateCharge,
      hud.abilityUltimateReady,
      hud.abilityUltimateActiveSeconds
    );
    this.hudUltimate.classList.toggle(
      'ult-ready',
      hud.abilityUltimateReady || hud.abilityUltimateActiveSeconds > 0.05
    );
    this.hudMelee.textContent = formatMeleeState(hud.meleeCooldownSeconds);
    this.hudMobility.textContent = `${Math.round(hud.sprintStamina)}% stamina · ${
      hud.crouching ? 'CROUCH' : hud.sprinting ? 'SPRINTING' : 'RUN'
    } · ${hud.aiming ? 'ADS' : 'HIP'} · ${hud.jumpReady ? 'JUMP READY' : 'AIRBORNE'}`;
    this.hudCrosshair.style.setProperty('--crosshair-gap', `${hud.crosshairGapPx.toFixed(2)}px`);
    this.hudRank.className = `hud-value hud-rank-value rank-${hud.styleRank.toLowerCase()}`;

    const hitActive = hud.hitConfirmStrength > 0.06;
    const killActive = hud.killConfirmStrength > 0.06;
    this.hudCrosshair.classList.toggle('hit-confirm', hitActive);
    this.hudCrosshair.classList.toggle('kill-confirm', killActive);
    this.hudCrosshair.classList.toggle('ads-active', hud.aiming);
    this.hudHitConfirm.style.opacity = hud.hitConfirmStrength.toFixed(3);
    this.hudKillConfirm.style.opacity = hud.killConfirmStrength.toFixed(3);
    this.hudHeadshotFlash.style.opacity = hud.headshotFlashStrength.toFixed(3);

    const healthRatio = clampValue(hud.health / hud.maxHealth, 0, 1);
    const injury = Math.pow(1 - healthRatio, 1.4);
    const pulse = 0.78 + Math.sin(performance.now() * 0.011) * 0.22;
    const intensity = clampValue(injury * pulse + hud.damagePulseStrength * 0.58, 0, 1);
    this.hudDamageOverlay.style.opacity = intensity.toFixed(3);

    // Ability active-state VFX overlay
    if (hud.abilityVfxStrength > 0.01) {
      this.hudAbilityVfx.style.opacity = hud.abilityVfxStrength.toFixed(3);
      this.hudAbilityVfx.style.setProperty("--ability-vfx-color", hud.abilityVfxColor);
    } else {
      this.hudAbilityVfx.style.opacity = "0";
    }

    // ── Visual Health Bar ──
    const hpPct = clampValue(healthRatio * 100, 0, 100);
    const hpColor = hpPct > 60 ? "#7fffbe" : hpPct > 30 ? "#ffd666" : "#ff6464";
    this.hudHealthBarFill.style.width = `${hpPct.toFixed(1)}%`;
    this.hudHealthBarFill.style.background =
      `linear-gradient(90deg, ${hpColor} 0%, ${hpColor}cc 100%)`;
    this.hudHealthBarFill.style.boxShadow = `0 0 8px ${hpColor}66`;
    this.hudHealthBarText.textContent = `${hud.health} / ${hud.maxHealth}`;

    // ── Ammo Dots ──
    this.renderAmmoDots(hud.ammoInMag, hud.magSize, hud.reserveAmmo);

    // ── Ultimate Charge Arc ──
    this.renderUltArc(hud.abilityUltimateCharge, hud.abilityUltimateReady);
  }

  private renderAmmoDots(ammoInMag: number, magSize: number, reserveAmmo: number): void {
    const container = this.hudAmmoDotsContainer;
    if (magSize > 15) {
      // Large mag — show text instead of dots
      container.textContent = "";
      if (container.childElementCount === 0 || container.dataset["mode"] !== "text") {
        container.innerHTML =
          `<span class="hud-ammo-text">${ammoInMag} / ${magSize}</span>` +
          `<span class="hud-ammo-reserve">| ${reserveAmmo}</span>`;
        container.dataset["mode"] = "text";
      } else {
        const textEl = container.querySelector(".hud-ammo-text");
        const resEl = container.querySelector(".hud-ammo-reserve");
        if (textEl) textEl.textContent = `${ammoInMag} / ${magSize}`;
        if (resEl) resEl.textContent = `| ${reserveAmmo}`;
      }
      return;
    }
    // Dots mode
    if (container.dataset["mode"] !== "dots" || container.childElementCount !== magSize + 1) {
      let html = "";
      for (let i = 0; i < magSize; i++) {
        html += `<span class="ammo-dot" data-idx="${i}"></span>`;
      }
      html += `<span class="hud-ammo-reserve">| ${reserveAmmo}</span>`;
      container.innerHTML = html;
      container.dataset["mode"] = "dots";
    }
    const dots = container.querySelectorAll(".ammo-dot");
    for (let i = 0; i < dots.length; i++) {
      dots[i].classList.toggle("ammo-dot--spent", i >= ammoInMag);
    }
    const resEl = container.querySelector(".hud-ammo-reserve");
    if (resEl) resEl.textContent = `| ${reserveAmmo}`;
  }

  private renderUltArc(charge: number, ready: boolean): void {
    const pct = clampValue(charge / 100, 0, 1);
    const color = ready ? "#ffd666" : "#7cf6ff";
    // Arc params: semicircle from -90deg to +90deg (top to bottom, clockwise)
    const r = 22;
    const cx = 24;
    const cy = 24;
    const startAngle = -Math.PI;
    const endAngle = startAngle + pct * 2 * Math.PI;
    if (pct <= 0) {
      this.hudUltArc.setAttribute("d", "");
    } else if (pct >= 1) {
      // Full circle
      this.hudUltArc.setAttribute(
        "d",
        `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.001} ${cy - r}`
      );
    } else {
      const x1 = cx + r * Math.cos(startAngle);
      const y1 = cy + r * Math.sin(startAngle);
      const x2 = cx + r * Math.cos(endAngle);
      const y2 = cy + r * Math.sin(endAngle);
      const largeArc = pct > 0.5 ? 1 : 0;
      this.hudUltArc.setAttribute(
        "d",
        `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`
      );
    }
    this.hudUltArc.setAttribute("stroke", color);
    this.hudUltArc.style.filter = ready ? "drop-shadow(0 0 4px #ffd66688)" : "none";
  }

  private renderRoundEnd(snapshot: MatchSnapshot): void {
    const rank = this.lastHudState?.styleRank ?? 'D';
    const score = this.lastHudState?.score ?? 0;
    const streak = this.lastHudState?.bestStreak ?? this.lastHudState?.streak ?? 0;

    // Result banner
    const result = snapshot.result ?? 'draw';
    const resultLabel = result === 'victory' ? 'VICTORY' : result === 'defeat' ? 'DEFEAT' : 'DRAW';
    const resultColor = result === 'victory' ? 'var(--ok)' : result === 'defeat' ? 'var(--danger)' : 'var(--accent-alt)';

    this.endTitle.textContent = resultLabel;
    this.endTitle.style.color = resultColor;
    this.endTitle.style.textShadow = `0 0 32px ${resultColor}`;
    this.endTitle.classList.remove('good', 'bad');

    this.endSubtitle.textContent = `${snapshot.resultReason ?? 'unknown'} · Score ${score.toLocaleString('en-US')} · Best Streak ${streak} · Rank ${rank}`;

    // Build scoreboard table
    this.endScoreboard.innerHTML = '';
    const table = buildScoreboardTable(snapshot);
    this.endScoreboard.appendChild(table);

    this.profile = applyMatchToProfile(this.profile, {
      won: result === 'victory',
      kills: snapshot.player.kills,
      score,
      styleRank: rank,
      bestStreak: streak
    });
    const historyEntry: MatchHistoryEntry = {
      map: this.settings.mapId,
      hero: this.settings.heroId,
      result,
      kills: snapshot.player.kills,
      deaths: snapshot.player.deaths,
      score,
      rank,
      timestamp: Date.now(),
    };
    this.profile = recordMatchResult(this.profile, historyEntry);
    saveProfile(this.profile);
    this.renderProfile();
    this.endQuickHero.value = this.settings.heroId;
    this.endQuickMap.value = this.settings.mapId;
    this.endQuickDifficulty.value = this.settings.botDifficulty;
    this.show('round-end', true);
  }

  private pushFeed(line: string): void {
    const node = document.createElement('div');
    node.className = 'feed-line';
    const tone = classifyFeedTone(line);
    if (tone) {
      node.classList.add(`feed-${tone}`);
    }
    node.textContent = line;
    this.feedRoot.prepend(node);

    while (this.feedRoot.childElementCount > MAX_FEED_LINES) {
      const last = this.feedRoot.lastElementChild;
      if (!last) {
        break;
      }
      last.remove();
    }
  }

  private show(screen: ScreenName, force = false): void {
    if (force) {
      this.nav.force(screen);
    } else {
      this.nav.transition(screen);
    }

    const active = this.nav.current;

    this.screens.menu.classList.toggle('hidden', active !== 'menu');
    this.screens.tutorial.classList.toggle('hidden', active !== 'tutorial');
    this.screens.settings.classList.toggle('hidden', active !== 'settings');
    this.screens.roundEnd.classList.toggle('hidden', active !== 'round-end');
    this.screens.fatal.classList.toggle('hidden', active !== 'fatal');
    this.screens.playingHud.classList.toggle('hidden', active !== 'playing');

    if (active !== 'playing') {
      this.runtime?.stop();
    }
  }

  private readSettingsFromInputs(): UserSettings {
    return sanitizeSettings({
      botCount: Number(this.botCountInput.value),
      roundSeconds: Number(this.roundSecondsInput.value),
      mapId: this.mapInput.value,
      heroId: this.heroInput.value as HeroId,
      botDifficulty: this.difficultyInput.value as BotDifficulty,
      mouseSensitivity: Number(this.sensitivityInput.value),
      sfxVolume: Number(this.sfxInput.value),
      renderScale: Number(this.renderScaleInput.value)
    });
  }

  private applySettingsToInputs(settings: UserSettings): void {
    this.mapInput.value = settings.mapId;
    this.heroInput.value = settings.heroId;
    this.difficultyInput.value = settings.botDifficulty;
    this.syncBotCountBounds(settings.mapId);
    this.botCountInput.value = String(settings.botCount);
    this.roundSecondsInput.value = String(settings.roundSeconds);
    this.sensitivityInput.value = settings.mouseSensitivity.toFixed(4);
    this.sfxInput.value = settings.sfxVolume.toFixed(2);
    this.renderScaleInput.value = String(settings.renderScale);
    this.sensitivityValue.textContent = settings.mouseSensitivity.toFixed(4);
    this.sfxValue.textContent = settings.sfxVolume.toFixed(2);
  }

  private populateMapOptions(): void {
    this.mapInput.innerHTML = '';
    for (const map of ALL_MAPS) {
      const option = document.createElement('option');
      option.value = map.id;
      option.textContent = map.name;
      this.mapInput.appendChild(option);
    }
  }

  private populateHeroOptions(): void {
    this.heroInput.innerHTML = '';
    for (const heroId of HERO_IDS) {
      const hero = getHeroSpec(heroId);
      const option = document.createElement('option');
      option.value = hero.id;
      option.textContent = `${hero.name} — ${hero.title}`;
      this.heroInput.appendChild(option);
    }
  }

  private populateRenderScaleOptions(): void {
    this.renderScaleInput.innerHTML = '';
    for (const { label, value } of RENDER_SCALE_OPTIONS) {
      const option = document.createElement('option');
      option.value = String(value);
      option.textContent = label;
      this.renderScaleInput.appendChild(option);
    }
  }

  private populateQuickSettingsOptions(): void {
    this.endQuickHero.innerHTML = '';
    for (const heroId of HERO_IDS) {
      const hero = getHeroSpec(heroId);
      const option = document.createElement('option');
      option.value = hero.id;
      option.textContent = hero.name;
      this.endQuickHero.appendChild(option);
    }

    this.endQuickMap.innerHTML = '';
    for (const map of ALL_MAPS) {
      const option = document.createElement('option');
      option.value = map.id;
      option.textContent = map.name;
      this.endQuickMap.appendChild(option);
    }

    this.endQuickDifficulty.innerHTML = '';
    for (const diff of ['easy', 'normal', 'hard'] as const) {
      const option = document.createElement('option');
      option.value = diff;
      option.textContent = diff.charAt(0).toUpperCase() + diff.slice(1);
      this.endQuickDifficulty.appendChild(option);
    }
  }

  private syncBotCountBounds(mapId: string): void {
    const map = getMapById(mapId) ?? TRAINING_MAP;
    const maxBots = Math.max(1, map.botSpawns.length);
    this.botCountInput.max = String(maxBots);

    const current = Number(this.botCountInput.value);
    if (!Number.isFinite(current)) {
      return;
    }

    const clamped = Math.max(1, Math.min(maxBots, Math.floor(current)));
    if (clamped !== current) {
      this.botCountInput.value = String(clamped);
    }
  }

  private flashIoStatus(message: string, color: string): void {
    this.settingsIoStatus.textContent = message;
    this.settingsIoStatus.style.color = color;
    setTimeout(() => {
      if (this.settingsIoStatus.textContent === message) {
        this.settingsIoStatus.textContent = '';
      }
    }, 2500);
  }

  private renderProfile(): void {
    const matches = this.profile.matches;
    const winRate = matches > 0 ? (this.profile.wins / matches) * 100 : 0;
    this.profileMatches.textContent = matches.toLocaleString('en-US');
    this.profileWinRate.textContent = `${winRate.toFixed(1)}%`;
    this.profileKills.textContent = this.profile.totalKills.toLocaleString('en-US');
    this.profileBestScore.textContent = this.profile.bestScore.toLocaleString('en-US');
    this.profileBestRank.textContent = this.profile.bestStyleRank;
    this.renderMatchHistory();
  }

  private renderMatchHistory(): void {
    this.profileHistoryBody.innerHTML = '';
    const history = this.profile.matchHistory;
    if (history.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.setAttribute('colspan', '7');
      td.setAttribute('style', 'text-align:center;padding:12px;color:#7da5cd;font-size:11px;');
      td.textContent = 'No matches played yet';
      tr.appendChild(td);
      this.profileHistoryBody.appendChild(tr);
      return;
    }
    for (let i = history.length - 1; i >= 0; i--) {
      const entry = history[i];
      const tr = document.createElement('tr');
      const resultTag = entry.result === 'victory' ? 'W' : entry.result === 'defeat' ? 'L' : 'D';
      const resultColor =
        entry.result === 'victory' ? '#7fffbe' : entry.result === 'defeat' ? '#ff6464' : '#ffd866';
      const date = new Date(entry.timestamp);
      const dateStr = `${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
      const cells = [
        dateStr,
        entry.map,
        entry.hero,
        `<span style="color:${resultColor};font-weight:700;">${resultTag}</span>`,
        `${entry.kills}/${entry.deaths}`,
        entry.score.toLocaleString('en-US'),
        entry.rank,
      ];
      const tdStyle =
        'padding:5px 8px;border-bottom:1px solid rgba(45,70,104,0.4);font-size:11px;white-space:nowrap;';
      for (const cell of cells) {
        const td = document.createElement('td');
        td.setAttribute('style', tdStyle);
        td.innerHTML = cell;
        tr.appendChild(td);
      }
      this.profileHistoryBody.appendChild(tr);
    }
  }
}

function queryNode<T extends HTMLElement>(root: HTMLElement, selector: string): T {
  const node = root.querySelector(selector);
  if (!(node instanceof HTMLElement)) {
    throw new Error(`Missing required element: ${selector}`);
  }
  return node as T;
}

function formatAbilityState(name: string, cooldownSeconds: number, activeSeconds: number): string {
  if (activeSeconds > 0.05) {
    return `${name} · ACTIVE ${activeSeconds.toFixed(1)}s`;
  }
  if (cooldownSeconds > 0.05) {
    return `${name} · CD ${cooldownSeconds.toFixed(1)}s`;
  }
  return `${name} · READY`;
}

function formatUltimateState(name: string, charge: number, ready: boolean, activeSeconds: number): string {
  if (activeSeconds > 0.05) {
    return `${name} · ULT ${activeSeconds.toFixed(1)}s`;
  }
  if (ready) {
    return `${name} · READY (F)`;
  }
  const progress = Math.max(0, Math.min(99, Math.floor(charge)));
  return `${name} · ${progress}%`;
}

function formatMeleeState(cooldownSeconds: number): string {
  if (cooldownSeconds > 0.05) {
    return `Blade V · CD ${cooldownSeconds.toFixed(1)}s`;
  }
  return 'Blade V · READY';
}

function clampValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function weaponLabel(id: string): string {
  const MAP: Record<string, string> = { pistol: 'PX-12', rifle: 'AR-9', shotgun: 'SG-7' };
  return MAP[id] ?? id.toUpperCase();
}

function buildScoreboardTable(snapshot: MatchSnapshot): HTMLTableElement {
  const TABLE_STYLE = [
    'width:100%',
    'border-collapse:collapse',
    "font-family:'Orbitron',monospace",
    'font-size:13px',
    'table-layout:fixed'
  ].join(';');

  const TH_STYLE = [
    'padding:7px 10px',
    'text-align:left',
    'font-size:10px',
    'letter-spacing:0.1em',
    'text-transform:uppercase',
    'color:#7da5cd',
    'border-bottom:1px solid rgba(77,126,168,0.7)',
    'white-space:nowrap'
  ].join(';');

  const TD_BASE = [
    'padding:8px 10px',
    'border-bottom:1px solid rgba(45,70,104,0.5)',
    'overflow:hidden',
    'text-overflow:ellipsis',
    'white-space:nowrap'
  ].join(';');

  const PLAYER_ROW_STYLE = [
    'background:rgba(29,64,92,0.45)',
    'color:#7cf6ff',
    'text-shadow:0 0 10px rgba(124,246,255,0.28)'
  ].join(';');

  const DEAD_ROW_STYLE = [
    'background:rgba(53,17,17,0.32)',
    'color:#c08080'
  ].join(';');

  const STATUS_ALIVE = [
    'display:inline-block',
    'padding:2px 7px',
    'border-radius:999px',
    'font-size:10px',
    'background:rgba(13,53,38,0.8)',
    'border:1px solid rgba(100,220,160,0.6)',
    'color:#7fffbe',
    'letter-spacing:0.07em'
  ].join(';');

  const STATUS_DEAD = [
    'display:inline-block',
    'padding:2px 7px',
    'border-radius:999px',
    'font-size:10px',
    'background:rgba(53,17,17,0.8)',
    'border:1px solid rgba(220,100,100,0.6)',
    'color:#ff6464',
    'letter-spacing:0.07em'
  ].join(';');

  const table = document.createElement('table');
  table.setAttribute('style', TABLE_STYLE);

  // Header
  const thead = table.createTHead();
  const headerRow = thead.insertRow();
  for (const [label, width] of [
    ['Name', '40%'],
    ['K', '12%'],
    ['D', '12%'],
    ['Weapon', '22%'],
    ['Status', '14%']
  ] as [string, string][]) {
    const th = document.createElement('th');
    th.setAttribute('style', `${TH_STYLE};width:${width}`);
    th.textContent = label;
    headerRow.appendChild(th);
  }

  // Body
  const tbody = table.createTBody();

  const allFighters = [{ fighter: snapshot.player, isPlayer: true }, ...snapshot.bots.map((b) => ({ fighter: b, isPlayer: false }))];

  for (const { fighter, isPlayer } of allFighters) {
    const tr = tbody.insertRow();
    const rowStyle = isPlayer ? PLAYER_ROW_STYLE : !fighter.alive ? DEAD_ROW_STYLE : '';
    if (rowStyle) {
      tr.setAttribute('style', rowStyle);
    }

    const cells = [
      isPlayer ? 'Player' : fighter.id,
      String(fighter.kills),
      String(fighter.deaths),
      weaponLabel(fighter.weapon),
      fighter.alive ? 'ALIVE' : 'DEAD'
    ];

    for (const [i, text] of cells.entries()) {
      const td = tr.insertCell();
      if (i === 4) {
        // Status badge
        const badge = document.createElement('span');
        badge.setAttribute('style', fighter.alive ? STATUS_ALIVE : STATUS_DEAD);
        badge.textContent = text;
        td.setAttribute('style', TD_BASE);
        td.appendChild(badge);
      } else {
        td.setAttribute('style', TD_BASE);
        td.textContent = text;
      }
    }
  }

  return table;
}

function classifyFeedTone(line: string): 'callout' | 'good' | 'bad' | null {
  const normalized = line.toLowerCase();
  if (normalized.includes('headshot')) {
    return 'callout';
  }
  if (
    normalized.includes('double kill') ||
    normalized.includes('triple kill') ||
    normalized.includes('quad kill') ||
    normalized.includes('rampage') ||
    normalized.includes('unstoppable') ||
    normalized.includes('monster streak') ||
    normalized.includes('ready')
  ) {
    return 'callout';
  }
  if (normalized.includes('round ended: victory')) {
    return 'good';
  }
  if (normalized.includes('round ended: defeat')) {
    return 'bad';
  }
  if (normalized.includes('player eliminated')) {
    return 'good';
  }
  if (normalized.includes('eliminated player')) {
    return 'bad';
  }
  return null;
}

const template = `
  <div id="canvas-root" class="canvas-root"></div>

  <section id="screen-menu" class="screen">
    <div class="panel panel-menu">
      <span class="menu-badge">Season 01 / Neon Strike Protocol</span>
      <h1 class="title-main">Tactical Arena: Contract Mode</h1>
      <p class="lead">
        High-pressure single-player tactical shooter with score chains, momentum economy, and objective pacing.
      </p>
      <div class="menu-metrics">
        <article class="metric-card">
          <span>Combat Loop</span>
          <strong>Momentum + Style Rank</strong>
        </article>
        <article class="metric-card">
          <span>Mode</span>
          <strong>Hunter Contract</strong>
        </article>
        <article class="metric-card">
          <span>Presentation</span>
          <strong>Stylized Neon Brutalism</strong>
        </article>
      </div>
      <div class="career-board">
        <article class="career-card">
          <span>Matches</span>
          <strong id="profile-matches">0</strong>
        </article>
        <article class="career-card">
          <span>Win Rate</span>
          <strong id="profile-win-rate">0.0%</strong>
        </article>
        <article class="career-card">
          <span>Total Kills</span>
          <strong id="profile-kills">0</strong>
        </article>
        <article class="career-card">
          <span>Best Score</span>
          <strong id="profile-best-score">0</strong>
        </article>
        <article class="career-card">
          <span>Best Rank</span>
          <strong id="profile-best-rank">D</strong>
        </article>
      </div>
      <div style="margin-top:16px;max-height:260px;overflow:auto;border:1px solid rgba(45,70,104,0.5);border-radius:8px;background:rgba(7,13,23,0.6);">
        <table style="width:100%;border-collapse:collapse;font-family:'Orbitron',monospace;font-size:11px;table-layout:auto;">
          <thead><tr>
            <th style="padding:6px 8px;text-align:left;font-size:9px;letter-spacing:0.08em;text-transform:uppercase;color:#7da5cd;border-bottom:1px solid rgba(77,126,168,0.5);">Date</th>
            <th style="padding:6px 8px;text-align:left;font-size:9px;letter-spacing:0.08em;text-transform:uppercase;color:#7da5cd;border-bottom:1px solid rgba(77,126,168,0.5);">Map</th>
            <th style="padding:6px 8px;text-align:left;font-size:9px;letter-spacing:0.08em;text-transform:uppercase;color:#7da5cd;border-bottom:1px solid rgba(77,126,168,0.5);">Hero</th>
            <th style="padding:6px 8px;text-align:center;font-size:9px;letter-spacing:0.08em;text-transform:uppercase;color:#7da5cd;border-bottom:1px solid rgba(77,126,168,0.5);">W/L</th>
            <th style="padding:6px 8px;text-align:center;font-size:9px;letter-spacing:0.08em;text-transform:uppercase;color:#7da5cd;border-bottom:1px solid rgba(77,126,168,0.5);">K/D</th>
            <th style="padding:6px 8px;text-align:right;font-size:9px;letter-spacing:0.08em;text-transform:uppercase;color:#7da5cd;border-bottom:1px solid rgba(77,126,168,0.5);">Score</th>
            <th style="padding:6px 8px;text-align:center;font-size:9px;letter-spacing:0.08em;text-transform:uppercase;color:#7da5cd;border-bottom:1px solid rgba(77,126,168,0.5);">Rank</th>
          </tr></thead>
          <tbody id="profile-history-body"></tbody>
        </table>
      </div>
      <div class="menu-actions">
        <button id="btn-start">Deploy</button>
        <button id="btn-tutorial">Operator Briefing</button>
        <button id="btn-settings">Loadout Settings</button>
      </div>
    </div>
  </section>

  <section id="screen-tutorial" class="screen hidden">
    <div class="panel">
      <h2>Operator Briefing</h2>
      <ul class="briefing-list">
        <li>Movement: W/A/S/D or Arrow keys · Sprint with Shift · Crouch with C · Jump with Space</li>
        <li>Aim and fire: mouse + left click · ADS with right click (auto pointer lock)</li>
        <li>Weapon switch: 1 / 2 / 3 or mouse wheel (pistol, rifle, shotgun)</li>
        <li>Reload: R · Melee: V · Hero abilities: Q (primary) / E (secondary) / F (ultimate) · Hero swap: X</li>
        <li>Build momentum with chained kills to climb style ranks D to S.</li>
        <li>Complete the contract objective early for a high-value score bonus.</li>
      </ul>
      <button id="btn-back-tutorial">Back</button>
    </div>
  </section>

  <section id="screen-settings" class="screen hidden">
    <div class="panel">
      <h2>Loadout Settings</h2>
      <p class="lead">Tune pacing, challenge, and input profile before each contract run.</p>
      <div class="settings-grid">
        <div class="row">
          <label for="setting-bots">Bot Count</label>
          <input id="setting-bots" type="number" min="1" max="5" step="1" />
        </div>
        <div class="row">
          <label for="setting-round-seconds">Round Seconds</label>
          <input id="setting-round-seconds" type="number" min="30" max="300" step="5" />
        </div>
        <div class="row">
          <label for="setting-map">Map</label>
          <select id="setting-map"></select>
        </div>
        <div class="row">
          <label for="setting-hero">Hero</label>
          <select id="setting-hero"></select>
        </div>
        <div class="row">
          <label for="setting-difficulty">Bot Difficulty</label>
          <select id="setting-difficulty">
            <option value="easy">Easy</option>
            <option value="normal">Normal</option>
            <option value="hard">Hard</option>
          </select>
        </div>
        <div class="row">
          <label for="setting-render-scale">Render Quality</label>
          <select id="setting-render-scale"></select>
        </div>
        <div class="row">
          <label for="setting-sensitivity">Mouse Sensitivity</label>
          <div class="setting-value-wrap">
            <input id="setting-sensitivity" type="range" min="0.0008" max="0.009" step="0.0001" />
            <span id="setting-sensitivity-value"></span>
          </div>
        </div>
        <div class="row">
          <label for="setting-volume">SFX Volume</label>
          <div class="setting-value-wrap">
            <input id="setting-volume" type="range" min="0" max="1" step="0.01" />
            <span id="setting-volume-value"></span>
          </div>
        </div>
      </div>
      <div class="menu-actions">
        <button id="btn-settings-save">Save</button>
        <button id="btn-settings-reset">Reset Defaults</button>
        <button id="btn-back-settings">Back</button>
      </div>
      <div class="menu-actions" style="margin-top:8px;">
        <button id="btn-settings-export">Export Settings</button>
        <button id="btn-settings-import">Import Settings</button>
        <span id="settings-io-status" style="font-size:12px;letter-spacing:0.04em;opacity:0.85;align-self:center;"></span>
      </div>
    </div>
  </section>

  <section id="screen-playing-hud" class="hud hidden">
    <canvas id="minimap" style="position:absolute;top:12px;right:12px;z-index:10;border:1px solid rgba(120,245,255,0.3);border-radius:4px;" width="160" height="160" aria-hidden="true"></canvas>
    <div id="hud-damage-overlay" class="hud-damage-overlay" aria-hidden="true"></div>
    <div id="hud-ability-vfx" class="hud-ability-vfx" aria-hidden="true"></div>
    <div class="hud-grid">
      <article class="hud-card"><span class="hud-label">Health</span><strong id="hud-health" class="hud-value">100 / 100</strong></article>
      <article class="hud-card"><span class="hud-label">Hero (X)</span><strong id="hud-hero" class="hud-value">Vanguard · Frontline Bruiser · X swap</strong></article>
      <article class="hud-card"><span class="hud-label">Weapon</span><strong id="hud-weapon" class="hud-value">AR-9 Rifle</strong></article>
      <article class="hud-card"><span class="hud-label">Map</span><strong id="hud-map" class="hud-value">Training Yard</strong></article>
      <article class="hud-card"><span class="hud-label">Difficulty</span><strong id="hud-difficulty" class="hud-value">NORMAL</strong></article>
      <article class="hud-card"><span class="hud-label">Ammo</span><strong id="hud-ammo" class="hud-value">30 | 90</strong></article>
      <article class="hud-card"><span class="hud-label">Ability Q</span><strong id="hud-ability-primary" class="hud-value">Ram Dash · READY</strong></article>
      <article class="hud-card"><span class="hud-label">Ability E</span><strong id="hud-ability-secondary" class="hud-value">Fortify · READY</strong></article>
      <article class="hud-card"><span class="hud-label">Ultimate F</span><strong id="hud-ultimate" class="hud-value">Earthshatter · 0%</strong></article>
      <article class="hud-card"><span class="hud-label">Melee V</span><strong id="hud-melee" class="hud-value">Blade V · READY</strong></article>
      <article class="hud-card"><span class="hud-label">Mobility</span><strong id="hud-mobility" class="hud-value">100% stamina · RUN · HIP · JUMP READY</strong></article>
      <article class="hud-card"><span class="hud-label">Bots Alive</span><strong id="hud-bots" class="hud-value">3</strong></article>
      <article class="hud-card"><span class="hud-label">Time Left</span><strong id="hud-timer" class="hud-value">90s</strong></article>
      <article class="hud-card"><span class="hud-label">K / D</span><strong id="hud-kd" class="hud-value">0 / 0</strong></article>
      <article class="hud-card"><span class="hud-label">Momentum</span><strong id="hud-momentum" class="hud-value">0%</strong></article>
      <article class="hud-card"><span class="hud-label">Style Rank</span><strong id="hud-rank" class="hud-value hud-rank-value">D</strong></article>
      <article class="hud-card"><span class="hud-label">Score</span><strong id="hud-score" class="hud-value">0</strong></article>
      <article class="hud-card"><span class="hud-label">Streak</span><strong id="hud-streak" class="hud-value">0</strong></article>
    </div>
    <div class="hud-contract">
      <span class="hud-label">Contract Objective</span>
      <strong id="hud-contract" class="hud-value">Eliminate targets before deadline</strong>
      <div class="hud-contract-bar"><div id="hud-contract-fill" class="hud-contract-fill"></div></div>
    </div>
    <div id="hud-health-bar" class="hud-health-bar" aria-hidden="true">
      <div id="hud-health-bar-fill" class="hud-health-bar-fill"></div>
      <span id="hud-health-bar-text" class="hud-health-bar-text">100 / 100</span>
    </div>
    <div id="hud-ammo-dots" class="hud-ammo-dots" aria-hidden="true"></div>
    <svg id="hud-ult-arc-svg" class="hud-ult-arc-svg" viewBox="0 0 48 48" aria-hidden="true">
      <path id="hud-ult-arc-bg" class="hud-ult-arc-bg" d="M 2 24 A 22 22 0 1 1 1.999 24" fill="none" stroke="rgba(124,246,255,0.12)" stroke-width="2.5"/>
      <path id="hud-ult-arc" fill="none" stroke="#7cf6ff" stroke-width="2.5" stroke-linecap="round" d=""/>
    </svg>
    <div id="hud-headshot-flash" class="hud-headshot-flash" aria-hidden="true"></div>
    <div id="hud-hit-confirm" class="hud-hit-confirm" aria-hidden="true"></div>
    <div id="hud-kill-confirm" class="hud-kill-confirm" aria-hidden="true"></div>
    <div id="hud-crosshair" class="crosshair" aria-hidden="true"></div>
    <div id="hud-feed" class="feed" aria-live="polite"></div>
    <div id="pause-overlay" class="pause-overlay hidden" role="dialog" aria-label="Game Paused" aria-modal="true">
      <div class="pause-panel">
        <h2 class="pause-title">PAUSED</h2>
        <p class="pause-hint">Press Escape to resume</p>
        <div class="pause-actions">
          <button id="btn-pause-resume" class="pause-btn">Resume</button>
          <button id="btn-pause-quit" class="pause-btn pause-btn-quit">Quit to Menu</button>
        </div>
      </div>
    </div>
  </section>

  <section id="screen-round-end" class="screen hidden">
    <div class="panel" style="width:min(860px,95vw);overflow:hidden auto;max-height:90vh;">
      <h2 id="end-title" style="font-size:clamp(32px,7vw,64px);letter-spacing:0.1em;margin-bottom:6px;transition:color 200ms ease;">Round Ended</h2>
      <p id="end-subtitle" style="margin:0 0 20px;font-size:13px;letter-spacing:0.04em;"></p>
      <div id="end-scoreboard" style="margin-bottom:20px;border:1px solid rgba(45,70,104,0.7);border-radius:10px;overflow:hidden;background:rgba(7,13,23,0.72);"></div>
      <div style="display:flex;gap:12px;align-items:center;justify-content:center;margin-bottom:16px;flex-wrap:wrap;">
        <label style="display:flex;align-items:center;gap:6px;font-size:11px;letter-spacing:0.06em;color:#7da5cd;text-transform:uppercase;">Hero
          <select id="end-quick-hero" style="background:rgba(7,13,23,0.85);color:#c8dce8;border:1px solid rgba(77,126,168,0.5);border-radius:4px;padding:4px 8px;font-family:'Orbitron',monospace;font-size:12px;cursor:pointer;"></select>
        </label>
        <label style="display:flex;align-items:center;gap:6px;font-size:11px;letter-spacing:0.06em;color:#7da5cd;text-transform:uppercase;">Map
          <select id="end-quick-map" style="background:rgba(7,13,23,0.85);color:#c8dce8;border:1px solid rgba(77,126,168,0.5);border-radius:4px;padding:4px 8px;font-family:'Orbitron',monospace;font-size:12px;cursor:pointer;"></select>
        </label>
        <label style="display:flex;align-items:center;gap:6px;font-size:11px;letter-spacing:0.06em;color:#7da5cd;text-transform:uppercase;">Difficulty
          <select id="end-quick-difficulty" style="background:rgba(7,13,23,0.85);color:#c8dce8;border:1px solid rgba(77,126,168,0.5);border-radius:4px;padding:4px 8px;font-family:'Orbitron',monospace;font-size:12px;cursor:pointer;"></select>
        </label>
      </div>
      <div class="end-actions">
        <button id="btn-end-rematch">Rematch</button>
        <button id="btn-end-menu">Main Menu</button>
      </div>
    </div>
  </section>

  <section id="screen-fatal" class="error-overlay hidden">
    <div>
      <h3>Runtime Failure (Fail-safe active)</h3>
      <p>The loop has been stopped to keep the runtime stable.</p>
      <pre id="fatal-message"></pre>
      <button id="btn-fatal-menu">Back To Menu</button>
    </div>
  </section>
`;
