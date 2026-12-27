import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ARCHER, DRAGON, NECROMANCER, PRIEST, STRIDER, UNITS, WITCH, WIZARD } from '../data/units.ts';
import { COLS, HEX_RADIUS, hexCentre, ROWS } from '../match/board.ts';
import { reserves } from '../sim/abilities.ts';
import { CURSED, FLASH_STRIDE, FRENZIED, SHOT_STRIDE, STRIDE, STUNNED, type Frame } from '../sim/protocol.ts';
import type { SpawnUnit } from '../sim/scenario.ts';
import { SHOT_LINGER } from '../sim/sim.ts';
import { buildMap } from './map.ts';
import { Crowd, LOOKS, type Look } from './models.ts';

export const TEAM_COLORS = [0x2f6fd0, 0xc9402f];
/** Index matches Reason. */
export const REASON_COLORS = [
  0x9aa5b1, 0x39c2c9, 0xe8e2d0, 0xb9c98f, 0xc86bff, 0xff5a3c, 0xff9d2e, 0x4fd66b, 0x6f8fd8, 0x5c6470, 0xd10f5c, 0xffe27a,
  0xf5e663, 0x2fd6a0, 0xff7ad1, 0x8a7560, 0x3d4450,
];
const CORPSE_SECONDS = 6;
const MAX_ARROWS = 1500, MAX_BLASTS = 400, MAX_MARKS = 2000;
/** Colours of a magic shot: bright head, tail, and the explosion if it has one. Everything else shoots arrows or knives. */
const MAGIC: Record<number, [number, number, number]> = {
  [WIZARD]: [0xe9dcff, 0x8b5cf0, 0x5224a0], [DRAGON]: [0xfff0b0, 0xff7a1f, 0xa03c08],
  [NECROMANCER]: [0xc8ffd8, 0x3fbf74, 0], [PRIEST]: [0xfffbe0, 0xf0c04e, 0], [WITCH]: [0xf3c8ff, 0xb03fd0, 0],
};
/** Heal, raise and dive. */
const FLASH_COLORS = [0x3fa85a, 0x2f9f6a, 0x8a7a60];

export type HexLook = 'free' | 'new' | 'locked' | 'enemy' | 'enemyFree';
const HEX_COLORS: Record<HexLook, number> = { free: 0xffffff, new: 0xffd257, locked: 0x5b9bff, enemy: 0xff6a52, enemyFree: 0x6b4038 };

