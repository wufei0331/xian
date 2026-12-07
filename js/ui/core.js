/**
 * =========================================================================
 * UI 共享状态、主题字号、粒子特效、只读锁、弹窗栈与实体超链接 (js/ui/core.js)
 * =========================================================================
 */
window.GameUI = (() => {
  const UI = {};
  const _ui = {
    PAPER_TEXTURES: GameArt.buildXuanPaperTextures() || { dayUrl: '', nightUrl: '' },
    SHANSHUI_TEXTURES: GameArt.buildShanshuiBackdrop() || { dayUrl: '', nightUrl: '' },
    mobileSheet: null,
    TILE_ICONS: {
    sect: '<svg class="tile-svg" viewBox="0 0 24 24"><path d="M2 10c4-1.5 7-4 10-6 3 2 6 4.5 10 6M5 10v9h14v-9M9 19v-5h6v5"/></svg>',
    market: '<svg class="tile-svg" viewBox="0 0 24 24"><path d="M4 9h16l-1.5 11h-13zM8 9a4 4 0 018 0"/></svg>',
    secret: '<svg class="tile-svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 8a4 4 0 014 4"/></svg>',
    tianji: '<svg class="tile-svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/></svg>',
    teleport: '<svg class="tile-svg" viewBox="0 0 24 24"><polygon points="12 3 20 12 12 21 4 12"/><circle cx="12" cy="12" r="2.5"/></svg>',
    vein: '<svg class="tile-svg" viewBox="0 0 24 24"><path d="M3 18l6-9 4 5 3-4 5 8z"/></svg>',
    wild: '<svg class="tile-svg" viewBox="0 0 24 24"><path d="M4 17c3-4 6-4 8 0s5 4 8 0"/></svg>'
  },
    PAGE_SIZE: 12,
    inGame: false,
    leftTab: 'main', // 'main' | 'status' | 'clan'
    rightTab: 'facility', // 'facility' | 'npcs' | 'sect'
    marketSubTab: 'pills', // 'pills' | 'treasure' | 'tasks'
    sectSubTab: 'overview', // 'overview' | 'tasks_vault' | 'members' | 'war_garrison'
    sectMemberSort: 'role',
    sectMemberFilter: 'all',
    sectMemberSearch: '',
    bagFilter: 'all',
    centerTab: 'map',
    logFilter: 'all',
    logMajorOnly: true,
    chronicleRegionFilter: 'all',
    rankingRegionFilter: 'all',
    rankingSortBy: 'power',
    intelSearchQuery: '',
    modalReturnStack: [],
    currentEventModalKind: null,
    eventModalShowingPending: false,
    modalTopZ: 1000,
    tileFactionFilter: 'all',
    collapsedFactionGroups: {},
    expandedFactionGroups: {},
    tileNpcPage: 1,
    sectPage: 1,
    roguePage: 1,
    npcModalTab: 'info', // 'info' | 'bio'
    currentModalNpcId: null,
    npcModalHistory: [],
    focusedNpcId: null,
    justLocatedTileKey: null,
    createMode: 'custom',
    draftRegions: null,
    draftChar: null,
    lastSeenYear: 0,
    lastSeenLogCount: 0,
    fxAnimFrame: null,
    THEME_STORAGE_KEY: 'xiuxian_ui_theme',
    FONT_SCALE_KEY: 'xiuxian_ui_font_scale',
    currentTheme: 'day',
    fontScale: 'md',
    FONT_LABELS: { md: '字·标准', lg: '字·偏大', xl: '字·特大' },
    SUN_ICON_SVG: '<svg class="ui-icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    MOON_ICON_SVG: '<svg class="ui-icon" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    SAFE_READONLY_ONCLICK_RE: /^GameUI\.(switch|selectTile|jumpToTile|focusPlayerTile|setLogFilter|toggleLogMajorOnly|setChronicleRegion|setRankingRegion|setRankingSort|openRegionRankings|setTileNpcPage|setSectPage|setRoguePage|setMarketSubTab|setSectSubTab|setSectMemberSort|setSectMemberFilter|onSectMemberSearch|setBagFilter|setTileFactionFilter|toggleFactionGroup|toggleExpandFactionGroup|openModal|closeModal|openNpcModal|goBackNpcModal|setNpcModalTab|openPlayerBioModal|openClanFamilyModal|openSectInspect|openMemorialModal|openChildInfoModal|openBagModal|openSaveSlotsModal|openSettingsModal|openWarHistoryModal|switchWarHistoryTab|openWarReportArchiveModal|openBattleHistoryModal|onShowWarReportByIdx|onReplayBattleLog|toggleMobileSheet|closeMobileSheets|openMobileAction|reopenPendingEvent|cycleFontScale|setFontScale|toggleTheme|goBackEventModal|onExportSave|onIntelSearch|showHallOfFameModal|startNewReincarnation|openCreateCharModal|confirmCreateChar|openHeirSelectionModal|onConfirmHeir|forceClearPendingEvent)/,
    LINK_STOPLIST: new Set(['散修', '掌门', '长老', '弟子', '圣子', '宗门', '大能', '修士', '前辈', '道友', '太上长老', '太上老祖', '天劫', '心魔', '秘境', '坊市', '传送阵', '天机分楼']),
    cachedLookupSig: '',
    cachedLookupData: null
  };
  const _fn = {};
  Object.defineProperty(UI, '_ui', { value: _ui, enumerable: false });
  Object.defineProperty(UI, '_fn', { value: _fn, enumerable: false });
  const ui = _ui;
  const fn = _fn;

  function applyFontScale(scale) {
    const s = (scale === 'lg' || scale === 'xl') ? scale : 'md';
    ui.fontScale = s;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
    const scaleMap = isMobile
      ? { md: '1.04', lg: '1.12', xl: '1.20' }
      : { md: '1.0', lg: '1.16', xl: '1.32' };
    const scaleStr = scaleMap[s];
    document.documentElement.setAttribute('data-font', s);
    if (document.documentElement.style) {
      if (document.documentElement.style.setProperty) {
        document.documentElement.style.setProperty('--ui-scale', scaleStr);
      }
      document.documentElement.style.fontSize = `${(13 * Number(scaleStr)).toFixed(2)}px`;
    }
    const label = ui.FONT_LABELS[s];
    const b1 = document.getElementById('font-scale-btn');
    const b2 = document.getElementById('title-font-btn');
    if (b1) b1.textContent = label;
    if (b2) b2.textContent = label;
  }

  function initFontScale() {
    let saved = 'md';
    try {
      const v = localStorage.getItem(ui.FONT_SCALE_KEY);
      if (v === 'md' || v === 'lg' || v === 'xl') saved = v;
    } catch (_) {}
    applyFontScale(saved);
  }

  function setFontScale(scale) {
    const s = (scale === 'lg' || scale === 'xl') ? scale : 'md';
    applyFontScale(s);
    try { localStorage.setItem(ui.FONT_SCALE_KEY, s); } catch (_) {}
    const sm = document.getElementById('settings-modal');
    if (sm && sm.classList.contains('open') && UI.openSettingsModal) UI.openSettingsModal();
  }

  function cycleFontScale() {
    const order = ['md', 'lg', 'xl'];
    const next = order[(order.indexOf(ui.fontScale) + 1) % order.length];
    setFontScale(next);
  }

  function applyThemeAttr(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    if (document.body) document.body.setAttribute('data-theme', theme);
    const texUrl = theme === 'day' ? ui.PAPER_TEXTURES.dayUrl : ui.PAPER_TEXTURES.nightUrl;
    const bgUrl = theme === 'day' ? ui.SHANSHUI_TEXTURES.dayUrl : ui.SHANSHUI_TEXTURES.nightUrl;
    if (texUrl && document.body && document.body.style) {
      const cssUrl = `url("${texUrl}")`;
      document.body.style.backgroundImage = cssUrl;
      if (document.documentElement.style && document.documentElement.style.setProperty) {
        document.documentElement.style.setProperty('--paper-tile-url', cssUrl);
      }
    }
    if (bgUrl && document.documentElement.style && document.documentElement.style.setProperty) {
      document.documentElement.style.setProperty('--shanshui-bg', `url("${bgUrl}")`);
    }
  }

  function hexToRgbTuple(hex) {
    if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return null;
    let full = hex.slice(1);
    if (full.length === 3) full = full.split('').map(c => c + c).join('');
    if (full.length !== 6) return null;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }

  function getSectTileWashRgb(sect) {
    const rgb = sect && hexToRgbTuple(sect.color);
    if (!rgb) return ui.currentTheme === 'day' ? '168, 120, 62' : '226, 184, 98';
    if (ui.currentTheme === 'day') {
      const r = Math.round(rgb[0] * 0.72 + 104 * 0.28);
      const g = Math.round(rgb[1] * 0.72 + 96 * 0.28);
      const b = Math.round(rgb[2] * 0.72 + 84 * 0.28);
      return `${r}, ${g}, ${b}`;
    }
    // 夜墨模式提亮为清润矿石粉彩，保证深色字体与夜景背景对比度
    const r = Math.round(rgb[0] * 0.56 + 236 * 0.44);
    const g = Math.round(rgb[1] * 0.56 + 228 * 0.44);
    const b = Math.round(rgb[2] * 0.56 + 210 * 0.44);
    return `${r}, ${g}, ${b}`;
  }

  function getSectDayGradientCss(sect, isHome) {
    let base = sect && hexToRgbTuple(sect.color) ? hexToRgbTuple(sect.color) : [168, 120, 62];
    const lum = (0.299 * base[0] + 0.587 * base[1] + 0.114 * base[2]) / 255;
    if (lum < 0.42) {
      const lift = Math.min(0.55, (0.42 - lum) * 1.25);
      base = [
        Math.round(base[0] * (1 - lift) + 216 * lift),
        Math.round(base[1] * (1 - lift) + 210 * lift),
        Math.round(base[2] * (1 - lift) + 196 * lift)
      ];
    }
    const mix = (cA, cB, wA) => [
      Math.round(cA[0] * wA + cB[0] * (1 - wA)),
      Math.round(cA[1] * wA + cB[1] * (1 - wA)),
      Math.round(cA[2] * wA + cB[2] * (1 - wA))
    ].join(', ');
    const xuanPaper = [249, 246, 238];
    if (isHome) {
      // 浅端=方案一（25%矿彩溶入宣底），深端=方案二（46%醇厚矿彩）
      const lightRgb = mix(base, xuanPaper, 0.26);
      const deepRgb = mix(base, xuanPaper, 0.46);
      return `background: linear-gradient(135deg, rgba(${lightRgb}, 0.92) 0%, rgba(${deepRgb}, 0.94) 100%); color: #171A18;`;
    }
    // 占领外域地界：16%（方案一浅晕）→ 32%（方案二浅实）
    const lightRgb = mix(base, xuanPaper, 0.16);
    const deepRgb = mix(base, xuanPaper, 0.32);
    return `background: linear-gradient(135deg, rgba(${lightRgb}, 0.90) 0%, rgba(${deepRgb}, 0.92) 100%);`;
  }

  function initTheme() {
    try {
      const saved = localStorage.getItem(ui.THEME_STORAGE_KEY);
      ui.currentTheme = (saved === 'night' || saved === 'day') ? saved : 'day';
    } catch (_) {
      ui.currentTheme = 'day';
    }
    applyThemeAttr(ui.currentTheme);
    updateThemeButtons();
  }

  function updateThemeButtons() {
    const isDay = ui.currentTheme === 'day';
    const titleHtml = isDay
      ? `${ui.MOON_ICON_SVG}<span>玄夜墨韵</span>`
      : `${ui.SUN_ICON_SVG}<span>素白宣纸</span>`;
    const iconHtml = isDay ? ui.MOON_ICON_SVG : ui.SUN_ICON_SVG;
    const b1 = document.getElementById('title-theme-btn');
    const b2 = document.getElementById('header-theme-btn');
    if (b1) b1.innerHTML = titleHtml;
    if (b2) {
      b2.innerHTML = iconHtml;
      b2.title = isDay ? '切换玄夜墨韵主题' : '切换素白宣纸主题';
    }
  }

  function toggleTheme() {
    ui.currentTheme = ui.currentTheme === 'day' ? 'night' : 'day';
    applyThemeAttr(ui.currentTheme);
    try { localStorage.setItem(ui.THEME_STORAGE_KEY, ui.currentTheme); } catch (_) {}
    updateThemeButtons();
    if (ui.inGame && GameEngine.getState()) UI.renderAll();
  }

  function getReadableColor(hex) {
    const rgb = hexToRgbTuple(hex);
    if (!rgb) return 'var(--gold-bright)';
    const [r, g, b] = rgb;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (ui.currentTheme === 'day') {
      if (lum <= 0.24) return hex;
      const factor = Math.min(0.65, 0.18 / Math.max(0.02, lum));
      return `rgb(${Math.round(r * factor)}, ${Math.round(g * factor)}, ${Math.round(b * factor)})`;
    }
    if (lum >= 0.48) return hex;
    return `rgb(${Math.round(r * 0.45 + 230 * 0.55)}, ${Math.round(g * 0.45 + 225 * 0.55)}, ${Math.round(b * 0.45 + 210 * 0.55)})`;
  }

  function getRootColor(tier) {
    if (tier === 'tian') return 'var(--root-tian)';
    if (tier === 'yi') return 'var(--root-yi)';
    if (tier === 'zhen') return 'var(--root-zhen)';
    return 'var(--root-wei)';
  }

  function triggerModalFx(kind, modalId = 'event-modal') {
    const modalEl = document.getElementById(modalId);
    const box = modalEl ? modalEl.querySelector('.modal-box') : null;
    if (box) {
      box.classList.remove('fx-impact', 'fx-breakthrough');
      void box.offsetWidth;
      if (kind === 'combat' || kind === 'fail') box.classList.add('fx-impact');
      else if (kind === 'breakthrough') box.classList.add('fx-breakthrough');
    }
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = document.getElementById('fx-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const rect = box ? box.getBoundingClientRect() : { left: window.innerWidth / 2 - 200, top: window.innerHeight / 2 - 150, width: 400, height: 300 };
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + Math.min(rect.height * 0.38, 130);

    const isBreak = kind === 'breakthrough';
    const isFail = kind === 'fail';
    const palette = isBreak
      ? (ui.currentTheme === 'day' ? ['#8c5907', '#0e633f', '#a36b14', '#49248a'] : ['#f2d272', '#7ee0ae', '#d0b2ff', '#fff3c4'])
      : (isFail
        ? (ui.currentTheme === 'day' ? ['#9c1b1b', '#853d04', '#595043'] : ['#f39393', '#f5b978', '#d98a3c'])
        : (ui.currentTheme === 'day' ? ['#9c1b1b', '#8c5907', '#13507d'] : ['#f2d272', '#f39393', '#8cd4fc']));

    const count = isBreak ? 34 : 22;
    const particles = [];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = isBreak ? (1.8 + Math.random() * 3.8) : (2.2 + Math.random() * 4.2);
      particles.push({
        x: cx + (Math.random() - 0.5) * 32,
        y: cy + (Math.random() - 0.5) * 16,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (isBreak ? 1.1 : 0.3),
        size: isBreak ? (2 + Math.random() * 3) : (1.8 + Math.random() * 2.5),
        color: palette[i % palette.length],
        alpha: 0.95,
        decay: isBreak ? (0.015 + Math.random() * 0.012) : (0.024 + Math.random() * 0.016)
      });
    }
    let ringRadius = 18;
    let ringAlpha = isBreak ? 0.55 : 0.35;

    if (ui.fxAnimFrame) cancelAnimationFrame(ui.fxAnimFrame);
    const step = () => {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      let alive = false;
      if (ringAlpha > 0.02) {
        alive = true;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
        ctx.strokeStyle = isBreak ? palette[0] : palette[1];
        ctx.globalAlpha = ringAlpha;
        ctx.lineWidth = isBreak ? 2.2 : 1.5;
        ctx.stroke();
        ctx.restore();
        ringRadius += isBreak ? 5.2 : 4.4;
        ringAlpha *= 0.9;
      }
      for (const pt of particles) {
        if (pt.alpha <= 0.02) continue;
        alive = true;
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vx *= 0.96;
        pt.vy = pt.vy * 0.96 + (isBreak ? -0.02 : 0.08);
        pt.alpha -= pt.decay;
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.alpha);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (alive) ui.fxAnimFrame = requestAnimationFrame(step);
      else { ctx.clearRect(0, 0, window.innerWidth, window.innerHeight); ui.fxAnimFrame = null; }
    };
    ui.fxAnimFrame = requestAnimationFrame(step);
  }

  function renderGenderBadge(ent) {
    if (!ent) return '';
    return ent.gender === 'female'
      ? '<span class="gender-female" title="女修">♀</span>'
      : '<span class="gender-male" title="男修">♂</span>';
  }

  function isReadonlyOnclick(fnStr) {
    const parts = (fnStr || '').split(';').map(x => x.trim()).filter(Boolean);
    return parts.length > 0 && parts.every(part => ui.SAFE_READONLY_ONCLICK_RE.test(part));
  }

  function hasPendingEvent() {
    return Boolean(GameEngine.getPendingEvent && GameEngine.getPendingEvent());
  }

  function applyPendingEventWriteLock() {
    const hasPending = hasPendingEvent();
    if (document.body) document.body.classList.toggle('is-pending-event', hasPending);
    const btn = document.getElementById('pending-event-badge-btn');
    if (btn) btn.style.display = hasPending ? 'inline-flex' : 'none';

    const lockRoots = [
      document.getElementById('left-panel'),
      document.getElementById('right-panel'),
      document.getElementById('mobile-tile-strip'),
      document.getElementById('seclude-popover'),
      document.getElementById('bag-modal'),
      document.getElementById('npc-modal'),
      (!ui.eventModalShowingPending ? document.getElementById('event-modal') : null)
    ].filter(Boolean);

    const s = GameEngine.getState();
    const isAlive = Boolean(s && s.player && s.player.alive);
    const dockYearBtn = document.getElementById('dock-year-btn');
    const dockSecludeBtn = document.getElementById('dock-seclude-btn');
    if (dockYearBtn) dockYearBtn.disabled = !isAlive || hasPending;
    if (dockSecludeBtn) dockSecludeBtn.disabled = !isAlive || hasPending;

    if (!hasPending || !isAlive) return;
    for (const root of lockRoots) {
      const btns = root.querySelectorAll('button[onclick]');
      for (const b of btns) {
        const fn = (b.getAttribute('onclick') || '').trim();
        if (!isReadonlyOnclick(fn)) {
          b.disabled = true;
          if (!b.dataset.origTitle) b.dataset.origTitle = b.title || '';
          b.title = '当前有未决重大事件（请点击顶栏【⚠️ 待决事件】完成抉择），写操作暂锁';
        }
      }
    }
  }

  function renderPendingEventBanner() {
    applyPendingEventWriteLock();
  }

  function gatePendingEvent() {
    if (!hasPendingEvent()) return false;
    UI.reopenPendingEvent();
    return hasPendingEvent();
  }

  function pushModalReturnAnchor() {
    const evModal = document.getElementById('event-modal');
    if (!evModal || !evModal.classList.contains('open')) return;
    if (ui.eventModalShowingPending && hasPendingEvent()) {
      ui.modalReturnStack.push({ kind: 'pending' });
    } else if (ui.currentEventModalKind) {
      ui.modalReturnStack.push({ kind: ui.currentEventModalKind });
    }
    if (ui.modalReturnStack.length > 8) ui.modalReturnStack.shift();
  }

  function updateEventModalBackBtn() {
    const b = document.getElementById('event-modal-back');
    if (b) b.style.display = ui.modalReturnStack.length > 0 ? 'inline-flex' : 'none';
  }

  function goBackEventModal() {
    if (ui.modalReturnStack.length === 0) return;
    const prev = ui.modalReturnStack.pop();
    if (prev.kind === 'pending') {
      UI.reopenPendingEvent();
    } else if (prev.kind === 'clan_family') {
      UI.openClanFamilyModal(true);
    } else if (prev.kind === 'player_bio') {
      UI.openPlayerBioModal(true);
    } else if (prev.kind === 'war_history:wars' || prev.kind === 'war_archive') {
      UI.openWarHistoryModal('wars', true);
    } else if (prev.kind === 'war_history:battles' || prev.kind === 'battle_archive') {
      UI.openWarHistoryModal('battles', true);
    }
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) {
      ui.modalTopZ += 1;
      el.style.zIndex = String(ui.modalTopZ);
      el.classList.add('open');
      if (id === 'event-modal') updateEventModalBackBtn();
    }
  }
  function forceCloseAllOpenModals() {
    if (typeof document !== 'undefined' && document.querySelectorAll) {
      document.querySelectorAll('.modal-backdrop.open').forEach(mel => mel.classList.remove('open'));
    }
    ['gameover-modal', 'event-modal', 'npc-modal', 'bag-modal', 'save-slots-modal', 'settings-modal', 'create-char-modal'].forEach(mid => {
      const mel = document.getElementById(mid);
      if (mel) mel.classList.remove('open');
    });
  }

  function resetModalAndPendingUiState() {
    ui.modalReturnStack = [];
    ui.eventModalShowingPending = false;
    ui.currentEventModalKind = null;
    ui.npcModalHistory = [];
    ui.mobileSheet = null;
    forceCloseAllOpenModals();
    updateEventModalBackBtn();
    const s = GameEngine.getState();
    if (s && s.player && s.player.alive) renderPendingEventBanner();
  }

  function closeModal(id, force = false) {
    const s = GameEngine.getState();
    if (id === 'gameover-modal' && !force && s && s.player && !s.player.alive) return;
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
    if (id === 'npc-modal') ui.npcModalHistory = [];
    if (id === 'event-modal') {
      ui.modalReturnStack = [];
      ui.eventModalShowingPending = false;
      ui.currentEventModalKind = null;
      updateEventModalBackBtn();
      renderPendingEventBanner();
      if (!force && s && s.player && !s.player.alive) {
        const goEl = document.getElementById('gameover-modal');
        if (!goEl || !goEl.classList.contains('open')) UI.showGameOverModal();
      }
    }
  }

  function renderPlayerLink(labelOverride = null) {
    const s = GameEngine.getState();
    if (!s || !s.player) return '';
    const txt = GameUtils.escapeHtml(labelOverride || s.player.name);
    return `<a href="javascript:void(0)" class="entity-link player-link" onclick="event.stopPropagation(); GameUI.openPlayerBioModal()" title="点击查看主角生平与道途列传">${txt}</a>`;
  }

  function renderSectLink(sectOrId, labelOverride = null) {
    const sect = typeof sectOrId === 'string' ? GameEngine.getSect(sectOrId) : sectOrId;
    if (!sect) return GameUtils.escapeHtml(labelOverride || '无门无派');
    const txt = GameUtils.escapeHtml(labelOverride || sect.name);
    const colStyle = sect.color ? `style="color:${getReadableColor(sect.color)};"` : '';
    return `<a href="javascript:void(0)" class="entity-link sect-link" ${colStyle} onclick="event.stopPropagation(); GameUI.openSectInspect('${sect.id}')" title="点击查看【${GameUtils.escapeHtml(sect.name)}】宗门详情">${txt}</a>`;
  }

  function renderLocationLink(regionId, tileIndex, labelText = null, focusNpcId = null) {
    const reg = GameEngine.getRegionConfig(regionId);
    const tile = GameEngine.getTile(regionId, tileIndex);
    const fallback = `${reg ? reg.name : ''}·${tile ? tile.name : '未知之地'}`;
    const label = GameUtils.escapeHtml(labelText || fallback);
    const npcArg = focusNpcId ? `'${focusNpcId}'` : 'null';
    return `<a href="javascript:void(0)" class="entity-link loc-link" onclick="event.stopPropagation(); GameUI.jumpToTile('${regionId}', ${tileIndex}, ${npcArg})" title="点击定位至舆图【${GameUtils.escapeHtml(fallback)}】">${label}</a>`;
  }

  function renderNpcInlineLink(npc, showOrigin = false) {
    if (!npc) return '<span>未知修士</span>';
    if (npc.isPlayer) return renderPlayerLink(npc.name);
    const link = `<a href="javascript:void(0)" class="entity-link npc-link" onclick="event.stopPropagation(); GameUI.openNpcModal('${npc.id}')" title="点击查探底细与生平列传">${GameUtils.escapeHtml(npc.name)}</a>`;
    if (!showOrigin) return link;
    const sect = npc.sectId ? GameEngine.getSect(npc.sectId) : null;
    const regCfg = npc.regionId ? GameEngine.getRegionConfig(npc.regionId) : null;
    const origin = sect ? `来自【${renderSectLink(sect)}】` : `${regCfg ? `【${GameUtils.escapeHtml(regCfg.name)}】` : ''}在野散修`;
    return `${link}<span class="muted-note" style="font-size:0.8462rem;">（${origin}）</span>`;
  }

  function renderEntityIdLink(id, fallbackText = '无') {
    if (!id) return GameUtils.escapeHtml(fallbackText);
    if (id === 'player') return renderPlayerLink();
    const live = GameEngine.getNpcById(id);
    if (live) return renderNpcInlineLink(live);
    const mem = GameEngine.getNpcMemorial ? GameEngine.getNpcMemorial(id) : null;
    if (mem) {
      return `<a href="javascript:void(0)" class="entity-link npc-link is-deceased" onclick="event.stopPropagation(); GameUI.openMemorialModal('${mem.id}')" title="故人已逝，点击追忆生平碑志">${GameUtils.escapeHtml(mem.name)}（已故）</a>`;
    }
    const disp = GameEngine.getEntityDisplayName(id);
    return `<span class="muted-note">${GameUtils.escapeHtml(disp)}</span>`;
  }

  function renderNpcInspectLink(npc) {
    return renderNpcInlineLink(npc, true);
  }

  function getEntityLookup() {
    const s = GameEngine.getState();
    if (!s) return null;
    const memKeys = s.memorialArchive ? Object.keys(s.memorialArchive).length : 0;
    const sig = `${s.year}|${s.npcs.length}|${s.rogueNpcs.length}|${s.sects.length}|${memKeys}|${s.player.name}`;
    if (ui.cachedLookupData && ui.cachedLookupSig === sig) return ui.cachedLookupData;

    const map = new Map();
    const addEntry = (name, info) => {
      if (!name || name.length < 2 || ui.LINK_STOPLIST.has(name)) return;
      if (!map.has(name)) map.set(name, info);
    };
    if (s.player && s.player.name) addEntry(s.player.name, { kind: 'player' });
    for (const n of s.npcs) addEntry(n.name, { kind: 'npc', id: n.id });
    for (const r of s.rogueNpcs) addEntry(r.name, { kind: 'npc', id: r.id });
    for (const sc of s.sects) addEntry(sc.name, { kind: 'sect', id: sc.id, color: sc.color });
    for (const rc of (s.regionConfigs || [])) {
      const rTiles = (s.regions && s.regions[rc.id]) || [];
      rTiles.forEach((t, ti) => {
        if (t && t.name) addEntry(t.name, { kind: 'loc', regionId: rc.id, tileIndex: ti });
      });
      if (rc && rc.name) addEntry(rc.name, { kind: 'loc', regionId: rc.id, tileIndex: 0 });
    }
    if (s.memorialArchive) {
      for (const m of Object.values(s.memorialArchive)) {
        if (m && m.name) addEntry(m.name, { kind: 'memorial', id: m.id });
      }
    }
    const names = Array.from(map.keys()).sort((a, b) => b.length - a.length);
    const escaped = names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = escaped.length > 0 ? new RegExp(`(${escaped.join('|')})`, 'g') : null;
    ui.cachedLookupSig = sig;
    ui.cachedLookupData = { map, regex };
    return ui.cachedLookupData;
  }

  function linkifyNarrativeText(htmlOrText) {
    if (!htmlOrText || typeof htmlOrText !== 'string') return '';
    const lookup = getEntityLookup();
    if (!lookup || !lookup.regex) return htmlOrText;

    const parts = htmlOrText.split(/(<[^>]+>)/g);
    let insideAnchor = 0;
    return parts.map(part => {
      if (!part) return '';
      if (part.startsWith('<') && part.endsWith('>')) {
        if (/^<a[\s>]/i.test(part)) insideAnchor += 1;
        else if (/^<\/a>/i.test(part)) insideAnchor = Math.max(0, insideAnchor - 1);
        return part;
      }
      if (insideAnchor > 0) return part;
      return part.replace(lookup.regex, (matched) => {
        const info = lookup.map.get(matched);
        if (!info) return matched;
        if (info.kind === 'player') {
          return `<a href="javascript:void(0)" class="entity-link player-link" onclick="event.stopPropagation(); GameUI.openPlayerBioModal()" title="查看主角生平">${matched}</a>`;
        }
        if (info.kind === 'sect') {
          const cStyle = info.color ? `style="color:${getReadableColor(info.color)};"` : '';
          return `<a href="javascript:void(0)" class="entity-link sect-link" ${cStyle} onclick="event.stopPropagation(); GameUI.openSectInspect('${info.id}')" title="查看宗门【${matched}】">${matched}</a>`;
        }
        if (info.kind === 'npc') {
          return `<a href="javascript:void(0)" class="entity-link npc-link" onclick="event.stopPropagation(); GameUI.openNpcModal('${info.id}')" title="查探【${matched}】背景">${matched}</a>`;
        }
        if (info.kind === 'loc') {
          return `<a href="javascript:void(0)" class="entity-link loc-link" onclick="event.stopPropagation(); GameUI.jumpToTile('${info.regionId}', ${info.tileIndex})" title="定位至【${matched}】">${matched}</a>`;
        }
        if (info.kind === 'memorial') {
          return `<a href="javascript:void(0)" class="entity-link npc-link is-deceased" onclick="event.stopPropagation(); GameUI.openMemorialModal('${info.id}')" title="追忆故人【${matched}】生平">${matched}</a>`;
        }
        return matched;
      });
    }).join('');
  }

  function openSectInspect(sectId) {
    const sect = GameEngine.getSect(sectId);
    if (!sect) return;
    const s = GameEngine.getState();
    if (!sect.alive) {
      const rCfg = GameEngine.getRegionConfig(sect.regionId);
      const relatedChronicles = (s.chronicles || []).filter(c => c.text && c.text.includes(sect.name)).slice(0, 6);
      showEventModal(`宗门旧志 · ${sect.name}（已覆灭）`, `
        <div class="soft-box soft-box-danger" style="margin-bottom:10px;">
          <strong style="color:var(--crimson-text);">此宗门已于九州浩劫中烟消云散</strong>
          <div class="detail-desc" style="margin-top:4px;">昔日驻地：${rCfg ? rCfg.name : '未知大洲'} · 规模：${sect.tierName}（${sect.styleLabel}）</div>
        </div>
        <p style="font-size:0.9615rem; color:var(--text-secondary); margin-bottom:10px;">${GameUtils.escapeHtml(sect.desc || '')}</p>
        <div style="font-weight:600; color:var(--gold-bright); font-size:0.9615rem; margin-bottom:5px;">九州史载残卷</div>
        ${relatedChronicles.length === 0 ? '<div class="muted-note">编年史中暂无该宗残余记载。</div>' : relatedChronicles.map(c => `<div class="bio-item"><span class="log-year">[天元 ${c.year} 年]</span>${linkifyNarrativeText(c.text)}</div>`).join('')}
      `);
      return;
    }
    closeModal('npc-modal');
    closeModal('event-modal');
    s.viewRegionId = sect.regionId;
    s.selectedTileIndex = sect.homeTileIndex;
    ui.justLocatedTileKey = `${sect.regionId}:${sect.homeTileIndex}`;
    ui.centerTab = 'map';
    ui.rightTab = 'sect';
    ui.sectPage = 1;
    UI.switchCenterTab('map');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) ui.mobileSheet = 'inspector';
    UI.renderAll();
  }

  function openMemorialModal(npcId, isReturnNav = false) {
    const mem = GameEngine.getNpcMemorial ? GameEngine.getNpcMemorial(npcId) : null;
    if (!isReturnNav) pushModalReturnAnchor();
    if (!mem) {
      showEventModal('故人碑志', '<p class="muted-note">岁月湮没，此位故人已无残卷可考。</p>');
      return;
    }
    const bio = mem.biography || [];
    ui.currentEventModalKind = `memorial:${npcId}`;
    ui.eventModalShowingPending = false;
    showEventModal(`故人碑志 · ${mem.name}`, `
      <div class="soft-box" style="margin-bottom:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
          <strong style="font-family:var(--font-serif); font-size:1.1538rem; color:var(--text-primary);">${GameUtils.escapeHtml(mem.name)}${renderGenderBadge(mem)}</strong>
          <span class="tag tag-danger">已故 · 天元 ${mem.deathYear} 年陨落（寿 ${mem.age} 岁）</span>
        </div>
        <div style="font-size:0.9231rem; color:var(--text-secondary); margin-top:6px;">
          生前所属：<strong>${(() => { const ms = mem.sectName ? GameEngine.findSectByName(mem.sectName) : null; return ms ? renderSectLink(ms) : GameUtils.escapeHtml(mem.sectName); })()}</strong>（${GameUtils.escapeHtml(mem.role)}） ｜ 最高境界：<strong style="color:var(--gold-bright);">${GameUtils.escapeHtml(mem.realmText)}</strong> ｜ 灵根：<strong style="color:${getRootColor(mem.rootTier)};">${GameUtils.escapeHtml(mem.rootName)}</strong>
        </div>
      </div>
      <div style="font-weight:600; color:var(--gold-bright); font-size:0.9615rem; margin-bottom:5px;">生平残卷</div>
      <div class="bio-list" style="max-height:240px; overflow-y:auto;">
        ${bio.length === 0 ? '<div class="muted-note">生前未留下显赫纪事。</div>' : bio.map(b => `<div class="bio-item"><span class="log-year">[第${b.year}年]</span>${linkifyNarrativeText(b.text)}</div>`).join('')}
      </div>
    `, '知晓', null, true);
  }

  function openChildInfoModal(childId) {
    const s = GameEngine.getState();
    const p = s && s.player;
    const ch = p && (p.children || []).find(c => c.id === childId);
    if (!ch) return;
    showEventModal(`膝下子嗣 · ${ch.name}`, `
      <div class="npc-detail-grid">
        <div class="stat-box"><div class="stat-label">姓名</div><div class="stat-value">${GameUtils.escapeHtml(ch.name)}${renderGenderBadge(ch)}</div></div>
        <div class="stat-box"><div class="stat-label">年岁</div><div class="stat-value">${ch.age} 岁（待成年入世）</div></div>
        <div class="stat-box"><div class="stat-label">资质灵根</div><div class="stat-value" style="color:${ch.spiritRoot ? getRootColor(ch.spiritRoot.tier) : 'inherit'};">${ch.spiritRoot ? ch.spiritRoot.subtypeName : '未测'}</div></div>
        <div class="stat-box"><div class="stat-label">周岁抓周</div><div class="stat-value">${ch.zhuazhouTag ? GameUtils.escapeHtml(ch.zhuazhouTag) : '未行抓周礼'}</div></div>
      </div>
      <p class="muted-note" style="margin-top:8px;">子嗣年满十六岁后将正式开脉修行，入列在世修士并自立门户或随你同宗问道。</p>
    `);
  }

  function goBackNpcModal() {
    if (ui.npcModalHistory.length === 0) return;
    const prevId = ui.npcModalHistory.pop();
    UI.openNpcModal(prevId, true, true);
  }

  function showEventModal(title, htmlBody, btnText = '知晓', fxKind = null, keepStack = false) {
    ui.eventModalShowingPending = false;
    if (!keepStack) {
      ui.modalReturnStack = [];
      ui.currentEventModalKind = null;
    }
    document.getElementById('event-modal-title').textContent = title;
    document.getElementById('event-modal-body').innerHTML = linkifyNarrativeText(htmlBody);
    document.getElementById('event-modal-footer').innerHTML =
      `<button class="btn btn-primary" onclick="GameUI.closeModal('event-modal')">${btnText}</button>`;
    openModal('event-modal');
    applyPendingEventWriteLock();
    if (fxKind) triggerModalFx(fxKind, 'event-modal');
  }

  // ================= 标题界面 & 多槽位存档管理 =================

  Object.assign(UI, { cycleFontScale, setFontScale, toggleTheme, goBackEventModal, openModal, closeModal, renderNpcInspectLink, openSectInspect, openMemorialModal, openChildInfoModal, goBackNpcModal });
  Object.assign(fn, { applyFontScale, initFontScale, applyThemeAttr, hexToRgbTuple, getSectTileWashRgb, getSectDayGradientCss, initTheme, updateThemeButtons, getReadableColor, getRootColor, triggerModalFx, renderGenderBadge, isReadonlyOnclick, hasPendingEvent, applyPendingEventWriteLock, renderPendingEventBanner, gatePendingEvent, forceCloseAllOpenModals, resetModalAndPendingUiState, pushModalReturnAnchor, updateEventModalBackBtn, renderPlayerLink, renderSectLink, renderLocationLink, renderNpcInlineLink, renderEntityIdLink, getEntityLookup, linkifyNarrativeText, showEventModal });
  return UI;
})();
