# LogicLab Studio · 数字逻辑实验接线与验证工作台

> 专为 **74LS 数字电子技术课程** 打造的开源实验工作台：按真实 DIP 芯片引脚接线、实时四值仿真、ERC 电气规则排错、分步闯关练习、真值表自动生成与一键导出课程实验报告。**纯前端零依赖运行，无需构建、无需安装任何 npm 包。**

![CI](https://github.com/BELOVE-XBL/logic-lab-studio/actions/workflows/ci.yml/badge.svg)
![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![Zero Dependencies](https://img.shields.io/badge/runtime_dependencies-0-brightgreen)
![Chips](https://img.shields.io/badge/74LS_chips-9_series-orange)

![74LS283 四位加法器工作台与矢量接线图](docs/images/circuit-adder-283.svg)

---

## ✨ 为什么做这个工具？

在数字逻辑实验课（Proteus 仿真或面包板实物实验）中，同学最常踩的坑往往不是“不懂逻辑表达式”，而是：

- **引脚找错**：74LS283 是 16 脚封装（电源在 **16/8** 脚而不是 14/7），且 `Σ1` 在 **4** 脚、`Σ2` 反而在 **1** 脚；74LS138 的 `Y7` 在 7 脚、`Y0` 在 15 脚，输出**低电平有效**。
- **芯片没供电**：实验箱上只连了逻辑信号线忘了接 VCC/GND，现象是“输出莫名其妙乱跳”。
- **不知道错在哪**：Proteus 只告诉你灯不亮或逻辑不对，不会指出“你这两根线接反了”“这个输出脚悬空”还是“电源对地短接了”。
- **实验报告排版耗时**：接线图画不好、BOM 器材清单要手敲、真值表要一行行手填。

**LogicLab Studio 把“接线练习 → 排错 → 逻辑验证 → 出实验报告”串成一条完整闭环。**

---

## 🎯 核心特性

### 1. 真实 DIP 顶视图引脚 + 同门同色标记
- 芯片按实物顶视图绘制：**缺口朝上，1 脚在左上，逆时针编号**（DIP-14 的 14 脚在右上、7 脚在左下；DIP-16 的 16 脚在右上、8 脚在左下）。
- 引脚旁显示数据手册信号名（低有效信号画上横线，如 $\overline{G2A}$）和脚号。
- **同色小圆点**标记属于**同一个内部逻辑门**的引脚（例如 74LS00 的 1、2、3 脚共享蓝点，同属第 1 门），避免串错门。

### 2. 四值逻辑仿真（`0 / 1 / Z / X`）+ 电气规则检查（ERC）
内置 14 类电气诊断规则，不仅算逻辑，还检查“物理上能不能这么接”：

| 规则类别 | 举例 |
|---|---|
| 致命短路/顶牛 | +5V 电源与 GND 直接短接、两个输出一高一低对顶（`OUTPUT_CONFLICT`） |
| 供电检查 | 芯片 VCC 未接 +5V 或 GND 未接地（`CHIP_UNPOWERED`）、电源脚接反 |
| 悬空与误接 | 输入引脚悬空（`INPUT_FLOATING`，支持切换“TTL 悬空近似高”对比真实 TTL 特性）、`NC` 空脚被误接 |
| 时序安全 | 触发器 $\overline{CLR}$ 与 $\overline{PRE}$ 同时拉低非稳态、未供电触发电路 |
| 拓扑检查 | 组合逻辑环路（Tarjan 强连通分量检测）、输出并联、扇出过大提示 |

每条诊断都附带 **“怎么修”的人话建议** 和 **“🎯 在画布上定位问题”** 按钮（自动居中并红圈闪烁问题引脚、高亮整条电气网络）。

### 3. 闯关接线模式（从 0 根导线起步）
- **演示模式**：直接看标准接法与正确现象。
- **闯关接线**：只摆放芯片、开关和指示灯，**0 根导线**起步；画布用**青色流动虚线**标出当前步骤目标连接，步骤卡片展示接线原理与踩坑提示。
- 支持卡壳时单步“**帮我连好本步**”或“**全部代连演示**”，代连后自动进入功能自检。

### 4. 真值表自动枚举与功能自动验收
- 勾选任意输入开关作为变量（最多支持 9 个变量 = 512 行真值表全量枚举），自动计算输出列；**双击真值表某一行**可直接把该组输入应用到画布开关上观察现象。
- **功能自检**与接线步骤解耦：组合电路做全量真值表比对，时序电路做激励脚本测试。哪怕你不是按向导步骤接的线（比如用门电路自己搭了等价电路），只要功能正确同样判通过。

### 5. 实时运算观察窗 + 数据手册级引脚速查
- **74LS283 观察窗**：实时显示十进制算式（如 `10 + 9 + 0 = 19`），并把你画布上 LED 的实际亮灭读出来换算成 `C4×16 + Σ`，**如果你把 Σ1 和 Σ2 灯接错位，观察窗立刻指出实测值与理论值不符**。
- **74LS138 观察窗**：实时显示当前地址 `A₂A₁A₀`、使能条件是否满足、被选中的是哪一路 $\overline{Y_i}$。
- 右侧「引脚速查」标签页提供横向 DIP 引脚图，可开启**实时电平叠加**，直接对照实物芯片数脚接线。

![74LS283 数据手册级引脚图](docs/images/pinout-74LS283.svg)

### 6. 一键导出课程实验报告
点击右上角 **「导出实验报告」**，填入姓名、学号、班级、心得，自动整合实验原理、器材 BOM 清单、按“电源→输入→级联→输出”排序的接线清单、真值表、功能自检记录、ERC 结果与排错表：

- **打印版 HTML**（A4 横向排版，内嵌矢量电路图，浏览器 `Ctrl+P` 选“另存为 PDF”即可交作业）
- **Markdown**（可直接粘进 Typora / 飞书 / 语雀）
- **矢量电路图 SVG**（无损放大插入 Word / PPT）
- **真值表 CSV**（带 UTF-8 BOM，Excel 双击打开中文不乱码）与 **工程 JSON**（保存电路下次继续改）

---

## 🧪 内置 8 个课程实验

| 编号 | 实验 ID | 名称 | 使用芯片 | 验收方式 |
|---|---|---|---|---|
| EXP-01 | `nand-basic` | 74LS00 与非门功能测试（入门） | 74LS00 | 4 行真值表 |
| EXP-02 | `half-adder` | 半加器设计（异或门 + 与门） | 74LS86 + 74LS08 | 4 行真值表 |
| EXP-03 | `nand-half-adder` | 用与非门搭半加器（万能门应用） | 74LS00 | 4 行真值表 |
| EXP-04 | `full-adder` | 一位全加器设计 | 74LS86 + 74LS08 + 74LS32（按预设） | 8 行真值表 |
| EXP-05 | `adder-283` | 74LS283 四位超前进位加法器 | 74LS283 | 512 行全量比对 |
| EXP-06 | `decoder-138` | 74LS138 三线-八线译码器 | 74LS138 | 64 种输入组合全比对 |
| EXP-07 | `dff-latch` | 74LS74 D 触发器与锁存特性 | 74LS74 | 8 步时序激励脚本 |
| EXP-08 | `clock-divider` | 触发器构成分频器（二分频） | 74LS74 | 7 步时钟节拍脚本 |

> 所有 8 个预设的演示电路在单元测试与 CI 中均保证：**0 错误、0 警告、0 提示，功能验收 100% 通过**。

部分电路矢量图预览：

| 半加器（EXP-02） | 74LS138 译码器（EXP-06） |
|---|---|
| ![半加器](docs/images/circuit-half-adder.svg) | ![74LS138译码器](docs/images/circuit-decoder-138.svg) |

---

## 🚀 3 步跑起来（无需 npm install）

项目运行时**没有任何第三方依赖**，克隆下来就能跑。

### 环境要求
- 现代浏览器：Chrome / Edge / Firefox / Safari 均可（前端本身是纯 ES Module 静态网页，根本不需要 Node）。
- 本地预览服务器任选其一：
  - **方式 A（Node.js 18+）**：运行 `npm start`（等价于 `node scripts/serve.mjs`），打开终端提示的地址 `http://localhost:5173`。
  - **方式 B（装有 Python 的电脑）**：在项目根目录运行 `python -m http.server 8000`，浏览器访问 `http://localhost:8000`。
  - **方式 C**：直接把项目丢进 VS Code，用 Live Server 扩展打开 `index.html`。

> 为什么需要本地 HTTP 服务而不是双击 `index.html`？因为浏览器安全策略不允许 `file://` 协议页面加载 ES Module（`type="module"`）。

### 自定义端口与主机
```bash
node scripts/serve.mjs --port 8080 --host 127.0.0.1
```
端口被占用时会自动向后尝试空闲端口（最多 +20），**不会自动弹出浏览器窗口打扰你**。

---

## 🖱️ 画布操作速查

| 操作 | 方法 |
|---|---|
| 连线（点-点） | 点击第 1 个引脚圆点 → 再点击第 2 个引脚圆点 |
| 连线（拖拽） | 按住引脚圆点直接拖到目标引脚松开 |
| 切换开关 0/1 | 点击开关元件本体 |
| 拆开某引脚全部线 | **双击**该引脚圆点，或在该引脚上点**右键** |
| 删除单根导线 | 右键点击导线，或单击选中导线后按 `Delete` |
| 移动元件 | 按住元件本体拖动 |
| 画布平移 / 缩放 | 拖动空白区域 / 鼠标滚轮（按 `0` 一键适应全部元件） |
| 撤销 / 重做 | `Ctrl+Z` / `Ctrl+Y` |
| 复制 / 镜像元件 | `Ctrl+D` / `F`（开关、LED 端子镜像） |
| 取消连线 / 关闭弹窗 | `Esc` |

更详细的分步教程见 [docs/user-guide.md](docs/user-guide.md)。

---

## 🧰 支持元件一览

- **基础模块（5 种）**：逻辑开关 `INPUT`、时钟源 `CLOCK`（支持手动脉冲/自动频率）、`+5V` 电源 `VCC`、接地 `GND`、指示灯 `LED`（支持普通高电平点亮与“低电平点亮”模式）。
- **74LS 芯片（9 款，引脚定义经官方数据手册核对）**：
  - `74LS00` 四 2 输入与非门（DIP-14，14=VCC, 7=GND）
  - `74LS04` 六反相器（DIP-14，14=VCC, 7=GND）
  - `74LS08` 四 2 输入与门（DIP-14，14=VCC, 7=GND）
  - `74LS32` 四 2 输入或门（DIP-14，14=VCC, 7=GND）
  - `74LS86` 四 2 输入异或门（DIP-14，14=VCC, 7=GND）
  - `74LS20` 双 4 输入与非门（DIP-14，14=VCC, 7=GND，3/11 为 NC）
  - `74LS138` 3-8 线译码器（DIP-16，**16=VCC, 8=GND**，低有效输出）
  - `74LS283` 4 位超前进位加法器（DIP-16，**16=VCC, 8=GND**，非顺序 Σ 脚位）
  - `74LS74` 双上升沿 D 触发器（DIP-14，14=VCC, 7=GND，含 $\overline{PRE}$、$\overline{CLR}$ 异步优先端）

完整脚位表与记忆口诀见 [docs/chip-pinouts.md](docs/chip-pinouts.md)。

---

## ✅ 测试与质量保障

项目使用 Node 内置 `node:test` 运行单元测试，以及零第三方依赖的 Chrome DevTools Protocol 直连脚本做无头浏览器端到端测试。

```bash
# 1. 单元测试（Node 18+ 即可，无需任何浏览器）
npm test

# 2. 无头 Chrome 端到端测试（需要本机装有 Chrome / Chromium，E2E 脚本依赖 Node 22+ 内置 WebSocket）
npm run test:e2e

# 3. 重新生成 docs/images 下的全部矢量配图（README 配图与电路同源）
npm run assets

# 4. 同时执行单测 + E2E
npm run ci
```

### E2E 测试覆盖了什么？
`scripts/e2e.mjs` 会自动找到本机 Chrome / Edge（或用环境变量 `CHROME_PATH` 指定），在 **完全无头的 `--headless=new` 独立临时用户目录**中启动，不会弹出窗口，也不会碰你的日常浏览器配置。测试内容包括：

- 真实鼠标事件点击引脚连线、拖拽连线、双击引脚拆线、右键拆线；
- 点击开关翻转电平、`Ctrl+Z` 撤销、`Esc` 快捷键；
- 8 个内置实验在浏览器内全部验收通过；闯关模式逐步代连后通过自检；
- 74LS74 二分频器点击“发送时钟脉冲”按钮后 Q 按 2 周期交替；
- 人为注入电源短接后 ERC 拦截与画布定位高亮；
- 报告弹窗填写表单后，真实触发浏览器下载并把 **HTML / Markdown / SVG** 落盘校验文件内容；
- 全程监听 `Runtime.exceptionThrown` 确保零未捕获 JS 异常。

GitHub Actions CI（`.github/workflows/ci.yml`）在每次推送与 PR 时自动跑 Node 20/22 单测矩阵与 Ubuntu 无头 Chrome E2E。

---

## 📁 目录结构

```text
logic-lab-studio/
├── index.html                   # 页面入口（ES Module 加载）
├── package.json                 # 零运行时依赖脚本定义
├── src/
│   ├── core/                    # 纯函数内核（浏览器与 Node 单测共用，无 DOM 依赖）
│   │   ├── chips.js             # 14 种元件定义、9 款 74LS 引脚手册数据与分组颜色
│   │   ├── geometry.js          # DIP 几何坐标、包围盒、自动绕障平滑/圆角折线布线
│   │   ├── model.js             # 不可变电路编辑、导线去重、JSON 清洗、BOM 统计
│   │   ├── engine.js            # 并查集网络合并、四值逻辑求解、DFF 时序、ERC、真值表、自检
│   │   ├── experiments.js       # 8 大课程实验元数据、演示电路、闯关步骤与激励脚本
│   │   └── report.js            # Markdown / A4 HTML / CSV 报告生成器（防 XSS 转义）
│   └── ui/
│       ├── app.js               # 主控制器：状态管理、仿真调度、撤销重做、自动保存与模块装配
│       ├── panel-templates.js   # 左侧向导/元件库/接线单与右侧诊断/引脚速查/属性 HTML 模板
│       ├── modals.js            # 真值表/实验报告/工程文件/帮助等 Modal 弹窗与导出逻辑
│       ├── events.js            # 顶栏工具、data-action 事件派发、键盘快捷键与画布指针交互
│       ├── svg-renderer.js      # 共享 SVG 渲染器（交互画布 / 导出图 / DIP 引脚速查图）
│       └── styles.css           # 深色工程风界面样式
├── scripts/
│   ├── serve.mjs                # 零依赖本地静态服务器（防目录穿越、端口自动递增）
│   ├── e2e.mjs                  # CDP 直连无头 Chrome 的 E2E 测试与截图脚本
│   └── generate-assets.mjs      # 生成 README/文档所需的全部矢量 SVG 配图
├── tests/                       # Node 单元测试（36 项内核、几何、芯片、报告与服务器测试）
├── docs/                        # 用户指南、芯片引脚手册、架构文档与矢量配图
└── .github/workflows/ci.yml     # GitHub Actions 持续集成
```

## 🏗️ 架构设计

![系统架构图](docs/images/architecture.svg)

技术细节与内部数据模型见 [docs/architecture.md](docs/architecture.md)，欢迎阅读 [CONTRIBUTING.md](CONTRIBUTING.md) 提交新芯片或新实验！

---

## 🔌 接实物面包板前的安全提醒

本软件可以作为面包板接线的**事前预习与接线单核对工具**，但不能替代实物安全规范：

1. **先断电、再插线、后通电**：严禁带电插拔芯片和跳线。
2. **先测电源**：万用表确认面包板电源轨是 +5V，TTL 74LS 芯片耐压不要直接接 9V 电池或 12V。
3. **核对缺口方向**：芯片缺口（半圆凹口）朝上或朝左，认准 1 脚圆点标记，DIP-14 和 DIP-16 电源脚位置完全不同。
4. **不用的输入脚不要长期悬空**：按右侧面板“闲置脚建议”接到固定高电平（VCC）或低电平（GND）。

## 📚 芯片引脚参考资料

引脚编号与封装定义参考以下厂商数据手册（Pin Assignments / Pin Configuration）：

- Texas Instruments — SN74LS138: https://www.ti.com/lit/ds/symlink/sn74ls138.pdf
- Texas Instruments — SN74LS283: https://www.ti.com/lit/ds/symlink/sn74ls283.pdf
- onsemi — SN74LS283: https://datasheets.su/DS/OnSemi/SN74LS283-D.pdf
- Texas Instruments — SN74LS04（标准 14 脚逻辑门封装参考）: https://www.ti.com/lit/ds/symlink/sn74ls04.pdf

## 📄 开源协议

[MIT License](LICENSE) © 2026 [BELOVE-XBL](https://github.com/BELOVE-XBL)
