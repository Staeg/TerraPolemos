import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA_X, ARENA_Y } from '../sim/scenario.ts';

const FOG = 0xc9d9e2;

/** Repeatable randomness so the map looks the same every time. */
function dice(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}
function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const u = x - xi, v = y - yi, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(xi, yi) * (1 - a) + hash(xi + 1, yi) * a) * (1 - b) + (hash(xi, yi + 1) * (1 - a) + hash(xi + 1, yi + 1) * a) * b;
}
const fractal = (x: number, y: number) => noise(x, y) * 0.6 + noise(x * 2.1 + 9, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3 + 5) * 0.12;

/** Distance outside the battlefield; 0 on it. */
const outside = (x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x) - ARENA_X - 3), Math.max(0, Math.abs(z) - ARENA_Y - 3));
export function groundHeight(x: number, z: number): number {
  const d = outside(x, z);
  if (d === 0) return 0;
  const rise = Math.min(1, d / 45);
  return rise * rise * (3 - 2 * rise) * (fractal(x * 0.022 + 40, z * 0.022 + 40) * 22 - 4) + Math.min(1, d / 10) * fractal(x * 0.1, z * 0.1) * 0.9;
}
/** 0..1: how much a spot is worn dirt road. The road winds across the field between the armies. */
function road(x: number, z: number): number {
  const centre = Math.sin(x * 0.045) * 5 + Math.sin(x * 0.11 + 1) * 1.6;
  return Math.max(0, 1 - Math.abs(z - centre) / (2.6 + noise(x * 0.3, z * 0.3) * 1.6));
}

function painted(shape: THREE.BufferGeometry, color: number, at: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0]): THREE.BufferGeometry {
  const g = shape.index ? shape.toNonIndexed() : shape;
  g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]).translate(...at);
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

interface Spot { x: number; z: number; scale: number; turn: number; shade: number }

function scatter(scene: THREE.Object3D, geometry: THREE.BufferGeometry, spots: Spot[], shadow: boolean): void {
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }), spots.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  spots.forEach((s, k) => {
    o.position.set(s.x, groundHeight(s.x, s.z) - 0.05, s.z);
    o.rotation.y = s.turn;
    o.scale.setScalar(s.scale);
    o.updateMatrix();
    mesh.setMatrixAt(k, o.matrix);
    mesh.setColorAt(k, c.setScalar(s.shade));
  });
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  scene.add(mesh);
}

