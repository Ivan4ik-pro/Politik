import * as THREE from 'three';
import {
  BLOCK, ROAD, CELL, N, SIDEWALK_H, INNER, ROAD_Y, CITY_HALF, blockCenter, roadLine,
} from '../config.js';
import { GeoBatch, RNG, makeLabelSprite } from '../utils.js';
import { M, facadeMaterial, WALL_COLORS, GLASS_COLORS } from './materials.js';
import { BAY, FLOOR } from './textures.js';

// Карта кварталов: строки — j (север → юг), столбцы — i (запад → восток).
export const LAYOUT = [
  ['towers', 'towers', 'perimeter', 'bigpark', 'perimeter', 'lots', 'perimeter'],
  ['towers', 'perimeter', 'ecohub', 'perimeter', 'lots', 'park', 'perimeter'],
  ['perimeter', 'park', 'townhall', 'wellbeing', 'perimeter', 'perimeter', 'lots'],
  ['park', 'vertiport', 'perimeter', 'plaza', 'robolab', 'perimeter', 'energyhub'],
  ['perimeter', 'lots', 'vfarm', 'perimeter', 'park', 'medcenter', 'perimeter'],
  ['lots', 'perimeter', 'newsquare', 'park', 'perimeter', 'lots', 'park'],
  ['perimeter', 'park', 'perimeter', 'lots', 'perimeter', 'perimeter', 'lots'],
];

const HB = BLOCK / 2;          // 22
const SW_EDGE = HB - 0.8;      // линия деревьев и фонарей у бордюра
const Y0 = SIDEWALK_H;

