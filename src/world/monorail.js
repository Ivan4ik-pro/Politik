import * as THREE from 'three';
import { roadLine, blockCenter } from '../config.js';
import { GeoBatch, PathLoop, roundedLoop } from '../utils.js';
import { M } from './materials.js';

// Надземный монорельс по кольцу над дорогами.
const TRACK_Y = 9;
const CAR_LEN = 9.6;
const GAP = 0.9;

export class Monorail {
  constructor(scene, colliders) {
    const A = roadLine(1), B = roadLine(6);
    const R = 12;
    this.path = new PathLoop(roundedLoop([[A, A], [B, A], [B, B], [A, B]], R, TRACK_Y, 14), 0.5);
    this.s = 0;
    this.speed = 13;

    // балка пути
    const batch = new GeoBatch();
    const p = new THREE.Vector3(), t = new THREE.Vector3();
    const stepLen = 2;
    for (let s = 0; s < this.path.length; s += stepLen) {
      this.path.getPoint(s + stepLen / 2, p);
      this.path.getTangent(s + stepLen / 2, t);
      const ry = Math.atan2(t.x, t.z);
      batch.box(M.concrete, p.x, TRACK_Y - 0.35, p.z, 1.4, 0.7, stepLen + 0.08, ry);
      const rx = Math.cos(ry), rz = -Math.sin(ry);
      batch.box(M.glowCyan, p.x + rx * 0.72, TRACK_Y - 0.2, p.z + rz * 0.72, 0.04, 0.12, stepLen + 0.08, ry);
      batch.box(M.glowCyan, p.x - rx * 0.72, TRACK_Y - 0.2, p.z - rz * 0.72, 0.04, 0.12, stepLen + 0.08, ry);
    }
    // опоры посреди дорог (между перекрёстками)
    for (let i = 1; i <= 5; i++) {
      const c = blockCenter(i);
      for (const [x, z] of [[A, c], [B, c], [c, A], [c, B]]) {
        batch.cyl(M.concrete, x, TRACK_Y / 2 - 0.35, z, 0.55, TRACK_Y - 0.7);
        batch.box(M.concrete, x, TRACK_Y - 0.9, z, 2.2, 0.5, 2.2);
        colliders.addCircle(x, z, 0.65, TRACK_Y, 'pillar');
      }
    }
    batch.build(scene);
    // коллизии балки (для полёта)
    const w = 1.2;
    colliders.addBox(A + R, B - R, A - w, A + w, TRACK_Y + 3.2, TRACK_Y - 0.8, 'rail').noCamera = true;
    colliders.addBox(A + R, B - R, B - w, B + w, TRACK_Y + 3.2, TRACK_Y - 0.8, 'rail').noCamera = true;
    colliders.addBox(A - w, A + w, A + R, B - R, TRACK_Y + 3.2, TRACK_Y - 0.8, 'rail').noCamera = true;
    colliders.addBox(B - w, B + w, A + R, B - R, TRACK_Y + 3.2, TRACK_Y - 0.8, 'rail').noCamera = true;

    // поезд из трёх вагонов
    const body = new THREE.CapsuleGeometry(1.35, CAR_LEN - 2.7, 6, 16);
    body.rotateX(Math.PI / 2);
    const bodyMat = new THREE.MeshPhongMaterial({ color: '#f7f9fa', shininess: 80 });
    const band = new THREE.BoxGeometry(2.74, 0.75, CAR_LEN - 3.2);
    const bandMat = new THREE.MeshPhongMaterial({ color: '#21384a', shininess: 120, specular: '#ffffff' });
    const stripe = new THREE.BoxGeometry(2.76, 0.16, CAR_LEN - 2.6);
    const stripeMat = new THREE.MeshBasicMaterial({ color: '#2ee6a6' });
    this.cars = [];
    for (let k = 0; k < 3; k++) {
      const g = new THREE.Group();
      const b = new THREE.Mesh(body, bodyMat);
      b.castShadow = true;
      const w1 = new THREE.Mesh(band, bandMat);
      w1.position.y = 0.3;
      const st = new THREE.Mesh(stripe, stripeMat);
      st.position.y = -0.45;
      g.add(b, w1, st);
      scene.add(g);
      this.cars.push(g);
    }
    this._a = new THREE.Vector3();
    this._b = new THREE.Vector3();
    this.update(0);
  }

  update(dt) {
    this.s += this.speed * dt;
    this.cars.forEach((g, k) => {
      const s = this.s - k * (CAR_LEN + GAP);
      this.path.getPoint(s + CAR_LEN * 0.35, this._a);
      this.path.getPoint(s - CAR_LEN * 0.35, this._b);
      g.position.addVectors(this._a, this._b).multiplyScalar(0.5);
      g.position.y = TRACK_Y + 1.4;
      g.rotation.y = Math.atan2(this._a.x - this._b.x, this._a.z - this._b.z);
    });
  }
}
