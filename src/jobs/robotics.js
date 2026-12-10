import * as THREE from 'three';
import { JobRun } from './base.js';
import { makeRobot } from '../world/models.js';
import { makeIconSprite } from '../utils.js';
import { SIDEWALK_H } from '../config.js';

const ROBOTS = [
  {
    name: 'Робот-садовник «Флора»', accent: '#2ecc71', at: [66, 58], yaw: -Math.PI / 2,
    problem: 'Робот поливает сорняки и проезжает мимо цветов. Похоже, он перестал различать растения.',
    options: ['Камера и модуль компьютерного зрения', 'Колёсный привод', 'Аккумулятор'],
    correct: 0,
    hint: 'Подсказка: какой модуль отвечает за то, что робот «видит» и узнаёт объекты?',
  },
  {
    name: 'Робот-уборщик «Чистюля»', accent: '#3498db', at: [-10, 3], yaw: Math.PI / 2,
    problem: 'Робот проезжает пару метров и выключается. Индикатор заряда мигает красным, хотя он только что стоял на зарядке.',
    options: ['Манипулятор (рука робота)', 'Аккумулятор и система питания', 'Микрофон'],
    correct: 1,
    hint: 'Подсказка: проблема явно связана с энергией.',
  },
  {
    name: 'Робот-курьер «Пакетик»', accent: '#ff9f43', at: [-52, -55], yaw: Math.PI,
    problem: 'Камера работает, но робот врезается в столбы и не объезжает пешеходов. Датчик расстояния не отвечает.',
    options: ['Динамик', 'Сенсорный экран', 'Лидар — лазерный датчик расстояния'],
    correct: 2,
    hint: 'Подсказка: какой датчик измеряет расстояние до препятствий?',
  },
];

export class RoboticsRun extends JobRun {
  constructor(ctx, def) {
    super(ctx, def);
    this.robots = [];
    this.fixed = 0;
    this.mistakes = 0;
    this.time = 0;
    this.goToWorkplace(ctx.city.places.robolab, 'Начать смену в Роболабе', () => this.briefing());
  }

  async briefing() {
    const ok = await this.say({
      speaker: 'Инженер Софи, Роболаб', avatar: '👩‍🔬',
      text: 'Привет, коллега! Сегодня у нас аврал: в городе сломались три сервисных робота.\n\n'
        + 'Найди каждого (они отмечены на карте), проведи диагностику — удерживай {E} — и реши, какой модуль заменить. '
        + 'Помни: хороший инженер сначала думает, потом меняет детали!',
      button: 'Беру инструменты!',
    });
    if (!ok) return;
    this.spawnRobots();
  }

