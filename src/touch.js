// Экранное управление для телефонов и планшетов:
// плавающий джойстик слева (появляется там, где коснулся пальцем) и кнопки справа.
const $ = (id) => document.getElementById(id);

const RADIUS = 52;     // насколько далеко отводится ручка джойстика, px
const DEAD_ZONE = 0.12;

function capture(el, e) {
  try { el.setPointerCapture(e.pointerId); } catch (_) { /* синтетические события в тестах */ }
}

export class TouchControls {
  constructor(input) {
    this.input = input;
    this.zone = $('joy-zone');
    this.base = $('joy-base');
    this.knob = $('joy-knob');
    this.joyId = null;
    this.origin = { x: 0, y: 0 };

    this._bindJoystick();
    // каждая кнопка «нажимает» свою клавишу, пока на ней палец
    for (const btn of document.querySelectorAll('#touch-ui [data-key]')) this._bindButton(btn);
    // подсказку-действие тоже можно нажать пальцем
    this._bindButton($('prompt'), 'KeyE');

    input.onReset = () => this.reset();
  }

  _bindJoystick() {
    const z = this.zone;
    z.addEventListener('pointerdown', (e) => {
      if (this.joyId !== null) return;
      e.preventDefault();
      this.joyId = e.pointerId;
      capture(z, e);
      // база джойстика появляется под пальцем (но не вылезает за край экрана)
      const r = z.getBoundingClientRect();
      const x = Math.max(r.left + RADIUS + 8, Math.min(r.right - RADIUS - 8, e.clientX));
      const y = Math.max(r.top + RADIUS + 8, Math.min(r.bottom - RADIUS - 8, e.clientY));
      this.origin = { x, y };
      this.base.style.left = `${x - r.left}px`;
      this.base.style.top = `${y - r.top}px`;
      this.base.classList.add('active');
      this._move(e);
    });
    z.addEventListener('pointermove', (e) => { if (e.pointerId === this.joyId) this._move(e); });
    const end = (e) => { if (e.pointerId === this.joyId) this._release(); };
    z.addEventListener('pointerup', end);
    z.addEventListener('pointercancel', end);
    z.addEventListener('lostpointercapture', end);
  }

  _move(e) {
    let dx = e.clientX - this.origin.x, dy = e.clientY - this.origin.y;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) { dx *= RADIUS / len; dy *= RADIUS / len; }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    let mx = dx / RADIUS, my = -dy / RADIUS;
    const m = Math.hypot(mx, my);
    if (m < DEAD_ZONE) { mx = 0; my = 0; } else {
      const k = (m - DEAD_ZONE) / (1 - DEAD_ZONE) / m; // плавный старт после мёртвой зоны
      mx *= k; my *= k;
    }
    this.input.moveX = mx;
    this.input.moveY = my;
  }

  _release() {
    this.joyId = null;
    this.input.moveX = 0;
    this.input.moveY = 0;
    this.knob.style.transform = '';
    this.base.classList.remove('active');
    this.base.style.left = '';
    this.base.style.top = '';
  }

  _bindButton(btn, codeOverride) {
    const code = codeOverride || btn.dataset.key;
    let id = null;
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && !document.body.classList.contains('touch')) return;
      e.preventDefault();
      if (id !== null) return;
      id = e.pointerId;
      capture(btn, e);
      btn.classList.add('down');
      this.input.press(code);
    });
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      btn.classList.remove('down');
      this.input.release(code);
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Сброс при открытии меню/диалога. */
  reset() {
    if (this.joyId !== null) this._release();
    for (const b of document.querySelectorAll('#touch-ui .down')) b.classList.remove('down');
  }
}
