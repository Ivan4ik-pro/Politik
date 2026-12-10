import * as THREE from 'three';
import { roadLine } from '../config.js';
import { PathLoop, RNG, roundedLoop } from '../utils.js';
import { GEO } from './models.js';
import { M } from './materials.js';

// ---------------- Летающие машины ----------------
// Каждая «небесная трасса» — замкнутая петля над дорогами на своей высоте.
// Машины на одной трассе летят с одинаковой скоростью, поэтому никогда не сталкиваются.

const LANES = [
  { box: [0, 0, 7, 7], y: 34, count: 7, speed: 16, reverse: false },
  { box: [1, 1, 6, 6], y: 42, count: 5, speed: 14, reverse: true },
  { box: [2, 0, 5, 7], y: 50, count: 4, speed: 15, reverse: false },
  { box: [0, 2, 7, 5], y: 58, count: 4, speed: 17, reverse: true },
  { box: [2, 2, 5, 5], y: 28, count: 3, speed: 12, reverse: false },
];
const DRONE_LANES = [
  { box: [1, 2, 4, 5], y: 20, count: 3, speed: 9 },
  { box: [3, 1, 6, 4], y: 22, count: 3, speed: 8 },
];
const COLORS = ['#ffffff', '#e8f6ff', '#48dbfb', '#ff9ff3', '#feca57', '#1dd1a1', '#c8d6e5', '#54a0ff'];

export class SkyTraffic {
  constructor(scene) {
    const rng = new RNG(808);
    this.time = 0;
    this.cars = [];
    this.lanes = [];
    const markerPositions = [];

    for (const lane of LANES) {
      const [a0, b0, a1, b1] = lane.box;
      let corners = [[roadLine(a0), roadLine(b0)], [roadLine(a1), roadLine(b0)], [roadLine(a1), roadLine(b1)], [roadLine(a0), roadLine(b1)]];
      if (lane.reverse) corners = corners.reverse();
      const path = new PathLoop(roundedLoop(corners, 6, lane.y, 10), 1);
      this.lanes.push({ path, y: lane.y });
      for (let k = 0; k < lane.count; k++) {
        this.cars.push({ path, s: (k / lane.count) * path.length, speed: lane.speed, phase: rng.next() * 6, color: rng.pick(COLORS),
          pos: new THREE.Vector3(), dir: new THREE.Vector3(), bank: 0 });
      }
      for (let s = 0; s < path.length; s += 9) markerPositions.push(path.getPoint(s, new THREE.Vector3()));
    }

    const n = this.cars.length;
    const bodyMat = new THREE.MeshPhongMaterial({ color: '#ffffff', shininess: 90, specular: '#888888' });
    const glassMat = new THREE.MeshPhongMaterial({ color: '#16303f', shininess: 120, specular: '#ffffff' });
    this.meshes = {
      body: new THREE.InstancedMesh(GEO.flyBody, bodyMat, n),
      glass: new THREE.InstancedMesh(GEO.flyGlass, glassMat, n),
      pods: new THREE.InstancedMesh(GEO.flyPods, M.dark, n),
      glow: new THREE.InstancedMesh(GEO.flyGlow, new THREE.MeshBasicMaterial({ color: '#6ff7ff' }), n),
    };
    const col = new THREE.Color();
    this.cars.forEach((c, i) => this.meshes.body.setColorAt(i, col.set(c.color)));
    for (const k in this.meshes) {
      const m = this.meshes[k];
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = k === 'body';
      scene.add(m);
    }

    // светящиеся маркеры трасс
    const markerGeo = new THREE.OctahedronGeometry(0.35, 0);
    const markerMat = new THREE.MeshBasicMaterial({ color: '#7ff9ff', transparent: true, opacity: 0.55, depthWrite: false });
    const markers = new THREE.InstancedMesh(markerGeo, markerMat, markerPositions.length);
    const m4 = new THREE.Matrix4();
    markerPositions.forEach((p, i) => { m4.makeTranslation(p.x, p.y - 1.2, p.z); markers.setMatrixAt(i, m4); });
    scene.add(markers);
    this.markers = markers;

    // дроны-курьеры
    this.drones = [];
    for (const lane of DRONE_LANES) {
      const [a0, b0, a1, b1] = lane.box;
      const path = new PathLoop(roundedLoop([[roadLine(a0), roadLine(b0)], [roadLine(a1), roadLine(b0)], [roadLine(a1), roadLine(b1)], [roadLine(a0), roadLine(b1)]], 5, lane.y, 8), 1);
      for (let k = 0; k < lane.count; k++) this.drones.push({ path, s: (k / lane.count) * path.length, speed: lane.speed, pos: new THREE.Vector3(), dir: new THREE.Vector3() });
    }
    const droneBody = new THREE.BoxGeometry(0.8, 0.25, 0.8);
    const droneArms = new THREE.BoxGeometry(1.8, 0.08, 0.12);
    this.droneMeshes = [];
    for (const d of this.drones) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(droneBody, new THREE.MeshLambertMaterial({ color: '#f4f6f8' }));
      const a1 = new THREE.Mesh(droneArms, M.dark); a1.rotation.y = Math.PI / 4;
      const a2 = new THREE.Mesh(droneArms, M.dark); a2.rotation.y = -Math.PI / 4;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.55), new THREE.MeshLambertMaterial({ color: '#d4a373' }));
      box.position.y = -0.4;
      const light = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), M.glowGreen);
      light.position.y = 0.16;
      g.add(body, a1, a2, box, light);
      body.castShadow = box.castShadow = true;
      scene.add(g);
      this.droneMeshes.push(g);
    }

    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._one = new THREE.Vector3(1, 1, 1);
    this._pos = new THREE.Vector3();
    this.update(0);
  }

  update(dt) {
    this.time += dt;
    const m = this._m, q = this._q, e = this._e;
    const ahead = new THREE.Vector3();
    this.cars.forEach((c, i) => {
      c.s += c.speed * dt;
      c.path.getPoint(c.s, c.pos);
      c.path.getTangent(c.s, c.dir, 2);
      c.path.getTangent(c.s + 6, ahead, 2);
      // наклон в поворотах
      const turn = c.dir.x * ahead.z - c.dir.z * ahead.x;
      c.bank += (-turn * 1.6 - c.bank) * Math.min(1, dt * 3);
      this._pos.copy(c.pos);
      this._pos.y += Math.sin(this.time * 1.3 + c.phase) * 0.35;
      e.set(0, Math.atan2(c.dir.x, c.dir.z), c.bank);
      q.setFromEuler(e);
      m.compose(this._pos, q, this._one);
      for (const k in this.meshes) this.meshes[k].setMatrixAt(i, m);
    });
    for (const k in this.meshes) this.meshes[k].instanceMatrix.needsUpdate = true;

    this.drones.forEach((d, i) => {
      d.s += d.speed * dt;
      d.path.getPoint(d.s, d.pos);
      d.path.getTangent(d.s, d.dir, 2);
      const g = this.droneMeshes[i];
      g.position.copy(d.pos);
      g.position.y += Math.sin(this.time * 2 + i) * 0.25;
      g.rotation.y = Math.atan2(d.dir.x, d.dir.z);
      g.rotation.x = 0.12;
    });
  }

  /** Позиции машин — для столкновений с аэротакси игрока. */
  forEachCar(fn) { for (const c of this.cars) fn(c.pos); }
}
