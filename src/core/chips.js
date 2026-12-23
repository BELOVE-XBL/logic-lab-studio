/**
 * LogicLab Studio — 元件与 74LS 芯片引脚库
 *
 * 引脚定义核对来源（DIP 封装顶视图，缺口朝上、逆时针编号）：
 * - TI SN74LS00 / SN74LS08 / SN74LS32 / SN74LS86 / SN74LS04 数据手册
 * - TI SN74LS138 数据手册（DIP-16）
 * - TI / onsemi SN74LS283 数据手册（DIP-16，注意 VCC=16、GND=8，且引脚不按位权顺序排列）
 * - TI SNx4LS74A 数据手册（DIP-14，双 D 触发器，PRE/CLR 低电平有效）
 * - 74LS20 双 4 输入与非门（3、11 脚为 NC 空脚）
 */

const QUAD_2IN_LAYOUT = [
  { num: 1, name: '1A', role: 'input', desc: '第 1 个门输入 A' },
  { num: 2, name: '1B', role: 'input', desc: '第 1 个门输入 B' },
  { num: 3, name: '1Y', role: 'output', desc: '第 1 个门输出 Y' },
  { num: 4, name: '2A', role: 'input', desc: '第 2 个门输入 A' },
  { num: 5, name: '2B', role: 'input', desc: '第 2 个门输入 B' },
  { num: 6, name: '2Y', role: 'output', desc: '第 2 个门输出 Y' },
  { num: 7, name: 'GND', role: 'gnd', desc: '接地端（0V），必须可靠接地' },
  { num: 8, name: '3Y', role: 'output', desc: '第 3 个门输出 Y' },
  { num: 9, name: '3A', role: 'input', desc: '第 3 个门输入 A' },
  { num: 10, name: '3B', role: 'input', desc: '第 3 个门输入 B' },
  { num: 11, name: '4Y', role: 'output', desc: '第 4 个门输出 Y' },
  { num: 12, name: '4A', role: 'input', desc: '第 4 个门输入 A' },
  { num: 13, name: '4B', role: 'input', desc: '第 4 个门输入 B' },
  { num: 14, name: 'VCC', role: 'vcc', desc: '+5V 电源端（规范范围 4.75V～5.25V）' }
];

const quadGates = (op) => [
  { op, inputs: [1, 2], output: 3, group: 1 },
  { op, inputs: [4, 5], output: 6, group: 2 },
  { op, inputs: [9, 10], output: 8, group: 3 },
  { op, inputs: [12, 13], output: 11, group: 4 }
];

function quadChip({ type, title, op, formula, summary, pitfall }) {
  return {
    type,
    name: type,
    title,
    category: 'ic',
    family: 'gate',
    kind: 'gates',
    package: 'DIP-14',
    pinCount: 14,
    vccPin: 14,
    gndPin: 7,
    formula,
    summary,
    pinsTip: '14 脚接 +5V（VCC），7 脚接 GND；四组门分别是 1-2→3、4-5→6、9-10→8、12-13→11。',
    unusedAdvice: '未使用的门，其输入脚建议固定到确定电平（本工作台预设统一接 GND），闲置输出脚悬空不接即可。',
    pitfall,
    pins: QUAD_2IN_LAYOUT.map((p) => ({ ...p })),
    gates: quadGates(op)
  };
}

