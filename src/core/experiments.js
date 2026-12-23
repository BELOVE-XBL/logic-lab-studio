/**
 * 内置课程实验库 —— 8 个经典数字逻辑实验
 *
 * 每个实验的完整演示电路（components + wires）与闯关步骤（steps）由同一构建函数生成，
 * 保证：所有步骤的目标连接互不重复、合起来恰好等于完整演示电路。
 * 功能验收（verify）只依赖仿真引擎与可序列化的测试脚本，前后端/Node 测试均可直接执行。
 */

import { defaultComponentProps, isConnectionPresent, cloneCircuit } from './model.js';
import { simulate, createSimState } from './engine.js';

function makeExperiment(meta, buildFn) {
  const components = [];
  const wires = [];
  const steps = [];

  const api = {
    add(id, type, x, y, props = {}) {
      if (components.some((c) => c.id === id)) throw new Error(`元件 ID 重复: ${id}`);
      components.push({ id, type, x, y, ...defaultComponentProps(type), ...props });
    },
    step(id, info, pairs) {
      const stepPairs = [];
      for (const [from, to] of pairs) {
        const f = { comp: from[0], pin: Number(from[1]) };
        const t = { comp: to[0], pin: Number(to[1]) };
        wires.push({
          id: `${meta.id}_w_${wires.length + 1}`,
          from: f,
          to: t
        });
        stepPairs.push([[f.comp, f.pin], [t.comp, t.pin]]);
      }
      steps.push({
        id,
        group: info.group,
        title: info.title,
        detail: info.detail,
        tip: info.tip || '',
        pairs: stepPairs
      });
    }
  };

  buildFn(api);

  const defaultVariables = meta.verify.kind === 'truth'
    ? meta.verify.variableIds
    : components.filter((c) => c.type === 'INPUT').map((c) => c.id);

  return {
    ...meta,
    defaultVariables,
    components,
    wires,
    steps,
    circuit: {
      version: 1,
      title: meta.title,
      experimentId: meta.id,
      components,
      wires
    }
  };
}

const quadUnusedPairs = (chipId, usedGroups, gndId) => {
  const gates = {
    1: [1, 2],
    2: [4, 5],
    3: [9, 10],
    4: [12, 13]
  };
  const pairs = [];
  for (const g of [1, 2, 3, 4]) {
    if (usedGroups.includes(g)) continue;
    for (const p of gates[g]) pairs.push([[gndId, 1], [chipId, p]]);
  }
  return pairs;
};

