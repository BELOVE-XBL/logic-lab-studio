# 贡献指南（Contributing）

感谢你愿意为 LogicLab Studio 添砖加瓦！无论是修一个引脚数据、补充一个新的 74LS 芯片，还是增加一个课程实验，都欢迎提交 Issue 或 Pull Request。

## 开发前准备

- 无需 `npm install`：项目没有任何运行时或开发时 npm 依赖。
- 本地运行：Node.js 18+ 执行 `npm start`（或 Python `python -m http.server`）。
- 跑完整测试（含浏览器 E2E）：建议 **Node.js 22+** 与本机 Chrome（E2E 脚本使用 Node 22 稳定的内置全局 `WebSocket` 直连 Chrome DevTools Protocol）。

## 提交前必须通过的检查

```bash
npm test                                  # 所有内核、引脚、报告、服务器单元测试
npm run test:e2e                          # 真实无头 Chrome 交互与下载落盘测试
node --check src/ui/app.js                # 前端脚本语法检查
node --check src/ui/svg-renderer.js
node scripts/generate-assets.mjs          # 若修改了渲染器或预设，重新生成 docs/images 矢量图
```

## 如何新增一款 74LS 芯片

1. 在 `src/core/chips.js` 的芯片定义中加入新类型（例如 `74LS02`）：
   - 务必查阅 **TI / onsemi / Nexperia 官方数据手册**核对每个引脚号、低有效属性、VCC/GND 脚位（不要想当然套用 14 脚供电！例如 74LS00 是 14/7，但部分芯片不同）。
   - 设置 `kind: 'ic'`、`pinCount`、`vccPin`、`gndPin`、封装描述 `package`。
   - 每个引脚补齐 `num`、`name`、`role`（`input`/`output`/`vcc`/`gnd`/`power`/`nc`）、`desc`、`activeLow`（低有效加 `true`）、`clock`（时钟脚加 `true`）。
   - 填好教学辅助字段：`summary`、`formula`、`pinsTip`（口诀）、`pitfall`（踩坑）、`unusedAdvice`（闲置脚处理建议）。
   - 把类型 id 加进 `PALETTE_ITEMS`，并在逻辑门分组映射里给同一片内同一逻辑门的引脚设置相同 `group` 编号（用于同色圆点提示）。
2. 在 `src/core/engine.js` 实现该芯片的逻辑行为函数：
   - 严格遵守四值语义（`'0' | '1' | 'Z' | 'X'`）：输入出现 `'Z'` 或 `'X'` 时按芯片真实逻辑推算（例如与非门只要有一个输入是确定 `0`，即使另一个悬空 `'Z'` 输出也应为 `'1'`；TTL 悬空近似模式 `ttlPullUp` 作为对比项）。
3. 在 `tests/chips.test.js` 补充数据手册引脚断言，在 `tests/engine.test.js` 补充逻辑真值用例（包含输入悬空 Z 的边界行为）。

## 如何新增一个课程实验

在 `src/core/experiments.js` 的 `EXPERIMENTS` 中添加一项（推荐通过内部 `makeExperiment` 构建器）：

- 元数据：`id`（小写短横线唯一）、`code`（如 `EXP-09`）、`title`、`shortTitle`、`level`、`category`、`tags`、`summary`、`objectives`、`principle`、`formulas`、`commonMistakes`、`extensions`。
- `verify` 验收配置：
  - 组合实验：`kind: 'truth'`，指定 `variableIds`（参与枚举的开关元件 id 数组）和 `expected(v)`（输入值映射到期望 LED 引脚电平 `0` 或 `1` 的函数）。
  - 时序实验：`kind: 'sequence'`，提供 `script` 步骤数组（每步设置开关值并给出期望 LED 值与说明），或 `startupScript`。
- 元件布局：通过构建器 `c.add(id, type, x, y, overrides)` 摆放元件，确保互不重叠、导线走线清晰。
- 闯关步骤：`c.step(stepId, { group, title, detail, tip }, pairs)` 添加步骤，`pairs` 写法为 `[[[compA, pinA], [compB, pinB]], ...]`。内部构建器会同时把它写入演示电路导线并保存为 `[compId, pinNum]` 元组列表，**保证演示电路与闯关目标 100% 同源**。

写好后运行 `npm test`：`tests/experiments.test.js` 会自动校验你的新实验满足：
- 演示电路 **0 ERC 错误 / 0 警告 / 0 提示**，且功能自检 100% 通过；
- 闯关初始电路 **0 根导线**且不通过自检，按顺序代连所有步骤后能完整复现演示电路并通过自检。

## 代码风格约定

- 全项目使用 **ES Modules**（`"type": "module"`），前端与 Node 脚本共享同一份 `src/core/*.js`。
- `src/core` 下**禁止访问 DOM、`window`、`localStorage`**，保持纯函数/可序列化数据，方便 Node 测试与复用。
- 修改电路时遵循不可变更新（返回新 circuit 对象），以便 `app.js` 的撤销/重做栈正常工作。
- 任何面向用户展示的 HTML 字符串若包含用户输入或元件自定义标签，必须经过 `escapeHtml` 转义防止 XSS。
