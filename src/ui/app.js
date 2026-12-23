/**
 * LogicLab Studio —— 前端主控制器
 * 零第三方依赖，原生 ES Modules；所有交互均在页面内完成，不使用阻塞式 alert/confirm。
 */
import { createPanelTemplates } from './panel-templates.js';
import { createModals } from './modals.js';
import { createEventBindings } from './events.js';

import {
  COMPONENTS,
  PALETTE_ITEMS,
  getComponentDef,
  getPinDef,
  GATE_GROUP_COLORS
} from '../core/chips.js';

import {
  getComponentBounds,
  pinKey
} from '../core/geometry.js';

import {
  createEmptyCircuit,
  createComponent,
  findFreeSpot,
  cloneCircuit,
  addComponent,
  updateComponent,
  removeComponent,
  addWire,
  removeWire,
  disconnectPin,
  disconnectComponent,
  isConnectionPresent,
  sanitizeCircuit,
  buildBillOfMaterials,
  uid
} from '../core/model.js';

import {
  createSimState,
  simulate,
  generateTruthTable,
  verifyExperiment,
  analyzeCircuitInsights,
  getSwitchVariables
} from '../core/engine.js';

import {
  EXPERIMENTS,
  getExperimentById,
  createDemoCircuit,
  createPracticeCircuit,
  applyStartupState,
  computeStepProgress,
  describeEndpoint
} from '../core/experiments.js';

import {
  buildReportBundle,
  generateTruthTableCsv
} from '../core/report.js';

import {
  renderInteractiveSvg,
  renderExportSvg,
  renderPinoutDiagram,
  escapeXml,
  signalColor,
  signalShort
} from './svg-renderer.js';

const $ = (sel, root = document) => root.querySelector(sel);

const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const esc = escapeXml;

const STORAGE_KEY = 'logiclab.studio.autosave.v1';

const META_STORAGE_KEY = 'logiclab.studio.meta.v1';

const dom = {
  expSelect: $('#experiment-select'),
  modeDemoBtn: $('#mode-demo-btn'),
  modePracticeBtn: $('#mode-practice-btn'),
  reloadExpBtn: $('#reload-exp-btn'),
  toggleLeftBtn: $('#toggle-left-btn'),
  toggleRightBtn: $('#toggle-right-btn'),
  openTruthBtn: $('#open-truth-btn'),
  openReportBtn: $('#open-report-btn'),
  openFileBtn: $('#open-file-btn'),
  openHelpBtn: $('#open-help-btn'),
  undoBtn: $('#undo-btn'),
  redoBtn: $('#redo-btn'),
  zoomOutBtn: $('#zoom-out-btn'),
  zoomFitBtn: $('#zoom-fit-btn'),
  zoomInBtn: $('#zoom-in-btn'),
  clearWiresBtn: $('#clear-wires-btn'),
  resetStateBtn: $('#reset-state-btn'),
  clockPulseBtn: $('#clock-pulse-btn'),
  clockAutoBtn: $('#clock-auto-btn'),
  ttlPullUpToggle: $('#ttl-pullup-toggle'),
  ercPill: $('#erc-pill'),
  runVerifyBtn: $('#run-verify-btn'),
  leftSidebar: $('#left-sidebar'),
  rightSidebar: $('#right-sidebar'),
  leftPanel: $('#left-panel'),
  rightPanel: $('#right-panel'),
  insightsBar: $('#insights-bar'),
  contextBanner: $('#context-banner'),
  canvasStage: $('#canvas-stage'),
  selectionActions: $('#selection-actions'),
  statusHint: $('#status-hint'),
  statusStats: $('#status-stats'),
  diagCountBadge: $('#diag-count-badge'),
  modalBackdrop: $('#modal-backdrop'),
  modalBox: $('#modal-box'),
  modalTitle: $('#modal-title'),
  modalSubtitle: $('#modal-subtitle'),
  modalBody: $('#modal-body'),
  modalCloseBtn: $('#modal-close-btn'),
  toastStack: $('#toast-stack'),
  importFileInput: $('#import-file-input')
};

const state = {
  circuit: null,
  experiment: null,
  mode: 'demo',
  simulation: null,
  simState: createSimState(),
  ttlPullUp: false,
  activeLeftTab: 'guide',
  activeRightTab: 'diagnostics',
  selectedCompId: null,
  selectedWireId: null,
  highlightNetId: null,
  pendingFrom: null,
  activeStepId: null,
  pinoutType: '74LS283',
  pinoutInstanceId: '',
  pinoutLive: true,
  wiringChecked: {},
  reportMeta: { student: '', studentId: '', className: '', date: '', notes: '' },
  reportPreviewTab: 'html',
  reportBundle: null,
  reportTruth: null,
  reportVerification: null,
  truthSelectedVars: null,
  truthSelectedRowIdx: null,
  truthData: null,
  lastVerification: null,
  panX: 40,
  panY: 40,
  zoom: 1,
  viewW: 1000,
  viewH: 700,
  clockAuto: false,
  flashPinKeys: [],
  modalKind: null
};

const history = { past: [], future: [] };

let clockInterval = null;

let clockPulseTimers = [];

const runtime = { flashTimer: null, pointerWorldCache: null };

let autosaveTimer = null;

/* ==================== 通用工具 ==================== */

// 面板 HTML 模板渲染器（注入共享状态与格式化工具）