export const EXPERIMENTS = [
  makeExperiment(
    {
      id: 'nand-basic',
      code: 'EXP-01',
      title: '74LS00 与非门逻辑功能验证',
      shortTitle: '与非门功能测试',
      level: '入门',
      category: '组合逻辑',
      tags: ['74LS00', '与非门', '引脚识别', '真值表'],
      summary: '认识 DIP-14 封装的定位缺口与逆时针编号，学会给芯片供 5V 电、接开关与指示灯，验证 Y = (A·B)′。',
      objectives: [
        '掌握 DIP 集成电路的引脚编号规则：缺口朝上时左上为 1 脚，逆时针依次编号',
        '牢记 74LS00 的电源脚为 14（VCC）、接地脚为 7（GND）',
        '独立完成 1 个与非门的供电、输入与输出接线，并用真值表验证逻辑功能',
        '理解“闲置门输入不悬空”的工程接线规范'
      ],
      principle: '与非门（NAND）先对两个输入做“与”运算，再取反，逻辑表达式为 Y = (A·B)′。只有当 A、B 同时为高电平 1 时，输出 Y 才为低电平 0；其余三种组合输出均为 1。74LS00 内部集成了 4 个结构完全相同的 2 输入与非门，共用 14 脚电源和 7 脚地线。',
      formulas: ['Y = (A · B)′', '四组门：1,2→3；4,5→6；9,10→8；12,13→11'],
      defaultValuesHint: '初始 A=1、B=0，与非门输出 Y 应为 1（指示灯点亮）。点击左侧开关 A、B 切换状态观察 Y 的变化。',
      verify: {
        kind: 'truth',
        variableIds: ['inA', 'inB'],
        expected: (v) => ({ ledY: v.inA && v.inB ? 0 : 1 })
      },
      commonMistakes: [
        { symptom: 'Y 指示灯一直灰色/黄色闪烁，开关怎么拨都不正常', cause: '忘记接 14 脚 VCC 或 7 脚 GND，芯片没供电', fix: '查看右侧诊断台是否有“未正常供电”错误，用导线把 +5V 接到 U1·14 脚、GND 接到 U1·7 脚。' },
        { symptom: '开关 A=0 时 Y 不是 1，或者接上了 4 脚芯片完全不反应', cause: '把 74LS00 当成顺序脚位接线，接错了组号', fix: '第 1 个门是 1、2 输入、3 输出；14 脚是电源。对照画布上的引脚号与引脚名。' },
        { symptom: '实验报告要求“测完全部四个门”，但改了输入 LED 不动', cause: '测了其他门却忘了把对应组的输出接到 LED', fix: '测第 2 门要用 4、5 脚接开关、6 脚接 LED，不能还看着 3 脚。' }
      ],
      extensions: [
        '只用第 2 个与非门（输入 4、5 脚，输出 6 脚），把 4、5 两脚短接后一起接到开关 A：观察是否实现了非门 Y = A′？为什么？',
        '如果想用非门芯片实现 74LS04 的效果却手边只有 74LS00，把与非门两个输入并联为什么就等效于非门？试着写出布尔代数推导。'
      ]
    },
    (c) => {
      c.add('vcc1', 'VCC', 380, 30, { label: '+5V' });
      c.add('gnd1', 'GND', 240, 440, { label: 'GND' });
      c.add('gnd2', 'GND', 630, 430, { label: 'GND' });
      c.add('inA', 'INPUT', 100, 140, { label: 'A', value: 1 });
      c.add('inB', 'INPUT', 100, 230, { label: 'B', value: 0 });
      c.add('u1', '74LS00', 380, 220, { label: 'U1' });
      c.add('ledY', 'LED', 130, 340, { label: 'Y', mirror: true, order: 0 });

      c.step('power', {
        group: '第一步 · 电源与接地',
        title: '连接 U1 的电源与地',
        detail: '先断电接好供电回路：将 +5V 电源端子连到 U1 的 14 脚（VCC），将 GND 接地端子连到 U1 的 7 脚（GND）。真实实验中接线全程关闭电源，接完检查无误后再通电！',
        tip: '14 脚芯片口诀：“14 接正电（VCC），7 脚接地（GND）”。本画布按真实 DIP 顶视图排布，14 脚在右上、7 脚在左下。'
      }, [
        [['vcc1', 1], ['u1', 14]],
        [['gnd1', 1], ['u1', 7]]
      ]);

      c.step('inputs', {
        group: '第二步 · 输入信号',
        title: '把开关 A、B 接到第 1 个门的两个输入脚',
        detail: '开关 A 的 OUT 端子接 U1 的 1 脚（1A），开关 B 的 OUT 端子接 U1 的 2 脚（1B）。同一路输入信号可以被多个门共享。',
        tip: '引脚圆圈上的数字就是实物芯片的脚号；鼠标悬停在引脚或元件上可看到功能说明。'
      }, [
        [['inA', 1], ['u1', 1]],
        [['inB', 1], ['u1', 2]]
      ]);

      c.step('output', {
        group: '第三步 · 输出指示',
        title: '把第 1 个门的输出（3 脚）接到指示灯 Y',
        detail: '从 U1 的 3 脚（1Y，在芯片左侧第 3 根脚）引一根导线连到指示灯 Y 的输入端子。注意 1Y 也在左侧，不在右侧！',
        tip: '点击任意一根导线或引脚，会高亮整条电气网络，方便在复杂电路里追踪一根线连到了哪里。'
      }, [
        [['u1', 3], ['ledY', 1]]
      ]);

      c.step('unused', {
        group: '第四步 · 规范收尾',
        title: '将未使用的门输入固定到 GND',
        detail: '本次只用了第 1 门，剩下 2、3、4 门的 6 个输入脚在真实实验箱上建议接到 GND 固定电平，避免悬空引入静电干扰。它们的输出脚保持悬空不接即可。',
        tip: '与非门闲置输入接 VCC 或 GND 都可以（本模板统一接 GND）。连接后本电路将没有任何悬空输入警告。'
      }, quadUnusedPairs('u1', [1], 'gnd2'));
    }
  ),

  makeExperiment(
    {
      id: 'half-adder',
      code: 'EXP-02',
      title: '半加器设计（异或门 + 与门）',
      shortTitle: '半加器设计',
      level: '基础',
      category: '组合逻辑',
      tags: ['74LS86', '74LS08', '半加器', '组合设计'],
      summary: '设计只考虑本位相加、不考虑低位进位的半加器：和 S = A ⊕ B，进位 C = A·B，使用 74LS86 与 74LS08。',
      objectives: [
        '掌握半加器的真值表推导与逻辑表达式化简',
        '学会同时使用两种不同芯片（74LS86 异或、74LS08 与）并分别正确供电',
        '理解异或门“相异为 1”与与门“全 1 为 1”在二进制加法中的物理意义',
        '通过自动真值表比对验证电路实现的正确性'
      ],
      principle: '一位二进制数 A 与 B 相加：0+0=0（进位0），0+1=1（进位0），1+0=1（进位0），1+1=10（和为0，向高位进位1）。观察真值表可知：“和 S”恰好等于 A 与 B 的异或，“进位 C”恰好等于 A 与 B 的与。半加器“半”在何处？它不考虑来自更低位的进位输入 Cin，所以只是完整加法器的半个单元。',
      formulas: ['本位和 S = A ⊕ B = A·B′ + A′·B', '进位 C = A · B'],
      verify: {
        kind: 'truth',
        variableIds: ['inA', 'inB'],
        expected: (v) => ({
          ledSum: v.inA ^ v.inB,
          ledCarry: v.inA && v.inB ? 1 : 0
        })
      },
      commonMistakes: [
        { symptom: 'S 灯正常，C 灯始终不亮或乱亮', cause: 'U2（74LS08）没有供电，或者把 A、B 只接了 U1 忘了也接到 U2', fix: '检查 U2 的 14 脚是否接了 +5V、7 脚是否接了 GND，检查 A、B 是否都扇出到了 U2 的 1、2 脚。' },
        { symptom: 'A=1, B=1 时 S 灯亮了（和变成 1）', cause: '误把 74LS08（与门）当成异或门，或者 S 接到了与门输出上', fix: '半加器的和必须用异或门 74LS86（A=1,B=1 时异或输出 0）。确认 U1 芯片型号标签是 74LS86。' },
        { symptom: '两个芯片都接线了但只有一半电路工作', cause: '只给其中一片芯片接了电源', fix: '两片 74LS 芯片都要各自接 14 脚 VCC 和 7 脚 GND，不能认为“共地了就自动有电”。' }
      ],
      extensions: [
        '如果手边只有或门（74LS32）和与门、与非门，能否用 S = (A+B)·C′ 的变形配合反相器做出半加器？数一下需要几片芯片。',
        '把半加器的进位 C 用开关手动模拟接到下一位，思考为什么多位加法不能直接拼半加器。'
      ]
    },
    (c) => {
      c.add('vcc1', 'VCC', 500, 20, { label: '+5V' });
      c.add('vcc2', 'VCC', 500, 320, { label: '+5V' });
      c.add('gnd1', 'GND', 260, 120, { label: 'GND' });
      c.add('gnd2', 'GND', 260, 410, { label: 'GND' });
      c.add('gndR1', 'GND', 680, 170, { label: 'GND' });
      c.add('gndR2', 'GND', 680, 470, { label: 'GND' });

      c.add('ledSum', 'LED', 90, 50, { label: 'S（和）', mirror: true, order: 0 });
      c.add('inA', 'INPUT', 100, 200, { label: 'A', value: 1 });
      c.add('inB', 'INPUT', 100, 300, { label: 'B', value: 1 });
      c.add('ledCarry', 'LED', 90, 440, { label: 'C（进位）', mirror: false, order: 1 });

      c.add('u1', '74LS86', 420, 180, { label: 'U1' });
      c.add('u2', '74LS08', 420, 480, { label: 'U2' });

      c.step('power', {
        group: '第一步 · 电源与接地',
        title: '给两片芯片 U1、U2 分别接上电源与地',
        detail: 'U1（74LS86）与 U2（74LS08）都是 14 脚 DIP 封装：各自的 14 脚接 +5V、7 脚接 GND。本模板提供了两组电源和接地端子，就像面包板上下两条电源轨。',
        tip: '两片芯片的 VCC 可以分别接两个 +5V 端子（它们在仿真中都代表同一个 +5V 电源），只要保证每片芯片的 14 和 7 脚都有电。'
      }, [
        [['vcc1', 1], ['u1', 14]],
        [['gnd1', 1], ['u1', 7]],
        [['vcc2', 1], ['u2', 14]],
        [['gnd2', 1], ['u2', 7]]
      ]);

      c.step('sum-inputs', {
        group: '第二步 · 和位通路（异或门）',
        title: '连接 A、B 到 74LS86 的第 1 门输入（1、2 脚）',
        detail: 'A 接到 U1 的 1 脚，B 接到 U1 的 2 脚。74LS86 是异或门，其第 1 个门的引脚号与 74LS00 完全相同（1、2 输入，3 输出），区别只在于内部逻辑。',
        tip: '一根信号线可以同时分叉连到多个芯片输入（这叫扇出）：A 既要进异或门算和，也要进与门算进位。'
      }, [
        [['inA', 1], ['u1', 1]],
        [['inB', 1], ['u1', 2]],
        [['u1', 3], ['ledSum', 1]]
      ]);

      c.step('carry-inputs', {
        group: '第三步 · 进位通路（与门）',
        title: '连接 A、B 到 74LS08 输入，并把输出接到进位灯 C',
        detail: 'A 同时接到 U2 的 1 脚，B 同时接到 U2 的 2 脚；将 U2 的与门输出 3 脚接到指示灯 C（进位）。',
        tip: '当 A=1、B=1 时观察现象：异或门输出 S=0（灯灭），与门输出 C=1（灯亮）——正好对应十进制 1+1=2（二进制 10）！'
      }, [
        [['inA', 1], ['u2', 1]],
        [['inB', 1], ['u2', 2]],
        [['u2', 3], ['ledCarry', 1]]
      ]);

      c.step('unused', {
        group: '第四步 · 闲置输入规范处理',
        title: '把两片芯片剩余未用门的输入接至 GND',
        detail: 'U1 只用了第 1 门（剩 2、3、4 门），U2 也只用了第 1 门。把它们的闲置输入脚分别固定接到右侧 GND 端子，保持实验台整洁可靠。',
        tip: '不用每一根都拉很长的线回同一个孔，面包板上 GND 电源轨整排都是相通的。'
      }, [
        ...quadUnusedPairs('u1', [1], 'gndR1'),
        ...quadUnusedPairs('u2', [1], 'gndR2')
      ]);
    }
  ),

  makeExperiment(
    {
      id: 'nand-half-adder',
      code: 'EXP-03',
      title: '经典挑战：只用 74LS00 搭建半加器',
      shortTitle: '纯与非门半加器',
      level: '进阶',
      category: '组合逻辑',
      tags: ['74LS00', '万能门', '德摩根定律', '资源共享'],
      summary: '课程设计经典题：不用异或门与与门，只用两片 74LS00（实际用 5 个与非门）实现半加器，体会中间信号复用与扇出。',
      objectives: [
        '掌握利用德摩根定律把任意逻辑函数变换为“与非-与非”形式的方法',
        '理解中间变量复用（t = (AB)′ 同时服务于和位与进位）可减少门数',
        '观察一个输出驱动多个后级输入的“扇出”连接方式',
        '学会跨芯片传递中间信号并给两片芯片独立供电'
      ],
      principle: '推导思路：设中间信号 t = (A·B)′（只需 1 个与非门）。和位 S = A⊕B = (A·t)′ · (B·t)′ 取反合并？更精确地写：令 u = (A·t)′、v = (B·t)′，可验证 u 与 v 的非就是 XNOR，再用第 4 个与非门合成即得 S = (u·v)′ = A⊕B。进位 C = A·B = (t·t)′，只需把 t 同时送入第 5 个与非门的两个输入取反即可！合计只用 5 个与非门（两片 74LS00 共提供 8 个门）。',
      formulas: ['t = (A·B)′', 'S = [ (A·t)′ · (B·t)′ ]′ = A ⊕ B', 'C = (t · t)′ = A · B'],
      verify: {
        kind: 'truth',
        variableIds: ['inA', 'inB'],
        expected: (v) => ({
          ledSum: v.inA ^ v.inB,
          ledCarry: v.inA && v.inB ? 1 : 0
        })
      },
      commonMistakes: [
        { symptom: 'S 完全不对，C 是对的（或反之）', cause: '两片 74LS00 只给 U1 接了电，U2（负责进位或另一级）没电；或把 t 记混了引脚', fix: '先查两片芯片的 14、7 脚供电，再顺着 t = U1·3脚 查它是否同时送到了 5 脚、10 脚以及 U2 的 1、2 脚。' },
        { symptom: 'A=0,B=0 时 S 变成了 1', cause: '把 S 公式误接成了同或（少了一级取反）', fix: '核对最后第 4 门：必须是把 6 脚（u）和 8 脚（v）送到 U1 的 12、13 脚，从 11 脚输出才是异或结果。' },
        { symptom: '担心一根输出接 4 个引脚会烧坏芯片', cause: '对扇出概念不熟', fix: '一个输出带 4 个 LS 门输入远低于扇出上限（10~20），完全安全；只要不要把两个“输出脚”对接就不会短路。' }
      ],
      extensions: [
        '数一数本电路两片 74LS00 还剩几个门没用？能不能用更少的芯片（只用一片 74LS00 的 4 个门）同时得到 S 和 C？（提示：如果只允许 4 个门，C 能否直接利用某一级已有的信号？仔细分析！）',
        '用 De Morgan 定律证明 A⊕B = (A′B)′ ... 写出从标准与或式到与非-与非式的完整变换步骤，写进实验报告“原理分析”栏。'
      ]
    },
    (c) => {
      c.add('vcc1', 'VCC', 430, 20, { label: '+5V' });
      c.add('vcc2', 'VCC', 790, 20, { label: '+5V' });
      c.add('gnd1', 'GND', 320, 500, { label: 'GND' });
      c.add('gnd2', 'GND', 820, 500, { label: 'GND' });
      c.add('inA', 'INPUT', 90, 170, { label: 'A', value: 0 });
      c.add('inB', 'INPUT', 90, 290, { label: 'B', value: 1 });
      c.add('u1', '74LS00', 430, 250, { label: 'U1' });
      c.add('u2', '74LS00', 790, 220, { label: 'U2' });
      c.add('ledSum', 'LED', 690, 340, { label: 'S（和）', mirror: false, order: 0 });
      c.add('ledCarry', 'LED', 1030, 130, { label: 'C（进位）', mirror: false, order: 1 });

      c.step('power', {
        group: '第一步 · 双芯片供电',
        title: '同时给 U1 和 U2 接通 +5V 与 GND',
        detail: '本实验需要两片 74LS00。任何一片没接电源都会导致对应逻辑不工作。先接 U1 的 14→+5V、7→GND，再接 U2 的 14→+5V、7→GND。',
        tip: '真实多芯片电路最容易漏接第二片芯片的地线，导致两片芯片没有公共参考电位，信号全部错乱。'
      }, [
        [['vcc1', 1], ['u1', 14]],
        [['gnd1', 1], ['u1', 7]],
        [['vcc2', 1], ['u2', 14]],
        [['gnd2', 1], ['u2', 7]]
      ]);

      c.step('ab-inputs', {
        group: '第二步 · 输入分配（含扇出）',
        title: '把 A 分到 1、4 脚，把 B 分到 2、9 脚',
        detail: '观察公式：t = (A·B)′ 用第 1 门（1、2 脚），而 u = (A·t)′ 的第 2 门（4 脚）也需要 A，v = (B·t)′ 的第 3 门（9 脚）也需要 B。所以 A 要同时接 U1 的 1、4 脚，B 要同时接 U1 的 2、9 脚。',
        tip: '9 脚在 U1 右侧中部！连接左右两侧引脚的导线会自动绕开芯片本体走线，不必担心。'
      }, [
        [['inA', 1], ['u1', 1]],
        [['inA', 1], ['u1', 4]],
        [['inB', 1], ['u1', 2]],
        [['inB', 1], ['u1', 9]]
      ]);

      c.step('t-distribute', {
        group: '第三步 · 中间信号 t 的产生与分发',
        title: '产生 t = U1·3脚，并送到 5 脚与 10 脚',
        detail: '第 1 门的输出 3 脚就是关键中间变量 t = (A·B)′。把 3 脚连到第 2 门的 5 脚（构成 u = (A·t)′），再连到第 3 门的 10 脚（构成 v = (B·t)′）。',
        tip: '同一根 3 脚信号现在驱动了 2 个内部输入（稍候还要送给 U2），这叫扇出。此时 U1 的 6 脚输出 u、8 脚输出 v。'
      }, [
        [['u1', 3], ['u1', 5]],
        [['u1', 3], ['u1', 10]]
      ]);

      c.step('sum-stage', {
        group: '第四步 · 合成和位 S',
        title: '用 U1 第 4 门合成 u、v 并接 Sum 灯',
        detail: '将 u（U1 的 6 脚）接到第 4 门的 12 脚，将 v（U1 的 8 脚）接到 13 脚，第 4 门输出 11 脚即为 S = A⊕B，把 11 脚连到指示灯 Sum。',
        tip: '到这里 U1 的四个门已全部用满！U1 自己就算出了和位 S。'
      }, [
        [['u1', 6], ['u1', 12]],
        [['u1', 8], ['u1', 13]],
        [['u1', 11], ['ledSum', 1]]
      ]);

      c.step('carry-stage', {
        group: '第五步 · 跨芯片计算进位 C',
        title: '把 t（U1·3脚）送到 U2 的 1、2 脚取反得进位',
        detail: '进位 C = A·B = t′。由于与非门两个输入接在一起就是非门，我们把 U1 的 3 脚（t）跨芯片连到 U2 的 1 脚和 2 脚，再从 U2 的 3 脚输出到 Carry 指示灯。',
        tip: 'U1 的 3 脚现在一共连接了 4 个输入端（U1 的 5、10 脚和 U2 的 1、2 脚），扇出数 4 完全在 74LS 安全范围内。'
      }, [
        [['u1', 3], ['u2', 1]],
        [['u1', 3], ['u2', 2]],
        [['u2', 3], ['ledCarry', 1]]
      ]);

      c.step('unused', {
        group: '第六步 · U2 闲置门收尾',
        title: '把 U2 剩余 3 个未用门的输入固定到 GND',
        detail: 'U2 只用了第 1 门做取反，剩下第 2、3、4 门的 6 个输入脚统一接到右侧 GND 端子。',
        tip: 'U1 四门全用，无需处理；U2 闲置输出脚 6、8、11 保持悬空。'
      }, quadUnusedPairs('u2', [1], 'gnd2'))
    }
  ),

  makeExperiment(
    {
      id: 'full-adder',
      code: 'EXP-04',
      title: '一位全加器设计（含低位进位 Cin）',
      shortTitle: '一位全加器',
      level: '进阶',
      category: '组合逻辑',
      tags: ['74LS86', '74LS08', '74LS32', '全加器'],
      summary: '加入低位进位输入 Cin，用异或、与、或三种基本门实现完整一位全加器：Sum = A⊕B⊕Cin，Cout = AB + (A⊕B)Cin。',
      objectives: [
        '理解全加器与半加器的区别（增加低位进位输入 Cin）',
        '掌握中间变量 P = A⊕B 在求和与求进位两路中的复用',
        '练习 3 片不同逻辑门芯片的联合供电与级联走线',
        '用 8 行完整真值表与理论值逐行比对'
      ],
      principle: '全加器把三个一位二进制数 A（被加数）、B（加数）、Cin（低位来的进位）相加，得到本位和 Sum 和向高位的进位 Cout。令 P = A⊕B（半加和），则 Sum = P⊕Cin；进位产生有两条途径：A、B 本身都为 1（AB），或者 A、B 恰有一个为 1 且 Cin=1（P·Cin），二者用或门合并即 Cout = AB + P·Cin。',
      formulas: ['P = A ⊕ B', 'Sum = P ⊕ Cin = A ⊕ B ⊕ Cin', 'Cout = A·B + P·Cin = AB + (A⊕B)·Cin'],
      verify: {
        kind: 'truth',
        variableIds: ['inA', 'inB', 'inCin'],
        expected: (v) => {
          const total = v.inA + v.inB + v.inCin;
          return { ledSum: total & 1, ledCarry: total >= 2 ? 1 : 0 };
        }
      },
      commonMistakes: [
        { symptom: 'Cin=0 时全对，Cin=1 时结果就错', cause: '第二级异或门（算 P⊕Cin）没接对，或 Cin 没接到与门第二组', fix: 'Sum 必须再过一次异或：把第一级异或输出 P 与 Cin 一起送进 U1 的第二组异或（4、5 脚），输出 6 脚才是 Sum。' },
        { symptom: '进位 Cout 比理论值偏小（少了一些 1）', cause: '只接了 AB 忘了或门另一路，或者或门芯片 74LS32 没供电', fix: '检查 U3（74LS32）供电，确认 1 脚接 AB、2 脚接 P·Cin，两路缺一不可。' }
      ],
      extensions: [
        '用三片半加器/全加器模块级联成 4 位行波进位加法器，思考最高位延迟来自哪里？（体会为什么 74LS283 要采用超前进位）',
        '尝试把 Cout 表达式用摩根定律全部改写成与非门，设计只用 74LS00 的全加器方案。'
      ]
    },
    (c) => {
      c.add('vcc1', 'VCC', 450, 20, { label: '+5V' });
      c.add('vcc2', 'VCC', 820, 60, { label: '+5V' });
      c.add('vcc3', 'VCC', 1150, 120, { label: '+5V' });
      c.add('gnd1', 'GND', 280, 480, { label: 'GND' });
      c.add('gnd2', 'GND', 760, 500, { label: 'GND' });
      c.add('gnd3', 'GND', 1080, 520, { label: 'GND' });

      c.add('inA', 'INPUT', 90, 150, { label: 'A', value: 1 });
      c.add('inB', 'INPUT', 90, 240, { label: 'B', value: 1 });
      c.add('inCin', 'INPUT', 90, 330, { label: 'Cin', value: 0 });
      c.add('ledSum', 'LED', 140, 470, { label: 'Sum', mirror: true, order: 0 });
      c.add('ledCarry', 'LED', 1400, 230, { label: 'Cout', mirror: false, order: 1 });

      c.add('u1', '74LS86', 450, 230, { label: 'U1' });
      c.add('u2', '74LS08', 820, 250, { label: 'U2' });
      c.add('u3', '74LS32', 1150, 290, { label: 'U3' });

      c.step('power', {
        group: '第一步 · 三片芯片供电',
        title: '给 U1(86)、U2(08)、U3(32) 全部接上 VCC 与 GND',
        detail: '三片芯片都是 DIP-14：各自的 14 脚接 +5V、7 脚接 GND。'
      }, [
        [['vcc1', 1], ['u1', 14]],
        [['gnd1', 1], ['u1', 7]],
        [['vcc2', 1], ['u2', 14]],
        [['gnd2', 1], ['u2', 7]],
        [['vcc3', 1], ['u3', 14]],
        [['gnd3', 1], ['u3', 7]]
      ]);

      c.step('p-stage', {
        group: '第二步 · 第一级异或：求 P = A⊕B',
        title: 'A、B 接入 U1 的 1、2 脚，3 脚输出中间量 P',
        detail: '把开关 A、B 接到 U1（74LS86）的 1、2 脚。U1 的 3 脚输出 P = A⊕B，后面既要送去求 Sum 又要送去求 Cout。',
        tip: 'P 稍候要分三路：去 U1·4、U2·4（扇出为 2，很安全）。'
      }, [
        [['inA', 1], ['u1', 1]],
        [['inB', 1], ['u1', 2]]
      ]);

      c.step('sum-cin', {
        group: '第三步 · 第二级异或：求 Sum',
        title: '把 P(3脚) 与 Cin 送入 U1 第 2 门（4、5脚），6 脚接 Sum 灯',
        detail: 'U1 的第 2 个异或门输入为 4、5 脚、输出为 6 脚。将 P（U1 自己的 3 脚）连到 4 脚，Cin 开关连到 5 脚，6 脚输出接 Sum 指示灯。',
        tip: '3 脚到 4 脚是同侧相邻引脚，只用很短的一根跳线！在面包板上这就是典型的相邻跨接。'
      }, [
        [['u1', 3], ['u1', 4]],
        [['inCin', 1], ['u1', 5]],
        [['u1', 6], ['ledSum', 1]]
      ]);

      c.step('carry-ab', {
        group: '第四步 · 进位第一路：A·B',
        title: 'A、B 接入 U2(74LS08) 第 1 门求 AB',
        detail: '把开关 A 接到 U2 的 1 脚、B 接到 U2 的 2 脚，则 U2 的 3 脚输出 G = A·B（本位产生的进位）。',
        tip: 'U2 是 74LS08 与门，不要拿成 74LS00 与非门！'
      }, [
        [['inA', 1], ['u2', 1]],
        [['inB', 1], ['u2', 2]]
      ]);

      c.step('carry-pcin', {
        group: '第五步 · 进位第二路：P·Cin',
        title: '把 P(U1·3) 与 Cin 接入 U2 第 2 门（4、5脚）求 P·Cin',
        detail: '将 P（U1 的 3 脚）跨芯片连到 U2 的 4 脚，开关 Cin 连到 U2 的 5 脚，U2 的 6 脚输出 P·Cin（低位传来进位且本位有 1 时的进位）。',
        tip: 'P 信号现在同时驱动 U1·4 和 U2·4 两个异或/与门输入。'
      }, [
        [['u1', 3], ['u2', 4]],
        [['inCin', 1], ['u2', 5]]
      ]);

      c.step('carry-or', {
        group: '第六步 · 或门合并进位并输出',
        title: '把 AB 与 P·Cin 送入 U3(74LS32) 的 1、2 脚，3 脚接 Cout 灯',
        detail: 'U2 的 3 脚（AB）接到 U3 的 1 脚，U2 的 6 脚（P·Cin）接到 U3 的 2 脚，U3 的 3 脚输出 Cout 连到 Cout 指示灯。',
        tip: '两条进位路径只要有一条成立，Cout 就为 1——这正是“或”运算的含义。'
      }, [
        [['u2', 3], ['u3', 1]],
        [['u2', 6], ['u3', 2]],
        [['u3', 3], ['ledCarry', 1]]
      ]);

      c.step('unused', {
        group: '第七步 · 闲置输入接 GND',
        title: '将 U1、U2、U3 未使用门的输入脚固定到 GND',
        detail: 'U1 剩 3、4 门，U2 剩 3、4 门，U3 剩 2、3、4 门。把这些门的输入脚分别接到各自的 GND 端子。',
        tip: '对于或门 74LS32，闲置输入接 GND 可使其闲置输出固定为 0，最为干净。'
      }, [
        ...quadUnusedPairs('u1', [1, 2], 'gnd1'),
        ...quadUnusedPairs('u2', [1, 2], 'gnd2'),
        ...quadUnusedPairs('u3', [1], 'gnd3')
      ]);
    }
  ),

  makeExperiment(
    {
      id: 'adder-283',
      code: 'EXP-05',
      title: '74LS283 四位超前进位加法器',
      shortTitle: '4 位加法器（283）',
      level: '综合',
      category: '组合逻辑',
      tags: ['74LS283', '超前进位', 'DIP-16', '二进制加法'],
      summary: '用一片 74LS283 完成 4 位二进制加法 A+B+C0，画布下方实时显示十进制算式，体验 MSI 中规模集成芯片的威力。',
      objectives: [
        '识别 DIP-16 封装与 DIP-14 的不同电源脚位（16 脚 VCC、8 脚 GND）',
        '牢记 74LS283 特殊且不连续的引脚排列（尤其是 Σ2 在 1 脚、Σ1 在 4 脚）',
        '掌握数据手册命名：A1/B1/Σ1 是最低位 2⁰，A4/B4/Σ4 是最高位 2³',
        '理解进位输入 C0 与进位输出 C4 的作用以及超前进位的速度优势'
      ],
      principle: '74LS283 把两个 4 位二进制数 A = A4A3A2A1 和 B = B4B3B2B1 以及低位进位 C0 相加，输出 4 位和 Σ4Σ3Σ2Σ1 与最高位进位 C4，满足：C4Σ4Σ3Σ2Σ1 = A + B + C0。内部采用超前进位（并行进位）逻辑，不必等低位进位一级级传上来，平均加法速度远快于行波进位。初始示例加载了数据手册经典算例 10 + 9 = 19（二进制 1010 + 1001 = 10011）。',
      formulas: ['C4Σ4Σ3Σ2Σ1 = A4A3A2A1 + B4B3B2B1 + C0', 'A 输入脚位：A1=5, A2=3, A3=14, A4=12', 'B 输入脚位：B1=6, B2=2, B3=15, B4=11', 'Σ 输出脚位：Σ1=4, Σ2=1, Σ3=13, Σ4=10；C0=7, C4=9'],
      defaultValuesHint: '初始 A = 1010（十进制 10），B = 1001（十进制 9），C0 = 0，因此 C4=1、Σ4Σ3Σ2Σ1=0011，即十进制 19。观察画布下方“实时运算观察窗”的十进制分解。',
      verify: {
        kind: 'truth',
        variableIds: ['inA1', 'inA2', 'inA3', 'inA4', 'inB1', 'inB2', 'inB3', 'inB4', 'inC0'],
        expected: (v) => {
          const a = v.inA1 + 2 * v.inA2 + 4 * v.inA3 + 8 * v.inA4;
          const b = v.inB1 + 2 * v.inB2 + 4 * v.inB3 + 8 * v.inB4;
          const t = a + b + v.inC0;
          return {
            ledC4: t >= 16 ? 1 : 0,
            ledS4: (t >> 3) & 1,
            ledS3: (t >> 2) & 1,
            ledS2: (t >> 1) & 1,
            ledS1: t & 1
          };
        }
      },
      commonMistakes: [
        { symptom: '芯片完全不工作、所有输出乱跳', cause: '把 14 脚接到 +5V、7 脚接了 GND（那是 14 脚芯片的习惯！283 的 14 脚是 A3、7 脚是 C0）', fix: '74LS283 是 16 脚封装！必须接 16 脚 VCC（+5V）和 8 脚 GND，14 脚和 7 脚都是普通信号脚。' },
        { symptom: '加数 A 奇偶位颠倒了（1 和 2 位对调）', cause: '按顺序把 Σ1 接 1 脚、Σ2 接 4 脚', fix: '283 引脚不按位权顺序排：Σ2 才是 1 脚、Σ1 是 4 脚！请严格按引脚号速查表接。' },
        { symptom: '所有数都比正确值大 1，而且没接 C0 开关', cause: 'C0（7 脚）悬空，被 TTL 内部识别成了高电平 1', fix: '数据手册明确要求：不用进位输入时 C0 必须接 GND 固定为低电平 0，不能悬空。' },
        { symptom: '与老款教材上的 7483 接线对不上', cause: '74LS83 与 74LS283 功能相同但封装引脚不同', fix: '老款 74LS83 电源在 5 脚、地在 12 脚；现代通用 74LS283 是 16 脚 VCC、8 脚 GND，本实验用的是 74LS283。' }
      ],
      extensions: [
        '把两片 74LS283 级联成 8 位加法器：第一片的 C4（9 脚）应该接到第二片的哪个脚？第二片不用的 C0 接哪里？',
        '只用一片 74LS283 外加一片 74LS04（非门），如何实现 4 位减法 A − B？（提示：补码 A − B = A + B̄ + 1，把 C0 置 1，B 各位取反）'
      ]
    },
    (c) => {
      c.add('vcc1', 'VCC', 470, 40, { label: '+5V' });
      c.add('gnd1', 'GND', 230, 450, { label: 'GND' });
      c.add('u1', '74LS283', 450, 260, { label: 'U1' });

      c.add('inA1', 'INPUT', 80, 110, { label: 'A1(2⁰)', value: 0 });
      c.add('inA2', 'INPUT', 80, 195, { label: 'A2(2¹)', value: 1 });
      c.add('inA3', 'INPUT', 80, 280, { label: 'A3(2²)', value: 0 });
      c.add('inA4', 'INPUT', 80, 365, { label: 'A4(2³)', value: 1 });
      c.add('inC0', 'INPUT', 80, 510, { label: 'C0(进位入)', value: 0 });

      c.add('inB1', 'INPUT', 290, 560, { label: 'B1(2⁰)', value: 1 });
      c.add('inB2', 'INPUT', 410, 560, { label: 'B2(2¹)', value: 0 });
      c.add('inB3', 'INPUT', 530, 560, { label: 'B3(2²)', value: 0 });
      c.add('inB4', 'INPUT', 650, 560, { label: 'B4(2³)', value: 1 });

      c.add('ledC4', 'LED', 810, 110, { label: 'C4(进位)', mirror: true, activeLow: false, order: 0 });
      c.add('ledS4', 'LED', 810, 195, { label: 'Σ4(8)', mirror: true, activeLow: false, order: 1 });
      c.add('ledS3', 'LED', 810, 280, { label: 'Σ3(4)', mirror: true, activeLow: false, order: 2 });
      c.add('ledS2', 'LED', 810, 365, { label: 'Σ2(2)', mirror: true, activeLow: false, order: 3 });
      c.add('ledS1', 'LED', 810, 450, { label: 'Σ1(1)', mirror: true, activeLow: false, order: 4 });

      c.step('power', {
        group: '第一步 · 16 脚芯片供电（重点！）',
        title: '16 脚接 +5V，8 脚接 GND',
        detail: '74LS283 是 16 脚 DIP 封装：电源 VCC 在右上角 16 脚，地在左下角 8 脚！千万不要按 14 脚芯片的肌肉记忆去接 14、7 脚。',
        tip: '16 脚芯片编号规则不变：缺口朝上，左上 1 脚往下数到 8 脚，再绕到右下 9 脚往上数到 16 脚。'
      }, [
        [['vcc1', 1], ['u1', 16]],
        [['gnd1', 1], ['u1', 8]]
      ]);

      c.step('cin', {
        group: '第二步 · 低位进位 C0',
        title: '开关 C0 接到 7 脚（CIN）',
        detail: '把 C0 开关连到 U1 的 7 脚。数据手册强调 C0 不用时也必须接低电平，绝不能悬空，所以用开关控制最方便（拨 0 即无进位）。',
        tip: 'C0=1 可以实现“在加法结果上再加 1”，补码减法器就是利用这一点实现 A − B = A + B̄ + 1。'
      }, [
        [['inC0', 1], ['u1', 7]]
      ]);

      c.step('a-inputs', {
        group: '第三步 · 被加数 A 的 4 位输入',
        title: '按位权连接 A1→5、A2→3、A3→14、A4→12',
        detail: 'A1（最低位 2⁰）接 5 脚，A2 接 3 脚，A3 接 14 脚（右上侧），A4（最高位 2³）接 12 脚。开关标签括号里标了对应的二进制权重。',
        tip: 'A1 和 A2 的脚号在左侧，A3 和 A4 的脚号在右侧——这正体现了 74LS283 为了把内部进位链排短而做的非顺序引脚设计。'
      }, [
        [['inA1', 1], ['u1', 5]],
        [['inA2', 1], ['u1', 3]],
        [['inA3', 1], ['u1', 14]],
        [['inA4', 1], ['u1', 12]]
      ]);

      c.step('b-inputs', {
        group: '第四步 · 加数 B 的 4 位输入',
        title: '按位权连接 B1→6、B2→2、B3→15、B4→11',
        detail: 'B1 接 6 脚（左下侧），B2 接 2 脚（左上侧），B3 接 15 脚（右侧），B4 接 11 脚（右侧）。',
        tip: '权重 2¹ 的 B2 在 2 脚、A2 在 3 脚，它们俩是紧挨着的！同样权重 2³ 的 A4(12脚) 与 B4(11脚) 也是紧挨着的。'
      }, [
        [['inB1', 1], ['u1', 6]],
        [['inB2', 1], ['u1', 2]],
        [['inB3', 1], ['u1', 15]],
        [['inB4', 1], ['u1', 11]]
      ]);

      c.step('sum-leds', {
        group: '第五步 · 连接和输出 Σ1～Σ4',
        title: 'Σ1→4脚接Σ1灯，Σ2→1脚接Σ2灯，Σ3→13脚，Σ4→10脚',
        detail: '最容易接反的一步！最低位和 Σ1 在 4 脚，次低位和 Σ2 在 1 脚；高位 Σ3 在 13 脚，最高位和 Σ4 在 10 脚。右侧指示灯已按位权从高到低排好。',
        tip: '点选任意导线即可高亮整条网络，接完后抽查 A=1, B=0 时是否只有 Σ1 灯亮。'
      }, [
        [['u1', 4], ['ledS1', 1]],
        [['u1', 1], ['ledS2', 1]],
        [['u1', 13], ['ledS3', 1]],
        [['u1', 10], ['ledS4', 1]]
      ]);

      c.step('cout-led', {
        group: '第六步 · 连接最高位进位 C4',
        title: '把 9 脚（C4 / COUT）接到进位指示灯',
        detail: '当 A+B+C0 ≥ 16 时，9 脚输出高电平 1，进位灯 C4 点亮。把 U1 的 9 脚连到 C4 指示灯。',
        tip: '9 脚在芯片右侧最下方（左下角 8 脚 GND 绕过去就是右下 9 脚），不要和 15 脚 B3 搞混。'
      }, [
        [['u1', 9], ['ledC4', 1]]
      ]);
    }
  ),

  makeExperiment(
    {
      id: 'decoder-138',
      code: 'EXP-06',
      title: '74LS138 三线-八线译码器与使能控制',
      shortTitle: '3-8 译码器（138）',
      level: '综合',
      category: '组合逻辑',
      tags: ['74LS138', '译码器', '低电平有效', 'DIP-16'],
      summary: '掌握 3-8 译码器的地址输入、三路使能条件与低电平有效输出，理解为什么实验箱上被选中的那盏灯亮。',
      objectives: [
        '理解 3-8 译码器的地址译码功能与互斥低有效输出特性',
        '掌握三个使能端的有效条件：G1=1、G2A=0、G2B=0 三者缺一不可',
        '学会在逻辑指示灯上切换“低电平点亮（共阳指示）”以匹配实验箱现象',
        '理解利用使能端扩展为 4-16 译码器或作数据分配器的原理'
      ],
      principle: '74LS138 有三个地址输入 A(1脚，最低位)、B(2脚)、C(3脚，最高位)，当且仅当 G1=1、G2A=0、G2B=0 时芯片被使能。使能后，若地址 CBA 对应的十进制数为 i（0～7），则输出 Yi 变为低电平 0（被选中），其余 7 路输出全部为高电平 1（不选中）。因为输出低电平有效，在真实实验箱上常把 LED 接成“低电平点亮”方式，从而出现“拨几号地址，第几号灯亮”的直观效果。本工作台为 Y0～Y7 指示灯预先开启了“低电平点亮”，而真值表中显示的仍是引脚真实逻辑电平（与 TI 数据手册功能表一致，0 代表该路灯亮）。',
      formulas: ['使能条件：G1 = 1 且 G2A = 0 且 G2B = 0', '地址 i = 1·A + 2·B + 4·C，选中时 Yᵢ = 0，其余 Y = 1'],
      defaultValuesHint: '初始 A=1、B=0、C=0，G2A=0、G2B=0、G1=1：使能有效且地址为 1，所以只有 Y1 引脚为低电平（Y1 灯亮），其余灯全灭！试着把 G1 拨到 0，所有灯会一起熄灭（引脚全变高电平）。',
      verify: {
        kind: 'truth',
        variableIds: ['inA', 'inB', 'inC', 'enG2A', 'enG2B', 'enG1'],
        expected: (v) => {
          const enabled = v.enG1 === 1 && v.enG2A === 0 && v.enG2B === 0;
          const idx = v.inA + 2 * v.inB + 4 * v.inC;
          const res = {};
          for (let i = 0; i < 8; i++) res[`ledY${i}`] = enabled && i === idx ? 0 : 1;
          return res;
        }
      },
      commonMistakes: [
        { symptom: '8 个灯全都不亮，真值表里也全是 1', cause: '使能端没满足条件：最常见是 G1 拨成了 0，或 G2A/G2B 拨成了 1', fix: '使能口诀：“一高两低”——G1(6脚) 必须是 1，G2A(4脚)、G2B(5脚) 必须是 0。' },
        { symptom: '观察引脚电平发现只有一根变 0，但灯却全亮/不亮', cause: '用了普通“高电平亮”指示灯去看低有效输出，逻辑反了', fix: '本模板 LED 已开启“低电平点亮”。若自己新建 LED，选中后在右侧属性栏勾选“低电平点亮（共阳）”。' },
        { symptom: 'Y1 和 Y2 位置颠倒，或者 Y7 死活找不到', cause: '按 1~8 顺序接 Y 输出', fix: 'Y0=15、Y1=14、Y2=13、Y3=12、Y4=11、Y5=10、Y6=9 都在右侧；唯独 Y7 在左侧的 7 脚！' }
      ],
      extensions: [
        '把 74LS138 当作 1 路转 8 路数据分配器（解复用器）：固定 C、B、A 为某一路地址（例如 CBA=011），从 G2A 输入数据信号（G2B 接 0、G1 接 1），观察哪一路灯跟着数据信号变化？',
        '用两片 74LS138 和一片 74LS04（或直接利用高低有效使能端，不用非门）扩展成 4 线-16 线译码器，画出使能端连接方案。'
      ]
    },
    (c) => {
      c.add('vcc1', 'VCC', 540, 50, { label: '+5V' });
      c.add('gnd1', 'GND', 240, 610, { label: 'GND' });
      c.add('u1', '74LS138', 450, 300, { label: 'U1' });

      c.add('inA', 'INPUT', 90, 140, { label: 'A(2⁰)', value: 1 });
      c.add('inB', 'INPUT', 90, 220, { label: 'B(2¹)', value: 0 });
      c.add('inC', 'INPUT', 90, 300, { label: 'C(2²)', value: 0 });
      c.add('enG2A', 'INPUT', 90, 430, { label: 'G2A(低有效)', value: 0 });
      c.add('enG2B', 'INPUT', 90, 510, { label: 'G2B(低有效)', value: 0 });
      c.add('enG1', 'INPUT', 90, 590, { label: 'G1(高有效)', value: 1 });

      for (let i = 0; i < 8; i++) {
        c.add(`ledY${i}`, 'LED', 790, 100 + i * 70, {
          label: `Y${i}`,
          mirror: true,
          activeLow: true,
          order: i
        });
      }

      c.step('power', {
        group: '第一步 · 供电（16脚与8脚）',
        title: '16 脚接 +5V，8 脚接 GND',
        detail: '74LS138 是 16 脚封装，VCC=16 脚、GND=8 脚。14 脚是输出 Y1，千万不要接到电源上！',
        tip: '如果把 14 脚误接到 +5V，诊断台会报“芯片输出脚直接连接到 +5V 电源”错误——这正是 ERC 帮你保命的地方。'
      }, [
        [['vcc1', 1], ['u1', 16]],
        [['gnd1', 1], ['u1', 8]]
      ]);

      c.step('enable', {
        group: '第二步 · 三个使能端（核心考点）',
        title: 'G2A(4脚)、G2B(5脚) 接低电平开关，G1(6脚) 接高电平开关',
        detail: '三个使能脚 4、5、6 紧挨着排在左侧：4 脚 G2A 和低有效 G2B(5脚) 正常工作时接低电平 0，6 脚 G1（高有效）接高电平 1。先用开关接好，方便稍后拨动开关观察“使能封锁”现象。',
        tip: '使能三条件记作“一高两低”：G1=1、G2A=0、G2B=0。任何一个不满足，8 路输出全部变成高电平 1（所有灯都灭）。'
      }, [
        [['enG2A', 1], ['u1', 4]],
        [['enG2B', 1], ['u1', 5]],
        [['enG1', 1], ['u1', 6]]
      ]);

      c.step('addr', {
        group: '第三步 · 三位地址输入',
        title: 'A→1脚、B→2脚、C→3脚',
        detail: 'A 是最低位地址（权重 1），接 1 脚；B 接 2 脚（权重 2）；C 是最高位地址（权重 4），接 3 脚。CBA 二进制组合决定选中 Y0～Y7 中的哪一路。',
        tip: '例如 CBA = 101（C=1, B=0, A=1），十进制为 5，所以选中的是 Y5（5 号灯亮）。'
      }, [
        [['inA', 1], ['u1', 1]],
        [['inB', 1], ['u1', 2]],
        [['inC', 1], ['u1', 3]]
      ]);

      c.step('y-high', {
        group: '第四步 · 连接输出 Y0～Y6（右排引脚）',
        title: '按引脚号连接 Y0(15)~Y6(9) 到对应指示灯',
        detail: '右侧引脚从上到下 16 脚是 VCC，紧接着 15 脚是 Y0、14 脚 Y1、13 脚 Y2、12 脚 Y3、11 脚 Y4、10 脚 Y5、9 脚 Y6。把每一路连到对应的 Y 指示灯。',
        tip: '所有 Y 指示灯已开启“低电平点亮”，亮起的灯就是当前被选中的通道。'
      }, [
        [['u1', 15], ['ledY0', 1]],
        [['u1', 14], ['ledY1', 1]],
        [['u1', 13], ['ledY2', 1]],
        [['u1', 12], ['ledY3', 1]],
        [['u1', 11], ['ledY4', 1]],
        [['u1', 10], ['ledY5', 1]],
        [['u1', 9], ['ledY6', 1]]
      ]);

      c.step('y7', {
        group: '第五步 · 特别的 Y7（在左下角 7 脚！）',
        title: '把左侧 7 脚（Y7）连到 Y7 指示灯',
        detail: '8 路输出里唯独 Y7 跑到了芯片左侧最下面的 7 脚（8 脚 GND 的隔壁）！这是 74LS138 接线最容易漏掉或插错的一根线。',
        tip: '连好后拨 CBA 到 111（A=1, B=1, C=1），确认是 Y7 灯单独亮起。'
      }, [
        [['u1', 7], ['ledY7', 1]]
      ]);
    }
  ),

  makeExperiment(
    {
      id: 'dff-latch',
      code: 'EXP-07',
      title: '74LS74 D 触发器功能测试（时序逻辑入门）',
      shortTitle: 'D 触发器测试',
      level: '进阶',
      category: '时序逻辑',
      tags: ['74LS74', 'D触发器', '上升沿', '异步置位清零', '时序自检'],
      summary: '进入有时钟与记忆的时序世界：验证 D 触发器只在 CLK 上升沿采样数据，以及 PRE̅ / CLR̅ 异步控制的最高优先级。',
      objectives: [
        '理解组合逻辑（无记忆）与时序逻辑（有状态记忆）的本质区别',
        '掌握 74LS74 的 PRE̅（低有效置位）、CLR̅（低有效清零）、D、CLK、Q、Q̄ 各引脚作用',
        '理解“上升沿触发”：D 改变后必须给 CLK 一个 0→1 跳变，Q 才更新',
        '学会按 TI 数据手册规范处理同一片芯片里未使用的触发器'
      ],
      principle: '74LS74 内含两个独立的上升沿 D 触发器。当异步控制端无效（PRE̅=1 且 CLR̅=1）时，触发器仅在时钟 CLK 的上升沿（0→1 瞬间）把当前 D 的值存入内部并输出到 Q，同时 Q̄ 输出相反值；其他时间无论 D 怎么变，Q 都保持不变（记忆特性）。异步端优先级高于时钟：CLR̅=0 时立即强制 Q=0（清零），PRE̅=0 时立即强制 Q=1（置位），都不需要等时钟！初始上电未复位时状态未知（显示 X），时序实验规范第一步永远是先复位初始化。',
      formulas: ['PRE̅=1, CLR̅=1 时：Qⁿ⁺¹ = D（仅在 CLK 上升沿生效）', 'CLR̅=0：立即 Q=0；PRE̅=0：立即 Q=1（异步，不等时钟）'],
      startupScript: [
        { set: { inClr: 0, clk1: 0, inPre: 1 } },
        { set: { inClr: 1, clk1: 0 } }
      ],
      verify: {
        kind: 'sequence',
        script: [
          { set: { inClr: 0, inPre: 1, inD: 1, clk1: 0 }, expect: { ledQ: 0, ledQn: 1 }, note: '异步清零：CLR̅=0（PRE̅=1）时，不等时钟 Q 立即变为 0，Q̄=1' },
          { set: { inClr: 1, inD: 1, clk1: 0 }, expect: { ledQ: 0, ledQn: 1 }, note: '释放 CLR̅ 回高电平且 CLK=0：Q 保持 0（体现保持特性）' },
          { set: { inD: 1, clk1: 1 }, expect: { ledQ: 1, ledQn: 0 }, note: '时钟上升沿（0→1）：采样 D=1，Q 翻转为 1' },
          { set: { inD: 0, clk1: 1 }, expect: { ledQ: 1, ledQn: 0 }, note: 'CLK 保持高电平期间把 D 改为 0：Q 不变仍为 1（边沿触发，不是电平透明）' },
          { set: { inD: 0, clk1: 0 }, expect: { ledQ: 1, ledQn: 0 }, note: '时钟下降沿（1→0）：Q 继续保持 1' },
          { set: { clk1: 1, inD: 0 }, expect: { ledQ: 0, ledQn: 1 }, note: '下一次上升沿：采样到 D=0，Q 更新为 0' },
          { set: { inPre: 0, clk1: 0 }, expect: { ledQ: 1, ledQn: 0 }, note: '异步置位：PRE̅=0 时无需时钟 Q 立即置 1' },
          { set: { inPre: 1, inD: 0, clk1: 0 }, expect: { ledQ: 1, ledQn: 0 }, note: '释放 PRE̅ 回高电平：Q 继续保持 1' }
        ]
      },
      commonMistakes: [
        { symptom: '改 D 开关，Q 灯一点反应都没有', cause: '以为像门电路一样是透明的，忘了给时钟上升沿；或者 CLR̅ 开关还在 0 把它锁死了', fix: '先确认 PRE̅ 和 CLR̅ 都处于 1（不使能异步控制），然后点击顶部工具栏「发送时钟脉冲」给出一个干净的 0→1→0 脉冲。' },
        { symptom: 'Q 和 Q̄ 两个灯竟然同时亮着（都是高电平）', cause: 'PRE̅ 和 CLR̅ 被同时拨到了 0（双低非稳态）', fix: '立即把一个拨回 1！正常工作时 PRE̅、CLR̅ 都必须为 1；预置/清零时只拉低其中一个。诊断台对此有专门警告。' },
        { symptom: '清零后松手 Q 又变成了不确定状态 X', cause: '触发器保持的是原状态，若释放时误碰了 CLK 产生了毛刺边沿', fix: '用顶部「发送时钟脉冲」按钮代替手动乱点 CLK 开关，确保每次脉冲干净没有抖动。' }
      ],
      extensions: [
        '保持 D=1 不变，连续发送 4 次时钟脉冲：第 1 次以后 Q 还会变吗？思考“D 触发器”与“T 触发器（每次翻转）”在输入接法上的区别。',
        '把第 1 触发器的 Q（5 脚）接到第 2 触发器的 D（12 脚），两个 CLK（3、11 脚）并联同一个时钟，并给第 2 个也接好 PRE̅(10)、CLR̅(13)，你搭出了什么？（二位移位寄存器！）'
      ]
    },
    (c) => {
      c.add('vcc1', 'VCC', 440, 40, { label: '+5V' });
      c.add('gnd1', 'GND', 420, 530, { label: 'GND' });
      c.add('u1', '74LS74', 420, 250, { label: 'U1' });

      c.add('inClr', 'INPUT', 100, 130, { label: 'CLR̅(清零)', value: 1 });
      c.add('inD', 'INPUT', 100, 220, { label: 'D(数据)', value: 1 });
      c.add('clk1', 'CLOCK', 90, 315, { label: 'CLK', value: 0, frequency: 2 });
      c.add('inPre', 'INPUT', 100, 410, { label: 'PRE̅(置位)', value: 1 });

      c.add('ledQ', 'LED', 690, 210, { label: 'Q', mirror: false, order: 0 });
      c.add('ledQn', 'LED', 690, 300, { label: 'Q̅(反相)', mirror: false, order: 1 });

      c.step('power', {
        group: '第一步 · 供电',
        title: '14 脚接 +5V，7 脚接 GND',
        detail: '74LS74 是 DIP-14 封装：14 脚接 +5V、7 脚接 GND。'
      }, [
        [['vcc1', 1], ['u1', 14]],
        [['gnd1', 1], ['u1', 7]]
      ]);

      c.step('async', {
        group: '第二步 · 异步置位与清零端（先保证正常态）',
        title: 'CLR̅ 开关接 1 脚，PRE̅ 开关接 4 脚（默认都拨到 1）',
        detail: '第 1 触发器的 CLR̅（异步清零）在 1 脚，PRE̅（异步置位）在 4 脚，名字带横线表示低电平有效。先把两个开关都拨到 1（高电平），解除异步锁定！',
        tip: '这是时序实验最常见的坑：PRE̅ 或 CLR̅ 停留在 0，芯片被强制清零或置位，怎么给时钟都没用。'
      }, [
        [['inClr', 1], ['u1', 1]],
        [['inPre', 1], ['u1', 4]]
      ]);

      c.step('d-clk', {
        group: '第三步 · 数据与时钟输入',
        title: 'D 开关接 2 脚，时钟源 CLK 接 3 脚',
        detail: '把 D 开关（2 脚 1D）和时钟源模块（3 脚 1CLK）分别接入 U1。时钟源平时为 0，点顶部「发送时钟脉冲」会产生一次干净的 0→1→0。',
        tip: '选中画布上的时钟模块后，可在右侧属性栏修改自动时钟频率（Hz）。'
      }, [
        [['inD', 1], ['u1', 2]],
        [['clk1', 1], ['u1', 3]]
      ]);

      c.step('outputs', {
        group: '第四步 · 连接 Q 与 Q̄ 输出',
        title: '5 脚（Q）接 Q 灯，6 脚（Q̄）接 Q̅ 灯',
        detail: '第 1 触发器的两个互补输出都在左侧：5 脚是 Q，6 脚是 Q̄（反相输出）。用平滑绕行的导线连到右侧的 Q 和 Q̅ 指示灯。',
        tip: '正常情况下 Q 与 Q̄ 永远一明一暗（逻辑相反）。'
      }, [
        [['u1', 5], ['ledQ', 1]],
        [['u1', 6], ['ledQn', 1]]
      ]);

      c.step('unused-ff', {
        group: '第五步 · 按数据手册处理闲置的第 2 触发器',
        title: '2PRE̅(10)、2CLR̅(13) 接 VCC；2CLK(11)、2D(12) 接 GND',
        detail: '本实验只用第 1 触发器。按 TI 数据手册的推荐做法：闲置触发器的异步端 PRE̅、CLR̅ 接高电平 VCC 保持无效，时钟和 D 输入接 GND 固定低电平，输出脚 8、9 悬空不接。这比随手悬空要规范得多！',
        tip: '这也是 TI 官方对 74HC/74LS 系列未用触发器的推荐端接规则，可以直接写进实验报告的“注意事项”里。'
      }, [
        [['vcc1', 1], ['u1', 10]],
        [['vcc1', 1], ['u1', 13]],
        [['gnd1', 1], ['u1', 11]],
        [['gnd1', 1], ['u1', 12]]
      ]);
    }
  ),

  makeExperiment(
    {
      id: 'clock-divider',
      code: 'EXP-08',
      title: '74LS74 二分频器（Q̄ 反馈到 D）',
      shortTitle: '二分频器实战',
      level: '综合',
      category: '时序逻辑',
      tags: ['74LS74', '二分频', 'Q̄反馈', '自动时钟'],
      summary: '把 Q̄ 接回 D，让触发器在每个时钟上升沿翻转一次，把输入时钟频率减半；支持自动时钟运行观察分频现象。',
      objectives: [
        '理解把 D 触发器接成翻转触发器（T′ 模式）的条件：D = Q̄',
        '直观观察输出信号 Q 的频率是时钟 CLK 的一半（2 个时钟周期对应 Q 的 1 个周期）',
        '理解为什么这种 Q̄→D 反馈是合法的时序反馈，不会引起组合振荡',
        '掌握可级联分频原理（二分频器串联 N 级即得 2ᴺ 分频）'
      ],
      principle: '当把反相输出 Q̄ 直接连回数据输入 D 时，在每次时钟上升沿到来之前，D 的值总是等于当前 Q 的相反值。因此每来一个上升沿，Q 就取反一次（0→1→0→1…），形成占空比 50% 的新方波。因为触发器只在时钟上升沿采样一次，虽然 D 在 Q 翻转后也立刻跟着变了，但不会在同一次时钟里连续翻转——时钟边沿起到了“隔离记忆”的作用。所以本电路虽然有反馈连线，却不会触发组合环路错误！',
      formulas: ['反馈连接：D = Q̄  ⟹  Qⁿ⁺¹ = Q̄ⁿ', '频率关系：f(Q) = f(CLK) / 2'],
      startupScript: [
        { set: { inClr: 0, clk1: 0 } },
        { set: { inClr: 1, clk1: 0 } }
      ],
      defaultValuesHint: '电路已完成一次初始复位（Q=0、Q̄=1、D=1）。点击顶部「发送时钟脉冲」观察 Q 每次翻转；或点击「自动时钟运行」让 CLK 灯以 2Hz 闪烁，观察 Q 灯以 1Hz 慢一半的速度闪烁！',
      verify: {
        kind: 'sequence',
        script: [
          { set: { inClr: 0, clk1: 0 }, expect: { ledQ: 0, ledQn: 1 }, note: 'CLR̅=0 异步复位，先让 Q=0、Q̄=1（此时反馈到 D 的值为 1）' },
          { set: { inClr: 1, clk1: 0 }, expect: { ledQ: 0, ledQn: 1 }, note: '释放 CLR̅ 回 1，Q 保持 0，等待时钟' },
          { set: { clk1: 1 }, expect: { ledQ: 1, ledQn: 0 }, note: '第 1 个上升沿：采样 D=Q̄=1，Q 变为 1' },
          { set: { clk1: 0 }, expect: { ledQ: 1, ledQn: 0 }, note: '第 1 个下降沿：Q 保持 1（注意此时 Q̄ 已变 0，D 也随之变 0，但要等下个上升沿）' },
          { set: { clk1: 1 }, expect: { ledQ: 0, ledQn: 1 }, note: '第 2 个上升沿：采样新的 D=0，Q 翻回 0 —— 2 个脉冲完成 Q 的一个周期！' },
          { set: { clk1: 0 }, expect: { ledQ: 0, ledQn: 1 }, note: '第 2 个下降沿：Q 保持 0' },
          { set: { clk1: 1 }, expect: { ledQ: 1, ledQn: 0 }, note: '第 3 个上升沿：Q 再次变为 1，稳定循环分频' }
        ]
      },
      commonMistakes: [
        { symptom: '打开自动时钟后 Q 从不翻转（一直 0 或一直 1）', cause: 'PRE̅ 接到了 GND（强制置 1）或者 CLR̅ 开关停在 0（强制清零）', fix: '确认 PRE̅（4 脚）接的是 +5V，CLR̅ 开关拨在 1，然后按一下复位（CLR̅=0 再拨回 1）再启动时钟。' },
        { symptom: '系统报“组合逻辑反馈环”错误', cause: '误把 Q（5 脚，正相输出）接回了 D（2 脚）而不是 Q̄（6 脚），且不是触发器原因？', fix: '先确认没有误把其他与非门串进反馈环。本模板只有 U1·6(Q̄)→U1·2(D) 一根反馈线，经过触发器隔离是完全合法的，诊断台不会报错。' },
        { symptom: '直接把 Q 接到 D 想让它翻转，结果 Q 一直是 0', cause: '接成了 D = Q（保持原值），永远停在初态', fix: '二分频要接反相端 Q̄（6 脚）到 D（2 脚）；接 Q（5 脚）则 Qⁿ⁺¹=Qⁿ 永远不变。' }
      ],
      extensions: [
        '在本电路基础上再加一片 74LS74（或利用本片闲置的第 2 触发器，把第 1 级的 Q(5脚) 当作第 2 级的 CLK(11脚)），搭出四分频器（÷4），观察 Q2 的频率是不是时钟的 1/4。',
        '用两片 74LS74 的四级 D 触发器搭一个 4 位二进制异步加法计数器（提示：下一级时钟接上一级的 Q̄ 还是 Q 取决于上升沿/下降沿触发），思考十进制计数需要怎样反馈清零。'
      ]
    },
    (c) => {
      c.add('vcc1', 'VCC', 440, 30, { label: '+5V' });
      c.add('gnd1', 'GND', 420, 520, { label: 'GND' });
      c.add('u1', '74LS74', 420, 250, { label: 'U1' });

      c.add('inClr', 'INPUT', 90, 140, { label: 'CLR̅(复位)', value: 1 });
      c.add('clk1', 'CLOCK', 90, 280, { label: 'CLK', value: 0, frequency: 2 });

      c.add('ledQ', 'LED', 700, 190, { label: 'Q(分频输出)', mirror: false, order: 0 });
      c.add('ledQn', 'LED', 700, 290, { label: 'Q̅', mirror: false, order: 1 });
      c.add('ledClk', 'LED', 700, 390, { label: 'CLK 监视', mirror: false, order: 2 });

      c.step('power', {
        group: '第一步 · 供电与固定无效端',
        title: '接好 VCC/GND，并把 PRE̅（4 脚）固定接到 +5V',
        detail: '14 脚接 +5V、7 脚接 GND。本实验不需要置位功能，直接把异步置位端 PRE̅（4 脚，低有效）固定接到高电平 +5V，确保它永不误动作。',
        tip: '把不用的低有效控制端固定接 +5V 叫“上拉固定（绑高）”，在实物中也可以用一根线插到面包板 +5V 电源轨。'
      }, [
        [['vcc1', 1], ['u1', 14]],
        [['gnd1', 1], ['u1', 7]],
        [['vcc1', 1], ['u1', 4]]
      ]);

      c.step('reset-clk', {
        group: '第二步 · 复位开关与时钟源',
        title: 'CLR̅ 复位开关接 1 脚，时钟源接 3 脚',
        detail: '1 脚 CLR̅ 接复位开关（平时保持 1，拨到 0 立即清零，再拨回 1 释放）。时钟源 CLK 接到 3 脚（1CLK）。',
        tip: '每次重新开始测试前，建议先复位一次让分频起点对齐到 Q=0。'
      }, [
        [['inClr', 1], ['u1', 1]],
        [['clk1', 1], ['u1', 3]]
      ]);

      c.step('feedback', {
        group: '第三步 · 灵魂连线：Q̄ → D 反馈',
        title: '把 6 脚（Q̄）连回 2 脚（D）',
        detail: '这是二分频器最关键的一根线！6 脚是反相输出 Q̄，2 脚是数据输入 D，把 6 脚连到 2 脚，触发器就变成“每来一个上升沿翻转一次”的 T′ 触发器。',
        tip: '千万别接成 5 脚（Q）到 2 脚！接 Q̄ 才会每次取反，接 Q 会永远保持原值不变。'
      }, [
        [['u1', 6], ['u1', 2]]
      ]);

      c.step('monitor', {
        group: '第四步 · 观察 Q、Q̄ 与 CLK',
        title: '5脚接Q灯、6脚接Q̅灯，并把时钟信号并接CLK监视灯',
        detail: '把 U1 的 5 脚连到 Q 灯、6 脚连到 Q̅ 灯；同时从时钟源 CLK 端子再引一根线到“CLK 监视”灯，方便直接对比时钟闪一下、Q 闪几下的快慢关系。',
        tip: '点击顶部「自动时钟运行」后观察：CLK 灯每亮灭 2 次，Q 灯才完成 1 次完整的亮灭周期！'
      }, [
        [['u1', 5], ['ledQ', 1]],
        [['u1', 6], ['ledQn', 1]],
        [['clk1', 1], ['ledClk', 1]]
      ]);

      c.step('unused-ff', {
        group: '第五步 · 闲置第 2 触发器规范端接',
        title: '10、13 脚接 +5V；11、12 脚接 GND',
        detail: '同一片 U1 里的第 2 触发器未使用：2PRE̅(10)、2CLR̅(13) 接 +5V 保持无效，2CLK(11)、2D(12) 接 GND 固定电平。',
        tip: '保留这组规范端接后，整片 74LS74 没有任何悬空输入。'
      }, [
        [['vcc1', 1], ['u1', 10]],
        [['vcc1', 1], ['u1', 13]],
        [['gnd1', 1], ['u1', 11]],
        [['gnd1', 1], ['u1', 12]]
      ]);
    }
  )
];

