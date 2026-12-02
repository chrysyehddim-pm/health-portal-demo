(function(){
  const $ = (id) => document.getElementById(id);
  const recordsData = window.GOHEALTH_DATA?.brainRecords || {};
  const sampleGames = Array.isArray(recordsData.games) ? recordsData.games : [];
  const sampleBadges = Array.isArray(recordsData.badges) ? recordsData.badges : [];
  const summary = recordsData.summary || {};
  const query = new URLSearchParams(window.location.search);
  const stage = query.get('stage') === 'p16' ? 'p16' : 'p15';
  const requestedPrState = query.get('prState') || 'ready';
  const prState = ['ready', 'pending', 'insufficient', 'missing-age', 'delayed'].includes(requestedPrState)
    ? requestedPrState
    : 'ready';
  const scenario = query.get('scenario') || (requestedPrState === 'no-record' ? 'inactive' : '');
  const games = sampleGames.map(game => {
    if(scenario === 'new' || (scenario === 'one-empty' && game.id === 'focus')){
      return { ...game, records: [], totalChallenges: 0 };
    }
    return game;
  });
  const badges = scenario === 'new'
    ? sampleBadges.map(badge => ({ ...badge, earned: false, earnedAt: null, progress: 0, cardStatus: null, progressCaption: null }))
    : sampleBadges;
  const sampleDate = scenario === 'inactive' ? '2026/12/10' : summary.referenceDate;
  const dayInMs = 24 * 60 * 60 * 1000;
  const emptyCopy = '近 90 天尚無完成紀錄';
  let selectedGameId = games[0]?.id || '';
  let feedbackTimer = null;
  let lastFocusedElement = null;

  const safe = (value) => String(value ?? '').replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]));
  const chartColors = {
    blue: '#3b82f6',
    purple: '#8b5cf6',
    orange: '#f97316',
    emerald: '#10b981'
  };

  function recordTimestamp(record){
    const normalizedDate = String(record?.date || '').replaceAll('/', '-');
    const timestamp = Date.parse(`${normalizedDate}T${record?.time || '00:00'}:00+08:00`);
    return Number.isNaN(timestamp) ? 0 : timestamp;
  }

  function isCompleted(record){
    return !record?.status || ['success', 'completed'].includes(record.status);
  }

  function recentRecords(completed){
    const end = recordTimestamp({ date: sampleDate }) + dayInMs;
    const start = end - 90 * dayInMs;
    return completed.filter(record => {
      const timestamp = recordTimestamp(record);
      return timestamp >= start && timestamp < end;
    }).slice(0, 10);
  }

  function formatRecordTime(record){
    const parts = String(record?.date || '').split('/');
    const date = parts.length === 3 ? `${parts[1]}/${parts[2]}` : String(record?.date || '—');
    return { date, time: record?.time || '—' };
  }

  function formatFullDate(date){
    const parts = String(date || '').split('/');
    return parts.length === 3 ? `${parts[0]} 年 ${Number(parts[1])} 月 ${Number(parts[2])} 日` : String(date || '—');
  }

  function renderSummary(){
    const monthKey = sampleDate.slice(0, 7);
    const completed = games.flatMap(game => (game.records || []).filter(isCompleted));
    const monthly = completed.filter(record => record.date.startsWith(monthKey));
    const ranked = games.map((game, index) => {
      const monthlyRecords = (game.records || []).filter(record => isCompleted(record) && String(record.date).startsWith(monthKey));
      return {
        index,
        name: game.name,
        count: monthlyRecords.length,
        latest: monthlyRecords.reduce((value, record) => Math.max(value, recordTimestamp(record)), 0)
      };
    }).filter(game => game.count > 0)
      .sort((a, b) => b.count - a.count || b.latest - a.latest || a.index - b.index);
    const latest = completed.sort((a, b) => recordTimestamp(b) - recordTimestamp(a))[0];
    $('summary-days').textContent = new Set(monthly.map(record => record.date)).size;
    $('summary-games').textContent = monthly.length;
    $('summary-date').textContent = latest?.date || '—';
    $('summary-favorite').textContent = ranked[0]?.name || '本月尚無紀錄';
  }

  function renderStage(){
    const badgesSection = $('badges-section');
    badgesSection?.classList.toggle('hidden-view', stage !== 'p16');
  }

  function renderTabs(){
    $('game-tabs').innerHTML = games.map(game => `
      <button class="game-tab ${game.id === selectedGameId ? 'active' : ''}" id="game-tab-${safe(game.id)}" type="button" role="tab" aria-selected="${game.id === selectedGameId}" aria-controls="game-record-panel" data-game-id="${safe(game.id)}" tabindex="${game.id === selectedGameId ? '0' : '-1'}">
        <i class="fa-solid ${safe(game.icon)}" aria-hidden="true"></i>
        <span class="game-tab-copy">
          <span>${safe(game.name)}</span>
          <small class="game-tab-status"><i class="fa-solid fa-check" aria-hidden="true"></i> 已選擇</small>
        </span>
      </button>
    `).join('');

    document.querySelectorAll('.game-tab').forEach((button, index) => {
      button.addEventListener('click', () => selectGame(button.dataset.gameId));
      button.addEventListener('keydown', event => {
        if(!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1;
        const nextIndex = (index + direction + games.length) % games.length;
        const nextGame = games[nextIndex];
        selectGame(nextGame.id);
        document.getElementById(`game-tab-${nextGame.id}`)?.focus();
      });
    });
  }

  function showSwitchFeedback(game, switched = false){
    const feedback = $('game-switch-feedback');
    if(!feedback || !game || !switched) return;
    clearTimeout(feedbackTimer);
    feedback.innerHTML = `<i class="fa-solid fa-circle-check" aria-hidden="true"></i> 已切換為：<strong>${safe(game.name)}</strong>`;
    feedback.classList.remove('hidden-view');
    feedbackTimer = window.setTimeout(() => {
      feedback.classList.add('hidden-view');
      feedback.textContent = '';
    }, 1800);
  }

  function levelNumber(value){
    const match = String(value || '').match(/\d+/);
    return match ? match[0] : '';
  }

  function levelContext(value){
    const number = levelNumber(value);
    return number ? `挑戰等級 ${number}` : '挑戰等級 —';
  }

  function levelFull(value){
    const number = levelNumber(value);
    return number ? `第 ${number} 級` : '—';
  }

  function levelShort(value){
    const number = levelNumber(value);
    return number ? `${number}級` : '—';
  }

  function renderRecentPerformance(game, hasRecentRecords){
    const performance = game.recentPerformance || {};
    const pr = Number(performance.pr);
    const updatedDate = performance.updatedAt ? formatFullDate(performance.updatedAt) : '';
    const referenceUpdate = updatedDate ? `同齡參考資料更新：${updatedDate}` : '同齡參考資料每日更新';
    const view = {
      ready: {
        label: '你的綜合表現',
        result: Number.isFinite(pr) ? `超過約 <strong>${pr}%</strong> 的同齡參考紀錄` : '目前尚無可顯示的參考結果',
        level: levelContext(performance.level),
        status: '近 90 天內個人最佳有效紀錄',
        note: '綜合參考完成時間與正確情況。',
        updated: referenceUpdate
      },
      'no-record': {
        label: '',
        result: emptyCopy,
        level: '',
        status: '',
        note: '有有效完成紀錄及同齡參考資料時，即可查看。',
        updated: ''
      },
      pending: {
        label: '你的綜合表現',
        result: Number.isFinite(pr) ? `超過約 <strong>${pr}%</strong> 的同齡參考紀錄` : '目前尚無可顯示的參考結果',
        level: levelContext(performance.level),
        status: '近 90 天內個人最佳有效紀錄',
        note: '同齡參考資料更新中，目前使用上次完成更新的資料。',
        updated: referenceUpdate
      },
      insufficient: {
        label: '同齡互動參考',
        result: '參考資料累積中',
        level: levelContext(performance.level),
        status: '同條件參考資料累積中',
        note: '已有有效完成紀錄，待參考資料足夠後顯示。',
        updated: referenceUpdate
      },
      'missing-age': {
        label: '同齡互動參考',
        result: '暫時無法建立同齡參考',
        level: levelContext(performance.level),
        status: '暫時無法建立同齡參考',
        note: '目前缺少年齡區間資料，暫無法產生參考結果。',
        updated: referenceUpdate
      },
      delayed: {
        label: '你的綜合表現',
        result: Number.isFinite(pr) ? `超過約 <strong>${pr}%</strong> 的同齡參考紀錄` : '目前尚無可顯示的參考結果',
        level: levelContext(performance.level),
        status: '資料更新稍有延遲',
        note: '目前顯示最近一次成功更新的參考結果。',
        updated: updatedDate ? referenceUpdate : '同齡參考資料更新稍有延遲'
      }
    }[hasRecentRecords ? prState : 'no-record'];

    $('peer-result-label').textContent = view.label;
    $('peer-result-copy').innerHTML = view.result;
    $('peer-performance-level').textContent = view.level;
    $('peer-status-text').textContent = view.status;
    $('peer-note-text').textContent = view.note;
    $('peer-updated').textContent = view.updated;
    $('peer-updated').hidden = !view.updated;
    $('peer-status-text').parentElement.hidden = !view.status;
  }

  function renderChart(game, newestFirst){
    const chart = $('record-chart');
    const records = [...newestFirst].reverse();
    $('chart-order-hint').hidden = !records.length;
    $('record-comparison-note').hidden = !records.length;
    if(!records.length){
      chart.closest('.record-chart-scroll').hidden = true;
      $('chart-empty').hidden = false;
      return;
    }
    chart.closest('.record-chart-scroll').hidden = false;
    $('chart-empty').hidden = true;

    const width = 360;
    const height = 180;
    const padding = { top: 28, right: 18, bottom: 28, left: 40 };
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;
    const values = records.map(record => Number(record.seconds));
    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    const minValue = Math.max(0, Math.floor((rawMin - 10) / 10) * 10);
    const maxValue = Math.ceil((rawMax + 10) / 10) * 10;
    const range = Math.max(10, maxValue - minValue);
    const firstPointX = padding.left + 12;
    const lastPointX = width - padding.right;
    const xAt = index => {
      if(records.length === 1) return padding.left + plotWidth / 2;
      return firstPointX + (lastPointX - firstPointX) * index / (records.length - 1);
    };
    const yAt = value => padding.top + ((maxValue - value) / range) * plotHeight;
    const color = chartColors[game.accent] || chartColors.emerald;

    const grid = Array.from({ length: 4 }, (_, index) => {
      const value = maxValue - (range * index) / 3;
      const y = padding.top + (plotHeight * index) / 3;
      return `<line class="chart-grid" x1="${padding.left}" y1="${y}" x2="${width - padding.right}" y2="${y}"></line>
        <text class="chart-axis-label" x="${padding.left - 8}" y="${y + 4}" text-anchor="end">${Math.round(value)}</text>`;
    }).join('');

    const points = records.map((record, index) => `${xAt(index)},${yAt(record.seconds)}`).join(' ');
    const dots = records.map((record, index) => {
      const x = xAt(index);
      const y = yAt(record.seconds);
      const compactLevel = levelShort(record.level);
      const accessibleLevel = levelFull(record.level);
      return `<g tabindex="0" role="img" aria-label="${safe(record.date)} ${safe(record.time)}，${safe(accessibleLevel)}，完成 ${safe(record.seconds)} 秒">
        <title>${safe(record.date)} ${safe(record.time)}・${safe(accessibleLevel)}・${safe(record.seconds)} 秒</title>
        <text class="chart-level" x="${x}" y="${Math.max(13, y - 10)}">${safe(compactLevel)}</text>
        <circle class="chart-dot" cx="${x}" cy="${y}" r="5" fill="${color}"></circle>
      </g>`;
    }).join('');

    chart.innerHTML = `
      <title id="chart-title">${safe(game.name)}近期完成時間折線圖</title>
      <desc id="chart-description">近 90 天，最多顯示最新 10 筆完成紀錄。每筆標示挑戰等級，從左到右由較早到最近。</desc>
      ${grid}
      <polyline class="chart-line" points="${points}" stroke="${color}"></polyline>
      ${dots}
      <text class="chart-order-label" x="${padding.left}" y="${height - 10}" text-anchor="start">較早</text>
      <text class="chart-order-label" x="${width - padding.right}" y="${height - 10}" text-anchor="end">最近</text>
    `;
  }

  function renderList(list){
    $('record-list-header').hidden = !list.length;
    $('record-list').innerHTML = list.length ? list.map(record => {
      const completed = formatRecordTime(record);
      return `
      <article class="record-row" aria-label="${safe(record.date)} ${safe(record.time)}，${safe(levelFull(record.level))}，完成 ${safe(record.seconds)} 秒">
        <time datetime="${safe(record.date.replaceAll('/', '-'))}T${safe(record.time)}"><span>${safe(completed.date)}</span><small>${safe(completed.time)}</small></time>
        <span class="level-badge">${safe(levelFull(record.level))}</span>
        <strong>${safe(record.seconds)} <span>秒</span></strong>
      </article>`;
    }).join('') : `<p class="record-empty">${emptyCopy}</p>`;
  }

  function renderGame(){
    const game = games.find(item => item.id === selectedGameId);
    if(!game) return;
    const records = Array.isArray(game.records) ? game.records : [];
    const completed = records.filter(isCompleted).sort((a, b) => recordTimestamp(b) - recordTimestamp(a));
    const latest = completed[0];
    const recent = recentRecords(completed);
    $('selected-game-name').textContent = game.name;
    $('selected-game-icon').className = `selected-game-icon accent-${game.accent || 'emerald'}`;
    $('selected-game-icon').innerHTML = `<i class="fa-solid ${safe(game.icon)}"></i>`;
    $('latest-level').textContent = latest ? levelFull(latest.level) : '尚無紀錄';
    $('challenge-count').textContent = game.totalChallenges ?? records.length;
    renderRecentPerformance(game, recent.length > 0);
    renderChart(game, recent);
    renderList(recent);
  }

  function renderBadges(){
    const earnedCount = badges.filter(badge => badge.earned).length;
    $('badge-earned-count').textContent = `已取得 ${earnedCount}／${badges.length}`;
    $('badge-total-count').textContent = badges.length;
    $('all-badges-count').textContent = `${earnedCount}／${badges.length}`;
    $('all-badges-summary').textContent = `已取得 ${earnedCount} 枚，還有 ${badges.length - earnedCount} 枚等你一起收藏`;

    const mostRecentEarned = badges
      .filter(badge => badge.earned && badge.earnedAt)
      .sort((a, b) => String(b.earnedAt).localeCompare(String(a.earnedAt)))[0];
    const closestLocked = badges
      .filter(badge => !badge.earned && Number(badge.target) > 0)
      .sort((a, b) => (Number(b.progress) / Number(b.target)) - (Number(a.progress) / Number(a.target)))[0];
    const previewBadges = [mostRecentEarned, closestLocked].filter(Boolean);
    if(previewBadges.length < 2){
      badges.filter(badge => !previewBadges.includes(badge)).slice(0, 2 - previewBadges.length).forEach(badge => previewBadges.push(badge));
    }

    $('badge-preview-grid').innerHTML = previewBadges.map(badgeCard).join('');
    $('all-badges-grid').innerHTML = badges.map(badgeCard).join('');
    document.querySelectorAll('[data-badge-id]').forEach(button => {
      button.addEventListener('click', () => {
        const fromAllBadges = Boolean(button.closest('#modal-all-badges'));
        if(fromAllBadges) closeRecordsModal('modal-all-badges', false);
        showBadgeModal(button.dataset.badgeId);
        if(fromAllBadges) lastFocusedElement = $('badge-view-all');
      });
    });
  }

  function badgeCard(badge){
    const cappedProgress = Math.min(Number(badge.progress) || 0, Number(badge.target) || 0);
    const status = badge.cardStatus || (badge.earned ? '已取得' : `${cappedProgress}／${badge.target}`);
    return `
      <button class="badge-card ${badge.earned ? 'earned' : 'locked'} tone-${safe(badge.tone)}" type="button" data-badge-id="${safe(badge.id)}" aria-label="${safe(badge.name)}，${badge.earned ? '已取得' : '尚未取得'}，查看取得方式">
        <span class="badge-icon"><i class="fa-solid ${safe(badge.icon)}" aria-hidden="true"></i></span>
        <span class="badge-card-copy">
          <strong>${safe(badge.name)}</strong>
          <span class="badge-category">${safe(badge.category || '健康徽章')}</span>
          <small>${safe(status)}</small>
        </span>
        <i class="fa-solid fa-chevron-right badge-chevron" aria-hidden="true"></i>
      </button>
    `;
  }

  function openModal(id){
    const modal = $(id);
    if(!modal) return;
    lastFocusedElement = document.activeElement;
    modal.classList.remove('hidden-view');
    document.body.classList.add('modal-open');
    const sheet = modal.querySelector('.records-info-sheet');
    if(sheet) sheet.scrollTop = 0;
    (modal.querySelector('[data-modal-initial-focus]') || modal.querySelector('button'))?.focus({ preventScroll: true });
  }

  function closeRecordsModal(id, restoreFocus = true){
    $(id)?.classList.add('hidden-view');
    const hasOpenModal = ['modal-peer-info', 'modal-badge-info', 'modal-all-badges'].some(modalId => !$(modalId)?.classList.contains('hidden-view'));
    document.body.classList.toggle('modal-open', hasOpenModal);
    if(restoreFocus) lastFocusedElement?.focus?.();
  }

  function showBadgeModal(badgeId){
    const badge = badges.find(item => item.id === badgeId);
    if(!badge) return;
    $('badge-modal-icon').className = `badge-modal-icon tone-${badge.tone}`;
    $('badge-modal-icon').innerHTML = `<i class="fa-solid ${safe(badge.icon)}"></i>`;
    $('badge-modal-status').textContent = badge.earned ? '已取得徽章' : '再一起完成一小步';
    $('badge-modal-title').textContent = badge.name;
    $('badge-modal-description').textContent = badge.description;
    $('badge-modal-rule').textContent = badge.rule;
    $('badge-modal-progress').textContent = `${Math.min(badge.progress, badge.target)}／${badge.target}`;
    $('badge-modal-progress-fill').style.width = `${Math.min(100, (badge.progress / badge.target) * 100)}%`;
    $('badge-modal-earned-at').textContent = badge.progressCaption || (badge.earnedAt ? `取得日期：${formatFullDate(badge.earnedAt)}・徽章永久保留` : '完成條件後會自動取得並永久保留');
    openModal('modal-badge-info');
  }

  function selectGame(gameId){
    if(!games.some(game => game.id === gameId)) return;
    selectedGameId = gameId;
    renderTabs();
    renderGame();
    showSwitchFeedback(games.find(game => game.id === gameId), true);
  }

  document.addEventListener('DOMContentLoaded', () => {
    renderStage();
    renderSummary();
    renderBadges();
    renderTabs();
    renderGame();
    $('peer-info-button')?.addEventListener('click', () => openModal('modal-peer-info'));
    $('badge-view-all')?.addEventListener('click', () => openModal('modal-all-badges'));
    document.querySelectorAll('[data-close-modal]').forEach(button => {
      button.addEventListener('click', () => closeRecordsModal(button.dataset.closeModal));
    });
    ['modal-peer-info', 'modal-badge-info', 'modal-all-badges'].forEach(id => {
      $(id)?.addEventListener('click', () => closeRecordsModal(id));
    });
    document.addEventListener('keydown', event => {
      if(event.key !== 'Escape') return;
      const openModalId = ['modal-badge-info', 'modal-all-badges', 'modal-peer-info']
        .find(id => !$(id)?.classList.contains('hidden-view'));
      if(openModalId) closeRecordsModal(openModalId);
    });
  });
})();