const {
  renderGuideHtml,
  renderCustomExperimentPickerHtml,
  renderPaletteHtml,
  renderWiringListHtml,
  buildChecklistClient,
  renderDiagnosticsHtml,
  renderPinoutHtml,
  renderInspectorHtml
} = createPanelTemplates({
  $,
  state,
  esc,
  pinRefLabel,
  roleLabel,
  signalBadgeHtml,
  signalShort
});

function toast(message, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  dom.toastStack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 2400);
  // 最多同时显示 2 条提示，避免遮挡画布下方的元件
  while (dom.toastStack.children.length > 2) dom.toastStack.firstChild.remove();
}

function roleLabel(role) {
  return {
    input: '输入',
    output: '输出',
    vcc: '电源 VCC',
    gnd: '地 GND',
    power: '电源模块端子',
    nc: 'NC 空脚'
  }[role] || role;
}

function pinRefLabel(circuit, compId, pinNum) {
  const comp = circuit.components.find((c) => c.id === compId);
  if (!comp) return `未知(${compId})`;
  const pd = getPinDef(comp, pinNum);
  if (!pd) return `${comp.label}·${pinNum}脚`;
  return comp.type.startsWith('74')
    ? `${comp.label} · ${pinNum}脚 ${pd.name}${pd.activeLow ? '̅' : ''}`
    : `${comp.label}（${getComponentDef(comp.type).name}）`;
}

function signalBadgeHtml(sig) {
  const col = signalColor(sig || 'Z');
  return `<span style="font-family:Consolas,monospace;font-weight:800;color:${col}">${esc(sig || 'Z')}</span>`;
}

/* ==================== 电路提交、撤销重做与仿真 ==================== */

function runSimulation() {
  state.simulation = simulate(state.circuit, { simState: state.simState, ttlPullUp: state.ttlPullUp });
}

function pruneSelection() {
  if (state.selectedCompId && !state.circuit.components.some((c) => c.id === state.selectedCompId)) state.selectedCompId = null;
  if (state.selectedWireId && !state.circuit.wires.some((w) => w.id === state.selectedWireId)) state.selectedWireId = null;
  if (state.pendingFrom && !state.circuit.components.some((c) => c.id === state.pendingFrom.comp)) state.pendingFrom = null;
}

function pushHistorySnapshot(snapshotString) {
  history.past.push(snapshotString);
  if (history.past.length > 60) history.past.shift();
  history.future = [];
}

function commitCircuit(nextCircuit, options = {}) {
  const { pushHistory = true, toastMsg = '', toastKind = '', autoAdvance = true, autosave = true } = options;
  const beforeStatuses = autoAdvance && state.experiment ? computeStepProgress(state.circuit, state.experiment).statuses : null;
  if (pushHistory) pushHistorySnapshot(JSON.stringify(state.circuit));
  state.circuit = nextCircuit;
  pruneSelection();
  runSimulation();

  if (autoAdvance && state.experiment && beforeStatuses) {
    const after = computeStepProgress(state.circuit, state.experiment).statuses;
    const currentIdx = after.findIndex((s) => s.id === state.activeStepId);
    if (currentIdx >= 0 && after[currentIdx].completed && !beforeStatuses[currentIdx]?.completed) {
      const nextIncomplete = after.find((s) => !s.completed);
      if (nextIncomplete && !toastMsg) {
        toast(`第 ${currentIdx + 1} 步接线完成！已进入下一步`, 'ok');
      }
      state.activeStepId = nextIncomplete ? nextIncomplete.id : after[currentIdx].id;
    }
  }

  if (toastMsg) toast(toastMsg, toastKind);
  renderAll();
  if (autosave) scheduleAutosave();
}

function updateCircuitLive(mutator, { renderSides = false } = {}) {
  const next = typeof mutator === 'function' ? mutator(state.circuit) : mutator;
  state.circuit = next;
  runSimulation();
  renderCanvas();
  renderInsightsBar();
  renderStatus();
  renderErcPill();
  if (renderSides) renderRightPanel(true);
}

function undo() {
  if (!history.past.length) { toast('没有可撤销的操作'); return; }
  history.future.push(JSON.stringify(state.circuit));
  const prev = JSON.parse(history.past.pop());
  commitCircuit(prev, { pushHistory: false, autoAdvance: false, toastMsg: '已撤销上一步操作' });
}

function redo() {
  if (!history.future.length) { toast('没有可重做的操作'); return; }
  history.past.push(JSON.stringify(state.circuit));
  const next = JSON.parse(history.future.pop());
  commitCircuit(next, { pushHistory: false, autoAdvance: false, toastMsg: '已重做' });
}

/* ==================== 实验与工程加载 ==================== */

function loadExperiment(expOrId, mode = 'demo', { silent = false, restoreSimState = false } = {}) {
  stopAutoClock();
  if (dom.toastStack) dom.toastStack.innerHTML = '';
  const exp = typeof expOrId === 'string' ? getExperimentById(expOrId) : expOrId;
  if (!exp) throw new Error(`未知实验：${expOrId}`);
  const circuit = mode === 'practice' ? createPracticeCircuit(exp) : createDemoCircuit(exp);
  state.circuit = circuit;
  state.experiment = exp;
  state.mode = mode;
  state.circuit.experimentId = exp.id;
  state.simState = applyStartupState(cloneCircuit(circuit), exp);
  state.selectedCompId = null;
  state.selectedWireId = null;
  state.highlightNetId = null;
  state.pendingFrom = null;
  state.flashPinKeys = [];
  state.wiringChecked = {};
  state.lastVerification = null;
  state.truthSelectedVars = null;
  state.truthSelectedRowIdx = null;
  state.activeStepId = exp.steps[0]?.id || null;

  const ic = circuit.components.find((c) => c.type.startsWith('74'));
  if (ic) {
    state.pinoutType = ic.type;
    state.pinoutInstanceId = ic.id;
  }

  history.past = [];
  history.future = [];
  runSimulation();
  dom.expSelect.value = exp.id;
  state.activeLeftTab = 'guide';
  updateSideTabButtons();
  renderAll({ preserveSideScroll: false });
  fitToView();
  scheduleAutosave();
  if (!silent) toast(`已载入 ${exp.code}：${exp.title}（${mode === 'practice' ? '闯关接线模式' : '演示模式'}）`, 'ok');
}