export function buildCity(scene, colliders, trees) {
  const rng = new RNG(2050);
  const batch = new GeoBatch();
  const city = {
    blocks: [],
    places: {},
    spots: {},
    map: { buildings: [], parks: [], water: [], plazas: [], pads: [] },
    labels: [],
    dynamic: {},
  };

  // ---------------- Вспомогательные функции ----------------
  function facadeQuads(mat, x, z, w, d, yb, yt, vb, vt) {
    const nw = Math.max(1, Math.round(w / BAY)), nd = Math.max(1, Math.round(d / BAY));
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    batch.quad(mat, [x0, yb, z1], [x1, yb, z1], [x1, yt, z1], [x0, yt, z1], [0, 0, 1], [0, vb, nw, vb, nw, vt, 0, vt]);
    batch.quad(mat, [x1, yb, z0], [x0, yb, z0], [x0, yt, z0], [x1, yt, z0], [0, 0, -1], [0, vb, nw, vb, nw, vt, 0, vt]);
    batch.quad(mat, [x1, yb, z1], [x1, yb, z0], [x1, yt, z0], [x1, yt, z1], [1, 0, 0], [0, vb, nd, vb, nd, vt, 0, vt]);
    batch.quad(mat, [x0, yb, z0], [x0, yb, z1], [x0, yt, z1], [x0, yt, z0], [-1, 0, 0], [0, vb, nd, vb, nd, vt, 0, vt]);
  }

  function gableRoof(x, z, w, d, top, mat, endMat) {
    const along = w >= d; // конёк вдоль X?
    const rh = Math.min(w, d) * 0.38;
    const o = 0.35; // свес
    if (along) {
      const x0 = x - w / 2 - o, x1 = x + w / 2 + o, z0 = z - d / 2 - o, z1 = z + d / 2 + o;
      const ns = new THREE.Vector3(0, d / 2, rh).normalize();
      const nn = new THREE.Vector3(0, d / 2, -rh).normalize();
      batch.quad(mat, [x0, top, z1], [x1, top, z1], [x1, top + rh, z], [x0, top + rh, z], [ns.x, ns.y, ns.z]);
      batch.quad(mat, [x1, top, z0], [x0, top, z0], [x0, top + rh, z], [x1, top + rh, z], [nn.x, nn.y, nn.z]);
      const ex0 = x - w / 2, ex1 = x + w / 2, ez0 = z - d / 2, ez1 = z + d / 2;
      batch.quad(endMat, [ex1, top, ez1], [ex1, top, ez0], [ex1, top + rh, z], [ex1, top + rh, z], [1, 0, 0]);
      batch.quad(endMat, [ex0, top, ez0], [ex0, top, ez1], [ex0, top + rh, z], [ex0, top + rh, z], [-1, 0, 0]);
    } else {
      const x0 = x - w / 2 - o, x1 = x + w / 2 + o, z0 = z - d / 2 - o, z1 = z + d / 2 + o;
      const ne = new THREE.Vector3(rh, w / 2, 0).normalize();
      const nw = new THREE.Vector3(-rh, w / 2, 0).normalize();
      batch.quad(mat, [x1, top, z1], [x1, top, z0], [x, top + rh, z0], [x, top + rh, z1], [ne.x, ne.y, ne.z]);
      batch.quad(mat, [x0, top, z0], [x0, top, z1], [x, top + rh, z1], [x, top + rh, z0], [nw.x, nw.y, nw.z]);
      const ex0 = x - w / 2, ex1 = x + w / 2, ez0 = z - d / 2, ez1 = z + d / 2;
      batch.quad(endMat, [ex0, top, ez1], [ex1, top, ez1], [x, top + rh, ez1], [x, top + rh, ez1], [0, 0, 1]);
      batch.quad(endMat, [ex1, top, ez0], [ex0, top, ez0], [x, top + rh, ez0], [x, top + rh, ez0], [0, 0, -1]);
    }
    return rh;
  }

  /** Здание-коробка с фасадом, крышей и (по желанию) вертикальным садом. */
  function building(o) {
    const {
      x, z, w, d, floors, style = 'classic', wall = WALL_COLORS[0], roof = 'green', y0 = Y0,
      shop = false, greenFacade = false, cornice = true, minimap = 'building', label = null,
    } = o;
    const h = floors * FLOOR;
    const top = y0 + h;
    const mat = facadeMaterial(style, wall);
    if (shop && floors > 1) {
      facadeQuads(facadeMaterial('shop', '#2b2f33'), x, z, w, d, y0, y0 + FLOOR, 0, 1);
      facadeQuads(mat, x, z, w, d, y0 + FLOOR, top, 1, floors);
    } else {
      facadeQuads(mat, x, z, w, d, y0, top, 0, floors);
    }
    let roofTop = top;
    if (roof === 'gable') {
      roofTop = top + gableRoof(x, z, w, d, top, M.terracotta, M.cornice);
      batch.flat(M.dark, x - w / 2, x + w / 2, z - d / 2, z + d / 2, top - 0.01, 4);
    } else {
      const roofMat = roof === 'green' ? M.roofGreen : M.roofGravel;
      batch.flat(roofMat, x - w / 2, x + w / 2, z - d / 2, z + d / 2, top, 4);
      if (cornice) {
        const t = 0.35, ch = 0.7;
        batch.box(M.cornice, x, top + ch / 2 - 0.15, z - d / 2 + t / 2 - 0.15, w + 0.3, ch, t);
        batch.box(M.cornice, x, top + ch / 2 - 0.15, z + d / 2 - t / 2 + 0.15, w + 0.3, ch, t);
        batch.box(M.cornice, x - w / 2 + t / 2 - 0.15, top + ch / 2 - 0.15, z, t, ch, d - 0.4);
        batch.box(M.cornice, x + w / 2 - t / 2 + 0.15, top + ch / 2 - 0.15, z, t, ch, d - 0.4);
      }
      if (roof === 'green') {
        const n = Math.max(1, Math.floor((w * d) / 60));
        for (let k = 0; k < n; k++) {
          const bx = x + (rng.next() - 0.5) * (w - 3), bz = z + (rng.next() - 0.5) * (d - 3);
          trees.add(bx, top, bz, rng.chance(0.25) && w > 9 && d > 9 ? 'round' : 'bush', 0.55 + rng.next() * 0.4);
        }
      } else if (roof === 'solar') {
        const rows = Math.max(1, Math.floor((d - 2) / 2.6));
        for (let r = 0; r < rows; r++) {
          const pz = z - d / 2 + 1.6 + r * 2.6;
          batch.box(M.solarPanel, x, top + 0.55, pz, w - 2.2, 0.08, 1.7, 0, -0.45);
          batch.box(M.metal, x, top + 0.25, pz + 0.5, w - 2.4, 0.5, 0.1);
        }
      }
    }
    if (greenFacade && floors >= 3) {
      // балконы с растениями — «вертикальный лес»
      for (let f = 1; f < floors; f++) {
        const yy = y0 + f * FLOOR;
        const alongX = w >= d;
        const len = (alongX ? w : d) * 0.86;
        const off = (alongX ? d : w) / 2 + 0.45;
        for (const sgn of [-1, 1]) {
          if (alongX) {
            batch.box(M.concrete, x, yy, z + sgn * off, len, 0.18, 0.9);
            batch.box(f % 2 ? M.leaf : M.leafDark, x, yy + 0.38, z + sgn * (off + 0.12), len * 0.95, 0.6, 0.55);
          } else {
            batch.box(M.concrete, x + sgn * off, yy, z, 0.9, 0.18, len);
            batch.box(f % 2 ? M.leaf : M.leafDark, x + sgn * (off + 0.12), yy + 0.38, z, 0.55, 0.6, len * 0.95);
          }
        }
      }
    }
    const c = colliders.addBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, roofTop, 0, 'building');
    if (minimap) city.map.buildings.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, kind: minimap, h: roofTop });
    if (label) addLabel(label.text, label.sub, x, roofTop + 4, z, label.accent, label.height);
    return { top: roofTop, collider: c };
  }

  function addLabel(text, sub, x, y, z, accent = '#2ee6a6', height = 3.2) {
    const s = makeLabelSprite(text, { sub, accent, height });
    s.position.set(x, y, z);
    scene.add(s);
    city.labels.push(s);
    return s;
  }

  function tree(x, z, type = 'round', scale = 1, y = Y0) {
    trees.add(x, y, z, type, scale);
    if (type !== 'bush') colliders.addCircle(x, z, 0.35 * scale, 6, 'tree');
  }

  function lamp(x, z, dirX, dirZ, y = Y0) {
    batch.cyl(M.lampPole, x, y + 2.6, z, 0.07, 5.2, true);
    batch.box(M.lampPole, x + dirX * 0.5, y + 5.15, z + dirZ * 0.5, dirX ? 1.0 : 0.07, 0.07, dirZ ? 1.0 : 0.07);
    batch.box(M.lampHead, x + dirX * 1.0, y + 5.05, z + dirZ * 1.0, dirX ? 0.6 : 0.28, 0.1, dirZ ? 0.6 : 0.28);
    colliders.addCircle(x, z, 0.18, 5, 'lamp');
  }

  function bench(x, z, ry = 0, y = Y0) {
    const c = Math.cos(ry), s = Math.sin(ry);
    batch.box(M.benchWood, x, y + 0.48, z, 1.8, 0.08, 0.5, ry);
    batch.box(M.benchWood, x - s * 0.24, y + 0.8, z - c * 0.24, 1.8, 0.4, 0.07, ry);
    batch.box(M.lampPole, x + c * 0.75, y + 0.24, z - s * 0.75, 0.08, 0.48, 0.45, ry);
    batch.box(M.lampPole, x - c * 0.75, y + 0.24, z + s * 0.75, 0.08, 0.48, 0.45, ry);
    colliders.addCircle(x, z, 0.75, 1, 'bench');
  }

  function flowerBed(x, z, w, d, y = Y0) {
    batch.box(M.planter, x, y + 0.25, z, w, 0.5, d);
    const mats = [M.flowerPink, M.flowerYellow, M.flowerPurple, M.leaf];
    const nx = Math.max(1, Math.floor(w / 0.7)), nz = Math.max(1, Math.floor(d / 0.7));
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      const px = x - w / 2 + (a + 0.5) * (w / nx), pz = z - d / 2 + (b + 0.5) * (d / nz);
      batch.box(mats[(((a * 3 + b * 7 + Math.floor(x)) % mats.length) + mats.length) % mats.length], px, y + 0.62, pz, 0.45, 0.3, 0.45, (a + b) * 0.7);
    }
    colliders.addBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0.8, 0, 'bed');
  }

  function pond(x, z, r, y = Y0) {
    batch.geo(M.sand, new THREE.CylinderGeometry(r + 0.8, r + 0.8, 0.06, 28), x, y + 0.01, z);
    batch.geo(M.water, new THREE.CylinderGeometry(r, r, 0.06, 28), x, y + 0.04, z);
    colliders.addCircle(x, z, r, 0.5, 'water');
    city.map.water.push({ x, z, r });
  }

  function blockBase(cx, cz, innerMat, tile = 4) {
    // тротуар-рамка
    batch.flat(M.paving, cx - HB, cx + HB, cz - HB, cz - INNER, Y0, 4);
    batch.flat(M.paving, cx - HB, cx + HB, cz + INNER, cz + HB, Y0, 4);
    batch.flat(M.paving, cx - HB, cx - INNER, cz - INNER, cz + INNER, Y0, 4);
    batch.flat(M.paving, cx + INNER, cx + HB, cz - INNER, cz + INNER, Y0, 4);
    batch.flat(innerMat, cx - INNER, cx + INNER, cz - INNER, cz + INNER, Y0, tile);
    // бордюр
    const x0 = cx - HB, x1 = cx + HB, z0 = cz - HB, z1 = cz + HB, y = ROAD_Y - 0.02;
    batch.quad(M.curb, [x0, y, z1], [x1, y, z1], [x1, Y0, z1], [x0, Y0, z1], [0, 0, 1]);
    batch.quad(M.curb, [x1, y, z0], [x0, y, z0], [x0, Y0, z0], [x1, Y0, z0], [0, 0, -1]);
    batch.quad(M.curb, [x1, y, z1], [x1, y, z0], [x1, Y0, z0], [x1, Y0, z1], [1, 0, 0]);
    batch.quad(M.curb, [x0, y, z0], [x0, y, z1], [x0, Y0, z1], [x0, Y0, z0], [-1, 0, 0]);
  }

  function streetFurniture(cx, cz) {
    // деревья и фонари вдоль тротуаров
    const sides = [
      [0, -1], [0, 1], [-1, 0], [1, 0],
    ];
    for (const [sx, sz] of sides) {
      for (const t of [-16.5, -5.5, 5.5, 16.5]) {
        const x = sx ? cx + sx * SW_EDGE : cx + t;
        const z = sz ? cz + sz * SW_EDGE : cz + t;
        tree(x, z, rng.chance(0.12) ? 'blossom' : 'round', 0.75 + rng.next() * 0.2);
      }
      for (const t of [-11, 11]) {
        const x = sx ? cx + sx * SW_EDGE : cx + t;
        const z = sz ? cz + sz * SW_EDGE : cz + t;
        lamp(x, z, sx, sz);
      }
    }
  }

  const pickWall = () => rng.pick(WALL_COLORS);
  const pickRoof = () => { const r = rng.next(); return r < 0.55 ? 'green' : r < 0.8 ? 'solar' : 'gravel'; };

  // ---------------- Типы кварталов ----------------
  const gen = {
    perimeter(cx, cz, b) {
      blockBase(cx, cz, M.grass);
      const historic = b.i <= 2 && b.j >= 1 && b.j <= 4;
      const strip = (x0, x1, z0, z1, alongX) => {
        const len = alongX ? x1 - x0 : z1 - z0;
        const parts = len > 20 ? rng.int(2, 3) : 1;
        let cuts = [0];
        for (let p = 1; p < parts; p++) cuts.push((len * p) / parts + rng.range(-2, 2));
        cuts.push(len);
        for (let p = 0; p < parts; p++) {
          const a = cuts[p], c = cuts[p + 1];
          const floors = historic ? rng.int(3, 5) : rng.int(4, 7);
          const style = historic ? 'classic' : rng.chance(0.65) ? 'classic' : 'modern';
          const x = alongX ? x0 + (a + c) / 2 : (x0 + x1) / 2;
          const z = alongX ? (z0 + z1) / 2 : z0 + (a + c) / 2;
          const w = alongX ? c - a : x1 - x0;
          const d = alongX ? z1 - z0 : c - a;
          building({
            x, z, w, d, floors, style, wall: pickWall(),
            roof: historic && floors <= 4 && rng.chance(0.7) ? 'gable' : pickRoof(),
            shop: rng.chance(0.5), greenFacade: !historic && rng.chance(0.25),
          });
        }
      };
      strip(cx - INNER, cx + INNER, cz - INNER, cz - 8, true);
      strip(cx - INNER, cx + INNER, cz + 8, cz + INNER, true);
      strip(cx - INNER, cx - 8, cz - 4, cz + 4, false);
      strip(cx + 8, cx + INNER, cz - 4, cz + 4, false);
      // двор
      tree(cx - 3, cz - 2, 'round', 0.9);
      tree(cx + 3.5, cz + 2.5, rng.chance(0.3) ? 'blossom' : 'round', 0.85);
      trees.add(cx + 4, Y0, cz - 4, 'bush', 0.8);
      trees.add(cx - 4.5, Y0, cz + 4, 'bush', 0.7);
      bench(cx, cz + 5.5, 0);
      city.map.parks.push({ minX: cx - 8, maxX: cx + 8, minZ: cz - 8, maxZ: cz + 8 });
      streetFurniture(cx, cz);
    },

    lots(cx, cz) {
      blockBase(cx, cz, M.grass);
      for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const w = rng.range(11, 14), d = rng.range(11, 14);
        const style = rng.pick(['modern', 'modern', 'classic', 'wood']);
        building({
          x: cx + qx * 9.2, z: cz + qz * 9.2, w, d, floors: rng.int(3, 8), style, wall: pickWall(),
          roof: pickRoof(), shop: rng.chance(0.4), greenFacade: rng.chance(0.3),
        });
      }
      tree(cx, cz, 'round', 0.8);
      trees.add(cx, Y0, cz - 9, 'bush', 0.8);
      trees.add(cx, Y0, cz + 9, 'bush', 0.8);
      trees.add(cx - 9, Y0, cz, 'bush', 0.8);
      trees.add(cx + 9, Y0, cz, 'bush', 0.8);
      streetFurniture(cx, cz);
    },

    towers(cx, cz) {
      blockBase(cx, cz, M.paving);
      const podH = 2;
      const pod = building({ x: cx, z: cz, w: 32, d: 32, floors: podH, style: 'modern', wall: '#dfe5e8', roof: 'green', shop: true });
      const tw = rng.range(14, 17), td = rng.range(14, 17);
      const floors = rng.int(14, 24);
      const ox = rng.range(-5, 5), oz = rng.range(-5, 5);
      building({
        x: cx + ox, z: cz + oz, w: tw, d: td, floors, style: 'glass', wall: rng.pick(GLASS_COLORS),
        roof: rng.chance(0.5) ? 'solar' : 'gravel', y0: pod.top, greenFacade: rng.chance(0.45), minimap: 'tower',
      });
      // деревья на подиуме (только там, где нет башни)
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const x = cx + Math.cos(a) * 14, z = cz + Math.sin(a) * 14;
        if (Math.abs(x - (cx + ox)) < tw / 2 + 1.5 && Math.abs(z - (cz + oz)) < td / 2 + 1.5) continue;
        trees.add(x, pod.top, z, rng.chance(0.5) ? 'round' : 'bush', 0.65);
      }
      streetFurniture(cx, cz);
    },

    park(cx, cz, b, big = false) {
      blockBase(cx, cz, M.grass);
      city.map.parks.push({ minX: cx - INNER, maxX: cx + INNER, minZ: cz - INNER, maxZ: cz + INNER });
      batch.flat(M.path, cx - INNER, cx + INNER, cz - 1.3, cz + 1.3, Y0 + 0.01, 4);
      batch.flat(M.path, cx - 1.3, cx + 1.3, cz - INNER, cz + INNER, Y0 + 0.01, 4);
      const hasPond = big || rng.chance(0.6);
      const px = big ? cx + 8.5 : cx + 9 * (rng.chance(0.5) ? 1 : -1);
      const pz = big ? cz - 8.5 : cz + 9 * (rng.chance(0.5) ? 1 : -1);
      const pr = big ? 6 : 4.2;
      if (hasPond) pond(px, pz, pr);
      const placed = [];
      const count = big ? 30 : 18;
      let attempts = 0;
      while (placed.length < count && attempts++ < 400) {
        const x = cx + rng.range(-16.5, 16.5), z = cz + rng.range(-16.5, 16.5);
        if (Math.abs(x - cx) < 2.6 || Math.abs(z - cz) < 2.6) continue;
        if (hasPond && Math.hypot(x - px, z - pz) < pr + 2.5) continue;
        if (Math.abs(x - (cx + 4)) < 3 && Math.abs(z - (cz + 4)) < 3) continue; // клумба
        if (big && Math.abs(x - (cx - 9)) < 4.5 && Math.abs(z - (cz - 9)) < 4.5) continue; // беседка
        if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 3.4)) continue;
        placed.push([x, z]);
        const r = rng.next();
        const type = r < 0.45 ? 'round' : r < 0.6 ? 'blossom' : r < 0.78 ? 'cone' : r < 0.9 ? 'tall' : 'bush';
        tree(x, z, type, 0.8 + rng.next() * 0.45);
      }
      bench(cx + 5, cz - 2.2, 0);
      bench(cx - 5, cz + 2.2, Math.PI);
      bench(cx - 2.2, cz - 6, Math.PI / 2);
      flowerBed(cx + 4, cz + 4, 2.4, 2.4);
      streetFurniture(cx, cz);
    },

    bigpark(cx, cz, b) {
      gen.park(cx, cz, b, true);
      // беседка
      const x = cx - 9, z = cz - 9;
      for (const [a, c] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) batch.cyl(M.white, x + a, Y0 + 1.4, z + c, 0.15, 2.8, true);
      batch.geo(M.terracotta, new THREE.ConeGeometry(3.2, 1.6, 4), x, Y0 + 3.6, z, Math.PI / 4);
      colliders.addCircle(x, z, 2.2, 3.5, 'gazebo');
      addLabel('ЦЕНТРАЛЬНЫЙ ПАРК', 'Зелёные лёгкие города', cx, 12, cz, '#7ddc6b', 2.6);
    },

    plaza(cx, cz) {
      blockBase(cx, cz, M.plaza, 6);
      city.map.plazas.push({ minX: cx - INNER, maxX: cx + INNER, minZ: cz - INNER, maxZ: cz + INNER });
      // фонтан
      batch.geo(M.stone, new THREE.CylinderGeometry(5, 5.2, 0.7, 32), cx, Y0 + 0.35, cz);
      batch.geo(M.water, new THREE.CylinderGeometry(4.6, 4.6, 0.1, 32), cx, Y0 + 0.66, cz);
      batch.geo(M.stone, new THREE.CylinderGeometry(0.7, 0.9, 2.2, 16), cx, Y0 + 1.1, cz);
      batch.geo(M.stone, new THREE.CylinderGeometry(1.9, 1.2, 0.35, 24), cx, Y0 + 2.35, cz);
      colliders.addCircle(cx, cz, 5.3, 1.2, 'fountain');
      // 12 золотых звёзд — символ Европы
      const star = new THREE.Shape();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
        const r = k % 2 ? 0.32 : 0.8;
        if (k === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r); else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const starGeo = new THREE.ShapeGeometry(star);
      starGeo.rotateX(-Math.PI / 2);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        batch.geo(M.goldFlat, starGeo, cx + Math.cos(a) * 8.5, Y0 + 0.02, cz + Math.sin(a) * 8.5, -a - Math.PI / 2);
      }
      // голографический глобус
      const globe = new THREE.Group();
      const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(2.3, 2), M.holo);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.05, 6, 64), new THREE.MeshBasicMaterial({ color: '#ffd84d' }));
      ring.rotation.x = Math.PI / 2.4;
      globe.add(sphere, ring);
      globe.position.set(cx, Y0 + 6.2, cz);
      scene.add(globe);
      city.dynamic.globe = globe;
      // струя фонтана
      const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.35, 2.2, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: '#cfefff', transparent: true, opacity: 0.6, depthWrite: false }));
      jet.position.set(cx, Y0 + 3.6, cz);
      scene.add(jet);
      city.dynamic.jet = jet;
      // скамейки по диагоналям
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 4 + (k * Math.PI) / 2;
        bench(cx + Math.cos(a) * 12, cz + Math.sin(a) * 12, -a - Math.PI / 2);
      }
      // кольцо деревьев (с проходами по осям)
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2 + Math.PI / 16;
        const deg = ((a * 180) / Math.PI) % 90;
        if (deg < 14 || deg > 76) continue;
        tree(cx + Math.cos(a) * 15.6, cz + Math.sin(a) * 15.6, k % 3 === 0 ? 'blossom' : 'round', 0.85);
      }
      for (const [fx, fz] of [[-13, -13], [13, -13], [-13, 13], [13, 13]]) flowerBed(cx + fx, cz + fz, 3, 3);
      // терминал «Биржа профессий»
      const tx = cx + 5, tz = cz + 12;
      batch.box(M.dark, tx, Y0 + 0.1, tz, 1.4, 0.2, 0.9);
      batch.box(M.white, tx, Y0 + 1.1, tz, 0.55, 2.0, 0.45);
      batch.box(M.glowCyan, tx, Y0 + 1.75, tz + 0.12, 1.25, 0.85, 0.08, 0, -0.35);
      colliders.addCircle(tx, tz, 0.75, 2.2, 'terminal');
      city.places.terminal = { x: tx, z: tz + 1.8 };
      addLabel('БИРЖА ПРОФЕССИЙ', 'нажми E — выбрать работу', tx, Y0 + 3.6, tz, '#ffd84d', 1.6);
      addLabel('ПЛОЩАДЬ ЕВРОПЫ', 'центр города', cx, Y0 + 11, cz, '#ffd84d', 2.8);
      city.places.spawn = { x: cx, z: cz + 16.5, yaw: 0 };
      streetFurniture(cx, cz);
    },

    robolab(cx, cz) {
      blockBase(cx, cz, M.paving);
      building({ x: cx + 6, z: cz, w: 20, d: 28, floors: 4, style: 'modern', wall: '#e8eef3', roof: 'solar', minimap: 'special',
        label: { text: 'РОБОЛАБ', sub: 'Инженерия роботов', accent: '#4fc3f7' } });
      // вход
      const fx = cx - 4 - 0.03;
      batch.quad(M.darkGlass, [fx, Y0, cz - 1.6], [fx, Y0, cz + 1.6], [fx, Y0 + 2.8, cz + 1.6], [fx, Y0 + 2.8, cz - 1.6], [-1, 0, 0]);
      batch.box(M.glowCyan, fx - 0.05, Y0 + 2.95, cz, 0.1, 0.12, 3.6);
      // скульптура-манипулятор
      const sx = cx - 12, sz = cz - 9;
      batch.cyl(M.dark, sx, Y0 + 0.3, sz, 1.0, 0.6);
      batch.box(M.planter, sx, Y0 + 1.8, sz, 0.5, 2.6, 0.5, 0, 0, 0.25);
      batch.box(M.planter, sx - 0.9, Y0 + 3.3, sz, 0.4, 2.2, 0.4, 0, 0, 1.2);
      batch.box(M.dark, sx - 1.9, Y0 + 3.0, sz, 0.35, 0.6, 0.6);
      colliders.addCircle(sx, sz, 1.2, 4, 'statue');
      // площадки зарядки роботов
      for (let k = 0; k < 3; k++) batch.geo(M.glowCyan, new THREE.CylinderGeometry(0.8, 0.8, 0.04, 20), cx - 12, Y0 + 0.02, cz + 4 + k * 4);
      city.places.robolab = { x: cx - 6.5, z: cz, name: 'Роболаб' };
      tree(cx - 15, cz + 15, 'round', 0.9);
      tree(cx - 15, cz - 15, 'round', 0.9);
      streetFurniture(cx, cz);
    },

    wellbeing(cx, cz) {
      blockBase(cx, cz, M.grass);
      building({ x: cx, z: cz - 11, w: 28, d: 12, floors: 2, style: 'wood', wall: '#c8a27a', roof: 'green', minimap: 'special',
        label: { text: 'ЦЕНТР БЛАГОПОЛУЧИЯ', sub: 'Психологическая поддержка', accent: '#ff9ff3' } });
      batch.flat(M.path, cx - 1.5, cx + 1.5, cz - 5, cz + INNER, Y0 + 0.01, 4);
      batch.quad(M.darkGlass, [cx - 1.5, Y0, cz - 4.97], [cx + 1.5, Y0, cz - 4.97], [cx + 1.5, Y0 + 2.7, cz - 4.97], [cx - 1.5, Y0 + 2.7, cz - 4.97], [0, 0, 1]);
      pond(cx + 9, cz + 9, 3.2);
      flowerBed(cx - 6, cz + 2, 4, 1.6);
      flowerBed(cx + 6, cz + 1, 3, 1.6);
      flowerBed(cx - 10, cz + 12, 2.5, 2.5);
      bench(cx - 5, cz + 8, Math.PI / 2);
      bench(cx + 4, cz + 13, Math.PI);
      tree(cx - 13, cz + 6, 'blossom', 1);
      tree(cx - 13, cz + 15, 'round', 1);
      tree(cx + 14, cz + 1, 'tall', 1);
      tree(cx + 3, cz + 6, 'blossom', 0.8);
      city.map.parks.push({ minX: cx - INNER, maxX: cx + INNER, minZ: cz - 5, maxZ: cz + INNER });
      city.places.wellbeing = { x: cx, z: cz - 2.5, name: 'Центр благополучия' };
      streetFurniture(cx, cz);
    },

    vertiport(cx, cz) {
      blockBase(cx, cz, M.paving);
      building({ x: cx - 14.5, z: cz, w: 7, d: 28, floors: 2, style: 'glass', wall: '#3f7f80', roof: 'green', minimap: 'special',
        label: { text: 'ВЕРТИПОРТ', sub: 'Аэротакси', accent: '#feca57' } });
      padAt(cx + 2, cz, 8.5);
      city.places.vertiport = { x: cx + 2, z: cz, yaw: 0, name: 'Вертипорт' };
      streetFurniture(cx, cz);
    },

    medcenter(cx, cz) {
      blockBase(cx, cz, M.paving);
      building({ x: cx + 7.5, z: cz, w: 17, d: 30, floors: 5, style: 'modern', wall: '#f4f7f6', roof: 'green', minimap: 'special', greenFacade: true,
        label: { text: '✚ МЕДЦЕНТР', sub: 'Площадка аэротакси', accent: '#2ee6a6' } });
      padAt(cx - 9.5, cz, 6.5);
      city.places.medPad = { x: cx - 9.5, z: cz, name: 'Медцентр' };
      streetFurniture(cx, cz);
    },

    vfarm(cx, cz) {
      blockBase(cx, cz, M.paving);
      building({ x: cx + 6, z: cz - 4, w: 16, d: 16, floors: 12, style: 'farm', wall: '#4f7d6a', roof: 'green', minimap: 'special',
        label: { text: 'ВЕРТИКАЛЬНАЯ ФЕРМА', sub: 'Еда рядом с домом', accent: '#7ddc6b' } });
      const racks = [];
      for (const rz of [-13, -5, 3, 11]) {
        const x = cx - 11, z = cz + rz;
        batch.box(M.metal, x, Y0 + 1.1, z, 6, 2.2, 0.12);
        for (const sy of [0.5, 1.2, 1.9]) {
          batch.box(M.white, x, Y0 + sy, z, 6, 0.08, 1.3);
          batch.box(M.leaf, x, Y0 + sy + 0.2, z, 5.6, 0.3, 1.0);
        }
        for (const ex of [-3, 3]) batch.box(M.metal, x + ex, Y0 + 1.1, z, 0.1, 2.2, 1.3);
        colliders.addBox(x - 3.1, x + 3.1, z - 0.7, z + 0.7, 2.3, 0, 'rack');
        racks.push({ x, z, spot: { x, z: z + 2.4 } });
      }
      city.spots.racks = racks;
      tree(cx + 14, cz + 14, 'round', 0.9);
      flowerBed(cx + 5, cz + 12, 6, 2);
      city.places.vfarm = { x: cx - 4.5, z: cz - 4, name: 'Вертикальная ферма' };
      streetFurniture(cx, cz);
    },

    newsquare(cx, cz) {
      blockBase(cx, cz, M.soil);
      batch.flat(M.path, cx - INNER, cx + INNER, cz - 1.3, cz + 1.3, Y0 + 0.01, 4);
      batch.flat(M.path, cx - 1.3, cx + 1.3, cz + 1.3, cz + INNER, Y0 + 0.01, 4);
      bench(cx - 6, cz + 2.4, Math.PI);
      bench(cx + 6, cz - 2.4, 0);
      trees.add(cx - 15, Y0, cz - 15, 'bush', 0.6);
      trees.add(cx + 15, Y0, cz + 15, 'bush', 0.6);
      city.spots.planting = [[-10, -9], [0, -9], [10, -9], [-10, 9], [10, 9]].map(([a, c]) => ({ x: cx + a, z: cz + c }));
      city.places.newsquare = { x: cx, z: cz, name: 'Новый сквер' };
      addLabel('НОВЫЙ СКВЕР', 'здесь будут деревья', cx, 7, cz, '#7ddc6b', 2.2);
      streetFurniture(cx, cz);
    },

    ecohub(cx, cz) {
      blockBase(cx, cz, M.paving);
      building({ x: cx - 7, z: cz - 9, w: 20, d: 16, floors: 3, style: 'wood', wall: '#b88d62', roof: 'solar', minimap: 'special',
        label: { text: 'ЭКО-ХАБ', sub: 'Переработка и ремонт', accent: '#7ddc6b' } });
      const bins = ['#ffd23f', '#9aa5b1', '#3cb371', '#3b82f6', '#8b5a2b', '#e74c3c'];
      bins.forEach((col, k) => {
        const m = new THREE.MeshLambertMaterial({ color: col });
        m.userData.shared = true;
        const x = cx + 4 + k * 2.1, z = cz + 10;
        batch.box(m, x, Y0 + 0.75, z, 1.6, 1.5, 1.3);
        batch.box(M.dark, x, Y0 + 1.55, z, 1.7, 0.12, 1.4);
      });
      colliders.addBox(cx + 3, cx + 15.6, cz + 9.2, cz + 10.8, 1.7, 0, 'bins');
      batch.box(M.white, cx + 9, Y0 + 0.9, cz + 7, 0.5, 1.8, 0.4);
      batch.box(M.glowGreen, cx + 9, Y0 + 1.6, cz + 6.75, 1.1, 0.7, 0.06, 0, -0.3);
      colliders.addCircle(cx + 9, cz + 7, 0.55, 2, 'terminal');
      city.places.sorting = { x: cx + 9, z: cz + 4.8, name: 'Станция сортировки' };
      city.places.ecohub = { x: cx + 5, z: cz - 9, name: 'Эко-хаб' };
      tree(cx - 14, cz + 6, 'round', 0.9);
      tree(cx - 8, cz + 12, 'blossom', 0.9);
      streetFurniture(cx, cz);
    },

    energyhub(cx, cz) {
      blockBase(cx, cz, M.paving);
      building({ x: cx + 6, z: cz, w: 16, d: 18, floors: 3, style: 'modern', wall: '#eef3f0', roof: 'solar', minimap: 'special',
        label: { text: 'ЭНЕРГОХАБ', sub: 'Чистая энергия города', accent: '#feca57' } });
      for (const z of [cz - 14, cz + 14]) {
        batch.box(M.white, cx - 11, Y0 + 1.3, z, 10, 2.6, 3.6);
        batch.box(M.glowGreen, cx - 11, Y0 + 1.9, z + (z < cz ? 1.81 : -1.81), 9, 0.25, 0.04);
        colliders.addBox(cx - 16, cx - 6, z - 1.8, z + 1.8, 2.8, 0, 'battery');
      }
      city.places.energyhub = { x: cx - 4.5, z: cz, name: 'Энергохаб' };
      streetFurniture(cx, cz);
    },

    townhall(cx, cz) {
      blockBase(cx, cz, M.cobble, 3);
      building({ x: cx, z: cz - 12, w: 30, d: 10, floors: 3, style: 'classic', wall: '#efe3cf', roof: 'gable', minimap: 'special' });
      // часовая башня
      const tz = cz - 12;
      const tb = building({ x: cx, z: tz, w: 5.2, d: 5.2, floors: 7, style: 'classic', wall: '#e8d6c0', roof: 'none', cornice: true, minimap: false });
      batch.geo(new THREE.MeshLambertMaterial({ color: '#5f9e8a' }), new THREE.ConeGeometry(3.9, 8, 4), cx, tb.top + 4, tz, Math.PI / 4);
      const clockGeo = new THREE.CircleGeometry(1.3, 24);
      batch.geo(M.white, clockGeo, cx, tb.top - 2.2, tz + 2.62);
      batch.box(M.dark, cx, tb.top - 1.75, tz + 2.66, 0.12, 0.9, 0.04);
      batch.box(M.dark, cx + 0.3, tb.top - 2.2, tz + 2.66, 0.65, 0.1, 0.04);
      addLabel('СТАРАЯ РАТУША', 'история + будущее', cx, tb.top + 11, tz, '#ffd84d', 2.4);
      // памятник
      batch.box(M.stone, cx, Y0 + 0.6, cz + 5, 2.4, 1.2, 2.4);
      batch.geo(M.metal, new THREE.TorusKnotGeometry(0.7, 0.22, 48, 8), cx, Y0 + 2.4, cz + 5);
      colliders.addBox(cx - 1.2, cx + 1.2, cz + 3.8, cz + 6.2, 3.2, 0, 'statue');
      for (const [x, z] of [[-12, 4], [12, 4], [-12, 14], [12, 14]]) tree(cx + x, cz + z, 'round', 0.95);
      bench(cx - 6, cz + 10, 0);
      bench(cx + 6, cz + 10, 0);
      city.map.plazas.push({ minX: cx - INNER, maxX: cx + INNER, minZ: cz - 7, maxZ: cz + INNER });
      city.places.townhall = { x: cx, z: cz, name: 'Ратуша' };
      streetFurniture(cx, cz);
    },
  };

  function padAt(x, z, r) {
    batch.geo(M.dark, new THREE.CylinderGeometry(r, r, 0.12, 40), x, Y0 + 0.06, z);
    const mark = M.padMark;
    batch.box(mark, x - 1.6, Y0 + 0.13, z, 0.6, 0.02, 4.4);
    batch.box(mark, x + 1.6, Y0 + 0.13, z, 0.6, 0.02, 4.4);
    batch.box(mark, x, Y0 + 0.13, z, 2.6, 0.02, 0.6);
    batch.geo(M.glowCyan, new THREE.TorusGeometry(r - 0.5, 0.1, 6, 48), x, Y0 + 0.14, z, 0, 1, 1, 1, Math.PI / 2);
    city.map.pads.push({ x, z, r });
  }

  // ---------------- Генерация всех кварталов ----------------
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const type = LAYOUT[j][i];
      const cx = blockCenter(i), cz = blockCenter(j);
      const b = { i, j, cx, cz, type };
      city.blocks.push(b);
      gen[type](cx, cz, b);
    }
  }

  buildRoads(batch);

  // асфальт под всем городом
  batch.flat(M.asphalt, -CITY_HALF, CITY_HALF, -CITY_HALF, CITY_HALF, ROAD_Y, 10);

  city.meshes = batch.build(scene);
  return city;
}

