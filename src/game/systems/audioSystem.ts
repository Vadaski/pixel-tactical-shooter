import type { MatchEvent, WeaponId } from '../types';

export interface AudioHookEvent {
  type: 'fire' | 'melee' | 'hit' | 'death' | 'round-end' | 'ability';
  payload: MatchEvent;
}

type AudioListener = (event: AudioHookEvent) => void;

export class AudioSystem {
  private readonly listeners = new Set<AudioListener>();
  private volume = 0.45;
  private paused = false;
  private enabled = true;
  private audioContext: AudioContext | null = null;
  private musicMasterGain: GainNode | null = null;
  private musicRunning = false;
  private combatMix = 0;
  private transientDrive = 0;

  // Drum sequencer state
  private drumInterval: ReturnType<typeof setInterval> | null = null;
  private drumBeatIndex = 0;

  // Bass sequencer state
  private bassOscillator: OscillatorNode | null = null;
  private bassGain: GainNode | null = null;
  private bassBeatIndex = 0;
  private bassInterval: ReturnType<typeof setInterval> | null = null;

  // Pad layers
  private padOscillators: OscillatorNode[] = [];
  private padGains: GainNode[] = [];
  private padFilter: BiquadFilterNode | null = null;

  // Noise buffer for drums
  private noiseBuffer: AudioBuffer | null = null;

  // Reverb send bus
  private reverbSend: GainNode | null = null;
  private reverbWet: GainNode | null = null;
  private sfxDry: GainNode | null = null;

  public on(listener: AudioListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public emit(event: MatchEvent): void {
    if (!isAudioEvent(event)) {
      return;
    }

    const hookEvent: AudioHookEvent = {
      type: event.type,
      payload: event
    };

    for (const listener of this.listeners) {
      listener(hookEvent);
    }

    this.transientDrive = clamp(this.transientDrive + cueDrive(event.type), 0, 1);

    if (this.enabled) {
      this.startMusicIfPossible();
      this.playSfx(event);
      this.syncMusicLevel();
    }
  }

  public setCombatMix(nextMix: number): void {
    this.combatMix = clamp(nextMix, 0, 1);
    this.transientDrive = Math.max(0, this.transientDrive - 0.08);
    if (!this.enabled) {
      return;
    }
    this.startMusicIfPossible();
    this.syncMusicLevel();
  }

  public setVolume(nextVolume: number): void {
    this.volume = clamp(nextVolume, 0, 1);
    this.syncMusicLevel();
  }

  public getVolume(): number {
    return this.volume;
  }

  public setPauseMode(paused: boolean): void {
    this.paused = paused;
    this.syncMusicLevel();
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stopMusic();
    } else {
      this.startMusicIfPossible();
    }
    this.syncMusicLevel();
  }

  public getEnabled(): boolean {
    return this.enabled;
  }

  public resumeIfNeeded(): Promise<void> {
    const context = this.ensureContext();
    if (!context || context.state !== 'suspended') {
      this.startMusicIfPossible();
      return Promise.resolve();
    }
    return context.resume().then(() => {
      this.startMusicIfPossible();
      this.syncMusicLevel();
    });
  }

  private ensureContext(): AudioContext | null {
    if (this.audioContext) {
      return this.audioContext;
    }

    const AudioContextCtor =
      globalThis.AudioContext ??
      (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioContextCtor) {
      return null;
    }

    this.audioContext = new AudioContextCtor();
    return this.audioContext;
  }

