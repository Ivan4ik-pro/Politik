import * as THREE from 'three';
import { setMaxAnisotropy } from './world/textures.js';
import { initMaterials } from './world/materials.js';
import { initModels, makeRobot } from './world/models.js';
import { Colliders } from './world/colliders.js';
import { TreeSystem } from './world/trees.js';
import { buildCity, isOnRoad } from './world/city.js';
import { Environment } from './world/environment.js';
import { Traffic } from './world/traffic.js';
import { SkyTraffic } from './world/skyTraffic.js';
import { Monorail } from './world/monorail.js';
import { Crowd } from './world/crowd.js';
import { Player } from './player.js';
import { AirTaxi } from './vehicle.js';
import { CameraRig } from './cameraRig.js';
import { Input } from './input.js';
import { TouchControls } from './touch.js';
import { device, onDeviceChange, enterFullscreen, exitFullscreen, isFullscreen } from './device.js';
import { Markers } from './markers.js';
import { Interactions } from './interact.js';
import { UI } from './ui.js';
import { Minimap } from './minimap.js';
import { JobManager, FREE_WALK_OBJECTIVES } from './jobs/manager.js';
import { damp, dampAngle } from './utils.js';

// ================= Рендер =================
const canvas = document.getElementById('game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  document.querySelector('#loading .loader-text').textContent =
    'Не получилось запустить 3D-графику (WebGL). Обнови браузер (Chrome, Firefox или Edge) и включи аппаратное ускорение.';
  throw e;
}
const QUALITY_KEY = 'europa2050-quality';
let savedQuality = null;
try { savedQuality = localStorage.getItem(QUALITY_KEY); } catch (_) { /* приватный режим */ }
// на телефонах по умолчанию быстрая графика — так игра идёт плавно и меньше греет телефон
let quality = savedQuality || (device.touch ? 'low' : 'high');
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 2600);

// ================= Мир =================
initMaterials();
initModels();
const colliders = new Colliders();
const trees = new TreeSystem();
const city = buildCity(scene, colliders, trees);
const env = new Environment(scene, colliders, trees);
trees.build(scene);
const traffic = new Traffic(scene);
const skyTraffic = new SkyTraffic(scene);
const monorail = new Monorail(scene, colliders);
const crowd = new Crowd(scene);
const player = new Player(scene, colliders);
const taxi = new AirTaxi(scene, colliders);
const vp = city.places.vertiport;
taxi.park(vp.x, vp.z, vp.yaw);

// игрок не проходит сквозь машины, пешеходов и припаркованное аэротакси
player.pushers = [
  (pos, r) => traffic.pushOut(pos, r),
  (pos, r) => crowd.pushOut(pos, r),
  (pos, r) => {
    if (inVehicle || taxi.altitude > 2.5) return;
    const dx = pos.x - taxi.pos.x, dz = pos.z - taxi.pos.z;
    const min = r + 2.1, d2 = dx * dx + dz * dz;
    if (d2 < min * min && d2 > 1e-8) {
      const d = Math.sqrt(d2);
      pos.x = taxi.pos.x + (dx / d) * min;
      pos.z = taxi.pos.z + (dz / d) * min;
    }
  },
];

// ================= Системы =================
const ui = new UI();
const input = new Input(canvas);
const touch = new TouchControls(input);
const rig = new CameraRig(camera, colliders);
// камера не залезает внутрь аэротакси, когда игрок рядом с ним пешком
const taxiSphere = { x: 0, y: 0, z: 0, r: 2.7 };
rig.sphereObstacles.push(() => {
  if (inVehicle) return null;
  taxiSphere.x = taxi.pos.x; taxiSphere.y = taxi.pos.y + 0.6; taxiSphere.z = taxi.pos.z;
  return taxiSphere;
});
const markers = new Markers(scene);
const interactions = new Interactions(ui);
const minimap = new Minimap(document.getElementById('minimap'), city, env);

let state = 'start';
let clock = 0;
let inVehicle = false;
let jobsOpen = false;
let lockHintTimer = 0;
let everLooked = false;
let edgeToastT = 0;
let exitToastT = 0;
let companion = null;

const ctx = {
  scene, ui, markers, interactions, colliders, city, env, player, taxi,
  time: () => clock,
  addCredits: (n) => manager.addCredits(n),
  isInVehicle: () => inVehicle,
  resetTaxi: () => { if (!inVehicle) taxi.park(vp.x, vp.z, vp.yaw); },
  setCompanion: (color) => setCompanion(color),
  onJobComplete: (def, stats, earned) => onJobComplete(def, stats, earned),
  manager: null,
};
const manager = new JobManager(ctx);
ctx.manager = manager;

