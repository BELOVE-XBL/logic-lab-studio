import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getLocalPins,
  getPinPosition,
  getComponentBounds,
  buildWirePath,
  getRoutingObstacles,
  pinKey,
  parsePinKey,
  naturalCompare
} from '../src/core/geometry.js';

test('DIP-14 / DIP-16 本地引脚几何：缺口朝上，1 脚左上，逆时针环绕', () => {
  const c14 = { id: 'u14', type: '74LS00', x: 400, y: 300 };
  const lp14 = getLocalPins(c14);
  const byNum = new Map(lp14.map((p) => [p.num, p]));

  assert.ok(byNum.get(1).x < 0, '1脚应在左侧（x<0）');
  assert.ok(byNum.get(14).x > 0, '14脚应在右侧（x>0）');
  // 左侧 1..7 自上而下递增
  for (let i = 1; i < 7; i++) {
    assert.ok(byNum.get(i).y < byNum.get(i + 1).y, `左侧引脚 ${i} 应在 ${i + 1} 上方`);
    assert.equal(byNum.get(i).side, 'left');
  }
  // 右侧 8..14 自下而上：8 最靠下，14 最靠上
  for (let i = 8; i < 14; i++) {
    assert.ok(byNum.get(i).y > byNum.get(i + 1).y, `右侧引脚 ${i} 应在 ${i + 1} 下方`);
  }

  const c16 = { id: 'u16', type: '74LS283', x: 400, y: 300 };
  const lp16 = getLocalPins(c16);
  const m16 = new Map(lp16.map((p) => [p.num, p]));
  for (let i = 1; i < 8; i++) assert.ok(m16.get(i).y < m16.get(i + 1).y);
  for (let i = 9; i < 16; i++) assert.ok(m16.get(i).y > m16.get(i + 1).y);

  // 世界坐标偏移正确
  const worldP1 = getPinPosition(c14, 1);
  assert.ok(Math.abs(worldP1.x - (400 + byNum.get(1).x)) < 1e-6);
  assert.ok(Math.abs(worldP1.y - (300 + byNum.get(1).y)) < 1e-6);
});

test('开关与 LED 的 mirror 镜像属性正确翻转引脚与接线点方向', () => {
  const normalIn = { id: 's', type: 'INPUT', x: 100, y: 100 };
  const mirrorIn = { ...normalIn, mirror: true };
  assert.ok(getLocalPins(normalIn)[0].x > 0, '开关默认 OUT 在右侧');
  assert.ok(getLocalPins(mirrorIn)[0].x < 0, 'mirror=true 后开关端子应在左侧');

  const normalLed = { id: 'l', type: 'LED', x: 100, y: 100 };
  const mirrorLed = { ...normalLed, mirror: true };
  assert.ok(getLocalPins(normalLed)[0].x < 0, 'LED 默认输入引脚在左');
  assert.ok(getLocalPins(mirrorLed)[0].x > 0, 'mirror=true 后 LED 输入引脚在右');
});

test('元件包围盒有效且为正尺寸，供布线避让使用', () => {
  for (const type of ['74LS283', '74LS00', 'INPUT', 'LED', 'VCC', 'GND']) {
    const b = getComponentBounds({ id: type, type, x: 100, y: 100 });
    assert.ok(b.w > 10 && b.h > 10, `${type} bounds 无效`);
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y));
  }
});