function newBlankCircuit(title = '我的自由电路') {
  stopAutoClock();
  pushHistorySnapshot(JSON.stringify(state.circuit));
  state.circuit = createEmptyCircuit(title);
  state.experiment = null;
  state.mode = 'demo';
  state.simState = createSimState();
  state.selectedCompId = null;
  state.selectedWireId = null;
  state.highlightNetId = null;
  state.pendingFrom = null;
  state.flashPinKeys = [];
  state.activeStepId = null;
  state.wiringChecked = {};
  state.lastVerification = null;
  runSimulation();
  state.activeLeftTab = 'palette';
  updateSideTabButtons();
  renderAll({ preserveSideScroll: false });
  fitToView();
  scheduleAutosave();
  toast('已新建空白画布（按 Ctrl+Z 可撤销），点击左侧元件库添加芯片与模块', 'ok');
}

function loadImportedCircuit(raw, sourceLabel = '导入的工程') {
  const circuit = sanitizeCircuit(raw);
  stopAutoClock();
  pushHistorySnapshot(JSON.stringify(state.circuit));
  state.circuit = circuit;
  state.experiment = EXPERIMENTS.find((e) => e.id === raw.experimentId) || null;
  if (state.experiment) circuit.experimentId = state.experiment.id;
  state.mode = 'demo';
  state.simState = applyStartupState(cloneCircuit(circuit), state.experiment);
  state.selectedCompId = null;
  state.selectedWireId = null;
  state.pendingFrom = null;
  state.highlightNetId = null;
  state.flashPinKeys = [];
  state.wiringChecked = {};
  state.activeStepId = state.experiment?.steps?.find((s) => {
    return !s.pairs.every((pair) => isConnectionPresent(circuit, pair));
  })?.id || state.experiment?.steps?.[0]?.id || null;
  runSimulation();
  state.activeLeftTab = state.experiment ? 'guide' : 'palette';
  updateSideTabButtons();
  dom.expSelect.value = state.experiment ? state.experiment.id : '';
  renderAll({ preserveSideScroll: false });
  fitToView();
  scheduleAutosave();
  toast(`已打开${sourceLabel}：${circuit.components.length} 个元件、${circuit.wires.length} 根导线`, 'ok');
}

function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        circuit: state.circuit,
        experimentId: state.experiment?.id || null,
        mode: state.mode,
        savedAt: Date.now()
      }));
      localStorage.setItem(META_STORAGE_KEY, JSON.stringify(state.reportMeta));
      if (dom.statusStats.dataset) dom.statusStats.dataset.saved = '1';
    } catch {
      // localStorage 不可用时不影响正常使用
    }
  }, 700);
}

function tryRestoreAutosave() {
  try {
    const rawMeta = localStorage.getItem(META_STORAGE_KEY);
    if (rawMeta) {
      const parsed = JSON.parse(rawMeta);
      if (parsed && typeof parsed === 'object') state.reportMeta = { ...state.reportMeta, ...parsed };
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (!saved?.circuit) return false;
    const clean = sanitizeCircuit(saved.circuit);
    if (!clean.components.length) return false;
    loadImportedCircuit(clean, '上次自动保存的电路');
    state.mode = saved.mode === 'practice' && state.experiment ? 'practice' : 'demo';
    renderAll();
    fitToView();
    return true;
  } catch {
    return false;
  }
}

/* ==================== 视图与画布 ==================== */

function measureView() {
  const r = dom.canvasStage.getBoundingClientRect();
  if (r.width > 50 && r.height > 50) {
    state.viewW = r.width;
    state.viewH = r.height;
  }
}

function computeBoundsOfComponents(comps) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of comps) {
    const b = getComponentBounds(c);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  if (!comps.length) return { minX: 0, minY: 0, maxX: 800, maxY: 500 };
  return { minX, minY, maxX, maxY };
}

function fitToComponents(comps, maxZoom = 1.45) {
  measureView();
  const { minX, minY, maxX, maxY } = computeBoundsOfComponents(comps);
  const bw = Math.max(240, maxX - minX);
  const bh = Math.max(220, maxY - minY);
  const zoom = Math.max(0.25, Math.min(maxZoom, Math.min((state.viewW - 90) / bw, (state.viewH - 100) / bh)));
  state.zoom = zoom;
  state.panX = (state.viewW - bw * zoom) / 2 - minX * zoom;
  state.panY = (state.viewH - bh * zoom) / 2 - minY * zoom + 8;
  updateViewportTransform();
  renderStatus();
}

function fitToView() {
  fitToComponents(state.circuit.components, 1.35);
}

function updateViewportTransform() {
  const svg = dom.canvasStage.querySelector('#circuit-svg');
  if (svg) {
    svg.setAttribute('viewBox', `0 0 ${state.viewW} ${state.viewH}`);
    const g = svg.querySelector('#world-viewport');
    if (g) g.setAttribute('transform', `translate(${state.panX},${state.panY}) scale(${state.zoom})`);
  }
  const fitLabel = $('#zoom-fit-btn');
  if (fitLabel) fitLabel.textContent = `${Math.round(state.zoom * 100)}%`;
}

