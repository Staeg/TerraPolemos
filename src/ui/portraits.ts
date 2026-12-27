import * as THREE from 'three';
import { UNITS } from '../data/units.ts';
import { Crowd, LOOKS } from '../render/models.ts';

/** Small rendered pictures of every troop, for the shop and glossary. */
export function portraits(size = 192): HTMLImageElement[] {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  const out = LOOKS.map((make, type) => {
    const look = make(), scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xe5efff, 0x8a7f60, 2.2));
    const sun = new THREE.DirectionalLight(0xffe8c4, 3);
    sun.position.set(-2, 4, 4);
    scene.add(sun);
    const crowd = new Crowd(look, 0.6, [0]);
    crowd.mesh.setMatrixAt(0, new THREE.Matrix4().makeRotationY(0.55));
    crowd.pose.array.set([0.8, 0.35, 0, 0]);
    const c = new THREE.Color(0x2f6fd0);
    crowd.paint.array.set([c.r, c.g, c.b, 0]);
    scene.add(crowd.mesh);
    const h = look.size ?? look.height;
    camera.position.set(0, h * 0.75, h * 2.75);
    camera.lookAt(0, look.height * 0.52, 0);
    renderer.render(scene, camera);
    const image = new Image(size, size);
    image.src = renderer.domElement.toDataURL();
    image.alt = '';
    image.dataset.troop = UNITS[type].id;
    crowd.dispose();
    return image;
  });
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
