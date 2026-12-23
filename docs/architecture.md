# LogicLab Studio 架构与技术设计文档

## 1. 总体架构

LogicLab Studio 采用“**纯函数仿真内核 + 纯字符串 SVG 渲染器 + 轻量 UI 控制器**”三层结构。最核心的设计目标是：

- **零第三方依赖、零构建步骤**：直接用浏览器原生 ES Modules 加载；没有 Webpack/Vite 打包过程，`src/core` 下的文件可以同时被浏览器和 Node.js 单元测试原样导入。
- **单一数据源渲染**：画布上的实时图、导出的 `.svg` 文件、报告里内嵌的电路图、README 里的预览 SVG，全部调用同一个 `renderExportSvg` / `renderInteractiveSvg` 函数，保证“所见即所得”。

![架构图](images/architecture.svg)

```text
用户点击/拖拽/快捷键
      ↓
src/ui/app.js（不可变状态更新 + 历史栈 push）
      ↓
src/core/model.js（生成新 circuit JSON）
      ↓
src/core/engine.js（并查集建网 → 四值迭代求解 → DFF 状态更新 → ERC → 实时观察窗）
      ↓
simResult（pinValues / ledStates / diagnostics / summary）
      ↓
src/ui/panel-templates.js（左/右侧栏纯 HTML 模板） + src/ui/svg-renderer.js（纯字符串 SVG） → 插入画布/侧栏 DOM、导出 SVG 或嵌入报告
```

---

## 2. 电路数据模型（Circuit JSON）

电路结构是纯 JSON（可直接序列化到 `localStorage` 自动保存、导出 `.json` 工程文件或通过 `structuredClone` 深拷贝）：

```json
{
  "version": 1,
  "title": "EXP-05 · 4 位加法器（283）（综合）",
  "experimentId": "adder-283",
  "components": [
    { "id": "u1", "type": "74LS283", "x": 450, "y": 300, "label": "U1" },
    { "id": "inA", "type": "INPUT", "x": 120, "y": 200, "label": "A1(2⁰)", "value": 0 }
  ],
  "wires": [
    { "id": "w1", "from": { "comp": "vcc1", "pin": 1 }, "to": { "comp": "u1", "pin": 16 } }
  ]
}
```

- `model.js` 中的所有编辑函数（`addComponent`、`removeComponent`、`updateComponent`、`addWire`、`removeWire`、`disconnectPin`）都返回**新对象**而不修改入参。UI 层在每次提交修改前把旧 JSON 字符串压入撤销栈（上限 60 步），从而实现零副作用的 `Ctrl+Z` / `Ctrl+Y`。
- `sanitizeCircuit(raw)` 对导入的 JSON 做防御性清洗：过滤未知元件类型、纠正非数值坐标、去重无向重复导线（把 `{A->B}` 和 `{B->A}` 视为同一条连接）。

---

## 3. 四值逻辑与电气网络仿真（engine.js）

### 3.1 四值信号

仿真信号集合为 `S = {'0', '1', 'Z', 'X'}`：

- `0` / `1`：确定的逻辑低 / 高电平；
- `Z`（高阻/浮空）：引脚没有驱动源或接线断开（例如未上电芯片的输出、悬空输入）；
- `X`（不定态）：多个驱动源冲突（如一高一低），或触发器上电未复位且状态无法确定。

### 3.2 并查集（Union-Find）合并电气节点

每一根导线连接的是两个物理引脚，而“同一个电气网络”可能有分叉（比如一个开关同时连到芯片的 1 脚、2 脚和另一个芯片的输入）。仿真时先对所有引脚运行并查集 `union(pinA, pinB)` 合并网络：

- 每个网络汇总其上的驱动源（开关输出、VCC/GND 电源引脚、逻辑门输出脚、LED 引脚不驱动）；
- 若网络中直接包含 `VCC` 驱动且无 GND 冲突，则网络基础电平为 `1`；若包含 `GND` 驱动则为 `0`；
- 若同一个网络上同时被强制驱动为 `0` 和 `1`（例如电源直接对地短接，或两个芯片输出门一个推 1 一个推 0），网络电平判为 **`X`**，并触发 `POWER_SHORT` 或 `OUTPUT_CONFLICT` 诊断；
- 若网络上没有任何有效驱动源，网络电平为 **`Z`**。

### 3.3 不动点迭代与组合环路

组合逻辑通常有前后级依赖。求解器最多迭代 `maxIterations`（引脚数的常数倍上限）次：每一轮根据芯片当前所有输入脚所在网络的电平重新计算输出脚电平并回填网络，直到所有引脚电平不再变化（收敛）。

- **组合环路检测**：图遍历 + Tarjan 强连通分量算法（SCC）检测芯片门级依赖图。如果发现非自反馈缓冲的非平凡强连通环（例如两个非门首尾相接形成 RS 振荡环），报 `COMB_LOOP` 错误并避免死循环。

### 3.4 74LS74 时序状态机与事件触发

D 触发器不能靠纯组合迭代求解，因为它有记忆。`app.js` 维护一个持久的 `simState`（记录每个 74LS74 元件当前的 `q` 状态及上一拍的输入采样电平）：