function zoomAt(factor, screenX, screenY) {
  const rect = dom.canvasStage.getBoundingClientRect();
  const sx = screenX !== undefined ? screenX - rect.left : state.viewW / 2;
  const sy = screenY !== undefined ? screenY - rect.top : state.viewH / 2;
  const oldZoom = state.zoom;
  const nextZoom = Math.max(0.22, Math.min(3, oldZoom * factor));
  state.panX = sx - ((sx - state.panX) / oldZoom) * nextZoom;
  state.panY = sy - ((sy - state.panY) / oldZoom) * nextZoom;
  state.zoom = nextZoom;
  updateViewportTransform();
  renderStatus();
}

function toWorld(clientX, clientY) {
  const rect = dom.canvasStage.getBoundingClientRect();
  return {
    x: (clientX - rect.left - state.panX) / state.zoom,
    y: (clientY - rect.top - state.panY) / state.zoom
  };
}

function getGuidePairs() {
  if (!state.experiment || !state.activeStepId) return [];
  const step = state.experiment.steps.find((s) => s.id === state.activeStepId);
  if (!step) return [];
  return step.pairs.filter(([a, b]) => !isConnectionPresent(state.circuit, [a, b]));
}

function getEffectiveHighlightNet() {
  if (state.highlightNetId) return state.highlightNetId;
  if (state.selectedWireId && state.simulation) {
    const w = state.circuit.wires.find((x) => x.id === state.selectedWireId);
    if (w) return state.simulation.pinNetOf[pinKey(w.from.comp, w.from.pin)] || null;
  }
  return null;
}

function renderCanvas() {
  const html = renderInteractiveSvg(state.circuit, state.simulation, {
    width: state.viewW,
    height: state.viewH,
    panX: state.panX,
    panY: state.panY,
    zoom: state.zoom,
    selectedCompId: state.selectedCompId,
    selectedWireId: state.selectedWireId,
    highlightNetId: getEffectiveHighlightNet(),
    pendingFrom: state.pendingFrom,
    pointerWorld: runtime.pointerWorldCache,
    highlightPairs: getGuidePairs(),
    flashPinKeys: state.flashPinKeys
  });
  dom.canvasStage.innerHTML = html;
}

/* ==================== 状态栏、顶栏、上下文横幅与洞察窗 ==================== */

function renderStatus() {
  const cCount = state.circuit.components.length;
  const wCount = state.circuit.wires.length;
  const sum = state.simulation?.summary || { errors: 0, warnings: 0, infos: 0 };
  dom.statusStats.innerHTML = `<span>元件 <b>${cCount}</b> · 导线 <b>${wCount}</b> · 缩放 <b>${Math.round(state.zoom * 100)}%</b> · 错误 <b style="color:${sum.errors ? '#fb7185' : '#6ee7b7'}">${sum.errors}</b> · 警告 <b style="color:${sum.warnings ? '#fcd34d' : '#6ee7b7'}">${sum.warnings}</b></span>`;

  let hint = '提示：左键点击引脚后再点目标引脚（或按住引脚拖拽）即可连线；双击引脚或右键导线可拆线；点击开关切换 0/1。';
  if (state.experiment) {
    const prog = computeStepProgress(state.circuit, state.experiment);
    hint = `${state.experiment.code} · ${state.experiment.shortTitle} ｜ 接线进度 ${prog.completedSteps}/${prog.totalSteps} 阶段（${prog.connectedPairs}/${prog.totalPairs} 根目标导线）`;
  }
  if (state.pendingFrom) {
    hint = `正在连线：已选起点 ${pinRefLabel(state.circuit, state.pendingFrom.comp, state.pendingFrom.pin)}，请点击目标引脚完成连接（Esc 或点空白处取消）`;
  }
  dom.statusHint.textContent = hint;
}

function renderErcPill() {
  const s = state.simulation?.summary || { errors: 0, warnings: 0, infos: 0, total: 0 };
  dom.ercPill.className = 'erc-pill ' + (s.errors ? 'has-err' : s.warnings ? 'has-warn' : 'healthy');
  dom.ercPill.textContent = s.errors
    ? `✖ 电气错误 ${s.errors}（警告 ${s.warnings}）`
    : s.warnings
      ? `▲ 接线警告 ${s.warnings}（提示 ${s.infos}）`
      : s.infos
        ? `✔ 接线正常（提示 ${s.infos}）`
        : '✔ 接线检查通过';
  dom.diagCountBadge.textContent = String(s.total);
  dom.diagCountBadge.className = 'count-badge ' + (s.errors ? 'err' : s.warnings ? 'warn' : '');
  dom.undoBtn.disabled = history.past.length === 0;
  dom.redoBtn.disabled = history.future.length === 0;
  dom.modeDemoBtn.classList.toggle('active', state.mode === 'demo');
  dom.modePracticeBtn.classList.toggle('active', state.mode === 'practice');
  dom.ttlPullUpToggle.checked = state.ttlPullUp;
}

