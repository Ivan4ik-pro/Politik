import * as THREE from 'three';
import * as TX from './textures.js';

// Общая библиотека материалов. Создаётся один раз после инициализации рендера.
export const M = {};

function lam(params) {
  const m = new THREE.MeshLambertMaterial(params);
  m.userData.shared = true;
  return m;
}
function basic(params) {
  const m = new THREE.MeshBasicMaterial(params);
  m.userData.shared = true;
  return m;
}
function phong(params) {
  const m = new THREE.MeshPhongMaterial(params);
  m.userData.shared = true;
  return m;
}

export function initMaterials() {
  M.grass = lam({ map: TX.grassTexture() });
  M.asphalt = lam({ map: TX.asphaltTexture() });
  M.paving = lam({ map: TX.pavingTexture() });
  M.plaza = lam({ map: TX.plazaTexture() });
  M.cobble = lam({ map: TX.cobbleTexture() });
  M.soil = lam({ map: TX.soilTexture() });
  M.sand = lam({ map: TX.sandTexture() });
  M.curb = lam({ color: '#b9b6b0' });
  M.path = lam({ color: '#d9cdb4', polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  M.path.userData.noShadow = true;
  M.goldFlat = phong({ color: '#ffcc00', emissive: '#8a6400', specular: '#ffffff', shininess: 80,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  M.goldFlat.userData.noShadow = true;
  M.padMark = lam({ color: '#f4f4f0', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  M.padMark.userData.noShadow = true;
  M.water = phong({ color: '#3f8fc4', specular: '#ffffff', shininess: 90, transparent: true, opacity: 0.92,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  M.water.userData.noShadow = true;

  M.white = lam({ color: '#f3f1ec' });
  M.cornice = lam({ color: '#e9e5dc' });
  M.concrete = lam({ color: '#cfccc6' });
  M.dark = lam({ color: '#2c3238' });
  M.metal = phong({ color: '#a9b4bd', specular: '#ffffff', shininess: 60 });
  M.glass = phong({ color: '#8fc3e6', specular: '#ffffff', shininess: 100, transparent: true, opacity: 0.55 });
  M.glass.userData.noShadow = true;
  M.darkGlass = phong({ color: '#2a4458', specular: '#ffffff', shininess: 100 });
  M.wood = lam({ map: TX.woodTexture() });
  M.terracotta = lam({ color: '#c0653f' });
  M.roofGreen = lam({ map: TX.roofGreenTexture() });
  M.roofSolar = phong({ map: TX.solarTexture(), specular: '#99bbff', shininess: 80 });
  M.roofGravel = lam({ color: '#b5b1aa' });
  M.planter = lam({ color: '#7a6a5a' });
  M.leaf = lam({ color: '#5fae4e', flatShading: true });
  M.leafDark = lam({ color: '#3f8a3c', flatShading: true });
  M.flowerPink = lam({ color: '#ff8fb8' });
  M.flowerYellow = lam({ color: '#ffd54a' });
  M.flowerPurple = lam({ color: '#b48cff' });
  M.gold = phong({ color: '#ffcc00', emissive: '#7a5a00', specular: '#ffffff', shininess: 80 });
  M.stone = lam({ color: '#d8d2c4' });
  M.benchWood = lam({ color: '#b07a48' });
  M.lampPole = lam({ color: '#3d454d' });
  M.lampHead = basic({ color: '#fff6d8' });
  M.solarPanel = phong({ map: TX.solarTexture(), specular: '#99bbff', shininess: 80 });

  const markingOpts = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 };
  M.marking = lam({ color: '#f4f4f0', ...markingOpts });
  M.marking.userData.noShadow = true;
  M.bikeLane = lam({ color: '#4caf6e', ...markingOpts });
  M.bikeLane.userData.noShadow = true;
  M.stopNS = basic({ color: '#ff3b3b', ...markingOpts });
  M.stopNS.userData.noShadow = true;
  M.stopEW = basic({ color: '#ff3b3b', ...markingOpts });
  M.stopEW.userData.noShadow = true;
  M.glowCyan = basic({ color: '#5ff3ff' });
  M.glowGreen = basic({ color: '#4dff9a' });
  M.holo = basic({ color: '#66f0ff', transparent: true, opacity: 0.55, wireframe: true });
  M.holo.userData.noShadow = true;

  // фасады
  M.facade = {};
}

const WALLS = ['#f3eee4', '#efe3cf', '#e8d6c0', '#f1e4dc', '#dfe7e4', '#e9e1f0', '#f4e8c8', '#e5ddd2'];
const GLASS = ['#3d6b8f', '#3f7f80', '#55708c', '#4a6a7a'];
export const WALL_COLORS = WALLS;
export const GLASS_COLORS = GLASS;

export function facadeMaterial(style, wall) {
  const key = `${style}-${wall}`;
  if (!M.facade[key]) {
    const params = { map: TX.facadeTexture(style, wall) };
    const m = (style === 'glass' || style === 'farm')
      ? new THREE.MeshPhongMaterial({ ...params, specular: '#ffffff', shininess: 70 })
      : new THREE.MeshLambertMaterial(params);
    m.userData.shared = true;
    M.facade[key] = m;
  }
  return M.facade[key];
}
