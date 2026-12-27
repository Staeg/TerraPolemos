import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Which limb a vertex belongs to; the shader swings limbs around their pivots. */
const Part = { Body: 0, StrideA: 1, StrideB: 2, OffArm: 3, Weapon: 4, WingL: 5, WingR: 6 } as const;
type V3 = [number, number, number];
interface Piece { color: number; at: V3; rot?: V3; scale?: V3; tint?: number; part?: number; pivot?: V3 }

/** Assembles low-poly models from simple shapes. Models face +Z with their feet at y = 0. */
class Builder {
  private readonly pieces: THREE.BufferGeometry[] = [];

  add(shape: THREE.BufferGeometry, p: Piece): this {
    const g = shape.index ? shape.toNonIndexed() : shape.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(...p.at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]))),
      new THREE.Vector3(...(p.scale ?? [1, 1, 1])),
    ));
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    g.computeVertexNormals();
    const n = g.attributes.position.count;
    const c = new THREE.Color(p.color);
    const fill = (size: number, v: number[]) => {
      const a = new Float32Array(n * size);
      for (let i = 0; i < n; i++) a.set(v, i * size);
      return new THREE.BufferAttribute(a, size);
    };
    g.setAttribute('aColor', fill(3, [c.r, c.g, c.b]));
    // x: limb, y: how much of the team colour shows.
    g.setAttribute('aPart', fill(2, [p.part ?? 0, p.tint ?? 0]));
    g.setAttribute('aPivot', fill(3, p.pivot ?? [0, 0, 0]));
    this.pieces.push(g);
    return this;
  }

  build(): THREE.BufferGeometry {
    return mergeGeometries(this.pieces);
  }
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const ball = (r: number, detail = 1) => new THREE.IcosahedronGeometry(r, detail);
const tube = (top: number, bottom: number, h: number, sides = 6) => new THREE.CylinderGeometry(top, bottom, h, sides);
const cone = (r: number, h: number, sides = 6) => new THREE.ConeGeometry(r, h, sides);

const SKIN = 0xd9a577, STEEL = 0xb4bdc6, DARK = 0x3a3431, LEATHER = 0x6d4a30, WOOD = 0x7b5634, WHITE = 0xffffff;

function legs(b: Builder, color: number, hip: number, gap: number, w: number): void {
  for (const s of [-1, 1]) {
    const o = { part: s < 0 ? Part.StrideA : Part.StrideB, pivot: [s * gap, hip, 0] as V3 };
    b.add(box(w, hip, w * 1.1), { color, at: [s * gap, hip / 2, 0], ...o });
    b.add(box(w * 1.1, w * 0.7, w * 1.8), { color: DARK, at: [s * gap, w * 0.35, w * 0.35], ...o });
  }
}

function soldier(): THREE.BufferGeometry {
  const b = new Builder();
  const arm = { part: Part.Weapon, pivot: [0.32, 1.28, 0] as V3 }, off = { part: Part.OffArm, pivot: [-0.32, 1.28, 0] as V3 };
  legs(b, 0x4c4a52, 0.68, 0.13, 0.17);
  b.add(box(0.5, 0.62, 0.32), { color: WHITE, tint: 1, at: [0, 0.98, 0] });
  b.add(box(0.54, 0.28, 0.36), { color: STEEL, at: [0, 1.18, 0] });
  b.add(box(0.53, 0.08, 0.35), { color: LEATHER, at: [0, 0.76, 0] });
  b.add(ball(0.19), { color: SKIN, at: [0, 1.5, 0.02] });
  b.add(tube(0.12, 0.23, 0.24, 8), { color: STEEL, at: [0, 1.63, 0] });
  b.add(box(0.06, 0.16, 0.36), { color: WHITE, tint: 1, at: [0, 1.78, 0] });
  for (const s of [-1, 1]) b.add(ball(0.15, 0), { color: STEEL, at: [s * 0.32, 1.28, 0], ...(s > 0 ? arm : off) });
  b.add(box(0.13, 0.46, 0.14), { color: WHITE, tint: 0.8, at: [0.35, 1.06, 0.04], ...arm });
  b.add(box(0.05, 0.05, 0.24), { color: LEATHER, at: [0.35, 0.86, 0.14], ...arm });
  b.add(box(0.24, 0.05, 0.05), { color: 0xc8a24a, at: [0.35, 0.86, 0.26], ...arm });
  b.add(box(0.09, 0.03, 0.78), { color: 0xdfe6ec, at: [0.35, 0.86, 0.66], ...arm });
  b.add(box(0.12, 0.42, 0.14), { color: WHITE, tint: 0.8, at: [-0.36, 1.06, 0.1], ...off });
  b.add(tube(0.36, 0.36, 0.07, 8), { color: WHITE, tint: 1, at: [-0.4, 1.0, 0.24], rot: [Math.PI / 2, 0, 0], ...off });
  b.add(tube(0.4, 0.4, 0.04, 8), { color: STEEL, at: [-0.4, 1.0, 0.22], rot: [Math.PI / 2, 0, 0], ...off });
  b.add(ball(0.1, 0), { color: STEEL, at: [-0.4, 1.0, 0.29], ...off });
  return b.build();
}