  private createNoiseBuffer(): AudioBuffer | null {
    const context = this.audioContext;
    if (!context) return null;
    if (this.noiseBuffer) return this.noiseBuffer;

    const bufferSize = context.sampleRate * 0.5;
    const buffer = context.createBuffer(1, bufferSize, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  /**
   * Build an algorithmic reverb using a feedback delay network (4 delay lines
   * with allpass-style feedback). This avoids loading impulse response files
   * while still producing convincing room-scale reflections.
   */
  private createReverbBus(context: AudioContext): void {
    if (this.reverbSend) return;

    // Send gain — controls how much signal enters the reverb
    const send = context.createGain();
    send.gain.setValueAtTime(REVERB_SEND_LEVEL, context.currentTime);
    this.reverbSend = send;

    // Dry path for SFX (goes straight to destination)
    const dry = context.createGain();
    dry.gain.setValueAtTime(1 - REVERB_SEND_LEVEL, context.currentTime);
    dry.connect(context.destination);
    this.sfxDry = dry;

    // Wet output
    const wet = context.createGain();
    wet.gain.setValueAtTime(0.7, context.currentTime);
    wet.connect(context.destination);
    this.reverbWet = wet;

    // Pre-delay (simulates initial reflection gap)
    const preDelay = context.createDelay(0.1);
    preDelay.delayTime.setValueAtTime(0.012, context.currentTime);

    // Feedback delay network: 4 delay lines with varied times + damping
    const delayTimes = [0.029, 0.041, 0.053, 0.067];
    const feedbackGain = 0.45;

    // Input diffuser — mild highpass to keep reverb from getting muddy
    const inputFilter = context.createBiquadFilter();
    inputFilter.type = "highpass";
    inputFilter.frequency.setValueAtTime(250, context.currentTime);

    // Damping filter on feedback — simulates air absorption
    const dampFilter = context.createBiquadFilter();
    dampFilter.type = "lowpass";
    dampFilter.frequency.setValueAtTime(4500, context.currentTime);
    dampFilter.Q.setValueAtTime(0.5, context.currentTime);

    // Mix bus for delay outputs
    const mixBus = context.createGain();
    mixBus.gain.setValueAtTime(0.35, context.currentTime);

    send.connect(preDelay);
    preDelay.connect(inputFilter);

    for (const dt of delayTimes) {
      const delay = context.createDelay(0.1);
      delay.delayTime.setValueAtTime(dt, context.currentTime);

      const fb = context.createGain();
      fb.gain.setValueAtTime(feedbackGain, context.currentTime);

      inputFilter.connect(delay);
      delay.connect(fb);
      fb.connect(dampFilter);
      dampFilter.connect(delay); // feedback loop
      delay.connect(mixBus);
    }

    mixBus.connect(wet);
  }

  /** Return the SFX output node — either the reverb-routed bus or raw destination. */
  private sfxOutput(context: AudioContext): { dry: AudioNode; send: AudioNode } {
    this.createReverbBus(context);
    return {
      dry: this.sfxDry ?? context.destination,
      send: this.reverbSend ?? context.destination,
    };
  }

  private startMusicIfPossible(): void {
    if (!this.enabled) {
      return;
    }

    const context = this.ensureContext();
    if (!context || this.musicRunning || context.state === 'suspended') {
      return;
    }

    const master = context.createGain();
    master.gain.setValueAtTime(this.volume * 0.18, context.currentTime);
    master.connect(context.destination);
    this.musicMasterGain = master;
    this.musicRunning = true;

    this.createNoiseBuffer();
    this.startPads(context, master);
    this.startBassSequencer(context, master);
    this.startDrumSequencer(context, master);
    this.syncMusicLevel();
  }

  private startPads(context: AudioContext, master: GainNode): void {
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(800, context.currentTime);
    filter.Q.setValueAtTime(0.7, context.currentTime);
    filter.connect(master);
    this.padFilter = filter;

    const padConfigs = [
      { freq: 220, detune: -3, type: 'triangle' as OscillatorType, gain: 0.35 },
      { freq: 220, detune: 3, type: 'triangle' as OscillatorType, gain: 0.35 },
      { freq: 330, detune: 0, type: 'sine' as OscillatorType, gain: 0.18 },
      { freq: 440, detune: -5, type: 'sine' as OscillatorType, gain: 0.12 }
    ];

    for (const cfg of padConfigs) {
      const osc = context.createOscillator();
      osc.type = cfg.type;
      osc.frequency.setValueAtTime(cfg.freq, context.currentTime);
      osc.detune.setValueAtTime(cfg.detune, context.currentTime);

      const gain = context.createGain();
      gain.gain.setValueAtTime(cfg.gain, context.currentTime);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(context.currentTime);

      this.padOscillators.push(osc);
      this.padGains.push(gain);
    }
  }

  private startBassSequencer(context: AudioContext, master: GainNode): void {
    const bassGain = context.createGain();
    bassGain.gain.setValueAtTime(0.4, context.currentTime);
    bassGain.connect(master);
    this.bassGain = bassGain;

    const osc = context.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(BASS_NOTES[0], context.currentTime);

    const bassFilter = context.createBiquadFilter();
    bassFilter.type = 'lowpass';
    bassFilter.frequency.setValueAtTime(300, context.currentTime);
    bassFilter.Q.setValueAtTime(2, context.currentTime);

    osc.connect(bassFilter);
    bassFilter.connect(bassGain);
    osc.start(context.currentTime);
    this.bassOscillator = osc;
    this.bassBeatIndex = 0;

    const beatMs = (60 / BPM) * 1000;
    this.bassInterval = setInterval(() => {
      this.bassBeatIndex = (this.bassBeatIndex + 1) % BASS_NOTES.length;
      if (this.bassOscillator && this.audioContext) {
        const now = this.audioContext.currentTime;
        this.bassOscillator.frequency.setTargetAtTime(
          BASS_NOTES[this.bassBeatIndex],
          now,
          0.02
        );
      }
    }, beatMs);
  }

  private startDrumSequencer(_context: AudioContext, _master: GainNode): void {
    this.drumBeatIndex = 0;
    const beatMs = (60 / BPM / 2) * 1000; // eighth notes

    this.drumInterval = setInterval(() => {
      if (!this.audioContext || !this.musicMasterGain) return;
      const intensity = computeMusicIntensity(this.combatMix, this.transientDrive);
      const pattern = DRUM_PATTERN[this.drumBeatIndex % DRUM_PATTERN.length];
      const now = this.audioContext.currentTime;

      if (pattern.kick) {
        this.playKick(now, intensity);
      }
      if (pattern.hihat && intensity > 0.15) {
        this.playHihat(now, intensity);
      }
      if (pattern.snare && intensity > 0.3) {
        this.playSnare(now, intensity);
      }

      this.drumBeatIndex++;
    }, beatMs);
  }

  private playKick(now: number, intensity: number): void {
    const context = this.audioContext;
    if (!context || !this.musicMasterGain) return;

    const osc = context.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.08);

    const gain = context.createGain();
    const vol = this.volume * (0.25 + intensity * 0.2);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(this.musicMasterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private playHihat(now: number, intensity: number): void {
    const context = this.audioContext;
    const noiseBuffer = this.noiseBuffer;
    if (!context || !this.musicMasterGain || !noiseBuffer) return;

    const source = context.createBufferSource();
    source.buffer = noiseBuffer;

    const filter = context.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(7000, now);

    const gain = context.createGain();
    const vol = this.volume * (0.08 + intensity * 0.1);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicMasterGain);
    source.start(now);
    source.stop(now + 0.05);
  }

  private playSnare(now: number, intensity: number): void {
    const context = this.audioContext;
    const noiseBuffer = this.noiseBuffer;
    if (!context || !this.musicMasterGain || !noiseBuffer) return;

    const source = context.createBufferSource();
    source.buffer = noiseBuffer;

    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3000, now);
    filter.Q.setValueAtTime(1, now);

    const gain = context.createGain();
    const vol = this.volume * (0.12 + intensity * 0.12);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    // Tonal body
    const osc = context.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, now);
    const oscGain = context.createGain();
    oscGain.gain.setValueAtTime(vol * 0.4, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicMasterGain);
    osc.connect(oscGain);
    oscGain.connect(this.musicMasterGain);

    source.start(now);
    source.stop(now + 0.1);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  private stopMusic(): void {
    if (this.drumInterval !== null) {
      clearInterval(this.drumInterval);
      this.drumInterval = null;
    }
    if (this.bassInterval !== null) {
      clearInterval(this.bassInterval);
      this.bassInterval = null;
    }

    for (const osc of this.padOscillators) {
      try { osc.stop(); } catch { /* already stopped */ }
      osc.disconnect();
    }
    this.padOscillators = [];
    this.padGains = [];
    this.padFilter = null;

    if (this.bassOscillator) {
      try { this.bassOscillator.stop(); } catch { /* already stopped */ }
      this.bassOscillator.disconnect();
      this.bassOscillator = null;
    }
    if (this.bassGain) {
      this.bassGain.disconnect();
      this.bassGain = null;
    }

    if (this.musicMasterGain) {
      this.musicMasterGain.disconnect();
      this.musicMasterGain = null;
    }

    if (this.reverbSend) {
      this.reverbSend.disconnect();
      this.reverbSend = null;
    }
    if (this.reverbWet) {
      this.reverbWet.disconnect();
      this.reverbWet = null;
    }
    if (this.sfxDry) {
      this.sfxDry.disconnect();
      this.sfxDry = null;
    }

    this.musicRunning = false;
  }

  private syncMusicLevel(): void {
    if (!this.musicMasterGain || !this.audioContext) {
      return;
    }

    const intensity = computeMusicIntensity(this.combatMix, this.transientDrive);
    const now = this.audioContext.currentTime;

    // Master volume — attenuate to 15% when game is paused
    const pauseMultiplier = this.paused ? 0.15 : 1;
    const target = this.enabled ? this.volume * pauseMultiplier * (0.12 + intensity * 0.22) : 0;
    this.musicMasterGain.gain.setTargetAtTime(target, now, 0.1);

    // Open pad filter with intensity
    if (this.padFilter) {
      const filterFreq = 400 + intensity * 3600;
      this.padFilter.frequency.setTargetAtTime(filterFreq, now, 0.2);
    }

    // Adjust bass volume with intensity
    if (this.bassGain) {
      this.bassGain.gain.setTargetAtTime(0.2 + intensity * 0.35, now, 0.1);
    }

    // Shift pad pitch slightly with intensity
    for (let i = 0; i < this.padOscillators.length; i++) {
      const padGain = this.padGains[i];
      if (padGain) {
        const base = i < 2 ? 0.35 : i === 2 ? 0.18 : 0.12;
        padGain.gain.setTargetAtTime(base + intensity * 0.15, now, 0.2);
      }
    }
  }

  private playSfx(event: Extract<MatchEvent, { type: AudioHookEvent['type'] }>): void {
    const context = this.ensureContext();
    if (!context || this.volume <= 0) return;

    const now = context.currentTime;

    if (event.type === 'fire') {
      this.playFireSfx(context, now, event.weapon);
    } else if (event.type === 'hit') {
      this.playHitSfx(context, now, event.headshot);
    } else if (event.type === 'death') {
      this.playDeathSfx(context, now);
    } else if (event.type === 'melee') {
      this.playMeleeSfx(context, now);
    } else if (event.type === 'round-end') {
      this.playRoundEndSfx(context, now);
    } else if (event.type === 'ability') {
      this.playAbilitySfx(context, now, event.slot);
    }
  }

  private playFireSfx(context: AudioContext, now: number, weapon: WeaponId): void {
    const noiseBuffer = this.noiseBuffer ?? this.createNoiseBuffer();
    if (!noiseBuffer) return;

    const { dry, send } = this.sfxOutput(context);

    /** Helper: route a node to both dry + reverb send. */
    const routeToSfxBus = (node: AudioNode): void => {
      node.connect(dry);
      node.connect(send);
    };

    if (weapon === "pistol") {
      this.playPistolSfx(context, now, noiseBuffer, routeToSfxBus);
    } else if (weapon === "rifle") {
      this.playRifleSfx(context, now, noiseBuffer, routeToSfxBus);
    } else if (weapon === "shotgun") {
      this.playShotgunSfx(context, now, noiseBuffer, routeToSfxBus);
    } else if (weapon === "sniper") {
      this.playSniperSfx(context, now, noiseBuffer, routeToSfxBus);
    } else {
      this.playSmgSfx(context, now, noiseBuffer, routeToSfxBus);
    }
  }

  /** Pistol: snappy mid-frequency pop, short decay */
  private playPistolSfx(
    ctx: AudioContext,
    now: number,
    buf: AudioBuffer,
    route: (n: AudioNode) => void,
  ): void {
    // Mid-freq noise pop
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(3200, now);
    bp.Q.setValueAtTime(2.5, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(this.volume * 0.16, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    noise.connect(bp);
    bp.connect(noiseGain);
    route(noiseGain);
    noise.start(now);
    noise.stop(now + 0.05);

    // Snappy tonal body
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.03);
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(this.volume * 0.14, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(oscGain);
    route(oscGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** Rifle: punchy mid-low burst with metallic ring */
  private playRifleSfx(
    ctx: AudioContext,
    now: number,
    buf: AudioBuffer,
    route: (n: AudioNode) => void,
  ): void {
    // Broadband burst
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(2200, now);
    bp.Q.setValueAtTime(1.2, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(this.volume * 0.18, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    noise.connect(bp);
    bp.connect(noiseGain);
    route(noiseGain);
    noise.start(now);
    noise.stop(now + 0.08);

    // Mid-low punch
    const thump = ctx.createOscillator();
    thump.type = "sawtooth";
    thump.frequency.setValueAtTime(180, now);
    thump.frequency.exponentialRampToValueAtTime(60, now + 0.06);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(this.volume * 0.16, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    thump.connect(thumpGain);
    route(thumpGain);
    thump.start(now);
    thump.stop(now + 0.09);

    // Metallic ring (high sine with fast decay)
    const ring = ctx.createOscillator();
    ring.type = "sine";
    ring.frequency.setValueAtTime(3800, now);
    ring.frequency.exponentialRampToValueAtTime(2800, now + 0.04);
    const ringGain = ctx.createGain();
    ringGain.gain.setValueAtTime(this.volume * 0.06, now);
    ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    ring.connect(ringGain);
    route(ringGain);
    ring.start(now);
    ring.stop(now + 0.08);
  }

  /** Shotgun: wide-band boom with longer low-end tail */
  private playShotgunSfx(
    ctx: AudioContext,
    now: number,
    buf: AudioBuffer,
    route: (n: AudioNode) => void,
  ): void {
    // Wide-band blast
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1100, now);
    bp.Q.setValueAtTime(0.4, now); // very wide Q

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(this.volume * 0.24, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    noise.connect(bp);
    bp.connect(noiseGain);
    route(noiseGain);
    noise.start(now);
    noise.stop(now + 0.14);

    // Deep bass thump with long tail
    const thump = ctx.createOscillator();
    thump.type = "sine";
    thump.frequency.setValueAtTime(85, now);
    thump.frequency.exponentialRampToValueAtTime(28, now + 0.15);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(this.volume * 0.22, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thump.connect(thumpGain);
    route(thumpGain);
    thump.start(now);
    thump.stop(now + 0.2);

    // Secondary low-mid body
    const body = ctx.createOscillator();
    body.type = "triangle";
    body.frequency.setValueAtTime(240, now);
    body.frequency.exponentialRampToValueAtTime(80, now + 0.06);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(this.volume * 0.1, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    body.connect(bodyGain);
    route(bodyGain);
    body.start(now);
    body.stop(now + 0.1);
  }

  /** Sniper: heavy bass thump + high-frequency supersonic crack */
  private playSniperSfx(
    ctx: AudioContext,
    now: number,
    buf: AudioBuffer,
    route: (n: AudioNode) => void,
  ): void {
    // Heavy bass thump
    const thump = ctx.createOscillator();
    thump.type = "sine";
    thump.frequency.setValueAtTime(55, now);
    thump.frequency.exponentialRampToValueAtTime(22, now + 0.12);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(this.volume * 0.28, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thump.connect(thumpGain);
    route(thumpGain);
    thump.start(now);
    thump.stop(now + 0.18);

    // Supersonic crack — short high-freq noise burst
    const crack = ctx.createBufferSource();
    crack.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(6000, now);
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(this.volume * 0.2, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
    crack.connect(hp);
    hp.connect(crackGain);
    route(crackGain);
    crack.start(now);
    crack.stop(now + 0.04);

    // Low rumble tail (filtered noise)
    const rumble = ctx.createBufferSource();
    rumble.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(400, now);
    lp.Q.setValueAtTime(0.8, now);
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(this.volume * 0.1, now);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    rumble.connect(lp);
    lp.connect(rumbleGain);
    route(rumbleGain);
    rumble.start(now);
    rumble.stop(now + 0.16);
  }

  /** SMG: rapid tight clicks with higher pitch */
  private playSmgSfx(
    ctx: AudioContext,
    now: number,
    buf: AudioBuffer,
    route: (n: AudioNode) => void,
  ): void {
    // Tight high-freq click
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(5000, now);
    bp.Q.setValueAtTime(3.5, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(this.volume * 0.11, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);

    noise.connect(bp);
    bp.connect(noiseGain);
    route(noiseGain);
    noise.start(now);
    noise.stop(now + 0.035);

    // High-pitched tonal click
    const click = ctx.createOscillator();
    click.type = "square";
    click.frequency.setValueAtTime(680, now);
    click.frequency.exponentialRampToValueAtTime(320, now + 0.015);
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(this.volume * 0.08, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
    click.connect(clickGain);
    route(clickGain);
    click.start(now);
    click.stop(now + 0.03);
  }

  private playHitSfx(context: AudioContext, now: number, headshot: boolean): void {
    const freq = headshot ? 880 : 460;
    const dur = headshot ? 0.12 : 0.08;

    const osc = context.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    if (headshot) {
      osc.frequency.linearRampToValueAtTime(1200, now + 0.04);
      osc.frequency.linearRampToValueAtTime(880, now + dur);
    }

    const gain = context.createGain();
    gain.gain.setValueAtTime(this.volume * (headshot ? 0.28 : 0.15), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(now);
    osc.stop(now + dur);

    // Headshot ding
    if (headshot) {
      const ding = context.createOscillator();
      ding.type = 'sine';
      ding.frequency.setValueAtTime(1400, now + 0.02);
      const dingGain = context.createGain();
      dingGain.gain.setValueAtTime(this.volume * 0.2, now + 0.02);
      dingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      ding.connect(dingGain);
      dingGain.connect(context.destination);
      ding.start(now + 0.02);
      ding.stop(now + 0.18);
    }
  }

  private playDeathSfx(context: AudioContext, now: number): void {
    const osc = context.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.3);

    const gain = context.createGain();
    gain.gain.setValueAtTime(this.volume * 0.22, now);
    gain.gain.linearRampToValueAtTime(this.volume * 0.18, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  private playMeleeSfx(context: AudioContext, now: number): void {
    const noiseBuffer = this.noiseBuffer ?? this.createNoiseBuffer();
    if (!noiseBuffer) return;

    // Swoosh (filtered noise)
    const noise = context.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1500, now);
    filter.frequency.linearRampToValueAtTime(4000, now + 0.06);
    filter.Q.setValueAtTime(1, now);

    const gain = context.createGain();
    gain.gain.setValueAtTime(this.volume * 0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    noise.start(now);
    noise.stop(now + 0.12);

    // Impact tone
    const osc = context.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    const oscGain = context.createGain();
    oscGain.gain.setValueAtTime(this.volume * 0.16, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(oscGain);
    oscGain.connect(context.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private playRoundEndSfx(context: AudioContext, now: number): void {
    // Victory fanfare - ascending tones
    const notes = [523, 659, 784]; // C5, E5, G5
    for (let i = 0; i < notes.length; i++) {
      const osc = context.createOscillator();
      osc.type = 'sine';
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(notes[i], t);

      const gain = context.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(this.volume * 0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);

      osc.connect(gain);
      gain.connect(context.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    }
  }

  private playAbilitySfx(context: AudioContext, now: number, slot: string): void {
    const style = ABILITY_TONE_STYLE[slot as keyof typeof ABILITY_TONE_STYLE] ?? ABILITY_TONE_STYLE.primary;

    const osc = context.createOscillator();
    osc.type = style.wave;
    osc.frequency.setValueAtTime(style.frequency, now);
    if (slot === 'ultimate') {
      osc.frequency.linearRampToValueAtTime(style.frequency * 1.5, now + style.durationSeconds * 0.3);
      osc.frequency.linearRampToValueAtTime(style.frequency * 1.2, now + style.durationSeconds);
    }

    const gain = context.createGain();
    gain.gain.setValueAtTime(this.volume * style.gain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + style.durationSeconds);

    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(now);
    osc.stop(now + style.durationSeconds);
  }
}

const BPM = 128;

/** Reverb wet/dry send level — 0.25 = 25% wet, 75% dry */
const REVERB_SEND_LEVEL = 0.25;

// A minor pentatonic bass line: A2, C3, D3, E3
const BASS_NOTES = [110, 130.81, 146.83, 164.81] as const;

// 8-step drum pattern (eighth notes at 128 BPM)
const DRUM_PATTERN = [
  { kick: true, hihat: true, snare: false },
  { kick: false, hihat: true, snare: false },
  { kick: false, hihat: true, snare: true },
  { kick: false, hihat: true, snare: false },
  { kick: true, hihat: true, snare: false },
  { kick: false, hihat: true, snare: false },
  { kick: false, hihat: true, snare: true },
  { kick: true, hihat: false, snare: false }
] as const;

const ABILITY_TONE_STYLE = {
  primary: { frequency: 520, durationSeconds: 0.11, gain: 0.16, wave: 'triangle' as OscillatorType },
  secondary: { frequency: 470, durationSeconds: 0.12, gain: 0.18, wave: 'square' as OscillatorType },
  ultimate: { frequency: 690, durationSeconds: 0.25, gain: 0.24, wave: 'sawtooth' as OscillatorType }
};

function cueDrive(type: AudioHookEvent['type']): number {
  if (type === 'round-end') return 0.2;
  if (type === 'death') return 0.14;
  if (type === 'ability') return 0.12;
  if (type === 'hit') return 0.08;
  if (type === 'melee') return 0.09;
  return 0.05;
}

function computeMusicIntensity(combatMix: number, transientDrive: number): number {
  return clamp(combatMix * 0.78 + transientDrive * 0.55, 0, 1);
}

function isAudioEvent(event: MatchEvent): event is Extract<MatchEvent, { type: AudioHookEvent['type'] }> {
  return (
    event.type === 'fire' ||
    event.type === 'melee' ||
    event.type === 'hit' ||
    event.type === 'death' ||
    event.type === 'round-end' ||
    event.type === 'ability'
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
