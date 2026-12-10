import { JOBS } from './index.js';

const STORAGE_KEY = 'europa2050-progress-v1';

export const FREE_WALK_OBJECTIVES = [
  { text: 'Подойди к «Бирже профессий» на площади или нажми {J}', info: true },
  { text: 'На Вертипорте ждёт аэротакси — можно полетать!', info: true },
];

/** Управляет текущей сменой, кредитами и сохранением прогресса. */
export class JobManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.current = null;
    this.lastRun = null;
    this.progress = this._load();
    ctx.ui.setCredits(this.progress.credits);
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        return { credits: Number(p.credits) || 0, completed: Array.isArray(p.completed) ? p.completed : [] };
      }
    } catch (_) { /* приватный режим браузера и т.п. */ }
    return { credits: 0, completed: [] };
  }

  _save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.progress)); } catch (_) { /* ignore */ }
  }

  get jobs() { return JOBS; }
  byId(id) { return JOBS.find((j) => j.id === id); }

  addCredits(n) {
    this.progress.credits += n;
    this.ctx.ui.setCredits(this.progress.credits, true);
    this._save();
  }

  start(def) {
    this.stop();
    if (this.lastRun) { this.lastRun.dispose(); this.lastRun = null; }
    this.ctx.ui.setJob(def);
    this.current = new def.Run(this.ctx, def);
    this.ctx.ui.toast(`Смена началась: ${def.title}`, '', 2600);
  }

  /** Прервать текущую смену (без награды). */
  stop() {
    if (this.current) {
      this.current.dispose();
      this.current = null;
    }
    this.ctx.ui.setJob(null);
    this.ctx.ui.setObjectives(FREE_WALK_OBJECTIVES);
  }

  onFinished(run, stats) {
    if (!this.progress.completed.includes(run.def.id)) this.progress.completed.push(run.def.id);
    this._save();
    this.current = null;
    this.lastRun = run;
    this.ctx.ui.setJob(null);
    this.ctx.ui.setObjectives(FREE_WALK_OBJECTIVES);
    this.ctx.onJobComplete(run.def, stats, run.earned);
  }

  update(dt) {
    if (this.current) this.current.update(dt);
    if (this.lastRun && !this.lastRun.disposed) this.lastRun.update(dt);
  }
}
