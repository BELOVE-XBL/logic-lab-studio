/**
 * 无头 Chrome 端到端（E2E）测试脚本 —— 零第三方依赖
 * 使用 Chrome DevTools Protocol（CDP）直连本机 Chrome / Edge 的 --headless=new 实例。
 *
 * 后台静默保障：
 *  - 子进程 spawn 一律带 windowsHide: true
 *  - 强制 --headless=new，使用全新临时 --user-data-dir，绝不动用户日常浏览器配置
 *  - 运行结束关闭自己启动的 Chrome 子进程与临时 HTTP 服务
 *
 * 用法：
 *   node scripts/e2e.mjs                 # 仅跑 E2E 断言（CI 使用）
 *   node scripts/e2e.mjs --screenshots   # 跑 E2E 并把本地预览 PNG 输出到仓库外 ../logic-lab-previews/
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, PROJECT_ROOT } from './serve.mjs';

const SAVE_SCREENSHOTS = process.argv.includes('--screenshots') || process.env.SAVE_SCREENSHOTS === '1';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findBrowser() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('未找到 Chrome/Chromium/Edge 浏览器，可通过环境变量 CHROME_PATH 指定浏览器可执行文件路径');
}

async function httpJson(url, method = 'GET') {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const res = await fetch(url, { method, signal: ctrl.signal });
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.exceptions = [];
    this.consoleErrors = [];
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${JSON.stringify(msg.error.data || '')})`));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.exceptions.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || '未知异常');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        this.consoleErrors.push((msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(`页面内执行表达式失败: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}\n表达式: ${expression.slice(0, 200)}`);
    }
    return res.result?.value;
  }

  async waitFor(expression, timeoutMs = 12000, label = expression) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const ok = await this.eval(`Boolean(${expression})`);
      if (ok) return true;
      await sleep(120);
    }
    throw new Error(`等待超时：${label}`);
  }

  async mouseClick(x, y, { button = 'left', clickCount = 1 } = {}) {
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount, buttons: button === 'left' ? 1 : 2 });
    await sleep(25);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, clickCount, buttons: 0 });
    await sleep(60);
  }

  async mouseDoubleClick(x, y) {
    await this.mouseClick(x, y, { button: 'left', clickCount: 1 });
    await this.mouseClick(x, y, { button: 'left', clickCount: 2 });
  }

  async mouseRightClick(x, y) {
    await this.mouseClick(x, y, { button: 'right', clickCount: 1 });
  }

  async mouseDrag(x1, y1, x2, y2) {
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
    for (let s = 1; s <= 10; s++) {
      const u = s / 10;
      await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + (x2 - x1) * u, y: y1 + (y2 - y1) * u, button: 'left', buttons: 1 });
      await sleep(14);
    }
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(90);
  }

  async key(key, code, modifiers = 0) {
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers });
    await sleep(50);
  }

  close() {
    try { this.ws?.close(); } catch { /* ignore */ }
  }
}

