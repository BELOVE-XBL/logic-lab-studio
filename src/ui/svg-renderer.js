/**
 * 纯字符串 SVG 渲染器（零 DOM 依赖）
 * 浏览器实时画布、SVG 文件导出、Node 配图生成脚本共用同一个渲染函数，保证所见即所得。
 */

import { getComponentDef, getPinDef, getPinGroup, GATE_GROUP_COLORS } from '../core/chips.js';
import {
  DIP_GEOMETRY,
  getLocalPins,
  getPinPosition,
  getComponentBounds,
  getBodySize,
  getRoutingObstacles,
  buildWirePath,
  pinKey
} from '../core/geometry.js';

const PALETTE = {
  bg: '#0b1426',
  gridDot: '#1c2c48',
  panel: '#111c33',
  chipBody: '#1d2a44',
  chipStroke: '#475569',
  chipInner: '#152036',
  textMain: '#e2e8f0',
  textMuted: '#94a3b8',
  accent: '#22d3ee',
  high: '#f43f5e',
  low: '#38bdf8',
  float: '#64748b',
  unknown: '#f59e0b'
};

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function signalColor(sig) {
  switch (sig) {
    case '1': return PALETTE.high;
    case '0': return PALETTE.low;
    case 'X': return PALETTE.unknown;
    default: return PALETTE.float;
  }
}

export function signalShort(sig) {
  return { '1': 'H (1)', '0': 'L (0)', Z: 'Z (浮空)', X: 'X (不定)' }[sig] || sig;
}

function localBounds(comp) {
  return getComponentBounds({ ...comp, x: 0, y: 0 });
}

function truncateLabel(text, maxChars = 9) {
  const s = String(text ?? '');
  return s.length > maxChars ? `${s.slice(0, maxChars - 1)}…` : s;
}

function renderPinStubAndLabel(comp, localPin, pinSignals) {
  const def = getComponentDef(comp.type);
  const pd = def.pins.find((p) => p.num === localPin.num);
  if (!pd) return '';
  const pinSig = pinSignals ? pinSignals[pinKey(comp.id, pd.num)] : null;
  const strokeCol = pinSig ? signalColor(pinSig) : '#94a3b8';
  const group = getPinGroup(comp.type, pd.num);
  const groupCol = group ? GATE_GROUP_COLORS[(group - 1) % GATE_GROUP_COLORS.length] : null;

  if (comp.type === 'VCC' || comp.type === 'GND') {
    // 电源/接地符号只画短连接线，文字单独画
    return `<line x1="${localPin.stubX}" y1="${localPin.stubY}" x2="${localPin.x}" y2="${localPin.y}" stroke="${strokeCol}" stroke-width="3" stroke-linecap="round" pointer-events="none"/>`;
  }

  if (comp.type === 'INPUT' || comp.type === 'CLOCK' || comp.type === 'LED') {
    const sigText = pinSig ? `<text x="${localPin.x}" y="${localPin.y - 12}" text-anchor="middle" font-size="9" font-family="monospace" fill="#cbd5e1" pointer-events="none">${escapeXml(pinSig)}</text>` : '';
    return `<line x1="${localPin.stubX}" y1="${localPin.stubY}" x2="${localPin.x}" y2="${localPin.y}" stroke="${strokeCol}" stroke-width="3.5" stroke-linecap="round" pointer-events="none"/>${sigText}`;
  }

  // DIP 芯片引脚：外伸引脚线 + 脚号 + 内部信号名 + 同门同色圆点
  const isLeft = localPin.side === 'left';
  const halfBody = DIP_GEOMETRY.bodyHalfWidth;
  const nameX = isLeft ? -halfBody + 14 : halfBody - 14;
  const dotX = isLeft ? -halfBody + 5 : halfBody - 5;
  const anchor = isLeft ? 'start' : 'end';
  const nameColor = pd.role === 'vcc' ? '#f87171' : pd.role === 'gnd' ? '#60a5fa' : pd.role === 'nc' ? '#64748b' : PALETTE.textMain;
  const numX = localPin.x + (isLeft ? 5 : -5);
  const overW = Math.min(36, String(pd.name).length * 6.8 + 2);
  const overX = isLeft ? nameX : nameX - overW;
  const overline = pd.activeLow ? `<line x1="${overX}" y1="${localPin.y - 10.5}" x2="${overX + overW}" y2="${localPin.y - 10.5}" stroke="${nameColor}" stroke-width="1.1" pointer-events="none"/>` : '';

  return `
    <g class="dip-pin-visual">
      <line x1="${localPin.stubX}" y1="${localPin.stubY}" x2="${localPin.x}" y2="${localPin.y}" stroke="${strokeCol}" stroke-width="3.2" stroke-linecap="round" pointer-events="none"/>
      <text x="${numX}" y="${localPin.y - 9}" text-anchor="middle" font-size="9.5" font-family="Consolas,monospace" fill="#93c5fd" font-weight="600" pointer-events="none">${pd.num}</text>
      ${groupCol ? `<circle cx="${dotX}" cy="${localPin.y}" r="3" fill="${groupCol}" pointer-events="none"/>` : ''}
      <text x="${nameX}" y="${localPin.y + 4}" text-anchor="${anchor}" font-size="11.5" font-weight="${pd.role === 'vcc' || pd.role === 'gnd' ? '700' : '600'}" fill="${nameColor}" font-family="Consolas,'Microsoft YaHei',monospace" pointer-events="none">${escapeXml(pd.name)}</text>
      ${overline}
    </g>`;
}

