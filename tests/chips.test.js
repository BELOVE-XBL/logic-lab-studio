import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPONENTS,
  PALETTE_ITEMS,
  getComponentDef,
  getPinDef,
  getPinGroup,
  pinDisplayName
} from '../src/core/chips.js';

test('元件库共 14 种元件，面板顺序与定义表一一对应', () => {
  assert.equal(Object.keys(COMPONENTS).length, 14);
  assert.equal(PALETTE_ITEMS.length, 14);
  for (const type of PALETTE_ITEMS) {
    assert.ok(COMPONENTS[type], `缺少元件定义 ${type}`);
    assert.equal(getComponentDef(type).type, type);
  }
});

test('所有 DIP 芯片的引脚编号唯一且完整覆盖 1..pinCount，VCC/GND 引脚 role 正确', () => {
  const ics = Object.values(COMPONENTS).filter((d) => d.pinCount);
  assert.equal(ics.length, 9); // 00, 04, 08, 32, 86, 20, 138, 283, 74

  for (const def of ics) {
    assert.equal(def.pins.length, def.pinCount, `${def.name} 引脚数量应等于 pinCount`);
    const nums = new Set(def.pins.map((p) => p.num));
    assert.equal(nums.size, def.pinCount, `${def.name} 存在重复脚号`);
    for (let i = 1; i <= def.pinCount; i++) assert.ok(nums.has(i), `${def.name} 缺少 ${i} 脚`);

    const vcc = getPinDef({ type: def.type }, def.vccPin);
    const gnd = getPinDef({ type: def.type }, def.gndPin);
    assert.equal(vcc.role, 'vcc', `${def.name} VCC 脚 role 错误`);
    assert.equal(gnd.role, 'gnd', `${def.name} GND 脚 role 错误`);

    for (const p of def.pins) {
      assert.ok(typeof p.name === 'string' && p.name.length > 0);
      assert.ok(typeof p.desc === 'string' && p.desc.length > 0);
    }
  }
});

test('数据手册核对：标准四 2 输入门与 74LS04、74LS20 的引脚排列', () => {
  // 74LS00 / 08 / 32 / 86 标准四组 2 输入门
  for (const t of ['74LS00', '74LS08', '74LS32', '74LS86']) {
    const expectPins = [
      [1, '1A'], [2, '1B'], [3, '1Y'], [4, '2A'], [5, '2B'], [6, '2Y'], [7, 'GND'],
      [8, '3Y'], [9, '3A'], [10, '3B'], [11, '4Y'], [12, '4A'], [13, '4B'], [14, 'VCC']
    ];
    for (const [num, name] of expectPins) {
      const pd = getPinDef({ type: t }, num);
      assert.equal(pd.name, name, `${t} ${num}脚应为 ${name}，实际 ${pd.name}`);
    }
    assert.equal(getComponentDef(t).pinCount, 14);
  }

  // 74LS04 六反相器
  const invPairs = [[1, 2], [3, 4], [5, 6], [9, 8], [11, 10], [13, 12]];
  for (const [inPin, outPin] of invPairs) {
    assert.equal(getPinDef({ type: '74LS04' }, inPin).role, 'input');
    assert.equal(getPinDef({ type: '74LS04' }, outPin).role, 'output');
  }

  // 74LS20 双 4 输入与非门，3、11 脚是 NC
  const u20 = getComponentDef('74LS20');
  assert.equal(u20.vccPin, 14);
  assert.equal(u20.gndPin, 7);
  assert.equal(getPinDef({ type: '74LS20' }, 3).role, 'nc');
  assert.equal(getPinDef({ type: '74LS20' }, 11).role, 'nc');
  assert.deepEqual(u20.kind, 'gates');
  assert.equal(getPinDef({ type: '74LS20' }, 6).role, 'output');
  assert.equal(getPinDef({ type: '74LS20' }, 8).role, 'output');
});

