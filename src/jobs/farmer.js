import * as THREE from 'three';
import { JobRun } from './base.js';
import { makeSingleTree } from '../world/trees.js';
import { SIDEWALK_H } from '../config.js';
import { disposeObject } from '../utils.js';

// Посаженные деревья остаются в городе и после смены (до следующей смены фермера).
const planted = [];

const TREE_COLORS = ['#6fb556', '#5fa64a', '#7cc062', '#f6b8cf', '#68ad3f'];

export class FarmerRun extends JobRun {
  constructor(ctx, def) {
    super(ctx, def);
    for (const p of planted) { ctx.scene.remove(p.group); disposeObject(p.group); ctx.colliders.remove(p.collider); }
    planted.length = 0;
    this.harvested = 0;
    this.plantedCount = 0;
    this.growing = [];
    this.goToWorkplace(ctx.city.places.vfarm, 'Начать смену на ферме', () => this.briefing());
  }

  async briefing() {
    const ok = await this.say({
      speaker: 'Агроном Луиза, Вертикальная ферма', avatar: '👩‍🌾',
      text: 'Привет! Наша ферма кормит весь район: салат, томаты и зелень растут этажами на гидропонике — без почвы, '
        + 'с капельным поливом и LED-светом.\n\n'
        + 'Сначала собери урожай томатов с четырёх стеллажей у входа (удерживай {E}). '
        + 'Потом нужно озеленить Новый сквер — посадить там пять деревьев.',
      button: 'Поехали!',
    });
    if (!ok) return;
    this.spawnRacks();
    this.updateObjectives();
  }

  spawnRacks() {
    const tomatoGeo = new THREE.SphereGeometry(0.13, 8, 6);
    tomatoGeo.userData.shared = true;
    this.tomatoGeo = tomatoGeo;
    const red = new THREE.MeshLambertMaterial({ color: '#e63b2e' });
    red.userData.shared = true;
    this.red = red;
    this.racks = this.ctx.city.spots.racks.map((rack, idx) => {
      const g = new THREE.Group();
      for (const sy of [0.5, 1.2, 1.9]) {
        for (let k = 0; k < 9; k++) {
          const t = new THREE.Mesh(tomatoGeo, red);
          t.position.set(rack.x - 2.6 + k * 0.65 + (sy * 3 % 0.3), SIDEWALK_H + sy + 0.42, rack.z + 0.45);
          g.add(t);
        }
      }
      this.object(g);
      const pos = new THREE.Vector3(rack.spot.x, 0, rack.spot.z);
      const r = { g, done: false, marker: this.marker(pos, { beam: false, label: `Стеллаж ${idx + 1}` }) };
      r.item = this.interact({
        pos, radius: 2.6, hold: 1.0, label: 'Собрать урожай томатов',
        onInteract: () => this.harvest(r),
      });
      return r;
    });
  }

  harvest(r) {
    if (r.done) return;
    r.done = true;
    r.item.remove();
    r.marker.remove();
    this.removeObject(r.g);
    this.harvested++;
    this.reward(15, 'Ящик томатов собран');
    if (this.harvested === this.racks.length) this.startPlanting();
    this.updateObjectives();
  }

  startPlanting() {
    this.ui.toast('Урожай отправлен в кафе района. Теперь — в Новый сквер!', '', 3600);
    this.spots = this.ctx.city.spots.planting.map((s, i) => {
      const pos = new THREE.Vector3(s.x, 0, s.z);
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.06, 16), new THREE.MeshLambertMaterial({ color: '#5a3f2a' }));
      hole.position.set(s.x, SIDEWALK_H + 0.03, s.z);
      this.object(hole);
      const spot = { pos, done: false, hole, marker: this.marker(pos, { beam: i === 0, label: 'Место для дерева' }) };
      spot.item = this.interact({
        pos, radius: 2.4, hold: 1.2, label: 'Посадить дерево',
        onInteract: () => this.plant(spot),
      });
      return spot;
    });
  }

  plant(spot) {
    if (spot.done) return;
    spot.done = true;
    spot.item.remove();
    spot.marker.remove();
    const color = TREE_COLORS[this.plantedCount % TREE_COLORS.length];
    const tree = makeSingleTree(this.plantedCount % 3 === 2 ? 'cone' : 'round', color);
    tree.position.set(spot.pos.x, SIDEWALK_H, spot.pos.z);
    tree.scale.setScalar(0.05);
    this.ctx.scene.add(tree);
    const collider = this.ctx.colliders.addCircle(spot.pos.x, spot.pos.z, 0.35, 6, 'tree');
    planted.push({ group: tree, collider });
    this.growing.push({ tree, t: 0 });
    this.plantedCount++;
    this.reward(20, 'Дерево посажено 🌳');
    if (this.plantedCount === this.spots.length) this.done();
    this.updateObjectives();
  }

  updateObjectives() {
    const harvestDone = this.racks && this.harvested === this.racks.length;
    const list = [{ text: `Собери урожай: ${this.harvested} / 4`, done: harvestDone }];
    list.push({ text: `Посади деревья в Новом сквере: ${this.plantedCount} / 5`, done: this.plantedCount >= 5 });
    this.setObjectives(list);
  }

  async done() {
    // даём дереву дорасти перед финальным диалогом
    await new Promise((r) => setTimeout(r, 1600));
    if (this.disposed) return;
    const ok = await this.say({
      speaker: 'Агроном Луиза', avatar: '👩‍🌾',
      text: 'Посмотри, как сразу стало уютнее! Деревья дают тень, охлаждают улицы в жару, '
        + 'а взрослое дерево поглощает десятки килограммов CO₂ в год.\n\nСпасибо за смену!',
      button: 'Завершить смену',
    });
    if (!ok) return;
    this.finish([
      ['Собрано ящиков томатов', `${this.harvested} / 4`],
      ['Посажено деревьев', `${this.plantedCount} / 5`],
      ['Время смены', this.formatTime()],
    ]);
  }

  update(dt) {
    for (const g of this.growing) {
      if (g.t >= 1) continue;
      g.t = Math.min(1, g.t + dt / 2.2);
      const e = 1 - Math.pow(1 - g.t, 3);
      g.tree.scale.setScalar(0.05 + e * 0.9);
    }
  }

  onDispose() {
    // если смену бросили на середине — деревья, которые не успели вырасти, оставляем как есть
    for (const g of this.growing) g.tree.scale.setScalar(0.95);
    if (this.tomatoGeo) this.tomatoGeo.dispose();
    if (this.red) this.red.dispose();
  }
}
