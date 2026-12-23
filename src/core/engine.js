/**
 * LogicLab Studio — 数字逻辑仿真与电气规则检查（ERC）内核
 *
 * 设计要点：
 * 1. 物理引脚级建模：芯片必须接好 VCC 和 GND 才工作，未供电芯片输出为高阻 Z。
 * 2. 四值逻辑：'0' 低电平、'1' 高电平、'Z' 浮空（无驱动）、'X' 冲突/不确定。
 *    可选 ttlPullUp 模拟 TTL 输入悬空时近似高电平的倾向（仅用于教学对比，不代表可靠设计）。
 * 3. 并查集（Union-Find）合并导线端点形成电气网络（Net），再做组合逻辑不动点迭代求解。
 * 4. 时序逻辑（74LS74）采用“组合稳定 → 采样时钟边沿与异步端 → 更新状态 → 再稳定”的事件轮次，
 *    支持 PRE/CLR 异步优先、Q̅→D 反馈二分频以及级联行波时钟，且不会把反馈当组合振荡处理。
 * 5. Tarjan 强连通分量算法检测组合逻辑反馈环（自动排除电源固定网络与触发器隔离的反馈）。
 */

import { getComponentDef, getPinDef } from './chips.js';
import { pinKey, naturalCompare } from './geometry.js';

export const SIG = Object.freeze({
  LOW: '0',
  HIGH: '1',
  Z: 'Z',
  X: 'X'
});

export function createSimState() {
  return { dff: {} };
}

/** 输入引脚读取：把高阻 Z 转换为逻辑值（严格模式为 X，TTL 近似模式为 1） */
export function readInput(sig, ttlPullUp = false) {
  if (sig === '0' || sig === '1') return sig;
  if (sig === 'Z') return ttlPullUp ? '1' : 'X';
  return 'X';
}

export function logicNot(a) {
  if (a === '0') return '1';
  if (a === '1') return '0';
  return 'X';
}

export function logicAnd(inputs) {
  if (inputs.some((v) => v === '0')) return '0';
  if (inputs.some((v) => v !== '1')) return 'X';
  return '1';
}

export function logicOr(inputs) {
  if (inputs.some((v) => v === '1')) return '1';
  if (inputs.some((v) => v !== '0')) return 'X';
  return '0';
}

export function logicNand(inputs) {
  return logicNot(logicAnd(inputs));
}

export function logicNor(inputs) {
  return logicNot(logicOr(inputs));
}

export function logicXor(inputs) {
  if (inputs.some((v) => v !== '0' && v !== '1')) return 'X';
  const ones = inputs.filter((v) => v === '1').length;
  return ones % 2 === 1 ? '1' : '0';
}

function applyGateOp(op, inputs) {
  switch (op) {
    case 'AND': return logicAnd(inputs);
    case 'NAND': return logicNand(inputs);
    case 'OR': return logicOr(inputs);
    case 'NOR': return logicNor(inputs);
    case 'XOR': return logicXor(inputs);
    case 'NOT': return logicNot(inputs[0]);
    default: throw new Error(`未知逻辑运算: ${op}`);
  }
}

function notIfKnown(sig) {
  if (sig === '0') return '1';
  if (sig === '1') return '0';
  return 'X';
}

