// Клавиатура, мышь и сенсорный экран. Используются коды клавиш (e.code), поэтому управление
// работает на любой раскладке — и на русской, и на английской.
// Экранные кнопки телефона «нажимают» те же коды (press/release), джойстик задаёт moveX/moveY.
const TOUCH_LOOK = 1.5; // чувствительность поворота камеры пальцем относительно мыши

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.dragging = false;
    this.locked = false;
    this.blocked = false; // когда открыто меню/диалог
    this.onCanvasDown = null;
    // аналоговое движение от экранного джойстика: x — вправо, y — вперёд, от -1 до 1
    this.moveX = 0;
    this.moveY = 0;
    this.touchLooked = false; // игрок хоть раз крутил камеру пальцем
    this._looks = new Map();  // пальцы, которые сейчас крутят камеру
    this._pinch = 0;

    const GAME_KEYS = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (!this.blocked && GAME_KEYS.includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); });

    // Сенсорный экран: один палец по 3D-сцене крутит камеру, два пальца — приближают/отдаляют.
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      e.preventDefault(); // не нужны «мышиные» события-дубликаты и захват указателя
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* синтетические события в тестах */ }
      this._looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this._pinch = this._pinchDist();
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = this._looks.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (this._looks.size >= 2) {
        const d = this._pinchDist();
        if (this._pinch > 0) this.wheel -= (d - this._pinch) * 0.02;
        this._pinch = d;
      } else if (!this.blocked) {
        this.mouseDX += Math.max(-120, Math.min(120, dx)) * TOUCH_LOOK;
        this.mouseDY += Math.max(-120, Math.min(120, dy)) * TOUCH_LOOK;
        if (Math.abs(dx) + Math.abs(dy) > 2) this.touchLooked = true;
      }
    });
    const endLook = (e) => {
      if (!this._looks.delete(e.pointerId)) return;
      this._pinch = this._pinchDist();
    };
    canvas.addEventListener('pointerup', endLook);
    canvas.addEventListener('pointercancel', endLook);
    canvas.addEventListener('lostpointercapture', endLook);

    canvas.addEventListener('mousedown', (e) => {
      this.dragging = true;
      if (this.onCanvasDown) this.onCanvasDown(e);
    });
    window.addEventListener('mouseup', () => { this.dragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (this.locked || this.dragging) {
        // защита от редких гигантских скачков movementX в некоторых браузерах
        const dx = Math.max(-200, Math.min(200, e.movementX || 0));
        const dy = Math.max(-200, Math.min(200, e.movementY || 0));
        this.mouseDX += dx;
        this.mouseDY += dy;
      }
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheel += Math.sign(e.deltaY);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.onLockChange) this.onLockChange(this.locked);
    });
    document.addEventListener('pointerlockerror', () => { this.locked = false; });
  }

  _pinchDist() {
    if (this._looks.size < 2) return 0;
    const [a, b] = [...this._looks.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  /** Экранная кнопка нажата (ведёт себя как клавиша). */
  press(code) { this.pressed.add(code); this.keys.add(code); }
  /** Экранная кнопка отпущена. */
  release(code) { this.keys.delete(code); }

  down(code) { return !this.blocked && this.keys.has(code); }
  wasPressed(code) { return !this.blocked && this.pressed.has(code); }
  /** Нажатие, которое видно даже при открытом меню (Esc, J и т.п.). */
  rawPressed(code) { return this.pressed.has(code); }

  endFrame() {
    this.pressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }

  reset() {
    this.keys.clear();
    this.pressed.clear();
    this.dragging = false;
    this.mouseDX = this.mouseDY = 0;
    this.moveX = this.moveY = 0;
    this._looks.clear();
    this._pinch = 0;
    if (this.onReset) this.onReset();
  }

  requestLock() {
    if (this.locked || !this.canvas.requestPointerLock) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) { /* браузер может запретить — тогда работает перетаскивание мышью */ }
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }
}
