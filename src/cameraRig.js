import * as THREE from 'three';
import { clamp, damp, dampAngle } from './utils.js';
import { groundHeight } from './world/city.js';

// Камера от третьего лица + облёт города на заставке + плавные переходы.
export class CameraRig {
  constructor(camera, colliders) {
    this.camera = camera;
    this.colliders = colliders;
    /** Дополнительные препятствия-сферы для камеры: функции, возвращающие {x,y,z,r} или null. */
    this.sphereObstacles = [];
    this.yaw = 0;
    this.pitch = 0.32;
    this.dist = 7.5;
    this.targetDist = 7.5;
    this.curDist = 7.5;
    this.mode = 'cinematic';
    this.cineT = 0;
    this.blend = 1;        // 1 — без перехода
    this.blendFrom = new THREE.Vector3();
    this.blendLookFrom = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this._focus = new THREE.Vector3();
    this._desired = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this.sensitivity = 0.0026;
  }

  /** Плавно перейти в новый режим из текущего положения камеры. */
  startBlend() {
    this.blend = 0;
    this.blendFrom.copy(this.camera.position);
    this.blendLookFrom.copy(this.look);
  }

  /** Угол, куда «смотрит» камера по горизонтали (для управления и миникарты). */
  get viewYaw() {
    this.camera.getWorldDirection(this._dir);
    return Math.atan2(-this._dir.x, -this._dir.z);
  }

  handleMouse(input, allowed) {
    if (!allowed) return;
    this.yaw -= input.mouseDX * this.sensitivity;
    this.pitch = clamp(this.pitch + input.mouseDY * this.sensitivity, -0.25, 1.35);
    if (input.wheel) this.targetDist = clamp(this.targetDist + input.wheel * 1.2, 3, 22);
  }

  updateCinematic(dt) {
    this.cineT += dt;
    const a = this.cineT * 0.045 + 0.6;
    const r = 150;
    this._desired.set(Math.sin(a) * r, 68 + Math.sin(this.cineT * 0.2) * 8, Math.cos(a) * r);
    this._focus.set(0, 8, 0);
    this._apply(dt, false);
  }

  /** Камера за спиной пешехода. */
  updateFollow(dt, target) {
    this._focus.set(target.x, target.y + 1.6, target.z);
    this.curDist = damp(this.curDist, this.targetDist, 8, dt);
    this._place(this.curDist);
    this._apply(dt, true);
  }

  /** Камера за аэротакси: следует за курсом машины. */
  updateVehicle(dt, vehicle, input, allowMouse) {
    if (allowMouse) {
      this.pitch = clamp(this.pitch + input.mouseDY * this.sensitivity, -0.15, 1.2);
      if (input.wheel) this.targetDist = clamp(this.targetDist + input.wheel * 1.5, 8, 30);
    }
    this.yaw = dampAngle(this.yaw, vehicle.yaw, 4, dt);
    this._focus.set(vehicle.pos.x, vehicle.pos.y + 2.2, vehicle.pos.z);
    this.curDist = damp(this.curDist, Math.max(this.targetDist, 12), 6, dt);
    this._place(this.curDist);
    this._apply(dt, true);
  }

  _place(dist) {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dx = Math.sin(this.yaw) * cp, dy = sp, dz = Math.cos(this.yaw) * cp;
    // не даём камере уйти внутрь зданий
    const f = this._focus;
    let hit = this.colliders.raycastBoxes(f.x, f.y, f.z, dx, dy, dz, dist + 0.5);
    for (const get of this.sphereObstacles) {
      const s = get();
      if (!s) continue;
      const ox = s.x - f.x, oy = s.y - f.y, oz = s.z - f.z;
      const oc2 = ox * ox + oy * oy + oz * oz;
      if (oc2 < s.r * s.r) continue; // фокус внутри сферы — не мешаем
      const tca = ox * dx + oy * dy + oz * dz;
      if (tca <= 0) continue;
      const d2 = oc2 - tca * tca;
      if (d2 >= s.r * s.r) continue;
      const t0 = tca - Math.sqrt(s.r * s.r - d2);
      if (t0 < hit) hit = t0;
    }
    const d = Math.max(1.2, Math.min(dist, hit - 0.5));
    this._desired.set(f.x + dx * d, f.y + dy * d, f.z + dz * d);
    const g = groundHeight(this._desired.x, this._desired.z) + 0.4;
    if (this._desired.y < g) this._desired.y = g;
  }

  _apply(dt, gameplay) {
    const cam = this.camera;
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 1.4);
      const t = this.blend * this.blend * (3 - 2 * this.blend);
      cam.position.lerpVectors(this.blendFrom, this._desired, t);
      this.look.lerpVectors(this.blendLookFrom, this._focus, t);
    } else {
      cam.position.copy(this._desired);
      this.look.copy(this._focus);
    }
    cam.lookAt(this.look);
  }
}
