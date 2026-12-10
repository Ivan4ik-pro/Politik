import * as THREE from 'three';
import { RNG } from '../utils.js';

// Все текстуры рисуются кодом на canvas — никаких внешних файлов.
let maxAniso = 4;
export function setMaxAnisotropy(v) { maxAniso = Math.min(8, v || 4); }

const cache = new Map();

function canvasTex(key, w, h, draw, { repeat = true, aniso = true } = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = aniso ? maxAniso : 1;
  tex.userData.shared = true;
  cache.set(key, tex);
  return tex;
}

function noise(ctx, w, h, seed, amount, base) {
  const rng = new RNG(seed);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng.next() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * (base || 1)));
  }
  ctx.putImageData(img, 0, 0);
}

// ---------- Фасады ----------
// Одна плитка текстуры = один «пролёт» (3.2 м) × один этаж (3.2 м).
export const BAY = 3.2;
export const FLOOR = 3.2;

function glassGradient(ctx, x, y, w, h, top = '#3c5b75', bottom = '#7fa6c2') {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // блик
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.15, y + h);
  ctx.lineTo(x + w * 0.55, y);
  ctx.lineTo(x + w * 0.75, y);
  ctx.lineTo(x + w * 0.35, y + h);
  ctx.fill();
}

export function facadeTexture(style, wall) {
  return canvasTex(`facade-${style}-${wall}`, 128, 128, (ctx, w, h) => {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, w, h);
    noise(ctx, w, h, 7, 10);
    if (style === 'classic') {
      // классические европейские окна с рамой и подоконником
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, 122, w, 6);
      ctx.fillStyle = '#f7f5f0';
      ctx.fillRect(34, 18, 60, 88);
      glassGradient(ctx, 39, 23, 50, 78);
      ctx.fillStyle = '#f2efe8';
      ctx.fillRect(62, 23, 4, 78);
      ctx.fillRect(39, 52, 50, 4);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(30, 106, 68, 6);
    } else if (style === 'modern') {
      // ленточное остекление
      glassGradient(ctx, 0, 16, w, 76, '#2f4d63', '#6f97b3');
      ctx.fillStyle = wall;
      for (let x = 0; x < w; x += 32) ctx.fillRect(x, 16, 5, 76);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, 92, w, 4);
    } else if (style === 'glass') {
      // стеклянная навесная стена (башни)
      glassGradient(ctx, 0, 0, w, h, wall, '#b9d6ea');
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#e8f1f7';
      ctx.fillRect(0, 0, w, 5);
      ctx.fillRect(0, 0, 3, h);
      ctx.fillRect(64, 0, 2, h);
      ctx.globalAlpha = 1;
    } else if (style === 'wood') {
      // деревянные ламели + окна (эко-здания)
      for (let x = 0; x < w; x += 8) {
        ctx.fillStyle = x % 16 === 0 ? 'rgba(90,55,25,0.20)' : 'rgba(255,230,190,0.12)';
        ctx.fillRect(x, 0, 6, h);
      }
      ctx.fillStyle = '#3a2a1a';
      ctx.fillRect(26, 20, 76, 80);
      glassGradient(ctx, 30, 24, 68, 72, '#35546b', '#86aec8');
    } else if (style === 'farm') {
      // вертикальная ферма: стекло, за ним грядки
      glassGradient(ctx, 0, 0, w, h, '#4f7d6a', '#a6d4bf');
      for (let row = 0; row < 3; row++) {
        const y = 22 + row * 34;
        ctx.fillStyle = '#e9eef0';
        ctx.fillRect(0, y + 18, w, 5);
        for (let x = 4; x < w; x += 12) {
          ctx.fillStyle = (x + row * 7) % 3 === 0 ? '#3f9a3a' : '#62c152';
          ctx.beginPath();
          ctx.arc(x, y + 12, 7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,120,220,0.25)';
        ctx.fillRect(0, y - 4, w, 3);
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, 4);
      ctx.fillRect(0, 0, 3, h);
    } else if (style === 'shop') {
      // первый этаж: витрины
      ctx.fillStyle = '#2b2f33';
      ctx.fillRect(0, 0, w, h);
      glassGradient(ctx, 8, 24, 112, 104, '#344a5c', '#8fb4cc');
      ctx.fillStyle = '#2b2f33';
      ctx.fillRect(62, 24, 4, 104);
    }
  });
}

