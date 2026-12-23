/**
 * Modal 弹窗系统与报告/真值表/帮助界面渲染模块（纯 DOM 模板与导出动作，状态通过 env 注入）。
 */

import { buildReportBundle } from '../core/report.js';
import { generateTruthTable, verifyExperiment, getSwitchVariables } from '../core/engine.js';
import { renderExportSvg } from './svg-renderer.js';

export function createModals(env) {
  const { $, dom, esc, state, toast } = env;
  // esc 同时供本模块内部使用，统一解构别名
  void $;

function downloadText(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openModal(kind, title, subtitle, bodyHtml, { narrow = false } = {}) {
  state.modalKind = kind;
  dom.modalTitle.textContent = title;
  dom.modalSubtitle.textContent = subtitle || '';
  dom.modalSubtitle.style.display = subtitle ? '' : 'none';
  dom.modalBox.classList.toggle('modal-narrow', narrow);
  dom.modalBody.innerHTML = bodyHtml;
  dom.modalBackdrop.hidden = false;
}

function closeModal() {
  state.modalKind = null;
  dom.modalBackdrop.hidden = true;
  dom.modalBody.innerHTML = '';
}

function getDefaultTruthVarIds() {
  const allInputs = getSwitchVariables(state.circuit);
  const ids = new Set(allInputs.map((v) => v.id));
  if (state.experiment?.defaultVariables) {
    const valid = state.experiment.defaultVariables.filter((id) => ids.has(id));
    if (valid.length) return valid;
  }
  return allInputs.slice(0, 9).map((v) => v.id);
}

function computeCurrentTruthTable() {
  const allInputs = getSwitchVariables(state.circuit);
  const ids = new Set(allInputs.map((v) => v.id));
  const vars = state.truthSelectedVars && state.truthSelectedVars.length
    ? state.truthSelectedVars.filter((id) => ids.has(id))
    : getDefaultTruthVarIds();
  state.truthSelectedVars = vars;
  state.truthData = generateTruthTable(state.circuit, {
    variableIds: vars,
    ttlPullUp: state.ttlPullUp,
    maxCombinations: 1024
  });
  return state.truthData;
}

function findCurrentLiveRowIndex(tt) {
  if (!tt?.rows?.length) return -1;
  const compMap = new Map(state.circuit.components.map((c) => [c.id, c]));
  return tt.rows.findIndex((row) => tt.variables.every((v) => Number(compMap.get(v.id)?.value) === row.combo[v.id]));
}

function openTruthModal() {
  computeCurrentTruthTable();
  state.truthSelectedRowIdx = findCurrentLiveRowIndex(state.truthData);
  renderTruthModalBody();
}

function renderTruthModalBody() {
  const tt = state.truthData;
  const allInputs = getSwitchVariables(state.circuit);
  const varSet = new Set(state.truthSelectedVars || []);
  const liveRowIdx = findCurrentLiveRowIndex(tt);

  const checksHtml = allInputs.length
    ? allInputs.map((v) => `
        <label class="var-chip">
          <input type="checkbox" name="truth-var-check" value="${esc(v.id)}" ${varSet.has(v.id) ? 'checked' : ''} data-change="truth-var-check">
          <span>${esc(v.label)}</span>
        </label>`).join('')
    : '<span class="muted small">画布上还没有逻辑开关（INPUT）。</span>';

  let tableHtml = '';
  if (tt.rows.length) {
    const head = `<tr><th>#</th>${tt.variables.map((v) => `<th>${esc(v.label)}</th>`).join('')}${tt.outputs.map((o) => `<th>${esc(o.label)}${o.activeLow ? '<br><span style="font-size:10px;color:#94a3b8">引脚电平</span>' : ''}</th>`).join('')}</tr>`;
    const body = tt.rows.map((row, idx) => {
      const cls = [idx === state.truthSelectedRowIdx ? 'selected-row' : '', idx === liveRowIdx ? 'current-live-row' : ''].filter(Boolean).join(' ');
      return `<tr data-row-idx="${idx}" class="${cls}" title="单击选中，双击把这组输入应用到画布开关">
        <td style="color:#64748b">${idx + 1}</td>
        ${tt.variables.map((v) => `<td>${row.combo[v.id]}</td>`).join('')}
        ${tt.outputs.map((o) => `<td class="${row.outputs[o.id] === '1' ? 'sig-1' : row.outputs[o.id] === '0' ? 'sig-0' : ''}">${esc(row.outputs[o.id])}</td>`).join('')}
      </tr>`;
    }).join('');
    tableHtml = `<div class="truth-table-wrap"><table class="truth-table" id="truth-table-el"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
  } else {
    tableHtml = `<div class="callout-warn callout">${esc(tt.message || '暂无可显示的真值表数据')}</div>`;
  }

  const verHtml = renderVerificationResultHtml(state.lastVerification);

  const body = `
    <div class="truth-controls">
      <div style="font-size:13px;font-weight:700;color:#e2e8f0">勾选参与枚举的逻辑开关（其余开关保持画布当前档位）</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn btn-sm btn-ghost" data-action="truth-preset-vars">实验默认变量</button>
        <button class="btn btn-sm btn-ghost" data-action="truth-all-vars">全选</button>
        <button class="btn btn-sm btn-outline" data-action="truth-refresh">生成 / 刷新真值表</button>
      </div>
    </div>
    <div class="var-checks">${checksHtml}</div>
    ${tt.message && tt.rows.length ? `<div class="callout-warn callout" style="margin-bottom:10px">${esc(tt.message)}</div>` : ''}
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:7px;font-size:12px;color:#94a3b8">
      <span>共 ${tt.totalCombinations} 种组合，已列出 ${tt.rows.length} 行 · <span style="color:#6ee7b7">绿色行</span>为画布当前开关状态</span>
      <span>💡 <b>双击任意一行</b>可将该组输入直接应用到画布开关</span>
    </div>
    ${tableHtml}
    <div class="btn-row" style="margin-top:12px;justify-content:space-between">
      <div style="display:flex;gap:7px;flex-wrap:wrap">
        <button class="btn btn-verify btn-sm" data-action="truth-run-verify">⚡ 运行实验功能自动验收</button>
        <button class="btn btn-sm btn-primary" id="truth-apply-row-btn" data-action="truth-apply-selected-row" ${state.truthSelectedRowIdx === null || state.truthSelectedRowIdx < 0 ? 'disabled' : ''}>应用选中行到开关</button>
      </div>
      <button class="btn btn-sm btn-outline" data-action="download-truth-csv" ${tt.rows.length ? '' : 'disabled'}>导出完整真值表 CSV</button>
    </div>
    <div id="verification-result-box" style="margin-top:12px">${verHtml}</div>`;

  openModal('truth', '真值表生成器 & 功能自动验收', '输出列显示指示灯引脚的真实逻辑电平（0=低电平，1=高电平，Z=浮空，X=未知/冲突）。对于“低电平点亮”的灯，0 代表点亮。', body);
}

function renderVerificationResultHtml(v) {
  if (!v) return '';
  const color = v.passed ? '#34d399' : '#fb7185';
  let inner = `<div style="font-weight:700;color:${color};font-size:13px">${v.passed ? '✅ 功能验收通过' : '❌ 功能验收未通过'}</div>
    <div style="font-size:12px;color:#cbd5e1;margin-top:5px;line-height:1.6">${esc(v.summary)}</div>`;

  if (v.kind === 'truth' && v.mismatches?.length) {
    inner += `<div class="truth-table-wrap" style="margin-top:8px;max-height:220px"><table class="truth-table"><thead><tr><th>出错行</th><th>输入组合</th><th>偏差详情</th></tr></thead><tbody>
      ${v.mismatches.map((m) => `<tr><td>第 ${m.row} 行</td><td style="text-align:left">${esc(m.inputDesc)}</td><td style="color:#fda4af;text-align:left;font-family:inherit">${esc(m.detail.join('；'))}</td></tr>`).join('')}
    </tbody></table></div>`;
  }
  if (v.kind === 'sequence' && v.trace?.length) {
    inner += `<div class="truth-table-wrap" style="margin-top:8px;max-height:260px"><table class="truth-table"><thead><tr><th>步</th><th>测试说明</th><th>期望电平</th><th>实测电平</th><th>结果</th></tr></thead><tbody>
      ${v.trace.map((t) => {
        const fmt = (obj) => Object.entries(obj || {}).map(([k, val]) => {
          const c = state.circuit.components.find((x) => x.id === k);
          return `${esc(c?.label || k)}=${esc(val)}`;
        }).join(', ');
        return `<tr><td>${t.index}</td><td style="font-family:inherit;text-align:left">${esc(t.note)}</td><td style="font-size:11px">${fmt(t.expect)}</td><td style="font-size:11px">${fmt(t.actual)}</td><td style="color:${t.pass ? '#34d399' : '#fb7185'}">${t.pass ? '✔' : '✘'}</td></tr>`;
      }).join('')}
    </tbody></table></div>`;
  }
  return `<div class="card" style="border-color:${color};background:rgba(15,23,42,0.7)">${inner}</div>`;
}

function runAndShowVerification() {
  if (!state.experiment) {
    const res = {
      passed: false,
      summary: '当前是自由搭建模式，未绑定固定课程的验收标准。你可以使用“真值表”检验自己的设计逻辑，或先在上方切换到一个内置实验后体验自动功能自检。'
    };
    state.lastVerification = res;
  } else {
    state.lastVerification = verifyExperiment(state.circuit, state.experiment, { ttlPullUp: state.ttlPullUp });
  }
  toast(state.lastVerification.passed ? state.lastVerification.summary : `自检结果：${state.lastVerification.summary}`, state.lastVerification.passed ? 'ok' : 'err');

  if (state.modalKind === 'truth') {
    const box = $('#verification-result-box');
    if (box) box.innerHTML = renderVerificationResultHtml(state.lastVerification);
  } else {
    renderVerificationModalOnly();
  }
}

function renderVerificationModalOnly() {
  const v = state.lastVerification;
  openModal('verify', state.experiment ? `${state.experiment.code} 功能自检结果` : '功能自检结果', '独立于接线步骤的自动逻辑功能验证（按实验验收标准逐组比对）', `
    <div style="max-width:820px;margin:0 auto">
      ${renderVerificationResultHtml(v)}
      <div class="btn-row" style="margin-top:16px;justify-content:center">
        ${!v.passed && state.experiment ? `<button class="btn btn-outline" data-action="assist-all">把剩余目标导线全部接好再试</button>` : ''}
        ${state.experiment ? `<button class="btn btn-primary" data-action="verify-retry">重新自检</button>` : ''}
        <button class="btn btn-ghost" data-action="close-modal">关闭</button>
      </div>
    </div>`, { narrow: false });
}

function buildReportContext() {
  const variableIds = getDefaultTruthVarIds();
  const tt = state.experiment ? generateTruthTable(state.circuit, { variableIds, ttlPullUp: state.ttlPullUp, maxCombinations: 1024 }) : generateTruthTable(state.circuit, { variableIds: variableIds.slice(0, 9), ttlPullUp: state.ttlPullUp, maxCombinations: 1024 });
  const verification = state.experiment ? verifyExperiment(state.circuit, state.experiment, { ttlPullUp: state.ttlPullUp }) : null;
  const canvasSvg = renderExportSvg(state.circuit, state.simulation, {
    title: state.experiment ? state.experiment.title : (state.circuit.title || '自由搭建电路')
  });
  const bundle = buildReportBundle({
    circuit: state.circuit,
    experiment: state.experiment,
    simulation: state.simulation,
    truthTable: tt,
    verification,
    meta: state.reportMeta,
    canvasSvg,
    canvasSvgFilename: `${bundleSvgFilename()}-电路图.svg`
  });
  state.reportBundle = bundle;
  state.reportTruth = tt;
  state.reportVerification = verification;
  return bundle;
}

function bundleSvgFilename() {
  return (state.experiment ? `${state.experiment.code}-${state.experiment.shortTitle}` : (state.circuit.title || '电路图'))
    .replace(/[\\/:*?"<>|\s]+/g, '-');
}

function openReportModal() {
  computeReportDefaultMeta();
  buildReportContext();
  renderReportModalBody();
}

function computeReportDefaultMeta() {
  if (!state.reportMeta.date) state.reportMeta.date = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function renderReportModalBody() {
  const b = state.reportBundle || buildReportContext();
  const m = state.reportMeta;
  const mdSrc = b.markdown.replace(/!\[[^\]]*\]\(\.\/([^)]+)\)/g, '（Markdown 图片引用：$1 —— 请与同名导出的 SVG 文件放在同一目录下）');

  const preview = state.reportPreviewTab === 'html'
    ? `<iframe class="report-iframe" id="report-preview-iframe" sandbox="allow-scripts allow-modals" title="实验报告预览"></iframe>`
    : `<pre class="report-md-pre">${esc(mdSrc)}</pre>`;

  openModal('report', '导出数字逻辑实验报告', '内置实验原理、BOM 器材清单、面包板接线清单、真值表、自动验收记录与排错表，一键转成课程作业', `
    <div class="report-grid">
      <div>
        <div class="field"><label>姓名</label><input class="input" data-report-meta="student" value="${esc(m.student)}" placeholder="填写姓名"></div>
        <div class="field"><label>学号</label><input class="input" data-report-meta="studentId" value="${esc(m.studentId)}" placeholder="填写学号"></div>
        <div class="field"><label>班级</label><input class="input" data-report-meta="className" value="${esc(m.className)}" placeholder="如：24 计科 1 班"></div>
        <div class="field"><label>实验日期</label><input class="input" data-report-meta="date" value="${esc(m.date)}"></div>
        <div class="field"><label>实验心得 / 现象记录</label><textarea class="input" data-report-meta="notes" placeholder="例如：刚开始把 74LS283 的 C0 脚漏接了，导致输出在低位进位时不对；后来通过 ERC 的输入悬空警告定位并补接了 GND……">${esc(m.notes)}</textarea></div>
        <button class="btn btn-sm btn-outline btn-block" data-action="report-refresh-preview">🔄 更新右侧预览</button>
        <div style="margin-top:14px;font-size:12px;color:#94a3b8;line-height:1.6">
          <b style="color:#cbd5e1">交作业推荐流程：</b><br>
          1. 下载「打印版 HTML」，双击用浏览器打开后点右上角按钮“另存为 PDF”；<br>
          2. 或下载「Markdown 报告」连同「电路图 SVG」放到同一文件夹提交。
        </div>
      </div>
      <div>
        <div class="report-preview-tabs">
          <button class="btn btn-sm ${state.reportPreviewTab === 'html' ? 'btn-primary' : 'btn-ghost'}" data-action="report-tab" data-tab="html">A4 排版预览（内嵌电路图）</button>
          <button class="btn btn-sm ${state.reportPreviewTab === 'md' ? 'btn-primary' : 'btn-ghost'}" data-action="report-tab" data-tab="md">Markdown 文本预览</button>
        </div>
        ${preview}
      </div>
    </div>
    <div class="btn-row" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);justify-content:space-between">
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-primary btn-sm" data-action="download-report-html">⬇ 下载打印版 HTML（可转 PDF）</button>
        <button class="btn btn-outline btn-sm" data-action="download-report-md">⬇ 下载 Markdown (.md)</button>
        <button class="btn btn-outline btn-sm" data-action="download-report-svg">⬇ 下载电路图 (.svg)</button>
        <button class="btn btn-ghost btn-sm" data-action="download-report-csv">⬇ 真值表 CSV</button>
        <button class="btn btn-ghost btn-sm" data-action="download-project-json">⬇ 工程 JSON</button>
      </div>
    </div>`);

  const iframe = $('#report-preview-iframe');
  if (iframe) iframe.srcdoc = b.html;
}

function openFileModal() {
  openModal('file', '工程文件与本地存储', '工程可随时导出为 JSON 备份或分享；工作台也会在本机浏览器自动保存当前画布', `
    <div class="help-grid">
      <div class="card">
        <div class="card-title">💾 备份与分享工程</div>
        <p class="card-text">导出标准 JSON 文件（含所有元件坐标、标签、开关初值和全部导线连接），在任何装有 LogicLab Studio 的电脑上都能原样恢复。</p>
        <div class="btn-row">
          <button class="btn btn-primary btn-sm" data-action="download-project-json">下载工程 .json</button>
          <button class="btn btn-outline btn-sm" data-action="trigger-import-json">从文件导入 JSON…</button>
        </div>
      </div>
      <div class="card">
        <div class="card-title">🧹 画布管理</div>
        <p class="card-text">新建空白画布（可从零搭建自己的电路），或重新载入当前课程实验模板。</p>
        <div class="btn-row">
          <button class="btn btn-outline btn-sm" data-action="modal-new-blank">新建空白画布</button>
          ${state.experiment ? `<button class="btn btn-ghost btn-sm" data-action="modal-reload-current">重载当前实验模板</button>` : ''}
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-title">🗂 当前工程信息</div>
      <dl class="kv-list">
        <dt>工程标题</dt><dd>${esc(state.circuit.title || '')}</dd>
        <dt>关联实验</dt><dd>${state.experiment ? `${esc(state.experiment.code)} ${esc(state.experiment.title)}` : '自由搭建（无绑定模板）'}</dd>
        <dt>元件 / 导线数量</dt><dd>${state.circuit.components.length} / ${state.circuit.wires.length}</dd>
        <dt>自动保存机制</dt><dd>每次修改后约 0.7 秒自动写入浏览器 localStorage，刷新页面不丢失</dd>
      </dl>
    </div>`, { narrow: false });
}

function openHelpModal() {
  openModal('help', 'LogicLab Studio 快速上手指南', '专为 74LS 数字逻辑课程设计：既能在电脑上学懂原理，又能直接指导面包板接线', `
    <div class="help-grid">
      <div class="card">
        <div class="card-title">🚀 3 分钟上手</div>
        <ol style="padding-left:18px;margin:6px 0;line-height:1.75;font-size:12.5px;color:#cbd5e1">
          <li>顶部下拉框选一个实验（推荐从 <b>EXP-01 74LS00 与非门</b> 或 <b>EXP-05 74LS283</b> 开始）。</li>
          <li>点顶部 <b>闯关接线</b>，画布只剩芯片和开关，没有任何导线。</li>
          <li>左侧点第 1 步，画布会用<b>青色流动虚线</b>画出这一步要接哪根线；照着提示点击两端引脚即可连线。</li>
          <li>连线过程中，右侧 <b>诊断</b> 页会实时指出未供电、输入悬空、短路等问题；接完点顶部 <b>⚡ 功能自检</b> 验证逻辑。</li>
          <li>全部通过后点 <b>导出实验报告</b>，填好姓名学号一键导出排版完整的报告。</li>
        </ol>
      </div>
      <div class="card">
        <div class="card-title">🖱️ 画布操作与快捷键</div>
        <table class="shortcut-table">
          <tr><td>连线（方式一）</td><td>点击起点引脚 → 再点击终点引脚</td></tr>
          <tr><td>连线（方式二）</td><td>按住引脚圆点直接拖拽到目标引脚松开</td></tr>
          <tr><td>切换开关 0 / 1</td><td>点击开关卡片本体（绿色高亮表示 1）</td></tr>
          <tr><td>高亮整个电气网络</td><td>单击导线 或 点击引脚速查表的某一行</td></tr>
          <tr><td>拆开某引脚的全部线</td><td>双击引脚圆点，或在引脚上点右键</td></tr>
          <tr><td>删除导线</td><td>右键点击导线，或选中导线按 <kbd>Del</kbd></td></tr>
          <tr><td>撤销 / 重做</td><td><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd></td></tr>
          <tr><td>复制 / 镜像元件</td><td><kbd>Ctrl</kbd>+<kbd>D</kbd> / <kbd>F</kbd>（开关/灯）</td></tr>
          <tr><td>画布缩放 / 平移</td><td>滚轮缩放 / 按住空白区域拖动</td></tr>
          <tr><td>适应全部元件</td><td>快捷键 <kbd>0</kbd> 或点击缩放百分比</td></tr>
          <tr><td>取消正在进行的连线</td><td><kbd>Esc</kbd> 或点击画布空白处</td></tr>
        </table>
      </div>
    </div>
    <div class="help-grid" style="margin-top:12px">
      <div class="card">
        <div class="card-title">🔌 看懂画布上的标注</div>
        <ul style="padding-left:18px;margin:6px 0;line-height:1.8;font-size:12.5px;color:#cbd5e1">
          <li><b>DIP 缺口朝上</b>：左上角是 1 脚，沿左侧往下数，再绕到右下角往上数（14 脚芯片右上角是 14 脚，16 脚芯片右上角是 16 脚）。</li>
          <li><b>引脚号与信号名</b>：圆点上方蓝色小数字是脚号；芯片内部文字是数据手册信号名；带<b>上横线</b>（如 G2A̅）代表低电平有效。</li>
          <li><b>同色圆点</b>：芯片引脚名旁边的彩色小圆点用来标记“这几个引脚属于<b>同一个内部逻辑门</b>”。例如 74LS00 的 1、2 脚和 3 脚都是蓝色点，同属 1 号门！</li>
          <li><b>导线颜色</b>：红＝高电平 1，蓝＝低电平 0，灰色虚线＝浮空 Z（没接东西），琥珀色流动虚线＝X（冲突或不定）。</li>
          <li><b>低电平点亮 LED</b>：标签下方有绿色“低电平点亮”字样时，引脚为 <b>0 灯亮、1 灯灭</b>（对应 74LS138 等低有效输出在实验箱上的真实表现）。</li>
        </ul>
      </div>
      <div class="card">
        <div class="card-title">⚡ 面包板实物实验安全与排错铁律</div>
        <ul style="padding-left:18px;margin:6px 0;line-height:1.8;font-size:12.5px;color:#cbd5e1">
          <li><b>先断电、再插线、后通电</b>：带电插拔导线容易瞬间短路烧芯片。</li>
          <li><b>先供电后信号</b>：通电前确认每片芯片 VCC（14 脚或 16 脚）接 +5V、GND（7 脚或 8 脚）接电源地，万用表测一下芯片两脚间电压。</li>
          <li><b>输入不许悬空</b>：不用的逻辑门输入、不用的触发器控制端要接固定高/低电平（参考右侧“引脚速查”的闲置脚建议）。</li>
          <li><b>输出不直接互连</b>：两个门的输出脚绝对不能连在一起，只能用导线把“一个输出”连到“一个或多个输入”。</li>
          <li><b>交叉核对法</b>：实物接好后，用本工具左侧「实物接线单」一根一根打勾核对，可大幅减少 80% 的低级接线错误。</li>
        </ul>
      </div>
    </div>`);
}

  return {
    downloadText,
    openModal,
    closeModal,
    getDefaultTruthVarIds,
    computeCurrentTruthTable,
    findCurrentLiveRowIndex,
    openTruthModal,
    renderTruthModalBody,
    renderVerificationResultHtml,
    runAndShowVerification,
    renderVerificationModalOnly,
    buildReportContext,
    bundleSvgFilename,
    openReportModal,
    computeReportDefaultMeta,
    renderReportModalBody,
    openFileModal,
    openHelpModal
  };
}