export const COMPONENTS = {
  INPUT: {
    type: 'INPUT',
    name: '逻辑开关',
    title: '拨码逻辑开关（0 / 1 输入）',
    category: 'primitive',
    package: '模块',
    summary: '模拟实验箱上的逻辑电平开关，点击开关本体即可在 0（低电平）与 1（高电平）之间切换。',
    pinsTip: 'OUT（1 号端子）为信号输出，用导线连到芯片的输入脚。',
    pins: [
      { num: 1, name: 'OUT', role: 'output', desc: '开关信号输出端（0 或 1）' }
    ]
  },
  CLOCK: {
    type: 'CLOCK',
    name: '时钟源',
    title: '时钟脉冲源（CLK）',
    category: 'primitive',
    package: '模块',
    summary: '提供时钟方波信号。支持顶部工具栏“单步脉冲”（手动发一个干净的上升沿脉冲）与自动运行。',
    pinsTip: 'CLK（1 号端子）为时钟输出，接触发器的 CLK 脚（如 74LS74 的 3 脚）。',
    pins: [
      { num: 1, name: 'CLK', role: 'output', desc: '时钟脉冲输出端' }
    ]
  },
  VCC: {
    type: 'VCC',
    name: '+5V 电源',
    title: '+5V 直流电源端子',
    category: 'power',
    package: '电源',
    summary: 'TTL 逻辑电路的标准电源正端（+5V）。注意：74LS283、74LS138 的 VCC 在 16 脚，不是 14 脚！',
    pinsTip: '把本端子用导线连到每一片芯片的 VCC 引脚。多个芯片的 VCC 可以并接在同一个 +5V 网络上。',
    pins: [
      { num: 1, name: '+5V', role: 'power', powerKind: 'vcc', desc: '+5V 电源输出' }
    ]
  },
  GND: {
    type: 'GND',
    name: 'GND 接地',
    title: '电源地（GND，0V）',
    category: 'power',
    package: '接地',
    summary: '电路公共参考地（0V）。每片芯片的 GND 脚都必须接地，否则芯片无法正常工作。',
    pinsTip: '把本端子连到每一片芯片的 GND 引脚（14 脚芯片通常是 7 脚，16 脚芯片通常是 8 脚）。',
    pins: [
      { num: 1, name: 'GND', role: 'power', powerKind: 'gnd', desc: '电源地（0V）' }
    ]
  },
  LED: {
    type: 'LED',
    name: '逻辑指示灯',
    title: '逻辑电平指示灯（LED 模块）',
    category: 'primitive',
    package: '指示模块',
    summary: '模拟数字实验箱上的逻辑电平指示灯模块（内部已含限流电阻与参考地，只需接 1 根信号线）。选中后可在属性栏切换“低电平点亮”，专门配合 74LS138 等低有效输出。',
    pinsTip: 'IN（1 号端子）接芯片输出脚。默认高电平点亮（红色），切换“低电平点亮”后低电平点亮（青绿色光环标识）。',
    pins: [
      { num: 1, name: 'IN', role: 'input', kind: 'led', desc: '指示灯信号输入端' }
    ]
  },

  '74LS00': quadChip({
    type: '74LS00',
    title: '四 2 输入与非门',
    op: 'NAND',
    formula: 'Y = (A · B)′',
    summary: '内含 4 个相互独立的 2 输入与非门。与非门是“万能门”，单独使用即可搭出非门、与门、或门乃至任意组合逻辑。',
    pitfall: '最常见错误是把 14 脚当普通信号脚、忘记接 7 脚 GND；另外注意第 3 组门的顺序是 9、10 输入、8 输出，第 4 组是 12、13 输入、11 输出。'
  }),

  '74LS08': quadChip({
    type: '74LS08',
    title: '四 2 输入与门',
    op: 'AND',
    formula: 'Y = A · B',
    summary: '内含 4 个 2 输入与门，只有两个输入都为 1 时输出才为 1，常用于进位产生与条件选通。',
    pitfall: '引脚排列与 74LS00 完全相同，但逻辑不同：74LS08 是“全 1 出 1”，74LS00 是“有 0 出 1（与非）”，拿错芯片现象会完全相反。'
  }),

  '74LS32': quadChip({
    type: '74LS32',
    title: '四 2 输入或门',
    op: 'OR',
    formula: 'Y = A + B',
    summary: '内含 4 个 2 输入或门，只要有一个输入为 1 输出就为 1，常用于进位合成与多路合并。',
    pitfall: '引脚排列与 74LS08 相同；闲置不用的或门输入建议接 GND（接 VCC 不影响其他独立门，但白白改变本门输出状态）。'
  }),

  '74LS86': quadChip({
    type: '74LS86',
    title: '四 2 输入异或门',
    op: 'XOR',
    formula: 'Y = A ⊕ B = A′B + AB′',
    summary: '内含 4 个 2 输入异或门，“不同出 1、相同出 0”，是加法器和奇偶校验电路的核心器件。',
    pitfall: '异或门两个输入必须都接确定电平；输入悬空会导致输出不确定。引脚排列与 74LS00 相同。'
  }),

  '74LS04': {
    type: '74LS04',
    name: '74LS04',
    title: '六反相器（非门）',
    category: 'ic',
    family: 'gate',
    kind: 'gates',
    package: 'DIP-14',
    pinCount: 14,
    vccPin: 14,
    gndPin: 7,
    formula: 'Y = A′',
    summary: '内含 6 个相互独立的非门（反相器），输入与输出左右交替排列，与四 2 输入门排列不同！',
    pinsTip: '14 脚 VCC、7 脚 GND；六组非门分别为 1→2、3→4、5→6、9→8、11→10、13→12。',
    unusedAdvice: '闲置非门输入建议接到 GND（或 VCC）固定电平，不要让输入悬空；输出悬空即可。',
    pitfall: '不要把 74LS04 当成四 2 输入门接线：它的 2 脚就是第 1 个门的输出！此外 3→4、5→6 是第 2、3 组。',
    pins: [
      { num: 1, name: '1A', role: 'input', desc: '第 1 个反相器输入' },
      { num: 2, name: '1Y', role: 'output', desc: '第 1 个反相器输出' },
      { num: 3, name: '2A', role: 'input', desc: '第 2 个反相器输入' },
      { num: 4, name: '2Y', role: 'output', desc: '第 2 个反相器输出' },
      { num: 5, name: '3A', role: 'input', desc: '第 3 个反相器输入' },
      { num: 6, name: '3Y', role: 'output', desc: '第 3 个反相器输出' },
      { num: 7, name: 'GND', role: 'gnd', desc: '接地端（0V）' },
      { num: 8, name: '4Y', role: 'output', desc: '第 4 个反相器输出' },
      { num: 9, name: '4A', role: 'input', desc: '第 4 个反相器输入' },
      { num: 10, name: '5Y', role: 'output', desc: '第 5 个反相器输出' },
      { num: 11, name: '5A', role: 'input', desc: '第 5 个反相器输入' },
      { num: 12, name: '6Y', role: 'output', desc: '第 6 个反相器输出' },
      { num: 13, name: '6A', role: 'input', desc: '第 6 个反相器输入' },
      { num: 14, name: 'VCC', role: 'vcc', desc: '+5V 电源端' }
    ],
    gates: [
      { op: 'NOT', inputs: [1], output: 2, group: 1 },
      { op: 'NOT', inputs: [3], output: 4, group: 2 },
      { op: 'NOT', inputs: [5], output: 6, group: 3 },
      { op: 'NOT', inputs: [9], output: 8, group: 4 },
      { op: 'NOT', inputs: [11], output: 10, group: 5 },
      { op: 'NOT', inputs: [13], output: 12, group: 6 }
    ]
  },

  '74LS20': {
    type: '74LS20',
    name: '74LS20',
    title: '双 4 输入与非门',
    category: 'ic',
    family: 'gate',
    kind: 'gates',
    package: 'DIP-14',
    pinCount: 14,
    vccPin: 14,
    gndPin: 7,
    formula: 'Y = (A · B · C · D)′',
    summary: '内含 2 个 4 输入与非门，适合多输入条件组合。带有 2 个 NC 空脚（内部无连接）。',
    pinsTip: '14 脚 VCC、7 脚 GND；第 1 门输入为 1、2、4、5，输出 6；第 2 门输入为 9、10、12、13，输出 8。3、11 脚是 NC 空脚。',
    unusedAdvice: '不用的整个门：输入脚接固定电平（如 GND），输出悬空。NC 空脚（3、11 脚）不要当信号脚使用。',
    pitfall: '74LS20 不是标准四 2 输入排列！3 脚和 11 脚是 NC（空脚），误把信号接到 3 脚会导致该路输入根本没接进芯片。',
    pins: [
      { num: 1, name: '1A', role: 'input', desc: '第 1 个与非门输入 A' },
      { num: 2, name: '1B', role: 'input', desc: '第 1 个与非门输入 B' },
      { num: 3, name: 'NC', role: 'nc', desc: '空脚（内部无连接），保持悬空不接' },
      { num: 4, name: '1C', role: 'input', desc: '第 1 个与非门输入 C' },
      { num: 5, name: '1D', role: 'input', desc: '第 1 个与非门输入 D' },
      { num: 6, name: '1Y', role: 'output', desc: '第 1 个与非门输出' },
      { num: 7, name: 'GND', role: 'gnd', desc: '接地端（0V）' },
      { num: 8, name: '2Y', role: 'output', desc: '第 2 个与非门输出' },
      { num: 9, name: '2A', role: 'input', desc: '第 2 个与非门输入 A' },
      { num: 10, name: '2B', role: 'input', desc: '第 2 个与非门输入 B' },
      { num: 11, name: 'NC', role: 'nc', desc: '空脚（内部无连接），保持悬空不接' },
      { num: 12, name: '2C', role: 'input', desc: '第 2 个与非门输入 C' },
      { num: 13, name: '2D', role: 'input', desc: '第 2 个与非门输入 D' },
      { num: 14, name: 'VCC', role: 'vcc', desc: '+5V 电源端' }
    ],
    gates: [
      { op: 'NAND', inputs: [1, 2, 4, 5], output: 6, group: 1 },
      { op: 'NAND', inputs: [9, 10, 12, 13], output: 8, group: 2 }
    ]
  },

  '74LS138': {
    type: '74LS138',
    name: '74LS138',
    title: '3 线-8 线译码器 / 数据分配器',
    category: 'ic',
    family: 'msi',
    kind: 'decoder',
    package: 'DIP-16',
    pinCount: 16,
    vccPin: 16,
    gndPin: 8,
    formula: '使能有效时：Yᵢ = 0（当 A₂A₁A₀ = i），其余 Y = 1',
    summary: '把 3 位二进制地址译成 8 路互斥的低电平有效输出。带 3 个使能端：G1 高有效，G2A、G2B 低有效。',
    pinsTip: '注意是 16 脚芯片：16 脚 VCC、8 脚 GND！地址 A(1)、B(2)、C(3)；使能 G2A(4)、G2B(5) 接低电平、G1(6) 接高电平；输出 Y0=15、Y1=14、Y2=13、Y3=12、Y4=11、Y5=10、Y6=9、Y7=7。',
    unusedAdvice: '不用的使能端要接到固定有效电平（G1 接 VCC，G2A/G2B 接 GND），绝不能悬空。',
    pitfall: '三大经典翻车点：① 把 14 脚当 VCC（它是 Y1 输出！），16 脚才是电源；② 忘记 G2A/G2B 是低电平有效，导致 8 路输出全为 1（全不选中）；③ Y 输出低电平有效，在实验箱上用“低电平点亮”指示灯观察最直观（本工作台 LED 已默认对 138 预设开启低亮）。',
    spec: {
      addr: [1, 2, 3],
      enLow: [4, 5],
      enHigh: [6],
      outputs: { 0: 15, 1: 14, 2: 13, 3: 12, 4: 11, 5: 10, 6: 9, 7: 7 }
    },
    pins: [
      { num: 1, name: 'A', role: 'input', desc: '地址输入 A（最低位，权重 2⁰）' },
      { num: 2, name: 'B', role: 'input', desc: '地址输入 B（权重 2¹）' },
      { num: 3, name: 'C', role: 'input', desc: '地址输入 C（最高位，权重 2²）' },
      { num: 4, name: 'G2A', role: 'input', activeLow: true, desc: '使能端 G2A（低电平有效，正常工作接 GND）' },
      { num: 5, name: 'G2B', role: 'input', activeLow: true, desc: '使能端 G2B（低电平有效，正常工作接 GND）' },
      { num: 6, name: 'G1', role: 'input', desc: '使能端 G1（高电平有效，正常工作接 +5V）' },
      { num: 7, name: 'Y7', role: 'output', activeLow: true, desc: '输出 Y7（低电平有效）' },
      { num: 8, name: 'GND', role: 'gnd', desc: '接地端（0V）' },
      { num: 9, name: 'Y6', role: 'output', activeLow: true, desc: '输出 Y6（低电平有效）' },
      { num: 10, name: 'Y5', role: 'output', activeLow: true, desc: '输出 Y5（低电平有效）' },
      { num: 11, name: 'Y4', role: 'output', activeLow: true, desc: '输出 Y4（低电平有效）' },
      { num: 12, name: 'Y3', role: 'output', activeLow: true, desc: '输出 Y3（低电平有效）' },
      { num: 13, name: 'Y2', role: 'output', activeLow: true, desc: '输出 Y2（低电平有效）' },
      { num: 14, name: 'Y1', role: 'output', activeLow: true, desc: '输出 Y1（低电平有效）' },
      { num: 15, name: 'Y0', role: 'output', activeLow: true, desc: '输出 Y0（低电平有效）' },
      { num: 16, name: 'VCC', role: 'vcc', desc: '+5V 电源端（16 脚，不是 14 脚！）' }
    ]
  },

  '74LS283': {
    type: '74LS283',
    name: '74LS283',
    title: '4 位二进制超前进位加法器',
    category: 'ic',
    family: 'msi',
    kind: 'adder',
    package: 'DIP-16',
    pinCount: 16,
    vccPin: 16,
    gndPin: 8,
    formula: 'A₄A₃A₂A₁ + B₄B₃B₂B₁ + C0 = C4 Σ4Σ3Σ2Σ1',
    summary: '内部采用超前进位（Look-Ahead Carry）同时算出 4 位和与进位。数据手册中的 A1/B1/Σ1 是最低位（2⁰），A4/B4/Σ4 是最高位（2³）。',
    pinsTip: '16 脚 VCC、8 脚 GND。进位输入 C0=7、进位输出 C4=9。输入 A1..A4 = 5,3,14,12；B1..B4 = 6,2,15,11。输出 Σ1..Σ4 = 4,1,13,10（注意 Σ2 在 1 脚、Σ1 在 4 脚，极易接反！）。',
    unusedAdvice: '所有位输入与 C0 都应接明确电平。数据手册特别强调：不做进位输入时 C0 必须接低电平（GND），不能悬空！',
    pitfall: '① 引脚编号不按位权顺序：Σ2 是 1 脚、B2 是 2 脚、A2 是 3 脚、Σ1 才是 4 脚，照顺序插线必错；② 不要和 74LS83 混淆：74LS83 电源在 5 脚、地在 12 脚，74LS283 是 16 脚 VCC、8 脚 GND；③ C0 悬空会造成低位误进位。',
    spec: {
      a: [5, 3, 14, 12],
      b: [6, 2, 15, 11],
      cin: 7,
      sum: [4, 1, 13, 10],
      cout: 9
    },
    pins: [
      { num: 1, name: 'Σ2', role: 'output', desc: '第 2 位和输出（权重 2¹，注意不是 Σ1！）' },
      { num: 2, name: 'B2', role: 'input', desc: '加数 B 第 2 位输入（权重 2¹）' },
      { num: 3, name: 'A2', role: 'input', desc: '加数 A 第 2 位输入（权重 2¹）' },
      { num: 4, name: 'Σ1', role: 'output', desc: '第 1 位（最低位）和输出（权重 2⁰，在 4 脚）' },
      { num: 5, name: 'A1', role: 'input', desc: '加数 A 第 1 位（最低位）输入（权重 2⁰）' },
      { num: 6, name: 'B1', role: 'input', desc: '加数 B 第 1 位（最低位）输入（权重 2⁰）' },
      { num: 7, name: 'C0', role: 'input', desc: '低位进位输入 CIN（不用时必须接 GND）' },
      { num: 8, name: 'GND', role: 'gnd', desc: '接地端（0V）' },
      { num: 9, name: 'C4', role: 'output', desc: '向高位的进位输出 COUT（满 16 进位标志）' },
      { num: 10, name: 'Σ4', role: 'output', desc: '第 4 位和输出（最高位，权重 2³）' },
      { num: 11, name: 'B4', role: 'input', desc: '加数 B 第 4 位输入（权重 2³）' },
      { num: 12, name: 'A4', role: 'input', desc: '加数 A 第 4 位输入（权重 2³）' },
      { num: 13, name: 'Σ3', role: 'output', desc: '第 3 位和输出（权重 2²）' },
      { num: 14, name: 'A3', role: 'input', desc: '加数 A 第 3 位输入（权重 2²）' },
      { num: 15, name: 'B3', role: 'input', desc: '加数 B 第 3 位输入（权重 2²）' },
      { num: 16, name: 'VCC', role: 'vcc', desc: '+5V 电源端（16 脚）' }
    ]
  },

  '74LS74': {
    type: '74LS74',
    name: '74LS74',
    title: '双 D 触发器（上升沿触发）',
    category: 'ic',
    family: 'sequential',
    kind: 'dff',
    package: 'DIP-14',
    pinCount: 14,
    vccPin: 14,
    gndPin: 7,
    formula: 'PRE̅=CLR̅=1 时，CLK 上升沿：Qⁿ⁺¹ = D',
    summary: '内含 2 个独立的上升沿触发 D 触发器，带异步低有效置位（PRE̅）与清零（CLR̅）。具有记忆功能，是计数器、寄存器和分频器的基础。',
    pinsTip: '14 脚 VCC、7 脚 GND。第 1 触发器：CLR̅(1)、D(2)、CLK(3)、PRE̅(4)、Q(5)、Q̅(6)；第 2 触发器对称排列在 8～13 脚。',
    unusedAdvice: '按 TI 数据手册建议：闲置触发器的 PRE̅(10)、CLR̅(13) 接 VCC（保持无效高电平），D(12)、CLK(11) 接 GND 固定低电平，输出 Q(9)、Q̅(8) 悬空不接。',
    pitfall: '① PRE̅ 和 CLR̅ 是低电平有效且优先级高于时钟：正常计时时必须把它们都置为高电平 1，否则 Q 会被强制锁在 1 或 0；② 74LS74 是上升沿触发，改变 D 后必须给 CLK 一个 0→1 跳变 Q 才会更新；③ 刚上电未复位时内部状态不确定（本工作台显示 X），实验第一步应先做一次清零/置位初始化。',
    flipFlops: [
      { index: 1, clr: 1, d: 2, clk: 3, pre: 4, q: 5, qn: 6 },
      { index: 2, qn: 8, q: 9, pre: 10, clk: 11, d: 12, clr: 13 }
    ],
    pins: [
      { num: 1, name: '1CLR', role: 'input', activeLow: true, desc: '第 1 触发器异步清零（低电平有效，正常计时保持 1）' },
      { num: 2, name: '1D', role: 'input', desc: '第 1 触发器数据输入 D' },
      { num: 3, name: '1CLK', role: 'input', clock: true, desc: '第 1 触发器时钟输入（上升沿触发）' },
      { num: 4, name: '1PRE', role: 'input', activeLow: true, desc: '第 1 触发器异步置位（低电平有效，正常计时保持 1）' },
      { num: 5, name: '1Q', role: 'output', desc: '第 1 触发器正相输出 Q' },
      { num: 6, name: '1Q̄', role: 'output', desc: '第 1 触发器反相输出 Q̄' },
      { num: 7, name: 'GND', role: 'gnd', desc: '接地端（0V）' },
      { num: 8, name: '2Q̄', role: 'output', desc: '第 2 触发器反相输出 Q̄' },
      { num: 9, name: '2Q', role: 'output', desc: '第 2 触发器正相输出 Q' },
      { num: 10, name: '2PRE', role: 'input', activeLow: true, desc: '第 2 触发器异步置位（低电平有效）' },
      { num: 11, name: '2CLK', role: 'input', clock: true, desc: '第 2 触发器时钟输入（上升沿触发）' },
      { num: 12, name: '2D', role: 'input', desc: '第 2 触发器数据输入 D' },
      { num: 13, name: '2CLR', role: 'input', activeLow: true, desc: '第 2 触发器异步清零（低电平有效）' },
      { num: 14, name: 'VCC', role: 'vcc', desc: '+5V 电源端' }
    ]
  }
};

