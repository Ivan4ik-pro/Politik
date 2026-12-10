import * as THREE from 'three';
import { JobRun } from './base.js';
import { roadLine } from '../config.js';

// Кольца «зелёного воздушного коридора» над дорогами: [x, y, z, вдоль оси X?]
const RINGS = [
  [roadLine(2), 14, -25, false],
  [roadLine(2), 24, -100, false],
  [-40, 32, roadLine(1), true],
  [40, 30, roadLine(1), true],
  [roadLine(5), 36, -60, false],
  [roadLine(5), 18, 25, false],
];
const RING_R = 5.5;

export class PilotRun extends JobRun {
  constructor(ctx, def) {
    super(ctx, def);
    this.stage = 'board';
    this.ringIndex = 0;
    this.rings = [];
    this.flightStart = 0;
    this.bumps = 0;
    this.time = 0;
    ctx.resetTaxi();
    const taxi = ctx.taxi;
    this.boardMarker = this.marker(() => taxi.pos, { label: 'Аэротакси' });
    this.setObjectives([{ text: 'Иди на Вертипорт и сядь в аэротакси (E)' }]);
  }

  async briefing() {
    this.stage = 'brief';
    const ok = await this.say({
      speaker: 'Диспетчер вертипорта', avatar: '🎧',
      text: 'Борт 7, на связи диспетчер! Пассажир — доктор Элена, её срочно ждут в Медцентре.\n\n'
        + 'Пролети через 6 колец зелёного воздушного коридора (они строго над дорогами — так безопаснее) '
        + 'и посади аэротакси на площадку Медцентра.\n\n'
        + 'W — газ, Пробел — вверх, Shift — вниз, A/D или мышь — поворот.',
      button: 'Взлетаю!',
    });
    if (!ok) return;
    this.stage = 'rings';
    this.flightStart = this.ctx.time();
    this.spawnRings();
    this.updateObjectives();
  }

  spawnRings() {
    const geo = new THREE.TorusGeometry(RING_R, 0.32, 10, 48);
    geo.userData.shared = true;
    this.ringGeo = geo;
    RINGS.forEach(([x, y, z, alongX], i) => {
      const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      if (alongX) mesh.rotation.y = Math.PI / 2;
      this.object(mesh);
      this.rings.push({ mesh, mat, pos: new THREE.Vector3(x, y, z), index: i });
    });
    this.highlight();
  }

  highlight() {
    if (this.ringMarker) this.ringMarker.remove();
    this.rings.forEach((r, i) => {
      const active = i === this.ringIndex;
      r.mat.color.set(active ? '#2ee6a6' : '#ffffff');
      r.mat.opacity = active ? 0.95 : 0.3;
    });
    const r = this.rings[this.ringIndex];
    if (r) this.ringMarker = this.marker(r.pos, { visual: false, label: `Кольцо ${this.ringIndex + 1}` });
  }

  updateObjectives() {
    if (this.stage === 'rings') {
      this.setObjectives([
        { text: `Пролети через кольца: ${this.ringIndex} / ${RINGS.length}` },
        { text: 'Посади аэротакси у Медцентра', done: false },
      ]);
    } else if (this.stage === 'land') {
      this.setObjectives([
        { text: `Пролети через кольца: ${RINGS.length} / ${RINGS.length}`, done: true },
        { text: 'Посади аэротакси на площадку Медцентра (снизься до земли)' },
      ]);
    }
  }

  update(dt) {
    this.time += dt;
    const ctx = this.ctx;
    const taxi = ctx.taxi;
    if (this.stage === 'board') {
      if (ctx.isInVehicle()) {
        this.boardMarker.remove();
        this.briefing();
      }
      return;
    }
    if (this.stage === 'rings') {
      // вращение активного кольца
      const r = this.rings[this.ringIndex];
      if (r) {
        const s = 1 + Math.sin(this.time * 5) * 0.05;
        r.mesh.scale.set(s, s, s);
        if (ctx.isInVehicle()) {
          const c = taxi.pos;
          const d = Math.hypot(c.x - r.pos.x, c.y + 1 - r.pos.y, c.z - r.pos.z);
          if (d < RING_R + 0.6) {
            this.removeObject(r.mesh);
            this.ringIndex++;
            this.reward(15, `Кольцо ${this.ringIndex} / ${RINGS.length}`);
            if (this.ringIndex >= RINGS.length) {
              this.stage = 'land';
              if (this.ringMarker) this.ringMarker.remove();
              const p = ctx.city.places.medPad;
              this.padMarker = this.marker(new THREE.Vector3(p.x, 0, p.z), { label: 'Медцентр', height: 40 });
            } else {
              this.highlight();
            }
            this.updateObjectives();
          }
        }
      }
      return;
    }
    if (this.stage === 'land' && ctx.isInVehicle()) {
      const p = ctx.city.places.medPad;
      const d = Math.hypot(taxi.pos.x - p.x, taxi.pos.z - p.z);
      if (d < 6.2 && taxi.altitude < 1.2 && taxi.speed < 7) {
        this.stage = 'done';
        this.landed();
      }
    }
  }

  onDispose() {
    if (this.ringGeo) this.ringGeo.dispose();
  }

  async landed() {
    const flight = this.ctx.time() - this.flightStart;
    const stars = flight < 75 ? '★★★' : flight < 120 ? '★★☆' : '★☆☆';
    const bonus = flight < 75 ? 60 : flight < 120 ? 35 : 15;
    this.reward(bonus, 'Мягкая посадка!');
    const ok = await this.say({
      speaker: 'Доктор Элена, пассажир', avatar: '👩‍⚕️',
      text: 'Идеальная посадка! Успеваю как раз к началу операции. Спасибо, пилот!\n\n'
        + 'Аэротакси остаётся у тебя — можешь полетать над городом сколько хочешь.',
      button: 'Хорошего дня!',
    });
    if (!ok) return;
    const s = Math.round(flight);
    this.finish([
      ['Колец пройдено', `${RINGS.length} / ${RINGS.length}`],
      ['Время полёта', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`],
      ['Оценка диспетчера', stars],
    ]);
  }
}