// ---- постоянные точки взаимодействия ----
const terminal = city.places.terminal;
interactions.add({
  pos: new THREE.Vector3(terminal.x, 0, terminal.z), radius: 3.2, label: 'Биржа профессий — выбрать работу',
  onInteract: () => openJobs(),
});
interactions.add({
  pos: () => taxi.pos, radius: 4.8, label: 'Сесть в аэротакси', mode: 'foot',
  onInteract: () => enterVehicle(),
});
interactions.add({
  pos: () => taxi.pos, radius: 10, label: 'Выйти из аэротакси', mode: 'vehicle',
  enabled: () => taxi.canExit(),
  onInteract: () => exitVehicle(),
});

// ================= Качество графики =================
function applyQuality() {
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(quality === 'high' ? Math.min(dpr, 2) : Math.min(dpr, 1));
  env.setShadows(quality === 'high');
  renderer.setSize(window.innerWidth, window.innerHeight);
}
function qualityLabel() { return `Графика: ${quality === 'high' ? 'высокая' : 'быстрая'}`; }
function toggleQuality() {
  quality = quality === 'high' ? 'low' : 'high';
  try { localStorage.setItem(QUALITY_KEY, quality); } catch (_) { /* ignore */ }
  applyQuality();
  return qualityLabel();
}
applyQuality();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ================= Ввод и меню =================
input.onCanvasDown = () => {
  if (state === 'play' && !ui.isBlocking()) input.requestLock();
};
input.onLockChange = (locked) => { if (locked) everLooked = true; };
ui.onBlockChange = (blocked) => {
  if (blocked) input.exitLock();
  input.reset();
};
// переключились между клавиатурой и сенсорным экраном — обновляем подсказки
onDeviceChange((isTouch) => {
  if (isTouch) input.exitLock();
  ui.refreshTexts();
});

async function openJobs(first = false) {
  if (inVehicle) { ui.toast('Сначала приземлись и выйди из аэротакси', 'warn'); return; }
  if (jobsOpen) return;
  jobsOpen = true;
  try {
    for (;;) {
      const id = await ui.showJobs(manager.jobs, manager.progress.completed, { closable: !first });
      if (id === null) break;
      if (id === 'walk') {
        if (manager.current) ui.toast('Смена прервана', 'warn');
        manager.stop();
        ui.toast('Свободная прогулка. Нажми {J}, чтобы выбрать профессию.', '', 4000);
        break;
      }
      const def = manager.byId(id);
      if (!def) break;
      const go = await ui.showJobDetail(def);
      if (go) {
        if (manager.current && manager.current.def.id !== def.id) ui.toast(`Смена «${manager.current.def.title}» прервана`, 'warn');
        manager.start(def);
        break;
      }
    }
  } finally {
    jobsOpen = false;
  }
}

function openPause() {
  ui.showPause({
    onResume: () => {},
    onJobs: () => openJobs(),
    onAbandon: () => { manager.stop(); ui.toast('Смена завершена досрочно', 'warn'); },
    onHelp: () => ui.showHelp(() => openPause()),
    onQuality: toggleQuality,
    onFullscreen: () => { if (isFullscreen()) exitFullscreen(); else enterFullscreen(); },
    canAbandon: !!manager.current,
    canJobs: !inVehicle,
    qualityLabel: qualityLabel(),
  });
}

async function onJobComplete(def, stats, earned) {
  const r = await ui.showComplete({ icon: def.icon, title: def.title, stats, credits: earned, fact: def.fact });
  if (r === 'jobs') openJobs();
}

function startGame() {
  state = 'play';
  if (device.touch) enterFullscreen(); // на телефоне — во весь экран (кнопка «Играть» — жест пользователя)
  const sp = city.places.spawn;
  player.teleport(sp.x, sp.z, Math.PI);
  rig.yaw = 0;
  rig.pitch = 0.3;
  rig.targetDist = rig.curDist = 7.5;
  rig.startBlend();
  ui.setHUD(true);
  ui.setObjectives(FREE_WALK_OBJECTIVES);
  lockHintTimer = 14;
  openJobs(true);
}

// ================= Аэротакси =================
function enterVehicle() {
  inVehicle = true;
  taxi.occupied = true;
  player.setVisible(false);
  if (companion) companion.group.visible = false;
  rig.yaw = taxi.yaw;
  rig.pitch = 0.28;
  rig.targetDist = 14;
  rig.curDist = 14;
  rig.startBlend();
  ui.setFlightMode(true);
  ui.toast('{FLY}', '', 5000);
}