function archer(): THREE.BufferGeometry {
  const b = new Builder();
  const aim = { part: Part.Weapon, pivot: [0, 1.25, 0] as V3 };
  legs(b, 0x5a4632, 0.7, 0.11, 0.14);
  b.add(box(0.4, 0.62, 0.26), { color: 0x7a6a45, at: [0, 0.98, 0] });
  b.add(box(0.42, 0.08, 0.28), { color: DARK, at: [0, 0.78, 0] });
  b.add(cone(0.38, 1.0, 7), { color: WHITE, tint: 1, at: [0, 1.0, -0.14], scale: [1, 1, 0.6] });
  b.add(ball(0.17), { color: SKIN, at: [0, 1.46, 0.04] });
  b.add(cone(0.24, 0.42, 7), { color: WHITE, tint: 1, at: [0, 1.58, -0.04], rot: [-0.25, 0, 0] });
  b.add(tube(0.08, 0.07, 0.5), { color: LEATHER, at: [0.14, 1.2, -0.28], rot: [0, 0, -0.35] });
  b.add(box(0.1, 0.12, 0.05), { color: 0xe9e2cf, at: [0.24, 1.48, -0.28], rot: [0, 0, -0.35] });
  b.add(box(0.1, 0.5, 0.1), { color: 0x7a6a45, at: [-0.24, 1.02, 0.12], rot: [-0.4, 0, 0], ...aim });
  b.add(box(0.1, 0.4, 0.1), { color: 0x7a6a45, at: [0.24, 1.05, 0.02], ...aim });
  b.add(new THREE.TorusGeometry(0.52, 0.028, 4, 9, Math.PI * 0.9), { color: WOOD, at: [-0.24, 0.8, 0.02], rot: [Math.PI * 0.55, Math.PI / 2, 0], ...aim });
  return b.build();
}

function wizard(): THREE.BufferGeometry {
  const b = new Builder();
  const staff = { part: Part.Weapon, pivot: [0.26, 1.22, 0] as V3 }, off = { part: Part.OffArm, pivot: [-0.26, 1.22, 0] as V3 };
  b.add(cone(0.46, 1.4, 8), { color: WHITE, tint: 1, at: [0, 0.7, 0] });
  b.add(tube(0.47, 0.48, 0.1, 8), { color: 0xe2c25c, at: [0, 0.07, 0] });
  b.add(tube(0.27, 0.29, 0.08, 8), { color: 0xe2c25c, at: [0, 0.72, 0] });
  b.add(ball(0.17), { color: SKIN, at: [0, 1.42, 0.03] });
  b.add(cone(0.16, 0.42, 5), { color: 0xeeeae2, at: [0, 1.2, 0.17], rot: [Math.PI - 0.15, 0, 0] });
  b.add(tube(0.36, 0.38, 0.05, 9), { color: WHITE, tint: 0.85, at: [0, 1.54, 0] });
  b.add(cone(0.22, 0.62, 7), { color: WHITE, tint: 0.85, at: [0, 1.86, -0.05], rot: [-0.18, 0, 0.08] });
  b.add(cone(0.13, 0.5, 5), { color: WHITE, tint: 0.9, at: [-0.32, 1.04, 0.08], ...off });
  b.add(cone(0.13, 0.5, 5), { color: WHITE, tint: 0.9, at: [0.32, 1.04, 0.1], ...staff });
  b.add(tube(0.03, 0.04, 1.8, 5), { color: WOOD, at: [0.38, 0.95, 0.24], ...staff });
  b.add(ball(0.13, 0), { color: 0x9ff3ff, at: [0.38, 1.92, 0.24], ...staff });
  return b.build();
}

function troll(): THREE.BufferGeometry {
  const b = new Builder();
  const HIDE = 0x6f8a5c, BELLY = 0x9aa877, TUSK = 0xefe6cc;
  const club = { part: Part.Weapon, pivot: [0.95, 2.55, 0.1] as V3 }, off = { part: Part.OffArm, pivot: [-0.95, 2.55, 0.1] as V3 };
  for (const s of [-1, 1]) {
    const o = { part: s < 0 ? Part.StrideA : Part.StrideB, pivot: [s * 0.42, 1.15, 0] as V3 };
    b.add(tube(0.34, 0.28, 1.1, 7), { color: HIDE, at: [s * 0.42, 0.62, 0], ...o });
    b.add(box(0.5, 0.24, 0.74), { color: 0x5c744c, at: [s * 0.42, 0.12, 0.14], ...o });
  }
  b.add(ball(0.92, 1), { color: HIDE, at: [0, 1.95, 0], scale: [1, 1.05, 0.85] });
  b.add(ball(0.72, 1), { color: BELLY, at: [0, 1.72, 0.26], scale: [1, 1, 0.8] });
  b.add(tube(0.78, 0.7, 0.5, 8), { color: WHITE, tint: 1, at: [0, 1.18, 0] });
  b.add(box(0.5, 0.75, 0.1), { color: WHITE, tint: 1, at: [0, 0.92, 0.66] });
  b.add(tube(0.8, 0.8, 0.14, 8), { color: LEATHER, at: [0, 1.42, 0] });
  b.add(ball(0.46, 1), { color: HIDE, at: [0, 2.95, 0.42], scale: [1, 0.95, 1] });
  b.add(box(0.62, 0.22, 0.4), { color: 0x5c744c, at: [0, 2.72, 0.66] });
  b.add(cone(0.13, 0.4, 5), { color: 0x5c744c, at: [0, 2.95, 0.92], rot: [2.2, 0, 0] });
  for (const s of [-1, 1]) {
    b.add(cone(0.07, 0.3, 4), { color: TUSK, at: [s * 0.22, 2.92, 0.84] });
    b.add(cone(0.12, 0.5, 4), { color: HIDE, at: [s * 0.54, 3.05, 0.3], rot: [0, 0, s * -1.2] });
    b.add(ball(0.06, 0), { color: 0xffd84a, at: [s * 0.18, 3.08, 0.81] });
    const o = s > 0 ? club : off;
    b.add(ball(0.42, 1), { color: HIDE, at: [s * 0.98, 2.5, 0.05], ...o });
    b.add(tube(0.27, 0.2, 0.9, 7), { color: HIDE, at: [s * 1.12, 1.95, 0.12], rot: [-0.15, 0, s * 0.12], ...o });
    b.add(tube(0.22, 0.27, 0.75, 7), { color: 0x7d9868, at: [s * 1.15, 1.3, 0.35], rot: [-0.5, 0, 0], ...o });
  }
  b.add(tube(0.5, 0.42, 0.24, 6), { color: WHITE, tint: 1, at: [-1.02, 2.72, 0.05], rot: [0, 0, 0.5], ...off });
  b.add(tube(0.3, 0.12, 1.9, 7), { color: WOOD, at: [1.15, 1.05, 1.25], rot: [1.45, 0, 0], ...club });
  for (const a of [0, 1.6, 3.1, 4.7]) {
    b.add(cone(0.08, 0.26, 4), { color: STEEL, at: [1.15 + Math.cos(a) * 0.32, 1.12 + Math.sin(a) * 0.32, 1.9], rot: [0, 0, a - Math.PI / 2], ...club });
  }
  return b.build();
}

