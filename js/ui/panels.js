/**
 * =========================================================================
 * 标题扉页、创角存档入口、左/中栏舆图名录编年与手机栏渲染 (js/ui/panels.js)
 * =========================================================================
 */
(function (UI) {
  const ui = UI._ui;
  const fn = UI._fn;

  // ================= 标题界面 & 多槽位存档管理 =================
  function showTitleScreen() {
    ui.inGame = false;
    document.getElementById('title-screen').style.display = 'flex';
    document.getElementById('app-container').style.display = 'none';
    const epigrams = GameConfig.TITLE_EPIGRAMS;
    document.getElementById('title-epigram').textContent = epigrams[GameUtils.randInt(0, epigrams.length - 1)];

    const autoMeta = GameEngine.getAutoSaveMeta();
    document.getElementById('title-menu').innerHTML = `
      <button class="btn btn-primary title-btn" onclick="GameUI.onContinueAutoSave()" ${!autoMeta ? 'disabled' : ''}>
        <div style="width:100%;">
          <div>继续上次仙途</div>
          <span class="title-btn-meta">${autoMeta ? `${GameUtils.escapeHtml(autoMeta.name)} · ${autoMeta.realmText} · 天元 ${autoMeta.year} 年` : '暂无自动存档'}</span>
        </div>
      </button>
      <button class="btn btn-jade title-btn" onclick="GameUI.openCreateCharModal(true)">开启新仙途</button>
      <button class="btn title-btn" onclick="GameUI.openHallOfFameModal()">万古仙碑 · 历代大能名录</button>
      <button class="btn title-btn" onclick="GameUI.openSaveSlotsModal(false)">存档管理（3 个手动槽位）</button>
      <button class="btn title-btn" onclick="GameUI.onTriggerImport()">导入本地存档 (.json)</button>
    `;
  }

  function openHallOfFameModal() {
    const records = GameEngine.getHallOfFame();
    fn.showEventModal('万古仙碑 · 九州传奇殿堂', records.length === 0
      ? '<p class="muted-note">万古仙碑尚无铭刻。凡渡劫飞升或以元婴及以上境界陨落之修仙者，皆将自动镌刻道号于此，永世不随轮回磨灭。</p>'
      : `<div style="display:flex; flex-direction:column; gap:7px; max-height:360px; overflow-y:auto;">
          ${records.map((r, i) => `
            <div class="slot-card" style="margin-bottom:0;">
              <div>
                <strong style="color:${r.ascended ? 'var(--gold-bright)' : 'var(--violet-text)'};">#${i + 1} ${GameUtils.escapeHtml(r.name)}</strong>
                <span class="tag ${r.ascended ? 'tag-gold' : ''}" style="margin-left:5px;">${r.realmText}</span>
                <div style="font-size:0.8846rem; color:var(--text-secondary); margin-top:2px;">
                  ${r.rootName} · ${(() => { const hs = (r.sectName && r.sectName !== '散修') ? GameEngine.findSectByName(r.sectName) : null; return hs ? fn.renderSectLink(hs) : GameUtils.escapeHtml(r.sectName); })()} · 巅峰战力 ${GameUtils.formatNumber(r.maxPower)}
                </div>
                <div class="muted-note">天元 ${r.year} 年（寿 ${r.age} 岁） · ${GameUtils.escapeHtml(r.outcome)}</div>
              </div>
            </div>
          `).join('')}
        </div>`
    );
  }

  function enterGameView() {
    ui.inGame = true;
    document.getElementById('title-screen').style.display = 'none';
    document.getElementById('app-container').style.display = 'flex';
    const s = GameEngine.getState();
    if (s && s.player && s.player.alive) {
      UI.closeModal('gameover-modal', true);
    }
    renderAll();
    if (s && s.player && !s.player.alive) {
      UI.showGameOverModal();
      return;
    }
    if (fn.hasPendingEvent()) {
      UI.reopenPendingEvent();
    }
  }

  function openSaveSlotsModal(allowSave = true) {
    const slots = GameEngine.getSaveSlotsMeta();
    document.getElementById('save-slots-body').innerHTML = `
      <p class="muted-note" style="margin-bottom:10px;">
        ${allowSave ? '可保存当前仙途至任意槽位，或读取/删除已有存档。' : '选择已有手动槽位读取仙途进度。'}
      </p>
      ${slots.map(s => `
        <div class="slot-card">
          <div>
            <strong style="color:var(--gold-bright);">槽位 ${s.slot}</strong>
            ${s.info
              ? `<div style="font-size:0.9615rem; margin-top:2px;"><b>${GameUtils.escapeHtml(s.info.name)}</b> · ${s.info.realmText} · ${s.info.regionName}（第${s.info.year}年）</div>
                 <div class="muted-note">保存时间：${s.info.savedAt || '-'}</div>`
              : `<div class="muted-note" style="margin-top:2px;">空槽位</div>`}
          </div>
          <div style="display:flex; gap:5px; flex-shrink:0;">
            ${allowSave ? `<button class="btn btn-sm btn-primary" onclick="GameUI.onSaveToSlot(${s.slot})">保存</button>` : ''}
            <button class="btn btn-sm btn-jade" onclick="GameUI.onLoadFromSlot(${s.slot})" ${!s.info ? 'disabled' : ''}>读取</button>
            <button class="btn btn-sm btn-danger" onclick="GameUI.onDeleteSlot(${s.slot})" ${!s.info ? 'disabled' : ''}>删除</button>
          </div>
        </div>
      `).join('')}
    `;

    document.getElementById('save-slots-footer').innerHTML = `
      ${allowSave ? `<button class="btn btn-sm" onclick="GameUI.onExportSave()">导出 .json</button>` : ''}
      ${allowSave ? `<button class="btn btn-sm" onclick="GameUI.onTriggerImport()">导入 .json</button>` : ''}
      ${allowSave ? `<button class="btn btn-sm btn-danger" onclick="GameUI.closeModal('save-slots-modal'); GameUI.showTitleScreen();">返回标题画面</button>` : ''}
      <button class="btn btn-sm" onclick="GameUI.closeModal('save-slots-modal')">关闭</button>
    `;
    UI.openModal('save-slots-modal');
  }

  // ================= 自由创角 =================
  function pickLowestTierRegionId(regions) {
    if (!regions || regions.length === 0) return 'region_0';
    const sorted = [...regions].sort((a, b) => a.regionTier - b.regionTier);
    return sorted[0].id;
  }

  function initDraftChar(isRandom = false, rerollWorld = true, keepGender = null) {
    if (!ui.draftRegions || rerollWorld) {
      ui.draftRegions = GameEngine.rollRegionConfigs();
    }
    const rolled = GameEngine.createSpiritRoot(null);
    const pickedGender = keepGender || (isRandom ? (Math.random() < 0.5 ? 'male' : 'female') : ((ui.draftChar && ui.draftChar.gender) || 'male'));
    ui.draftChar = {
      gender: pickedGender,
      name: GameUtils.genName(pickedGender),
      rootTier: isRandom ? rolled.tier : 'zhen',
      physique: isRandom ? Number(GameUtils.randFloat(0.85, 1.25).toFixed(2)) : 1.00,
      morality: isRandom ? GameUtils.randInt(-40, 40) : 0,
      spiritStones: isRandom ? GameUtils.randInt(20, 120) : 50,
      startRegionId: pickLowestTierRegionId(ui.draftRegions),
      difficultyMode: (ui.draftChar && ui.draftChar.difficultyMode) || 'ruthless'
    };
  }

  function openCreateCharModal(allowCancel = true) {
    fn.forceCloseAllOpenModals();
    if (!allowCancel) UI.closeModal('gameover-modal', true);
    initDraftChar(ui.createMode === 'random', true);
    document.getElementById('create-close-btn').style.display = allowCancel ? 'block' : 'none';
    renderCreateCharModal();
    UI.openModal('create-char-modal');
  }

  function setCreateMode(mode) {
    ui.createMode = mode;
    if (mode === 'random') initDraftChar(true, false, ui.draftChar ? ui.draftChar.gender : null);
    renderCreateCharModal();
  }

  function setDraftGender(gender) {
    if (!ui.draftChar) return;
    const g = gender === 'female' ? 'female' : 'male';
    ui.draftChar.gender = g;
    if (ui.createMode === 'random') {
      ui.draftChar.name = GameUtils.genName(g);
    }
    renderCreateCharModal();
  }

  function rerollDraftName() {
    if (!ui.draftChar) return;
    ui.draftChar.name = GameUtils.genName(ui.draftChar.gender || 'male');
    renderCreateCharModal();
  }

  function randomizeDraft() {
    initDraftChar(true, false);
    renderCreateCharModal();
  }

  function rerollDraftRegions() {
    ui.draftRegions = GameEngine.rollRegionConfigs();
    if (ui.draftChar) ui.draftChar.startRegionId = pickLowestTierRegionId(ui.draftRegions);
    renderCreateCharModal();
  }

  function updateDraft(field, val) {
    if (!ui.draftChar) return;
    ui.draftChar[field] = val;
    if (field === 'physique') { const el = document.getElementById('draft-phy-val'); if (el) el.textContent = Number(val).toFixed(2) + '×'; }
    else if (field === 'morality') { const el = document.getElementById('draft-mor-val'); if (el) el.textContent = `${val} (${GameUtils.getMoralityTag(Number(val))})`; }
    else if (field === 'spiritStones') { const el = document.getElementById('draft-stone-val'); if (el) el.textContent = GameUtils.formatNumber(val); }
  }

  function renderCreateCharModal() {
    if (!ui.draftRegions) ui.draftRegions = GameEngine.rollRegionConfigs();
    const rootCfg = GameConfig.SPIRIT_ROOTS[ui.draftChar.rootTier];
    document.getElementById('create-char-body').innerHTML = `
      <div class="action-row" style="margin-bottom:12px;">
        <button class="btn ${ui.createMode === 'random' ? 'btn-primary' : ''}" onclick="GameUI.setCreateMode('random')">🎲 随机/平衡模式</button>
        <button class="btn ${ui.createMode === 'custom' ? 'btn-primary' : ''}" onclick="GameUI.setCreateMode('custom')">✍️ 完全自由模式</button>
      </div>
      ${ui.createMode === 'random' ? `
        <div style="margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;">
          <span class="muted-note">随机生成凡人出身与灵根，体验真实随机仙途。</span>
          <button class="btn btn-sm btn-jade" onclick="GameUI.randomizeDraft()">重新随机一组</button>
        </div>
      ` : ''}
      <div class="form-group">
        <label class="form-label"><span>道友性别</span></label>
        <div class="action-row">
          <button class="btn ${ui.draftChar.gender !== 'female' ? 'btn-primary' : ''}" onclick="GameUI.setDraftGender('male')"><span class="gender-male">♂</span> 男修</button>
          <button class="btn ${ui.draftChar.gender === 'female' ? 'btn-primary' : ''}" onclick="GameUI.setDraftGender('female')"><span class="gender-female">♀</span> 女修</button>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">
          <span>道号 / 姓名</span>
          <button class="btn btn-sm" style="padding:1px 7px; font-size:0.8462rem;" onclick="GameUI.rerollDraftName()">🎲 随机姓名</button>
        </label>
        <input class="input-field" type="text" maxlength="10" value="${GameUtils.escapeHtml(ui.draftChar.name)}" oninput="GameUI.updateDraft('name', this.value)" ${ui.createMode === 'random' ? 'readonly' : ''} />
      </div>
      <div class="form-group">
        <label class="form-label"><span>灵根品级</span><span style="color:${fn.getRootColor(rootCfg.tier)}">${rootCfg.name}</span></label>
        <select class="select-field" onchange="GameUI.updateDraft('rootTier', this.value); GameUI.renderCreateCharModal();" ${ui.createMode === 'random' ? 'disabled' : ''}>
          ${Object.values(GameConfig.SPIRIT_ROOTS).map(r => `
            <option value="${r.tier}" ${ui.draftChar.rootTier === r.tier ? 'selected' : ''}>
              ${r.name}（修炼×${r.cultMult} · 战力×${r.combatMult} · 基础破境${Math.round(r.baseBreak * 100)}%）
            </option>
          `).join('')}
        </select>
        <div class="muted-note" style="margin-top:3px;">${rootCfg.desc}</div>
      </div>
      <div class="form-group">
        <label class="form-label"><span>初始体质倍率</span><span id="draft-phy-val" style="color:var(--gold-bright)">${Number(ui.draftChar.physique).toFixed(2)}×</span></label>
        <input type="range" min="0.80" max="1.50" step="0.01" style="width:100%;" value="${ui.draftChar.physique}" oninput="GameUI.updateDraft('physique', Number(this.value))" ${ui.createMode === 'random' ? 'disabled' : ''} />
      </div>
      <div class="form-group">
        <label class="form-label"><span>初始善恶值</span><span id="draft-mor-val">${ui.draftChar.morality} (${GameUtils.getMoralityTag(ui.draftChar.morality)})</span></label>
        <input type="range" min="-100" max="100" step="1" style="width:100%;" value="${ui.draftChar.morality}" oninput="GameUI.updateDraft('morality', Number(this.value))" ${ui.createMode === 'random' ? 'disabled' : ''} />
      </div>
      <div class="form-group">
        <label class="form-label"><span>初始灵石 (0 ~ 2000)</span><span id="draft-stone-val" style="color:var(--jade-text)">${GameUtils.formatNumber(ui.draftChar.spiritStones)}</span></label>
        <input type="range" min="0" max="2000" step="10" style="width:100%;" value="${ui.draftChar.spiritStones}" oninput="GameUI.updateDraft('spiritStones', Number(this.value))" ${ui.createMode === 'random' ? 'disabled' : ''} />
      </div>
      <div class="form-group">
        <label class="form-label">
          <span>出生大洲（本世全随机生成）</span>
          <button class="btn btn-sm" style="padding:1px 7px; font-size:0.8462rem;" onclick="GameUI.rerollDraftRegions()">重随四大洲</button>
        </label>
        <select class="select-field" onchange="GameUI.updateDraft('startRegionId', this.value)">
          ${ui.draftRegions.map(r => `<option value="${r.id}" ${ui.draftChar.startRegionId === r.id ? 'selected' : ''}>${r.name} — ${r.subtitle}</option>`).join('')}
        </select>
      </div>
      <div class="form-group" style="margin-bottom:0;">
        <label class="form-label"><span>世道险恶度</span></label>
        <select class="select-field" onchange="GameUI.updateDraft('difficultyMode', this.value)">
          <option value="ruthless" ${ui.draftChar.difficultyMode === 'ruthless' ? 'selected' : ''}>⚔️ 弱肉强食 [默认]（含怀璧伏击、宗门征召、大比、命定宿敌）</option>
          <option value="peaceful" ${ui.draftChar.difficultyMode === 'peaceful' ? 'selected' : ''}>🌿 清修推演（关闭随机截道与强制宿敌压迫事件）</option>
        </select>
      </div>
    `;
    document.getElementById('create-char-footer').innerHTML =
      `<button class="btn btn-primary" onclick="GameUI.confirmCreateChar()">踏入仙途</button>`;
  }

  // ================= 页签与渲染 =================
  function switchCenterTab(tab) {
    ui.centerTab = tab;
    document.getElementById('tab-map-btn').classList.toggle('active', tab === 'map' || tab === 'logs');
    document.getElementById('tab-rogue-btn').classList.toggle('active', tab === 'rogue');
    document.getElementById('tab-chronicle-btn').classList.toggle('active', tab === 'chronicle');
    const tabRankBtn = document.getElementById('tab-ranking-btn');
    if (tabRankBtn) tabRankBtn.classList.toggle('active', tab === 'ranking');
    document.querySelectorAll('#mobile-center-tabs .sub-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.mtab === tab));
    const mapViewEl = document.getElementById('map-view');
    if (mapViewEl) {
      mapViewEl.style.display = (tab === 'map' || tab === 'logs') ? 'flex' : 'none';
      mapViewEl.classList.toggle('mobile-logs-only', tab === 'logs');
      mapViewEl.classList.toggle('mobile-map-only', tab !== 'logs');
    }
    document.getElementById('rogue-view').style.display = tab === 'rogue' ? 'flex' : 'none';
    document.getElementById('chronicle-view').style.display = tab === 'chronicle' ? 'flex' : 'none';
    const rankViewEl = document.getElementById('ranking-view');
    if (rankViewEl) rankViewEl.style.display = tab === 'ranking' ? 'flex' : 'none';
    const viewId = (tab === 'map' || tab === 'logs') ? 'map-view' : (tab === 'rogue' ? 'rogue-view' : (tab === 'ranking' ? 'ranking-view' : 'chronicle-view'));
    const viewEl = document.getElementById(viewId);
    if (viewEl) {
      viewEl.classList.remove('anim-fade-in');
      void viewEl.offsetWidth;
      viewEl.classList.add('anim-fade-in');
    }
    renderCenterPanel();
  }

  function switchLeftTab(tab) {
    ui.leftTab = tab;
    renderLeftPanel(true);
  }

  function switchRightTab(tab) {
    ui.rightTab = tab;
    fn.renderTileDetail(true);
  }

  function switchToPlayerSectTab() {
    const s = GameEngine.getState();
    if (!s || !s.player || !s.player.sectId) return;
    const pSect = GameEngine.getSect(s.player.sectId);
    if (pSect && pSect.alive) {
      s.viewRegionId = pSect.regionId;
      s.selectedTileIndex = pSect.homeTileIndex;
    }
    ui.rightTab = 'sect';
    ui.sectPage = 1;
    if (ui.centerTab !== 'map') switchCenterTab('map');
    else renderCenterPanel();
    if (typeof window !== 'undefined' && window.innerWidth < 1024) { ui.mobileSheet = 'inspector'; renderMobileBars(); }
  }

  function setTileNpcPage(page) {
    ui.tileNpcPage = Math.max(1, page);
    fn.renderTileDetail();
  }

  function switchRegion(regionId) {
    const s = GameEngine.getState();
    s.viewRegionId = regionId;
    s.selectedTileIndex = 0;
    const tile = GameEngine.getTile(regionId, 0);
    if (!(ui.rightTab === 'sect' && tile && tile.type === 'sect')) ui.rightTab = 'facility';
    ui.tileNpcPage = 1;
    ui.sectPage = 1;
    renderCenterPanel();
  }

  function setLogFilter(filter) {
    ui.logFilter = filter;
    document.querySelectorAll('#log-filters .filter-btn[data-filter]').forEach(btn => btn.classList.toggle('active', btn.dataset.filter === filter));
    renderLogs();
  }

  function toggleLogMajorOnly() {
    ui.logMajorOnly = !ui.logMajorOnly;
    const btn = document.getElementById('log-major-btn');
    if (btn) btn.classList.toggle('active', ui.logMajorOnly);
    renderLogs();
  }

  function setChronicleRegion(rId) {
    ui.chronicleRegionFilter = rId;
    renderChronicles();
  }

  function renderLeftPanel(animateTab = false) {
    const s = GameEngine.getState();
    if (!s) return;
    const p = s.player;
    const leftBodyEl = document.getElementById('left-panel-body');
    const prevScroll = leftBodyEl ? leftBodyEl.scrollTop : 0;
    document.getElementById('header-year-badge').textContent = `天元 ${s.year} 年`;

    const sect = p.sectId ? GameEngine.getSect(p.sectId) : null;
    const affiliationHtml = sect
      ? `${fn.renderSectLink(sect)} · ${p.role}`
      : '散修';
    const power = GameEngine.calcCombatPower(p);
    const maxExp = GameConfig.REALMS[p.realmIndex].expPerSub;
    const isBottleneck = p.subStage === 3;
    const isMaxRealm = p.realmIndex === GameConfig.REALMS.length - 1 && isBottleneck;
    const pct = isBottleneck ? 100 : Math.min(100, Math.round((p.exp / maxExp) * 100));
    const remLife = p.lifespan - p.age;
    const curRegionCfg = GameEngine.getRegionConfig(p.regionId);
    const curTile = GameEngine.getTile(p.regionId, p.tileIndex);
    const backlash = GameEngine.isFabaoBacklash(p, p.fabao);
    const curPojingKey = GameEngine.getPojingKeyForRealm(p.realmIndex);
    const curPojingCount = GameEngine.getPojingCount(p, p.realmIndex);
    const breakRate = Math.round(GameEngine.getBreakthroughRate(p, curPojingCount > 0) * 100);
    const foundCheck = GameEngine.canPlayerFoundSect();
    const hostileList = s.sects.filter(x => x.alive && x.affinity < -30);
    const upkeepInfo = GameEngine.getPlayerUpkeepInfo();
    const storageErr = GameEngine.getLastStorageError();
    const insight = p.combatInsight || 0;
    const rivalNpc = p.fatedRivalId ? GameEngine.getNpcById(p.fatedRivalId) : null;

    const spouseIds = (p.relations.spouseIds && p.relations.spouseIds.length > 0 ? p.relations.spouseIds : (p.relations.spouseId ? [p.relations.spouseId] : []));
    const aliveSpouses = spouseIds.map(id => GameEngine.getNpcById(id)).filter(Boolean);
    const maxSpouses = GameEngine.getPlayerMaxSpouses(p);
    const spouseBonusPct = aliveSpouses.length > 0 ? Math.min(30, 15 + (aliveSpouses.length - 1) * 4) : 0;
    const callCooldownRem = Math.max(0, 8 - (s.year - (p.lastCallHelpYear !== undefined ? p.lastCallHelpYear : -20)));
    const callCandCount = GameEngine.getCallForHelpCandidates().length;
    const isSaint = sect && sect.saintChildId === 'player';
    const gfMatched = Boolean(p.gongfa && GameEngine.isItemElementMatched(p, p.gongfa));
    const fbMatched = Boolean(p.fabao && GameEngine.isItemElementMatched(p, p.fabao));
    const gfGap = p.gongfa ? GameEngine.getGongfaTierGap(p, p.gongfa) : 0;
    const compSummary = GameEngine.getCompanionCombatSummary(p);
    const gateCheck = isBottleneck ? GameEngine.getBreakthroughGateCheck(p) : { ok: true, missing: [], daoMarksCost: 0 };
    const masterObj = p.relations.masterId ? GameEngine.getNpcById(p.relations.masterId) : null;
    const masterActive = Boolean(masterObj && masterObj.realmIndex > p.realmIndex);
    const tribYearsLeft = (p.realmIndex >= 4 && p.nextTribulationYear) ? Math.max(0, p.nextTribulationYear - s.year) : null;
    const proj = GameEngine.getPlayerYearlyProjection ? GameEngine.getPlayerYearlyProjection() : { stoneIncome: 0, upkeepCost: 0, netStones: 0, expGain: 0, pausedBottleneck: isBottleneck, julingBonusPct: 0 };
    const rawArch = GameEngine.getPlayerArchivedRelations ? GameEngine.getPlayerArchivedRelations() : { masterIds: [], apprenticeIds: [], spouseIds: [], childIds: [] };
    const mapArchId = (id) => {
      const m = GameEngine.getNpcMemorial ? GameEngine.getNpcMemorial(id) : null;
      return { id, name: m ? m.name : GameEngine.getEntityDisplayName(id), realmText: m ? m.realmText : '', deathYear: m ? m.deathYear : '' };
    };
    const archived = {
      master: (rawArch.masterIds || []).length > 0 ? mapArchId(rawArch.masterIds[rawArch.masterIds.length - 1]) : null,
      apprentices: (rawArch.apprenticeIds || []).map(mapArchId),
      spouses: (rawArch.spouseIds || []).map(mapArchId),
      children: (rawArch.childIds || []).map(mapArchId)
    };
    const archivedDeadCount = (rawArch.masterIds || []).length + archived.apprentices.length + archived.spouses.length + archived.children.length;
    const aliveApps = (p.relations.apprenticeIds || []).map(id => GameEngine.getNpcById(id)).filter(Boolean);
    const personalVassals = s.sects.filter(x => x.alive && x.suzerainId === 'player');
    const upkeepLabel = upkeepInfo.pausedBottleneck
      ? ' (瓶颈停修免耗)'
      : (upkeepInfo.actual > 0 ? ` (折算耗${upkeepInfo.actual}/年)` : '');
    const mySectBtn = document.getElementById('btn-my-sect-tab');
    if (mySectBtn) mySectBtn.style.display = sect && sect.alive ? 'inline-flex' : 'none';

    const leftTabsHtml = `
      <div class="sub-tab-bar">
        <button class="sub-tab-btn ${ui.leftTab === 'main' ? 'active' : ''}" onclick="GameUI.switchLeftTab('main')">道途</button>
        <button class="sub-tab-btn ${ui.leftTab === 'status' ? 'active' : ''}" onclick="GameUI.switchLeftTab('status')">状态${(p.activeMissions || []).length + (p.activeBounties || []).length > 0 ? ` (${(p.activeMissions || []).length + (p.activeBounties || []).length})` : ''}</button>
        <button class="sub-tab-btn ${ui.leftTab === 'clan' ? 'active' : ''}" onclick="GameUI.switchLeftTab('clan')">家族${aliveSpouses.length + (p.children || []).length + (p.childNpcIds || []).length + archivedDeadCount > 0 ? ` (${aliveSpouses.length + (p.children || []).length + (p.childNpcIds || []).length})` : ''}</button>
      </div>
    `;

    let tabContentHtml = '';
    if (ui.leftTab === 'main') {
      tabContentHtml = `
        <div class="left-main-wrap">
          <div class="hero-head">
            <div class="hero-name-row">
              <span class="hero-name">${fn.renderPlayerLink(p.name)}${fn.renderGenderBadge(p)}${isSaint ? ' <span class="tag tag-gold" style="padding:0 5px;">圣子</span>' : ''}</span>
              <span class="hero-affiliation">${affiliationHtml}</span>
            </div>
            <div class="hero-realm-line">
              <span>境界：<strong style="color:var(--gold-bright)">${GameUtils.formatRealm(p.realmIndex, p.subStage)}</strong></span>
              <span style="color:${remLife <= 5 ? 'var(--crimson-text)' : 'var(--text-secondary)'}">寿元 ${p.age}/${p.lifespan}年</span>
            </div>
            <div style="font-size:0.88rem; color:var(--text-secondary); margin-top:3px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px;">
              <span>所在：${fn.renderLocationLink(p.regionId, p.tileIndex, `${curRegionCfg.name} · ${curTile.name}`)}${curRegionCfg.inDecline ? '<span style="color:var(--crimson-text);">（衰微）</span>' : ''}</span>
              ${tribYearsLeft !== null ? `<span class="tag ${tribYearsLeft <= 50 ? 'tag-danger' : 'tag-warn'}">${p.realmIndex >= 6 ? '大天劫' : '小天劫'} ${tribYearsLeft}年</span>` : ''}
            </div>
            <div class="progress-wrap">
              <div class="progress-label">
                <span>${isMaxRealm ? '大乘大圆满 · 可渡劫飞升' : (isBottleneck ? `大圆满瓶颈 (破境 ${breakRate}%)` : '修为进度')}</span>
                <span>${isBottleneck ? '圆满' : `${p.exp} / ${maxExp}`}</span>
              </div>
              <div class="progress-bar"><div class="progress-fill ${isBottleneck ? 'bottleneck' : ''}" style="width:${pct}%"></div></div>
            </div>
            <div style="font-size:0.84rem; color:var(--text-secondary); margin-top:4px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:4px;">
              <span>年均：<b>${proj.pausedBottleneck ? '瓶颈待破' : `+${GameUtils.formatNumber(proj.expGain)}`}</b>${proj.julingBonusPct > 0 ? ` <span style="color:var(--cyan-text);">(+${proj.julingBonusPct}%)</span>` : ''}</span>
              <span>净灵石：<b style="color:${proj.netStones >= 0 ? 'var(--jade-text)' : 'var(--crimson-text)'}">${proj.netStones >= 0 ? '+' : ''}${GameUtils.formatNumber(proj.netStones)}/年</b></span>
            </div>
            ${(masterObj || aliveApps.length > 0) ? `
              <div style="font-size:0.84rem; color:var(--text-secondary); margin-top:2px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:4px;">
                <span>师尊：${masterObj ? fn.renderNpcInlineLink(masterObj) : (archived.master ? `<a href="javascript:void(0)" class="entity-link npc-link" onclick="GameUI.openMemorialModal('${archived.master.id}')">${GameUtils.escapeHtml(archived.master.name)}(逝)</a>` : '无')}</span>
                <span>亲传：${aliveApps.length}/3${aliveApps.length > 0 ? ` (${aliveApps.slice(0, 2).map(a => fn.renderNpcInlineLink(a)).join('、')}${aliveApps.length > 2 ? '…' : ''})` : ''}</span>
              </div>
            ` : ''}
          </div>

          <div class="left-primary-actions">
            <div class="action-row">
              <button class="btn btn-primary" onclick="GameUI.onPassOneYear()" ${!p.alive ? 'disabled' : ''}>过 1 年</button>
              <button class="btn btn-jade" onclick="GameUI.onSmartSeclusion()" ${!p.alive ? 'disabled' : ''}>闭关破层 / 疗伤</button>
            </div>
            <div class="action-row">
              <button class="btn ${isBottleneck ? 'btn-highlight-realm' : ''}" onclick="GameUI.onNaturalBreakthrough()" ${!p.alive || !isBottleneck ? 'disabled' : ''}>
                ${isMaxRealm ? '渡劫飞升' : (isBottleneck ? `冲关破境 (${breakRate}%)` : '冲关破境 (需圆满)')}
              </button>
              <button class="btn" onclick="GameUI.openBagModal()">储物袋 (${p.bag.length})</button>
            </div>
          </div>

          <div class="ledger-grid ledger-grid-compact">
            <div class="ledger-cell"><div class="stat-label">战力${p.injuredYears > 0 ? '(伤×0.5)' : ''}</div><div class="stat-value ${p.injuredYears > 0 ? 'danger' : 'gold'}">${GameUtils.formatNumber(power)}</div></div>
            <div class="ledger-cell"><div class="stat-label">灵石${upkeepLabel ? '·含耗' : ''}</div><div class="stat-value jade">${GameUtils.formatNumber(p.spiritStones)}</div></div>
            <div class="ledger-cell"><div class="stat-label">灵根</div><div class="stat-value" style="color:${fn.getRootColor(p.spiritRoot.tier)}; font-size:0.9rem;">${p.spiritRoot.name}</div></div>
            <div class="ledger-cell"><div class="stat-label">体质 / 感悟</div><div class="stat-value">${p.physique.toFixed(2)}× / <span style="color:${insight >= 60 ? 'var(--jade-text)' : (p.realmIndex >= 2 && insight < 20 ? 'var(--crimson-text)' : 'var(--gold-bright)')}">${insight}</span></div></div>
            <div class="ledger-cell"><div class="stat-label">善恶</div><div class="stat-value">${p.morality}</div></div>
            <div class="ledger-cell"><div class="stat-label">击杀 / 死敌</div><div class="stat-value ${p.kills > 0 ? 'danger' : ''}">${p.kills} / ${p.relations.enemyIds.length}</div></div>
          </div>

          <div class="equip-box equip-box-compact">
            <div class="equip-row"><span class="muted-note">主修功法</span><span class="equip-val ${p.gongfa ? `grade-${p.gongfa.tier}` : 'muted-note'}">${p.gongfa ? `${p.gongfa.gradeName}${p.gongfa.name} (+${Math.round(p.gongfa.combatBonus*(gfGap>=1?0.5:1)*100)}%战)${gfGap>=1?' [折半]':''}${gfMatched ? '<span class="elem-match-badge">契合</span>' : ''}` : '空'}</span></div>
            <div class="equip-row"><span class="muted-note">本命法宝</span><span class="equip-val ${p.fabao ? `grade-${p.fabao.tier}` : 'muted-note'}">${p.fabao ? `${p.fabao.gradeName}${p.fabao.name}${backlash ? (GameEngine.getFabaoTierGap(p, p.fabao) >= 2 ? ' [强催]' : ' [反噬]') : ''}${fbMatched ? '<span class="elem-match-badge">契合</span>' : ''}` : '空'}</span></div>
          </div>

          ${(p.injuredYears > 0 || (p.daoInjury || 0) > 0 || p.lowStoneSlowdown || (p.bounty || 0) >= 80 || gfGap >= 1) ? `
            <div class="status-tags" style="margin-bottom:6px;">
              ${p.injuredYears > 0 ? `<span class="tag tag-danger">重伤(${p.injuredYears}年 · 战力×0.5)</span>` : ''}
              ${(p.daoInjury || 0) > 0 ? `<span class="tag tag-danger">道伤 ${p.daoInjury} 层</span>` : ''}
              ${p.lowStoneSlowdown ? '<span class="tag tag-danger">灵石耗尽</span>' : ''}
              ${(p.bounty || 0) >= 80 ? `<span class="tag tag-danger">血榜：${p.bounty}</span>` : ''}
              ${gfGap >= 1 ? '<span class="tag tag-warn">超阶强修功法</span>' : ''}
            </div>
          ` : ''}

          <div class="action-stack">
            ${(isBottleneck && !gateCheck.ok) ? `<div class="muted-note" style="color:var(--crimson-text);">${isMaxRealm ? '飞升死关门槛尚缺：' : '破境硬门槛尚缺：'}${gateCheck.missing.join('、')}</div>` : ''}
            <div class="${p.realmIndex >= 4 ? 'action-row-3' : 'action-row'}">
              <button class="btn" onclick="GameUI.onSeclude(10)" ${!p.alive ? 'disabled' : ''}>闭关 10 年</button>
              <button class="btn" onclick="GameUI.onSeclude(50)" ${!p.alive ? 'disabled' : ''}>闭关 50 年</button>
              ${p.realmIndex >= 4 ? `<button class="btn btn-primary" onclick="GameUI.onSeclude(200)" ${!p.alive ? 'disabled' : ''}>闭关 200 年</button>` : ''}
            </div>
            <div class="action-row">
              <button class="btn" onclick="GameUI.onEnterSecretRealm()" ${!p.alive ? 'disabled' : ''}>前往秘境历练</button>
              <button class="btn" onclick="GameUI.openPlayerBioModal()">生平列传 (${p.biography.length})</button>
            </div>
            ${(p.pills.xisui || 0) > 0 ? `<button class="btn btn-jade" onclick="GameUI.openXisuiModal()" ${!p.alive ? 'disabled' : ''}>服用洗髓灵液 / 补天丹 (${p.pills.xisui})</button>` : ''}
            ${(p.suixiShards || 0) >= 3 ? `<button class="btn btn-primary" onclick="GameUI.onCombineSuixiShards()" ${!p.alive ? 'disabled' : ''}>合成洗髓灵液 (残片 ${p.suixiShards}/3)</button>` : ''}
          </div>
        </div>
      `;
    } else if (ui.leftTab === 'status') {
      tabContentHtml = `
        <div class="status-tags">
          <span class="tag ${s.difficultyMode === 'peaceful' ? 'tag-jade' : 'tag-warn'}">${s.difficultyMode === 'peaceful' ? '清修推演' : '弱肉强食'}</span>
          <span class="tag ${p.injuredYears > 0 ? 'tag-danger' : 'tag-jade'}">${p.injuredYears > 0 ? `重伤(${p.injuredYears}年 · 战力×0.5)` : '体魄安康'}</span>
          ${(p.daoInjury || 0) > 0 ? `<span class="tag tag-danger">永久道伤 ${p.daoInjury} 层（破境-${p.daoInjury * 15}%）</span>` : ''}
          ${(p.daoMarks > 0 || p.realmIndex >= 4) ? `<span class="tag tag-gold">天地法则道韵：${p.daoMarks || 0} 枚</span>` : ''}
          ${(p.deterrence || 0) > 0 ? `<span class="tag ${(p.deterrence || 0) >= 40 ? 'tag-danger' : 'tag-warn'}">杀伐煞威：${p.deterrence || 0} / 100</span>` : ''}
          ${(p.realmExclusionYears || 0) > 0 ? `<span class="tag tag-warn">跨界界域排斥：余 ${p.realmExclusionYears} 年</span>` : ''}
          ${tribYearsLeft !== null ? `<span class="tag ${tribYearsLeft <= 50 ? 'tag-danger' : 'tag-warn'}">${p.realmIndex >= 6 ? '大天劫' : '小天劫'}倒计时：${tribYearsLeft} 年</span>` : ''}
          ${(p.breakPity || 0) > 0 ? `<span class="tag tag-jade">破境保底：+${Math.round(p.breakPity * 100)}%</span>` : ''}
          ${(p.secretFatigue || 0) > 0 ? `<span class="tag ${p.secretFatigue >= 2 ? 'tag-danger' : 'tag-warn'}">秘境煞气：${p.secretFatigue} 层${p.secretFatigue >= 2 ? '（掉宝锐减）' : ''}</span>` : ''}
          ${(p.bounty || 0) > 0 ? `<span class="tag ${p.bounty >= 80 ? 'tag-danger' : 'tag-warn'}">血榜煞气：${p.bounty}${p.bounty >= 80 ? ' (已登榜缉拿)' : ''}</span>` : ''}
          ${isSaint ? '<span class="tag tag-gold">当代圣子（双倍分红 · 破境+10%）</span>' : ''}
          ${p.expeditionId ? '<span class="tag tag-danger">随军远征中</span>' : ''}
          ${sect ? `<span class="tag tag-jade">宗门贡献：${p.sectContribution || 0}</span>` : ''}
          ${(p.suixiShards || 0) > 0 ? `<span class="tag tag-gold">洗髓残片：${p.suixiShards}/3</span>` : ''}
          ${upkeepInfo.raw > 0 ? `<span class="tag" title="高阶大洲修炼更快，但维护灵石消耗随洲阶提升">洲阶修×${upkeepInfo.cultRegionMult.toFixed(2)} · 耗×${upkeepInfo.regionMult.toFixed(1)}${upkeepInfo.doubled ? '·高阶加倍' : ''}</span>` : ''}
          ${p.realmIndex >= 2 && insight < 20 ? '<span class="tag tag-warn">闭门造车(感悟<20，破境-15%)</span>' : ''}
          ${insight >= 60 ? '<span class="tag tag-jade">身经百战(感悟≥60，破境+10%)</span>' : ''}
          ${p.lowStoneSlowdown ? '<span class="tag tag-danger">灵石耗尽，灵气难续（修炼停滞）</span>' : ''}
          <span class="tag ${curPojingCount > 0 ? 'tag-gold' : ''}">${GameConfig.PILLS[curPojingKey].name}：${curPojingCount} 枚</span>
          ${(p.pills && p.pills.wenmai > 0) ? `<span class="tag tag-jade">温脉丹：${p.pills.wenmai} 枚${(p.daoInjury || 0) > 0 && p.realmIndex <= 3 ? ` <button class="btn btn-sm" style="padding:0 5px; margin-left:3px; font-size:0.7692rem;" onclick="GameUI.onUseWenmaiPill()">服用</button>` : ''}</span>` : ''}
          ${(p.pills && p.pills.xisui > 0) ? `<span class="tag tag-jade">洗髓灵液/补天丹：${p.pills.xisui} 份</span>` : ''}
          ${p.caveRental ? `<span class="tag tag-jade">洞府：${p.caveRental.name} (×${p.caveRental.mult} · ${p.caveRental.yearlyCost}/年) <button class="btn btn-sm" style="padding:0 5px; margin-left:3px; font-size:0.7692rem;" onclick="GameUI.onCancelCaveRental()">退租</button></span>` : ''}
          ${rivalNpc ? `<span class="tag tag-danger">命定宿敌：${fn.renderNpcInlineLink(rivalNpc)}</span>` : ''}
          ${p.relations.masterId ? `<span class="tag ${masterActive ? 'tag-jade' : ''}">师尊：${fn.renderEntityIdLink(p.relations.masterId)} (${masterActive ? '+12%修速' : '青出于蓝'})</span>` : ''}
          ${aliveSpouses.length > 0 ? `<span class="tag tag-gold">道侣 (${aliveSpouses.length}/${maxSpouses})：${aliveSpouses.map(x => fn.renderNpcInlineLink(x)).join('、')} (+${spouseBonusPct}%修速)</span>` : ''}
          <span class="tag ${callCooldownRem === 0 && callCandCount > 0 ? 'tag-jade' : ''}" title="生死大战且基础战力劣势时自动召唤同洲至交/道侣/弟子驰援（8年冷却）">传音玉简：${callCooldownRem === 0 ? (callCandCount > 0 ? `就绪(${callCandCount}人可援)` : '就绪(无同洲至交)') : `冷却余${callCooldownRem}年`}</span>
          ${(p.activeBounties || []).length > 0 ? `<span class="tag tag-warn">血榜接单：${p.activeBounties.length}/2（已结${p.bountiesCompleted || 0}）</span>` : ''}
          ${p.relations.apprenticeIds.length > 0 ? `<span class="tag">亲传弟子：${p.relations.apprenticeIds.map(id => fn.renderEntityIdLink(id)).join('、')} (${p.relations.apprenticeIds.length}/3)</span>` : ''}
          ${sect ? `<span class="tag tag-gold">${fn.renderSectLink(sect)}：${sect.traitText}</span>` : ''}
          ${hostileList.map(h => `<span class="tag tag-danger">遭${fn.renderSectLink(h)}追杀${h.pursuitCooldown > 0 ? `(冷却${h.pursuitCooldown}年)` : ''}</span>`).join('')}
          ${remLife <= 5 && p.alive ? `<span class="tag tag-warn">大限将至（余 ${remLife} 年）</span>` : ''}
        </div>

        ${(p.companionIds || []).length > 0 ? `
          <div class="equip-box soft-box-jade">
            <div style="font-weight:600; color:var(--jade-text); margin-bottom:4px;">随行同道 (${p.companionIds.length}/2)${compSummary.bonus > 0 ? ` · 助战 +${GameUtils.formatNumber(compSummary.bonus)}` : ''}</div>
            ${p.companionIds.map(cId => {
              const cNpc = GameEngine.getNpcById(cId);
              if (!cNpc) return '';
              const isPassiveMaster = p.relations.masterId === cId && cNpc.realmIndex >= p.realmIndex + 2;
              return `<div class="equip-row"><span>${fn.renderNpcInlineLink(cNpc)}${fn.renderGenderBadge(cNpc)} (${GameUtils.formatRealm(cNpc.realmIndex, cNpc.subStage)})${isPassiveMaster ? ' [护道]' : ''}</span><button class="btn btn-sm" style="padding:1px 6px; font-size:0.8077rem;" onclick="GameUI.onToggleCompanion('${cId}', false)">请离</button></div>`;
            }).join('')}
          </div>
        ` : '<div class="muted-note" style="margin-bottom:8px;">当前暂无随行同道（好感≥70或道侣/师徒可邀同行）。</div>'}

        ${(p.activeMissions || []).length > 0 ? `
          <div class="equip-box soft-box-gold">
            <div style="font-weight:600; color:var(--gold-bright); margin-bottom:4px;">待办宗门任务 (${p.activeMissions.length}/3)</div>
            ${p.activeMissions.map(m => {
              const mTile = GameEngine.getTile(m.targetRegionId, m.targetTileIndex);
              const jumpReg = m.status === '待交割' && sect ? sect.regionId : m.targetRegionId;
              const jumpTile = m.status === '待交割' && sect ? sect.homeTileIndex : m.targetTileIndex;
              return `<div class="equip-row"><span style="flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${m.status === '待交割' ? '[交割]' : '[执行]'} ${GameUtils.escapeHtml(m.title)}</span>${fn.renderLocationLink(jumpReg, jumpTile, m.status === '待交割' ? '回宗交割' : (mTile ? mTile.name : '前往'))}</div>`;
            }).join('')}
          </div>
        ` : ''}

        ${(p.activeBounties || []).length > 0 ? `
          <div class="equip-box soft-box-danger">
            <div style="font-weight:600; color:var(--crimson-text); margin-bottom:4px;">已接天机血榜 (${p.activeBounties.length}/2)</div>
            ${p.activeBounties.map(bid => {
              const bIdStr = typeof bid === 'string' ? bid : (bid && bid.npcId);
              const bNpc = GameEngine.getNpcById(bIdStr);
              if (!bNpc) return '';
              const bt = GameEngine.getTile(bNpc.regionId, bNpc.tileIndex);
              return `<div class="equip-row"><span>${fn.renderNpcInlineLink(bNpc)}${fn.renderGenderBadge(bNpc)} (${GameUtils.formatRealm(bNpc.realmIndex, bNpc.subStage)} · 赏${bNpc.bounty})</span>${fn.renderLocationLink(bNpc.regionId, bNpc.tileIndex, bt ? bt.name : '定位', bNpc.id)}</div>`;
            }).join('')}
          </div>
        ` : ''}
      `;
    } else {
      tabContentHtml = `
        <div class="equip-box soft-box-gold">
          <div style="font-weight:600; color:var(--gold-bright); margin-bottom:4px;">道侣仙眷 (${aliveSpouses.length}/${maxSpouses} · 修速 +${spouseBonusPct}%)</div>
          ${aliveSpouses.length === 0 ? '<div class="muted-note">尚无道侣在世。</div>' : aliveSpouses.map(sp => {
            const sameLocSp = GameEngine.isSameLocation(p, sp);
            const sTile = GameEngine.getTile(sp.regionId, sp.tileIndex);
            return `<div class="equip-row"><span>${fn.renderNpcInlineLink(sp)}${fn.renderGenderBadge(sp)} (${GameUtils.formatRealm(sp.realmIndex, sp.subStage)})</span><span style="display:flex; gap:5px; align-items:center;">${fn.renderLocationLink(sp.regionId, sp.tileIndex, sTile ? sTile.name : '定位', sp.id)}${sameLocSp ? `<button class="btn btn-sm btn-jade" style="padding:1px 6px; font-size:0.8077rem;" onclick="GameUI.onDoubleCultivate(false, '${sp.id}')" ${!p.alive || p.lastDoubleCultYear === s.year ? 'disabled' : ''}>双修</button>` : ''}</span></div>`;
          }).join('')}
        </div>

        ${((p.children || []).length > 0 || (p.childNpcIds || []).length > 0) ? `
          <div class="equip-box soft-box-cyan">
            <div style="font-weight:600; color:var(--cyan-text); margin-bottom:4px;">膝下子嗣 (${(p.children || []).length + (p.childNpcIds || []).length})</div>
            ${(p.children || []).map(ch => `
              <div class="equip-row">
                <span><a href="javascript:void(0)" class="entity-link npc-link" onclick="GameUI.openChildInfoModal('${ch.id}')" title="点击查看子嗣详情">${GameUtils.escapeHtml(ch.name)}</a>${fn.renderGenderBadge(ch)} (${ch.age}岁·${ch.spiritRoot.subtypeName})${ch.zhuazhouTag ? ` [${ch.zhuazhouTag}]` : ''}</span>
                ${ch.age >= 1 && !ch.zhuazhouChosen ? `<button class="btn btn-sm btn-primary" style="padding:1px 6px; font-size:0.8077rem;" onclick="GameUI.openChildZhuazhouModal('${ch.id}')">抓周礼</button>` : ''}
              </div>
            `).join('')}
            ${(p.childNpcIds || []).map(cid => {
              const cn = GameEngine.getNpcById(cid);
              if (!cn) return '';
              const cTile = GameEngine.getTile(cn.regionId, cn.tileIndex);
              return `<div class="equip-row"><span>${fn.renderNpcInlineLink(cn)}${fn.renderGenderBadge(cn)} (${cn.age}岁·${GameUtils.formatRealm(cn.realmIndex, cn.subStage)})</span>${fn.renderLocationLink(cn.regionId, cn.tileIndex, cTile ? cTile.name : '定位', cn.id)}</div>`;
            }).join('')}
          </div>
        ` : '<div class="muted-note" style="margin-bottom:8px;">暂无子嗣（结交异性道侣并双修可孕育仙裔）。</div>'}

        <div class="equip-box soft-box-jade">
          <div style="font-weight:600; color:var(--jade-text); margin-bottom:4px;">师徒传承（在世 ${aliveApps.length + (masterObj ? 1 : 0)} · 已逝 ${(archived.master ? 1 : 0) + archived.apprentices.length}）</div>
          <div style="font-size:0.8846rem; line-height:1.55;">
            <div>师尊：${masterObj ? `${fn.renderNpcInlineLink(masterObj)} (${GameUtils.formatRealm(masterObj.realmIndex, masterObj.subStage)})` : (archived.master ? `<a href="javascript:void(0)" class="entity-link npc-link" onclick="GameUI.openMemorialModal('${archived.master.id}')">${GameUtils.escapeHtml(archived.master.name)}（已故·碑志）</a>` : '暂无')}</div>
            <div>亲传 (${aliveApps.length}/3)：${aliveApps.length > 0 ? aliveApps.map(a => `${fn.renderNpcInlineLink(a)}(${GameUtils.formatRealm(a.realmIndex, a.subStage)})`).join('、') : '暂无'}</div>
            ${archived.apprentices.length > 0 ? `<div>已逝门徒：${archived.apprentices.map(a => `<a href="javascript:void(0)" class="entity-link npc-link" onclick="GameUI.openMemorialModal('${a.id}')">${GameUtils.escapeHtml(a.name)}</a>`).join('、')}</div>` : ''}
          </div>
        </div>

        ${archivedDeadCount > 0 ? `
          <div class="equip-box">
            <div style="font-weight:600; color:var(--text-secondary); margin-bottom:4px;">已逝故人录 (${archivedDeadCount})</div>
            <div style="font-size:0.8846rem; line-height:1.6;">
              ${[
                ...(archived.master ? [{ label: '师尊', item: archived.master }] : []),
                ...archived.spouses.map(x => ({ label: '道侣', item: x })),
                ...archived.apprentices.map(x => ({ label: '亲传', item: x })),
                ...archived.children.map(x => ({ label: '子嗣', item: x }))
              ].slice(0, 6).map(row => `<span style="margin-right:6px;">[${row.label}] <a href="javascript:void(0)" class="entity-link npc-link" onclick="GameUI.openMemorialModal('${row.item.id}')">${GameUtils.escapeHtml(row.item.name)}</a></span>`).join('')}
            </div>
          </div>
        ` : ''}

        ${personalVassals.length > 0 ? `
          <div class="equip-box soft-box-gold">
            <div style="font-weight:600; color:var(--gold-bright); margin-bottom:4px;">个人附庸势力 (${personalVassals.length} · 年贡 25%)</div>
            ${personalVassals.map(vs => `<div class="equip-row"><span>${fn.renderSectLink(vs)} (${vs.tierName})</span>${fn.renderLocationLink(vs.regionId, vs.homeTileIndex, '巡视')}</div>`).join('')}
          </div>
        ` : ''}

        <hr class="section-divider" />

        <div class="action-stack">
          ${aliveSpouses.length > 0 ? `<button class="btn btn-jade" onclick="GameUI.onDoubleCultivate(false, '${aliveSpouses[0].id}')" ${!p.alive || p.lastDoubleCultYear === s.year ? 'disabled' : ''}>与道侣双修求嗣 ${p.lastDoubleCultYear === s.year ? '(今年已双修)' : ''}</button>` : ''}
          <div class="action-row">
            <button class="btn" onclick="GameUI.openClanFamilyModal()">家族与故人</button>
            <button class="btn" onclick="GameUI.openPlayerBioModal()">生平列传 (${p.biography.length})</button>
          </div>
          ${!sect ? `
            <button class="btn ${foundCheck.ok ? 'btn-jade' : ''}" onclick="GameUI.openFoundSectModal()" ${!p.alive || !foundCheck.ok ? 'disabled' : ''}>
              消耗 ${GameUtils.formatNumber(GameConfig.FOUND_SECT_COST)} 灵石开宗立派 ${foundCheck.ok ? '' : `(${foundCheck.reason})`}
            </button>
          ` : `
            <div class="action-row">
              <button class="btn" onclick="GameUI.onLeaveSect(false)" ${!p.alive ? 'disabled' : ''}>和平退宗</button>
              <button class="btn btn-danger" onclick="GameUI.onLeaveSect(true)" ${!p.alive ? 'disabled' : ''}>叛出宗门</button>
            </div>
          `}
          <div class="action-row" style="margin-top:2px;">
            <button class="btn btn-sm" onclick="GameUI.openSaveSlotsModal(true)">存档 / 返回标题</button>
            <button class="btn btn-sm" onclick="GameUI.openCreateCharModal(true)">重置世界</button>
          </div>
          <div class="action-row">
            <button class="btn btn-sm" onclick="GameUI.onExportSave()">导出存档 (.json)</button>
            <button class="btn btn-sm" onclick="GameUI.onTriggerImport()">导入存档 (.json)</button>
          </div>
        </div>
      `;
    }

    leftBodyEl.innerHTML = `
      ${storageErr ? `<div class="tag tag-danger" style="display:block; margin-bottom:7px;">${storageErr}</div>` : ''}
      ${leftTabsHtml}
      <div class="${animateTab ? 'anim-fade-in' : ''}">${tabContentHtml}</div>
    `;
    if (!animateTab) leftBodyEl.scrollTop = prevScroll;
    fn.applyPendingEventWriteLock();
  }

  function renderCenterPanel() {
    const s = GameEngine.getState();
    if (!s) return;
    const totalAlive = s.npcs.length + s.rogueNpcs.length + (s.player.alive ? 1 : 0);
    const aliveSectsCount = (s.sects || []).filter(x => x && x.alive).length;
    document.getElementById('world-pop-badge').textContent = `在世核心修士：${totalAlive} 人 · 散修：${s.rogueNpcs.length} 人`;
    document.getElementById('tab-rogue-btn').textContent = `散修名录 (${s.rogueNpcs.length})`;
    document.getElementById('tab-chronicle-btn').textContent = `九州编年史 (${s.chronicles.length})`;
    const rankBtn = document.getElementById('tab-ranking-btn');
    if (rankBtn) rankBtn.textContent = `势力排行 (${aliveSectsCount})`;

    const mapViewEl = document.getElementById('map-view');
    if (mapViewEl) {
      mapViewEl.classList.toggle('mobile-logs-only', ui.centerTab === 'logs');
      mapViewEl.classList.toggle('mobile-map-only', ui.centerTab !== 'logs');
    }
    if (ui.centerTab === 'map' || ui.centerTab === 'logs') { renderRegionTabs(); renderMapGrid(); fn.renderTileDetail(); }
    else if (ui.centerTab === 'rogue') renderRogueDirectory();
    else if (ui.centerTab === 'ranking') renderSectRankings();
    else renderChronicles();
  }

  function renderRegionTabs() {
    const s = GameEngine.getState();
    const regions = GameEngine.getRegionConfigs();
    const tierLabel = { 1: '边陲', 2: '腹地', 3: '圣域' };
    document.getElementById('region-tabs').innerHTML = regions.map(r => {
      const pct = Math.round((r.auraCurrent / Math.max(1, r.auraMax)) * 100);
      return `
        <button class="region-tab-btn ${s.viewRegionId === r.id ? 'active' : ''}" onclick="GameUI.switchRegion('${r.id}')" title="${r.subtitle}（${tierLabel[r.regionTier]}）· 当前天地灵气 ${r.auraCurrent}/${r.auraMax}">
          ${s.player.regionId === r.id ? '<span class="reg-here-dot" title="主角当前所在大洲"></span>' : ''}<span>${r.name}</span><span class="reg-pct">${pct}%${r.inDecline ? '·衰' : ''}</span>
        </button>
      `;
    }).join('');
  }

  function renderMapGrid() {
    const s = GameEngine.getState();
    const rId = s.viewRegionId;
    const tiles = GameEngine.getRegionTiles(rId);
    document.getElementById('map-grid').innerHTML = tiles.map((tile, idx) => {
      const isSelected = s.selectedTileIndex === idx;
      const isPlayerHere = s.player.regionId === rId && s.player.tileIndex === idx;
      const npcHereCount = GameEngine.getNpcsAtLocation(rId, idx).length;
      const ownerSect = tile.owner ? GameEngine.getSect(tile.owner) : null;
      const homeSect = tile.sectId ? GameEngine.getSect(tile.sectId) : null;
      const activeSect = homeSect || ownerSect;
      const ownerColor = ownerSect ? fn.getReadableColor(ownerSect.color) : '';
      const expsHere = GameEngine.getExpeditionsAt(rId, idx);
      const expBadges = expsHere.slice(0, 2).map(e => {
        const es = GameEngine.getSect(e.sectId);
        const sn = es ? es.name.slice(0, 2) : '宗';
        return `<span style="font-size:0.7308rem; padding:0 4px; border-radius:4px; background:${e.mission === 'defend' ? 'var(--jade-bg)' : 'var(--crimson-bg)'}; color:${e.mission === 'defend' ? 'var(--jade-text)' : 'var(--crimson-text)'};">${sn}${e.mission === 'defend' ? '援' : '征'}</span>`;
      }).join(' ');

      let cls = 'map-tile ', badge = '', subText = '';
      if (tile.type === 'sect') {
        cls += 'tile-sect'; badge = '山门';
        subText = homeSect ? `${homeSect.tierName} · 好感${homeSect.affinity}` : '宗门驻地';
      } else if (tile.type === 'secret') {
        cls += 'tile-secret'; badge = '秘境';
        const rCfgMap = GameEngine.getRegionConfig(rId);
        const trPool = (rCfgMap && rCfgMap.secretTreasures) || { xianItems: 0, xisuiPills: 0 };
        const trCount = (trPool.xianItems || 0) + (trPool.xisuiPills || 0);
        subText = trCount > 0 ? `四层秘境 [异宝×${trCount}]` : '四层公共副本';
      }
      else if (tile.type === 'market') { cls += 'tile-market'; badge = '坊市'; subText = '丹药·珍宝阁'; }
      else if (tile.type === 'tianji') { cls += 'tile-tianji'; badge = '天机'; subText = '中立情报阁'; }
      else if (tile.type === 'teleport') { cls += 'tile-teleport'; badge = '传送'; subText = `跨洲 (${GameConfig.TELEPORT_COST}灵石)`; }
      else if (tile.type === 'vein') { cls += 'tile-vein'; badge = tile.veinGradeLabel || '灵脉'; subText = ownerSect ? `${ownerSect.name}领地` : `无主(×${tile.veinMult || 1})`; }
      else { cls += 'tile-wild'; badge = '荒野'; subText = ownerSect ? `${ownerSect.name}领地` : '无主荒野'; }

      if (isSelected) cls += ' selected';
      if (isPlayerHere) cls += ' player-here';
      if (ui.justLocatedTileKey === `${rId}:${idx}`) cls += ' just-located';

      let tileWashStyle = '';
      if (tile.type === 'sect' && homeSect) {
        if (ui.currentTheme === 'day') {
          tileWashStyle = fn.getSectDayGradientCss(homeSect, true);
        } else {
          const rgbStr = fn.getSectTileWashRgb(homeSect);
          tileWashStyle = `background: radial-gradient(circle at 32% 28%, rgba(${rgbStr}, 0.86) 0%, rgba(${rgbStr}, 0.68) 62%, rgba(${rgbStr}, 0) 98%);`;
        }
      } else if (activeSect && tile.type !== 'market' && tile.type !== 'secret' && tile.type !== 'tianji' && tile.type !== 'teleport') {
        if (ui.currentTheme === 'day') {
          tileWashStyle = fn.getSectDayGradientCss(activeSect, false);
        } else {
          const rgbStr = fn.getSectTileWashRgb(activeSect);
          tileWashStyle = `background: radial-gradient(circle at 32% 28%, rgba(${rgbStr}, 0.36) 0%, rgba(${rgbStr}, 0.16) 62%, rgba(${rgbStr}, 0) 98%);`;
        }
      }

      return `
        <div class="${cls}" style="${tileWashStyle}" onclick="GameUI.selectTile(${idx})">
          <div class="tile-top">
            <span class="tile-badge">${ui.TILE_ICONS[tile.type] || ''}<span>${badge}</span></span>
            <div style="display:flex; align-items:center; gap:3px;">
              ${isPlayerHere ? '<span class="player-pin" title="主角当前所在"><span class="pin-full">在此</span><span class="pin-short">在</span></span>' : ''}
              <span class="tile-npc-count">${npcHereCount}人</span>
            </div>
          </div>
          <div class="tile-name">${tile.name}</div>
          <div class="tile-sub" style="${ownerSect && (ui.currentTheme === 'day' || tile.type === 'wild') ? `color:${ownerColor}` : ''}">${subText}${expBadges ? `<div style="margin-top:2px;">${expBadges}</div>` : ''}</div>
        </div>
      `;
    }).join('');
    ui.justLocatedTileKey = null;
  }

  function selectTile(idx) {
    const s = GameEngine.getState();
    s.selectedTileIndex = idx;
    const tile = GameEngine.getTile(s.viewRegionId, idx);
    if (!(ui.rightTab === 'sect' && tile && tile.type === 'sect')) ui.rightTab = 'facility';
    ui.tileNpcPage = 1;
    ui.sectPage = 1;
    ui.tileFactionFilter = 'all';
    ui.collapsedFactionGroups = {};
    ui.expandedFactionGroups = {};
    renderMapGrid();
    fn.renderTileDetail(true);
    renderMobileBars();
  }

  function setSectPage(page) { ui.sectPage = Math.max(1, page); fn.renderTileDetail(); }
  function setRoguePage(page) { ui.roguePage = Math.max(1, page); renderRogueDirectory(); }

  function renderRogueDirectory() {
    const s = GameEngine.getState();
    const rogues = [...s.rogueNpcs].sort((a, b) => {
      const af = a.formerSectTitle ? 0 : 1, bf = b.formerSectTitle ? 0 : 1;
      return af !== bf ? af - bf : b.realmIndex - a.realmIndex;
    });
    const totalPages = Math.max(1, Math.ceil(rogues.length / ui.PAGE_SIZE));
    if (ui.roguePage > totalPages) ui.roguePage = totalPages;
    const slice = rogues.slice((ui.roguePage - 1) * ui.PAGE_SIZE, ui.roguePage * ui.PAGE_SIZE);

    document.getElementById('rogue-view').innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-shrink:0;">
        <span style="font-size:0.9615rem; color:var(--text-secondary);">全四大洲无宗门散修名录（含被逼宫或覆灭流落的原宗门修士）</span>
        <span class="tag tag-gold">共 ${rogues.length} 人</span>
      </div>
      <div class="sub-scroll">
        ${slice.length === 0 ? '<div class="muted-note" style="padding:20px; text-align:center;">九州暂无散修。</div>' : `<div class="npc-list">${slice.map(r => fn.renderNpcCardHtml(r, true)).join('')}</div>`}
      </div>
      ${totalPages > 1 ? `
        <div class="pagination-bar">
          <button class="btn btn-sm" onclick="GameUI.setRoguePage(${ui.roguePage - 1})" ${ui.roguePage <= 1 ? 'disabled' : ''}>上一页</button>
          <span>第 ${ui.roguePage} / ${totalPages} 页（共 ${rogues.length} 人）</span>
          <button class="btn btn-sm" onclick="GameUI.setRoguePage(${ui.roguePage + 1})" ${ui.roguePage >= totalPages ? 'disabled' : ''}>下一页</button>
        </div>
      ` : ''}
    `;
  }

  function renderChronicles() {
    const s = GameEngine.getState();
    const regions = GameEngine.getRegionConfigs();
    const filtered = s.chronicles.filter(c => ui.chronicleRegionFilter === 'all' || c.regionId === ui.chronicleRegionFilter || c.regionId === 'all');
    document.getElementById('chronicle-view').innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; flex-shrink:0;">
        <div style="display:flex; gap:5px; flex-wrap:wrap;">
          <button class="filter-btn ${ui.chronicleRegionFilter === 'all' ? 'active' : ''}" onclick="GameUI.setChronicleRegion('all')">全部大洲</button>
          ${regions.map(r => `
            <button class="filter-btn ${ui.chronicleRegionFilter === r.id ? 'active' : ''}" onclick="GameUI.setChronicleRegion('${r.id}')">${r.name}</button>
          `).join('')}
        </div>
        <span class="tag tag-gold">永久史诗 ${filtered.length} / ${GameConfig.MAX_CHRONICLES}</span>
      </div>
      <div class="sub-scroll">
        ${filtered.length === 0
          ? '<div class="muted-note" style="padding:20px; text-align:center;">此洲暂未诞生足以铭刻九州编年史的惊世大事。</div>'
          : filtered.map(c => `
              <div class="chronicle-item">
                <span class="log-cat-seal">史记</span><span class="log-year">[天元 ${c.year} 年 · ${c.regionId && c.regionId !== 'all' ? fn.renderLocationLink(c.regionId, 0, c.regionName) : c.regionName}]</span>${fn.linkifyNarrativeText(c.text)}
              </div>
            `).join('')}
      </div>
    `;
  }

  function setRankingRegion(regionId) {
    ui.rankingRegionFilter = regionId || 'all';
    renderSectRankings();
  }

  function setRankingSort(sortBy) {
    ui.rankingSortBy = sortBy || 'power';
    renderSectRankings();
  }

  function openRegionRankings(regionId) {
    const s = GameEngine.getState();
    ui.rankingRegionFilter = regionId || (s && s.viewRegionId) || 'all';
    switchCenterTab('ranking');
  }

  function renderSectRankings() {
    const viewEl = document.getElementById('ranking-view');
    if (!viewEl) return;
    const regions = GameEngine.getRegionConfigs();
    const rFilter = (ui.rankingRegionFilter && (ui.rankingRegionFilter === 'all' || regions.some(r => r.id === ui.rankingRegionFilter)))
      ? ui.rankingRegionFilter
      : 'all';
    const sortBy = ui.rankingSortBy || 'power';
    const list = GameEngine.getSectRankings({ regionId: rFilter, sortBy });
    const sortOpts = [
      { id: 'power', label: '战力底蕴' },
      { id: 'members', label: rFilter === 'all' ? '门人规模' : '本洲门人' },
      { id: 'tiles', label: rFilter === 'all' ? '领地疆域' : '本洲领地' },
      { id: 'tier', label: '宗门品阶' }
    ];

    viewEl.innerHTML = `
      <div class="ranking-toolbar">
        <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
          <button class="filter-btn ${rFilter === 'all' ? 'active' : ''}" onclick="GameUI.setRankingRegion('all')">全部大洲</button>
          ${regions.map(r => `<button class="filter-btn ${rFilter === r.id ? 'active' : ''}" onclick="GameUI.setRankingRegion('${r.id}')">${GameUtils.escapeHtml(r.name)}</button>`).join('')}
        </div>
        <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
          ${sortOpts.map(so => `<button class="filter-btn ${sortBy === so.id ? 'active' : ''}" onclick="GameUI.setRankingSort('${so.id}')">${so.label}</button>`).join('')}
          <span class="tag tag-gold">共 ${list.length} 宗</span>
        </div>
      </div>
      <div class="sub-scroll">
        ${list.length === 0
          ? '<div class="muted-note" style="padding:20px; text-align:center;">此洲当前暂无立宗或驻防于此的存活宗门。</div>'
          : `<div class="ranking-list">${list.map((it, idx) => {
              const sColor = fn.getReadableColor(it.color);
              const relCls = it.relation === '本宗' ? 'tag-jade' : (it.relation === '血仇' ? 'tag-danger' : (it.relation === '同盟' ? 'tag-gold' : ''));
              const memberStr = rFilter === 'all' ? `${it.totalMembers} 人` : `本洲 ${it.regionMembers} / 总 ${it.totalMembers} 人`;
              const tileStr = rFilter === 'all' ? `${it.totalTiles} 格` : `本洲 ${it.regionTiles} / 总 ${it.totalTiles} 格`;
              return `
                <div class="ranking-card${it.isPlayerSect ? ' is-player-sect' : ''}">
                  <div class="ranking-card-head">
                    <div class="ranking-title-row">
                      <span class="ranking-rank-badge">#${idx + 1}</span>
                      <a href="javascript:void(0)" class="entity-link sect-link" style="color:${sColor}; font-size:1.0385rem; font-weight:700;" onclick="GameUI.openSectInspect('${it.sectId}')">${GameUtils.escapeHtml(it.name)}</a>
                      <span class="tag tag-gold">${GameUtils.escapeHtml(it.tierName)} · ${GameUtils.escapeHtml(it.styleLabel)}</span>
                      <span class="tag ${relCls}">${GameUtils.escapeHtml(it.relation)}</span>
                      ${it.isVassal ? `<span class="tag tag-warn">附庸(${GameUtils.escapeHtml(it.suzerainName)})</span>` : ''}
                    </div>
                    <button class="btn btn-sm btn-primary" onclick="GameUI.jumpToTile('${it.homeRegionId}', ${it.homeTileIndex})">定位山门</button>
                  </div>
                  <div class="ranking-meta-row">
                    <span>山门：<b>${GameUtils.escapeHtml(it.homeRegionName)}</b></span>
                    <span>门人：<b>${memberStr}</b></span>
                    <span>领地：<b>${tileStr}</b></span>
                    <span>战力：<b>${GameUtils.escapeHtml(it.powerDisplay)}</b></span>
                    <span>库藏：<b>${GameUtils.escapeHtml(it.treasuryDisplay)}</b></span>
                  </div>
                </div>
              `;
            }).join('')}</div>`}
      </div>
    `;
  }

  function renderLogs() {
    const s = GameEngine.getState();
    if (!s) return;
    const logListEl = document.getElementById('log-list');
    const prevScroll = logListEl ? logListEl.scrollTop : 0;
    const hasNewLogs = s.year !== ui.lastSeenYear || s.logs.length !== ui.lastSeenLogCount;
    const newDelta = Math.max(0, s.logs.length - ui.lastSeenLogCount);
    const sealMap = { break: '破境', sect: '宗门', player: '道途', danger: '险兆' };

    const filtered = s.logs.filter(l => {
      if (ui.logMajorOnly && l.minor) return false;
      if (ui.logFilter === 'all') return true;
      if (ui.logFilter === 'break') return l.category === 'break' || l.category === 'danger';
      if (ui.logFilter === 'sect') return l.category === 'sect';
      if (ui.logFilter === 'player') return l.category === 'player' || l.category === 'danger';
      return true;
    });
    document.getElementById('log-count-badge').textContent = ui.logMajorOnly ? `要闻 ${filtered.length} / 总 ${s.logs.length}` : `${s.logs.length} / ${GameConfig.MAX_LOGS}`;
    logListEl.innerHTML = filtered.map((l, idx) => {
      let cls = 'log-item ';
      if (l.category === 'break') cls += 'cat-break';
      else if (l.category === 'sect') cls += 'cat-sect';
      else if (l.category === 'player') cls += 'cat-player';
      else if (l.category === 'danger') cls += 'cat-danger';
      const isNew = hasNewLogs && idx < Math.max(1, Math.min(4, newDelta || (s.year > ui.lastSeenYear ? 3 : 0)));
      if (isNew) cls += ' log-new';
      const seal = sealMap[l.category] || '世事';
      return `<div class="${cls}"><span class="log-cat-seal">${seal}</span><span class="log-year">[第${l.year}年]</span>${fn.linkifyNarrativeText(l.text)}</div>`;
    }).join('');
    ui.lastSeenYear = s.year;
    ui.lastSeenLogCount = s.logs.length;
    if (!hasNewLogs && logListEl) logListEl.scrollTop = prevScroll;
  }

  function toggleMobileSheet(which) {
    ui.mobileSheet = ui.mobileSheet === which ? null : which;
    const pop = document.getElementById('seclude-popover');
    if (pop) pop.classList.remove('open');
    renderMobileBars();
  }

  function closeMobileSheets() {
    ui.mobileSheet = null;
    const pop = document.getElementById('seclude-popover');
    if (pop) pop.classList.remove('open');
    renderMobileBars();
  }

  function toggleSecludePop() {
    const pop = document.getElementById('seclude-popover');
    if (!pop) return;
    const willOpen = !pop.classList.contains('open');
    ui.mobileSheet = null;
    renderMobileBars();
    pop.classList.toggle('open', willOpen);
  }

  function openMobileAction(tabName) {
    if (tabName) ui.rightTab = tabName;
    fn.renderTileDetail(true);
    ui.mobileSheet = 'inspector';
    const pop = document.getElementById('seclude-popover');
    if (pop) pop.classList.remove('open');
    renderMobileBars();
  }

  function renderMobileBars() {
    const s = GameEngine.getState();
    if (!s || !s.player) return;
    const p = s.player;
    const maxExp = GameConfig.REALMS[p.realmIndex].expPerSub;
    const isBottleneck = p.subStage === 3;
    const isMaxRealm = p.realmIndex === GameConfig.REALMS.length - 1 && isBottleneck;
    const pct = isBottleneck ? 100 : Math.min(100, Math.round((p.exp / maxExp) * 100));
    const power = GameEngine.calcCombatPower(p);
    const curPojingCount = GameEngine.getPojingCount(p, p.realmIndex);
    const breakRate = Math.round(GameEngine.getBreakthroughRate(p, curPojingCount > 0) * 100);

    const mpb = document.getElementById('mobile-player-bar');
    if (mpb) {
      const pendingBtnHtml = fn.hasPendingEvent()
        ? `<button class="btn btn-sm btn-danger pending-event-badge" style="padding:1px 6px; font-size:0.8077rem; margin-left:6px;" onclick="GameUI.reopenPendingEvent()">⚠️待决事件</button>`
        : '';
      mpb.innerHTML = `
        <div class="mpb-row">
          <span style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
            <strong class="serif">${GameUtils.escapeHtml(p.name)}</strong> · ${GameUtils.formatRealm(p.realmIndex, p.subStage)}${pendingBtnHtml}
          </span>
          <span class="tabular-nums" style="flex-shrink:0;">战 <strong>${GameUtils.formatNumber(power)}</strong> · 灵石 <strong>${GameUtils.formatNumber(p.spiritStones)}</strong></span>
        </div>
        <div class="mpb-bar"><div class="mpb-fill" style="width:${pct}%"></div></div>
      `;
    }

    const selTile = GameEngine.getTile(s.viewRegionId, s.selectedTileIndex);
    const mts = document.getElementById('mobile-tile-strip');
    if (mts && selTile) {
      const sameTile = p.regionId === s.viewRegionId && p.tileIndex === s.selectedTileIndex;
      const sameRegion = p.regionId === s.viewRegionId;
      const localCnt = GameEngine.getNpcsAtLocation(s.viewRegionId, s.selectedTileIndex).length;
      const cost = sameRegion ? GameEngine.getTravelYears(p.tileIndex, s.selectedTileIndex, p.realmIndex, { regionId: s.viewRegionId }) : 0;
      const homeSect = selTile.sectId ? GameEngine.getSect(selTile.sectId) : null;
      const ownerSect = selTile.owner ? GameEngine.getSect(selTile.owner) : null;
      const curPlayerTile = GameEngine.getTile(p.regionId, p.tileIndex);

      const btns = [];
      if (!sameTile) {
        if (sameRegion) {
          btns.push(`<button class="btn btn-primary" onclick="GameUI.onMoveToTile('${s.viewRegionId}', ${s.selectedTileIndex})" ${!p.alive ? 'disabled' : ''}>前往此处 (${cost}年)</button>`);
        } else if (curPlayerTile && curPlayerTile.type === 'teleport') {
          const tpMode = p.realmIndex <= 1 ? 'boat' : 'array';
          const tpCost = GameEngine.getCrossRegionCost(s.viewRegionId, tpMode);
          btns.push(`<button class="btn btn-primary" onclick="GameUI.onTeleport('${s.viewRegionId}', false, '${tpMode}')" ${!p.alive ? 'disabled' : ''}>${tpMode === 'boat' ? '乘商船' : '传送'}至此洲 (${GameUtils.formatNumber(tpCost)})</button>`);
        } else {
          btns.push(`<button class="btn btn-jade" onclick="GameUI.focusPlayerTile()">回到所在之地</button>`);
        }
        if (selTile.type === 'sect' && homeSect) {
          btns.push(`<button class="btn" onclick="GameUI.openMobileAction('sect')">查看宗门</button>`);
        } else if (selTile.type !== 'wild') {
          btns.push(`<button class="btn" onclick="GameUI.openMobileAction('facility')">地界设施</button>`);
        }
        btns.push(`<button class="btn" onclick="GameUI.openMobileAction('npcs')">在场修士 (${localCnt})</button>`);
        if (sameRegion && !isBottleneck) {
          btns.push(`<button class="btn btn-jade" onclick="GameUI.onPassOneYear()" ${!p.alive ? 'disabled' : ''}>过 1 年</button>`);
        } else {
          btns.push(`<button class="btn" onclick="GameUI.openBagModal()">储物袋 (${p.bag.length})</button>`);
        }
      } else {
        if (selTile.type === 'market') {
          btns.push(`<button class="btn btn-primary" onclick="GameUI.openMobileAction('facility')">进坊市买丹/购宝</button>`);
        } else if (selTile.type === 'secret') {
          btns.push(`<button class="btn btn-primary" onclick="GameUI.onEnterSecretRealm()" ${!p.alive ? 'disabled' : ''}>入秘境探幽</button>`);
        } else if (selTile.type === 'sect') {
          btns.push(`<button class="btn btn-primary" onclick="GameUI.openMobileAction('sect')">${homeSect && p.sectId === homeSect.id ? '宗门务 / 藏经阁' : '查看宗门 / 拜入'}</button>`);
        } else if (selTile.type === 'tianji') {
          btns.push(`<button class="btn btn-primary" onclick="GameUI.openMobileAction('facility')">打探情报 / 接悬赏</button>`);
        } else if (selTile.type === 'teleport') {
          btns.push(`<button class="btn btn-primary" onclick="GameUI.openMobileAction('facility')">启阵跨洲传送</button>`);
        } else {
          btns.push(`<button class="btn btn-primary" onclick="GameUI.onExploreWilderness('${s.viewRegionId}', ${s.selectedTileIndex})" ${!p.alive ? 'disabled' : ''}>在此游历寻缘</button>`);
        }

        if (isBottleneck) {
          btns.push(`<button class="btn btn-highlight-realm" onclick="GameUI.onNaturalBreakthrough()" ${!p.alive ? 'disabled' : ''}>${isMaxRealm ? '渡劫飞升' : `冲关破境 (${breakRate}%)`}</button>`);
        } else {
          btns.push(`<button class="btn btn-jade" onclick="GameUI.onPassOneYear()" ${!p.alive ? 'disabled' : ''}>过 1 年</button>`);
        }
        btns.push(`<button class="btn" onclick="GameUI.openMobileAction('npcs')">在场修士 (${localCnt})</button>`);
        if (ownerSect && selTile.type !== 'sect') {
          btns.push(`<button class="btn" onclick="GameUI.openMobileAction('sect')">领主·${GameUtils.escapeHtml(ownerSect.name.slice(0, 4))}</button>`);
        } else if (selTile.type === 'vein') {
          btns.push(`<button class="btn" onclick="GameUI.openMobileAction('facility')">地脉设施</button>`);
        } else {
          btns.push(`<button class="btn" onclick="GameUI.openBagModal()">储物袋 (${p.bag.length})</button>`);
        }
      }

      const typeSub = sameTile
        ? '主角当前在此 · 可直接择一而行'
        : (sameRegion ? `距此 ${cost} 年脚程` : '隔洲之地 · 需跨洲传送');
      mts.innerHTML = `
        <div class="mts-head">
          <div style="min-width:0;">
            <div class="mts-title">${GameUtils.escapeHtml(selTile.name)}</div>
            <div class="mts-sub">${typeSub} · 在场 ${localCnt} 人</div>
          </div>
          <button class="btn btn-sm" onclick="GameUI.openMobileAction('${selTile.type === 'sect' ? 'sect' : 'facility'}')">全部详录</button>
        </div>
        <div class="mts-actions">${btns.slice(0, 4).join('')}</div>
      `;
    }

    const pop = document.getElementById('seclude-popover');
    if (pop) {
      pop.innerHTML = `
        <button class="btn btn-primary" onclick="GameUI.closeMobileSheets(); GameUI.onPassOneYear()" ${!p.alive ? 'disabled' : ''}>过 1 年修炼</button>
        <button class="btn btn-jade" onclick="GameUI.closeMobileSheets(); GameUI.onSmartSeclusion()" ${!p.alive ? 'disabled' : ''}>闭关破层 / 疗伤</button>
        <button class="btn" onclick="GameUI.closeMobileSheets(); GameUI.onSeclude(10)" ${!p.alive ? 'disabled' : ''}>闭关 10 年</button>
        <button class="btn" onclick="GameUI.closeMobileSheets(); GameUI.onSeclude(50)" ${!p.alive ? 'disabled' : ''}>闭关 50 年</button>
        ${p.realmIndex >= 4 ? `<button class="btn btn-primary" onclick="GameUI.closeMobileSheets(); GameUI.onSeclude(200)" ${!p.alive ? 'disabled' : ''}>闭关 200 年</button>` : ''}
        <button class="btn ${isBottleneck ? 'btn-highlight-realm' : ''} ${p.realmIndex < 4 ? 'seclude-pop-full' : ''}" onclick="GameUI.closeMobileSheets(); GameUI.onNaturalBreakthrough()" ${!p.alive || !isBottleneck ? 'disabled' : ''}>${isMaxRealm ? '渡劫飞升' : (isBottleneck ? `冲关破境 (${breakRate}%)` : '冲关破境 (需圆满)')}</button>
      `;
    }

    const railEl = document.getElementById('left-panel');
    const inspEl = document.getElementById('right-panel');
    const bdEl = document.getElementById('sheet-backdrop');
    const lBtn = document.getElementById('dock-left-btn');
    const rBtn = document.getElementById('dock-right-btn');
    if (railEl) railEl.classList.toggle('sheet-open', ui.mobileSheet === 'rail');
    if (inspEl) inspEl.classList.toggle('sheet-open', ui.mobileSheet === 'inspector');
    if (bdEl) bdEl.classList.toggle('open', ui.mobileSheet !== null);
    if (lBtn) lBtn.classList.toggle('active', ui.mobileSheet === 'rail');
    if (rBtn) rBtn.classList.toggle('active', ui.mobileSheet === 'inspector');
  }

  function renderAll() {
    renderLeftPanel();
    renderCenterPanel();
    renderLogs();
    renderMobileBars();
    fn.applyPendingEventWriteLock();
  }

  // ================= NPC 详情与人物列传 & 社交 =================

  Object.assign(UI, { showTitleScreen, openHallOfFameModal, openSaveSlotsModal, openCreateCharModal, setCreateMode, setDraftGender, rerollDraftName, randomizeDraft, rerollDraftRegions, updateDraft, renderCreateCharModal, switchCenterTab, switchLeftTab, switchRightTab, switchToPlayerSectTab, setTileNpcPage, switchRegion, setLogFilter, toggleLogMajorOnly, setChronicleRegion, setRankingRegion, setRankingSort, openRegionRankings, selectTile, setSectPage, setRoguePage, toggleMobileSheet, closeMobileSheets, toggleSecludePop, openMobileAction, renderAll });
  Object.assign(fn, { enterGameView, pickLowestTierRegionId, initDraftChar, renderLeftPanel, renderCenterPanel, renderRegionTabs, renderMapGrid, renderRogueDirectory, renderChronicles, renderSectRankings, renderLogs, renderMobileBars });
})(window.GameUI);
