import * as THREE from 'three';
import { GeoBatch } from '../utils.js';
import { M } from './materials.js';

// Общие геометрии (машины, люди, роботы) — создаются один раз.
export const GEO = {};

function profile(points, depth, bevel = 0.08) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (p.length === 4) shape.quadraticCurveTo(p[0], p[1], p[2], p[3]);
    else shape.lineTo(p[0], p[1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(-Math.PI / 2); // длина машины вдоль +Z
  geo.computeVertexNormals();
  geo.userData.shared = true;
  return geo;
}

const KEY = {}; // ключ-заглушка для GeoBatch
function merged(build) {
  const b = new GeoBatch();
  build(b, KEY);
  const g = b.takeGeometry(KEY);
  g.userData.shared = true;
  return g;
}

export function initModels() {
  // ---- Наземная машина (колёса закрыты обтекателями — футуристично) ----
  GEO.carBody = profile([
    [-2.15, 0.28], [2.1, 0.28], [2.32, 0.32, 2.3, 0.62], [2.15, 0.86, 1.3, 0.92],
    [-1.6, 0.98], [-2.25, 0.96, -2.22, 0.6],
  ], 1.78, 0.1);
  GEO.carGlass = profile([
    [-1.55, 0.92], [1.05, 0.92], [0.55, 1.45, -0.25, 1.5], [-1.35, 1.5, -1.65, 0.96],
  ], 1.56, 0.06);
  GEO.carWheels = merged((b, k) => {
    const wheel = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 12);
    wheel.rotateZ(Math.PI / 2);
    for (const [x, z] of [[0.86, 1.4], [-0.86, 1.4], [0.86, -1.4], [-0.86, -1.4]]) b.geo(k, wheel, x, 0.36, z);
  });
  GEO.carFront = merged((b, k) => b.box(k, 0, 0.72, 2.33, 1.7, 0.09, 0.06));
  GEO.carRear = merged((b, k) => b.box(k, 0, 0.8, -2.3, 1.8, 0.1, 0.06));

  // ---- Летающая машина ----
  GEO.flyBody = profile([
    [-2.0, 0.35], [1.5, 0.35], [2.45, 0.45, 2.25, 0.78], [1.6, 1.02, 0.7, 1.05],
    [-1.5, 1.0], [-2.25, 0.9, -2.0, 0.35],
  ], 1.5, 0.16);
  GEO.flyGlass = profile([
    [-1.2, 1.0], [1.0, 1.0], [0.5, 1.62, -0.3, 1.66], [-1.1, 1.62, -1.35, 1.05],
  ], 1.3, 0.08);
  GEO.flyPods = merged((b, k) => {
    const pod = new THREE.CylinderGeometry(0.5, 0.42, 0.28, 14);
    for (const [x, z] of [[1.35, 1.45], [-1.35, 1.45], [1.35, -1.45], [-1.35, -1.45]]) b.geo(k, pod, x, 0.45, z);
    b.box(k, 0, 0.55, 1.45, 2.4, 0.12, 0.22);
    b.box(k, 0, 0.55, -1.45, 2.4, 0.12, 0.22);
  });
  GEO.flyGlow = merged((b, k) => {
    const disc = new THREE.CylinderGeometry(0.4, 0.4, 0.06, 14);
    for (const [x, z] of [[1.35, 1.45], [-1.35, 1.45], [1.35, -1.45], [-1.35, -1.45]]) b.geo(k, disc, x, 0.3, z);
    b.box(k, 0, 0.72, -2.2, 1.3, 0.08, 0.06);
  });

  // ---- Человек (части отдельно — для анимации) ----
  GEO.torso = new THREE.CapsuleGeometry(0.24, 0.4, 4, 10);
  GEO.head = new THREE.SphereGeometry(0.2, 14, 10);
  GEO.limbArm = new THREE.BoxGeometry(0.13, 0.62, 0.14).translate(0, -0.29, 0);
  GEO.limbLeg = new THREE.BoxGeometry(0.19, 0.82, 0.21).translate(0, -0.41, 0);
  GEO.hair = new THREE.SphereGeometry(0.215, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  GEO.cap = new THREE.CylinderGeometry(0.22, 0.23, 0.14, 14);
  GEO.capBrim = new THREE.BoxGeometry(0.3, 0.03, 0.18);
  for (const k of ['torso', 'head', 'limbArm', 'limbLeg', 'hair', 'cap', 'capBrim']) GEO[k].userData.shared = true;
}

// ---------- Человечек для игрока и особых NPC ----------
const SKIN = ['#f1c7a5', '#e0ac85', '#c68863', '#8d5a3c', '#f6d7bf'];
const HAIR = ['#2d1f14', '#5a3a22', '#c9a15d', '#1b1b1b', '#8a4b2a', '#d9d4cc'];
export const SKIN_TONES = SKIN;
export const HAIR_COLORS = HAIR;

export class HumanModel {
  constructor({ shirt = '#2e86de', pants = '#34495e', skin = SKIN[0], hair = HAIR[0], cap = null } = {}) {
    this.group = new THREE.Group();
    const mk = (geo, color) => {
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
      mesh.castShadow = true;
      return mesh;
    };
    this.torso = mk(GEO.torso, shirt);
    this.torso.position.y = 1.2;
    this.torso.scale.set(1.15, 1, 0.78);
    this.head = mk(GEO.head, skin);
    this.head.position.y = 1.76;
    this.hair = mk(GEO.hair, hair);
    this.hair.position.y = 1.775;
    this.hair.rotation.x = -0.25;
    this.armL = mk(GEO.limbArm, shirt);
    this.armR = mk(GEO.limbArm, shirt);
    this.armL.position.set(0.34, 1.47, 0);
    this.armR.position.set(-0.34, 1.47, 0);
    this.legL = mk(GEO.limbLeg, pants);
    this.legR = mk(GEO.limbLeg, pants);
    this.legL.position.set(0.12, 0.84, 0);
    this.legR.position.set(-0.12, 0.84, 0);
    this.group.add(this.torso, this.head, this.hair, this.armL, this.armR, this.legL, this.legR);
    this.capGroup = new THREE.Group();
    this.capGroup.position.y = 1.9;
    const capMat = new THREE.MeshLambertMaterial({ color: cap || '#ffffff' });
    const c1 = new THREE.Mesh(GEO.cap, capMat);
    const c2 = new THREE.Mesh(GEO.capBrim, capMat);
    c2.position.set(0, -0.05, 0.16);
    this.capGroup.add(c1, c2);
    this.capGroup.visible = !!cap;
    this.group.add(this.capGroup);
    this.phase = 0;
    this.pose = 'stand';
  }
  setShirt(color) { this.torso.material.color.set(color); this.armL.material.color.set(color); this.armR.material.color.set(color); }
  setCap(color) { this.capGroup.visible = !!color; if (color) this.capGroup.children[0].material.color.set(color); }
  /** speed — скорость ходьбы (м/с), для амплитуды шага. */
  animate(dt, speed, airborne = false) {
    if (this.pose === 'sit') {
      this.legL.rotation.x = this.legR.rotation.x = -1.45;
      this.armL.rotation.x = this.armR.rotation.x = -0.5;
      this.torso.position.y = 1.2;
      return;
    }
    const amp = Math.min(1, speed / 5) * 0.75;
    this.phase += dt * (3 + speed * 1.35);
    const s = Math.sin(this.phase) * amp;
    if (airborne) {
      this.legL.rotation.x = -0.5; this.legR.rotation.x = 0.3;
      this.armL.rotation.x = this.armR.rotation.x = -2.4;
    } else {
      this.legL.rotation.x = s;
      this.legR.rotation.x = -s;
      this.armL.rotation.x = -s * 0.9;
      this.armR.rotation.x = s * 0.9;
    }
    const bob = Math.abs(Math.cos(this.phase)) * amp * 0.06 + (speed < 0.1 ? Math.sin(performance.now() / 600) * 0.01 : 0);
    this.torso.position.y = 1.2 + bob;
    this.head.position.y = 1.76 + bob;
    this.hair.position.y = 1.775 + bob;
    this.capGroup.position.y = 1.9 + bob;
  }
  /** Жест «машет рукой». */
  wave(t) {
    this.armR.rotation.x = -2.6;
    this.armR.rotation.z = Math.sin(t * 8) * 0.3 - 0.2;
  }
  setPose(pose) { this.pose = pose; }
}

// ---------- Сервисный робот ----------
export function makeRobot(accent = '#ff9f43') {
  const g = new THREE.Group();
  const white = new THREE.MeshLambertMaterial({ color: '#f4f6f8' });
  const acc = new THREE.MeshLambertMaterial({ color: accent });
  const dark = new THREE.MeshLambertMaterial({ color: '#2b3440' });
  const status = new THREE.MeshBasicMaterial({ color: '#ff3b3b' });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  add(new THREE.CylinderGeometry(0.55, 0.6, 0.32, 16), dark, 0, 0.18, 0);
  add(new THREE.CylinderGeometry(0.42, 0.48, 0.9, 16), white, 0, 0.78, 0);
  add(new THREE.CylinderGeometry(0.49, 0.49, 0.14, 16), acc, 0, 0.62, 0);
  const head = add(new THREE.SphereGeometry(0.36, 16, 12), white, 0, 1.48, 0);
  const visor = add(new THREE.BoxGeometry(0.5, 0.16, 0.12), dark, 0, 1.52, 0.3);
  const eyes = add(new THREE.BoxGeometry(0.36, 0.05, 0.05), status, 0, 1.53, 0.37);
  add(new THREE.CylinderGeometry(0.02, 0.02, 0.35, 6), dark, 0, 1.95, 0);
  const bulb = add(new THREE.SphereGeometry(0.07, 10, 8), status, 0, 2.13, 0);
  const armL = add(new THREE.BoxGeometry(0.1, 0.55, 0.12), acc, 0.52, 0.9, 0.05);
  const armR = add(new THREE.BoxGeometry(0.1, 0.55, 0.12), acc, -0.52, 0.9, 0.05);
  armL.rotation.x = armR.rotation.x = -0.4;
  return { group: g, status, head, visor, eyes, bulb, armL, armR, accent: acc };
}

// ---------- Ветряк ----------
export function makeTurbine() {
  const g = new THREE.Group();
  const white = new THREE.MeshLambertMaterial({ color: '#f2f4f5' });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.15, 42, 12), white);
  tower.position.y = 21;
  tower.castShadow = true;
  const nacelle = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 5.2), white);
  nacelle.position.set(0, 42.6, 0.6);
  nacelle.castShadow = true;
  const rotor = new THREE.Group();
  rotor.position.set(0, 42.6, -2.3);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 10), white);
  rotor.add(hub);
  const bladeGeo = new THREE.BoxGeometry(1.1, 19, 0.22);
  bladeGeo.translate(0, 9.6, 0);
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(bladeGeo, white);
    b.rotation.z = (i * Math.PI * 2) / 3;
    b.castShadow = true;
    rotor.add(b);
  }
  const lightMat = new THREE.MeshBasicMaterial({ color: '#ff3030' });
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), lightMat);
  light.position.set(0, 43.9, 1.6);
  g.add(tower, nacelle, rotor, light);
  return { group: g, rotor, lightMat };
}
