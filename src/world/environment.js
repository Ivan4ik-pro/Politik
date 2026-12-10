import * as THREE from 'three';
import { CITY_HALF, WORLD_LIMIT } from '../config.js';
import { GeoBatch, RNG, makeLabelSprite } from '../utils.js';
import { M } from './materials.js';
import { makeTurbine } from './models.js';
import * as TX from './textures.js';

const HORIZON = new THREE.Color('#cfe6f3');

export class Environment {
  constructor(scene, colliders, trees) {
    this.scene = scene;
    const rng = new RNG(77);
    this.time = 0;

    // ---------- Небо ----------
    scene.fog = new THREE.Fog(HORIZON.clone(), 260, 1100);
    this.sunDir = new THREE.Vector3(0.42, 0.78, 0.46).normalize();
    const skyMat = new THREE.ShaderMaterial({
      uniforms: {
        top: { value: new THREE.Color('#4f9fe0') },
        horizon: { value: HORIZON.clone() },
        bottom: { value: new THREE.Color('#9fc7a0') },
        sunDir: { value: this.sunDir },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir;
        varying vec3 vDir;
        void main() {
          float h = vDir.y;
          vec3 col = h > 0.0 ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(horizon, bottom, clamp(-h * 4.0, 0.0, 1.0));
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
          col += vec3(1.0, 0.92, 0.75) * (pow(s, 800.0) * 2.5 + pow(s, 24.0) * 0.18);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    // ---------- Свет ----------
    this.hemi = new THREE.HemisphereLight('#d6ebff', '#7f9f68', 1.25);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff0d8', 2.7);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -85; sc.right = 85; sc.top = 85; sc.bottom = -85; sc.near = 10; sc.far = 600;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun);
    scene.add(this.sun.target);

    // ---------- Земля за городом ----------
    const batch = new GeoBatch();
    const F = 2200, C = CITY_HALF;
    batch.flat(M.grass, -F, F, -F, -C, 0, 6);
    batch.flat(M.grass, -F, F, C, F, 0, 6);
    batch.flat(M.grass, -F, -C, -C, C, 0, 6);
    batch.flat(M.grass, C, F, -C, C, 0, 6);

    // ---------- Озеро ----------
    this.lake = { x: -60, z: 300, r: 55 };
    batch.geo(M.sand, new THREE.CylinderGeometry(this.lake.r + 6, this.lake.r + 6, 0.08, 48), this.lake.x, 0.02, this.lake.z);
    batch.geo(M.water, new THREE.CylinderGeometry(this.lake.r, this.lake.r, 0.08, 48), this.lake.x, 0.06, this.lake.z);
    colliders.addCircle(this.lake.x, this.lake.z, this.lake.r, 0.5, 'water');
    // пирс
    batch.box(M.wood, this.lake.x, 0.35, this.lake.z - this.lake.r + 6, 2.4, 0.2, 14);
    colliders.addBox(this.lake.x - 1.2, this.lake.x + 1.2, this.lake.z - this.lake.r - 1, this.lake.z - this.lake.r + 12.9, 0.2, -1, 'pier');

    // ---------- Поля на западе ----------
    const fieldCols = ['#d9c35a', '#9cc95a', '#b58a5a', '#c7d96a', '#e0b84a'];
    for (let k = 0; k < 10; k++) {
      const z0 = -260 + k * 52;
      const mat = new THREE.MeshLambertMaterial({ map: TX.fieldTexture(fieldCols[k % fieldCols.length], 40 + k),
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      mat.userData.noShadow = true;
      batch.flat(mat, -560, -250, z0, z0 + 48, 0.02, 6);
    }

    // ---------- Солнечная электростанция (юго-восток) ----------
    const sx0 = 232, sx1 = 320, sz0 = 150, sz1 = 232;
    for (let z = sz0 + 4; z < sz1 - 2; z += 6) {
      batch.box(M.solarPanel, (sx0 + sx1) / 2, 1.4, z, sx1 - sx0 - 6, 0.1, 2.8, 0, -0.5);
      for (let x = sx0 + 6; x < sx1 - 3; x += 10) batch.box(M.metal, x, 0.65, z + 0.4, 0.15, 1.3, 0.15);
    }
    for (const [ax, az, bx, bz] of [[sx0, sz0, sx1, sz0], [sx0, sz1, sx1, sz1], [sx0, sz0, sx0, sz1], [sx1, sz0, sx1, sz1]]) {
      const len = Math.hypot(bx - ax, bz - az);
      batch.box(M.metal, (ax + bx) / 2, 0.6, (az + bz) / 2, ax === bx ? 0.1 : len, 1.2, ax === bx ? len : 0.1);
    }
    colliders.addBox(sx0, sx1, sz0, sz1, 2, 0, 'solarfarm');
    this.solarFarm = { minX: sx0, maxX: sx1, minZ: sz0, maxZ: sz1 };
    const lab = makeLabelSprite('СОЛНЕЧНАЯ ЭЛЕКТРОСТАНЦИЯ', { accent: '#feca57', height: 2.6 });
    lab.position.set((sx0 + sx1) / 2, 8, sz0 - 2);
    scene.add(lab);

    // ---------- Ветряки (восток) ----------
    this.turbines = [];
    const tpos = [[255, -70], [282, 12], [258, 88], [308, -32], [312, 66], [292, -128]];
    for (const [x, z] of tpos) {
      const t = makeTurbine();
      t.group.position.set(x, 0, z);
      t.group.rotation.y = Math.PI / 2; // лопасти навстречу западному ветру
      scene.add(t.group);
      batch.geo(M.concrete, new THREE.CylinderGeometry(3, 3.2, 0.16, 16), x, 0.08, z);
      colliders.addCircle(x, z, 1.4, 45, 'turbine');
      this.turbines.push({ ...t, x, z, speed: 1.1 + rng.next() * 0.4, broken: false, current: 1.2, phase: rng.next() * 6 });
    }
    const tl = makeLabelSprite('ВЕТРОПАРК', { accent: '#feca57', height: 2.8 });
    tl.position.set(282, 8, -150);
    scene.add(tl);

    // ---------- Лес и деревья вокруг города ----------
    let placed = 0, tries = 0;
    while (placed < 900 && tries++ < 6000) {
      const a = rng.next() * Math.PI * 2;
      const r = 232 + Math.pow(rng.next(), 0.8) * 420;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.abs(x) < C + 14 && Math.abs(z) < C + 14) continue;
      if (Math.hypot(x - this.lake.x, z - this.lake.z) < this.lake.r + 10) continue;
      if (x > 228 && x < 330 && z > -150 && z < 238) continue;             // ветропарк и солнечная станция
      if (x < -240 && x > -570 && z > -265 && z < 265) continue;           // поля
      const dense = (z < -260 || x < -580 || z > 380 || x > 340);
      if (!dense && rng.next() < 0.6) continue;
      const tRoll = rng.next();
      const type = tRoll < 0.45 ? 'cone' : tRoll < 0.8 ? 'round' : tRoll < 0.93 ? 'tall' : 'blossom';
      const s = 0.9 + rng.next() * 0.7;
      trees.add(x, 0, z, type, s, true);
      if (Math.abs(x) < WORLD_LIMIT + 5 && Math.abs(z) < WORLD_LIMIT + 5) colliders.addCircle(x, z, 0.4 * s, 7, 'tree');
      placed++;
    }
    // деревья вдоль берега
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * Math.PI * 2;
      if (Math.abs(a - Math.PI * 1.5) < 0.25) continue; // у пирса
      const x = this.lake.x + Math.cos(a) * (this.lake.r + 9), z = this.lake.z + Math.sin(a) * (this.lake.r + 9);
      trees.add(x, 0, z, k % 4 === 0 ? 'tall' : 'round', 1.0);
      colliders.addCircle(x, z, 0.4, 7, 'tree');
    }

    this.meshes = batch.build(scene);

    // ---------- Холмы на горизонте ----------
    const hillMats = ['#7fae63', '#6f9f58', '#8cb86c'].map((c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
    const hillGeo = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * Math.PI * 2 + rng.range(-0.1, 0.1);
      const r = rng.range(820, 1150);
      const hill = new THREE.Mesh(hillGeo, hillMats[k % 3]);
      const s = rng.range(140, 260);
      hill.scale.set(s, rng.range(45, 110), s * rng.range(0.7, 1.2));
      hill.position.set(Math.cos(a) * r, -2, Math.sin(a) * r);
      scene.add(hill);
    }

    // ---------- Облака ----------
    this.clouds = [];
    const cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#8a9aa8', flatShading: true });
    const puff = new THREE.IcosahedronGeometry(1, 1);
    for (let k = 0; k < 22; k++) {
      const cb = new GeoBatch();
      const n = rng.int(4, 7);
      for (let p = 0; p < n; p++) {
        const s = rng.range(9, 17);
        cb.geo(cloudMat, puff, p * 11 - n * 5.5 + rng.range(-3, 3), rng.range(-2, 4), rng.range(-6, 6), 0, s * 1.3, s * 0.75, s);
      }
      const g = new THREE.Group();
      cb.build(g, { castShadow: false, receiveShadow: false });
      g.position.set(rng.range(-900, 900), rng.range(140, 210), rng.range(-900, 900));
      scene.add(g);
      this.clouds.push(g);
    }
  }

  /** focus — точка, вокруг которой строятся тени (игрок). */
  update(dt, camera, focus) {
    this.time += dt;
    this.sky.position.copy(camera.position);
    // тени следуют за игроком; шаг привязки убирает «дрожание»
    const snap = 2;
    const fx = Math.round(focus.x / snap) * snap, fz = Math.round(focus.z / snap) * snap;
    this.sun.target.position.set(fx, 0, fz);
    this.sun.position.set(fx + this.sunDir.x * 300, this.sunDir.y * 300, fz + this.sunDir.z * 300);
    for (const c of this.clouds) {
      c.position.x += dt * 4;
      if (c.position.x > 950) c.position.x = -950;
    }
    for (const t of this.turbines) {
      const target = t.broken ? 0 : t.speed;
      t.current += (target - t.current) * Math.min(1, dt * 0.6);
      t.rotor.rotation.z += t.current * dt;
      const blink = (Math.sin(this.time * 3 + t.phase) > 0.6);
      t.lightMat.color.set(t.broken ? (Math.sin(this.time * 8) > 0 ? '#ff2020' : '#550000') : (blink ? '#ff3030' : '#661010'));
    }
  }

  setShadows(on) { this.sun.castShadow = on; }
}
