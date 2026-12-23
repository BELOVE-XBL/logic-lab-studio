/**
 * 几何布局模块 —— 浏览器画布、SVG 导出与资产生成脚本共用同一套坐标计算。
 * comp.x / comp.y 表示元件锚点（中心）在世界坐标系中的位置。
 */

import { getComponentDef, getPinDef, getPinGroup, GATE_GROUP_COLORS } from './chips.js';

export const DIP_GEOMETRY = {
  pitch: 28,
  tipOffset: 106,
  bodyHalfWidth: 84
};

export function pinKey(compId, pinNum) {
  return `${compId}:${Number(pinNum)}`;
}

export function parsePinKey(key) {
  const idx = key.lastIndexOf(':');
  return { compId: key.slice(0, idx), pinNum: Number(key.slice(idx + 1)) };
}

export function getBodySize(comp) {
  if (comp.type === 'INPUT') return { w: 104, h: 64 };
  if (comp.type === 'CLOCK') return { w: 116, h: 68 };
  if (comp.type === 'VCC') return { w: 76, h: 48 };
  if (comp.type === 'GND') return { w: 76, h: 48 };
  if (comp.type === 'LED') return { w: 96, h: 48 };
  const def = getComponentDef(comp.type);
  const pinCount = def.pinCount || 14;
  return { w: 168, h: pinCount === 14 ? 212 : 240 };
}

/** 返回元件所有引脚的局部坐标（相对 comp.x, comp.y） */
export function getLocalPins(comp) {
  const t = comp.type;
  if (t === 'INPUT') {
    return comp.mirror
      ? [{ num: 1, x: -68, y: 0, stubX: -52, stubY: 0, side: 'left' }]
      : [{ num: 1, x: 68, y: 0, stubX: 52, stubY: 0, side: 'right' }];
  }
  if (t === 'CLOCK') {
    return comp.mirror
      ? [{ num: 1, x: -74, y: 0, stubX: -58, stubY: 0, side: 'left' }]
      : [{ num: 1, x: 74, y: 0, stubX: 58, stubY: 0, side: 'right' }];
  }
  if (t === 'VCC') {
    return [{ num: 1, x: 0, y: 40, stubX: 0, stubY: 14, side: 'bottom' }];
  }
  if (t === 'GND') {
    return [{ num: 1, x: 0, y: -40, stubX: 0, stubY: -12, side: 'top' }];
  }
  if (t === 'LED') {
    return comp.mirror
      ? [{ num: 1, x: 64, y: 0, stubX: 38, stubY: 0, side: 'right' }]
      : [{ num: 1, x: -64, y: 0, stubX: -38, stubY: 0, side: 'left' }];
  }

  const def = getComponentDef(t);
  const half = def.pinCount / 2;
  const { pitch, tipOffset, bodyHalfWidth } = DIP_GEOMETRY;
  const startY = -((half - 1) * pitch) / 2;
  const result = [];

  for (let i = 0; i < half; i++) {
    result.push({
      num: i + 1,
      x: -tipOffset,
      y: startY + i * pitch,
      stubX: -bodyHalfWidth,
      stubY: startY + i * pitch,
      side: 'left'
    });
  }
  for (let i = 0; i < half; i++) {
    result.push({
      num: def.pinCount - i,
      x: tipOffset,
      y: startY + i * pitch,
      stubX: bodyHalfWidth,
      stubY: startY + i * pitch,
      side: 'right'
    });
  }
  return result;
}

/** 返回引脚的世界坐标位置与方向信息 */
export function getPinPosition(comp, pinNum) {
  const local = getLocalPins(comp).find((p) => p.num === Number(pinNum));
  if (!local) return null;
  const pinDef = getPinDef(comp.type, pinNum);
  const group = getPinGroup(comp.type, pinNum);
  return {
    ...local,
    x: comp.x + local.x,
    y: comp.y + local.y,
    stubWorldX: comp.x + local.stubX,
    stubWorldY: comp.y + local.stubY,
    name: pinDef ? pinDef.name : String(pinNum),
    role: pinDef ? pinDef.role : 'input',
    activeLow: Boolean(pinDef && pinDef.activeLow),
    groupColor: group ? GATE_GROUP_COLORS[(group - 1) % GATE_GROUP_COLORS.length] : null
  };
}