test('自动布线 buildWirePath：无障碍输出平滑贝塞尔，中间有大障碍时自动绕行折线且不穿过障碍内部', () => {
  const p1 = { x: 0, y: 0 };
  const p2 = { x: 300, y: 0 };
  const freePath = buildWirePath(p1, p2, []);
  assert.ok(freePath.startsWith('M'));
  assert.ok(!freePath.includes('NaN') && !freePath.includes('undefined'));

  const obstacle = { x: 130, y: -70, w: 40, h: 140 };
  const routed = buildWirePath(p1, p2, [obstacle]);
  assert.ok(routed.startsWith('M'));
  assert.ok(routed.includes('L'), `遇到遮挡障碍应退化为折线绕行，实际：${routed}`);
  assert.ok(!routed.includes('NaN'));

  // 把折线路径（含 Q 圆角）按点密采样，验证没有任何采样点落入障碍物内部（严格内缩 2px）
  const pts = samplePathPoints(routed);
  for (const pt of pts) {
    const inside = pt.x > obstacle.x + 2 && pt.x < obstacle.x + obstacle.w - 2 &&
      pt.y > obstacle.y + 2 && pt.y < obstacle.y + obstacle.h - 2;
    assert.equal(inside, false, `路径穿过障碍内部: (${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})，路径 ${routed}`);
  }
});

/** 用 SVG 自带或简单正则解析采样 M/L/Q/C 路径上的点 */
function samplePathPoints(d) {
  const tokens = d.match(/[MLQCZ]|-?\d+(?:\.\d+)?/g) || [];
  const pts = [];
  let i = 0;
  let cx = 0, cy = 0;
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const t = tokens[i++];
    if (t === 'M') { cx = num(); cy = num(); pts.push({ x: cx, y: cy }); }
    else if (t === 'L') {
      const x = num(), y = num();
      for (let s = 1; s <= 20; s++) pts.push({ x: cx + (x - cx) * s / 20, y: cy + (y - cy) * s / 20 });
      cx = x; cy = y;
    } else if (t === 'Q') {
      const qx = num(), qy = num(), x = num(), y = num();
      for (let s = 1; s <= 12; s++) {
        const u = s / 12;
        pts.push({
          x: (1 - u) ** 2 * cx + 2 * (1 - u) * u * qx + u ** 2 * x,
          y: (1 - u) ** 2 * cy + 2 * (1 - u) * u * qy + u ** 2 * y
        });
      }
      cx = x; cy = y;
    } else if (t === 'C') {
      const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x = num(), y = num();
      for (let s = 1; s <= 12; s++) {
        const u = s / 12;
        pts.push({
          x: (1 - u) ** 3 * cx + 3 * (1 - u) ** 2 * u * x1 + 3 * (1 - u) * u ** 2 * x2 + u ** 3 * x,
          y: (1 - u) ** 3 * cy + 3 * (1 - u) ** 2 * u * y1 + 3 * (1 - u) * u ** 2 * y2 + u ** 3 * y
        });
      }
      cx = x; cy = y;
    } else if (t === 'Z') {
      // 闭合忽略
    } else {
      throw new Error(`无法解析的路径 token: ${t}，完整路径 ${d}`);
    }
  }
  return pts;
}

test('全预设导出路径中均不含 NaN / Infinity', async () => {
  const { EXPERIMENTS } = await import('../src/core/experiments.js');
  for (const exp of EXPERIMENTS) {
    const obstacles = getRoutingObstacles(exp.circuit, 8);
    for (const w of exp.circuit.wires) {
      const compA = exp.circuit.components.find((c) => c.id === w.from.comp);
      const compB = exp.circuit.components.find((c) => c.id === w.to.comp);
      const p1 = getPinPosition(compA, w.from.pin);
      const p2 = getPinPosition(compB, w.to.pin);
      const d = buildWirePath(p1, p2, obstacles);
      assert.ok(!/NaN|Infinity|undefined/.test(d), `${exp.id} 导线 ${w.id} 路径异常: ${d}`);
    }
  }
});

test('pinKey / parsePinKey 与 naturalCompare 辅助函数行为正确', () => {
  const k = pinKey('u1', 14);
  assert.equal(k, 'u1:14');
  const parsed = parsePinKey(k);
  assert.deepEqual(parsed, { compId: 'u1', pinNum: 14 });
  assert.ok(naturalCompare('A2', 'A10') < 0);
  assert.ok(naturalCompare('U10', 'U2') > 0);
});
