/**
 * =========================================================================
 * 主动压迫事件、NPC 拜访与小天劫结算 (js/engine/events.js)
 * =========================================================================
 */
(function (GE) {
  const ctx = GE._ctx;
  const fn = GE._fn;

  function getOppressionCooldownLen(realmIndex) {
    if (realmIndex <= 1) return GameUtils.randInt(5, 8);
    if (realmIndex <= 3) return GameUtils.randInt(12, 18);
    return GameUtils.randInt(25, 45);
  }

  function resolveWealthAmbush(ambushEvent, choiceIdx) {
    const p = ctx.state.player;
    const robberId = ambushEvent && (ambushEvent.robberId || (ambushEvent.robber && ambushEvent.robber.id));
    const robber = robberId ? GE.getNpcById(robberId) : (ambushEvent ? ambushEvent.robber : null);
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
      fn.addBiography(p, `遭${robber.name}截道劫掠，被迫${lostDesc}，誓雪此耻！`, true);
      GE.addLog(ctx.state.year, 'player', `【怀璧屈辱】${p.name}遭${robber.name}截道，被迫${lostDesc}保命！`);
      GE.saveToStorage();
      return { fought: false, title: '屈辱买命 · 来日方长', msg: `你忍辱${lostDesc}，${robber.name}得意放行。你已将其名字刻入血仇列传！` };
    } else if (choiceIdx === 1) {
      // 搬出靠山威慑
      const sect = p.sectId ? GE.getSect(p.sectId) : null;
      const master = p.relations.masterId ? GE.getNpcById(p.relations.masterId) : null;
      let backingPower = 0;
      let backingName = '';
      if (sect && sect.tier >= 2) { backingPower += sect.tier * 25; backingName = `${sect.name}`; }
      if (master && master.realmIndex > robber.realmIndex) { backingPower += (master.realmIndex - robber.realmIndex) * 35; backingName += (backingName ? '与师尊' : '师尊') + master.name; }
      const rate = GameUtils.clamp(0.15 + backingPower * 0.01 - (robber.realmIndex - p.realmIndex) * 0.15, 0.08, 0.90);
      if (backingName && Math.random() < rate) {
        GE.addLog(ctx.state.year, 'player', `【名号震慑】${p.name}搬出${backingName}威名，吓退截道恶徒${robber.name}！`);
        GE.saveToStorage();
        return { fought: false, title: '名号震慑 · 宵小退避', msg: `你冷声报出【${backingName}】名号，${robber.name}神色一凛权衡利弊后，终究拱手退去！` };
      }
      // 威慑失败 -> 激怒开战
      const battleRes = fn.resolveDuel(p, robber, true, { allowHomeDefense: true });
      if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
        const li = fn.handleNpcKilledByPlayer(robber);
        battleRes.lootInfo = li; battleRes.aftermath = li.extraMsg;
      } else if (battleRes.outcomeType === 'player_dead') {
        p.alive = false; p.deathReason = `怀璧其罪遭${robber.name}截道格杀`;
        if (ctx.state.lastDeathReport) ctx.state.lastDeathReport.reason = p.deathReason;
      }
      fn.enrichLatestBattleLog('威慑失败 · 生死血战', battleRes, false);
      GE.saveToStorage();
      return { fought: true, title: '威慑失败 · 生死血战', enemy: robber, battleRes };
    } else {
      const battleRes = fn.resolveDuel(p, robber, true, { allowHomeDefense: true });
      if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
        const li = fn.handleNpcKilledByPlayer(robber);
        battleRes.lootInfo = li; battleRes.aftermath = li.extraMsg;
      } else if (battleRes.outcomeType === 'player_dead') {
        p.alive = false; p.deathReason = `怀璧其罪与${robber.name}死战力竭而亡`;
        if (ctx.state.lastDeathReport) ctx.state.lastDeathReport.reason = p.deathReason;
      }
      fn.enrichLatestBattleLog('宁死不屈 · 血战到底', battleRes, false);
      GE.saveToStorage();
      return { fought: true, title: '宁死不屈 · 血战到底', enemy: robber, battleRes };
    }
  }

  function resolveSectDraft(draftEvent, accept) {
    const p = ctx.state.player;
    const sect = GE.getSect(p.sectId);
    const isForceBreak = accept === 'force_break';
    const atkSectId = draftEvent && (draftEvent.atkSectId || (draftEvent.atkSect && draftEvent.atkSect.id));
    const defSectId = draftEvent && (draftEvent.defSectId || (draftEvent.defSect && draftEvent.defSect.id));
    const atkSect = atkSectId ? GE.getSect(atkSectId) : (draftEvent ? draftEvent.atkSect : null);
    const defSect = defSectId ? GE.getSect(defSectId) : (draftEvent ? draftEvent.defSect : null);
    const vanguardId = draftEvent && (draftEvent.vanguardId || (draftEvent.vanguard && draftEvent.vanguard.id));
    const vanguard = vanguardId ? GE.getNpcById(vanguardId) : (draftEvent ? draftEvent.vanguard : null);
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
          const wRes = fn.executeSectWar(atkSect, defSect, atkSect.regionId, tileIdx, 0);
          warSummary = `<br><b>前线战报：</b>${wRes.summary}`;
        }
        ctx.state.pendingEvent = null;
        GE.addLog(ctx.state.year, 'sect', `【闭关未成拒召】${p.name}因行功紧要未能破关驰援，宗门好感 -25，前线照常开战。`);
        GE.saveToStorage();
        return { fought: false, title: '闭关未成 · 拒召留守', msg: `你因功法行至紧要关头未能强行破关，宗门虽颇有微词（好感度 <b>-25</b>），但未夺你职位。${warSummary}` };
      }
      if (p.role === '太上长老' || p.role === '长老') { p.role = '弟子'; p.demotedCooldown = 10; }
      else if (p.role !== '掌门') { p.sectId = null; p.role = '散修'; }
      let warSummary = '';
      if (atkSect && defSect && atkSect.alive && defSect.alive && tileIdx >= 0) {
        const wRes = fn.executeSectWar(atkSect, defSect, atkSect.regionId, tileIdx, 0);
        warSummary = `<br><b>前线战报：</b>${wRes.summary}`;
      }
      ctx.state.pendingEvent = null;
      GE.addLog(ctx.state.year, 'sect', `【抗命拒召】${p.name}拒绝宗门征召，好感 -40 并遭降职/逐出，前线照常开战！`);
      GE.saveToStorage();
      return { fought: false, title: '抗命拒召 · 宗门寒心', msg: `你临阵退缩拒绝出战，宗门好感度 <b>-40</b>，职位被剥夺（若原为弟子则直接逐出山门）！${warSummary}` };
    }

    if (!vanguard) {
      ctx.state.pendingEvent = null;
      GE.saveToStorage();
      return { fought: false, title: '前线休兵', msg: '敌军先锋已撤回营寨，此番战事暂歇。' };
    }
    if (isForceBreak) p._tempCombatMult = 0.85;
    const battleRes = fn.resolveDuel(p, vanguard, true);
    if (isForceBreak) {
      delete p._tempCombatMult;
      if (p.alive) fn.applyInjury(p, 1);
    }
    const tierScale = sect ? (sect.tier === 1 ? 0.25 : (sect.tier === 2 ? 0.60 : 1.0)) : 1.0;
    const warContrib = Math.max(5, Math.round(100 * tierScale));
    let warBonusMsg = '';
    if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
      const li = fn.handleNpcKilledByPlayer(vanguard, { isDraftBattle: true });
      const pKey = GE.getPojingKeyForRealm(p.realmIndex);
      p.pills[pKey] = (p.pills[pKey] || 0) + 1;
      if (p.sectId) p.sectContribution = (p.sectContribution || 0) + warContrib;
      fn.addCombatInsight(12);
      battleRes.lootInfo = li;
      warBonusMsg = `<br>${isForceBreak ? '你强行破关导致气血小损（战后轻伤 1 年），仍' : '你'}斩将夺旗大振军威，额外获赏 <b>${GameConfig.PILLS[pKey].name} ×1</b>${p.sectId ? ` 及<b>战功贡献 +${warContrib}</b>` : ''}！军团士气大振，随你一同开赴前线！`;
      if (atkSect && defSect && atkSect.alive && defSect.alive && tileIdx >= 0) {
        GE.launchExpedition({ sectId: atkSect.id, targetSectId: defSect.id, regionId: atkSect.regionId, targetTile: tileIdx, mission: 'attack', withPlayer: true });
      }
    } else if (battleRes.outcomeType === 'player_dead') {
      p.alive = false; p.deathReason = `奉${sect ? sect.name : '宗门'}征召出战，阵前战死`;
      GE.inscribeHallOfFame(p);
    } else {
      fn.addCombatInsight(8);
      if (isForceBreak) warBonusMsg = '<br>（强行破关行功受损，战后气血震荡重伤 1 年）';
      if (atkSect && defSect && atkSect.alive && defSect.alive && tileIdx >= 0) {
        GE.launchExpedition({ sectId: atkSect.id, targetSectId: defSect.id, regionId: atkSect.regionId, targetTile: tileIdx, mission: 'attack', withPlayer: true });
      }
    }
    p.peakCombatPower = Math.max(p.peakCombatPower || 0, GE.calcCombatPower(p));
    battleRes.aftermath = (battleRes.aftermath || '') + warBonusMsg;
    ctx.state.pendingEvent = null;
    fn.enrichLatestBattleLog('宗门征召 · 阵前斗将', battleRes, false);
    GE.saveToStorage();
    return { fought: true, title: '宗门征召 · 阵前斗将', enemy: vanguard, battleRes };
  }

  function resolveSectTournament(tourneyEvent, accept) {
    const p = ctx.state.player;
    const sect = GE.getSect(p.sectId);
    const opponentId = tourneyEvent && (tourneyEvent.opponentId || (tourneyEvent.opponent && tourneyEvent.opponent.id));
    const opponent = opponentId ? GE.getNpcById(opponentId) : (tourneyEvent ? tourneyEvent.opponent : null);
    if (!accept) {
      if (sect) sect.affinity = GameUtils.clamp(sect.affinity - 15, -100, 100);
      GE.addLog(ctx.state.year, 'sect', `【缺席大比】${p.name}闭门不出缺席宗门大比，宗门好感 -15。`);
      GE.saveToStorage();
      return { fought: false, title: '缺席宗门大比', msg: '你避而不战，门中长老颇有微词（宗门好感 -15）。' };
    }
    if (!opponent) {
      return { fought: false, title: '大比轮空', msg: '原定对手未能赴会，本届宗门大比你自动轮空。' };
    }
    const battleRes = fn.resolveDuel(p, opponent, false);
    fn.addCombatInsight(10);
    if (battleRes.winner && battleRes.winner.id === 'player') {
      const reward = Math.round(80 * GameConfig.REALMS[p.realmIndex].priceMult);
      p.spiritStones += reward;
      const pKey = GE.getPojingKeyForRealm(p.realmIndex);
      p.pills[pKey] = (p.pills[pKey] || 0) + 1;
      const tierScale = sect ? (sect.tier === 1 ? 0.25 : (sect.tier === 2 ? 0.60 : 1.0)) : 1.0;
      const tContrib = Math.max(5, Math.round(60 * tierScale));
      if (p.sectId) p.sectContribution = (p.sectContribution || 0) + tContrib;
      if (sect) sect.affinity = GameUtils.clamp(sect.affinity + 15, -100, 100);
      battleRes.aftermath = `大比拔得头筹！宗门赐下 <b>${reward} 灵石</b>、<b>${GameConfig.PILLS[pKey].name} ×1</b>${p.sectId ? ` 与<b>宗门贡献 +${tContrib}</b>` : ''}，好感度 +15！`;
      GE.addLog(ctx.state.year, 'player', `【宗门大比夺魁】${p.name}击败同门${opponent.name}，获赏 ${reward} 灵石、${GameConfig.PILLS[pKey].name} 及贡献 +${tContrib}！`);
    } else {
      battleRes.aftermath = '虽败犹荣，实战历练感悟仍获 +10 提升。';
    }
    p.peakCombatPower = Math.max(p.peakCombatPower || 0, GE.calcCombatPower(p));
    fn.enrichLatestBattleLog(`宗门大比 · 切磋${opponent.name}`, battleRes, false);
    GE.saveToStorage();
    return { fought: true, title: `宗门大比 · 切磋${opponent.name}`, enemy: opponent, battleRes };
  }

  function resolveSectTournamentHost(tourneyEvent, choiceIdx) {
    const p = ctx.state.player;
    const sect = GE.getSect(p.sectId);
    if (!sect || !sect.alive) return { title: '宗门大比', msg: '宗门已不存在。' };
    if (choiceIdx === 0) {
      const contrib = sect.tier === 3 ? 60 : (sect.tier === 2 ? 25 : 10);
      p.sectContribution = (p.sectContribution || 0) + contrib;
      fn.addCombatInsight(6);
      sect.affinity = GameUtils.clamp((sect.affinity || 0) + 8, -100, 100);
      const disciples = GE.getSectMembers(sect.id, false).filter(m => m.role === '弟子' && m.subStage < 3);
      for (const d of disciples.slice(0, 6)) {
        d.exp += Math.round(GameConfig.REALMS[d.realmIndex].expPerSub * 0.12);
      }
      GE.addLog(ctx.state.year, 'player', `【大比演法】${p.name}亲临宗门大比指点弟子，获贡献 +${contrib}、感悟 +6、宗门亲密 +8！`);
      GE.saveToStorage();
      return { title: '大比圆满 · 亲临演法', msg: `你亲自登台演示道法、指点门下弟子斗法破绽，宗门弟子受益良多！<br>获宗门贡献 <b>+${contrib}</b>、实战感悟 <b>+6</b>、宗门亲密度 <b>+8</b>。` };
    }
    if (choiceIdx === 1) {
      const cost = Math.round(60 * GameConfig.REALMS[p.realmIndex].priceMult);
      if (p.spiritStones < cost) {
        return { title: '灵石不足', msg: `私库灵石不足 ${GameUtils.formatNumber(cost)} 枚，未能赐下彩头。` };
      }
      p.spiritStones -= cost;
      sect.affinity = GameUtils.clamp((sect.affinity || 0) + 12, -100, 100);
      const members = GE.getSectMembers(sect.id, false).filter(m => !m.isSecludedAncestor);
      for (const m of members) m.loyalty = GameUtils.clamp((m.loyalty || 50) + 6, 0, 100);
      GE.addLog(ctx.state.year, 'player', `【大比赐赏】${p.name}自掏 ${GameUtils.formatNumber(cost)} 灵石赐作大比彩头，全宗忠诚 +6、亲密 +12！`);
      GE.saveToStorage();
      return { title: '大比圆满 · 豪赐彩头', msg: `你慷慨解囊赐下 <b>${GameUtils.formatNumber(cost)} 灵石</b>作为大比彩头，全宗门人归心！<br>全宗忠诚度 <b>+6</b>、宗门亲密度 <b>+12</b>。` };
    }
    GE.addLog(ctx.state.year, 'player', `【大比清修】${p.name}令执事主持本届大比，自身于静室潜修未出。`);
    GE.saveToStorage();
    return { title: '静室清修', msg: '本届宗门大比由座下执事顺遂主持完毕，你静心参悟大道未沾俗务。' };
  }

  function resolveBountyHunter(bountyEvent, payDouble) {
    const p = ctx.state.player;
    const hunterId = bountyEvent && (bountyEvent.hunterId || (bountyEvent.hunter && bountyEvent.hunter.id));
    const hunter = hunterId ? GE.getNpcById(hunterId) : (bountyEvent ? bountyEvent.hunter : null);
    if (!hunter) return { fought: false, title: '血榜缉拿暂退', msg: '缉拿使因故未曾现身，此番风波暂且平息。' };
    const cost = bountyEvent.doubleCost;
    const jointAllyObjs = Array.isArray(bountyEvent.jointAllyIds)
      ? bountyEvent.jointAllyIds.map(id => GE.getNpcById(id)).filter(Boolean)
      : (Array.isArray(bountyEvent.jointAllies) ? bountyEvent.jointAllies : []);
    const jointNames = Array.isArray(bountyEvent.jointAllyNames) ? bountyEvent.jointAllyNames : jointAllyObjs.map(a => a.name);
    const runJointDuel = () => {
      if (bountyEvent.isJointAssault) hunter._tempCombatMult = 1.45;
      try {
        const res = fn.resolveDuel(hunter, p, true, { allowHomeDefense: true });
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
        if (hObj && GE.getNpcById(hObj.id) && hObj.sectId) {
          const hs = GE.getSect(hObj.sectId);
          if (hs) { hObj.regionId = hs.regionId; hObj.tileIndex = hs.homeTileIndex; }
        }
      }
      GE.rebuildSpatialIndex();
    };
    if (payDouble) {
      if (p.spiritStones < cost) {
        const battleRes = runJointDuel();
        if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
          const li = fn.handleNpcKilledByPlayer(hunter);
          p.bountyDeterrence = (p.bountyDeterrence || 0) + 1;
          battleRes.lootInfo = li; battleRes.aftermath = `灵石不足强行血战！${li.extraMsg}`;
          sendHuntersHome();
        } else if (battleRes.outcomeType === 'player_dead') {
          p.alive = false; p.deathReason = `天机血榜登名，灵石不足拒缴赏金遭${hunter.name}${bountyEvent.isJointAssault ? '等结阵围剿' : ''}格杀`;
          if (ctx.state.lastDeathReport) ctx.state.lastDeathReport.reason = p.deathReason;
          GE.inscribeHallOfFame(p);
        } else {
          sendHuntersHome();
        }
        fn.enrichLatestBattleLog('灵石不足 · 血战缉拿者', battleRes, true);
        GE.saveToStorage();
        return { fought: true, title: '灵石不足 · 血战缉拿者', enemy: hunter, battleRes };
      }
      p.spiritStones -= cost;
      p.bounty = Math.max(0, (p.bounty || 0) - 80);
      sendHuntersHome();
      GE.addLog(ctx.state.year, 'player', `【破财消灾】${p.name}缴纳 ${cost} 灵石买通天机血榜缉拿使${hunter.name}，悬赏暂消。`);
      GE.saveToStorage();
      return { fought: false, title: '破财消灾 · 暂避血榜', msg: `你忍痛献上 <b>${cost} 灵石</b>，${hunter.name}冷笑收下灵石转身离去（悬赏煞气减少 80）。` };
    }
    const battleRes = runJointDuel();
    if (battleRes.outcomeType === 'killed' && battleRes.winner.id === 'player') {
      const li = fn.handleNpcKilledByPlayer(hunter);
      p.bountyDeterrence = (p.bountyDeterrence || 0) + 1;
      battleRes.lootInfo = li;
      if (p.bountyDeterrence >= 3) {
        p.bounty = 0; p.bountyDeterrence = 0;
        battleRes.aftermath = `${li.extraMsg}<br><b style="color:var(--gold-bright);">煞威滔天！连斩 3 名天机血榜缉拿使后无人再敢揭榜，天机阁被迫将你的血榜通缉彻底抹除（悬赏清零）！</b>`;
        GE.addLog(ctx.state.year, 'player', `【煞威清榜】${p.name}连斩强敌煞威震天，天机阁被迫撤除其血榜悬赏！`);
      } else {
        p.bounty = (p.bounty || 0) + 25;
        battleRes.aftermath = `${li.extraMsg}<br><b style="color:var(--crimson-text);">反杀缉拿使震动天机阁，悬赏煞气 +25（现 ${p.bounty}），煞威积累 ${p.bountyDeterrence}/3（满 3 可震慑清榜）！</b>`;
      }
      sendHuntersHome();
    } else if (battleRes.outcomeType === 'player_dead') {
      p.alive = false; p.deathReason = `天机血榜通缉，遭${hunter.name}格杀伏诛`;
      if (ctx.state.lastDeathReport) ctx.state.lastDeathReport.reason = p.deathReason;
      GE.inscribeHallOfFame(p);
    } else {
      sendHuntersHome();
    }
    p.peakCombatPower = Math.max(p.peakCombatPower || 0, GE.calcCombatPower(p));
    fn.enrichLatestBattleLog('血战到底 · 拒捕血榜', battleRes, true);
    GE.saveToStorage();
    return { fought: true, title: '血战到底 · 拒捕血榜', enemy: hunter, battleRes };
  }

  function resolveProactiveApprentice(ev, accept) {
    const p = ctx.state.player;
    const candId = ev && (ev.candidateId || (ev.candidate && ev.candidate.id) || ev.npcId);
    const cand = candId ? GE.getNpcById(candId) : null;
    if (!accept || !cand) {
      return { ok: true, title: '婉拒拜师', msg: '你自顾潜心大道，婉拒了此番拜师之请。' };
    }
    if (p.relations.apprenticeIds.length >= 3) return { ok: false, msg: '亲传弟子已满 3 名上限！' };
    cand.relations.masterId = 'player';
    p.relations.apprenticeIds.push(cand.id);
    p.npcBonds[cand.id] = Math.max(GE.getNpcBond(cand.id), 65);
    cand.regionId = p.regionId; cand.tileIndex = p.tileIndex;
    fn.addBiography(p, `接受「${cand.name}」（${cand.spiritRoot.subtypeName}）慕名拜师，收其为亲传弟子。`, true);
    fn.addBiography(cand, `慕名拜入${p.name}门下，成为其亲传弟子。`, true);
    GE.addLog(ctx.state.year, 'player', `【慕名拜师】${cand.name}（${cand.spiritRoot.subtypeName}）千里来投，正式拜入${p.name}门下！`);
    GE.saveToStorage();
    return { ok: true, title: '喜收高徒', msg: `「<b>${cand.name}</b>」（${cand.spiritRoot.subtypeName} · ${GameUtils.formatRealm(cand.realmIndex, cand.subStage)}）拜入你的门下（${p.relations.apprenticeIds.length}/3）！` };
  }

  function resolveProactiveMaster(ev, accept, joinMasterSect = true) {
    const p = ctx.state.player;
    const masterId = ev && (ev.masterId || (ev.master && ev.master.id) || ev.npcId);
    const master = masterId ? GE.getNpcById(masterId) : null;
    if (!accept || !master) {
      return { ok: true, title: '婉言谢绝', msg: '你心念自由仙途，婉言谢绝了前辈收徒厚意。' };
    }
    if (p.relations.masterId) return { ok: false, msg: '你已有师尊在世。' };
    p.relations.masterId = master.id;
    master.relations.apprenticeIds.push('player');
    p.npcBonds[master.id] = Math.max(GE.getNpcBond(master.id), 65);
    const gifTier = master.realmIndex >= 6
      ? (Math.random() < 0.35 ? 3 : 2)
      : (master.realmIndex >= 4 ? 2 : (master.realmIndex >= 2 ? 1 : 0));
    const gif = Math.random() < 0.5 ? GE.createGongfa(gifTier) : GE.createFabao(gifTier);
    fn.addToPlayerBag(gif);

    let sectJoinNote = '';
    const masterSect = master.sectId ? GE.getSect(master.sectId) : null;
    if (joinMasterSect && masterSect && masterSect.alive && p.sectId !== masterSect.id) {
      if (p.sectId) {
        GE.leaveSect(false, true);
      }
      // 洗白新宗门黑名单并将好感至少拉回正值 20，防止刚入师门就被本宗追杀
      masterSect.blacklisted = false;
      masterSect.affinity = Math.max(masterSect.affinity || 0, 20);
      p.sectId = masterSect.id;
      p.role = '弟子';
      p.loyalty = Math.max(p.loyalty || 80, 80);
      p.sectContribution = 0;
      fn.rerankSect(masterSect.id, true);
      GE.refreshSectTasks(true);
      sectJoinNote = `<br>并随师尊一并拜入【<b>${masterSect.name}</b>】（已授「${p.role}」之位，过往宗门芥蒂已由师尊做主一笔勾销）！`;
      GE.addLog(ctx.state.year, 'sect', `【随师入宗】${p.name}拜入${master.name}门下并自动加入【${masterSect.name}】，任「${p.role}」！`);
    }

    fn.addBiography(p, `得${master.name}（${GameUtils.formatRealm(master.realmIndex, master.subStage)}）爱才收徒，赐下${gif.gradeName}${gif.name}${sectJoinNote ? `并随师入【${masterSect.name}】` : ''}。`, true);
    fn.addBiography(master, `见${p.name}资质惊艳，爱才收为亲传弟子。`, true);
    GE.addLog(ctx.state.year, 'player', `【大能收徒】${master.name}爱才心切，收${p.name}为徒并赐下[${gif.gradeName}] ${gif.name}！`);
    GE.saveToStorage();
    return { ok: true, title: '拜入名师', msg: `「<b>${master.name}</b>」（${GameUtils.formatRealm(master.realmIndex, master.subStage)}）正式收你为亲传弟子，修炼速度 +12%，并获见面厚礼 <b>[${gif.gradeName}] ${gif.name}</b>（已入储物袋）！${sectJoinNote}` };
  }

  function getNpcVisitRescuePreview(ev) {
    const p = ctx.state && ctx.state.player;
    if (!p || !ev) return null;
    const npc = GE.getNpcById(ev.npcId || (ev.npc && ev.npc.id));
    const foe = GE.getNpcById(ev.foeId || (ev.foe && ev.foe.id)) || ev.foe;
    if (!npc || !foe) return null;
    const gap = foe.realmIndex - p.realmIndex;
    const foePow = GE.calcCombatPower(foe);
    const curTile = GE.getTile(p.regionId, p.tileIndex);
    const ownerSect = curTile && curTile.owner ? GE.getSect(curTile.owner) : null;
    const isFriendlyTile = Boolean(ownerSect && ownerSect.alive && (
      ownerSect.id === p.sectId || ownerSect.suzerainId === 'player' ||
      (p.sectId && (GE.isVassalOrSuzerain(p.sectId, ownerSect.id) || GE.getSectRelation(p.sectId, ownerSect.id) === '同盟'))
    ));
    let arrayEst = null;
    if (isFriendlyTile) {
      const jd = GE.computeJointDefenseAtTile(p.regionId, p.tileIndex, ownerSect.id, foe.realmIndex, foe);
      const playerWithComp = GE.calcCombatPower(p) + GE.getCompanionCombatSummary(p).bonus;
      const totalEst = Math.round(playerWithComp * (jd.arrayMult || 1.0)) + jd.jointPower;
      arrayEst = {
        ownerSectName: ownerSect.name,
        defenderCount: jd.count,
        arrayMult: jd.arrayMult,
        totalEst,
        foePow,
        dangerous: totalEst < foePow * 0.85 || (foe.realmIndex - p.realmIndex >= 2 && !(GE.isCombatTileArray(curTile) && jd.count >= 3 && jd.arrayMult > 1.0))
      };
    }
    const stoneCost = Math.round(40 * GameConfig.REALMS[p.realmIndex].priceMult);
    const pillKey = ['pojing_low', 'pojing_mid', 'pojing_high', 'pojing_supreme', 'wenmai'].find(k => (p.pills && p.pills[k] > 0)) || null;
    return { gap, foePow, arrayEst, stoneCost, pillKey, pillName: pillKey ? GameConfig.PILLS[pillKey].name : null };
  }

  function resolveNpcVisitChoice(ev, acceptOrAction) {
    const p = ctx.state.player;
    const npc = ev ? (GE.getNpcById(ev.npcId || (ev.npc && ev.npc.id))) : null;
    if (!npc || !p.alive) return { title: '故人造访', msg: '故人已飘然离去。' };
    if (ev.visitType === 'gift_talk') {
      if (!acceptOrAction) return { title: '谢客清修', msg: `你传音谢客，${npc.name}留下几句保重话语后离去。` };
      const stones = Math.round(45 * GameConfig.REALMS[p.realmIndex].priceMult);
      p.spiritStones += stones;
      fn.addCombatInsight(5);
      p.npcBonds[npc.id] = GameUtils.clamp(GE.getNpcBond(npc.id) + 10, -100, 100);
      let extra = '';
      if (Math.random() < 0.40) { p.suixiShards = (p.suixiShards || 0) + 1; extra = '、<b>洗髓残片 ×1</b>'; }
      GE.addLog(ctx.state.year, 'player', `【故人论道】${npc.name}登门造访，赠灵石 ${stones} 并切磋论道（好感 +10、感悟 +5）。`);
      GE.saveToStorage();
      return { title: `故人雅集 · ${npc.name}`, msg: `与${npc.name}把茶论道半日，获赠灵石 <b>+${stones}</b>${extra}、实战感悟 <b>+5</b>、好感 <b>+10</b>！` };
    }
    if (ev.visitType === 'rescue') {
      const foe = GE.getNpcById(ev.foeId || (ev.foe && ev.foe.id)) || ev.foe || fn.createNpc({ sectId: null, realmIndex: Math.min(7, Math.max(0, npc.realmIndex)), subStage: GameUtils.randInt(0, 2), customMorality: -65, regionId: p.regionId, tileIndex: p.tileIndex });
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
          fn.applyInjury(npc, 1);
          const bondGain = GameUtils.randInt(10, 15);
          p.npcBonds[npc.id] = GameUtils.clamp(GE.getNpcBond(npc.id) + bondGain, -100, 100);
          GE.addLog(ctx.state.year, 'player', `【掩护脱险】${p.name}耗费 ${costMsg}助重创的${npc.name}隐匿遁走避开强敌，情义 +${bondGain}！`);
          GE.saveToStorage();
          return { title: `接应脱险 · ${npc.name}`, msg: `你果断动用 <b>${costMsg}</b>替${npc.name}稳住伤势并布下障眼遁符，助其安全避开追杀！${npc.name}深感雪中送炭之情（好感 <b>+${bondGain}</b>）。` };
        }
        if (action === 'array') {
          const battleRes = fn.resolveDuel(p, foe, true, { allowHomeDefense: true });
          if (battleRes.outcomeType === 'player_dead') {
            p.alive = false; p.deathReason = `呼唤大阵庇护${npc.name}时仍遭强敌${foe.name}格杀`;
            GE.inscribeHallOfFame(p); GE.saveToStorage();
            return { fought: true, title: '护友陨落', enemy: foe, battleRes };
          }
          if (battleRes.winner && battleRes.winner.id === 'player') {
            if (battleRes.outcomeType === 'killed') {
              if (ctx.state.rogueNpcs.some(r => r.id === foe.id) || ctx.state.npcs.some(n => n.id === foe.id)) {
                battleRes.lootInfo = fn.handleNpcKilledByPlayer(foe);
              }
            }
            p.npcBonds[npc.id] = GameUtils.clamp(GE.getNpcBond(npc.id) + 25, -100, 100);
            battleRes.aftermath = (battleRes.aftermath || '') + `<br><b>依托大阵强撼强敌！${npc.name}感激涕零（好感 +25）！</b>`;
            GE.addLog(ctx.state.year, 'player', `【大阵护友】${p.name}借宗门大阵击退追杀${npc.name}的强敌，情义大增 +25！`);
          }
          GE.saveToStorage();
          fn.enrichLatestBattleLog(`大阵合围 · ${foe.name}`, battleRes, false);
          return { fought: true, title: `大阵合围 · ${foe.name}`, enemy: foe, battleRes };
        }
        // 'apologize' 诚恳告罪
        fn.applyInjury(npc, 2);
        const isSinister = (npc.morality || 0) < -20;
        const pen = isSinister ? GameUtils.randInt(10, 15) : (Math.random() < 0.5 ? 5 : 0);
        p.npcBonds[npc.id] = GameUtils.clamp(GE.getNpcBond(npc.id) - pen, -100, 100);
        GE.addLog(ctx.state.year, 'player', `【量力辞援】面对高出两阶以上的追兵，${p.name}诚恳向${npc.name}告罪未敢盲目送死（好感 ${pen > 0 ? `-${pen}` : '未降'}）。`);
        GE.saveToStorage();
        return {
          title: isSinister ? '心生嫌隙' : '坦诚相谅',
          msg: isSinister
            ? `你实言相告实力悬殊难敌强仇，性格阴戾的${npc.name}虽勉强脱身却仍迁怒于你（好感 <b>-${pen}</b>）。`
            : `双方修为鸿沟太大，${npc.name}通情达理地理解你的处境并未强求（好感 ${pen > 0 ? `<b>-${pen}</b>` : '<b>无损</b>'}）。`
        };
      }

      // 同阶/高 1 阶拒绝：按普通拒援小幅降好感（-15）
      if (!acceptOrAction) {
        fn.applyInjury(npc, 3);
        const curBond = GE.getNpcBond(npc.id);
        p.npcBonds[npc.id] = GameUtils.clamp(curBond - 15, -100, 100);
        GE.addLog(ctx.state.year, 'player', `【辞谢赴援】你婉拒驰援${npc.name}，双方好感 -15。`);
        GE.saveToStorage();
        return { title: '辞谢出战 · 情义受损', msg: `你闭门未出，${npc.name}负伤脱逃后对你颇感失望（好感 <b>-15</b>）。` };
      }
      // 同阶/高 1 阶联手迎敌：求援者以伤残 60%~70% 战力并肩参战
      const allyRatio = GameUtils.randFloat(0.60, 0.70);
      const allyContrib = Math.max(1, Math.round(GE.calcCombatPower(npc) * allyRatio));
      const battleRes = fn.resolveDuel(p, foe, true, {
        allowHomeDefense: true,
        rescueAlly: { npc, contrib: allyContrib, ratioPct: Math.round(allyRatio * 100) }
      });
      if (battleRes.outcomeType === 'player_dead') {
        p.alive = false; p.deathReason = `驰援${npc.name}时遭截杀身亡`;
        GE.inscribeHallOfFame(p); GE.saveToStorage();
        return { fought: true, title: '赴援陨落', enemy: foe, battleRes };
      }
      if (battleRes.winner && battleRes.winner.id === 'player') {
        if (battleRes.outcomeType === 'killed') {
          if (ctx.state.rogueNpcs.some(r => r.id === foe.id) || ctx.state.npcs.some(n => n.id === foe.id)) {
            battleRes.lootInfo = fn.handleNpcKilledByPlayer(foe);
          } else {
            const lootStones = Math.round((30 + foe.realmIndex * 45) * GameConfig.REALMS[foe.realmIndex].priceMult * 0.35);
            p.spiritStones += lootStones; p.kills += 1;
            battleRes.lootInfo = { lootStones, lootedItems: [] };
          }
        }
        p.npcBonds[npc.id] = GameUtils.clamp(GE.getNpcBond(npc.id) + 25, -100, 100);
        battleRes.aftermath = (battleRes.aftermath || '') + `<br><b>并肩破敌！${npc.name}对你感激涕零（好感 +25）！</b>`;
        GE.addLog(ctx.state.year, 'player', `【并肩破敌】${p.name}与${npc.name}联手击退恶修，情义大增 +25！`);
      }
      fn.enrichLatestBattleLog(`并肩破敌 · ${foe.name}`, battleRes, false);
      GE.saveToStorage();
      return { fought: true, title: `并肩破敌 · ${foe.name}`, enemy: foe, battleRes };
    }
    // 'outing' 同游邀约（55% 机缘获益 · 25% 骗局/毒障风险 · 20% 劫修伏击或恶意同游反水）
    if (!acceptOrAction) return { title: '婉拒同游', msg: `你以潜修要紧为由婉拒了${npc.name}的同游之邀。` };
    const outingRoll = Math.random();
    if (outingRoll < 0.55) {
      const stones = Math.round(60 * GameConfig.REALMS[p.realmIndex].priceMult);
      const expGain = fn.capHighRealmAdvExp(p, Math.max(15, Math.round(GameConfig.REALMS[p.realmIndex].expPerSub * 0.14)));
      p.spiritStones += stones;
      const adv = fn.addPlayerExp(expGain);
      p.npcBonds[npc.id] = GameUtils.clamp(GE.getNpcBond(npc.id) + 12, -100, 100);
      GE.addLog(ctx.state.year, 'player', `【携手同游】${p.name}与${npc.name}结伴巡游黑市/奇地，共获 ${stones} 灵石与修为 +${expGain}。`);
      GE.saveToStorage();
      return { title: `结伴同游 · ${npc.name}`, msg: `你与${npc.name}携手探访秘会集市，收获 <b>${stones} 灵石</b>、修为 <b>+${expGain}</b>、好感 <b>+12</b>！${adv}` };
    }
    if (outingRoll < 0.80) {
      if (Math.random() < 0.50) {
        const loss = Math.min(p.spiritStones, Math.round(45 * GameConfig.REALMS[p.realmIndex].priceMult));
        p.spiritStones -= loss;
        GE.addLog(ctx.state.year, 'player', `【黑市踩坑】${p.name}与${npc.name}同游时误购赝品秘宝，白白亏损 ${loss} 灵石。`);
        GE.saveToStorage();
        return { title: `黑市失算 · ${npc.name}`, msg: `二人在地下黑市走眼买到伪劣残宝，令你平白亏损 <b>${loss} 灵石</b>！` };
      } else {
        const inj = GameUtils.randInt(1, 2);
        fn.applyInjury(p, inj);
        GE.addLog(ctx.state.year, 'player', `【奇地触禁】${p.name}与${npc.name}探访古迹误触残阵毒障，挂上重伤 ${inj} 年。`);
        GE.saveToStorage();
        return { title: `古迹毒障 · 负伤而归`, msg: `探访途中误触古修毒瘴禁制，护体灵光震碎，身负重伤 <b>${inj} 年</b>！` };
      }
    }
    // 20% 遭遇劫修伏击（若来访者阴险且好感 < 70，有概率趁火打劫反水）
    const isBetrayal = (npc.morality || 0) < -30 && GE.getNpcBond(npc.id) < 70 && Math.random() < 0.55;
    const enemy = isBetrayal
      ? npc
      : fn.createNpc({ sectId: null, realmIndex: Math.min(7, p.realmIndex), subStage: GameUtils.randInt(0, 3), customMorality: -75, regionId: p.regionId, tileIndex: p.tileIndex });
    if (!isBetrayal) { fn.registerKnownName(enemy); ctx.state.rogueNpcs.push(enemy); GE.rebuildSpatialIndex(); }
    else {
      p.npcBonds[npc.id] = -100;
      if (!npc.relations.enemyIds.includes('player')) npc.relations.enemyIds.push('player');
      if (!p.relations.enemyIds.includes(npc.id)) p.relations.enemyIds.push(npc.id);
    }
    const bRes = fn.resolveDuel(enemy, p, true, { allowHomeDefense: true });
    if (bRes.outcomeType === 'killed' && bRes.winner.id === 'player') {
      bRes.lootInfo = fn.handleNpcKilledByPlayer(enemy);
    } else if (bRes.outcomeType === 'player_dead') {
      p.alive = false;
      p.deathReason = isBetrayal ? `轻信恶修${npc.name}同游邀约，遭其半途偷袭陨落` : `与${npc.name}同游途中遭劫修${enemy.name}伏击身亡`;
      GE.inscribeHallOfFame(p);
    }
    GE.addLog(ctx.state.year, isBetrayal ? 'danger' : 'player', isBetrayal ? `【同游反水】${npc.name}竟图谋不轨趁机暴起发难！` : `【同游遇伏】与${npc.name}同游途中突遇劫修「${enemy.name}」伏击！`);
    fn.enrichLatestBattleLog(isBetrayal ? `故人反水 · ${npc.name}` : `同游遇伏 · ${enemy.name}`, bRes, true);
    GE.saveToStorage();
    return { fought: true, title: isBetrayal ? `故人反水 · ${npc.name}` : `同游遇伏 · ${enemy.name}`, enemy, battleRes: bRes };
  }

  function resolveGateDefenseChoice(ev, mode = 'array_joint') {
    const p = ctx.state.player;
    if (!ev || !p || !p.alive) return { fought: false, title: '状态异常', msg: '无法执行山门迎敌抉择。' };
    const ownSect = GE.getSect(ev.ownSectId || p.sectId);
    const hSect = GE.getSect(ev.hostileSectId);
    const pursuer = GE.getNpcById(ev.pursuerId);
    if (!ownSect || !ownSect.alive || !pursuer) {
      return { fought: false, title: '强敌已退', msg: '来犯强敌已不知去向，山门危机暂解。' };
    }
    const rId = ev.regionId !== undefined ? ev.regionId : p.regionId;
    const tIdx = ev.tileIndex !== undefined ? ev.tileIndex : p.tileIndex;
    const tile = GE.getTile(rId, tIdx);
    const rName = (GE.getRegionConfig(rId) || {}).name || '九州';
    const tileName = tile ? tile.name : ownSect.name;
    const fineAmount = ev.fineAmount || Math.max(100, 120 + (p.realmIndex || 0) * 90);
    const sendPursuerHome = () => {
      if (hSect && hSect.alive) {
        pursuer.regionId = hSect.regionId;
        pursuer.tileIndex = hSect.homeTileIndex;
      }
      GE.rebuildSpatialIndex();
    };

    if (mode === 'compromise') {
      if ((p.spiritStones || 0) < fineAmount) {
        return { retry: true, fought: false, title: '灵石不足赔款', msg: `赔款息事需 <b>${GameUtils.formatNumber(fineAmount)} 灵石</b>（当前仅 ${GameUtils.formatNumber(p.spiritStones || 0)}），请改选迎战！` };
      }
      p.spiritStones -= fineAmount;
      if (hSect && hSect.alive) hSect.treasury = Math.min(50000000, (hSect.treasury || 0) + fineAmount);
      sendPursuerHome();
      GE.addLog(ctx.state.year, 'sect', `【赔款息事】${ownSect.name}由${p.name}出面赔付 ${GameUtils.formatNumber(fineAmount)} 灵石打发${hSect ? hSect.name : '敌宗'}来使「${pursuer.name}」退走。`);
      GE.saveToStorage();
      return { fought: false, title: '赔款息事 · 暂退强敌', msg: `你忍痛赔付 <b>${GameUtils.formatNumber(fineAmount)} 灵石</b>，${pursuer.name}冷哼收下灵石后退回${hSect ? `【${hSect.name}】` : '原宗'}。` };
    }

    if (hSect && hSect.alive) GE.setSectRelation(ownSect.id, hSect.id, '血仇');
    const jd = GE.computeJointDefenseAtTile(rId, tIdx, ownSect.id, pursuer.realmIndex, pursuer);
    const nonPlayerDefs = (jd.defenders || []).filter(d => d && !d.isPlayer);
    const isArrayIntact = tile
      ? (tile.type === 'sect' ? !ownSect.arrayShattered : ((tile.arrayLevel || 0) > 0 && jd.arrayMult > 1.0))
      : false;
    const canRescue = Boolean(isArrayIntact && nonPlayerDefs.length > 0);
    const defRoster = [p, ...nonPlayerDefs].map(d => ({
      id: d.isPlayer ? 'player' : d.id,
      name: d.name,
      role: d.role || '修士',
      realmIndex: d.realmIndex || 0,
      realmText: GameUtils.formatRealm(d.realmIndex || 0, d.subStage || 0),
      power: Math.round(GE.calcCombatPower(d))
    }));
    const atkRoster = [{
      id: pursuer.id,
      name: pursuer.name,
      role: pursuer.role || '修士',
      realmIndex: pursuer.realmIndex || 0,
      realmText: GameUtils.formatRealm(pursuer.realmIndex || 0, pursuer.subStage || 0),
      power: Math.round(GE.calcCombatPower(pursuer))
    }];

    const makeGateReport = (atkWinsFlag, p1Note, p2Obj, atkDead, defDead, injuredList, postText, reasonSummary) => ({
      id: GameUtils.nextId('wr'),
      reportType: 'gate_defense',
      year: ctx.state.year,
      atkSectId: hSect ? hSect.id : null,
      defSectId: ownSect.id,
      header: {
        atkName: hSect ? hSect.name : `${pursuer.name}(来犯)`,
        defName: ownSect.name,
        regionName: rName,
        tileName,
        atkWins: atkWinsFlag,
        reportTypeLabel: '山门迎敌战',
        outcomeLabel: atkWinsFlag ? `来敌【${pursuer.name}】击破防线退走` : `【${ownSect.name}】击退山门来犯强敌`
      },
      phase1: {
        atkRep: `${pursuer.name}(${GameConfig.REALMS[pursuer.realmIndex || 0].name})`,
        defRep: `${p.name}(${GameConfig.REALMS[p.realmIndex || 0].name})`,
        atkRoster,
        defRoster,
        isSuppression: false,
        ancestorWoke: false,
        arrayBurnTriggered: false,
        note: p1Note
      },
      phase2: p2Obj,
      phase3: { atkDead, defDead, injured: injuredList, plunder: 0, playerContrib: 0 },
      phase4: { postActionText: postText },
      reasonSummary
    });

    if (mode === 'array_joint') {
      const battleRes = fn.resolveDuel(p, pursuer, true, { allowHomeDefense: true });
      const atkDead = [];
      const defDead = [];
      const injured = [];
      let postText = '';
      if (battleRes.outcomeType === 'killed' && battleRes.winner && battleRes.winner.id === 'player') {
        const li = fn.handleNpcKilledByPlayer(pursuer);
        battleRes.lootInfo = li;
        battleRes.aftermath = li.extraMsg;
        atkDead.push(`${pursuer.name}(来犯者)`);
        postText = `${ownSect.name}全宗齐心依托大阵斩杀来敌「${pursuer.name}」，山门安泰。`;
      } else if (battleRes.outcomeType === 'player_dead') {
        p.alive = false;
        p.deathReason = `开启大阵与${hSect ? hSect.name : '敌宗'}强敌${pursuer.name}死战仍不敌陨落`;
        if (ctx.state.lastDeathReport) ctx.state.lastDeathReport.reason = p.deathReason;
        GE.inscribeHallOfFame(p);
        defDead.push(`${p.name}(主角)`);
        sendPursuerHome();
        postText = `山门失血，主角力战殉宗，来敌随后撤回。`;
      } else {
        if ((p.injuredYears || 0) > 0) injured.push(`${p.name}(重伤${p.injuredYears}年)`);
        sendPursuerHome();
        postText = `双方苦战过后${pursuer.name}撤出${tileName}，${ownSect.name}稳住山门阵脚。`;
      }
      const pWon = Boolean(battleRes.winner && battleRes.winner.isPlayer);
      const rep = makeGateReport(
        !pWon,
        `主角${p.name}携同门 ${jd.count} 名守军开启【${tileName}】大阵（×${(jd.arrayMult || 1).toFixed(2)}）合击迎敌。`,
        { atkBase: battleRes.defBase, defBase: battleRes.atkBase, allyNames: [], allyAssist: jd.jointPower, defArrayMult: jd.arrayMult || 1, atkRoll: Number(battleRes.defRoll || 1), defRoll: Number(battleRes.atkRoll || 1), atkFinal: battleRes.defFinal, defFinal: battleRes.atkFinal, vanguardBonus: 0, legionDefBoost: jd.jointPower },
        atkDead, defDead, injured, postText, battleRes.summary
      );
      GE.pushWarReport(rep, false);
      fn.enrichLatestBattleLog(`山门大阵合击 · ${pursuer.name}`, battleRes, true);
      GE.saveToStorage();
      return { fought: true, title: `山门合击 · ${pursuer.name}`, enemy: pursuer, battleRes, warReport: rep };
    }

    // mode === 'solo': 亲自出阵单挑（未破碎大阵且有清醒守军时，若致死/战败，先于替身符与同道挡刀截断并转入二阶段众长老大阵合击抢救！）
    const soloRes = fn.resolveDuel(p, pursuer, true, { skipHomeDefense: true, gateRescueIntercept: canRescue });
    if (soloRes.outcomeType === 'killed' && soloRes.winner && soloRes.winner.id === 'player') {
      const li = fn.handleNpcKilledByPlayer(pursuer);
      soloRes.lootInfo = li; soloRes.aftermath = li.extraMsg;
      const rep = makeGateReport(
        false,
        `${p.name}傲然出阵一对一单挑来敌「${pursuer.name}」，干净利落将其斩于阵前！`,
        { atkBase: soloRes.defBase, defBase: soloRes.atkBase, allyNames: [], allyAssist: 0, defArrayMult: 1, atkRoll: Number(soloRes.defRoll || 1), defRoll: Number(soloRes.atkRoll || 1), atkFinal: soloRes.defFinal, defFinal: soloRes.atkFinal, vanguardBonus: 0, legionDefBoost: 0 },
        [`${pursuer.name}(来犯者)`], [], [],
        `${p.name}单挑扬威保住山门，两宗结为血仇。`, soloRes.summary
      );
      GE.pushWarReport(rep, false);
      fn.enrichLatestBattleLog(`山门单挑 · 斩杀${pursuer.name}`, soloRes, true);
      GE.saveToStorage();
      return { fought: true, title: `山门单挑 · 力斩${pursuer.name}`, enemy: pursuer, battleRes: soloRes, warReport: rep };
    }

    const soloLost = soloRes.outcomeType === 'player_gate_rescued' || (soloRes.winner && !soloRes.winner.isPlayer);
    if (soloLost && canRescue) {
      p.alive = true;
      fn.applyInjury(p, 3);
      const champion = nonPlayerDefs[0];
      const combatArr = GE.isCombatTileArray(tile);
      const brokeSup = Boolean(combatArr && jd.count >= 3 && jd.arrayMult > 1.0);
      const p2Res = fn.resolveDuel(champion, pursuer, true, {
        jointDefenseOverride: { count: jd.count, jointPower: jd.jointPower, arrayMult: jd.arrayMult, leadDefender: champion },
        ignoreRealmSuppression: brokeSup
      });
      const atkDead = [];
      const defDead = [];
      const injured = [`${p.name}(单挑重伤3年·大阵救回)`];
      let p2Summary = '';
      if (p2Res.outcomeType === 'killed' && p2Res.winner && p2Res.winner.id === champion.id) {
        fn.applyKarmaOnKill(pursuer, champion);
        GE.cleanupDeadEntityRefs(pursuer.id);
        ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== pursuer.id);
        GE.rebuildSpatialIndex();
        atkDead.push(`${pursuer.name}(被大阵反扑斩杀)`);
        p2Summary = `二阶段众长老合击斩杀强敌「${pursuer.name}」，大获全胜！`;
      } else if (p2Res.outcomeType === 'killed' && p2Res.winner && p2Res.winner.id === pursuer.id) {
        fn.applyKarmaOnKill(champion, pursuer);
        GE.cleanupDeadEntityRefs(champion.id);
        ctx.state.npcs = ctx.state.npcs.filter(n => n.id !== champion.id);
        sendPursuerHome();
        defDead.push(`${champion.name}(领衔长老殉阵)`);
        p2Summary = `二阶段合击未能彻底拦住${pursuer.name}，${champion.name}力战陨落，敌退。`;
      } else {
        sendPursuerHome();
        p2Summary = `二阶段众长老依托大阵逼退${pursuer.name}，保全山门。`;
      }
      soloRes.aftermath = `${soloRes.aftermath ? soloRes.aftermath + '<br>' : ''}🏯 <b>【大阵光幕阻杀 · 众长老抢救】</b>主角重伤 3 年脱险！二阶段由「${champion.name}」领衔 ${jd.count} 名守军携大阵（×${(jd.arrayMult || 1).toFixed(2)}）反扑迎战：${p2Res.summary}`;
      GE.addLog(ctx.state.year, 'sect', `【大阵抢救反扑】${p.name}单挑${pursuer.name}险象环生，护宗大阵光幕即时阻杀抢回主角（重伤3年），「${champion.name}」领衔全宗反扑：${p2Summary}`);

      const rep = makeGateReport(
        Boolean(p2Res.winner && p2Res.winner.id === pursuer.id),
        `一阶段：${p.name}单挑落败危殆（${soloRes.atkFinal} vs ${soloRes.defFinal}），大阵光幕阻杀、众长老抢回主角（重伤 3 年，未损法宝）。`,
        { atkBase: p2Res.defBase, defBase: p2Res.atkBase, allyNames: [], allyAssist: jd.jointPower, defArrayMult: jd.arrayMult || 1, atkRoll: Number(p2Res.defRoll || 1), defRoll: Number(p2Res.atkRoll || 1), atkFinal: p2Res.defFinal, defFinal: p2Res.atkFinal, vanguardBonus: 0, legionDefBoost: jd.jointPower },
        atkDead, defDead, injured,
        `一阶段单挑抢救保命，二阶段由${champion.name}领衔 ${jd.count} 名守军依托大阵反扑：${p2Summary}`,
        p2Summary
      );
      GE.pushWarReport(rep, false);
      fn.enrichLatestBattleLog(`单挑危局 · 大阵抢救反扑`, soloRes, true);
      GE.saveToStorage();
      return { fought: true, title: `山门单挑 · 大阵抢救反扑`, enemy: pursuer, battleRes: soloRes, phase2Res: p2Res, warReport: rep };
    }

    if (soloRes.outcomeType === 'player_dead') {
      p.alive = false;
      p.deathReason = p.deathReason || `山门单挑${hSect ? hSect.name : ''}强敌${pursuer.name}不敌身陨`;
      if (ctx.state.lastDeathReport) ctx.state.lastDeathReport.reason = p.deathReason;
      GE.inscribeHallOfFame(p);
    } else {
      sendPursuerHome();
    }
    const rep = makeGateReport(
      soloRes.outcomeType === 'player_dead' || Boolean(soloRes.winner && !soloRes.winner.isPlayer),
      `主角单挑迎战${pursuer.name}（大阵未护佑或无留守同门抢救）。`,
      { atkBase: soloRes.defBase, defBase: soloRes.atkBase, allyNames: [], allyAssist: 0, defArrayMult: 1, atkRoll: Number(soloRes.defRoll || 1), defRoll: Number(soloRes.atkRoll || 1), atkFinal: soloRes.defFinal, defFinal: soloRes.atkFinal, vanguardBonus: 0, legionDefBoost: 0 },
      [], soloRes.outcomeType === 'player_dead' ? [`${p.name}(主角)`] : [], [],
      soloRes.summary, soloRes.summary
    );
    GE.pushWarReport(rep);
    fn.enrichLatestBattleLog(`山门单挑 · ${pursuer.name}`, soloRes, true);
    GE.saveToStorage();
    return { fought: true, title: `山门单挑 · ${pursuer.name}`, enemy: pursuer, battleRes: soloRes, warReport: rep };
  }

  // ================= 按年结算核心引擎（支撑 25,000 年长周期稳定推演） =================
  function resolveMinorTribulation(ev, choiceIdx) {
    const p = ctx.state.player;
    if (!p || !p.alive) return { title: '身已道消', msg: '身死道消。' };
    const tribName = ev && ev.isGreat ? '千年大天劫' : '四百载小天劫';
    if (choiceIdx === 2) {
      const expLoss = Math.round((p.exp || 0) * 0.35);
      p.exp = Math.max(0, (p.exp || 0) - expLoss);
      if (expLoss < 50) fn.applyInjury(p, 2);
      fn.addBiography(p, `面对${tribName}选择散功避劫，折损 ${GameUtils.formatNumber(expLoss)} 修为保全性命。`, false);
      GE.addLog(ctx.state.year, 'player', `【散功避劫】${p.name}自损修为 ${GameUtils.formatNumber(expLoss)} 避过${tribName}锋芒！`);
      GE.saveToStorage();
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

    const sect = p.sectId ? GE.getSect(p.sectId) : null;
    const atOwnArray = Boolean(sect && sect.alive && !sect.arrayShattered && p.regionId === sect.regionId && p.tileIndex === sect.homeTileIndex);
    const xianCnt = ((p.gongfa && p.gongfa.tier >= 3) ? 1 : 0) + ((p.fabao && p.fabao.tier >= 3) ? 1 : 0);
    let passRate = 0.50 + Math.max(0, (p.physique || 1.0) - 1.0) * 0.65 + xianCnt * 0.12 + (atOwnArray ? 0.10 : 0) + (choiceIdx === 1 ? 0.24 : 0);
    passRate = GameUtils.clamp(passRate - ((p.daoInjury || 0) * 0.08), 0.18, 0.96);

    if (Math.random() < passRate) {
      p.daoMarks = (p.daoMarks || 0) + 1;
      fn.addCombatInsight(choiceIdx === 1 ? 4 : 7);
      p.physique = Number(Math.min(1.50, (p.physique || 1.0) + (choiceIdx === 0 ? 0.02 : 0.01)).toFixed(2));
      fn.addBiography(p, `傲然渡过${tribName}${useArrayCost > 0 ? '（以避雷大阵护道）' : ''}，天雷淬体凝成【天地法则道韵】！`, true);
      GE.addLog(ctx.state.year, 'break', `【渡劫成功】${p.name}成功扛过${tribName}，凝聚天地法则道韵（当前 ${p.daoMarks} 枚）！`);
      GE.saveToStorage();
      return {
        title: `${tribName} · 雷火淬道`,
        msg: `九霄劫雷轰鸣而落，你${useArrayCost > 0 ? `耗费 <b>${GameUtils.formatNumber(useArrayCost)} 灵石</b>以阵消灾、` : '以肉身神通'}硬生生扛过${tribName}！<br>劫云散去，你凝成 <b>天地法则道韵 +1</b>（当前共 <b>${p.daoMarks}</b> 枚），体魄提升至 <b>${p.physique}</b>！`
      };
    }

    fn.applyInjury(p, GameUtils.randInt(3, 5));
    p.daoInjury = (p.daoInjury || 0) + 1;
    const lifeBurn = Math.max(10, Math.round(p.lifespan * 0.08));
    p.age += lifeBurn;
    if (p.age >= p.lifespan) {
      p.alive = false;
      p.deathReason = `渡${tribName}失败，雷火焚身坐化`;
      ctx.state.lastDeathReport = { year: ctx.state.year, killerName: tribName, killerOrigin: '九霄天道', killerRealm: '天劫雷罚', reason: p.deathReason };
      GE.inscribeHallOfFame(p);
      GE.saveToStorage();
      return {
        title: `${tribName} · 身死道消`,
        msg: `劫雷威势远超预料，你虽拼尽全力仍重伤垂危，寿元耗尽身死道消！`
      };
    }
    fn.addBiography(p, `遭${tribName}重创，留下一道道伤且折寿 ${lifeBurn} 载。`, true);
    GE.addLog(ctx.state.year, 'player', `【渡劫受创】${p.name}硬抗${tribName}受创，道伤 +1、寿元折损 ${lifeBurn} 年！`);
    GE.saveToStorage();
    return {
      title: `${tribName} · 重创幸存`,
      msg: `九霄劫雷劈散了护体灵光，你吐血重伤勉强保住性命！<br>重伤 <b>${p.injuredYears} 年</b>、道伤 <b>+1</b>、寿元折损 <b>${lifeBurn} 载</b>。`
    };
  }


  Object.assign(GE, { resolveWealthAmbush, resolveSectDraft, resolveSectTournament, resolveSectTournamentHost, resolveBountyHunter, resolveProactiveApprentice, resolveProactiveMaster, getNpcVisitRescuePreview, resolveNpcVisitChoice, resolveMinorTribulation, resolveGateDefenseChoice });
  Object.assign(fn, { getOppressionCooldownLen });
})(window.GameEngine);
