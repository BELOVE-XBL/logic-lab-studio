import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyCircuit, createComponent, addComponent, addWire, disconnectPin } from '../src/core/model.js';
import { pinKey } from '../src/core/geometry.js';
import {
  simulate,
  createSimState,
  readInput,
  logicAnd,
  logicOr,
  logicNot,
  logicXor,
  generateTruthTable,
  verifyExperiment,
  analyzeCircuitInsights
} from '../src/core/engine.js';

function mkCircuit() {
  return createEmptyCircuit('测试电路');
}

function put(c, id, type, x, y, props = {}) {
  const comp = { ...createComponent(type, x, y, { ...props, id }), id };
  return addComponent(c, comp);
}

function link(c, fromComp, fromPin, toComp, toPin) {
  const res = addWire(c, { comp: fromComp, pin: fromPin }, { comp: toComp, pin: toPin });
  assert.ok(res.added, `期望连线 ${fromComp}:${fromPin} -> ${toComp}:${toPin} 成功，原因：${res.reason}`);
  return res.circuit;
}

/** 添加已正确供电的芯片 */
function putPoweredIc(c, id, type, x, y) {
  let next = put(c, `${id}_vcc`, 'VCC', x - 40, y - 200, { label: `${id}+5V` });
  next = put(next, `${id}_gnd`, 'GND', x - 40, y + 200, { label: `${id}GND` });
  next = put(next, id, type, x, y, { label: id.toUpperCase() });
  next = link(next, `${id}_vcc`, 1, id, getComponentDefVcc(type));
  next = link(next, `${id}_gnd`, 1, id, getComponentDefGnd(type));
  return next;
}

import { getComponentDef } from '../src/core/chips.js';
function getComponentDefVcc(type) { return getComponentDef(type).vccPin; }
function getComponentDefGnd(type) { return getComponentDef(type).gndPin; }

function pinSig(sim, compId, num) {
  return sim.pinValues[pinKey(compId, num)];
}

test('四值逻辑运算规则正确（含 Z/X 处理与可选 TTL 悬空近似）', () => {
  assert.equal(logicNot('0'), '1');
  assert.equal(logicNot('1'), '0');
  assert.equal(logicNot('X'), 'X');
  assert.equal(logicAnd(['1', '0']), '0');
  assert.equal(logicAnd(['1', 'X']), 'X'); // 保守不确定
  assert.equal(logicAnd(['0', 'X']), '0'); // 有 0 必出 0（控制值）
  assert.equal(logicOr(['0', '1']), '1');
  assert.equal(logicOr(['1', 'X']), '1'); // 有 1 必出 1
  assert.equal(logicOr(['0', 'X']), 'X');
  assert.equal(logicXor(['1', '1']), '0');
  assert.equal(logicXor(['1', '0']), '1');
  assert.equal(logicXor(['Z', '1']), 'X');
  assert.equal(readInput('Z', false), 'X');
  assert.equal(readInput('Z', true), '1');
  assert.equal(readInput('0', true), '0');
});

test('电源与 ERC：未供电芯片报 CHIP_UNPOWERED（error），电源对地短接报 POWER_SHORT（error）', () => {
  let c = mkCircuit();
  c = put(c, 'u1', '74LS00', 300, 200);
  c = put(c, 's1', 'INPUT', 80, 150, { value: 1 });
  c = put(c, 's2', 'INPUT', 80, 250, { value: 1 });
  c = link(c, 's1', 1, 'u1', 1);
  c = link(c, 's2', 1, 'u1', 2);
  const unpowered = simulate(c);
  assert.ok(unpowered.summary.errors >= 1);
  assert.ok(unpowered.diagnostics.some((d) => d.code === 'CHIP_UNPOWERED' && d.severity === 'error'));
  assert.equal(unpowered.componentPower.u1.powered, false);
  assert.equal(pinSig(unpowered, 'u1', 3), 'Z'); // 未供电芯片输出高阻 Z

  // 直接把 VCC 模块接到芯片 GND，GND 模块也接到同一网络 -> 电源对地短路
  let c2 = putPoweredIc(mkCircuit(), 'u1', '74LS00', 300, 200);
  c2 = link(c2, 'u1_vcc', 1, 'u1_gnd', 1);
  const shortSim = simulate(c2);
  assert.ok(shortSim.diagnostics.some((d) => d.code === 'POWER_SHORT' && d.severity === 'error'));
});

