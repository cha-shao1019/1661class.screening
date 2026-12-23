/* 會動的頁面（立體圖形、數學繪圖、各科工具）：每種一個「元件」，狀態存在 files/{id}/{field}。
 * View(el, 狀態, 改了就呼叫的函式) 負責畫面；draw(ctx, w, h, 狀態) 匯出筆記時畫一張圖。 */
import { SolidView, drawSolid, defaultSolid } from './solid.js';
import { MathView } from './mathview.js';
import { drawMath, defaultMath } from './mathboard.js';
import { PERIODIC } from './apps/periodic.js';
import { PHYSICS } from './apps/physics.js';
import { GLOBE } from './apps/globe.js';
import { PROB } from './apps/prob.js';

export const APPS = {
  solid: {
    label: '立體圖形', field: 'solid', View: SolidView, initial: () => defaultSolid('cube'),
    draw: (ctx, w, h, s) => { ctx.fillStyle = '#FDFBF7'; ctx.fillRect(0, 0, w, h); drawSolid(ctx, w, h, s || {}); }
  },
  math: {
    label: '數學繪圖', field: 'math', View: MathView, initial: () => defaultMath('3d'),
    draw: (ctx, w, h, s) => drawMath(ctx, w, h, s || defaultMath('3d'))
  },
  periodic: PERIODIC,
  physics: PHYSICS,
  globe: GLOBE,
  prob: PROB
};

/** 之後的各科工具用這個登記 */
export function registerApp(kind, def) { APPS[kind] = def; }