export function buildMap(scene: THREE.Scene, teamColors: number[]): void {
  const random = dice(2024);
  scene.background = new THREE.Color(FOG);
  scene.fog = new THREE.Fog(FOG, 120, 330);

  // Sky dome: blue overhead, fading into the fog at the horizon.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(390, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { low: { value: new THREE.Color(FOG) }, high: { value: new THREE.Color(0x5f9bd1) } },
    vertexShader: 'varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 low, high; varying float h; void main() { gl_FragColor = vec4(mix(low, high, smoothstep(0.02, 0.5, h)), 1.0);\n#include <colorspace_fragment>\n}',
  }));
  scene.add(sky);

  // Ground.
  const ground = new THREE.PlaneGeometry(520, 520, 260, 260).rotateX(-Math.PI / 2);
  const pos = ground.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const grass = [0x66874a, 0x7c9650, 0x567a45].map((v) => new THREE.Color(v));
  const dirt = new THREE.Color(0xa58a5f), rock = new THREE.Color(0x8c8a80), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = groundHeight(x, z);
    pos.setY(i, h);
    c.copy(grass[0]).lerp(grass[1], fractal(x * 0.05, z * 0.05)).lerp(grass[2], fractal(x * 0.09 + 30, z * 0.09) * 0.7);
    c.lerp(dirt, Math.min(0.85, road(x, z) * 1.3) + Math.max(0, fractal(x * 0.07 + 80, z * 0.07 + 11) - 0.66) * 1.6);
    if (h > 8) c.lerp(rock, Math.min(0.7, (h - 8) / 8));
    c.multiplyScalar(0.94 + hash(x, z) * 0.12);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  ground.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const floor = new THREE.Mesh(ground, new THREE.MeshLambertMaterial({ vertexColors: true }));
  floor.receiveShadow = true;
  scene.add(floor);

  // Trees thicken away from the field.
  const spot = (reach: number, min: number, density: (d: number) => number, scale: [number, number]): Spot | null => {
    const x = (random() - 0.5) * 2 * reach, z = (random() - 0.5) * 2 * reach, d = outside(x, z);
    if (d < min || random() > density(d) || road(x, z) > 0) return null;
    return { x, z, scale: scale[0] + random() * (scale[1] - scale[0]), turn: random() * 6.28, shade: 0.8 + random() * 0.35 };
  };
  const collect = (n: number, make: () => Spot | null): Spot[] => {
    const out: Spot[] = [];
    for (let k = 0; k < n * 40 && out.length < n; k++) { const s = make(); if (s) out.push(s); }
    return out;
  };
  const wooded = (d: number) => Math.min(1, 0.08 + d / 60);
  const pine = mergeGeometries([
    painted(new THREE.CylinderGeometry(0.22, 0.32, 1.6, 5), 0x6b4a32, [0, 0.8, 0]),
    painted(new THREE.ConeGeometry(1.9, 2.8, 7), 0x3f6b45, [0, 2.6, 0]),
    painted(new THREE.ConeGeometry(1.5, 2.5, 7), 0x48784b, [0, 4.1, 0], [0, 0.4, 0]),
    painted(new THREE.ConeGeometry(1.0, 2.2, 7), 0x548653, [0, 5.6, 0]),
  ]);
  const oak = mergeGeometries([
    painted(new THREE.CylinderGeometry(0.28, 0.42, 2.4, 6), 0x70513a, [0, 1.2, 0]),
    painted(new THREE.IcosahedronGeometry(1.7, 0), 0x6d9440, [0, 3.4, 0]),
    painted(new THREE.IcosahedronGeometry(1.2, 0), 0x7da34a, [1.1, 2.9, 0.4]),
    painted(new THREE.IcosahedronGeometry(1.1, 0), 0x5f8839, [-0.9, 3.0, -0.6]),
  ]);
  scatter(scene, pine, collect(620, () => spot(190, 7, wooded, [0.8, 1.7])), true);
  scatter(scene, oak, collect(200, () => spot(130, 4, (d) => 0.25 + d / 160, [0.8, 1.4])), true);
  const stone = painted(new THREE.DodecahedronGeometry(1, 0).scale(1, 0.7, 0.85), 0x97958c);
  scatter(scene, stone, collect(130, () => spot(150, 1.5, () => 0.6, [0.4, 2.4])), true);

  // Small things lying flush with the field, so nothing looks like an obstacle.
  const onField = (scale: [number, number], avoidRoad = true): Spot | null => {
    const x = (random() - 0.5) * 2 * (ARENA_X + 8), z = (random() - 0.5) * 2 * (ARENA_Y + 8);
    if (avoidRoad && road(x, z) > 0) return null;
    return { x, z, scale: scale[0] + random() * (scale[1] - scale[0]), turn: random() * 6.28, shade: 0.85 + random() * 0.3 };
  };
  const tuft = mergeGeometries([-0.25, 0.05, 0.3].map((r, k) =>
    painted(new THREE.ConeGeometry(0.05, 0.42, 3), [0x7fa850, 0x92b95c, 0x6d9947][k], [r * 0.5, 0.2, k * 0.08 - 0.08], [0, 0, -r])));
  scatter(scene, tuft, collect(2600, () => onField([0.6, 1.4])), false);
  const flower = (color: number) => mergeGeometries([
    painted(new THREE.ConeGeometry(0.03, 0.3, 3), 0x6d9947, [0, 0.15, 0]),
    painted(new THREE.OctahedronGeometry(0.09, 0), color, [0, 0.32, 0]),
  ]);
  for (const color of [0xf4f1e4, 0xf2cf52, 0xc88ad6]) {
    const centres = collect(9, () => onField([1, 1]));
    scatter(scene, flower(color), collect(130, () => {
      const at = centres[Math.floor(random() * centres.length)];
      const x = at.x + (random() + random() - 1) * 5, z = at.z + (random() + random() - 1) * 5;
      return road(x, z) > 0 ? null : { x, z, scale: 0.8 + random() * 0.6, turn: random() * 6, shade: 1 };
    }), false);
  }
  scatter(scene, painted(new THREE.DodecahedronGeometry(0.16, 0).scale(1, 0.4, 1), 0x9d9a90), collect(260, () => onField([0.5, 1.4], false)), false);

  // Ruins of an old shrine at both ends of the road.
  const column = (h: number, x: number, z: number) => [
    painted(new THREE.CylinderGeometry(0.6, 0.68, h, 8), 0xc9c2b0, [x, h / 2, z]),
    painted(new THREE.BoxGeometry(1.8, 0.4, 1.8), 0xb8b09c, [x, 0.2, z]),
  ];
  const shrine = mergeGeometries([
    ...column(6, -5, -4), ...column(6, 0, -4), ...column(3.4, 5, -4), ...column(4.6, -5, 4), ...column(1.6, 0, 4), ...column(6, 5, 4),
    painted(new THREE.BoxGeometry(6.8, 0.8, 1.6), 0xb8b09c, [-2.5, 6.3, -4]),
    painted(new THREE.BoxGeometry(14, 0.35, 12), 0xaaa391, [0, 0.05, 0]),
    painted(new THREE.CylinderGeometry(0.6, 0.6, 3.6, 8), 0xc9c2b0, [2.4, 0.8, 1], [0, 0.6, Math.PI / 2]),
  ]);
  scatter(scene, shrine, [
    { x: -ARENA_X - 14, z: -7, scale: 1.1, turn: 0.3, shade: 1 }, { x: ARENA_X + 15, z: 9, scale: 1.1, turn: 2.8, shade: 1 },
  ], true);

  // A camp in team colours behind each army.
  [1, -1].forEach((side, team) => {
    const tent = mergeGeometries([
      painted(new THREE.ConeGeometry(2.6, 3.4, 6), 0xe4d9bf, [0, 1.7, 0]),
      painted(new THREE.ConeGeometry(1.15, 1.5, 6), teamColors[team], [0, 2.75, 0]),
    ]);
    scatter(scene, tent, [-30, -17, 14, 33].map((x, k) => (
      { x: x + k, z: side * (ARENA_Y + 9 + (k % 2) * 4), scale: 1 + (k % 3) * 0.15, turn: k, shade: 1 })), true);
    const banner = mergeGeometries([
      painted(new THREE.CylinderGeometry(0.09, 0.11, 7, 5), 0x6b4a32, [0, 3.5, 0]),
      painted(new THREE.BoxGeometry(1.7, 2.8, 0.08), teamColors[team], [0.95, 5.3, 0]),
      painted(new THREE.OctahedronGeometry(0.22, 0), 0xe2c25c, [0, 7.1, 0]),
    ]);
    scatter(scene, banner, [-48, -24, 0, 24, 48].map((x) => ({ x, z: side * (ARENA_Y + 4), scale: 1, turn: 0, shade: 1 })), true);
  });

  // Distant mountains.
  const peaks: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 34; k++) {
    const a = (k / 34) * Math.PI * 2 + random() * 0.12, r = 235 + random() * 60, h = 45 + random() * 60, w = 34 + random() * 26;
    const at: [number, number, number] = [Math.cos(a) * r, h / 2 - 6, Math.sin(a) * r];
    peaks.push(painted(new THREE.ConeGeometry(w, h, 6), 0x7d8b92, at, [0, 0, 0]));
    peaks.push(painted(new THREE.ConeGeometry(w * 0.34, h * 0.34, 6), 0xf0f4f5, [at[0], h - 6 - h * 0.17 + 0.6, at[2]]));
  }
  scene.add(new THREE.Mesh(mergeGeometries(peaks), new THREE.MeshLambertMaterial({ vertexColors: true })));
}