test('数据手册核对：74LS138 三线-八线译码器（DIP-16，VCC=16、GND=8、Y7 在 7 脚）', () => {
  const def = getComponentDef('74LS138');
  assert.equal(def.pinCount, 16);
  assert.equal(def.vccPin, 16);
  assert.equal(def.gndPin, 8);

  const map = {
    1: 'A', 2: 'B', 3: 'C', 4: 'G2A', 5: 'G2B', 6: 'G1', 7: 'Y7', 8: 'GND',
    9: 'Y6', 10: 'Y5', 11: 'Y4', 12: 'Y3', 13: 'Y2', 14: 'Y1', 15: 'Y0', 16: 'VCC'
  };
  for (const [numStr, expected] of Object.entries(map)) {
    const pd = getPinDef({ type: '74LS138' }, Number(numStr));
    assert.ok(pd.name.includes(expected), `74LS138 ${numStr}脚名 ${pd.name} 应包含 ${expected}`);
  }
  assert.equal(getPinDef({ type: '74LS138' }, 4).activeLow, true);
  assert.equal(getPinDef({ type: '74LS138' }, 5).activeLow, true);
  assert.equal(getPinDef({ type: '74LS138' }, 15).activeLow, true); // Y0 低有效
});

test('数据手册核对：74LS283 超前进位加法器非顺序位脚（Σ1=4, Σ2=1）与 74LS74 双 D 触发器', () => {
  const u283 = getComponentDef('74LS283');
  assert.equal(u283.pinCount, 16);
  assert.equal(u283.vccPin, 16);
  assert.equal(u283.gndPin, 8);
  assert.equal(getPinDef({ type: '74LS283' }, 1).name, 'Σ2');
  assert.equal(getPinDef({ type: '74LS283' }, 2).name, 'B2');
  assert.equal(getPinDef({ type: '74LS283' }, 3).name, 'A2');
  assert.equal(getPinDef({ type: '74LS283' }, 4).name, 'Σ1');
  assert.equal(getPinDef({ type: '74LS283' }, 5).name, 'A1');
  assert.equal(getPinDef({ type: '74LS283' }, 6).name, 'B1');
  assert.equal(getPinDef({ type: '74LS283' }, 7).name, 'C0');
  assert.equal(getPinDef({ type: '74LS283' }, 9).name, 'C4');
  assert.equal(getPinDef({ type: '74LS283' }, 10).name, 'Σ4');
  assert.equal(getPinDef({ type: '74LS283' }, 11).name, 'B4');
  assert.equal(getPinDef({ type: '74LS283' }, 12).name, 'A4');
  assert.equal(getPinDef({ type: '74LS283' }, 13).name, 'Σ3');
  assert.equal(getPinDef({ type: '74LS283' }, 14).name, 'A3');
  assert.equal(getPinDef({ type: '74LS283' }, 15).name, 'B3');

  // 74LS74：第一触发器 1-6 脚，第二触发器 8-13 脚；CLR̅ 1/13、D 2/12、CLK 3/11、PRE̅ 4/10、Q 5/9、Q̄ 6/8
  const u74 = getComponentDef('74LS74');
  assert.equal(u74.pinCount, 14);
  assert.equal(u74.vccPin, 14);
  assert.equal(u74.gndPin, 7);
  for (const [num, sub] of [[1, 'CLR'], [2, 'D'], [3, 'CLK'], [4, 'PRE'], [5, 'Q'], [6, 'Q'], [8, 'Q'], [9, 'Q'], [10, 'PRE'], [11, 'CLK'], [12, 'D'], [13, 'CLR']]) {
    const pd = getPinDef({ type: '74LS74' }, num);
    assert.ok(pd.name.includes(sub), `74LS74 ${num}脚名 ${pd.name} 应含 ${sub}`);
  }
  assert.equal(getPinDef({ type: '74LS74' }, 1).activeLow, true);
  assert.equal(getPinDef({ type: '74LS74' }, 4).activeLow, true);
  assert.equal(getPinDef({ type: '74LS74' }, 3).clock, true);
});

test('同门分组颜色辅助：74LS00 的 1、2、3 同组，与 4、5、6 不同组', () => {
  assert.equal(getPinGroup('74LS00', 1), getPinGroup('74LS00', 2));
  assert.equal(getPinGroup('74LS00', 2), getPinGroup('74LS00', 3));
  assert.notEqual(getPinGroup('74LS00', 3), getPinGroup('74LS00', 4));
  assert.equal(typeof pinDisplayName('74LS00', 3), 'string');
});