// ---------------- Разметка дорог ----------------
function buildRoads(batch) {
  const y = ROAD_Y + 0.015;
  const H = ROAD / 2; // 7
  for (let k = 0; k <= N; k++) {
    const L = roadLine(k);
    for (let m = 0; m < N; m++) {
      const a = roadLine(m) + H + 3.6, b = roadLine(m + 1) - H - 3.6;
      // пунктир по оси
      for (let t = a + 1; t + 3 <= b; t += 6) {
        batch.flat(M.marking, L - 0.12, L + 0.12, t, t + 3, y);       // вертикальная дорога
        batch.flat(M.marking, t, t + 3, L - 0.12, L + 0.12, y);       // горизонтальная дорога
      }
      // велодорожки
      for (const s of [-1, 1]) {
        const c0 = L + s * 5.0, c1 = L + s * 6.6;
        batch.flat(M.bikeLane, Math.min(c0, c1), Math.max(c0, c1), a, b, y);
        batch.flat(M.bikeLane, a, b, Math.min(c0, c1), Math.max(c0, c1), y);
      }
    }
  }
  // пешеходные переходы и стоп-линии
  for (let ia = 0; ia <= N; ia++) {
    for (let ib = 0; ib <= N; ib++) {
      const X = roadLine(ia), Z = roadLine(ib);
      const zebraNS = (z0, z1) => { for (let x = X - 6.3; x <= X + 6.3; x += 1.4) batch.flat(M.marking, x - 0.35, x + 0.35, z0, z1, y); };
      const zebraEW = (x0, x1) => { for (let z = Z - 6.3; z <= Z + 6.3; z += 1.4) batch.flat(M.marking, x0, x1, z - 0.35, z + 0.35, y); };
      if (ib > 0) { zebraNS(Z - H - 3.4, Z - H - 0.4); batch.flat(M.stopNS, X - 5, X, Z - 11.2, Z - 10.7, y); }
      if (ib < N) { zebraNS(Z + H + 0.4, Z + H + 3.4); batch.flat(M.stopNS, X, X + 5, Z + 10.7, Z + 11.2, y); }
      if (ia > 0) { zebraEW(X - H - 3.4, X - H - 0.4); batch.flat(M.stopEW, X - 11.2, X - 10.7, Z, Z + 5, y); }
      if (ia < N) { zebraEW(X + H + 0.4, X + H + 3.4); batch.flat(M.stopEW, X + 10.7, X + 11.2, Z - 5, Z, y); }
    }
  }
}

/** Высота поверхности под ногами. */
export function groundHeight(x, z) {
  if (Math.abs(x) > CITY_HALF || Math.abs(z) > CITY_HALF) return 0;
  const fx = x / CELL + (N - 1) / 2, fz = z / CELL + (N - 1) / 2;
  const i = Math.round(fx), j = Math.round(fz);
  if (i < 0 || i >= N || j < 0 || j >= N) return ROAD_Y;
  if (Math.abs(x - blockCenter(i)) <= HB && Math.abs(z - blockCenter(j)) <= HB) return SIDEWALK_H;
  return ROAD_Y;
}

export function isOnRoad(x, z) {
  return groundHeight(x, z) === ROAD_Y;
}
