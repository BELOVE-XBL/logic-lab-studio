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
      case 'download-project-json': {
        const data = JSON.stringify(state.circuit, null, 2);
        downloadText(`${bundleSvgFilename()}.json`, data, 'application/json;charset=utf-8');
        toast('工程 JSON 已导出', 'ok');
        break;
      }
      case 'trigger-import-json':
        dom.importFileInput.click();
        break;
    }
  });

  // change 事件派发（输入框、下拉框、复选框）
  document.addEventListener('change', (e) => {
    const target = e.target;
    const changeKind = target.dataset?.change;
    const reportKey = target.dataset?.reportMeta;

    if (reportKey) {
      state.reportMeta[reportKey] = target.value;
      return;
    }
    if (changeKind) {
      switch (changeKind) {
        case 'pinout-instance':
        state.pinoutInstanceId = target.value;
        renderRightPanel(true);
        break;
      case 'pinout-live':
        state.pinoutLive = target.checked;
        renderRightPanel(true);
        break;
      case 'comp-label': {
        const val = target.value.trim() || '未命名';
        if (state.selectedCompId) {
          commitCircuit(updateComponent(state.circuit, state.selectedCompId, { label: val }), { renderSides: true });
        }
        break;
      }
      case 'clock-frequency': {
        if (state.selectedCompId) {
          const f = Number(target.value) || 2;
          commitCircuit(updateComponent(state.circuit, state.selectedCompId, { frequency: f }), { autoAdvance: false });
        }
        break;
      }
        case 'led-activelow': {
          if (state.selectedCompId) {
            commitCircuit(updateComponent(state.circuit, state.selectedCompId, { activeLow: target.checked }), { autoAdvance: false });
          }
          break;
        }
      }
    }

    // 实物接线单勾选 / 真值表变量勾选
    if (target.dataset?.action === 'check-wire') {
      state.wiringChecked[target.dataset.id] = target.checked;
      const before = dom.leftPanel.scrollTop;
      renderLeftPanel(false);
      dom.leftPanel.scrollTop = before;
    } else if (target.dataset?.action === 'truth-var-toggle' || target.name === 'truth-var-check') {
      state.truthSelectedVars = $$('input[data-action="truth-var-toggle"]:checked, input[name="truth-var-check"]:checked', dom.modalBody)
        .map((i) => i.value);
      computeCurrentTruthTable();
      state.truthSelectedRowIdx = findCurrentLiveRowIndex(state.truthData);
      renderTruthModalBody();
    }
  });

  // 真值表行选中与双击应用
  dom.modalBody.addEventListener('click', (e) => {
    if (state.modalKind !== 'truth') return;
    const rowEl = e.target.closest('tr[data-row-idx]');
    if (!rowEl) return;
    const idx = Number(rowEl.dataset.rowIdx);
    state.truthSelectedRowIdx = idx;
    $$('#truth-table-el tbody tr', dom.modalBody).forEach((tr) => {
      tr.classList.toggle('selected-row', Number(tr.dataset.rowIdx) === idx);
    });
    const btn = $('#truth-apply-row-btn');
    if (btn) btn.disabled = false;
  });
  dom.modalBody.addEventListener('dblclick', (e) => {
    if (state.modalKind !== 'truth') return;
    const rowEl = e.target.closest('tr[data-row-idx]');
    if (!rowEl) return;
    applyTruthRowToSwitches(Number(rowEl.dataset.rowIdx));
  });

  window.addEventListener('keydown', (e) => {
    const tag = (e.target?.tagName || '').toUpperCase();
    const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;

    if (e.key === 'Escape') {
      if (!dom.modalBackdrop.hidden) { closeModal(); return; }
      if (state.pendingFrom) { state.pendingFrom = null; renderAll(); return; }
      if (state.highlightNetId || state.flashPinKeys.length) {
        state.highlightNetId = null;
        state.flashPinKeys = [];
        renderAll();
        return;
      }
      if (state.selectedCompId || state.selectedWireId) {
        state.selectedCompId = null;
        state.selectedWireId = null;
        renderAll();
      }
      return;
    }

    if (inField) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      duplicateSelected();
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (!dom.modalBackdrop.hidden) return;
      if (state.selectedCompId || state.selectedWireId) { e.preventDefault(); deleteSelected(); }
      return;
    }
    if (!dom.modalBackdrop.hidden) return;
    if (e.key === 'f' || e.key === 'F') mirrorSelected();
    else if (e.key === '+' || e.key === '=') zoomAt(1.2);
    else if (e.key === '-') zoomAt(1 / 1.2);
    else if (e.key === '0') fitToView();
  });
}

function applyTruthRowToSwitches(rowIdx) {
  const tt = state.truthData;
  if (!tt || rowIdx === null || rowIdx < 0 || !tt.rows[rowIdx]) return;
  const combo = tt.rows[rowIdx].combo;
  let next = state.circuit;
  for (const [id, val] of Object.entries(combo)) {
    next = updateComponent(next, id, { value: val });
  }
  commitCircuit(next, { autoAdvance: false, toastMsg: '已将所选真值表行的输入应用到画布开关', toastKind: 'ok' });
  if (state.modalKind === 'truth') renderTruthModalBody();
}