export class Scene {
  colorByReason = false;
  selected = -1;
  target = -1;
  readonly controls: OrbitControls;

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, 1, 1, 900);
  private readonly looks: Look[] = LOOKS.map((make) => make());
  private readonly ring = marker(0xffffff);
  private readonly targetRing = marker(0xffc14d);
  private readonly arrows: THREE.InstancedMesh;
  private readonly bolts: THREE.InstancedMesh;
  private readonly blasts: THREE.InstancedMesh;
  private readonly scorch: THREE.InstancedMesh;
  /** Small signs above the heads of the cursed, frenzied and stunned. */
  private readonly marks: THREE.InstancedMesh;
  private readonly hexes: THREE.InstancedMesh;
  private readonly hover: THREE.Mesh;
  private readonly insets = { right: 0, bottom: 0 };

  private crowds: Crowd[] = [];
  private units: SpawnUnit[] = [];
  private from: Float32Array = new Float32Array(0);
  private to: Float32Array = new Float32Array(0);
  private fromTick = 0;
  private toTick = 0;
  private shots: Float32Array = new Float32Array(0);
  private flashes: Float32Array = new Float32Array(0);
  private diedAt = new Float64Array(0);
  private hitAt = new Float64Array(0);
  /** How bright each unit's latest hit flashes; small wounds barely show. */
  private hitSize = new Float64Array(0);
  private phase = new Float64Array(0);
  private pace = new Float64Array(0);
  private lastX = new Float64Array(0);
  private lastZ = new Float64Array(0);
  private arrived = 0;
  private interval = 50;
  private lastRender = performance.now();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    buildMap(this.scene, TEAM_COLORS);

    this.scene.add(new THREE.HemisphereLight(0xd8e8ff, 0x7c7350, 1.9));
    const sun = new THREE.DirectionalLight(0xffe2b0, 3.1);
    sun.position.set(-60, 75, 35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.05;
    Object.assign(sun.shadow.camera, { left: -78, right: 78, top: 68, bottom: -68, near: 10, far: 210 });
    this.scene.add(sun);

    const instanced = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => {
      const mesh = new THREE.InstancedMesh(g, m, n);
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      return mesh;
    };
    const glow = () => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.arrows = instanced(new THREE.BoxGeometry(0.05, 0.05, 0.95), new THREE.MeshBasicMaterial({ color: 0x4a3524 }), MAX_ARROWS);
    this.bolts = instanced(new THREE.IcosahedronGeometry(0.3, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false }), MAX_BLASTS);
    this.blasts = instanced(new THREE.IcosahedronGeometry(1, 2), glow(), MAX_BLASTS);
    this.scorch = instanced(new THREE.RingGeometry(0.72, 1, 28).rotateX(-Math.PI / 2), glow(), MAX_BLASTS);

    this.marks = instanced(new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial(), MAX_MARKS);

    const hexShape = new THREE.RingGeometry(HEX_RADIUS * 0.88, HEX_RADIUS * 0.94, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2);
    this.hexes = instanced(hexShape, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false }), COLS * ROWS * 2);
    const at = new THREE.Matrix4();
    for (let k = 0; k < COLS * ROWS * 2; k++) {
      const c = hexCentre(Math.floor(k / (COLS * ROWS)), k % COLS, Math.floor((k % (COLS * ROWS)) / COLS));
      this.hexes.setMatrixAt(k, at.makeTranslation(c.x, 0.05, -c.y));
    }
    this.hover = new THREE.Mesh(
      new THREE.CircleGeometry(HEX_RADIUS * 0.92, 6, Math.PI / 6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false }),
    );
    this.hover.visible = false;
    this.scene.add(this.hover, this.ring, this.targetRing);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, {
      maxPolarAngle: 1.3, minPolarAngle: 0.15, minDistance: 10, maxDistance: 150, enableDamping: true, screenSpacePanning: false,
      mouseButtons: { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE },
    });
    this.view(105);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** Looks at a point on the centre line from the player's side. */
  view(distance: number, z = 0): void {
    this.controls.target.set(0, 0, z);
    this.camera.position.set(0, distance * 0.76, z + distance * 0.65);
  }

  /** A low, wide look across the field for the title screen. */
  vista(): void {
    this.controls.target.set(-4, 0, 0);
    this.camera.position.set(-34, 13, 46);
  }

  /** Screen space covered by interface panels, so the battlefield stays centred in the rest. */
  setInsets(right: number, bottom: number): void {
    Object.assign(this.insets, { right, bottom });
    this.resize();
  }

  /** Replaces all troops; they stand idle until frames arrive. */
  show(placed: SpawnUnit[]): void {
    // Those who may yet be summoned have their places at the end, as in the simulation.
    const units = [...placed, ...reserves(placed, UNITS)];
    for (const c of this.crowds) { this.scene.remove(c.mesh); c.dispose(); }
    this.units = units;
    const n = units.length;
    this.selected = this.target = -1;
    this.from = this.to = new Float32Array(n * STRIDE);
    units.forEach((u, i) => this.to.set([u.x, u.y, 0, u.team ? -1 : 1, i < placed.length ? 1 : -1, 0, 0, UNITS[u.type].flying ? 1 : 0, 0], i * STRIDE));
    this.fromTick = this.toTick = 0;
    this.shots = this.flashes = new Float32Array(0);
    this.diedAt = new Float64Array(n);
    this.hitAt = new Float64Array(n).fill(-1e9);
    this.hitSize = new Float64Array(n);
    this.phase = Float64Array.from({ length: n }, () => Math.random() * 6);
    this.pace = new Float64Array(n);
    this.lastX = Float64Array.from(units, (u) => u.x);
    this.lastZ = Float64Array.from(units, (u) => -u.y);
    this.crowds = this.looks.flatMap((look, type) => {
      const ids = units.flatMap((u, i) => (u.type === type ? [i] : []));
      if (ids.length === 0) return [];
      const crowd = new Crowd(look, UNITS[type].windup / (UNITS[type].windup + UNITS[type].recovery), ids);
      this.scene.add(crowd.mesh);
      return [crowd];
    });
  }

  push(frame: Frame): void {
    if (frame.units.length !== this.to.length) return;
    const now = performance.now();
    for (let i = 0; i < this.units.length; i++) {
      const k = i * STRIDE + 4;
      if (frame.units[k] < this.to[k]) {
        this.hitAt[i] = now;
        this.hitSize[i] = Math.min(0.5, (this.to[k] - frame.units[k]) * 3);
      }
      if (frame.units[k] <= 0 && this.diedAt[i] === 0) this.diedAt[i] = now;
      else if (frame.units[k] > 0 && this.to[k] <= 0) {
        // Just summoned: appear on the spot instead of gliding there.
        this.diedAt[i] = 0;
        this.to.set(frame.units.subarray(k - 4, k), k - 4);
        this.lastX[i] = frame.units[k - 4];
        this.lastZ[i] = -frame.units[k - 3];
      }
    }
    const gap = now - this.arrived;
    if (gap < 300) this.interval = this.interval * 0.8 + gap * 0.2;
    this.from = this.to;
    this.fromTick = this.toTick;
    this.to = frame.units;
    this.toTick = frame.tick;
    this.shots = frame.shots;
    this.flashes = frame.flashes;
    this.arrived = now;
  }

  /** Colours the placement grid, or hides it with null. */
  setHexes(look: ((team: number, col: number, row: number) => HexLook) | null): void {
    this.hexes.count = look ? COLS * ROWS * 2 : 0;
    this.hover.visible = false;
    if (!look) return;
    const c = new THREE.Color();
    for (let k = 0; k < this.hexes.count; k++) {
      const cell = k % (COLS * ROWS);
      this.hexes.setColorAt(k, c.setHex(HEX_COLORS[look(Math.floor(k / (COLS * ROWS)), cell % COLS, Math.floor(cell / COLS))]));
    }
    this.hexes.instanceColor!.needsUpdate = true;
  }

  setHover(hex: { col: number; row: number } | null, good: boolean): void {
    this.hover.visible = hex !== null;
    if (!hex) return;
    const c = hexCentre(0, hex.col, hex.row);
    this.hover.position.set(c.x, 0.06, -c.y);
    (this.hover.material as THREE.MeshBasicMaterial).color.setHex(good ? 0xffe9a0 : 0xff5a3c);
  }

  private ndc(clientX: number, clientY: number): THREE.Vector2 {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2);
  }

  /** Battlefield coordinates under a screen position. */
  groundAt(clientX: number, clientY: number): { x: number; y: number } | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    return p && { x: p.x, y: -p.z };
  }

  /** The living unit nearest to a screen position, or -1. */
  pick(clientX: number, clientY: number): number {
    const at = this.ndc(clientX, clientY), p = new THREE.Vector3();
    let best = -1, bestD = 0.035;
    this.units.forEach((u, i) => {
      const k = i * STRIDE;
      if (this.to[k + 4] <= 0) return;
      p.set(this.to[k], this.looks[u.type].height / 2 + (this.looks[u.type].hover ?? 0) * this.to[k + 7], -this.to[k + 1]).project(this.camera);
      const d = Math.hypot((p.x - at.x) * this.camera.aspect, p.y - at.y);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  render(): void {
    const now = performance.now(), dt = Math.min(0.1, (now - this.lastRender) / 1000);
    this.lastRender = now;
    this.controls.update();
    const t = this.controls.target;
    t.set(THREE.MathUtils.clamp(t.x, -60, 60), 0, THREE.MathUtils.clamp(t.z, -50, 50));
    const blend = Math.min(1, (now - this.arrived) / Math.max(16, this.interval));
    this.drawTroops(now, dt, blend);
    this.drawShots(this.fromTick + (this.toTick - this.fromTick) * blend);
    this.mark(this.ring, this.selected);
    this.mark(this.targetRing, this.target);
    this.renderer.render(this.scene, this.camera);
  }

  private drawTroops(now: number, dt: number, blend: number): void {
    const { from, to } = this;
    const team = TEAM_COLORS.map((c) => new THREE.Color(c)), reasons = REASON_COLORS.map((c) => new THREE.Color(c));
    const mark = new THREE.Matrix4(), markColor = new THREE.Color();
    let marks = 0;
    for (const crowd of this.crowds) {
      const m = crowd.mesh.instanceMatrix.array, pose = crowd.pose.array, paint = crowd.paint.array;
      const { stride, height, hover = 0 } = this.looks[this.units[crowd.ids[0]].type];
      for (let slot = 0; slot < crowd.ids.length; slot++) {
        const i = crowd.ids[slot], k = i * STRIDE, o = slot * 16, q = slot * 4;
        const x = from[k] + (to[k] - from[k]) * blend;
        const z = -(from[k + 1] + (to[k + 1] - from[k + 1]) * blend);
        let fx = from[k + 2] + (to[k + 2] - from[k + 2]) * blend;
        let fz = -(from[k + 3] + (to[k + 3] - from[k + 3]) * blend);
        const l = Math.hypot(fx, fz) || 1;
        fx /= l; fz /= l;
        const dead = this.diedAt[i] > 0, age = dead ? (now - this.diedAt[i]) / 1000 : 0;
        const moved = Math.hypot(x - this.lastX[i], z - this.lastZ[i]);
        this.lastX[i] = x; this.lastZ[i] = z;
        const lift = hover * (from[k + 7] + (to[k + 7] - from[k + 7]) * blend) * (dead ? Math.max(0, 1 - (age * 2.2) ** 2) : 1);
        // Wings never rest; small ones beat faster.
        this.phase[i] += moved * stride + (lift > 0 && !dead ? (dt * 26) / height : 0);
        const hidden = to[k + 4] < 0;
        // Ignore the tiny shuffles of a packed crowd.
        const pace = dead || lift > 0 ? 0 : Math.min(1, Math.max(0, moved / Math.max(dt, 1e-3) - 0.35) / 1.6);
        this.pace[i] += (pace - this.pace[i]) * Math.min(1, dt * 9);

        const size = hidden ? 0 : 1;
        m[o] = fz * size; m[o + 1] = 0; m[o + 2] = -fx * size; m[o + 3] = 0;
        m[o + 4] = 0; m[o + 5] = size; m[o + 6] = 0; m[o + 7] = 0;
        m[o + 8] = fx * size; m[o + 9] = 0; m[o + 10] = fz * size; m[o + 11] = 0;
        m[o + 12] = x; m[o + 13] = lift - (age > CORPSE_SECONDS ? (age - CORPSE_SECONDS) * 0.6 : 0); m[o + 14] = z; m[o + 15] = 1;
        pose[q] = this.phase[i];
        pose[q + 1] = this.pace[i];
        const status = dead ? 0 : to[k + 8];
        if (status && marks < MAX_MARKS) {
          mark.makeRotationY(now / 250);
          mark.setPosition(x, lift + height + 0.35, z);
          this.marks.setMatrixAt(marks, mark);
          this.marks.setColorAt(marks++, markColor.setHex(status & STUNNED ? 0xffe14a : status & CURSED ? 0xc24be8 : status & FRENZIED ? 0xff4a26 : 0xffffff));
        }
        const swing = to[k + 6];
        pose[q + 2] = dead ? 0 : swing > from[k + 6] ? from[k + 6] + (swing - from[k + 6]) * blend : swing;
        pose[q + 3] = dead ? 1 - (1 - Math.min(1, age * 2.6)) ** 2 : 0;
        const c = this.colorByReason && !dead ? reasons[to[k + 5]] : team[this.units[i].team];
        paint[q] = c.r; paint[q + 1] = c.g; paint[q + 2] = c.b;
        paint[q + 3] = Math.max(0, this.hitSize[i] * (1 - (now - this.hitAt[i]) / 160));
      }
      crowd.mesh.instanceMatrix.needsUpdate = true;
      crowd.pose.needsUpdate = true;
      crowd.paint.needsUpdate = true;
    }
    this.marks.count = marks;
    this.marks.instanceMatrix.needsUpdate = true;
    if (this.marks.instanceColor) this.marks.instanceColor.needsUpdate = true;
  }

  private drawShots(tick: number): void {
    const o = new THREE.Object3D(), c = new THREE.Color();
    let arrows = 0, bolts = 0, blasts = 0;
    for (let k = 0; k < this.shots.length; k += SHOT_STRIDE) {
      const [x0, y0, x1, y1, start, end, type, blast, air] = this.shots.subarray(k, k + SHOT_STRIDE);
      const magic = MAGIC[type];
      const p = (tick - start) / (end - start);
      if (p < 0) continue;
      const dist = Math.hypot(x1 - x0, y1 - y0), arc = type === DRAGON ? 0 : magic ? 1.2 : dist * 0.16;
      const top = 1.6 + (this.looks[type].hover ?? 0), aim = air ? 4.6 : 0.9;
      const height = (q: number) => top + (aim - top) * q + arc * 4 * q * (1 - q);
      if (p <= 1) {
        const place = (q: number) => o.position.set(x0 + (x1 - x0) * q, height(q), -(y0 + (y1 - y0) * q));
        if (magic) {
          // A bright head with a fading tail.
          for (let g = 0; g < 4 && bolts < MAX_BLASTS; g++) {
            const q = p - (g * 0.45) / Math.max(1, dist);
            if (q < 0) break;
            place(q);
            o.scale.setScalar((1.15 - g * 0.24) * (type === DRAGON ? 1.8 : blast > 0 ? 1 : 0.5));
            o.updateMatrix();
            this.bolts.setMatrixAt(bolts, o.matrix);
            this.bolts.setColorAt(bolts++, c.setHex(magic[g === 0 ? 0 : 1]));
          }
        } else if (arrows < MAX_ARROWS) {
          place(Math.min(1, p + 0.02));
          const ahead = o.position.clone();
          place(p);
          o.lookAt(ahead);
          o.scale.setScalar(type === ARCHER ? 1 : type === STRIDER ? 0.5 : 0.8);
          o.updateMatrix();
          this.arrows.setMatrixAt(arrows++, o.matrix);
        }
      } else if (magic && blast > 0 && blasts < MAX_BLASTS) {
        const a = Math.min(1, (tick - end) / SHOT_LINGER), fade = (1 - a) ** 1.5;
        o.rotation.set(0, 0, 0);
        o.position.set(x1, air ? aim : 0.4, -y1);
        o.scale.setScalar(blast * (0.35 + 0.5 * Math.sqrt(a)));
        o.updateMatrix();
        this.blasts.setMatrixAt(blasts, o.matrix);
        this.blasts.setColorAt(blasts, c.setHex(magic[2]).multiplyScalar(fade * 2.4));
        o.position.y = air ? aim : 0.12;
        o.scale.setScalar(blast * Math.min(1, 0.4 + a * 1.4));
        o.updateMatrix();
        this.scorch.setMatrixAt(blasts, o.matrix);
        this.scorch.setColorAt(blasts++, c.setHex(magic[2]).multiplyScalar(fade * 4));
      }
    }
    // Heals and risen dead glow under those they touch; a crash throws up a ring of dust.
    let rings = blasts;
    for (let k = 0; k < this.flashes.length && rings < MAX_BLASTS; k += FLASH_STRIDE) {
      const [kind, x0, y0, x1, y1, at, size] = this.flashes.subarray(k, k + FLASH_STRIDE);
      const a = (tick - at) / 14;
      if (a < 0 || a > 1) continue;
      o.rotation.set(0, 0, 0);
      o.position.set(x1, 0.12, -y1);
      o.scale.setScalar(kind === 2 ? size * (0.4 + 0.8 * Math.sqrt(a)) : (size + 0.45) * (1.2 - 0.4 * a));
      o.updateMatrix();
      this.scorch.setMatrixAt(rings, o.matrix);
      this.scorch.setColorAt(rings++, c.setHex(FLASH_COLORS[kind]).multiplyScalar((1 - a) * 2.5));
      if (kind === 2) continue;
      // A mote travels from the caster to the one it helps.
      const q = Math.min(1, a * 2.5);
      if (q < 1 && bolts < MAX_BLASTS) {
        o.position.set(x0 + (x1 - x0) * q, 1.7 - q * 0.6 + Math.sin(q * Math.PI) * 0.8, -(y0 + (y1 - y0) * q));
        o.scale.setScalar(0.45);
        o.updateMatrix();
        this.bolts.setMatrixAt(bolts, o.matrix);
        this.bolts.setColorAt(bolts++, c.setHex(kind === 0 ? 0xa8ffb8 : 0x6cff9a));
      }
    }
    for (const [mesh, n] of [[this.arrows, arrows], [this.bolts, bolts], [this.blasts, blasts], [this.scorch, rings]] as const) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private mark(ring: THREE.Mesh, i: number): void {
    ring.visible = i >= 0 && this.to[i * STRIDE + 4] > 0;
    if (!ring.visible) return;
    ring.position.set(this.lastX[i], 0.08, this.lastZ[i]);
    ring.scale.setScalar(UNITS[this.units[i].type].radius + 0.25);
  }

  private resize(): void {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.setViewOffset(innerWidth, innerHeight, this.insets.right / 2, this.insets.bottom / 2, innerWidth, innerHeight);
    this.camera.updateProjectionMatrix();
  }
}

function marker(color: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.1, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }),
  );
  m.renderOrder = 5;
  m.visible = false;
  return m;
}