function renderContextBanner() {
  let html = '';
  if (state.pendingFrom) {
    html = `<span>🔗 已选起点：<b>${esc(pinRefLabel(state.circuit, state.pendingFrom.comp, state.pendingFrom.pin))}</b> —— 请点击另一个引脚完成连接（引脚旁琥珀色光环即起点）</span><button class="btn btn-sm btn-ghost" data-action="cancel-pending">取消连线 Esc</button>`;
  } else if (state.highlightNetId && state.simulation?.netInfo?.[state.highlightNetId]) {
    const info = state.simulation.netInfo[state.highlightNetId];
    const list = info.members.slice(0, 8).map((m) => `${esc(m.label)}·${m.pinNum}`).join('、') + (info.members.length > 8 ? ` 等 ${info.members.length} 个引脚` : '');
    html = `<span>⚡ 已高亮整条网络：<b>${signalShort(info.value)}</b> · 连接 ${list}（未相关导线已淡化）</span><button class="btn btn-sm btn-ghost" data-action="clear-net-highlight">取消高亮</button>`;
  } else if (state.activeStepId && state.experiment) {
    const step = state.experiment.steps.find((s) => s.id === state.activeStepId);
    const missing = getGuidePairs().length;
    if (step && missing > 0) {
      html = `<span>🎯 当前向导目标：<b>${esc(step.title)}</b>（画布中青色流动虚线为本步待接的 ${missing} 根导线，点左侧步骤可切换目标）</span><button class="btn btn-sm btn-outline" data-action="assist-active-step">一键连好本步</button>`;
    } else if (step && missing === 0 && state.mode === 'practice') {
      html = `<span>✅ 本步连接已全部完成：${esc(step.title)}</span>`;
    }
  }

  if (html) {
    dom.contextBanner.innerHTML = html;
    dom.contextBanner.hidden = false;
  } else {
    dom.contextBanner.innerHTML = '';
    dom.contextBanner.hidden = true;
  }
}

function renderSelectionActions() {
  const hasComp = Boolean(state.selectedCompId);
  const hasWire = Boolean(state.selectedWireId);
  if (!hasComp && !hasWire) {
    dom.selectionActions.hidden = true;
    return;
  }
  dom.selectionActions.hidden = false;
  if (hasWire) {
    dom.selectionActions.innerHTML = `<button class="btn btn-sm btn-primary" data-action="delete-selected">删除选中导线 (Del)</button>`;
    return;
  }
  const comp = state.circuit.components.find((c) => c.id === state.selectedCompId);
  if (!comp) { dom.selectionActions.hidden = true; return; }
  const canMirror = comp.type === 'INPUT' || comp.type === 'LED' || comp.type === 'CLOCK';
  dom.selectionActions.innerHTML = `
    ${comp.type === 'INPUT' ? `<button class="btn btn-sm btn-outline" data-action="toggle-selected-comp">翻转开关：当前 ${comp.value}</button>` : ''}
    ${comp.type === 'CLOCK' ? `<button class="btn btn-sm btn-outline" data-action="toggle-selected-comp">手动时钟：当前 ${comp.value}</button>` : ''}
    ${canMirror ? `<button class="btn btn-sm btn-ghost" data-action="mirror-selected-comp" title="快捷键 F">翻转朝向 F</button>` : ''}
    <button class="btn btn-sm btn-ghost" data-action="duplicate-selected-comp" title="快捷键 Ctrl+D">复制</button>
    <button class="btn btn-sm btn-ghost" data-action="delete-selected" style="color:#fda4af">删除 Del</button>`;
}

function renderInsightsBar() {
  const insights = analyzeCircuitInsights(state.circuit, state.simulation);
  const parts = [];
  for (const a of insights.adders) {
    const statusHtml = !a.powered
      ? `<span style="color:#fb7185;font-weight:700">未供电，请先接 VCC(16脚) 与 GND(8脚)</span>`
      : a.match === null
        ? `<span style="color:#fcd34d">输入或指示灯电平未确定（Z/X 或输出灯未接线），请检查连线</span>`
        : a.match
          ? `<span style="color:#34d399;font-weight:700">✓ 电路输出与二进制加法理论值一致</span>`
          : `<span style="color:#fb7185;font-weight:700">✗ 实测输出 ${a.measuredTotal} 与理论值 ${a.expectedTotal} 不符！请检查 Σ1~Σ4 是否接错位</span>`;
    const cinText = a.cin === null ? '?' : String(a.cin);
    parts.push(`
      <div class="insight-card">
        <div style="display:flex;justify-content:space-between;color:#94a3b8;font-size:11px"><span>🧮 74LS283 实时十进制加法观察窗 · ${esc(a.label)}</span><span>最高位进位 C4 = ${a.cout ?? '?'}</span></div>
        <div class="insight-main">${a.A} + ${a.B} + ${cinText} = <span style="color:#22d3ee">${a.expectedTotal ?? '?'}</span>　｜　电路实测（C4×16+Σ）：<span style="color:#f8fafc">${a.measuredTotal ?? '?'}</span></div>
        <div class="insight-sub">${statusHtml}</div>
      </div>`);
  }
  for (const d of insights.decoders) {
    parts.push(`
      <div class="insight-card">
        <div style="color:#94a3b8;font-size:11px">🔀 74LS138 实时通道观察窗 · ${esc(d.label)}</div>
        <div class="insight-main" style="font-size:13px">${esc(d.address)} ｜ ${esc(d.activeText.replace('低电平选中通道：', '选中：'))}</div>
        <div class="insight-sub">${esc(d.enableText)} · 低电平有效（为 0 的通道对应灯亮）</div>
      </div>`);
  }
  if (parts.length) {
    dom.insightsBar.innerHTML = parts.join('');
    dom.insightsBar.hidden = false;
  } else {
    dom.insightsBar.innerHTML = '';
    dom.insightsBar.hidden = true;
  }
}

