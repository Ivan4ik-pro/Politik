// Клавиатура и мышь. Используются коды клавиш (e.code), поэтому управление
// работает на любой раскладке — и на русской, и на английской.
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
