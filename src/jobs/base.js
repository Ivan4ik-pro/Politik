import * as THREE from 'three';
import { disposeObject } from '../utils.js';

/**
 * Базовый класс «смены». Всё, что задание добавляет в мир (маркеры, взаимодействия,
 * объекты, препятствия), регистрируется здесь и автоматически убирается.
 */
export class JobRun {
  constructor(ctx, def) {
    this.ctx = ctx;
    this.def = def;
    this.items = [];
    this.markerList = [];
    this.objects = [];
    this.colliderList = [];
    this.disposed = false;
    this.finished = false;
    this.earned = 0;
    this.startTime = ctx.time();
  }

  get ui() { return this.ctx.ui; }

  setObjectives(list) {
    this.objectives = list;
    this.ctx.ui.setObjectives(list);
  }

  interact(opts) {
    const it = this.ctx.interactions.add(opts);
    this.items.push(it);
    return it;
  }

  marker(pos, opts = {}) {
    const m = this.ctx.markers.add(pos, { color: this.def.color, ...opts });
    this.markerList.push(m);
    return m;
  }

  object(o) {
    this.ctx.scene.add(o);
    this.objects.push(o);
    return o;
  }

  removeObject(o) {
    this.ctx.scene.remove(o);
    const i = this.objects.indexOf(o);
    if (i >= 0) this.objects.splice(i, 1);
    disposeObject(o);
  }

  collider(c) { this.colliderList.push(c); return c; }

  reward(n, text) {
    this.earned += n;
    this.ctx.addCredits(n);
    this.ctx.ui.toast(`+${n} ⚡  ${text}`, 'gold');
  }

  elapsed() { return this.ctx.time() - this.startTime; }

  formatTime() {
    const s = Math.round(this.elapsed());
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  /** Первый шаг любой смены — дойти до места работы. */
  goToWorkplace(place, label, onArrive) {
    this.setObjectives([{ text: `Иди: ${place.name} (смотри стрелку и карту)` }]);
    const p = new THREE.Vector3(place.x, 0, place.z);
    const m = this.marker(p, { label: place.name });
    const it = this.interact({
      pos: p, radius: 3.5, label,
      onInteract: () => { m.remove(); it.remove(); onArrive(); },
    });
  }

  /** Безопасный вызов диалога: если смену отменили, дальше не идём. */
  async ask(opts) {
    const r = await this.ctx.ui.dialog(opts);
    return this.disposed ? null : r;
  }

  async say(opts) {
    await this.ctx.ui.message(opts);
    return !this.disposed;
  }

  finish(stats) {
    if (this.finished || this.disposed) return;
    this.finished = true;
    this.clearInteractive();
    this.ctx.manager.onFinished(this, stats);
  }

  clearInteractive() {
    for (const it of this.items) it.remove();
    for (const m of this.markerList) m.remove();
    this.items = [];
    this.markerList = [];
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.clearInteractive();
    for (const o of [...this.objects]) this.removeObject(o);
    for (const c of this.colliderList) this.ctx.colliders.remove(c);
    this.colliderList = [];
    this.onDispose();
  }

  onDispose() {}
  update() {}
}
