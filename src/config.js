// Общие размеры города. Всё в метрах (1 единица = 1 м).
export const BLOCK = 44;            // размер квартала вместе с тротуаром
export const ROAD = 14;             // ширина дороги
export const CELL = BLOCK + ROAD;   // шаг сетки (58)
export const N = 7;                 // кварталов по одной стороне
export const HALF_N = (N - 1) / 2;  // 3
export const SIDEWALK = 4;          // ширина тротуара
export const SIDEWALK_H = 0.25;     // высота бордюра
export const INNER = BLOCK / 2 - SIDEWALK; // 18 — половина внутренней части квартала
export const LANE = 2.6;            // смещение полосы от осевой
export const ROAD_Y = 0.02;
export const CITY_HALF = (N / 2) * CELL + ROAD / 2; // 210
export const WORLD_LIMIT = 330;     // дальше пешком нельзя
export const FLY_LIMIT = 480;       // дальше на аэротакси нельзя

export const blockCenter = (i) => (i - HALF_N) * CELL;
export const roadLine = (k) => (k - N / 2) * CELL; // k = 0..N

// Ближайшая линия дороги к координате
export function nearestRoadIndex(v) {
  return Math.max(0, Math.min(N, Math.round(v / CELL + N / 2)));
}