test('ERC 输出冲突规则：两个输出一高一低报 OUTPUT_CONFLICT(error)，同电平并联报 OUTPUTS_TIED(warning) 而非 error', () => {
  let c = putPoweredIc(mkCircuit(), 'u1', '74LS00', 300, 200);
  // 门 1（1,2 -> 3）输入全 1 => 3脚 NAND 输出 0；门 2（4,5 -> 6）输入全 0 => 6脚 NAND 输出 1
  for (const [swId, pin] of [['s1', 1], ['s2', 2], ['s3', 4], ['s4', 5]]) {
    c = put(c, swId, 'INPUT', 40, 80 + Number(pin) * 40, { value: 0 });
  }
  c = link(c, 's1', 1, 'u1', 1);
  c = link(c, 's2', 1, 'u1', 2);
  c = link(c, 's3', 1, 'u1', 4);
  c = link(c, 's4', 1, 'u1', 5);

  // 先把 1、2 脚开关置 1，4、5 保持 0 -> 3 脚为 0、6 脚为 1
  c = c.components.length ? {
    ...c,
    components: c.components.map((x) => (x.id === 's1' || x.id === 's2' ? { ...x, value: 1 } : x))
  } : c;
  let sim = simulate(c);
  assert.equal(pinSig(sim, 'u1', 3), '0');
  assert.equal(pinSig(sim, 'u1', 6), '1');

  c = link(c, 'u1', 3, 'u1', 6);
  sim = simulate(c);
  assert.equal(pinSig(sim, 'u1', 3), 'X', '冲突网络必须解析为 X');
  assert.ok(sim.diagnostics.some((d) => d.code === 'OUTPUT_CONFLICT' && d.severity === 'error'));

  // 与非门：把两组门输入都置 0（s1~s4 全 0）=> 3脚 和 6脚 都输出高电平 1 -> OUTPUTS_TIED warning 而非冲突 error
  c = { ...c, components: c.components.map((x) => (x.type === 'INPUT' ? { ...x, value: 0 } : x)) };
  sim = simulate(c);
  assert.equal(pinSig(sim, 'u1', 3), '1');
  assert.equal(pinSig(sim, 'u1', 6), '1');
  assert.ok(sim.diagnostics.some((d) => d.code === 'OUTPUTS_TIED' && d.severity === 'warning'));
  assert.ok(!sim.diagnostics.some((d) => d.code === 'OUTPUT_CONFLICT'));
  assert.equal(sim.summary.errors, 0);
});

test('回归测试：未复位触发器单个悬空 Q̄ 输出 X 不应误判为 OUTPUT_CONFLICT', () => {
  const c = putPoweredIc(mkCircuit(), 'ff', '74LS74', 350, 250);
  // 第一个触发器正常使用但无上电复位（CLR/PRE 先固定无效电平，输入未给时钟边沿）；第二触发器完全闲置
  const sim = simulate(c);
  assert.ok(!sim.diagnostics.some((d) => d.code === 'OUTPUT_CONFLICT'), '单个输出驱动 X 不是多驱动冲突');
  assert.equal(sim.summary.errors, 0, `不应产生 error，实际诊断：${sim.diagnostics.filter((d) => d.severity === 'error').map((d) => d.title).join('; ')}`);
});