const results = [];
async function runCase(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log(`  ✔ ${name} (${Date.now() - t0} ms)`);
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
    console.error(`  ✘ ${name}\n    ${err.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(`断言失败：${msg}`);
}

async function main() {
  const browserBin = findBrowser();
  console.log(`使用无头浏览器：${browserBin}（后台运行，不会弹出窗口）`);

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'logiclab-chrome-'));
  const downloadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'logiclab-dl-'));
  const screenshotDir = process.env.SCREENSHOT_DIR || path.resolve(PROJECT_ROOT, '..', 'logic-lab-previews');

  const srv = await startServer({ port: 0, host: '127.0.0.1' });
  let chrome = null;
  let cdp = null;

  try {
    chrome = spawn(browserBin, [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-sync',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-default-apps',
      '--mute-audio',
      '--window-size=1680,1000',
      `--user-data-dir=${userDataDir}`,
      '--remote-debugging-port=0',
      'about:blank'
    ], { stdio: 'ignore', windowsHide: true });

    const portFile = path.join(userDataDir, 'DevToolsActivePort');
    let port = null;
    const tStart = Date.now();
    while (Date.now() - tStart < 20000) {
      if (fs.existsSync(portFile)) {
        const txt = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
        if (txt[0]) { port = Number(txt[0]); break; }
      }
      await sleep(120);
    }
    if (!port) throw new Error('Chrome DevToolsActivePort 未在限定时间内生成');

    // 找到页面 target 并连接
    let wsUrl = null;
    for (let i = 0; i < 30 && !wsUrl; i++) {
      try {
        const targets = await httpJson(`http://127.0.0.1:${port}/json/list`);
        const page = targets.find((t) => t.type === 'page');
        if (page?.webSocketDebuggerUrl) wsUrl = page.webSocketDebuggerUrl;
      } catch { /* 浏览器尚在初始化 */ }
      if (!wsUrl) await sleep(150);
    }
    if (!wsUrl) throw new Error('无法获取页面 WebSocket 调试地址');

    cdp = new CdpClient(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    try { await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir }); } catch { /* 兼容不同内核 */ }
    try { await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir, eventsEnabled: true }); } catch { /* ignore */ }

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1680, height: 1000, deviceScaleFactor: 1, mobile: false });

    // 打开本地服务页面并等待模块加载就绪
    await cdp.send('Page.navigate', { url: srv.url });
    try {
      await cdp.waitFor('window.__logicLabReady === true', 15000, 'LogicLab Studio 前端模块加载完成');
    } catch (err) {
      const pageErrs = await cdp.eval('(window.__lastModuleError || "")').catch(() => '');
      throw new Error(`${err.message}\n未捕获异常：\n${cdp.exceptions.join('\n---\n') + '\nConsoleErrors:\n' + cdp.consoleErrors.join('\n')}\n页面附加错误：${pageErrs}`);
    }
    await sleep(200);

    const pinCenter = async (compId, pinNum) => {
      const p = await cdp.eval(`(() => {
        const el = document.querySelector('[data-comp="${compId}"][data-pin="${pinNum}"]');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      assert(p, `画布上应存在引脚 ${compId}:${pinNum}`);
      return p;
    };

    const bodyCenter = async (compId) => {
      const p = await cdp.eval(`(() => {
        const el = document.querySelector('[data-comp-body="${compId}"]');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      assert(p, `画布上应存在元件 ${compId}`);
      return p;
    };

    console.log('\n开始 E2E 测试用例：');

    await runCase('首屏渲染完整工作台、电路图 SVG 与三栏面板', async () => {
      const title = await cdp.eval('document.title');
      assert(title.includes('LogicLab Studio'), `标题应为 LogicLab Studio，实际 ${title}`);
      const info = await cdp.eval('logicLab.getState()');
      assert(info.experimentId === 'adder-283', `默认首屏应为 adder-283，实际 ${info.experimentId}`);
      assert(info.wires > 10 && info.errors === 0 && info.warnings === 0, `首屏电路应已接好且无 ERC 问题：${JSON.stringify(info)}`);
      const pinCount = await cdp.eval('document.querySelectorAll(".pin-handle [data-pin]").length');
      assert(pinCount > 20, `引脚交互热区数量应大于 20，实际 ${pinCount}`);
    });

    await runCase('浏览器环境内核自检：8 个实验预设全部功能验收通过且 ERC 全零', async () => {
      const list = await cdp.eval('logicLab.runAllPresetChecks()');
      assert(Array.isArray(list) && list.length === 8, '应返回 8 个实验的自检结果');
      for (const r of list) {
        assert(r.passed && r.errors === 0 && r.warnings === 0 && r.infos === 0, `${r.code} 自检失败：${JSON.stringify(r)}`);
      }
      // runAllPresetChecks 恢复了原现场
      const info = await cdp.eval('logicLab.getState()');
      assert(info.experimentId === 'adder-283', '自检后应恢复之前的现场实验');
    });

    await runCase('真实鼠标点击两个引脚完成连线（点-点连线）', async () => {
      await cdp.eval('localStorage.clear(); logicLab.loadExperiment("nand-basic", "practice")');
      await sleep(120);
      const p1 = await pinCenter('vcc1', 1);
      const p2 = await pinCenter('u1', 14);
      await cdp.mouseClick(p1.x, p1.y);
      const pending = await cdp.eval('document.getElementById("context-banner").textContent');
      assert(pending.includes('已选起点'), '点击起点引脚后上下文横幅应提示已选起点');
      await cdp.mouseClick(p2.x, p2.y);
      const wires = await cdp.eval('logicLab.getCircuit().wires');
      assert(wires.length === 1, `两点连线后应有 1 根导线，实际 ${wires.length}`);
      const pairOk = (wires[0].from.comp === 'vcc1' && wires[0].to.comp === 'u1' && wires[0].to.pin === 14) ||
        (wires[0].to.comp === 'vcc1' && wires[0].from.comp === 'u1' && wires[0].from.pin === 14);
      assert(pairOk, `导线两端应对应 vcc1:1 与 u1:14，实际 ${JSON.stringify(wires[0])}`);
    });

    await runCase('真实鼠标按住拖拽连线、双击引脚拆线与右键拆线', async () => {
      await cdp.eval('logicLab.loadExperiment("nand-basic", "practice")');
      await sleep(100);
      // 拖拽连接 inA:1 -> u1:1
      const a = await pinCenter('inA', 1);
      const b = await pinCenter('u1', 1);
      await cdp.mouseDrag(a.x, a.y, b.x, b.y);
      let wires = await cdp.eval('logicLab.getCircuit().wires');
      assert(wires.length === 1, `拖拽连线后应有 1 根导线，实际 ${wires.length}`);

      // 再连一根 inB:1 -> u1:2，随后双击 u1:2 拆掉它
      const c1 = await pinCenter('inB', 1);
      const c2 = await pinCenter('u1', 2);
      await cdp.mouseClick(c1.x, c1.y);
      await cdp.mouseClick(c2.x, c2.y);
      wires = await cdp.eval('logicLab.getCircuit().wires');
      assert(wires.length === 2, '第二次连线后应有 2 根导线');

      const u2Pos = await pinCenter('u1', 2);
      await cdp.mouseDoubleClick(u2Pos.x, u2Pos.y);
      wires = await cdp.eval('logicLab.getCircuit().wires');
      assert(wires.length === 1, `双击引脚拆线后应剩 1 根导线，实际 ${wires.length}`);

      // 右键点击第一根导线删除它（在路径长度比例采样中找到不被元件遮挡的点）
      const wireMid = await cdp.eval(`(() => {
        const el = document.querySelector('[data-wire="${wires[0].id}"]');
        const len = el.getTotalLength();
        for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
          const pt = el.getPointAtLength(len * f);
          const p = new DOMPoint(pt.x, pt.y).matrixTransform(el.getScreenCTM());
          const hit = document.elementFromPoint(p.x, p.y);
          if (hit && hit.dataset && hit.dataset.wire === '${wires[0].id}') return { x: p.x, y: p.y };
        }
        return null;
      })()`);
      assert(wireMid, '应能找到未被遮挡的导线点用于右键拆除测试');
      await cdp.mouseRightClick(wireMid.x, wireMid.y);
      await sleep(120);
      wires = await cdp.eval('logicLab.getCircuit().wires');
      assert(wires.length === 0, `右键导线拆除后应为 0 根导线，实际 ${wires.length}`);
    });

    await runCase('点击开关切换 0/1、Ctrl+Z 撤销与 Esc 取消选中', async () => {
      await cdp.eval('logicLab.loadExperiment("nand-basic", "demo")');
      await sleep(100);
      const before = await cdp.eval('logicLab.getCircuit().components.find(c => c.id === "inA").value');
      const s = await bodyCenter('inA');
      await cdp.mouseClick(s.x, s.y);
      const after = await cdp.eval('logicLab.getCircuit().components.find(c => c.id === "inA").value');
      assert(after === (before ? 0 : 1), `点击开关后档位应翻转：${before} -> ${after}`);

      // Ctrl+Z 撤销开关切换
      await cdp.key('z', 'KeyZ', 2); // modifiers=2 表示 Ctrl
      const undone = await cdp.eval('logicLab.getCircuit().components.find(c => c.id === "inA").value');
      assert(undone === before, `Ctrl+Z 撤销后开关值应恢复为 ${before}，实际 ${undone}`);

      await cdp.key('Escape', 'Escape');
      await sleep(60);
      const selCleared = await cdp.eval('!document.getElementById("selection-actions") || document.getElementById("selection-actions").hidden');
      assert(selCleared, 'Esc 后选中操作浮条应隐藏');
    });

    await runCase('闯关模式逐步代连流程（全由界面按钮触发）与全实验练习流通过', async () => {
      await cdp.eval('localStorage.clear(); logicLab.loadExperiment("half-adder", "practice")');
      await sleep(80);
      assert(await cdp.eval('logicLab.getCircuit().wires.length') === 0, '练习初始应无导线');
      const stepIds = await cdp.eval('logicLab.getCircuit() && Array.from(document.querySelectorAll(".step-card")).map(el => el.dataset.id)');
      assert(stepIds.length >= 4, '左侧应渲染全部闯关步骤卡片');
      for (const sid of stepIds) {
        // 若步骤卡片未展开则先点击展开，再点“帮我连好本步”
        await cdp.eval(`(() => {
          const card = document.querySelector('.step-card[data-id="${sid}"]');
          if (!card.classList.contains('active')) card.click();
          const btn = document.querySelector('[data-action="assist-step"][data-id="${sid}"]');
          btn.click();
          return true;
        })()`);
        await sleep(60);
      }
      const finalInfo = await cdp.eval('logicLab.getState()');
      const v = await cdp.eval('logicLab.runVerification()');
      assert(v.passed === true, `界面按钮逐步代连后功能自检应通过：${v.summary}`);
      assert(finalInfo.errors === 0 && finalInfo.warnings === 0, '代连后 ERC 应无错误与警告');

      const r1 = await cdp.eval('logicLab.runPracticeFlow("full-adder")');
      assert(r1.initialWires === 0 && r1.passed, `full-adder 闯关流应通过：${JSON.stringify(r1)}`);
    });

    await runCase('74LS74 二分频器：点击顶部“发送时钟脉冲”按钮，Q 灯按节拍翻转', async () => {
      await cdp.eval('localStorage.clear(); logicLab.loadExperiment("clock-divider", "demo")');
      await sleep(100);
      // 通过引脚提示文本读取 Q 灯实时电平
      const readQLevel = () => cdp.eval(`(() => {
        const title = document.querySelector('[data-comp="ledQ"][data-pin="1"] title')?.textContent || '';
        const m = title.match(/当前\\s+([HL])/);
        return m ? m[1] : title;
      })()`);

      const seq = [];
      for (let i = 0; i < 4; i++) {
        await cdp.eval('document.getElementById("clock-pulse-btn").click()');
        await sleep(420);
        seq.push(await readQLevel());
      }
      assert(seq[0] !== seq[1] && seq[1] !== seq[2] && seq[0] === seq[2], `4 次时钟脉冲下 Q 应以 2 为周期交替，实测：${seq.join(',')}`);
    });

    await runCase('ERC 诊断拦截人为接线错误（电源对地短接）', async () => {
      await cdp.eval('logicLab.loadExperiment("nand-basic", "demo")');
      await cdp.eval('logicLab.importCircuitJson((() => { const c = logicLab.getCircuit(); c.wires.push({ id: "short_test", from: { comp: "vcc1", pin: 1 }, to: { comp: "gnd1", pin: 1 } }); return c; })())');
      const st = await cdp.eval('logicLab.getState()');
      assert(st.errors >= 1, `短接电源后应出现 ERC 错误，实际 errors=${st.errors}`);
      // 切到诊断标签并点击定位按钮
      await cdp.eval('document.querySelector("[data-right-tab=\\"diagnostics\\"]").click()');
      await sleep(80);
      const diagText = await cdp.eval('document.getElementById("right-panel").textContent');
      assert(diagText.includes('短接'), '诊断面板应显示电源短接相关错误');
      await cdp.eval('document.querySelector("[data-action=\\"locate-diag\\"]")?.click()');
      await sleep(100);
    });

    await runCase('真值表 Modal：渲染表格、点击行应用到开关、运行验收', async () => {
      await cdp.eval('localStorage.clear(); logicLab.loadExperiment("half-adder", "demo")');
      await sleep(80);
      await cdp.eval('document.getElementById("open-truth-btn").click()');
      await cdp.waitFor('!document.getElementById("modal-backdrop").hidden');
      const rowCount = await cdp.eval('document.querySelectorAll("#truth-table-el tbody tr").length');
      assert(rowCount === 4, `半加器默认 2 个变量应生成 4 行真值表，实际 ${rowCount}`);

      // 双击第一行（A=0, B=0）应用到画布开关
      await cdp.eval(`(() => {
        const tr = document.querySelector('#truth-table-el tbody tr[data-row-idx="0"]');
        tr.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      })()`);
      await sleep(120);
      const aVal = await cdp.eval('logicLab.getCircuit().components.find(c => c.id === "inA").value');
      assert(aVal === 0, '应用真值表第 1 行后 inA 应为 0');

      await cdp.eval('document.querySelector("[data-action=\\"truth-run-verify\\"]").click()');
      await sleep(150);
      const verText = await cdp.eval('document.getElementById("verification-result-box").textContent');
      assert(verText.includes('功能验收通过'), `真值表内自检应通过，实际：${verText}`);
      await cdp.key('Escape', 'Escape');
      assert(await cdp.eval('document.getElementById("modal-backdrop").hidden'), 'Esc 键应关闭 Modal');
    });

    await runCase('报告导出 Modal：填写信息、更新预览、真实下载 HTML/Markdown/SVG 文件落盘校验', async () => {
      await cdp.eval('document.getElementById("open-report-btn").click()');
      await cdp.waitFor('!document.getElementById("modal-backdrop").hidden');
      await cdp.eval(`(() => {
        const input = document.querySelector('[data-report-meta="student"]');
        input.value = '测试同学';
        input.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('[data-action="report-refresh-preview"]').click();
      })()`);
      await sleep(250);
      const md = await cdp.eval('logicLab.generateReportMarkdown()');
      assert(md.includes('测试同学'), '更新预览后 Markdown 报告应包含填入的姓名');
      assert(await cdp.eval('!!document.getElementById("report-preview-iframe")'), '应存在 A4 预览 iframe');

      for (const action of ['download-report-html', 'download-report-md', 'download-report-svg']) {
        await cdp.eval(`document.querySelector('[data-action="${action}"]').click()`);
        await sleep(450);
      }
      // 等待浏览器把下载文件写完（无 .crdownload 残留且 html/md/svg 三类文件均已落盘）
      let files = [];
      for (let i = 0; i < 40; i++) {
        files = fs.readdirSync(downloadDir).filter((f) => !f.endsWith('.crdownload') && !f.endsWith('.tmp'));
        if (files.some((f) => f.endsWith('.html')) && files.some((f) => f.endsWith('.md')) && files.some((f) => f.endsWith('.svg'))) break;
        await sleep(150);
      }
      assert(files.some((f) => f.endsWith('.html')), `下载目录应包含 HTML 报告，实际：${files.join(', ')}`);
      assert(files.some((f) => f.endsWith('.md')), '下载目录应包含 Markdown 报告');
      assert(files.some((f) => f.endsWith('.svg')), '下载目录应包含 SVG 电路图');

      const htmlFile = files.find((f) => f.endsWith('.html'));
      const htmlContent = fs.readFileSync(path.join(downloadDir, htmlFile), 'utf8');
      assert(htmlContent.includes('测试同学') && htmlContent.includes('<svg'), '下载到磁盘的 HTML 报告内容应完整');
      await cdp.eval('logicLab.closeModal()');
    });

    await runCase('元件库添加元件与“实物接线单”面板可用', async () => {
      await cdp.eval('localStorage.clear(); logicLab.loadExperiment("nand-basic", "demo")');
      await sleep(80);
      const beforeCount = await cdp.eval('logicLab.getCircuit().components.length');
      await cdp.eval('document.querySelector("[data-left-tab=\\"palette\\"]").click()');
      await cdp.eval('document.querySelector("[data-action=\\"add-comp\\"][data-type=\\"74LS04\\"]").click()');
      await sleep(120);
      const afterCount = await cdp.eval('logicLab.getCircuit().components.length');
      assert(afterCount === beforeCount + 1, '点击元件库 74LS04 后画布元件数应 +1');

      await cdp.eval('document.querySelector("[data-left-tab=\\"wiring\\"]").click()');
      await sleep(80);
      const rows = await cdp.eval('document.querySelectorAll(".wire-row").length');
      assert(rows === 11, `74LS00 预设接线单应列出 11 根线，实际 ${rows}`);
      await cdp.eval('document.querySelector("[data-action=\\"check-wire\\"]")?.click()');
      await sleep(60);
      assert(await cdp.eval('!!document.querySelector(".wire-row.checked")'), '勾选后应出现实物已核对样式');
    });

    // 遍历所有实验与全部左右侧页签，确保所有面板模板分支真实渲染过
    await cdp.eval(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      for (const id of ['nand-basic','half-adder','nand-half-adder','full-adder','adder-283','decoder-138','dff-latch','clock-divider']) {
        window.logicLab.loadExperiment(id, 'demo');
        await sleep(30);
        for (const t of ['guide', 'palette', 'wiring']) {
          const b = document.querySelector('[data-left-tab="' + t + '"]');
          if (b) { b.click(); await sleep(20); }
        }
        for (const t of ['diagnostics', 'pinout', 'inspector']) {
          const b = document.querySelector('[data-right-tab="' + t + '"]');
          if (b) { b.click(); await sleep(20); }
        }
        const body = document.querySelector('[data-hit-comp]') || document.querySelector('g[data-comp] rect') || document.querySelector('g[data-id]');
        if (body) { body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); body.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); await sleep(20); }
      }
      document.querySelector('[data-left-tab="guide"]')?.click();
      document.querySelector('[data-right-tab="diagnostics"]')?.click();
    })()`);
    await sleep(150);

    // 页面运行期间不应有未捕获 JS 异常
    assert(cdp.exceptions.length === 0, `页面出现未捕获异常：${cdp.exceptions.join('\n---\n')}`);

    if (SAVE_SCREENSHOTS) {
      console.log(`\n开始生成无头浏览器真实界面截图（输出到仓库外目录，不推送二进制）：\n  ${screenshotDir}`);
      fs.mkdirSync(screenshotDir, { recursive: true });

      const snap = async (filename, setupFn, waitMs = 350) => {
        await setupFn();
        await sleep(waitMs);
        await cdp.eval('(() => { const t = document.getElementById("toast-stack"); if (t) t.innerHTML = ""; })()');
        await sleep(60);
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        const outPath = path.join(screenshotDir, filename);
        fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
        console.log(`  📸 ${filename}`);
      };

      await snap('01-74LS283四位加法器工作台.png', async () => {
        await cdp.eval('localStorage.clear(); logicLab.loadExperiment("adder-283", "demo")');
        await cdp.eval('logicLab.fitToView()');
      }, 500);

      await snap('02-半加器闯关接线与分步引导.png', async () => {
        await cdp.eval('localStorage.clear(); logicLab.loadExperiment("half-adder", "practice")');
        // 先代连前两步，再展开第三步，展示“部分完成 + 当前目标虚线导引”
        // 注意每次 click 都会重绘左侧面板 DOM，因此每次都重新按索引查询卡片，避免操作已脱离文档的旧节点
        await cdp.eval(`(async () => {
          for (const idx of [0, 1]) {
            let cards = Array.from(document.querySelectorAll('.step-card'));
            if (!cards[idx]) throw new Error('缺少步骤卡片 ' + idx);
            if (!cards[idx].classList.contains('active')) cards[idx].click();
            cards = Array.from(document.querySelectorAll('.step-card'));
            const sid = cards[idx].dataset.id;
            const btn = document.querySelector('[data-action="assist-step"][data-id="' + sid + '"]');
            if (!btn) throw new Error('找不到步骤 ' + sid + ' 的代连按钮');
            btn.click();
          }
          const cards = Array.from(document.querySelectorAll('.step-card'));
          if (cards[2]) cards[2].click();
        })()`);
      }, 450);

      await snap('03-74LS138译码器与实时引脚速查.png', async () => {
        await cdp.eval('localStorage.clear(); logicLab.loadExperiment("decoder-138", "demo")');
        await cdp.eval('document.querySelector("[data-right-tab=\\"pinout\\"]").click()');
        await cdp.eval('document.querySelector("[data-action=\\"pick-pinout-chip\\"][data-type=\\"74LS138\\"]")?.click()');
        await cdp.eval('logicLab.fitToView()');
      }, 450);

      await snap('04-全加器真值表与功能自检.png', async () => {
        await cdp.eval('localStorage.clear(); logicLab.loadExperiment("full-adder", "demo")');
        await cdp.eval('logicLab.fitToView()');
        await cdp.eval('document.getElementById("open-truth-btn").click()');
      }, 450);
      await cdp.eval('logicLab.closeModal()');

      await snap('05-实验报告导出预览.png', async () => {
        await cdp.eval('localStorage.clear(); logicLab.loadExperiment("half-adder", "demo")');
        await cdp.eval('document.getElementById("open-report-btn").click()');
        await sleep(150);
        await cdp.eval(`(() => {
          const vals = {
            student: '李同学', studentId: '2024010203', className: '计算机科学与技术',
            notes: '先在仿真中检查了 74LS86 与 74LS08 的 14、7 脚供电，再核对半加器 XOR 与 AND 两路输出与真值表完全一致。'
          };
          for (const [k, v] of Object.entries(vals)) {
            const input = document.querySelector('[data-report-meta="' + k + '"]');
            input.value = v;
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }
          document.querySelector('[data-action="report-refresh-preview"]').click();
          const frame = document.getElementById('report-preview-iframe');
          // 报告预览默认会显示顶部，确保滚动到报告标题处展示完整抬头
          return true;
        })()`);
      }, 600);
      await cdp.eval('logicLab.closeModal()');

      await snap('06-ERC电气规则排错与定位高亮.png', async () => {
        await cdp.eval('localStorage.clear(); logicLab.loadExperiment("nand-basic", "demo")');
        await cdp.eval(`(() => {
          const c = logicLab.getCircuit();
          // 故意制造两个与非门输出顶牛 + 电源对地短接，演示排错定位
          const extra = [
            { id: 'bad1', from: { comp: 'vcc1', pin: 1 }, to: { comp: 'gnd1', pin: 1 } }
          ];
          logicLab.importCircuitJson({ ...c, wires: [...c.wires, ...extra] });
        })()`);
        await cdp.eval('document.querySelector("[data-right-tab=\\"diagnostics\\"]").click()');
        await cdp.eval('document.querySelector("[data-action=\\"locate-diag\\"]")?.click()');
      }, 450);
    }

    // 最后再次确认整个流程无未捕获异常
    assert(cdp.exceptions.length === 0, `端到端执行后累计异常：${cdp.exceptions.join('; ')}`);

    const failed = results.filter((r) => !r.ok);
    console.log(`\nE2E 汇总：共 ${results.length} 项，通过 ${results.length - failed.length} 项，失败 ${failed.length} 项。`);
    if (failed.length) process.exitCode = 1;
  } catch (err) {
    console.error('\nE2E 执行异常中断：', err);
    process.exitCode = 1;
  } finally {
    if (cdp) cdp.close();
    if (chrome) {
      try { chrome.kill('SIGKILL'); } catch { try { chrome.kill(); } catch { /* ignore */ } }
    }
    await srv.close();
    for (const dir of [userDataDir, downloadDir]) {
      for (let i = 0; i < 5; i++) {
        try { fs.rmSync(dir, { recursive: true, force: true }); break; } catch { await sleep(200); }
      }
    }
  }
}

main();
