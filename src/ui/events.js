/**
 * 事件绑定模块：顶栏控制、动作分发、键盘快捷键与画布指针交互
 * 从 app.js 拆分出来，保持主控逻辑清晰；所有业务操作通过 env 上下文回调完成。
 */

export function createEventBindings(env) {
  const {
    $,
    app,
    getExp,
    refresh,
    scheduleRender,
    rerenderLeft,
    rerenderRight,
    openTruthModal,
    openReportModal,
    openProjectModal,
    openHelpModal,
    closeModal,
    saveProjectFile,
    importProjectFile,
    addComponentAt,
    deleteSelected,
    pushHistory,
    commitCircuit,
    connectPins,
    autoConnectNextUnconnected,
    autoConnectAllRemaining,
    selectCurrentStep,
    sendClockPulse,
    setClockRunning,
    loadExperiment,
    verifyCurrentExperiment,
    loadPresetModel,
    exportStandaloneSvg,
    toast,
    fitView,
    centerOnPin,
    zoomAt,
    getPinScreenPosition
  } = env;

  function bindTopControls() {
    $('#experiment-select').addEventListener('change', (e) => {
      loadExperiment(e.target.value, 'practice');
    });

    $('#seg-practice').addEventListener('click', () => {
      const exp = getExp();
      if (!exp) {
        toast('当前为自定义电路，先选择一个内置实验即可使用闯关模式', 'info');
        return;
      }
      if (app.mode !== 'practice') loadExperiment(exp.id, 'practice');
    });

    $('#seg-demo').addEventListener('click', () => {
      const exp = getExp();
      if (!exp) {
        toast('当前为自定义电路，先选择一个内置实验即可加载演示', 'info');
        return;
      }
      if (app.mode !== 'demo') loadExperiment(exp.id, 'demo');
    });

    $('#btn-truth').addEventListener('click', openTruthModal);
    $('#btn-report').addEventListener('click', openReportModal);
    $('#btn-project').addEventListener('click', openProjectModal);
    $('#btn-help').addEventListener('click', openHelpModal);

    $('#btn-undo').addEventListener('click', undo);
    $('#btn-redo').addEventListener('click', redo);
    $('#btn-fit').addEventListener('click', fitView);
    $('#btn-verify').addEventListener('click', () => verifyCurrentExperiment(true));
    $('#btn-erc-pill').addEventListener('click', () => {
      app.rightTab = 'diagnostics';
      document.body.classList.remove('hide-right');
      refresh();
    });

    $('#btn-pulse').addEventListener('click', () => sendClockPulse());
    $('#btn-run-clock').addEventListener('click', () => setClockRunning(!app.clockRunning));

    $('#chk-power-dots').addEventListener('change', (e) => {
      app.showPowerWires = e.target.checked;
      refresh();
    });
    $('#chk-float-pullup').addEventListener('change', (e) => {
      app.floatingPullup = e.target.checked;
      refresh();
    });

    $('#btn-toggle-left').addEventListener('click', () => {
      document.body.classList.toggle('hide-left');
      setTimeout(() => { fitView(false); }, 30);
    });
    $('#btn-toggle-right').addEventListener('click', () => {
      document.body.classList.toggle('hide-right');
      setTimeout(() => { fitView(false); }, 30);
    });

    $('.topbar-left-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-left-tab]');
      if (btn) {
        app.leftTab = btn.dataset.leftTab;
        rerenderLeft();
      }
    });

    $('.side-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-right-tab]');
      if (btn) {
        app.rightTab = btn.dataset.rightTab;
        document.querySelectorAll('.side-tabs [data-right-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        rerenderRight();
      }
    });

    document.querySelectorAll('.left-panel-tabs .side-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        app.leftTab = btn.dataset.leftTab;
        document.querySelectorAll('.left-panel-tabs .side-tab').forEach((b) => b.classList.toggle('active', b === btn));
        rerenderLeft();
      });
    });
  }

  function undo() {
    if (!app.history.length) return;
    app.redoStack.push(JSON.parse(JSON.stringify(app.circuit)));
    app.circuit = app.history.pop();
    app.pendingFrom = null;
    refresh();
  }

  function redo() {
    if (!app.redoStack.length) return;
    app.history.push(JSON.parse(JSON.stringify(app.circuit)));
    app.circuit = app.redoStack.pop();
    app.pendingFrom = null;
    refresh();
  }

  function bindActionDelegation() {
    document.body.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      switch (action) {
        case 'goto-step': {
          app.activeStepIndex = Number(btn.dataset.index);
          app.leftTab = 'guide';
          document.querySelectorAll('.left-panel-tabs .side-tab').forEach((b) => b.classList.toggle('active', b.dataset.leftTab === 'guide'));
          refresh();
          break;
        }
        case 'auto-connect-step': {
          autoConnectNextUnconnected(true);
          break;
        }
        case 'auto-connect-all': {
          autoConnectAllRemaining();
          break;
        }
        case 'next-step': {
          selectCurrentStep(true);
          break;
        }
        case 'load-demo': {
          const exp = getExp();
          if (exp) loadExperiment(exp.id, 'demo');
          break;
        }
        case 'reset-practice': {
          const exp = getExp();
          if (exp) loadExperiment(exp.id, 'practice');
          break;
        }
        case 'clear-wires': {
          if (!app.circuit.wires.length) {
            toast('当前画布本来就没有导线', 'info');
            return;
          }
          pushHistory();
          commitCircuit({ ...app.circuit, wires: [] });
          app.selectedWireId = null;
          toast('已清空全部导线，元件位置保持不变');
          break;
        }
        case 'add-component': {
          addComponentAt(btn.dataset.type);
          break;
        }
        case 'locate-pins': {
          const keys = (btn.dataset.pins || '').split(',').filter(Boolean);
          if (keys.length) {
            app.flashPinKeys = keys;
            const [cid, pnum] = keys[0].split(':');
            centerOnPin(cid, Number(pnum));
            setTimeout(() => {
              app.flashPinKeys = [];
              scheduleRender();
            }, 3800);
          }
          break;
        }
        case 'locate-diag': {
          const idx = Number(btn.dataset.index);
          const d = app.simResult?.diagnostics?.[idx];
          if (d) {
            app.highlightNetId = d.netId || null;
            const pins = (d.pins || []).map(([c, p]) => `${c}:${p}`);
            app.flashPinKeys = pins;
            if (d.pins?.[0]) centerOnPin(d.pins[0][0], d.pins[0][1]);
            scheduleRender();
            setTimeout(() => {
              app.flashPinKeys = [];
              scheduleRender();
            }, 4200);
          }
          break;
        }
        case 'select-chip-pinout': {
          app.pinoutChipId = btn.dataset.compId;
          app.rightTab = 'pinout';
          document.querySelectorAll('.side-tabs [data-right-tab]').forEach((b) => b.classList.toggle('active', b.dataset.rightTab === 'pinout'));
          rerenderRight();
          break;
        }
        case 'delete-selected': {
          deleteSelected();
          break;
        }
        case 'duplicate-comp': {
          duplicateSelectedComp();
          break;
        }
        case 'mirror-comp': {
          mirrorSelectedComp();
          break;
        }
        case 'rotate-step-nav': {
          const dir = Number(btn.dataset.dir || 1);
          const total = getExp()?.steps?.length || 1;
          app.activeStepIndex = Math.max(0, Math.min(total - 1, (app.activeStepIndex || 0) + dir));
          refresh();
          break;
        }
        case 'open-truth': openTruthModal(); break;
        case 'open-report': openReportModal(); break;
        case 'open-project': openProjectModal(); break;
        case 'export-svg': exportStandaloneSvg(); break;
        case 'export-project-json': saveProjectFile(); break;
        case 'trigger-import-json': {
          $('#file-import-json').click();
          break;
        }
        case 'close-modal': closeModal(); break;
        case 'send-pulse': sendClockPulse(); break;
        case 'verify-now': verifyCurrentExperiment(true); break;
        case 'focus-comp': {
          const comp = app.circuit.components.find((c) => c.id === btn.dataset.compId);
          if (comp) {
            app.selectedCompId = comp.id;
            app.selectedWireId = null;
            app.rightTab = 'props';
            document.querySelectorAll('.side-tabs [data-right-tab]').forEach((b) => b.classList.toggle('active', b.dataset.rightTab === 'props'));
            centerOnPin(comp.id, getFirstPinNum(comp));
            refresh();
          }
          break;
        }
        default:
          break;
      }
    });

    $('#file-import-json').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (file) await importProjectFile(file);
      e.target.value = '';
    });

    // 属性面板输入实时绑定
    document.addEventListener('input', (e) => {
      const el = e.target;
      if (!el.dataset || !el.dataset.prop) return;
      const comp = app.circuit.components.find((c) => c.id === app.selectedCompId);
      if (!comp) return;
      const prop = el.dataset.prop;
      let value = el.type === 'checkbox' ? (el.checked ? 1 : 0) : el.type === 'number' ? Number(el.value) : el.value;
      if (prop === 'activeLow') value = el.checked;
      if (prop === 'mirror') value = el.checked;
      pushHistory();
      comp[prop] = value;
      if (prop === 'frequency') comp.frequency = Math.max(0.2, Math.min(20, Number(value) || 1));
      refresh({ skipRight: el.type === 'text' });
    });

    document.addEventListener('change', (e) => {
      const el = e.target;
      if (el.dataset && el.dataset.prop) {
        rerenderRight();
      }
    });

    // Modal 背景点击关闭
    document.addEventListener('mousedown', (e) => {
      if (e.target.classList && e.target.classList.contains('modal-backdrop')) {
        closeModal();
      }
    });
  }

  function getFirstPinNum(comp) {
    const { getComponentDef } = env.chipsApi;
    const def = getComponentDef(comp.type);
    return def?.pins?.[0]?.num || 1;
  }

  function duplicateSelectedComp() {
    const comp = app.circuit.components.find((c) => c.id === app.selectedCompId);
    if (!comp) return;
    pushHistory();
    const newId = env.nextCompId(comp.type);
    const copy = { ...JSON.parse(JSON.stringify(comp)), id: newId, x: comp.x + 36, y: comp.y + 36, label: `${comp.label}_copy` };
    commitCircuit({ ...app.circuit, components: [...app.circuit.components, copy] });
    app.selectedCompId = newId;
    toast(`已复制为 ${copy.label}`);
  }

  function mirrorSelectedComp() {
    const comp = app.circuit.components.find((c) => c.id === app.selectedCompId);
    if (!comp || (comp.type !== 'INPUT' && comp.type !== 'LED' && comp.type !== 'CLOCK')) {
      toast('开关、时钟源和指示灯支持左右镜像，芯片请按缺口方向识别引脚', 'info');
      return;
    }
    pushHistory();
    comp.mirror = !comp.mirror;
    refresh();
  }

  // ---------------- 键盘快捷键 ----------------
  function onKeyDown(e) {
    const tag = (e.target && e.target.tagName) || '';
    const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;

    if (e.key === 'Escape') {
      if (document.querySelector('.modal-backdrop')) {
        closeModal();
        return;
      }
      if (app.pendingFrom) {
        app.pendingFrom = null;
        scheduleRender();
        toast('已取消当前连线', 'info');
      }
      return;
    }

    if (inField) return;

    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    } else if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      duplicateSelectedComp();
    } else if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      openReportModal();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteSelected();
    } else if (e.key === 'f' || e.key === 'F') {
      mirrorSelectedComp();
    } else if (e.key === '0') {
      fitView();
    } else if (e.key === 't' || e.key === 'T') {
      openTruthModal();
    } else if (e.key === 'p' || e.key === 'P') {
      sendClockPulse();
    }
  }

  // ---------------- 画布指针交互 ----------------
  function bindCanvasPointer() {
    const stage = $('#canvas-stage');
    let dragState = null;

    function clientToWorld(clientX, clientY) {
      const rect = stage.getBoundingClientRect();
      return {
        x: (clientX - rect.left - app.panX) / app.zoom,
        y: (clientY - rect.top - app.panY) / app.zoom
      };
    }

    stage.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const pinEl = e.target.closest('[data-pin]');
      if (pinEl) {
        disconnectPinPins(pinEl.dataset.comp, Number(pinEl.dataset.pin));
        return;
      }
      const wireEl = e.target.closest('[data-wire]');
      if (wireEl) {
        pushHistory();
        const wid = wireEl.dataset.wire;
        commitCircuit({ ...app.circuit, wires: app.circuit.wires.filter((w) => w.id !== wid) });
        if (app.selectedWireId === wid) app.selectedWireId = null;
        toast('已删除该导线');
        return;
      }
      const compEl = e.target.closest('[data-comp-body]');
      if (compEl) {
        app.selectedCompId = compEl.dataset.compBody;
        app.selectedWireId = null;
        app.rightTab = 'props';
        document.querySelectorAll('.side-tabs [data-right-tab]').forEach((b) => b.classList.toggle('active', b.dataset.rightTab === 'props'));
        refresh();
      }
    });

    function disconnectPinPins(compId, pinNum) {
      const hit = app.circuit.wires.filter(
        (w) => (w.from.comp === compId && Number(w.from.pin) === pinNum) || (w.to.comp === compId && Number(w.to.pin) === pinNum)
      );
      if (!hit.length) return;
      pushHistory();
      const ids = new Set(hit.map((w) => w.id));
      commitCircuit({ ...app.circuit, wires: app.circuit.wires.filter((w) => !ids.has(w.id)) });
      toast(`已断开该引脚的 ${hit.length} 根连线`);
    }

    stage.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return; // 右键交给 contextmenu
      const pinEl = e.target.closest('[data-pin]');
      const wireEl = e.target.closest('[data-wire]');
      const compEl = e.target.closest('[data-comp-body]');

      if (pinEl) {
        const compId = pinEl.dataset.comp;
        const pinNum = Number(pinEl.dataset.pin);
        if (app.pendingFrom) {
          if (app.pendingFrom.comp !== compId || app.pendingFrom.pin !== pinNum) {
            connectPins(app.pendingFrom, { comp: compId, pin: pinNum });
            app.pendingFrom = null;
            refresh();
            return;
          }
          app.pendingFrom = null;
          scheduleRender();
          return;
        }
        // 开始拖拽连线：若原地松开且未移动，视为点选进入 pendingFrom
        dragState = {
          kind: 'pin',
          compId,
          pinNum,
          startX: e.clientX,
          startY: e.clientY,
          moved: false
        };
        stage.setPointerCapture(e.pointerId);
        e.preventDefault();
        return;
      }

      if (wireEl) {
        app.selectedWireId = wireEl.dataset.wire;
        app.selectedCompId = null;
        app.highlightNetId = null;
        refresh();
        return;
      }

      if (compEl) {
        const compId = compEl.dataset.compBody;
        const comp = app.circuit.components.find((c) => c.id === compId);
        if (!comp) return;
        app.selectedCompId = compId;
        app.selectedWireId = null;
        app.pendingFrom = null;
        const world = clientToWorld(e.clientX, e.clientY);
        dragState = {
          kind: 'comp',
          compId,
          offsetX: comp.x - world.x,
          offsetY: comp.y - world.y,
          startX: e.clientX,
          startY: e.clientY,
          moved: false,
          snapshotPushed: false
        };
        stage.setPointerCapture(e.pointerId);
        scheduleRender();
        rerenderRight();
        e.preventDefault();
        return;
      }

      // 空白画布：取消选择并平移
      app.pendingFrom = null;
      app.highlightNetId = null;
      if (app.selectedCompId || app.selectedWireId) {
        app.selectedCompId = null;
        app.selectedWireId = null;
        rerenderRight();
      }
      dragState = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        panX: app.panX,
        panY: app.panY
      };
      stage.setPointerCapture(e.pointerId);
      scheduleRender();
    });

    stage.addEventListener('pointermove', (e) => {
      if (app.pendingFrom && !dragState) {
        app.pointerWorld = clientToWorld(e.clientX, e.clientY);
        scheduleRender();
        return;
      }
      if (!dragState) return;
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      if (Math.hypot(dx, dy) > 4) dragState.moved = true;

      if (dragState.kind === 'pan') {
        app.panX = dragState.panX + dx;
        app.panY = dragState.panY + dy;
        scheduleRender();
      } else if (dragState.kind === 'comp') {
        if (!dragState.moved) return;
        if (!dragState.snapshotPushed) {
          pushHistory();
          dragState.snapshotPushed = true;
        }
        const world = clientToWorld(e.clientX, e.clientY);
        const comp = app.circuit.components.find((c) => c.id === dragState.compId);
        if (comp) {
          comp.x = Math.round((world.x + dragState.offsetX) / 4) * 4;
          comp.y = Math.round((world.y + dragState.offsetY) / 4) * 4;
          scheduleRender();
        }
      } else if (dragState.kind === 'pin' && dragState.moved) {
        app.pointerWorld = clientToWorld(e.clientX, e.clientY);
        app.pendingFrom = { comp: dragState.compId, pin: dragState.pinNum };
        scheduleRender();
      }
    });

    stage.addEventListener('pointerup', (e) => {
      if (!dragState) return;
      if (dragState.kind === 'pin') {
        const targetPin = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-pin]');
        if (dragState.moved) {
          if (targetPin) {
            const tc = targetPin.dataset.comp;
            const tp = Number(targetPin.dataset.pin);
            if (tc !== dragState.compId || tp !== dragState.pinNum) {
              connectPins({ comp: dragState.compId, pin: dragState.pinNum }, { comp: tc, pin: tp });
            }
          }
          app.pendingFrom = null;
          app.pointerWorld = null;
          refresh();
        } else {
          // 纯点击引脚：进入待连接状态，并高亮所属网络
          app.pendingFrom = { comp: dragState.compId, pin: dragState.pinNum };
          app.selectedCompId = null;
          app.selectedWireId = null;
          scheduleRender();
        }
      } else if (dragState.kind === 'comp') {
        if (dragState.moved) {
          // 移动完成，确保持久化与面板同步
          refresh();
        } else {
          const comp = app.circuit.components.find((c) => c.id === dragState.compId);
          if (comp && comp.type === 'INPUT') {
            pushHistory();
            comp.value = Number(comp.value) ? 0 : 1;
            refresh();
          } else if (comp && comp.type === 'CLOCK') {
            pushHistory();
            comp.value = Number(comp.value) ? 0 : 1;
            refresh();
          }
        }
      }
      try { stage.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      dragState = null;
    });

    stage.addEventListener('pointercancel', () => {
      if (dragState?.kind === 'comp' && dragState.moved) refresh();
      dragState = null;
      app.pendingFrom = null;
      app.pointerWorld = null;
      scheduleRender();
    });

    // 双击引脚拆线、双击元件镜像
    stage.addEventListener('dblclick', (e) => {
      const pinEl = e.target.closest('[data-pin]');
      if (pinEl) {
        disconnectPinPins(pinEl.dataset.comp, Number(pinEl.dataset.pin));
        return;
      }
      const compEl = e.target.closest('[data-comp-body]');
      if (compEl) {
        app.selectedCompId = compEl.dataset.compBody;
        mirrorSelectedComp();
      }
    });

    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const rect = stage.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      zoomAt(factor, sx, sy);
    }, { passive: false });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', () => scheduleRender());
  }

  return { bindTopControls, bindActionDelegation, bindCanvasPointer };
}
