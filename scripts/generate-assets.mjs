/**
 * 文档与 README 矢量配图生成脚本（纯 Node，零依赖）
 * 直接调用与线上工作台完全一致的 SVG 渲染器与预设数据，保证配图就是真实电路。
 * 输出 UTF-8 文本 SVG 到 docs/images/（可用 Git 直接跟踪，无大型二进制）。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXPERIMENTS, applyStartupState } from '../src/core/experiments.js';
import { simulate } from '../src/core/engine.js';
import { getComponentDef } from '../src/core/chips.js';
import { renderExportSvg, renderPinoutDiagram, escapeXml } from '../src/ui/svg-renderer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '..', 'docs', 'images');

fs.mkdirSync(OUT_DIR, { recursive: true });

function saveSvg(filename, content) {
  const full = path.join(OUT_DIR, filename);
  fs.writeFileSync(full, content, 'utf8');
  console.log(`生成 ${filename} (${(content.length / 1024).toFixed(1)} KB)`);
}

// 1. 八个内置实验的标准电路接线图（由引擎实时仿真后渲染，电平颜色与真实工作状态一致）
for (const exp of EXPERIMENTS) {
  const circuit = JSON.parse(JSON.stringify(exp.circuit));
  const simState = applyStartupState(circuit, exp);
  const simulation = simulate(circuit, { simState });
  const svg = renderExportSvg(circuit, simulation, {
    title: `${exp.code} ${exp.title}`,
    subtitle: `DIP 顶视图 · ${circuit.components.length} 个元件 / ${circuit.wires.length} 根导线 · 全部实验教学步骤与数据手册引脚定义一致`
  });
  saveSvg(`circuit-${exp.id}.svg`, svg);
}

// 2. 数据手册级 DIP 引脚速查图（74LS283 与 74LS138 重点芯片）
for (const type of ['74LS00', '74LS283', '74LS138', '74LS74']) {
  const def = getComponentDef(type);
  saveSvg(`pinout-${type}.svg`, renderPinoutDiagram(def, { live: false }));
}

// 3. 系统架构图（纯 SVG 矢量架构分层卡片）
function buildArchitectureSvg() {
  const w = 1200;
  const h = 560;
  const layers = [
    {
      y: 92,
      title: '交互与展示层（src/ui）',
      color: '#22d3ee',
      items: [
        ['工作台三栏界面', 'app.js · 闯关向导 / 元件库 / 实物接线单'],
        ['SVG 矢量画布', 'svg-renderer.js · 零 DOM 纯字符串渲染'],
        ['ERC 诊断 & 引脚速查', '点击一键定位引脚 · 实时电平叠加 DIP 图']
      ]
    },
    {
      y: 248,
      title: '仿真与验证引擎（src/core/engine.js）',
      color: '#38bdf8',
      items: [
        ['电气网络建模', '并查集合并引脚节点 · VCC/GND 供电判定'],
        ['四值逻辑求解', '0 / 1 / Z / X 不动点迭代 · TTL 悬空对比'],
        ['时序与 ERC 诊断', 'D 触发器边沿/异步优先 · Tarjan 组合环检测']
      ]
    },
    {
      y: 404,
      title: '数据模型与实验预设（src/core）',
      color: '#34d399',
      items: [
        ['芯片引脚库 chips.js', '9 款 74LS 芯片 + 5 种基础模块 · 手册级引脚'],
        ['几何布线 geometry.js', 'DIP 坐标系 · 自动绕障平滑/圆角折线布线'],
        ['8 大实验 experiments.js', '演示电路与闯关步骤同源 · 报告 report.js']
      ]
    }
  ];

  const cards = layers.map((layer, li) => {
    const boxes = layer.items.map(([t, s], i) => {
      const x = 54 + i * 376;
      const y = layer.y + 28;
      return `
        <rect x="${x}" y="${y}" width="354" height="70" rx="10" fill="#152238" stroke="#2b4166"/>
        <text x="${x + 16}" y="${y + 27}" font-size="14.5" font-weight="700" fill="#f8fafc">${escapeXml(t)}</text>
        <text x="${x + 16}" y="${y + 50}" font-size="11.5" fill="#94a3b8">${escapeXml(s)}</text>`;
    }).join('');
    return `
      <text x="54" y="${layer.y + 12}" font-size="13" font-weight="700" fill="${layer.color}">${escapeXml(layer.title)}</text>
      ${boxes}`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="LogicLab Studio 系统架构图">
    <defs>
      <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b"/>
      </marker>
    </defs>
    <rect width="${w}" height="${h}" rx="16" fill="#0b1426"/>
    <text x="54" y="46" font-size="24" font-weight="800" fill="#f8fafc">LogicLab Studio 系统架构</text>
    <text x="1146" y="46" text-anchor="end" font-size="13" fill="#67e8f9">零第三方依赖 · 原生 ES Modules · 纯函数可测试内核</text>
    ${cards}
    <g stroke="#64748b" stroke-width="2" marker-end="url(#arr)">
      <line x1="231" y1="400" x2="231" y2="348"/>
      <line x1="231" y1="244" x2="231" y2="192"/>
      <line x1="607" y1="344" x2="607" y2="396"/>
      <line x1="983" y1="344" x2="983" y2="396"/>
    </g>
    <text x="54" y="542" font-size="11.5" fill="#64748b">数据流：用户连线 → 不可变电路 JSON（支持撤销重做）→ 电气网络合并与四值仿真 → ERC 诊断 / 真值表 / 功能自检 / A4 报告与 SVG 导出</text>
  </svg>`;
}

saveSvg('architecture.svg', buildArchitectureSvg());
console.log('\n全部 SVG 配图生成完毕（纯文本 UTF-8，可直接通过 GitHub 推送）。');

