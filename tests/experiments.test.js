import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPERIMENTS,
  getExperimentById,
  createDemoCircuit,
  createPracticeCircuit,
  applyStartupState,
  computeStepProgress,
  getStepStatuses
} from '../src/core/experiments.js';
import { simulate, verifyExperiment, createSimState, generateTruthTable } from '../src/core/engine.js';
import { addWire, isConnectionPresent, sanitizeCircuit, buildBillOfMaterials, cloneCircuit } from '../src/core/model.js';
import { pinKey } from '../src/core/geometry.js';

function canonicalPair(a, b) {
  const s1 = `${a[0]}:${a[1]}`;
  const s2 = `${b[0]}:${b[1]}`;
  return s1 < s2 ? `${s1}|${s2}` : `${s2}|${s1}`;
}

test('内置课程实验共 8 个，ID 唯一且教学元数据完整', () => {
  assert.equal(EXPERIMENTS.length, 8);
  const ids = new Set();
  const codes = new Set();
  for (const exp of EXPERIMENTS) {
    assert.ok(!ids.has(exp.id), `实验 id 重复: ${exp.id}`);
    assert.ok(!codes.has(exp.code), `实验 code 重复: ${exp.code}`);
    ids.add(exp.id);
    codes.add(exp.code);

    assert.ok(exp.title && exp.summary && exp.principle);
    assert.ok(exp.objectives.length >= 3);
    assert.ok(exp.formulas.length >= 1);
    assert.ok(exp.commonMistakes.length >= 2);
    assert.ok(exp.extensions.length >= 1);
    assert.ok(exp.steps.length >= 4);
    assert.ok(getExperimentById(exp.id) === exp);
  }
});

test('演示电路与闯关步骤严格同构：所有步骤 pairs 不重复且合起来恰好等于演示电路 wires', () => {
  for (const exp of EXPERIMENTS) {
    const stepPairSet = new Set();
    for (const step of exp.steps) {
      assert.ok(step.title && step.detail && step.group, `${exp.id} 步骤缺少说明`);
      assert.ok(step.pairs.length > 0, `${exp.id} 存在空步骤`);
      for (const [a, b] of step.pairs) {
        const key = canonicalPair(a, b);
        assert.ok(!stepPairSet.has(key), `${exp.id} 的连接 ${key} 在多个步骤中重复`);
        stepPairSet.add(key);
      }
    }
    assert.equal(stepPairSet.size, exp.circuit.wires.length, `${exp.id} 步骤总线数应与演示电路完全一致`);

    const wireSet = new Set(exp.circuit.wires.map((w) => canonicalPair([w.from.comp, w.from.pin], [w.to.comp, w.to.pin])));
    for (const key of stepPairSet) assert.ok(wireSet.has(key), `${exp.id} 步骤连接 ${key} 不在演示电路中`);
  }
});

test('全部 8 个演示电路：功能验收 100% 通过，ERC 错误、警告、提示均为 0', () => {
  for (const exp of EXPERIMENTS) {
    const circuit = createDemoCircuit(exp);
    const sim = simulate(circuit, { simState: applyStartupState(circuit, exp) });
    assert.deepEqual(
      { errors: sim.summary.errors, warnings: sim.summary.warnings, infos: sim.summary.infos },
      { errors: 0, warnings: 0, infos: 0 },
      `${exp.code} ERC 非全零：${JSON.stringify(sim.diagnostics.map((d) => [d.code, d.title]))}`
    );
    const v = verifyExperiment(circuit, exp);
    assert.equal(v.passed, true, `${exp.code} 功能自检未通过: ${v.summary}`);
  }
});

