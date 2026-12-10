import * as THREE from 'three';
import { BLOCK, N, SIDEWALK_H, blockCenter } from '../config.js';
import { PathLoop, RNG, roundedLoop } from '../utils.js';
import { GEO, SKIN_TONES, HAIR_COLORS } from './models.js';

// Пешеходы гуляют по тротуарам вокруг кварталов.
// Все части тел — InstancedMesh, поэтому толпа почти ничего не стоит по производительности.
const SHIRTS = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#1abc9c', '#ecf0f1', '#e67e22', '#34495e', '#ff9ff3', '#48dbfb', '#c8d6e5'];
const PANTS = ['#2c3e50', '#34495e', '#576574', '#8395a7', '#222f3e', '#6d4c41', '#3d5a80'];
const HB = BLOCK / 2;
const SPEED = 1.35;

export class Crowd {
  constructor(scene) {
    const rng = new RNG(1234);
    this.people = [];
    const loops = new Map();
    const getLoop = (i, j, cw) => {
      const key = `${i}-${j}-${cw}`;
      if (!loops.has(key)) {
        const cx = blockCenter(i), cz = blockCenter(j);
        const o = cw ? HB - 2.1 : HB - 3.1;
        let corners = [[cx - o, cz - o], [cx + o, cz - o], [cx + o, cz + o], [cx - o, cz + o]];
        if (!cw) corners = corners.reverse();
        loops.set(key, { path: new PathLoop(roundedLoop(corners, 1.2, SIDEWALK_H, 4), 0.5), people: [] });
      }
      return loops.get(key);
    };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      for (const cw of [true, false]) {
        const cnt = rng.next() < 0.55 ? (rng.next() < 0.4 ? 2 : 1) : 0;
        if (!cnt) continue;
        const loop = getLoop(i, j, cw);
        const off = rng.next() * loop.path.length;
        for (let k = 0; k < cnt; k++) {
          const p = {
            loop, s: off + (k / cnt) * loop.path.length, speed: SPEED, v: SPEED,
            pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), phase: rng.next() * 6,
            shirt: rng.pick(SHIRTS), pants: rng.pick(PANTS), skin: rng.pick(SKIN_TONES), hair: rng.pick(HAIR_COLORS),
            scale: rng.range(0.92, 1.06),
          };
          loop.people.push(p);
          this.people.push(p);
        }
      }
    }
    const n = this.people.length;
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    this.parts = {
      torso: new THREE.InstancedMesh(GEO.torso, mat, n),
      head: new THREE.InstancedMesh(GEO.head, mat, n),
      hair: new THREE.InstancedMesh(GEO.hair, mat, n),
      arms: new THREE.InstancedMesh(GEO.limbArm, mat, n * 2),
      legs: new THREE.InstancedMesh(GEO.limbLeg, mat, n * 2),
    };
    const c = new THREE.Color();
    this.people.forEach((p, i) => {
      this.parts.torso.setColorAt(i, c.set(p.shirt));
      this.parts.head.setColorAt(i, c.set(p.skin));
      this.parts.hair.setColorAt(i, c.set(p.hair));
      this.parts.arms.setColorAt(i * 2, c.set(p.shirt));
      this.parts.arms.setColorAt(i * 2 + 1, c.set(p.shirt));
      this.parts.legs.setColorAt(i * 2, c.set(p.pants));
      this.parts.legs.setColorAt(i * 2 + 1, c.set(p.pants));
    });
    for (const k in this.parts) {
      const m = this.parts[k];
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = k === 'torso' || k === 'legs';
      scene.add(m);
    }
    this._root = new THREE.Matrix4();
    this._loc = new THREE.Matrix4();
    this._tmp = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._x = new THREE.Vector3(1, 0, 0);
    this.update(0, null);
  }

  /** Игрок не проходит сквозь пешеходов. */
  pushOut(pos, r) {
    for (const p of this.people) {
      const dx = pos.x - p.pos.x, dz = pos.z - p.pos.z;
      const min = r + 0.32;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min || d2 < 1e-8) continue;
      const d = Math.sqrt(d2);
      pos.x = p.pos.x + (dx / d) * min;
      pos.z = p.pos.z + (dz / d) * min;
    }
  }

  update(dt, player) {
    const root = this._root, loc = this._loc, tmp = this._tmp, q = this._q;
    this.people.forEach((p, i) => {
      // уступаем дорогу игроку
      let target = p.speed;
      if (player) {
        const dx = player.x - p.pos.x, dz = player.z - p.pos.z;
        const f = dx * p.dir.x + dz * p.dir.z;
        const l = Math.abs(-dx * p.dir.z + dz * p.dir.x);
        if (f > 0 && f < 1.6 && l < 0.8) target = 0;
      }
      p.v += (target - p.v) * Math.min(1, dt * 6);
      p.s += p.v * dt;
      p.loop.path.getPoint(p.s, p.pos);
      p.loop.path.getTangent(p.s, p.dir, 0.6);
      p.phase += dt * (3 + p.v * 1.35);
      const amp = Math.min(1, p.v / 1.2) * 0.55;
      const sw = Math.sin(p.phase) * amp;
      const bob = Math.abs(Math.cos(p.phase)) * 0.04 * amp;
      q.setFromAxisAngle(this._up, Math.atan2(p.dir.x, p.dir.z));
      root.compose(p.pos, q, this._s.set(p.scale, p.scale, p.scale));

      loc.compose(this._v.set(0, 1.2 + bob, 0), this._q.identity(), this._s.set(1.15, 1, 0.78));
      this.parts.torso.setMatrixAt(i, tmp.multiplyMatrices(root, loc));
      loc.makeTranslation(0, 1.76 + bob, 0);
      this.parts.head.setMatrixAt(i, tmp.multiplyMatrices(root, loc));
      loc.makeRotationX(-0.25).setPosition(0, 1.775 + bob, 0);
      this.parts.hair.setMatrixAt(i, tmp.multiplyMatrices(root, loc));
      for (let side = 0; side < 2; side++) {
        const sg = side ? -1 : 1;
        loc.makeRotationX(-sw * sg * 0.9).setPosition(0.34 * sg, 1.47 + bob, 0);
        this.parts.arms.setMatrixAt(i * 2 + side, tmp.multiplyMatrices(root, loc));
        loc.makeRotationX(sw * sg).setPosition(0.12 * sg, 0.84, 0);
        this.parts.legs.setMatrixAt(i * 2 + side, tmp.multiplyMatrices(root, loc));
      }
    });
    for (const k in this.parts) this.parts[k].instanceMatrix.needsUpdate = true;
  }
}
