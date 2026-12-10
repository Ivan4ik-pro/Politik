// Определение устройства: компьютер (клавиатура + мышь) или телефон/планшет (сенсорный экран).
// Режим можно принудительно включить ссылкой ?touch=1 (или выключить ?touch=0).

const params = new URLSearchParams(location.search);
const forced = params.get('touch');
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export const device = {
  touch: forced === '1' || (forced !== '0' && coarse),
  forced: forced === '1' || forced === '0',
};

const listeners = [];
/** Подписаться на смену режима (например, на ноутбуке с сенсорным экраном). */
export function onDeviceChange(fn) { listeners.push(fn); }

export function setTouch(v) {
  if (device.touch === v) return;
  device.touch = v;
  document.body.classList.toggle('touch', v);
  for (const fn of listeners) fn(v);
}

document.body.classList.toggle('touch', device.touch);

// Гибридные устройства: коснулись экрана — показываем сенсорное управление,
// начали ходить с клавиатуры — прячем его.
if (!device.forced) {
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') setTouch(true); }, true);
  window.addEventListener('keydown', (e) => {
    if (/^(Key[WASD]|Arrow)/.test(e.code)) setTouch(false);
  }, true);
}

// iOS Safari игнорирует запрет масштабирования в meta viewport — запрещаем жест «щипок» вручную,
// иначе вместо приближения камеры будет масштабироваться вся страница.
document.addEventListener('gesturestart', (e) => e.preventDefault());

// Подписи управления в текстах: {E}, {J} и т.д. заменяются под текущее устройство.
const KEYBOARD = {
  E: 'E',
  J: 'J',
  UP: 'Пробел',
  DOWN: 'Shift',
  FLY: 'W — газ, Пробел — вверх, Shift — вниз, A/D или мышь — поворот',
  STOP: 'Пробел (или E, или кнопку)',
  MENU: 'Esc',
};
const TOUCH = {
  E: '✋',
  J: '💼',
  UP: '▲',
  DOWN: '▼',
  FLY: 'Джойстик слева — газ и поворот, ▲ — вверх, ▼ — вниз',
  STOP: 'кнопку «СТОП»',
  MENU: '☰',
};

export function fmt(text) {
  if (typeof text !== 'string' || text.indexOf('{') < 0) return text;
  const map = device.touch ? TOUCH : KEYBOARD;
  return text.replace(/\{([A-Z]+)\}/g, (m, k) => (k in map ? map[k] : m));
}

// ---------------- Полноэкранный режим ----------------
const root = document.documentElement;
export const fullscreenSupported = !!(root.requestFullscreen || root.webkitRequestFullscreen);

export function isFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}

export function enterFullscreen() {
  if (!fullscreenSupported || isFullscreen()) return;
  try {
    const req = root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen();
    if (req && typeof req.then === 'function') {
      req.then(() => {
        // на Android можно закрепить горизонтальную ориентацию (только в полноэкранном режиме)
        const o = screen.orientation;
        if (o && typeof o.lock === 'function') o.lock('landscape').catch(() => {});
      }).catch(() => {});
    }
  } catch (_) { /* браузер не разрешил — играем как есть */ }
}

export function exitFullscreen() {
  try {
    if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
  } catch (_) { /* ignore */ }
}
