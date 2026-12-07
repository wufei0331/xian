/**
 * =========================================================================
 * 宗门四堂、宝库法阵、排位外交与三段式任务堂 (js/engine/sect.js)
 * =========================================================================
 */
(function (GE) {
  const ctx = GE._ctx;
  const fn = GE._fn;

  function defaultSectVault(tier = 1, initStock = false) {
    const vault = {
      pills: { pojing_low: 0, pojing_mid: 0, pojing_high: 0, pojing_supreme: 0, wenmai: 0, xisui: 0 },
      items: []
    };
    if (initStock) {
      if (tier === 1) {
        vault.pills.pojing_low = 2;
        vault.pills.wenmai = 1;
        vault.items.push(GE.createGongfa(0), GE.createFabao(0));
      } else if (tier === 2) {
        vault.pills.pojing_low = 2;
        vault.pills.pojing_mid = 2;
        vault.pills.wenmai = 1;
        vault.items.push(GE.createGongfa(1), GE.createFabao(1));
      } else {
        vault.pills.pojing_low = 2;
        vault.pills.pojing_mid = 2;
        vault.pills.pojing_high = 2;
        vault.pills.pojing_supreme = 1;
        vault.pills.wenmai = 1;
        vault.items.push(GE.createGongfa(2), GE.createFabao(2));
      }
    }
    return vault;
  }

  function ensureSectVault(sect) {
    if (!sect.vault || !sect.vault.pills) {
      sect.vault = defaultSectVault(sect.tier || 1, false);
    }
    const vp = sect.vault.pills;
    const allowedPills = ['pojing_low', 'pojing_mid', 'pojing_high', 'pojing_supreme', 'wenmai', 'xisui'];
    for (const k of allowedPills) {
      if (vp[k] === undefined) vp[k] = 0;
    }
    delete vp.juling;
    delete vp.liaoshang;
    if (!Array.isArray(sect.vault.items)) sect.vault.items = [];
    return sect.vault;
  }

  function defaultRecruitPolicy(tier = 1) {
    if (tier === 3) return { minRealm: 2, minRootTier: 'yi' };
    if (tier === 2) return { minRealm: 1, minRootTier: 'zhen' };
    return { minRealm: 0, minRootTier: 'wei' };
  }

  function getSectContribUnitPrice() {
    return 50;
  }

  function getTop3SectAvgTreasury() {
    if (!ctx.state || !Array.isArray(ctx.state.sects)) return 0;
    const alive = ctx.state.sects.filter(s => s && s.alive).sort((a, b) => (b.treasury || 0) - (a.treasury || 0));
    if (alive.length === 0) return 0;
    const top = alive.slice(0, 3);
    const sum = top.reduce((acc, s) => acc + (s.treasury || 0), 0);
    return sum / top.length;
  }

  function getXianItemDynamicPrice() {
    return Math.max(180000, Math.round(0.25 * getTop3SectAvgTreasury()));
  }

  function getXisuiDynamicPrice() {
    return Math.max(240000, Math.round(0.60 * getTop3SectAvgTreasury()));
  }

  function getSectVaultPillCap(sect) {
    if (!sect) return 9;
    const h = ensureSectHalls(sect.halls);
    return 5 + (sect.tier || 1) * 4 + (h.zhubao ? h.zhubao.level : 1) * 2;
  }

  function getPillMarketPriceForVault(pillKey, refRealm = 0) {
    const pill = GameConfig.PILLS[pillKey];
    if (!pill) return 0;
    if (pillKey === 'xisui') return getXisuiDynamicPrice();
    if (pillKey === 'wenmai') return 1800;
    if (pill.fixedCost) return pill.fixedCost;
    const effRealm = pill.tierRange ? Math.max(refRealm, pill.tierRange[0]) : refRealm;
    return Math.round(pill.baseCost * GameConfig.REALMS[effRealm].priceMult);
  }

  function getSectExchangeCost(sect, kind, keyOrItem) {
    if (!sect) return 9999;
    const unitPrice = getSectContribUnitPrice();
    if (kind === 'pill') {
      const mPrice = getPillMarketPriceForVault(keyOrItem, 0);
      return Math.max(5, Math.round(mPrice * 0.85 / unitPrice));
    }
    const gMeta = keyOrItem && GameConfig.ITEM_GRADES[keyOrItem.tier || 0];
    const price = (gMeta && gMeta.isDynamicPrice)
      ? getXianItemDynamicPrice()
      : ((keyOrItem && keyOrItem.price) ? keyOrItem.price : 350);
    return Math.max(5, Math.round(price * 0.85 / unitPrice));
  }

  function leaderRestockSectVault(pillKey, count = 1) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门可动用宗门底蕴采购补库！' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    if (pillKey === 'xisui') {
      return { ok: false, msg: '【洗髓灵液 / 补天丹】乃天地孕育之逆天奇珍，严禁以灵石凭空采买！' };
    }
    const allowed = ['pojing_low', 'pojing_mid', 'pojing_high', 'pojing_supreme', 'wenmai'];
    if (!allowed.includes(pillKey)) return { ok: false, msg: '该丹药为坊市常供浮动品，不在宗门固定丹库之列。' };
    const v = ensureSectVault(sect);
    const cap = getSectVaultPillCap(sect);
    const cur = v.pills[pillKey] || 0;
    const reqCount = Math.max(1, Math.floor(Number(count) || 1));
    const actualCount = Math.min(reqCount, cap - cur);
    if (actualCount <= 0) {
      return { ok: false, msg: `【${GameConfig.PILLS[pillKey].name}】库存已满（${cur} / ${cap}），请先升级贮宝堂或宗门阶位扩容！` };
    }
    const unitPrice = getPillMarketPriceForVault(pillKey, 0);
    const totalCost = unitPrice * actualCount;
    if (sect.treasury < totalCost) {
      return { ok: false, msg: `宗门底蕴不足（采买 ${actualCount} 枚需 ${GameUtils.formatNumber(totalCost)} 灵石，当前 ${GameUtils.formatNumber(sect.treasury)}）！` };
    }
    sect.treasury -= totalCost;
    v.pills[pillKey] = cur + actualCount;
    GE.addLog(ctx.state.year, 'sect', `【宝库补货】${sect.name}掌门${p.name}耗费 ${GameUtils.formatNumber(totalCost)} 底蕴，采购【${GameConfig.PILLS[pillKey].name}】×${actualCount} 入库（现存 ${v.pills[pillKey]}/${cap}）。`);
    GE.saveToStorage();
    return { ok: true, msg: `成功动用 <b>${GameUtils.formatNumber(totalCost)} 底蕴</b>采买 <b>${GameConfig.PILLS[pillKey].name} ×${actualCount}</b> 入库（现存 ${v.pills[pillKey]} / ${cap}）！` };
  }

  function injectPersonalStonesToSect(amount) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门可将私库灵石注资入宗门国库！' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    const amt = Math.floor(Number(amount) || 0);
    if (amt <= 0) return { ok: false, msg: '注资灵石数额须大于 0！' };
    if (p.spiritStones < amt) {
      return { ok: false, msg: `随身灵石不足（欲注资 ${GameUtils.formatNumber(amt)}，当前仅 ${GameUtils.formatNumber(p.spiritStones)}）！` };
    }
    p.spiritStones -= amt;
    sect.treasury = Math.min(50000000, sect.treasury + amt);
    GE.addLog(ctx.state.year, 'sect', `【掌门注资】${sect.name}掌门${p.name}自掏腰包将 ${GameUtils.formatNumber(amt)} 灵石直接充入宗门国库！`);
    GE.saveToStorage();
    return { ok: true, msg: `已将个人灵石 <b>${GameUtils.formatNumber(amt)} 枚</b>无偿注资进入【${sect.name}】国库（现国库 ${GameUtils.formatNumber(sect.treasury)}）！` };
  }

  function toggleSectAutoRestock() {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门可调整宝库自动采购开关！' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    sect.autoRestockVault = !Boolean(sect.autoRestockVault);
    GE.saveToStorage();
    return {
      ok: true,
      enabled: sect.autoRestockVault,
      msg: sect.autoRestockVault
        ? '已开启【贮宝堂自动采购】：每年净盈余高于安全线时自动按需补丹购宝。'
        : '已关闭【贮宝堂自动采购】：国库盈余将完整留存用于升阶圣地与修筑大阵（推荐）。'
    };
  }

  function setSectRecruitPolicy(sectId, policy) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.sectId !== sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门可调整招新门槛！' };
    }
    const sect = getSect(sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    const validRoots = ['wei', 'zhen', 'yi', 'tian'];
    const minRealm = GameUtils.clamp(Number(policy.minRealm || 0), 0, 5);
    const minRootTier = validRoots.includes(policy.minRootTier) ? policy.minRootTier : 'wei';
    sect.recruitPolicy = { minRealm, minRootTier };
    GE.saveToStorage();
    return { ok: true, msg: `已更新【${sect.name}】招新门槛！` };
  }

  function isVassalOrSuzerain(sectAId, sectBId) {
    if (!sectAId || !sectBId || sectAId === sectBId) return false;
    const a = getSect(sectAId);
    const b = getSect(sectBId);
    if (!a || !b) return false;
    return a.suzerainId === b.id || b.suzerainId === a.id;
  }

  function getMilitaryAccessExpiry(movingSectId, blockerSectId) {
    if (!ctx.state || !ctx.state.militaryAccess || !movingSectId || !blockerSectId) return 0;
    return ctx.state.militaryAccess[`${movingSectId}__${blockerSectId}`] || 0;
  }

  function buyMilitaryAccess(blockerSectId) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || (p.role !== '掌门' && p.role !== '长老' && p.role !== '太上长老')) {
      return { ok: false, msg: '需身为宗门高层方可购买军事通行权！' };
    }
    const mySect = getSect(p.sectId);
    const blocker = getSect(blockerSectId);
    if (!mySect || !blocker || !blocker.alive) return { ok: false, msg: '目标宗门不存在。' };
    if (mySect.id === blocker.id) return { ok: false, msg: '无需向本宗购买通行权。' };
    if (getSectRelation(mySect.id, blocker.id) === '血仇' || blocker.affinity < -30) {
      return { ok: false, msg: `【${blocker.name}】与本宗势同水火，断然拒绝借道通行！` };
    }
    const cost = 250 * blocker.tier;
    if (mySect.treasury < cost) return { ok: false, msg: `宗门底蕴不足 ${cost} 灵石！` };
    if (!ctx.state.militaryAccess) ctx.state.militaryAccess = {};
    mySect.treasury -= cost;
    ctx.state.militaryAccess[`${mySect.id}__${blocker.id}`] = ctx.state.year + 5;
    GE.addLog(ctx.state.year, 'sect', `【假途借道】${mySect.name}向${blocker.name}缴纳 ${cost} 底蕴，购得 5 年军事通行权（至第 ${ctx.state.year + 5} 年）！`);
    GE.saveToStorage();
    return { ok: true, msg: `耗费 <b>${cost} 底蕴</b>，获【${blocker.name}】5 年军事通行权（至第 ${ctx.state.year + 5} 年）！` };
  }

  // ================= 空间哈希索引（O(N) 性能核心） =================
  function sectPairKey(a, b) { return a < b ? `${a}__${b}` : `${b}__${a}`; }
  function getSectRelation(a, b) { return (!a || !b || a === b) ? '同宗' : (ctx.state.sectRelations[sectPairKey(a, b)] || '中立'); }
  function setSectRelation(a, b, rel) { if (a && b && a !== b) ctx.state.sectRelations[sectPairKey(a, b)] = rel; }
  function getSect(sectId) { return ctx.state.sects.find(s => s.id === sectId) || null; }

  function getSectOwnedTiles(sectId) {
    const owned = [];
    for (const r of ctx.state.regionConfigs) {
      ctx.state.regions[r.id].forEach((t, idx) => {
        if (t.owner === sectId) owned.push({ regionId: r.id, tileIndex: idx, tile: t });
      });
    }
    return owned;
  }

  function rollVeinGrade() {
    const r = Math.random();
    if (r < 0.50) return { grade: 'low', gradeLabel: '下品灵脉', mult: 0.8 };
    if (r < 0.85) return { grade: 'mid', gradeLabel: '中品灵脉', mult: 1.0 };
    return { grade: 'high', gradeLabel: '上品灵脉', mult: 1.5 };
  }

  function defaultSectHalls() {
    return {
      xuncha: { level: 1, ratio: 25 },
      zhubao: { level: 1, ratio: 25 },
      waiwu: { level: 1, ratio: 25 },
      yanwu: { level: 1, ratio: 25 }
    };
  }

  function ensureSectHalls(sectOrHalls) {
    if (sectOrHalls && typeof sectOrHalls === 'object' && ('treasury' in sectOrHalls || 'homeTileIndex' in sectOrHalls)) {
      sectOrHalls.halls = ensureSectHalls(sectOrHalls.halls);
      return sectOrHalls.halls;
    }
    const halls = sectOrHalls;
    const def = defaultSectHalls();
    if (!halls || typeof halls !== 'object') return def;
    const keys = ['xuncha', 'zhubao', 'waiwu', 'yanwu'];
    const out = {};
    let totalRatio = 0;
    for (const k of keys) {
      const h = halls[k] || {};
      const level = GameUtils.clamp(Math.round(h.level || 1), 1, 5);
      const ratio = Math.max(0, Math.round(h.ratio !== undefined ? h.ratio : 25));
      out[k] = { level, ratio };
      totalRatio += ratio;
    }
    if (totalRatio !== 100) {
      const diff = 100 - totalRatio;
      out.xuncha.ratio = Math.max(0, out.xuncha.ratio + diff);
      const sum = keys.reduce((a, k) => a + out[k].ratio, 0);
      if (sum !== 100) {
        keys.forEach((k) => { out[k].ratio = 25; });
      }
    }
    return out;
  }

  function getSectHallBonuses(sect) {
    if (!sect) return { xunchaReduce: 0, zhubaoYieldBonus: 0, waiwuTaskBonus: 0, yanwuCultBonus: 0, yanwuInsightBonus: 0 };
    const h = ensureSectHalls(sect.halls);
    sect.halls = h;
    const xunchaReduce = Math.min(0.60, h.xuncha.level * (h.xuncha.ratio / 100) * 0.27);
    const zhubaoYieldBonus = Math.min(0.45, h.zhubao.level * (h.zhubao.ratio / 100) * 0.20);
    const waiwuTaskBonus = Math.min(0.40, h.waiwu.level * (h.waiwu.ratio / 100) * 0.18);
    const yanwuCultBonus = Math.min(0.25, h.yanwu.level * (h.yanwu.ratio / 100) * 0.12);
    const yanwuInsightBonus = Math.floor(h.yanwu.level * (h.yanwu.ratio / 25) * 0.6);
    return { xunchaReduce, zhubaoYieldBonus, waiwuTaskBonus, yanwuCultBonus, yanwuInsightBonus };
  }

  function getHallUpgradeCost(sect, hallKeyOrLevel) {
    if (!sect) return 999999;
    let level = 1;
    if (typeof hallKeyOrLevel === 'number') {
      level = hallKeyOrLevel;
    } else {
      const h = ensureSectHalls(sect.halls)[hallKeyOrLevel];
      if (!h) return 0;
      level = h.level;
    }
    if (level >= 5) return 0;
    const tierMult = sect.tier === 3 ? 15 : (sect.tier === 2 ? 4 : 1);
    return Math.round(500 * Math.pow(2.5, level - 1) * tierMult);
  }

  function upgradeSectHall(arg1, arg2) {
    const p = ctx.state.player;
    const sectId = arg2 !== undefined ? arg1 : p.sectId;
    const hallKey = arg2 !== undefined ? arg2 : arg1;
    const sect = typeof sectId === 'object' ? sectId : getSect(sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    if (typeof sectId !== 'object' && (!p.sectId || p.sectId !== sect.id || p.role !== '掌门')) {
      return { ok: false, msg: '仅本宗掌门有权升级宗门堂口！' };
    }
    sect.halls = ensureSectHalls(sect.halls);
    const hall = sect.halls[hallKey];
    if (!hall) return { ok: false, msg: '未知堂口。' };
    if (hall.level >= 5) return { ok: false, msg: '该堂口已升至最高 5 级！' };
    const cost = getHallUpgradeCost(sect, hallKey);
    if (sect.treasury < cost) return { ok: false, msg: `宗门底蕴不足 ${GameUtils.formatNumber(cost)} 灵石！` };
    sect.treasury -= cost;
    hall.level += 1;
    const def = GameConfig.HALL_DEFS.find(d => d.key === hallKey);
    GE.addLog(ctx.state.year, 'sect', `【堂口扩建】${sect.name}将【${def ? def.name : hallKey}】升至 ${hall.level} 级！`);
    GE.saveToStorage();
    return { ok: true, msg: `【${def ? def.name : hallKey}】已升至 <b>${hall.level} 级</b>！` };
  }

  function setSectHallRatios(arg1, arg2) {
    const p = ctx.state.player;
    const isDirectSectObj = arg1 && typeof arg1 === 'object' && ('treasury' in arg1 || 'homeTileIndex' in arg1);
    const sect = isDirectSectObj ? arg1 : (arg2 !== undefined ? getSect(arg1) : getSect(p.sectId));
    const ratiosObj = arg2 !== undefined ? arg2 : arg1;
    if (!sect) return { ok: false, msg: '宗门不存在。' };
    if (!isDirectSectObj && (!p.sectId || p.sectId !== sect.id || p.role !== '掌门')) {
      return { ok: false, msg: '仅本宗掌门可直接调整堂口人力分配！' };
    }
    const keys = ['xuncha', 'zhubao', 'waiwu', 'yanwu'];
    sect.halls = ensureSectHalls(sect.halls);
    const vals = keys.map(k => Math.max(0, Math.round(Number(ratiosObj[k] || 0))));
    const sum = vals.reduce((a, b) => a + b, 0);
    if (sum !== 100) return { ok: false, msg: `四堂分配比例总和必须为 100%（当前 ${sum}%）。` };
    keys.forEach((k, i) => { sect.halls[k].ratio = vals[i]; });
    return { ok: true, msg: '四堂人力分配已调整完毕（总和 100%）。' };
  }

  function adjustSectHallRatio(arg1, arg2, arg3) {
    const p = ctx.state.player;
    const sectId = arg3 !== undefined ? arg1 : p.sectId;
    const hallKey = arg3 !== undefined ? arg2 : arg1;
    const delta = arg3 !== undefined ? arg3 : arg2;
    const sect = typeof sectId === 'object' ? sectId : getSect(sectId);
    if (!sect) return { ok: false, msg: '宗门不存在。' };
    if (typeof sectId !== 'object' && (!p.sectId || p.sectId !== sect.id || p.role !== '掌门')) {
      return { ok: false, msg: '仅掌门可调整比例。' };
    }
    sect.halls = ensureSectHalls(sect.halls);
    const keys = ['xuncha', 'zhubao', 'waiwu', 'yanwu'];
    if (!keys.includes(hallKey)) return { ok: false, msg: '未知堂口。' };
    const cur = sect.halls[hallKey].ratio;
    const nextVal = GameUtils.clamp(cur + delta, 0, 100);
    const actualDelta = nextVal - cur;
    if (actualDelta === 0) return { ok: false, msg: '已达上下限。' };

    const others = keys.filter(k => k !== hallKey);
    let remainToOffset = -actualDelta;
    const temp = {};
    keys.forEach(k => { temp[k] = sect.halls[k].ratio; });
    temp[hallKey] = nextVal;
    for (let pass = 0; pass < 4 && remainToOffset !== 0; pass++) {
      for (const ok of others) {
        if (remainToOffset === 0) break;
        if (remainToOffset < 0) {
          const take = Math.min(temp[ok], -remainToOffset);
          temp[ok] -= take;
          remainToOffset += take;
        } else {
          const give = Math.min(100 - temp[ok], remainToOffset);
          temp[ok] += give;
          remainToOffset -= give;
        }
      }
    }
    if (remainToOffset !== 0) return { ok: false, msg: '无法配平 100%。' };
    keys.forEach(k => { sect.halls[k].ratio = temp[k]; });
    return { ok: true };
  }

  function proposeSectHallAdjustment(arg1, arg2) {
    const p = ctx.state.player;
    const sectId = arg2 !== undefined ? arg1 : p.sectId;
    const hallKey = arg2 !== undefined ? arg2 : arg1;
    if (!p.sectId || p.sectId !== sectId || (p.role !== '长老' && p.role !== '太上长老')) return { ok: false, msg: '仅本宗长老或太上长老可向掌门建言！' };
    const sect = getSect(sectId);
    if (!sect) return { ok: false, msg: '宗门不存在。' };
    const leader = getSectMembers(sect.id, false).find(m => m.role === '掌门');
    const leaderBond = leader ? GE.getNpcBond(leader.id) : 20;
    const rate = GameUtils.clamp(0.42 + leaderBond * 0.004 + (leader && leader.morality >= 0 ? 0.12 : -0.05), 0.15, 0.90);
    const def = GameConfig.HALL_DEFS.find(d => d.key === hallKey);
    if (Math.random() < rate) {
      sect.halls = ensureSectHalls(sect.halls);
      const keys = ['xuncha', 'zhubao', 'waiwu', 'yanwu'];
      const others = keys.filter(k => k !== hallKey);
      const next = {};
      others.forEach(k => { next[k] = 20; });
      next[hallKey] = 40;
      keys.forEach(k => { sect.halls[k].ratio = next[k]; });
      GE.addLog(ctx.state.year, 'sect', `【长老建言获准】${sect.name}掌门采纳${p.name}建议，重点倾斜人力至【${def ? def.name : hallKey}】(40%)！`);
      return { ok: true, msg: `掌门感念忠言，正式批准将【${def ? def.name : hallKey}】人力提升至 <b>40%</b>（其余三堂各 20%）！` };
    }
    return { ok: false, msg: `掌门沉吟片刻，以时局未稳为由婉拒了调整【${def ? def.name : hallKey}】的提议。` };
  }

  function getSectSafeLine(sect) {
    if (!sect) return 2000;
    return sect.tier === 3 ? 120000 : (sect.tier === 2 ? 20000 : 2000);
  }

  function getSectSeatCaps(tier = 1) {
    if (tier === 3) return { grandElder: 3, elder: 7 };
    if (tier === 2) return { grandElder: 2, elder: 5 };
    return { grandElder: 1, elder: 3 };
  }

  function getArrayUpgradeCost(sect) {
    if (!sect) return 999999;
    const lv = Math.max(1, sect.arrayLevel || 1);
    if (lv >= 10) return 0;
    return Math.round(3000 * Math.pow(1.9, lv - 1) * (sect.tier || 1));
  }

  function getArrayRepairCost(sect) {
    if (!sect) return 0;
    const lv = Math.max(1, sect.arrayLevel || 1);
    const baseLvCost = Math.round(3000 * Math.pow(1.9, lv - 1) * (sect.tier || 1));
    return Math.round(baseLvCost * 0.20);
  }

  function upgradeSectArray(sectId, repairOnly = false) {
    const p = ctx.state.player;
    const sect = getSect(sectId || p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    if (!p.alive || p.sectId !== sect.id || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门有权修缮或升级护山大阵！' };
    }
    const lv = Math.max(1, sect.arrayLevel || 1);
    if (repairOnly) {
      if (!sect.arrayShattered) return { ok: false, msg: '护山大阵完好无损，无需修复。' };
      const repCost = getArrayRepairCost(sect);
      if (sect.treasury < repCost) return { ok: false, msg: `宗门底蕴不足（修复大阵需 ${GameUtils.formatNumber(repCost)} 灵石）！` };
      sect.treasury -= repCost;
      sect.arrayShattered = false;
      GE.addLog(ctx.state.year, 'sect', `【大阵修复】${sect.name}掌门${p.name}耗费 ${GameUtils.formatNumber(repCost)} 底蕴重修护山大阵（Lv.${lv}）！`);
      GE.saveToStorage();
      return { ok: true, msg: `耗费 <b>${GameUtils.formatNumber(repCost)} 底蕴</b>成功修复 Lv.${lv} 护山大阵！` };
    }
    if (lv >= 10) return { ok: false, msg: '护山大阵已达十阶绝品上限！' };
    const cost = getArrayUpgradeCost(sect);
    if (sect.treasury < cost) return { ok: false, msg: `宗门底蕴不足（升阶大阵需 ${GameUtils.formatNumber(cost)} 灵石）！` };
    sect.treasury -= cost;
    sect.arrayLevel = lv + 1;
    const wasShattered = Boolean(sect.arrayShattered);
    sect.arrayShattered = false;
    GE.addLog(ctx.state.year, 'sect', `【大阵升阶】${sect.name}耗费 ${GameUtils.formatNumber(cost)} 底蕴，护山大阵晋升至 <b>Lv.${sect.arrayLevel}</b>${wasShattered ? '（同步重塑阵基）' : ''}！`);
    GE.saveToStorage();
    return { ok: true, msg: `护山大阵成功升至 <b>Lv.${sect.arrayLevel}/10</b>（守城战力 ${Math.round((1.15 + 0.06 * sect.arrayLevel) * 100)}%，全宗修速 +${(sect.arrayLevel - 1) * 2}%）！` };
  }

  const TILE_ARRAY_TYPES = {
    xuanwu: { id: 'xuanwu', name: '玄武守御阵', desc: '主防卫：守城/遇袭战力 ×(1.15+0.06×Lv)，满3守军可破高阶境界压制' },
    sixiang: { id: 'sixiang', name: '四象困杀阵', desc: '主反杀：防卫 ×(1.08+0.04×Lv)，封锁敌遁速逃遁，敌暴击率减半且倍率压制至1.3×，军团败退额外折损1人' },
    juling: { id: 'juling', name: '聚灵引星阵', desc: '主种田：防卫固定×1.10（不破压制），本格修速+5%×Lv、灵脉灵石产出+20%×Lv' }
  };

  function getTileArrayTypeMeta(typeId) {
    return TILE_ARRAY_TYPES[typeId] || TILE_ARRAY_TYPES.xuanwu;
  }

  function isCombatTileArray(tile) {
    if (!tile) return false;
    if (tile.type === 'sect') return true;
    const lv = Math.max(0, tile.arrayLevel || 0);
    if (lv <= 0) return false;
    const at = tile.arrayType || 'xuanwu';
    return at === 'xuanwu' || at === 'sixiang';
  }

  function getTileArrayUpgradeInfo(regionId, tileIndex) {
    const tile = GE.getTile(regionId, tileIndex);
    const rCfg = GE.getRegionConfig(regionId);
    if (!tile || !rCfg) return { canUpgrade: false, reason: '地块无效', cost: 0, curLevel: 0, level: 0, maxLevel: 0 };
    const rTier = rCfg.regionTier || 1;
    const lv = Math.max(0, tile.arrayLevel || 0);
    const arrayType = lv > 0 ? (tile.arrayType || 'xuanwu') : null;
    const meta = arrayType ? getTileArrayTypeMeta(arrayType) : null;
    if (tile.type === 'sect') {
      const sect = getSect(tile.sectId);
      const sLv = sect ? Math.max(1, sect.arrayLevel || 1) : 1;
      return {
        canUpgrade: sLv < 10, isSectHome: true, curLevel: sLv, level: sLv, nextLevel: sLv + 1, maxLevel: 10,
        arrayType: 'sect', arrayTypeName: '护山大阵',
        label: sect && sect.arrayShattered ? '山门大阵(已碎)' : `山门大阵 Lv.${sLv}`,
        cost: sect ? getArrayUpgradeCost(sect) : 0
      };
    }
    if (tile.type === 'vein') {
      const typeName = meta ? meta.name : '未定阵基';
      if (lv >= 5) return { canUpgrade: false, reason: `${typeName}已达 5 级上限`, curLevel: lv, level: lv, nextLevel: 5, maxLevel: 5, arrayType, arrayTypeName: typeName, label: `${typeName} Lv.5`, cost: 0 };
      const cost = Math.round(2500 * Math.pow(1.8, lv) * rTier);
      return {
        canUpgrade: true, curLevel: lv, level: lv, nextLevel: lv + 1, maxLevel: 5,
        arrayType, arrayTypeName: typeName,
        label: lv > 0 ? `${typeName} Lv.${lv}` : '尚未布阵',
        nextLabel: lv > 0 ? `${typeName} Lv.${lv + 1}` : '选择阵型布阵 Lv.1',
        cost
      };
    }
    if (tile.type === 'wild') {
      const typeName = meta ? meta.name : '警戒哨塔';
      if (lv >= 1) return { canUpgrade: false, reason: `荒野${typeName}已达上限（1级）`, curLevel: lv, level: lv, nextLevel: 1, maxLevel: 1, arrayType, arrayTypeName: typeName, label: `${typeName} Lv.1`, cost: 0 };
      const cost = Math.round(1500 * rTier);
      return {
        canUpgrade: true, curLevel: 0, level: 0, nextLevel: 1, maxLevel: 1,
        arrayType: null, arrayTypeName: '无防御工事',
        label: '无防御工事', nextLabel: '修筑阵基/哨塔 Lv.1', cost
      };
    }
    return { canUpgrade: false, reason: '仅可对已占领的灵脉或荒野修筑守御阵/哨塔', curLevel: 0, level: 0, maxLevel: 0, cost: 0 };
  }

  function upgradeTileArray(regionId, tileIndex, chosenType = null) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门可耗费国库底蕴修筑或升级领地法阵！' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    const tile = GE.getTile(regionId, tileIndex);
    if (!tile || tile.owner !== sect.id) return { ok: false, msg: '仅可对本宗占领领地修筑法阵！' };
    if (tile.type === 'sect') return upgradeSectArray(sect.id, false);
    const info = getTileArrayUpgradeInfo(regionId, tileIndex);
    if (!info.canUpgrade) return { ok: false, msg: info.reason };
    const finalType = info.curLevel === 0
      ? (TILE_ARRAY_TYPES[chosenType] ? chosenType : 'xuanwu')
      : (tile.arrayType || 'xuanwu');
    const meta = getTileArrayTypeMeta(finalType);
    if (sect.treasury < info.cost) {
      return { ok: false, msg: `宗门底蕴不足（修筑【${meta.name} Lv.${info.nextLevel}】需 ${GameUtils.formatNumber(info.cost)} 灵石，当前 ${GameUtils.formatNumber(sect.treasury)}）！` };
    }
    sect.treasury -= info.cost;
    tile.arrayType = finalType;
    tile.arrayLevel = info.curLevel + 1;
    const mult = getTileArrayMultiplier(tile, sect);
    GE.addLog(ctx.state.year, 'sect', `【领地布阵】${sect.name}耗费 ${GameUtils.formatNumber(info.cost)} 底蕴，在${GE.getRegionConfig(regionId).name}·【${tile.name}】建成【${meta.name} Lv.${tile.arrayLevel}】（防卫 ×${mult.toFixed(2)}）！`);
    GE.saveToStorage();
    return { ok: true, msg: `耗费 <b>${GameUtils.formatNumber(info.cost)} 底蕴</b>建成 <b>${meta.name} Lv.${tile.arrayLevel}</b>（防卫倍率 ×${mult.toFixed(2)}）！` };
  }

  function getTileArrayMultiplier(tile, sect = null) {
    if (!tile) return 1.0;
    if (tile.type === 'sect') {
      const s = sect || (tile.sectId ? getSect(tile.sectId) : null);
      if (!s || s.arrayShattered) return 1.0;
      const lv = Math.max(1, s.arrayLevel || 1);
      return Number((1.15 + 0.06 * lv).toFixed(2));
    }
    const tLv = Math.max(0, tile.arrayLevel || 0);
    if (tLv <= 0) return 1.0;
    const aType = tile.arrayType || 'xuanwu';
    if (aType === 'sixiang') return Number((1.08 + 0.04 * tLv).toFixed(2));
    if (aType === 'juling') return 1.10;
    return Number((1.15 + 0.06 * tLv).toFixed(2));
  }

  function getTileVeinUpgradeInfo(regionId, tileIndex) {
    const tile = GE.getTile(regionId, tileIndex);
    const rCfg = GE.getRegionConfig(regionId);
    if (!tile || !rCfg) return { canUpgrade: false, reason: '地块无效', cost: 0 };
    const rTier = rCfg.regionTier || 1;
    if (tile.type === 'wild') {
      return { canUpgrade: true, fromLabel: '荒野', toLabel: '下品灵脉', nextGrade: 'low', cost: 10000 * rTier };
    }
    if (tile.type === 'vein') {
      const g = tile.veinGrade || 'mid';
      if (g === 'low') return { canUpgrade: true, fromLabel: '下品灵脉', toLabel: '中品灵脉', nextGrade: 'mid', cost: 35000 * rTier };
      if (g === 'mid') return { canUpgrade: true, fromLabel: '中品灵脉', toLabel: '上品灵脉', nextGrade: 'high', cost: 100000 * rTier };
      return { canUpgrade: false, reason: '已达上品灵脉上限', cost: 0 };
    }
    return { canUpgrade: false, reason: '仅可对荒野或灵脉地块开垦培育', cost: 0 };
  }

  function upgradeTileVein(regionId, tileIndex) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门可耗费底蕴开垦或培育本宗地脉！' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    const tile = GE.getTile(regionId, tileIndex);
    if (!tile || tile.owner !== sect.id) return { ok: false, msg: '仅可对本宗已占领的荒野/灵脉领地施工！' };
    const info = getTileVeinUpgradeInfo(regionId, tileIndex);
    if (!info.canUpgrade) return { ok: false, msg: info.reason };
    if (sect.treasury < info.cost) {
      return { ok: false, msg: `宗门底蕴不足（${info.fromLabel}→${info.toLabel}需 ${GameUtils.formatNumber(info.cost)} 灵石，当前 ${GameUtils.formatNumber(sect.treasury)}）！` };
    }
    sect.treasury -= info.cost;
    const gradeMeta = {
      low: { grade: 'low', gradeLabel: '下品灵脉', mult: 0.8 },
      mid: { grade: 'mid', gradeLabel: '中品灵脉', mult: 1.0 },
      high: { grade: 'high', gradeLabel: '上品灵脉', mult: 1.5 }
    }[info.nextGrade];
    if (tile.type === 'wild') {
      const vNames = GameConfig.REGION_LEXICON.veinNames;
      tile.type = 'vein';
      tile.name = vNames[GameUtils.randInt(0, vNames.length - 1)];
    }
    tile.veinGrade = gradeMeta.grade;
    tile.veinGradeLabel = gradeMeta.gradeLabel;
    tile.veinMult = gradeMeta.mult;
    tile.desc = `【${gradeMeta.gradeLabel} · 产出×${gradeMeta.mult}】经过地脉开垦培育的灵脉，占领后稳定产出底蕴并提升全宗修炼速度 +4% 与分红补贴 +10%。`;
    GE.addLog(ctx.state.year, 'sect', `【地脉开垦】${sect.name}耗费 ${GameUtils.formatNumber(info.cost)} 底蕴，将${GE.getRegionConfig(regionId).name}·【${tile.name}】由${info.fromLabel}培育为【${info.toLabel}】！`);
    GE.saveToStorage();
    return { ok: true, msg: `耗费 <b>${GameUtils.formatNumber(info.cost)} 底蕴</b>，成功将【${tile.name}】升品为 <b>${info.toLabel}（×${gradeMeta.mult}）</b>！` };
  }

  function getSectTerritoryBonuses(sectId) {
    const sect = getSect(sectId);
    const tierMult = sect ? (sect.tier === 3 ? 30 : (sect.tier === 2 ? 6 : 1)) : 1;
    const hallBonuses = getSectHallBonuses(sect);

    const owned = getSectOwnedTiles(sectId);
    let sectTileCount = 0, wildCount = 0, veinCount = 0;
    let rawYield = 0;
    const rawByRegion = {};
    for (const o of owned) {
      const tRegCfg = GE.getRegionConfig(o.regionId);
      const declScale = (tRegCfg && tRegCfg.inDecline) ? 0.5 : 1.0;
      const regMult = tRegCfg ? (tRegCfg.regionTier === 3 ? 30 : (tRegCfg.regionTier === 2 ? 6 : 1)) : 1;
      let tileRaw = 0;
      if (o.tile.type === 'sect') {
        sectTileCount++;
        tileRaw = 360 * tierMult;
      } else if (o.tile.type === 'vein') {
        veinCount++;
        const effMult = Math.min(tierMult, regMult);
        const julingMult = (o.tile.arrayLevel > 0 && (o.tile.arrayType || 'xuanwu') === 'juling')
          ? (1 + 0.20 * o.tile.arrayLevel)
          : 1.0;
        tileRaw = 240 * declScale * (o.tile.veinMult || 1.0) * effMult * julingMult;
      } else {
        wildCount++;
        const effMult = Math.min(tierMult, regMult);
        tileRaw = 90 * declScale * effMult;
      }
      rawYield += tileRaw;
      rawByRegion[o.regionId] = (rawByRegion[o.regionId] || 0) + tileRaw;
    }
    const nonHomeCount = wildCount + veinCount;
    const capBonus = Math.floor(nonHomeCount / 2);
    const cultBonus = Math.min(0.40, veinCount * 0.04);
    const salaryBonus = veinCount * 0.10;
    const grossByRegion = {};
    for (const rKey of Object.keys(rawByRegion)) {
      grossByRegion[rKey] = Math.round(rawByRegion[rKey] * (1 + hallBonuses.zhubaoYieldBonus));
    }
    const treasuryYield = Object.keys(grossByRegion).length > 0
      ? Object.values(grossByRegion).reduce((a, b) => a + b, 0)
      : Math.round(rawYield * (1 + hallBonuses.zhubaoYieldBonus));
    return { totalTiles: owned.length, sectTileCount, wildCount, veinCount, tierMult, capBonus, cultBonus, salaryBonus, treasuryYield, grossByRegion, hallBonuses };
  }

  function getSectEconomyBreakdown(sectId) {
    const sect = getSect(sectId);
    if (!sect) return { rawGross: 0, gross: 0, foreignAllowanceTotal: 0, foreignCovered: 0, foreignShortfall: 0, foreignAllowanceByRegion: {}, fixedMaintenance: 0, arrayUpkeep: 0, hallUpkeep: 0, highRealmStipend: 0, adminUpkeep: 0, distributable: 0, isAusterity: false, fiscalDeficit: false, actualPerDisciple: 0, saintDividend: 0, totalDiscipleSub: 0, netOutput: 0, highTierPool: 0, leaderDividend: 0, elderDividendEach: 0, grandElderDividendEach: 0, refGrandElderShare: 0, refLeaderShare: 0, refElderShare: 0, memberDividends: {}, totalElderPaid: 0, totalHighPaid: 0, treasuryKeep: 0, netTreasuryDelta: 0, grandElderCap: 0, elderCap: 0, grandElderCount: 0, elderCount: 0, coreGuestCount: 0, terr: { totalTiles: 0, sectTileCount: 0, wildCount: 0, veinCount: 0, tierMult: 1, capBonus: 0, cultBonus: 0, salaryBonus: 0, treasuryYield: 0, grossByRegion: {} } };
    const terr = getSectTerritoryBonuses(sectId);
    const members = getSectMembers(sectId, true).filter(m => !m.isSecludedAncestor);
    const disciples = members.filter(m => m.role === '弟子');
    const coreGuests = members.filter(m => m.role === '核心客卿');
    const elders = members.filter(m => m.role === '长老');
    const grandElders = members.filter(m => m.role === '太上长老');
    const seatCaps = getSectSeatCaps(sect.tier || 1);

    const sectReg = GE.getRegionConfig(sect.regionId);
    const regCostScale = !sectReg ? 1.0 : (sectReg.regionTier === 3 ? 1.0 : (sectReg.regionTier === 2 ? 0.55 : 0.25));

    // 异洲外派补贴（48 × priceMult/人/年）：优先由该洲灵脉/领地毛产冲抵（先从总毛产实扣 covered，避免既冲抵又分红的双重计算），未覆盖赤字再计入国库刚性支出
    const busyExpIds = new Set();
    for (const exp of (ctx.state.expeditions || [])) {
      if (exp.leaderId) busyExpIds.add(exp.leaderId);
      for (const mid of (exp.memberIds || [])) busyExpIds.add(mid);
    }
    const foreignAllowanceByRegion = {};
    for (const m of members) {
      if (m.isPlayer || m.transit || busyExpIds.has(m.id)) continue;
      if (m.regionId && m.regionId !== sect.regionId) {
        const pm = (GameConfig.REALMS[m.realmIndex || 0] && GameConfig.REALMS[m.realmIndex || 0].priceMult) || 1;
        foreignAllowanceByRegion[m.regionId] = (foreignAllowanceByRegion[m.regionId] || 0) + Math.round(48 * pm);
      }
    }
    let foreignCovered = 0;
    let foreignShortfall = 0;
    let foreignAllowanceTotal = 0;
    for (const rId of Object.keys(foreignAllowanceByRegion)) {
      const allow = foreignAllowanceByRegion[rId] || 0;
      const rGross = (terr.grossByRegion && terr.grossByRegion[rId]) || 0;
      const cov = Math.min(rGross, allow);
      const sf = Math.max(0, allow - rGross);
      foreignAllowanceTotal += allow;
      foreignCovered += cov;
      foreignShortfall += sf;
    }

    const rawGross = terr.treasuryYield;
    const gross = Math.max(0, rawGross - foreignCovered);
    const arrayLv = Math.max(1, sect.arrayLevel || 1);
    const arrayUpkeep = Math.round((sect.tier === 3 ? 5200 : (sect.tier === 2 ? 550 : 100)) * (1 + (arrayLv - 1) * 0.12) * regCostScale);
    const halls = ensureSectHalls(sect.halls);
    const hallLevelSum = halls.xuncha.level + halls.zhubao.level + halls.waiwu.level + halls.yanwu.level;
    const hallUpkeep = Math.round(hallLevelSum * (sect.tier === 3 ? 450 : (sect.tier === 2 ? 50 : 10)) * regCostScale);
    let highRealmStipend = 0;
    for (const m of members) {
      if (m.realmIndex >= 3) highRealmStipend += (m.realmIndex - 2) * 30 * (sect.tier === 3 ? 8 : sect.tier);
    }
    const adminUpkeep = Math.round(gross * 0.32);
    let fixedMaintenance = arrayUpkeep + hallUpkeep + highRealmStipend + adminUpkeep + foreignShortfall;
    if (sectReg && sectReg.inDecline) {
      fixedMaintenance = Math.round(fixedMaintenance * 0.65);
    }

    const rawAfterFixed = gross - fixedMaintenance;
    const distributable = Math.max(0, rawAfterFixed);
    const safeLine = getSectSafeLine(sect);
    const isAusterity = Boolean(sect.annihilationWarWith || sect.arrayShattered || sect.treasury < safeLine);
    const austerityMult = isAusterity ? 0.70 : 1.0;

    // 52% 统一高层供奉池：W(m) = priceMult(m.realmIndex) × roleMult(太上=1.35, 掌门=1.20, 长老=1.00)
    const highTierPool = Math.round(distributable * 0.52 * austerityMult);
    const roleMultMap = { '太上长老': 1.35, '掌门': 1.20, '长老': 1.00 };
    const highMembers = members.filter(m => m.role === '太上长老' || m.role === '掌门' || m.role === '长老');
    const memberDividends = {};
    let totalHighPaid = 0;

    if (highMembers.length > 0 && highTierPool > 0) {
      const weights = {};
      let sumW = 0;
      for (const m of highMembers) {
        const pm = (GameConfig.REALMS[m.realmIndex] && GameConfig.REALMS[m.realmIndex].priceMult) || 1;
        const w = pm * (roleMultMap[m.role] || 1.0);
        weights[m.id] = w;
        sumW += w;
      }
      if (highMembers.length === 1) {
        memberDividends[highMembers[0].id] = highTierPool;
      } else {
        const singleCap = Math.round(highTierPool * 0.60);
        const capped = new Set();
        let remPool = highTierPool;
        for (let pass = 0; pass < 3; pass++) {
          let remW = 0;
          for (const m of highMembers) { if (!capped.has(m.id)) remW += weights[m.id]; }
          if (remW <= 0) break;
          let newlyCapped = false;
          for (const m of highMembers) {
            if (capped.has(m.id)) continue;
            const share = Math.round(remPool * (weights[m.id] / remW));
            if (share > singleCap) {
              memberDividends[m.id] = singleCap;
              capped.add(m.id);
              remPool = Math.max(0, remPool - singleCap);
              newlyCapped = true;
            }
          }
          if (!newlyCapped) {
            for (const m of highMembers) {
              if (!capped.has(m.id)) memberDividends[m.id] = Math.round(remPool * (weights[m.id] / remW));
            }
            break;
          }
        }
      }
      totalHighPaid = Math.min(distributable, Object.values(memberDividends).reduce((a, b) => a + b, 0));
    }

    const leaderObj = highMembers.find(m => m.role === '掌门');
    const leaderDividend = leaderObj ? (memberDividends[leaderObj.id] || 0) : 0;
    const grandSums = grandElders.reduce((acc, m) => acc + (memberDividends[m.id] || 0), 0);
    const elderSums = elders.reduce((acc, m) => acc + (memberDividends[m.id] || 0), 0);
    const totalElderPaid = grandSums + elderSums;
    const grandElderDividendEach = grandElders.length > 0 ? Math.round(grandSums / grandElders.length) : 0;
    const elderDividendEach = elders.length > 0 ? Math.round(elderSums / elders.length) : 0;

    // 同境界三档参考（用于UI显示供奉倾斜比）
    const totalHighW = highMembers.reduce((acc, m) => {
      const pm = (GameConfig.REALMS[m.realmIndex] && GameConfig.REALMS[m.realmIndex].priceMult) || 1;
      return acc + pm * (roleMultMap[m.role] || 1.0);
    }, 0) || 1;
    const repPM = (GameConfig.REALMS[(leaderObj || members[0] || { realmIndex: sect.tier + 1 }).realmIndex] || { priceMult: 1 }).priceMult;
    const refGrandElderShare = grandElders.length > 0 ? grandElderDividendEach : Math.round(highTierPool * (repPM * 1.35 / Math.max(totalHighW, repPM * 3.55)));
    const refLeaderShare = leaderObj ? leaderDividend : Math.round(highTierPool * (repPM * 1.20 / Math.max(totalHighW, repPM * 3.55)));
    const refElderShare = elders.length > 0 ? elderDividendEach : Math.round(highTierPool * (repPM * 1.00 / Math.max(totalHighW, repPM * 3.55)));

    const tierScale = sect.tier === 3 ? 30 : (sect.tier === 2 ? 6 : 1);
    const perDiscipleCap = Math.round(20 * tierScale * (sect.salaryMult || 1) * (1 + terr.salaryBonus));
    const saintBonusSlots = (sect.saintChildId && disciples.some(d => d.id === sect.saintChildId)) ? 1 : 0;
    const discipleSlots = disciples.length + coreGuests.length + saintBonusSlots;
    const maxDisciplePool = Math.round(distributable * 0.20);
    const totalDiscipleSub = discipleSlots > 0
      ? Math.min(Math.max(0, distributable - totalHighPaid), maxDisciplePool, discipleSlots * perDiscipleCap)
      : 0;
    const actualPerDisciple = discipleSlots > 0 ? Math.floor(totalDiscipleSub / discipleSlots) : perDiscipleCap;
    const fiscalDeficit = rawAfterFixed <= 0 || (sect.treasury <= 0 && rawAfterFixed < perDiscipleCap);

    const netTreasuryDelta = rawAfterFixed < 0
      ? rawAfterFixed
      : Math.max(0, distributable - totalHighPaid - totalDiscipleSub);
    const treasuryKeep = Math.max(0, netTreasuryDelta);

    return {
      rawGross, gross, foreignAllowanceTotal, foreignCovered, foreignShortfall, foreignAllowanceByRegion,
      fixedMaintenance, arrayUpkeep, hallUpkeep, highRealmStipend, adminUpkeep,
      distributable, isAusterity, fiscalDeficit,
      actualPerDisciple, saintDividend: actualPerDisciple * 2, totalDiscipleSub,
      netOutput: distributable, highTierPool, leaderDividend, elderDividendEach, grandElderDividendEach,
      refGrandElderShare, refLeaderShare, refElderShare, memberDividends,
      totalElderPaid, totalHighPaid, treasuryKeep, netTreasuryDelta,
      grandElderCap: seatCaps.grandElder, elderCap: seatCaps.elder,
      grandElderCount: grandElders.length, elderCount: elders.length, coreGuestCount: coreGuests.length,
      terr
    };
  }

  function getSectMembers(sectId, includePlayer = true) {
    const list = ctx.state.npcs.filter(n => n.sectId === sectId);
    if (includePlayer && ctx.state.player.alive && ctx.state.player.sectId === sectId) list.push(ctx.state.player);
    return list;
  }

  function getSectConventionalPower(sectId) {
    let sum = 0;
    for (const m of getSectMembers(sectId, true)) {
      if (!m.isSecludedAncestor) sum += GE.calcCombatPower(m);
    }
    return sum;
  }

  function getSectCapacity(sectId) {
    const members = getSectMembers(sectId, true);
    let maxRealm = 0;
    for (const m of members) {
      if (!m.isSecludedAncestor && m.realmIndex > maxRealm) maxRealm = m.realmIndex;
    }
    const realmBonus = maxRealm >= 3 ? (maxRealm - 2) * 2 : 0;
    const terr = getSectTerritoryBonuses(sectId);
    return Math.min(GameConfig.SECT_HARD_CAP, GameConfig.BASE_SECT_CAP + realmBonus + terr.capBonus);
  }

  function getSectRoleThresholds(sectTier) {
    // 1级: 长老>=结丹(2), 太上>=元婴(3); 2级: 长老>=元婴(3), 太上>=化神(4); 3级: 长老>=化神(4), 太上>=炼虚(5)
    return { elderMinRealm: sectTier + 1, grandElderMinRealm: sectTier + 2 };
  }

  function isMasterOrSpouseBetween(a, b) {
    if (!a || !b || !a.relations || !b.relations) return false;
    return GE.isSpouseOf(a, b) || GE.isKinOrMentorBetween(a, b);
  }

  function rerankSect(sectId, silent = false) {
    const sect = getSect(sectId);
    if (!sect || !sect.alive) return;

    const activeMembers = getSectMembers(sectId, true).filter(m => !m.isSecludedAncestor);
    if (activeMembers.length === 0) return;

    const { elderMinRealm, grandElderMinRealm } = getSectRoleThresholds(sect.tier);
    activeMembers.sort((a, b) => GE.calcCombatPower(b) - GE.calcCombatPower(a));
    let currentLeader = activeMembers.find(m => m.role === '掌门') || null;
    const eligiblePool = activeMembers.filter(m => !m.retiredFromLeader && !(m.isPlayer && (m.demotedCooldown || 0) > 0));
    const topPowerMember = eligiblePool[0] || activeMembers.find(m => !m.retiredFromLeader) || activeMembers[0];
    const eligibleTop = eligiblePool.find(m => (m.loyalty || 50) >= 50) || eligiblePool[0] || activeMembers[0];

    if (!currentLeader) {
      eligibleTop.role = '掌门';
      eligibleTop.retiredFromLeader = false;
      currentLeader = eligibleTop;
      if (!silent) {
        fn.addBiography(eligibleTop, `临危受命，继任${sect.name}掌门。`, true);
        GE.addLog(ctx.state.year, eligibleTop.isPlayer ? 'player' : 'sect', `【掌门继任】${sect.name}群龙无首，${eligibleTop.name}出任新掌门！`);
      }
    } else if (topPowerMember && topPowerMember.id !== currentLeader.id && !topPowerMember.isPlayer && !topPowerMember.retiredFromLeader && (topPowerMember.loyalty || 50) >= 50) {
      // 严禁对师尊/道侣或由主角自动逼宫夺权；和平禅让退居太上长老（或长老），仅无亲密且恶名者低概率逼宫
      const isRelated = isMasterOrSpouseBetween(topPowerMember, currentLeader);
      const oldPower = GE.calcCombatPower(currentLeader);
      const newPower = GE.calcCombatPower(topPowerMember);
      if (!isRelated && oldPower > 0 && (newPower - oldPower) / oldPower > 0.20) {
        if (topPowerMember.morality >= 0) {
          const prevLeader = currentLeader;
          topPowerMember.role = '掌门';
          currentLeader = topPowerMember;
          prevLeader.role = prevLeader.realmIndex >= grandElderMinRealm ? '太上长老' : '长老';
          if (prevLeader.isPlayer) prevLeader.retiredFromLeader = true;
          if (!silent) {
            fn.addBiography(topPowerMember, `受前代掌门${prevLeader.name}禅让，执掌${sect.name}。`, true);
            fn.addBiography(prevLeader, `在${sect.name}体面禅位于${topPowerMember.name}，退居${prevLeader.role}。`);
            GE.addLog(ctx.state.year, prevLeader.isPlayer ? 'player' : 'sect', `【体面禅让】${sect.name}掌门${prevLeader.name}禅位于${topPowerMember.name}，退居${prevLeader.role}。`);
          }
        } else if (topPowerMember.morality < -30 && Math.random() < 0.25) {
          const prevLeader = currentLeader;
          topPowerMember.role = '掌门';
          currentLeader = topPowerMember;
          if (!topPowerMember.relations.enemyIds.includes(prevLeader.id)) topPowerMember.relations.enemyIds.push(prevLeader.id);
          if (!prevLeader.relations.enemyIds.includes(topPowerMember.id)) prevLeader.relations.enemyIds.push(topPowerMember.id);
          if (prevLeader.isPlayer) ctx.state.player.npcBonds[topPowerMember.id] = -100;

          if (prevLeader.isPlayer) {
            prevLeader.sectId = null; prevLeader.role = '散修'; fn.applyInjury(prevLeader, 3);
            if (!silent) {
              fn.addBiography(prevLeader, `遭${sect.name}的${topPowerMember.name}逼宫夺权，重伤沦为散修，结下死仇。`, true);
              GE.addLog(ctx.state.year, 'player', `【逼宫夺权】${sect.name}的${topPowerMember.name}逼宫！你重伤败走沦为散修！`);
            }
          } else {
            ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== prevLeader.id);
            prevLeader.sectId = null; prevLeader.role = '散修'; prevLeader.loyalty = 0; fn.applyInjury(prevLeader, 3);
            prevLeader.formerSectTitle = `原${sect.name}掌门（被逼宫逐出）`;
            const rr = fn.getRandomRogueLocation(sect.regionId);
            prevLeader.regionId = rr.regionId; prevLeader.tileIndex = rr.tileIndex;
            ctx.state.rogueNpcs.push(prevLeader);

            if (!silent) {
              fn.addBiography(topPowerMember, `于${sect.name}逼宫逐走${prevLeader.name}，夺得掌门之位。`, true);
              fn.addBiography(prevLeader, `遭${topPowerMember.name}逼宫逐出${sect.name}，重伤流落散修界。`, true);
              GE.addLog(ctx.state.year, 'sect', `【逼宫夺权】${sect.name}内变！${topPowerMember.name}逼宫夺权，${prevLeader.name}重伤流落【散修名录】！`);
            }
          }
        }
      }
    }

    const remaining = activeMembers.filter(m => m.id !== currentLeader.id);
    const demotedSet = new Set();
    for (const m of remaining) {
      if (m.isPlayer && (m.demotedCooldown || 0) > 0) {
        m.role = '弟子';
        demotedSet.add(m.id);
      }
    }
    const eligibleRankPool = remaining
      .filter(m => !demotedSet.has(m.id))
      .sort((a, b) => GE.calcCombatPower(b) - GE.calcCombatPower(a));

    // 废除硬席位上限强踢忠诚元老：境界达标或已身居尊位者均保留对应尊位
    let grandCount = 0;
    let elderCount = 0;
    for (const m of eligibleRankPool) {
      if (m.realmIndex >= grandElderMinRealm || m.role === '太上长老' || m.retiredFromLeader) {
        m.role = '太上长老';
        grandCount++;
      } else if (m.realmIndex >= elderMinRealm || m.role === '长老') {
        m.role = '长老';
        elderCount++;
      } else {
        m.role = '弟子';
      }
    }

    const elderAndAboveCount = grandCount + elderCount;
    if (elderAndAboveCount < 2) {
      const disciples = remaining.filter(m => m.role === '弟子' && !demotedSet.has(m.id))
        .sort((a, b) => fn.calcUninjuredPower(b) - fn.calcUninjuredPower(a));
      const need = Math.min(disciples.length, 2 - elderAndAboveCount);
      for (let i = 0; i < need; i++) {
        disciples[i].role = '长老';
      }
    }

    // 圣子校验与册立（仅限弟子担任；晋升长老/太上/核心客卿/掌门自动卸任且不触发50年冷却）
    if (sect.saintChildId) {
      const aliveSaint = activeMembers.find(m => m.id === sect.saintChildId);
      if (!aliveSaint) {
        sect.saintChildId = null;
      } else if (aliveSaint.role !== '弟子') {
        sect.saintChildId = null;
        if (!silent) {
          fn.addBiography(aliveSaint, `晋升为${sect.name}${aliveSaint.role}，正式卸任当代圣子。`, false);
          GE.addLog(ctx.state.year, aliveSaint.isPlayer ? 'player' : 'sect', `【圣子卸任】${sect.name}${aliveSaint.name}晋升${aliveSaint.role}，卸任当代圣子。`);
        }
      }
    }
    if (!sect.saintChildId && (sect.saintCooldown || 0) === 0) {
      const disciplePool = remaining.filter(m => m.role === '弟子');
      if (disciplePool.length > 0) {
        const rootScore = { tian: 4, yi: 3, zhen: 2, wei: 1 };
        const ranked = [...disciplePool].sort((a, b) => {
          const ra = rootScore[a.spiritRoot && a.spiritRoot.tier] || 0;
          const rb = rootScore[b.spiritRoot && b.spiritRoot.tier] || 0;
          if (rb !== ra) return rb - ra;
          const pa = GE.calcCombatPower(a), pb = GE.calcCombatPower(b);
          if (pb !== pa) return pb - pa;
          return a.age - b.age;
        });
        const chosen = ranked[0];
        if (chosen) {
          sect.saintChildId = chosen.id;
          if (!silent) {
            fn.addBiography(chosen, `获${sect.name}册立为当代【圣子】，享双倍分红与宗门重点栽培。`, true);
            GE.addLog(ctx.state.year, chosen.isPlayer ? 'player' : 'sect', `【册立圣子】${sect.name}正式册立年轻才俊「${chosen.name}」为当代圣子！`);
          }
        }
      }
    }
  }

  function checkSectTierPromotion(sect) {
    if (!sect || !sect.alive) return false;
    const members = getSectMembers(sect.id, true);
    const ownedCount = getSectOwnedTiles(sect.id).length;
    if (sect.tier === 1) {
      const hasHuashen = members.some(m => m.realmIndex >= 4);
      if (hasHuashen && ownedCount >= 3 && sect.treasury >= 15000) {
        sect.treasury -= 15000;
        sect.tier = 2;
        sect.tierName = '一流大宗';
        sect.servants = Math.max(sect.servants || 0, 1200);
        const msg = `【宗门升阶】${sect.name}门中诞生化神大能，领土达 ${ownedCount} 格、实耗 15,000 底蕴筑基开山，正式晋升为【一流大宗】！`;
        GE.addLog(ctx.state.year, 'sect', msg);
        fn.addChronicle(sect.regionId, msg);
        rerankSect(sect.id, true);
        return true;
      }
    } else if (sect.tier === 2) {
      const hasDasheng = members.some(m => m.realmIndex >= 7);
      const hasHeti = members.some(m => m.realmIndex >= 6);
      const lianxuCount = members.filter(m => m.realmIndex >= 5).length;
      const reqTreasury = hasDasheng ? 60000 : 150000;
      if ((hasHeti || lianxuCount >= 2) && ownedCount >= 5 && sect.treasury >= reqTreasury) {
        sect.treasury -= reqTreasury;
        sect.tier = 3;
        sect.tierName = '顶级圣地';
        sect.servants = Math.max(sect.servants || 0, 6000);
        const msg = `【圣地崛起】${sect.name}${hasDasheng ? '大乘至尊坐镇' : '大能云集'}、实耗 ${GameUtils.formatNumber(reqTreasury)} 底蕴重塑圣域道庭，正式跻身【顶级圣地】之列！`;
        GE.addLog(ctx.state.year, 'sect', msg);
        fn.addChronicle(sect.regionId, msg);
        rerankSect(sect.id, true);
        return true;
      }
    }
    return false;
  }

  function abdicateLeadership(successorId) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗现任掌门可钦点继任者体面退位！' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    const succ = GE.getNpcById(successorId);
    if (!succ || succ.sectId !== sect.id || succ.isSecludedAncestor) {
      return { ok: false, msg: '继任者无效或不在本宗。' };
    }
    if ((succ.loyalty || 0) < 60) {
      return { ok: false, msg: `「${succ.name}」忠诚度不足 60（当前 ${succ.loyalty || 0}），难托付大统！` };
    }
    if (succ.role !== '长老' && succ.role !== '太上长老' && sect.saintChildId !== succ.id) {
      return { ok: false, msg: '仅可禅位于忠诚 ≥ 60 之长老、太上长老或当代圣子！' };
    }
    if (sect.saintChildId === succ.id) sect.saintChildId = null;
    p.role = '太上长老';
    p.retiredFromLeader = true;
    succ.role = '掌门';
    succ.retiredFromLeader = false;
    rerankSect(sect.id, true);
    fn.addBiography(p, `于【${sect.name}】体面禅让掌门之位于「${succ.name}」，退居太上长老潜心大道。`, true);
    fn.addBiography(succ, `受前掌门「${p.name}」钦点禅让，继任【${sect.name}】掌门！`, true);
    GE.addLog(ctx.state.year, 'player', `【体面禅让】${sect.name}掌门${p.name}钦点「${succ.name}」继任掌门，自己退居太上长老（永享长老高层供奉且不再被推举还政）！`);
    GE.saveToStorage();
    return { ok: true, msg: `你已体面退居【太上长老】，钦点忠诚元老「<b>${succ.name}</b>」执掌【${sect.name}】！（今后你在 52% 高层供奉池中将按太上尊位领薪，且不会被动复任掌门）` };
  }

  function recruitRogueToSect(npcId) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门可主动礼聘在野散修入宗！' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    const npc = GE.getNpcById(npcId);
    if (!npc || npc.sectId || npc.isSecludedAncestor) {
      return { ok: false, msg: '目标并非在野散修，无法礼聘！' };
    }
    if (!GE.isSameLocation(p, npc)) {
      return { ok: false, msg: '需先抵达该散修所在地块，方可当面礼聘！' };
    }
    if ((npc.relations && npc.relations.enemyIds && npc.relations.enemyIds.includes('player')) || (p.relations && p.relations.enemyIds && p.relations.enemyIds.includes(npc.id))) {
      return { ok: false, msg: '双方有死仇在身，对方岂会投效本宗！' };
    }
    if (sect.style === 'righteous' && (npc.morality || 0) < -20) {
      return { ok: false, msg: '本宗乃正道清流，门规不容善恶 < -20 之魔道中人！' };
    }
    if (sect.style === 'sinister' && (npc.morality || 0) > 30) {
      return { ok: false, msg: '本宗乃诡谲魔道，对方正道道心与宗门格格不入！' };
    }
    const members = getSectMembers(sect.id, true);
    if (members.length >= GameConfig.SECT_HARD_CAP) {
      return { ok: false, msg: `宗门人数已达 ${GameConfig.SECT_HARD_CAP} 人硬上限！` };
    }
    const { elderMinRealm } = getSectRoleThresholds(sect.tier);
    let reqBond = 60;
    if (npc.realmIndex >= sect.tier + 2) reqBond = 85;
    else if (npc.realmIndex >= elderMinRealm) reqBond = 75;
    const bond = GE.getNpcBond(npc.id);
    if (bond < reqBond) {
      return { ok: false, msg: `散修傲骨嶙峋，礼聘「${npc.name}」（${GameConfig.REALMS[npc.realmIndex].name}期）需私人好感 ≥ ${reqBond}（当前 ${bond}）！` };
    }

    ctx.state.rogueNpcs = ctx.state.rogueNpcs.filter(r => r.id !== npc.id);
    npc.sectId = sect.id;
    npc.role = '弟子';
    npc.loyalty = 75;
    npc.regionId = sect.regionId;
    npc.tileIndex = sect.homeTileIndex;
    npc.formerSectTitle = null;
    npc.ruinedBySectId = null;
    ctx.state.npcs.push(npc);
    rerankSect(sect.id, false);
    GE.rebuildSpatialIndex();
    fn.addBiography(npc, `感念${sect.name}掌门${p.name}三顾茅庐礼聘之恩，正式入宗出任【${npc.role}】。`, true);
    GE.addLog(ctx.state.year, 'sect', `【礼聘贤才】${sect.name}掌门${p.name}盛情礼聘散修「${npc.name}」（${GameUtils.formatRealm(npc.realmIndex, npc.subStage)}）入宗，授职「${npc.role}」！`);
    GE.saveToStorage();
    return { ok: true, msg: `礼聘成功！「<b>${npc.name}</b>」感念掌门知遇之恩，已正式加入【${sect.name}】并授职 <b>${npc.role}</b>！` };
  }

  function playerTakeLeadership(mode = 'peaceful') {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId) return { ok: false, msg: '你未在任何宗门之中。' };
    if ((p.demotedCooldown || 0) > 0) return { ok: false, msg: `你因抗命拒召遭革职惩戒，尚需 ${p.demotedCooldown} 年方可复职竞逐高位！` };
    if (p.role === '掌门') return { ok: false, msg: '你已是本宗掌门！' };
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门已不存在。' };
    const leader = getSectMembers(sect.id, false).find(m => m.role === '掌门' && !m.isSecludedAncestor);
    if (!leader) {
      p.role = '掌门';
      rerankSect(sect.id, false);
      GE.saveToStorage();
      return { ok: true, msg: `宗门群龙无首，你正式继任【${sect.name}】掌门！` };
    }
    if (GE.calcCombatPower(p) <= GE.calcCombatPower(leader)) {
      return { ok: false, msg: `你的当前战力尚不高于现任掌门「${leader.name}」，难以服众！` };
    }

    const { grandElderMinRealm } = getSectRoleThresholds(sect.tier);
    const bond = GE.getNpcBond(leader.id);
    const isRelated = isMasterOrSpouseBetween(p, leader);
    const canPeaceful = isRelated || bond >= 50 || (leader.morality >= 0 && p.morality >= 0);

    if (mode === 'peaceful') {
      if (!canPeaceful) return { ok: false, msg: `与掌门「${leader.name}」关系疏远或立场不合（需师徒/道侣/好感≥50），难以和平禅让！` };
      leader.role = leader.realmIndex >= grandElderMinRealm ? '太上长老' : '长老';
      p.role = '掌门';
      fn.addBiography(p, `受【${sect.name}】前掌门「${leader.name}」体面禅让，接掌宗门大权！`, true);
      fn.addBiography(leader, `于【${sect.name}】体面退居${leader.role}，禅位于「${p.name}」。`, true);
      GE.addLog(ctx.state.year, 'player', `【体面禅让】${sect.name}掌门「${leader.name}」欣然禅位于${p.name}，退居${leader.role}！`);
      rerankSect(sect.id, true);
      GE.saveToStorage();
      return { ok: true, msg: `掌门「${leader.name}」慨然应允，体面退居【${leader.role}】，你正式执掌【${sect.name}】！` };
    }

    // coup: 逼宫夺权
    if (isRelated) return { ok: false, msg: '对方乃你师尊/道侣/亲传，岂可行大逆不道逼宫之事！' };
    p.morality = GameUtils.clamp(p.morality - 15, -100, 100);
    p.npcBonds[leader.id] = -100;
    if (!leader.relations.enemyIds.includes('player')) leader.relations.enemyIds.push('player');
    if (!p.relations.enemyIds.includes(leader.id)) p.relations.enemyIds.push(leader.id);

    ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== leader.id);
    leader.sectId = null; leader.role = '散修'; leader.loyalty = 0; fn.applyInjury(leader, 3);
    leader.formerSectTitle = `原${sect.name}掌门（被逼宫逐出）`;
    const rr = fn.getRandomRogueLocation(sect.regionId);
    leader.regionId = rr.regionId; leader.tileIndex = rr.tileIndex;
    ctx.state.rogueNpcs.push(leader);
    p.role = '掌门';
    GE.rebuildSpatialIndex();
    fn.addBiography(p, `在【${sect.name}】强行逼宫夺权，逐走前掌门「${leader.name}」并接掌大权。`, true);
    fn.addBiography(leader, `遭门人「${p.name}」逼宫夺权，重伤流落散修界，结下死仇！`, true);
    GE.addLog(ctx.state.year, 'player', `【逼宫夺权】${p.name}强行逼宫！原掌门「${leader.name}」重伤被逐出【${sect.name}】！`);
    rerankSect(sect.id, true);
    GE.saveToStorage();
    return { ok: true, msg: `你强行逼宫夺得掌门之位！前掌门「${leader.name}」重伤流落散修界并与你结为死敌（善恶 -15）。` };
  }

  function updateSectAggressiveness(sect) {
    if (!sect.alive) return;
    const members = getSectMembers(sect.id, true).filter(m => !m.isSecludedAncestor);
    const leader = members.find(m => m.role === '掌门') || members[0];
    const selfish = leader ? Math.round((100 - leader.morality) * 0.32) : 25;
    const styleBonus = sect.style === 'sinister' ? 18 : (sect.style === 'neutral' ? 8 : 0);
    const rCfg = GE.getRegionConfig(sect.regionId);
    const declineBonus = (rCfg && rCfg.inDecline) ? 25 : 0;

    const myPow = getSectConventionalPower(sect.id);
    const neighbors = ctx.state.sects.filter(s => s.alive && s.id !== sect.id && s.regionId === sect.regionId);
    let advBonus = 0;
    if (neighbors.length > 0) {
      const avgPow = neighbors.reduce((acc, s) => acc + getSectConventionalPower(s.id), 0) / neighbors.length;
      if (avgPow > 0 && myPow > avgPow) advBonus = Math.min(30, Math.round(((myPow / avgPow) - 1) * 35));
    }
    sect.aggressiveness = GameUtils.clamp(selfish + styleBonus + advBonus + declineBonus, 5, 100);
  }

  // ================= 信息迷雾 & 野外神识估测 =================
  function getSectEntryCheck(sectId) {
    const p = ctx.state.player;
    const sect = getSect(sectId);
    if (!sect || !sect.alive) return { ok: false, reasons: ['宗门已覆灭'], tribute: 0 };
    const reasons = [];
    if (p.sectId === sect.id) return { ok: false, reasons: ['你已在本宗修行'], tribute: 0 };
    if (p.sectId) reasons.push('需先退出当前宗门');
    if (sect.blacklisted) reasons.push('已被本宗拉黑追杀');
    else if (sect.affinity < 0) reasons.push(`好感度需 ≥ 0（当前 ${sect.affinity}）`);

    // 1. 物理抵达山门格
    if (p.regionId !== sect.regionId || p.tileIndex !== sect.homeTileIndex) {
      reasons.push(`需亲身抵达【${sect.name}】山门地块`);
    }

    // 2. 梯队境界 / 灵根门槛（兼顾宗门自定义招新政策）
    const policy = sect.recruitPolicy || defaultRecruitPolicy(sect.tier);
    const rootOrder = { wei: 0, zhen: 1, yi: 2, tian: 3 };
    const rootNames = { wei: '伪灵根', zhen: '真灵根', yi: '异灵根', tian: '天灵根' };
    const isGenius = p.spiritRoot.tier === 'tian' || p.spiritRoot.tier === 'yi';
    if (p.realmIndex < (policy.minRealm || 0)) {
      reasons.push(`该宗门招新最低境界要求【${GameConfig.REALMS[policy.minRealm].name}期】`);
    }
    if ((rootOrder[p.spiritRoot.tier] || 0) < (rootOrder[policy.minRootTier] || 0)) {
      reasons.push(`该宗门招新要求灵根品级 ≥【${rootNames[policy.minRootTier]}】`);
    }
    if (sect.tier === 1) {
      if (p.spiritRoot.tier === 'wei' && p.realmIndex < 1) reasons.push('伪灵根入二流小派需达【筑基期】');
    } else if (sect.tier === 2) {
      if (!(p.realmIndex >= 2 || (isGenius && p.realmIndex >= 1))) {
        reasons.push('一流大宗需【结丹期】（天/异灵根天才可筑基期破格录取）');
      }
    } else if (sect.tier === 3) {
      if (!(p.realmIndex >= 3 || (isGenius && p.realmIndex >= 2))) {
        reasons.push('顶级圣地需【元婴期】（天/异灵根天才可结丹期破格录取）');
      }
    }

    // 3. 正邪立场排斥 & 中立供奉
    let tribute = 0;
    if (sect.style === 'righteous' && p.morality < -20) {
      reasons.push(`正道清流拒收善恶值 < -20 的魔道修士（当前 ${p.morality}）`);
    } else if (sect.style === 'sinister' && p.morality > 30) {
      reasons.push(`诡谲魔道拒收善恶值 > 30 的正道伪君子（当前 ${p.morality}）`);
    } else if (sect.style === 'neutral') {
      tribute = sect.tier === 3 ? 3000 : (sect.tier === 2 ? 600 : 120);
      if (p.spiritStones < tribute) reasons.push(`中立势力需缴纳入门供奉 ${tribute} 灵石`);
    }

    return { ok: reasons.length === 0, reasons, tribute };
  }

  function joinSect(sectId) {
    const check = getSectEntryCheck(sectId);
    if (!check.ok) return { ok: false, msg: `未满足入宗条件：<br>• ${check.reasons.join('<br>• ')}` };
    const p = ctx.state.player;
    const sect = getSect(sectId);
    if (check.tribute > 0) p.spiritStones -= check.tribute;

    p.sectId = sect.id; p.role = '弟子'; p.loyalty = 80;
    rerankSect(sect.id, true);
    refreshSectTasks(true);
    fn.addBiography(p, `经重重考核拜入${sect.name}，任「${p.role}」。`, true);
    GE.addLog(ctx.state.year, 'sect', `【拜入仙门】${p.name}通过严苛筛选拜入${sect.name}${check.tribute > 0 ? `（献供奉 ${check.tribute} 灵石）` : ''}，获授「${p.role}」。`);
    GE.saveToStorage();
    return { ok: true, msg: `恭喜！你已正式拜入【${sect.name}】，当前职位：${p.role}。` };
  }

  function leaveSect(isBetrayal, silent = false) {
    const p = ctx.state.player;
    if (!p.sectId) return { ok: false, msg: '你本就是散修。' };
    const sect = getSect(p.sectId);
    if (sect && sect.saintChildId === 'player') sect.saintChildId = null;
    if (p.expeditionId) {
      const exp = (ctx.state.expeditions || []).find(e => e.id === p.expeditionId);
      if (exp) exp.hasPlayer = false;
      p.expeditionId = null;
    }
    p.activeMissions = [];
    p.sectId = null; p.role = '散修';
    p.sectContribution = 0;
    if (sect && sect.alive) rerankSect(sect.id, true);

    if (isBetrayal) {
      const stolen = Math.round((180 + GameUtils.randInt(50, 200)) * (sect.tier === 3 ? 8 : (sect.tier === 2 ? 3 : 1)));
      p.spiritStones += stolen;
      p.morality = GameUtils.clamp(p.morality - 30, -100, 100);
      sect.affinity = GameUtils.clamp(sect.affinity - 80, -100, 100);
      sect.blacklisted = sect.affinity < -30;
      fn.addBiography(p, `洗劫${sect.name}灵石并叛出山门，原宗贡献清零并遭追杀。`, true);
      if (!silent) GE.addLog(ctx.state.year, 'player', `【叛出宗门】${p.name}洗劫${sect.name} ${stolen} 灵石后叛逃，原宗贡献清零！`);
      GE.saveToStorage();
      return { ok: true, msg: `你叛出${sect.name}掠走 ${stolen} 灵石！原宗好感 -80，贡献度已清零，并遭追杀！` };
    } else {
      sect.affinity = GameUtils.clamp(sect.affinity - 20, -100, 100);
      if (sect.affinity < -30) sect.blacklisted = true;
      fn.addBiography(p, `和平辞别${sect.name}，原宗贡献结清并重归散修之列。`);
      if (!silent) GE.addLog(ctx.state.year, 'sect', `【和平退宗】${p.name}辞别${sect.name}，贡献度已清零，重归散修。`);
      GE.saveToStorage();
      return { ok: true, msg: `你和平退出${sect.name}（该宗好感 -20，原宗贡献度已清零）。` };
    }
  }

  function canPlayerFoundSect() {
    const p = ctx.state.player;
    if (!p.alive || p.sectId) return { ok: false, reason: '需处于散修状态' };
    if (p.realmIndex < 3) return { ok: false, reason: '需达到【元婴期】及以上' };
    if (p.spiritStones < GameConfig.FOUND_SECT_COST) return { ok: false, reason: `需 ${GameUtils.formatNumber(GameConfig.FOUND_SECT_COST)} 灵石` };
    const tile = GE.getTile(p.regionId, p.tileIndex);
    if (!tile || (tile.type !== 'wild' && tile.type !== 'vein') || tile.owner) return { ok: false, reason: '需位于无主荒野或无主灵脉格' };
    return { ok: true };
  }

  function foundPlayerSect(sectName, sectColor) {
    const check = canPlayerFoundSect();
    if (!check.ok) return { ok: false, msg: check.reason };
    const p = ctx.state.player;
    const cleanName = (sectName || '').trim().slice(0, 10);
    if (!cleanName) return { ok: false, msg: '请输入宗门名称。' };
    if (ctx.state.sects.some(s => s.name === cleanName && s.alive)) return { ok: false, msg: '九州已有同名宗门。' };

    p.spiritStones -= GameConfig.FOUND_SECT_COST;
    const rCfg = GE.getRegionConfig(p.regionId);
    const tile = GE.getTile(p.regionId, p.tileIndex);
    const tier = p.realmIndex >= 4 ? 2 : 1;

    const newSect = {
      id: GameUtils.nextId('psect'), name: cleanName, tier,
      tierName: tier === 2 ? '一流大宗' : '二流小派',
      style: p.morality >= 20 ? 'righteous' : (p.morality <= -20 ? 'sinister' : 'neutral'),
      styleLabel: p.morality >= 20 ? '正道清流' : (p.morality <= -20 ? '诡谲魔道' : '中立道统'),
      color: sectColor || GameConfig.SECT_COLORS[0],
      regionId: p.regionId, homeTileIndex: p.tileIndex,
      servants: 150, treasury: 2000, aggressiveness: 40,
      traitText: '玩家道统（均衡发展）',
      desc: `由${p.name}于${rCfg.name}${tile.name}创立的新兴宗门。`,
      combatMult: 1.0, cultSpeedMult: 1.0, breakthroughBonus: 0, secretGainMult: 1.0, secretRiskMult: 1.0, salaryMult: 1.0,
      extraLoyalty: 10, loyaltyRange: [60, 95], moralityBias: 0,
      affinity: 100, blacklisted: false, pursuitCooldown: 0, intelUnlocked: true, arrayLevel: 1, arrayShattered: false, alive: true, fiscalDeficit: false, isPlayerFounded: true,
      saintChildId: null, saintCooldown: 0, annihilationWarWith: null,
      suzerainId: null,
      recruitPolicy: defaultRecruitPolicy(tier),
      vault: defaultSectVault(tier, false),
      halls: defaultSectHalls()
    };

    tile.type = 'sect'; tile.sectId = newSect.id; tile.name = cleanName; tile.desc = newSect.desc; tile.owner = newSect.id;
    ctx.state.sects.push(newSect);
    p.sectId = newSect.id; p.role = '掌门'; p.loyalty = 100;

    for (let i = 0; i < 2; i++) {
      ctx.state.npcs.push(fn.createNpc({ sectId: newSect.id, realmIndex: 0, subStage: 0, age: GameUtils.randInt(14, 18), role: '弟子', regionId: p.regionId, tileIndex: p.tileIndex }));
    }
    GE.rebuildSpatialIndex();
    fn.addBiography(p, `于${rCfg.name}开宗立派，创立【${cleanName}】并任掌门。`, true);
    fn.addChronicle(p.regionId, `【开宗立派】${p.name}于${rCfg.name}创立【${cleanName}】，一方新势力崛起！`);
    GE.addLog(ctx.state.year, 'sect', `【开宗立派】${p.name}耗资 ${GameUtils.formatNumber(GameConfig.FOUND_SECT_COST)} 灵石，创立【${cleanName}】！`);
    GE.saveToStorage();
    return { ok: true, msg: `恭喜道友！你已在${rCfg.name}成功创立【${cleanName}】！` };
  }

  function expelSectDisciple(npcId) {
    const p = ctx.state.player;
    if (!p.sectId || p.role !== '掌门') return { ok: false, msg: '仅本宗掌门有权逐出弟子。' };
    const npc = ctx.state.npcs.find(n => n.id === npcId && n.sectId === p.sectId);
    if (!npc) return { ok: false, msg: '该修士并非本宗成员。' };
    if (npc.isSecludedAncestor) return { ok: false, msg: '太上老祖不可被逐出！' };

    const sect = getSect(p.sectId);
    if (sect.saintChildId === npc.id) sect.saintChildId = null;
    ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== npc.id);
    npc.sectId = null; npc.role = '散修'; npc.loyalty = 0;
    npc.formerSectTitle = `原${sect.name}门人（被掌门逐出）`;
    const rr = fn.getRandomRogueLocation(sect.regionId);
    npc.regionId = rr.regionId; npc.tileIndex = rr.tileIndex;
    ctx.state.rogueNpcs.push(npc);
    GE.rebuildSpatialIndex();
    fn.addBiography(npc, `被${sect.name}掌门${p.name}逐出山门，沦为散修。`, true);
    GE.addLog(ctx.state.year, 'sect', `【清理门户】${sect.name}掌门${p.name}将${npc.name}逐出山门。`);
    return { ok: true, msg: `已将「${npc.name}」逐出${sect.name}！` };
  }

  function canPlayerExpeditionClaim(regionId, tileIndex) {
    const p = ctx.state.player;
    if (!p.sectId || p.role !== '掌门') return { ok: false, reason: '仅掌门可发动远征插旗' };
    const sect = getSect(p.sectId);
    if (!sect || regionId !== sect.regionId) return { ok: false, reason: '需同洲无主灵脉' };
    const tile = GE.getTile(regionId, tileIndex);
    if (!tile || tile.type !== 'vein' || tile.owner || tile.fixedNeutral) return { ok: false, reason: '仅可向同洲无主灵脉远征插旗' };

    const owned = getSectOwnedTiles(sect.id).filter(o => o.regionId === regionId);
    const isAdj = owned.some(o => GE.getNeighborIndices(o.tileIndex).includes(tileIndex));
    if (isAdj) return { ok: false, reason: '相邻地块可直接普通插旗' };

    const regTiles = GE.getRegionTiles(regionId);
    const hasAdjUnowned = owned.some(o => GE.getNeighborIndices(o.tileIndex).some(ni => regTiles[ni] && !regTiles[ni].fixedNeutral && !regTiles[ni].owner));
    const rCfg = GE.getRegionConfig(regionId);
    const hubAdj = owned.some(o => {
      const nb = GE.getNeighborIndices(o.tileIndex);
      return nb.includes(rCfg.market.idx) || nb.includes(rCfg.teleportIdx);
    });
    if (!hasAdjUnowned || hubAdj) return { ok: true };
    return { ok: false, reason: '需四面无相邻无主地，或先控制坊市/传送阵旁领地' };
  }

  function playerClaimAdjacentTile(regionId, tileIndex, isExpedition = false) {
    const p = ctx.state.player;
    if (!p.sectId || p.role !== '掌门') return { ok: false, msg: '仅宗门掌门可直接插旗占地。' };
    const sect = getSect(p.sectId);
    if (regionId !== sect.regionId) return { ok: false, msg: '仅可向同洲无主地块插旗！' };
    const tile = GE.getTile(regionId, tileIndex);
    if (!tile || tile.fixedNeutral || tile.owner) return { ok: false, msg: '该地块不可占领或已有归属。' };
    const baseClaimCost = 150 * (sect.tier === 3 ? 20 : (sect.tier === 2 ? 5 : 1));
    let claimCost = baseClaimCost;

    if (isExpedition) {
      const expChk = canPlayerExpeditionClaim(regionId, tileIndex);
      if (!expChk.ok) return { ok: false, msg: expChk.reason };
      claimCost = baseClaimCost * 2;
    } else {
      const owned = getSectOwnedTiles(sect.id).filter(o => o.regionId === regionId);
      if (!owned.some(o => GE.getNeighborIndices(o.tileIndex).includes(tileIndex))) return { ok: false, msg: '仅可占领相邻无主地块！' };
    }

    if (sect.treasury < claimCost) return { ok: false, msg: `宗门底蕴不足 ${claimCost} 灵石！` };
    sect.treasury -= claimCost; tile.owner = sect.id;
    const tScaleClaim = sect.tier === 1 ? 0.25 : (sect.tier === 2 ? 0.6 : 1.0);
    const claimContrib = Math.max(5, Math.round((tile.type === 'vein' ? 80 : 40) * tScaleClaim));
    p.sectContribution = (p.sectContribution || 0) + claimContrib;
    GE.addLog(ctx.state.year, 'sect', `【${isExpedition ? '远征插旗' : '开疆拓土'}】${sect.name}掌门${p.name}耗 ${claimCost} 底蕴占领${GE.getRegionConfig(regionId).name}·${tile.name}（获贡献 +${claimContrib}）！`);
    if (isExpedition) GE.saveToStorage();
    return { ok: true, msg: `成功${isExpedition ? '远征插旗' : '插旗'}占领【${tile.name}】，宗门贡献 <b>+${claimContrib}</b>！` };
  }

  // ================= 格子化“粘格子”军团行军攻防战 (state.expeditions) =================
  function haveSharedTerritoryRegion(sectAId, sectBId) {
    if (!sectAId || !sectBId) return false;
    const regsA = new Set(getSectOwnedTiles(sectAId).map(o => o.regionId));
    return getSectOwnedTiles(sectBId).some(o => regsA.has(o.regionId));
  }

  function demandVassalSubmission(targetSectId) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') return { ok: false, msg: '仅本宗掌门可遣使招降他宗！' };
    const mySect = getSect(p.sectId);
    const tgt = getSect(targetSectId);
    if (!mySect || !tgt || !tgt.alive || tgt.id === mySect.id) return { ok: false, msg: '目标宗门无效。' };
    if (!haveSharedTerritoryRegion(mySect.id, tgt.id)) return { ok: false, msg: '仅可向在任一大洲共域/接壤的势力遣使招降！' };
    if (tgt.suzerainId === mySect.id) return { ok: false, msg: `${tgt.name}已是我宗附庸。` };
    if (tgt.suzerainId) return { ok: false, msg: `${tgt.name}已臣服于他宗，需先击溃其宗主或通过战争迫降。` };
    const myPow = getSectConventionalPower(mySect.id);
    const tgtPow = getSectConventionalPower(tgt.id);
    if (myPow <= tgtPow * 1.5) return { ok: false, msg: `遣使招降需我方常规战力 > 对方 1.5 倍（当前 ${GameUtils.formatNumber(myPow)} vs ${GameUtils.formatNumber(tgtPow)}）！` };

    if (tgtPow * 1.5 < myPow && Math.random() < 0.78) {
      tgt.suzerainId = mySect.id;
      if (mySect.annihilationWarWith === tgt.id) mySect.annihilationWarWith = null;
      if (tgt.annihilationWarWith === mySect.id) tgt.annihilationWarWith = null;
      setSectRelation(mySect.id, tgt.id, '同盟');
      tgt.affinity = Math.max(tgt.affinity, 20);
      fn.disbandExpeditionsBetween(mySect.id, tgt.id);
      GE.addLog(ctx.state.year, 'sect', `【八方来朝】${tgt.name}慑于${mySect.name}赫赫神威，正式纳贡称臣成为附庸（年贡 25% 净产），在途军团已全数撤回！`);
      fn.addChronicle(mySect.regionId, `【势压群雄】${tgt.name}向${mySect.name}递交降书，纳贡称臣！`);
      GE.saveToStorage();
      return { ok: true, msg: `【${tgt.name}】掌门权衡利弊后慨然递上降书，从此成为我宗附庸（年上贡 25% 净产并结盟协防），双方在途军团已撤回！` };
    }
    setSectRelation(mySect.id, tgt.id, '血仇');
    GE.addLog(ctx.state.year, 'sect', `【拒降决裂】${tgt.name}宁死不屈拒绝${mySect.name}招降，两宗结为血仇！`);
    GE.saveToStorage();
    return { ok: true, msg: `【${tgt.name}】傲骨嶙峋拒绝归附，两宗撕破脸皮结为【血仇】！` };
  }

  function offerVassalSubmission(targetSectId, offerMode = 'stones') {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') return { ok: false, msg: '仅本宗掌门可决定纳贡称臣！' };
    const mySect = getSect(p.sectId);
    const suz = getSect(targetSectId);
    if (!mySect || !suz || !suz.alive || suz.id === mySect.id) return { ok: false, msg: '目标宗门无效。' };
    if (suz.suzerainId) return { ok: false, msg: `【${suz.name}】自身亦乃他宗附庸，无权受降，请向其宗主递交降表！` };

    const rel = getSectRelation(mySect.id, suz.id);
    const isAtWar = rel === '血仇' || mySect.annihilationWarWith === suz.id || suz.annihilationWarWith === mySect.id;
    if (!haveSharedTerritoryRegion(mySect.id, suz.id) && !isAtWar) {
      return { ok: false, msg: '仅可向同洲共域或正处于血仇交战之敌宗纳贡称臣！' };
    }
    const myPow = getSectConventionalPower(mySect.id);
    const suzPow = getSectConventionalPower(suz.id);
    if (suzPow <= myPow && !isAtWar) {
      return { ok: false, msg: `对方常规战力（${GameUtils.formatNumber(suzPow)}）尚未胜过我宗（${GameUtils.formatNumber(myPow)}），无须屈膝称臣。` };
    }

    const isAnnih = mySect.annihilationWarWith === suz.id || suz.annihilationWarWith === mySect.id;
    let peaceFeeMsg = '';
    if (isAnnih) {
      if (offerMode === 'tile') {
        const cedeCandidates = getSectOwnedTiles(mySect.id).filter(o => o.tile.type !== 'sect');
        if (cedeCandidates.length === 0) {
          return { ok: false, msg: '灭门血仇下割地称臣需至少拥有 1 块非山门领地可割让，请改以赔付 30% 国库底蕴称臣！' };
        }
        const ceded = cedeCandidates[0];
        ceded.tile.owner = suz.id;
        peaceFeeMsg = `并割让【${ceded.tile.name}】以解灭门死仇`;
      } else {
        const indemnity = Math.floor((mySect.treasury || 0) * 0.30);
        if (mySect.treasury < Math.max(500, indemnity)) {
          return { ok: false, msg: '灭门血仇下称臣须赔付 30% 国库底蕴（不少于 500 灵石）或割让 1 块外围领地！' };
        }
        mySect.treasury -= indemnity;
        suz.treasury = Math.min(50000000, suz.treasury + indemnity);
        peaceFeeMsg = `并赔付 30% 国库底蕴（${GameUtils.formatNumber(indemnity)} 灵石）赎罪`;
      }
    }

    mySect.suzerainId = suz.id;
    if (mySect.annihilationWarWith === suz.id) mySect.annihilationWarWith = null;
    if (suz.annihilationWarWith === mySect.id) suz.annihilationWarWith = null;
    setSectRelation(mySect.id, suz.id, '同盟');
    suz.affinity = Math.max(suz.affinity, 15);
    const recalled = fn.disbandExpeditionsBetween(mySect.id, suz.id);
    GE.addLog(ctx.state.year, 'sect', `【忍辱称臣】${mySect.name}向${suz.name}递交降表纳贡停战${peaceFeeMsg}，双方 ${recalled} 支在途攻城军团已立刻撤回！`);
    GE.saveToStorage();
    return { ok: true, msg: `你忍辱向【${suz.name}】纳贡称臣（每年上缴 25% 净产）${peaceFeeMsg}，双方即刻停战结盟，在途进攻军团已全数撤回！` };
  }

  function proposeSectPeace(targetSectId, offerMode = 'stones') {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || (p.role !== '掌门' && p.role !== '太上长老' && p.role !== '长老')) {
      return { ok: false, msg: '仅掌门、太上长老或长老可出使议和！' };
    }
    const mySect = getSect(p.sectId);
    const tgt = getSect(targetSectId);
    if (!mySect || !tgt || !tgt.alive || tgt.id === mySect.id) return { ok: false, msg: '目标宗门无效。' };
    const rel = getSectRelation(mySect.id, tgt.id);
    const isAnnih = mySect.annihilationWarWith === tgt.id || tgt.annihilationWarWith === mySect.id;
    if (rel !== '血仇' && rel !== '交恶' && !isAnnih) {
      return { ok: false, msg: `与【${tgt.name}】并未处于敌对交战状态。` };
    }

    const myPow = getSectConventionalPower(mySect.id);
    const tgtPow = getSectConventionalPower(tgt.id);
    const leaderTgt = getSectMembers(tgt.id, false).find(m => m.role === '掌门' && !m.isSecludedAncestor);
    const envoyBonus = (p.realmIndex >= 4 ? 0.15 : 0.05) + (leaderTgt && GE.getNpcBond(leaderTgt.id) >= 40 ? 0.25 : 0);

    let payMsg = '';
    if (isAnnih) {
      // 灭门战硬门槛：必须割让至少 1 块非山门领地或赔付 30% 底蕴
      if (offerMode === 'tile') {
        const cedeCandidates = getSectOwnedTiles(mySect.id).filter(o => o.tile.type !== 'sect');
        if (cedeCandidates.length === 0) return { ok: false, msg: '灭门战割地求和需至少拥有 1 块非山门外围领地！' };
        const acceptProb = GameUtils.clamp(0.65 + envoyBonus, 0.30, 0.95);
        if (Math.random() > acceptProb) {
          return { ok: true, accepted: false, msg: `【${tgt.name}】执意雪耻，拒绝了割地停战请求（下次提高境界/私交再试）！` };
        }
        const ceded = cedeCandidates[0];
        ceded.tile.owner = tgt.id;
        payMsg = `割让【${ceded.tile.name}】`;
      } else {
        const indemnity = Math.max(500, Math.floor((mySect.treasury || 0) * 0.30));
        if (mySect.treasury < indemnity) {
          return { ok: false, msg: `灭门血战求和须赔付 30% 底蕴（${GameUtils.formatNumber(indemnity)} 灵石）或选择割让外围领地！` };
        }
        const acceptProb = GameUtils.clamp((myPow >= tgtPow * 0.8 ? 0.65 : 0.45) + envoyBonus, 0.25, 0.95);
        if (Math.random() > acceptProb) {
          return { ok: true, accepted: false, msg: `【${tgt.name}】拒不接受赔款和解，高呼血债血偿！` };
        }
        mySect.treasury -= indemnity;
        tgt.treasury = Math.min(50000000, tgt.treasury + indemnity);
        payMsg = `赔付底蕴 ${GameUtils.formatNumber(indemnity)} 灵石`;
      }
    } else {
      const indemnity = Math.min(mySect.treasury, Math.max(300, Math.floor((mySect.treasury || 0) * 0.10)));
      const acceptProb = GameUtils.clamp((myPow >= tgtPow * 0.7 ? 0.72 : 0.50) + envoyBonus, 0.30, 0.95);
      if (Math.random() > acceptProb) {
        return { ok: true, accepted: false, msg: `【${tgt.name}】使节冷笑拂袖，暂未答应停战！` };
      }
      mySect.treasury -= indemnity;
      tgt.treasury = Math.min(50000000, tgt.treasury + indemnity);
      payMsg = indemnity > 0 ? `奉上停战礼金 ${GameUtils.formatNumber(indemnity)} 灵石` : '诚意议和';
    }

    if (mySect.annihilationWarWith === tgt.id) mySect.annihilationWarWith = null;
    if (tgt.annihilationWarWith === mySect.id) tgt.annihilationWarWith = null;
    setSectRelation(mySect.id, tgt.id, '中立');
    tgt.affinity = Math.max(tgt.affinity, -10);
    const recalled = fn.disbandExpeditionsBetween(mySect.id, tgt.id);
    GE.addLog(ctx.state.year, 'sect', `【化干戈为玉帛】${mySect.name}${p.role}${p.name}出使${tgt.name}，${payMsg}重归中立，双方 ${recalled} 支在途攻城军团已立刻撤回！`);
    GE.saveToStorage();
    return { ok: true, accepted: true, msg: `【${tgt.name}】已接受和议（${payMsg}）！两宗重归【中立】，双方在途攻城军团已全数撤回！` };
  }

  function proposeSectAlliance(targetSectId) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || (p.role !== '掌门' && p.role !== '太上长老' && p.role !== '长老')) {
      return { ok: false, msg: '仅掌门、太上长老或长老可出使缔盟！' };
    }
    const mySect = getSect(p.sectId);
    const tgt = getSect(targetSectId);
    if (!mySect || !tgt || !tgt.alive || tgt.id === mySect.id) return { ok: false, msg: '目标宗门无效。' };
    const rel = getSectRelation(mySect.id, tgt.id);
    if (rel === '同盟' || isVassalOrSuzerain(mySect.id, tgt.id)) return { ok: false, msg: '两宗已是同盟或藩属宗主关系。' };
    if (rel === '血仇' || mySect.annihilationWarWith === tgt.id) return { ok: false, msg: '两宗正处血仇交战，须先议和停战方可再谈结盟！' };
    if (tgt.affinity < 0) return { ok: false, msg: `【${tgt.name}】对你的私交/门派亲密度过低（需 ≥ 0，当前 ${tgt.affinity}），不愿结盟！` };
    if ((mySect.style === 'righteous' && tgt.style === 'sinister') || (mySect.style === 'sinister' && tgt.style === 'righteous')) {
      return { ok: false, msg: '正魔两道理念水火不容，难以正式立盟！' };
    }
    const leaderTgt = getSectMembers(tgt.id, false).find(m => m.role === '掌门' && !m.isSecludedAncestor);
    const myPow = getSectConventionalPower(mySect.id);
    const tgtPow = getSectConventionalPower(tgt.id);
    const acceptProb = GameUtils.clamp(0.45 + (myPow >= tgtPow * 0.7 ? 0.25 : 0) + (p.realmIndex >= 4 ? 0.12 : 0) + (leaderTgt && GE.getNpcBond(leaderTgt.id) >= 40 ? 0.20 : 0), 0.20, 0.95);
    if (Math.random() > acceptProb) {
      return { ok: true, accepted: false, msg: `【${tgt.name}】婉拒结盟，言称需再观贵宗实力与诚意。` };
    }
    setSectRelation(mySect.id, tgt.id, '同盟');
    tgt.affinity = GameUtils.clamp(tgt.affinity + 15, -100, 100);
    GE.addLog(ctx.state.year, 'sect', `【盟约既定】${mySect.name}与${tgt.name}正式缔结攻守同盟！`);
    GE.saveToStorage();
    return { ok: true, accepted: true, msg: `祝贺！与【${tgt.name}】正式缔结【同盟】，战时互借通行且可发兵互相协防！` };
  }

  function breakSectAlliance(targetSectId) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') return { ok: false, msg: '仅本宗掌门可单方解除同盟契约！' };
    const mySect = getSect(p.sectId);
    const tgt = getSect(targetSectId);
    if (!mySect || !tgt || !tgt.alive) return { ok: false, msg: '目标宗门无效。' };
    if (getSectRelation(mySect.id, tgt.id) !== '同盟') return { ok: false, msg: '双方并未结盟。' };
    setSectRelation(mySect.id, tgt.id, '中立');
    tgt.affinity = GameUtils.clamp((tgt.affinity || 0) - 35, -100, 100);
    GE.addLog(ctx.state.year, 'sect', `【背盟废约】${mySect.name}掌门${p.name}宣布解除与${tgt.name}的同盟盟约（对方好感 -35）！`);
    GE.saveToStorage();
    return { ok: true, msg: `已正式解除与【${tgt.name}】的同盟关系（双方好感 -35）。` };
  }

  function levyVassalGenius(vassalSectId) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') return { ok: false, msg: '仅宗主国掌门可征调附庸天骄入宗！' };
    const mySect = getSect(p.sectId);
    const vas = getSect(vassalSectId);
    if (!mySect || !vas || !vas.alive || vas.suzerainId !== mySect.id) {
      return { ok: false, msg: `【${vas ? vas.name : '目标'}】并非本宗附庸国！` };
    }
    const cdRem = Math.max(0, 20 - (ctx.state.year - (vas.lastLevyYear || -30)));
    if (cdRem > 0) {
      return { ok: false, msg: `征调附庸天骄每 20 年仅限 1 次，还需等待 ${cdRem} 年！` };
    }
    const members = getSectMembers(mySect.id, true);
    if (members.length >= GameConfig.SECT_HARD_CAP) {
      return { ok: false, msg: `本宗人数已达 ${GameConfig.SECT_HARD_CAP} 人硬上限，无法再接收弟子！` };
    }
    const candidates = ctx.state.npcs.filter(n =>
      n.sectId === vas.id && !n.isSecludedAncestor && n.role === '弟子' &&
      n.spiritRoot && (n.spiritRoot.tier === 'tian' || n.spiritRoot.tier === 'yi')
    ).sort((a, b) => (b.spiritRoot.tier === 'tian' ? 2 : 1) - (a.spiritRoot.tier === 'tian' ? 2 : 1) || a.age - b.age);

    let genius = candidates[0];
    if (!genius) {
      const fTier = Math.random() < 0.35 ? 'tian' : 'yi';
      genius = fn.createNpc({
        sectId: mySect.id, realmIndex: 0, subStage: GameUtils.randInt(1, 3),
        age: GameUtils.randInt(15, 22), role: '弟子', forcedRootTier: fTier,
        regionId: mySect.regionId, tileIndex: mySect.homeTileIndex
      });
      fn.registerKnownName(genius);
      ctx.state.npcs.push(genius);
    } else {
      if (vas.saintChildId === genius.id) vas.saintChildId = null;
      genius.sectId = mySect.id;
      genius.role = '弟子';
      genius.loyalty = 70;
      genius.regionId = mySect.regionId;
      genius.tileIndex = mySect.homeTileIndex;
    }
    vas.lastLevyYear = ctx.state.year;
    vas.affinity = GameUtils.clamp((vas.affinity || 0) - 10, -100, 100);
    rerankSect(mySect.id, true);
    GE.rebuildSpatialIndex();
    fn.addBiography(genius, `作为${vas.name}质子天骄被宗主【${mySect.name}】征调拜入山门。`, true);
    GE.addLog(ctx.state.year, 'sect', `【附庸贡才】${mySect.name}从附庸国${vas.name}征调年轻【${genius.spiritRoot.name}】天骄「${genius.name}」入宗栽培！`);
    GE.saveToStorage();
    return { ok: true, msg: `已从附庸国【${vas.name}】成功征调【${genius.spiritRoot.subtypeName}】年轻才俊「<b>${genius.name}</b>」拜入本宗！` };
  }

  function declareIndependence() {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') return { ok: false, msg: '仅本宗掌门可宣布独立！' };
    const mySect = getSect(p.sectId);
    if (!mySect || !mySect.suzerainId) return { ok: false, msg: '本宗并未依附任何宗主国。' };
    const suz = getSect(mySect.suzerainId);
    mySect.suzerainId = null;
    if (suz && suz.alive) {
      setSectRelation(mySect.id, suz.id, '血仇');
      suz.affinity = -100;
      GE.addLog(ctx.state.year, 'sect', `【举旗独立】${mySect.name}掌门${p.name}撕毁附庸降表，宣布脱离${suz.name}自立！`);
      fn.addChronicle(mySect.regionId, `【抗霸自立】${mySect.name}不再受${suz.name}节制，两宗彻底决裂！`);
    }
    GE.saveToStorage();
    return { ok: true, msg: `本宗已正式断绝附庸进贡，恢复独立自主（与原宗主结为【血仇】）！` };
  }

  function refreshSectTasks(force = false) {
    const p = ctx.state.player;
    if (!p.sectId) { ctx.state.sectTasks = []; return []; }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) { ctx.state.sectTasks = []; return []; }
    if (!force && ctx.state.sectTasks && ctx.state.sectTasks.length > 0 && ctx.state.year === ctx.state.lastTaskRefreshYear) return ctx.state.sectTasks;

    const regTiles = GE.getRegionTiles(sect.regionId);
    const rCfg = GE.getRegionConfig(sect.regionId);
    const ownedInReg = getSectOwnedTiles(sect.id).filter(o => o.regionId === sect.regionId);
    const nearIdxSet = new Set();
    for (const o of ownedInReg) {
      nearIdxSet.add(o.tileIndex);
      for (const nb of GE.getNeighborIndices(o.tileIndex)) nearIdxSet.add(nb);
    }
    const patrolTiles = [];
    for (const idx of nearIdxSet) {
      const t = regTiles[idx];
      if (t && !t.fixedNeutral && (t.type === 'wild' || t.type === 'vein' || idx !== sect.homeTileIndex)) {
        patrolTiles.push({ idx, tile: t });
      }
    }
    if (patrolTiles.length === 0) {
      regTiles.forEach((t, idx) => { if (t.type === 'wild' || t.type === 'vein') patrolTiles.push({ idx, tile: t }); });
    }

    const enemySects = ctx.state.sects.filter(s => s.alive && s.id !== sect.id && s.regionId === sect.regionId && getSectRelation(sect.id, s.id) === '血仇');
    const hallB = getSectHallBonuses(sect);
    const mult = 1 + (hallB.waiwuTaskBonus || 0);
    const myBasePow = Math.max(20, GameConfig.REALMS[p.realmIndex].basePower * (1 + p.subStage * 0.25));
    const claimedIds = new Set((p.activeMissions || []).map(m => m.id));
    const tierBases = sect.tier === 3
      ? { n1: 60, n2: 50, n3: 40, h1: 150, h2: 240 }
      : (sect.tier === 2
        ? { n1: 18, n2: 15, n3: 12, h1: 48, h2: 80 }
        : { n1: 5, n2: 4, n3: 3, h1: 14, h2: 26 });

    const getTaskGradeTag = (realmIdx, supreme = false) => {
      const rLabel = GameConfig.REALMS[realmIdx] ? GameConfig.REALMS[realmIdx].name : '未知';
      if (supreme) return `[绝危 · 推荐${rLabel}期]`;
      const tierTxt = realmIdx <= 1 ? '凡阶' : (realmIdx === 2 ? '灵阶' : (realmIdx <= 4 ? '地阶' : (realmIdx <= 6 ? '天阶' : '绝危')));
      return `[${tierTxt} · 推荐${rLabel}期]`;
    };

    const tasks = [];
    // 常规委托 1（2项同阶常规之一）：领地及接壤清剿/巡防（收敛至宗门周边1格）
    if (patrolTiles.length > 0) {
      const pick = patrolTiles[GameUtils.randInt(0, patrolTiles.length - 1)];
      const isBandit = Math.random() < 0.55;
      tasks.push({
        id: GameUtils.nextId('task'), type: isBandit ? 'clear_bandits' : 'patrol_border', isOverTier: false,
        targetRealmIndex: p.realmIndex, dangerPower: Math.round(myBasePow * 0.90),
        title: `${getTaskGradeTag(p.realmIndex)}${isBandit ? '清剿' : '巡视'}【${pick.tile.name}】${isBandit ? '盘踞劫修' : '护界阵眼'}`,
        desc: `前往本宗周边【${rCfg.name} · ${pick.tile.name}】${isBandit ? '剿灭滋事劫匪' : '排查窥伺与加固巡防'}。`,
        targetRegionId: sect.regionId, targetTileIndex: pick.idx,
        rewardContrib: Math.round(tierBases.n1 * mult), rewardInsight: 5,
        rewardStones: Math.round(32 * GameConfig.REALMS[p.realmIndex].priceMult),
        rewardPojing: 0, rewardSuixiShards: 0, rewardDaoMarks: 0, claimed: false
      });
    }

    // 常规委托 2（2项同阶常规之一）：护送灵材至坊市（炼气期>2格配备商队代步）
    const marketDist = GE.getManhattanDistance(sect.homeTileIndex, rCfg.market.idx);
    const hasCaravanShuttle = p.realmIndex === 0 && marketDist > 2;
    tasks.push({
      id: GameUtils.nextId('task'), type: 'escort_stones', isOverTier: false,
      targetRealmIndex: p.realmIndex, dangerPower: Math.round(myBasePow * 0.75),
      hasCaravanShuttle,
      title: `${getTaskGradeTag(p.realmIndex)}【商路外务】护送灵材往【${rCfg.market.name}】`,
      desc: `押运宗门采买灵材赴本洲坊市交割${hasCaravanShuttle ? '（宗门配发跨驿灵兽商车，赶路仅耗 1 年/格）' : ''}。`,
      targetRegionId: sect.regionId, targetTileIndex: rCfg.market.idx,
      rewardContrib: Math.round(tierBases.n3 * mult), rewardInsight: 3,
      rewardStones: Math.round(28 * GameConfig.REALMS[p.realmIndex].priceMult),
      rewardPojing: 0, rewardSuixiShards: 0, rewardDaoMarks: 0, claimed: false
    });

    // 高危·越一阶委托（targetRealmIndex = realmIndex + 1；敌宗巡防选取前线边缘地块）
    const overRealmIdx = Math.min(GameConfig.REALMS.length - 1, p.realmIndex + 1);
    const overPow = Math.round(GameConfig.REALMS[overRealmIdx].basePower * 1.15);
    if (enemySects.length > 0) {
      const foeSect = enemySects[GameUtils.randInt(0, enemySects.length - 1)];
      const foeTiles = getSectOwnedTiles(foeSect.id).filter(o => o.regionId === sect.regionId);
      const borderTile = foeTiles.find(o => o.tileIndex !== foeSect.homeTileIndex) || foeTiles[0] || { tileIndex: foeSect.homeTileIndex, tile: GE.getTile(foeSect.regionId, foeSect.homeTileIndex) };
      tasks.push({
        id: GameUtils.nextId('task'), type: 'assassinate_foe', isOverTier: true,
        targetRealmIndex: overRealmIdx, dangerPower: overPow,
        title: `${getTaskGradeTag(overRealmIdx)}袭杀「${foeSect.name}」前哨巡使`,
        desc: `潜赴血仇敌宗前沿【${rCfg.name} · ${borderTile.tile.name}】伏击敌宗高阶执事。`,
        targetRegionId: foeSect.regionId, targetTileIndex: borderTile.tileIndex,
        enemySectId: foeSect.id, enemySectName: foeSect.name,
        rewardContrib: Math.round(tierBases.h1 * mult), rewardInsight: 10,
        rewardStones: Math.round(75 * GameConfig.REALMS[p.realmIndex].priceMult),
        rewardPojing: 1, rewardSuixiShards: 1, rewardDaoMarks: 0, claimed: false
      });
    } else {
      const pickWild = patrolTiles.length > 0 ? patrolTiles[GameUtils.randInt(0, patrolTiles.length - 1)] : { idx: rCfg.secret.idx, tile: rCfg.secret };
      tasks.push({
        id: GameUtils.nextId('task'), type: 'overtier_hunt', isOverTier: true,
        targetRealmIndex: overRealmIdx, dangerPower: overPow,
        title: `${getTaskGradeTag(overRealmIdx)}镇压【${pickWild.tile.name}】越阶妖首`,
        desc: `前往【${rCfg.name} · ${pickWild.tile.name}】斩首跨一阶游荡妖魔首领。`,
        targetRegionId: sect.regionId, targetTileIndex: pickWild.idx,
        rewardContrib: Math.round(tierBases.h1 * mult), rewardInsight: 9,
        rewardStones: Math.round(68 * GameConfig.REALMS[p.realmIndex].priceMult),
        rewardPojing: 1, rewardSuixiShards: 1, rewardDaoMarks: 0, claimed: false
      });
    }

    // 绝危·越两阶委托（targetRealmIndex = realmIndex + 2；必赏洗髓残片，几率掉天地法则道韵）
    const supRealmIdx = Math.min(GameConfig.REALMS.length - 1, p.realmIndex + 2);
    const supPow = Math.round(GameConfig.REALMS[supRealmIdx].basePower * 1.25);
    const giveDao = p.realmIndex >= 3 && Math.random() < 0.40 ? 1 : 0;
    tasks.push({
      id: GameUtils.nextId('task'), type: 'supreme_hunt', isOverTier: true, isSupremeTier: true,
      targetRealmIndex: supRealmIdx, dangerPower: supPow,
      title: `${getTaskGradeTag(supRealmIdx, true)}探绝险【${rCfg.secret.name}】猎杀远古煞兽`,
      desc: `高危绝命委托：深入【${rCfg.name} · ${rCfg.secret.name}】外渊斩杀高出两阶的凶煞古兽，战力不足者切勿轻试！`,
      targetRegionId: sect.regionId, targetTileIndex: rCfg.secret.idx,
      rewardContrib: Math.round(tierBases.h2 * mult), rewardInsight: 15,
      rewardStones: Math.round(140 * GameConfig.REALMS[p.realmIndex].priceMult),
      rewardPojing: 1, rewardSuixiShards: 1, rewardDaoMarks: giveDao, claimed: false
    });

    ctx.state.sectTasks = tasks.filter(t => !claimedIds.has(t.id));
    ctx.state.lastTaskRefreshYear = ctx.state.year;
    return ctx.state.sectTasks;
  }

  function claimSectMission(taskId) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!p.sectId) return { ok: false, msg: '需先加入宗门方可接取宗门任务！' };
    if (!Array.isArray(p.activeMissions)) p.activeMissions = [];
    if (p.activeMissions.length >= 3) return { ok: false, msg: '已接取任务已达上限（最多同时接取 3 项，请先执行/交割）。' };
    const task = (ctx.state.sectTasks || []).find(t => t.id === taskId);
    if (!task) return { ok: false, msg: '该任务委托不存在或已过期。' };
    if (task.claimed || p.activeMissions.some(m => m.id === taskId)) return { ok: false, msg: '你已接取过该任务！' };

    task.claimed = true;
    const mission = {
      ...task,
      status: '进行中',
      claimedYear: ctx.state.year
    };
    p.activeMissions.push(mission);
    GE.saveToStorage();
    const targetTile = GE.getTile(mission.targetRegionId, mission.targetTileIndex);
    GE.addLog(ctx.state.year, 'player', `【接取委托】${p.name}在任务堂接下「${mission.title}」（目标：${targetTile.name}）。`);
    return {
      ok: true, mission,
      msg: `已接取【${mission.title}】（当前 ${p.activeMissions.length}/3）！请亲自赶赴【${GE.getRegionConfig(mission.targetRegionId).name} · ${targetTile.name}】点击【执行任务】！`
    };
  }

  function executeSectMission(missionId) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!p.sectId) return { ok: false, msg: '你已不在宗门之内。' };
    if (!Array.isArray(p.activeMissions)) p.activeMissions = [];
    const idx = p.activeMissions.findIndex(m => m.id === missionId);
    if (idx < 0) return { ok: false, msg: '未在你的已接取任务中找到该委托。' };
    const mission = p.activeMissions[idx];
    if (mission.status === '待交割') return { ok: false, msg: '该任务已在目标地执行完毕，请返回本宗山门交割领赏！' };

    if (p.regionId !== mission.targetRegionId || p.tileIndex !== mission.targetTileIndex) {
      const targetTile = GE.getTile(mission.targetRegionId, mission.targetTileIndex);
      return { ok: false, msg: `请先赶赴任务指定地点：【${GE.getRegionConfig(mission.targetRegionId).name} · ${targetTile.name}】！` };
    }

    const sect = getSect(p.sectId);
    const compSummary = GE.getCompanionCombatSummary(p);
    const effectivePower = (GE.calcCombatPower(p) + compSummary.bonus) * (1 + (p.combatInsight || 0) * 0.004);
    const dangerPower = Math.max(10, mission.dangerPower || GE.calcCombatPower(p));
    let successRate = mission.type === 'escort_stones'
      ? GameUtils.clamp(0.75 + (effectivePower / dangerPower - 0.8) * 0.25, 0.45, 0.98)
      : GameUtils.clamp(0.45 + (effectivePower / dangerPower - 0.85) * 0.55, 0.15, 0.96);

    const compNote = compSummary.activeCompanions.length > 0
      ? `（随行同道助战 +${GameUtils.formatNumber(compSummary.bonus)} 战力）`
      : '';

    if (Math.random() < successRate) {
      mission.status = '待交割';
      const insGain = Math.max(2, Math.round((mission.rewardInsight || 4) * 0.5));
      fn.addCombatInsight(insGain);
      GE.addLog(ctx.state.year, 'player', `【任务达成】${p.name}成功执行「${mission.title}」，实战感悟 +${insGain}，待回宗交割！`);
      GE.saveToStorage();
      return {
        ok: true, success: true, mission,
        msg: `任务行动大捷${compNote}！状态已转为【待交割】，即时获实战感悟 +${insGain}！请返回【${sect ? sect.name : '宗门'}】点击交割领取全额赏赐！`
      };
    } else {
      p.activeMissions.splice(idx, 1);
      const injYrs = GameUtils.randInt(1, 3);
      fn.applyInjury(p, injYrs);
      const stoneLoss = Math.min(p.spiritStones, Math.round(20 * GameConfig.REALMS[p.realmIndex].priceMult));
      p.spiritStones -= stoneLoss;
      if (sect) sect.affinity = GameUtils.clamp((sect.affinity || 0) - 8, -100, 100);
      GE.addLog(ctx.state.year, 'danger', `【任务失利】${p.name}执行「${mission.title}」失利败退，重伤 ${injYrs} 年、损失 ${stoneLoss} 灵石、宗门亲密度 -8！`);
      GE.saveToStorage();
      return {
        ok: true, success: false,
        msg: `行动受挫${compNote}！你不敌强敌败退，任务失败移除：<b>重伤 ${injYrs} 年</b>、遗失 ${stoneLoss} 灵石、宗门亲密度 -8！`
      };
    }
  }

  function turnInSectMission(missionId) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!p.sectId) return { ok: false, msg: '你未加入任何宗门。' };
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '所属宗门已覆灭。' };
    if (p.regionId !== sect.regionId || p.tileIndex !== sect.homeTileIndex) {
      return { ok: false, msg: `需先返回本宗山门【${sect.name}】任务堂方可交割领赏！` };
    }

    const idx = (p.activeMissions || []).findIndex(m => m.id === missionId);
    if (idx < 0) return { ok: false, msg: '未找到该待交割任务。' };
    const mission = p.activeMissions[idx];
    if (mission.status !== '待交割') return { ok: false, msg: '该任务尚未在目标地完成执行！' };

    p.activeMissions.splice(idx, 1);
    p.sectContribution = (p.sectContribution || 0) + (mission.rewardContrib || 0);
    p.spiritStones += (mission.rewardStones || 0);
    fn.addCombatInsight(mission.rewardInsight || 4);
    sect.affinity = GameUtils.clamp((sect.affinity || 0) + 6, -100, 100);

    let extraRewardText = '';
    if (mission.rewardPojing > 0) {
      const pKey = GE.getPojingKeyForRealm(p.realmIndex);
      p.pills[pKey] = (p.pills[pKey] || 0) + mission.rewardPojing;
      extraRewardText += `、<b>${GameConfig.PILLS[pKey].name} ×${mission.rewardPojing}</b>`;
    }
    if (mission.rewardSuixiShards > 0) {
      p.suixiShards = (p.suixiShards || 0) + mission.rewardSuixiShards;
      extraRewardText += `、<b>洗髓残片 ×${mission.rewardSuixiShards}</b>（现 ${p.suixiShards}/3）`;
    }
    if (mission.rewardDaoMarks > 0) {
      p.daoMarks = (p.daoMarks || 0) + mission.rewardDaoMarks;
      extraRewardText += `、<b>天地法则道韵 ×${mission.rewardDaoMarks}</b>（现 ${p.daoMarks} 枚）`;
    }

    GE.addLog(ctx.state.year, 'player', `【任务交割】${p.name}回山交割「${mission.title}」，获贡献 +${mission.rewardContrib}、灵石 +${mission.rewardStones}、宗门亲密 +6！`);
    GE.saveToStorage();
    return {
      ok: true,
      msg: `任务圆满交割！获宗门贡献 <b>+${mission.rewardContrib}</b>、灵石 <b>+${mission.rewardStones}</b>、感悟 +${mission.rewardInsight}、宗门亲密 +6${extraRewardText}！`
    };
  }

  function executeSectTask(taskId) {
    // 兼容快捷调用：若未接取则先接取再执行，已执行则尝试交割
    const p = ctx.state.player;
    const active = (p.activeMissions || []).find(m => m.id === taskId);
    if (active) {
      if (active.status === '待交割') return turnInSectMission(taskId);
      return executeSectMission(taskId);
    }
    const cRes = claimSectMission(taskId);
    if (!cRes.ok) return cRes;
    return executeSectMission(taskId);
  }

  function exchangeContribution(kindOrKey, subId = null) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId) return { ok: false, msg: '需先加入宗门方可进入宝库兑换！' };
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门已不存在。' };
    const v = ensureSectVault(sect);

    let mode = kindOrKey;
    let pillKey = subId;
    if (kindOrKey === 'pojing') {
      mode = 'pill';
      pillKey = GE.getPojingKeyForRealm(p.realmIndex);
    } else if (kindOrKey === 'xisui') {
      mode = 'pill';
      pillKey = 'xisui';
    } else if (GameConfig.PILLS && GameConfig.PILLS[kindOrKey]) {
      mode = 'pill';
      pillKey = kindOrKey;
    }

    if (mode === 'pill') {
      if (!pillKey || !GameConfig.PILLS[pillKey]) return { ok: false, msg: '未知丹药规格。' };
      const stock = v.pills[pillKey] || 0;
      if (stock <= 0) return { ok: false, msg: '宝库缺货，待贮宝堂采购！' };
      const cost = getSectExchangeCost(sect, 'pill', pillKey);
      if ((p.sectContribution || 0) < cost) return { ok: false, msg: `宗门贡献度不足（需要 ${cost}，当前 ${p.sectContribution || 0}）。` };
      v.pills[pillKey] -= 1;
      p.sectContribution -= cost;
      p.pills[pillKey] = (p.pills[pillKey] || 0) + 1;
      const pName = GameConfig.PILLS[pillKey].name;
      GE.addLog(ctx.state.year, 'player', `【宝库兑换】消耗 ${cost} 宗门贡献换取【${pName}】×1（宝库余 ${v.pills[pillKey]}）。`);
      GE.saveToStorage();
      return { ok: true, msg: `消耗 ${cost} 贡献，从宗门宝库换得 <b>${pName} ×1</b>（现存 ${p.pills[pillKey]} 枚）！` };
    }

    if (mode === 'item' || mode === 'gongfa') {
      let itemIdx = Number(subId);
      if (mode === 'gongfa') {
        itemIdx = v.items.findIndex(it => it.kind === 'gongfa' || it.type === 'gongfa');
      }
      if (!Number.isInteger(itemIdx) || itemIdx < 0 || itemIdx >= v.items.length) {
        return { ok: false, msg: '宝库缺货，待贮宝堂采购！' };
      }
      const targetItem = v.items[itemIdx];
      const cost = getSectExchangeCost(sect, 'item', targetItem);
      if ((p.sectContribution || 0) < cost) return { ok: false, msg: `宗门贡献度不足（需要 ${cost}，当前 ${p.sectContribution || 0}）。` };
      v.items.splice(itemIdx, 1);
      p.sectContribution -= cost;
      fn.addToPlayerBag(targetItem);
      GE.addLog(ctx.state.year, 'player', `【宝库兑换】消耗 ${cost} 宗门贡献换取【${targetItem.gradeName}${targetItem.name}】。`);
      GE.saveToStorage();
      return { ok: true, msg: `消耗 ${cost} 贡献，换得 <b>[${targetItem.gradeName}] ${targetItem.name}</b>（已存入储物袋）！` };
    }
    return { ok: false, msg: '未知兑换类型。' };
  }

  function getContribCashoutInfo(player = ctx.state && ctx.state.player) {
    const p = player;
    const rate = 30; // 1 贡献 = 30 灵石 (60% 折现率，严格低于捐献 70% 折算防止套利)
    if (!p || !p.alive || !p.sectId) {
      return { canCashout: false, rate, maxContrib: 0, yearCap: 0, usedThisYear: 0, remainingYearCap: 0, treasuryRoomContrib: 0, safeLine: 0, reason: '需先加入宗门方可折现贡献' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) {
      return { canCashout: false, rate, maxContrib: 0, yearCap: 0, usedThisYear: 0, remainingYearCap: 0, treasuryRoomContrib: 0, safeLine: 0, reason: '所属宗门已不存在' };
    }
    const yearCap = sect.tier === 3 ? 3000 : (sect.tier === 2 ? 800 : 200);
    if ((p.contribCashoutYear || 0) !== ctx.state.year) {
      p.contribCashoutYear = ctx.state.year;
      p.contribCashedOutThisYear = 0;
    }
    const usedThisYear = p.contribCashedOutThisYear || 0;
    const remainingYearCap = Math.max(0, yearCap - usedThisYear);
    const safeLine = getSectSafeLine(sect);
    const treasuryRoomContrib = Math.max(0, Math.floor(((sect.treasury || 0) - safeLine) / rate));
    const atHome = p.regionId === sect.regionId && p.tileIndex === sect.homeTileIndex;
    const inAnnihilationWar = Boolean(
      sect.annihilationWarWith ||
      (ctx.state.sects || []).some(other => other && other.alive && other.annihilationWarWith === sect.id)
    );

    let reason = '';
    if (!atHome) reason = '需亲临本宗山门宝库方可办理贡献折现';
    else if (sect.fiscalDeficit) reason = '宗门正处财政赤字，暂停贡献折现灵石';
    else if (inAnnihilationWar) reason = '宗门正值灭门大战非常时期，国库军资冻结禁止折现';
    else if (treasuryRoomContrib <= 0) reason = `宗门国库未高于安全底线（需保留 ${GameUtils.formatNumber(safeLine)} 底蕴）`;
    else if (remainingYearCap <= 0) reason = `今年个人折现已达本宗上限（${usedThisYear}/${yearCap} 贡献）`;
    else if ((p.sectContribution || 0) <= 0) reason = '暂无可用宗门贡献点';

    const maxContrib = reason ? 0 : Math.min(p.sectContribution || 0, remainingYearCap, treasuryRoomContrib);
    return {
      canCashout: maxContrib > 0 && !reason,
      rate,
      maxContrib,
      yearCap,
      usedThisYear,
      remainingYearCap,
      treasuryRoomContrib,
      safeLine,
      reason
    };
  }

  function exchangeContributionToStones(contribAmount) {
    const p = ctx.state && ctx.state.player;
    const info = getContribCashoutInfo(p);
    if (!info.canCashout) return { ok: false, msg: info.reason || '当前无法兑现贡献。' };
    const amt = Number(contribAmount);
    if (!Number.isInteger(amt) || amt <= 0) {
      return { ok: false, msg: '兑换贡献数量必须为正整数！' };
    }
    if (amt > info.maxContrib) {
      return { ok: false, msg: `超出当前可兑现上限（最多可兑 ${info.maxContrib} 贡献 · 需守国库安全线及年度限额 ${info.yearCap}）。` };
    }
    const sect = getSect(p.sectId);
    const stones = amt * info.rate;
    sect.treasury = Math.max(info.safeLine, (sect.treasury || 0) - stones);
    p.sectContribution = Math.max(0, (p.sectContribution || 0) - amt);
    p.contribCashoutYear = ctx.state.year;
    p.contribCashedOutThisYear = (p.contribCashedOutThisYear || 0) + amt;
    p.spiritStones = (p.spiritStones || 0) + stones;
    GE.addLog(ctx.state.year, 'player', `【贡献折现】${p.name}以 ${amt} 宗门贡献从${sect.name}宝库兑现 ${GameUtils.formatNumber(stones)} 灵石（今年已兑 ${p.contribCashedOutThisYear}/${info.yearCap}）。`);
    GE.saveToStorage();
    return { ok: true, contribSpent: amt, stonesGained: stones, msg: `消耗 <b>${amt} 贡献</b>，从宗门国库实扣并领得 <b>${GameUtils.formatNumber(stones)} 灵石</b>（今年已兑 ${p.contribCashedOutThisYear}/${info.yearCap}）！` };
  }

  function donateToSect(type, bagIndex = -1) {
    const p = ctx.state.player;
    if (!p.alive || !p.sectId) return { ok: false, msg: '需先加入宗门方可捐献！' };
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门已不存在。' };
    if (p.regionId !== sect.regionId || p.tileIndex !== sect.homeTileIndex) {
      return { ok: false, msg: '需亲临本宗山门宝库方可办理捐献！' };
    }

    if (type === 'stones') {
      if ((p.donateStoneCountYear || 0) >= 2) {
        return { ok: false, msg: '今年向宗门捐献灵石次数已达上限（每年至多 2 次）！' };
      }
      const stoneCost = sect.tier === 3 ? 3500 : (sect.tier === 2 ? 1000 : 300);
      if (p.spiritStones < stoneCost) return { ok: false, msg: `灵石不足 ${stoneCost} 枚，难以捐献！` };
      const unitPrice = getSectContribUnitPrice(sect.tier);
      const contrib = Math.max(5, Math.floor(stoneCost * 0.70 / unitPrice));
      p.spiritStones -= stoneCost;
      p.donateStoneCountYear = (p.donateStoneCountYear || 0) + 1;
      sect.treasury = Math.min(50000000, sect.treasury + stoneCost);
      p.sectContribution = (p.sectContribution || 0) + contrib;
      sect.affinity = GameUtils.clamp((sect.affinity || 0) + 3, -100, 100);
      GE.addLog(ctx.state.year, 'player', `【捐献宝库】${p.name}向${sect.name}捐献 ${stoneCost} 灵石，获宗门贡献 +${contrib}、好感 +3（今年已捐 ${p.donateStoneCountYear}/2 次）！`);
      GE.saveToStorage();
      return { ok: true, msg: `捐献 <b>${stoneCost} 灵石</b>投入宗门宝库！获贡献 <b>+${contrib}</b>、宗门好感 <b>+3</b>（今年已捐 ${p.donateStoneCountYear}/2 次）！` };
    }

    if (type === 'item') {
      const idx = Number(bagIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= (p.bag || []).length) {
        return { ok: false, msg: '请选择储物袋中有效的闲置功法或法宝！' };
      }
      const item = p.bag.splice(idx, 1)[0];
      const v = ensureSectVault(sect);
      let capNote = '';
      if (v.items.length >= 12) {
        let evictIdx = 0;
        for (let k = 1; k < v.items.length; k++) {
          if ((v.items[k].tier || 0) < (v.items[evictIdx].tier || 0)) evictIdx = k;
        }
        const evicted = v.items.splice(evictIdx, 1)[0];
        const gEv = evicted && GameConfig.ITEM_GRADES[evicted.tier || 0];
        const evPrice = (gEv && gEv.isDynamicPrice) ? getXianItemDynamicPrice() : (evicted.price || GE.getSellPrice(evicted));
        const meltStones = Math.round(evPrice * 0.50);
        sect.treasury = Math.min(50000000, sect.treasury + meltStones);
        capNote = `（宝库已满 12 件上限，旧藏[${evicted.gradeName}]${evicted.name}已拆售充入底蕴 +${meltStones}）`;
      }
      v.items.push(item);
      const unitPrice = getSectContribUnitPrice(sect.tier);
      const gIt = GameConfig.ITEM_GRADES[item.tier || 0];
      const itemPrice = (gIt && gIt.isDynamicPrice) ? getXianItemDynamicPrice() : (item.price || GE.getSellPrice(item));
      const contrib = Math.max(8, Math.floor(itemPrice * 0.65 / unitPrice));
      const treasuryGain = Math.round(itemPrice * 0.35);
      const affGain = (item.tier + 1) * 2;
      sect.treasury = Math.min(50000000, sect.treasury + treasuryGain);
      p.sectContribution = (p.sectContribution || 0) + contrib;
      sect.affinity = GameUtils.clamp((sect.affinity || 0) + affGain, -100, 100);
      GE.addLog(ctx.state.year, 'player', `【上交宝库】${p.name}将[${item.gradeName}]${item.name}存入${sect.name}实体宝库，获贡献 +${contrib}！`);
      GE.saveToStorage();
      return { ok: true, msg: `已将 <b>[${item.gradeName}] ${item.name}</b> 存入宗门宝库！${capNote}宗门底蕴 <b>+${treasuryGain}</b>，你获贡献 <b>+${contrib}</b>、好感 <b>+${affGain}</b>！` };
    }
    return { ok: false, msg: '未知捐献类型。' };
  }

  function getSectRankings(options = {}) {
    const opts = options || {};
    const regionId = opts.regionId || 'all';
    const sortBy = opts.sortBy || 'power';
    const s = ctx.state;
    if (!s || !Array.isArray(s.sects)) return [];
    const p = s.player || {};
    const tierPowerAnchor = { 1: 3000, 2: 80000, 3: 1200000 };
    const rows = [];

    for (const sect of s.sects) {
      if (!sect || !sect.alive) continue;
      const allMembers = getSectMembers(sect.id, true);
      const allTiles = getSectOwnedTiles(sect.id);
      const totalMembers = allMembers.length;
      const totalTiles = allTiles.length;
      const regionMembers = regionId === 'all'
        ? totalMembers
        : allMembers.filter(m => m.regionId === regionId).length;
      const regionTiles = regionId === 'all'
        ? totalTiles
        : allTiles.filter(t => t.regionId === regionId).length;

      if (regionId !== 'all' && sect.regionId !== regionId && regionMembers <= 0 && regionTiles <= 0) {
        continue;
      }

      const vis = GE.getSectMacroVisibility(sect);
      const homeReg = GE.getRegionConfig(sect.regionId);
      const suz = sect.suzerainId && sect.suzerainId !== 'player' ? getSect(sect.suzerainId) : null;
      const exactPow = vis.exact ? getSectConventionalPower(sect.id) : null;
      const powerBucketScore = vis.exact
        ? exactPow
        : (tierPowerAnchor[sect.tier] || 3000);
      const relation = (p && p.sectId)
        ? (p.sectId === sect.id ? '本宗' : getSectRelation(p.sectId, sect.id))
        : '中立';

      rows.push({
        sectId: sect.id,
        name: sect.name,
        tier: sect.tier,
        tierName: sect.tierName,
        style: sect.style,
        styleLabel: sect.styleLabel,
        color: sect.color,
        homeRegionId: sect.regionId,
        homeRegionName: homeReg ? homeReg.name : '',
        homeTileIndex: sect.homeTileIndex,
        totalMembers,
        regionMembers,
        totalTiles,
        regionTiles,
        relation,
        isPlayerSect: Boolean(p && p.sectId === sect.id),
        isVassal: Boolean(sect.suzerainId),
        suzerainName: sect.suzerainId === 'player' ? (p.name || '主角') : (suz ? suz.name : ''),
        exactVisible: vis.exact,
        powerDisplay: vis.powerText,
        treasuryDisplay: vis.treasuryText,
        _powerSortKey: powerBucketScore
      });
    }

    const dispMembers = (it) => (regionId === 'all' ? it.totalMembers : it.regionMembers);
    const dispTiles = (it) => (regionId === 'all' ? it.totalTiles : it.regionTiles);

    rows.sort((a, b) => {
      if (sortBy === 'members') {
        if (dispMembers(b) !== dispMembers(a)) return dispMembers(b) - dispMembers(a);
        if (b.totalMembers !== a.totalMembers) return b.totalMembers - a.totalMembers;
        if (dispTiles(b) !== dispTiles(a)) return dispTiles(b) - dispTiles(a);
        return b.tier - a.tier;
      }
      if (sortBy === 'tiles') {
        if (dispTiles(b) !== dispTiles(a)) return dispTiles(b) - dispTiles(a);
        if (b.totalTiles !== a.totalTiles) return b.totalTiles - a.totalTiles;
        if (dispMembers(b) !== dispMembers(a)) return dispMembers(b) - dispMembers(a);
        return b.tier - a.tier;
      }
      if (sortBy === 'tier') {
        if (b.tier !== a.tier) return b.tier - a.tier;
        if (dispTiles(b) !== dispTiles(a)) return dispTiles(b) - dispTiles(a);
        return dispMembers(b) - dispMembers(a);
      }
      // sortBy === 'power'：未解锁天机情报的宗门按品阶模糊档位比较，同档只按公开领地与人数排序，防精确排序侧信道泄露
      if (b._powerSortKey !== a._powerSortKey) return b._powerSortKey - a._powerSortKey;
      if (dispTiles(b) !== dispTiles(a)) return dispTiles(b) - dispTiles(a);
      if (dispMembers(b) !== dispMembers(a)) return dispMembers(b) - dispMembers(a);
      if (b.totalTiles !== a.totalTiles) return b.totalTiles - a.totalTiles;
      if (b.totalMembers !== a.totalMembers) return b.totalMembers - a.totalMembers;
      return String(a.sectId).localeCompare(String(b.sectId));
    });

    return rows.map(({ _powerSortKey, ...pub }) => pub);
  }


  Object.assign(GE, { ensureSectVault, getSectContribUnitPrice, getTop3SectAvgTreasury, getXianItemDynamicPrice, getXisuiDynamicPrice, getSectVaultPillCap, getSectExchangeCost, getContribCashoutInfo, exchangeContributionToStones, leaderRestockSectVault, injectPersonalStonesToSect, toggleSectAutoRestock, setSectRecruitPolicy, isVassalOrSuzerain, getMilitaryAccessExpiry, buyMilitaryAccess, getSectRelation, setSectRelation, getSect, getSectOwnedTiles, ensureSectHalls, getSectHallBonuses, getHallUpgradeCost, upgradeSectHall, setSectHallRatios, adjustSectHallRatio, proposeSectHallAdjustment, getSectSafeLine, getSectSeatCaps, getArrayUpgradeCost, getArrayRepairCost, upgradeSectArray, TILE_ARRAY_TYPES, getTileArrayTypeMeta, isCombatTileArray, getTileArrayUpgradeInfo, upgradeTileArray, getTileArrayMultiplier, getTileVeinUpgradeInfo, upgradeTileVein, getSectTerritoryBonuses, getSectEconomyBreakdown, getSectMembers, getSectConventionalPower, getSectCapacity, checkSectTierPromotion, abdicateLeadership, recruitRogueToSect, playerTakeLeadership, getSectEntryCheck, joinSect, leaveSect, canPlayerFoundSect, foundPlayerSect, expelSectDisciple, canPlayerExpeditionClaim, playerClaimAdjacentTile, haveSharedTerritoryRegion, demandVassalSubmission, offerVassalSubmission, proposeSectPeace, proposeSectAlliance, breakSectAlliance, levyVassalGenius, declareIndependence, refreshSectTasks, claimSectMission, executeSectMission, turnInSectMission, executeSectTask, exchangeContribution, donateToSect, getSectRankings });
  Object.assign(fn, { defaultSectVault, defaultRecruitPolicy, getPillMarketPriceForVault, sectPairKey, rollVeinGrade, defaultSectHalls, getSectRoleThresholds, isMasterOrSpouseBetween, rerankSect, updateSectAggressiveness });
})(window.GameEngine);