function exitVehicle() {
  const spot = taxi.findExitSpot();
  if (!spot) { ui.toast('Здесь тесно — отлети чуть в сторону', 'warn'); return; }
  inVehicle = false;
  taxi.occupied = false;
  player.teleport(spot.x, spot.z, taxi.yaw + Math.PI);
  player.setVisible(true);
  rig.targetDist = rig.curDist = 7.5;
  rig.pitch = 0.3;
  rig.startBlend();
  ui.setFlightMode(false);
  if (companion) resetCompanion();
}

// ================= Робот-помощник (бонус робототехника) =================
function setCompanion(color) {
  if (companion) { scene.remove(companion.group); }
  const r = makeRobot(color);
  r.group.scale.setScalar(0.62);
  r.status.color.set('#3dff8b');
  scene.add(r.group);
  companion = { ...r, trail: [], pos: new THREE.Vector3(), yaw: 0, t: 0 };
  resetCompanion();
  ui.toast('У тебя появился робот-помощник! 🤖', 'gold', 3500);
}
function resetCompanion() {
  companion.trail.length = 0;
  companion.pos.set(player.pos.x + 1.5, player.pos.y, player.pos.z + 1.5);
  companion.group.position.copy(companion.pos);
  companion.group.visible = !inVehicle;
}
function updateCompanion(dt) {
  if (!companion || inVehicle) return;
  companion.t += dt;
  const tr = companion.trail;
  const last = tr[tr.length - 1];
  if (!last || last.distanceTo(player.pos) > 0.35) tr.push(player.pos.clone());
  if (tr.length > 60) tr.shift();
  // цель — точка следа примерно в 2.2 м позади игрока
  let target = null, acc = 0;
  for (let k = tr.length - 1; k > 0; k--) {
    acc += tr[k].distanceTo(tr[k - 1]);
    if (acc > 2.2) { target = tr[k - 1]; break; }
  }
  if (companion.pos.distanceTo(player.pos) > 18) resetCompanion();
  if (target) {
    const dx = target.x - companion.pos.x, dz = target.z - companion.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.05) {
      const step = Math.min(d, Math.max(player.speed, 2) * 1.15 * dt);
      companion.pos.x += (dx / d) * step;
      companion.pos.z += (dz / d) * step;
      companion.yaw = dampAngle(companion.yaw, Math.atan2(dx, dz), 8, dt);
    }
    companion.pos.y = damp(companion.pos.y, target.y, 10, dt);
  }
  companion.group.position.set(companion.pos.x, companion.pos.y + Math.abs(Math.sin(companion.t * 6)) * 0.03, companion.pos.z);
  companion.group.rotation.y = companion.yaw;
  companion.head.rotation.y = Math.sin(companion.t * 1.3) * 0.4;
}

// ================= HUD =================
function updateHUD(dt) {
  const yaw = rig.viewYaw;
  const me = inVehicle ? taxi.pos : player.pos;
  // стрелка к цели
  const near = markers.nearestPrimary(me);
  if (near) {
    const dx = near.pos.x - me.x, dz = near.pos.z - me.z;
    const sx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const sy = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    const ang = Math.atan2(sx, -sy);
    const label = near.marker.label ? `${near.marker.label} · ` : '';
    ui.setTarget(ang, `${label}${Math.round(near.dist)} м`);
  } else {
    ui.setTarget(null);
  }
  // миникарта
  const pts = [];
  for (const m of markers.list) {
    const p = m.getPos();
    if (p) pts.push({ x: p.x, z: p.z, color: m.color });
  }
  if (!inVehicle) pts.push({ x: taxi.pos.x, z: taxi.pos.z, color: '#feca57' });
  pts.push({ x: terminal.x, z: terminal.z, color: '#ffd84d' });
  const heading = inVehicle ? Math.PI - (taxi.yaw + Math.PI - yaw) : Math.PI - (player.facing - yaw);
  minimap.draw(me.x, me.z, yaw, heading, pts);
  // высотомер
  if (inVehicle) ui.setAltimeter(taxi.altitude, Math.abs(taxi.fwd) * 3.6);
  // подсказка про мышь
  if (lockHintTimer > 0) lockHintTimer -= dt;
  if (input.dragging || input.touchLooked) everLooked = true;
  ui.setLockHint(lockHintTimer > 0 && !everLooked && !ui.isBlocking());
}

