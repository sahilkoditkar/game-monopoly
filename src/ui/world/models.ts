import * as THREE from 'three';
import { TILES } from '../../game/board';
import { box, cone, cyl, merge, part } from './geo';

export const houseGeo = () => {
  const roof = cone(0.145, 0.11, 4);
  return merge([part(box(0.17, 0.13, 0.17), '#38b26b', 0, 0.065, 0), part(roof, '#1d7f49', 0, 0.185, 0, Math.PI / 4), part(box(0.05, 0.07, 0.01), '#fff3c9', 0, 0.035, 0.087)]);
};

export const hotelGeo = () =>
  merge([
    part(box(0.5, 0.06, 0.3), '#b9c4cc', 0, 0.03, 0),
    part(box(0.4, 0.34, 0.24), '#e5452f', 0, 0.23, 0),
    part(box(0.26, 0.16, 0.2), '#f25d43', 0, 0.48, 0),
    part(box(0.3, 0.03, 0.24), '#ffd23f', 0, 0.57, 0),
    ...[0, 1, 2].flatMap((r) => [-0.13, -0.045, 0.045, 0.13].map((x) => part(box(0.045, 0.055, 0.01), '#fff0bd', x, 0.13 + r * 0.095, 0.122))),
    part(cyl(0.008, 0.008, 0.18, 5), '#ffffff', 0, 0.67, 0),
  ]);

export const treeGeo = () => merge([part(cyl(0.022, 0.03, 0.12, 5), '#7a5236', 0, 0.06, 0), part(new THREE.IcosahedronGeometry(0.13, 0), '#69c05c', 0, 0.21, 0), part(new THREE.IcosahedronGeometry(0.09, 0), '#8ad873', 0.05, 0.3, 0.02)]);

export const palmGeo = () => {
  const leaves = Array.from({ length: 7 }, (_, i) => {
    const l = cone(0.07, 0.42, 3);
    l.rotateZ(-Math.PI / 2 - 0.45);
    l.scale(1, 0.4, 1);
    l.translate(0.2, 0, 0);
    return part(l, i % 2 ? '#3f9a4d' : '#58b45a', 0.05, 0.72, 0, 0);
  }).map((g, i) => {
    g.translate(-0.05, -0.72, 0);
    g.rotateY((i / 7) * Math.PI * 2);
    g.translate(0.05, 0.74, 0);
    return g;
  });
  const trunk = cyl(0.028, 0.045, 0.74, 6);
  trunk.rotateZ(-0.07);
  return merge([part(trunk, '#a77a4e', 0.02, 0.37, 0), ...leaves]);
};

/** Points along +x. The white body is tinted per car. */
export const carGeo = () =>
  merge([
    part(box(0.3, 0.07, 0.14), '#ffffff', 0, 0.07, 0),
    part(box(0.15, 0.06, 0.12), '#27465c', -0.015, 0.13, 0),
    part(box(0.14, 0.012, 0.115), '#ffffff', -0.015, 0.165, 0),
    ...[-0.09, 0.09].flatMap((x) => [-0.066, 0.066].map((z) => {
      const w = cyl(0.032, 0.032, 0.025, 8);
      w.rotateX(Math.PI / 2);
      return part(w, '#1b2a36', x, 0.035, z);
    })),
    part(box(0.01, 0.025, 0.11), '#fff6c8', 0.152, 0.075, 0),
  ]);