function renderCompBody(comp, ledInfo) {
  const t = comp.type;
  const selectedStroke = PALETTE.accent;
  const commonAttrs = 'pointer-events="none"';

  if (t === 'INPUT') {
    const val = Number(comp.value) ? 1 : 0;
    const knobX = val ? (comp.mirror ? -24 : 4) : (comp.mirror ? 2 : -24);
    const trackX = comp.mirror ? 12 : -26;
    const dirPoints = comp.mirror ? '-62,0 -56,-4 -56,4' : '62,0 56,-4 56,4';
    return `
      <rect x="-52" y="-32" width="104" height="64" rx="12" fill="#16233c" stroke="#3b4f73" stroke-width="1.5" ${commonAttrs}/>
      <text x="0" y="-13" text-anchor="middle" font-size="11.5" font-weight="700" fill="#dbeafe" ${commonAttrs}>${escapeXml(truncateLabel(comp.label, 9))}</text>
      <rect x="${trackX}" y="-5" width="38" height="24" rx="6" fill="#0a1222" stroke="#334155" ${commonAttrs}/>
      <rect x="${knobX}" y="-3" width="20" height="20" rx="5" fill="${val ? PALETTE.high : PALETTE.low}" ${commonAttrs}/>
      <text x="${comp.mirror ? -24 : 26}" y="12" text-anchor="middle" font-size="14" font-weight="800" fill="${val ? PALETTE.high : PALETTE.low}" font-family="Consolas,monospace" ${commonAttrs}>${val}</text>
      <polygon points="${dirPoints}" fill="${val ? PALETTE.high : PALETTE.low}" ${commonAttrs}/>`;
  }

  if (t === 'CLOCK') {
    return `
      <rect x="-58" y="-34" width="116" height="68" rx="12" fill="#16233c" stroke="#3b4f73" stroke-width="1.5" ${commonAttrs}/>
      <text x="0" y="-14" text-anchor="middle" font-size="12" font-weight="700" fill="#dbeafe" ${commonAttrs}>${escapeXml(truncateLabel(comp.label, 8))}</text>
      <polyline points="-40,6 -32,6 -32,-6 -22,-6 -22,6 -12,6 -12,-6 -2,-6 -2,6 8,6 8,-6 18,-6 18,6 28,6" fill="none" stroke="${comp.value ? PALETTE.high : PALETTE.low}" stroke-width="2" ${commonAttrs}/>
      <text x="0" y="24" text-anchor="middle" font-size="9.5" fill="#94a3b8" ${commonAttrs}>${comp.frequency || 2} Hz · 点击翻转</text>`;
  }

  if (t === 'VCC') {
    return `
      <circle cx="0" cy="-6" r="14" fill="#3f1522" stroke="#f43f5e" stroke-width="2" ${commonAttrs}/>
      <text x="0" y="-1" text-anchor="middle" font-size="15" font-weight="800" fill="#fda4af" ${commonAttrs}>+</text>
      <text x="0" y="-25" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fb7185" ${commonAttrs}>${escapeXml(comp.label || '+5V')}</text>`;
  }

  if (t === 'GND') {
    return `
      <line x1="-19" y1="-12" x2="19" y2="-12" stroke="#38bdf8" stroke-width="3.5" stroke-linecap="round" ${commonAttrs}/>
      <line x1="-12" y1="-4" x2="12" y2="-4" stroke="#38bdf8" stroke-width="3" stroke-linecap="round" ${commonAttrs}/>
      <line x1="-5" y1="4" x2="5" y2="4" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round" ${commonAttrs}/>
      <text x="0" y="24" text-anchor="middle" font-size="11" font-weight="700" fill="#60a5fa" ${commonAttrs}>GND</text>`;
  }

  if (t === 'LED') {
    const cx = comp.mirror ? 20 : -20;
    const labelX = comp.mirror ? -8 : 8;
    const anchor = comp.mirror ? 'end' : 'start';
    const sig = ledInfo ? ledInfo.signal : 'Z';
    const lit = ledInfo ? ledInfo.lit : false;
    const fill = lit === true ? '#fb4d6d' : lit === false ? '#26334d' : '#78350f';
    const stroke = lit === null ? PALETTE.unknown : lit ? '#fda4af' : '#475569';
    const halo = lit === true ? `<circle cx="${cx}" cy="0" r="25" fill="#f43f5e" opacity="0.22" ${commonAttrs}/>` : '';
    const qmark = lit === null ? `<text x="${cx}" y="5" text-anchor="middle" font-size="14" font-weight="800" fill="#fbbf24" ${commonAttrs}>?</text>` : '';
    const activeBadge = comp.activeLow ? `<text x="${labelX}" y="27" text-anchor="${anchor}" font-size="9" font-weight="700" fill="#34d399" ${commonAttrs}>低电平点亮</text>` : '';
    return `
      ${halo}
      <circle cx="${cx}" cy="0" r="17" fill="${fill}" stroke="${stroke}" stroke-width="2" ${comp.activeLow ? 'stroke-dasharray="none"' : ''} ${commonAttrs}/>
      ${qmark}
      <text x="${labelX}" y="-2" text-anchor="${anchor}" font-size="12" font-weight="700" fill="#e2e8f0" ${commonAttrs}>${escapeXml(truncateLabel(comp.label, 10))}</text>
      <text x="${labelX}" y="13" text-anchor="${anchor}" font-size="10" font-family="Consolas,monospace" fill="${signalColor(sig)}" font-weight="700" ${commonAttrs}>引脚 ${signalShort(sig)}</text>
      ${activeBadge}`;
  }

  // DIP 芯片本体
  const def = getComponentDef(t);
  const body = getBodySize(comp);
  const halfW = DIP_GEOMETRY.bodyHalfWidth;
  const top = -body.h / 2;
  const IC_SHORT_SUBTITLE = {
    '74LS00': '四 2 输入与非门',
    '74LS04': '六反相器',
    '74LS08': '四 2 输入与门',
    '74LS32': '四 2 输入或门',
    '74LS86': '四 2 输入异或门',
    '74LS20': '双 4 输入与非门',
    '74LS138': '3-8 线译码器',
    '74LS283': '4 位超前进位加法器',
    '74LS74': '双 D 触发器'
  };
  const shortSubtitle = IC_SHORT_SUBTITLE[t] || def.title;
  const modelFontSize = def.name.length >= 7 ? '14.5' : '16';
  return `
    <rect x="${-halfW}" y="${top}" width="${halfW * 2}" height="${body.h}" rx="9" fill="${PALETTE.chipBody}" stroke="${PALETTE.chipStroke}" stroke-width="2" ${commonAttrs}/>
    <rect x="${-halfW + 6}" y="${top + 6}" width="${halfW * 2 - 12}" height="${body.h - 12}" rx="6" fill="none" stroke="#2d3d5e" stroke-width="1" ${commonAttrs}/>
    <circle cx="0" cy="${top}" r="10" fill="${PALETTE.bg}" stroke="${PALETTE.chipStroke}" stroke-width="1.5" ${commonAttrs}/>
    <circle cx="${-halfW + 13}" cy="${top + 14}" r="2.8" fill="#64748b" ${commonAttrs}/>
    <text x="0" y="${top - 17}" text-anchor="middle" font-size="11" fill="#94a3b8" paint-order="stroke" stroke="#0b1426" stroke-width="4" ${commonAttrs}>${escapeXml(shortSubtitle)}</text>
    <text x="0" y="-5" text-anchor="middle" font-size="${modelFontSize}" font-weight="800" fill="#f8fafc" font-family="Consolas,monospace" letter-spacing="0.2" ${commonAttrs}>${escapeXml(def.name)}</text>
    <rect x="-25" y="8" width="50" height="21" rx="10.5" fill="#0e7490" fill-opacity="0.22" stroke="#22d3ee" stroke-width="1" stroke-opacity="0.55" ${commonAttrs}/>
    <text x="0" y="23" text-anchor="middle" font-size="11.5" font-weight="700" fill="#67e8f9" ${commonAttrs}>${escapeXml(comp.label)}</text>`;
}

