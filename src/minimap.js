import { CITY_HALF, N, ROAD, roadLine } from './config.js';

// Миникарта: заранее нарисованная карта города, вращается вместе с камерой.
const SCALE = 2;          // пикселей на метр в заготовке
const EXTENT = 520;       // половина размера заготовки в метрах
const VIEW = 95;          // радиус видимой области в метрах

export class Minimap {
  constructor(canvas, city, env) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.size = canvas.width;
    this.nEl = document.getElementById('minimap-n');
    const S = EXTENT * 2 * SCALE;
    const off = document.createElement('canvas');
    off.width = off.height = S;
    const c = off.getContext('2d');
    const X = (x) => (x + EXTENT) * SCALE;
    c.fillStyle = '#79b35d';
    c.fillRect(0, 0, S, S);
    // озеро и поля
    c.fillStyle = '#5aa0d0';
    c.beginPath(); c.arc(X(env.lake.x), X(env.lake.z), env.lake.r * SCALE, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#c9b860';
    c.fillRect(X(-560), X(-260), 310 * SCALE, 520 * SCALE);
    const sf = env.solarFarm;
    c.fillStyle = '#35507a';
    c.fillRect(X(sf.minX), X(sf.minZ), (sf.maxX - sf.minX) * SCALE, (sf.maxZ - sf.minZ) * SCALE);
    // город
    c.fillStyle = '#5b6168';
    c.fillRect(X(-CITY_HALF), X(-CITY_HALF), CITY_HALF * 2 * SCALE, CITY_HALF * 2 * SCALE);
    c.fillStyle = '#c9c4ba';
    for (const b of city.blocks) c.fillRect(X(b.cx - 22), X(b.cz - 22), 44 * SCALE, 44 * SCALE);
    c.fillStyle = '#86c46a';
    for (const p of city.map.parks) c.fillRect(X(p.minX), X(p.minZ), (p.maxX - p.minX) * SCALE, (p.maxZ - p.minZ) * SCALE);
    c.fillStyle = '#e8dcc5';
    for (const p of city.map.plazas) c.fillRect(X(p.minX), X(p.minZ), (p.maxX - p.minX) * SCALE, (p.maxZ - p.minZ) * SCALE);
    c.fillStyle = '#5aa0d0';
    for (const w of city.map.water) { c.beginPath(); c.arc(X(w.x), X(w.z), w.r * SCALE, 0, Math.PI * 2); c.fill(); }
    for (const b of city.map.buildings) {
      c.fillStyle = b.kind === 'special' ? '#f2b84b' : b.kind === 'tower' ? '#7f97ad' : '#a7a29a';
      c.fillRect(X(b.minX), X(b.minZ), (b.maxX - b.minX) * SCALE, (b.maxZ - b.minZ) * SCALE);
    }
    c.fillStyle = '#2b3a46';
    for (const p of city.map.pads) { c.beginPath(); c.arc(X(p.x), X(p.z), p.r * SCALE, 0, Math.PI * 2); c.fill(); }
    // разметка дорог
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 1;
    c.setLineDash([4, 4]);
    for (let k = 0; k <= N; k++) {
      const L = roadLine(k);
      c.beginPath(); c.moveTo(X(L), X(-CITY_HALF)); c.lineTo(X(L), X(CITY_HALF)); c.stroke();
      c.beginPath(); c.moveTo(X(-CITY_HALF), X(L)); c.lineTo(X(CITY_HALF), X(L)); c.stroke();
    }
    c.setLineDash([]);
    // ветряки
    c.fillStyle = '#ffffff';
    for (const t of env.turbines) { c.beginPath(); c.arc(X(t.x), X(t.z), 3 * SCALE, 0, Math.PI * 2); c.fill(); }
    this.map = off;
    this.unused = ROAD;
  }

  /** yaw — направление взгляда камеры, markers — [{x,z,color}] */
  draw(px, pz, yaw, heading, markers) {
    const ctx = this.ctx, s = this.size, h = s / 2;
    const k = h / VIEW; // пикселей на метр на экране
    ctx.save();
    ctx.clearRect(0, 0, s, s);
    ctx.beginPath(); ctx.arc(h, h, h, 0, Math.PI * 2); ctx.clip();
    ctx.translate(h, h);
    ctx.rotate(yaw);
    ctx.scale(k / SCALE, k / SCALE);
    ctx.translate(-(px + EXTENT) * SCALE, -(pz + EXTENT) * SCALE);
    ctx.drawImage(this.map, 0, 0);
    ctx.restore();

    // маркеры
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    for (const m of markers) {
      const dx = m.x - px, dz = m.z - pz;
      let x = (dx * cy - dz * sy) * k, y = (dx * sy + dz * cy) * k;
      const r = Math.hypot(x, y), maxR = h - 10;
      const edge = r > maxR;
      if (edge) { x = (x / r) * maxR; y = (y / r) * maxR; }
      ctx.beginPath();
      ctx.arc(h + x, h + y, edge ? 5 : 6.5, 0, Math.PI * 2);
      ctx.fillStyle = m.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
    // игрок — стрелка (heading относительно взгляда камеры)
    ctx.save();
    ctx.translate(h, h);
    ctx.rotate(heading);
    ctx.beginPath();
    ctx.moveTo(0, -9); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6.5, 7); ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0b2233';
    ctx.stroke();
    ctx.restore();

    // буква «С» (север) по краю
    const ang = yaw - Math.PI / 2;
    const rr = (this.canvas.clientWidth || s) / 2 - 13;
    this.nEl.style.transform = `translate(${Math.cos(ang) * rr}px, ${Math.sin(ang) * rr}px)`;
  }
}