/** 并查集 */
class UnionFind {
  constructor(items) {
    this.parent = new Map();
    for (const item of items) this.parent.set(item, item);
  }
  find(x) {
    let p = this.parent.get(x);
    if (p === undefined) {
      this.parent.set(x, x);
      return x;
    }
    while (p !== this.parent.get(p)) {
      p = this.parent.get(p);
    }
    let cur = x;
    while (this.parent.get(cur) !== p) {
      const next = this.parent.get(cur);
      this.parent.set(cur, p);
      cur = next;
    }
    return p;
  }
  union(a, b) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

/**
 * 根据导线构建电气网络。
 * 网络 id 取组内字典序最小的 pinKey，保证与导线添加顺序无关。
 */
export function buildNets(circuit) {
  const compMap = new Map(circuit.components.map((c) => [c.id, c]));
  const allKeys = [];
  for (const comp of circuit.components) {
    const def = getComponentDef(comp.type);
    for (const p of def.pins) allKeys.push(pinKey(comp.id, p.num));
  }
  const uf = new UnionFind(allKeys);

  for (const w of circuit.wires) {
    const k1 = pinKey(w.from.comp, w.from.pin);
    const k2 = pinKey(w.to.comp, w.to.pin);
    if (uf.parent.has(k1) && uf.parent.has(k2)) uf.union(k1, k2);
  }

  const groups = new Map();
  for (const k of allKeys) {
    const root = uf.find(k);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(k);
  }

  const nets = [];
  const netOf = new Map();
  for (const keys of groups.values()) {
    keys.sort();
    const id = keys[0];
    const pins = keys.map((key) => {
      const sep = key.lastIndexOf(':');
      const compId = key.slice(0, sep);
      const num = Number(key.slice(sep + 1));
      const comp = compMap.get(compId);
      const pinDef = getPinDef(comp, num);
      netOf.set(key, id);
      return { compId, pinNum: num, pinDef, comp };
    });
    const hasVcc = pins.some((p) => p.comp.type === 'VCC');
    const hasGnd = pins.some((p) => p.comp.type === 'GND');
    nets.push({
      id,
      pins,
      hasVcc,
      hasGnd,
      isFixedPower: (hasVcc || hasGnd) && !(hasVcc && hasGnd)
    });
  }

  return { nets, netOf, compMap };
}

function makeNetLabel(net) {
  const parts = net.pins
    .filter((p) => p.comp.type !== 'VCC' && p.comp.type !== 'GND')
    .slice(0, 4)
    .map((p) => `${p.comp.label}·${p.pinNum}脚`);
  if (net.hasVcc) parts.unshift('+5V');
  if (net.hasGnd) parts.unshift('GND');
  const extra = net.pins.length > 4 ? ` 等 ${net.pins.length} 点` : '';
  return parts.length ? parts.join('、') + extra : '空网络';
}

function computeDrivenForComp(comp, netValues, netOf, localDff, ttlPullUp) {
  const t = comp.type;
  if (t === 'INPUT' || t === 'CLOCK') {
    return { 1: comp.value ? '1' : '0' };
  }
  if (t === 'VCC') return { 1: '1' };
  if (t === 'GND') return { 1: '0' };
  if (t === 'LED') return {};

  const def = getComponentDef(t);
  const at = (pinNum) => {
    const nid = netOf.get(pinKey(comp.id, pinNum));
    return netValues.get(nid) ?? 'Z';
  };
  const vcc = at(def.vccPin);
  const gnd = at(def.gndPin);
  const powered = vcc === '1' && gnd === '0';
  const out = {};

  const outputPins = def.pins.filter((p) => p.role === 'output').map((p) => p.num);
  if (!powered) {
    for (const op of outputPins) out[op] = 'Z';
    return out;
  }

  if (def.kind === 'gates') {
    for (const gate of def.gates) {
      const vals = gate.inputs.map((p) => readInput(at(p), ttlPullUp));
      out[gate.output] = applyGateOp(gate.op, vals);
    }
  } else if (def.kind === 'decoder') {
    const { enLow, enHigh, addr, outputs } = def.spec;
    const el = enLow.map((p) => readInput(at(p), ttlPullUp));
    const eh = enHigh.map((p) => readInput(at(p), ttlPullUp));
    const definitelyDisabled = el.some((v) => v === '1') || eh.some((v) => v === '0');
    const definitelyEnabled = el.every((v) => v === '0') && eh.every((v) => v === '1');
    for (let i = 0; i < 8; i++) out[outputs[i]] = '1';
    if (!definitelyDisabled) {
      if (!definitelyEnabled) {
        for (let i = 0; i < 8; i++) out[outputs[i]] = 'X';
      } else {
        const aVals = addr.map((p) => readInput(at(p), ttlPullUp));
        if (aVals.some((v) => v !== '0' && v !== '1')) {
          for (let i = 0; i < 8; i++) out[outputs[i]] = 'X';
        } else {
          const index = (aVals[0] === '1' ? 1 : 0) | (aVals[1] === '1' ? 2 : 0) | (aVals[2] === '1' ? 4 : 0);
          out[outputs[index]] = '0';
        }
      }
    }
  } else if (def.kind === 'adder') {
    const { a, b, cin, sum, cout } = def.spec;
    const aVals = a.map((p) => readInput(at(p), ttlPullUp));
    const bVals = b.map((p) => readInput(at(p), ttlPullUp));
    const cVal = readInput(at(cin), ttlPullUp);
    const allKnown = [...aVals, ...bVals, cVal].every((v) => v === '0' || v === '1');
    if (!allKnown) {
      for (const sp of sum) out[sp] = 'X';
      out[cout] = 'X';
    } else {
      const toInt = (bits) => bits.reduce((acc, bit, idx) => acc + (bit === '1' ? 2 ** idx : 0), 0);
      const total = toInt(aVals) + toInt(bVals) + (cVal === '1' ? 1 : 0);
      for (let i = 0; i < 4; i++) out[sum[i]] = (total >> i) & 1 ? '1' : '0';
      out[cout] = total >= 16 ? '1' : '0';
    }
  } else if (def.kind === 'dff') {
    const states = localDff.get(comp.id) || new Map();
    for (const ff of def.flipFlops) {
      const pre = readInput(at(ff.pre), ttlPullUp);
      const clr = readInput(at(ff.clr), ttlPullUp);
      const st = states.get(ff.index) || { q: 'X' };
      let qOut = st.q;
      let qnOut = notIfKnown(st.q);
      if (pre === '0' && clr === '0') {
        // 数据手册：PRE̅ 与 CLR̅ 同时为低时 Q 与 Q̅ 均为高（非稳态）
        qOut = '1';
        qnOut = '1';
      } else if (pre === '0') {
        qOut = '1';
        qnOut = '0';
      } else if (clr === '0') {
        qOut = '0';
        qnOut = '1';
      }
      out[ff.q] = qOut;
      out[ff.qn] = qnOut;
    }
  }

  return out;
}

function resolveNetValues(nets, driven, compDriven) {
  const netValues = new Map();
  for (const net of nets) {
    if (net.hasVcc && net.hasGnd) {
      netValues.set(net.id, 'X');
      continue;
    }
    if (net.hasVcc) {
      netValues.set(net.id, '1');
      continue;
    }
    if (net.hasGnd) {
      netValues.set(net.id, '0');
      continue;
    }
    const activeDrivers = [];
    for (const member of net.pins) {
      if (member.pinDef.role !== 'output') continue;
      const v = driven.get(member.compId)?.[member.pinNum] ?? 'Z';
      if (v !== 'Z') activeDrivers.push(v);
    }
    if (activeDrivers.length === 0) {
      netValues.set(net.id, 'Z');
    } else if (activeDrivers.includes('X') || (activeDrivers.includes('0') && activeDrivers.includes('1'))) {
      netValues.set(net.id, 'X');
    } else {
      netValues.set(net.id, activeDrivers[0]);
    }
  }
  return netValues;
}

function computeAllDriven(circuit, netValues, netOf, localDff, ttlPullUp) {
  const driven = new Map();
  for (const comp of circuit.components) {
    driven.set(comp.id, computeDrivenForComp(comp, netValues, netOf, localDff, ttlPullUp));
  }
  return driven;
}

/** 计算某一时刻所有网络的驱动值与净电平，迭代至组合逻辑不动点 */
function settleCombinational(circuit, nets, netOf, localDff, ttlPullUp) {
  let netValues = new Map();
  for (const net of nets) {
    if (net.hasVcc && !net.hasGnd) netValues.set(net.id, '1');
    else if (net.hasGnd && !net.hasVcc) netValues.set(net.id, '0');
    else netValues.set(net.id, 'Z');
  }

  const maxIter = 64;
  let converged = false;
  let driven = computeAllDriven(circuit, netValues, netOf, localDff, ttlPullUp);

  for (let iter = 0; iter < maxIter; iter++) {
    const nextDriven = computeAllDriven(circuit, netValues, netOf, localDff, ttlPullUp);
    const nextNetValues = resolveNetValues(nets, nextDriven);
    let same = nextNetValues.size === netValues.size;
    if (same) {
      for (const [k, v] of nextNetValues) {
        if (netValues.get(k) !== v) {
          same = false;
          break;
        }
      }
    }
    netValues = nextNetValues;
    driven = nextDriven;
    if (same) {
      converged = true;
      break;
    }
  }

  if (!converged) {
    // 未收敛的网络统一置为不确定 X，防止界面出现虚假确定值
    for (const net of nets) {
      if (!net.isFixedPower) netValues.set(net.id, 'X');
    }
    driven = computeAllDriven(circuit, netValues, netOf, localDff, ttlPullUp);
  }

  return { netValues, driven, converged };
}

/** Tarjan 强连通分量，用于精确识别组合逻辑反馈环 */
function findStronglyConnectedComponents(nodes, adjacency) {
  let index = 0;
  const indices = new Map();
  const lowlink = new Map();
  const stack = [];
  const onStack = new Set();
  const sccs = [];

  function visit(v) {
    indices.set(v, index);
    lowlink.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);

    for (const w of adjacency.get(v) || []) {
      if (!indices.has(w)) {
        visit(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const scc = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        scc.push(w);
      } while (w !== v);
      sccs.push(scc);
    }
  }

  for (const n of nodes) {
    if (!indices.has(n)) visit(n);
  }
  return sccs;
}

function detectCombinationalLoops(circuit, nets, netOf, compPower) {
  const fixedNetIds = new Set(nets.filter((n) => n.isFixedPower).map((n) => n.id));
  const adjacency = new Map();
  const addEdge = (fromNet, toNet) => {
    if (!fromNet || !toNet) return;
    if (fixedNetIds.has(fromNet) || fixedNetIds.has(toNet)) return;
    if (!adjacency.has(fromNet)) adjacency.set(fromNet, new Set());
    adjacency.get(fromNet).add(toNet);
  };

  for (const comp of circuit.components) {
    const def = getComponentDef(comp.type);
    if (!def.kind || def.kind === 'dff') continue; // 触发器输出来自存储状态，可安全打断组合环
    if (compPower[comp.id] && !compPower[comp.id].powered) continue;
    const nid = (p) => netOf.get(pinKey(comp.id, p));

    if (def.kind === 'gates') {
      for (const gate of def.gates) {
        const outNet = nid(gate.output);
        for (const inP of gate.inputs) addEdge(nid(inP), outNet);
      }
    } else if (def.kind === 'decoder') {
      const inputs = [...def.spec.addr, ...def.spec.enLow, ...def.spec.enHigh];
      for (const outP of Object.values(def.spec.outputs)) {
        for (const inP of inputs) addEdge(nid(inP), nid(outP));
      }
    } else if (def.kind === 'adder') {
      const inputs = [...def.spec.a, ...def.spec.b, def.spec.cin];
      const outputs = [...def.spec.sum, def.spec.cout];
      for (const outP of outputs) {
        for (const inP of inputs) addEdge(nid(inP), nid(outP));
      }
    }
  }

  const nodes = Array.from(adjacency.keys());
  const plainAdj = new Map(nodes.map((n) => [n, Array.from(adjacency.get(n))]));
  const sccs = findStronglyConnectedComponents(nodes, plainAdj);
  const loops = [];
  for (const scc of sccs) {
    if (scc.length > 1) {
      loops.push(scc.sort());
    } else if (plainAdj.get(scc[0])?.includes(scc[0])) {
      loops.push(scc);
    }
  }
  return loops;
}

function signalText(sig) {
  return { '0': '低电平 0', '1': '高电平 1', Z: '浮空 Z', X: '冲突/不确定 X' }[sig] || sig;
}

/** 主仿真入口：默认无副作用（内部新建 simState），传入持久 simState 则保存触发器状态 */
export function simulate(circuit, options = {}) {
  const ttlPullUp = Boolean(options.ttlPullUp);
  const fanoutLimit = options.fanoutLimit || 10;
  const simState = options.simState || createSimState();
  if (!simState.dff) simState.dff = {};

  const { nets, netOf, compMap } = buildNets(circuit);
  const localDff = new Map();

  // 初始化触发器内部状态（上电初态 Q 不确定为 X；prevClk 跟随当前时钟初值，避免误触发）
  for (const comp of circuit.components) {
    const def = getComponentDef(comp.type);
    if (def.kind !== 'dff') continue;
    const map = new Map();
    const saved = simState.dff[comp.id] || {};
    for (const ff of def.flipFlops) {
      const clkNet = netOf.get(pinKey(comp.id, ff.clk));
      const s = saved[ff.index] || {};
      map.set(ff.index, {
        q: s.q !== undefined ? s.q : 'X',
        prevClk: s.prevClk !== undefined ? s.prevClk : (netValuesInitial(clkNet, nets) ?? 'X')
      });
    }
    localDff.set(comp.id, map);
  }

  let { netValues, driven, converged } = settleCombinational(circuit, nets, netOf, localDff, ttlPullUp);

  // 事件驱动轮次：处理异步 PRE/CLR 与时钟上升沿，支持多级行波传播
  const maxRounds = 16;
  for (let round = 0; round < maxRounds; round++) {
    const pending = [];
    for (const comp of circuit.components) {
      const def = getComponentDef(comp.type);
      if (def.kind !== 'dff') continue;
      const states = localDff.get(comp.id);
      const at = (pinNum) => netValues.get(netOf.get(pinKey(comp.id, pinNum))) ?? 'Z';
      const vccOk = at(def.vccPin) === '1' && at(def.gndPin) === '0';

      for (const ff of def.flipFlops) {
        const st = states.get(ff.index);
        if (!vccOk) {
          if (st.q !== 'X') pending.push({ st, nextQ: 'X', prevClk: 'X' });
          continue;
        }
        const pre = readInput(at(ff.pre), ttlPullUp);
        const clr = readInput(at(ff.clr), ttlPullUp);
        const clk = at(ff.clk);
        const d = readInput(at(ff.d), ttlPullUp);

        let nextQ = st.q;
        if (pre === '0' && clr === '0') {
          nextQ = 'X'; // 双低释放后状态不可预测，当前双低期间由输出覆盖逻辑显示 1/1
        } else if (pre === '0') {
          nextQ = '1';
        } else if (clr === '0') {
          nextQ = '0';
        } else if (clk === '1' && st.prevClk === '0') {
          nextQ = d === '0' || d === '1' ? d : 'X';
        }
        const nextPrevClk = clk === '0' || clk === '1' ? clk : 'X';
        if (nextQ !== st.q || nextPrevClk !== st.prevClk) {
          pending.push({ st, nextQ, prevClk: nextPrevClk });
        }
      }
    }

    if (pending.length === 0) break;
    for (const p of pending) {
      p.st.q = p.nextQ;
      p.st.prevClk = p.prevClk;
    }
    ({ netValues, driven, converged } = settleCombinational(circuit, nets, netOf, localDff, ttlPullUp));
  }

  // 持久化触发器状态到调用方 simState
  for (const [compId, map] of localDff.entries()) {
    const obj = {};
    for (const [idx, st] of map.entries()) obj[idx] = { q: st.q, prevClk: st.prevClk };
    simState.dff[compId] = obj;
  }

  const finalDriven = computeAllDriven(circuit, netValues, netOf, localDff, ttlPullUp);

  // 汇总对外输出
  const netValuesObj = {};
  const netInfo = {};
  for (const net of nets) {
    const val = netValues.get(net.id) || 'Z';
    netValuesObj[net.id] = val;
    netInfo[net.id] = {
      id: net.id,
      value: val,
      hasVcc: net.hasVcc,
      hasGnd: net.hasGnd,
      label: makeNetLabel(net),
      members: net.pins.map((p) => ({ compId: p.compId, pinNum: p.pinNum, label: p.comp.label, name: p.pinDef.name, role: p.pinDef.role })),
      drivers: net.pins.filter((p) => p.pinDef.role === 'output' || p.pinDef.role === 'power').map((p) => ({ compId: p.compId, pinNum: p.pinNum, label: p.comp.label }))
    };
  }

  const pinValues = {};
  const drivenValues = {};
  const componentPower = {};
  const pinNetOf = {};

  for (const comp of circuit.components) {
    const def = getComponentDef(comp.type);
    for (const p of def.pins) {
      const key = pinKey(comp.id, p.num);
      const nid = netOf.get(key);
      pinNetOf[key] = nid;
      pinValues[key] = netValues.get(nid) ?? 'Z';
      drivenValues[key] = finalDriven.get(comp.id)?.[p.num] ?? (p.role === 'output' ? pinValues[key] : undefined);
    }
    if (def.category === 'ic') {
      const vcc = pinValues[pinKey(comp.id, def.vccPin)];
      const gnd = pinValues[pinKey(comp.id, def.gndPin)];
      componentPower[comp.id] = { powered: vcc === '1' && gnd === '0', vcc, gnd };
    }
  }

  const ledStates = {};
  for (const comp of circuit.components) {
    if (comp.type !== 'LED') continue;
    const signal = pinValues[pinKey(comp.id, 1)] || 'Z';
    const activeLow = Boolean(comp.activeLow);
    let lit = null;
    if (signal === '0' || signal === '1') {
      lit = activeLow ? signal === '0' : signal === '1';
    }
    ledStates[comp.id] = { signal, activeLow, lit };
  }

  const loops = detectCombinationalLoops(circuit, nets, netOf, componentPower);
  const diagnostics = buildDiagnostics(circuit, {
    nets,
    netOf,
    pinKey,
    netValuesObj,
    drivenValues,
    pinValues,
    componentPower,
    ledStates,
    loops,
    converged,
    fanoutLimit,
    compMap
  });

  const summary = {
    errors: diagnostics.filter((d) => d.severity === 'error').length,
    warnings: diagnostics.filter((d) => d.severity === 'warning').length,
    infos: diagnostics.filter((d) => d.severity === 'info').length
  };
  summary.total = diagnostics.length;
  summary.healthy = summary.errors === 0 && summary.warnings === 0;

  const dffSnapshot = {};
  for (const [compId, obj] of Object.entries(simState.dff)) {
    dffSnapshot[compId] = {};
    for (const [idx, st] of Object.entries(obj)) dffSnapshot[compId][idx] = { ...st };
  }

  return {
    netValues: netValuesObj,
    netInfo,
    pinValues,
    drivenValues,
    pinNetOf,
    componentPower,
    ledStates,
    dffState: dffSnapshot,
    diagnostics,
    summary,
    converged,
    loopNetIds: loops.flat()
  };
}

function netValuesInitial(netId, nets) {
  if (!netId) return 'Z';
  const net = nets.find((n) => n.id === netId);
  if (!net) return 'Z';
  if (net.hasVcc && !net.hasGnd) return '1';
  if (net.hasGnd && !net.hasVcc) return '0';
  return 'Z';
}

function buildDiagnostics(circuit, ctx) {
  const {
    nets, netValuesObj, pinValues, drivenValues, componentPower, loops, converged, fanoutLimit
  } = ctx;
  const list = [];
  let seq = 0;
  const push = (code, severity, title, message, hint, targets = []) => {
    seq++;
    list.push({
      id: `${code}_${seq}`,
      code,
      severity,
      title,
      message,
      hint,
      targets
    });
  };

  // 预统计每个引脚被多少根导线连接
  const wireCount = new Map();
  for (const w of circuit.wires) {
    const k1 = pinKey(w.from.comp, Number(w.from.pin));
    const k2 = pinKey(w.to.comp, Number(w.to.pin));
    wireCount.set(k1, (wireCount.get(k1) || 0) + 1);
    wireCount.set(k2, (wireCount.get(k2) || 0) + 1);
  }
  const wc = (compId, num) => wireCount.get(pinKey(compId, num)) || 0;

  // 1. 电源与地短接
  for (const net of nets) {
    if (net.hasVcc && net.hasGnd) {
      push(
        'POWER_SHORT',
        'error',
        '电源 +5V 与地 GND 直接短接！',
        `网络「${makeNetLabel(net)}」同时连到了 +5V 电源和 GND。实物实验中这会造成电源短路大电流，可能触发保护、发烫甚至烧坏芯片！`,
        '立即拆除把 +5V 与 GND 连通的那根导线，检查是不是把线插到了电源端子而不是信号端子。',
        net.pins.filter((p) => p.comp.type === 'VCC' || p.comp.type === 'GND').map((p) => ({ compId: p.compId, pinNum: p.pinNum }))
      );
    }
  }

  // 2. 芯片供电检查
  for (const comp of circuit.components) {
    const def = getComponentDef(comp.type);
    if (def.category !== 'ic') continue;
    const p = componentPower[comp.id];
    if (p.powered) continue;
    const missing = [];
    if (p.vcc !== '1') missing.push(`VCC（${def.vccPin} 脚，当前为 ${signalText(p.vcc)}）`);
    if (p.gnd !== '0') missing.push(`GND（${def.gndPin} 脚，当前为 ${signalText(p.gnd)}）`);
    push(
      'CHIP_UNPOWERED',
      'error',
      `${comp.label}（${def.name}）未正常供电`,
      `${comp.label} 的 ${missing.join('、')} 未满足供电条件，芯片内部逻辑停止工作，所有输出脚均为高阻浮空（Z），后级电路无法得到正确结果。`,
      `用导线把 +5V 电源端子接到 ${comp.label} 的 ${def.vccPin} 脚，把 GND 端子接到 ${comp.label} 的 ${def.gndPin} 脚。${def.package} 封装电源脚位置要核对清楚。`,
      [
        { compId: comp.id, pinNum: def.vccPin },
        { compId: comp.id, pinNum: def.gndPin }
      ]
    );
  }

  // 3. 网络驱动冲突、输出接电源/地、扇出检查
  for (const net of nets) {
    const v = netValuesObj[net.id];
    const outputMembers = net.pins.filter((m) => m.pinDef.role === 'output' && m.comp.type !== 'VCC' && m.comp.type !== 'GND');

    // 芯片输出直接接电源轨
    if (!net.hasVcc || !net.hasGnd) {
      const icOutputsOnRail = net.pins.filter((m) => m.comp.type.startsWith('74') && m.pinDef.role === 'output');
      if (icOutputsOnRail.length > 0 && (net.hasVcc || net.hasGnd)) {
        const rail = net.hasVcc ? '+5V 电源' : 'GND';
        push(
          'OUTPUT_TO_RAIL',
          'error',
          `芯片输出脚直接连接到 ${rail}`,
          `${icOutputsOnRail.map((m) => `${m.comp.label}·${m.pinNum}脚(${m.pinDef.name})`).join('、')} 是芯片推挽输出脚，直接接到了 ${rail}。一旦芯片试图输出相反电平，就会形成短路大电流。`,
          '拆除输出脚到电源/地的直连导线；闲置不用的输出脚应当悬空，需要固定电平的是输入脚。',
          icOutputsOnRail.map((m) => ({ compId: m.compId, pinNum: m.pinNum }))
        );
      }
    }

    // 驱动值冲突（非电源固定网络）
    if (!net.hasVcc && !net.hasGnd) {
      const active = [];
      for (const m of outputMembers) {
        const dv = drivenValues[pinKey(m.compId, m.pinNum)] ?? v;
        if (dv !== 'Z') active.push({ m, dv });
      }
      const has01Clash = active.some((a) => a.dv === '0') && active.some((a) => a.dv === '1');
      if (active.length >= 2 && has01Clash) {
        push(
          'OUTPUT_CONFLICT',
          'error',
          '多个输出端电平冲突（顶牛）',
          `网络「${makeNetLabel(net)}」上同时有多个输出端驱动且 0/1 电平相反（${active.map((a) => `${a.m.comp.label} 输出 ${a.dv}`).join('、')}），形成驱动短路并导致网络变为不确定状态 X。`,
          '检查是否把两个状态不同的开关接到了同一根线上、把芯片两个输出脚短接了，或者把输出线误插到了另一个输出孔。每根信号线只保留一个驱动源。',
          active.map((a) => ({ compId: a.m.compId, pinNum: a.m.pinNum }))
        );
      } else if (active.length >= 2) {
        push(
          'OUTPUTS_TIED',
          'warning',
          '多个输出端并联在同一网络上',
          `${active.map((a) => `${a.m.comp.label}·${a.m.pinNum}脚`).join('、')} 等 ${active.length} 个输出端直接连在同一网络上。74LS 普通推挽输出不能像 OC 门那样直接并联：即便此刻电平碰巧相同，翻转瞬间仍可能互相冲击或产生毛刺。`,
          '若要把多路信号合并，请增加或门（74LS32）或与非门（74LS00）进行逻辑合并，而不是把输出脚直接拧在一起。',
          active.map((a) => ({ compId: a.m.compId, pinNum: a.m.pinNum }))
        );
      }
    }

    // 扇出检查（只统计芯片逻辑输入负载，指示灯模块不计入 TTL 扇出负载）
    const loads = net.pins.filter((m) => m.pinDef.role === 'input' && m.pinDef.kind !== 'led');
    if (loads.length > fanoutLimit && v !== 'Z') {
      push(
        'FANOUT_EXCEEDED',
        'warning',
        `扇出负载偏大（驱动 ${loads.length} 个输入，建议不超过 ${fanoutLimit}）`,
        `该网络同时驱动了 ${loads.length} 个逻辑输入端。虽然部分 LS-TTL 标称可驱动约 20 个负载，但负载过重会降低高电平电压裕量，导致后级识别不稳。`,
        '把负载拆分到两组信号，或先用一级同相门/非门做缓冲驱动。',
        loads.slice(0, 8).map((m) => ({ compId: m.compId, pinNum: m.pinNum }))
      );
    }
  }

  // 4. NC 空脚检查
  for (const w of circuit.wires) {
    for (const end of [w.from, w.to]) {
      const comp = circuit.components.find((c) => c.id === end.comp);
      if (!comp) continue;
      const pd = getPinDef(comp, end.pin);
      if (pd && pd.role === 'nc') {
        push(
          'NC_CONNECTED',
          'info',
          `空脚 NC 接入了导线（${comp.label}·${pd.num}脚）`,
          `74LS20 的 ${pd.num} 脚是 NC（No Connection，芯片内部根本没有引出连接线），接上导线也不会改变芯片逻辑，但会让接线检查变得混乱。`,
          '把空脚上的导线拔掉，保持 NC 脚悬空。',
          [{ compId: comp.id, pinNum: pd.num }]
        );
      }
    }
  }

  // 5. 输入悬空检查（对未供电芯片只报供电问题，避免一次性刷屏）
  for (const comp of circuit.components) {
    const def = getComponentDef(comp.type);
    if (def.category !== 'ic') continue;
    const power = componentPower[comp.id];
    if (!power || !power.powered) continue;

    if (def.kind === 'gates') {
      const unusedGateLabels = [];
      for (const gate of def.gates) {
        const inputsWired = gate.inputs.map((p) => wc(comp.id, p) > 0);
        const outputWired = wc(comp.id, gate.output) > 0;
        if (inputsWired.every((x) => !x) && !outputWired) {
          unusedGateLabels.push(`第 ${gate.group} 门（输入 ${gate.inputs.join('/')}）`);
          continue;
        }
        gate.inputs.forEach((p, idx) => {
          const netVal = pinValues[pinKey(comp.id, p)];
          if (wc(comp.id, p) === 0 || netVal === 'Z') {
            const pd = getPinDef(comp, p);
            push(
              'FLOATING_INPUT',
              'warning',
              `正在使用的门输入悬空：${comp.label}·${p}脚（${pd.name}）`,
              `第 ${gate.group} 个逻辑门已经在电路中使用（有输入或输出接线），但它的 ${pd.name} 输入脚仍是${wc(comp.id, p) === 0 ? '空接未连线' : '浮空网络 Z'}，会让本门输出出现不确定状态 X，干扰实验结果。`,
              `给 ${comp.label} 的 ${p} 脚接上信号来源（开关或其他门输出）。如果这路输入本就不打算用，请固定接到 VCC 或 GND。${def.pinsTip}`,
              [{ compId: comp.id, pinNum: p }]
            );
          }
        });
      }
      if (unusedGateLabels.length > 0) {
        push(
          'UNUSED_GATE',
          'info',
          `${comp.label} 有 ${unusedGateLabels.length} 个闲置门完全未接线`,
          `${unusedGateLabels.join('、')} 未使用。提醒：真实实验规范建议把闲置门的输入脚也接到固定电平（GND 或 VCC），不要让输入脚在实验箱上长期悬空受干扰；本仿真已将其视为未启用。`,
          def.unusedAdvice,
          [{ compId: comp.id, pinNum: def.vccPin }]
        );
      }
    } else {
      for (const pd of def.pins) {
        if (pd.role !== 'input') continue;
        const netVal = pinValues[pinKey(comp.id, pd.num)];
        if (wc(comp.id, pd.num) === 0 || netVal === 'Z') {
          const special = pd.activeLow
            ? '这是低电平有效引脚（名称上方带横线），悬空在真实 TTL 中容易误触发，务必明确接高电平或开关！'
            : pd.clock
              ? '这是时钟输入脚，悬空会导致触发器收到随机干扰脉冲而乱翻！'
              : '';
          push(
            'FLOATING_INPUT',
            'warning',
            `输入引脚悬空：${comp.label}·${pd.num}脚（${pd.name}）`,
            `${pd.desc} 当前为${wc(comp.id, pd.num) === 0 ? '未接线' : '浮空电平 Z'}。${special}`,
            pd.activeLow
              ? `若希望该低有效功能不动作，用导线把 ${pd.num} 脚接到高电平（可通过开关置 1 或接上拉）；若作为正常输入使用，请接到对应开关。`
              : `用导线把 ${comp.label} 的 ${pd.num} 脚连接到对应的开关、时钟源或其他确定的信号源。`,
            [{ compId: comp.id, pinNum: pd.num }]
          );
        }
      }
    }
  }

  // 6. 触发器 PRE 与 CLR 同时拉低警告
  for (const comp of circuit.components) {
    const def = getComponentDef(comp.type);
    if (def.kind !== 'dff' || !componentPower[comp.id]?.powered) continue;
    for (const ff of def.flipFlops) {
      const pre = pinValues[pinKey(comp.id, ff.pre)];
      const clr = pinValues[pinKey(comp.id, ff.clr)];
      if (pre === '0' && clr === '0') {
        push(
          'DFF_BOTH_LOW',
          'warning',
          `${comp.label} 第 ${ff.index} 触发器 PRE̅ 与 CLR̅ 同时为低`,
          `数据手册规定 PRE̅ 与 CLR̅ 同时为低时 Q 和 Q̅ 会同时变成高电平（破坏互补关系），且两端同时释放回高电平后 Q 的最终状态不可预测（显示 X）。`,
          '正常工作请让 PRE̅ 和 CLR̅ 都保持高电平 1；要清零就把 CLR̅ 短暂拉低（PRE̅ 保持 1），要置位就把 PRE̅ 短暂拉低（CLR̅ 保持 1）。',
          [
            { compId: comp.id, pinNum: ff.pre },
            { compId: comp.id, pinNum: ff.clr }
          ]
        );
      }
    }
  }

  // 7. 组合环路
  if (loops.length > 0) {
    push(
      'COMB_LOOP',
      'error',
      `检测到 ${loops.length} 处组合逻辑反馈环`,
      `电路中存在不经过任何触发器/存储元件的输出回授到自身输入的闭环（共涉及 ${loops.flat().length} 个网络节点）。组合环在实物中会引发高频振荡、门电路发热或竞争冒险，在仿真中表现为不确定值 X。`,
      '检查是否把某级输出又接回了本级的输入（例如把非门输出接回自己的输入脚）。如果确实想做反馈记忆，请使用 74LS74 触发器的 Q̅→D 结构。',
      []
    );
  }

  if (!converged) {
    push(
      'NOT_CONVERGED',
      'error',
      '电路仿真未能在限定步数内稳定',
      '信号在网络间传播多轮后仍在变化，通常由组合反馈振荡或复杂环路竞争引起。',
      '优先查看并拆除组合反馈环路上的导线，或加入触发器隔离反馈。',
      []
    );
  }

  // 8. LED 未接信号提示
  for (const comp of circuit.components) {
    if (comp.type !== 'LED') continue;
    const netVal = pinValues[pinKey(comp.id, 1)];
    if (wc(comp.id, 1) === 0 || netVal === 'Z') {
      push(
        'LED_FLOATING',
        'info',
        `指示灯 ${comp.label} 尚未接入有效信号`,
        `指示灯输入端当前为浮空状态（未接线或所在网络无驱动源），因此不会正常显示高/低电平。`,
        `从某个芯片输出脚或开关 OUT 引一根导线到 ${comp.label} 的输入端子。`,
        [{ compId: comp.id, pinNum: 1 }]
      );
    }
  }

  const order = { error: 0, warning: 1, info: 2 };
  list.sort((a, b) => order[a.severity] - order[b.severity]);
  return list;
}

/** 计算指示灯是否点亮（signal 非 0/1 时返回 null 表示未知） */
export function computeLedLit(signal, activeLow = false) {
  if (signal !== '0' && signal !== '1') return null;
  return activeLow ? signal === '0' : signal === '1';
}

export function getSwitchVariables(circuit) {
  return circuit.components
    .filter((c) => c.type === 'INPUT')
    .slice()
    .sort((a, b) => naturalCompare(a.label, b.label) || a.id.localeCompare(b.id));
}

export function getIndicatorOutputs(circuit) {
  return circuit.components
    .filter((c) => c.type === 'LED')
    .slice()
    .sort((a, b) => {
      const ao = Number.isFinite(a.order) ? a.order : 10000;
      const bo = Number.isFinite(b.order) ? b.order : 10000;
      return ao - bo || a.x - b.x || a.y - b.y || naturalCompare(a.label, b.label);
    });
}

/**
 * 枚举输入开关组合生成真值表（输出列显示引脚逻辑电平，与数据手册一致；低亮 LED 的 0 代表点亮）
 */
export function generateTruthTable(circuit, options = {}) {
  const allVars = getSwitchVariables(circuit);
  let vars = allVars;
  if (Array.isArray(options.variableIds)) {
    const wanted = new Set(options.variableIds);
    vars = allVars.filter((v) => wanted.has(v.id));
    // 保持调用方给定顺序（若提供）
    if (options.keepOrder !== false) {
      vars = options.variableIds.map((id) => allVars.find((v) => v.id === id)).filter(Boolean);
    }
  }
  const outputs = getIndicatorOutputs(circuit);
  const maxCombinations = options.maxCombinations || 1024;
  const totalCombinations = 2 ** vars.length;
  const baseInfo = {
    variables: vars.map((v) => ({ id: v.id, label: v.label })),
    outputs: outputs.map((o) => ({ id: o.id, label: o.label, activeLow: Boolean(o.activeLow) })),
    totalCombinations
  };

  if (vars.length === 0) {
    return { ...baseInfo, rows: [], message: '画布上没有逻辑开关（INPUT），无法生成真值表。请先从左侧元件库添加逻辑开关并连接到输入。' };
  }
  if (totalCombinations > maxCombinations) {
    return { ...baseInfo, rows: [], message: `当前选择了 ${vars.length} 个输入变量，共 ${totalCombinations} 种组合，超过单次生成上限（${maxCombinations}）。请减少勾选的变量。` };
  }

  const rows = [];
  for (let mask = 0; mask < totalCombinations; mask++) {
    const combo = {};
    for (let i = 0; i < vars.length; i++) {
      const bit = (mask >> (vars.length - 1 - i)) & 1;
      combo[vars[i].id] = bit;
    }
    const overridden = {
      ...circuit,
      components: circuit.components.map((c) => (combo[c.id] !== undefined ? { ...c, value: combo[c.id] } : c))
    };
    const res = simulate(overridden, { simState: createSimState(), ttlPullUp: Boolean(options.ttlPullUp) });
    const outVals = {};
    const outLit = {};
    for (const o of outputs) {
      const sig = res.pinValues[pinKey(o.id, 1)] || 'Z';
      outVals[o.id] = sig;
      outLit[o.id] = computeLedLit(sig, o.activeLow);
    }
    rows.push({ combo, outputs: outVals, lit: outLit });
  }

  const hasDff = circuit.components.some((c) => getComponentDef(c.type).kind === 'dff');
  return {
    ...baseInfo,
    rows,
    message: hasDff
      ? '提示：当前电路包含触发器（时序元件），组合真值表只反映触发器保持当前初态时的组合映射，不能完整描述时序特性。请配合时钟单步或“时序功能自检”观察。'
      : null
  };
}

/**
 * 按实验模板进行自动化功能验收（支持组合真值表全量比对与时序脚本测试）
 */
export function verifyExperiment(circuit, experiment, options = {}) {
  if (!experiment || !experiment.verify) {
    return { passed: false, fatal: true, summary: '当前为自由搭建电路，未绑定实验验收标准。你仍可生成真值表或导出报告。' };
  }

  const simCheck = simulate(circuit, { simState: createSimState(), ttlPullUp: Boolean(options.ttlPullUp) });
  if (simCheck.summary.errors > 0) {
    const firstErr = simCheck.diagnostics.find((d) => d.severity === 'error');
    return {
      passed: false,
      fatal: true,
      summary: `电路存在 ${simCheck.summary.errors} 项电气错误，请先排除再进行功能验收。首要问题：${firstErr.title}`,
      firstError: firstErr
    };
  }

  if (experiment.verify.kind === 'truth') {
    const varIds = experiment.verify.variableIds || circuit.components.filter((c) => c.type === 'INPUT').map((c) => c.id);
    const compMap = new Map(circuit.components.map((c) => [c.id, c]));
    const missing = varIds.filter((id) => !compMap.has(id) || compMap.get(id).type !== 'INPUT');
    if (missing.length > 0) {
      return {
        passed: false,
        fatal: true,
        summary: '画布中缺少实验模板要求的输入开关（可能被删除或重建了）。建议点击“重新载入实验”后再自检，或在自定义电路上查看真值表。'
      };
    }

    const tt = generateTruthTable(circuit, { variableIds: varIds, maxCombinations: 4096, ttlPullUp: Boolean(options.ttlPullUp) });
    let passedRows = 0;
    const mismatches = [];
    for (let i = 0; i < tt.rows.length; i++) {
      const row = tt.rows[i];
      const expectedMap = experiment.verify.expected(row.combo, compMap);
      let rowOk = true;
      const detail = [];
      for (const [ledId, expVal] of Object.entries(expectedMap)) {
        const actVal = row.outputs[ledId];
        const expStr = String(expVal);
        if (actVal !== expStr) {
          rowOk = false;
          const led = compMap.get(ledId);
          detail.push(`${led ? led.label : ledId}：期望 ${expStr}，实测 ${actVal}`);
        }
      }
      if (rowOk) passedRows++;
      else if (mismatches.length < 40) {
        const inputDesc = tt.variables.map((v) => `${v.label}=${row.combo[v.id]}`).join(', ');
        mismatches.push({ row: i + 1, inputDesc, detail });
      }
    }

    const passed = passedRows === tt.rows.length;
    const extraVars = getSwitchVariables(circuit).filter((v) => !varIds.includes(v.id));
    return {
      kind: 'truth',
      passed,
      totalRows: tt.rows.length,
      passedRows,
      failedRows: tt.rows.length - passedRows,
      mismatches,
      extraInputsHeld: extraVars.map((v) => ({ label: v.label, value: v.value })),
      summary: passed
        ? `全部 ${tt.rows.length} 组输入组合的功能验收均通过，电路逻辑功能完全正确！`
        : `共测试 ${tt.rows.length} 组组合，通过 ${passedRows} 组，失败 ${tt.rows.length - passedRows} 组。请查看下方第一处不匹配明细定位接错的引脚。`
    };
  }

  if (experiment.verify.kind === 'sequence') {
    const compMap = new Map(circuit.components.map((c) => [c.id, c]));
    const simState = createSimState();
    let workCircuit = JSON.parse(JSON.stringify(circuit));
    const trace = [];
    let passedSteps = 0;

    for (let i = 0; i < experiment.verify.script.length; i++) {
      const step = experiment.verify.script[i];
      if (step.set) {
        workCircuit = {
          ...workCircuit,
          components: workCircuit.components.map((c) => {
            if (step.set[c.id] !== undefined) return { ...c, value: Number(step.set[c.id]) ? 1 : 0 };
            return c;
          })
        };
      }
      const res = simulate(workCircuit, { simState, ttlPullUp: false });
      const expect = step.expect || {};
      const actual = {};
      const fails = [];
      let ok = true;
      for (const [ledId, exp] of Object.entries(expect)) {
        const act = res.pinValues[pinKey(ledId, 1)] || 'Z';
        actual[ledId] = act;
        const label = compMap.get(ledId)?.label || ledId;
        if (act !== String(exp)) {
          ok = false;
          fails.push(`${label}：期望 ${exp}，实测 ${act}`);
        }
      }
      if (ok) passedSteps++;
      trace.push({ index: i + 1, note: step.note, set: step.set || {}, expect, actual, pass: ok, fails });
    }

    const passed = passedSteps === experiment.verify.script.length;
    return {
      kind: 'sequence',
      passed,
      totalSteps: trace.length,
      passedSteps,
      failedSteps: trace.length - passedSteps,
      trace,
      summary: passed
        ? `时序测试脚本全部 ${trace.length} 个步骤验证通过！触发器逻辑、异步控制与时钟响应均符合预期。`
        : `时序测试共 ${trace.length} 步，通过 ${passedSteps} 步，失败 ${trace.length - passedSteps} 步。请检查时钟、PRE̅/CLR̅ 电平或反馈连线。`
    };
  }

  return { passed: false, fatal: true, summary: '未知的验收类型' };
}

/** 实时运算观察窗数据：74LS283 十进制加法分解与 74LS138 当前选中通道 */
export function analyzeCircuitInsights(circuit, simResult) {
  const adders = [];
  const decoders = [];
  const bitVal = (v) => (v === '1' ? 1 : v === '0' ? 0 : null);
  const bitsToInt = (arr) => arr.reduce((acc, b, i) => (b === null ? acc : acc + b * 2 ** i), 0);
  const leds = circuit.components.filter((c) => c.type === 'LED');

  const labelHead = (led) => String(led.label || '').split(/[（(]/)[0].trim().toUpperCase().replace(/\s+/g, '');
  const findIndicator = (kind, bitIndex) => {
    const prefixes = kind === 'cout' ? ['C4', 'COUT', '进位'] : [`Σ${bitIndex + 1}`, `S${bitIndex + 1}`];
    const byLabel = leds.find((led) => prefixes.includes(labelHead(led)));
    if (byLabel) return byLabel;
    const idRe = kind === 'cout' ? /(?:led)?(?:c4|cout)$/i : new RegExp(`(?:led)?s${bitIndex + 1}$`, 'i');
    return leds.find((led) => idRe.test(led.id)) || null;
  };

  for (const comp of circuit.components) {
    const def = getComponentDef(comp.type);
    if (def.kind === 'adder') {
      const pv = (p) => simResult.pinValues[pinKey(comp.id, p)] || 'Z';
      const aBits = def.spec.a.map((p) => bitVal(pv(p)));
      const bBits = def.spec.b.map((p) => bitVal(pv(p)));
      const cin = bitVal(pv(def.spec.cin));
      // 若画布上有对应的 Σ1~Σ4 / C4 指示灯，优先读取指示灯实际收到的电平，
      // 这样“芯片算对了但灯线接错位/接错脚”也能被实时观察窗发现；未放置对应灯时回退到芯片引脚电平。
      const sBits = def.spec.sum.map((p, idx) => {
        const led = findIndicator('sum', idx);
        return bitVal(led ? (simResult.ledStates[led.id]?.signal || 'Z') : pv(p));
      });
      const coutLed = findIndicator('cout', 0);
      const cout = bitVal(coutLed ? (simResult.ledStates[coutLed.id]?.signal || 'Z') : pv(def.spec.cout));
      const known = [...aBits, ...bBits, cin, ...sBits, cout].every((x) => x !== null);
      const A = bitsToInt(aBits);
      const B = bitsToInt(bBits);
      const S = bitsToInt(sBits);
      adders.push({
        label: comp.label,
        known,
        A,
        B,
        cin,
        S,
        cout,
        measuredTotal: known ? (cout * 16 + S) : null,
        expectedTotal: known ? A + B + cin : null,
        match: known ? cout * 16 + S === A + B + cin : null,
        powered: simResult.componentPower[comp.id]?.powered
      });
    } else if (def.kind === 'decoder') {
      const pv = (p) => simResult.pinValues[pinKey(comp.id, p)] || 'Z';
      const a0 = bitVal(pv(1));
      const a1 = bitVal(pv(2));
      const a2 = bitVal(pv(3));
      const g1 = bitVal(pv(6));
      const g2a = bitVal(pv(4));
      const g2b = bitVal(pv(5));
      const enabled = g1 === 1 && g2a === 0 && g2b === 0;
      const selected = a0 !== null && a1 !== null && a2 !== null ? a0 + 2 * a1 + 4 * a2 : null;
      const activePins = Object.entries(def.spec.outputs)
        .filter(([, p]) => pv(p) === '0')
        .map(([k]) => Number(k));
      decoders.push({
        label: comp.label,
        address: selected !== null ? `A₂A₁A₀ = ${a2}${a1}${a0}（十进制 ${selected}）` : '地址含未知电平',
        enableText: `G1=${g1 ?? 'X'}，G2A=${g2a ?? 'X'}，G2B=${g2b ?? 'X'} → ${enabled ? '使能有效' : '未使能（输出保持全高）'}`,
        activeText: activePins.length ? `低电平选中通道：${activePins.map((i) => `Y${i}`).join('、')}` : '当前无低电平输出通道'
      });
    }
  }
  return { adders, decoders };
}