function isPowerWire(circuit, wire) {
  const a = circuit.components.find((c) => c.id === wire.from.comp);
  const b = circuit.components.find((c) => c.id === wire.to.comp);
  const aPd = a && getPinDef(a, wire.from.pin);
  const bPd = b && getPinDef(b, wire.to.pin);
  const aP = a && (a.type === 'VCC' || a.type === 'GND' || aPd?.role === 'vcc' || aPd?.role === 'gnd');
  const bP = b && (b.type === 'VCC' || b.type === 'GND' || bPd?.role === 'vcc' || bPd?.role === 'gnd');
  return Boolean(aP || bP);
}

function renderSceneBody(circuit, simResult, options) {
  const obstacles = getRoutingObstacles(circuit, 8);
  const compById = new Map(circuit.components.map((c) => [c.id, c]));
  const selectedCompId = options.selectedCompId || null;
  const selectedWireId = options.selectedWireId || null;
  const highlightNetId = options.highlightNetId || null;
  const pendingFrom = options.pendingFrom || null;

  // 预计算本场景内所有引脚坐标与网络电平
  const pinPosCache = new Map();
  const posOf = (compId, num) => {
    const key = pinKey(compId, num);
    if (!pinPosCache.has(key)) {
      const comp = compById.get(compId);
      pinPosCache.set(key, comp ? getPinPosition(comp, num) : null);
    }
    return pinPosCache.get(key);
  };

  const wireElems = [];
  const highlightWires = [];
  for (const w of circuit.wires) {
    const p1 = posOf(w.from.comp, w.from.pin);
    const p2 = posOf(w.to.comp, w.to.pin);
    if (!p1 || !p2) continue;
    const nid = simResult?.pinNetOf?.[pinKey(w.from.comp, w.from.pin)];
    const sig = simResult?.pinValues?.[pinKey(w.from.comp, w.from.pin)] || 'Z';
    const d = buildWirePath(p1, p2, obstacles);
    const isSel = selectedWireId === w.id;
    const inNet = highlightNetId && nid === highlightNetId;
    const dim = highlightNetId && !inNet && !isSel;
    const power = isPowerWire(circuit, w);
    const col = signalColor(sig);
    const dash = sig === 'Z' ? 'stroke-dasharray="7 6"' : sig === 'X' ? 'stroke-dasharray="9 5"' : '';
    const width = isSel ? 4.5 : inNet ? 4.5 : power ? 2.3 : 3.1;
    const opacity = dim ? 0.2 : power ? 0.85 : 1;

    let svg = `<g class="wire-item" data-wire-id="${escapeXml(w.id)}" opacity="${opacity}">`;
    if (isSel || inNet) {
      svg += `<path d="${d}" fill="none" stroke="${inNet ? '#22d3ee' : '#ffffff'}" stroke-width="${width + 7}" stroke-opacity="0.28" stroke-linecap="round" pointer-events="none"/>`;
    }
    svg += `<path d="${d}" fill="none" stroke="${col}" stroke-width="${width}" stroke-linecap="round" ${dash} ${!options.exportMode && sig === 'X' ? 'class="wire-x"' : ''} pointer-events="none"/>`;
    if (!options.exportMode) {
      svg += `<path d="${d}" fill="none" stroke="transparent" stroke-width="16" data-wire="${escapeXml(w.id)}" style="cursor:pointer"/>`;
    }
    svg += `</g>`;
    wireElems.push(svg);
  }

  // 分步引导：目标连接的虚线预览与引脚呼吸光环
  const guidePairs = options.highlightPairs || [];
  const guideSet = new Set();
  const flashSet = new Set(options.flashPinKeys || []);
  for (const fk of flashSet) guideSet.add(fk);
  if (guidePairs.length) {
    for (const pair of guidePairs) {
      const [a, b] = pair;
      const p1 = posOf(a[0], a[1]);
      const p2 = posOf(b[0], b[1]);
      guideSet.add(pinKey(a[0], a[1]));
      guideSet.add(pinKey(b[0], b[1]));
      if (p1 && p2) {
        const d = buildWirePath(p1, p2, obstacles);
        highlightWires.push(`<path d="${d}" fill="none" stroke="#22d3ee" stroke-width="2.8" stroke-dasharray="8 6" class="guide-dash" opacity="0.92" pointer-events="none"/>`);
      }
    }
  }
  if (pendingFrom) {
    guideSet.add(pinKey(pendingFrom.comp, pendingFrom.pin));
  }

  // 拖拽未完成的橡皮筋连线
  let rubberSvg = '';
  if (pendingFrom && options.pointerWorld) {
    const fromP = posOf(pendingFrom.comp, pendingFrom.pin);
    if (fromP) {
      const target = { x: options.pointerWorld.x, y: options.pointerWorld.y, side: fromP.side === 'left' ? 'right' : 'left' };
      const d = buildWirePath(fromP, target, []);
      rubberSvg = `<path d="${d}" fill="none" stroke="#22d3ee" stroke-width="2.5" stroke-dasharray="6 5" opacity="0.85" pointer-events="none"/>`;
    }
  }

  const compBodies = [];
  const pinHandles = [];
  const pinRings = [];
  const exportPinDots = [];
  const exportMode = Boolean(options.exportMode);

  for (const comp of circuit.components) {
    const b = localBounds(comp);
    const isSel = selectedCompId === comp.id;
    const selRect = isSel
      ? `<rect x="${b.x - 4}" y="${b.y - 4}" width="${b.w + 8}" height="${b.h + 8}" rx="14" fill="rgba(34,211,238,0.06)" stroke="#22d3ee" stroke-width="2" stroke-dasharray="7 4" pointer-events="none"/>`
      : '';
    const ledInfo = simResult?.ledStates?.[comp.id] || null;
    const pinSignals = simResult?.pinValues || null;
    const localPins = getLocalPins(comp);
    const pinVisuals = localPins.map((lp) => renderPinStubAndLabel(comp, lp, pinSignals)).join('');

    if (exportMode) {
      compBodies.push(`
      <g transform="translate(${comp.x},${comp.y})">
        ${renderCompBody(comp, ledInfo)}
        ${pinVisuals}
      </g>`);
    } else {
      const cursor = comp.type === 'INPUT' || comp.type === 'CLOCK' ? 'pointer' : 'grab';
      compBodies.push(`
      <g class="comp-node" data-comp-group="${escapeXml(comp.id)}" transform="translate(${comp.x},${comp.y})">
        ${selRect}
        <rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="transparent" data-comp-body="${escapeXml(comp.id)}" style="cursor:${cursor}">
          <title>${escapeXml(getComponentDef(comp.type).title)}${comp.type === 'INPUT' ? '（点击切换 0/1，拖拽移动）' : comp.type === 'CLOCK' ? '（点击翻转电平，拖拽移动）' : '（拖拽移动；右键删除或选中后按 Delete）'}</title>
        </rect>
        ${renderCompBody(comp, ledInfo)}
        ${pinVisuals}
      </g>`);
    }

    for (const lp of localPins) {
      const key = pinKey(comp.id, lp.num);
      const isPending = pendingFrom && pendingFrom.comp === comp.id && Number(pendingFrom.pin) === Number(lp.num);
      const isGuide = guideSet.has(key);
      if (isGuide || isPending || flashSet.has(key)) {
        const isFlash = flashSet.has(key);
        pinRings.push(`<circle cx="${comp.x + lp.x}" cy="${comp.y + lp.y}" r="${isFlash ? 15 : 13}" fill="${isFlash ? 'rgba(244,63,94,0.18)' : 'none'}" stroke="${isFlash ? '#f43f5e' : isPending ? '#fbbf24' : '#22d3ee'}" stroke-width="3" class="pin-pulse" pointer-events="none"/>`);
      }
      const sig = simResult?.pinValues?.[key] || 'Z';
      if (exportMode) {
        exportPinDots.push(`<circle cx="${comp.x + lp.x}" cy="${comp.y + lp.y}" r="5.2" fill="${signalColor(sig)}" stroke="#0b1426" stroke-width="1.6"/>`);
        continue;
      }
      const pd = getPinDef(comp, lp.num);
      const title = `${comp.label} · ${pd.num}脚 ${pd.name}${pd.activeLow ? '(低有效)' : ''} — 当前 ${signalShort(sig)}\n${pd.desc}\n【连线】点击此引脚，再点击目标引脚；或直接拖到目标引脚\n【拆线】双击或右键此引脚断开其全部连线`;
      pinHandles.push(`
        <g class="pin-handle" transform="translate(${comp.x + lp.x},${comp.y + lp.y})">
          <circle r="11.5" fill="transparent" data-pin="${lp.num}" data-comp="${escapeXml(comp.id)}" style="cursor:crosshair"><title>${escapeXml(title)}</title></circle>
          <circle r="${isPending ? 6.5 : 5.2}" fill="${signalColor(sig)}" stroke="#0b1426" stroke-width="1.6" pointer-events="none"/>
        </g>`);
    }
  }

  if (exportMode) {
    return `<g>${wireElems.join('')}${highlightWires.join('')}</g><g>${compBodies.join('')}</g><g>${pinRings.join('')}${exportPinDots.join('')}</g>`;
  }
  return `
    <g class="layer-wires">${wireElems.join('')}${highlightWires.join('')}${rubberSvg}</g>
    <g class="layer-comps">${compBodies.join('')}</g>
    <g class="layer-pin-rings">${pinRings.join('')}</g>
    <g class="layer-pins">${pinHandles.join('')}</g>`;
}