1. **异步优先**：每次求解先检查 `CLR̄` 与 `PRĒ`：若 `CLR̄=0` 立即置 `q=0`；若 `PRĒ=0` 则置 `q=1`（两者同时为 `0` 报 ERC error，状态按不定处理）。
2. **上升沿检测**：当时钟输入网络电平从非 `1` 跳变为 `1`（`prevClk !== '1' && clk === '1'`）时，采样此刻 `D` 输入电平更新 `q`。
3. **反馈回路支持**：二分频电路把 `Q̄` 连回 `D`——组合迭代收敛后 `D` 拿到稳定的新 `Q̄` 电平，只在时钟上升沿采样一次，不会在一个时钟脉冲内连续翻转多次（真实边沿触发器特性）。

### 3.5 TTL 悬空近似（`ttlPullUp`）

真实双极型 TTL（74LS 系列）输入悬空时，由于内部多发射极管偏置，某些情况下等效为高电平，但 datasheet 明确建议**不要依赖悬空**。本仿真默认采用严格教学口径：悬空 `Z` 输入传播高阻/不定态并触发 ERC 警告；当用户勾选 `ttlPullUp` 时，在逻辑门读取输入电平的环节将浮空 `Z` 近似视为高电平 `1`（画布连线颜色仍保持灰色 `Z` 以提醒它物理上并未连接），方便教师讲解两种观点的差异。

---

## 4. 自动绕障布线（geometry.js）

连线坐标来自 `getPinPosition(comp, pin)`（由芯片封装几何 `DIP_GEOMETRY` 精确计算）：

- `getRoutingObstacles` 收集所有芯片本体（含顶部副标题文字走廊）、开关卡片、LED 灯体以及电源/接地符号的包围矩形并外扩安全边距；
- `buildWirePath(p1, p2, obstacles)` 先尝试**三次贝塞尔曲线**（控制点沿引脚法线方向伸出，保证离开引脚时垂直于芯片边缘，走线顺滑自然），采样 28 段检查是否与任何障碍矩形相交；
- 若无碰撞直接返回平滑曲线；若有碰撞，则生成候选**正交折线集合**（单折点、H-V-H、V-H-V，候选通道坐标包含各障碍边缘外扩位置），按“**零穿体优先 → 总长度短 → 拐弯数少**”打分，选出最优折线并用 `Q` 二次贝塞尔倒圆角（圆角半径随相邻段长自适应收缩）输出。

---

## 5. 真值表与功能自检的解耦设计

很多教学工具只比较“你接的线是否和标准答案一样”，这对学生非常不友好（用不同门实现同样逻辑被判错）。

LogicLab Studio 把验收标准定为**行为级**：
- **输入**：电路中的 `INPUT` / `CLOCK` 元件档位；
- **期望与实际输出**：电路中 `LED` 元件引脚的**实际逻辑电平**（即使指示灯配置了“低电平点亮”，比较值也是引脚真实电平，避免物理电平与视觉亮灭混淆）。

- **组合电路**：按 `variableIds` 指定的变量顺序（第一个变量为最高位，行按 `0..2^n-1` 递增）枚举全部组合，模拟开关置位并调用 `simulate`，与 `experiment.verify.expected(inputValues)` 逐行比对。像 74LS283 预设的 9 个开关（A4~A1, B4~B1, C0）共 **512 行**也能在百毫秒级全量跑完。
- **时序电路**：按实验定义的激励脚本逐步施加开关组合与时钟动作，记录每步的实际电平与期望值并生成 `trace` 明细表，写进导出的实验报告里。

---

## 6. 报告导出与安全

`src/core/report.js` 是无 DOM 纯字符串模块，输出三类文本：

1. **Markdown**（`buildReportMarkdown`）：标准 GFM 表格，自动转义用户标签里的竖线 `|` 防止破坏表格结构，内嵌相对路径 `./xxx-电路图.svg`。
2. **HTML 报告**（`buildReportHtml`）：完整 `<html>` 文档，内联 CSS `@page { size: A4 landscape; margin: ... }` 打印样式、分页控制 `break-inside: avoid`、内嵌矢量 SVG 电路图与“另存为 PDF”操作提示按钮。**所有用户输入（姓名、心得、元件自定义标签）均经过 `escapeHtml` 转义**，防止把 `<script>` 写进报告 HTML 触发 XSS。
3. **CSV 真值表**（`generateTruthTableCsv`）：首字符写入 Unicode `U+FEFF`（BOM），确保微软 Excel 在 Windows 中文系统下直接双击打开时按 UTF-8 解码而不乱码；含逗号、引号、换行的字段按 RFC 4180 用双引号包裹。

---

## 7. 测试金字塔

- **底层（Node 单元测试，36 项，`npm test`）**：覆盖芯片引脚手册断言、四值逻辑运算、并查集网络、ERC 规则、DFF 边沿与异步优先、8 个预设全量自检、故障注入（交换输出线必须被验收抓出）、几何绕障、报告转义、本地服务器路径穿越防护。
- **顶层（无头 Chrome E2E，11 大场景，`npm run test:e2e`）**：用 Node 内置 `WebSocket` 直连 Chrome `--remote-debugging-port`，通过 `Input.dispatchMouseEvent` / `dispatchKeyEvent` 派发真实系统级输入事件，测试真实 DOM 命中、SVG 重绘后的事件连续性、键盘快捷键、以及通过 CDP `Browser.setDownloadBehavior` 验证文件真实下载落盘。相比只用 JSDOM 的单测，它能抓到 CSS `display` 覆盖 `[hidden]` 属性遮挡画布、DOM 重绘导致 `dblclick` 失效这类**真实浏览器渲染层 bug**。
