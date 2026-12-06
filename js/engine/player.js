/**
 * =========================================================================
 * 功法法宝、坊市洞府副业、破境秘境与动态奇遇 (js/engine/player.js)
 * =========================================================================
 */
(function (GE) {
  const ctx = GE._ctx;
  const fn = GE._fn;

  function getRootElements(spiritRoot) {
    if (!spiritRoot || !spiritRoot.subtypeName) return [];
    if (Array.isArray(spiritRoot._elems)) return spiritRoot._elems;
    const name = spiritRoot.subtypeName;
    let res = null;
    if (name.includes('五行')) res = ['金', '木', '水', '火', '土'];
    else {
      const found = GameConfig.ELEMENTS.filter(el => name.includes(el));
      res = found.length > 0 ? found : ['金'];
    }
    spiritRoot._elems = res;
    return res;
  }

  function inferItemElement(itemOrName) {
    const name = typeof itemOrName === 'string' ? itemOrName : (itemOrName && typeof itemOrName.name === 'string' ? itemOrName.name : '');
    if (!name) return GameConfig.ELEMENTS[GameUtils.randInt(0, GameConfig.ELEMENTS.length - 1)];
    const rules = [
      ['雷', ['雷', '紫霄']],
      ['冰', ['冰', '雪', '寒', '玄冥']],
      ['暗', ['魔', '幽', '煞', '血', '鬼', '魂', '梵圣', '九幽']],
      ['风', ['风', '云', '聚风']],
      ['光', ['光', '星', '太极', '阴阳', '日', '混元', '大衍', '八卦']],
      ['火', ['火', '炎', '阳', '烈', '焚', '鸦', '赤']],
      ['木', ['木', '青', '春', '竹', '藤', '莲', '碧', '长春', '青元']],
      ['土', ['土', '石', '盾', '重元', '山', '镇', '塔', '鼎', '混元']],
      ['水', ['水', '海', '沧', '溟', '渊', '泽']],
      ['金', ['剑', '刀', '铁', '庚', '金', '锋', '尺', '斩', '诛仙', '青钢']]
    ];
    for (const [el, kws] of rules) {
      if (kws.some(kw => name.includes(kw))) return el;
    }
    return GameConfig.ELEMENTS[GameUtils.randInt(0, GameConfig.ELEMENTS.length - 1)];
  }

  function isItemElementMatched(entity, item) {
    if (!entity || !item || !item.element || !entity.spiritRoot) return false;
    return getRootElements(entity.spiritRoot).includes(item.element);
  }

  function createGongfa(tier = 0) {
    const g = GameConfig.ITEM_GRADES[tier] || GameConfig.ITEM_GRADES[0];
    const names = GameConfig.GONGFA_NAMES[g.tier];
    const name = names[GameUtils.randInt(0, names.length - 1)];
    return {
      id: GameUtils.nextId('gf'), kind: 'gongfa', tier: g.tier, gradeName: g.name,
      name, element: inferItemElement(name),
      cultBonus: Number(GameUtils.randFloat(g.gongfaCult[0], g.gongfaCult[1]).toFixed(2)),
      combatBonus: Number(GameUtils.randFloat(g.gongfaCombat[0], g.gongfaCombat[1]).toFixed(2)),
      price: GameUtils.randInt(g.priceRange[0], g.priceRange[1])
    };
  }

  function createFabao(tier = 0) {
    const g = GameConfig.ITEM_GRADES[tier] || GameConfig.ITEM_GRADES[0];
    const names = GameConfig.FABAO_NAMES[g.tier];
    const affixChance = g.affixChance !== undefined ? g.affixChance : 1.0;
    const rawAffix = Math.random() < affixChance
      ? GameConfig.FABAO_AFFIXES[GameUtils.randInt(0, GameConfig.FABAO_AFFIXES.length - 1)]
      : null;
    const name = names[GameUtils.randInt(0, names.length - 1)];
    return {
      id: GameUtils.nextId('fb'), kind: 'fabao', tier: g.tier, gradeName: g.name,
      name, element: inferItemElement(name),
      combatBonus: Number(GameUtils.randFloat(g.fabaoCombat[0], g.fabaoCombat[1]).toFixed(2)),
      affix: rawAffix ? { ...rawAffix } : null,
      price: GameUtils.randInt(g.priceRange[0], g.priceRange[1])
    };
  }

  function getSellPrice(item) {
    if (!item) return 20;
    const g = GameConfig.ITEM_GRADES[item.tier || 0];
    const basePrice = (g && g.isDynamicPrice && ctx.state) ? GE.getXianItemDynamicPrice() : (item.price || 150);
    return Math.max(20, Math.round(basePrice * 0.45));
  }

  function enforceBagSoftCap(targetPlayer) {
    const p = targetPlayer || (ctx.state && ctx.state.player);
    if (!p || !Array.isArray(p.bag)) return 0;
    let soldCount = 0;
    let gainedStones = 0;
    while (p.bag.length > 60) {
      let lowestIdx = 0;
      for (let i = 1; i < p.bag.length; i++) {
        const cur = p.bag[i];
        const low = p.bag[lowestIdx];
        const ct = cur ? (cur.tier || 0) : 0;
        const lt = low ? (low.tier || 0) : 0;
        if (ct < lt || (ct === lt && (cur.price || 0) < (low.price || 0))) lowestIdx = i;
      }
      const [evicted] = p.bag.splice(lowestIdx, 1);
      const val = evicted ? getSellPrice(evicted) : 20;
      p.spiritStones = (p.spiritStones || 0) + val;
      soldCount += 1;
      gainedStones += val;
    }
    if (soldCount > 0 && ctx.state && p === ctx.state.player) {
      GE.addLog(ctx.state.year, 'player', `【行囊精简】储物袋超过 60 件上限，自动将 ${soldCount} 件低阶冗余装备折现 +${gainedStones} 灵石！`);
    }
    return gainedStones;
  }

  function addToPlayerBag(item) {
    if (!ctx.state || !ctx.state.player || !item) return;
    if (!Array.isArray(ctx.state.player.bag)) ctx.state.player.bag = [];
    ctx.state.player.bag.push(item);
    enforceBagSoftCap();
  }

  function getSafeMaxItemTier(realmIndex) {
    let safe = 0;
    for (const g of GameConfig.ITEM_GRADES) {
      if ((realmIndex || 0) >= (g.safeMinRealm || 0)) safe = Math.max(safe, g.tier);
    }
    return safe;
  }

  function getFabaoTierGap(entity, fabao) {
    if (!entity || !fabao) return 0;
    return Math.max(0, (fabao.tier || 0) - getSafeMaxItemTier(entity.realmIndex));
  }

  function isFabaoBacklash(entity, fabao) {
    return getFabaoTierGap(entity, fabao) >= 1;
  }

  function getGongfaTierGap(entity, gongfa) {
    if (!entity || !gongfa) return 0;
    return Math.max(0, (gongfa.tier || 0) - getSafeMaxItemTier(entity.realmIndex));
  }

  function formatItemShort(item, entityForBacklash = null) {
    if (!item) return '无';
    const elTag = item.element ? `[${item.element}]` : '';
    const matchTag = entityForBacklash && isItemElementMatched(entityForBacklash, item) ? ' ✨契合' : '';
    if (item.kind === 'gongfa') {
      const gfGap = entityForBacklash ? getGongfaTierGap(entityForBacklash, item) : 0;
      const gfWarn = gfGap >= 1 ? ' ⚠️超阶强修' : '';
      return `[${item.gradeName}]${elTag} ${item.name}（修+${Math.round(item.cultBonus * 100)}% / 战+${Math.round(item.combatBonus * 100)}%${matchTag}${gfWarn}）`;
    }
    const gap = entityForBacklash ? getFabaoTierGap(entityForBacklash, item) : 0;
    const warnTxt = gap >= 2 ? ' 💀跨两阶强催' : (gap === 1 ? ' ⚠️越阶反噬' : '');
    const affixLabel = item.affix && item.affix.name ? item.affix.name : '无词条';
    return `[${item.gradeName}]${elTag} ${item.name}（战+${Math.round(item.combatBonus * 100)}% · ${affixLabel}${matchTag}${warnTxt}）`;
  }

  function rollMarketTierForRegion(regionTier) {
    if (regionTier >= 3) return Math.random() < 0.72 ? 2 : 3; // 3 级圣域：宝品 / 少量玄品（绝不出仙品）
    if (regionTier === 2) return Math.random() < 0.65 ? 1 : 2; // 2 级中洲：灵品 / 宝品
    return Math.random() < 0.72 ? 0 : 1;                       // 1 级边陲：凡品 / 灵品
  }

  function buildMarketStockForRegion(regionCfg) {
    const stock = [];
    const count = GameUtils.randInt(3, 4);
    const rTier = regionCfg ? (regionCfg.regionTier || 1) : 1;
    for (let i = 0; i < count; i++) {
      const tier = rollMarketTierForRegion(rTier);
      stock.push(Math.random() < 0.5 ? createGongfa(tier) : createFabao(tier));
    }
    return stock;
  }

  function ensureMarketStockByRegion(targetState = ctx.state) {
    if (!targetState) return;
    if (!targetState.marketStockByRegion || typeof targetState.marketStockByRegion !== 'object') {
      targetState.marketStockByRegion = {};
    }
    const legacy = Array.isArray(targetState.marketStock) ? targetState.marketStock : [];
    for (const rCfg of (targetState.regionConfigs || [])) {
      const cur = targetState.marketStockByRegion[rCfg.id];
      if (!Array.isArray(cur) || cur.length === 0) {
        if (legacy.length > 0 && targetState.player && rCfg.id === targetState.player.regionId) {
          const rTier = rCfg.regionTier || 1;
          const validLegacy = legacy.filter(it => it && (it.tier || 0) <= Math.min(3, rTier));
          targetState.marketStockByRegion[rCfg.id] = validLegacy.length > 0 ? validLegacy : buildMarketStockForRegion(rCfg);
        } else {
          targetState.marketStockByRegion[rCfg.id] = buildMarketStockForRegion(rCfg);
        }
      }
    }
    const pRegId = (targetState.player && targetState.player.regionId) || (targetState.regionConfigs[0] && targetState.regionConfigs[0].id);
    if (pRegId && Array.isArray(targetState.marketStockByRegion[pRegId])) {
      targetState.marketStock = targetState.marketStockByRegion[pRegId];
    }
  }

  function getMarketStockForRegion(regionId) {
    if (!ctx.state) return [];
    ensureMarketStockByRegion(ctx.state);
    const rId = regionId || (ctx.state.player && ctx.state.player.regionId);
    return Array.isArray(ctx.state.marketStockByRegion[rId]) ? ctx.state.marketStockByRegion[rId] : [];
  }

  function refreshMarketStock(silent = false) {
    if (!ctx.state) return;
    ctx.state.marketStockByRegion = {};
    for (const rCfg of (ctx.state.regionConfigs || [])) {
      ctx.state.marketStockByRegion[rCfg.id] = buildMarketStockForRegion(rCfg);
    }
    const pRegId = (ctx.state.player && ctx.state.player.regionId) || (ctx.state.regionConfigs[0] && ctx.state.regionConfigs[0].id);
    ctx.state.marketStock = pRegId ? (ctx.state.marketStockByRegion[pRegId] || []) : [];
    ctx.state.lastMarketRefreshYear = ctx.state.year;
    if (!silent) GE.addLog(ctx.state.year, 'sect', `【珍宝阁上新】四大洲坊市珍宝阁十年期满，各洲依地域阶位新到一批功法与本命法宝！`, 'minor');
  }

  function getMarketPojingList(player = ctx.state && ctx.state.player) {
    const p = player;
    const keys = ['pojing_low', 'pojing_mid', 'pojing_high', 'pojing_supreme'];
    return keys.map(k => {
      const cfg = GameConfig.PILLS[k];
      const range = cfg && cfg.tierRange ? cfg.tierRange : [0, 1];
      const rIdx = p ? (p.realmIndex || 0) : 0;
      const isCurrentRealm = rIdx >= range[0] && rIdx <= range[1];
      const cost = getPillCost(k);
      const owned = p && p.pills ? (p.pills[k] || 0) : 0;
      return {
        key: k,
        name: cfg.name,
        desc: cfg.desc,
        tierRange: range,
        cost,
        owned,
        isCurrentRealm,
        canAfford: Boolean(p && p.spiritStones >= cost)
      };
    });
  }

  function getPojingKeyForRealm(realmIndex) {
    if (realmIndex <= 1) return 'pojing_low';
    if (realmIndex <= 3) return 'pojing_mid';
    if (realmIndex <= 5) return 'pojing_high';
    return 'pojing_supreme';
  }

  function getPojingCount(player, realmIndex = player.realmIndex) {
    if (!player || !player.pills) return 0;
    const key = getPojingKeyForRealm(realmIndex);
    return (player.pills[key] || 0);
  }

  function getPillCost(pillId) {
    const resolvedId = pillId === 'pojing' ? getPojingKeyForRealm(ctx.state.player.realmIndex) : pillId;
    if (resolvedId === 'xisui') return GE.getXisuiDynamicPrice();
    if (resolvedId === 'wenmai') return 1800;
    const pill = GameConfig.PILLS[resolvedId];
    if (!pill) return 0;
    if (pill.fixedCost) return pill.fixedCost;
    const effRealm = pill.tierRange ? Math.max(ctx.state.player.realmIndex, pill.tierRange[0]) : ctx.state.player.realmIndex;
    return Math.round(pill.baseCost * GameConfig.REALMS[effRealm].priceMult);
  }

  // ================= 闭关维持费（大洲正向租金 + 修炼倍率） & 战力 / 破境公式 =================
  function getPlayerUpkeepInfo() {
    const p = ctx.state.player;
    if (p.subStage === 3) {
      return { raw: 0, actual: 0, deductionPct: 0, regionMult: 1, cultRegionMult: 1, doubled: false, pausedBottleneck: true };
    }
    const base = GameConfig.REALMS[p.realmIndex].upkeep;
    const rCfg = GE.getRegionConfig(p.regionId);
    const regionUpkeepMult = rCfg.regionTier === 3 ? 1.5 : (rCfg.regionTier === 2 ? 1.2 : 1.0);
    const cultRegionMult = rCfg.regionTier === 3 ? 1.55 : (rCfg.regionTier === 2 ? 1.25 : 1.0);
    if (base === 0) return { raw: 0, actual: 0, deductionPct: 0, regionMult: regionUpkeepMult, cultRegionMult, doubled: false, pausedBottleneck: false };

    const doubled = (rCfg.regionTier === 1 && p.realmIndex >= 4);
    const raw = Math.round(base * regionUpkeepMult * (doubled ? 1.5 : 1.0));
    return {
      raw, actual: raw, deductionPct: 0,
      regionMult: regionUpkeepMult, cultRegionMult, doubled, pausedBottleneck: false
    };
  }

  function computePlayerYearlyEconomyAndCult(activityMode = 'seclusion') {
    const p = ctx.state && ctx.state.player;
    if (!p) return { stoneIncome: 0, caveCost: 0, upkeepCost: 0, netStones: 0, expGain: 0, canCultivate: false, pausedBottleneck: false, julingBonusPct: 0 };
    const effMode = activityMode;
    const playerSect = p.sectId ? GE.getSect(p.sectId) : null;
    let stoneIncome = GameConfig.ROGUE_INCOME_BY_REALM[p.realmIndex] || 0;
    if (playerSect && playerSect.alive) {
      const econ = GE.getSectEconomyBreakdown(playerSect.id);
      if (econ.memberDividends && econ.memberDividends.player !== undefined) stoneIncome = econ.memberDividends.player;
      else if (p.role === '掌门') stoneIncome = econ.leaderDividend;
      else if (p.role === '太上长老') stoneIncome = econ.grandElderDividendEach;
      else if (p.role === '长老') stoneIncome = econ.elderDividendEach;
      else if (playerSect.saintChildId === 'player') stoneIncome = econ.saintDividend;
      else stoneIncome = econ.actualPerDisciple;
    }

    let caveCost = 0;
    let caveRentalMult = 1.0;
    if (p.caveRental) {
      caveCost = p.caveRental.yearlyCost || getCaveRentCost(p.caveRental.tier);
      if (p.regionId === p.caveRental.regionId && p.tileIndex === p.caveRental.tileIndex) {
        caveRentalMult = p.caveRental.mult || 1.2;
      }
    }

    const cultModeEff = effMode === 'seclusion' ? 1.0 : (effMode === 'idle' ? 0.10 : (effMode === 'travel' ? 0.05 : 0));
    const upkeepModeMult = effMode === 'seclusion' ? 1.0 : (effMode === 'idle' ? 0.15 : 0);
    const upkeepInfo = getPlayerUpkeepInfo();
    const upkeepCost = (p.subStage < 3 && cultModeEff > 0 && p.realmIndex >= 1) ? Math.round(upkeepInfo.actual * upkeepModeMult) : 0;

    let expGain = 0;
    let julingBonusPct = 0;
    const curTile = GE.getTile(p.regionId, p.tileIndex);
    if (curTile && curTile.owner && curTile.arrayLevel > 0 && (curTile.arrayType || 'xuanwu') === 'juling') {
      const isFriendlyTile = curTile.owner === p.sectId ||
        (p.sectId && (GE.isVassalOrSuzerain(p.sectId, curTile.owner) || GE.getSectRelation(p.sectId, curTile.owner) === '同盟'));
      if (isFriendlyTile) julingBonusPct = curTile.arrayLevel * 5;
    }

    if (p.subStage < 3 && cultModeEff > 0) {
      const pRegion = GE.getRegionConfig(p.regionId);
      const pTerr = playerSect ? GE.getSectTerritoryBonuses(playerSect.id) : null;
      const pHall = playerSect ? GE.getSectHallBonuses(playerSect) : null;
      const arrayCultMult = (playerSect && !playerSect.arrayShattered) ? (1 + (Math.max(1, playerSect.arrayLevel || 1) - 1) * 0.02) : 1.0;
      const sectCultMult = (playerSect && !playerSect.fiscalDeficit)
        ? (playerSect.cultSpeedMult * (1 + pTerr.cultBonus + (pHall ? pHall.yanwuCultBonus : 0)) * arrayCultMult)
        : 1.0;
      const rootCultMult = p.spiritRoot ? p.spiritRoot.cultMult : 1.0;
      const gfGap = p.gongfa ? getGongfaTierGap(p, p.gongfa) : 0;
      const gongfaElemBonus = (p.gongfa && isItemElementMatched(p, p.gongfa)) ? 0.20 : 0;
      const gongfaCultBase = p.gongfa ? (gfGap >= 1 ? p.gongfa.cultBonus * 0.50 : p.gongfa.cultBonus) : 0;
      const gongfaCultMult = p.gongfa ? (1 + gongfaCultBase + gongfaElemBonus) : 1.0;
      const masterNpc = p.relations.masterId ? GE.getNpcById(p.relations.masterId) : null;
      const masterBonus = (masterNpc && masterNpc.realmIndex > p.realmIndex) ? 0.12 : 0;
      const aliveSpouses = (p.relations.spouseIds && p.relations.spouseIds.length > 0 ? p.relations.spouseIds : (p.relations.spouseId ? [p.relations.spouseId] : []))
        .filter(id => Boolean(GE.getNpcById(id)));
      const spouseBonus = aliveSpouses.length > 0 ? Math.min(0.30, 0.15 + (aliveSpouses.length - 1) * 0.04) : 0;
      const regCultMult = upkeepInfo ? upkeepInfo.cultRegionMult : 1.0;
      const saintMult = (playerSect && playerSect.saintChildId === 'player') ? 1.20 : 1.0;
      const exclMult = (p.realmExclusionYears || 0) > 0 ? 0.80 : 1.0;
      const julingMult = 1 + julingBonusPct / 100;
      const rawMult = rootCultMult * sectCultMult * gongfaCultMult * (1 + masterBonus + spouseBonus) * regCultMult * caveRentalMult * saintMult * julingMult;
      const effMult = rawMult <= 5.5 ? rawMult : Math.min(8.0, 5.5 + (rawMult - 5.5) * 0.25);
      const auraMult = (pRegion && pRegion.inDecline) ? 0.65 : 1.0;
      const rogueLowTierMult = (!playerSect && p.realmIndex >= 2 && pRegion && pRegion.regionTier === 1) ? 0.50 : 1.0;
      const baseGain = Math.round(10 * Math.pow(1.20, p.realmIndex));
      expGain = Math.max(1, Math.round(baseGain * effMult * auraMult * rogueLowTierMult * cultModeEff * exclMult));
    }

    return {
      stoneIncome,
      caveCost,
      upkeepCost,
      netStones: stoneIncome - caveCost - upkeepCost,
      expGain,
      pausedBottleneck: p.subStage >= 3,
      julingBonusPct
    };
  }

  function getPlayerYearlyProjection() {
    return computePlayerYearlyEconomyAndCult('seclusion');
  }

  function buyPill(pillId) {
    const p = ctx.state.player;
    if (GE.getTile(p.regionId, p.tileIndex).type !== 'market') return { ok: false, msg: '需先移动至坊市地块！' };
    const resolvedId = pillId === 'pojing' ? getPojingKeyForRealm(p.realmIndex) : pillId;
    const pill = GameConfig.PILLS[resolvedId];
    if (!pill) return { ok: false, msg: '丹药不存在。' };
    const cost = getPillCost(resolvedId);
    if (p.spiritStones < cost) return { ok: false, msg: `灵石不足！${GameConfig.REALMS[p.realmIndex].name}期购买${pill.name}需 ${cost} 灵石。` };

    if (resolvedId === 'juling') {
      if (p.subStage === 3) return { ok: false, msg: '已达大圆满瓶颈，聚灵丹难再增修为！' };
      if (p.julingUsedInSub) return { ok: false, msg: '本小层已服过聚灵丹，丹毒抗药性犹在（需突破至下一小层或大境界方可再服）！' };
      p.spiritStones -= cost;
      p.julingUsedInSub = true;
      const jRatio = p.realmIndex <= 2 ? 0.20 : (p.realmIndex <= 4 ? 0.12 : 0.06);
      const gain = Math.max(25, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * jRatio));
      const adv = addPlayerExp(gain);
      GE.addLog(ctx.state.year, 'player', `【吞服丹药】花费 ${cost} 灵石购服聚灵丹，修为 +${gain}（${Math.round(jRatio * 100)}%）。${adv}`);
      return { ok: true, msg: `购服聚灵丹成功，修为 +${gain}（增幅 ${Math.round(jRatio * 100)}%）！${adv}` };
    }
    if (resolvedId.startsWith('pojing_')) {
      p.spiritStones -= cost;
      p.pills[resolvedId] = (p.pills[resolvedId] || 0) + 1;
      GE.addLog(ctx.state.year, 'player', `【采买灵丹】花费 ${cost} 灵石购得 1 枚${pill.name}。`);
      return { ok: true, msg: `购得<b>${pill.name}</b> 1 枚（现存 ${p.pills[resolvedId]} 枚）！` };
    }
    if (resolvedId === 'wenmai') {
      p.spiritStones -= cost;
      p.pills.wenmai = (p.pills.wenmai || 0) + 1;
      GE.addLog(ctx.state.year, 'player', `【采买灵丹】花费 ${cost} 灵石购得 1 枚温脉丹。`);
      return { ok: true, msg: `购得<b>温脉丹</b> 1 枚（现存 ${p.pills.wenmai} 枚，限元婴及以下道伤，每 5 年可服 1 枚）！` };
    }
    if (resolvedId === 'liaoshang') {
      if (p.injuredYears <= 0) return { ok: false, msg: '体魄安康，无需疗伤丹。' };
      p.spiritStones -= cost; fn.clearInjury(p);
      GE.addLog(ctx.state.year, 'player', `【服丹疗伤】花费 ${cost} 灵石服下疗伤丹，重伤尽复！`);
      return { ok: true, msg: '服下疗伤丹，重伤年数已清零！' };
    }
    return { ok: false, msg: '未知丹药。' };
  }

  function useWenmaiPill() {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (p.realmIndex > 3) return { ok: false, msg: '化神及以上高阶道伤已触及元神法则，温脉丹药力不足以疗愈，须寻【洗髓灵液 / 补天丹】！' };
    if (!p.pills || (p.pills.wenmai || 0) <= 0) return { ok: false, msg: '你当前未持有【温脉丹】！' };
    if ((p.daoInjury || 0) <= 0) return { ok: false, msg: '你当前并无道伤，无需温养！' };
    const remCd = 5 - (ctx.state.year - (p.lastWenmaiYear !== undefined ? p.lastWenmaiYear : -10));
    if (remCd > 0) return { ok: false, msg: `药力尚需沉淀，还需等待 <b>${remCd} 年</b>后方可再服温脉丹！` };

    p.pills.wenmai -= 1;
    p.daoInjury = Math.max(0, p.daoInjury - 1);
    p.lastWenmaiYear = ctx.state.year;
    GE.addLog(ctx.state.year, 'player', `【温脉化伤】${p.name}服下温脉丹温养道基，缓解 1 层道伤（剩余 ${p.daoInjury} 层）！`);
    GE.saveToStorage();
    return { ok: true, msg: `温润药力流遍紫府，成功缓解 <b>1 层非致命道伤</b>（当前剩余 ${p.daoInjury} 层）！` };
  }

  function getCaveRentCost(tier) {
    const base = tier === 1 ? 3 : (tier === 2 ? 6 : 12);
    return Math.round(base * GameConfig.REALMS[ctx.state.player.realmIndex].priceMult);
  }

  function rentCave(regionId, tileIndex, tier) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (p.regionId !== regionId || p.tileIndex !== tileIndex) return { ok: false, msg: '需亲临该坊市或灵脉地块方可签契租用洞府！' };
    const tile = GE.getTile(regionId, tileIndex);
    if (!tile || (tile.type !== 'market' && tile.type !== 'vein')) return { ok: false, msg: '仅可在【坊市】或【灵脉】地块租用灵气洞府！' };
    if (tile.owner && tile.owner !== p.sectId && GE.getSect(tile.owner) && GE.getSect(tile.owner).affinity < -30) {
      return { ok: false, msg: '敌对宗门领地，岂敢租予你洞府！' };
    }
    const cfg = GameConfig.CAVE_TIERS.find(c => c.tier === tier);
    if (!cfg) return { ok: false, msg: '未知洞府规格。' };
    const cost = getCaveRentCost(tier);
    if (p.spiritStones < cost) return { ok: false, msg: `首年洞府租金需 ${cost} 灵石，当前灵石不足！` };

    p.spiritStones -= cost;
    p.caveRental = { regionId, tileIndex, tier: cfg.tier, name: cfg.name, mult: cfg.mult, yearlyCost: cost };
    GE.addLog(ctx.state.year, 'player', `【租用洞府】${p.name}在${GE.getRegionConfig(regionId).name}·${tile.name}租下「${cfg.name}」（修炼×${cfg.mult}，租金 ${cost}/年）。`);
    GE.saveToStorage();
    return { ok: true, msg: `已租用【${cfg.name}】（年租 ${cost} 灵石，身处此地修炼速度 ×${cfg.mult}）！` };
  }

  function cancelCaveRental() {
    const p = ctx.state.player;
    if (!p.caveRental) return { ok: false, msg: '当前未租用任何洞府。' };
    const oldName = p.caveRental.name;
    p.caveRental = null;
    GE.saveToStorage();
    return { ok: true, msg: `已退租【${oldName}】，不再扣除洞府年租。` };
  }

  function commissionMarketCraft(craftType) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (GE.getTile(p.regionId, p.tileIndex).type !== 'market') return { ok: false, msg: '需先抵达【坊市】方能开炉炼丹 / 炼器！' };
    if (p.craftThisYear) return { ok: false, msg: '今年精力已耗在炉火之上，请明年再来委托！' };

    const scale = GameConfig.REALMS[p.realmIndex].priceMult;
    const cost = Math.round((craftType === 'alchemy' ? 120 : 180) * scale);
    if (p.spiritStones < cost) return { ok: false, msg: `开炉材料与租炉费需 ${cost} 灵石，当前不足！` };

    p.spiritStones -= cost;
    p.craftThisYear = true;
    fn.addCombatInsight(4);

    const failProb = GameUtils.clamp(0.28 - (p.combatInsight || 0) * 0.001, 0.12, 0.30);
    if (Math.random() < failProb) {
      const inj = Math.random() < 0.5 ? 1 : 0;
      if (inj > 0) fn.applyInjury(p, inj);
      GE.addLog(ctx.state.year, 'player', `【炉毁失手】${p.name}于坊市${craftType === 'alchemy' ? '炼丹' : '炼器'}炸炉，损耗 ${cost} 灵石${inj > 0 ? '并受轻伤 1 年' : ''}。`);
      GE.saveToStorage();
      return { ok: true, msg: `火候差之毫厘导致炸炉！${cost} 灵石灵材化作飞灰${inj > 0 ? '，气血震荡重伤 1 年' : ''}。` };
    }

    if (craftType === 'alchemy') {
      const r = Math.random();
      if (r < 0.38) {
        const key = getPojingKeyForRealm(p.realmIndex);
        p.pills[key] = (p.pills[key] || 0) + 1;
        GE.addLog(ctx.state.year, 'player', `【丹成上品】${p.name}炼成 1 枚${GameConfig.PILLS[key].name}！`);
        GE.saveToStorage();
        return { ok: true, msg: `丹炉清香四溢！成功炼出 <b>${GameConfig.PILLS[key].name} ×1</b>！` };
      } else if (r < 0.62) {
        p.pills.wenmai = (p.pills.wenmai || 0) + 1;
        GE.addLog(ctx.state.year, 'player', `【丹成上品】${p.name}炼成 1 枚温脉丹！`);
        GE.saveToStorage();
        return { ok: true, msg: `炉火纯青！成丹 <b>温脉丹 ×1</b>（可用于缓解道伤）！` };
      } else {
        const sale = Math.round(cost * GameUtils.randFloat(1.45, 2.10));
        p.spiritStones += sale;
        GE.addLog(ctx.state.year, 'player', `【成丹变现】${p.name}炼丹大成在坊市售出，净赚 ${sale - cost} 灵石！`);
        GE.saveToStorage();
        return { ok: true, msg: `炼出一炉上佳灵丹当场拍卖，回款 <b>${sale} 灵石</b>（净赚 ${sale - cost} 灵石）！` };
      }
    } else {
      const tier = p.realmIndex >= 5
        ? (Math.random() < 0.25 ? 3 : 2)
        : (p.realmIndex >= 3
          ? (Math.random() < 0.55 ? 2 : 1)
          : (p.realmIndex === 2 ? (Math.random() < 0.70 ? 1 : 0) : (Math.random() < 0.25 ? 1 : 0)));
      if (Math.random() < 0.58) {
        const equip = Math.random() < 0.55 ? createFabao(tier) : createGongfa(tier);
        addToPlayerBag(equip);
        GE.addLog(ctx.state.year, 'player', `【神兵出炉】${p.name}耗资锻成 <b>[${equip.gradeName}] ${equip.name}</b>！`);
        GE.saveToStorage();
        return { ok: true, msg: `宝光冲霄！成功铸造出 <b>[${equip.gradeName}] ${equip.name}</b>（已入储物袋）！` };
      } else {
        const sale = Math.round(cost * GameUtils.randFloat(1.50, 2.25));
        p.spiritStones += sale;
        GE.addLog(ctx.state.year, 'player', `【定制交付】${p.name}完成坊市重金炼器委托，获款 ${sale} 灵石！`);
        GE.saveToStorage();
        return { ok: true, msg: `定制宝器顺利交割，坊市巨贾打赏 <b>${sale} 灵石</b>（净赚 ${sale - cost}）！` };
      }
    }
  }

  function refreshRogueTasks(force = false) {
    if (!ctx.state) return [];
    const p = ctx.state.player;
    if (!force && ctx.state.rogueTasks && ctx.state.rogueTasks.length > 0 && ctx.state.year === ctx.state.lastRogueTaskYear) return ctx.state.rogueTasks;
    const rCfg = GE.getRegionConfig(p.regionId);
    const scale = GameConfig.REALMS[p.realmIndex].priceMult;
    const tasks = [
      { id: GameUtils.nextId('rt'), type: 'escort', title: `护送【${rCfg.market.name}】商队`, desc: '保驾本洲散修商队穿越妖兽山道，报酬丰厚。', rewardStones: Math.round(55 * scale), rewardInsight: 4, dangerPower: Math.round(GE.calcCombatPower(p) * 0.90), completed: false },
      { id: GameUtils.nextId('rt'), type: 'hunt', title: `猎杀【${rCfg.name}】狂暴妖兽`, desc: '斩杀流窜坊市外围的同阶妖兽取其妖丹交差。', rewardStones: Math.round(85 * scale), rewardInsight: 7, dangerPower: Math.round(GE.calcCombatPower(p) * 1.05), completed: false },
      { id: GameUtils.nextId('rt'), type: 'survey', title: '勘探无主偏远灵脉走向', desc: '持罗盘测绘本洲暗灵脉图录卖与商会。', rewardStones: Math.round(40 * scale), rewardInsight: 3, dangerPower: Math.round(GE.calcCombatPower(p) * 0.75), completed: false },
      { id: GameUtils.nextId('rt'), type: 'mercenary', title: '受雇充当宗门外巡客卿', desc: '替本洲宗门临时押阵巡边（高酬高危）。', rewardStones: Math.round(110 * scale), rewardInsight: 9, rewardSuixiShard: Math.random() < 0.45 ? 1 : 0, dangerPower: Math.round(GE.calcCombatPower(p) * 1.15), completed: false }
    ];
    ctx.state.rogueTasks = tasks;
    ctx.state.lastRogueTaskYear = ctx.state.year;
    return ctx.state.rogueTasks;
  }

  function completeRogueTask(taskId) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (GE.getTile(p.regionId, p.tileIndex).type !== 'market') return { ok: false, msg: '需身处【坊市】悬赏榜方可接取与交割散修悬赏！' };
    const task = (ctx.state.rogueTasks || []).find(t => t.id === taskId);
    if (!task) return { ok: false, msg: '该悬赏已撤榜。' };
    if (task.completed) return { ok: false, msg: '今年已完成该悬赏。' };
    if (p.injuredYears > 0) return { ok: false, msg: '重伤未愈不宜领赏涉险！' };

    const compBonus = GE.getCompanionCombatSummary(p).bonus;
    const effPow = (GE.calcCombatPower(p) + compBonus) * (1 + (p.combatInsight || 0) * 0.004);
    const rate = GameUtils.clamp(0.55 + (effPow / Math.max(10, task.dangerPower) - 0.85) * 0.50, 0.25, 0.95);
    task.completed = true;
    if (Math.random() < rate) {
      p.spiritStones += task.rewardStones;
      fn.addCombatInsight(task.rewardInsight);
      let extra = '';
      if (task.rewardSuixiShard) { p.suixiShards = (p.suixiShards || 0) + 1; extra = `、<b>洗髓残片 ×1</b>`; }
      GE.addLog(ctx.state.year, 'player', `【坊市悬赏】${p.name}完成「${task.title}」，获赏 ${task.rewardStones} 灵石！`);
      GE.saveToStorage();
      return { ok: true, success: true, msg: `悬赏大捷！获得赏金 <b>+${task.rewardStones} 灵石</b>、实战感悟 +${task.rewardInsight}${extra}！` };
    } else {
      const inj = GameUtils.randInt(1, 2);
      fn.applyInjury(p, inj);
      GE.addLog(ctx.state.year, 'player', `【悬赏失利】${p.name}接取「${task.title}」失利，挂伤 ${inj} 年。`);
      GE.saveToStorage();
      return { ok: true, success: false, msg: `行动途中遇挫败归，虽未折损性命，却挂上重伤 <b>${inj} 年</b>……` };
    }
  }

  function useXisuiPill(mode) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!p.pills || (p.pills.xisui || 0) <= 0) return { ok: false, msg: '储物袋中并无【洗髓灵液 / 补天丹】。' };
    if (mode === 'heal') {
      if ((p.daoInjury || 0) <= 0) return { ok: false, msg: '你当前并无永久道伤，无需疗愈！' };
      p.pills.xisui -= 1;
      p.daoInjury -= 1;
      fn.addBiography(p, '炼化洗髓灵液/补天丹，成功祛除 1 层瓶颈道伤。', true);
      GE.addLog(ctx.state.year, 'player', `【补天疗道】${p.name}炼化洗髓灵液/补天丹，清除 1 层永久道伤（剩余 ${p.daoInjury} 层）！`);
      GE.saveToStorage();
      return { ok: true, msg: `道基重塑！成功清除 <b>1 层永久道伤</b>（当前剩余 ${p.daoInjury} 层）。` };
    }
    if (mode === 'purify') {
      const order = ['wei', 'zhen', 'yi', 'tian'];
      const curIdx = order.indexOf(p.spiritRoot.tier);
      if (curIdx < 0 || curIdx >= order.length - 1) return { ok: false, msg: '你已是万中无一的天灵根，无法继续提纯！' };
      const nextTier = order[curIdx + 1];
      const oldName = p.spiritRoot.subtypeName;
      p.pills.xisui -= 1;
      p.spiritRoot = GE.createSpiritRoot(nextTier);
      p.peakCombatPower = Math.max(p.peakCombatPower || 0, GE.calcCombatPower(p));
      fn.addBiography(p, `炼化洗髓灵液/补天丹逆天改命，由${oldName}蜕变为【${p.spiritRoot.subtypeName}】！`, true);
      GE.addLog(ctx.state.year, 'player', `【洗髓易筋】${p.name}炼化逆天奇珍，灵根由${oldName}提纯至【${p.spiritRoot.subtypeName}】！`);
      GE.saveToStorage();
      return { ok: true, msg: `逆天改命成功！你的灵根已由 <b>${oldName}</b> 提纯为 <b style="color:${p.spiritRoot.color}">${p.spiritRoot.subtypeName}</b>！` };
    }
    return { ok: false, msg: '未知服用方式。' };
  }

  function buyMarketEquip(stockId) {
    const p = ctx.state.player;
    if (GE.getTile(p.regionId, p.tileIndex).type !== 'market') return { ok: false, msg: '需先移动至坊市地块！' };
    const regStock = getMarketStockForRegion(p.regionId);
    const idx = regStock.findIndex(item => item.id === stockId);
    if (idx < 0) return { ok: false, msg: '宝物已售罄。' };
    const item = regStock[idx];
    if (p.spiritStones < item.price) return { ok: false, msg: `灵石不足！需 ${item.price} 灵石。` };
    p.spiritStones -= item.price; regStock.splice(idx, 1); addToPlayerBag(item);
    GE.addLog(ctx.state.year, 'player', `【珍宝阁采买】花费 ${item.price} 灵石购入 ${item.gradeName}${item.name}。`);
    GE.saveToStorage();
    return { ok: true, msg: `购得 ${item.gradeName}${item.name}，已存入储物袋！` };
  }

  function equipBagItem(bagIndex) {
    const p = ctx.state.player;
    const item = p.bag[bagIndex];
    if (!item) return { ok: false, msg: '物品不存在。' };
    p.bag.splice(bagIndex, 1);
    if (item.kind === 'gongfa') {
      if (p.gongfa) addToPlayerBag(p.gongfa);
      p.gongfa = item;
      p.peakCombatPower = Math.max(p.peakCombatPower || 0, GE.calcCombatPower(p));
      return { ok: true, msg: `已主修功法：${item.gradeName}${item.name}` };
    } else {
      if (p.fabao) addToPlayerBag(p.fabao);
      p.fabao = item;
      p.peakCombatPower = Math.max(p.peakCombatPower || 0, GE.calcCombatPower(p));
      const gap = getFabaoTierGap(p, item);
      const warn = gap >= 2
        ? '（💀跨两阶强催：健康时可强行爆发80%加成，战后重伤4~6年+道伤+1+折寿10%，但宝物绝不损毁！）'
        : (gap === 1 ? '（⚠️越阶反噬：发挥50%加成且战后重伤2年！）' : '');
      return { ok: true, msg: `已祭炼本命法宝：${item.gradeName}${item.name}${warn}` };
    }
  }

  function unequipSlot(slot) {
    const p = ctx.state.player;
    if (slot === 'gongfa' && p.gongfa) { addToPlayerBag(p.gongfa); p.gongfa = null; return { ok: true }; }
    if (slot === 'fabao' && p.fabao) { addToPlayerBag(p.fabao); p.fabao = null; return { ok: true }; }
    return { ok: false };
  }

  function sellBagItem(bagIndex) {
    const p = ctx.state.player;
    if (GE.getTile(p.regionId, p.tileIndex).type !== 'market') return { ok: false, msg: '需位于坊市地块方可出售！' };
    const item = p.bag[bagIndex];
    if (!item) return { ok: false, msg: '物品不存在。' };
    const price = getSellPrice(item); p.bag.splice(bagIndex, 1); p.spiritStones += price;
    return { ok: true, msg: `售出 ${item.gradeName}${item.name}，得 ${price} 灵石。` };
  }

  function sellAllBagItems() {
    const p = ctx.state.player;
    if (GE.getTile(p.regionId, p.tileIndex).type !== 'market') return { ok: false, msg: '需位于坊市地块方可出售！' };
    if (p.bag.length === 0) return { ok: false, msg: '储物袋空空如也。' };
    let total = 0; const count = p.bag.length;
    for (const item of p.bag) total += getSellPrice(item);
    p.bag = []; p.spiritStones += total;
    GE.addLog(ctx.state.year, 'player', `【坊市清仓】售出 ${count} 件装备，回笼 ${total} 灵石。`);
    return { ok: true, msg: `一键售出 ${count} 件装备，共计获得 ${total} 灵石！` };
  }

  // ================= 修为推进、冲关破境 & 分层秘境 =================
  function addPlayerExp(amount) {
    const p = ctx.state.player;
    if (p.subStage === 3 || amount <= 0) return '';
    p.exp += amount;
    let msg = '';
    while (p.subStage < 3) {
      const req = GameConfig.REALMS[p.realmIndex].expPerSub;
      if (p.exp >= req) {
        p.exp -= req; p.subStage += 1;
        p.julingUsedInSub = false;
        msg += ` 突破至【${GameUtils.formatRealm(p.realmIndex, p.subStage)}】！`;
        if (p.subStage === 3) {
          p.exp = req;
          GE.addLog(ctx.state.year, 'break', `【瓶颈已至】${p.name}修炼至${GameUtils.formatRealm(p.realmIndex, 3)}，可点击【闭关冲关破境】尝试突破！`);
          break;
        }
      } else break;
    }
    return msg;
  }

  function playerNaturalBreakthrough() {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, title: '已逝', msg: '主角已逝。' };
    if (p.subStage !== 3) return { ok: false, title: '未至瓶颈', msg: '尚未修炼至当前大境界【大圆满】！' };
    if (p.injuredYears > 0) return { ok: false, title: '重伤未愈', msg: `重伤未愈（余 ${p.injuredYears} 年），请先疗伤！` };

    const gate = GE.getBreakthroughGateCheck(p);
    if (!gate.ok) {
      return {
        ok: false,
        title: '死关门槛未足 · 无法冲关',
        msg: `天道法则森严，当前尚欠缺以下硬性门槛，不可强行冲关：<br>• ${gate.missing.join('<br>• ')}`
      };
    }

    const pojingKey = getPojingKeyForRealm(p.realmIndex);
    const usedPill = (p.pills && (p.pills[pojingKey] || 0) > 0);
    if (usedPill) p.pills[pojingKey] -= 1;
    if (gate.daoMarksCost > 0) {
      p.daoMarks = Math.max(0, (p.daoMarks || 0) - gate.daoMarksCost);
    }

    if (p.realmIndex === GameConfig.REALMS.length - 1) {
      const rate = GE.getBreakthroughRate(p, usedPill);
      if (Math.random() < rate) {
        p.ascended = true; p.alive = false; p.deathReason = '渡劫飞升成仙';
        p.breakPity = 0;
        p.peakCombatPower = Math.max(p.peakCombatPower || 0, GE.calcCombatPower(p));
        fn.addBiography(p, '九霄雷劫散尽，白日飞升成仙！', true);
        fn.addChronicle(p.regionId, `【白日飞升】${p.name}引动九霄雷劫功成飞升，留名九州仙史！`);
        GE.addLog(ctx.state.year, 'break', `【飞升成仙】${p.name}白日飞升，名留九州仙史！`);
        GE.inscribeHallOfFame(p);
        GE.saveToStorage();
        return { ok: true, ascended: true, title: '渡劫飞升', msg: `九天雷劫轰然落下（成功率 <b>${Math.round(rate * 100)}%</b>），你以无上道基硬撼天劫，终得白日飞升（已铭刻【万古仙碑】）！` };
      } else {
        const gSub = GameConfig.ITEM_GRADES[p.fabao ? (p.fabao.tier || 0) : 0];
        if (p.fabao && p.fabao.affix && p.fabao.affix.id === 'substitute' && gSub && gSub.substituteMaxRealm >= 7) {
          const brokenName = p.fabao.name;
          p.fabao = null;
          const lifeLoss = Math.max(50, Math.round(GameConfig.REALMS[p.realmIndex].lifespan * 0.25));
          fn.applyInjury(p, 8);
          p.age += lifeLoss;
          p.daoInjury = (p.daoInjury || 0) + 2;
          GE.addLog(ctx.state.year, 'danger', `【渡劫炸宝保命】${p.name}渡劫失败！仙品替身符【${brokenName}】炸碎代死，重伤 8 年、道伤 +2 并折寿 ${lifeLoss} 年！`);
          if (p.age >= p.lifespan) {
            p.alive = false; p.deathReason = '渡劫炸宝保命后寿元耗尽坐化';
            fn.recordDeathReport({ killerName: '九霄雷劫', killerRealmText: '飞升天劫', killerSectName: '天地法则', reason: p.deathReason });
            GE.inscribeHallOfFame(p);
          }
          GE.saveToStorage();
          return { ok: true, title: '渡劫受挫 · 仙宝替死', msg: `九霄飞升天劫毁天灭地（成功率 <b>${Math.round(rate * 100)}%</b>）！幸得仙品替身符【${brokenName}】炸碎代死保命，然已重伤 <b>8 年</b>、道伤 <b>+2</b>、折寿 <b>${lifeLoss} 年</b>！` };
        }
        p.alive = false; p.deathReason = '九霄飞升天劫下形神俱灭';
        fn.recordDeathReport({ killerName: '九霄飞升天劫', killerRealmText: '飞升天劫', killerSectName: '天地法则', reason: p.deathReason });
        fn.addBiography(p, '强渡九霄飞升天劫失败，形神俱灭。', true);
        fn.addChronicle(p.regionId, `【天劫陨落】大乘巨擘「${p.name}」引动飞升天劫失败，在九霄雷火中形神俱灭！`);
        GE.addLog(ctx.state.year, 'danger', `【渡劫陨落】${p.name}渡劫失败，在九霄雷劫下形神俱灭！`);
        GE.inscribeHallOfFame(p);
        GE.saveToStorage();
        return { ok: true, title: '渡劫陨落 · 形神俱灭', msg: '九霄雷劫倾泻而下，你未备仙品替身符护道，终究在天威下形神俱灭……' };
      }
    }

    const rate = GE.getBreakthroughRate(p, usedPill);
    GE.stepOneYear({ skipSeclusionChecks: true, isExpeditionYear: true, activityMode: 'seclusion', skipAdventureCheck: true, skipBottleneckInterrupt: true, skipSave: true });
    if (!p.alive) { GE.saveToStorage(); return { ok: true, title: '寿元耗尽', msg: '冲关途中寿元耗尽坐化……' }; }

    if (Math.random() < rate) {
      p.realmIndex += 1; p.subStage = 0; p.exp = 0; p.daoInjury = 0; p.breakPity = 0;
      p.julingUsedInSub = false;
      p.lifespan = GameConfig.REALMS[p.realmIndex].lifespan;
      if (p.realmIndex >= 4 && !p.nextTribulationYear) {
        p.nextTribulationYear = ctx.state.year + (p.realmIndex >= 6 ? 1000 : 400);
      } else if (p.realmIndex >= 6 && p.nextTribulationYear) {
        p.nextTribulationYear = Math.max(p.nextTribulationYear, ctx.state.year + 1000);
      }
      p.peakCombatPower = Math.max(p.peakCombatPower || 0, GE.calcCombatPower(p));
      const newRealmName = GameConfig.REALMS[p.realmIndex].name;
      fn.addBiography(p, `闭关冲关成功，晋入【${newRealmName}期】。`, true);
      if (p.realmIndex >= 6) fn.addChronicle(p.regionId, `【大能出世】${p.name}破境踏入${newRealmName}期，震动${GE.getRegionConfig(p.regionId).name}！`);
      if (!p.fatedRivalId || !GE.getNpcById(p.fatedRivalId)) fn.assignFatedRival(false);

      let promoteMsg = '';
      if (p.sectId) {
        const sect = GE.getSect(p.sectId);
        if (sect && GE.checkSectTierPromotion(sect)) {
          promoteMsg = `<br><b>【宗门晋升】</b>【${sect.name}】实耗底蕴并满足领土与强者门槛，成功晋升为【${sect.tierName}】！`;
        }
      }

      GE.addLog(ctx.state.year, 'break', `【冲关破境】${p.name}闭关破境成功（成功率 ${Math.round(rate * 100)}%），晋入【${GameUtils.formatRealm(p.realmIndex, 0)}】！`);
      GE.saveToStorage();
      return { ok: true, title: '闭关破境成功！', msg: `灵力贯通天地桥（成功率 <b>${Math.round(rate * 100)}%</b>${usedPill ? `，含${GameConfig.PILLS[pojingKey].name}+20%` : ''}${gate.daoMarksCost > 0 ? `，耗道韵 ${gate.daoMarksCost} 枚` : ''}）！<br>晋入 <b>${GameUtils.formatRealm(p.realmIndex, 0)}</b>，旧有道伤尽消，寿元延至 <b>${p.lifespan} 年</b>！${promoteMsg}` };
    } else {
      const injYrs = GameUtils.randInt(2, 4);
      const lossRatio = p.realmIndex <= 1 ? 0.06 : (p.realmIndex <= 3 ? 0.10 : 0.15);
      const ageCost = Math.max(4, Math.round(GameConfig.REALMS[p.realmIndex].lifespan * lossRatio));
      p.age += ageCost; fn.applyInjury(p, injYrs); p.daoInjury = (p.daoInjury || 0) + 1;
      if (p.realmIndex < 3) {
        p.breakPity = Math.min(0.18, Number(((p.breakPity || 0) + 0.06).toFixed(2)));
      } else {
        p.breakPity = 0;
      }
      GE.addLog(ctx.state.year, 'player', `【冲关失败】${p.name}冲关失败，重伤 ${injYrs} 年、道伤 +1（现${p.daoInjury}层）、折寿 ${ageCost} 年${p.realmIndex < 3 ? '（积淀 +6%）' : ''}。`);
      if (p.age >= p.lifespan) {
        p.alive = false; p.deathReason = '强行冲关破境失败，重伤耗尽寿元';
        fn.recordDeathReport({ killerName: '心魔反噬', killerRealmText: GameUtils.formatRealm(p.realmIndex, p.subStage), killerSectName: '破境心劫', reason: p.deathReason });
        GE.inscribeHallOfFame(p);
      }
      GE.saveToStorage();
      return { ok: true, title: '冲关破境失败', msg: `真元反噬（成功率 <b>${Math.round(rate * 100)}%</b>），冲关失败！挂上重伤 <b>${injYrs} 年</b>、叠加 <b>1 层道伤（-15%）</b>、折寿 <b>${ageCost} 年</b>（${Math.round(lossRatio * 100)}%消耗）${p.realmIndex < 3 ? `，冲关积淀提升至 <b>+${Math.round(p.breakPity * 100)}%</b>` : ''}！` };
    }
  }

  function getSecretLayerPreview(layerIdx, player = ctx.state && ctx.state.player) {
    const p = player || (ctx.state && ctx.state.player);
    const layer = GameConfig.SECRET_LAYERS[layerIdx];
    if (!layer) return null;
    const rawDur = Array.isArray(layer.durationYears) ? layer.durationYears : [1, 2];
    const highRealmReduced = Boolean(p && p.realmIndex > layer.minSafeRealm);
    const minYears = highRealmReduced ? Math.max(1, Math.floor(rawDur[0] * 0.8)) : rawDur[0];
    const maxYears = highRealmReduced ? Math.max(minYears, Math.floor(rawDur[1] * 0.8)) : rawDur[1];
    const remLifespan = p ? Math.max(0, (p.lifespan || 0) - (p.age || 0)) : 999;
    const lifespanRisk = remLifespan <= minYears ? 'fatal' : (remLifespan <= maxYears ? 'tight' : 'none');
    const trainAvailable = layerIdx <= 1;
    const trainPhyCap = layerIdx <= 0 ? 1.10 : 1.20;
    const trainDuration = 2;
    const durLabel = minYears === maxYears ? `${minYears} 年` : `${minYears}~${maxYears} 年`;
    return {
      layerIdx,
      name: layer.name,
      minYears,
      maxYears,
      highRealmReduced,
      expectedDurationText: `预计耗时 ${durLabel}${highRealmReduced ? '（高阶缩减×0.8）' : ''}`,
      remLifespan,
      lifespanRisk,
      trainAvailable,
      trainPhyCap,
      trainDuration
    };
  }

  function advanceSecretYears(targetYears, layer, p) {
    let elapsed = 0;
    let interruptedStep = null;
    try {
      p.status = '秘境中';
      for (let i = 0; i < targetYears; i++) {
        const sRes = GE.stepOneYear({
          skipSeclusionChecks: false,
          isExpeditionYear: true,
          activityMode: 'expedition',
          skipAdventureCheck: true,
          skipBottleneckInterrupt: true,
          freezeSecretFatigue: true,
          skipSave: true
        });
        elapsed += 1;
        if (!p.alive || (sRes && sRes.interrupted)) {
          interruptedStep = sRes;
          break;
        }
      }
    } finally {
      if (p.alive) p.status = (p.injuredYears || 0) > 0 ? '重伤' : '正常';
    }
    return { elapsed, targetYears, interruptedStep };
  }

  function playerExploreSecretLayer(layerIdx, options = {}) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, title: '已逝', msg: '主角已逝。' };
    if (p.injuredYears > 0) return { ok: false, title: '重伤未愈', msg: `尚在重伤之中（余 ${p.injuredYears} 年），请先疗伤！` };
    const tile = GE.getTile(p.regionId, p.tileIndex);
    if (!tile || tile.type !== 'secret') return { ok: false, title: '未在秘境', msg: '请先移动至任一大洲的【秘境】地块！' };
    const layer = GameConfig.SECRET_LAYERS[layerIdx];
    if (!layer) return { ok: false, title: '无效层级', msg: '层级不存在。' };

    const isTrainOnly = Boolean(options.trainOnly);
    const preview = getSecretLayerPreview(layerIdx, p);

    // 外围安全淬体锻炼模式：仅限一/二层，固定耗时 2 年，体质上限锁死 1.10× / 1.20×
    if (isTrainOnly) {
      if (!preview.trainAvailable) {
        return { ok: false, title: '深层禁绝外围锻炼', msg: '核心与禁地灵压狂暴，不提供零风险外围淬体锻炼（最高仅一/二层支持，上限 1.20×）！' };
      }
      const advRes = advanceSecretYears(preview.trainDuration, layer, p);
      if (!p.alive || advRes.interruptedStep) {
        const partialExp = (p.alive && advRes.elapsed > 0)
          ? capHighRealmAdvExp(p, Math.max(4, Math.round(GameUtils.randInt(layer.expRange[0], layer.expRange[1]) * 0.25 * (advRes.elapsed / preview.trainDuration))))
          : 0;
        if (partialExp > 0) addPlayerExp(partialExp);
        if (p.alive) GE.addLog(ctx.state.year, 'player', `【秘境淬体中断】${p.name}于${tile.name}外围淬体第 ${advRes.elapsed} 年突生变故提前退回${partialExp > 0 ? `（获修为 +${partialExp}）` : ''}。`);
        GE.saveToStorage();
        return { ok: true, interrupted: true, elapsed: advRes.elapsed, interruptedStep: advRes.interruptedStep, title: !p.alive ? '大限已至' : '秘境淬体中断', msg: !p.alive ? '秘境淬体途中寿元耗尽……' : '途中突逢天道变故，淬体提前中止。' };
      }
      const layerPhyCap = preview.trainPhyCap;
      const expGain = capHighRealmAdvExp(p, Math.max(8, Math.round(GameUtils.randInt(layer.expRange[0], layer.expRange[1]) * 0.45)));
      const adv = addPlayerExp(expGain);
      fn.addCombatInsight(4 + layerIdx * 2);
      const oldPhy = p.physique || 1.0;
      let phyMsg = '';
      if (oldPhy >= layerPhyCap) {
        phyMsg = `此层秘境灵压已难再助你打磨体魄（本层淬体上限 <b>${layerPhyCap.toFixed(2)}×</b>），仅得灵机感悟。`;
      } else {
        const gainPhy = Math.max(0.01, Number((layer.physiqueGain || 0.02).toFixed(2)));
        p.physique = Number(Math.min(layerPhyCap, oldPhy + gainPhy).toFixed(2));
        phyMsg = `耗费 <b>2 年</b>潜心锤炼筋骨（避开夺宝深处，未遇劫修），体质稳步提升至 <b>${p.physique.toFixed(2)}×</b>（本层上限 ${layerPhyCap.toFixed(2)}×）！`;
      }
      GE.addLog(ctx.state.year, 'player', `【秘境淬体】${p.name}于${tile.name}（${layer.name}）外围苦练 2 年，修为 +${expGain}，当前体质 ${p.physique.toFixed(2)}×。`, 'minor');
      GE.saveToStorage();
      return { ok: true, title: `${tile.name} · ${layer.name}淬体锻炼（耗时 2 年）`, msg: `${phyMsg}<br>收获修为 <b>+${expGain}</b>、实战感悟 <b>+${4 + layerIdx * 2}</b>。${adv}` };
    }

    // 同场 PvE 夺宝冲突判定（未扣多年时间前触发）
    if (!options.skipConflict) {
      const localNpcs = GE.getNpcsAtLocation(p.regionId, p.tileIndex);
      const sameSectGuards = p.sectId
        ? localNpcs.filter(n => !n.isSecludedAncestor && (n.injuredYears || 0) === 0 && (n.sectId === p.sectId || GE.getSectRelation(p.sectId, n.sectId) === '同盟'))
        : [];
      const visitors = localNpcs.filter(n => {
        if (!n || n.isSecludedAncestor || (n.injuredYears || 0) > 0 || p.companionIds.includes(n.id)) return false;
        if (n.relations && n.relations.enemyIds && n.relations.enemyIds.includes('player')) return false;
        if (p.sectId && n.sectId && (n.sectId === p.sectId || GE.getSectRelation(p.sectId, n.sectId) === '同盟')) return false;
        if (n.realmIndex - p.realmIndex >= 3) {
          const isDesperateEvil = (n.morality || 0) <= -70 || (n.bounty || 0) >= 80 || (!n.sectId && (n.morality || 0) <= -40 && (n.spiritStones || 0) < 50);
          if (!isDesperateEvil) return false;
        }
        return true;
      });
      const conflictProb = sameSectGuards.length > 0 ? 0.065 : 0.16;
      if (visitors.length > 0 && Math.random() < conflictProb) {
        const visitor = visitors[GameUtils.randInt(0, visitors.length - 1)];
        return {
          ok: true,
          needConflictChoice: true,
          secretConflict: {
            visitorId: visitor.id,
            visitor,
            tileName: tile.name,
            tile,
            layerIdx,
            sameSectGuardNames: sameSectGuards.slice(0, 3).map(g => g.name)
          }
        };
      }
    }

    const sect = p.sectId ? GE.getSect(p.sectId) : null;
    const gainMult = sect ? sect.secretGainMult : 1.0;
    const riskMult = sect ? sect.secretRiskMult : 1.0;
    const shareMult = options.shareMult !== undefined ? options.shareMult : 1.0;
    const safetyMult = options.safetyMult !== undefined ? options.safetyMult : 1.0;

    // 多年度深入探索循环（冻结 secretFatigue 衰减，期间 p.status = '秘境中'）
    const targetYears = GameUtils.randInt(preview.minYears, preview.maxYears);
    const advRes = advanceSecretYears(targetYears, layer, p);
    if (!p.alive || advRes.interruptedStep) {
      let partialStones = 0;
      if (p.alive && advRes.elapsed > 0) {
        partialStones = Math.round(GameUtils.randInt(layer.stones[0], layer.stones[1]) * gainMult * shareMult * (advRes.elapsed / targetYears) * 0.5);
        p.spiritStones += partialStones;
        GE.addLog(ctx.state.year, 'player', `【秘境中断】${p.name}深入${tile.name}·${layer.name}第 ${advRes.elapsed}/${targetYears} 年时因重大变故中止（折算灵石 +${partialStones}）。`);
      }
      GE.saveToStorage();
      return {
        ok: true,
        interrupted: true,
        elapsed: advRes.elapsed,
        partialStones,
        interruptedStep: advRes.interruptedStep,
        title: !p.alive ? '大限已至' : '秘境探险中断',
        msg: !p.alive ? '秘境历练途中寿元耗尽或遇袭陨落……' : `深入第 ${advRes.elapsed} 年时突生重大变故被迫退回。`
      };
    }

    p.secretFatigue = (p.secretFatigue || 0) + 1;
    const fatigue = p.secretFatigue;
    const dropScale = fatigue >= 2 ? Math.max(0.10, 1 - (fatigue - 1) * 0.30) : 1.0;
    const fatigueRiskMult = fatigue >= 2 ? (1 + (fatigue - 1) * 0.85) : 1.0;

    fn.addCombatInsight(8 + layerIdx * 4);
    const isUnderRealmDeep = layerIdx >= 2 && p.realmIndex < layer.minSafeRealm;

    let deathProb = layer.baseDeathProb * riskMult * fatigueRiskMult * safetyMult;
    let injuryProb = layer.baseInjuryProb * riskMult * fatigueRiskMult * safetyMult;
    if (layerIdx === 2 && p.realmIndex < 3) { deathProb = Math.min(0.85, 0.35 * fatigueRiskMult); injuryProb = 0.55; }
    else if (layerIdx === 3 && p.realmIndex < 4) { deathProb = 0.85; injuryProb = 0.15; }
    else if (p.realmIndex < layer.minSafeRealm) {
      const gap = layer.minSafeRealm - p.realmIndex;
      deathProb = GameUtils.clamp(deathProb + gap * 0.14, 0, 0.85);
      injuryProb = GameUtils.clamp(injuryProb + gap * 0.18, 0, 0.78);
    }
    deathProb = Math.min(0.92, deathProb);
    injuryProb = Math.min(0.90, injuryProb);

    const roll = Math.random();
    if (roll < deathProb) {
      if (p.fabao && p.fabao.affix && p.fabao.affix.id === 'substitute') {
        const broken = p.fabao.name;
        const gMeta = GameConfig.ITEM_GRADES[p.fabao.tier || 0];
        const maxSubRealm = gMeta && gMeta.substituteMaxRealm !== undefined ? gMeta.substituteMaxRealm : 2;
        const layerDangerRealm = [1, 3, 5, 7][layerIdx] || 7;
        p.fabao = null;
        if (layerDangerRealm <= maxSubRealm) {
          fn.applyInjury(p, 4);
          GE.addLog(ctx.state.year, 'player', `【替身保命】${p.name}在${tile.name}·${layer.name}遇绝杀险境，本命法宝【${broken}】代死碎裂，两手空空逃出！`);
          GE.saveToStorage();
          return { ok: true, title: '替身符代死脱险！', msg: `遭遇灭顶杀劫，本命法宝「${broken}」替身符炸碎替死，重伤 <b>4 年</b>仓皇逃回地面（未获任何战利品）！` };
        }
      }
      p.alive = false; p.deathReason = `贪功强闯${tile.name}（${layer.name}）陨落`;
      fn.recordDeathReport({ killerName: `${tile.name}禁制`, killerRealmText: layer.name, killerSectName: '上古秘境', reason: p.deathReason });
      GE.addLog(ctx.state.year, 'danger', `【秘境陨落】${p.name}闯入${tile.name}·${layer.name}遭绝境灭杀！`);
      GE.saveToStorage();
      return { ok: true, title: '秘境陨落', msg: `你在【${tile.name} · ${layer.name}】遭遇不可抵挡的凶险，身死道消……` };
    }

    const notes = [];
    if (fatigue >= 2) notes.push(`⚠️ 秘境煞气缠身（连闯 ${fatigue} 层未散），掉宝率降至 <b>${Math.round(dropScale * 100)}%</b>，禁制反噬倍增！`);
    if (roll < deathProb + injuryProb) {
      const inj = layerIdx >= 2 ? GameUtils.randInt(2, 4) : GameUtils.randInt(1, 2);
      fn.applyInjury(p, inj); notes.push(`探索途中遭遇妖兽禁制围攻，挂上重伤 <b>${inj} 年</b>。`);
      if (isUnderRealmDeep) {
        GE.addLog(ctx.state.year, 'player', `【秘境负伤空归】${p.name}未达推荐境界强闯${tile.name}（${layer.name}），重伤逃出且未得战利品。`);
        GE.saveToStorage();
        return { ok: true, title: `${tile.name} · 仓皇逃出`, msg: `实力不足强闯凶地，虽保住性命却未得任何战利品！<br>${notes.join('<br>')}` };
      }
    }

    const stones = Math.round(GameUtils.randInt(layer.stones[0], layer.stones[1]) * gainMult * shareMult);
    p.spiritStones += stones;

    // 收益与层级硬挂钩：高于推荐境界 2 个大境界不再获修为与体质成长
    const overLeveled = p.realmIndex >= layer.minSafeRealm + 2;
    let expGain = 0;
    let adv = '';
    if (overLeveled) {
      notes.push('此层低阶灵机对你而言过于微薄，已难助长道行与体魄。');
    } else {
      expGain = Math.round(GameUtils.randInt(layer.expRange[0], layer.expRange[1]) * gainMult * shareMult);
      adv = addPlayerExp(expGain);
      if (Math.random() < layer.physiqueChance) {
        const oldPhy = p.physique;
        p.physique = Number(Math.min(1.50, p.physique + layer.physiqueGain).toFixed(2));
        if (p.physique > oldPhy) notes.push(`吞服秘境淬体灵药，体质提升至 <b>${p.physique.toFixed(2)}×</b>！`);
      }
    }

    if (Math.random() < layer.pillChance * dropScale) {
      const pKey = layer.pojingTier || 'pojing_low';
      p.pills[pKey] = (p.pills[pKey] || 0) + 1;
      notes.push(`寻得 <b>${GameConfig.PILLS[pKey].name} ×1</b>！`);
    }
    const rCfgSecret = GE.getRegionConfig(p.regionId);
    const secTreas = rCfgSecret ? (rCfgSecret.secretTreasures || (rCfgSecret.secretTreasures = { xianItems: 0, xisuiPills: 0 })) : null;
    if (layerIdx >= 2 && secTreas && secTreas.xisuiPills > 0 && Math.random() < (layerIdx === 3 ? 0.65 : 0.40) * dropScale) {
      secTreas.xisuiPills -= 1;
      p.pills.xisui = (p.pills.xisui || 0) + 1;
      notes.push(`✨ <b>【异宝夺珍】</b>你在秘境深处抢先夺得天地孕育之 <b>【洗髓灵液 / 补天丹】 ×1</b>！`);
      fn.addChronicle(p.regionId, `【异宝落主】${p.name}于${tile.name}深处夺得天地孕育的【洗髓灵液 / 补天丹】！`);
    } else if (layer.xisuiChance > 0 && Math.random() < layer.xisuiChance * dropScale) {
      p.pills.xisui = (p.pills.xisui || 0) + 1;
      notes.push(`✨ 奇珍出世！寻得逆天奇宝 <b>【洗髓灵液 / 补天丹】 ×1</b>！`);
    }

    if (layerIdx >= 2 && secTreas && secTreas.xianItems > 0 && Math.random() < (layerIdx === 3 ? 0.70 : 0.45) * dropScale) {
      secTreas.xianItems -= 1;
      const xItem = Math.random() < 0.5 ? createGongfa(4) : createFabao(4);
      addToPlayerBag(xItem);
      notes.push(`✨ <b>【仙品出世】</b>夺得秘境孕育的仙家至宝 <b>[${xItem.gradeName}] ${xItem.name}</b>（已入储物袋）！`);
      fn.addChronicle(p.regionId, `【仙品落主】${p.name}自${tile.name}夺得秘境孕育之[${xItem.gradeName}]${xItem.name}！`);
    } else if (Math.random() < layer.equipChance * dropScale * shareMult) {
      const tier = layer.equipTiers[GameUtils.randInt(0, layer.equipTiers.length - 1)];
      const item = Math.random() < 0.5 ? createGongfa(tier) : createFabao(tier);
      addToPlayerBag(item); notes.push(`缴获 <b>[${item.gradeName}] ${item.name}</b>（已入储物袋）！`);
    }

    if (layerIdx >= 2) {
      const daoMarkProb = (layerIdx === 3 ? 0.45 : 0.20) * dropScale;
      if (Math.random() < daoMarkProb) {
        p.daoMarks = (p.daoMarks || 0) + 1;
        notes.push(`🌟 触及秘境本源法则，悟得 <b>【天地法则道韵】 ×1</b>（现存 ${p.daoMarks} 枚）！`);
      }
    }

    GE.addLog(ctx.state.year, 'player', `【秘境历练】${p.name}在${tile.name}（${layer.name}）探险 ${targetYears} 年归来，收获 ${stones} 灵石与修为 +${expGain}（煞气 ${fatigue}）。`);
    GE.saveToStorage();
    return { ok: true, title: `${tile.name} · ${layer.name}归来（耗时 ${targetYears} 年）`, msg: `历经 <b>${targetYears} 年</b>秘境探幽，收获灵石 <b>${stones}</b> 枚、修为 <b>+${expGain}</b>、历练感悟 <b>+${8 + layerIdx * 4}</b>。${adv}${notes.length > 0 ? '<br>' + notes.join('<br>') : ''}` };
  }

  function resolveSecretConflict(conflict, choiceIdx) {
    const p = ctx.state.player;
    if (!conflict || !p.alive) return { title: '秘境风波', msg: '风波已平。' };
    const layerIdx = conflict.layerIdx;
    const visitor = GE.getNpcById(conflict.visitorId || (conflict.visitor && conflict.visitor.id)) || conflict.visitor;
    if (!visitor) {
      const delve = playerExploreSecretLayer(layerIdx, { skipConflict: true });
      if (delve && delve.interrupted) return { interrupted: true, interruptedStep: delve.interruptedStep, title: delve.title, msg: delve.msg };
      return { title: `秘境探索 · ${delve.title}`, msg: `原拦路修士已先行遁走，你顺利独探此层：<br>${delve.msg}` };
    }
    if (choiceIdx === 1) {
      GE.addLog(ctx.state.year, 'player', `【秘境避锋】${p.name}主动退避「${visitor.name}」，未入深处争抢机缘。`);
      return { title: '让宝避战 · 安然退走', msg: `你不愿节外生枝，向「${visitor.name}」拱手示意后悄然退回秘境入口。` };
    }
    if (choiceIdx === 2) {
      const bond = GE.getNpcBond(visitor.id);
      if (Math.abs(p.morality - visitor.morality) <= 60 || bond >= 20) {
        p.npcBonds[visitor.id] = GameUtils.clamp(bond + 10, -100, 100);
        const delve = playerExploreSecretLayer(layerIdx, { skipConflict: true, shareMult: 0.75, safetyMult: 0.70 });
        if (delve && delve.interrupted) return { interrupted: true, interruptedStep: delve.interruptedStep, title: delve.title, msg: delve.msg };
        return { title: `联手平分 · ${delve.title}`, msg: `你与「${visitor.name}」约定联手共探、平分所获（好感 +10，风险大幅降低）！<br>${delve.msg}` };
      }
      // 道不同不相为谋，翻脸动手
      const battleRes = fn.resolveDuel(visitor, p, true);
      if (battleRes.outcomeType === 'player_dead') { p.alive = false; p.deathReason = `秘境邀约平分未成遭${visitor.name}反手格杀`; GE.inscribeHallOfFame(p); GE.saveToStorage(); }
      else if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') { fn.handleNpcKilledByPlayer(visitor); }
      return { fought: true, title: '合谋破裂 · 秘境交锋', enemy: visitor, battleRes };
    }

    // choiceIdx === 0: 强夺退敌
    const battleRes = fn.resolveDuel(p, visitor, true);
    if (battleRes.outcomeType === 'player_dead') {
      p.alive = false; p.deathReason = `在秘境与${visitor.name}夺宝死斗身陨`;
      GE.inscribeHallOfFame(p); GE.saveToStorage();
      return { fought: true, title: '夺宝身陨', enemy: visitor, battleRes };
    }
    let interruptedStep = null;
    if (battleRes.winner && battleRes.winner.id === 'player') {
      if (battleRes.outcomeType === 'killed') battleRes.lootInfo = fn.handleNpcKilledByPlayer(visitor);
      const delve = playerExploreSecretLayer(layerIdx, { skipConflict: true });
      if (delve && delve.interrupted) interruptedStep = delve.interruptedStep;
      else battleRes.aftermath = (battleRes.aftermath || '') + `<br><b>扫清拦路敌后深入秘境：</b>${delve.msg}`;
    }
    return { fought: true, interruptedStep, title: `秘境夺宝战 · ${visitor.name}`, enemy: visitor, battleRes };
  }

  function exploreWilderness(regionId, tileIndex) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (p.regionId !== regionId || p.tileIndex !== tileIndex) return { ok: false, msg: '需先移动至该地块方可探索！' };
    if (p.exploredThisYear) return { ok: false, msg: '今年已在此处搜寻过一番。' };
    const tile = GE.getTile(regionId, tileIndex);
    p.exploredThisYear = true;
    fn.addCombatInsight(3);

    const roll = Math.random();
    const mult = GameConfig.REALMS[p.realmIndex].priceMult;
    if (roll < 0.22) {
      return { ok: true, adventureEvent: buildAdventureInstance('wild') };
    } else if (roll < 0.40) {
      // 荒野遇险（妖兽偷袭或散修伏击）
      const localHostile = GE.getNpcsAtLocation(regionId, tileIndex).find(n => !n.isSecludedAncestor && (n.morality <= -35 || n.relations.enemyIds.includes('player')));
      if (localHostile) {
        const bRes = fn.resolveDuel(localHostile, p, false);
        GE.addLog(ctx.state.year, 'player', `【荒野遇敌】${p.name}在${tile.name}搜寻时撞上恶修「${localHostile.name}」交手一场！`);
        return { ok: true, fought: true, enemy: localHostile, battleRes: bRes, msg: `荒野探索惊动了恶修「${localHostile.name}」！` };
      }
      fn.applyInjury(p, 1);
      GE.addLog(ctx.state.year, 'player', `【荒野遇险】${p.name}在${tile.name}踏入残缺妖兽毒沼，轻伤 1 年。`);
      return { ok: true, msg: `你在【${tile.name}】误触荒野凶兽巢穴毒障，负伤退出（重伤 <b>1 年</b>）！` };
    } else if (roll < 0.72) {
      const stones = Math.round(GameUtils.randInt(30, tile.type === 'vein' ? 95 : 65) * Math.max(1, mult * 0.55));
      p.spiritStones += stones;
      GE.addLog(ctx.state.year, 'player', `【荒野寻宝】${p.name}在${tile.name}收获 ${stones} 灵石。`);
      return { ok: true, msg: `你在【${tile.name}】寻得散落灵石 <b>${stones}</b> 枚！` };
    } else if (roll < 0.88) {
      const expGain = capHighRealmAdvExp(p, Math.max(8, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * 0.06)));
      const adv = addPlayerExp(expGain);
      return { ok: true, msg: `你在【${tile.name}】采风观摩天地灵气，略有所悟（修为 <b>+${expGain}</b>）。${adv}` };
    } else {
      return { ok: true, msg: `你在【${tile.name}】搜寻大半日，草木枯寂，一无所获。` };
    }
  }

  // ================= 动态奇遇生成（闭关隔离 + 分阶双边界 + 显式善恶语义） =================
  function buildAdventureInstance(poolMode = 'wild') {
    const p = ctx.state.player;
    const recent = ctx.state.recentAdventures || [];
    const sourceList = poolMode === 'seclusion' ? GameConfig.SECLUSION_EVENTS : GameConfig.ADVENTURES;
    const fitsRealm = (a) => poolMode === 'seclusion'
      ? true
      : (p.realmIndex >= (a.minRealm !== undefined ? a.minRealm : 0) && p.realmIndex <= (a.maxRealm !== undefined ? a.maxRealm : 7));

    let pool = sourceList.filter(a => !recent.includes(a.id) && fitsRealm(a));
    if (pool.length === 0) pool = sourceList.filter(fitsRealm);
    if (pool.length === 0) pool = sourceList;
    const tpl = pool[GameUtils.randInt(0, pool.length - 1)];

    recent.push(tpl.id);
    if (recent.length > 6) recent.shift();
    ctx.state.recentAdventures = recent;

    const regionName = GE.getRegionConfig(p.regionId).name;
    const aliveSects = ctx.state.sects.filter(s => s.alive);
    const pickedSect = aliveSects.length > 0 ? aliveSects[GameUtils.randInt(0, aliveSects.length - 1)] : null;
    const sectName = pickedSect ? pickedSect.name : '古修散脉';

    const deadIds = Object.keys(ctx.state.knownNames || {}).filter(id => id !== 'player' && !GE.getNpcById(id));
    const deadName = deadIds.length > 0 ? ctx.state.knownNames[deadIds[GameUtils.randInt(0, deadIds.length - 1)]] : '某位陨落老怪';

    const costFactor = Math.max(1, GameConfig.REALMS[p.realmIndex].priceMult * 0.65);
    const desc = tpl.desc.replace(/\{region\}/g, regionName).replace(/\{sect\}/g, sectName).replace(/\{dead\}/g, deadName);
    const choices = tpl.choices.map(c => {
      const stoneCost = c.costMult > 0 ? Math.round(c.costMult * costFactor) : 0;
      const label = stoneCost > 0 ? `${c.label} [需消耗 ${stoneCost} 灵石]` : c.label;
      return { label, stoneCost, alignment: c.alignment || 'neutral', moralityDelta: c.moralityDelta || 0 };
    });

    return { id: tpl.id, mode: poolMode, title: tpl.title, desc, choices, context: { regionName, sectId: pickedSect ? pickedSect.id : null, sectName, deadName } };
  }

  function capHighRealmAdvExp(p, rawExp) {
    if (p.realmIndex >= 6) return Math.min(rawExp, Math.floor(GameConfig.REALMS[p.realmIndex].expPerSub * 0.03));
    if (p.realmIndex >= 4) return Math.min(rawExp, Math.floor(GameConfig.REALMS[p.realmIndex].expPerSub * 0.06));
    if (p.realmIndex >= 2) return Math.min(rawExp, Math.floor(GameConfig.REALMS[p.realmIndex].expPerSub * 0.12));
    return rawExp;
  }

  function resolveAdventureChoice(advInstance, choiceIdx) {
    const p = ctx.state.player;
    if (!p.alive) return { title: '已逝', msg: '主角已逝。' };
    const choice = advInstance.choices[choiceIdx];
    const cost = choice ? (choice.stoneCost || 0) : 0;
    if (cost > 0 && p.spiritStones < cost) return { title: advInstance.title, msg: `灵石不足 ${cost} 枚，无功而返。` };
    if (cost > 0) p.spiritStones -= cost;

    const morDelta = choice && choice.moralityDelta !== undefined ? choice.moralityDelta : 0;
    if (morDelta !== 0) {
      p.morality = GameUtils.clamp(p.morality + morDelta, -100, 100);
    }
    const morTxt = morDelta !== 0 ? `（善恶 ${morDelta > 0 ? '+' : ''}${morDelta}）` : '';

    const scale = Math.max(1, GameConfig.REALMS[p.realmIndex].priceMult * 0.65);
    const dropTier = p.realmIndex >= 6
      ? (Math.random() < 0.18 ? 3 : 2)
      : (p.realmIndex >= 4
        ? (Math.random() < 0.45 ? 2 : 1)
        : (p.realmIndex >= 2 ? (Math.random() < 0.55 ? 1 : 0) : (Math.random() < 0.18 ? 1 : 0)));
    const ctxSect = advInstance.context.sectId ? GE.getSect(advInstance.context.sectId) : null;
    const isPassChoice = choice && choice.alignment === 'neutral' && morDelta === 0 && cost === 0 && choiceIdx === advInstance.choices.length - 1;

    if (isPassChoice && advInstance.choices.length >= 3) {
      GE.saveToStorage();
      return { title: advInstance.title, msg: '你未曾涉险，守心静气安然收手。' };
    }

    fn.addCombatInsight(6);
    const fateRoll = Math.random();
    let msg = '';
    const rollAdvDaoMark = () => {
      if (p.realmIndex >= 5 && Math.random() < 0.40) {
        p.daoMarks = (p.daoMarks || 0) + 1;
        return ` 并额外悟得 <b>【天地法则道韵】 ×1</b>（现存 ${p.daoMarks} 枚）！`;
      }
      return '';
    };

    if (cost > 0) {
      if (fateRoll < 0.275) {
        const item = Math.random() < 0.5 ? createGongfa(dropTier) : createFabao(dropTier);
        addToPlayerBag(item);
        const bonusExp = capHighRealmAdvExp(p, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * 0.20));
        const adv = addPlayerExp(bonusExp);
        let xisuiNote = '';
        if (Math.random() < 0.004) { p.pills.xisui = (p.pills.xisui || 0) + 1; xisuiNote = ' 并意外获赠 <b>【洗髓灵液 / 补天丹】 ×1</b>！'; }
        const daoNote = rollAdvDaoMark();
        msg = `此次抉择大获机缘！收获 <b>[${item.gradeName}] ${item.name}</b>（已入储物袋），悟得修为 <b>+${bonusExp}</b>${morTxt}。${adv}${xisuiNote}${daoNote}`;
        fn.addBiography(p, `于${advInstance.context.regionName}事件中得获${item.gradeName}${item.name}。`);
      } else if (fateRoll < 0.55) {
        const bonusExp = capHighRealmAdvExp(p, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * 0.24));
        const stonesRet = Math.round(cost * GameUtils.randFloat(0.60, 1.35));
        p.spiritStones += stonesRet;
        const adv = addPlayerExp(bonusExp);
        const daoNote = rollAdvDaoMark();
        msg = `机缘虽未聚成法宝，却折现灵晶并参透部分玄奥！收回灵石 <b>+${stonesRet}</b>、修为 <b>+${bonusExp}</b>${morTxt}。${adv}${daoNote}`;
      } else if (fateRoll < 0.85) {
        p.physique = Number(Math.min(1.50, p.physique + 0.02).toFixed(2));
        if (ctxSect && ctxSect.alive && choice.alignment === 'good') {
          ctxSect.affinity = GameUtils.clamp(ctxSect.affinity + 15, -100, 100);
          msg = `善举赢得回报！<b>${ctxSect.name}</b>对你心生好感（宗门好感 +15），体魄淬炼 +0.02${morTxt}！`;
        } else {
          msg = `气血道基有所沉淀，体质微获淬炼 +0.02${morTxt}！`;
        }
      } else {
        if (Math.random() < 0.45) { fn.applyInjury(p, 1); msg = `事态有变不慎受损（重伤 <b>1 年</b>），灵石白白损耗${morTxt}。`; }
        else msg = `细查方知虚有其表，灵石空耗${morTxt}……`;
      }
    } else if (choice && choice.alignment === 'evil') {
      if (fateRoll < 0.62) {
        const stones = Math.round(GameUtils.randInt(70, 140) * scale);
        p.spiritStones += stones;
        const daoNote = rollAdvDaoMark();
        if (Math.random() < 0.50) {
          const item = Math.random() < 0.55 ? createFabao(dropTier) : createGongfa(dropTier);
          addToPlayerBag(item);
          msg = `掠夺煞威得手！夺得 <b>${stones} 灵石</b> 与 <b>[${item.gradeName}] ${item.name}</b>${morTxt}。${daoNote}`;
          fn.addBiography(p, `于${advInstance.title}狠辣夺宝，获${item.gradeName}${item.name}。`);
        } else {
          const extraStones = Math.round(stones * 0.60);
          p.spiritStones += extraStones;
          msg = `掠夺煞威得手！对方储物袋法宝早已震碎，抄得现成灵石 <b>${stones + extraStones} 枚</b>${morTxt}。${daoNote}`;
        }
      } else {
        const inj = GameUtils.randInt(1, 3); fn.applyInjury(p, inj);
        if (ctxSect && ctxSect.alive && advInstance.desc.includes(ctxSect.name)) {
          ctxSect.affinity = GameUtils.clamp(ctxSect.affinity - 20, -100, 100);
          msg = `强夺反遭激烈反扑！重伤 <b>${inj} 年</b>退走，且触怒<b>${ctxSect.name}</b>（好感 -20）${morTxt}！`;
        } else msg = `掠夺途中遭禁制反噬！重伤 <b>${inj} 年</b>而归${morTxt}。`;
      }
    } else if (choice && choice.alignment === 'good') {
      if (fateRoll < 0.60) {
        const expGain = capHighRealmAdvExp(p, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * 0.24));
        const adv = addPlayerExp(expGain);
        p.physique = Number(Math.min(1.50, p.physique + 0.02).toFixed(2));
        if (ctxSect && ctxSect.alive && advInstance.desc.includes(ctxSect.name)) {
          ctxSect.affinity = GameUtils.clamp(ctxSect.affinity + 12, -100, 100);
        }
        const daoNote = rollAdvDaoMark();
        msg = `道心通明善果自成！修为 <b>+${expGain}</b>，体魄 +0.02${morTxt}。${adv}${daoNote}`;
      } else if (fateRoll < 0.88) {
        const pKey = getPojingKeyForRealm(p.realmIndex);
        p.pills[pKey] = (p.pills[pKey] || 0) + 1;
        msg = `善因得善报，获赠 <b>${GameConfig.PILLS[pKey].name} ×1</b>${morTxt}！`;
      } else {
        const inj = 1; fn.applyInjury(p, inj);
        msg = `仗义出手虽受微创（重伤 1 年），但问心无愧${morTxt}。`;
      }
    } else {
      if (fateRoll < 0.67) {
        const stones = Math.round(GameUtils.randInt(35, 80) * scale);
        const expGain = capHighRealmAdvExp(p, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * 0.18));
        p.spiritStones += stones;
        const adv = addPlayerExp(expGain);
        const daoNote = rollAdvDaoMark();
        msg = `稳扎稳打另有所得！收获 <b>${stones} 灵石</b>、修为 <b>+${expGain}</b>${morTxt}。${adv}${daoNote}`;
      } else if (fateRoll < 0.82) {
        const item = Math.random() < 0.5 ? createGongfa(dropTier) : createFabao(dropTier);
        addToPlayerBag(item);
        msg = `仔细搜寻竟得意外机缘：<b>[${item.gradeName}] ${item.name}</b> 已入储物袋${morTxt}！`;
      } else {
        fn.applyInjury(p, 1);
        msg = `探索途中惊动古阵余威，受了轻伤（重伤 <b>1 年</b>）退回${morTxt}。`;
      }
    }
    GE.saveToStorage();
    return { title: advInstance.title + ' · 机缘揭晓', msg };
  }

  // ================= 第五阶段主动压迫事件结算 =================

  Object.assign(GE, { getRootElements, inferItemElement, isItemElementMatched, createGongfa, createFabao, getSellPrice, getFabaoTierGap, isFabaoBacklash, getGongfaTierGap, formatItemShort, getMarketStockForRegion, getMarketPojingList, getSecretLayerPreview, getPojingKeyForRealm, getPojingCount, getPillCost, getPlayerUpkeepInfo, getPlayerYearlyProjection, buyPill, useWenmaiPill, getCaveRentCost, rentCave, cancelCaveRental, commissionMarketCraft, refreshRogueTasks, completeRogueTask, useXisuiPill, buyMarketEquip, equipBagItem, unequipSlot, sellBagItem, sellAllBagItems, playerNaturalBreakthrough, playerExploreSecretLayer, resolveSecretConflict, exploreWilderness, resolveAdventureChoice });
  Object.assign(fn, { enforceBagSoftCap, addToPlayerBag, ensureMarketStockByRegion, refreshMarketStock, computePlayerYearlyEconomyAndCult, addPlayerExp, buildAdventureInstance, capHighRealmAdvExp });
})(window.GameEngine);
