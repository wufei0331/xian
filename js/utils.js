/**
 * =========================================================================
 * 凡人流修仙沙盒 · 通用工具集 (js/utils.js)
 * 依赖 js/data.js (window.GameConfig)，无 ES Module 依赖
 * =========================================================================
 */
window.GameUtils = (() => {
  let idSeq = 1;
  function nextId(prefix = 'id') { return `${prefix}_${idSeq++}`; }
  function syncIdSeq(val) { idSeq = Math.max(idSeq, Number(val) || 1); }
  function getIdSeq() { return idSeq; }
  function resetIdSeq() { idSeq = 1; }
  function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
  function randFloat(min, max) { return Math.random() * (max - min) + min; }
  function clamp(val, min, max) { return Math.max(min, Math.min(max, val)); }

  function genName(gender = 'male', existingNameSet = null, customSurname = null) {
    const s = GameConfig.SURNAMES;
    const isFemale = gender === 'female';
    const fPool = isFemale ? GameConfig.FEMALE_NAME_FIRST : GameConfig.MALE_NAME_FIRST;
    const lPool = isFemale ? GameConfig.FEMALE_NAME_SECOND : GameConfig.MALE_NAME_SECOND;

    for (let attempt = 0; attempt < 30; attempt++) {
      const surname = customSurname || s[randInt(0, s.length - 1)];
      const surLast = surname.slice(-1);
      const isSingle = Math.random() < 0.30;
      let candidate = '';
      if (isSingle) {
        let second = lPool[randInt(0, lPool.length - 1)];
        if (second === surLast) second = lPool[randInt(0, lPool.length - 1)];
        if (second === surLast) continue;
        candidate = surname + second;
      } else {
        const first = fPool[randInt(0, fPool.length - 1)];
        const second = lPool[randInt(0, lPool.length - 1)];
        if (first === second || first === surLast || second === surLast) continue;
        candidate = surname + first + second;
      }
      if (!existingNameSet || !existingNameSet.has(candidate)) return candidate;
    }
    const fallbackSurname = customSurname || s[randInt(0, s.length - 1)];
    return fallbackSurname + fPool[randInt(0, fPool.length - 1)] + lPool[randInt(0, lPool.length - 1)];
  }

  function formatNumber(n) { return Math.round(n).toLocaleString('zh-CN'); }
  function formatRealm(realmIndex, subStage) {
    return `${GameConfig.REALMS[realmIndex].name} · ${GameConfig.SUB_STAGES[subStage].name}`;
  }

  function getMoralityTag(val) {
    if (val >= 60) return '正道楷模';
    if (val >= 20) return '心存善念';
    if (val > -20) return '毁誉参半';
    if (val > -60) return '阴狠狡诈';
    return '魔道巨擘';
  }

  function getLoyaltyTag(val, isRogue) {
    if (isRogue) return '无门无派';
    if (val >= 80) return '忠心耿耿';
    if (val >= 50) return '尚算安分';
    if (val >= 25) return '心怀异志';
    return '离心离德';
  }

  function getTreasuryFuzzyTag(treasury) {
    if (treasury >= 200000) return '富可敌国（模糊）';
    if (treasury >= 25000) return '底蕴深厚（模糊）';
    if (treasury >= 3000) return '颇有积蓄（模糊）';
    return '捉襟见肘（模糊）';
  }

  function getAggressivenessFuzzyTag(aggr) {
    if (aggr >= 75) return '穷兵黩武（模糊）';
    if (aggr >= 50) return '野心勃勃（模糊）';
    if (aggr >= 25) return '进退有度（模糊）';
    return '韬光养晦（模糊）';
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  return {
    nextId, syncIdSeq, getIdSeq, resetIdSeq, randInt, randFloat, clamp, genName,
    formatNumber, formatRealm, getMoralityTag, getLoyaltyTag,
    getTreasuryFuzzyTag, getAggressivenessFuzzyTag, escapeHtml
  };
})();
