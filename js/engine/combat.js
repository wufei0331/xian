/**
 * =========================================================================
 * 战力公式、单挑决斗、大阵合击与击杀清算 (js/engine/combat.js)
 * =========================================================================
 */
(function (GE) {
  const ctx = GE._ctx;
  const fn = GE._fn;

  function getCombatBreakdown(entity) {
    if (!entity) return null;
    const realm = GameConfig.REALMS[entity.realmIndex];
    const sub = GameConfig.SUB_STAGES[entity.subStage];
    const sect = entity.sectId ? GE.getSect(entity.sectId) : null;
    const sectMult = sect ? sect.combatMult : 1.0;
    const rootMult = entity.spiritRoot ? entity.spiritRoot.combatMult : 1.0;

    const baseCore = realm.basePower * sub.mult * entity.physique * sectMult * rootMult;
    const gongfaMatched = Boolean(entity.gongfa && GE.isItemElementMatched(entity, entity.gongfa));
    const gongfaMatchBonus = gongfaMatched ? 0.15 : 0;
    let gongfaBonus = 0;
    let gongfaGap = 0;
    if (entity.gongfa) {
      gongfaGap = GE.getGongfaTierGap(entity, entity.gongfa);
      const gfCombat = gongfaGap >= 1 ? entity.gongfa.combatBonus * 0.50 : entity.gongfa.combatBonus;
      gongfaBonus = gfCombat + gongfaMatchBonus;
    }
    let fabaoBonus = 0;
    let fabaoGap = 0;
    let fabaoZeroed = false;
    const fabaoMatched = Boolean(entity.fabao && GE.isItemElementMatched(entity, entity.fabao));
    if (entity.fabao) {
      fabaoGap = GE.getFabaoTierGap(entity, entity.fabao);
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

  function getBreakthroughGateCheck(player = ctx.state && ctx.state.player) {
    if (!player) return { ok: false, missing: ['角色不存在'], daoMarksCost: 0 };
    const r = player.realmIndex || 0;
    // 炼气(0)/筑基(1)/结丹(2) 冲关不设装备与道韵硬死关，从 r===3 (元婴→化神) 起算
    if (r < 3) return { ok: true, missing: [], daoMarksCost: 0 };
    const missing = [];
    const rCfg = GE.getRegionConfig(player.regionId);
    const gfTier = player.gongfa ? (player.gongfa.tier || 0) : -1;
    const fbTier = player.fabao ? (player.fabao.tier || 0) : -1;
    const insight = player.combatInsight || 0;
    const phy = player.physique || 1.0;
    const daoMarks = player.daoMarks || 0;
    let daoMarksCost = 0;

    if (r === 3) {
      if (gfTier < 1) missing.push('穿戴灵品及以上主修功法');
      if (insight < 40) missing.push(`实战感悟 ≥ 40（当前 ${insight}）`);
      if (!rCfg || rCfg.regionTier < 2) missing.push('身处 2 级腹地大洲或 3 级圣域');
    } else if (r === 4) {
      daoMarksCost = 1;
      if (gfTier < 2 && fbTier < 2) missing.push('穿戴至少 1 件宝品及以上功法或法宝');
      if (insight < 60) missing.push(`实战感悟 ≥ 60（当前 ${insight}）`);
      if (daoMarks < 1) missing.push(`天地法则道韵 ≥ 1 枚（当前 ${daoMarks}）`);
    } else if (r === 5) {
      daoMarksCost = 2;
      if (gfTier < 2) missing.push('穿戴宝品及以上主修功法');
      if (fbTier < 2) missing.push('穿戴宝品及以上本命法宝');
      if (phy < 1.20) missing.push(`体质倍率 ≥ 1.20×（当前 ${phy.toFixed(2)}×）`);
      if (insight < 75) missing.push(`实战感悟 ≥ 75（当前 ${insight}）`);
      if (!rCfg || rCfg.regionTier !== 3) missing.push('身处 3 级顶级圣域');
      if (daoMarks < 2) missing.push(`天地法则道韵 ≥ 2 枚（当前 ${daoMarks}）`);
    } else if (r === 6) {
      daoMarksCost = 2;
      if (gfTier < 3) missing.push('穿戴玄品及以上主修功法');
      if (fbTier < 3) missing.push('穿戴玄品及以上本命法宝');
      if (phy < 1.25) missing.push(`体质倍率 ≥ 1.25×（当前 ${phy.toFixed(2)}×）`);
      if (insight < 85) missing.push(`实战感悟 ≥ 85（当前 ${insight}）`);
      if (!rCfg || rCfg.regionTier !== 3) missing.push('身处 3 级顶级圣域');
      if (daoMarks < 2) missing.push(`天地法则道韵 ≥ 2 枚（当前 ${daoMarks}）`);
    } else if (r >= 7) {
      daoMarksCost = 3;
      if (gfTier < 3) missing.push('穿戴玄品及以上主修功法（持仙品享渡劫加成）');
      if (fbTier < 3) missing.push('穿戴玄品及以上本命法宝（持仙品享渡劫加成）');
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
    const sect = entity.sectId ? GE.getSect(entity.sectId) : null;
    const sectBonus = sect ? sect.breakthroughBonus : 0;
    const saintBonus = (sect && sect.saintChildId === entity.id) ? 0.10 : 0;
    const daoInjuryPenalty = (entity.daoInjury || 0) * 0.15;

    if (entity.realmIndex >= 7) {
      const pillAsc = usePill ? 0.15 : 0;
      const phyAsc = Math.max(0, ((entity.physique || 1.0) - 1.35) * 0.40);
      const xianBonus = ((entity.gongfa && entity.gongfa.tier === 4) ? 0.06 : 0) + ((entity.fabao && entity.fabao.tier === 4) ? 0.06 : 0);
      return GameUtils.clamp(0.15 + pillAsc + sectBonus * 0.5 + phyAsc + xianBonus - daoInjuryPenalty, 0, 0.50);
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
    const p = ctx.state.player;
    p.combatInsight = GameUtils.clamp((p.combatInsight || 0) + delta, 0, 100);
  }

  function applyInjury(entity, years) {
    entity.injuredYears = Math.max(entity.injuredYears || 0, years);
    if (entity.status !== '秘境中') entity.status = '重伤';
  }

  function clearInjury(entity) {
    entity.injuredYears = 0;
    if (entity.status === '重伤') entity.status = '正常';
  }

  function calcUninjuredPower(entity) {
    const prev = entity.injuredYears;
    entity.injuredYears = 0;
    const pow = calcCombatPower(entity);
    entity.injuredYears = prev;
    return pow;
  }

  function estimateCombatThreat(p, npc) {
    if (!p || !npc) return { unlocked: false, estPower: 0, verdictText: '深不可测', tone: 'danger', unreadable: true };
    const vis = GE.getNpcVisibility(npc);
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
    const seedStr = `${ctx.state ? ctx.state.year : 1}_${npc.id}`;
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

  function getCallForHelpCandidates(enemyId = null, excludeIds = null) {
    if (!ctx.state || !ctx.state.player || !ctx.state.player.alive) return [];
    const p = ctx.state.player;
    const compSet = new Set(p.companionIds || []);
    const spouseSet = new Set(p.relations.spouseIds || (p.relations.spouseId ? [p.relations.spouseId] : []));
    const appSet = new Set(p.relations.apprenticeIds || []);
    return [...ctx.state.npcs, ...ctx.state.rogueNpcs].filter(n => {
      if (!n || n.id === enemyId || compSet.has(n.id) || (excludeIds && excludeIds.has(n.id))) return false;
      if (n.regionId !== p.regionId || n.isSecludedAncestor || n.status === '秘境中' || (n.injuredYears || 0) > 0) return false;
      if (n.realmIndex - p.realmIndex > 2) return false;
      if ((n.relations && n.relations.enemyIds && n.relations.enemyIds.includes('player')) || (p.relations.enemyIds || []).includes(n.id)) return false;
      const bond = GE.getNpcBond(n.id);
      if (bond >= 75 || spouseSet.has(n.id) || appSet.has(n.id)) return true;
      if (n.sectId && p.sectId) {
        const nSect = GE.getSect(n.sectId);
        if (nSect && nSect.alive && nSect.affinity >= 40 && (n.sectId === p.sectId || GE.getSectRelation(p.sectId, n.sectId) === '同盟')) return true;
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
    const atkComp = attacker.isPlayer ? GE.getCompanionCombatSummary(attacker) : { bonus: 0, activeCompanions: [], passiveMasters: [] };
    const defComp = defender.isPlayer ? GE.getCompanionCombatSummary(defender) : { bonus: 0, activeCompanions: [], passiveMasters: [] };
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
    const pObj = ctx.state.player;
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
      const curTile = GE.getTile(pObj.regionId, pObj.tileIndex);
      const ownerSect = curTile && curTile.owner ? GE.getSect(curTile.owner) : null;
      if (curTile && ownerSect && ownerSect.alive) {
        const isFriendlyTile =
          ownerSect.id === pObj.sectId ||
          ownerSect.suzerainId === 'player' ||
          (pObj.sectId && (GE.isVassalOrSuzerain(pObj.sectId, ownerSect.id) || GE.getSectRelation(pObj.sectId, ownerSect.id) === '同盟'));
        const isEnemyFriendly = Boolean(
          enemyEntity.sectId &&
          (enemyEntity.sectId === ownerSect.id ||
           GE.isVassalOrSuzerain(ownerSect.id, enemyEntity.sectId) ||
           GE.getSectRelation(ownerSect.id, enemyEntity.sectId) === '同盟')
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

          const combatArr = GE.isCombatTileArray(curTile);
          const brokeSuppression = Boolean(combatArr && jd.count >= 3 && arrayMult > 1.0);
          if (brokeSuppression) effectiveIgnoreSuppression = true;

          const arrType = curTile.type === 'sect' ? 'sect' : ((curTile.arrayLevel || 0) > 0 ? (curTile.arrayType || 'xuanwu') : null);
          const arrName = curTile.type === 'sect'
            ? `${ownerSect.name}护山大阵 Lv.${ownerSect.arrayLevel || 1}`
            : ((curTile.arrayLevel || 0) > 0 ? `${GE.getTileArrayTypeMeta(arrType).name} Lv.${curTile.arrayLevel}` : '无领地法阵');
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
      if (pPreBase < ePreBase && (ctx.state.year - (pObj.lastCallHelpYear || -20)) >= 8) {
        const cands = getCallForHelpCandidates(enemy ? enemy.id : null, excludeCallHelpIds);
        const spouseSet = new Set(pObj.relations.spouseIds || (pObj.relations.spouseId ? [pObj.relations.spouseId] : []));
        const appSet = new Set(pObj.relations.apprenticeIds || []);
        const responders = cands.filter(ally => {
          const prob = (GE.isSameLocation(pObj, ally) || spouseSet.has(ally.id) || appSet.has(ally.id)) ? 0.65 : 0.40;
          return Math.random() < prob;
        });
        if (responders.length > 0) {
          pObj.lastCallHelpYear = ctx.state.year;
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
    const atkCritBase = (attacker.fabao && attacker.fabao.affix && attacker.fabao.affix.id === 'crit_double') ? 0.20 : 0.10;
    const defCritBase = (defender.fabao && defender.fabao.affix && defender.fabao.affix.id === 'crit_double') ? 0.20 : 0.10;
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
      if (outcomeType === 'player_dead' && loser && loser.isPlayer && options && options.gateRescueIntercept) {
        outcomeType = 'player_gate_rescued';
        affixNotes.push(`🏯 <b>【护宗大阵光幕阻杀 · 众长老抢救】</b>单挑危殆之际，己方大阵灵光激射阻断敌方绝杀，门中长老飞身抢回主角（主角重伤 3 年保命，未损本命法宝/同道）！`);
        summary = `${pObj.name}单挑不敌险象环生，护宗大阵光幕即时阻杀，众长老飞身抢救保命！`;
      }
      if (outcomeType === 'player_dead' && loser && loser.isPlayer) {
        const pCompSummary = attacker.isPlayer ? atkComp : defComp;
        const masterGuard = pCompSummary.passiveMasters.find(m => (ctx.state.year - (pObj.lastMasterGuardYear || -100)) >= 20);
        if (masterGuard) {
          pObj.lastMasterGuardYear = ctx.state.year;
          applyInjury(pObj, 2);
          outcomeType = 'player_master_guard';
          affixNotes.push(`【师尊护道】千钧一发之际，随行师尊「${masterGuard.name}」神念降临硬接必杀一击并护你遁走（20年冷却触发，主角重伤 2 年）！`);
          summary = `${masterGuard.name}出手护道，强行保下${pObj.name}一命！`;
        } else {
          const loyalGuard = pCompSummary.activeCompanions.map(c => c.npc).find(c => GE.getNpcBond(c.id) >= 85 && Math.random() < 0.25);
          if (loyalGuard) {
            applyInjury(loyalGuard, 4);
            applyInjury(pObj, 2);
            pObj.companionIds = (pObj.companionIds || []).filter(id => id !== loyalGuard.id);
            outcomeType = 'player_companion_guard';
            affixNotes.push(`【舍身挡刀】生死存亡之际，随行同道「${loyalGuard.name}」竟不顾一切舍身为你挡下死劫！${loyalGuard.name}重伤 4 年暂时离队休养，你借机逃出生天！`);
            summary = `${loyalGuard.name}舍身相救挡下杀招，${pObj.name}侥幸逃生！`;
            GE.addLog(ctx.state.year, 'player', `【舍身挡刀】${loyalGuard.name}为你挡下致命杀招重伤 4 年暂离队伍！`);
          }
        }
      }
      if ((outcomeType === 'killed' || outcomeType === 'player_dead') && loser.fabao && loser.fabao.affix && loser.fabao.affix.id === 'substitute') {
        const brokenName = loser.fabao.name;
        const gMeta = GameConfig.ITEM_GRADES[loser.fabao.tier || 0];
        const maxSubRealm = gMeta && gMeta.substituteMaxRealm !== undefined ? gMeta.substituteMaxRealm : 2;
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
      } else if (loser.fabao && loser.fabao.affix && loser.fabao.affix.id === 'escape_boost') {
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

    if (winner && winner.fabao && winner.fabao.affix && winner.fabao.affix.id === 'lifesteal' && (winner.injuredYears || 0) > 0) {
      winner.injuredYears = Math.max(0, winner.injuredYears - 2);
      if (winner.injuredYears === 0) clearInjury(winner);
      affixNotes.push(`${winner.name}的【${winner.fabao.name}】「嗜血」涌动，重伤年数减少 2 年（现 ${winner.injuredYears} 年）！`);
    }

    [{ f: attacker, wasInj: atkWasInjured }, { f: defender, wasInj: defWasInjured }].forEach(({ f, wasInj }) => {
      if (!f || (f.isPlayer && !ctx.state.player.alive) || !f.fabao) return;
      if ((outcomeType === 'killed' || outcomeType === 'player_dead') && f === loser) return;
      const gap = GE.getFabaoTierGap(f, f.fabao);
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
              ctx.state.player.alive = false;
              ctx.state.player.deathReason = `强催跨两阶法宝【${f.fabao.name}】，灵力抽干暴毙`;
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
          pObj.npcBonds[h.npc.id] = GameUtils.clamp(GE.getNpcBond(h.npc.id) + 8, -100, 100);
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
      const eSect = GE.getSect(enemyEntity.sectId);
      if (eSect && eSect.alive && pObj.sectId && homeDefenseDetail.ownerSectId === pObj.sectId && eSect.id !== pObj.sectId && !GE.isVassalOrSuzerain(pObj.sectId, eSect.id) && GE.getSectRelation(pObj.sectId, eSect.id) !== '同盟') {
        if (GE.getSectRelation(pObj.sectId, eSect.id) !== '血仇') {
          GE.setSectRelation(pObj.sectId, eSect.id, '血仇');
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
    if (outcomeType === 'player_dead' && !ctx.state.player.alive || (outcomeType === 'player_dead' && (attacker.isPlayer || defender.isPlayer))) {
      const enemy = attacker.isPlayer ? defender : attacker;
      const eSect = enemy && enemy.sectId ? GE.getSect(enemy.sectId) : null;
      const pIsAtk = attacker.isPlayer;
      fn.recordDeathReport({
        killerName: enemy ? enemy.name : '强敌',
        killerRealmText: enemy ? GameUtils.formatRealm(enemy.realmIndex, enemy.subStage) : '未知',
        killerSectName: eSect ? eSect.name : '散修',
        enemyBasePower: pIsAtk ? defBase : atkBase,
        enemyFinalPower: pIsAtk ? defFinal : atkFinal,
        playerBasePower: pIsAtk ? atkBase : defBase,
        playerFinalPower: pIsAtk ? atkFinal : defFinal,
        hadBacklash: Boolean(ctx.state.player.fabao && GE.isFabaoBacklash(ctx.state.player, ctx.state.player.fabao)),
        enemyTrump: pIsAtk ? defTrump : atkTrump,
        playerTrump: pIsAtk ? atkTrump : defTrump,
        battleAttribution: attribution,
        reason: ctx.state.player.deathReason || summary
      });
    }
    ctx.hooks.onBattleEnd.forEach(fn => fn({ attacker, defender, winner, outcomeType, isLethal }));
    const battleLogId = (attacker.isPlayer || defender.isPlayer) && ctx.state ? GameUtils.nextId('bl') : null;
    const attackerIsPlayer = Boolean(attacker.isPlayer);
    const defenderIsPlayer = Boolean(defender.isPlayer);
    const duelResObj = {
      battleLogId, attackerIsPlayer, defenderIsPlayer,
      atkBase, defBase, atkRoll: atkRoll.toFixed(2), defRoll: defRoll.toFixed(2),
      atkTrump, defTrump, atkCritMult: atkTrump ? atkCritMultVal : 1.0, defCritMult: defTrump ? defCritMultVal : 1.0,
      atkFinal, defFinal, winner, loser, outcomeType, summary, affixNotes, callHelpList, attribution
    };
    if ((attacker.isPlayer || defender.isPlayer) && ctx.state) {
      const enemyEnt = attacker.isPlayer ? defender : attacker;
      const eSect = enemyEnt && enemyEnt.sectId ? GE.getSect(enemyEnt.sectId) : null;
      const locTile = pObj ? GE.getTile(pObj.regionId, pObj.tileIndex) : null;
      const locReg = pObj ? GE.getRegionConfig(pObj.regionId) : null;
      if (!Array.isArray(ctx.state.recentBattleLogs)) ctx.state.recentBattleLogs = [];
      ctx.state.recentBattleLogs.unshift({
        id: battleLogId,
        year: ctx.state.year,
        title: isLethal ? `生死搏杀 · ${enemyEnt ? enemyEnt.name : '强敌'}` : `切磋论道 · ${enemyEnt ? enemyEnt.name : '同道'}`,
        locationName: `${locReg ? locReg.name : ''}·${locTile ? locTile.name : ''}`,
        enemyId: enemyEnt ? enemyEnt.id : null,
        enemyName: enemyEnt ? enemyEnt.name : '强敌',
        enemyRealmText: enemyEnt ? GameUtils.formatRealm(enemyEnt.realmIndex || 0, enemyEnt.subStage || 0) : '未知',
        enemySectName: eSect ? eSect.name : '散修',
        isLethal: Boolean(isLethal),
        attackerIsPlayer,
        defenderIsPlayer,
        enemyFirst: !attackerIsPlayer,
        outcomeType,
        playerWon: Boolean(winner && winner.isPlayer),
        atkFinal,
        defFinal,
        battleResSnapshot: {
          battleLogId, attackerIsPlayer, defenderIsPlayer,
          atkBase, defBase,
          atkRoll: duelResObj.atkRoll, defRoll: duelResObj.defRoll,
          atkTrump, defTrump,
          atkCritMult: duelResObj.atkCritMult, defCritMult: duelResObj.defCritMult,
          atkFinal, defFinal, outcomeType, summary,
          affixNotes: [...affixNotes],
          callHelpList: callHelpList.map(h => ({ npc: { id: h.npc.id, name: h.npc.name, realmIndex: h.npc.realmIndex, subStage: h.npc.subStage }, contrib: h.contrib })),
          attribution,
          lootInfo: null,
          aftermath: ''
        }
      });
      if (ctx.state.recentBattleLogs.length > 20) ctx.state.recentBattleLogs.length = 20;
    }
    return duelResObj;
  }

  function enrichLatestBattleLog(title, battleRes, enemyFirst = false) {
    if (!ctx.state || !Array.isArray(ctx.state.recentBattleLogs) || ctx.state.recentBattleLogs.length === 0) return;
    if (!battleRes) return;
    const latest = (battleRes.battleLogId && ctx.state.recentBattleLogs.find(b => b.id === battleRes.battleLogId))
      || ctx.state.recentBattleLogs[0];
    if (!latest) return;
    if (title) latest.title = title;
    const resolvedEnemyFirst = typeof battleRes.attackerIsPlayer === 'boolean'
      ? !battleRes.attackerIsPlayer
      : Boolean(enemyFirst);
    latest.enemyFirst = resolvedEnemyFirst;
    if (typeof battleRes.attackerIsPlayer === 'boolean') {
      latest.attackerIsPlayer = battleRes.attackerIsPlayer;
      latest.defenderIsPlayer = Boolean(battleRes.defenderIsPlayer);
    }
    if (latest.battleResSnapshot) {
      if (typeof battleRes.attackerIsPlayer === 'boolean') {
        latest.battleResSnapshot.attackerIsPlayer = battleRes.attackerIsPlayer;
        latest.battleResSnapshot.defenderIsPlayer = Boolean(battleRes.defenderIsPlayer);
      }
      if (battleRes.lootInfo) {
        latest.battleResSnapshot.lootInfo = {
          lootStones: battleRes.lootInfo.lootStones || 0,
          lootedItems: (battleRes.lootInfo.lootedItems || []).map(i => ({ name: i.name, gradeName: i.gradeName, tier: i.tier, kind: i.kind })),
          shatteredItems: battleRes.lootInfo.shatteredItems ? [...battleRes.lootInfo.shatteredItems] : [],
          salvagedStones: battleRes.lootInfo.salvagedStones || 0
        };
      }
      if (battleRes.aftermath) latest.battleResSnapshot.aftermath = battleRes.aftermath;
      if (battleRes.guardianIntercept) {
        latest.battleResSnapshot.guardianIntercept = {
          originalTarget: battleRes.guardianIntercept.originalTarget ? { id: battleRes.guardianIntercept.originalTarget.id, name: battleRes.guardianIntercept.originalTarget.name } : null,
          guardian: battleRes.guardianIntercept.guardian ? { id: battleRes.guardianIntercept.guardian.id, name: battleRes.guardianIntercept.guardian.name } : null
        };
      }
    }
  }

  function handleSaintChildKilled(victim, killer, victimSectId) {
    if (!victimSectId) return '';
    const sectA = GE.getSect(victimSectId);
    if (!sectA || !sectA.alive || sectA.saintChildId !== victim.id) return '';
    sectA.saintChildId = null;
    sectA.saintCooldown = 50;

    if (!killer) return '';
    const killerSect = killer.sectId ? GE.getSect(killer.sectId) : null;
    if (!killerSect || !killerSect.alive || killerSect.id === sectA.id) {
      const msg = `【圣子陨落】${sectA.name}当代圣子「${victim.name}」惨遭${killer.name}毒手，宗门五十年内难再立新圣子！`;
      GE.addLog(ctx.state.year, 'sect', msg);
      fn.addChronicle(sectA.regionId, msg);
      return msg;
    }

    const powA = GE.getSectConventionalPower(sectA.id);
    const powB = GE.getSectConventionalPower(killerSect.id);
    const leaderA = GE.getSectMembers(sectA.id, true).find(m => m.role === '掌门' && !m.isSecludedAncestor);
    const leaderB = GE.getSectMembers(killerSect.id, true).find(m => m.role === '掌门' && !m.isSecludedAncestor);

    if (powA < powB * 0.65) {
      GE.setSectRelation(sectA.id, killerSect.id, '血仇');
      if (killer.isPlayer) {
        ctx.state.player.bounty = (ctx.state.player.bounty || 0) + 60;
        sectA.affinity = -100; sectA.blacklisted = true;
      }
      const msg = `【忍辱悬赏】${sectA.name}圣子「${victim.name}」被${killerSect.name}的${killer.name}斩杀！然${sectA.name}势弱于敌，只能忍气吞声转暗中悬赏刺杀！`;
      GE.addLog(ctx.state.year, 'sect', msg);
      fn.addChronicle(sectA.regionId, msg);
      return msg;
    }

    // A 宗不弱于 B 宗：A 宗发【交人通牒】
    const aProtective = !leaderA || leaderA.morality < -20 || leaderA.morality > 60 || (leaderA.loyalty || 50) >= 60;
    const isKillerProtected = killerSect.saintChildId === killer.id || killer.role === '长老' || killer.role === '太上长老' || killer.role === '掌门' || (killer.loyalty || 50) >= 60;
    if (aProtective && leaderB && leaderB.morality < -20 && !isKillerProtected) {
      // B 宗掌门冷血自私且凶手仅为普通成员 -> 交人平事
      if (killer.isPlayer) {
        ctx.state.player.sectId = null; ctx.state.player.role = '散修';
        ctx.state.player.bounty = (ctx.state.player.bounty || 0) + 45;
        killerSect.affinity = GameUtils.clamp(killerSect.affinity - 40, -100, 100);
        fn.addBiography(ctx.state.player, `因斩杀${sectA.name}圣子遭通牒，${killerSect.name}掌门${leaderB.name}将你逐出交差！`, true);
      } else {
        ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== killer.id);
        killer.sectId = null; killer.role = '散修'; killer.loyalty = 0;
        killer.formerSectTitle = `原${killerSect.name}门人（因杀圣子被逐交差）`;
        const rr = fn.getRandomRogueLocation(killerSect.regionId);
        killer.regionId = rr.regionId; killer.tileIndex = rr.tileIndex;
        ctx.state.rogueNpcs.push(killer);
      }
      sectA.affinity = GameUtils.clamp(sectA.affinity - 50, -100, 100);
      const msg = `【交人通牒】${sectA.name}因圣子「${victim.name}」被杀问罪！${killerSect.name}掌门${leaderB.name}权衡之下将凶手「${killer.name}」逐出山门以息兵戈！`;
      GE.addLog(ctx.state.year, 'sect', msg);
      fn.addChronicle(sectA.regionId, msg);
      return msg;
    }

    // 否则开启【不死不休灭门战】
    sectA.annihilationWarWith = killerSect.id;
    killerSect.annihilationWarWith = sectA.id;
    GE.setSectRelation(sectA.id, killerSect.id, '血仇');
    const msg = `【圣子血仇 · 灭门大战开启】${sectA.name}圣子「${victim.name}」死于${killerSect.name}的${killer.name}之手！${killerSect.name}拒不交人，两宗立刻进入【不死不休灭门战】！`;
    GE.addLog(ctx.state.year, 'danger', msg);
    fn.addChronicle(sectA.regionId, msg);
    return msg;
  }

  function handleNpcKilledByPlayer(npc, options = {}) {
    ctx.state.player.kills += 1;
    const npcWallet = Math.max(0, npc.spiritStones || 0);
    const lootCap = Math.round(250 * GameConfig.REALMS[npc.realmIndex].priceMult);
    const lootStones = Math.min(Math.round(npcWallet * 0.25), lootCap);
    ctx.state.player.spiritStones += lootStones;

    const bountyContracts = ctx.state.player.activeBounties || [];
    const bIdx = bountyContracts.findIndex(b => (typeof b === 'string' ? b : b && b.npcId) === npc.id);
    const isActiveBountyTarget = bIdx >= 0 && (npc.bounty || 0) > 0;

    const npcSectId = npc.sectId;
    const pSectId = ctx.state.player.sectId;
    const wasBloodFeud = Boolean(pSectId && npcSectId && pSectId !== npcSectId && (GE.getSectRelation(pSectId, npcSectId) === '血仇' || (GE.getSect(pSectId) && GE.getSect(pSectId).annihilationWarWith === npcSectId)));
    const isNemesisOrRival = Boolean(
      (npc.relations && npc.relations.enemyIds && npc.relations.enemyIds.includes('player')) ||
      (ctx.state.player.relations && ctx.state.player.relations.enemyIds && ctx.state.player.relations.enemyIds.includes(npc.id)) ||
      ctx.state.player.fatedRivalId === npc.id
    );
    const isJustifiedKill = Boolean(isActiveBountyTarget || wasBloodFeud || isNemesisOrRival || options.isSelfDefense || options.isDraftBattle || (npc.bounty || 0) > 0);

    if (!isJustifiedKill) {
      ctx.state.player.morality = GameUtils.clamp(ctx.state.player.morality - 12, -100, 100);
      // 仅无故劫杀无辜散修或非血仇目标才累计天机血榜悬赏值
      if (!npc.sectId) {
        ctx.state.player.bounty = (ctx.state.player.bounty || 0) + 35;
      }
    }
    // 斩杀同阶及以上强敌累计杀伐煞威
    if (npc.realmIndex >= ctx.state.player.realmIndex) {
      const detGain = (npc.realmIndex > ctx.state.player.realmIndex ? 8 : 4) + (npc.role === '掌门' || npc.role === '太上长老' ? 6 : 0);
      ctx.state.player.deterrence = GameUtils.clamp((ctx.state.player.deterrence || 0) + detGain, 0, 100);
    }

    const lootedItems = [];
    const shatteredItems = [];
    let salvagedStones = 0;
    const processKillDrop = (item, keepProb) => {
      if (!item) return;
      if (Math.random() < keepProb) {
        fn.addToPlayerBag(item);
        lootedItems.push(item);
      } else {
        const salvage = Math.max(5, Math.round(GE.getSellPrice(item) * 0.25));
        salvagedStones += salvage;
        ctx.state.player.spiritStones += salvage;
        shatteredItems.push({ item, salvage });
      }
    };
    processKillDrop(npc.gongfa, 0.40);
    processKillDrop(npc.fabao, 0.35);

    let daoMarkNote = '';
    const daoProb = npc.realmIndex >= 6 ? 1.0 : (npc.realmIndex === 5 ? 0.40 : (npc.realmIndex === 4 ? 0.20 : 0));
    if (daoProb > 0 && Math.random() < daoProb) {
      ctx.state.player.daoMarks = (ctx.state.player.daoMarks || 0) + 1;
      daoMarkNote = `、剥离<b>【天地法则道韵】×1</b>（现存 ${ctx.state.player.daoMarks} 枚）`;
    }

    let bountyRewardNote = '';
    if (isActiveBountyTarget) {
      const rewardStones = Math.round(npc.bounty * 2.5 * GameConfig.REALMS[npc.realmIndex].priceMult);
      ctx.state.player.spiritStones += rewardStones;
      addCombatInsight(10);
      ctx.state.player.morality = GameUtils.clamp(ctx.state.player.morality + 10, -100, 100);
      ctx.state.player.bountiesCompleted = (ctx.state.player.bountiesCompleted || 0) + 1;
      bountyContracts.splice(bIdx, 1);
      bountyRewardNote = `<b>【天机血榜领赏】</b>诛灭悬赏恶修「${npc.name}」，天机阁拨付赏金 <b>+${rewardStones} 灵石</b>、实战感悟 +10、正道声望 +10！`;
      GE.addLog(ctx.state.year, 'player', `【血榜领赏】${ctx.state.player.name}完成天机血榜通缉令，斩杀${npc.name}获赏 ${rewardStones} 灵石！`);
    }

    const sectId = npc.sectId, npcRole = npc.role;
    const saintNote = handleSaintChildKilled(npc, ctx.state.player, sectId);
    fn.addBiography(ctx.state.player, `于${GE.getRegionConfig(npc.regionId).name}格杀${npc.name}（${GameUtils.formatRealm(npc.realmIndex, npc.subStage)}）。`, npc.realmIndex >= 2);
    fn.applyKarmaOnKill(npc, ctx.state.player);
    GE.cleanupDeadEntityRefs(npc.id);

    ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== npc.id);
    ctx.state.rogueNpcs = ctx.state.rogueNpcs.filter(n => n.id !== npc.id);
    GE.rebuildSpatialIndex();

    let extraMsg = `摸尸得 ${lootStones} 灵石`;
    if (lootedItems.length > 0) extraMsg += `、完好缴获 ${lootedItems.map(i => `${i.gradeName}${i.name}`).join('、')}`;
    if (shatteredItems.length > 0) {
      extraMsg += `；另有 ${shatteredItems.map(s => `${s.item.gradeName}${s.item.name}(震碎折现+${s.salvage})`).join('、')}`;
    }
    if (daoMarkNote) extraMsg += daoMarkNote;
    extraMsg += '。';
    if (bountyRewardNote) extraMsg += `<br>${bountyRewardNote}`;

    if (sectId) {
      const sect = GE.getSect(sectId);
      const wasBloodFeud = Boolean(ctx.state.player.sectId && ctx.state.player.sectId !== sectId && GE.getSectRelation(ctx.state.player.sectId, sectId) === '血仇');
      let penalty = -40;
      if (npcRole === '长老') penalty = -80;
      else if (npcRole === '太上长老' || npcRole === '掌门' || npcRole === '太上老祖') penalty = -100;
      sect.affinity = GameUtils.clamp(sect.affinity + penalty, -100, 100);
      if (sect.affinity < -30) sect.blacklisted = true;

      if (wasBloodFeud) {
        const pSectForContrib = ctx.state.player.sectId ? GE.getSect(ctx.state.player.sectId) : null;
        const tScale = pSectForContrib ? (pSectForContrib.tier === 1 ? 0.25 : (pSectForContrib.tier === 2 ? 0.6 : 1.0)) : 0.25;
        const rawContrib = (npcRole === '太上长老' || npcRole === '掌门' || npcRole === '太上老祖') ? 180 : (npcRole === '长老' ? 80 : 30);
        const killContrib = Math.max(5, Math.round(rawContrib * tScale));
        ctx.state.player.sectContribution = (ctx.state.player.sectContribution || 0) + killContrib;
        extraMsg += ` 替宗门剪除强敌，获战功贡献 <b>+${killContrib}</b>！`;
      }

      if (ctx.state.player.sectId === sectId) {
        ctx.state.player.sectId = null; ctx.state.player.role = '散修';
        extraMsg += ` 你残杀同门，被${sect.name}逐出宗门！`;
        fn.addBiography(ctx.state.player, `残杀同门被${sect.name}逐出山门。`, true);
        GE.addLog(ctx.state.year, 'sect', `【逐出宗门】${ctx.state.player.name}残害${sect.name}${npcRole}${npc.name}，被逐出山门！`);
      } else if (npcRole === '长老' || npcRole === '太上长老' || npcRole === '掌门' || npcRole === '太上老祖') {
        const pSect = ctx.state.player.sectId ? GE.getSect(ctx.state.player.sectId) : null;
        if (pSect && pSect.alive) {
          if (npcRole === '掌门' || npcRole === '太上老祖' || npcRole === '太上长老') {
            sect.annihilationWarWith = pSect.id;
            pSect.annihilationWarWith = sect.id;
            GE.setSectRelation(sect.id, pSect.id, '血仇');
            const msgWar = `【弑主血仇 · 灭门战起】${pSect.name}的${ctx.state.player.name}强杀${sect.name}${npcRole}「${npc.name}」，${sect.name}倾宗复仇，两宗进入不死不休灭门大战！`;
            GE.addLog(ctx.state.year, 'danger', msgWar);
            fn.addChronicle(sect.regionId, msgWar);
            extraMsg += ` <b>斩杀敌宗${npcRole}已触发两宗灭门大战！</b>`;
            if (sect.regionId === pSect.regionId) {
              GE.launchExpedition({ sectId: sect.id, targetSectId: pSect.id, regionId: sect.regionId, targetTile: pSect.homeTileIndex, mission: 'attack', isAnnihilation: true });
            }
          } else {
            // 斩杀敌宗长老：问罪交人或开启血仇宗门战
            const leaderB = GE.getSectMembers(pSect.id, true).find(m => m.role === '掌门' && !m.isSecludedAncestor);
            if (ctx.state.player.role === '弟子' && leaderB && !leaderB.isPlayer && leaderB.morality < -15) {
              ctx.state.player.sectId = null; ctx.state.player.role = '散修';
              ctx.state.player.bounty = (ctx.state.player.bounty || 0) + 40;
              pSect.affinity = GameUtils.clamp(pSect.affinity - 35, -100, 100);
              extraMsg += ` ${sect.name}问罪通牒降至，${pSect.name}掌门权衡之下将你逐出交差！`;
              GE.addLog(ctx.state.year, 'sect', `【问罪交人】${sect.name}长老「${npc.name}」遇害，${pSect.name}掌门${leaderB.name}将${ctx.state.player.name}逐出息事！`);
            } else {
              GE.setSectRelation(sect.id, pSect.id, '血仇');
              extraMsg += ` ${sect.name}与${pSect.name}直接转为【血仇】并调兵开战！`;
              GE.addLog(ctx.state.year, 'sect', `【斩杀长老 · 血仇开战】${pSect.name}${ctx.state.player.name}斩杀${sect.name}长老「${npc.name}」，两宗彻底决裂开战！`);
              if (sect.regionId === pSect.regionId) {
                GE.launchExpedition({ sectId: sect.id, targetSectId: pSect.id, regionId: sect.regionId, targetTile: pSect.homeTileIndex, mission: 'attack' });
              }
            }
          }
        }
      }
      extraMsg += ` ${sect.name}好感度 ${penalty}（当前 ${sect.affinity}）${sect.blacklisted ? '，已列入追杀黑名单！' : '。'}`;
    }
    if (saintNote) extraMsg += `<br><b style="color:var(--crimson-text);">${saintNote}</b>`;

    GE.addLog(ctx.state.year, 'player', `【杀人夺宝】${ctx.state.player.name}斩杀了${npc.name}（${GameUtils.formatRealm(npc.realmIndex, npc.subStage)}），${extraMsg}`);
    return { lootStones, lootedItems, shatteredItems, salvagedStones, extraMsg };
  }

  function computeJointDefenseAtTile(regionId, tileIndex, ownerSectId, invaderRealmIndex, invaderObj = null) {
    const tile = GE.getTile(regionId, tileIndex);
    const ownerSect = ownerSectId ? GE.getSect(ownerSectId) : null;
    if (!tile || !ownerSect || !ownerSect.alive) {
      return { count: 0, jointPower: 0, arrayMult: 1.0, defenders: [], leadDefender: null };
    }
    const arrayMult = GE.getTileArrayMultiplier(tile, ownerSect);
    const seenIds = new Set();
    const defenders = [];
    const localPool = GE.getNpcsAtLocation(regionId, tileIndex);
    for (const n of localPool) {
      if (!n || seenIds.has(n.id) || n.isSecludedAncestor || n.transit) continue;
      if (n.status === '闭关中' || n.status === '闭死关' || n.status === '秘境中' || (n.injuredYears || 0) > 0) continue;
      const isFriendlyDef = n.sectId === ownerSect.id || (n.sectId && (GE.isVassalOrSuzerain(ownerSect.id, n.sectId) || GE.getSectRelation(ownerSect.id, n.sectId) === '同盟'));
      if (isFriendlyDef) {
        seenIds.add(n.id);
        defenders.push(n);
      }
    }
    // 加上已物理抵达此格的友方协防军团成员（严格去重）
    for (const exp of GE.getExpeditionsAt(regionId, tileIndex)) {
      const expSect = GE.getSect(exp.sectId);
      if (!expSect || !expSect.alive) continue;
      const isAllyExp = exp.sectId === ownerSect.id || GE.isVassalOrSuzerain(ownerSect.id, exp.sectId) || GE.getSectRelation(ownerSect.id, exp.sectId) === '同盟';
      if (!isAllyExp) continue;
      for (const id of [exp.leaderId, ...(exp.memberIds || [])].filter(Boolean)) {
        if (seenIds.has(id)) continue;
        const m = GE.getNpcById(id);
        if (m && !m.isSecludedAncestor && !m.transit && m.status !== '闭关中' && m.status !== '秘境中' && (m.injuredYears || 0) === 0) {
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
    const p = ctx.state.player;
    const sect = GE.getSect(sectId);
    if (!p.alive || !sect || !sect.alive) return { ok: false, msg: '势力已不存在。' };
    if (mode === 'slaughter') {
      p.morality = GameUtils.clamp((p.morality || 0) - 35, -100, 100);
      for (const rs of ctx.state.sects) {
        if (rs.alive && rs.regionId === sect.regionId && rs.style === 'righteous' && rs.id !== p.sectId) {
          rs.affinity = GameUtils.clamp((rs.affinity || 0) - GameUtils.randInt(25, 40), -100, 100);
        }
      }
      GE.addLog(ctx.state.year, 'danger', `【拒降强屠】${p.name}冷血拒绝「${sect.name}」叩首请降强行攻杀，善恶值 -35，同洲正道诸宗好感暴跌！`);
      return playerEngageNpc(npcId, true, true);
    }
    if (mode === 'extort') {
      const loot = Math.floor((sect.treasury || 0) * 0.50);
      sect.treasury = Math.max(0, (sect.treasury || 0) - loot);
      p.spiritStones += loot;
      sect.affinity = GameUtils.clamp((sect.affinity || 0) - 25, -100, 100);
      GE.addLog(ctx.state.year, 'player', `【威压勒索】${sect.name}叩首交出半数国库（${GameUtils.formatNumber(loot)} 灵石）换取${p.name}暂退山门！`);
      GE.saveToStorage();
      return { ok: true, surrendered: true, msg: `【${sect.name}】掌门战战兢兢奉上 <b>${GameUtils.formatNumber(loot)} 灵石</b>（半数国库底蕴）买命，你挥袖收赃离去！` };
    }
    if (mode === 'vassal') {
      const pSect = p.sectId ? GE.getSect(p.sectId) : null;
      const usePersonalSuzerain = p.realmIndex >= 6 || !pSect || p.role !== '掌门';
      sect.suzerainId = usePersonalSuzerain ? 'player' : pSect.id;
      sect.annihilationWarWith = null;
      if (pSect && !usePersonalSuzerain) {
        if (pSect.annihilationWarWith === sect.id) pSect.annihilationWarWith = null;
        GE.setSectRelation(pSect.id, sect.id, '同盟');
      }
      sect.affinity = Math.max(sect.affinity || 0, 20);
      p.deterrence = GameUtils.clamp((p.deterrence || 0) + 12, 0, 100);
      const suzLabel = usePersonalSuzerain ? `散修至尊【${p.name}】私人供奉势力` : `【${pSect.name}】附庸`;
      GE.addLog(ctx.state.year, 'player', `【叩首归附】${sect.name}慑于${p.name}赫赫神威，递表纳贡成为${suzLabel}（年贡 25% 净产）！`);
      fn.addChronicle(sect.regionId, `【势压山门】${sect.name}在${p.name}个人武力威压下叩首归附，年贡 25% 净产！`);
      GE.saveToStorage();
      return { ok: true, surrendered: true, msg: `【${sect.name}】全体高层叩首归附，正式成为你的${suzLabel}，今后每年直接上贡 25% 宗门净产！` };
    }
    return { ok: false, msg: '未知抉择。' };
  }

  function playerEngageNpc(npcId, isLethal, forceAssault = false) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    let npc = GE.getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标修士已不在人世。' };
    if (!GE.isSameLocation(p, npc)) return { ok: false, msg: `需先前往目标所在地块（${GE.getRegionConfig(npc.regionId).name}·${GE.getTile(npc.regionId, npc.tileIndex).name}）！` };

    let guardianIntercept = null;
    let jointDefenseInfo = null;
    const currentTile = GE.getTile(p.regionId, p.tileIndex);

    if (isLethal && currentTile && currentTile.owner && currentTile.owner !== p.sectId &&
        (npc.sectId === currentTile.owner || GE.isVassalOrSuzerain(currentTile.owner, npc.sectId) || GE.getSectRelation(currentTile.owner, npc.sectId) === '同盟')) {
      const targetSect = GE.getSect(currentTile.owner);
      if (targetSect && targetSect.alive) {
        const jd = computeJointDefenseAtTile(p.regionId, p.tileIndex, targetSect.id, p.realmIndex, p);
        const pComp = GE.getCompanionCombatSummary(p);
        const pTotalPow = calcCombatPower(p) + pComp.bonus;
        // 威压请降检查（山门且战力比 >= 1.8，非灭门血仇，非闭死关死士）
        const isBloodAnnih = Boolean(p.sectId && (targetSect.annihilationWarWith === p.sectId));
        if (!forceAssault && currentTile.type === 'sect' && !isBloodAnnih && jd.jointPower > 0 && pTotalPow >= jd.jointPower * 1.80) {
          const leader = GE.getSectMembers(targetSect.id, false).find(m => m.role === '掌门' && !m.isSecludedAncestor);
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
          GE.addLog(ctx.state.year, 'player', `【护宗合击】${p.name}强闯${targetSect.name}领地【${currentTile.name}】，${jd.count} 名守军依托大阵合击迎敌（合击战力 ${GameUtils.formatNumber(jd.jointPower)}）！`);
        } else if (currentTile.type === 'sect' && targetSect.tier === 3 && p.realmIndex >= 6) {
          const anc = GE.getNpcsAtLocation(p.regionId, p.tileIndex).find(n => n.sectId === targetSect.id && n.isSecludedAncestor);
          if (anc) {
            anc.status = '正常';
            guardianIntercept = { originalTarget: npc, guardian: anc };
            npc = anc;
            fn.addChronicle(p.regionId, `【老祖苏醒】${targetSect.name}太上老祖「${anc.name}」因外敌叩山门而出关迎战！`);
          }
        }
      }
    }

    p.unlockedIntel[npc.id] = true;
    const duelOpts = {};
    if (jointDefenseInfo && jointDefenseInfo.count >= 3 && GE.isCombatTileArray(currentTile) && jointDefenseInfo.arrayMult > 1.0) {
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
      fn.addBiography(npc, `险被${p.name}斩杀，损毁替身符逃生并结下死仇。`, true);
      if (npc.sectId) {
        const sect = GE.getSect(npc.sectId);
        sect.affinity = -100; sect.blacklisted = true;
        res.aftermath = `${npc.name}逃走告发，${sect.name}好感度直降 -100！`;
      } else res.aftermath = `${npc.name}损毁替身符逃遁，与你结下死仇！`;
      GE.addLog(ctx.state.year, 'player', `【替身逃脱】${p.name}险些斩杀${npc.name}，却被其替身符逃走！`);
    } else if (res.outcomeType === 'npc_escape') {
      if (!npc.relations.enemyIds.includes('player')) npc.relations.enemyIds.push('player');
      p.npcBonds[npc.id] = -100;
      res.aftermath = `${npc.name}借助遁速法宝逃遁养伤，已视你为死敌。`;
      if (npc.sectId) {
        const sect = GE.getSect(npc.sectId);
        sect.affinity = GameUtils.clamp(sect.affinity - 35, -100, 100);
        if (sect.affinity < -30) sect.blacklisted = true;
      }
    } else if (res.outcomeType === 'player_dead') {
      p.alive = false;
      p.deathReason = p.deathReason || (guardianIntercept ? `强闯${currentTile.name}山门行凶，被护山强者${npc.name}格杀` : `与${npc.name}生死决斗不敌战死`);
      if (ctx.state.lastDeathReport) ctx.state.lastDeathReport.reason = p.deathReason;
      GE.inscribeHallOfFame(p);
      GE.addLog(ctx.state.year, 'danger', `【一代陨落】${p.name}身死道消：${p.deathReason}。`);
    } else if (res.outcomeType === 'player_substitute_escape' || res.outcomeType === 'player_escape') {
      res.aftermath = `你九死一生逃回一命，当前重伤 ${p.injuredYears} 年。`;
    } else if (res.outcomeType === 'suppressed_escape') {
      GE.addLog(ctx.state.year, 'player', `【重伤惨逃】${res.summary}`);
    } else if (!isLethal) {
      GE.addLog(ctx.state.year, 'player', `【以武会友】${res.summary}`);
    }

    p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));
    enrichLatestBattleLog(isLethal ? `生死搏杀 · ${npc.name}` : `切磋论道 · ${npc.name}`, res, false);
    GE.saveToStorage();
    return { ok: true, res };
  }

  function challengeSaintChild() {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!p.sectId) return { ok: false, msg: '你尚无所属宗门。' };
    if (p.role !== '弟子') return { ok: false, msg: `你已贵为本宗${p.role}，圣子之位仅限弟子角逐！` };
    const sect = GE.getSect(p.sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门已不存在。' };
    if (!sect.saintChildId) return { ok: false, msg: (sect.saintCooldown || 0) > 0 ? `宗门圣子虚位以待（冷却尚余 ${sect.saintCooldown} 年）。` : '当前尚无现任圣子可挑战。' };
    if (sect.saintChildId === 'player') return { ok: false, msg: '你已是本宗当代圣子！' };
    const saintNpc = GE.getNpcById(sect.saintChildId);
    if (!saintNpc) { sect.saintChildId = null; return { ok: false, msg: '现任圣子已离世。' }; }
    if (!GE.isSameLocation(p, saintNpc) && (p.regionId !== sect.regionId || p.tileIndex !== sect.homeTileIndex)) {
      return { ok: false, msg: `需抵达本宗山门或【${saintNpc.name}】所在地块方可挑战圣子！` };
    }

    const battleRes = resolveDuel(p, saintNpc, false);
    addCombatInsight(10);
    if (!p.alive) {
      GE.saveToStorage();
      return { ok: true, enemy: saintNpc, res: battleRes };
    }
    if (battleRes.winner && battleRes.winner.id === 'player') {
      sect.saintChildId = 'player';
      battleRes.aftermath = `技压群雄！你击败${saintNpc.name}，正式夺得【${sect.name}当代圣子】之位（享双倍分红与破境+10%加成）！`;
      fn.addBiography(p, `于${sect.name}公开挑战击败${saintNpc.name}，夺得当代【圣子】尊位！`, true);
      GE.addLog(ctx.state.year, 'player', `【夺得圣子】${p.name}击败同门${saintNpc.name}，加冕${sect.name}当代圣子！`);
    } else {
      battleRes.aftermath = `惜败于现任圣子${saintNpc.name}手下，再接再厉。`;
    }
    p.peakCombatPower = Math.max(p.peakCombatPower || 0, calcCombatPower(p));
    enrichLatestBattleLog(`挑战当代圣子 · ${saintNpc.name}`, battleRes, false);
    GE.saveToStorage();
    return { ok: true, enemy: saintNpc, res: battleRes };
  }

  // ================= 天机分楼 =================

  Object.assign(GE, { getCombatBreakdown, calcCombatPower, getBreakthroughGateCheck, getBreakthroughRate, estimateCombatThreat, getCallForHelpCandidates, computeJointDefenseAtTile, resolveAiSurrenderChoice, playerEngageNpc, challengeSaintChild });
  Object.assign(fn, { addCombatInsight, applyInjury, clearInjury, calcUninjuredPower, resolveDuel, enrichLatestBattleLog, handleSaintChildKilled, handleNpcKilledByPlayer });
})(window.GameEngine);
