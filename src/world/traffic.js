import * as THREE from 'three';
import { CELL, N, LANE, ROAD, ROAD_Y, roadLine } from '../config.js';
import { PathLoop, RNG, roundedLoop } from '../utils.js';
import { M } from './materials.js';
import { GEO } from './models.js';

// ---------------- Наземный транспорт ----------------
// Машины ездят по замкнутым маршрутам с правыми поворотами (правостороннее движение),
// соблюдают «умные» светофоры (подсвеченные стоп-линии) и пропускают пешеходов и игрока.

const CAR_HALF = 2.25;
const VMAX = 12;
const ACCEL = 5;
const DECEL = 7;
const H = ROAD / 2;

// Цикл светофора: С-Ю зелёный → все красные → З-В зелёный → все красные.
const GREEN = 9, ALLRED = 3, CYCLE = (GREEN + ALLRED) * 2;

const ROUTES = [
  [0, 0, 7, 7], [1, 1, 6, 6], [2, 2, 5, 5], [0, 0, 3, 3], [4, 4, 7, 7], [0, 4, 3, 7], [4, 0, 7, 3],
  [2, 0, 5, 3], [0, 2, 3, 5], [3, 3, 6, 6], [1, 3, 4, 6], [3, 1, 6, 4], [1, 0, 2, 4], [5, 3, 7, 7],
];

const CAR_COLORS = ['#f5f6f7', '#d8dde2', '#2e86de', '#10ac84', '#ee5253', '#feca57', '#576574', '#5f27cd', '#48dbfb', '#ff9f43', '#c8d6e5'];

function intersectionAt(x, z) {
  const ia = Math.round(x / CELL + N / 2), ib = Math.round(z / CELL + N / 2);
  if (ia < 0 || ia > N || ib < 0 || ib > N) return null;
  const X = roadLine(ia), Z = roadLine(ib);
  if (Math.abs(x - X) < H && Math.abs(z - Z) < H) return ia * 100 + ib;
  return null;
}

