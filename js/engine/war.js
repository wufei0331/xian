/**
 * =========================================================================
 * 格子化军团远征与两阶段宗门攻城战 (js/engine/war.js)
 * =========================================================================
 */
(function (GE) {
  const ctx = GE._ctx;
  const fn = GE._fn;

  function getExpeditionsAt(regionId, tileIndex) {
    if (!ctx.state || !Array.isArray(ctx.state.expeditions)) return [];
    return ctx.state.expeditions.filter(e => e.regionId === regionId && e.currentTile === tileIndex);
  }

  function getIdleSectLeaders(sectId) {
    const busyIds = new Set();
    for (const e of (ctx.state.expeditions || [])) {
      if (e.leaderId) busyIds.add(e.leaderId);
      for (const mId of (e.memberIds || [])) busyIds.add(mId);
    }
    return ctx.state.npcs.filter(n =>
      n.sectId === sectId && !n.isSecludedAncestor && !n.transit && n.status !== '秘境中' && n.status !== '闭关中' &&
      (n.injuredYears || 0) === 0 && !busyIds.has(n.id) && (n.role === '太上长老' || n.role === '长老' || n.role === '核心客卿' || n.role === '弟子')
    ).sort((a, b) => GE.calcCombatPower(b) - GE.calcCombatPower(a));
  }

  function getExpeditionMedianRealm(exp) {
    if (!exp) return 0;
    const realms = [];
    if (exp.hasPlayer && ctx.state.player && ctx.state.player.alive) realms.push(ctx.state.player.realmIndex || 0);
    if (exp.leaderId) {
      const ld = GE.getNpcById(exp.leaderId);
      if (ld) realms.push(ld.realmIndex || 0);
    }
    for (const mId of (exp.memberIds || [])) {
      const m = GE.getNpcById(mId);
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

  function buildRosterSnapshot(entities) {
    return (entities || []).filter(Boolean).map(e => ({
      id: e.isPlayer ? 'player' : e.id,
      name: e.name,
      role: e.role || '修士',
      realmIndex: e.realmIndex || 0,
      realmText: GameUtils.formatRealm(e.realmIndex || 0, e.subStage || 0),
      power: Math.round(GE.calcCombatPower(e))
    }));
  }

  function isExpeditionDetectedByEnemy(exp, defSectId) {
    if (!exp || !defSectId || exp.mission !== 'attack' || exp.sectId === defSectId) return false;
    const tTile = GE.getTile(exp.regionId, exp.targetTile);
    const targetingDef = exp.targetSectId === defSectId || (tTile && tTile.owner === defSectId);
    if (!targetingDef) return false;
    if (exp.currentTile === exp.targetTile || Boolean(exp.siege)) return true;
    const curTile = GE.getTile(exp.regionId, exp.currentTile);
    if (curTile && curTile.owner === defSectId) return true;
    return GE.getNeighborIndices(exp.currentTile).some(nb => {
      const nt = GE.getTile(exp.regionId, nb);
      return Boolean(nt && nt.owner === defSectId);
    });
  }

  function declareWarOnDetection(atkSectId, defSectId) {
    if (!atkSectId || !defSectId || atkSectId === defSectId) return false;
    const atkSect = GE.getSect(atkSectId);
    const defSect = GE.getSect(defSectId);
    if (!atkSect || !atkSect.alive || !defSect || !defSect.alive) return false;
    if (GE.isVassalOrSuzerain(atkSectId, defSectId) || GE.getSectRelation(atkSectId, defSectId) === '同盟') return false;
    const prevRel = GE.getSectRelation(atkSectId, defSectId);
    if (prevRel === '血仇') return false;
    if (ctx.state.player && ctx.state.player.sectId === atkSectId && ctx.state.player.role === '掌门' && defSect.style !== 'sinister') {
      ctx.state.player.morality = GameUtils.clamp((ctx.state.player.morality || 0) - 15, -100, 100);
      for (const rs of ctx.state.sects) {
        if (rs.alive && rs.regionId === defSect.regionId && rs.style === 'righteous' && rs.id !== atkSectId) {
          rs.affinity = GameUtils.clamp((rs.affinity || 0) - 25, -100, 100);
        }
      }
    }
    GE.setSectRelation(atkSectId, defSectId, '血仇');
    GE.addLog(ctx.state.year, 'sect', `【接敌交兵】${atkSect.name}大军已抵${defSect.name}边疆，两宗正式宣战结为【血仇】！`);
    return true;
  }

  function areExpeditionsHostile(expA, expB) {
    if (!expA || !expB || expA.sectId === expB.sectId) return false;
    if (expA.mission === 'retreat' || expB.mission === 'retreat') return false;
    if (GE.isVassalOrSuzerain(expA.sectId, expB.sectId) || GE.getSectRelation(expA.sectId, expB.sectId) === '同盟') return false;
    if (GE.getSectRelation(expA.sectId, expB.sectId) === '血仇') return true;
    const tA = GE.getTile(expA.regionId, expA.targetTile);
    const tB = GE.getTile(expB.regionId, expB.targetTile);
    const aTargetsB = expA.mission === 'attack' && (expA.targetSectId === expB.sectId || (tA && tA.owner === expB.sectId));
    const bTargetsA = expB.mission === 'attack' && (expB.targetSectId === expA.sectId || (tB && tB.owner === expA.sectId));
    return Boolean(aTargetsB || bTargetsA);
  }

  function getSiegeDurationYears(tile, defSect) {
    if (!tile) return 1;
    const arrLv = tile.type === 'sect'
      ? ((defSect && defSect.arrayShattered) ? 0 : ((defSect && defSect.arrayLevel) || 1))
      : (tile.arrayLevel || 0);
    if (tile.type === 'wild' && arrLv <= 0) return 1;
    if (tile.type === 'sect' && ((defSect && defSect.tier === 3) || arrLv >= 5)) return 3;
    if (arrLv >= 5) return 3;
    return 2;
  }

  function findNearestOwnedRetreatTile(sectId, regionId, fromTile) {
    const owned = GE.getSectOwnedTiles(sectId).filter(o => o.regionId === regionId);
    if (owned.length === 0) return null;
    const sect = GE.getSect(sectId);
    const scoreTile = (o) => {
      const p = findWarPath(sectId, regionId, fromTile, o.tileIndex);
      const dist = p ? p.length : (GE.getManhattanDistance(fromTile, o.tileIndex) + 50);
      const isBorder = GE.getNeighborIndices(o.tileIndex).some(nb => {
        const nt = GE.getTile(regionId, nb);
        return !nt || nt.owner !== sectId;
      });
      const nonHomePrefer = (sect && sect.homeTileIndex === o.tileIndex && owned.length > 1) ? 0.4 : 0;
      const borderPrefer = isBorder ? 0 : 0.2;
      return dist + nonHomePrefer + borderPrefer;
    };
    const sorted = [...owned].sort((a, b) => scoreTile(a) - scoreTile(b));
    return sorted[0].tileIndex;
  }

  function withdrawForeignExpedition(exp, sect, reasonLabel = '跨洲撤军', baseInjYears = 0) {
    if (!exp) return null;
    exp.siege = null;
    const targetReg = sect ? sect.regionId : exp.regionId;
    const targetTile = sect ? sect.homeTileIndex : 0;
    const regCfg = GE.getRegionConfig(targetReg);
    const regTier = regCfg ? (regCfg.regionTier || 1) : 1;
    const unitTp = (GameConfig.TELEPORT_COST_BY_TIER && GameConfig.TELEPORT_COST_BY_TIER[regTier]) || 3000;
    const ids = [exp.leaderId, ...(exp.memberIds || [])].filter(Boolean);
    const npcs = ids.map(id => GE.getNpcById(id)).filter(Boolean);
    const ticketTotal = npcs.reduce((sum, _, idx) => sum + Math.round(unitTp * 0.8 * (idx < 3 ? 1.0 : 1.2)), 0);
    const canPayTicket = Boolean(sect && sect.alive && (sect.treasury || 0) >= ticketTotal);
    if (canPayTicket && ticketTotal > 0) sect.treasury -= ticketTotal;
    const finalInj = canPayTicket ? baseInjYears : Math.max(baseInjYears, 3);
    const transitYears = GameUtils.randInt(2, 3);
    for (const m of npcs) {
      if (finalInj > 0) fn.applyInjury(m, finalInj);
      m.transit = {
        targetRegionId: targetReg,
        targetTileIndex: targetTile,
        yearsLeft: transitYears,
        isRecall: true
      };
      m.status = '跨洲调防中';
    }
    if (exp.hasPlayer && ctx.state.player) {
      const p = ctx.state.player;
      p.expeditionId = null;
      p.regionId = targetReg;
      p.tileIndex = targetTile;
      if (finalInj > 0 || !canPayTicket) fn.applyInjury(p, Math.max(baseInjYears, 3));
      fn.syncCompanionsToPlayer();
      GE.addLog(ctx.state.year, 'player', `【${reasonLabel}】${p.name}随跨洲军团仓促撤回${sect ? `【${sect.name}】山门` : '大后方'}（挂重伤 ${Math.max(baseInjYears, 3)} 年）。`);
    }
    ctx.state.expeditions = (ctx.state.expeditions || []).filter(e => e.id !== exp.id);
    GE.rebuildSpatialIndex();
    return { type: 'cross_recall', regionId: targetReg, tileIndex: targetTile, paidTicket: canPayTicket, ticketTotal, transitYears };
  }

  function anchorSurvivorsToTile(exp, regionId, tileIndex) {
    if (!exp) return;
    exp.siege = null;
    const ids = [exp.leaderId, ...(exp.memberIds || [])].filter(Boolean);
    for (const id of ids) {
      const m = GE.getNpcById(id);
      if (m && m.status !== '秘境中') {
        m.regionId = regionId;
        m.tileIndex = tileIndex;
        m.homeAnchor = { regionId, tileIndex };
      }
    }
    if (exp.hasPlayer && ctx.state.player && ctx.state.player.expeditionId === exp.id) {
      ctx.state.player.regionId = regionId;
      ctx.state.player.tileIndex = tileIndex;
      ctx.state.player.expeditionId = null;
      fn.syncCompanionsToPlayer();
    }
    ctx.state.expeditions = (ctx.state.expeditions || []).filter(e => e.id !== exp.id);
    GE.rebuildSpatialIndex();
  }

  function retreatExpeditionToNearestBorder(exp, injYears = 2) {
    if (!exp) return null;
    exp.siege = null;
    const sect = GE.getSect(exp.sectId);
    const retreatTile = sect && sect.alive ? findNearestOwnedRetreatTile(sect.id, exp.regionId, exp.currentTile) : null;
    if (retreatTile === null) {
      if (sect && sect.alive && exp.regionId !== sect.regionId) {
        return withdrawForeignExpedition(exp, sect, '异洲孤军败退', injYears);
      }
      const fallbackReg = sect ? sect.regionId : exp.regionId;
      const fallbackTile = sect ? sect.homeTileIndex : exp.currentTile;
      const ids = [exp.leaderId, ...(exp.memberIds || [])].filter(Boolean);
      for (const id of ids) {
        const m = GE.getNpcById(id);
        if (m && m.status !== '秘境中') {
          m.regionId = fallbackReg;
          m.tileIndex = fallbackTile;
          m.homeAnchor = { regionId: fallbackReg, tileIndex: fallbackTile };
          if (injYears > 0) fn.applyInjury(m, injYears);
        }
      }
      if (exp.hasPlayer && ctx.state.player) {
        ctx.state.player.regionId = fallbackReg;
        ctx.state.player.tileIndex = fallbackTile;
        ctx.state.player.expeditionId = null;
        if (injYears > 0) fn.applyInjury(ctx.state.player, injYears);
        fn.syncCompanionsToPlayer();
      }
      ctx.state.expeditions = (ctx.state.expeditions || []).filter(e => e.id !== exp.id);
      GE.rebuildSpatialIndex();
      return { type: 'home', regionId: fallbackReg, tileIndex: fallbackTile, tileName: (GE.getTile(fallbackReg, fallbackTile) || {}).name || '山门' };
    }

    const ids = [exp.leaderId, ...(exp.memberIds || [])].filter(Boolean);
    for (const id of ids) {
      const m = GE.getNpcById(id);
      if (m && m.status !== '秘境中') {
        m.regionId = exp.regionId;
        m.tileIndex = retreatTile;
        m.homeAnchor = { regionId: exp.regionId, tileIndex: retreatTile };
        if (injYears > 0) fn.applyInjury(m, injYears);
      }
    }
    if (exp.hasPlayer && ctx.state.player && ctx.state.player.alive) {
      const p = ctx.state.player;
      p.regionId = exp.regionId;
      p.tileIndex = retreatTile;
      p.expeditionId = null;
      if (injYears > 0) fn.applyInjury(p, injYears);
      fn.syncCompanionsToPlayer();
      const rtObj = GE.getTile(exp.regionId, retreatTile);
      GE.addLog(ctx.state.year, 'player', `【败退边境】${p.name}随军溃退至己方边境【${rtObj ? rtObj.name : '防线'}】休整（重伤 ${injYears} 年）。`);
    }
    ctx.state.expeditions = (ctx.state.expeditions || []).filter(e => e.id !== exp.id);
    GE.rebuildSpatialIndex();
    const tObj = GE.getTile(exp.regionId, retreatTile);
    return { type: 'border', regionId: exp.regionId, tileIndex: retreatTile, tileName: tObj ? tObj.name : '边境防线' };
  }

  function disbandExpeditionsBetween(sectAId, sectBId) {
    if (!ctx.state || !Array.isArray(ctx.state.expeditions) || !sectAId || !sectBId) return 0;
    const toRemove = ctx.state.expeditions.filter(e =>
      (e.sectId === sectAId && (e.targetSectId === sectBId || (GE.getTile(e.regionId, e.targetTile) && GE.getTile(e.regionId, e.targetTile).owner === sectBId))) ||
      (e.sectId === sectBId && (e.targetSectId === sectAId || (GE.getTile(e.regionId, e.targetTile) && GE.getTile(e.regionId, e.targetTile).owner === sectAId)))
    );
    for (const exp of toRemove) {
      retreatExpeditionToNearestBorder(exp, 0);
    }
    if (toRemove.length > 0) GE.rebuildSpatialIndex();
    return toRemove.length;
  }

  function getExpeditionPower(exp) {
    if (!exp) return 0;
    let sum = 0;
    if (exp.hasPlayer && ctx.state.player && ctx.state.player.alive) sum += GE.calcCombatPower(ctx.state.player);
    if (exp.leaderId) {
      const ld = GE.getNpcById(exp.leaderId);
      if (ld) sum += GE.calcCombatPower(ld);
    }
    for (const mId of (exp.memberIds || [])) {
      const m = GE.getNpcById(mId);
      if (m) sum += GE.calcCombatPower(m);
    }
    return sum;
  }

  function disbandExpedition(exp) {
    if (!exp) return;
    retreatExpeditionToNearestBorder(exp, 0);
  }

  function syncExpeditionPositions(exp) {
    if (!exp) return;
    const ids = [exp.leaderId, ...(exp.memberIds || [])].filter(Boolean);
    for (const id of ids) {
      const m = GE.getNpcById(id);
      if (m && m.status !== '秘境中') {
        m.regionId = exp.regionId;
        m.tileIndex = exp.currentTile;
      }
    }
    if (exp.hasPlayer && ctx.state.player && ctx.state.player.alive) {
      ctx.state.player.regionId = exp.regionId;
      ctx.state.player.tileIndex = exp.currentTile;
      ctx.state.player.expeditionId = exp.id;
      fn.syncCompanionsToPlayer();
    }
  }

  function canUnitPassTile(movingSectId, regionId, tileIndex, targetTileIndex) {
    const tile = GE.getTile(regionId, tileIndex);
    if (!tile) return false;
    if (tileIndex === targetTileIndex) return true;
    if (!tile.owner || tile.fixedNeutral) return true;
    if (tile.owner === movingSectId) return true;
    if (GE.isVassalOrSuzerain(movingSectId, tile.owner)) return true;
    if (GE.getSectRelation(movingSectId, tile.owner) === '同盟') return true;
    if (GE.getMilitaryAccessExpiry(movingSectId, tile.owner) >= ctx.state.year) return true;
    return false;
  }

  function findWarPath(movingSectId, regionId, startTile, targetTile) {
    if (startTile === targetTile) return [];
    const queue = [[startTile]];
    const visited = new Set([startTile]);
    while (queue.length > 0) {
      const path = queue.shift();
      const cur = path[path.length - 1];
      for (const nb of GE.getNeighborIndices(cur)) {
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
    const owned = GE.getSectOwnedTiles(movingSectId).filter(o => o.regionId === regionId);
    if (owned.length === 0) return [];
    const queue = owned.map(o => o.tileIndex);
    const visited = new Set(queue);
    const blockers = new Set();
    while (queue.length > 0) {
      const cur = queue.shift();
      for (const nb of GE.getNeighborIndices(cur)) {
        if (nb === targetTile || visited.has(nb)) continue;
        const tile = GE.getTile(regionId, nb);
        if (!tile) continue;
        if (!canUnitPassTile(movingSectId, regionId, nb, targetTile)) {
          if (tile.owner && tile.owner !== movingSectId) {
            const bs = GE.getSect(tile.owner);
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
    const owned = GE.getSectOwnedTiles(movingSectId).filter(o => o.regionId === regionId);
    let best = null;
    for (const o of owned) {
      const path = findWarPath(movingSectId, regionId, o.tileIndex, targetTile);
      if (path && (!best || path.length < best.path.length)) {
        best = { startTile: o.tileIndex, path };
      }
    }
    return best;
  }

  function getExpeditionPoolForDispatch(sectId, regionId) {
    const sect = GE.getSect(sectId);
    const targetRegCfg = GE.getRegionConfig(regionId);
    if (!sect || !targetRegCfg) return { localPool: [], remotePool: [], hasBridgehead: true, isCrossRegion: false, targetRegTier: 1, unitTpCost: 3000 };
    const isCrossRegion = sect.regionId !== regionId;
    const hasBridgehead = !isCrossRegion || GE.getSectOwnedTiles(sectId).some(o => o.regionId === regionId);
    const targetRegTier = targetRegCfg.regionTier || 1;
    const unitTpCost = (GameConfig.TELEPORT_COST_BY_TIER && GameConfig.TELEPORT_COST_BY_TIER[targetRegTier]) || 3000;
    const idleAll = getIdleSectLeaders(sectId);
    const localPool = [];
    const remotePool = [];
    for (const m of idleAll) {
      const item = {
        npc: m,
        id: m.id,
        name: m.name,
        role: m.role,
        realmIndex: m.realmIndex || 0,
        realmText: GameUtils.formatRealm(m.realmIndex || 0, m.subStage || 0),
        power: Math.round(GE.calcCombatPower(m)),
        regionId: m.regionId,
        tileIndex: m.tileIndex,
        canCross: (m.realmIndex || 0) >= 2,
        willInjureOnCross: (m.realmIndex || 0) === 2,
        blockReason: (m.realmIndex || 0) <= 1 ? '炼气/筑基禁跨洲' : ''
      };
      if (m.regionId === regionId) localPool.push(item);
      else remotePool.push(item);
    }
    return { localPool, remotePool, hasBridgehead, isCrossRegion, targetRegTier, unitTpCost };
  }

  function getExpeditionCostBreakdown(sectId, regionId, mission = 'attack', options = {}) {
    const sect = GE.getSect(sectId);
    const targetRegCfg = GE.getRegionConfig(regionId);
    if (!sect || !targetRegCfg) return { baseWarCost: 0, crossTpCost: 0, warCost: 0, unitTpCost: 3000, crossCount: 0, localCount: 0, isCrossRegion: false, hasBridgehead: true, invalidCrossNames: [] };
    const isCrossRegion = sect.regionId !== regionId;
    const hasBridgehead = !isCrossRegion || GE.getSectOwnedTiles(sectId).some(o => o.regionId === regionId);
    const targetRegTier = targetRegCfg.regionTier || 1;
    const unitTpCost = (GameConfig.TELEPORT_COST_BY_TIER && GameConfig.TELEPORT_COST_BY_TIER[targetRegTier]) || 3000;
    const baseWarCost = mission === 'attack' ? 250 * (sect.tier === 3 ? 20 : (sect.tier === 2 ? 5 : 1)) : 0;

    let selectedMembers = [];
    if (options && Array.isArray(options.selectedNpcIds)) {
      selectedMembers = options.selectedNpcIds.map(id => GE.getNpcById(id)).filter(m => m && m.sectId === sectId);
    } else {
      const pool = getExpeditionPoolForDispatch(sectId, regionId);
      if (pool.localPool.length > 0) {
        selectedMembers = pool.localPool.slice(0, 6).map(x => x.npc);
      } else {
        const remoteEligible = pool.remotePool.filter(x => x.canCross);
        selectedMembers = remoteEligible.length > 0 ? [remoteEligible[0].npc] : (pool.remotePool[0] ? [pool.remotePool[0].npc] : []);
      }
    }

    const crossMembers = selectedMembers.filter(m => m.regionId !== regionId);
    const pObj = ctx.state && ctx.state.player;
    const playerNeedsTp = Boolean(options && options.includePlayer && pObj && pObj.alive && pObj.regionId !== regionId);
    const crossCount = crossMembers.length + (playerNeedsTp ? 1 : 0);
    const localCount = selectedMembers.length - crossMembers.length + (options && options.includePlayer && pObj && pObj.regionId === regionId ? 1 : 0);
    let crossTpCost = 0;
    for (let i = 0; i < crossCount; i++) {
      crossTpCost += Math.round(unitTpCost * (i < 3 ? 1.0 : 1.2));
    }
    const invalidCrossNames = crossMembers.filter(m => (m.realmIndex || 0) <= 1).map(m => m.name);
    if (playerNeedsTp && (pObj.realmIndex || 0) <= 1) invalidCrossNames.push(pObj.name);
    const warCost = baseWarCost + crossTpCost;
    return { baseWarCost, crossTpCost, warCost, unitTpCost, crossCount, localCount, isCrossRegion, hasBridgehead, invalidCrossNames };
  }

  function evaluateWarPlan(sectId, regionId, targetTileIndex, mission = 'attack') {
    const mySect = GE.getSect(sectId);
    const tTile = GE.getTile(regionId, targetTileIndex);
    if (!mySect || !mySect.alive || !tTile) return null;
    const defSect = tTile.owner ? GE.getSect(tTile.owner) : null;

    const members = GE.getSectMembers(sectId, false).filter(m => !m.isSecludedAncestor && m.status !== '秘境中' && m.status !== '闭关中');
    const advisors = members.filter(m => m.role === '太上长老' || m.role === '长老').sort((a, b) => b.realmIndex - a.realmIndex || GE.calcCombatPower(b) - GE.calcCombatPower(a));
    const advisor = advisors[0] || members.sort((a, b) => GE.calcCombatPower(b) - GE.calcCombatPower(a))[0] || ctx.state.player;
    const idleLeaders = getIdleSectLeaders(sectId);
    const recLeader = idleLeaders[0] || null;

    const isCrossRegion = mySect.regionId !== regionId;
    const hasBridgehead = !isCrossRegion || GE.getSectOwnedTiles(sectId).some(o => o.regionId === regionId);
    let route = null;
    if (mission === 'defend') {
      const homePath = !isCrossRegion ? findWarPath(sectId, regionId, mySect.homeTileIndex, targetTileIndex) : null;
      route = homePath ? { startTile: mySect.homeTileIndex, path: homePath } : findClosestReachableLaunchTile(sectId, regionId, targetTileIndex);
    } else if (hasBridgehead) {
      route = findClosestReachableLaunchTile(sectId, regionId, targetTileIndex);
    } else {
      const rCfg = GE.getRegionConfig(regionId);
      const tpIdx = rCfg ? rCfg.teleportIdx : 0;
      const path = findWarPath(sectId, regionId, tpIdx, targetTileIndex);
      route = path ? { startTile: tpIdx, path } : null;
    }
    const blockers = route ? [] : (hasBridgehead ? getBlockingSectsForTarget(sectId, regionId, targetTileIndex) : []);
    const medRealm = recLeader ? recLeader.realmIndex : (ctx.state.player ? ctx.state.player.realmIndex : 0);
    const stepsPerYear = getMarchStepsPerYearByRealm(medRealm);
    const etaYears = route ? Math.max(1, Math.ceil(route.path.length / Math.max(0.25, stepsPerYear))) : null;

    const costInfo = getExpeditionCostBreakdown(sectId, regionId, mission);
    const crossTpCost = costInfo.crossTpCost;

    const myFighters = GE.getSectMembers(sectId, true).filter(m => !m.isSecludedAncestor && m.status !== '秘境中' && m.status !== '闭关中');
    const rawMyPow = idleLeaders.slice(0, 6).reduce((s, m) => s + GE.calcCombatPower(m), 0) || GE.getSectConventionalPower(sectId);
    const crossMult = !hasBridgehead ? 0.65 : (isCrossRegion ? 0.85 : 1.0);
    const myPow = mission === 'attack' ? Math.round(rawMyPow * crossMult) : rawMyPow;
    const warCost = costInfo.warCost;
    const myMaxRealm = myFighters.reduce((mx, m) => Math.max(mx, m.realmIndex), 0);
    const startTileObj = route ? GE.getTile(regionId, route.startTile) : null;
    const startTileName = startTileObj
      ? (isCrossRegion && !hasBridgehead ? `${startTileObj.name}（跨洲传送大阵）` : startTileObj.name)
      : '无可达前线';
    const targetTileName = tTile.name;

    if (mission === 'defend') {
      const enemyExps = (ctx.state.expeditions || []).filter(e =>
        e.regionId === regionId && e.mission === 'attack' && e.sectId !== sectId && e.targetTile === targetTileIndex
      );
      const incomingThreats = enemyExps.filter(e => {
        const eSect = GE.getSect(e.sectId);
        return isExpeditionDetectedByEnemy(e, sectId) || Boolean(eSect && eSect.intelUnlocked);
      });
      const estDefPow = incomingThreats.reduce((sum, e) => sum + getExpeditionPower(e), 0);
      const risks = incomingThreats.length > 0
        ? [`已侦知 ${incomingThreats.length} 支敌军逼近/围攻【${targetTileName}】，军团战力约 ${GameUtils.formatNumber(estDefPow)}`]
        : ['边境斥候暂未侦知敌军抵近（敌人进入相邻 1 格或未购天机情报前不可见），可预先遣军协防警戒'];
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
    const hasCrossLeader = (recLeader && recLeader.realmIndex >= 4) || (ctx.state.player && ctx.state.player.sectId === sectId && ctx.state.player.realmIndex >= 4) || costInfo.localCount > 0;
    const crossBlockedByTierOrLeader = isCrossRegion && costInfo.crossCount > 0 && (mySect.tier < 2 || !hasCrossLeader);

    if (defSect && defSect.alive) {
      if (crossBlockedByTierOrLeader) {
        risks.push(`跨洲天堑封锁：跨洲增援需宗门 ≥ 2 级且挂帅主将达【化神期】以上！`);
      } else if (costInfo.crossCount > 0) {
        risks.push(`跨洲增援（${costInfo.crossCount} 人跨洲 · ${costInfo.localCount} 人本地）：跨洲机票 ${GameUtils.formatNumber(crossTpCost)} 灵石 + 开拔军费 ${GameUtils.formatNumber(costInfo.baseWarCost)}，异洲行军扣 120×境界倍率/人/年！`);
      }
      const localPhy = getLocalPhysicalDefenseBreakdown(regionId, targetTileIndex, defSect.id);
      const rawDefPow = localPhy.totalPower;
      if (!intelUnlocked) {
        const hash = ((ctx.state.year * 17 + defSect.id.length * 31) % 51) - 25;
        estDefPow = Math.round(rawDefPow * (1 + hash / 100));
        fogWarning = '未购天机情报，目标守军局部战力估算存在 ±25% 误差。';
      } else {
        estDefPow = rawDefPow;
      }
      const defMaxRealm = localPhy.defenders.reduce((mx, m) => Math.max(mx, m.realmIndex), 0);
      if (defMaxRealm - myMaxRealm >= 2) risks.push(`敌方该防区存在高出 2 阶以上的【${GameConfig.REALMS[defMaxRealm].name}期】镇压级大能！`);
      if (defSect.tier === 3 && GE.getSectOwnedTiles(defSect.id).length <= 1) risks.push('此乃顶级圣地祖庭死地，恐惊动【太上老祖】破关而出！');
      const arrMult = GE.getTileArrayMultiplier(tTile, defSect);
      if (arrMult > 1.0) risks.push(`目标享有法阵守御 ×${arrMult.toFixed(2)} 加持`);
      if (localPhy.arrivedAllies.length > 0) {
        risks.push(`敌宗防线已驻扎同盟/附庸协防军【${localPhy.arrivedAllies.join('、')}】`);
      }
    }

    let rating = '势均力敌';
    if (!route || crossBlockedByTierOrLeader) rating = crossBlockedByTierOrLeader ? '跨洲门槛不足' : '道路受阻';
    else if (defSect && (GE.isVassalOrSuzerain(mySect.id, defSect.id) || GE.getSectRelation(mySect.id, defSect.id) === '同盟')) rating = '同盟禁攻';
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

  function launchExpedition({ sectId, targetSectId = null, regionId, targetTile, mission = 'attack', leaderId = null, withPlayer = false, isAnnihilation = false, selectedNpcIds = null }) {
    if (!ctx.state) return { ok: false, msg: '世界尚未初始化。' };
    if (!Array.isArray(ctx.state.expeditions)) ctx.state.expeditions = [];
    const sect = GE.getSect(sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '出征宗门不存在。' };

    const activeForSect = ctx.state.expeditions.filter(e => e.sectId === sectId && e.mission !== 'retreat' && e.mission !== 'transfer');
    if (mission !== 'retreat' && mission !== 'transfer' && activeForSect.length >= 2) return { ok: false, msg: `${sect.name}在外军团已达上限（2支）。` };
    if (mission !== 'retreat' && mission !== 'transfer' && activeForSect.some(e => e.regionId === regionId && e.targetTile === targetTile && e.mission === mission)) {
      return { ok: false, msg: '已有军团正在前往该地块。' };
    }

    const isCrossRegion = sect.regionId !== regionId;
    const hasBridgehead = !isCrossRegion || GE.getSectOwnedTiles(sectId).some(o => o.regionId === regionId);
    const idlePool = getIdleSectLeaders(sectId);
    const pObj = ctx.state.player;

    let selectedNpcs = [];
    if (Array.isArray(selectedNpcIds)) {
      const idSet = new Set(selectedNpcIds);
      for (const nId of idSet) {
        const m = idlePool.find(x => x.id === nId);
        if (!m) return { ok: false, msg: '所选人员已出征、跨洲调防中或处于闭关/重伤状态！' };
        if (m.regionId !== regionId && (m.realmIndex || 0) <= 1) {
          return { ok: false, msg: `【${m.name}】仅${GameConfig.REALMS[m.realmIndex || 0].name}期，禁止参与跨洲传送！` };
        }
        selectedNpcs.push(m);
      }
      if (selectedNpcs.length === 0 && !withPlayer) return { ok: false, msg: '请至少勾选 1 名参战修士或由主角随军出征！' };
    } else {
      let pickedLeader = leaderId ? idlePool.find(n => n.id === leaderId) : null;
      const localIdle = idlePool.filter(n => n.regionId === regionId);
      const crossIdle = idlePool.filter(n => n.regionId !== regionId && (n.realmIndex || 0) >= 2);
      if (!pickedLeader) pickedLeader = localIdle[0] || crossIdle[0] || null;
      if (!pickedLeader && !withPlayer) return { ok: false, msg: '宗门暂无清醒空闲且满足跨洲门槛的得力主将！' };
      if (pickedLeader && pickedLeader.regionId !== regionId && (pickedLeader.realmIndex || 0) <= 1) {
        return { ok: false, msg: `主将【${pickedLeader.name}】境界低于结丹期，无法跨洲传送！` };
      }
      if (pickedLeader) selectedNpcs.push(pickedLeader);
      let candMembers = (localIdle.length > 0 ? localIdle : crossIdle).filter(n => !pickedLeader || n.id !== pickedLeader.id);
      if (mission === 'defend') {
        const activeTotalPow = GE.getSectConventionalPower(sectId);
        let runningPow = pickedLeader ? GE.calcCombatPower(pickedLeader) : 0;
        const filtered = [];
        for (const m of candMembers) {
          if (filtered.length >= 5) break;
          const mp = GE.calcCombatPower(m);
          if (runningPow + mp <= activeTotalPow * 0.50 || filtered.length === 0) {
            filtered.push(m); runningPow += mp;
          }
        }
        candMembers = filtered;
      } else {
        candMembers = candMembers.slice(0, 5);
      }
      selectedNpcs.push(...candMembers);
    }

    const crossNpcs = selectedNpcs.filter(m => m.regionId !== regionId);
    const playerCross = Boolean(withPlayer && pObj && pObj.alive && pObj.regionId !== regionId);
    if (playerCross && (pObj.realmIndex || 0) <= 1) {
      return { ok: false, msg: '炼气/筑基弟子无法经由军阵跨洲增援！' };
    }
    const needCrossGate = crossNpcs.length > 0 || playerCross;
    const maxCrossRealm = Math.max(
      playerCross ? (pObj.realmIndex || 0) : -1,
      crossNpcs.reduce((mx, m) => Math.max(mx, m.realmIndex || 0), -1),
      selectedNpcs.reduce((mx, m) => Math.max(mx, m.realmIndex || 0), -1)
    );
    if (needCrossGate && (sect.tier < 2 || maxCrossRealm < 4)) {
      return { ok: false, msg: '跨洲调兵增援须宗门阶位 ≥ 2 级且军中至少有【化神期】统帅！' };
    }

    let route = null;
    if (hasBridgehead) {
      route = findClosestReachableLaunchTile(sectId, regionId, targetTile);
    } else if (mission === 'attack') {
      const rCfg = GE.getRegionConfig(regionId);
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

    const costInfo = getExpeditionCostBreakdown(sectId, regionId, mission, {
      selectedNpcIds: selectedNpcs.map(m => m.id),
      includePlayer: Boolean(withPlayer)
    });
    if (costInfo.invalidCrossNames && costInfo.invalidCrossNames.length > 0) {
      return { ok: false, msg: `炼气/筑基弟子禁止跨洲参战（${costInfo.invalidCrossNames.join('、')}）！` };
    }
    const warCost = costInfo.warCost;
    if (warCost > 0 && sect.treasury < warCost) {
      return { ok: false, msg: `宗门底蕴不足 ${GameUtils.formatNumber(warCost)} 灵石（开拔费 ${GameUtils.formatNumber(costInfo.baseWarCost)} + 跨洲机票 ${GameUtils.formatNumber(costInfo.crossTpCost)}）！` };
    }
    if (warCost > 0) sect.treasury -= warCost;

    selectedNpcs.sort((a, b) => GE.calcCombatPower(b) - GE.calcCombatPower(a));
    const pickedLeader = selectedNpcs[0] || null;
    const memberIds = selectedNpcs.slice(1).map(n => n.id);
    for (const cm of crossNpcs) {
      if ((cm.realmIndex || 0) === 2) fn.applyInjury(cm, 2);
    }
    if (playerCross && (pObj.realmIndex || 0) === 2) fn.applyInjury(pObj, 2);

    // 推迟宣战血仇：发兵瞬间不立刻转血仇，待接敌警报/围城/野战交锋再正式宣战！
    const exp = {
      id: GameUtils.nextId('exp'),
      sectId: sect.id,
      targetSectId: targetSectId || null,
      regionId,
      originRegionId: (isCrossRegion && !hasBridgehead) ? regionId : sect.regionId,
      originTile: route.startTile,
      leaderId: pickedLeader ? pickedLeader.id : null,
      memberIds,
      currentTile: route.startTile,
      targetTile,
      mission,
      moveProgress: 0,
      siege: null,
      hasPlayer: Boolean(withPlayer),
      isAnnihilation: Boolean(isAnnihilation || (targetSectId && sect.annihilationWarWith === targetSectId)),
      createdYear: ctx.state.year
    };
    ctx.state.expeditions.push(exp);
    syncExpeditionPositions(exp);
    const tTile = GE.getTile(regionId, targetTile);
    const startTileObj = GE.getTile(regionId, route.startTile);
    const rName = GE.getRegionConfig(regionId).name;
    const leadName = exp.hasPlayer && !exp.leaderId ? pObj.name : (pickedLeader ? pickedLeader.name : pObj.name);
    const totalCount = selectedNpcs.length + (withPlayer ? 1 : 0);
    if (needCrossGate) {
      const crossNote = hasBridgehead ? `其中 ${costInfo.crossCount} 人耗资 ${GameUtils.formatNumber(costInfo.crossTpCost)} 跨洲空降桥头堡【${startTileObj ? startTileObj.name : ''}】汇合` : `耗资 ${GameUtils.formatNumber(costInfo.crossTpCost)} 催动跨洲传送大阵空降【${startTileObj ? startTileObj.name : ''}】`;
      GE.addLog(ctx.state.year, 'sect', `【跨洲点将】${sect.name}由「${leadName}」统帅 ${totalCount} 人（${crossNote}），直指${rName}·【${tTile.name}】！`);
      return { ok: true, expedition: exp, msg: `${sect.name}军团（${crossNote}）已发兵前往${rName}·【${tTile.name}】！` };
    }
    GE.addLog(ctx.state.year, 'sect', `【${mission === 'defend' ? '调兵协防' : (mission === 'transfer' ? '驻军调防' : '点将出征')}】${sect.name}由「${leadName}」统帅 ${totalCount} 人自【${startTileObj ? startTileObj.name : ''}】开赴【${tTile.name}】！`);
    return { ok: true, expedition: exp, msg: `${sect.name}军团自前线【${startTileObj ? startTileObj.name : ''}】发兵，正沿合法路线行军前往【${tTile.name}】！` };
  }

  function applyExpeditionCasualties(exp, killCount) {
    const fallen = [];
    if (!exp || killCount <= 0) return fallen;
    for (let i = 0; i < killCount; i++) {
      if (exp.memberIds.length > 0) {
        const victimId = exp.memberIds.pop();
        const v = GE.getNpcById(victimId);
        if (v) {
          fallen.push(`${v.name}(${v.role})`);
          GE.cleanupDeadEntityRefs(v.id);
          ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== v.id);
        }
      } else if (exp.leaderId) {
        const ld = GE.getNpcById(exp.leaderId);
        if (ld) {
          fallen.push(`${ld.name}(主将)`);
          GE.cleanupDeadEntityRefs(ld.id);
          ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== ld.id);
        }
        exp.leaderId = null;
      }
    }
    if (!exp.leaderId && exp.memberIds.length > 0) {
      exp.memberIds.sort((a, b) => GE.calcCombatPower(GE.getNpcById(b) || { realmIndex: 0, subStage: 0, physique: 1 }) - GE.calcCombatPower(GE.getNpcById(a) || { realmIndex: 0, subStage: 0, physique: 1 }));
      exp.leaderId = exp.memberIds.shift();
    }
    return fallen;
  }

  function collectExpeditionMembers(exp) {
    const list = [];
    if (!exp) return list;
    if (exp.hasPlayer && ctx.state.player && ctx.state.player.alive) list.push(ctx.state.player);
    if (exp.leaderId) { const ld = GE.getNpcById(exp.leaderId); if (ld) list.push(ld); }
    for (const mId of (exp.memberIds || [])) { const m = GE.getNpcById(mId); if (m) list.push(m); }
    return list;
  }

  function resolveLegionFieldClash(expA, expB) {
    const sectA = GE.getSect(expA.sectId);
    const sectB = GE.getSect(expB.sectId);
    if (sectA && sectB) declareWarOnDetection(sectA.id, sectB.id);
    const rosterA = buildRosterSnapshot(collectExpeditionMembers(expA));
    const rosterB = buildRosterSnapshot(collectExpeditionMembers(expB));
    const baseA = getExpeditionPower(expA);
    const baseB = getExpeditionPower(expB);
    const rollA = GameUtils.randFloat(0.85, 1.15);
    const rollB = GameUtils.randFloat(0.85, 1.15);
    const powA = Math.round(baseA * rollA);
    const powB = Math.round(baseB * rollB);
    const aWins = powA >= powB;
    const winner = aWins ? expA : expB;
    const loser = aWins ? expB : expA;
    const wSect = aWins ? sectA : sectB;
    const lSect = aWins ? sectB : sectA;
    const wasSiegeRelief = Boolean((loser.siege && winner.mission === 'defend') || (winner.siege && loser.mission === 'defend'));

    const fallenL = applyExpeditionCasualties(loser, GameUtils.randInt(1, 2));
    const fallenW = Math.random() < 0.35 ? applyExpeditionCasualties(winner, 1) : [];
    const tileObj = GE.getTile(expA.regionId, expA.currentTile);
    const tileName = tileObj ? tileObj.name : '前线';
    const rName = (GE.getRegionConfig(expA.regionId) || {}).name || '九州';
    const retreatRes = retreatExpeditionToNearestBorder(loser, 2);
    const retreatText = retreatRes ? retreatRes.tileName : '边境防线';
    const clashTag = wasSiegeRelief ? '城下解围野战' : '野战遭遇战';
    GE.addLog(ctx.state.year, 'sect', `【${clashTag}】${wSect ? wSect.name : ''}军团与${lSect ? lSect.name : ''}军团于【${tileName}】交锋！${wSect ? wSect.name : ''}击溃敌军（败方阵亡：${fallenL.join('、') || '无'}；败方溃退至【${retreatText}】）。`);

    let playerContrib = 0;
    if (expA.hasPlayer || expB.hasPlayer) {
      fn.addCombatInsight(10);
      if (winner.hasPlayer && ctx.state.player.sectId) {
        const wSectForC = GE.getSect(ctx.state.player.sectId);
        const fScale = wSectForC ? (wSectForC.tier === 1 ? 0.25 : (wSectForC.tier === 2 ? 0.6 : 1.0)) : 0.25;
        playerContrib = Math.max(5, Math.round(60 * fScale));
        ctx.state.player.sectContribution = (ctx.state.player.sectContribution || 0) + playerContrib;
        GE.addLog(ctx.state.year, 'player', `【野战军功】${ctx.state.player.name}随军大败${lSect ? lSect.name : '敌军'}，获宗门战功 +${playerContrib} 贡献！`);
      }
    }

    const repA = rosterA[0];
    const repB = rosterB[0];
    const warReport = {
      id: GameUtils.nextId('wr'),
      reportType: 'field_clash',
      year: ctx.state.year,
      atkSectId: expA.sectId,
      defSectId: expB.sectId,
      header: {
        atkName: sectA ? sectA.name : '军团A',
        defName: sectB ? sectB.name : '军团B',
        regionName: rName,
        tileName,
        atkWins: aWins,
        reportTypeLabel: clashTag,
        outcomeLabel: `${wSect ? wSect.name : '胜方'}在${clashTag}击溃${lSect ? lSect.name : '敌军'}`
      },
      phase1: {
        atkRep: repA ? `${repA.name}(${repA.realmText})` : '偏将',
        defRep: repB ? `${repB.name}(${repB.realmText})` : '偏将',
        atkRoster: rosterA,
        defRoster: rosterB,
        isSuppression: false,
        ancestorWoke: false,
        arrayBurnTriggered: false,
        note: `${clashTag}：双方野外军团正面对撞，无领地大阵掩护。`
      },
      phase2: {
        atkBase: Math.round(baseA), defBase: Math.round(baseB),
        allyNames: [], allyAssist: 0, defArrayMult: 1.0,
        atkRoll: Number(rollA.toFixed(2)), defRoll: Number(rollB.toFixed(2)),
        atkFinal: powA, defFinal: powB, vanguardBonus: 0, legionDefBoost: 0
      },
      phase3: {
        atkDead: aWins ? fallenW : fallenL,
        defDead: aWins ? fallenL : fallenW,
        injured: [`${lSect ? lSect.name : '败方'}幸存士卒(溃退重伤2年)`],
        plunder: 0,
        playerContrib
      },
      phase4: {
        postActionText: `${wSect ? wSect.name : '胜方'}重整军阵${winner.siege ? '继续合围攻城' : '保持推进'}；${lSect ? lSect.name : '败方'}余部退至己方【${retreatText}】重整防线（挂重伤 2 年）。`
      },
      reasonSummary: `${wSect ? wSect.name : '胜方'}野战终盘 ${GameUtils.formatNumber(aWins ? powA : powB)} 压倒 ${GameUtils.formatNumber(aWins ? powB : powA)}，${wasSiegeRelief ? '一举解围击退攻城敌军' : '截断敌军行军路线'}。`
    };
    GE.pushWarReport(warReport);
    return winner;
  }

  function stepExpeditionsForYear(options = {}) {
    if (!ctx.state || !Array.isArray(ctx.state.expeditions) || ctx.state.expeditions.length === 0) return null;
    const isAliveExp = (exp) => Boolean(exp && (ctx.state.expeditions || []).some(e => e.id === exp.id));
    const syncMembersClean = (exp) => {
      exp.memberIds = (exp.memberIds || []).filter(id => Boolean(GE.getNpcById(id)));
      if (exp.leaderId && !GE.getNpcById(exp.leaderId)) {
        exp.leaderId = exp.memberIds.length > 0 ? exp.memberIds.shift() : null;
      }
      return Boolean(exp.leaderId || exp.memberIds.length > 0 || exp.hasPlayer);
    };

    // 预清理：无效势力或已停战/结盟军团安全撤回并清 siege
    for (const exp of [...ctx.state.expeditions]) {
      const sect = GE.getSect(exp.sectId);
      if (!sect || !sect.alive || !syncMembersClean(exp)) {
        exp.siege = null;
        disbandExpedition(exp);
        continue;
      }
      if (exp.mission === 'attack') {
        const tTile = GE.getTile(exp.regionId, exp.targetTile);
        const curOwner = tTile && tTile.owner ? GE.getSect(tTile.owner) : null;
        const tgtSect = curOwner || (exp.targetSectId ? GE.getSect(exp.targetSectId) : null);
        if (!tgtSect || !tgtSect.alive || tgtSect.id === sect.id || GE.isVassalOrSuzerain(sect.id, tgtSect.id) || GE.getSectRelation(sect.id, tgtSect.id) === '同盟') {
          exp.siege = null;
          GE.addLog(ctx.state.year, 'sect', `【停战班师】${sect.name}与目标势力已化干戈或结盟，前线军团撤回边境。`);
          retreatExpeditionToNearestBorder(exp, 0);
        }
      }
    }

    // 阶段 1：全图统一扣战时军饷 + 同步行军 + 踩格/对穿锁死 + 滞后接敌警报与宣战
    const prevTileMap = {};
    for (const exp of ctx.state.expeditions) prevTileMap[exp.id] = exp.currentTile;

    for (const exp of [...ctx.state.expeditions]) {
      if (!isAliveExp(exp)) continue;
      const sect = GE.getSect(exp.sectId);
      if (!sect || !sect.alive) continue;

      if (exp.regionId !== sect.regionId && exp.mission !== 'retreat') {
        const members = collectExpeditionMembers(exp);
        const supplyCost = members.reduce((s, m) => {
          const pm = (GameConfig.REALMS[m.realmIndex || 0] && GameConfig.REALMS[m.realmIndex || 0].priceMult) || 1;
          return s + Math.round(120 * pm);
        }, 0);
        if ((sect.treasury || 0) < supplyCost) {
          GE.addLog(ctx.state.year, 'sect', `【断粮溃退】${sect.name}滞留异洲军团因国库枯竭（需军饷 ${GameUtils.formatNumber(supplyCost)}/年）被迫撤回本土！`);
          withdrawForeignExpedition(exp, sect, '断粮撤军', 0);
          continue;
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
            exp.siege = null;
            if (exp.mission === 'retreat' || exp.mission === 'transfer') {
              retreatExpeditionToNearestBorder(exp, 0);
            } else {
              GE.addLog(ctx.state.year, 'sect', `【路径阻断回师】${sect.name}军团途遭封锁，退回最近己方边境。`);
              retreatExpeditionToNearestBorder(exp, 0);
            }
            continue;
          }
          const stepCount = Math.min(path.length, steps);
          for (let st = 0; st < stepCount; st++) {
            const oldTile = exp.currentTile;
            const nextTile = path[st];
            exp.currentTile = nextTile;
            syncExpeditionPositions(exp);
            const enemySame = ctx.state.expeditions.find(other =>
              other.id !== exp.id && isAliveExp(other) && other.regionId === exp.regionId &&
              other.currentTile === nextTile && areExpeditionsHostile(exp, other)
            );
            if (enemySame) {
              exp.moveProgress = 0;
              break;
            }
            const enemyCrossed = ctx.state.expeditions.find(other =>
              other.id !== exp.id && isAliveExp(other) && other.regionId === exp.regionId &&
              prevTileMap[other.id] === nextTile && other.currentTile === oldTile && areExpeditionsHostile(exp, other)
            );
            if (enemyCrossed) {
              // 严禁两军对穿擦肩而过：强制锁死在交汇格待阶段 2 交锋
              enemyCrossed.currentTile = nextTile;
              enemyCrossed.moveProgress = 0;
              syncExpeditionPositions(enemyCrossed);
              exp.moveProgress = 0;
              break;
            }
          }
        }
      }

      if (exp.mission === 'retreat' && exp.currentTile === exp.targetTile) {
        anchorSurvivorsToTile(exp, exp.regionId, exp.targetTile);
        continue;
      }
      if (exp.mission === 'transfer' && exp.currentTile === exp.targetTile) {
        anchorSurvivorsToTile(exp, exp.regionId, exp.targetTile);
        continue;
      }
      if (exp.mission === 'attack') {
        const tTile = GE.getTile(exp.regionId, exp.targetTile);
        const defSectId = (tTile && tTile.owner) || exp.targetSectId;
        if (defSectId && isExpeditionDetectedByEnemy(exp, defSectId)) {
          declareWarOnDetection(exp.sectId, defSectId);
        }
      }
    }

    // 阶段 2：同回合全图即时野战统一结算（消除数组先后手漏洞）
    let resolvedAnyClash = true;
    while (resolvedAnyClash) {
      resolvedAnyClash = false;
      for (const expA of [...ctx.state.expeditions]) {
        if (!isAliveExp(expA)) continue;
        const expB = ctx.state.expeditions.find(o =>
          o.id !== expA.id && isAliveExp(o) && o.regionId === expA.regionId &&
          o.currentTile === expA.currentTile && areExpeditionsHostile(expA, o)
        );
        if (expB) {
          resolveLegionFieldClash(expA, expB);
          resolvedAnyClash = true;
          break;
        }
      }
    }

    // 阶段 3：围城建阵与读条推进（本回合刚抵城者只建围不破城，留出 1 回合解围窗）
    for (const exp of [...ctx.state.expeditions]) {
      if (!isAliveExp(exp)) continue;
      if (exp.mission === 'defend') {
        if (exp.currentTile === exp.targetTile) {
          const underAttack = ctx.state.expeditions.some(o =>
            o.id !== exp.id && isAliveExp(o) && o.mission === 'attack' &&
            o.regionId === exp.regionId && o.targetTile === exp.targetTile
          );
          if (!underAttack && ctx.state.year - exp.createdYear >= 2) {
            anchorSurvivorsToTile(exp, exp.regionId, exp.targetTile);
          }
        }
        continue;
      }
      if (exp.mission !== 'attack' || exp.currentTile !== exp.targetTile) continue;
      const tileObj = GE.getTile(exp.regionId, exp.targetTile);
      const defSect = tileObj && tileObj.owner ? GE.getSect(tileObj.owner) : (exp.targetSectId ? GE.getSect(exp.targetSectId) : null);
      const sect = GE.getSect(exp.sectId);
      if (!defSect || !defSect.alive || !sect || defSect.id === sect.id || GE.isVassalOrSuzerain(sect.id, defSect.id) || GE.getSectRelation(sect.id, defSect.id) === '同盟') {
        exp.siege = null;
        retreatExpeditionToNearestBorder(exp, 0);
        continue;
      }
      if (!exp.siege) {
        const dur = getSiegeDurationYears(tileObj, defSect);
        exp.siege = {
          regionId: exp.regionId,
          targetTile: exp.targetTile,
          totalYears: dur,
          yearsLeft: dur,
          startedYear: ctx.state.year
        };
        exp._justStartedSiege = true;
        declareWarOnDetection(sect.id, defSect.id);
        const rName = (GE.getRegionConfig(exp.regionId) || {}).name || '九州';
        GE.addLog(ctx.state.year, 'sect', `【兵临城下·合围破阵】${sect.name}军团抵达${rName}·【${tileObj ? tileObj.name : '目标地'}】展开合围，破阵尚需 <b>${dur} 年</b>（守方可遣援解围）！`);
      } else {
        exp.siege.yearsLeft = Math.max(0, (exp.siege.yearsLeft || 1) - 1);
      }
    }

    // 阶段 4：围城读条归零总攻破城（胜者就地留守，败者退守边境）
    const blockedSiegeKeys = new Set();
    let pendingDesperateSiege = null;
    for (const exp of [...ctx.state.expeditions]) {
      if (!isAliveExp(exp)) continue;
      if (exp._justStartedSiege) {
        delete exp._justStartedSiege;
        continue;
      }
      if (exp.mission !== 'attack' || exp.currentTile !== exp.targetTile || !exp.siege || exp.siege.yearsLeft > 0) continue;

      const sect = GE.getSect(exp.sectId);
      const tile = GE.getTile(exp.regionId, exp.targetTile);
      const defSect = tile && tile.owner ? GE.getSect(tile.owner) : (exp.targetSectId ? GE.getSect(exp.targetSectId) : null);
      if (!sect || !sect.alive || !defSect || !defSect.alive || defSect.id === sect.id) {
        exp.siege = null;
        retreatExpeditionToNearestBorder(exp, 0);
        continue;
      }

      const legionAtkPower = getExpeditionPower(exp);
      const wasEnemyHome = exp.regionId === defSect.regionId && exp.targetTile === defSect.homeTileIndex;
      const localPhy = getLocalPhysicalDefenseBreakdown(exp.regionId, exp.targetTile, defSect.id);
      const isPlayerDefLeader = Boolean(ctx.state.player.alive && ctx.state.player.sectId === defSect.id && ctx.state.player.role === '掌门');
      const isLastDefTile = GE.getSectOwnedTiles(defSect.id).length <= 1;
      const siegeTileKey = `${exp.regionId}:${exp.targetTile}`;

      if (blockedSiegeKeys.has(siegeTileKey)) continue;

      if (isPlayerDefLeader && !exp.playerSurrenderOffered && !options.skipSeclusionChecks && !defSect.suzerainId && !sect.suzerainId &&
          (legionAtkPower >= localPhy.totalPower * 1.80 || isLastDefTile)) {
        exp.playerSurrenderOffered = true;
        blockedSiegeKeys.add(siegeTileKey);
        if (!pendingDesperateSiege) {
          pendingDesperateSiege = {
            expId: exp.id, atkSectId: sect.id, defSectId: defSect.id,
            regionId: exp.regionId, targetTile: exp.targetTile,
            atkPow: legionAtkPower, defPow: localPhy.totalPower, isLastTile: isLastDefTile
          };
        }
        continue;
      }

      const res = executeSectWar(sect, defSect, exp.regionId, exp.targetTile, exp.hasPlayer ? 0.15 : 0, legionAtkPower, 0, exp);
      exp.siege = null;
      if (exp.hasPlayer && ctx.state.player.alive) fn.addCombatInsight(10);
      if (res.win) {
        if (exp.hasPlayer && ctx.state.player.sectId === sect.id) {
          const ruinedOrHome = !defSect.alive || wasEnemyHome;
          const wScale = sect.tier === 1 ? 0.25 : (sect.tier === 2 ? 0.6 : 1.0);
          const warContrib = Math.max(5, Math.round((ruinedOrHome ? 300 : 120) * wScale));
          ctx.state.player.sectContribution = (ctx.state.player.sectContribution || 0) + warContrib;
          if (res.warReport && res.warReport.phase3) res.warReport.phase3.playerContrib = warContrib;
          if (ruinedOrHome && ctx.state.player.role === '掌门') {
            sect.affinity = GameUtils.clamp((sect.affinity || 0) + 12, -100, 100);
          }
          GE.addLog(ctx.state.year, 'player', `【攻城战功】${ctx.state.player.name}随军${ruinedOrHome ? '攻破敌宗山门' : '夺取敌宗领地'}，获战功贡献 +${warContrib}！`);
        }
        anchorSurvivorsToTile(exp, exp.regionId, exp.targetTile);
      } else {
        applyExpeditionCasualties(exp, 1);
        const retInfo = retreatExpeditionToNearestBorder(exp, 2);
        if (res.warReport && res.warReport.phase4 && retInfo) {
          res.warReport.phase4.postActionText = `${sect.name}攻城受挫，幸存士卒溃退至【${retInfo.tileName}】（挂重伤 2 年）；${defSect.name}成功守住防线。`;
        }
      }
    }
    return pendingDesperateSiege ? { desperateSiegeEvent: pendingDesperateSiege } : null;
  }

  function resolvePlayerDesperateSiege(ev, surrender) {
    if (!ev || !ctx.state.player.alive) return { ok: false, msg: '状态异常。' };
    const atkSect = GE.getSect(ev.atkSectId || (ev.atkSect && ev.atkSect.id));
    const defSect = GE.getSect(ev.defSectId || (ev.defSect && ev.defSect.id));
    if (!atkSect || !atkSect.alive || !defSect || !defSect.alive) return { ok: false, msg: '战局已过。' };
    let surrenderFailedMsg = '';
    if (surrender) {
      const subRes = GE.offerVassalSubmission(atkSect.id, 'stones');
      if (subRes.ok) {
        return { ok: true, surrendered: true, title: '忍辱称臣 · 退兵保宗', msg: subRes.msg };
      }
      surrenderFailedMsg = subRes.msg || '未能满足称臣条件（灭门血仇下须赔付至少 30% 底蕴），被迫死战！';
    }
    const exp = (ctx.state.expeditions || []).find(e => e.id === ev.expId);
    const legionAtkPower = exp ? getExpeditionPower(exp) : ev.atkPow;
    const res = executeSectWar(atkSect, defSect, ev.regionId, ev.targetTile, exp && exp.hasPlayer ? 0.15 : 0, legionAtkPower, 0, exp || null);
    if (exp) {
      exp.siege = null;
      if (res.win) anchorSurvivorsToTile(exp, ev.regionId, ev.targetTile);
      else {
        applyExpeditionCasualties(exp, 1);
        retreatExpeditionToNearestBorder(exp, 2);
      }
    }
    if (surrenderFailedMsg && res) res.surrenderFailedMsg = surrenderFailedMsg;
    GE.saveToStorage();
    return { ok: true, surrendered: false, surrenderFailedMsg, warRes: res };
  }

  function recallExpedition(expId) {
    const p = ctx.state && ctx.state.player;
    const exp = (ctx.state.expeditions || []).find(e => e.id === expId);
    if (!exp) return { ok: false, msg: '该军团已解散或不在编。' };
    const sect = GE.getSect(exp.sectId);
    if (!p || !p.alive || p.sectId !== exp.sectId || (p.role !== '掌门' && p.role !== '长老' && p.role !== '太上长老')) {
      return { ok: false, msg: '仅本宗高层可下令撤军！' };
    }
    exp.siege = null;
    const retTile = sect ? findNearestOwnedRetreatTile(sect.id, exp.regionId, exp.currentTile) : null;
    if (retTile === null) {
      const wRes = withdrawForeignExpedition(exp, sect, '跨洲召回', 0);
      GE.saveToStorage();
      return { ok: true, msg: `异洲无己方领地，已消耗 ${GameUtils.formatNumber(wRes ? wRes.ticketTotal : 0)} 灵石或强行撤回【${sect ? sect.name : '山门'}】（NPC 预计 ${wRes ? wRes.transitYears : 2} 年落地）。` };
    }
    const retreatTarget = (sect && sect.regionId === exp.regionId) ? sect.homeTileIndex : retTile;
    exp.mission = 'retreat';
    exp.targetTile = retreatTarget;
    if (exp.currentTile === retreatTarget) {
      anchorSurvivorsToTile(exp, exp.regionId, retreatTarget);
      GE.saveToStorage();
      return { ok: true, msg: '军团已在己方驻地，已解甲归防并锚定守御！' };
    }
    GE.addLog(ctx.state.year, 'sect', `【鸣金收兵】${sect ? sect.name : ''}下令前线军团取消攻势，正按脚程撤往【${(GE.getTile(exp.regionId, retreatTarget) || {}).name || '安全区'}】。`);
    GE.saveToStorage();
    return { ok: true, msg: `已下令撤军！军团解除围城并正按脚程撤往【${(GE.getTile(exp.regionId, retreatTarget) || {}).name || '边境/山门'}】。` };
  }

  function dispatchGarrisonTransfer(npcIds, targetRegionId, targetTileIndex) {
    const p = ctx.state && ctx.state.player;
    if (!p || !p.alive || !p.sectId || (p.role !== '掌门' && p.role !== '长老' && p.role !== '太上长老')) {
      return { ok: false, msg: '仅宗门掌门、长老或太上长老可调度驻军移防！' };
    }
    const sect = GE.getSect(p.sectId);
    const tile = GE.getTile(targetRegionId, targetTileIndex);
    if (!sect || !sect.alive || !tile || tile.owner !== sect.id) {
      return { ok: false, msg: '仅可向本宗已占领的领地调防！' };
    }
    const ids = Array.isArray(npcIds) ? npcIds.filter(Boolean) : [];
    if (ids.length === 0) return { ok: false, msg: '请至少选择 1 名本宗空闲修士进行调防！' };

    const idlePool = getIdleSectLeaders(sect.id);
    const picked = [];
    for (const id of ids) {
      const m = idlePool.find(n => n.id === id);
      if (!m) return { ok: false, msg: '所选修士正忙于出征、闭关、重伤或跨洲调防中！' };
      picked.push(m);
    }

    const crossNpcs = picked.filter(m => m.regionId !== targetRegionId);
    const localNpcs = picked.filter(m => m.regionId === targetRegionId);
    if (crossNpcs.some(m => (m.realmIndex || 0) <= 1)) {
      return { ok: false, msg: '炼气/筑基弟子禁止跨洲调防！' };
    }
    const isRecallHome = targetRegionId === sect.regionId && targetTileIndex === sect.homeTileIndex;
    const regCfg = GE.getRegionConfig(targetRegionId);
    const regTier = regCfg ? (regCfg.regionTier || 1) : 1;
    const unitTp = (GameConfig.TELEPORT_COST_BY_TIER && GameConfig.TELEPORT_COST_BY_TIER[regTier]) || 3000;
    let tpCost = 0;
    for (let i = 0; i < crossNpcs.length; i++) {
      const mult = isRecallHome ? 0.8 : 1.0;
      tpCost += Math.round(unitTp * mult * (i < 3 ? 1.0 : 1.2));
    }
    if (tpCost > 0 && sect.treasury < tpCost) {
      return { ok: false, msg: `跨洲调防传送费需 ${GameUtils.formatNumber(tpCost)} 灵石，宗门底蕴不足！` };
    }
    if (tpCost > 0) sect.treasury -= tpCost;

    if (crossNpcs.length > 0) {
      const dur = GameUtils.randInt(2, 3);
      for (const m of crossNpcs) {
        m.transit = {
          targetRegionId,
          targetTileIndex,
          yearsLeft: dur,
          isRecall: isRecallHome
        };
        m.status = '跨洲调防中';
      }
    }
    if (localNpcs.length > 0) {
      const lead = localNpcs[0];
      const path = findWarPath(sect.id, targetRegionId, lead.tileIndex, targetTileIndex);
      if (path) {
        const exp = {
          id: GameUtils.nextId('exp'),
          sectId: sect.id,
          targetSectId: null,
          regionId: targetRegionId,
          originRegionId: targetRegionId,
          originTile: lead.tileIndex,
          leaderId: lead.id,
          memberIds: localNpcs.slice(1).map(n => n.id),
          currentTile: lead.tileIndex,
          targetTile: targetTileIndex,
          mission: 'transfer',
          moveProgress: 0,
          siege: null,
          hasPlayer: false,
          isAnnihilation: false,
          createdYear: ctx.state.year
        };
        ctx.state.expeditions.push(exp);
      } else {
        for (const m of localNpcs) {
          m.regionId = targetRegionId;
          m.tileIndex = targetTileIndex;
          m.homeAnchor = { regionId: targetRegionId, tileIndex: targetTileIndex };
        }
      }
    }
    GE.rebuildSpatialIndex();
    GE.addLog(ctx.state.year, 'sect', `【宗门调防】${sect.name}调度 ${picked.length} 名修士前往【${tile.name}】${crossNpcs.length > 0 ? `（其中 ${crossNpcs.length} 人跨洲调防锁 2~3 年，耗资 ${GameUtils.formatNumber(tpCost)} 灵石${isRecallHome ? '·回程8折' : ''}）` : '（同洲按脚程行军移防）'}！`);
    GE.saveToStorage();
    return { ok: true, msg: `调防指令已下达！${crossNpcs.length > 0 ? `${crossNpcs.length} 名跨洲人员进入「跨洲调防中」（预计 2~3 年后落地）。` : ''}${localNpcs.length > 0 ? `${localNpcs.length} 名同洲人员正按脚程移防至【${tile.name}】。` : ''}` };
  }

  function playerDispatchExpedition(regionId, targetTileIndex, leaderNpcId = null, withPlayer = false, mission = 'attack', selectedNpcIds = null) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!p.sectId || (p.role !== '掌门' && p.role !== '长老' && p.role !== '太上长老')) return { ok: false, msg: '仅宗门掌门、长老或太上长老可调兵出征/协防！' };
    const sect = GE.getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '所属宗门已覆灭。' };
    const targetTile = GE.getTile(regionId, targetTileIndex);
    if (!targetTile) return { ok: false, msg: '目标地块不存在。' };

    if (mission === 'defend') {
      if (targetTile.owner !== sect.id) return { ok: false, msg: '仅可协防本宗领地！' };
      const res = launchExpedition({ sectId: sect.id, regionId, targetTile: targetTileIndex, mission: 'defend', leaderId: leaderNpcId, withPlayer, selectedNpcIds });
      GE.saveToStorage();
      return res;
    }

    if (!targetTile.owner || targetTile.owner === sect.id) return { ok: false, msg: '目标并非敌宗领地！' };
    const defSect = GE.getSect(targetTile.owner);
    if (!defSect || !defSect.alive) return { ok: false, msg: '目标宗门已不存在。' };
    if (GE.isVassalOrSuzerain(sect.id, defSect.id) || GE.getSectRelation(sect.id, defSect.id) === '同盟') {
      return { ok: false, msg: `不得直接攻伐同盟或附庸/宗主【${defSect.name}】，须先解除同盟或宣布独立！` };
    }

    if (p.role === '长老' || p.role === '太上长老') {
      const rel = GE.getSectRelation(sect.id, defSect.id);
      if (rel !== '血仇' && sect.aggressiveness < 50 && GE.getSectConventionalPower(sect.id) < GE.getSectConventionalPower(defSect.id)) {
        return { ok: false, msg: '掌门与长老团评估胜算与战意不足，驳回了你的请战奏疏！' };
      }
    }

    const res = launchExpedition({ sectId: sect.id, targetSectId: defSect.id, regionId, targetTile: targetTileIndex, mission: 'attack', leaderId: leaderNpcId, withPlayer, selectedNpcIds });
    GE.saveToStorage();
    return res;
  }

  function resolveSectUltimatum(ev, handOver) {
    if (!ev || !ctx.state.player.alive) return { ok: false, msg: '状态异常。' };
    const killerSect = GE.getSect(ev.killerSectId);
    const victimSect = GE.getSect(ev.victimSectId);
    const killer = ev.killerId ? GE.getNpcById(ev.killerId) : null;
    if (handOver) {
      if (killer && killerSect && killer.sectId === killerSect.id) {
        if (killerSect.saintChildId === killer.id) killerSect.saintChildId = null;
        ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== killer.id);
        killer.sectId = null; killer.role = '散修'; killer.loyalty = 0;
        killer.formerSectTitle = `原${killerSect.name}门人（被宗门交出平息祸端）`;
        const rr = fn.getRandomRogueLocation(killerSect.regionId);
        killer.regionId = rr.regionId; killer.tileIndex = rr.tileIndex;
        ctx.state.rogueNpcs.push(killer);
      }
      if (victimSect) victimSect.affinity = GameUtils.clamp(victimSect.affinity - 20, -100, 100);
      GE.addLog(ctx.state.year, 'sect', `【交人平事】${killerSect ? killerSect.name : ''}掌门${ctx.state.player.name}将闯祸门人「${ev.killerName}」逐出交予${ev.victimSectName}，暂熄兵戈。`);
      GE.saveToStorage();
      return { ok: true, title: '交出凶手 · 息事宁人', msg: `你将「${ev.killerName}」革除宗籍交差，【${ev.victimSectName}】怒火稍熄，未立即兴兵。` };
    } else {
      if (killerSect && victimSect) {
        GE.setSectRelation(killerSect.id, victimSect.id, '血仇');
        if (ev.isLeaderOrAncestor) {
          killerSect.annihilationWarWith = victimSect.id;
          victimSect.annihilationWarWith = killerSect.id;
        }
        if (killerSect.regionId === victimSect.regionId) {
          launchExpedition({ sectId: victimSect.id, targetSectId: killerSect.id, regionId: victimSect.regionId, targetTile: killerSect.homeTileIndex, mission: 'attack', isAnnihilation: ev.isLeaderOrAncestor });
        }
      }
      GE.addLog(ctx.state.year, 'danger', `【护短开战】${killerSect ? killerSect.name : ''}强硬拒绝交人！与${ev.victimSectName}彻底爆发${ev.isLeaderOrAncestor ? '灭门大战' : '血仇战争'}！`);
      GE.saveToStorage();
      return { ok: true, title: '强硬护短 · 战火燃起', msg: `你霸气护短拒交门人，【${ev.victimSectName}】已点起大军杀向本宗领土！` };
    }
  }

  function playerInitiateSectWar(regionId, targetTileIndex, isProposal = false) {
    const p = ctx.state.player;
    return playerDispatchExpedition(regionId, targetTileIndex, null, p.role === '长老' || p.role === '太上长老', 'attack');
  }

  // ================= 两阶段宗门战（顶端斩首 + 军团消耗 + 强制真实战损） =================
  function checkAndFormRegionAlliance(regionId) {
    const regionSects = ctx.state.sects.filter(s => s.alive && s.regionId === regionId);
    let hegemon = null;
    for (const s of regionSects) {
      if (GE.getSectOwnedTiles(s.id).filter(o => o.regionId === regionId).length >= 8) { hegemon = s; break; }
    }
    if (!hegemon) return;
    const weakSects = regionSects.filter(s => s.id !== hegemon.id);
    if (weakSects.length < 2) return;

    let newlyFormed = false;
    for (let i = 0; i < weakSects.length; i++) {
      for (let j = i + 1; j < weakSects.length; j++) {
        if (GE.getSectRelation(weakSects[i].id, weakSects[j].id) === '中立') {
          GE.setSectRelation(weakSects[i].id, weakSects[j].id, '同盟');
          newlyFormed = true;
        }
      }
    }
    if (newlyFormed) {
      const msg = `【弱宗抗敌同盟】${GE.getRegionConfig(regionId).name}霸主「${hegemon.name}」占地达 8 格，其余各宗结成【抗敌同盟】！`;
      GE.addLog(ctx.state.year, 'sect', msg); fn.addChronicle(regionId, msg);
    }
  }

  function applyWarCasualties(winnerSect, loserSect, isSuppression, extraLoserKills = 0) {
    const fallenNames = [];
    let leaderDied = false;
    // 败方阵亡 1~3 名（四象困杀阵守胜额外 +1），胜方阵亡 0~1 名（确保每场大战有真实战损）
    const loserCandidates = ctx.state.npcs.filter(n => n.sectId === loserSect.id && !n.isSecludedAncestor && n.status !== '秘境中');
    const winnerCandidates = ctx.state.npcs.filter(n => n.sectId === winnerSect.id && !n.isSecludedAncestor && n.status !== '秘境中');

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
        if (victimSect && victimSect.saintChildId === victim.id) fn.handleSaintChildKilled(victim, killer, victimSect.id);
        if (killer) fn.applyKarmaOnKill(victim, killer);
        GE.cleanupDeadEntityRefs(victim.id);
        fallenNames.push(`${victim.name}(${victim.role})`);
      }
      return deadList;
    };

    const deadLosers = pickWeightedCasualties(loserCandidates, loserKills, winnerCandidates, loserSect);
    const deadWinners = pickWeightedCasualties(winnerCandidates, winnerKills, loserCandidates, winnerSect);
    const deadIdSet = new Set([...deadLosers.map(d => d.id), ...deadWinners.map(d => d.id)]);

    if (deadIdSet.size > 0) {
      ctx.state.npcs = ctx.state.npcs.filter(n => !deadIdSet.has(n.id));
    }

    const injuredNames = [];
    for (const m of loserCandidates) {
      if (!deadIdSet.has(m.id) && Math.random() < 0.35) {
        fn.applyInjury(m, GameUtils.randInt(2, 4));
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
    const members = ctx.state.npcs.filter(n => n.sectId === sect.id && !n.isSecludedAncestor && n.role !== '掌门' && n.status !== '秘境中');
    const desertedIds = new Set();
    const hallB = GE.getSectHallBonuses(sect);
    const desertProb = Math.max(0.05, 0.45 * (1 - (hallB.xunchaReduce || 0)));
    for (const m of members) {
      if ((m.loyalty || 50) < 30 && Math.random() < desertProb) {
        desertedIds.add(m.id);
        if (enemySect && enemySect.alive && m.morality < 0 && Math.random() < 0.25) {
          m.sectId = enemySect.id; m.role = '弟子'; m.loyalty = 45;
          m.regionId = enemySect.regionId; m.tileIndex = enemySect.homeTileIndex;
          fn.addBiography(m, `灭门大战前夕背叛${sect.name}，临阵倒戈投奔${enemySect.name}！`, true);
          notes.push(`${m.name}临阵倒戈`);
        } else {
          m.sectId = null; m.role = '散修'; m.loyalty = 0;
          m.formerSectTitle = `原${sect.name}叛逃门人`;
          const rr = fn.getRandomRogueLocation(sect.regionId);
          m.regionId = rr.regionId; m.tileIndex = rr.tileIndex;
          ctx.state.rogueNpcs.push(m);
          fn.addBiography(m, `灭门大战前因心生离心而叛逃出${sect.name}，沦为散修。`, true);
          notes.push(`${m.name}叛逃`);
        }
      }
    }
    if (desertedIds.size > 0) {
      ctx.state.npcs = ctx.state.npcs.filter(n => !(n.sectId === null && desertedIds.has(n.id)));
      ctx.state.npcs = ctx.state.npcs.filter(n => !(desertedIds.has(n.id) && n.sectId !== (enemySect ? enemySect.id : null)));
    }
    return notes;
  }

  function getAnnihilationElderBonus(sectId) {
    let bonus = 0;
    for (const m of GE.getSectMembers(sectId, true)) {
      if (!m.isSecludedAncestor && (m.role === '长老' || m.role === '太上长老') && (m.loyalty || 50) >= 80) {
        bonus += Math.round(GE.calcCombatPower(m) * 0.25);
      }
    }
    return bonus;
  }

  function getLocalPhysicalDefenseBreakdown(regionId, targetTileIndex, defSectId) {
    const defSect = GE.getSect(defSectId);
    const tile = GE.getTile(regionId, targetTileIndex);
    const seenIds = new Set();
    const defenders = [];
    let rawDefPow = 0;

    if (!defSect || !defSect.alive) return { defenders, rawDefPow: 0, adjSupportPow: 0, allyAssist: 0, arrivedAllies: [], totalPower: 0, defArrayMult: 1.0 };

    const isLastTile = GE.getSectOwnedTiles(defSectId).length <= 1;
    // ① 目标格物理在场、非闭关/闭死关、非秘境、非跨洲调防中的本宗守军（按 id 去重，彻底取消邻格 50% 虚空支援）
    const onTileNpcs = GE.getNpcsAtLocation(regionId, targetTileIndex);
    for (const n of onTileNpcs) {
      if (!n || seenIds.has(n.id) || n.transit || n.status === '秘境中' || n.status === '闭关中') continue;
      if (n.isSecludedAncestor && !(defSect.tier === 3 && isLastTile)) continue;
      if (n.sectId === defSectId) {
        seenIds.add(n.id);
        defenders.push(n);
        rawDefPow += GE.calcCombatPower(n);
      }
    }

    // ② 已提前抵达目标格的协防军团（含盟友/附庸实派协防军，严格 id 去重杜绝重复计数）
    let allyAssist = 0;
    const arrivedAlliesSet = new Set();
    for (const exp of getExpeditionsAt(regionId, targetTileIndex)) {
      const expSect = GE.getSect(exp.sectId);
      if (!expSect || !expSect.alive) continue;
      const isSelf = exp.sectId === defSectId;
      const isAllyOrVassal = GE.isVassalOrSuzerain(defSectId, exp.sectId) || GE.getSectRelation(defSectId, exp.sectId) === '同盟';
      if (!isSelf && !isAllyOrVassal) continue;
      const eIds = [exp.leaderId, ...(exp.memberIds || [])].filter(Boolean);
      for (const eid of eIds) {
        if (seenIds.has(eid)) continue;
        const m = GE.getNpcById(eid);
        if (m && !m.isSecludedAncestor && !m.transit && m.status !== '秘境中' && m.status !== '闭关中') {
          seenIds.add(eid);
          defenders.push(m);
          const pw = GE.calcCombatPower(m);
          if (isSelf) rawDefPow += pw;
          else {
            allyAssist += pw;
            arrivedAlliesSet.add(expSect.name);
          }
        }
      }
      if (exp.hasPlayer && ctx.state.player && ctx.state.player.alive && !seenIds.has('player') && ctx.state.player.sectId && (isSelf || isAllyOrVassal)) {
        seenIds.add('player');
        const pw = GE.calcCombatPower(ctx.state.player);
        if (isSelf) rawDefPow += pw;
        else { allyAssist += pw; arrivedAlliesSet.add(expSect.name); }
      }
    }

    const adjSupportPow = 0;
    const defArrayMult = GE.getTileArrayMultiplier(tile, defSect);
    const totalPower = Math.round((rawDefPow + allyAssist) * defArrayMult);
    return { defenders, rawDefPow, adjSupportPow, allyAssist, arrivedAllies: Array.from(arrivedAlliesSet), totalPower, defArrayMult };
  }

  function executeSectWar(atkSect, defSect, regionId, targetTileIndex, vanguardBonus = 0, legionAtkOverride = 0, legionDefBoost = 0, atkExp = null) {
    const isAnnihilation = atkSect.annihilationWarWith === defSect.id || defSect.annihilationWarWith === atkSect.id;
    const warCost = legionAtkOverride > 0 ? 0 : 250 * (atkSect.tier === 3 ? 20 : (atkSect.tier === 2 ? 5 : 1));
    if (warCost > 0) atkSect.treasury = Math.max(0, atkSect.treasury - warCost);
    defSect.treasury = Math.max(0, defSect.treasury - Math.round(250 * (atkSect.tier === 3 ? 12 : (atkSect.tier === 2 ? 3 : 1))));
    GE.setSectRelation(atkSect.id, defSect.id, '血仇');

    let desertNotes = [];
    if (isAnnihilation) {
      desertNotes = [
        ...applyAnnihilationDesertion(atkSect, defSect),
        ...applyAnnihilationDesertion(defSect, atkSect)
      ];
      if (desertNotes.length > 0) {
        GE.addLog(ctx.state.year, 'sect', `【灭门离心】两宗死战爆发，低忠诚门人临阵溃散：${desertNotes.join('、')}！`);
      }
    }

    const defOwned = GE.getSectOwnedTiles(defSect.id);
    const isLastTile = defOwned.length <= 1;

    // 局部物理战场：灭门最后 1 格危机时，唤醒太上老祖与闭关修士强行破关护宗
    let ancestorWoke = false;
    if (isLastTile) {
      const defAll = GE.getSectMembers(defSect.id, false);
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
          fn.addChronicle(regionId, `【老祖出关】${defSect.name}危在旦夕，太上老祖「${anc.name}」破关护宗！`);
        }
      }
      GE.rebuildSpatialIndex();
    }

    // 攻方：仅计算物理抵达目标格的军团成员
    let atkFighters = [];
    if (atkExp) {
      if (atkExp.hasPlayer && ctx.state.player && ctx.state.player.alive) atkFighters.push(ctx.state.player);
      if (atkExp.leaderId) { const ld = GE.getNpcById(atkExp.leaderId); if (ld) atkFighters.push(ld); }
      for (const mId of (atkExp.memberIds || [])) { const m = GE.getNpcById(mId); if (m) atkFighters.push(m); }
    } else {
      atkFighters = GE.getSectMembers(atkSect.id, true).filter(m => !m.isSecludedAncestor && m.status !== '秘境中' && m.status !== '闭关中').slice(0, 6);
    }

    const localDef = getLocalPhysicalDefenseBreakdown(regionId, targetTileIndex, defSect.id);
    const defFighters = localDef.defenders;

    const atkSorted = [...atkFighters].sort((a, b) => b.realmIndex - a.realmIndex || GE.calcCombatPower(b) - GE.calcCombatPower(a));
    const defSorted = [...defFighters].sort((a, b) => b.realmIndex - a.realmIndex || GE.calcCombatPower(b) - GE.calcCombatPower(a));
    const atkRosterSnapshot = buildRosterSnapshot(atkSorted);
    const defRosterSnapshot = buildRosterSnapshot(defSorted);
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
        fn.applyInjury(atkTopRep, 5);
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
      const hadBridgehead = !isCrossRegion || GE.getSectOwnedTiles(atkSect.id).some(o => o.regionId === regionId);
      const rawLegionPow = legionAtkOverride > 0
        ? legionAtkOverride
        : atkFighters.reduce((acc, m) => acc + GE.calcCombatPower(m), 0);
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
        fn.applyInjury(m, 2);
      }
    }

    const targetTile = GE.getTile(regionId, targetTileIndex);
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

    const rName = GE.getRegionConfig(regionId).name;
    const tileDisplayName = targetTile ? targetTile.name : '目标地';
    let plunder = 0;
    let outcomeLabel = atkWins ? `攻方【${atkSect.name}】大胜夺取【${tileDisplayName}】` : `守方【${defSect.name}】守御成功击退来敌`;

    if (atkWins) {
      const hadBridgeheadOnWin = atkSect.regionId === regionId || GE.getSectOwnedTiles(atkSect.id).some(o => o.regionId === regionId);
      const lostHome = (regionId === defSect.regionId && targetTileIndex === defSect.homeTileIndex);
      targetTile.owner = atkSect.id;
      if (targetTile.type === 'sect' && targetTile.sectId === defSect.id) {
        targetTile.type = 'vein'; delete targetTile.sectId;
      }
      plunder = Math.min(defSect.treasury, 300 * atkSect.tier);
      defSect.treasury -= plunder; atkSect.treasury += plunder;

      let summary = `【宗门攻伐·大捷】${atkSect.name}夺取${rName}·${targetTile.name}！${phaseNote}${fallenTxt}`;
      GE.addLog(ctx.state.year, 'sect', summary);
      if (!hadBridgeheadOnWin) {
        const bhMsg = `【跨洲桥头堡确立】${atkSect.name}跨洲远征一举攻占${rName}·${targetTile.name}，立稳彼岸根基（后续远征免高额传送阵费与客场折损）！`;
        GE.addLog(ctx.state.year, 'sect', bhMsg);
        fn.addChronicle(regionId, bhMsg);
        if (atkSect.regionId !== regionId) {
          const nativeSects = ctx.state.sects.filter(s => s.alive && s.regionId === regionId && s.id !== atkSect.id);
          for (const ns of nativeSects) {
            if (!GE.isVassalOrSuzerain(atkSect.id, ns.id)) {
              GE.setSectRelation(atkSect.id, ns.id, '血仇');
            }
          }
          for (let i = 0; i < nativeSects.length; i++) {
            for (let j = i + 1; j < nativeSects.length; j++) {
              GE.setSectRelation(nativeSects[i].id, nativeSects[j].id, '同盟');
            }
          }
          if (nativeSects.length >= 1) {
            const pactMsg = `【护洲同盟】${atkSect.name}跨洲攻陷${rName}·${targetTile.name}，震动全洲！本洲诸宗同仇敌忾共结血仇抗敌同盟！`;
            GE.addLog(ctx.state.year, 'sect', pactMsg);
            fn.addChronicle(regionId, pactMsg);
          }
        }
      }

      const remainingTiles = GE.getSectOwnedTiles(defSect.id);
      if (remainingTiles.length === 0) {
        if (!isAnnihilation && !defSect.suzerainId && Math.random() < 0.40) {
          // 最后 1 格战败：40% 概率纳贡臣服保宗
          defSect.suzerainId = atkSect.id;
          targetTile.owner = defSect.id;
          targetTile.type = 'sect';
          targetTile.sectId = defSect.id;
          targetTile.name = defSect.name;
          targetTile.desc = defSect.desc;
          GE.setSectRelation(atkSect.id, defSect.id, '同盟');
          outcomeLabel = `【${defSect.name}】绝境纳贡称臣，成为【${atkSect.name}】附庸`;
          const vasMsg = `【绝境称臣】${defSect.name}最后山门告破之际主动献降纳贡，成为${atkSect.name}附庸国（年贡 25% 净产）保住道统！`;
          GE.addLog(ctx.state.year, 'sect', vasMsg);
          fn.addChronicle(regionId, vasMsg);
          summary += `<br><b>${vasMsg}</b>`;
        } else {
          defSect.alive = false;
          if (atkSect.annihilationWarWith === defSect.id) atkSect.annihilationWarWith = null;
          defSect.annihilationWarWith = null;
          defSect.saintChildId = null;
          const survivors = ctx.state.npcs.filter(n => n.sectId === defSect.id);
          ctx.state.npcs = ctx.state.npcs.filter(n => n.sectId !== defSect.id);
          for (const sNpc of survivors) {
            sNpc.sectId = null; sNpc.role = '散修'; sNpc.loyalty = 0; sNpc.isSecludedAncestor = false;
            fn.applyInjury(sNpc, 3);
            sNpc.formerSectTitle = `原${defSect.name}门人（宗门覆灭）`;
            sNpc.ruinedBySectId = atkSect.id;
            const rr = fn.getRandomRogueLocation(regionId);
            sNpc.regionId = rr.regionId; sNpc.tileIndex = rr.tileIndex;
            fn.addBiography(sNpc, `所在${defSect.name}遭${atkSect.name}攻破覆灭，流落散修界。`, true);
            ctx.state.rogueNpcs.push(sNpc);
          }
          if (ctx.state.player.sectId === defSect.id) {
            ctx.state.player.sectId = null; ctx.state.player.role = '散修'; fn.applyInjury(ctx.state.player, 2);
            fn.addBiography(ctx.state.player, `所属${defSect.name}覆灭，重伤沦为散修。`, true);
          }
          GE.rebuildSpatialIndex();
          outcomeLabel = `【${defSect.name}】失尽领土彻底覆灭`;
          if (atkSect.id === ctx.state.player.sectId && (ctx.state.player.role === '掌门' || ctx.state.player.role === '太上长老')) {
            ctx.state.player.deterrence = GameUtils.clamp((ctx.state.player.deterrence || 0) + 15, 0, 100);
          }
          const ruinMsg = `【宗门覆灭】${defSect.name}失尽领土彻底覆灭，残存 ${survivors.length} 名修士流落【散修名录】！`;
          GE.addLog(ctx.state.year, 'sect', ruinMsg); fn.addChronicle(regionId, ruinMsg);
          summary += `<br><b>${ruinMsg}</b>`;
        }
      } else if (lostHome) {
        const newHome = remainingTiles.find(o => o.tile.type === 'vein' && o.regionId === regionId)
          || remainingTiles.find(o => o.regionId === regionId)
          || remainingTiles[0];
        const oldHomeIdx = defSect.homeTileIndex, oldRegion = defSect.regionId;
        defSect.regionId = newHome.regionId; defSect.homeTileIndex = newHome.tileIndex;
        newHome.tile.type = 'sect'; newHome.tile.sectId = defSect.id; newHome.tile.name = defSect.name; newHome.tile.desc = defSect.desc;
        for (const m of ctx.state.npcs) {
          if (m.sectId === defSect.id && m.status !== '秘境中' && m.regionId === oldRegion && m.tileIndex === oldHomeIdx) {
            m.regionId = newHome.regionId; m.tileIndex = newHome.tileIndex;
          }
        }
        GE.rebuildSpatialIndex();
        const migMsg = `【山门迁徙】${defSect.name}失守旧山门，退守${GE.getRegionConfig(newHome.regionId).name}重立山门！`;
        GE.addLog(ctx.state.year, 'sect', migMsg);
        summary += `<br>${migMsg}`;
      }

      let reasonSummary = '';
      if (isSuppression) reasonSummary = `${atkSect.name}顶尖战力跨至少 2 个大境界形成降维镇压，直接攻克目标。`;
      else reasonSummary = `军团消耗战中攻方终盘战力（${GameUtils.formatNumber(p2Detail.atkFinal)}）压过守方（${GameUtils.formatNumber(p2Detail.defFinal)}）${vanguardBonus > 0 ? '，且有主角随军押阵助力' : ''}，一举夺地！`;

      const warReport = {
        id: GameUtils.nextId('wr'), reportType: 'siege', year: ctx.state.year, atkSectId: atkSect.id, defSectId: defSect.id,
        header: { atkName: atkSect.name, defName: defSect.name, regionName: rName, tileName: tileDisplayName, atkWins: true, reportTypeLabel: '攻城破阵战', outcomeLabel },
        phase1: {
          atkRep: atkTopRep ? `${atkTopRep.name}(${GameConfig.REALMS[atkMaxRealm].name})` : '无',
          defRep: defTopRep ? `${defTopRep.name}(${GameConfig.REALMS[defMaxRealm].name})` : '无',
          atkRoster: atkRosterSnapshot,
          defRoster: defRosterSnapshot,
          isSuppression, ancestorWoke, arrayBurnTriggered, note: isSuppression ? phaseNote : '未触发跨 2 阶镇压，进入第二阶段军团对抗'
        },
        phase2: p2Detail,
        phase3: { atkDead: deadWinnerNames, defDead: deadLoserNames, injured: injuredNames, plunder, playerContrib: 0 },
        phase4: { postActionText: `${atkSect.name}攻克【${tileDisplayName}】，幸存士卒就地更新驻防锚点转为守军驻扎该地。` },
        reasonSummary
      };
      GE.pushWarReport(warReport);
      return { win: true, summary, warReport };
    } else {
      const summary = `【宗门攻伐·受挫】${atkSect.name}强攻${defSect.name}·${tileDisplayName}被击退！${phaseNote}${fallenTxt}`;
      GE.addLog(ctx.state.year, 'sect', summary);

      let reasonSummary = '';
      if (arrayBurnTriggered) reasonSummary = `${defSect.name}引爆护山大阵玉石俱焚，重创攻方顶尖强者并逼退大军。`;
      else if (isSuppression) reasonSummary = `因守方有【${GameConfig.REALMS[defMaxRealm].name}期】大能坐镇（高出至少 2 阶），攻方遭境界镇压大败而归。`;
      else if (p2Detail.allyNames.length > 0 && p2Detail.atkBase >= p2Detail.defBase) reasonSummary = `因敌方盟友（${p2Detail.allyNames.join('、')}）协防叠加护山大阵，攻方虽本土占优仍攻城受挫。`;
      else reasonSummary = `守方凭借护山大阵与守军合力（终盘 ${GameUtils.formatNumber(p2Detail.defFinal)} vs ${GameUtils.formatNumber(p2Detail.atkFinal)}）稳住防线。`;

      const warReport = {
        id: GameUtils.nextId('wr'), reportType: 'siege', year: ctx.state.year, atkSectId: atkSect.id, defSectId: defSect.id,
        header: { atkName: atkSect.name, defName: defSect.name, regionName: rName, tileName: tileDisplayName, atkWins: false, reportTypeLabel: '攻城破阵战', outcomeLabel },
        phase1: {
          atkRep: atkTopRep ? `${atkTopRep.name}(${GameConfig.REALMS[atkMaxRealm].name})` : '无',
          defRep: defTopRep ? `${defTopRep.name}(${GameConfig.REALMS[defMaxRealm].name})` : '无',
          atkRoster: atkRosterSnapshot,
          defRoster: defRosterSnapshot,
          isSuppression, ancestorWoke, arrayBurnTriggered, note: isSuppression ? phaseNote : '未触发跨 2 阶镇压，进入第二阶段军团对抗'
        },
        phase2: p2Detail,
        phase3: { atkDead: deadLoserNames, defDead: deadWinnerNames, injured: injuredNames, plunder: 0, playerContrib: 0 },
        phase4: { postActionText: `${atkSect.name}攻城受挫溃退至己方最近边境重整（挂重伤 2 年）；${defSect.name}稳守防线。` },
        reasonSummary
      };
      GE.pushWarReport(warReport);
      return { win: false, summary, warReport };
    }
  }

  // ================= 坊市、珍宝阁、洞府租赁、委托与副业 =================

  Object.assign(GE, { getExpeditionsAt, getIdleSectLeaders, getExpeditionPoolForDispatch, getExpeditionPower, canUnitPassTile, findWarPath, getExpeditionCostBreakdown, evaluateWarPlan, launchExpedition, resolvePlayerDesperateSiege, recallExpedition, dispatchGarrisonTransfer, playerDispatchExpedition, resolveSectUltimatum, playerInitiateSectWar });
  Object.assign(fn, { getExpeditionMedianRealm, getMarchStepsPerYearByRealm, isExpeditionDetectedByEnemy, declareWarOnDetection, areExpeditionsHostile, getSiegeDurationYears, findNearestOwnedRetreatTile, withdrawForeignExpedition, anchorSurvivorsToTile, retreatExpeditionToNearestBorder, disbandExpeditionsBetween, disbandExpedition, syncExpeditionPositions, getBlockingSectsForTarget, findClosestReachableLaunchTile, applyExpeditionCasualties, resolveLegionFieldClash, stepExpeditionsForYear, checkAndFormRegionAlliance, applyWarCasualties, applyAnnihilationDesertion, getAnnihilationElderBonus, getLocalPhysicalDefenseBreakdown, executeSectWar });
})(window.GameEngine);
