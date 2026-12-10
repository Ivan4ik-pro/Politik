import * as THREE from 'three';

// ---------- Случайные числа с зерном (город одинаковый при каждом запуске) ----------
export class RNG {
  constructor(seed = 1) { this.s = seed >>> 0; }
  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length) % arr.length]; }
  chance(p) { return this.next() < p; }
}

// ---------- Математика ----------
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export const dampAngle = (a, b, lambda, dt) => a + angleDiff(a, b) * (1 - Math.exp(-lambda * dt));
export function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
export const mod = (a, n) => ((a % n) + n) % n;

// ---------- Текстовые таблички (спрайты) ----------
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Спрайт-вывеска, всегда повёрнутая к камере.
 * text — основной текст, sub — подпись мелким шрифтом.
 */
export function makeLabelSprite(text, { sub = '', accent = '#2ee6a6', height = 3, bg = 'rgba(8,22,36,0.78)', depthTest = true } = {}) {
  const pad = 36;
  const fontMain = 'bold 64px "Segoe UI", system-ui, sans-serif';
  const fontSub = '500 38px "Segoe UI", system-ui, sans-serif';
  const meas = document.createElement('canvas').getContext('2d');
  meas.font = fontMain;
  const wMain = meas.measureText(text).width;
  meas.font = fontSub;
  const wSub = sub ? meas.measureText(sub).width : 0;
  const w = Math.ceil(Math.max(wMain, wSub) + pad * 2);
  const h = sub ? 150 : 104;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  roundRect(ctx, 4, 4, w - 8, h - 8, 26);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = accent;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = fontMain;
  ctx.fillText(text, w / 2, sub ? 58 : h / 2 + 2);
  if (sub) {
    ctx.font = fontSub;
    ctx.fillStyle = accent;
    ctx.fillText(sub, w / 2, 112);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set((w / h) * height, height, 1);
  sprite.renderOrder = 5;
  return sprite;
}

/** Маленькая круглая иконка над головой NPC (эмодзи или символ). */
export function makeIconSprite(symbol, { bg = '#ffffff', fg = '#16324a', size = 1.1, ring = null } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  if (ring) { ctx.lineWidth = 8; ctx.strokeStyle = ring; ctx.stroke(); }
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 70px "Segoe UI Emoji", "Noto Color Emoji", "Apple Color Emoji", system-ui, sans-serif';
  ctx.fillText(symbol, 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(size, size, 1);
  sprite.renderOrder = 6;
  return sprite;
}

// ---------- Объединение статической геометрии по материалам ----------
// Тысячи мелких объектов города склеиваются в несколько больших мешей —
// это сильно экономит вызовы отрисовки.
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _nm = new THREE.Matrix3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _e = new THREE.Euler();
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const UNIT_CYL_LOW = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);

export class GeoBatch {
  constructor() { this.groups = new Map(); }
  _get(mat) {
    let g = this.groups.get(mat);
    if (!g) { g = { pos: [], nor: [], uv: [], idx: [], count: 0 }; this.groups.set(mat, g); }
    return g;
  }
  add(geo, mat, matrix) {
    const g = this._get(mat);
    const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
    _nm.getNormalMatrix(matrix);
    const base = g.count;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      g.pos.push(_v.x, _v.y, _v.z);
      if (n) { _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize(); g.nor.push(_n.x, _n.y, _n.z); }
      else g.nor.push(0, 1, 0);
      if (uv) g.uv.push(uv.getX(i), uv.getY(i)); else g.uv.push(0, 0);
    }
    if (geo.index) { const a = geo.index.array; for (let i = 0; i < a.length; i++) g.idx.push(base + a[i]); }
    else for (let i = 0; i < p.count; i++) g.idx.push(base + i);
    g.count += p.count;
  }
  /** Прямоугольник по 4 точкам (против часовой стрелки, если смотреть со стороны нормали). */
  quad(mat, p0, p1, p2, p3, normal, uv = [0, 0, 1, 0, 1, 1, 0, 1]) {
    const g = this._get(mat);
    const base = g.count;
    for (const p of [p0, p1, p2, p3]) { g.pos.push(p[0], p[1], p[2]); g.nor.push(normal[0], normal[1], normal[2]); }
    g.uv.push(...uv);
    g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    g.count += 4;
  }
  /** Горизонтальный прямоугольник с мировыми UV (для тротуаров, газонов). */
  flat(mat, minX, maxX, minZ, maxZ, y, tile = 4) {
    this.quad(mat, [minX, y, maxZ], [maxX, y, maxZ], [maxX, y, minZ], [minX, y, minZ], [0, 1, 0],
      [minX / tile, -maxZ / tile, maxX / tile, -maxZ / tile, maxX / tile, -minZ / tile, minX / tile, -minZ / tile]);
  }
  /** Параллелепипед с мировыми UV на всех гранях. */
  slab(matTop, matSide, minX, maxX, minZ, maxZ, y0, y1, tile = 4) {
    this.flat(matTop, minX, maxX, minZ, maxZ, y1, tile);
    const sm = matSide || matTop;
    const vy0 = y0 / tile, vy1 = y1 / tile;
    this.quad(sm, [minX, y0, maxZ], [maxX, y0, maxZ], [maxX, y1, maxZ], [minX, y1, maxZ], [0, 0, 1], [minX / tile, vy0, maxX / tile, vy0, maxX / tile, vy1, minX / tile, vy1]);
    this.quad(sm, [maxX, y0, minZ], [minX, y0, minZ], [minX, y1, minZ], [maxX, y1, minZ], [0, 0, -1], [maxX / tile, vy0, minX / tile, vy0, minX / tile, vy1, maxX / tile, vy1]);
    this.quad(sm, [maxX, y0, maxZ], [maxX, y0, minZ], [maxX, y1, minZ], [maxX, y1, maxZ], [1, 0, 0], [maxZ / tile, vy0, minZ / tile, vy0, minZ / tile, vy1, maxZ / tile, vy1]);
    this.quad(sm, [minX, y0, minZ], [minX, y0, maxZ], [minX, y1, maxZ], [minX, y1, minZ], [-1, 0, 0], [minZ / tile, vy0, maxZ / tile, vy0, maxZ / tile, vy1, minZ / tile, vy1]);
  }
  box(mat, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
    _e.set(rx, ry, rz);
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
    this.add(UNIT_BOX, mat, _m);
  }
  cyl(mat, x, y, z, r, h, low = false) {
    _m.compose(_p.set(x, y, z), _q.identity(), _s.set(r * 2, h, r * 2));
    this.add(low ? UNIT_CYL_LOW : UNIT_CYL, mat, _m);
  }
  geo(mat, geometry, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
    _e.set(rx, ry, rz);
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
    this.add(geometry, mat, _m);
  }
  /** Забрать склеенную геометрию одного материала (без создания меша). */
  takeGeometry(mat) {
    const g = this.groups.get(mat);
    const geo = new THREE.BufferGeometry();
    if (!g) return geo;
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    geo.setIndex(g.idx);
    geo.computeBoundingSphere();
    this.groups.delete(mat);
    return geo;
  }
  build(parent, { castShadow = true, receiveShadow = true } = {}) {
    const meshes = [];
    for (const [mat, g] of this.groups) {
      if (!g.count) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
      geo.setIndex(g.idx);
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = mat.userData.noShadow ? false : castShadow;
      mesh.receiveShadow = receiveShadow;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.groups.clear();
    return meshes;
  }
}

// ---------- Замкнутый маршрут (для машин, пешеходов, монорельса) ----------
export class PathLoop {
  /** points — массив [x, y, z] замкнутой ломаной (последняя точка не повторяет первую). */
  constructor(points, step = 0.5) {
    const n = points.length;
    const cum = [0];
    for (let i = 0; i < n; i++) {
      const a = points[i], b = points[(i + 1) % n];
      cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    const L = cum[n];
    const count = Math.max(4, Math.round(L / step));
    this.length = L;
    this.step = L / count;
    this.n = count;
    this.pts = new Float32Array(count * 3);
    let seg = 0;
    for (let k = 0; k < count; k++) {
      const s = k * this.step;
      while (seg < n - 1 && cum[seg + 1] < s) seg++;
      const a = points[seg], b = points[(seg + 1) % n];
      const segLen = cum[seg + 1] - cum[seg];
      const t = segLen > 1e-6 ? (s - cum[seg]) / segLen : 0;
      this.pts[k * 3] = a[0] + (b[0] - a[0]) * t;
      this.pts[k * 3 + 1] = a[1] + (b[1] - a[1]) * t;
      this.pts[k * 3 + 2] = a[2] + (b[2] - a[2]) * t;
    }
  }
  getPoint(s, out) {
    const f = mod(s, this.length) / this.step;
    const i = Math.floor(f) % this.n, j = (i + 1) % this.n, t = f - Math.floor(f);
    const p = this.pts;
    return out.set(
      p[i * 3] + (p[j * 3] - p[i * 3]) * t,
      p[i * 3 + 1] + (p[j * 3 + 1] - p[i * 3 + 1]) * t,
      p[i * 3 + 2] + (p[j * 3 + 2] - p[i * 3 + 2]) * t);
  }
  getTangent(s, out, d = 1) {
    const a = this.getPoint(s - d, _tA), b = this.getPoint(s + d, _tB);
    return out.subVectors(b, a).normalize();
  }
}
const _tA = new THREE.Vector3();
const _tB = new THREE.Vector3();

/** Скруглённый многоугольник: corners = [[x,z],...], радиус скругления r. */
export function roundedLoop(corners, r, y, seg = 8) {
  const out = [];
  const n = corners.length;
  for (let i = 0; i < n; i++) {
    const prev = corners[(i - 1 + n) % n], c = corners[i], next = corners[(i + 1) % n];
    let dinx = c[0] - prev[0], dinz = c[1] - prev[1];
    const lin = Math.hypot(dinx, dinz); dinx /= lin; dinz /= lin;
    let doutx = next[0] - c[0], doutz = next[1] - c[1];
    const lout = Math.hypot(doutx, doutz); doutx /= lout; doutz /= lout;
    const rr = Math.min(r, lin / 2 - 0.01, lout / 2 - 0.01);
    const p0x = c[0] - dinx * rr, p0z = c[1] - dinz * rr;
    const p2x = c[0] + doutx * rr, p2z = c[1] + doutz * rr;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, u = 1 - t;
      out.push([u * u * p0x + 2 * u * t * c[0] + t * t * p2x, y, u * u * p0z + 2 * u * t * c[1] + t * t * p2z]);
    }
  }
  return out;
}

export function disposeObject(obj) {
  obj.traverse((o) => {
    if (o.geometry && !o.isSprite && !o.geometry.userData.shared) o.geometry.dispose();
    if (o.material && !Array.isArray(o.material) && !o.material.userData.shared) {
      if (o.material.map && !o.material.map.userData?.shared) o.material.map.dispose();
      o.material.dispose();
    }
  });
}
