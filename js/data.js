/**
 * =========================================================================
 * 凡人流修仙沙盒 · 第五阶段静态配置与全随机洲域词库 (data.js)
 * 纯前端离线全局对象，无 ES Module 依赖
 * =========================================================================
 */
window.GameConfig = (() => {
  const SUB_STAGES = [
    { name: '初期', mult: 1.0 },
    { name: '中期', mult: 1.2 },
    { name: '后期', mult: 1.4 },
    { name: '大圆满', mult: 1.6 }
  ];

  // 8 大境界表（含千年尺度修为鸿沟、经济阶梯系数、闭关维持费、灵气抽取量与天机情报价）
  const REALMS = [
    { name: '炼气', lifespan: 120, basePower: 100, expPerSub: 240, intelCost: 80, breakPenalty: 0.02, priceMult: 1, upkeep: 0, auraDraw: 0 },
    { name: '筑基', lifespan: 250, basePower: 400, expPerSub: 900, intelCost: 180, breakPenalty: 0.06, priceMult: 2.5, upkeep: 12, auraDraw: 0 },
    { name: '结丹', lifespan: 500, basePower: 1500, expPerSub: 2800, intelCost: 400, breakPenalty: 0.12, priceMult: 6, upkeep: 30, auraDraw: 4 },
    { name: '元婴', lifespan: 1000, basePower: 6000, expPerSub: 8500, intelCost: 900, breakPenalty: 0.22, priceMult: 15, upkeep: 75, auraDraw: 12 },
    { name: '化神', lifespan: 2000, basePower: 25000, expPerSub: 25000, intelCost: 2000, breakPenalty: 0.34, priceMult: 35, upkeep: 175, auraDraw: 30 },
    { name: '炼虚', lifespan: 5000, basePower: 100000, expPerSub: 76000, intelCost: 4500, breakPenalty: 0.46, priceMult: 80, upkeep: 400, auraDraw: 75 },
    { name: '合体', lifespan: 10000, basePower: 400000, expPerSub: 220000, intelCost: 9000, breakPenalty: 0.56, priceMult: 180, upkeep: 900, auraDraw: 180 },
    { name: '大乘', lifespan: 25000, basePower: 1500000, expPerSub: 620000, intelCost: 18000, breakPenalty: 0.64, priceMult: 400, upkeep: 2000, auraDraw: 420 }
  ];

  // 4 档灵根体系（精算金字塔参数）
  const SPIRIT_ROOTS = {
    tian: {
      tier: 'tian', name: '天灵根', rarity: 0.06, cultMult: 2.4, combatMult: 1.08, baseBreak: 0.82, color: '#f2d06b',
      subtypes: ['金天灵根', '木天灵根', '水天灵根', '火天灵根', '土天灵根'],
      desc: '万中无一的单系灵根，修炼速度 ×2.4，战力 ×1.08，高阶破境潜力极深。'
    },
    yi: {
      tier: 'yi', name: '异灵根', rarity: 0.12, cultMult: 1.75, combatMult: 1.18, baseBreak: 0.66, color: '#cba8ff',
      subtypes: ['风属性异灵根', '雷属性异灵根', '冰属性异灵根', '暗属性异灵根', '光属性异灵根'],
      desc: '变异灵根攻伐冠绝同阶，修炼速度 ×1.75，战力 ×1.18，破境根基雄厚。'
    },
    zhen: {
      tier: 'zhen', name: '真灵根', rarity: 0.42, cultMult: 1.0, combatMult: 1.0, baseBreak: 0.38, color: '#67c2f5',
      subtypes: ['金木双灵根', '水火双灵根', '金火双灵根', '木水火三灵根', '金水土三灵根', '木火土三灵根'],
      desc: '双系或三系均衡灵根，修炼速度 ×1.0，战力 ×1.00，筑基结丹尚可，高阶需借重外力。'
    },
    wei: {
      tier: 'wei', name: '伪灵根', rarity: 0.40, cultMult: 0.38, combatMult: 0.95, baseBreak: 0.08, color: '#9aa3b2',
      subtypes: ['金木水火四灵根', '金水火土四灵根', '木水火土四灵根', '五行杂灵根'],
      desc: '四/五系驳杂灵根，修炼速度 ×0.38，战力 ×0.95，无破境丹或逆天洗髓几乎止步筑基结丹。'
    }
  };

  // ≥130 姓氏
  const SURNAMES = [
    '李', '王', '张', '刘', '陈', '杨', '赵', '黄', '周', '吴',
    '徐', '孙', '胡', '朱', '高', '林', '何', '郭', '马', '罗',
    '韩', '厉', '叶', '萧', '苏', '楚', '顾', '沈', '白', '墨',
    '谢', '秦', '陆', '江', '唐', '方', '曹', '许', '邓', '冯',
    '程', '蔡', '彭', '潘', '袁', '于', '董', '余', '杜', '魏',
    '丁', '任', '姜', '姚', '卢', '傅', '钟', '崔', '谭', '廖',
    '范', '汪', '金', '石', '戴', '夏', '韦', '贾', '邹', '熊',
    '孟', '雷', '侯', '龙', '段', '郝', '孔', '邵', '史', '毛',
    '常', '万', '赖', '武', '康', '贺', '严', '尹', '钱', '汤',
    '黎', '易', '乔', '文', '殷', '施', '陶', '翟', '柳', '颜',
    '古', '温', '宁', '辛', '齐', '虞', '裴', '晏', '纪', '凌',
    '燕', '慕', '花', '景', '卫', '曲',
    '南宫', '慕容', '司徒', '上官', '欧阳', '诸葛', '轩辕', '独孤', '东方', '西门',
    '皇甫', '宇文', '百里', '公孙', '令狐', '端木', '钟离', '尉迟', '司马', '长孙'
  ];

  // 分性别古风字根库（各自 ≥ 65 个且严格无重复）
  const MALE_NAME_FIRST = [
    '青', '玄', '长', '无', '明', '沧', '星', '凌', '问', '孤',
    '景', '承', '修', '破', '归', '鸿', '太', '忘', '知', '南',
    '北', '玉', '天', '紫', '妙', '竹', '松', '鹤', '剑', '听',
    '观', '少', '怀', '扶', '九', '湛', '龙', '子', '寒', '秋',
    '霜', '赤', '墨', '千', '万', '踏', '御', '追', '逐', '斩',
    '道', '虚', '守', '惊', '辰', '云', '风', '雷', '重', '飞',
    '闻', '初', '沉', '流', '浩', '君', '逸', '清', '朗', '岳',
    '渊', '苍', '绝', '凛', '旭'
  ];

  const MALE_NAME_SECOND = [
    '立', '墨', '云', '轩', '风', '玄', '涯', '虚', '书', '远',
    '海', '鸿', '尘', '河', '佑', '幽', '炎', '机', '道', '城',
    '绝', '行', '志', '军', '元', '一', '蒙', '初', '秋', '歌',
    '生', '辰', '衡', '璇', '阳', '光', '枢', '权', '微', '真',
    '影', '鸣', '心', '痕', '妄', '澜', '游', '之', '亭', '瑾',
    '瑜', '摇', '冥', '霄', '溟', '渊', '期', '松', '舟', '山',
    '水', '华', '落', '泉', '崖', '鹿', '青', '染', '龙', '虎',
    '愚', '拙', '苍', '夜', '明', '隐', '起', '楼', '卿', '英',
    '觞', '七', '极', '彻', '平'
  ];

  const FEMALE_NAME_FIRST = [
    '寒', '紫', '凌', '婉', '若', '青', '忘', '云', '微', '半',
    '朝', '暮', '妙', '清', '听', '素', '冰', '玉', '兰', '曲',
    '霜', '碧', '红', '白', '丹', '静', '湘', '洛', '望', '常',
    '星', '月', '琉', '翡', '珊', '雾', '烟', '翠', '灵', '梦',
    '晴', '襄', '沉', '流', '凝', '映', '沐', '苏', '疏', '昭',
    '锦', '绮', '瑶', '璇', '珞', '楚', '南', '雪', '惜', '语',
    '诗', '颜', '芷', '落', '秋', '初', '初', '宛', '纤', '念',
    '舒', '樱', '栀', '轻', '柔'
  ].filter((c, i, arr) => arr.indexOf(c) === i);

  const FEMALE_NAME_SECOND = [
    '烟', '菱', '雪', '清', '水', '莲', '尘', '忧', '舒', '夏',
    '露', '音', '影', '心', '姝', '壶', '亭', '华', '落', '陌',
    '崖', '青', '君', '灵', '羲', '澜', '白', '璃', '翠', '瑚',
    '隐', '波', '微', '萱', '儿', '如', '纱', '铃', '阮', '璧',
    '月', '霜', '瑶', '玉', '涵', '柔', '婉', '菁', '歌', '舞',
    '颜', '宁', '汐', '姿', '兰', '竹', '梅', '菊', '裳', '衣',
    '琴', '瑟', '黛', '嫣', '岚', '菲', '依', '悠', '婵', '妍'
  ];

  const FEMALE_CHAR_HINTS = [
    '婉', '菱', '姝', '雪', '莲', '烟', '音', '素', '冰', '兰',
    '碧', '湘', '洛', '璃', '翠', '瑚', '萱', '儿', '如', '纱',
    '晴', '铃', '阮', '柔', '瑶', '汐', '裳', '琴', '瑟', '梅',
    '芷', '黛', '嫣', '菲', '婵', '妍', '婉', '樱'
  ].filter((c, i, arr) => arr.indexOf(c) === i);

  // ≥200 古风名
  const GIVEN_NAMES = [
    '立', '飞雨', '墨', '青云', '子轩', '长风', '道玄', '无涯', '清虚', '寒烟',
    '紫菱', '玉书', '明远', '沧海', '惊鸿', '落尘', '星河', '天佑', '九幽', '赤炎',
    '凌雪', '玄机', '问道', '孤城', '千绝', '婉清', '若水', '景行', '承志', '修远',
    '破军', '灵犀', '归元', '守一', '鸿蒙', '太初', '青莲', '绝尘', '忘忧', '知秋',
    '云舒', '长歌', '微尘', '浮生', '半夏', '南风', '北辰', '朝露', '暮雪', '青衫',
    '玉衡', '天璇', '开阳', '摇光', '天枢', '天权', '紫微', '玄真', '妙音', '清音',
    '竹影', '松风', '鹤鸣', '剑心', '无痕', '破妄', '听雪', '观澜', '问心', '寻真',
    '少游', '安之', '敬亭', '怀瑾', '握瑜', '扶摇', '青冥', '九霄', '沧溟', '太阿',
    '湛卢', '巨阙', '龙渊', '莫邪', '承影', '含光', '霄练', '赤霄', '纯钧', '鱼肠',
    '子期', '伯牙', '玄礼', '明月', '清风', '寒松', '孤舟', '远山', '秋水', '春山',
    '霜华', '碧落', '黄泉', '红尘', '紫陌', '青崖', '白鹿', '玄鸟', '丹青', '墨染',
    '千山', '万水', '凌霄', '踏云', '御风', '追月', '逐日', '斩龙', '伏虎', '降魔',
    '道清', '虚怀', '若愚', '守拙', '静姝', '素心', '冰心', '玉壶', '兰亭', '曲水',
    '惊蛰', '清明', '谷雨', '芒种', '白露', '霜降', '冬至', '小满', '寒露', '大雪',
    '玄苍', '赤阳', '青阳', '玄冥', '祝融', '共工', '句芒', '蓐收', '后土', '太一',
    '东皇', '少司', '云君', '湘灵', '山鬼', '河伯', '洛神', '羲和', '望舒', '常羲',
    '子夜', '黎明', '星澜', '月白', '辰砂', '朱砂', '琥珀', '琉璃', '翡翠', '珊瑚',
    '云深', '雾隐', '风起', '雨歇', '雷动', '电掣', '霜凝', '雪霁', '烟波', '翠微',
    '重楼', '飞蓬', '景天', '长卿', '紫萱', '青儿', '灵儿', '月如', '天河', '菱纱',
    '梦璃', '紫英', '屠苏', '晴雪', '千觞', '襄铃', '兰生', '少恭', '无异', '闻人',
    '阿阮', '乐无', '初七', '沉璧', '流月', '沧澜', '天澜', '星渊', '无极', '混元'
  ];

  const TITLE_EPIGRAMS = [
    '凡人一念问道心，生死因果自成劫。',
    '仙路漫漫无尽头，长生只在一念间。',
    '大洲潮落复潮起，盛衰岂由天注定。',
    '纵使伪灵根又何妨，百折不挠亦能逆天改命。',
    '一入山门深似海，恩怨情仇渡千年。',
    '怀璧其罪非虚语，大道争锋不留情。'
  ];

  // 随机大洲生成词库
  const REGION_LEXICON = {
    prefixes: [
      '苍玄', '太华', '东溟', '九幽', '紫薇', '天澜', '乱星', '大晋', '玄黄', '灵霄',
      '沧溟', '赤阳', '青冥', '碧落', '离火', '寒霜', '栖霞', '蓬莱', '归墟', '琅琊',
      '云梦', '天南', '星渊', '太初', '玄冥', '昆仑', '青帝', '紫云'
    ],
    suffixesByTier: {
      1: ['边洲', '荒域', '群岛', '外海', '南疆', '散域'],
      2: ['大洲', '古域', '灵州', '仙州', '腹地', '中原'],
      3: ['圣域', '天阙', '神州', '仙域', '祖庭']
    },
    tierMeta: {
      1: { auraTier: 1, auraMax: 3200, sectTier: 1, sectCount: 3, sectSlots: [6, 13, 17], subtitle: '1级边陲洲（灵气稀薄）' },
      2: { auraTier: 2, auraMax: 12000, sectTier: 2, sectCount: 4, sectSlots: [1, 8, 16, 23], subtitle: '2级腹地大洲（灵脉丰沛）' },
      3: { auraTier: 4, auraMax: 36000, sectTier: 3, sectCount: 2, sectSlots: [7, 17], subtitle: '3级顶级圣域（灵气如海）' }
    },
    secretNames: [
      '血色禁地', '虚天殿', '坠魔谷', '昆吾山', '太虚秘境', '镇魔渊', '万剑冢', '星宫废墟',
      '九幽秘窟', '紫府洞天', '神陨之地', '无尽雷池', '玄冥冰宫', '青帝药园', '归墟古境', '仙魔战场'
    ],
    marketNames: [
      '青云坊市', '星海奇渊坊', '晋京天坊', '圣域天阙坊', '万宝集市', '落霞仙坊',
      '聚宝仙阁坊', '紫霄坊市', '沧澜贸易港', '百巧仙集', '天星坊市', '东溟仙市'
    ],
    wildNames: [
      '太岳山脉', '黑风岭', '乱星荒原', '碧波潭', '幽暗山谷', '暮色戈壁', '无名古林', '断魂崖',
      '北冥寒渊', '枯骨荒丘', '古战场遗迹', '迷雾沼泽', '千瘴岛', '外星海礁群', '阴冥海眼', '沉船海域',
      '白骨岛', '小极宫旧址', '天渊荒漠', '慕兰草原', '落凤荒谷', '玄冰崖', '青冥泽', '千佛荒岭',
      '剑冢残地', '万兽山麓', '天柱峰', '天帝荒原', '金乌崖', '玉京荒丘', '九重荒台', '溪云山涧'
    ],
    veinNames: [
      '玄黄灵脉', '祖龙灵脉', '太初灵矿', '碧落灵泉', '紫云灵脉', '赤霞古脉', '珊瑚灵脉',
      '苍梧灵谷', '灵源圣谷', '暗流灵湾', '凤栖灵脉', '星陨灵矿', '天河灵源', '青莲灵泉'
    ]
  };

  // 分层防违和宗门词库
  const SECT_LEXICON = {
    righteous: {
      style: 'righteous', label: '正道清流',
      prefixes: ['天剑', '太虚', '青云', '浩然', '紫阳', '玉清', '落霞', '灵剑', '丹霞', '玄天', '飞仙', '白帝', '正一', '昆仑', '沧澜'],
      suffixes: { 1: ['剑派', '山庄', '世家', '谷', '观'], 2: ['宗', '剑宗', '道院', '仙门', '阁'], 3: ['圣地', '仙宫', '道庭'] },
      loyaltyRange: [65, 95], moralityBias: 20
    },
    neutral: {
      style: 'neutral', label: '中立世家/商会',
      prefixes: ['万宝', '天机', '星辰', '掩月', '千机', '妙音', '极乐', '聚宝', '奇渊', '灵兽', '百巧', '天工', '合欢', '逍遥', '四海'],
      suffixes: { 1: ['楼', '世家', '岛', '坊', '盟'], 2: ['阁', '殿', '宗', '门', '商会'], 3: ['神殿', '天阙', '古族'] },
      loyaltyRange: [45, 85], moralityBias: 0
    },
    sinister: {
      style: 'sinister', label: '诡谲魔道',
      prefixes: ['血煞', '幽冥', '鬼灵', '魔焰', '阴罗', '合欢魔', '白骨', '炼魂', '天煞', '九幽', '万妖', '修罗', '血河', '黄泉', '黑煞'],
      suffixes: { 1: ['门', '教', '堂', '岛', '坞'], 2: ['魔宗', '魔殿', '魔宫', '教', '门'], 3: ['魔渊', '圣教', '幽冥殿'] },
      loyaltyRange: [25, 72], moralityBias: -25
    }
  };

  const SECT_TRAITS = [
    { key: 'sword', traitText: '战力 ×1.15', desc: '攻伐凌厉，同阶斗法冠绝一时。', combatMult: 1.15, cultSpeedMult: 1.0, breakthroughBonus: 0, secretGainMult: 1.0, secretRiskMult: 1.0, salaryMult: 1.0 },
    { key: 'pill', traitText: '修炼速度 +15%，战力 ×0.95', desc: '擅炼灵丹妙药，吐纳修炼如鱼得水。', combatMult: 0.95, cultSpeedMult: 1.15, breakthroughBonus: 0, secretGainMult: 1.0, secretRiskMult: 1.0, salaryMult: 1.0 },
    { key: 'loyal', traitText: '弟子忠诚度极高', desc: '门规森严且重道义，弟子向心力极强。', combatMult: 1.0, cultSpeedMult: 1.0, breakthroughBonus: 0, secretGainMult: 1.0, secretRiskMult: 1.0, salaryMult: 1.0, extraLoyalty: 15 },
    { key: 'fierce', traitText: '战力 ×1.10，自私倾轧', desc: '弱肉强食之风盛行，战力彪悍但易生内斗。', combatMult: 1.10, cultSpeedMult: 1.0, breakthroughBonus: 0, secretGainMult: 1.0, secretRiskMult: 1.0, salaryMult: 1.0, extraLoyalty: -12 },
    { key: 'break', traitText: '冲关破境率 +10%', desc: '兼修秘法调和道基，破境更易寻得契机。', combatMult: 1.0, cultSpeedMult: 1.0, breakthroughBonus: 0.10, secretGainMult: 1.0, secretRiskMult: 1.0, salaryMult: 1.0 },
    { key: 'abyss', traitText: '秘境收益与风险均提高', desc: '险中求富贵，秘境收获丰厚而折损率高。', combatMult: 1.0, cultSpeedMult: 1.0, breakthroughBonus: 0, secretGainMult: 1.7, secretRiskMult: 1.45, salaryMult: 1.0 },
    { key: 'rich', traitText: '门人分红补贴 +35%', desc: '掌控灵脉商路，弟子长老分红补贴更为优厚。', combatMult: 1.0, cultSpeedMult: 1.0, breakthroughBonus: 0, secretGainMult: 1.0, secretRiskMult: 1.0, salaryMult: 1.35 }
  ];

  const SECT_COLORS = [
    '#e0b44c', '#57a6d6', '#e06666', '#6ec98a',
    '#b884eb', '#e88b4f', '#5cc9c0', '#d971a8',
    '#9cc959', '#7795f8', '#e6c86e', '#db7a67',
    '#5fd1a5', '#f09365', '#c5a3ff', '#7bd688'
  ];

  const SECRET_LAYERS = [
    { layer: 0, name: '第一层 · 外围', recText: '推荐炼气 / 筑基', minSafeRealm: 0, durationYears: [1, 2], pojingTier: 'pojing_low', stones: [35, 95], expRange: [45, 95], equipChance: 0.08, equipTiers: [0], pillChance: 0.08, xisuiChance: 0, physiqueChance: 0.25, physiqueGain: 0.02, baseInjuryProb: 0.06, baseDeathProb: 0.0 },
    { layer: 1, name: '第二层 · 内围', recText: '推荐结丹 / 元婴', minSafeRealm: 2, durationYears: [4, 6], pojingTier: 'pojing_mid', stones: [120, 260], expRange: [260, 520], equipChance: 0.12, equipTiers: [0, 1], pillChance: 0.22, xisuiChance: 0, physiqueChance: 0.40, physiqueGain: 0.03, baseInjuryProb: 0.16, baseDeathProb: 0.02 },
    { layer: 2, name: '第三层 · 核心', recText: '推荐化神 / 炼虚', minSafeRealm: 4, durationYears: [12, 18], pojingTier: 'pojing_high', stones: [3000, 8000], expRange: [1500, 3100], equipChance: 0.18, equipTiers: [1, 2], pillChance: 0.15, xisuiChance: 0.005, physiqueChance: 0.60, physiqueGain: 0.05, baseInjuryProb: 0.22, baseDeathProb: 0.05 },
    { layer: 3, name: '第四层 · 禁地', recText: '推荐合体 / 大乘', minSafeRealm: 6, durationYears: [30, 50], pojingTier: 'pojing_supreme', stones: [15000, 35000], expRange: [7500, 14500], equipChance: 0.25, equipTiers: [2, 3], pillChance: 0.25, xisuiChance: 0.01, physiqueChance: 0.80, physiqueGain: 0.08, baseInjuryProb: 0.28, baseDeathProb: 0.10 }
  ];

  // 散修基础游历收入（零底薪，需靠坊市悬赏/探索/炼丹炼器自食其力）
  const ROGUE_INCOME_BY_REALM = [0, 0, 0, 0, 0, 0, 0, 0];

  const PILLS = {
    juling: { id: 'juling', name: '聚灵丹', baseCost: 40, desc: '每小层限服 1 枚（丹毒抗药性），炼气~结丹增 20%、元婴~化神增 12%、炼虚~大乘增 6% 修为（40 × 阶梯系数）。' },
    pojing_low: { id: 'pojing_low', name: '下品破境丹', tierRange: [0, 1], fixedCost: 300, baseCost: 300, desc: '炼气/筑基专用，闭关冲关时自动消耗 1 枚，使破境成功率 +20%（全境固定 300 灵石）。' },
    pojing_mid: { id: 'pojing_mid', name: '中品破境丹', tierRange: [2, 3], fixedCost: 2400, baseCost: 2400, desc: '结丹/元婴专用，闭关冲关时自动消耗 1 枚，使破境成功率 +20%（全境固定 2,400 灵石）。' },
    pojing_high: { id: 'pojing_high', name: '上品破境丹', tierRange: [4, 5], fixedCost: 15000, baseCost: 15000, desc: '化神/炼虚专用，闭关冲关时自动消耗 1 枚，使破境成功率 +20%（全境固定 15,000 灵石）。' },
    pojing_supreme: { id: 'pojing_supreme', name: '极品破境丹', tierRange: [6, 7], fixedCost: 90000, baseCost: 90000, desc: '合体/大乘专用，闭关冲关或渡劫时自动消耗 1 枚，使破境 +20%/飞升 +15%（全境固定 90,000 灵石）。' },
    liaoshang: { id: 'liaoshang', name: '疗伤丹', baseCost: 20, desc: '生肌续脉之灵丹，服用后立刻清零重伤年数，解除战力减半状态（20 × 阶梯系数）。' },
    wenmai: { id: 'wenmai', name: '温脉丹', fixedCost: 1800, baseCost: 1800, desc: '温养受损道基之灵丹，每 5 年可服用 1 枚，仅对元婴及以下（≤元婴）道伤有效（全境固定 1,800 灵石）。' },
    xisui: { id: 'xisui', name: '洗髓灵液 / 补天丹', baseCost: 240000, desc: '天地孕育之逆天奇珍：服用时可二选一——清除 1 层永久道伤，或将灵根提纯一档（伪→真→异→天）。' }
  };

  const CAVE_TIERS = [
    { tier: 1, name: '下品灵脉洞府', mult: 1.20, yearlyBase: 3, desc: '引聚微薄地脉灵气，修炼速度 ×1.20。' },
    { tier: 2, name: '中品地脉洞府', mult: 1.30, yearlyBase: 6, desc: '坐落聚灵阵眼之上，修炼速度 ×1.30。' },
    { tier: 3, name: '上品洞天灵府', mult: 1.40, yearlyBase: 12, desc: '半步洞天福地气象，修炼速度 ×1.40。' }
  ];

  const ITEM_GRADES = [
    { tier: 0, name: '凡品', gradeClass: 'grade-0', safeMinRealm: 0, maxSafeRealm: 1, substituteMaxRealm: 2, affixChance: 0.15, isDynamicPrice: false, gongfaCult: [0.08, 0.16], gongfaCombat: [0.08, 0.15], fabaoCombat: [0.12, 0.20], priceRange: [300, 600] },
    { tier: 1, name: '灵品', gradeClass: 'grade-1', safeMinRealm: 1, maxSafeRealm: 3, substituteMaxRealm: 4, affixChance: 0.45, isDynamicPrice: false, gongfaCult: [0.18, 0.26], gongfaCombat: [0.16, 0.24], fabaoCombat: [0.22, 0.32], priceRange: [2000, 4000] },
    { tier: 2, name: '宝品', gradeClass: 'grade-2', safeMinRealm: 3, maxSafeRealm: 5, substituteMaxRealm: 5, affixChance: 0.80, isDynamicPrice: false, gongfaCult: [0.28, 0.36], gongfaCombat: [0.25, 0.32], fabaoCombat: [0.34, 0.44], priceRange: [10000, 20000] },
    { tier: 3, name: '玄品', gradeClass: 'grade-3', safeMinRealm: 5, maxSafeRealm: 6, substituteMaxRealm: 6, affixChance: 1.00, isDynamicPrice: false, gongfaCult: [0.38, 0.46], gongfaCombat: [0.34, 0.42], fabaoCombat: [0.46, 0.56], priceRange: [40000, 80000] },
    { tier: 4, name: '仙品', gradeClass: 'grade-4', safeMinRealm: 6, maxSafeRealm: 7, substituteMaxRealm: 7, affixChance: 1.00, isDynamicPrice: true, gongfaCult: [0.50, 0.62], gongfaCombat: [0.44, 0.54], fabaoCombat: [0.60, 0.74], priceRange: [180000, 260000] }
  ];

  const FABAO_AFFIXES = [
    { id: 'crit_double', name: '底牌暴击率翻倍', desc: '触发底牌/顿悟（×1.8）概率由 10% 翻倍至 20%' },
    { id: 'substitute', name: '替身符', desc: '战败必死时损毁此宝代死脱身（凡限结丹、灵限化神、宝限炼虚、玄限合体、仙全境有效）' },
    { id: 'lifesteal', name: '嗜血', desc: '战斗获胜后减少 2 年重伤年数' },
    { id: 'escape_boost', name: '遁速', desc: '战败面临绝杀时逃跑成功率 +50%' }
  ];

  const GONGFA_NAMES = {
    0: ['《长春功》', '《基础吐纳诀》', '《烈火掌诀》', '《青木诀》', '《玄铁锻体诀》'],
    1: ['《青元剑诀》', '《三转重元功》', '《紫霄炼气录》', '《九幽玄煞典》', '《大衍星辰诀》'],
    2: ['《碧海潮生经》', '《九焰焚天诀》', '《星河剑典》', '《玄冥镇狱功》', '《万象归元诀》'],
    3: ['《天星炼虚典》', '《太乙金光录》', '《幽冥血神经》', '《紫微破军诀》', '《八荒苍穹经》'],
    4: ['《梵圣真魔功》', '《大庚剑阵》', '《太虚混元道典》', '《九霄神雷真经》', '《涅槃不灭经》']
  };

  const FABAO_NAMES = {
    0: ['青钢剑', '铁木盾', '玄铁尺', '聚风幡', '火鸦符印'],
    1: ['青竹蜂云剑', '玄天斩灵镜', '紫金八卦盘', '九曲血魂幡', '碧玉玲珑塔'],
    2: ['紫霜寒月轮', '七星龙渊剑', '玄冥重水钵', '炽阳金乌印', '青莲护心钟'],
    3: ['太乙分光刺', '混天玄火鉴', '镇狱神碑印', '星辰万里图', '九霄惊雷戟'],
    4: ['虚天鼎', '平天尺', '混元金斗', '诛仙古剑', '太极阴阳图']
  };

  // 分层野外游历奇遇（显式声明 minRealm/maxRealm 与 alignment/moralityDelta）
  const ADVENTURES = [
    // === 低阶市井/底层事件 (炼气~结丹: 0..2) ===
    { id: 'adv_injured_elder', minRealm: 0, maxRealm: 2, title: '荒庙夜逢 · 垂危高修', desc: '你在{region}荒山古庙避雨时，见一名胸口染血的{sect}修士靠墙打坐，身畔法宝灵光忽明忽暗。', choices: [{ label: '趁其重伤未愈，果断出手夺宝', costMult: 0, alignment: 'evil', moralityDelta: -20 }, { label: '取出灵石赠予丹药，助其稳住伤势', costMult: 60, alignment: 'good', moralityDelta: 15 }, { label: '收敛气息，装作未见悄悄退走', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_stall_fragment', minRealm: 0, maxRealm: 2, title: '夜市地摊 · 暗金残片', desc: '在{region}集市角落闲逛时，一名佝偻老者正低声兜售一块据称从{dead}遗物中捡来的暗金残片。', choices: [{ label: '按摊主开价买下残片细细参悟', costMult: 90, alignment: 'neutral', moralityDelta: 0 }, { label: '试探性还价买走一旁的旧玉简', costMult: 35, alignment: 'neutral', moralityDelta: 0 }, { label: '摇头一笑，迈步离开摊位', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_rogue_ambush', minRealm: 0, maxRealm: 2, title: '林间厮杀 · 劫修伏击', desc: '{region}密林深处传来法器碰撞声，几名蒙面劫修正在围攻一名狼狈逃窜的散修。', choices: [{ label: '仗剑现身，出手援救受困散修', costMult: 0, alignment: 'good', moralityDelta: 16 }, { label: '隐匿树梢，待其两败俱伤后伺机截杀洗劫', costMult: 0, alignment: 'evil', moralityDelta: -16 }, { label: '不沾因果，绕道远遁', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_sect_courier', minRealm: 0, maxRealm: 2, title: '官道截遇 · 押运灵车', desc: '途经{region}山道时，一支挂着{sect}徽记的灵兽押运车队因山石崩塌受阻，护卫寥寥数人。', choices: [{ label: '主动搭手清理落石，护送车队一程', costMult: 0, alignment: 'good', moralityDelta: 14 }, { label: '见财起意，趁乱截杀夺下灵车箱笼', costMult: 0, alignment: 'evil', moralityDelta: -22 }, { label: '冷眼旁观，自顾赶路', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_wandering_alchemist', minRealm: 0, maxRealm: 2, title: '破亭避风 · 落魄丹师', desc: '你在{region}路旁凉亭遇一衣衫褴褛的丹师，其称曾受{dead}所累而炉毁人伤，愿出售随身试炼灵丹。', choices: [{ label: '出资买下一瓶丹师新炼的奇异灵丹', costMult: 75, alignment: 'neutral', moralityDelta: 0 }, { label: '与其交流火候丹道，讨教一二', costMult: 0, alignment: 'good', moralityDelta: 10 }, { label: '婉拒离开，以免药性不明', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_cursed_mirror', minRealm: 0, maxRealm: 2, title: '古井捞月 · 残缺铜镜', desc: '{region}荒村枯井中忽放幽光，捞起一面背面刻满晦涩符文的青铜古镜，镜面似能映照前尘。', choices: [{ label: '滴入精血认主，强行催动铜镜探查', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '用符箓封印后带至坊市变卖', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '觉得不祥，重新投入枯井封土', costMult: 0, alignment: 'good', moralityDelta: 10 }] },
    { id: 'adv_spirit_fruit', minRealm: 0, maxRealm: 2, title: '绝崖朱果 · 异香扑鼻', desc: '{region}悬崖峭壁上长着一株通体赤红的灵果树，三枚无主朱果正欲熟透，四周却隐约有毒雾盘桓。', choices: [{ label: '屏息直扑摘果吞服，炼化药力淬体', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '用剑气远程斩落一枚，落袋为安', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '忌惮毒雾护果凶物，放弃采摘', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_sword_duel_aftermath', minRealm: 0, maxRealm: 2, title: '残垣断壁 · 斗法余波', desc: '路过{region}废墟时，地面尚留着两名强者拼杀后的焦痕，其中一人正是{sect}门徒遗落的长剑。', choices: [{ label: '顺手搜刮遗物并抢走残剑', costMult: 0, alignment: 'evil', moralityDelta: -15 }, { label: '仔细探查剑痕余韵，揣摩斗法招式', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '收敛尸骨并把长剑送回附近驿站', costMult: 0, alignment: 'good', moralityDelta: 14 }] },

    // === 中阶事件 (结丹~炼虚: 2..5) ===
    { id: 'adv_ancient_cave', minRealm: 2, maxRealm: 5, title: '峭壁藤后 · 古修遗府', desc: '行至{region}幽崖处，藤蔓后竟露出一座布满斑驳雷纹禁制的上古洞府，石门半掩。', choices: [{ label: '祭出灵力强行破开禁制闯入内室', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '仅在洞口外围谨慎查探一番', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '记下方位留待他日，转身离去', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_spirit_spring', minRealm: 2, maxRealm: 5, title: '地脉异动 · 喷涌灵泉', desc: '{region}深谷地脉微震，一处石缝忽地喷出乳白色无主灵泉，天地灵气顿时浓郁数倍！', choices: [{ label: '盘膝张口鲸吞泉中精气，借机冲关吐纳', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '取玉瓶迅速捞取泉眼凝结的灵石晶块', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '引灵泉缓缓洗刷经脉肉身', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_sword_stele', minRealm: 2, maxRealm: 5, title: '孤峰残碑 · 前贤剑痕', desc: '{region}荒峰之巅矗立一通无名石碑，其上一道剑痕历千年而不散，隐隐呼应神识。', choices: [{ label: '放开神识，全力参悟剑痕中残存道韵', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '站在十丈外静心观摩剑意轮廓', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '朝石碑拱手一礼后转身下山', costMult: 0, alignment: 'good', moralityDelta: 10 }] },
    { id: 'adv_black_auction', minRealm: 2, maxRealm: 5, title: '暗巷秘会 · 残卷竞拍', desc: '你偶入{region}一处隐秘地下易物会，台上正在暗拍一卷传闻出自{sect}密库的古修残卷。', choices: [{ label: '一掷灵石参与竞拍，将残卷收入囊中', costMult: 160, alignment: 'neutral', moralityDelta: 0 }, { label: '记下拍得者背影，散会后暗中尾随劫杀', costMult: 0, alignment: 'evil', moralityDelta: -20 }, { label: '静观其变，不做显露悄然退场', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_immortal_remains', minRealm: 2, maxRealm: 5, title: '幽谷石台 · 坐化遗蜕', desc: '踏入{region}一处无人冰窟，只见石台端坐着一具不知坐化多少年的修士遗骨，指骨套着一枚古戒。', choices: [{ label: '恭敬三拜，寻净土助前辈遗蜕安葬', costMult: 0, alignment: 'good', moralityDelta: 16 }, { label: '破骨强摘储物古戒据为己有', costMult: 0, alignment: 'evil', moralityDelta: -15 }, { label: '默念往生咒，原路退出冰窟', costMult: 0, alignment: 'good', moralityDelta: 10 }] },
    { id: 'adv_thunder_tree', minRealm: 2, maxRealm: 5, title: '雷击枯木 · 蕴雷灵心', desc: '暴雨倾盆之际，{region}荒原上一株千年无主古槐被天雷劈开，树心露出一截闪烁紫芒的雷击木。', choices: [{ label: '冒着余雷未消，伸手抢取雷击木心', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '等待雷云彻底散去后再行采摘外皮', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '忌惮天威莫测，迅速远离此地', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_demon_altar', minRealm: 2, maxRealm: 5, title: '沼泽深处 · 血祭残坛', desc: '{region}毒瘴之中藏着一座诡异石坛，坛心供奉着一颗以生魂炼制的血丹与半卷魔功。', choices: [{ label: '强行吞噬血祭内丹并带走半卷邪术', costMult: 0, alignment: 'evil', moralityDelta: -25 }, { label: '挥剑击碎血坛，毁去这害人之物超度残魂', costMult: 0, alignment: 'good', moralityDelta: 18 }, { label: '掩鼻绕行，不碰邪祟', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_illusion_array', minRealm: 2, maxRealm: 5, title: '迷雾古阵 · 幻境试心', desc: '行路之间脚下灵纹骤亮，你误入{region}一处上古留存的问心幻阵，眼前浮现心中执念幻象。', choices: [{ label: '咬破舌尖强提法力，一剑斩破幻境', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '闭目守心，顺应幻象推演寻找生门', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_beast_den', minRealm: 2, maxRealm: 5, title: '深涧妖穴 · 沉睡异兽', desc: '{region}寒涧旁有处妖气浓郁的石洞，洞内高阶妖兽似正值蜕皮虚弱期，巢畔堆着不少闪亮灵矿。', choices: [{ label: '趁妖兽沉眠潜入，偷取灵矿与妖卵', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '悄悄在洞外捡拾几块散落灵石即退', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '不冒奇险，悄无声息退去', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_star_meteor', minRealm: 2, maxRealm: 5, title: '天外陨铁 · 星辉坠落', desc: '夜半忽见一颗流火坠落{region}荒丘，砸出丈许焦坑，坑底卧着一块通体滚烫的无主星辰陨铁。', choices: [{ label: '催动灵力强行炼化陨铁中蕴含的星煞精气', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '将其收入储物袋，待日后炼器或转卖', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '观望片刻，恐引来他人争抢而离去', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_tea_hermit', minRealm: 2, maxRealm: 5, title: '竹林茶舍 · 隐世怪客', desc: '{region}深山竹海里竟有一座清雅茶棚，白发老者独自煮茶，茶香竟能令灵台瞬间清明。', choices: [{ label: '奉上薄礼求饮一盏悟道灵茶', costMult: 45, alignment: 'neutral', moralityDelta: 0 }, { label: '恭敬行晚辈礼，与老者坐而论道', costMult: 0, alignment: 'good', moralityDelta: 12 }, { label: '不敢打扰高人清修，稽首退去', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_ancient_script_wall', minRealm: 2, maxRealm: 5, title: '石壁天书 · 残缺篆文', desc: '于{region}瀑布后的水帘洞内，你发现岩壁刻有密密麻麻的银蝌文功法总纲，已有大半风化。', choices: [{ label: '耗费心血强记全部篆文并当场推演', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '仅临摹清晰可见的数句行气法门', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '只作奇观一赏，随即涉水离开', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_dao_gathering', minRealm: 3, maxRealm: 6, title: '太古仙台 · 高阶论道会', desc: '{region}云海仙台上正举办秘传论道雅集，数位隐世前辈与散修大能端坐其中，吐纳间道韵自生。', choices: [{ label: '登台切磋印证道法，交流瓶颈心得', costMult: 0, alignment: 'good', moralityDelta: 10 }, { label: '奉上灵石换取古修手札与净脉奇药', costMult: 180, alignment: 'neutral', moralityDelta: 0 }, { label: '拱手致意，旁听片刻悄然离席', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },

    // === 高阶专属事件 (炼虚~大乘: 5..7) ===
    { id: 'adv_void_rift', minRealm: 5, maxRealm: 7, title: '域外空间裂缝 · 界域震荡', desc: '{region}九天之上空间骤然撕裂，露出一道流淌着星海乱流的域外裂缝，似有界外至宝气息溢出。', choices: [{ label: '以神念强行探入裂缝抓取界外奇珍', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '布下空间封锁法阵，联手护持此域稳固', costMult: 220, alignment: 'good', moralityDelta: 15 }, { label: '冷眼观望空间余波，转身避锋', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_true_spirit_remains', minRealm: 5, maxRealm: 7, title: '真灵遗蜕 · 远古神禽羽印', desc: '你在{region}极渊处发现一具散发万丈瑞彩的远古真灵遗蜕，其本源真血仍未完全干涸。', choices: [{ label: '炼化真灵遗蜕中残存的本源精血淬炼道躯', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '收取遗蜕羽印封存以炼本命仙宝', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '朝真灵先祖骸骨一拜，不惊扰其神韵', costMult: 0, alignment: 'good', moralityDelta: 14 }] },
    { id: 'adv_upper_realm_treasure', minRealm: 5, maxRealm: 7, title: '上界残宝降世 · 仙光冲霄', desc: '天穹裂开一道金缝，半截断裂的仙家秘宝裹挟天雷余威坠落{region}荒野，引动方圆千里灵气共鸣。', choices: [{ label: '冒着天雷反噬强行镇压摄取残宝本源', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '花费海量灵石祭出镇压灵符缓缓剥离仙纹', costMult: 260, alignment: 'neutral', moralityDelta: 0 }, { label: '谨防众大能觊觎引祸，果断退走', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'adv_dao_law_tide', minRealm: 5, maxRealm: 7, title: '大道法则潮汐 · 天地显化', desc: '{region}虚空忽现七彩道纹织网，大道法则如潮汐般拍打天地，此乃千载难逢的法则洗礼之兆。', choices: [{ label: '敞开元神直面法则潮汐，印证飞升之道', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '截取外围一丝柔和法则道韵稳固境界', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '强行掠夺周边修士聚拢而来的灵机据为己有', costMult: 0, alignment: 'evil', moralityDelta: -22 }] },
    { id: 'adv_ancient_sage_vault', minRealm: 5, maxRealm: 7, title: '古圣秘藏 · 尘封仙庭一角', desc: '你以大法力撕开{region}一处隐秘褶皱，竟是一座上古圣贤遗留的藏经偏殿，殿内仙雾缥缈。', choices: [{ label: '强破殿门护法神像，尽取圣贤遗宝', costMult: 0, alignment: 'evil', moralityDelta: -16 }, { label: '以灵石重塑聚灵香火，依古礼借阅玉简', costMult: 200, alignment: 'good', moralityDelta: 16 }, { label: '恭敬退去，不扰上古先贤清静', costMult: 0, alignment: 'good', moralityDelta: 10 }] },
    { id: 'adv_cross_realm_demon', minRealm: 5, maxRealm: 7, title: '跨界魔尊投影 · 域外蛊惑', desc: '冥冥中一尊域外圣祖级魔尊将投影落至{region}虚空，以无上魔功与逆天道果相诱，欲换此界本源气运。', choices: [{ label: '与之达成暗契，以自身善念换取魔尊秘宝与煞威', costMult: 0, alignment: 'evil', moralityDelta: -25 }, { label: '祭出全部本命神通正气斩灭跨界魔影！', costMult: 0, alignment: 'good', moralityDelta: 18 }, { label: '封绝六识灵台守一，待投影消散', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] }
  ];

  // 闭关专属事件池（仅 activityMode === 'seclusion' 以 1.2%/年 低概率触发）
  const SECLUSION_EVENTS = [
    { id: 'sec_inner_demon', title: '闭关异变 · 心魔滋生', desc: '多年枯坐行功之际，过往杀伐与执念化作心魔暗影悄然侵蚀紫府识海！', choices: [{ label: '紧守道心，以莫大毅力强行炼化心魔', costMult: 0, alignment: 'good', moralityDelta: 10 }, { label: '顺从魔念肆虐，借煞气强推法力暴涨', costMult: 0, alignment: 'evil', moralityDelta: -18 }, { label: '暂散行功，服食灵石定神散念平息', costMult: 60, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'sec_qi_deviation', title: '闭关险兆 · 行气岔脉', desc: '灵气运转至十二重楼关卡时忽生滞涩，若强行冲过恐有走火入魔之虞！', choices: [{ label: '孤注一掷逆转周天，强行打通瘀滞灵窍', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '立刻收功稳妥导气归元，宁可慢行三分', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'sec_vein_epiphany', title: '洞府异动 · 灵脉顿悟', desc: '你所处之地地脉灵气忽然潮汐共振，经脉内灵力如百川归海般蠢蠢欲动！', choices: [{ label: '放开气海贪婪鲸吞方圆灵机冲击修为', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '细细体悟周遭天地法则律动，稳固道基', costMult: 0, alignment: 'good', moralityDelta: 8 }] },
    { id: 'sec_cave_anomaly', title: '闭关惊扰 · 洞府外异象', desc: '洞府禁制外忽然天降灵雨、百兽徘徊，似有散逸的灵物精魄被引动聚拢。', choices: [{ label: '分神御宝掠出洞外收取散逸灵物', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '心无旁骛，闭目继续沉浸大道修行', costMult: 0, alignment: 'neutral', moralityDelta: 0 }] },
    { id: 'sec_meridian_resonance', title: '枯坐悟道 · 周天灵窍贯通', desc: '百日吐纳如一日，丹田真元在静极生慧中自发循奇经八脉奔涌，隐见破境之门。', choices: [{ label: '乘胜追击引导真元连贯数处隐脉淬体', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '归元守静，将感悟沉淀为破境积淀', costMult: 0, alignment: 'good', moralityDelta: 8 }] },
    { id: 'sec_soul_tempering', title: '元神寂照 · 往昔自省', desc: '灵台一片空明澄澈，过往修行所得斗法招式与功法破绽如掌纹般清晰浮现。', choices: [{ label: '反覆推演功法与杀招破绽，凝练实战感悟', costMult: 0, alignment: 'neutral', moralityDelta: 0 }, { label: '以灵石焚香静心，涤荡道伤浊气', costMult: 80, alignment: 'good', moralityDelta: 10 }] }
  ];

  const ELEMENTS = ['金', '木', '水', '火', '土', '风', '雷', '冰', '光', '暗'];

  const ELEMENT_COLORS = {
    '金': '#f2d06b', '木': '#6ec98a', '水': '#57a6d6', '火': '#e06666', '土': '#d98a3c',
    '风': '#84ebe2', '雷': '#cba8ff', '冰': '#8ad2fa', '光': '#fff3c4', '暗': '#b884eb'
  };

  const HALL_DEFS = [
    { key: 'xuncha', name: '巡查堂', desc: '整饬门风巡防山门，降低灭门战中低忠诚弟子叛逃率（最高减免 60%）并防范外敌渗透。' },
    { key: 'zhubao', name: '贮宝堂', desc: '统筹灵脉与坊市商路，按等级×人力占比直接提升宗门灵石净产出（最高 +45%）。' },
    { key: 'waiwu', name: '外务堂', desc: '广结外缘拓展声望，提高任务堂刷出高阶/越阶委托及新晋弟子高灵根苗子的概率。' },
    { key: 'yanwu', name: '演武堂', desc: '演武论道磨砺实战，提升全宗门人修炼速度（最高 +25%）与大比/传道历练感悟。' }
  ];

  const MAX_LOGS = 300;
  const MAX_CHRONICLES = 150;
  const MAX_BIO = 12;
  const SECT_HARD_CAP = 48;
  const BASE_SECT_CAP = 22;
  const INIT_ROGUE_COUNT = 110;
  const ROGUE_TARGET_POP = 240;
  const TELEPORT_COST = 3000;
  const TELEPORT_COST_BY_TIER = { 1: 3000, 2: 10000, 3: 30000 };
  const MERCHANT_BOAT_COST_BY_TIER = { 1: 600, 2: 1500, 3: 2500 };
  const FOUND_SECT_COST = 15000;
  const SAVE_KEY = 'xiuxian_sandbox_v6_autosave';
  const MANUAL_SAVE_PREFIX = 'xiuxian_sandbox_v6_slot_';
  const HALL_OF_FAME_KEY = 'xiuxian_hall_of_fame';

  return {
    SUB_STAGES, REALMS, SPIRIT_ROOTS, SURNAMES, GIVEN_NAMES,
    MALE_NAME_FIRST, MALE_NAME_SECOND, FEMALE_NAME_FIRST, FEMALE_NAME_SECOND, FEMALE_CHAR_HINTS,
    TITLE_EPIGRAMS, REGION_LEXICON, SECT_LEXICON, SECT_TRAITS, SECT_COLORS, SECRET_LAYERS,
    ROGUE_INCOME_BY_REALM, PILLS, CAVE_TIERS, ITEM_GRADES, FABAO_AFFIXES,
    GONGFA_NAMES, FABAO_NAMES, ADVENTURES, SECLUSION_EVENTS, ELEMENTS, ELEMENT_COLORS, HALL_DEFS,
    MAX_LOGS, MAX_CHRONICLES, MAX_BIO, SECT_HARD_CAP, BASE_SECT_CAP, INIT_ROGUE_COUNT, ROGUE_TARGET_POP,
    TELEPORT_COST, TELEPORT_COST_BY_TIER, MERCHANT_BOAT_COST_BY_TIER, FOUND_SECT_COST, SAVE_KEY, MANUAL_SAVE_PREFIX, HALL_OF_FAME_KEY
  };
})();