export function getComponentBounds(comp) {
  if (comp.type === 'INPUT') return { x: comp.x - 76, y: comp.y - 42, w: 152, h: 84 };
  if (comp.type === 'CLOCK') return { x: comp.x - 82, y: comp.y - 44, w: 164, h: 88 };
  if (comp.type === 'VCC') return { x: comp.x - 42, y: comp.y - 30, w: 84, h: 82 };
  if (comp.type === 'GND') return { x: comp.x - 42, y: comp.y - 54, w: 84, h: 88 };
  if (comp.type === 'LED') return comp.mirror
    ? { x: comp.x - 98, y: comp.y - 34, w: 172, h: 68 }
    : { x: comp.x - 74, y: comp.y - 34, w: 172, h: 68 };
  const { h } = getBodySize(comp);
  return { x: comp.x - 118, y: comp.y - h / 2 - 34, w: 236, h: h + 68 };
}

const NORMALS = {
  left: [-1, 0],
  right: [1, 0],
  top: [0, -1],
  bottom: [0, 1]
};

/**
 * 收集电路中需要避让的元件本体矩形（不含引脚外伸部分），供自动绕障布线使用。
 */
export function getRoutingObstacles(circuit, margin = 10) {
  const boxes = [];
  for (const comp of circuit.components) {
    const { w, h } = getBodySize(comp);
    if (comp.type === 'VCC') {
      // 电源圆圈与标签区域（底部引脚在 y+40，留出接线空间）
      boxes.push({ x: comp.x - 22 - margin, y: comp.y - 36 - margin, w: 44 + margin * 2, h: 48 + margin * 2 });
    } else if (comp.type === 'GND') {
      // 接地三横线与文字区域（顶部引脚在 y-40，留出接线空间）
      boxes.push({ x: comp.x - 22 - margin, y: comp.y - 14 - margin, w: 44 + margin * 2, h: 44 + margin * 2 });
    } else if (comp.type === 'LED') {
      const cx = comp.mirror ? comp.x + 20 : comp.x - 20;
      boxes.push({ x: cx - 20 - margin, y: comp.y - 22 - margin, w: 40 + margin * 2, h: 44 + margin * 2 });
    } else {
      const isIc = comp.type.startsWith('74');
      // IC 顶部预留 30px 型号说明文字走廊，防止自动走线横穿芯片副标题
      const padTop = isIc ? 30 : 0;
      const bw = w;
      const bh = h;
      boxes.push({
        x: comp.x - bw / 2 - margin,
        y: comp.y - bh / 2 - padTop - margin,
        w: bw + margin * 2,
        h: bh + padTop + margin * 2
      });
    }
  }
  return boxes;
}

function pointInRect(x, y, r) {
  return x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
}

function segmentHitsRect(a, b, r) {
  // 支持水平/垂直线段精确判断与斜线段采样判断
  if (Math.abs(a.x - b.x) < 0.01 || Math.abs(a.y - b.y) < 0.01) {
    if (a.y === b.y || Math.abs(a.y - b.y) < 0.01) {
      const y = a.y;
      if (y <= r.y || y >= r.y + r.h) return false;
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      return maxX > r.x && minX < r.x + r.w;
    }
    const x = a.x;
    if (x <= r.x || x >= r.x + r.w) return false;
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    return maxY > r.y && minY < r.y + r.h;
  }
  for (let i = 1; i < 16; i++) {
    const t = i / 16;
    if (pointInRect(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, r)) return true;
  }
  return false;
}

function bezierPoint(p1, c1, c2, p2, t) {
  const u = 1 - t;
  return {
    x: u * u * u * p1.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p2.x,
    y: u * u * u * p1.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p2.y
  };
}

function makeBezierCandidate(p1, p2) {
  const n1 = NORMALS[p1.side] || [1, 0];
  const n2 = NORMALS[p2.side] || [-1, 0];
  const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const handle = Math.max(34, Math.min(130, dist * 0.42));
  return {
    c1: { x: p1.x + n1[0] * handle, y: p1.y + n1[1] * handle },
    c2: { x: p2.x + n2[0] * handle, y: p2.y + n2[1] * handle }
  };
}