function saveReportMetaFromInputs() {
  $$('[data-report-meta]', dom.modalBody).forEach((input) => {
    state.reportMeta[input.dataset.reportMeta] = input.value;
  });
  try { localStorage.setItem(META_STORAGE_KEY, JSON.stringify(state.reportMeta)); } catch { /* ignore */ }
}

function bindCanvasPointer() {
  let pressPin = null; // { comp, pin, clientX, clientY }
  let lastPinTap = null; // { key, t } 手动双击检测（不怕 renderCanvas 重绘替换节点）
  let dragWire = null; // { from, moved }
  let dragComp = null; // { id, startX, startY, origX, origY, moved, historySnapshot }
  let panDrag = null; // { startX, startY, panX, panY, moved }

  dom.canvasStage.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const pinEl = e.target.closest('[data-pin]');
    if (pinEl) {
      const compId = pinEl.dataset.comp;
      const pinNum = Number(pinEl.dataset.pin);
      const next = disconnectPin(state.circuit, compId, pinNum);
      if (next.wires.length !== state.circuit.wires.length) {
        commitCircuit(next, { toastMsg: `已断开 ${pinRefLabel(state.circuit, compId, pinNum)} 的全部连线` });
      } else {
        toast('这个引脚当前没有连接导线');
      }
      return;
    }
    const wireEl = e.target.closest('[data-wire]');
    if (wireEl) {
      commitCircuit(removeWire(state.circuit, wireEl.dataset.wire), { toastMsg: '已拆除该导线' });
      return;
    }
    state.pendingFrom = null;
    state.highlightNetId = null;
    renderAll();
  });

  dom.canvasStage.addEventListener('dblclick', (e) => {
    const pinEl = e.target.closest('[data-pin]');
    if (!pinEl) return;
    e.preventDefault();
    const compId = pinEl.dataset.comp;
    const pinNum = Number(pinEl.dataset.pin);
    const beforeCount = state.circuit.wires.length;
    const next = disconnectPin(state.circuit, compId, pinNum);
    if (next.wires.length < beforeCount) {
      state.pendingFrom = null;
      commitCircuit(next, { toastMsg: `已拔下 ${pinRefLabel(state.circuit, compId, pinNum)} 上的导线` });
    }
  });

  dom.canvasStage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    zoomAt(factor, e.clientX, e.clientY);
  }, { passive: false });

  dom.canvasStage.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return; // 右键交给 contextmenu
    const pinEl = e.target.closest('[data-pin]');
    if (pinEl && e.button === 0) {
      pressPin = { comp: pinEl.dataset.comp, pin: Number(pinEl.dataset.pin), clientX: e.clientX, clientY: e.clientY };
      return;
    }

    const wireEl = e.target.closest('[data-wire]');
    if (wireEl && e.button === 0) {
      // 点击导线：选中并高亮所属网络（在 pointerup 时处理，避免和画布平移冲突）
      pressPin = null;
      panDrag = { startX: e.clientX, startY: e.clientY, panX: state.panX, panY: state.panY, moved: false, clickedWireId: wireEl.dataset.wire };
      return;
    }

    const bodyEl = e.target.closest('[data-comp-body]');
    if (bodyEl && e.button === 0) {
      const id = bodyEl.dataset.compBody;
      const comp = state.circuit.components.find((c) => c.id === id);
      if (!comp) return;
      dragComp = {
        id,
        startX: e.clientX,
        startY: e.clientY,
        origX: comp.x,
        origY: comp.y,
        moved: false,
        historySnapshot: JSON.stringify(state.circuit)
      };
      return;
    }

    // 空白处（左键或中键）：平移画布；抬起时若为点击则取消选中/取消连线
    panDrag = { startX: e.clientX, startY: e.clientY, panX: state.panX, panY: state.panY, moved: false, clickedWireId: null };
  });

  window.addEventListener('pointermove', (e) => {
    if (pressPin && !dragWire) {
      const dist = Math.hypot(e.clientX - pressPin.clientX, e.clientY - pressPin.clientY);
      if (dist > 10) {
        dragWire = { from: { comp: pressPin.comp, pin: pressPin.pin }, moved: true };
        pressPin = null;
      }
    }

    if (dragWire) {
      runtime.pointerWorldCache = toWorld(e.clientX, e.clientY);
      renderCanvas();
      return;
    }

    if (dragComp) {
      const dxScreen = e.clientX - dragComp.startX;
      const dyScreen = e.clientY - dragComp.startY;
      if (!dragComp.moved && Math.hypot(dxScreen, dyScreen) > 5) {
        dragComp.moved = true;
        pushHistorySnapshot(dragComp.historySnapshot);
        state.selectedCompId = dragComp.id;
        state.selectedWireId = null;
        state.highlightNetId = null;
      }
      if (dragComp.moved) {
        const nx = Math.round((dragComp.origX + dxScreen / state.zoom) / 4) * 4;
        const ny = Math.round((dragComp.origY + dyScreen / state.zoom) / 4) * 4;
        state.circuit = updateComponent(state.circuit, dragComp.id, { x: nx, y: ny });
        runSimulation();
        renderCanvas();
        renderInsightsBar();
      }
      return;
    }

    if (panDrag) {
      const dx = e.clientX - panDrag.startX;
      const dy = e.clientY - panDrag.startY;
      if (!panDrag.moved && Math.hypot(dx, dy) > 4) panDrag.moved = true;
      if (panDrag.moved) {
        state.panX = panDrag.panX + dx;
        state.panY = panDrag.panY + dy;
        updateViewportTransform();
        dom.canvasStage.style.cursor = 'grabbing';
      }
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (dragWire) {
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-pin]');
      const from = dragWire.from;
      dragWire = null;
      runtime.pointerWorldCache = null;
      if (target) {
        const to = { comp: target.dataset.comp, pin: Number(target.dataset.pin) };
        attemptConnect(from, to);
      } else {
        renderCanvas();
        toast('连线未落到目标引脚上，已取消（请把线放到圆点或引脚末端上）');
      }
      pressPin = null;
      return;
    }

    if (pressPin) {
      if (e.target.closest?.('[data-pin]') || document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-pin]')) {
        const clickedPinEl = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-pin]') || null;
        const clicked = clickedPinEl
          ? { comp: clickedPinEl.dataset.comp, pin: Number(clickedPinEl.dataset.pin) }
          : { comp: pressPin.comp, pin: pressPin.pin };
        const from = { comp: pressPin.comp, pin: pressPin.pin };
        pressPin = null;

        // 双击拆线识别：同一引脚 360ms 内连续点击两次即断开该脚全部导线（不受 SVG 重绘影响）
        const tapKey = `${from.comp}:${from.pin}`;
        const now = performance.now();
        if (lastPinTap && lastPinTap.key === tapKey && now - lastPinTap.t < 360) {
          lastPinTap = null;
          state.pendingFrom = null;
          const beforeCount = state.circuit.wires.length;
          const next = disconnectPin(state.circuit, from.comp, from.pin);
          if (next.wires.length < beforeCount) {
            commitCircuit(next, { toastMsg: `已拔下 ${pinRefLabel(state.circuit, from.comp, from.pin)} 上的导线` });
          } else {
            toast(`${pinRefLabel(state.circuit, from.comp, from.pin)} 当前没有连接导线`);
            renderAll();
          }
          return;
        }
        lastPinTap = { key: tapKey, t: now };

        if (state.pendingFrom) {
          if (state.pendingFrom.comp === from.comp && state.pendingFrom.pin === from.pin) {
            // 慢速再次点击同一引脚且超时（非双击）时取消起点；双击场景已在上面处理
            state.pendingFrom = null;
            renderAll();
          } else {
            attemptConnect(state.pendingFrom, clicked);
          }
        } else {
          state.pendingFrom = from;
          state.highlightNetId = null;
          renderAll();
        }
        return;
      }
      pressPin = null;
    }

    if (dragComp) {
      const wasMoved = dragComp.moved;
      const id = dragComp.id;
      dragComp = null;
      if (wasMoved) {
        // 拖动结束时统一收尾刷新侧栏与自动保存
        renderAll();
        scheduleAutosave();
      } else {
        const comp = state.circuit.components.find((c) => c.id === id);
        if (comp) {
          state.selectedCompId = id;
          state.selectedWireId = null;
          state.highlightNetId = null;
          if (comp.type === 'INPUT' || comp.type === 'CLOCK') {
            toggleCompValue(id);
            state.activeRightTab = 'inspector';
            updateSideTabButtons();
          } else {
            updateRightTab('inspector');
            renderCanvas();
            renderSelectionActions();
            renderContextBanner();
          }
        }
      }
      return;
    }

    if (panDrag) {
      const wasMoved = panDrag.moved;
      const clickedWireId = panDrag.clickedWireId;
      panDrag = null;
      dom.canvasStage.style.cursor = '';
      if (!wasMoved) {
        if (clickedWireId) {
          state.selectedWireId = clickedWireId;
          state.selectedCompId = null;
          state.highlightNetId = null;
          updateRightTab('inspector');
          renderCanvas();
          renderSelectionActions();
          renderContextBanner();
        } else {
          state.pendingFrom = null;
          state.highlightNetId = null;
          state.flashPinKeys = [];
          state.selectedCompId = null;
          state.selectedWireId = null;
          renderAll();
        }
      }
    }
  });

  // 视口尺寸自适应
  const ro = new ResizeObserver(() => {
    measureView();
    updateViewportTransform();
  });
  ro.observe(dom.canvasStage);
}

  return { bindTopControls, bindActionDelegation, bindCanvasPointer };
}