test('全部 8 个闯关电路：起步 0 根导线且不通过验收；逐步代连后完成并全部验收通过', () => {
  for (const exp of EXPERIMENTS) {
    const practice = createPracticeCircuit(exp);
    assert.equal(practice.wires.length, 0, `${exp.id} 闯关初始应为 0 根导线`);
    const simState = applyStartupState(cloneCircuit(practice), exp);
    simulate(practice, { simState });
    assert.equal(verifyExperiment(practice, exp).passed, false, `${exp.id} 0 根导线不应通过验收`);

    let work = cloneCircuit(practice);
    const localSim = applyStartupState(work, exp);
    for (let i = 0; i < exp.steps.length; i++) {
      const step = exp.steps[i];
      for (const pair of step.pairs) {
        const r = addWire(work, { comp: pair[0][0], pin: pair[0][1] }, { comp: pair[1][0], pin: pair[1][1] });
        assert.ok(r.added, `${exp.id} 第 ${i + 1} 步连线添加失败: ${r.reason}`);
        work = r.circuit;
      }
      simulate(work, { simState: localSim });
      const statuses = getStepStatuses(work, exp);
      assert.equal(statuses[i].completed, true, `${exp.id} 第 ${i + 1} 步应判定完成`);
    }

    const prog = computeStepProgress(work, exp);
    assert.equal(prog.percent, 100);
    assert.equal(prog.completedSteps, exp.steps.length);
    assert.equal(verifyExperiment(work, exp).passed, true, `${exp.id} 闯关全连后验收应通过`);
  }
});

test('故障注入测试：交换 74LS283 的 Σ1/Σ2 输出连线会被真值表验收精准抓出（非 fatal、有 mismatch 明细）', () => {
  const exp = getExperimentById('adder-283');
  let c = createDemoCircuit(exp);
  // 断开 ledS1、ledS2 各自的输入线，并交叉错接到对方的源
  const w1 = c.wires.find((w) => w.to.comp === 'ledS1' || w.from.comp === 'ledS1');
  const w2 = c.wires.find((w) => w.to.comp === 'ledS2' || w.from.comp === 'ledS2');
  assert.ok(w1 && w2);
  c.wires = c.wires.filter((w) => w.id !== w1.id && w.id !== w2.id);
  const src1 = w1.to.comp === 'ledS1' ? w1.from : w1.to;
  const src2 = w2.to.comp === 'ledS2' ? w2.from : w2.to;
  c = addWire(c, src1, { comp: 'ledS2', pin: 1 }).circuit;
  c = addWire(c, src2, { comp: 'ledS1', pin: 1 }).circuit;

  const sim = simulate(c, { simState: applyStartupState(c, exp) });
  assert.equal(sim.summary.errors, 0, '交叉错接 Σ 灯属于逻辑错误而非电气错误，ERC 应保持 0 error');
  const v = verifyExperiment(c, exp);
  assert.equal(v.passed, false);
  assert.ok(!v.fatal);
  assert.ok(v.mismatches.length > 0);
});

test('故障注入测试：断开 74LS138 使能端或改变 74LS74 反馈线后，自动验收一律判为不通过', () => {
  const exp138 = getExperimentById('decoder-138');
  let c138 = createDemoCircuit(exp138);
  // 断开 G1(6脚) 的所有导线 -> 使能条件无法满足
  c138.wires = c138.wires.filter((w) => !(w.from.comp === 'u1' && w.from.pin === 6) && !(w.to.comp === 'u1' && w.to.pin === 6));
  assert.equal(verifyExperiment(c138, exp138).passed, false);

  const expDiv = getExperimentById('clock-divider');
  let cDiv = createDemoCircuit(expDiv);
  // 把 Q̄->D 的反馈线删掉（D 悬空），二分频必然失效
  cDiv.wires = cDiv.wires.filter((w) => !((w.from.comp === 'u1' && w.from.pin === 6) || (w.to.comp === 'u1' && w.to.pin === 6)));
  assert.equal(verifyExperiment(cDiv, expDiv).passed, false);

  // 把 D 脚改接到 +5V（固定高电平）-> Q 常 1，二分频失效
  let cDiv2 = createDemoCircuit(expDiv);
  cDiv2.wires = cDiv2.wires.filter((w) => !((w.from.comp === 'u1' && w.from.pin === 6) || (w.to.comp === 'u1' && w.to.pin === 6)));
  cDiv2 = addWire(cDiv2, { comp: 'u1', pin: 14 }, { comp: 'u1', pin: 2 }).circuit; // 注意：输出? 14脚 VCC 接 D 输入是允许的（电源到输入）
  const simDiv2 = simulate(cDiv2, { simState: applyStartupState(cDiv2, expDiv) });
  if (simDiv2.summary.errors === 0) {
    assert.equal(verifyExperiment(cDiv2, expDiv).passed, false, 'D 固定高电平后二分频时序测试必须失败');
  }
});