export class Traffic {
  constructor(scene) {
    const rng = new RNG(404);
    this.time = 0;
    this.routes = [];
    this.cars = [];
    const v = new THREE.Vector3(), t = new THREE.Vector3();

    for (const [a0, b0, a1, b1] of ROUTES) {
      const x0 = roadLine(a0) + LANE, x1 = roadLine(a1) - LANE;
      const z0 = roadLine(b0) + LANE, z1 = roadLine(b1) - LANE;
      // по часовой стрелке (если смотреть сверху): восток → юг → запад → север
      const pts = roundedLoop([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 4, ROAD_Y, 8);
      const path = new PathLoop(pts, 0.5);
      // точки остановки перед перекрёстками
      const stops = [];
      let prevInside = intersectionAt(path.pts[(path.n - 1) * 3], path.pts[(path.n - 1) * 3 + 2]) !== null;
      for (let k = 0; k < path.n; k++) {
        const px = path.pts[k * 3], pz = path.pts[k * 3 + 2];
        const inside = intersectionAt(px, pz) !== null;
        if (inside && !prevInside) {
          const s = k * path.step;
          path.getTangent(s - 3, t);
          stops.push({ s: s - 4.6, axis: Math.abs(t.x) > Math.abs(t.z) ? 'EW' : 'NS' });
        }
        prevInside = inside;
      }
      for (const st of stops) if (st.s < 0) st.s += path.length;
      stops.sort((p, q) => p.s - q.s);
      // ограничение скорости на поворотах
      const limit = new Float32Array(path.n);
      const ta = new THREE.Vector3(), tb = new THREE.Vector3();
      for (let k = 0; k < path.n; k++) {
        path.getTangent(k * path.step - 2.5, ta);
        path.getTangent(k * path.step + 2.5, tb);
        limit[k] = ta.dot(tb) < 0.97 ? 5.5 : VMAX;
      }
      this.routes.push({ path, stops, limit });
    }

    // расставляем машины, не допуская наложений
    for (const route of this.routes) {
      const count = Math.max(1, Math.round(route.path.length / 120));
      for (let c = 0; c < count; c++) {
        let s = (c / count) * route.path.length + rng.range(0, 20);
        for (let attempt = 0; attempt < 40; attempt++) {
          route.path.getPoint(s, v);
          const nearStop = route.stops.some((st) => {
            let d = st.s - s; if (d < -route.path.length / 2) d += route.path.length; if (d > route.path.length / 2) d -= route.path.length;
            return d > -16 && d < 8;
          });
          const clash = this.cars.some((o) => o.pos.distanceTo(v) < 12);
          if (!nearStop && !clash) break;
          s += 7;
        }
        route.path.getPoint(s, v);
        if (this.cars.some((o) => o.pos.distanceTo(v) < 9)) continue;
        const car = {
          route, s, v: rng.range(4, 9), vmax: VMAX * rng.range(0.85, 1.0), pos: v.clone(), dir: new THREE.Vector3(0, 0, 1),
          nextStop: 0, committed: -1, color: rng.pick(CAR_COLORS),
        };
        route.path.getTangent(s, car.dir);
        car.nextStop = this._findNextStop(car);
        this.cars.push(car);
      }
    }

    // инстансы
    const n = this.cars.length;
    const bodyMat = new THREE.MeshPhongMaterial({ color: '#ffffff', shininess: 80, specular: '#666666' });
    const glassMat = new THREE.MeshPhongMaterial({ color: '#1d2b36', shininess: 120, specular: '#ffffff' });
    this.meshes = {
      body: new THREE.InstancedMesh(GEO.carBody, bodyMat, n),
      glass: new THREE.InstancedMesh(GEO.carGlass, glassMat, n),
      wheels: new THREE.InstancedMesh(GEO.carWheels, M.dark, n),
      front: new THREE.InstancedMesh(GEO.carFront, new THREE.MeshBasicMaterial({ color: '#fdfbe8' }), n),
      rear: new THREE.InstancedMesh(GEO.carRear, new THREE.MeshBasicMaterial({ color: '#ff3d3d' }), n),
    };
    const col = new THREE.Color();
    this.cars.forEach((c, i) => this.meshes.body.setColorAt(i, col.set(c.color)));
    for (const k in this.meshes) {
      const m = this.meshes[k];
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = k === 'body' || k === 'glass';
      m.receiveShadow = k === 'body';
      scene.add(m);
    }
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._one = new THREE.Vector3(1, 1, 1);
    this._up = new THREE.Vector3(0, 1, 0);
    this._writeMatrices();
  }

  _ahead(car, stop) {
    const L = car.route.path.length;
    let d = stop.s - (car.s + CAR_HALF);
    d = ((d % L) + L) % L;
    if (d > L - 3) d -= L; // уже чуть-чуть заехали за линию
    return d;
  }

  _findNextStop(car) {
    const stops = car.route.stops;
    let best = 0, bestD = Infinity;
    stops.forEach((st, i) => {
      const d = this._ahead(car, st);
      if (d > -0.5 && d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  /** Состояние светофора для оси движения. */
  light(axis) {
    const t = this.time % CYCLE;
    const start = axis === 'NS' ? 0 : GREEN + ALLRED;
    const local = t - start;
    if (local >= 0 && local < GREEN) return local < GREEN - 1.5 ? 'green' : 'amber';
    return 'red';
  }

  /** obstacles — массив {x, z, r} (игрок, роботы и т.п.). */
  update(dt, obstacles = []) {
    this.time += dt;
    // цвет стоп-линий
    const ns = this.light('NS'), ew = this.light('EW');
    const colorOf = (s) => (s === 'green' ? '#35e07a' : s === 'amber' ? '#ffc53d' : '#ff3b3b');
    M.stopNS.color.set(colorOf(ns));
    M.stopEW.color.set(colorOf(ew));

    const cars = this.cars;
    for (const car of cars) {
      const p = car.pos, d = car.dir;
      const rx = -d.z, rz = d.x; // правый вектор
      let free = 40, blockerSpeed = 99;
      for (const o of cars) {
        if (o === car) continue;
        const ox = o.pos.x - p.x, oz = o.pos.z - p.z;
        const f = ox * d.x + oz * d.z;
        if (f <= 0 || f > 40) continue;
        const l = ox * rx + oz * rz;
        if (Math.abs(l) > 2.3) continue;
        const gap = f - CAR_HALF * 2 - 1.6;
        if (gap < free) { free = gap; blockerSpeed = o.v; }
      }
      for (const ob of obstacles) {
        const ox = ob.x - p.x, oz = ob.z - p.z;
        const f = ox * d.x + oz * d.z;
        if (f <= 0 || f > 25) continue;
        const l = ox * rx + oz * rz;
        if (Math.abs(l) > 1.4 + ob.r) continue;
        const gap = f - CAR_HALF - ob.r - 1.8;
        if (gap < free) { free = gap; blockerSpeed = 0; }
      }

      // светофор
      const route = car.route;
      if (route.stops.length) {
        let guard = 0;
        while (this._ahead(car, route.stops[car.nextStop]) < -0.6 && guard++ < route.stops.length) {
          car.nextStop = (car.nextStop + 1) % route.stops.length;
        }
        const stop = route.stops[car.nextStop];
        const ahead = this._ahead(car, stop);
        if (car.committed !== car.nextStop && ahead < 30) {
          const state = this.light(stop.axis);
          let mustStop = state !== 'green';
          // не выезжать на перекрёсток, если за ним пробка
          const boxBlocked = free < ahead + ROAD + CAR_HALF * 2 + 2 && blockerSpeed < 2;
          if (!mustStop && boxBlocked) mustStop = true;
          if (mustStop) {
            const canStop = ahead > (car.v * car.v) / (2 * 14) - 0.3;
            if (!canStop && !boxBlocked && ahead < 2.5) car.committed = car.nextStop; // проскакивает на жёлтый
            else free = Math.min(free, ahead);
          } else if (ahead < 1.2) {
            car.committed = car.nextStop;
          }
        }
      }

      let target = Math.min(car.vmax, Math.sqrt(Math.max(0, 2 * DECEL * Math.max(0, free))));
      const path = route.path;
      const li = Math.floor((((car.s % path.length) + path.length) % path.length) / path.step) % path.n;
      const la = Math.floor(((((car.s + 7) % path.length) + path.length) % path.length) / path.step) % path.n;
      target = Math.min(target, route.limit[li], route.limit[la]);
      if (free < 0.05) target = 0;
      if (target > car.v) car.v = Math.min(target, car.v + ACCEL * dt);
      else car.v = Math.max(target, car.v - 30 * dt);
      car.s = (car.s + car.v * dt) % path.length;
      path.getPoint(car.s, car.pos);
      path.getTangent(car.s, car.dir);
    }
    this._writeMatrices();
  }

  /** Вытолкнуть пешехода (круг радиуса r) из корпусов машин. */
  pushOut(pos, r) {
    for (const c of this.cars) {
      const dx = pos.x - c.pos.x, dz = pos.z - c.pos.z;
      if (dx * dx + dz * dz > 16) continue;
      const fx = c.dir.x, fz = c.dir.z;
      const lf = dx * fx + dz * fz;           // вдоль машины
      const lr = -dx * fz + dz * fx;          // поперёк
      const hf = CAR_HALF, hr = 1.0;
      const cf = Math.max(-hf, Math.min(hf, lf)), cr = Math.max(-hr, Math.min(hr, lr));
      let ef = lf - cf, er = lr - cr;
      const d2 = ef * ef + er * er;
      if (d2 >= r * r) continue;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2), k = (r - d) / d;
        ef *= k; er *= k;
      } else {
        // внутри корпуса — выталкиваем вбок
        ef = 0; er = (lr >= 0 ? 1 : -1) * (hr - Math.abs(lr) + r);
      }
      pos.x += ef * fx - er * fz;
      pos.z += ef * fz + er * fx;
    }
  }

  _writeMatrices() {
    const m = this._m, q = this._q;
    this.cars.forEach((c, i) => {
      q.setFromAxisAngle(this._up, Math.atan2(c.dir.x, c.dir.z));
      m.compose(c.pos, q, this._one);
      for (const k in this.meshes) this.meshes[k].setMatrixAt(i, m);
    });
    for (const k in this.meshes) this.meshes[k].instanceMatrix.needsUpdate = true;
  }
}
