/**
 * =========================================================================
 * 凡人流修仙沙盒 · 第五阶段核心演算与存档引擎 (engine.js)
 * 依赖 data.js (window.GameConfig)，无 ES Module 依赖
 * =========================================================================
 */
window.GameUtils = (() => {
  let idSeq = 1;
  function nextId(prefix = 'id') { return `${prefix}_${idSeq++}`; }
  function syncIdSeq(val) { idSeq = Math.max(idSeq, Number(val) || 1); }
  function getIdSeq() { return idSeq; }
  function resetIdSeq() { idSeq = 1; }
  function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
  function randFloat(min, max) { return Math.random() * (max - min) + min; }
  function clamp(val, min, max) { return Math.max(min, Math.min(max, val)); }

  function genName(gender = 'male', existingNameSet = null, customSurname = null) {
    const s = GameConfig.SURNAMES;
    const isFemale = gender === 'female';
    const fPool = isFemale ? GameConfig.FEMALE_NAME_FIRST : GameConfig.MALE_NAME_FIRST;
    const lPool = isFemale ? GameConfig.FEMALE_NAME_SECOND : GameConfig.MALE_NAME_SECOND;

    for (let attempt = 0; attempt < 30; attempt++) {
      const surname = customSurname || s[randInt(0, s.length - 1)];
      const surLast = surname.slice(-1);
      const isSingle = Math.random() < 0.30;
      let candidate = '';
      if (isSingle) {
        let second = lPool[randInt(0, lPool.length - 1)];
        if (second === surLast) second = lPool[randInt(0, lPool.length - 1)];
        if (second === surLast) continue;
        candidate = surname + second;
      } else {
        const first = fPool[randInt(0, fPool.length - 1)];
        const second = lPool[randInt(0, lPool.length - 1)];
        if (first === second || first === surLast || second === surLast) continue;
        candidate = surname + first + second;
      }
      if (!existingNameSet || !existingNameSet.has(candidate)) return candidate;
    }
    const fallbackSurname = customSurname || s[randInt(0, s.length - 1)];
    return fallbackSurname + fPool[randInt(0, fPool.length - 1)] + lPool[randInt(0, lPool.length - 1)];
  }

  function formatNumber(n) { return Math.round(n).toLocaleString('zh-CN'); }
  function formatRealm(realmIndex, subStage) {
    return `${GameConfig.REALMS[realmIndex].name} · ${GameConfig.SUB_STAGES[subStage].name}`;
  }

  function getMoralityTag(val) {
    if (val >= 60) return '正道楷模';
    if (val >= 20) return '心存善念';
    if (val > -20) return '毁誉参半';
    if (val > -60) return '阴狠狡诈';
    return '魔道巨擘';
  }

  function getLoyaltyTag(val, isRogue) {
    if (isRogue) return '无门无派';
    if (val >= 80) return '忠心耿耿';
    if (val >= 50) return '尚算安分';
    if (val >= 25) return '心怀异志';
    return '离心离德';
  }

  function getTreasuryFuzzyTag(treasury) {
    if (treasury >= 200000) return '富可敌国（模糊）';
    if (treasury >= 25000) return '底蕴深厚（模糊）';
    if (treasury >= 3000) return '颇有积蓄（模糊）';
    return '捉襟见肘（模糊）';
  }

  function getAggressivenessFuzzyTag(aggr) {
    if (aggr >= 75) return '穷兵黩武（模糊）';
    if (aggr >= 50) return '野心勃勃（模糊）';
    if (aggr >= 25) return '进退有度（模糊）';
    return '韬光养晦（模糊）';
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  return {
    nextId, syncIdSeq, getIdSeq, resetIdSeq, randInt, randFloat, clamp, genName,
    formatNumber, formatRealm, getMoralityTag, getLoyaltyTag,
    getTreasuryFuzzyTag, getAggressivenessFuzzyTag, escapeHtml
  };
})();

window.GameEngine = (() => {
  let state = null;
  let spatialIndex = {};
  let lastStorageError = '';
  let historySnapshots = [];
  const MAX_HISTORY_SNAPSHOTS = 11;
  const hooks = { onYearEnd: [], onBattleEnd: [] };

  function recordHistorySnapshot() {
    if (!state) return;
    try {
      const snap = JSON.stringify(state);
      const last = historySnapshots[historySnapshots.length - 1];
      if (!last || last.year !== state.year) {
        historySnapshots.push({ year: state.year, snapshot: snap });
        if (historySnapshots.length > MAX_HISTORY_SNAPSHOTS) historySnapshots.shift();
      }
    } catch (_) {}
  }

  function recordDeathReport(details = {}) {
    if (!state) return;
    const p = state.player;
    const curReg = p && p.regionId ? getRegionConfig(p.regionId) : null;
    const curTile = p && p.regionId !== undefined ? getTile(p.regionId, p.tileIndex) : null;
    state.lastDeathReport = {
      year: state.year,
      locationName: details.locationName || ((curReg && curTile) ? `${curReg.name}·${curTile.name}` : '九州未知之地'),
      deadRealm: details.deadRealm || (p ? GameUtils.formatRealm(p.realmIndex, p.subStage) : '未知'),
      killerName: details.killerName || '天地大劫',
      killerRealmText: details.killerRealmText || '未知',
      killerSectName: details.killerSectName || '无门无派',
      enemyBasePower: details.enemyBasePower || 0,
      enemyFinalPower: details.enemyFinalPower || 0,
      playerBasePower: details.playerBasePower || calcCombatPower(state.player),
      playerFinalPower: details.playerFinalPower || calcCombatPower(state.player),
      hadBacklash: Boolean(details.hadBacklash),
      enemyTrump: Boolean(details.enemyTrump),
      playerTrump: Boolean(details.playerTrump),
      battleAttribution: details.battleAttribution || null,
      reason: details.reason || state.player.deathReason || '身死道消'
    };
  }

  function rewindYears(yearsBack = 5) {
    if (!historySnapshots || historySnapshots.length === 0) {
      return { ok: false, msg: '当前对局尚无可用的时光历史快照（需至少经历 1 年推演）。' };
    }
    const curYear = state ? state.year : 1;
    const targetYear = Math.max(1, curYear - yearsBack);
    let chosen = historySnapshots[0];
    for (const entry of historySnapshots) {
      if (entry.year <= targetYear) chosen = entry;
    }
    try {
      const restored = JSON.parse(chosen.snapshot);
      state = restored;
      state.lastDeathReport = null;
      state.pendingEvent = null;
      migrateSaveState(state);
      historySnapshots = historySnapshots.filter(h => h.year <= state.year);
      rebuildSpatialIndex();
      saveToStorage();
      return { ok: true, targetYear: state.year, actualBack: curYear - state.year };
    } catch (e) {
      return { ok: false, msg: `时光回溯解析异常：${e.message}` };
    }
  }

  function getAvailableRewindCount() { return historySnapshots.length; }

  function defaultSectVault(tier = 1, initStock = false) {
    const vault = {
      pills: { pojing_low: 0, pojing_mid: 0, pojing_high: 0, pojing_supreme: 0, wenmai: 0, xisui: 0 },
      items: []
    };
    if (initStock) {
      if (tier === 1) {
        vault.pills.pojing_low = 1;
        vault.items.push(createGongfa(0), createFabao(0));
      } else if (tier === 2) {
        vault.pills.pojing_mid = 2;
        vault.items.push(createGongfa(1), createFabao(1));
      } else {
        vault.pills.pojing_high = 2;
        vault.items.push(createGongfa(2), createFabao(2));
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
    if (!state || !Array.isArray(state.sects)) return 0;
    const alive = state.sects.filter(s => s && s.alive).sort((a, b) => (b.treasury || 0) - (a.treasury || 0));
    if (alive.length === 0) return 0;
    const top = alive.slice(0, 3);
    const sum = top.reduce((acc, s) => acc + (s.treasury || 0), 0);
    return sum / top.length;
  }

  function getXianItemDynamicPrice() {
    return Math.max(80000, Math.round(0.25 * getTop3SectAvgTreasury()));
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
    const price = (keyOrItem && keyOrItem.tier >= 2)
      ? getXianItemDynamicPrice()
      : ((keyOrItem && keyOrItem.price) ? keyOrItem.price : 350);
    return Math.max(5, Math.round(price * 0.85 / unitPrice));
  }

  function leaderRestockSectVault(pillKey, count = 1) {
    const p = state.player;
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
    addLog(state.year, 'sect', `【宝库补货】${sect.name}掌门${p.name}耗费 ${GameUtils.formatNumber(totalCost)} 底蕴，采购【${GameConfig.PILLS[pillKey].name}】×${actualCount} 入库（现存 ${v.pills[pillKey]}/${cap}）。`);
    saveToStorage();
    return { ok: true, msg: `成功动用 <b>${GameUtils.formatNumber(totalCost)} 底蕴</b>采买 <b>${GameConfig.PILLS[pillKey].name} ×${actualCount}</b> 入库（现存 ${v.pills[pillKey]} / ${cap}）！` };
  }

  function injectPersonalStonesToSect(amount) {
    const p = state.player;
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
    addLog(state.year, 'sect', `【掌门注资】${sect.name}掌门${p.name}自掏腰包将 ${GameUtils.formatNumber(amt)} 灵石直接充入宗门国库！`);
    saveToStorage();
    return { ok: true, msg: `已将个人灵石 <b>${GameUtils.formatNumber(amt)} 枚</b>无偿注资进入【${sect.name}】国库（现国库 ${GameUtils.formatNumber(sect.treasury)}）！` };
  }

  function toggleSectAutoRestock() {
    const p = state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门可调整宝库自动采购开关！' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    sect.autoRestockVault = !Boolean(sect.autoRestockVault);
    saveToStorage();
    return {
      ok: true,
      enabled: sect.autoRestockVault,
      msg: sect.autoRestockVault
        ? '已开启【贮宝堂自动采购】：每年净盈余高于安全线时自动按需补丹购宝。'
        : '已关闭【贮宝堂自动采购】：国库盈余将完整留存用于升阶圣地与修筑大阵（推荐）。'
    };
  }

  function setSectRecruitPolicy(sectId, policy) {
    const p = state.player;
    if (!p.alive || !p.sectId || p.sectId !== sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门可调整招新门槛！' };
    }
    const sect = getSect(sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    const validRoots = ['wei', 'zhen', 'yi', 'tian'];
    const minRealm = GameUtils.clamp(Number(policy.minRealm || 0), 0, 5);
    const minRootTier = validRoots.includes(policy.minRootTier) ? policy.minRootTier : 'wei';
    sect.recruitPolicy = { minRealm, minRootTier };
    saveToStorage();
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
    if (!state || !state.militaryAccess || !movingSectId || !blockerSectId) return 0;
    return state.militaryAccess[`${movingSectId}__${blockerSectId}`] || 0;
  }

  function buyMilitaryAccess(blockerSectId) {
    const p = state.player;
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
    if (!state.militaryAccess) state.militaryAccess = {};
    mySect.treasury -= cost;
    state.militaryAccess[`${mySect.id}__${blocker.id}`] = state.year + 5;
    addLog(state.year, 'sect', `【假途借道】${mySect.name}向${blocker.name}缴纳 ${cost} 底蕴，购得 5 年军事通行权（至第 ${state.year + 5} 年）！`);
    saveToStorage();
    return { ok: true, msg: `耗费 <b>${cost} 底蕴</b>，获【${blocker.name}】5 年军事通行权（至第 ${state.year + 5} 年）！` };
  }

  // ================= 空间哈希索引（O(N) 性能核心） =================
  function spatialKey(regionId, tileIndex) { return `${regionId}:${tileIndex}`; }

  function rebuildSpatialIndex() {
    spatialIndex = {};
    if (!state) return;
    for (const n of state.npcs) {
      const k = spatialKey(n.regionId, n.tileIndex);
      if (!spatialIndex[k]) spatialIndex[k] = [];
      spatialIndex[k].push(n);
    }
    for (const r of state.rogueNpcs) {
      const k = spatialKey(r.regionId, r.tileIndex);
      if (!spatialIndex[k]) spatialIndex[k] = [];
      spatialIndex[k].push(r);
    }
  }

  function getNpcsAtLocation(regionId, tileIndex) {
    return spatialIndex[spatialKey(regionId, tileIndex)] || [];
  }

  // ================= 完全随机 4 大洲生成 =================
  function rollRegionConfigs() {
    const lex = GameConfig.REGION_LEXICON;
    const tiers = [];
    for (let i = 0; i < 4; i++) {
      const r = Math.random();
      tiers.push(r < 0.45 ? 1 : (r < 0.80 ? 2 : 3));
    }
    // 硬保底：4 洲至少 1 个 3 级顶级圣域
    if (!tiers.includes(3)) {
      tiers[GameUtils.randInt(0, 3)] = 3;
    }

    const usedRegNames = new Set();
    const usedSecNames = new Set();
    const usedMktNames = new Set();

    const pickUnique = (pool, usedSet, fallback) => {
      for (let i = 0; i < 40; i++) {
        const cand = pool[GameUtils.randInt(0, pool.length - 1)];
        if (!usedSet.has(cand)) { usedSet.add(cand); return cand; }
      }
      return fallback;
    };

    const configs = [];
    for (let i = 0; i < 4; i++) {
      const t = tiers[i];
      const meta = lex.tierMeta[t];
      let regName = '';
      for (let attempt = 0; attempt < 40; attempt++) {
        const pre = lex.prefixes[GameUtils.randInt(0, lex.prefixes.length - 1)];
        const sufList = lex.suffixesByTier[t];
        const suf = sufList[GameUtils.randInt(0, sufList.length - 1)];
        const cand = pre + suf;
        if (!usedRegNames.has(cand)) { regName = cand; usedRegNames.add(cand); break; }
      }
      if (!regName) regName = `玄域第${i + 1}洲`;

      const secretName = pickUnique(lex.secretNames, usedSecNames, `古秘境${i + 1}`);
      const marketName = pickUnique(lex.marketNames, usedMktNames, `${regName.slice(0, 2)}坊市`);

      // 随机分配不碰撞的特殊格子索引（先避开宗门槽位）
      const occupied = new Set(meta.sectSlots);
      const pickFreeIdx = () => {
        for (let k = 0; k < 50; k++) {
          const idx = GameUtils.randInt(0, 24);
          if (!occupied.has(idx)) { occupied.add(idx); return idx; }
        }
        for (let idx = 0; idx < 25; idx++) { if (!occupied.has(idx)) { occupied.add(idx); return idx; } }
        return 0;
      };

      const secretIdx = pickFreeIdx();
      const marketIdx = pickFreeIdx();
      const tianjiIdx = pickFreeIdx();
      const teleportIdx = pickFreeIdx();

      configs.push({
        id: `reg_${i}`,
        name: regName,
        regionTier: t,
        subtitle: meta.subtitle,
        desc: t === 3
          ? `天地灵气如海的顶级圣域，承载合体大乘修士毫无压力。`
          : (t === 2 ? `灵脉丰沛的腹地大洲，可稳妥供养至化神期修士。` : `灵气较稀薄的边陲洲域，最适合炼气筑基修士起步。`),
        auraTier: meta.auraTier,
        auraMax: meta.auraMax,
        auraCurrent: meta.auraMax,
        inDecline: false,
        sectCount: meta.sectCount,
        sectTier: meta.sectTier,
        sectSlots: [...meta.sectSlots],
        secret: { idx: secretIdx, id: `sr_reg_${i}`, name: secretName, desc: `${regName}最神秘的四层公共试炼禁地，内蕴海量天材地宝。` },
        secretTreasures: { xianItems: 0, xisuiPills: 0 },
        market: { idx: marketIdx, name: marketName, desc: `${regName}最大的修仙集市，丹药与珍宝阁法器一应俱全。` },
        tianjiIdx,
        teleportIdx
      });
    }
    return configs;
  }

  // ================= 地图、距离与路径计算 =================
  function getRegionConfigs() { return state ? state.regionConfigs : []; }
  function getRegionConfig(regionId) {
    return (state && state.regionConfigs.find(r => r.id === regionId)) || (state && state.regionConfigs[0]);
  }
  function getRegionTiles(regionId) { return state.regions[regionId] || []; }
  function getTile(regionId, tileIndex) {
    const tiles = getRegionTiles(regionId);
    return tiles[tileIndex] || tiles[0];
  }

  function getNeighborIndices(idx) {
    const row = Math.floor(idx / 5), col = idx % 5, res = [];
    if (row > 0) res.push((row - 1) * 5 + col);
    if (row < 4) res.push((row + 1) * 5 + col);
    if (col > 0) res.push(row * 5 + (col - 1));
    if (col < 4) res.push(row * 5 + (col + 1));
    return res;
  }

  function getManhattanDistance(idx1, idx2) {
    const r1 = Math.floor(idx1 / 5), c1 = idx1 % 5;
    const r2 = Math.floor(idx2 / 5), c2 = idx2 % 5;
    return Math.abs(r1 - r2) + Math.abs(c1 - c2);
  }

  function buildManhattanPath(fromIdx, toIdx) {
    const path = [];
    let r = Math.floor(fromIdx / 5), c = fromIdx % 5;
    const tr = Math.floor(toIdx / 5), tc = toIdx % 5;
    while (r !== tr) {
      r += tr > r ? 1 : -1;
      path.push(r * 5 + c);
    }
    while (c !== tc) {
      c += tc > c ? 1 : -1;
      path.push(r * 5 + c);
    }
    return path;
  }

  function getTravelYears(fromIdx, toIdx, realmIndex, options = {}) {
    const d = getManhattanDistance(fromIdx, toIdx);
    if (d === 0) return 0;
    const rates = [6, 4, 2, 1, 0.5, 0.34, 0.25, 0.15];
    const rate = rates[GameUtils.clamp(realmIndex || 0, 0, rates.length - 1)];

    const regId = options.regionId || (state && state.player ? state.player.regionId : '');
    const isCaravan = Boolean(options.isCaravan || (state && state.player && Array.isArray(state.player.activeMissions) &&
      state.player.activeMissions.some(m => m.status === '进行中' && m.hasCaravanShuttle && m.targetRegionId === regId && m.targetTileIndex === toIdx)));
    if (isCaravan) return Math.max(1, d);

    let friendly = Boolean(options.friendly);
    if (!friendly && state && state.player && state.player.sectId) {
      const pSectId = state.player.sectId;
      const pathTiles = [fromIdx, ...buildManhattanPath(fromIdx, toIdx)];
      friendly = pathTiles.every(idx => {
        const t = getTile(regId, idx);
        if (!t || !t.owner) return false;
        return t.owner === pSectId || isVassalOrSuzerain(pSectId, t.owner) || getSectRelation(pSectId, t.owner) === '同盟';
      });
    }

    if (friendly && (realmIndex || 0) === 0 && d === 1) return 2;
    const raw = d * rate * (friendly ? 0.5 : 1.0);
    let years = (realmIndex || 0) <= 3 ? Math.max(1, Math.round(raw)) : Math.floor(raw);
    if (d >= 3 && years < 1) years = 1;
    return years;
  }

  function isSameLocation(a, b) { return a.regionId === b.regionId && a.tileIndex === b.tileIndex; }

  function getRandomRogueLocation(forcedRegionId = null) {
    const regs = state.regionConfigs;
    const rId = forcedRegionId || regs[GameUtils.randInt(0, regs.length - 1)].id;
    const tiles = getRegionTiles(rId);
    const candidates = [];
    tiles.forEach((t, idx) => { if (t.type === 'wild' || t.type === 'vein' || t.type === 'market') candidates.push(idx); });
    const idx = candidates.length > 0 ? candidates[GameUtils.randInt(0, candidates.length - 1)] : 0;
    return { regionId: rId, tileIndex: idx };
  }

  // ================= 灵根工厂 =================
  function createSpiritRoot(forcedTier = null) {
    let tier = forcedTier;
    if (!tier) {
      const r = Math.random();
      if (r < 0.06) tier = 'tian';
      else if (r < 0.18) tier = 'yi';
      else if (r < 0.60) tier = 'zhen';
      else tier = 'wei';
    }
    const cfg = GameConfig.SPIRIT_ROOTS[tier] || GameConfig.SPIRIT_ROOTS.zhen;
    return {
      tier: cfg.tier, name: cfg.name,
      subtypeName: cfg.subtypes[GameUtils.randInt(0, cfg.subtypes.length - 1)],
      cultMult: cfg.cultMult, combatMult: cfg.combatMult, baseBreak: cfg.baseBreak, color: cfg.color
    };
  }

  // ================= 列传、编年史与防幽灵引用 =================
  function addBiography(entity, text, critical = false) {
    if (!entity) return;
    if (!entity.biography) entity.biography = [];
    entity.biography.push({ year: state ? state.year : 1, text, critical });
    if (entity.biography.length > GameConfig.MAX_BIO) {
      const nonCritIdx = entity.biography.findIndex(b => !b.critical);
      if (nonCritIdx >= 0) entity.biography.splice(nonCritIdx, 1);
      else entity.biography.shift();
    }
  }

  function addChronicle(regionId, text) {
    if (!state) return;
    const rName = regionId && regionId !== 'all' ? getRegionConfig(regionId).name : '九州';
    state.chronicles.unshift({ year: state.year, regionId: regionId || 'all', regionName: rName, text });
    if (state.chronicles.length > GameConfig.MAX_CHRONICLES) state.chronicles.length = GameConfig.MAX_CHRONICLES;
  }

  function setPendingEvent(type, payload = {}) {
    if (!state || !type) return null;
    state.pendingEvent = { type, payload };
    saveToStorage();
    return state.pendingEvent;
  }

  function getPendingEvent() {
    return state && state.pendingEvent ? state.pendingEvent : null;
  }

  function clearPendingEvent(doSave = false) {
    if (!state) return;
    state.pendingEvent = null;
    if (doSave) saveToStorage();
  }

  function addLog(year, category, text, opts = 'major') {
    if (!state) return;
    const isObj = opts && typeof opts === 'object';
    const silent = isObj ? Boolean(opts.silent) : opts === 'silent';
    if (silent) return;
    const importance = isObj ? (opts.importance || 'major') : (opts === 'minor' ? 'minor' : 'major');
    state.logs.unshift({ year, category, text, minor: importance === 'minor' });
    if (state.logs.length > GameConfig.MAX_LOGS) {
      // 优先淘汰最老的 minor 杂讯，为 major 要闻保留至少 200 条配额
      let majorCount = 0;
      for (const l of state.logs) { if (!l.minor) majorCount++; }
      const targetMax = GameConfig.MAX_LOGS;
      if (majorCount <= targetMax) {
        for (let i = state.logs.length - 1; i >= 0 && state.logs.length > targetMax; i--) {
          if (state.logs[i].minor) state.logs.splice(i, 1);
        }
      }
      if (state.logs.length > targetMax) state.logs.length = targetMax;
    }
  }

  function registerKnownName(entity) {
    if (!state || !entity) return;
    state.knownNames[entity.id] = entity.name;
  }

  function getEntityDisplayName(id) {
    if (!state || !id) return '无名修士';
    if (id === 'player') return state.player.name;
    const live = getNpcById(id);
    if (live) return live.name;
    const snap = state.knownNames[id];
    return snap ? `${snap}（已故）` : '故人（已故）';
  }

  function ensureArchivedRelations(p) {
    if (!p) return { masterIds: [], apprenticeIds: [], spouseIds: [], childIds: [] };
    if (!p.archivedRelations || typeof p.archivedRelations !== 'object') {
      p.archivedRelations = { masterIds: [], apprenticeIds: [], spouseIds: [], childIds: [] };
    }
    for (const k of ['masterIds', 'apprenticeIds', 'spouseIds', 'childIds']) {
      if (!Array.isArray(p.archivedRelations[k])) p.archivedRelations[k] = [];
    }
    return p.archivedRelations;
  }

  function getPlayerArchivedRelations() {
    if (!state || !state.player) return { masterIds: [], apprenticeIds: [], spouseIds: [], childIds: [] };
    return ensureArchivedRelations(state.player);
  }

  function cleanupDeadEntityRefs(deadId) {
    if (!state || !deadId) return;
    const deadNpc = getNpcById(deadId);
    if (deadNpc) {
      state.knownNames[deadId] = deadNpc.name;
      if (!state.memorialArchive) state.memorialArchive = {};
      const dSect = deadNpc.sectId ? getSect(deadNpc.sectId) : null;
      state.memorialArchive[deadId] = {
        id: deadNpc.id,
        name: deadNpc.name,
        gender: deadNpc.gender || 'male',
        realmIndex: deadNpc.realmIndex,
        realmText: GameUtils.formatRealm(deadNpc.realmIndex, deadNpc.subStage),
        sectId: deadNpc.sectId || null,
        sectName: dSect ? dSect.name : (deadNpc.formerSectTitle || '散修'),
        role: deadNpc.role || '散修',
        rootTier: deadNpc.spiritRoot ? deadNpc.spiritRoot.tier : 'wei',
        rootName: deadNpc.spiritRoot ? deadNpc.spiritRoot.subtypeName : '未知灵根',
        age: deadNpc.age,
        deathYear: state.year,
        biography: Array.isArray(deadNpc.biography) ? deadNpc.biography.slice(-10) : []
      };
    }

    // 归档主角已逝关系（在世槽位释放，历史师徒/道侣/子嗣写入 archivedRelations 供追忆）
    const p = state.player;
    if (p) {
      const arch = ensureArchivedRelations(p);
      const pushArch = (arr, id) => { if (id && !arr.includes(id)) arr.push(id); };
      if (p.relations && p.relations.masterId === deadId) pushArch(arch.masterIds, deadId);
      if (p.relations && Array.isArray(p.relations.apprenticeIds) && p.relations.apprenticeIds.includes(deadId)) pushArch(arch.apprenticeIds, deadId);
      const spIds = p.relations ? (Array.isArray(p.relations.spouseIds) ? p.relations.spouseIds : (p.relations.spouseId ? [p.relations.spouseId] : [])) : [];
      if (spIds.includes(deadId)) pushArch(arch.spouseIds, deadId);
      if (Array.isArray(p.childNpcIds) && p.childNpcIds.includes(deadId)) pushArch(arch.childIds, deadId);
    }

    if (state.player.npcBonds && deadId in state.player.npcBonds) delete state.player.npcBonds[deadId];
    if (state.player.unlockedIntel && deadId in state.player.unlockedIntel) delete state.player.unlockedIntel[deadId];
    if (state.player.fatedRivalId === deadId) state.player.fatedRivalId = null;
    if (Array.isArray(state.player.companionIds)) {
      state.player.companionIds = state.player.companionIds.filter(id => id !== deadId);
    }
    if (Array.isArray(state.player.childNpcIds)) {
      state.player.childNpcIds = state.player.childNpcIds.filter(id => id !== deadId);
    }
    if (Array.isArray(state.player.activeBounties)) {
      state.player.activeBounties = state.player.activeBounties.filter(b => (typeof b === 'string' ? b : b && b.npcId) !== deadId);
    }

    const scrub = (ent) => {
      if (!ent || !ent.relations) return;
      if (ent.relations.masterId === deadId) ent.relations.masterId = null;
      if (Array.isArray(ent.relations.spouseIds)) {
        ent.relations.spouseIds = ent.relations.spouseIds.filter(id => id !== deadId);
        ent.relations.spouseId = ent.relations.spouseIds[0] || null;
      } else if (ent.relations.spouseId === deadId) {
        ent.relations.spouseId = null;
      }
      if (Array.isArray(ent.relations.apprenticeIds) && ent.relations.apprenticeIds.length > 0) {
        ent.relations.apprenticeIds = ent.relations.apprenticeIds.filter(id => id !== deadId);
      }
      if (Array.isArray(ent.relations.enemyIds) && ent.relations.enemyIds.length > 0) {
        ent.relations.enemyIds = ent.relations.enemyIds.filter(id => id !== deadId);
      }
    };

    scrub(state.player);
    for (const n of state.npcs) scrub(n);
    for (const r of state.rogueNpcs) scrub(r);
  }

  function getAllSpouseIds(ent) {
    if (!ent || !ent.relations) return [];
    const list = Array.isArray(ent.relations.spouseIds) ? [...ent.relations.spouseIds] : [];
    if (ent.relations.spouseId && !list.includes(ent.relations.spouseId)) list.unshift(ent.relations.spouseId);
    return [...new Set(list)].filter(Boolean);
  }

  function isSpouseOf(entA, entB) {
    if (!entA || !entB || !entA.relations || !entB.relations) return false;
    const idA = entA.isPlayer ? 'player' : entA.id;
    const idB = entB.isPlayer ? 'player' : entB.id;
    return getAllSpouseIds(entA).includes(idB) || getAllSpouseIds(entB).includes(idA);
  }

  function isKinOrMentorBetween(entA, entB) {
    if (!entA || !entB || !entA.relations || !entB.relations) return false;
    const idA = entA.isPlayer ? 'player' : entA.id;
    const idB = entB.isPlayer ? 'player' : entB.id;
    if (entA.relations.masterId === idB || entB.relations.masterId === idA) return true;
    if ((entA.relations.apprenticeIds || []).includes(idB) || (entB.relations.apprenticeIds || []).includes(idA)) return true;
    if ((entA.childNpcIds || []).includes(idB) || (entB.childNpcIds || []).includes(idA)) return true;
    if ((entA.relations.parentIds || []).includes(idB) || (entB.relations.parentIds || []).includes(idA)) return true;
    return false;
  }

  function applyKarmaOnKill(victim, killer) {
    if (!victim || !killer || !victim.relations) return;
    const rel = victim.relations;
    const avengersIds = [];
    if (rel.masterId && rel.masterId !== killer.id) avengersIds.push(rel.masterId);
    for (const sId of getAllSpouseIds(victim)) {
      if (sId !== killer.id && !avengersIds.includes(sId)) avengersIds.push(sId);
    }
    for (const aId of (rel.apprenticeIds || [])) { if (aId !== killer.id && !avengersIds.includes(aId)) avengersIds.push(aId); }

    for (const avId of avengersIds) {
      const avenger = avId === 'player' ? state.player : getNpcById(avId);
      if (!avenger) continue;
      if (!avenger.relations.enemyIds.includes(killer.id)) avenger.relations.enemyIds.push(killer.id);
      if (killer.isPlayer && !avenger.isPlayer) state.player.npcBonds[avenger.id] = -100;
      addBiography(avenger, `因【${victim.name}】惨遭【${killer.name}】毒手，立誓报此血海深仇！`, true);
    }

    // 若主角为掌门且麾下门人斩杀敌宗长老/掌门/老祖，触发敌宗问罪最后通牒
    if (!killer.isPlayer && killer.sectId && victim.sectId && killer.sectId !== victim.sectId &&
        (victim.role === '长老' || victim.role === '太上长老' || victim.role === '掌门' || victim.role === '太上老祖') &&
        state && state.player && state.player.alive && state.player.sectId === killer.sectId && state.player.role === '掌门' && !state.pendingUltimatum) {
      const vSect = getSect(victim.sectId);
      if (vSect && vSect.alive) {
        state.pendingUltimatum = {
          killerSectId: killer.sectId,
          victimSectId: victim.sectId,
          victimSectName: vSect.name,
          killerId: killer.id,
          killerName: killer.name,
          victimName: victim.name,
          victimRole: victim.role,
          isLeaderOrAncestor: victim.role === '掌门' || victim.role === '太上老祖' || victim.role === '太上长老'
        };
      }
    }
  }

  // ================= 宗门外交、梯队产出与领土加成 =================
  function sectPairKey(a, b) { return a < b ? `${a}__${b}` : `${b}__${a}`; }
  function getSectRelation(a, b) { return (!a || !b || a === b) ? '同宗' : (state.sectRelations[sectPairKey(a, b)] || '中立'); }
  function setSectRelation(a, b, rel) { if (a && b && a !== b) state.sectRelations[sectPairKey(a, b)] = rel; }
  function getSect(sectId) { return state.sects.find(s => s.id === sectId) || null; }

  function getSectOwnedTiles(sectId) {
    const owned = [];
    for (const r of state.regionConfigs) {
      state.regions[r.id].forEach((t, idx) => {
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
    const p = state.player;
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
    addLog(state.year, 'sect', `【堂口扩建】${sect.name}将【${def ? def.name : hallKey}】升至 ${hall.level} 级！`);
    saveToStorage();
    return { ok: true, msg: `【${def ? def.name : hallKey}】已升至 <b>${hall.level} 级</b>！` };
  }

  function setSectHallRatios(arg1, arg2) {
    const p = state.player;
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
    const p = state.player;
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
    const p = state.player;
    const sectId = arg2 !== undefined ? arg1 : p.sectId;
    const hallKey = arg2 !== undefined ? arg2 : arg1;
    if (!p.sectId || p.sectId !== sectId || (p.role !== '长老' && p.role !== '太上长老')) return { ok: false, msg: '仅本宗长老或太上长老可向掌门建言！' };
    const sect = getSect(sectId);
    if (!sect) return { ok: false, msg: '宗门不存在。' };
    const leader = getSectMembers(sect.id, false).find(m => m.role === '掌门');
    const leaderBond = leader ? getNpcBond(leader.id) : 20;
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
      addLog(state.year, 'sect', `【长老建言获准】${sect.name}掌门采纳${p.name}建议，重点倾斜人力至【${def ? def.name : hallKey}】(40%)！`);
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
    const p = state.player;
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
      addLog(state.year, 'sect', `【大阵修复】${sect.name}掌门${p.name}耗费 ${GameUtils.formatNumber(repCost)} 底蕴重修护山大阵（Lv.${lv}）！`);
      saveToStorage();
      return { ok: true, msg: `耗费 <b>${GameUtils.formatNumber(repCost)} 底蕴</b>成功修复 Lv.${lv} 护山大阵！` };
    }
    if (lv >= 10) return { ok: false, msg: '护山大阵已达十阶绝品上限！' };
    const cost = getArrayUpgradeCost(sect);
    if (sect.treasury < cost) return { ok: false, msg: `宗门底蕴不足（升阶大阵需 ${GameUtils.formatNumber(cost)} 灵石）！` };
    sect.treasury -= cost;
    sect.arrayLevel = lv + 1;
    const wasShattered = Boolean(sect.arrayShattered);
    sect.arrayShattered = false;
    addLog(state.year, 'sect', `【大阵升阶】${sect.name}耗费 ${GameUtils.formatNumber(cost)} 底蕴，护山大阵晋升至 <b>Lv.${sect.arrayLevel}</b>${wasShattered ? '（同步重塑阵基）' : ''}！`);
    saveToStorage();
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
    const tile = getTile(regionId, tileIndex);
    const rCfg = getRegionConfig(regionId);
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
    const p = state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门可耗费国库底蕴修筑或升级领地法阵！' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    const tile = getTile(regionId, tileIndex);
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
    addLog(state.year, 'sect', `【领地布阵】${sect.name}耗费 ${GameUtils.formatNumber(info.cost)} 底蕴，在${getRegionConfig(regionId).name}·【${tile.name}】建成【${meta.name} Lv.${tile.arrayLevel}】（防卫 ×${mult.toFixed(2)}）！`);
    saveToStorage();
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
    const tile = getTile(regionId, tileIndex);
    const rCfg = getRegionConfig(regionId);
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
    const p = state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门可耗费底蕴开垦或培育本宗地脉！' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    const tile = getTile(regionId, tileIndex);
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
    addLog(state.year, 'sect', `【地脉开垦】${sect.name}耗费 ${GameUtils.formatNumber(info.cost)} 底蕴，将${getRegionConfig(regionId).name}·【${tile.name}】由${info.fromLabel}培育为【${info.toLabel}】！`);
    saveToStorage();
    return { ok: true, msg: `耗费 <b>${GameUtils.formatNumber(info.cost)} 底蕴</b>，成功将【${tile.name}】升品为 <b>${info.toLabel}（×${gradeMeta.mult}）</b>！` };
  }

  function getSectTerritoryBonuses(sectId) {
    const sect = getSect(sectId);
    const tierMult = sect ? (sect.tier === 3 ? 30 : (sect.tier === 2 ? 6 : 1)) : 1;
    const hallBonuses = getSectHallBonuses(sect);

    const owned = getSectOwnedTiles(sectId);
    let sectTileCount = 0, wildCount = 0, veinCount = 0;
    let rawYield = 0;
    for (const o of owned) {
      const tRegCfg = getRegionConfig(o.regionId);
      const declScale = (tRegCfg && tRegCfg.inDecline) ? 0.5 : 1.0;
      const regMult = tRegCfg ? (tRegCfg.regionTier === 3 ? 30 : (tRegCfg.regionTier === 2 ? 6 : 1)) : 1;
      if (o.tile.type === 'sect') {
        sectTileCount++;
        rawYield += 360 * tierMult;
      } else if (o.tile.type === 'vein') {
        veinCount++;
        const effMult = Math.min(tierMult, regMult);
        const julingMult = (o.tile.arrayLevel > 0 && (o.tile.arrayType || 'xuanwu') === 'juling')
          ? (1 + 0.20 * o.tile.arrayLevel)
          : 1.0;
        rawYield += 240 * declScale * (o.tile.veinMult || 1.0) * effMult * julingMult;
      } else {
        wildCount++;
        const effMult = Math.min(tierMult, regMult);
        rawYield += 90 * declScale * effMult;
      }
    }
    const nonHomeCount = wildCount + veinCount;
    const capBonus = Math.floor(nonHomeCount / 2);
    const cultBonus = Math.min(0.40, veinCount * 0.04);
    const salaryBonus = veinCount * 0.10;
    const treasuryYield = Math.round(rawYield * (1 + hallBonuses.zhubaoYieldBonus));
    return { totalTiles: owned.length, sectTileCount, wildCount, veinCount, tierMult, capBonus, cultBonus, salaryBonus, treasuryYield, hallBonuses };
  }

  function getSectEconomyBreakdown(sectId) {
    const sect = getSect(sectId);
    if (!sect) return { gross: 0, fixedMaintenance: 0, arrayUpkeep: 0, hallUpkeep: 0, highRealmStipend: 0, adminUpkeep: 0, distributable: 0, isAusterity: false, fiscalDeficit: false, actualPerDisciple: 0, saintDividend: 0, totalDiscipleSub: 0, netOutput: 0, highTierPool: 0, leaderDividend: 0, elderDividendEach: 0, grandElderDividendEach: 0, refGrandElderShare: 0, refLeaderShare: 0, refElderShare: 0, memberDividends: {}, totalElderPaid: 0, totalHighPaid: 0, treasuryKeep: 0, netTreasuryDelta: 0, grandElderCap: 0, elderCap: 0, grandElderCount: 0, elderCount: 0, coreGuestCount: 0, terr: { totalTiles: 0, sectTileCount: 0, wildCount: 0, veinCount: 0, tierMult: 1, capBonus: 0, cultBonus: 0, salaryBonus: 0, treasuryYield: 0 } };
    const terr = getSectTerritoryBonuses(sectId);
    const members = getSectMembers(sectId, true).filter(m => !m.isSecludedAncestor);
    const disciples = members.filter(m => m.role === '弟子');
    const coreGuests = members.filter(m => m.role === '核心客卿');
    const elders = members.filter(m => m.role === '长老');
    const grandElders = members.filter(m => m.role === '太上长老');
    const seatCaps = getSectSeatCaps(sect.tier || 1);

    const sectReg = getRegionConfig(sect.regionId);
    const regCostScale = !sectReg ? 1.0 : (sectReg.regionTier === 3 ? 1.0 : (sectReg.regionTier === 2 ? 0.55 : 0.25));

    const gross = terr.treasuryYield;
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
    let fixedMaintenance = arrayUpkeep + hallUpkeep + highRealmStipend + adminUpkeep;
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
      gross, fixedMaintenance, arrayUpkeep, hallUpkeep, highRealmStipend, adminUpkeep,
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

  function getNpcById(npcId) {
    return state.npcs.find(n => n.id === npcId) || state.rogueNpcs.find(n => n.id === npcId) || null;
  }

  // ================= 灵根属性契合度 & 功法法宝 =================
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
    const affix = GameConfig.FABAO_AFFIXES[GameUtils.randInt(0, GameConfig.FABAO_AFFIXES.length - 1)];
    const name = names[GameUtils.randInt(0, names.length - 1)];
    return {
      id: GameUtils.nextId('fb'), kind: 'fabao', tier: g.tier, gradeName: g.name,
      name, element: inferItemElement(name),
      combatBonus: Number(GameUtils.randFloat(g.fabaoCombat[0], g.fabaoCombat[1]).toFixed(2)),
      affix: { ...affix }, price: GameUtils.randInt(g.priceRange[0], g.priceRange[1])
    };
  }

  function getSellPrice(item) {
    if (!item) return 20;
    const basePrice = (item.tier >= 2 && state) ? getXianItemDynamicPrice() : (item.price || 150);
    return Math.max(20, Math.round(basePrice * 0.45));
  }

  function enforceBagSoftCap(targetPlayer) {
    const p = targetPlayer || (state && state.player);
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
    if (soldCount > 0 && state && p === state.player) {
      addLog(state.year, 'player', `【行囊精简】储物袋超过 60 件上限，自动将 ${soldCount} 件低阶冗余装备折现 +${gainedStones} 灵石！`);
    }
    return gainedStones;
  }

  function addToPlayerBag(item) {
    if (!state || !state.player || !item) return;
    if (!Array.isArray(state.player.bag)) state.player.bag = [];
    state.player.bag.push(item);
    enforceBagSoftCap();
  }

  function getFabaoTierGap(entity, fabao) {
    if (!entity || !fabao) return 0;
    const cap = entity.realmIndex <= 1 ? 0 : (entity.realmIndex <= 3 ? 1 : 2);
    return Math.max(0, fabao.tier - cap);
  }

  function isFabaoBacklash(entity, fabao) {
    return getFabaoTierGap(entity, fabao) >= 1;
  }

  function getGongfaTierGap(entity, gongfa) {
    if (!entity || !gongfa) return 0;
    const cap = entity.realmIndex <= 1 ? 0 : (entity.realmIndex <= 3 ? 1 : 2);
    return Math.max(0, gongfa.tier - cap);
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
    return `[${item.gradeName}]${elTag} ${item.name}（战+${Math.round(item.combatBonus * 100)}% · ${item.affix.name}${matchTag}${warnTxt}）`;
  }

  function refreshMarketStock(silent = false) {
    const stock = [];
    const count = GameUtils.randInt(3, 4);
    for (let i = 0; i < count; i++) {
      // 珍宝阁仅刷新凡品与灵品（严禁刷出仙品）
      const tier = Math.random() < 0.55 ? 0 : 1;
      stock.push(Math.random() < 0.5 ? createGongfa(tier) : createFabao(tier));
    }
    state.marketStock = stock;
    state.lastMarketRefreshYear = state.year;
    if (!silent) addLog(state.year, 'sect', `【珍宝阁上新】四大洲坊市珍宝阁十年期满，新到一批凡/灵品功法与本命法宝！`, 'minor');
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
    const resolvedId = pillId === 'pojing' ? getPojingKeyForRealm(state.player.realmIndex) : pillId;
    if (resolvedId === 'xisui') return getXisuiDynamicPrice();
    if (resolvedId === 'wenmai') return 1800;
    const pill = GameConfig.PILLS[resolvedId];
    if (!pill) return 0;
    if (pill.fixedCost) return pill.fixedCost;
    const effRealm = pill.tierRange ? Math.max(state.player.realmIndex, pill.tierRange[0]) : state.player.realmIndex;
    return Math.round(pill.baseCost * GameConfig.REALMS[effRealm].priceMult);
  }

  // ================= 闭关维持费（大洲正向租金 + 修炼倍率） & 战力 / 破境公式 =================
  function getPlayerUpkeepInfo() {
    const p = state.player;
    if (p.subStage === 3) {
      return { raw: 0, actual: 0, deductionPct: 0, regionMult: 1, cultRegionMult: 1, doubled: false, pausedBottleneck: true };
    }
    const base = GameConfig.REALMS[p.realmIndex].upkeep;
    const rCfg = getRegionConfig(p.regionId);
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

  function getCombatBreakdown(entity) {
    if (!entity) return null;
    const realm = GameConfig.REALMS[entity.realmIndex];
    const sub = GameConfig.SUB_STAGES[entity.subStage];
    const sect = entity.sectId ? getSect(entity.sectId) : null;
    const sectMult = sect ? sect.combatMult : 1.0;
    const rootMult = entity.spiritRoot ? entity.spiritRoot.combatMult : 1.0;

    const baseCore = realm.basePower * sub.mult * entity.physique * sectMult * rootMult;
    const gongfaMatched = Boolean(entity.gongfa && isItemElementMatched(entity, entity.gongfa));
    const gongfaMatchBonus = gongfaMatched ? 0.15 : 0;
    let gongfaBonus = 0;
    let gongfaGap = 0;
    if (entity.gongfa) {
      gongfaGap = getGongfaTierGap(entity, entity.gongfa);
      const gfCombat = gongfaGap >= 1 ? entity.gongfa.combatBonus * 0.50 : entity.gongfa.combatBonus;
      gongfaBonus = gfCombat + gongfaMatchBonus;
    }
    let fabaoBonus = 0;
    let fabaoGap = 0;
    let fabaoZeroed = false;
    const fabaoMatched = Boolean(entity.fabao && isItemElementMatched(entity, entity.fabao));
    if (entity.fabao) {
      fabaoGap = getFabaoTierGap(entity, entity.fabao);
      const fbMatchBonus = fabaoMatched ? 0.15 : 0;
      if (fabaoGap === 0) fabaoBonus = entity.fabao.combatBonus + fbMatchBonus;
      else if (fabaoGap === 1) fabaoBonus = entity.fabao.combatBonus * 0.50 + fbMatchBonus;
      else {
        if ((entity.injuredYears || 0) > 0) { fabaoBonus = 0; fabaoZeroed = true; }
        else fabaoBonus = entity.fabao.combatBonus * 0.80 + fbMatchBonus;
      }
    }
    const injuryMult = (entity.injuredYears || 0) > 0 ? 0.5 : 1.0;
    const exclMult = (entity.realmExclusionYears || 0) > 0 ? 0.90 : 1.0;
    const finalVal = Math.max(1, Math.round(baseCore * (1 + gongfaBonus + fabaoBonus) * injuryMult * exclMult));
    const critChance = (entity.fabao && entity.fabao.affix && entity.fabao.affix.id === 'crit_double') ? 0.20 : 0.10;
    return {
      name: entity.name,
      realmText: GameUtils.formatRealm(entity.realmIndex, entity.subStage),
      baseCore: Math.round(baseCore),
      physique: entity.physique,
      sectMult,
      rootMult,
      gongfaPct: Math.round(gongfaBonus * 100),
      gongfaGap,
      gongfaMatched,
      fabaoPct: Math.round(fabaoBonus * 100),
      fabaoGap,
      fabaoZeroed,
      fabaoMatched,
      injuryMult,
      exclMult,
      critChance,
      power: finalVal
    };
  }

  function calcCombatPower(entity) {
    const bd = getCombatBreakdown(entity);
    return bd ? bd.power : 1;
  }

  function computePlayerYearlyEconomyAndCult(activityMode = 'seclusion') {
    const p = state && state.player;
    if (!p) return { stoneIncome: 0, caveCost: 0, upkeepCost: 0, netStones: 0, expGain: 0, canCultivate: false, pausedBottleneck: false, julingBonusPct: 0 };
    const effMode = activityMode;
    const playerSect = p.sectId ? getSect(p.sectId) : null;
    let stoneIncome = GameConfig.ROGUE_INCOME_BY_REALM[p.realmIndex] || 0;
    if (playerSect && playerSect.alive) {
      const econ = getSectEconomyBreakdown(playerSect.id);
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
    const curTile = getTile(p.regionId, p.tileIndex);
    if (curTile && curTile.owner && curTile.arrayLevel > 0 && (curTile.arrayType || 'xuanwu') === 'juling') {
      const isFriendlyTile = curTile.owner === p.sectId ||
        (p.sectId && (isVassalOrSuzerain(p.sectId, curTile.owner) || getSectRelation(p.sectId, curTile.owner) === '同盟'));
      if (isFriendlyTile) julingBonusPct = curTile.arrayLevel * 5;
    }

    if (p.subStage < 3 && cultModeEff > 0) {
      const pRegion = getRegionConfig(p.regionId);
      const pTerr = playerSect ? getSectTerritoryBonuses(playerSect.id) : null;
      const pHall = playerSect ? getSectHallBonuses(playerSect) : null;
      const arrayCultMult = (playerSect && !playerSect.arrayShattered) ? (1 + (Math.max(1, playerSect.arrayLevel || 1) - 1) * 0.02) : 1.0;
      const sectCultMult = (playerSect && !playerSect.fiscalDeficit)
        ? (playerSect.cultSpeedMult * (1 + pTerr.cultBonus + (pHall ? pHall.yanwuCultBonus : 0)) * arrayCultMult)
        : 1.0;
      const rootCultMult = p.spiritRoot ? p.spiritRoot.cultMult : 1.0;
      const gfGap = p.gongfa ? getGongfaTierGap(p, p.gongfa) : 0;
      const gongfaElemBonus = (p.gongfa && isItemElementMatched(p, p.gongfa)) ? 0.20 : 0;
      const gongfaCultBase = p.gongfa ? (gfGap >= 1 ? p.gongfa.cultBonus * 0.50 : p.gongfa.cultBonus) : 0;
      const gongfaCultMult = p.gongfa ? (1 + gongfaCultBase + gongfaElemBonus) : 1.0;
      const masterNpc = p.relations.masterId ? getNpcById(p.relations.masterId) : null;
      const masterBonus = (masterNpc && masterNpc.realmIndex > p.realmIndex) ? 0.12 : 0;
      const aliveSpouses = (p.relations.spouseIds && p.relations.spouseIds.length > 0 ? p.relations.spouseIds : (p.relations.spouseId ? [p.relations.spouseId] : []))
        .filter(id => Boolean(getNpcById(id)));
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

  function getBreakthroughGateCheck(player = state && state.player) {
    if (!player) return { ok: false, missing: ['角色不存在'], daoMarksCost: 0 };
    const r = player.realmIndex || 0;
    if (r < 3) return { ok: true, missing: [], daoMarksCost: 0 };
    const missing = [];
    const rCfg = getRegionConfig(player.regionId);
    const hasXianGongfa = Boolean(player.gongfa && player.gongfa.tier >= 2);
    const hasXianFabao = Boolean(player.fabao && player.fabao.tier >= 2);
    const hasLingGongfa = Boolean(player.gongfa && player.gongfa.tier >= 1);
    const insight = player.combatInsight || 0;
    const phy = player.physique || 1.0;
    const daoMarks = player.daoMarks || 0;
    let daoMarksCost = 0;

    if (r === 3) {
      if (!hasLingGongfa) missing.push('穿戴灵品及以上主修功法');
      if (insight < 40) missing.push(`实战感悟 ≥ 40（当前 ${insight}）`);
      if (!rCfg || rCfg.regionTier < 2) missing.push('身处 2 级腹地大洲或 3 级圣域');
    } else if (r === 4) {
      daoMarksCost = 1;
      if (!hasXianGongfa && !hasXianFabao) missing.push('穿戴至少 1 件仙品功法或法宝');
      if (insight < 60) missing.push(`实战感悟 ≥ 60（当前 ${insight}）`);
      if (daoMarks < 1) missing.push(`天地法则道韵 ≥ 1 枚（当前 ${daoMarks}）`);
    } else if (r === 5 || r === 6) {
      daoMarksCost = 2;
      if (!hasXianGongfa) missing.push('穿戴仙品主修功法');
      if (!hasXianFabao) missing.push('穿戴仙品本命法宝');
      if (phy < 1.20) missing.push(`体质倍率 ≥ 1.20×（当前 ${phy.toFixed(2)}×）`);
      if (insight < 75) missing.push(`实战感悟 ≥ 75（当前 ${insight}）`);
      if (!rCfg || rCfg.regionTier !== 3) missing.push('身处 3 级顶级圣域');
      if (daoMarks < 2) missing.push(`天地法则道韵 ≥ 2 枚（当前 ${daoMarks}）`);
    } else if (r >= 7) {
      daoMarksCost = 3;
      if (!hasXianGongfa) missing.push('穿戴仙品主修功法');
      if (!hasXianFabao) missing.push('穿戴仙品本命法宝');
      if (phy < 1.35) missing.push(`体质倍率 ≥ 1.35×（当前 ${phy.toFixed(2)}×）`);
      if (insight < 90) missing.push(`实战感悟 ≥ 90（当前 ${insight}）`);
      if (daoMarks < 3) missing.push(`天地法则道韵 ≥ 3 枚（当前 ${daoMarks}）`);
    }
    return { ok: missing.length === 0, missing, daoMarksCost };
  }

  function getBreakthroughRate(entity, usePill = false) {
    if (entity && entity.isPlayer) {
      const gate = getBreakthroughGateCheck(entity);
      if (!gate.ok) return 0;
    }
    const sect = entity.sectId ? getSect(entity.sectId) : null;
    const sectBonus = sect ? sect.breakthroughBonus : 0;
    const saintBonus = (sect && sect.saintChildId === entity.id) ? 0.10 : 0;
    const daoInjuryPenalty = (entity.daoInjury || 0) * 0.15;

    if (entity.realmIndex >= 7) {
      const pillAsc = usePill ? 0.15 : 0;
      const phyAsc = Math.max(0, ((entity.physique || 1.0) - 1.35) * 0.40);
      return GameUtils.clamp(0.15 + pillAsc + sectBonus * 0.5 + phyAsc - daoInjuryPenalty, 0, 0.40);
    }

    const physiqueBonus = Math.max(0, ((entity.physique || 1.0) - 1.0) * 0.25);
    const pillBonus = usePill ? 0.20 : 0;
    let insightBonus = 0;
    if (entity.isPlayer && entity.realmIndex >= 2) {
      const ins = entity.combatInsight || 0;
      if (ins < 20) insightBonus = -0.15;
      else if (ins >= 60) insightBonus = 0.10;
    }

    if (entity.realmIndex >= 3) {
      // 元婴及以上废除灵根突破特权与保底积淀，全员统一法则基准率
      const lawBase = [0, 0, 0, 0.32, 0.22, 0.14, 0.10][entity.realmIndex] || 0.10;
      return GameUtils.clamp(lawBase + physiqueBonus + sectBonus + saintBonus + pillBonus + insightBonus - daoInjuryPenalty, 0, 0.55);
    }

    const rootBase = entity.spiritRoot ? entity.spiritRoot.baseBreak : 0.35;
    const realmPenalty = GameConfig.REALMS[entity.realmIndex].breakPenalty;
    const pityBonus = Math.min(0.18, entity.breakPity || 0);
    return GameUtils.clamp(rootBase - realmPenalty + physiqueBonus + sectBonus + saintBonus + pillBonus + pityBonus + insightBonus - daoInjuryPenalty, 0, 0.92);
  }

  function addCombatInsight(delta) {
    const p = state.player;
    p.combatInsight = GameUtils.clamp((p.combatInsight || 0) + delta, 0, 100);
  }

  function getSectMembers(sectId, includePlayer = true) {
    const list = state.npcs.filter(n => n.sectId === sectId);
    if (includePlayer && state.player.alive && state.player.sectId === sectId) list.push(state.player);
    return list;
  }

  function getSectConventionalPower(sectId) {
    let sum = 0;
    for (const m of getSectMembers(sectId, true)) {
      if (!m.isSecludedAncestor) sum += calcCombatPower(m);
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

  function applyInjury(entity, years) {
    entity.injuredYears = Math.max(entity.injuredYears || 0, years);
    if (entity.status !== '秘境中') entity.status = '重伤';
  }

  function clearInjury(entity) {
    entity.injuredYears = 0;
    if (entity.status === '重伤') entity.status = '正常';
  }

  function rollNpcEquipTier(realmIndex) {
    if (realmIndex >= 4) return Math.random() < 0.72 ? 2 : 1;
    if (realmIndex >= 2) return Math.random() < 0.20 ? 2 : (Math.random() < 0.78 ? 1 : 0);
    if (realmIndex === 1) return Math.random() < 0.35 ? 1 : 0;
    return Math.random() < 0.10 ? 1 : 0;
  }

  function getAliveNameSet() {
    const set = new Set();
    if (!state) return set;
    if (state.player && state.player.alive && state.player.name) set.add(state.player.name);
    for (const n of (state.npcs || [])) if (n && n.name) set.add(n.name);
    for (const r of (state.rogueNpcs || [])) if (r && r.name) set.add(r.name);
    return set;
  }

  function createNpc({
    sectId = null, realmIndex = 0, subStage = 0, age = null, role = null,
    customMorality = null, customLoyalty = null, regionId = null, tileIndex = null,
    forcedRootTier = null, isSecludedAncestor = false, gender = null
  }) {
    const sect = sectId ? getSect(sectId) : null;
    const realm = GameConfig.REALMS[realmIndex];
    const minAge = 15 + realmIndex * 24;
    const maxAge = Math.max(minAge + 5, Math.floor(realm.lifespan * 0.58));
    const finalAge = age !== null ? age : GameUtils.randInt(minAge, maxAge);
    const finalGender = (gender === 'male' || gender === 'female') ? gender : (Math.random() < 0.5 ? 'male' : 'female');

    let loyalty = 0;
    if (sect) {
      const low = GameUtils.clamp(sect.loyaltyRange[0] + (sect.extraLoyalty || 0), 10, 95);
      const high = GameUtils.clamp(sect.loyaltyRange[1] + (sect.extraLoyalty || 0), low + 5, 100);
      loyalty = customLoyalty !== null ? customLoyalty : GameUtils.randInt(low, high);
    }

    const morality = customMorality !== null
      ? customMorality
      : GameUtils.clamp(GameUtils.randInt(-85, 85) + (sect ? sect.moralityBias : 0), -100, 100);

    let locRegion = regionId, locTile = tileIndex;
    if (locRegion === null || locTile === null) {
      if (sect) { locRegion = sect.regionId; locTile = sect.homeTileIndex; }
      else { const rr = getRandomRogueLocation(); locRegion = rr.regionId; locTile = rr.tileIndex; }
    }

    const gfTier = rollNpcEquipTier(realmIndex);
    const fbTier = realmIndex <= 1 ? (Math.random() < 0.10 ? 1 : 0) : (realmIndex <= 3 ? (Math.random() < 0.10 ? 2 : 1) : 2);
    const spiritRoot = createSpiritRoot(forcedRootTier);
    const npc = {
      id: GameUtils.nextId('npc'),
      isPlayer: false,
      gender: finalGender,
      name: GameUtils.genName(finalGender, state ? getAliveNameSet() : null),
      age: finalAge,
      lifespan: realm.lifespan,
      realmIndex, subStage,
      exp: GameUtils.randInt(0, Math.floor(realm.expPerSub * 0.7)),
      spiritRoot,
      physique: Number(GameUtils.randFloat(0.85, 1.20).toFixed(2)),
      morality, loyalty,
      status: isSecludedAncestor ? '闭死关' : '正常',
      realmTimer: 0, seclusionTimer: 0, injuredYears: 0, daoInjury: 0, breakPity: 0,
      retiredFromLeader: false,
      spiritStones: Math.round(80 * realm.priceMult),
      sectContribution: 0,
      pojingCount: 0,
      sectId, role: role || (sectId ? '弟子' : '散修'),
      isSecludedAncestor, formerSectTitle: null, bounty: 0,
      regionId: locRegion, tileIndex: locTile,
      gongfa: Math.random() < 0.88 ? createGongfa(gfTier) : null,
      fabao: Math.random() < 0.78 ? createFabao(fbTier) : null,
      relations: { masterId: null, apprenticeIds: [], spouseId: null, spouseIds: [], enemyIds: [] },
      biography: [], lastGiftYear: 0, lastTalkYear: 0, lastSparYear: 0, lastTeachYear: 0
    };

    if (sect) addBiography(npc, `以【${spiritRoot.name}】资质在${sect.name}修行，历任${npc.role}。`, true);
    else addBiography(npc, `以【${spiritRoot.name}】散修之身行走${getRegionConfig(locRegion).name}。`, true);
    if (state) registerKnownName(npc);
    return npc;
  }

  // ================= 宗门生成与平衡锁 =================
  function generateSectDefinition(regionCfg, slotIdx, usedNames, colorIdx) {
    const styles = ['righteous', 'neutral', 'sinister'];
    const styleKey = styles[GameUtils.randInt(0, 2)];
    const lex = GameConfig.SECT_LEXICON[styleKey];
    const suffixes = lex.suffixes[regionCfg.sectTier];

    let name = '';
    for (let attempt = 0; attempt < 40; attempt++) {
      const candidate = lex.prefixes[GameUtils.randInt(0, lex.prefixes.length - 1)] + suffixes[GameUtils.randInt(0, suffixes.length - 1)];
      if (!usedNames.has(candidate)) { name = candidate; usedNames.add(candidate); break; }
    }
    if (!name) name = `玄宗${usedNames.size + 1}`;

    const trait = GameConfig.SECT_TRAITS[GameUtils.randInt(0, GameConfig.SECT_TRAITS.length - 1)];
    const tierNames = { 1: '二流小派', 2: '一流大宗', 3: '顶级圣地' };
    const servants = regionCfg.sectTier === 1 ? GameUtils.randInt(300, 800) : (regionCfg.sectTier === 2 ? GameUtils.randInt(2000, 5000) : GameUtils.randInt(10000, 18000));
    const treasury = regionCfg.sectTier === 1 ? 800 : (regionCfg.sectTier === 2 ? 12000 : 90000);

    return {
      id: GameUtils.nextId('sect'), name,
      tier: regionCfg.sectTier, tierName: tierNames[regionCfg.sectTier],
      style: styleKey, styleLabel: lex.label,
      color: GameConfig.SECT_COLORS[colorIdx % GameConfig.SECT_COLORS.length],
      regionId: regionCfg.id, homeTileIndex: slotIdx,
      servants, treasury, aggressiveness: 30,
      traitText: trait.traitText,
      desc: `${regionCfg.name}${tierNames[regionCfg.sectTier]}（${lex.label}），门下杂役约 ${GameUtils.formatNumber(servants)} 人。${trait.desc}`,
      combatMult: trait.combatMult, cultSpeedMult: trait.cultSpeedMult, breakthroughBonus: trait.breakthroughBonus,
      secretGainMult: trait.secretGainMult, secretRiskMult: trait.secretRiskMult, salaryMult: trait.salaryMult,
      extraLoyalty: trait.extraLoyalty || 0, loyaltyRange: lex.loyaltyRange, moralityBias: lex.moralityBias,
      affinity: 0, blacklisted: false, pursuitCooldown: 0, intelUnlocked: false,
      arrayLevel: 1,
      arrayShattered: false, alive: true, fiscalDeficit: false,
      autoRestockVault: false,
      saintChildId: null, saintCooldown: 0, annihilationWarWith: null,
      suzerainId: null,
      underAttackSinceYear: 0,
      lastLevyYear: -30,
      recruitPolicy: defaultRecruitPolicy(regionCfg.sectTier),
      vault: defaultSectVault(regionCfg.sectTier, true),
      halls: defaultSectHalls()
    };
  }

  function populateSectNpcs(sect) {
    if (sect.tier === 1) {
      state.npcs.push(createNpc({ sectId: sect.id, realmIndex: 3, subStage: GameUtils.randInt(0, 2), customLoyalty: GameUtils.randInt(68, 95), forcedRootTier: Math.random() < 0.4 ? 'yi' : 'zhen' }));
      for (let i = 0; i < 3; i++) state.npcs.push(createNpc({ sectId: sect.id, realmIndex: 2, subStage: GameUtils.randInt(0, 2) }));
      for (let i = 0; i < 8; i++) state.npcs.push(createNpc({ sectId: sect.id, realmIndex: Math.random() < 0.6 ? 0 : 1, subStage: GameUtils.randInt(0, 3) }));
    } else if (sect.tier === 2) {
      state.npcs.push(createNpc({ sectId: sect.id, realmIndex: 4, subStage: GameUtils.randInt(1, 2), customLoyalty: GameUtils.randInt(70, 96), forcedRootTier: Math.random() < 0.45 ? 'tian' : 'yi' }));
      for (let i = 0; i < 5; i++) state.npcs.push(createNpc({ sectId: sect.id, realmIndex: 3, subStage: GameUtils.randInt(0, 2) }));
      for (let i = 0; i < 10; i++) state.npcs.push(createNpc({ sectId: sect.id, realmIndex: Math.random() < 0.55 ? 2 : 1, subStage: GameUtils.randInt(0, 3) }));
    } else {
      state.npcs.push(createNpc({ sectId: sect.id, realmIndex: Math.random() < 0.6 ? 6 : 7, subStage: GameUtils.randInt(0, 1), role: '太上老祖', customLoyalty: 100, forcedRootTier: 'tian', isSecludedAncestor: true }));
      state.npcs.push(createNpc({ sectId: sect.id, realmIndex: 5, subStage: GameUtils.randInt(0, 2), customLoyalty: GameUtils.randInt(72, 95), forcedRootTier: 'tian' }));
      for (let i = 0; i < 5; i++) state.npcs.push(createNpc({ sectId: sect.id, realmIndex: Math.random() < 0.65 ? 4 : 3, subStage: GameUtils.randInt(0, 2) }));
      for (let i = 0; i < 11; i++) state.npcs.push(createNpc({ sectId: sect.id, realmIndex: Math.random() < 0.65 ? 2 : 1, subStage: GameUtils.randInt(0, 3) }));
    }
    rerankSect(sect.id, true);
  }

  function balanceSameTierSects() {
    for (const tier of [1, 2, 3]) {
      const group = state.sects.filter(s => s.tier === tier);
      if (group.length < 2) continue;
      for (let iter = 0; iter < 50; iter++) {
        group.sort((a, b) => getSectConventionalPower(b.id) - getSectConventionalPower(a.id));
        const strongest = group[0], weakest = group[group.length - 1];
        const maxP = getSectConventionalPower(strongest.id), minP = getSectConventionalPower(weakest.id);
        if (minP > 0 && maxP <= minP * 1.25) break;
        const weakMems = getSectMembers(weakest.id, false).filter(m => !m.isSecludedAncestor).sort((a, b) => calcCombatPower(b) - calcCombatPower(a));
        const wTarget = weakMems[iter % Math.min(4, weakMems.length)];
        if (wTarget) {
          if (wTarget.subStage < 3) wTarget.subStage += 1;
          else if (wTarget.physique < 1.38) wTarget.physique = Number(Math.min(1.40, wTarget.physique + 0.08).toFixed(2));
        }
        const strongMems = getSectMembers(strongest.id, false).filter(m => !m.isSecludedAncestor).sort((a, b) => calcCombatPower(b) - calcCombatPower(a));
        const sTarget = strongMems[iter % Math.min(4, strongMems.length)];
        if (sTarget) {
          if (sTarget.subStage > 0) sTarget.subStage -= 1;
          else if (sTarget.physique > 0.85) sTarget.physique = Number(Math.max(0.82, sTarget.physique - 0.06).toFixed(2));
        }
      }
      group.forEach(s => rerankSect(s.id, true));
    }
  }

  // ================= 命定宿敌分配 =================
  function assignFatedRival(silent = false) {
    const p = state.player;
    if (!p.alive) return;
    if (p.fatedRivalId && getNpcById(p.fatedRivalId)) return;

    const all = [...state.npcs, ...state.rogueNpcs].filter(n =>
      !n.isSecludedAncestor && n.status !== '秘境中' &&
      n.id !== p.relations.masterId && !isSpouseOf(p, n) &&
      !p.relations.apprenticeIds.includes(n.id) &&
      Math.abs(n.realmIndex - p.realmIndex) <= 1
    );
    if (all.length === 0) return;

    const sameRegion = all.filter(n => n.regionId === p.regionId && (n.morality < 10 || (n.sectId && getSect(n.sectId).aggressiveness >= 50)));
    const pool = sameRegion.length > 0 ? sameRegion : all;
    const rival = pool[GameUtils.randInt(0, pool.length - 1)];
    p.fatedRivalId = rival.id;
    addBiography(p, `与天骄「${rival.name}」针锋相对，结为【命定宿敌】。`, true);
    addBiography(rival, `视「${p.name}」为平生大敌，立誓争锋高下。`, true);
    if (!silent) {
      addLog(state.year, 'player', `【命定宿敌】道途争锋！你与同阶天骄「${rival.name}」（${GameUtils.formatRealm(rival.realmIndex, rival.subStage)}）结为命定宿敌！`);
    }
  }

  // ================= 初始化世界 =================
  function initWorld(charOptions = {}) {
    GameUtils.resetIdSeq();
    const regionConfigs = charOptions.regionConfigs
      ? JSON.parse(JSON.stringify(charOptions.regionConfigs))
      : rollRegionConfigs();

    // 默认推荐出生在最低梯队洲
    const sortedByTier = [...regionConfigs].sort((a, b) => a.regionTier - b.regionTier);
    const startRegionId = charOptions.startRegionId || sortedByTier[0].id;
    const startRegionCfg = regionConfigs.find(r => r.id === startRegionId) || regionConfigs[0];
    const startTileIdx = startRegionCfg.market.idx;

    const chosenRoot = createSpiritRoot(charOptions.rootTier || null);
    const initPhysique = charOptions.physique !== undefined ? GameUtils.clamp(Number(charOptions.physique), 0.80, 1.50) : 1.00;
    const initMorality = charOptions.morality !== undefined ? GameUtils.clamp(Number(charOptions.morality), -100, 100) : 0;
    const initStones = charOptions.spiritStones !== undefined ? GameUtils.clamp(Number(charOptions.spiritStones), 0, 2000) : 50;
    const difficultyMode = charOptions.difficultyMode === 'peaceful' ? 'peaceful' : 'ruthless';
    const playerGender = charOptions.gender === 'female' ? 'female' : 'male';

    const lex = GameConfig.REGION_LEXICON;
    const regions = {};
    const sects = [];
    const usedNames = new Set();
    let colorIdx = 0;

    for (const rCfg of regionConfigs) {
      const tiles = [];
      for (let idx = 0; idx < 25; idx++) {
        if (idx === rCfg.secret.idx) {
          tiles.push({ id: rCfg.secret.id, type: 'secret', name: rCfg.secret.name, desc: rCfg.secret.desc, owner: null, fixedNeutral: true });
        } else if (idx === rCfg.market.idx) {
          tiles.push({ id: `${rCfg.id}_mkt`, type: 'market', name: rCfg.market.name, desc: rCfg.market.desc, owner: null, fixedNeutral: true });
        } else if (idx === rCfg.tianjiIdx) {
          tiles.push({ id: `${rCfg.id}_tianji`, type: 'tianji', name: `${rCfg.name.slice(0, 2)}天机分楼`, desc: '中立天机分楼，可付费购买全九州修士与宗门精确情报。', owner: null, fixedNeutral: true });
        } else if (idx === rCfg.teleportIdx) {
          tiles.push({ id: `${rCfg.id}_tp`, type: 'teleport', name: `${rCfg.name.slice(0, 2)}传送阵`, desc: `上古跨洲传送阵，耗费 ${GameConfig.TELEPORT_COST} 灵石可瞬间传送至其他大洲。`, owner: null, fixedNeutral: true });
        } else if (rCfg.sectSlots.includes(idx)) {
          const sectDef = generateSectDefinition(rCfg, idx, usedNames, colorIdx++);
          sects.push(sectDef);
          tiles.push({ id: `sect_${sectDef.id}`, type: 'sect', sectId: sectDef.id, name: sectDef.name, desc: sectDef.desc, owner: sectDef.id, fixedNeutral: false });
        } else {
          const isVein = Math.random() < (rCfg.regionTier === 3 ? 0.35 : (rCfg.regionTier === 2 ? 0.28 : 0.20));
          const wName = isVein
            ? lex.veinNames[GameUtils.randInt(0, lex.veinNames.length - 1)]
            : lex.wildNames[GameUtils.randInt(0, lex.wildNames.length - 1)];
          const vg = isVein ? rollVeinGrade() : null;
          tiles.push({
            id: `${rCfg.id}_w_${idx}`,
            type: isVein ? 'vein' : 'wild',
            name: wName,
            veinGrade: vg ? vg.grade : null,
            veinGradeLabel: vg ? vg.gradeLabel : null,
            veinMult: vg ? vg.mult : 1.0,
            desc: isVein
              ? `【${vg.gradeLabel} · 产出×${vg.mult}】灵气充沛的无主灵脉，占领后按宗门梯队产出丰厚灵石底蕴，并提升全宗修炼速度 +4% 与分红补贴 +10%。`
              : '无主荒野之地，占领后稳定产出底蕴，每多占 2 块非山门领地核心编制上限 +1。',
            owner: null,
            fixedNeutral: false
          });
        }
      }
      regions[rCfg.id] = tiles;
    }

    state = {
      version: 6,
      year: 1,
      difficultyMode,
      regionConfigs,
      nextTideYear: GameUtils.randInt(300, 500),
      player: {
        id: 'player',
        isPlayer: true,
        gender: playerGender,
        name: (charOptions.name || '').trim() || GameUtils.genName(playerGender),
        age: 16,
        lifespan: GameConfig.REALMS[0].lifespan,
        realmIndex: 0, subStage: 0, exp: 0,
        spiritRoot: chosenRoot,
        physique: Number(initPhysique.toFixed(2)),
        morality: initMorality,
        loyalty: 80,
        spiritStones: initStones,
        combatInsight: 25,
        sectId: null, role: '散修', status: '正常',
        injuredYears: 0, daoInjury: 0, breakPity: 0, lowStoneSlowdown: false, kills: 0,
        bounty: 0, bountyDeterrence: 0, deterrence: 0, realmExclusionYears: 0, retiredFromLeader: false,
        sectContribution: 0, suixiShards: 0,
        daoMarks: 0, julingUsedInSub: false, donateStoneCountYear: 0, nextTribulationYear: 0,
        pills: { pojing_low: 0, pojing_mid: 0, pojing_high: 0, pojing_supreme: 0, wenmai: 0, xisui: 0 },
        secretFatigue: 0, lastWenmaiYear: -10, craftThisYear: false, caveRental: null,
        lastNpcProactiveYear: 0, expeditionId: null, demotedCooldown: 0, lastCallHelpYear: -20,
        bountiesCompleted: 0, activeBounties: [],
        gongfa: createGongfa(0), fabao: null, bag: [],
        activeMissions: [], companionIds: [], children: [], childNpcIds: [],
        lastMentorTeachYear: 0, teachCountThisYear: 0, lastDoubleCultYear: 0, lastMasterGuardYear: -100,
        unlockedIntel: {}, npcBonds: {},
        relations: { masterId: null, apprenticeIds: [], spouseId: null, spouseIds: [], enemyIds: [] },
        archivedRelations: { masterIds: [], apprenticeIds: [], spouseIds: [], childIds: [] },
        biography: [],
        fatedRivalId: null,
        nemesisCooldown: 0,
        oppressionCooldown: 0,
        nextTournamentYear: GameUtils.randInt(25, 35),
        alive: true, ascended: false, hallInscribed: false, peakCombatPower: 0, deathReason: '',
        exploredThisYear: false,
        regionId: startRegionId,
        tileIndex: startTileIdx
      },
      sects, regions, sectRelations: {}, militaryAccess: {}, expeditions: [],
      rogueTasks: [], lastRogueTaskYear: 0,
      npcs: [], rogueNpcs: [], knownNames: {}, memorialArchive: {},
      logs: [], chronicles: [], recentWarReports: [], lastDeathReport: null, pendingEvent: null,
      marketStock: [], lastMarketRefreshYear: 1, recentAdventures: [],
      sectTasks: [], lastTaskRefreshYear: 0,
      viewRegionId: startRegionId, selectedTileIndex: startTileIdx
    };
    historySnapshots = [];
    state.player.peakCombatPower = calcCombatPower(state.player);

    registerKnownName(state.player);
    addBiography(state.player, `年方十六，携【${chosenRoot.subtypeName}】踏入${startRegionCfg.name}，开启仙途。`, true);

    for (const sect of state.sects) {
      populateSectNpcs(sect);
      updateSectAggressiveness(sect);
    }
    balanceSameTierSects();

    const initRogueCount = GameConfig.INIT_ROGUE_COUNT || 110;
    for (let i = 0; i < initRogueCount; i++) {
      const rCfg = regionConfigs[i % regionConfigs.length];
      const rr = getRandomRogueLocation(rCfg.id);
      const minR = rCfg.regionTier === 3 ? 2 : (rCfg.regionTier === 2 ? 1 : 0);
      const maxR = rCfg.regionTier === 3 ? 4 : (rCfg.regionTier === 2 ? 3 : 2);
      state.rogueNpcs.push(createNpc({
        sectId: null, realmIndex: GameUtils.randInt(minR, maxR), subStage: GameUtils.randInt(0, 3),
        regionId: rr.regionId, tileIndex: rr.tileIndex
      }));
    }

    for (const n of state.npcs) registerKnownName(n);
    for (const r of state.rogueNpcs) registerKnownName(r);

    // 开局为 6~10 名恶修（善恶 <= -50）挂上天机血榜初始悬赏
    const wantedCount = GameUtils.randInt(6, 10);
    const evilPool = [...state.rogueNpcs, ...state.npcs]
      .filter(n => !n.isSecludedAncestor && (n.morality || 0) <= -50)
      .sort(() => Math.random() - 0.5);
    const fallbackEvil = evilPool.length >= wantedCount
      ? evilPool
      : [...state.rogueNpcs, ...state.npcs].filter(n => !n.isSecludedAncestor).sort((a, b) => (a.morality || 0) - (b.morality || 0));
    for (let wi = 0; wi < Math.min(wantedCount, fallbackEvil.length); wi++) {
      const wn = fallbackEvil[wi];
      if ((wn.morality || 0) > -50) wn.morality = GameUtils.randInt(-85, -50);
      wn.bounty = GameUtils.randInt(60, 200);
    }

    assignFatedRival(true);
    refreshMarketStock(true);
    rebuildSpatialIndex();

    addLog(1, 'player', `【踏入仙途】${state.player.name}（${chosenRoot.subtypeName}）现身${startRegionCfg.name}，开启凡人修仙之路。`);
    addChronicle('all', `四大洲天地初开（${regionConfigs.map(r => r.name).join('、')}），【${state.player.name}】踏入仙途。`);
    saveToStorage();
  }

  // ================= 同洲赶路（按步真实推进，修复遇袭回原点 Bug） & 跨洲传送 =================
  function syncCompanionsToPlayer() {
    const p = state.player;
    if (!p || !Array.isArray(p.companionIds) || p.companionIds.length === 0) return;
    p.companionIds = p.companionIds.filter(id => Boolean(getNpcById(id)));
    for (const cId of p.companionIds) {
      const comp = getNpcById(cId);
      if (comp) {
        comp.regionId = p.regionId;
        comp.tileIndex = p.tileIndex;
      }
    }
  }

  function leavePlayerExpedition() {
    if (!state || !state.player) return { ok: false, msg: '状态异常。' };
    const p = state.player;
    if (!p.expeditionId) return { ok: true, msg: '当前未随军出征。' };
    const exp = (state.expeditions || []).find(e => e.id === p.expeditionId);
    if (exp) exp.hasPlayer = false;
    p.expeditionId = null;
    saveToStorage();
    return { ok: true, msg: '你已脱离军团行伍，可自由行动。' };
  }

  function travelPlayer(regionId, targetTileIndex, forceLeaveExpedition = false) {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (p.expeditionId) {
      const activeExp = (state.expeditions || []).find(e => e.id === p.expeditionId);
      if (!activeExp) {
        p.expeditionId = null;
      } else if (!forceLeaveExpedition) {
        return { ok: false, inExpedition: true, msg: '你当前正随宗门军团行军出征中，是否先脱离军团再独自移动？' };
      } else {
        activeExp.hasPlayer = false;
        p.expeditionId = null;
      }
    }
    if (regionId !== p.regionId) return { ok: false, msg: '跨大洲需前往【跨洲传送阵】经传送大阵或跨界商船渡海前往！' };
    if (targetTileIndex < 0 || targetTileIndex >= 25) return { ok: false, msg: '无效地块坐标。' };

    const years = getTravelYears(p.tileIndex, targetTileIndex, p.realmIndex, { regionId });
    if (years === 0) {
      p.tileIndex = targetTileIndex;
      syncCompanionsToPlayer();
      state.viewRegionId = regionId;
      state.selectedTileIndex = targetTileIndex;
      return { ok: true, arrived: true, years: 0 };
    }

    const path = buildManhattanPath(p.tileIndex, targetTileIndex);
    let stepCursor = 0;
    let elapsed = 0;
    const prevTileBeforeStep = p.tileIndex;

    for (let y = 0; y < years; y++) {
      const remYears = years - y;
      const remSteps = path.length - stepCursor;
      const stepsThisYear = Math.ceil(remSteps / remYears);
      const lastSafeTile = p.tileIndex;
      if (stepsThisYear > 0 && stepCursor < path.length) {
        stepCursor = Math.min(path.length, stepCursor + stepsThisYear);
        p.tileIndex = path[stepCursor - 1];
        syncCompanionsToPlayer();
        state.viewRegionId = regionId;
        state.selectedTileIndex = p.tileIndex;

        // 敌对领地分级拦截（优先同阶/高1阶45%拦截；仅高>=2阶大能时：闭关0% / 清醒65%放行 25%威压驱离 10%遣弟子）
        const stepTile = getTile(regionId, p.tileIndex);
        if (stepTile && stepTile.owner && stepTile.owner !== p.sectId) {
          const borderSect = getSect(stepTile.owner);
          if (borderSect && borderSect.alive && (borderSect.affinity < -30 || borderSect.blacklisted)) {
            const tileGuards = getNpcsAtLocation(regionId, p.tileIndex).filter(n => n.sectId === borderSect.id && (n.injuredYears || 0) === 0);
            const regionGuards = tileGuards.length > 0 ? tileGuards : state.npcs.filter(n => n.sectId === borderSect.id && n.regionId === regionId && (n.injuredYears || 0) === 0);
            const awakePeerGuards = regionGuards.filter(n => !n.isSecludedAncestor && n.status !== '闭关中' && n.status !== '秘境中' && n.realmIndex <= p.realmIndex + 1);
            if (awakePeerGuards.length > 0) {
              if (Math.random() < 0.45) {
                const guard = awakePeerGuards.slice().sort((a, b) => Math.abs(a.realmIndex - p.realmIndex) - Math.abs(b.realmIndex - p.realmIndex))[0];
                guard.tileIndex = p.tileIndex;
                rebuildSpatialIndex();
                const battleRes = resolveDuel(guard, p, true);
                if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
                  battleRes.lootInfo = handleNpcKilledByPlayer(guard, { isSelfDefense: true });
                } else if (battleRes.outcomeType === 'player_dead') {
                  p.alive = false;
                  p.deathReason = p.deathReason || `强闯${borderSect.name}领地【${stepTile.name}】，遭边防修士${guard.name}拦截格杀`;
                  if (state.lastDeathReport) state.lastDeathReport.reason = p.deathReason;
                  inscribeHallOfFame(p);
                } else {
                  guard.tileIndex = borderSect.homeTileIndex;
                  rebuildSpatialIndex();
                }
                addLog(state.year, 'player', `【边防截杀】${p.name}途经敌宗${borderSect.name}领地「${stepTile.name}」触发边防拦截！`);
                saveToStorage();
                return { ok: true, arrived: p.tileIndex === targetTileIndex, interrupted: true, elapsed: elapsed + 1, reason: p.alive ? 'pursuit' : 'dead', pursuitEvent: { sectName: borderSect.name, pursuer: guard, battleRes } };
              }
            } else {
              // 仅存高出主角 >=2 个大境界的大能
              const highGuards = regionGuards.filter(n => n.realmIndex >= p.realmIndex + 2);
              const topHigh = highGuards[0];
              if (topHigh) {
                const hasPersonalGrudge = topHigh.relations && topHigh.relations.enemyIds && topHigh.relations.enemyIds.includes('player');
                if (hasPersonalGrudge && !topHigh.isSecludedAncestor && topHigh.status === '正常') {
                  topHigh.tileIndex = p.tileIndex; rebuildSpatialIndex();
                  const battleRes = resolveDuel(topHigh, p, true);
                  if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
                    battleRes.lootInfo = handleNpcKilledByPlayer(topHigh, { isSelfDefense: true });
                  } else if (battleRes.outcomeType === 'player_dead') {
                    p.alive = false; p.deathReason = p.deathReason || `血仇大能${topHigh.name}亲自截杀`;
                    if (state.lastDeathReport) state.lastDeathReport.reason = p.deathReason;
                    inscribeHallOfFame(p);
                  }
                  saveToStorage();
                  return { ok: true, arrived: p.tileIndex === targetTileIndex, interrupted: true, elapsed: elapsed + 1, reason: p.alive ? 'pursuit' : 'dead', pursuitEvent: { sectName: borderSect.name, pursuer: topHigh, battleRes } };
                } else if (!topHigh.isSecludedAncestor && topHigh.status === '正常') {
                  const roll = Math.random();
                  if (roll < 0.65) {
                    addLog(state.year, 'player', `【大能神念】途经${borderSect.name}「${stepTile.name}」，一道恐怖神念扫过却不屑理会，${p.name}安然通过。`);
                  } else if (roll < 0.90) {
                    p.tileIndex = lastSafeTile;
                    syncCompanionsToPlayer();
                    state.selectedTileIndex = p.tileIndex;
                    applyInjury(p, 1);
                    addLog(state.year, 'danger', `【隔空威压】${borderSect.name}大能「${topHigh.name}」自「${stepTile.name}」隔空降下一道神念威压将${p.name}震伤驱离！`);
                    saveToStorage();
                    return {
                      ok: true, arrived: false, interrupted: true, elapsed: elapsed + 1, reason: 'high_repel',
                      repelEvent: { sectName: borderSect.name, master: topHigh, tileName: stepTile.name }
                    };
                  } else if (topHigh.morality < -20 || stepTile.type === 'sect') {
                    const outerDisciple = createNpc({
                      sectId: borderSect.id, realmIndex: p.realmIndex, subStage: GameUtils.randInt(0, 2),
                      role: '弟子', regionId, tileIndex: p.tileIndex
                    });
                    registerKnownName(outerDisciple);
                    state.npcs.push(outerDisciple);
                    rebuildSpatialIndex();
                    const battleRes = resolveDuel(outerDisciple, p, true);
                    if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
                      battleRes.lootInfo = handleNpcKilledByPlayer(outerDisciple, { isSelfDefense: true });
                    } else if (battleRes.outcomeType === 'player_dead') {
                      p.alive = false; p.deathReason = p.deathReason || `遭${borderSect.name}外门弟子${outerDisciple.name}奉命拦截格杀`;
                      if (state.lastDeathReport) state.lastDeathReport.reason = p.deathReason;
                      inscribeHallOfFame(p);
                    }
                    addLog(state.year, 'player', `【大能遣徒】${borderSect.name}的${topHigh.name}随口遣外门同阶弟子「${outerDisciple.name}」拦截${p.name}！`);
                    saveToStorage();
                    return { ok: true, arrived: p.tileIndex === targetTileIndex, interrupted: true, elapsed: elapsed + 1, reason: p.alive ? 'pursuit' : 'dead', pursuitEvent: { sectName: borderSect.name, pursuer: outerDisciple, battleRes } };
                  }
                }
                // 闭关/闭死关/秘境中 -> 0% 拦截直接放行
              }
            }
          }
        }
      }

      const tick = stepOneYear({
        skipSave: true,
        skipBottleneckInterrupt: true,
        activityMode: 'travel',
        travelAdventureProb: years >= 5 ? 0.02 : undefined
      });
      elapsed += 1;
      if (tick.interrupted) {
        saveToStorage();
        return { ok: true, arrived: p.tileIndex === targetTileIndex, interrupted: true, elapsed, ...tick };
      }
    }

    p.tileIndex = targetTileIndex;
    syncCompanionsToPlayer();
    state.viewRegionId = regionId;
    state.selectedTileIndex = targetTileIndex;
    saveToStorage();
    return { ok: true, arrived: true, years: elapsed };
  }

  function getCrossRegionCost(targetRegionId, mode = 'array') {
    const targetCfg = getRegionConfig(targetRegionId);
    const tier = targetCfg ? (targetCfg.regionTier || 1) : 1;
    if (mode === 'boat') {
      return (GameConfig.MERCHANT_BOAT_COST_BY_TIER && GameConfig.MERCHANT_BOAT_COST_BY_TIER[tier]) || (tier === 3 ? 2500 : (tier === 2 ? 1500 : 600));
    }
    return (GameConfig.TELEPORT_COST_BY_TIER && GameConfig.TELEPORT_COST_BY_TIER[tier]) || (tier === 3 ? 30000 : (tier === 2 ? 10000 : 3000));
  }

  function teleportPlayer(targetRegionId, forceLeaveExpedition = false, mode = 'array') {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (p.expeditionId) {
      const activeExp = (state.expeditions || []).find(e => e.id === p.expeditionId);
      if (!activeExp) {
        p.expeditionId = null;
      } else if (!forceLeaveExpedition) {
        return { ok: false, inExpedition: true, msg: '你当前正随宗门军团行军出征中，是否先脱离军团再启用跨洲出行？' };
      } else {
        activeExp.hasPlayer = false;
        p.expeditionId = null;
      }
    }
    const curTile = getTile(p.regionId, p.tileIndex);
    if (curTile.type !== 'teleport') return { ok: false, msg: '需先移动至本洲【跨洲传送阵】地块方可启程跨洲！' };
    if (targetRegionId === p.regionId) return { ok: false, msg: '你当前已在该大洲之内。' };
    const targetCfg = getRegionConfig(targetRegionId);
    if (!targetCfg) return { ok: false, msg: '目标大洲无效。' };
    if (mode === 'auto') mode = p.realmIndex <= 1 ? 'boat' : 'array';

    if (mode === 'boat') {
      const boatCost = getCrossRegionCost(targetRegionId, 'boat');
      if (p.spiritStones < boatCost) return { ok: false, msg: `跨界商船灵舟需船资 ${GameUtils.formatNumber(boatCost)} 灵石，当前不足！` };
      p.spiritStones -= boatCost;
      const boatYears = GameUtils.randInt(20, 30);
      for (let by = 0; by < boatYears; by++) {
        const tick = stepOneYear({ skipSave: true, skipAdventureCheck: true, skipBottleneckInterrupt: true, skipSeclusionChecks: true, activityMode: 'travel' });
        if (!p.alive || tick.reason === 'dead') {
          saveToStorage();
          return { ok: false, dead: true, msg: '跨界渡海漫漫途中大限已至，未能抵达彼岸。' };
        }
      }
      let injuryNote = '';
      if (p.realmIndex <= 1) {
        const seaRoll = Math.random();
        if (seaRoll < 0.12) {
          p.alive = false;
          p.deathReason = `搭乘跨界商船渡海前往【${targetCfg.name}】途中遭遇空间飓风，船毁人亡`;
          recordDeathReport({ killerName: '域外星海乱流', killerRealmText: '天灾劫难', killerSectName: '跨界商船', reason: p.deathReason });
          inscribeHallOfFame(p);
          addLog(state.year, 'danger', `【船毁人亡】${p.name}随商船渡海遭域外乱流吞噬，陨落于星海之间！`);
          saveToStorage();
          return { ok: false, dead: true, msg: p.deathReason };
        } else if (seaRoll < 0.42) {
          applyInjury(p, 3);
          injuryNote = '（途中遇界海风暴受创，落地<b>重伤 3 年</b>）';
        }
      }
      p.regionId = targetRegionId;
      p.tileIndex = targetCfg.teleportIdx;
      p.realmExclusionYears = 10;
      syncCompanionsToPlayer();
      state.viewRegionId = targetRegionId;
      state.selectedTileIndex = targetCfg.teleportIdx;
      addLog(state.year, 'player', `【商船渡海】${p.name}耗资 ${GameUtils.formatNumber(boatCost)} 灵石搭乘灵舟历时 ${boatYears} 年抵达【${targetCfg.name}】${injuryNote}，受【界域排斥】10 年。`);
      saveToStorage();
      return { ok: true, msg: `历经 <b>${boatYears} 年</b>星海颠簸，你终于乘商船灵舟抵达【${targetCfg.name}】${injuryNote}！<br>异域灵机互斥，已挂上 <b>【界域排斥】10 年</b>（修炼 -20%、战力 -10%）。` };
    }

    // 上古传送阵轨道
    if (p.realmIndex <= 1) {
      return { ok: false, msg: '炼气/筑基肉身难抗上古跨洲传送阵的空间撕裂之力（严禁使用）！请改乘【跨界商船灵舟】。' };
    }
    const cost = getCrossRegionCost(targetRegionId, 'array');
    if (p.spiritStones < cost) return { ok: false, msg: `传送至【${targetCfg.name}】需催阵灵石 ${GameUtils.formatNumber(cost)} 枚，当前不足！` };

    p.spiritStones -= cost;
    let backlashNote = '';
    if (p.realmIndex === 2) {
      applyInjury(p, 4);
      p.age += 15;
      if (p.age >= p.lifespan) {
        p.alive = false;
        p.deathReason = `结丹期强行催动上古传送阵前往【${targetCfg.name}】，遭空间撕裂折寿暴毙`;
        recordDeathReport({ killerName: '上古空间乱流', killerRealmText: '空间反噬', killerSectName: '跨洲传送阵', reason: p.deathReason });
        inscribeHallOfFame(p);
        saveToStorage();
        return { ok: false, dead: true, msg: p.deathReason };
      }
      backlashNote = '（结丹肉身强承空间撕裂反噬：<b>重伤 4 年 · 折寿 15 载</b>）';
    }
    p.regionId = targetRegionId;
    p.tileIndex = targetCfg.teleportIdx;
    p.realmExclusionYears = 10;
    syncCompanionsToPlayer();
    state.viewRegionId = targetRegionId;
    state.selectedTileIndex = targetCfg.teleportIdx;
    addLog(state.year, 'player', `【跨洲传送】${p.name}耗费 ${GameUtils.formatNumber(cost)} 灵石催动上古传送阵抵达【${targetCfg.name}】${backlashNote}，受【界域排斥】10 年。`);
    saveToStorage();
    return { ok: true, msg: `空间灵光闪烁，你已瞬移抵达【${targetCfg.name}】传送阵！${backlashNote}<br>异域水土未服，挂上 <b>【界域排斥】10 年</b>（修炼 -20%、战力 -10%）。` };
  }

  // ================= 动态职位排位 =================
  function getSectRoleThresholds(sectTier) {
    // 1级: 长老>=结丹(2), 太上>=元婴(3); 2级: 长老>=元婴(3), 太上>=化神(4); 3级: 长老>=化神(4), 太上>=炼虚(5)
    return { elderMinRealm: sectTier + 1, grandElderMinRealm: sectTier + 2 };
  }

  function calcUninjuredPower(entity) {
    const prev = entity.injuredYears;
    entity.injuredYears = 0;
    const pow = calcCombatPower(entity);
    entity.injuredYears = prev;
    return pow;
  }

  function isMasterOrSpouseBetween(a, b) {
    if (!a || !b || !a.relations || !b.relations) return false;
    return isSpouseOf(a, b) || isKinOrMentorBetween(a, b);
  }

  function rerankSect(sectId, silent = false) {
    const sect = getSect(sectId);
    if (!sect || !sect.alive) return;

    const activeMembers = getSectMembers(sectId, true).filter(m => !m.isSecludedAncestor);
    if (activeMembers.length === 0) return;

    const { elderMinRealm, grandElderMinRealm } = getSectRoleThresholds(sect.tier);
    activeMembers.sort((a, b) => calcCombatPower(b) - calcCombatPower(a));
    let currentLeader = activeMembers.find(m => m.role === '掌门') || null;
    const eligiblePool = activeMembers.filter(m => !m.retiredFromLeader && !(m.isPlayer && (m.demotedCooldown || 0) > 0));
    const topPowerMember = eligiblePool[0] || activeMembers.find(m => !m.retiredFromLeader) || activeMembers[0];
    const eligibleTop = eligiblePool.find(m => (m.loyalty || 50) >= 50) || eligiblePool[0] || activeMembers[0];

    if (!currentLeader) {
      eligibleTop.role = '掌门';
      eligibleTop.retiredFromLeader = false;
      currentLeader = eligibleTop;
      if (!silent) {
        addBiography(eligibleTop, `临危受命，继任${sect.name}掌门。`, true);
        addLog(state.year, eligibleTop.isPlayer ? 'player' : 'sect', `【掌门继任】${sect.name}群龙无首，${eligibleTop.name}出任新掌门！`);
      }
    } else if (topPowerMember && topPowerMember.id !== currentLeader.id && !topPowerMember.isPlayer && !topPowerMember.retiredFromLeader && (topPowerMember.loyalty || 50) >= 50) {
      // 严禁对师尊/道侣或由主角自动逼宫夺权；和平禅让退居太上长老（或长老），仅无亲密且恶名者低概率逼宫
      const isRelated = isMasterOrSpouseBetween(topPowerMember, currentLeader);
      const oldPower = calcCombatPower(currentLeader);
      const newPower = calcCombatPower(topPowerMember);
      if (!isRelated && oldPower > 0 && (newPower - oldPower) / oldPower > 0.20) {
        if (topPowerMember.morality >= 0) {
          const prevLeader = currentLeader;
          topPowerMember.role = '掌门';
          currentLeader = topPowerMember;
          prevLeader.role = prevLeader.realmIndex >= grandElderMinRealm ? '太上长老' : '长老';
          if (prevLeader.isPlayer) prevLeader.retiredFromLeader = true;
          if (!silent) {
            addBiography(topPowerMember, `受前代掌门${prevLeader.name}禅让，执掌${sect.name}。`, true);
            addBiography(prevLeader, `在${sect.name}体面禅位于${topPowerMember.name}，退居${prevLeader.role}。`);
            addLog(state.year, prevLeader.isPlayer ? 'player' : 'sect', `【体面禅让】${sect.name}掌门${prevLeader.name}禅位于${topPowerMember.name}，退居${prevLeader.role}。`);
          }
        } else if (topPowerMember.morality < -30 && Math.random() < 0.25) {
          const prevLeader = currentLeader;
          topPowerMember.role = '掌门';
          currentLeader = topPowerMember;
          if (!topPowerMember.relations.enemyIds.includes(prevLeader.id)) topPowerMember.relations.enemyIds.push(prevLeader.id);
          if (!prevLeader.relations.enemyIds.includes(topPowerMember.id)) prevLeader.relations.enemyIds.push(topPowerMember.id);
          if (prevLeader.isPlayer) state.player.npcBonds[topPowerMember.id] = -100;

          if (prevLeader.isPlayer) {
            prevLeader.sectId = null; prevLeader.role = '散修'; applyInjury(prevLeader, 3);
            if (!silent) {
              addBiography(prevLeader, `遭${sect.name}的${topPowerMember.name}逼宫夺权，重伤沦为散修，结下死仇。`, true);
              addLog(state.year, 'player', `【逼宫夺权】${sect.name}的${topPowerMember.name}逼宫！你重伤败走沦为散修！`);
            }
          } else {
            state.npcs = state.npcs.filter(n => n.id !== prevLeader.id);
            prevLeader.sectId = null; prevLeader.role = '散修'; prevLeader.loyalty = 0; applyInjury(prevLeader, 3);
            prevLeader.formerSectTitle = `原${sect.name}掌门（被逼宫逐出）`;
            const rr = getRandomRogueLocation(sect.regionId);
            prevLeader.regionId = rr.regionId; prevLeader.tileIndex = rr.tileIndex;
            state.rogueNpcs.push(prevLeader);

            if (!silent) {
              addBiography(topPowerMember, `于${sect.name}逼宫逐走${prevLeader.name}，夺得掌门之位。`, true);
              addBiography(prevLeader, `遭${topPowerMember.name}逼宫逐出${sect.name}，重伤流落散修界。`, true);
              addLog(state.year, 'sect', `【逼宫夺权】${sect.name}内变！${topPowerMember.name}逼宫夺权，${prevLeader.name}重伤流落【散修名录】！`);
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
      .sort((a, b) => calcCombatPower(b) - calcCombatPower(a));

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
        .sort((a, b) => calcUninjuredPower(b) - calcUninjuredPower(a));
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
          addBiography(aliveSaint, `晋升为${sect.name}${aliveSaint.role}，正式卸任当代圣子。`, false);
          addLog(state.year, aliveSaint.isPlayer ? 'player' : 'sect', `【圣子卸任】${sect.name}${aliveSaint.name}晋升${aliveSaint.role}，卸任当代圣子。`);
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
          const pa = calcCombatPower(a), pb = calcCombatPower(b);
          if (pb !== pa) return pb - pa;
          return a.age - b.age;
        });
        const chosen = ranked[0];
        if (chosen) {
          sect.saintChildId = chosen.id;
          if (!silent) {
            addBiography(chosen, `获${sect.name}册立为当代【圣子】，享双倍分红与宗门重点栽培。`, true);
            addLog(state.year, chosen.isPlayer ? 'player' : 'sect', `【册立圣子】${sect.name}正式册立年轻才俊「${chosen.name}」为当代圣子！`);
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
        addLog(state.year, 'sect', msg);
        addChronicle(sect.regionId, msg);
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
        addLog(state.year, 'sect', msg);
        addChronicle(sect.regionId, msg);
        rerankSect(sect.id, true);
        return true;
      }
    }
    return false;
  }

  function abdicateLeadership(successorId) {
    const p = state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗现任掌门可钦点继任者体面退位！' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    const succ = getNpcById(successorId);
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
    addBiography(p, `于【${sect.name}】体面禅让掌门之位于「${succ.name}」，退居太上长老潜心大道。`, true);
    addBiography(succ, `受前掌门「${p.name}」钦点禅让，继任【${sect.name}】掌门！`, true);
    addLog(state.year, 'player', `【体面禅让】${sect.name}掌门${p.name}钦点「${succ.name}」继任掌门，自己退居太上长老（永享长老高层供奉且不再被推举还政）！`);
    saveToStorage();
    return { ok: true, msg: `你已体面退居【太上长老】，钦点忠诚元老「<b>${succ.name}</b>」执掌【${sect.name}】！（今后你在 52% 高层供奉池中将按太上尊位领薪，且不会被动复任掌门）` };
  }

  function recruitRogueToSect(npcId) {
    const p = state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') {
      return { ok: false, msg: '仅本宗掌门可主动礼聘在野散修入宗！' };
    }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门不存在。' };
    const npc = getNpcById(npcId);
    if (!npc || npc.sectId || npc.isSecludedAncestor) {
      return { ok: false, msg: '目标并非在野散修，无法礼聘！' };
    }
    if (!isSameLocation(p, npc)) {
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
    const bond = getNpcBond(npc.id);
    if (bond < reqBond) {
      return { ok: false, msg: `散修傲骨嶙峋，礼聘「${npc.name}」（${GameConfig.REALMS[npc.realmIndex].name}期）需私人好感 ≥ ${reqBond}（当前 ${bond}）！` };
    }

    state.rogueNpcs = state.rogueNpcs.filter(r => r.id !== npc.id);
    npc.sectId = sect.id;
    npc.role = '弟子';
    npc.loyalty = 75;
    npc.regionId = sect.regionId;
    npc.tileIndex = sect.homeTileIndex;
    npc.formerSectTitle = null;
    npc.ruinedBySectId = null;
    state.npcs.push(npc);
    rerankSect(sect.id, false);
    rebuildSpatialIndex();
    addBiography(npc, `感念${sect.name}掌门${p.name}三顾茅庐礼聘之恩，正式入宗出任【${npc.role}】。`, true);
    addLog(state.year, 'sect', `【礼聘贤才】${sect.name}掌门${p.name}盛情礼聘散修「${npc.name}」（${GameUtils.formatRealm(npc.realmIndex, npc.subStage)}）入宗，授职「${npc.role}」！`);
    saveToStorage();
    return { ok: true, msg: `礼聘成功！「<b>${npc.name}</b>」感念掌门知遇之恩，已正式加入【${sect.name}】并授职 <b>${npc.role}</b>！` };
  }

  function playerTakeLeadership(mode = 'peaceful') {
    const p = state.player;
    if (!p.alive || !p.sectId) return { ok: false, msg: '你未在任何宗门之中。' };
    if ((p.demotedCooldown || 0) > 0) return { ok: false, msg: `你因抗命拒召遭革职惩戒，尚需 ${p.demotedCooldown} 年方可复职竞逐高位！` };
    if (p.role === '掌门') return { ok: false, msg: '你已是本宗掌门！' };
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门已不存在。' };
    const leader = getSectMembers(sect.id, false).find(m => m.role === '掌门' && !m.isSecludedAncestor);
    if (!leader) {
      p.role = '掌门';
      rerankSect(sect.id, false);
      saveToStorage();
      return { ok: true, msg: `宗门群龙无首，你正式继任【${sect.name}】掌门！` };
    }
    if (calcCombatPower(p) <= calcCombatPower(leader)) {
      return { ok: false, msg: `你的当前战力尚不高于现任掌门「${leader.name}」，难以服众！` };
    }

    const { grandElderMinRealm } = getSectRoleThresholds(sect.tier);
    const bond = getNpcBond(leader.id);
    const isRelated = isMasterOrSpouseBetween(p, leader);
    const canPeaceful = isRelated || bond >= 50 || (leader.morality >= 0 && p.morality >= 0);

    if (mode === 'peaceful') {
      if (!canPeaceful) return { ok: false, msg: `与掌门「${leader.name}」关系疏远或立场不合（需师徒/道侣/好感≥50），难以和平禅让！` };
      leader.role = leader.realmIndex >= grandElderMinRealm ? '太上长老' : '长老';
      p.role = '掌门';
      addBiography(p, `受【${sect.name}】前掌门「${leader.name}」体面禅让，接掌宗门大权！`, true);
      addBiography(leader, `于【${sect.name}】体面退居${leader.role}，禅位于「${p.name}」。`, true);
      addLog(state.year, 'player', `【体面禅让】${sect.name}掌门「${leader.name}」欣然禅位于${p.name}，退居${leader.role}！`);
      rerankSect(sect.id, true);
      saveToStorage();
      return { ok: true, msg: `掌门「${leader.name}」慨然应允，体面退居【${leader.role}】，你正式执掌【${sect.name}】！` };
    }

    // coup: 逼宫夺权
    if (isRelated) return { ok: false, msg: '对方乃你师尊/道侣/亲传，岂可行大逆不道逼宫之事！' };
    p.morality = GameUtils.clamp(p.morality - 15, -100, 100);
    p.npcBonds[leader.id] = -100;
    if (!leader.relations.enemyIds.includes('player')) leader.relations.enemyIds.push('player');
    if (!p.relations.enemyIds.includes(leader.id)) p.relations.enemyIds.push(leader.id);

    state.npcs = state.npcs.filter(n => n.id !== leader.id);
    leader.sectId = null; leader.role = '散修'; leader.loyalty = 0; applyInjury(leader, 3);
    leader.formerSectTitle = `原${sect.name}掌门（被逼宫逐出）`;
    const rr = getRandomRogueLocation(sect.regionId);
    leader.regionId = rr.regionId; leader.tileIndex = rr.tileIndex;
    state.rogueNpcs.push(leader);
    p.role = '掌门';
    rebuildSpatialIndex();
    addBiography(p, `在【${sect.name}】强行逼宫夺权，逐走前掌门「${leader.name}」并接掌大权。`, true);
    addBiography(leader, `遭门人「${p.name}」逼宫夺权，重伤流落散修界，结下死仇！`, true);
    addLog(state.year, 'player', `【逼宫夺权】${p.name}强行逼宫！原掌门「${leader.name}」重伤被逐出【${sect.name}】！`);
    rerankSect(sect.id, true);
    saveToStorage();
    return { ok: true, msg: `你强行逼宫夺得掌门之位！前掌门「${leader.name}」重伤流落散修界并与你结为死敌（善恶 -15）。` };
  }

  function updateSectAggressiveness(sect) {
    if (!sect.alive) return;
    const members = getSectMembers(sect.id, true).filter(m => !m.isSecludedAncestor);
    const leader = members.find(m => m.role === '掌门') || members[0];
    const selfish = leader ? Math.round((100 - leader.morality) * 0.32) : 25;
    const styleBonus = sect.style === 'sinister' ? 18 : (sect.style === 'neutral' ? 8 : 0);
    const rCfg = getRegionConfig(sect.regionId);
    const declineBonus = (rCfg && rCfg.inDecline) ? 25 : 0;

    const myPow = getSectConventionalPower(sect.id);
    const neighbors = state.sects.filter(s => s.alive && s.id !== sect.id && s.regionId === sect.regionId);
    let advBonus = 0;
    if (neighbors.length > 0) {
      const avgPow = neighbors.reduce((acc, s) => acc + getSectConventionalPower(s.id), 0) / neighbors.length;
      if (avgPow > 0 && myPow > avgPow) advBonus = Math.min(30, Math.round(((myPow / avgPow) - 1) * 35));
    }
    sect.aggressiveness = GameUtils.clamp(selfish + styleBonus + advBonus + declineBonus, 5, 100);
  }

  // ================= 信息迷雾 & 野外神识估测 =================
  function estimateCombatThreat(p, npc) {
    if (!p || !npc) return { unlocked: false, estPower: 0, verdictText: '深不可测', tone: 'danger', unreadable: true };
    const vis = getNpcVisibility(npc);
    const truePower = calcCombatPower(npc);
    const pPower = calcCombatPower(p);
    const ratioLabel = (r) => {
      if (r >= 1.60) return { verdictText: '十拿九稳', tone: 'jade' };
      if (r >= 1.15) return { verdictText: '略占上风', tone: 'jade' };
      if (r >= 0.85) return { verdictText: '势均力敌', tone: 'gold' };
      if (r >= 0.55) return { verdictText: '颇为棘手', tone: 'warn' };
      return { verdictText: '凶多吉少', tone: 'danger' };
    };
    if (vis.statsVisible) {
      const r = truePower > 0 ? (pPower / truePower) : 10;
      const lbl = ratioLabel(r);
      return { unlocked: true, estPower: truePower, exactPower: truePower, feigned: false, unreadable: false, ...lbl };
    }
    if (npc.realmIndex >= p.realmIndex + 2) {
      return { unlocked: false, estPower: 0, exactPower: truePower, feigned: false, unreadable: true, verdictText: '深不可测（极度凶险）', tone: 'danger' };
    }
    // 确定性年度伪随机误差：同/低阶 ±15%，高 1 阶 ±25%
    let hash = 2166136261;
    const seedStr = `${state ? state.year : 1}_${npc.id}`;
    for (let i = 0; i < seedStr.length; i++) {
      hash ^= seedStr.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const u1 = ((hash >>> 0) % 1000) / 1000;
    const u2 = (((hash >>> 10) ^ 0x5bd1e995) >>> 0) % 1000 / 1000;
    const u3 = (((hash >>> 17) ^ 0x27d4eb2d) >>> 0) % 1000 / 1000;
    const maxErr = npc.realmIndex <= p.realmIndex ? 0.15 : 0.25;
    let estPower = Math.max(1, Math.round(truePower * (1 + (u1 * 2 - 1) * maxErr)));

    // 阴狠(<= -30)或携高阶法宝者有 35% 概率藏拙，虚低 20% ~ 35%
    const pFbTier = p.fabao ? (p.fabao.tier || 0) : -1;
    const canFeign = (npc.morality <= -30) || (npc.fabao && (npc.fabao.tier || 0) > pFbTier);
    let feigned = false;
    if (canFeign && u2 < 0.35) {
      feigned = true;
      const hideDrop = 0.20 + u3 * 0.15;
      estPower = Math.max(1, Math.round(estPower * (1 - hideDrop)));
    }
    const r = estPower > 0 ? (pPower / estPower) : 10;
    const lbl = ratioLabel(r);
    return { unlocked: false, estPower, exactPower: truePower, feigned, unreadable: false, ...lbl };
  }

  function getNpcVisibility(npc) {
    const p = state.player;
    const intelUnlocked = Boolean(p.unlockedIntel[npc.id]);
    const sameSect = Boolean(p.sectId && npc.sectId && p.sectId === npc.sectId);
    const rootText = npc.spiritRoot ? `${npc.spiritRoot.name}（${npc.spiritRoot.subtypeName}）` : '未知';

    if (sameSect && (p.role === '长老' || p.role === '太上长老' || p.role === '掌门')) {
      return {
        realmVisible: true, statsVisible: true, exactAlignmentVisible: true,
        realmText: GameUtils.formatRealm(npc.realmIndex, npc.subStage),
        powerText: GameUtils.formatNumber(calcCombatPower(npc)),
        physiqueText: npc.physique.toFixed(2) + '×', rootText,
        moralityText: `${npc.morality}（${GameUtils.getMoralityTag(npc.morality)}）`,
        loyaltyText: `${npc.loyalty}（${GameUtils.getLoyaltyTag(npc.loyalty, false)}）`,
        ageText: `${npc.age} / ${npc.lifespan}年`,
        gongfaText: formatItemShort(npc.gongfa), fabaoText: formatItemShort(npc.fabao, npc), fullyUnlocked: true
      };
    }

    if (sameSect && p.role === '弟子') {
      const statsVisible = npc.role === '弟子' || intelUnlocked;
      return {
        realmVisible: true, statsVisible, exactAlignmentVisible: false,
        realmText: GameUtils.formatRealm(npc.realmIndex, npc.subStage),
        powerText: statsVisible ? GameUtils.formatNumber(calcCombatPower(npc)) : '???',
        physiqueText: statsVisible ? npc.physique.toFixed(2) + '×' : '???',
        rootText: statsVisible ? rootText : '???',
        moralityText: GameUtils.getMoralityTag(npc.morality), loyaltyText: GameUtils.getLoyaltyTag(npc.loyalty, false),
        ageText: statsVisible ? `${npc.age} / ${npc.lifespan}年` : '???',
        gongfaText: statsVisible ? formatItemShort(npc.gongfa) : '隐匿未现',
        fabaoText: statsVisible ? formatItemShort(npc.fabao, npc) : '隐匿未现',
        fullyUnlocked: statsVisible
      };
    }

    const realmVisible = npc.realmIndex <= p.realmIndex + 1 || intelUnlocked;
    const statsVisible = intelUnlocked;
    return {
      realmVisible, statsVisible, exactAlignmentVisible: false,
      realmText: realmVisible ? GameUtils.formatRealm(npc.realmIndex, npc.subStage) : '深不可测',
      powerText: statsVisible ? GameUtils.formatNumber(calcCombatPower(npc)) : '???',
      physiqueText: statsVisible ? npc.physique.toFixed(2) + '×' : '???',
      rootText: statsVisible ? rootText : '???',
      moralityText: GameUtils.getMoralityTag(npc.morality), loyaltyText: GameUtils.getLoyaltyTag(npc.loyalty, !npc.sectId),
      ageText: statsVisible ? `${npc.age} / ${npc.lifespan}年` : '???',
      gongfaText: statsVisible ? formatItemShort(npc.gongfa) : '隐匿未现',
      fabaoText: statsVisible ? formatItemShort(npc.fabao, npc) : '隐匿未现',
      fullyUnlocked: statsVisible
    };
  }

  function getSectMacroVisibility(sect) {
    const p = state.player;
    const exact = (p.sectId === sect.id && (p.role === '长老' || p.role === '太上长老' || p.role === '掌门')) || Boolean(sect.intelUnlocked);
    return {
      exact,
      treasuryText: exact ? `${GameUtils.formatNumber(sect.treasury)} 灵石` : GameUtils.getTreasuryFuzzyTag(sect.treasury),
      aggrText: exact ? `${sect.aggressiveness} / 100` : GameUtils.getAggressivenessFuzzyTag(sect.aggressiveness),
      powerText: exact ? GameUtils.formatNumber(getSectConventionalPower(sect.id)) : '???（需长老以上或天机情报）'
    };
  }

  // ================= 社交与因果 =================
  function getNpcBond(npcId) {
    const p = state.player;
    if (!p.npcBonds) p.npcBonds = {};
    if (npcId in p.npcBonds) return p.npcBonds[npcId];
    const npc = getNpcById(npcId);
    if (!npc) return 0;
    const initial = GameUtils.clamp(Math.round(15 - Math.abs(p.morality - npc.morality) * 0.25), -40, 25);
    p.npcBonds[npcId] = initial;
    return initial;
  }

  function getGiftCost(npc) { return Math.round(40 * GameConfig.REALMS[npc.realmIndex].priceMult); }

  function calcTemperamentDelta(p, npc) {
    if (!p || !npc) return 60;
    const pSect = p.sectId ? getSect(p.sectId) : null;
    const nSect = npc.sectId ? getSect(npc.sectId) : null;
    const oppSect = Boolean(
      pSect && nSect &&
      ((pSect.style === 'righteous' && nSect.style === 'sinister') ||
       (pSect.style === 'sinister' && nSect.style === 'righteous'))
    );
    const pElems = getRootElements(p.spiritRoot);
    const nElems = getRootElements(npc.spiritRoot);
    const sameElem = pElems.some(e => nElems.includes(e));
    return Math.abs((p.morality || 0) - (npc.morality || 0)) + (oppSect ? 30 : 0) - (sameElem ? 25 : 0);
  }

  function checkNpcSocialBarrier(p, npc) {
    if (!p || !npc) return { ok: false, msg: '对象不存在。', giftMult: 1, maxBond: 100 };
    const gap = npc.realmIndex - p.realmIndex;
    const sameSect = Boolean(p.sectId && npc.sectId && p.sectId === npc.sectId);
    const isMasterRel = p.relations.masterId === npc.id || (npc.relations && npc.relations.masterId === 'player');
    const rTier = p.spiritRoot ? p.spiritRoot.tier : 'wei';
    const bond = getNpcBond(npc.id);
    const soughtSuccess = Boolean(npc.seekDaoUnlockedByPlayer);

    if (gap >= 4 && !isMasterRel && !soughtSuccess) {
      return {
        ok: false, gap, canSeekDao: true, giftMult: 0.25, maxBond: 55,
        msg: `${npc.name}（高出你 ${gap} 个大境界）深居简出，常人难窥门径！可尝试【叩关求道】一试仙缘。`
      };
    }
    if (gap === 3 && !soughtSuccess) {
      if (!((sameSect && rTier === 'tian') || isMasterRel)) {
        return {
          ok: false, gap, canSeekDao: true, giftMult: 0.25, maxBond: 55,
          msg: `${npc.name}（高出你 3 个大境界）神威如狱，可尝试【叩关求道】争取机缘！`
        };
      }
      return { ok: true, gap, giftMult: 0.25, maxBond: 55 };
    }
    if (gap === 2 && !soughtSuccess) {
      if (!(sameSect || rTier === 'tian' || rTier === 'yi' || bond >= 40 || isMasterRel)) {
        return {
          ok: false, gap, canSeekDao: true, giftMult: 0.60, maxBond: 100,
          msg: `${npc.name}（高出你 2 个大境界）漠然端坐，可尝试【叩关求道】搏一缕垂青！`
        };
      }
      return { ok: true, gap, giftMult: 0.60, maxBond: 100 };
    }
    return { ok: true, gap, giftMult: gap >= 3 ? 0.25 : (gap === 2 ? 0.60 : 1.0), maxBond: 100 };
  }

  function seekDaoGuidance(npcId) {
    const p = state.player;
    const npc = getNpcById(npcId);
    if (!p || !p.alive || !npc) return { ok: false, msg: '对象不存在或不在世。' };
    if (!isSameLocation(p, npc)) return { ok: false, msg: '需与该高阶大能身处同一地块，方可登门叩关求道！' };
    const gap = npc.realmIndex - p.realmIndex;
    if (gap < 2) return { ok: false, msg: '仅对高出你 ≥ 2 个大境界的大能需要【叩关求道】。' };
    if (npc.relations.enemyIds.includes('player') || p.relations.enemyIds.includes(npc.id)) {
      return { ok: false, msg: '双方既有血仇在身，登门岂非自投罗网！' };
    }
    if (npc.lastSeekDaoYear === state.year) {
      return { ok: false, msg: `今年已在「${npc.name}」洞府前叩关求道过，请待来年再试诚心。` };
    }
    npc.lastSeekDaoYear = state.year;

    const rTier = p.spiritRoot ? p.spiritRoot.tier : 'wei';
    const rootBaseMap = { wei: 0.005, zhen: 0.02, yi: 0.06, tian: 0.15 };
    const pRoot = rootBaseMap[rTier] || 0.005;
    const sameSect = Boolean(p.sectId && npc.sectId && p.sectId === npc.sectId);
    const bSameSect = sameSect ? 0.05 : 0;
    const pElems = getRootElements(p.spiritRoot);
    const nElems = getRootElements(npc.spiritRoot);
    const bElemMatch = pElems.some(e => nElems.includes(e)) ? 0.06 : 0;
    const dM = calcTemperamentDelta(p, npc);
    const bDaoXin = ((npc.morality || 0) >= 20 && dM <= 50) ? 0.03 : 0;
    const chance = GameUtils.clamp(pRoot + bSameSect + bElemMatch + bDaoXin - 0.06 * (gap - 1), 0.002, 0.30);

    if (Math.random() < chance) {
      npc.seekDaoUnlockedByPlayer = true;
      const curBond = getNpcBond(npc.id);
      const nextBond = Math.max(curBond + 22, 45);
      p.npcBonds[npc.id] = Math.min(100, nextBond);
      const expGain = Math.max(30, Math.round((GameConfig.REALMS[p.realmIndex].expPerSub || 100) * 0.25));
      const subTxt = addPlayerExp(expGain);
      addCombatInsight(6);
      const pKey = getPojingKeyForRealm(p.realmIndex);
      let pillGift = '';
      if (Math.random() < 0.45) {
        p.pills[pKey] = (p.pills[pKey] || 0) + 1;
        pillGift = `，更随手赐下一枚 <b>${GameConfig.PILLS[pKey].name}</b>`;
      }
      addBiography(p, `于洞府外叩关诚感${npc.name}（${GameUtils.formatRealm(npc.realmIndex, npc.subStage)}），蒙大能破格接见论道！`, true);
      addLog(state.year, 'player', `【叩关奇迹】${p.name}诚心感动「${npc.name}」（垂青率 ${(chance * 100).toFixed(1)}%），获破格接见传法、好感解锁上限并直达 ${p.npcBonds[npc.id]}！`);
      saveToStorage();
      return {
        ok: true, success: true, chancePct: (chance * 100).toFixed(1),
        msg: `仙缘垂青（命中率 ${(chance * 100).toFixed(1)}%）！「<b>${npc.name}</b>」竟被你的道心或资质打动，亲自打开禁制接见演法！<br>修为 <b>+${expGain}</b>${subTxt ? `（${subTxt}）` : ''}、实战感悟 +6${pillGift}，且好感飙升至 <b>${p.npcBonds[npc.id]}</b>并破格放开互动上限！`
      };
    }

    // 失败分支
    if ((npc.morality || 0) < 0 && Math.random() < 0.25) {
      applyInjury(p, 1);
      const nextBond = Math.max(-100, getNpcBond(npc.id) - 15);
      p.npcBonds[npc.id] = nextBond;
      addLog(state.year, 'danger', `【叩关受创】${p.name}贸然叩关打扰「${npc.name}」清修，遭大能威压震伤 1 年（好感 -15）。`);
      saveToStorage();
      return {
        ok: true, success: false, injured: true, chancePct: (chance * 100).toFixed(1),
        msg: `「<b>${npc.name}</b>」性情阴狠最厌蝼蚁聒噪（垂青率 ${(chance * 100).toFixed(1)}%），一道神念威压横扫而出将你震退，<b>重伤 1 年 · 好感 -15</b>！`
      };
    }
    const nextBond = Math.max(-100, getNpcBond(npc.id) - 3);
    p.npcBonds[npc.id] = nextBond;
    saveToStorage();
    return {
      ok: true, success: false, injured: false, chancePct: (chance * 100).toFixed(1),
      msg: `「<b>${npc.name}</b>」淡漠拂袖闭门不纳（垂青率 ${(chance * 100).toFixed(1)}%），你无功而返（好感 -3）。`
    };
  }

  function giftNpc(npcId) {
    const p = state.player;
    const npc = getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标修士已不在人世。' };
    if (!isSameLocation(p, npc)) return { ok: false, msg: '需先移动至目标所在地块方可赠礼！' };
    if (npc.lastGiftYear === state.year) return { ok: false, msg: `今年已向${npc.name}赠过礼。` };
    const barrier = checkNpcSocialBarrier(p, npc);
    if (!barrier.ok) return { ok: false, rejected: true, msg: barrier.msg };
    const cost = getGiftCost(npc);
    if (p.spiritStones < cost) return { ok: false, msg: `灵石不足！向${GameConfig.REALMS[npc.realmIndex].name}修士赠礼需 ${cost} 灵石。` };

    p.spiritStones -= cost; npc.lastGiftYear = state.year;
    const dM = calcTemperamentDelta(p, npc);
    const rawDelta = GameUtils.randInt(25, 40);
    const alignGiftMult = dM <= 50 ? 1.20 : (dM > 110 ? 0.50 : 1.0);
    const delta = Math.max(1, Math.round(rawDelta * barrier.giftMult * alignGiftMult));
    const curBond = getNpcBond(npcId);
    const next = barrier.maxBond < 100
      ? Math.min(barrier.maxBond, Math.max(-100, curBond + delta))
      : GameUtils.clamp(curBond + delta, -100, 100);
    p.npcBonds[npcId] = next;
    const alignNote = dM <= 50 ? '（脾性相投，收益 +20%）' : (dM > 110 ? '（道心水火，收益减半）' : '');
    addLog(state.year, 'player', `【礼尚往来】${p.name}赠予${npc.name} ${cost} 灵石礼单，好感 +${Math.max(0, next - curBond)}（现 ${next}）。`);
    return { ok: true, msg: `花费 ${cost} 灵石赠礼，${npc.name}对你私人好感变为 <b>${next}</b>${alignNote}！` };
  }

  function giftItemToNpc(npcId, bagIndexOrPillKey) {
    const p = state.player;
    const npc = getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标修士已不在人世。' };
    if (!isSameLocation(p, npc)) return { ok: false, msg: '需先移动至目标所在地块方可赠物！' };
    if (npc.lastGiftYear === state.year) return { ok: false, msg: `今年已向${npc.name}赠过礼。` };
    const barrier = checkNpcSocialBarrier(p, npc);
    if (!barrier.ok) return { ok: false, rejected: true, bondDelta: 0, msg: barrier.msg };

    let giftObj = null;
    let isPill = false;
    let pillKey = null;
    if (bagIndexOrPillKey === 'pojing' || bagIndexOrPillKey === 'xisui' || bagIndexOrPillKey === 'wenmai' || String(bagIndexOrPillKey).startsWith('pojing_')) {
      isPill = true;
      pillKey = bagIndexOrPillKey === 'pojing' ? getPojingKeyForRealm(npc.realmIndex) : bagIndexOrPillKey;
      if (bagIndexOrPillKey === 'pojing' && ((p.pills && p.pills[pillKey]) || 0) <= 0) {
        const fallbackKey = ['pojing_supreme', 'pojing_high', 'pojing_mid', 'pojing_low'].find(k => (p.pills[k] || 0) > 0);
        if (fallbackKey) pillKey = fallbackKey;
      }
      if (((p.pills && p.pills[pillKey]) || 0) <= 0) return { ok: false, msg: '储物袋中暂无此类丹药！' };
      const tierMap = { pojing_low: 0, pojing_mid: 1, pojing_high: 2, pojing_supreme: 2, wenmai: 1, xisui: 2 };
      const pCfg = GameConfig.PILLS[pillKey] || { name: '灵丹' };
      giftObj = {
        name: pCfg.name,
        tier: tierMap[pillKey] !== undefined ? tierMap[pillKey] : 1,
        kind: 'pill'
      };
    } else {
      const idx = typeof bagIndexOrPillKey === 'number'
        ? bagIndexOrPillKey
        : (p.bag || []).findIndex(it => it.id === bagIndexOrPillKey);
      if (idx < 0 || !p.bag || !p.bag[idx]) return { ok: false, msg: '储物袋中未找到该物品！' };
      giftObj = { ...p.bag[idx], _bagIdx: idx };
    }

    // 境界阶位防刷：元婴及以上拒收地阶以下；筑基/结丹拒收凡品
    if (npc.realmIndex >= 4 && (giftObj.tier || 0) <= 1) {
      return {
        ok: false, rejected: true, bondDelta: 0,
        msg: `${npc.name}（${GameConfig.REALMS[npc.realmIndex].name}）神色淡然地推回了【${giftObj.name}】：“此类凡俗低阶之物，老夫实在无用。”（好感 +0，物品未消耗）`
      };
    }
    if (npc.realmIndex >= 2 && npc.realmIndex <= 3 && (giftObj.tier || 0) === 0) {
      return {
        ok: false, rejected: true, bondDelta: 0,
        msg: `${npc.name}摆了摆手推回【${giftObj.name}】：“道友请回，黄阶凡品入不了眼。”（好感 +0，物品未消耗）`
      };
    }

    npc.lastGiftYear = state.year;
    if (isPill) {
      p.pills[pillKey] -= 1;
      if (pillKey === 'xisui') {
        npc.physique = Number(Math.min(1.50, (npc.physique || 1.0) + 0.04).toFixed(2));
        if ((npc.daoInjury || 0) > 0) npc.daoInjury -= 1;
      } else {
        npc.exp += Math.round((GameConfig.REALMS[npc.realmIndex].expPerSub || 100) * 0.25);
      }
    } else {
      const [removed] = p.bag.splice(giftObj._bagIdx, 1);
      if (removed.kind === 'gongfa' && (!npc.gongfa || removed.tier > npc.gongfa.tier)) {
        npc.gongfa = removed;
      } else if (removed.kind === 'fabao' && (!npc.fabao || removed.tier > npc.fabao.tier)) {
        npc.fabao = removed;
      }
    }

    const deltaRange = giftObj.tier >= 2 ? [50, 65] : (giftObj.tier === 1 ? [38, 52] : [30, 40]);
    const rawDelta = GameUtils.randInt(deltaRange[0], deltaRange[1]);
    const itemMult = barrier.gap === 3 ? 0.25 : 1.0;
    const delta = Math.max(1, Math.round(rawDelta * itemMult));
    const curBond = getNpcBond(npcId);
    const next = barrier.maxBond < 100
      ? Math.min(barrier.maxBond, Math.max(-100, curBond + delta))
      : GameUtils.clamp(curBond + delta, -100, 100);
    p.npcBonds[npcId] = next;
    addLog(state.year, 'player', `【厚礼相赠】${p.name}将【${giftObj.name}】赠予${npc.name}，好感变化至 ${next}。`);
    return { ok: true, bondDelta: Math.max(0, next - curBond), msg: `赠出【${giftObj.name}】，${npc.name}好感变为 <b>${next}</b>${barrier.gap === 3 ? '（跨 3 阶收益折减且上限锁死 55）' : ''}！` };
  }

  function canFreeloadHighNpc(p, npc) {
    return checkNpcSocialBarrier(p, npc).ok;
  }

  function talkWithNpc(npcId) {
    const p = state.player;
    const npc = getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标修士已不在人世。' };
    if (!isSameLocation(p, npc)) return { ok: false, msg: '需先移动至目标所在地块方可交谈！' };
    if (npc.relations.enemyIds.includes('player') || p.relations.enemyIds.includes(npc.id)) return { ok: false, msg: '双方有死仇在身，对方岂会与你清谈！' };
    if (npc.lastTalkYear === state.year) return { ok: false, msg: `今年已与${npc.name}论道交谈过。` };
    const barrier = checkNpcSocialBarrier(p, npc);
    if (!barrier.ok) {
      return { ok: false, rejected: true, msg: barrier.msg };
    }

    npc.lastTalkYear = state.year;
    const dM = calcTemperamentDelta(p, npc);
    const curBond = getNpcBond(npcId);
    let delta = 0;
    let talkDesc = '';
    if (dM <= 50) {
      delta = GameUtils.randInt(12, 20);
      talkDesc = '同道相投、谈玄甚欢';
    } else if (dM <= 110) {
      if (Math.random() < 0.45) {
        delta = -GameUtils.randInt(3, 8);
        talkDesc = '理念微歧、话不投机';
      } else {
        delta = GameUtils.randInt(6, 12);
        talkDesc = '平淡切磋言辞';
      }
    } else {
      if (Math.random() < 0.70) {
        delta = -GameUtils.randInt(8, 18);
        talkDesc = '道心水火、不欢而散';
      } else {
        delta = GameUtils.randInt(2, 6);
        talkDesc = '勉强敷衍数语';
      }
    }
    const next = barrier.maxBond < 100
      ? Math.min(barrier.maxBond, Math.max(-100, curBond + delta))
      : GameUtils.clamp(curBond + delta, -100, 100);
    p.npcBonds[npcId] = next;
    addLog(state.year, 'player', `【把茶论道】${p.name}与${npc.name}${talkDesc}（ΔM=${dM}），私人好感变为 ${next}。`);
    return { ok: true, bondDelta: next - curBond, msg: `与${npc.name}${talkDesc}（好感变化 <b>${delta >= 0 ? `+${delta}` : delta}</b> → <b>${next}</b>）！` };
  }

  function sparWithNpc(npcId) {
    const p = state.player;
    const npc = getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标修士已不在人世。' };
    if (!isSameLocation(p, npc)) return { ok: false, msg: '需先移动至目标所在地块方可切磋请教！' };
    if (npc.relations.enemyIds.includes('player') || p.relations.enemyIds.includes(npc.id)) return { ok: false, msg: '双方有死仇在身！' };
    if (npc.lastSparYear === state.year) return { ok: false, msg: `今年已向${npc.name}切磋请教过。` };
    const barrier = checkNpcSocialBarrier(p, npc);
    if (!barrier.ok) {
      return { ok: false, rejected: true, msg: barrier.msg };
    }

    npc.lastSparYear = state.year;
    const dM = calcTemperamentDelta(p, npc);
    const curBond = getNpcBond(npcId);
    let delta = GameUtils.randInt(12, 20);
    let moodNote = '';
    if (dM <= 50) {
      delta = Math.round(delta * 1.2);
      moodNote = '（惺惺相惜，收获 +20%）';
    } else if (dM <= 110 && Math.random() < 0.45) {
      delta = -GameUtils.randInt(3, 8);
      moodNote = '（招式路数相冲，略生嫌隙）';
    } else if (dM > 110 && Math.random() < 0.70) {
      delta = -GameUtils.randInt(8, 18);
      moodNote = '（道心相悖出手失重，不欢而散）';
    }
    const next = barrier.maxBond < 100
      ? Math.min(barrier.maxBond, Math.max(-100, curBond + delta))
      : GameUtils.clamp(curBond + delta, -100, 100);
    p.npcBonds[npcId] = next;
    const sect = p.sectId ? getSect(p.sectId) : null;
    const yanwuBonus = (sect && npc.sectId === sect.id) ? getSectHallBonuses(sect).yanwuInsightBonus : 0;
    const insightGain = dM <= 50 ? Math.round((5 + yanwuBonus) * 1.2) : (5 + yanwuBonus);
    addCombatInsight(insightGain);
    addLog(state.year, 'player', `【切磋请教】${p.name}向${npc.name}讨教，好感变为 ${next}、实战感悟 +${insightGain}。`);
    return { ok: true, bondDelta: next - curBond, insightGain, msg: `切磋完毕${moodNote}！与${npc.name}好感变为 <b>${next}</b>（${delta >= 0 ? `+${delta}` : delta}），实战感悟 +${insightGain}！` };
  }

  function teachDisciple(npcId) {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    const npc = getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标已不在人世。' };
    if (!isSameLocation(p, npc)) return { ok: false, msg: '需先抵达同格方可传道授业！' };
    const isMyApprentice = npc.relations && npc.relations.masterId === 'player';
    const isLeaderOrElderSameSect = Boolean(p.sectId && npc.sectId === p.sectId && (p.role === '长老' || p.role === '太上长老' || p.role === '掌门'));
    if (!isMyApprentice && !isLeaderOrElderSameSect) {
      return { ok: false, msg: '仅限宗门长老/掌门指点同宗弟子，或指点自己的亲传弟子！' };
    }
    if (npc.realmIndex > p.realmIndex || (npc.realmIndex === p.realmIndex && npc.subStage > p.subStage)) {
      return { ok: false, msg: '对方修为并不低于你，无需传道指点！' };
    }
    if ((p.teachCountThisYear || 0) >= 2) return { ok: false, msg: '每年最多传道授业 2 次，今年精力已尽！' };
    if (npc.lastTeachYear === state.year) return { ok: false, msg: `今年已指点过${npc.name}。` };

    p.teachCountThisYear = (p.teachCountThisYear || 0) + 1;
    npc.lastTeachYear = state.year;

    const sect = p.sectId ? getSect(p.sectId) : null;
    const yanwuBonus = sect ? getSectHallBonuses(sect).yanwuCultBonus : 0;
    const dMTeach = calcTemperamentDelta(p, npc);
    const teachAlignMult = dMTeach <= 50 ? 1.20 : 1.0;
    const expGain = Math.max(20, Math.round((GameConfig.REALMS[npc.realmIndex].expPerSub || 100) * (0.35 + yanwuBonus) * teachAlignMult));
    if (npc.subStage < 3) {
      npc.exp += expGain;
      while (npc.subStage < 3) {
        const req = GameConfig.REALMS[npc.realmIndex].expPerSub;
        if (npc.exp >= req) {
          npc.exp -= req; npc.subStage += 1;
          if (npc.subStage === 3) { npc.exp = req; break; }
        } else break;
      }
    }
    npc.loyalty = GameUtils.clamp((npc.loyalty || 50) + 10, 0, 100);
    const nextBond = GameUtils.clamp(getNpcBond(npc.id) + 18, -100, 100);
    p.npcBonds[npc.id] = nextBond;
    let teachContrib = 0;
    if (p.sectId && npc.sectId === p.sectId && sect) {
      teachContrib = sect.tier === 3 ? 12 : (sect.tier === 2 ? 5 : 2);
      p.sectContribution = (p.sectContribution || 0) + teachContrib;
      sect.affinity = GameUtils.clamp((sect.affinity || 0) + 5, -100, 100);
    }
    addLog(state.year, 'player', `【传道授业】${p.name}倾囊指点${npc.name}，助其修为 +${expGain}、忠诚 +10、好感 +18${teachContrib > 0 ? `，获宗门贡献 +${teachContrib}` : ''}！`);
    return {
      ok: true,
      msg: `传道完毕！${npc.name}修为 +${expGain}、忠诚 +10、好感 +18${teachContrib > 0 ? `，你获宗门贡献 +${teachContrib}、亲密度 +5` : ''}！`
    };
  }

  function becomeApprentice(npcId) {
    const p = state.player;
    const npc = getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标不在人世。' };
    if (!isSameLocation(p, npc)) return { ok: false, msg: '需先抵达同格方可拜师！' };
    if (isSpouseOf(p, npc)) return { ok: false, msg: '对方乃你双修道侣，岂可逾礼互拜师徒！' };
    if (p.relations.masterId) return { ok: false, msg: '你已有师尊在世。' };
    if (npc.realmIndex < p.realmIndex + 1) return { ok: false, msg: '对方需高于你至少 1 个大境界方可拜师！' };
    if (npc.relations.enemyIds.includes('player') || p.relations.enemyIds.includes(npc.id)) return { ok: false, msg: '双方有死仇在身！' };
    const bond = getNpcBond(npc.id);
    const sameSect = Boolean(p.sectId && npc.sectId && p.sectId === npc.sectId);
    const threshold = sameSect ? 40 : 50;
    if (bond < threshold) return { ok: false, msg: `${sameSect ? '同门' : '外宗/散修'}拜师需私人好感 ≥ ${threshold}（当前 ${bond}）。` };

    p.relations.masterId = npc.id; npc.relations.apprenticeIds.push('player');
    addBiography(p, `于${getRegionConfig(p.regionId).name}拜${npc.name}为师。`, true);
    addBiography(npc, `收下${p.name}为亲传弟子。`, true);
    addLog(state.year, 'player', `【拜师学艺】${p.name}拜入${npc.name}门下，获师尊指点修炼速度 +12%！`);
    return { ok: true, msg: `恭喜！正式拜【${npc.name}】为师，师尊境界高于你期间修炼速度 +12%！` };
  }

  function takeApprentice(npcId) {
    const p = state.player;
    const npc = getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标不在人世。' };
    if (!isSameLocation(p, npc)) return { ok: false, msg: '需先抵达同格方可收徒！' };
    if (isSpouseOf(p, npc)) return { ok: false, msg: '对方乃你双修道侣，岂可逾礼互拜师徒！' };
    if (p.relations.apprenticeIds.length >= 3) return { ok: false, msg: '亲传弟子已满 3 名上限！' };
    if (npc.relations.masterId) return { ok: false, msg: '对方已有师承。' };
    if (p.realmIndex < npc.realmIndex + 1) return { ok: false, msg: '你需高于对方至少 1 个大境界方可收徒！' };
    if (npc.relations.enemyIds.includes('player') || p.relations.enemyIds.includes(npc.id)) return { ok: false, msg: '双方有死仇在身！' };
    const bond = getNpcBond(npc.id);
    if (bond < 60) return { ok: false, msg: `私人好感需 ≥ 60 方可收徒（当前 ${bond}）。` };

    npc.relations.masterId = 'player'; p.relations.apprenticeIds.push(npc.id);
    addBiography(p, `收${npc.name}为亲传弟子。`, true);
    addBiography(npc, `拜${p.name}为师，成为其亲传弟子。`, true);
    addLog(state.year, 'player', `【开枝散叶】${p.name}收${npc.name}为亲传弟子！`);
    return { ok: true, msg: `恭喜！你已收【${npc.name}】为亲传弟子（${p.relations.apprenticeIds.length}/3）！` };
  }

  function getPlayerMaxSpouses(p = state.player) {
    if (!p) return 1;
    let base = 1;
    if (p.realmIndex === 2) base = 2;
    else if (p.realmIndex === 3) base = 3;
    else if (p.realmIndex >= 4) base = 5;
    const sect = p.sectId ? getSect(p.sectId) : null;
    if (sect && sect.alive && (sect.style === 'sinister' || (sect.name && sect.name.includes('合欢')))) {
      base += 1;
    }
    return base;
  }

  function syncPlayerSpouseFields(p = state.player) {
    if (!p || !p.relations) return;
    if (!Array.isArray(p.relations.spouseIds)) {
      p.relations.spouseIds = p.relations.spouseId ? [p.relations.spouseId] : [];
    }
    p.relations.spouseIds = [...new Set(p.relations.spouseIds)].filter(Boolean);
    p.relations.spouseId = p.relations.spouseIds[0] || null;
  }

  function marryNpc(npcId) {
    const p = state.player;
    const npc = getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标不在人世。' };
    if (!isSameLocation(p, npc)) return { ok: false, msg: '需先抵达同格方可结道侣！' };
    if ((p.gender || 'male') === (npc.gender || 'male')) return { ok: false, msg: '结为双修道侣须为阴阳相济之异性修士！' };
    if (isKinOrMentorBetween(p, npc)) return { ok: false, msg: '对方乃你直系亲属或师徒尊卑，岂可逾礼结为道侣！' };
    syncPlayerSpouseFields(p);
    if (p.relations.spouseIds.includes(npc.id)) return { ok: false, msg: `${npc.name}已是你的道侣！` };
    const maxSpouses = getPlayerMaxSpouses(p);
    if (p.relations.spouseIds.length >= maxSpouses) {
      return { ok: false, msg: `道侣席位已满（当前境界最多 ${maxSpouses} 位，突破更高境界或入合欢/魔宗可扩容）！` };
    }
    if (npc.relations.spouseId || (Array.isArray(npc.relations.spouseIds) && npc.relations.spouseIds.length > 0)) {
      return { ok: false, msg: '对方已有道侣在身，难以再结连理！' };
    }
    if (Math.abs(p.realmIndex - npc.realmIndex) > 1) return { ok: false, msg: '境界相差不可超过 1 个大境界！' };
    if (npc.relations.enemyIds.includes('player') || p.relations.enemyIds.includes(npc.id)) return { ok: false, msg: '双方有死仇在身！' };
    const bond = getNpcBond(npc.id);
    if (bond < 80) return { ok: false, msg: `私人好感需 ≥ 80 方可结为道侣（当前 ${bond}）。` };

    p.relations.spouseIds.push(npc.id);
    syncPlayerSpouseFields(p);
    npc.relations.spouseIds = ['player'];
    npc.relations.spouseId = 'player';
    addBiography(p, `与${npc.name}结为双修道侣（共 ${p.relations.spouseIds.length} 位）。`, true);
    addBiography(npc, `与${p.name}结为双修道侣。`, true);
    addLog(state.year, 'player', `【仙侣奇缘】${p.name}与${npc.name}结为道侣（${p.relations.spouseIds.length}/${maxSpouses}）！`);
    return { ok: true, msg: `恭喜！你与【${npc.name}】结为双修道侣（当前道侣 ${p.relations.spouseIds.length}/${maxSpouses}）！` };
  }

  // ================= 随行同道、双修求嗣与子嗣成长 =================
  function getCompanionCombatSummary(entity) {
    if (!entity || !entity.isPlayer) return { bonus: 0, activeCompanions: [], passiveMasters: [] };
    const p = state.player;
    const playerBase = calcCombatPower(p);
    const capPerComp = Math.round(playerBase * 0.80);
    let bonus = 0;
    const activeCompanions = [];
    const passiveMasters = [];
    const validIds = [];

    for (const cId of (p.companionIds || [])) {
      const npc = getNpcById(cId);
      if (!npc || npc.isSecludedAncestor) continue;
      validIds.push(cId);
      if (!isSameLocation(p, npc) || (npc.injuredYears || 0) > 0) continue;
      if (p.relations.masterId === npc.id && npc.realmIndex >= p.realmIndex + 2) {
        passiveMasters.push(npc);
        continue; // 护道高阶师尊不主动参战碾压低阶局，仅提供致命兜底护道
      }
      if (npc.realmIndex <= p.realmIndex + 1) {
        const contrib = Math.min(capPerComp, Math.round(calcCombatPower(npc) * 0.25));
        bonus += contrib;
        activeCompanions.push({ npc, contrib });
      }
    }
    p.companionIds = validIds;
    return { bonus, activeCompanions, passiveMasters };
  }

  function toggleCompanion(npcId) {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!Array.isArray(p.companionIds)) p.companionIds = [];
    const npc = getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标已不在人世。' };

    if (p.companionIds.includes(npcId)) {
      p.companionIds = p.companionIds.filter(id => id !== npcId);
      return { ok: true, joined: false, msg: `已礼送【${npc.name}】返回各自驻地/行止。` };
    }

    if (!isSameLocation(p, npc)) return { ok: false, msg: '需与目标同处一地，方能邀为随行同道！' };
    if (p.companionIds.length >= 2) return { ok: false, msg: '随行同道已达 2 人上限！' };
    if (npc.isSecludedAncestor) return { ok: false, msg: '闭死关的太上老祖不可离山随行！' };
    if (npc.sectId && npc.sectId !== p.sectId && npc.role === '掌门') return { ok: false, msg: '外宗掌门一宗之主，岂可舍弃山门随你游历！' };
    if ((npc.injuredYears || 0) > 0) return { ok: false, msg: '对方重伤未愈，不宜随行涉险。' };

    const bond = getNpcBond(npc.id);
    const hasCloseRel = isSpouseOf(p, npc) || p.relations.masterId === npc.id || (p.relations.apprenticeIds || []).includes(npc.id);
    if (bond < 70 && !hasCloseRel) {
      return { ok: false, msg: `需好感 ≥ 70（至交）或结为道侣/师徒方可邀为随行同道（当前好感 ${bond}）。` };
    }
    if (bond < 70 && hasCloseRel && p.relations.enemyIds.includes(npc.id)) {
      return { ok: false, msg: '双方关系破裂，无法同行！' };
    }

    p.companionIds.push(npc.id);
    syncCompanionsToPlayer();
    addLog(state.year, 'player', `【结伴同行】${p.name}邀得「${npc.name}」为随行同道，携手闯荡九州！`);
    return { ok: true, joined: true, msg: `【${npc.name}】已加入随行队伍（${p.companionIds.length}/2）！` };
  }

  function doubleCultivateWithSpouse(spouseNpcId = null) {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    syncPlayerSpouseFields(p);
    if (p.relations.spouseIds.length === 0) return { ok: false, msg: '你尚无道侣在世。' };
    let spouse = spouseNpcId ? getNpcById(spouseNpcId) : null;
    if (spouse && !p.relations.spouseIds.includes(spouse.id)) spouse = null;
    if (!spouse) {
      const sameTileSpouses = p.relations.spouseIds.map(id => getNpcById(id)).filter(n => n && isSameLocation(p, n));
      spouse = sameTileSpouses[0] || getNpcById(p.relations.spouseIds[0]);
    }
    if (!spouse) return { ok: false, msg: '你的道侣已不在人世。' };
    if (!isSameLocation(p, spouse)) return { ok: false, msg: `需先与道侣【${spouse.name}】抵达同一地块方可双修！` };
    if (p.lastDoubleCultYear === state.year) return { ok: false, msg: '今年已与道侣共行双修之礼。' };

    p.lastDoubleCultYear = state.year;
    if (!Array.isArray(p.children)) p.children = [];

    const getDoubleCultRatio = (rIdx) => (rIdx <= 1 ? 0.04 : (rIdx <= 3 ? 0.02 : (rIdx <= 5 ? 0.008 : 0.003)));
    const pGain = Math.max(4, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * getDoubleCultRatio(p.realmIndex)));
    if (p.subStage < 3) addPlayerExp(pGain);
    const sGain = Math.max(4, Math.round(GameConfig.REALMS[spouse.realmIndex].expPerSub * getDoubleCultRatio(spouse.realmIndex)));
    if (spouse.subStage < 3) {
      spouse.exp += sGain;
      while (spouse.subStage < 3) {
        const req = GameConfig.REALMS[spouse.realmIndex].expPerSub;
        if (spouse.exp >= req) {
          spouse.exp -= req; spouse.subStage += 1;
          if (spouse.subStage === 3) { spouse.exp = req; break; }
        } else break;
      }
    }

    const nextBond = GameUtils.clamp(getNpcBond(spouse.id) + 5, -100, 100);
    p.npcBonds[spouse.id] = nextBond;

    let childMsg = '';
    const curCount = p.children.length;
    if (curCount < 8) {
      const chance = curCount === 0 ? 0.35 : (curCount === 1 ? 0.22 : (curCount <= 3 ? 0.14 : 0.08));
      if (Math.random() < chance) {
        const surnameSource = Math.random() < 0.70 ? p.name : spouse.name;
        const matchedSurname = GameConfig.SURNAMES.find(sn => surnameSource && surnameSource.startsWith(sn)) || (surnameSource ? surnameSource.slice(0, 1) : '林');
        const childGender = Math.random() < 0.5 ? 'male' : 'female';
        const childName = GameUtils.genName(childGender, getAliveNameSet(), matchedSurname);
        const pRank = { wei: 0, zhen: 1, yi: 2, tian: 3 }[p.spiritRoot ? p.spiritRoot.tier : 'wei'] || 0;
        const sRank = { wei: 0, zhen: 1, yi: 2, tian: 3 }[spouse.spiritRoot ? spouse.spiritRoot.tier : 'wei'] || 0;
        const bestParent = Math.max(pRank, sRank);
        let childRootTier = null;
        if (bestParent >= 3 && Math.random() < 0.38) childRootTier = 'tian';
        else if (bestParent >= 2 && Math.random() < 0.45) childRootTier = 'yi';
        else if (Math.random() < 0.45) childRootTier = 'zhen';

        const childObj = {
          id: GameUtils.nextId('child'),
          gender: childGender,
          name: childName,
          birthYear: state.year,
          age: 0,
          spiritRoot: createSpiritRoot(childRootTier),
          physique: Number(GameUtils.randFloat(0.95, 1.25).toFixed(2)),
          zhuazhouChosen: false,
          zhuazhouTag: '',
          spouseId: spouse.id,
          spouseName: spouse.name
        };
        p.children.push(childObj);
        addBiography(p, `与道侣${spouse.name}双修得子嗣【${childName}】（${childObj.spiritRoot.subtypeName}）。`, true);
        addChronicle(p.regionId, `【仙裔降世】${p.name}与道侣${spouse.name}诞下子嗣「${childName}」，身怀【${childObj.spiritRoot.subtypeName}】！`);
        addLog(state.year, 'player', `【喜得仙裔】${p.name}与道侣${spouse.name}双修喜诞子嗣「${childName}」（${childObj.spiritRoot.subtypeName}）！`);
        childMsg = `<br><span style="color:var(--gold)">🎉 喜得麟儿！双修之际天降灵光，你与${spouse.name}诞下子嗣【${childName}】（${childObj.spiritRoot.subtypeName}）！</span>`;
      }
    }

    if (!childMsg) {
      addLog(state.year, 'player', `【道侣双修】${p.name}与${spouse.name}灵力交融共参大道，修为各增 ${pGain}，好感 +5。`);
    }
    return {
      ok: true,
      msg: `与${spouse.name}灵肉交融、共参大道！你修为 +${pGain}，道侣修为 +${sGain}，好感 +5（现 ${nextBond}）！${childMsg}`
    };
  }

  function resolveChildZhuazhou(childId, choiceKey) {
    const p = state.player;
    const child = (p.children || []).find(c => c.id === childId);
    if (!child) return { ok: false, msg: '未找到该子嗣记录。' };
    if (child.zhuazhouChosen) return { ok: false, msg: '该子嗣已完成抓周礼。' };

    child.zhuazhouChosen = true;
    let desc = '';
    if (choiceKey === 'root') {
      child.physique = Number(Math.min(1.50, (child.physique || 1.0) + 0.08).toFixed(2));
      const nextTierMap = { wei: 'zhen', zhen: 'yi', yi: 'tian', tian: 'tian' };
      const curT = child.spiritRoot ? child.spiritRoot.tier : 'wei';
      if (curT !== 'tian' && Math.random() < 0.45) {
        child.spiritRoot = createSpiritRoot(nextTierMap[curT]);
        desc = `抓起祖传古玉，洗练灵根进阶为【${child.spiritRoot.subtypeName}】且体质增幅至 ${child.physique.toFixed(2)}×！`;
      } else {
        desc = `抓起祖传古玉，体魄灵契大涨至 ${child.physique.toFixed(2)}×！`;
      }
      child.zhuazhouTag = '抓周·灵骨';
    } else if (choiceKey === 'sword') {
      child.physique = Number(Math.min(1.50, (child.physique || 1.0) + 0.05).toFixed(2));
      child.zhuazhouTag = '抓周·剑胎';
      desc = `一把紧握青锋小剑挥舞生风，天生剑心通明，未来成材自携趁手法宝！`;
    } else if (choiceKey === 'insight') {
      addCombatInsight(10);
      child.zhuazhouTag = '抓周·道典';
      desc = `翻开古拙道经咿呀诵读，连你也受童子天音触动，实战/修行感悟 +10！`;
    } else {
      const stones = Math.round(60 * GameConfig.REALMS[p.realmIndex].priceMult);
      p.spiritStones += stones;
      child.zhuazhouTag = '抓周·灵石';
      desc = `抱起聚宝灵石笑逐颜开，族中长辈贺礼盈门，获赠 ${stones} 灵石！`;
    }

    addBiography(p, `为周岁子嗣【${child.name}】举行抓周礼：${desc}`, false);
    addLog(state.year, 'player', `【周岁抓周】${p.name}子嗣「${child.name}」抓周：${desc}`);
    saveToStorage();
    return { ok: true, msg: desc };
  }

  function graduateChildToNpc(child) {
    const p = state.player;
    const childSectId = p.sectId || null;
    const cGender = child.gender === 'female' ? 'female' : (child.gender === 'male' ? 'male' : (Math.random() < 0.5 ? 'male' : 'female'));
    const newNpc = createNpc({
      sectId: childSectId,
      realmIndex: 0,
      subStage: GameUtils.randInt(1, 2),
      age: 16,
      role: childSectId ? '弟子' : '散修',
      customMorality: GameUtils.clamp(Math.round((p.morality + GameUtils.randInt(-15, 25))), -100, 100),
      regionId: p.regionId,
      tileIndex: p.tileIndex,
      forcedRootTier: child.spiritRoot ? child.spiritRoot.tier : null,
      gender: cGender
    });
    newNpc.name = child.name;
    newNpc.gender = cGender;
    newNpc.spiritRoot = child.spiritRoot || newNpc.spiritRoot;
    newNpc.physique = child.physique || newNpc.physique;
    const parentIds = ['player'];
    if (child.spouseId) parentIds.push(child.spouseId);
    else if (child.spouseName) {
      const mSp = getAllSpouseIds(p).map(id => getNpcById(id)).find(sp => sp && sp.name === child.spouseName);
      if (mSp) parentIds.push(mSp.id);
    }
    newNpc.relations.parentIds = [...new Set(parentIds)];
    if (child.zhuazhouTag === '抓周·剑胎' && (!newNpc.fabao || newNpc.fabao.tier < 1)) {
      newNpc.fabao = createFabao(1);
    }
    registerKnownName(newNpc);
    p.npcBonds[newNpc.id] = 85;
    if (childSectId) state.npcs.push(newNpc);
    else state.rogueNpcs.push(newNpc);
    if (!Array.isArray(p.childNpcIds)) p.childNpcIds = [];
    p.childNpcIds.push(newNpc.id);

    addBiography(newNpc, `身为${p.name}之子嗣，十六岁开脉成年，正式踏入修仙界！`, true);
    addBiography(p, `子嗣【${newNpc.name}】年满十六成材入世（${newNpc.spiritRoot.subtypeName}）。`, true);
    addLog(state.year, 'player', `【子嗣成材】你的子嗣「${newNpc.name}」年满 16 岁正式踏入仙途，可在同格与其互动或选为【兵解传功】继任人！`);
    return newNpc;
  }

  function combineSuixiShards() {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if ((p.suixiShards || 0) < 3) return { ok: false, msg: `洗髓残片不足 3 片（当前 ${p.suixiShards || 0}/3）。` };
    p.suixiShards -= 3;
    p.pills.xisui = (p.pills.xisui || 0) + 1;
    addLog(state.year, 'player', `【残片合丹】${p.name}集齐 3 枚洗髓残片，炼化合成【洗髓灵液 / 补天丹】×1！`);
    saveToStorage();
    return { ok: true, msg: `3 枚洗髓残片灵光合一，成功炼成 <b>【洗髓灵液 / 补天丹】×1</b>！` };
  }

  function getCallForHelpCandidates(enemyId = null, excludeIds = null) {
    if (!state || !state.player || !state.player.alive) return [];
    const p = state.player;
    const compSet = new Set(p.companionIds || []);
    const spouseSet = new Set(p.relations.spouseIds || (p.relations.spouseId ? [p.relations.spouseId] : []));
    const appSet = new Set(p.relations.apprenticeIds || []);
    return [...state.npcs, ...state.rogueNpcs].filter(n => {
      if (!n || n.id === enemyId || compSet.has(n.id) || (excludeIds && excludeIds.has(n.id))) return false;
      if (n.regionId !== p.regionId || n.isSecludedAncestor || n.status === '秘境中' || (n.injuredYears || 0) > 0) return false;
      if (n.realmIndex - p.realmIndex > 2) return false;
      if ((n.relations && n.relations.enemyIds && n.relations.enemyIds.includes('player')) || (p.relations.enemyIds || []).includes(n.id)) return false;
      const bond = getNpcBond(n.id);
      if (bond >= 75 || spouseSet.has(n.id) || appSet.has(n.id)) return true;
      if (n.sectId && p.sectId) {
        const nSect = getSect(n.sectId);
        if (nSect && nSect.alive && nSect.affinity >= 40 && (n.sectId === p.sectId || getSectRelation(p.sectId, n.sectId) === '同盟')) return true;
      }
      return false;
    });
  }

  // ================= 单挑与爆冷公式 =================
  function resolveDuel(attacker, defender, isLethal, options = {}) {
    const atkWasInjured = (attacker.injuredYears || 0) > 0;
    const defWasInjured = (defender.injuredYears || 0) > 0;
    const atkBD = getCombatBreakdown(attacker);
    const defBD = getCombatBreakdown(defender);
    const atkComp = attacker.isPlayer ? getCompanionCombatSummary(attacker) : { bonus: 0, activeCompanions: [], passiveMasters: [] };
    const defComp = defender.isPlayer ? getCompanionCombatSummary(defender) : { bonus: 0, activeCompanions: [], passiveMasters: [] };
    let atkBase = (atkBD ? atkBD.power : calcCombatPower(attacker)) + atkComp.bonus;
    let defBase = (options && options.jointDefenseOverride)
      ? Math.max(1, options.jointDefenseOverride.jointPower)
      : ((defBD ? defBD.power : calcCombatPower(defender)) + defComp.bonus);

    let atkTempMult = 1.0;
    let defTempMult = 1.0;
    if (attacker._tempCombatMult) { atkTempMult = attacker._tempCombatMult; atkBase = Math.round(atkBase * attacker._tempCombatMult); }
    if (defender._tempCombatMult) { defTempMult = defender._tempCombatMult; defBase = Math.round(defBase * defender._tempCombatMult); }

    const affixNotes = [];
    const playerSide = attacker.isPlayer ? 'atk' : (defender.isPlayer ? 'def' : null);
    const pObj = state.player;
    const enemyEntity = playerSide === 'atk' ? defender : (playerSide === 'def' ? attacker : null);

    // 事前神识虚报对比（记录战前是否已探明）
    const preBattleIntelKnown = Boolean(enemyEntity && pObj && pObj.unlockedIntel && pObj.unlockedIntel[enemyEntity.id]);
    const preBattleEstimate = (enemyEntity && pObj && !preBattleIntelKnown) ? estimateCombatThreat(pObj, enemyEntity) : null;

    if (options && options.jointDefenseOverride) {
      const jd = options.jointDefenseOverride;
      affixNotes.push(`【大阵群殴合击】${jd.count} 名守军结成${jd.arrayMult > 1 ? `（法阵 ×${jd.arrayMult} 加持）` : ''}合击战阵迎敌，合击总战力达 <b>${GameUtils.formatNumber(defBase)}</b>！`);
    }

    // 联手救援（同阶/高1阶故人伤残参战 60%~70%）
    const excludeCallHelpIds = new Set();
    let rescueAllyInfo = null;
    if (options && options.rescueAlly && options.rescueAlly.npc && playerSide) {
      const ra = options.rescueAlly;
      excludeCallHelpIds.add(ra.npc.id);
      if (playerSide === 'atk') atkBase += ra.contrib;
      else defBase += ra.contrib;
      rescueAllyInfo = { id: ra.npc.id, name: ra.npc.name, contrib: ra.contrib, ratioPct: ra.ratioPct || 65 };
      affixNotes.push(`🤝 <b>【并肩迎敌】</b>负伤故人「${ra.npc.name}」强撑战力（${rescueAllyInfo.ratioPct}%）与你联手御敌（助战 +${GameUtils.formatNumber(ra.contrib)}）！`);
    }

    // 白名单本土防卫：仅限被动御敌/救援/追杀/伏击显式传 allowHomeDefense: true，且严禁围殴同门/盟友
    let homeDefenseDetail = null;
    let effectiveIgnoreSuppression = Boolean(options && options.ignoreRealmSuppression);
    let suppressEnemyEscape = false;
    let enemyCritChanceScale = 1.0;
    let enemyCritMult = 1.8;

    if (isLethal && options && options.allowHomeDefense === true && playerSide && !(options && options.jointDefenseOverride) && pObj && enemyEntity) {
      const curTile = getTile(pObj.regionId, pObj.tileIndex);
      const ownerSect = curTile && curTile.owner ? getSect(curTile.owner) : null;
      if (curTile && ownerSect && ownerSect.alive) {
        const isFriendlyTile =
          ownerSect.id === pObj.sectId ||
          ownerSect.suzerainId === 'player' ||
          (pObj.sectId && (isVassalOrSuzerain(pObj.sectId, ownerSect.id) || getSectRelation(pObj.sectId, ownerSect.id) === '同盟'));
        const isEnemyFriendly = Boolean(
          enemyEntity.sectId &&
          (enemyEntity.sectId === ownerSect.id ||
           isVassalOrSuzerain(ownerSect.id, enemyEntity.sectId) ||
           getSectRelation(ownerSect.id, enemyEntity.sectId) === '同盟')
        );
        if (isFriendlyTile && !isEnemyFriendly) {
          const jd = computeJointDefenseAtTile(pObj.regionId, pObj.tileIndex, ownerSect.id, enemyEntity.realmIndex, enemyEntity);
          const filteredDefs = jd.defenders.filter(d => d.id !== enemyEntity.id);
          for (const d of filteredDefs) excludeCallHelpIds.add(d.id);
          const arrayMult = jd.arrayMult || 1.0;
          const playerPersonalBase = playerSide === 'atk' ? atkBase : defBase;
          const boostedPlayer = Math.round(playerPersonalBase * arrayMult);
          const totalHomePower = boostedPlayer + jd.jointPower;
          if (playerSide === 'atk') atkBase = totalHomePower;
          else defBase = totalHomePower;

          const combatArr = isCombatTileArray(curTile);
          const brokeSuppression = Boolean(combatArr && jd.count >= 3 && arrayMult > 1.0);
          if (brokeSuppression) effectiveIgnoreSuppression = true;

          const arrType = curTile.type === 'sect' ? 'sect' : ((curTile.arrayLevel || 0) > 0 ? (curTile.arrayType || 'xuanwu') : null);
          const arrName = curTile.type === 'sect'
            ? `${ownerSect.name}护山大阵 Lv.${ownerSect.arrayLevel || 1}`
            : ((curTile.arrayLevel || 0) > 0 ? `${getTileArrayTypeMeta(arrType).name} Lv.${curTile.arrayLevel}` : '无领地法阵');
          if (arrType === 'sixiang') {
            suppressEnemyEscape = true;
            enemyCritChanceScale = 0.5;
            enemyCritMult = 1.3;
          }
          homeDefenseDetail = {
            ownerSectId: ownerSect.id,
            ownerSectName: ownerSect.name,
            tileName: curTile.name,
            arrayType: arrType,
            arrayName: arrName,
            arrayMult,
            defenderCount: jd.count,
            defenderNames: filteredDefs.slice(0, 6).map(d => ({ id: d.id, name: d.name, realmText: GameUtils.formatRealm(d.realmIndex, d.subStage) })),
            jointPower: jd.jointPower,
            playerBoostedPower: boostedPlayer,
            brokeSuppression
          };
          affixNotes.push(
            `🏯 <b>【本土护宗大阵】</b>身处${ownerSect.name}地界「${curTile.name}」（${arrName} ×${arrayMult.toFixed(2)}），` +
            `${jd.count > 0 ? `${jd.count} 名守军齐出合击（+${GameUtils.formatNumber(jd.jointPower)}），` : '大阵灵光护体，'}` +
            `我方战阵总战力跃升至 <b>${GameUtils.formatNumber(totalHomePower)}</b>` +
            `${brokeSuppression ? '（<b>守军 ≥3 且据战斗大阵，已剥夺敌方高阶境界压制！</b>）' : ''}` +
            `${arrType === 'sixiang' ? '（<b>四象困杀阵：封锁敌方遁逃，压制底牌率减半、暴击倍率压制至 1.3×！</b>）' : ''}！`
          );
        }
      }
    }

    // 等比收敛【传音玉简 · 一呼百应】生死驰援系统（排除已在本土守军池内的友军防重复计战）
    const callHelpList = [];
    if (isLethal && playerSide) {
      const pIsAtk = attacker.isPlayer;
      const enemy = pIsAtk ? defender : attacker;
      const pPreBase = pIsAtk ? atkBase : defBase;
      const ePreBase = pIsAtk ? defBase : atkBase;
      if (pPreBase < ePreBase && (state.year - (pObj.lastCallHelpYear || -20)) >= 8) {
        const cands = getCallForHelpCandidates(enemy ? enemy.id : null, excludeCallHelpIds);
        const spouseSet = new Set(pObj.relations.spouseIds || (pObj.relations.spouseId ? [pObj.relations.spouseId] : []));
        const appSet = new Set(pObj.relations.apprenticeIds || []);
        const responders = cands.filter(ally => {
          const prob = (isSameLocation(pObj, ally) || spouseSet.has(ally.id) || appSet.has(ally.id)) ? 0.65 : 0.40;
          return Math.random() < prob;
        });
        if (responders.length > 0) {
          pObj.lastCallHelpYear = state.year;
          responders.sort((a, b) => calcCombatPower(b) - calcCombatPower(a));
          let helpBonus = 0;
          for (let k = 0; k < responders.length; k++) {
            const ally = responders[k];
            const contrib = Math.round(Math.min(pPreBase * 0.45, calcCombatPower(ally) * 0.30) * Math.pow(0.8, k));
            helpBonus += contrib;
            callHelpList.push({ npc: ally, contrib });
          }
          if (pIsAtk) atkBase += helpBonus;
          else defBase += helpBonus;
          affixNotes.push(`📡 <b>【传音玉简 · 一呼百应】</b>生死危急之际，${callHelpList.map(h => `${h.npc.name}(+${GameUtils.formatNumber(h.contrib)})`).join('、')} 响应传音火速驰援（合计助战 +${GameUtils.formatNumber(helpBonus)}）！`);
        }
      }
    }

    const atkRoll = GameUtils.randFloat(0.85, 1.15), defRoll = GameUtils.randFloat(0.85, 1.15);
    const atkCritBase = (attacker.fabao && attacker.fabao.affix.id === 'crit_double') ? 0.20 : 0.10;
    const defCritBase = (defender.fabao && defender.fabao.affix.id === 'crit_double') ? 0.20 : 0.10;
    const atkCritRate = (playerSide === 'def') ? atkCritBase * enemyCritChanceScale : atkCritBase;
    const defCritRate = (playerSide === 'atk') ? defCritBase * enemyCritChanceScale : defCritBase;
    const atkCritMultVal = (playerSide === 'def') ? enemyCritMult : 1.8;
    const defCritMultVal = (playerSide === 'atk') ? enemyCritMult : 1.8;
    const atkTrump = Math.random() < atkCritRate;
    const defTrump = Math.random() < defCritRate;
    const atkFinal = Math.round(atkBase * atkRoll * (atkTrump ? atkCritMultVal : 1.0));
    const defFinal = Math.round(defBase * defRoll * (defTrump ? defCritMultVal : 1.0));
    const realmDiff = attacker.realmIndex - defender.realmIndex;

    let winner = null, loser = null, outcomeType = '', summary = '';
    if (atkComp.activeCompanions.length > 0) {
      affixNotes.push(`随行同道助阵：${atkComp.activeCompanions.map(c => `${c.npc.name}(+${GameUtils.formatNumber(c.contrib)})`).join('、')}！`);
    }
    if (defComp.activeCompanions.length > 0) {
      affixNotes.push(`防御方同道助阵：${defComp.activeCompanions.map(c => `${c.npc.name}(+${GameUtils.formatNumber(c.contrib)})`).join('、')}！`);
    }

    let suppressionNote = '';
    if (!effectiveIgnoreSuppression && realmDiff < -1) {
      winner = defender; loser = attacker;
      suppressionNote = `跨 ${Math.abs(realmDiff)} 阶绝对境界压制（${defender.name}高阶碾压 ${attacker.name}）`;
      if (atkFinal >= defFinal) { outcomeType = 'suppressed_escape'; applyInjury(attacker, 2); summary = `${attacker.name}底牌尽出仍无法跨越境界鸿沟，【重伤惨逃】！`; }
      else if (isLethal) { outcomeType = attacker.isPlayer ? 'player_dead' : 'killed'; summary = `境界压制下，${attacker.name}不敌${defender.name}，危在旦夕！`; }
      else { outcomeType = 'normal_win'; summary = `切磋中${attacker.name}败于${defender.name}手下。`; }
    } else if (!effectiveIgnoreSuppression && realmDiff > 1) {
      winner = attacker; loser = defender;
      suppressionNote = `跨 ${realmDiff} 阶绝对境界压制（${attacker.name}高阶碾压 ${defender.name}）`;
      if (defFinal > atkFinal) { outcomeType = 'suppressed_escape'; applyInjury(defender, 2); summary = `${defender.name}临危爆发未能反杀，【重伤惨逃】！`; }
      else if (isLethal) { outcomeType = defender.isPlayer ? 'player_dead' : 'killed'; summary = `${attacker.name}以绝对境界碾压，欲斩杀${defender.name}！`; }
      else { outcomeType = 'normal_win'; summary = `切磋中${attacker.name}轻松击败${defender.name}。`; }
    } else {
      if (effectiveIgnoreSuppression && Math.abs(realmDiff) > 1) {
        suppressionNote = (homeDefenseDetail && homeDefenseDetail.brokeSuppression)
          ? '守军 ≥3 人且依托战斗大阵，高阶境界压制已剥夺！'
          : (options && options.jointDefenseOverride ? '敌方据大阵且守军 ≥3 人，已剥夺你的高阶境界压制！' : '大阵破除境界压制');
      }
      if (atkFinal >= defFinal) {
        winner = attacker; loser = defender;
        const upset = atkBase < defBase;
        if (isLethal) { outcomeType = defender.isPlayer ? 'player_dead' : 'killed'; summary = upset ? `${attacker.name}激发底牌以弱胜强重创${defender.name}！` : `${attacker.name}力克${defender.name}！`; }
        else { outcomeType = upset ? 'upset_win' : 'normal_win'; summary = upset ? `${attacker.name}爆发底牌以弱胜强击败${defender.name}！` : `${attacker.name}切磋战胜${defender.name}。`; }
      } else {
        winner = defender; loser = attacker;
        const upset = defBase < atkBase;
        if (isLethal) { outcomeType = attacker.isPlayer ? 'player_dead' : 'killed'; summary = upset ? `${defender.name}激发底牌反制${attacker.name}！` : `${defender.name}击溃来犯的${attacker.name}！`; }
        else { outcomeType = upset ? 'upset_win' : 'normal_win'; summary = upset ? `${defender.name}反败为胜赢下切磋！` : `${defender.name}切磋胜过${attacker.name}。`; }
      }
    }

    let substituteNote = '';
    if (isLethal && (outcomeType === 'killed' || outcomeType === 'player_dead')) {
      if (outcomeType === 'player_dead' && loser && loser.isPlayer) {
        const pCompSummary = attacker.isPlayer ? atkComp : defComp;
        const masterGuard = pCompSummary.passiveMasters.find(m => (state.year - (pObj.lastMasterGuardYear || -100)) >= 20);
        if (masterGuard) {
          pObj.lastMasterGuardYear = state.year;
          applyInjury(pObj, 2);
          outcomeType = 'player_master_guard';
          affixNotes.push(`【师尊护道】千钧一发之际，随行师尊「${masterGuard.name}」神念降临硬接必杀一击并护你遁走（20年冷却触发，主角重伤 2 年）！`);
          summary = `${masterGuard.name}出手护道，强行保下${pObj.name}一命！`;
        } else {
          const loyalGuard = pCompSummary.activeCompanions.map(c => c.npc).find(c => getNpcBond(c.id) >= 85 && Math.random() < 0.25);
          if (loyalGuard) {
            applyInjury(loyalGuard, 4);
            applyInjury(pObj, 2);
            pObj.companionIds = (pObj.companionIds || []).filter(id => id !== loyalGuard.id);
            outcomeType = 'player_companion_guard';
            affixNotes.push(`【舍身挡刀】生死存亡之际，随行同道「${loyalGuard.name}」竟不顾一切舍身为你挡下死劫！${loyalGuard.name}重伤 4 年暂时离队休养，你借机逃出生天！`);
            summary = `${loyalGuard.name}舍身相救挡下杀招，${pObj.name}侥幸逃生！`;
            addLog(state.year, 'player', `【舍身挡刀】${loyalGuard.name}为你挡下致命杀招重伤 4 年暂离队伍！`);
          }
        }
      }
      if ((outcomeType === 'killed' || outcomeType === 'player_dead') && loser.fabao && loser.fabao.affix.id === 'substitute') {
        const brokenName = loser.fabao.name;
        const maxSubRealm = loser.fabao.tier >= 2 ? 7 : (loser.fabao.tier === 1 ? 4 : 2);
        const killerRealm = winner ? winner.realmIndex : 7;
        loser.fabao = null;
        if (killerRealm <= maxSubRealm) {
          applyInjury(loser, 3);
          outcomeType = loser.isPlayer ? 'player_substitute_escape' : 'npc_substitute_escape';
          substituteNote = `${loser.name}的【${brokenName}】触发「替身符」炸碎脱身（重伤 3 年）`;
          affixNotes.push(`${substituteNote}！`);
          summary = `${loser.name}危殆之际祭出替身符法宝自毁脱身！`;
        } else {
          substituteNote = `${loser.name}的【${brokenName}】（上限抵御${GameConfig.REALMS[maxSubRealm].name}）在${GameConfig.REALMS[killerRealm].name}期威压下崩碎失效`;
          affixNotes.push(`${substituteNote}！`);
        }
      } else if (loser.fabao && loser.fabao.affix.id === 'escape_boost') {
        if (suppressEnemyEscape && !loser.isPlayer) {
          affixNotes.push(`【四象困杀锁遁】${loser.name}欲催动「遁速」逃遁，却被四象困杀阵彻底封死空间退路！`);
        } else if (Math.random() < 0.50) {
          applyInjury(loser, 3);
          outcomeType = loser.isPlayer ? 'player_escape' : 'npc_escape';
          affixNotes.push(`${loser.name}催动【${loser.fabao.name}】「遁速」逃遁（重伤 3 年）！`);
          summary = `${loser.name}借助遁速词条强行逃走！`;
        }
      }
    }

    if (winner && winner.fabao && winner.fabao.affix.id === 'lifesteal' && (winner.injuredYears || 0) > 0) {
      winner.injuredYears = Math.max(0, winner.injuredYears - 2);
      if (winner.injuredYears === 0) clearInjury(winner);
      affixNotes.push(`${winner.name}的【${winner.fabao.name}】「嗜血」涌动，重伤年数减少 2 年（现 ${winner.injuredYears} 年）！`);
    }

    [{ f: attacker, wasInj: atkWasInjured }, { f: defender, wasInj: defWasInjured }].forEach(({ f, wasInj }) => {
      if (!f || (f.isPlayer && !state.player.alive) || !f.fabao) return;
      if ((outcomeType === 'killed' || outcomeType === 'player_dead') && f === loser) return;
      const gap = getFabaoTierGap(f, f.fabao);
      if (gap === 1) {
        applyInjury(f, 2);
        affixNotes.push(`${f.name}跨 1 阶催动【${f.fabao.name}】遭灵力反噬，战后重伤 2 年！`);
      } else if (gap >= 2) {
        if (wasInj) {
          affixNotes.push(`${f.name}重伤在身无力催动跨两阶仙宝【${f.fabao.name}】，本战加成归零。`);
        } else {
          const injYrs = GameUtils.randInt(4, 6);
          const lifeLoss = Math.max(5, Math.round(GameConfig.REALMS[f.realmIndex].lifespan * 0.10));
          applyInjury(f, injYrs);
          f.daoInjury = (f.daoInjury || 0) + 1;
          f.age += lifeLoss;
          affixNotes.push(`${f.name}强催跨 ${gap} 阶法宝【${f.fabao.name}】（宝物无损），遭毁灭性反噬：重伤 ${injYrs} 年、道伤 +1、折寿 ${lifeLoss} 年！`);
          if (f.age >= f.lifespan) {
            if (f.isPlayer) {
              state.player.alive = false;
              state.player.deathReason = `强催跨两阶法宝【${f.fabao.name}】，灵力抽干暴毙`;
              outcomeType = 'player_dead';
            } else {
              f.diedFromBacklash = true;
            }
            affixNotes.push(`💀 ${f.name}因寿元与灵力彻底抽干当场暴毙！`);
          }
        }
      }
    });

    if (callHelpList.length > 0) {
      const enemy = attacker.isPlayer ? defender : attacker;
      if (winner && winner.isPlayer) {
        for (const h of callHelpList) {
          pObj.npcBonds[h.npc.id] = GameUtils.clamp(getNpcBond(h.npc.id) + 8, -100, 100);
        }
        affixNotes.push('🎉 驰援大捷，赶来相助的至交好友好感均 +8！');
      } else {
        for (const h of callHelpList) {
          if (enemy && (enemy.realmIndex - h.npc.realmIndex) > 1) {
            applyInjury(h.npc, 2);
            affixNotes.push(`⚠️ ${h.npc.name}实力悬殊仍强行驰援，战败负伤 2 年！`);
          }
        }
      }
    }

    // 对称性护宗复仇：若敌宗修士在己方领地/山门被击退或斩杀，两宗结为血仇
    if (homeDefenseDetail && winner && playerSide && winner.isPlayer && enemyEntity && enemyEntity.sectId) {
      const eSect = getSect(enemyEntity.sectId);
      if (eSect && eSect.alive && pObj.sectId && homeDefenseDetail.ownerSectId === pObj.sectId && eSect.id !== pObj.sectId && !isVassalOrSuzerain(pObj.sectId, eSect.id) && getSectRelation(pObj.sectId, eSect.id) !== '同盟') {
        if (getSectRelation(pObj.sectId, eSect.id) !== '血仇') {
          setSectRelation(pObj.sectId, eSect.id, '血仇');
          affixNotes.push(`🔥 <b>【闯阵结仇】</b>【${eSect.name}】门人强闯我宗领地遭击退，两宗正式结为【血仇】！`);
        }
      }
    }

    const attribution = {
      atkBD, defBD,
      atkRoll: atkRoll.toFixed(2), defRoll: defRoll.toFixed(2),
      atkCritRate, defCritRate,
      atkCritMult: atkTrump ? atkCritMultVal : 1.0,
      defCritMult: defTrump ? defCritMultVal : 1.0,
      atkTrump, defTrump,
      atkTempMult, defTempMult,
      atkBase, defBase, atkFinal, defFinal,
      atkCompanions: atkComp.activeCompanions.map(c => ({ id: c.npc.id, name: c.npc.name, contrib: c.contrib })),
      defCompanions: defComp.activeCompanions.map(c => ({ id: c.npc.id, name: c.npc.name, contrib: c.contrib })),
      callHelpList: callHelpList.map(h => ({ id: h.npc.id, name: h.npc.name, contrib: h.contrib })),
      rescueAlly: rescueAllyInfo,
      homeDefenseDetail,
      jointDefenseOverride: options && options.jointDefenseOverride ? {
        count: options.jointDefenseOverride.count,
        jointPower: options.jointDefenseOverride.jointPower,
        arrayMult: options.jointDefenseOverride.arrayMult,
        ignoreRealmSuppression: effectiveIgnoreSuppression
      } : null,
      suppressionNote,
      substituteNote,
      preBattleEstimate: preBattleEstimate ? { verdictText: preBattleEstimate.verdictText, estPower: preBattleEstimate.estPower || null, realPower: enemyEntity ? calcCombatPower(enemyEntity) : 0 } : null,
      affixNotes: [...affixNotes]
    };

    if (attacker.isPlayer || defender.isPlayer) addCombatInsight(isLethal ? 12 : 6);
    if (outcomeType === 'player_dead' && !state.player.alive || (outcomeType === 'player_dead' && (attacker.isPlayer || defender.isPlayer))) {
      const enemy = attacker.isPlayer ? defender : attacker;
      const eSect = enemy && enemy.sectId ? getSect(enemy.sectId) : null;
      const pIsAtk = attacker.isPlayer;
      recordDeathReport({
        killerName: enemy ? enemy.name : '强敌',
        killerRealmText: enemy ? GameUtils.formatRealm(enemy.realmIndex, enemy.subStage) : '未知',
        killerSectName: eSect ? eSect.name : '散修',
        enemyBasePower: pIsAtk ? defBase : atkBase,
        enemyFinalPower: pIsAtk ? defFinal : atkFinal,
        playerBasePower: pIsAtk ? atkBase : defBase,
        playerFinalPower: pIsAtk ? atkFinal : defFinal,
        hadBacklash: Boolean(state.player.fabao && isFabaoBacklash(state.player, state.player.fabao)),
        enemyTrump: pIsAtk ? defTrump : atkTrump,
        playerTrump: pIsAtk ? atkTrump : defTrump,
        battleAttribution: attribution,
        reason: state.player.deathReason || summary
      });
    }
    hooks.onBattleEnd.forEach(fn => fn({ attacker, defender, winner, outcomeType, isLethal }));
    return {
      atkBase, defBase, atkRoll: atkRoll.toFixed(2), defRoll: defRoll.toFixed(2),
      atkTrump, defTrump, atkCritMult: atkTrump ? atkCritMultVal : 1.0, defCritMult: defTrump ? defCritMultVal : 1.0,
      atkFinal, defFinal, winner, loser, outcomeType, summary, affixNotes, callHelpList, attribution
    };
  }

  function handleSaintChildKilled(victim, killer, victimSectId) {
    if (!victimSectId) return '';
    const sectA = getSect(victimSectId);
    if (!sectA || !sectA.alive || sectA.saintChildId !== victim.id) return '';
    sectA.saintChildId = null;
    sectA.saintCooldown = 50;

    if (!killer) return '';
    const killerSect = killer.sectId ? getSect(killer.sectId) : null;
    if (!killerSect || !killerSect.alive || killerSect.id === sectA.id) {
      const msg = `【圣子陨落】${sectA.name}当代圣子「${victim.name}」惨遭${killer.name}毒手，宗门五十年内难再立新圣子！`;
      addLog(state.year, 'sect', msg);
      addChronicle(sectA.regionId, msg);
      return msg;
    }

    const powA = getSectConventionalPower(sectA.id);
    const powB = getSectConventionalPower(killerSect.id);
    const leaderA = getSectMembers(sectA.id, true).find(m => m.role === '掌门' && !m.isSecludedAncestor);
    const leaderB = getSectMembers(killerSect.id, true).find(m => m.role === '掌门' && !m.isSecludedAncestor);

    if (powA < powB * 0.65) {
      setSectRelation(sectA.id, killerSect.id, '血仇');
      if (killer.isPlayer) {
        state.player.bounty = (state.player.bounty || 0) + 60;
        sectA.affinity = -100; sectA.blacklisted = true;
      }
      const msg = `【忍辱悬赏】${sectA.name}圣子「${victim.name}」被${killerSect.name}的${killer.name}斩杀！然${sectA.name}势弱于敌，只能忍气吞声转暗中悬赏刺杀！`;
      addLog(state.year, 'sect', msg);
      addChronicle(sectA.regionId, msg);
      return msg;
    }

    // A 宗不弱于 B 宗：A 宗发【交人通牒】
    const aProtective = !leaderA || leaderA.morality < -20 || leaderA.morality > 60 || (leaderA.loyalty || 50) >= 60;
    const isKillerProtected = killerSect.saintChildId === killer.id || killer.role === '长老' || killer.role === '太上长老' || killer.role === '掌门' || (killer.loyalty || 50) >= 60;
    if (aProtective && leaderB && leaderB.morality < -20 && !isKillerProtected) {
      // B 宗掌门冷血自私且凶手仅为普通成员 -> 交人平事
      if (killer.isPlayer) {
        state.player.sectId = null; state.player.role = '散修';
        state.player.bounty = (state.player.bounty || 0) + 45;
        killerSect.affinity = GameUtils.clamp(killerSect.affinity - 40, -100, 100);
        addBiography(state.player, `因斩杀${sectA.name}圣子遭通牒，${killerSect.name}掌门${leaderB.name}将你逐出交差！`, true);
      } else {
        state.npcs = state.npcs.filter(n => n.id !== killer.id);
        killer.sectId = null; killer.role = '散修'; killer.loyalty = 0;
        killer.formerSectTitle = `原${killerSect.name}门人（因杀圣子被逐交差）`;
        const rr = getRandomRogueLocation(killerSect.regionId);
        killer.regionId = rr.regionId; killer.tileIndex = rr.tileIndex;
        state.rogueNpcs.push(killer);
      }
      sectA.affinity = GameUtils.clamp(sectA.affinity - 50, -100, 100);
      const msg = `【交人通牒】${sectA.name}因圣子「${victim.name}」被杀问罪！${killerSect.name}掌门${leaderB.name}权衡之下将凶手「${killer.name}」逐出山门以息兵戈！`;
      addLog(state.year, 'sect', msg);
      addChronicle(sectA.regionId, msg);
      return msg;
    }

    // 否则开启【不死不休灭门战】
    sectA.annihilationWarWith = killerSect.id;
    killerSect.annihilationWarWith = sectA.id;
    setSectRelation(sectA.id, killerSect.id, '血仇');
    const msg = `【圣子血仇 · 灭门大战开启】${sectA.name}圣子「${victim.name}」死于${killerSect.name}的${killer.name}之手！${killerSect.name}拒不交人，两宗立刻进入【不死不休灭门战】！`;
    addLog(state.year, 'danger', msg);
    addChronicle(sectA.regionId, msg);
    return msg;
  }

  function handleNpcKilledByPlayer(npc, options = {}) {
    state.player.kills += 1;
    const npcWallet = Math.max(0, npc.spiritStones || 0);
    const lootCap = Math.round(250 * GameConfig.REALMS[npc.realmIndex].priceMult);
    const lootStones = Math.min(Math.round(npcWallet * 0.25), lootCap);
    state.player.spiritStones += lootStones;

    const bountyContracts = state.player.activeBounties || [];
    const bIdx = bountyContracts.findIndex(b => (typeof b === 'string' ? b : b && b.npcId) === npc.id);
    const isActiveBountyTarget = bIdx >= 0 && (npc.bounty || 0) > 0;

    const npcSectId = npc.sectId;
    const pSectId = state.player.sectId;
    const wasBloodFeud = Boolean(pSectId && npcSectId && pSectId !== npcSectId && (getSectRelation(pSectId, npcSectId) === '血仇' || (getSect(pSectId) && getSect(pSectId).annihilationWarWith === npcSectId)));
    const isNemesisOrRival = Boolean(
      (npc.relations && npc.relations.enemyIds && npc.relations.enemyIds.includes('player')) ||
      (state.player.relations && state.player.relations.enemyIds && state.player.relations.enemyIds.includes(npc.id)) ||
      state.player.fatedRivalId === npc.id
    );
    const isJustifiedKill = Boolean(isActiveBountyTarget || wasBloodFeud || isNemesisOrRival || options.isSelfDefense || options.isDraftBattle || (npc.bounty || 0) > 0);

    if (!isJustifiedKill) {
      state.player.morality = GameUtils.clamp(state.player.morality - 12, -100, 100);
      // 仅无故劫杀无辜散修或非血仇目标才累计天机血榜悬赏值
      if (!npc.sectId) {
        state.player.bounty = (state.player.bounty || 0) + 35;
      }
    }
    // 斩杀同阶及以上强敌累计杀伐煞威
    if (npc.realmIndex >= state.player.realmIndex) {
      const detGain = (npc.realmIndex > state.player.realmIndex ? 8 : 4) + (npc.role === '掌门' || npc.role === '太上长老' ? 6 : 0);
      state.player.deterrence = GameUtils.clamp((state.player.deterrence || 0) + detGain, 0, 100);
    }

    const lootedItems = [];
    if (npc.gongfa) { addToPlayerBag(npc.gongfa); lootedItems.push(npc.gongfa); }
    if (npc.fabao) { addToPlayerBag(npc.fabao); lootedItems.push(npc.fabao); }

    let daoMarkNote = '';
    const daoProb = npc.realmIndex >= 6 ? 1.0 : (npc.realmIndex === 5 ? 0.40 : (npc.realmIndex === 4 ? 0.20 : 0));
    if (daoProb > 0 && Math.random() < daoProb) {
      state.player.daoMarks = (state.player.daoMarks || 0) + 1;
      daoMarkNote = `、剥离<b>【天地法则道韵】×1</b>（现存 ${state.player.daoMarks} 枚）`;
    }

    let bountyRewardNote = '';
    if (isActiveBountyTarget) {
      const rewardStones = Math.round(npc.bounty * 2.5 * GameConfig.REALMS[npc.realmIndex].priceMult);
      state.player.spiritStones += rewardStones;
      addCombatInsight(10);
      state.player.morality = GameUtils.clamp(state.player.morality + 10, -100, 100);
      state.player.bountiesCompleted = (state.player.bountiesCompleted || 0) + 1;
      bountyContracts.splice(bIdx, 1);
      bountyRewardNote = `<b>【天机血榜领赏】</b>诛灭悬赏恶修「${npc.name}」，天机阁拨付赏金 <b>+${rewardStones} 灵石</b>、实战感悟 +10、正道声望 +10！`;
      addLog(state.year, 'player', `【血榜领赏】${state.player.name}完成天机血榜通缉令，斩杀${npc.name}获赏 ${rewardStones} 灵石！`);
    }

    const sectId = npc.sectId, npcRole = npc.role;
    const saintNote = handleSaintChildKilled(npc, state.player, sectId);
    addBiography(state.player, `于${getRegionConfig(npc.regionId).name}格杀${npc.name}（${GameUtils.formatRealm(npc.realmIndex, npc.subStage)}）。`, npc.realmIndex >= 2);
    applyKarmaOnKill(npc, state.player);
    cleanupDeadEntityRefs(npc.id);

    state.npcs = state.npcs.filter(n => n.id !== npc.id);
    state.rogueNpcs = state.rogueNpcs.filter(n => n.id !== npc.id);
    rebuildSpatialIndex();

    let extraMsg = `摸尸得 ${lootStones} 灵石`;
    if (lootedItems.length > 0) extraMsg += `、${lootedItems.map(i => `${i.gradeName}${i.name}`).join('、')}`;
    if (daoMarkNote) extraMsg += daoMarkNote;
    extraMsg += '。';
    if (bountyRewardNote) extraMsg += `<br>${bountyRewardNote}`;

    if (sectId) {
      const sect = getSect(sectId);
      const wasBloodFeud = Boolean(state.player.sectId && state.player.sectId !== sectId && getSectRelation(state.player.sectId, sectId) === '血仇');
      let penalty = -40;
      if (npcRole === '长老') penalty = -80;
      else if (npcRole === '太上长老' || npcRole === '掌门' || npcRole === '太上老祖') penalty = -100;
      sect.affinity = GameUtils.clamp(sect.affinity + penalty, -100, 100);
      if (sect.affinity < -30) sect.blacklisted = true;

      if (wasBloodFeud) {
        const pSectForContrib = state.player.sectId ? getSect(state.player.sectId) : null;
        const tScale = pSectForContrib ? (pSectForContrib.tier === 1 ? 0.25 : (pSectForContrib.tier === 2 ? 0.6 : 1.0)) : 0.25;
        const rawContrib = (npcRole === '太上长老' || npcRole === '掌门' || npcRole === '太上老祖') ? 180 : (npcRole === '长老' ? 80 : 30);
        const killContrib = Math.max(5, Math.round(rawContrib * tScale));
        state.player.sectContribution = (state.player.sectContribution || 0) + killContrib;
        extraMsg += ` 替宗门剪除强敌，获战功贡献 <b>+${killContrib}</b>！`;
      }

      if (state.player.sectId === sectId) {
        state.player.sectId = null; state.player.role = '散修';
        extraMsg += ` 你残杀同门，被${sect.name}逐出宗门！`;
        addBiography(state.player, `残杀同门被${sect.name}逐出山门。`, true);
        addLog(state.year, 'sect', `【逐出宗门】${state.player.name}残害${sect.name}${npcRole}${npc.name}，被逐出山门！`);
      } else if (npcRole === '长老' || npcRole === '太上长老' || npcRole === '掌门' || npcRole === '太上老祖') {
        const pSect = state.player.sectId ? getSect(state.player.sectId) : null;
        if (pSect && pSect.alive) {
          if (npcRole === '掌门' || npcRole === '太上老祖' || npcRole === '太上长老') {
            sect.annihilationWarWith = pSect.id;
            pSect.annihilationWarWith = sect.id;
            setSectRelation(sect.id, pSect.id, '血仇');
            const msgWar = `【弑主血仇 · 灭门战起】${pSect.name}的${state.player.name}强杀${sect.name}${npcRole}「${npc.name}」，${sect.name}倾宗复仇，两宗进入不死不休灭门大战！`;
            addLog(state.year, 'danger', msgWar);
            addChronicle(sect.regionId, msgWar);
            extraMsg += ` <b>斩杀敌宗${npcRole}已触发两宗灭门大战！</b>`;
            if (sect.regionId === pSect.regionId) {
              launchExpedition({ sectId: sect.id, targetSectId: pSect.id, regionId: sect.regionId, targetTile: pSect.homeTileIndex, mission: 'attack', isAnnihilation: true });
            }
          } else {
            // 斩杀敌宗长老：问罪交人或开启血仇宗门战
            const leaderB = getSectMembers(pSect.id, true).find(m => m.role === '掌门' && !m.isSecludedAncestor);
            if (state.player.role === '弟子' && leaderB && !leaderB.isPlayer && leaderB.morality < -15) {
              state.player.sectId = null; state.player.role = '散修';
              state.player.bounty = (state.player.bounty || 0) + 40;
              pSect.affinity = GameUtils.clamp(pSect.affinity - 35, -100, 100);
              extraMsg += ` ${sect.name}问罪通牒降至，${pSect.name}掌门权衡之下将你逐出交差！`;
              addLog(state.year, 'sect', `【问罪交人】${sect.name}长老「${npc.name}」遇害，${pSect.name}掌门${leaderB.name}将${state.player.name}逐出息事！`);
            } else {
              setSectRelation(sect.id, pSect.id, '血仇');
              extraMsg += ` ${sect.name}与${pSect.name}直接转为【血仇】并调兵开战！`;
              addLog(state.year, 'sect', `【斩杀长老 · 血仇开战】${pSect.name}${state.player.name}斩杀${sect.name}长老「${npc.name}」，两宗彻底决裂开战！`);
              if (sect.regionId === pSect.regionId) {
                launchExpedition({ sectId: sect.id, targetSectId: pSect.id, regionId: sect.regionId, targetTile: pSect.homeTileIndex, mission: 'attack' });
              }
            }
          }
        }
      }
      extraMsg += ` ${sect.name}好感度 ${penalty}（当前 ${sect.affinity}）${sect.blacklisted ? '，已列入追杀黑名单！' : '。'}`;
    }
    if (saintNote) extraMsg += `<br><b style="color:var(--crimson-text);">${saintNote}</b>`;

    addLog(state.year, 'player', `【杀人夺宝】${state.player.name}斩杀了${npc.name}（${GameUtils.formatRealm(npc.realmIndex, npc.subStage)}），${extraMsg}`);
    return { lootStones, lootedItems, extraMsg };
  }

  function computeJointDefenseAtTile(regionId, tileIndex, ownerSectId, invaderRealmIndex, invaderObj = null) {
    const tile = getTile(regionId, tileIndex);
    const ownerSect = ownerSectId ? getSect(ownerSectId) : null;
    if (!tile || !ownerSect || !ownerSect.alive) {
      return { count: 0, jointPower: 0, arrayMult: 1.0, defenders: [], leadDefender: null };
    }
    const arrayMult = getTileArrayMultiplier(tile, ownerSect);
    const seenIds = new Set();
    const defenders = [];
    const localPool = getNpcsAtLocation(regionId, tileIndex);
    for (const n of localPool) {
      if (!n || seenIds.has(n.id) || n.isSecludedAncestor) continue;
      if (n.status === '闭关中' || n.status === '闭死关' || n.status === '秘境中' || (n.injuredYears || 0) > 0) continue;
      const isFriendlyDef = n.sectId === ownerSect.id || (n.sectId && (isVassalOrSuzerain(ownerSect.id, n.sectId) || getSectRelation(ownerSect.id, n.sectId) === '同盟'));
      if (isFriendlyDef) {
        seenIds.add(n.id);
        defenders.push(n);
      }
    }
    // 加上已物理抵达此格的友方协防军团成员（严格去重）
    for (const exp of getExpeditionsAt(regionId, tileIndex)) {
      const expSect = getSect(exp.sectId);
      if (!expSect || !expSect.alive) continue;
      const isAllyExp = exp.sectId === ownerSect.id || isVassalOrSuzerain(ownerSect.id, exp.sectId) || getSectRelation(ownerSect.id, exp.sectId) === '同盟';
      if (!isAllyExp) continue;
      for (const id of [exp.leaderId, ...(exp.memberIds || [])].filter(Boolean)) {
        if (seenIds.has(id)) continue;
        const m = getNpcById(id);
        if (m && !m.isSecludedAncestor && m.status !== '闭关中' && m.status !== '秘境中' && (m.injuredYears || 0) === 0) {
          seenIds.add(id);
          defenders.push(m);
        }
      }
    }

    defenders.sort((a, b) => calcCombatPower(b) - calcCombatPower(a));
    const realmWeight = (dR) => {
      if (dR <= 0) return 1.0;
      if (dR === 1) return 0.85;
      if (dR === 2) return 0.35;
      return 0.06;
    };
    let rawSum = 0;
    for (let i = 0; i < defenders.length; i++) {
      const df = defenders[i];
      const pi = calcCombatPower(df);
      const dR = invaderRealmIndex - df.realmIndex;
      rawSum += realmWeight(dR) * pi * Math.pow(0.90, i);
    }
    const jointPower = Math.max(0, Math.round(arrayMult * rawSum));
    return { count: defenders.length, jointPower, arrayMult, defenders, leadDefender: defenders[0] || null };
  }

  function resolveAiSurrenderChoice(sectId, npcId, mode) {
    const p = state.player;
    const sect = getSect(sectId);
    if (!p.alive || !sect || !sect.alive) return { ok: false, msg: '势力已不存在。' };
    if (mode === 'slaughter') {
      p.morality = GameUtils.clamp((p.morality || 0) - 35, -100, 100);
      for (const rs of state.sects) {
        if (rs.alive && rs.regionId === sect.regionId && rs.style === 'righteous' && rs.id !== p.sectId) {
          rs.affinity = GameUtils.clamp((rs.affinity || 0) - GameUtils.randInt(25, 40), -100, 100);
        }
      }
      addLog(state.year, 'danger', `【拒降强屠】${p.name}冷血拒绝「${sect.name}」叩首请降强行攻杀，善恶值 -35，同洲正道诸宗好感暴跌！`);
      return playerEngageNpc(npcId, true, true);
    }
    if (mode === 'extort') {
      const loot = Math.floor((sect.treasury || 0) * 0.50);
      sect.treasury = Math.max(0, (sect.treasury || 0) - loot);
      p.spiritStones += loot;
      sect.affinity = GameUtils.clamp((sect.affinity || 0) - 25, -100, 100);
      addLog(state.year, 'player', `【威压勒索】${sect.name}叩首交出半数国库（${GameUtils.formatNumber(loot)} 灵石）换取${p.name}暂退山门！`);
      saveToStorage();
      return { ok: true, surrendered: true, msg: `【${sect.name}】掌门战战兢兢奉上 <b>${GameUtils.formatNumber(loot)} 灵石</b>（半数国库底蕴）买命，你挥袖收赃离去！` };
    }
    if (mode === 'vassal') {
      const pSect = p.sectId ? getSect(p.sectId) : null;
      const usePersonalSuzerain = p.realmIndex >= 6 || !pSect || p.role !== '掌门';
      sect.suzerainId = usePersonalSuzerain ? 'player' : pSect.id;
      sect.annihilationWarWith = null;
      if (pSect && !usePersonalSuzerain) {
        if (pSect.annihilationWarWith === sect.id) pSect.annihilationWarWith = null;
        setSectRelation(pSect.id, sect.id, '同盟');
      }
      sect.affinity = Math.max(sect.affinity || 0, 20);
      p.deterrence = GameUtils.clamp((p.deterrence || 0) + 12, 0, 100);
      const suzLabel = usePersonalSuzerain ? `散修至尊【${p.name}】私人供奉势力` : `【${pSect.name}】附庸`;
      addLog(state.year, 'player', `【叩首归附】${sect.name}慑于${p.name}赫赫神威，递表纳贡成为${suzLabel}（年贡 25% 净产）！`);
      addChronicle(sect.regionId, `【势压山门】${sect.name}在${p.name}个人武力威压下叩首归附，年贡 25% 净产！`);
      saveToStorage();
      return { ok: true, surrendered: true, msg: `【${sect.name}】全体高层叩首归附，正式成为你的${suzLabel}，今后每年直接上贡 25% 宗门净产！` };
    }
    return { ok: false, msg: '未知抉择。' };
  }

  function playerEngageNpc(npcId, isLethal, forceAssault = false) {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    let npc = getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标修士已不在人世。' };
    if (!isSameLocation(p, npc)) return { ok: false, msg: `需先前往目标所在地块（${getRegionConfig(npc.regionId).name}·${getTile(npc.regionId, npc.tileIndex).name}）！` };

    let guardianIntercept = null;
    let jointDefenseInfo = null;
    const currentTile = getTile(p.regionId, p.tileIndex);

    if (isLethal && currentTile && currentTile.owner && currentTile.owner !== p.sectId &&
        (npc.sectId === currentTile.owner || isVassalOrSuzerain(currentTile.owner, npc.sectId) || getSectRelation(currentTile.owner, npc.sectId) === '同盟')) {
      const targetSect = getSect(currentTile.owner);
      if (targetSect && targetSect.alive) {
        const jd = computeJointDefenseAtTile(p.regionId, p.tileIndex, targetSect.id, p.realmIndex, p);
        const pComp = getCompanionCombatSummary(p);
        const pTotalPow = calcCombatPower(p) + pComp.bonus;
        // 威压请降检查（山门且战力比 >= 1.8，非灭门血仇，非闭死关死士）
        const isBloodAnnih = Boolean(p.sectId && (targetSect.annihilationWarWith === p.sectId));
        if (!forceAssault && currentTile.type === 'sect' && !isBloodAnnih && jd.jointPower > 0 && pTotalPow >= jd.jointPower * 1.80) {
          const leader = getSectMembers(targetSect.id, false).find(m => m.role === '掌门' && !m.isSecludedAncestor);
          if (!leader || (leader.loyalty || 50) < 92) {
            return {
              ok: true,
              surrenderOffer: {
                sect: targetSect,
                npcId,
                playerPow: pTotalPow,
                jointPower: jd.jointPower,
                defenderCount: jd.count,
                canPersonalVassal: p.realmIndex >= 6 || !p.sectId || p.role !== '掌门'
              }
            };
          }
        }
        // 大阵反单刷合击战阵
        if (jd.count >= 2 && jd.jointPower > calcCombatPower(npc)) {
          jointDefenseInfo = jd;
          if (jd.leadDefender && jd.leadDefender.id !== npc.id) {
            guardianIntercept = { originalTarget: npc, guardian: jd.leadDefender };
            npc = jd.leadDefender;
          }
          addLog(state.year, 'player', `【护宗合击】${p.name}强闯${targetSect.name}领地【${currentTile.name}】，${jd.count} 名守军依托大阵合击迎敌（合击战力 ${GameUtils.formatNumber(jd.jointPower)}）！`);
        } else if (currentTile.type === 'sect' && targetSect.tier === 3 && p.realmIndex >= 6) {
          const anc = getNpcsAtLocation(p.regionId, p.tileIndex).find(n => n.sectId === targetSect.id && n.isSecludedAncestor);
          if (anc) {
            anc.status = '正常';
            guardianIntercept = { originalTarget: npc, guardian: anc };
            npc = anc;
            addChronicle(p.regionId, `【老祖苏醒】${targetSect.name}太上老祖「${anc.name}」因外敌叩山门而出关迎战！`);
          }
        }
      }
    }

    p.unlockedIntel[npc.id] = true;
    const duelOpts = {};
    if (jointDefenseInfo && jointDefenseInfo.count >= 3 && isCombatTileArray(currentTile) && jointDefenseInfo.arrayMult > 1.0) {
      duelOpts.ignoreRealmSuppression = true;
      duelOpts.jointDefenseOverride = {
        count: jointDefenseInfo.count,
        jointPower: jointDefenseInfo.jointPower,
        arrayMult: jointDefenseInfo.arrayMult,
        leadDefender: jointDefenseInfo.leadDefender
      };
    } else if (jointDefenseInfo && jointDefenseInfo.jointPower > calcCombatPower(npc)) {
      duelOpts.jointDefenseOverride = {
        count: jointDefenseInfo.count,
        jointPower: jointDefenseInfo.jointPower,
        arrayMult: jointDefenseInfo.arrayMult,
        leadDefender: jointDefenseInfo.leadDefender
      };
    }

    const res = resolveDuel(p, npc, isLethal, duelOpts);
    res.targetNpc = npc; res.guardianIntercept = guardianIntercept;

    // 防无伤单刷：强闯大阵合击即使险胜，若 P_合击 >= 0.45 * P_入侵者 必挂 2~4 年重伤
    if (isLethal && jointDefenseInfo && res.winner && res.winner.id === 'player' && jointDefenseInfo.jointPower >= res.atkBase * 0.45) {
      const hardWound = GameUtils.randInt(2, 4);
      applyInjury(p, hardWound);
      res.affixNotes = res.affixNotes || [];
      res.affixNotes.push(`⚔️ 【强闯大阵反震】虽力破 ${jointDefenseInfo.count} 名守军合击，然真元耗损严重，战后重伤 ${hardWound} 年！`);
    }

    if (res.outcomeType === 'killed' && res.winner.id === 'player') {
      const lootInfo = handleNpcKilledByPlayer(npc);
      res.lootInfo = lootInfo; res.aftermath = lootInfo.extraMsg;
    } else if (npc.diedFromBacklash) {
      const lootInfo = handleNpcKilledByPlayer(npc);
      res.outcomeType = 'killed';
      res.lootInfo = lootInfo; res.aftermath = `对方强催仙宝灵力抽干暴毙！${lootInfo.extraMsg}`;
    } else if (res.outcomeType === 'npc_substitute_escape') {
      if (!npc.relations.enemyIds.includes('player')) npc.relations.enemyIds.push('player');
      p.npcBonds[npc.id] = -100;
      addBiography(npc, `险被${p.name}斩杀，损毁替身符逃生并结下死仇。`, true);
      if (npc.sectId) {
        const sect = getSect(npc.sectId);
        sect.affinity = -100; sect.blacklisted = true;
        res.aftermath = `${npc.name}逃走告发，${sect.name}好感度直降 -100！`;
      } else res.aftermath = `${npc.name}损毁替身符逃遁，与你结下死仇！`;
      addLog(state.year, 'player', `【替身逃脱】${p.name}险些斩杀${npc.name}，却被其替身符逃走！`);
    } else if (res.outcomeType === 'npc_escape') {
      if (!npc.relations.enemyIds.includes('player')) npc.relations.enemyIds.push('player');
      p.npcBonds[npc.id] = -100;
      res.aftermath = `${npc.name}借助遁速法宝逃遁养伤，已视你为死敌。`;
      if (npc.sectId) {
        const sect = getSect(npc.sectId);
        sect.affinity = GameUtils.clamp(sect.affinity - 35, -100, 100);
        if (sect.affinity < -30) sect.blacklisted = true;
      }
    } else if (res.outcomeType === 'player_dead') {
      p.alive = false;
      p.deathReason = p.deathReason || (guardianIntercept ? `强闯${currentTile.name}山门行凶，被护山强者${npc.name}格杀` : `与${npc.name}生死决斗不敌战死`);
      if (state.lastDeathReport) state.lastDeathReport.reason = p.deathReason;
      inscribeHallOfFame(p);
      addLog(state.year, 'danger', `【一代陨落】${p.name}身死道消：${p.deathReason}。`);
    } else if (res.outcomeType === 'player_substitute_escape' || res.outcomeType === 'player_escape') {
      res.aftermath = `你九死一生逃回一命，当前重伤 ${p.injuredYears} 年。`;
    } else if (res.outcomeType === 'suppressed_escape') {
      addLog(state.year, 'player', `【重伤惨逃】${res.summary}`);
    } else if (!isLethal) {
      addLog(state.year, 'player', `【以武会友】${res.summary}`);
    }

    p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));
    saveToStorage();
    return { ok: true, res };
  }

  function challengeSaintChild() {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!p.sectId) return { ok: false, msg: '你尚无所属宗门。' };
    if (p.role !== '弟子') return { ok: false, msg: `你已贵为本宗${p.role}，圣子之位仅限弟子角逐！` };
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门已不存在。' };
    if (!sect.saintChildId) return { ok: false, msg: (sect.saintCooldown || 0) > 0 ? `宗门圣子虚位以待（冷却尚余 ${sect.saintCooldown} 年）。` : '当前尚无现任圣子可挑战。' };
    if (sect.saintChildId === 'player') return { ok: false, msg: '你已是本宗当代圣子！' };
    const saintNpc = getNpcById(sect.saintChildId);
    if (!saintNpc) { sect.saintChildId = null; return { ok: false, msg: '现任圣子已离世。' }; }
    if (!isSameLocation(p, saintNpc) && (p.regionId !== sect.regionId || p.tileIndex !== sect.homeTileIndex)) {
      return { ok: false, msg: `需抵达本宗山门或【${saintNpc.name}】所在地块方可挑战圣子！` };
    }

    const battleRes = resolveDuel(p, saintNpc, false);
    addCombatInsight(10);
    if (!p.alive) {
      saveToStorage();
      return { ok: true, enemy: saintNpc, res: battleRes };
    }
    if (battleRes.winner && battleRes.winner.id === 'player') {
      sect.saintChildId = 'player';
      battleRes.aftermath = `技压群雄！你击败${saintNpc.name}，正式夺得【${sect.name}当代圣子】之位（享双倍分红与破境+10%加成）！`;
      addBiography(p, `于${sect.name}公开挑战击败${saintNpc.name}，夺得当代【圣子】尊位！`, true);
      addLog(state.year, 'player', `【夺得圣子】${p.name}击败同门${saintNpc.name}，加冕${sect.name}当代圣子！`);
    } else {
      battleRes.aftermath = `惜败于现任圣子${saintNpc.name}手下，再接再厉。`;
    }
    p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));
    saveToStorage();
    return { ok: true, enemy: saintNpc, res: battleRes };
  }

  // ================= 天机分楼 =================
  function getIntelCost(npc) { return GameConfig.REALMS[npc.realmIndex].intelCost; }
  function getSectIntelCost(sect) {
    if (!sect) return 0;
    return sect.tier === 3 ? 6000 : (sect.tier === 2 ? 1800 : 400);
  }
  function isPlayerAtTianji() { const t = getTile(state.player.regionId, state.player.tileIndex); return t && t.type === 'tianji'; }

  function buyIntel(npcId) {
    const p = state.player;
    const npc = getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标修士已不在人世。' };
    if (!isPlayerAtTianji()) return { ok: false, msg: '需先移动至任一大洲的【天机分楼】地块，方可购买情报！' };
    if (p.unlockedIntel[npc.id]) return { ok: false, msg: '该修士情报已解锁。' };
    const cost = getIntelCost(npc);
    if (p.spiritStones < cost) return { ok: false, msg: `灵石不足！需 ${cost} 灵石。` };
    p.spiritStones -= cost; p.unlockedIntel[npc.id] = true;
    addLog(state.year, 'player', `【天机问卜】花费 ${cost} 灵石购得「${npc.name}」详尽底细。`);
    return { ok: true, msg: `花费 ${cost} 灵石，已彻底揭开「${npc.name}」的信息迷雾！` };
  }

  function buySectIntel(sectId) {
    const p = state.player;
    const sect = getSect(sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门已不存在。' };
    if (!isPlayerAtTianji()) return { ok: false, msg: '需先移动至【天机分楼】购买宗门情报！' };
    if (sect.intelUnlocked) return { ok: false, msg: '该宗宏观数据已探明。' };
    const cost = getSectIntelCost(sect);
    if (p.spiritStones < cost) return { ok: false, msg: `灵石不足，购买该宗情报需 ${cost} 灵石。` };
    p.spiritStones -= cost; sect.intelUnlocked = true;
    addLog(state.year, 'player', `【天机探宗】花费 ${cost} 灵石购得【${sect.name}】宏观情报。`);
    return { ok: true, msg: `已揭开【${sect.name}】的底蕴、进攻性与战力情报！` };
  }

  // ================= 严苛三重入宗门槛 + 退宗 + 开宗立派 =================
  function getSectEntryCheck(sectId) {
    const p = state.player;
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
    const p = state.player;
    const sect = getSect(sectId);
    if (check.tribute > 0) p.spiritStones -= check.tribute;

    p.sectId = sect.id; p.role = '弟子'; p.loyalty = 80;
    rerankSect(sect.id, true);
    refreshSectTasks(true);
    addBiography(p, `经重重考核拜入${sect.name}，任「${p.role}」。`, true);
    addLog(state.year, 'sect', `【拜入仙门】${p.name}通过严苛筛选拜入${sect.name}${check.tribute > 0 ? `（献供奉 ${check.tribute} 灵石）` : ''}，获授「${p.role}」。`);
    saveToStorage();
    return { ok: true, msg: `恭喜！你已正式拜入【${sect.name}】，当前职位：${p.role}。` };
  }

  function leaveSect(isBetrayal, silent = false) {
    const p = state.player;
    if (!p.sectId) return { ok: false, msg: '你本就是散修。' };
    const sect = getSect(p.sectId);
    if (sect && sect.saintChildId === 'player') sect.saintChildId = null;
    if (p.expeditionId) {
      const exp = (state.expeditions || []).find(e => e.id === p.expeditionId);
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
      addBiography(p, `洗劫${sect.name}灵石并叛出山门，原宗贡献清零并遭追杀。`, true);
      if (!silent) addLog(state.year, 'player', `【叛出宗门】${p.name}洗劫${sect.name} ${stolen} 灵石后叛逃，原宗贡献清零！`);
      saveToStorage();
      return { ok: true, msg: `你叛出${sect.name}掠走 ${stolen} 灵石！原宗好感 -80，贡献度已清零，并遭追杀！` };
    } else {
      sect.affinity = GameUtils.clamp(sect.affinity - 20, -100, 100);
      if (sect.affinity < -30) sect.blacklisted = true;
      addBiography(p, `和平辞别${sect.name}，原宗贡献结清并重归散修之列。`);
      if (!silent) addLog(state.year, 'sect', `【和平退宗】${p.name}辞别${sect.name}，贡献度已清零，重归散修。`);
      saveToStorage();
      return { ok: true, msg: `你和平退出${sect.name}（该宗好感 -20，原宗贡献度已清零）。` };
    }
  }

  function canPlayerFoundSect() {
    const p = state.player;
    if (!p.alive || p.sectId) return { ok: false, reason: '需处于散修状态' };
    if (p.realmIndex < 3) return { ok: false, reason: '需达到【元婴期】及以上' };
    if (p.spiritStones < GameConfig.FOUND_SECT_COST) return { ok: false, reason: `需 ${GameUtils.formatNumber(GameConfig.FOUND_SECT_COST)} 灵石` };
    const tile = getTile(p.regionId, p.tileIndex);
    if (!tile || (tile.type !== 'wild' && tile.type !== 'vein') || tile.owner) return { ok: false, reason: '需位于无主荒野或无主灵脉格' };
    return { ok: true };
  }

  function foundPlayerSect(sectName, sectColor) {
    const check = canPlayerFoundSect();
    if (!check.ok) return { ok: false, msg: check.reason };
    const p = state.player;
    const cleanName = (sectName || '').trim().slice(0, 10);
    if (!cleanName) return { ok: false, msg: '请输入宗门名称。' };
    if (state.sects.some(s => s.name === cleanName && s.alive)) return { ok: false, msg: '九州已有同名宗门。' };

    p.spiritStones -= GameConfig.FOUND_SECT_COST;
    const rCfg = getRegionConfig(p.regionId);
    const tile = getTile(p.regionId, p.tileIndex);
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
    state.sects.push(newSect);
    p.sectId = newSect.id; p.role = '掌门'; p.loyalty = 100;

    for (let i = 0; i < 2; i++) {
      state.npcs.push(createNpc({ sectId: newSect.id, realmIndex: 0, subStage: 0, age: GameUtils.randInt(14, 18), role: '弟子', regionId: p.regionId, tileIndex: p.tileIndex }));
    }
    rebuildSpatialIndex();
    addBiography(p, `于${rCfg.name}开宗立派，创立【${cleanName}】并任掌门。`, true);
    addChronicle(p.regionId, `【开宗立派】${p.name}于${rCfg.name}创立【${cleanName}】，一方新势力崛起！`);
    addLog(state.year, 'sect', `【开宗立派】${p.name}耗资 ${GameUtils.formatNumber(GameConfig.FOUND_SECT_COST)} 灵石，创立【${cleanName}】！`);
    saveToStorage();
    return { ok: true, msg: `恭喜道友！你已在${rCfg.name}成功创立【${cleanName}】！` };
  }

  function expelSectDisciple(npcId) {
    const p = state.player;
    if (!p.sectId || p.role !== '掌门') return { ok: false, msg: '仅本宗掌门有权逐出弟子。' };
    const npc = state.npcs.find(n => n.id === npcId && n.sectId === p.sectId);
    if (!npc) return { ok: false, msg: '该修士并非本宗成员。' };
    if (npc.isSecludedAncestor) return { ok: false, msg: '太上老祖不可被逐出！' };

    const sect = getSect(p.sectId);
    if (sect.saintChildId === npc.id) sect.saintChildId = null;
    state.npcs = state.npcs.filter(n => n.id !== npc.id);
    npc.sectId = null; npc.role = '散修'; npc.loyalty = 0;
    npc.formerSectTitle = `原${sect.name}门人（被掌门逐出）`;
    const rr = getRandomRogueLocation(sect.regionId);
    npc.regionId = rr.regionId; npc.tileIndex = rr.tileIndex;
    state.rogueNpcs.push(npc);
    rebuildSpatialIndex();
    addBiography(npc, `被${sect.name}掌门${p.name}逐出山门，沦为散修。`, true);
    addLog(state.year, 'sect', `【清理门户】${sect.name}掌门${p.name}将${npc.name}逐出山门。`);
    return { ok: true, msg: `已将「${npc.name}」逐出${sect.name}！` };
  }

  function canPlayerExpeditionClaim(regionId, tileIndex) {
    const p = state.player;
    if (!p.sectId || p.role !== '掌门') return { ok: false, reason: '仅掌门可发动远征插旗' };
    const sect = getSect(p.sectId);
    if (!sect || regionId !== sect.regionId) return { ok: false, reason: '需同洲无主灵脉' };
    const tile = getTile(regionId, tileIndex);
    if (!tile || tile.type !== 'vein' || tile.owner || tile.fixedNeutral) return { ok: false, reason: '仅可向同洲无主灵脉远征插旗' };

    const owned = getSectOwnedTiles(sect.id).filter(o => o.regionId === regionId);
    const isAdj = owned.some(o => getNeighborIndices(o.tileIndex).includes(tileIndex));
    if (isAdj) return { ok: false, reason: '相邻地块可直接普通插旗' };

    const regTiles = getRegionTiles(regionId);
    const hasAdjUnowned = owned.some(o => getNeighborIndices(o.tileIndex).some(ni => regTiles[ni] && !regTiles[ni].fixedNeutral && !regTiles[ni].owner));
    const rCfg = getRegionConfig(regionId);
    const hubAdj = owned.some(o => {
      const nb = getNeighborIndices(o.tileIndex);
      return nb.includes(rCfg.market.idx) || nb.includes(rCfg.teleportIdx);
    });
    if (!hasAdjUnowned || hubAdj) return { ok: true };
    return { ok: false, reason: '需四面无相邻无主地，或先控制坊市/传送阵旁领地' };
  }

  function playerClaimAdjacentTile(regionId, tileIndex, isExpedition = false) {
    const p = state.player;
    if (!p.sectId || p.role !== '掌门') return { ok: false, msg: '仅宗门掌门可直接插旗占地。' };
    const sect = getSect(p.sectId);
    if (regionId !== sect.regionId) return { ok: false, msg: '仅可向同洲无主地块插旗！' };
    const tile = getTile(regionId, tileIndex);
    if (!tile || tile.fixedNeutral || tile.owner) return { ok: false, msg: '该地块不可占领或已有归属。' };
    const baseClaimCost = 150 * (sect.tier === 3 ? 20 : (sect.tier === 2 ? 5 : 1));
    let claimCost = baseClaimCost;

    if (isExpedition) {
      const expChk = canPlayerExpeditionClaim(regionId, tileIndex);
      if (!expChk.ok) return { ok: false, msg: expChk.reason };
      claimCost = baseClaimCost * 2;
    } else {
      const owned = getSectOwnedTiles(sect.id).filter(o => o.regionId === regionId);
      if (!owned.some(o => getNeighborIndices(o.tileIndex).includes(tileIndex))) return { ok: false, msg: '仅可占领相邻无主地块！' };
    }

    if (sect.treasury < claimCost) return { ok: false, msg: `宗门底蕴不足 ${claimCost} 灵石！` };
    sect.treasury -= claimCost; tile.owner = sect.id;
    const tScaleClaim = sect.tier === 1 ? 0.25 : (sect.tier === 2 ? 0.6 : 1.0);
    const claimContrib = Math.max(5, Math.round((tile.type === 'vein' ? 80 : 40) * tScaleClaim));
    p.sectContribution = (p.sectContribution || 0) + claimContrib;
    addLog(state.year, 'sect', `【${isExpedition ? '远征插旗' : '开疆拓土'}】${sect.name}掌门${p.name}耗 ${claimCost} 底蕴占领${getRegionConfig(regionId).name}·${tile.name}（获贡献 +${claimContrib}）！`);
    if (isExpedition) saveToStorage();
    return { ok: true, msg: `成功${isExpedition ? '远征插旗' : '插旗'}占领【${tile.name}】，宗门贡献 <b>+${claimContrib}</b>！` };
  }

  // ================= 格子化“粘格子”军团行军攻防战 (state.expeditions) =================
  function getExpeditionsAt(regionId, tileIndex) {
    if (!state || !Array.isArray(state.expeditions)) return [];
    return state.expeditions.filter(e => e.regionId === regionId && e.currentTile === tileIndex);
  }

  function getIdleSectLeaders(sectId) {
    const busyIds = new Set();
    for (const e of (state.expeditions || [])) {
      if (e.leaderId) busyIds.add(e.leaderId);
      for (const mId of (e.memberIds || [])) busyIds.add(mId);
    }
    return state.npcs.filter(n =>
      n.sectId === sectId && !n.isSecludedAncestor && n.status !== '秘境中' && n.status !== '闭关中' &&
      (n.injuredYears || 0) === 0 && !busyIds.has(n.id) && (n.role === '太上长老' || n.role === '长老' || n.role === '弟子')
    ).sort((a, b) => calcCombatPower(b) - calcCombatPower(a));
  }

  function getExpeditionMedianRealm(exp) {
    if (!exp) return 0;
    const realms = [];
    if (exp.hasPlayer && state.player && state.player.alive) realms.push(state.player.realmIndex || 0);
    if (exp.leaderId) {
      const ld = getNpcById(exp.leaderId);
      if (ld) realms.push(ld.realmIndex || 0);
    }
    for (const mId of (exp.memberIds || [])) {
      const m = getNpcById(mId);
      if (m) realms.push(m.realmIndex || 0);
    }
    if (realms.length === 0) return 0;
    realms.sort((a, b) => a - b);
    return realms[Math.floor(realms.length / 2)];
  }

  function getMarchStepsPerYearByRealm(realmIndex) {
    const r = GameUtils.clamp(realmIndex || 0, 0, 7);
    if (r <= 1) return 0.34;
    if (r === 2) return 0.5;
    if (r <= 4) return 1.0;
    if (r === 5) return 1.5;
    return 2.0;
  }

  function disbandExpeditionsBetween(sectAId, sectBId) {
    if (!state || !Array.isArray(state.expeditions) || !sectAId || !sectBId) return 0;
    const toRemove = state.expeditions.filter(e =>
      (e.sectId === sectAId && (e.targetSectId === sectBId || (getTile(e.regionId, e.targetTile) && getTile(e.regionId, e.targetTile).owner === sectBId))) ||
      (e.sectId === sectBId && (e.targetSectId === sectAId || (getTile(e.regionId, e.targetTile) && getTile(e.regionId, e.targetTile).owner === sectAId)))
    );
    for (const exp of toRemove) {
      disbandExpedition(exp);
    }
    if (toRemove.length > 0) rebuildSpatialIndex();
    return toRemove.length;
  }

  function getExpeditionPower(exp) {
    if (!exp) return 0;
    let sum = 0;
    if (exp.hasPlayer && state.player && state.player.alive) sum += calcCombatPower(state.player);
    if (exp.leaderId) {
      const ld = getNpcById(exp.leaderId);
      if (ld) sum += calcCombatPower(ld);
    }
    for (const mId of (exp.memberIds || [])) {
      const m = getNpcById(mId);
      if (m) sum += calcCombatPower(m);
    }
    return sum;
  }

  function disbandExpedition(exp) {
    if (!exp) return;
    const sect = getSect(exp.sectId);
    const homeReg = sect ? sect.regionId : exp.regionId;
    const homeTile = sect ? sect.homeTileIndex : exp.currentTile;
    const ids = [exp.leaderId, ...(exp.memberIds || [])].filter(Boolean);
    for (const id of ids) {
      const m = getNpcById(id);
      if (m && m.status !== '秘境中') {
        m.regionId = homeReg;
        m.tileIndex = homeTile;
      }
    }
    if (exp.hasPlayer && state.player && state.player.expeditionId === exp.id) {
      state.player.expeditionId = null;
    }
    state.expeditions = (state.expeditions || []).filter(e => e.id !== exp.id);
  }

  function syncExpeditionPositions(exp) {
    if (!exp) return;
    const ids = [exp.leaderId, ...(exp.memberIds || [])].filter(Boolean);
    for (const id of ids) {
      const m = getNpcById(id);
      if (m && m.status !== '秘境中') {
        m.regionId = exp.regionId;
        m.tileIndex = exp.currentTile;
      }
    }
    if (exp.hasPlayer && state.player && state.player.alive) {
      state.player.regionId = exp.regionId;
      state.player.tileIndex = exp.currentTile;
      state.player.expeditionId = exp.id;
      syncCompanionsToPlayer();
    }
  }

  function canUnitPassTile(movingSectId, regionId, tileIndex, targetTileIndex) {
    const tile = getTile(regionId, tileIndex);
    if (!tile) return false;
    if (tileIndex === targetTileIndex) return true;
    if (!tile.owner || tile.fixedNeutral) return true;
    if (tile.owner === movingSectId) return true;
    if (isVassalOrSuzerain(movingSectId, tile.owner)) return true;
    if (getSectRelation(movingSectId, tile.owner) === '同盟') return true;
    if (getMilitaryAccessExpiry(movingSectId, tile.owner) >= state.year) return true;
    return false;
  }

  function findWarPath(movingSectId, regionId, startTile, targetTile) {
    if (startTile === targetTile) return [];
    const queue = [[startTile]];
    const visited = new Set([startTile]);
    while (queue.length > 0) {
      const path = queue.shift();
      const cur = path[path.length - 1];
      for (const nb of getNeighborIndices(cur)) {
        if (visited.has(nb)) continue;
        if (!canUnitPassTile(movingSectId, regionId, nb, targetTile)) continue;
        const nextPath = [...path, nb];
        if (nb === targetTile) return nextPath.slice(1);
        visited.add(nb);
        queue.push(nextPath);
      }
    }
    return null;
  }

  function getBlockingSectsForTarget(movingSectId, regionId, targetTile) {
    const owned = getSectOwnedTiles(movingSectId).filter(o => o.regionId === regionId);
    if (owned.length === 0) return [];
    const queue = owned.map(o => o.tileIndex);
    const visited = new Set(queue);
    const blockers = new Set();
    while (queue.length > 0) {
      const cur = queue.shift();
      for (const nb of getNeighborIndices(cur)) {
        if (nb === targetTile || visited.has(nb)) continue;
        const tile = getTile(regionId, nb);
        if (!tile) continue;
        if (!canUnitPassTile(movingSectId, regionId, nb, targetTile)) {
          if (tile.owner && tile.owner !== movingSectId) {
            const bs = getSect(tile.owner);
            if (bs && bs.alive) blockers.add(bs.name);
          }
          continue;
        }
        visited.add(nb);
        queue.push(nb);
      }
    }
    return Array.from(blockers);
  }

  function findClosestReachableLaunchTile(movingSectId, regionId, targetTile) {
    const owned = getSectOwnedTiles(movingSectId).filter(o => o.regionId === regionId);
    let best = null;
    for (const o of owned) {
      const path = findWarPath(movingSectId, regionId, o.tileIndex, targetTile);
      if (path && (!best || path.length < best.path.length)) {
        best = { startTile: o.tileIndex, path };
      }
    }
    return best;
  }

  function getExpeditionCostBreakdown(sectId, regionId, mission = 'attack') {
    const sect = getSect(sectId);
    const targetRegCfg = getRegionConfig(regionId);
    if (!sect || !targetRegCfg) return { baseWarCost: 0, crossTpCost: 0, warCost: 0, isCrossRegion: false, hasBridgehead: true };
    const isCrossRegion = sect.regionId !== regionId;
    const hasBridgehead = !isCrossRegion || getSectOwnedTiles(sectId).some(o => o.regionId === regionId);
    const targetRegTier = targetRegCfg.regionTier || 1;
    const crossTpCost = (isCrossRegion && !hasBridgehead) ? (targetRegTier === 3 ? 150000 : 60000) : 0;
    const baseWarCost = 250 * (sect.tier === 3 ? 20 : (sect.tier === 2 ? 5 : 1));
    const warCost = mission === 'attack' ? (isCrossRegion ? (baseWarCost * 2 + crossTpCost) : baseWarCost) : 0;
    return { baseWarCost, crossTpCost, warCost, isCrossRegion, hasBridgehead };
  }

  function evaluateWarPlan(sectId, regionId, targetTileIndex, mission = 'attack') {
    const mySect = getSect(sectId);
    const tTile = getTile(regionId, targetTileIndex);
    if (!mySect || !mySect.alive || !tTile) return null;
    const defSect = tTile.owner ? getSect(tTile.owner) : null;

    const members = getSectMembers(sectId, false).filter(m => !m.isSecludedAncestor && m.status !== '秘境中' && m.status !== '闭关中');
    const advisors = members.filter(m => m.role === '太上长老' || m.role === '长老').sort((a, b) => b.realmIndex - a.realmIndex || calcCombatPower(b) - calcCombatPower(a));
    const advisor = advisors[0] || members.sort((a, b) => calcCombatPower(b) - calcCombatPower(a))[0] || state.player;
    const idleLeaders = getIdleSectLeaders(sectId);
    const recLeader = idleLeaders[0] || null;

    const isCrossRegion = mySect.regionId !== regionId;
    const hasBridgehead = !isCrossRegion || getSectOwnedTiles(sectId).some(o => o.regionId === regionId);
    let route = null;
    if (mission === 'defend') {
      const homePath = !isCrossRegion ? findWarPath(sectId, regionId, mySect.homeTileIndex, targetTileIndex) : null;
      route = homePath ? { startTile: mySect.homeTileIndex, path: homePath } : findClosestReachableLaunchTile(sectId, regionId, targetTileIndex);
    } else if (hasBridgehead) {
      route = findClosestReachableLaunchTile(sectId, regionId, targetTileIndex);
    } else {
      const rCfg = getRegionConfig(regionId);
      const tpIdx = rCfg ? rCfg.teleportIdx : 0;
      const path = findWarPath(sectId, regionId, tpIdx, targetTileIndex);
      route = path ? { startTile: tpIdx, path } : null;
    }
    const blockers = route ? [] : (hasBridgehead ? getBlockingSectsForTarget(sectId, regionId, targetTileIndex) : []);
    const medRealm = recLeader ? recLeader.realmIndex : (state.player ? state.player.realmIndex : 0);
    const stepsPerYear = getMarchStepsPerYearByRealm(medRealm);
    const etaYears = route ? Math.max(1, Math.ceil(route.path.length / Math.max(0.25, stepsPerYear))) : null;

    const costInfo = getExpeditionCostBreakdown(sectId, regionId, mission);
    const crossTpCost = costInfo.crossTpCost;

    const myFighters = getSectMembers(sectId, true).filter(m => !m.isSecludedAncestor && m.status !== '秘境中' && m.status !== '闭关中');
    const rawMyPow = idleLeaders.slice(0, 6).reduce((s, m) => s + calcCombatPower(m), 0) || getSectConventionalPower(sectId);
    const crossMult = !hasBridgehead ? 0.65 : (isCrossRegion ? 0.85 : 1.0);
    const myPow = mission === 'attack' ? Math.round(rawMyPow * crossMult) : rawMyPow;
    const warCost = costInfo.warCost;
    const myMaxRealm = myFighters.reduce((mx, m) => Math.max(mx, m.realmIndex), 0);
    const startTileObj = route ? getTile(regionId, route.startTile) : null;
    const startTileName = startTileObj
      ? (isCrossRegion && !hasBridgehead ? `${startTileObj.name}（跨洲传送大阵）` : startTileObj.name)
      : '无可达前线';
    const targetTileName = tTile.name;

    if (mission === 'defend') {
      const incomingThreats = (state.expeditions || []).filter(e =>
        e.regionId === regionId && e.mission === 'attack' && e.sectId !== sectId && e.targetTile === targetTileIndex
      );
      const estDefPow = incomingThreats.reduce((sum, e) => sum + getExpeditionPower(e), 0);
      const risks = incomingThreats.length > 0
        ? [`已有 ${incomingThreats.length} 支敌军正在逼近【${targetTileName}】，军团战力约 ${GameUtils.formatNumber(estDefPow)}`]
        : ['当前暂无敌军直扑该地，可预先遣军驻防警戒（2年后若无敌情自动回师）'];
      const rating = !route ? '道路受阻' : (estDefPow > myPow ? '敌众我寡' : '驰援协防');
      const advisorText = !route
        ? `通往本宗飞地【${targetTileName}】之驰援道路暂遭阻断，无法调兵！`
        : `我军可自【${startTileName}】火速驰援本宗【${targetTileName}】（约 ${etaYears} 年抵达防线），共护山门周全。`;
      return {
        mission: 'defend',
        advisorName: advisor ? advisor.name : '门中执事',
        advisorRole: advisor ? advisor.role : '长老',
        advisorRealm: advisor ? GameUtils.formatRealm(advisor.realmIndex, advisor.subStage) : '',
        blocked: !route, blockers, startTileName, targetTileName, intelUnlocked: true,
        etaYears, pathLen: route ? route.path.length : 0,
        myPow, estDefPow, fogWarning: '', risks, rating,
        recommendedLeaderId: recLeader ? recLeader.id : null,
        recommendedLeaderName: recLeader ? recLeader.name : null,
        advisorText
      };
    }

    let estDefPow = 0;
    let fogWarning = '';
    const risks = [];
    const intelUnlocked = Boolean(defSect && defSect.intelUnlocked);
    const hasCrossLeader = (recLeader && recLeader.realmIndex >= 4) || (state.player && state.player.sectId === sectId && state.player.realmIndex >= 4);
    const crossBlockedByTierOrLeader = isCrossRegion && (mySect.tier < 2 || !hasCrossLeader);

    if (defSect && defSect.alive) {
      if (crossBlockedByTierOrLeader) {
        risks.push(`跨洲天堑封锁：需宗门 ≥ 2 级且主将达【化神期】以上方可发起跨洲远征！`);
      } else if (isCrossRegion && !hasBridgehead) {
        risks.push(`跨洲界域入侵（未立桥头堡）：需耗 ${GameUtils.formatNumber(crossTpCost)} 跨洲传送大阵底蕴 + 双倍军费（共 ${GameUtils.formatNumber(warCost)} 灵石） + 每年 ${GameUtils.formatNumber(5000 * mySect.tier)} 异洲粮饷，且客场战力 ×0.65！`);
      } else if (isCrossRegion) {
        risks.push(`跨洲远征（已立桥头堡）：战力 ×0.85，每年扣除 ${GameUtils.formatNumber(5000 * mySect.tier)} 跨洲粮饷。`);
      }
      const localPhy = getLocalPhysicalDefenseBreakdown(regionId, targetTileIndex, defSect.id);
      const rawDefPow = localPhy.totalPower;
      if (!intelUnlocked) {
        const hash = ((state.year * 17 + defSect.id.length * 31) % 51) - 25;
        estDefPow = Math.round(rawDefPow * (1 + hash / 100));
        fogWarning = '未购天机情报，目标守军局部战力估算存在 ±25% 误差。';
      } else {
        estDefPow = rawDefPow;
      }
      const defMaxRealm = localPhy.defenders.reduce((mx, m) => Math.max(mx, m.realmIndex), 0);
      if (defMaxRealm - myMaxRealm >= 2) risks.push(`敌方该防区存在高出 2 阶以上的【${GameConfig.REALMS[defMaxRealm].name}期】镇压级大能！`);
      if (defSect.tier === 3 && getSectOwnedTiles(defSect.id).length <= 1) risks.push('此乃顶级圣地祖庭死地，恐惊动【太上老祖】破关而出！');
      const arrMult = getTileArrayMultiplier(tTile, defSect);
      if (arrMult > 1.0) risks.push(`目标享有法阵守御 ×${arrMult.toFixed(2)} 加持`);
      if (localPhy.arrivedAllies.length > 0) {
        risks.push(`敌宗防线已驻扎同盟/附庸协防军【${localPhy.arrivedAllies.join('、')}】`);
      }
    }

    let rating = '势均力敌';
    if (!route || crossBlockedByTierOrLeader) rating = crossBlockedByTierOrLeader ? '跨洲门槛不足' : '道路受阻';
    else if (defSect && (isVassalOrSuzerain(mySect.id, defSect.id) || getSectRelation(mySect.id, defSect.id) === '同盟')) rating = '同盟禁攻';
    else if (risks.some(r => r.includes('镇压级大能'))) rating = '凶多吉少';
    else if (myPow > estDefPow * 1.25) rating = '稳操胜券';
    else if (myPow < estDefPow * 0.85) rating = '凶多吉少';

    let advisorText = '';
    if (crossBlockedByTierOrLeader) {
      advisorText = `跨洲天堑凶险莫测！须晋升【一流大宗(Lv.2+)】且有【化神期】统帅挂帅方可跨洲远征。`;
    } else if (!route) {
      advisorText = blockers.length > 0
        ? `启禀同道，通往【${targetTileName}】之路径已被【${blockers.join('、')}】领地封锁！须先购买通行权或先拔除挡路敌宗前线。`
        : `【${targetTileName}】周围四面受敌宗外围格阻隔，我军无法越界偷袭，须先逐格平推拔除敌方外围领地！`;
    } else if (rating === '同盟禁攻') {
      advisorText = `【${defSect.name}】与本宗乃同盟或藩属宗主关系，须先解除同盟或宣布独立方可起兵相伐！`;
    } else if (rating === '稳操胜券') {
      advisorText = `我军可自【${startTileName}】挥师直指【${targetTileName}】（约 ${etaYears} 年抵达），敌方局部守御弱于我，此战大胜可期！`;
    } else if (rating === '势均力敌') {
      advisorText = `自【${startTileName}】出兵约 ${etaYears} 年抵敌阵，双方战力在伯仲之间，若能亲赴押阵或择良将挂帅，胜面颇大。`;
    } else {
      advisorText = `敌方局部守御及大阵严密或存在高阶大能坐镇，强攻恐折损惨重，望三思而后行。`;
    }

    return {
      mission: 'attack', isCrossRegion, hasBridgehead, warCost,
      advisorName: advisor ? advisor.name : '门中执事',
      advisorRole: advisor ? advisor.role : '长老',
      advisorRealm: advisor ? GameUtils.formatRealm(advisor.realmIndex, advisor.subStage) : '',
      blocked: !route || rating === '同盟禁攻' || crossBlockedByTierOrLeader, blockers, startTileName, targetTileName, intelUnlocked,
      etaYears, pathLen: route ? route.path.length : 0,
      myPow, estDefPow, fogWarning, risks, rating,
      recommendedLeaderId: recLeader ? recLeader.id : null,
      recommendedLeaderName: recLeader ? recLeader.name : null,
      advisorText
    };
  }

  function haveSharedTerritoryRegion(sectAId, sectBId) {
    if (!sectAId || !sectBId) return false;
    const regsA = new Set(getSectOwnedTiles(sectAId).map(o => o.regionId));
    return getSectOwnedTiles(sectBId).some(o => regsA.has(o.regionId));
  }

  function demandVassalSubmission(targetSectId) {
    const p = state.player;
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
      disbandExpeditionsBetween(mySect.id, tgt.id);
      addLog(state.year, 'sect', `【八方来朝】${tgt.name}慑于${mySect.name}赫赫神威，正式纳贡称臣成为附庸（年贡 25% 净产），在途军团已全数撤回！`);
      addChronicle(mySect.regionId, `【势压群雄】${tgt.name}向${mySect.name}递交降书，纳贡称臣！`);
      saveToStorage();
      return { ok: true, msg: `【${tgt.name}】掌门权衡利弊后慨然递上降书，从此成为我宗附庸（年上贡 25% 净产并结盟协防），双方在途军团已撤回！` };
    }
    setSectRelation(mySect.id, tgt.id, '血仇');
    addLog(state.year, 'sect', `【拒降决裂】${tgt.name}宁死不屈拒绝${mySect.name}招降，两宗结为血仇！`);
    saveToStorage();
    return { ok: true, msg: `【${tgt.name}】傲骨嶙峋拒绝归附，两宗撕破脸皮结为【血仇】！` };
  }

  function offerVassalSubmission(targetSectId, offerMode = 'stones') {
    const p = state.player;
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
    const recalled = disbandExpeditionsBetween(mySect.id, suz.id);
    addLog(state.year, 'sect', `【忍辱称臣】${mySect.name}向${suz.name}递交降表纳贡停战${peaceFeeMsg}，双方 ${recalled} 支在途攻城军团已立刻撤回！`);
    saveToStorage();
    return { ok: true, msg: `你忍辱向【${suz.name}】纳贡称臣（每年上缴 25% 净产）${peaceFeeMsg}，双方即刻停战结盟，在途进攻军团已全数撤回！` };
  }

  function proposeSectPeace(targetSectId, offerMode = 'stones') {
    const p = state.player;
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
    const envoyBonus = (p.realmIndex >= 4 ? 0.15 : 0.05) + (leaderTgt && getNpcBond(leaderTgt.id) >= 40 ? 0.25 : 0);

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
    const recalled = disbandExpeditionsBetween(mySect.id, tgt.id);
    addLog(state.year, 'sect', `【化干戈为玉帛】${mySect.name}${p.role}${p.name}出使${tgt.name}，${payMsg}重归中立，双方 ${recalled} 支在途攻城军团已立刻撤回！`);
    saveToStorage();
    return { ok: true, accepted: true, msg: `【${tgt.name}】已接受和议（${payMsg}）！两宗重归【中立】，双方在途攻城军团已全数撤回！` };
  }

  function proposeSectAlliance(targetSectId) {
    const p = state.player;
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
    const acceptProb = GameUtils.clamp(0.45 + (myPow >= tgtPow * 0.7 ? 0.25 : 0) + (p.realmIndex >= 4 ? 0.12 : 0) + (leaderTgt && getNpcBond(leaderTgt.id) >= 40 ? 0.20 : 0), 0.20, 0.95);
    if (Math.random() > acceptProb) {
      return { ok: true, accepted: false, msg: `【${tgt.name}】婉拒结盟，言称需再观贵宗实力与诚意。` };
    }
    setSectRelation(mySect.id, tgt.id, '同盟');
    tgt.affinity = GameUtils.clamp(tgt.affinity + 15, -100, 100);
    addLog(state.year, 'sect', `【盟约既定】${mySect.name}与${tgt.name}正式缔结攻守同盟！`);
    saveToStorage();
    return { ok: true, accepted: true, msg: `祝贺！与【${tgt.name}】正式缔结【同盟】，战时互借通行且可发兵互相协防！` };
  }

  function breakSectAlliance(targetSectId) {
    const p = state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') return { ok: false, msg: '仅本宗掌门可单方解除同盟契约！' };
    const mySect = getSect(p.sectId);
    const tgt = getSect(targetSectId);
    if (!mySect || !tgt || !tgt.alive) return { ok: false, msg: '目标宗门无效。' };
    if (getSectRelation(mySect.id, tgt.id) !== '同盟') return { ok: false, msg: '双方并未结盟。' };
    setSectRelation(mySect.id, tgt.id, '中立');
    tgt.affinity = GameUtils.clamp((tgt.affinity || 0) - 35, -100, 100);
    addLog(state.year, 'sect', `【背盟废约】${mySect.name}掌门${p.name}宣布解除与${tgt.name}的同盟盟约（对方好感 -35）！`);
    saveToStorage();
    return { ok: true, msg: `已正式解除与【${tgt.name}】的同盟关系（双方好感 -35）。` };
  }

  function levyVassalGenius(vassalSectId) {
    const p = state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') return { ok: false, msg: '仅宗主国掌门可征调附庸天骄入宗！' };
    const mySect = getSect(p.sectId);
    const vas = getSect(vassalSectId);
    if (!mySect || !vas || !vas.alive || vas.suzerainId !== mySect.id) {
      return { ok: false, msg: `【${vas ? vas.name : '目标'}】并非本宗附庸国！` };
    }
    const cdRem = Math.max(0, 20 - (state.year - (vas.lastLevyYear || -30)));
    if (cdRem > 0) {
      return { ok: false, msg: `征调附庸天骄每 20 年仅限 1 次，还需等待 ${cdRem} 年！` };
    }
    const members = getSectMembers(mySect.id, true);
    if (members.length >= GameConfig.SECT_HARD_CAP) {
      return { ok: false, msg: `本宗人数已达 ${GameConfig.SECT_HARD_CAP} 人硬上限，无法再接收弟子！` };
    }
    const candidates = state.npcs.filter(n =>
      n.sectId === vas.id && !n.isSecludedAncestor && n.role === '弟子' &&
      n.spiritRoot && (n.spiritRoot.tier === 'tian' || n.spiritRoot.tier === 'yi')
    ).sort((a, b) => (b.spiritRoot.tier === 'tian' ? 2 : 1) - (a.spiritRoot.tier === 'tian' ? 2 : 1) || a.age - b.age);

    let genius = candidates[0];
    if (!genius) {
      const fTier = Math.random() < 0.35 ? 'tian' : 'yi';
      genius = createNpc({
        sectId: mySect.id, realmIndex: 0, subStage: GameUtils.randInt(1, 3),
        age: GameUtils.randInt(15, 22), role: '弟子', forcedRootTier: fTier,
        regionId: mySect.regionId, tileIndex: mySect.homeTileIndex
      });
      registerKnownName(genius);
      state.npcs.push(genius);
    } else {
      if (vas.saintChildId === genius.id) vas.saintChildId = null;
      genius.sectId = mySect.id;
      genius.role = '弟子';
      genius.loyalty = 70;
      genius.regionId = mySect.regionId;
      genius.tileIndex = mySect.homeTileIndex;
    }
    vas.lastLevyYear = state.year;
    vas.affinity = GameUtils.clamp((vas.affinity || 0) - 10, -100, 100);
    rerankSect(mySect.id, true);
    rebuildSpatialIndex();
    addBiography(genius, `作为${vas.name}质子天骄被宗主【${mySect.name}】征调拜入山门。`, true);
    addLog(state.year, 'sect', `【附庸贡才】${mySect.name}从附庸国${vas.name}征调年轻【${genius.spiritRoot.name}】天骄「${genius.name}」入宗栽培！`);
    saveToStorage();
    return { ok: true, msg: `已从附庸国【${vas.name}】成功征调【${genius.spiritRoot.subtypeName}】年轻才俊「<b>${genius.name}</b>」拜入本宗！` };
  }

  function declareIndependence() {
    const p = state.player;
    if (!p.alive || !p.sectId || p.role !== '掌门') return { ok: false, msg: '仅本宗掌门可宣布独立！' };
    const mySect = getSect(p.sectId);
    if (!mySect || !mySect.suzerainId) return { ok: false, msg: '本宗并未依附任何宗主国。' };
    const suz = getSect(mySect.suzerainId);
    mySect.suzerainId = null;
    if (suz && suz.alive) {
      setSectRelation(mySect.id, suz.id, '血仇');
      suz.affinity = -100;
      addLog(state.year, 'sect', `【举旗独立】${mySect.name}掌门${p.name}撕毁附庸降表，宣布脱离${suz.name}自立！`);
      addChronicle(mySect.regionId, `【抗霸自立】${mySect.name}不再受${suz.name}节制，两宗彻底决裂！`);
    }
    saveToStorage();
    return { ok: true, msg: `本宗已正式断绝附庸进贡，恢复独立自主（与原宗主结为【血仇】）！` };
  }

  function launchExpedition({ sectId, targetSectId = null, regionId, targetTile, mission = 'attack', leaderId = null, withPlayer = false, isAnnihilation = false }) {
    if (!state) return { ok: false, msg: '世界尚未初始化。' };
    if (!Array.isArray(state.expeditions)) state.expeditions = [];
    const sect = getSect(sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '出征宗门不存在。' };

    const activeForSect = state.expeditions.filter(e => e.sectId === sectId);
    if (activeForSect.length >= 2) return { ok: false, msg: `${sect.name}在外军团已达上限（2支）。` };
    if (activeForSect.some(e => e.regionId === regionId && e.targetTile === targetTile && e.mission === mission)) {
      return { ok: false, msg: '已有军团正在前往该地块。' };
    }

    const isCrossRegion = sect.regionId !== regionId;
    const hasBridgehead = !isCrossRegion || getSectOwnedTiles(sectId).some(o => o.regionId === regionId);
    const idlePool = getIdleSectLeaders(sectId);
    let pickedLeader = leaderId ? idlePool.find(n => n.id === leaderId) : null;
    if (!pickedLeader && idlePool.length > 0) pickedLeader = idlePool[0];
    if (!pickedLeader && !withPlayer) return { ok: false, msg: '宗门暂无清醒空闲的得力主将可点将出征！' };

    const leadRealm = withPlayer ? Math.max(state.player.realmIndex || 0, pickedLeader ? pickedLeader.realmIndex : 0) : (pickedLeader ? pickedLeader.realmIndex : 0);
    if (isCrossRegion && (sect.tier < 2 || leadRealm < 4)) {
      return { ok: false, msg: '跨洲出兵须宗门阶位 ≥ 2 级（一流大宗）且主将达【化神期】以上！' };
    }

    let route = null;
    if (hasBridgehead) {
      route = findClosestReachableLaunchTile(sectId, regionId, targetTile);
    } else if (mission === 'attack') {
      const rCfg = getRegionConfig(regionId);
      const tpIdx = rCfg ? rCfg.teleportIdx : 0;
      const path = findWarPath(sectId, regionId, tpIdx, targetTile);
      route = path ? { startTile: tpIdx, path } : null;
    }
    if (!route) {
      const blockers = hasBridgehead ? getBlockingSectsForTarget(sectId, regionId, targetTile) : [];
      const msg = blockers.length > 0
        ? `路径受【${blockers.join('、')}】领地封锁无法行军！需购买通行权或先拔除挡路前线。`
        : (!hasBridgehead ? '目标被敌宗领地层层护卫，跨洲传送阵无法直接连通该处外围！' : '目标受敌宗外围领地阻隔，严禁越境偷袭，须先逐格平推外围！');
      return { ok: false, msg };
    }

    const costInfo = getExpeditionCostBreakdown(sectId, regionId, mission);
    const crossTpCost = costInfo.crossTpCost;
    const warCost = costInfo.warCost;
    if (warCost > 0 && sect.treasury < warCost) {
      return { ok: false, msg: `宗门底蕴不足 ${GameUtils.formatNumber(warCost)} 灵石${isCrossRegion && !hasBridgehead ? `（含 ${GameUtils.formatNumber(crossTpCost)} 跨洲传送大阵底蕴与双倍军费）` : ''}！` };
    }

    // 若是附庸或防卫军团：单次出兵上限控制在本宗清醒活跃战力 50% 内保留留守
    let candMembers = idlePool.filter(n => !pickedLeader || n.id !== pickedLeader.id);
    if (mission === 'defend') {
      const activeTotalPow = getSectConventionalPower(sectId);
      const leadPow = pickedLeader ? calcCombatPower(pickedLeader) : 0;
      let runningPow = leadPow;
      const filtered = [];
      for (const m of candMembers) {
        if (filtered.length >= 5) break;
        const mp = calcCombatPower(m);
        if (runningPow + mp <= activeTotalPow * 0.50 || filtered.length === 0) {
          filtered.push(m);
          runningPow += mp;
        }
      }
      candMembers = filtered;
    } else {
      candMembers = candMembers.slice(0, GameUtils.clamp(candMembers.length, 0, 5));
    }
    const memberIds = candMembers.map(n => n.id);

    if (warCost > 0) sect.treasury -= warCost;
    if (mission === 'attack' && targetSectId) {
      const prevRel = getSectRelation(sect.id, targetSectId);
      const tgtS = getSect(targetSectId);
      // 玩家向非血仇之中立/正道宗门主动宣战，扣道心 -15 且正道宗门降好感
      if (state.player.sectId === sect.id && state.player.role === '掌门' && prevRel !== '血仇' && tgtS && tgtS.style !== 'sinister') {
        state.player.morality = GameUtils.clamp((state.player.morality || 0) - 15, -100, 100);
        for (const rs of state.sects) {
          if (rs.alive && rs.regionId === tgtS.regionId && rs.style === 'righteous' && rs.id !== sect.id) {
            rs.affinity = GameUtils.clamp((rs.affinity || 0) - 25, -100, 100);
          }
        }
      }
      setSectRelation(sect.id, targetSectId, '血仇');
    }

    const exp = {
      id: GameUtils.nextId('exp'),
      sectId: sect.id,
      targetSectId: targetSectId || null,
      regionId,
      leaderId: pickedLeader ? pickedLeader.id : null,
      memberIds,
      currentTile: route.startTile,
      targetTile,
      mission,
      moveProgress: 0,
      hasPlayer: Boolean(withPlayer),
      isAnnihilation: Boolean(isAnnihilation || (targetSectId && sect.annihilationWarWith === targetSectId)),
      createdYear: state.year
    };
    state.expeditions.push(exp);
    syncExpeditionPositions(exp);
    const tTile = getTile(regionId, targetTile);
    const startTileObj = getTile(regionId, route.startTile);
    const rName = getRegionConfig(regionId).name;
    const leadName = exp.hasPlayer && !exp.leaderId ? state.player.name : (pickedLeader ? pickedLeader.name : state.player.name);
    if (isCrossRegion) {
      const crossNote = hasBridgehead ? `自桥头堡【${startTileObj ? startTileObj.name : ''}】` : `耗资 ${GameUtils.formatNumber(crossTpCost)} 催动跨洲传送大阵空降【${startTileObj ? startTileObj.name : ''}】`;
      addLog(state.year, 'sect', `【跨洲远征】${sect.name}由「${leadName}」统帅 ${memberIds.length + 1} 人${crossNote}，直指${rName}·【${tTile.name}】！`);
      addChronicle(regionId, `【跨洲远征】${sect.name}兴兵渡界，${crossNote}攻向${rName}·【${tTile.name}】！`);
      return { ok: true, expedition: exp, msg: `${sect.name}军团${crossNote}，正向${rName}·【${tTile.name}】推进！` };
    }
    addLog(state.year, 'sect', `【${mission === 'defend' ? '调兵协防' : '点将出征'}】${sect.name}由「${leadName}」统帅 ${memberIds.length + 1} 人自【${startTileObj ? startTileObj.name : ''}】开赴【${tTile.name}】！`);
    return { ok: true, expedition: exp, msg: `${sect.name}军团自前线【${startTileObj ? startTileObj.name : ''}】发兵，正沿合法路线行军前往【${tTile.name}】！` };
  }

  function applyExpeditionCasualties(exp, killCount) {
    const fallen = [];
    if (!exp || killCount <= 0) return fallen;
    for (let i = 0; i < killCount; i++) {
      if (exp.memberIds.length > 0) {
        const victimId = exp.memberIds.pop();
        const v = getNpcById(victimId);
        if (v) {
          fallen.push(`${v.name}(${v.role})`);
          cleanupDeadEntityRefs(v.id);
          state.npcs = state.npcs.filter(n => n.id !== v.id);
        }
      } else if (exp.leaderId) {
        const ld = getNpcById(exp.leaderId);
        if (ld) {
          fallen.push(`${ld.name}(主将)`);
          cleanupDeadEntityRefs(ld.id);
          state.npcs = state.npcs.filter(n => n.id !== ld.id);
        }
        exp.leaderId = null;
      }
    }
    if (!exp.leaderId && exp.memberIds.length > 0) {
      exp.memberIds.sort((a, b) => calcCombatPower(getNpcById(b) || { realmIndex: 0, subStage: 0, physique: 1 }) - calcCombatPower(getNpcById(a) || { realmIndex: 0, subStage: 0, physique: 1 }));
      exp.leaderId = exp.memberIds.shift();
    }
    return fallen;
  }

  function resolveLegionFieldClash(expA, expB) {
    const sectA = getSect(expA.sectId);
    const sectB = getSect(expB.sectId);
    const powA = getExpeditionPower(expA) * GameUtils.randFloat(0.85, 1.15);
    const powB = getExpeditionPower(expB) * GameUtils.randFloat(0.85, 1.15);
    const winner = powA >= powB ? expA : expB;
    const loser = powA >= powB ? expB : expA;
    const wSect = powA >= powB ? sectA : sectB;
    const lSect = powA >= powB ? sectB : sectA;

    const fallenL = applyExpeditionCasualties(loser, GameUtils.randInt(1, 2));
    const fallenW = Math.random() < 0.35 ? applyExpeditionCasualties(winner, 1) : [];
    const tileName = getTile(expA.regionId, expA.currentTile).name;
    addLog(state.year, 'sect', `【野战遭遇】${wSect ? wSect.name : ''}军团与${lSect ? lSect.name : ''}军团于【${tileName}】狭路交锋！${wSect ? wSect.name : ''}击溃敌军（败方阵亡：${fallenL.join('、') || '无'}；胜方折损：${fallenW.join('、') || '无'}）。`);
    if (expA.hasPlayer || expB.hasPlayer) {
      addCombatInsight(10);
      if (winner.hasPlayer && state.player.sectId) {
        const wSectForC = getSect(state.player.sectId);
        const fScale = wSectForC ? (wSectForC.tier === 1 ? 0.25 : (wSectForC.tier === 2 ? 0.6 : 1.0)) : 0.25;
        const fieldContrib = Math.max(5, Math.round(60 * fScale));
        state.player.sectContribution = (state.player.sectContribution || 0) + fieldContrib;
        addLog(state.year, 'player', `【野战军功】${state.player.name}随军大败${lSect ? lSect.name : '敌军'}，获宗门战功 +${fieldContrib} 贡献！`);
      }
      if (loser.hasPlayer) applyInjury(state.player, 2);
    }
    disbandExpedition(loser);
    return winner;
  }

  function stepExpeditionsForYear(options = {}) {
    if (!state || !Array.isArray(state.expeditions) || state.expeditions.length === 0) return null;
    const activeIds = state.expeditions.map(e => e.id);
    const blockedSiegeKeys = new Set();
    let pendingDesperateSiege = null;
    for (const expId of activeIds) {
      const exp = (state.expeditions || []).find(e => e.id === expId);
      if (!exp) continue;
      const sect = getSect(exp.sectId);
      if (!sect || !sect.alive) { disbandExpedition(exp); continue; }
      exp.memberIds = (exp.memberIds || []).filter(id => Boolean(getNpcById(id)));
      if (exp.leaderId && !getNpcById(exp.leaderId)) {
        exp.leaderId = exp.memberIds.length > 0 ? exp.memberIds.shift() : null;
      }
      if (!exp.leaderId && exp.memberIds.length === 0 && !exp.hasPlayer) {
        disbandExpedition(exp); continue;
      }
      const targetTileObj = getTile(exp.regionId, exp.targetTile);
      const curOwnerSect = targetTileObj && targetTileObj.owner ? getSect(targetTileObj.owner) : null;
      if (exp.mission === 'attack') {
        const tgtSect = curOwnerSect || (exp.targetSectId ? getSect(exp.targetSectId) : null);
        if (!tgtSect || !tgtSect.alive || tgtSect.id === sect.id || isVassalOrSuzerain(sect.id, tgtSect.id) || getSectRelation(sect.id, tgtSect.id) === '同盟') {
          addLog(state.year, 'sect', `【停战班师】${sect.name}与目标势力已化干戈或结盟，前线远征军撤回山门。`);
          disbandExpedition(exp); continue;
        }
      }

      // 跨洲军团滞留异洲粮饷实扣
      if (exp.regionId !== sect.regionId) {
        const supplyCost = 5000 * (sect.tier || 1);
        if ((sect.treasury || 0) <= supplyCost) {
          sect.treasury = 0;
          addLog(state.year, 'sect', `【断粮溃散】${sect.name}滞留异洲的远征军因国库枯竭无力供饷（需 ${GameUtils.formatNumber(supplyCost)}/年），军团溃散撤回！`);
          disbandExpedition(exp); continue;
        }
        sect.treasury -= supplyCost;
      }

      if (exp.currentTile !== exp.targetTile) {
        const medRealm = getExpeditionMedianRealm(exp);
        const speed = getMarchStepsPerYearByRealm(medRealm);
        exp.moveProgress = (exp.moveProgress || 0) + speed;
        const steps = Math.floor(exp.moveProgress);
        exp.moveProgress -= steps;

        if (steps > 0) {
          const path = findWarPath(exp.sectId, exp.regionId, exp.currentTile, exp.targetTile);
          if (!path) {
            addLog(state.year, 'sect', `【路径阻断回师】${sect.name}军团前往目标途遭第三方领土封锁，无奈撤回山门。`);
            disbandExpedition(exp); continue;
          }
          let defeatedOnMarch = false;
          const stepCount = Math.min(path.length, steps);
          for (let st = 0; st < stepCount; st++) {
            exp.currentTile = path[st];
            syncExpeditionPositions(exp);
            const hostileMidTile = (state.expeditions || []).find(other =>
              other.id !== exp.id && other.regionId === exp.regionId && other.currentTile === exp.currentTile &&
              getSectRelation(exp.sectId, other.sectId) === '血仇'
            );
            if (hostileMidTile) {
              const clashWin = resolveLegionFieldClash(exp, hostileMidTile);
              if (clashWin.id !== exp.id) defeatedOnMarch = true;
              break;
            }
          }
          if (defeatedOnMarch) continue;
        }
      } else {
        const hostileSameTile = (state.expeditions || []).find(other =>
          other.id !== exp.id && other.regionId === exp.regionId && other.currentTile === exp.currentTile &&
          getSectRelation(exp.sectId, other.sectId) === '血仇'
        );
        if (hostileSameTile) {
          const clashWin = resolveLegionFieldClash(exp, hostileSameTile);
          if (clashWin.id !== exp.id) continue;
        }
      }

      // 抵达目标地块 -> 协防驻守或攻城拔寨
      if (exp.currentTile === exp.targetTile) {
        if (exp.mission === 'defend') {
          const underAttack = (state.expeditions || []).some(o => o.id !== exp.id && o.mission === 'attack' && o.regionId === exp.regionId && o.targetTile === exp.targetTile);
          if (!underAttack && state.year - exp.createdYear >= 2) {
            disbandExpedition(exp);
          }
        } else {
          const tile = getTile(exp.regionId, exp.targetTile);
          const defSect = tile && tile.owner ? getSect(tile.owner) : (exp.targetSectId ? getSect(exp.targetSectId) : null);
          if (!defSect || !defSect.alive || defSect.id === sect.id || isVassalOrSuzerain(sect.id, defSect.id) || getSectRelation(sect.id, defSect.id) === '同盟') {
            disbandExpedition(exp); continue;
          }
          const defLegions = (state.expeditions || []).filter(o => o.regionId === exp.regionId && o.currentTile === exp.targetTile && o.sectId === defSect.id);
          const legionAtkPower = getExpeditionPower(exp);
          const wasEnemyHome = exp.regionId === defSect.regionId && exp.targetTile === defSect.homeTileIndex;
          const localPhy = getLocalPhysicalDefenseBreakdown(exp.regionId, exp.targetTile, defSect.id);
          const isPlayerDefLeader = Boolean(state.player.alive && state.player.sectId === defSect.id && state.player.role === '掌门');
          const isLastDefTile = getSectOwnedTiles(defSect.id).length <= 1;
          const siegeTileKey = `${exp.regionId}:${exp.targetTile}`;

          // 同一格本年若已触发绝境称臣弹窗，后续同格攻城军团一并暂缓至玩家抉择后/次年结算
          if (blockedSiegeKeys.has(siegeTileKey)) {
            continue;
          }

          // 玩家宗门绝境称臣弹窗（兵临城下且战力比 >= 1.8 或仅余最后1格山门）
          if (isPlayerDefLeader && !exp.playerSurrenderOffered && !options.skipSeclusionChecks && !defSect.suzerainId && !sect.suzerainId &&
              (legionAtkPower >= localPhy.totalPower * 1.80 || isLastDefTile)) {
            exp.playerSurrenderOffered = true;
            blockedSiegeKeys.add(siegeTileKey);
            if (!pendingDesperateSiege) {
              pendingDesperateSiege = {
                expId: exp.id, atkSectId: sect.id, defSectId: defSect.id,
                atkSect: sect, defSect, regionId: exp.regionId, targetTile: exp.targetTile,
                atkPow: legionAtkPower, defPow: localPhy.totalPower, isLastTile: isLastDefTile
              };
            }
            continue;
          }

          const res = executeSectWar(sect, defSect, exp.regionId, exp.targetTile, exp.hasPlayer ? 0.15 : 0, legionAtkPower, 0, exp);
          if (res.win) {
            for (const dl of defLegions) disbandExpedition(dl);
            if (exp.hasPlayer && state.player.sectId === sect.id) {
              const ruinedOrHome = !defSect.alive || wasEnemyHome;
              const wScale = sect.tier === 1 ? 0.25 : (sect.tier === 2 ? 0.6 : 1.0);
              const warContrib = Math.max(5, Math.round((ruinedOrHome ? 300 : 120) * wScale));
              state.player.sectContribution = (state.player.sectContribution || 0) + warContrib;
              if (res.warReport && res.warReport.phase3) res.warReport.phase3.playerContrib = warContrib;
              if (ruinedOrHome && state.player.role === '掌门') {
                sect.affinity = GameUtils.clamp((sect.affinity || 0) + 12, -100, 100);
              }
              addLog(state.year, 'player', `【攻城战功】${state.player.name}随军${ruinedOrHome ? '攻破敌宗山门' : '夺取敌宗领地'}，获战功贡献 +${warContrib}！`);
            }
          } else {
            applyExpeditionCasualties(exp, 1);
          }
          if (exp.hasPlayer && state.player.alive) addCombatInsight(10);
          disbandExpedition(exp);
        }
      }
    }
    return pendingDesperateSiege ? { desperateSiegeEvent: pendingDesperateSiege } : null;
  }

  function resolvePlayerDesperateSiege(ev, surrender) {
    if (!ev || !state.player.alive) return { ok: false, msg: '状态异常。' };
    const atkSect = getSect(ev.atkSectId || (ev.atkSect && ev.atkSect.id));
    const defSect = getSect(ev.defSectId || (ev.defSect && ev.defSect.id));
    if (!atkSect || !atkSect.alive || !defSect || !defSect.alive) return { ok: false, msg: '战局已过。' };
    let surrenderFailedMsg = '';
    if (surrender) {
      const subRes = offerVassalSubmission(atkSect.id, 'stones');
      if (subRes.ok) {
        return { ok: true, surrendered: true, title: '忍辱称臣 · 退兵保宗', msg: subRes.msg };
      }
      surrenderFailedMsg = subRes.msg || '未能满足称臣条件（灭门血仇下须赔付至少 30% 底蕴），被迫死战！';
    }
    const exp = (state.expeditions || []).find(e => e.id === ev.expId);
    const legionAtkPower = exp ? getExpeditionPower(exp) : ev.atkPow;
    const res = executeSectWar(atkSect, defSect, ev.regionId, ev.targetTile, exp && exp.hasPlayer ? 0.15 : 0, legionAtkPower, 0, exp || null);
    if (exp) {
      if (!res.win) applyExpeditionCasualties(exp, 1);
      disbandExpedition(exp);
    }
    if (surrenderFailedMsg && res) res.surrenderFailedMsg = surrenderFailedMsg;
    saveToStorage();
    return { ok: true, surrendered: false, surrenderFailedMsg, warRes: res };
  }

  function playerDispatchExpedition(regionId, targetTileIndex, leaderNpcId = null, withPlayer = false, mission = 'attack') {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!p.sectId || (p.role !== '掌门' && p.role !== '长老' && p.role !== '太上长老')) return { ok: false, msg: '仅宗门掌门、长老或太上长老可调兵出征/协防！' };
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '所属宗门已覆灭。' };
    const targetTile = getTile(regionId, targetTileIndex);
    if (!targetTile) return { ok: false, msg: '目标地块不存在。' };

    if (mission === 'defend') {
      if (targetTile.owner !== sect.id) return { ok: false, msg: '仅可协防本宗领地！' };
      const res = launchExpedition({ sectId: sect.id, regionId, targetTile: targetTileIndex, mission: 'defend', leaderId: leaderNpcId, withPlayer });
      saveToStorage();
      return res;
    }

    if (!targetTile.owner || targetTile.owner === sect.id) return { ok: false, msg: '目标并非敌宗领地！' };
    const defSect = getSect(targetTile.owner);
    if (!defSect || !defSect.alive) return { ok: false, msg: '目标宗门已不存在。' };
    if (isVassalOrSuzerain(sect.id, defSect.id) || getSectRelation(sect.id, defSect.id) === '同盟') {
      return { ok: false, msg: `不得直接攻伐同盟或附庸/宗主【${defSect.name}】，须先解除同盟或宣布独立！` };
    }

    if (p.role === '长老' || p.role === '太上长老') {
      const rel = getSectRelation(sect.id, defSect.id);
      if (rel !== '血仇' && sect.aggressiveness < 50 && getSectConventionalPower(sect.id) < getSectConventionalPower(defSect.id)) {
        return { ok: false, msg: '掌门与长老团评估胜算与战意不足，驳回了你的请战奏疏！' };
      }
    }

    const res = launchExpedition({ sectId: sect.id, targetSectId: defSect.id, regionId, targetTile: targetTileIndex, mission: 'attack', leaderId: leaderNpcId, withPlayer });
    saveToStorage();
    return res;
  }

  function resolveSectUltimatum(ev, handOver) {
    if (!ev || !state.player.alive) return { ok: false, msg: '状态异常。' };
    const killerSect = getSect(ev.killerSectId);
    const victimSect = getSect(ev.victimSectId);
    const killer = ev.killerId ? getNpcById(ev.killerId) : null;
    if (handOver) {
      if (killer && killerSect && killer.sectId === killerSect.id) {
        if (killerSect.saintChildId === killer.id) killerSect.saintChildId = null;
        state.npcs = state.npcs.filter(n => n.id !== killer.id);
        killer.sectId = null; killer.role = '散修'; killer.loyalty = 0;
        killer.formerSectTitle = `原${killerSect.name}门人（被宗门交出平息祸端）`;
        const rr = getRandomRogueLocation(killerSect.regionId);
        killer.regionId = rr.regionId; killer.tileIndex = rr.tileIndex;
        state.rogueNpcs.push(killer);
      }
      if (victimSect) victimSect.affinity = GameUtils.clamp(victimSect.affinity - 20, -100, 100);
      addLog(state.year, 'sect', `【交人平事】${killerSect ? killerSect.name : ''}掌门${state.player.name}将闯祸门人「${ev.killerName}」逐出交予${ev.victimSectName}，暂熄兵戈。`);
      saveToStorage();
      return { ok: true, title: '交出凶手 · 息事宁人', msg: `你将「${ev.killerName}」革除宗籍交差，【${ev.victimSectName}】怒火稍熄，未立即兴兵。` };
    } else {
      if (killerSect && victimSect) {
        setSectRelation(killerSect.id, victimSect.id, '血仇');
        if (ev.isLeaderOrAncestor) {
          killerSect.annihilationWarWith = victimSect.id;
          victimSect.annihilationWarWith = killerSect.id;
        }
        if (killerSect.regionId === victimSect.regionId) {
          launchExpedition({ sectId: victimSect.id, targetSectId: killerSect.id, regionId: victimSect.regionId, targetTile: killerSect.homeTileIndex, mission: 'attack', isAnnihilation: ev.isLeaderOrAncestor });
        }
      }
      addLog(state.year, 'danger', `【护短开战】${killerSect ? killerSect.name : ''}强硬拒绝交人！与${ev.victimSectName}彻底爆发${ev.isLeaderOrAncestor ? '灭门大战' : '血仇战争'}！`);
      saveToStorage();
      return { ok: true, title: '强硬护短 · 战火燃起', msg: `你霸气护短拒交门人，【${ev.victimSectName}】已点起大军杀向本宗领土！` };
    }
  }

  function playerInitiateSectWar(regionId, targetTileIndex, isProposal = false) {
    const p = state.player;
    return playerDispatchExpedition(regionId, targetTileIndex, null, p.role === '长老' || p.role === '太上长老', 'attack');
  }

  // ================= 两阶段宗门战（顶端斩首 + 军团消耗 + 强制真实战损） =================
  function checkAndFormRegionAlliance(regionId) {
    const regionSects = state.sects.filter(s => s.alive && s.regionId === regionId);
    let hegemon = null;
    for (const s of regionSects) {
      if (getSectOwnedTiles(s.id).filter(o => o.regionId === regionId).length >= 8) { hegemon = s; break; }
    }
    if (!hegemon) return;
    const weakSects = regionSects.filter(s => s.id !== hegemon.id);
    if (weakSects.length < 2) return;

    let newlyFormed = false;
    for (let i = 0; i < weakSects.length; i++) {
      for (let j = i + 1; j < weakSects.length; j++) {
        if (getSectRelation(weakSects[i].id, weakSects[j].id) === '中立') {
          setSectRelation(weakSects[i].id, weakSects[j].id, '同盟');
          newlyFormed = true;
        }
      }
    }
    if (newlyFormed) {
      const msg = `【弱宗抗敌同盟】${getRegionConfig(regionId).name}霸主「${hegemon.name}」占地达 8 格，其余各宗结成【抗敌同盟】！`;
      addLog(state.year, 'sect', msg); addChronicle(regionId, msg);
    }
  }

  function applyWarCasualties(winnerSect, loserSect, isSuppression, extraLoserKills = 0) {
    const fallenNames = [];
    let leaderDied = false;
    // 败方阵亡 1~3 名（四象困杀阵守胜额外 +1），胜方阵亡 0~1 名（确保每场大战有真实战损）
    const loserCandidates = state.npcs.filter(n => n.sectId === loserSect.id && !n.isSecludedAncestor && n.status !== '秘境中');
    const winnerCandidates = state.npcs.filter(n => n.sectId === winnerSect.id && !n.isSecludedAncestor && n.status !== '秘境中');

    const baseLoserKills = isSuppression ? GameUtils.randInt(2, 3) : GameUtils.randInt(1, 3);
    const loserKills = Math.min(Math.max(0, loserCandidates.length - 1), baseLoserKills + (extraLoserKills || 0));
    const winnerKills = (!isSuppression && winnerCandidates.length > 2 && Math.random() < 0.65) ? 1 : 0;

    const pickWeightedCasualties = (pool, count, enemyPool, victimSect) => {
      const deadList = [];
      const rem = [...pool];
      for (let i = 0; i < count && rem.length > 0; i++) {
        let pickedIdx = 0;
        if (rem.length > 1) {
          const weights = rem.map(m => (m.role === '太上长老' || m.role === '掌门') ? 5 : (m.role === '长老' ? 20 : 75));
          const totalW = weights.reduce((a, b) => a + b, 0);
          let r = Math.random() * totalW;
          for (let j = 0; j < rem.length; j++) {
            r -= weights[j];
            if (r <= 0) { pickedIdx = j; break; }
          }
        }
        const victim = rem.splice(pickedIdx, 1)[0];
        deadList.push(victim);
        const killer = enemyPool[0] || null;
        if (victim.role === '掌门') leaderDied = true;
        if (victimSect && victimSect.saintChildId === victim.id) handleSaintChildKilled(victim, killer, victimSect.id);
        if (killer) applyKarmaOnKill(victim, killer);
        cleanupDeadEntityRefs(victim.id);
        fallenNames.push(`${victim.name}(${victim.role})`);
      }
      return deadList;
    };

    const deadLosers = pickWeightedCasualties(loserCandidates, loserKills, winnerCandidates, loserSect);
    const deadWinners = pickWeightedCasualties(winnerCandidates, winnerKills, loserCandidates, winnerSect);
    const deadIdSet = new Set([...deadLosers.map(d => d.id), ...deadWinners.map(d => d.id)]);

    if (deadIdSet.size > 0) {
      state.npcs = state.npcs.filter(n => !deadIdSet.has(n.id));
    }

    const injuredNames = [];
    for (const m of loserCandidates) {
      if (!deadIdSet.has(m.id) && Math.random() < 0.35) {
        applyInjury(m, GameUtils.randInt(2, 4));
        injuredNames.push(`${m.name}(${m.role})`);
      }
    }
    return {
      fallenNames,
      injuredNames,
      deadLoserNames: deadLosers.map(d => `${d.name}(${d.role})`),
      deadWinnerNames: deadWinners.map(d => `${d.name}(${d.role})`),
      leaderDied
    };
  }

  function applyAnnihilationDesertion(sect, enemySect) {
    const notes = [];
    const members = state.npcs.filter(n => n.sectId === sect.id && !n.isSecludedAncestor && n.role !== '掌门' && n.status !== '秘境中');
    const desertedIds = new Set();
    const hallB = getSectHallBonuses(sect);
    const desertProb = Math.max(0.05, 0.45 * (1 - (hallB.xunchaReduce || 0)));
    for (const m of members) {
      if ((m.loyalty || 50) < 30 && Math.random() < desertProb) {
        desertedIds.add(m.id);
        if (enemySect && enemySect.alive && m.morality < 0 && Math.random() < 0.25) {
          m.sectId = enemySect.id; m.role = '弟子'; m.loyalty = 45;
          m.regionId = enemySect.regionId; m.tileIndex = enemySect.homeTileIndex;
          addBiography(m, `灭门大战前夕背叛${sect.name}，临阵倒戈投奔${enemySect.name}！`, true);
          notes.push(`${m.name}临阵倒戈`);
        } else {
          m.sectId = null; m.role = '散修'; m.loyalty = 0;
          m.formerSectTitle = `原${sect.name}叛逃门人`;
          const rr = getRandomRogueLocation(sect.regionId);
          m.regionId = rr.regionId; m.tileIndex = rr.tileIndex;
          state.rogueNpcs.push(m);
          addBiography(m, `灭门大战前因心生离心而叛逃出${sect.name}，沦为散修。`, true);
          notes.push(`${m.name}叛逃`);
        }
      }
    }
    if (desertedIds.size > 0) {
      state.npcs = state.npcs.filter(n => !(n.sectId === null && desertedIds.has(n.id)));
      state.npcs = state.npcs.filter(n => !(desertedIds.has(n.id) && n.sectId !== (enemySect ? enemySect.id : null)));
    }
    return notes;
  }

  function getAnnihilationElderBonus(sectId) {
    let bonus = 0;
    for (const m of getSectMembers(sectId, true)) {
      if (!m.isSecludedAncestor && (m.role === '长老' || m.role === '太上长老') && (m.loyalty || 50) >= 80) {
        bonus += Math.round(calcCombatPower(m) * 0.25);
      }
    }
    return bonus;
  }

  function getLocalPhysicalDefenseBreakdown(regionId, targetTileIndex, defSectId) {
    const defSect = getSect(defSectId);
    const tile = getTile(regionId, targetTileIndex);
    const seenIds = new Set();
    const defenders = [];
    let rawDefPow = 0;

    if (!defSect || !defSect.alive) return { defenders, rawDefPow: 0, adjSupportPow: 0, allyAssist: 0, arrivedAllies: [], totalPower: 0, defArrayMult: 1.0 };

    const isLastTile = getSectOwnedTiles(defSectId).length <= 1;
    // ① 目标格物理在场、非闭关/闭死关、非秘境的本宗与盟友守军（按 id 去重）
    const onTileNpcs = getNpcsAtLocation(regionId, targetTileIndex);
    for (const n of onTileNpcs) {
      if (!n || seenIds.has(n.id) || n.status === '秘境中' || n.status === '闭关中') continue;
      if (n.isSecludedAncestor && !(defSect.tier === 3 && isLastTile)) continue;
      if (n.sectId === defSectId) {
        seenIds.add(n.id);
        defenders.push(n);
        rawDefPow += calcCombatPower(n);
      }
    }

    // ② 已提前抵达目标格的协防军团（含盟友/附庸实派协防军，严格 id 去重杜绝重复计数）
    let allyAssist = 0;
    const arrivedAlliesSet = new Set();
    for (const exp of getExpeditionsAt(regionId, targetTileIndex)) {
      const expSect = getSect(exp.sectId);
      if (!expSect || !expSect.alive) continue;
      const isSelf = exp.sectId === defSectId;
      const isAllyOrVassal = isVassalOrSuzerain(defSectId, exp.sectId) || getSectRelation(defSectId, exp.sectId) === '同盟';
      if (!isSelf && !isAllyOrVassal) continue;
      const eIds = [exp.leaderId, ...(exp.memberIds || [])].filter(Boolean);
      for (const eid of eIds) {
        if (seenIds.has(eid)) continue;
        const m = getNpcById(eid);
        if (m && !m.isSecludedAncestor && m.status !== '秘境中' && m.status !== '闭关中') {
          seenIds.add(eid);
          defenders.push(m);
          const pw = calcCombatPower(m);
          if (isSelf) rawDefPow += pw;
          else {
            allyAssist += pw;
            arrivedAlliesSet.add(expSect.name);
          }
        }
      }
      if (exp.hasPlayer && state.player && state.player.alive && !seenIds.has('player') && state.player.sectId && (isSelf || isAllyOrVassal)) {
        seenIds.add('player');
        const pw = calcCombatPower(state.player);
        if (isSelf) rawDefPow += pw;
        else { allyAssist += pw; arrivedAlliesSet.add(expSect.name); }
      }
    }

    // ③ 距离目标格曼哈顿距离 = 1 的本宗相邻地块上未闭关、未出征的守军（按 0.50 系数紧急支援）
    const busyExpIds = new Set();
    for (const exp of (state.expeditions || [])) {
      if (exp.leaderId) busyExpIds.add(exp.leaderId);
      for (const mid of (exp.memberIds || [])) busyExpIds.add(mid);
    }
    let adjSupportPow = 0;
    for (const nbIdx of getNeighborIndices(targetTileIndex)) {
      const nbNpcs = getNpcsAtLocation(regionId, nbIdx);
      for (const n of nbNpcs) {
        if (!n || seenIds.has(n.id) || n.sectId !== defSectId) continue;
        if (n.isSecludedAncestor || n.status === '秘境中' || n.status === '闭关中' || busyExpIds.has(n.id)) continue;
        seenIds.add(n.id);
        defenders.push(n);
        adjSupportPow += Math.round(calcCombatPower(n) * 0.50);
      }
    }

    const defArrayMult = getTileArrayMultiplier(tile, defSect);
    const totalPower = Math.round((rawDefPow + adjSupportPow + allyAssist) * defArrayMult);
    return { defenders, rawDefPow, adjSupportPow, allyAssist, arrivedAllies: Array.from(arrivedAlliesSet), totalPower, defArrayMult };
  }

  function executeSectWar(atkSect, defSect, regionId, targetTileIndex, vanguardBonus = 0, legionAtkOverride = 0, legionDefBoost = 0, atkExp = null) {
    const isAnnihilation = atkSect.annihilationWarWith === defSect.id || defSect.annihilationWarWith === atkSect.id;
    const warCost = legionAtkOverride > 0 ? 0 : 250 * (atkSect.tier === 3 ? 20 : (atkSect.tier === 2 ? 5 : 1));
    if (warCost > 0) atkSect.treasury = Math.max(0, atkSect.treasury - warCost);
    defSect.treasury = Math.max(0, defSect.treasury - Math.round(250 * (atkSect.tier === 3 ? 12 : (atkSect.tier === 2 ? 3 : 1))));
    setSectRelation(atkSect.id, defSect.id, '血仇');

    let desertNotes = [];
    if (isAnnihilation) {
      desertNotes = [
        ...applyAnnihilationDesertion(atkSect, defSect),
        ...applyAnnihilationDesertion(defSect, atkSect)
      ];
      if (desertNotes.length > 0) {
        addLog(state.year, 'sect', `【灭门离心】两宗死战爆发，低忠诚门人临阵溃散：${desertNotes.join('、')}！`);
      }
    }

    const defOwned = getSectOwnedTiles(defSect.id);
    const isLastTile = defOwned.length <= 1;

    // 局部物理战场：灭门最后 1 格危机时，唤醒太上老祖与闭关修士强行破关护宗
    let ancestorWoke = false;
    if (isLastTile) {
      const defAll = getSectMembers(defSect.id, false);
      for (const m of defAll) {
        if (m.status === '闭关中') {
          m.status = '正常';
          m.seclusionTimer = 0;
          m._tempCombatMult = 0.80;
          m._forcedBreakSeclusion = true;
          m.regionId = defSect.regionId;
          m.tileIndex = defSect.homeTileIndex;
        }
      }
      if (defSect.tier === 3) {
        const anc = defAll.find(m => m.isSecludedAncestor);
        if (anc) {
          anc.status = '正常';
          anc.regionId = defSect.regionId;
          anc.tileIndex = defSect.homeTileIndex;
          ancestorWoke = true;
          addChronicle(regionId, `【老祖出关】${defSect.name}危在旦夕，太上老祖「${anc.name}」破关护宗！`);
        }
      }
      rebuildSpatialIndex();
    }

    // 攻方：仅计算物理抵达目标格的军团成员
    let atkFighters = [];
    if (atkExp) {
      if (atkExp.hasPlayer && state.player && state.player.alive) atkFighters.push(state.player);
      if (atkExp.leaderId) { const ld = getNpcById(atkExp.leaderId); if (ld) atkFighters.push(ld); }
      for (const mId of (atkExp.memberIds || [])) { const m = getNpcById(mId); if (m) atkFighters.push(m); }
    } else {
      atkFighters = getSectMembers(atkSect.id, true).filter(m => !m.isSecludedAncestor && m.status !== '秘境中' && m.status !== '闭关中').slice(0, 6);
    }

    const localDef = getLocalPhysicalDefenseBreakdown(regionId, targetTileIndex, defSect.id);
    const defFighters = localDef.defenders;

    const atkSorted = [...atkFighters].sort((a, b) => b.realmIndex - a.realmIndex || calcCombatPower(b) - calcCombatPower(a));
    const defSorted = [...defFighters].sort((a, b) => b.realmIndex - a.realmIndex || calcCombatPower(b) - calcCombatPower(a));
    const atkTopRep = atkSorted[0] || null;
    const defTopRep = defSorted[0] || null;
    const atkMaxRealm = atkTopRep ? atkTopRep.realmIndex : 0;
    const defMaxRealm = defTopRep ? defTopRep.realmIndex : 0;
    const realmGap = atkMaxRealm - defMaxRealm;

    let atkWins = false;
    let isSuppression = false;
    let phaseNote = '';
    let arrayBurnTriggered = false;
    let p2Detail = {
      atkBase: 0, defBase: 0, allyNames: localDef.arrivedAllies, allyAssist: localDef.allyAssist, defArrayMult: localDef.defArrayMult,
      atkRoll: 1.0, defRoll: 1.0, atkFinal: 0, defFinal: 0, vanguardBonus, legionDefBoost
    };

    // 第一阶段：局部战场顶尖战力鸿沟判定（差 ≥ 2 个大境界触发大能镇压）
    if (realmGap >= 2 && atkTopRep) {
      const burnThreshold = defSect.tier * 1200;
      if (!defSect.arrayShattered && defSect.treasury >= burnThreshold && Math.random() < 0.50) {
        defSect.treasury = Math.floor(defSect.treasury * 0.5);
        defSect.arrayShattered = true;
        arrayBurnTriggered = true;
        atkWins = false;
        isSuppression = true;
        applyInjury(atkTopRep, 5);
        phaseNote = `【大阵玉石俱焚】${defSect.name}面对${atkSect.name}高阶大能镇压，强燃 50% 底蕴引爆护山大阵，重创${atkTopRep.name} 5 年击退来敌，然大阵已碎！`;
      } else {
        atkWins = true;
        isSuppression = true;
        phaseNote = `【大能镇压】${atkSect.name}远征军出动${GameConfig.REALMS[atkMaxRealm].name}期强者碾压（跨 ≥2 大境界），当场击溃局部守军！`;
      }
    } else if (realmGap <= -2 && defTopRep) {
      atkWins = false;
      isSuppression = true;
      phaseNote = `【大能镇压】防区有${defSect.name}${ancestorWoke ? '太上老祖出关' : `${GameConfig.REALMS[defMaxRealm].name}期强者坐镇`}，跨阶镇压击退${atkSect.name}军团！`;
    } else {
      // 第二阶段：局部物理战力对抗（无虚空保底与虚空盟友，按真实到达成员与大阵决胜）
      const isCrossRegion = atkSect.regionId !== regionId;
      const hadBridgehead = !isCrossRegion || getSectOwnedTiles(atkSect.id).some(o => o.regionId === regionId);
      const rawLegionPow = legionAtkOverride > 0
        ? legionAtkOverride
        : atkFighters.reduce((acc, m) => acc + calcCombatPower(m), 0);
      const awayMult = !hadBridgehead ? 0.65 : (isCrossRegion ? 0.85 : 1.0);
      const atkPower = (rawLegionPow + (isAnnihilation ? Math.round(getAnnihilationElderBonus(atkSect.id) * 0.5) : 0)) * (1 + vanguardBonus) * awayMult;
      const defPower = localDef.rawDefPow + localDef.adjSupportPow + (isAnnihilation ? Math.round(getAnnihilationElderBonus(defSect.id) * 0.5) : 0);

      const atkRoll = GameUtils.randFloat(0.85, 1.15);
      const defRoll = GameUtils.randFloat(0.85, 1.15);
      const atkFinal = Math.round(atkPower * atkRoll);
      const defFinal = Math.round((defPower + localDef.allyAssist) * localDef.defArrayMult * defRoll);
      atkWins = atkFinal > defFinal;
      p2Detail = {
        atkBase: Math.round(atkPower), defBase: Math.round(defPower), allyNames: localDef.arrivedAllies, allyAssist: localDef.allyAssist,
        defArrayMult: localDef.defArrayMult, atkRoll: Number(atkRoll.toFixed(2)), defRoll: Number(defRoll.toFixed(2)),
        atkFinal, defFinal, vanguardBonus, legionDefBoost: localDef.allyAssist
      };
      const awayTag = !hadBridgehead ? '(无桥头堡客场×0.65)' : (isCrossRegion ? '(异洲客场×0.85)' : '');
      phaseNote = `【局部物理大会战${isAnnihilation ? '·灭门血战' : ''}】攻方 ${GameUtils.formatNumber(atkFinal)}${awayTag} vs 守方 ${GameUtils.formatNumber(defFinal)}（守军${defFighters.length}人${localDef.arrivedAllies.length > 0 ? `含实到盟友${localDef.arrivedAllies.join('、')}` : ''}·阵×${localDef.defArrayMult}）`;
    }

    // 强行破关闭关者战后重伤 2 年并清除临时惩罚
    for (const m of defFighters) {
      if (m._forcedBreakSeclusion) {
        delete m._forcedBreakSeclusion;
        delete m._tempCombatMult;
        applyInjury(m, 2);
      }
    }

    const targetTile = getTile(regionId, targetTileIndex);
    const isSixiangDefense = Boolean(!atkWins && targetTile && targetTile.type !== 'sect' && (targetTile.arrayLevel || 0) > 0 && (targetTile.arrayType || 'xuanwu') === 'sixiang');
    const winnerSect = atkWins ? atkSect : defSect;
    const loserSect = atkWins ? defSect : atkSect;
    const casRes = applyWarCasualties(winnerSect, loserSect, isSuppression || isAnnihilation, isSixiangDefense ? 1 : 0);
    if (isSixiangDefense) phaseNote += '（四象困杀阵绞杀溃兵，攻方额外折损 1 人）';
    const { fallenNames: fallenList, injuredNames, deadLoserNames, deadWinnerNames, leaderDied } = casRes;
    const fallenTxt = fallenList.length > 0 ? ` 阵亡：${fallenList.join('、')}。` : '';

    if (isAnnihilation && leaderDied) {
      if (atkSect.annihilationWarWith === defSect.id) atkSect.annihilationWarWith = null;
      if (defSect.annihilationWarWith === atkSect.id) defSect.annihilationWarWith = null;
    }

    const rName = getRegionConfig(regionId).name;
    const tileDisplayName = targetTile ? targetTile.name : '目标地';
    let plunder = 0;
    let outcomeLabel = atkWins ? `攻方【${atkSect.name}】大胜夺取【${tileDisplayName}】` : `守方【${defSect.name}】守御成功击退来敌`;

    if (atkWins) {
      const hadBridgeheadOnWin = atkSect.regionId === regionId || getSectOwnedTiles(atkSect.id).some(o => o.regionId === regionId);
      const lostHome = (regionId === defSect.regionId && targetTileIndex === defSect.homeTileIndex);
      targetTile.owner = atkSect.id;
      if (targetTile.type === 'sect' && targetTile.sectId === defSect.id) {
        targetTile.type = 'vein'; delete targetTile.sectId;
      }
      plunder = Math.min(defSect.treasury, 300 * atkSect.tier);
      defSect.treasury -= plunder; atkSect.treasury += plunder;

      let summary = `【宗门攻伐·大捷】${atkSect.name}夺取${rName}·${targetTile.name}！${phaseNote}${fallenTxt}`;
      addLog(state.year, 'sect', summary);
      if (!hadBridgeheadOnWin) {
        const bhMsg = `【跨洲桥头堡确立】${atkSect.name}跨洲远征一举攻占${rName}·${targetTile.name}，立稳彼岸根基（后续远征免高额传送阵费与客场折损）！`;
        addLog(state.year, 'sect', bhMsg);
        addChronicle(regionId, bhMsg);
        if (atkSect.regionId !== regionId) {
          const nativeSects = state.sects.filter(s => s.alive && s.regionId === regionId && s.id !== atkSect.id);
          for (const ns of nativeSects) {
            if (!isVassalOrSuzerain(atkSect.id, ns.id)) {
              setSectRelation(atkSect.id, ns.id, '血仇');
            }
          }
          for (let i = 0; i < nativeSects.length; i++) {
            for (let j = i + 1; j < nativeSects.length; j++) {
              setSectRelation(nativeSects[i].id, nativeSects[j].id, '同盟');
            }
          }
          if (nativeSects.length >= 1) {
            const pactMsg = `【护洲同盟】${atkSect.name}跨洲攻陷${rName}·${targetTile.name}，震动全洲！本洲诸宗同仇敌忾共结血仇抗敌同盟！`;
            addLog(state.year, 'sect', pactMsg);
            addChronicle(regionId, pactMsg);
          }
        }
      }

      const remainingTiles = getSectOwnedTiles(defSect.id);
      if (remainingTiles.length === 0) {
        if (!isAnnihilation && !defSect.suzerainId && Math.random() < 0.40) {
          // 最后 1 格战败：40% 概率纳贡臣服保宗
          defSect.suzerainId = atkSect.id;
          targetTile.owner = defSect.id;
          targetTile.type = 'sect';
          targetTile.sectId = defSect.id;
          targetTile.name = defSect.name;
          targetTile.desc = defSect.desc;
          setSectRelation(atkSect.id, defSect.id, '同盟');
          outcomeLabel = `【${defSect.name}】绝境纳贡称臣，成为【${atkSect.name}】附庸`;
          const vasMsg = `【绝境称臣】${defSect.name}最后山门告破之际主动献降纳贡，成为${atkSect.name}附庸国（年贡 25% 净产）保住道统！`;
          addLog(state.year, 'sect', vasMsg);
          addChronicle(regionId, vasMsg);
          summary += `<br><b>${vasMsg}</b>`;
        } else {
          defSect.alive = false;
          if (atkSect.annihilationWarWith === defSect.id) atkSect.annihilationWarWith = null;
          defSect.annihilationWarWith = null;
          defSect.saintChildId = null;
          const survivors = state.npcs.filter(n => n.sectId === defSect.id);
          state.npcs = state.npcs.filter(n => n.sectId !== defSect.id);
          for (const sNpc of survivors) {
            sNpc.sectId = null; sNpc.role = '散修'; sNpc.loyalty = 0; sNpc.isSecludedAncestor = false;
            applyInjury(sNpc, 3);
            sNpc.formerSectTitle = `原${defSect.name}门人（宗门覆灭）`;
            sNpc.ruinedBySectId = atkSect.id;
            const rr = getRandomRogueLocation(regionId);
            sNpc.regionId = rr.regionId; sNpc.tileIndex = rr.tileIndex;
            addBiography(sNpc, `所在${defSect.name}遭${atkSect.name}攻破覆灭，流落散修界。`, true);
            state.rogueNpcs.push(sNpc);
          }
          if (state.player.sectId === defSect.id) {
            state.player.sectId = null; state.player.role = '散修'; applyInjury(state.player, 2);
            addBiography(state.player, `所属${defSect.name}覆灭，重伤沦为散修。`, true);
          }
          rebuildSpatialIndex();
          outcomeLabel = `【${defSect.name}】失尽领土彻底覆灭`;
          if (atkSect.id === state.player.sectId && (state.player.role === '掌门' || state.player.role === '太上长老')) {
            state.player.deterrence = GameUtils.clamp((state.player.deterrence || 0) + 15, 0, 100);
          }
          const ruinMsg = `【宗门覆灭】${defSect.name}失尽领土彻底覆灭，残存 ${survivors.length} 名修士流落【散修名录】！`;
          addLog(state.year, 'sect', ruinMsg); addChronicle(regionId, ruinMsg);
          summary += `<br><b>${ruinMsg}</b>`;
        }
      } else if (lostHome) {
        const newHome = remainingTiles.find(o => o.tile.type === 'vein' && o.regionId === regionId)
          || remainingTiles.find(o => o.regionId === regionId)
          || remainingTiles[0];
        const oldHomeIdx = defSect.homeTileIndex, oldRegion = defSect.regionId;
        defSect.regionId = newHome.regionId; defSect.homeTileIndex = newHome.tileIndex;
        newHome.tile.type = 'sect'; newHome.tile.sectId = defSect.id; newHome.tile.name = defSect.name; newHome.tile.desc = defSect.desc;
        for (const m of state.npcs) {
          if (m.sectId === defSect.id && m.status !== '秘境中' && m.regionId === oldRegion && m.tileIndex === oldHomeIdx) {
            m.regionId = newHome.regionId; m.tileIndex = newHome.tileIndex;
          }
        }
        rebuildSpatialIndex();
        const migMsg = `【山门迁徙】${defSect.name}失守旧山门，退守${getRegionConfig(newHome.regionId).name}重立山门！`;
        addLog(state.year, 'sect', migMsg);
        summary += `<br>${migMsg}`;
      }

      let reasonSummary = '';
      if (isSuppression) reasonSummary = `${atkSect.name}顶尖战力跨至少 2 个大境界形成降维镇压，直接攻克目标。`;
      else reasonSummary = `军团消耗战中攻方终盘战力（${GameUtils.formatNumber(p2Detail.atkFinal)}）压过守方（${GameUtils.formatNumber(p2Detail.defFinal)}）${vanguardBonus > 0 ? '，且有主角随军押阵助力' : ''}，一举夺地！`;

      const warReport = {
        id: GameUtils.nextId('wr'), year: state.year, atkSectId: atkSect.id, defSectId: defSect.id,
        header: { atkName: atkSect.name, defName: defSect.name, regionName: rName, tileName: tileDisplayName, atkWins: true, outcomeLabel },
        phase1: {
          atkRep: atkTopRep ? `${atkTopRep.name}(${GameConfig.REALMS[atkMaxRealm].name})` : '无',
          defRep: defTopRep ? `${defTopRep.name}(${GameConfig.REALMS[defMaxRealm].name})` : '无',
          isSuppression, ancestorWoke, arrayBurnTriggered, note: isSuppression ? phaseNote : '未触发跨 2 阶镇压，进入第二阶段军团对抗'
        },
        phase2: p2Detail,
        phase3: { atkDead: deadWinnerNames, defDead: deadLoserNames, injured: injuredNames, plunder, playerContrib: 0 },
        reasonSummary
      };
      if (atkSect.id === state.player.sectId || defSect.id === state.player.sectId) {
        if (!Array.isArray(state.recentWarReports)) state.recentWarReports = [];
        state.recentWarReports.unshift(warReport);
        if (state.recentWarReports.length > 10) state.recentWarReports.length = 10;
        state.pendingWarReport = warReport;
      }
      return { win: true, summary, warReport };
    } else {
      const summary = `【宗门攻伐·受挫】${atkSect.name}强攻${defSect.name}·${tileDisplayName}被击退！${phaseNote}${fallenTxt}`;
      addLog(state.year, 'sect', summary);

      let reasonSummary = '';
      if (arrayBurnTriggered) reasonSummary = `${defSect.name}引爆护山大阵玉石俱焚，重创攻方顶尖强者并逼退大军。`;
      else if (isSuppression) reasonSummary = `因守方有【${GameConfig.REALMS[defMaxRealm].name}期】大能坐镇（高出至少 2 阶），攻方遭境界镇压大败而归。`;
      else if (p2Detail.allyNames.length > 0 && p2Detail.atkBase >= p2Detail.defBase) reasonSummary = `因敌方盟友（${p2Detail.allyNames.join('、')}）协防叠加护山大阵，攻方虽本土占优仍攻城受挫。`;
      else reasonSummary = `守方凭借护山大阵与守军合力（终盘 ${GameUtils.formatNumber(p2Detail.defFinal)} vs ${GameUtils.formatNumber(p2Detail.atkFinal)}）稳住防线。`;

      const warReport = {
        id: GameUtils.nextId('wr'), year: state.year, atkSectId: atkSect.id, defSectId: defSect.id,
        header: { atkName: atkSect.name, defName: defSect.name, regionName: rName, tileName: tileDisplayName, atkWins: false, outcomeLabel },
        phase1: {
          atkRep: atkTopRep ? `${atkTopRep.name}(${GameConfig.REALMS[atkMaxRealm].name})` : '无',
          defRep: defTopRep ? `${defTopRep.name}(${GameConfig.REALMS[defMaxRealm].name})` : '无',
          isSuppression, ancestorWoke, arrayBurnTriggered, note: isSuppression ? phaseNote : '未触发跨 2 阶镇压，进入第二阶段军团对抗'
        },
        phase2: p2Detail,
        phase3: { atkDead: deadLoserNames, defDead: deadWinnerNames, injured: injuredNames, plunder: 0, playerContrib: 0 },
        reasonSummary
      };
      if (atkSect.id === state.player.sectId || defSect.id === state.player.sectId) {
        if (!Array.isArray(state.recentWarReports)) state.recentWarReports = [];
        state.recentWarReports.unshift(warReport);
        if (state.recentWarReports.length > 10) state.recentWarReports.length = 10;
        state.pendingWarReport = warReport;
      }
      return { win: false, summary, warReport };
    }
  }

  // ================= 坊市、珍宝阁、洞府租赁、委托与副业 =================
  function buyPill(pillId) {
    const p = state.player;
    if (getTile(p.regionId, p.tileIndex).type !== 'market') return { ok: false, msg: '需先移动至坊市地块！' };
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
      addLog(state.year, 'player', `【吞服丹药】花费 ${cost} 灵石购服聚灵丹，修为 +${gain}（${Math.round(jRatio * 100)}%）。${adv}`);
      return { ok: true, msg: `购服聚灵丹成功，修为 +${gain}（增幅 ${Math.round(jRatio * 100)}%）！${adv}` };
    }
    if (resolvedId.startsWith('pojing_')) {
      p.spiritStones -= cost;
      p.pills[resolvedId] = (p.pills[resolvedId] || 0) + 1;
      addLog(state.year, 'player', `【采买灵丹】花费 ${cost} 灵石购得 1 枚${pill.name}。`);
      return { ok: true, msg: `购得<b>${pill.name}</b> 1 枚（现存 ${p.pills[resolvedId]} 枚）！` };
    }
    if (resolvedId === 'wenmai') {
      p.spiritStones -= cost;
      p.pills.wenmai = (p.pills.wenmai || 0) + 1;
      addLog(state.year, 'player', `【采买灵丹】花费 ${cost} 灵石购得 1 枚温脉丹。`);
      return { ok: true, msg: `购得<b>温脉丹</b> 1 枚（现存 ${p.pills.wenmai} 枚，限元婴及以下道伤，每 5 年可服 1 枚）！` };
    }
    if (resolvedId === 'liaoshang') {
      if (p.injuredYears <= 0) return { ok: false, msg: '体魄安康，无需疗伤丹。' };
      p.spiritStones -= cost; clearInjury(p);
      addLog(state.year, 'player', `【服丹疗伤】花费 ${cost} 灵石服下疗伤丹，重伤尽复！`);
      return { ok: true, msg: '服下疗伤丹，重伤年数已清零！' };
    }
    return { ok: false, msg: '未知丹药。' };
  }

  function useWenmaiPill() {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (p.realmIndex > 3) return { ok: false, msg: '化神及以上高阶道伤已触及元神法则，温脉丹药力不足以疗愈，须寻【洗髓灵液 / 补天丹】！' };
    if (!p.pills || (p.pills.wenmai || 0) <= 0) return { ok: false, msg: '你当前未持有【温脉丹】！' };
    if ((p.daoInjury || 0) <= 0) return { ok: false, msg: '你当前并无道伤，无需温养！' };
    const remCd = 5 - (state.year - (p.lastWenmaiYear !== undefined ? p.lastWenmaiYear : -10));
    if (remCd > 0) return { ok: false, msg: `药力尚需沉淀，还需等待 <b>${remCd} 年</b>后方可再服温脉丹！` };

    p.pills.wenmai -= 1;
    p.daoInjury = Math.max(0, p.daoInjury - 1);
    p.lastWenmaiYear = state.year;
    addLog(state.year, 'player', `【温脉化伤】${p.name}服下温脉丹温养道基，缓解 1 层道伤（剩余 ${p.daoInjury} 层）！`);
    saveToStorage();
    return { ok: true, msg: `温润药力流遍紫府，成功缓解 <b>1 层非致命道伤</b>（当前剩余 ${p.daoInjury} 层）！` };
  }

  function getCaveRentCost(tier) {
    const base = tier === 1 ? 3 : (tier === 2 ? 6 : 12);
    return Math.round(base * GameConfig.REALMS[state.player.realmIndex].priceMult);
  }

  function rentCave(regionId, tileIndex, tier) {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (p.regionId !== regionId || p.tileIndex !== tileIndex) return { ok: false, msg: '需亲临该坊市或灵脉地块方可签契租用洞府！' };
    const tile = getTile(regionId, tileIndex);
    if (!tile || (tile.type !== 'market' && tile.type !== 'vein')) return { ok: false, msg: '仅可在【坊市】或【灵脉】地块租用灵气洞府！' };
    if (tile.owner && tile.owner !== p.sectId && getSect(tile.owner) && getSect(tile.owner).affinity < -30) {
      return { ok: false, msg: '敌对宗门领地，岂敢租予你洞府！' };
    }
    const cfg = GameConfig.CAVE_TIERS.find(c => c.tier === tier);
    if (!cfg) return { ok: false, msg: '未知洞府规格。' };
    const cost = getCaveRentCost(tier);
    if (p.spiritStones < cost) return { ok: false, msg: `首年洞府租金需 ${cost} 灵石，当前灵石不足！` };

    p.spiritStones -= cost;
    p.caveRental = { regionId, tileIndex, tier: cfg.tier, name: cfg.name, mult: cfg.mult, yearlyCost: cost };
    addLog(state.year, 'player', `【租用洞府】${p.name}在${getRegionConfig(regionId).name}·${tile.name}租下「${cfg.name}」（修炼×${cfg.mult}，租金 ${cost}/年）。`);
    saveToStorage();
    return { ok: true, msg: `已租用【${cfg.name}】（年租 ${cost} 灵石，身处此地修炼速度 ×${cfg.mult}）！` };
  }

  function cancelCaveRental() {
    const p = state.player;
    if (!p.caveRental) return { ok: false, msg: '当前未租用任何洞府。' };
    const oldName = p.caveRental.name;
    p.caveRental = null;
    saveToStorage();
    return { ok: true, msg: `已退租【${oldName}】，不再扣除洞府年租。` };
  }

  function commissionMarketCraft(craftType) {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (getTile(p.regionId, p.tileIndex).type !== 'market') return { ok: false, msg: '需先抵达【坊市】方能开炉炼丹 / 炼器！' };
    if (p.craftThisYear) return { ok: false, msg: '今年精力已耗在炉火之上，请明年再来委托！' };

    const scale = GameConfig.REALMS[p.realmIndex].priceMult;
    const cost = Math.round((craftType === 'alchemy' ? 120 : 180) * scale);
    if (p.spiritStones < cost) return { ok: false, msg: `开炉材料与租炉费需 ${cost} 灵石，当前不足！` };

    p.spiritStones -= cost;
    p.craftThisYear = true;
    addCombatInsight(4);

    const failProb = GameUtils.clamp(0.28 - (p.combatInsight || 0) * 0.001, 0.12, 0.30);
    if (Math.random() < failProb) {
      const inj = Math.random() < 0.5 ? 1 : 0;
      if (inj > 0) applyInjury(p, inj);
      addLog(state.year, 'player', `【炉毁失手】${p.name}于坊市${craftType === 'alchemy' ? '炼丹' : '炼器'}炸炉，损耗 ${cost} 灵石${inj > 0 ? '并受轻伤 1 年' : ''}。`);
      saveToStorage();
      return { ok: true, msg: `火候差之毫厘导致炸炉！${cost} 灵石灵材化作飞灰${inj > 0 ? '，气血震荡重伤 1 年' : ''}。` };
    }

    if (craftType === 'alchemy') {
      const r = Math.random();
      if (r < 0.38) {
        const key = getPojingKeyForRealm(p.realmIndex);
        p.pills[key] = (p.pills[key] || 0) + 1;
        addLog(state.year, 'player', `【丹成上品】${p.name}炼成 1 枚${GameConfig.PILLS[key].name}！`);
        saveToStorage();
        return { ok: true, msg: `丹炉清香四溢！成功炼出 <b>${GameConfig.PILLS[key].name} ×1</b>！` };
      } else if (r < 0.62) {
        p.pills.wenmai = (p.pills.wenmai || 0) + 1;
        addLog(state.year, 'player', `【丹成上品】${p.name}炼成 1 枚温脉丹！`);
        saveToStorage();
        return { ok: true, msg: `炉火纯青！成丹 <b>温脉丹 ×1</b>（可用于缓解道伤）！` };
      } else {
        const sale = Math.round(cost * GameUtils.randFloat(1.45, 2.10));
        p.spiritStones += sale;
        addLog(state.year, 'player', `【成丹变现】${p.name}炼丹大成在坊市售出，净赚 ${sale - cost} 灵石！`);
        saveToStorage();
        return { ok: true, msg: `炼出一炉上佳灵丹当场拍卖，回款 <b>${sale} 灵石</b>（净赚 ${sale - cost} 灵石）！` };
      }
    } else {
      const tier = p.realmIndex >= 4 ? (Math.random() < 0.05 ? 2 : 1) : (p.realmIndex >= 2 ? (Math.random() < 0.65 ? 1 : 0) : (Math.random() < 0.30 ? 1 : 0));
      if (Math.random() < 0.58) {
        const equip = Math.random() < 0.55 ? createFabao(tier) : createGongfa(tier);
        addToPlayerBag(equip);
        addLog(state.year, 'player', `【神兵出炉】${p.name}耗资锻成 <b>[${equip.gradeName}] ${equip.name}</b>！`);
        saveToStorage();
        return { ok: true, msg: `宝光冲霄！成功铸造出 <b>[${equip.gradeName}] ${equip.name}</b>（已入储物袋）！` };
      } else {
        const sale = Math.round(cost * GameUtils.randFloat(1.50, 2.25));
        p.spiritStones += sale;
        addLog(state.year, 'player', `【定制交付】${p.name}完成坊市重金炼器委托，获款 ${sale} 灵石！`);
        saveToStorage();
        return { ok: true, msg: `定制宝器顺利交割，坊市巨贾打赏 <b>${sale} 灵石</b>（净赚 ${sale - cost}）！` };
      }
    }
  }

  function refreshRogueTasks(force = false) {
    if (!state) return [];
    const p = state.player;
    if (!force && state.rogueTasks && state.rogueTasks.length > 0 && state.year === state.lastRogueTaskYear) return state.rogueTasks;
    const rCfg = getRegionConfig(p.regionId);
    const scale = GameConfig.REALMS[p.realmIndex].priceMult;
    const tasks = [
      { id: GameUtils.nextId('rt'), type: 'escort', title: `护送【${rCfg.market.name}】商队`, desc: '保驾本洲散修商队穿越妖兽山道，报酬丰厚。', rewardStones: Math.round(55 * scale), rewardInsight: 4, dangerPower: Math.round(calcCombatPower(p) * 0.90), completed: false },
      { id: GameUtils.nextId('rt'), type: 'hunt', title: `猎杀【${rCfg.name}】狂暴妖兽`, desc: '斩杀流窜坊市外围的同阶妖兽取其妖丹交差。', rewardStones: Math.round(85 * scale), rewardInsight: 7, dangerPower: Math.round(calcCombatPower(p) * 1.05), completed: false },
      { id: GameUtils.nextId('rt'), type: 'survey', title: '勘探无主偏远灵脉走向', desc: '持罗盘测绘本洲暗灵脉图录卖与商会。', rewardStones: Math.round(40 * scale), rewardInsight: 3, dangerPower: Math.round(calcCombatPower(p) * 0.75), completed: false },
      { id: GameUtils.nextId('rt'), type: 'mercenary', title: '受雇充当宗门外巡客卿', desc: '替本洲宗门临时押阵巡边（高酬高危）。', rewardStones: Math.round(110 * scale), rewardInsight: 9, rewardSuixiShard: Math.random() < 0.45 ? 1 : 0, dangerPower: Math.round(calcCombatPower(p) * 1.15), completed: false }
    ];
    state.rogueTasks = tasks;
    state.lastRogueTaskYear = state.year;
    return state.rogueTasks;
  }

  function completeRogueTask(taskId) {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (getTile(p.regionId, p.tileIndex).type !== 'market') return { ok: false, msg: '需身处【坊市】悬赏榜方可接取与交割散修悬赏！' };
    const task = (state.rogueTasks || []).find(t => t.id === taskId);
    if (!task) return { ok: false, msg: '该悬赏已撤榜。' };
    if (task.completed) return { ok: false, msg: '今年已完成该悬赏。' };
    if (p.injuredYears > 0) return { ok: false, msg: '重伤未愈不宜领赏涉险！' };

    const compBonus = getCompanionCombatSummary(p).bonus;
    const effPow = (calcCombatPower(p) + compBonus) * (1 + (p.combatInsight || 0) * 0.004);
    const rate = GameUtils.clamp(0.55 + (effPow / Math.max(10, task.dangerPower) - 0.85) * 0.50, 0.25, 0.95);
    task.completed = true;
    if (Math.random() < rate) {
      p.spiritStones += task.rewardStones;
      addCombatInsight(task.rewardInsight);
      let extra = '';
      if (task.rewardSuixiShard) { p.suixiShards = (p.suixiShards || 0) + 1; extra = `、<b>洗髓残片 ×1</b>`; }
      addLog(state.year, 'player', `【坊市悬赏】${p.name}完成「${task.title}」，获赏 ${task.rewardStones} 灵石！`);
      saveToStorage();
      return { ok: true, success: true, msg: `悬赏大捷！获得赏金 <b>+${task.rewardStones} 灵石</b>、实战感悟 +${task.rewardInsight}${extra}！` };
    } else {
      const inj = GameUtils.randInt(1, 2);
      applyInjury(p, inj);
      addLog(state.year, 'player', `【悬赏失利】${p.name}接取「${task.title}」失利，挂伤 ${inj} 年。`);
      saveToStorage();
      return { ok: true, success: false, msg: `行动途中遇挫败归，虽未折损性命，却挂上重伤 <b>${inj} 年</b>……` };
    }
  }

  function useXisuiPill(mode) {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!p.pills || (p.pills.xisui || 0) <= 0) return { ok: false, msg: '储物袋中并无【洗髓灵液 / 补天丹】。' };
    if (mode === 'heal') {
      if ((p.daoInjury || 0) <= 0) return { ok: false, msg: '你当前并无永久道伤，无需疗愈！' };
      p.pills.xisui -= 1;
      p.daoInjury -= 1;
      addBiography(p, '炼化洗髓灵液/补天丹，成功祛除 1 层瓶颈道伤。', true);
      addLog(state.year, 'player', `【补天疗道】${p.name}炼化洗髓灵液/补天丹，清除 1 层永久道伤（剩余 ${p.daoInjury} 层）！`);
      saveToStorage();
      return { ok: true, msg: `道基重塑！成功清除 <b>1 层永久道伤</b>（当前剩余 ${p.daoInjury} 层）。` };
    }
    if (mode === 'purify') {
      const order = ['wei', 'zhen', 'yi', 'tian'];
      const curIdx = order.indexOf(p.spiritRoot.tier);
      if (curIdx < 0 || curIdx >= order.length - 1) return { ok: false, msg: '你已是万中无一的天灵根，无法继续提纯！' };
      const nextTier = order[curIdx + 1];
      const oldName = p.spiritRoot.subtypeName;
      p.pills.xisui -= 1;
      p.spiritRoot = createSpiritRoot(nextTier);
      p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));
      addBiography(p, `炼化洗髓灵液/补天丹逆天改命，由${oldName}蜕变为【${p.spiritRoot.subtypeName}】！`, true);
      addLog(state.year, 'player', `【洗髓易筋】${p.name}炼化逆天奇珍，灵根由${oldName}提纯至【${p.spiritRoot.subtypeName}】！`);
      saveToStorage();
      return { ok: true, msg: `逆天改命成功！你的灵根已由 <b>${oldName}</b> 提纯为 <b style="color:${p.spiritRoot.color}">${p.spiritRoot.subtypeName}</b>！` };
    }
    return { ok: false, msg: '未知服用方式。' };
  }

  function buyMarketEquip(stockId) {
    const p = state.player;
    if (getTile(p.regionId, p.tileIndex).type !== 'market') return { ok: false, msg: '需先移动至坊市地块！' };
    const idx = state.marketStock.findIndex(item => item.id === stockId);
    if (idx < 0) return { ok: false, msg: '宝物已售罄。' };
    const item = state.marketStock[idx];
    if (p.spiritStones < item.price) return { ok: false, msg: `灵石不足！需 ${item.price} 灵石。` };
    p.spiritStones -= item.price; state.marketStock.splice(idx, 1); addToPlayerBag(item);
    addLog(state.year, 'player', `【珍宝阁采买】花费 ${item.price} 灵石购入 ${item.gradeName}${item.name}。`);
    return { ok: true, msg: `购得 ${item.gradeName}${item.name}，已存入储物袋！` };
  }

  function equipBagItem(bagIndex) {
    const p = state.player;
    const item = p.bag[bagIndex];
    if (!item) return { ok: false, msg: '物品不存在。' };
    p.bag.splice(bagIndex, 1);
    if (item.kind === 'gongfa') {
      if (p.gongfa) addToPlayerBag(p.gongfa);
      p.gongfa = item;
      p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));
      return { ok: true, msg: `已主修功法：${item.gradeName}${item.name}` };
    } else {
      if (p.fabao) addToPlayerBag(p.fabao);
      p.fabao = item;
      p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));
      const gap = getFabaoTierGap(p, item);
      const warn = gap >= 2
        ? '（💀跨两阶强催：健康时可强行爆发80%加成，战后重伤4~6年+道伤+1+折寿10%，但宝物绝不损毁！）'
        : (gap === 1 ? '（⚠️越阶反噬：发挥50%加成且战后重伤2年！）' : '');
      return { ok: true, msg: `已祭炼本命法宝：${item.gradeName}${item.name}${warn}` };
    }
  }

  function unequipSlot(slot) {
    const p = state.player;
    if (slot === 'gongfa' && p.gongfa) { addToPlayerBag(p.gongfa); p.gongfa = null; return { ok: true }; }
    if (slot === 'fabao' && p.fabao) { addToPlayerBag(p.fabao); p.fabao = null; return { ok: true }; }
    return { ok: false };
  }

  function sellBagItem(bagIndex) {
    const p = state.player;
    if (getTile(p.regionId, p.tileIndex).type !== 'market') return { ok: false, msg: '需位于坊市地块方可出售！' };
    const item = p.bag[bagIndex];
    if (!item) return { ok: false, msg: '物品不存在。' };
    const price = getSellPrice(item); p.bag.splice(bagIndex, 1); p.spiritStones += price;
    return { ok: true, msg: `售出 ${item.gradeName}${item.name}，得 ${price} 灵石。` };
  }

  function sellAllBagItems() {
    const p = state.player;
    if (getTile(p.regionId, p.tileIndex).type !== 'market') return { ok: false, msg: '需位于坊市地块方可出售！' };
    if (p.bag.length === 0) return { ok: false, msg: '储物袋空空如也。' };
    let total = 0; const count = p.bag.length;
    for (const item of p.bag) total += getSellPrice(item);
    p.bag = []; p.spiritStones += total;
    addLog(state.year, 'player', `【坊市清仓】售出 ${count} 件装备，回笼 ${total} 灵石。`);
    return { ok: true, msg: `一键售出 ${count} 件装备，共计获得 ${total} 灵石！` };
  }

  // ================= 修为推进、冲关破境 & 分层秘境 =================
  function addPlayerExp(amount) {
    const p = state.player;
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
          addLog(state.year, 'break', `【瓶颈已至】${p.name}修炼至${GameUtils.formatRealm(p.realmIndex, 3)}，可点击【闭关冲关破境】尝试突破！`);
          break;
        }
      } else break;
    }
    return msg;
  }

  function playerNaturalBreakthrough() {
    const p = state.player;
    if (!p.alive) return { ok: false, title: '已逝', msg: '主角已逝。' };
    if (p.subStage !== 3) return { ok: false, title: '未至瓶颈', msg: '尚未修炼至当前大境界【大圆满】！' };
    if (p.injuredYears > 0) return { ok: false, title: '重伤未愈', msg: `重伤未愈（余 ${p.injuredYears} 年），请先疗伤！` };

    const gate = getBreakthroughGateCheck(p);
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
      const rate = getBreakthroughRate(p, usedPill);
      if (Math.random() < rate) {
        p.ascended = true; p.alive = false; p.deathReason = '渡劫飞升成仙';
        p.breakPity = 0;
        p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));
        addBiography(p, '九霄雷劫散尽，白日飞升成仙！', true);
        addChronicle(p.regionId, `【白日飞升】${p.name}引动九霄雷劫功成飞升，留名九州仙史！`);
        addLog(state.year, 'break', `【飞升成仙】${p.name}白日飞升，名留九州仙史！`);
        inscribeHallOfFame(p);
        saveToStorage();
        return { ok: true, ascended: true, title: '渡劫飞升', msg: `九天雷劫轰然落下（成功率 <b>${Math.round(rate * 100)}%</b>），你以无上道基硬撼天劫，终得白日飞升（已铭刻【万古仙碑】）！` };
      } else {
        if (p.fabao && p.fabao.tier >= 2 && p.fabao.affix && p.fabao.affix.id === 'substitute') {
          const brokenName = p.fabao.name;
          p.fabao = null;
          const lifeLoss = Math.max(50, Math.round(GameConfig.REALMS[p.realmIndex].lifespan * 0.25));
          applyInjury(p, 8);
          p.age += lifeLoss;
          p.daoInjury = (p.daoInjury || 0) + 2;
          addLog(state.year, 'danger', `【渡劫炸宝保命】${p.name}渡劫失败！仙品替身符【${brokenName}】炸碎代死，重伤 8 年、道伤 +2 并折寿 ${lifeLoss} 年！`);
          if (p.age >= p.lifespan) {
            p.alive = false; p.deathReason = '渡劫炸宝保命后寿元耗尽坐化';
            recordDeathReport({ killerName: '九霄雷劫', killerRealmText: '飞升天劫', killerSectName: '天地法则', reason: p.deathReason });
            inscribeHallOfFame(p);
          }
          saveToStorage();
          return { ok: true, title: '渡劫受挫 · 仙宝替死', msg: `九霄飞升天劫毁天灭地（成功率 <b>${Math.round(rate * 100)}%</b>）！幸得仙品替身符【${brokenName}】炸碎代死保命，然已重伤 <b>8 年</b>、道伤 <b>+2</b>、折寿 <b>${lifeLoss} 年</b>！` };
        }
        p.alive = false; p.deathReason = '九霄飞升天劫下形神俱灭';
        recordDeathReport({ killerName: '九霄飞升天劫', killerRealmText: '飞升天劫', killerSectName: '天地法则', reason: p.deathReason });
        addBiography(p, '强渡九霄飞升天劫失败，形神俱灭。', true);
        addChronicle(p.regionId, `【天劫陨落】大乘巨擘「${p.name}」引动飞升天劫失败，在九霄雷火中形神俱灭！`);
        addLog(state.year, 'danger', `【渡劫陨落】${p.name}渡劫失败，在九霄雷劫下形神俱灭！`);
        inscribeHallOfFame(p);
        saveToStorage();
        return { ok: true, title: '渡劫陨落 · 形神俱灭', msg: '九霄雷劫倾泻而下，你未备仙品替身符护道，终究在天威下形神俱灭……' };
      }
    }

    const rate = getBreakthroughRate(p, usedPill);
    stepOneYear({ skipSeclusionChecks: true, isExpeditionYear: true, activityMode: 'seclusion', skipAdventureCheck: true, skipBottleneckInterrupt: true, skipSave: true });
    if (!p.alive) { saveToStorage(); return { ok: true, title: '寿元耗尽', msg: '冲关途中寿元耗尽坐化……' }; }

    if (Math.random() < rate) {
      p.realmIndex += 1; p.subStage = 0; p.exp = 0; p.daoInjury = 0; p.breakPity = 0;
      p.julingUsedInSub = false;
      p.lifespan = GameConfig.REALMS[p.realmIndex].lifespan;
      if (p.realmIndex >= 4 && !p.nextTribulationYear) {
        p.nextTribulationYear = state.year + (p.realmIndex >= 6 ? 1000 : 400);
      } else if (p.realmIndex >= 6 && p.nextTribulationYear) {
        p.nextTribulationYear = Math.max(p.nextTribulationYear, state.year + 1000);
      }
      p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));
      const newRealmName = GameConfig.REALMS[p.realmIndex].name;
      addBiography(p, `闭关冲关成功，晋入【${newRealmName}期】。`, true);
      if (p.realmIndex >= 6) addChronicle(p.regionId, `【大能出世】${p.name}破境踏入${newRealmName}期，震动${getRegionConfig(p.regionId).name}！`);
      if (!p.fatedRivalId || !getNpcById(p.fatedRivalId)) assignFatedRival(false);

      let promoteMsg = '';
      if (p.sectId) {
        const sect = getSect(p.sectId);
        if (sect && checkSectTierPromotion(sect)) {
          promoteMsg = `<br><b>【宗门晋升】</b>【${sect.name}】实耗底蕴并满足领土与强者门槛，成功晋升为【${sect.tierName}】！`;
        }
      }

      addLog(state.year, 'break', `【冲关破境】${p.name}闭关破境成功（成功率 ${Math.round(rate * 100)}%），晋入【${GameUtils.formatRealm(p.realmIndex, 0)}】！`);
      saveToStorage();
      return { ok: true, title: '闭关破境成功！', msg: `灵力贯通天地桥（成功率 <b>${Math.round(rate * 100)}%</b>${usedPill ? `，含${GameConfig.PILLS[pojingKey].name}+20%` : ''}${gate.daoMarksCost > 0 ? `，耗道韵 ${gate.daoMarksCost} 枚` : ''}）！<br>晋入 <b>${GameUtils.formatRealm(p.realmIndex, 0)}</b>，旧有道伤尽消，寿元延至 <b>${p.lifespan} 年</b>！${promoteMsg}` };
    } else {
      const injYrs = GameUtils.randInt(2, 4);
      const lossRatio = p.realmIndex <= 1 ? 0.06 : (p.realmIndex <= 3 ? 0.10 : 0.15);
      const ageCost = Math.max(4, Math.round(GameConfig.REALMS[p.realmIndex].lifespan * lossRatio));
      p.age += ageCost; applyInjury(p, injYrs); p.daoInjury = (p.daoInjury || 0) + 1;
      if (p.realmIndex < 3) {
        p.breakPity = Math.min(0.18, Number(((p.breakPity || 0) + 0.06).toFixed(2)));
      } else {
        p.breakPity = 0;
      }
      addLog(state.year, 'player', `【冲关失败】${p.name}冲关失败，重伤 ${injYrs} 年、道伤 +1（现${p.daoInjury}层）、折寿 ${ageCost} 年${p.realmIndex < 3 ? '（积淀 +6%）' : ''}。`);
      if (p.age >= p.lifespan) {
        p.alive = false; p.deathReason = '强行冲关破境失败，重伤耗尽寿元';
        recordDeathReport({ killerName: '心魔反噬', killerRealmText: GameUtils.formatRealm(p.realmIndex, p.subStage), killerSectName: '破境心劫', reason: p.deathReason });
        inscribeHallOfFame(p);
      }
      saveToStorage();
      return { ok: true, title: '冲关破境失败', msg: `真元反噬（成功率 <b>${Math.round(rate * 100)}%</b>），冲关失败！挂上重伤 <b>${injYrs} 年</b>、叠加 <b>1 层道伤（-15%）</b>、折寿 <b>${ageCost} 年</b>（${Math.round(lossRatio * 100)}%消耗）${p.realmIndex < 3 ? `，冲关积淀提升至 <b>+${Math.round(p.breakPity * 100)}%</b>` : ''}！` };
    }
  }

  function playerExploreSecretLayer(layerIdx, options = {}) {
    const p = state.player;
    if (!p.alive) return { ok: false, title: '已逝', msg: '主角已逝。' };
    if (p.injuredYears > 0) return { ok: false, title: '重伤未愈', msg: `尚在重伤之中（余 ${p.injuredYears} 年），请先疗伤！` };
    const tile = getTile(p.regionId, p.tileIndex);
    if (!tile || tile.type !== 'secret') return { ok: false, title: '未在秘境', msg: '请先移动至任一大洲的【秘境】地块！' };
    const layer = GameConfig.SECRET_LAYERS[layerIdx];
    if (!layer) return { ok: false, title: '无效层级', msg: '层级不存在。' };

    const isTrainOnly = Boolean(options.trainOnly);

    // 外围淬体锻炼模式：纯磨砺体魄，绝不触发夺宝冲突、不掉异宝（设层级体质天花板）
    if (isTrainOnly) {
      stepOneYear({ skipSeclusionChecks: true, isExpeditionYear: true, activityMode: 'expedition', skipAdventureCheck: true, skipBottleneckInterrupt: true, skipSave: true });
      if (!p.alive) { saveToStorage(); return { ok: true, title: '大限已至', msg: '秘境淬体途中寿元耗尽……' }; }
      const trainPhyCaps = [1.10, 1.20, 1.32, 1.50];
      const layerPhyCap = trainPhyCaps[layerIdx] || 1.10;
      const expGain = capHighRealmAdvExp(p, Math.max(8, Math.round(GameUtils.randInt(layer.expRange[0], layer.expRange[1]) * 0.45)));
      const adv = addPlayerExp(expGain);
      addCombatInsight(4 + layerIdx * 2);
      const oldPhy = p.physique || 1.0;
      let phyMsg = '';
      if (oldPhy >= layerPhyCap) {
        phyMsg = `此层秘境灵压已难再助你打磨体魄（本层淬体上限 <b>${layerPhyCap.toFixed(2)}×</b>），仅得灵机感悟。`;
      } else {
        const gainPhy = Math.max(0.01, Number((layer.physiqueGain || 0.02).toFixed(2)));
        p.physique = Number(Math.min(layerPhyCap, oldPhy + gainPhy).toFixed(2));
        phyMsg = `借此地灵压潜心锤炼筋骨（避开夺宝深处，未遇劫修），体质稳步提升至 <b>${p.physique.toFixed(2)}×</b>（本层上限 ${layerPhyCap.toFixed(2)}×）！`;
      }
      addLog(state.year, 'player', `【秘境淬体】${p.name}于${tile.name}（${layer.name}）外围潜心锻炼，修为 +${expGain}，当前体质 ${p.physique.toFixed(2)}×。`, 'minor');
      saveToStorage();
      return { ok: true, title: `${tile.name} · ${layer.name}淬体锻炼`, msg: `${phyMsg}<br>收获修为 <b>+${expGain}</b>、实战感悟 <b>+${4 + layerIdx * 2}</b>。${adv}` };
    }

    // 同场 PvE 夺宝冲突判定：降低遇劫频次(16%)，剔除同门/高阶尊严者(≥3阶非穷凶极恶不抢低阶)，同门在侧产生威慑
    if (!options.skipConflict) {
      const localNpcs = getNpcsAtLocation(p.regionId, p.tileIndex);
      const sameSectGuards = p.sectId
        ? localNpcs.filter(n => !n.isSecludedAncestor && (n.injuredYears || 0) === 0 && (n.sectId === p.sectId || getSectRelation(p.sectId, n.sectId) === '同盟'))
        : [];
      const visitors = localNpcs.filter(n => {
        if (!n || n.isSecludedAncestor || (n.injuredYears || 0) > 0 || p.companionIds.includes(n.id)) return false;
        if (n.relations && n.relations.enemyIds && n.relations.enemyIds.includes('player')) return false;
        // 同门/同盟绝不会主动抢劫自家师兄弟
        if (p.sectId && n.sectId && (n.sectId === p.sectId || getSectRelation(p.sectId, n.sectId) === '同盟')) return false;
        // 跨 ≥3 个大境界的高阶大能，除非穷凶极恶（morality <= -70 或 血榜通缉 >= 80 或 极贫魔散修），否则不自降身价抢小修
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

    const sect = p.sectId ? getSect(p.sectId) : null;
    const gainMult = sect ? sect.secretGainMult : 1.0;
    const riskMult = sect ? sect.secretRiskMult : 1.0;
    const shareMult = options.shareMult !== undefined ? options.shareMult : 1.0;
    const safetyMult = options.safetyMult !== undefined ? options.safetyMult : 1.0;

    // stepOneYear 会将 secretFatigue -1；此处提前记录并在结束后 +1
    stepOneYear({ skipSeclusionChecks: true, isExpeditionYear: true, activityMode: 'expedition', skipAdventureCheck: true, skipBottleneckInterrupt: true, skipSave: true });
    if (!p.alive) { saveToStorage(); return { ok: true, title: '大限已至', msg: '秘境历练途中寿元耗尽……' }; }

    p.secretFatigue = (p.secretFatigue || 0) + 1;
    const fatigue = p.secretFatigue;
    const dropScale = fatigue >= 2 ? Math.max(0.10, 1 - (fatigue - 1) * 0.30) : 1.0;
    const fatigueRiskMult = fatigue >= 2 ? (1 + (fatigue - 1) * 0.85) : 1.0;

    addCombatInsight(8 + layerIdx * 4);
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
      if (p.fabao && p.fabao.affix.id === 'substitute') {
        const broken = p.fabao.name;
        const maxLayerSub = p.fabao.tier >= 2 ? 3 : (p.fabao.tier === 1 ? 2 : 1);
        p.fabao = null;
        if (layerIdx <= maxLayerSub) {
          applyInjury(p, 4);
          addLog(state.year, 'player', `【替身保命】${p.name}在${tile.name}·${layer.name}遇绝杀险境，本命法宝【${broken}】代死碎裂，两手空空逃出！`);
          saveToStorage();
          return { ok: true, title: '替身符代死脱险！', msg: `遭遇灭顶杀劫，本命法宝「${broken}」替身符炸碎替死，重伤 <b>4 年</b>仓皇逃回地面（未获任何战利品）！` };
        }
      }
      p.alive = false; p.deathReason = `贪功强闯${tile.name}（${layer.name}）陨落`;
      recordDeathReport({ killerName: `${tile.name}禁制`, killerRealmText: layer.name, killerSectName: '上古秘境', reason: p.deathReason });
      addLog(state.year, 'danger', `【秘境陨落】${p.name}闯入${tile.name}·${layer.name}遭绝境灭杀！`);
      saveToStorage();
      return { ok: true, title: '秘境陨落', msg: `你在【${tile.name} · ${layer.name}】遭遇不可抵挡的凶险，身死道消……` };
    }

    const notes = [];
    if (fatigue >= 2) notes.push(`⚠️ 秘境煞气缠身（连闯 ${fatigue} 层未散），掉宝率降至 <b>${Math.round(dropScale * 100)}%</b>，禁制反噬倍增！`);
    if (roll < deathProb + injuryProb) {
      const inj = layerIdx >= 2 ? GameUtils.randInt(2, 4) : GameUtils.randInt(1, 2);
      applyInjury(p, inj); notes.push(`探索途中遭遇妖兽禁制围攻，挂上重伤 <b>${inj} 年</b>。`);
      if (isUnderRealmDeep) {
        addLog(state.year, 'player', `【秘境负伤空归】${p.name}未达推荐境界强闯${tile.name}（${layer.name}），重伤逃出且未得战利品。`);
        saveToStorage();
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
    const rCfgSecret = getRegionConfig(p.regionId);
    const secTreas = rCfgSecret ? (rCfgSecret.secretTreasures || (rCfgSecret.secretTreasures = { xianItems: 0, xisuiPills: 0 })) : null;
    if (layerIdx >= 2 && secTreas && secTreas.xisuiPills > 0 && Math.random() < (layerIdx === 3 ? 0.65 : 0.40) * dropScale) {
      secTreas.xisuiPills -= 1;
      p.pills.xisui = (p.pills.xisui || 0) + 1;
      notes.push(`✨ <b>【异宝夺珍】</b>你在秘境深处抢先夺得天地孕育之 <b>【洗髓灵液 / 补天丹】 ×1</b>！`);
      addChronicle(p.regionId, `【异宝落主】${p.name}于${tile.name}深处夺得天地孕育的【洗髓灵液 / 补天丹】！`);
    } else if (layer.xisuiChance > 0 && Math.random() < layer.xisuiChance * dropScale) {
      p.pills.xisui = (p.pills.xisui || 0) + 1;
      notes.push(`✨ 奇珍出世！寻得逆天奇宝 <b>【洗髓灵液 / 补天丹】 ×1</b>！`);
    }

    if (layerIdx >= 2 && secTreas && secTreas.xianItems > 0 && Math.random() < (layerIdx === 3 ? 0.70 : 0.45) * dropScale) {
      secTreas.xianItems -= 1;
      const xItem = Math.random() < 0.5 ? createGongfa(2) : createFabao(2);
      addToPlayerBag(xItem);
      notes.push(`✨ <b>【仙品出世】</b>夺得秘境孕育的仙家至宝 <b>[${xItem.gradeName}] ${xItem.name}</b>（已入储物袋）！`);
      addChronicle(p.regionId, `【仙品落主】${p.name}自${tile.name}夺得秘境孕育之[${xItem.gradeName}]${xItem.name}！`);
    } else if (Math.random() < layer.equipChance * dropScale * shareMult) {
      let tier = layer.equipTiers[GameUtils.randInt(0, layer.equipTiers.length - 1)];
      if (layerIdx === 3 && Math.random() < 0.03) tier = 2;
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

    addLog(state.year, 'player', `【秘境历练】${p.name}探索${tile.name}（${layer.name}），收获 ${stones} 灵石与修为 +${expGain}（煞气 ${fatigue}）。`);
    saveToStorage();
    return { ok: true, title: `${tile.name} · ${layer.name}归来`, msg: `收获灵石 <b>${stones}</b> 枚、修为 <b>+${expGain}</b>、历练感悟 <b>+${8 + layerIdx * 4}</b>。${adv}${notes.length > 0 ? '<br>' + notes.join('<br>') : ''}` };
  }

  function resolveSecretConflict(conflict, choiceIdx) {
    const p = state.player;
    if (!conflict || !p.alive) return { title: '秘境风波', msg: '风波已平。' };
    const layerIdx = conflict.layerIdx;
    const visitor = getNpcById(conflict.visitorId || (conflict.visitor && conflict.visitor.id)) || conflict.visitor;
    if (!visitor) {
      const delve = playerExploreSecretLayer(layerIdx, { skipConflict: true });
      return { title: `秘境探索 · ${delve.title}`, msg: `原拦路修士已先行遁走，你顺利独探此层：<br>${delve.msg}` };
    }
    if (choiceIdx === 1) {
      addLog(state.year, 'player', `【秘境避锋】${p.name}主动退避「${visitor.name}」，未入深处争抢机缘。`);
      return { title: '让宝避战 · 安然退走', msg: `你不愿节外生枝，向「${visitor.name}」拱手示意后悄然退回秘境入口。` };
    }
    if (choiceIdx === 2) {
      const bond = getNpcBond(visitor.id);
      if (Math.abs(p.morality - visitor.morality) <= 60 || bond >= 20) {
        p.npcBonds[visitor.id] = GameUtils.clamp(bond + 10, -100, 100);
        const delve = playerExploreSecretLayer(layerIdx, { skipConflict: true, shareMult: 0.75, safetyMult: 0.70 });
        return { title: `联手平分 · ${delve.title}`, msg: `你与「${visitor.name}」约定联手共探、平分所获（好感 +10，风险大幅降低）！<br>${delve.msg}` };
      }
      // 道不同不相为谋，翻脸动手
      const battleRes = resolveDuel(visitor, p, true);
      if (battleRes.outcomeType === 'player_dead') { p.alive = false; p.deathReason = `秘境邀约平分未成遭${visitor.name}反手格杀`; inscribeHallOfFame(p); saveToStorage(); }
      else if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') { handleNpcKilledByPlayer(visitor); }
      return { fought: true, title: '合谋破裂 · 秘境交锋', enemy: visitor, battleRes };
    }

    // choiceIdx === 0: 强夺退敌
    const battleRes = resolveDuel(p, visitor, true);
    if (battleRes.outcomeType === 'player_dead') {
      p.alive = false; p.deathReason = `在秘境与${visitor.name}夺宝死斗身陨`;
      inscribeHallOfFame(p); saveToStorage();
      return { fought: true, title: '夺宝身陨', enemy: visitor, battleRes };
    }
    if (battleRes.winner && battleRes.winner.id === 'player') {
      if (battleRes.outcomeType === 'killed') battleRes.lootInfo = handleNpcKilledByPlayer(visitor);
      const delve = playerExploreSecretLayer(layerIdx, { skipConflict: true });
      battleRes.aftermath = (battleRes.aftermath || '') + `<br><b>扫清拦路敌后深入秘境：</b>${delve.msg}`;
    }
    return { fought: true, title: `秘境夺宝战 · ${visitor.name}`, enemy: visitor, battleRes };
  }

  function exploreWilderness(regionId, tileIndex) {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (p.regionId !== regionId || p.tileIndex !== tileIndex) return { ok: false, msg: '需先移动至该地块方可探索！' };
    if (p.exploredThisYear) return { ok: false, msg: '今年已在此处搜寻过一番。' };
    const tile = getTile(regionId, tileIndex);
    p.exploredThisYear = true;
    addCombatInsight(3);

    const roll = Math.random();
    const mult = GameConfig.REALMS[p.realmIndex].priceMult;
    if (roll < 0.22) {
      return { ok: true, adventureEvent: buildAdventureInstance('wild') };
    } else if (roll < 0.40) {
      // 荒野遇险（妖兽偷袭或散修伏击）
      const localHostile = getNpcsAtLocation(regionId, tileIndex).find(n => !n.isSecludedAncestor && (n.morality <= -35 || n.relations.enemyIds.includes('player')));
      if (localHostile) {
        const bRes = resolveDuel(localHostile, p, false);
        addLog(state.year, 'player', `【荒野遇敌】${p.name}在${tile.name}搜寻时撞上恶修「${localHostile.name}」交手一场！`);
        return { ok: true, fought: true, enemy: localHostile, battleRes: bRes, msg: `荒野探索惊动了恶修「${localHostile.name}」！` };
      }
      applyInjury(p, 1);
      addLog(state.year, 'player', `【荒野遇险】${p.name}在${tile.name}踏入残缺妖兽毒沼，轻伤 1 年。`);
      return { ok: true, msg: `你在【${tile.name}】误触荒野凶兽巢穴毒障，负伤退出（重伤 <b>1 年</b>）！` };
    } else if (roll < 0.72) {
      const stones = Math.round(GameUtils.randInt(30, tile.type === 'vein' ? 95 : 65) * Math.max(1, mult * 0.55));
      p.spiritStones += stones;
      addLog(state.year, 'player', `【荒野寻宝】${p.name}在${tile.name}收获 ${stones} 灵石。`);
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
    const p = state.player;
    const recent = state.recentAdventures || [];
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
    state.recentAdventures = recent;

    const regionName = getRegionConfig(p.regionId).name;
    const aliveSects = state.sects.filter(s => s.alive);
    const pickedSect = aliveSects.length > 0 ? aliveSects[GameUtils.randInt(0, aliveSects.length - 1)] : null;
    const sectName = pickedSect ? pickedSect.name : '古修散脉';

    const deadIds = Object.keys(state.knownNames || {}).filter(id => id !== 'player' && !getNpcById(id));
    const deadName = deadIds.length > 0 ? state.knownNames[deadIds[GameUtils.randInt(0, deadIds.length - 1)]] : '某位陨落老怪';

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
    const p = state.player;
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
    const dropTier = p.realmIndex >= 4 ? (Math.random() < 0.05 ? 2 : 1) : (p.realmIndex >= 2 ? (Math.random() < 0.65 ? 1 : 0) : (Math.random() < 0.28 ? 1 : 0));
    const ctxSect = advInstance.context.sectId ? getSect(advInstance.context.sectId) : null;
    const isPassChoice = choice && choice.alignment === 'neutral' && morDelta === 0 && cost === 0 && choiceIdx === advInstance.choices.length - 1;

    if (isPassChoice && advInstance.choices.length >= 3) {
      saveToStorage();
      return { title: advInstance.title, msg: '你未曾涉险，守心静气安然收手。' };
    }

    addCombatInsight(6);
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
      if (fateRoll < 0.55) {
        const item = Math.random() < 0.5 ? createGongfa(dropTier) : createFabao(dropTier);
        addToPlayerBag(item);
        const bonusExp = capHighRealmAdvExp(p, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * 0.20));
        const adv = addPlayerExp(bonusExp);
        let xisuiNote = '';
        if (Math.random() < 0.004) { p.pills.xisui = (p.pills.xisui || 0) + 1; xisuiNote = ' 并意外获赠 <b>【洗髓灵液 / 补天丹】 ×1</b>！'; }
        const daoNote = rollAdvDaoMark();
        msg = `此次抉择大获机缘！收获 <b>[${item.gradeName}] ${item.name}</b>（已入储物袋），悟得修为 <b>+${bonusExp}</b>${morTxt}。${adv}${xisuiNote}${daoNote}`;
        addBiography(p, `于${advInstance.context.regionName}事件中得获${item.gradeName}${item.name}。`);
      } else if (fateRoll < 0.85) {
        p.physique = Number(Math.min(1.50, p.physique + 0.02).toFixed(2));
        if (ctxSect && ctxSect.alive && choice.alignment === 'good') {
          ctxSect.affinity = GameUtils.clamp(ctxSect.affinity + 15, -100, 100);
          msg = `善举赢得回报！<b>${ctxSect.name}</b>对你心生好感（宗门好感 +15），体魄淬炼 +0.02${morTxt}！`;
        } else {
          msg = `气血道基有所沉淀，体质微获淬炼 +0.02${morTxt}！`;
        }
      } else {
        if (Math.random() < 0.45) { applyInjury(p, 1); msg = `事态有变不慎受损（重伤 <b>1 年</b>），灵石白白损耗${morTxt}。`; }
        else msg = `细查方知虚有其表，灵石空耗${morTxt}……`;
      }
    } else if (choice && choice.alignment === 'evil') {
      if (fateRoll < 0.62) {
        const stones = Math.round(GameUtils.randInt(70, 140) * scale);
        p.spiritStones += stones;
        const item = Math.random() < 0.55 ? createFabao(dropTier) : createGongfa(dropTier);
        addToPlayerBag(item);
        const daoNote = rollAdvDaoMark();
        msg = `掠夺煞威得手！夺得 <b>${stones} 灵石</b> 与 <b>[${item.gradeName}] ${item.name}</b>${morTxt}。${daoNote}`;
        addBiography(p, `于${advInstance.title}狠辣夺宝，获${item.gradeName}${item.name}。`);
      } else {
        const inj = GameUtils.randInt(1, 3); applyInjury(p, inj);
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
        const inj = 1; applyInjury(p, inj);
        msg = `仗义出手虽受微创（重伤 1 年），但问心无愧${morTxt}。`;
      }
    } else {
      if (fateRoll < 0.52) {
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
        applyInjury(p, 1);
        msg = `探索途中惊动古阵余威，受了轻伤（重伤 <b>1 年</b>）退回${morTxt}。`;
      }
    }
    saveToStorage();
    return { title: advInstance.title + ' · 机缘揭晓', msg };
  }

  // ================= 第五阶段主动压迫事件结算 =================
  function getOppressionCooldownLen(realmIndex) {
    if (realmIndex <= 1) return GameUtils.randInt(5, 8);
    if (realmIndex <= 3) return GameUtils.randInt(12, 18);
    return GameUtils.randInt(25, 45);
  }

  function resolveWealthAmbush(ambushEvent, choiceIdx) {
    const p = state.player;
    const robberId = ambushEvent && (ambushEvent.robberId || (ambushEvent.robber && ambushEvent.robber.id));
    const robber = robberId ? getNpcById(robberId) : (ambushEvent ? ambushEvent.robber : null);
    if (!robber) return { fought: false, title: '劫路风波已平', msg: '拦路劫修已不知去向，虚惊一场。' };
    if (choiceIdx === 0) {
      // 交出指定法宝或 50% 灵石买命
      let lostDesc = '';
      if (p.fabao) {
        lostDesc = `交出本命法宝【${p.fabao.gradeName}${p.fabao.name}】`;
        p.fabao = null;
      } else {
        const lost = Math.floor(p.spiritStones * 0.5);
        p.spiritStones -= lost;
        lostDesc = `交出 ${lost} 灵石买命`;
      }
      if (!p.relations.enemyIds.includes(robber.id)) p.relations.enemyIds.push(robber.id);
      p.npcBonds[robber.id] = -100;
      addBiography(p, `遭${robber.name}截道劫掠，被迫${lostDesc}，誓雪此耻！`, true);
      addLog(state.year, 'player', `【怀璧屈辱】${p.name}遭${robber.name}截道，被迫${lostDesc}保命！`);
      saveToStorage();
      return { fought: false, title: '屈辱买命 · 来日方长', msg: `你忍辱${lostDesc}，${robber.name}得意放行。你已将其名字刻入血仇列传！` };
    } else if (choiceIdx === 1) {
      // 搬出靠山威慑
      const sect = p.sectId ? getSect(p.sectId) : null;
      const master = p.relations.masterId ? getNpcById(p.relations.masterId) : null;
      let backingPower = 0;
      let backingName = '';
      if (sect && sect.tier >= 2) { backingPower += sect.tier * 25; backingName = `${sect.name}`; }
      if (master && master.realmIndex > robber.realmIndex) { backingPower += (master.realmIndex - robber.realmIndex) * 35; backingName += (backingName ? '与师尊' : '师尊') + master.name; }
      const rate = GameUtils.clamp(0.15 + backingPower * 0.01 - (robber.realmIndex - p.realmIndex) * 0.15, 0.08, 0.90);
      if (backingName && Math.random() < rate) {
        addLog(state.year, 'player', `【名号震慑】${p.name}搬出${backingName}威名，吓退截道恶徒${robber.name}！`);
        saveToStorage();
        return { fought: false, title: '名号震慑 · 宵小退避', msg: `你冷声报出【${backingName}】名号，${robber.name}神色一凛权衡利弊后，终究拱手退去！` };
      }
      // 威慑失败 -> 激怒开战
      const battleRes = resolveDuel(p, robber, true, { allowHomeDefense: true });
      if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
        const li = handleNpcKilledByPlayer(robber);
        battleRes.lootInfo = li; battleRes.aftermath = li.extraMsg;
      } else if (battleRes.outcomeType === 'player_dead') {
        p.alive = false; p.deathReason = `怀璧其罪遭${robber.name}截道格杀`;
        if (state.lastDeathReport) state.lastDeathReport.reason = p.deathReason;
      }
      saveToStorage();
      return { fought: true, title: '威慑失败 · 生死血战', enemy: robber, battleRes };
    } else {
      const battleRes = resolveDuel(p, robber, true, { allowHomeDefense: true });
      if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
        const li = handleNpcKilledByPlayer(robber);
        battleRes.lootInfo = li; battleRes.aftermath = li.extraMsg;
      } else if (battleRes.outcomeType === 'player_dead') {
        p.alive = false; p.deathReason = `怀璧其罪与${robber.name}死战力竭而亡`;
        if (state.lastDeathReport) state.lastDeathReport.reason = p.deathReason;
      }
      saveToStorage();
      return { fought: true, title: '宁死不屈 · 血战到底', enemy: robber, battleRes };
    }
  }

  function resolveSectDraft(draftEvent, accept) {
    const p = state.player;
    const sect = getSect(p.sectId);
    const isForceBreak = accept === 'force_break';
    const atkSectId = draftEvent && (draftEvent.atkSectId || (draftEvent.atkSect && draftEvent.atkSect.id));
    const defSectId = draftEvent && (draftEvent.defSectId || (draftEvent.defSect && draftEvent.defSect.id));
    const atkSect = atkSectId ? getSect(atkSectId) : (draftEvent ? draftEvent.atkSect : null);
    const defSect = defSectId ? getSect(defSectId) : (draftEvent ? draftEvent.defSect : null);
    const vanguardId = draftEvent && (draftEvent.vanguardId || (draftEvent.vanguard && draftEvent.vanguard.id));
    const vanguard = vanguardId ? getNpcById(vanguardId) : (draftEvent ? draftEvent.vanguard : null);
    const tileIdx = draftEvent && typeof draftEvent.tileIdx === 'number' ? draftEvent.tileIdx : -1;
    if (!accept) {
      if (sect) {
        const pen = (draftEvent && draftEvent.inSeclusion) ? -25 : -40;
        sect.affinity = GameUtils.clamp(sect.affinity + pen, -100, 100);
        if (sect.affinity < -30) sect.blacklisted = true;
      }
      if (draftEvent && draftEvent.inSeclusion) {
        let warSummary = '';
        if (atkSect && defSect && atkSect.alive && defSect.alive && tileIdx >= 0) {
          const wRes = executeSectWar(atkSect, defSect, atkSect.regionId, tileIdx, 0);
          warSummary = `<br><b>前线战报：</b>${wRes.summary}`;
        }
        addLog(state.year, 'sect', `【闭关未成拒召】${p.name}因行功紧要未能破关驰援，宗门好感 -25，前线照常开战。`);
        saveToStorage();
        return { fought: false, title: '闭关未成 · 拒召留守', msg: `你因功法行至紧要关头未能强行破关，宗门虽颇有微词（好感度 <b>-25</b>），但未夺你职位。${warSummary}` };
      }
      if (p.role === '太上长老' || p.role === '长老') { p.role = '弟子'; p.demotedCooldown = 10; }
      else if (p.role !== '掌门') { p.sectId = null; p.role = '散修'; }
      let warSummary = '';
      if (atkSect && defSect && atkSect.alive && defSect.alive && tileIdx >= 0) {
        const wRes = executeSectWar(atkSect, defSect, atkSect.regionId, tileIdx, 0);
        warSummary = `<br><b>前线战报：</b>${wRes.summary}`;
      }
      addLog(state.year, 'sect', `【抗命拒召】${p.name}拒绝宗门征召，好感 -40 并遭降职/逐出，前线照常开战！`);
      saveToStorage();
      return { fought: false, title: '抗命拒召 · 宗门寒心', msg: `你临阵退缩拒绝出战，宗门好感度 <b>-40</b>，职位被剥夺（若原为弟子则直接逐出山门）！${warSummary}` };
    }

    if (!vanguard) {
      return { fought: false, title: '前线休兵', msg: '敌军先锋已撤回营寨，此番战事暂歇。' };
    }
    if (isForceBreak) p._tempCombatMult = 0.85;
    const battleRes = resolveDuel(p, vanguard, true);
    if (isForceBreak) {
      delete p._tempCombatMult;
      if (p.alive) applyInjury(p, 1);
    }
    const tierScale = sect ? (sect.tier === 1 ? 0.25 : (sect.tier === 2 ? 0.60 : 1.0)) : 1.0;
    const warContrib = Math.max(5, Math.round(100 * tierScale));
    let warBonusMsg = '';
    if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
      const li = handleNpcKilledByPlayer(vanguard, { isDraftBattle: true });
      const pKey = getPojingKeyForRealm(p.realmIndex);
      p.pills[pKey] = (p.pills[pKey] || 0) + 1;
      if (p.sectId) p.sectContribution = (p.sectContribution || 0) + warContrib;
      addCombatInsight(12);
      battleRes.lootInfo = li;
      warBonusMsg = `<br>${isForceBreak ? '你强行破关导致气血小损（战后轻伤 1 年），仍' : '你'}斩将夺旗大振军威，额外获赏 <b>${GameConfig.PILLS[pKey].name} ×1</b>${p.sectId ? ` 及<b>战功贡献 +${warContrib}</b>` : ''}！军团士气大振，随你一同开赴前线！`;
      if (atkSect && defSect && atkSect.alive && defSect.alive && tileIdx >= 0) {
        launchExpedition({ sectId: atkSect.id, targetSectId: defSect.id, regionId: atkSect.regionId, targetTile: tileIdx, mission: 'attack', withPlayer: true });
      }
    } else if (battleRes.outcomeType === 'player_dead') {
      p.alive = false; p.deathReason = `奉${sect ? sect.name : '宗门'}征召出战，阵前战死`;
      inscribeHallOfFame(p);
    } else {
      addCombatInsight(8);
      if (isForceBreak) warBonusMsg = '<br>（强行破关行功受损，战后气血震荡重伤 1 年）';
      if (atkSect && defSect && atkSect.alive && defSect.alive && tileIdx >= 0) {
        launchExpedition({ sectId: atkSect.id, targetSectId: defSect.id, regionId: atkSect.regionId, targetTile: tileIdx, mission: 'attack', withPlayer: true });
      }
    }
    p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));
    battleRes.aftermath = (battleRes.aftermath || '') + warBonusMsg;
    saveToStorage();
    return { fought: true, title: '宗门征召 · 阵前斗将', enemy: vanguard, battleRes };
  }

  function resolveSectTournament(tourneyEvent, accept) {
    const p = state.player;
    const sect = getSect(p.sectId);
    const opponentId = tourneyEvent && (tourneyEvent.opponentId || (tourneyEvent.opponent && tourneyEvent.opponent.id));
    const opponent = opponentId ? getNpcById(opponentId) : (tourneyEvent ? tourneyEvent.opponent : null);
    if (!accept) {
      if (sect) sect.affinity = GameUtils.clamp(sect.affinity - 15, -100, 100);
      addLog(state.year, 'sect', `【缺席大比】${p.name}闭门不出缺席宗门大比，宗门好感 -15。`);
      saveToStorage();
      return { fought: false, title: '缺席宗门大比', msg: '你避而不战，门中长老颇有微词（宗门好感 -15）。' };
    }
    if (!opponent) {
      return { fought: false, title: '大比轮空', msg: '原定对手未能赴会，本届宗门大比你自动轮空。' };
    }
    const battleRes = resolveDuel(p, opponent, false);
    addCombatInsight(10);
    if (battleRes.winner && battleRes.winner.id === 'player') {
      const reward = Math.round(80 * GameConfig.REALMS[p.realmIndex].priceMult);
      p.spiritStones += reward;
      const pKey = getPojingKeyForRealm(p.realmIndex);
      p.pills[pKey] = (p.pills[pKey] || 0) + 1;
      const tierScale = sect ? (sect.tier === 1 ? 0.25 : (sect.tier === 2 ? 0.60 : 1.0)) : 1.0;
      const tContrib = Math.max(5, Math.round(60 * tierScale));
      if (p.sectId) p.sectContribution = (p.sectContribution || 0) + tContrib;
      if (sect) sect.affinity = GameUtils.clamp(sect.affinity + 15, -100, 100);
      battleRes.aftermath = `大比拔得头筹！宗门赐下 <b>${reward} 灵石</b>、<b>${GameConfig.PILLS[pKey].name} ×1</b>${p.sectId ? ` 与<b>宗门贡献 +${tContrib}</b>` : ''}，好感度 +15！`;
      addLog(state.year, 'player', `【宗门大比夺魁】${p.name}击败同门${opponent.name}，获赏 ${reward} 灵石、${GameConfig.PILLS[pKey].name} 及贡献 +${tContrib}！`);
    } else {
      battleRes.aftermath = '虽败犹荣，实战历练感悟仍获 +10 提升。';
    }
    p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));
    saveToStorage();
    return { fought: true, title: `宗门大比 · 切磋${opponent.name}`, enemy: opponent, battleRes };
  }

  function resolveSectTournamentHost(tourneyEvent, choiceIdx) {
    const p = state.player;
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { title: '宗门大比', msg: '宗门已不存在。' };
    if (choiceIdx === 0) {
      const contrib = sect.tier === 3 ? 60 : (sect.tier === 2 ? 25 : 10);
      p.sectContribution = (p.sectContribution || 0) + contrib;
      addCombatInsight(6);
      sect.affinity = GameUtils.clamp((sect.affinity || 0) + 8, -100, 100);
      const disciples = getSectMembers(sect.id, false).filter(m => m.role === '弟子' && m.subStage < 3);
      for (const d of disciples.slice(0, 6)) {
        d.exp += Math.round(GameConfig.REALMS[d.realmIndex].expPerSub * 0.12);
      }
      addLog(state.year, 'player', `【大比演法】${p.name}亲临宗门大比指点弟子，获贡献 +${contrib}、感悟 +6、宗门亲密 +8！`);
      saveToStorage();
      return { title: '大比圆满 · 亲临演法', msg: `你亲自登台演示道法、指点门下弟子斗法破绽，宗门弟子受益良多！<br>获宗门贡献 <b>+${contrib}</b>、实战感悟 <b>+6</b>、宗门亲密度 <b>+8</b>。` };
    }
    if (choiceIdx === 1) {
      const cost = Math.round(60 * GameConfig.REALMS[p.realmIndex].priceMult);
      if (p.spiritStones < cost) {
        return { title: '灵石不足', msg: `私库灵石不足 ${GameUtils.formatNumber(cost)} 枚，未能赐下彩头。` };
      }
      p.spiritStones -= cost;
      sect.affinity = GameUtils.clamp((sect.affinity || 0) + 12, -100, 100);
      const members = getSectMembers(sect.id, false).filter(m => !m.isSecludedAncestor);
      for (const m of members) m.loyalty = GameUtils.clamp((m.loyalty || 50) + 6, 0, 100);
      addLog(state.year, 'player', `【大比赐赏】${p.name}自掏 ${GameUtils.formatNumber(cost)} 灵石赐作大比彩头，全宗忠诚 +6、亲密 +12！`);
      saveToStorage();
      return { title: '大比圆满 · 豪赐彩头', msg: `你慷慨解囊赐下 <b>${GameUtils.formatNumber(cost)} 灵石</b>作为大比彩头，全宗门人归心！<br>全宗忠诚度 <b>+6</b>、宗门亲密度 <b>+12</b>。` };
    }
    addLog(state.year, 'player', `【大比清修】${p.name}令执事主持本届大比，自身于静室潜修未出。`);
    saveToStorage();
    return { title: '静室清修', msg: '本届宗门大比由座下执事顺遂主持完毕，你静心参悟大道未沾俗务。' };
  }

  function resolveBountyHunter(bountyEvent, payDouble) {
    const p = state.player;
    const hunterId = bountyEvent && (bountyEvent.hunterId || (bountyEvent.hunter && bountyEvent.hunter.id));
    const hunter = hunterId ? getNpcById(hunterId) : (bountyEvent ? bountyEvent.hunter : null);
    if (!hunter) return { fought: false, title: '血榜缉拿暂退', msg: '缉拿使因故未曾现身，此番风波暂且平息。' };
    const cost = bountyEvent.doubleCost;
    const jointAllyObjs = Array.isArray(bountyEvent.jointAllyIds)
      ? bountyEvent.jointAllyIds.map(id => getNpcById(id)).filter(Boolean)
      : (Array.isArray(bountyEvent.jointAllies) ? bountyEvent.jointAllies : []);
    const jointNames = Array.isArray(bountyEvent.jointAllyNames) ? bountyEvent.jointAllyNames : jointAllyObjs.map(a => a.name);
    const runJointDuel = () => {
      if (bountyEvent.isJointAssault) hunter._tempCombatMult = 1.45;
      try {
        const res = resolveDuel(hunter, p, true, { allowHomeDefense: true });
        if (bountyEvent.isJointAssault && res && res.affixNotes) {
          res.affixNotes.unshift(`⚔️ <b>【结阵合击 +45%】</b>${hunter.name}携同道${jointNames.length > 0 ? `「${jointNames.join('、')}」` : ''}结阵合围（主战战力 ×1.45）！`);
        }
        return res;
      } finally {
        delete hunter._tempCombatMult;
      }
    };
    const sendHuntersHome = () => {
      const allH = [hunter, ...jointAllyObjs];
      for (const hObj of allH) {
        if (hObj && getNpcById(hObj.id) && hObj.sectId) {
          const hs = getSect(hObj.sectId);
          if (hs) { hObj.regionId = hs.regionId; hObj.tileIndex = hs.homeTileIndex; }
        }
      }
      rebuildSpatialIndex();
    };
    if (payDouble) {
      if (p.spiritStones < cost) {
        const battleRes = runJointDuel();
        if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
          const li = handleNpcKilledByPlayer(hunter);
          p.bountyDeterrence = (p.bountyDeterrence || 0) + 1;
          battleRes.lootInfo = li; battleRes.aftermath = `灵石不足强行血战！${li.extraMsg}`;
          sendHuntersHome();
        } else if (battleRes.outcomeType === 'player_dead') {
          p.alive = false; p.deathReason = `天机血榜登名，灵石不足拒缴赏金遭${hunter.name}${bountyEvent.isJointAssault ? '等结阵围剿' : ''}格杀`;
          if (state.lastDeathReport) state.lastDeathReport.reason = p.deathReason;
          inscribeHallOfFame(p);
        } else {
          sendHuntersHome();
        }
        saveToStorage();
        return { fought: true, title: '灵石不足 · 血战缉拿者', enemy: hunter, battleRes };
      }
      p.spiritStones -= cost;
      p.bounty = Math.max(0, (p.bounty || 0) - 80);
      sendHuntersHome();
      addLog(state.year, 'player', `【破财消灾】${p.name}缴纳 ${cost} 灵石买通天机血榜缉拿使${hunter.name}，悬赏暂消。`);
      saveToStorage();
      return { fought: false, title: '破财消灾 · 暂避血榜', msg: `你忍痛献上 <b>${cost} 灵石</b>，${hunter.name}冷笑收下灵石转身离去（悬赏煞气减少 80）。` };
    }
    const battleRes = runJointDuel();
    if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
      const li = handleNpcKilledByPlayer(hunter);
      p.bountyDeterrence = (p.bountyDeterrence || 0) + 1;
      battleRes.lootInfo = li;
      if (p.bountyDeterrence >= 3) {
        p.bounty = 0; p.bountyDeterrence = 0;
        battleRes.aftermath = `${li.extraMsg}<br><b style="color:var(--gold-bright);">煞威滔天！连斩 3 名天机血榜缉拿使后无人再敢揭榜，天机阁被迫将你的血榜通缉彻底抹除（悬赏清零）！</b>`;
        addLog(state.year, 'player', `【煞威清榜】${p.name}连斩强敌煞威震天，天机阁被迫撤除其血榜悬赏！`);
      } else {
        p.bounty = (p.bounty || 0) + 25;
        battleRes.aftermath = `${li.extraMsg}<br><b style="color:var(--crimson-text);">反杀缉拿使震动天机阁，悬赏煞气 +25（现 ${p.bounty}），煞威积累 ${p.bountyDeterrence}/3（满 3 可震慑清榜）！</b>`;
      }
      sendHuntersHome();
    } else if (battleRes.outcomeType === 'player_dead') {
      p.alive = false; p.deathReason = `天机血榜通缉，遭${hunter.name}格杀伏诛`;
      if (state.lastDeathReport) state.lastDeathReport.reason = p.deathReason;
      inscribeHallOfFame(p);
    } else {
      sendHuntersHome();
    }
    p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));
    saveToStorage();
    return { fought: true, title: '血战到底 · 拒捕血榜', enemy: hunter, battleRes };
  }

  function resolveProactiveApprentice(ev, accept) {
    const p = state.player;
    const candId = ev && (ev.candidateId || (ev.candidate && ev.candidate.id) || ev.npcId);
    const cand = candId ? getNpcById(candId) : null;
    if (!accept || !cand) {
      return { ok: true, title: '婉拒拜师', msg: '你自顾潜心大道，婉拒了此番拜师之请。' };
    }
    if (p.relations.apprenticeIds.length >= 3) return { ok: false, msg: '亲传弟子已满 3 名上限！' };
    cand.relations.masterId = 'player';
    p.relations.apprenticeIds.push(cand.id);
    p.npcBonds[cand.id] = Math.max(getNpcBond(cand.id), 65);
    cand.regionId = p.regionId; cand.tileIndex = p.tileIndex;
    addBiography(p, `接受「${cand.name}」（${cand.spiritRoot.subtypeName}）慕名拜师，收其为亲传弟子。`, true);
    addBiography(cand, `慕名拜入${p.name}门下，成为其亲传弟子。`, true);
    addLog(state.year, 'player', `【慕名拜师】${cand.name}（${cand.spiritRoot.subtypeName}）千里来投，正式拜入${p.name}门下！`);
    saveToStorage();
    return { ok: true, title: '喜收高徒', msg: `「<b>${cand.name}</b>」（${cand.spiritRoot.subtypeName} · ${GameUtils.formatRealm(cand.realmIndex, cand.subStage)}）拜入你的门下（${p.relations.apprenticeIds.length}/3）！` };
  }

  function resolveProactiveMaster(ev, accept, joinMasterSect = true) {
    const p = state.player;
    const masterId = ev && (ev.masterId || (ev.master && ev.master.id) || ev.npcId);
    const master = masterId ? getNpcById(masterId) : null;
    if (!accept || !master) {
      return { ok: true, title: '婉言谢绝', msg: '你心念自由仙途，婉言谢绝了前辈收徒厚意。' };
    }
    if (p.relations.masterId) return { ok: false, msg: '你已有师尊在世。' };
    p.relations.masterId = master.id;
    master.relations.apprenticeIds.push('player');
    p.npcBonds[master.id] = Math.max(getNpcBond(master.id), 65);
    const gifTier = master.realmIndex >= 5 ? (Math.random() < 0.35 ? 2 : 1) : (master.realmIndex >= 2 ? 1 : 0);
    const gif = Math.random() < 0.5 ? createGongfa(gifTier) : createFabao(gifTier);
    addToPlayerBag(gif);

    let sectJoinNote = '';
    const masterSect = master.sectId ? getSect(master.sectId) : null;
    if (joinMasterSect && masterSect && masterSect.alive && p.sectId !== masterSect.id) {
      if (p.sectId) {
        leaveSect(false, true);
      }
      // 洗白新宗门黑名单并将好感至少拉回正值 20，防止刚入师门就被本宗追杀
      masterSect.blacklisted = false;
      masterSect.affinity = Math.max(masterSect.affinity || 0, 20);
      p.sectId = masterSect.id;
      p.role = '弟子';
      p.loyalty = Math.max(p.loyalty || 80, 80);
      p.sectContribution = 0;
      rerankSect(masterSect.id, true);
      refreshSectTasks(true);
      sectJoinNote = `<br>并随师尊一并拜入【<b>${masterSect.name}</b>】（已授「${p.role}」之位，过往宗门芥蒂已由师尊做主一笔勾销）！`;
      addLog(state.year, 'sect', `【随师入宗】${p.name}拜入${master.name}门下并自动加入【${masterSect.name}】，任「${p.role}」！`);
    }

    addBiography(p, `得${master.name}（${GameUtils.formatRealm(master.realmIndex, master.subStage)}）爱才收徒，赐下${gif.gradeName}${gif.name}${sectJoinNote ? `并随师入【${masterSect.name}】` : ''}。`, true);
    addBiography(master, `见${p.name}资质惊艳，爱才收为亲传弟子。`, true);
    addLog(state.year, 'player', `【大能收徒】${master.name}爱才心切，收${p.name}为徒并赐下[${gif.gradeName}] ${gif.name}！`);
    saveToStorage();
    return { ok: true, title: '拜入名师', msg: `「<b>${master.name}</b>」（${GameUtils.formatRealm(master.realmIndex, master.subStage)}）正式收你为亲传弟子，修炼速度 +12%，并获见面厚礼 <b>[${gif.gradeName}] ${gif.name}</b>（已入储物袋）！${sectJoinNote}` };
  }

  function getNpcVisitRescuePreview(ev) {
    const p = state && state.player;
    if (!p || !ev) return null;
    const npc = getNpcById(ev.npcId || (ev.npc && ev.npc.id));
    const foe = getNpcById(ev.foeId || (ev.foe && ev.foe.id)) || ev.foe;
    if (!npc || !foe) return null;
    const gap = foe.realmIndex - p.realmIndex;
    const foePow = calcCombatPower(foe);
    const curTile = getTile(p.regionId, p.tileIndex);
    const ownerSect = curTile && curTile.owner ? getSect(curTile.owner) : null;
    const isFriendlyTile = Boolean(ownerSect && ownerSect.alive && (
      ownerSect.id === p.sectId || ownerSect.suzerainId === 'player' ||
      (p.sectId && (isVassalOrSuzerain(p.sectId, ownerSect.id) || getSectRelation(p.sectId, ownerSect.id) === '同盟'))
    ));
    let arrayEst = null;
    if (isFriendlyTile) {
      const jd = computeJointDefenseAtTile(p.regionId, p.tileIndex, ownerSect.id, foe.realmIndex, foe);
      const playerWithComp = calcCombatPower(p) + getCompanionCombatSummary(p).bonus;
      const totalEst = Math.round(playerWithComp * (jd.arrayMult || 1.0)) + jd.jointPower;
      arrayEst = {
        ownerSectName: ownerSect.name,
        defenderCount: jd.count,
        arrayMult: jd.arrayMult,
        totalEst,
        foePow,
        dangerous: totalEst < foePow * 0.85 || (foe.realmIndex - p.realmIndex >= 2 && !(isCombatTileArray(curTile) && jd.count >= 3 && jd.arrayMult > 1.0))
      };
    }
    const stoneCost = Math.round(40 * GameConfig.REALMS[p.realmIndex].priceMult);
    const pillKey = ['pojing_low', 'pojing_mid', 'pojing_high', 'pojing_supreme', 'wenmai'].find(k => (p.pills && p.pills[k] > 0)) || null;
    return { gap, foePow, arrayEst, stoneCost, pillKey, pillName: pillKey ? GameConfig.PILLS[pillKey].name : null };
  }

  function resolveNpcVisitChoice(ev, acceptOrAction) {
    const p = state.player;
    const npc = ev ? (getNpcById(ev.npcId || (ev.npc && ev.npc.id))) : null;
    if (!npc || !p.alive) return { title: '故人造访', msg: '故人已飘然离去。' };
    if (ev.visitType === 'gift_talk') {
      if (!acceptOrAction) return { title: '谢客清修', msg: `你传音谢客，${npc.name}留下几句保重话语后离去。` };
      const stones = Math.round(45 * GameConfig.REALMS[p.realmIndex].priceMult);
      p.spiritStones += stones;
      addCombatInsight(5);
      p.npcBonds[npc.id] = GameUtils.clamp(getNpcBond(npc.id) + 10, -100, 100);
      let extra = '';
      if (Math.random() < 0.40) { p.suixiShards = (p.suixiShards || 0) + 1; extra = '、<b>洗髓残片 ×1</b>'; }
      addLog(state.year, 'player', `【故人论道】${npc.name}登门造访，赠灵石 ${stones} 并切磋论道（好感 +10、感悟 +5）。`);
      saveToStorage();
      return { title: `故人雅集 · ${npc.name}`, msg: `与${npc.name}把茶论道半日，获赠灵石 <b>+${stones}</b>${extra}、实战感悟 <b>+5</b>、好感 <b>+10</b>！` };
    }
    if (ev.visitType === 'rescue') {
      const foe = getNpcById(ev.foeId || (ev.foe && ev.foe.id)) || ev.foe || createNpc({ sectId: null, realmIndex: Math.min(7, Math.max(0, npc.realmIndex)), subStage: GameUtils.randInt(0, 2), customMorality: -65, regionId: p.regionId, tileIndex: p.tileIndex });
      const gap = foe.realmIndex - p.realmIndex;

      // 高阶境界鸿沟（>= 2 阶）：严禁强迫单挑，走 3 条合理出路 ('escort' | 'array' | 'apologize')
      if (gap >= 2 || typeof acceptOrAction === 'string') {
        const action = typeof acceptOrAction === 'string' ? acceptOrAction : (acceptOrAction ? 'escort' : 'apologize');
        if (action === 'escort') {
          const preview = getNpcVisitRescuePreview({ npcId: npc.id, foeId: foe.id });
          let costMsg = '';
          if (preview && preview.pillKey && p.pills[preview.pillKey] > 0) {
            p.pills[preview.pillKey] -= 1;
            costMsg = `1 枚【${preview.pillName}】`;
          } else {
            const sCost = preview ? preview.stoneCost : Math.round(40 * GameConfig.REALMS[p.realmIndex].priceMult);
            if (p.spiritStones < sCost) {
              return { retry: true, title: '灵石与丹药不足', msg: `手头暂无可用丹药，且掩护灵石不足 ${GameUtils.formatNumber(sCost)} 枚！请改选其他途径。` };
            }
            p.spiritStones -= sCost;
            costMsg = `${GameUtils.formatNumber(sCost)} 灵石`;
          }
          applyInjury(npc, 1);
          const bondGain = GameUtils.randInt(10, 15);
          p.npcBonds[npc.id] = GameUtils.clamp(getNpcBond(npc.id) + bondGain, -100, 100);
          addLog(state.year, 'player', `【掩护脱险】${p.name}耗费 ${costMsg}助重创的${npc.name}隐匿遁走避开强敌，情义 +${bondGain}！`);
          saveToStorage();
          return { title: `接应脱险 · ${npc.name}`, msg: `你果断动用 <b>${costMsg}</b>替${npc.name}稳住伤势并布下障眼遁符，助其安全避开追杀！${npc.name}深感雪中送炭之情（好感 <b>+${bondGain}</b>）。` };
        }
        if (action === 'array') {
          const battleRes = resolveDuel(p, foe, true, { allowHomeDefense: true });
          if (battleRes.outcomeType === 'player_dead') {
            p.alive = false; p.deathReason = `呼唤大阵庇护${npc.name}时仍遭强敌${foe.name}格杀`;
            inscribeHallOfFame(p); saveToStorage();
            return { fought: true, title: '护友陨落', enemy: foe, battleRes };
          }
          if (battleRes.winner && battleRes.winner.id === 'player') {
            if (battleRes.outcomeType === 'killed') {
              if (state.rogueNpcs.some(r => r.id === foe.id) || state.npcs.some(n => n.id === foe.id)) {
                battleRes.lootInfo = handleNpcKilledByPlayer(foe);
              }
            }
            p.npcBonds[npc.id] = GameUtils.clamp(getNpcBond(npc.id) + 25, -100, 100);
            battleRes.aftermath = (battleRes.aftermath || '') + `<br><b>依托大阵强撼强敌！${npc.name}感激涕零（好感 +25）！</b>`;
            addLog(state.year, 'player', `【大阵护友】${p.name}借宗门大阵击退追杀${npc.name}的强敌，情义大增 +25！`);
          }
          saveToStorage();
          return { fought: true, title: `大阵合围 · ${foe.name}`, enemy: foe, battleRes };
        }
        // 'apologize' 诚恳告罪
        applyInjury(npc, 2);
        const isSinister = (npc.morality || 0) < -20;
        const pen = isSinister ? GameUtils.randInt(10, 15) : (Math.random() < 0.5 ? 5 : 0);
        p.npcBonds[npc.id] = GameUtils.clamp(getNpcBond(npc.id) - pen, -100, 100);
        addLog(state.year, 'player', `【量力辞援】面对高出两阶以上的追兵，${p.name}诚恳向${npc.name}告罪未敢盲目送死（好感 ${pen > 0 ? `-${pen}` : '未降'}）。`);
        saveToStorage();
        return {
          title: isSinister ? '心生嫌隙' : '坦诚相谅',
          msg: isSinister
            ? `你实言相告实力悬殊难敌强仇，性格阴戾的${npc.name}虽勉强脱身却仍迁怒于你（好感 <b>-${pen}</b>）。`
            : `双方修为鸿沟太大，${npc.name}通情达理地理解你的处境并未强求（好感 ${pen > 0 ? `<b>-${pen}</b>` : '<b>无损</b>'}）。`
        };
      }

      // 同阶/高 1 阶拒绝：按普通拒援小幅降好感（-15）
      if (!acceptOrAction) {
        applyInjury(npc, 3);
        const curBond = getNpcBond(npc.id);
        p.npcBonds[npc.id] = GameUtils.clamp(curBond - 15, -100, 100);
        addLog(state.year, 'player', `【辞谢赴援】你婉拒驰援${npc.name}，双方好感 -15。`);
        saveToStorage();
        return { title: '辞谢出战 · 情义受损', msg: `你闭门未出，${npc.name}负伤脱逃后对你颇感失望（好感 <b>-15</b>）。` };
      }
      // 同阶/高 1 阶联手迎敌：求援者以伤残 60%~70% 战力并肩参战
      const allyRatio = GameUtils.randFloat(0.60, 0.70);
      const allyContrib = Math.max(1, Math.round(calcCombatPower(npc) * allyRatio));
      const battleRes = resolveDuel(p, foe, true, {
        allowHomeDefense: true,
        rescueAlly: { npc, contrib: allyContrib, ratioPct: Math.round(allyRatio * 100) }
      });
      if (battleRes.outcomeType === 'player_dead') {
        p.alive = false; p.deathReason = `驰援${npc.name}时遭截杀身亡`;
        inscribeHallOfFame(p); saveToStorage();
        return { fought: true, title: '赴援陨落', enemy: foe, battleRes };
      }
      if (battleRes.winner && battleRes.winner.id === 'player') {
        if (battleRes.outcomeType === 'killed') {
          if (state.rogueNpcs.some(r => r.id === foe.id) || state.npcs.some(n => n.id === foe.id)) {
            battleRes.lootInfo = handleNpcKilledByPlayer(foe);
          } else {
            const lootStones = Math.round((30 + foe.realmIndex * 45) * GameConfig.REALMS[foe.realmIndex].priceMult * 0.35);
            p.spiritStones += lootStones; p.kills += 1;
            battleRes.lootInfo = { lootStones, lootedItems: [] };
          }
        }
        p.npcBonds[npc.id] = GameUtils.clamp(getNpcBond(npc.id) + 25, -100, 100);
        battleRes.aftermath = (battleRes.aftermath || '') + `<br><b>并肩破敌！${npc.name}对你感激涕零（好感 +25）！</b>`;
        addLog(state.year, 'player', `【并肩破敌】${p.name}与${npc.name}联手击退恶修，情义大增 +25！`);
      }
      saveToStorage();
      return { fought: true, title: `并肩破敌 · ${foe.name}`, enemy: foe, battleRes };
    }
    // 'outing' 同游邀约（55% 机缘获益 · 25% 骗局/毒障风险 · 20% 劫修伏击或恶意同游反水）
    if (!acceptOrAction) return { title: '婉拒同游', msg: `你以潜修要紧为由婉拒了${npc.name}的同游之邀。` };
    const outingRoll = Math.random();
    if (outingRoll < 0.55) {
      const stones = Math.round(60 * GameConfig.REALMS[p.realmIndex].priceMult);
      const expGain = capHighRealmAdvExp(p, Math.max(15, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * 0.14)));
      p.spiritStones += stones;
      const adv = addPlayerExp(expGain);
      p.npcBonds[npc.id] = GameUtils.clamp(getNpcBond(npc.id) + 12, -100, 100);
      addLog(state.year, 'player', `【携手同游】${p.name}与${npc.name}结伴巡游黑市/奇地，共获 ${stones} 灵石与修为 +${expGain}。`);
      saveToStorage();
      return { title: `结伴同游 · ${npc.name}`, msg: `你与${npc.name}携手探访秘会集市，收获 <b>${stones} 灵石</b>、修为 <b>+${expGain}</b>、好感 <b>+12</b>！${adv}` };
    }
    if (outingRoll < 0.80) {
      if (Math.random() < 0.50) {
        const loss = Math.min(p.spiritStones, Math.round(45 * GameConfig.REALMS[p.realmIndex].priceMult));
        p.spiritStones -= loss;
        addLog(state.year, 'player', `【黑市踩坑】${p.name}与${npc.name}同游时误购赝品秘宝，白白亏损 ${loss} 灵石。`);
        saveToStorage();
        return { title: `黑市失算 · ${npc.name}`, msg: `二人在地下黑市走眼买到伪劣残宝，令你平白亏损 <b>${loss} 灵石</b>！` };
      } else {
        const inj = GameUtils.randInt(1, 2);
        applyInjury(p, inj);
        addLog(state.year, 'player', `【奇地触禁】${p.name}与${npc.name}探访古迹误触残阵毒障，挂上重伤 ${inj} 年。`);
        saveToStorage();
        return { title: `古迹毒障 · 负伤而归`, msg: `探访途中误触古修毒瘴禁制，护体灵光震碎，身负重伤 <b>${inj} 年</b>！` };
      }
    }
    // 20% 遭遇劫修伏击（若来访者阴险且好感 < 70，有概率趁火打劫反水）
    const isBetrayal = (npc.morality || 0) < -30 && getNpcBond(npc.id) < 70 && Math.random() < 0.55;
    const enemy = isBetrayal
      ? npc
      : createNpc({ sectId: null, realmIndex: Math.min(7, p.realmIndex), subStage: GameUtils.randInt(0, 3), customMorality: -75, regionId: p.regionId, tileIndex: p.tileIndex });
    if (!isBetrayal) { registerKnownName(enemy); state.rogueNpcs.push(enemy); rebuildSpatialIndex(); }
    else {
      p.npcBonds[npc.id] = -100;
      if (!npc.relations.enemyIds.includes('player')) npc.relations.enemyIds.push('player');
      if (!p.relations.enemyIds.includes(npc.id)) p.relations.enemyIds.push(npc.id);
    }
    const bRes = resolveDuel(enemy, p, true, { allowHomeDefense: true });
    if (bRes.outcomeType === 'killed' && bRes.winner.id === 'player') {
      bRes.lootInfo = handleNpcKilledByPlayer(enemy);
    } else if (bRes.outcomeType === 'player_dead') {
      p.alive = false;
      p.deathReason = isBetrayal ? `轻信恶修${npc.name}同游邀约，遭其半途偷袭陨落` : `与${npc.name}同游途中遭劫修${enemy.name}伏击身亡`;
      inscribeHallOfFame(p);
    }
    addLog(state.year, isBetrayal ? 'danger' : 'player', isBetrayal ? `【同游反水】${npc.name}竟图谋不轨趁机暴起发难！` : `【同游遇伏】与${npc.name}同游途中突遇劫修「${enemy.name}」伏击！`);
    saveToStorage();
    return { fought: true, title: isBetrayal ? `故人反水 · ${npc.name}` : `同游遇伏 · ${enemy.name}`, enemy, battleRes: bRes };
  }

  // ================= 按年结算核心引擎（支撑 25,000 年长周期稳定推演） =================
  function assignSectGarrisons(sect) {
    if (!sect || !sect.alive) return;
    const allMembers = getSectMembers(sect.id, false);
    if (allMembers.length === 0) return;
    const busyExpIds = new Set();
    for (const exp of (state.expeditions || [])) {
      if (exp.leaderId) busyExpIds.add(exp.leaderId);
      for (const mid of (exp.memberIds || [])) busyExpIds.add(mid);
    }
    const outerTiles = getSectOwnedTiles(sect.id).filter(o => o.regionId === sect.regionId && o.tileIndex !== sect.homeTileIndex);
    const outerSet = new Set(outerTiles.map(o => o.tileIndex));

    for (const m of allMembers) {
      if (m.status === '秘境中' || m.status === '远征中' || m.status === '闭关中' || busyExpIds.has(m.id)) continue;
      if (m.isSecludedAncestor || m.role === '掌门') {
        m.regionId = sect.regionId;
        m.tileIndex = sect.homeTileIndex;
        continue;
      }
      if (m.regionId === sect.regionId && m.tileIndex !== sect.homeTileIndex && !outerSet.has(m.tileIndex)) {
        m.tileIndex = sect.homeTileIndex;
      }
    }
    if (outerTiles.length === 0) return;

    const homeMinKeep = Math.ceil(allMembers.length * 0.40);
    const idlePool = allMembers.filter(m => !m.isSecludedAncestor && m.role !== '掌门' && m.status !== '秘境中' && m.status !== '远征中' && m.status !== '闭关中' && !busyExpIds.has(m.id));
    const atHomePool = idlePool.filter(m => m.regionId === sect.regionId && m.tileIndex === sect.homeTileIndex);
    const awayCount = allMembers.filter(m => m.regionId !== sect.regionId || m.tileIndex !== sect.homeTileIndex).length;
    let maxMovable = Math.max(0, allMembers.length - homeMinKeep - awayCount);
    if (maxMovable <= 0 || atHomePool.length === 0) return;

    const isLeadCapable = m => (m.role === '长老' || m.role === '太上长老' || m.realmIndex >= 2);
    for (const ot of outerTiles) {
      if (maxMovable <= 0 || atHomePool.length === 0) break;
      const stationed = idlePool.filter(m => m.regionId === sect.regionId && m.tileIndex === ot.tileIndex);
      if (!stationed.some(isLeadCapable)) {
        atHomePool.sort((a, b) => (isLeadCapable(b) ? 1 : 0) - (isLeadCapable(a) ? 1 : 0) || b.realmIndex - a.realmIndex);
        const lead = atHomePool.shift();
        if (lead) {
          lead.regionId = sect.regionId;
          lead.tileIndex = ot.tileIndex;
          maxMovable--;
          stationed.push(lead);
        }
      }
      const needDisc = Math.max(0, 1 - stationed.filter(m => !isLeadCapable(m)).length);
      for (let d = 0; d < needDisc && maxMovable > 0 && atHomePool.length > 0; d++) {
        const dIdx = atHomePool.findIndex(m => !isLeadCapable(m));
        const pick = dIdx >= 0 ? atHomePool.splice(dIdx, 1)[0] : atHomePool.shift();
        if (pick) {
          pick.regionId = sect.regionId;
          pick.tileIndex = ot.tileIndex;
          maxMovable--;
        }
      }
    }
  }

  function stepOneYear(options = {}) {
    const p = state.player;
    if (!p.alive) return { interrupted: true, reason: 'dead' };
    if (!options.skipSnapshot) recordHistorySnapshot();
    const activityMode = options.activityMode || (options.isExpeditionYear ? 'expedition' : 'idle');
    const effMode = options.isExpeditionYear ? 'expedition' : activityMode;

    state.year += 1;
    p.exploredThisYear = false;
    p.craftThisYear = false;
    p.teachCountThisYear = 0;
    p.donateStoneCountYear = 0;
    if (p.nemesisCooldown > 0) p.nemesisCooldown -= 1;
    if (p.oppressionCooldown > 0) p.oppressionCooldown -= 1;
    if ((p.demotedCooldown || 0) > 0) p.demotedCooldown -= 1;
    if ((p.realmExclusionYears || 0) > 0) p.realmExclusionYears -= 1;
    if ((p.secretFatigue || 0) > 0) p.secretFatigue = Math.max(0, p.secretFatigue - 1);
    if (p.realmIndex >= 4 && !p.nextTribulationYear) {
      p.nextTribulationYear = state.year + (p.realmIndex >= 6 ? 1000 : 400);
    }

    // 子嗣成长演算（1 岁抓周、16 岁成材入世）与成年子嗣年度孝敬
    let zhuazhouEvent = null;
    if (Array.isArray(p.children) && p.children.length > 0) {
      const remainingKids = [];
      for (const ch of p.children) {
        ch.age = (ch.age || 0) + 1;
        if (ch.age === 1 && !ch.zhuazhouChosen && !zhuazhouEvent) {
          zhuazhouEvent = { child: ch };
        }
        if (ch.age >= 16) {
          graduateChildToNpc(ch);
        } else {
          remainingKids.push(ch);
        }
      }
      p.children = remainingKids;
    }
    if (Array.isArray(p.childNpcIds) && p.childNpcIds.length > 0) {
      for (const cId of p.childNpcIds) {
        const cNpc = getNpcById(cId);
        if (cNpc && Math.random() < 0.15) {
          const giftStones = Math.max(10, Math.round((15 + cNpc.realmIndex * 25) * GameConfig.REALMS[cNpc.realmIndex].priceMult * 0.12));
          p.spiritStones += giftStones;
          p.npcBonds[cId] = Math.min(100, (p.npcBonds[cId] !== undefined ? p.npcBonds[cId] : 60) + 1);
          addLog(state.year, 'player', `【子嗣孝敬】已成材子嗣「${cNpc.name}」差人送来孝敬灵石 ${giftStones} 枚！`);
        }
      }
    }

    // 1. 主角年龄与寿元
    p.age += 1;
    if (p.age >= p.lifespan) {
      p.alive = false; p.deathReason = '寿元耗尽，坐化归尘';
      recordDeathReport({ killerName: '岁月天寿', killerRealmText: GameUtils.formatRealm(p.realmIndex, p.subStage), killerSectName: '大限将至', reason: p.deathReason });
      addBiography(p, `寿元耗尽（${p.age}/${p.lifespan}年），坐化归尘。`, true);
      addLog(state.year, 'danger', `【寿终正寝】${p.name}寿元耗尽（${p.age}/${p.lifespan}年），安然坐化。`);
      inscribeHallOfFame(p);
      if (!options.skipSave) saveToStorage();
      return { interrupted: true, reason: 'dead' };
    }

    if (p.injuredYears > 0) {
      p.injuredYears -= 1;
      if (p.injuredYears <= 0) clearInjury(p);
    }

    if (p.morality < -60) p.bounty = (p.bounty || 0) + 8;
    else if (p.morality >= 0 && (p.bounty || 0) > 0) p.bounty = Math.max(0, p.bounty - 3);

    // 2. 年俸产出（与 getPlayerYearlyProjection 共用同一套底层纯函数计算）
    const playerSect = p.sectId ? getSect(p.sectId) : null;
    const yearlyProj = computePlayerYearlyEconomyAndCult(effMode);
    p.spiritStones += yearlyProj.stoneIncome;

    // 散修/租用洞府年租扣除
    if (p.caveRental) {
      const rCost = yearlyProj.caveCost;
      if (p.spiritStones >= rCost) {
        p.spiritStones -= rCost;
      } else {
        addLog(state.year, 'player', `【洞府欠租】灵石不足以支付「${p.caveRental.name}」年租（${rCost}灵石），洞府已被收回。`);
        p.caveRental = null;
      }
    }

    // 3. 主角年度修炼（共用投影公式，瓶颈停修免耗）
    let justHitBottleneck = false;
    const cultModeEff = effMode === 'seclusion' ? 1.0 : (effMode === 'idle' ? 0.10 : (effMode === 'travel' ? 0.05 : 0));

    if (p.subStage < 3 && cultModeEff > 0) {
      const actualUpkeep = yearlyProj.upkeepCost;
      let canCultivate = true;
      if (p.realmIndex >= 1 && actualUpkeep > 0) {
        if (p.spiritStones >= actualUpkeep) {
          p.spiritStones -= actualUpkeep;
          p.lowStoneSlowdown = false;
        } else {
          p.lowStoneSlowdown = true;
          canCultivate = false; // 灵石不足，当年修为强制降为 0！
        }
      } else {
        p.lowStoneSlowdown = false;
      }

      if (canCultivate) {
        const gfGap = p.gongfa ? getGongfaTierGap(p, p.gongfa) : 0;
        const gain = yearlyProj.expGain;
        const prevSub = p.subStage;
        addPlayerExp(gain);
        if (prevSub < 3 && p.subStage === 3) justHitBottleneck = true;
        if (effMode === 'seclusion' && gfGap >= 1 && Math.random() < 0.15 * gfGap) {
          const injYr = GameUtils.randInt(1, 2);
          applyInjury(p, injYr);
          let daoNote = '';
          if (gfGap >= 2 && Math.random() < 0.35) {
            p.daoInjury = (p.daoInjury || 0) + 1;
            daoNote = '，更伤及道基（道伤 +1）';
          }
          addLog(state.year, 'danger', `【超阶功法反噬】${p.name}强修「${p.gongfa.name}」闭关行气走火入魔，重伤 ${injYr} 年${daoNote}！`);
        }
      }
      if (effMode === 'seclusion') p.combatInsight = Math.max(0, (p.combatInsight || 0) - 2);
    } else {
      p.lowStoneSlowdown = false;
    }
    p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));

    // 4. 构建单次 O(N) 空间哈希索引
    rebuildSpatialIndex();

    // 5. 四大洲灵气抽取与自然回复 + 周期性地脉灵潮喷涌
    const auraDrawByRegion = {};
    for (const r of state.regionConfigs) auraDrawByRegion[r.id] = 0;
    for (const n of state.npcs) {
      const draw = GameConfig.REALMS[n.realmIndex].auraDraw || 0;
      auraDrawByRegion[n.regionId] = (auraDrawByRegion[n.regionId] || 0) + (n.isSecludedAncestor ? Math.floor(draw * 0.5) : draw);
    }
    for (const r of state.rogueNpcs) {
      auraDrawByRegion[r.regionId] = (auraDrawByRegion[r.regionId] || 0) + (GameConfig.REALMS[r.realmIndex].auraDraw || 0);
    }
    if (p.alive) auraDrawByRegion[p.regionId] = (auraDrawByRegion[p.regionId] || 0) + (GameConfig.REALMS[p.realmIndex].auraDraw || 0);

    for (const rCfg of state.regionConfigs) {
      const regen = Math.round(rCfg.auraMax * 0.095);
      const rawDraw = auraDrawByRegion[rCfg.id] || 0;
      const draw = rCfg.inDecline ? Math.round(rawDraw * 0.60) : rawDraw;
      rCfg.auraCurrent = GameUtils.clamp(rCfg.auraCurrent + regen - draw, 0, rCfg.auraMax);
      const ratio = rCfg.auraCurrent / rCfg.auraMax;
      if (!rCfg.inDecline && ratio < 0.30) {
        rCfg.inDecline = true;
        addChronicle(rCfg.id, `【灵气衰微】${rCfg.name}高阶修士林立抽取过度，灵气跌破三成步入衰微期！`);
      } else if (rCfg.inDecline && ratio >= 0.45) {
        rCfg.inDecline = false;
        addChronicle(rCfg.id, `【灵气回暖】${rCfg.name}天地灵机重新充盈，走出衰微期！`);
      }

      // 秘境稀疏泊松孕育百年仙品与千年补天丹
      if (!rCfg.secretTreasures) rCfg.secretTreasures = { xianItems: 0, xisuiPills: 0 };
      const auraFactor = Math.max(0.25, rCfg.auraCurrent / Math.max(1, rCfg.auraMax));
      if (rCfg.secretTreasures.xianItems < 2 && Math.random() < (1 / 600) * auraFactor) {
        rCfg.secretTreasures.xianItems += 1;
        const omenMsg = `【异宝出世天象】${rCfg.name}·${rCfg.secret.name}深处仙光冲霄，历经百年地脉孕育出 1 件全新【仙品】至宝（三/四层可寻）！`;
        addLog(state.year, 'break', omenMsg);
        addChronicle(rCfg.id, omenMsg);
      }
      if (rCfg.secretTreasures.xisuiPills < 1 && Math.random() < (1 / 2400) * auraFactor) {
        rCfg.secretTreasures.xisuiPills += 1;
        const omenMsg = `【异宝出世天象】${rCfg.name}·${rCfg.secret.name}天地紫气汇聚千载，竟孕育出一颗逆天【洗髓灵液 / 补天丹】（三/四层可夺）！`;
        addLog(state.year, 'break', omenMsg);
        addChronicle(rCfg.id, omenMsg);
      }
    }

    if (state.year >= state.nextTideYear) {
      state.nextTideYear = state.year + GameUtils.randInt(260, 420);
      if (Math.random() < 0.35 || state.regionConfigs.some(r => r.inDecline)) {
        const declined = state.regionConfigs.filter(r => r.inDecline).sort((a, b) => (a.auraCurrent / a.auraMax) - (b.auraCurrent / b.auraMax));
        const targetReg = declined.length > 0
          ? declined[0]
          : state.regionConfigs[GameUtils.randInt(0, state.regionConfigs.length - 1)];
        targetReg.auraCurrent = Math.min(targetReg.auraMax, targetReg.auraCurrent + Math.round(targetReg.auraMax * 0.50));
        if (targetReg.auraCurrent / targetReg.auraMax >= 0.45) targetReg.inDecline = false;

        // 升级 1 格无主荒野为新灵脉
        const regTiles = getRegionTiles(targetReg.id);
        const wildCandidates = [];
        regTiles.forEach((t, i) => { if (t.type === 'wild' && !t.owner) wildCandidates.push(i); });
        if (wildCandidates.length > 0) {
          const wIdx = wildCandidates[GameUtils.randInt(0, wildCandidates.length - 1)];
          const vg = rollVeinGrade();
          regTiles[wIdx].type = 'vein';
          regTiles[wIdx].name = GameConfig.REGION_LEXICON.veinNames[GameUtils.randInt(0, GameConfig.REGION_LEXICON.veinNames.length - 1)];
          regTiles[wIdx].veinGrade = vg.grade;
          regTiles[wIdx].veinGradeLabel = vg.gradeLabel;
          regTiles[wIdx].veinMult = vg.mult;
        }
        const tideMsg = `【地脉灵潮喷涌】${targetReg.name}地底灵脉喷涌，灵气恢复 50% 且滋生出新灵脉！`;
        addLog(state.year, 'sect', tideMsg);
        addChronicle(targetReg.id, tideMsg);
      }
    }

    // 6. NPC 寿元、飞升、突破、修炼（消除双标：底蕴枯竭或大洲灵气衰微同步打折）
    const inheritanceEvents = [];
    const deadOnAgeIds = [];

    const checkDeathbedInheritance = (npc) => {
      const isMaster = p.relations.masterId === npc.id;
      const isSpouse = (p.relations.spouseIds || []).includes(npc.id) || p.relations.spouseId === npc.id;
      const isApprentice = p.relations.apprenticeIds.includes(npc.id);
      const bond = p.npcBonds && (npc.id in p.npcBonds) ? p.npcBonds[npc.id] : 0;
      if (!isMaster && !isSpouse && !isApprentice && bond < 80) return;

      const npcSpouse = npc.relations.spouseId && npc.relations.spouseId !== 'player' ? getNpcById(npc.relations.spouseId) : null;
      const npcApprentices = (npc.relations.apprenticeIds || []).filter(id => id !== 'player' && getNpcById(id));
      if (!isSpouse && npcSpouse) return;
      if (!isSpouse && !isApprentice && npcApprentices.length > 0) return;

      const estStones = Math.max(0, Math.round((npc.spiritStones || 0) * 0.50));
      npc.spiritStones = Math.max(0, (npc.spiritStones || 0) - estStones);
      p.spiritStones += estStones;
      let bestItem = null;
      if (npc.fabao && npc.gongfa) bestItem = npc.fabao.tier >= npc.gongfa.tier ? npc.fabao : npc.gongfa;
      else bestItem = npc.fabao || npc.gongfa || null;
      if (bestItem) addToPlayerBag(bestItem);

      const relLabel = isSpouse ? '道侣' : (isMaster ? '师尊' : (isApprentice ? '亲传弟子' : '至交'));
      const itemTxt = bestItem ? `与最高品阶遗宝 <b>[${bestItem.gradeName}] ${bestItem.name}</b>` : '';
      addBiography(p, `承接${relLabel}【${npc.name}】临终托付遗产。`, true);
      addLog(state.year, 'player', `【临终托付】${relLabel}${npc.name}坐化前将 ${estStones} 灵石${bestItem ? `及${bestItem.gradeName}${bestItem.name}` : ''}托付予${p.name}！`);
      inheritanceEvents.push({
        npcName: npc.name, relLabel, stones: estStones, item: bestItem,
        msg: `你的${relLabel}「${npc.name}」大限坐化，临终托付 <b>${estStones} 灵石</b>${itemTxt}由你继承！`
      });
    };

    const regionById = {};
    for (const rc of state.regionConfigs) regionById[rc.id] = rc;
    const sectById = {};
    const sectTerrCache = {};
    const sectHallCache = {};
    const sectEconCache = {};
    for (const s of state.sects) {
      sectById[s.id] = s;
      if (s.alive) {
        sectHallCache[s.id] = getSectHallBonuses(s);
        sectTerrCache[s.id] = getSectTerritoryBonuses(s.id);
        sectEconCache[s.id] = getSectEconomyBreakdown(s.id);
      }
    }
    const npcByIdMap = {};
    for (const n of state.npcs) npcByIdMap[n.id] = n;
    for (const n of state.rogueNpcs) npcByIdMap[n.id] = n;

    const defectedToRogue = [];
    const processNpcList = (list, isRoguePool) => {
      const survivors = [];
      for (const npc of list) {
        if (typeof npc.spiritStones !== 'number') npc.spiritStones = 0;
        if (typeof npc.sectContribution !== 'number') npc.sectContribution = 0;
        if (typeof npc.pojingCount !== 'number') npc.pojingCount = 0;

        npc.age += 1;
        if (npc.age >= npc.lifespan) {
          const sectObj = npc.sectId ? sectById[npc.sectId] : null;
          addLog(state.year, 'break', `【坐化归尘】${sectObj ? `${sectObj.name}${npc.role}` : '散修'}${npc.name}（${GameUtils.formatRealm(npc.realmIndex, npc.subStage)}）大限坐化。`, npc.realmIndex >= 3 ? 'major' : 'minor');
          checkDeathbedInheritance(npc);
          deadOnAgeIds.push(npc.id);
          continue;
        }

        if (npc.isSecludedAncestor) {
          // 圣地太上老祖在大乘大圆满时极低概率飞升离界，留出高位生态位
          if (npc.realmIndex === GameConfig.REALMS.length - 1 && npc.subStage === 3 && Math.random() < 0.0005) {
            const ascSect = sectById[npc.sectId];
            addChronicle(npc.regionId, `【老祖飞升】${ascSect ? ascSect.name : ''}太上老祖「${npc.name}」历万载清修，终引天劫白日飞升！`);
            deadOnAgeIds.push(npc.id);
            continue;
          }
          survivors.push(npc);
          continue;
        }

        const sectObj = npc.sectId ? sectById[npc.sectId] : null;
        const sectTerr = sectObj ? (sectTerrCache[sectObj.id] || getSectTerritoryBonuses(sectObj.id)) : null;
        const sectEcon = (sectObj && sectObj.alive) ? (sectEconCache[sectObj.id] || getSectEconomyBreakdown(sectObj.id)) : null;
        let npcReg = regionById[npc.regionId] || getRegionConfig(npc.regionId);

        // 宗门财政赤字导致低忠诚成员叛离为散修（12%/年）
        if (!isRoguePool && sectObj && sectObj.fiscalDeficit && (npc.loyalty || 50) < 40 && npc.role !== '掌门' && !npc.isPlayer && Math.random() < 0.12) {
          const oldSectName = sectObj.name;
          if (sectObj.saintChildId === npc.id) sectObj.saintChildId = null;
          npc.formerSectTitle = oldSectName;
          npc.sectId = null;
          npc.role = '散修';
          npc.sectContribution = 0;
          const rr = getRandomRogueLocation(npc.regionId);
          npc.regionId = rr.regionId;
          npc.tileIndex = rr.tileIndex;
          addBiography(npc, `因【${oldSectName}】财政枯竭赤字，离宗化为散修。`, false);
          if (oldSectName === (p.sectId ? (sectById[p.sectId] && sectById[p.sectId].name) : '') || npc.realmIndex >= 3) {
            addLog(state.year, 'sect', `【赤字离心】${oldSectName}财政赤字停发奉养，${npc.name}叛离宗门流落坊市！`);
          }
          defectedToRogue.push(npc);
          continue;
        }

        // 1. 真实钱包收支（仅靠宗门真实分红与市场劳作，绝不凭空印钞；散修底薪为0）
        if (!isRoguePool && sectObj && sectObj.alive && sectEcon && !sectObj.fiscalDeficit) {
          let npcDividend = 0;
          if (sectEcon.memberDividends && npc.id in sectEcon.memberDividends) {
            npcDividend = sectEcon.memberDividends[npc.id];
          } else if (npc.role === '掌门') npcDividend = sectEcon.leaderDividend;
          else if (npc.role === '太上长老') npcDividend = sectEcon.grandElderDividendEach;
          else if (npc.role === '长老') npcDividend = sectEcon.elderDividendEach;
          else if (sectObj.saintChildId === npc.id) npcDividend = sectEcon.saintDividend;
          else npcDividend = sectEcon.actualPerDisciple;
          npc.spiritStones += Math.max(0, npcDividend);
          npc.sectContribution += Math.max(1, sectObj.tier * 2 + (npc.role === '长老' || npc.role === '太上长老' ? 4 : 0));
        }

        // 维持费扣除与钱包软上限（10,000 * priceMult）
        const baseUpkeep = GameConfig.REALMS[npc.realmIndex].upkeep || 0;
        let regUpkeepMult = npcReg ? (npcReg.regionTier === 3 ? 1.5 : (npcReg.regionTier === 2 ? 1.2 : 1.0)) : 1.0;
        if (npc.realmIndex >= 4 && npcReg && npcReg.regionTier === 1) regUpkeepMult *= 1.5;
        if (npcReg && npcReg.inDecline) regUpkeepMult *= 0.65;
        const npcUpkeep = (npc.status === '秘境中') ? 0 : Math.round(baseUpkeep * regUpkeepMult);
        let npcLackedUpkeep = false;
        if (npcUpkeep > 0) {
          if (npc.spiritStones >= npcUpkeep) npc.spiritStones -= npcUpkeep;
          else { npc.spiritStones = 0; npcLackedUpkeep = true; }
        }
        const npcWalletCap = 10000 * GameConfig.REALMS[npc.realmIndex].priceMult;
        if (npc.spiritStones > npcWalletCap) {
          const overflow = npc.spiritStones - npcWalletCap;
          npc.spiritStones = npcWalletCap;
          if (sectObj && sectObj.alive) sectObj.treasury += Math.round(overflow * 0.8);
        }

        if (npc.status === '秘境中') {
          npc.realmTimer -= 1;
          if (npc.realmTimer <= 0) {
            npc.status = npc.injuredYears > 0 ? '重伤' : '正常';
            if (sectObj && sectObj.alive) { npc.regionId = sectObj.regionId; npc.tileIndex = sectObj.homeTileIndex; }
            else { const rr = getRandomRogueLocation(npc.regionId); npc.regionId = rr.regionId; npc.tileIndex = rr.tileIndex; }

            const riskMult = sectObj ? sectObj.secretRiskMult : 1.0;
            const daoRisk = (npc.daoInjury || 0) > 0 && npc.realmIndex >= 3 ? 0.24 : 0.10;
            if (Math.random() < daoRisk * riskMult) {
              addLog(state.year, 'break', `【秘境陨落】${sectObj ? sectObj.name : '散修'}${npc.name}于秘境陨落。`);
              deadOnAgeIds.push(npc.id);
              continue;
            } else if (Math.random() < 0.25 * riskMult) {
              applyInjury(npc, 2);
            } else {
              const phyGain = GameUtils.randFloat(0.02, 0.05) * (sectObj ? sectObj.secretGainMult : 1.0);
              npc.physique = Number(Math.min(1.50, npc.physique + phyGain).toFixed(2));
              const delveStones = Math.round(GameUtils.randInt(30, 90) * Math.max(1, GameConfig.REALMS[npc.realmIndex].priceMult * 0.45));
              npc.spiritStones += delveStones;

              // 秘境异宝池真实争夺：化神及以上才可夺取大洲孕育的仙品与洗髓丹
              let claimedSecretTreasure = false;
              if (npc.realmIndex >= 4 && npcReg && npcReg.secretTreasures) {
                if (npcReg.secretTreasures.xisuiPills > 0 && ((npc.daoInjury || 0) > 0 || Math.random() < 0.35)) {
                  npcReg.secretTreasures.xisuiPills -= 1;
                  claimedSecretTreasure = true;
                  if ((npc.daoInjury || 0) > 0) {
                    npc.daoInjury = Math.max(0, npc.daoInjury - 1);
                    addLog(state.year, 'secret', `【秘境奇珍】${sectObj ? sectObj.name : '散修'}${npc.name}自${npcReg.name}秘境夺得「洗髓丹」，当场吞服尽消一道暗疾！`);
                  } else if (sectObj && sectObj.alive) {
                    const v = ensureSectVault(sectObj);
                    v.pills.xisui = (v.pills.xisui || 0) + 1;
                    npc.sectContribution += getSectExchangeCost(sectObj, 'pill', 'xisui');
                    addLog(state.year, 'secret', `【秘境奇珍】${sectObj.name}${npc.name}自秘境携回「洗髓丹」上缴宗门宝库！`);
                  } else {
                    npc.spiritStones += getXisuiDynamicPrice();
                    addLog(state.year, 'secret', `【秘境奇珍】散修${npc.name}于${npcReg.name}秘境觅得「洗髓丹」变卖换取海量灵石！`);
                  }
                } else if (npcReg.secretTreasures.xianItems > 0 && Math.random() < 0.45) {
                  npcReg.secretTreasures.xianItems -= 1;
                  claimedSecretTreasure = true;
                  const xItem = Math.random() < 0.5 ? createGongfa(2) : createFabao(2);
                  if (xItem.kind === 'gongfa' && (!npc.gongfa || npc.gongfa.tier < 2)) {
                    npc.gongfa = xItem;
                    addLog(state.year, 'secret', `【秘境夺宝】${sectObj ? sectObj.name : '散修'}${npc.name}自${npcReg.name}秘境夺得仙品功法【${xItem.name}】！`);
                  } else if (xItem.kind === 'fabao' && (!npc.fabao || npc.fabao.tier < 2)) {
                    npc.fabao = xItem;
                    addLog(state.year, 'secret', `【秘境夺宝】${sectObj ? sectObj.name : '散修'}${npc.name}自${npcReg.name}秘境夺得仙品法宝【${xItem.name}】！`);
                  } else if (sectObj && sectObj.alive) {
                    const v = ensureSectVault(sectObj);
                    v.items.push(xItem);
                    npc.sectContribution += getSectExchangeCost(sectObj, 'item', xItem);
                    addLog(state.year, 'secret', `【秘境献宝】${sectObj.name}${npc.name}将秘境所得仙品【${xItem.name}】献入宗门宝库！`);
                  } else {
                    npc.spiritStones += getXianItemDynamicPrice();
                  }
                }
              }

              if (!claimedSecretTreasure) {
                if ((npc.daoInjury || 0) > 0 && Math.random() < 0.08) npc.daoInjury -= 1;
                if (Math.random() < 0.25) {
                  const lootTier = npc.realmIndex >= 2 ? 1 : 0;
                  const newFb = createFabao(lootTier);
                  if (!npc.fabao || newFb.tier > npc.fabao.tier) npc.fabao = newFb;
                  else if (sectObj && sectObj.alive && lootTier >= 1 && ensureSectVault(sectObj).items.length < 30) {
                    ensureSectVault(sectObj).items.push(newFb);
                  }
                }
              }
            }
          }
        } else {
          if (npc.injuredYears > 0) {
            npc.injuredYears -= 1;
            if (npc.injuredYears <= 0) clearInjury(npc);
          }

          let inSeclusion = npc.status === '闭关中';
          if (inSeclusion) {
            npc.seclusionTimer = (npc.seclusionTimer || 1) - 1;
            if (npc.seclusionTimer <= 0) {
              npc.seclusionTimer = 0;
              npc.status = npc.injuredYears > 0 ? '重伤' : '正常';
              inSeclusion = false;
            }
          }

          // 散修理性迁徙：闭关中不游历；筑基期去二三级洲，高阶散修向三级圣洲聚拢
          if (isRoguePool && !inSeclusion) {
            const needHigherReg = (npc.realmIndex >= 3 && npcReg && npcReg.regionTier < 3) || (npc.realmIndex >= 2 && npcReg && npcReg.regionTier === 1);
            if (needHigherReg && Math.random() < 0.35) {
              const targetMinTier = npc.realmIndex >= 3 ? 3 : 2;
              const richRegs = state.regionConfigs.filter(rc => rc.regionTier >= targetMinTier);
              const dstReg = richRegs.length > 0 ? richRegs[GameUtils.randInt(0, richRegs.length - 1)] : null;
              if (dstReg) {
                const rr = getRandomRogueLocation(dstReg.id);
                npc.regionId = rr.regionId; npc.tileIndex = rr.tileIndex;
                npcReg = dstReg;
              }
            } else if (Math.random() < 0.20) {
              const rr = getRandomRogueLocation(npc.regionId);
              npc.regionId = rr.regionId; npc.tileIndex = rr.tileIndex;
            }
          }

          // 2. 四步理性行为决策树
          const isSectHighRole = Boolean(sectObj && sectObj.alive && (npc.role === '太上长老' || npc.role === '长老' || sectObj.saintChildId === npc.id));
          const vault = (sectObj && sectObj.alive) ? ensureSectVault(sectObj) : null;

          // 第①步：疗伤消道伤优先
          if (!inSeclusion && (npc.daoInjury || 0) > 0) {
            if (npc.realmIndex <= 3) {
              const wmContrib = sectObj ? getSectExchangeCost(sectObj, 'pill', 'wenmai') : 999999;
              if (vault && (vault.pills.wenmai || 0) > 0 && (isSectHighRole || npc.sectContribution >= wmContrib)) {
                vault.pills.wenmai -= 1;
                if (!isSectHighRole) npc.sectContribution -= wmContrib;
                npc.daoInjury = Math.max(0, npc.daoInjury - 1);
              } else if (npc.spiritStones >= 1800) {
                npc.spiritStones -= 1800;
                npc.daoInjury = Math.max(0, npc.daoInjury - 1);
              }
            } else {
              const xsContrib = sectObj ? getSectExchangeCost(sectObj, 'pill', 'xisui') : 999999;
              if (vault && (vault.pills.xisui || 0) > 0 && (isSectHighRole || npc.sectContribution >= xsContrib)) {
                vault.pills.xisui -= 1;
                if (!isSectHighRole) npc.sectContribution -= xsContrib;
                npc.daoInjury = Math.max(0, npc.daoInjury - 1);
              }
            }
          }
          if (!inSeclusion && npc.injuredYears > 0) {
            const lsCost = Math.round(20 * GameConfig.REALMS[npc.realmIndex].priceMult);
            if (npc.spiritStones >= lsCost) {
              npc.spiritStones -= lsCost;
              npc.injuredYears = Math.max(0, npc.injuredYears - 2);
              if (npc.injuredYears <= 0) clearInjury(npc);
            }
          }

          // 第②步：生计打工（闭关时不打工；余额不足 3 年维持费时，优先悬赏/杂务赚钱）
          let didWorkThisYear = false;
          const workThreshold = Math.max(25, baseUpkeep) * 3;
          if (!inSeclusion && npc.spiritStones < workThreshold) {
            const earnScale = Math.max(1, GameConfig.REALMS[npc.realmIndex].priceMult * 0.55) * (npcReg ? (npcReg.regionTier === 3 ? 1.5 : (npcReg.regionTier === 2 ? 1.2 : 1.0)) : 1.0);
            if (isRoguePool) {
              npc.spiritStones += Math.round(GameUtils.randInt(40, 100) * earnScale);
            } else {
              npc.spiritStones += Math.round(GameUtils.randInt(25, 65) * earnScale);
              npc.sectContribution += (sectObj ? sectObj.tier * 3 : 2);
            }
            didWorkThisYear = true;
          }

          // 第③步：购置刚需装备与破境丹（闭关时不外出购宝）
          if (!inSeclusion && vault && npc.status === '正常' && isSectHighRole && Math.random() < 0.15) {
            if (vault.items.length > 0) {
              const matchIdx = vault.items.findIndex(it =>
                it && isItemElementMatched(npc, it) &&
                ((it.kind === 'gongfa' && (!npc.gongfa || it.tier > npc.gongfa.tier)) ||
                 (it.kind === 'fabao' && (!npc.fabao || it.tier > npc.fabao.tier) && it.tier <= Math.min(2, Math.floor(npc.realmIndex / 2) + 1)))
              );
              if (matchIdx >= 0) {
                const claimed = vault.items.splice(matchIdx, 1)[0];
                if (claimed.kind === 'gongfa') npc.gongfa = claimed;
                else npc.fabao = claimed;
                addLog(state.year, 'sect', `【宝库授器】${sectObj.name}${npc.role}「${npc.name}」自宗门宝库领用契合${claimed.gradeName}${claimed.kind === 'gongfa' ? '功法' : '法宝'}【${claimed.name}】！`, 'minor');
              }
            }
          }
          if (!inSeclusion && !didWorkThisYear && npc.status === '正常') {
            const desiredTier = npc.realmIndex >= 2 ? 1 : 0;
            const marketGearCost = desiredTier === 1 ? 6000 : 500;
            if ((!npc.gongfa || npc.gongfa.tier < desiredTier) && npc.spiritStones >= marketGearCost) {
              npc.spiritStones -= marketGearCost;
              npc.gongfa = createGongfa(desiredTier);
            } else if ((!npc.fabao || npc.fabao.tier < desiredTier) && npc.spiritStones >= marketGearCost) {
              npc.spiritStones -= marketGearCost;
              npc.fabao = createFabao(desiredTier);
            }

            if (npc.subStage >= 2 && npc.pojingCount < 1 && npc.realmIndex < GameConfig.REALMS.length - 1) {
              const pKey = getPojingKeyForRealm(npc.realmIndex);
              const pContrib = sectObj ? getSectExchangeCost(sectObj, 'pill', pKey) : 999999;
              const pPrice = getPillMarketPriceForVault(pKey);
              if (vault && (vault.pills[pKey] || 0) > 0 && (isSectHighRole || npc.sectContribution >= pContrib)) {
                vault.pills[pKey] -= 1;
                if (!isSectHighRole) npc.sectContribution -= pContrib;
                npc.pojingCount += 1;
              } else if (npc.spiritStones >= pPrice) {
                npc.spiritStones -= pPrice;
                npc.pojingCount += 1;
              }
            }

            // 健康、资财充裕（≥ 5 年维持费）且有基础修为者，12%/年择机进入 8~40 年真实闭关
            if (npc.subStage >= 1 && npc.spiritStones >= Math.max(25, baseUpkeep) * 5 && Math.random() < 0.12) {
              npc.status = '闭关中';
              npc.seclusionTimer = GameUtils.randInt(8, 40);
              inSeclusion = true;
            }
          }

          // 3. 同步主角版修炼与边际软上限（含真实闭关 + 师徒/道侣加成）
          if (npc.subStage < 3) {
            const sectHallB = sectObj ? (sectHallCache[sectObj.id] || getSectHallBonuses(sectObj)) : null;
            const arrayCultMult = (sectObj && !sectObj.arrayShattered) ? (1 + ((sectObj.arrayLevel || 1) - 1) * 0.02) : 1.0;
            const cultMult = (sectObj && !sectObj.fiscalDeficit)
              ? (sectObj.cultSpeedMult * arrayCultMult * (1 + sectTerr.cultBonus + (sectHallB ? sectHallB.yanwuCultBonus : 0)))
              : 1.0;
            const rootMult = npc.spiritRoot ? npc.spiritRoot.cultMult : 1.0;
            const npcGfGap = npc.gongfa ? getGongfaTierGap(npc, npc.gongfa) : 0;
            const gfElemBonus = (npc.gongfa && isItemElementMatched(npc, npc.gongfa)) ? 0.20 : 0;
            const gfBaseCult = npc.gongfa ? (npcGfGap >= 1 ? npc.gongfa.cultBonus * 0.50 : npc.gongfa.cultBonus) : 0;
            const gfMult = npc.gongfa ? (1 + gfBaseCult + gfElemBonus) : 1.0;
            const regDeclineMult = (npcReg && npcReg.inDecline) ? 0.50 : 1.0;
            const sectBrokeMult = (sectObj && sectObj.treasury < 100) ? 0.60 : 1.0;
            const rogueLowTierMult = (isRoguePool && npc.realmIndex >= 2 && npcReg && npcReg.regionTier === 1) ? 0.50 : 1.0;
            const nurtureMult = (sectObj && sectObj.tier >= 2 && npc.spiritRoot && (npc.spiritRoot.tier === 'tian' || npc.spiritRoot.tier === 'yi'))
              ? (sectObj.tier === 3 ? 1.50 : 1.25) : 1.0;
            const saintMult = (sectObj && sectObj.saintChildId === npc.id) ? 1.20 : 1.0;
            const mId = npc.relations && npc.relations.masterId;
            const mEnt = mId ? (mId === 'player' ? (p.alive ? p : null) : npcByIdMap[mId]) : null;
            const npcMasterBonus = (mEnt && mEnt.realmIndex > npc.realmIndex) ? 0.12 : 0;
            const spIds = npc.relations ? (Array.isArray(npc.relations.spouseIds) && npc.relations.spouseIds.length > 0 ? npc.relations.spouseIds : (npc.relations.spouseId ? [npc.relations.spouseId] : [])) : [];
            const hasLivingSpouse = spIds.some(sid => sid === 'player' ? p.alive : Boolean(npcByIdMap[sid]));
            const npcSpouseBonus = hasLivingSpouse ? 0.15 : 0;
            const seclusionCultMult = inSeclusion ? 1.25 : 1.0;
            const npcBaseGain = Math.round(10 * Math.pow(1.20, npc.realmIndex));
            const rawMult = rootMult * cultMult * gfMult * nurtureMult * saintMult * (1 + npcMasterBonus + npcSpouseBonus);
            const npcEffMult = rawMult <= 5.5 ? rawMult : Math.min(8.0, 5.5 + (rawMult - 5.5) * 0.25);
            const workPenalty = didWorkThisYear ? 0.35 : 1.0;
            const upkeepPenalty = npcLackedUpkeep ? 0.65 : 1.0;
            const npcGain = Math.max(1, Math.round(npcBaseGain * npcEffMult * regDeclineMult * sectBrokeMult * rogueLowTierMult * workPenalty * upkeepPenalty * seclusionCultMult));
            npc.exp += npcGain;
            while (npc.subStage < 3) {
              const req = GameConfig.REALMS[npc.realmIndex].expPerSub;
              if (npc.exp >= req) {
                npc.exp -= req; npc.subStage += 1;
                if (npc.subStage === 3) { npc.exp = req; break; }
              } else break;
            }
          } else if (npc.realmIndex === GameConfig.REALMS.length - 1 && npc.injuredYears === 0) {
            // NPC 大乘大圆满万分之一飞升漏斗：双仙品 + 体魄>=1.20 + 无道伤方可引劫
            const hasDualXian = Boolean(npc.gongfa && npc.gongfa.tier >= 2 && npc.fabao && npc.fabao.tier >= 2);
            if (hasDualXian && npc.physique >= 1.20 && (npc.daoInjury || 0) === 0) {
              if (Math.random() < 0.02) {
                const ascRoll = Math.random();
                if (ascRoll < 0.06) {
                  addChronicle(npc.regionId, `【白日飞升】${sectObj ? sectObj.name : '散修'}巨擘「${npc.name}」渡劫功成，飞升仙界！`);
                  addLog(state.year, 'break', `【白日飞升】${npc.name}渡过九霄天劫，飞升离界！`);
                  deadOnAgeIds.push(npc.id);
                  continue;
                } else if (ascRoll < 0.80) {
                  addLog(state.year, 'break', `【渡劫身陨】${npc.name}强引飞升天劫失败，形神俱灭！`);
                  deadOnAgeIds.push(npc.id);
                  continue;
                } else {
                  applyInjury(npc, 5);
                  npc.age += Math.round(GameConfig.REALMS[npc.realmIndex].lifespan * 0.15);
                }
              }
            } else if (!inSeclusion && npcReg && npcReg.secretTreasures && (npcReg.secretTreasures.xianItems > 0 || npcReg.secretTreasures.xisuiPills > 0) && Math.random() < 0.08) {
              npc.status = '秘境中'; npc.realmTimer = 1; npc.tileIndex = getRegionConfig(npc.regionId).secret.idx;
            }
          } else if (npc.realmIndex < GameConfig.REALMS.length - 1 && npc.injuredYears === 0) {
            // 第④步：破境计算（先核对破境丹与双仙品护道，避免死锁）
            const auraRatio = npcReg ? (npcReg.auraCurrent / Math.max(1, npcReg.auraMax)) : 1;
            const tierSuppress = npcReg && npcReg.regionTier === 1
              ? (npc.realmIndex >= 4 ? 0.40 : (npc.realmIndex >= 3 ? 0.55 : 1.0))
              : (npcReg && npcReg.regionTier === 2 && npc.realmIndex >= 5 ? 0.55 : 1.0);
            const declineSuppress = (npcReg && npcReg.inDecline) ? (auraRatio < 0.08 && npc.realmIndex >= 2 ? 0 : 0.45) : 1.0;
            const natRate = getBreakthroughRate(npc, npc.physique >= 1.15 || (sectObj && sectObj.tier >= 2 && npc.spiritRoot && (npc.spiritRoot.tier === 'tian' || npc.spiritRoot.tier === 'yi'))) * tierSuppress * declineSuppress;
            const xianProtectBonus = (npc.gongfa && npc.gongfa.tier >= 2 ? 0.05 : 0) + (npc.fabao && npc.fabao.tier >= 2 ? 0.05 : 0);

            const pKey = getPojingKeyForRealm(npc.realmIndex);
            const hasPersonalPill = npc.pojingCount > 0;
            const pContribCost = sectObj ? getSectExchangeCost(sectObj, 'pill', pKey) : 999999;
            const hasVaultPill = Boolean(!hasPersonalPill && vault && (vault.pills[pKey] || 0) > 0 && (isSectHighRole || npc.sectContribution >= pContribCost));
            const hasPill = hasPersonalPill || hasVaultPill;
            const daoLocked = (npc.daoInjury || 0) >= 3;
            const effRate = daoLocked ? 0 : Math.min(0.95, Math.max(0, natRate) + xianProtectBonus + (hasPill ? 0.20 : 0));

            const canRationalDelve = !inSeclusion && npc.injuredYears === 0 && !((npc.daoInjury || 0) > 0 && npc.realmIndex <= 3 && npc.spiritStones >= 1800);
            if (effRate <= 0) {
              if ((npc.daoInjury || 0) > 0 && npc.realmIndex >= 4 && npc.age > npc.lifespan * 0.35) {
                npc.age += Math.round(GameConfig.REALMS[npc.realmIndex].lifespan * 0.008 * npc.daoInjury);
              }
              if (canRationalDelve && Math.random() < (npc.realmIndex >= 3 ? 0.08 : 0.04)) {
                npc.status = '秘境中'; npc.realmTimer = 1; npc.tileIndex = getRegionConfig(npc.regionId).secret.idx;
              }
            } else if (effRate < 0.22 && npc.physique < 1.25 && canRationalDelve && Math.random() < 0.14) {
              npc.status = '秘境中'; npc.realmTimer = GameUtils.randInt(1, 2);
              npc.tileIndex = getRegionConfig(npc.regionId).secret.idx;
            } else if (Math.random() < (effRate >= 0.45 ? 0.24 : 0.12)) {
              if (hasPersonalPill) {
                npc.pojingCount -= 1;
              } else if (hasVaultPill) {
                vault.pills[pKey] -= 1;
                if (!isSectHighRole) npc.sectContribution -= pContribCost;
              }
              if (Math.random() < effRate) {
                const oldKey = getPojingKeyForRealm(npc.realmIndex);
                npc.realmIndex += 1; npc.subStage = 0; npc.exp = 0; npc.daoInjury = 0; npc.breakPity = 0;
                const newKey = getPojingKeyForRealm(npc.realmIndex);
                if (newKey !== oldKey && (npc.pojingCount || 0) > 0) {
                  npc.spiritStones += Math.round(npc.pojingCount * getPillMarketPriceForVault(oldKey) * 0.50);
                  npc.pojingCount = 0;
                }
                npc.lifespan = GameConfig.REALMS[npc.realmIndex].lifespan;
                const rName = GameConfig.REALMS[npc.realmIndex].name;
                addBiography(npc, `闭关破境成功${hasPill ? '（得破境丹相助）' : ''}，晋入【${rName}期】。`, npc.realmIndex >= 3);
                if (npc.realmIndex >= 6) addChronicle(npc.regionId, `【大能诞生】${sectObj ? sectObj.name : '散修'}${npc.name}破境成为${rName}期巨擘！`);
                addLog(state.year, 'break', `【破境飞跃】${sectObj ? sectObj.name : '散修'}${npc.name}${hasPill ? '服下破境丹' : '闭关'}突破至【${GameUtils.formatRealm(npc.realmIndex, 0)}】！`, npc.realmIndex >= 4 || (sectObj && sectObj.id === p.sectId) ? 'major' : 'minor');
              } else {
                applyInjury(npc, GameUtils.randInt(2, 4));
                npc.daoInjury = (npc.daoInjury || 0) + 1;
                npc.breakPity = Math.min(0.18, Number(((npc.breakPity || 0) + 0.06).toFixed(2)));
                const failPct = npc.realmIndex <= 1 ? 0.06 : (npc.realmIndex <= 3 ? 0.10 : 0.15);
                npc.age += Math.max(2, Math.round(GameConfig.REALMS[npc.realmIndex].lifespan * failPct));
                if (npc.age >= npc.lifespan) {
                  addLog(state.year, 'break', `【冲关坐化】${npc.name}冲关失败坐化。`, 'minor');
                  deadOnAgeIds.push(npc.id);
                  continue;
                }
              }
            }
          } else if (npc.injuredYears === 0 && (npc.daoInjury || 0) === 0 && !didWorkThisYear && Math.random() < 0.04) {
            npc.status = '秘境中'; npc.realmTimer = 1; npc.tileIndex = getRegionConfig(npc.regionId).secret.idx;
          }
        }
        survivors.push(npc);
      }
      return survivors;
    };

    state.npcs = processNpcList(state.npcs, false);
    state.rogueNpcs = processNpcList(state.rogueNpcs, true);
    if (defectedToRogue.length > 0) state.rogueNpcs.push(...defectedToRogue);
    for (const dId of deadOnAgeIds) cleanupDeadEntityRefs(dId);

    // 动态补充散修池向 ROGUE_TARGET_POP（240）靠拢，维持大世界生态密度
    const rogueDeficit = (GameConfig.ROGUE_TARGET_POP || 240) - state.rogueNpcs.length;
    const spawnBatch = rogueDeficit > 0 ? Math.min(rogueDeficit, Math.max(1, Math.ceil(rogueDeficit / 15))) : 0;
    for (let sp = 0; sp < spawnBatch; sp++) {
      const rCfg = state.regionConfigs[GameUtils.randInt(0, state.regionConfigs.length - 1)];
      const rr = getRandomRogueLocation(rCfg.id);
      const rIdx = rCfg.regionTier >= 2 && Math.random() < 0.25 ? GameUtils.randInt(1, 2) : (Math.random() < 0.65 ? 0 : 1);
      const fRoot = rCfg.regionTier >= 2 && rIdx >= 2 && Math.random() < 0.35 ? (Math.random() < 0.35 ? 'tian' : 'yi') : null;
      const nr = createNpc({ sectId: null, realmIndex: rIdx, subStage: GameUtils.randInt(0, 2), regionId: rr.regionId, tileIndex: rr.tileIndex, forcedRootTier: fRoot });
      registerKnownName(nr);
      state.rogueNpcs.push(nr);
    }

    rebuildSpatialIndex();

    // 7. O(N) NPC 自主黑吃黑
    const deadByBetrayalIds = new Set();
    for (const bucketKey of Object.keys(spatialIndex)) {
      const bucket = spatialIndex[bucketKey];
      if (bucket.length < 2) continue;
      for (const killer of bucket) {
        if (deadByBetrayalIds.has(killer.id) || killer.isSecludedAncestor) continue;
        if (killer.morality >= -30 || killer.status === '秘境中' || killer.injuredYears > 0) continue;

        const killerPower = calcCombatPower(killer);
        const killerFabaoTier = killer.fabao ? killer.fabao.tier : -1;
        let victim = null;
        for (const cand of bucket) {
          if (cand.id === killer.id || deadByBetrayalIds.has(cand.id) || cand.isSecludedAncestor || cand.status === '秘境中') continue;
          if (cand.fabao && cand.fabao.tier > killerFabaoTier && (calcCombatPower(cand) < killerPower || cand.injuredYears > 0)) { victim = cand; break; }
        }
        if (victim && Math.random() < 0.15) {
          const duel = resolveDuel(killer, victim, true);
          if (duel.outcomeType === 'killed' && duel.winner.id === killer.id) {
            deadByBetrayalIds.add(victim.id);
            killer.bounty = (killer.bounty || 0) + 50;
            const stolenFabao = victim.fabao;
            if (stolenFabao) killer.fabao = stolenFabao;
            if (victim.gongfa && (!killer.gongfa || victim.gongfa.tier > killer.gongfa.tier)) killer.gongfa = victim.gongfa;
            if (victim.sectId) handleSaintChildKilled(victim, killer, victim.sectId);
            addBiography(killer, stolenFabao ? `暗算斩杀${victim.name}，夺走${stolenFabao.gradeName}法宝「${stolenFabao.name}」。` : `暗算斩杀${victim.name}，对手本命法宝已在绝境中碎裂。`, true);
            applyKarmaOnKill(victim, killer);
            cleanupDeadEntityRefs(victim.id);
            addLog(state.year, 'break', `【黑吃黑】${killer.name}在${getRegionConfig(killer.regionId).name}·${getTile(killer.regionId, killer.tileIndex).name}斩杀${victim.name}${stolenFabao ? `，夺走「${stolenFabao.name}」` : ''}！`, killer.realmIndex >= 4 || victim.realmIndex >= 4 ? 'major' : 'minor');
          } else if (duel.outcomeType === 'killed' && duel.winner.id === victim.id) {
            deadByBetrayalIds.add(killer.id);
            if (killer.sectId) handleSaintChildKilled(killer, victim, killer.sectId);
            addBiography(victim, `反杀图谋不轨的劫修${killer.name}。`);
            applyKarmaOnKill(killer, victim);
            cleanupDeadEntityRefs(killer.id);
          }
          if (killer.diedFromBacklash && !deadByBetrayalIds.has(killer.id)) {
            deadByBetrayalIds.add(killer.id);
            cleanupDeadEntityRefs(killer.id);
          }
          if (victim.diedFromBacklash && !deadByBetrayalIds.has(victim.id)) {
            deadByBetrayalIds.add(victim.id);
            cleanupDeadEntityRefs(victim.id);
          }
        }
      }
    }
    if (deadByBetrayalIds.size > 0) {
      state.npcs = state.npcs.filter(n => !deadByBetrayalIds.has(n.id));
      state.rogueNpcs = state.rogueNpcs.filter(n => !deadByBetrayalIds.has(n.id));
      rebuildSpatialIndex();
    }

    // 7.5 O(N) 轻量 NPC 自主社交演化（每年随机抽样 8~12 名在世活跃修士缔结道侣或师徒关系）
    const totalN = state.npcs.length;
    const totalR = state.rogueNpcs.length;
    if (totalN + totalR >= 2) {
      const samples = GameUtils.randInt(8, 12);
      const triedIds = new Set();
      for (let sIdx = 0; sIdx < samples; sIdx++) {
        const pickIdx = GameUtils.randInt(0, totalN + totalR - 1);
        const actor = pickIdx < totalN ? state.npcs[pickIdx] : state.rogueNpcs[pickIdx - totalN];
        if (!actor || actor.isSecludedAncestor || actor.status === '秘境中' || triedIds.has(actor.id)) continue;
        triedIds.add(actor.id);
        const bucket = spatialIndex[spatialKey(actor.regionId, actor.tileIndex)] || [];
        let partner = null;
        if (bucket.length >= 2) {
          const cand = bucket[GameUtils.randInt(0, bucket.length - 1)];
          if (cand && cand.id !== actor.id && !cand.isSecludedAncestor && cand.status !== '秘境中' && getNpcById(cand.id)) partner = cand;
        } else if (actor.sectId && totalN > 1) {
          const cand = state.npcs[GameUtils.randInt(0, totalN - 1)];
          if (cand && cand.id !== actor.id && cand.sectId === actor.sectId && !cand.isSecludedAncestor && cand.status !== '秘境中' && getNpcById(cand.id)) partner = cand;
        }
        if (!partner) continue;
        if (Math.abs((actor.morality || 0) - (partner.morality || 0)) > 45) continue;
        if ((actor.relations.enemyIds || []).includes(partner.id) || (partner.relations.enemyIds || []).includes(actor.id)) continue;

        if ((actor.gender || 'male') !== (partner.gender || 'male') && !isKinOrMentorBetween(actor, partner) &&
            !actor.relations.spouseId && (!Array.isArray(actor.relations.spouseIds) || actor.relations.spouseIds.length === 0) &&
            !partner.relations.spouseId && (!Array.isArray(partner.relations.spouseIds) || partner.relations.spouseIds.length === 0) &&
            Math.abs(actor.realmIndex - partner.realmIndex) <= 1 && Math.random() < 0.14) {
          actor.relations.spouseId = partner.id;
          actor.relations.spouseIds = [partner.id];
          partner.relations.spouseId = actor.id;
          partner.relations.spouseIds = [actor.id];
          addBiography(actor, `与${partner.name}结为双修道侣。`, false);
          addBiography(partner, `与${actor.name}结为双修道侣。`, false);
          if (actor.realmIndex >= 2 || (p.npcBonds && (actor.id in p.npcBonds || partner.id in p.npcBonds))) {
            addLog(state.year, 'sect', `【仙侣佳话】${actor.name}与${partner.name}志趣相投，结为双修道侣。`, 'minor');
          }
        } else if (!partner.relations.masterId && actor.realmIndex >= partner.realmIndex + 1 && actor.realmIndex <= partner.realmIndex + 2 && (actor.relations.apprenticeIds || []).length < 3 && Math.random() < 0.14) {
          actor.relations.apprenticeIds.push(partner.id);
          partner.relations.masterId = actor.id;
          addBiography(actor, `收${partner.name}为门下亲传弟子。`, false);
          addBiography(partner, `拜入${actor.name}门下修行。`, false);
          if (actor.sectId === p.sectId || actor.realmIndex >= 3) {
            addLog(state.year, 'sect', `【薪火相传】${actor.name}收${partner.name}为亲传弟子，悉心教导。`, 'minor');
          }
        }
      }
    }

    // 8. 宗门补员、堂口微调、分红积累、大宗育才、圣子冷却、扩张、灭门战与宗门战 & 宗门新生兜底
    let pendingDraftWar = null;
    for (const sect of state.sects) {
      if (!sect.alive) continue;
      ensureSectHalls(sect);
      if (sect.pursuitCooldown > 0) sect.pursuitCooldown -= 1;
      if ((sect.saintCooldown || 0) > 0) sect.saintCooldown -= 1;

      // AI 宗门堂口自动配比微调与顺畅升级（玩家任掌门时禁绝 AI 越俎代庖）
      const isPlayerLeadingThisSect = (sect.id === p.sectId && p.role === '掌门');
      if (!isPlayerLeadingThisSect && !sect.isPlayerFounded && Math.random() < 0.12) {
        if (sect.annihilationWarWith || sect.aggressiveness >= 65) {
          setSectHallRatios(sect, { xuncha: 25, zhubao: 20, waiwu: 20, yanwu: 35 });
        } else if (sect.style === 'righteous') {
          setSectHallRatios(sect, { xuncha: 25, zhubao: 30, waiwu: 25, yanwu: 20 });
        } else if (sect.style === 'sinister') {
          setSectHallRatios(sect, { xuncha: 35, zhubao: 20, waiwu: 15, yanwu: 30 });
        } else {
          setSectHallRatios(sect, { xuncha: 20, zhubao: 35, waiwu: 25, yanwu: 20 });
        }
      }
      if (!isPlayerLeadingThisSect && Math.random() < 0.08) {
        const hallKeys = GameConfig.HALL_DEFS.map(d => d.key);
        const pickKey = hallKeys[GameUtils.randInt(0, hallKeys.length - 1)];
        const upCost = getHallUpgradeCost(sect, sect.halls[pickKey].level);
        if (sect.halls[pickKey].level < 5 && sect.treasury > upCost * 4) {
          sect.treasury -= upCost;
          sect.halls[pickKey].level += 1;
        }
      }

      const hallBonuses = getSectHallBonuses(sect);
      ensureSectVault(sect);
      if (!sect.recruitPolicy) sect.recruitPolicy = defaultRecruitPolicy(sect.tier);
      const cap = getSectCapacity(sect.id);
      const members = getSectMembers(sect.id, true);
      const safeLine = getSectSafeLine(sect);
      const sectLeader = members.find(m => m.role === '掌门' && !m.isSecludedAncestor);
      if (members.length < cap && sect.treasury >= 120) {
        const recruits = members.length < cap - 2 ? 2 : 1;
        const pol = sect.recruitPolicy;
        const rootTiers = ['wei', 'zhen', 'yi', 'tian'];
        const minRIdx = Math.max(0, rootTiers.indexOf(pol.minRootTier || 'wei'));
        const minRealm = Math.max(0, pol.minRealm || 0);
        let absorbedAny = false;
        for (let rcIdx = 0; rcIdx < recruits; rcIdx++) {
          let absorbed = false;
          const rogueMatches = state.rogueNpcs.filter(r => {
            if (r.regionId !== sect.regionId || (r.injuredYears || 0) > 0 || r.status === '秘境中') return false;
            if ((r.realmIndex || 0) < minRealm) return false;
            if ((r.realmIndex || 0) >= (sect.tier || 1) + 2) return false;
            const rRootIdx = rootTiers.indexOf(r.spiritRoot && r.spiritRoot.tier);
            if (rRootIdx < minRIdx) return false;
            if (sect.style === 'righteous' && (r.morality || 0) < -10) return false;
            if (sect.style === 'sinister' && (r.morality || 0) > 20) return false;
            if (r.ruinedBySectId === sect.id) return false;
            if (sectLeader && (r.relations && (r.relations.enemyIds || []).includes(sectLeader.id))) return false;
            return true;
          });
          if (rogueMatches.length > 0 && Math.random() < 0.65) {
            const weighted = [];
            for (const r of rogueMatches) {
              const ft = r.formerSectTitle || '';
              let w = 10 * (1 + (r.realmIndex || 0) * 2);
              if (ft.includes('叛逃') || ft.includes('逐出')) {
                w = (sect.style === 'righteous' ? 1 : 6) * (1 + (r.realmIndex || 0) * 2);
              } else if (ft.includes('覆灭') && r.ruinedBySectId && getSectRelation(sect.id, r.ruinedBySectId) === '血仇') {
                w = 35 * (1 + (r.realmIndex || 0) * 2);
              }
              weighted.push({ r, w });
            }
            const sumW = weighted.reduce((acc, x) => acc + x.w, 0);
            let rollW = Math.random() * sumW;
            let pick = weighted[0].r;
            for (const itemW of weighted) {
              rollW -= itemW.w;
              if (rollW <= 0) { pick = itemW.r; break; }
            }
            const oldTitle = pick.formerSectTitle || '';
            state.rogueNpcs = state.rogueNpcs.filter(r => r.id !== pick.id);
            pick.sectId = sect.id;
            pick.role = pick.realmIndex >= (sect.tier + 1) ? '核心客卿' : '弟子';
            pick.loyalty = 65;
            pick.regionId = sect.regionId;
            pick.tileIndex = sect.homeTileIndex;
            pick.formerSectTitle = null;
            pick.ruinedBySectId = null;
            state.npcs.push(pick);
            absorbedAny = true;
            const tag = oldTitle.includes('覆灭') ? '旧宗遗孤归附' : (oldTitle.includes('叛逃') || oldTitle.includes('逐出') ? '戴罪改投' : '散修归宗');
            addBiography(pick, `响应【${sect.name}】招贤纳士，${tag}拜入山门成为${pick.role}。`, false);
            addLog(state.year, 'sect', `【${tag}】${oldTitle ? oldTitle + ' ' : '散修 '}「${pick.name}」投靠${sect.name}并正式拜入山门！`, 'minor');
            absorbed = true;
          }
          if (absorbed) continue;

          let chosenIdx = minRIdx;
          const rRoll = Math.random();
          if (rRoll < 0.08) chosenIdx = Math.max(minRIdx, 3);
          else if (rRoll < 0.25 || (hallBonuses.waiwuTaskBonus > 0 && Math.random() < hallBonuses.waiwuTaskBonus * 0.45)) chosenIdx = Math.max(minRIdx, 2);
          else if (rRoll < 0.65) chosenIdx = Math.max(minRIdx, 1);
          const fRoot = rootTiers[chosenIdx];
          const recRealm = Math.min(3, minRealm);
          const recMorality = sect.style === 'righteous' ? GameUtils.randInt(10, 80) : (sect.style === 'sinister' ? GameUtils.randInt(-80, -10) : GameUtils.randInt(-25, 45));
          const newbie = createNpc({
            sectId: sect.id, realmIndex: recRealm, subStage: 0, age: GameUtils.randInt(14 + recRealm * 8, 22 + recRealm * 12), role: '弟子',
            regionId: sect.regionId, tileIndex: sect.homeTileIndex, forcedRootTier: fRoot, customMorality: recMorality
          });
          registerKnownName(newbie);
          state.npcs.push(newbie);
        }
        if (absorbedAny) rerankSect(sect.id, true);
      } else if (members.length < 48 && sect.tier >= 2 && sect.treasury > safeLine * 1.5 && Math.random() < 0.12) {
        // 破格招揽高阶散修客卿/长老（允许略超常规编制上限至 48）
        const highRogues = state.rogueNpcs.filter(r => {
          if (r.regionId !== sect.regionId || (r.injuredYears || 0) > 0 || r.status === '秘境中') return false;
          if (r.realmIndex < sect.tier + 1 || r.realmIndex >= sect.tier + 3) return false;
          if (sect.style === 'righteous' && (r.morality || 0) < -10) return false;
          if (sect.style === 'sinister' && (r.morality || 0) > 20) return false;
          if (r.ruinedBySectId === sect.id) return false;
          if (sectLeader && (r.relations && (r.relations.enemyIds || []).includes(sectLeader.id))) return false;
          return true;
        });
        if (highRogues.length > 0) {
          highRogues.sort((a, b) => b.realmIndex - a.realmIndex);
          const pick = highRogues[0];
          state.rogueNpcs = state.rogueNpcs.filter(r => r.id !== pick.id);
          pick.sectId = sect.id;
          pick.role = '核心客卿';
          pick.loyalty = 68;
          pick.regionId = sect.regionId;
          pick.tileIndex = sect.homeTileIndex;
          pick.formerSectTitle = null;
          pick.ruinedBySectId = null;
          state.npcs.push(pick);
          rerankSect(sect.id, true);
          addBiography(pick, `受【${sect.name}】破格礼聘入宗，授职【${pick.role}】。`, true);
          addLog(state.year, 'sect', `【破格礼聘】${sect.name}礼聘高阶散修「${pick.name}」入宗出任【${pick.role}】！`, sect.id === p.sectId ? 'major' : 'minor');
        }
      }

      // 顶级圣地与一流大宗倾注资源栽培天/异灵根年轻苗子
      if (sect.tier >= 2 && sect.treasury >= 500) {
        const geniuses = members.filter(m => !m.isPlayer && !m.isSecludedAncestor && m.spiritRoot && (m.spiritRoot.tier === 'tian' || m.spiritRoot.tier === 'yi'));
        if (geniuses.length > 0 && Math.random() < 0.08) {
          const g = geniuses[GameUtils.randInt(0, geniuses.length - 1)];
          if ((g.daoInjury || 0) > 0) g.daoInjury -= 1;
          else g.physique = Number(Math.min(1.45, g.physique + 0.02).toFixed(2));
        }
      }

      rerankSect(sect.id, false);
      updateSectAggressiveness(sect);
      checkSectTierPromotion(sect);

      const econ = getSectEconomyBreakdown(sect.id);
      let netKeep = econ.netTreasuryDelta;
      // 附庸宗门进贡（25% 净盈余上贡宗主并维持同盟；战力反超宗主可独立反叛；支援个人附庸进贡玩家）
      const sectThreatsCheck = (state.expeditions || []).filter(e =>
        e.mission === 'attack' && e.sectId !== sect.id &&
        (e.targetSectId === sect.id || (getTile(e.regionId, e.targetTile) && getTile(e.regionId, e.targetTile).owner === sect.id))
      );
      if (sect.suzerainId === 'player') {
        if (p.alive) {
          if (netKeep > 0) {
            const tribute = Math.floor(netKeep * 0.25);
            netKeep -= tribute;
            p.spiritStones += tribute;
            if (tribute > 0 && state.year % 5 === 0) {
              addLog(state.year, 'sect', `【个人附庸年贡】附庸宗门【${sect.name}】向${p.name}呈上岁贡 ${GameUtils.formatNumber(tribute)} 灵石。`);
            }
          }
        } else {
          sect.suzerainId = null;
        }
      } else if (sect.suzerainId) {
        const suz = getSect(sect.suzerainId);
        if (!suz || !suz.alive) {
          sect.suzerainId = null;
          sect.underAttackSinceYear = 0;
        } else {
          setSectRelation(sect.id, suz.id, '同盟');
          if (sectThreatsCheck.length > 0) {
            if (!sect.underAttackSinceYear) sect.underAttackSinceYear = state.year;
            const suzDefending = (state.expeditions || []).some(e => e.sectId === suz.id && e.mission === 'defend' && e.regionId === sect.regionId);
            if (suzDefending) {
              sect.underAttackSinceYear = 0;
            } else if (state.year - sect.underAttackSinceYear >= 3) {
              sect.suzerainId = null;
              sect.underAttackSinceYear = 0;
              setSectRelation(sect.id, suz.id, '血仇');
              addLog(state.year, 'sect', `【弃藩自保】${sect.name}遭强敌围攻三载而宗主${suz.name}坐视不救，遂宣布独立并与旧主结为血仇！`);
              addChronicle(sect.regionId, `【弃藩自立】${sect.name}愤于${suz.name}三载不援，举旗独立！`);
            }
          } else {
            sect.underAttackSinceYear = 0;
          }
          if (sect.suzerainId && netKeep > 0) {
            const tribute = Math.floor(netKeep * 0.25);
            netKeep -= tribute;
            suz.treasury = Math.min(50000000, suz.treasury + tribute);
          }
          if (sect.suzerainId && !sect.isPlayerFounded && sect.id !== p.sectId && getSectConventionalPower(sect.id) > getSectConventionalPower(suz.id) * 1.15 && Math.random() < 0.18) {
            sect.suzerainId = null;
            sect.underAttackSinceYear = 0;
            setSectRelation(sect.id, suz.id, '血仇');
            addLog(state.year, 'sect', `【附庸反叛】${sect.name}羽翼已丰，宣布脱离${suz.name}自立，两宗结为血仇！`);
            addChronicle(sect.regionId, `【附庸独立】${sect.name}战力反超宗主${suz.name}，举旗独立！`);
          }
        }
      } else {
        sect.underAttackSinceYear = 0;
      }
      sect.treasury = Math.min(50000000, Math.max(0, sect.treasury + netKeep));
      sect.fiscalDeficit = Boolean(econ.fiscalDeficit);
      if (sect.fiscalDeficit && Math.random() < 0.08) {
        addLog(state.year, 'sect', `【宗门赤字】${sect.name}护山大阵与高阶奉养入不敷出，弟子供奉减半且修炼增益暂失！`, sect.id === p.sectId ? 'major' : 'minor');
      }

      // 贮宝堂年度自动采购（仅限固定价破境/温脉丹；玩家任掌门且未开启自动采购时跳过，彻底杜绝掌门库房乱烧钱）
      const pillCap = getSectVaultPillCap(sect);
      if (sect.treasury > safeLine && netKeep > 0 && (!isPlayerLeadingThisSect || sect.autoRestockVault)) {
        const v = ensureSectVault(sect);
        let budget = Math.min(sect.treasury - safeLine, Math.max(Math.floor(netKeep * 0.45), Math.floor((sect.treasury - safeLine) * 0.22)));
        const tryBuyPill = (pKey) => {
          const cost = getPillMarketPriceForVault(pKey);
          if ((v.pills[pKey] || 0) < pillCap && budget >= cost && sect.treasury - cost >= safeLine) {
            v.pills[pKey] = (v.pills[pKey] || 0) + 1;
            sect.treasury -= cost;
            budget -= cost;
            return true;
          }
          return false;
        };
        if (sect.tier === 1) {
          const rP = Math.random();
          if (rP < 0.55) tryBuyPill('pojing_low');
          else tryBuyPill('wenmai');
          if (v.items.length < 10 && Math.random() < 0.35) {
            const itTier = Math.random() < 0.20 ? 1 : 0;
            const eq = Math.random() < 0.5 ? createGongfa(itTier) : createFabao(itTier);
            if (budget >= eq.price && sect.treasury - eq.price >= safeLine) {
              v.items.push(eq); sect.treasury -= eq.price; budget -= eq.price;
            }
          }
        } else if (sect.tier === 2) {
          const rP = Math.random();
          if (rP < 0.55) tryBuyPill('pojing_mid');
          else tryBuyPill('wenmai');
          if (v.items.length < 12 && Math.random() < 0.45) {
            const eq = Math.random() < 0.5 ? createGongfa(1) : createFabao(1);
            if (budget >= eq.price && sect.treasury - eq.price >= safeLine) {
              v.items.push(eq); sect.treasury -= eq.price; budget -= eq.price;
            }
          }
        } else {
          const rP = Math.random();
          if (rP < 0.45) tryBuyPill('pojing_high');
          else if (rP < 0.90) tryBuyPill('pojing_supreme');
          else tryBuyPill('wenmai');
          if (v.items.length < 14 && Math.random() < 0.50) {
            const eq = Math.random() < 0.5 ? createGongfa(1) : createFabao(1);
            if (budget >= eq.price && sect.treasury - eq.price >= safeLine) {
              v.items.push(eq); sect.treasury -= eq.price; budget -= eq.price;
            }
          }
        }
      }

      // AI 宗门护山大阵与领地守御法阵升级（玩家任掌门时由玩家自行决断）
      if (!isPlayerLeadingThisSect) {
        if (sect.arrayShattered) {
          const repCost = getArrayRepairCost(sect);
          if (sect.treasury >= repCost + Math.round(safeLine * 0.4)) {
            sect.treasury -= repCost;
            sect.arrayShattered = false;
            addLog(state.year, 'sect', `【大阵重筑】${sect.name}动用底蕴 ${GameUtils.formatNumber(repCost)} 修复了护山大阵！`, sect.id === p.sectId ? 'major' : 'minor');
          }
        } else if ((sect.arrayLevel || 1) < 10 && sect.treasury > safeLine * 2.5 && Math.random() < 0.08) {
          const arrCost = getArrayUpgradeCost(sect);
          if (sect.treasury - arrCost > safeLine * 1.5) {
            sect.treasury -= arrCost;
            sect.arrayLevel = (sect.arrayLevel || 1) + 1;
            addLog(state.year, 'sect', `【阵道精进】${sect.name}耗资 ${GameUtils.formatNumber(arrCost)} 将护山大阵升级至 Lv.${sect.arrayLevel}！`, sect.id === p.sectId ? 'major' : 'minor');
          }
        } else if (sect.treasury > safeLine * 2 && Math.random() < 0.08) {
          const ownedForArr = getSectOwnedTiles(sect.id).filter(o => o.tileIndex !== sect.homeTileIndex || o.regionId !== sect.regionId);
          for (const o of ownedForArr) {
            const aInfo = getTileArrayUpgradeInfo(o.regionId, o.tileIndex);
            if (aInfo.canUpgrade && sect.treasury - aInfo.cost > safeLine * 1.5) {
              sect.treasury -= aInfo.cost;
              if (!o.tile.arrayType) o.tile.arrayType = o.tile.type === 'vein' && Math.random() < 0.35 ? 'sixiang' : 'xuanwu';
              o.tile.arrayLevel = aInfo.nextLevel;
              addLog(state.year, 'sect', `【领地布阵】${sect.name}耗资 ${GameUtils.formatNumber(aInfo.cost)} 为「${o.tile.name}」修筑${getTileArrayTypeMeta(o.tile.arrayType).name}至 Lv.${aInfo.nextLevel}！`, 'minor');
              break;
            }
          }
        }
      }

      // 宗门分宗裂派（长老<35 或 核心客卿<55 不满旧主时携弟子另立山头）
      const disloyalElders = members.filter(m => !m.isPlayer && !m.isSecludedAncestor && (
        ((m.role === '核心客卿') && (m.loyalty || 50) < 55) ||
        ((m.role === '长老' || m.role === '太上长老') && (m.loyalty || 50) < 35)
      ));
      const splitChance = disloyalElders.some(m => m.role === '核心客卿') ? 0.08 : 0.04;
      if (members.length >= cap - 1 && !sect.isPlayerFounded && disloyalElders.length > 0 && Math.random() < splitChance) {
        const splitElder = disloyalElders[GameUtils.randInt(0, disloyalElders.length - 1)];
        const rCfg = getRegionConfig(sect.regionId);
        const regTiles = getRegionTiles(sect.regionId);
        const openIdx = regTiles.findIndex(t => (t.type === 'wild' || t.type === 'vein') && !t.owner);
        if (openIdx >= 0) {
          const usedNames = new Set(state.sects.map(s => s.name));
          const childSect = generateSectDefinition({ ...rCfg, sectTier: 1 }, openIdx, usedNames, state.sects.length);
          state.sects.push(childSect);
          regTiles[openIdx].type = 'sect';
          regTiles[openIdx].sectId = childSect.id;
          regTiles[openIdx].name = childSect.name;
          regTiles[openIdx].owner = childSect.id;
          const prevRoleLabel = splitElder.role;
          splitElder.sectId = childSect.id;
          splitElder.role = '掌门';
          splitElder.loyalty = 95;
          splitElder.regionId = rCfg.id;
          splitElder.tileIndex = openIdx;
          const followers = members.filter(m => !m.isPlayer && !m.isSecludedAncestor && m.id !== splitElder.id && m.role === '弟子')
            .slice(0, GameUtils.randInt(3, 5));
          for (const f of followers) {
            if (sect.saintChildId === f.id) sect.saintChildId = null;
            f.sectId = childSect.id;
            f.regionId = rCfg.id;
            f.tileIndex = openIdx;
          }
          setSectRelation(sect.id, childSect.id, '交恶');
          addBiography(splitElder, `不满【${sect.name}】掣肘，携 ${followers.length} 名弟子出走并于${rCfg.name}另立【${childSect.name}】。`, true);
          const splitMsg = `【裂派分宗】${sect.name}${prevRoleLabel}「${splitElder.name}」不满旧主，携 ${followers.length} 名弟子另立【${childSect.name}】！`;
          addLog(state.year, 'sect', splitMsg);
          addChronicle(rCfg.id, splitMsg);
        }
      }

      // 灭门大战：通过格网行军军团持续攻伐直至一方覆灭
      if (sect.annihilationWarWith) {
        const enemySect = getSect(sect.annihilationWarWith);
        if (!enemySect || !enemySect.alive) {
          sect.annihilationWarWith = null;
        } else {
          const alreadyMarching = (state.expeditions || []).some(e => e.sectId === sect.id && e.mission === 'attack' && e.targetSectId === enemySect.id);
          if (!alreadyMarching && Math.random() < 0.65) {
            const enemyTiles = getSectOwnedTiles(enemySect.id).filter(o => o.regionId === sect.regionId);
            if (enemyTiles.length > 0) {
              const targetObj = enemyTiles.find(o => o.tile.type !== 'sect') || enemyTiles[0];
              launchExpedition({
                sectId: sect.id, targetSectId: enemySect.id,
                regionId: targetObj.regionId, targetTile: targetObj.tileIndex,
                mission: 'attack', isAnnihilation: true
              });
            }
          }
          continue;
        }
      }

      const owned = getSectOwnedTiles(sect.id);
      const claimCost = 150 * (sect.tier === 3 ? 20 : (sect.tier === 2 ? 5 : 1));
      if (!isPlayerLeadingThisSect && sect.treasury >= claimCost + 120 && Math.random() < (0.10 + sect.aggressiveness * 0.002)) {
        const regTiles = getRegionTiles(sect.regionId);
        const neutralTargets = [];
        for (const o of owned) {
          if (o.regionId !== sect.regionId) continue;
          for (const nIdx of getNeighborIndices(o.tileIndex)) {
            const nt = regTiles[nIdx];
            if (nt && !nt.fixedNeutral && !nt.owner) neutralTargets.push(nIdx);
          }
        }
        if (neutralTargets.length > 0) {
          const pick = neutralTargets[GameUtils.randInt(0, neutralTargets.length - 1)];
          sect.treasury -= claimCost; regTiles[pick].owner = sect.id;
          addLog(state.year, 'sect', `【开疆拓土】${sect.name}插旗占领${getRegionConfig(sect.regionId).name}·${regTiles[pick].name}。`, sect.id === p.sectId ? 'major' : 'minor');
        }
      }

      // AI 地脉开垦与灵脉升品（盈余丰厚超过安全线 4 倍时启动）
      if (!isPlayerLeadingThisSect && sect.treasury > safeLine * 4 && Math.random() < 0.06) {
        for (const o of owned) {
          const vInfo = getTileVeinUpgradeInfo(o.regionId, o.tileIndex);
          if (vInfo.canUpgrade && sect.treasury - vInfo.cost > safeLine * 2.5) {
            sect.treasury -= vInfo.cost;
            const oTile = o.tile;
            const gMeta = {
              low: { grade: 'low', gradeLabel: '下品灵脉', mult: 0.8 },
              mid: { grade: 'mid', gradeLabel: '中品灵脉', mult: 1.0 },
              high: { grade: 'high', gradeLabel: '上品灵脉', mult: 1.5 }
            }[vInfo.nextGrade];
            if (oTile.type === 'wild') {
              const vNames = GameConfig.REGION_LEXICON.veinNames;
              oTile.type = 'vein';
              oTile.name = vNames[GameUtils.randInt(0, vNames.length - 1)];
            }
            oTile.veinGrade = gMeta.grade;
            oTile.veinGradeLabel = gMeta.gradeLabel;
            oTile.veinMult = gMeta.mult;
            oTile.desc = `【${gMeta.gradeLabel} · 产出×${gMeta.mult}】经过地脉开垦培育的灵脉，占领后稳定产出底蕴并提升全宗修炼速度 +4% 与分红补贴 +10%。`;
            addLog(state.year, 'sect', `【地脉开垦】${sect.name}耗资 ${GameUtils.formatNumber(vInfo.cost)} 将【${oTile.name}】升品为${vInfo.toLabel}！`);
            break;
          }
        }
      }

      // 宗门外围领地驻守分派（掌门与闭死关老祖驻山门，≥40%留守，其余空闲战力进驻外围领地）
      assignSectGarrisons(sect);

      // AI 军团调度：先检查是否遭敌军压境（优先发兵协防 + 实兵盟友/附庸驰援），否则评估扩张讨伐（玩家任掌门时禁绝 AI 主动宣战）
      const incomingThreats = sectThreatsCheck;
      if (incomingThreats.length > 0) {
        const threat = incomingThreats[0];
        const hasDefend = (state.expeditions || []).some(e => e.sectId === sect.id && e.mission === 'defend' && e.regionId === threat.regionId && e.targetTile === threat.targetTile);
        if (!hasDefend) {
          launchExpedition({
            sectId: sect.id, targetSectId: threat.sectId,
            regionId: threat.regionId, targetTile: threat.targetTile,
            mission: 'defend'
          });
        }
        // 实兵派遣盟友/宗主/附庸军团驰援（不作弊瞬移；怯战背约则受外交惩罚）
        for (const ally of state.sects) {
          if (!ally.alive || ally.id === sect.id || ally.id === threat.sectId) continue;
          const isLinked = isVassalOrSuzerain(sect.id, ally.id) || getSectRelation(sect.id, ally.id) === '同盟';
          if (!isLinked || ally.regionId !== threat.regionId) continue;
          const allyDefending = (state.expeditions || []).some(e => e.sectId === ally.id && e.mission === 'defend' && e.regionId === threat.regionId && e.targetTile === threat.targetTile);
          if (allyDefending) continue;
          const isSuzOrVas = isVassalOrSuzerain(sect.id, ally.id);
          const allyPlayerLead = (ally.id === p.sectId && p.role === '掌门');
          if (allyPlayerLead) continue;
          if (isSuzOrVas || (!ally.annihilationWarWith && ally.treasury >= 500)) {
            launchExpedition({ sectId: ally.id, targetSectId: threat.sectId, regionId: threat.regionId, targetTile: threat.targetTile, mission: 'defend' });
          } else if (!isSuzOrVas && Math.random() < 0.35) {
            setSectRelation(sect.id, ally.id, '中立');
            ally.affinity = GameUtils.clamp((ally.affinity || 0) - 20, -100, 100);
            addLog(state.year, 'sect', `【盟约背弃】${sect.name}遭${getSect(threat.sectId) ? getSect(threat.sectId).name : '强敌'}压境，盟友${ally.name}坐视不援导致同盟瓦解（亲密 -20）！`);
          }
        }
        continue;
      }

      if (isPlayerLeadingThisSect) continue;

      const warCost = 250 * (sect.tier === 3 ? 20 : (sect.tier === 2 ? 5 : 1));
      const homeOwnedCount = owned.filter(o => o.regionId === sect.regionId).length;
      const topMemberRealm = members.reduce((mx, m) => Math.max(mx, m.realmIndex || 0), 0);
      if (sect.tier >= 2 && topMemberRealm >= 4 && homeOwnedCount >= 10 && sect.treasury > 30000 && Math.random() < 0.05) {
        const myPow = getSectConventionalPower(sect.id);
        const crossCands = [];
        for (const rCfg of state.regionConfigs) {
          if (rCfg.id === sect.regionId) continue;
          const regTiles = getRegionTiles(rCfg.id);
          for (let tIdx = 0; tIdx < regTiles.length; tIdx++) {
            const nt = regTiles[tIdx];
            if (!nt || !nt.owner || nt.owner === sect.id) continue;
            const defSect = getSect(nt.owner);
            if (!defSect || !defSect.alive || isVassalOrSuzerain(sect.id, defSect.id) || getSectRelation(sect.id, defSect.id) === '同盟') continue;
            const aggrTowardTarget = defSect.id === p.sectId ? Math.max(0, sect.aggressiveness - Math.round((p.deterrence || 0) * 0.35)) : sect.aggressiveness;
            if (defSect.id === p.sectId && getSectRelation(sect.id, defSect.id) !== '血仇' && aggrTowardTarget < 45) continue;
            if (myPow <= getSectConventionalPower(defSect.id) * 0.95) continue;
            const hasBh = owned.some(o => o.regionId === rCfg.id);
            const route = hasBh
              ? findClosestReachableLaunchTile(sect.id, rCfg.id, tIdx)
              : (findWarPath(sect.id, rCfg.id, rCfg.teleportIdx, tIdx) ? { startTile: rCfg.teleportIdx } : null);
            const crossArrayCost = hasBh ? 0 : getCrossRegionCost(rCfg.id, 'array');
            const needCost = warCost * 2 + crossArrayCost + 10000;
            if (route && sect.treasury >= needCost) {
              crossCands.push({ regionId: rCfg.id, tileIdx: tIdx, defSect });
            }
          }
        }
        if (crossCands.length > 0) {
          const cPick = crossCands[GameUtils.randInt(0, crossCands.length - 1)];
          launchExpedition({
            sectId: sect.id, targetSectId: cPick.defSect.id,
            regionId: cPick.regionId, targetTile: cPick.tileIdx,
            mission: 'attack'
          });
          continue;
        }
      }

      if (sect.treasury >= warCost + 150 && Math.random() < 0.14) {
        const regTiles = getRegionTiles(sect.regionId);
        const myPow = getSectConventionalPower(sect.id);
        const warCandidates = [];
        const seenTiles = new Set();
        for (const o of owned) {
          if (o.regionId !== sect.regionId) continue;
          for (const nIdx of getNeighborIndices(o.tileIndex)) {
            const nt = regTiles[nIdx];
            if (!nt || !nt.owner || nt.owner === sect.id || seenTiles.has(nIdx)) continue;
            const defSect = getSect(nt.owner);
            if (!defSect || !defSect.alive || isVassalOrSuzerain(sect.id, defSect.id)) continue;
            if (sect.tier === 3 && defSect.tier === 1) continue;
            const rel = getSectRelation(sect.id, defSect.id);
            if (rel === '同盟') continue;
            const effAggr = defSect.id === p.sectId ? Math.max(0, sect.aggressiveness - Math.round((p.deterrence || 0) * 0.35)) : sect.aggressiveness;
            if ((rel === '血仇' || effAggr >= 70) && myPow > getSectConventionalPower(defSect.id) * 0.90) {
              if (findClosestReachableLaunchTile(sect.id, sect.regionId, nIdx) === null) continue;
              seenTiles.add(nIdx);
              warCandidates.push({ tileIdx: nIdx, defSect });
            }
          }
        }
        // 已结【血仇】的同洲敌宗，若战线路径可达（或拥有沿途通行权）方允许跨格远征
        for (let tIdx = 0; tIdx < regTiles.length; tIdx++) {
          const nt = regTiles[tIdx];
          if (!nt || !nt.owner || nt.owner === sect.id || seenTiles.has(tIdx)) continue;
          const defSect = getSect(nt.owner);
          if (!defSect || !defSect.alive || isVassalOrSuzerain(sect.id, defSect.id)) continue;
          if (sect.tier === 3 && defSect.tier === 1) continue;
          if (getSectRelation(sect.id, defSect.id) === '血仇' && myPow > getSectConventionalPower(defSect.id) * 0.90) {
            if (findClosestReachableLaunchTile(sect.id, sect.regionId, tIdx) === null) continue;
            seenTiles.add(tIdx);
            warCandidates.push({ tileIdx: tIdx, defSect });
          }
        }
        if (warCandidates.length > 0) {
          const pick = warCandidates[GameUtils.randInt(0, warCandidates.length - 1)];
          // 若是主角所在宗门、且主角非掌门时，在弱肉强食模式且冷却归零，有概率先弹出宗门征召令！
          if (!options.skipSeclusionChecks && state.difficultyMode === 'ruthless' && p.oppressionCooldown === 0 && ((p.sectId === sect.id && p.role !== '掌门') || p.sectId === pick.defSect.id) && Math.random() < 0.55) {
            pendingDraftWar = { atkSect: sect, defSect: pick.defSect, tileIdx: pick.tileIdx };
          } else {
            launchExpedition({
              sectId: sect.id, targetSectId: pick.defSect.id,
              regionId: sect.regionId, targetTile: pick.tileIdx,
              mission: 'attack'
            });
          }
        }
      }
    }

    // 推进所有格网行军中的宗门军团（遭遇战与攻城结算）
    const expStepRes = stepExpeditionsForYear(options);
    const desperateSiegeEvent = expStepRes ? expStepRes.desperateSiegeEvent : null;

    // 高阶散修开宗自立（大洲宗门 < 5 且存在元婴+、灵石≥15000、健康散修时 10% 触发；化神+直建二流大宗）
    if (Math.random() < 0.10) {
      const regCounts = {};
      for (const s of state.sects) if (s.alive) regCounts[s.regionId] = (regCounts[s.regionId] || 0) + 1;
      const founder = state.rogueNpcs.find(r =>
        !r.injuredYears && r.status === '正常' && r.realmIndex >= 3 && (r.spiritStones || 0) >= 15000 &&
        (regCounts[r.regionId] || 0) < 5
      );
      if (founder) {
        const regTiles = getRegionTiles(founder.regionId);
        const openIdx = regTiles.findIndex(t => (t.type === 'vein' || t.type === 'wild') && !t.owner);
        if (openIdx >= 0) {
          const rCfg = getRegionConfig(founder.regionId);
          const usedNames = new Set(state.sects.map(s => s.name));
          const newSect = generateSectDefinition({ ...rCfg, sectTier: founder.realmIndex >= 4 ? 2 : 1 }, openIdx, usedNames, state.sects.length);
          founder.spiritStones -= 12000;
          newSect.treasury = Math.max(newSect.treasury, 8000);
          state.sects.push(newSect);
          regTiles[openIdx].type = 'sect'; regTiles[openIdx].sectId = newSect.id; regTiles[openIdx].name = newSect.name; regTiles[openIdx].owner = newSect.id;
          state.rogueNpcs = state.rogueNpcs.filter(r => r.id !== founder.id);
          founder.sectId = newSect.id; founder.role = '掌门'; founder.loyalty = 95;
          founder.tileIndex = openIdx; founder.formerSectTitle = null;
          state.npcs.push(founder);
          for (let k = 0; k < 3; k++) {
            const d = createNpc({ sectId: newSect.id, realmIndex: 0, subStage: 0, role: '弟子', regionId: rCfg.id, tileIndex: openIdx });
            registerKnownName(d); state.npcs.push(d);
          }
          const fMsg = `【散修开宗】${GameConfig.REALMS[founder.realmIndex].name}期散修大能「${founder.name}」于${rCfg.name}圈地开山，创立【${newSect.name}】（${newSect.tierName}）！`;
          addBiography(founder, `于${rCfg.name}创立【${newSect.name}】自立门户。`, true);
          addLog(state.year, 'sect', fMsg);
          addChronicle(rCfg.id, fMsg);
        }
      }
    }

    // 强横散修夺宗自立（6%/年，每大洲每 50 年冷却，禁止对玩家任掌门宗门下手）
    if (!state.lastUsurpYearByRegion) state.lastUsurpYearByRegion = {};
    if (Math.random() < 0.06) {
      const strongRogues = state.rogueNpcs.filter(r => !r.injuredYears && r.status === '正常' && r.realmIndex >= 3);
      for (const usurper of strongRogues) {
        const lastU = state.lastUsurpYearByRegion[usurper.regionId] || -100;
        if (state.year - lastU < 50) continue;
        const weakSect = state.sects.find(s => {
          if (!s.alive || s.regionId !== usurper.regionId || (s.id === p.sectId && p.role === '掌门')) return false;
          const mems = getSectMembers(s.id, false);
          const maxR = mems.reduce((mx, m) => Math.max(mx, m.realmIndex), 0);
          return (usurper.realmIndex >= maxR + 2) || (calcCombatPower(usurper) > getSectConventionalPower(s.id) * 1.35);
        });
        if (weakSect) {
          state.lastUsurpYearByRegion[usurper.regionId] = state.year;
          const oldLeader = getSectMembers(weakSect.id, false).find(m => m.role === '掌门');
          if (oldLeader) {
            if (oldLeader.id === 'player') {
              p.sectId = null; p.role = '散修';
            } else {
              oldLeader.sectId = null; oldLeader.role = '散修'; oldLeader.formerSectTitle = `原${weakSect.name}掌门（遭夺宗）`;
              state.npcs = state.npcs.filter(n => n.id !== oldLeader.id);
              state.rogueNpcs.push(oldLeader);
            }
          }
          state.rogueNpcs = state.rogueNpcs.filter(r => r.id !== usurper.id);
          usurper.sectId = weakSect.id; usurper.role = '掌门'; usurper.loyalty = 95;
          usurper.tileIndex = weakSect.homeTileIndex;
          state.npcs.push(usurper);
          weakSect.affinity = -10;
          const uMsg = `【夺宗自立】横行散修「${usurper.name}」（${GameConfig.REALMS[usurper.realmIndex].name}）强闯【${weakSect.name}】逐走旧主，鸠占鹊巢自任掌门！`;
          addBiography(usurper, `以绝强武力夺取【${weakSect.name}】山门自立为掌门。`, true);
          addLog(state.year, 'sect', uMsg);
          addChronicle(weakSect.regionId, uMsg);
          break;
        }
      }
    }

    // 宗门新生兜底（当存活宗门 < 8，或任一大洲存活宗门 < 2 且有无主地时，高阶散修重建道统防空心化）
    const aliveSects = state.sects.filter(s => s.alive);
    const needyReg = state.regionConfigs.find(rc => aliveSects.filter(s => s.regionId === rc.id).length < 2);
    if ((aliveSects.length < 8 && Math.random() < 0.20) || (needyReg && Math.random() < 0.12)) {
      const targetRegPool = needyReg
        ? state.rogueNpcs.filter(r => !r.injuredYears && r.realmIndex >= 2 && r.regionId === needyReg.id)
        : state.rogueNpcs.filter(r => !r.injuredYears && r.realmIndex >= 2);
      const fallbackPool = targetRegPool.length > 0 ? targetRegPool : state.rogueNpcs.filter(r => !r.injuredYears && r.realmIndex >= 2);
      const candidateFounder = fallbackPool.sort((a, b) => b.realmIndex - a.realmIndex)[0];
      if (candidateFounder) {
        const regTiles = getRegionTiles(candidateFounder.regionId);
        const openIdx = regTiles.findIndex(t => (t.type === 'vein' || t.type === 'wild') && !t.owner);
        if (openIdx >= 0) {
          const rCfg = getRegionConfig(candidateFounder.regionId);
          const usedNames = new Set(state.sects.map(s => s.name));
          const newSect = generateSectDefinition({ ...rCfg, sectTier: candidateFounder.realmIndex >= 4 ? 2 : 1 }, openIdx, usedNames, state.sects.length);
          state.sects.push(newSect);
          regTiles[openIdx].type = 'sect'; regTiles[openIdx].sectId = newSect.id; regTiles[openIdx].name = newSect.name; regTiles[openIdx].owner = newSect.id;

          state.rogueNpcs = state.rogueNpcs.filter(r => r.id !== candidateFounder.id);
          candidateFounder.sectId = newSect.id; candidateFounder.role = '掌门'; candidateFounder.loyalty = 95;
          candidateFounder.tileIndex = openIdx; candidateFounder.formerSectTitle = null;
          state.npcs.push(candidateFounder);
          for (let k = 0; k < 3; k++) {
            const d = createNpc({ sectId: newSect.id, realmIndex: 0, subStage: 0, role: '弟子', regionId: rCfg.id, tileIndex: openIdx });
            registerKnownName(d); state.npcs.push(d);
          }
          addBiography(candidateFounder, `于${rCfg.name}开宗立派，创立【${newSect.name}】并任掌门。`, true);
          const rebirthMsg = `【道统新生】散修强者「${candidateFounder.name}」于${rCfg.name}开宗立派，创立【${newSect.name}】！`;
          addLog(state.year, 'sect', rebirthMsg);
          addChronicle(rCfg.id, rebirthMsg);
        }
      }
    }

    for (const rCfg of state.regionConfigs) checkAndFormRegionAlliance(rCfg.id);
    if (state.year - state.lastMarketRefreshYear >= 10) refreshMarketStock(false);
    if (p.sectId && state.year !== state.lastTaskRefreshYear) refreshSectTasks(false);
    if (state.year % 100 === 0) pruneForStorage();

    rebuildSpatialIndex();

    // 9. 敌宗追杀、死敌寻仇 & 五大主动压迫事件（含天机血榜悬赏）
    let pursuitEvent = null;
    let confrontationEvent = null;
    let nemesisEvent = null;
    let bountyEvent = null;
    let ambushEvent = null;
    let draftEvent = null;
    let tourneyEvent = null;
    let rivalEvent = null;
    let adventureEvent = null;
    let ultimatumEvent = null;
    let proactiveApprenticeEvent = null;
    let proactiveMasterEvent = null;
    let npcVisitEvent = null;

    if (!options.skipSeclusionChecks && p.alive) {
      if (state.pendingUltimatum) {
        ultimatumEvent = state.pendingUltimatum;
        state.pendingUltimatum = null;
      }
      const pTile = getTile(p.regionId, p.tileIndex);
      const isHighExposure = pTile.type === 'market' || (pTile.type === 'sect' && pTile.sectId !== p.sectId);
      const exposureProb = isHighExposure ? 0.20 : 0.05;

      const hostileSects = state.sects.filter(s => s.alive && s.id !== p.sectId && s.affinity < -30 && s.pursuitCooldown === 0);
      for (const hSect of hostileSects) {
        if (Math.random() < exposureProb) {
          hSect.pursuitCooldown = 10;
          const sameReg = hSect.regionId === p.regionId;
          const hPool = state.npcs.filter(n =>
            n.sectId === hSect.id && !n.isSecludedAncestor && n.status !== '秘境中' && n.status !== '闭关中' && (n.injuredYears || 0) === 0 &&
            (sameReg || n.realmIndex >= 3)
          );
          const maxHRealm = hPool.reduce((mx, n) => Math.max(mx, n.realmIndex), -1);
          if (hPool.length === 0 || p.realmIndex - maxHRealm >= 2) {
            const bFee = Math.round(500 * GameConfig.REALMS[p.realmIndex].priceMult);
            if (hSect.treasury >= bFee) {
              hSect.treasury -= bFee;
              p.bounty = (p.bounty || 0) + 25;
              addLog(state.year, 'player', `【耗资加赏】${hSect.name}暂无合适跨洲/同阶战力截杀${p.name}，遂耗资 ${GameUtils.formatNumber(bFee)} 灵石在天机血榜追加悬赏 +25（当前 ${p.bounty}）！`);
            }
            continue;
          }
          const pursuer = hPool.slice().sort((a, b) => Math.abs(a.realmIndex - p.realmIndex) - Math.abs(b.realmIndex - p.realmIndex))[0];
          pursuer.regionId = p.regionId;
          pursuer.tileIndex = p.tileIndex;
          rebuildSpatialIndex();

          if (p.sectId) {
            const ownSect = getSect(p.sectId);
            if (ownSect && p.regionId === ownSect.regionId && p.tileIndex === ownSect.homeTileIndex) {
              const ownTotal = getSectConventionalPower(ownSect.id);
              const hostileTotal = getSectConventionalPower(hSect.id);
              if (p.role === '弟子' && ownTotal < hostileTotal * 0.85) {
                const fineAmount = Math.min(p.spiritStones, 120 + p.realmIndex * 90);
                if (p.spiritStones >= 100) {
                  p.spiritStones -= fineAmount;
                  pursuer.regionId = hSect.regionId; pursuer.tileIndex = hSect.homeTileIndex; rebuildSpatialIndex();
                  confrontationEvent = { mode: 'compromise_fine', ownSectName: ownSect.name, hostileSectName: hSect.name, pursuer, fineAmount, desc: `${hSect.name}强者「${pursuer.name}」上门讨仇！${ownSect.name}势弱妥协，扣除你 <b>${fineAmount} 灵石</b>赔罪。` };
                } else {
                  p.sectId = null; p.role = '散修';
                  const soloRes = resolveDuel(pursuer, p, true);
                  if (soloRes.outcomeType === 'player_dead') {
                    p.alive = false; p.deathReason = p.deathReason || `被宗门逐出后遭${hSect.name}追杀者${pursuer.name}格杀`;
                    if (state.lastDeathReport) state.lastDeathReport.reason = p.deathReason;
                  } else if (soloRes.outcomeType === 'killed' && soloRes.winner.id === 'player') {
                    soloRes.lootInfo = handleNpcKilledByPlayer(pursuer);
                  } else {
                    pursuer.regionId = hSect.regionId; pursuer.tileIndex = hSect.homeTileIndex; rebuildSpatialIndex();
                  }
                  confrontationEvent = { mode: 'compromise_expel', ownSectName: ownSect.name, hostileSectName: hSect.name, pursuer, battleRes: soloRes, desc: `${hSect.name}强者「${pursuer.name}」上门讨仇！${ownSect.name}将你<b>逐出宗门</b>自生自灭！` };
                }
              } else {
                const champion = getNpcsAtLocation(p.regionId, p.tileIndex).filter(n => n.sectId === ownSect.id && !n.isSecludedAncestor && n.status !== '秘境中').sort((a, b) => calcCombatPower(b) - calcCombatPower(a))[0] || p;
                const homeTile = getTile(p.regionId, p.tileIndex);
                let duelOpts = {};
                if (champion.isPlayer) {
                  duelOpts = { allowHomeDefense: true };
                } else {
                  const jd = computeJointDefenseAtTile(p.regionId, p.tileIndex, ownSect.id, pursuer.realmIndex, pursuer);
                  if (jd.count >= 2 && jd.jointPower > calcCombatPower(champion)) {
                    duelOpts = {
                      jointDefenseOverride: { count: jd.count, jointPower: jd.jointPower, arrayMult: jd.arrayMult, leadDefender: champion },
                      ignoreRealmSuppression: Boolean(isCombatTileArray(homeTile) && jd.count >= 3 && jd.arrayMult > 1.0)
                    };
                  }
                }
                const battleRes = resolveDuel(champion, pursuer, true, duelOpts);
                if (battleRes.outcomeType === 'player_dead') {
                  p.alive = false; p.deathReason = p.deathReason || `坐镇${ownSect.name}迎战${hSect.name}强敌${pursuer.name}时陨落`;
                  if (state.lastDeathReport) state.lastDeathReport.reason = p.deathReason;
                } else if (battleRes.outcomeType === 'killed' && battleRes.winner.id === pursuer.id && !champion.isPlayer) {
                  applyKarmaOnKill(champion, pursuer); cleanupDeadEntityRefs(champion.id);
                  state.npcs = state.npcs.filter(n => n.id !== champion.id);
                  pursuer.regionId = hSect.regionId; pursuer.tileIndex = hSect.homeTileIndex; rebuildSpatialIndex();
                } else if (battleRes.outcomeType === 'killed' && champion.isPlayer) {
                  battleRes.lootInfo = handleNpcKilledByPlayer(pursuer);
                } else if (battleRes.outcomeType === 'killed' && !champion.isPlayer && battleRes.winner.id === champion.id) {
                  applyKarmaOnKill(pursuer, champion); cleanupDeadEntityRefs(pursuer.id);
                  state.npcs = state.npcs.filter(n => n.id !== pursuer.id); rebuildSpatialIndex();
                } else {
                  pursuer.regionId = hSect.regionId; pursuer.tileIndex = hSect.homeTileIndex; rebuildSpatialIndex();
                }
                setSectRelation(ownSect.id, hSect.id, '血仇');
                confrontationEvent = { mode: 'defend_hard', ownSectName: ownSect.name, hostileSectName: hSect.name, champion, pursuer, battleRes, desc: `${hSect.name}强者「${pursuer.name}」上门寻仇！${ownSect.name}派出「${champion.name}」迎战，两宗结为<b>【血仇】</b>！` };
              }
              break;
            }
          }

          const battleRes = resolveDuel(pursuer, p, true, { allowHomeDefense: true });
          if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
            battleRes.lootInfo = handleNpcKilledByPlayer(pursuer);
          } else if (battleRes.outcomeType === 'player_dead') {
            p.alive = false; p.deathReason = p.deathReason || `遭${hSect.name}追杀者${pursuer.name}截杀身亡`;
            if (state.lastDeathReport) state.lastDeathReport.reason = p.deathReason;
          } else {
            pursuer.regionId = hSect.regionId; pursuer.tileIndex = hSect.homeTileIndex; rebuildSpatialIndex();
          }
          pursuitEvent = { sectName: hSect.name, pursuer, battleRes };
          break;
        }
      }

      // 私人死敌寻仇（低阶不跨洲瞬移：跨洲需元婴 ≥3 方能追踪）
      if (!pursuitEvent && !confrontationEvent && p.alive && p.nemesisCooldown === 0) {
        const nemeses = [...state.npcs, ...state.rogueNpcs].filter(n =>
          !n.isSecludedAncestor && n.status !== '秘境中' && n.status !== '闭关中' && n.injuredYears === 0 &&
          (n.regionId === p.regionId || n.realmIndex >= 3) &&
          n.relations.enemyIds.includes('player') && n.realmIndex >= p.realmIndex - 1
        );
        if (nemeses.length > 0 && Math.random() < 0.08) {
          const sameRegNemeses = nemeses.filter(n => n.regionId === p.regionId);
          const pickPool = sameRegNemeses.length > 0 ? sameRegNemeses : nemeses;
          const nemesis = pickPool[GameUtils.randInt(0, pickPool.length - 1)];
          p.nemesisCooldown = getOppressionCooldownLen(p.realmIndex);
          nemesis.regionId = p.regionId; nemesis.tileIndex = p.tileIndex; rebuildSpatialIndex();
          const battleRes = resolveDuel(nemesis, p, true, { allowHomeDefense: true });
          if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') { battleRes.lootInfo = handleNpcKilledByPlayer(nemesis); }
          else if (battleRes.outcomeType === 'player_dead') {
            p.alive = false; p.deathReason = p.deathReason || `遭死敌【${nemesis.name}】寻仇格杀`;
            if (state.lastDeathReport) state.lastDeathReport.reason = p.deathReason;
          }
          nemesisEvent = { nemesis, battleRes };
        }
      }

      // 【天机血榜】恶名悬赏缉拿（严守同门/亲友排除、山门威慑与同阶单挑/结阵合击校验）
      const inHighSectSanctuary = Boolean(playerSect && playerSect.alive && playerSect.tier >= 2 && (p.role === '掌门' || p.role === '太上长老') && p.regionId === playerSect.regionId && p.tileIndex === playerSect.homeTileIndex);
      const inSinisterSanctuary = Boolean(playerSect && playerSect.alive && playerSect.style === 'sinister' && playerSect.tier >= 2 && p.regionId === playerSect.regionId && p.tileIndex === playerSect.homeTileIndex);
      if (!inHighSectSanctuary && !inSinisterSanctuary && !ultimatumEvent && !pursuitEvent && !confrontationEvent && !nemesisEvent && p.alive && p.oppressionCooldown === 0 && (p.bounty || 0) >= 80 && Math.random() < 0.14) {
        p.oppressionCooldown = getOppressionCooldownLen(p.realmIndex);
        const pRegCfg = getRegionConfig(p.regionId);
        const maxRegRealm = pRegCfg ? (pRegCfg.regionTier === 1 ? 4 : (pRegCfg.regionTier === 2 ? 5 : 7)) : 5;
        const pPower = calcCombatPower(p);
        const childSet = new Set(p.childNpcIds || []);
        const canEnforceBounty = (n) => {
          if (!n || n.isSecludedAncestor || n.status === '秘境中' || n.status === '闭关中' || (n.injuredYears || 0) > 0) return false;
          if (n.regionId !== p.regionId && n.realmIndex < 3) return false;
          if (p.sectId && n.sectId === p.sectId) return false;
          if (isSpouseOf(p, n) || isKinOrMentorBetween(p, n) || childSet.has(n.id)) return false;
          if (getNpcBond(n.id) >= 40) return false;
          return true;
        };
        const righteousElders = state.npcs.filter(n => {
          if (!canEnforceBounty(n)) return false;
          const ns = n.sectId ? getSect(n.sectId) : null;
          return ns && ns.alive && ns.style === 'righteous' && ns.tier >= 2;
        });
        const activeRogues = state.rogueNpcs.filter(r => canEnforceBounty(r) && (r.morality || 0) <= -20);

        const singleRighteous = righteousElders.filter(n => n.realmIndex >= p.realmIndex && calcCombatPower(n) >= pPower * 0.85);
        const singleRogues = activeRogues.filter(n => n.realmIndex >= p.realmIndex && calcCombatPower(n) >= pPower * 0.85);
        const singlePool = singleRighteous.length > 0 ? singleRighteous : singleRogues;

        let hunter = null;
        let isJointAssault = false;
        let jointAllies = [];
        let jointAllyNames = [];

        if (singlePool.length > 0) {
          hunter = singlePool.slice().sort((a, b) => Math.abs(calcCombatPower(a) - pPower) - Math.abs(calcCombatPower(b) - pPower))[0];
          hunter.regionId = p.regionId;
          hunter.tileIndex = p.tileIndex;
        } else {
          // 无实力相当的单人执法者时：集结 2~3 名境界不低于主角-1阶的正道高修结阵合击（禁止低阶孤身送死）
          const allRighteousPool = state.npcs.filter(n => {
            if (!canEnforceBounty(n) || n.realmIndex < p.realmIndex - 1) return false;
            const ns = n.sectId ? getSect(n.sectId) : null;
            return ns && ns.alive && ns.style === 'righteous';
          }).sort((a, b) => b.realmIndex - a.realmIndex || calcCombatPower(b) - calcCombatPower(a));
          const squadRogues = activeRogues.filter(r => r.realmIndex >= p.realmIndex - 1);
          const squadPool = allRighteousPool.length >= 2
            ? allRighteousPool.slice(0, Math.min(3, allRighteousPool.length))
            : [...allRighteousPool, ...squadRogues].sort((a, b) => b.realmIndex - a.realmIndex || calcCombatPower(b) - calcCombatPower(a)).slice(0, 3);
          if (squadPool.length >= 2) {
            hunter = squadPool[0];
            jointAllies = squadPool.slice(1);
            jointAllyNames = jointAllies.map(a => a.name);
            isJointAssault = true;
            for (const al of [hunter, ...jointAllies]) {
              al.regionId = p.regionId;
              al.tileIndex = p.tileIndex;
            }
          } else {
            const hRealm = Math.min(maxRegRealm, Math.max(p.realmIndex, 1));
            hunter = createNpc({
              sectId: null, realmIndex: hRealm, subStage: GameUtils.randInt(1, 3),
              role: '散修', customMorality: GameUtils.randInt(-35, 35),
              regionId: p.regionId, tileIndex: p.tileIndex
            });
            registerKnownName(hunter);
            state.rogueNpcs.push(hunter);
          }
        }
        rebuildSpatialIndex();
        const hSectObj = hunter.sectId ? getSect(hunter.sectId) : null;
        const hOriginName = hSectObj ? hSectObj.name : `${(getRegionConfig(hunter.regionId) || { name: '九州' }).name}赏金散修`;
        const doubleCost = Math.round((p.bounty || 80) * 2 * Math.max(1, GameConfig.REALMS[p.realmIndex].priceMult));
        bountyEvent = { hunter, isEnforcer: Boolean(hSectObj), sectName: hOriginName, doubleCost, isJointAssault, jointAllies, jointAllyNames };
      }

      // 主动压迫系统（受 difficultyMode 与 oppressionCooldown 控制）
      if (!ultimatumEvent && !pursuitEvent && !confrontationEvent && !nemesisEvent && !bountyEvent && p.alive && p.oppressionCooldown === 0) {
        // 1. 宗门征召令（先锋必须从敌宗真实在册 NPC 池抽取/入籍）
        if (pendingDraftWar && state.difficultyMode === 'ruthless') {
          const enemySect = pendingDraftWar.atkSect.id === p.sectId ? pendingDraftWar.defSect : pendingDraftWar.atkSect;
          const enemyPool = state.npcs.filter(n => n.sectId === enemySect.id && !n.isSecludedAncestor && n.status !== '秘境中');
          let vanguard = enemyPool.find(n => Math.abs(n.realmIndex - p.realmIndex) <= 1) || enemyPool[0];
          if (!vanguard) {
            vanguard = createNpc({ sectId: enemySect.id, realmIndex: p.realmIndex, subStage: GameUtils.randInt(0, 3), role: '弟子', regionId: p.regionId, tileIndex: p.tileIndex });
            registerKnownName(vanguard);
            state.npcs.push(vanguard);
          } else {
            vanguard.regionId = p.regionId;
            vanguard.tileIndex = p.tileIndex;
          }
          rebuildSpatialIndex();
          p.oppressionCooldown = getOppressionCooldownLen(p.realmIndex);
          draftEvent = { ...pendingDraftWar, enemySect, vanguard, inSeclusion: activityMode === 'seclusion' };
        }
        // 2. 宗门大比（弟子登台斗法，长老/太上/核心客卿/掌门则为主持演法）
        else if (p.sectId && state.year >= p.nextTournamentYear && (state.difficultyMode === 'ruthless' || Math.random() < 0.25)) {
          p.nextTournamentYear = state.year + GameUtils.randInt(25, 35);
          p.oppressionCooldown = getOppressionCooldownLen(p.realmIndex);
          if (p.role === '弟子') {
            const sectMates = getSectMembers(p.sectId, false).filter(m => !m.isSecludedAncestor && Math.abs(m.realmIndex - p.realmIndex) <= 1);
            const opponent = sectMates[0] || createNpc({ sectId: p.sectId, realmIndex: p.realmIndex, subStage: p.subStage, role: '弟子', regionId: p.regionId, tileIndex: p.tileIndex });
            if (!sectMates[0]) { registerKnownName(opponent); state.npcs.push(opponent); rebuildSpatialIndex(); }
            tourneyEvent = { mode: 'fighter', opponent };
          } else {
            const pSectObj = getSect(p.sectId);
            const candidates = getSectMembers(p.sectId, false).filter(m => !m.isSecludedAncestor && m.role === '弟子').slice(0, 2);
            tourneyEvent = {
              mode: 'host',
              sectName: pSectObj ? pSectObj.name : '本宗',
              candidates,
              seedCost: Math.round(60 * GameConfig.REALMS[p.realmIndex].priceMult)
            };
          }
        }
        // 3. 怀璧其罪主动截杀（优先从本洲真实恶名散修 morality <= -35 且战力 >= 主角75% 中选出）
        else {
          let greed = 0;
          if (p.fabao && (isFabaoBacklash(p, p.fabao) || p.fabao.tier === 2)) greed += 35;
          if (p.spiritStones > 400 * GameConfig.REALMS[p.realmIndex].priceMult) greed += 25;
          if ((p.spiritRoot.tier === 'tian' || p.spiritRoot.tier === 'yi') && (!playerSect || playerSect.tier === 1)) greed += 25;
          const playerPow = calcCombatPower(p);
          const localEvilRogues = state.rogueNpcs.filter(r => r.regionId === p.regionId && (r.morality || 0) <= -35 && !r.injuredYears && r.status !== '秘境中' && calcCombatPower(r) >= playerPow * 0.75);
          const worldEvilRogues = localEvilRogues.length > 0 ? localEvilRogues : state.rogueNpcs.filter(r => (r.morality || 0) <= -35 && !r.injuredYears && r.status !== '秘境中' && calcCombatPower(r) >= playerPow * 0.75);
          const detMult = Math.max(0.25, 1 - (p.deterrence || 0) * 0.006);
          const shouldAmbush = (state.difficultyMode === 'ruthless' && greed >= 35 && Math.random() < 0.08 * detMult)
            || (worldEvilRogues.length > 0 && greed >= 20 && Math.random() < 0.04 * detMult);
          if (shouldAmbush) {
            p.oppressionCooldown = getOppressionCooldownLen(p.realmIndex);
            let robber;
            if (worldEvilRogues.length > 0) {
              robber = worldEvilRogues[GameUtils.randInt(0, worldEvilRogues.length - 1)];
              robber.regionId = p.regionId;
              robber.tileIndex = p.tileIndex;
            } else {
              const pRegCfg = getRegionConfig(p.regionId);
              const maxRegRealm = pRegCfg ? (pRegCfg.regionTier === 1 ? 4 : (pRegCfg.regionTier === 2 ? 5 : 7)) : 5;
              const rRealm = Math.min(maxRegRealm, p.realmIndex + (Math.random() < 0.35 ? 1 : 0));
              robber = createNpc({ sectId: null, realmIndex: rRealm, subStage: GameUtils.randInt(0, 3), customMorality: GameUtils.randInt(-95, -40), regionId: p.regionId, tileIndex: p.tileIndex });
              registerKnownName(robber);
              state.rogueNpcs.push(robber);
            }
            rebuildSpatialIndex();
            ambushEvent = { robber, greed };
          }
          // 4. 命定宿敌纠葛（仅弱肉强食模式触发）
          else if (state.difficultyMode === 'ruthless' && p.fatedRivalId && getNpcById(p.fatedRivalId) && Math.random() < 0.05) {
            const rival = getNpcById(p.fatedRivalId);
            p.oppressionCooldown = getOppressionCooldownLen(p.realmIndex);
            rival.regionId = p.regionId; rival.tileIndex = p.tileIndex; rebuildSpatialIndex();
            if (p.injuredYears > 0 || Math.random() < 0.5) {
              const battleRes = resolveDuel(rival, p, false);
              rivalEvent = { rival, mode: 'challenge', battleRes, desc: `你的命定宿敌「${rival.name}」寻踪而至，当众向你发起切磋挑战！` };
            } else {
              const lostStones = Math.min(p.spiritStones, Math.round(50 * GameConfig.REALMS[p.realmIndex].priceMult));
              p.spiritStones -= lostStones;
              rivalEvent = { rival, mode: 'snatch', desc: `宿敌「${rival.name}」抢先截胡了你看中的奇珍线索，令你白白损失 ${lostStones} 灵石！` };
            }
          }
        }
      }

      // 奇遇分流控制：闭关仅 1.2% 触发【闭关专属事件池】，赶路按境界触发野外奇遇，驻留 idle 不刷野外奇遇
      let mentorTeachEvent = null;
      if (!options.skipAdventureCheck && p.alive && !ultimatumEvent && !pursuitEvent && !confrontationEvent && !nemesisEvent && !bountyEvent && !draftEvent && !tourneyEvent && !ambushEvent && !rivalEvent) {
        if (activityMode === 'seclusion') {
          if (Math.random() < 0.012) adventureEvent = buildAdventureInstance('seclusion');
        } else if (activityMode === 'travel') {
          const travelProb = p.realmIndex <= 2 ? 0.08 : (p.realmIndex <= 5 ? 0.04 : 0.015);
          if (Math.random() < travelProb) adventureEvent = buildAdventureInstance('wild');
        }
      }

      // NPC 主动因果事件（拜师求教 / 纳徒收徒 / 熟人来访，6 年防刷冷却）
      if (p.alive && !ultimatumEvent && !adventureEvent && !pursuitEvent && !confrontationEvent && !nemesisEvent && !bountyEvent && !draftEvent && !tourneyEvent && !ambushEvent && !rivalEvent && (p.lastNpcProactiveYear || 0) <= state.year - 6) {
        if (!p.relations.masterId && p.realmIndex <= 2 && p.spiritRoot && (p.spiritRoot.tier === 'tian' || p.spiritRoot.tier === 'yi') && Math.random() < 0.10) {
          const pool = (p.sectId ? getSectMembers(p.sectId, false) : [...state.npcs, ...state.rogueNpcs].filter(n => n.regionId === p.regionId))
            .filter(n => !n.isSecludedAncestor && n.status !== '秘境中' && n.realmIndex >= p.realmIndex + 2);
          if (pool.length > 0) {
            const masterCand = pool[GameUtils.randInt(0, pool.length - 1)];
            p.lastNpcProactiveYear = state.year;
            proactiveMasterEvent = { master: masterCand, npc: masterCand };
          }
        } else if ((p.relations.apprenticeIds || []).length < 3 && p.realmIndex >= 1 && Math.random() < 0.06) {
          const pool = (p.sectId ? getSectMembers(p.sectId, false) : [...state.npcs, ...state.rogueNpcs].filter(n => n.regionId === p.regionId))
            .filter(n => !n.isSecludedAncestor && n.status !== '秘境中' && n.realmIndex < p.realmIndex && !n.relations.masterId && !n.relations.enemyIds.includes('player'));
          if (pool.length > 0) {
            const appCand = pool[GameUtils.randInt(0, pool.length - 1)];
            p.lastNpcProactiveYear = state.year;
            proactiveApprenticeEvent = { candidate: appCand, npc: appCand };
          }
        } else if (Math.random() < 0.08) {
          const closePool = [...state.npcs, ...state.rogueNpcs].filter(n =>
            !n.isSecludedAncestor && n.status !== '秘境中' &&
            (getNpcBond(n.id) >= 45 || isSpouseOf(p, n) || n.id === p.relations.masterId || (p.relations.apprenticeIds || []).includes(n.id))
          );
          if (closePool.length > 0) {
            const visitor = closePool[GameUtils.randInt(0, closePool.length - 1)];
            const modes = ['gift_talk', 'rescue', 'outing'];
            const visitType = modes[GameUtils.randInt(0, modes.length - 1)];
            p.lastNpcProactiveYear = state.year;
            let foe = null;
            if (visitType === 'rescue') {
              foe = createNpc({
                sectId: null,
                realmIndex: Math.min(7, Math.max(0, visitor.realmIndex + GameUtils.randInt(-1, 1))),
                subStage: GameUtils.randInt(0, 3),
                role: '散修',
                customMorality: -75,
                regionId: p.regionId,
                tileIndex: p.tileIndex
              });
              registerKnownName(foe);
              state.rogueNpcs.push(foe);
              rebuildSpatialIndex();
            }
            npcVisitEvent = { npc: visitor, visitType, foe };
          }
        }
      }

      // 周期性天劫考校（化神/炼虚每 400 年小天劫，合体/大乘每 1000 年大天劫）
      let minorTribulationEvent = null;
      if (p.alive && p.realmIndex >= 4 && p.nextTribulationYear && state.year >= p.nextTribulationYear) {
        p.nextTribulationYear = state.year + (p.realmIndex >= 6 ? 1000 : 400);
        minorTribulationEvent = {
          realmIndex: p.realmIndex,
          isGreat: p.realmIndex >= 6,
          year: state.year,
          costStones: Math.round(GameConfig.REALMS[p.realmIndex].priceMult * 220),
          hasXian: Boolean((p.gongfa && p.gongfa.tier >= 2) || (p.fabao && p.fabao.tier >= 2))
        };
      }

      // 高阶师尊/同宗长老主动指点传功（6 年冷却，仅当师尊境界严格高于主角时触发，修为按阶衰减）
      if (!ultimatumEvent && !minorTribulationEvent && !adventureEvent && !proactiveMasterEvent && !proactiveApprenticeEvent && !npcVisitEvent && p.alive && (p.lastMentorTeachYear || 0) <= state.year - 6 && p.subStage < 3 && Math.random() < 0.08) {
        const masterNpc = p.relations.masterId ? getNpcById(p.relations.masterId) : null;
        let mentor = null;
        if (masterNpc && !masterNpc.isSecludedAncestor && masterNpc.status !== '秘境中' && masterNpc.realmIndex > p.realmIndex && getNpcBond(masterNpc.id) >= 55) {
          mentor = masterNpc;
        } else if (p.sectId && p.role === '弟子') {
          const elders = getSectMembers(p.sectId, false).filter(n => !n.isSecludedAncestor && (n.role === '太上长老' || n.role === '长老' || n.role === '掌门') && n.realmIndex > p.realmIndex && getNpcBond(n.id) >= 55);
          if (elders.length > 0) mentor = elders[GameUtils.randInt(0, elders.length - 1)];
        }
        if (mentor) {
          p.lastMentorTeachYear = state.year;
          const teachPct = p.realmIndex <= 1 ? 0.18 : (p.realmIndex <= 3 ? 0.10 : (p.realmIndex <= 5 ? 0.05 : 0.025));
          const mentorCap = Math.round((GameConfig.REALMS[mentor.realmIndex] ? GameConfig.REALMS[mentor.realmIndex].expPerSub : GameConfig.REALMS[p.realmIndex].expPerSub) * 0.20);
          const expGain = Math.max(15, Math.min(mentorCap, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * teachPct)));
          const subTxt = addPlayerExp(expGain);
          addCombatInsight(4);
          let itemText = '';
          if (Math.random() < 0.25) {
            const rewardTier = mentor.realmIndex >= 5 ? 2 : (mentor.realmIndex >= 2 ? 1 : 0);
            const gif = Math.random() < 0.55 ? createGongfa(rewardTier) : createFabao(rewardTier);
            addToPlayerBag(gif);
            itemText = `并赐下<b>[${gif.gradeName}] ${gif.name}</b>（已存入储物袋）！`;
          }
          addBiography(p, `得${mentor.name}主动传功指点，获益良多。`, false);
          addLog(state.year, 'player', `【长老传功】${mentor.name}心血来潮悉心指点${p.name}，修为 +${expGain}、感悟 +4！`);
          mentorTeachEvent = { mentor, expGain, insightGain: 4, subTxt, itemText };
        }
      }

      // 后宫道侣争风吃醋风波（在世道侣 >= 2 时每年 6% 概率触发）
      let haremJealousyEvent = null;
      const livingSpouses = (p.relations.spouseIds && p.relations.spouseIds.length > 0 ? p.relations.spouseIds : (p.relations.spouseId ? [p.relations.spouseId] : []))
        .map(id => getNpcById(id)).filter(Boolean);
      if (!options.skipAdventureCheck && !ultimatumEvent && !minorTribulationEvent && !adventureEvent && !pursuitEvent && !confrontationEvent && !nemesisEvent && !bountyEvent && !draftEvent && !tourneyEvent && !ambushEvent && !rivalEvent && !proactiveMasterEvent && !proactiveApprenticeEvent && !npcVisitEvent && !mentorTeachEvent && p.alive && livingSpouses.length >= 2 && Math.random() < 0.06) {
        const sAIdx = GameUtils.randInt(0, livingSpouses.length - 1);
        let sBIdx = GameUtils.randInt(0, livingSpouses.length - 1);
        while (sBIdx === sAIdx) sBIdx = GameUtils.randInt(0, livingSpouses.length - 1);
        haremJealousyEvent = {
          spouseA: livingSpouses[sAIdx],
          spouseB: livingSpouses[sBIdx],
          pacifyCost: Math.max(40, Math.round(120 * GameConfig.REALMS[p.realmIndex].priceMult))
        };
      }

      if (!p.alive) inscribeHallOfFame(p);
      hooks.onYearEnd.forEach(fn => fn(state));
      if (!options.skipSave) saveToStorage();

      const remLifespan = p.lifespan - p.age;
      if (!p.alive) return { interrupted: true, reason: 'dead', pursuitEvent, confrontationEvent, nemesisEvent, bountyEvent, inheritanceEvents };
      if (desperateSiegeEvent) return { interrupted: true, reason: 'desperate_siege', desperateSiegeEvent, inheritanceEvents };
      if (minorTribulationEvent) return { interrupted: true, reason: 'minor_tribulation', minorTribulationEvent, inheritanceEvents };
      if (ultimatumEvent) return { interrupted: true, reason: 'sect_ultimatum', ultimatumEvent, inheritanceEvents };
      if (confrontationEvent) return { interrupted: true, reason: 'sect_confrontation', confrontationEvent, inheritanceEvents };
      if (pursuitEvent) return { interrupted: true, reason: 'pursuit', pursuitEvent, inheritanceEvents };
      if (nemesisEvent) return { interrupted: true, reason: 'nemesis_pursuit', nemesisEvent, inheritanceEvents };
      if (bountyEvent) return { interrupted: true, reason: 'bounty_hunt', bountyEvent, inheritanceEvents };
      if (ambushEvent) return { interrupted: true, reason: 'wealth_ambush', ambushEvent, inheritanceEvents };
      if (draftEvent) return { interrupted: true, reason: 'sect_draft', draftEvent, inheritanceEvents };
      if (tourneyEvent) return { interrupted: true, reason: 'sect_tournament', tourneyEvent, inheritanceEvents };
      if (rivalEvent) return { interrupted: true, reason: 'rival_clash', rivalEvent, inheritanceEvents };
      if (adventureEvent) return { interrupted: true, reason: 'adventure', adventureEvent, inheritanceEvents };
      if (haremJealousyEvent) return { interrupted: true, reason: 'harem_jealousy', haremJealousyEvent, inheritanceEvents };
      if (proactiveMasterEvent) return { interrupted: true, reason: 'proactive_master', proactiveMasterEvent, inheritanceEvents };
      if (proactiveApprenticeEvent) return { interrupted: true, reason: 'proactive_apprentice', proactiveApprenticeEvent, inheritanceEvents };
      if (npcVisitEvent) return { interrupted: true, reason: 'npc_visit', npcVisitEvent, inheritanceEvents };
      if (zhuazhouEvent) return { interrupted: true, reason: 'child_zhuazhou', zhuazhouEvent, inheritanceEvents };
      if (mentorTeachEvent) return { interrupted: true, reason: 'mentor_teach', mentorTeachEvent, inheritanceEvents };
      if (state.pendingWarReport) {
        const warReportEvent = state.pendingWarReport;
        state.pendingWarReport = null;
        return { interrupted: true, reason: 'war_report', warReportEvent, inheritanceEvents };
      }
      if (remLifespan <= 5) return { interrupted: true, reason: 'lifespan', remLifespan, inheritanceEvents };
      if (justHitBottleneck && !options.skipBottleneckInterrupt) return { interrupted: true, reason: 'bottleneck', inheritanceEvents };

      return { interrupted: false, inheritanceEvents };
    }

    if (!p.alive) inscribeHallOfFame(p);
    hooks.onYearEnd.forEach(fn => fn(state));
    if (!options.skipSave) saveToStorage();

    const remLifespan = p.lifespan - p.age;
    if (!p.alive) return { interrupted: true, reason: 'dead', pursuitEvent, confrontationEvent, nemesisEvent, bountyEvent, inheritanceEvents };
    if (zhuazhouEvent) return { interrupted: true, reason: 'child_zhuazhou', zhuazhouEvent, inheritanceEvents };
    if (remLifespan <= 5) return { interrupted: true, reason: 'lifespan', remLifespan, inheritanceEvents };
    if (justHitBottleneck && !options.skipBottleneckInterrupt) return { interrupted: true, reason: 'bottleneck', inheritanceEvents };

    return { interrupted: false, inheritanceEvents };
  }

  function resolveMinorTribulation(ev, choiceIdx) {
    const p = state.player;
    if (!p || !p.alive) return { title: '身已道消', msg: '身死道消。' };
    const tribName = ev && ev.isGreat ? '千年大天劫' : '四百载小天劫';
    if (choiceIdx === 2) {
      const expLoss = Math.round((p.exp || 0) * 0.35);
      p.exp = Math.max(0, (p.exp || 0) - expLoss);
      if (expLoss < 50) applyInjury(p, 2);
      addBiography(p, `面对${tribName}选择散功避劫，折损 ${GameUtils.formatNumber(expLoss)} 修为保全性命。`, false);
      addLog(state.year, 'player', `【散功避劫】${p.name}自损修为 ${GameUtils.formatNumber(expLoss)} 避过${tribName}锋芒！`);
      saveToStorage();
      return {
        title: `${tribName} · 散功避劫`,
        msg: `你果断散去 <b>${GameUtils.formatNumber(expLoss)}</b> 点体内灵力，瞒过天机感应险险避开${tribName}（保命无虞，但未凝成天地法则道韵）。`
      };
    }

    let useArrayCost = 0;
    if (choiceIdx === 1) {
      useArrayCost = ev.costStones || 0;
      if (p.spiritStones < useArrayCost) {
        return { title: '灵石不足', msg: `储物袋灵石不足 ${GameUtils.formatNumber(useArrayCost)} 枚，无法布下避雷大阵！请改选硬抗或散功。`, retry: true };
      }
      p.spiritStones -= useArrayCost;
    }

    const sect = p.sectId ? getSect(p.sectId) : null;
    const atOwnArray = Boolean(sect && sect.alive && !sect.arrayShattered && p.regionId === sect.regionId && p.tileIndex === sect.homeTileIndex);
    const xianCnt = ((p.gongfa && p.gongfa.tier >= 2) ? 1 : 0) + ((p.fabao && p.fabao.tier >= 2) ? 1 : 0);
    let passRate = 0.50 + Math.max(0, (p.physique || 1.0) - 1.0) * 0.65 + xianCnt * 0.12 + (atOwnArray ? 0.10 : 0) + (choiceIdx === 1 ? 0.24 : 0);
    passRate = GameUtils.clamp(passRate - ((p.daoInjury || 0) * 0.08), 0.18, 0.96);

    if (Math.random() < passRate) {
      p.daoMarks = (p.daoMarks || 0) + 1;
      addCombatInsight(choiceIdx === 1 ? 4 : 7);
      p.physique = Number(Math.min(1.50, (p.physique || 1.0) + (choiceIdx === 0 ? 0.02 : 0.01)).toFixed(2));
      addBiography(p, `傲然渡过${tribName}${useArrayCost > 0 ? '（以避雷大阵护道）' : ''}，天雷淬体凝成【天地法则道韵】！`, true);
      addLog(state.year, 'break', `【渡劫成功】${p.name}成功扛过${tribName}，凝聚天地法则道韵（当前 ${p.daoMarks} 枚）！`);
      saveToStorage();
      return {
        title: `${tribName} · 雷火淬道`,
        msg: `九霄劫雷轰鸣而落，你${useArrayCost > 0 ? `耗费 <b>${GameUtils.formatNumber(useArrayCost)} 灵石</b>以阵消灾、` : '以肉身神通'}硬生生扛过${tribName}！<br>劫云散去，你凝成 <b>天地法则道韵 +1</b>（当前共 <b>${p.daoMarks}</b> 枚），体魄提升至 <b>${p.physique}</b>！`
      };
    }

    applyInjury(p, GameUtils.randInt(3, 5));
    p.daoInjury = (p.daoInjury || 0) + 1;
    const lifeBurn = Math.max(10, Math.round(p.lifespan * 0.08));
    p.age += lifeBurn;
    if (p.age >= p.lifespan) {
      p.alive = false;
      p.deathReason = `渡${tribName}失败，雷火焚身坐化`;
      state.lastDeathReport = { year: state.year, killerName: tribName, killerOrigin: '九霄天道', killerRealm: '天劫雷罚', reason: p.deathReason };
      inscribeHallOfFame(p);
      saveToStorage();
      return {
        title: `${tribName} · 身死道消`,
        msg: `劫雷威势远超预料，你虽拼尽全力仍重伤垂危，寿元耗尽身死道消！`
      };
    }
    addBiography(p, `遭${tribName}重创，留下一道道伤且折寿 ${lifeBurn} 载。`, true);
    addLog(state.year, 'player', `【渡劫受创】${p.name}硬抗${tribName}受创，道伤 +1、寿元折损 ${lifeBurn} 年！`);
    saveToStorage();
    return {
      title: `${tribName} · 重创幸存`,
      msg: `九霄劫雷劈散了护体灵光，你吐血重伤勉强保住性命！<br>重伤 <b>${p.injuredYears} 年</b>、道伤 <b>+1</b>、寿元折损 <b>${lifeBurn} 载</b>。`
    };
  }

  function runSeclusion(years) {
    let elapsed = 0;
    const allInheritances = [];
    recordHistorySnapshot();
    for (let i = 0; i < years; i++) {
      const tick = stepOneYear({ skipSave: true, skipSnapshot: true, activityMode: 'seclusion' });
      elapsed += 1;
      if (tick.inheritanceEvents && tick.inheritanceEvents.length > 0) allInheritances.push(...tick.inheritanceEvents);
      if (tick.interrupted) {
        if (elapsed % 10 !== 0) recordHistorySnapshot();
        saveToStorage();
        return { completed: false, elapsed, ...tick, inheritanceEvents: allInheritances };
      }
      if ((i + 1) % 10 === 0) recordHistorySnapshot();
    }
    if (elapsed % 10 !== 0) recordHistorySnapshot();
    saveToStorage();
    return { completed: true, elapsed, inheritanceEvents: allInheritances };
  }

  function runSmartSeclusion(maxYears = 500) {
    const p = state.player;
    if (!p.alive) return { completed: false, elapsed: 0, reason: 'dead' };
    const startRealm = p.realmIndex;
    const startSub = p.subStage;
    const startedInjured = (p.injuredYears || 0) > 0;
    let elapsed = 0;
    const allInheritances = [];
    recordHistorySnapshot();

    for (let i = 0; i < maxYears; i++) {
      const tick = stepOneYear({ skipSave: true, skipSnapshot: true, activityMode: 'seclusion' });
      elapsed += 1;
      if (tick.inheritanceEvents && tick.inheritanceEvents.length > 0) allInheritances.push(...tick.inheritanceEvents);
      if (tick.interrupted) {
        if (elapsed % 10 !== 0) recordHistorySnapshot();
        saveToStorage();
        return { completed: false, elapsed, ...tick, inheritanceEvents: allInheritances };
      }
      if (p.realmIndex > startRealm || p.subStage > startSub) {
        if (elapsed % 10 !== 0) recordHistorySnapshot();
        saveToStorage();
        return { completed: true, smartReason: 'substage', elapsed, inheritanceEvents: allInheritances };
      }
      if (startedInjured && (p.injuredYears || 0) === 0) {
        if (elapsed % 10 !== 0) recordHistorySnapshot();
        saveToStorage();
        return { completed: true, smartReason: 'healed', elapsed, inheritanceEvents: allInheritances };
      }
      if (p.lowStoneSlowdown) {
        if (elapsed % 10 !== 0) recordHistorySnapshot();
        saveToStorage();
        return { completed: true, smartReason: 'low_stone', elapsed, inheritanceEvents: allInheritances };
      }
      if ((i + 1) % 10 === 0) recordHistorySnapshot();
    }
    if (elapsed % 10 !== 0) recordHistorySnapshot();
    saveToStorage();
    return { completed: true, smartReason: 'timeout', elapsed, inheritanceEvents: allInheritances };
  }

  // ================= 三段式宗门任务堂 & 藏经阁兑换 =================
  function refreshSectTasks(force = false) {
    const p = state.player;
    if (!p.sectId) { state.sectTasks = []; return []; }
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) { state.sectTasks = []; return []; }
    if (!force && state.sectTasks && state.sectTasks.length > 0 && state.year === state.lastTaskRefreshYear) return state.sectTasks;

    const regTiles = getRegionTiles(sect.regionId);
    const rCfg = getRegionConfig(sect.regionId);
    const ownedInReg = getSectOwnedTiles(sect.id).filter(o => o.regionId === sect.regionId);
    const nearIdxSet = new Set();
    for (const o of ownedInReg) {
      nearIdxSet.add(o.tileIndex);
      for (const nb of getNeighborIndices(o.tileIndex)) nearIdxSet.add(nb);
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

    const enemySects = state.sects.filter(s => s.alive && s.id !== sect.id && s.regionId === sect.regionId && getSectRelation(sect.id, s.id) === '血仇');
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
    const marketDist = getManhattanDistance(sect.homeTileIndex, rCfg.market.idx);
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
      const borderTile = foeTiles.find(o => o.tileIndex !== foeSect.homeTileIndex) || foeTiles[0] || { tileIndex: foeSect.homeTileIndex, tile: getTile(foeSect.regionId, foeSect.homeTileIndex) };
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

    state.sectTasks = tasks.filter(t => !claimedIds.has(t.id));
    state.lastTaskRefreshYear = state.year;
    return state.sectTasks;
  }

  function claimSectMission(taskId) {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!p.sectId) return { ok: false, msg: '需先加入宗门方可接取宗门任务！' };
    if (!Array.isArray(p.activeMissions)) p.activeMissions = [];
    if (p.activeMissions.length >= 3) return { ok: false, msg: '已接取任务已达上限（最多同时接取 3 项，请先执行/交割）。' };
    const task = (state.sectTasks || []).find(t => t.id === taskId);
    if (!task) return { ok: false, msg: '该任务委托不存在或已过期。' };
    if (task.claimed || p.activeMissions.some(m => m.id === taskId)) return { ok: false, msg: '你已接取过该任务！' };

    task.claimed = true;
    const mission = {
      ...task,
      status: '进行中',
      claimedYear: state.year
    };
    p.activeMissions.push(mission);
    saveToStorage();
    const targetTile = getTile(mission.targetRegionId, mission.targetTileIndex);
    addLog(state.year, 'player', `【接取委托】${p.name}在任务堂接下「${mission.title}」（目标：${targetTile.name}）。`);
    return {
      ok: true, mission,
      msg: `已接取【${mission.title}】（当前 ${p.activeMissions.length}/3）！请亲自赶赴【${getRegionConfig(mission.targetRegionId).name} · ${targetTile.name}】点击【执行任务】！`
    };
  }

  function executeSectMission(missionId) {
    const p = state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!p.sectId) return { ok: false, msg: '你已不在宗门之内。' };
    if (!Array.isArray(p.activeMissions)) p.activeMissions = [];
    const idx = p.activeMissions.findIndex(m => m.id === missionId);
    if (idx < 0) return { ok: false, msg: '未在你的已接取任务中找到该委托。' };
    const mission = p.activeMissions[idx];
    if (mission.status === '待交割') return { ok: false, msg: '该任务已在目标地执行完毕，请返回本宗山门交割领赏！' };

    if (p.regionId !== mission.targetRegionId || p.tileIndex !== mission.targetTileIndex) {
      const targetTile = getTile(mission.targetRegionId, mission.targetTileIndex);
      return { ok: false, msg: `请先赶赴任务指定地点：【${getRegionConfig(mission.targetRegionId).name} · ${targetTile.name}】！` };
    }

    const sect = getSect(p.sectId);
    const compSummary = getCompanionCombatSummary(p);
    const effectivePower = (calcCombatPower(p) + compSummary.bonus) * (1 + (p.combatInsight || 0) * 0.004);
    const dangerPower = Math.max(10, mission.dangerPower || calcCombatPower(p));
    let successRate = mission.type === 'escort_stones'
      ? GameUtils.clamp(0.75 + (effectivePower / dangerPower - 0.8) * 0.25, 0.45, 0.98)
      : GameUtils.clamp(0.45 + (effectivePower / dangerPower - 0.85) * 0.55, 0.15, 0.96);

    const compNote = compSummary.activeCompanions.length > 0
      ? `（随行同道助战 +${GameUtils.formatNumber(compSummary.bonus)} 战力）`
      : '';

    if (Math.random() < successRate) {
      mission.status = '待交割';
      const insGain = Math.max(2, Math.round((mission.rewardInsight || 4) * 0.5));
      addCombatInsight(insGain);
      addLog(state.year, 'player', `【任务达成】${p.name}成功执行「${mission.title}」，实战感悟 +${insGain}，待回宗交割！`);
      saveToStorage();
      return {
        ok: true, success: true, mission,
        msg: `任务行动大捷${compNote}！状态已转为【待交割】，即时获实战感悟 +${insGain}！请返回【${sect ? sect.name : '宗门'}】点击交割领取全额赏赐！`
      };
    } else {
      p.activeMissions.splice(idx, 1);
      const injYrs = GameUtils.randInt(1, 3);
      applyInjury(p, injYrs);
      const stoneLoss = Math.min(p.spiritStones, Math.round(20 * GameConfig.REALMS[p.realmIndex].priceMult));
      p.spiritStones -= stoneLoss;
      if (sect) sect.affinity = GameUtils.clamp((sect.affinity || 0) - 8, -100, 100);
      addLog(state.year, 'danger', `【任务失利】${p.name}执行「${mission.title}」失利败退，重伤 ${injYrs} 年、损失 ${stoneLoss} 灵石、宗门亲密度 -8！`);
      saveToStorage();
      return {
        ok: true, success: false,
        msg: `行动受挫${compNote}！你不敌强敌败退，任务失败移除：<b>重伤 ${injYrs} 年</b>、遗失 ${stoneLoss} 灵石、宗门亲密度 -8！`
      };
    }
  }

  function turnInSectMission(missionId) {
    const p = state.player;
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
    addCombatInsight(mission.rewardInsight || 4);
    sect.affinity = GameUtils.clamp((sect.affinity || 0) + 6, -100, 100);

    let extraRewardText = '';
    if (mission.rewardPojing > 0) {
      const pKey = getPojingKeyForRealm(p.realmIndex);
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

    addLog(state.year, 'player', `【任务交割】${p.name}回山交割「${mission.title}」，获贡献 +${mission.rewardContrib}、灵石 +${mission.rewardStones}、宗门亲密 +6！`);
    saveToStorage();
    return {
      ok: true,
      msg: `任务圆满交割！获宗门贡献 <b>+${mission.rewardContrib}</b>、灵石 <b>+${mission.rewardStones}</b>、感悟 +${mission.rewardInsight}、宗门亲密 +6${extraRewardText}！`
    };
  }

  function executeSectTask(taskId) {
    // 兼容快捷调用：若未接取则先接取再执行，已执行则尝试交割
    const p = state.player;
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
    const p = state.player;
    if (!p.alive || !p.sectId) return { ok: false, msg: '需先加入宗门方可进入宝库兑换！' };
    const sect = getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门已不存在。' };
    const v = ensureSectVault(sect);

    let mode = kindOrKey;
    let pillKey = subId;
    if (kindOrKey === 'pojing') {
      mode = 'pill';
      pillKey = getPojingKeyForRealm(p.realmIndex);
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
      addLog(state.year, 'player', `【宝库兑换】消耗 ${cost} 宗门贡献换取【${pName}】×1（宝库余 ${v.pills[pillKey]}）。`);
      saveToStorage();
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
      addToPlayerBag(targetItem);
      addLog(state.year, 'player', `【宝库兑换】消耗 ${cost} 宗门贡献换取【${targetItem.gradeName}${targetItem.name}】。`);
      saveToStorage();
      return { ok: true, msg: `消耗 ${cost} 贡献，换得 <b>[${targetItem.gradeName}] ${targetItem.name}</b>（已存入储物袋）！` };
    }
    return { ok: false, msg: '未知兑换类型。' };
  }

  function donateToSect(type, bagIndex = -1) {
    const p = state.player;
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
      addLog(state.year, 'player', `【捐献宝库】${p.name}向${sect.name}捐献 ${stoneCost} 灵石，获宗门贡献 +${contrib}、好感 +3（今年已捐 ${p.donateStoneCountYear}/2 次）！`);
      saveToStorage();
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
        const evPrice = (evicted.tier >= 2) ? getXianItemDynamicPrice() : (evicted.price || getSellPrice(evicted));
        const meltStones = Math.round(evPrice * 0.50);
        sect.treasury = Math.min(50000000, sect.treasury + meltStones);
        capNote = `（宝库已满 12 件上限，旧藏[${evicted.gradeName}]${evicted.name}已拆售充入底蕴 +${meltStones}）`;
      }
      v.items.push(item);
      const unitPrice = getSectContribUnitPrice(sect.tier);
      const itemPrice = (item.tier >= 2) ? getXianItemDynamicPrice() : (item.price || getSellPrice(item));
      const contrib = Math.max(8, Math.floor(itemPrice * 0.65 / unitPrice));
      const treasuryGain = Math.round(itemPrice * 0.35);
      const affGain = (item.tier + 1) * 2;
      sect.treasury = Math.min(50000000, sect.treasury + treasuryGain);
      p.sectContribution = (p.sectContribution || 0) + contrib;
      sect.affinity = GameUtils.clamp((sect.affinity || 0) + affGain, -100, 100);
      addLog(state.year, 'player', `【上交宝库】${p.name}将[${item.gradeName}]${item.name}存入${sect.name}实体宝库，获贡献 +${contrib}！`);
      saveToStorage();
      return { ok: true, msg: `已将 <b>[${item.gradeName}] ${item.name}</b> 存入宗门宝库！${capNote}宗门底蕴 <b>+${treasuryGain}</b>，你获贡献 <b>+${contrib}</b>、好感 <b>+${affGain}</b>！` };
    }
    return { ok: false, msg: '未知捐献类型。' };
  }

  function acceptBountyTarget(npcId) {
    const p = state.player;
    if (!p || !p.alive) return { ok: false, msg: '主角已逝。' };
    if (!isPlayerAtTianji()) return { ok: false, msg: '需先移动至任一大洲的【天机分楼】地块，方可揭榜领赏！' };
    p.activeBounties = Array.isArray(p.activeBounties) ? p.activeBounties : [];
    if (p.activeBounties.includes(npcId)) return { ok: false, msg: '你已接下该目标悬赏，可前往其所在地格格杀领赏！' };
    if (p.activeBounties.length >= 2) return { ok: false, msg: '同时至多接取 2 份天机血榜悬赏！' };
    const npc = getNpcById(npcId);
    if (!npc || (npc.bounty || 0) <= 0) return { ok: false, msg: '目标已不在人世或未入天机血榜。' };
    p.activeBounties.push(npc.id);
    p.unlockedIntel[npc.id] = true;
    const rCfg = getRegionConfig(npc.regionId);
    const tile = getTile(npc.regionId, npc.tileIndex);
    const estReward = Math.round(npc.bounty * 2.5 * GameConfig.REALMS[npc.realmIndex].priceMult);
    addLog(state.year, 'player', `【天机揭榜】${p.name}接下血榜追杀令，目标「${npc.name}」（悬赏 ${npc.bounty} · 预估赏金 ${estReward} 灵石），已免费探明行踪！`);
    saveToStorage();
    return {
      ok: true,
      msg: `已承接血榜悬赏：<b>${npc.name}</b>（赏格 ${npc.bounty}，斩杀可得 <b>${estReward} 灵石</b>、感悟+10、善恶+10）！<br>天机楼已免费解锁其底细与定位：<b>${rCfg ? rCfg.name : ''} · ${tile ? tile.name : ''}</b>。`
    };
  }

  function resolveHaremJealousy(ev, choice) {
    const p = state.player;
    if (!ev || !p || !p.alive) return { ok: false, title: '后宅风波', msg: '风波已平。' };
    const spAId = ev.spouseAId || (ev.spouseA && ev.spouseA.id);
    const spBId = ev.spouseBId || (ev.spouseB && ev.spouseB.id);
    const spA = spAId ? getNpcById(spAId) : null;
    const spB = spBId ? getNpcById(spBId) : null;
    if (!spA && !spB) return { ok: true, title: '后宅风波', msg: '故人已散，风波自息。' };
    const pacifyCost = ev.pacifyCost || Math.max(40, Math.round(120 * GameConfig.REALMS[p.realmIndex].priceMult));
    const divorceNotices = [];
    const checkAutoDivorce = (sp) => {
      if (!sp) return;
      const b = getNpcBond(sp.id);
      if (b < -30) {
        p.relations.spouseIds = (p.relations.spouseIds || []).filter(id => id !== sp.id);
        if (sp.relations && sp.relations.spouseId === 'player') sp.relations.spouseId = null;
        if (sp.relations && Array.isArray(sp.relations.spouseIds)) {
          sp.relations.spouseIds = sp.relations.spouseIds.filter(id => id !== 'player');
        }
        syncPlayerSpouseFields(p);
        addBiography(p, `因后宅失和，道侣「${sp.name}」心灰意冷割袍断义。`, true);
        addBiography(sp, `与${p.name}情义破裂，断绝道侣名分。`, true);
        addLog(state.year, 'player', `【情义断绝】道侣「${sp.name}」因好感跌破 -30（${b}），愤然解除道侣契约！`);
        divorceNotices.push(`💔 <b>${sp.name}</b> 因怨念深重（好感 ${b} < -30），愤然与你解除道侣之约！`);
      }
    };

    let msg = '';
    if (choice === 'pacify') {
      if (p.spiritStones >= pacifyCost) {
        p.spiritStones -= pacifyCost;
        if (spA) p.npcBonds[spA.id] = Math.min(100, getNpcBond(spA.id) + 10);
        if (spB) p.npcBonds[spB.id] = Math.min(100, getNpcBond(spB.id) + 10);
        msg = `你豪掷 <b>${pacifyCost} 灵石</b>置办双份奇珍礼物安抚二美，两人展颜欢喜（双方好感 <b>+10</b>）！`;
        addLog(state.year, 'player', `【一碗端平】${p.name}耗费 ${pacifyCost} 灵石安抚两位道侣，后宅重归和睦！`);
      } else {
        if (spA) p.npcBonds[spA.id] = Math.max(-100, getNpcBond(spA.id) - 10);
        if (spB) p.npcBonds[spB.id] = Math.max(-100, getNpcBond(spB.id) - 10);
        msg = `你欲端平一碗却囊中羞涩（需 ${pacifyCost} 灵石），反令二人失望恼怒（双方好感 <b>-10</b>）！`;
      }
    } else if (choice === 'favorB') {
      if (spB) p.npcBonds[spB.id] = Math.min(100, getNpcBond(spB.id) + 12);
      if (spA) p.npcBonds[spA.id] = Math.max(-100, getNpcBond(spA.id) - 20);
      msg = `你偏袒安抚了<b>${spB ? spB.name : '对方'}</b>（好感 +12），令<b>${spA ? spA.name : '另一位'}</b>大感委屈怨怼（好感 -20）！`;
    } else {
      if (spA) p.npcBonds[spA.id] = Math.min(100, getNpcBond(spA.id) + 12);
      if (spB) p.npcBonds[spB.id] = Math.max(-100, getNpcBond(spB.id) - 20);
      msg = `你偏袒安抚了<b>${spA ? spA.name : '对方'}</b>（好感 +12），令<b>${spB ? spB.name : '另一位'}</b>大感委屈怨怼（好感 -20）！`;
    }
    checkAutoDivorce(spA);
    checkAutoDivorce(spB);
    if (divorceNotices.length > 0) msg += '<br>' + divorceNotices.join('<br>');
    saveToStorage();
    return { ok: true, title: '后宅风波结果', msg };
  }

  // ================= 兵解传功轮回 =================
  function getEligibleHeirs() {
    if (!state) return [];
    const p = state.player;
    const ids = new Set();
    for (const cId of (p.childNpcIds || [])) ids.add(cId);
    for (const sId of (p.relations.spouseIds || [])) ids.add(sId);
    if (p.relations.spouseId) ids.add(p.relations.spouseId);
    for (const aId of (p.relations.apprenticeIds || [])) ids.add(aId);
    const list = [];
    for (const id of ids) {
      const npc = getNpcById(id);
      if (npc) {
        const isSp = (p.relations.spouseIds || []).includes(id) || p.relations.spouseId === id;
        const relLabel = (p.childNpcIds || []).includes(id)
          ? '子嗣'
          : (isSp ? '道侣' : '亲传弟子');
        list.push({ npc, relLabel });
      }
    }
    return list;
  }

  function reincarnateIntoHeir(heirNpcId) {
    const oldP = state.player;
    const heir = getNpcById(heirNpcId);
    if (!heir) return { ok: false, msg: '该继任者已不在人世。' };
    const isChild = (oldP.childNpcIds || []).includes(heir.id);
    const isSpouse = (oldP.relations.spouseIds || []).includes(heir.id) || oldP.relations.spouseId === heir.id;
    const relLabel = isChild ? '先辈' : (isSpouse ? '道侣' : '师尊');

    state.npcs = state.npcs.filter(n => n.id !== heir.id);
    state.rogueNpcs = state.rogueNpcs.filter(n => n.id !== heir.id);
    state.knownNames[oldP.id] = oldP.name;

    const oldEnemies = [...(oldP.relations.enemyIds || [])];
    const oldBag = [...(oldP.bag || [])];
    if (oldP.fabao) oldBag.push(oldP.fabao);
    if (oldP.gongfa) oldBag.push(oldP.gongfa);

    let newFabao = heir.fabao;
    // 修复兵解传功自动穿戴越阶法宝自残：仅当法宝不触发越阶反噬时才自动装备，否则放入储物袋
    if (oldP.fabao && !isFabaoBacklash(heir, oldP.fabao) && (!newFabao || oldP.fabao.tier > newFabao.tier)) {
      if (newFabao) oldBag.push(newFabao);
      newFabao = oldP.fabao;
      const idx = oldBag.findIndex(i => i.id === oldP.fabao.id);
      if (idx >= 0) oldBag.splice(idx, 1);
    }

    const mergedEnemies = new Set(heir.relations.enemyIds || []);
    for (const eId of oldEnemies) {
      if (eId === heir.id) continue;
      const eNpc = getNpcById(eId);
      if (eNpc) {
        mergedEnemies.add(eId);
        eNpc.relations.enemyIds = (eNpc.relations.enemyIds || []).filter(x => x !== 'player');
        eNpc.relations.enemyIds.push('player');
      }
    }

    const remapId = (ent) => {
      if (!ent || !ent.relations) return;
      if (ent.relations.masterId === heir.id) ent.relations.masterId = 'player';
      if (ent.relations.spouseId === heir.id) ent.relations.spouseId = 'player';
      if (Array.isArray(ent.relations.spouseIds)) {
        ent.relations.spouseIds = ent.relations.spouseIds.map(x => x === heir.id ? 'player' : x);
      }
      if (Array.isArray(ent.relations.parentIds)) {
        ent.relations.parentIds = ent.relations.parentIds.map(x => x === heir.id ? 'player' : x);
      }
      ent.relations.apprenticeIds = (ent.relations.apprenticeIds || []).map(x => x === heir.id ? 'player' : x);
      ent.relations.enemyIds = (ent.relations.enemyIds || []).map(x => x === heir.id ? 'player' : x);
    };
    for (const n of state.npcs) remapId(n);
    for (const r of state.rogueNpcs) remapId(r);
    for (const s of (state.sects || [])) {
      if (s.saintChildId === heir.id) s.saintChildId = 'player';
    }
    for (const ex of (state.expeditions || [])) {
      if (ex.leaderId === heir.id) { ex.leaderId = null; ex.hasPlayer = true; }
      if (Array.isArray(ex.memberIds) && ex.memberIds.includes(heir.id)) {
        ex.memberIds = ex.memberIds.filter(id => id !== heir.id);
        ex.hasPlayer = true;
      }
    }

    const oldMemId = `prev_player_${state.year}_${Math.random().toString(36).slice(2, 6)}`;
    if (!state.memorialArchive) state.memorialArchive = {};
    const oldSect = oldP.sectId ? getSect(oldP.sectId) : null;
    state.memorialArchive[oldMemId] = {
      id: oldMemId,
      name: oldP.name,
      gender: oldP.gender || 'male',
      sectName: oldSect ? oldSect.name : '散修',
      role: oldP.role || '散修',
      realmText: GameUtils.formatRealm(oldP.realmIndex, oldP.subStage),
      rootTier: oldP.spiritRoot ? oldP.spiritRoot.tier : 'wei',
      rootName: oldP.spiritRoot ? oldP.spiritRoot.subtypeName : '未知灵根',
      age: oldP.age,
      deathYear: state.year,
      biography: [...(oldP.biography || [])]
    };
    state.knownNames[oldMemId] = oldP.name;

    const newStones = Math.floor((oldP.spiritStones || 0) * 0.5) + GameUtils.randInt(40, 120);
    const bio = [...(heir.biography || [])];
    bio.push({ year: state.year, text: `承接${relLabel}【${oldP.name}】兵解传功衣钵，续写此世仙途！`, critical: true });
    if (bio.length > GameConfig.MAX_BIO) bio.splice(0, bio.length - GameConfig.MAX_BIO);

    state.player = {
      id: 'player', isPlayer: true, gender: heir.gender || 'male', name: heir.name, age: heir.age, lifespan: heir.lifespan,
      realmIndex: heir.realmIndex, subStage: heir.subStage, exp: heir.exp,
      spiritRoot: heir.spiritRoot, physique: heir.physique, morality: heir.morality, loyalty: heir.loyalty || 80,
      spiritStones: newStones, combatInsight: 35,
      sectId: heir.sectId, role: heir.sectId ? heir.role : '散修',
      status: heir.injuredYears > 0 ? '重伤' : '正常', injuredYears: heir.injuredYears || 0, daoInjury: heir.daoInjury || 0,
      breakPity: 0, secretFatigue: 0, lastWenmaiYear: -10, craftThisYear: false, caveRental: null,
      bountyDeterrence: 0, lastCallHelpYear: -20, bountiesCompleted: 0, activeBounties: [],
      lastNpcProactiveYear: state.year, expeditionId: heir.status === '远征中' ? ((state.expeditions || []).find(e => e.hasPlayer) || { id: null }).id : null, demotedCooldown: 0,
      lowStoneSlowdown: false, kills: 0, bounty: 0, sectContribution: 0, suixiShards: oldP.suixiShards || 0,
      pills: {
        pojing_low: (oldP.pills && oldP.pills.pojing_low) || 0,
        pojing_mid: (oldP.pills && oldP.pills.pojing_mid) || 0,
        pojing_high: (oldP.pills && oldP.pills.pojing_high) || 0,
        pojing_supreme: (oldP.pills && oldP.pills.pojing_supreme) || 0,
        wenmai: (oldP.pills && oldP.pills.wenmai) || 0,
        xisui: (oldP.pills && oldP.pills.xisui) || 0
      },
      gongfa: heir.gongfa, fabao: newFabao, bag: oldBag,
      activeMissions: [], companionIds: [], children: [], childNpcIds: [],
      lastMentorTeachYear: 0, teachCountThisYear: 0, lastDoubleCultYear: 0, lastMasterGuardYear: -100,
      unlockedIntel: { ...(oldP.unlockedIntel || {}) }, npcBonds: { ...(oldP.npcBonds || {}) },
      relations: {
        masterId: heir.relations.masterId === 'player' ? null : heir.relations.masterId,
        apprenticeIds: (heir.relations.apprenticeIds || []).filter(x => x !== 'player'),
        spouseId: heir.relations.spouseId === 'player' ? null : heir.relations.spouseId,
        spouseIds: (heir.relations.spouseIds && heir.relations.spouseIds.length > 0
          ? heir.relations.spouseIds
          : (heir.relations.spouseId ? [heir.relations.spouseId] : [])).filter(x => x !== 'player'),
        enemyIds: Array.from(mergedEnemies)
      },
      archivedRelations: {
        masterIds: !isSpouse ? [oldMemId] : [],
        apprenticeIds: [],
        spouseIds: isSpouse ? [oldMemId] : [],
        childIds: []
      },
      biography: bio, fatedRivalId: null, nemesisCooldown: 5, oppressionCooldown: 5,
      nextTournamentYear: state.year + 25,
      alive: true, ascended: false, hallInscribed: false, peakCombatPower: 0, deathReason: '', exploredThisYear: false,
      regionId: heir.regionId, tileIndex: heir.tileIndex
    };
    syncPlayerSpouseFields(state.player);
    enforceBagSoftCap();
    state.player.peakCombatPower = calcCombatPower(state.player);
    refreshSectTasks(true);

    delete state.player.npcBonds[heir.id];
    delete state.player.unlockedIntel[heir.id];
    registerKnownName(state.player);
    assignFatedRival(true);
    state.pendingEvent = null;
    if (state.player.sectId) rerankSect(state.player.sectId, true);
    rebuildSpatialIndex();
    state.viewRegionId = state.player.regionId; state.selectedTileIndex = state.player.tileIndex;

    const cMsg = `【兵解传功】${oldP.name}仙逝之际兵解传功，其${isSpouse ? '道侣' : '高徒'}【${state.player.name}】承接衣钵续写此世！`;
    addLog(state.year, 'player', cMsg); addChronicle(state.player.regionId, cMsg);
    saveToStorage();
    return { ok: true, msg: cMsg };
  }

  // ================= 存档防爆清理、v5 自动存档与 3 手动槽位 =================
  function pruneForStorage() {
    if (!state) return;
    if (state.memorialArchive && typeof state.memorialArchive === 'object') {
      const mEntries = Object.entries(state.memorialArchive);
      if (mEntries.length > 180) {
        mEntries.sort((a, b) => (b[1].deathYear || 0) - (a[1].deathYear || 0));
        const kept = {};
        for (const [k, v] of mEntries.slice(0, 180)) {
          kept[k] = v;
        }
        state.memorialArchive = kept;
      }
    }
    const keys = Object.keys(state.knownNames || {});
    if (keys.length > 260) {
      const keep = new Set(['player']);
      for (const n of state.npcs) keep.add(n.id);
      for (const r of state.rogueNpcs) keep.add(r.id);
      if (state.memorialArchive) {
        for (const mId of Object.keys(state.memorialArchive)) keep.add(mId);
      }
      const collectRel = (ent) => {
        if (!ent || !ent.relations) return;
        if (ent.relations.masterId) keep.add(ent.relations.masterId);
        if (ent.relations.spouseId) keep.add(ent.relations.spouseId);
        (ent.relations.apprenticeIds || []).forEach(id => keep.add(id));
        (ent.relations.enemyIds || []).forEach(id => keep.add(id));
      };
      collectRel(state.player);
      const pruned = {};
      for (const k of keys) { if (keep.has(k)) pruned[k] = state.knownNames[k]; }
      state.knownNames = pruned;
    }
  }

  function getNpcMemorial(id) {
    if (!state || !id || !state.memorialArchive) return null;
    return state.memorialArchive[id] || null;
  }

  function findNpcMemorialByName(name) {
    if (!state || !name || !state.memorialArchive) return null;
    const matches = Object.values(state.memorialArchive).filter(m => m && m.name === name);
    if (matches.length === 0) return null;
    matches.sort((a, b) => (b.deathYear || 0) - (a.deathYear || 0));
    return matches[0];
  }

  function findSectByName(name) {
    if (!state || !name || !Array.isArray(state.sects)) return null;
    return state.sects.find(s => s.alive && s.name === name) || state.sects.find(s => s.name === name) || null;
  }

  function safeSetStorage(key, payloadObj) {
    lastStorageError = '';
    try {
      pruneForStorage();
      localStorage.setItem(key, JSON.stringify(payloadObj));
      return { ok: true };
    } catch (err) {
      const isQuota = err && (err.name === 'QuotaExceededError' || err.code === 22);
      lastStorageError = isQuota ? '浏览器本地存储已满（超过 5MB 限额），请立即【导出存档 (.json)】！' : `本地存储受限：${err ? err.message : '未知错误'}`;
      return { ok: false, msg: lastStorageError };
    }
  }

  function makeSavePayload() {
    const p = state.player;
    return {
      idSeq: GameUtils.getIdSeq(),
      savedAt: new Date().toLocaleString('zh-CN'),
      meta: { name: p.name, realmText: GameUtils.formatRealm(p.realmIndex, p.subStage), regionName: getRegionConfig(p.regionId).name, year: state.year },
      state
    };
  }

  function saveToStorage() { return state ? safeSetStorage(GameConfig.SAVE_KEY, makeSavePayload()) : { ok: false }; }
  function getLastStorageError() { return lastStorageError; }

  // ================= 跨存档【万古仙碑】殿堂 =================
  function getHallOfFame() {
    try {
      const raw = localStorage.getItem(GameConfig.HALL_OF_FAME_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }

  function inscribeHallOfFame(p) {
    if (!p || p.hallInscribed) return;
    if (!p.ascended && p.realmIndex < 3) return;
    p.hallInscribed = true;
    try {
      const list = getHallOfFame();
      const sect = p.sectId ? getSect(p.sectId) : null;
      list.push({
        name: p.name,
        rootName: p.spiritRoot ? p.spiritRoot.subtypeName : '未知灵根',
        realmIndex: p.realmIndex,
        realmText: GameUtils.formatRealm(p.realmIndex, p.subStage),
        maxPower: Math.max(p.peakCombatPower || 0, calcCombatPower(p)),
        sectName: sect ? sect.name : '散修',
        age: p.age,
        year: state ? state.year : 1,
        ascended: Boolean(p.ascended),
        outcome: p.ascended ? '白日飞升成仙' : (p.deathReason || '坐化/战死')
      });
      list.sort((a, b) => {
        if (Boolean(b.ascended) !== Boolean(a.ascended)) return b.ascended ? 1 : -1;
        if (b.realmIndex !== a.realmIndex) return b.realmIndex - a.realmIndex;
        return (b.maxPower || 0) - (a.maxPower || 0);
      });
      if (list.length > 20) list.length = 20;
      localStorage.setItem(GameConfig.HALL_OF_FAME_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function migrateSaveState(loadedState) {
    const target = loadedState || state;
    if (!target || !target.player) return target;
    const p = target.player;
    p.gender = (p.gender === 'female' || p.gender === 'male') ? p.gender : 'male';
    p.daoInjury = p.daoInjury || 0;
    p.breakPity = p.breakPity || 0;
    p.secretFatigue = p.secretFatigue || 0;
    p.deterrence = p.deterrence || 0;
    p.realmExclusionYears = p.realmExclusionYears || 0;
    p.retiredFromLeader = Boolean(p.retiredFromLeader);
    p.lastWenmaiYear = p.lastWenmaiYear !== undefined ? p.lastWenmaiYear : -10;
    p.craftThisYear = Boolean(p.craftThisYear);
    p.caveRental = p.caveRental || null;
    p.bountyDeterrence = p.bountyDeterrence || 0;
    p.lastNpcProactiveYear = p.lastNpcProactiveYear || 0;
    p.expeditionId = p.expeditionId || null;
    p.demotedCooldown = p.demotedCooldown || 0;
    p.bounty = p.bounty || 0;
    p.lastCallHelpYear = p.lastCallHelpYear !== undefined ? p.lastCallHelpYear : -20;
    p.bountiesCompleted = p.bountiesCompleted || 0;
    p.activeBounties = Array.isArray(p.activeBounties) ? p.activeBounties : [];
    p.sectContribution = p.sectContribution || 0;
    p.suixiShards = p.suixiShards || 0;
    const oldPills = p.pills || {};
    p.pills = {
      pojing_low: oldPills.pojing_low || 0,
      pojing_mid: oldPills.pojing_mid || 0,
      pojing_high: oldPills.pojing_high || 0,
      pojing_supreme: oldPills.pojing_supreme || 0,
      wenmai: oldPills.wenmai || 0,
      xisui: oldPills.xisui || 0
    };
    if (oldPills.pojing > 0) {
      const legacyKey = getPojingKeyForRealm(p.realmIndex || 0);
      p.pills[legacyKey] = (p.pills[legacyKey] || 0) + oldPills.pojing;
    }
    p.activeMissions = Array.isArray(p.activeMissions) ? p.activeMissions : [];
    p.companionIds = Array.isArray(p.companionIds) ? p.companionIds : [];
    p.children = Array.isArray(p.children) ? p.children : [];
    p.childNpcIds = Array.isArray(p.childNpcIds) ? p.childNpcIds : [];
    p.lastMentorTeachYear = p.lastMentorTeachYear || 0;
    p.teachCountThisYear = p.teachCountThisYear || 0;
    p.daoMarks = p.daoMarks || 0;
    p.julingUsedInSub = Boolean(p.julingUsedInSub);
    p.donateStoneCountYear = p.donateStoneCountYear || 0;
    if (p.nextTribulationYear === undefined) {
      p.nextTribulationYear = (p.realmIndex || 0) >= 4 ? (target.year || 1) + ((p.realmIndex || 0) >= 6 ? 1000 : 400) : 0;
    }
    p.lastDoubleCultYear = p.lastDoubleCultYear || 0;
    p.lastMasterGuardYear = p.lastMasterGuardYear !== undefined ? p.lastMasterGuardYear : -100;
    p.hallInscribed = Boolean(p.hallInscribed);
    p.relations = p.relations || { masterId: null, apprenticeIds: [], spouseId: null, spouseIds: [], enemyIds: [] };
    if (!Array.isArray(p.relations.spouseIds)) {
      p.relations.spouseIds = p.relations.spouseId ? [p.relations.spouseId] : [];
    } else if (p.relations.spouseId && !p.relations.spouseIds.includes(p.relations.spouseId)) {
      p.relations.spouseIds.unshift(p.relations.spouseId);
    }
    syncPlayerSpouseFields(p);
    ensureArchivedRelations(p);
    for (const ch of p.children) {
      if (ch && ch.gender !== 'male' && ch.gender !== 'female') {
        const hasHint = ch.name && (GameConfig.FEMALE_CHAR_HINTS || []).some(h => ch.name.includes(h));
        ch.gender = hasHint ? 'female' : (Math.random() < 0.5 ? 'male' : 'female');
      }
    }
    if (p.gongfa && !p.gongfa.element) p.gongfa.element = inferItemElement(p.gongfa);
    if (p.fabao && !p.fabao.element) p.fabao.element = inferItemElement(p.fabao);
    for (const bItem of (p.bag || [])) {
      if (bItem && !bItem.element) bItem.element = inferItemElement(bItem);
    }
    enforceBagSoftCap(p);

    target.sectTasks = target.sectTasks || [];
    target.lastTaskRefreshYear = target.lastTaskRefreshYear || 0;
    target.expeditions = Array.isArray(target.expeditions) ? target.expeditions : [];
    target.rogueTasks = Array.isArray(target.rogueTasks) ? target.rogueTasks : [];
    target.lastRogueTaskYear = target.lastRogueTaskYear || 0;
    target.militaryAccess = target.militaryAccess && typeof target.militaryAccess === 'object' ? target.militaryAccess : {};
    target.recentWarReports = Array.isArray(target.recentWarReports) ? target.recentWarReports : [];
    target.lastDeathReport = target.lastDeathReport || null;
    if (target.pendingEvent === undefined) target.pendingEvent = null;
    target.memorialArchive = target.memorialArchive && typeof target.memorialArchive === 'object' ? target.memorialArchive : {};
    target.lastUsurpYearByRegion = target.lastUsurpYearByRegion && typeof target.lastUsurpYearByRegion === 'object' ? target.lastUsurpYearByRegion : {};
    for (const s of (target.sects || [])) {
      if (s.saintCooldown === undefined) s.saintCooldown = 0;
      if (s.saintChildId === undefined) s.saintChildId = null;
      if (s.annihilationWarWith === undefined) s.annihilationWarWith = null;
      if (s.fiscalDeficit === undefined) s.fiscalDeficit = false;
      if (s.suzerainId === undefined) s.suzerainId = null;
      if (s.arrayLevel === undefined) s.arrayLevel = 1;
      if (s.autoRestockVault === undefined) s.autoRestockVault = false;
      if (s.underAttackSinceYear === undefined) s.underAttackSinceYear = 0;
      if (s.lastLevyYear === undefined) s.lastLevyYear = -100;
      if (!s.recruitPolicy) s.recruitPolicy = defaultRecruitPolicy(s.tier || 1);
      ensureSectVault(s);
      s.halls = ensureSectHalls(s.halls);
    }
    const pSpouseSet = new Set(getAllSpouseIds(p));
    const oppGender = p.gender === 'female' ? 'male' : 'female';
    const femaleHints = GameConfig.FEMALE_CHAR_HINTS || [];
    for (const n of [...(target.npcs || []), ...(target.rogueNpcs || [])]) {
      if (n.gender !== 'male' && n.gender !== 'female') {
        if (pSpouseSet.has(n.id)) n.gender = oppGender;
        else if (n.name && femaleHints.some(h => n.name.includes(h))) n.gender = 'female';
        else n.gender = Math.random() < 0.5 ? 'male' : 'female';
      }
      if (n.daoInjury === undefined) n.daoInjury = 0;
      if (n.breakPity === undefined) n.breakPity = 0;
      if (n.lastTalkYear === undefined) n.lastTalkYear = 0;
      if (n.lastSeekDaoYear === undefined) n.lastSeekDaoYear = 0;
      if (n.lastSparYear === undefined) n.lastSparYear = 0;
      if (n.lastTeachYear === undefined) n.lastTeachYear = 0;
      if (n.bounty === undefined) n.bounty = 0;
      if (n.seclusionTimer === undefined) n.seclusionTimer = 0;
      if (n.retiredFromLeader === undefined) n.retiredFromLeader = false;
      if (n.ruinedBySectId === undefined) n.ruinedBySectId = null;
      if (typeof n.spiritStones !== 'number') n.spiritStones = Math.round(60 * (GameConfig.REALMS[n.realmIndex || 0] ? GameConfig.REALMS[n.realmIndex || 0].priceMult : 1));
      if (typeof n.sectContribution !== 'number') n.sectContribution = n.sectId ? Math.round((n.realmIndex || 0) * 15) : 0;
      if (typeof n.pojingCount !== 'number') n.pojingCount = 0;
      n.relations = n.relations || { masterId: null, apprenticeIds: [], spouseId: null, spouseIds: [], enemyIds: [] };
      if (!Array.isArray(n.relations.spouseIds)) {
        n.relations.spouseIds = n.relations.spouseId ? [n.relations.spouseId] : [];
      }
      if (!Array.isArray(n.relations.parentIds)) n.relations.parentIds = [];
      if (n.gongfa && !n.gongfa.element) n.gongfa.element = inferItemElement(n.gongfa);
      if (n.fabao && !n.fabao.element) n.fabao.element = inferItemElement(n.fabao);
    }
    for (const mItem of (target.marketStock || [])) {
      if (mItem && !mItem.element) mItem.element = inferItemElement(mItem);
    }
    for (const r of (target.regionConfigs || [])) {
      if (!r.secretTreasures) r.secretTreasures = { xianItems: 0, xisuiPills: 0 };
      for (const t of ((target.regions && target.regions[r.id]) || [])) {
        if (t.type === 'vein' && !t.veinMult) {
          t.veinGrade = 'mid'; t.veinGradeLabel = '中品灵脉'; t.veinMult = 1.0;
        }
        if (t.arrayLevel === undefined) t.arrayLevel = t.type === 'sect' ? 1 : 0;
        if (t.type !== 'sect' && (t.arrayLevel || 0) > 0 && !t.arrayType) t.arrayType = 'xuanwu';
      }
    }
    if (target === state) p.peakCombatPower = p.peakCombatPower || calcCombatPower(p);
    return target;
  }

  function loadFromStorage() {
    try {
      const raw = localStorage.getItem(GameConfig.SAVE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.state || !parsed.state.player || !parsed.state.regionConfigs) return false;
      state = parsed.state; GameUtils.syncIdSeq(parsed.idSeq || 1000);
      historySnapshots = [];
      migrateSaveState(state);
      rebuildSpatialIndex();
      return true;
    } catch (_) { return false; }
  }

  function getAutoSaveMeta() {
    try {
      const raw = localStorage.getItem(GameConfig.SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.meta ? { ...parsed.meta, savedAt: parsed.savedAt } : null;
    } catch (_) { return null; }
  }

  function saveToSlot(slotNum) {
    if (!state) return { ok: false, msg: '无有效对局可保存。' };
    const res = safeSetStorage(`${GameConfig.MANUAL_SAVE_PREFIX}${slotNum}`, makeSavePayload());
    return res.ok ? { ok: true, msg: `已保存至【槽位 ${slotNum}】！` } : res;
  }

  function loadFromSlot(slotNum) {
    try {
      const raw = localStorage.getItem(`${GameConfig.MANUAL_SAVE_PREFIX}${slotNum}`);
      if (!raw) return { ok: false, msg: `槽位 ${slotNum} 为空。` };
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.state || !parsed.state.regionConfigs) return { ok: false, msg: '槽位存档版本不兼容或已损坏。' };
      state = parsed.state; GameUtils.syncIdSeq(parsed.idSeq || 1000);
      historySnapshots = [];
      migrateSaveState(state);
      rebuildSpatialIndex(); saveToStorage();
      return { ok: true, msg: `已读取槽位 ${slotNum}（${state.player.name} · 天元 ${state.year} 年）！` };
    } catch (e) { return { ok: false, msg: `读取失败：${e.message}` }; }
  }

  function deleteSlot(slotNum) {
    try { localStorage.removeItem(`${GameConfig.MANUAL_SAVE_PREFIX}${slotNum}`); return { ok: true }; }
    catch (_) { return { ok: false }; }
  }

  function getSaveSlotsMeta() {
    const slots = [];
    for (let i = 1; i <= 3; i++) {
      let info = null;
      try {
        const raw = localStorage.getItem(`${GameConfig.MANUAL_SAVE_PREFIX}${i}`);
        if (raw) { const parsed = JSON.parse(raw); if (parsed && parsed.meta) info = { ...parsed.meta, savedAt: parsed.savedAt }; }
      } catch (_) {}
      slots.push({ slot: i, info });
    }
    return slots;
  }

  function exportSaveJson() { return state ? JSON.stringify(makeSavePayload(), null, 2) : ''; }

  function importSaveJson(jsonText) {
    try {
      const parsed = JSON.parse(jsonText);
      const loadedState = parsed.state || parsed;
      if (!loadedState || !loadedState.player || !loadedState.regionConfigs || !loadedState.sects) {
        return { ok: false, msg: '存档格式校验失败或为旧版静态地图存档。' };
      }
      state = loadedState; GameUtils.syncIdSeq(parsed.idSeq || 1000);
      historySnapshots = [];
      migrateSaveState(state);
      rebuildSpatialIndex(); saveToStorage();
      return { ok: true, msg: `成功导入存档（天元 ${state.year} 年 · ${state.player.name}）！` };
    } catch (err) { return { ok: false, msg: `JSON 解析失败：${err.message}` }; }
  }

  function getState() { return state; }

  return {
    hooks, rollRegionConfigs, initWorld, getState, rebuildSpatialIndex, migrateSaveState,
    getRegionConfigs, getRegionConfig, getRegionTiles, getTile, getNeighborIndices,
    getManhattanDistance, getTravelYears, getCrossRegionCost, getNpcsAtLocation, isSameLocation, isPlayerAtTianji,
    getSect, getSectOwnedTiles, getSectTerritoryBonuses, getSectEconomyBreakdown,
    getSectSafeLine, getSectSeatCaps, getArrayUpgradeCost, getArrayRepairCost, upgradeSectArray,
    getTileArrayUpgradeInfo, upgradeTileArray, getTileArrayMultiplier, getTileArrayTypeMeta, isCombatTileArray, TILE_ARRAY_TYPES,
    setPendingEvent, getPendingEvent, clearPendingEvent, addLog, getPlayerArchivedRelations, getPlayerYearlyProjection, getCombatBreakdown, getExpeditionCostBreakdown, getNpcVisitRescuePreview,
    getTileVeinUpgradeInfo, upgradeTileVein,
    ensureSectHalls, getSectHallBonuses, getHallUpgradeCost, upgradeSectHall, setSectHallRatios, adjustSectHallRatio, proposeSectHallAdjustment,
    ensureSectVault, getSectContribUnitPrice, getSectExchangeCost, setSectRecruitPolicy,
    getTop3SectAvgTreasury, getXianItemDynamicPrice, getXisuiDynamicPrice, getSectVaultPillCap, leaderRestockSectVault, injectPersonalStonesToSect, toggleSectAutoRestock,
    getSectRelation, setSectRelation, getSectConventionalPower, getSectMembers, getSectCapacity, getSectMacroVisibility,
    isVassalOrSuzerain, haveSharedTerritoryRegion, demandVassalSubmission, offerVassalSubmission, declareIndependence,
    proposeSectPeace, proposeSectAlliance, breakSectAlliance, levyVassalGenius,
    getMilitaryAccessExpiry, buyMilitaryAccess, canUnitPassTile, findWarPath, evaluateWarPlan,
    getExpeditionsAt, getIdleSectLeaders, getExpeditionPower, launchExpedition, playerDispatchExpedition, leavePlayerExpedition, resolveSectUltimatum,
    resolveAiSurrenderChoice, resolvePlayerDesperateSiege, computeJointDefenseAtTile,
    checkSectTierPromotion, abdicateLeadership, rewindYears, getAvailableRewindCount,
    getNpcById, getEntityDisplayName, getNpcMemorial, findNpcMemorialByName, findSectByName, cleanupDeadEntityRefs, checkNpcSocialBarrier, getCallForHelpCandidates, getPlayerMaxSpouses,
    getAllSpouseIds, isSpouseOf, isKinOrMentorBetween,
    getNpcBond, getGiftCost, giftNpc, giftItemToNpc, talkWithNpc, sparWithNpc, teachDisciple, seekDaoGuidance, estimateCombatThreat,
    becomeApprentice, takeApprentice, marryNpc, acceptBountyTarget, resolveHaremJealousy, recruitRogueToSect,
    toggleCompanion, getCompanionCombatSummary, doubleCultivateWithSpouse, resolveChildZhuazhou, combineSuixiShards,
    getRootElements, inferItemElement, isItemElementMatched,
    calcCombatPower, getBreakthroughRate, getBreakthroughGateCheck, getPlayerUpkeepInfo, getPojingKeyForRealm, getPojingCount, getPillCost, getFabaoTierGap, isFabaoBacklash, getGongfaTierGap, formatItemShort, getSellPrice,
    createGongfa, createFabao, createSpiritRoot, getNpcVisibility, getIntelCost, getSectIntelCost,
    travelPlayer, teleportPlayer, buyIntel, buySectIntel,
    getSectEntryCheck, joinSect, leaveSect, canPlayerFoundSect, foundPlayerSect, playerTakeLeadership, donateToSect,
    expelSectDisciple, canPlayerExpeditionClaim, playerClaimAdjacentTile, playerInitiateSectWar, challengeSaintChild,
    buyPill, useXisuiPill, useWenmaiPill, getCaveRentCost, rentCave, cancelCaveRental, commissionMarketCraft,
    refreshRogueTasks, completeRogueTask,
    buyMarketEquip, equipBagItem, unequipSlot, sellBagItem, sellAllBagItems,
    playerEngageNpc, playerNaturalBreakthrough, playerExploreSecretLayer, resolveSecretConflict, exploreWilderness,
    resolveAdventureChoice, resolveWealthAmbush, resolveSectDraft, resolveSectTournament, resolveSectTournamentHost, resolveBountyHunter, resolveMinorTribulation,
    resolveProactiveApprentice, resolveProactiveMaster, resolveNpcVisitChoice,
    refreshSectTasks, claimSectMission, executeSectMission, turnInSectMission, executeSectTask, exchangeContribution,
    stepOneYear, runSeclusion, runSmartSeclusion, getEligibleHeirs, reincarnateIntoHeir,
    getHallOfFame, inscribeHallOfFame,
    pruneForStorage, saveToStorage, getLastStorageError, loadFromStorage, getAutoSaveMeta,
    saveToSlot, loadFromSlot, deleteSlot, getSaveSlotsMeta, exportSaveJson, importSaveJson
  };
})();
