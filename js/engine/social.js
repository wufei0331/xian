/**
 * =========================================================================
 * 社交好感、师徒道侣双修、子嗣轮回与天机情报 (js/engine/social.js)
 * =========================================================================
 */
(function (GE) {
  const ctx = GE._ctx;
  const fn = GE._fn;

  function getNpcVisibility(npc) {
    const p = ctx.state.player;
    const intelUnlocked = Boolean(p.unlockedIntel[npc.id]);
    const sameSect = Boolean(p.sectId && npc.sectId && p.sectId === npc.sectId);
    const rootText = npc.spiritRoot ? `${npc.spiritRoot.name}（${npc.spiritRoot.subtypeName}）` : '未知';

    if (sameSect && (p.role === '长老' || p.role === '太上长老' || p.role === '掌门')) {
      return {
        realmVisible: true, statsVisible: true, exactAlignmentVisible: true,
        realmText: GameUtils.formatRealm(npc.realmIndex, npc.subStage),
        powerText: GameUtils.formatNumber(GE.calcCombatPower(npc)),
        physiqueText: npc.physique.toFixed(2) + '×', rootText,
        moralityText: `${npc.morality}（${GameUtils.getMoralityTag(npc.morality)}）`,
        loyaltyText: `${npc.loyalty}（${GameUtils.getLoyaltyTag(npc.loyalty, false)}）`,
        ageText: `${npc.age} / ${npc.lifespan}年`,
        gongfaText: GE.formatItemShort(npc.gongfa), fabaoText: GE.formatItemShort(npc.fabao, npc), fullyUnlocked: true
      };
    }

    if (sameSect && p.role === '弟子') {
      const statsVisible = npc.role === '弟子' || intelUnlocked;
      return {
        realmVisible: true, statsVisible, exactAlignmentVisible: false,
        realmText: GameUtils.formatRealm(npc.realmIndex, npc.subStage),
        powerText: statsVisible ? GameUtils.formatNumber(GE.calcCombatPower(npc)) : '???',
        physiqueText: statsVisible ? npc.physique.toFixed(2) + '×' : '???',
        rootText: statsVisible ? rootText : '???',
        moralityText: GameUtils.getMoralityTag(npc.morality), loyaltyText: GameUtils.getLoyaltyTag(npc.loyalty, false),
        ageText: statsVisible ? `${npc.age} / ${npc.lifespan}年` : '???',
        gongfaText: statsVisible ? GE.formatItemShort(npc.gongfa) : '隐匿未现',
        fabaoText: statsVisible ? GE.formatItemShort(npc.fabao, npc) : '隐匿未现',
        fullyUnlocked: statsVisible
      };
    }

    const realmVisible = npc.realmIndex <= p.realmIndex + 1 || intelUnlocked;
    const statsVisible = intelUnlocked;
    return {
      realmVisible, statsVisible, exactAlignmentVisible: false,
      realmText: realmVisible ? GameUtils.formatRealm(npc.realmIndex, npc.subStage) : '深不可测',
      powerText: statsVisible ? GameUtils.formatNumber(GE.calcCombatPower(npc)) : '???',
      physiqueText: statsVisible ? npc.physique.toFixed(2) + '×' : '???',
      rootText: statsVisible ? rootText : '???',
      moralityText: GameUtils.getMoralityTag(npc.morality), loyaltyText: GameUtils.getLoyaltyTag(npc.loyalty, !npc.sectId),
      ageText: statsVisible ? `${npc.age} / ${npc.lifespan}年` : '???',
      gongfaText: statsVisible ? GE.formatItemShort(npc.gongfa) : '隐匿未现',
      fabaoText: statsVisible ? GE.formatItemShort(npc.fabao, npc) : '隐匿未现',
      fullyUnlocked: statsVisible
    };
  }

  function getSectMacroVisibility(sect) {
    const p = ctx.state.player;
    const exact = (p.sectId === sect.id && (p.role === '长老' || p.role === '太上长老' || p.role === '掌门')) || Boolean(sect.intelUnlocked);
    return {
      exact,
      treasuryText: exact ? `${GameUtils.formatNumber(sect.treasury)} 灵石` : GameUtils.getTreasuryFuzzyTag(sect.treasury),
      aggrText: exact ? `${sect.aggressiveness} / 100` : GameUtils.getAggressivenessFuzzyTag(sect.aggressiveness),
      powerText: exact ? GameUtils.formatNumber(GE.getSectConventionalPower(sect.id)) : '???（需长老以上或天机情报）'
    };
  }

  // ================= 社交与因果 =================
  function getNpcBond(npcId) {
    const p = ctx.state.player;
    if (!p.npcBonds) p.npcBonds = {};
    if (npcId in p.npcBonds) return p.npcBonds[npcId];
    const npc = GE.getNpcById(npcId);
    if (!npc) return 0;
    const initial = GameUtils.clamp(Math.round(15 - Math.abs(p.morality - npc.morality) * 0.25), -40, 25);
    p.npcBonds[npcId] = initial;
    return initial;
  }

  function getGiftCost(npc) { return Math.round(40 * GameConfig.REALMS[npc.realmIndex].priceMult); }

  function calcTemperamentDelta(p, npc) {
    if (!p || !npc) return 60;
    const pSect = p.sectId ? GE.getSect(p.sectId) : null;
    const nSect = npc.sectId ? GE.getSect(npc.sectId) : null;
    const oppSect = Boolean(
      pSect && nSect &&
      ((pSect.style === 'righteous' && nSect.style === 'sinister') ||
       (pSect.style === 'sinister' && nSect.style === 'righteous'))
    );
    const pElems = GE.getRootElements(p.spiritRoot);
    const nElems = GE.getRootElements(npc.spiritRoot);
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
    const p = ctx.state.player;
    const npc = GE.getNpcById(npcId);
    if (!p || !p.alive || !npc) return { ok: false, msg: '对象不存在或不在世。' };
    if (!GE.isSameLocation(p, npc)) return { ok: false, msg: '需与该高阶大能身处同一地块，方可登门叩关求道！' };
    const gap = npc.realmIndex - p.realmIndex;
    if (gap < 2) return { ok: false, msg: '仅对高出你 ≥ 2 个大境界的大能需要【叩关求道】。' };
    if (npc.relations.enemyIds.includes('player') || p.relations.enemyIds.includes(npc.id)) {
      return { ok: false, msg: '双方既有血仇在身，登门岂非自投罗网！' };
    }
    if (npc.lastSeekDaoYear === ctx.state.year) {
      return { ok: false, msg: `今年已在「${npc.name}」洞府前叩关求道过，请待来年再试诚心。` };
    }
    npc.lastSeekDaoYear = ctx.state.year;

    const rTier = p.spiritRoot ? p.spiritRoot.tier : 'wei';
    const rootBaseMap = { wei: 0.005, zhen: 0.02, yi: 0.06, tian: 0.15 };
    const pRoot = rootBaseMap[rTier] || 0.005;
    const sameSect = Boolean(p.sectId && npc.sectId && p.sectId === npc.sectId);
    const bSameSect = sameSect ? 0.05 : 0;
    const pElems = GE.getRootElements(p.spiritRoot);
    const nElems = GE.getRootElements(npc.spiritRoot);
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
      const subTxt = fn.addPlayerExp(expGain);
      fn.addCombatInsight(6);
      const pKey = GE.getPojingKeyForRealm(p.realmIndex);
      let pillGift = '';
      if (Math.random() < 0.45) {
        p.pills[pKey] = (p.pills[pKey] || 0) + 1;
        pillGift = `，更随手赐下一枚 <b>${GameConfig.PILLS[pKey].name}</b>`;
      }
      fn.addBiography(p, `于洞府外叩关诚感${npc.name}（${GameUtils.formatRealm(npc.realmIndex, npc.subStage)}），蒙大能破格接见论道！`, true);
      GE.addLog(ctx.state.year, 'player', `【叩关奇迹】${p.name}诚心感动「${npc.name}」（垂青率 ${(chance * 100).toFixed(1)}%），获破格接见传法、好感解锁上限并直达 ${p.npcBonds[npc.id]}！`);
      GE.saveToStorage();
      return {
        ok: true, success: true, chancePct: (chance * 100).toFixed(1),
        msg: `仙缘垂青（命中率 ${(chance * 100).toFixed(1)}%）！「<b>${npc.name}</b>」竟被你的道心或资质打动，亲自打开禁制接见演法！<br>修为 <b>+${expGain}</b>${subTxt ? `（${subTxt}）` : ''}、实战感悟 +6${pillGift}，且好感飙升至 <b>${p.npcBonds[npc.id]}</b>并破格放开互动上限！`
      };
    }

    // 失败分支
    if ((npc.morality || 0) < 0 && Math.random() < 0.25) {
      fn.applyInjury(p, 1);
      const nextBond = Math.max(-100, getNpcBond(npc.id) - 15);
      p.npcBonds[npc.id] = nextBond;
      GE.addLog(ctx.state.year, 'danger', `【叩关受创】${p.name}贸然叩关打扰「${npc.name}」清修，遭大能威压震伤 1 年（好感 -15）。`);
      GE.saveToStorage();
      return {
        ok: true, success: false, injured: true, chancePct: (chance * 100).toFixed(1),
        msg: `「<b>${npc.name}</b>」性情阴狠最厌蝼蚁聒噪（垂青率 ${(chance * 100).toFixed(1)}%），一道神念威压横扫而出将你震退，<b>重伤 1 年 · 好感 -15</b>！`
      };
    }
    const nextBond = Math.max(-100, getNpcBond(npc.id) - 3);
    p.npcBonds[npc.id] = nextBond;
    GE.saveToStorage();
    return {
      ok: true, success: false, injured: false, chancePct: (chance * 100).toFixed(1),
      msg: `「<b>${npc.name}</b>」淡漠拂袖闭门不纳（垂青率 ${(chance * 100).toFixed(1)}%），你无功而返（好感 -3）。`
    };
  }

  function giftNpc(npcId) {
    const p = ctx.state.player;
    const npc = GE.getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标修士已不在人世。' };
    if (!GE.isSameLocation(p, npc)) return { ok: false, msg: '需先移动至目标所在地块方可赠礼！' };
    if (npc.lastGiftYear === ctx.state.year) return { ok: false, msg: `今年已向${npc.name}赠过礼。` };
    const barrier = checkNpcSocialBarrier(p, npc);
    if (!barrier.ok) return { ok: false, rejected: true, msg: barrier.msg };
    const cost = getGiftCost(npc);
    if (p.spiritStones < cost) return { ok: false, msg: `灵石不足！向${GameConfig.REALMS[npc.realmIndex].name}修士赠礼需 ${cost} 灵石。` };

    p.spiritStones -= cost; npc.lastGiftYear = ctx.state.year;
    const dM = calcTemperamentDelta(p, npc);
    const rawDelta = GameUtils.randInt(25, 40);
    const alignGiftMult = dM <= 50 ? 1.20 : (dM > 110 ? 0.50 : 1.0);
    const delta = Math.max(1, Math.round(rawDelta * barrier.giftMult * alignGiftMult));
    const curBond = getNpcBond(npcId);
    const next = barrier.maxBond < 100
      ? Math.min(barrier.maxBond, Math.max(-100, curBond + delta))
      : GameUtils.clamp(curBond + delta, -100, 100);
    p.npcBonds[npcId] = next;
    const actualDelta = next - curBond;
    const alignNote = dM <= 50 ? '（脾性相投，收益 +20%）' : (dM > 110 ? '（道心水火，收益减半）' : '');
    const deltaTag = actualDelta === 0 ? '+0（已达好感上限）' : `+${actualDelta}`;
    GE.addLog(ctx.state.year, 'player', `【礼尚往来】${p.name}赠予${npc.name} ${cost} 灵石礼单，好感 ${deltaTag}（现 ${next}）。`);
    GE.saveToStorage();
    return { ok: true, bondDelta: actualDelta, msg: `花费 ${cost} 灵石赠礼，${npc.name}对你私人好感变为 <b>${next}</b>（${deltaTag}）${alignNote}！` };
  }

  function giftItemToNpc(npcId, bagIndexOrPillKey) {
    const p = ctx.state.player;
    const npc = GE.getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标修士已不在人世。' };
    if (!GE.isSameLocation(p, npc)) return { ok: false, msg: '需先移动至目标所在地块方可赠物！' };
    if (npc.lastGiftYear === ctx.state.year) return { ok: false, msg: `今年已向${npc.name}赠过礼。` };
    const barrier = checkNpcSocialBarrier(p, npc);
    if (!barrier.ok) return { ok: false, rejected: true, bondDelta: 0, msg: barrier.msg };

    let giftObj = null;
    let isPill = false;
    let pillKey = null;
    if (bagIndexOrPillKey === 'pojing' || bagIndexOrPillKey === 'xisui' || bagIndexOrPillKey === 'wenmai' || String(bagIndexOrPillKey).startsWith('pojing_')) {
      isPill = true;
      pillKey = bagIndexOrPillKey === 'pojing' ? GE.getPojingKeyForRealm(npc.realmIndex) : bagIndexOrPillKey;
      if (bagIndexOrPillKey === 'pojing' && ((p.pills && p.pills[pillKey]) || 0) <= 0) {
        const fallbackKey = ['pojing_supreme', 'pojing_high', 'pojing_mid', 'pojing_low'].find(k => (p.pills[k] || 0) > 0);
        if (fallbackKey) pillKey = fallbackKey;
      }
      if (((p.pills && p.pills[pillKey]) || 0) <= 0) return { ok: false, msg: '储物袋中暂无此类丹药！' };
      const tierMap = { pojing_low: 0, pojing_mid: 1, wenmai: 1, pojing_high: 2, pojing_supreme: 3, xisui: 4 };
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

    // 5 档境界拒收门槛：合体/大乘拒收宝品及以下(<=2)；化神/炼虚拒收灵品及以下(<=1)；结丹/元婴拒收凡品(0)；洗髓灵液 tier=4 均接收
    if (npc.realmIndex >= 6 && (giftObj.tier || 0) <= 2) {
      return {
        ok: false, rejected: true, bondDelta: 0,
        msg: `${npc.name}（${GameConfig.REALMS[npc.realmIndex].name}）神色淡然地推回了【${giftObj.name}】：“宝品及以下微末之物，难入我辈法眼。”（好感 +0，物品未消耗）`
      };
    }
    if (npc.realmIndex >= 4 && npc.realmIndex <= 5 && (giftObj.tier || 0) <= 1) {
      return {
        ok: false, rejected: true, bondDelta: 0,
        msg: `${npc.name}（${GameConfig.REALMS[npc.realmIndex].name}）神色淡然地推回了【${giftObj.name}】：“灵品及以下凡俗之物，老夫实在无用。”（好感 +0，物品未消耗）`
      };
    }
    if (npc.realmIndex >= 2 && npc.realmIndex <= 3 && (giftObj.tier || 0) === 0) {
      return {
        ok: false, rejected: true, bondDelta: 0,
        msg: `${npc.name}摆了摆手推回【${giftObj.name}】：“道友请回，区区凡品入不了眼。”（好感 +0，物品未消耗）`
      };
    }

    npc.lastGiftYear = ctx.state.year;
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

    const deltaTable = { 0: [24, 32], 1: [32, 42], 2: [40, 52], 3: [48, 60], 4: [58, 72] };
    const deltaRange = deltaTable[giftObj.tier || 0] || [24, 32];
    const rawDelta = GameUtils.randInt(deltaRange[0], deltaRange[1]);
    const itemMult = barrier.gap === 3 ? 0.25 : 1.0;
    const delta = Math.max(1, Math.round(rawDelta * itemMult));
    const curBond = getNpcBond(npcId);
    const next = barrier.maxBond < 100
      ? Math.min(barrier.maxBond, Math.max(-100, curBond + delta))
      : GameUtils.clamp(curBond + delta, -100, 100);
    p.npcBonds[npcId] = next;
    const actualDelta = next - curBond;
    const deltaTag = actualDelta === 0 ? '+0（已达好感上限）' : `+${actualDelta}`;
    GE.addLog(ctx.state.year, 'player', `【厚礼相赠】${p.name}将【${giftObj.name}】赠予${npc.name}，好感 ${deltaTag}（现 ${next}）。`);
    GE.saveToStorage();
    return { ok: true, bondDelta: actualDelta, msg: `赠出【${giftObj.name}】，${npc.name}好感变为 <b>${next}</b>（${deltaTag}）${barrier.gap === 3 ? '（跨 3 阶收益折减且上限锁死 55）' : ''}！` };
  }

  function canFreeloadHighNpc(p, npc) {
    return checkNpcSocialBarrier(p, npc).ok;
  }

  function talkWithNpc(npcId) {
    const p = ctx.state.player;
    const npc = GE.getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标修士已不在人世。' };
    if (!GE.isSameLocation(p, npc)) return { ok: false, msg: '需先移动至目标所在地块方可交谈！' };
    if (npc.relations.enemyIds.includes('player') || p.relations.enemyIds.includes(npc.id)) return { ok: false, msg: '双方有死仇在身，对方岂会与你清谈！' };
    if (npc.lastTalkYear === ctx.state.year) return { ok: false, msg: `今年已与${npc.name}论道交谈过。` };
    const barrier = checkNpcSocialBarrier(p, npc);
    if (!barrier.ok) {
      return { ok: false, rejected: true, msg: barrier.msg };
    }

    npc.lastTalkYear = ctx.state.year;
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
    const actualDelta = next - curBond;
    const deltaStr = actualDelta > 0 ? `+${actualDelta}` : (actualDelta === 0 && delta > 0 ? '+0（已达好感上限）' : `${actualDelta}`);
    GE.addLog(ctx.state.year, 'player', `【把茶论道】${p.name}与${npc.name}${talkDesc}（ΔM=${dM}），私人好感变为 ${next}（${deltaStr}）。`);
    GE.saveToStorage();
    return { ok: true, bondDelta: actualDelta, msg: `与${npc.name}${talkDesc}（好感变化 <b>${deltaStr}</b> → <b>${next}</b>）！` };
  }

  function sparWithNpc(npcId) {
    const p = ctx.state.player;
    const npc = GE.getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标修士已不在人世。' };
    if (!GE.isSameLocation(p, npc)) return { ok: false, msg: '需先移动至目标所在地块方可切磋请教！' };
    if (npc.relations.enemyIds.includes('player') || p.relations.enemyIds.includes(npc.id)) return { ok: false, msg: '双方有死仇在身！' };
    if (npc.lastSparYear === ctx.state.year) return { ok: false, msg: `今年已向${npc.name}切磋请教过。` };
    const barrier = checkNpcSocialBarrier(p, npc);
    if (!barrier.ok) {
      return { ok: false, rejected: true, msg: barrier.msg };
    }

    npc.lastSparYear = ctx.state.year;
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
    const actualDelta = next - curBond;
    const deltaStr = actualDelta > 0 ? `+${actualDelta}` : (actualDelta === 0 && delta > 0 ? '+0（已达好感上限）' : `${actualDelta}`);
    const sect = p.sectId ? GE.getSect(p.sectId) : null;
    const yanwuBonus = (sect && npc.sectId === sect.id) ? GE.getSectHallBonuses(sect).yanwuInsightBonus : 0;
    const insightGain = dM <= 50 ? Math.round((5 + yanwuBonus) * 1.2) : (5 + yanwuBonus);
    fn.addCombatInsight(insightGain);
    GE.addLog(ctx.state.year, 'player', `【切磋请教】${p.name}向${npc.name}讨教，好感变为 ${next}（${deltaStr}）、实战感悟 +${insightGain}。`);
    GE.saveToStorage();
    return { ok: true, bondDelta: actualDelta, insightGain, msg: `切磋完毕${moodNote}！与${npc.name}好感变为 <b>${next}</b>（${deltaStr}），实战感悟 +${insightGain}！` };
  }

  function teachDisciple(npcId) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    const npc = GE.getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标已不在人世。' };
    if (!GE.isSameLocation(p, npc)) return { ok: false, msg: '需先抵达同格方可传道授业！' };
    const isMyApprentice = npc.relations && npc.relations.masterId === 'player';
    const isLeaderOrElderSameSect = Boolean(p.sectId && npc.sectId === p.sectId && (p.role === '长老' || p.role === '太上长老' || p.role === '掌门'));
    if (!isMyApprentice && !isLeaderOrElderSameSect) {
      return { ok: false, msg: '仅限宗门长老/掌门指点同宗弟子，或指点自己的亲传弟子！' };
    }
    if (npc.realmIndex > p.realmIndex || (npc.realmIndex === p.realmIndex && npc.subStage > p.subStage)) {
      return { ok: false, msg: '对方修为并不低于你，无需传道指点！' };
    }
    if ((p.teachCountThisYear || 0) >= 2) return { ok: false, msg: '每年最多传道授业 2 次，今年精力已尽！' };
    if (npc.lastTeachYear === ctx.state.year) return { ok: false, msg: `今年已指点过${npc.name}。` };

    p.teachCountThisYear = (p.teachCountThisYear || 0) + 1;
    npc.lastTeachYear = ctx.state.year;

    const sect = p.sectId ? GE.getSect(p.sectId) : null;
    const yanwuBonus = sect ? GE.getSectHallBonuses(sect).yanwuCultBonus : 0;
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
    GE.addLog(ctx.state.year, 'player', `【传道授业】${p.name}倾囊指点${npc.name}，助其修为 +${expGain}、忠诚 +10、好感 +18${teachContrib > 0 ? `，获宗门贡献 +${teachContrib}` : ''}！`);
    return {
      ok: true,
      msg: `传道完毕！${npc.name}修为 +${expGain}、忠诚 +10、好感 +18${teachContrib > 0 ? `，你获宗门贡献 +${teachContrib}、亲密度 +5` : ''}！`
    };
  }

  function becomeApprentice(npcId) {
    const p = ctx.state.player;
    const npc = GE.getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标不在人世。' };
    if (!GE.isSameLocation(p, npc)) return { ok: false, msg: '需先抵达同格方可拜师！' };
    if (GE.isSpouseOf(p, npc)) return { ok: false, msg: '对方乃你双修道侣，岂可逾礼互拜师徒！' };
    if (p.relations.masterId) return { ok: false, msg: '你已有师尊在世。' };
    if (npc.realmIndex < p.realmIndex + 1) return { ok: false, msg: '对方需高于你至少 1 个大境界方可拜师！' };
    if (npc.relations.enemyIds.includes('player') || p.relations.enemyIds.includes(npc.id)) return { ok: false, msg: '双方有死仇在身！' };
    const bond = getNpcBond(npc.id);
    const sameSect = Boolean(p.sectId && npc.sectId && p.sectId === npc.sectId);
    const threshold = sameSect ? 40 : 50;
    if (bond < threshold) return { ok: false, msg: `${sameSect ? '同门' : '外宗/散修'}拜师需私人好感 ≥ ${threshold}（当前 ${bond}）。` };

    p.relations.masterId = npc.id; npc.relations.apprenticeIds.push('player');
    fn.addBiography(p, `于${GE.getRegionConfig(p.regionId).name}拜${npc.name}为师。`, true);
    fn.addBiography(npc, `收下${p.name}为亲传弟子。`, true);
    GE.addLog(ctx.state.year, 'player', `【拜师学艺】${p.name}拜入${npc.name}门下，获师尊指点修炼速度 +12%！`);
    return { ok: true, msg: `恭喜！正式拜【${npc.name}】为师，师尊境界高于你期间修炼速度 +12%！` };
  }

  function takeApprentice(npcId) {
    const p = ctx.state.player;
    const npc = GE.getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标不在人世。' };
    if (!GE.isSameLocation(p, npc)) return { ok: false, msg: '需先抵达同格方可收徒！' };
    if (GE.isSpouseOf(p, npc)) return { ok: false, msg: '对方乃你双修道侣，岂可逾礼互拜师徒！' };
    if (p.relations.apprenticeIds.length >= 3) return { ok: false, msg: '亲传弟子已满 3 名上限！' };
    if (npc.relations.masterId) return { ok: false, msg: '对方已有师承。' };
    if (p.realmIndex < npc.realmIndex + 1) return { ok: false, msg: '你需高于对方至少 1 个大境界方可收徒！' };
    if (npc.relations.enemyIds.includes('player') || p.relations.enemyIds.includes(npc.id)) return { ok: false, msg: '双方有死仇在身！' };
    const bond = getNpcBond(npc.id);
    if (bond < 60) return { ok: false, msg: `私人好感需 ≥ 60 方可收徒（当前 ${bond}）。` };

    npc.relations.masterId = 'player'; p.relations.apprenticeIds.push(npc.id);
    fn.addBiography(p, `收${npc.name}为亲传弟子。`, true);
    fn.addBiography(npc, `拜${p.name}为师，成为其亲传弟子。`, true);
    GE.addLog(ctx.state.year, 'player', `【开枝散叶】${p.name}收${npc.name}为亲传弟子！`);
    return { ok: true, msg: `恭喜！你已收【${npc.name}】为亲传弟子（${p.relations.apprenticeIds.length}/3）！` };
  }

  function getPlayerMaxSpouses(p = ctx.state.player) {
    if (!p) return 1;
    let base = 1;
    if (p.realmIndex === 2) base = 2;
    else if (p.realmIndex === 3) base = 3;
    else if (p.realmIndex >= 4) base = 5;
    const sect = p.sectId ? GE.getSect(p.sectId) : null;
    if (sect && sect.alive && (sect.style === 'sinister' || (sect.name && sect.name.includes('合欢')))) {
      base += 1;
    }
    return base;
  }

  function syncPlayerSpouseFields(p = ctx.state.player) {
    if (!p || !p.relations) return;
    if (!Array.isArray(p.relations.spouseIds)) {
      p.relations.spouseIds = p.relations.spouseId ? [p.relations.spouseId] : [];
    }
    p.relations.spouseIds = [...new Set(p.relations.spouseIds)].filter(Boolean);
    p.relations.spouseId = p.relations.spouseIds[0] || null;
  }

  function marryNpc(npcId) {
    const p = ctx.state.player;
    const npc = GE.getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标不在人世。' };
    if (!GE.isSameLocation(p, npc)) return { ok: false, msg: '需先抵达同格方可结道侣！' };
    if ((p.gender || 'male') === (npc.gender || 'male')) return { ok: false, msg: '结为双修道侣须为阴阳相济之异性修士！' };
    if (GE.isKinOrMentorBetween(p, npc)) return { ok: false, msg: '对方乃你直系亲属或师徒尊卑，岂可逾礼结为道侣！' };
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
    fn.addBiography(p, `与${npc.name}结为双修道侣（共 ${p.relations.spouseIds.length} 位）。`, true);
    fn.addBiography(npc, `与${p.name}结为双修道侣。`, true);
    GE.addLog(ctx.state.year, 'player', `【仙侣奇缘】${p.name}与${npc.name}结为道侣（${p.relations.spouseIds.length}/${maxSpouses}）！`);
    return { ok: true, msg: `恭喜！你与【${npc.name}】结为双修道侣（当前道侣 ${p.relations.spouseIds.length}/${maxSpouses}）！` };
  }

  // ================= 随行同道、双修求嗣与子嗣成长 =================
  function getCompanionCombatSummary(entity) {
    if (!entity || !entity.isPlayer) return { bonus: 0, activeCompanions: [], passiveMasters: [] };
    const p = ctx.state.player;
    const playerBase = GE.calcCombatPower(p);
    const capPerComp = Math.round(playerBase * 0.80);
    let bonus = 0;
    const activeCompanions = [];
    const passiveMasters = [];
    const validIds = [];

    for (const cId of (p.companionIds || [])) {
      const npc = GE.getNpcById(cId);
      if (!npc || npc.isSecludedAncestor) continue;
      validIds.push(cId);
      if (!GE.isSameLocation(p, npc) || (npc.injuredYears || 0) > 0) continue;
      if (p.relations.masterId === npc.id && npc.realmIndex >= p.realmIndex + 2) {
        passiveMasters.push(npc);
        continue; // 护道高阶师尊不主动参战碾压低阶局，仅提供致命兜底护道
      }
      if (npc.realmIndex <= p.realmIndex + 1) {
        const contrib = Math.min(capPerComp, Math.round(GE.calcCombatPower(npc) * 0.25));
        bonus += contrib;
        activeCompanions.push({ npc, contrib });
      }
    }
    p.companionIds = validIds;
    return { bonus, activeCompanions, passiveMasters };
  }

  function toggleCompanion(npcId) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if (!Array.isArray(p.companionIds)) p.companionIds = [];
    const npc = GE.getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标已不在人世。' };

    if (p.companionIds.includes(npcId)) {
      p.companionIds = p.companionIds.filter(id => id !== npcId);
      return { ok: true, joined: false, msg: `已礼送【${npc.name}】返回各自驻地/行止。` };
    }

    if (!GE.isSameLocation(p, npc)) return { ok: false, msg: '需与目标同处一地，方能邀为随行同道！' };
    if (p.companionIds.length >= 2) return { ok: false, msg: '随行同道已达 2 人上限！' };
    if (npc.isSecludedAncestor) return { ok: false, msg: '闭死关的太上老祖不可离山随行！' };
    if (npc.sectId && npc.sectId !== p.sectId && npc.role === '掌门') return { ok: false, msg: '外宗掌门一宗之主，岂可舍弃山门随你游历！' };
    if ((npc.injuredYears || 0) > 0) return { ok: false, msg: '对方重伤未愈，不宜随行涉险。' };

    const bond = getNpcBond(npc.id);
    const hasCloseRel = GE.isSpouseOf(p, npc) || p.relations.masterId === npc.id || (p.relations.apprenticeIds || []).includes(npc.id);
    if (bond < 70 && !hasCloseRel) {
      return { ok: false, msg: `需好感 ≥ 70（至交）或结为道侣/师徒方可邀为随行同道（当前好感 ${bond}）。` };
    }
    if (bond < 70 && hasCloseRel && p.relations.enemyIds.includes(npc.id)) {
      return { ok: false, msg: '双方关系破裂，无法同行！' };
    }

    p.companionIds.push(npc.id);
    fn.syncCompanionsToPlayer();
    GE.addLog(ctx.state.year, 'player', `【结伴同行】${p.name}邀得「${npc.name}」为随行同道，携手闯荡九州！`);
    return { ok: true, joined: true, msg: `【${npc.name}】已加入随行队伍（${p.companionIds.length}/2）！` };
  }

  function doubleCultivateWithSpouse(spouseNpcId = null) {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    syncPlayerSpouseFields(p);
    if (p.relations.spouseIds.length === 0) return { ok: false, msg: '你尚无道侣在世。' };
    let spouse = spouseNpcId ? GE.getNpcById(spouseNpcId) : null;
    if (spouse && !p.relations.spouseIds.includes(spouse.id)) spouse = null;
    if (!spouse) {
      const sameTileSpouses = p.relations.spouseIds.map(id => GE.getNpcById(id)).filter(n => n && GE.isSameLocation(p, n));
      spouse = sameTileSpouses[0] || GE.getNpcById(p.relations.spouseIds[0]);
    }
    if (!spouse) return { ok: false, msg: '你的道侣已不在人世。' };
    if (!GE.isSameLocation(p, spouse)) return { ok: false, msg: `需先与道侣【${spouse.name}】抵达同一地块方可双修！` };
    if (p.lastDoubleCultYear === ctx.state.year) return { ok: false, msg: '今年已与道侣共行双修之礼。' };

    p.lastDoubleCultYear = ctx.state.year;
    if (!Array.isArray(p.children)) p.children = [];

    const getDoubleCultRatio = (rIdx) => (rIdx <= 1 ? 0.04 : (rIdx <= 3 ? 0.02 : (rIdx <= 5 ? 0.008 : 0.003)));
    const pGain = Math.max(4, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * getDoubleCultRatio(p.realmIndex)));
    if (p.subStage < 3) fn.addPlayerExp(pGain);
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
        const childName = GameUtils.genName(childGender, fn.getAliveNameSet(), matchedSurname);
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
          birthYear: ctx.state.year,
          age: 0,
          spiritRoot: GE.createSpiritRoot(childRootTier),
          physique: Number(GameUtils.randFloat(0.95, 1.25).toFixed(2)),
          zhuazhouChosen: false,
          zhuazhouTag: '',
          spouseId: spouse.id,
          spouseName: spouse.name
        };
        p.children.push(childObj);
        fn.addBiography(p, `与道侣${spouse.name}双修得子嗣【${childName}】（${childObj.spiritRoot.subtypeName}）。`, true);
        fn.addChronicle(p.regionId, `【仙裔降世】${p.name}与道侣${spouse.name}诞下子嗣「${childName}」，身怀【${childObj.spiritRoot.subtypeName}】！`);
        GE.addLog(ctx.state.year, 'player', `【喜得仙裔】${p.name}与道侣${spouse.name}双修喜诞子嗣「${childName}」（${childObj.spiritRoot.subtypeName}）！`);
        childMsg = `<br><span style="color:var(--gold)">🎉 喜得麟儿！双修之际天降灵光，你与${spouse.name}诞下子嗣【${childName}】（${childObj.spiritRoot.subtypeName}）！</span>`;
      }
    }

    if (!childMsg) {
      GE.addLog(ctx.state.year, 'player', `【道侣双修】${p.name}与${spouse.name}灵力交融共参大道，修为各增 ${pGain}，好感 +5。`);
    }
    return {
      ok: true,
      msg: `与${spouse.name}灵肉交融、共参大道！你修为 +${pGain}，道侣修为 +${sGain}，好感 +5（现 ${nextBond}）！${childMsg}`
    };
  }

  function resolveChildZhuazhou(childId, choiceKey) {
    const p = ctx.state.player;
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
        child.spiritRoot = GE.createSpiritRoot(nextTierMap[curT]);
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
      fn.addCombatInsight(10);
      child.zhuazhouTag = '抓周·道典';
      desc = `翻开古拙道经咿呀诵读，连你也受童子天音触动，实战/修行感悟 +10！`;
    } else {
      const stones = Math.round(60 * GameConfig.REALMS[p.realmIndex].priceMult);
      p.spiritStones += stones;
      child.zhuazhouTag = '抓周·灵石';
      desc = `抱起聚宝灵石笑逐颜开，族中长辈贺礼盈门，获赠 ${stones} 灵石！`;
    }

    fn.addBiography(p, `为周岁子嗣【${child.name}】举行抓周礼：${desc}`, false);
    GE.addLog(ctx.state.year, 'player', `【周岁抓周】${p.name}子嗣「${child.name}」抓周：${desc}`);
    GE.saveToStorage();
    return { ok: true, msg: desc };
  }

  function graduateChildToNpc(child) {
    const p = ctx.state.player;
    const childSectId = p.sectId || null;
    const cGender = child.gender === 'female' ? 'female' : (child.gender === 'male' ? 'male' : (Math.random() < 0.5 ? 'male' : 'female'));
    const newNpc = fn.createNpc({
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
      const mSp = GE.getAllSpouseIds(p).map(id => GE.getNpcById(id)).find(sp => sp && sp.name === child.spouseName);
      if (mSp) parentIds.push(mSp.id);
    }
    newNpc.relations.parentIds = [...new Set(parentIds)];
    if (child.zhuazhouTag === '抓周·剑胎' && (!newNpc.fabao || newNpc.fabao.tier < 1)) {
      newNpc.fabao = GE.createFabao(1);
    }
    fn.registerKnownName(newNpc);
    p.npcBonds[newNpc.id] = 85;
    if (childSectId) ctx.state.npcs.push(newNpc);
    else ctx.state.rogueNpcs.push(newNpc);
    if (!Array.isArray(p.childNpcIds)) p.childNpcIds = [];
    p.childNpcIds.push(newNpc.id);

    fn.addBiography(newNpc, `身为${p.name}之子嗣，十六岁开脉成年，正式踏入修仙界！`, true);
    fn.addBiography(p, `子嗣【${newNpc.name}】年满十六成材入世（${newNpc.spiritRoot.subtypeName}）。`, true);
    GE.addLog(ctx.state.year, 'player', `【子嗣成材】你的子嗣「${newNpc.name}」年满 16 岁正式踏入仙途，可在同格与其互动或选为【兵解传功】继任人！`);
    return newNpc;
  }

  function combineSuixiShards() {
    const p = ctx.state.player;
    if (!p.alive) return { ok: false, msg: '主角已逝。' };
    if ((p.suixiShards || 0) < 3) return { ok: false, msg: `洗髓残片不足 3 片（当前 ${p.suixiShards || 0}/3）。` };
    p.suixiShards -= 3;
    p.pills.xisui = (p.pills.xisui || 0) + 1;
    GE.addLog(ctx.state.year, 'player', `【残片合丹】${p.name}集齐 3 枚洗髓残片，炼化合成【洗髓灵液 / 补天丹】×1！`);
    GE.saveToStorage();
    return { ok: true, msg: `3 枚洗髓残片灵光合一，成功炼成 <b>【洗髓灵液 / 补天丹】×1</b>！` };
  }

  function getIntelCost(npc) { return GameConfig.REALMS[npc.realmIndex].intelCost; }
  function getSectIntelCost(sect) {
    if (!sect) return 0;
    return sect.tier === 3 ? 6000 : (sect.tier === 2 ? 1800 : 400);
  }
  function isPlayerAtTianji() { const t = GE.getTile(ctx.state.player.regionId, ctx.state.player.tileIndex); return t && t.type === 'tianji'; }

  function buyIntel(npcId) {
    const p = ctx.state.player;
    const npc = GE.getNpcById(npcId);
    if (!npc) return { ok: false, msg: '目标修士已不在人世。' };
    if (!isPlayerAtTianji()) return { ok: false, msg: '需先移动至任一大洲的【天机分楼】地块，方可购买情报！' };
    if (p.unlockedIntel[npc.id]) return { ok: false, msg: '该修士情报已解锁。' };
    const cost = getIntelCost(npc);
    if (p.spiritStones < cost) return { ok: false, msg: `灵石不足！需 ${cost} 灵石。` };
    p.spiritStones -= cost; p.unlockedIntel[npc.id] = true;
    GE.addLog(ctx.state.year, 'player', `【天机问卜】花费 ${cost} 灵石购得「${npc.name}」详尽底细。`);
    return { ok: true, msg: `花费 ${cost} 灵石，已彻底揭开「${npc.name}」的信息迷雾！` };
  }

  function buySectIntel(sectId) {
    const p = ctx.state.player;
    const sect = GE.getSect(sectId);
    if (!sect || !sect.alive) return { ok: false, msg: '宗门已不存在。' };
    if (!isPlayerAtTianji()) return { ok: false, msg: '需先移动至【天机分楼】购买宗门情报！' };
    if (sect.intelUnlocked) return { ok: false, msg: '该宗宏观数据已探明。' };
    const cost = getSectIntelCost(sect);
    if (p.spiritStones < cost) return { ok: false, msg: `灵石不足，购买该宗情报需 ${cost} 灵石。` };
    p.spiritStones -= cost; sect.intelUnlocked = true;
    GE.addLog(ctx.state.year, 'player', `【天机探宗】花费 ${cost} 灵石购得【${sect.name}】宏观情报。`);
    return { ok: true, msg: `已揭开【${sect.name}】的底蕴、进攻性与战力情报！` };
  }

  // ================= 严苛三重入宗门槛 + 退宗 + 开宗立派 =================
  function acceptBountyTarget(npcId) {
    const p = ctx.state.player;
    if (!p || !p.alive) return { ok: false, msg: '主角已逝。' };
    if (!isPlayerAtTianji()) return { ok: false, msg: '需先移动至任一大洲的【天机分楼】地块，方可揭榜领赏！' };
    p.activeBounties = Array.isArray(p.activeBounties) ? p.activeBounties : [];
    if (p.activeBounties.includes(npcId)) return { ok: false, msg: '你已接下该目标悬赏，可前往其所在地格格杀领赏！' };
    if (p.activeBounties.length >= 2) return { ok: false, msg: '同时至多接取 2 份天机血榜悬赏！' };
    const npc = GE.getNpcById(npcId);
    if (!npc || (npc.bounty || 0) <= 0) return { ok: false, msg: '目标已不在人世或未入天机血榜。' };
    p.activeBounties.push(npc.id);
    p.unlockedIntel[npc.id] = true;
    const rCfg = GE.getRegionConfig(npc.regionId);
    const tile = GE.getTile(npc.regionId, npc.tileIndex);
    const estReward = Math.round(npc.bounty * 2.5 * GameConfig.REALMS[npc.realmIndex].priceMult);
    GE.addLog(ctx.state.year, 'player', `【天机揭榜】${p.name}接下血榜追杀令，目标「${npc.name}」（悬赏 ${npc.bounty} · 预估赏金 ${estReward} 灵石），已免费探明行踪！`);
    GE.saveToStorage();
    return {
      ok: true,
      msg: `已承接血榜悬赏：<b>${npc.name}</b>（赏格 ${npc.bounty}，斩杀可得 <b>${estReward} 灵石</b>、感悟+10、善恶+10）！<br>天机楼已免费解锁其底细与定位：<b>${rCfg ? rCfg.name : ''} · ${tile ? tile.name : ''}</b>。`
    };
  }

  function resolveHaremJealousy(ev, choice) {
    const p = ctx.state.player;
    if (!ev || !p || !p.alive) return { ok: false, title: '后宅风波', msg: '风波已平。' };
    const spAId = ev.spouseAId || (ev.spouseA && ev.spouseA.id);
    const spBId = ev.spouseBId || (ev.spouseB && ev.spouseB.id);
    const spA = spAId ? GE.getNpcById(spAId) : null;
    const spB = spBId ? GE.getNpcById(spBId) : null;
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
        fn.addBiography(p, `因后宅失和，道侣「${sp.name}」心灰意冷割袍断义。`, true);
        fn.addBiography(sp, `与${p.name}情义破裂，断绝道侣名分。`, true);
        GE.addLog(ctx.state.year, 'player', `【情义断绝】道侣「${sp.name}」因好感跌破 -30（${b}），愤然解除道侣契约！`);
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
        GE.addLog(ctx.state.year, 'player', `【一碗端平】${p.name}耗费 ${pacifyCost} 灵石安抚两位道侣，后宅重归和睦！`);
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
    GE.saveToStorage();
    return { ok: true, title: '后宅风波结果', msg };
  }

  // ================= 兵解传功轮回 =================
  function getEligibleHeirs() {
    if (!ctx.state) return [];
    const p = ctx.state.player;
    const ids = new Set();
    for (const cId of (p.childNpcIds || [])) ids.add(cId);
    for (const sId of (p.relations.spouseIds || [])) ids.add(sId);
    if (p.relations.spouseId) ids.add(p.relations.spouseId);
    for (const aId of (p.relations.apprenticeIds || [])) ids.add(aId);
    const list = [];
    for (const id of ids) {
      const npc = GE.getNpcById(id);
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
    const oldP = ctx.state.player;
    const heir = GE.getNpcById(heirNpcId);
    if (!heir) return { ok: false, msg: '该继任者已不在人世。' };
    const isChild = (oldP.childNpcIds || []).includes(heir.id);
    const isSpouse = (oldP.relations.spouseIds || []).includes(heir.id) || oldP.relations.spouseId === heir.id;
    const relLabel = isChild ? '先辈' : (isSpouse ? '道侣' : '师尊');

    ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== heir.id);
    ctx.state.rogueNpcs = ctx.state.rogueNpcs.filter(n => n.id !== heir.id);
    ctx.state.knownNames[oldP.id] = oldP.name;

    const oldEnemies = [...(oldP.relations.enemyIds || [])];
    const oldBag = [...(oldP.bag || [])];
    if (oldP.fabao) oldBag.push(oldP.fabao);
    if (oldP.gongfa) oldBag.push(oldP.gongfa);

    let newFabao = heir.fabao;
    // 修复兵解传功自动穿戴越阶法宝自残：仅当法宝不触发越阶反噬时才自动装备，否则放入储物袋
    if (oldP.fabao && !GE.isFabaoBacklash(heir, oldP.fabao) && (!newFabao || oldP.fabao.tier > newFabao.tier)) {
      if (newFabao) oldBag.push(newFabao);
      newFabao = oldP.fabao;
      const idx = oldBag.findIndex(i => i.id === oldP.fabao.id);
      if (idx >= 0) oldBag.splice(idx, 1);
    }

    const mergedEnemies = new Set(heir.relations.enemyIds || []);
    for (const eId of oldEnemies) {
      if (eId === heir.id) continue;
      const eNpc = GE.getNpcById(eId);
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
    for (const n of ctx.state.npcs) remapId(n);
    for (const r of ctx.state.rogueNpcs) remapId(r);
    for (const s of (ctx.state.sects || [])) {
      if (s.saintChildId === heir.id) s.saintChildId = 'player';
    }
    for (const ex of (ctx.state.expeditions || [])) {
      if (ex.leaderId === heir.id) { ex.leaderId = null; ex.hasPlayer = true; }
      if (Array.isArray(ex.memberIds) && ex.memberIds.includes(heir.id)) {
        ex.memberIds = ex.memberIds.filter(id => id !== heir.id);
        ex.hasPlayer = true;
      }
    }

    const oldMemId = `prev_player_${ctx.state.year}_${Math.random().toString(36).slice(2, 6)}`;
    if (!ctx.state.memorialArchive) ctx.state.memorialArchive = {};
    const oldSect = oldP.sectId ? GE.getSect(oldP.sectId) : null;
    ctx.state.memorialArchive[oldMemId] = {
      id: oldMemId,
      name: oldP.name,
      gender: oldP.gender || 'male',
      sectName: oldSect ? oldSect.name : '散修',
      role: oldP.role || '散修',
      realmText: GameUtils.formatRealm(oldP.realmIndex, oldP.subStage),
      rootTier: oldP.spiritRoot ? oldP.spiritRoot.tier : 'wei',
      rootName: oldP.spiritRoot ? oldP.spiritRoot.subtypeName : '未知灵根',
      age: oldP.age,
      deathYear: ctx.state.year,
      biography: [...(oldP.biography || [])]
    };
    ctx.state.knownNames[oldMemId] = oldP.name;

    const newStones = Math.floor((oldP.spiritStones || 0) * 0.5) + GameUtils.randInt(40, 120);
    const bio = [...(heir.biography || [])];
    bio.push({ year: ctx.state.year, text: `承接${relLabel}【${oldP.name}】兵解传功衣钵，续写此世仙途！`, critical: true });
    if (bio.length > GameConfig.MAX_BIO) bio.splice(0, bio.length - GameConfig.MAX_BIO);

    ctx.state.player = {
      id: 'player', isPlayer: true, gender: heir.gender || 'male', name: heir.name, age: heir.age, lifespan: heir.lifespan,
      realmIndex: heir.realmIndex, subStage: heir.subStage, exp: heir.exp,
      spiritRoot: heir.spiritRoot, physique: heir.physique, morality: heir.morality, loyalty: heir.loyalty || 80,
      spiritStones: newStones, combatInsight: 35,
      sectId: heir.sectId, role: heir.sectId ? heir.role : '散修',
      status: heir.injuredYears > 0 ? '重伤' : '正常', injuredYears: heir.injuredYears || 0, daoInjury: heir.daoInjury || 0,
      breakPity: 0, secretFatigue: 0, lastWenmaiYear: -10, craftThisYear: false, caveRental: null,
      bountyDeterrence: 0, lastCallHelpYear: -20, bountiesCompleted: 0, activeBounties: [],
      lastNpcProactiveYear: ctx.state.year, expeditionId: heir.status === '远征中' ? ((ctx.state.expeditions || []).find(e => e.hasPlayer) || { id: null }).id : null, demotedCooldown: 0,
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
      nextTournamentYear: ctx.state.year + 25,
      alive: true, ascended: false, hallInscribed: false, peakCombatPower: 0, deathReason: '', exploredThisYear: false,
      regionId: heir.regionId, tileIndex: heir.tileIndex
    };
    syncPlayerSpouseFields(ctx.state.player);
    fn.enforceBagSoftCap();
    ctx.state.player.peakCombatPower = GE.calcCombatPower(ctx.state.player);
    GE.refreshSectTasks(true);

    delete ctx.state.player.npcBonds[heir.id];
    delete ctx.state.player.unlockedIntel[heir.id];
    fn.registerKnownName(ctx.state.player);
    fn.assignFatedRival(true);
    ctx.state.pendingEvent = null;
    ctx.state.pendingWarReport = null;
    ctx.state.pendingWarReportQueue = [];
    ctx.state.lastDeathReport = null;
    if (ctx.state.player.sectId) fn.rerankSect(ctx.state.player.sectId, true);
    GE.rebuildSpatialIndex();
    ctx.state.viewRegionId = ctx.state.player.regionId; ctx.state.selectedTileIndex = ctx.state.player.tileIndex;

    const cMsg = `【兵解传功】${oldP.name}仙逝之际兵解传功，其${isSpouse ? '道侣' : '高徒'}【${ctx.state.player.name}】承接衣钵续写此世！`;
    GE.addLog(ctx.state.year, 'player', cMsg); fn.addChronicle(ctx.state.player.regionId, cMsg);
    GE.saveToStorage();
    return { ok: true, msg: cMsg };
  }

  // ================= 存档防爆清理、v5 自动存档与 3 手动槽位 =================

  Object.assign(GE, { getNpcVisibility, getSectMacroVisibility, getNpcBond, getGiftCost, checkNpcSocialBarrier, seekDaoGuidance, giftNpc, giftItemToNpc, talkWithNpc, sparWithNpc, teachDisciple, becomeApprentice, takeApprentice, getPlayerMaxSpouses, marryNpc, getCompanionCombatSummary, toggleCompanion, doubleCultivateWithSpouse, resolveChildZhuazhou, combineSuixiShards, getIntelCost, getSectIntelCost, isPlayerAtTianji, buyIntel, buySectIntel, acceptBountyTarget, resolveHaremJealousy, getEligibleHeirs, reincarnateIntoHeir });
  Object.assign(fn, { calcTemperamentDelta, canFreeloadHighNpc, syncPlayerSpouseFields, graduateChildToNpc });
})(window.GameEngine);
