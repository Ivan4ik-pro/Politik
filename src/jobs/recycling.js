import * as THREE from 'three';
import { JobRun } from './base.js';
import { SIDEWALK_H } from '../config.js';

const BINS = ['🟨 Пластик', '⬜ Металл', '🟩 Стекло', '🟦 Бумага', '🟫 Органика', '🟥 Электроника'];

const ITEMS = [
  { name: 'Пластиковая бутылка', bin: 0, at: [-115, -121], why: 'Бутылки из ПЭТ перерабатывают в новые бутылки и даже в ткань для одежды.' },
  { name: 'Алюминиевая банка', bin: 1, at: [-37.7, -108], why: 'Алюминий можно перерабатывать снова и снова почти без потери качества.' },
  { name: 'Банановая кожура', bin: 4, at: [-8, -174], why: 'Органика превращается в компост и биогаз.' },
  { name: 'Старая газета', bin: 3, at: [-66, -56], why: 'Из макулатуры делают новую бумагу и картон — меньше вырубки лесов.' },
  { name: 'Стеклянная банка', bin: 2, at: [-1, -113], why: 'Стекло переплавляют в новые банки и бутылки.' },
  { name: 'Сломанный смартфон', bin: 5, at: [-106, -58], why: 'В электронике есть ценные металлы и опасные вещества — её сдают отдельно.' },
];

function itemMesh(i) {
  const g = new THREE.Group();
  let m;
  switch (i) {
    case 0: m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.5, 10), new THREE.MeshPhongMaterial({ color: '#7fd3ff', transparent: true, opacity: 0.8 })); break;
    case 1: m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 12), new THREE.MeshPhongMaterial({ color: '#c0c6cc', shininess: 90 })); break;
    case 2: m = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.06, 6, 12, Math.PI), new THREE.MeshLambertMaterial({ color: '#f3d34a' })); break;
    case 3: m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.35), new THREE.MeshLambertMaterial({ color: '#e5e1d8' })); break;
    case 4: m = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.3, 12), new THREE.MeshPhongMaterial({ color: '#7bd88f', transparent: true, opacity: 0.75 })); break;
    default: m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.42), new THREE.MeshPhongMaterial({ color: '#1e272e', shininess: 100 })); break;
  }
  m.castShadow = true;
  g.add(m);
  const glow = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#7ddc6b', transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
  glow.position.y = -0.38;
  g.add(glow);
  return { group: g, mesh: m };
}

export class RecyclingRun extends JobRun {
  constructor(ctx, def) {
    super(ctx, def);
    this.collected = [];
    this.correct = 0;
    this.time = 0;
    this.pickables = [];
    this.goToWorkplace(ctx.city.places.ecohub, 'Начать смену в Эко-хабе', () => this.briefing());
  }

  async briefing() {
    const ok = await this.say({
      speaker: 'Специалистка Ана, Эко-хаб', avatar: '👩‍🔧',
      text: 'В циркулярной экономике нет «мусора» — есть ресурсы не на своём месте.\n\n'
        + 'После уличного фестиваля в районе остались вещи. Найди и подбери 6 предметов (они светятся и отмечены на карте), '
        + 'а потом рассортируй их на станции у Эко-хаба.',
      button: 'Иду собирать',
    });
    if (!ok) return;
    ITEMS.forEach((def, i) => {
      const { group, mesh } = itemMesh(i);
      group.position.set(def.at[0], SIDEWALK_H + 0.45, def.at[1]);
      this.object(group);
      const pos = new THREE.Vector3(def.at[0], 0, def.at[1]);
      const p = { def, group, mesh, pos, marker: this.marker(pos, { beam: true, height: 18, label: def.name }) };
      p.item = this.interact({ pos, radius: 2.2, label: `Подобрать: ${def.name}`, onInteract: () => this.pick(p) });
      this.pickables.push(p);
    });
    this.updateObjectives();
  }

  pick(p) {
    p.item.remove();
    p.marker.remove();
    this.removeObject(p.group);
    this.collected.push(p.def);
    this.ui.toast(`Подобрано: ${p.def.name} (${this.collected.length}/6)`);
    this.reward(10, 'Город стал чище');
    if (this.collected.length === ITEMS.length) this.toStation();
    this.updateObjectives();
  }

  toStation() {
    const s = this.ctx.city.places.sorting;
    const pos = new THREE.Vector3(s.x, 0, s.z);
    const m = this.marker(pos, { label: s.name });
    const it = this.interact({
      pos, radius: 3, label: 'Рассортировать собранное',
      onInteract: async () => {
        m.remove(); it.remove();
        this.sorting = true;
        this.updateObjectives();
        await this.sortAll();
      },
    });
  }

  async sortAll() {
    let n = 0;
    for (const def of this.collected) {
      n++;
      const c = await this.ask({
        speaker: `Станция сортировки · ${n} / ${this.collected.length}`, avatar: '♻️',
        text: `Куда отправить: «${def.name}»?`,
        options: BINS, grid: true,
      });
      if (c === null) return;
      if (c === def.bin) {
        this.correct++;
        this.ui.toast(`✔ Верно! ${def.why}`, '', 4200);
      } else {
        this.ui.toast(`✘ Не совсем: «${def.name}» → ${BINS[def.bin]}. ${def.why}`, 'warn', 5200);
      }
    }
    if (this.disposed) return;
    this.reward(this.correct * 15, `Верно рассортировано: ${this.correct} из ${this.collected.length}`);
    const ok = await this.say({
      speaker: 'Специалистка Ана, Эко-хаб', avatar: '👩‍🔧',
      text: (this.correct === this.collected.length ? 'Безупречно! ' : 'Хорошая работа! ')
        + 'Правильно рассортированные отходы становятся сырьём для новых вещей. '
        + 'А сломанный смартфон наши мастера ещё и попробуют починить — ремонт лучше любой переработки!',
      button: 'Завершить смену',
    });
    if (!ok) return;
    this.finish([
      ['Собрано предметов', `${this.collected.length} / ${ITEMS.length}`],
      ['Рассортировано верно', `${this.correct} / ${this.collected.length}`],
      ['Время смены', this.formatTime()],
    ]);
  }

  updateObjectives() {
    const list = [{ text: `Собери вещи на улицах: ${this.collected.length} / ${ITEMS.length}`, done: this.collected.length === ITEMS.length }];
    if (this.collected.length === ITEMS.length) list.push({ text: 'Рассортируй всё на станции Эко-хаба', done: !!this.sorting });
    this.setObjectives(list);
  }

  update(dt) {
    this.time += dt;
    for (const p of this.pickables) {
      if (!p.group.parent) continue;
      p.mesh.rotation.y += dt * 1.5;
      p.mesh.position.y = Math.sin(this.time * 2.5 + p.pos.x) * 0.08;
    }
  }
}