function rider(): THREE.BufferGeometry {
  const b = new Builder();
  const FUR = 0x6b6660, PALE = 0x98918a, GOBLIN = 0x8fae52;
  const spear = { part: Part.Weapon, pivot: [0.26, 1.72, -0.1] as V3 };
  for (const [sx, z, part] of [[-1, 0.52, 1], [1, 0.52, 2], [-1, -0.52, 2], [1, -0.52, 1]] as const) {
    const o = { part, pivot: [sx * 0.2, 0.78, z] as V3 };
    b.add(tube(0.12, 0.07, 0.72, 5), { color: FUR, at: [sx * 0.2, 0.42, z], ...o });
    b.add(box(0.15, 0.09, 0.22), { color: DARK, at: [sx * 0.2, 0.05, z + 0.05], ...o });
  }
  b.add(ball(0.42, 1), { color: FUR, at: [0, 0.92, 0.32], scale: [0.85, 0.95, 1.1] });
  b.add(ball(0.36, 1), { color: FUR, at: [0, 0.88, -0.38], scale: [0.8, 0.9, 1.2] });
  b.add(ball(0.27, 1), { color: PALE, at: [0, 1.2, 0.86], scale: [0.9, 0.9, 1.05] });
  b.add(box(0.2, 0.17, 0.36), { color: FUR, at: [0, 1.12, 1.16] });
  b.add(box(0.1, 0.07, 0.06), { color: DARK, at: [0, 1.18, 1.35] });
  for (const s of [-1, 1]) {
    b.add(cone(0.09, 0.26, 4), { color: FUR, at: [s * 0.15, 1.5, 0.78] });
    b.add(ball(0.035, 0), { color: 0xffd84a, at: [s * 0.13, 1.27, 1.06] });
  }
  b.add(cone(0.14, 0.7, 5), { color: PALE, at: [0, 0.98, -1.02], rot: [-1.9, 0, 0] });
  b.add(box(0.62, 0.1, 0.6), { color: WHITE, tint: 1, at: [0, 1.24, -0.1] });
  b.add(box(0.06, 0.42, 0.44), { color: WHITE, tint: 1, at: [0.34, 1.04, -0.1] });
  b.add(box(0.06, 0.42, 0.44), { color: WHITE, tint: 1, at: [-0.34, 1.04, -0.1] });
  b.add(box(0.34, 0.5, 0.26), { color: WHITE, tint: 1, at: [0, 1.52, -0.12] });
  b.add(ball(0.18, 1), { color: GOBLIN, at: [0, 1.92, -0.06] });
  for (const s of [-1, 1]) b.add(cone(0.06, 0.32, 4), { color: GOBLIN, at: [s * 0.27, 1.95, -0.08], rot: [0, 0, s * -1.4] });
  b.add(cone(0.17, 0.24, 6), { color: LEATHER, at: [0, 2.1, -0.08] });
  b.add(box(0.1, 0.36, 0.1), { color: GOBLIN, at: [0.28, 1.56, 0], rot: [-0.5, 0, 0], ...spear });
  b.add(box(0.1, 0.34, 0.1), { color: GOBLIN, at: [-0.24, 1.52, 0.06], rot: [-0.8, 0, 0] });
  b.add(tube(0.025, 0.025, 1.9, 5), { color: WOOD, at: [0.3, 1.44, 0.5], rot: [1.4, 0, 0], ...spear });
  b.add(cone(0.07, 0.28, 4), { color: STEEL, at: [0.3, 1.28, 1.56], rot: [1.74, 0, 0], ...spear });
  return b.build();
}

const ROBE_TRIM = 0xe2c25c, BONE = 0xe4dfcc;

/** The body shared by those in robes: skirt, belt, sleeves and head. `robe` is mixed with the team colour by `tint`. */
function robed(b: Builder, robe: number, tint: number, trim: number): { staff: Partial<Piece>; off: Partial<Piece> } {
  const staff = { part: Part.Weapon, pivot: [0.26, 1.22, 0] as V3 }, off = { part: Part.OffArm, pivot: [-0.26, 1.22, 0] as V3 };
  b.add(cone(0.46, 1.4, 8), { color: robe, tint, at: [0, 0.7, 0] });
  b.add(tube(0.47, 0.48, 0.1, 8), { color: trim, at: [0, 0.07, 0] });
  b.add(tube(0.27, 0.29, 0.08, 8), { color: trim, at: [0, 0.72, 0] });
  b.add(cone(0.13, 0.5, 5), { color: robe, tint, at: [-0.32, 1.04, 0.08], ...off });
  b.add(cone(0.13, 0.5, 5), { color: robe, tint, at: [0.32, 1.04, 0.1], ...staff });
  return { staff, off };
}

