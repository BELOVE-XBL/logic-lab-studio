/**
 * 实验报告与数据导出模块（纯函数，零 DOM 依赖，可在 Node 测试中直接验证）
 * 支持：Markdown 报告、内嵌电路图的 A4 横向打印版 HTML（浏览器一键另存 PDF）、UTF-8 BOM CSV 真值表。
 */

import { getComponentDef, getPinDef } from './chips.js';
import { buildBillOfMaterials } from './model.js';
import { pinKey } from './geometry.js';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeMd(value) {
  return String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, '<br>');
}

function csvCell(value) {
  const s = String(value ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function formatPinRef(circuit, compId, pinNum) {
  const comp = circuit.components.find((c) => c.id === compId);
  if (!comp) return `未知元件 ${compId}·${pinNum}`;
  const pd = getPinDef(comp, pinNum);
  if (comp.type.startsWith('74')) {
    return `${comp.label} · ${pinNum}脚 ${pd ? pd.name : ''}${pd?.activeLow ? '(低有效)' : ''}`;
  }
  const def = getComponentDef(comp.type);
  return `${comp.label}（${def.name}）`;
}

export function buildWiringChecklist(circuit, simResult) {
  const categorize = (w) => {
    const ends = [w.from, w.to].map((e) => {
      const c = circuit.components.find((x) => x.id === e.comp);
      const pd = c ? getPinDef(c, e.pin) : null;
      return { comp: c, pd };
    });
    const isPower = ends.some(({ comp, pd }) => comp && (comp.type === 'VCC' || comp.type === 'GND' || pd?.role === 'vcc' || pd?.role === 'gnd'));
    if (isPower) return { key: 0, label: '供电/接地' };
    const isInput = ends.some(({ comp }) => comp && (comp.type === 'INPUT' || comp.type === 'CLOCK'));
    if (isInput) return { key: 1, label: '输入信号' };
    const isOutput = ends.some(({ comp }) => comp && comp.type === 'LED');
    if (isOutput) return { key: 3, label: '输出指示' };
    return { key: 2, label: '内部级联' };
  };

  const rows = circuit.wires.map((w) => {
    const cat = categorize(w);
    const sig = simResult?.pinValues?.[pinKey(w.from.comp, w.from.pin)] || 'Z';
    return {
      id: w.id,
      catKey: cat.key,
      category: cat.label,
      from: formatPinRef(circuit, w.from.comp, w.from.pin),
      to: formatPinRef(circuit, w.to.comp, w.to.pin),
      signal: sig,
      a: `${w.from.comp}:${w.from.pin}`,
      b: `${w.to.comp}:${w.to.pin}`
    };
  });

  rows.sort((x, y) => x.catKey - y.catKey || x.a.localeCompare(y.a, 'zh-CN') || x.b.localeCompare(y.b, 'zh-CN'));
  return rows.map((r, i) => ({ ...r, seq: i + 1 }));
}

function signalDisplay(sig) {
  if (sig === '1') return '1';
  if (sig === '0') return '0';
  return sig || 'Z';
}

function safeFilenamePart(s) {
  return String(s || '数字电路实验')
    .replace(/[\\/:*?"<>|\r\n]+/g, '-')
    .replace(/\s+/g, '-')
    .slice(0, 60);
}

function defaultMeta(meta = {}) {
  return {
    student: meta.student || '',
    studentId: meta.studentId || '',
    className: meta.className || '',
    date: meta.date || new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }),
    notes: meta.notes || ''
  };
}

function buildSummaryBlocks({ circuit, experiment, simulation, truthTable, verification }) {
  const bom = buildBillOfMaterials(circuit);
  const checklist = buildWiringChecklist(circuit, simulation);
  const title = experiment ? experiment.title : (circuit.title || '自由搭建数字逻辑电路');
  const objectives = experiment?.objectives || [
    '使用数字逻辑仿真工作台自主设计并搭建组合/时序电路',
    '通过实时电平仿真与电气规则检查验证电路设计的正确性',
    '整理电路真值表与接线清单，形成规范的实验记录'
  ];
  const principle = experiment?.principle || '本电路为在 LogicLab Studio 中自由搭建的数字电路。仿真器以真实 DIP 引脚为单位建立电气网络，要求每片芯片正确接入 VCC（+5V）与 GND，采用四值逻辑（0、1、浮空 Z、冲突/未知 X）进行不动点求解，并对触发器进行时序边沿触发建模。';
  const formulas = experiment?.formulas || [];
  const commonMistakes = experiment?.commonMistakes || [
    { symptom: '芯片所有输出均无正常电平变化', cause: 'VCC 或 GND 未接好，芯片未供电', fix: '检查电源端子到芯片 VCC 脚、GND 端子到芯片 GND 脚的导线是否连通。' },
    { symptom: '输出在 0 和 1 之间不受控地乱跳或显示 X', cause: '输入引脚悬空，或两个输出端短接在一起', fix: '查看右侧诊断台逐条排除悬空输入与输出冲突错误。' }
  ];
  const extensions = experiment?.extensions || ['尝试增减小部分导线或开关状态，观察电路输出变化并记录。'];
  return { title, bom, checklist, objectives, principle, formulas, commonMistakes, extensions };
}

function formatTraceObj(obj, circuit) {
  if (!obj) return '';
  return Object.entries(obj).map(([k, v]) => {
    const comp = circuit?.components?.find((c) => c.id === k);
    const label = comp?.label || k;
    return `${label}=${v}`;
  }).join(', ');
}

function verificationMarkdown(verification, circuit) {
  if (!verification) return '本次尚未运行“功能自动验收”。';
  const lines = [];
  lines.push(`- **验收结论**：${verification.passed ? '✅ **通过**' : '❌ **未通过**'}`);
  lines.push(`- **结果摘要**：${escapeMd(verification.summary)}`);
  lines.push('');
  if (verification.kind === 'truth' && verification.mismatches?.length) {
    lines.push('| 行号 | 输入组合 | 偏差明细 |');
    lines.push('|---:|---|---|');
    for (const m of verification.mismatches) {
      lines.push(`| ${m.row} | ${escapeMd(m.inputDesc)} | ${escapeMd(m.detail.join('；'))} |`);
    }
  }
  if (verification.kind === 'sequence' && verification.trace?.length) {
    lines.push('**时序测试过程记录：**');
    lines.push('');
    lines.push('| 步骤 | 测试说明 | 输入设置 | 期望引脚电平 | 实测引脚电平 | 结果 |');
    lines.push('|---:|---|---|---|---|---|');
    for (const t of verification.trace) {
      lines.push(`| ${t.index} | ${escapeMd(t.note)} | ${escapeMd(formatTraceObj(t.set, circuit))} | ${escapeMd(formatTraceObj(t.expect, circuit))} | ${escapeMd(formatTraceObj(t.actual, circuit))} | ${t.pass ? '✅' : '❌'} |`);
    }
  }
  return lines.join('\n');
}

export function generateReportMarkdown(args) {
  const { circuit, experiment, simulation, truthTable, verification, canvasSvgFilename } = args;
  const meta = defaultMeta(args.meta);
  const info = buildSummaryBlocks(args);
  const lines = [];

  lines.push('# 数字电子技术实验报告', '');
  lines.push('> 由 LogicLab Studio（74LS 数字逻辑接线与验证工作台）生成', '');
  lines.push('| 项目 | 内容 | 项目 | 内容 |');
  lines.push('|---|---|---|---|');
  lines.push(`| 姓名 | ${escapeMd(meta.student || '________')} | 学号 | ${escapeMd(meta.studentId || '________')} |`);
  lines.push(`| 班级 | ${escapeMd(meta.className || '________')} | 实验日期 | ${escapeMd(meta.date)} |`, '');

  lines.push('## 一、实验名称', '', info.title, '');
  lines.push('## 二、实验目的', '');
  info.objectives.forEach((o) => lines.push(`1. ${escapeMd(o)}`));
  lines.push('');

  lines.push('## 三、实验原理', '', escapeMd(info.principle), '');
  if (info.formulas.length) {
    lines.push('**核心逻辑表达式：**', '');
    info.formulas.forEach((f) => lines.push(`- \`${f.replace(/\`/g, '')}\``));
    lines.push('');
  }

  lines.push('## 四、实验器材清单（BOM）', '');
  lines.push('| 序号 | 器材名称/型号 | 功能说明 | 封装/形式 | 数量 | 位号/标签 |');
  lines.push('|---:|---|---|---|---:|---|');
  info.bom.forEach((b, i) => lines.push(`| ${i + 1} | ${escapeMd(b.name)} | ${escapeMd(b.title)} | ${escapeMd(b.package)} | ${b.count} | ${escapeMd(b.labels)} |`));
  lines.push('');

  lines.push('## 五、电路接线清单（可直接对照面包板接线）', '');
  lines.push('> 接线规范建议：断电接线 → 先接电源与地 → 再接输入信号 → 最后接输出与级联 → 检查无误后通电。', '');
  lines.push('| 序号 | 连线类别 | 起点（元件与引脚） | 终点（元件与引脚） | 当前电平 |');
  lines.push('|---:|---|---|---|---|');
  info.checklist.forEach((r) => lines.push(`| ${r.seq} | ${r.category} | ${escapeMd(r.from)} | ${escapeMd(r.to)} | ${r.signal} |`));
  lines.push('');

  lines.push('## 六、逻辑真值表', '');
  if (experiment?.id === 'decoder-138') {
    lines.push('> 注：74LS138 输出为低电平有效。下表列出引脚真实逻辑电平（与 TI 数据手册一致），数值为 **0** 时代表该通道被选中、对应“低亮”指示灯点亮。', '');
  }
  if (truthTable && truthTable.rows.length) {
    const headers = [...truthTable.variables.map((v) => v.label), ...truthTable.outputs.map((o) => (o.activeLow ? `${o.label}(引脚电平)` : o.label))];
    lines.push(`| ${headers.map(escapeMd).join(' | ')} |`);
    lines.push(`|${headers.map(() => '---').join('|')}|`);
    const limit = 120;
    for (const row of truthTable.rows.slice(0, limit)) {
      const vals = truthTable.variables.map((v) => row.combo[v.id]);
      const outs = truthTable.outputs.map((o) => signalDisplay(row.outputs[o.id]));
      lines.push(`| ${[...vals, ...outs].join(' | ')} |`);
    }
    if (truthTable.rows.length > limit) {
      lines.push('', `> 完整真值表共 ${truthTable.rows.length} 行，报告正文摘录前 ${limit} 行；完整数据请同时提交导出的 CSV 文件。`);
    }
    lines.push('');
  } else {
    lines.push(truthTable?.message || '当前电路未生成组合真值表（若含触发器等时序元件，请参见下方时序测试记录）。', '');
  }

  lines.push('## 七、电路功能自动验收', '', verificationMarkdown(verification, circuit), '');

  lines.push('## 八、电气规则检查（ERC）结果', '');
  const summary = simulation?.summary || { errors: 0, warnings: 0, infos: 0 };
  lines.push(`- 错误（Error）：**${summary.errors}** 项；警告（Warning）：**${summary.warnings}** 项；提示（Info）：**${summary.infos}** 项。`, '');
  if (simulation?.diagnostics?.length) {
    for (const d of simulation.diagnostics.slice(0, 30)) {
      lines.push(`- [${d.severity.toUpperCase()}] **${escapeMd(d.title)}**：${escapeMd(d.message)}（处理建议：${escapeMd(d.hint)}）`);
    }
  } else {
    lines.push('- 未检测到任何电气规则问题。');
  }
  lines.push('');

  lines.push('## 九、常见故障与排查记录', '');
  lines.push('| 实验现象 | 可能原因 | 排查与解决方法 |');
  lines.push('|---|---|---|');
  info.commonMistakes.forEach((m) => lines.push(`| ${escapeMd(m.symptom)} | ${escapeMd(m.cause)} | ${escapeMd(m.fix)} |`));
  lines.push('');

  lines.push('## 十、思考与拓展', '');
  info.extensions.forEach((e, i) => lines.push(`${i + 1}. ${escapeMd(e)}`));
  lines.push('');

  lines.push('## 十一、实验心得与体会', '', escapeMd(meta.notes || '（可在此记录实验中遇到的问题、排查思路与收获）'), '');
  if (canvasSvgFilename !== null) {
    lines.push('## 附录：电路连接图', '', `![电路连接图](./${canvasSvgFilename || 'circuit.svg'})`, '');
  }

  const filenameBase = safeFilenamePart(info.title);
  return { markdown: lines.join('\n'), filenameBase };
}

function verificationHtml(verification, circuit) {
  if (!verification) return '<p class="muted">本次尚未运行功能自动验收。</p>';
  const badge = verification.passed ? '<span class="badge pass">✅ 验收通过</span>' : '<span class="badge fail">❌ 未通过</span>';
  let html = `<p>${badge} ${escapeHtml(verification.summary)}</p>`;
  if (verification.kind === 'truth' && verification.mismatches?.length) {
    html += `<table><thead><tr><th>行号</th><th>输入组合</th><th>偏差明细</th></tr></thead><tbody>`;
    for (const m of verification.mismatches) {
      html += `<tr><td>${m.row}</td><td>${escapeHtml(m.inputDesc)}</td><td>${escapeHtml(m.detail.join('；'))}</td></tr>`;
    }
    html += '</tbody></table>';
  }
  if (verification.kind === 'sequence' && verification.trace?.length) {
    html += '<h4>时序测试过程记录</h4><table><thead><tr><th>步骤</th><th>测试说明</th><th>输入设置</th><th>实测引脚电平</th><th>结论</th></tr></thead><tbody>';
    for (const t of verification.trace) {
      html += `<tr><td>${t.index}</td><td>${escapeHtml(t.note)}</td><td>${escapeHtml(formatTraceObj(t.set, circuit))}</td><td>${escapeHtml(formatTraceObj(t.actual, circuit))}</td><td>${t.pass ? '✅ 通过' : '❌ 不符'}</td></tr>`;
    }
    html += '</tbody></table>';
  }
  return html;
}

export function generateReportHtml(args) {
  const { circuit, simulation, truthTable, verification, canvasSvg } = args;
  const meta = defaultMeta(args.meta);
  const info = buildSummaryBlocks(args);
  const maxTruthRows = 64;
  const ttRows = truthTable?.rows || [];

  const truthRowsHtml = ttRows.length
    ? (() => {
        const head = `<tr>${truthTable.variables.map((v) => `<th>${escapeHtml(v.label)}</th>`).join('')}${truthTable.outputs.map((o) => `<th>${escapeHtml(o.activeLow ? `${o.label}(引脚电平)` : o.label)}</th>`).join('')}</tr>`;
        const bodyRows = ttRows.slice(0, maxTruthRows).map((r) => {
          const cells = truthTable.variables.map((v) => `<td>${r.combo[v.id]}</td>`).join('') +
            truthTable.outputs.map((o) => `<td class="sig-${signalDisplay(r.outputs[o.id])}">${signalDisplay(r.outputs[o.id])}</td>`).join('');
          return `<tr>${cells}</tr>`;
        }).join('');
        const note = ttRows.length > maxTruthRows ? `<p class="muted">完整真值表共 ${ttRows.length} 种组合，本页正文摘录前 ${maxTruthRows} 行；全部数据可通过工作台“导出 CSV”作为报告附件提交。</p>` : '';
        return `<div class="table-wrap"><table class="compact">${head}${bodyRows}</table></div>${note}`;
      })()
    : `<p class="muted">${escapeHtml(truthTable?.message || '未生成组合真值表（时序电路请参见第七节的时序测试记录）。')}</p>`;

  const summary = simulation?.summary || { errors: 0, warnings: 0, infos: 0 };
  const diagList = simulation?.diagnostics?.length
    ? `<ul>${simulation.diagnostics.slice(0, 40).map((d) => `<li><strong>[${d.severity.toUpperCase()}] ${escapeHtml(d.title)}</strong>：${escapeHtml(d.message)}<br><span class="muted">处理建议：${escapeHtml(d.hint)}</span></li>`).join('')}</ul>`
    : '<p class="pass-text">✔ 未检测到任何电气规则问题，所有已接输入均有确定来源，供电与负载关系正常。</p>';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(info.title)} - 数字逻辑实验报告</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif; color: #0f172a; background: #f1f5f9; margin: 0; line-height: 1.65; font-size: 13.5px; }
  .page { max-width: 1180px; margin: 24px auto; background: #fff; padding: 36px 44px; border-radius: 12px; box-shadow: 0 8px 30px rgba(15,23,42,0.08); }
  h1 { font-size: 26px; text-align: center; margin: 0 0 6px; letter-spacing: 2px; }
  .subtitle { text-align: center; color: #64748b; font-size: 12px; margin-bottom: 20px; }
  h2 { font-size: 17px; border-left: 4px solid #0284c7; padding-left: 10px; margin: 26px 0 12px; break-after: avoid; }
  h4 { margin: 12px 0 6px; }
  .meta-table { width: 100%; border-collapse: collapse; margin: 12px 0 8px; table-layout: auto; }
  .meta-table td { border: 1px solid #cbd5e1; padding: 8px 12px; white-space: nowrap; text-align: center; }
  .meta-table td.k { background: #f8fafc; font-weight: 700; }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 12.5px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 9px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 700; }
  tr { break-inside: avoid; }
  table.compact th, table.compact td { text-align: center; padding: 4px 8px; font-family: Consolas, monospace; }
  .circuit-box { border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; margin: 10px 0; }
  .circuit-box svg { display: block; width: 100%; height: auto; max-height: 168mm; }
  .badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-weight: 700; font-size: 12px; margin-right: 6px; }
  .badge.pass { background: #dcfce7; color: #166534; }
  .badge.fail { background: #fee2e2; color: #991b1b; }
  .pass-text { color: #166534; font-weight: 600; }
  .muted { color: #64748b; font-size: 12px; }
  .notes-box { min-height: 80px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; white-space: pre-wrap; }
  .code-pill { font-family: Consolas, monospace; background: #f1f5f9; padding: 1px 6px; border-radius: 4px; font-size: 12px; }
  .sig-1 { color: #e11d48; font-weight: 700; }
  .sig-0 { color: #0284c7; font-weight: 700; }
  .no-print-bar { max-width: 1180px; margin: 18px auto -10px; display: flex; justify-content: space-between; align-items: center; padding: 0 6px; font-family: "PingFang SC","Microsoft YaHei",sans-serif; }
  .print-btn { background: #0284c7; color: white; border: none; border-radius: 8px; padding: 9px 18px; font-size: 14px; font-weight: 700; cursor: pointer; }
  .print-btn:hover { background: #0369a1; }
  @page { size: A4 landscape; margin: 12mm; }
  @media print {
    body { background: #fff; font-size: 11.5px; }
    .no-print, .no-print-bar { display: none !important; }
    .page { box-shadow: none; margin: 0; padding: 0; max-width: none; border-radius: 0; }
    h2 { margin: 14px 0 8px; }
    .circuit-box svg { max-height: 162mm; }
  }
</style>
</head>
<body>
<div class="no-print-bar no-print">
  <span style="color:#475569;font-size:13px">提示：点击下方按钮（或按 Ctrl+P），打印机选择“另存为 PDF”即可得到排版好的 PDF 报告。</span>
  <button class="print-btn" onclick="window.print()">🖨️ 打印 / 另存为 PDF</button>
</div>
<div class="page">
  <h1>数字电子技术实验报告</h1>
  <div class="subtitle">LogicLab Studio 生成 · 真实 DIP 引脚级仿真与接线核对</div>
  <table class="meta-table">
    <tr><td class="k">姓名</td><td>${escapeHtml(meta.student || '__________')}</td><td class="k">学号</td><td>${escapeHtml(meta.studentId || '__________')}</td><td class="k">班级</td><td>${escapeHtml(meta.className || '__________')}</td><td class="k">日期</td><td>${escapeHtml(meta.date)}</td></tr>
  </table>

  <h2>一、实验名称</h2>
  <p><strong>${escapeHtml(info.title)}</strong></p>

  <h2>二、实验目的</h2>
  <ol>${info.objectives.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ol>

  <h2>三、实验原理</h2>
  <p>${escapeHtml(info.principle)}</p>
  ${info.formulas.length ? `<p>核心表达式：${info.formulas.map((f) => `<span class="code-pill">${escapeHtml(f)}</span>`).join(' ')}</p>` : ''}

  <h2>四、电路连接图（实时仿真快照）</h2>
  <div class="circuit-box">${canvasSvg || '<p class="muted">（未嵌入电路图）</p>'}</div>

  <h2>五、实验器材清单（BOM）</h2>
  <table><thead><tr><th>序号</th><th>型号/名称</th><th>功能说明</th><th>封装</th><th>数量</th><th>位号/标签</th></tr></thead><tbody>
  ${info.bom.map((b, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(b.name)}</td><td>${escapeHtml(b.title)}</td><td>${escapeHtml(b.package)}</td><td>${b.count}</td><td>${escapeHtml(b.labels)}</td></tr>`).join('')}
  </tbody></table>

  <h2>六、电路接线清单（实物面包板对照）</h2>
  <table><thead><tr><th>序号</th><th>类别</th><th>起点（元件与引脚）</th><th>终点（元件与引脚）</th><th>当前电平</th></tr></thead><tbody>
  ${info.checklist.map((r) => `<tr><td>${r.seq}</td><td>${r.category}</td><td>${escapeHtml(r.from)}</td><td>${escapeHtml(r.to)}</td><td>${r.signal}</td></tr>`).join('')}
  </tbody></table>

  <h2>七、真值表与功能验收</h2>
  <h4>逻辑真值表</h4>
  ${truthRowsHtml}
  <h4>自动功能验收</h4>
  ${verificationHtml(verification, circuit)}

  <h2>八、电气规则检查（ERC）结果</h2>
  <p>错误 <strong>${summary.errors}</strong> 项 · 警告 <strong>${summary.warnings}</strong> 项 · 提示 <strong>${summary.infos}</strong> 项</p>
  ${diagList}

  <h2>九、常见故障与排查预案</h2>
  <table><thead><tr><th>实验现象</th><th>可能原因</th><th>排查与解决方法</th></tr></thead><tbody>
  ${info.commonMistakes.map((m) => `<tr><td>${escapeHtml(m.symptom)}</td><td>${escapeHtml(m.cause)}</td><td>${escapeHtml(m.fix)}</td></tr>`).join('')}
  </tbody></table>

  <h2>十、思考与拓展</h2>
  <ol>${info.extensions.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ol>

  <h2>十一、实验心得与体会</h2>
  <div class="notes-box">${escapeHtml(meta.notes || '（在此填写实验收获、遇到的问题与解决方法）')}</div>
</div>
</body>
</html>`;
}

export function generateTruthTableCsv(truthTable) {
  if (!truthTable || !truthTable.rows) return '﻿';
  const headers = [
    ...truthTable.variables.map((v) => `输入_${v.label}`),
    ...truthTable.outputs.map((o) => `输出_${o.label}${o.activeLow ? '(引脚电平,0亮)' : ''}`)
  ];
  const lines = [headers.map(csvCell).join(',')];
  for (const row of truthTable.rows) {
    const cells = [
      ...truthTable.variables.map((v) => row.combo[v.id]),
      ...truthTable.outputs.map((o) => signalDisplay(row.outputs[o.id]))
    ];
    lines.push(cells.map(csvCell).join(','));
  }
  return '﻿' + lines.join('\r\n');
}

export function buildReportBundle(args) {
  const { markdown, filenameBase } = generateReportMarkdown(args);
  const html = generateReportHtml({ ...args, canvasSvg: args.canvasSvg });
  const csv = generateTruthTableCsv(args.truthTable);
  return {
    markdown,
    html,
    csv,
    filenameBase: `${filenameBase}-实验报告`
  };
}
