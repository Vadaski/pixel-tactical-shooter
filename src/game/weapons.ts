import type { AttachmentId, WeaponId, WeaponSpec } from './types';

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pistol: {
    id: 'pistol',
    name: 'PX-12 Pistol',
    damage: 34,
    fireRate: 2.8,
    spread: 0.025,
    recoil: 0.01,
    pellets: 1,
    magazine: 12,
    reserve: 48,
    reloadSeconds: 1.3,
    range: 36,
    moveSpeedMultiplier: 1
  },
  rifle: {
    id: 'rifle',
    name: 'AR-9 Rifle',
    damage: 22,
    fireRate: 8.4,
    spread: 0.04,
    recoil: 0.03,
    pellets: 1,
    magazine: 30,
    reserve: 90,
    reloadSeconds: 1.9,
    range: 44,
    moveSpeedMultiplier: 0.9
  },
  shotgun: {
    id: 'shotgun',
    name: 'SG-7 Shotgun',
    damage: 10,
    fireRate: 1.1,
    spread: 0.2,
    recoil: 0.08,
    pellets: 7,
    magazine: 8,
    reserve: 32,
    reloadSeconds: 2.2,
    range: 24,
    moveSpeedMultiplier: 0.82
  },
  sniper: {
    id: 'sniper',
    name: 'SR-1 Sniper',
    damage: 90,
    fireRate: 0.8,
    spread: 0.008,
    recoil: 0.015,
    pellets: 1,
    magazine: 5,
    reserve: 15,
    reloadSeconds: 3.0,
    range: 60,
    moveSpeedMultiplier: 0.7
  },
  smg: {
    id: 'smg',
    name: 'MP-5 SMG',
    damage: 14,
    fireRate: 12,
    spread: 0.06,
    recoil: 0.035,
    pellets: 1,
    magazine: 35,
    reserve: 105,
    reloadSeconds: 1.8,
    range: 28,
    moveSpeedMultiplier: 1.1
  }
};

export const WEAPON_IDS: WeaponId[] = ['pistol', 'rifle', 'shotgun', 'sniper', 'smg'];

export const ATTACHMENT_IDS: AttachmentId[] = ['silencer', 'scope', 'extended-mag'];

export function applyAttachment(spec: WeaponSpec, attachment: AttachmentId | null): WeaponSpec {
  if (!attachment) return spec;

  switch (attachment) {
    case 'silencer':
      return {
        ...spec,
        damage: spec.damage * 0.85,
        spread: spec.spread * 0.6,
        recoil: spec.recoil * 0.7,
      };
    case 'scope':
      return {
        ...spec,
        spread: spec.spread * 0.5,
        moveSpeedMultiplier: spec.moveSpeedMultiplier * 0.8,
        range: spec.range * 1.3,
      };
    case 'extended-mag':
      return {
        ...spec,
        magazine: Math.ceil(spec.magazine * 1.5),
        reloadSeconds: spec.reloadSeconds * 1.15,
      };
    default:
      return spec;
  }
}
