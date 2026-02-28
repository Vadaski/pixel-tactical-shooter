import { describe, expect, it } from 'vitest';
import { AudioSystem } from '../../src/game/systems/audioSystem';

describe('AudioSystem hooks', () => {
  it('emits placeholder event hooks for required SFX events', () => {
    const audio = new AudioSystem();
    const captured: string[] = [];

    audio.on((event) => {
      captured.push(event.type);
    });

    audio.emit({ type: 'fire', actorId: 'player', weapon: 'rifle' });
    audio.emit({ type: 'melee', actorId: 'player' });
    audio.emit({ type: 'hit', actorId: 'player', targetId: 'bot-1', damage: 20, remainingHealth: 80, headshot: false });
    audio.emit({ type: 'death', actorId: 'player', targetId: 'bot-1' });
    audio.emit({ type: 'ability', actorId: 'player', heroId: 'vanguard', slot: 'primary', abilityName: 'Ram Dash' });
    audio.emit({ type: 'round-end', result: 'victory', reason: 'all-bots-eliminated' });

    expect(captured).toEqual(['fire', 'melee', 'hit', 'death', 'ability', 'round-end']);
  });

  it('clamps volume safely', () => {
    const audio = new AudioSystem();

    audio.setVolume(2);
    expect(audio.getVolume()).toBe(1);

    audio.setVolume(-3);
    expect(audio.getVolume()).toBe(0);
  });

  it('setPauseMode does not change the stored user volume', () => {
    const audio = new AudioSystem();
    audio.setVolume(0.8);

    audio.setPauseMode(true);
    expect(audio.getVolume()).toBe(0.8);

    audio.setPauseMode(false);
    expect(audio.getVolume()).toBe(0.8);
  });

  it('setPauseMode does not throw', () => {
    const audio = new AudioSystem();
    expect(() => audio.setPauseMode(true)).not.toThrow();
    expect(() => audio.setPauseMode(false)).not.toThrow();
  });

  it('does not throw when muted audio receives events', () => {
    const previousAudioContext = globalThis.AudioContext;

    class FakeAudioParam {
      public value = 1;

      public setValueAtTime(value: number): void {
        this.value = value;
      }

      public setTargetAtTime(): void {}

      public exponentialRampToValueAtTime(value: number): void {
        if (this.value <= 0 || value <= 0) {
          throw new Error('InvalidStateError');
        }
        this.value = value;
      }

      public linearRampToValueAtTime(): void {}
    }

    class FakeGainNode {
      public gain = new FakeAudioParam();

      public connect(): void {}
    }

    class FakeOscillatorNode {
      public frequency = new FakeAudioParam();
      public detune = new FakeAudioParam();
      public type: OscillatorType = 'sine';

      public connect(): void {}
      public start(): void {}
      public stop(): void {}
    }

    class FakeBiquadFilterNode {
      public frequency = new FakeAudioParam();
      public Q = new FakeAudioParam();
      public type = 'lowpass';

      public connect(): void {}
    }

    class FakeBufferSource {
      public buffer: unknown = null;

      public connect(): void {}
      public start(): void {}
      public stop(): void {}
    }

    class FakeStereoPanner {
      public pan = new FakeAudioParam();

      public connect(): void {}
    }

    class FakeAudioContext {
      public state: AudioContextState = 'running';
      public currentTime = 0;
      public destination = {};
      public sampleRate = 44100;

      public createOscillator(): OscillatorNode {
        return new FakeOscillatorNode() as unknown as OscillatorNode;
      }

      public createGain(): GainNode {
        return new FakeGainNode() as unknown as GainNode;
      }

      public createBiquadFilter(): BiquadFilterNode {
        return new FakeBiquadFilterNode() as unknown as BiquadFilterNode;
      }

      public createBuffer(_channels: number, length: number, sampleRate: number): AudioBuffer {
        return {
          length,
          sampleRate,
          duration: length / sampleRate,
          numberOfChannels: 1,
          getChannelData: () => new Float32Array(length),
          copyFromChannel: () => {},
          copyToChannel: () => {}
        } as unknown as AudioBuffer;
      }

      public createBufferSource(): AudioBufferSourceNode {
        return new FakeBufferSource() as unknown as AudioBufferSourceNode;
      }

      public createStereoPanner(): StereoPannerNode {
        return new FakeStereoPanner() as unknown as StereoPannerNode;
      }

      public resume(): Promise<void> {
        return Promise.resolve();
      }
    }

    (globalThis as { AudioContext?: typeof AudioContext }).AudioContext = FakeAudioContext as unknown as typeof AudioContext;

    try {
      const audio = new AudioSystem();
      audio.setVolume(0);

      expect(() => audio.emit({ type: 'fire', actorId: 'player', weapon: 'rifle' })).not.toThrow();
    } finally {
      (globalThis as { AudioContext?: typeof AudioContext }).AudioContext = previousAudioContext;
    }
  });
});
