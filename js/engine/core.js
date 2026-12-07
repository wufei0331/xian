/**
 * =========================================================================
 * 核心上下文、存取档回溯、空间索引与地图路径 (js/engine/core.js)
 * =========================================================================
 */
window.GameEngine = (() => {
  const GE = {};
  const _ctx = {
    state: null,
    spatialIndex: {},
    lastStorageError: '',
    historySnapshots: [],
    MAX_HISTORY_SNAPSHOTS: 11,
    hooks: { onYearEnd: [], onBattleEnd: [] }
  };
  const _fn = {};
  Object.defineProperty(GE, '_ctx', { value: _ctx, enumerable: false });
  Object.defineProperty(GE, '_fn', { value: _fn, enumerable: false });
  GE.hooks = _ctx.hooks;
  const ctx = _ctx;
  const fn = _fn;

  function recordHistorySnapshot() {
    if (!ctx.state) return;
    try {
      const snap = JSON.stringify(ctx.state);
      const last = ctx.historySnapshots[ctx.historySnapshots.length - 1];
      if (!last || last.year !== ctx.state.year) {
        ctx.historySnapshots.push({ year: ctx.state.year, snapshot: snap });
        if (ctx.historySnapshots.length > ctx.MAX_HISTORY_SNAPSHOTS) ctx.historySnapshots.shift();
      }
    } catch (_) {}
  }

  function recordDeathReport(details = {}) {
    if (!ctx.state) return;
    const p = ctx.state.player;
    const curReg = p && p.regionId ? getRegionConfig(p.regionId) : null;
    const curTile = p && p.regionId !== undefined ? getTile(p.regionId, p.tileIndex) : null;
    ctx.state.lastDeathReport = {
      year: ctx.state.year,
      locationName: details.locationName || ((curReg && curTile) ? `${curReg.name}·${curTile.name}` : '九州未知之地'),
      deadRealm: details.deadRealm || (p ? GameUtils.formatRealm(p.realmIndex, p.subStage) : '未知'),
      killerName: details.killerName || '天地大劫',
      killerRealmText: details.killerRealmText || '未知',
      killerSectName: details.killerSectName || '无门无派',
      enemyBasePower: details.enemyBasePower || 0,
      enemyFinalPower: details.enemyFinalPower || 0,
      playerBasePower: details.playerBasePower || GE.calcCombatPower(ctx.state.player),
      playerFinalPower: details.playerFinalPower || GE.calcCombatPower(ctx.state.player),
      hadBacklash: Boolean(details.hadBacklash),
      enemyTrump: Boolean(details.enemyTrump),
      playerTrump: Boolean(details.playerTrump),
      battleAttribution: details.battleAttribution || null,
      reason: details.reason || ctx.state.player.deathReason || '身死道消'
    };
  }

  function rewindYears(yearsBack = 5) {
    if (!ctx.historySnapshots || ctx.historySnapshots.length === 0) {
      return { ok: false, msg: '当前对局尚无可用的时光历史快照（需至少经历 1 年推演）。' };
    }
    const curYear = ctx.state ? ctx.state.year : 1;
    const targetYear = Math.max(1, curYear - yearsBack);
    let chosen = ctx.historySnapshots[0];
    for (const entry of ctx.historySnapshots) {
      if (entry.year <= targetYear) chosen = entry;
    }
    try {
      const restored = JSON.parse(chosen.snapshot);
      ctx.state = restored;
      ctx.state.lastDeathReport = null;
      ctx.state.pendingEvent = null;
      ctx.state.pendingWarReport = null;
      ctx.state.pendingWarReportQueue = [];
      const hadPendingBefore = Boolean(ctx.state.pendingEvent);
      migrateSaveState(ctx.state);
      if (hadPendingBefore && !ctx.state.pendingEvent) saveToStorage();
      ctx.historySnapshots = ctx.historySnapshots.filter(h => h.year <= ctx.state.year);
      rebuildSpatialIndex();
      saveToStorage();
      return { ok: true, targetYear: ctx.state.year, actualBack: curYear - ctx.state.year };
    } catch (e) {
      return { ok: false, msg: `时光回溯解析异常：${e.message}` };
    }
  }

  function getAvailableRewindCount() { return ctx.historySnapshots.length; }

  function spatialKey(regionId, tileIndex) { return `${regionId}:${tileIndex}`; }

  function rebuildSpatialIndex() {
    ctx.spatialIndex = {};
    if (!ctx.state) return;
    for (const n of ctx.state.npcs) {
      const k = spatialKey(n.regionId, n.tileIndex);
      if (!ctx.spatialIndex[k]) ctx.spatialIndex[k] = [];
      ctx.spatialIndex[k].push(n);
    }
    for (const r of ctx.state.rogueNpcs) {
      const k = spatialKey(r.regionId, r.tileIndex);
      if (!ctx.spatialIndex[k]) ctx.spatialIndex[k] = [];
      ctx.spatialIndex[k].push(r);
    }
  }

  function getNpcsAtLocation(regionId, tileIndex) {
    return ctx.spatialIndex[spatialKey(regionId, tileIndex)] || [];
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
  function getRegionConfigs() { return ctx.state ? ctx.state.regionConfigs : []; }
  function getRegionConfig(regionId) {
    return (ctx.state && ctx.state.regionConfigs.find(r => r.id === regionId)) || (ctx.state && ctx.state.regionConfigs[0]);
  }
  function getRegionTiles(regionId) { return ctx.state.regions[regionId] || []; }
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

    const regId = options.regionId || (ctx.state && ctx.state.player ? ctx.state.player.regionId : '');
    const isCaravan = Boolean(options.isCaravan || (ctx.state && ctx.state.player && Array.isArray(ctx.state.player.activeMissions) &&
      ctx.state.player.activeMissions.some(m => m.status === '进行中' && m.hasCaravanShuttle && m.targetRegionId === regId && m.targetTileIndex === toIdx)));
    if (isCaravan) return Math.max(1, d);

    let friendly = Boolean(options.friendly);
    if (!friendly && ctx.state && ctx.state.player && ctx.state.player.sectId) {
      const pSectId = ctx.state.player.sectId;
      const pathTiles = [fromIdx, ...buildManhattanPath(fromIdx, toIdx)];
      friendly = pathTiles.every(idx => {
        const t = getTile(regId, idx);
        if (!t || !t.owner) return false;
        return t.owner === pSectId || GE.isVassalOrSuzerain(pSectId, t.owner) || GE.getSectRelation(pSectId, t.owner) === '同盟';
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
    const regs = ctx.state.regionConfigs;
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
    entity.biography.push({ year: ctx.state ? ctx.state.year : 1, text, critical });
    if (entity.biography.length > GameConfig.MAX_BIO) {
      const nonCritIdx = entity.biography.findIndex(b => !b.critical);
      if (nonCritIdx >= 0) entity.biography.splice(nonCritIdx, 1);
      else entity.biography.shift();
    }
  }

  function addChronicle(regionId, text) {
    if (!ctx.state) return;
    const rName = regionId && regionId !== 'all' ? getRegionConfig(regionId).name : '九州';
    ctx.state.chronicles.unshift({ year: ctx.state.year, regionId: regionId || 'all', regionName: rName, text });
    if (ctx.state.chronicles.length > GameConfig.MAX_CHRONICLES) ctx.state.chronicles.length = GameConfig.MAX_CHRONICLES;
  }

  function setPendingEvent(type, payload = {}) {
    if (!ctx.state || !type) return null;
    ctx.state.pendingEvent = { type, payload };
    saveToStorage();
    return ctx.state.pendingEvent;
  }

  function getPendingEvent() {
    return ctx.state && ctx.state.pendingEvent ? ctx.state.pendingEvent : null;
  }

  function clearPendingEvent(doSave = false) {
    if (!ctx.state) return;
    ctx.state.pendingEvent = null;
    if (doSave) saveToStorage();
  }

  function pushWarReport(rep, autoQueue = true) {
    if (!rep || !ctx.state) return;
    if (!Array.isArray(ctx.state.recentWarReports)) ctx.state.recentWarReports = [];
    ctx.state.recentWarReports.unshift(rep);
    if (ctx.state.recentWarReports.length > 30) ctx.state.recentWarReports.length = 30;
    const pSectId = ctx.state.player && ctx.state.player.sectId;
    if (autoQueue && pSectId && (rep.atkSectId === pSectId || rep.defSectId === pSectId)) {
      if (!Array.isArray(ctx.state.pendingWarReportQueue)) ctx.state.pendingWarReportQueue = [];
      ctx.state.pendingWarReportQueue.push(rep);
      ctx.state.pendingWarReport = ctx.state.pendingWarReportQueue[0] || null;
    }
  }

  function popNextPendingWarReport() {
    if (!ctx.state) return null;
    if (!Array.isArray(ctx.state.pendingWarReportQueue)) ctx.state.pendingWarReportQueue = [];
    let next = ctx.state.pendingWarReportQueue.shift() || null;
    if (!next && ctx.state.pendingWarReport) {
      next = ctx.state.pendingWarReport;
    }
    ctx.state.pendingWarReport = ctx.state.pendingWarReportQueue[0] || null;
    return next;
  }

  function addLog(year, category, text, opts = 'major') {
    if (!ctx.state) return;
    const isObj = opts && typeof opts === 'object';
    const silent = isObj ? Boolean(opts.silent) : opts === 'silent';
    if (silent) return;
    const importance = isObj ? (opts.importance || 'major') : (opts === 'minor' ? 'minor' : 'major');
    ctx.state.logs.unshift({ year, category, text, minor: importance === 'minor' });
    if (ctx.state.logs.length > GameConfig.MAX_LOGS) {
      // 优先淘汰最老的 minor 杂讯，为 major 要闻保留至少 200 条配额
      let majorCount = 0;
      for (const l of ctx.state.logs) { if (!l.minor) majorCount++; }
      const targetMax = GameConfig.MAX_LOGS;
      if (majorCount <= targetMax) {
        for (let i = ctx.state.logs.length - 1; i >= 0 && ctx.state.logs.length > targetMax; i--) {
          if (ctx.state.logs[i].minor) ctx.state.logs.splice(i, 1);
        }
      }
      if (ctx.state.logs.length > targetMax) ctx.state.logs.length = targetMax;
    }
  }

  function registerKnownName(entity) {
    if (!ctx.state || !entity) return;
    ctx.state.knownNames[entity.id] = entity.name;
  }

  function getEntityDisplayName(id) {
    if (!ctx.state || !id) return '无名修士';
    if (id === 'player') return ctx.state.player.name;
    const live = getNpcById(id);
    if (live) return live.name;
    const snap = ctx.state.knownNames[id];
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
    if (!ctx.state || !ctx.state.player) return { masterIds: [], apprenticeIds: [], spouseIds: [], childIds: [] };
    return ensureArchivedRelations(ctx.state.player);
  }

  function cleanupDeadEntityRefs(deadId) {
    if (!ctx.state || !deadId) return;
    const deadNpc = getNpcById(deadId);
    if (deadNpc) {
      ctx.state.knownNames[deadId] = deadNpc.name;
      if (!ctx.state.memorialArchive) ctx.state.memorialArchive = {};
      const dSect = deadNpc.sectId ? GE.getSect(deadNpc.sectId) : null;
      ctx.state.memorialArchive[deadId] = {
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
        deathYear: ctx.state.year,
        biography: Array.isArray(deadNpc.biography) ? deadNpc.biography.slice(-10) : []
      };
    }

    // 归档主角已逝关系（在世槽位释放，历史师徒/道侣/子嗣写入 archivedRelations 供追忆）
    const p = ctx.state.player;
    if (p) {
      const arch = ensureArchivedRelations(p);
      const pushArch = (arr, id) => { if (id && !arr.includes(id)) arr.push(id); };
      if (p.relations && p.relations.masterId === deadId) pushArch(arch.masterIds, deadId);
      if (p.relations && Array.isArray(p.relations.apprenticeIds) && p.relations.apprenticeIds.includes(deadId)) pushArch(arch.apprenticeIds, deadId);
      const spIds = p.relations ? (Array.isArray(p.relations.spouseIds) ? p.relations.spouseIds : (p.relations.spouseId ? [p.relations.spouseId] : [])) : [];
      if (spIds.includes(deadId)) pushArch(arch.spouseIds, deadId);
      if (Array.isArray(p.childNpcIds) && p.childNpcIds.includes(deadId)) pushArch(arch.childIds, deadId);
    }

    if (ctx.state.player.npcBonds && deadId in ctx.state.player.npcBonds) delete ctx.state.player.npcBonds[deadId];
    if (ctx.state.player.unlockedIntel && deadId in ctx.state.player.unlockedIntel) delete ctx.state.player.unlockedIntel[deadId];
    if (ctx.state.player.fatedRivalId === deadId) ctx.state.player.fatedRivalId = null;
    if (Array.isArray(ctx.state.player.companionIds)) {
      ctx.state.player.companionIds = ctx.state.player.companionIds.filter(id => id !== deadId);
    }
    if (Array.isArray(ctx.state.player.childNpcIds)) {
      ctx.state.player.childNpcIds = ctx.state.player.childNpcIds.filter(id => id !== deadId);
    }
    if (Array.isArray(ctx.state.player.activeBounties)) {
      ctx.state.player.activeBounties = ctx.state.player.activeBounties.filter(b => (typeof b === 'string' ? b : b && b.npcId) !== deadId);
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

    scrub(ctx.state.player);
    for (const n of ctx.state.npcs) scrub(n);
    for (const r of ctx.state.rogueNpcs) scrub(r);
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
      const avenger = avId === 'player' ? ctx.state.player : getNpcById(avId);
      if (!avenger) continue;
      if (!avenger.relations.enemyIds.includes(killer.id)) avenger.relations.enemyIds.push(killer.id);
      if (killer.isPlayer && !avenger.isPlayer) ctx.state.player.npcBonds[avenger.id] = -100;
      addBiography(avenger, `因【${victim.name}】惨遭【${killer.name}】毒手，立誓报此血海深仇！`, true);
    }

    // 若主角为掌门且麾下门人斩杀敌宗长老/掌门/老祖，触发敌宗问罪最后通牒
    if (!killer.isPlayer && killer.sectId && victim.sectId && killer.sectId !== victim.sectId &&
        (victim.role === '长老' || victim.role === '太上长老' || victim.role === '掌门' || victim.role === '太上老祖') &&
        ctx.state && ctx.state.player && ctx.state.player.alive && ctx.state.player.sectId === killer.sectId && ctx.state.player.role === '掌门' && !ctx.state.pendingUltimatum) {
      const vSect = GE.getSect(victim.sectId);
      if (vSect && vSect.alive) {
        ctx.state.pendingUltimatum = {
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
  function getNpcById(npcId) {
    return ctx.state.npcs.find(n => n.id === npcId) || ctx.state.rogueNpcs.find(n => n.id === npcId) || null;
  }

  // ================= 灵根属性契合度 & 功法法宝 =================
  function syncCompanionsToPlayer() {
    const p = ctx.state.player;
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
    if (!ctx.state || !ctx.state.player) return { ok: false, msg: '状态异常。' };
    const p = ctx.state.player;
    if (!p.expeditionId) return { ok: true, msg: '当前未随军出征。' };
    const exp = (ctx.state.expeditions || []).find(e => e.id === p.expeditionId);
    if (exp) exp.hasPlayer = false;
    p.expeditionId = null;
    saveToStorage();
    return { ok: true, msg: '你已脱离军团行伍，可自由行动。' };
  }

  function travelPlayer(regionId, targetTileIndex, forceLeaveExpedition = false) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (p.expeditionId) {
      const activeExp = (ctx.state.expeditions || []).find(e => e.id === p.expeditionId);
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
      ctx.state.viewRegionId = regionId;
      ctx.state.selectedTileIndex = targetTileIndex;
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
        ctx.state.viewRegionId = regionId;
        ctx.state.selectedTileIndex = p.tileIndex;

        // 敌对领地分级拦截（优先同阶/高1阶45%拦截；仅高>=2阶大能时：闭关0% / 清醒65%放行 25%威压驱离 10%遣弟子）
        const stepTile = getTile(regionId, p.tileIndex);
        if (stepTile && stepTile.owner && stepTile.owner !== p.sectId) {
          const borderSect = GE.getSect(stepTile.owner);
          if (borderSect && borderSect.alive && (borderSect.affinity < -30 || borderSect.blacklisted)) {
            const tileGuards = getNpcsAtLocation(regionId, p.tileIndex).filter(n => n.sectId === borderSect.id && (n.injuredYears || 0) === 0);
            const regionGuards = tileGuards.length > 0 ? tileGuards : ctx.state.npcs.filter(n => n.sectId === borderSect.id && n.regionId === regionId && (n.injuredYears || 0) === 0);
            const awakePeerGuards = regionGuards.filter(n => !n.isSecludedAncestor && n.status !== '闭关中' && n.status !== '秘境中' && n.realmIndex <= p.realmIndex + 1);
            if (awakePeerGuards.length > 0) {
              if (Math.random() < 0.45) {
                const guard = awakePeerGuards.slice().sort((a, b) => Math.abs(a.realmIndex - p.realmIndex) - Math.abs(b.realmIndex - p.realmIndex))[0];
                guard.tileIndex = p.tileIndex;
                rebuildSpatialIndex();
                const battleRes = fn.resolveDuel(guard, p, true);
                if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
                  battleRes.lootInfo = fn.handleNpcKilledByPlayer(guard, { isSelfDefense: true });
                } else if (battleRes.outcomeType === 'player_dead') {
                  p.alive = false;
                  p.deathReason = p.deathReason || `强闯${borderSect.name}领地【${stepTile.name}】，遭边防修士${guard.name}拦截格杀`;
                  if (ctx.state.lastDeathReport) ctx.state.lastDeathReport.reason = p.deathReason;
                  inscribeHallOfFame(p);
                } else {
                  guard.tileIndex = borderSect.homeTileIndex;
                  rebuildSpatialIndex();
                }
                addLog(ctx.state.year, 'player', `【边防截杀】${p.name}途经敌宗${borderSect.name}领地「${stepTile.name}」触发边防拦截！`);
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
                  const battleRes = fn.resolveDuel(topHigh, p, true);
                  if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
                    battleRes.lootInfo = fn.handleNpcKilledByPlayer(topHigh, { isSelfDefense: true });
                  } else if (battleRes.outcomeType === 'player_dead') {
                    p.alive = false; p.deathReason = p.deathReason || `血仇大能${topHigh.name}亲自截杀`;
                    if (ctx.state.lastDeathReport) ctx.state.lastDeathReport.reason = p.deathReason;
                    inscribeHallOfFame(p);
                  }
                  saveToStorage();
                  return { ok: true, arrived: p.tileIndex === targetTileIndex, interrupted: true, elapsed: elapsed + 1, reason: p.alive ? 'pursuit' : 'dead', pursuitEvent: { sectName: borderSect.name, pursuer: topHigh, battleRes } };
                } else if (!topHigh.isSecludedAncestor && topHigh.status === '正常') {
                  const roll = Math.random();
                  if (roll < 0.65) {
                    addLog(ctx.state.year, 'player', `【大能神念】途经${borderSect.name}「${stepTile.name}」，一道恐怖神念扫过却不屑理会，${p.name}安然通过。`);
                  } else if (roll < 0.90) {
                    p.tileIndex = lastSafeTile;
                    syncCompanionsToPlayer();
                    ctx.state.selectedTileIndex = p.tileIndex;
                    fn.applyInjury(p, 1);
                    addLog(ctx.state.year, 'danger', `【隔空威压】${borderSect.name}大能「${topHigh.name}」自「${stepTile.name}」隔空降下一道神念威压将${p.name}震伤驱离！`);
                    saveToStorage();
                    return {
                      ok: true, arrived: false, interrupted: true, elapsed: elapsed + 1, reason: 'high_repel',
                      repelEvent: { sectName: borderSect.name, master: topHigh, tileName: stepTile.name }
                    };
                  } else if (topHigh.morality < -20 || stepTile.type === 'sect') {
                    const outerDisciple = fn.createNpc({
                      sectId: borderSect.id, realmIndex: p.realmIndex, subStage: GameUtils.randInt(0, 2),
                      role: '弟子', regionId, tileIndex: p.tileIndex
                    });
                    registerKnownName(outerDisciple);
                    ctx.state.npcs.push(outerDisciple);
                    rebuildSpatialIndex();
                    const battleRes = fn.resolveDuel(outerDisciple, p, true);
                    if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
                      battleRes.lootInfo = fn.handleNpcKilledByPlayer(outerDisciple, { isSelfDefense: true });
                    } else if (battleRes.outcomeType === 'player_dead') {
                      p.alive = false; p.deathReason = p.deathReason || `遭${borderSect.name}外门弟子${outerDisciple.name}奉命拦截格杀`;
                      if (ctx.state.lastDeathReport) ctx.state.lastDeathReport.reason = p.deathReason;
                      inscribeHallOfFame(p);
                    }
                    addLog(ctx.state.year, 'player', `【大能遣徒】${borderSect.name}的${topHigh.name}随口遣外门同阶弟子「${outerDisciple.name}」拦截${p.name}！`);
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

      const tick = GE.stepOneYear({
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
    ctx.state.viewRegionId = regionId;
    ctx.state.selectedTileIndex = targetTileIndex;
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
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (p.expeditionId) {
      const activeExp = (ctx.state.expeditions || []).find(e => e.id === p.expeditionId);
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
        const tick = GE.stepOneYear({ skipSave: true, skipAdventureCheck: true, skipBottleneckInterrupt: true, skipSeclusionChecks: true, activityMode: 'travel' });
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
          addLog(ctx.state.year, 'danger', `【船毁人亡】${p.name}随商船渡海遭域外乱流吞噬，陨落于星海之间！`);
          saveToStorage();
          return { ok: false, dead: true, msg: p.deathReason };
        } else if (seaRoll < 0.42) {
          fn.applyInjury(p, 3);
          injuryNote = '（途中遇界海风暴受创，落地<b>重伤 3 年</b>）';
        }
      }
      p.regionId = targetRegionId;
      p.tileIndex = targetCfg.teleportIdx;
      p.realmExclusionYears = 10;
      syncCompanionsToPlayer();
      ctx.state.viewRegionId = targetRegionId;
      ctx.state.selectedTileIndex = targetCfg.teleportIdx;
      addLog(ctx.state.year, 'player', `【商船渡海】${p.name}耗资 ${GameUtils.formatNumber(boatCost)} 灵石搭乘灵舟历时 ${boatYears} 年抵达【${targetCfg.name}】${injuryNote}，受【界域排斥】10 年。`);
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
      fn.applyInjury(p, 4);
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
    ctx.state.viewRegionId = targetRegionId;
    ctx.state.selectedTileIndex = targetCfg.teleportIdx;
    addLog(ctx.state.year, 'player', `【跨洲传送】${p.name}耗费 ${GameUtils.formatNumber(cost)} 灵石催动上古传送阵抵达【${targetCfg.name}】${backlashNote}，受【界域排斥】10 年。`);
    saveToStorage();
    return { ok: true, msg: `空间灵光闪烁，你已瞬移抵达【${targetCfg.name}】传送阵！${backlashNote}<br>异域水土未服，挂上 <b>【界域排斥】10 年</b>（修炼 -20%、战力 -10%）。` };
  }

  // ================= 动态职位排位 =================
  function pruneForStorage() {
    if (!ctx.state) return;
    if (ctx.state.memorialArchive && typeof ctx.state.memorialArchive === 'object') {
      const mEntries = Object.entries(ctx.state.memorialArchive);
      if (mEntries.length > 180) {
        mEntries.sort((a, b) => (b[1].deathYear || 0) - (a[1].deathYear || 0));
        const kept = {};
        for (const [k, v] of mEntries.slice(0, 180)) {
          kept[k] = v;
        }
        ctx.state.memorialArchive = kept;
      }
    }
    const keys = Object.keys(ctx.state.knownNames || {});
    if (keys.length > 260) {
      const keep = new Set(['player']);
      for (const n of ctx.state.npcs) keep.add(n.id);
      for (const r of ctx.state.rogueNpcs) keep.add(r.id);
      if (ctx.state.memorialArchive) {
        for (const mId of Object.keys(ctx.state.memorialArchive)) keep.add(mId);
      }
      const collectRel = (ent) => {
        if (!ent || !ent.relations) return;
        if (ent.relations.masterId) keep.add(ent.relations.masterId);
        if (ent.relations.spouseId) keep.add(ent.relations.spouseId);
        (ent.relations.apprenticeIds || []).forEach(id => keep.add(id));
        (ent.relations.enemyIds || []).forEach(id => keep.add(id));
      };
      collectRel(ctx.state.player);
      const pruned = {};
      for (const k of keys) { if (keep.has(k)) pruned[k] = ctx.state.knownNames[k]; }
      ctx.state.knownNames = pruned;
    }
  }

  function getNpcMemorial(id) {
    if (!ctx.state || !id || !ctx.state.memorialArchive) return null;
    return ctx.state.memorialArchive[id] || null;
  }

  function findNpcMemorialByName(name) {
    if (!ctx.state || !name || !ctx.state.memorialArchive) return null;
    const matches = Object.values(ctx.state.memorialArchive).filter(m => m && m.name === name);
    if (matches.length === 0) return null;
    matches.sort((a, b) => (b.deathYear || 0) - (a.deathYear || 0));
    return matches[0];
  }

  function findSectByName(name) {
    if (!ctx.state || !name || !Array.isArray(ctx.state.sects)) return null;
    return ctx.state.sects.find(s => s.alive && s.name === name) || ctx.state.sects.find(s => s.name === name) || null;
  }

  function safeSetStorage(key, payloadObj) {
    ctx.lastStorageError = '';
    try {
      pruneForStorage();
      localStorage.setItem(key, JSON.stringify(payloadObj));
      return { ok: true };
    } catch (err) {
      const isQuota = err && (err.name === 'QuotaExceededError' || err.code === 22);
      ctx.lastStorageError = isQuota ? '浏览器本地存储已满（超过 5MB 限额），请立即【导出存档 (.json)】！' : `本地存储受限：${err ? err.message : '未知错误'}`;
      return { ok: false, msg: ctx.lastStorageError };
    }
  }

  function makeSavePayload() {
    const p = ctx.state.player;
    return {
      idSeq: GameUtils.getIdSeq(),
      savedAt: new Date().toLocaleString('zh-CN'),
      meta: { name: p.name, realmText: GameUtils.formatRealm(p.realmIndex, p.subStage), regionName: getRegionConfig(p.regionId).name, year: ctx.state.year },
      state: ctx.state
    };
  }

  function saveToStorage() { return ctx.state ? safeSetStorage(GameConfig.SAVE_KEY, makeSavePayload()) : { ok: false }; }
  function getLastStorageError() { return ctx.lastStorageError; }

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
      const sect = p.sectId ? GE.getSect(p.sectId) : null;
      list.push({
        name: p.name,
        rootName: p.spiritRoot ? p.spiritRoot.subtypeName : '未知灵根',
        realmIndex: p.realmIndex,
        realmText: GameUtils.formatRealm(p.realmIndex, p.subStage),
        maxPower: Math.max(p.peakCombatPower || 0, GE.calcCombatPower(p)),
        sectName: sect ? sect.name : '散修',
        age: p.age,
        year: ctx.state ? ctx.state.year : 1,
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

  function isPendingEventValid(targetState, pe) {
    if (!targetState || !targetState.player || !targetState.player.alive || !pe || typeof pe !== 'object' || !pe.type) return false;
    const p = targetState.player;
    const pl = pe.payload || {};
    const findSect = (id) => (id ? (targetState.sects || []).find(s => s.id === id) || null : null);
    const findNpc = (id) => (id ? ((targetState.npcs || []).find(n => n.id === id) || (targetState.rogueNpcs || []).find(n => n.id === id) || null) : null);
    const isNpcOk = (id) => {
      const n = findNpc(id);
      return Boolean(n && n.alive !== false && !n.isDead);
    };
    switch (pe.type) {
      case 'adventure':
        return Boolean(pl.adv && pl.adv.title && Array.isArray(pl.adv.choices));
      case 'ambush':
        return isNpcOk(pl.robberId);
      case 'draft':
      case 'sect_draft': {
        if (!p.sectId) return false;
        const pSect = findSect(p.sectId);
        if (!pSect || !pSect.alive) return false;
        if (pl.sectId && pl.sectId !== p.sectId) return false;
        if (pl.atkSectId && pl.defSectId && p.sectId !== pl.atkSectId && p.sectId !== pl.defSectId) return false;
        if (pl.enemySectId) {
          const es = findSect(pl.enemySectId);
          if (!es || !es.alive) return false;
        }
        return true;
      }
      case 'desperate_siege': {
        if (!p.sectId) return false;
        const pSect = findSect(p.sectId);
        const a = findSect(pl.atkSectId);
        const d = findSect(pl.defSectId || p.sectId);
        return Boolean(pSect && pSect.alive && a && a.alive && d && d.alive && p.sectId === d.id);
      }
      case 'ai_surrender': {
        const ts = findSect(pl.sectId);
        return Boolean(ts && ts.alive);
      }
      case 'tourney':
      case 'sect_tournament': {
        if (!p.sectId) return false;
        const ts = findSect(p.sectId);
        if (!ts || !ts.alive) return false;
        if (pl.sectId && pl.sectId !== p.sectId) return false;
        if (pl.mode !== 'host' && !isNpcOk(pl.opponentId)) return false;
        return true;
      }
      case 'bounty':
        return isNpcOk(pl.hunterId);
      case 'secret_conflict':
        return !pl.visitorId || isNpcOk(pl.visitorId);
      case 'ultimatum':
      case 'sect_ultimatum': {
        if (!p.sectId) return false;
        const pSect = findSect(p.sectId);
        const ks = findSect(pl.killerSectId || p.sectId);
        const vs = findSect(pl.victimSectId);
        return Boolean(pSect && pSect.alive && ks && ks.alive && vs && vs.alive && ks.id === p.sectId);
      }
      case 'gate_defense': {
        if (!p.sectId) return false;
        const pSect = findSect(p.sectId);
        const os = findSect(pl.ownSectId || p.sectId);
        return Boolean(pSect && pSect.alive && os && os.alive && os.id === p.sectId && isNpcOk(pl.pursuerId));
      }
      case 'proactive_master':
        return isNpcOk(pl.masterId);
      case 'proactive_apprentice':
        return isNpcOk(pl.candidateId);
      case 'npc_visit':
        return isNpcOk(pl.npcId);
      case 'tribulation':
        return true;
      case 'harem_jealousy':
        return isNpcOk(pl.spouseAId) && isNpcOk(pl.spouseBId);
      default:
        return false;
    }
  }

  function migrateSaveState(loadedState) {
    const target = loadedState || ctx.state;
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
      const legacyKey = GE.getPojingKeyForRealm(p.realmIndex || 0);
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
    p.contribCashoutYear = p.contribCashoutYear !== undefined ? p.contribCashoutYear : (target.year || 1);
    p.contribCashedOutThisYear = p.contribCashedOutThisYear || 0;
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
    fn.syncPlayerSpouseFields(p);
    ensureArchivedRelations(p);
    for (const ch of p.children) {
      if (ch && ch.gender !== 'male' && ch.gender !== 'female') {
        const hasHint = ch.name && (GameConfig.FEMALE_CHAR_HINTS || []).some(h => ch.name.includes(h));
        ch.gender = hasHint ? 'female' : (Math.random() < 0.5 ? 'male' : 'female');
      }
    }
    const legacyNeeds5TierUpgrade = (target.version || 0) < 7;
    const needsWarV8Upgrade = (target.version || 0) < 8;
    const remapLegacyItem = (item) => {
      if (!item || typeof item !== 'object') return;
      if (legacyNeeds5TierUpgrade && item.tier === 2) {
        item.tier = 4;
        const g4 = GameConfig.ITEM_GRADES[4] || { name: '仙品', priceRange: [180000, 260000] };
        item.gradeName = g4.name;
        item.price = Math.max(item.price || 0, g4.priceRange[0]);
      } else if (item.tier !== undefined && GameConfig.ITEM_GRADES[item.tier]) {
        item.gradeName = GameConfig.ITEM_GRADES[item.tier].name;
      }
      if (!item.element) item.element = GE.inferItemElement(item);
    };
    remapLegacyItem(p.gongfa);
    remapLegacyItem(p.fabao);
    for (const bItem of (p.bag || [])) remapLegacyItem(bItem);
    fn.enforceBagSoftCap(p);

    target.sectTasks = target.sectTasks || [];
    target.lastTaskRefreshYear = target.lastTaskRefreshYear || 0;
    target.expeditions = Array.isArray(target.expeditions) ? target.expeditions : [];
    target.rogueTasks = Array.isArray(target.rogueTasks) ? target.rogueTasks : [];
    target.lastRogueTaskYear = target.lastRogueTaskYear || 0;
    target.militaryAccess = target.militaryAccess && typeof target.militaryAccess === 'object' ? target.militaryAccess : {};
    target.recentWarReports = Array.isArray(target.recentWarReports) ? target.recentWarReports.slice(0, 30) : [];
    target.recentBattleLogs = Array.isArray(target.recentBattleLogs) ? target.recentBattleLogs.slice(0, 20) : [];
    target.pendingWarReportQueue = Array.isArray(target.pendingWarReportQueue) ? target.pendingWarReportQueue : [];
    if (target.pendingWarReport === undefined) target.pendingWarReport = null;
    if (target.pendingWarReport && target.pendingWarReportQueue.length === 0) {
      target.pendingWarReportQueue.push(target.pendingWarReport);
    }
    target.lastDeathReport = target.lastDeathReport || null;
    if (target.pendingEvent === undefined) target.pendingEvent = null;
    if (!p.alive || (target.pendingEvent && !isPendingEventValid(target, target.pendingEvent))) {
      target.pendingEvent = null;
    }
    if ((!p.alive || !p.sectId) && target.pendingUltimatum) {
      target.pendingUltimatum = null;
    }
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
      if (!s.recruitPolicy) s.recruitPolicy = fn.defaultRecruitPolicy(s.tier || 1);
      GE.ensureSectVault(s);
      for (const vItem of (s.vault.items || [])) remapLegacyItem(vItem);
      s.halls = GE.ensureSectHalls(s.halls);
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
      if (needsWarV8Upgrade || !n.homeAnchor) {
        if (n.sectId) {
          const nSect = (target.sects || []).find(sx => sx.id === n.sectId);
          n.homeAnchor = {
            regionId: n.regionId || (nSect ? nSect.regionId : 'reg_1'),
            tileIndex: n.tileIndex !== undefined ? n.tileIndex : (nSect ? nSect.homeTileIndex : 0)
          };
        } else {
          n.homeAnchor = null;
        }
      }
      if (n.transit === undefined) n.transit = null;
      remapLegacyItem(n.gongfa);
      remapLegacyItem(n.fabao);
    }
    if (legacyNeeds5TierUpgrade) {
      // 5 档升级迁移时重置珍宝阁库存，按各洲阶位重新生成（防止旧版 tier=2 升为仙品流入坊市）
      target.marketStock = [];
      target.marketStockByRegion = {};
    } else {
      for (const mItem of (target.marketStock || [])) {
        remapLegacyItem(mItem);
      }
      if (!target.marketStockByRegion || typeof target.marketStockByRegion !== 'object') {
        target.marketStockByRegion = {};
      }
      for (const rKey of Object.keys(target.marketStockByRegion)) {
        const list = Array.isArray(target.marketStockByRegion[rKey]) ? target.marketStockByRegion[rKey] : [];
        for (const mItem of list) remapLegacyItem(mItem);
      }
    }
    if (typeof fn.ensureMarketStockByRegion === 'function') {
      fn.ensureMarketStockByRegion(target);
    }
    if (legacyNeeds5TierUpgrade || needsWarV8Upgrade) target.version = 8;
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
    if (target === ctx.state) p.peakCombatPower = p.peakCombatPower || GE.calcCombatPower(p);
    return target;
  }

  function loadFromStorage() {
    try {
      const raw = localStorage.getItem(GameConfig.SAVE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.state || !parsed.state.player || !parsed.state.regionConfigs) return false;
      ctx.state = parsed.state; GameUtils.syncIdSeq(parsed.idSeq || 1000);
      ctx.historySnapshots = [];
      const hadPendingBefore = Boolean(ctx.state.pendingEvent);
      migrateSaveState(ctx.state);
      if (hadPendingBefore && !ctx.state.pendingEvent) saveToStorage();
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
    if (!ctx.state) return { ok: false, msg: '无有效对局可保存。' };
    const res = safeSetStorage(`${GameConfig.MANUAL_SAVE_PREFIX}${slotNum}`, makeSavePayload());
    return res.ok ? { ok: true, msg: `已保存至【槽位 ${slotNum}】！` } : res;
  }

  function loadFromSlot(slotNum) {
    try {
      const raw = localStorage.getItem(`${GameConfig.MANUAL_SAVE_PREFIX}${slotNum}`);
      if (!raw) return { ok: false, msg: `槽位 ${slotNum} 为空。` };
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.state || !parsed.state.regionConfigs) return { ok: false, msg: '槽位存档版本不兼容或已损坏。' };
      ctx.state = parsed.state; GameUtils.syncIdSeq(parsed.idSeq || 1000);
      ctx.historySnapshots = [];
      const hadPendingBefore = Boolean(ctx.state.pendingEvent);
      migrateSaveState(ctx.state);
      if (hadPendingBefore && !ctx.state.pendingEvent) saveToStorage();
      rebuildSpatialIndex(); saveToStorage();
      return { ok: true, msg: `已读取槽位 ${slotNum}（${ctx.state.player.name} · 天元 ${ctx.state.year} 年）！` };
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

  function exportSaveJson() { return ctx.state ? JSON.stringify(makeSavePayload(), null, 2) : ''; }

  function importSaveJson(jsonText) {
    try {
      const parsed = JSON.parse(jsonText);
      const loadedState = parsed.state || parsed;
      if (!loadedState || !loadedState.player || !loadedState.regionConfigs || !loadedState.sects) {
        return { ok: false, msg: '存档格式校验失败或为旧版静态地图存档。' };
      }
      ctx.state = loadedState; GameUtils.syncIdSeq(parsed.idSeq || 1000);
      ctx.historySnapshots = [];
      const hadPendingBefore = Boolean(ctx.state.pendingEvent);
      migrateSaveState(ctx.state);
      if (hadPendingBefore && !ctx.state.pendingEvent) saveToStorage();
      rebuildSpatialIndex(); saveToStorage();
      return { ok: true, msg: `成功导入存档（天元 ${ctx.state.year} 年 · ${ctx.state.player.name}）！` };
    } catch (err) { return { ok: false, msg: `JSON 解析失败：${err.message}` }; }
  }

  function getState() { return ctx.state; }


  Object.assign(GE, { rewindYears, getAvailableRewindCount, rebuildSpatialIndex, getNpcsAtLocation, rollRegionConfigs, getRegionConfigs, getRegionConfig, getRegionTiles, getTile, getNeighborIndices, getManhattanDistance, getTravelYears, isSameLocation, createSpiritRoot, setPendingEvent, getPendingEvent, clearPendingEvent, pushWarReport, popNextPendingWarReport, addLog, getEntityDisplayName, getPlayerArchivedRelations, cleanupDeadEntityRefs, getAllSpouseIds, isSpouseOf, isKinOrMentorBetween, getNpcById, leavePlayerExpedition, travelPlayer, getCrossRegionCost, teleportPlayer, pruneForStorage, getNpcMemorial, findNpcMemorialByName, findSectByName, saveToStorage, getLastStorageError, getHallOfFame, inscribeHallOfFame, migrateSaveState, loadFromStorage, getAutoSaveMeta, saveToSlot, loadFromSlot, deleteSlot, getSaveSlotsMeta, exportSaveJson, importSaveJson, getState });
  Object.assign(fn, { recordHistorySnapshot, recordDeathReport, spatialKey, buildManhattanPath, getRandomRogueLocation, addBiography, addChronicle, registerKnownName, ensureArchivedRelations, applyKarmaOnKill, syncCompanionsToPlayer, safeSetStorage, makeSavePayload, isPendingEventValid });
  return GE;
})();