export function getExperimentById(id) {
  return EXPERIMENTS.find((e) => e.id === id) || null;
}

export function createDemoCircuit(expOrId) {
  const exp = typeof expOrId === 'string' ? getExperimentById(expOrId) : expOrId;
  if (!exp) throw new Error(`未知实验: ${expOrId}`);
  return cloneCircuit(exp.circuit);
}

/** 闯关练习初始电路：保留所有元件位置与开关初值，但不包含任何导线 */
export function createPracticeCircuit(expOrId) {
  const exp = typeof expOrId === 'string' ? getExperimentById(expOrId) : expOrId;
  if (!exp) throw new Error(`未知实验: ${expOrId}`);
  const c = cloneCircuit(exp.circuit);
  c.wires = [];
  c.title = `${exp.title}（闯关练习）`;
  return c;
}

/**
 * 应用实验预设的上电初始化脚本（例如时序电路先清零复位一次），
 * 只保留触发器内部状态 simState，恢复面板开关到模板初始档位。
 */
export function applyStartupState(circuit, experiment) {
  const simState = createSimState();
  if (experiment?.startupScript && experiment.startupScript.length) {
    let work = cloneCircuit(circuit);
    for (const step of experiment.startupScript) {
      if (step.set) {
        work = {
          ...work,
          components: work.components.map((comp) => (step.set[comp.id] !== undefined ? { ...comp, value: Number(step.set[comp.id]) ? 1 : 0 } : comp))
        };
      }
      simulate(work, { simState });
    }
    // 恢复面板开关初值并再稳定一次（不会凭空产生时钟边沿）
    simulate(circuit, { simState });
  }
  return simState;
}

