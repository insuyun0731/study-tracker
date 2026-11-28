/*!
 * study-app.js — 화면 렌더링과 상호작용
 * 데이터: data/study-log.json (http) 또는 data/study-log.embed.js (file:// 오프라인)
 * 계산: StudyCore / 차트: StudyCharts / 동기화: StudySync (Supabase)
 */
(function () {
  'use strict';

  var Core = window.StudyCore;
  var Charts = window.StudyCharts;
  var Sync = window.StudySync || null;
  if (!Core || !Charts) { return; }

  var STORE_DAYS = 'study-tracker:v1:days';
  var STORE_GOALS = 'study-tracker:v1:goals';
  var STORE_META = 'study-tracker:v1:meta';

  var state = {
    base: null,
    data: null,
    monthKey: null,
    today: null,
    selectedDate: null,
    entries: {},          // { '2026-11-28': { minutes: 90, at: 1764... } }
    goals: {},            // { '2026-11': { minutes: 3300, at: ... } }
    overrides: {},        // applyOverrides 용 분 단위 map (파생)
    goalOverrides: {},    // 파생
    remoteBriefings: {},  // 다른 기기가 올린 브리핑 (공식 JSON 우선)
    resetAt: 0,
    sync: { status: 'idle', detail: '', at: null },
    syncReady: false,
    syncDirty: false,
    source: 'json',
    fatal: null
  };

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function has(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }

  /* ---------------- 저장소 ---------------- */

  function readStore(key) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) { return {}; }
      var obj = JSON.parse(raw);
      return (obj && typeof obj === 'object') ? obj : {};
    } catch (e) { return {}; }
  }
  function writeStore(key, obj) {
    try { window.localStorage.setItem(key, JSON.stringify(obj)); return true; }
    catch (e) { return false; }
  }

  /** 저장된 값을 { minutes, at } 형태로 통일한다 (예전 숫자 저장값도 읽는다). */
  function readEntryMap(key) {
    var raw = readStore(key), out = {};
    for (var k in raw) {
      if (!has(raw, k)) { continue; }
      var v = raw[k];
      var minutes = (v && typeof v === 'object') ? Number(v.minutes) : Number(v);
      var at = (v && typeof v === 'object') ? Number(v.at) : 0;
      if (!isFinite(minutes)) { continue; }
      out[k] = { minutes: Math.max(0, Math.round(minutes)), at: isFinite(at) && at > 0 ? Math.round(at) : 0 };
    }
    return out;
  }

  function readMeta() {
    var m = readStore(STORE_META);
    return {
      resetAt: Math.max(0, Number(m.resetAt) || 0),
      lastSyncAt: Number(m.lastSyncAt) || 0
    };
  }
  function writeMeta() {
    writeStore(STORE_META, { resetAt: state.resetAt, lastSyncAt: state.sync.at || 0 });
  }

  /* ---------------- 데이터 로드 ---------------- */

  function isValidLog(obj) {
    return !!(obj && typeof obj === 'object' && obj.days && typeof obj.days === 'object');
  }

  function loadData() {
    var fallback = function () {
      if (isValidLog(window.STUDY_LOG_FALLBACK)) { return { data: window.STUDY_LOG_FALLBACK, source: 'embed' }; }
      throw new Error('내장 데이터(data/study-log.embed.js)가 없습니다.');
    };
    if (typeof window.fetch !== 'function') {
      return Promise.resolve(fallback());
    }
    return window.fetch('data/study-log.json', { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) { throw new Error('HTTP ' + res.status); }
        return res.json();
      })
      .then(function (json) {
        if (!isValidLog(json)) { throw new Error('JSON 구조가 올바르지 않습니다.'); }
        return { data: json, source: 'json' };
      })
      .catch(function () { return fallback(); });
  }

  function mergeData() {
    var overrides = {};
    var k;
    for (k in state.entries) {
      if (has(state.entries, k) && Core.parseKey(k)) { overrides[k] = state.entries[k].minutes; }
    }
    var merged = Core.applyOverrides(state.base, overrides);
    state.overrides = overrides;

    var goalOverrides = {};
    for (k in state.goals) {
      if (has(state.goals, k) && Core.monthInfo(k) && state.goals[k].minutes > 0) {
        merged.monthlyGoals[k] = state.goals[k].minutes;
        goalOverrides[k] = state.goals[k].minutes;
      }
    }
    state.goalOverrides = goalOverrides;

    var briefings = {};
    for (k in state.remoteBriefings) {
      if (has(state.remoteBriefings, k) && Core.parseKey(k)) { briefings[k] = state.remoteBriefings[k]; }
    }
    var baseBriefings = Core.briefingsMap(state.base);
    for (k in baseBriefings) {
      if (has(baseBriefings, k) && Core.parseKey(k)) { briefings[k] = baseBriefings[k]; }
    }
    merged.briefingsByDate = briefings;
    return merged;
  }

  /* ---------------- 초기 달·날짜 선택 ---------------- */

  function initialMonth() {
    var thisMonth = Core.monthKeyOf(state.today);
    if (Core.monthTotal(state.base, thisMonth) > 0) { return thisMonth; }
    var latest = Core.latestRecordedMonth(state.base);
    return latest || thisMonth;
  }

  /** 그 달의 '마지막 기록일'을 기본 선택한다(없으면 오늘, 그것도 없으면 1일). */
  function pickDateInMonth(monthKey) {
    var info = Core.monthInfo(monthKey);
    if (!info) { return null; }
    var last = null;
    for (var d = 1; d <= info.days; d++) {
      var key = Core.keyOf(info.y, info.m, d);
      if (Core.minutesOn(state.data, key) > 0) { last = key; }
    }
    if (last) { return last; }
    if (Core.monthKeyOf(state.today) === monthKey) { return state.today; }
    return Core.keyOf(info.y, info.m, 1);
  }

  /* ---------------- 렌더: 헤더 ---------------- */

  function renderHero(stats) {
    var thisMonth = Core.monthKeyOf(state.today);
    $('monthLabel').textContent = stats.label;
    $('heroCaption').textContent = (stats.monthKey === thisMonth ? '이번 달 총 공부시간' : stats.label + ' 총 공부시간');
    $('heroTotal').textContent = Core.formatDuration(stats.totalMinutes);

    var sub = stats.recordedDays + '일 기록 · 하루 평균 ' + (stats.recordedDays ? Core.formatSeconds(stats.avgSeconds) : '—');
    if (stats.previous.totalMinutes > 0) {
      var diff = stats.totalMinutes - stats.previous.totalMinutes;
      sub += ' · 지난달 ' + (diff >= 0 ? '+' : '−') + Core.formatDuration(Math.abs(diff));
    }
    $('heroSub').textContent = sub;

    $('heroGoal').textContent = Core.formatDuration(stats.goalMinutes);
    var pct = clamp(stats.achievedPct, 0, 100);
    $('heroProgressFill').style.width = pct + '%';
    $('heroProgress').setAttribute('aria-valuenow', String(Math.round(pct)));
    $('heroProgress').setAttribute('aria-valuetext', stats.achievedPct + '%');
    $('heroPct').textContent = '달성률 ' + stats.achievedPct + '%';
    $('heroRemain').textContent = stats.remainingMinutes > 0
      ? Core.formatDuration(stats.remainingMinutes) + ' 남음'
      : (stats.overMinutes > 0 ? '목표보다 ' + Core.formatDuration(stats.overMinutes) + ' 더' : '목표 달성');
  }

  /* ---------------- 렌더: 8대 지표 ---------------- */

  var ICONS = {
    clock: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.6V12l3 1.9"/>',
    calendar: '<rect x="4" y="5.5" width="16" height="14" rx="2.4"/><path d="M4 10h16M8.5 3.5v3M15.5 3.5v3"/>',
    average: '<path d="M4 18.5h16"/><path d="M6.5 15V11M11 15V7.5M15.5 15v-4.5M20 15v-2"/>',
    trophy: '<path d="M8 4.5h8v5a4 4 0 0 1-8 0v-5Z"/><path d="M8 6H5.5v1.5A3 3 0 0 0 8 10.4M16 6h2.5v1.5A3 3 0 0 1 16 10.4"/><path d="M12 13.5V17M9 20h6"/>',
    flame: '<path d="M12 3.5c3.4 3.2 5.5 5.8 5.5 9a5.5 5.5 0 0 1-11 0c0-2 .9-3.6 2.2-5 .2 1.5.9 2.4 2 2.7.6-2.4.8-4.3 1.3-6.7Z"/>',
    medal: '<circle cx="12" cy="15" r="4.5"/><path d="M9 10.6 7 3.5M15 10.6 17 3.5"/><path d="M12 13.2l.8 1.7 1.8.2-1.3 1.3.3 1.8-1.6-.9-1.6.9.3-1.8-1.3-1.3 1.8-.2.8-1.7Z"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>',
    flag: '<path d="M6 20.5V4.2"/><path d="M6 4.6h9.8l-1.6 3.7 1.6 3.7H6"/>'
  };

  function iconSvg(name) {
    return '<svg class="metric__icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  function renderMetrics(stats) {
    var best = stats.bestDay;
    var streak = stats.streak;
    var streakSub;
    if (streak.current > 0) {
      streakSub = Core.formatDateLabel(streak.currentStart) + ' ~ ' + Core.formatDateLabel(streak.currentEnd);
      if (!streak.todayRecorded) { streakSub += ' · 오늘은 아직'; }
    } else {
      streakSub = '오늘·어제 기록이 끊겼어요';
    }
    var remainValue = stats.remainingMinutes > 0 ? Core.formatDuration(stats.remainingMinutes) : '0분';
    var remainSub = stats.overMinutes > 0
      ? '목표를 ' + Core.formatDuration(stats.overMinutes) + ' 넘겼어요'
      : (stats.daysLeft > 0 ? '남은 ' + stats.daysLeft + '일 · 하루 ' + Core.formatDuration(stats.neededPerDay) : '이번 달이 끝났어요');

    var cards = [
      { icon: 'clock', label: '이번 달 총 공부시간', value: Core.formatDuration(stats.totalMinutes), sub: stats.totalMinutes + '분 · ' + stats.label, tone: 'primary' },
      { icon: 'calendar', label: '기록한 날', value: stats.recordedDays + '일', sub: stats.monthDays + '일 중 ' + stats.recordedDays + '일 기록' },
      { icon: 'average', label: '기록일 평균', value: stats.recordedDays ? Core.formatSeconds(stats.avgSeconds) : '—', sub: '공부한 날만 기준' },
      { icon: 'trophy', label: '하루 최고', value: best ? Core.formatDuration(best.minutes) : '—', sub: best ? best.label : '기록 없음' },
      { icon: 'flame', label: '현재 연속', value: streak.current + '일', sub: streakSub, tone: 'accent' },
      { icon: 'medal', label: '최장 연속', value: streak.longest + '일', sub: streak.longest ? Core.formatDateLabel(streak.longestStart) + ' ~ ' + Core.formatDateLabel(streak.longestEnd) : '기록 없음' },
      { icon: 'target', label: '이번 달 목표', value: Core.formatDuration(stats.goalMinutes), sub: '달성률 ' + stats.achievedPct + '%' },
      { icon: 'flag', label: '남은 목표', value: remainValue, sub: remainSub }
    ];

    var html = '';
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      html += '<article class="metric' + (c.tone ? ' metric--' + c.tone : '') + '">' +
        '<div class="metric__head">' + iconSvg(c.icon) + '<p class="metric__label">' + esc(c.label) + '</p></div>' +
        '<p class="metric__value">' + esc(c.value) + '</p>' +
        '<p class="metric__sub">' + esc(c.sub) + '</p>' +
        '</article>';
    }
    $('metricGrid').innerHTML = html;

    var note = '데이터 기준 ' + (state.base.updatedAt || (best ? best.key : '—')) +
      ' · 기록 ' + stats.recordedDays + '일 · 표시 ' + stats.label;
    if (state.source === 'embed') { note += ' · 오프라인 내장 데이터 사용'; }
    $('dataNote').textContent = note;
  }

  /* ---------------- 렌더: 달력 ---------------- */

  function levelOf(minutes, maxMinutes) {
    if (!minutes || minutes <= 0) { return 0; }
    var ratio = maxMinutes > 0 ? minutes / maxMinutes : 1;
    if (ratio >= 0.85) { return 4; }
    if (ratio >= 0.6) { return 3; }
    if (ratio >= 0.33) { return 2; }
    return 1;
  }

  function renderCalendar(stats) {
    var weeks = Core.calendarWeeks(state.data, state.monthKey, state.today);
    var maxV = stats.bestDay ? stats.bestDay.minutes : 0;
    var html = '<div class="calendar__grid" role="grid" aria-label="' + esc(stats.label + ' 공부 달력') + '">';
    for (var w = 0; w < Core.WEEKDAY_NAMES.length; w++) {
      var dowClass = 'calendar__dow';
      if (w === 0) { dowClass += ' calendar__dow--sun'; }
      if (w === 6) { dowClass += ' calendar__dow--sat'; }
      html += '<div class="' + dowClass + '" role="columnheader">' + Core.WEEKDAY_NAMES[w] + '</div>';
    }
    for (var i = 0; i < weeks.length; i++) {
      var week = weeks[i];
      for (var j = 0; j < week.length; j++) {
        var c = week[j];
        if (!c.inMonth) {
          html += '<div class="day day--out" role="gridcell" aria-hidden="true"></div>';
          continue;
        }
        var level = levelOf(c.minutes, maxV);
        var classes = ['day', 'day--l' + level];
        if (c.minutes == null) { classes.push('day--none'); }
        if (c.isToday) { classes.push('day--today'); }
        if (state.selectedDate === c.key) { classes.push('day--selected'); }
        if (c.weekday === 0) { classes.push('day--sun'); }
        if (c.weekday === 6) { classes.push('day--sat'); }
        var label = Core.formatDateLabel(c.key) + ' · ' + (c.minutes != null ? Core.formatDuration(c.minutes) : '기록 없음');
        html += '<button type="button" class="' + classes.join(' ') + '" role="gridcell" data-date="' + c.key + '" aria-label="' + esc(label) + '"' +
          (state.selectedDate === c.key ? ' aria-current="true"' : '') + '>' +
          '<span class="day__num">' + c.day + '</span>' +
          '<span class="day__time">' + (c.minutes != null ? Core.formatClock(c.minutes) : '·') + '</span>' +
          '</button>';
      }
    }
    html += '</div>';
    $('calendar').innerHTML = html;
  }

  function renderDayDetail(stats) {
    var key = state.selectedDate;
    var box = $('dayDetail');
    if (!key) {
      box.innerHTML = '<p class="day-detail__empty">날짜를 눌러 그날 기록을 확인하고 고칠 수 있어요.</p>';
      return;
    }
    var minutes = Core.minutesOn(state.data, key);
    var baseMinutes = Core.minutesOn(state.base, key);
    var entry = has(state.entries, key) ? state.entries[key] : null;
    var hasOverride = !!entry && entry.minutes !== baseMinutes;
    var memo = Core.memoOn(state.data, key);

    var compare = '';
    if (stats.recordedDays > 0 && minutes > 0) {
      var diff = Math.round(minutes - stats.avgMinutes);
      compare = diff === 0
        ? '이 달 평균(' + Core.formatDuration(Math.round(stats.avgMinutes)) + ')과 같은 날'
        : '이 달 평균(' + Core.formatDuration(Math.round(stats.avgMinutes)) + ')보다 ' + (diff > 0 ? '+' : '−') + Core.formatDuration(Math.abs(diff));
    }

    box.innerHTML =
      '<div class="day-detail__head">' +
        '<div>' +
          '<p class="day-detail__date">' + esc(Core.formatDateLabel(key, { year: true })) + '</p>' +
          '<p class="day-detail__value">' + (minutes > 0 ? esc(Core.formatDuration(minutes)) : '기록 없음') +
            (minutes > 0 ? ' <span class="day-detail__clock">' + Core.formatClock(minutes) + ' · ' + minutes + '분</span>' : '') + '</p>' +
          (compare ? '<p class="day-detail__compare">' + esc(compare) + '</p>' : '') +
          (memo ? '<p class="day-detail__memo">메모: ' + esc(memo) + '</p>' : '') +
          (hasOverride ? '<p class="day-detail__flag">이 브라우저에서 고친 기록' + (baseMinutes !== minutes ? ' (원본 ' + Core.formatDuration(baseMinutes) + ')' : '') + '</p>' : '') +
        '</div>' +
        '<div class="day-detail__form">' +
          '<div class="field-row">' +
            '<label class="field field--tiny" for="dayHours"><span class="field__label">시간</span>' +
              '<input class="field__input" id="dayHours" type="number" inputmode="numeric" min="0" max="24" value="' + Math.floor(minutes / 60) + '" /></label>' +
            '<label class="field field--tiny" for="dayMinutes"><span class="field__label">분</span>' +
              '<input class="field__input" id="dayMinutes" type="number" inputmode="numeric" min="0" max="59" step="5" value="' + (minutes % 60) + '" /></label>' +
          '</div>' +
          '<div class="day-detail__actions">' +
            '<button type="button" class="btn btn--primary btn--sm" id="saveDay">저장</button>' +
            (hasOverride ? '<button type="button" class="btn btn--ghost btn--sm" id="resetDay">되돌리기</button>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function saveDayFromForm() {
    var key = state.selectedDate;
    if (!key) { return; }
    var h = Number(($('dayHours') || {}).value || 0);
    var m = Number(($('dayMinutes') || {}).value || 0);
    if (!isFinite(h) || !isFinite(m) || h < 0 || m < 0 || h > 24 || m > 59) {
      showToast('시간과 분을 다시 확인해 주세요.');
      return;
    }
    var total = Math.round(h * 60 + m);
    setEntry(key, total);
    applyAll();
    showToast(total > 0 ? '저장했어요 · 다른 기기에도 반영합니다' : '이 날 기록을 지웠어요 · 다른 기기에도 반영합니다');
  }

  /* ---------------- 렌더: 차트 ---------------- */

  function chartWidth(id, fallback) {
    var el = $(id);
    var w = el ? el.clientWidth : 0;
    return Math.max(240, Math.round(w || fallback || 640));
  }

  function renderCharts() {
    var w1 = chartWidth('dailyChart', 640);
    var w2 = chartWidth('cumulativeChart', 640);
    var w3 = chartWidth('monthlyChart', 640);
    $('dailyChart').innerHTML = Charts.dailyBars(state.data, state.monthKey, {
      width: w1,
      height: w1 < 520 ? 190 : 230,
      todayKey: state.today
    });
    $('cumulativeChart').innerHTML = Charts.cumulativeLine(state.data, state.monthKey, {
      width: w2,
      height: w2 < 520 ? 180 : 210
    });
    $('monthlyChart').innerHTML = Charts.monthlyBars(state.data, {
      width: w3,
      height: w3 < 520 ? 175 : 210
    });
  }

  /* ---------------- 렌더: 목표 ---------------- */

  function renderGoal(stats) {
    var goalEl = $('goalHours');
    if (goalEl && document.activeElement !== goalEl) {
      var hours = Math.round(stats.goalMinutes / 60 * 10) / 10;
      goalEl.value = String(hours);
    }
    var pct = clamp(stats.achievedPct, 0, 100);
    $('goalProgressFill').style.width = pct + '%';
    $('goalProgress').setAttribute('aria-valuenow', String(Math.round(pct)));
    $('goalPct').textContent = stats.achievedPct + '%';
    $('goalRemain').textContent = stats.remainingMinutes > 0
      ? Core.formatDuration(stats.remainingMinutes)
      : '달성 (+' + Core.formatDuration(stats.overMinutes) + ')';
    $('goalDays').textContent = stats.daysLeft > 0 ? stats.daysLeft + '일' : '종료';
    $('goalPerDay').textContent = stats.remainingMinutes > 0 && stats.daysLeft > 0
      ? Core.formatDuration(stats.neededPerDay) + '씩'
      : (stats.daysLeft > 0 ? '이미 달성' : '—');

    var s = stats.streak;
    var text = '연속 기록: 현재 ' + s.current + '일 · 최장 ' + s.longest + '일';
    if (s.longest > 0 && s.current === s.longest) {
      text += ' — 최장 기록과 같은 구간이에요. 내일 한 번 더 채우면 신기록!';
    } else if (s.longest > 0) {
      text += ' — 신기록까지 ' + (s.longest - s.current + 1) + '일 남았습니다.';
    }
    $('streakRecord').textContent = text;
  }

  /* ---------------- 렌더: 날짜별 브리핑 ---------------- */

  function renderBriefing() {
    var dateKey = state.selectedDate || state.today;
    var b = Core.briefingFor(state.data, dateKey, state.today);
    var body = $('briefingBody');
    if (!b) {
      $('briefingFile').textContent = '브리핑 없음';
      body.innerHTML = '<p>날짜를 확인할 수 없습니다.</p>';
      $('briefingMeta').textContent = '—';
      $('briefingInfo').textContent = '';
      return;
    }
    var s = b.snapshot;
    $('briefingFile').textContent = b.title;
    $('briefingMeta').textContent = s.dateLabel + ' · ' + (b.kind === 'stored' ? '저장된 브리핑' : '자동 계산 브리핑');
    $('briefingInfo').textContent = '이날 ' + (s.hasRecord ? Core.formatDuration(s.minutes) : '기록 없음') +
      ' · 이날까지 누적 ' + Core.formatDuration(s.totalUntil) +
      ' · 기록 ' + s.recordedDaysUntil + '일';

    var html = '';
    for (var i = 0; i < b.paragraphs.length; i++) {
      html += '<p>' + esc(b.paragraphs[i]) + '</p>';
    }
    body.innerHTML = html;

    var note = $('briefingNote');
    if (note) {
      note.textContent = b.kind === 'stored'
        ? '※ 이 문장은 study-log.json의 briefingsByDate에 저장된 글입니다. 위 시간·누적 숫자는 같은 데이터에서 다시 계산합니다.'
        : '※ 이 날짜는 저장된 브리핑이 없어, 기록에서 계산한 숫자만으로 문장을 만들었습니다.';
    }
    var jump = $('briefingJump');
    if (jump) {
      var lastInMonth = pickDateInMonth(state.monthKey);
      var latest = Core.latestRecordedDate(state.data);
      jump.setAttribute('data-target', latest || '');
      jump.hidden = !latest || latest === s.date;
    }
  }

  /* ---------------- 렌더: 데이터 관리 ---------------- */

  function renderDataManagement() {
    var days = Object.keys(state.overrides).filter(function (k) { return Core.parseKey(k); });
    days.sort();
    var goals = Object.keys(state.goalOverrides);
    var parts = [];
    if (days.length) {
      var shown = days.slice(0, 3).map(function (k) { return Core.formatDateLabel(k); }).join(', ');
      parts.push('기록 수정 ' + days.length + '건 (' + shown + (days.length > 3 ? ' 외' : '') + ')');
    }
    if (goals.length) { parts.push('목표 수정 ' + goals.length + '개월'); }
    $('localNote').textContent = parts.length
      ? '이 브라우저와 동기화된 기기에 반영 중 — ' + parts.join(' · ')
      : '로컬 수정 없음 · 원본 JSON과 같습니다';

    var note = $('syncNote');
    if (note) {
      var labels = {
        idle: '☁️ 동기화 준비됨',
        syncing: '☁️ 동기화 중…',
        ok: '☁️ 동기화됨',
        error: '☁️ 오프라인 (이 기기에만 저장)',
        off: '☁️ 이 브라우저는 동기화를 쓸 수 없음'
      };
      var when = '';
      if (state.sync.at) {
        var d = new Date(state.sync.at);
        when = (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
      }
      note.textContent = (labels[state.sync.status] || labels.idle) +
        (state.sync.status === 'ok' && when ? ' · 마지막 ' + when : '') +
        (state.sync.detail && state.sync.status !== 'ok' ? ' · ' + state.sync.detail : '');
    }
  }

  function setSyncBadge(kind, detail) {
    state.sync.status = kind;
    state.sync.detail = detail || '';
    if (kind === 'ok') { state.sync.at = Date.now(); writeMeta(); }
    var badge = $('syncStatus');
    var labels = {
      idle: '☁️ 동기화 준비',
      syncing: '☁️ 동기화 중…',
      ok: '☁️ 동기화됨',
      error: '☁️ 오프라인',
      off: '☁️ 로컬 저장'
    };
    if (badge) {
      badge.textContent = labels[kind] || labels.idle;
      badge.className = 'sync-badge sync-badge--' + kind;
      badge.setAttribute('title', detail || (kind === 'ok' ? 'Supabase 와 폰·태블릿이 같은 기록을 봅니다' : ''));
    }
    renderDataManagement();
  }

  function showToast(message) {
    var el = $('toast');
    if (!el) { return; }
    el.textContent = message;
    el.classList.add('is-visible');
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(function () { el.classList.remove('is-visible'); }, 2600);
  }

  /* ---------------- 동기화 ---------------- */

  function sig(entries, goals, resetAt) {
    var parts = [];
    var ek = Object.keys(entries || {}).sort();
    for (var i = 0; i < ek.length; i++) {
      var e = entries[ek[i]] || {};
      parts.push(ek[i] + '=' + (Number(e.minutes) || 0));
    }
    var gk = Object.keys(goals || {}).sort();
    for (var j = 0; j < gk.length; j++) {
      var g = goals[gk[j]] || {};
      parts.push('g:' + gk[j] + '=' + (Number(g.minutes) || 0));
    }
    return parts.join('|') + '#' + (Number(resetAt) || 0);
  }

  function localSnapshot() {
    return {
      entries: state.entries,
      monthlyGoals: state.goals,
      resetAt: state.resetAt,
      briefingsByDate: state.remoteBriefings
    };
  }

  function applyMergedState(merged) {
    var changed = false;
    var nextEntries = merged.entries || {};
    var nextGoals = merged.monthlyGoals || {};
    if (JSON.stringify(nextEntries) !== JSON.stringify(state.entries)) {
      state.entries = nextEntries;
      writeStore(STORE_DAYS, state.entries);
      changed = true;
    }
    if (JSON.stringify(nextGoals) !== JSON.stringify(state.goals)) {
      state.goals = nextGoals;
      writeStore(STORE_GOALS, state.goals);
      changed = true;
    }
    if (merged.resetAt && merged.resetAt !== state.resetAt) {
      state.resetAt = merged.resetAt;
      writeMeta();
    }
    if (JSON.stringify(merged.briefingsByDate || {}) !== JSON.stringify(state.remoteBriefings || {})) {
      state.remoteBriefings = merged.briefingsByDate || {};
      changed = true;
    }
    return changed;
  }

  function pushNow() {
    if (!Sync || !Sync.available()) { setSyncBadge('off', '서버 동기화를 쓸 수 없습니다'); return Promise.resolve(null); }
    setSyncBadge('syncing');
    var payload = Core.buildSyncPayload(state.base, localSnapshot());
    return Sync.push(payload).then(function (res) {
      if (res && res.ok) { setSyncBadge('ok'); }
      else { setSyncBadge('error', (res && res.error) || '전송 실패'); }
      return res;
    });
  }

  /** 저장할 때마다 호출 — 짧게 모아서 한 번만 올린다. */
  function scheduleSync() {
    if (!Sync || !Sync.available()) { setSyncBadge('off'); return; }
    if (!state.syncReady) { state.syncDirty = true; return; }
    Sync.queuePush(function () {
      return Core.buildSyncPayload(state.base, localSnapshot());
    }, function (res) {
      if (res && res.ok) { setSyncBadge('ok'); }
      else { setSyncBadge('error', (res && res.error) || '전송 실패'); }
    });
  }

  function pullOnce() {
    if (!Sync || !Sync.available()) { setSyncBadge('off'); return Promise.resolve(); }
    setSyncBadge('syncing');
    return Sync.pull().then(function (remote) {
      var merged = Core.mergeSyncState(state.base, localSnapshot(), remote && remote.payload);
      applyMergedState(merged);
      state.syncReady = true;
      state.syncDirty = false;
      applyAll();

      var remoteNorm = Core.normalizeSyncPayload(remote && remote.payload);
      var remoteSig = remote ? sig(remoteNorm.entries, remoteNorm.monthlyGoals, remoteNorm.resetAt) : null;
      var want = sig(state.entries, state.goals, state.resetAt);
      if (!remote || remoteSig !== want) { return pushNow(); }
      setSyncBadge('ok');
      return null;
    }).catch(function (err) {
      state.syncReady = true;
      setSyncBadge('error', String((err && err.message) || err));
    });
  }

  var lastPullAt = 0;
  function throttledPull() {
    var now = Date.now();
    if (now - lastPullAt < 15000) { return; }
    lastPullAt = now;
    pullOnce();
  }

  function initSync() {
    if (!Sync || !Sync.available()) { setSyncBadge('off'); return; }
    state.resetAt = readMeta().resetAt || 0;
    if (readMeta().lastSyncAt) { state.sync.at = readMeta().lastSyncAt; }
    setSyncBadge('syncing');
    pullOnce();
    try {
      window.addEventListener('online', function () { lastPullAt = 0; throttledPull(); });
      window.addEventListener('pageshow', function () { throttledPull(); });
    } catch (e) {}
    try {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') { throttledPull(); }
      });
    } catch (e) {}
  }

  /* ---------------- 로컬 수정 API ---------------- */

  function setEntry(key, minutes) {
    if (!Core.parseKey(key)) { return; }
    state.entries[key] = { minutes: Math.max(0, Math.round(minutes)), at: Date.now() };
    writeStore(STORE_DAYS, state.entries);
    scheduleSync();
  }

  function setGoal(monthKey, minutes) {
    if (!Core.monthInfo(monthKey)) { return; }
    state.goals[monthKey] = { minutes: Math.max(0, Math.round(minutes)), at: Date.now() };
    writeStore(STORE_GOALS, state.goals);
    scheduleSync();
  }

  /* ---------------- 전체 렌더 ---------------- */

  function applyAll() {
    if (state.fatal) { return; }
    state.data = mergeData();
    if (!Core.monthInfo(state.monthKey)) { state.monthKey = initialMonth(); }
    var stats = Core.computeStats(state.data, state.monthKey, state.today);
    if (!state.selectedDate || Core.monthKeyOf(state.selectedDate) !== state.monthKey) {
      state.selectedDate = pickDateInMonth(state.monthKey);
    }
    renderHero(stats);
    renderMetrics(stats);
    renderCalendar(stats);
    renderDayDetail(stats);
    renderCharts();
    renderGoal(stats);
    renderBriefing();
    renderDataManagement();
  }

  function navigateMonth(delta) {
    var next = Core.shiftMonth(state.monthKey, delta);
    if (!next || !Core.monthInfo(next)) { return; }
    state.monthKey = next;
    state.selectedDate = null;
    applyAll();
  }

  function selectDate(key) {
    if (!Core.parseKey(key)) { return; }
    state.selectedDate = key;
    if (Core.monthKeyOf(key) !== state.monthKey) { state.monthKey = Core.monthKeyOf(key); }
    var stats = Core.computeStats(state.data, state.monthKey, state.today);
    renderCalendar(stats);
    renderDayDetail(stats);
    renderBriefing();
  }

  /** 데이터에 있는 가장 최근 기록일로 바로 이동 */
  function jumpToLatest() {
    var latest = Core.latestRecordedDate(state.data);
    if (!latest) { showToast('아직 기록이 없습니다.'); return; }
    state.monthKey = Core.monthKeyOf(latest);
    selectDate(latest);
  }

  /* ---------------- 이벤트 ---------------- */

  function bindEvents() {
    $('prevMonth').addEventListener('click', function () { navigateMonth(-1); });
    $('nextMonth').addEventListener('click', function () { navigateMonth(1); });

    $('calendar').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('button[data-date]') : null;
      if (!btn) { return; }
      selectDate(btn.getAttribute('data-date'));
    });

    $('dayDetail').addEventListener('click', function (e) {
      if (e.target.id === 'saveDay') { saveDayFromForm(); return; }
      if (e.target.id === 'resetDay') {
        var key = state.selectedDate;
        if (!key) { return; }
        var baseMinutes = Core.minutesOn(state.base, key);
        if (baseMinutes > 0) { setEntry(key, baseMinutes); }
        else { delete state.entries[key]; writeStore(STORE_DAYS, state.entries); scheduleSync(); }
        applyAll();
        showToast('원래 기록으로 되돌렸어요');
      }
    });

    var jump = $('briefingJump');
    if (jump) { jump.addEventListener('click', jumpToLatest); }

    $('saveGoal').addEventListener('click', function () {
      var hours = Number($('goalHours').value);
      if (!isFinite(hours) || hours <= 0 || hours > 400) {
        showToast('목표 시간을 0.5~400 사이로 입력해 주세요.');
        return;
      }
      setGoal(state.monthKey, Math.round(hours * 60));
      applyAll();
      showToast('이 달 목표를 ' + Core.formatDuration(Math.round(hours * 60)) + '으로 저장했어요');
    });

    $('resetGoal').addEventListener('click', function () {
      delete state.goals[state.monthKey];
      writeStore(STORE_GOALS, state.goals);
      scheduleSync();
      applyAll();
      showToast('목표를 기본값(50시간)으로 되돌렸어요');
    });

    $('resetAll').addEventListener('click', function () {
      if (!window.confirm('이 브라우저에서 고친 기록과 목표를 모두 되돌릴까요? (원본 JSON은 그대로입니다)')) { return; }
      state.entries = {};
      state.goals = {};
      state.resetAt = Date.now();
      writeStore(STORE_DAYS, {});
      writeStore(STORE_GOALS, {});
      writeMeta();
      applyAll();
      scheduleSync();
      showToast('모든 로컬 수정을 되돌렸어요');
    });

    $('exportJson').addEventListener('click', function () {
      exportJson();
    });

    $('copyJson').addEventListener('click', function () {
      var text = jsonText();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          showToast('JSON을 클립보드에 복사했어요');
        }).catch(function () { showToast('복사가 막혔어요. 내려받기를 써 주세요.'); });
        return;
      }
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showToast('JSON을 복사했어요'); }
      catch (e) { showToast('복사가 막혔어요. 내려받기를 써 주세요.'); }
      document.body.removeChild(ta);
    });

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        if (!state.data) { return; }
        renderCharts();
      }, 140);
    });
  }

  function jsonText() {
    var payload = Core.toExportObject(state.data);
    payload.updatedAt = state.base.updatedAt || state.today;
    return JSON.stringify(payload, null, 2) + '\n';
  }

  function exportJson() {
    var blob = new Blob([jsonText()], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'study-log.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    showToast('study-log.json 을 내려받았어요');
  }

  /* ---------------- 시작 ---------------- */

  function showFatal(message) {
    state.fatal = message;
    var note = $('dataNote');
    if (note) { note.textContent = '데이터를 불러오지 못했습니다: ' + message; }
    var grid = $('metricGrid');
    if (grid) { grid.innerHTML = '<p class="fatal">' + esc(message) + '</p>'; }
  }

  function boot() {
    state.today = Core.kstTodayKey();
    state.entries = readEntryMap(STORE_DAYS);
    state.goals = readEntryMap(STORE_GOALS);
    var meta = readMeta();
    state.resetAt = meta.resetAt;
    if (meta.lastSyncAt) { state.sync.at = meta.lastSyncAt; }
    bindEvents();
    loadData().then(function (res) {
      state.base = res.data;
      state.source = res.source;
      state.monthKey = initialMonth();
      applyAll();
      initSync();
    }).catch(function (err) {
      showFatal(err && err.message ? err.message : '알 수 없는 오류');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