test('组合环路检测：两个反相器首尾互连形成反馈环，触发 COMB_LOOP error', () => {
  let c = putPoweredIc(mkCircuit(), 'u1', '74LS04', 300, 200);
  c = link(c, 'u1', 2, 'u1', 3); // 反相器1输出 -> 反相器2输入
  c = link(c, 'u1', 4, 'u1', 1); // 反相器2输出 -> 反相器1输入
  const sim = simulate(c);
  assert.ok(sim.summary.errors > 0);
  assert.ok(sim.diagnostics.some((d) => d.code === 'COMB_LOOP' || d.code === 'NOT_CONVERGED'));
});

test('74LS74 D 触发器：上电复位、上升沿采样、非边沿保持、异步清零优先', () => {
  let c = mkCircuit();
  c = putPoweredIc(c, 'ff', '74LS74', 400, 250);
  c = put(c, 'dIn', 'INPUT', 80, 180, { value: 1 });
  c = put(c, 'clrIn', 'INPUT', 80, 360, { value: 0 }); // 初始 CLR̅=0 上电清零
  c = put(c, 'clkIn', 'CLOCK', 80, 270, { value: 0, frequency: 2 });
  c = put(c, 'ledQ', 'LED', 700, 190, { label: 'Q' });
  c = put(c, 'ledQn', 'LED', 700, 310, { label: 'Qn' });

  c = link(c, 'dIn', 1, 'ff', 2);
  c = link(c, 'clrIn', 1, 'ff', 1);
  c = link(c, 'clkIn', 1, 'ff', 3);
  c = link(c, 'ff', 4, 'ff_vcc', 1); // PRE̅ 固定高（无效）
  c = link(c, 'ff', 5, 'ledQ', 1);
  c = link(c, 'ff', 6, 'ledQn', 1);

  const simState = createSimState();
  let s = simulate(c, { simState });
  assert.equal(pinSig(s, 'ledQ', 1), '0');
  assert.equal(pinSig(s, 'ledQn', 1), '1');

  // 释放 CLR̅，尚未有时钟上升沿，Q 保持 0
  c = { ...c, components: c.components.map((x) => (x.id === 'clrIn' ? { ...x, value: 1 } : x)) };
  s = simulate(c, { simState });
  assert.equal(pinSig(s, 'ledQ', 1), '0');

  // 时钟上升到 1 -> 采样 D=1，Q 变 1
  c = { ...c, components: c.components.map((x) => (x.id === 'clkIn' ? { ...x, value: 1 } : x)) };
  s = simulate(c, { simState });
  assert.equal(pinSig(s, 'ledQ', 1), '1');

  // CLK 仍为高时改变 D 为 0 -> 无新上升沿，Q 保持 1（边沿触发而非电平触发）
  c = { ...c, components: c.components.map((x) => (x.id === 'dIn' ? { ...x, value: 0 } : x)) };
  s = simulate(c, { simState });
  assert.equal(pinSig(s, 'ledQ', 1), '1');

  // 下降沿不采样，Q 仍保持 1
  c = { ...c, components: c.components.map((x) => (x.id === 'clkIn' ? { ...x, value: 0 } : x)) };
  s = simulate(c, { simState });
  assert.equal(pinSig(s, 'ledQ', 1), '1');

  // 下一个上升沿采样 D=0 -> Q 变 0
  c = { ...c, components: c.components.map((x) => (x.id === 'clkIn' ? { ...x, value: 1 } : x)) };
  s = simulate(c, { simState });
  assert.equal(pinSig(s, 'ledQ', 1), '0');

  // 重新把 D 置 1 并打上升沿让 Q=1，随后拉低 CLR̅ 测试异步清零
  c = { ...c, components: c.components.map((x) => (x.id === 'dIn' ? { ...x, value: 1 } : x.id === 'clkIn' ? { ...x, value: 0 } : x)) };
  simulate(c, { simState });
  c = { ...c, components: c.components.map((x) => (x.id === 'clkIn' ? { ...x, value: 1 } : x)) };
  s = simulate(c, { simState });
  assert.equal(pinSig(s, 'ledQ', 1), '1');

  c = { ...c, components: c.components.map((x) => (x.id === 'clrIn' ? { ...x, value: 0 } : x)) };
  s = simulate(c, { simState });
  assert.equal(pinSig(s, 'ledQ', 1), '0', 'CLR̅ 为低时无需时钟立即异步清零');
});