/** 精简静态导出 SVG：去除缩进空白与鼠标事件声明，并把高频重复属性合并为 <style> 类（保证 XML 无重复属性） */
function compactStaticSvg(svg) {
  const rules = [
    { from: ' font-family="Consolas,\'Microsoft YaHei\',monospace"', cls: 'm', css: ".m{font-family:Consolas,'Microsoft YaHei',monospace}" },
    { from: ' font-family="Consolas,monospace"', cls: 'mc', css: '.mc{font-family:Consolas,monospace}' },
    { from: ' stroke-width="3.2" stroke-linecap="round"', cls: 's32', css: '.s32{stroke-width:3.2;stroke-linecap:round}' },
    { from: ' stroke-width="3.5" stroke-linecap="round"', cls: 's35', css: '.s35{stroke-width:3.5;stroke-linecap:round}' },
    { from: ' font-size="11.5" font-weight="600"', cls: 't6', css: '.t6{font-size:11.5px;font-weight:600}' },
    { from: ' font-size="11.5" font-weight="700"', cls: 't7', css: '.t7{font-size:11.5px;font-weight:700}' }
  ];
  const used = new Set();
  let body = svg
    .replace(/>\s+</g, '>\n<')
    .replace(/\s+pointer-events="none"/g, '')
    .replace(/<(line|text|rect|circle|path)\b[^>]*>/g, (tag) => {
      if (tag.includes(' class=')) return tag;
      let out = tag;
      const classes = [];
      for (const r of rules) {
        if (out.includes(r.from)) {
          out = out.split(r.from).join('');
          classes.push(r.cls);
          used.add(r.cls);
        }
      }
      if (!classes.length) return out;
      return out.replace(/^<([a-z]+)/, `<$1 class="${classes.join(' ')}"`);
    });
  const cssExtra = rules.filter((r) => used.has(r.cls)).map((r) => r.css).join('');
  if (cssExtra) body = body.replace('</style>', `${cssExtra}</style>`);
  return body.trim();
}

