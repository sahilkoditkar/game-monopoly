import * as THREE from 'three';
import { GROUPS, JAIL_INDEX, TILES } from '../../game/board';
import { tr } from '../../i18n';
import { money } from '../fx';
import { BAND, tileSpot } from './geo';

/** Canvas pixels per world unit on a tile's printed face. */
const PX = 220;
const DISPLAY = "'Lilita One', 'Baloo 2', sans-serif";
const BODY = "'Figtree', 'Mukta', sans-serif";
export const EMOJI = "'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif";

const PAPER = '#fffdf7';
const INK = '#14304a';
const SOFT = '#5a7083';

const SPECIAL: Record<string, [string, string]> = {
  start: ['#ffe27a', '#ffc02e'],
  jail: ['#e6ebee', '#c9d3d9'],
  lounge: ['#c8f1ee', '#7fd8d6'],
  gotojail: ['#ffd3cb', '#ff9d8d'],
  fortune: ['#ece4ff', '#d9ccff'],
  treasury: ['#d7f5e8', '#b5e8d4'],
  tax: ['#fde8d6', '#f9d3b4'],
  transit: ['#e3f0f8', '#c8e0ef'],
  utility: ['#fff5cf', '#ffe99a'],
};

/** Shrinks (and wraps onto two lines) so a name always fits its box. */
function fitText(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxW: number, size: number, lines = 2) {
  const words = text.split(/\s+/);
  let best: string[] = [text];
  if (words.length > 1 && lines > 1) {
    let diff = Infinity;
    for (let k = 1; k < words.length; k++) {
      const a = words.slice(0, k).join(' ');
      const b = words.slice(k).join(' ');
      const d = Math.abs(g.measureText(a).width - g.measureText(b).width);
      if (d < diff) {
        diff = d;
        best = [a, b];
      }
    }
  }
  const set = (px: number) => (g.font = `700 ${px}px ${DISPLAY}`);
  set(size);
  const one = g.measureText(text).width;
  const rows = best.length > 1 && one > maxW ? best : [text];
  const widest = Math.max(...rows.map((r) => g.measureText(r).width));
  const px = Math.min(size, (size * maxW) / widest);
  set(px);
  rows.forEach((r, i) => g.fillText(r, cx, cy + (i - (rows.length - 1) / 2) * px * 1.02));
}

export function drawTile(canvas: HTMLCanvasElement, i: number, jackpot: number | null) {
  const t = TILES[i];
  const s = tileSpot(i);
  const W = Math.round(s.w * PX);
  const H = Math.round(s.d * PX);
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const colors = SPECIAL[t.kind];
  if (colors) {
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(1, colors[1]);
    g.fillStyle = grad;
  } else g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  const emoji = (cx: number, cy: number, px: number) => {
    g.font = `${px}px ${EMOJI}`;
    g.fillStyle = '#000';
    g.fillText(t.icon, cx, cy + px * 0.05);
  };

  if (i % 10 === 0) {
    if (t.kind === 'jail') {
      g.fillStyle = 'rgba(20,48,74,.16)';
      for (let k = 0; k < 7; k++) g.fillRect(W * (0.1 + k * 0.13), 0, W * 0.025, H);
    }
    emoji(W / 2, H * 0.34, W * 0.4);
    g.fillStyle = INK;
    fitText(g, t.name, W / 2, H * 0.68, W * 0.88, W * 0.18, 1);
    const sub =
      t.kind === 'jail'
        ? tr('Just visiting')
        : t.kind === 'start'
          ? tr('Collect salary')
          : t.kind === 'lounge'
            ? jackpot === null
              ? tr('Free stop')
              : tr('Jackpot {amount}', { amount: money(jackpot) })
            : tr('Go to {jail}', { jail: TILES[JAIL_INDEX].name });
    g.font = `700 ${W * 0.1}px ${BODY}`;
    g.fillStyle = INK;
    const w = g.measureText(sub).width;
    if (w > W * 0.9) g.font = `700 ${(W * 0.1 * W * 0.9) / w}px ${BODY}`;
    g.fillText(sub, W / 2, H * 0.85);
    return;
  }

  const band = Math.round(BAND * PX);
  const label = t.price ? money(t.price) : t.tax ? tr('Pay {amount}', { amount: money(t.tax) }) : '';
  const side = s.nx !== 0;
  if (t.kind === 'property') {
    g.fillStyle = GROUPS[t.group!].color;
    const inner = side ? (s.nx > 0 ? W - band : 0) : s.nz > 0 ? H - band : 0;
    if (side) g.fillRect(inner, 0, band, H);
    else g.fillRect(0, inner, W, band);
    g.fillStyle = 'rgba(0,0,0,.22)';
    if (side) g.fillRect(s.nx > 0 ? inner : inner + band - 4, 0, 4, H);
    else g.fillRect(0, s.nz > 0 ? inner : inner + band - 4, W, 4);
  }
  const has = t.kind === 'property' ? band : 0;
  const price = (cx: number, cy: number, px: number) => {
    g.font = `800 ${px}px ${BODY}`;
    g.fillStyle = t.price ? INK : SOFT;
    const w = g.measureText(label).width;
    const max = side ? W * 0.42 : W * 0.88;
    if (w > max) g.font = `800 ${(px * max) / w}px ${BODY}`;
    g.fillText(label, cx, cy);
  };
  if (side) {
    // Side tiles are wide: everything stays upright and readable from the front.
    const x0 = s.nx > 0 ? 0 : has;
    const w = W - has;
    g.fillStyle = INK;
    fitText(g, t.short, x0 + w / 2, H * 0.24, w * 0.9, H * 0.235, 1);
    emoji(x0 + w * (label ? 0.29 : 0.5), H * 0.66, H * 0.42);
    if (label) price(x0 + w * 0.7, H * 0.67, H * 0.2);
  } else {
    const y0 = s.nz > 0 ? 0 : has;
    const h = H - has;
    g.fillStyle = INK;
    fitText(g, t.short, W / 2, y0 + h * 0.2, W * 0.92, W * 0.215);
    emoji(W / 2, y0 + h * 0.56, W * 0.42);
    if (label) price(W / 2, y0 + h * 0.87, W * 0.19);
  }
}