export const boatGeo = (sail: string) => {
  const hull = cyl(0.26, 0.15, 0.2, 10);
  hull.scale(1.9, 1, 0.75);
  const s1 = new THREE.BufferGeometry();
  const tri = (pts: number[]) => {
    s1.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    s1.computeVertexNormals();
    return s1;
  };
  tri([0.03, 0.22, 0, 0.42, 0.24, 0.04, 0.03, 1.05, 0, 0.03, 1.05, 0, 0.42, 0.24, 0.04, 0.03, 0.22, 0, -0.03, 0.24, 0, -0.03, 0.95, 0, -0.36, 0.24, 0.05, -0.36, 0.24, 0.05, -0.03, 0.95, 0, -0.03, 0.24, 0]);
  return merge([part(hull, '#ffffff', 0, 0.06, 0), part(box(0.7, 0.02, 0.26), '#c98d58', 0, 0.165, 0), part(cyl(0.014, 0.014, 1.0, 5), '#7a5236', 0, 0.62, 0), part(s1, sail)]);
};

export const cloudGeo = (r: () => number) =>
  merge(
    Array.from({ length: 6 }, (_, i) => {
      const s = new THREE.IcosahedronGeometry(0.5 + r() * 0.45, 2);
      s.scale(1.25, 0.72, 1);
      return part(s, '#ffffff', (i - 2.5) * 0.62, r() * 0.3 - (Math.abs(i - 2.5) * 0.09), (r() - 0.5) * 0.8);
    }),
  );

export const planeGeo = () => {
  const body = cyl(0.13, 0.13, 1.1, 10);
  body.rotateZ(Math.PI / 2);
  const nose = new THREE.SphereGeometry(0.13, 10, 8);
  const tail = cone(0.13, 0.4, 10);
  tail.rotateZ(Math.PI / 2);
  return merge([part(body, '#ffffff'), part(nose, '#ffffff', 0.55, 0, 0), part(tail, '#ffffff', -0.74, 0.02, 0), part(box(0.3, 0.03, 1.7), '#dfe8ee', 0.05, -0.02, 0), part(box(0.18, 0.025, 0.6), '#dfe8ee', -0.78, 0.04, 0), part(box(0.2, 0.32, 0.03), '#ff6f4e', -0.8, 0.2, 0)]);
};

export const deckGeo = (color: string, dark: string) =>
  merge([part(box(0.78, 0.05, 1.06), dark, 0, 0.025, 0), ...Array.from({ length: 5 }, (_, i) => part(box(0.66, 0.03, 0.94), i % 2 ? '#ffffff' : color, (i % 3) * 0.008, 0.065 + i * 0.031, (i % 2) * 0.01))]);

/** World size of one repeat of the 8 x 8 window grid. */
const FACADE = 0.8;

/** A box whose sides are tiled with windows and whose top is plain wall. */
function facade(w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const g = box(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let f = 0; f < 6; f++) {
    const top = f === 2 || f === 3;
    const along = f < 2 ? d : w;
    for (let k = f * 4; k < f * 4 + 4; k++) {
      if (top) uv.setXY(k, 0.004, 0.004);
      else uv.setXY(k, (uv.getX(k) * Math.max(1, Math.round((along / FACADE) * 8))) / 8, (uv.getY(k) * Math.max(1, Math.round((h / FACADE) * 8))) / 8);
    }
  }
  const out = g.toNonIndexed();
  out.translate(x, y + h / 2, z);
  return out;
}

function facadeRound(r: number, h: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, h, 14, 1, true);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (14 / 8), (uv.getY(k) * Math.round((h / FACADE) * 8)) / 8);
  const out = g.toNonIndexed();
  out.translate(0, h / 2, 0);
  return out;
}

export interface Tower {
  /** Window-covered walls, tinted in the owner's colour. */
  walls: THREE.BufferGeometry;
  /** Roofs, spires and trim with their own colours. */
  trim: THREE.BufferGeometry;
  height: number;
}