/* ==================== 左侧栏渲染 ==================== */

function updateSideTabButtons() {
  $$('[data-left-tab]').forEach((b) => b.classList.toggle('active', b.dataset.leftTab === state.activeLeftTab));
  $$('[data-right-tab]').forEach((b) => b.classList.toggle('active', b.dataset.rightTab === state.activeRightTab));
}

function renderLeftPanel(preserveScroll = true) {
  const scrollTop = preserveScroll ? dom.leftPanel.scrollTop : 0;
  let html = '';
  if (state.activeLeftTab === 'guide') html = renderGuideHtml();
  else if (state.activeLeftTab === 'palette') html = renderPaletteHtml();
  else html = renderWiringListHtml();
  dom.leftPanel.innerHTML = html;
  dom.leftPanel.scrollTop = scrollTop;
}

function renderRightPanel(preserveScroll = true) {
  const scrollTop = preserveScroll ? dom.rightPanel.scrollTop : 0;
  let html = '';
  if (state.activeRightTab === 'diagnostics') html = renderDiagnosticsHtml();
  else if (state.activeRightTab === 'pinout') html = renderPinoutHtml();
  else html = renderInspectorHtml();
  dom.rightPanel.innerHTML = html;
  dom.rightPanel.scrollTop = scrollTop;
}

function renderAll({ preserveSideScroll = true } = {}) {
  renderCanvas();
  renderInsightsBar();
  renderContextBanner();
  renderSelectionActions();
  renderLeftPanel(preserveSideScroll);
  renderRightPanel(preserveSideScroll);
  renderErcPill();
  renderStatus();
}

/* ==================== 编辑操作 ==================== */

function addCompFromPalette(type) {
  const def = getComponentDef(type);
  const w = def.pinCount === 16 ? 220 : def.pinCount === 14 ? 220 : 140;
  const h = def.pinCount ? 260 : 100;
  // 以当前视口中心偏左一点为参考寻找空位
  const centerWorld = {
    x: (state.viewW * 0.45 - state.panX) / state.zoom,
    y: (state.viewH * 0.5 - state.panY) / state.zoom
  };
  const spot = findFreeSpot(state.circuit, w, h, centerWorld);
  const comp = createComponent(type, spot.x, spot.y);
  // 为新开关/LED生成易读编号
  if (type === 'INPUT') {
    const count = state.circuit.components.filter((c) => c.type === 'INPUT').length + 1;
    comp.label = `S${count}`;
  } else if (type === 'LED') {
    const count = state.circuit.components.filter((c) => c.type === 'LED').length + 1;
    comp.label = `L${count}`;
  }
  const next = addComponent(state.circuit, comp);
  state.selectedCompId = comp.id;
  state.selectedWireId = null;
  commitCircuit(next, { toastMsg: `已添加 ${def.name}（位号 ${comp.label}）到画布，点击引脚即可连线`, toastKind: 'ok' });
  if (def.pinCount) {
    state.pinoutType = type;
    state.pinoutInstanceId = comp.id;
  }
}

function deleteSelected() {
  if (state.selectedWireId) {
    const next = removeWire(state.circuit, state.selectedWireId);
    state.selectedWireId = null;
    commitCircuit(next, { toastMsg: '已删除导线' });
    return;
  }
  if (state.selectedCompId) {
    const comp = state.circuit.components.find((c) => c.id === state.selectedCompId);
    const label = comp?.label || '';
    const next = removeComponent(state.circuit, state.selectedCompId);
    state.selectedCompId = null;
    commitCircuit(next, { toastMsg: `已删除元件 ${label} 及其连接导线（Ctrl+Z 可撤销）` });
  }
}

function duplicateSelected() {
  const comp = state.circuit.components.find((c) => c.id === state.selectedCompId);
  if (!comp) return;
  const def = getComponentDef(comp.type);
  const spot = findFreeSpot(state.circuit, def.pinCount ? 220 : 130, def.pinCount ? 250 : 100, { x: comp.x + 210, y: comp.y + 120 });
  const cleanCopy = { id: uid('comp'), type: comp.type, x: spot.x, y: spot.y, label: `${comp.label}'` };
  if (comp.value !== undefined) cleanCopy.value = comp.value;
  if (comp.frequency !== undefined) cleanCopy.frequency = comp.frequency;
  if (comp.activeLow !== undefined) cleanCopy.activeLow = comp.activeLow;
  if (comp.mirror !== undefined) cleanCopy.mirror = comp.mirror;
  const next = addComponent(state.circuit, cleanCopy);
  state.selectedCompId = cleanCopy.id;
  state.selectedWireId = null;
  commitCircuit(next, { toastMsg: `已复制为 ${cleanCopy.label}（未带连线）`, toastKind: 'ok' });
}

function mirrorSelected() {
  const comp = state.circuit.components.find((c) => c.id === state.selectedCompId);
  if (!comp) return;
  if (!['INPUT', 'CLOCK', 'LED'].includes(comp.type)) { toast('DIP 芯片本体引脚固定不可镜像；开关、时钟源和指示灯可翻转朝向'); return; }
  const next = updateComponent(state.circuit, comp.id, { mirror: !comp.mirror });
  commitCircuit(next);
}

function toggleCompValue(compId) {
  const comp = state.circuit.components.find((c) => c.id === compId);
  if (!comp || (comp.type !== 'INPUT' && comp.type !== 'CLOCK')) return;
  const nextVal = Number(comp.value) ? 0 : 1;
  const next = updateComponent(state.circuit, compId, { value: nextVal });
  commitCircuit(next, { autoAdvance: false });
}

