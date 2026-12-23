import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoCircuit, getExperimentById, applyStartupState } from '../src/core/experiments.js';
import { simulate, generateTruthTable, verifyExperiment } from '../src/core/engine.js';
import { buildReportBundle, generateReportHtml, generateTruthTableCsv, escapeHtml, escapeMd } from '../src/core/report.js';
import { renderExportSvg, renderInteractiveSvg } from '../src/ui/svg-renderer.js';

function makeArgs() {
  const exp = getExperimentById('half-adder');
  const circuit = createDemoCircuit(exp);
  const simState = applyStartupState(circuit, exp);
  const simulation = simulate(circuit, { simState });
  const truthTable = generateTruthTable(circuit, { variableIds: exp.defaultVariables });
  const verification = verifyExperiment(circuit, exp);
  const canvasSvg = renderExportSvg(circuit, simulation, { title: exp.title });
  return { circuit, experiment: exp, simulation, truthTable, verification, canvasSvg };
}

test('SVG 渲染器：独立导出 SVG 结构完整、标题 XML 转义且无 NaN；交互画布包含连线与引脚事件属性', () => {
  const args = makeArgs();
  const svg = renderExportSvg(args.circuit, args.simulation, { title: '测试 <半加器> & "引脚"' });
  assert.ok(svg.startsWith('<svg'));
  assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.includes('测试 &lt;半加器&gt; &amp; &quot;引脚&quot;'));
  assert.ok(!/<title>.*undefined.*<\/title>/.test(svg));
  assert.ok(!/NaN|Infinity/.test(svg), 'SVG 中不得出现 NaN 或 Infinity 坐标');

  const liveSvg = renderInteractiveSvg(args.circuit, args.simulation, { selectedCompId: args.circuit.components[0].id, pendingFrom: { comp: 'u1', pin: 1 }, pointerWorld: { x: 300, y: 300 } });
  assert.ok(liveSvg.includes('id="circuit-svg"'));
  assert.ok(liveSvg.includes('id="world-viewport"'));
  assert.ok(liveSvg.includes('data-pin='));
  assert.ok(liveSvg.includes('data-wire='));
  assert.ok(liveSvg.includes('data-comp-body='));
});

test('Markdown 报告：包含核心章节、器材与接线清单、验收记录，且转义竖线防止破坏表格', () => {
  const args = makeArgs();
  const { markdown, filenameBase } = buildReportBundle({
    ...args,
    meta: { student: '张|三', studentId: '2024001', className: '计科1班', notes: '心得：A|B 测试 <script>alert(1)</script>' }
  });

  for (const sec of ['实验名称', '实验目的', '实验原理', '实验器材清单', '电路接线清单', '逻辑真值表', '电路功能自动验收', '常见故障', '实验心得']) {
    assert.ok(markdown.includes(sec), `Markdown 报告缺少章节：${sec}`);
  }
  assert.ok(markdown.includes('张\\|三'), 'Markdown 表格内的竖线必须转义为 \\|');
  assert.ok(markdown.includes('\\|B'), '心得中的竖线必须转义');
  assert.ok(filenameBase.includes('实验报告'));
  assert.ok(!/[\\/:*?"<>|]/.test(filenameBase), '导出文件名不得包含 Windows 非法字符');
});

test('HTML 报告：自包含内嵌电路图与 A4 横向打印样式，用户输入经过 HTML 转义防 XSS', () => {
  const args = makeArgs();
  const html = generateReportHtml({
    ...args,
    meta: {
      student: '<img src=x onerror=alert(1)>',
      studentId: '2024001',
      className: 'A"B',
      notes: '</div><script>alert("xss")</script>'
    }
  });
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('<svg'), 'HTML 报告必须内嵌电路 SVG');
  assert.ok(html.includes('@page'), 'HTML 报告必须包含打印分页样式');
  assert.ok(html.includes('size: A4 landscape'), '采用 A4 横向以容纳宽电路图');
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'), '用户输入的 HTML 标签必须被转义');
  assert.ok(!html.includes('<script>alert("xss")</script>'), 'notes 中的 script 标签必须被转义');
  assert.ok(html.includes(escapeHtml('<img src=x onerror=alert(1)>')));
});

test('CSV 真值表：以 UTF-8 BOM 开头兼容 Excel 中文，逗号与引号按 RFC 4180 转义', () => {
  const tt = {
    variables: [{ id: 'a', label: 'A(输入,低位)' }],
    outputs: [{ id: 'y', label: 'Y"输出"', activeLow: true }],
    rows: [
      { combo: { a: 0 }, outputs: { y: '0' } },
      { combo: { a: 1 }, outputs: { y: '1' } }
    ]
  };
  const csv = generateTruthTableCsv(tt);
  assert.equal(csv.charCodeAt(0), 0xfeff, 'CSV 第一字符必须是 BOM');
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('"输入_A(输入,低位)"') || lines[0].includes('"输入_A(输入,低位)"'));
  assert.ok(lines[0].includes('""输出""'), '双引号必须双写转义');
});

test('escapeHtml 与 escapeMd 基础边界值', () => {
  assert.equal(escapeHtml('&<>"\''), '&amp;&lt;&gt;&quot;&#39;');
  assert.equal(escapeMd('a|b\nc'), 'a\\|b<br>c');
});

test('本地静态服务器：正常返回页面与模块、MIME 正确，并拦截目录穿越与隐藏文件访问', async () => {
  const { startServer } = await import('../scripts/serve.mjs');
  const srv = await startServer({ port: 0, host: '127.0.0.1' });
  try {
    const home = await fetch(srv.url);
    assert.equal(home.status, 200);
    assert.ok(home.headers.get('content-type').includes('text/html'));
    const html = await home.text();
    assert.ok(html.includes('LogicLab Studio'));

    const js = await fetch(new URL('./src/ui/app.js', srv.url));
    assert.equal(js.status, 200);
    assert.ok(js.headers.get('content-type').includes('javascript'));

    const svg = await fetch(new URL('./src/ui/svg-renderer.js', srv.url));
    assert.equal(svg.status, 200);

    // 使用原始 HTTP 请求行发送未归一化的 ../ 与反斜杠穿越路径（fetch 客户端会预归一化路径）
    const { get } = await import('node:http');
    const rawStatus = (rawPath) => new Promise((resolve, reject) => {
      const req = get({ hostname: '127.0.0.1', port: srv.port, path: rawPath }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
    });

    const rawTraversal = await rawStatus('/%2e%2e/%2e%2e/package.json');
    assert.equal(rawTraversal, 403, `原始编码 ../ 穿越必须返回 403，实际 ${rawTraversal}`);

    const backslashTraversal = await rawStatus('/..%5c..%5cWindows%5cwin.ini');
    assert.equal(backslashTraversal, 403, `反斜杠目录穿越必须返回 403，实际 ${backslashTraversal}`);

    const dotfile = await fetch(new URL('./.gitignore', srv.url));
    assert.equal(dotfile.status, 403);

    const missing = await fetch(new URL('./not-exist-12345.html', srv.url));
    assert.equal(missing.status, 404);
  } finally {
    await srv.close();
  }
});
