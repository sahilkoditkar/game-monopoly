import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GROUPS, JAIL_INDEX, TILES } from '../../game/board';
import type { GameState } from '../../game/types';
import type { BoardLike, DiceLike } from '../board';
import { el } from '../fx';
import { play } from '../sound';
import { BAND, C, HALF, TOP, cyl, frame, part, merge, rand, slab, tileSpot, box } from './geo';
import { boatGeo, carGeo, cloudGeo, deckGeo, hotelGeo, houseGeo, palmGeo, planeGeo, towerFor, treeGeo } from './models';
import { badgeTexture, canvasTexture, drawTile, pipTexture, tokenTexture, windowTextures } from './tiles';

/** Seconds since start, used for all idle motion. */
type Tween = { start: number; dur: number; fn: (t: number) => void; done: () => void };

export interface Insets {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** Colours of the world at one moment of the day. `t` runs 0..1 from midnight to midnight. */
interface Sky {
  t: number;
  top: string;
  horizon: string;
  deep: string;
  shallow: string;
  sun: string;
  sunI: number;
  hemi: string;
  ground: string;
  hemiI: number;
  night: number;
}
const DAY: Sky[] = [
  { t: 0.0, top: '#0d1b45', horizon: '#2b4a86', deep: '#0f2f63', shallow: '#1f6c96', sun: '#a9c4ff', sunI: 1.25, hemi: '#7fa0e6', ground: '#33426e', hemiI: 1.45, night: 1 },
  { t: 0.2, top: '#2a4b8f', horizon: '#f3a58a', deep: '#2b5a92', shallow: '#5fb3b8', sun: '#ffc9a0', sunI: 1.7, hemi: '#b9c3ea', ground: '#7d6a7c', hemiI: 1.45, night: 0.55 },
  { t: 0.3, top: '#4aa8e0', horizon: '#ffe3c2', deep: '#1f8fbd', shallow: '#6fdccf', sun: '#fff0d2', sunI: 2.25, hemi: '#dbeeff', ground: '#a99c86', hemiI: 1.35, night: 0 },
  { t: 0.5, top: '#2f9be6', horizon: '#c9efff', deep: '#0f83bd', shallow: '#5fe0d6', sun: '#fffaf0', sunI: 2.4, hemi: '#e2f4ff', ground: '#a7a08c', hemiI: 1.35, night: 0 },
  { t: 0.68, top: '#4f8fd0', horizon: '#ffd08a', deep: '#1d78a8', shallow: '#74d0bd', sun: '#ffdba0', sunI: 2.35, hemi: '#ffe9d0', ground: '#a88c74', hemiI: 1.2, night: 0.05 },
  { t: 0.78, top: '#4b4f9e', horizon: '#ff8f6b', deep: '#2f5790', shallow: '#c98a94', sun: '#ffab78', sunI: 1.9, hemi: '#dcb3d2', ground: '#7c5c72', hemiI: 1.35, night: 0.6 },
  { t: 0.88, top: '#14265a', horizon: '#5a5aa0', deep: '#143a72', shallow: '#2f7ba0', sun: '#a9c4ff', sunI: 1.25, hemi: '#8aa5e8', ground: '#3a4672', hemiI: 1.5, night: 1 },
];
const HOURS_PER_ROUND = 1 / 10;

const QUAD = 2.36;
const QUAD_SIZE = 2.82;
const INNER = HALF - C;
/** Each player's district: back row first, so the tallest skyline never hides the dice. */
const DISTRICTS: [number, number][] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
const LOT = 0.55;

const ease = {
  out: (t: number) => 1 - (1 - t) ** 3,
  io: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
};
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

interface TileObj {
  group: THREE.Group;
  body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  face: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  frame: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  canvas: HTMLCanvasElement;
  houses: THREE.Group;
  flag: THREE.Group | null;
  badge: THREE.Sprite | null;
  sig: string;
  houseCount: number;
}

interface TokenObj {
  key: string;
  root: THREE.Group;
  coin: THREE.Group;
  ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
}

/**
 * The 3D island the game is played on. There is one per page: the start screen shows it from
 * afar and a game flies in, so nothing has to load twice. It implements the same interface
 * as the flat board, so the game controller doesn't care which one it is driving.
 */
export class World implements BoardLike, DiceLike {
  /** Unused layers of the flat board; the controller still expects the elements. */
  root = el('div', 'world-stub');
  center = el('div', 'world-stub');
  canvas: HTMLCanvasElement;
  onTileClick: (i: number) => void = () => {};
  /** Follow the active token with the camera. */
  follow = true;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.5, 260);
  private sun = new THREE.DirectionalLight('#ffffff', 2);
  private hemi = new THREE.HemisphereLight('#ffffff', '#888888', 1);
  private sky!: THREE.ShaderMaterial;
  private sea!: THREE.ShaderMaterial;
  private vc = new THREE.MeshLambertMaterial({ vertexColors: true });
  private tiles: TileObj[] = [];
  private tokens = new Map<number, TokenObj>();
  private pos = new Map<number, number>();
  private jailed = new Set<number>();
  private dice: THREE.Mesh[] = [];
  private win = windowTextures();
  private walls = new Map<string, THREE.MeshLambertMaterial>();
  private towers = new Map<number, { group: THREE.Group; owner: number; lot: number; sig: string }>();
  private lots: { x: number; z: number }[] = [];
  private lotTrees!: THREE.InstancedMesh;
  private curbs: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>[] = [];
  private cars!: THREE.InstancedMesh;
  private movers: ((t: number, dt: number) => void)[] = [];
  private flags: THREE.Mesh[] = [];
  private bits!: THREE.InstancedMesh;
  private sparks: { p: THREE.Vector3; v: THREE.Vector3; life: number }[] = [];
  private houseG = houseGeo();
  private hotelG = hotelGeo();
  private tweens = new Set<Tween>();
  private clock = performance.now();
  private frameNo = 0;
  private slow = 0;
  private quality = 0;
  private running = false;
  private jackpot: number | null = 0;
  private hover = -1;
  private size = { w: 1, h: 1 };
  private inset: Insets = { l: 0, t: 0, r: 0, b: 0 };
  private day = 0.36;
  private dayGoal = 0.36;
  private mode: 'attract' | 'game' | 'finale' = 'attract';
  /** What the camera shows now, and what it is easing towards. */
  private cam = { x: 0, y: 0, z: 0, dist: 60, az: 0.6, el: 0.5, sx: 0, sy: 0 };
  private goal = { ...this.cam };
  private home = { ...this.cam };
  private user = { az: 0, el: 0, zoom: 1, x: 0, z: 0, at: 0 };
  private camSpeed = 3.2;

