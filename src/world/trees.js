import * as THREE from 'three';
import { RNG } from '../utils.js';

// Все деревья рисуются через InstancedMesh — тысячи деревьев за пару вызовов отрисовки.
// Деревья за городом («far») — упрощённые, чтобы не нагружать видеокарту.
const GREENS = ['#5fa64a', '#6fb556', '#4e9443', '#7cc062', '#89c66b', '#57a24f', '#68ad3f'];
const BLOSSOM = ['#f6b8cf', '#f3c6d8', '#ffffff'];
const AUTUMN = ['#e4c24a', '#d9a441'];
const CONIFER = ['#3f7f45', '#4a8c4c', '#36723d'];

function geometries(far) {
  return {
    trunk: new THREE.CylinderGeometry(0.16, 0.26, 2.6, far ? 4 : 6).translate(0, 1.3, 0),
    round: (far ? new THREE.IcosahedronGeometry(1.75, 0) : new THREE.DodecahedronGeometry(1.75, 0)).translate(0, 3.9, 0),
    cone: new THREE.ConeGeometry(1.55, 4.6, far ? 5 : 7).translate(0, 4.4, 0),
    tall: new THREE.IcosahedronGeometry(1, far ? 0 : 1).scale(1.05, 2.7, 1.05).translate(0, 4.9, 0),
    bush: new THREE.IcosahedronGeometry(0.85, 0).translate(0, 0.55, 0),
  };
}

export class TreeSystem {
  constructor(seed = 99) {
    this.items = [];
    this.rng = new RNG(seed);
  }
  /** type: round | cone | tall | bush | blossom; far — упрощённое дерево за городом */
  add(x, y, z, type = 'round', scale = 1, far = false) {
    this.items.push({ x, y, z, type, scale, far, rot: this.rng.next() * Math.PI * 2 });
  }
  build(scene) {
    const trunkMat = new THREE.MeshLambertMaterial({ color: '#7a5a3c' });
    const leafMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
    for (const far of [false, true]) {
      const list = this.items.filter((t) => t.far === far);
      if (list.length) this._buildGroup(scene, list, geometries(far), trunkMat, leafMat);
    }
    this.count = this.items.length;
  }
  _buildGroup(scene, items, geo, trunkMat, leafMat) {
    const rng = this.rng;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();

    const withTrunk = items.filter((t) => t.type !== 'bush');
    if (withTrunk.length) {
      const trunks = new THREE.InstancedMesh(geo.trunk, trunkMat, withTrunk.length);
      withTrunk.forEach((t, i) => {
        q.setFromAxisAngle(up, t.rot);
        m.compose(p.set(t.x, t.y, t.z), q, s.set(t.scale, t.scale, t.scale));
        trunks.setMatrixAt(i, m);
      });
      trunks.castShadow = true;
      trunks.receiveShadow = true;
      scene.add(trunks);
    }

    const byType = { round: [], cone: [], tall: [], bush: [], blossom: [] };
    for (const t of items) byType[t.type].push(t);
    const mk = (g, list, palette) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(g, leafMat, list.length);
      list.forEach((t, i) => {
        q.setFromAxisAngle(up, t.rot);
        const sv = t.scale * (0.9 + rng.next() * 0.25);
        m.compose(p.set(t.x, t.y, t.z), q, s.set(sv, t.scale * (0.9 + rng.next() * 0.2), sv));
        im.setMatrixAt(i, m);
        let c = palette[Math.floor(rng.next() * palette.length)];
        if (palette === GREENS && rng.chance(0.04)) c = AUTUMN[Math.floor(rng.next() * AUTUMN.length)];
        im.setColorAt(i, col.set(c));
      });
      im.castShadow = true;
      im.receiveShadow = true;
      scene.add(im);
    };
    mk(geo.round, byType.round, GREENS);
    mk(geo.round, byType.blossom, BLOSSOM);
    mk(geo.cone, byType.cone, CONIFER);
    mk(geo.tall, byType.tall, GREENS);
    mk(geo.bush, byType.bush, GREENS);
  }
}

/** Одно отдельное дерево (для посадки в задании фермера). */
export function makeSingleTree(type = 'round', color = '#6fb556') {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 2.6, 6).translate(0, 1.3, 0),
    new THREE.MeshLambertMaterial({ color: '#7a5a3c' }));
  const crownGeo = type === 'cone'
    ? new THREE.ConeGeometry(1.55, 4.6, 7).translate(0, 4.4, 0)
    : new THREE.DodecahedronGeometry(1.75, 0).translate(0, 3.9, 0);
  const crown = new THREE.Mesh(crownGeo, new THREE.MeshLambertMaterial({ color, flatShading: true }));
  trunk.castShadow = crown.castShadow = true;
  g.add(trunk, crown);
  return g;
}