// ---------- Поверхности ----------
export const grassTexture = () => canvasTex('grass', 256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#6aa84f';
  ctx.fillRect(0, 0, w, h);
  const rng = new RNG(3);
  for (let i = 0; i < 1800; i++) {
    const x = rng.next() * w, y = rng.next() * h;
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(40,90,30,0.25)' : 'rgba(170,220,110,0.22)';
    ctx.fillRect(x, y, 2, 3 + rng.next() * 3);
  }
  noise(ctx, w, h, 11, 14, 0.5);
});

export const roofGreenTexture = () => canvasTex('roofgreen', 128, 128, (ctx, w, h) => {
  ctx.fillStyle = '#74b257';
  ctx.fillRect(0, 0, w, h);
  const rng = new RNG(5);
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = rng.chance(0.6) ? 'rgba(40,100,40,0.35)' : 'rgba(190,230,120,0.4)';
    ctx.beginPath();
    ctx.arc(rng.next() * w, rng.next() * h, 1 + rng.next() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const flowers = ['#ffd84d', '#ff8fb1', '#ffffff', '#b58cff'];
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = flowers[i % flowers.length];
    ctx.fillRect(rng.next() * w, rng.next() * h, 2, 2);
  }
});

export const solarTexture = () => canvasTex('solar', 128, 128, (ctx, w, h) => {
  ctx.fillStyle = '#c9d2da';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#1c3a6b');
  g.addColorStop(1, '#2f5d99');
  ctx.fillStyle = g;
  ctx.fillRect(4, 4, w - 8, h - 8);
  ctx.strokeStyle = 'rgba(200,220,255,0.35)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(4 + i * 30, 4); ctx.lineTo(4 + i * 30, h - 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, 4 + i * 30); ctx.lineTo(w - 4, 4 + i * 30); ctx.stroke();
  }
});

export const pavingTexture = () => canvasTex('paving', 128, 128, (ctx, w, h) => {
  ctx.fillStyle = '#c9c6bf';
  ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 13, 12);
  ctx.strokeStyle = 'rgba(90,85,80,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath(); ctx.moveTo(0, i * 32); ctx.lineTo(w, i * 32); ctx.stroke();
  }
  for (let r = 0; r < 4; r++) for (let i = 0; i < 3; i++) {
    const x = (i * 64 + (r % 2) * 32) % w;
    ctx.beginPath(); ctx.moveTo(x, r * 32); ctx.lineTo(x, r * 32 + 32); ctx.stroke();
  }
});

export const plazaTexture = () => canvasTex('plaza', 128, 128, (ctx, w, h) => {
  ctx.fillStyle = '#e6dccb';
  ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 17, 10);
  ctx.strokeStyle = 'rgba(140,120,95,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(w, i * 64); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, h); ctx.stroke();
  }
});

export const cobbleTexture = () => canvasTex('cobble', 128, 128, (ctx, w, h) => {
  ctx.fillStyle = '#8f877c';
  ctx.fillRect(0, 0, w, h);
  const rng = new RNG(21);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const l = 140 + rng.int(-25, 25);
    ctx.fillStyle = `rgb(${l},${l - 8},${l - 18})`;
    const ox = (y % 2) * 8;
    ctx.beginPath();
    ctx.ellipse(x * 16 + 8 + ox - (ox && x === 7 ? 128 : 0), y * 16 + 8, 7, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
});

export const asphaltTexture = () => canvasTex('asphalt', 256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#4a4f55';
  ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 19, 22);
});

export const soilTexture = () => canvasTex('soil', 128, 128, (ctx, w, h) => {
  ctx.fillStyle = '#8a6a4a';
  ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 23, 30);
  const rng = new RNG(4);
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = 'rgba(110,170,80,0.5)';
    ctx.fillRect(rng.next() * w, rng.next() * h, 2, 3);
  }
});

export const sandTexture = () => canvasTex('sand', 128, 128, (ctx, w, h) => {
  ctx.fillStyle = '#e3d3a8';
  ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 29, 16);
});

export const woodTexture = () => canvasTex('wood', 64, 64, (ctx, w, h) => {
  ctx.fillStyle = '#a8794e';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 8) {
    ctx.fillStyle = 'rgba(70,40,20,0.35)';
    ctx.fillRect(0, y, w, 1);
  }
  noise(ctx, w, h, 31, 14);
});

export const fieldTexture = (color, seed) => canvasTex(`field-${color}`, 64, 64, (ctx, w, h) => {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let x = 0; x < w; x += 8) ctx.fillRect(x, 0, 3, h);
  noise(ctx, w, h, seed, 18);
});
