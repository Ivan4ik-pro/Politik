import * as THREE from 'three';
import { FLY_LIMIT } from './config.js';
import { GEO } from './world/models.js';
import { groundHeight } from './world/city.js';
import { clamp, damp, makeLabelSprite } from './utils.js';

// Аэротакси игрока: взлёт, полёт, посадка.
const HOVER = 0.75;
const MAX_FWD = 34;
const MAX_BACK = 8;
const RADIUS = 2.3;

export class AirTaxi {
  constructor(scene, colliders) {
    this.colliders = colliders;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    const scale = 1.25;
    const bodyMat = new THREE.MeshPhongMaterial({ color: '#ffffff', shininess: 100, specular: '#999999' });
    const glassMat = new THREE.MeshPhongMaterial({ color: '#14303f', shininess: 140, specular: '#ffffff' });
    this.glowMat = new THREE.MeshBasicMaterial({ color: '#2ee6a6' });
    const parts = [
      new THREE.Mesh(GEO.flyBody, bodyMat),
      new THREE.Mesh(GEO.flyGlass, glassMat),
      new THREE.Mesh(GEO.flyPods, new THREE.MeshLambertMaterial({ color: '#2ee6a6' })),
      new THREE.Mesh(GEO.flyGlow, this.glowMat),
    ];
    for (const p of parts) { p.castShadow = true; p.scale.setScalar(scale); this.body.add(p); }
    // полоса-«шашечки»
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.95 * scale, 0.14, 3.2 * scale), new THREE.MeshBasicMaterial({ color: '#feca57' }));
    stripe.position.set(0, 0.62 * scale, -0.2);
    this.body.add(stripe);
    this.group.add(this.body);
    this.label = makeLabelSprite('АЭРОТАКСИ', { accent: '#feca57', height: 1.3 });
    this.label.position.set(0, 3.6, 0);
    this.group.add(this.label);
    scene.add(this.group);

    this.pos = new THREE.Vector3();
    this.yaw = 0;            // 0 — нос на север (-Z)
    this.fwd = 0;
    this.vy = 0;
    this.bank = 0;
    this.pitch = 0;
    this.occupied = false;
    this.time = 0;
    this._n = new THREE.Vector3();
  }

  park(x, z, yaw = 0) {
    this.pos.set(x, groundHeight(x, z) + HOVER, z);
    this.yaw = yaw;
    this.fwd = 0;
    this.vy = 0;
    this._apply();
  }

  get altitude() { return this.pos.y - groundHeight(this.pos.x, this.pos.z) - HOVER; }
  get speed() { return Math.abs(this.fwd); }

  forward(out) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }

  canExit() { return this.altitude < 1.8 && Math.abs(this.fwd) < 4; }

  /** Точка, куда выходит игрок. */
  findExitSpot() {
    const r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const f = this.forward(new THREE.Vector3());
    const tries = [r.clone().multiplyScalar(3.2), r.clone().multiplyScalar(-3.2), f.clone().multiplyScalar(-4.2), f.clone().multiplyScalar(4.2),
      r.clone().multiplyScalar(5), r.clone().multiplyScalar(-5)];
    for (const t of tries) {
      const x = this.pos.x + t.x, z = this.pos.z + t.z;
      if (this.colliders.isFree(x, z, 0.6, groundHeight(x, z))) return { x, z };
    }
    return null;
  }

  update(dt, input, active, skyCars) {
    this.time += dt;
    if (active) {
      // клавиатура + экранный джойстик (moveY — газ/тормоз, moveX — поворот)
      const throttle = clamp((input.down('KeyW') || input.down('ArrowUp') ? 1 : 0) - (input.down('KeyS') || input.down('ArrowDown') ? 1 : 0)
        + (input.moveY > 0.25 ? input.moveY : input.moveY < -0.25 ? input.moveY : 0), -1, 1);
      const turn = clamp((input.down('KeyA') || input.down('ArrowLeft') ? 1 : 0) - (input.down('KeyD') || input.down('ArrowRight') ? 1 : 0)
        - input.moveX, -1, 1);
      const lift = (input.down('Space') ? 1 : 0) - (input.down('ShiftLeft') || input.down('ShiftRight') || input.down('KeyC') ? 1 : 0);
      const mouseTurn = -input.mouseDX * 0.0022;
      this.yaw += turn * 1.7 * dt + mouseTurn;
      if (throttle > 0) this.fwd += 16 * throttle * dt;
      else if (throttle < 0) this.fwd -= (this.fwd > 0 ? 26 : 10) * -throttle * dt;
      else this.fwd = damp(this.fwd, 0, 0.7, dt);
      this.fwd = clamp(this.fwd, -MAX_BACK, MAX_FWD);
      if (lift !== 0) this.vy = damp(this.vy, lift * 11, 3, dt);
      else this.vy = damp(this.vy, 0, 4, dt);
      this.bank = damp(this.bank, -(turn + clamp(mouseTurn * 25, -1, 1)) * 0.32 * Math.min(1, Math.abs(this.fwd) / 10 + 0.3), 5, dt);
      this.pitch = damp(this.pitch, -this.vy * 0.025 + this.fwd * 0.004, 4, dt);
    } else {
      this.fwd = damp(this.fwd, 0, 2, dt);
      this.vy = -2;
      this.bank = damp(this.bank, 0, 3, dt);
      this.pitch = damp(this.pitch, 0, 3, dt);
    }

    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    this.pos.x += fx * this.fwd * dt;
    this.pos.z += fz * this.fwd * dt;
    this.pos.y += this.vy * dt;

    // земля и потолок
    const minY = groundHeight(this.pos.x, this.pos.z) + HOVER;
    if (this.pos.y < minY) { this.pos.y = minY; if (this.vy < 0) this.vy = 0; }
    if (this.pos.y > 150) { this.pos.y = 150; if (this.vy > 0) this.vy = 0; }
    this.pos.x = clamp(this.pos.x, -FLY_LIMIT, FLY_LIMIT);
    this.pos.z = clamp(this.pos.z, -FLY_LIMIT, FLY_LIMIT);

    // здания (центр сферы чуть выше днища)
    this.pos.y += 1;
    if (this.colliders.resolveSphere(this.pos, RADIUS, this._n)) {
      const along = fx * this._n.x + fz * this._n.z;
      if (along < -0.3) this.fwd *= 0.4;
      if (this._n.y > 0.5 && this.vy < 0) this.vy = 0;
      this.bumped = 0.3;
    }
    // другие летающие машины — мягко расталкиваемся
    if (skyCars) {
      skyCars.forEachCar((p) => {
        const dx = this.pos.x - p.x, dy = this.pos.y - (p.y + 0.6), dz = this.pos.z - p.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 16 && d2 > 1e-4) {
          const d = Math.sqrt(d2), push = (4 - d);
          this.pos.x += (dx / d) * push; this.pos.y += (dy / d) * push; this.pos.z += (dz / d) * push;
          this.fwd *= 0.85;
        }
      });
    }
    this.pos.y -= 1;
    if (this.pos.y < minY) this.pos.y = minY;
    this._apply();
  }

  _apply() {
    const bob = this.altitude < 0.2 ? Math.sin(this.time * 2) * 0.05 : Math.sin(this.time * 1.5) * 0.12;
    this.group.position.set(this.pos.x, this.pos.y + bob, this.pos.z);
    this.group.rotation.y = this.yaw + Math.PI; // модель смотрит вдоль +Z
    this.body.rotation.z = this.bank;
    this.body.rotation.x = this.pitch;
    this.label.visible = !this.occupied;
    this.glowMat.color.set(this.occupied ? '#6ff7ff' : '#2ee6a6');
  }
}