function necromancer(): THREE.BufferGeometry {
  const b = new Builder(), DUSK = 0x3b3346;
  const { staff } = robed(b, DUSK, 0, 0x74d68a);
  b.add(ball(0.17), { color: 0xb9c7a8, at: [0, 1.42, 0.05] });
  b.add(cone(0.3, 0.56, 7), { color: DUSK, at: [0, 1.56, -0.05], rot: [-0.3, 0, 0] });
  b.add(tube(0.3, 0.4, 0.18, 7), { color: WHITE, tint: 1, at: [0, 1.22, 0] });
  b.add(box(0.2, 0.62, 0.05), { color: WHITE, tint: 1, at: [0, 0.62, 0.3], rot: [-0.28, 0, 0] });
  b.add(tube(0.03, 0.04, 1.7, 5), { color: 0x4a3a30, at: [0.38, 0.92, 0.24], ...staff });
  b.add(ball(0.15, 1), { color: BONE, at: [0.38, 1.86, 0.26], ...staff });
  b.add(box(0.14, 0.08, 0.12), { color: BONE, at: [0.38, 1.74, 0.32], ...staff });
  for (const x of [-0.05, 0.05]) b.add(ball(0.04, 0), { color: 0x6cff9a, at: [0.38 + x, 1.88, 0.39], ...staff });
  return b.build();
}

function priest(): THREE.BufferGeometry {
  const b = new Builder(), LINEN = 0xf2ead8;
  const { staff } = robed(b, LINEN, 0, ROBE_TRIM);
  b.add(ball(0.17), { color: SKIN, at: [0, 1.42, 0.03] });
  b.add(tube(0.19, 0.2, 0.1, 8), { color: 0x6d4a30, at: [0, 1.5, 0] });
  b.add(tube(0.12, 0.2, 0.3, 4), { color: WHITE, tint: 1, at: [0, 1.7, 0] });
  b.add(tube(0.26, 0.36, 0.14, 8), { color: WHITE, tint: 1, at: [0, 1.22, 0] });
  for (const x of [-0.11, 0.11]) b.add(box(0.11, 0.85, 0.05), { color: WHITE, tint: 1, at: [x, 0.76, 0.25], rot: [-0.3, 0, 0] });
  b.add(tube(0.03, 0.035, 1.8, 5), { color: ROBE_TRIM, at: [0.38, 0.95, 0.24], ...staff });
  b.add(new THREE.TorusGeometry(0.17, 0.035, 4, 10), { color: ROBE_TRIM, at: [0.38, 1.98, 0.24], ...staff });
  b.add(ball(0.09, 0), { color: 0xfff3b0, at: [0.38, 1.98, 0.24], ...staff });
  return b.build();
}

function witch(): THREE.BufferGeometry {
  const b = new Builder(), PLUM = 0x4b2c56;
  const { staff } = robed(b, PLUM, 0, 0x8fbf5a);
  b.add(ball(0.17), { color: 0xa8c48a, at: [0, 1.42, 0.03] });
  b.add(cone(0.05, 0.2, 4), { color: 0xa8c48a, at: [0, 1.4, 0.24], rot: [1.75, 0, 0] });
  for (const s of [-1, 1]) b.add(cone(0.1, 0.5, 4), { color: 0x8a5a2e, at: [s * 0.15, 1.27, -0.05], rot: [Math.PI, 0, s * 0.2] });
  b.add(tube(0.4, 0.42, 0.04, 9), { color: PLUM, at: [0, 1.54, 0] });
  b.add(tube(0.23, 0.24, 0.1, 8), { color: WHITE, tint: 1, at: [0, 1.6, 0] });
  b.add(cone(0.21, 0.4, 7), { color: PLUM, at: [0, 1.8, -0.02] });
  b.add(cone(0.1, 0.36, 6), { color: PLUM, at: [0.05, 2.05, -0.12], rot: [-0.8, 0, -0.3] });
  b.add(tube(0.3, 0.4, 0.18, 7), { color: WHITE, tint: 1, at: [0, 1.2, 0] });
  b.add(tube(0.025, 0.035, 0.6, 5), { color: WOOD, at: [0.36, 0.98, 0.38], rot: [1.1, 0, 0], ...staff });
  b.add(ball(0.08, 0), { color: 0xd58bff, at: [0.36, 1.12, 0.68], ...staff });
  return b.build();
}