test('generateTruthTable 列顺序与二进制行顺序：第一变量为最高位', () => {
  let c = putPoweredIc(mkCircuit(), 'u1', '74LS86', 350, 200);
  c = put(c, 'inA', 'INPUT', 60, 120, { label: 'A', value: 0 });
  c = put(c, 'inB', 'INPUT', 60, 240, { label: 'B', value: 0 });
  c = put(c, 'ledY', 'LED', 650, 180, { label: 'Y' });
  c = link(c, 'inA', 1, 'u1', 1);
  c = link(c, 'inB', 1, 'u1', 2);
  c = link(c, 'u1', 3, 'ledY', 1);

  const tt = generateTruthTable(c, { variableIds: ['inA', 'inB'] });
  assert.equal(tt.rows.length, 4);
  assert.deepEqual(tt.rows.map((r) => [r.combo.inA, r.combo.inB]), [[0, 0], [0, 1], [1, 0], [1, 1]]);
  assert.deepEqual(tt.rows.map((r) => r.outputs.ledY), ['0', '1', '1', '0']);

  // 开关原值不被修改（纯函数性质）
  assert.equal(c.components.find((x) => x.id === 'inA').value, 0);
});

test('verifyExperiment 在存在 ERC 错误时返回 fatal=true，fail-fast 避免误导', () => {
  const exp = { id: 'mock', verify: { kind: 'truth', variableIds: [], expected: () => ({}) } };
  // 构造真实的电源短路错误
  let badCircuit = mkCircuit();
  badCircuit = put(badCircuit, 'v', 'VCC', 50, 50);
  badCircuit = put(badCircuit, 'g', 'GND', 50, 150);
  badCircuit = link(badCircuit, 'v', 1, 'g', 1);
  const res = verifyExperiment(badCircuit, exp);
  assert.equal(res.passed, false);
  assert.equal(res.fatal, true);
});

test('analyzeCircuitInsights：74LS283 加法一致时 match=true，错接交换 Σ1/Σ2 时 match=false', () => {
  let c = putPoweredIc(mkCircuit(), 'u1', '74LS283', 420, 280);
  const sws = [
    ['inA1', 5, 1], ['inA2', 3, 0], ['inA3', 14, 1], ['inA4', 12, 0], // A = 1 + 4 = 5
    ['inB1', 6, 1], ['inB2', 2, 0], ['inB3', 15, 1], ['inB4', 11, 0], // B = 1 + 4 = 5
    ['inC0', 7, 0]
  ];
  for (const [id, pin, val] of sws) {
    c = put(c, id, 'INPUT', 60, 60 + pin * 22, { value: val });
    c = link(c, id, 1, 'u1', pin);
  }
  c = put(c, 's1Led', 'LED', 760, 160, { label: 'Σ1' });
  c = put(c, 's2Led', 'LED', 760, 240, { label: 'Σ2' });
  c = link(c, 'u1', 4, 's1Led', 1);
  c = link(c, 'u1', 1, 's2Led', 1);

  let sim = simulate(c, { simState: createSimState() });
  let ins = analyzeCircuitInsights(c, sim);
  assert.equal(ins.adders.length, 1);
  assert.equal(ins.adders[0].A, 5);
  assert.equal(ins.adders[0].B, 5);
  assert.equal(ins.adders[0].expectedTotal, 10);
  assert.equal(ins.adders[0].match, true);

  // 拔掉 Σ1(4脚) 的线改接到 Σ2 输出灯 -> 观察窗应发现不一致
  c = disconnectPin(c, 's1Led', 1);
  c = link(c, 'u1', 1, 's1Led', 1);
  sim = simulate(c, { simState: createSimState() });
  ins = analyzeCircuitInsights(c, sim);
  assert.equal(ins.adders[0].match, false);
});
