/**
 * =========================================================================
 * NPC/列传/家族/储物袋/战报/事件与死亡轮回弹窗渲染 (js/ui/modals.js)
 * =========================================================================
 */
(function (UI) {
  const ui = UI._ui;
  const fn = UI._fn;

  // ================= NPC 详情与人物列传 & 社交 =================
  function setNpcModalTab(tab) {
    ui.npcModalTab = tab;
    if (ui.currentModalNpcId) openNpcModal(ui.currentModalNpcId, false, true);
  }

  function openNpcModal(npcId, resetTab = true, isHistoryNav = false) {
    if (npcId === 'player') { openPlayerBioModal(); return; }
    const npc = GameEngine.getNpcById(npcId);
    if (!npc) {
      const mem = GameEngine.getNpcMemorial ? GameEngine.getNpcMemorial(npcId) : null;
      if (mem) UI.openMemorialModal(npcId);
      return;
    }
    const modalOpen = document.getElementById('npc-modal').classList.contains('open');
    if (!isHistoryNav && modalOpen && ui.currentModalNpcId && ui.currentModalNpcId !== npcId) {
      ui.npcModalHistory.push(ui.currentModalNpcId);
      if (ui.npcModalHistory.length > 12) ui.npcModalHistory.shift();
    } else if (!modalOpen && !isHistoryNav) {
      ui.npcModalHistory = [];
    }
    const backBtn = document.getElementById('npc-modal-back');
    if (backBtn) backBtn.style.display = ui.npcModalHistory.length > 0 ? 'inline-flex' : 'none';

    ui.currentModalNpcId = npcId;
    if (resetTab) ui.npcModalTab = 'info';

    const s = GameEngine.getState();
    const p = s.player;
    const vis = GameEngine.getNpcVisibility(npc);
    const sect = npc.sectId ? GameEngine.getSect(npc.sectId) : null;
    const intelCost = GameEngine.getIntelCost(npc);
    const giftCost = GameEngine.getGiftCost(npc);
    const bond = GameEngine.getNpcBond(npc.id);
    const sameLoc = GameEngine.isSameLocation(p, npc);
    const rName = GameEngine.getRegionConfig(npc.regionId).name;
    const tName = GameEngine.getTile(npc.regionId, npc.tileIndex).name;
    const atTianji = GameEngine.isPlayerAtTianji();
    const canExpel = p.sectId && p.role === '掌门' && npc.sectId === p.sectId && !npc.isSecludedAncestor;

    document.getElementById('npc-modal-title').innerHTML = `${GameUtils.escapeHtml(npc.name)}${fn.renderGenderBadge(npc)} · ${sect ? fn.renderSectLink(sect) : '散修'}（${npc.role}）`;

    const tabsHtml = `
      <div class="action-row" style="margin-bottom:8px;">
        <button class="btn btn-sm ${ui.npcModalTab === 'info' ? 'btn-primary' : ''}" onclick="GameUI.setNpcModalTab('info')">基础情报</button>
        <button class="btn btn-sm ${ui.npcModalTab === 'bio' ? 'btn-primary' : ''}" onclick="GameUI.setNpcModalTab('bio')">因果与列传 (${(npc.biography || []).length})</button>
      </div>
    `;
    const masterHtml = npc.relations.masterId ? fn.renderEntityIdLink(npc.relations.masterId) : '无';
    const npcSpouseIds = (Array.isArray(npc.relations.spouseIds) && npc.relations.spouseIds.length > 0)
      ? npc.relations.spouseIds
      : (npc.relations.spouseId ? [npc.relations.spouseId] : []);
    const spouseHtml = npcSpouseIds.length > 0 ? npcSpouseIds.map(id => fn.renderEntityIdLink(id)).join('、') : '无';
    const appHtml = npc.relations.apprenticeIds.length > 0 ? npc.relations.apprenticeIds.map(id => fn.renderEntityIdLink(id)).join('、') : '无';
    const enemyHtml = npc.relations.enemyIds.length > 0 ? npc.relations.enemyIds.map(id => fn.renderEntityIdLink(id)).join('、') : '无';
    const relationsBoxHtml = `
      <div class="equip-box" style="margin-bottom:0;">
        <div class="equip-row"><span class="muted-note">师尊 / 道侣</span><span>${masterHtml} / ${spouseHtml}</span></div>
        <div class="equip-row"><span class="muted-note">亲传弟子</span><span>${appHtml}</span></div>
        <div class="equip-row"><span class="muted-note">血仇死敌</span><span style="color:${npc.relations.enemyIds.length > 0 ? 'var(--crimson-text)' : 'inherit'}">${enemyHtml}</span></div>
      </div>
    `;
    const pojingGiftKey = GameEngine.getPojingKeyForRealm(p.realmIndex);
    const pojingGiftCount = GameEngine.getPojingCount(p, p.realmIndex);
    const giftOptions = [
      ...(pojingGiftCount > 0 ? [`<option value="${pojingGiftKey}">${GameConfig.PILLS[pojingGiftKey].name} ×1（持有 ${pojingGiftCount}）</option>`] : []),
      ...((p.pills && p.pills.wenmai > 0) ? [`<option value="wenmai">温脉丹 ×1（持有 ${p.pills.wenmai}）</option>`] : []),
      ...((p.pills && p.pills.xisui > 0) ? [`<option value="xisui">洗髓灵液 ×1（持有 ${p.pills.xisui}）</option>`] : []),
      ...(p.bag || []).map((it, idx) => `<option value="${idx}">[${it.gradeName}${it.kind === 'gongfa' ? '功法' : '法宝'}] ${GameUtils.escapeHtml(it.name)}${it.element ? `(${it.element})` : ''}</option>`)
    ];

    if (ui.npcModalTab === 'bio') {
      const bio = npc.biography || [];
      document.getElementById('npc-modal-body').innerHTML = `
        ${tabsHtml}
        <div class="npc-bio-relations" style="margin-bottom:8px;">${relationsBoxHtml}</div>
        <div class="bio-list" style="max-height:260px; overflow-y:auto;">
          ${bio.length === 0 ? '<div class="muted-note">暂无重大生平节点记录。</div>' : bio.map(b => `
            <div class="bio-item"><span class="log-year">[第${b.year}年]</span>${fn.linkifyNarrativeText(b.text)}</div>
          `).join('')}
        </div>
      `;
    } else {
      const npcGfMatch = vis.statsVisible && npc.gongfa && GameEngine.isItemElementMatched(npc, npc.gongfa);
      const npcFbMatch = vis.statsVisible && npc.fabao && GameEngine.isItemElementMatched(npc, npc.fabao);

      const dsNpc = !vis.statsVisible ? GameEngine.estimateCombatThreat(p, npc) : null;
      const dsDesc = dsNpc
        ? (dsNpc.unreadable
          ? `<span style="color:var(--crimson-text);">神识难测</span>`
          : `<span style="color:${dsNpc.tone === 'jade' ? 'var(--jade-text)' : (dsNpc.tone === 'gold' ? 'var(--gold-bright)' : 'var(--crimson-text)')}">${dsNpc.verdictText}（约${GameUtils.formatNumber(dsNpc.estPower)}）</span>`)
        : vis.powerText;

      document.getElementById('npc-modal-body').innerHTML = `
        ${tabsHtml}
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; font-size:0.92rem; color:var(--text-secondary); margin-bottom:6px;">
          <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
            <span>好感：<strong style="color:${bond >= 60 ? 'var(--jade-text)' : (bond <= -30 ? 'var(--crimson-text)' : 'var(--gold-bright)')}">${bond}</strong></span>
            ${sect && sect.saintChildId === npc.id ? `<span class="tag tag-gold">${fn.renderSectLink(sect)}圣子</span>` : ''}
            ${(npc.bounty || 0) > 0 ? `<span class="tag tag-danger">血榜${npc.bounty}</span>` : ''}
            ${p.fatedRivalId === npc.id ? `<span class="tag tag-danger">命定宿敌</span>` : ''}
            ${npc.formerSectTitle ? `<span class="tag tag-warn">${npc.formerSectTitle}</span>` : ''}
            ${npc.isSecludedAncestor ? `<span class="tag tag-danger">闭死关</span>` : ''}
          </div>
          <span style="color:${sameLoc ? 'var(--jade-text)' : 'var(--amber-text)'};">📍 ${fn.renderLocationLink(npc.regionId, npc.tileIndex, `${rName}·${tName}`, npc.id)}${sameLoc ? ' (同格)' : ''}</span>
        </div>
        <div class="npc-detail-grid">
          <div class="stat-box"><div class="stat-label">境界</div><div class="stat-value gold">${vis.realmText}</div></div>
          <div class="stat-box"><div class="stat-label">${vis.statsVisible ? '战力' : '神识估测'}</div><div class="stat-value ${vis.statsVisible ? 'gold' : ''}">${dsDesc}</div></div>
          <div class="stat-box"><div class="stat-label">灵根</div><div class="stat-value cyan">${vis.rootText}</div></div>
          <div class="stat-box"><div class="stat-label">体质</div><div class="stat-value">${vis.physiqueText}</div></div>
          <div class="stat-box"><div class="stat-label">灵石</div><div class="stat-value jade">${vis.statsVisible ? GameUtils.formatNumber(npc.spiritStones || 0) : '未探明'}</div></div>
          <div class="stat-box"><div class="stat-label">贡献 / 破境丹</div><div class="stat-value">${vis.statsVisible ? `${npc.sectId ? `${npc.sectContribution || 0}` : '散修'} / ${npc.pojingCount || 0}枚` : '未探明'}</div></div>
          <div class="stat-box"><div class="stat-label">寿元</div><div class="stat-value">${vis.ageText}</div></div>
          <div class="stat-box"><div class="stat-label">状态 / 名声</div><div class="stat-value">${npc.injuredYears > 0 ? `重伤(${npc.injuredYears}年)` : npc.status} · ${vis.moralityText}</div></div>
        </div>
        <div class="npc-split-row">
          <div class="equip-box" style="margin-bottom:0;">
            <div class="equip-row"><span class="muted-note">主修功法</span><span>${vis.gongfaText}${npcGfMatch ? '<span class="elem-match-badge">契合</span>' : ''}</span></div>
            <div class="equip-row"><span class="muted-note">本命法宝</span><span>${vis.fabaoText}${npcFbMatch ? '<span class="elem-match-badge">契合</span>' : ''}</span></div>
            <div class="equip-row"><span class="muted-note">宗门忠诚</span><span>${vis.loyaltyText}</span></div>
          </div>
          <div class="npc-info-relations">${relationsBoxHtml}</div>
        </div>
        ${!sameLoc ? (() => {
          const pCurTile = GameEngine.getTile(p.regionId, p.tileIndex);
          const inSameReg = p.regionId === npc.regionId;
          const tYears = inSameReg ? GameEngine.getTravelYears(p.tileIndex, npc.tileIndex, p.realmIndex) : 0;
          const quickNavBtn = inSameReg
            ? `<button class="btn btn-sm btn-jade" style="margin-left:6px;" onclick="GameUI.closeModal('npc-modal'); GameUI.onMoveToTile('${npc.regionId}', ${npc.tileIndex})" ${!p.alive ? 'disabled' : ''}>立刻赶赴此处 (${tYears}年)</button>`
            : `${pCurTile && pCurTile.type === 'teleport' ? `<button class="btn btn-sm btn-jade" style="margin-left:6px;" onclick="GameUI.closeModal('npc-modal'); GameUI.onTeleport('${npc.regionId}', false, '${p.realmIndex <= 1 ? 'boat' : 'array'}')" ${!p.alive ? 'disabled' : ''}>${p.realmIndex <= 1 ? '乘船' : '传送'}至此 (${GameUtils.formatNumber(GameEngine.getCrossRegionCost(npc.regionId, p.realmIndex <= 1 ? 'boat' : 'array'))}灵石)</button>` : ''}<button class="btn btn-sm btn-primary" style="margin-left:6px;" onclick="GameUI.jumpToTile('${npc.regionId}', ${npc.tileIndex}, '${npc.id}')">在地图定位</button>`;
          return `<div class="muted-note" style="color:var(--amber-text); margin-top:6px; display:flex; align-items:center; flex-wrap:wrap; gap:4px;"><span>需先前往目标所在地块（${fn.renderLocationLink(npc.regionId, npc.tileIndex, `${rName}·${tName}`, npc.id)}），方可互动。</span>${quickNavBtn}</div>`;
        })() : ''}
      `;
    }

    const giftBarEl = document.getElementById('npc-modal-giftbar');
    if (giftBarEl) {
      if (sameLoc && giftOptions.length > 0) {
        giftBarEl.style.display = 'flex';
        giftBarEl.innerHTML = `
          <select id="npc-gift-select" class="select-field" style="flex:1; font-size:0.92rem; padding:4px 8px;">${giftOptions.join('')}</select>
          <button class="btn btn-sm btn-jade" onclick="GameUI.onGiftItemToNpc('${npc.id}')" ${!p.alive || npc.lastGiftYear === s.year ? 'disabled' : ''}>赠物</button>
        `;
      } else {
        giftBarEl.style.display = 'none';
        giftBarEl.innerHTML = '';
      }
    }

    const sameSectNpc = Boolean(p.sectId && npc.sectId && p.sectId === npc.sectId);
    const masterThresh = sameSectNpc ? 40 : 50;
    const pSpouses = GameEngine.getAllSpouseIds(p);
    const isPlayerSpouse = GameEngine.isSpouseOf(p, npc);
    const aliveSpouseCount = pSpouses.filter(id => Boolean(GameEngine.getNpcById(id))).length;
    const maxSpouses = GameEngine.getPlayerMaxSpouses(p);
    const sameGender = (p.gender || 'male') === (npc.gender || 'male');
    const kinOrMentor = GameEngine.isKinOrMentorBetween(p, npc);
    const isCompanion = (p.companionIds || []).includes(npc.id);
    const canBuyIntel = !vis.fullyUnlocked && !p.unlockedIntel[npc.id];
    const canMaster = sameLoc && !isPlayerSpouse && !kinOrMentor && !p.relations.masterId && npc.realmIndex >= p.realmIndex + 1 && bond >= masterThresh && !npc.relations.enemyIds.includes('player');
    const canApprentice = sameLoc && !isPlayerSpouse && !kinOrMentor && p.relations.apprenticeIds.length < 3 && !npc.relations.masterId && p.realmIndex >= npc.realmIndex + 1 && bond >= 60 && !npc.relations.enemyIds.includes('player');
    const canRecruitRogue = Boolean(p.sectId && p.role === '掌门' && !npc.sectId && sameLoc && !npc.isSecludedAncestor && (npc.bounty || 0) < 80);
    const canMarry = sameLoc && !sameGender && !kinOrMentor && !isPlayerSpouse && aliveSpouseCount < maxSpouses && !npc.relations.spouseId && (!Array.isArray(npc.relations.spouseIds) || npc.relations.spouseIds.length === 0) && Math.abs(p.realmIndex - npc.realmIndex) <= 1 && bond >= 80 && !npc.relations.enemyIds.includes('player');
    const marryTip = sameGender
      ? '结道侣须为阴阳相济之异性修士'
      : (kinOrMentor ? '直系亲属与师徒尊卑严禁结为道侣' : '需同格、异性、非亲属师徒、境界差≤1且好感≥80');
    const canTeach = sameLoc && ((sameSectNpc && (p.role === '太上长老' || p.role === '长老' || p.role === '掌门')) || (npc.relations && npc.relations.masterId === 'player')) && (npc.realmIndex < p.realmIndex || (npc.realmIndex === p.realmIndex && npc.subStage <= p.subStage));
    const hasCloseRel = isPlayerSpouse || p.relations.masterId === npc.id || (p.relations.apprenticeIds || []).includes(npc.id);
    const canComp = isCompanion || (sameLoc && (bond >= 70 || hasCloseRel) && !npc.isSecludedAncestor && (p.companionIds || []).length < 2);
    const canTakeLeaderFromNpc = Boolean(sameSectNpc && npc.role === '掌门' && p.role !== '掌门' && !npc.isSecludedAncestor && GameEngine.calcCombatPower(p) > GameEngine.calcCombatPower(npc));
    const leaderCloseModal = canTakeLeaderFromNpc && (hasCloseRel || bond >= 50 || (npc.morality >= 0 && p.morality >= 0));
    const isKinOrMasterModal = p.relations.masterId === npc.id || isPlayerSpouse || (p.relations.apprenticeIds || []).includes(npc.id);
    const canSeekDao = sameLoc && (npc.realmIndex - p.realmIndex >= 2) && !npc.isSecludedAncestor;

    document.getElementById('npc-modal-footer').innerHTML = `
      <button class="btn btn-jade btn-sm" onclick="GameUI.onGiftNpc('${npc.id}')" ${!p.alive || !sameLoc || npc.lastGiftYear === s.year ? 'disabled' : ''}>赠礼 (${giftCost}灵石)</button>
      <button class="btn btn-sm" onclick="GameUI.onTalkNpc('${npc.id}')" ${!p.alive || !sameLoc || npc.lastTalkYear === s.year ? 'disabled' : ''}>交谈论道</button>
      <button class="btn btn-sm" onclick="GameUI.onSparNpc('${npc.id}')" ${!p.alive || !sameLoc || npc.lastSparYear === s.year ? 'disabled' : ''}>切磋请教</button>
      ${canSeekDao ? `<button class="btn btn-primary btn-sm" onclick="GameUI.onSeekDao('${npc.id}')" ${!p.alive || npc.lastSeekDaoYear === s.year ? 'disabled' : ''} title="高阶大能跨 ≥2 阶，可试叩关求道讨教大道法门">叩关求道</button>` : ''}
      ${canTeach ? `<button class="btn btn-primary btn-sm" onclick="GameUI.onTeachDisciple('${npc.id}')" ${!p.alive || (p.teachCountThisYear || 0) >= 2 || npc.lastTeachYear === s.year ? 'disabled' : ''}>传道授业 (${p.teachCountThisYear || 0}/2)</button>` : ''}
      ${canRecruitRogue ? `<button class="btn btn-jade btn-sm" onclick="GameUI.onRecruitRogue('${npc.id}')" ${!p.alive ? 'disabled' : ''}>礼聘入宗</button>` : ''}
      ${isPlayerSpouse ? `<button class="btn btn-jade btn-sm" onclick="GameUI.onDoubleCultivate(true, '${npc.id}')" ${!p.alive || !sameLoc || p.lastDoubleCultYear === s.year ? 'disabled' : ''}>双修求嗣</button>` : ''}
      <button class="btn btn-sm ${isCompanion ? 'btn-warn' : 'btn-primary'}" onclick="GameUI.onToggleCompanion('${npc.id}', true)" ${!p.alive || !canComp ? 'disabled' : ''} title="好感≥70/道侣/师徒可邀为随行同道（上限2人）">${isCompanion ? '请离队伍' : '邀为同道'}</button>
      <button class="btn btn-sm" onclick="GameUI.onBecomeApprentice('${npc.id}')" ${!p.alive || !canMaster ? 'disabled' : ''} title="需同格、对方高≥1大境界且好感≥${masterThresh}">拜师</button>
      <button class="btn btn-sm" onclick="GameUI.onTakeApprentice('${npc.id}')" ${!p.alive || !canApprentice ? 'disabled' : ''} title="需同格、你高≥1大境界且好感≥60">收徒</button>
      <button class="btn btn-sm" onclick="GameUI.onMarryNpc('${npc.id}')" ${!p.alive || !canMarry ? 'disabled' : ''} title="${marryTip}">结道侣</button>
      ${canExpel ? `<button class="btn btn-danger btn-sm" onclick="GameUI.onExpelDisciple('${npc.id}')">逐出</button>` : ''}
      ${canTakeLeaderFromNpc && leaderCloseModal ? `<button class="btn btn-primary btn-sm" onclick="GameUI.closeModal('npc-modal'); GameUI.onTakeSectLeadership('peaceful')" ${!p.alive ? 'disabled' : ''}>敬请掌门退居太上长老</button>` : ''}
      ${canTakeLeaderFromNpc && !isKinOrMasterModal ? `<button class="btn btn-danger btn-sm" onclick="GameUI.closeModal('npc-modal'); GameUI.onTakeSectLeadership('coup')" ${!p.alive ? 'disabled' : ''}>逼宫夺权</button>` : ''}
      ${canBuyIntel ? `<button class="btn btn-primary btn-sm" onclick="GameUI.onBuyIntel('${npc.id}', true)" ${!p.alive || !atTianji ? 'disabled' : ''}>${atTianji ? `情报(${intelCost})` : '需赴天机分楼'}</button>` : ''}
      <button class="btn btn-sm" onclick="GameUI.onEngageNpc('${npc.id}', false)" ${!p.alive || !sameLoc ? 'disabled' : ''}>切磋</button>
      <button class="btn btn-danger btn-sm" onclick="GameUI.onEngageNpc('${npc.id}', true)" ${!p.alive || !sameLoc ? 'disabled' : ''}>击杀</button>
    `;
    UI.openModal('npc-modal');
    fn.applyPendingEventWriteLock();
  }

  function openPlayerBioModal(isReturnNav = false) {
    if (!isReturnNav) fn.pushModalReturnAnchor();
    const s = GameEngine.getState();
    const p = s.player;
    const sect = p.sectId ? GameEngine.getSect(p.sectId) : null;
    const bio = p.biography || [];
    ui.currentEventModalKind = 'player_bio';
    ui.eventModalShowingPending = false;
    fn.showEventModal(
      `${GameUtils.escapeHtml(p.name)} · 生平列传`,
      `<div class="soft-box soft-box-gold" style="margin-bottom:10px;">
         <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
           <strong style="font-family:var(--font-serif); font-size:1.1538rem;">${GameUtils.escapeHtml(p.name)}${fn.renderGenderBadge(p)}</strong>
           <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
             <span class="tag tag-gold">${GameUtils.formatRealm(p.realmIndex, p.subStage)} · ${sect ? fn.renderSectLink(sect) : '散修'}</span>
             <button class="btn btn-sm btn-primary" onclick="GameUI.openBattleHistoryModal()">个人战绩 (${(s.recentBattleLogs || []).length})</button>
             <button class="btn btn-sm" onclick="GameUI.openWarReportArchiveModal()">往期军报 (${(s.recentWarReports || []).length})</button>
           </div>
         </div>
         <div class="muted-note" style="margin-top:4px;">灵根：${p.spiritRoot.subtypeName} ｜ 寿元 ${p.age}/${p.lifespan} 年 ｜ 巅峰战力 ${GameUtils.formatNumber(Math.max(p.peakCombatPower || 0, GameEngine.calcCombatPower(p)))}</div>
       </div>
       <div class="bio-list" style="max-height:300px; overflow-y:auto;">
        ${bio.length === 0 ? '<div class="muted-note">暂无重大生平节点。</div>' : bio.map(b => `
          <div class="bio-item"><span class="log-year">[第${b.year}年]</span>${fn.linkifyNarrativeText(b.text)}</div>
        `).join('')}
      </div>`,
      '知晓', null, true
    );
  }

  function renderBattleAttributionHtml(attr) {
    if (!attr) return '';
    const fmt = (n) => GameUtils.formatNumber(Math.round(n || 0));
    const renderSideBox = (bd, isAtk) => {
      if (!bd) return '';
      const roleName = isAtk ? (bd.isPlayer ? '我方/攻方' : '攻方') : (bd.isPlayer ? '我方/守方' : '守方');
      const comps = isAtk ? (attr.atkCompanions || []) : (attr.defCompanions || []);
      const roll = isAtk ? attr.atkRoll : attr.defRoll;
      const trump = isAtk ? attr.atkTrump : attr.defTrump;
      const critMult = isAtk ? attr.atkCritMult : attr.defCritMult;
      const finalPow = isAtk ? attr.atkFinal : attr.defFinal;
      return `
        <div class="soft-box" style="padding:7px 9px; font-size:0.8846rem; line-height:1.55;">
          <div style="font-weight:700; color:var(--gold-bright); margin-bottom:2px;">${GameUtils.escapeHtml(bd.name || roleName)} · 终盘 ${fmt(finalPow)}</div>
          <div>基础体境×神通：<b>${fmt(bd.baseCombat)}</b>（根脉×${(bd.rootBonus || 1).toFixed(2)} · 功法×${(bd.gfMult || 1).toFixed(2)} · 法宝×${(bd.fbMult || 1).toFixed(2)}${bd.injured ? ' · <span style="color:var(--crimson-text)">重伤×0.5</span>' : ''}）</div>
          ${comps.length > 0 ? `<div>随行同道助阵：<b>+${comps.map(c => `${GameUtils.escapeHtml(c.name)}(${fmt(c.contrib)})`).join('、')}</b></div>` : ''}
          ${!isAtk && attr.homeDefenseDetail ? `<div style="color:var(--cyan-text);">本土守军(${attr.homeDefenseDetail.defenderCount}人) +${fmt(attr.homeDefenseDetail.jointPower)} · ${GameUtils.escapeHtml(attr.homeDefenseDetail.arrayName)} ×${(attr.homeDefenseDetail.arrayMult || 1).toFixed(2)}</div>` : ''}
          ${!isAtk && attr.jointDefenseOverride ? `<div style="color:var(--cyan-text);">大阵守军(${attr.jointDefenseOverride.count}人) +${fmt(attr.jointDefenseOverride.jointPower)} · 阵法 ×${(attr.jointDefenseOverride.arrayMult || 1).toFixed(2)}</div>` : ''}
          ${attr.rescueAlly && bd.isPlayer ? `<div style="color:var(--jade-text);">负伤故人「${GameUtils.escapeHtml(attr.rescueAlly.name)}」(${attr.rescueAlly.ratioPct}%) 助战 +${fmt(attr.rescueAlly.contrib)}</div>` : ''}
          <div>临场发挥：×<b>${roll || '1.00'}</b>${trump ? ` · <b style="color:var(--crimson-text);">底牌爆发 ×${critMult || 1.8}</b>` : ''}</div>
        </div>
      `;
    };
    const supHtml = attr.suppressionNote ? `<div class="tag tag-warn" style="display:block; margin-top:5px;">${attr.suppressionNote}</div>` : '';
    const preHtml = attr.preBattleEstimate ? `<div class="muted-note" style="margin-top:4px;">战前情报判定：<b>${GameUtils.escapeHtml(attr.preBattleEstimate.verdictText || '')}</b>（敌真实战力 ${fmt(attr.preBattleEstimate.realPower)}）</div>` : '';
    return `
      <div style="margin-top:8px;">
        <div style="font-size:0.9231rem; font-weight:700; color:var(--text-secondary);">斗法战力归因明细</div>
        <div class="attribution-grid">
          ${renderSideBox(attr.atkBD, true)}
          ${renderSideBox(attr.defBD, false)}
        </div>
        ${supHtml}${preHtml}
      </div>
    `;
  }

  // ================= 死亡结算 & 兵解传功轮回 =================
  // ================= 死亡结算 & 兵解传功轮回 =================
  function showGameOverModal() {
    const s = GameEngine.getState();
    const p = s.player;
    const heirs = GameEngine.getEligibleHeirs();
    const dr = s.lastDeathReport;
    const rewindCount = GameEngine.getAvailableRewindCount ? GameEngine.getAvailableRewindCount() : 0;

    document.getElementById('gameover-modal-title').textContent = p.ascended ? '大道功成 · 飞升成仙' : '仙途终结（Game Over）';
    document.getElementById('gameover-modal-body').innerHTML = `
      <div style="text-align:center; padding:6px 0 10px;">
        <div style="font-size:1.1923rem; color:${p.ascended ? 'var(--gold-bright)' : 'var(--crimson-text)'}; font-weight:700; margin-bottom:10px;">
          ${p.deathReason}
        </div>
        <div class="stat-grid" style="text-align:left;">
          <div class="stat-box"><div class="stat-label">最终境界</div><div class="stat-value gold">${GameUtils.formatRealm(p.realmIndex, p.subStage)}</div></div>
          <div class="stat-box"><div class="stat-label">存活年数</div><div class="stat-value">${p.age} 年（天元 ${s.year} 年）</div></div>
          <div class="stat-box"><div class="stat-label">平生击杀</div><div class="stat-value danger">${p.kills} 人</div></div>
          <div class="stat-box"><div class="stat-label">最终战力</div><div class="stat-value cyan">${GameUtils.formatNumber(GameEngine.calcCombatPower(p))}</div></div>
        </div>
        ${dr && !p.ascended ? `
          <div class="soft-box soft-box-danger" style="margin-top:10px; text-align:left;">
            <div style="font-weight:700; color:var(--crimson-text); font-size:0.9615rem; margin-bottom:4px;">陨落复盘记录</div>
            <div class="muted-note" style="line-height:1.55;">
              <div>• <b>因果祸首：</b>${fn.linkifyNarrativeText(GameUtils.escapeHtml(dr.killerName))}（${GameUtils.escapeHtml(dr.killerRealmText)} · ${fn.linkifyNarrativeText(GameUtils.escapeHtml(dr.killerSectName))}）</div>
              <div>• <b>身陨之地：</b>${GameUtils.escapeHtml(dr.locationName || '九州未知之地')}（天元 ${dr.year || s.year} 年 · 当时境界 ${GameUtils.escapeHtml(dr.deadRealm || GameUtils.formatRealm(p.realmIndex, p.subStage))}）</div>
              <div>• <b>双方战力：</b>我方 基础 ${GameUtils.formatNumber(dr.playerBasePower || 0)} → 终盘 ${GameUtils.formatNumber(dr.playerFinalPower || 0)}${dr.playerTrump ? ' <span class="tag tag-gold">触发底牌</span>' : ''}${dr.hadBacklash ? ' <span class="tag tag-danger">越阶反噬</span>' : ''} ｜ 敌方 基础 ${GameUtils.formatNumber(dr.enemyBasePower || 0)} → 终盘 ${GameUtils.formatNumber(dr.enemyFinalPower || 0)}${dr.enemyTrump ? ' <span class="tag tag-danger">敌触发底牌</span>' : ''}</div>
              <div>• <b>死因详情：</b>${fn.linkifyNarrativeText(GameUtils.escapeHtml(dr.reason))}</div>
            </div>
            ${dr.battleAttribution ? renderBattleAttributionHtml(dr.battleAttribution) : ''}
          </div>
        ` : ''}
        ${heirs.length > 0 && !p.ascended ? `
          <div class="soft-box soft-box-jade" style="margin-top:10px; text-align:left;">
            <strong style="color:var(--jade-text);">尚有在世衣钵传人（${heirs.length} 人）</strong>
            <div class="muted-note" style="margin-top:2px;">可选择【兵解传功 · 续写此世】，由已成材子嗣、道侣或亲传弟子继承储物袋、法宝、半数灵石与所有恩怨继续此世修行！</div>
          </div>
        ` : ''}
      </div>
    `;
    document.getElementById('gameover-modal-footer').innerHTML = `
      ${!p.ascended ? `<button class="btn btn-jade" onclick="GameUI.onRewindYears(5)" ${rewindCount < 1 ? 'disabled' : ''}>时光倒流（重返 5 年前）</button>` : ''}
      ${!p.ascended ? `<button class="btn" onclick="GameUI.onRewindYears(10)" ${rewindCount < 1 ? 'disabled' : ''}>时光倒流（重返 10 年前）</button>` : ''}
      ${heirs.length > 0 && !p.ascended ? `<button class="btn btn-jade" onclick="GameUI.openHeirSelectionModal()">兵解传功 · 续写此世</button>` : ''}
      <button class="btn btn-primary" onclick="GameUI.startNewReincarnation()">重新轮回（新世界）</button>
    `;
    UI.openModal('gameover-modal');
    if (p.ascended) fn.triggerModalFx('breakthrough', 'gameover-modal');
  }

  function openHeirSelectionModal() {
    fn.forceCloseAllOpenModals();
    UI.closeModal('gameover-modal', true);
    const s = GameEngine.getState();
    if (s && s.player && !s.player.alive && GameEngine.getPendingEvent && GameEngine.getPendingEvent()) {
      GameEngine.clearPendingEvent(true);
    }
    ui.eventModalShowingPending = false;
    const heirs = GameEngine.getEligibleHeirs();
    document.getElementById('event-modal-title').textContent = '兵解传功 · 择定衣钵传人';
    document.getElementById('event-modal-body').innerHTML = `
      <p class="muted-note">选择一位在世已成材子嗣、道侣或亲传弟子作为新主角接管游戏（继承原储物袋、法宝、50% 灵石与未了恩怨）：</p>
      <div class="choice-stack">
        ${heirs.map(h => {
          const sect = h.npc.sectId ? GameEngine.getSect(h.npc.sectId) : null;
          return `
            <div class="choice-btn" role="button" tabindex="0" style="cursor:pointer;" onclick="GameUI.onConfirmHeir('${h.npc.id}')">
              <strong>[${h.relLabel}] ${GameUtils.escapeHtml(h.npc.name)} · ${GameUtils.formatRealm(h.npc.realmIndex, h.npc.subStage)}</strong>
              <span class="muted-note">${h.npc.spiritRoot.subtypeName} · ${sect ? fn.renderSectLink(sect) : '散修'} · 战力 ${GameUtils.formatNumber(GameEngine.calcCombatPower(h.npc))}</span>
            </div>
          `;
        }).join('')}
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML =
      `<button class="btn" onclick="GameUI.closeModal('event-modal', true); GameUI.showGameOverModal();">返回</button>`;
    UI.openModal('event-modal');
  }

  // ================= 奇遇（无剧透）、秘境、储物袋与战报 =================
  function showAdventureModal(adv, elapsedYears = null) {
    if (!adv) return;
    GameEngine.setPendingEvent('adventure', { adv, elapsedYears });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    const prefix = elapsedYears !== null
      ? `<div class="tag tag-warn" style="margin-bottom:8px;">途中/闭关第 ${elapsedYears} 年奇遇触发</div>`
      : '';
    document.getElementById('event-modal-title').textContent = adv.title;
    document.getElementById('event-modal-body').innerHTML = `
      ${prefix}
      <p style="color:var(--text-primary); line-height:1.6;">${fn.linkifyNarrativeText(adv.desc)}</p>
      <div class="choice-stack">
        ${adv.choices.map((c, idx) => `
          <button class="choice-btn" onclick="GameUI.onChooseAdventure(${idx})">
            <strong>${idx + 1}. ${c.label}</strong>
          </button>
        `).join('')}
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function openBagModal() {
    const p = GameEngine.getState().player;
    const isAtMarket = GameEngine.getTile(p.regionId, p.tileIndex).type === 'market';
    const backlash = GameEngine.isFabaoBacklash(p, p.fabao);
    const pills = p.pills || {};
    const filter = ui.bagFilter || 'all';
    const rawBag = Array.isArray(p.bag) ? p.bag : [];
    const bagEntries = rawBag.map((item, idx) => ({ item, idx })).filter(e => filter === 'all' || e.item.kind === filter);
    const canUseWenmai = Boolean(p.alive && (pills.wenmai || 0) > 0 && (p.daoInjury || 0) > 0 && p.realmIndex <= 3);
    const canUseXisui = Boolean(p.alive && (pills.xisui || 0) > 0);
    const gfMatched = Boolean(p.gongfa && GameEngine.isItemElementMatched(p, p.gongfa));
    const fbMatched = Boolean(p.fabao && GameEngine.isItemElementMatched(p, p.fabao));

    document.getElementById('bag-modal-title').textContent = `储物袋 · 灵石 ${GameUtils.formatNumber(p.spiritStones)}`;
    document.getElementById('bag-modal-body').innerHTML = `
      <div class="soft-box soft-box-gold" style="margin-bottom:8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
          <strong style="color:var(--gold-bright); font-size:0.95rem;">丹药与奇珍</strong>
          <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
            <span class="tag tag-gold">洗髓残片：${p.suixiShards || 0}/3</span>
            ${(p.suixiShards || 0) >= 3 ? `<button class="btn btn-sm btn-primary" onclick="GameUI.onCombineSuixiShards(true)" ${!p.alive ? 'disabled' : ''}>合成洗髓灵液</button>` : ''}
            <span class="tag tag-jade">天地法则道韵：${p.daoMarks || 0} 枚</span>
          </div>
        </div>
        <div class="bag-elixir-grid">
          ${['pojing_low', 'pojing_mid', 'pojing_high', 'pojing_supreme'].map(pk => `
            <div class="bag-elixir-cell">
              <span class="muted-note">${GameConfig.PILLS[pk].name}</span>
              <b>${pills[pk] || 0} 枚</b>
            </div>
          `).join('')}
          <div class="bag-elixir-cell">
            <span class="muted-note">温脉丹</span>
            <div style="display:flex; align-items:center; gap:5px;">
              <b>${pills.wenmai || 0} 枚</b>
              ${(pills.wenmai || 0) > 0 ? `<button class="btn btn-sm btn-jade" style="padding:1px 7px;" onclick="GameUI.onUseWenmaiPill()" ${!canUseWenmai ? 'disabled title="需处于元婴及以下且身负道伤时服用"' : ''}>服用</button>` : ''}
            </div>
          </div>
          <div class="bag-elixir-cell">
            <span class="muted-note">洗髓灵液/补天丹</span>
            <div style="display:flex; align-items:center; gap:5px;">
              <b>${pills.xisui || 0} 份</b>
              ${(pills.xisui || 0) > 0 ? `<button class="btn btn-sm btn-jade" style="padding:1px 7px;" onclick="GameUI.openXisuiModal()" ${!canUseXisui ? 'disabled' : ''}>服用</button>` : ''}
            </div>
          </div>
        </div>
      </div>

      <div style="font-size:0.92rem; color:var(--gold-bright); font-weight:600; margin-bottom:4px;">当前穿戴槽位</div>
      <div class="equip-box" style="margin-bottom:8px;">
        <div class="equip-row"><span><strong>主修功法：</strong><span class="${p.gongfa ? `grade-${p.gongfa.tier}` : 'muted-note'}">${GameEngine.formatItemShort(p.gongfa)}</span>${gfMatched ? '<span class="elem-match-badge">灵根契合</span>' : ''}</span>${p.gongfa ? `<button class="btn btn-sm" onclick="GameUI.onUnequip('gongfa')">卸下</button>` : ''}</div>
        <div class="equip-row" style="margin-top:4px;"><span><strong>本命法宝：</strong><span class="${p.fabao ? `grade-${p.fabao.tier}` : 'muted-note'}">${GameEngine.formatItemShort(p.fabao, p)}</span>${fbMatched ? '<span class="elem-match-badge">灵根契合</span>' : ''}</span>${p.fabao ? `<button class="btn btn-sm" onclick="GameUI.onUnequip('fabao')">卸下</button>` : ''}</div>
        ${backlash ? `<div class="muted-note" style="color:var(--crimson-text); margin-top:4px;">越阶反噬生效中：仅发挥 50% 战力加成，且战后必重伤！</div>` : ''}
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:5px;">
        <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
          <span style="font-size:0.92rem; color:var(--gold-bright); font-weight:600;">闲置装备（${rawBag.length}）</span>
          <button class="filter-btn ${filter === 'all' ? 'active' : ''}" onclick="GameUI.setBagFilter('all')">全部</button>
          <button class="filter-btn ${filter === 'gongfa' ? 'active' : ''}" onclick="GameUI.setBagFilter('gongfa')">功法</button>
          <button class="filter-btn ${filter === 'fabao' ? 'active' : ''}" onclick="GameUI.setBagFilter('fabao')">法宝</button>
        </div>
        ${isAtMarket ? '<span class="tag tag-jade">位于坊市 · 可出售</span>' : '<span class="muted-note">前往坊市可出售</span>'}
      </div>
      <div class="intel-select-list" style="max-height:220px;">
        ${bagEntries.length === 0 ? `<div class="muted-note" style="padding:12px; text-align:center;">${rawBag.length === 0 ? '储物袋暂无闲置装备。' : '当前筛选分类下暂无闲置装备。'}</div>` : bagEntries.map(({ item, idx }) => {
          const sellPrice = GameEngine.getSellPrice(item);
          const wouldBacklash = item.kind === 'fabao' && GameEngine.isFabaoBacklash(p, item);
          const matched = GameEngine.isItemElementMatched(p, item);
          return `
            <div class="intel-row" style="gap:8px;">
              <div style="flex:1;">
                <div class="grade-${item.tier}" style="font-weight:600;">[${item.gradeName}${item.kind === 'gongfa' ? '功法' : '法宝'}] ${item.name} ${matched ? '<span class="elem-match-badge">灵根契合</span>' : ''} ${wouldBacklash ? '<span style="color:var(--crimson-text);">(越阶反噬)</span>' : ''}</div>
                <div class="muted-note">${item.element ? `[${item.element}] ` : ''}${item.kind === 'gongfa' ? `修炼 +${Math.round(item.cultBonus*100)}% · 战力 +${Math.round(item.combatBonus*100)}%` : `战力 +${Math.round(item.combatBonus*100)}%${item.affix ? ` · 词条：${item.affix.name}` : ' · 无词条'}`}</div>
              </div>
              <div style="display:flex; gap:5px;">
                <button class="btn btn-sm btn-primary" onclick="GameUI.onEquipFromBag(${idx})">装备</button>
                ${isAtMarket ? `<button class="btn btn-sm btn-jade" onclick="GameUI.onSellFromBag(${idx})">卖 ${sellPrice}</button>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
    document.getElementById('bag-modal-footer').innerHTML = `
      ${isAtMarket && rawBag.length > 0 ? `<button class="btn btn-jade" onclick="GameUI.onSellAllBag(true)">一键出售全部</button>` : ''}
      <button class="btn" onclick="GameUI.closeModal('bag-modal')">关闭</button>
    `;
    UI.openModal('bag-modal');
    fn.applyPendingEventWriteLock();
  }

  function openSettingsModal() {
    const isDay = ui.currentTheme === 'day';
    const fontOpts = [
      { id: 'md', label: '标准' },
      { id: 'lg', label: '偏大' },
      { id: 'xl', label: '特大' }
    ];
    document.getElementById('settings-modal-body').innerHTML = `
      <div class="soft-box" style="margin-bottom:10px;">
        <div style="font-weight:700; color:var(--ink-heavy); margin-bottom:6px;">字号缩放（全端同步生效）</div>
        <div style="display:flex; gap:7px; flex-wrap:wrap;">
          ${fontOpts.map(f => `<button class="btn btn-sm ${ui.fontScale === f.id ? 'btn-primary' : ''}" onclick="GameUI.setFontScale('${f.id}')">${f.label}</button>`).join('')}
        </div>
      </div>
      <div class="soft-box" style="margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <div>
          <div style="font-weight:700; color:var(--ink-heavy);">界面昼夜主题</div>
          <div class="muted-note">当前：${isDay ? '素白宣纸（昼间）' : '玄夜墨韵（夜间）'}</div>
        </div>
        <button class="btn btn-sm btn-jade" onclick="GameUI.toggleTheme(); GameUI.openSettingsModal();">${isDay ? '切换玄夜墨韵' : '切换素白宣纸'}</button>
      </div>
      <div class="soft-box soft-box-gold" style="margin-bottom:10px;">
        <div style="font-weight:700; color:var(--gold-bright); margin-bottom:6px;">存档管理与系统</div>
        <div style="display:flex; gap:7px; flex-wrap:wrap;">
          <button class="btn btn-sm btn-primary" onclick="GameUI.closeModal('settings-modal'); GameUI.openSaveSlotsModal(true);">存档槽位管理</button>
          <button class="btn btn-sm" onclick="GameUI.onExportSave()">导出存档 (.json)</button>
          <button class="btn btn-sm" onclick="GameUI.onTriggerImport()">导入存档 (.json)</button>
          ${ui.inGame ? '<button class="btn btn-sm btn-danger" onclick="GameUI.closeModal(\'settings-modal\'); GameUI.showTitleScreen();">返回标题画面</button>' : ''}
        </div>
      </div>
      <div class="soft-box soft-box-amber">
        <div style="font-weight:700; color:var(--amber-text); margin-bottom:4px;">异常处理与恢复</div>
        <div class="muted-note" style="margin-bottom:6px;">若旧档待决事件异常卡死或界面处于只读锁定无法推进，可点击下方按钮强制清理恢复。</div>
        <button class="btn btn-sm btn-warn" onclick="GameUI.forceClearPendingEvent()">强制清理异常卡死事件</button>
      </div>
    `;
    document.getElementById('settings-modal-footer').innerHTML = `<button class="btn btn-primary" onclick="GameUI.closeModal('settings-modal')">完成</button>`;
    UI.openModal('settings-modal');
  }

  function openFoundSectModal() {
    const check = GameEngine.canPlayerFoundSect();
    if (!check.ok) { fn.showEventModal('无法开宗立派', `<p>${check.reason}</p>`); return; }
    document.getElementById('event-modal-title').textContent = '开宗立派 · 确立道统';
    document.getElementById('event-modal-body').innerHTML = `
      <p class="muted-note" style="margin-bottom:10px;">将消耗 ${GameUtils.formatNumber(GameConfig.FOUND_SECT_COST)} 灵石在此无主之地建立二流宗门并广纳门徒。</p>
      <div class="form-group"><label class="form-label"><span>宗门名称</span></label><input class="input-field" id="found-sect-name" type="text" maxlength="10" value="${GameUtils.escapeHtml(GameEngine.getState().player.name)}剑宗" /></div>
      <div class="form-group"><label class="form-label"><span>领土边界高亮色</span></label><select class="select-field" id="found-sect-color">${GameConfig.SECT_COLORS.map((c, i) => `<option value="${c}">道统灵光色 #${i + 1} (${c})</option>`).join('')}</select></div>
    `;
    document.getElementById('event-modal-footer').innerHTML = `
      <button class="btn" onclick="GameUI.closeModal('event-modal')">取消</button>
      <button class="btn btn-primary" onclick="GameUI.onConfirmFoundSect()">确定开宗</button>
    `;
    UI.openModal('event-modal');
  }

  function showSecretConflictModal(conflict) {
    const visitor = conflict.visitor || (conflict.visitorId ? GameEngine.getNpcById(conflict.visitorId) : null);
    const tileObj = conflict.tile || GameEngine.getTile(conflict.regionId || GameEngine.getState().player.regionId, conflict.tileIndex !== undefined ? conflict.tileIndex : GameEngine.getState().player.tileIndex);
    GameEngine.setPendingEvent('secret_conflict', {
      layerIdx: conflict.layerIdx,
      visitorId: visitor ? visitor.id : conflict.visitorId,
      regionId: (tileObj && tileObj.regionId) || conflict.regionId || GameEngine.getState().player.regionId,
      tileIndex: conflict.tileIndex !== undefined ? conflict.tileIndex : (tileObj ? tileObj.idx : GameEngine.getState().player.tileIndex),
      tileName: (tileObj && tileObj.name) || conflict.tileName || '上古秘境'
    });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    const vName = visitor ? `${UI.renderNpcInspectLink(visitor)}（${GameUtils.formatRealm(visitor.realmIndex, visitor.subStage)}）` : '神秘高阶散修';
    const tName = (tileObj && tileObj.name) || conflict.tileName || '秘境';
    document.getElementById('event-modal-title').textContent = '秘境狭路 · 同宝相争';
    document.getElementById('event-modal-body').innerHTML = `
      <p>${fn.linkifyNarrativeText(`你刚欲深入【${tName}】，迎面撞见`)}${vName}${fn.linkifyNarrativeText('同样盯上了前方的古修灵脉洞窟！')}</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onChooseSecretConflict(0)"><strong>1. 强夺退敌（出手交锋）</strong><span class="muted-note">胜出则独占此层全部收益并缴获战利品，败则重伤甚至陨落</span></button>
        <button class="choice-btn" onclick="GameUI.onChooseSecretConflict(1)"><strong>2. 让宝避战（安然退回）</strong><span class="muted-note">不生事端直接退走（不耗寿元、不增煞气）</span></button>
        <button class="choice-btn" onclick="GameUI.onChooseSecretConflict(2)"><strong>3. 邀约平分（联手共探）</strong><span class="muted-note">善恶相近或交好者可联手，收益 75% 且险境大幅降低；道不同者可能翻脸</span></button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function showConfrontationModal(ce, prefixMsg = '') {
    const p = GameEngine.getState().player;
    const isDead = !p.alive;
    let battleHtml = '';
    if (ce.battleRes) {
      const pName = GameUtils.escapeHtml(p.name);
      const isExpel = ce.mode === 'compromise_expel';
      const leftLabel = isExpel
        ? `${UI.renderNpcInspectLink(ce.pursuer)}（来犯者）`
        : (ce.champion && !ce.champion.isPlayer ? UI.renderNpcInspectLink(ce.champion) : pName);
      const rightLabel = isExpel ? pName : `${UI.renderNpcInspectLink(ce.pursuer)}（来犯者）`;
      battleHtml = `
        <div class="stat-grid" style="margin-top:8px;">
          <div class="stat-box"><div class="stat-label">${leftLabel}</div><div class="stat-value gold">${GameUtils.formatNumber(ce.battleRes.atkFinal)}</div></div>
          <div class="stat-box"><div class="stat-label">${rightLabel}</div><div class="stat-value gold">${GameUtils.formatNumber(ce.battleRes.defFinal)}</div></div>
        </div>
        <p style="margin-top:6px; font-weight:600;">${ce.battleRes.summary}</p>
        ${ce.battleRes.attribution ? renderBattleAttributionHtml(ce.battleRes.attribution) : ''}
      `;
    } else if (ce.pursuer) {
      battleHtml = `<div class="muted-note" style="margin-top:6px;">来犯强敌：${UI.renderNpcInspectLink(ce.pursuer)}（${GameUtils.formatRealm(ce.pursuer.realmIndex, ce.pursuer.subStage)}）</div>`;
    }
    fn.showEventModal(`敌宗上门讨仇 · ${ce.hostileSectName}`, `${prefixMsg}<p>${ce.desc}</p>${battleHtml}`, isDead ? '进入身陨结算（时光倒流 / 兵解传功）' : '知晓', ce.battleRes ? 'combat' : null);
  }

  function showBattleModal(title, enemy, battleRes, enemyFirst = false, fromArchive = false) {
    if (fromArchive) fn.pushModalReturnAnchor();
    if (battleRes && typeof battleRes.attackerIsPlayer === 'boolean') {
      enemyFirst = !battleRes.attackerIsPlayer;
    }
    const p = GameEngine.getState().player;
    const isDead = !p.alive;
    const enemyLink = UI.renderNpcInspectLink(enemy);
    const leftLabel = enemyFirst ? enemyLink : fn.renderPlayerLink(p.name);
    const rightLabel = enemyFirst ? fn.renderPlayerLink(p.name) : enemyLink;
    const guardianHtml = battleRes.guardianIntercept
      ? `<div class="tag tag-danger" style="margin-bottom:8px; display:block;">叩山门护短！你欲击杀 ${UI.renderNpcInspectLink(battleRes.guardianIntercept.originalTarget)}，却惊动${UI.renderNpcInspectLink(battleRes.guardianIntercept.guardian)}拦截！</div>` : '';
    const callHelpHtml = (battleRes.callHelpList && battleRes.callHelpList.length > 0)
      ? `<div class="soft-box soft-box-cyan" style="margin-top:8px; font-size:0.9231rem;">
           <strong style="color:var(--cyan-text);">传音玉简 · 一呼百应</strong>
           <div style="margin-top:3px;">火速驰援：${battleRes.callHelpList.map(h => `${UI.renderNpcInspectLink(h.npc)} <span style="color:var(--jade-text);">(+${GameUtils.formatNumber(h.contrib)})</span>`).join('、')}</div>
         </div>` : '';
    const lootHtml = battleRes.lootInfo
      ? `<div class="soft-box soft-box-jade" style="margin-top:8px;">
           <strong style="color:var(--jade-text);">战利品（摸尸结算）</strong>
           <div style="font-size:0.9231rem; margin-top:3px;">灵石：<b>+${battleRes.lootInfo.lootStones}</b>${battleRes.lootInfo.lootedItems.length > 0 ? `<br>夺得装备：${battleRes.lootInfo.lootedItems.map(i => `<span class="grade-${i.tier}">[${i.gradeName}${i.kind === 'gongfa' ? '功法' : '法宝'}] ${i.name}</span>`).join('、')}` : ''}${battleRes.lootInfo.shatteredItems && battleRes.lootInfo.shatteredItems.length > 0 ? `<br><span class="muted-note">损毁残片折现（+${battleRes.lootInfo.salvagedStones || 0} 灵石）：${battleRes.lootInfo.shatteredItems.map(si => `[${si.gradeName}] ${si.name}(+${si.stones})`).join('、')}</span>` : ''}</div>
         </div>` : '';
    const affixHtml = battleRes.affixNotes && battleRes.affixNotes.length > 0 ? `<div style="margin-top:6px; font-size:0.9231rem; color:var(--violet-text);">${battleRes.affixNotes.join('<br>')}</div>` : '';
    const attrHtml = battleRes.attribution ? renderBattleAttributionHtml(battleRes.attribution) : '';

    fn.showEventModal(isDead ? `${title}（道消身陨）` : title, `
      ${guardianHtml}
      <div class="stat-grid">
        <div class="stat-box"><div class="stat-label">${leftLabel}</div><div class="stat-value gold">${GameUtils.formatNumber(battleRes.atkFinal)}</div><div class="muted-note">基础 ${GameUtils.formatNumber(battleRes.atkBase)} × 发挥 ${battleRes.atkRoll} ${battleRes.atkTrump ? `× <b style="color:var(--gold-bright)">底牌${battleRes.atkCritMult || 1.8}!</b>` : ''}</div></div>
        <div class="stat-box"><div class="stat-label">${rightLabel}</div><div class="stat-value gold">${GameUtils.formatNumber(battleRes.defFinal)}</div><div class="muted-note">基础 ${GameUtils.formatNumber(battleRes.defBase)} × 发挥 ${battleRes.defRoll} ${battleRes.defTrump ? `× <b style="color:var(--gold-bright)">底牌${battleRes.defCritMult || 1.8}!</b>` : ''}</div></div>
      </div>
      <p style="margin-top:8px; font-weight:600;">${battleRes.summary}</p>
      ${attrHtml}
      ${callHelpHtml} ${affixHtml} ${lootHtml}
      ${battleRes.aftermath ? `<p style="margin-top:6px; color:var(--amber-text); font-size:0.9231rem;">${battleRes.aftermath}</p>` : ''}
    `, isDead ? '进入身陨结算（时光倒流 / 兵解传功）' : '知晓', 'combat', Boolean(fromArchive));
  }

  function showWealthAmbushModal(ambushEvent) {
    const p = GameEngine.getState().player;
    const r = ambushEvent.robber || (ambushEvent.robberId ? GameEngine.getNpcById(ambushEvent.robberId) : null);
    const greed = ambushEvent.greed || 30;
    GameEngine.setPendingEvent('ambush', { robberId: r ? r.id : ambushEvent.robberId, greed });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    const surrenderText = p.fabao
      ? `交出本命法宝【${p.fabao.gradeName}${p.fabao.name}】买命`
      : `交出 50% 灵石（${Math.floor(p.spiritStones * 0.5)} 灵石）买命`;
    const rLink = r ? `${UI.renderNpcInspectLink(r)}（${GameUtils.formatRealm(r.realmIndex, r.subStage)}）` : '强横劫修';
    document.getElementById('event-modal-title').textContent = '怀璧其罪 · 截道劫掠';
    document.getElementById('event-modal-body').innerHTML = `
      <p>${rLink}贪婪地盯着你的身家，冷笑拦路：“道友法宝/灵石如此丰厚，何不留下买路财！”</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onChooseAmbush(0)">
          <strong>忍辱破财：${surrenderText}</strong>
          <span class="muted-note">保住性命，将对方刻入死敌名录</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onChooseAmbush(1)">
          <strong>搬出靠山威慑</strong>
          <span class="muted-note">借一流/圣地宗门或高阶师尊威名震慑对方（失败则激怒开战）</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onChooseAmbush(2)">
          <strong>宁死不屈 · 当场生死搏杀</strong>
          <span class="muted-note">既分高下，也决生死！</span>
        </button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function showSectDraftModal(draftEvent) {
    const p = GameEngine.getState().player;
    const sect = GameEngine.getSect(p.sectId);
    if (!p.sectId || !sect || !sect.alive) return;
    const enemySect = draftEvent.enemySect || (draftEvent.enemySectId ? GameEngine.getSect(draftEvent.enemySectId) : null);
    const vg = draftEvent.vanguard || (draftEvent.vanguardId ? GameEngine.getNpcById(draftEvent.vanguardId) : null);
    const inSec = Boolean(draftEvent.inSeclusion);
    GameEngine.setPendingEvent('draft', {
      sectId: sect.id,
      atkSectId: draftEvent.atkSect ? draftEvent.atkSect.id : draftEvent.atkSectId,
      defSectId: draftEvent.defSect ? draftEvent.defSect.id : draftEvent.defSectId,
      enemySectId: enemySect ? enemySect.id : draftEvent.enemySectId,
      vanguardId: vg ? vg.id : draftEvent.vanguardId,
      tileIdx: draftEvent.tileIdx,
      inSeclusion: inSec
    });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    const vgHtml = vg ? `${UI.renderNpcInspectLink(vg)}（${GameUtils.formatRealm(vg.realmIndex, vg.subStage)}）` : '敌方先锋';
    document.getElementById('event-modal-title').textContent = `宗门征召令 · ${sect ? sect.name : '宗门'}出征${inSec ? '（闭关惊扰）' : ''}`;
    document.getElementById('event-modal-body').innerHTML = `
      <p>${fn.linkifyNarrativeText(`宗门与【${enemySect ? enemySect.name : '敌宗'}】爆发领土摩擦，急召门下修士赴阵前搏杀！`)}敌方先锋${vgHtml}正在阵前叫阵！${inSec ? '<br><span style="color:var(--amber-text);">（你此刻正在闭关静修之中，若强行破关驰援将气血震荡、战力暂时折损）</span>' : ''}</p>
      <div class="choice-stack">
        ${inSec ? `
          <button class="choice-btn" onclick="GameUI.onChooseDraft('force_break')">
            <strong>强行破关驰援（本次战力×0.85 · 战后轻伤 1 年）</strong>
            <span class="muted-note">逆转行功强行出关迎敌，保住宗门忠义且享破境丹与按阶战功赏赐</span>
          </button>
          <button class="choice-btn" onclick="GameUI.onChooseDraft(false)">
            <strong>闭关未成拒召（好感 -25 · 保留职位）</strong>
            <span class="muted-note">以功法行至紧要关头为由不出关，宗门好感 -25 但免于革职逐出</span>
          </button>
        ` : `
          <button class="choice-btn" onclick="GameUI.onChooseDraft(true)">
            <strong>奉诏出战 · 阵前斩将</strong>
            <span class="muted-note">死战敌方先锋，斩杀可额外获赏破境丹与领土胜势，实战感悟大幅提升</span>
          </button>
          <button class="choice-btn" onclick="GameUI.onChooseDraft(false)">
            <strong>抗命拒召 · 避战不出</strong>
            <span class="muted-note">宗门好感 -40，并遭降职或直接逐出山门</span>
          </button>
        `}
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function showSectTournamentModal(tourneyEvent) {
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    if (tourneyEvent.mode === 'host') {
      const candObjs = Array.isArray(tourneyEvent.candidateIds)
        ? tourneyEvent.candidateIds.map(id => GameEngine.getNpcById(id)).filter(Boolean)
        : (tourneyEvent.candidates || []);
      GameEngine.setPendingEvent('tourney', {
        mode: 'host',
        sectName: tourneyEvent.sectName,
        candidateIds: candObjs.map(c => c.id),
        seedCost: tourneyEvent.seedCost
      });
      fn.renderPendingEventBanner();
      const candTxt = candObjs.length > 0
        ? `门下弟子 ${candObjs.map(c => UI.renderNpcInspectLink(c)).join('、')} 等人跃跃欲试。`
        : '门下众弟子齐聚演武场，静候前辈坐镇演示道法！';
      document.getElementById('event-modal-title').textContent = `宗门大比 · 坐镇演法（${GameUtils.escapeHtml(tourneyEvent.sectName || '本宗')}）`;
      document.getElementById('event-modal-body').innerHTML = `
        <p>${fn.linkifyNarrativeText(`本宗新一届演武开坛，你身为宗门高层受邀坐镇观礼。`)}${candTxt}</p>
        <div class="choice-stack">
          <button class="choice-btn" onclick="GameUI.onChooseTournamentHost(0)">
            <strong>1. 亲临演法 · 指点门人</strong>
            <span class="muted-note">登台演示道法破绽助弟子精进，获宗门贡献、实战感悟 +6、宗门亲密 +8</span>
          </button>
          <button class="choice-btn" onclick="GameUI.onChooseTournamentHost(1)">
            <strong>2. 豪赐彩头（耗费 ${GameUtils.formatNumber(tourneyEvent.seedCost || 100)} 灵石）</strong>
            <span class="muted-note">慷慨解囊激励后进，全宗门人忠诚 +6、宗门亲密 +12</span>
          </button>
          <button class="choice-btn" onclick="GameUI.onChooseTournamentHost(2)">
            <strong>3. 执事代劳 · 静室清修</strong>
            <span class="muted-note">交付执事主持大比，自身专心参悟大道</span>
          </button>
        </div>
      `;
      document.getElementById('event-modal-footer').innerHTML = '';
      UI.openModal('event-modal');
      return;
    }
    const opp = tourneyEvent.opponent || (tourneyEvent.opponentId ? GameEngine.getNpcById(tourneyEvent.opponentId) : null);
    GameEngine.setPendingEvent('tourney', {
      mode: 'fighter',
      opponentId: opp ? opp.id : tourneyEvent.opponentId
    });
    fn.renderPendingEventBanner();
    const oppHtml = opp ? `${UI.renderNpcInspectLink(opp)}（${GameUtils.formatRealm(opp.realmIndex, opp.subStage)}）` : '同门高手';
    document.getElementById('event-modal-title').textContent = '宗门大比 · 同门演武';
    document.getElementById('event-modal-body').innerHTML = `
      <p>本宗新一届外门/内门演武开坛，同门${oppHtml}登台邀战！</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onChooseTournament(true)">
          <strong>登台应战（点到为止切磋）</strong>
          <span class="muted-note">胜出可得丰厚灵石、破境丹及好感度赏赐，并提升实战感悟</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onChooseTournament(false)">
          <strong>闭门不出（缺席大比）</strong>
          <span class="muted-note">门中长老颇有微词，宗门好感 -15</span>
        </button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function showMinorTribulationModal(ev) {
    GameEngine.setPendingEvent('tribulation', {
      realmIndex: ev.realmIndex,
      isGreat: Boolean(ev.isGreat),
      year: ev.year,
      costStones: ev.costStones,
      hasXian: Boolean(ev.hasXian)
    });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    const tribName = ev && ev.isGreat ? '千年大天劫' : '四百载小天劫';
    document.getElementById('event-modal-title').textContent = `天道考校 · ${tribName}`;
    document.getElementById('event-modal-body').innerHTML = `
      <p>修仙乃逆天夺命之途！高阶潜修引动天地法则共鸣，九霄【<b>${tribName}</b>】轰然降临！</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onChooseTribulation(0)">
          <strong>1. 硬抗天雷 · 肉身证道</strong>
          <span class="muted-note">凭肉身体魄与仙品护道硬撼劫雷（成功得【天地法则道韵 +1】、体魄与感悟精进；失败重伤折寿）</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onChooseTribulation(1)">
          <strong>2. 灵石布阵 · 避雷消灾（耗费 ${GameUtils.formatNumber(ev.costStones || 0)} 灵石）</strong>
          <span class="muted-note">布设避雷大阵分担雷威（渡劫率 +24%），成功同样凝聚【天地法则道韵 +1】</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onChooseTribulation(2)">
          <strong>3. 散功避劫 · 遁隐天机</strong>
          <span class="muted-note">自散 35% 当前修为瞒过天机锁定，稳妥保命但无天地法则道韵收获</span>
        </button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function showBountyModal(bountyEvent) {
    const h = bountyEvent.hunter || (bountyEvent.hunterId ? GameEngine.getNpcById(bountyEvent.hunterId) : null);
    const allyIds = Array.isArray(bountyEvent.jointAllyIds)
      ? bountyEvent.jointAllyIds
      : (Array.isArray(bountyEvent.jointAllies) ? bountyEvent.jointAllies.map(a => a.id) : []);
    GameEngine.setPendingEvent('bounty', {
      hunterId: h ? h.id : bountyEvent.hunterId,
      isEnforcer: Boolean(bountyEvent.isEnforcer),
      sectName: bountyEvent.sectName,
      doubleCost: bountyEvent.doubleCost,
      isJointAssault: Boolean(bountyEvent.isJointAssault),
      jointAllyIds: allyIds,
      jointAllyNames: bountyEvent.jointAllyNames || []
    });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    const hHtml = h ? `${UI.renderNpcInspectLink(h)}（${GameUtils.formatRealm(h.realmIndex, h.subStage)}）` : '天机血榜缉拿使';
    const jointTxt = bountyEvent.isJointAssault && bountyEvent.jointAllyNames && bountyEvent.jointAllyNames.length > 0
      ? `与同道「<b>${bountyEvent.jointAllyNames.map(n => fn.linkifyNarrativeText(GameUtils.escapeHtml(n))).join('、')}</b>」<b>结阵合击（主战力 +45%）</b>`
      : '';
    document.getElementById('event-modal-title').textContent = '天机血榜 · 缉拿阻截';
    document.getElementById('event-modal-body').innerHTML = `
      <p>你因杀孽过重已登【天机血榜】！<b>${fn.linkifyNarrativeText(GameUtils.escapeHtml(bountyEvent.sectName))}</b>强者${hHtml}受血榜悬赏跨洲而来${jointTxt ? `，${jointTxt}` : ''}，拦住去路：“交出双倍悬赏灵石 <b>${GameUtils.formatNumber(bountyEvent.doubleCost)} 枚</b>，或留下一命领赏！”</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onChooseBounty(true)">
          <strong>破财消灾：缴纳 ${GameUtils.formatNumber(bountyEvent.doubleCost)} 灵石</strong>
          <span class="muted-note">买通缉拿者暂消 80 悬赏煞气（灵石不足将被迫迎战）</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onChooseBounty(false)">
          <strong>血战到底 · 斩杀缉拿使</strong>
          <span class="muted-note">既分生死！胜则夺宝，但天机血榜煞气 +25</span>
        </button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function openXisuiModal() {
    const p = GameEngine.getState().player;
    document.getElementById('event-modal-title').textContent = '洗髓灵液 / 补天丹 · 逆天改命';
    document.getElementById('event-modal-body').innerHTML = `
      <p>你取出珍藏的 <b>【洗髓灵液 / 补天丹】</b>（持有 ${p.pills.xisui || 0} 份），请选择炼化法门：</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onChooseXisui('heal')" ${(p.daoInjury || 0) <= 0 ? 'disabled' : ''}>
          <strong>方案一：补天疗道（祛除 1 层永久道伤）</strong>
          <span class="muted-note">当前永久道伤：${p.daoInjury || 0} 层（每层降低 -15% 破境率）</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onChooseXisui('purify')" ${p.spiritRoot.tier === 'tian' ? 'disabled' : ''}>
          <strong>方案二：洗髓易筋（灵根提纯一档）</strong>
          <span class="muted-note">当前灵根：${p.spiritRoot.subtypeName}（伪→真→异→天，天灵根已是绝顶）</span>
        </button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = `<button class="btn" onclick="GameUI.closeModal('event-modal')">暂不服用</button>`;
    UI.openModal('event-modal');
  }

  function openChildZhuazhouModal(childId) {
    const p = GameEngine.getState().player;
    const ch = (p.children || []).find(c => c.id === childId);
    if (!ch) return;
    document.getElementById('event-modal-title').textContent = `子嗣周岁抓周礼 · ${ch.name}`;
    document.getElementById('event-modal-body').innerHTML = `
      <p>你的子嗣「<b>${GameUtils.escapeHtml(ch.name)}</b>」（${ch.spiritRoot.subtypeName}）今日年满周岁，摆下抓周宴席。你暗中将哪般吉物推近孩童身前？</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onChooseChildZhuazhou('${ch.id}', 'root')"><strong>古玉洗髓（灵根体质篇）</strong><span class="muted-note">体魄 +0.08×，且有高概率提纯灵根一档！</span></button>
        <button class="choice-btn" onclick="GameUI.onChooseChildZhuazhou('${ch.id}', 'sword')"><strong>青锋剑胎（杀伐法宝篇）</strong><span class="muted-note">体魄 +0.05×，且 16 岁成材入世时必携玄阶法宝！</span></button>
        <button class="choice-btn" onclick="GameUI.onChooseChildZhuazhou('${ch.id}', 'insight')"><strong>上古道典（悟性传承篇）</strong><span class="muted-note">童子音律暗合大道，助你当前实战感悟 +10！</span></button>
        <button class="choice-btn" onclick="GameUI.onChooseChildZhuazhou('${ch.id}', 'wealth')"><strong>聚宝灵石（俗世财富篇）</strong><span class="muted-note">宾客贺礼盈门，立刻获得一笔丰厚灵石！</span></button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function showHaremJealousyModal(ev) {
    if (!ev) return;
    const sA = ev.spouseA || (ev.spouseAId ? GameEngine.getNpcById(ev.spouseAId) : null);
    const sB = ev.spouseB || (ev.spouseBId ? GameEngine.getNpcById(ev.spouseBId) : null);
    if (!sA || !sB) return;
    const cost = ev.pacifyCost || 100;
    GameEngine.setPendingEvent('harem_jealousy', { spouseAId: sA.id, spouseBId: sB.id, pacifyCost: cost });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    document.getElementById('event-modal-title').textContent = '后宅风波 · 道侣争风吃醋';
    document.getElementById('event-modal-body').innerHTML = `
      <p>道侣 ${UI.renderNpcInspectLink(sA)} 与 ${UI.renderNpcInspectLink(sB)} 近日因修途厚薄互生芥蒂、闭门斗嘴，皆传音问你作何决断：</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onChooseHaremJealousy('favorA')">
          <strong>1. 偏袒「${GameUtils.escapeHtml(sA.name)}」</strong>
          <span class="muted-note">${GameUtils.escapeHtml(sA.name)}好感 +12；${GameUtils.escapeHtml(sB.name)}好感 -20（低于 -30 将决裂断缘！）</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onChooseHaremJealousy('favorB')">
          <strong>2. 偏袒「${GameUtils.escapeHtml(sB.name)}」</strong>
          <span class="muted-note">${GameUtils.escapeHtml(sB.name)}好感 +12；${GameUtils.escapeHtml(sA.name)}好感 -20（低于 -30 将决裂断缘！）</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onChooseHaremJealousy('pacify')">
          <strong>3. 花灵石一碗端平（消耗 ${cost} 灵石）</strong>
          <span class="muted-note">置办双份奇珍礼物安抚二位道侣，双方好感各 +10，后宅重归和睦</span>
        </button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function openClanFamilyModal(isReturnNav = false) {
    if (!isReturnNav) fn.pushModalReturnAnchor();
    const s = GameEngine.getState();
    const p = s.player;
    const spouseIds = (p.relations.spouseIds && p.relations.spouseIds.length > 0 ? p.relations.spouseIds : (p.relations.spouseId ? [p.relations.spouseId] : []));
    const spouses = spouseIds.map(id => GameEngine.getNpcById(id)).filter(Boolean);
    const maxSp = GameEngine.getPlayerMaxSpouses(p);
    const cultBonusPct = spouses.length > 0 ? Math.min(30, 15 + (spouses.length - 1) * 4) : 0;
    const kidsMinor = p.children || [];
    const kidsAdult = (p.childNpcIds || []).map(id => GameEngine.getNpcById(id)).filter(Boolean);
    const master = p.relations.masterId ? GameEngine.getNpcById(p.relations.masterId) : null;
    const apprentices = (p.relations.apprenticeIds || []).map(id => GameEngine.getNpcById(id)).filter(Boolean);
    const rawArch = GameEngine.getPlayerArchivedRelations ? GameEngine.getPlayerArchivedRelations() : { masterIds: [], apprenticeIds: [], spouseIds: [], childIds: [] };
    const mapArchId = (id) => {
      const m = GameEngine.getNpcMemorial ? GameEngine.getNpcMemorial(id) : null;
      return { id, name: m ? m.name : GameEngine.getEntityDisplayName(id), realmText: m ? m.realmText : '', deathYear: m ? m.deathYear : '' };
    };
    const archivedList = [
      ...(rawArch.masterIds || []).map(id => ({ label: '已故师尊', item: mapArchId(id) })),
      ...(rawArch.spouseIds || []).map(id => ({ label: '已故道侣', item: mapArchId(id) })),
      ...(rawArch.apprenticeIds || []).map(id => ({ label: '已故亲传', item: mapArchId(id) })),
      ...(rawArch.childIds || []).map(id => ({ label: '已故子嗣', item: mapArchId(id) }))
    ];

    const spouseHtml = spouses.length === 0
      ? '<div class="muted-note">暂未迎娶/缔结道侣（结丹/元婴/化神后可拓宽道侣席位，魔修/合欢宗额外 +1）。</div>'
      : spouses.map(sp => {
        const bond = GameEngine.getNpcBond(sp.id);
        const sameLoc = GameEngine.isSameLocation(p, sp);
        const reg = GameEngine.getRegionConfig(sp.regionId);
        const tObj = GameEngine.getTile(sp.regionId, sp.tileIndex);
        return `
          <div class="intel-row">
            <span>
              ${UI.renderNpcInspectLink(sp)}${fn.renderGenderBadge(sp)}
              <span class="muted-note">(${GameUtils.formatRealm(sp.realmIndex, sp.subStage)} · 好感 <b style="color:${bond >= 60 ? 'var(--jade-text)' : (bond < 0 ? 'var(--crimson-text)' : 'var(--gold-bright)')}">${bond}</b> · ${fn.renderLocationLink(sp.regionId, sp.tileIndex, `${reg ? reg.name : ''}·${tObj ? tObj.name : ''}`, sp.id)})</span>
            </span>
            <span style="display:flex; gap:4px;">
              ${sameLoc
                ? `<button class="btn btn-sm btn-jade" onclick="GameUI.closeModal('event-modal'); GameUI.onDoubleCultivate(false, '${sp.id}')" ${!p.alive || p.lastDoubleCultYear === s.year ? 'disabled' : ''}>双修求嗣</button>`
                : `<button class="btn btn-sm" onclick="GameUI.jumpToTile('${sp.regionId}', ${sp.tileIndex}, '${sp.id}')">定位</button>`}
            </span>
          </div>
        `;
      }).join('');

    const kidsHtml = (kidsMinor.length === 0 && kidsAdult.length === 0)
      ? '<div class="muted-note">尚无子嗣。与道侣双修可孕育子嗣，成年后每年 15% 概率送上孝敬灵石，亦可在坐化后兵解传功继承香火！</div>'
      : [
        ...kidsMinor.map(ch => `
          <div class="intel-row">
            <span><a href="javascript:void(0)" class="entity-link npc-link" onclick="GameUI.openChildInfoModal('${ch.id}')">${GameUtils.escapeHtml(ch.name)}</a>${fn.renderGenderBadge(ch)} <span class="muted-note">(未冠 ${ch.age}岁 · ${ch.spiritRoot ? ch.spiritRoot.subtypeName : ''}${ch.zhuazhouTag ? ` · [${ch.zhuazhouTag}]` : ''})</span></span>
            ${ch.age >= 1 && !ch.zhuazhouChosen
              ? `<button class="btn btn-sm btn-primary" onclick="GameUI.openChildZhuazhouModal('${ch.id}')">周岁抓周礼</button>`
              : `<span class="tag">${ch.age >= 1 ? '待成材入世' : '襁褓之中'}</span>`}
          </div>
        `),
        ...kidsAdult.map(kn => {
          const kReg = GameEngine.getRegionConfig(kn.regionId);
          const kTile = GameEngine.getTile(kn.regionId, kn.tileIndex);
          const kSect = kn.sectId ? GameEngine.getSect(kn.sectId) : null;
          return `
            <div class="intel-row">
              <span>
                ${UI.renderNpcInspectLink(kn)}${fn.renderGenderBadge(kn)}
                <span class="muted-note">(已成材 ${kn.age}岁 · ${GameUtils.formatRealm(kn.realmIndex, kn.subStage)} · ${kSect ? fn.renderSectLink(kSect) : '散修'} · ${fn.renderLocationLink(kn.regionId, kn.tileIndex, `${kReg ? kReg.name : ''}·${kTile ? kTile.name : ''}`, kn.id)})</span>
              </span>
              <button class="btn btn-sm" onclick="GameUI.jumpToTile('${kn.regionId}', ${kn.tileIndex}, '${kn.id}')">定位</button>
            </div>
          `;
        })
      ].join('');

    const lineageHtml = `
      <div style="font-size:0.9231rem; color:var(--text-secondary); margin-top:4px;">
        <div>• <b>在世师尊：</b>${master ? `${UI.renderNpcInspectLink(master)}（${GameUtils.formatRealm(master.realmIndex, master.subStage)}）` : '无'}</div>
        <div>• <b>门下亲传 (${apprentices.length}/3)：</b>${apprentices.length > 0 ? apprentices.map(a => `${UI.renderNpcInspectLink(a)}(${GameUtils.formatRealm(a.realmIndex, a.subStage)})`).join('、') : '无'}</div>
      </div>
    `;

    const archivedHtml = archivedList.length === 0
      ? '<div class="muted-note">暂未有师尊、道侣、亲传或子嗣先一步坐化/陨落。</div>'
      : archivedList.map(row => `
          <div class="intel-row">
            <span><span class="tag">${row.label}</span> <a href="javascript:void(0)" class="entity-link npc-link" onclick="GameUI.openMemorialModal('${row.item.id}')">${GameUtils.escapeHtml(row.item.name)}</a> <span class="muted-note">(${GameUtils.escapeHtml(row.item.realmText || '')} · 第${row.item.deathYear || '?'}年卒)</span></span>
            <button class="btn btn-sm" onclick="GameUI.openMemorialModal('${row.item.id}')">观碑志</button>
          </div>
        `).join('');

    ui.currentEventModalKind = 'clan_family';
    ui.eventModalShowingPending = false;
    fn.showEventModal(`家族宗谱与故人录 · ${GameUtils.escapeHtml(p.name)}`, `
      <div style="margin-bottom:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <strong style="color:var(--gold-bright);">道侣仙眷 (${spouses.length} / ${maxSp} 席)</strong>
          <span class="tag tag-jade">双修修速增益：+${cultBonusPct}%（上限+30%）</span>
        </div>
        <div class="intel-select-list" style="max-height:135px;">${spouseHtml}</div>
      </div>
      <div style="margin-bottom:10px;">
        <strong style="color:var(--cyan-text); display:block; margin-bottom:4px;">家族子嗣 (${kidsMinor.length + kidsAdult.length}) · 成年后年 15% 概率献孝敬灵石</strong>
        <div class="intel-select-list" style="max-height:145px;">${kidsHtml}</div>
      </div>
      <div class="soft-box" style="margin-bottom:10px;">
        <strong style="color:var(--jade-text);">师徒传承脉络</strong>
        ${lineageHtml}
      </div>
      <div class="soft-box">
        <strong style="color:var(--text-secondary);">已逝故人录 (${archivedList.length})</strong>
        <div class="intel-select-list" style="max-height:130px; margin-top:4px;">${archivedHtml}</div>
      </div>
    `, '知晓', null, true);
  }

  function showWarReportModal(rep, fromArchive = false) {
    if (!rep || !rep.header) return;
    if (fromArchive) fn.pushModalReturnAnchor();
    const s = GameEngine.getState();
    const h = rep.header;
    const p1 = rep.phase1 || {};
    const p2 = rep.phase2 || {};
    const p3 = rep.phase3 || {};
    const p4 = rep.phase4 || {};
    const atkDeadList = p3.atkDead || [];
    const defDeadList = p3.defDead || [];
    const injuredList = p3.injured || [];
    const fmtRoster = (list) => (Array.isArray(list) && list.length > 0)
      ? list.map(r => `${GameUtils.escapeHtml(r.name)}(${GameUtils.escapeHtml(r.realmText || '')})`).join('、')
      : '无';

    const atkFinal = Math.max(0, Number(p2.atkFinal || 0));
    const defFinal = Math.max(0, Number(p2.defFinal || 0));
    const sumPow = Math.max(1, atkFinal + defFinal);
    const atkPct = Math.max(8, Math.min(92, Math.round((atkFinal / sumPow) * 100)));
    const pSectId = s && s.player ? s.player.sectId : null;
    const pSect = pSectId ? GameEngine.getSect(pSectId) : null;
    const pSectName = pSect ? pSect.name : '';
    const isDefSide = Boolean(pSectName && h.defName === pSectName);
    const playerSideWon = pSectName ? (isDefSide ? !h.atkWins : (h.atkName === pSectName ? h.atkWins : h.atkWins)) : Boolean(h.atkWins);

    const atkFormula = p1.isSuppression
      ? '巅峰压制决胜'
      : `底蕴 ${GameUtils.formatNumber(p2.atkBase || 0)} × 发挥 ${p2.atkRoll || 1}`;
    const defAllyNote = (p2.allyNames && p2.allyNames.length > 0) ? `（盟友 ${p2.allyNames.map(a => GameUtils.escapeHtml(a)).join('、')}）` : '';
    const defFormula = p1.isSuppression
      ? '大阵/守军未及展开'
      : `底蕴 ${GameUtils.formatNumber(p2.defBase || 0)}${defAllyNote} × 阵法 ${p2.defArrayMult || 1} × 发挥 ${p2.defRoll || 1}`;

    ui.currentEventModalKind = fromArchive ? 'war_report_view' : null;
    ui.eventModalShowingPending = false;
    document.getElementById('event-modal-title').textContent = `${h.reportTypeLabel || '宗门大战军报'} · ${h.regionName}·${h.tileName}（天元 ${rep.year} 年）`;
    document.getElementById('event-modal-body').innerHTML = fn.linkifyNarrativeText(`
      <div class="soft-box ${playerSideWon ? 'soft-box-jade' : 'soft-box-danger'}" style="margin-bottom:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
          <div><b>【${GameUtils.escapeHtml(h.atkName)}】</b> 🆚 <b>【${GameUtils.escapeHtml(h.defName)}】</b></div>
          <span class="tag ${h.atkWins ? 'tag-gold' : 'tag-jade'}">${GameUtils.escapeHtml(h.reportTypeLabel || '攻城破阵战')}</span>
        </div>
        <div style="margin-top:5px; font-size:1rem; font-weight:700; color:${playerSideWon ? 'var(--jade-text)' : 'var(--crimson-text)'};">
          战局定论：${GameUtils.escapeHtml(h.outcomeLabel)}
        </div>
        <div class="muted-note" style="margin-top:3px; font-size:0.8846rem;">${GameUtils.escapeHtml(rep.reasonSummary || p1.note || '')}</div>
      </div>

      <div class="soft-box" style="margin-bottom:10px;">
        <div class="war-power-compare">
          <div class="war-power-side">
            <div class="muted-note">攻方 · ${GameUtils.escapeHtml(h.atkName)}</div>
            <div class="war-power-num" style="color:var(--crimson-text);">${GameUtils.formatNumber(atkFinal)}</div>
            <div class="muted-note" style="font-size:0.8462rem;">${atkFormula}</div>
          </div>
          <div class="war-power-vs">VS</div>
          <div class="war-power-side" style="text-align:right;">
            <div class="muted-note">守方 · ${GameUtils.escapeHtml(h.defName)}</div>
            <div class="war-power-num" style="color:var(--jade-text);">${GameUtils.formatNumber(defFinal)}</div>
            <div class="muted-note" style="font-size:0.8462rem;">${defFormula}</div>
          </div>
        </div>
        <div class="war-power-bar" title="攻防终盘战力对比">
          <div class="war-power-fill-atk" style="width:${atkPct}%;"></div>
          <div class="war-power-fill-def" style="width:${100 - atkPct}%;"></div>
        </div>
        <div style="display:flex; justify-content:space-between; gap:8px; margin-top:6px; font-size:0.8846rem;" class="muted-note">
          <span>阵亡：攻 ${atkDeadList.length} / 守 ${defDeadList.length} · 重伤 ${injuredList.length}</span>
          <span>${p3.plunder > 0 ? `缴获底蕴 +${GameUtils.formatNumber(p3.plunder)}` : '未夺底蕴'}${p3.playerContrib > 0 ? ` · 战功 +${p3.playerContrib}` : ''}</span>
        </div>
      </div>

      <details class="war-details-fold">
        <summary>展开完整参战名录、主将对决与战损去向（攻亡 ${atkDeadList.length} · 守亡 ${defDeadList.length} · 重伤 ${injuredList.length}）</summary>
        <div class="war-details-body">
          <div><b>• 第一阶段（主将与阵前锋芒）：</b>攻方主将 ${GameUtils.escapeHtml(p1.atkRep || '无')} 🆚 守方主将 ${GameUtils.escapeHtml(p1.defRep || '无')}${p1.note ? `（${GameUtils.escapeHtml(p1.note)}）` : ''}</div>
          ${Array.isArray(p1.atkRoster) ? `<div><b>• 攻方出战 (${p1.atkRoster.length}人)：</b>${fmtRoster(p1.atkRoster)}</div>` : ''}
          ${Array.isArray(p1.defRoster) ? `<div><b>• 守方出战 (${p1.defRoster.length}人)：</b>${fmtRoster(p1.defRoster)}</div>` : ''}
          <div><b>• 攻方阵亡：</b>${atkDeadList.length > 0 ? atkDeadList.map(n => GameUtils.escapeHtml(n)).join('、') : '无'}</div>
          <div><b>• 守方阵亡：</b>${defDeadList.length > 0 ? defDeadList.map(n => GameUtils.escapeHtml(n)).join('、') : '无'}</div>
          <div><b>• 重伤休整：</b>${injuredList.length > 0 ? injuredList.map(n => GameUtils.escapeHtml(n)).join('、') : '无'}</div>
          ${p4.postActionText ? `<div><b>• 战后去向：</b>${GameUtils.escapeHtml(p4.postActionText)}</div>` : ''}
        </div>
      </details>
    `);
    const remQueue = !fromArchive && s && Array.isArray(s.pendingWarReportQueue) ? s.pendingWarReportQueue.length : 0;
    const returnBtn = fromArchive
      ? `<button class="btn" onclick="GameUI.openWarHistoryModal('wars', true)">返回战史</button>`
      : '';
    document.getElementById('event-modal-footer').innerHTML = fromArchive
      ? `${returnBtn}<button class="btn btn-primary" onclick="GameUI.closeModal('event-modal')">关闭</button>`
      : `<button class="btn btn-primary" onclick="GameUI.onCloseWarReportModal()">${remQueue > 0 ? `阅毕（查看下 1 份军报 · 余${remQueue}）` : '阅毕收卷'}</button>`;
    UI.openModal('event-modal');
    fn.triggerModalFx('combat', 'event-modal');
  }

  function openWarHistoryModal(tab = 'wars', isReturnNav = false) {
    const activeTab = tab === 'battles' ? 'battles' : 'wars';
    if (!isReturnNav) fn.pushModalReturnAnchor();
    const s = GameEngine.getState();
    const p = s.player;
    const warList = (s && Array.isArray(s.recentWarReports)) ? s.recentWarReports : [];
    const battleList = (s && Array.isArray(s.recentBattleLogs)) ? s.recentBattleLogs : [];
    ui.currentEventModalKind = `war_history:${activeTab}`;
    ui.eventModalShowingPending = false;
    document.getElementById('event-modal-title').textContent = '往期战史档案';
    const tabsHtml = `
      <div class="sub-tab-bar" style="margin-bottom:8px;">
        <button class="sub-tab-btn ${activeTab === 'wars' ? 'active' : ''}" onclick="GameUI.switchWarHistoryTab('wars')">宗门军报 (${warList.length}/30)</button>
        <button class="sub-tab-btn ${activeTab === 'battles' ? 'active' : ''}" onclick="GameUI.switchWarHistoryTab('battles')">个人战绩 (${battleList.length}/20)</button>
      </div>
    `;
    const listHtml = activeTab === 'wars'
      ? (warList.length === 0
          ? '<div class="muted-note" style="padding:16px; text-align:center;">暂无宗门军报档案。</div>'
          : warList.map((rep, idx) => {
              const h = rep.header || {};
              return `
                <div class="intel-row" style="gap:8px; padding:7px 9px;">
                  <div style="flex:1; min-width:0;">
                    <div><span class="log-year">[第${rep.year}年]</span> <span class="tag tag-gold" style="font-size:0.7692rem;">${GameUtils.escapeHtml(h.reportTypeLabel || '宗门战')}</span> <b>${GameUtils.escapeHtml(h.atkName || '')}</b> 🆚 <b>${GameUtils.escapeHtml(h.defName || '')}</b></div>
                    <div class="muted-note" style="font-size:0.8846rem; margin-top:2px;">${GameUtils.escapeHtml(h.regionName || '')}·${GameUtils.escapeHtml(h.tileName || '')} ｜ <span style="color:${h.atkWins ? 'var(--jade-text)' : 'var(--amber-text)'};">${GameUtils.escapeHtml(h.outcomeLabel || '')}</span></div>
                  </div>
                  <button class="btn btn-sm btn-primary" onclick="GameUI.onShowWarReportByIdx(${idx})">重温军报</button>
                </div>
              `;
            }).join(''))
      : (battleList.length === 0
          ? '<div class="muted-note" style="padding:16px; text-align:center;">暂无个人斗法记录。</div>'
          : battleList.map((b, idx) => {
              const eFirst = typeof b.attackerIsPlayer === 'boolean' ? !b.attackerIsPlayer : Boolean(b.enemyFirst);
              const leftName = eFirst ? (b.enemyName || '强敌') : p.name;
              const rightName = eFirst ? p.name : (b.enemyName || '强敌');
              return `
                <div class="intel-row" style="gap:8px; padding:7px 9px;">
                  <div style="flex:1; min-width:0;">
                    <div><span class="log-year">[第${b.year}年]</span> <span class="tag ${b.playerWon ? 'tag-jade' : 'tag-danger'}" style="font-size:0.7692rem;">${b.playerWon ? '胜' : '负'}</span> <b>${GameUtils.escapeHtml(b.title || '斗法战报')}</b></div>
                    <div class="muted-note" style="font-size:0.8846rem; margin-top:2px;">对手：${GameUtils.escapeHtml(b.enemyName || '')}（${GameUtils.escapeHtml(b.enemyRealmText || '')} · ${GameUtils.escapeHtml(b.enemySectName || '散修')}）｜ ${GameUtils.escapeHtml(leftName)} ${GameUtils.formatNumber(b.atkFinal || 0)} vs ${GameUtils.escapeHtml(rightName)} ${GameUtils.formatNumber(b.defFinal || 0)}</div>
                  </div>
                  <button class="btn btn-sm btn-primary" onclick="GameUI.onReplayBattleLog(${idx})">复盘战报</button>
                </div>
              `;
            }).join(''));

    document.getElementById('event-modal-body').innerHTML = `
      ${tabsHtml}
      <p class="muted-note">${activeTab === 'wars' ? '收录近 30 场宗门攻城破阵、野战遭遇与山门迎敌详实战报，点击可原样复盘。' : '记录近 20 场主角生死搏杀与切磋论道全程归因与战利品，点击可原样回看当时战报。'}</p>
      <div class="intel-select-list" style="max-height:340px;">${listHtml}</div>
    `;
    const retBtn = ui.modalReturnStack.length > 0 ? `<button class="btn" onclick="GameUI.goBackEventModal()">返回</button>` : '';
    document.getElementById('event-modal-footer').innerHTML = `${retBtn}<button class="btn btn-primary" onclick="GameUI.closeModal('event-modal')">关闭</button>`;
    UI.openModal('event-modal');
  }

  function switchWarHistoryTab(tab) {
    openWarHistoryModal(tab, true);
  }

  function openWarReportArchiveModal(isReturnNav = false) {
    openWarHistoryModal('wars', isReturnNav);
  }

  function openBattleHistoryModal(isReturnNav = false) {
    openWarHistoryModal('battles', isReturnNav);
  }

  function showAiSurrenderModal(offer) {
    const s = offer.sect || (offer.sectId ? GameEngine.getSect(offer.sectId) : null);
    GameEngine.setPendingEvent('ai_surrender', {
      sectId: s ? s.id : offer.sectId,
      npcId: offer.npcId,
      playerPow: offer.playerPow,
      jointPower: offer.jointPower,
      defenderCount: offer.defenderCount,
      canPersonalVassal: Boolean(offer.canPersonalVassal)
    });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    const sName = s ? s.name : '敌宗';
    document.getElementById('event-modal-title').textContent = `兵临城下 · ${sName}叩首请降`;
    document.getElementById('event-modal-body').innerHTML = `
      <p>你孤身（及同道）携 <b>${GameUtils.formatNumber(offer.playerPow)}</b> 战力踏破山门，【<b>${GameUtils.escapeHtml(sName)}</b>】${offer.defenderCount} 名守军在大阵下仍仅合 <b>${GameUtils.formatNumber(offer.jointPower)}</b> 战力，全宗上下肝胆俱裂，掌门亲率长老迎出山门请降！</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onResolveAiSurrender('vassal')">
          <strong>1. 纳为${offer.canPersonalVassal ? '私人附庸供奉势力' : '本宗附庸藩属'}（推荐）</strong>
          <span class="muted-note">每年自动上贡 25% 宗门净产，免除血战杀孽并立下威名（杀伐煞威 +12）</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onResolveAiSurrender('extort')">
          <strong>2. 勒索半数国库底蕴退兵</strong>
          <span class="muted-note">直接强夺该宗 50% 国库灵石入囊中后拂袖而去</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onResolveAiSurrender('slaughter')">
          <strong>3. 拒降强行攻杀破宗</strong>
          <span class="muted-note">善恶值 -35，同洲正道诸宗好感骤降，与守军展开无情血战</span>
        </button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function showDesperateSiegeModal(ev) {
    const atkSect = ev.atkSect || (ev.atkSectId ? GameEngine.getSect(ev.atkSectId) : null);
    const defSect = ev.defSect || (ev.defSectId ? GameEngine.getSect(ev.defSectId) : null);
    GameEngine.setPendingEvent('desperate_siege', {
      atkSectId: atkSect ? atkSect.id : ev.atkSectId,
      defSectId: defSect ? defSect.id : ev.defSectId,
      regionId: ev.regionId,
      targetTile: ev.targetTile,
      expId: ev.expId,
      atkPow: ev.atkPow,
      defPow: ev.defPow,
      isLastTile: Boolean(ev.isLastTile)
    });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    document.getElementById('event-modal-title').textContent = `兵临城下 · 绝境求存（${defSect ? defSect.name : '本宗'}）`;
    document.getElementById('event-modal-body').innerHTML = `
      <p>【<b>${GameUtils.escapeHtml(atkSect ? atkSect.name : '敌军')}</b>】大军已抵${GameEngine.getRegionConfig(ev.regionId).name}城下（敌军战力 <b>${GameUtils.formatNumber(ev.atkPow)}</b> vs 我方守御 <b>${GameUtils.formatNumber(ev.defPow)}</b>）！${ev.isLastTile ? '本宗已退至最后一道山门，退无可退！' : ''}</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onChooseDesperateSiege(true)">
          <strong>1. 忍辱割地赔款称臣 · 保住道统</strong>
          <span class="muted-note">遣使递降纳贡，立即解散攻城军团并成为其附庸（或割地赔款停战），留得青山在</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onChooseDesperateSiege(false)">
          <strong>2. 血战到底 · 誓死不降</strong>
          <span class="muted-note">宁折不弯，全宗军民与护山大阵同守共死，立刻爆发决战！</span>
        </button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function openAbdicateModal() {
    const p = GameEngine.getState().player;
    const sect = p && p.sectId ? GameEngine.getSect(p.sectId) : null;
    if (!sect) return;
    const cands = GameEngine.getSectMembers(sect.id, false).filter(m =>
      !m.isSecludedAncestor && (m.loyalty || 0) >= 60 && (m.role === '长老' || m.role === '太上长老' || sect.saintChildId === m.id)
    ).sort((a, b) => b.realmIndex - a.realmIndex || GameEngine.calcCombatPower(b) - GameEngine.calcCombatPower(a));
    document.getElementById('event-modal-title').textContent = `体面禅让退居太上 · ${sect.name}`;
    document.getElementById('event-modal-body').innerHTML = cands.length === 0
      ? '<p class="muted-note">宗内暂无忠诚度 ≥ 60 之长老、太上长老或当代圣子可受禅继位！请先赏赐培养忠臣。</p>'
      : `<p>钦点忠诚元老继任掌门后，你将体面退居【<b>太上长老</b>】潜心大道：继续在 52% 高层供奉池按太上尊位领俸，且永不被动推举复任。</p>
         <div class="choice-stack">
           ${cands.slice(0, 8).map(c => `
             <button class="choice-btn" onclick="GameUI.onAbdicateLeadership('${c.id}')">
               <strong>钦点【${c.role}】${GameUtils.escapeHtml(c.name)}（${GameUtils.formatRealm(c.realmIndex, c.subStage)}）</strong>
               <span class="muted-note">忠诚 ${c.loyalty} · 战力 ${GameUtils.formatNumber(GameEngine.calcCombatPower(c))}</span>
             </button>
           `).join('')}
         </div>`;
    document.getElementById('event-modal-footer').innerHTML = `<button class="btn" onclick="GameUI.closeModal('event-modal')">暂不禅让</button>`;
    UI.openModal('event-modal');
  }

  function openDispatchExpeditionModal(regionId, targetTileIndex, mission = 'attack') {
    const p = GameEngine.getState().player;
    if (!p.sectId) return;
    const pool = GameEngine.getExpeditionPoolForDispatch(p.sectId, regionId);
    const tTile = GameEngine.getTile(regionId, targetTileIndex);
    const plan = GameEngine.evaluateWarPlan(p.sectId, regionId, targetTileIndex, mission);
    const remoteAllowed = pool.remotePool.filter(x => x.canCross);
    const remoteDisallowed = pool.remotePool.filter(x => !x.canCross);
    const defaultIds = pool.localPool.length > 0
      ? pool.localPool.slice(0, 6).map(x => x.id)
      : remoteAllowed.slice(0, 1).map(x => x.id);
    const defaultSet = new Set(defaultIds);
    const playerCrossBlocked = p.regionId !== regionId && (p.realmIndex || 0) <= 1;
    const initWithPlayer = Boolean(!playerCrossBlocked && (p.role === '长老' || p.role === '太上长老') && mission === 'attack');
    const initCost = GameEngine.getExpeditionCostBreakdown(p.sectId, regionId, mission, { selectedNpcIds: defaultIds, includePlayer: initWithPlayer });
    const allSelectable = [...pool.localPool, ...remoteAllowed];
    const initSelectedPow = allSelectable.reduce((acc, it) => acc + (defaultSet.has(it.id) ? (it.power || 0) : 0), 0)
      + (initWithPlayer ? GameEngine.calcCombatPower(p) : 0);
    const initTotalHead = defaultIds.length + (initWithPlayer ? 1 : 0);

    const renderPoolRow = (it, isRemote) => {
      const disabled = isRemote && !it.canCross;
      const checked = !disabled && defaultSet.has(it.id);
      const badge = isRemote
        ? (disabled ? `<span class="tag tag-danger" style="font-size:0.7692rem;">${it.blockReason}</span>` : (it.willInjureOnCross ? '<span class="tag tag-warn" style="font-size:0.7692rem;">结丹跨洲重伤2年</span>' : '<span class="tag tag-jade" style="font-size:0.7692rem;">安全跨洲</span>'))
        : '<span class="tag tag-jade" style="font-size:0.7692rem;">本地0票价</span>';
      return `
        <label class="intel-row" style="padding:5px 8px; cursor:${disabled ? 'not-allowed' : 'pointer'}; opacity:${disabled ? '0.6' : '1'};">
          <span style="display:flex; align-items:center; gap:6px; font-size:0.9231rem;">
            <input type="checkbox" class="dispatch-npc-chk" value="${it.id}" data-power="${it.power}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} onchange="GameUI.onUpdateDispatchSelection('${p.sectId}', '${regionId}', '${mission}')">
            <b>${GameUtils.escapeHtml(it.name)}</b>（${it.role} · ${it.realmText} · 战力 ${GameUtils.formatNumber(it.power)}）
          </span>
          ${badge}
        </label>
      `;
    };

    document.getElementById('event-modal-title').textContent = mission === 'defend' ? `调兵协防 · ${tTile ? tTile.name : ''}` : `点将出征 · ${tTile ? tTile.name : ''}`;
    document.getElementById('event-modal-body').innerHTML = `
      ${plan ? `
        <div class="soft-box ${plan.blocked ? 'soft-box-danger' : 'soft-box-cyan'} dispatch-summary-bar">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
            <span style="font-size:0.9231rem;"><b style="color:${plan.blocked ? 'var(--crimson-text)' : 'var(--cyan-text)'};">${GameUtils.escapeHtml(plan.advisorName)}（${plan.advisorRole}）</b> · ${plan.blocked ? '<span style="color:var(--crimson-text);">路线受阻/门槛未足</span>' : `${GameUtils.escapeHtml(plan.startTileName || '')} → ${GameUtils.escapeHtml(plan.targetTileName || '')}（约<b>${plan.etaYears || 1}年</b>）`}</span>
            <span class="tag ${plan.blocked ? 'tag-danger' : 'tag-gold'}">${plan.rating}</span>
          </div>
          <div class="muted-note dispatch-summary-line2">
            <span>敌估值${mission === 'defend' ? '' : (plan.intelUnlocked ? '(已探明)' : '(迷雾)')} <b>${GameUtils.formatNumber(plan.estDefPow || 0)}</b></span>
            <span>· ${GameUtils.escapeHtml(plan.advisorText || '')}${plan.fogWarning ? `（${GameUtils.escapeHtml(plan.fogWarning)}）` : ''}</span>
          </div>
        </div>
      ` : ''}

      <div class="dispatch-scroll-area">
        <div class="dispatch-pool-grid">
          <div class="soft-box">
            <div style="font-weight:700; color:var(--jade-text); font-size:0.9231rem; margin-bottom:4px;">目标洲本地驻军 (${pool.localPool.length} · 0 票价)</div>
            <div style="display:flex; flex-direction:column; gap:4px;">
              ${pool.localPool.length === 0 ? '<div class="muted-note">目标洲暂无空闲驻军</div>' : pool.localPool.map(it => renderPoolRow(it, false)).join('')}
            </div>
          </div>
          <div class="soft-box">
            <div style="font-weight:700; color:var(--amber-text); font-size:0.9231rem; margin-bottom:4px;">老家 / 他洲增援 (${remoteAllowed.length} · ${GameUtils.formatNumber(pool.unitTpCost)}/人起)</div>
            <div style="display:flex; flex-direction:column; gap:4px;">
              ${remoteAllowed.length === 0 ? '<div class="muted-note">他洲暂无可跨洲战力</div>' : remoteAllowed.map(it => renderPoolRow(it, true)).join('')}
            </div>
          </div>
        </div>
        ${remoteDisallowed.length > 0 ? `
          <details class="dispatch-disallowed-fold">
            <summary>炼气 / 筑基弟子禁止跨洲征调（已折叠 ${remoteDisallowed.length} 人）</summary>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              ${remoteDisallowed.map(it => renderPoolRow(it, true)).join('')}
            </div>
          </details>
        ` : ''}
      </div>

      <div class="dispatch-sticky-bar">
        <label style="display:flex; align-items:center; gap:6px; font-size:0.9231rem; margin-bottom:5px; cursor:${playerCrossBlocked ? 'not-allowed' : 'pointer'}; opacity:${playerCrossBlocked ? '0.6' : '1'};">
          <input type="checkbox" id="dispatch-with-player" ${initWithPlayer ? 'checked' : ''} ${playerCrossBlocked ? 'disabled' : ''} onchange="GameUI.onUpdateDispatchSelection('${p.sectId}', '${regionId}', '${mission}')" />
          <span>主角亲自随军押阵（${p.regionId !== regionId ? (playerCrossBlocked ? '<span style="color:var(--crimson-text);">炼气/筑基禁跨洲</span>' : '跨洲按人头计传送费') : '同洲随军'}）</span>
        </label>
        <div id="dispatch-live-breakdown" class="soft-box soft-box-gold" style="font-size:0.8846rem; padding:7px 10px;">
          已选 <b>${initTotalHead}</b> 人（总战力 <b>${GameUtils.formatNumber(initSelectedPow)}</b>）｜ 开拔 <b>${GameUtils.formatNumber(initCost.baseWarCost)}</b> + 机票 <b>${GameUtils.formatNumber(initCost.crossTpCost)}</b>（跨洲${initCost.crossCount}/本地${initCost.localCount}）＝ <b style="color:var(--gold-bright);">${GameUtils.formatNumber(initCost.warCost)}</b> 灵石
        </div>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = `
      <button class="btn" onclick="GameUI.closeModal('event-modal')">取消</button>
      <button id="dispatch-submit-btn" class="btn btn-primary" onclick="GameUI.onConfirmDispatchExpedition('${regionId}', ${targetTileIndex}, '${mission}')" ${plan && plan.blocked ? 'disabled' : ''}>鸣金出兵</button>
    `;
    UI.openModal('event-modal');
  }

  function openGarrisonTransferModal(regionId, tileIndex) {
    const p = GameEngine.getState().player;
    if (!p.sectId) return;
    const tile = GameEngine.getTile(regionId, tileIndex);
    const sect = GameEngine.getSect(p.sectId);
    const idleAll = GameEngine.getIdleSectLeaders(p.sectId);
    const isRecallHome = Boolean(sect && sect.regionId === regionId && sect.homeTileIndex === tileIndex);
    const rCfg = GameEngine.getRegionConfig(regionId);
    const unitTp = (GameConfig.TELEPORT_COST_BY_TIER && GameConfig.TELEPORT_COST_BY_TIER[rCfg ? (rCfg.regionTier || 1) : 1]) || 3000;
    const ticketPreview = isRecallHome ? Math.round(unitTp * 0.8) : unitTp;

    document.getElementById('event-modal-title').textContent = `调度驻军前往 · ${tile ? tile.name : ''}`;
    document.getElementById('event-modal-body').innerHTML = `
      <p class="muted-note">同洲调防按脚程行军移驻；跨洲调防锁 <b>2~3 年「跨洲调防中」</b>并按人头扣机票（${GameUtils.formatNumber(ticketPreview)}/人${isRecallHome ? ' · 回总山门享8折' : ''}，炼气/筑基禁跨洲）。</p>
      <div class="intel-select-list" style="max-height:280px;">
        ${idleAll.length === 0 ? '<div class="muted-note" style="padding:12px; text-align:center;">暂无空闲可调度之本宗修士。</div>' : idleAll.map(m => {
          const isCross = m.regionId !== regionId;
          const disabled = isCross && (m.realmIndex || 0) <= 1;
          const curT = GameEngine.getTile(m.regionId, m.tileIndex);
          const alreadyHere = m.regionId === regionId && m.tileIndex === tileIndex;
          return `
            <label class="intel-row" style="padding:5px 8px; opacity:${disabled || alreadyHere ? '0.55' : '1'};">
              <span style="display:flex; align-items:center; gap:6px; font-size:0.9231rem;">
                <input type="checkbox" class="transfer-npc-chk" value="${m.id}" ${disabled || alreadyHere ? 'disabled' : ''}>
                <b>${GameUtils.escapeHtml(m.name)}</b>（${m.role} · ${GameUtils.formatRealm(m.realmIndex, m.subStage)}）<span class="muted-note">现驻 ${curT ? curT.name : ''}</span>
              </span>
              <span class="tag ${alreadyHere ? '' : (isCross ? 'tag-warn' : 'tag-jade')}" style="font-size:0.7692rem;">${alreadyHere ? '已驻此地' : (disabled ? '低阶禁跨洲' : (isCross ? '跨洲锁2~3年' : '同洲行军0费'))}</span>
            </label>
          `;
        }).join('')}
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = `
      <button class="btn" onclick="GameUI.closeModal('event-modal')">取消</button>
      <button class="btn btn-primary" onclick="GameUI.onConfirmGarrisonTransfer('${regionId}', ${tileIndex})">下达调防令</button>
    `;
    UI.openModal('event-modal');
  }

  function showGateDefenseModal(ev) {
    const p = GameEngine.getState().player;
    const ownSect = GameEngine.getSect(ev.ownSectId || p.sectId);
    const hSect = ev.hostileSectId ? GameEngine.getSect(ev.hostileSectId) : null;
    const pursuer = GameEngine.getNpcById(ev.pursuerId);
    if (!ownSect || !pursuer) return;
    const rId = ev.regionId !== undefined ? ev.regionId : p.regionId;
    const tIdx = ev.tileIndex !== undefined ? ev.tileIndex : p.tileIndex;
    const tile = GameEngine.getTile(rId, tIdx);
    const fineAmount = ev.fineAmount || Math.max(100, 120 + (p.realmIndex || 0) * 90);
    GameEngine.setPendingEvent('gate_defense', {
      ownSectId: ownSect.id,
      hostileSectId: hSect ? hSect.id : null,
      pursuerId: pursuer.id,
      regionId: rId,
      tileIndex: tIdx,
      fineAmount,
      isHomeGate: Boolean(ev.isHomeGate)
    });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];

    const jd = GameEngine.computeJointDefenseAtTile(rId, tIdx, ownSect.id, pursuer.realmIndex, pursuer);
    const nonPlayerCount = (jd.defenders || []).filter(d => !d.isPlayer).length;
    const isArrayIntact = tile ? (tile.type === 'sect' ? !ownSect.arrayShattered : ((tile.arrayLevel || 0) > 0 && jd.arrayMult > 1.0)) : false;
    const combatArr = GameEngine.isCombatTileArray(tile);
    const brokeSup = Boolean(combatArr && jd.count >= 3 && jd.arrayMult > 1.0);
    const pLink = UI.renderNpcInspectLink(pursuer);
    const rescueTip = (isArrayIntact && nonPlayerCount > 0)
      ? '若单挑落败危殆，未破碎大阵光幕将瞬间阻杀由众长老抢回主角（重伤 3 年保命并立即切入全宗大阵反扑，绝不白烧替身符）！'
      : '⚠️ 当前无完好大阵或无留守同门，单挑落败将无人抢救！';

    document.getElementById('event-modal-title').textContent = `山门迎敌 · ${hSect ? hSect.name : '强敌'}寻仇上门`;
    document.getElementById('event-modal-body').innerHTML = `
      <p>${hSect ? `【<b>${GameUtils.escapeHtml(hSect.name)}</b>】强者 ` : '强敌 '}${pLink}（${GameUtils.formatRealm(pursuer.realmIndex, pursuer.subStage)} · 战力 ${GameUtils.formatNumber(GameEngine.calcCombatPower(pursuer))}）直扑我宗「${GameUtils.escapeHtml(tile ? tile.name : ownSect.name)}」寻仇！请择机迎敌：</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onChooseGateDefense('array_joint')">
          <strong>1. 开启大阵 · 全宗合击围剿（推荐）</strong>
          <span class="muted-note">召集场上 ${jd.count} 名守军 + 大阵 ×${(jd.arrayMult || 1).toFixed(2)}（合击 +${GameUtils.formatNumber(jd.jointPower)}）协同作战${brokeSup ? ' · 可破高阶境界压制！' : ''}</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onChooseGateDefense('solo')">
          <strong>2. 亲自出阵单挑（触发二阶段大阵抢救机制）</strong>
          <span class="muted-note">${rescueTip}</span>
        </button>
        <button class="choice-btn" onclick="GameUI.onChooseGateDefense('compromise')">
          <strong>3. 赔款息事（消耗 ${GameUtils.formatNumber(fineAmount)} 灵石）</strong>
          <span class="muted-note">破财打发来使退去，保全门庭不立即爆发血战</span>
        </button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function showSectUltimatumModal(ev) {
    GameEngine.setPendingEvent('ultimatum', {
      killerSectId: ev.killerSectId,
      victimSectId: ev.victimSectId,
      victimSectName: ev.victimSectName,
      killerId: ev.killerId,
      killerName: ev.killerName,
      victimName: ev.victimName,
      victimRole: ev.victimRole,
      isLeaderOrAncestor: Boolean(ev.isLeaderOrAncestor)
    });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    document.getElementById('event-modal-title').textContent = `兵临山门 · ${ev.victimSectName}最后通牒`;
    document.getElementById('event-modal-body').innerHTML = `
      <p>${fn.linkifyNarrativeText(`本宗门人「${ev.killerName}」近日悍然斩杀了【${ev.victimSectName}】${ev.victimRole}「${ev.victimName}」！对方大怒遣使递上最后通牒：限期交出凶手，否则`)}${ev.isLeaderOrAncestor ? '<b>不死不休发动灭门大战</b>' : '<b>兴兵来伐结为血仇</b>'}！</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onChooseSectUltimatum(true)"><strong>1. 革除宗籍，交出凶手平息祸端</strong><span class="muted-note">「${GameUtils.escapeHtml(ev.killerName)}」将被逐出宗门沦为散修，暂熄兵戈</span></button>
        <button class="choice-btn" onclick="GameUI.onChooseSectUltimatum(false)"><strong>2. 强硬护短，迎战到底！</strong><span class="muted-note">两宗彻底决裂开战，对方大军即刻起兵攻山！</span></button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function showProactiveMasterModal(ev) {
    const m = ev.master || ev.npc || (ev.masterId ? GameEngine.getNpcById(ev.masterId) : null);
    if (!m) return;
    const p = GameEngine.getState().player;
    const mSect = m.sectId ? GameEngine.getSect(m.sectId) : null;
    const sectAlive = Boolean(mSect && mSect.alive);
    GameEngine.setPendingEvent('proactive_master', { masterId: m.id });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    const sectDesc = sectAlive
      ? (p.sectId === m.sectId
        ? `（同属【${GameUtils.escapeHtml(mSect.name)}】）`
        : `（乃【${fn.renderSectLink(mSect)}】大能，若拜入其门下可顺势拜入该宗）`)
      : '';
    let choiceBtnsHtml = '';
    if (sectAlive && !p.sectId) {
      choiceBtnsHtml = `
        <button class="choice-btn" onclick="GameUI.onChooseProactiveMaster(true, true)"><strong>拜师行礼 · 随师尊入【${GameUtils.escapeHtml(mSect.name)}】</strong><span class="muted-note">免除散修入门考验自动加入师尊宗门（修炼 +12% · 获赐功法/法宝，黑名单自动洗白）</span></button>
        <button class="choice-btn" onclick="GameUI.onChooseProactiveMaster(true, false)"><strong>仅行拜师大礼 · 暂作散修不入宗</strong><span class="muted-note">成为前辈亲传弟子并获见面礼，仍保留散修自由身</span></button>
      `;
    } else if (sectAlive && p.sectId && p.sectId !== m.sectId) {
      const curSect = GameEngine.getSect(p.sectId);
      choiceBtnsHtml = `
        <button class="choice-btn" onclick="GameUI.onChooseProactiveMaster(true, true)"><strong>拜师行礼 · 辞离原宗改投【${GameUtils.escapeHtml(mSect.name)}】</strong><span class="muted-note">清算【${curSect ? GameUtils.escapeHtml(curSect.name) : '原宗'}】职务任务与军团绑定后，随师尊入新宗（获赐功法/法宝）</span></button>
        <button class="choice-btn" onclick="GameUI.onChooseProactiveMaster(true, false)"><strong>拜师行礼 · 保留原宗门籍</strong><span class="muted-note">收下师礼与每日修炼 +12% 增益，仍留守当前宗门</span></button>
      `;
    } else {
      choiceBtnsHtml = `
        <button class="choice-btn" onclick="GameUI.onChooseProactiveMaster(true, true)"><strong>拜师行礼 · 敬献师礼</strong><span class="muted-note">拜入前辈门下，每日修炼 +12% 且获赐珍藏功法/法宝！</span></button>
      `;
    }
    document.getElementById('event-modal-title').textContent = `前辈垂青 · ${m.name}欲收你为徒`;
    document.getElementById('event-modal-body').innerHTML = `
      <p>高阶前辈${UI.renderNpcInspectLink(m)}（${GameUtils.formatRealm(m.realmIndex, m.subStage)}）${sectDesc}观你根骨清奇，意欲收你为亲传弟子并赐下见面礼！</p>
      <div class="choice-stack">
        ${choiceBtnsHtml}
        <button class="choice-btn" onclick="GameUI.onChooseProactiveMaster(false, false)"><strong>婉言谢绝 · 独行仙途</strong><span class="muted-note">保持自由之身</span></button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function showProactiveApprenticeModal(ev) {
    const c = ev.candidate || ev.npc || (ev.candidateId ? GameEngine.getNpcById(ev.candidateId) : null);
    if (!c) return;
    GameEngine.setPendingEvent('proactive_apprentice', { candidateId: c.id });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    document.getElementById('event-modal-title').textContent = `慕名拜师 · ${c.name}求入师门`;
    document.getElementById('event-modal-body').innerHTML = `
      <p>年轻修士${UI.renderNpcInspectLink(c)}（${GameUtils.formatRealm(c.realmIndex, c.subStage)} · ${c.spiritRoot.subtypeName}）慕你威名登门跪求拜师！</p>
      <div class="choice-stack">
        <button class="choice-btn" onclick="GameUI.onChooseProactiveApprentice(true)"><strong>收其入室 · 收入门墙</strong><span class="muted-note">成为你的亲传弟子，可传道授业也可日后兵解传功</span></button>
        <button class="choice-btn" onclick="GameUI.onChooseProactiveApprentice(false)"><strong>婉言谢绝</strong><span class="muted-note">无心收徒</span></button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }

  function showNpcVisitModal(ev) {
    const n = ev && (ev.npc || (ev.npcId ? GameEngine.getNpcById(ev.npcId) : null));
    const foe = ev && (ev.foe || (ev.foeId ? GameEngine.getNpcById(ev.foeId) : null));
    if (!n || n.alive === false || n.isDead) return;
    GameEngine.setPendingEvent('npc_visit', {
      npcId: n.id,
      visitType: ev.visitType,
      foeId: foe ? foe.id : (ev.foeId || null)
    });
    fn.renderPendingEventBanner();
    ui.eventModalShowingPending = true;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];

    const foeText = foe
      ? `${UI.renderNpcInspectLink(foe)}（${GameUtils.formatRealm(foe.realmIndex, foe.subStage)}）`
      : '不明高危恶修';
    const descMap = {
      gift_talk: `故人${UI.renderNpcInspectLink(n)}远道携礼登门拜访，邀你把茶论道半日。`,
      rescue: `故人${UI.renderNpcInspectLink(n)}身负创伤狼狈奔来求援：故人遭高危恶修「${foeText}」追杀，恳请你出手迎战击退强敌！`,
      outing: `故人${UI.renderNpcInspectLink(n)}兴致勃勃登门邀约，欲与你结伴巡游黑市珍宝奇地！`
    };
    let choicesHtml = '';
    if (ev.visitType === 'rescue') {
      const preview = GameEngine.getNpcVisitRescuePreview({ npcId: n.id, foeId: foe ? foe.id : ev.foeId });
      if (preview && preview.gap >= 2) {
        const p = GameEngine.getState().player;
        const escortStr = (preview.pillKey && p.pills[preview.pillKey] > 0)
          ? `消耗 1 枚【${preview.pillName}】（或 ${GameUtils.formatNumber(preview.stoneCost)} 灵石）掩护隐遁`
          : `耗费 ${GameUtils.formatNumber(preview.stoneCost)} 灵石布设遁符护其脱逃`;
        const arrEstObj = preview.arrayEst;
        const estPowerText = arrEstObj
          ? `当前依托【${GameUtils.escapeHtml(arrEstObj.ownerSectName)}】守军(${arrEstObj.defenderCount}人 · ×${(arrEstObj.arrayMult || 1).toFixed(2)})大阵估值 <b>${GameUtils.formatNumber(arrEstObj.totalEst)}</b> vs 敌方 <b>${GameUtils.formatNumber(preview.foePow)}</b>`
          : `当前不在己方/友盟大阵覆盖下（自身战力 <b>${GameUtils.formatNumber(GameEngine.calcCombatPower(p))}</b> vs 敌方 <b>${GameUtils.formatNumber(preview.foePow)}</b>）`;
        const isDangerWarn = !arrEstObj || arrEstObj.dangerous;
        const dangerWarn = isDangerWarn
          ? '<span style="color:var(--crimson-text); font-weight:700;"> ⚠️危险警告：战力差距悬殊或无法破除大境界压制，硬抗极可能惨烈身陨！</span>'
          : '<span style="color:var(--jade-text);"> 可借本土大阵一战！</span>';
        choicesHtml = `
          <div class="tag tag-warn" style="display:block; margin-bottom:8px;">⚠️ 追兵境界高于你 ${preview.gap} 大阶！已开启高阶求援非自杀避险抉择</div>
          <button class="choice-btn" onclick="GameUI.onChooseNpcVisit('escort')"><strong>1. 破财相护 / 赠丹掩遁（推荐 · 零风险）</strong><span class="muted-note">${escortStr}，故人安全脱险且好感 +10~15</span></button>
          <button class="choice-btn" onclick="GameUI.onChooseNpcVisit('array')"><strong>2. 呼唤本土/宗门护山大阵联手拒敌</strong><span class="muted-note">${estPowerText}${dangerWarn}</span></button>
          <button class="choice-btn" onclick="GameUI.onChooseNpcVisit('apologize')"><strong>3. 实力悬殊 · 诚恳告罪辞援</strong><span class="muted-note">正派/中立故人通常体谅（好感 -0~5），阴戾者降 -10~15</span></button>
        `;
      } else {
        choicesHtml = `
          <button class="choice-btn" onclick="GameUI.onChooseNpcVisit(true)"><strong>拔剑相助 · 与负伤故人并肩迎敌</strong><span class="muted-note">${n.name}将以 60%~70% 伤残战力协同合击（本土大阵同效），胜出好感 +25！</span></button>
          <button class="choice-btn" onclick="GameUI.onChooseNpcVisit(false)"><strong>闭关谢客</strong><span class="muted-note">谢绝此次赴援（好感 -15）</span></button>
        `;
      }
    } else {
      choicesHtml = `
        <button class="choice-btn" onclick="GameUI.onChooseNpcVisit(true)"><strong>欣然相迎 · 共赴盛约</strong><span class="muted-note">大幅提升好感度，并有机会获赠奇珍/洗髓残片/灵石修为</span></button>
        <button class="choice-btn" onclick="GameUI.onChooseNpcVisit(false)"><strong>闭关谢客</strong><span class="muted-note">谢绝此次来访</span></button>
      `;
    }
    document.getElementById('event-modal-title').textContent = `故人来访 · ${n.name}`;
    document.getElementById('event-modal-body').innerHTML = `
      <p>${descMap[ev.visitType] || descMap.gift_talk}</p>
      <div class="choice-stack">${choicesHtml}</div>
    `;
    document.getElementById('event-modal-footer').innerHTML = '';
    UI.openModal('event-modal');
  }


  Object.assign(UI, { setNpcModalTab, openNpcModal, openPlayerBioModal, showGameOverModal, openHeirSelectionModal, openBagModal, openSettingsModal, openFoundSectModal, openXisuiModal, openChildZhuazhouModal, openClanFamilyModal, showWarReportModal, openWarHistoryModal, switchWarHistoryTab, openWarReportArchiveModal, openBattleHistoryModal, openAbdicateModal, openDispatchExpeditionModal, openGarrisonTransferModal });
  Object.assign(fn, { renderBattleAttributionHtml, showAdventureModal, showSecretConflictModal, showConfrontationModal, showBattleModal, showWealthAmbushModal, showSectDraftModal, showSectTournamentModal, showMinorTribulationModal, showBountyModal, showHaremJealousyModal, showAiSurrenderModal, showDesperateSiegeModal, showSectUltimatumModal, showGateDefenseModal, showProactiveMasterModal, showProactiveApprenticeModal, showNpcVisitModal });
})(window.GameUI);