function berserker(): THREE.BufferGeometry {
  const b = new Builder(), TAN = 0xcf9468, HAIR = 0xb8481f;
  const arm = { part: Part.Weapon, pivot: [0.36, 1.32, 0] as V3 }, off = { part: Part.OffArm, pivot: [-0.36, 1.32, 0] as V3 };
  legs(b, 0x5b4634, 0.68, 0.15, 0.19);
  b.add(box(0.56, 0.58, 0.34), { color: TAN, at: [0, 1.02, 0] });
  b.add(box(0.5, 0.26, 0.38), { color: WHITE, tint: 1, at: [0, 0.76, 0] });
  b.add(box(0.12, 0.66, 0.37), { color: LEATHER, at: [0, 1.02, 0], rot: [0, 0, 0.75] });
  b.add(tube(0.3, 0.42, 0.2, 7), { color: 0x7a6450, at: [0, 1.32, -0.05] });
  b.add(ball(0.19), { color: TAN, at: [0, 1.54, 0.05] });
  b.add(cone(0.17, 0.4, 5), { color: HAIR, at: [0, 1.34, 0.2], rot: [Math.PI - 0.2, 0, 0] });
  b.add(ball(0.21, 0), { color: HAIR, at: [0, 1.61, -0.06], scale: [1, 0.9, 1] });
  b.add(box(0.36, 0.06, 0.06), { color: WHITE, tint: 1, at: [0, 1.58, 0.21] });
  for (const s of [-1, 1]) {
    const o = s > 0 ? arm : off, x = s * 0.4;
    b.add(box(0.17, 0.52, 0.18), { color: TAN, at: [x, 1.08, 0.04], ...o });
    b.add(tube(0.03, 0.03, 0.8, 5), { color: WOOD, at: [x, 0.86, 0.4], rot: [Math.PI / 2, 0, 0], ...o });
    b.add(box(0.05, 0.4, 0.26), { color: STEEL, at: [x, 0.96, 0.72], ...o });
  }
  return b.build();
}

function strider(): THREE.BufferGeometry {
  const b = new Builder(), GREY = 0x55606a;
  const arm = { part: Part.Weapon, pivot: [0.27, 1.32, 0] as V3 }, off = { part: Part.OffArm, pivot: [-0.27, 1.32, 0] as V3 };
  legs(b, 0x3d444c, 0.8, 0.11, 0.13);
  b.add(box(0.38, 0.6, 0.24), { color: GREY, at: [0, 1.08, 0] });
  b.add(cone(0.36, 1.1, 6), { color: WHITE, tint: 1, at: [0.05, 1.02, -0.18], scale: [1, 1, 0.45] });
  b.add(tube(0.18, 0.24, 0.14, 7), { color: WHITE, tint: 1, at: [0, 1.4, 0] });
  b.add(ball(0.16), { color: SKIN, at: [0, 1.56, 0.03] });
  b.add(cone(0.2, 0.2, 7), { color: GREY, at: [0, 1.7, 0] });
  b.add(tube(0.36, 0.36, 0.035, 9), { color: GREY, at: [0, 1.62, 0] });
  b.add(cone(0.05, 0.42, 4), { color: WHITE, tint: 1, at: [-0.18, 1.8, -0.1], rot: [-0.9, 0, 0.3] });
  for (const s of [-1, 1]) b.add(box(0.1, 0.46, 0.11), { color: GREY, at: [s * 0.28, 1.1, 0.05], ...(s > 0 ? arm : off) });
  b.add(box(0.16, 0.12, 0.05), { color: ROBE_TRIM, at: [0.28, 0.9, 0.2], ...arm });
  b.add(box(0.035, 0.035, 1.15), { color: 0xeaf1f6, at: [0.28, 0.9, 0.8], ...arm });
  b.add(box(0.05, 0.03, 0.34), { color: STEEL, at: [-0.28, 0.9, 0.24], ...off });
  for (const y of [0.95, 1.08, 1.21]) b.add(box(0.05, 0.03, 0.14), { color: STEEL, at: [0.02, y, 0.14], rot: [0, 0.6, 0] });
  return b.build();
}

/** A pair of membrane wings built from flat panels, hinged at the shoulders. */
function wings(b: Builder, color: number, bone: number, at: V3, span: number, depth: number, tint = 0): void {
  for (const s of [-1, 1]) {
    const o = { part: s < 0 ? Part.WingL : Part.WingR, pivot: [s * at[0], at[1], at[2]] as V3 };
    b.add(box(span, 0.05 * depth, 0.09 * depth), { color: bone, at: [s * (at[0] + span / 2), at[1], at[2] + depth * 0.3], ...o });
    for (const [x, w, d] of [[0.2, 0.42, 1], [0.55, 0.36, 0.8], [0.85, 0.3, 0.5]]) {
      b.add(box(span * w, 0.025, depth * d), { color, tint, at: [s * (at[0] + span * x), at[1], at[2] + depth * (0.3 - d / 2)], rot: [0, s * 0.12, 0], ...o });
    }
  }
}

