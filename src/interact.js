// Взаимодействия по клавише E: подойди к объекту — появится подсказка.
// hold > 0 — нужно удерживать E указанное число секунд.
export class Interactions {
  constructor(ui) {
    this.ui = ui;
    this.items = [];
    this.current = null;
    this.holdT = 0;
  }

  add({ pos, radius = 3, label, hold = 0, mode = 'foot', enabled = null, onInteract, priority = 0 }) {
    const item = {
      getPos: typeof pos === 'function' ? pos : () => pos,
      radius, label, hold, mode, enabled, onInteract, priority, alive: true,
      remove: () => this.remove(item),
    };
    this.items.push(item);
    return item;
  }

  remove(item) {
    if (!item) return;
    item.alive = false;
    const i = this.items.indexOf(item);
    if (i >= 0) this.items.splice(i, 1);
    if (this.current === item) { this.current = null; this.holdT = 0; }
  }

  /** ctx: { pos (Vector3 игрока или машины), mode: 'foot'|'vehicle', blocked } */
  update(dt, input, ctx) {
    let best = null, bestScore = Infinity;
    if (!ctx.blocked) {
      for (const it of this.items) {
        if (it.mode !== 'any' && it.mode !== ctx.mode) continue;
        if (it.enabled && !it.enabled()) continue;
        const p = it.getPos();
        if (!p) continue;
        const d = Math.hypot(p.x - ctx.pos.x, p.z - ctx.pos.z);
        const dy = Math.abs((p.y || 0) - ctx.pos.y);
        if (d > it.radius || dy > 6) continue;
        const score = d - it.priority * 100;
        if (score < bestScore) { bestScore = score; best = it; }
      }
    }
    if (best !== this.current) { this.current = best; this.holdT = 0; }
    if (!best) { this.ui.setPrompt(null); return; }

    const label = typeof best.label === 'function' ? best.label() : best.label;
    if (best.hold > 0) {
      if (input.down('KeyE')) {
        this.holdT += dt;
        if (this.holdT >= best.hold) {
          this.holdT = 0;
          this.ui.setPrompt(null);
          input.keys.delete('KeyE'); // чтобы следующее действие не сработало сразу
          const it = best;
          this.current = null;
          it.onInteract(it);
          return;
        }
      } else {
        this.holdT = Math.max(0, this.holdT - dt * 2);
      }
      this.ui.setPrompt(label, this.holdT / best.hold, true);
    } else {
      this.ui.setPrompt(label, 0, false);
      if (input.wasPressed('KeyE')) {
        const it = best;
        this.current = null;
        this.ui.setPrompt(null);
        it.onInteract(it);
      }
    }
  }
}
