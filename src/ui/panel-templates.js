/**
 * 左侧面板（实验向导 / 元件库 / 实物接线单）与右侧面板（诊断 / 引脚速查 / 属性）HTML 模板渲染器。
 * 从 app.js 抽出的纯字符串模板模块：通过 env 注入共享的 state 与格式化小工具，函数体与主控制器解耦。
 */

import { COMPONENTS, PALETTE_ITEMS, getComponentDef, getPinDef } from '../core/chips.js';
import { pinKey } from '../core/geometry.js';
import { isConnectionPresent } from '../core/model.js';
import { EXPERIMENTS, computeStepProgress } from '../core/experiments.js';
import { renderPinoutDiagram } from './svg-renderer.js';

export function createPanelTemplates(env) {
  const { $, state, esc, pinRefLabel, roleLabel, signalBadgeHtml, signalShort } = env;

function renderGuideHtml() {
  const exp = state.experiment;
  if (!exp) {
    return `
      <div class="card">
        <div class="card-title">当前为自由搭建模式</div>
        <p class="card-text">画布上的电路未绑定固定课程模板。你可以自由搭建、连线、运行 ERC 电气规则检查、生成真值表并导出实验报告。</p>
        <div class="btn-row">
          <button class="btn btn-sm btn-primary" data-action="open-picker-blank-back">浏览 8 个内置实验</button>
        </div>
      </div>
      ${renderCustomExperimentPickerHtml()}
      <details class="info-details" open>
        <summary>排错五步法（实物/仿真通用）</summary>
        <div class="details-body">
          <ol>
            <li><b>看电源</b>：每片芯片 VCC 与 GND 是否都接了？报错列表里“未供电”优先解决。</li>
            <li><b>看使能</b>：74LS138 的 G1 是否为 1、G2A/G2B 是否为 0？74LS283 的 C0 是否悬空？</li>
            <li><b>看输入</b>：诊断台中所有“输入悬空”警告清零，确保每个输入都有确定来源。</li>
            <li><b>看片内门分组</b>：同色圆点才是同一个门，别把 1 号门的输出连到 3 号门的输入。</li>
            <li><b>看输出</b>：确认没有把两个芯片的输出脚直接短接（输出顶牛会报红错）。</li>
          </ol>
        </div>
      </details>`;
  }

  const prog = computeStepProgress(state.circuit, exp);
  let currentGroup = '';
  const stepsHtml = prog.statuses.map((s) => {
    let groupHtml = '';
    if (s.group !== currentGroup) {
      currentGroup = s.group;
      groupHtml = `<div class="stage-label">${esc(s.group)}</div>`;
    }
    const isActive = state.activeStepId === s.id;
    const pairList = s.pairs.map(([a, b]) => {
      const ok = isConnectionPresent(state.circuit, [a, b]);
      return `<span style="display:inline-block;margin:2px 4px 2px 0;font-size:10.5px;color:${ok ? '#6ee7b7' : '#93c5fd'}" title="点击查看该连接">${ok ? '✓' : '○'} ${esc(pinRefLabel(state.circuit, a[0], a[1]).replace('（', ' '))} → ${esc(pinRefLabel(state.circuit, b[0], b[1]).replace('（', ' '))}</span>`;
    }).join('');

    return `${groupHtml}
      <div class="step-card ${s.completed ? 'completed' : ''} ${isActive ? 'active' : ''}" data-action="pick-step" data-id="${esc(s.id)}">
        <div class="step-head">
          <div class="step-check">✓</div>
          <div style="flex:1;min-width:0">
            <div class="step-title">${s.index + 1}. ${esc(s.title)}</div>
            <div style="font-size:10.5px;color:#94a3b8;margin-top:2px">已完成 ${s.donePairs}/${s.totalPairs} 根目标连接</div>
          </div>
        </div>
        ${isActive ? `
          <div class="step-body">${esc(s.detail)}</div>
          <div style="margin-top:6px">${pairList}</div>
          ${s.tip ? `<div class="step-tip">💡 ${esc(s.tip)}</div>` : ''}
          <div class="step-actions">
            <button class="btn btn-sm ${s.completed ? 'btn-ghost' : 'btn-primary'}" data-action="assist-step" data-id="${esc(s.id)}" data-stop="1">${s.completed ? '补全本步' : '帮我连好本步'}</button>
            <button class="btn btn-sm btn-ghost" data-action="center-step" data-id="${esc(s.id)}" data-stop="1">定位元件</button>
          </div>` : ''}
      </div>`;
  }).join('');

  return `
    <div class="card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px">
        <span class="badge">${esc(exp.code)} · ${esc(exp.category)}</span>
        <span class="badge level-${esc(exp.level)}">${esc(exp.level)}</span>
      </div>
      <h3 style="margin:0 0 6px;font-size:15px;color:#f8fafc;line-height:1.4">${esc(exp.title)}</h3>
      <p class="card-text">${esc(exp.summary)}</p>
      <div class="progress-track"><div class="progress-fill" style="width:${prog.percent}%"></div></div>
      <div style="display:flex;justify-content:space-between;font-size:11.5px;color:#94a3b8">
        <span>接线进度：${prog.connectedPairs}/${prog.totalPairs} 根</span>
        <span>${prog.percent}%</span>
      </div>
      ${state.mode === 'practice'
        ? `<div class="callout-tip callout">闯关模式：画布<b>只有元件、0 根导线</b>。点击任意步骤，画布会用<b>青色流动虚线</b>画出该步待连导线并用光环标出目标引脚；你可以手动连线，或点“帮我连好本步”单步学习。</div>`
        : `<div class="callout-tip callout">演示模式：完整电路已接好。点击“闯关接线”可从 0 根线开始自己动手练，向导会逐步高亮提示。</div>`}
      <div class="btn-row">
        <button class="btn btn-sm btn-outline" data-action="switch-mode" data-mode="${state.mode === 'demo' ? 'practice' : 'demo'}">${state.mode === 'demo' ? '进入闯关接线（清空导线）' : '切回完整演示电路'}</button>
        ${state.mode === 'practice' && prog.connectedPairs < prog.totalPairs ? `<button class="btn btn-sm btn-ghost" data-action="assist-all">全部代连演示</button>` : ''}
      </div>
      ${exp.defaultValuesHint ? `<div style="margin-top:8px;font-size:11.5px;color:#fde68a;line-height:1.55">🎚️ ${esc(exp.defaultValuesHint)}</div>` : ''}
    </div>

    ${stepsHtml}

    <details class="info-details">
      <summary>实验目的与原理详解</summary>
      <div class="details-body">
        <b>实验目的：</b>
        <ul>${exp.objectives.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>
        <b>工作原理：</b>
        <p style="margin:4px 0 8px">${esc(exp.principle)}</p>
        <b>核心表达式：</b>
        <div>${exp.formulas.map((f) => `<span class="code-pill">${esc(f)}</span>`).join('')}</div>
      </div>
    </details>

    <details class="info-details">
      <summary>常见故障排查对照表（实验卡壳必看）</summary>
      <div class="details-body">
        ${exp.commonMistakes.map((m, i) => `
          <div style="border:1px solid #22324f;border-radius:7px;padding:8px;margin-bottom:7px;background:#0e192d">
            <div style="font-weight:700;color:#fda4af">现象 ${i + 1}：${esc(m.symptom)}</div>
            <div style="margin-top:4px;color:#cbd5e1">原因：${esc(m.cause)}</div>
            <div style="margin-top:4px;color:#6ee7b7">解决：${esc(m.fix)}</div>
          </div>`).join('')}
      </div>
    </details>

    <details class="info-details">
      <summary>课后思考与拓展挑战</summary>
      <div class="details-body">
        <ol>${exp.extensions.map((e) => `<li>${esc(e)}</li>`).join('')}</ol>
      </div>
    </details>`;
}

function renderCustomExperimentPickerHtml() {
  return `
    <div class="palette-group-title">快速载入内置课程实验</div>
    <div class="card" style="padding:8px">
      ${EXPERIMENTS.map((e) => `
        <button class="btn btn-ghost btn-sm btn-block" style="justify-content:flex-start;margin-bottom:4px;white-space:normal;height:auto;padding:7px 8px;text-align:left" data-action="load-exp-card" data-id="${e.id}">
          <span class="badge gray">${e.code.slice(-2)}</span> ${esc(e.shortTitle)}
        </button>`).join('')}
    </div>`;
}

function renderPaletteHtml() {
  const groups = [
    { title: '信号源、电源与指示灯', items: PALETTE_ITEMS.filter((t) => ['INPUT', 'CLOCK', 'VCC', 'GND', 'LED'].includes(t)) },
    { title: '中小规模逻辑门（SSI · DIP-14）', items: PALETTE_ITEMS.filter((t) => ['74LS00', '74LS04', '74LS08', '74LS32', '74LS86', '74LS20'].includes(t)) },
    { title: '中规模组合与时序器件（MSI）', items: PALETTE_ITEMS.filter((t) => ['74LS138', '74LS283', '74LS74'].includes(t)) }
  ];

  return `
    <div class="card">
      <div class="card-title">自由搭建工具箱</div>
      <p class="card-text">点击下方任意元件即可添加到画布（自动避开重叠位置）。添加后在画布上拖动摆位、点击引脚连线。</p>
      <div class="btn-row">
        <button class="btn btn-sm btn-outline btn-block" data-action="new-blank">＋ 新建空白画布</button>
      </div>
    </div>
    ${groups.map((g) => `
      <div class="palette-group-title">${esc(g.title)}</div>
      <div class="palette-grid">
        ${g.items.map((type) => {
          const def = getComponentDef(type);
          const tag = def.pinCount ? `${def.pinCount}脚` : def.package;
          return `<button class="palette-item" data-action="add-comp" data-type="${esc(type)}" title="${esc(def.summary)}">
            <div class="palette-name">${esc(def.name)}</div>
            <div class="palette-title">${esc(def.title)}</div>
            <div class="palette-meta">${esc(tag)} · 点击添加</div>
          </button>`;
        }).join('')}
      </div>`).join('')}
    ${renderCustomExperimentPickerHtml()}`;
}

function renderWiringListHtml() {
  const { checklist } = { checklist: buildChecklistClient() };
  const total = checklist.length;
  const done = checklist.filter((r) => state.wiringChecked[r.id]).length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  return `
    <div class="card">
      <div class="card-title">实物面包板接线对照单</div>
      <p class="card-text">按<b>“先电源地 → 再输入 → 后级联 → 最后输出”</b>规范排序。如果你在实验室真面包板上对照接线，每插好一根线就勾一下前面方框打卡！</p>
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      <div style="display:flex;justify-content:space-between;font-size:11.5px;color:#94a3b8">
        <span>实物核对进度：${done}/${total}</span>
        <span>${pct}%</span>
      </div>
      <p style="margin:8px 0 0;font-size:11px;color:#fcd34d">⚠️ 实物接线请务必在<b>断开电源</b>状态下插线，全部核对无误后再通电！</p>
    </div>
    ${total === 0 ? '<p class="muted small" style="text-align:center;padding:20px 0">当前还没有导线。请先连线或切回“演示模式”。</p>' : ''}
    ${checklist.map((r) => `
      <div class="wire-row ${state.wiringChecked[r.id] ? 'checked' : ''}">
        <input type="checkbox" data-action="check-wire" data-id="${esc(r.id)}" ${state.wiringChecked[r.id] ? 'checked' : ''} title="我已在实物面包板上接好这根线">
        <div class="wire-row-main" data-action="locate-wire" data-id="${esc(r.id)}" style="cursor:pointer" title="点击在画布上高亮这根导线所在的整个网络">
          <div><span class="badge gray" style="font-size:10px;padding:1px 6px">${r.category}</span></div>
          <div style="margin-top:4px"><span class="wire-endpoint">${esc(r.from)}</span></div>
          <div style="color:#64748b;font-size:11px;padding-left:4px">↓</div>
          <div><span class="wire-endpoint">${esc(r.to)}</span></div>
          <div class="wire-meta">当前电平 ${signalBadgeHtml(r.signal)}</div>
        </div>
      </div>`).join('')}`;
}

function buildChecklistClient() {
  const sim = state.simulation;
  const categorize = (w) => {
    const ends = [w.from, w.to].map((e) => {
      const c = state.circuit.components.find((x) => x.id === e.comp);
      const pd = c ? getPinDef(c, e.pin) : null;
      return { comp: c, pd };
    });
    if (ends.some(({ comp, pd }) => comp && (comp.type === 'VCC' || comp.type === 'GND' || pd?.role === 'vcc' || pd?.role === 'gnd'))) return { key: 0, label: '供电/接地' };
    if (ends.some(({ comp }) => comp && (comp.type === 'INPUT' || comp.type === 'CLOCK'))) return { key: 1, label: '输入信号' };
    if (ends.some(({ comp }) => comp && comp.type === 'LED')) return { key: 3, label: '输出指示' };
    return { key: 2, label: '内部级联' };
  };
  const rows = state.circuit.wires.map((w) => {
    const cat = categorize(w);
    return {
      id: w.id,
      catKey: cat.key,
      category: cat.label,
      from: pinRefLabel(state.circuit, w.from.comp, w.from.pin),
      to: pinRefLabel(state.circuit, w.to.comp, w.to.pin),
      signal: sim?.pinValues?.[pinKey(w.from.comp, w.from.pin)] || 'Z',
      a: `${w.from.comp}:${w.from.pin}`,
      b: `${w.to.comp}:${w.to.pin}`
    };
  });
  rows.sort((x, y) => x.catKey - y.catKey || x.a.localeCompare(y.a) || x.b.localeCompare(y.b));
  return rows.map((r, i) => ({ ...r, seq: i + 1 }));
}

/* ==================== 右侧栏渲染 ==================== */


function renderDiagnosticsHtml() {
  const sim = state.simulation;
  const s = sim.summary;
  const sevOrder = { error: 0, warning: 1, info: 2 };
  const diags = sim.diagnostics.slice().sort((a, b) => (sevOrder[a.severity] ?? 3) - (sevOrder[b.severity] ?? 3));

  return `
    <div class="diag-summary-grid">
      <div class="diag-stat"><div class="diag-stat-num" style="color:${s.errors ? '#fb7185' : '#6ee7b7'}">${s.errors}</div><div class="diag-stat-label">错误 Error</div></div>
      <div class="diag-stat"><div class="diag-stat-num" style="color:${s.warnings ? '#fcd34d' : '#cbd5e1'}">${s.warnings}</div><div class="diag-stat-label">警告 Warning</div></div>
      <div class="diag-stat"><div class="diag-stat-num" style="color:#7dd3fc">${s.infos}</div><div class="diag-stat-label">提示 Info</div></div>
    </div>
    ${s.errors === 0 && s.warnings === 0 ? `
      <div class="callout-ok callout" style="margin-bottom:10px">
        <b>✔ 电气接线健康！</b><br>
        ${s.infos ? '无错误与警告，仅有少量提示信息（展开下方查看优化建议）。' : '所有芯片供电正常、无输入悬空、无输出冲突、无组合环路。'}
      </div>` : ''}
    ${diags.map((d) => {
      const origIdx = sim.diagnostics.findIndex((x) => x.id === d.id);
      const icon = d.severity === 'error' ? '❌' : d.severity === 'warning' ? '⚠️' : 'ℹ️';
      return `
        <div class="diag-card ${esc(d.severity)}">
          <div class="diag-title">${icon} ${esc(d.title)}</div>
          <div class="diag-msg">${esc(d.message)}</div>
          <div class="diag-hint">💡 怎么修：${esc(d.hint)}</div>
          <div class="btn-row" style="margin-top:8px">
            <button class="btn btn-sm btn-outline" data-action="locate-diag" data-idx="${origIdx}">🎯 在画布上定位问题</button>
          </div>
        </div>`;
    }).join('')}
    <div class="card" style="margin-top:12px">
      <div class="card-title">什么是 ERC 电气规则检查？</div>
      <p class="card-text">ERC 检查<b>与逻辑功能无关的物理接线规范</b>：比如芯片有没有接 +5V 和 GND、输入脚有没有悬空、两个输出有没有“顶牛”短接、+5V 和地有没有直接短接。通过 ERC 只代表“硬件接线合法”，还需点击顶部 <b>⚡ 功能自检</b> 验证逻辑真值表是否符合设计要求。</p>
    </div>`;
}

function renderPinoutHtml() {
  const types = Object.values(COMPONENTS).filter((d) => d.pinCount);
  if (!types.some((d) => d.type === state.pinoutType)) state.pinoutType = '74LS00';
  const def = getComponentDef(state.pinoutType);
  const instances = state.circuit.components.filter((c) => c.type === state.pinoutType);
  let inst = instances.find((c) => c.id === state.pinoutInstanceId) || instances[0] || null;
  if (inst && state.pinoutInstanceId !== inst.id) state.pinoutInstanceId = inst.id;

  const pwr = inst ? state.simulation.componentPower[inst.id] : null;

  return `
    <div class="chip-pills">
      ${types.map((d) => `<button class="chip-pill ${d.type === state.pinoutType ? 'active' : ''}" data-action="pick-pinout-chip" data-type="${esc(d.type)}">${esc(d.name.replace('74LS', 'LS'))}</button>`).join('')}
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px">
        <div>
          <div style="font-size:17px;font-weight:800;font-family:Consolas,monospace;color:#67e8f9">${esc(def.name)}</div>
          <div style="font-size:12px;font-weight:600;color:#e2e8f0;margin-top:2px">${esc(def.title)} · ${esc(def.package)}</div>
        </div>
      </div>
      <p class="card-text" style="margin-top:8px">${esc(def.summary)}</p>

      <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px">
        <div>
          <label style="font-size:11.5px;color:#94a3b8;display:block;margin-bottom:4px">画布中对应的芯片实例</label>
          <select class="input" id="pinout-instance-select" data-change="pinout-instance">
            ${instances.length ? instances.map((c) => `<option value="${esc(c.id)}" ${inst && c.id === inst.id ? 'selected' : ''}>${esc(c.label)}（画布坐标 ${Math.round(c.x)}, ${Math.round(c.y)}）</option>`).join('') : '<option value="">（当前画布暂无此型号芯片）</option>'}
          </select>
        </div>
        <label class="toggle-label" style="margin-left:0">
          <input type="checkbox" id="pinout-live-check" data-change="pinout-live" ${state.pinoutLive ? 'checked' : ''}>
          <span>在引脚图上叠加实时逻辑电平（0 / 1 / Z / X）</span>
        </label>
      </div>
      ${inst && pwr ? `<div class="callout ${pwr.powered ? 'callout-ok' : 'callout-danger'}">供电状态：${pwr.powered ? '✔ 已正常供电（VCC=H, GND=L）' : `✖ 未正常供电（VCC=${pwr.vcc}，GND=${pwr.gnd}）——请先检查电源线！`}</div>` : ''}
    </div>

    <div class="pinout-svg-wrap">
      ${renderPinoutDiagram(def, {
        instanceLabel: inst ? inst.label : '',
        live: Boolean(inst && state.pinoutLive),
        pinSignals: inst && state.simulation
          ? Object.fromEntries(def.pins.map((p) => [p.num, state.simulation.pinValues[pinKey(inst.id, p.num)] || 'Z']))
          : null
      })}
    </div>

    <div class="callout-tip callout"><b>🧠 记忆口诀：</b>${esc(def.pinsTip)}</div>
    ${def.formula ? `<div class="card" style="margin-top:10px"><div class="card-title">逻辑功能表达式</div><span class="code-pill">${esc(def.formula)}</span></div>` : ''}
    ${def.pitfall ? `<div class="callout-danger callout" style="margin-bottom:10px"><b>⚠️ 新手高频踩坑：</b><br>${esc(def.pitfall)}</div>` : ''}
    <div class="card">
      <div class="card-title">未使用引脚规范处理</div>
      <p class="card-text">${esc(def.unusedAdvice)}</p>
    </div>

    <div class="card">
      <div class="card-title">逐引脚功能与实时状态表</div>
      <p class="card-text" style="font-size:11px">点击任意一行，可在画布上高亮该引脚所在的网络${inst ? `（实例 ${esc(inst.label)}）` : ''}。</p>
      <table class="pin-table">
        <thead><tr><th>脚</th><th>名称</th><th>类型</th>${inst && state.pinoutLive ? '<th>电平</th>' : ''}<th>说明</th></tr></thead>
        <tbody>
          ${def.pins.slice().sort((a, b) => a.num - b.num).map((p) => {
            const sig = inst && state.simulation ? state.simulation.pinValues[pinKey(inst.id, p.num)] : null;
            return `<tr data-action="pinout-pin-net" data-pin="${p.num}" style="cursor:pointer" title="${esc(p.desc)}">
              <td style="font-family:Consolas,monospace;font-weight:700;color:#93c5fd">${p.num}</td>
              <td style="font-weight:700;white-space:nowrap">${p.activeLow ? `<span style="text-decoration:overline">${esc(p.name)}</span>` : esc(p.name)}</td>
              <td style="color:#94a3b8;white-space:nowrap">${roleLabel(p.role)}</td>
              ${inst && state.pinoutLive ? `<td>${signalBadgeHtml(sig)}</td>` : ''}
              <td style="color:#b8c7de;line-height:1.45">${esc(p.desc)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderInspectorHtml() {
  const circuit = state.circuit;
  const comp = circuit.components.find((c) => c.id === state.selectedCompId);
  const wire = circuit.wires.find((w) => w.id === state.selectedWireId);

  const statsCard = `
    <div class="card">
      <div class="card-title">画布概览</div>
      <dl class="kv-list">
        <dt>元件总数</dt><dd>${circuit.components.length}</dd>
        <dt>导线总数</dt><dd>${circuit.wires.length}</dd>
        <dt>开关（INPUT）</dt><dd>${circuit.components.filter((c) => c.type === 'INPUT').length}</dd>
        <dt>指示灯（LED）</dt><dd>${circuit.components.filter((c) => c.type === 'LED').length}</dd>
        <dt>集成电路（IC）</dt><dd>${circuit.components.filter((c) => c.type.startsWith('74')).length}</dd>
      </dl>
      <p class="card-text" style="margin-top:10px;font-size:11.5px">点击画布上的任意<b>芯片、开关、指示灯或导线</b>，这里会显示它的详细属性、实时电平和可执行操作。</p>
      <div class="btn-row">
        <button class="btn btn-sm btn-outline btn-block" data-action="select-diagnostics-tab">查看全部 ERC 电气诊断</button>
      </div>
    </div>`;

  if (wire) {
    const sig = state.simulation.pinValues[pinKey(wire.from.comp, wire.from.pin)];
    return `
      <div class="card">
        <div class="card-title">已选中：一根导线</div>
        <dl class="kv-list">
          <dt>起点引脚</dt><dd>${esc(pinRefLabel(circuit, wire.from.comp, wire.from.pin))}</dd>
          <dt>终点引脚</dt><dd>${esc(pinRefLabel(circuit, wire.to.comp, wire.to.pin))}</dd>
          <dt>网络电平</dt><dd>${signalShort(sig)}</dd>
        </dl>
        <div class="btn-row">
          <button class="btn btn-sm btn-primary btn-block" data-action="select-wire-net" data-id="${esc(wire.id)}">高亮这条网络的全体引脚</button>
          <button class="btn btn-sm btn-outline btn-block" data-action="locate-wire" data-id="${esc(wire.id)}">定位该导线两端元件</button>
          <button class="btn btn-sm btn-ghost btn-block" data-action="delete-selected" style="color:#fda4af">🗑 删除这根导线 (Del)</button>
        </div>
      </div>
      ${statsCard}`;
  }

  if (!comp) return statsCard;

  const def = getComponentDef(comp.type);
  let typeSpecific = '';
  if (comp.type === 'INPUT') {
    typeSpecific = `
      <div class="field">
        <label>当前开关档位（点击画布中的开关也可切换）</label>
        <div class="segmented" style="width:100%">
          <button type="button" class="seg-btn ${comp.value === 0 ? 'active' : ''}" style="flex:1" data-action="set-switch-value" data-val="0">0（低电平 L）</button>
          <button type="button" class="seg-btn ${comp.value === 1 ? 'active' : ''}" style="flex:1" data-action="set-switch-value" data-val="1">1（高电平 H）</button>
        </div>
      </div>`;
  } else if (comp.type === 'CLOCK') {
    typeSpecific = `
      <div class="field">
        <label>时钟频率（Hz）—— 自动时钟开启时生效</label>
        <select class="input" data-change="clock-frequency">
          ${[0.5, 1, 2, 5, 10].map((f) => `<option value="${f}" ${Number(comp.frequency) === f ? 'selected' : ''}>${f} Hz（每 ${(1 / f).toFixed(f < 1 ? 1 : 0)} 秒一个周期）</option>`).join('')}
        </select>
      </div>
      <div class="btn-row"><button class="btn btn-sm btn-outline btn-block" data-action="toggle-selected-comp">手动翻转时钟电平（当前 ${comp.value}）</button></div>`;
  } else if (comp.type === 'LED') {
    const ls = state.simulation.ledStates[comp.id];
    typeSpecific = `
      <div class="callout ${ls.lit ? 'callout-ok' : 'callout-tip'}">
        当前灯珠状态：<b>${ls.lit === true ? '点亮中 💡' : ls.lit === false ? '熄灭' : '不确定（引脚电平为 Z 或 X）'}</b><br>
        引脚逻辑电平：${signalBadgeHtml(ls.signal)}（${signalShort(ls.signal)}）
      </div>
      <label class="toggle-label" style="margin:10px 0 4px;display:flex">
        <input type="checkbox" data-change="led-activelow" ${comp.activeLow ? 'checked' : ''}>
        <span>低电平点亮（共阳接法，如 74LS138 的 Y 输出为 0 时灯亮）</span>
      </label>`;
  }

  let pinTable = '';
  if (def.category === 'ic') {
    const pwr = state.simulation.componentPower[comp.id];
    pinTable = `
      <div class="callout ${pwr?.powered ? 'callout-ok' : 'callout-danger'}">
        ${pwr?.powered
          ? `✔ 芯片供电正常（${def.vccPin}脚 VCC = H，${def.gndPin}脚 GND = L）`
          : `✖ 芯片未正常供电！${def.vccPin}脚 VCC=${pwr?.vcc}，${def.gndPin}脚 GND=${pwr?.gnd}。请先将 VCC 接 +5V、GND 接 GND。`}
      </div>
      <div class="field" style="margin-top:10px">
        <label>实时引脚电平与连接状态（点击行高亮网络）</label>
        <div style="max-height:300px;overflow-y:auto;border:1px solid var(--border);border-radius:8px">
          <table class="pin-table">
            <thead><tr><th>脚号</th><th>引脚</th><th>电平</th><th>连线</th></tr></thead>
            <tbody>
              ${def.pins.map((p) => {
                const sig = state.simulation.pinValues[pinKey(comp.id, p.num)] || 'Z';
                const wCount = circuit.wires.filter((w) => (w.from.comp === comp.id && w.from.pin === p.num) || (w.to.comp === comp.id && w.to.pin === p.num)).length;
                const tag = p.role === 'nc' ? '<span class="muted" style="font-size:10px">NC</span>' : `${wCount} 根`;
                return `<tr data-action="inspector-pin-net" data-pin="${p.num}" style="cursor:pointer" title="${esc(p.desc)}">
                  <td style="font-family:Consolas,monospace;color:#93c5fd;font-weight:700">${p.num}</td>
                  <td>${p.activeLow ? `<span style="text-decoration:overline">${esc(p.name)}</span>` : esc(p.name)}</td>
                  <td>${signalBadgeHtml(sig)}</td>
                  <td style="color:${wCount ? '#cbd5e1' : '#64748b'}">${tag}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
      ${def.pitfall ? `<div class="callout-warn callout"><b>接线提醒：</b>${esc(def.pitfall)}</div>` : ''}`;
  }

  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <span class="badge">${esc(def.name)}</span>
        <span class="muted small">${esc(def.package)}</span>
      </div>
      <div class="card-title" style="margin-bottom:4px">${esc(def.title)}</div>
      <div class="field" style="margin-top:10px">
        <label>实例标签 / 位号（显示在芯片或模块上）</label>
        <input class="input" id="inspector-label-input" data-change="comp-label" value="${esc(comp.label)}" maxlength="20">
      </div>
      ${typeSpecific}
      ${pinTable}
      <div class="btn-row">
        ${comp.type === 'INPUT' || comp.type === 'LED' || comp.type === 'CLOCK' ? `<button class="btn btn-sm btn-outline" data-action="mirror-selected-comp">翻转引脚朝向 (F)</button>` : ''}
        <button class="btn btn-sm btn-outline" data-action="center-selected-comp">居中该元件</button>
        <button class="btn btn-sm btn-ghost" data-action="duplicate-selected-comp">复制元件 (Ctrl+D)</button>
        <button class="btn btn-sm btn-ghost" data-action="disconnect-selected-comp">断开它的全部导线</button>
        <button class="btn btn-sm btn-ghost" data-action="delete-selected" style="color:#fda4af">删除元件 (Delete)</button>
      </div>
    </div>
    <div class="card">
      <div class="card-title">器件规格说明</div>
      <p class="card-text">${esc(def.summary)}</p>
      ${def.unusedAdvice ? `<p class="card-text" style="margin-top:8px;color:#94a3b8"><b>闲置脚处理：</b>${esc(def.unusedAdvice)}</p>` : ''}
    </div>`;
}

/* ==================== 渲染总入口 ==================== */


  return {
    renderGuideHtml,
    renderCustomExperimentPickerHtml,
    renderPaletteHtml,
    renderWiringListHtml,
    buildChecklistClient,
    renderDiagnosticsHtml,
    renderPinoutHtml,
    renderInspectorHtml
  };
}