function dragon(): THREE.BufferGeometry {
  const b = new Builder(), SCALE = 0x9c3b2c, BELLY = 0xe0b46a, HORN = 0xefe6cc;
  b.add(ball(0.85, 1), { color: SCALE, at: [0, 1.3, 0], scale: [0.85, 0.85, 1.6] });
  b.add(ball(0.7, 1), { color: BELLY, at: [0, 1.12, 0.12], scale: [0.8, 0.8, 1.6] });
  for (let k = 0; k < 4; k++) b.add(ball(0.42 - k * 0.04, 1), { color: SCALE, at: [0, 1.6 + k * 0.24, 1.25 + k * 0.32] });
  b.add(box(0.56, 0.46, 0.66), { color: SCALE, at: [0, 2.5, 2.5] });
  b.add(box(0.42, 0.22, 0.62), { color: SCALE, at: [0, 2.48, 3.02] });
  b.add(box(0.38, 0.12, 0.56), { color: BELLY, at: [0, 2.26, 2.95], rot: [0.25, 0, 0] });
  for (const s of [-1, 1]) {
    b.add(cone(0.1, 0.7, 5), { color: HORN, at: [s * 0.22, 2.85, 2.15], rot: [-1.1, 0, 0] });
    b.add(ball(0.07, 0), { color: 0xffe14a, at: [s * 0.29, 2.6, 2.72] });
    for (const z of [0.7, -0.8]) {
      b.add(tube(0.2, 0.12, 0.8, 6), { color: SCALE, at: [s * 0.55, 0.7, z], rot: [0.5, 0, 0] });
      b.add(box(0.26, 0.12, 0.4), { color: DARK, at: [s * 0.55, 0.32, z - 0.12] });
    }
  }
  for (let k = 0; k < 5; k++) b.add(ball(0.42 - k * 0.075, 0), { color: SCALE, at: [0, 1.25 - k * 0.07, -1.45 - k * 0.5] });
  b.add(cone(0.24, 0.6, 4), { color: HORN, at: [0, 0.92, -3.95], rot: [-Math.PI / 2, 0, 0] });
  for (let k = 0; k < 6; k++) b.add(cone(0.12, 0.36, 4), { color: HORN, at: [0, 2.05 - Math.abs(k - 2) * 0.1, 0.9 - k * 0.45] });
  b.add(box(1.36, 0.14, 0.7), { color: WHITE, tint: 1, at: [0, 1.95, 0] });
  for (const s of [-1, 1]) b.add(box(0.1, 0.8, 0.7), { color: WHITE, tint: 1, at: [s * 0.74, 1.55, 0] });
  wings(b, WHITE, SCALE, [0.6, 1.85, 0.2], 3.4, 1.9, 0.85);
  return b.build();
}

function imp(): THREE.BufferGeometry {
  const b = new Builder(), HIDE = 0xb0413a;
  const arm = { part: Part.Weapon, pivot: [0.18, 0.95, 0] as V3 };
  b.add(ball(0.24, 1), { color: HIDE, at: [0, 0.78, 0], scale: [0.9, 1.15, 0.8] });
  b.add(tube(0.2, 0.22, 0.2, 6), { color: WHITE, tint: 1, at: [0, 0.6, 0] });
  b.add(ball(0.22, 1), { color: HIDE, at: [0, 1.16, 0.06] });
  for (const s of [-1, 1]) {
    b.add(cone(0.05, 0.26, 4), { color: DARK, at: [s * 0.12, 1.4, 0.04], rot: [0, 0, s * -0.35] });
    b.add(cone(0.06, 0.24, 4), { color: HIDE, at: [s * 0.27, 1.18, 0], rot: [0, 0, s * -1.4] });
    b.add(ball(0.04, 0), { color: 0xffe14a, at: [s * 0.09, 1.2, 0.25] });
    b.add(box(0.08, 0.34, 0.08), { color: HIDE, at: [s * 0.1, 0.36, -0.08], rot: [0.5, 0, 0] });
  }
  b.add(box(0.07, 0.3, 0.07), { color: HIDE, at: [-0.24, 0.8, 0.1], rot: [-0.7, 0, 0] });
  b.add(box(0.07, 0.3, 0.07), { color: HIDE, at: [0.24, 0.8, 0.1], rot: [-0.7, 0, 0], ...arm });
  b.add(tube(0.018, 0.018, 0.9, 4), { color: DARK, at: [0.25, 0.72, 0.4], rot: [1.45, 0, 0], ...arm });
  for (const x of [-0.06, 0, 0.06]) b.add(cone(0.022, 0.18, 4), { color: STEEL, at: [0.25 + x, 0.66, 0.92], rot: [1.5, 0, 0], ...arm });
  b.add(tube(0.02, 0.03, 0.5, 4), { color: HIDE, at: [0, 0.5, -0.36], rot: [1, 0, 0] });
  wings(b, WHITE, HIDE, [0.12, 0.98, -0.15], 0.72, 0.5, 0.9);
  return b.build();
}

function gargoyle(): THREE.BufferGeometry {
  const b = new Builder(), STONE = 0x8b9099, DEEP = 0x676c76;
  const arm = { part: Part.Weapon, pivot: [0.4, 1.4, 0.05] as V3 }, off = { part: Part.OffArm, pivot: [-0.4, 1.4, 0.05] as V3 };
  b.add(box(0.72, 0.7, 0.5), { color: STONE, at: [0, 1.2, 0] });
  b.add(box(0.56, 0.3, 0.44), { color: DEEP, at: [0, 0.8, 0] });
  b.add(box(0.5, 0.42, 0.1), { color: WHITE, tint: 1, at: [0, 0.72, 0.25] });
  b.add(box(0.76, 0.14, 0.54), { color: WHITE, tint: 1, at: [0, 1.42, 0] });
  b.add(box(0.36, 0.34, 0.36), { color: STONE, at: [0, 1.72, 0.14] });
  b.add(box(0.3, 0.12, 0.2), { color: DEEP, at: [0, 1.62, 0.36] });
  for (const s of [-1, 1]) {
    b.add(cone(0.08, 0.34, 4), { color: DEEP, at: [s * 0.18, 1.98, 0.08], rot: [0, 0, s * -0.4] });
    b.add(ball(0.045, 0), { color: 0x8fe8ff, at: [s * 0.1, 1.76, 0.33] });
    b.add(box(0.24, 0.6, 0.26), { color: STONE, at: [s * 0.22, 0.4, -0.08], rot: [0.35, 0, 0] });
    b.add(box(0.28, 0.14, 0.4), { color: DEEP, at: [s * 0.22, 0.1, -0.1] });
    const o = s > 0 ? arm : off;
    b.add(box(0.22, 0.6, 0.24), { color: STONE, at: [s * 0.5, 1.12, 0.12], rot: [-0.4, 0, 0], ...o });
    for (const x of [-0.07, 0, 0.07]) b.add(cone(0.04, 0.24, 4), { color: DARK, at: [s * 0.5 + x, 0.82, 0.34], rot: [2.5, 0, 0], ...o });
  }
  wings(b, DEEP, STONE, [0.3, 1.42, -0.25], 1.4, 0.95);
  return b.build();
}

