import { clamp } from '../utils.js';

// Простая физика столкновений: прямоугольники (здания) и круги (деревья, фонари).
// Для скорости всё разложено по сетке ячеек.
const CELL = 16;
const OFFSET = 1000;

export class Colliders {
  constructor() {
    this.grid = new Map();
    this.boxes = [];
    this.stamp = 0;
  }
  _key(cx, cz) { return cx * 4096 + cz; }
  _cells(minX, maxX, minZ, maxZ, fn) {
    const x0 = Math.floor((minX + OFFSET) / CELL), x1 = Math.floor((maxX + OFFSET) / CELL);
    const z0 = Math.floor((minZ + OFFSET) / CELL), z1 = Math.floor((maxZ + OFFSET) / CELL);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) fn(this._key(x, z));
  }
  _insert(c) {
    c._s = 0;
    this._cells(c.minX, c.maxX, c.minZ, c.maxZ, (k) => {
      let arr = this.grid.get(k);
      if (!arr) { arr = []; this.grid.set(k, arr); }
      arr.push(c);
    });
    return c;
  }
  /** Здание/препятствие-коробка. minY/maxY — для полёта. */
  addBox(minX, maxX, minZ, maxZ, maxY = 10, minY = 0, tag = null) {
    const c = { type: 'box', minX, maxX, minZ, maxZ, minY, maxY, tag };
    this.boxes.push(c);
    return this._insert(c);
  }
  addCircle(x, z, r, maxY = 3, tag = null) {
    return this._insert({ type: 'circle', x, z, r, minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, minY: 0, maxY, tag });
  }
  remove(c) {
    if (!c) return;
    this._cells(c.minX, c.maxX, c.minZ, c.maxZ, (k) => {
      const arr = this.grid.get(k);
      if (!arr) return;
      const i = arr.indexOf(c);
      if (i >= 0) arr.splice(i, 1);
    });
    const bi = this.boxes.indexOf(c);
    if (bi >= 0) this.boxes.splice(bi, 1);
  }
  query(minX, maxX, minZ, maxZ, out = []) {
    out.length = 0;
    const st = ++this.stamp;
    this._cells(minX, maxX, minZ, maxZ, (k) => {
      const arr = this.grid.get(k);
      if (!arr) return;
      for (const c of arr) if (c._s !== st) { c._s = st; out.push(c); }
    });
    return out;
  }

  /** Вытолкнуть круг радиуса r (пешеход) из препятствий на уровне земли. */
  resolveCircle(pos, r, footY = 0) {
    const list = this.query(pos.x - r - 1, pos.x + r + 1, pos.z - r - 1, pos.z + r + 1, _list);
    let hit = false;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const c of list) {
        if (c.minY > footY + 1.6 || c.maxY < footY + 0.3) continue;
        if (c.type === 'circle') {
          const dx = pos.x - c.x, dz = pos.z - c.z;
          const d2 = dx * dx + dz * dz, min = r + c.r;
          if (d2 >= min * min) continue;
          const d = Math.sqrt(d2) || 1e-4;
          pos.x = c.x + (dx / d) * min;
          pos.z = c.z + (dz / d) * min;
          moved = true;
        } else {
          const cx = clamp(pos.x, c.minX, c.maxX), cz = clamp(pos.z, c.minZ, c.maxZ);
          const dx = pos.x - cx, dz = pos.z - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 >= r * r) continue;
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            pos.x = cx + (dx / d) * r;
            pos.z = cz + (dz / d) * r;
          } else {
            const l = pos.x - c.minX, rr = c.maxX - pos.x, t = pos.z - c.minZ, b = c.maxZ - pos.z;
            const m = Math.min(l, rr, t, b);
            if (m === l) pos.x = c.minX - r; else if (m === rr) pos.x = c.maxX + r;
            else if (m === t) pos.z = c.minZ - r; else pos.z = c.maxZ + r;
          }
          moved = true;
        }
      }
      hit = hit || moved;
      if (!moved) break;
    }
    return hit;
  }

  /** Свободно ли место для круга радиуса r. */
  isFree(x, z, r, footY = 0) {
    const list = this.query(x - r - 1, x + r + 1, z - r - 1, z + r + 1, _list2);
    for (const c of list) {
      if (c.minY > footY + 1.6 || c.maxY < footY + 0.3) continue;
      if (c.type === 'circle') {
        const dx = x - c.x, dz = z - c.z, min = r + c.r;
        if (dx * dx + dz * dz < min * min) return false;
      } else {
        const cx = clamp(x, c.minX, c.maxX), cz = clamp(z, c.minZ, c.maxZ);
        const dx = x - cx, dz = z - cz;
        if (dx * dx + dz * dz < r * r) return false;
      }
    }
    return true;
  }

  /** Вытолкнуть сферу (летающая машина) из 3D-коробок. Возвращает нормаль удара или null. */
  resolveSphere(pos, r, normalOut) {
    const list = this.query(pos.x - r - 1, pos.x + r + 1, pos.z - r - 1, pos.z + r + 1, _list);
    let hit = false;
    normalOut.set(0, 0, 0);
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const c of list) {
        if (c.type === 'circle') {
          if (pos.y - r > c.maxY) continue;
          const dx = pos.x - c.x, dz = pos.z - c.z, min = r * 0.6 + c.r;
          const d2 = dx * dx + dz * dz;
          if (d2 >= min * min) continue;
          const d = Math.sqrt(d2) || 1e-4;
          pos.x = c.x + (dx / d) * min;
          pos.z = c.z + (dz / d) * min;
          normalOut.x += dx / d; normalOut.z += dz / d;
          moved = true;
          continue;
        }
        const cx = clamp(pos.x, c.minX, c.maxX);
        const cy = clamp(pos.y, c.minY, c.maxY);
        const cz = clamp(pos.z, c.minZ, c.maxZ);
        const dx = pos.x - cx, dy = pos.y - cy, dz = pos.z - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          pos.x = cx + (dx / d) * r; pos.y = cy + (dy / d) * r; pos.z = cz + (dz / d) * r;
          normalOut.x += dx / d; normalOut.y += dy / d; normalOut.z += dz / d;
        } else {
          const opts = [
            [pos.x - c.minX, -1, 0, 0], [c.maxX - pos.x, 1, 0, 0],
            [pos.z - c.minZ, 0, 0, -1], [c.maxZ - pos.z, 0, 0, 1],
            [c.maxY - pos.y, 0, 1, 0],
          ];
          opts.sort((a, b) => a[0] - b[0]);
          const [, nx, ny, nz] = opts[0];
          if (nx < 0) pos.x = c.minX - r; else if (nx > 0) pos.x = c.maxX + r;
          else if (nz < 0) pos.z = c.minZ - r; else if (nz > 0) pos.z = c.maxZ + r;
          else pos.y = c.maxY + r;
          normalOut.x += nx; normalOut.y += ny; normalOut.z += nz;
        }
        moved = true;
      }
      hit = hit || moved;
      if (!moved) break;
    }
    if (hit) normalOut.normalize();
    return hit;
  }

  /** Луч против коробок (для камеры). Возвращает расстояние до первого пересечения. */
  raycastBoxes(ox, oy, oz, dx, dy, dz, maxDist) {
    const minX = Math.min(ox, ox + dx * maxDist), maxX = Math.max(ox, ox + dx * maxDist);
    const minZ = Math.min(oz, oz + dz * maxDist), maxZ = Math.max(oz, oz + dz * maxDist);
    const list = this.query(minX, maxX, minZ, maxZ, _list2);
    let best = maxDist;
    for (const c of list) {
      if (c.type !== 'box' || c.noCamera) continue;
      let tmin = 0, tmax = best;
      const axes = [[ox, dx, c.minX, c.maxX], [oy, dy, c.minY, c.maxY], [oz, dz, c.minZ, c.maxZ]];
      let ok = true;
      for (const [o, d, mn, mx] of axes) {
        if (Math.abs(d) < 1e-8) { if (o < mn || o > mx) { ok = false; break; } continue; }
        let t1 = (mn - o) / d, t2 = (mx - o) / d;
        if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) { ok = false; break; }
      }
      if (ok && tmin < best) best = tmin;
    }
    return best;
  }
}
const _list = [];
const _list2 = [];