/** The tower a property adds to its owner's district. Dearer cities and buildings make it taller. */
export function towerFor(tile: number, houses: number, accent: string): Tower {
  const t = TILES[tile];
  const hotel = houses === 5;
  if (t.kind === 'transit') {
    const pad = 0.44;
    return {
      walls: merge2([facade(pad, 0.16, pad), facade(0.12, 0.62, 0.12, 0, 0.16, 0)]),
      trim: merge([part(cyl(0.17, 0.11, 0.12, 10), '#27465c', 0, 0.84, 0), part(cyl(0.18, 0.18, 0.03, 10), '#ffffff', 0, 0.915, 0), part(cyl(0.008, 0.008, 0.2, 4), '#ff6f4e', 0, 1.02, 0)]),
      height: 1.1,
    };
  }
  if (t.kind === 'utility') {
    const dish = new THREE.SphereGeometry(0.17, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.4);
    dish.rotateX(Math.PI + 0.7);
    return {
      walls: facade(0.44, 0.3, 0.4),
      trim: merge([part(box(0.46, 0.03, 0.42), '#ffd23f', 0, 0.315, 0), part(cyl(0.02, 0.03, 0.2, 6), '#8fa3b0', 0, 0.42, 0), part(dish, '#ffffff', 0, 0.68, 0)]),
      height: 0.75,
    };
  }
  const price = t.price ?? 100;
  const h = 0.32 + price / 640 + Math.min(4, houses) * 0.17 + (hotel ? 0.8 : 0);
  const kind = hotel ? 2 : (tile * 7) % 5;
  const cap = (w: number, y: number, c = '#f4f7f8') => part(box(w, 0.035, w), c, 0, y + 0.017, 0);
  if (kind === 0) return { walls: facade(0.4, h, 0.4), trim: merge([cap(0.43, h), part(box(0.16, 0.09, 0.16), '#cfd8de', 0.06, h + 0.08, 0.05), part(cyl(0.05, 0.05, 0.1, 8), accent, -0.1, h + 0.08, -0.08)]), height: h };
  if (kind === 1) {
    const a = h * 0.62;
    return { walls: merge2([facade(0.42, a, 0.42), facade(0.28, h - a, 0.28, 0, a, 0)]), trim: merge([cap(0.45, a - 0.02), cap(0.31, h), part(box(0.12, 0.07, 0.12), accent, 0, h + 0.07, 0)]), height: h };
  }
  if (kind === 2) {
    const a = h * 0.5;
    const b = h * 0.32;
    return {
      walls: merge2([facade(0.44, a, 0.44), facade(0.32, b, 0.32, 0, a, 0), facade(0.2, h - a - b, 0.2, 0, a + b, 0)]),
      trim: merge([cap(0.47, a - 0.02), cap(0.35, a + b - 0.02), part(cone(0.15, 0.22, 4), hotel ? '#ffd23f' : accent, 0, h + 0.11, 0, Math.PI / 4), part(cyl(0.008, 0.012, hotel ? 0.5 : 0.25, 5), '#ffffff', 0, h + (hotel ? 0.42 : 0.3), 0)]),
      height: h,
    };
  }
  if (kind === 3) return { walls: facadeRound(0.21, h), trim: merge([part(cyl(0.225, 0.225, 0.04, 14), '#f4f7f8', 0, h + 0.02, 0), part(cyl(0.1, 0.14, 0.09, 14), accent, 0, h + 0.085, 0)]), height: h };
  const lo = h * 0.72;
  return { walls: merge2([facade(0.19, h, 0.38, -0.11, 0, 0), facade(0.19, lo, 0.38, 0.11, 0, 0)]), trim: merge([part(box(0.21, 0.03, 0.4), '#f4f7f8', -0.11, h + 0.015, 0), part(box(0.21, 0.03, 0.4), accent, 0.11, lo + 0.015, 0), part(cyl(0.006, 0.006, 0.22, 4), '#ffffff', -0.11, h + 0.13, 0.08)]), height: h };
}

function merge2(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  for (const g of gs) {
    pos.push(...(g.attributes.position.array as Float32Array));
    nor.push(...(g.attributes.normal.array as Float32Array));
    uv.push(...(g.attributes.uv.array as Float32Array));
    g.dispose();
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return o;
}
