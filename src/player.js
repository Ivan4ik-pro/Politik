import * as THREE from 'three';
import { WORLD_LIMIT } from './config.js';
import { HumanModel } from './world/models.js';
import { groundHeight } from './world/city.js';
import { damp, dampAngle } from './utils.js';

const WALK = 5.5;
const RUN = 11;
const GRAVITY = 22;
const JUMP = 7.5;
export const PLAYER_RADIUS = 0.42;

export class Player {
  constructor(scene, colliders) {
    this.colliders = colliders;
    this.model = new HumanModel({ shirt: '#2ee6a6', pants: '#2c3e50', skin: '#f1c7a5', hair: '#3b2a1e' });
    scene.add(this.model.group);
    this.pos = new THREE.Vector3(0, 0.25, 16);
    this.vel = new THREE.Vector3();
    this.vy = 0;
    this.onGround = true;
    this.facing = Math.PI; // смотрит на север (-Z)
    this.speed = 0;
    this.visible = true;
    this.hitWorldEdge = false;
    this.pushers = [];
  }

  setVisible(v) { this.visible = v; this.model.group.visible = v; }

  teleport(x, z, facing = null) {
    this.pos.set(x, groundHeight(x, z), z);
    this.vel.set(0, 0, 0);
    this.vy = 0;
    if (facing !== null) this.facing = facing;
    this.model.group.position.copy(this.pos);
    this.model.group.rotation.y = this.facing;
  }

  /** camYaw — угол камеры; controls — можно ли управлять. */
  update(dt, input, camYaw, controls) {
    let ix = 0, iz = 0;
    let stick = 0; // наклон экранного джойстика (0..1)
    if (controls) {
      if (input.down('KeyW') || input.down('ArrowUp')) iz += 1;
      if (input.down('KeyS') || input.down('ArrowDown')) iz -= 1;
      if (input.down('KeyD') || input.down('ArrowRight')) ix += 1;
      if (input.down('KeyA') || input.down('ArrowLeft')) ix -= 1;
      if (ix === 0 && iz === 0 && (input.moveX || input.moveY)) {
        ix = input.moveX; iz = input.moveY;
        stick = Math.min(1, Math.hypot(ix, iz));
      }
    }
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let mx = fx * iz + rx * ix, mz = fz * iz + rz * ix;
    const len = Math.hypot(mx, mz);
    if (len > 0) { mx /= len; mz /= len; }
    // джойстик: лёгкий наклон — медленный шаг, до упора — бег
    const run = controls && (input.down('ShiftLeft') || input.down('ShiftRight') || stick > 0.92);
    let target = len > 0 ? (run ? RUN : WALK) : 0;
    if (stick > 0 && !run) target *= Math.max(0.35, stick);
    const accel = this.onGround ? 12 : 3;
    this.vel.x = damp(this.vel.x, mx * target, accel, dt);
    this.vel.z = damp(this.vel.z, mz * target, accel, dt);

    if (controls && this.onGround && input.wasPressed('Space')) {
      this.vy = JUMP;
      this.onGround = false;
    }

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    // подвижные препятствия (машины, пешеходы, аэротакси), затем статические
    for (const push of this.pushers) push(this.pos, PLAYER_RADIUS);
    this.colliders.resolveCircle(this.pos, PLAYER_RADIUS, this.pos.y);

    // граница мира
    this.hitWorldEdge = false;
    if (Math.abs(this.pos.x) > WORLD_LIMIT || Math.abs(this.pos.z) > WORLD_LIMIT) {
      this.pos.x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, this.pos.x));
      this.pos.z = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, this.pos.z));
      this.hitWorldEdge = true;
    }

    // вертикаль
    const g = groundHeight(this.pos.x, this.pos.z);
    this.vy -= GRAVITY * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= g) {
      this.pos.y = g;
      this.vy = 0;
      this.onGround = true;
    } else if (this.pos.y - g > 0.3) {
      this.onGround = false;
    } else if (this.vy <= 0) {
      // мягко «прилипаем» к бордюру при спуске
      this.pos.y = damp(this.pos.y, g, 20, dt);
      this.onGround = true;
      this.vy = 0;
    }

    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.speed > 0.3) this.facing = dampAngle(this.facing, Math.atan2(this.vel.x, this.vel.z), 12, dt);

    this.model.group.position.copy(this.pos);
    this.model.group.rotation.y = this.facing;
    this.model.animate(dt, this.speed, !this.onGround);
  }
}