function svgDefsAndStyle() {
  return `
  <defs>
    <pattern id="ll-grid" width="24" height="24" patternUnits="userSpaceOnUse">
      <circle cx="1.5" cy="1.5" r="1.1" fill="${PALETTE.gridDot}"/>
    </pattern>
  </defs>
  <style>
    text { font-family: "Inter", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif; user-select: none; }
    .wire-x { animation: llFlow 0.8s linear infinite; }
    .guide-dash { animation: llFlow 1.1s linear infinite; }
    .pin-pulse { transform-box: fill-box; transform-origin: center; animation: llPulse 1.2s ease-in-out infinite; }
    @keyframes llFlow { to { stroke-dashoffset: -28; } }
    @keyframes llPulse { 0%,100% { opacity: 0.95; } 50% { opacity: 0.35; } }
  </style>`;
}

/** 交互式浏览器画布 SVG（固定视口 + 内部 world 变换组） */
export function renderInteractiveSvg(circuit, simResult, options = {}) {
  const panX = options.panX ?? 0;
  const panY = options.panY ?? 0;
  const zoom = options.zoom ?? 1;
  const width = options.width ?? 1200;
  const height = options.height ?? 800;

  return `<svg id="circuit-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
  ${svgDefsAndStyle()}
  <rect width="100%" height="100%" fill="${PALETTE.bg}" data-canvas-bg="1"/>
  <g id="world-viewport" transform="translate(${panX},${panY}) scale(${zoom})">
    <rect x="-5000" y="-5000" width="12000" height="12000" fill="url(#ll-grid)" data-canvas-bg="1" pointer-events="all"/>
    ${renderSceneBody(circuit, simResult, options)}
  </g>
</svg>`;
}

