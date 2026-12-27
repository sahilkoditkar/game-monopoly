import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Board geometry in world units: a 12 x 12 board centred on the origin, tiles on the XZ plane. */
export const B = 12;
export const C = 1.7;
export const S = (B - 2 * C) / 9;
export const HALF = B / 2;
/** Height of a tile's top face. */
export const TOP = 0.16;
/** Depth of the colour band (where houses stand). */
export const BAND = 0.42;

export interface Spot {
  x: number;
  z: number;
  /** Size along x and z. */
  w: number;
  d: number;
  /** Unit vector pointing at the board centre (zero for corners). */
  nx: number;
  nz: number;
}

export function tileSpot(i: number): Spot {
  const e = HALF - C / 2;
  if (i === 0) return { x: e, z: e, w: C, d: C, nx: 0, nz: 0 };
  if (i === 10) return { x: -e, z: e, w: C, d: C, nx: 0, nz: 0 };
  if (i === 20) return { x: -e, z: -e, w: C, d: C, nx: 0, nz: 0 };
  if (i === 30) return { x: e, z: -e, w: C, d: C, nx: 0, nz: 0 };
  const run = (k: number) => HALF - C - (k - 0.5) * S;
  if (i < 10) return { x: run(i), z: e, w: S, d: C, nx: 0, nz: -1 };
  if (i < 20) return { x: -e, z: run(i - 10), w: C, d: S, nx: 1, nz: 0 };
  if (i < 30) return { x: -run(i - 20), z: -e, w: S, d: C, nx: 0, nz: 1 };
  return { x: e, z: -run(i - 30), w: C, d: S, nx: -1, nz: 0 };
}

/** One coloured piece of a low-poly model. */
export function part(g: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0, ry = 0): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (ry) geo.rotateY(ry);
  geo.translate(x, y, z);
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.deleteAttribute('uv');
  return geo;
}

export const merge = (parts: THREE.BufferGeometry[]) => {
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
};

export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const cyl = (r1: number, r2: number, h: number, n = 16) => new THREE.CylinderGeometry(r1, r2, h, n);
export const cone = (r: number, h: number, n = 8) => new THREE.ConeGeometry(r, h, n);

export function roundRect(w: number, d: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -d / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r);
  s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d);
  s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** A slab with rounded corners whose top sits at `top`. */
export function slab(w: number, d: number, r: number, h: number, top: number, bevel = 0): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(roundRect(w - bevel * 2, d - bevel * 2, r), {
    depth: h - bevel,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, top - h, 0);
  return g;
}

/** A flat rectangular frame lying on the ground plane. */
export function frame(w: number, d: number, t: number): THREE.BufferGeometry {
  const s = roundRect(w, d, 0.06);
  s.holes.push(roundRect(w - t * 2, d - t * 2, 0.04));
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Deterministic pseudo-random numbers, so the scenery is the same every visit. */
export function rand(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}
