import type { PlayerInput, WeaponId } from "../types";
import { WEAPON_IDS } from "../weapons";

/** Deadzone threshold for analog sticks. */
const DEADZONE = 0.15;

/** Default right-stick to lookYaw sensitivity multiplier. */
let lookSensitivity = 0.06;

/** Last weapon index used for cycling via Y/Triangle. */
let lastWeaponIndex = 0;

/** Previous button states for edge-detection (press, not hold). */
let prevButtons: boolean[] = [];

/**
 * Set the right-stick look sensitivity multiplier.
 * Higher values = faster yaw rotation per frame.
 */
export function setGamepadLookSensitivity(value: number): void {
  lookSensitivity = value;
}

/** Apply deadzone to an axis value. Returns 0 when inside the deadzone. */
function applyDeadzone(value: number): number {
  if (Math.abs(value) < DEADZONE) return 0;
  const sign = value > 0 ? 1 : -1;
  return sign * ((Math.abs(value) - DEADZONE) / (1 - DEADZONE));
}

/** Returns true if the button was just pressed this frame (rising edge). */
function justPressed(index: number, buttons: readonly GamepadButton[]): boolean {
  const now = buttons[index]?.pressed ?? false;
  const was = prevButtons[index] ?? false;
  return now && !was;
}

/** Result from readGamepad — partial input plus out-of-band signals. */
export interface GamepadResult {
  input: Partial<PlayerInput>;
  pause: boolean;
  heroSwap: boolean;
}

/**
 * Read the first connected gamepad and return a partial PlayerInput.
 *
 * Returns `null` when no gamepad is connected.
 * Boolean fields use `undefined` when inactive so the merge helper can skip them.
 * The caller should merge the result with keyboard/mouse input, giving keyboard
 * priority for conflicting axes (non-zero keyboard overrides gamepad).
 *
 * @param currentWeaponId  The player's current weapon — used for weapon cycling.
 */
export function readGamepad(currentWeaponId: WeaponId): GamepadResult | null {
  // Gamepad API may not exist in SSR / test environments.
  if (typeof navigator === "undefined" || !navigator.getGamepads) return null;

  const gamepads = navigator.getGamepads();
  let gp: Gamepad | null = null;
  for (let i = 0; i < gamepads.length; i++) {
    if (gamepads[i]) {
      gp = gamepads[i];
      break;
    }
  }
  if (!gp) return null;

  const { axes, buttons } = gp;

  // --- Analog sticks ---
  const leftX = applyDeadzone(axes[0] ?? 0);
  const leftY = applyDeadzone(axes[1] ?? 0);
  const rightX = applyDeadzone(axes[2] ?? 0);

  // Left stick: forward/back is inverted (pushing up = negative Y = move forward).
  const moveForward = -leftY;
  const moveRight = leftX;

  // Right stick X maps to yaw delta (accumulated by caller).
  const lookYawDelta = rightX * lookSensitivity;

  // --- Triggers (buttons 6/7 in standard mapping) ---
  const fire = buttons[7]?.pressed ?? false; // R2
  const aim = buttons[6]?.pressed ?? false; // L2

  // --- Face buttons (standard mapping) ---
  const jump = justPressed(0, buttons); // A / Cross
  const crouch = justPressed(1, buttons); // B / Circle
  const sprint = buttons[2]?.pressed ?? false; // X / Square (hold)
  const reload = justPressed(5, buttons); // R1
  const melee = justPressed(4, buttons); // L1

  // Y / Triangle — cycle weapon on press
  let switchWeapon: WeaponId | null = null;
  if (justPressed(3, buttons)) {
    const idx = WEAPON_IDS.indexOf(currentWeaponId);
    lastWeaponIndex = idx >= 0 ? idx : lastWeaponIndex;
    lastWeaponIndex = (lastWeaponIndex + 1) % WEAPON_IDS.length;
    switchWeapon = WEAPON_IDS[lastWeaponIndex];
  }

  // D-pad up/down — hero swap (resolved by caller via getNextHeroId)
  const heroSwap = justPressed(12, buttons) || justPressed(13, buttons);

  // Start button — pause toggle (edge-detected)
  const pause = justPressed(9, buttons);

  // Save button state for next frame's edge detection.
  prevButtons = buttons.map((b) => b.pressed);

  return {
    input: {
      moveForward,
      moveRight,
      lookYaw: lookYawDelta,
      fire,
      aim: aim || undefined,
      melee: melee || undefined,
      reload,
      switchWeapon,
      sprint: sprint || undefined,
      crouch: crouch || undefined,
      jump: jump || undefined,
    },
    pause,
    heroSwap,
  };
}

/**
 * Merge gamepad input into keyboard/mouse input.
 * Keyboard takes priority: non-zero keyboard axes override gamepad axes.
 * For booleans, either source being true wins (OR).
 * For lookYaw, gamepad delta is *added* to the keyboard yaw.
 */
export function mergeGamepadInput(
  keyboard: PlayerInput,
  gamepad: Partial<PlayerInput>,
): PlayerInput {
  return {
    ...keyboard,
    moveForward: keyboard.moveForward !== 0 ? keyboard.moveForward : (gamepad.moveForward ?? 0),
    moveRight: keyboard.moveRight !== 0 ? keyboard.moveRight : (gamepad.moveRight ?? 0),
    lookYaw: keyboard.lookYaw + (gamepad.lookYaw ?? 0),
    fire: keyboard.fire || (gamepad.fire ?? false),
    aim: keyboard.aim || gamepad.aim,
    melee: keyboard.melee || gamepad.melee,
    reload: keyboard.reload || (gamepad.reload ?? false),
    switchWeapon: keyboard.switchWeapon ?? gamepad.switchWeapon ?? null,
    switchHero: keyboard.switchHero ?? gamepad.switchHero ?? null,
    sprint: keyboard.sprint || gamepad.sprint,
    crouch: keyboard.crouch || gamepad.crouch,
    jump: keyboard.jump || gamepad.jump,
    abilityPrimary: keyboard.abilityPrimary || gamepad.abilityPrimary,
    abilitySecondary: keyboard.abilitySecondary || gamepad.abilitySecondary,
    abilityUltimate: keyboard.abilityUltimate || gamepad.abilityUltimate,
  };
}
