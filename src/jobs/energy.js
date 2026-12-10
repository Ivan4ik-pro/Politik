import * as THREE from 'three';
import { JobRun } from './base.js';

export class EnergyRun extends JobRun {
  constructor(ctx, def) {
    super(ctx, def);
    this.fixedCount = 0;
    this.misses = 0;
    this.targets = [];
    this.goToWorkplace(ctx.city.places.energyhub, 'Начать смену в Энергохабе', () => this.briefing());
  }

  async briefing() {
    const ok = await this.say({
      speaker: 'Инженер Ларс, Энергохаб', avatar: '👷',
      text: 'Ночью была гроза, и три ветряка в ветропарке к востоку от города аварийно остановились. '
        + 'Без них городу не хватает чистой энергии.\n\n'
        + 'Дойди до каждой турбины и перезапусти её: нужно синхронизировать частоту генератора с городской сетью. '
        + 'Ветропарк — сразу за восточной окраиной, у дороги.',
      button: 'Иду!',
    });
    if (!ok) return;
    const turbines = this.ctx.env.turbines.slice(0, 3);
    turbines.forEach((t, i) => {
      t.broken = true;
      const pos = new THREE.Vector3(t.x - 3.5, 0, t.z);
      const target = { t, pos, done: false, index: i, marker: this.marker(pos, { label: `Турбина ${i + 1}`, height: 50 }) };
      target.item = this.interact({
        pos, radius: 5, label: `Перезапустить турбину №${i + 1}`,
        onInteract: () => this.restart(target),
      });
      this.targets.push(target);
    });
    this.updateObjectives();
  }

  async restart(target) {
    if (target.done || this.busy) return;
    this.busy = true;
    const res = await this.ctx.ui.timingGame({
      title: `Синхронизация турбины №${target.index + 1}`,
      text: 'Нажимай Пробел (или E, или кнопку), когда бегунок в зелёной зоне. Три попадания — и частота совпадёт с сетью 50 Гц.',
      hits: 3,
      zone: 0.24 - this.fixedCount * 0.03,
      speed: 0.75 + this.fixedCount * 0.15,
    });
    this.busy = false;
    if (this.disposed) return;
    this.misses += res.misses;
    target.done = true;
    target.t.broken = false;
    target.item.remove();
    target.marker.remove();
    this.fixedCount++;
    this.reward(res.misses === 0 ? 45 : 30, `Турбина №${target.index + 1} запущена`);
    if (this.fixedCount === this.targets.length) this.allFixed();
    this.updateObjectives();
  }

  updateObjectives() {
    const pct = Math.round(((4 + this.fixedCount * 2) / 10) * 100);
    const list = [
      { text: `Перезапусти ветряки: ${this.fixedCount} / 3`, done: this.fixedCount === 3 },
      { text: `Чистая энергия в сети: ${pct}%`, info: true },
    ];
    if (this.fixedCount === 3) list.push({ text: 'Вернись в Энергохаб' });
    this.setObjectives(list);
  }

  allFixed() {
    const p = this.ctx.city.places.energyhub;
    const pos = new THREE.Vector3(p.x, 0, p.z);
    const m = this.marker(pos, { label: p.name });
    const it = this.interact({
      pos, radius: 3.5, label: 'Сдать отчёт',
      onInteract: async () => {
        m.remove(); it.remove();
        const ok = await this.say({
          speaker: 'Инженер Ларс, Энергохаб', avatar: '👷',
          text: 'Все турбины крутятся, город снова на 100% чистой энергии! '
            + 'Излишки ветра мы запасаем в батареях — вечером они питают трамваи и уличный свет.',
          button: 'Завершить смену',
        });
        if (!ok) return;
        this.finish([
          ['Турбин запущено', '3 / 3'],
          ['Промахов при синхронизации', String(this.misses)],
          ['Время смены', this.formatTime()],
        ]);
      },
    });
  }

  onDispose() {
    for (const t of this.ctx.env.turbines) t.broken = false;
  }
}
