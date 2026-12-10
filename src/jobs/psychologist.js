import * as THREE from 'three';
import { JobRun } from './base.js';
import { HumanModel } from '../world/models.js';
import { makeIconSprite } from '../utils.js';
import { SIDEWALK_H } from '../config.js';

const CITIZENS = [
  {
    name: 'Анна, дизайнер на удалёнке', avatar: '👩‍💻', at: [-111, -59.9], yaw: 0, sit: true,
    look: { shirt: '#e17055', pants: '#2d3436', skin: '#f1c7a5', hair: '#5a3a22' },
    text: 'Я уже месяц работаю из дома. Созвоны, чаты, уведомления… А поговорить вживую не с кем. Кажется, я совсем одна.',
    options: [
      { text: 'Просто работай больше — так время быстрее идёт.', reply: 'Работать ещё больше? Мне от этого только хуже…' },
      { text: 'Звучит тяжело. Давай подумаем, с кем ты могла бы встретиться вживую на этой неделе? Может, прогулка в этом парке с коллегой или соседкой?', ok: true },
      { text: 'Скачай ещё одно приложение для общения.', reply: 'Ещё один экран? Я и так в них живу…' },
    ],
    thanks: 'Знаешь… соседка давно звала меня на йогу в парке. Пожалуй, соглашусь! Спасибо, что выслушал(а).',
  },
  {
    name: 'Лукас, студент', avatar: '🧑‍🎓', at: [7, -7], yaw: -Math.PI / 4, sit: false,
    look: { shirt: '#0984e3', pants: '#636e72', skin: '#e0ac85', hair: '#2d1f14' },
    text: 'Все говорят, что искусственный интеллект скоро всё будет делать сам. Зачем мне тогда учиться? Я не понимаю, кем мне быть…',
    options: [
      { text: 'Да, учиться бессмысленно — ИИ всё равно умнее.', reply: 'Вот и я так думаю… и от этого совсем грустно.' },
      { text: 'Не думай об этом, отвлекись на игры.', reply: 'Отвлекусь, а тревога-то никуда не денется…' },
      { text: 'Твоя тревога понятна — мир правда меняется. Но ИИ — это инструмент, а людям по-прежнему нужны творчество, забота и умение работать вместе. Давай подумаем, что тебе интересно и какие новые профессии с этим связаны.', ok: true },
    ],
    thanks: 'Мне всегда нравилось чинить вещи… Говорят, в Роболабе берут стажёров! Схожу туда завтра.',
  },
  {
    name: 'Марио, пенсионер', avatar: '👴', at: [-64, -47.9], yaw: 0, sit: true,
    look: { shirt: '#6c5ce7', pants: '#2d3436', skin: '#f6d7bf', hair: '#d9d4cc' },
    text: 'Дети подарили мне «умный дом». Он со мной разговаривает, сам включает свет… А я путаюсь в кнопках и чувствую себя беспомощным.',
    options: [
      { text: 'Это нормально: всё новое сначала кажется сложным. В библиотеке есть бесплатные курсы цифровой грамотности, где всё объясняют спокойно и по шагам. Хотите, помогу записаться?', ok: true },
      { text: 'Ну это же элементарно, разберётесь.', reply: 'Элементарно… Вам легко говорить.' },
      { text: 'Отключите всё и живите как раньше.', reply: 'Но дети хотели как лучше… Не хочу их обижать.' },
    ],
    thanks: 'Курсы? А я-то думал, что я один такой непонятливый… Записывайте! Спасибо тебе.',
  },
];

export class PsychologistRun extends JobRun {
  constructor(ctx, def) {
    super(ctx, def);
    this.people = [];
    this.helped = 0;
    this.firstTry = 0;
    this.time = 0;
    this.goToWorkplace(ctx.city.places.wellbeing, 'Начать смену в Центре благополучия', () => this.briefing());
  }

  async briefing() {
    const ok = await this.say({
      speaker: 'Доктор Мия, Центр благополучия', avatar: '👩‍⚕️',
      text: 'Добро пожаловать! Технологии делают жизнь удобнее, но иногда людям от них тревожно или одиноко.\n\n'
        + 'Нам написали три человека — они отмечены на карте. Поговори с каждым. '
        + 'Главное правило: не спеши давать советы — сначала покажи, что понимаешь чувства человека.',
      button: 'Иду помогать',
    });
    if (!ok) return;
    for (const def of CITIZENS) this.spawn(def);
    this.updateObjectives();
  }

