import type { World } from './world';

/** Which board to use: the 3D world, or the flat one (a setting, and the fallback without a GPU). */
export type ViewPref = 'auto' | '3d' | 'flat';
const KEY = 'st-view';

export function viewPref(): ViewPref {
  try {
    const v = localStorage.getItem(KEY);
    return v === '3d' || v === 'flat' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function setViewPref(v: ViewPref) {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* private mode: the choice lasts for this visit */
  }
}

let world: World | null = null;
let failed = false;

/**
 * Loads the 3D world the first time it is needed. Resolves to null when the player chose the
 * flat board or the device can't draw it, and everything then runs on the flat board.
 */
export async function loadWorld(): Promise<World | null> {
  const pref = viewPref();
  if (pref === 'flat') {
    world?.unmount();
    return null;
  }
  if (!world && (!failed || pref === '3d')) {
    try {
      const m = await import('./world');
      world = new m.World(pref === '3d');
    } catch (e) {
      console.info('3D board unavailable, using the flat board.', e);
      failed = true;
    }
  }
  world?.mount();
  return world;
}

