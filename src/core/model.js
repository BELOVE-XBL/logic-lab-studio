/**
 * 电路数据模型与纯函数编辑操作
 * 所有函数都不会修改传入的 circuit，而是返回新的 circuit 对象，方便撤销/重做。
 */

import { getComponentDef, getPinDef } from './chips.js';
import { getComponentBounds, naturalCompare } from './geometry.js';

let uidCounter = 0;

export function uid(prefix = 'n') {
  uidCounter = (uidCounter + 1) % 1000000;
  return `${prefix}_${Date.now().toString(36).slice(-5)}_${uidCounter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export function createEmptyCircuit(title = '我的数字电路') {
  return {
    version: 1,
    title,
    experimentId: null,
    components: [],
    wires: []
  };
}

export function defaultComponentProps(type) {
  switch (type) {
    case 'INPUT':
      return { value: 0 };
    case 'CLOCK':
      return { value: 0, frequency: 2 };
    case 'LED':
      return { activeLow: false };
    default:
      return {};
  }
}

export function createComponent(type, x, y, overrides = {}) {
  const def = getComponentDef(type);
  const base = {
    id: overrides.id || uid(type.toLowerCase().replace(/[^a-z0-9]/g, '')),
    type,
    x: Math.round(x),
    y: Math.round(y),
    label: overrides.label || defaultLabelFor(type),
    ...defaultComponentProps(type)
  };
  const merged = { ...base, ...overrides };
  if (def.category === 'ic') merged.label = overrides.label || defaultLabelFor(type);
  return merged;
}

function defaultLabelFor(type) {
  if (type === 'VCC') return '+5V';
  if (type === 'GND') return 'GND';
  if (type === 'CLOCK') return 'CLK';
  if (type === 'LED') return 'LED';
  if (type === 'INPUT') return 'S';
  return type;
}

/** 在避开现有元件重叠的位置寻找下一个放置点 */
export function findFreeSpot(circuit, width = 220, height = 240, origin = { x: 420, y: 320 }) {
  const candidates = [];
  for (let ring = 0; ring < 7; ring++) {
    const offsets = ring === 0 ? [[0, 0]] : [];
    for (let k = -ring; k <= ring; k++) {
      if (ring > 0) {
        offsets.push([k, -ring], [k, ring], [-ring, k], [ring, k]);
      }
    }
    for (const [ox, oy] of offsets) {
      candidates.push({ x: origin.x + ox * 230, y: origin.y + oy * 250 });
    }
  }
  for (const c of candidates) {
    const box = { x: c.x - width / 2, y: c.y - height / 2, w: width, h: height };
    const overlap = circuit.components.some((existing) => rectsOverlap(box, getComponentBounds(existing), 24));
    if (!overlap && c.x > 40 && c.y > 40) return c;
  }
  return { x: origin.x + circuit.components.length * 40, y: origin.y + circuit.components.length * 40 };
}

function rectsOverlap(a, b, pad = 0) {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

export function cloneCircuit(circuit) {
  return JSON.parse(JSON.stringify(circuit));
}

export function addComponent(circuit, comp) {
  const id = comp.id || uid('c');
  if (circuit.components.some((c) => c.id === id)) {
    return addComponent(circuit, { ...comp, id: uid('c') });
  }
  const normalized = { ...defaultComponentProps(comp.type), ...comp, id };
  return {
    ...circuit,
    components: [...circuit.components, normalized]
  };
}

export function updateComponent(circuit, id, patch) {
  return {
    ...circuit,
    components: circuit.components.map((c) => (c.id === id ? { ...c, ...patch } : c))
  };
}

export function removeComponent(circuit, id) {
  return {
    ...circuit,
    components: circuit.components.filter((c) => c.id !== id),
    wires: circuit.wires.filter((w) => w.from.comp !== id && w.to.comp !== id)
  };
}

/** 端点是否指向同一个物理引脚（与方向无关） */
export function sameEndpoint(a, b) {
  return a && b && a.comp === b.comp && Number(a.pin) === Number(b.pin);
}

/** 判断两个无序端点是否构成同一条物理连接 */
export function sameConnection(w1, w2) {
  const a1 = { comp: w1.from.comp, pin: Number(w1.from.pin) };
  const b1 = { comp: w1.to.comp, pin: Number(w1.to.pin) };
  const a2 = { comp: w2.from.comp, pin: Number(w2.from.pin) };
  const b2 = { comp: w2.to.comp, pin: Number(w2.to.pin) };
  return (sameEndpoint(a1, a2) && sameEndpoint(b1, b2)) || (sameEndpoint(a1, b2) && sameEndpoint(b1, a2));
}

/**
 * 添加导线。物理上允许把任意两个引脚连起来（接错也由 ERC 诊断器指出，便于学习排错），
 * 但会拒绝：不存在的元件/引脚、同一引脚自连、完全重复的导线。
 */
export function addWire(circuit, from, to, extra = {}) {
  if (!from || !to) return { circuit, added: false, reason: '缺少端点' };
  const f = { comp: from.comp, pin: Number(from.pin) };
  const t = { comp: to.comp, pin: Number(to.pin) };
  const compMap = new Map(circuit.components.map((c) => [c.id, c]));

  if (!compMap.has(f.comp) || !compMap.has(t.comp)) {
    return { circuit, added: false, reason: '导线端点对应的元件不存在' };
  }
  if (!getPinDef(compMap.get(f.comp), f.pin) || !getPinDef(compMap.get(t.comp), t.pin)) {
    return { circuit, added: false, reason: '引脚编号不存在' };
  }
  if (sameEndpoint(f, t)) {
    return { circuit, added: false, reason: '不能把引脚连到它自己，请点击另一个引脚' };
  }
  const candidate = { id: extra.id || uid('w'), from: f, to: t };
  if (circuit.wires.some((w) => sameConnection(w, candidate))) {
    return { circuit, added: false, reason: '这两个引脚之间已经有导线了', duplicate: true };
  }
  return {
    circuit: { ...circuit, wires: [...circuit.wires, candidate] },
    added: true,
    wire: candidate
  };
}

export function removeWire(circuit, wireId) {
  return { ...circuit, wires: circuit.wires.filter((w) => w.id !== wireId) };
}

export function disconnectPin(circuit, compId, pinNum) {
  return {
    ...circuit,
    wires: circuit.wires.filter(
      (w) =>
        !(w.from.comp === compId && Number(w.from.pin) === Number(pinNum)) &&
        !(w.to.comp === compId && Number(w.to.pin) === Number(pinNum))
    )
  };
}

export function disconnectComponent(circuit, compId) {
  return {
    ...circuit,
    wires: circuit.wires.filter((w) => w.from.comp !== compId && w.to.comp !== compId)
  };
}

/** 判断预设中的某一条目标连接是否已经出现在当前电路中 */
export function isConnectionPresent(circuit, targetPair) {
  const [a, b] = targetPair;
  const target = { from: { comp: a[0], pin: a[1] }, to: { comp: b[0], pin: b[1] } };
  return circuit.wires.some((w) => sameConnection(w, target));
}

/** 深拷贝电路并校验结构完整性（用于导入 JSON 工程文件） */
export function sanitizeCircuit(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('文件内容不是有效的电路工程');
  if (!Array.isArray(raw.components) || !Array.isArray(raw.wires)) {
    throw new Error('工程文件缺少 components 或 wires 数组');
  }
  let circuit = createEmptyCircuit(String(raw.title || '导入的电路').slice(0, 80));
  circuit.experimentId = typeof raw.experimentId === 'string' ? raw.experimentId : null;
  const seenIds = new Set();

  for (const item of raw.components.slice(0, 200)) {
    if (!item || typeof item.type !== 'string') continue;
    try {
      getComponentDef(item.type);
    } catch {
      continue; // 跳过未知元件类型，避免整个工程无法打开
    }
    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : uid('imp');
    if (seenIds.has(id)) id = uid('imp');
    seenIds.add(id);
    const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
    const comp = {
      id,
      type: item.type,
      x: Math.round(Math.max(-2000, Math.min(6000, num(item.x, 300)))),
      y: Math.round(Math.max(-2000, Math.min(6000, num(item.y, 300)))),
      label: String(item.label ?? item.type).slice(0, 24),
      mirror: Boolean(item.mirror)
    };
    if (Number.isFinite(Number(item.order))) comp.order = Number(item.order);
    if (item.type === 'INPUT') comp.value = Number(item.value) === 1 ? 1 : 0;
    if (item.type === 'CLOCK') {
      comp.value = Number(item.value) === 1 ? 1 : 0;
      comp.frequency = Math.max(0.5, Math.min(20, num(item.frequency, 2)));
    }
    if (item.type === 'LED') comp.activeLow = Boolean(item.activeLow);
    circuit.components.push(comp);
  }

  for (const w of raw.wires.slice(0, 1500)) {
    if (!w || !w.from || !w.to) continue;
    const res = addWire(circuit, { comp: String(w.from.comp), pin: Number(w.from.pin) }, { comp: String(w.to.comp), pin: Number(w.to.pin) });
    if (res.added) circuit = res.circuit;
  }
  return circuit;
}

/** 生成物料清单（BOM）：统计每种芯片/模块的数量与说明 */
export function buildBillOfMaterials(circuit) {
  const counts = new Map();
  for (const c of circuit.components) {
    if (!counts.has(c.type)) counts.set(c.type, []);
    counts.get(c.type).push(c.label);
  }
  const rows = [];
  for (const [type, labels] of counts.entries()) {
    const def = getComponentDef(type);
    rows.push({
      type,
      name: def.name,
      title: def.title,
      package: def.package,
      count: labels.length,
      labels: labels.slice().sort(naturalCompare).join('、')
    });
  }
  const order = { ic: 0, power: 1, primitive: 2 };
  rows.sort((a, b) => (order[a.type.startsWith('74') ? 'ic' : a.type === 'VCC' || a.type === 'GND' ? 'power' : 'primitive'] - order[b.type.startsWith('74') ? 'ic' : b.type === 'VCC' || b.type === 'GND' ? 'power' : 'primitive']) || naturalCompare(a.name, b.name));
  return rows;
}
