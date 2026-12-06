/**
 * =========================================================================
 * NPC/宗门生成工厂、创世、年度推演与闭关 (js/engine/world.js)
 * =========================================================================
 */
(function (GE) {
  const ctx = GE._ctx;
  const fn = GE._fn;

  function rollNpcEquipTier(realmIndex, kind = 'gongfa') {
    const r = Math.random();
    if (realmIndex >= 7) return r < 0.30 ? 4 : 3;                      // 大乘：30% 仙品，70% 玄品
    if (realmIndex === 6) return r < 0.05 ? 4 : (r < 0.75 ? 3 : 2);    // 合体：5% 仙品，70% 玄品，25% 宝品
    if (realmIndex === 5) return r < 0.45 ? 3 : 2;                     // 炼虚：45% 玄品，55% 宝品（0 仙品）
    if (realmIndex === 4) return r < 0.05 ? 3 : (r < 0.80 ? 2 : 1);    // 化神：5% 玄品，75% 宝品，20% 灵品（0 仙品）
    if (realmIndex === 3) return r < 0.45 ? 2 : 1;                     // 元婴：45% 宝品，55% 灵品（0 玄/仙）
    if (realmIndex === 2) return r < (kind === 'fabao' ? 0.85 : 0.75) ? 1 : 0; // 结丹：普及灵品
    if (realmIndex === 1) return r < (kind === 'fabao' ? 0.25 : 0.20) ? 1 : 0; // 筑基：少量灵品，主凡品
    return 0;                                                          // 炼气：仅限凡品
  }

  function getAliveNameSet() {
    const set = new Set();
    if (!ctx.state) return set;
    if (ctx.state.player && ctx.state.player.alive && ctx.state.player.name) set.add(ctx.state.player.name);
    for (const n of (ctx.state.npcs || [])) if (n && n.name) set.add(n.name);
    for (const r of (ctx.state.rogueNpcs || [])) if (r && r.name) set.add(r.name);
    return set;
  }

  function createNpc({
    sectId = null, realmIndex = 0, subStage = 0, age = null, role = null,
    customMorality = null, customLoyalty = null, regionId = null, tileIndex = null,
    forcedRootTier = null, isSecludedAncestor = false, gender = null
  }) {
    const sect = sectId ? GE.getSect(sectId) : null;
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
      else { const rr = fn.getRandomRogueLocation(); locRegion = rr.regionId; locTile = rr.tileIndex; }
    }

    const gfTier = rollNpcEquipTier(realmIndex, 'gongfa');
    const fbHoldChance = realmIndex === 0 ? 0.35 : (realmIndex === 1 ? 0.55 : 0.85);
    const fbTier = rollNpcEquipTier(realmIndex, 'fabao');
    const spiritRoot = GE.createSpiritRoot(forcedRootTier);
    const npc = {
      id: GameUtils.nextId('npc'),
      isPlayer: false,
      gender: finalGender,
      name: GameUtils.genName(finalGender, ctx.state ? getAliveNameSet() : null),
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
      homeAnchor: sectId ? { regionId: locRegion, tileIndex: locTile } : null,
      transit: null,
      gongfa: Math.random() < 0.88 ? GE.createGongfa(gfTier) : null,
      fabao: Math.random() < fbHoldChance ? GE.createFabao(fbTier) : null,
      relations: { masterId: null, apprenticeIds: [], spouseId: null, spouseIds: [], enemyIds: [] },
      biography: [], lastGiftYear: 0, lastTalkYear: 0, lastSparYear: 0, lastTeachYear: 0
    };

    if (sect) fn.addBiography(npc, `以【${spiritRoot.name}】资质在${sect.name}修行，历任${npc.role}。`, true);
    else fn.addBiography(npc, `以【${spiritRoot.name}】散修之身行走${GE.getRegionConfig(locRegion).name}。`, true);
    if (ctx.state) fn.registerKnownName(npc);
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
      recruitPolicy: fn.defaultRecruitPolicy(regionCfg.sectTier),
      vault: fn.defaultSectVault(regionCfg.sectTier, true),
      halls: fn.defaultSectHalls()
    };
  }

  function populateSectNpcs(sect) {
    if (sect.tier === 1) {
      ctx.state.npcs.push(createNpc({ sectId: sect.id, realmIndex: 3, subStage: GameUtils.randInt(0, 2), customLoyalty: GameUtils.randInt(68, 95), forcedRootTier: Math.random() < 0.4 ? 'yi' : 'zhen' }));
      for (let i = 0; i < 3; i++) ctx.state.npcs.push(createNpc({ sectId: sect.id, realmIndex: 2, subStage: GameUtils.randInt(0, 2) }));
      for (let i = 0; i < 8; i++) ctx.state.npcs.push(createNpc({ sectId: sect.id, realmIndex: Math.random() < 0.6 ? 0 : 1, subStage: GameUtils.randInt(0, 3) }));
    } else if (sect.tier === 2) {
      ctx.state.npcs.push(createNpc({ sectId: sect.id, realmIndex: 4, subStage: GameUtils.randInt(1, 2), customLoyalty: GameUtils.randInt(70, 96), forcedRootTier: Math.random() < 0.45 ? 'tian' : 'yi' }));
      for (let i = 0; i < 5; i++) ctx.state.npcs.push(createNpc({ sectId: sect.id, realmIndex: 3, subStage: GameUtils.randInt(0, 2) }));
      for (let i = 0; i < 10; i++) ctx.state.npcs.push(createNpc({ sectId: sect.id, realmIndex: Math.random() < 0.55 ? 2 : 1, subStage: GameUtils.randInt(0, 3) }));
    } else {
      ctx.state.npcs.push(createNpc({ sectId: sect.id, realmIndex: Math.random() < 0.6 ? 6 : 7, subStage: GameUtils.randInt(0, 1), role: '太上老祖', customLoyalty: 100, forcedRootTier: 'tian', isSecludedAncestor: true }));
      ctx.state.npcs.push(createNpc({ sectId: sect.id, realmIndex: 5, subStage: GameUtils.randInt(0, 2), customLoyalty: GameUtils.randInt(72, 95), forcedRootTier: 'tian' }));
      for (let i = 0; i < 5; i++) ctx.state.npcs.push(createNpc({ sectId: sect.id, realmIndex: Math.random() < 0.65 ? 4 : 3, subStage: GameUtils.randInt(0, 2) }));
      for (let i = 0; i < 11; i++) ctx.state.npcs.push(createNpc({ sectId: sect.id, realmIndex: Math.random() < 0.65 ? 2 : 1, subStage: GameUtils.randInt(0, 3) }));
    }
    fn.rerankSect(sect.id, true);
  }

  function balanceSameTierSects() {
    for (const tier of [1, 2, 3]) {
      const group = ctx.state.sects.filter(s => s.tier === tier);
      if (group.length < 2) continue;
      for (let iter = 0; iter < 50; iter++) {
        group.sort((a, b) => GE.getSectConventionalPower(b.id) - GE.getSectConventionalPower(a.id));
        const strongest = group[0], weakest = group[group.length - 1];
        const maxP = GE.getSectConventionalPower(strongest.id), minP = GE.getSectConventionalPower(weakest.id);
        if (minP > 0 && maxP <= minP * 1.25) break;
        const weakMems = GE.getSectMembers(weakest.id, false).filter(m => !m.isSecludedAncestor).sort((a, b) => GE.calcCombatPower(b) - GE.calcCombatPower(a));
        const wTarget = weakMems[iter % Math.min(4, weakMems.length)];
        if (wTarget) {
          if (wTarget.subStage < 3) wTarget.subStage += 1;
          else if (wTarget.physique < 1.38) wTarget.physique = Number(Math.min(1.40, wTarget.physique + 0.08).toFixed(2));
        }
        const strongMems = GE.getSectMembers(strongest.id, false).filter(m => !m.isSecludedAncestor).sort((a, b) => GE.calcCombatPower(b) - GE.calcCombatPower(a));
        const sTarget = strongMems[iter % Math.min(4, strongMems.length)];
        if (sTarget) {
          if (sTarget.subStage > 0) sTarget.subStage -= 1;
          else if (sTarget.physique > 0.85) sTarget.physique = Number(Math.max(0.82, sTarget.physique - 0.06).toFixed(2));
        }
      }
      group.forEach(s => fn.rerankSect(s.id, true));
    }
  }

  // ================= 命定宿敌分配 =================
  function assignFatedRival(silent = false) {
    const p = ctx.state.player;
    if (!p.alive) return;
    if (p.fatedRivalId && GE.getNpcById(p.fatedRivalId)) return;

    const all = [...ctx.state.npcs, ...ctx.state.rogueNpcs].filter(n =>
      !n.isSecludedAncestor && n.status !== '秘境中' &&
      n.id !== p.relations.masterId && !GE.isSpouseOf(p, n) &&
      !p.relations.apprenticeIds.includes(n.id) &&
      Math.abs(n.realmIndex - p.realmIndex) <= 1
    );
    if (all.length === 0) return;

    const sameRegion = all.filter(n => n.regionId === p.regionId && (n.morality < 10 || (n.sectId && GE.getSect(n.sectId).aggressiveness >= 50)));
    const pool = sameRegion.length > 0 ? sameRegion : all;
    const rival = pool[GameUtils.randInt(0, pool.length - 1)];
    p.fatedRivalId = rival.id;
    fn.addBiography(p, `与天骄「${rival.name}」针锋相对，结为【命定宿敌】。`, true);
    fn.addBiography(rival, `视「${p.name}」为平生大敌，立誓争锋高下。`, true);
    if (!silent) {
      GE.addLog(ctx.state.year, 'player', `【命定宿敌】道途争锋！你与同阶天骄「${rival.name}」（${GameUtils.formatRealm(rival.realmIndex, rival.subStage)}）结为命定宿敌！`);
    }
  }

  // ================= 初始化世界 =================
  function initWorld(charOptions = {}) {
    GameUtils.resetIdSeq();
    const regionConfigs = charOptions.regionConfigs
      ? JSON.parse(JSON.stringify(charOptions.regionConfigs))
      : GE.rollRegionConfigs();

    // 默认推荐出生在最低梯队洲
    const sortedByTier = [...regionConfigs].sort((a, b) => a.regionTier - b.regionTier);
    const startRegionId = charOptions.startRegionId || sortedByTier[0].id;
    const startRegionCfg = regionConfigs.find(r => r.id === startRegionId) || regionConfigs[0];
    const startTileIdx = startRegionCfg.market.idx;

    const chosenRoot = GE.createSpiritRoot(charOptions.rootTier || null);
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
          const vg = isVein ? fn.rollVeinGrade() : null;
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

    ctx.state = {
      version: 7,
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
        daoMarks: 0, julingUsedInSub: false, donateStoneCountYear: 0, contribCashoutYear: 1, contribCashedOutThisYear: 0, nextTribulationYear: 0,
        pills: { pojing_low: 0, pojing_mid: 0, pojing_high: 0, pojing_supreme: 0, wenmai: 0, xisui: 0 },
        secretFatigue: 0, lastWenmaiYear: -10, craftThisYear: false, caveRental: null,
        lastNpcProactiveYear: 0, expeditionId: null, demotedCooldown: 0, lastCallHelpYear: -20,
        bountiesCompleted: 0, activeBounties: [],
        gongfa: GE.createGongfa(0), fabao: null, bag: [],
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
      logs: [], chronicles: [], recentWarReports: [], recentBattleLogs: [], pendingWarReport: null, pendingWarReportQueue: [], lastDeathReport: null, pendingEvent: null,
      version: 8,
      marketStock: [], marketStockByRegion: {}, lastMarketRefreshYear: 1, recentAdventures: [],
      sectTasks: [], lastTaskRefreshYear: 0,
      viewRegionId: startRegionId, selectedTileIndex: startTileIdx
    };
    ctx.historySnapshots = [];
    ctx.state.player.peakCombatPower = GE.calcCombatPower(ctx.state.player);

    fn.registerKnownName(ctx.state.player);
    fn.addBiography(ctx.state.player, `年方十六，携【${chosenRoot.subtypeName}】踏入${startRegionCfg.name}，开启仙途。`, true);

    for (const sect of ctx.state.sects) {
      populateSectNpcs(sect);
      fn.updateSectAggressiveness(sect);
    }
    balanceSameTierSects();

    const initRogueCount = GameConfig.INIT_ROGUE_COUNT || 110;
    for (let i = 0; i < initRogueCount; i++) {
      const rCfg = regionConfigs[i % regionConfigs.length];
      const rr = fn.getRandomRogueLocation(rCfg.id);
      const minR = rCfg.regionTier === 3 ? 2 : (rCfg.regionTier === 2 ? 1 : 0);
      const maxR = rCfg.regionTier === 3 ? 4 : (rCfg.regionTier === 2 ? 3 : 2);
      ctx.state.rogueNpcs.push(createNpc({
        sectId: null, realmIndex: GameUtils.randInt(minR, maxR), subStage: GameUtils.randInt(0, 3),
        regionId: rr.regionId, tileIndex: rr.tileIndex
      }));
    }

    for (const n of ctx.state.npcs) fn.registerKnownName(n);
    for (const r of ctx.state.rogueNpcs) fn.registerKnownName(r);

    // 开局为 6~10 名恶修（善恶 <= -50）挂上天机血榜初始悬赏
    const wantedCount = GameUtils.randInt(6, 10);
    const evilPool = [...ctx.state.rogueNpcs, ...ctx.state.npcs]
      .filter(n => !n.isSecludedAncestor && (n.morality || 0) <= -50)
      .sort(() => Math.random() - 0.5);
    const fallbackEvil = evilPool.length >= wantedCount
      ? evilPool
      : [...ctx.state.rogueNpcs, ...ctx.state.npcs].filter(n => !n.isSecludedAncestor).sort((a, b) => (a.morality || 0) - (b.morality || 0));
    for (let wi = 0; wi < Math.min(wantedCount, fallbackEvil.length); wi++) {
      const wn = fallbackEvil[wi];
      if ((wn.morality || 0) > -50) wn.morality = GameUtils.randInt(-85, -50);
      wn.bounty = GameUtils.randInt(60, 200);
    }

    assignFatedRival(true);
    fn.refreshMarketStock(true);
    GE.rebuildSpatialIndex();

    GE.addLog(1, 'player', `【踏入仙途】${ctx.state.player.name}（${chosenRoot.subtypeName}）现身${startRegionCfg.name}，开启凡人修仙之路。`);
    fn.addChronicle('all', `四大洲天地初开（${regionConfigs.map(r => r.name).join('、')}），【${ctx.state.player.name}】踏入仙途。`);
    GE.saveToStorage();
  }

  // ================= 同洲赶路（按步真实推进，修复遇袭回原点 Bug） & 跨洲传送 =================
  function assignSectGarrisons(sect) {
    if (!sect || !sect.alive) return;
    const allMembers = GE.getSectMembers(sect.id, false);
    if (allMembers.length === 0) return;
    const busyExpIds = new Set();
    for (const exp of (ctx.state.expeditions || [])) {
      if (exp.leaderId) busyExpIds.add(exp.leaderId);
      for (const mid of (exp.memberIds || [])) busyExpIds.add(mid);
    }
    const owned = GE.getSectOwnedTiles(sect.id);
    const outerTiles = owned.filter(o => o.regionId === sect.regionId && o.tileIndex !== sect.homeTileIndex);
    const ownedKeySet = new Set(owned.map(o => `${o.regionId}:${o.tileIndex}`));

    for (const m of allMembers) {
      if (m.transit || m.status === '秘境中' || m.status === '远征中' || m.status === '闭关中' || busyExpIds.has(m.id)) continue;
      if (m.isSecludedAncestor || m.role === '掌门') {
        m.regionId = sect.regionId;
        m.tileIndex = sect.homeTileIndex;
        m.homeAnchor = { regionId: sect.regionId, tileIndex: sect.homeTileIndex };
        continue;
      }
      if (!m.homeAnchor || !ownedKeySet.has(`${m.homeAnchor.regionId}:${m.homeAnchor.tileIndex}`)) {
        m.homeAnchor = { regionId: sect.regionId, tileIndex: sect.homeTileIndex };
        m.regionId = sect.regionId;
        m.tileIndex = sect.homeTileIndex;
      } else {
        m.regionId = m.homeAnchor.regionId;
        m.tileIndex = m.homeAnchor.tileIndex;
      }
    }

    // 异洲失地/断粮自动撤回防卡死 + AI 宗门异洲留守人数控编防破产
    const isPlayerLeader = Boolean(ctx.state.player && ctx.state.player.alive && ctx.state.player.sectId === sect.id && ctx.state.player.role === '掌门');
    const terr = GE.getSectTerritoryBonuses(sect.id);
    const homeCfg = GE.getRegionConfig(sect.regionId);
    const homeUnitTp = (GameConfig.TELEPORT_COST_BY_TIER && GameConfig.TELEPORT_COST_BY_TIER[homeCfg ? (homeCfg.regionTier || 1) : 1]) || 3000;
    const triggerForeignRecall = (npc, reasonTxt) => {
      const recallCost = Math.round(homeUnitTp * 0.8);
      const paid = (sect.treasury || 0) >= recallCost;
      if (paid) sect.treasury -= recallCost;
      else fn.applyInjury(npc, 3);
      npc.transit = {
        targetRegionId: sect.regionId,
        targetTileIndex: sect.homeTileIndex,
        yearsLeft: GameUtils.randInt(2, 3),
        isRecall: true
      };
      npc.status = '跨洲调防中';
      GE.addLog(ctx.state.year, 'sect', `【${reasonTxt}】${sect.name}驻异洲修士「${npc.name}」${paid ? `耗 ${GameUtils.formatNumber(recallCost)} 灵石购买八折回程` : '断粮强渡挂重伤3年'}，正跨洲撤回山门！`, 'minor');
    };
    const foreignByReg = {};
    for (const m of allMembers) {
      if (m.isSecludedAncestor || m.role === '掌门' || m.transit || m.status === '秘境中' || m.status === '闭关中' || busyExpIds.has(m.id)) continue;
      if (m.regionId !== sect.regionId) {
        if (!foreignByReg[m.regionId]) foreignByReg[m.regionId] = [];
        foreignByReg[m.regionId].push(m);
      }
    }
    for (const fRegId of Object.keys(foreignByReg)) {
      const stationed = foreignByReg[fRegId];
      const hasLandHere = owned.some(o => o.regionId === fRegId);
      const regGross = (terr.grossByRegion && terr.grossByRegion[fRegId]) || 0;
      if (!hasLandHere || (sect.fiscalDeficit && (sect.treasury || 0) < 500)) {
        for (const m of stationed) triggerForeignRecall(m, !hasLandHere ? '失地撤防' : '断粮撤防');
        continue;
      }
      if (!isPlayerLeader) {
        const calcAllow = (m) => Math.round(48 * ((GameConfig.REALMS[m.realmIndex || 0] && GameConfig.REALMS[m.realmIndex || 0].priceMult) || 1));
        let sumAllow = stationed.reduce((s, m) => s + calcAllow(m), 0);
        if (sumAllow > regGross * 0.85 && stationed.length > 1) {
          const sortedLow = [...stationed].sort((a, b) => GE.calcCombatPower(a) - GE.calcCombatPower(b));
          for (const excess of sortedLow) {
            if (sumAllow <= regGross * 0.85 || stationed.length <= 1) break;
            sumAllow -= calcAllow(excess);
            triggerForeignRecall(excess, '异洲裁冗回师');
          }
        }
      }
    }

    if (outerTiles.length === 0) return;

    const homeMinKeep = Math.ceil(allMembers.length * 0.40);
    const idlePool = allMembers.filter(m => !m.isSecludedAncestor && !m.transit && m.role !== '掌门' && m.status !== '秘境中' && m.status !== '远征中' && m.status !== '闭关中' && !busyExpIds.has(m.id));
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
          lead.homeAnchor = { regionId: sect.regionId, tileIndex: ot.tileIndex };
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
          pick.homeAnchor = { regionId: sect.regionId, tileIndex: ot.tileIndex };
          maxMovable--;
        }
      }
    }
  }

  function stepOneYear(options = {}) {
    const p = ctx.state.player;
    if (!p.alive) return { interrupted: true, reason: 'dead' };
    if (!options.skipSnapshot) fn.recordHistorySnapshot();
    const activityMode = options.activityMode || (options.isExpeditionYear ? 'expedition' : 'idle');
    const effMode = options.isExpeditionYear ? 'expedition' : activityMode;

    ctx.state.year += 1;
    p.exploredThisYear = false;
    p.craftThisYear = false;
    p.teachCountThisYear = 0;
    p.donateStoneCountYear = 0;
    p.contribCashoutYear = ctx.state.year;
    p.contribCashedOutThisYear = 0;
    if (p.nemesisCooldown > 0) p.nemesisCooldown -= 1;
    if (p.oppressionCooldown > 0) p.oppressionCooldown -= 1;
    if ((p.demotedCooldown || 0) > 0) p.demotedCooldown -= 1;
    if ((p.realmExclusionYears || 0) > 0) p.realmExclusionYears -= 1;
    if (!options.freezeSecretFatigue && (p.secretFatigue || 0) > 0) p.secretFatigue = Math.max(0, p.secretFatigue - 1);
    if (p.realmIndex >= 4 && !p.nextTribulationYear) {
      p.nextTribulationYear = ctx.state.year + (p.realmIndex >= 6 ? 1000 : 400);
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
          fn.graduateChildToNpc(ch);
        } else {
          remainingKids.push(ch);
        }
      }
      p.children = remainingKids;
    }
    if (Array.isArray(p.childNpcIds) && p.childNpcIds.length > 0) {
      for (const cId of p.childNpcIds) {
        const cNpc = GE.getNpcById(cId);
        if (cNpc && Math.random() < 0.15) {
          const giftStones = Math.max(10, Math.round((15 + cNpc.realmIndex * 25) * GameConfig.REALMS[cNpc.realmIndex].priceMult * 0.12));
          p.spiritStones += giftStones;
          p.npcBonds[cId] = Math.min(100, (p.npcBonds[cId] !== undefined ? p.npcBonds[cId] : 60) + 1);
          GE.addLog(ctx.state.year, 'player', `【子嗣孝敬】已成材子嗣「${cNpc.name}」差人送来孝敬灵石 ${giftStones} 枚！`);
        }
      }
    }

    // 1. 主角年龄与寿元
    p.age += 1;
    if (p.age >= p.lifespan) {
      p.alive = false; p.deathReason = '寿元耗尽，坐化归尘';
      fn.recordDeathReport({ killerName: '岁月天寿', killerRealmText: GameUtils.formatRealm(p.realmIndex, p.subStage), killerSectName: '大限将至', reason: p.deathReason });
      fn.addBiography(p, `寿元耗尽（${p.age}/${p.lifespan}年），坐化归尘。`, true);
      GE.addLog(ctx.state.year, 'danger', `【寿终正寝】${p.name}寿元耗尽（${p.age}/${p.lifespan}年），安然坐化。`);
      GE.inscribeHallOfFame(p);
      if (!options.skipSave) GE.saveToStorage();
      return { interrupted: true, reason: 'dead' };
    }

    if (p.injuredYears > 0) {
      p.injuredYears -= 1;
      if (p.injuredYears <= 0) fn.clearInjury(p);
    }

    if (p.morality < -60) p.bounty = (p.bounty || 0) + 8;
    else if (p.morality >= 0 && (p.bounty || 0) > 0) p.bounty = Math.max(0, p.bounty - 3);

    // 2. 年俸产出（与 getPlayerYearlyProjection 共用同一套底层纯函数计算）
    const playerSect = p.sectId ? GE.getSect(p.sectId) : null;
    const yearlyProj = fn.computePlayerYearlyEconomyAndCult(effMode);
    p.spiritStones += yearlyProj.stoneIncome;

    // 散修/租用洞府年租扣除
    if (p.caveRental) {
      const rCost = yearlyProj.caveCost;
      if (p.spiritStones >= rCost) {
        p.spiritStones -= rCost;
      } else {
        GE.addLog(ctx.state.year, 'player', `【洞府欠租】灵石不足以支付「${p.caveRental.name}」年租（${rCost}灵石），洞府已被收回。`);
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
        const gfGap = p.gongfa ? GE.getGongfaTierGap(p, p.gongfa) : 0;
        const gain = yearlyProj.expGain;
        const prevSub = p.subStage;
        fn.addPlayerExp(gain);
        if (prevSub < 3 && p.subStage === 3) justHitBottleneck = true;
        if (effMode === 'seclusion' && gfGap >= 1 && Math.random() < 0.15 * gfGap) {
          const injYr = GameUtils.randInt(1, 2);
          fn.applyInjury(p, injYr);
          let daoNote = '';
          if (gfGap >= 2 && Math.random() < 0.35) {
            p.daoInjury = (p.daoInjury || 0) + 1;
            daoNote = '，更伤及道基（道伤 +1）';
          }
          GE.addLog(ctx.state.year, 'danger', `【超阶功法反噬】${p.name}强修「${p.gongfa.name}」闭关行气走火入魔，重伤 ${injYr} 年${daoNote}！`);
        }
      }
      if (effMode === 'seclusion') p.combatInsight = Math.max(0, (p.combatInsight || 0) - 2);
    } else {
      p.lowStoneSlowdown = false;
    }
    p.peakCombatPower = Math.max(p.peakCombatPower || 0, GE.calcCombatPower(p));

    // 4. 构建单次 O(N) 空间哈希索引
    GE.rebuildSpatialIndex();

    // 5. 四大洲灵气抽取与自然回复 + 周期性地脉灵潮喷涌
    const auraDrawByRegion = {};
    for (const r of ctx.state.regionConfigs) auraDrawByRegion[r.id] = 0;
    for (const n of ctx.state.npcs) {
      const draw = GameConfig.REALMS[n.realmIndex].auraDraw || 0;
      auraDrawByRegion[n.regionId] = (auraDrawByRegion[n.regionId] || 0) + (n.isSecludedAncestor ? Math.floor(draw * 0.5) : draw);
    }
    for (const r of ctx.state.rogueNpcs) {
      auraDrawByRegion[r.regionId] = (auraDrawByRegion[r.regionId] || 0) + (GameConfig.REALMS[r.realmIndex].auraDraw || 0);
    }
    if (p.alive) auraDrawByRegion[p.regionId] = (auraDrawByRegion[p.regionId] || 0) + (GameConfig.REALMS[p.realmIndex].auraDraw || 0);

    for (const rCfg of ctx.state.regionConfigs) {
      const regen = Math.round(rCfg.auraMax * 0.095);
      const rawDraw = auraDrawByRegion[rCfg.id] || 0;
      const draw = rCfg.inDecline ? Math.round(rawDraw * 0.60) : rawDraw;
      rCfg.auraCurrent = GameUtils.clamp(rCfg.auraCurrent + regen - draw, 0, rCfg.auraMax);
      const ratio = rCfg.auraCurrent / rCfg.auraMax;
      if (!rCfg.inDecline && ratio < 0.30) {
        rCfg.inDecline = true;
        fn.addChronicle(rCfg.id, `【灵气衰微】${rCfg.name}高阶修士林立抽取过度，灵气跌破三成步入衰微期！`);
      } else if (rCfg.inDecline && ratio >= 0.45) {
        rCfg.inDecline = false;
        fn.addChronicle(rCfg.id, `【灵气回暖】${rCfg.name}天地灵机重新充盈，走出衰微期！`);
      }

      // 秘境稀疏泊松孕育百年仙品与千年补天丹
      if (!rCfg.secretTreasures) rCfg.secretTreasures = { xianItems: 0, xisuiPills: 0 };
      const auraFactor = Math.max(0.25, rCfg.auraCurrent / Math.max(1, rCfg.auraMax));
      if (rCfg.secretTreasures.xianItems < 2 && Math.random() < (1 / 600) * auraFactor) {
        rCfg.secretTreasures.xianItems += 1;
        const omenMsg = `【异宝出世天象】${rCfg.name}·${rCfg.secret.name}深处仙光冲霄，历经百年地脉孕育出 1 件全新【仙品】至宝（三/四层可寻）！`;
        GE.addLog(ctx.state.year, 'break', omenMsg);
        fn.addChronicle(rCfg.id, omenMsg);
      }
      if (rCfg.secretTreasures.xisuiPills < 1 && Math.random() < (1 / 2400) * auraFactor) {
        rCfg.secretTreasures.xisuiPills += 1;
        const omenMsg = `【异宝出世天象】${rCfg.name}·${rCfg.secret.name}天地紫气汇聚千载，竟孕育出一颗逆天【洗髓灵液 / 补天丹】（三/四层可夺）！`;
        GE.addLog(ctx.state.year, 'break', omenMsg);
        fn.addChronicle(rCfg.id, omenMsg);
      }
    }

    if (ctx.state.year >= ctx.state.nextTideYear) {
      ctx.state.nextTideYear = ctx.state.year + GameUtils.randInt(260, 420);
      if (Math.random() < 0.35 || ctx.state.regionConfigs.some(r => r.inDecline)) {
        const declined = ctx.state.regionConfigs.filter(r => r.inDecline).sort((a, b) => (a.auraCurrent / a.auraMax) - (b.auraCurrent / b.auraMax));
        const targetReg = declined.length > 0
          ? declined[0]
          : ctx.state.regionConfigs[GameUtils.randInt(0, ctx.state.regionConfigs.length - 1)];
        targetReg.auraCurrent = Math.min(targetReg.auraMax, targetReg.auraCurrent + Math.round(targetReg.auraMax * 0.50));
        if (targetReg.auraCurrent / targetReg.auraMax >= 0.45) targetReg.inDecline = false;

        // 升级 1 格无主荒野为新灵脉
        const regTiles = GE.getRegionTiles(targetReg.id);
        const wildCandidates = [];
        regTiles.forEach((t, i) => { if (t.type === 'wild' && !t.owner) wildCandidates.push(i); });
        if (wildCandidates.length > 0) {
          const wIdx = wildCandidates[GameUtils.randInt(0, wildCandidates.length - 1)];
          const vg = fn.rollVeinGrade();
          regTiles[wIdx].type = 'vein';
          regTiles[wIdx].name = GameConfig.REGION_LEXICON.veinNames[GameUtils.randInt(0, GameConfig.REGION_LEXICON.veinNames.length - 1)];
          regTiles[wIdx].veinGrade = vg.grade;
          regTiles[wIdx].veinGradeLabel = vg.gradeLabel;
          regTiles[wIdx].veinMult = vg.mult;
        }
        const tideMsg = `【地脉灵潮喷涌】${targetReg.name}地底灵脉喷涌，灵气恢复 50% 且滋生出新灵脉！`;
        GE.addLog(ctx.state.year, 'sect', tideMsg);
        fn.addChronicle(targetReg.id, tideMsg);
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

      const npcSpouse = npc.relations.spouseId && npc.relations.spouseId !== 'player' ? GE.getNpcById(npc.relations.spouseId) : null;
      const npcApprentices = (npc.relations.apprenticeIds || []).filter(id => id !== 'player' && GE.getNpcById(id));
      if (!isSpouse && npcSpouse) return;
      if (!isSpouse && !isApprentice && npcApprentices.length > 0) return;

      const estStones = Math.max(0, Math.round((npc.spiritStones || 0) * 0.50));
      npc.spiritStones = Math.max(0, (npc.spiritStones || 0) - estStones);
      p.spiritStones += estStones;
      let bestItem = null;
      if (npc.fabao && npc.gongfa) bestItem = npc.fabao.tier >= npc.gongfa.tier ? npc.fabao : npc.gongfa;
      else bestItem = npc.fabao || npc.gongfa || null;
      if (bestItem) fn.addToPlayerBag(bestItem);

      const relLabel = isSpouse ? '道侣' : (isMaster ? '师尊' : (isApprentice ? '亲传弟子' : '至交'));
      const itemTxt = bestItem ? `与最高品阶遗宝 <b>[${bestItem.gradeName}] ${bestItem.name}</b>` : '';
      fn.addBiography(p, `承接${relLabel}【${npc.name}】临终托付遗产。`, true);
      GE.addLog(ctx.state.year, 'player', `【临终托付】${relLabel}${npc.name}坐化前将 ${estStones} 灵石${bestItem ? `及${bestItem.gradeName}${bestItem.name}` : ''}托付予${p.name}！`);
      inheritanceEvents.push({
        npcName: npc.name, relLabel, stones: estStones, item: bestItem,
        msg: `你的${relLabel}「${npc.name}」大限坐化，临终托付 <b>${estStones} 灵石</b>${itemTxt}由你继承！`
      });
    };

    const regionById = {};
    for (const rc of ctx.state.regionConfigs) regionById[rc.id] = rc;
    const sectById = {};
    const sectTerrCache = {};
    const sectHallCache = {};
    const sectEconCache = {};
    for (const s of ctx.state.sects) {
      sectById[s.id] = s;
      if (s.alive) {
        sectHallCache[s.id] = GE.getSectHallBonuses(s);
        sectTerrCache[s.id] = GE.getSectTerritoryBonuses(s.id);
        sectEconCache[s.id] = GE.getSectEconomyBreakdown(s.id);
      }
    }
    const npcByIdMap = {};
    for (const n of ctx.state.npcs) npcByIdMap[n.id] = n;
    for (const n of ctx.state.rogueNpcs) npcByIdMap[n.id] = n;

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
          GE.addLog(ctx.state.year, 'break', `【坐化归尘】${sectObj ? `${sectObj.name}${npc.role}` : '散修'}${npc.name}（${GameUtils.formatRealm(npc.realmIndex, npc.subStage)}）大限坐化。`, npc.realmIndex >= 3 ? 'major' : 'minor');
          checkDeathbedInheritance(npc);
          deadOnAgeIds.push(npc.id);
          continue;
        }

        if (npc.isSecludedAncestor) {
          // 圣地太上老祖在大乘大圆满时极低概率飞升离界，留出高位生态位
          if (npc.realmIndex === GameConfig.REALMS.length - 1 && npc.subStage === 3 && Math.random() < 0.0005) {
            const ascSect = sectById[npc.sectId];
            fn.addChronicle(npc.regionId, `【老祖飞升】${ascSect ? ascSect.name : ''}太上老祖「${npc.name}」历万载清修，终引天劫白日飞升！`);
            deadOnAgeIds.push(npc.id);
            continue;
          }
          survivors.push(npc);
          continue;
        }

        const sectObj = npc.sectId ? sectById[npc.sectId] : null;
        const sectTerr = sectObj ? (sectTerrCache[sectObj.id] || GE.getSectTerritoryBonuses(sectObj.id)) : null;
        const sectEcon = (sectObj && sectObj.alive) ? (sectEconCache[sectObj.id] || GE.getSectEconomyBreakdown(sectObj.id)) : null;
        let npcReg = regionById[npc.regionId] || GE.getRegionConfig(npc.regionId);

        // 宗门财政赤字导致低忠诚成员叛离为散修（12%/年）
        if (!isRoguePool && sectObj && sectObj.fiscalDeficit && (npc.loyalty || 50) < 40 && npc.role !== '掌门' && !npc.isPlayer && Math.random() < 0.12) {
          const oldSectName = sectObj.name;
          if (sectObj.saintChildId === npc.id) sectObj.saintChildId = null;
          npc.formerSectTitle = oldSectName;
          npc.sectId = null;
          npc.role = '散修';
          npc.sectContribution = 0;
          const rr = fn.getRandomRogueLocation(npc.regionId);
          npc.regionId = rr.regionId;
          npc.tileIndex = rr.tileIndex;
          fn.addBiography(npc, `因【${oldSectName}】财政枯竭赤字，离宗化为散修。`, false);
          if (oldSectName === (p.sectId ? (sectById[p.sectId] && sectById[p.sectId].name) : '') || npc.realmIndex >= 3) {
            GE.addLog(ctx.state.year, 'sect', `【赤字离心】${oldSectName}财政赤字停发奉养，${npc.name}叛离宗门流落坊市！`);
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
            else { const rr = fn.getRandomRogueLocation(npc.regionId); npc.regionId = rr.regionId; npc.tileIndex = rr.tileIndex; }

            const riskMult = sectObj ? sectObj.secretRiskMult : 1.0;
            const daoRisk = (npc.daoInjury || 0) > 0 && npc.realmIndex >= 3 ? 0.24 : 0.10;
            if (Math.random() < daoRisk * riskMult) {
              GE.addLog(ctx.state.year, 'break', `【秘境陨落】${sectObj ? sectObj.name : '散修'}${npc.name}于秘境陨落。`);
              deadOnAgeIds.push(npc.id);
              continue;
            } else if (Math.random() < 0.25 * riskMult) {
              fn.applyInjury(npc, 2);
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
                    GE.addLog(ctx.state.year, 'secret', `【秘境奇珍】${sectObj ? sectObj.name : '散修'}${npc.name}自${npcReg.name}秘境夺得「洗髓丹」，当场吞服尽消一道暗疾！`);
                  } else if (sectObj && sectObj.alive) {
                    const v = GE.ensureSectVault(sectObj);
                    v.pills.xisui = (v.pills.xisui || 0) + 1;
                    npc.sectContribution += GE.getSectExchangeCost(sectObj, 'pill', 'xisui');
                    GE.addLog(ctx.state.year, 'secret', `【秘境奇珍】${sectObj.name}${npc.name}自秘境携回「洗髓丹」上缴宗门宝库！`);
                  } else {
                    npc.spiritStones += GE.getXisuiDynamicPrice();
                    GE.addLog(ctx.state.year, 'secret', `【秘境奇珍】散修${npc.name}于${npcReg.name}秘境觅得「洗髓丹」变卖换取海量灵石！`);
                  }
                } else if (npcReg.secretTreasures.xianItems > 0 && Math.random() < 0.45) {
                  npcReg.secretTreasures.xianItems -= 1;
                  claimedSecretTreasure = true;
                  const xItem = Math.random() < 0.5 ? GE.createGongfa(2) : GE.createFabao(2);
                  if (xItem.kind === 'gongfa' && (!npc.gongfa || npc.gongfa.tier < 2)) {
                    npc.gongfa = xItem;
                    GE.addLog(ctx.state.year, 'secret', `【秘境夺宝】${sectObj ? sectObj.name : '散修'}${npc.name}自${npcReg.name}秘境夺得仙品功法【${xItem.name}】！`);
                  } else if (xItem.kind === 'fabao' && (!npc.fabao || npc.fabao.tier < 2)) {
                    npc.fabao = xItem;
                    GE.addLog(ctx.state.year, 'secret', `【秘境夺宝】${sectObj ? sectObj.name : '散修'}${npc.name}自${npcReg.name}秘境夺得仙品法宝【${xItem.name}】！`);
                  } else if (sectObj && sectObj.alive) {
                    const v = GE.ensureSectVault(sectObj);
                    v.items.push(xItem);
                    npc.sectContribution += GE.getSectExchangeCost(sectObj, 'item', xItem);
                    GE.addLog(ctx.state.year, 'secret', `【秘境献宝】${sectObj.name}${npc.name}将秘境所得仙品【${xItem.name}】献入宗门宝库！`);
                  } else {
                    npc.spiritStones += GE.getXianItemDynamicPrice();
                  }
                }
              }

              if (!claimedSecretTreasure) {
                if ((npc.daoInjury || 0) > 0 && Math.random() < 0.08) npc.daoInjury -= 1;
                if (Math.random() < 0.25) {
                  const lootTier = npc.realmIndex >= 2 ? 1 : 0;
                  const newFb = GE.createFabao(lootTier);
                  if (!npc.fabao || newFb.tier > npc.fabao.tier) npc.fabao = newFb;
                  else if (sectObj && sectObj.alive && lootTier >= 1 && GE.ensureSectVault(sectObj).items.length < 30) {
                    GE.ensureSectVault(sectObj).items.push(newFb);
                  }
                }
              }
            }
          }
        } else if (npc.transit) {
          if (npc.injuredYears > 0) {
            npc.injuredYears -= 1;
            if (npc.injuredYears <= 0) fn.clearInjury(npc);
          }
          npc.transit.yearsLeft = (npc.transit.yearsLeft || 1) - 1;
          if (npc.transit.yearsLeft <= 0) {
            const tr = npc.transit;
            npc.regionId = tr.targetRegionId;
            npc.tileIndex = tr.targetTileIndex;
            npc.homeAnchor = { regionId: tr.targetRegionId, tileIndex: tr.targetTileIndex };
            npc.transit = null;
            if (!tr.isRecall && (npc.realmIndex || 0) === 2) fn.applyInjury(npc, 2);
            npc.status = npc.injuredYears > 0 ? '重伤' : '正常';
            npcReg = regionById[npc.regionId] || GE.getRegionConfig(npc.regionId);
            GE.addLog(ctx.state.year, 'sect', `【调防落地】${sectObj ? sectObj.name : ''}修士「${npc.name}」抵达${npcReg ? npcReg.name : ''}·【${(GE.getTile(npc.regionId, npc.tileIndex) || {}).name || '驻地'}】履新！`, 'minor');
          } else {
            npc.status = '跨洲调防中';
          }
          survivors.push(npc);
          continue;
        } else {
          if (npc.injuredYears > 0) {
            npc.injuredYears -= 1;
            if (npc.injuredYears <= 0) fn.clearInjury(npc);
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
              const richRegs = ctx.state.regionConfigs.filter(rc => rc.regionTier >= targetMinTier);
              const dstReg = richRegs.length > 0 ? richRegs[GameUtils.randInt(0, richRegs.length - 1)] : null;
              if (dstReg) {
                const rr = fn.getRandomRogueLocation(dstReg.id);
                npc.regionId = rr.regionId; npc.tileIndex = rr.tileIndex;
                npcReg = dstReg;
              }
            } else if (Math.random() < 0.20) {
              const rr = fn.getRandomRogueLocation(npc.regionId);
              npc.regionId = rr.regionId; npc.tileIndex = rr.tileIndex;
            }
          }

          // 2. 四步理性行为决策树
          const isSectHighRole = Boolean(sectObj && sectObj.alive && (npc.role === '太上长老' || npc.role === '长老' || sectObj.saintChildId === npc.id));
          const vault = (sectObj && sectObj.alive) ? GE.ensureSectVault(sectObj) : null;

          // 第①步：疗伤消道伤优先
          if (!inSeclusion && (npc.daoInjury || 0) > 0) {
            if (npc.realmIndex <= 3) {
              const wmContrib = sectObj ? GE.getSectExchangeCost(sectObj, 'pill', 'wenmai') : 999999;
              if (vault && (vault.pills.wenmai || 0) > 0 && (isSectHighRole || npc.sectContribution >= wmContrib)) {
                vault.pills.wenmai -= 1;
                if (!isSectHighRole) npc.sectContribution -= wmContrib;
                npc.daoInjury = Math.max(0, npc.daoInjury - 1);
              } else if (npc.spiritStones >= 1800) {
                npc.spiritStones -= 1800;
                npc.daoInjury = Math.max(0, npc.daoInjury - 1);
              }
            } else {
              const xsContrib = sectObj ? GE.getSectExchangeCost(sectObj, 'pill', 'xisui') : 999999;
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
              if (npc.injuredYears <= 0) fn.clearInjury(npc);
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
                it && GE.isItemElementMatched(npc, it) &&
                ((it.kind === 'gongfa' && (!npc.gongfa || it.tier > npc.gongfa.tier)) ||
                 (it.kind === 'fabao' && (!npc.fabao || it.tier > npc.fabao.tier) && it.tier <= Math.min(2, Math.floor(npc.realmIndex / 2) + 1)))
              );
              if (matchIdx >= 0) {
                const claimed = vault.items.splice(matchIdx, 1)[0];
                if (claimed.kind === 'gongfa') npc.gongfa = claimed;
                else npc.fabao = claimed;
                GE.addLog(ctx.state.year, 'sect', `【宝库授器】${sectObj.name}${npc.role}「${npc.name}」自宗门宝库领用契合${claimed.gradeName}${claimed.kind === 'gongfa' ? '功法' : '法宝'}【${claimed.name}】！`, 'minor');
              }
            }
          }
          if (!inSeclusion && !didWorkThisYear && npc.status === '正常') {
            const desiredTier = npc.realmIndex >= 2 ? 1 : 0;
            const marketGearCost = desiredTier === 1 ? 6000 : 500;
            if ((!npc.gongfa || npc.gongfa.tier < desiredTier) && npc.spiritStones >= marketGearCost) {
              npc.spiritStones -= marketGearCost;
              npc.gongfa = GE.createGongfa(desiredTier);
            } else if ((!npc.fabao || npc.fabao.tier < desiredTier) && npc.spiritStones >= marketGearCost) {
              npc.spiritStones -= marketGearCost;
              npc.fabao = GE.createFabao(desiredTier);
            }

            if (npc.subStage >= 2 && npc.pojingCount < 1 && npc.realmIndex < GameConfig.REALMS.length - 1) {
              const pKey = GE.getPojingKeyForRealm(npc.realmIndex);
              const pContrib = sectObj ? GE.getSectExchangeCost(sectObj, 'pill', pKey) : 999999;
              const pPrice = fn.getPillMarketPriceForVault(pKey);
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
            const sectHallB = sectObj ? (sectHallCache[sectObj.id] || GE.getSectHallBonuses(sectObj)) : null;
            const arrayCultMult = (sectObj && !sectObj.arrayShattered) ? (1 + ((sectObj.arrayLevel || 1) - 1) * 0.02) : 1.0;
            const cultMult = (sectObj && !sectObj.fiscalDeficit)
              ? (sectObj.cultSpeedMult * arrayCultMult * (1 + sectTerr.cultBonus + (sectHallB ? sectHallB.yanwuCultBonus : 0)))
              : 1.0;
            const rootMult = npc.spiritRoot ? npc.spiritRoot.cultMult : 1.0;
            const npcGfGap = npc.gongfa ? GE.getGongfaTierGap(npc, npc.gongfa) : 0;
            const gfElemBonus = (npc.gongfa && GE.isItemElementMatched(npc, npc.gongfa)) ? 0.20 : 0;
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
                  fn.addChronicle(npc.regionId, `【白日飞升】${sectObj ? sectObj.name : '散修'}巨擘「${npc.name}」渡劫功成，飞升仙界！`);
                  GE.addLog(ctx.state.year, 'break', `【白日飞升】${npc.name}渡过九霄天劫，飞升离界！`);
                  deadOnAgeIds.push(npc.id);
                  continue;
                } else if (ascRoll < 0.80) {
                  GE.addLog(ctx.state.year, 'break', `【渡劫身陨】${npc.name}强引飞升天劫失败，形神俱灭！`);
                  deadOnAgeIds.push(npc.id);
                  continue;
                } else {
                  fn.applyInjury(npc, 5);
                  npc.age += Math.round(GameConfig.REALMS[npc.realmIndex].lifespan * 0.15);
                }
              }
            } else if (!inSeclusion && npcReg && npcReg.secretTreasures && (npcReg.secretTreasures.xianItems > 0 || npcReg.secretTreasures.xisuiPills > 0) && Math.random() < 0.08) {
              npc.status = '秘境中'; npc.realmTimer = 1; npc.tileIndex = GE.getRegionConfig(npc.regionId).secret.idx;
            }
          } else if (npc.realmIndex < GameConfig.REALMS.length - 1 && npc.injuredYears === 0) {
            // 第④步：破境计算（先核对破境丹与双仙品护道，避免死锁）
            const auraRatio = npcReg ? (npcReg.auraCurrent / Math.max(1, npcReg.auraMax)) : 1;
            const tierSuppress = npcReg && npcReg.regionTier === 1
              ? (npc.realmIndex >= 4 ? 0.40 : (npc.realmIndex >= 3 ? 0.55 : 1.0))
              : (npcReg && npcReg.regionTier === 2 && npc.realmIndex >= 5 ? 0.55 : 1.0);
            const declineSuppress = (npcReg && npcReg.inDecline) ? (auraRatio < 0.08 && npc.realmIndex >= 2 ? 0 : 0.45) : 1.0;
            const natRate = GE.getBreakthroughRate(npc, npc.physique >= 1.15 || (sectObj && sectObj.tier >= 2 && npc.spiritRoot && (npc.spiritRoot.tier === 'tian' || npc.spiritRoot.tier === 'yi'))) * tierSuppress * declineSuppress;
            const xianProtectBonus = (npc.gongfa && npc.gongfa.tier >= 2 ? 0.05 : 0) + (npc.fabao && npc.fabao.tier >= 2 ? 0.05 : 0);

            const pKey = GE.getPojingKeyForRealm(npc.realmIndex);
            const hasPersonalPill = npc.pojingCount > 0;
            const pContribCost = sectObj ? GE.getSectExchangeCost(sectObj, 'pill', pKey) : 999999;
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
                npc.status = '秘境中'; npc.realmTimer = 1; npc.tileIndex = GE.getRegionConfig(npc.regionId).secret.idx;
              }
            } else if (effRate < 0.22 && npc.physique < 1.25 && canRationalDelve && Math.random() < 0.14) {
              npc.status = '秘境中'; npc.realmTimer = GameUtils.randInt(1, 2);
              npc.tileIndex = GE.getRegionConfig(npc.regionId).secret.idx;
            } else if (Math.random() < (effRate >= 0.45 ? 0.24 : 0.12)) {
              if (hasPersonalPill) {
                npc.pojingCount -= 1;
              } else if (hasVaultPill) {
                vault.pills[pKey] -= 1;
                if (!isSectHighRole) npc.sectContribution -= pContribCost;
              }
              if (Math.random() < effRate) {
                const oldKey = GE.getPojingKeyForRealm(npc.realmIndex);
                npc.realmIndex += 1; npc.subStage = 0; npc.exp = 0; npc.daoInjury = 0; npc.breakPity = 0;
                const newKey = GE.getPojingKeyForRealm(npc.realmIndex);
                if (newKey !== oldKey && (npc.pojingCount || 0) > 0) {
                  npc.spiritStones += Math.round(npc.pojingCount * fn.getPillMarketPriceForVault(oldKey) * 0.50);
                  npc.pojingCount = 0;
                }
                npc.lifespan = GameConfig.REALMS[npc.realmIndex].lifespan;
                const rName = GameConfig.REALMS[npc.realmIndex].name;
                fn.addBiography(npc, `闭关破境成功${hasPill ? '（得破境丹相助）' : ''}，晋入【${rName}期】。`, npc.realmIndex >= 3);
                if (npc.realmIndex >= 6) fn.addChronicle(npc.regionId, `【大能诞生】${sectObj ? sectObj.name : '散修'}${npc.name}破境成为${rName}期巨擘！`);
                GE.addLog(ctx.state.year, 'break', `【破境飞跃】${sectObj ? sectObj.name : '散修'}${npc.name}${hasPill ? '服下破境丹' : '闭关'}突破至【${GameUtils.formatRealm(npc.realmIndex, 0)}】！`, npc.realmIndex >= 4 || (sectObj && sectObj.id === p.sectId) ? 'major' : 'minor');
              } else {
                fn.applyInjury(npc, GameUtils.randInt(2, 4));
                npc.daoInjury = (npc.daoInjury || 0) + 1;
                npc.breakPity = Math.min(0.18, Number(((npc.breakPity || 0) + 0.06).toFixed(2)));
                const failPct = npc.realmIndex <= 1 ? 0.06 : (npc.realmIndex <= 3 ? 0.10 : 0.15);
                npc.age += Math.max(2, Math.round(GameConfig.REALMS[npc.realmIndex].lifespan * failPct));
                if (npc.age >= npc.lifespan) {
                  GE.addLog(ctx.state.year, 'break', `【冲关坐化】${npc.name}冲关失败坐化。`, 'minor');
                  deadOnAgeIds.push(npc.id);
                  continue;
                }
              }
            }
          } else if (npc.injuredYears === 0 && (npc.daoInjury || 0) === 0 && !didWorkThisYear && Math.random() < 0.04) {
            npc.status = '秘境中'; npc.realmTimer = 1; npc.tileIndex = GE.getRegionConfig(npc.regionId).secret.idx;
          }
        }
        survivors.push(npc);
      }
      return survivors;
    };

    ctx.state.npcs = processNpcList(ctx.state.npcs, false);
    ctx.state.rogueNpcs = processNpcList(ctx.state.rogueNpcs, true);
    if (defectedToRogue.length > 0) ctx.state.rogueNpcs.push(...defectedToRogue);
    for (const dId of deadOnAgeIds) GE.cleanupDeadEntityRefs(dId);

    // 动态补充散修池向 ROGUE_TARGET_POP（240）靠拢，维持大世界生态密度
    const rogueDeficit = (GameConfig.ROGUE_TARGET_POP || 240) - ctx.state.rogueNpcs.length;
    const spawnBatch = rogueDeficit > 0 ? Math.min(rogueDeficit, Math.max(1, Math.ceil(rogueDeficit / 15))) : 0;
    for (let sp = 0; sp < spawnBatch; sp++) {
      const rCfg = ctx.state.regionConfigs[GameUtils.randInt(0, ctx.state.regionConfigs.length - 1)];
      const rr = fn.getRandomRogueLocation(rCfg.id);
      const rIdx = rCfg.regionTier >= 2 && Math.random() < 0.25 ? GameUtils.randInt(1, 2) : (Math.random() < 0.65 ? 0 : 1);
      const fRoot = rCfg.regionTier >= 2 && rIdx >= 2 && Math.random() < 0.35 ? (Math.random() < 0.35 ? 'tian' : 'yi') : null;
      const nr = createNpc({ sectId: null, realmIndex: rIdx, subStage: GameUtils.randInt(0, 2), regionId: rr.regionId, tileIndex: rr.tileIndex, forcedRootTier: fRoot });
      fn.registerKnownName(nr);
      ctx.state.rogueNpcs.push(nr);
    }

    GE.rebuildSpatialIndex();

    // 7. O(N) NPC 自主黑吃黑
    const deadByBetrayalIds = new Set();
    for (const bucketKey of Object.keys(ctx.spatialIndex)) {
      const bucket = ctx.spatialIndex[bucketKey];
      if (bucket.length < 2) continue;
      for (const killer of bucket) {
        if (deadByBetrayalIds.has(killer.id) || killer.isSecludedAncestor) continue;
        if (killer.morality >= -30 || killer.status === '秘境中' || killer.injuredYears > 0) continue;

        const killerPower = GE.calcCombatPower(killer);
        const killerFabaoTier = killer.fabao ? killer.fabao.tier : -1;
        let victim = null;
        for (const cand of bucket) {
          if (cand.id === killer.id || deadByBetrayalIds.has(cand.id) || cand.isSecludedAncestor || cand.status === '秘境中') continue;
          if (cand.fabao && cand.fabao.tier > killerFabaoTier && (GE.calcCombatPower(cand) < killerPower || cand.injuredYears > 0)) { victim = cand; break; }
        }
        if (victim && Math.random() < 0.15) {
          const duel = fn.resolveDuel(killer, victim, true);
          if (duel.outcomeType === 'killed' && duel.winner.id === killer.id) {
            deadByBetrayalIds.add(victim.id);
            killer.bounty = (killer.bounty || 0) + 50;
            const stolenFabao = victim.fabao;
            if (stolenFabao) killer.fabao = stolenFabao;
            if (victim.gongfa && (!killer.gongfa || victim.gongfa.tier > killer.gongfa.tier)) killer.gongfa = victim.gongfa;
            if (victim.sectId) fn.handleSaintChildKilled(victim, killer, victim.sectId);
            fn.addBiography(killer, stolenFabao ? `暗算斩杀${victim.name}，夺走${stolenFabao.gradeName}法宝「${stolenFabao.name}」。` : `暗算斩杀${victim.name}，对手本命法宝已在绝境中碎裂。`, true);
            fn.applyKarmaOnKill(victim, killer);
            GE.cleanupDeadEntityRefs(victim.id);
            GE.addLog(ctx.state.year, 'break', `【黑吃黑】${killer.name}在${GE.getRegionConfig(killer.regionId).name}·${GE.getTile(killer.regionId, killer.tileIndex).name}斩杀${victim.name}${stolenFabao ? `，夺走「${stolenFabao.name}」` : ''}！`, killer.realmIndex >= 4 || victim.realmIndex >= 4 ? 'major' : 'minor');
          } else if (duel.outcomeType === 'killed' && duel.winner.id === victim.id) {
            deadByBetrayalIds.add(killer.id);
            if (killer.sectId) fn.handleSaintChildKilled(killer, victim, killer.sectId);
            fn.addBiography(victim, `反杀图谋不轨的劫修${killer.name}。`);
            fn.applyKarmaOnKill(killer, victim);
            GE.cleanupDeadEntityRefs(killer.id);
          }
          if (killer.diedFromBacklash && !deadByBetrayalIds.has(killer.id)) {
            deadByBetrayalIds.add(killer.id);
            GE.cleanupDeadEntityRefs(killer.id);
          }
          if (victim.diedFromBacklash && !deadByBetrayalIds.has(victim.id)) {
            deadByBetrayalIds.add(victim.id);
            GE.cleanupDeadEntityRefs(victim.id);
          }
        }
      }
    }
    if (deadByBetrayalIds.size > 0) {
      ctx.state.npcs = ctx.state.npcs.filter(n => !deadByBetrayalIds.has(n.id));
      ctx.state.rogueNpcs = ctx.state.rogueNpcs.filter(n => !deadByBetrayalIds.has(n.id));
      GE.rebuildSpatialIndex();
    }

    // 7.5 O(N) 轻量 NPC 自主社交演化（每年随机抽样 8~12 名在世活跃修士缔结道侣或师徒关系）
    const totalN = ctx.state.npcs.length;
    const totalR = ctx.state.rogueNpcs.length;
    if (totalN + totalR >= 2) {
      const samples = GameUtils.randInt(8, 12);
      const triedIds = new Set();
      for (let sIdx = 0; sIdx < samples; sIdx++) {
        const pickIdx = GameUtils.randInt(0, totalN + totalR - 1);
        const actor = pickIdx < totalN ? ctx.state.npcs[pickIdx] : ctx.state.rogueNpcs[pickIdx - totalN];
        if (!actor || actor.isSecludedAncestor || actor.status === '秘境中' || triedIds.has(actor.id)) continue;
        triedIds.add(actor.id);
        const bucket = ctx.spatialIndex[fn.spatialKey(actor.regionId, actor.tileIndex)] || [];
        let partner = null;
        if (bucket.length >= 2) {
          const cand = bucket[GameUtils.randInt(0, bucket.length - 1)];
          if (cand && cand.id !== actor.id && !cand.isSecludedAncestor && cand.status !== '秘境中' && GE.getNpcById(cand.id)) partner = cand;
        } else if (actor.sectId && totalN > 1) {
          const cand = ctx.state.npcs[GameUtils.randInt(0, totalN - 1)];
          if (cand && cand.id !== actor.id && cand.sectId === actor.sectId && !cand.isSecludedAncestor && cand.status !== '秘境中' && GE.getNpcById(cand.id)) partner = cand;
        }
        if (!partner) continue;
        if (Math.abs((actor.morality || 0) - (partner.morality || 0)) > 45) continue;
        if ((actor.relations.enemyIds || []).includes(partner.id) || (partner.relations.enemyIds || []).includes(actor.id)) continue;

        if ((actor.gender || 'male') !== (partner.gender || 'male') && !GE.isKinOrMentorBetween(actor, partner) &&
            !actor.relations.spouseId && (!Array.isArray(actor.relations.spouseIds) || actor.relations.spouseIds.length === 0) &&
            !partner.relations.spouseId && (!Array.isArray(partner.relations.spouseIds) || partner.relations.spouseIds.length === 0) &&
            Math.abs(actor.realmIndex - partner.realmIndex) <= 1 && Math.random() < 0.14) {
          actor.relations.spouseId = partner.id;
          actor.relations.spouseIds = [partner.id];
          partner.relations.spouseId = actor.id;
          partner.relations.spouseIds = [actor.id];
          fn.addBiography(actor, `与${partner.name}结为双修道侣。`, false);
          fn.addBiography(partner, `与${actor.name}结为双修道侣。`, false);
          if (actor.realmIndex >= 2 || (p.npcBonds && (actor.id in p.npcBonds || partner.id in p.npcBonds))) {
            GE.addLog(ctx.state.year, 'sect', `【仙侣佳话】${actor.name}与${partner.name}志趣相投，结为双修道侣。`, 'minor');
          }
        } else if (!partner.relations.masterId && actor.realmIndex >= partner.realmIndex + 1 && actor.realmIndex <= partner.realmIndex + 2 && (actor.relations.apprenticeIds || []).length < 3 && Math.random() < 0.14) {
          actor.relations.apprenticeIds.push(partner.id);
          partner.relations.masterId = actor.id;
          fn.addBiography(actor, `收${partner.name}为门下亲传弟子。`, false);
          fn.addBiography(partner, `拜入${actor.name}门下修行。`, false);
          if (actor.sectId === p.sectId || actor.realmIndex >= 3) {
            GE.addLog(ctx.state.year, 'sect', `【薪火相传】${actor.name}收${partner.name}为亲传弟子，悉心教导。`, 'minor');
          }
        }
      }
    }

    // 8. 宗门补员、堂口微调、分红积累、大宗育才、圣子冷却、扩张、灭门战与宗门战 & 宗门新生兜底
    let pendingDraftWar = null;
    for (const sect of ctx.state.sects) {
      if (!sect.alive) continue;
      GE.ensureSectHalls(sect);
      if (sect.pursuitCooldown > 0) sect.pursuitCooldown -= 1;
      if ((sect.saintCooldown || 0) > 0) sect.saintCooldown -= 1;

      // AI 宗门堂口自动配比微调与顺畅升级（玩家任掌门时禁绝 AI 越俎代庖）
      const isPlayerLeadingThisSect = (sect.id === p.sectId && p.role === '掌门');
      if (!isPlayerLeadingThisSect && !sect.isPlayerFounded && Math.random() < 0.12) {
        if (sect.annihilationWarWith || sect.aggressiveness >= 65) {
          GE.setSectHallRatios(sect, { xuncha: 25, zhubao: 20, waiwu: 20, yanwu: 35 });
        } else if (sect.style === 'righteous') {
          GE.setSectHallRatios(sect, { xuncha: 25, zhubao: 30, waiwu: 25, yanwu: 20 });
        } else if (sect.style === 'sinister') {
          GE.setSectHallRatios(sect, { xuncha: 35, zhubao: 20, waiwu: 15, yanwu: 30 });
        } else {
          GE.setSectHallRatios(sect, { xuncha: 20, zhubao: 35, waiwu: 25, yanwu: 20 });
        }
      }
      if (!isPlayerLeadingThisSect && Math.random() < 0.08) {
        const hallKeys = GameConfig.HALL_DEFS.map(d => d.key);
        const pickKey = hallKeys[GameUtils.randInt(0, hallKeys.length - 1)];
        const upCost = GE.getHallUpgradeCost(sect, sect.halls[pickKey].level);
        if (sect.halls[pickKey].level < 5 && sect.treasury > upCost * 4) {
          sect.treasury -= upCost;
          sect.halls[pickKey].level += 1;
        }
      }

      const hallBonuses = GE.getSectHallBonuses(sect);
      GE.ensureSectVault(sect);
      if (!sect.recruitPolicy) sect.recruitPolicy = fn.defaultRecruitPolicy(sect.tier);
      const cap = GE.getSectCapacity(sect.id);
      const members = GE.getSectMembers(sect.id, true);
      const safeLine = GE.getSectSafeLine(sect);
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
          const rogueMatches = ctx.state.rogueNpcs.filter(r => {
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
              } else if (ft.includes('覆灭') && r.ruinedBySectId && GE.getSectRelation(sect.id, r.ruinedBySectId) === '血仇') {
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
            ctx.state.rogueNpcs = ctx.state.rogueNpcs.filter(r => r.id !== pick.id);
            pick.sectId = sect.id;
            pick.role = pick.realmIndex >= (sect.tier + 1) ? '核心客卿' : '弟子';
            pick.loyalty = 65;
            pick.regionId = sect.regionId;
            pick.tileIndex = sect.homeTileIndex;
            pick.formerSectTitle = null;
            pick.ruinedBySectId = null;
            ctx.state.npcs.push(pick);
            absorbedAny = true;
            const tag = oldTitle.includes('覆灭') ? '旧宗遗孤归附' : (oldTitle.includes('叛逃') || oldTitle.includes('逐出') ? '戴罪改投' : '散修归宗');
            fn.addBiography(pick, `响应【${sect.name}】招贤纳士，${tag}拜入山门成为${pick.role}。`, false);
            GE.addLog(ctx.state.year, 'sect', `【${tag}】${oldTitle ? oldTitle + ' ' : '散修 '}「${pick.name}」投靠${sect.name}并正式拜入山门！`, 'minor');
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
          fn.registerKnownName(newbie);
          ctx.state.npcs.push(newbie);
        }
        if (absorbedAny) fn.rerankSect(sect.id, true);
      } else if (members.length < 48 && sect.tier >= 2 && sect.treasury > safeLine * 1.5 && Math.random() < 0.12) {
        // 破格招揽高阶散修客卿/长老（允许略超常规编制上限至 48）
        const highRogues = ctx.state.rogueNpcs.filter(r => {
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
          ctx.state.rogueNpcs = ctx.state.rogueNpcs.filter(r => r.id !== pick.id);
          pick.sectId = sect.id;
          pick.role = '核心客卿';
          pick.loyalty = 68;
          pick.regionId = sect.regionId;
          pick.tileIndex = sect.homeTileIndex;
          pick.formerSectTitle = null;
          pick.ruinedBySectId = null;
          ctx.state.npcs.push(pick);
          fn.rerankSect(sect.id, true);
          fn.addBiography(pick, `受【${sect.name}】破格礼聘入宗，授职【${pick.role}】。`, true);
          GE.addLog(ctx.state.year, 'sect', `【破格礼聘】${sect.name}礼聘高阶散修「${pick.name}」入宗出任【${pick.role}】！`, sect.id === p.sectId ? 'major' : 'minor');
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

      fn.rerankSect(sect.id, false);
      fn.updateSectAggressiveness(sect);
      GE.checkSectTierPromotion(sect);

      const econ = GE.getSectEconomyBreakdown(sect.id);
      let netKeep = econ.netTreasuryDelta;
      // 接敌警报滞后：仅当敌军行军至与本宗领地相邻 1 格以内、踩境或围城时才触发敌宗警报并调兵
      const sectThreatsCheck = (ctx.state.expeditions || []).filter(e => fn.isExpeditionDetectedByEnemy(e, sect.id));
      if (sect.suzerainId === 'player') {
        if (p.alive) {
          if (netKeep > 0) {
            const tribute = Math.floor(netKeep * 0.25);
            netKeep -= tribute;
            p.spiritStones += tribute;
            if (tribute > 0 && ctx.state.year % 5 === 0) {
              GE.addLog(ctx.state.year, 'sect', `【个人附庸年贡】附庸宗门【${sect.name}】向${p.name}呈上岁贡 ${GameUtils.formatNumber(tribute)} 灵石。`);
            }
          }
        } else {
          sect.suzerainId = null;
        }
      } else if (sect.suzerainId) {
        const suz = GE.getSect(sect.suzerainId);
        if (!suz || !suz.alive) {
          sect.suzerainId = null;
          sect.underAttackSinceYear = 0;
        } else {
          GE.setSectRelation(sect.id, suz.id, '同盟');
          if (sectThreatsCheck.length > 0) {
            if (!sect.underAttackSinceYear) sect.underAttackSinceYear = ctx.state.year;
            const suzDefending = (ctx.state.expeditions || []).some(e => e.sectId === suz.id && e.mission === 'defend' && e.regionId === sect.regionId);
            if (suzDefending) {
              sect.underAttackSinceYear = 0;
            } else if (ctx.state.year - sect.underAttackSinceYear >= 3) {
              sect.suzerainId = null;
              sect.underAttackSinceYear = 0;
              GE.setSectRelation(sect.id, suz.id, '血仇');
              GE.addLog(ctx.state.year, 'sect', `【弃藩自保】${sect.name}遭强敌围攻三载而宗主${suz.name}坐视不救，遂宣布独立并与旧主结为血仇！`);
              fn.addChronicle(sect.regionId, `【弃藩自立】${sect.name}愤于${suz.name}三载不援，举旗独立！`);
            }
          } else {
            sect.underAttackSinceYear = 0;
          }
          if (sect.suzerainId && netKeep > 0) {
            const tribute = Math.floor(netKeep * 0.25);
            netKeep -= tribute;
            suz.treasury = Math.min(50000000, suz.treasury + tribute);
          }
          if (sect.suzerainId && !sect.isPlayerFounded && sect.id !== p.sectId && GE.getSectConventionalPower(sect.id) > GE.getSectConventionalPower(suz.id) * 1.15 && Math.random() < 0.18) {
            sect.suzerainId = null;
            sect.underAttackSinceYear = 0;
            GE.setSectRelation(sect.id, suz.id, '血仇');
            GE.addLog(ctx.state.year, 'sect', `【附庸反叛】${sect.name}羽翼已丰，宣布脱离${suz.name}自立，两宗结为血仇！`);
            fn.addChronicle(sect.regionId, `【附庸独立】${sect.name}战力反超宗主${suz.name}，举旗独立！`);
          }
        }
      } else {
        sect.underAttackSinceYear = 0;
      }
      sect.treasury = Math.min(50000000, Math.max(0, sect.treasury + netKeep));
      sect.fiscalDeficit = Boolean(econ.fiscalDeficit);
      if (sect.fiscalDeficit && Math.random() < 0.08) {
        GE.addLog(ctx.state.year, 'sect', `【宗门赤字】${sect.name}护山大阵与高阶奉养入不敷出，弟子供奉减半且修炼增益暂失！`, sect.id === p.sectId ? 'major' : 'minor');
      }

      // 贮宝堂年度自动采购（仅限固定价破境/温脉丹；玩家任掌门且未开启自动采购时跳过，彻底杜绝掌门库房乱烧钱）
      const pillCap = GE.getSectVaultPillCap(sect);
      if (sect.treasury > safeLine && netKeep > 0 && (!isPlayerLeadingThisSect || sect.autoRestockVault)) {
        const v = GE.ensureSectVault(sect);
        let budget = Math.min(sect.treasury - safeLine, Math.max(Math.floor(netKeep * 0.45), Math.floor((sect.treasury - safeLine) * 0.22)));
        const tryBuyPill = (pKey) => {
          const cost = fn.getPillMarketPriceForVault(pKey);
          if ((v.pills[pKey] || 0) < pillCap && budget >= cost && sect.treasury - cost >= safeLine) {
            v.pills[pKey] = (v.pills[pKey] || 0) + 1;
            sect.treasury -= cost;
            budget -= cost;
            return true;
          }
          return false;
        };
        const pillPool = sect.tier === 1
          ? ['pojing_low', 'wenmai']
          : (sect.tier === 2
            ? ['pojing_mid', 'pojing_low', 'wenmai']
            : ['pojing_high', 'pojing_supreme', 'pojing_mid', 'pojing_low', 'wenmai']);
        // 优先补足库存最薄弱的丹药，确保大/中宗门也稳定储备低/中阶破境丹
        const sortedNeed = [...pillPool].sort((a, b) => (v.pills[a] || 0) - (v.pills[b] || 0));
        for (const pk of sortedNeed) {
          if (tryBuyPill(pk)) break;
        }
        const eqMaxCap = sect.tier === 1 ? 10 : (sect.tier === 2 ? 12 : 14);
        const eqProb = sect.tier === 1 ? 0.35 : (sect.tier === 2 ? 0.45 : 0.50);
        if (v.items.length < eqMaxCap && Math.random() < eqProb) {
          const itTier = sect.tier === 1
            ? (Math.random() < 0.20 ? 1 : 0)
            : (sect.tier === 2 ? (Math.random() < 0.35 ? 2 : 1) : (Math.random() < 0.30 ? 3 : 2));
          const eq = Math.random() < 0.5 ? GE.createGongfa(itTier) : GE.createFabao(itTier);
          if (budget >= eq.price && sect.treasury - eq.price >= safeLine) {
            v.items.push(eq); sect.treasury -= eq.price; budget -= eq.price;
          }
        }
      }

      // AI 宗门护山大阵与领地守御法阵升级（玩家任掌门时由玩家自行决断）
      if (!isPlayerLeadingThisSect) {
        if (sect.arrayShattered) {
          const repCost = GE.getArrayRepairCost(sect);
          if (sect.treasury >= repCost + Math.round(safeLine * 0.4)) {
            sect.treasury -= repCost;
            sect.arrayShattered = false;
            GE.addLog(ctx.state.year, 'sect', `【大阵重筑】${sect.name}动用底蕴 ${GameUtils.formatNumber(repCost)} 修复了护山大阵！`, sect.id === p.sectId ? 'major' : 'minor');
          }
        } else if ((sect.arrayLevel || 1) < 10 && sect.treasury > safeLine * 2.5 && Math.random() < 0.08) {
          const arrCost = GE.getArrayUpgradeCost(sect);
          if (sect.treasury - arrCost > safeLine * 1.5) {
            sect.treasury -= arrCost;
            sect.arrayLevel = (sect.arrayLevel || 1) + 1;
            GE.addLog(ctx.state.year, 'sect', `【阵道精进】${sect.name}耗资 ${GameUtils.formatNumber(arrCost)} 将护山大阵升级至 Lv.${sect.arrayLevel}！`, sect.id === p.sectId ? 'major' : 'minor');
          }
        } else if (sect.treasury > safeLine * 2 && Math.random() < 0.08) {
          const ownedForArr = GE.getSectOwnedTiles(sect.id).filter(o => o.tileIndex !== sect.homeTileIndex || o.regionId !== sect.regionId);
          for (const o of ownedForArr) {
            const aInfo = GE.getTileArrayUpgradeInfo(o.regionId, o.tileIndex);
            if (aInfo.canUpgrade && sect.treasury - aInfo.cost > safeLine * 1.5) {
              sect.treasury -= aInfo.cost;
              if (!o.tile.arrayType) o.tile.arrayType = o.tile.type === 'vein' && Math.random() < 0.35 ? 'sixiang' : 'xuanwu';
              o.tile.arrayLevel = aInfo.nextLevel;
              GE.addLog(ctx.state.year, 'sect', `【领地布阵】${sect.name}耗资 ${GameUtils.formatNumber(aInfo.cost)} 为「${o.tile.name}」修筑${GE.getTileArrayTypeMeta(o.tile.arrayType).name}至 Lv.${aInfo.nextLevel}！`, 'minor');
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
        const rCfg = GE.getRegionConfig(sect.regionId);
        const regTiles = GE.getRegionTiles(sect.regionId);
        const openIdx = regTiles.findIndex(t => (t.type === 'wild' || t.type === 'vein') && !t.owner);
        if (openIdx >= 0) {
          const usedNames = new Set(ctx.state.sects.map(s => s.name));
          const childSect = generateSectDefinition({ ...rCfg, sectTier: 1 }, openIdx, usedNames, ctx.state.sects.length);
          ctx.state.sects.push(childSect);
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
          GE.setSectRelation(sect.id, childSect.id, '交恶');
          fn.addBiography(splitElder, `不满【${sect.name}】掣肘，携 ${followers.length} 名弟子出走并于${rCfg.name}另立【${childSect.name}】。`, true);
          const splitMsg = `【裂派分宗】${sect.name}${prevRoleLabel}「${splitElder.name}」不满旧主，携 ${followers.length} 名弟子另立【${childSect.name}】！`;
          GE.addLog(ctx.state.year, 'sect', splitMsg);
          fn.addChronicle(rCfg.id, splitMsg);
        }
      }

      // 灭门大战：通过格网行军军团持续攻伐直至一方覆灭
      if (sect.annihilationWarWith) {
        const enemySect = GE.getSect(sect.annihilationWarWith);
        if (!enemySect || !enemySect.alive) {
          sect.annihilationWarWith = null;
        } else {
          const alreadyMarching = (ctx.state.expeditions || []).some(e => e.sectId === sect.id && e.mission === 'attack' && e.targetSectId === enemySect.id);
          if (!alreadyMarching && Math.random() < 0.65) {
            const enemyTiles = GE.getSectOwnedTiles(enemySect.id).filter(o => o.regionId === sect.regionId);
            if (enemyTiles.length > 0) {
              const targetObj = enemyTiles.find(o => o.tile.type !== 'sect') || enemyTiles[0];
              GE.launchExpedition({
                sectId: sect.id, targetSectId: enemySect.id,
                regionId: targetObj.regionId, targetTile: targetObj.tileIndex,
                mission: 'attack', isAnnihilation: true
              });
            }
          }
          continue;
        }
      }

      const owned = GE.getSectOwnedTiles(sect.id);
      const claimCost = 150 * (sect.tier === 3 ? 20 : (sect.tier === 2 ? 5 : 1));
      if (!isPlayerLeadingThisSect && sect.treasury >= claimCost + 120 && Math.random() < (0.10 + sect.aggressiveness * 0.002)) {
        const regTiles = GE.getRegionTiles(sect.regionId);
        const neutralTargets = [];
        for (const o of owned) {
          if (o.regionId !== sect.regionId) continue;
          for (const nIdx of GE.getNeighborIndices(o.tileIndex)) {
            const nt = regTiles[nIdx];
            if (nt && !nt.fixedNeutral && !nt.owner) neutralTargets.push(nIdx);
          }
        }
        if (neutralTargets.length > 0) {
          const pick = neutralTargets[GameUtils.randInt(0, neutralTargets.length - 1)];
          sect.treasury -= claimCost; regTiles[pick].owner = sect.id;
          GE.addLog(ctx.state.year, 'sect', `【开疆拓土】${sect.name}插旗占领${GE.getRegionConfig(sect.regionId).name}·${regTiles[pick].name}。`, sect.id === p.sectId ? 'major' : 'minor');
        }
      }

      // AI 地脉开垦与灵脉升品（盈余丰厚超过安全线 4 倍时启动）
      if (!isPlayerLeadingThisSect && sect.treasury > safeLine * 4 && Math.random() < 0.06) {
        for (const o of owned) {
          const vInfo = GE.getTileVeinUpgradeInfo(o.regionId, o.tileIndex);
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
            GE.addLog(ctx.state.year, 'sect', `【地脉开垦】${sect.name}耗资 ${GameUtils.formatNumber(vInfo.cost)} 将【${oTile.name}】升品为${vInfo.toLabel}！`);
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
        const hasDefend = (ctx.state.expeditions || []).some(e => e.sectId === sect.id && e.mission === 'defend' && e.regionId === threat.regionId && e.targetTile === threat.targetTile);
        if (!hasDefend) {
          GE.launchExpedition({
            sectId: sect.id, targetSectId: threat.sectId,
            regionId: threat.regionId, targetTile: threat.targetTile,
            mission: 'defend'
          });
        }
        // 实兵派遣盟友/宗主/附庸军团驰援（不作弊瞬移；怯战背约则受外交惩罚）
        for (const ally of ctx.state.sects) {
          if (!ally.alive || ally.id === sect.id || ally.id === threat.sectId) continue;
          const isLinked = GE.isVassalOrSuzerain(sect.id, ally.id) || GE.getSectRelation(sect.id, ally.id) === '同盟';
          if (!isLinked || ally.regionId !== threat.regionId) continue;
          const allyDefending = (ctx.state.expeditions || []).some(e => e.sectId === ally.id && e.mission === 'defend' && e.regionId === threat.regionId && e.targetTile === threat.targetTile);
          if (allyDefending) continue;
          const isSuzOrVas = GE.isVassalOrSuzerain(sect.id, ally.id);
          const allyPlayerLead = (ally.id === p.sectId && p.role === '掌门');
          if (allyPlayerLead) continue;
          if (isSuzOrVas || (!ally.annihilationWarWith && ally.treasury >= 500)) {
            GE.launchExpedition({ sectId: ally.id, targetSectId: threat.sectId, regionId: threat.regionId, targetTile: threat.targetTile, mission: 'defend' });
          } else if (!isSuzOrVas && Math.random() < 0.35) {
            GE.setSectRelation(sect.id, ally.id, '中立');
            ally.affinity = GameUtils.clamp((ally.affinity || 0) - 20, -100, 100);
            GE.addLog(ctx.state.year, 'sect', `【盟约背弃】${sect.name}遭${GE.getSect(threat.sectId) ? GE.getSect(threat.sectId).name : '强敌'}压境，盟友${ally.name}坐视不援导致同盟瓦解（亲密 -20）！`);
          }
        }
        continue;
      }

      if (isPlayerLeadingThisSect) continue;

      const warCost = 250 * (sect.tier === 3 ? 20 : (sect.tier === 2 ? 5 : 1));
      const homeOwnedCount = owned.filter(o => o.regionId === sect.regionId).length;
      const topMemberRealm = members.reduce((mx, m) => Math.max(mx, m.realmIndex || 0), 0);
      if (sect.tier >= 2 && topMemberRealm >= 4 && homeOwnedCount >= 10 && sect.treasury > 30000 && Math.random() < 0.05) {
        const myPow = GE.getSectConventionalPower(sect.id);
        const crossCands = [];
        for (const rCfg of ctx.state.regionConfigs) {
          if (rCfg.id === sect.regionId) continue;
          const regTiles = GE.getRegionTiles(rCfg.id);
          for (let tIdx = 0; tIdx < regTiles.length; tIdx++) {
            const nt = regTiles[tIdx];
            if (!nt || !nt.owner || nt.owner === sect.id) continue;
            const defSect = GE.getSect(nt.owner);
            if (!defSect || !defSect.alive || GE.isVassalOrSuzerain(sect.id, defSect.id) || GE.getSectRelation(sect.id, defSect.id) === '同盟') continue;
            const aggrTowardTarget = defSect.id === p.sectId ? Math.max(0, sect.aggressiveness - Math.round((p.deterrence || 0) * 0.35)) : sect.aggressiveness;
            if (defSect.id === p.sectId && GE.getSectRelation(sect.id, defSect.id) !== '血仇' && aggrTowardTarget < 45) continue;
            if (myPow <= GE.getSectConventionalPower(defSect.id) * 0.95) continue;
            const hasBh = owned.some(o => o.regionId === rCfg.id);
            const route = hasBh
              ? fn.findClosestReachableLaunchTile(sect.id, rCfg.id, tIdx)
              : (GE.findWarPath(sect.id, rCfg.id, rCfg.teleportIdx, tIdx) ? { startTile: rCfg.teleportIdx } : null);
            const crossArrayCost = hasBh ? 0 : GE.getCrossRegionCost(rCfg.id, 'array');
            const needCost = warCost * 2 + crossArrayCost + 10000;
            if (route && sect.treasury >= needCost) {
              crossCands.push({ regionId: rCfg.id, tileIdx: tIdx, defSect });
            }
          }
        }
        if (crossCands.length > 0) {
          const cPick = crossCands[GameUtils.randInt(0, crossCands.length - 1)];
          GE.launchExpedition({
            sectId: sect.id, targetSectId: cPick.defSect.id,
            regionId: cPick.regionId, targetTile: cPick.tileIdx,
            mission: 'attack'
          });
          continue;
        }
      }

      if (sect.treasury >= warCost + 150 && Math.random() < 0.14) {
        const regTiles = GE.getRegionTiles(sect.regionId);
        const myPow = GE.getSectConventionalPower(sect.id);
        const warCandidates = [];
        const seenTiles = new Set();
        for (const o of owned) {
          if (o.regionId !== sect.regionId) continue;
          for (const nIdx of GE.getNeighborIndices(o.tileIndex)) {
            const nt = regTiles[nIdx];
            if (!nt || !nt.owner || nt.owner === sect.id || seenTiles.has(nIdx)) continue;
            const defSect = GE.getSect(nt.owner);
            if (!defSect || !defSect.alive || GE.isVassalOrSuzerain(sect.id, defSect.id)) continue;
            if (sect.tier === 3 && defSect.tier === 1) continue;
            const rel = GE.getSectRelation(sect.id, defSect.id);
            if (rel === '同盟') continue;
            const effAggr = defSect.id === p.sectId ? Math.max(0, sect.aggressiveness - Math.round((p.deterrence || 0) * 0.35)) : sect.aggressiveness;
            if ((rel === '血仇' || effAggr >= 70) && myPow > GE.getSectConventionalPower(defSect.id) * 0.90) {
              if (fn.findClosestReachableLaunchTile(sect.id, sect.regionId, nIdx) === null) continue;
              seenTiles.add(nIdx);
              warCandidates.push({ tileIdx: nIdx, defSect });
            }
          }
        }
        // 已结【血仇】的同洲敌宗，若战线路径可达（或拥有沿途通行权）方允许跨格远征
        for (let tIdx = 0; tIdx < regTiles.length; tIdx++) {
          const nt = regTiles[tIdx];
          if (!nt || !nt.owner || nt.owner === sect.id || seenTiles.has(tIdx)) continue;
          const defSect = GE.getSect(nt.owner);
          if (!defSect || !defSect.alive || GE.isVassalOrSuzerain(sect.id, defSect.id)) continue;
          if (sect.tier === 3 && defSect.tier === 1) continue;
          if (GE.getSectRelation(sect.id, defSect.id) === '血仇' && myPow > GE.getSectConventionalPower(defSect.id) * 0.90) {
            if (fn.findClosestReachableLaunchTile(sect.id, sect.regionId, tIdx) === null) continue;
            seenTiles.add(tIdx);
            warCandidates.push({ tileIdx: tIdx, defSect });
          }
        }
        if (warCandidates.length > 0) {
          const pick = warCandidates[GameUtils.randInt(0, warCandidates.length - 1)];
          // 若是主角所在宗门、且主角非掌门时，在弱肉强食模式且冷却归零，有概率先弹出宗门征召令！
          if (!options.skipSeclusionChecks && ctx.state.difficultyMode === 'ruthless' && p.oppressionCooldown === 0 && ((p.sectId === sect.id && p.role !== '掌门') || p.sectId === pick.defSect.id) && Math.random() < 0.55) {
            pendingDraftWar = { atkSect: sect, defSect: pick.defSect, tileIdx: pick.tileIdx };
          } else {
            GE.launchExpedition({
              sectId: sect.id, targetSectId: pick.defSect.id,
              regionId: sect.regionId, targetTile: pick.tileIdx,
              mission: 'attack'
            });
          }
        }
      }
    }

    // 推进所有格网行军中的宗门军团（遭遇战与攻城结算）
    const expStepRes = fn.stepExpeditionsForYear(options);
    const desperateSiegeEvent = expStepRes ? expStepRes.desperateSiegeEvent : null;

    // 高阶散修开宗自立（大洲宗门 < 5 且存在元婴+、灵石≥15000、健康散修时 10% 触发；化神+直建二流大宗）
    if (Math.random() < 0.10) {
      const regCounts = {};
      for (const s of ctx.state.sects) if (s.alive) regCounts[s.regionId] = (regCounts[s.regionId] || 0) + 1;
      const founder = ctx.state.rogueNpcs.find(r =>
        !r.injuredYears && r.status === '正常' && r.realmIndex >= 3 && (r.spiritStones || 0) >= 15000 &&
        (regCounts[r.regionId] || 0) < 5
      );
      if (founder) {
        const regTiles = GE.getRegionTiles(founder.regionId);
        const openIdx = regTiles.findIndex(t => (t.type === 'vein' || t.type === 'wild') && !t.owner);
        if (openIdx >= 0) {
          const rCfg = GE.getRegionConfig(founder.regionId);
          const usedNames = new Set(ctx.state.sects.map(s => s.name));
          const newSect = generateSectDefinition({ ...rCfg, sectTier: founder.realmIndex >= 4 ? 2 : 1 }, openIdx, usedNames, ctx.state.sects.length);
          founder.spiritStones -= 12000;
          newSect.treasury = Math.max(newSect.treasury, 8000);
          ctx.state.sects.push(newSect);
          regTiles[openIdx].type = 'sect'; regTiles[openIdx].sectId = newSect.id; regTiles[openIdx].name = newSect.name; regTiles[openIdx].owner = newSect.id;
          ctx.state.rogueNpcs = ctx.state.rogueNpcs.filter(r => r.id !== founder.id);
          founder.sectId = newSect.id; founder.role = '掌门'; founder.loyalty = 95;
          founder.tileIndex = openIdx; founder.formerSectTitle = null;
          ctx.state.npcs.push(founder);
          for (let k = 0; k < 3; k++) {
            const d = createNpc({ sectId: newSect.id, realmIndex: 0, subStage: 0, role: '弟子', regionId: rCfg.id, tileIndex: openIdx });
            fn.registerKnownName(d); ctx.state.npcs.push(d);
          }
          const fMsg = `【散修开宗】${GameConfig.REALMS[founder.realmIndex].name}期散修大能「${founder.name}」于${rCfg.name}圈地开山，创立【${newSect.name}】（${newSect.tierName}）！`;
          fn.addBiography(founder, `于${rCfg.name}创立【${newSect.name}】自立门户。`, true);
          GE.addLog(ctx.state.year, 'sect', fMsg);
          fn.addChronicle(rCfg.id, fMsg);
        }
      }
    }

    // 强横散修夺宗自立（6%/年，每大洲每 50 年冷却，禁止对玩家任掌门宗门下手）
    if (!ctx.state.lastUsurpYearByRegion) ctx.state.lastUsurpYearByRegion = {};
    if (Math.random() < 0.06) {
      const strongRogues = ctx.state.rogueNpcs.filter(r => !r.injuredYears && r.status === '正常' && r.realmIndex >= 3);
      for (const usurper of strongRogues) {
        const lastU = ctx.state.lastUsurpYearByRegion[usurper.regionId] || -100;
        if (ctx.state.year - lastU < 50) continue;
        const weakSect = ctx.state.sects.find(s => {
          if (!s.alive || s.regionId !== usurper.regionId || (s.id === p.sectId && p.role === '掌门')) return false;
          const mems = GE.getSectMembers(s.id, false);
          const maxR = mems.reduce((mx, m) => Math.max(mx, m.realmIndex), 0);
          return (usurper.realmIndex >= maxR + 2) || (GE.calcCombatPower(usurper) > GE.getSectConventionalPower(s.id) * 1.35);
        });
        if (weakSect) {
          ctx.state.lastUsurpYearByRegion[usurper.regionId] = ctx.state.year;
          const oldLeader = GE.getSectMembers(weakSect.id, false).find(m => m.role === '掌门');
          if (oldLeader) {
            if (oldLeader.id === 'player') {
              p.sectId = null; p.role = '散修';
            } else {
              oldLeader.sectId = null; oldLeader.role = '散修'; oldLeader.formerSectTitle = `原${weakSect.name}掌门（遭夺宗）`;
              ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== oldLeader.id);
              ctx.state.rogueNpcs.push(oldLeader);
            }
          }
          ctx.state.rogueNpcs = ctx.state.rogueNpcs.filter(r => r.id !== usurper.id);
          usurper.sectId = weakSect.id; usurper.role = '掌门'; usurper.loyalty = 95;
          usurper.tileIndex = weakSect.homeTileIndex;
          ctx.state.npcs.push(usurper);
          weakSect.affinity = -10;
          const uMsg = `【夺宗自立】横行散修「${usurper.name}」（${GameConfig.REALMS[usurper.realmIndex].name}）强闯【${weakSect.name}】逐走旧主，鸠占鹊巢自任掌门！`;
          fn.addBiography(usurper, `以绝强武力夺取【${weakSect.name}】山门自立为掌门。`, true);
          GE.addLog(ctx.state.year, 'sect', uMsg);
          fn.addChronicle(weakSect.regionId, uMsg);
          break;
        }
      }
    }

    // 宗门新生兜底（当存活宗门 < 8，或任一大洲存活宗门 < 2 且有无主地时，高阶散修重建道统防空心化）
    const aliveSects = ctx.state.sects.filter(s => s.alive);
    const needyReg = ctx.state.regionConfigs.find(rc => aliveSects.filter(s => s.regionId === rc.id).length < 2);
    if ((aliveSects.length < 8 && Math.random() < 0.20) || (needyReg && Math.random() < 0.12)) {
      const targetRegPool = needyReg
        ? ctx.state.rogueNpcs.filter(r => !r.injuredYears && r.realmIndex >= 2 && r.regionId === needyReg.id)
        : ctx.state.rogueNpcs.filter(r => !r.injuredYears && r.realmIndex >= 2);
      const fallbackPool = targetRegPool.length > 0 ? targetRegPool : ctx.state.rogueNpcs.filter(r => !r.injuredYears && r.realmIndex >= 2);
      const candidateFounder = fallbackPool.sort((a, b) => b.realmIndex - a.realmIndex)[0];
      if (candidateFounder) {
        const regTiles = GE.getRegionTiles(candidateFounder.regionId);
        const openIdx = regTiles.findIndex(t => (t.type === 'vein' || t.type === 'wild') && !t.owner);
        if (openIdx >= 0) {
          const rCfg = GE.getRegionConfig(candidateFounder.regionId);
          const usedNames = new Set(ctx.state.sects.map(s => s.name));
          const newSect = generateSectDefinition({ ...rCfg, sectTier: candidateFounder.realmIndex >= 4 ? 2 : 1 }, openIdx, usedNames, ctx.state.sects.length);
          ctx.state.sects.push(newSect);
          regTiles[openIdx].type = 'sect'; regTiles[openIdx].sectId = newSect.id; regTiles[openIdx].name = newSect.name; regTiles[openIdx].owner = newSect.id;

          ctx.state.rogueNpcs = ctx.state.rogueNpcs.filter(r => r.id !== candidateFounder.id);
          candidateFounder.sectId = newSect.id; candidateFounder.role = '掌门'; candidateFounder.loyalty = 95;
          candidateFounder.tileIndex = openIdx; candidateFounder.formerSectTitle = null;
          ctx.state.npcs.push(candidateFounder);
          for (let k = 0; k < 3; k++) {
            const d = createNpc({ sectId: newSect.id, realmIndex: 0, subStage: 0, role: '弟子', regionId: rCfg.id, tileIndex: openIdx });
            fn.registerKnownName(d); ctx.state.npcs.push(d);
          }
          fn.addBiography(candidateFounder, `于${rCfg.name}开宗立派，创立【${newSect.name}】并任掌门。`, true);
          const rebirthMsg = `【道统新生】散修强者「${candidateFounder.name}」于${rCfg.name}开宗立派，创立【${newSect.name}】！`;
          GE.addLog(ctx.state.year, 'sect', rebirthMsg);
          fn.addChronicle(rCfg.id, rebirthMsg);
        }
      }
    }

    for (const rCfg of ctx.state.regionConfigs) fn.checkAndFormRegionAlliance(rCfg.id);
    if (ctx.state.year - ctx.state.lastMarketRefreshYear >= 10) fn.refreshMarketStock(false);
    if (p.sectId && ctx.state.year !== ctx.state.lastTaskRefreshYear) GE.refreshSectTasks(false);
    if (ctx.state.year % 100 === 0) GE.pruneForStorage();

    GE.rebuildSpatialIndex();

    // 9. 敌宗追杀、死敌寻仇 & 五大主动压迫事件（含天机血榜悬赏）
    let pursuitEvent = null;
    let confrontationEvent = null;
    let gateDefenseEvent = null;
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
      if (ctx.state.pendingUltimatum) {
        ultimatumEvent = ctx.state.pendingUltimatum;
        ctx.state.pendingUltimatum = null;
      }
      const pTile = GE.getTile(p.regionId, p.tileIndex);
      const isHighExposure = pTile.type === 'market' || (pTile.type === 'sect' && pTile.sectId !== p.sectId);
      const exposureProb = isHighExposure ? 0.20 : 0.05;

      const hostileSects = ctx.state.sects.filter(s => s.alive && s.id !== p.sectId && s.affinity < -30 && s.pursuitCooldown === 0);
      for (const hSect of hostileSects) {
        if (Math.random() < exposureProb) {
          hSect.pursuitCooldown = 10;
          const sameReg = hSect.regionId === p.regionId;
          const hPool = ctx.state.npcs.filter(n =>
            n.sectId === hSect.id && !n.isSecludedAncestor && !n.transit && n.status !== '秘境中' && n.status !== '闭关中' && (n.injuredYears || 0) === 0 &&
            (sameReg || n.realmIndex >= 3)
          );
          const maxHRealm = hPool.reduce((mx, n) => Math.max(mx, n.realmIndex), -1);
          if (hPool.length === 0 || p.realmIndex - maxHRealm >= 2) {
            const bFee = Math.round(500 * GameConfig.REALMS[p.realmIndex].priceMult);
            if (hSect.treasury >= bFee) {
              hSect.treasury -= bFee;
              p.bounty = (p.bounty || 0) + 25;
              GE.addLog(ctx.state.year, 'player', `【耗资加赏】${hSect.name}暂无合适跨洲/同阶战力截杀${p.name}，遂耗资 ${GameUtils.formatNumber(bFee)} 灵石在天机血榜追加悬赏 +25（当前 ${p.bounty}）！`);
            }
            continue;
          }
          const pursuer = hPool.slice().sort((a, b) => Math.abs(a.realmIndex - p.realmIndex) - Math.abs(b.realmIndex - p.realmIndex))[0];
          pursuer.regionId = p.regionId;
          pursuer.tileIndex = p.tileIndex;
          GE.rebuildSpatialIndex();

          if (p.sectId) {
            const ownSect = GE.getSect(p.sectId);
            const curOwnTile = GE.getTile(p.regionId, p.tileIndex);
            if (ownSect && ownSect.alive && curOwnTile && curOwnTile.owner === ownSect.id) {
              gateDefenseEvent = {
                ownSectId: ownSect.id,
                hostileSectId: hSect.id,
                pursuerId: pursuer.id,
                regionId: p.regionId,
                tileIndex: p.tileIndex,
                fineAmount: Math.max(100, 120 + (p.realmIndex || 0) * 90),
                isHomeGate: curOwnTile.type === 'sect'
              };
              break;
            } else if (ownSect && ownSect.alive && (hSect.regionId === ownSect.regionId || pursuer.realmIndex >= 3) && Math.random() < 0.30) {
              // 主角不在山门时，敌宗强者直扑本宗山门，由留守最高战力长老领衔全宗大阵合击迎敌并入军报队列
              const homeTile = GE.getTile(ownSect.regionId, ownSect.homeTileIndex);
              const jd = GE.computeJointDefenseAtTile(ownSect.regionId, ownSect.homeTileIndex, ownSect.id, pursuer.realmIndex, pursuer);
              const champion = jd.leadDefender;
              if (champion) {
                pursuer.regionId = ownSect.regionId; pursuer.tileIndex = ownSect.homeTileIndex;
                GE.rebuildSpatialIndex();
                const combatArr = GE.isCombatTileArray(homeTile);
                const brokeSup = Boolean(combatArr && jd.count >= 3 && jd.arrayMult > 1.0);
                const bRes = fn.resolveDuel(champion, pursuer, true, {
                  jointDefenseOverride: { count: jd.count, jointPower: jd.jointPower, arrayMult: jd.arrayMult, leadDefender: champion },
                  ignoreRealmSuppression: brokeSup
                });
                const atkDead = [], defDead = [];
                if (bRes.outcomeType === 'killed' && bRes.winner && bRes.winner.id === champion.id) {
                  fn.applyKarmaOnKill(pursuer, champion); GE.cleanupDeadEntityRefs(pursuer.id);
                  ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== pursuer.id);
                  atkDead.push(`${pursuer.name}(来犯者)`);
                } else if (bRes.outcomeType === 'killed' && bRes.winner && bRes.winner.id === pursuer.id) {
                  fn.applyKarmaOnKill(champion, pursuer); GE.cleanupDeadEntityRefs(champion.id);
                  ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== champion.id);
                  defDead.push(`${champion.name}(领衔守将)`);
                  pursuer.regionId = hSect.regionId; pursuer.tileIndex = hSect.homeTileIndex;
                } else {
                  pursuer.regionId = hSect.regionId; pursuer.tileIndex = hSect.homeTileIndex;
                }
                GE.setSectRelation(ownSect.id, hSect.id, '血仇');
                GE.rebuildSpatialIndex();
                const rName = (GE.getRegionConfig(ownSect.regionId) || {}).name || '九州';
                const pWonDef = Boolean(bRes.winner && bRes.winner.id === champion.id);
                GE.pushWarReport({
                  id: GameUtils.nextId('wr'),
                  reportType: 'gate_defense',
                  year: ctx.state.year,
                  atkSectId: hSect.id,
                  defSectId: ownSect.id,
                  header: { atkName: hSect.name, defName: ownSect.name, regionName: rName, tileName: ownSect.name, atkWins: !pWonDef, reportTypeLabel: '山门迎敌战', outcomeLabel: pWonDef ? `留守长老【${champion.name}】依托大阵击退来敌` : `强敌【${pursuer.name}】伤及守军退去` },
                  phase1: { atkRep: `${pursuer.name}(${GameUtils.formatRealm(pursuer.realmIndex, pursuer.subStage)})`, defRep: `${champion.name}(${GameUtils.formatRealm(champion.realmIndex, champion.subStage)})`, atkRoster: [{ id: pursuer.id, name: pursuer.name, role: pursuer.role, realmIndex: pursuer.realmIndex, realmText: GameUtils.formatRealm(pursuer.realmIndex, pursuer.subStage), power: Math.round(GE.calcCombatPower(pursuer)) }], defRoster: jd.defenders.map(d => ({ id: d.id, name: d.name, role: d.role, realmIndex: d.realmIndex, realmText: GameUtils.formatRealm(d.realmIndex, d.subStage), power: Math.round(GE.calcCombatPower(d)) })), isSuppression: false, ancestorWoke: false, arrayBurnTriggered: false, note: `主角不在山门，由留守最高战力「${champion.name}」领衔 ${jd.count} 名守军依托护山大阵迎敌。` },
                  phase2: { atkBase: bRes.defBase, defBase: bRes.atkBase, allyNames: [], allyAssist: jd.jointPower, defArrayMult: jd.arrayMult || 1, atkRoll: Number(bRes.defRoll || 1), defRoll: Number(bRes.atkRoll || 1), atkFinal: bRes.defFinal, defFinal: bRes.atkFinal, vanguardBonus: 0, legionDefBoost: jd.jointPower },
                  phase3: { atkDead, defDead, injured: [], plunder: 0, playerContrib: 0 },
                  phase4: { postActionText: `${pWonDef ? `【${ownSect.name}】守军稳固防线` : `敌方撤回，本宗重整防务`}，两宗结为血仇。` },
                  reasonSummary: bRes.summary
                });
                GE.addLog(ctx.state.year, 'sect', `【留守御敌】${hSect.name}「${pursuer.name}」趁你外出直扑山门，留守长老「${champion.name}」领全宗大阵迎战：${bRes.summary}`);
                break;
              }
            }
          }

          const battleRes = fn.resolveDuel(pursuer, p, true, { allowHomeDefense: true });
          if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
            battleRes.lootInfo = fn.handleNpcKilledByPlayer(pursuer);
          } else if (battleRes.outcomeType === 'player_dead') {
            p.alive = false; p.deathReason = p.deathReason || `遭${hSect.name}追杀者${pursuer.name}截杀身亡`;
            if (ctx.state.lastDeathReport) ctx.state.lastDeathReport.reason = p.deathReason;
          } else {
            pursuer.regionId = hSect.regionId; pursuer.tileIndex = hSect.homeTileIndex; GE.rebuildSpatialIndex();
          }
          pursuitEvent = { sectName: hSect.name, pursuer, battleRes };
          fn.enrichLatestBattleLog(`【敌宗追杀】${hSect.name}「${pursuer.name}」`, battleRes, true);
          break;
        }
      }

      // 私人死敌寻仇（低阶不跨洲瞬移：跨洲需元婴 ≥3 方能追踪）
      if (!pursuitEvent && !confrontationEvent && !gateDefenseEvent && p.alive && p.nemesisCooldown === 0) {
        const nemeses = [...ctx.state.npcs, ...ctx.state.rogueNpcs].filter(n =>
          !n.isSecludedAncestor && !n.transit && n.status !== '秘境中' && n.status !== '闭关中' && n.injuredYears === 0 &&
          (n.regionId === p.regionId || n.realmIndex >= 3) &&
          n.relations.enemyIds.includes('player') && n.realmIndex >= p.realmIndex - 1
        );
        if (nemeses.length > 0 && Math.random() < 0.08) {
          const sameRegNemeses = nemeses.filter(n => n.regionId === p.regionId);
          const pickPool = sameRegNemeses.length > 0 ? sameRegNemeses : nemeses;
          const nemesis = pickPool[GameUtils.randInt(0, pickPool.length - 1)];
          p.nemesisCooldown = fn.getOppressionCooldownLen(p.realmIndex);
          nemesis.regionId = p.regionId; nemesis.tileIndex = p.tileIndex; GE.rebuildSpatialIndex();
          const curOwnTile = p.sectId ? GE.getTile(p.regionId, p.tileIndex) : null;
          const ownSect = p.sectId ? GE.getSect(p.sectId) : null;
          if (ownSect && ownSect.alive && curOwnTile && curOwnTile.owner === ownSect.id && ((nemesis.sectId && nemesis.sectId !== ownSect.id) || nemesis.realmIndex >= p.realmIndex + 2)) {
            gateDefenseEvent = {
              ownSectId: ownSect.id,
              hostileSectId: nemesis.sectId || null,
              pursuerId: nemesis.id,
              regionId: p.regionId,
              tileIndex: p.tileIndex,
              fineAmount: Math.max(100, 120 + (p.realmIndex || 0) * 90),
              isHomeGate: curOwnTile.type === 'sect'
            };
          } else {
            const battleRes = fn.resolveDuel(nemesis, p, true, { allowHomeDefense: true });
            if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') { battleRes.lootInfo = fn.handleNpcKilledByPlayer(nemesis); }
            else if (battleRes.outcomeType === 'player_dead') {
              p.alive = false; p.deathReason = p.deathReason || `遭死敌【${nemesis.name}】寻仇格杀`;
              if (ctx.state.lastDeathReport) ctx.state.lastDeathReport.reason = p.deathReason;
            }
            nemesisEvent = { nemesis, battleRes };
            fn.enrichLatestBattleLog(`【死敌千里寻仇】${nemesis.name}`, battleRes, true);
          }
        }
      }

      // 【天机血榜】恶名悬赏缉拿（严守同门/亲友排除、山门威慑与同阶单挑/结阵合击校验）
      const inHighSectSanctuary = Boolean(playerSect && playerSect.alive && playerSect.tier >= 2 && (p.role === '掌门' || p.role === '太上长老') && p.regionId === playerSect.regionId && p.tileIndex === playerSect.homeTileIndex);
      const inSinisterSanctuary = Boolean(playerSect && playerSect.alive && playerSect.style === 'sinister' && playerSect.tier >= 2 && p.regionId === playerSect.regionId && p.tileIndex === playerSect.homeTileIndex);
      if (!inHighSectSanctuary && !inSinisterSanctuary && !ultimatumEvent && !gateDefenseEvent && !pursuitEvent && !confrontationEvent && !nemesisEvent && p.alive && p.oppressionCooldown === 0 && (p.bounty || 0) >= 80 && Math.random() < 0.14) {
        p.oppressionCooldown = fn.getOppressionCooldownLen(p.realmIndex);
        const pRegCfg = GE.getRegionConfig(p.regionId);
        const maxRegRealm = pRegCfg ? (pRegCfg.regionTier === 1 ? 4 : (pRegCfg.regionTier === 2 ? 5 : 7)) : 5;
        const pPower = GE.calcCombatPower(p);
        const childSet = new Set(p.childNpcIds || []);
        const canEnforceBounty = (n) => {
          if (!n || n.isSecludedAncestor || n.status === '秘境中' || n.status === '闭关中' || (n.injuredYears || 0) > 0) return false;
          if (n.regionId !== p.regionId && n.realmIndex < 3) return false;
          if (p.sectId && n.sectId === p.sectId) return false;
          if (GE.isSpouseOf(p, n) || GE.isKinOrMentorBetween(p, n) || childSet.has(n.id)) return false;
          if (GE.getNpcBond(n.id) >= 40) return false;
          return true;
        };
        const righteousElders = ctx.state.npcs.filter(n => {
          if (!canEnforceBounty(n)) return false;
          const ns = n.sectId ? GE.getSect(n.sectId) : null;
          return ns && ns.alive && ns.style === 'righteous' && ns.tier >= 2;
        });
        const activeRogues = ctx.state.rogueNpcs.filter(r => canEnforceBounty(r) && (r.morality || 0) <= -20);

        const singleRighteous = righteousElders.filter(n => n.realmIndex >= p.realmIndex && GE.calcCombatPower(n) >= pPower * 0.85);
        const singleRogues = activeRogues.filter(n => n.realmIndex >= p.realmIndex && GE.calcCombatPower(n) >= pPower * 0.85);
        const singlePool = singleRighteous.length > 0 ? singleRighteous : singleRogues;

        let hunter = null;
        let isJointAssault = false;
        let jointAllies = [];
        let jointAllyNames = [];

        if (singlePool.length > 0) {
          hunter = singlePool.slice().sort((a, b) => Math.abs(GE.calcCombatPower(a) - pPower) - Math.abs(GE.calcCombatPower(b) - pPower))[0];
          hunter.regionId = p.regionId;
          hunter.tileIndex = p.tileIndex;
        } else {
          // 无实力相当的单人执法者时：集结 2~3 名境界不低于主角-1阶的正道高修结阵合击（禁止低阶孤身送死）
          const allRighteousPool = ctx.state.npcs.filter(n => {
            if (!canEnforceBounty(n) || n.realmIndex < p.realmIndex - 1) return false;
            const ns = n.sectId ? GE.getSect(n.sectId) : null;
            return ns && ns.alive && ns.style === 'righteous';
          }).sort((a, b) => b.realmIndex - a.realmIndex || GE.calcCombatPower(b) - GE.calcCombatPower(a));
          const squadRogues = activeRogues.filter(r => r.realmIndex >= p.realmIndex - 1);
          const squadPool = allRighteousPool.length >= 2
            ? allRighteousPool.slice(0, Math.min(3, allRighteousPool.length))
            : [...allRighteousPool, ...squadRogues].sort((a, b) => b.realmIndex - a.realmIndex || GE.calcCombatPower(b) - GE.calcCombatPower(a)).slice(0, 3);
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
            fn.registerKnownName(hunter);
            ctx.state.rogueNpcs.push(hunter);
          }
        }
        GE.rebuildSpatialIndex();
        const hSectObj = hunter.sectId ? GE.getSect(hunter.sectId) : null;
        const hOriginName = hSectObj ? hSectObj.name : `${(GE.getRegionConfig(hunter.regionId) || { name: '九州' }).name}赏金散修`;
        const doubleCost = Math.round((p.bounty || 80) * 2 * Math.max(1, GameConfig.REALMS[p.realmIndex].priceMult));
        bountyEvent = { hunter, isEnforcer: Boolean(hSectObj), sectName: hOriginName, doubleCost, isJointAssault, jointAllies, jointAllyNames };
      }

      // 主动压迫系统（受 difficultyMode 与 oppressionCooldown 控制）
      if (!ultimatumEvent && !pursuitEvent && !confrontationEvent && !nemesisEvent && !bountyEvent && p.alive && p.oppressionCooldown === 0) {
        // 1. 宗门征召令（先锋必须从敌宗真实在册 NPC 池抽取/入籍）
        if (pendingDraftWar && ctx.state.difficultyMode === 'ruthless') {
          const enemySect = pendingDraftWar.atkSect.id === p.sectId ? pendingDraftWar.defSect : pendingDraftWar.atkSect;
          const enemyPool = ctx.state.npcs.filter(n => n.sectId === enemySect.id && !n.isSecludedAncestor && n.status !== '秘境中');
          let vanguard = enemyPool.find(n => Math.abs(n.realmIndex - p.realmIndex) <= 1) || enemyPool[0];
          if (!vanguard) {
            vanguard = createNpc({ sectId: enemySect.id, realmIndex: p.realmIndex, subStage: GameUtils.randInt(0, 3), role: '弟子', regionId: p.regionId, tileIndex: p.tileIndex });
            fn.registerKnownName(vanguard);
            ctx.state.npcs.push(vanguard);
          } else {
            vanguard.regionId = p.regionId;
            vanguard.tileIndex = p.tileIndex;
          }
          GE.rebuildSpatialIndex();
          p.oppressionCooldown = fn.getOppressionCooldownLen(p.realmIndex);
          draftEvent = { ...pendingDraftWar, enemySect, vanguard, inSeclusion: activityMode === 'seclusion' };
        }
        // 2. 宗门大比（弟子登台斗法，长老/太上/核心客卿/掌门则为主持演法）
        else if (p.sectId && ctx.state.year >= p.nextTournamentYear && (ctx.state.difficultyMode === 'ruthless' || Math.random() < 0.25)) {
          p.nextTournamentYear = ctx.state.year + GameUtils.randInt(25, 35);
          p.oppressionCooldown = fn.getOppressionCooldownLen(p.realmIndex);
          if (p.role === '弟子') {
            const sectMates = GE.getSectMembers(p.sectId, false).filter(m => !m.isSecludedAncestor && Math.abs(m.realmIndex - p.realmIndex) <= 1);
            const opponent = sectMates[0] || createNpc({ sectId: p.sectId, realmIndex: p.realmIndex, subStage: p.subStage, role: '弟子', regionId: p.regionId, tileIndex: p.tileIndex });
            if (!sectMates[0]) { fn.registerKnownName(opponent); ctx.state.npcs.push(opponent); GE.rebuildSpatialIndex(); }
            tourneyEvent = { mode: 'fighter', opponent };
          } else {
            const pSectObj = GE.getSect(p.sectId);
            const candidates = GE.getSectMembers(p.sectId, false).filter(m => !m.isSecludedAncestor && m.role === '弟子').slice(0, 2);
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
          if (p.fabao && (GE.isFabaoBacklash(p, p.fabao) || p.fabao.tier >= 3)) greed += 35;
          if (p.spiritStones > 400 * GameConfig.REALMS[p.realmIndex].priceMult) greed += 25;
          if ((p.spiritRoot.tier === 'tian' || p.spiritRoot.tier === 'yi') && (!playerSect || playerSect.tier === 1)) greed += 25;
          const playerPow = GE.calcCombatPower(p);
          const localEvilRogues = ctx.state.rogueNpcs.filter(r => r.regionId === p.regionId && (r.morality || 0) <= -35 && !r.injuredYears && r.status !== '秘境中' && GE.calcCombatPower(r) >= playerPow * 0.75);
          const worldEvilRogues = localEvilRogues.length > 0 ? localEvilRogues : ctx.state.rogueNpcs.filter(r => (r.morality || 0) <= -35 && !r.injuredYears && r.status !== '秘境中' && GE.calcCombatPower(r) >= playerPow * 0.75);
          const detMult = Math.max(0.25, 1 - (p.deterrence || 0) * 0.006);
          const shouldAmbush = (ctx.state.difficultyMode === 'ruthless' && greed >= 35 && Math.random() < 0.08 * detMult)
            || (worldEvilRogues.length > 0 && greed >= 20 && Math.random() < 0.04 * detMult);
          if (shouldAmbush) {
            p.oppressionCooldown = fn.getOppressionCooldownLen(p.realmIndex);
            let robber;
            if (worldEvilRogues.length > 0) {
              robber = worldEvilRogues[GameUtils.randInt(0, worldEvilRogues.length - 1)];
              robber.regionId = p.regionId;
              robber.tileIndex = p.tileIndex;
            } else {
              const pRegCfg = GE.getRegionConfig(p.regionId);
              const maxRegRealm = pRegCfg ? (pRegCfg.regionTier === 1 ? 4 : (pRegCfg.regionTier === 2 ? 5 : 7)) : 5;
              const rRealm = Math.min(maxRegRealm, p.realmIndex + (Math.random() < 0.35 ? 1 : 0));
              robber = createNpc({ sectId: null, realmIndex: rRealm, subStage: GameUtils.randInt(0, 3), customMorality: GameUtils.randInt(-95, -40), regionId: p.regionId, tileIndex: p.tileIndex });
              fn.registerKnownName(robber);
              ctx.state.rogueNpcs.push(robber);
            }
            GE.rebuildSpatialIndex();
            ambushEvent = { robber, greed };
          }
          // 4. 命定宿敌纠葛（仅弱肉强食模式触发）
          else if (ctx.state.difficultyMode === 'ruthless' && p.fatedRivalId && GE.getNpcById(p.fatedRivalId) && Math.random() < 0.05) {
            const rival = GE.getNpcById(p.fatedRivalId);
            p.oppressionCooldown = fn.getOppressionCooldownLen(p.realmIndex);
            rival.regionId = p.regionId; rival.tileIndex = p.tileIndex; GE.rebuildSpatialIndex();
            if (p.injuredYears > 0 || Math.random() < 0.5) {
              const battleRes = fn.resolveDuel(rival, p, false);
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
          if (Math.random() < 0.012) adventureEvent = fn.buildAdventureInstance('seclusion');
        } else if (activityMode === 'travel') {
          const travelProb = p.realmIndex <= 2 ? 0.08 : (p.realmIndex <= 5 ? 0.04 : 0.015);
          if (Math.random() < travelProb) adventureEvent = fn.buildAdventureInstance('wild');
        }
      }

      // NPC 主动因果事件（拜师求教 / 纳徒收徒 / 熟人来访，6 年防刷冷却）
      if (p.alive && !ultimatumEvent && !adventureEvent && !pursuitEvent && !confrontationEvent && !nemesisEvent && !bountyEvent && !draftEvent && !tourneyEvent && !ambushEvent && !rivalEvent && (p.lastNpcProactiveYear || 0) <= ctx.state.year - 6) {
        if (!p.relations.masterId && p.realmIndex <= 2 && p.spiritRoot && (p.spiritRoot.tier === 'tian' || p.spiritRoot.tier === 'yi') && Math.random() < 0.10) {
          const pool = (p.sectId ? GE.getSectMembers(p.sectId, false) : [...ctx.state.npcs, ...ctx.state.rogueNpcs].filter(n => n.regionId === p.regionId))
            .filter(n => !n.isSecludedAncestor && n.status !== '秘境中' && n.realmIndex >= p.realmIndex + 2);
          if (pool.length > 0) {
            const masterCand = pool[GameUtils.randInt(0, pool.length - 1)];
            p.lastNpcProactiveYear = ctx.state.year;
            proactiveMasterEvent = { master: masterCand, npc: masterCand };
          }
        } else if ((p.relations.apprenticeIds || []).length < 3 && p.realmIndex >= 1 && Math.random() < 0.06) {
          const pool = (p.sectId ? GE.getSectMembers(p.sectId, false) : [...ctx.state.npcs, ...ctx.state.rogueNpcs].filter(n => n.regionId === p.regionId))
            .filter(n => !n.isSecludedAncestor && n.status !== '秘境中' && n.realmIndex < p.realmIndex && !n.relations.masterId && !n.relations.enemyIds.includes('player'));
          if (pool.length > 0) {
            const appCand = pool[GameUtils.randInt(0, pool.length - 1)];
            p.lastNpcProactiveYear = ctx.state.year;
            proactiveApprenticeEvent = { candidate: appCand, npc: appCand };
          }
        } else if (Math.random() < 0.08) {
          const closePool = [...ctx.state.npcs, ...ctx.state.rogueNpcs].filter(n =>
            !n.isSecludedAncestor && n.status !== '秘境中' &&
            (GE.getNpcBond(n.id) >= 45 || GE.isSpouseOf(p, n) || n.id === p.relations.masterId || (p.relations.apprenticeIds || []).includes(n.id))
          );
          if (closePool.length > 0) {
            const visitor = closePool[GameUtils.randInt(0, closePool.length - 1)];
            const modes = ['gift_talk', 'rescue', 'outing'];
            const visitType = modes[GameUtils.randInt(0, modes.length - 1)];
            p.lastNpcProactiveYear = ctx.state.year;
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
              fn.registerKnownName(foe);
              ctx.state.rogueNpcs.push(foe);
              GE.rebuildSpatialIndex();
            }
            npcVisitEvent = { npc: visitor, visitType, foe };
          }
        }
      }

      // 周期性天劫考校（化神/炼虚每 400 年小天劫，合体/大乘每 1000 年大天劫）
      let minorTribulationEvent = null;
      if (p.alive && p.realmIndex >= 4 && p.nextTribulationYear && ctx.state.year >= p.nextTribulationYear) {
        p.nextTribulationYear = ctx.state.year + (p.realmIndex >= 6 ? 1000 : 400);
        minorTribulationEvent = {
          realmIndex: p.realmIndex,
          isGreat: p.realmIndex >= 6,
          year: ctx.state.year,
          costStones: Math.round(GameConfig.REALMS[p.realmIndex].priceMult * 220),
          hasXian: Boolean((p.gongfa && p.gongfa.tier >= 3) || (p.fabao && p.fabao.tier >= 3))
        };
      }

      // 高阶师尊/同宗长老主动指点传功（6 年冷却，仅当师尊境界严格高于主角时触发，修为按阶衰减）
      if (!ultimatumEvent && !minorTribulationEvent && !adventureEvent && !proactiveMasterEvent && !proactiveApprenticeEvent && !npcVisitEvent && p.alive && (p.lastMentorTeachYear || 0) <= ctx.state.year - 6 && p.subStage < 3 && Math.random() < 0.08) {
        const masterNpc = p.relations.masterId ? GE.getNpcById(p.relations.masterId) : null;
        let mentor = null;
        if (masterNpc && !masterNpc.isSecludedAncestor && masterNpc.status !== '秘境中' && masterNpc.realmIndex > p.realmIndex && GE.getNpcBond(masterNpc.id) >= 55) {
          mentor = masterNpc;
        } else if (p.sectId && p.role === '弟子') {
          const elders = GE.getSectMembers(p.sectId, false).filter(n => !n.isSecludedAncestor && (n.role === '太上长老' || n.role === '长老' || n.role === '掌门') && n.realmIndex > p.realmIndex && GE.getNpcBond(n.id) >= 55);
          if (elders.length > 0) mentor = elders[GameUtils.randInt(0, elders.length - 1)];
        }
        if (mentor) {
          p.lastMentorTeachYear = ctx.state.year;
          const teachPct = p.realmIndex <= 1 ? 0.18 : (p.realmIndex <= 3 ? 0.10 : (p.realmIndex <= 5 ? 0.05 : 0.025));
          const mentorCap = Math.round((GameConfig.REALMS[mentor.realmIndex] ? GameConfig.REALMS[mentor.realmIndex].expPerSub : GameConfig.REALMS[p.realmIndex].expPerSub) * 0.20);
          const expGain = Math.max(15, Math.min(mentorCap, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * teachPct)));
          const subTxt = fn.addPlayerExp(expGain);
          fn.addCombatInsight(4);
          let itemText = '';
          if (Math.random() < 0.25) {
            const rewardTier = mentor.realmIndex >= 6 ? 3 : (mentor.realmIndex >= 4 ? 2 : (mentor.realmIndex >= 2 ? 1 : 0));
            const gif = Math.random() < 0.55 ? GE.createGongfa(rewardTier) : GE.createFabao(rewardTier);
            fn.addToPlayerBag(gif);
            itemText = `并赐下<b>[${gif.gradeName}] ${gif.name}</b>（已存入储物袋）！`;
          }
          fn.addBiography(p, `得${mentor.name}主动传功指点，获益良多。`, false);
          GE.addLog(ctx.state.year, 'player', `【长老传功】${mentor.name}心血来潮悉心指点${p.name}，修为 +${expGain}、感悟 +4！`);
          mentorTeachEvent = { mentor, expGain, insightGain: 4, subTxt, itemText };
        }
      }

      // 后宫道侣争风吃醋风波（在世道侣 >= 2 时每年 6% 概率触发）
      let haremJealousyEvent = null;
      const livingSpouses = (p.relations.spouseIds && p.relations.spouseIds.length > 0 ? p.relations.spouseIds : (p.relations.spouseId ? [p.relations.spouseId] : []))
        .map(id => GE.getNpcById(id)).filter(Boolean);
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

      if (!p.alive) GE.inscribeHallOfFame(p);
      ctx.hooks.onYearEnd.forEach(fn => fn(ctx.state));
      if (!options.skipSave) GE.saveToStorage();

      const remLifespan = p.lifespan - p.age;
      if (!p.alive) return { interrupted: true, reason: 'dead', pursuitEvent, confrontationEvent, nemesisEvent, bountyEvent, inheritanceEvents };
      if (desperateSiegeEvent) return { interrupted: true, reason: 'desperate_siege', desperateSiegeEvent, inheritanceEvents };
      if (minorTribulationEvent) return { interrupted: true, reason: 'minor_tribulation', minorTribulationEvent, inheritanceEvents };
      if (ultimatumEvent) return { interrupted: true, reason: 'sect_ultimatum', ultimatumEvent, inheritanceEvents };
      if (gateDefenseEvent) return { interrupted: true, reason: 'gate_defense', gateDefenseEvent, inheritanceEvents };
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
      const nextWarRep = GE.popNextPendingWarReport();
      if (nextWarRep) {
        return { interrupted: true, reason: 'war_report', warReportEvent: nextWarRep, inheritanceEvents };
      }
      if (remLifespan <= 5) return { interrupted: true, reason: 'lifespan', remLifespan, inheritanceEvents };
      if (justHitBottleneck && !options.skipBottleneckInterrupt) return { interrupted: true, reason: 'bottleneck', inheritanceEvents };

      return { interrupted: false, inheritanceEvents };
    }

    if (!p.alive) GE.inscribeHallOfFame(p);
    ctx.hooks.onYearEnd.forEach(fn => fn(ctx.state));
    if (!options.skipSave) GE.saveToStorage();

    const remLifespan = p.lifespan - p.age;
    if (!p.alive) return { interrupted: true, reason: 'dead', pursuitEvent, confrontationEvent, nemesisEvent, bountyEvent, inheritanceEvents };
    if (zhuazhouEvent) return { interrupted: true, reason: 'child_zhuazhou', zhuazhouEvent, inheritanceEvents };
    if (remLifespan <= 5) return { interrupted: true, reason: 'lifespan', remLifespan, inheritanceEvents };
    if (justHitBottleneck && !options.skipBottleneckInterrupt) return { interrupted: true, reason: 'bottleneck', inheritanceEvents };

    return { interrupted: false, inheritanceEvents };
  }

  function runSeclusion(years) {
    let elapsed = 0;
    const allInheritances = [];
    fn.recordHistorySnapshot();
    for (let i = 0; i < years; i++) {
      const tick = stepOneYear({ skipSave: true, skipSnapshot: true, activityMode: 'seclusion' });
      elapsed += 1;
      if (tick.inheritanceEvents && tick.inheritanceEvents.length > 0) allInheritances.push(...tick.inheritanceEvents);
      if (tick.interrupted) {
        if (elapsed % 10 !== 0) fn.recordHistorySnapshot();
        GE.saveToStorage();
        return { completed: false, elapsed, ...tick, inheritanceEvents: allInheritances };
      }
      if ((i + 1) % 10 === 0) fn.recordHistorySnapshot();
    }
    if (elapsed % 10 !== 0) fn.recordHistorySnapshot();
    GE.saveToStorage();
    return { completed: true, elapsed, inheritanceEvents: allInheritances };
  }

  function runSmartSeclusion(maxYears = 500) {
    const p = ctx.state.player;
    if (!p.alive) return { completed: false, elapsed: 0, reason: 'dead' };
    const startRealm = p.realmIndex;
    const startSub = p.subStage;
    const startedInjured = (p.injuredYears || 0) > 0;
    let elapsed = 0;
    const allInheritances = [];
    fn.recordHistorySnapshot();

    for (let i = 0; i < maxYears; i++) {
      const tick = stepOneYear({ skipSave: true, skipSnapshot: true, activityMode: 'seclusion' });
      elapsed += 1;
      if (tick.inheritanceEvents && tick.inheritanceEvents.length > 0) allInheritances.push(...tick.inheritanceEvents);
      if (tick.interrupted) {
        if (elapsed % 10 !== 0) fn.recordHistorySnapshot();
        GE.saveToStorage();
        return { completed: false, elapsed, ...tick, inheritanceEvents: allInheritances };
      }
      if (p.realmIndex > startRealm || p.subStage > startSub) {
        if (elapsed % 10 !== 0) fn.recordHistorySnapshot();
        GE.saveToStorage();
        return { completed: true, smartReason: 'substage', elapsed, inheritanceEvents: allInheritances };
      }
      if (startedInjured && (p.injuredYears || 0) === 0) {
        if (elapsed % 10 !== 0) fn.recordHistorySnapshot();
        GE.saveToStorage();
        return { completed: true, smartReason: 'healed', elapsed, inheritanceEvents: allInheritances };
      }
      if (p.lowStoneSlowdown) {
        if (elapsed % 10 !== 0) fn.recordHistorySnapshot();
        GE.saveToStorage();
        return { completed: true, smartReason: 'low_stone', elapsed, inheritanceEvents: allInheritances };
      }
      if ((i + 1) % 10 === 0) fn.recordHistorySnapshot();
    }
    if (elapsed % 10 !== 0) fn.recordHistorySnapshot();
    GE.saveToStorage();
    return { completed: true, smartReason: 'timeout', elapsed, inheritanceEvents: allInheritances };
  }

  // ================= 三段式宗门任务堂 & 藏经阁兑换 =================

  Object.assign(GE, { initWorld, stepOneYear, runSeclusion, runSmartSeclusion });
  Object.assign(fn, { rollNpcEquipTier, getAliveNameSet, createNpc, generateSectDefinition, populateSectNpcs, balanceSameTierSects, assignFatedRival, assignSectGarrisons });
})(window.GameEngine);
