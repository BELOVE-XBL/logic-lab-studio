/**
 * 界面事件绑定模块：顶栏/工具栏、全局 data-action 事件派发、键盘快捷键与画布指针交互。
 * 所有业务动作通过 env 注入，保持与主控制器状态一致。
 */

import { EXPERIMENTS, getExperimentById } from '../core/experiments.js';
import { updateComponent, removeWire, disconnectPin, disconnectComponent } from '../core/model.js';
import { getSwitchVariables } from '../core/engine.js';
import { pinKey } from '../core/geometry.js';
import { generateTruthTableCsv } from '../core/report.js';
import { renderExportSvg } from './svg-renderer.js';

export function createEventBindings(env) {
  const {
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
  } = env;

function updateRightTab(tab) {
  state.activeRightTab = tab;
  updateSideTabButtons();
  renderRightPanel(true);
}

function updateLeftTab(tab) {
  state.activeLeftTab = tab;
  updateSideTabButtons();
  renderLeftPanel(true);
}

function bindTopControls() {
  // 实验下拉框填充
  dom.expSelect.innerHTML = `<option value="" disabled>选择内置实验…</option>` +
    EXPERIMENTS.map((e) => `<option value="${esc(e.id)}">${esc(e.code)} · ${esc(e.shortTitle)}（${esc(e.level)}）</option>`).join('');

  dom.expSelect.addEventListener('change', () => {
    const id = dom.expSelect.value;
    if (id) loadExperiment(id, state.mode);
  });

  dom.modeDemoBtn.addEventListener('click', () => {
    if (state.experiment && state.mode !== 'demo') loadExperiment(state.experiment, 'demo');
    else if (!state.experiment) loadExperiment('nand-basic', 'demo');
  });
  dom.modePracticeBtn.addEventListener('click', () => {
    const exp = state.experiment || getExperimentById(dom.expSelect.value) || EXPERIMENTS[0];
    if (!state.experiment || state.mode !== 'practice') loadExperiment(exp, 'practice');
  });
  dom.reloadExpBtn.addEventListener('click', () => {
    const exp = state.experiment || getExperimentById(dom.expSelect.value) || EXPERIMENTS[0];
    loadExperiment(exp, state.mode);
  });

  dom.toggleLeftBtn.addEventListener('click', () => {
    document.body.classList.toggle('hide-left');
    dom.toggleLeftBtn.textContent = document.body.classList.contains('hide-left') ? '▶' : '◀';
    measureView();
    updateViewportTransform();
  });
  dom.toggleRightBtn.addEventListener('click', () => {
    document.body.classList.toggle('hide-right');
    dom.toggleRightBtn.textContent = document.body.classList.contains('hide-right') ? '◀' : '▶';
    measureView();
    updateViewportTransform();
  });

  $$('.side-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.leftTab) updateLeftTab(btn.dataset.leftTab);
      if (btn.dataset.rightTab) updateRightTab(btn.dataset.rightTab);
    });
  });

  dom.openTruthBtn.addEventListener('click', openTruthModal);
  dom.openReportBtn.addEventListener('click', openReportModal);
  dom.openFileBtn.addEventListener('click', openFileModal);
  dom.openHelpBtn.addEventListener('click', openHelpModal);
  dom.undoBtn.addEventListener('click', undo);
  dom.redoBtn.addEventListener('click', redo);
  dom.zoomOutBtn.addEventListener('click', () => zoomAt(1 / 1.2));
  dom.zoomInBtn.addEventListener('click', () => zoomAt(1.2));
  dom.zoomFitBtn.addEventListener('click', fitToView);
  dom.clearWiresBtn.addEventListener('click', clearAllWires);
  dom.resetStateBtn.addEventListener('click', resetSimStateOnly);
  dom.clockPulseBtn.addEventListener('click', sendClockPulse);
  dom.clockAutoBtn.addEventListener('click', toggleAutoClock);
  dom.ttlPullUpToggle.addEventListener('change', () => {
    state.ttlPullUp = dom.ttlPullUpToggle.checked;
    runSimulation();
    renderAll();
    toast(state.ttlPullUp ? '已开启「TTL 悬空近似高」对比模式：浮空 Z 输入内部近似按高电平读取（导线颜色仍显示 Z 提醒你它确实悬空）' : '已关闭 TTL 悬空近似：悬空输入输出按严格 Z/不定状态传播');
  });
  dom.ercPill.addEventListener('click', () => {
    updateRightTab('diagnostics');
    if (window.innerWidth < 1200) document.body.classList.remove('hide-right');
  });
  dom.runVerifyBtn.addEventListener('click', runAndShowVerification);

  // Modal 开关
  dom.modalCloseBtn.addEventListener('click', closeModal);
  dom.modalBackdrop.addEventListener('click', (e) => {
    if (e.target === dom.modalBackdrop) closeModal();
  });

  dom.importFileInput.addEventListener('change', () => {
    const file = dom.importFileInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        loadImportedCircuit(parsed, `文件「${file.name}」`);
        closeModal();
      } catch (err) {
        toast(`导入失败：${err.message}`, 'err');
      }
      dom.importFileInput.value = '';
    };
    reader.onerror = () => toast('读取文件失败', 'err');
    reader.readAsText(file, 'utf-8');
  });
}