function setSwitchValue(compId, val) {
  const comp = state.circuit.components.find((c) => c.id === compId);
  if (!comp || comp.type !== 'INPUT' || Number(comp.value) === val) return;
  const next = updateComponent(state.circuit, compId, { value: val });
  commitCircuit(next, { autoAdvance: false });
}

function attemptConnect(from, to, { allowDuplicateQuiet = false } = {}) {
  const res = addWire(state.circuit, from, to);
  if (!res.added) {
    if (!allowDuplicateQuiet || !res.duplicate) toast(res.reason || '无法添加这条导线', res.duplicate ? '' : 'warn');
    return false;
  }
  state.pendingFrom = null;
  commitCircuit(res.circuit, { autoAdvance: true });
  return true;
}

function toWireEndpoint(ep) {
  return Array.isArray(ep) ? { comp: ep[0], pin: Number(ep[1]) } : { comp: ep.comp, pin: Number(ep.pin) };
}

function addPairToCircuit(circuit, pair) {
  const from = toWireEndpoint(pair[0]);
  const to = toWireEndpoint(pair[1]);
  return addWire(circuit, from, to);
}

function assistStepById(stepId) {
  if (!state.experiment) return;
  const step = state.experiment.steps.find((s) => s.id === stepId);
  if (!step) return;
  state.activeStepId = step.id;
  let next = state.circuit;
  let added = 0;
  let rejected = 0;
  for (const pair of step.pairs) {
    const r = addPairToCircuit(next, pair);
    if (r.added) { next = r.circuit; added++; }
    else if (!r.duplicate) rejected++;
  }
  if (!added) {
    const left = remainingPairsForStep(step).length;
    toast(rejected ? `本步有 ${rejected} 处连线参数异常，请尝试手动点击引脚连接` : left ? '本步暂无可自动补充的连线' : '本步的导线已经全部接好啦！');
    renderLeftPanel();
    renderCanvas();
    renderContextBanner();
    return;
  }
  commitCircuit(next, { toastMsg: `已为你接好本步的 ${added} 根导线，观察左侧原理说明加深理解`, toastKind: 'ok', autoAdvance: false });
}

function assistAllSteps() {
  if (!state.experiment) return;
  let next = state.circuit;
  let added = 0;
  for (const step of state.experiment.steps) {
    for (const pair of step.pairs) {
      const r = addPairToCircuit(next, pair);
      if (r.added) { next = r.circuit; added++; }
    }
  }
  commitCircuit(next, { toastMsg: added ? `已按步骤顺序补全剩余 ${added} 根导线` : '所有目标导线均已连接完成', toastKind: 'ok', autoAdvance: false });
}

function clearAllWires() {
  if (!state.circuit.wires.length) { toast('画布上本来就没有导线'); return; }
  commitCircuit({ ...state.circuit, wires: [] }, { toastMsg: '已清空全部导线（保留元件位置；Ctrl+Z 可撤销）', autoAdvance: false });
}

function resetSimStateOnly() {
  state.simState = applyStartupState(cloneCircuit(state.circuit), state.experiment);
  runSimulation();
  renderAll();
  toast('触发器等内部存储状态已复位（实验预设已执行上电清零脚本）', 'ok');
}

function centerOnComps(compIds) {
  const comps = state.circuit.components.filter((c) => compIds.includes(c.id));
  if (!comps.length) return;
  fitToComponents(comps, 1.25);
}

/* ==================== 时钟控制 ==================== */

function getClockFrequency() {
  const clks = state.circuit.components.filter((c) => c.type === 'CLOCK');
  return clks.length ? Math.max(0.5, Math.min(20, Number(clks[0].frequency) || 2)) : 2;
}

function sendClockPulse() {
  stopAutoClock();
  clockPulseTimers.forEach((t) => clearTimeout(t));
  clockPulseTimers = [];
  const clks = state.circuit.components.filter((c) => c.type === 'CLOCK');
  if (!clks.length) { toast('当前画布没有“时钟源 CLOCK”元件，可在左侧元件库添加', 'warn'); return; }
  // 先拉到 0，再产生干净的上升沿 0 -> 1 -> 0
  updateCircuitLive((c) => ({ ...c, components: c.components.map((x) => (x.type === 'CLOCK' ? { ...x, value: 0 } : x)) }));
  clockPulseTimers.push(setTimeout(() => {
    updateCircuitLive((c) => ({ ...c, components: c.components.map((x) => (x.type === 'CLOCK' ? { ...x, value: 1 } : x)) }));
  }, 50));
  clockPulseTimers.push(setTimeout(() => {
    updateCircuitLive((c) => ({ ...c, components: c.components.map((x) => (x.type === 'CLOCK' ? { ...x, value: 0 } : x)) }));
  }, 320));
  toast('已发送一个完整的时钟脉冲（0 → 1 → 0）');
}

function toggleAutoClock() {
  if (state.clockAuto) { stopAutoClock(); toast('自动时钟已暂停'); return; }
  const clks = state.circuit.components.filter((c) => c.type === 'CLOCK');
  if (!clks.length) { toast('画布上没有时钟源 CLOCK，请先从左侧元件库添加', 'warn'); return; }
  state.clockAuto = true;
  const periodHalfMs = Math.max(40, Math.round(500 / getClockFrequency()));
  clockInterval = setInterval(() => {
    updateCircuitLive((c) => ({ ...c, components: c.components.map((x) => (x.type === 'CLOCK' ? { ...x, value: Number(x.value) ? 0 : 1 } : x)) }));
  }, periodHalfMs);
  renderClockButtons();
  toast(`自动时钟已启动（${getClockFrequency()} Hz）`);
}