/** 独立导出的电路图 SVG（带标题栏、图例与底栏，可直接放进报告/README） */
export function renderExportSvg(circuit, simResult, options = {}) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const comp of circuit.components) {
    const b = getComponentBounds(comp);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  if (!circuit.components.length) {
    minX = 0; minY = 0; maxX = 900; maxY = 520;
  }

  const padX = 56;
  const headerH = 92;
  const footerH = 64;
  const contentW = maxX - minX + padX * 2;
  const width = Math.max(960, Math.ceil(contentW));
  // 保持左右居中
  const extraLeft = (width - contentW) / 2 + minX - padX;
  const height = Math.ceil((maxY - minY) + headerH + footerH + 36);
  const tx = -minX + padX + (width - contentW) / 2;
  const ty = headerH - minY + 8;

  const title = options.title || circuit.title || '数字逻辑电路';
  const subtitle = options.subtitle || `DIP 实物顶视图 · 引脚号与数据手册一致 · ${circuit.components.length} 个元件 / ${circuit.wires.length} 根导线 · 蓝点/彩点同色代表同组逻辑门`;
  const legendY = height - 24;

  const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(title)}">
  ${svgDefsAndStyle()}
  <rect width="${width}" height="${height}" rx="16" fill="${PALETTE.bg}"/>
  <rect width="${width}" height="${headerH}" rx="16" fill="#101b31"/>
  <line x1="0" y1="${headerH}" x2="${width}" y2="${headerH}" stroke="#1e3a5f" stroke-width="1.5"/>
  <circle cx="34" cy="35" r="9" fill="#22d3ee"/>
  <circle cx="34" cy="35" r="15" fill="none" stroke="#22d3ee" stroke-opacity="0.35" stroke-width="2"/>
  <text x="58" y="41" font-size="22" font-weight="800" fill="#f8fafc">${escapeXml(title)}</text>
  <text x="58" y="68" font-size="12.5" fill="#94a3b8">${escapeXml(subtitle)}</text>

  <g transform="translate(${tx},${ty})">
    <rect x="${minX - 500}" y="${minY - 500}" width="${maxX - minX + 1000}" height="${maxY - minY + 1000}" fill="url(#ll-grid)"/>
    ${renderSceneBody(circuit, simResult, { ...options, exportMode: true })}
  </g>

  <line x1="0" y1="${height - footerH}" x2="${width}" y2="${height - footerH}" stroke="#1e293b" stroke-width="1"/>
  <g transform="translate(32,${legendY})" font-size="12" fill="#cbd5e1">
    <line x1="0" y1="-4" x2="26" y2="-4" stroke="${PALETTE.high}" stroke-width="3.5" stroke-linecap="round"/>
    <text x="32" y="0">高电平 1 (H)</text>
    <line x1="116" y1="-4" x2="142" y2="-4" stroke="${PALETTE.low}" stroke-width="3.5" stroke-linecap="round"/>
    <text x="148" y="0">低电平 0 (L)</text>
    <line x1="232" y1="-4" x2="258" y2="-4" stroke="${PALETTE.float}" stroke-width="3" stroke-dasharray="6 4"/>
    <text x="264" y="0">浮空 Z</text>
    <line x1="326" y1="-4" x2="352" y2="-4" stroke="${PALETTE.unknown}" stroke-width="3" stroke-dasharray="7 4"/>
    <text x="358" y="0">不确定 / 冲突 X</text>
    <circle cx="512" cy="-4" r="4" fill="#38bdf8"/><circle cx="524" cy="-4" r="4" fill="#34d399"/>
    <text x="534" y="0">引脚旁彩点 = 同一内部逻辑门</text>
  </g>
  <text x="${width - 28}" y="${legendY}" text-anchor="end" font-size="11.5" font-weight="600" fill="#64748b">LogicLab Studio · 74LS 数字逻辑工作台</text>