function bindActionDelegation() {
  document.addEventListener('click', (e) => {
    const stopper = e.target.closest('[data-stop="1"]');
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;

    switch (action) {
      case 'close-modal':
        closeModal();
        break;
      case 'cancel-pending':
        state.pendingFrom = null;
        renderAll();
        break;
      case 'clear-net-highlight':
        state.highlightNetId = null;
        state.selectedWireId = null;
        renderAll();
        break;
      case 'assist-active-step':
        if (state.activeStepId) assistStepById(state.activeStepId);
        break;
      case 'pick-step': {
        if (stopper) break;
        state.activeStepId = el.dataset.id;
        renderLeftPanel();
        renderCanvas();
        renderContextBanner();
        break;
      }
      case 'assist-step':
        assistStepById(el.dataset.id);
        break;
      case 'center-step': {
        const step = state.experiment?.steps.find((s) => s.id === el.dataset.id);
        if (!step) break;
        const compIds = new Set(step.pairs.flatMap(([a, b]) => [a[0], b[0]]));
        centerOnComps([...compIds]);
        break;
      }
      case 'switch-mode':
        if (state.experiment) loadExperiment(state.experiment, el.dataset.mode);
        else loadExperiment('nand-basic', el.dataset.mode);
        break;
      case 'assist-all':
        if (state.modalKind) closeModal();
        assistAllSteps();
        break;
      case 'load-exp-card':
        loadExperiment(el.dataset.id, state.mode);
        break;
      case 'open-picker-blank-back':
        updateLeftTab('palette');
        break;
      case 'add-comp':
        addCompFromPalette(el.dataset.type);
        break;
      case 'new-blank':
      case 'modal-new-blank':
        if (state.modalKind) closeModal();
        newBlankCircuit();
        break;
      case 'modal-reload-current':
        if (state.experiment) { closeModal(); loadExperiment(state.experiment, state.mode); }
        break;
      case 'locate-wire': {
        const wire = state.circuit.wires.find((w) => w.id === el.dataset.id);
        if (!wire) break;
        const before = dom.leftPanel.scrollTop;
        state.selectedWireId = wire.id;
        state.selectedCompId = null;
        renderCanvas();
        renderSelectionActions();
        if (el.dataset.id && e.target.closest('.wire-row')) {
          dom.leftPanel.scrollTop = before;
        } else {
          const compIds = [wire.from.comp, wire.to.comp];
          centerOnComps(compIds);
          updateRightTab('inspector');
        }
        renderStatus();
        break;
      }
      case 'locate-diag': {
        const d = state.simulation.diagnostics[Number(el.dataset.idx)];
        if (!d || !d.targets.length) { toast('该提示没有具体引脚坐标'); break; }
        const compIds = [...new Set(d.targets.map((t) => t.compId))];
        centerOnComps(compIds);
        state.flashPinKeys = d.targets.map((t) => pinKey(t.compId, t.pinNum));
        const first = d.targets[0];
        state.highlightNetId = state.simulation.pinNetOf[pinKey(first.compId, first.pinNum)] || null;
        renderCanvas();
        renderContextBanner();
        clearTimeout(runtime.flashTimer);
        runtime.flashTimer = setTimeout(() => {
          state.flashPinKeys = [];
          renderCanvas();
        }, 4500);
        break;
      }
      case 'pick-pinout-chip':
        state.pinoutType = el.dataset.type;
        state.pinoutInstanceId = state.circuit.components.find((c) => c.type === state.pinoutType)?.id || '';
        renderRightPanel(true);
        break;
      case 'pinout-pin-net': {
        if (!state.pinoutInstanceId) { toast('画布上当前没有该型号芯片实例，无法定位网络'); break; }
        const pin = Number(el.dataset.pin);
        state.highlightNetId = state.simulation.pinNetOf[pinKey(state.pinoutInstanceId, pin)] || null;
        state.selectedCompId = state.pinoutInstanceId;
        centerOnComps([state.pinoutInstanceId]);
        renderCanvas();
        renderSelectionActions();
        renderContextBanner();
        break;
      }
      case 'inspector-pin-net': {
        if (!state.selectedCompId) break;
        const pin = Number(el.dataset.pin);
        state.highlightNetId = state.simulation.pinNetOf[pinKey(state.selectedCompId, pin)] || null;
        renderCanvas();
        renderContextBanner();
        break;
      }
      case 'select-diagnostics-tab':
        updateRightTab('diagnostics');
        break;
      case 'set-switch-value':
        if (state.selectedCompId) setSwitchValue(state.selectedCompId, Number(el.dataset.val));
        break;
      case 'toggle-selected-comp':
        if (state.selectedCompId) toggleCompValue(state.selectedCompId);
        break;
      case 'mirror-selected-comp':
        mirrorSelected();
        break;
      case 'duplicate-selected-comp':
        duplicateSelected();
        break;
      case 'center-selected-comp':
        if (state.selectedCompId) centerOnComps([state.selectedCompId]);
        break;
      case 'disconnect-selected-comp':
        if (state.selectedCompId) commitCircuit(disconnectComponent(state.circuit, state.selectedCompId), { toastMsg: '已断开该元件的全部导线' });
        break;
      case 'delete-selected':
        deleteSelected();
        break;
      case 'select-wire-net': {
        const w = state.circuit.wires.find((x) => x.id === state.selectedWireId);
        if (w) state.highlightNetId = state.simulation.pinNetOf[pinKey(w.from.comp, w.from.pin)] || null;
        renderCanvas();
        renderContextBanner();
        break;
      }
      /* 真值表 Modal */
      case 'truth-refresh': {
        state.truthSelectedVars = $$('input[name="truth-var-check"]:checked', dom.modalBody).map((i) => i.value);
        computeCurrentTruthTable();
        state.truthSelectedRowIdx = findCurrentLiveRowIndex(state.truthData);
        renderTruthModalBody();
        break;
      }
      case 'truth-preset-vars': {
        const expDefaults = state.experiment?.defaultVariables || getDefaultTruthVarIds();
        state.truthSelectedVars = expDefaults;
        computeCurrentTruthTable();
        renderTruthModalBody();
        break;
      }
      case 'truth-all-vars': {
        state.truthSelectedVars = getSwitchVariables(state.circuit).map((v) => v.id);
        computeCurrentTruthTable();
        renderTruthModalBody();
        break;
      }
      case 'truth-run-verify':
        runAndShowVerification();
        break;
      case 'verify-retry':
        state.lastVerification = null;
        runAndShowVerification();
        break;
      case 'truth-apply-selected-row':
        applyTruthRowToSwitches(state.truthSelectedRowIdx);
        break;
      case 'download-truth-csv': {
        const tt = state.truthData || computeCurrentTruthTable();
        downloadText(`${bundleSvgFilename()}-真值表.csv`, generateTruthTableCsv(tt), 'text/csv;charset=utf-8');
        toast('已导出 CSV 真值表（带 UTF-8 BOM，可直接用 Excel 打开不乱码）', 'ok');
        break;
      }
      /* 报告 Modal */
      case 'report-tab': {
        saveReportMetaFromInputs();
        state.reportPreviewTab = el.dataset.tab;
        buildReportContext();
        renderReportModalBody();
        break;
      }
      case 'report-refresh-preview': {
        saveReportMetaFromInputs();
        buildReportContext();
        renderReportModalBody();
        toast('报告预览已更新', 'ok');
        break;
      }
      case 'download-report-html': {
        saveReportMetaFromInputs();
        const b = buildReportContext();
        downloadText(`${b.filenameBase}.html`, b.html, 'text/html;charset=utf-8');
        toast('已下载打印版 HTML：双击用浏览器打开，点击右上角按钮即可另存为 PDF', 'ok');
        break;
      }
      case 'download-report-md': {
        saveReportMetaFromInputs();
        const b = buildReportContext();
        downloadText(`${b.filenameBase}.md`, b.markdown, 'text/markdown;charset=utf-8');
        toast('已下载 Markdown 实验报告', 'ok');
        break;
      }
      case 'download-report-svg': {
        const svg = renderExportSvg(state.circuit, state.simulation, { title: state.experiment?.title || state.circuit.title });
        downloadText(`${bundleSvgFilename()}-电路图.svg`, svg, 'image/svg+xml;charset=utf-8');
        toast('已导出高清矢量电路图 SVG（可无损放大插入 Word/PPT）', 'ok');
        break;
      }
      case 'download-report-csv': {
        saveReportMetaFromInputs();
        buildReportContext();
        downloadText(`${bundleSvgFilename()}-真值表.csv`, generateTruthTableCsv(state.reportTruth), 'text/csv;charset=utf-8');
        toast('已导出真值表 CSV 文件', 'ok');
        break;
      }
      case 'download-projec