import { TacticalSimulation } from '../simulation';
import type { BotDifficulty, MatchEvent, MatchSnapshot, PlayerInput, TacticalMap } from '../types';

const IDLE_INPUT: PlayerInput = {
  moveForward: 0,
  moveRight: 0,
  lookYaw: 0,
  fire: false,
  reload: false,
  switchWeapon: null
};

export interface DeterministicRunConfig {
  seed: number;
  botCount?: number;
  roundSeconds?: number;
  map?: TacticalMap;
  botDifficulty?: BotDifficulty;
  steps: number;
  dt: number;
  inputScript?: (step: number) => PlayerInput;
}

export interface DeterministicRunResult {
  snapshot: MatchSnapshot;
  eventDigest: string[];
  rawEvents: MatchEvent[];
}

export function runDeterministicSimulation(config: DeterministicRunConfig): DeterministicRunResult {
  const simulation = new TacticalSimulation({
    seed: config.seed,
    botCount: config.botCount,
    roundSeconds: config.roundSeconds,
    botDifficulty: config.botDifficulty,
    ...(config.map ? { map: config.map } : {})
  });

  const rawEvents: MatchEvent[] = [];

  for (let step = 0; step < config.steps; step += 1) {
    const input = config.inputScript ? config.inputScript(step) : IDLE_INPUT;
    simulation.setInput(input);
    const frameEvents = simulation.step(config.dt);
    rawEvents.push(...frameEvents);

    const snapshot = simulation.getSnapshot();
    if (snapshot.roundOver) {
      break;
    }
  }

  return {
    snapshot: simulation.getSnapshot(),
    eventDigest: rawEvents.map(digestEvent),
    rawEvents
  };
}

function digestEvent(event: MatchEvent): string {
  switch (event.type) {
    case 'fire':
      return `fire:${event.actorId}:${event.weapon}`;
    case 'melee':
      return `melee:${event.actorId}`;
    case 'hit':
      return `hit:${event.actorId}:${event.targetId}:${event.damage}`;
    case 'death':
      return `death:${event.actorId}:${event.targetId}`;
    case 'round-end':
      return `round-end:${event.result}:${event.reason}`;
    case 'ability':
      return `ability:${event.actorId}:${event.heroId}:${event.slot}`;
    case 'hero-swap':
      return `hero-swap:${event.actorId}:${event.fromHeroId}:${event.toHeroId}`;
    case 'resupply':
      return `resupply:${event.actorId}`;
    case 'wave-start':
      return `wave-start:${event.waveNumber}:${event.botCount}`;
    default:
      return 'unknown';
  }
}