  spawnRobots() {
    for (const def of ROBOTS) {
      const r = makeRobot(def.accent);
      r.group.position.set(def.at[0], SIDEWALK_H, def.at[1]);
      r.group.rotation.y = def.yaw;
      r.group.rotation.z = 0.12;
      this.object(r.group);
      const icon = makeIconSprite('!', { bg: '#ff5252', fg: '#ffffff', size: 0.9 });
      icon.position.set(0, 2.8, 0);
      r.group.add(icon);
      const sparks = new THREE.Group();
      const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffd54a' });
      for (let k = 0; k < 6; k++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), sparkMat);
        sparks.add(s);
      }
      sparks.position.y = 1.5;
      r.group.add(sparks);
      this.collider(this.ctx.colliders.addCircle(def.at[0], def.at[1], 0.6, 2.2, 'robot'));
      const pos = new THREE.Vector3(def.at[0], 0, def.at[1]);
      const robot = { def, model: r, icon, sparks, fixed: false, pos, marker: this.marker(pos, { label: def.name }) };
      robot.item = this.interact({
        pos, radius: 3.2, hold: 1.4, label: `Диагностика: ${def.name}`,
        onInteract: () => this.diagnose(robot),
      });
      this.robots.push(robot);
    }
    this.updateObjectives();
  }

  updateObjectives() {
    const list = [{ text: `Почини роботов: ${this.fixed} / ${ROBOTS.length}`, done: this.fixed === ROBOTS.length }];
    for (const r of this.robots) list.push({ text: r.def.name, done: r.fixed });
    if (this.fixed === ROBOTS.length) list.push({ text: 'Вернись в Роболаб и загрузи отчёт' });
    this.setObjectives(list);
  }

  async diagnose(robot) {
    if (robot.fixed) return;
    const disabled = new Set();
    while (!this.disposed) {
      const choice = await this.ask({
        speaker: robot.def.name, avatar: '🤖',
        text: `ДИАГНОСТИКА: ${robot.def.problem}\n\nКакой модуль нужно заменить?`,
        options: robot.def.options.map((t, i) => ({ text: t, disabled: disabled.has(i) })),
        cancellable: true,
      });
      if (choice === null || choice < 0) return; // отошли от робота
      if (choice === robot.def.correct) break;
      this.mistakes++;
      disabled.add(choice);
      this.ui.toast(`Не помогло. ${robot.def.hint}`, 'warn', 4200);
    }
    if (this.disposed) return;
    robot.fixed = true;
    this.fixed++;
    robot.item.remove();
    robot.marker.remove();
    robot.model.group.remove(robot.icon, robot.sparks);
    robot.model.status.color.set('#3dff8b');
    robot.model.group.rotation.z = 0;
    this.reward(40, `${robot.def.name} снова в строю!`);
    if (this.fixed === ROBOTS.length) this.allFixed();
    this.updateObjectives();
  }

  allFixed() {
    const p = this.ctx.city.places.robolab;
    const pos = new THREE.Vector3(p.x, 0, p.z);
    const m = this.marker(pos, { label: 'Роболаб' });
    const it = this.interact({
      pos, radius: 3.5, label: 'Загрузить отчёт',
      onInteract: async () => {
        m.remove(); it.remove();
        const ok = await this.say({
          speaker: 'Инженер Софи, Роболаб', avatar: '👩‍🔬',
          text: `Отличная работа! Все три робота снова помогают городу.${this.mistakes === 0 ? ' И ни одной ошибки в диагностике — впечатляет!' : ''}\n\n`
            + 'А теперь бонус: собери себе робота-помощника. Он будет ходить за тобой по городу.',
          button: 'Ура!',
        });
        if (!ok) return;
        const c = await this.ask({
          speaker: 'Конструктор роботов', avatar: '🛠️',
          text: 'Выбери цвет корпуса своего помощника:',
          options: ['Бирюзовый', 'Оранжевый', 'Фиолетовый', 'Спасибо, не надо'],
        });
        if (c === null) return;
        const colors = ['#2ee6a6', '#ff9f43', '#a55eea'];
        if (c >= 0 && c < 3) this.ctx.setCompanion(colors[c]);
        this.finish([
          ['Роботов починено', `${this.fixed} / ${ROBOTS.length}`],
          ['Ошибок диагностики', String(this.mistakes)],
          ['Время смены', this.formatTime()],
        ]);
      },
    });
  }

  update(dt) {
    this.time += dt;
    for (const r of this.robots) {
      if (!r.fixed) {
        r.model.head.rotation.z = Math.sin(this.time * 9) * 0.06;
        r.sparks.children.forEach((s, k) => {
          const a = this.time * 6 + k * 1.3;
          s.position.set(Math.cos(a * 1.7) * 0.5, ((this.time * 2 + k * 0.37) % 1) * 0.6, Math.sin(a) * 0.5);
        });
        r.model.status.color.set(Math.sin(this.time * 10) > 0 ? '#ff3b3b' : '#550000');
      } else {
        r.model.head.rotation.y = Math.sin(this.time * 1.5) * 0.6;
        r.model.armL.rotation.x = -0.4 + Math.sin(this.time * 3) * 0.3;
        r.model.armR.rotation.x = -0.4 - Math.sin(this.time * 3) * 0.3;
      }
    }
  }
}