</svg>`;
  return compactStaticSvg(rawSvg);
}

/** 独立 DIP 引脚排列图（数据手册风格横向本体、缺口在左；可叠加实时引脚电平），界面与配图导出共用 */
export function renderPinoutDiagram(def, options = {}) {
  const half = def.pinCount / 2;
  const w = 340;
  const bodyX = 76;
  const bodyW = 188;
  const y0 = 44;
  const pitch = 29;
  const bodyH = half * pitch + 18;
  const bodyCy = y0 + (half - 1) * pitch / 2;
  const pinByNum = new Map(def.pins.map((p) => [p.num, p]));
  const live = Boolean(options.live && options.pinSignals);
  const liveVal = (num) => (live ? options.pinSignals[num] || 'Z' : null);
  const background = options.background !== false;

  const renderSidePin = (num, side, i) => {
    const pd = pinByNum.get(num);
    if (!pd) return '';
    const y = y0 + i * pitch;
    const isLeft = side === 'left';
    const stubX1 = isLeft ? 56 : bodyX + bodyW;
    const stubX2 = isLeft ? bodyX : bodyX + bodyW + 22;
    const sig = liveVal(num);
    const lineCol = sig ? signalColor(sig) : pd.role === 'vcc' ? '#f87171' : pd.role === 'gnd' ? '#38bdf8' : '#64748b';
    const nameX = isLeft ? bodyX + 11 : bodyX + bodyW - 11;
    const anchor = isLeft ? 'start' : 'end';
    const nameCol = pd.role === 'vcc' ? '#fca5a5' : pd.role === 'gnd' ? '#7dd3fc' : pd.role === 'nc' ? '#64748b' : '#f1f5f9';
    const numX = isLeft ? 65 : bodyX + bodyW + 13;
    const valX = isLeft ? 46 : bodyX + bodyW + 31;
    const valAnchor = isLeft ? 'end' : 'start';
    const overW = Math.min(34, pd.name.length * 6.3 + 2);
    const overX = isLeft ? nameX : nameX - overW;
    const over = pd.activeLow ? `<line x1="${overX}" y1="${y - 8.5}" x2="${overX + overW}" y2="${y - 8.5}" stroke="${nameCol}" stroke-width="1.1"/>` : '';

    return `
      <line x1="${stubX1}" y1="${y}" x2="${stubX2}" y2="${y}" stroke="${lineCol}" stroke-width="3.2" stroke-linecap="round"/>
      <text x="${numX}" y="${y - 5}" text-anchor="middle" font-size="8.5" font-family="Consolas,monospace" fill="#93c5fd" font-weight="700">${pd.num}</text>
      ${sig !== null ? `<text x="${valX}" y="${y + 4}" text-anchor="${valAnchor}" font-size="11.5" font-family="Consolas,monospace" font-weight="800" fill="${signalColor(sig)}">${escapeXml(sig)}</text>` : ''}
      <text x="${nameX}" y="${y + 4}" text-anchor="${anchor}" font-size="10.5" font-weight="700" font-family="Consolas,'Microsoft YaHei',monospace" fill="${nameCol}">${escapeXml(pd.name)}</text>
      ${over}`;
  };

  let pinsSvg = '';
  for (let i = 0; i < half; i++) {
    pinsSvg += renderSidePin(i + 1, 'left', i);
    pinsSvg += renderSidePin(def.pinCount - i, 'right', i);
  }

  const totalH = y0 + (half - 1) * pitch + 34;
  const bgRect = background ? `<rect width="${w}" height="${totalH}" rx="10" fill="#0a1324"/>` : '';
  const centerNote = live ? '外侧数字为实时电平' : '标准 DIP 引脚排列';
  return compactStaticSvg(`<svg viewBox="0 0 ${w} ${totalH}" width="${w}" height="${totalH}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(def.name)} 引脚图">
    ${svgDefsAndStyle()}
    ${bgRect}
    <text x="${w / 2}" y="18" text-anchor="middle" font-size="11" font-weight="700" fill="#94a3b8">${escapeXml(options.title || `${def.name} · DIP-${def.pinCount} 顶视图（缺口在左）`)}</text>
    <rect x="${bodyX}" y="${y0 - 16}" width="${bodyW}" height="${bodyH}" rx="8" fill="#1d2a44" stroke="#475569" stroke-width="1.6"/>
    <circle cx="${bodyX}" cy="${bodyCy}" r="9" fill="#0a1324" stroke="#475569" stroke-width="1.4"/>
    <circle cx="${bodyX + 11}" cy="${y0}" r="2.6" fill="#94a3b8"/>
    <text x="${bodyX + bodyW / 2}" y="${bodyCy - 6}" text-anchor="middle" font-size="15" font-weight="800" font-family="Consolas,monospace" fill="#f8fafc">${escapeXml(def.name)}</text>
    <text x="${bodyX + bodyW / 2}" y="${bodyCy + 10}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#67e8f9">${escapeXml(options.instanceLabel || 'DIP 标准脚位')}</text>
    <text x="${bodyX + bodyW / 2}" y="${bodyCy + 26}" text-anchor="middle" font-size="9.5" fill="#94a3b8">${centerNote}</text>
    ${pinsSvg}
  </svg>`);
}