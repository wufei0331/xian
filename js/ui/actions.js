/**
 * =========================================================================
 * 全部用户交互事件响应与启动入口 (js/ui/actions.js)
 * =========================================================================
 */
(function (UI) {
  const ui = UI._ui;
  const fn = UI._fn;

  function onContinueAutoSave() {
    if (GameEngine.loadFromStorage()) {
      fn.enterGameView();
    } else {
      fn.showEventModal('读档失败', '<p>未找到有效的自动存档。</p>');
    }
  }

  function onSaveToSlot(slotNum) {
    const res = GameEngine.saveToSlot(slotNum);
    UI.openSaveSlotsModal(true);
    if (!res.ok) fn.showEventModal('存档受限提示', `<p style="color:var(--crimson-text);">${res.msg}</p>`);
  }

  function onLoadFromSlot(slotNum) {
    const res = GameEngine.loadFromSlot(slotNum);
    if (res.ok) {
      UI.closeModal('save-slots-modal');
      fn.enterGameView();
      fn.showEventModal('读档成功', `<p>${res.msg}</p>`);
    } else {
      fn.showEventModal('读档失败', `<p>${res.msg}</p>`);
    }
  }

  function onDeleteSlot(slotNum) {
    GameEngine.deleteSlot(slotNum);
    if (ui.inGame) UI.openSaveSlotsModal(true);
    else { UI.openSaveSlotsModal(false); UI.showTitleScreen(); }
  }

  function startNewReincarnation() {
    fn.forceCloseAllOpenModals();
    const s = GameEngine.getState();
    if (s && s.player && !s.player.alive && GameEngine.getPendingEvent && GameEngine.getPendingEvent()) {
      GameEngine.clearPendingEvent(true);
    }
    UI.closeModal('gameover-modal', true);
    UI.openCreateCharModal(false);
  }

  // ================= 自由创角 =================
  function confirmCreateChar() {
    fn.forceCloseAllOpenModals();
    fn.resetModalAndPendingUiState();
    GameEngine.initWorld({ ...ui.draftChar, regionConfigs: ui.draftRegions });
    ui.leftTab = 'main';
    ui.rightTab = 'facility';
    ui.centerTab = 'map';
    ui.marketSubTab = 'pills';
    ui.sectSubTab = 'overview';
    ui.sectMemberSort = 'role';
    ui.sectMemberFilter = 'all';
    ui.sectMemberSearch = '';
    ui.bagFilter = 'all';
    ui.rankingRegionFilter = 'all';
    ui.rankingSortBy = 'power';
    ui.tileNpcPage = 1;
    ui.sectPage = 1;
    ui.roguePage = 1;
    fn.enterGameView();
  }

  // ================= 页签与渲染 =================
  function onIntelSearch(val) {
    ui.intelSearchQuery = val || '';
    const listEl = document.getElementById('intel-select-list');
    if (listEl) listEl.innerHTML = fn.renderIntelRowsHtml();
  }

  function onConfirmHeir(npcId) {
    fn.forceCloseAllOpenModals();
    const res = GameEngine.reincarnateIntoHeir(npcId);
    if (!res || !res.ok) {
      fn.resetModalAndPendingUiState();
      UI.showGameOverModal();
      fn.showEventModal('兵解传功受阻', `<p>${res && res.msg ? res.msg : '该传人已无法接承衣钵。'}</p>`, '知晓', null, true);
      return;
    }
    fn.resetModalAndPendingUiState();
    ui.leftTab = 'main';
    ui.rightTab = 'facility';
    ui.centerTab = 'map';
    ui.marketSubTab = 'pills';
    ui.sectSubTab = 'overview';
    ui.sectMemberSort = 'role';
    ui.sectMemberFilter = 'all';
    ui.sectMemberSearch = '';
    ui.bagFilter = 'all';
    ui.tileNpcPage = 1;
    ui.sectPage = 1;
    ui.roguePage = 1;
    fn.enterGameView();
    fn.showEventModal('兵解传功 · 新生启程', `<p>${res.msg}</p>`);
  }

  // ================= 奇遇（无剧透）、秘境、储物袋与战报 =================
  function onChooseAdventure(choiceIdx) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'adventure') return;
    const adv = pe.payload.adv;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    const out = GameEngine.resolveAdventureChoice(adv, choiceIdx);
    UI.renderAll();
    fn.showEventModal(out.title, `<p>${out.msg}</p>`);
  }

  function onConfirmFoundSect() {
    const res = GameEngine.foundPlayerSect(document.getElementById('found-sect-name').value, document.getElementById('found-sect-color').value);
    UI.closeModal('event-modal');
    UI.renderAll();
    fn.showEventModal(res.ok ? '开宗立派大吉' : '开宗失败', `<p>${res.msg}</p>`);
  }

  function onEnterSecretRealm() {
    if (fn.gatePendingEvent()) return;
    const p = GameEngine.getState().player;
    if (!p.alive) return;
    if (p.injuredYears > 0) { fn.showEventModal('重伤未愈', `<p>尚在重伤之中（余 ${p.injuredYears} 年），请先疗伤！</p>`); return; }
    const tile = GameEngine.getTile(p.regionId, p.tileIndex);
    if (!tile || tile.type !== 'secret') {
      fn.showEventModal('需先抵达秘境地块', `<p>探索分层秘境需先移动至本洲秘境：<b>${GameEngine.getRegionConfig(p.regionId).secret.name}</b>。</p>`);
      return;
    }
    document.getElementById('event-modal-title').textContent = `${tile.name} · 选择历练层级与模式`;
    document.getElementById('event-modal-body').innerHTML = `
      <p class="muted-note">${tile.desc}（深入探索耗时按层拉伸，期间冻结煞气衰减；外围安全淬体仅开放前两层且设体质倍率上限，固定耗时 2 年）</p>
      <div class="choice-stack">
        ${GameConfig.SECRET_LAYERS.map((l, idx) => {
          const prev = GameEngine.getSecretLayerPreview(idx);
          let warn = '';
          if (idx === 2 && p.realmIndex < 3) warn = ' ⚠️低于元婴极易重伤/陨落！';
          if (idx === 3 && p.realmIndex < 4) warn = ' 💀化神以下强闯几乎必死！';
          const lifeWarnHtml = prev && prev.lifespanRisk === 'fatal'
            ? `<div style="color:var(--crimson-text); font-weight:700; font-size:0.9231rem; margin-bottom:4px;">⚠️ 剩余寿元仅 ${prev.remLifespan} 年，已不足本层最低耗时（${prev.minYears} 年），深入极易坐化！</div>`
            : (prev && prev.lifespanRisk === 'tight'
              ? `<div style="color:var(--amber-text); font-weight:600; font-size:0.9231rem; margin-bottom:4px;">⚠️ 剩余寿元仅 ${prev.remLifespan} 年，若耗时拉长至上限（${prev.maxYears} 年）恐难支撑！</div>`
              : '');
          const durationText = prev ? `${prev.expectedDurationText}${prev.highRealmReduced ? '（高阶压境速通）' : ''}` : `${l.durationYears[0]}~${l.durationYears[1]} 年`;
          return `
            <div class="soft-box" style="padding:8px 10px;">
              <div style="font-weight:700; margin-bottom:4px;">${l.name}（${l.recText} · 预计耗时 ${durationText}）${warn}</div>
              ${lifeWarnHtml}
              <div class="muted-note" style="margin-bottom:6px;">灵石 ${l.stones[0]}~${l.stones[1]} · 体质淬炼 +${l.physiqueGain}${prev && prev.trainAvailable ? ` · 外围锻炼上限 ${prev.trainPhyCap.toFixed(2)}×（${prev.trainDuration}年）` : ''}</div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button class="btn btn-primary btn-sm" onclick="GameUI.onConfirmSecretLayer(${idx}, false)">深入探索（寻宝历练）</button>
                ${prev && prev.trainAvailable
                  ? `<button class="btn btn-jade btn-sm" onclick="GameUI.onConfirmSecretLayer(${idx}, true)">外围淬体锻炼（${prev.trainDuration}年 · 零遇劫 · 上限${prev.trainPhyCap.toFixed(2)}×）</button>`
                  : '<span class="muted-note" style="align-self:center;">（深层无安全外围，仅可深入探索）</span>'}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = `<button class="btn" onclick="GameUI.closeModal('event-modal')">暂不进入</button>`;
    ui.eventModalShowingPending = false;
    UI.openModal('event-modal');
  }

  function onConfirmSecretLayer(layerIdx, trainOnly = false) {
    UI.closeModal('event-modal');
    const res = GameEngine.playerExploreSecretLayer(layerIdx, { trainOnly });
    UI.renderAll();
    if (!res) return;
    if (res.needConflictChoice && res.secretConflict) { fn.showSecretConflictModal(res.secretConflict); return; }
    if (res.interruptedStep) { handleStepOutcome(res.interruptedStep); return; }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    fn.showEventModal(res.title, `<p>${res.msg}</p>`);
  }

  function onChooseSecretConflict(choiceIdx) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'secret_conflict') return;
    const c = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveSecretConflict(c, choiceIdx);
    UI.renderAll();
    if (res.fought) {
      if (!GameEngine.getState().player.alive || !res.interruptedStep) {
        fn.showBattleModal(res.title, res.enemy, res.battleRes, false);
        return;
      }
      handleStepOutcome(res.interruptedStep);
      return;
    }
    if (res.interruptedStep) { handleStepOutcome(res.interruptedStep); return; }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    fn.showEventModal(res.title, `<p>${res.msg}</p>`);
  }

  function onChooseAmbush(choiceIdx) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'ambush') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveWealthAmbush(ev, choiceIdx);
    UI.renderAll();
    if (res.fought) { fn.showBattleModal(res.title, res.enemy, res.battleRes, true); return; }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    fn.showEventModal(res.title, `<p>${res.msg}</p>`);
  }

  function onChooseDraft(accept) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'draft') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveSectDraft(ev, accept);
    UI.renderAll();
    if (res.fought) { fn.showBattleModal(res.title, res.enemy, res.battleRes, false); return; }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    fn.showEventModal(res.title, `<p>${res.msg}</p>`);
  }

  function onChooseTournamentHost(choiceIdx) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'tourney') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveSectTournamentHost(ev, choiceIdx);
    UI.renderAll();
    fn.showEventModal(res.title || '宗门大比', `<p>${res.msg}</p>`);
  }

  function onChooseTribulation(choiceIdx) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'tribulation') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveMinorTribulation(ev, choiceIdx);
    UI.renderAll();
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    if (res.retry) {
      fn.showMinorTribulationModal(ev);
      const body = document.getElementById('event-modal-body');
      if (body) body.insertAdjacentHTML('afterbegin', `<div class="tag tag-danger" style="margin-bottom:8px; display:block;">${res.msg}</div>`);
      return;
    }
    fn.showEventModal(res.title || '天劫洗礼', `<p>${res.msg}</p>`, '知晓', 'breakthrough');
  }

  function onChooseTournament(accept) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'tourney') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveSectTournament(ev, accept);
    UI.renderAll();
    if (res.fought) { fn.showBattleModal(res.title, res.enemy, res.battleRes, false); return; }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    fn.showEventModal(res.title, `<p>${res.msg}</p>`);
  }

  function onChooseBounty(payDouble) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'bounty') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveBountyHunter(ev, payDouble);
    UI.renderAll();
    if (res.fought) { fn.showBattleModal(res.title, res.enemy, res.battleRes, true); return; }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    fn.showEventModal(res.title, `<p>${res.msg}</p>`);
  }

  function onChooseXisui(mode) {
    UI.closeModal('event-modal');
    const res = GameEngine.useXisuiPill(mode);
    UI.renderAll();
    const bm = document.getElementById('bag-modal');
    if (bm && bm.classList.contains('open')) UI.openBagModal();
    fn.showEventModal(res.ok ? '逆天改命' : '无法服用', `<p>${res.msg}</p>`);
  }

  function dispatchStepOutcomeModal(res, prefixTitle = '') {
    if (res.reason === 'dead') {
      if (res.confrontationEvent && res.confrontationEvent.battleRes) { fn.showConfrontationModal(res.confrontationEvent, prefixTitle); return; }
      if (res.pursuitEvent && res.pursuitEvent.battleRes) { fn.showBattleModal(`${prefixTitle ? '赶路/闭关遇袭 · ' : '【敌宗追杀】'}${res.pursuitEvent.sectName}「${res.pursuitEvent.pursuer.name}」`, res.pursuitEvent.pursuer, res.pursuitEvent.battleRes, true); return; }
      if (res.nemesisEvent && res.nemesisEvent.battleRes) { fn.showBattleModal(`【死敌千里寻仇】${res.nemesisEvent.nemesis.name}找上门来！`, res.nemesisEvent.nemesis, res.nemesisEvent.battleRes, true); return; }
      if (res.bountyEvent && res.bountyEvent.battleRes) { fn.showBattleModal(`【天机血榜缉拿】${res.bountyEvent.hunter.name}`, res.bountyEvent.hunter, res.bountyEvent.battleRes, true); return; }
      UI.showGameOverModal();
      return;
    }
    if (res.reason === 'desperate_siege') { fn.showDesperateSiegeModal(res.desperateSiegeEvent); return; }
    if (res.reason === 'high_repel') { fn.showEventModal('敌宗大能威压驱离', `<p>${res.msg}</p>`); return; }
    if (res.reason === 'minor_tribulation') { fn.showMinorTribulationModal(res.minorTribulationEvent); return; }
    if (res.reason === 'sect_ultimatum') { fn.showSectUltimatumModal(res.ultimatumEvent); return; }
    if (res.reason === 'gate_defense') { fn.showGateDefenseModal(res.gateDefenseEvent); return; }
    if (res.reason === 'sect_confrontation') { fn.showConfrontationModal(res.confrontationEvent, prefixTitle); return; }
    if (res.reason === 'pursuit') { fn.showBattleModal(`${prefixTitle ? '赶路/闭关遇袭 · ' : '【敌宗追杀】'}${res.pursuitEvent.sectName}「${res.pursuitEvent.pursuer.name}」`, res.pursuitEvent.pursuer, res.pursuitEvent.battleRes, true); return; }
    if (res.reason === 'nemesis_pursuit') { fn.showBattleModal(`【死敌千里寻仇】${res.nemesisEvent.nemesis.name}找上门来！`, res.nemesisEvent.nemesis, res.nemesisEvent.battleRes, true); return; }
    if (res.reason === 'bounty_hunt') { fn.showBountyModal(res.bountyEvent); return; }
    if (res.reason === 'wealth_ambush') { fn.showWealthAmbushModal(res.ambushEvent); return; }
    if (res.reason === 'sect_draft') { fn.showSectDraftModal(res.draftEvent); return; }
    if (res.reason === 'sect_tournament') { fn.showSectTournamentModal(res.tourneyEvent); return; }
    if (res.reason === 'rival_clash') {
      const rEv = res.rivalEvent;
      if (rEv.mode === 'challenge') fn.showBattleModal(`【命定宿敌挑战】${rEv.rival.name}`, rEv.rival, rEv.battleRes, true);
      else fn.showEventModal(`宿敌截胡 · ${rEv.rival.name}`, `<p>${rEv.desc}</p>`);
      return;
    }
    if (res.reason === 'adventure') { fn.showAdventureModal(res.adventureEvent, res.elapsed || null); return; }
    if (res.reason === 'harem_jealousy') { fn.showHaremJealousyModal(res.haremJealousyEvent); return; }
    if (res.reason === 'proactive_master') { fn.showProactiveMasterModal(res.proactiveMasterEvent); return; }
    if (res.reason === 'proactive_apprentice') { fn.showProactiveApprenticeModal(res.proactiveApprenticeEvent); return; }
    if (res.reason === 'npc_visit') { fn.showNpcVisitModal(res.npcVisitEvent); return; }
    if (res.reason === 'child_zhuazhou') { UI.openChildZhuazhouModal(res.zhuazhouEvent.child.id); return; }
    if (res.reason === 'mentor_teach') {
      const mt = res.mentorTeachEvent;
      fn.showEventModal(`师长传功 · ${mt.mentor.name}`, `<p>「${mt.mentor.name}」见你修行勤勉，主动为你演法解惑，倾囊相授！<br>修为 <b>+${mt.expGain}</b>${mt.subTxt ? `（${mt.subTxt}）` : ''}、实战感悟 <b>+${mt.insightGain}</b>${mt.itemText ? `<br>${mt.itemText}` : ''}</p>`);
      return;
    }
    if (res.reason === 'war_report') { UI.showWarReportModal(res.warReportEvent); return; }
    if (res.reason === 'lifespan') { fn.showEventModal('闭关/赶路打断 · 寿元预警', `<p>经过 <b>${res.elapsed || 1}</b> 年后剩余寿元仅 <b>${res.remLifespan} 年</b>（≤ 5 年），已强制停下！</p>`); return; }
    if (res.reason === 'bottleneck') { fn.showEventModal('闭关打断 · 瓶颈已至', `<p>闭关第 <b>${res.elapsed}</b> 年时已达当前大境界【大圆满】瓶颈！可直接点击左侧【闭关冲关破境】尝试突破。</p>`); return; }
    if (res.inheritanceEvents && res.inheritanceEvents.length > 0) {
      const inh = res.inheritanceEvents[0];
      fn.showEventModal('临终托付 · 遗产继承', `<p>${inh.msg}</p>`);
    }
  }

  function handleStepOutcome(res, prefixTitle = '') {
    if (!res) return;
    const willOpenModal = Boolean(res.reason || (res.inheritanceEvents && res.inheritanceEvents.length > 0));
    if (willOpenModal) {
      const evModalEl = document.getElementById('event-modal');
      const evBodyEl = document.getElementById('event-modal-body');
      if (evModalEl) evModalEl.classList.remove('open');
      if (evBodyEl) evBodyEl.innerHTML = '';
    }
    try {
      dispatchStepOutcomeModal(res, prefixTitle);
    } catch (err) {
      console.error(err);
      healExpiredPendingEvent('事件弹窗渲染发生异常，系统已自动清理挂起事件并解除只读锁定。');
      return;
    }
    if (res.reason === 'dead') {
      const evModalEl = document.getElementById('event-modal');
      const goModalEl = document.getElementById('gameover-modal');
      const anyDeadModal = Boolean((evModalEl && evModalEl.classList.contains('open')) || (goModalEl && goModalEl.classList.contains('open')));
      if (!anyDeadModal) {
        GameEngine.clearPendingEvent(false);
        GameEngine.saveToStorage();
        ui.eventModalShowingPending = false;
        UI.renderAll();
        UI.showGameOverModal();
      }
      return;
    }
    if (fn.hasPendingEvent()) {
      assertEventModalOpenedOrHeal('事件弹窗未能正常展开，系统已自动清理异常挂起状态并解除只读锁定。');
    }
  }

  // ================= 用户交互 Handlers =================
  // ================= 用户交互 Handlers =================
  function jumpToTile(regionId, tileIndex, focusNpcId = null) {
    const s = GameEngine.getState();
    if (!s) return;
    ['npc-modal', 'event-modal', 'bag-modal', 'save-slots-modal'].forEach(id => UI.closeModal(id));
    s.viewRegionId = regionId;
    s.selectedTileIndex = tileIndex;
    ui.rightTab = focusNpcId ? 'npcs' : 'facility';
    ui.sectPage = 1;
    ui.tileFactionFilter = 'all';
    ui.collapsedFactionGroups = {};
    ui.expandedFactionGroups = {};
    const localNpcs = [...GameEngine.getNpcsAtLocation(regionId, tileIndex)].sort((a, b) => GameEngine.calcCombatPower(b) - GameEngine.calcCombatPower(a));
    const npcIdx = focusNpcId ? localNpcs.findIndex(n => n.id === focusNpcId) : -1;
    ui.tileNpcPage = npcIdx >= 0 ? Math.floor(npcIdx / ui.PAGE_SIZE) + 1 : 1;
    ui.justLocatedTileKey = `${regionId}:${tileIndex}`;
    ui.focusedNpcId = npcIdx >= 0 ? focusNpcId : null;
    if (ui.centerTab !== 'map') UI.switchCenterTab('map');
    else fn.renderCenterPanel();
    if (ui.focusedNpcId) {
      const cardEl = document.querySelector(`.npc-card[data-npc-id="${ui.focusedNpcId}"]`);
      if (cardEl && typeof cardEl.scrollIntoView === 'function') {
        cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      ui.focusedNpcId = null;
    }
  }

  function focusPlayerTile() {
    const s = GameEngine.getState();
    if (!s) return;
    jumpToTile(s.player.regionId, s.player.tileIndex);
  }

  function onChooseChildZhuazhou(childId, choiceKey) {
    UI.closeModal('event-modal');
    const res = GameEngine.resolveChildZhuazhou(childId, choiceKey);
    UI.renderAll();
    fn.showEventModal(res.ok ? '抓周礼成' : '提示', `<p>${res.msg}</p>`);
  }

  function onChooseHaremJealousy(choice) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'harem_jealousy') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveHaremJealousy(ev, choice);
    UI.renderAll();
    fn.showEventModal(res.title || '后宅风波结果', `<p>${res.msg}</p>`);
  }

  function onAcceptBounty(npcId) {
    const res = GameEngine.acceptBountyTarget(npcId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '天机血榜 · 揭榜领赏' : '无法揭榜', `<p>${res.msg}</p>`);
  }

  function onDoubleCultivate(reopenNpc = false, spouseNpcId = null) {
    const res = GameEngine.doubleCultivateWithSpouse(spouseNpcId);
    UI.renderAll();
    if (reopenNpc && ui.currentModalNpcId) UI.openNpcModal(ui.currentModalNpcId, false);
    fn.showEventModal(res.ok ? '仙侣双修 · 共参大道' : '无法双修', `<p>${res.msg}</p>`);
  }

  function onClaimSectMission(taskId) {
    const res = GameEngine.claimSectMission(taskId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '接取宗门委托' : '无法接取', `<p>${res.msg}</p>`);
  }

  function onExecuteSectMission(missionId) {
    const res = GameEngine.executeSectMission(missionId);
    UI.renderAll();
    if (!res.ok) { fn.showEventModal('执行受阻', `<p>${res.msg}</p>`); return; }
    fn.showEventModal(res.success ? '委托行动大捷' : '委托失利败退', `<p>${res.msg}</p>`);
  }

  function onTurnInSectMission(missionId) {
    const res = GameEngine.turnInSectMission(missionId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '任务圆满交割' : '无法交割', `<p>${res.msg}</p>`);
  }

  function onCombineSuixiShards(reopenBag = false) {
    const res = GameEngine.combineSuixiShards();
    UI.renderAll();
    if (reopenBag) UI.openBagModal();
    fn.showEventModal(res.ok ? '洗髓残片合丹成功' : '合成受阻', `<p>${res.msg}</p>`);
  }

  function onAdjustHallRatio(sectId, hallKey, delta) {
    const res = GameEngine.adjustSectHallRatio(sectId, hallKey, delta);
    UI.renderAll();
    if (!res.ok) fn.showEventModal('堂口调拨受阻', `<p>${res.msg}</p>`);
  }

  function onUpgradeHall(sectId, hallKey) {
    const res = GameEngine.upgradeSectHall(sectId, hallKey);
    UI.renderAll();
    fn.showEventModal(res.ok ? '堂口扩建升阶' : '升阶受阻', `<p>${res.msg}</p>`);
  }

  function onProposeHall(sectId, hallKey) {
    const res = GameEngine.proposeSectHallAdjustment(sectId, hallKey);
    UI.renderAll();
    fn.showEventModal(res.ok ? '长老进言反馈' : '提议无效', `<p>${res.msg}</p>`);
  }

  function onGiftItemToNpc(npcId) {
    const sel = document.getElementById('npc-gift-select');
    if (!sel) return;
    const val = (sel.value === 'pojing' || sel.value.startsWith('pojing_') || sel.value === 'wenmai' || sel.value === 'xisui') ? sel.value : Number(sel.value);
    const res = GameEngine.giftItemToNpc(npcId, val);
    UI.renderAll();
    UI.openNpcModal(npcId, false);
    fn.showEventModal(res.ok ? '厚礼相赠' : '对方推辞未收', `<p>${res.msg}</p>`);
  }

  function onTalkNpc(npcId) {
    const res = GameEngine.talkWithNpc(npcId);
    UI.renderAll();
    UI.openNpcModal(npcId, false);
    fn.showEventModal(res.ok ? '把茶论道' : '对方冷淡', `<p>${res.msg}</p>`);
  }

  function onSparNpc(npcId) {
    const res = GameEngine.sparWithNpc(npcId);
    UI.renderAll();
    UI.openNpcModal(npcId, false);
    fn.showEventModal(res.ok ? '切磋请教' : '对方拒战', `<p>${res.msg}</p>`);
  }

  function onTeachDisciple(npcId) {
    const res = GameEngine.teachDisciple(npcId);
    UI.renderAll();
    UI.openNpcModal(npcId, false);
    fn.showEventModal(res.ok ? '传道授业' : '无法授业', `<p>${res.msg}</p>`);
  }

  function onToggleCompanion(npcId, reopenModal = true) {
    const res = GameEngine.toggleCompanion(npcId);
    UI.renderAll();
    if (reopenModal) UI.openNpcModal(npcId, false);
    fn.showEventModal(res.ok ? (res.joined ? '随行同道加入' : '礼送离队') : '无法结伴', `<p>${res.msg}</p>`);
  }
  function onMoveToTile(regionId, tileIndex, forceLeave = false, confirmedLong = false) {
    if (fn.gatePendingEvent()) return;
    const p = GameEngine.getState().player;
    if (!forceLeave && !confirmedLong && p && p.alive && !p.expeditionId && regionId === p.regionId) {
      const estYrs = GameEngine.getTravelYears(p.tileIndex, tileIndex, p.realmIndex, { regionId });
      if (estYrs >= 5) {
        const dstTile = GameEngine.getTile(regionId, tileIndex);
        document.getElementById('event-modal-title').textContent = '长途跋涉 · 确认启程';
        document.getElementById('event-modal-body').innerHTML = `
          <p>前往【<b>${GameEngine.getRegionConfig(regionId).name} · ${dstTile ? dstTile.name : ''}</b>】路途遥远，预计耗时 <b>${estYrs} 年</b>（抵达后主角约 <b>${p.age + estYrs} 岁</b> / 寿元 ${p.lifespan} 年）。<br><span class="muted-note">途中若遇敌宗截杀或天道奇遇可能中途打断。是否确定启程？</span></p>
        `;
        document.getElementById('event-modal-footer').innerHTML = `
          <button class="btn" onclick="GameUI.closeModal('event-modal')">暂不前往</button>
          <button class="btn btn-jade" onclick="GameUI.closeModal('event-modal'); GameUI.onMoveToTile('${regionId}', ${tileIndex}, false, true)">确认启程 (${estYrs}年)</button>
        `;
        UI.openModal('event-modal');
        return;
      }
    }
    const res = GameEngine.travelPlayer(regionId, tileIndex, forceLeave);
    UI.renderAll();
    if (!res.ok) {
      if (res.inExpedition) {
        document.getElementById('event-modal-title').textContent = '随军出征中 · 确认脱离';
        document.getElementById('event-modal-body').innerHTML = `<p>${res.msg}</p>`;
        document.getElementById('event-modal-footer').innerHTML = `
          <button class="btn" onclick="GameUI.closeModal('event-modal')">继续随军</button>
          <button class="btn btn-primary" onclick="GameUI.onConfirmLeaveExpeditionAndMove('${regionId}', ${tileIndex})">脱离军团并独自赶路</button>
        `;
        UI.openModal('event-modal');
        return;
      }
      fn.showEventModal('无法移动', `<p>${res.msg}</p>`);
      return;
    }
    if (res.interrupted) { handleStepOutcome(res, '<div class="tag tag-warn" style="margin-bottom:8px;">赶路途中突发变故</div>'); return; }
    if (res.inheritanceEvents && res.inheritanceEvents.length > 0) handleStepOutcome(res);
  }

  function onConfirmLeaveExpeditionAndMove(regionId, tileIndex) {
    UI.closeModal('event-modal');
    onMoveToTile(regionId, tileIndex, true, true);
  }

  function onTeleport(targetRegionId, forceLeave = false, mode = 'auto') {
    if (fn.gatePendingEvent()) return;
    const res = GameEngine.teleportPlayer(targetRegionId, forceLeave, mode);
    UI.renderAll();
    if (!res.ok && res.inExpedition) {
      document.getElementById('event-modal-title').textContent = '随军出征中 · 确认脱离';
      document.getElementById('event-modal-body').innerHTML = `<p>${res.msg}</p>`;
      document.getElementById('event-modal-footer').innerHTML = `
        <button class="btn" onclick="GameUI.closeModal('event-modal')">继续随军</button>
        <button class="btn btn-primary" onclick="GameUI.onConfirmLeaveExpeditionAndTeleport('${targetRegionId}', '${mode}')">脱离军团并跨洲</button>
      `;
      UI.openModal('event-modal');
      return;
    }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    if (res.interrupted) { handleStepOutcome(res, '<div class="tag tag-warn" style="margin-bottom:8px;">跨海途中突发变故</div>'); return; }
    fn.showEventModal(res.ok ? '跨洲渡界抵达' : '跨洲失败', `<p>${res.msg}</p>`);
  }

  function onConfirmLeaveExpeditionAndTeleport(targetRegionId, mode = 'auto') {
    UI.closeModal('event-modal');
    onTeleport(targetRegionId, true, mode);
  }

  function onPassOneYear() {
    if (fn.gatePendingEvent()) return;
    const res = GameEngine.stepOneYear();
    UI.renderAll();
    handleStepOutcome(res);
  }

  function onSeclude(years) {
    if (fn.gatePendingEvent()) return;
    const res = GameEngine.runSeclusion(years);
    UI.renderAll();
    if (!res.completed) { handleStepOutcome(res); return; }
    if (res.inheritanceEvents && res.inheritanceEvents.length > 0) { handleStepOutcome(res); return; }
    fn.showEventModal(`闭关 ${years} 年圆满出关`, `<p>潜心苦修 <b>${res.elapsed}</b> 载，未遭外敌打扰。</p>`);
  }

  function onSmartSeclusion() {
    if (fn.gatePendingEvent()) return;
    const res = GameEngine.runSmartSeclusion(500);
    UI.renderAll();
    if (!res.completed) { handleStepOutcome(res); return; }
    if (res.inheritanceEvents && res.inheritanceEvents.length > 0) { handleStepOutcome(res); return; }
    const p = GameEngine.getState().player;
    const reasonMap = {
      substage: `修为突破至 <b>${GameUtils.formatRealm(p.realmIndex, p.subStage)}</b>！`,
      healed: '体内重伤已彻底痊愈，战力恢复如初！',
      low_stone: '灵石耗尽导致闭关停修，已自动出关另谋出路！',
      timeout: '连续静修五百载已到极限，先行出关吐纳。'
    };
    fn.showEventModal(`智能闭关出关（耗时 ${res.elapsed} 年）`, `<p>${reasonMap[res.smartReason] || '闭关结束。'}</p>`, '知晓', res.smartReason === 'substage' ? 'breakthrough' : null);
  }

  function onChallengeSaintChild() {
    if (fn.gatePendingEvent()) return;
    const out = GameEngine.challengeSaintChild();
    UI.renderAll();
    if (!out.ok) { fn.showEventModal('无法挑战圣子', `<p>${out.msg}</p>`); return; }
    if (out.res) { fn.showBattleModal(`挑战当代圣子 · ${out.enemy.name}`, out.enemy, out.res, false); return; }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
  }

  function onExecuteSectTask(taskId) {
    if (fn.gatePendingEvent()) return;
    const res = GameEngine.executeSectTask(taskId);
    UI.renderAll();
    if (!res.ok) { fn.showEventModal('宗门委托', `<p>${res.msg}</p>`); return; }
    if (res.fought) { fn.showBattleModal(`执行宗门委托 · ${res.enemy.name}`, res.enemy, res.battleRes, false); return; }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    fn.showEventModal(res.title, `<p>${res.msg}</p>`);
  }

  function onExchangeContribution(itemKey, subId = null) {
    const res = GameEngine.exchangeContribution(itemKey, subId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '宗门宝库兑换成功' : '兑换失败', `<p>${res.msg}</p>`);
  }

  function onExchangeContributionToStones(amount) {
    const inp = document.getElementById('sect-cashout-input');
    const val = amount !== undefined ? Number(amount) : (inp ? Number(inp.value) : 0);
    const res = GameEngine.exchangeContributionToStones(val);
    UI.renderAll();
    fn.showEventModal(res.ok ? '贡献兑现灵石成功' : '兑现受阻', `<p>${res.msg}</p>`);
  }

  function onUpdateRecruitPolicy(sectId) {
    const rSel = document.getElementById('sect-policy-realm');
    const rootSel = document.getElementById('sect-policy-root');
    const res = GameEngine.setSectRecruitPolicy(sectId, {
      minRealm: rSel ? Number(rSel.value) : 0,
      minRootTier: rootSel ? rootSel.value : 'wei'
    });
    UI.renderAll();
    fn.showEventModal(res.ok ? '招新法令已颁布' : '修改受阻', `<p>${res.msg}</p>`);
  }

  function onDemandVassal(targetSectId) {
    const res = GameEngine.demandVassalSubmission(targetSectId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '宗门外交 · 遣使招降' : '外交受阻', `<p>${res.msg}</p>`);
  }

  function onOfferVassal(targetSectId) {
    const res = GameEngine.offerVassalSubmission(targetSectId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '宗门外交 · 纳贡臣服' : '外交受阻', `<p>${res.msg}</p>`);
  }

  function onDeclareIndependence() {
    const res = GameEngine.declareIndependence();
    UI.renderAll();
    fn.showEventModal(res.ok ? '举旗反叛 · 脱离藩属' : '反叛受阻', `<p>${res.msg}</p>`);
  }

  function onBuyMilitaryAccess(targetSectId) {
    const res = GameEngine.buyMilitaryAccess(targetSectId, 5);
    UI.renderAll();
    fn.showEventModal(res.ok ? '军事通行权签订成功' : '谈判失败', `<p>${res.msg}</p>`);
  }

  function onRewindYears(yearsBack) {
    const res = GameEngine.rewindYears(yearsBack);
    if (!res.ok) { fn.showEventModal('无法回溯', `<p>${res.msg}</p>`); return; }
    UI.closeModal('gameover-modal');
    UI.renderAll();
    fn.showEventModal('⏳ 时光倒流 · 重返旧日', `<p>岁月长河逆转 <b>${res.actualBack}</b> 载，你已重返天元 <b>${res.targetYear} 年</b>！切记避开前世死劫！</p>`);
  }

  function onDonateStonesToSect() {
    const res = GameEngine.donateToSect('stones');
    UI.renderAll();
    fn.showEventModal(res.ok ? '宗门宝库捐献' : '无法捐献', `<p>${res.msg}</p>`);
  }

  function onDonateItemToSect() {
    const sel = document.getElementById('sect-donate-item-select');
    const idx = sel ? Number(sel.value) : -1;
    const res = GameEngine.donateToSect('item', idx);
    UI.renderAll();
    fn.showEventModal(res.ok ? '上交宗门宝库' : '无法上交', `<p>${res.msg}</p>`);
  }

  function onTakeSectLeadership(mode) {
    const res = GameEngine.playerTakeLeadership(mode);
    UI.renderAll();
    fn.showEventModal(res.ok ? '宗门权柄更替' : '无法继位', `<p>${res.msg}</p>`);
  }

  function onExpeditionClaim(regionId, tileIdx) {
    const res = GameEngine.playerClaimAdjacentTile(regionId, tileIdx, true);
    UI.renderAll();
    fn.showEventModal(res.ok ? '远征插旗大吉' : '远征失败', `<p>${res.msg}</p>`);
  }

  function onNaturalBreakthrough() {
    if (fn.gatePendingEvent()) return;
    const res = GameEngine.playerNaturalBreakthrough();
    UI.renderAll();
    if (!res) return;
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    const isSuccess = res.title && (res.title.includes('成功') || res.title.includes('飞升'));
    const isFail = res.title && (res.title.includes('失败') || res.title.includes('受挫'));
    fn.showEventModal(res.title, `<p>${res.msg}</p>`, '知晓', isSuccess ? 'breakthrough' : (isFail ? 'fail' : null));
  }

  function onGiftNpc(npcId) {
    const res = GameEngine.giftNpc(npcId);
    UI.renderAll();
    UI.openNpcModal(npcId, false);
    if (!res.ok) fn.showEventModal('赠礼受阻', `<p>${res.msg}</p>`);
  }

  function onBecomeApprentice(npcId) {
    const res = GameEngine.becomeApprentice(npcId);
    UI.renderAll();
    UI.openNpcModal(npcId, false);
    fn.showEventModal(res.ok ? '拜师大礼' : '无法拜师', `<p>${res.msg}</p>`);
  }

  function onTakeApprentice(npcId) {
    const res = GameEngine.takeApprentice(npcId);
    UI.renderAll();
    UI.openNpcModal(npcId, false);
    fn.showEventModal(res.ok ? '收入门墙' : '无法收徒', `<p>${res.msg}</p>`);
  }

  function onMarryNpc(npcId) {
    const res = GameEngine.marryNpc(npcId);
    UI.renderAll();
    UI.openNpcModal(npcId, false);
    fn.showEventModal(res.ok ? '缔结道侣' : '无法结契', `<p>${res.msg}</p>`);
  }

  function onEngageNpc(npcId, isLethal) {
    if (fn.gatePendingEvent()) return;
    const npc = GameEngine.getNpcById(npcId);
    if (!npc) return;
    UI.closeModal('npc-modal');
    const out = GameEngine.playerEngageNpc(npcId, isLethal);
    UI.renderAll();
    if (!out.ok) { fn.showEventModal('无法交互', `<p>${out.msg}</p>`); return; }
    if (out.surrenderOffer) { fn.showAiSurrenderModal(out.surrenderOffer); return; }
    const actualEnemy = (out.res && out.res.targetNpc) || npc;
    if (out.res) { fn.showBattleModal(isLethal ? `生死搏杀 · ${actualEnemy.name}` : `切磋论道 · ${actualEnemy.name}`, actualEnemy, out.res, false); return; }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
  }

  function onResolveAiSurrender(mode) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'ai_surrender') return;
    const offer = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const out = GameEngine.resolveAiSurrenderChoice(offer.sectId, offer.npcId, mode);
    const sObj = GameEngine.getSect(offer.sectId);
    UI.renderAll();
    if (out.surrendered) { fn.showEventModal('慑服山门', `<p>${out.msg}</p>`); return; }
    if (out.res) {
      const actualEnemy = out.res.targetNpc || GameEngine.getNpcById(offer.npcId);
      fn.showBattleModal(`强屠山门 · ${sObj ? sObj.name : '敌宗'}`, actualEnemy, out.res, false);
      return;
    }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
  }

  function onChooseDesperateSiege(surrender) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'desperate_siege') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const out = GameEngine.resolvePlayerDesperateSiege(ev, surrender);
    UI.renderAll();
    if (!GameEngine.getState().player.alive && (!out.warRes || !out.warRes.warReport)) { UI.showGameOverModal(); return; }
    if (out.surrendered) { fn.showEventModal(out.title, `<p>${out.msg}</p>`); return; }
    const warnBanner = out.surrenderFailedMsg
      ? `<div class="tag tag-danger" style="display:block; margin-bottom:8px;">⚠️ 遣使称臣未果：${GameUtils.escapeHtml(out.surrenderFailedMsg)}</div>`
      : '';
    if (out.warRes && out.warRes.warReport) {
      UI.showWarReportModal(out.warRes.warReport);
      if (warnBanner) {
        const body = document.getElementById('event-modal-body');
        if (body) body.insertAdjacentHTML('afterbegin', warnBanner);
      }
    } else if (out.warRes) {
      fn.showEventModal('城下血战战果', `${warnBanner}<p>${out.warRes.summary}</p>`);
    }
  }

  function onSeekDao(npcId) {
    const res = GameEngine.seekDaoGuidance(npcId);
    UI.renderAll();
    UI.openNpcModal(npcId, false);
    fn.showEventModal(res.ok ? '叩关求道' : '求道未果', `<p>${res.msg}</p>`);
  }

  function onProposePeace(targetSectId) {
    const res = GameEngine.proposeSectPeace(targetSectId, 'stones');
    UI.renderAll();
    fn.showEventModal(res.ok ? '遣使求和 · 止戈息兵' : '议和受阻', `<p>${res.msg}</p>`);
  }

  function onProposeAlliance(targetSectId) {
    const res = GameEngine.proposeSectAlliance(targetSectId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '缔结同盟' : '结盟失败', `<p>${res.msg}</p>`);
  }

  function onBreakAlliance(targetSectId) {
    const res = GameEngine.breakSectAlliance(targetSectId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '解除同盟' : '操作失败', `<p>${res.msg}</p>`);
  }

  function onLevyVassalGenius(vassalSectId) {
    const res = GameEngine.levyVassalGenius(vassalSectId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '藩属进献天骄' : '征调受阻', `<p>${res.msg}</p>`);
  }

  function onUpgradeTileArray(regionId, tileIndex, chosenType = null) {
    if (fn.gatePendingEvent()) return;
    const res = GameEngine.upgradeTileArray(regionId, tileIndex, chosenType);
    UI.renderAll();
    fn.showEventModal(res.ok ? '领地布阵成功' : '布阵受阻', `<p>${res.msg}</p>`);
  }

  function onInjectSectStones() {
    const p = GameEngine.getState().player;
    const maxS = p ? (p.spiritStones || 0) : 0;
    const sugg = Math.min(maxS, Math.max(1000, Math.floor(maxS * 0.5)));
    document.getElementById('event-modal-title').textContent = '掌门私库注资宗门国库';
    document.getElementById('event-modal-body').innerHTML = `
      <p>将掌门个人私库灵石直接转入宗门国库底蕴（不换取贡献，无次数上限，专供修筑大阵与冲刺宗门升阶）。<br>当前私库可用：<b>${GameUtils.formatNumber(maxS)} 灵石</b></p>
      <div style="display:flex; gap:6px; align-items:center; margin-top:8px;">
        <input id="inject-sect-stones-input" class="input-field" type="number" min="1" max="${maxS}" value="${sugg}" style="flex:1;" />
        <button class="btn btn-jade" onclick="GameUI.onConfirmInjectSectStones()">确认注资</button>
      </div>
      <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:8px;">
        <button class="btn btn-sm" onclick="document.getElementById('inject-sect-stones-input').value = Math.min(${maxS}, 10000)">1 万</button>
        <button class="btn btn-sm" onclick="document.getElementById('inject-sect-stones-input').value = Math.min(${maxS}, 60000)">6 万</button>
        <button class="btn btn-sm" onclick="document.getElementById('inject-sect-stones-input').value = ${maxS}">全部 (${GameUtils.formatNumber(maxS)})</button>
      </div>
    `;
    document.getElementById('event-modal-footer').innerHTML = `<button class="btn" onclick="GameUI.closeModal('event-modal')">取消</button>`;
    UI.openModal('event-modal');
  }

  function onConfirmInjectSectStones() {
    const el = document.getElementById('inject-sect-stones-input');
    const amt = el ? Number(el.value) : 0;
    UI.closeModal('event-modal');
    const res = GameEngine.injectPersonalStonesToSect(amt);
    UI.renderAll();
    fn.showEventModal(res.ok ? '私库注资完成' : '注资失败', `<p>${res.msg}</p>`);
  }

  function onToggleSectAutoRestock() {
    const res = GameEngine.toggleSectAutoRestock();
    UI.renderAll();
    fn.showEventModal(res.ok ? '贮宝堂采购策略变更' : '操作失败', `<p>${res.msg}</p>`);
  }

  function onAbdicateLeadership(successorId) {
    UI.closeModal('event-modal');
    const res = GameEngine.abdicateLeadership(successorId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '禅让礼成 · 退居太上' : '禅让受阻', `<p>${res.msg}</p>`);
  }

  function onExpelDisciple(npcId) {
    UI.closeModal('npc-modal');
    const res = GameEngine.expelSectDisciple(npcId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '逐出宗门' : '操作失败', `<p>${res.msg}</p>`);
  }

  function onBuyIntel(npcId, reopenNpcModal = false) {
    const res = GameEngine.buyIntel(npcId);
    UI.renderAll();
    if (reopenNpcModal && res.ok) UI.openNpcModal(npcId, false);
    else fn.showEventModal(res.ok ? '天机分楼 · 情报解锁' : '天机提示', `<p>${res.msg}</p>`);
  }

  function onBuySectIntel(sectId) {
    const res = GameEngine.buySectIntel(sectId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '天机分楼 · 宗门情报' : '天机提示', `<p>${res.msg}</p>`);
  }

  function onJoinSect(sectId) {
    const res = GameEngine.joinSect(sectId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '拜入宗门' : '入宗受阻', `<p>${res.msg}</p>`);
  }

  function onLeaveSect(isBetrayal) {
    const res = GameEngine.leaveSect(isBetrayal);
    UI.renderAll();
    fn.showEventModal(isBetrayal ? '叛出宗门' : '和平退宗', `<p>${res.msg}</p>`);
  }

  function onClaimTile(regionId, tileIdx) {
    const res = GameEngine.playerClaimAdjacentTile(regionId, tileIdx);
    UI.renderAll();
    fn.showEventModal(res.ok ? '插旗占领' : '占领失败', `<p>${res.msg}</p>`);
  }

  function onSectWar(regionId, tileIdx, isProposal) {
    const res = GameEngine.playerInitiateSectWar(regionId, tileIdx, isProposal);
    UI.renderAll();
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    fn.showEventModal(res.ok ? '宗门战报' : '无法开战', `<p>${res.msg}</p>`);
  }

  function onBuyPill(pillId) {
    const res = GameEngine.buyPill(pillId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '丹铺交易' : '购买失败', `<p>${res.msg}</p>`);
  }

  function onBuyMarketEquip(stockId) {
    const res = GameEngine.buyMarketEquip(stockId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '珍宝阁交易' : '购买失败', `<p>${res.msg}</p>`);
  }

  function onEquipFromBag(bagIdx) {
    const res = GameEngine.equipBagItem(bagIdx);
    UI.renderAll();
    UI.openBagModal();
    if (!res.ok) fn.showEventModal('提示', `<p>${res.msg}</p>`);
  }

  function onUnequip(slot) { GameEngine.unequipSlot(slot); UI.renderAll(); UI.openBagModal(); }
  function onSellFromBag(bagIdx) { GameEngine.sellBagItem(bagIdx); UI.renderAll(); UI.openBagModal(); }
  function onSellAllBag(reopenBag = false) {
    const res = GameEngine.sellAllBagItems();
    UI.renderAll();
    if (reopenBag) UI.openBagModal();
    else fn.showEventModal('坊市出售', `<p>${res.msg}</p>`);
  }

  function onExploreWilderness(regionId, tileIdx) {
    if (fn.gatePendingEvent()) return;
    const res = GameEngine.exploreWilderness(regionId, tileIdx);
    UI.renderAll();
    if (!res.ok) { fn.showEventModal('荒野游历', `<p>${res.msg}</p>`); return; }
    if (res.adventureEvent) { fn.showAdventureModal(res.adventureEvent); return; }
    if (res.fought) { fn.showBattleModal(`荒野遭遇 · ${res.enemy.name}`, res.enemy, res.battleRes, true); return; }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    fn.showEventModal('荒野游历', `<p>${res.msg}</p>`);
  }

  function onUseWenmaiPill() {
    const res = GameEngine.useWenmaiPill();
    UI.renderAll();
    const bm = document.getElementById('bag-modal');
    if (bm && bm.classList.contains('open')) UI.openBagModal();
    fn.showEventModal(res.ok ? '温脉丹疗伤' : '无法服用', `<p>${res.msg}</p>`);
  }

  function onRentCave(regionId, tileIdx, tier) {
    const res = GameEngine.rentCave(regionId, tileIdx, tier);
    UI.renderAll();
    fn.showEventModal(res.ok ? '租用洞府' : '租用失败', `<p>${res.msg}</p>`);
  }

  function onCancelCaveRental() {
    const res = GameEngine.cancelCaveRental();
    UI.renderAll();
    fn.showEventModal(res.ok ? '退租洞府' : '提示', `<p>${res.msg}</p>`);
  }

  function onCommissionCraft(craftType) {
    const res = GameEngine.commissionMarketCraft(craftType);
    UI.renderAll();
    fn.showEventModal(res.ok ? (craftType === 'alchemy' ? '坊市开炉炼丹' : '坊市引火炼器') : '无法委托', `<p>${res.msg}</p>`);
  }

  function onCompleteRogueTask(taskId) {
    const res = GameEngine.completeRogueTask(taskId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '散修悬赏结算' : '无法接取', `<p>${res.msg}</p>`);
  }

  function onUpdateDispatchSelection(sectId, regionId, mission) {
    const chks = Array.from(document.querySelectorAll('.dispatch-npc-chk:checked'));
    const selectedNpcIds = chks.map(c => c.value);
    const playerChk = document.getElementById('dispatch-with-player');
    const includePlayer = Boolean(playerChk && playerChk.checked);
    const p = GameEngine.getState().player;
    const totalPow = chks.reduce((sum, c) => sum + Number((c.dataset && c.dataset.power) || 0), 0)
      + (includePlayer ? GameEngine.calcCombatPower(p) : 0);
    const totalHead = selectedNpcIds.length + (includePlayer ? 1 : 0);
    const bd = GameEngine.getExpeditionCostBreakdown(sectId, regionId, mission, { selectedNpcIds, includePlayer });
    const box = document.getElementById('dispatch-live-breakdown');
    if (box) {
      const warnInvalid = bd.invalidCrossNames && bd.invalidCrossNames.length > 0
        ? `<div style="color:var(--crimson-text); margin-top:3px;">⚠️ 禁止炼气/筑基跨洲（${bd.invalidCrossNames.join('、')}）</div>`
        : '';
      box.innerHTML = `已选 <b>${totalHead}</b> 人（总战力 <b>${GameUtils.formatNumber(totalPow)}</b>）｜ 开拔 <b>${GameUtils.formatNumber(bd.baseWarCost)}</b> + 机票 <b>${GameUtils.formatNumber(bd.crossTpCost)}</b>（跨洲${bd.crossCount}/本地${bd.localCount}）＝ <b style="color:var(--gold-bright);">${GameUtils.formatNumber(bd.warCost)}</b> 灵石${warnInvalid}`;
    }
    const submitBtn = document.getElementById('dispatch-submit-btn');
    if (submitBtn) {
      submitBtn.disabled = Boolean((bd.invalidCrossNames && bd.invalidCrossNames.length > 0) || (selectedNpcIds.length === 0 && !includePlayer));
    }
  }

  function onConfirmDispatchExpedition(regionId, targetTileIndex, mission) {
    const chks = Array.from(document.querySelectorAll('.dispatch-npc-chk:checked'));
    const selectedNpcIds = chks.map(c => c.value);
    const chk = document.getElementById('dispatch-with-player');
    const withPlayer = Boolean(chk && chk.checked);
    UI.closeModal('event-modal');
    const res = GameEngine.playerDispatchExpedition(regionId, targetTileIndex, selectedNpcIds[0] || null, withPlayer, mission, selectedNpcIds);
    UI.renderAll();
    fn.showEventModal(res.ok ? '大军开拔' : '调兵失败', `<p>${res.msg}</p>`);
  }

  function onRecallExpedition(expId) {
    const res = GameEngine.recallExpedition(expId);
    UI.renderAll();
    fn.showEventModal(res.ok ? '撤军令下达' : '撤军受阻', `<p>${res.msg}</p>`);
  }

  function onConfirmGarrisonTransfer(regionId, tileIndex) {
    const chks = Array.from(document.querySelectorAll('.transfer-npc-chk:checked'));
    const npcIds = chks.map(c => c.value);
    UI.closeModal('event-modal');
    const res = GameEngine.dispatchGarrisonTransfer(npcIds, regionId, tileIndex);
    UI.renderAll();
    fn.showEventModal(res.ok ? '调防令下达' : '调防受阻', `<p>${res.msg}</p>`);
  }

  function onChooseGateDefense(mode) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'gate_defense') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveGateDefenseChoice(ev, mode);
    UI.renderAll();
    if (res.retry) {
      fn.showGateDefenseModal(ev);
      const body = document.getElementById('event-modal-body');
      if (body) body.insertAdjacentHTML('afterbegin', `<div class="tag tag-danger" style="display:block; margin-bottom:8px;">${res.msg}</div>`);
      return;
    }
    if (res.fought && res.enemy && res.battleRes) {
      fn.showBattleModal(res.title || '山门迎敌战报', res.enemy, res.battleRes, true);
      return;
    }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    fn.showEventModal(res.title || '山门迎敌', `<p>${res.msg}</p>`);
  }

  function onShowWarReportByIdx(idx) {
    const s = GameEngine.getState();
    const rep = s && Array.isArray(s.recentWarReports) ? s.recentWarReports[idx] : null;
    if (rep) UI.showWarReportModal(rep, true);
  }

  function onReplayBattleLog(idx) {
    const s = GameEngine.getState();
    const log = s && Array.isArray(s.recentBattleLogs) ? s.recentBattleLogs[idx] : null;
    if (!log || !log.battleResSnapshot) return;
    const enemyObj = (log.enemyId && GameEngine.getNpcById(log.enemyId)) || { id: log.enemyId || 'unknown', name: log.enemyName || '强敌' };
    fn.showBattleModal(log.title || '战绩复盘', enemyObj, log.battleResSnapshot, Boolean(log.enemyFirst), true);
  }

  function onCloseWarReportModal() {
    UI.closeModal('event-modal');
    const next = GameEngine.popNextPendingWarReport();
    if (next) {
      UI.showWarReportModal(next, false);
    }
  }

  function onChooseSectUltimatum(handOver) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'ultimatum') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveSectUltimatum(ev, handOver);
    UI.renderAll();
    fn.showEventModal(res.title || '宗门抉择', `<p>${res.msg}</p>`);
  }

  function onChooseProactiveMaster(accept, joinMasterSect = true) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'proactive_master') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveProactiveMaster(ev, accept, joinMasterSect);
    UI.renderAll();
    fn.showEventModal(res.title || '拜师际遇', `<p>${res.msg}</p>`);
  }

  function onChooseProactiveApprentice(accept) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'proactive_apprentice') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveProactiveApprentice(ev, accept);
    UI.renderAll();
    fn.showEventModal(res.title || '收徒际遇', `<p>${res.msg}</p>`);
  }

  function onChooseNpcVisit(acceptOrAction) {
    const pe = GameEngine.getPendingEvent();
    if (!pe || pe.type !== 'npc_visit') return;
    const ev = pe.payload;
    GameEngine.clearPendingEvent(false);
    ui.eventModalShowingPending = false;
    UI.closeModal('event-modal');
    const res = GameEngine.resolveNpcVisitChoice(ev, acceptOrAction);
    UI.renderAll();
    if (res.retry) {
      fn.showNpcVisitModal(ev);
      const body = document.getElementById('event-modal-body');
      if (body) body.insertAdjacentHTML('afterbegin', `<div class="tag tag-danger" style="display:block; margin-bottom:8px;">${res.msg}</div>`);
      return;
    }
    if (res.fought && res.enemy && res.battleRes) {
      fn.showBattleModal(res.title || `危机交锋 · ${res.enemy.name}`, res.enemy, res.battleRes, false);
      return;
    }
    if (!GameEngine.getState().player.alive) { UI.showGameOverModal(); return; }
    fn.showEventModal(res.title || '故人造访', `<p>${res.msg}</p>`);
  }

  function isNpcAlive(n) {
    return Boolean(n && n.alive !== false && !n.isDead);
  }

  function validatePendingEventPayload(pe) {
    const s = GameEngine.getState();
    if (!pe || typeof pe !== 'object' || !pe.type || !s || !s.player || !s.player.alive) return false;
    const pl = pe.payload || {};
    const player = s.player;
    switch (pe.type) {
      case 'adventure':
        return Boolean(pl.adv && pl.adv.title && Array.isArray(pl.adv.choices));
      case 'ambush':
        return Boolean(pl.robberId && isNpcAlive(GameEngine.getNpcById(pl.robberId)));
      case 'draft':
      case 'sect_draft': {
        if (!player.sectId) return false;
        const pSect = GameEngine.getSect(player.sectId);
        if (!pSect || !pSect.alive) return false;
        if (pl.sectId && pl.sectId !== player.sectId) return false;
        if (pl.atkSectId && pl.defSectId && player.sectId !== pl.atkSectId && player.sectId !== pl.defSectId) return false;
        if (pl.enemySectId) {
          const es = GameEngine.getSect(pl.enemySectId);
          if (!es || !es.alive) return false;
        }
        return true;
      }
      case 'desperate_siege': {
        if (!player.sectId) return false;
        const pSect = GameEngine.getSect(player.sectId);
        const a = GameEngine.getSect(pl.atkSectId);
        const d = GameEngine.getSect(pl.defSectId || player.sectId);
        return Boolean(pSect && pSect.alive && a && a.alive && d && d.alive && player.sectId === d.id);
      }
      case 'ai_surrender': {
        const ts = GameEngine.getSect(pl.sectId);
        return Boolean(ts && ts.alive);
      }
      case 'tourney':
      case 'sect_tournament': {
        if (!player.sectId) return false;
        const ts = GameEngine.getSect(player.sectId);
        if (!ts || !ts.alive) return false;
        if (pl.sectId && pl.sectId !== player.sectId) return false;
        if (pl.mode !== 'host' && (!pl.opponentId || !isNpcAlive(GameEngine.getNpcById(pl.opponentId)))) return false;
        return true;
      }
      case 'bounty':
        return Boolean(pl.hunterId && isNpcAlive(GameEngine.getNpcById(pl.hunterId)));
      case 'secret_conflict':
        return Boolean(!pl.visitorId || isNpcAlive(GameEngine.getNpcById(pl.visitorId)));
      case 'ultimatum':
      case 'sect_ultimatum': {
        if (!player.sectId) return false;
        const pSect = GameEngine.getSect(player.sectId);
        const ks = GameEngine.getSect(pl.killerSectId || player.sectId);
        const vs = GameEngine.getSect(pl.victimSectId);
        return Boolean(pSect && pSect.alive && ks && ks.alive && vs && vs.alive && ks.id === player.sectId);
      }
      case 'gate_defense': {
        if (!player.sectId) return false;
        const pSect = GameEngine.getSect(player.sectId);
        const os = GameEngine.getSect(pl.ownSectId || player.sectId);
        const pur = pl.pursuerId ? GameEngine.getNpcById(pl.pursuerId) : null;
        return Boolean(pSect && pSect.alive && os && os.alive && os.id === player.sectId && isNpcAlive(pur));
      }
      case 'proactive_master':
        return Boolean(pl.masterId && isNpcAlive(GameEngine.getNpcById(pl.masterId)));
      case 'proactive_apprentice':
        return Boolean(pl.candidateId && isNpcAlive(GameEngine.getNpcById(pl.candidateId)));
      case 'npc_visit':
        return Boolean(pl.npcId && isNpcAlive(GameEngine.getNpcById(pl.npcId)));
      case 'tribulation':
        return true;
      case 'harem_jealousy':
        return Boolean(pl.spouseAId && pl.spouseBId && isNpcAlive(GameEngine.getNpcById(pl.spouseAId)) && isNpcAlive(GameEngine.getNpcById(pl.spouseBId)));
      default:
        return false;
    }
  }

  function healExpiredPendingEvent(reasonText) {
    GameEngine.clearPendingEvent(false);
    GameEngine.saveToStorage();
    ui.eventModalShowingPending = false;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    UI.renderAll();
    const s = GameEngine.getState();
    if (s && s.player && !s.player.alive) {
      UI.showGameOverModal();
      return;
    }
    fn.showEventModal('待决事件已失效', `<p>${reasonText || '原事件关联宗门或修士已变故（如已脱离原宗、对方已故或战事已结），系统已自动清理并解除只读锁定，可继续正常推演。'}</p>`);
  }

  function assertEventModalOpenedOrHeal(fallbackReason) {
    const evModalEl = document.getElementById('event-modal');
    const evBodyEl = document.getElementById('event-modal-body');
    const isOpened = Boolean(
      evModalEl && evModalEl.classList.contains('open') &&
      evBodyEl && typeof evBodyEl.innerHTML === 'string' && evBodyEl.innerHTML.trim().length > 0
    );
    if (!isOpened) {
      healExpiredPendingEvent(fallbackReason);
      return false;
    }
    return true;
  }

  function forceClearPendingEvent() {
    GameEngine.clearPendingEvent(false);
    GameEngine.saveToStorage();
    ui.eventModalShowingPending = false;
    ui.currentEventModalKind = null;
    ui.modalReturnStack = [];
    UI.closeModal('settings-modal');
    UI.closeModal('event-modal', true);
    UI.renderAll();
    const s = GameEngine.getState();
    if (s && s.player && !s.player.alive) {
      UI.showGameOverModal();
      return;
    }
    fn.showEventModal('已强制清理卡死事件', '<p>已清空挂起事件并解除只读锁定，可继续正常推演。</p>');
  }

  function reopenPendingEvent() {
    const pe = GameEngine.getPendingEvent ? GameEngine.getPendingEvent() : null;
    if (!pe) { fn.renderPendingEventBanner(); return; }
    const s = GameEngine.getState();
    if (s && s.player && !s.player.alive) {
      GameEngine.clearPendingEvent(false);
      GameEngine.saveToStorage();
      ui.eventModalShowingPending = false;
      UI.showGameOverModal();
      return;
    }
    if (!validatePendingEventPayload(pe)) {
      healExpiredPendingEvent();
      return;
    }
    const p = pe.payload || {};
    const evModalEl = document.getElementById('event-modal');
    const evBodyEl = document.getElementById('event-modal-body');
    if (evModalEl) evModalEl.classList.remove('open');
    if (evBodyEl) evBodyEl.innerHTML = '';
    try {
      switch (pe.type) {
        case 'adventure': fn.showAdventureModal(p.adv, p.elapsedYears || null); break;
        case 'ambush': fn.showWealthAmbushModal(p); break;
        case 'draft':
        case 'sect_draft': fn.showSectDraftModal(p); break;
        case 'desperate_siege': fn.showDesperateSiegeModal(p); break;
        case 'ai_surrender': fn.showAiSurrenderModal(p); break;
        case 'tourney':
        case 'sect_tournament': fn.showSectTournamentModal(p); break;
        case 'bounty': fn.showBountyModal(p); break;
        case 'secret_conflict': fn.showSecretConflictModal(p); break;
        case 'ultimatum':
        case 'sect_ultimatum': fn.showSectUltimatumModal(p); break;
        case 'gate_defense': fn.showGateDefenseModal(p); break;
        case 'proactive_master': fn.showProactiveMasterModal(p); break;
        case 'proactive_apprentice': fn.showProactiveApprenticeModal(p); break;
        case 'npc_visit': {
          const visitNpc = p.npcId ? GameEngine.getNpcById(p.npcId) : null;
          const visitFoe = p.foeId ? GameEngine.getNpcById(p.foeId) : null;
          fn.showNpcVisitModal({ ...p, npc: visitNpc, foe: visitFoe });
          break;
        }
        case 'tribulation': fn.showMinorTribulationModal(p); break;
        case 'harem_jealousy': fn.showHaremJealousyModal(p); break;
        default: healExpiredPendingEvent(); return;
      }
    } catch (err) {
      console.error(err);
      healExpiredPendingEvent('恢复待决事件弹窗时发生异常，系统已自动清理并解除只读锁定。');
      return;
    }
    assertEventModalOpenedOrHeal();
  }

  function onExportSave() {
    const json = GameEngine.exportSaveJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `xiuxian_save_y${GameEngine.getState().year}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function onTriggerImport() {
    const input = document.getElementById('import-save-input');
    input.value = '';
    input.click();
  }

  function handleImportFile(evt) {
    const file = evt.target.files && evt.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = GameEngine.importSaveJson(reader.result);
      if (res.ok) {
        UI.closeModal('save-slots-modal');
        fn.enterGameView();
      }
      fn.showEventModal(res.ok ? '导入存档成功' : '导入存档失败', `<p>${res.msg}</p>`);
    };
    reader.readAsText(file);
  }

  function setTileFactionFilter(filterKey) {
    ui.tileFactionFilter = filterKey || 'all';
    fn.renderTileDetail(true);
  }

  function toggleFactionGroup(gKey, wasOpen) {
    ui.collapsedFactionGroups[gKey] = Boolean(wasOpen);
    fn.renderTileDetail(false);
  }

  function toggleExpandFactionGroup(gKey) {
    ui.expandedFactionGroups[gKey] = !ui.expandedFactionGroups[gKey];
    fn.renderTileDetail(false);
  }

  function onUpgradeSectArray(sectId, repairOnly = false) {
    const res = GameEngine.upgradeSectArray(sectId, repairOnly);
    UI.renderAll();
    fn.showEventModal(res.ok ? (repairOnly ? '重筑护山大阵' : '护山大阵升级') : '操作失败', `<p>${res.msg}</p>`);
  }

  function onUpgradeTileVein(regionId, tileIndex) {
    const res = GameEngine.upgradeTileVein(regionId, tileIndex);
    UI.renderAll();
    fn.showEventModal(res.ok ? '地脉开垦成功' : '无法开垦', `<p>${res.msg}</p>`);
  }

  function onRestockSectVault(pillKey) {
    const res = GameEngine.leaderRestockSectVault(pillKey, 1);
    UI.renderAll();
    if (!res.ok) fn.showEventModal('补库失败', `<p>${res.msg}</p>`);
    else fn.showEventModal('掌门补库成功', `<p>${res.msg}</p>`);
  }

  function onRecruitRogue(npcId) {
    const res = GameEngine.recruitRogueToSect(npcId);
    if (res.ok) UI.closeModal('npc-modal');
    UI.renderAll();
    fn.showEventModal(res.ok ? '礼聘入宗成功' : '礼聘受阻', `<p>${res.msg}</p>`);
  }

  function setBagFilter(filter) {
    ui.bagFilter = filter || 'all';
    UI.openBagModal();
  }

  function setMarketSubTab(tab) {
    ui.marketSubTab = tab || 'pills';
    fn.renderTileDetail(true);
  }

  function setSectSubTab(tab) {
    ui.sectSubTab = tab || 'overview';
    ui.sectPage = 1;
    fn.renderTileDetail(true);
  }

  function setSectMemberSort(sortBy) {
    ui.sectMemberSort = sortBy || 'role';
    ui.sectPage = 1;
    fn.renderTileDetail(false);
  }

  function setSectMemberFilter(filterKey) {
    ui.sectMemberFilter = filterKey || 'all';
    ui.sectPage = 1;
    fn.renderTileDetail(false);
  }

  function onSectMemberSearch(val) {
    ui.sectMemberSearch = val || '';
    ui.sectPage = 1;
    if (fn.renderSectMembersOnly) fn.renderSectMembersOnly();
    else fn.renderTileDetail(false);
  }

  function boot() {
    fn.initTheme();
    fn.initFontScale();
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', () => fn.applyFontScale(ui.fontScale));
    }
    document.querySelectorAll('.modal-backdrop').forEach(bd => {
      bd.addEventListener('click', (e) => {
        if (e.target !== bd) return;
        if (bd.id === 'gameover-modal') return;
        if (bd.id === 'create-char-modal') {
          const cBtn = document.getElementById('create-close-btn');
          if (cBtn && cBtn.style.display === 'none') return;
        }
        UI.closeModal(bd.id);
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const openModals = Array.from(document.querySelectorAll('.modal-backdrop.open'));
      if (openModals.length === 0) return;
      openModals.sort((a, b) => (Number(b.style.zIndex || 1000)) - (Number(a.style.zIndex || 1000)));
      const topModal = openModals[0];
      if (topModal.id === 'gameover-modal' && GameEngine.getState() && GameEngine.getState().player && !GameEngine.getState().player.alive) return;
      if (topModal.id === 'create-char-modal') {
        const cBtn = document.getElementById('create-close-btn');
        if (cBtn && cBtn.style.display === 'none') return;
      }
      UI.closeModal(topModal.id);
    });
    UI.showTitleScreen();
  }


  Object.assign(UI, { onContinueAutoSave, onSaveToSlot, onLoadFromSlot, onDeleteSlot, startNewReincarnation, confirmCreateChar, onIntelSearch, onConfirmHeir, onChooseAdventure, onConfirmFoundSect, onEnterSecretRealm, onConfirmSecretLayer, onChooseSecretConflict, onChooseAmbush, onChooseDraft, onChooseTournamentHost, onChooseTribulation, onChooseTournament, onChooseBounty, onChooseXisui, handleStepOutcome, jumpToTile, focusPlayerTile, onChooseChildZhuazhou, onChooseHaremJealousy, onAcceptBounty, onDoubleCultivate, onClaimSectMission, onExecuteSectMission, onTurnInSectMission, onCombineSuixiShards, onAdjustHallRatio, onUpgradeHall, onProposeHall, onGiftItemToNpc, onTalkNpc, onSparNpc, onTeachDisciple, onToggleCompanion, onMoveToTile, onConfirmLeaveExpeditionAndMove, onTeleport, onConfirmLeaveExpeditionAndTeleport, onPassOneYear, onSeclude, onSmartSeclusion, onChallengeSaintChild, onExecuteSectTask, onExchangeContribution, onExchangeContributionToStones, onUpdateRecruitPolicy, onDemandVassal, onOfferVassal, onDeclareIndependence, onBuyMilitaryAccess, onRewindYears, onDonateStonesToSect, onDonateItemToSect, onTakeSectLeadership, onExpeditionClaim, onNaturalBreakthrough, onGiftNpc, onBecomeApprentice, onTakeApprentice, onMarryNpc, onEngageNpc, onResolveAiSurrender, onChooseDesperateSiege, onSeekDao, onProposePeace, onProposeAlliance, onBreakAlliance, onLevyVassalGenius, onUpgradeTileArray, onInjectSectStones, onConfirmInjectSectStones, onToggleSectAutoRestock, onAbdicateLeadership, onExpelDisciple, onBuyIntel, onBuySectIntel, onJoinSect, onLeaveSect, onClaimTile, onSectWar, onBuyPill, onBuyMarketEquip, onEquipFromBag, onUnequip, onSellFromBag, onSellAllBag, onExploreWilderness, onUseWenmaiPill, onRentCave, onCancelCaveRental, onCommissionCraft, onCompleteRogueTask, onUpdateDispatchSelection, onConfirmDispatchExpedition, onRecallExpedition, onConfirmGarrisonTransfer, onChooseGateDefense, onShowWarReportByIdx, onReplayBattleLog, onCloseWarReportModal, onChooseSectUltimatum, onChooseProactiveMaster, onChooseProactiveApprentice, onChooseNpcVisit, forceClearPendingEvent, reopenPendingEvent, onExportSave, onTriggerImport, handleImportFile, setBagFilter, setMarketSubTab, setSectSubTab, setSectMemberSort, setSectMemberFilter, onSectMemberSearch, setTileFactionFilter, toggleFactionGroup, toggleExpandFactionGroup, onUpgradeSectArray, onUpgradeTileVein, onRestockSectVault, onRecruitRogue, boot });

})(window.GameUI);

GameUI.boot();