/** 计算闯关步骤完成状态 */
export function getStepStatuses(circuit, expOrId) {
  const exp = typeof expOrId === 'string' ? getExperimentById(expOrId) : expOrId;
  if (!exp) return [];
  return exp.steps.map((step, index) => {
    const donePairs = step.pairs.filter(([a, b]) => isConnectionPresent(circuit, [a, b])).length;
    return {
      ...step,
      index,
      donePairs,
      totalPairs: step.pairs.length,
      completed: donePairs === step.pairs.length
    };
  });
}

export function computeStepProgress(circuit, expOrId) {
  const statuses = getStepStatuses(circuit, expOrId);
  const totalSteps = statuses.length;
  const completedSteps = statuses.filter((s) => s.completed).length;
  const totalPairs = statuses.reduce((sum, s) => sum + s.totalPairs, 0);
  const connectedPairs = statuses.reduce((sum, s) => sum + s.donePairs, 0);
  return {
    statuses,
    totalSteps,
    completedSteps,
    totalPairs,
    connectedPairs,
    percent: totalPairs ? Math.round((connectedPairs / totalPairs) * 100) : 100
  };
}

/** 把一对目标引脚格式化为“元件标签 · 脚号(引脚名)”的可读文本 */
export function describeEndpoint(circuit, compId, pinNum, pinNameFn) {
  const comp = circuit.components.find((c) => c.id === compId);
  if (!comp) return `${compId}·${pinNum}脚`;
  return `${comp.label} · ${pinNum}脚`;
}