function roundedPolylinePath(pts) {
  const clean = [];
  for (const p of pts) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(prev.x - p.x, prev.y - p.y) > 0.5) clean.push({ x: p.x, y: p.y });
  }
  // 去除共线冗余点
  for (let i = clean.length - 2; i > 0; i--) {
    const a = clean[i - 1];
    const b = clean[i];
    const c = clean[i + 1];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 0.01) clean.splice(i, 1);
  }
  if (clean.length < 2) return '';
  let d = `M ${round1(clean[0].x)} ${round1(clean[0].y)}`;
  for (let i = 1; i < clean.length - 1; i++) {
    const prev = clean[i - 1];
    const cur = clean[i];
    const next = clean[i + 1];
    const d1 = Math.hypot(cur.x - prev.x, cur.y - prev.y) || 1;
    const d2 = Math.hypot(next.x - cur.x, next.y - cur.y) || 1;
    const r = Math.min(10, d1 * 0.45, d2 * 0.45);
    const ax = cur.x - ((cur.x - prev.x) / d1) * r;
    const ay = cur.y - ((cur.y - prev.y) / d1) * r;
    const bx = cur.x + ((next.x - cur.x) / d2) * r;
    const by = cur.y + ((next.y - cur.y) / d2) * r;
    d += ` L ${round1(ax)} ${round1(ay)} Q ${round1(cur.x)} ${round1(cur.y)} ${round1(bx)} ${round1(by)}`;
  }
  const last = clean[clean.length - 1];
  d += ` L ${round1(last.x)} ${round1(last.y)}`;
  return d;
}

/**
 * 自动绕障布线：默认优先使用平滑贝塞尔曲线；若曲线穿过芯片/开关本体，
 * 则自动从候选曼哈顿折线中选出“零穿体、路径短、拐弯少”的最优圆角走线。
 */
export function buildWirePath(p1, p2, obstacles = []) {
  const { c1, c2 } = makeBezierCandidate(p1, p2);
  let curveHits = 0;
  let prevPt = p1;
  for (let i = 1; i <= 28; i++) {
    const pt = bezierPoint(p1, c1, c2, p2, i / 28);
    for (const r of obstacles) {
      if (segmentHitsRect(prevPt, pt, r)) curveHits++;
    }
    prevPt = pt;
  }

  if (curveHits === 0) {
    return `M ${round1(p1.x)} ${round1(p1.y)} C ${round1(c1.x)} ${round1(c1.y)}, ${round1(c2.x)} ${round1(c2.y)}, ${round1(p2.x)} ${round1(p2.y)}`;
  }

  const n1 = NORMALS[p1.side] || [1, 0];
  const n2 = NORMALS[p2.side] || [-1, 0];
  const stub = 26;
  const b = { x: p1.x + n1[0] * stub, y: p1.y + n1[1] * stub };
  const c = { x: p2.x + n2[0] * stub, y: p2.y + n2[1] * stub };

  const midX = (b.x + c.x) / 2;
  const midY = (b.y + c.y) / 2;
  const xCandidates = new Set([
    midX, b.x, c.x,
    Math.min(b.x, c.x) - 36, Math.max(b.x, c.x) + 36,
    Math.min(b.x, c.x) - 64, Math.max(b.x, c.x) + 64
  ]);
  const yCandidates = new Set([
    midY, b.y, c.y,
    Math.min(b.y, c.y) - 36, Math.max(b.y, c.y) + 36,
    Math.min(b.y, c.y) - 64, Math.max(b.y, c.y) + 64
  ]);
  for (const o of obstacles) {
    xCandidates.add(o.x - 16);
    xCandidates.add(o.x + o.w + 16);
    yCandidates.add(o.y - 16);
    yCandidates.add(o.y + o.h + 16);
  }

  const candidates = [];
  // 单折点
  candidates.push([b, { x: c.x, y: b.y }, c], [b, { x: b.x, y: c.y }, c]);
  // H-V-H 两折点
  for (const x of xCandidates) {
    if (Math.abs(x - Math.min(b.x, c.x)) > 700 || Math.abs(x - Math.max(b.x, c.x)) > 700) continue;
    candidates.push([b, { x, y: b.y }, { x, y: c.y }, c]);
  }
  // V-H-V 两折点
  for (const y of yCandidates) {
    if (Math.abs(y - Math.min(b.y, c.y)) > 700 || Math.abs(y - Math.max(b.y, c.y)) > 700) continue;
    candidates.push([b, { x: b.x, y }, { x: c.x, y }, c]);
  }

  let best = null;
  let bestScore = Infinity;
  for (const mids of candidates) {
    const pts = [p1, b, ...mids, c, p2];
    let score = 0;
    let hits = 0;
    let bends = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const z = pts[i + 1];
      const len = Math.hypot(z.x - a.x, z.y - a.y);
      score += len;
      if (len > 0.5 && i > 0) bends++;
      for (const r of obstacles) {
        if (segmentHitsRect(a, z, r)) hits++;
      }
    }
    score += hits * 100000 + bends * 16;
    if (score < bestScore) {
      bestScore = score;
      best = pts;
    }
  }

  return roundedPolylinePath(best || [p1, p2]);
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
export function naturalCompare(a, b) {
  return collator.compare(String(a), String(b));
}