/** 供元件库面板展示的有序列表 */
export const PALETTE_ITEMS = [
  'INPUT', 'LED', 'CLOCK', 'VCC', 'GND',
  '74LS00', '74LS04', '74LS08', '74LS32', '74LS86', '74LS20',
  '74LS138', '74LS283', '74LS74'
];

/** 同一芯片内部不同逻辑门的分组配色（同色标记 = 属于同一个逻辑门） */
export const GATE_GROUP_COLORS = [
  '#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#fb923c'
];

export function getComponentDef(type) {
  const def = COMPONENTS[type];
  if (!def) throw new Error(`未知元件类型: ${type}`);
  return def;
}

export function getPinDef(compOrType, pinNum) {
  const def = typeof compOrType === 'string' ? getComponentDef(compOrType) : getComponentDef(compOrType.type);
  return def.pins.find((p) => p.num === Number(pinNum)) || null;
}

/** 返回引脚所属的内部逻辑门分组编号（用于同色标记；非门组返回 null） */
export function getPinGroup(type, pinNum) {
  const def = getComponentDef(type);
  if (def.kind === 'gates') {
    const g = def.gates.find((gate) => gate.inputs.includes(Number(pinNum)) || gate.output === Number(pinNum));
    return g ? g.group : null;
  }
  if (def.kind === 'dff') {
    const n = Number(pinNum);
    const ff = def.flipFlops.find((f) => [f.clr, f.d, f.clk, f.pre, f.q, f.qn].includes(n));
    return ff ? ff.index : null;
  }
  return null;
}

export function pinDisplayName(type, pinNum) {
  const pin = getPinDef(type, pinNum);
  if (!pin) return `${pinNum} 脚`;
  return pin.activeLow ? `${pin.name}̅` : pin.name;
}