test('generateTruthTable 支持大组合（74LS283 的 9 个开关 = 512 行）且全部满足算术恒等式', () => {
  const exp = getExperimentById('adder-283');
  const c = createDemoCircuit(exp);
  const tt = generateTruthTable(c, { variableIds: exp.defaultVariables, maxCombinations: 1024 });
  assert.equal(tt.rows.length, 512);
  const varBit = (row, prefix) => {
    // 开关 id: inA1..inA4, inB1..inB4, inC0，找到 v.id === id 的列位置
    return (id) => {
      const v = tt.variables.find((x) => x.id === id);
      return row.combo[v.id];
    };
  };
  for (const row of tt.rows) {
    const bit = varBit(row, '');
    const A = bit('inA1') + 2 * bit('inA2') + 4 * bit('inA3') + 8 * bit('inA4');
    const B = bit('inB1') + 2 * bit('inB2') + 4 * bit('inB3') + 8 * bit('inB4');
    const cin = bit('inC0');
    const S = Number(row.outputs.ledS1) + 2 * Number(row.outputs.ledS2) + 4 * Number(row.outputs.ledS3) + 8 * Number(row.outputs.ledS4);
    const cout = Number(row.outputs.ledC4);
    assert.equal(cout * 16 + S, A + B + cin);
  }

  // 超过 maxCombinations 限制时安全返回提示而非卡死
  const tooBig = generateTruthTable(c, { variableIds: exp.defaultVariables, maxCombinations: 16 });
  assert.equal(tooBig.rows.length, 0);
  assert.ok(tooBig.message.includes('上限'));
});

test('sanitizeCircuit 清洗工程：去重导线、忽略未知元件、限制坐标并生成准确 BOM', () => {
  const c = createDemoCircuit('nand-basic');
  const raw = JSON.parse(JSON.stringify(c));
  raw.components.push({ id: 'bad1', type: 'NOT_A_CHIP', x: 1, y: 1 });
  raw.components.push({ id: 'huge', type: '74LS00', x: 999999, y: -999999 });
  // 注入一条与已有导线反向重复的线
  const first = raw.wires[0];
  raw.wires.push({ id: 'dup', from: { comp: first.to.comp, pin: first.to.pin }, to: { comp: first.from.comp, pin: first.from.pin } });

  const clean = sanitizeCircuit(raw);
  assert.ok(!clean.components.some((x) => x.type === 'NOT_A_CHIP'));
  const huge = clean.components.find((x) => x.id === 'huge');
  assert.ok(huge.x <= 6000 && huge.y >= -2000);
  assert.equal(clean.wires.length, c.wires.length, '反向重复导线必须被去重');

  const bom = buildBillOfMaterials(clean);
  const bomTotal = bom.reduce((s, b) => s + b.count, 0);
  assert.equal(bomTotal, clean.components.length);
});

test('回归测试：闯关步骤 pairs 的 [compId, pinNum] 元组按端点对象转换后可完整复现演示电路', () => {
  // 历史回归：pairs 内端点是 [compId, pinNum] 数组而非 {comp, pin} 对象，
  // 直接传给 addWire 会静默失败导致“代连按钮无效”。此测试锁定数据结构契约。
  for (const exp of EXPERIMENTS) {
    let circuit = createPracticeCircuit(exp);
    assert.equal(circuit.wires.length, 0);
    for (const step of exp.steps) {
      for (const pair of step.pairs) {
        assert.ok(Array.isArray(pair) && Array.isArray(pair[0]) && Array.isArray(pair[1]), `${exp.id}/${step.id} pairs 结构异常`);
        const from = { comp: pair[0][0], pin: Number(pair[0][1]) };
        const to = { comp: pair[1][0], pin: Number(pair[1][1]) };
        const r = addWire(circuit, from, to);
        assert.equal(r.added, true, `${exp.id}/${step.id} 导线应成功添加：${r.reason || ''}`);
        circuit = r.circuit;
      }
    }
    const demo = createDemoCircuit(exp);
    const canonical = (list) => list.map((w) => canonicalPair([w.from.comp, w.from.pin], [w.to.comp, w.to.pin])).sort();
    assert.deepEqual(canonical(circuit.wires), canonical(demo.wires), `${exp.id} 代连后导线集合应与演示电路完全一致`);
    assert.equal(verifyExperiment(circuit, exp, {}).passed, true);
  }
});