function titan(): THREE.BufferGeometry {
  const b = new Builder(), ROCK = 0x8d8272, PALE = 0xa89c88, GLOW = 0xffd27a;
  const arm = { part: Part.Weapon, pivot: [1.35, 3.6, 0.1] as V3 }, off = { part: Part.OffArm, pivot: [-1.35, 3.6, 0.1] as V3 };
  for (const s of [-1, 1]) {
    const o = { part: s < 0 ? Part.StrideA : Part.StrideB, pivot: [s * 0.55, 1.6, 0] as V3 };
    b.add(box(0.72, 1.3, 0.78), { color: ROCK, at: [s * 0.55, 0.95, 0], ...o });
    b.add(box(0.86, 0.36, 1.1), { color: PALE, at: [s * 0.55, 0.18, 0.12], ...o });
  }
  b.add(box(1.7, 0.7, 1.05), { color: ROCK, at: [0, 1.8, 0] });
  b.add(box(1.8, 0.9, 0.16), { color: WHITE, tint: 1, at: [0, 1.6, 0.56] });
  b.add(box(2.2, 1.5, 1.35), { color: PALE, at: [0, 2.9, 0], rot: [0.06, 0, 0] });
  b.add(box(1.2, 0.9, 0.14), { color: ROCK, at: [0, 2.95, 0.7] });
  b.add(ball(0.26, 0), { color: GLOW, at: [0, 2.98, 0.78] });
  b.add(box(2.34, 0.24, 1.45), { color: WHITE, tint: 1, at: [0, 3.55, 0] });
  b.add(box(0.8, 0.7, 0.75), { color: ROCK, at: [0, 4.0, 0.15] });
  b.add(box(0.86, 0.2, 0.3), { color: PALE, at: [0, 4.2, 0.45] });
  for (const s of [-1, 1]) {
    b.add(ball(0.08, 0), { color: GLOW, at: [s * 0.2, 4.03, 0.54] });
    const o = s > 0 ? arm : off;
    b.add(ball(0.62, 0), { color: ROCK, at: [s * 1.45, 3.55, 0], ...o });
    b.add(box(0.6, 1.1, 0.62), { color: PALE, at: [s * 1.55, 2.75, 0.1], ...o });
    b.add(box(0.8, 1.2, 0.85), { color: ROCK, at: [s * 1.58, 1.7, 0.3], ...o });
    b.add(box(0.84, 0.2, 0.9), { color: WHITE, tint: 1, at: [s * 1.58, 2.2, 0.28], ...o });
  }
  for (const [x, z] of [[-0.8, -0.5], [0.3, -0.6], [0.9, -0.3]]) b.add(cone(0.24, 0.6, 5), { color: 0x7c8f5a, at: [x, 3.85, z] });
  return b.build();
}

function skeleton(): THREE.BufferGeometry {
  const b = new Builder(), OLD = 0xcfc7ad;
  const arm = { part: Part.Weapon, pivot: [0.24, 1.26, 0] as V3 }, off = { part: Part.OffArm, pivot: [-0.24, 1.26, 0] as V3 };
  legs(b, BONE, 0.7, 0.1, 0.08);
  b.add(box(0.07, 0.6, 0.07), { color: OLD, at: [0, 0.98, 0] });
  for (const y of [0.98, 1.1, 1.22]) b.add(box(0.36, 0.05, 0.2), { color: BONE, at: [0, y, 0.02] });
  b.add(box(0.28, 0.24, 0.16), { color: WHITE, tint: 1, at: [0, 0.74, 0] });
  b.add(ball(0.17, 1), { color: BONE, at: [0, 1.5, 0.02] });
  b.add(box(0.16, 0.09, 0.14), { color: OLD, at: [0, 1.37, 0.08] });
  for (const s of [-1, 1]) {
    b.add(ball(0.045, 0), { color: 0x4dff8b, at: [s * 0.065, 1.52, 0.16] });
    b.add(box(0.07, 0.5, 0.07), { color: BONE, at: [s * 0.25, 1.02, 0.04], ...(s > 0 ? arm : off) });
  }
  b.add(box(0.07, 0.03, 0.7), { color: 0x9a7f63, at: [0.25, 0.8, 0.42], ...arm });
  b.add(tube(0.24, 0.24, 0.05, 7), { color: WHITE, tint: 1, at: [-0.28, 0.98, 0.16], rot: [Math.PI / 2, 0, 0], ...off });
  return b.build();
}