  spawn(def) {
    const h = new HumanModel(def.look);
    h.group.position.set(def.at[0], def.sit ? SIDEWALK_H - 0.27 : SIDEWALK_H, def.at[1]);
    h.group.rotation.y = def.yaw;
    if (def.sit) h.setPose('sit');
    this.object(h.group);
    const icon = makeIconSprite('☁️', { bg: '#dfe6e9', size: 1.0, ring: '#636e72' });
    icon.position.set(0, 2.55, 0);
    h.group.add(icon);
    if (!def.sit) this.collider(this.ctx.colliders.addCircle(def.at[0], def.at[1], 0.45, 2, 'npc'));
    const pos = new THREE.Vector3(def.at[0], 0, def.at[1]);
    const person = { def, model: h, icon, helped: false, pos, mistakes: 0, marker: this.marker(pos, { label: def.name }) };
    person.item = this.interact({ pos, radius: 3, label: `Поговорить: ${def.name}`, onInteract: () => this.talk(person) });
    this.people.push(person);
  }

  updateObjectives() {
    const list = [{ text: `Поддержи жителей: ${this.helped} / ${CITIZENS.length}`, done: this.helped === CITIZENS.length }];
    for (const p of this.people) list.push({ text: p.def.name, done: p.helped });
    if (this.helped === CITIZENS.length) list.push({ text: 'Вернись в Центр благополучия' });
    this.setObjectives(list);
  }

  async talk(person) {
    if (person.helped) return;
    const disabled = new Set();
    while (!this.disposed) {
      const choice = await this.ask({
        speaker: person.def.name, avatar: person.def.avatar, text: person.def.text,
        options: person.def.options.map((o, i) => ({ text: o.text, disabled: disabled.has(i) })),
        cancellable: true,
      });
      if (choice === null || choice < 0) return;
      const opt = person.def.options[choice];
      if (opt.ok) break;
      person.mistakes++;
      disabled.add(choice);
      const ok = await this.say({ speaker: person.def.name, avatar: person.def.avatar, text: opt.reply, button: 'Попробовать иначе' });
      if (!ok) return;
    }
    if (this.disposed) return;
    const ok = await this.say({ speaker: person.def.name, avatar: person.def.avatar, text: person.def.thanks, button: 'Рад(а) помочь' });
    if (!ok) return;
    person.helped = true;
    if (person.mistakes === 0) this.firstTry++;
    this.helped++;
    person.item.remove();
    person.marker.remove();
    person.model.group.remove(person.icon);
    const heart = makeIconSprite('💚', { bg: '#ffffff', size: 1.0, ring: '#2ee6a6' });
    heart.position.set(0, 2.55, 0);
    person.model.group.add(heart);
    person.heart = heart;
    this.reward(person.mistakes === 0 ? 50 : 30, 'Человеку стало легче');
    if (this.helped === CITIZENS.length) this.allHelped();
    this.updateObjectives();
  }

  allHelped() {
    const p = this.ctx.city.places.wellbeing;
    const pos = new THREE.Vector3(p.x, 0, p.z);
    const m = this.marker(pos, { label: p.name });
    const it = this.interact({
      pos, radius: 3.5, label: 'Заполнить дневник смены',
      onInteract: async () => {
        m.remove(); it.remove();
        const ok = await this.say({
          speaker: 'Доктор Мия, Центр благополучия', avatar: '👩‍⚕️',
          text: 'Прекрасная смена! Ты помог(ла) трём людям почувствовать, что они не одни.\n\n'
            + 'Даже когда рядом умные машины, умение слушать и сопереживать остаётся сугубо человеческим навыком.',
          button: 'Завершить смену',
        });
        if (!ok) return;
        this.finish([
          ['Поддержано жителей', `${this.helped} / ${CITIZENS.length}`],
          ['Верных ответов с первой попытки', `${this.firstTry} / ${CITIZENS.length}`],
          ['Время смены', this.formatTime()],
        ]);
      },
    });
  }

  update(dt) {
    this.time += dt;
    for (const p of this.people) {
      if (p.def.sit) p.model.animate(dt, 0);
      else if (p.helped) { p.model.animate(dt, 0); p.model.wave(this.time); }
      else p.model.animate(dt, 0);
      const ic = p.heart || p.icon;
      ic.position.y = 2.55 + Math.sin(this.time * 2.5) * 0.08;
    }
  }
}