function stopAutoClock() {
  state.clockAuto = false;
  if (clockInterval) { clearInterval(clockInterval); clockInterval = null; }
  renderClockButtons();
}

function renderClockButtons() {
  dom.clockAutoBtn.textContent = state.clockAuto ? '⏸ 暂停时钟' : '▶ 自动时钟';
  dom.clockAutoBtn.classList.toggle('running', state.clockAuto);
}

/* ==================== 初始化与调试/测试 API ==================== */

function init() {
  bindTopControls();
  bindActionDelegation();
  bindCanvasPointer();
  measureView();

  // 优先恢复本机上次自动保存的电路；没有则默认载入 EXP-05 74LS283
  const restored = tryRestoreAutosave();
  if (!restored) {
    loadExperiment('adder-283', 'demo', { silent: true });
  }
  fitToView();
  measureView();
  updateViewportTransform();

  window.logicLab = {
    EXPERIMENTS: EXPERIMENTS.map((e) => ({ id: e.id, code: e.code, title: e.title })),
    loadExperiment: (id, mode = 'demo') => { loadExperiment(id, mode, { silent: true }); return window.logicLab.getState(); },
    loadBlank: () => { newBlankCircuit(); return window.logicLab.getState(); },
    importCircuitJson: (json) => {
      const raw = typeof json === 'string' ? JSON.parse(json) : json;
      loadImportedCircuit(raw, '测试导入');
      return window.logicLab.getState();
    },
    getCircuit: () => cloneCircuit(state.circuit),
    getState: () => ({
      experimentId: state.experiment?.id || null,
      mode: state.mode,
      title: state.circuit.title,
      components: state.circuit.components.length,
      wires: state.circuit.wires.length,
      errors: state.simulation.summary.errors,
      warnings: state.simulation.summary.warnings,
      infos: state.simulation.summary.infos,
      modalOpen: !dom.modalBackdrop.hidden
    }),
    runVerification: () => (state.experiment ? verifyExperiment(state.circuit, state.experiment, { ttlPullUp: state.ttlPullUp }) : null),
    runAllPresetChecks: () => {
      const results = [];
      const originalExp = state.experiment;
      const originalMode = state.mode;
      for (const exp of EXPERIMENTS) {
        loadExperiment(exp, 'demo', { silent: true });
        const v = verifyExperiment(state.circuit, exp, {});
        results.push({ id: exp.id, code: exp.code, title: exp.title, passed: v.passed, errors: state.simulation.summary.errors, warnings: state.simulation.summary.warnings, infos: state.simulation.summary.infos, summary: v.summary });
      }
      // 恢复现场
      if (originalExp) loadExperiment(originalExp, originalMode, { silent: true });
      return results;
    },
    runPracticeFlow: (id) => {
      const exp = getExperimentById(id);
      if (!exp) throw new Error(`未知实验 ${id}`);
      loadExperiment(exp, 'practice', { silent: true });
      const initialWires = state.circuit.wires.length;
      for (const s of exp.steps) assistStepById(s.id);
      const v = verifyExperiment(state.circuit, exp, {});
      return { id, initialWires, finalWires: state.circuit.wires.length, passed: v.passed, errors: state.simulation.summary.errors, warnings: state.simulation.summary.warnings };
    },
    openReport: () => openReportModal(),
    openTruth: () => openTruthModal(),
    closeModal: () => closeModal(),
    fitToView: () => fitToView(),
    exportCanvasSvg: (opts = {}) => renderExportSvg(state.circuit, state.simulation, { title: state.experiment?.title || state.circuit.title, ...opts }),
    generateReportHtml: () => { const b = buildReportContext(); return b.html; },
    generateReportMarkdown: () => { const b = buildReportContext(); return b.markdown; },
    toggleSwitch: (id) => { toggleCompValue(id); return window.logicLab.getState(); },
    pulseClock: () => sendClockPulse()
  };

  window.__logicLabReady = true;
}

// 初始化弹窗模块与事件绑定模块（放在所有顶层声明之后，避免暂时性死区）
const {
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
} = createModals({
  $,
  dom,
  esc,
  state,
  toast
});

const {
  bindTopControls,
  bindActionDelegation,
  bindCanvasPointer
} = createEventBindings({
  $,
  $$,
  META_STORAGE_KEY,
  addCompFromPalette,
  assistAllSteps,
  assistStepById,
  attemptConnect,
  centerOnComps,
  clearAllWires,
  commitCircuit,
  deleteSelected,
  dom,
  duplicateSelected,
  esc,
  fitToView,
  loadExperiment,
  loadImportedCircuit,
  measureView,
  mirrorSelected,
  newBlankCircuit,
  pinRefLabel,
  pushHistorySnapshot,
  redo,
  renderAll,
  renderCanvas,
  renderContextBanner,
  renderInsightsBar,
  renderLeftPanel,
  renderRightPanel,
  renderSelectionActions,
  renderStatus,
  resetSimStateOnly,
  runSimulation,
  scheduleAutosave,
  sendClockPulse,
  setSwitchValue,
  state,
  toWorld,
  toast,
  toggleAutoClock,
  toggleCompValue,
  undo,
  updateSideTabButtons,
  updateViewportTransform,
  zoomAt,
  runtime,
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
});

init();