// ================= Главный цикл =================
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  clock += dt;
  const blocked = ui.isBlocking();
  input.blocked = blocked;

  if (state === 'play' && !blocked) {
    if (input.rawPressed('Escape')) openPause();
    else if (input.rawPressed('KeyJ')) openJobs();
    else if (input.rawPressed('KeyH')) ui.showHelp();
  }

  // живой город
  const obstacles = [];
  if (state === 'play' && !inVehicle) obstacles.push({ x: player.pos.x, z: player.pos.z, r: 0.5 });
  if (taxi.altitude < 2 && isOnRoad(taxi.pos.x, taxi.pos.z)) obstacles.push({ x: taxi.pos.x, z: taxi.pos.z, r: 2.4 });
  if (companion && !inVehicle) obstacles.push({ x: companion.pos.x, z: companion.pos.z, r: 0.4 });
  traffic.update(dt, obstacles);
  skyTraffic.update(dt);
  monorail.update(dt);
  crowd.update(dt, state === 'play' && !inVehicle ? player.pos : null);
  markers.update(dt);
  if (city.dynamic.globe) city.dynamic.globe.rotation.y += dt * 0.35;
  if (city.dynamic.jet) city.dynamic.jet.scale.y = 1 + Math.sin(clock * 6) * 0.08;

  if (state === 'play') {
    const controls = !blocked;
    if (inVehicle) {
      taxi.update(dt, input, controls, skyTraffic);
      rig.updateVehicle(dt, taxi, input, controls);
      if (controls && input.wasPressed('KeyE') && !taxi.canExit() && clock - exitToastT > 2) {
        exitToastT = clock;
        ui.toast('Чтобы выйти, приземлись ({DOWN} — вниз) и остановись', 'warn');
      }
    } else {
      rig.handleMouse(input, controls);
      player.update(dt, input, rig.yaw, controls);
      taxi.update(dt, input, false, null);
      rig.updateFollow(dt, player.pos);
      if (player.hitWorldEdge && clock - edgeToastT > 5) {
        edgeToastT = clock;
        ui.toast('Дальше — природный заповедник. Возвращайся в город!', 'warn');
      }
    }
    updateCompanion(dt);
    manager.update(dt);
    interactions.update(dt, input, { pos: inVehicle ? taxi.pos : player.pos, mode: inVehicle ? 'vehicle' : 'foot', blocked });
    updateHUD(dt);
  } else {
    rig.updateCinematic(dt);
    taxi.update(dt, input, false, null);
  }

  env.update(dt, camera, state === 'play' ? (inVehicle ? taxi.pos : player.pos) : rig.look);
  fadeLabels();
  autoQuality(now);
  renderer.render(scene, camera);
  input.endFrame();
}

// Вывески плавно исчезают, когда камера подходит вплотную, — чтобы не закрывали экран.
const _lp = new THREE.Vector3();
function fadeLabels() {
  for (const s of city.labels) {
    const d = s.position.distanceTo(camera.position);
    const o = Math.min(1, Math.max(0, (d - 5) / 7));
    s.material.opacity = o;
    s.visible = o > 0.01;
  }
  if (!taxi.occupied) {
    const d = taxi.label.getWorldPosition(_lp).distanceTo(camera.position);
    const o = Math.min(1, Math.max(0, (d - 3) / 5));
    taxi.label.material.opacity = o;
    taxi.label.visible = o > 0.01;
  }
}

// Если компьютер не тянет (меньше ~28 FPS), один раз автоматически включаем быструю графику.
let perfStart = 0, perfFrames = 0, perfDone = savedQuality !== null;
function autoQuality(now) {
  if (perfDone || state !== 'play' || ui.isBlocking()) { perfStart = 0; perfFrames = 0; return; }
  if (!perfStart) { perfStart = now + 2000; return; } // 2 секунды на прогрев
  if (now < perfStart) return;
  perfFrames++;
  const elapsed = (now - perfStart) / 1000;
  if (elapsed > 5) {
    perfDone = true;
    const fps = perfFrames / elapsed;
    if (fps < 28 && quality === 'high') {
      quality = 'low';
      applyQuality();
      ui.toast('Включена быстрая графика для плавности (можно поменять в меню {MENU})', '', 5000);
    }
  }
}

// ================= Старт =================
rig.updateCinematic(0);
requestAnimationFrame((t) => {
  last = t;
  ui.hideLoading();
  ui.showStart({ onPlay: startGame, onHelp: () => ui.showHelp() });
  frame(t);
});

// для отладки из консоли браузера
window.__game = { scene, camera, player, taxi, city, env, manager, ui, traffic, colliders, interactions, markers, input, touch, renderer, rig, get inVehicle() { return inVehicle; } };