export interface Look {
  geometry: THREE.BufferGeometry;
  height: number;
  /** Height above the ground of those who fly. */
  hover?: number;
  /** How much space a portrait needs, if that is more than its height. */
  size?: number;
  /** Leg swing per metre walked. */
  stride: number;
  /** Weapon arm angle at full wind-up and at the end of the blow. */
  raise: number;
  strike: number;
}
/** Index matches UNITS. */
export const LOOKS: (() => Look)[] = [
  () => ({ geometry: soldier(), height: 1.8, stride: 3.2, raise: -2.3, strike: 0.35 }),
  () => ({ geometry: troll(), height: 3.4, stride: 1.7, raise: -2.2, strike: 0.45 }),
  () => ({ geometry: archer(), height: 1.7, stride: 3.2, raise: -1.15, strike: -0.95 }),
  () => ({ geometry: wizard(), height: 2.1, stride: 3.2, raise: 0.5, strike: -0.75 }),
  () => ({ geometry: rider(), height: 2.2, stride: 2.4, raise: 0.45, strike: -0.35 }),
  () => ({ geometry: necromancer(), height: 2, stride: 3.2, raise: 0.5, strike: -0.75 }),
  () => ({ geometry: priest(), height: 2.1, stride: 3.2, raise: 0.4, strike: -0.6 }),
  () => ({ geometry: berserker(), height: 1.8, stride: 3.2, raise: -2.5, strike: 0.4 }),
  () => ({ geometry: strider(), height: 1.9, stride: 2.8, raise: 0.5, strike: -0.5 }),
  () => ({ geometry: dragon(), height: 3, hover: 5, size: 5, stride: 1, raise: 0, strike: 0 }),
  () => ({ geometry: imp(), height: 1.5, hover: 2.8, stride: 2, raise: 0.5, strike: -0.5 }),
  () => ({ geometry: gargoyle(), height: 2.1, hover: 3.6, size: 2.5, stride: 2, raise: -1.8, strike: 0.5 }),
  () => ({ geometry: titan(), height: 4.4, stride: 1.2, raise: -1.9, strike: 0.4 }),
  () => ({ geometry: witch(), height: 2.2, stride: 3.2, raise: -0.6, strike: 0.3 }),
  () => ({ geometry: skeleton(), height: 1.7, stride: 3.2, raise: -2.2, strike: 0.35 }),
];

const DEFORM = /* glsl */ `
attribute vec3 aColor;
attribute vec2 aPart;
attribute vec3 aPivot;
attribute vec4 iPose;  // walk phase, walk amount, swing 0..1, death 0..1
attribute vec4 iTeam;  // team colour, hit flash
uniform vec3 uSwing;   // wind-up angle, blow angle, moment of the blow
varying vec4 vPaint;
vec3 turnX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 turnZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
// Wings beat with the walk phase, which keeps running for those in the air.
float wingAngle() { return aPart.x < 4.5 ? 0.0 : (aPart.x < 5.5 ? -1.0 : 1.0) * mix(sin(iPose.x) * 0.55 + 0.1, -0.5, iPose.w); }
float limbAngle() {
  float walk = sin(iPose.x) * iPose.y * 0.75;
  if (aPart.x < 0.5) return 0.0;
  if (aPart.x < 1.5) return walk;
  if (aPart.x < 2.5) return -walk;
  if (aPart.x < 3.5) return walk * 0.6;
  if (aPart.x > 4.5) return 0.0;
  float w = uSwing.z;
  float up = smoothstep(0.0, w * 0.8, iPose.z), down = smoothstep(w * 0.85, w + 0.06, iPose.z);
  return mix(up * uSwing.x, uSwing.y, down) * (1.0 - smoothstep(w + 0.15, 1.0, iPose.z)) - walk * 0.35;
}
vec3 posed(vec3 p) {
  p = turnX(turnZ(p - aPivot, wingAngle()), limbAngle()) + aPivot;
  float blow = smoothstep(uSwing.z * 0.85, uSwing.z + 0.06, iPose.z) * (1.0 - smoothstep(uSwing.z + 0.15, 1.0, iPose.z));
  p.y += abs(cos(iPose.x)) * iPose.y * 0.07;
  p = turnX(p, iPose.y * 0.1 + blow * 0.14);
  return turnX(p, -1.5 * iPose.w) + vec3(0.0, 0.12 * iPose.w, 0.0);
}
`;

function deformed(material: THREE.Material, look: Look, blowAt: number, colored: boolean): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSwing = { value: new THREE.Vector3(look.raise, look.strike, blowAt) };
    shader.vertexShader = DEFORM + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        objectNormal = turnX(turnX(turnZ(objectNormal, wingAngle()), limbAngle()), -1.5 * iPose.w);`)
      .replace('#include <begin_vertex>', `vec3 transformed = posed(position);
        vPaint = vec4(mix(aColor, aColor * iTeam.rgb, aPart.y), iTeam.a);`);
    if (colored) {
      shader.fragmentShader = 'varying vec4 vPaint;\n' + shader.fragmentShader
        .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vPaint.rgb, vec3(1.0), vPaint.a);');
    }
  };
  material.customProgramCacheKey = () => `troop-${colored}`;
}

/** One draw call for every troop of a type. */
export class Crowd {
  readonly mesh: THREE.InstancedMesh;
  readonly pose: THREE.InstancedBufferAttribute;
  readonly paint: THREE.InstancedBufferAttribute;

  constructor(look: Look, blowAt: number, ids: number[]) {
    this.ids = ids;
    const n = Math.max(1, this.ids.length);
    const geometry = look.geometry.clone();
    this.pose = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.paint = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    geometry.setAttribute('iPose', this.pose);
    geometry.setAttribute('iTeam', this.paint);
    const material = new THREE.MeshLambertMaterial();
    deformed(material, look, blowAt, true);
    this.mesh = new THREE.InstancedMesh(geometry, material, n);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    deformed(depth, look, blowAt, false);
    this.mesh.customDepthMaterial = depth;
    this.mesh.count = this.ids.length;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }
  readonly ids: number[];

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.customDepthMaterial?.dispose();
    this.mesh.dispose();
  }
}