  constructor(force: boolean) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'world';
    this.canvas.setAttribute('role', 'img');
    // A software renderer would crawl: give up so the caller falls back to the flat board.
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !force });
    // Some browsers don't report the caveat, so check the driver's name too.
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    if (!force && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu)) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      throw new Error(`software renderer: ${gpu}`);
    }
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.buildSky();
    this.buildIsland();
    this.buildTiles();
    this.buildCity();
    this.buildDice();
    this.buildLife();
    this.bindPointer();
    window.addEventListener('resize', () => this.measure());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.clock = performance.now();
    });
    this.measure();
    void this.loadFonts();
  }

  /** Puts the canvas behind the page and starts drawing. */
  mount() {
    if (!this.canvas.isConnected) document.body.prepend(this.canvas);
    document.body.classList.add('has-world');
    if (!this.running) {
      this.running = true;
      this.clock = performance.now();
      requestAnimationFrame(this.tick);
    }
  }

  unmount() {
    this.running = false;
    this.finish();
    this.canvas.remove();
    document.body.classList.remove('has-world');
  }

  private async loadFonts() {
    try {
      await Promise.all([document.fonts.load("400 40px 'Lilita One'"), document.fonts.load("700 40px 'Baloo 2'", 'मुंबई'), document.fonts.load("800 40px 'Figtree'"), document.fonts.load("700 40px 'Mukta'", 'मुंबई')]);
    } catch {
      /* offline: the fallback fonts are fine */
    }
    this.redrawTiles();
  }

  // ------------------------------------------------------------------ building the scene

  private buildSky() {
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -9.5;
    sc.right = sc.top = 9.5;
    sc.near = 5;
    sc.far = 45;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;

    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, night: { value: 0 }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 top, horizon, sunDir, sunCol; uniform float night;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.99,78.23,45.16)))*43758.5); }
        void main(){
          vec3 n = normalize(d);
          vec3 c = mix(horizon, top, smoothstep(0., .5, n.y));
          float s = max(dot(n, sunDir), 0.);
          c += sunCol * (pow(s, 700.) * 1.4 + pow(s, 14.) * .22);
          vec3 g = floor(n * 130.);
          c += vec3(step(.9972, h(g))) * night * smoothstep(.05,.3,n.y);
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 20), this.sky);
    dome.renderOrder = -2;
    this.scene.add(dome);

    this.sea = new THREE.ShaderMaterial({
      uniforms: { deep: { value: new THREE.Color() }, shallow: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, time: { value: 0 } },
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w; uniform vec3 deep, shallow, horizon, sunCol; uniform float time;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){
          vec2 p = w.xz;
          vec2 q = abs(p) - vec2(6.2);
          float d = length(max(q,0.)) + min(max(q.x,q.y),0.) - 1.35;
          float swell = n(p*.55 + time*.12) + .5*n(p*1.3 - time*.18);
          vec3 c = mix(deep, shallow, smoothstep(3.6, 0., d + swell*.8));
          c = mix(c, deep*.9, smoothstep(.55,1.2,swell)*.18);
          float ring = sin((d - time*.32)*4.2 + n(p*1.2)*3.);
          c = mix(c, vec3(1.), smoothstep(.86,.98,ring) * smoothstep(1.7,.1,d) * .75);
          c = mix(c, vec3(1.), smoothstep(.22,.0,d + n(p*3.+time*.4)*.18) * .85);
          float g = n(p*vec2(1.1,3.4) + vec2(time*.25, time*.1)) * n(p*vec2(2.3,5.1) - time*.2);
          c += sunCol * smoothstep(.66,.78,g) * .2;
          float far = length(w - cameraPosition);
          c = mix(c, horizon, smoothstep(38., 120., far));
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    });
    const water = new THREE.Mesh(new THREE.CircleGeometry(190, 48), this.sea);
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.42;
    this.scene.add(water);
  }

  private mesh<M extends THREE.Material>(g: THREE.BufferGeometry, m: M, cast = true, receive = true) {
    const o = new THREE.Mesh(g, m);
    o.castShadow = cast;
    o.receiveShadow = receive;
    this.scene.add(o);
    return o;
  }

  private buildIsland() {
    const L = (c: string) => new THREE.MeshLambertMaterial({ color: c });
    this.mesh(slab(14.6, 14.6, 2.1, 0.5, -0.26, 0.1), L('#f6dca4'));
    this.mesh(slab(13.2, 13.2, 1.1, 0.4, -0.12, 0.08), L('#e9e3d3'));
    // The board's rim.
    this.mesh(slab(12.62, 12.62, 0.55, 0.32, 0.05, 0.07), L('#17405e'));
    // Streets: everything in the middle that isn't a block is asphalt.
    this.mesh(slab(INNER * 2 + 0.02, INNER * 2 + 0.02, 0.1, 0.1, 0.075), L('#5f7382'), false);
    this.mesh(cyl(1.62, 1.66, 0.08, 56).translate(0, 0.09, 0), L('#d9e1e4'), false);
    this.mesh(cyl(1.44, 1.44, 0.02, 56).translate(0, 0.135, 0), L('#1f9aa8'), false);
    this.mesh(cyl(1.3, 1.3, 0.02, 56).translate(0, 0.142, 0), L('#27adb8'), false);
    // Lane markings.
    const dash = new THREE.InstancedMesh(box(0.2, 0.006, 0.035), L('#f3f6f7'), 200);
    dash.receiveShadow = true;
    const o = new THREE.Object3D();
    let k = 0;
    const put = (x: number, z: number, r: number) => {
      o.position.set(x, 0.079, z);
      o.rotation.y = r;
      o.updateMatrix();
      if (k < 200) dash.setMatrixAt(k++, o.matrix);
    };
    const lane = INNER - 0.27;
    for (let a = -lane + 0.3; a < lane - 0.1; a += 0.42) {
      put(a, lane, 0);
      put(a, -lane, 0);
      put(lane, a, Math.PI / 2);
      put(-lane, a, Math.PI / 2);
    }
    for (let a = 1.85; a < lane - 0.35; a += 0.42) {
      put(a, 0, 0);
      put(-a, 0, 0);
    }
    dash.count = k;
    this.scene.add(dash);

    // Beach palms.
    const r = rand(11);
    const palms = new THREE.InstancedMesh(palmGeo(), this.vc, 22);
    palms.castShadow = true;
    for (let i = 0; i < 22; i++) {
      const side = i % 4;
      const along = (r() - 0.5) * 12.4;
      const off = 6.82 + r() * 0.16;
      o.position.set(side < 2 ? along : side === 2 ? off : -off, -0.24, side === 0 ? off : side === 1 ? -off : along);
      // Nothing tall in front of the bottom row.
      const sc = side === 0 ? 0.42 : 0.75 + r() * 0.45;
      o.scale.setScalar(sc);
      o.rotation.y = r() * 7;
      o.updateMatrix();
      palms.setMatrixAt(i, o.matrix);
    }
    this.scene.add(palms);
  }

  private buildTiles() {
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    for (const t of TILES) {
      const s = tileSpot(t.index);
      const group = new THREE.Group();
      group.position.set(s.x, 0, s.z);
      const gap = 0.045;
      const body = new THREE.Mesh(new RoundedBoxGeometry(s.w - gap, TOP, s.d - gap, 2, 0.035), new THREE.MeshLambertMaterial({ color: '#f2ede0' }));
      body.position.y = TOP / 2;
      body.castShadow = body.receiveShadow = true;
      body.userData.tile = t.index;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 4;
      const map = canvasTexture(canvas, aniso);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(s.w - gap - 0.05, s.d - gap - 0.05).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0 }));
      face.position.y = TOP + 0.003;
      face.receiveShadow = true;
      const over = (g: THREE.BufferGeometry, y: number, op: number) => {
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, opacity: op, depthWrite: false }));
        m.position.y = y;
        m.visible = false;
        return m;
      };
      const fr = over(frame(s.w - gap, s.d - gap, 0.075), TOP + 0.008, 1);
      const glow = over(frame(s.w - gap, s.d - gap, 0.1), TOP + 0.014, 0.9);
      const houses = new THREE.Group();
      houses.position.set(s.nx * (s.w / 2 - BAND / 2), TOP, s.nz * (s.d / 2 - BAND / 2));
      group.add(body, face, fr, glow, houses);
      this.scene.add(group);
      this.tiles.push({ group, body, face, frame: fr, glow, canvas, houses, flag: null, badge: null, sig: '', houseCount: 0 });
    }
    this.redrawTiles();
  }

  /** Reprints every tile (language or board edition changed, or the fonts arrived). */
  redrawTiles() {
    this.tiles.forEach((_, i) => this.printTile(i));
  }

  private printTile(i: number) {
    const t = this.tiles[i];
    drawTile(t.canvas, i, this.jackpot);
    const mat = t.face.material;
    // The canvas changes size, so the old GPU texture has to go.
    mat.map!.dispose();
    mat.map!.needsUpdate = true;
  }

  private buildCity() {
    const grass = new THREE.MeshLambertMaterial({ color: '#8fcf72' });
    DISTRICTS.forEach(([dx, dz]) => {
      const curb = this.mesh(slab(QUAD_SIZE, QUAD_SIZE, 0.22, 0.1, 0.13), new THREE.MeshLambertMaterial({ color: '#e8edef' }), false);
      curb.position.set(dx * QUAD, 0, dz * QUAD);
      this.curbs.push(curb);
      const g = this.mesh(slab(QUAD_SIZE - 0.16, QUAD_SIZE - 0.16, 0.18, 0.1, 0.145), grass, false);
      g.position.copy(curb.position);
    });
    // The plaza bites into each block's inner corner; cover it so the circle stays whole.
    this.mesh(cyl(1.62, 1.62, 0.02, 56).translate(0, 0.147, 0), new THREE.MeshLambertMaterial({ color: '#eef3f4' }), false);
    this.mesh(cyl(1.46, 1.46, 0.02, 56).translate(0, 0.153, 0), new THREE.MeshLambertMaterial({ color: '#23a3b0' }), false);
    this.mesh(cyl(1.3, 1.3, 0.02, 56).translate(0, 0.159, 0), new THREE.MeshLambertMaterial({ color: '#2fb6bf' }), false);

    for (let r = -2; r <= 2; r++)
      for (let c = -2; c <= 2; c++) {
        const x = c * LOT;
        const z = r * LOT;
        // In district space the plaza sits at (-QUAD, -QUAD) mirrored per quadrant.
        if (Math.hypot(QUAD + x, QUAD + z) > 1.95) this.lots.push({ x, z });
      }
    // Fill from the middle streets outwards, so tall towers don't hide the back row of tiles.
    const rank = (l: { x: number; z: number }) => Math.abs(l.x) * 0.8 + Math.abs(l.z + 0.3) + Math.max(0, l.z) * 1.5;
    this.lots.sort((a, b) => rank(a) - rank(b));

    this.lotTrees = new THREE.InstancedMesh(treeGeo(), this.vc, this.lots.length * 4 * 2);
    this.lotTrees.castShadow = this.lotTrees.receiveShadow = true;
    this.scene.add(this.lotTrees);
    this.plantTrees();

    const deck = (color: string, dark: string, x: number, z: number) => {
      const d = this.mesh(deckGeo(color, dark), this.vc);
      d.position.set(x, 0.07, z);
      d.rotation.y = Math.PI / 2;
    };
    deck('#8d63e6', '#5c3bb0', -2.5, 0);
    deck('#18a582', '#0c6e58', 2.5, 0);
  }

  private lotAt(owner: number, lot: number) {
    const [dx, dz] = DISTRICTS[owner % 4];
    const l = this.lots[lot % this.lots.length];
    return { x: dx * (QUAD + l.x), z: dz * (QUAD + l.z) };
  }

  /** Two trees on every lot that has no tower. */
  private plantTrees() {
    const used = new Set([...this.towers.values()].map((t) => `${t.owner}:${t.lot}`));
    const r = rand(5);
    const o = new THREE.Object3D();
    let k = 0;
    for (let q = 0; q < 4; q++)
      this.lots.forEach((_, l) => {
        const p = this.lotAt(q, l);
        for (let n = 0; n < 2; n++) {
          const jx = (r() - 0.5) * 0.4;
          const jz = (r() - 0.5) * 0.4;
          const sc = 0.6 + r() * 0.6;
          const ry = r() * 6;
          const skip = r() < 0.25;
          if (used.has(`${q}:${l}`) || skip) continue;
          o.position.set(p.x + jx, 0.14, p.z + jz);
          o.scale.setScalar(sc);
          o.rotation.y = ry;
          o.updateMatrix();
          this.lotTrees.setMatrixAt(k++, o.matrix);
        }
      });
    this.lotTrees.count = k;
    this.lotTrees.instanceMatrix.needsUpdate = true;
  }

  private buildDice() {
    const mats = [3, 4, 1, 6, 2, 5].map((v) => new THREE.MeshStandardMaterial({ map: pipTexture(v), roughness: 0.35, emissive: '#ffffff', emissiveIntensity: 0.06 }));
    for (let i = 0; i < 2; i++) {
      const d = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.66, 0.66, 4, 0.1), mats);
      d.castShadow = d.receiveShadow = true;
      this.dice.push(d);
      this.scene.add(d);
    }
    this.show([1, 1]);
    this.bits = new THREE.InstancedMesh(box(0.09, 0.09, 0.09), new THREE.MeshLambertMaterial({ color: '#ffffff' }), 90);
    this.bits.count = 0;
    this.bits.frustumCulled = false;
    this.bits.setColorAt(0, new THREE.Color('#ffffff'));
    this.scene.add(this.bits);
  }

  /** Traffic, boats, clouds and a plane: the island is never quite still. */
  private buildLife() {
    const N = 9;
    this.cars = new THREE.InstancedMesh(carGeo(), this.vc, N);
    this.cars.castShadow = true;
    const paint = ['#ffc629', '#ff6f4e', '#ffffff', '#ffc629', '#3fa7d6', '#ffc629', '#f4f7f8', '#7bc86c', '#ff6f4e'];
    const fleet = paint.map((c, i) => {
      this.cars.setColorAt(i, new THREE.Color(c));
      return { s: (i / N) * 4 + (i % 3) * 0.05, dir: i % 2 ? 1 : -1, v: 0.055 + (i % 4) * 0.008 };
    });
    this.cars.frustumCulled = false;
    this.scene.add(this.cars);
    const o = new THREE.Object3D();
    this.movers.push((_, dt) => {
      fleet.forEach((c, i) => {
        c.s = (c.s + c.dir * c.v * dt + 4) % 4;
        const lane = INNER - 0.27 + (c.dir > 0 ? 0.12 : -0.12);
        const side = Math.floor(c.s);
        const f = (c.s - side) * 2 - 1;
        const a = f * lane;
        const P: [number, number, number][] = [
          [a, lane, 0],
          [lane, -a, Math.PI / 2],
          [-a, -lane, Math.PI],
          [-lane, a, -Math.PI / 2],
        ];
        const [x, z, r] = P[side];
        // Turn smoothly through the corner instead of snapping.
        const near = Math.max(0, Math.abs(f) - 0.93) / 0.07;
        o.position.set(x, 0.075, z);
        o.rotation.y = r + (c.dir < 0 ? Math.PI : 0) + Math.sign(f) * near * (Math.PI / 4);
        o.scale.setScalar(1);
        o.updateMatrix();
        this.cars.setMatrixAt(i, o.matrix);
      });
      this.cars.instanceMatrix.needsUpdate = true;
    });

    (
      [
        ['#ffffff', 10.4, 0.4, 0.035, 1],
        ['#ff7a5c', 12.6, 2.6, -0.026, 1.15],
        ['#ffd23f', 11.2, 4.4, 0.03, 0.9],
        ['#ffffff', 15.5, 1.2, 0.018, 1.5],
      ] as [string, number, number, number, number][]
    ).forEach(([sail, r, a0, v, sc]) => {
      const b = this.mesh(boatGeo(sail), this.vc);
      b.scale.setScalar(sc);
      this.movers.push((t) => {
        const a = a0 + t * v;
        b.position.set(Math.cos(a) * r, -0.42 + Math.sin(t * 1.3 + a0) * 0.04, Math.sin(a) * r);
        b.rotation.set(Math.sin(t * 1.1 + a0) * 0.05, -a - (Math.PI / 2) * Math.sign(v), 0);
      });
    });

    const r = rand(3);
    const cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.25 });
    for (let i = 0; i < 7; i++) {
      const c = this.mesh(cloudGeo(r), cloudMat, false, false);
      const rad = 17 + r() * 14;
      const a0 = -Math.PI * (0.08 + (i / 7) * 0.84);
      const y = 3.2 + r() * 3;
      c.scale.setScalar(0.8 + r() * 0.7);
      this.movers.push((t) => {
        const a = a0 + Math.sin(t * 0.012 + i) * 0.22;
        c.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
      });
    }
    const plane = this.mesh(planeGeo(), this.vc, true, false);
    plane.scale.setScalar(0.8);
    this.movers.push((t) => {
      const a = t * 0.11;
      plane.position.set(Math.cos(a) * 17, 5 + Math.sin(t * 0.3) * 0.4, Math.sin(a) * 13 - 4);
      plane.rotation.set(0.25, -a - Math.PI / 2, 0, 'YXZ');
    });
    this.movers.push((t) => {
      this.flags.forEach((f, i) => {
        f.rotation.y = Math.sin(t * 2.4 + i * 1.7) * 0.35;
      });
    });
  }

  // ------------------------------------------------------------------ the loop

  private tick = (now: number) => {
    if (!this.running) return;
    requestAnimationFrame(this.tick);
    if (document.hidden) return;
    const raw = (now - this.clock) / 1000;
    this.frameNo++;
    const settled = !this.tweens.size && !this.sparks.length && now - this.user.at > 400 && this.camDelta() < 0.004;
    // Nothing important is moving: half the frame rate saves a phone's battery.
    if (settled && this.mode === 'game' && this.frameNo % 2) return;
    this.clock = now;
    const dt = Math.min(0.1, Math.max(0, raw));
    this.watchSpeed(raw, settled);
    for (const tw of [...this.tweens]) {
      const t = tw.dur <= 0 ? 1 : Math.min(1, Math.max(0, (now - tw.start) / tw.dur));
      tw.fn(t);
      if (t >= 1) {
        this.tweens.delete(tw);
        tw.done();
      }
    }
    const time = now / 1000;
    if (!reduced() || this.frameNo < 3) for (const m of this.movers) m(time, dt);
    this.sea.uniforms.time.value = reduced() ? 0 : time;
    this.moveSparks(dt);
    this.moveCamera(dt, time);
    this.applyDay(dt);
    this.poseTokens(time);
    this.renderer.render(this.scene, this.camera);
  };

  /** Drops resolution, then shadows, on devices that can't keep up. */
  private watchSpeed(raw: number, settled: boolean) {
    if (settled || raw > 0.5) return;
    this.slow = lerp(this.slow, raw > 0.034 ? 1 : 0, 0.03);
    if (this.slow > 0.75 && this.quality < 3) {
      this.quality++;
      this.slow = 0;
      if (this.quality === 3) {
        this.renderer.shadowMap.enabled = false;
        this.scene.traverse((o) => {
          const m = (o as THREE.Mesh).material;
          for (const x of Array.isArray(m) ? m : m ? [m] : []) x.needsUpdate = true;
        });
      }
      this.measure();
    }
  }

  private tween(dur: number, fn: (t: number) => void): Promise<void> {
    if (!this.running || document.hidden || dur <= 0) {
      fn(1);
      return Promise.resolve();
    }
    return new Promise((done) => this.tweens.add({ start: performance.now(), dur, fn, done }));
  }

  /** Jumps every running animation to its end (the "Skip" button). */
  finish() {
    for (const t of [...this.tweens]) {
      this.tweens.delete(t);
      t.fn(1);
      t.done();
    }
  }

  private applyDay(dt: number) {
    let diff = this.dayGoal - this.day;
    if (diff < -0.5) diff += 1;
    if (diff > 0.5) diff -= 1;
    this.day = (this.day + diff * Math.min(1, dt * 0.7) + 1) % 1;
    const d = this.day;
    let i = DAY.length - 1;
    while (i > 0 && DAY[i].t > d) i--;
    const a = DAY[i];
    const b = DAY[(i + 1) % DAY.length];
    const span = (b.t > a.t ? b.t : 1) - a.t;
    const k = (d - a.t) / span;
    const mix = (x: string, y: string, out: THREE.Color) => out.set(x).lerp(tmpC.set(y), k);
    mix(a.top, b.top, this.sky.uniforms.top.value);
    mix(a.horizon, b.horizon, this.sky.uniforms.horizon.value);
    this.sea.uniforms.horizon.value.copy(this.sky.uniforms.horizon.value);
    mix(a.deep, b.deep, this.sea.uniforms.deep.value);
    mix(a.shallow, b.shallow, this.sea.uniforms.shallow.value);
    mix(a.sun, b.sun, this.sun.color);
    this.sea.uniforms.sunCol.value.copy(this.sun.color);
    this.sky.uniforms.sunCol.value.copy(this.sun.color);
    this.sun.intensity = lerp(a.sunI, b.sunI, k);
    mix(a.hemi, b.hemi, this.hemi.color);
    mix(a.ground, b.ground, this.hemi.groundColor);
    this.hemi.intensity = lerp(a.hemiI, b.hemiI, k);
    const night = lerp(a.night, b.night, k);
    this.sky.uniforms.night.value = night;
    for (const w of this.walls.values()) w.emissiveIntensity = 0.04 + night * 0.95;
    // The printed tiles stay readable after dark.
    for (const t of this.tiles) t.face.material.emissiveIntensity = night * 0.3;
    const ang = -0.9 + Math.sin(d * Math.PI * 2) * 0.75;
    tmpV.set(Math.sin(ang) * 0.8, 0.95, 0.68 + Math.cos(ang) * 0.1).normalize();
    this.sun.position.copy(tmpV).multiplyScalar(24);
    this.sky.uniforms.sunDir.value.copy(tmpV);
  }

  // ------------------------------------------------------------------ camera

  private measure() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.size = { w, h };
    const cap = [2, 1.5, 1.1, 1][this.quality];
    this.renderer.setPixelRatio(Math.min(cap, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.computeHome();
  }

  /** The part of the window the HUD leaves free; the board is framed inside it. */
  setInsets(i: Insets) {
    const o = this.inset;
    if (o.l === i.l && o.t === i.t && o.r === i.r && o.b === i.b) return;
    this.inset = i;
    this.computeHome();
  }

  /** Finds the closest view that shows the whole board inside the free area. */
  private computeHome() {
    const { w, h } = this.size;
    const i = this.inset;
    const rw = Math.max(200, w - i.l - i.r);
    const rh = Math.max(200, h - i.t - i.b);
    const elev = THREE.MathUtils.degToRad(rw / rh > 1.25 ? 50 : rw / rh > 0.95 ? 58 : 66);
    const cam = new THREE.PerspectiveCamera(this.camera.fov, w / h, 0.5, 300);
    const E = 6.42;
    const bounds = (dist: number) => {
      cam.position.set(0, Math.sin(elev) * dist, Math.cos(elev) * dist);
      cam.lookAt(0, 0, 0);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (const [x, y, z] of [[-E, 0, -E], [E, 0, -E], [-E, 0, E], [E, 0, E], [-3, 1.1, -E], [3, 1.1, -E]]) {
        tmpV.set(x, y, z).project(cam);
        const px = (tmpV.x * 0.5 + 0.5) * w;
        const py = (-tmpV.y * 0.5 + 0.5) * h;
        x0 = Math.min(x0, px);
        x1 = Math.max(x1, px);
        y0 = Math.min(y0, py);
        y1 = Math.max(y1, py);
      }
      return { x0, x1, y0, y1 };
    };
    let lo = 10;
    let hi = 120;
    for (let n = 0; n < 24; n++) {
      const mid = (lo + hi) / 2;
      const b = bounds(mid);
      if (b.x1 - b.x0 <= rw && b.y1 - b.y0 <= rh) hi = mid;
      else lo = mid;
    }
    const b = bounds(hi);
    this.home = { x: 0, y: 0, z: 0, dist: hi, az: 0, el: elev, sx: i.l + rw / 2 - (b.x0 + b.x1) / 2, sy: i.t + rh / 2 - (b.y0 + b.y1) / 2 };
    if (this.mode === 'game') this.goal = { ...this.home };
  }

  private camDelta() {
    const a = this.cam;
    const g = this.goal;
    return Math.abs(a.x - g.x) + Math.abs(a.z - g.z) + Math.abs(a.dist - g.dist) * 0.2 + Math.abs(a.az - g.az) + Math.abs(a.el - g.el);
  }

  private moveCamera(dt: number, time: number) {
    if (this.mode !== 'game') {
      const { w } = this.size;
      const wide = w >= 900;
      const fin = this.mode === 'finale';
      const swing = reduced() ? 0.5 : fin ? Math.sin(time * 0.11) * 0.8 : 0.55 + Math.sin(time * 0.07) * 0.5;
      const near = this.size.w / this.size.h < 0.8 ? 46 : 32;
      Object.assign(this.goal, { x: 0, y: 0.6, z: 0, az: swing, el: fin ? 0.4 : 0.46, dist: fin ? near * 0.82 : near, sx: fin ? (w >= 1000 ? -Math.min(280, w * 0.2) : 0) : wide ? this.inset.l / 2 - this.inset.r / 2 : 0, sy: fin ? 0 : wide ? this.size.h * 0.12 : -this.inset.b / 2 + this.inset.t / 2 });
    }
    const k = reduced() ? 1 : 1 - Math.exp(-this.camSpeed * dt);
    for (const key of Object.keys(this.cam) as (keyof typeof this.cam)[]) this.cam[key] = lerp(this.cam[key], this.goal[key], k);
    const u = this.user;
    const c = this.cam;
    const elev = THREE.MathUtils.clamp(c.el + u.el, 0.22, 1.5);
    const az = c.az + u.az;
    const dist = THREE.MathUtils.clamp(c.dist * u.zoom, 7, 90);
    const tx = c.x + u.x;
    const tz = c.z + u.z;
    this.camera.position.set(tx + Math.sin(az) * Math.cos(elev) * dist, c.y + Math.sin(elev) * dist, tz + Math.cos(az) * Math.cos(elev) * dist);
    this.camera.lookAt(tx, c.y, tz);
    const { w, h } = this.size;
    this.camera.setViewOffset(w, h, -c.sx, -c.sy, w, h);
    this.camera.updateMatrixWorld();
  }

  /** Back to the whole board. */
  goHome(speed = 2.6) {
    if (this.mode !== 'game') return;
    this.camSpeed = speed;
    this.goal = { ...this.home };
  }

  /** Holds on one tile, e.g. while its buyer decides. */
  focusTile(i: number) {
    if (!this.follow) return;
    const s = tileSpot(i);
    this.look(s.x, s.z, 0.6, 3.2, 0.82);
  }

  /** Eases towards a point on the board. `zoom` is relative to the whole-board view. */
  private look(x: number, z: number, zoom: number, speed: number, lean = 1) {
    if (this.mode !== 'game') return;
    this.camSpeed = speed;
    this.goal = { ...this.home, x: x * lean, z: z * lean, dist: this.home.dist * zoom };
  }

  /** Forgets manual zooming and turning, unless the player is in the middle of it. */
  private releaseUser(force = false) {
    if (!force && performance.now() - this.user.at < 2500) return;
    const from = { ...this.user };
    if (from.az === 0 && from.zoom === 1 && from.x === 0 && from.z === 0 && from.el === 0) return;
    void this.tween(500, (t) => {
      const k = 1 - ease.io(t);
      Object.assign(this.user, { az: from.az * k, el: from.el * k, x: from.x * k, z: from.z * k, zoom: 1 + (from.zoom - 1) * k });
    });
  }

  private bindPointer() {
    const c = this.canvas;
    const pts = new Map<number, { x: number; y: number }>();
    let travelled = 0;
    let pinch = 0;
    let lastTap = 0;
    c.style.touchAction = 'none';
    c.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) travelled = 0;
      pinch = 0;
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        /* the pointer is already gone */
      }
    });
    c.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) {
        if (e.pointerType === 'mouse' && this.mode === 'game') this.setHover(this.pick(e.clientX, e.clientY));
        return;
      }
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      travelled += Math.abs(dx) + Math.abs(dy);
      if (this.mode !== 'game' || travelled < 8) return;
      this.user.at = performance.now();
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) this.zoomBy(pinch / d);
        pinch = d;
        this.panBy(dx / 2, dy / 2);
      } else if (e.pointerType !== 'mouse' && this.user.zoom < 0.95) this.panBy(dx, dy);
      else {
        this.user.az -= dx * 0.005;
        this.user.el = THREE.MathUtils.clamp(this.user.el + dy * 0.004, -0.7, 0.6);
      }
    });
    const up = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (e.type === 'pointerup' && travelled < 8 && !pts.size && this.mode === 'game') {
        const i = this.pick(e.clientX, e.clientY);
        const now = performance.now();
        if (i >= 0) this.onTileClick(i);
        else if (now - lastTap < 350) this.releaseUser(true);
        lastTap = now;
      }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => this.setHover(-1));
    c.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'game') return;
        e.preventDefault();
        this.user.at = performance.now();
        this.zoomBy(Math.exp(e.deltaY * 0.0012));
      },
      { passive: false },
    );
  }

  private zoomBy(f: number) {
    this.user.zoom = THREE.MathUtils.clamp(this.user.zoom * f, 0.32, 1.5);
  }

  private panBy(dx: number, dy: number) {
    const k = (this.cam.dist * this.user.zoom * 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / this.size.h;
    const a = this.cam.az + this.user.az;
    this.user.x = THREE.MathUtils.clamp(this.user.x - (dx * Math.cos(a) + dy * Math.sin(a)) * k, -6, 6);
    this.user.z = THREE.MathUtils.clamp(this.user.z - (dy * Math.cos(a) - dx * Math.sin(a)) * k * 1.2, -6, 6);
  }

  private ray = new THREE.Raycaster();
  private pick(x: number, y: number): number {
    this.ray.setFromCamera(new THREE.Vector2((x / this.size.w) * 2 - 1, -(y / this.size.h) * 2 + 1), this.camera);
    const hit = this.ray.intersectObjects(this.tiles.map((t) => t.body), false)[0];
    return hit ? (hit.object.userData.tile as number) : -1;
  }

  private setHover(i: number) {
    if (i === this.hover) return;
    this.hover = i;
    this.canvas.style.cursor = i >= 0 ? 'pointer' : '';
    this.tiles.forEach((t, k) => (t.group.position.y = k === i ? 0.05 : 0));
  }

  private toScreen(x: number, y: number, z: number) {
    tmpV.set(x, y, z).project(this.camera);
    return { x: (tmpV.x * 0.5 + 0.5) * this.size.w, y: (-tmpV.y * 0.5 + 0.5) * this.size.h };
  }

  tokenPoint(pid: number) {
    const t = this.tokens.get(pid);
    return t ? this.toScreen(t.root.position.x, t.root.position.y + 0.5, t.root.position.z) : this.centerPoint();
  }
  tilePoint(i: number) {
    const s = tileSpot(i);
    return this.toScreen(s.x, TOP, s.z);
  }
  centerPoint() {
    return this.toScreen(0, 0.3, 0);
  }
  point() {
    return this.toScreen(0, 1, 0);
  }

  // ------------------------------------------------------------------ dice

  private static UP: Record<number, THREE.Vector3> = {
    3: new THREE.Vector3(1, 0, 0),
    4: new THREE.Vector3(-1, 0, 0),
    1: new THREE.Vector3(0, 1, 0),
    6: new THREE.Vector3(0, -1, 0),
    2: new THREE.Vector3(0, 0, 1),
    5: new THREE.Vector3(0, 0, -1),
  };

  private restPose(value: number, yaw: number) {
    const up = new THREE.Vector3(0, 1, 0);
    return new THREE.Quaternion().setFromAxisAngle(up, yaw).multiply(new THREE.Quaternion().setFromUnitVectors(World.UP[value], up));
  }

  show(values: [number, number]) {
    values.forEach((v, i) => {
      this.dice[i].quaternion.copy(this.restPose(v, i ? -0.35 : 0.3));
      this.dice[i].position.set(i ? 0.55 : -0.55, 0.5, i ? 0.12 : -0.08);
      this.dice[i].scale.setScalar(1);
    });
  }

  async roll(values: [number, number], duration: number) {
    const cinematic = duration > 600 && this.follow;
    if (cinematic) {
      this.releaseUser();
      this.look(0, 0.4, 0.62, 5);
    }
    const from = new THREE.Vector3((Math.random() - 0.5) * 2.4, 2.6, 4.6);
    const jobs = values.map((v, i) => {
      const end = new THREE.Vector3((i ? 0.52 : -0.52) + (Math.random() - 0.5) * 0.24, 0.5, (Math.random() - 0.5) * 0.7);
      const rest = this.restPose(v, (Math.random() - 0.5) * 1.6);
      const axis = new THREE.Vector3(-1, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.2).normalize();
      const turns = Math.PI * (5 + Math.random() * 2);
      const q = new THREE.Quaternion();
      const d = this.dice[i];
      let hit = 0;
      // Three bounces, each lower than the last.
      const marks = [0, 0.36, 0.63, 0.82, 0.93];
      const peak = [0, 1.05, 0.42, 0.12];
      return this.tween(duration * (i ? 1 : 0.93), (t) => {
        const run = 1 - (1 - t) ** 2.1;
        d.position.x = lerp(from.x + (i ? 0.5 : -0.5), end.x, run);
        d.position.z = lerp(from.z, end.z, run);
        let y = 0;
        if (t < marks[1]) y = from.y * (1 - (t / marks[1]) ** 2);
        else
          for (let b = 1; b < 4; b++)
            if (t >= marks[b] && t < marks[b + 1]) {
              const f = (t - marks[b]) / (marks[b + 1] - marks[b]);
              y = peak[b] * 4 * f * (1 - f);
              if (hit < b) hit = b;
            }
        d.position.y = end.y + y;
        q.setFromAxisAngle(axis, turns * (1 - Math.min(1, t / 0.93)) ** 1.7);
        d.quaternion.copy(q).multiply(rest);
      });
    });
    await Promise.all(jobs);
    if (values[0] === values[1]) this.burst(0, 0.6, 0, '#ffd23f', 26);
    if (cinematic) await this.tween(260, () => {});
  }

  // ------------------------------------------------------------------ little cubes of confetti

  private burst(x: number, y: number, z: number, color: string, n: number) {
    if (reduced()) return;
    const c = new THREE.Color(color);
    for (let i = 0; i < n && this.sparks.length < 90; i++) {
      const a = Math.random() * Math.PI * 2;
      this.bits.setColorAt(this.sparks.length, i % 3 ? c : tmpC.set('#ffffff'));
      this.sparks.push({ p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(Math.cos(a) * (0.6 + Math.random()), 2.4 + Math.random() * 1.8, Math.sin(a) * (0.6 + Math.random())), life: 1 });
    }
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true;
  }

  private moveSparks(dt: number) {
    const o = tmpO;
    this.sparks.forEach((s, i) => {
      s.v.y -= 7 * dt;
      s.p.addScaledVector(s.v, dt);
      s.life -= dt * 1.1;
      o.position.copy(s.p);
      o.rotation.set(s.life * 9, s.life * 7, 0);
      o.scale.setScalar(Math.max(0.001, Math.min(1, s.life * 2)));
      o.updateMatrix();
      this.bits.setMatrixAt(i, o.matrix);
    });
    this.bits.count = this.sparks.length;
    this.bits.instanceMatrix.needsUpdate = true;
    if (this.sparks.every((s) => s.life <= 0)) this.sparks = [];
  }

  // ------------------------------------------------------------------ tokens

  private makeToken(emoji: string, color: string): TokenObj {
    const root = new THREE.Group();
    const base = new THREE.Mesh(merge([part(cyl(0.27, 0.3, 0.07, 28), color, 0, 0.035, 0), part(cyl(0.2, 0.24, 0.05, 28), '#ffffff', 0, 0.09, 0)]), this.vc);
    base.castShadow = true;
    const coin = new THREE.Group();
    const side = new THREE.MeshLambertMaterial({ color });
    const face = new THREE.MeshBasicMaterial({ map: tokenTexture(emoji, color) });
    const disc = new THREE.Mesh(cyl(0.33, 0.33, 0.09, 36), [side, face, face]);
    // Caps face the camera, with the picture the right way up.
    disc.geometry.rotateY(-Math.PI / 2);
    disc.rotation.x = Math.PI / 2;
    disc.castShadow = true;
    disc.position.y = 0.42;
    coin.add(disc);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.46, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    ring.position.y = 0.02;
    ring.visible = false;
    root.add(base, coin, ring);
    root.position.y = TOP;
    this.scene.add(root);
    return { key: emoji + color, root, coin, ring };
  }

  private poseTokens(time: number) {
    const yaw = this.cam.az + this.user.az;
    for (const t of this.tokens.values()) {
      t.coin.rotation.y = yaw;
      // Lean back a little to face a high camera.
      t.coin.rotation.order = 'YXZ';
      t.coin.rotation.x = -0.32;
      if (t.ring.visible) {
        const p = reduced() ? 0.3 : (time * 0.8) % 1;
        t.ring.scale.setScalar(1 + p * 0.45);
        t.ring.material.opacity = 0.95 * (1 - p);
      }
    }
  }

  private spot(pid: number, pos: number, jailed: boolean): { x: number; z: number } {
    const s = tileSpot(pos);
    if (pos === JAIL_INDEX) {
      if (jailed) return { x: s.x + 0.25 + (pid % 2) * 0.42 - 0.21, z: s.z - 0.25 + Math.floor(pid / 2) * 0.42 - 0.21 };
      return pid < 2 ? { x: s.x - 0.6, z: s.z - 0.5 + pid * 0.55 } : { x: s.x - 0.05 + (pid - 2) * 0.55, z: s.z + 0.6 };
    }
    // Towards the outer edge, so the name stays readable.
    const cx = s.x - s.nx * 0.28;
    const cz = s.z - s.nz * 0.28;
    const here = [...this.pos.entries()].filter(([, p]) => p === pos).map(([id]) => id).sort();
    const n = here.length;
    if (n < 2) return { x: cx, z: cz };
    const a = (Math.max(0, here.indexOf(pid)) / n) * Math.PI * 2 + 0.6;
    return { x: cx + Math.cos(a) * 0.27, z: cz + Math.sin(a) * 0.27 };
  }

  setTokens(state: GameState) {
    const ids = new Set(state.players.map((p) => p.id));
    for (const [id, t] of this.tokens)
      if (!ids.has(id) || t.key !== state.players[id].token + state.players[id].color) {
        this.scene.remove(t.root);
        this.tokens.delete(id);
        this.pos.delete(id);
      }
    for (const p of state.players) {
      let t = this.tokens.get(p.id);
      if (!t) {
        t = this.makeToken(p.token, p.color);
        this.tokens.set(p.id, t);
      }
      t.root.visible = !p.bankrupt;
      t.ring.visible = p.id === state.current && state.phase !== 'gameover' && !p.bankrupt;
      if (p.inJail) this.jailed.add(p.id);
      else this.jailed.delete(p.id);
      this.pos.set(p.id, p.pos);
      this.curbs[p.id].material.color.set(p.bankrupt ? '#c5ced3' : p.color);
    }
    for (let i = state.players.length; i < 4; i++) this.curbs[i].material.color.set('#e8edef');
    for (const p of state.players) this.place(p.id);
    this.dayGoal = (0.36 + (state.turnCount / Math.max(1, state.players.length)) * HOURS_PER_ROUND) % 1;
  }

  private place(pid: number) {
    const t = this.tokens.get(pid);
    const pos = this.pos.get(pid);
    if (!t || pos === undefined) return;
    const s = this.spot(pid, pos, this.jailed.has(pid));
    t.root.position.set(s.x, TOP, s.z);
  }

  private reflow(pos: number) {
    for (const [pid, p] of this.pos) if (p === pos) this.place(pid);
  }

  async moveToken(pid: number, path: number[], stepMs: number, jump = false, jailed = false) {
    const t = this.tokens.get(pid);
    if (!t || !path.length) return;
    const from = this.pos.get(pid) ?? path[0];
    const track = this.follow && stepMs >= 90;
    // Close behind for a person's own move, a gentle lean for quick computer turns.
    const close = stepMs >= 150;
    const watch = (x: number, z: number) => {
      if (track) this.look(x, z, close ? 0.6 : 0.88, close ? 4 : 2.4, close ? 0.82 : 0.25);
    };
    if (track) this.releaseUser();
    const hop = async (a: { x: number; z: number }, b: { x: number; z: number }, lift: number, ms: number) => {
      watch(b.x, b.z);
      await this.tween(ms, (k) => {
        const e = ease.io(k);
        t.root.position.set(lerp(a.x, b.x, e), TOP + Math.sin(k * Math.PI) * lift, lerp(a.z, b.z, e));
        const sq = k > 0.86 ? 1 - Math.sin(((k - 0.86) / 0.14) * Math.PI) * 0.18 : 1;
        t.root.scale.set(2 - sq, sq, 2 - sq);
      });
      t.root.scale.setScalar(1);
    };
    if (jump) {
      const target = path[path.length - 1];
      const a = { x: t.root.position.x, z: t.root.position.z };
      this.pos.set(pid, target);
      if (jailed) this.jailed.add(pid);
      await hop(a, this.spot(pid, target, jailed), 3.2, stepMs * 7);
      this.press(target);
      this.reflow(from);
      this.reflow(target);
      return;
    }
    this.jailed.delete(pid);
    let prev = from;
    for (const pos of path) {
      const a = { x: t.root.position.x, z: t.root.position.z };
      this.pos.set(pid, pos);
      const b = this.spot(pid, pos, false);
      play('step');
      await hop(a, b, 0.55, stepMs);
      this.press(pos);
      this.reflow(prev);
      prev = pos;
    }
    this.reflow(prev);
    await this.tween(track && close ? 220 : 30, () => {});
  }

  /** A tile dips when a token lands on it. */
  private press(i: number) {
    const g = this.tiles[i].group;
    void this.tween(260, (t) => (g.position.y = -0.06 * Math.sin(t * Math.PI)));
  }

  // ------------------------------------------------------------------ ownership and buildings

  private wallFor(color: string) {
    let m = this.walls.get(color);
    if (!m) {
      const c = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.3).offsetHSL(0, 0.14, 0.02);
      m = new THREE.MeshLambertMaterial({ color: c, map: this.win.map, emissive: '#ffffff', emissiveMap: this.win.glow, emissiveIntensity: 0 });
      this.walls.set(color, m);
    }
    return m;
  }

  private setTower(tile: number, owner: number | null, houses: number, mortgaged: boolean, color: string, animate: boolean) {
    const sig = owner === null ? '' : `${owner}:${houses}:${mortgaged}:${color}`;
    const old = this.towers.get(tile);
    if ((old?.sig ?? '') === sig) return;
    let lot = -1;
    if (old) {
      if (old.owner === owner) lot = old.lot;
      this.scene.remove(old.group);
      old.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      this.towers.delete(tile);
    }
    if (owner === null) return this.plantTrees();
    if (lot < 0) {
      const used = new Set([...this.towers.values()].filter((t) => t.owner === owner).map((t) => t.lot));
      lot = 0;
      while (used.has(lot)) lot++;
    }
    const grey = '#8d979d';
    const tw = towerFor(tile, houses, mortgaged ? grey : (TILES[tile].group && GROUP_COLOR(tile)) || '#ffd23f');
    const group = new THREE.Group();
    const walls = new THREE.Mesh(tw.walls, mortgaged ? this.wallFor(grey) : this.wallFor(color));
    const trim = new THREE.Mesh(tw.trim, this.vc);
    walls.castShadow = trim.castShadow = walls.receiveShadow = true;
    group.add(walls, trim);
    const p = this.lotAt(owner, lot);
    group.position.set(p.x, 0.145, p.z);
    this.scene.add(group);
    this.towers.set(tile, { group, owner, lot, sig });
    this.plantTrees();
    if (animate) {
      group.scale.y = 0.01;
      this.burst(p.x, 0.3, p.z, color, 14);
      void this.tween(750, (t) => group.scale.set(1, Math.max(0.01, ease.back(t)), 1));
    }
  }

  private setHouses(i: number, n: number, animate: boolean) {
    const t = this.tiles[i];
    if (t.houseCount === n) return;
    const grew = n > t.houseCount;
    t.houseCount = n;
    t.houses.clear();
    const s = tileSpot(i);
    const side = s.nx !== 0;
    const count = n === 5 ? 1 : n;
    for (let k = 0; k < count; k++) {
      const h = new THREE.Mesh(n === 5 ? this.hotelG : this.houseG, this.vc);
      h.castShadow = h.receiveShadow = true;
      const off = n === 5 ? 0 : (k - (count - 1) / 2) * 0.215;
      h.position.set(side ? 0 : off, 0, side ? off : 0);
      if (n === 5) h.scale.setScalar(0.95);
      t.houses.add(h);
      if (animate && grew && k === count - 1)
        void this.tween(600, (p) => {
          h.position.y = (1 - ease.out(Math.min(1, p * 1.6))) * 1.8;
          h.scale.y = p < 0.62 ? 1 : 1 + Math.sin(((p - 0.62) / 0.38) * Math.PI) * -0.25;
        });
    }
  }

  private setFlag(i: number, color: string | null, animate: boolean) {
    const t = this.tiles[i];
    if (t.flag) {
      const f = t.flag;
      t.group.remove(f);
      this.flags = this.flags.filter((x) => x !== f.children[1]);
      t.flag = null;
    }
    if (!color) return;
    const s = tileSpot(i);
    const f = new THREE.Group();
    const pole = new THREE.Mesh(cyl(0.012, 0.016, 0.56, 6).translate(0, 0.28, 0), new THREE.MeshLambertMaterial({ color: '#ffffff' }));
    const cloth = new THREE.Mesh(box(0.27, 0.17, 0.015).translate(0.145, 0, 0), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.25 }));
    cloth.position.y = 0.46;
    pole.castShadow = cloth.castShadow = true;
    f.add(pole, cloth);
    // The corner of the tile farthest from the middle of the board.
    const px = s.nx ? -s.nx * (s.w / 2 - 0.12) : -s.w / 2 + 0.12;
    const pz = s.nz ? -s.nz * (s.d / 2 - 0.12) : -s.d / 2 + 0.12;
    f.position.set(px, TOP, pz);
    t.group.add(f);
    t.flag = f;
    this.flags.push(cloth);
    if (animate) void this.tween(500, (p) => f.scale.setScalar(Math.max(0.01, ease.back(p))));
  }

  renderTiles(state: GameState, changed?: number, built = false) {
    const animate = changed !== undefined || built;
    for (const def of TILES) {
      const i = def.index;
      const t = this.tiles[i];
      const own = state.props[i];
      const color = own ? state.players[own.owner].color : null;
      const sig = own ? `${color}:${own.mortgaged}` : '';
      if (t.sig !== sig) {
        t.sig = sig;
        t.frame.visible = !!own;
        if (color) t.frame.material.color.set(own!.mortgaged ? '#8d979d' : color);
        t.body.material.color.set(color ?? '#f2ede0');
        t.face.material.color.set(own?.mortgaged ? '#a9b2b7' : '#ffffff');
        this.setFlag(i, own ? (own.mortgaged ? '#8d979d' : color) : null, animate);
        if (own && animate) this.burst(tileSpot(i).x, 0.4, tileSpot(i).z, color!, 12);
      }
      if (def.kind === 'property') this.setHouses(i, own?.houses ?? 0, animate);
      this.setTower(i, own ? own.owner : null, own?.houses ?? 0, !!own?.mortgaged, color ?? '', animate);

      const target = def.kind === 'property' ? def.group : def.kind;
      const mult = (state.news ?? []).filter((n) => n.target === target).reduce((m, n) => m * n.mult, 1);
      const want = mult === 1 ? '' : mult === 0 ? '✕' : mult > 1 ? `×${mult}` : '½';
      if ((t.badge?.name ?? '') !== want) {
        if (t.badge) {
          t.badge.material.map?.dispose();
          t.group.remove(t.badge);
          t.badge = null;
        }
        if (want) {
          t.badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTexture(want, mult > 1 ? '#16924b' : '#d93a2b'), depthTest: false }));
          t.badge.name = want;
          t.badge.scale.set(0.54, 0.3, 1);
          // Over the colour band, clear of any token standing on the tile.
          t.badge.position.set(tileSpot(i).nx * 0.55, 0.62, tileSpot(i).nz * 0.55);
          t.group.add(t.badge);
        }
      }
    }
    const jp = state.settings.jackpot ? state.jackpot : null;
    if (jp !== this.jackpot) {
      this.jackpot = jp;
      this.printTile(20);
    }
  }

  markOwner(state: GameState, pid: number | null) {
    this.tiles.forEach((t, i) => {
      const own = state.props[i];
      const dim = pid !== null && own?.owner !== pid;
      t.face.material.color.set(dim ? '#6d7f8c' : own?.mortgaged ? '#a9b2b7' : '#ffffff');
      if (pid !== null) t.group.position.y = dim ? 0 : 0.1;
      else t.group.position.y = 0;
    });
    if (pid !== null) this.goHome();
  }

  showReach(pos: number | null) {
    this.tiles.forEach((t, i) => {
      const steps = pos === null ? 0 : (i - pos + 40) % 40;
      const on = steps >= 2 && steps <= 12;
      if (t.glow.userData.focus) return;
      t.glow.visible = on;
      if (!on) return;
      t.glow.material.color.set('#ffb400');
      t.glow.material.opacity = 0.35 + ((6 - Math.abs(7 - steps)) / 6) * 0.65;
    });
  }

  highlight(i: number | null) {
    this.tiles.forEach((t, k) => {
      const on = k === i;
      if (on || t.glow.userData.focus) {
        t.glow.visible = on;
        t.glow.material.color.set('#ffb400');
        t.glow.material.opacity = 1;
      }
      t.glow.userData.focus = on;
    });
  }

  /** The HUD drives the size through setInsets(); the flat board uses this instead. */
  resize() {}

  // ------------------------------------------------------------------ modes

  /** Start screen: a half-built demo city, seen from a slow orbit. */
  attract(state: GameState) {
    this.mode = 'attract';
    this.reset();
    this.setTokens(state);
    this.renderTiles(state);
    this.dayGoal = 0.4;
    this.camSpeed = 1.6;
    this.redrawTiles();
  }

  /** A game takes over: the camera flies down to the board. */
  enterGame() {
    this.mode = 'game';
    this.reset();
    this.redrawTiles();
    this.camSpeed = 2.2;
    // Unwind any orbit so the fly-in takes the short way round.
    this.cam.az = Math.atan2(Math.sin(this.cam.az), Math.cos(this.cam.az));
    this.computeHome();
  }

  /** Game over: sway slowly around the finished skyline at night. */
  finale() {
    this.mode = 'finale';
    this.camSpeed = 1.4;
    this.dayGoal = 0.86;
    this.releaseUser(true);
  }

  /** "View board" after a finished game. */
  leaveFinale() {
    if (this.mode !== 'finale') return;
    this.mode = 'game';
    this.cam.az = Math.atan2(Math.sin(this.cam.az), Math.cos(this.cam.az));
    this.goHome(2);
  }

  private reset() {
    this.finish();
    Object.assign(this.user, { az: 0, el: 0, zoom: 1, x: 0, z: 0, at: 0 });
    for (const t of this.towers.values()) this.scene.remove(t.group);
    this.towers.clear();
    this.plantTrees();
    for (const t of this.tokens.values()) this.scene.remove(t.root);
    this.tokens.clear();
    this.pos.clear();
    this.jailed.clear();
    this.highlight(null);
    this.showReach(null);
    this.setHover(-1);
    this.tiles.forEach((t, i) => {
      t.sig = '';
      t.frame.visible = false;
      t.body.material.color.set('#f2ede0');
      t.face.material.color.set('#ffffff');
      this.setHouses(i, 0, false);
      this.setFlag(i, null, false);
    });
  }
}

const tmpC = new THREE.Color();
const tmpV = new THREE.Vector3();
const tmpO = new THREE.Object3D();

const GROUP_COLOR = (tile: number) => GROUPS[TILES[tile].group!].color;
