/**
 * =========================================================================
 * 右栏地块详情、在场修士名片、坊市与宗门内政面板 (js/ui/tile_panel.js)
 * =========================================================================
 */
(function (UI) {
  const ui = UI._ui;
  const fn = UI._fn;

  function renderNpcCardHtml(npc, showLocInfo = false) {
    const p = GameEngine.getState().player;
    const vis = GameEngine.getNpcVisibility(npc);
    const sameLoc = GameEngine.isSameLocation(p, npc);
    const rName = GameEngine.getRegionConfig(npc.regionId).name;
    const tName = GameEngine.getTile(npc.regionId, npc.tileIndex).name;

    let roleClass = 'role-disciple';
    if (npc.role === '太上老祖') roleClass = 'role-ancestor';
    else if (npc.role === '太上长老') roleClass = 'role-grand-elder';
    else if (npc.role === '掌门') roleClass = 'role-leader';
    else if (npc.role === '长老' || npc.role === '核心客卿') roleClass = 'role-elder';
    else if (npc.role === '散修') roleClass = 'role-rogue';

    const isMaster = p.relations.masterId === npc.id;
    const isSpouse = GameEngine.isSpouseOf(p, npc);
    const isApp = p.relations.apprenticeIds.includes(npc.id);
    const isNemesis = npc.relations.enemyIds.includes('player');
    const isRival = p.fatedRivalId === npc.id;
    const npcSect = npc.sectId ? GameEngine.getSect(npc.sectId) : null;
    const isSaint = npcSect && npcSect.saintChildId === npc.id;
    const relTag = [
      isSaint ? '圣子' : '',
      (npc.bounty || 0) >= 80 ? `通缉${npc.bounty}` : '',
      isRival ? '宿敌' : '',
      isSpouse ? '道侣' : (isMaster ? '师尊' : (isApp ? '亲传' : (isNemesis ? '死敌' : '')))
    ].filter(Boolean).join('·');

    const ds = !vis.statsVisible ? GameEngine.estimateCombatThreat(p, npc) : null;
    const dsTagColor = ds ? (ds.tone === 'jade' ? 'var(--jade-text)' : (ds.tone === 'gold' ? 'var(--gold-bright)' : (ds.tone === 'warn' ? 'var(--amber-text)' : 'var(--crimson-text)'))) : 'inherit';

    return `
      <div class="npc-card${ui.focusedNpcId === npc.id ? ' is-focused' : ''}" data-npc-id="${npc.id}" onclick="GameUI.openNpcModal('${npc.id}')">
        <div class="npc-card-top">
          <span class="npc-card-name">${GameUtils.escapeHtml(npc.name)}${fn.renderGenderBadge(npc)}${relTag ? ` <span class="tag tag-gold" style="font-size:0.7692rem; padding:0 4px;">${relTag}</span>` : ''}</span>
          <span class="role-badge ${roleClass}">${npc.role}</span>
        </div>
        <div class="npc-card-info"><span>${vis.realmText}</span><span>${vis.statsVisible ? `战力：${vis.powerText}` : `神识：<b style="color:${dsTagColor}">${ds.verdictText}</b>`}</span></div>
        <div class="npc-card-info" style="margin-top:2px;">
          <span style="color:${npc.transit ? 'var(--amber-text)' : (npc.isSecludedAncestor ? 'var(--crimson-text)' : (npc.injuredYears > 0 ? 'var(--crimson-text)' : (npc.status === '秘境中' ? 'var(--violet-text)' : 'var(--text-muted)')))}">
            ${npc.transit ? `跨洲调防中(余${npc.transit.yearsLeft}年)` : (npc.injuredYears > 0 ? `重伤(${npc.injuredYears}年)` : `状态：${npc.status}`)}
          </span>
          <span style="color:${sameLoc ? 'var(--jade-text)' : 'var(--text-muted)'}">${sameLoc ? '同格可互动' : fn.renderLocationLink(npc.regionId, npc.tileIndex, tName, npc.id)}</span>
        </div>
        <div style="font-size:0.8077rem; color:var(--text-secondary); margin-top:2px;">身份：${npcSect ? fn.renderSectLink(npcSect) : '<span style="color:var(--cyan-text);">散修</span>'}</div>
        ${npc.formerSectTitle ? `<div style="font-size:0.8077rem; color:var(--amber-text); margin-top:2px;">${npc.formerSectTitle}</div>` : ''}
        ${showLocInfo ? `<div style="font-size:0.8077rem; color:var(--text-muted); margin-top:2px;">位于：${fn.renderLocationLink(npc.regionId, npc.tileIndex, `${rName} · ${tName}`, npc.id)}</div>` : ''}
      </div>
    `;
  }

  function renderIntelRowsHtml() {
    const s = GameEngine.getState();
    const p = s.player;
    const atTianji = GameEngine.isPlayerAtTianji();
    const q = ui.intelSearchQuery.trim();
    const targets = [...s.npcs, ...s.rogueNpcs].filter(n => {
      if (p.unlockedIntel[n.id]) return false;
      if (!q) return true;
      const aff = n.sectId ? GameEngine.getSect(n.sectId).name : '散修';
      return n.name.includes(q) || aff.includes(q) || n.role.includes(q);
    });
    if (targets.length === 0) return `<div class="muted-note">${q ? '未搜寻到符合条件的未解锁修士。' : '九州修士底细已被你尽数探明！'}</div>`;
    return targets.slice(0, 35).map(n => {
      const cost = GameEngine.getIntelCost(n);
      const nSect = n.sectId ? GameEngine.getSect(n.sectId) : null;
      return `
        <div class="intel-row">
          <span>${fn.renderNpcInlineLink(n)} <span class="muted-note">(${nSect ? fn.renderSectLink(nSect) : '散修'} · ${n.role})</span></span>
          <button class="btn btn-sm btn-primary" onclick="GameUI.onBuyIntel('${n.id}')" ${!atTianji || !p.alive ? 'disabled' : ''}>买情报 (${cost}灵石)</button>
        </div>
      `;
    }).join('');
  }

  function renderTileDetail(animateTab = false) {
    const s = GameEngine.getState();
    const p = s.player;
    const rId = s.viewRegionId;
    const idx = s.selectedTileIndex;
    const tile = GameEngine.getTile(rId, idx);
    const rightBodyEl = document.getElementById('right-panel-body');
    const prevScroll = rightBodyEl ? rightBodyEl.scrollTop : 0;
    const panel = document.getElementById('tile-detail-panel');

    const inSameRegion = p.regionId === rId;
    const isHere = inSameRegion && p.tileIndex === idx;
    const travelYears = inSameRegion ? GameEngine.getTravelYears(p.tileIndex, idx, p.realmIndex) : 0;

    const moveBtnHtml = isHere
      ? `<span class="tag tag-jade">主角当前在此</span>`
      : (inSameRegion
        ? `<button class="btn btn-jade btn-sm" onclick="GameUI.onMoveToTile('${rId}', ${idx})" ${!p.alive ? 'disabled' : ''}>移动至此地 (耗时 ${travelYears} 年)</button>`
        : `<span class="tag tag-warn">跨洲需使用传送阵</span>`);

    let territoryActionHtml = '';
    if (p.sectId && !tile.fixedNeutral) {
      const pSect = GameEngine.getSect(p.sectId);
      if (pSect && pSect.alive) {
        const isSameReg = pSect.regionId === rId;
        const isAdj = isSameReg && GameEngine.getSectOwnedTiles(pSect.id).some(o => o.regionId === rId && GameEngine.getNeighborIndices(o.tileIndex).includes(idx));
        const baseClaim = 150 * (pSect.tier === 3 ? 20 : (pSect.tier === 2 ? 5 : 1));
        const activeSectExps = (s.expeditions || []).filter(e => e.sectId === pSect.id);
        const atMaxExps = activeSectExps.length >= 2;

        if (isSameReg && isAdj && !tile.owner && p.role === '掌门') {
          territoryActionHtml = `<button class="btn btn-primary btn-sm" onclick="GameUI.onClaimTile('${rId}', ${idx})">插旗占领 (${baseClaim}底蕴)</button>`;
        } else if (isSameReg && !isAdj && !tile.owner && p.role === '掌门' && tile.type === 'vein') {
          const expChk = GameEngine.canPlayerExpeditionClaim(rId, idx);
          territoryActionHtml = `<button class="btn btn-primary btn-sm" onclick="GameUI.onExpeditionClaim('${rId}', ${idx})" ${!expChk.ok || !p.alive ? 'disabled' : ''} title="${expChk.ok ? `远征插旗占领此灵脉` : expChk.reason}">远征插旗 (${baseClaim * 2}底蕴)</button>`;
        } else if (tile.owner && tile.owner !== pSect.id && (p.role === '掌门' || p.role === '长老' || p.role === '太上长老')) {
          const costBD = GameEngine.getExpeditionCostBreakdown(pSect.id, rId, 'attack');
          const isCrossRegion = costBD.isCrossRegion;
          const crossArrCost = costBD.crossTpCost;
          const warCost = costBD.warCost;
          const lackTreasury = pSect.treasury < warCost;
          const alreadyAttacking = activeSectExps.some(e => e.regionId === rId && e.targetTile === idx && e.mission === 'attack');
          const warDisabled = !p.alive || lackTreasury || atMaxExps || alreadyAttacking;
          const warReasons = [];
          if (!p.alive) warReasons.push('主角已逝');
          if (lackTreasury) warReasons.push(`宗门底蕴不足（需 ${GameUtils.formatNumber(warCost)}${crossArrCost > 0 ? `，含${GameUtils.formatNumber(crossArrCost)}跨洲传送费与双倍军费` : ''}，当前 ${GameUtils.formatNumber(pSect.treasury)}）`);
          if (atMaxExps) warReasons.push('在外军团已达上限（2支）');
          if (alreadyAttacking) warReasons.push('已有军团正在前往攻打此地');
          const warTitle = warReasons.length > 0 ? warReasons.join('；') : `派军团${isCrossRegion ? '跨洲' : '跨格'}出征（消耗 ${GameUtils.formatNumber(warCost)} 底蕴）`;
          const warNote = lackTreasury ? '·底蕴不足' : (atMaxExps ? '·军团已满(2/2)' : (alreadyAttacking ? '·已出征' : ''));
          const btnText = isCrossRegion ? '跨洲点将远征' : (p.role === '掌门' ? '点将出征' : '请命领兵出征');
          territoryActionHtml = `<button class="btn btn-danger btn-sm" onclick="GameUI.openDispatchExpeditionModal('${rId}', ${idx}, 'attack')" ${warDisabled ? 'disabled' : ''} title="${warTitle}">${btnText} (${GameUtils.formatNumber(warCost)}底蕴${warNote})</button>`;
        }
        if (tile.owner === pSect.id && (p.role === '掌门' || p.role === '长老' || p.role === '太上长老')) {
          const alreadyDefending = activeSectExps.some(e => e.regionId === rId && e.targetTile === idx && e.mission === 'defend');
          const defDisabled = !p.alive || atMaxExps || alreadyDefending;
          const defTitle = atMaxExps ? '在外军团已达上限（2支）' : (alreadyDefending ? '已有协防军团前往此地' : '调派军团前往协防本宗领地');
          const defNote = atMaxExps ? '(军团满)' : (alreadyDefending ? '(已协防)' : '');
          territoryActionHtml += ` <button class="btn btn-jade btn-sm" onclick="GameUI.openDispatchExpeditionModal('${rId}', ${idx}, 'defend')" ${defDisabled ? 'disabled' : ''} title="${defTitle}">调兵协防${defNote}</button> <button class="btn btn-sm btn-primary" onclick="GameUI.openGarrisonTransferModal('${rId}', ${idx})" ${!p.alive ? 'disabled' : ''}>调度驻军</button>`;
        }
      }
    }
    const expsOnTile = GameEngine.getExpeditionsAt(rId, idx);
    const legionsBannerHtml = expsOnTile.length > 0 ? `
      <div class="soft-box soft-box-danger" style="margin-bottom:9px;">
        <strong style="color:var(--crimson-text); font-size:0.9231rem;">军团动态 (${expsOnTile.length} 支)</strong>
        ${expsOnTile.map(exp => {
          const eSect = GameEngine.getSect(exp.sectId);
          const tTile = GameEngine.getTile(exp.regionId, exp.targetTile);
          const ldLink = exp.leaderId ? fn.renderEntityIdLink(exp.leaderId) : (exp.hasPlayer ? fn.renderPlayerLink() : '偏将');
          const pow = GameEngine.getExpeditionPower(exp);
          const modeLabel = exp.mission === 'defend' ? '协防' : (exp.mission === 'retreat' ? '撤军中' : (exp.mission === 'transfer' ? '移防中' : '远征'));
          const siegeTag = exp.siege ? ` <span class="tag tag-danger">围城破阵 余${exp.siege.yearsLeft}/${exp.siege.totalYears}年</span>` : '';
          const canRecall = Boolean(p.alive && p.sectId === exp.sectId && (p.role === '掌门' || p.role === '长老' || p.role === '太上长老') && exp.mission !== 'retreat');
          return `<div class="muted-note" style="margin-top:3px;">• ${eSect ? fn.renderSectLink(eSect) : '宗门'}【${modeLabel}】· 统帅 ${ldLink}（共 ${exp.memberIds.length + (exp.leaderId ? 1 : 0) + (exp.hasPlayer ? 1 : 0)} 人 · 战力 ${GameUtils.formatNumber(pow)}）→ ${tTile ? fn.renderLocationLink(exp.regionId, exp.targetTile, tTile.name) : ''}${siegeTag}${canRecall ? ` <button class="btn btn-sm btn-warn" style="padding:1px 6px; font-size:0.8077rem; margin-left:4px;" onclick="GameUI.onRecallExpedition('${exp.id}')">下令撤军</button>` : ''}</div>`;
        }).join('')}
      </div>
    ` : '';
    const activeHereMissions = (p.activeMissions || []).filter(m => m.status === '进行中' && m.targetRegionId === rId && m.targetTileIndex === idx);
    const turnInReadyMissions = (p.sectId && tile.type === 'sect' && tile.sectId === p.sectId)
      ? (p.activeMissions || []).filter(m => m.status === '待交割')
      : [];
    const taskActionHtml = [
      ...activeHereMissions.map(m => `<button class="btn btn-jade btn-sm" onclick="GameUI.onExecuteSectMission('${m.id}')" ${!isHere || !p.alive ? 'disabled' : ''}>${isHere ? `执行：${GameUtils.escapeHtml(m.title)}` : '需抵此地执行委托'}</button>`),
      ...turnInReadyMissions.map(m => `<button class="btn btn-primary btn-sm" onclick="GameUI.onTurnInSectMission('${m.id}')" ${!isHere || !p.alive ? 'disabled' : ''}>${isHere ? `交割：${GameUtils.escapeHtml(m.title)}` : '回山门交割领赏'}</button>`)
    ].join(' ');

    if (ui.rightTab === 'tile') ui.rightTab = 'npcs';
    const targetSect = tile.type === 'sect'
      ? GameEngine.getSect(tile.sectId)
      : (p.sectId ? GameEngine.getSect(p.sectId) : null);
    const canOpenSectTab = Boolean(targetSect && targetSect.alive);
    if (ui.rightTab === 'sect' && !canOpenSectTab) ui.rightTab = 'facility';
    const localNpcs = [...GameEngine.getNpcsAtLocation(rId, idx)];

    const warHistoryTotal = (s.recentWarReports || []).length + (s.recentBattleLogs || []).length;
    const rightTabsHtml = `
      <div class="tile-command-bar">
        <span class="tile-cmd-loc" title="${GameUtils.escapeHtml(tile.name)}">${GameUtils.escapeHtml(tile.name)}</span>
        ${moveBtnHtml}${territoryActionHtml ? ` ${territoryActionHtml}` : ''}${taskActionHtml ? ` ${taskActionHtml}` : ''}
      </div>
      <div class="sub-tab-bar" style="flex-wrap:wrap;">
        <button class="sub-tab-btn ${ui.rightTab === 'facility' ? 'active' : ''}" onclick="GameUI.switchRightTab('facility')">地界设施/交互</button>
        <button class="sub-tab-btn ${ui.rightTab === 'npcs' ? 'active' : ''}" onclick="GameUI.switchRightTab('npcs')">在场修士 (${localNpcs.length}人)</button>
        <button class="sub-tab-btn ${ui.rightTab === 'sect' ? 'active' : ''}" onclick="GameUI.switchRightTab('sect')" ${!canOpenSectTab ? 'disabled title="当前地块非宗门山门，且你尚未入宗"' : ''}>宗门内政</button>
        <button class="sub-tab-btn" onclick="GameUI.openWarHistoryModal('wars')" title="查看宗门往期军报与个人斗法战绩">战史 (${warHistoryTotal})</button>
      </div>
    `;

    const wrapFade = (inner) => `<div class="${animateTab ? 'anim-fade-in' : ''}">${inner}</div>`;
    const restoreScroll = () => { if (!animateTab && rightBodyEl) rightBodyEl.scrollTop = prevScroll; fn.applyPendingEventWriteLock(); };

    if (ui.rightTab === 'npcs') {
      const ownerSect = tile.owner ? GameEngine.getSect(tile.owner) : null;
      const ownerColor = ownerSect ? fn.getReadableColor(ownerSect.color) : '';
      const viewRCfg = GameEngine.getRegionConfig(rId);
      const multRef = ownerSect ? (ownerSect.tier === 3 ? 30 : (ownerSect.tier === 2 ? 6 : 1)) : 1;
      const regMultRef = viewRCfg ? (viewRCfg.regionTier === 3 ? 30 : (viewRCfg.regionTier === 2 ? 6 : 1)) : 1;
      const effMultRef = Math.min(multRef, regMultRef);
      const declineScale = viewRCfg && viewRCfg.inDecline ? 0.5 : 1;
      const estVein = Math.round(240 * (tile.veinMult || 1.0) * effMultRef * declineScale);
      const estWild = Math.round(90 * effMultRef * declineScale);

      let typeExtraBadge = '';
      let tileExtraBtn = '';
      let yieldTipBar = '';
      if (tile.type === 'sect' && ownerSect) {
        typeExtraBadge = `<span class="tag tag-gold" style="margin-left:5px;">${ownerSect.tierName} · ${ownerSect.styleLabel}</span>`;
        tileExtraBtn = `<button class="btn btn-sm btn-primary" onclick="GameUI.switchRightTab('sect')">查看宗门内政</button>`;
      } else if (tile.type === 'secret') {
        const trPool = (viewRCfg && viewRCfg.secretTreasures) || { xianItems: 0, xisuiPills: 0 };
        const trTotal = (trPool.xianItems || 0) + (trPool.xisuiPills || 0);
        typeExtraBadge = `<span class="tag tag-gold" style="margin-left:5px;">分层公共秘境</span>${trTotal > 0 ? `<span class="tag tag-gold" style="margin-left:4px;">异宝×${trTotal}</span>` : ''}${(p.secretFatigue || 0) > 0 ? `<span class="tag ${p.secretFatigue >= 2 ? 'tag-danger' : 'tag-warn'}" style="margin-left:4px;">煞气 ${p.secretFatigue} 层</span>` : ''}`;
        tileExtraBtn = `<button class="btn btn-sm btn-primary" onclick="GameUI.onEnterSecretRealm()" ${!p.alive || !isHere ? 'disabled' : ''}>进入秘境</button>`;
      } else if (tile.type === 'market' || tile.type === 'tianji' || tile.type === 'teleport') {
        const facLabel = tile.type === 'market' ? '坊市与珍宝阁' : (tile.type === 'tianji' ? '血榜与天机库' : '跨洲传送');
        tileExtraBtn = `<button class="btn btn-sm btn-primary" onclick="GameUI.switchRightTab('facility')">${facLabel}</button>`;
      } else if (tile.type === 'vein' || tile.type === 'wild') {
        typeExtraBadge = `${tile.type === 'vein' ? `<span class="tag tag-gold" style="margin-left:5px;">${tile.veinGradeLabel || '中品灵脉'} (×${tile.veinMult || 1.0})</span>` : ''}${ownerSect ? `<span class="tag" style="border-color:${ownerColor}; color:${ownerColor}; margin-left:6px;">${fn.renderSectLink(ownerSect)}领土</span>` : '<span class="tag" style="margin-left:6px;">无主之地</span>'}`;
        const veinUpInfo = (p.role === '掌门' && p.sectId && tile.owner === p.sectId) ? GameEngine.getTileVeinUpgradeInfo(rId, idx) : { canUpgrade: false };
        const veinUpBtn = veinUpInfo.canUpgrade
          ? `<button class="btn btn-jade btn-sm" onclick="GameUI.onUpgradeTileVein('${rId}', ${idx})" ${!p.alive ? 'disabled' : ''}>地脉升品→${veinUpInfo.toLabel} (${GameUtils.formatNumber(veinUpInfo.cost)}底蕴)</button>`
          : '';
        tileExtraBtn = `${veinUpBtn}<button class="btn btn-primary btn-sm" onclick="GameUI.onExploreWilderness('${rId}', ${idx})" ${!p.alive || !isHere || p.exploredThisYear ? 'disabled' : ''}>${!isHere ? '需先前往此地' : (p.exploredThisYear ? '今年已探索' : '荒野游历探索')}</button>`;
        yieldTipBar = `<div class="territory-bonus-bar">${tile.type === 'vein'
          ? `【${tile.veinGradeLabel || '中品灵脉'} · ×${tile.veinMult || 1.0}】占领收益：宗门底蕴 +${estVein}/年（外围按宗门/大洲阶位较低者倍率；衰微期减半） · 全宗修炼 +4% · 年俸 +10% · 每2格+1编制`
          : `占领收益：宗门底蕴 +${estWild}/年（外围按宗门/大洲阶位较低者倍率；衰微期减半） · 每占领2块非山门领地，核心编制上限 +1`}</div>`;
      }

      // 按势力分组：0 本宗、1 地主宗门、2 其他在场宗门、3 散修、4 旧宗遗修
      const rolePrio = { '太上老祖': 0, '掌门': 1, '太上长老': 2, '长老': 3, '核心客卿': 4, '弟子': 5, '散修': 6 };
      const groupMap = {};
      const ensureGroup = (key, label, priority, color) => {
        if (!groupMap[key]) groupMap[key] = { key, label, priority, color: color || 'var(--text-primary)', npcs: [], hasPlayer: false };
        return groupMap[key];
      };

      const pSectObj = p.sectId ? GameEngine.getSect(p.sectId) : null;
      if (isHere) {
        if (pSectObj && pSectObj.alive) {
          ensureGroup('player_sect', `${pSectObj.name}（本宗）`, 0, fn.getReadableColor(pSectObj.color)).hasPlayer = true;
        } else {
          ensureGroup('rogue', '散修同道', 3, 'var(--cyan-text)').hasPlayer = true;
        }
      }

      for (const n of localNpcs) {
        if (p.sectId && n.sectId === p.sectId && pSectObj && pSectObj.alive) {
          ensureGroup('player_sect', `${pSectObj.name}（本宗）`, 0, fn.getReadableColor(pSectObj.color)).npcs.push(n);
        } else if (ownerSect && n.sectId === ownerSect.id) {
          ensureGroup('owner_sect', `${ownerSect.name}（地主）`, 1, ownerColor).npcs.push(n);
        } else if (n.sectId) {
          const ns = GameEngine.getSect(n.sectId);
          ensureGroup(`sect:${n.sectId}`, ns ? ns.name : '客宗修士', 2, ns ? fn.getReadableColor(ns.color) : 'var(--gold-bright)').npcs.push(n);
        } else if (n.formerSectTitle) {
          ensureGroup('former', '旧宗遗修', 4, 'var(--amber-text)').npcs.push(n);
        } else {
          ensureGroup('rogue', '散修同道', 3, 'var(--cyan-text)').npcs.push(n);
        }
      }

      const groups = Object.values(groupMap).sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority;
        return b.npcs.length - a.npcs.length;
      });
      for (const g of groups) {
        g.npcs.sort((a, b) => {
          if (!a.sectId && !b.sectId) {
            const aWant = (a.bounty || 0) >= 80 ? 1 : 0;
            const bWant = (b.bounty || 0) >= 80 ? 1 : 0;
            if (aWant !== bWant) return bWant - aWant;
          }
          const ra = rolePrio[a.role] !== undefined ? rolePrio[a.role] : 9;
          const rb = rolePrio[b.role] !== undefined ? rolePrio[b.role] : 9;
          if (ra !== rb) return ra - rb;
          return GameEngine.calcCombatPower(b) - GameEngine.calcCombatPower(a);
        });
      }

      const validFilter = groups.some(g => g.key === ui.tileFactionFilter) ? ui.tileFactionFilter : 'all';
      const filterBarHtml = groups.length > 1 ? `
        <div class="faction-filter-bar">
          <button class="faction-filter-btn ${validFilter === 'all' ? 'active' : ''}" onclick="GameUI.setTileFactionFilter('all')">全部 (${localNpcs.length})</button>
          ${groups.map(g => `<button class="faction-filter-btn ${validFilter === g.key ? 'active' : ''}" onclick="GameUI.setTileFactionFilter('${g.key}')" style="${validFilter === g.key ? '' : `border-color:${g.color};`}">${GameUtils.escapeHtml(g.label)} (${g.npcs.length + (g.hasPlayer ? 1 : 0)})</button>`).join('')}
        </div>
      ` : '';

      const playerTopCardHtml = isHere ? `
        <div class="npc-card is-focused" style="border-color:var(--jade-border); background:var(--jade-bg); cursor:pointer;" onclick="GameUI.openPlayerBioModal()">
          <div class="npc-card-top">
            <span class="npc-card-name" style="color:var(--jade-text);">${GameUtils.escapeHtml(p.name)}${fn.renderGenderBadge(p)} <span class="tag tag-jade" style="font-size:0.7692rem; padding:0 4px;">主角 · 本尊</span></span>
            <span class="role-badge role-leader">${GameUtils.escapeHtml(p.role || '散修')}</span>
          </div>
          <div class="npc-card-info"><span>${GameUtils.formatRealm(p.realmIndex, p.subStage)}</span><span>战力：${GameUtils.formatNumber(GameEngine.calcCombatPower(p))}</span></div>
        </div>
      ` : '';

      const visibleGroups = groups.filter(g => validFilter === 'all' || g.key === validFilter);
      const groupedListHtml = visibleGroups.length === 0
        ? '<div class="muted-note">此地此刻暂无其他在世修士停留。</div>'
        : visibleGroups.map(g => {
            const isDefaultOpen = validFilter !== 'all' || localNpcs.length <= 12 || g.priority <= 1;
            const isCollapsed = ui.collapsedFactionGroups[g.key] !== undefined ? ui.collapsedFactionGroups[g.key] : !isDefaultOpen;
            const isExpandedAll = Boolean(ui.expandedFactionGroups[g.key]) || validFilter !== 'all';
            const shownList = isExpandedAll ? g.npcs : g.npcs.slice(0, 8);
            const hiddenCnt = g.npcs.length - shownList.length;
            const headCount = g.npcs.length + (g.hasPlayer ? 1 : 0);
            return `
              <div class="faction-group">
                <div class="faction-group-head" onclick="GameUI.toggleFactionGroup('${g.key}', ${isCollapsed ? 'false' : 'true'})">
                  <span style="color:${g.color};">${isCollapsed ? '▶' : '▼'} ${GameUtils.escapeHtml(g.label)}</span>
                  <span class="tag" style="font-size:0.8077rem;">${headCount} 人</span>
                </div>
                ${isCollapsed ? '' : `
                  <div class="faction-group-body">
                    <div class="npc-list">
                      ${g.hasPlayer ? playerTopCardHtml : ''}
                      ${shownList.map(r => renderNpcCardHtml(r, false)).join('')}
                    </div>
                    ${g.npcs.length > 8 && validFilter === 'all' ? `
                      <div style="text-align:center; margin-top:6px;">
                        <button class="btn btn-sm" onclick="GameUI.toggleExpandFactionGroup('${g.key}')">${isExpandedAll ? '收起部分修士' : `展开其余 ${hiddenCnt} 人（共 ${g.npcs.length} 人）`}</button>
                      </div>
                    ` : ''}
                  </div>
                `}
              </div>
            `;
          }).join('');

      panel.innerHTML = rightTabsHtml + wrapFade(`
        <div class="detail-header">
          <div>
            <div class="detail-title" ${ownerSect ? `style="color:${ownerColor}"` : ''}>${tile.name}${typeExtraBadge}</div>
            <div class="detail-desc">${tile.desc}</div>
          </div>
          ${tileExtraBtn ? `<div style="display:flex; gap:5px; flex-wrap:wrap; justify-content:flex-end;">${tileExtraBtn}</div>` : ''}
        </div>
        ${legionsBannerHtml}
        ${yieldTipBar}
        <div class="detail-meta-bar">
          <span>位置：${fn.renderLocationLink(rId, idx, `${viewRCfg ? viewRCfg.name : ''} · ${tile.name}`)}</span>
          <span>当前物理在场修士：<strong>${localNpcs.length} 人</strong>${isHere ? ' <span style="color:var(--jade-text);">(含主角你)</span>' : ''}</span>
        </div>
        ${filterBarHtml}
        ${groupedListHtml}
      `);
      restoreScroll();
      return;
    }

    if (ui.rightTab === 'sect' && canOpenSectTab) {
      const sect = targetSect;
      const sectColor = fn.getReadableColor(sect.color);
      const members = GameEngine.getSectMembers(sect.id, true);
      const cap = GameEngine.getSectCapacity(sect.id);
      const macro = GameEngine.getSectMacroVisibility(sect);
      const terr = GameEngine.getSectTerritoryBonuses(sect.id);

      const entryCheck = GameEngine.getSectEntryCheck(sect.id);
      const canJoin = entryCheck.ok;
      const joinHint = p.sectId === sect.id
        ? '你已在本宗修行'
        : (entryCheck.reasons.length > 0
          ? entryCheck.reasons.join('；')
          : (entryCheck.tribute > 0 ? `需缴纳入门供奉 ${entryCheck.tribute} 灵石` : '符合入宗条件'));
      const econ = GameEngine.getSectEconomyBreakdown(sect.id);
      const tierMult = terr.tierMult || 1;
      const saintLinkHtml = sect.saintChildId ? fn.renderEntityIdLink(sect.saintChildId) : null;
      const annEnemy = sect.annihilationWarWith ? GameEngine.getSect(sect.annihilationWarWith) : null;
      const canChallengeSaint = p.sectId === sect.id && p.role === '弟子' && sect.saintChildId && sect.saintChildId !== 'player';

      const sameRegionSects = s.sects.filter(x => x.alive && x.id !== sect.id && x.regionId === sect.regionId);
      const dipSummary = sameRegionSects.map(x => `${fn.renderSectLink(x)}:${GameEngine.getSectRelation(sect.id, x.id)}`).join(' · ');
      const sectTasks = p.sectId === sect.id ? GameEngine.refreshSectTasks(false) : [];
      const isPersonalSuzerain = sect.suzerainId === 'player';
      const suzerainSect = (sect.suzerainId && !isPersonalSuzerain) ? GameEngine.getSect(sect.suzerainId) : null;
      const vassalSects = s.sects.filter(x => x.alive && x.suzerainId === sect.id);
      const sectHomeTile = GameEngine.getTile(sect.regionId, sect.homeTileIndex);
      const sectArrMult = GameEngine.getTileArrayMultiplier ? GameEngine.getTileArrayMultiplier(sectHomeTile, sect) : (1.15 + (sect.arrayLevel || 1) * 0.06);
      const sectWarReps = (s.recentWarReports || []).map((rep, idx) => ({ rep, idx }))
        .filter(({ rep }) => rep && (rep.atkSectId === sect.id || rep.defSectId === sect.id));

      let foreignDiplomaticHtml = '';
      if (p.sectId && p.sectId !== sect.id) {
        const pSect = GameEngine.getSect(p.sectId);
        if (pSect && pSect.alive) {
          const relWithSect = GameEngine.getSectRelation(pSect.id, sect.id);
          const isRelVassal = GameEngine.isVassalOrSuzerain(pSect.id, sect.id);
          if (GameEngine.haveSharedTerritoryRegion(pSect.id, sect.id)) {
            const accExp = GameEngine.getMilitaryAccessExpiry(pSect.id, sect.id);
            if (!isRelVassal && relWithSect !== '同盟' && relWithSect !== '血仇') {
              foreignDiplomaticHtml += accExp >= s.year
                ? `<span class="tag tag-jade">通行有效(至${accExp}年)</span>`
                : `<button class="btn btn-sm" onclick="GameUI.onBuyMilitaryAccess('${sect.id}')" ${!p.alive ? 'disabled' : ''}>购5年通行权</button>`;
            }
          }
          if (p.role === '掌门') {
            if (sect.suzerainId === pSect.id) {
              const levyReady = s.year - (sect.lastLevyYear || -100) >= 20;
              foreignDiplomaticHtml += `<button class="btn btn-sm btn-primary" onclick="GameUI.onLevyVassalGenius('${sect.id}')" ${!p.alive || !levyReady ? 'disabled' : ''} title="${levyReady ? '自藩属宗门征调 1 名天资弟子入本宗' : `冷却中（余 ${20 - (s.year - (sect.lastLevyYear || -100))} 年）`}">征调天骄${levyReady ? '' : '(冷却)'}</button>`;
            } else if (!isRelVassal) {
              if (relWithSect === '血仇') {
                foreignDiplomaticHtml += `<button class="btn btn-sm btn-jade" onclick="GameUI.onProposePeace('${sect.id}')" ${!p.alive ? 'disabled' : ''}>遣使求和</button>`;
              } else if (relWithSect === '同盟') {
                foreignDiplomaticHtml += `<button class="btn btn-sm btn-danger" onclick="GameUI.onBreakAlliance('${sect.id}')" ${!p.alive ? 'disabled' : ''}>解除同盟</button>`;
              } else {
                foreignDiplomaticHtml += `<button class="btn btn-sm btn-jade" onclick="GameUI.onProposeAlliance('${sect.id}')" ${!p.alive ? 'disabled' : ''}>缔结同盟</button>`;
              }
              foreignDiplomaticHtml += `<button class="btn btn-sm btn-primary" onclick="GameUI.onDemandVassal('${sect.id}')" ${!p.alive || sect.suzerainId || pSect.suzerainId ? 'disabled' : ''}>遣使招降</button>`;
              foreignDiplomaticHtml += `<button class="btn btn-sm" onclick="GameUI.onOfferVassal('${sect.id}')" ${!p.alive || pSect.suzerainId || sect.tier < pSect.tier ? 'disabled' : ''}>纳贡臣服</button>`;
            }
          }
        }
      }

      const activeSectSub = ui.sectSubTab || 'overview';
      const sectSubTabsHtml = `
        <div class="sub-tab-bar sect-sub-tabs" style="margin-bottom:8px; flex-wrap:wrap; gap:10px;">
          <button class="sub-tab-btn ${activeSectSub === 'overview' ? 'active' : ''}" onclick="GameUI.setSectSubTab('overview')">堂口基建</button>
          <button class="sub-tab-btn ${activeSectSub === 'tasks_vault' ? 'active' : ''}" onclick="GameUI.setSectSubTab('tasks_vault')">任务宝库</button>
          <button class="sub-tab-btn ${activeSectSub === 'members' ? 'active' : ''}" onclick="GameUI.setSectSubTab('members')">门人名录 (${members.length}人)</button>
          <button class="sub-tab-btn ${activeSectSub === 'war_garrison' ? 'active' : ''}" onclick="GameUI.setSectSubTab('war_garrison')">驻军军报 (${sectWarReps.length}份)</button>
        </div>
      `;

      const isPlayerMember = p.sectId === sect.id;
      const hallB = GameEngine.getSectHallBonuses(sect);
      const isLeader = isPlayerMember && p.role === '掌门';
      const isElder = isPlayerMember && (p.role === '长老' || p.role === '太上长老');
      const atSectHome = p.regionId === sect.regionId && p.tileIndex === sect.homeTileIndex;
      const hasDashengMem = members.some(m => m.realmIndex >= 7);
      const promoText = sect.tier === 1
        ? `晋升【二流大宗】需：领土≥3（当前 ${terr.totalTiles}） · 底蕴≥15,000（实扣） · 门内有化神期修士`
        : (sect.tier === 2 ? `晋升【顶级圣地】需：领土≥5（当前 ${terr.totalTiles}） · 底蕴≥${hasDashengMem ? '60,000（大乘降槛实扣）' : '150,000（大乘坐镇可降为60,000）'} · 合体期或≥2名炼虚期` : '已居九州之巅（顶级圣地）');
      const arrRepairCost = sect.arrayShattered ? GameEngine.getArrayRepairCost(sect) : 0;
      const arrUpCost = (sect.arrayLevel || 1) < 10 ? GameEngine.getArrayUpgradeCost(sect) : 0;
      const curSectLeader = (isPlayerMember && !isLeader) ? members.find(m => m.role === '掌门' && !m.isSecludedAncestor && !m.isPlayer) : null;
      const playerOutpowersLeader = Boolean(curSectLeader && GameEngine.calcCombatPower(p) > GameEngine.calcCombatPower(curSectLeader));
      const leaderIsClose = Boolean(curSectLeader && (p.relations.masterId === curSectLeader.id || GameEngine.isSpouseOf(p, curSectLeader) || (p.relations.apprenticeIds || []).includes(curSectLeader.id) || GameEngine.getNpcBond(curSectLeader.id) >= 50 || (curSectLeader.morality >= 0 && p.morality >= 0)));
      const leaderIsKinOrMaster = Boolean(curSectLeader && (p.relations.masterId === curSectLeader.id || GameEngine.isSpouseOf(p, curSectLeader) || (p.relations.apprenticeIds || []).includes(curSectLeader.id)));

      let subBodyHtml = '';
      if (activeSectSub === 'overview') {
        subBodyHtml = `
          ${isPlayerMember ? `
            <div class="soft-box soft-box-gold" style="margin-bottom:8px;">
              ${playerOutpowersLeader ? `
                <div class="soft-box soft-box-gold" style="margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                  <span style="font-size:0.92rem; color:var(--gold-bright);">你的战力已超越现任掌门「${fn.renderNpcInlineLink(curSectLeader)}」，可自主抉择掌门之位（或安心居于${p.role}）：</span>
                  <div style="display:flex; gap:5px; flex-wrap:wrap;">
                    ${leaderIsClose ? `<button class="btn btn-sm btn-primary" onclick="GameUI.onTakeSectLeadership('peaceful')" ${!p.alive ? 'disabled' : ''}>敬请掌门退居太上长老</button>` : ''}
                    ${!leaderIsKinOrMaster ? `<button class="btn btn-sm btn-danger" onclick="GameUI.onTakeSectLeadership('coup')" ${!p.alive ? 'disabled' : ''}>逼宫夺权</button>` : ''}
                  </div>
                </div>
              ` : ''}
              <div class="soft-box soft-box-cyan" style="margin-bottom:8px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                  <div>
                    <strong style="color:var(--cyan-text); font-size:0.92rem;">护山大阵 Lv.${sect.arrayLevel || 1}/10 · 宗门升阶与权柄</strong>
                    <div class="muted-note" style="margin-top:2px;">护阵战力 ×${sectArrMult.toFixed(2)}${sect.arrayShattered ? ' (已破碎)' : ''} · 全宗修速 +${((sect.arrayLevel || 1) - 1) * 2}% ｜ ${promoText}</div>
                  </div>
                  ${isLeader ? `<div style="display:flex; gap:5px; flex-wrap:wrap;">
                    ${sect.arrayShattered ? `<button class="btn btn-sm btn-danger" onclick="GameUI.onUpgradeSectArray('${sect.id}', true)" ${!p.alive ? 'disabled' : ''}>修复大阵 (${GameUtils.formatNumber(arrRepairCost)}底蕴)</button>` : ''}
                    ${(sect.arrayLevel || 1) < 10 ? `<button class="btn btn-sm btn-primary" onclick="GameUI.onUpgradeSectArray('${sect.id}', false)" ${!p.alive ? 'disabled' : ''}>升级大阵 Lv.${(sect.arrayLevel || 1) + 1} (${GameUtils.formatNumber(arrUpCost)}底蕴)</button>` : '<span class="tag tag-gold">大阵已臻极境</span>'}
                    <button class="btn btn-sm btn-jade" onclick="GameUI.onInjectSectStones()" ${!p.alive || p.spiritStones <= 0 ? 'disabled' : ''}>私库注资国库</button>
                    <button class="btn btn-sm" onclick="GameUI.openAbdicateModal()" ${!p.alive ? 'disabled' : ''}>体面禅让退居太上</button>
                  </div>` : ''}
                </div>
              </div>
              ${suzerainSect && suzerainSect.alive ? `
                <div class="soft-box soft-box-amber" style="margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                  <span style="font-size:0.88rem; color:var(--amber-text);">本宗现为【${fn.renderSectLink(suzerainSect)}】藩属，每年须上缴 25% 净盈余供奉，并与宗主自动维持同盟与协防。</span>
                  ${isLeader ? `<button class="btn btn-sm btn-danger" onclick="GameUI.onDeclareIndependence()" ${!p.alive ? 'disabled' : ''}>宣布独立反叛</button>` : ''}
                </div>
              ` : ''}
              ${isLeader ? `
                <div class="soft-box soft-box-cyan" style="margin-bottom:8px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                    <strong style="color:var(--cyan-text); font-size:0.92rem;">招新入门标准设置</strong>
                    <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
                      <select id="sect-policy-realm" class="select-field" style="font-size:0.88rem; padding:2px 6px;">
                        ${[0, 1, 2, 3, 4, 5].map(ri => `<option value="${ri}" ${((sect.recruitPolicy && sect.recruitPolicy.minRealm) || 0) === ri ? 'selected' : ''}>最低境界：${GameConfig.REALMS[ri].name}</option>`).join('')}
                      </select>
                      <select id="sect-policy-root" class="select-field" style="font-size:0.88rem; padding:2px 6px;">
                        ${[{ k: 'wei', n: '伪灵根以上' }, { k: 'zhen', n: '真灵根以上' }, { k: 'yi', n: '异灵根以上' }, { k: 'tian', n: '天灵根专属' }].map(rt => `<option value="${rt.k}" ${((sect.recruitPolicy && sect.recruitPolicy.minRootTier) || 'wei') === rt.k ? 'selected' : ''}>最低灵根：${rt.n}</option>`).join('')}
                      </select>
                      <button class="btn btn-sm btn-primary" onclick="GameUI.onUpdateRecruitPolicy('${sect.id}')" ${!p.alive ? 'disabled' : ''}>保存门槛</button>
                    </div>
                  </div>
                </div>
              ` : ''}
              <div>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; flex-wrap:wrap; gap:4px;">
                  <strong style="color:var(--cyan-text); font-size:0.95rem;">宗门堂口经营</strong>
                  <span class="muted-note">巡查降叛-${Math.round(hallB.xunchaReduce * 100)}% · 产+${Math.round(hallB.zhubaoYieldBonus * 100)}% · 外务+${Math.round(hallB.waiwuTaskBonus * 100)}% · 演武+${Math.round(hallB.yanwuCultBonus * 100)}%修</span>
                </div>
                <div style="display:flex; flex-direction:column; gap:5px;">
                  ${GameConfig.HALL_DEFS.map(def => {
                    const hData = sect.halls[def.key];
                    const upCost = GameEngine.getHallUpgradeCost(sect, hData.level);
                    return `
                      <div class="hall-row">
                        <div style="flex:1;">
                          <strong>${def.name}</strong> <span class="tag tag-gold">Lv.${hData.level}/5</span> · 投入 <b>${hData.ratio}%</b>
                          <div class="muted-note">${def.desc}</div>
                        </div>
                        <div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">
                          ${isLeader ? `
                            <button class="btn btn-sm" style="padding:1px 6px;" onclick="GameUI.onAdjustHallRatio('${sect.id}', '${def.key}', -5)" ${hData.ratio < 5 ? 'disabled' : ''}>-5%</button>
                            <button class="btn btn-sm" style="padding:1px 6px;" onclick="GameUI.onAdjustHallRatio('${sect.id}', '${def.key}', 5)" ${hData.ratio > 95 ? 'disabled' : ''}>+5%</button>
                            <button class="btn btn-sm btn-primary" style="padding:2px 7px;" onclick="GameUI.onUpgradeHall('${sect.id}', '${def.key}')" ${hData.level >= 5 || sect.treasury < upCost ? 'disabled' : ''}>${hData.level >= 5 ? '满级' : `升阶(${upCost})`}</button>
                          ` : (isElder ? `
                            <button class="btn btn-sm btn-jade" style="padding:2px 7px;" onclick="GameUI.onProposeHall('${sect.id}', '${def.key}')">提议倾斜/升阶</button>
                          ` : '')}
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          ` : (macro.exact ? `
            <div class="soft-box soft-box-cyan" style="margin-bottom:8px; font-size:0.88rem;">
              <strong>该宗堂口情报</strong>：${GameConfig.HALL_DEFS.map(d => `${d.name} Lv.${(sect.halls && sect.halls[d.key] ? sect.halls[d.key].level : 1)}(${(sect.halls && sect.halls[d.key] ? sect.halls[d.key].ratio : 25)}%)`).join(' · ')}
            </div>
          ` : '<div class="soft-box" style="margin-bottom:8px;"><span class="muted-note">尚未加入该宗门且未购天机宏观情报，暂无法查探其内政堂口详情。</span></div>')}
          ${dipSummary ? `<div class="muted-note" style="margin-top:4px;">同洲外交：${dipSummary}</div>` : ''}
        `;
      } else if (activeSectSub === 'tasks_vault') {
        if (!isPlayerMember) {
          subBodyHtml = `<div class="soft-box" style="padding:14px; text-align:center;"><span class="muted-note">需拜入【${GameUtils.escapeHtml(sect.name)}】门下后，方可接取宗门委托、兑换宝库珍宝及贡献兑现灵石。</span></div>`;
        } else {
          const vault = GameEngine.ensureSectVault(sect);
          const pillCap = GameEngine.getSectVaultPillCap(sect);
          const pillKeys = ['pojing_low', 'pojing_mid', 'pojing_high', 'pojing_supreme', 'wenmai', 'xisui'];
          const pillBtns = pillKeys.map(pk => {
            const cnt = vault.pills[pk] || 0;
            const cost = GameEngine.getSectExchangeCost(sect, 'pill', pk);
            const pName = GameConfig.PILLS[pk].name;
            const canBuy = p.alive && cnt > 0 && (p.sectContribution || 0) >= cost;
            return `<button class="btn btn-sm ${pk === 'xisui' ? 'btn-jade' : 'btn-primary'}" onclick="GameUI.onExchangeContribution('pill', '${pk}')" ${!canBuy ? 'disabled' : ''} title="${cnt <= 0 ? '宝库缺货，待贮宝堂采购或掌门补货' : `消耗 ${cost} 贡献兑换`}">${pName}(${cnt}/${pillCap}) · ${cnt > 0 ? `${cost}贡献` : '缺货'}</button>`;
          }).join('');
          const restockKeys = ['pojing_low', 'pojing_mid', 'pojing_high', 'pojing_supreme', 'wenmai'];
          const restockHtml = isLeader ? `
            <div style="margin-top:6px; padding-top:6px; border-top:1px dashed var(--border-subtle);">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px; margin-bottom:4px;">
                <span class="muted-note">掌门补库（每类上限 ${pillCap}；聚灵/疗伤归坊市直购）：</span>
                <button class="btn btn-sm ${sect.autoRestockVault ? 'btn-jade' : ''}" onclick="GameUI.onToggleSectAutoRestock()" ${!p.alive ? 'disabled' : ''}>年度自动采购：${sect.autoRestockVault ? '已开启' : '已关闭'}</button>
              </div>
              <div style="display:flex; gap:4px; flex-wrap:wrap;">
                ${restockKeys.map(rk => `<button class="btn btn-sm" onclick="GameUI.onRestockSectVault('${rk}')" ${!p.alive || (vault.pills[rk] || 0) >= pillCap ? 'disabled' : ''}>补 ${GameConfig.PILLS[rk].name}</button>`).join('')}
              </div>
            </div>
          ` : '';
          const itemRows = vault.items.length === 0
            ? '<div class="muted-note" style="margin-top:5px;">宝库暂无功法/法宝库存，待贮宝堂采购或同门捐献。</div>'
            : `<div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">${vault.items.map((it, ii) => {
                const cost = GameEngine.getSectExchangeCost(sect, 'item', it);
                const elText = it.element ? `·${it.element}系` : '';
                return `
                  <div class="intel-row" style="padding:4px 8px;">
                    <span>[${it.gradeName}${it.kind === 'gongfa' ? '功法' : '法宝'}${elText}] <b>${GameUtils.escapeHtml(it.name)}</b></span>
                    <button class="btn btn-sm btn-primary" onclick="GameUI.onExchangeContribution('item', ${ii})" ${!p.alive || (p.sectContribution || 0) < cost ? 'disabled' : ''}>兑换 (${cost}贡献)</button>
                  </div>
                `;
              }).join('')}</div>`;
          const cashInfo = GameEngine.getContribCashoutInfo();
          const cashoutHtml = `
            <div style="margin-top:6px; padding-top:6px; border-top:1px dashed var(--border-subtle); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
              <div class="muted-note">贡献兑现灵石（1贡献=${cashInfo.rate}灵石 · 本年已兑 ${cashInfo.usedThisYear}/${cashInfo.yearCap} · 安全线 ${GameUtils.formatNumber(cashInfo.safeLine)}）：${cashInfo.canCashout ? `可兑上限 <b style="color:var(--jade-text);">${cashInfo.maxContrib}</b> 贡献` : `<span style="color:var(--crimson-text);">${cashInfo.reason}</span>`}</div>
              <div style="display:flex; gap:5px; align-items:center;">
                <input id="sect-cashout-input" type="number" step="1" min="1" max="${Math.max(1, cashInfo.maxContrib)}" value="${Math.min(10, Math.max(1, cashInfo.maxContrib))}" style="width:72px; padding:2px 6px; background:var(--bg-card); color:var(--text-main); border:1px solid var(--border-subtle); border-radius:4px;" ${!p.alive || !cashInfo.canCashout ? 'disabled' : ''}>
                <button class="btn btn-sm btn-jade" onclick="GameUI.onExchangeContributionToStones()" ${!p.alive || !cashInfo.canCashout ? 'disabled' : ''}>兑现灵石</button>
              </div>
            </div>
          `;
          const dStoneCost = sect.tier === 3 ? 3500 : (sect.tier === 2 ? 1000 : 300);
          const unitP = GameEngine.getSectContribUnitPrice(sect.tier);
          const dContrib = Math.max(5, Math.floor(dStoneCost * 0.70 / unitP));
          const dCount = p.donateStoneCountYear || 0;
          subBodyHtml = `
            <div class="soft-box soft-box-gold" style="margin-bottom:8px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
                <strong style="color:var(--gold-bright);">三段式宗门任务堂</strong>
                <div style="display:flex; gap:5px; align-items:center;">
                  <span class="tag tag-jade">可用贡献度：${p.sectContribution || 0}</span>
                  <span class="tag tag-gold">洗髓残片：${p.suixiShards || 0}/3</span>
                </div>
              </div>
              ${(p.activeMissions || []).length > 0 ? `
                <div class="soft-box soft-box-jade" style="margin-bottom:7px;">
                  <div style="font-weight:600; color:var(--jade-text); margin-bottom:4px;">已接取委托 (${p.activeMissions.length}/3)</div>
                  ${p.activeMissions.map(m => {
                    const tTile = GameEngine.getTile(m.targetRegionId, m.targetTileIndex);
                    const atTarget = p.regionId === m.targetRegionId && p.tileIndex === m.targetTileIndex;
                    const readyTurnIn = m.status === '待交割';
                    return `
                      <div class="intel-row" style="margin-bottom:3px; padding:4px 7px;">
                        <div style="flex:1;">
                          <div style="font-weight:600;">${readyTurnIn ? '<span class="tag tag-gold">待交割</span>' : '<span class="tag tag-jade">进行中</span>'} ${GameUtils.escapeHtml(m.title)}</div>
                          <div class="muted-note">目标：${GameEngine.getRegionConfig(m.targetRegionId).name} · ${tTile.name} ｜ 赏贡献 +${m.rewardContrib}${m.rewardPojing ? ' · 破境丹×1' : ''}${m.rewardSuixiShards ? ' · 洗髓残片×1' : ''}</div>
                        </div>
                        <div style="display:flex; gap:4px;">
                          ${readyTurnIn
                            ? `<button class="btn btn-sm btn-primary" onclick="GameUI.onTurnInSectMission('${m.id}')" ${!atSectHome || !p.alive ? 'disabled' : ''}>${atSectHome ? '交割领赏' : '需回山门'}</button>`
                            : `<button class="btn btn-sm btn-jade" onclick="GameUI.onExecuteSectMission('${m.id}')" ${!atTarget || !p.alive ? 'disabled' : ''}>${atTarget ? '执行任务' : `赴 ${tTile.name}`}</button>`}
                          ${!atTarget && !readyTurnIn ? `<button class="btn btn-sm" onclick="GameUI.jumpToTile('${m.targetRegionId}', ${m.targetTileIndex})">定位</button>` : ''}
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              ` : ''}
              <div style="display:flex; flex-direction:column; gap:5px;">
                ${sectTasks.map(tk => {
                  const tTile = GameEngine.getTile(tk.targetRegionId, tk.targetTileIndex);
                  const alreadyClaimed = tk.claimed || (p.activeMissions || []).some(m => m.id === tk.id);
                  return `
                    <div class="intel-row" style="padding:5px 8px;">
                      <div style="flex:1;">
                        <div style="font-weight:600; color:${tk.isSupremeTier ? 'var(--crimson-text)' : (tk.isOverTier ? 'var(--gold-bright)' : 'var(--text-primary)')}">${GameUtils.escapeHtml(tk.title)} ${alreadyClaimed ? '<span class="muted-note">(已接)</span>' : ''}</div>
                        <div class="muted-note">${tk.desc}（地点：${tTile.name} · 危险约 ${GameUtils.formatNumber(tk.dangerPower || 0)} 战力）· 贡献 +${tk.rewardContrib}${tk.rewardSuixiShards ? ' · 残片×1' : ''}${tk.rewardDaoMarks ? ' · 道韵×1' : ''}</div>
                      </div>
                      <button class="btn btn-sm ${alreadyClaimed ? '' : 'btn-primary'}" onclick="GameUI.onClaimSectMission('${tk.id}')" ${!p.alive || alreadyClaimed || (p.activeMissions || []).length >= 3 ? 'disabled' : ''}>
                        ${alreadyClaimed ? '已接取' : ((p.activeMissions || []).length >= 3 ? '已满(3)' : '接取任务')}
                      </button>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="soft-box soft-box-gold" style="margin-bottom:8px;">
              <div style="font-weight:600; color:var(--gold-bright); margin-bottom:5px;">宗门实体宝库 · 单品库存上限 ${pillCap}（兑现汇率 1贡献=${cashInfo.rate}灵石）</div>
              <div style="display:flex; gap:5px; flex-wrap:wrap;">${pillBtns}${(p.suixiShards || 0) >= 3 ? `<button class="btn btn-sm btn-primary" onclick="GameUI.onCombineSuixiShards()" ${!p.alive ? 'disabled' : ''}>合成洗髓灵液 (${p.suixiShards}/3)</button>` : ''}</div>
              ${cashoutHtml}${restockHtml}${itemRows}
            </div>

            <div class="soft-box soft-box-jade">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                <strong style="color:var(--jade-text);">宗门宝库捐献（今年灵石捐献 ${dCount}/2 次）${!atSectHome ? '<span class="muted-note">（需回本宗山门办理）</span>' : ''}</strong>
                <button class="btn btn-sm btn-jade" onclick="GameUI.onDonateStonesToSect()" ${!p.alive || !atSectHome || dCount >= 2 || p.spiritStones < dStoneCost ? 'disabled' : ''}>捐献 ${dStoneCost} 灵石 (+${dContrib}贡献 · +3好感)</button>
              </div>
              <div style="display:flex; gap:6px; align-items:center; margin-top:5px;">
                <select id="sect-donate-item-select" class="select-field" style="flex:1; padding:3px 7px;" ${(p.bag || []).length === 0 ? 'disabled' : ''}>
                  ${(p.bag || []).length === 0 ? '<option value="-1">储物袋暂无闲置功法/法宝</option>' : p.bag.map((it, bi) => {
                    const gCfg = GameConfig.ITEM_GRADES[it.tier || 0];
                    const iPrice = (gCfg && gCfg.isDynamicPrice) ? GameEngine.getXianItemDynamicPrice() : (it.price || GameEngine.getSellPrice(it));
                    const cGain = Math.max(8, Math.floor(iPrice * 0.65 / unitP));
                    return `<option value="${bi}">[${it.gradeName}${it.kind === 'gongfa' ? '功法' : '法宝'}] ${GameUtils.escapeHtml(it.name)}（+${cGain}贡献）</option>`;
                  }).join('')}
                </select>
                <button class="btn btn-sm btn-primary" onclick="GameUI.onDonateItemToSect()" ${!p.alive || !atSectHome || (p.bag || []).length === 0 ? 'disabled' : ''}>上交闲置装备</button>
              </div>
            </div>
          `;
        }
      } else if (activeSectSub === 'members') {
        const curSort = ui.sectMemberSort || 'role';
        const curFilter = ui.sectMemberFilter || 'all';
        const curQ = ui.sectMemberSearch || '';
        const sortOpts = [
          { k: 'role', l: '职位' },
          { k: 'power', l: '战力' },
          { k: 'realm', l: '境界' },
          { k: 'root', l: '灵根' },
          { k: 'loyalty', l: '忠诚' }
        ];
        const filterOpts = [
          { k: 'all', l: '全部' },
          { k: 'elders', l: '长老及以上' },
          { k: 'elite_root', l: '天·异灵根' },
          { k: 'deployed', l: '外派驻军' }
        ];
        subBodyHtml = `
          <div class="sect-member-toolbar">
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <input id="sect-member-search-input" class="input-field" style="flex:1; min-width:120px; padding:4px 8px;" type="text" placeholder="搜门人姓名..." value="${GameUtils.escapeHtml(curQ)}" oninput="GameUI.onSectMemberSearch(this.value)" />
              <select class="select-field" style="width:auto; padding:4px 8px;" onchange="GameUI.setSectMemberSort(this.value)">
                ${sortOpts.map(o => `<option value="${o.k}" ${curSort === o.k ? 'selected' : ''}>按${o.l}排序</option>`).join('')}
              </select>
            </div>
            <div style="display:flex; gap:5px; flex-wrap:wrap;">
              ${filterOpts.map(f => `<button class="filter-btn ${curFilter === f.k ? 'active' : ''}" onclick="GameUI.setSectMemberFilter('${f.k}')">${f.l}</button>`).join('')}
            </div>
          </div>
          <div id="sect-member-list-wrap" data-sect-id="${sect.id}">${fn.buildSectMembersListHtml(sect, members)}</div>
        `;
      } else {
        const sectExps = (s.expeditions || []).filter(e => e.sectId === sect.id || e.targetSectId === sect.id);
        const deployedList = members.filter(m => !m.isPlayer && (m.transit || m.expeditionId || m.regionId !== sect.regionId || m.tileIndex !== sect.homeTileIndex));
        subBodyHtml = `
          <div class="soft-box soft-box-cyan" style="margin-bottom:8px;">
            <div style="font-weight:700; color:var(--cyan-text); margin-bottom:4px;">当前出征 / 调防军团 (${sectExps.length})</div>
            ${sectExps.length === 0 ? '<div class="muted-note">当前暂无行军或围城中的军团。</div>' : sectExps.map(exp => {
              const eSect = GameEngine.getSect(exp.sectId);
              const tTile = GameEngine.getTile(exp.regionId, exp.targetTile);
              const tReg = GameEngine.getRegionConfig(exp.regionId);
              const pow = GameEngine.getExpeditionPower(exp);
              const modeLabel = exp.mission === 'defend' ? '协防' : (exp.mission === 'retreat' ? '撤军中' : (exp.mission === 'transfer' ? '移防中' : '远征'));
              const canRecall = Boolean(p.alive && p.sectId === exp.sectId && (isLeader || isElder) && exp.mission !== 'retreat');
              return `<div class="intel-row" style="padding:5px 8px; margin-top:4px;"><span><b>${eSect ? GameUtils.escapeHtml(eSect.name) : ''}</b>【${modeLabel}】→ ${fn.renderLocationLink(exp.regionId, exp.targetTile, `${tReg ? tReg.name : ''}·${tTile ? tTile.name : ''}`)}（战力 ${GameUtils.formatNumber(pow)}）</span>${canRecall ? `<button class="btn btn-sm btn-warn" onclick="GameUI.onRecallExpedition('${exp.id}')">撤军</button>` : ''}</div>`;
            }).join('')}
          </div>
          <div class="soft-box" style="margin-bottom:8px;">
            <div style="font-weight:700; color:var(--ink-heavy); margin-bottom:4px;">外派驻守 / 跨洲调防门人 (${deployedList.length})</div>
            ${deployedList.length === 0 ? '<div class="muted-note">本宗门人皆驻守于总山门内。</div>' : `<div style="display:flex; flex-direction:column; gap:4px;">${deployedList.slice(0, 15).map(m => {
              const mReg = GameEngine.getRegionConfig(m.regionId);
              const mTile = GameEngine.getTile(m.regionId, m.tileIndex);
              const stTag = m.transit ? `跨洲调防(余${m.transit.yearsLeft}年)` : (m.expeditionId ? '随军远征中' : '驻守外域');
              return `<div class="intel-row" style="padding:4px 8px;"><span>${fn.renderNpcInlineLink(m)}（${m.role} · ${GameUtils.formatRealm(m.realmIndex, m.subStage)}）</span><span><span class="tag tag-warn" style="margin-right:4px;">${stTag}</span>${fn.renderLocationLink(m.regionId, m.tileIndex, `${mReg ? mReg.name : ''}·${mTile ? mTile.name : ''}`, m.id)}</span></div>`;
            }).join('')}</div>`}
          </div>
          <div class="soft-box soft-box-gold">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px; gap:6px; flex-wrap:wrap;">
              <strong style="color:var(--gold-bright);">本宗相关军报 (${sectWarReps.length})</strong>
              <button class="btn btn-sm" onclick="GameUI.openWarHistoryModal('wars')">全部战史档案</button>
            </div>
            ${sectWarReps.length === 0 ? '<div class="muted-note">尚无涉及该宗的宗门大战军报记录。</div>' : `<div style="display:flex; flex-direction:column; gap:4px;">${sectWarReps.slice(0, 12).map(({ rep, idx }) => {
              const h = rep.header || {};
              return `<div class="intel-row" style="padding:5px 8px;"><div style="flex:1; min-width:0;"><div><span class="log-year">[第${rep.year}年]</span> <b>${GameUtils.escapeHtml(h.atkName || '')}</b> 🆚 <b>${GameUtils.escapeHtml(h.defName || '')}</b></div><div class="muted-note">${GameUtils.escapeHtml(h.regionName || '')}·${GameUtils.escapeHtml(h.tileName || '')} ｜ ${GameUtils.escapeHtml(h.outcomeLabel || '')}</div></div><button class="btn btn-sm btn-primary" onclick="GameUI.onShowWarReportByIdx(${idx})">重温</button></div>`;
            }).join('')}</div>`}
          </div>
        `;
      }

      panel.innerHTML = rightTabsHtml + wrapFade(`
        <div class="detail-header">
          <div>
            <div class="detail-title" style="color:${sectColor}">${sect.name} <span class="tag tag-gold" style="margin-left:4px;">${sect.tierName} · ${sect.styleLabel}</span>${isPersonalSuzerain ? `<span class="tag tag-gold" style="margin-left:4px;">私人附庸（宗主：${fn.renderPlayerLink(p.name)}）</span>` : (suzerainSect && suzerainSect.alive ? `<span class="tag tag-warn" style="margin-left:4px;">臣属于【${fn.renderSectLink(suzerainSect)}】</span>` : '')}${vassalSects.length > 0 ? `<span class="tag tag-gold" style="margin-left:4px;">统御${vassalSects.length}藩属</span>` : ''}${sect.arrayShattered ? '<span class="tag tag-danger" style="margin-left:4px;">护山大阵已碎</span>' : ''}${sect.fiscalDeficit ? '<span class="tag tag-danger" style="margin-left:4px;">财政赤字</span>' : ''}${annEnemy && annEnemy.alive ? `<span class="tag tag-danger" style="margin-left:4px;">灭门大战中</span>` : ''}</div>
            <div class="detail-desc">${sect.desc}</div>
          </div>
          <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px; max-width:54%;">
            <div style="display:flex; gap:5px; flex-wrap:wrap; justify-content:flex-end; align-items:center;">
              ${tile.type === 'sect' ? '' : `<button class="btn btn-sm" onclick="GameUI.jumpToTile('${sect.regionId}', ${sect.homeTileIndex})">定位山门</button>`}
              ${foreignDiplomaticHtml}
              ${canChallengeSaint ? `<button class="btn btn-primary btn-sm" onclick="GameUI.onChallengeSaintChild()" ${!p.alive ? 'disabled' : ''}>挑战现任圣子</button>` : ''}
              <button class="btn btn-primary btn-sm" onclick="GameUI.onJoinSect('${sect.id}')" ${!canJoin || !p.alive ? 'disabled' : ''} title="${joinHint}">${p.sectId === sect.id ? '已入本宗' : (entryCheck.tribute > 0 ? `供奉${entryCheck.tribute}灵石入宗` : '加入该宗门')}</button>
            </div>
            ${p.sectId !== sect.id ? `<div class="muted-note" style="text-align:right; color:${canJoin ? 'var(--jade-text)' : 'var(--amber-text)'};">${joinHint}</div>` : ''}
          </div>
        </div>
        ${legionsBannerHtml}
        <div class="territory-bonus-bar">
          <strong>领土与 52% 池</strong>：
          领土 <b>${terr.totalTiles}</b> 格（阶位×${tierMult}） ｜ 毛产 <b>+${econ.gross}</b>（维护 -${econ.fixedMaintenance} · 净增 <b>${econ.netTreasuryDelta >= 0 ? `+${econ.netTreasuryDelta}` : econ.netTreasuryDelta}</b>）${econ.isAusterity ? ' <span class="tag tag-warn">节流×0.7</span>' : ''} ｜ 大阵 Lv.${sect.arrayLevel || 1}/10 · 修炼 <b>+${Math.round(terr.cultBonus * 100)}%</b>
        </div>
        <div class="detail-meta-bar">
          <span>编制：<strong>${members.length} / ${cap}</strong></span>
          <span>圣子：<strong style="color:var(--gold-bright);">${saintLinkHtml || ((sect.saintCooldown || 0) > 0 ? `冷却(${sect.saintCooldown}年)` : '待选')}</strong></span>
          <span>底蕴：<strong>${macro.treasuryText}</strong></span>
          <span>战力：<strong>${macro.powerText}</strong></span>
          <span>好感：<strong style="color:${sect.affinity < -30 ? 'var(--crimson-text)' : 'var(--jade-text)'}">${sect.affinity}</strong></span>
        </div>
        ${sectSubTabsHtml}
        ${subBodyHtml}
      `);
      restoreScroll();
      return;
    }

    // Tab 2: 地块设施
    if (tile.type === 'tianji') {
      const atTianji = GameEngine.isPlayerAtTianji();
      const lockedSects = s.sects.filter(x => x.alive && !x.intelUnlocked);
      const wantedList = [...s.npcs, ...s.rogueNpcs]
        .filter(n => !n.isSecludedAncestor && (n.bounty || 0) > 0)
        .sort((a, b) => (b.bounty || 0) - (a.bounty || 0))
        .slice(0, 8);
      const activeBounties = Array.isArray(p.activeBounties) ? p.activeBounties : [];
      panel.innerHTML = rightTabsHtml + wrapFade(`
        <div class="detail-header">
          <div><div class="detail-title">${tile.name} · 天机设施</div><div class="detail-desc">${tile.desc}</div></div>
        </div>
        <div class="soft-box soft-box-danger" style="margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
            <strong style="color:var(--crimson-text);">天机血榜 · 悬赏接单 ${atTianji ? '' : '(需移动至此地揭榜)'}</strong>
            <span class="tag tag-gold">已接 ${activeBounties.length}/2 · 累计擒斩 ${p.bountiesCompleted || 0} 人</span>
          </div>
          <div class="intel-select-list" style="max-height:145px;">
            ${wantedList.length === 0 ? '<div class="muted-note">当前九州太平，血榜暂无在逃恶修悬赏。</div>' : wantedList.map(w => {
              const accepted = activeBounties.some(b => (typeof b === 'string' ? b : b && b.npcId) === w.id);
              const wReg = GameEngine.getRegionConfig(w.regionId);
              const wTile = GameEngine.getTile(w.regionId, w.tileIndex);
              const estStones = Math.round((w.bounty || 0) * 2.5 * GameConfig.REALMS[w.realmIndex].priceMult);
              return `
                <div class="intel-row">
                  <span>
                    ${UI.renderNpcInspectLink(w)}
                    <span class="muted-note">(${GameUtils.formatRealm(w.realmIndex, w.subStage)} · ${fn.renderLocationLink(w.regionId, w.tileIndex, `${wReg ? wReg.name : ''}·${wTile ? wTile.name : ''}`, w.id)} · 赏额 <b>${w.bounty}</b> → <b>${GameUtils.formatNumber(estStones)}灵石</b>)</span>
                  </span>
                  <span style="display:flex; gap:4px; align-items:center;">
                    <button class="btn btn-sm" onclick="GameUI.jumpToTile('${w.regionId}', ${w.tileIndex}, '${w.id}')">定位</button>
                    ${accepted
                      ? `<span class="tag tag-jade">已接单</span>`
                      : `<button class="btn btn-sm btn-danger" onclick="GameUI.onAcceptBounty('${w.id}')" ${!atTianji || !p.alive || activeBounties.length >= 2 ? 'disabled' : ''}>接单追杀</button>`}
                  </span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
        <div class="soft-box soft-box-cyan" style="margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
            <strong style="color:var(--cyan-text);">修士底细情报库 ${atTianji ? '' : '(需移动至此地购买)'}</strong>
            <input class="input-field" style="width:170px; padding:4px 8px; font-size:0.9231rem;" type="text" placeholder="搜修士姓名/宗门..." value="${GameUtils.escapeHtml(ui.intelSearchQuery)}" oninput="GameUI.onIntelSearch(this.value)" />
          </div>
          <div class="intel-select-list" id="intel-select-list">${renderIntelRowsHtml()}</div>
        </div>
        <div style="font-size:0.9231rem; color:var(--gold-bright); font-weight:600; margin-bottom:5px;">宗门宏观情报购买</div>
        <div class="intel-select-list" style="max-height:130px;">
          ${lockedSects.length === 0 ? '<div class="muted-note">天下全部宗门底蕴已被你尽数掌握！</div>' : lockedSects.map(sc => {
            const cost = GameEngine.getSectIntelCost(sc);
            return `
              <div class="intel-row">
                <span>${fn.renderSectLink(sc)} <span class="muted-note">(${GameEngine.getRegionConfig(sc.regionId).name} · ${sc.tierName})</span></span>
                <button class="btn btn-sm btn-primary" onclick="GameUI.onBuySectIntel('${sc.id}')" ${!atTianji || !p.alive ? 'disabled' : ''}>买宗门情报 (${cost}灵石)</button>
              </div>
            `;
          }).join('')}
        </div>
      `);
      restoreScroll();
      return;
    }

    if (tile.type === 'teleport') {
      const regions = GameEngine.getRegionConfigs();
      panel.innerHTML = rightTabsHtml + wrapFade(`
        <div class="detail-header">
          <div><div class="detail-title">${tile.name} · 跨洲双轨通途</div><div class="detail-desc">${tile.desc}（上古大阵限元婴+安全直达，金丹强乘将反噬重伤且跨洲前 10 年受界域排斥；炼气/筑基请走跨界商船，耗时 20~30 年且暗礁风暴危机四伏）</div></div>
        </div>
        <div class="shop-grid">
          ${regions.filter(r => r.id !== rId).map(target => {
            const pct = Math.round((target.auraCurrent / Math.max(1, target.auraMax)) * 100);
            const arrCost = GameEngine.getCrossRegionCost(target.id, 'array');
            const boatCost = GameEngine.getCrossRegionCost(target.id, 'boat');
            const canArray = isHere && p.alive && p.realmIndex >= 2;
            const arrayLabel = !isHere ? '需亲临此阵' : (p.realmIndex <= 1 ? '上古传送阵 (需金丹/元婴)' : (p.realmIndex === 2 ? `金丹强乘传送 (${GameUtils.formatNumber(arrCost)} · 必伤)` : `上古传送阵 (${GameUtils.formatNumber(arrCost)}灵石)`));
            return `
              <div class="shop-item" style="border-color:var(--cyan-border);">
                <div>
                  <div style="font-weight:700; color:var(--cyan-text);">前往【${target.name}】（${target.regionTier === 3 ? '圣洲·三阶' : (target.regionTier === 2 ? '中洲·二阶' : '边陲·一阶')}） <span class="muted-note">(灵气${pct}%${target.inDecline ? '·衰微' : ''})</span></div>
                  <div class="detail-desc">${target.subtitle} · ${target.desc}</div>
                </div>
                <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:4px;">
                  <button class="btn btn-primary btn-sm" onclick="GameUI.onTeleport('${target.id}', false, 'array')" ${!canArray ? 'disabled' : ''}>${arrayLabel}</button>
                  <button class="btn btn-jade btn-sm" onclick="GameUI.onTeleport('${target.id}', false, 'boat')" ${!isHere || !p.alive ? 'disabled' : ''} title="耗时 20~30 年跨海远渡（炼气/筑基可乘；弱肉强食 30% 重伤 / 12% 死劫）">跨界商船 (${GameUtils.formatNumber(boatCost)}灵石 · 20~30年)</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `);
      restoreScroll();
      return;
    }

    if (tile.type === 'market') {
      const julingCost = GameEngine.getPillCost('juling');
      const pojingList = GameEngine.getMarketPojingList();
      const wenmaiCost = GameEngine.getPillCost('wenmai');
      const liaoCost = GameEngine.getPillCost('liaoshang');
      const nextRefresh = Math.max(0, 10 - (s.year - s.lastMarketRefreshYear));
      const rogueTasks = GameEngine.refreshRogueTasks(false);
      const craftScale = GameConfig.REALMS[p.realmIndex].priceMult;
      const alchCost = Math.round(120 * craftScale);
      const forgeCost = Math.round(180 * craftScale);
      const activeMktTab = ui.marketSubTab || 'pills';
      const marketSubTabsHtml = `
        <div class="sub-tab-bar" style="margin-bottom:8px; flex-wrap:wrap; gap:12px;">
          <button class="sub-tab-btn ${activeMktTab === 'pills' ? 'active' : ''}" onclick="GameUI.setMarketSubTab('pills')">丹药铺</button>
          <button class="sub-tab-btn ${activeMktTab === 'treasure' ? 'active' : ''}" onclick="GameUI.setMarketSubTab('treasure')">珍宝阁</button>
          <button class="sub-tab-btn ${activeMktTab === 'tasks' ? 'active' : ''}" onclick="GameUI.setMarketSubTab('tasks')">悬赏·洞府·副业</button>
        </div>
      `;
      let marketBodyHtml = '';
      if (activeMktTab === 'pills') {
        marketBodyHtml = `
          <div class="shop-grid">
            <div class="shop-item">
              <div><div style="font-weight:700; color:var(--gold-bright);">聚灵丹${p.julingUsedInSub ? ' <span class="tag tag-warn">本小层已服</span>' : ''}</div><div class="detail-desc">${GameConfig.PILLS.juling.desc}</div></div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="color:var(--jade-text); font-weight:600;">${GameUtils.formatNumber(julingCost)} 灵石</span>
                <button class="btn btn-jade btn-sm" onclick="GameUI.onBuyPill('juling')" ${!p.alive || !isHere || p.julingUsedInSub ? 'disabled' : ''}>${p.julingUsedInSub ? '已具丹毒抗性' : '购买并服用'}</button>
              </div>
            </div>
            ${pojingList.map(pj => `
                <div class="shop-item" style="border-color:${pj.isCurrentRealm ? 'var(--border-gold)' : 'var(--border-subtle)'};">
                  <div><div style="font-weight:700; color:var(--violet-text);">${pj.name}（持有 ${pj.owned}）${pj.isCurrentRealm ? ' <span class="tag tag-gold">当前境界适用</span>' : ''}</div><div class="detail-desc">${pj.desc}</div></div>
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span style="color:var(--jade-text); font-weight:600;">${GameUtils.formatNumber(pj.cost)} 灵石</span>
                    <button class="btn btn-jade btn-sm" onclick="GameUI.onBuyPill('${pj.key}')" ${!p.alive || !isHere ? 'disabled' : ''}>购买${pj.name}</button>
                  </div>
                </div>
            `).join('')}
            <div class="shop-item">
              <div><div style="font-weight:700; color:var(--cyan-text);">温脉丹（持有 ${(p.pills && p.pills.wenmai) || 0}）</div><div class="detail-desc">${GameConfig.PILLS.wenmai.desc}${p.realmIndex > 3 ? '<span style="color:var(--crimson-text);">（你已化神，温脉丹仅对元婴及以下生效）</span>' : ''}</div></div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="color:var(--jade-text); font-weight:600;">${GameUtils.formatNumber(wenmaiCost)} 灵石</span>
                <button class="btn btn-jade btn-sm" onclick="GameUI.onBuyPill('wenmai')" ${!p.alive || !isHere ? 'disabled' : ''}>购买温脉丹</button>
              </div>
            </div>
            <div class="shop-item">
              <div><div style="font-weight:700; color:var(--crimson-text);">疗伤丹</div><div class="detail-desc">${GameConfig.PILLS.liaoshang.desc}</div></div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="color:var(--jade-text); font-weight:600;">${GameUtils.formatNumber(liaoCost)} 灵石</span>
                <button class="btn btn-jade btn-sm" onclick="GameUI.onBuyPill('liaoshang')" ${!p.alive || !isHere ? 'disabled' : ''}>购买并疗伤</button>
              </div>
            </div>
          </div>
        `;
      } else if (activeMktTab === 'treasure') {
        marketBodyHtml = `
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; flex-wrap:wrap; gap:6px;">
              <span><strong style="color:var(--gold-bright);">珍宝阁</strong> <span class="muted-note">(每10年换新 · 余${nextRefresh}年)</span></span>
              ${p.bag.length > 0 ? `<button class="btn btn-sm" onclick="GameUI.onSellAllBag()" ${!p.alive || !isHere ? 'disabled' : ''}>一键出售闲置装备 (${p.bag.length})</button>` : ''}
            </div>
            <div class="shop-grid">
              ${GameEngine.getMarketStockForRegion(rId).map(item => {
                const matched = GameEngine.isItemElementMatched(p, item);
                const elemCol = item.element && GameConfig.ELEMENT_COLORS[item.element] ? fn.getReadableColor(GameConfig.ELEMENT_COLORS[item.element]) : 'var(--text-secondary)';
                return `
                <div class="shop-item" style="border-color:${matched ? 'var(--border-gold)' : 'var(--border-subtle)'};">
                  <div>
                    <div class="grade-${item.tier}" style="font-weight:700;">[${item.gradeName}] ${item.name} ${matched ? '<span class="elem-match-badge">灵根契合</span>' : ''}</div>
                    <div class="detail-desc">${item.element ? `<span style="color:${elemCol}; font-weight:600;">[${item.element}]</span> ` : ''}${item.kind === 'gongfa' ? `修炼+${Math.round(item.cultBonus*100)}% 战力+${Math.round(item.combatBonus*100)}%` : `战力+${Math.round(item.combatBonus*100)}%${item.affix ? ` · ${item.affix.name}` : ''}`}</div>
                  </div>
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span style="color:var(--gold-bright); font-weight:600;">${GameUtils.formatNumber(item.price)} 灵石</span>
                    <button class="btn btn-primary btn-sm" onclick="GameUI.onBuyMarketEquip('${item.id}')" ${!p.alive || !isHere ? 'disabled' : ''}>购买</button>
                  </div>
                </div>
              `;
              }).join('')}
            </div>
          </div>
        `;
      } else {
        marketBodyHtml = `
          <div class="soft-box soft-box-cyan" style="margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
              <strong style="color:var(--cyan-text);">散修洞府租赁 · 地火炼丹炼器</strong>
              <div style="display:flex; gap:5px; flex-wrap:wrap;">
                <button class="btn btn-sm btn-primary" onclick="GameUI.onCommissionCraft('alchemy')" ${!p.alive || !isHere || p.craftThisYear ? 'disabled' : ''}>开炉炼丹 (${GameUtils.formatNumber(alchCost)}灵石)</button>
                <button class="btn btn-sm btn-primary" onclick="GameUI.onCommissionCraft('forging')" ${!p.alive || !isHere || p.craftThisYear ? 'disabled' : ''}>引火炼器 (${GameUtils.formatNumber(forgeCost)}灵石)</button>
              </div>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
              ${GameConfig.CAVE_TIERS.map(ct => {
                const rCost = GameEngine.getCaveRentCost(ct.tier);
                const isCurrent = p.caveRental && p.caveRental.regionId === rId && p.caveRental.tileIndex === idx && p.caveRental.tier === ct.tier;
                return `<button class="btn btn-sm ${isCurrent ? 'btn-jade' : ''}" onclick="GameUI.onRentCave('${rId}', ${idx}, ${ct.tier})" ${!p.alive || !isHere || isCurrent ? 'disabled' : ''}>${ct.name} (×${ct.mult} · ${GameUtils.formatNumber(rCost)}/年)</button>`;
              }).join('')}
              ${p.caveRental ? `<button class="btn btn-sm btn-danger" onclick="GameUI.onCancelCaveRental()">退租当前洞府</button>` : ''}
            </div>
          </div>
          <div class="soft-box soft-box-jade">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
              <strong style="color:var(--jade-text);">坊市散修悬赏榜</strong>
              <span class="muted-note">每年刷新 · 护商/狩猎/勘脉委托</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:4px;">
              ${rogueTasks.map(rt => `
                <div class="intel-row" style="padding:5px 8px;">
                  <div style="flex:1;">
                    <div style="font-weight:600;">${GameUtils.escapeHtml(rt.title)}${rt.completed ? ' <span class="muted-note">(已结算)</span>' : ''}</div>
                    <div class="muted-note">${rt.desc} · 赏 ${rt.rewardStones} 灵石 / 感悟 +${rt.rewardInsight}${rt.rewardSuixiShard ? ' · 有机会获洗髓残片' : ''}</div>
                  </div>
                  <button class="btn btn-sm btn-jade" onclick="GameUI.onCompleteRogueTask('${rt.id}')" ${!p.alive || !isHere || rt.completed ? 'disabled' : ''}>${rt.completed ? '已结' : '揭榜执行'}</button>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }

      panel.innerHTML = rightTabsHtml + wrapFade(`
        <div class="detail-header">
          <div><div class="detail-title">${tile.name} · 坊市设施</div><div class="detail-desc">${tile.desc}（温脉丹全境固定 1,800 灵石；破境丹阶梯固定价；聚灵/疗伤按【${GameConfig.REALMS[p.realmIndex].name}期】阶梯定价）</div></div>
          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; justify-content:flex-end;"><span class="tag tag-jade">灵石：${GameUtils.formatNumber(p.spiritStones)}</span></div>
        </div>
        ${legionsBannerHtml}
        ${marketSubTabsHtml}
        ${marketBodyHtml}
      `);
      restoreScroll();
      return;
    }

    if (tile.type === 'secret') {
      const sReg = GameEngine.getRegionConfig(rId);
      const sPool = (sReg && sReg.secretTreasures) || { xianItems: 0, xisuiPills: 0 };
      panel.innerHTML = rightTabsHtml + wrapFade(`
        <div class="detail-header">
          <div><div class="detail-title">${tile.name} · 秘境入口 <span class="tag tag-gold">分层公共秘境</span>${(sPool.xianItems + sPool.xisuiPills) > 0 ? `<span class="tag tag-gold" style="margin-left:5px;">孕育异宝（仙品×${sPool.xianItems} · 洗髓×${sPool.xisuiPills}）</span>` : ''}${(p.secretFatigue || 0) > 0 ? `<span class="tag ${p.secretFatigue >= 2 ? 'tag-danger' : 'tag-warn'}" style="margin-left:5px;">煞气 ${p.secretFatigue} 层</span>` : ''}</div><div class="detail-desc">${tile.desc}</div></div>
          <div style="display:flex; gap:6px; align-items:center;"><button class="btn btn-primary btn-sm" onclick="GameUI.onEnterSecretRealm()" ${!p.alive || !isHere ? 'disabled' : ''}>选择层级进入</button></div>
        </div>
        <div class="shop-grid">
          ${GameConfig.SECRET_LAYERS.map((ly, lyIdx) => {
            const prev = GameEngine.getSecretLayerPreview(lyIdx);
            const lifeWarn = prev && prev.lifespanRisk === 'fatal'
              ? ` <span style="color:var(--crimson-text); font-weight:700;">（余寿 ${prev.remLifespan} 年不足！）</span>`
              : (prev && prev.lifespanRisk === 'tight' ? ` <span style="color:var(--amber-text);">（余寿 ${prev.remLifespan} 年吃紧）</span>` : '');
            return `
            <div class="shop-item" style="border-color:var(--violet-border);">
              <div>
                <div style="font-weight:700; color:var(--violet-text);">${ly.name}</div>
                <div class="detail-desc">${ly.recText} · 耗时 ${prev ? prev.expectedDurationText : `${ly.durationYears[0]}~${ly.durationYears[1]} 年`}${lifeWarn}<br>掉宝率 ${Math.round(ly.equipChance * 100)}% · 灵石 ${ly.stones[0]}~${ly.stones[1]}</div>
              </div>
              <div class="muted-note">重伤率 ${Math.round(ly.baseInjuryProb * 100)}% · 陨落率 ${Math.round(ly.baseDeathProb * 100)}%</div>
            </div>
          `; }).join('')}
        </div>
      `);
      restoreScroll();
      return;
    }

    const tileArrInfo = (!tile.fixedNeutral && tile.owner && p.sectId === tile.owner && p.role === '掌门')
      ? GameEngine.getTileArrayUpgradeInfo(rId, idx)
      : null;
    const tileArrTypeMeta = tileArrInfo && GameEngine.getTileArrayTypeMeta ? GameEngine.getTileArrayTypeMeta(tile.arrayType || 'xuanwu') : { name: '玄武厚土阵', desc: '本土决斗破压制' };
    const tileArrBoxHtml = (tileArrInfo && tile.type !== 'sect') ? `
      <div class="soft-box soft-box-cyan" style="margin-top:8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
          <div>
            <strong style="color:var(--cyan-text); font-size:0.9231rem;">${tileArrInfo.level > 0 ? `${GameUtils.escapeHtml(tileArrTypeMeta.name)} Lv.${tileArrInfo.level}/${tileArrInfo.maxLevel}` : '领地守御法阵（未修筑）'}</strong>
            <div class="muted-note" style="margin-top:2px;">${tileArrInfo.level > 0 ? `防守倍率 ×${GameEngine.getTileArrayMultiplier(tile, GameEngine.getSect(p.sectId)).toFixed(2)} · ${GameUtils.escapeHtml(tileArrTypeMeta.desc)}` : '择一法阵修筑于此领地（建造后升级沿用阵型）'}</div>
          </div>
          <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
            ${tileArrInfo.canUpgrade ? (
              tileArrInfo.level === 0 && GameEngine.TILE_ARRAY_TYPES
                ? Object.values(GameEngine.TILE_ARRAY_TYPES).map(tm => `
                    <button class="btn btn-sm ${tm.id === 'xuanwu' ? 'btn-primary' : (tm.id === 'sixiang' ? 'btn-danger' : 'btn-jade')}" onclick="GameUI.onUpgradeTileArray('${rId}', ${idx}, '${tm.id}')" ${!p.alive ? 'disabled' : ''} title="${GameUtils.escapeHtml(tm.desc)}">${tm.name} (${GameUtils.formatNumber(tileArrInfo.cost)}底蕴)</button>
                  `).join('')
                : `<button class="btn btn-sm btn-primary" onclick="GameUI.onUpgradeTileArray('${rId}', ${idx})" ${!p.alive ? 'disabled' : ''}>升级 Lv.${tileArrInfo.nextLevel} (${GameUtils.formatNumber(tileArrInfo.cost)}底蕴)</button>`
            ) : '<span class="tag tag-gold">守御法阵已满级</span>'}
          </div>
        </div>
      </div>
    ` : '';

    if (tile.type === 'vein') {
      panel.innerHTML = rightTabsHtml + wrapFade(`
        <div class="detail-header">
          <div><div class="detail-title">${tile.name} · 灵脉洞府</div><div class="detail-desc">${tile.desc}</div></div>
        </div>
        <div class="soft-box soft-box-jade">
          <strong style="color:var(--jade-text);">租用灵脉洞府闭关（需亲临此地）</strong>
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">
            ${GameConfig.CAVE_TIERS.map(ct => `<button class="btn btn-sm" onclick="GameUI.onRentCave('${rId}', ${idx}, ${ct.tier})" ${!p.alive || !isHere ? 'disabled' : ''}>${ct.name} (×${ct.mult} · ${GameUtils.formatNumber(GameEngine.getCaveRentCost(ct.tier))}/年)</button>`).join('')}
            ${p.caveRental ? `<button class="btn btn-sm btn-danger" onclick="GameUI.onCancelCaveRental()">退租当前洞府</button>` : ''}
          </div>
        </div>
        ${tileArrBoxHtml}
      `);
      restoreScroll();
      return;
    }

    panel.innerHTML = rightTabsHtml + wrapFade(`
      <div class="detail-header">
        <div><div class="detail-title">${tile.name}</div><div class="detail-desc">${tile.desc}</div></div>
      </div>
      ${legionsBannerHtml}
      ${tileArrBoxHtml}
      ${(tile.type === 'wild' && p.sectId === tile.owner && p.role === '掌门') || tile.type === 'wild' ? `
        <div class="soft-box soft-box-jade" style="margin-top:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
          <span class="muted-note">在此荒野游历探索，或点击下方按钮查看当前停留于此地的修士。</span>
          <div style="display:flex; gap:6px;">
            <button class="btn btn-primary btn-sm" onclick="GameUI.onExploreWilderness('${rId}', ${idx})" ${!p.alive || !isHere || p.exploredThisYear ? 'disabled' : ''}>${!isHere ? '需先前往此地' : (p.exploredThisYear ? '今年已探索' : '荒野游历探索')}</button>
            <button class="btn btn-sm" onclick="GameUI.switchRightTab('npcs')">在场修士 (${localNpcs.length}人)</button>
            ${canOpenSectTab ? `<button class="btn btn-sm" onclick="GameUI.switchRightTab('sect')">宗门内政</button>` : ''}
          </div>
        </div>
      ` : `
        <div class="muted-note" style="padding:14px; text-align:center;">
          此地为【${tile.type === 'sect' ? '宗门山门' : '地界场所'}】，无坊市、传送阵等公共交互设施。<br>
          <div style="margin-top:8px; display:flex; gap:6px; justify-content:center;">
            <button class="btn btn-sm btn-primary" onclick="GameUI.switchRightTab('npcs')">在场修士 (${localNpcs.length}人)</button>
            ${canOpenSectTab ? `<button class="btn btn-sm btn-primary" onclick="GameUI.switchRightTab('sect')">查看宗门内政</button>` : ''}
          </div>
        </div>
      `}
    `);
    restoreScroll();
  }


  function buildSectMembersListHtml(sect, rawMembers) {
    const curSort = ui.sectMemberSort || 'role';
    const curFilter = ui.sectMemberFilter || 'all';
    const curQ = (ui.sectMemberSearch || '').trim();
    const roleOrder = { '太上老祖': 0, '太上长老': 1, '掌门': 2, '长老': 3, '核心客卿': 4, '弟子': 5 };
    const rootOrder = { tian: 4, yi: 3, zhen: 2, wei: 1 };

    let list = rawMembers.filter(m => {
      if (curQ && !(m.name || '').includes(curQ) && !(m.role || '').includes(curQ)) return false;
      if (curFilter === 'elders') return m.role === '太上老祖' || m.role === '太上长老' || m.role === '掌门' || m.role === '长老';
      if (curFilter === 'elite_root') return m.spiritRoot && (m.spiritRoot.tier === 'tian' || m.spiritRoot.tier === 'yi');
      if (curFilter === 'deployed') return Boolean(m.transit || m.expeditionId || m.regionId !== sect.regionId || m.tileIndex !== sect.homeTileIndex);
      return true;
    });

    list.sort((a, b) => {
      if (curSort === 'power') return GameEngine.calcCombatPower(b) - GameEngine.calcCombatPower(a);
      if (curSort === 'realm') return (b.realmIndex - a.realmIndex) || (b.subStage - a.subStage) || (GameEngine.calcCombatPower(b) - GameEngine.calcCombatPower(a));
      if (curSort === 'root') {
        const ra = (a.spiritRoot && rootOrder[a.spiritRoot.tier]) || 0;
        const rb = (b.spiritRoot && rootOrder[b.spiritRoot.tier]) || 0;
        return rb !== ra ? rb - ra : (GameEngine.calcCombatPower(b) - GameEngine.calcCombatPower(a));
      }
      if (curSort === 'loyalty') return (b.loyalty || 0) - (a.loyalty || 0) || (GameEngine.calcCombatPower(b) - GameEngine.calcCombatPower(a));
      const rA = roleOrder[a.role] !== undefined ? roleOrder[a.role] : 9;
      const rB = roleOrder[b.role] !== undefined ? roleOrder[b.role] : 9;
      return rA !== rB ? rA - rB : (GameEngine.calcCombatPower(b) - GameEngine.calcCombatPower(a));
    });

    const totalPages = Math.max(1, Math.ceil(list.length / ui.PAGE_SIZE));
    if (ui.sectPage > totalPages) ui.sectPage = totalPages;
    const pageSlice = list.slice((ui.sectPage - 1) * ui.PAGE_SIZE, ui.sectPage * ui.PAGE_SIZE);

    return `
      ${pageSlice.length === 0 ? '<div class="muted-note" style="padding:14px; text-align:center;">当前筛选条件下暂无符合的门人。</div>' : `
        <div class="npc-list">
          ${pageSlice.map(m => m.isPlayer ? `
            <div class="npc-card is-player" onclick="GameUI.openPlayerBioModal()">
              <div class="npc-card-top"><span class="npc-card-name">${GameUtils.escapeHtml(m.name)}${fn.renderGenderBadge(m)}（你）${sect.saintChildId === 'player' ? ' <span class="tag tag-gold" style="padding:0 4px;">圣子</span>' : ''}</span><span class="role-badge ${m.role === '太上长老' ? 'role-grand-elder' : (m.role === '掌门' ? 'role-leader' : (m.role === '长老' ? 'role-elder' : 'role-disciple'))}">${m.role}</span></div>
              <div class="npc-card-info"><span>${GameUtils.formatRealm(m.realmIndex, m.subStage)}</span><span>战力：${GameUtils.formatNumber(GameEngine.calcCombatPower(m))}</span></div>
              <div class="muted-note" style="margin-top:2px;">当前位置：${fn.renderLocationLink(m.regionId, m.tileIndex, GameEngine.getTile(m.regionId, m.tileIndex).name)}</div>
            </div>
          ` : renderNpcCardHtml(m, true)).join('')}
        </div>
      `}
      ${totalPages > 1 ? `
        <div class="pagination-bar">
          <button class="btn btn-sm" onclick="GameUI.setSectPage(${ui.sectPage - 1})" ${ui.sectPage <= 1 ? 'disabled' : ''}>上一页</button>
          <span>第 ${ui.sectPage} / ${totalPages} 页（筛选 ${list.length} 人）</span>
          <button class="btn btn-sm" onclick="GameUI.setSectPage(${ui.sectPage + 1})" ${ui.sectPage >= totalPages ? 'disabled' : ''}>下一页</button>
        </div>
      ` : ''}
    `;
  }

  function renderSectMembersOnly() {
    const wrap = document.getElementById('sect-member-list-wrap');
    if (!wrap) return;
    const sectId = wrap.dataset ? wrap.dataset.sectId : null;
    const sect = sectId ? GameEngine.getSect(sectId) : null;
    if (!sect) return;
    const members = GameEngine.getSectMembers(sect.id, true);
    wrap.innerHTML = buildSectMembersListHtml(sect, members);
    fn.applyPendingEventWriteLock();
  }


  Object.assign(fn, { renderNpcCardHtml, renderIntelRowsHtml, renderTileDetail, buildSectMembersListHtml, renderSectMembersOnly });
})(window.GameUI);
