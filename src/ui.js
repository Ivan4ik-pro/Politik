// Весь интерфейс: HUD, меню, диалоги, мини-игры.
import { device, fmt, isFullscreen, fullscreenSupported } from './device.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor() {
    this.open = new Set();
    this.keyHandlers = [];
    this.onBlockChange = null;
    this._prompt = { text: null, progress: -1, hold: null };
    this._target = { visible: null, angle: null, text: null };
    this._objKey = '';
    this._objList = [];

    // На телефоне панель заданий сворачивается касанием, чтобы не закрывать обзор.
    $('job-panel').addEventListener('click', () => {
      if (device.touch) $('job-panel').classList.toggle('collapsed');
    });
    // подпись кнопки полноэкранного режима
    const fsLabel = () => { $('btn-fullscreen').textContent = isFullscreen() ? 'Выйти из полноэкранного режима' : 'Во весь экран'; };
    document.addEventListener('fullscreenchange', fsLabel);
    document.addEventListener('webkitfullscreenchange', fsLabel);
    fsLabel();

    // Пока открыт любой экран, клавиши получает только он — игра их не видит.
    document.addEventListener('keydown', (e) => {
      const h = this.keyHandlers[this.keyHandlers.length - 1];
      if (!h) return;
      e.stopPropagation();
      if (['Space', 'Enter', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      h.fn(e);
    });
  }

  // ---------------- служебное ----------------
  _show(id, onKey) {
    $(id).classList.remove('hidden');
    this.open.add(id);
    this.keyHandlers = this.keyHandlers.filter((h) => h.id !== id);
    this.keyHandlers.push({ id, fn: onKey || (() => {}) });
    this._blur();
    this._changed();
  }
  _hide(id) {
    $(id).classList.add('hidden');
    this.open.delete(id);
    this.keyHandlers = this.keyHandlers.filter((h) => h.id !== id);
    this._blur();
    this._changed();
  }
  _blur() {
    const a = document.activeElement;
    if (a && a !== document.body && typeof a.blur === 'function') a.blur();
  }
  _changed() { if (this.onBlockChange) this.onBlockChange(this.isBlocking()); }
  isBlocking() { return this.open.size > 0; }
  isOpen(id) { return this.open.has(id); }

  hideLoading() { $('loading').classList.add('hidden'); }

  // ---------------- экраны ----------------
  showStart({ onPlay, onHelp }) {
    $('btn-play').onclick = () => { this._hide('screen-start'); onPlay(); };
    $('btn-help-start').onclick = () => onHelp();
    this._show('screen-start', (e) => {
      if (e.code === 'Enter' || e.code === 'Space') { this._hide('screen-start'); onPlay(); }
    });
  }

  showHelp(onBack) {
    const close = () => { this._hide('screen-help'); if (onBack) onBack(); };
    $('btn-help-back').onclick = close;
    this._show('screen-help', (e) => { if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'KeyH') close(); });
  }

  showJobs(jobs, completed, { closable = true } = {}) {
    return new Promise((resolve) => {
      const cards = $('job-cards');
      cards.innerHTML = '';
      let done = false;
      const finish = (v) => { if (done) return; done = true; this._hide('screen-jobs'); resolve(v); };
      for (const job of jobs) {
        const btn = document.createElement('button');
        btn.className = 'job-card';
        btn.style.setProperty('--card-color', job.color);
        btn.innerHTML = `
          <div class="icon">${job.icon}</div>
          <div>
            <h4>${job.title}</h4>
            <p>${job.short}</p>
            <div class="where">📍 ${job.where}</div>
            <div class="tags">${job.skills.map((s) => `<span class="tag">${s}</span>`).join('')}</div>
          </div>
          ${completed.includes(job.id) ? '<span class="done">✓ пройдено</span>' : ''}`;
        btn.onclick = () => finish(job.id);
        cards.appendChild(btn);
      }
      $('btn-freewalk').onclick = () => finish('walk');
      const closeBtn = $('btn-jobs-close');
      closeBtn.classList.toggle('hidden', !closable);
      closeBtn.onclick = () => finish(null);
      this._show('screen-jobs', (e) => { if ((e.code === 'Escape' || e.code === 'KeyJ') && closable) finish(null); });
      $('screen-jobs').scrollTop = 0;
    });
  }

  showJobDetail(job) {
    return new Promise((resolve) => {
      $('detail-icon').textContent = job.icon;
      $('detail-icon').style.background = job.color + '33';
      $('detail-icon').style.borderColor = job.color;
      $('detail-title').textContent = job.title;
      $('detail-tags').innerHTML = job.skills.map((s) => `<span class="tag">${s}</span>`).join('');
      $('detail-desc').textContent = fmt(job.description);
      $('detail-steps').innerHTML = '';
      for (const s of job.steps) {
        const li = document.createElement('li');
        li.textContent = fmt(s);
        $('detail-steps').appendChild(li);
      }
      $('detail-fact').textContent = job.fact;
      let done = false;
      const finish = (v) => { if (done) return; done = true; this._hide('screen-detail'); resolve(v); };
      $('btn-detail-back').onclick = () => finish(false);
      $('btn-detail-start').onclick = () => finish(true);
      this._show('screen-detail', (e) => {
        if (e.code === 'Escape') finish(false);
        if (e.code === 'Enter') finish(true);
      });
    });
  }

  showPause({ onResume, onJobs, onAbandon, onHelp, onQuality, onFullscreen, canAbandon, canJobs, qualityLabel }) {
    const close = () => { this._hide('screen-pause'); };
    $('btn-resume').onclick = () => { close(); onResume(); };
    $('btn-pause-jobs').onclick = () => { close(); onJobs(); };
    $('btn-pause-jobs').disabled = !canJobs;
    $('btn-pause-jobs').title = canJobs ? '' : 'Сначала приземлись и выйди из аэротакси';
    $('btn-abandon').classList.toggle('hidden', !canAbandon);
    $('btn-abandon').onclick = () => { close(); onAbandon(); };
    $('btn-pause-help').onclick = () => { close(); onHelp(); };
    $('btn-quality').textContent = qualityLabel;
    $('btn-quality').onclick = () => { $('btn-quality').textContent = onQuality(); };
    $('btn-fullscreen').onclick = () => onFullscreen();
    $('btn-fullscreen').classList.toggle('hidden', !fullscreenSupported);
    this._show('screen-pause', (e) => { if (e.code === 'Escape') { close(); onResume(); } });
  }

  showComplete({ icon, title, stats, credits, fact }) {
    return new Promise((resolve) => {
      $('complete-icon').textContent = icon;
      $('complete-job').textContent = title;
      const st = $('complete-stats');
      st.innerHTML = '';
      for (const [k, v] of stats) {
        const a = document.createElement('div'); a.textContent = k;
        const b = document.createElement('div'); b.className = 'v'; b.textContent = v;
        st.append(a, b);
      }
      $('complete-credits').textContent = `+${credits} ⚡ эко-кредитов`;
      $('complete-fact').textContent = fact;
      let done = false;
      const finish = (v) => { if (done) return; done = true; this._hide('screen-complete'); resolve(v); };
      $('btn-complete-walk').onclick = () => finish('walk');
      $('btn-complete-jobs').onclick = () => finish('jobs');
      this._show('screen-complete', (e) => {
        if (e.code === 'Escape') finish('walk');
        if (e.code === 'Enter') finish('jobs');
      });
    });
  }

  // ---------------- диалоги ----------------
  /** options: ['текст', ...] или [{text, disabled}]; возвращает индекс (или -1 при отмене). */
  dialog({ speaker = '', avatar = '💬', text = '', options = ['Дальше'], cancellable = false, grid = false }) {
    return new Promise((resolve) => {
      $('dialog-avatar').textContent = avatar;
      $('dialog-speaker').textContent = speaker;
      $('dialog-text').textContent = fmt(text);
      const box = $('dialog-options');
      box.innerHTML = '';
      box.classList.toggle('grid', grid);
      const opts = options.map((o) => (typeof o === 'string' ? { text: o } : o));
      let done = false;
      const finish = (i) => { if (done) return; done = true; this._hide('dialog'); resolve(i); };
      opts.forEach((o, i) => {
        const b = document.createElement('button');
        b.className = 'opt';
        b.disabled = !!o.disabled;
        const num = document.createElement('span');
        num.className = 'num';
        num.textContent = String(i + 1);
        const t = document.createElement('span');
        t.textContent = fmt(o.text);
        b.append(num, t);
        b.onclick = () => finish(i);
        box.appendChild(b);
      });
      this._show('dialog', (e) => {
        const m = /^(Digit|Numpad)(\d)$/.exec(e.code);
        if (m) {
          const i = Number(m[2]) - 1;
          if (opts[i] && !opts[i].disabled) finish(i);
        } else if ((e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE') && opts.length === 1) {
          finish(0);
        } else if (e.code === 'Escape' && cancellable) {
          finish(-1);
        }
      });
    });
  }

  message({ speaker = '', avatar = '💬', text = '', button = 'Понятно' }) {
    return this.dialog({ speaker, avatar, text, options: [button] });
  }

  /** Мини-игра: остановить бегунок в зелёной зоне hits раз. */
  timingGame({ title, text, hits = 3, zone = 0.2, speed = 0.8 }) {
    return new Promise((resolve) => {
      $('mg-title').textContent = title;
      $('mg-text').textContent = fmt(text);
      const status = $('mg-status');
      const needle = $('mg-needle');
      const zoneEl = $('mg-zone');
      let got = 0, misses = 0, t = Math.random(), freeze = 0, finished = false, last = performance.now();
      let center = 0.5, width = zone;
      const newZone = () => {
        width = Math.max(0.09, zone - got * 0.03);
        center = 0.15 + Math.random() * 0.7;
        zoneEl.style.left = `${(center - width / 2) * 100}%`;
        zoneEl.style.width = `${width * 100}%`;
      };
      const setStatus = (txt, cls) => { status.textContent = txt; status.className = cls || ''; };
      newZone();
      setStatus(`Попаданий: 0 / ${hits}`);
      const pos = () => { const p = t % 2; return p < 1 ? p : 2 - p; };
      const stop = () => {
        if (freeze > 0 || finished) return;
        const p = pos();
        if (Math.abs(p - center) <= width / 2) {
          got++;
          if (got >= hits) {
            setStatus('Синхронизация завершена! ✔', 'ok');
            finished = true;
            setTimeout(() => { this._hide('minigame'); resolve({ misses }); }, 700);
          } else {
            setStatus(`Есть! Попаданий: ${got} / ${hits}`, 'ok');
            newZone();
          }
        } else {
          misses++;
          setStatus(`Мимо! Попаданий: ${got} / ${hits}`, 'bad');
        }
        freeze = 0.45;
      };
      $('mg-btn').onclick = stop;
      const loop = (now) => {
        if (finished && !this.open.has('minigame')) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (freeze > 0) freeze -= dt;
        else if (!finished) t += dt * speed * (1 + got * 0.15);
        needle.style.left = `${pos() * 100}%`;
        if (this.open.has('minigame')) requestAnimationFrame(loop);
      };
      this._show('minigame', (e) => {
        if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'Enter') stop();
      });
      requestAnimationFrame(loop);
    });
  }

  // ---------------- HUD ----------------
  setHUD(v) { $('hud').classList.toggle('hidden', !v); }

  setJob(job) {
    $('job-icon').textContent = job ? job.icon : '🌍';
    $('job-name').textContent = job ? job.title : 'Свободная прогулка';
  }

  /** list: [{text, done, info}] */
  setObjectives(list) {
    const key = JSON.stringify(list) + device.touch;
    if (key === this._objKey) return;
    this._objKey = key;
    this._objList = list;
    const ul = $('objectives');
    ul.innerHTML = '';
    for (const o of list) {
      const li = document.createElement('li');
      li.textContent = fmt(o.text);
      if (o.done) li.classList.add('done');
      if (o.info) li.classList.add('info');
      ul.appendChild(li);
    }
  }

  setCredits(n, bump = false) {
    $('credits-value').textContent = String(n);
    if (bump) {
      const el = $('credits');
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }
  }

  toast(text, kind = '', ms = 3200) {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = fmt(text);
    box.appendChild(el);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 400);
    }, ms);
  }

  /** Перерисовать тексты после смены устройства (клавиатура ↔ сенсорный экран). */
  refreshTexts() { this.setObjectives(this._objList); }

  setPrompt(text, progress = 0, hold = false) {
    const p = this._prompt;
    if (text !== p.text) {
      p.text = text;
      $('prompt').classList.toggle('hidden', !text);
      $('tb-act').classList.toggle('ready', !!text);
      if (text) $('prompt-text').textContent = hold ? `Удерживай — ${text}` : text;
      p.hold = null;
    }
    if (!text) return;
    if (hold !== p.hold) {
      p.hold = hold;
      $('prompt-bar').classList.toggle('hidden', !hold);
      $('prompt-text').textContent = hold ? `Удерживай — ${text}` : text;
    }
    if (hold && Math.abs(progress - p.progress) > 0.005) {
      p.progress = progress;
      $('prompt-bar').firstElementChild.style.width = `${Math.min(100, progress * 100)}%`;
    }
  }

  setTarget(angle, text) {
    const t = this._target;
    const vis = angle !== null;
    if (vis !== t.visible) { t.visible = vis; $('target').classList.toggle('hidden', !vis); }
    if (!vis) return;
    if (t.angle === null || Math.abs(angle - t.angle) > 0.01) {
      t.angle = angle;
      $('target-arrow').style.transform = `rotate(${angle}rad)`;
    }
    if (text !== t.text) { t.text = text; $('target-text').textContent = text; }
  }

  setLockHint(v) { $('lock-hint').classList.toggle('hidden', !v); }

  setFlightMode(v) {
    document.body.classList.toggle('flying', v);
    $('hint-bar').classList.toggle('hidden', v);
    $('fly-hint').classList.toggle('hidden', !v);
    $('alt-meter').classList.toggle('hidden', !v);
  }

  setAltimeter(alt, speedKmh) {
    const a = String(Math.max(0, Math.round(alt)));
    const s = String(Math.round(speedKmh));
    if (this._alt !== a) { this._alt = a; $('alt-value').textContent = a; }
    if (this._spd !== s) { this._spd = s; $('spd-value').textContent = s; }
  }
}