export function canvasTexture(canvas: HTMLCanvasElement, aniso = 8): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

/** Round badge with an emoji, used for the token standees and district pins. */
export function tokenTexture(emoji: string, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.beginPath();
  g.arc(96, 96, 96, 0, 7);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(96, 96, 78, 0, 7);
  g.fill();
  g.font = `108px ${EMOJI}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#000';
  g.fillText(emoji, 96, 104);
  return canvasTexture(c);
}

/** A pill label that floats over a tile (rent multipliers from the news). */
export function badgeTexture(text: string, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 72;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.beginPath();
  g.roundRect(0, 0, 128, 72, 36);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(6, 6, 116, 60, 30);
  g.fill();
  g.fillStyle = '#fff';
  g.font = `800 46px ${BODY}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 39);
  return canvasTexture(c);
}

export function pipTexture(value: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  const P: Record<number, [number, number][]> = {
    1: [[1, 1]],
    2: [[0, 0], [2, 2]],
    3: [[0, 0], [1, 1], [2, 2]],
    4: [[0, 0], [2, 0], [0, 2], [2, 2]],
    5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
    6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
  };
  g.fillStyle = value === 1 ? '#e0402f' : INK;
  for (const [x, y] of P[value]) {
    g.beginPath();
    g.arc(32 + x * 32, 32 + y * 32, value === 1 ? 19 : 13, 0, 7);
    g.fill();
  }
  return canvasTexture(c);
}

/** Window grid shared by every tower: `map` darkens the glass, `glow` lights some rooms at night. */
export function windowTextures(): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const N = 8;
  const cell = 32;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = N * cell;
    return c;
  };
  const a = mk();
  const b = mk();
  const ga = a.getContext('2d')!;
  const gb = b.getContext('2d')!;
  ga.fillStyle = '#ffffff';
  ga.fillRect(0, 0, N * cell, N * cell);
  gb.fillStyle = '#000000';
  gb.fillRect(0, 0, N * cell, N * cell);
  let r = 7;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      r = (r * 73 + 41) % 251;
      ga.fillStyle = r % 5 === 0 ? '#d3f1ff' : '#86b8d2';
      ga.fillRect(x * cell + 6, y * cell + 7, cell - 12, cell - 13);
      if (r % 9 < 5) {
        gb.fillStyle = r % 4 === 0 ? '#ffe9b0' : '#ffc45e';
        gb.fillRect(x * cell + 6, y * cell + 7, cell - 12, cell - 13);
      }
    }
  const wrap = (c: HTMLCanvasElement) => {
    const t = canvasTexture(c, 4);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  return { map: wrap(a), glow: wrap(b) };
}
