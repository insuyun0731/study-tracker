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
  var STORE_EXAM = 'study-tracker:v1:exam';
  var STORE_SW = 'study-tracker:v1:stopwatch';
  var STORE_AUTO = 'study-tracker:v1:auto';        // 🌐 사이트 자동 누적 { 'YYYY-MM-DD': { minutes, at } }
  var STORE_AUTOEX = 'study-tracker:v1:autoex';    // 합산 제외 표시 { 'YYYY-MM-DD': { at } }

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
    exam: null,           // { date: '2027-03-07', label: '소방기술사', at: ... }
    analysisRequest: null, // 서버의 🤖 AI 분석 요청 신호 { date, requestedAt, status }
    autoEntries: {},      // 🌐 사이트 자동 누적(fx.js 타이머) { '2026-12-07': { minutes, at } }
    autoExcluded: {},     // 합산에서 뺀 날 { '2026-12-07': { at } }
    appliedSessions: {},  // 다른 도구가 적어 둔 적용 기록 — 건드리지 않고 그대로 되돌려 저장한다
    sw: { running: false, startedAt: 0, accumulatedMs: 0 },
    tab: 'stopwatch',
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

  /** 합산 제외 표시 저장값 { '2026-12-07': { at } } 을 읽는다. */
  function readExcludedMap(key) {
    var raw = readStore(key), out = {};
    for (var k in raw) {
      if (!has(raw, k)) { continue; }
      var v = raw[k];
      var at = (v && typeof v === 'object') ? Number(v.at) : Number(v);
      out[k] = { at: isFinite(at) && at > 0 ? Math.round(at) : 0, off: !!(v && typeof v === 'object' && v.off) };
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

  /* ---------------- 시험일 · 스톱워치 저장소 ---------------- */

  function readExam() { return Core.normalizeExam(readStore(STORE_EXAM)); }
  function writeExam() {
    if (state.exam) { writeStore(STORE_EXAM, state.exam); }
    else { writeStore(STORE_EXAM, {}); }
  }

  function readStopwatch() {
    var raw = readStore(STORE_SW);
    var accumulatedMs = Math.max(0, Number(raw.accumulatedMs) || 0);
    var startedAt = Math.max(0, Number(raw.startedAt) || 0);
    var running = !!raw.running && startedAt > 0;
    return { running: running, startedAt: running ? startedAt : 0, accumulatedMs: accumulatedMs };
  }
  function writeStopwatch() {
    writeStore(STORE_SW, {
      running: !!state.sw.running,
      startedAt: state.sw.startedAt || 0,
      accumulatedMs: Math.max(0, Math.round(state.sw.accumulatedMs || 0))
    });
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

    /* 🌐 사이트 자동 누적 합산 — 달력·통계는 '수동 + 자동' 합계를 쓴다.
       제외 표시된 날은 자동분을 더하지 않는다(그날 수동 기록만 남는다). */
    for (var ak in state.autoEntries) {
      if (!has(state.autoEntries, ak) || !Core.parseKey(ak)) { continue; }
      var autoMin = Math.round(Number(state.autoEntries[ak] && state.autoEntries[ak].minutes) || 0);
      if (autoMin <= 0) { continue; }
      var ax = state.autoExcluded[ak];
      if (has(state.autoExcluded, ak) && !(ax && ax.off)) { continue; }
      var node = merged.days[ak];
      var man = node == null ? 0 : (typeof node === 'object' ? Number(node.minutes) || 0 : Number(node) || 0);
      var mm = (node && typeof node === 'object' && typeof node.memo === 'string' && node.memo) ? node.memo : null;
      var sum = { minutes: Math.round(man) + autoMin, auto: autoMin };
      if (mm) { sum.memo = mm; }
      merged.days[ak] = sum;
    }

    var briefings = {};
    for (k in state.remoteBriefings) {
      if (has(state.remoteBriefings, k) && Core.parseKey(k)) { briefings[k] = state.remoteBriefings[k]; }
    }
    var baseBriefings = Core.briefingsMap(state.base);
    for (k in baseBriefings) {
      if (has(baseBriefings, k) && Core.parseKey(k)) { briefings[k] = baseBriefings[k]; }
    }
    merged.briefingsByDate = briefings;
    merged.exam = Core.normalizeExam(state.exam) || Core.normalizeExam(state.base && state.base.exam);
    return merged;
  }

  /** 지금 보여 줄 시험일 — 이 기기/서버 값이 없으면 공식 JSON 값 */
  function currentExam() {
    var e = Core.normalizeExam(state.exam);
    if (e) { return e; }
    return Core.normalizeExam(state.base && state.base.exam);
  }

  /* ---------------- 초기 달·날짜 선택 ---------------- */

  /**
   * 처음 열 때는 언제나 '오늘'(Asia/Seoul)이 속한 달을 보여준다.
   * 예전에는 이번 달 기록이 없으면 마지막 기록이 있는 달로 돌아가서,
   * 12월 1일에 열면 11월이 뜨는 문제가 있었다. 기록 유무로 달을 바꾸지 않는다.
   */
  function initialMonth() {
    var thisMonth = Core.monthKeyOf(state.today);
    if (Core.monthInfo(thisMonth)) { return thisMonth; }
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
      { icon: 'clock', label: '이번 달 총 공부시간', value: Core.formatDuration(stats.totalMinutes), sub: stats.totalMinutes + '분 · ' + stats.label, tone: 'coral' },
      { icon: 'calendar', label: '기록한 날', value: stats.recordedDays + '일', sub: stats.monthDays + '일 중 ' + stats.recordedDays + '일 기록', tone: 'sky' },
      { icon: 'average', label: '기록일 평균', value: stats.recordedDays ? Core.formatSeconds(stats.avgSeconds) : '—', sub: '공부한 날만 기준', tone: 'sage' },
      { icon: 'trophy', label: '하루 최고', value: best ? Core.formatDuration(best.minutes) : '—', sub: best ? best.label : '기록 없음', tone: 'amber' },
      { icon: 'flame', label: '현재 연속', value: streak.current + '일', sub: streakSub, tone: 'terracotta' },
      { icon: 'medal', label: '최장 연속', value: streak.longest + '일', sub: streak.longest ? Core.formatDateLabel(streak.longestStart) + ' ~ ' + Core.formatDateLabel(streak.longestEnd) : '기록 없음', tone: 'lavender' },
      { icon: 'target', label: '이번 달 목표', value: Core.formatDuration(stats.goalMinutes), sub: '달성률 ' + stats.achievedPct + '%', tone: 'rose' },
      { icon: 'flag', label: '남은 목표', value: remainValue, sub: remainSub, tone: 'sky' }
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

  /** 그 날의 수동(내 타이머) 분 — 이 기기 수정값이 없으면 공식 기록값 */
  function manualMinutesOf(key) {
    if (has(state.entries, key)) { return Math.max(0, Math.round(Number(state.entries[key].minutes) || 0)); }
    return Math.max(0, Math.round(Core.minutesOn(state.base, key)));
  }
  /** 그 날의 사이트 자동 누적 분 */
  function autoMinutesOf(key) {
    if (!has(state.autoEntries, key)) { return 0; }
    return Math.max(0, Math.round(Number(state.autoEntries[key].minutes) || 0));
  }
  function autoExcludedOf(key) {
    if (!has(state.autoExcluded, key)) { return false; }
    return !state.autoExcluded[key].off;   // off=true 는 '다시 합산'으로 되돌린 표시
  }

  function renderDayDetail(stats) {
    var key = state.selectedDate;
    var box = $('dayDetail');
    if (!key) {
      box.innerHTML = '<p class="day-detail__empty">날짜를 눌러 그날 기록을 확인하고 고칠 수 있어요.</p>';
      return;
    }
    var minutes = Core.minutesOn(state.data, key);      // 수동 + 자동(제외 안 한 날)
    var manual = manualMinutesOf(key);
    var auto = autoMinutesOf(key);
    var excluded = autoExcludedOf(key);
    var baseMinutes = Core.minutesOn(state.base, key);
    var hasOverride = has(state.entries, key) && state.entries[key].minutes !== baseMinutes;
    var memo = Core.memoOn(state.data, key);

    var compare = '';
    if (stats.recordedDays > 0 && minutes > 0) {
      var diff = Math.round(minutes - stats.avgMinutes);
      compare = diff === 0
        ? '이 달 평균(' + Core.formatDuration(Math.round(stats.avgMinutes)) + ')과 같은 날'
        : '이 달 평균(' + Core.formatDuration(Math.round(stats.avgMinutes)) + ')보다 ' + (diff > 0 ? '+' : '−') + Core.formatDuration(Math.abs(diff));
    }

    var chip = auto > 0
      ? '<span class="dd-sum-chip' + (excluded ? ' is-off' : '') + '">수동 ' + manual + '분 ' + (excluded ? '· 자동 ' + auto + '분 제외' : '+ 자동 ' + auto + '분') + '</span>'
      : '';

    box.innerHTML =
      '<div class="day-detail__head">' +
        '<div>' +
          '<p class="day-detail__date">' + esc(Core.formatDateLabel(key, { year: true })) + '</p>' +
          '<p class="day-detail__value">' + (minutes > 0 ? esc(Core.formatDuration(minutes)) : '기록 없음') +
            (minutes > 0 ? ' <span class="day-detail__clock">' + Core.formatClock(minutes) + ' · ' + minutes + '분</span>' : '') +
            ' ' + chip + '</p>' +
          (compare ? '<p class="day-detail__compare">' + esc(compare) + '</p>' : '') +
          (memo ? '<p class="day-detail__memo">메모: ' + esc(memo) + '</p>' : '') +
          (hasOverride ? '<p class="day-detail__flag">이 브라우저에서 고친 기록' + (baseMinutes !== minutes ? ' (원본 ' + Core.formatDuration(baseMinutes) + ')' : '') + '</p>' : '') +
        '</div>' +
      '</div>' +
      '<div class="dd-split">' +
        '<section class="dd-card dd-card--manual">' +
          '<p class="dd-card__t"><span aria-hidden="true">⏱️</span> 내 타이머 (직접 입력)</p>' +
          '<p class="dd-card__v">' + Core.formatDuration(manual) + '</p>' +
          '<div class="dd-form">' +
            '<div class="field-row">' +
              '<label class="field field--tiny" for="dayHours"><span class="field__label">시간</span>' +
                '<input class="field__input" id="dayHours" type="number" inputmode="numeric" min="0" max="24" value="' + Math.floor(manual / 60) + '" /></label>' +
              '<label class="field field--tiny" for="dayMinutes"><span class="field__label">분</span>' +
                '<input class="field__input" id="dayMinutes" type="number" inputmode="numeric" min="0" max="59" step="5" value="' + (manual % 60) + '" /></label>' +
            '</div>' +
            '<div class="day-detail__actions">' +
              '<button type="button" class="btn btn--primary btn--sm" id="saveDay">저장</button>' +
              (hasOverride ? '<button type="button" class="btn btn--ghost btn--sm" id="resetDay">되돌리기</button>' : '') +
            '</div>' +
          '</div>' +
          '<p class="dd-card__hint">공부사이트 타이머와 별개로, 내가 직접 적는 기록입니다.</p>' +
        '</section>' +
        '<section class="dd-card dd-card--auto' + (excluded ? ' is-off' : '') + '">' +
          '<p class="dd-card__t"><span aria-hidden="true">🌐</span> 사이트 자동 누적</p>' +
          '<p class="dd-card__v">' + Core.formatDuration(auto) + '</p>' +
          '<p class="dd-card__hint">문제·교안 타이머 기록</p>' +
          '<div class="dd-auto-acts">' +
            '<button type="button" class="dd-toggle' + (excluded ? '' : ' is-on') + '" id="ddAutoToggle" aria-pressed="' + (excluded ? 'false' : 'true') + '"' + (auto > 0 ? '' : ' disabled') + '>' +
              (excluded ? '제외됨 · 합산하기' : '합산 중 ✓') +
            '</button>' +
            '<button type="button" class="dd-clear" id="ddAutoClear"' + (auto > 0 ? '' : ' disabled') + '>0분 비우기</button>' +
          '</div>' +
        '</section>' +
      '</div>';
  }

  /** 🌐 자동 누적 합산/제외 토글 */
  function toggleAutoExcluded() {
    var key = state.selectedDate;
    if (!key) { return; }
    var was = autoExcludedOf(key);
    /* 지우지 않고 off 표시를 남긴다 — 다른 기기와 합칠 때 '다시 합산'이 이기게 하려는 것 */
    state.autoExcluded[key] = was ? { at: Date.now(), off: true } : { at: Date.now() };
    writeStore(STORE_AUTOEX, state.autoExcluded);
    applyAll();
    scheduleSync();
    showToast(was ? '이 날 자동 누적을 다시 합산해요' : '이 날 자동 누적을 합산에서 뺐어요');
  }

  /** 🌐 자동 누적 0분으로 비우기 */
  function clearAutoMinutes() {
    var key = state.selectedDate;
    if (!key) { return; }
    var auto = autoMinutesOf(key);
    if (auto <= 0) { return; }
    if (!window.confirm('이 날 사이트 자동 누적 ' + auto + '분을 비울까요?\n(내 타이머 직접 입력값은 그대로 남습니다)')) { return; }
    state.autoEntries[key] = { minutes: 0, at: Date.now() };
    writeStore(STORE_AUTO, state.autoEntries);
    applyAll();
    scheduleSync();
    showToast('자동 누적을 0분으로 비웠어요');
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

  /* ---------------- 렌더: 시험 D-Day ---------------- */

  function renderExam(stats) {
    var info = Core.examInfo(currentExam(), state.today);
    var raw = Core.normalizeExam(currentExam()) || {};

    var hero = $('heroDday');
    if (hero) {
      hero.className = 'hero__dday' + (info.set ? (info.isPast ? ' is-past' : '') : ' is-empty');
      hero.setAttribute('aria-label', info.set
        ? (info.label + ' ' + info.dateLabel + ' · ' + info.text)
        : '시험일 미설정 — 눌러서 시험일 정하기');
    }
    if ($('heroDdayValue')) { $('heroDdayValue').textContent = info.set ? info.text : 'D-?'; }
    if ($('heroDdayDate')) {
      $('heroDdayDate').textContent = info.set
        ? info.label + ' · ' + info.dateLabel.replace(/^\d{4}년 /, '')
        : '시험일 미설정';
    }

    var examBox = $('examDday');
    var examWrap = $('exam');
    if (examWrap && examWrap.classList) {
      examWrap.classList.remove('is-empty');
      examWrap.classList.remove('is-past');
      if (!info.set) { examWrap.classList.add('is-empty'); }
      else if (info.isPast) { examWrap.classList.add('is-past'); }
    }
    if (examBox) { examBox.textContent = info.set ? info.text : 'D-?'; }
    if ($('examDateText')) {
      $('examDateText').textContent = info.set
        ? info.dateLabel + ' · ' + info.label
        : '시험일을 정하면 D-Day가 여기에 표시됩니다.';
    }

    var dateEl = $('examDate'), nameEl = $('examName');
    if (dateEl && document.activeElement !== dateEl) { dateEl.value = info.set ? info.date : ''; }
    if (nameEl && document.activeElement !== nameEl) { nameEl.value = raw.label || ''; }

    var note = $('examNote');
    if (note) {
      if (!info.set) {
        note.textContent = '시험일을 저장하면 폰·태블릿에도 함께 표시됩니다.';
      } else if (info.isPast) {
        note.textContent = '시험일이 지났어요 — 새 목표일을 정해 보세요. 지금까지 누적 ' + Core.formatDuration(Core.totalMinutes(state.data)) + '.';
      } else {
        var avg = stats && stats.recordedDays ? Math.round(stats.avgMinutes) : 0;
        var projection = avg > 0 && info.days > 0 ? Math.round(avg * info.days) : 0;
        note.textContent = '시험까지 ' + (info.days === 0 ? '오늘' : info.days + '일') +
          ' · 지금 페이스(기록일 평균 ' + Core.formatDuration(avg) + ')라면 약 ' + Core.formatDuration(projection) + ' 더 쌓을 수 있어요.';
      }
    }
  }

  /* ---------------- 렌더: 스톱워치 ---------------- */

  var swTimer = null;

  function stopwatchElapsed() {
    var ms = Math.max(0, Number(state.sw.accumulatedMs) || 0);
    if (state.sw.running && state.sw.startedAt) {
      ms += Math.max(0, Date.now() - state.sw.startedAt);
    }
    return Math.max(0, ms);
  }

  function swTick() {
    var el = $('swTime');
    if (el) { el.textContent = Core.formatStopwatch(stopwatchElapsed()); }
  }

  function startSwTimer() {
    stopSwTimer();
    if (typeof window.setInterval !== 'function') { return; }
    swTimer = window.setInterval(swTick, 500);
  }

  function stopSwTimer() {
    if (swTimer != null && typeof window.clearInterval === 'function') { window.clearInterval(swTimer); }
    swTimer = null;
  }

  function renderStopwatch() {
    var ms = stopwatchElapsed();
    var timeEl = $('swTime');
    if (timeEl) { timeEl.textContent = Core.formatStopwatch(ms); }

    var startBtn = $('swStart'), pauseBtn = $('swPause');
    if (startBtn) { startBtn.hidden = !!state.sw.running; }
    if (pauseBtn) { pauseBtn.hidden = !state.sw.running; }

    var box = $('stopwatch');
    if (box && box.classList) {
      if (state.sw.running) { box.classList.add('is-running'); } else { box.classList.remove('is-running'); }
    }

    var hint = $('swHint');
    if (hint) {
      hint.textContent = state.sw.running
        ? '재는 중 — 멈추면 그때까지의 시간이 남아 있어요.'
        : (ms > 0
          ? '일시정지 상태 — 시작을 누르면 이어서 잽니다. ‘오늘 기록에 추가’를 누르면 1분 단위로 더해져요.'
          : '시작을 누르고 공부한 만큼 재 두세요. 1분 단위로 오늘 기록에 더해집니다.');
    }

    var today = $('swToday');
    if (today) {
      var m = Core.minutesOn(state.data, state.today);
      today.textContent = '오늘(' + Core.formatDateLabel(state.today) + ') 기록 ' +
        (m > 0 ? Core.formatDuration(m) : '아직 없음') + ' · 잰 시간 ' + Core.formatStopwatch(ms);
    }
  }

  function swStart() {
    if (state.sw.running) { return; }
    state.sw.startedAt = Date.now();
    state.sw.running = true;
    writeStopwatch();
    startSwTimer();
    renderStopwatch();
  }

  function swPause() {
    if (!state.sw.running) { return; }
    state.sw.accumulatedMs = stopwatchElapsed();
    state.sw.running = false;
    state.sw.startedAt = 0;
    writeStopwatch();
    stopSwTimer();
    renderStopwatch();
  }

  function swReset(silent) {
    var ms = stopwatchElapsed();
    if (!silent && ms > 60000 && !window.confirm('지금까지 잰 ' + Core.formatStopwatch(ms) + '를 지울까요? 오늘 기록은 그대로 남습니다.')) { return; }
    state.sw = { running: false, startedAt: 0, accumulatedMs: 0 };
    writeStopwatch();
    stopSwTimer();
    renderStopwatch();
    if (!silent) { showToast('스톱워치를 0:00으로 되돌렸어요'); }
  }

  /** 오늘 기록에 minutes 만큼 더한다(즉시 저장·동기화). */
  function addToToday(minutes) {
    var add = Math.round(Number(minutes) || 0);
    if (!Core.parseKey(state.today) || add <= 0) { return null; }
    var before = Core.minutesOn(state.data, state.today);
    setEntry(state.today, before + add);
    applyAll();
    return { added: add, before: before, after: before + add };
  }

  function swAdd() {
    var ms = stopwatchElapsed();
    var minutes = Core.stopwatchMinutes(ms);
    if (minutes < 1) { showToast('1분 이상 재야 기록에 더할 수 있어요'); return; }
    var res = addToToday(minutes);
    if (!res) { return; }
    state.sw.accumulatedMs = Math.max(0, ms - minutes * 60000);
    state.sw.startedAt = state.sw.running ? Date.now() : 0;
    writeStopwatch();
    renderStopwatch();
    showToast(minutes + '분을 오늘 기록에 더했어요 · 오늘 ' + Core.formatDuration(res.after));
  }

  function setExam(dateKey, label) {
    if (!Core.parseKey(dateKey)) {
      showToast('시험일을 날짜 형식으로 정해 주세요.');
      return null;
    }
    var name = String(label == null ? '' : label).replace(/\s+/g, ' ').trim().slice(0, 24);
    state.exam = { date: dateKey, label: name, at: Date.now() };
    writeExam();
    scheduleSync();
    applyAll();
    var info = Core.examInfo(state.exam, state.today);
    showToast(info.label + ' ' + info.text + '로 저장했어요 · 다른 기기에도 반영합니다');
    return info;
  }

  /* ---------------- 렌더: 업적 배지 · 요일 패턴 ---------------- */

  function renderBadges() {
    var result = Core.computeAchievements(state.data, state.today, state.monthKey);

    var summary = $('badgeSummary');
    if (summary) {
      summary.textContent = result.achievedCount + ' / ' + result.totalCount + ' 달성 · 전체 누적 기준' +
        (result.next ? ' · 다음은 ' + result.next.name : ' · 전부 달성!');
    }

    // 정책을 한눈에: 전체 누적(영구) ↔ 이번 달 진행도(매달 새로 셈)
    var totalEl = $('badgeScopeTotal');
    if (totalEl && result.total) {
      totalEl.textContent = result.total.recordedDays + '일 · ' + Core.formatDuration(result.total.totalMinutes);
    }
    var monthEl = $('badgeScopeMonth');
    if (monthEl && result.month) {
      monthEl.textContent = result.month.recordedDays + '일 · ' + Core.formatDuration(result.month.totalMinutes);
    }
    var monthLabel = $('badgeScopeMonthLabel');
    if (monthLabel && result.month && result.month.monthKey) {
      monthLabel.textContent = Number(result.month.monthKey.slice(5, 7)) + '월';
    }
    var policyMonth = $('badgePolicyMonth');
    if (policyMonth && result.month && result.month.monthKey) {
      policyMonth.textContent = Number(result.month.monthKey.slice(5, 7)) + '월';
    }
    var monthGoal = $('badgeScopeMonthGoal');
    if (monthGoal && result.month) {
      var pct = result.month.achievedPct;
      monthGoal.textContent = '월간 목표 ' + (Math.round(pct * 10) / 10) + '%' +
        (result.month.goalMet ? ' · 달성!' : '') + ' · 매달 1일부터 새로 셈';
    }

    var grid = $('badgeGrid');
    if (!grid) { return; }
    var html = '';
    for (var i = 0; i < result.badges.length; i++) {
      var b = result.badges[i];
      html += '<article class="badge badge--' + b.tone + (b.achieved ? ' is-earned' : '') + '" data-scope="' + esc(b.scope) + '" title="' + esc(b.scope + ' · ' + b.desc) + '">' +
        '<span class="badge__emoji" aria-hidden="true">' + b.emoji + '</span>' +
        '<p class="badge__name">' + esc(b.name) + '</p>' +
        '<p class="badge__desc"><span class="badge__scope">' + esc(b.scope) + '</span>' + esc(b.desc) + '</p>' +
        '<div class="badge__track"><span class="badge__fill" style="width:' + b.pct + '%"></span></div>' +
        '<p class="badge__value">' + esc(b.progressText) + (b.achieved ? ' · 달성' : '') + '</p>' +
        '</article>';
    }
    grid.innerHTML = html;
  }

  function renderWeekday() {
    var el = $('weekdayChart');
    if (!el) { return; }
    var w = chartWidth('weekdayChart', 640);
    el.innerHTML = Charts.weekdayBars(state.data, { width: w, height: w < 520 ? 172 : 195 });

    var insight = $('weekdayInsight');
    if (!insight) { return; }
    var pattern = Core.weekdayPattern(state.data);
    if (!pattern.recordedDays || !pattern.best) {
      insight.textContent = '기록이 쌓이면 요일별로 언제 많이 앉는지 보여 드려요.';
      return;
    }
    var text = '가장 많이 앉는 날은 ' + pattern.best.name + '요일(평균 ' +
      Core.formatDuration(Math.round(pattern.best.avgMinutes)) + ')';
    if (pattern.worst && pattern.worst.weekday !== pattern.best.weekday) {
      text += ', 가장 짧은 날은 ' + pattern.worst.name + '요일(' +
        Core.formatDuration(Math.round(pattern.worst.avgMinutes)) + ')';
    }
    insight.textContent = text + '. 기록한 날 ' + pattern.recordedDays + '일만으로 계산했어요.';
  }

  /* ---------------- 탭 ---------------- */

  function setTab(name) {
    state.tab = (name === 'exam') ? 'exam' : 'stopwatch';
    var pairs = [['stopwatch', 'tabStopwatch', 'panelStopwatch'], ['exam', 'tabExam', 'panelExam']];
    for (var i = 0; i < pairs.length; i++) {
      var on = pairs[i][0] === state.tab;
      var btn = $(pairs[i][1]), panel = $(pairs[i][2]);
      if (btn) {
        if (on) { btn.classList.add('is-active'); } else { btn.classList.remove('is-active'); }
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      }
      if (panel) { panel.hidden = !on; }
    }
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
    var resetBtn = $('resetGoal');
    if (resetBtn) {
      resetBtn.textContent = '기본 ' + Core.formatDuration(Core.goalFor(state.base, state.monthKey));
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

    renderGoalPlan(Core.goalPlan(state.data, state.monthKey, state.today));
  }

  /** 목표 페이스 분석 · 자동 추천 목표 렌더 */
  function renderGoalPlan(plan) {
    if (!plan) { return; }
    var dur = Core.formatDuration;
    var round = Math.round;

    var trend = $('goalTrend');
    if (trend) {
      var trendText;
      if (plan.isPast) {
        trendText = plan.label + ' 목표 ' + dur(plan.goalMinutes) + ' · 이미 끝난 달';
      } else if (plan.goalDeltaMinutes > 0) {
        trendText = plan.label + ' 목표 ' + dur(plan.goalMinutes) + ' · 지난 목표 ' + dur(plan.previousGoalMinutes) +
          '보다 +' + dur(plan.goalDeltaMinutes) + ' 올려 잡았어요';
      } else if (plan.goalDeltaMinutes < 0) {
        trendText = plan.label + ' 목표 ' + dur(plan.goalMinutes) + ' · 지난 목표 ' + dur(plan.previousGoalMinutes) +
          '보다 ' + dur(-plan.goalDeltaMinutes) + ' 낮아요';
      } else {
        trendText = plan.label + ' 목표 ' + dur(plan.goalMinutes) + ' · 지난 목표와 같은 수준';
      }
      trend.textContent = trendText;
    }

    var week = $('goalPaceWeek');
    if (week) {
      week.textContent = plan.recent.totalMinutes > 0
        ? '하루 ' + dur(round(plan.recent.perDayMinutes))
        : '기록 없음';
    }
    var avgEl = $('goalPaceAvg');
    if (avgEl) {
      avgEl.textContent = plan.recordedDaysAll > 0
        ? '하루 ' + dur(round(plan.recordDayAvgMinutes))
        : '기록 없음';
    }
    var recEl = $('goalRecommend');
    if (recEl) {
      recEl.textContent = plan.recommendedMinutes > 0 ? dur(plan.recommendedMinutes) : '—';
      recEl.className = 'goal-plan__value' + (plan.recommendationDiffMinutes > 0 ? ' goal-plan__value--up' : '');
    }

    var why = $('goalWhy');
    if (why) {
      var growPct = Math.round(plan.growthRate * 100);
      var recentNote = plan.recent.totalMinutes > 0
        ? '최근 7일 중 ' + plan.recent.recordedDays + '일 기록 · '
        : '';
      var pace = '지금 페이스(하루 ' + dur(round(plan.basePerDayMinutes)) + ') +' + growPct + '%인 하루 ' + dur(round(plan.grownPerDayMinutes));
      var head = '';
      if (plan.isPast) {
        why.textContent = '';
      } else if (plan.isCurrent) {
        head = recentNote + '지금까지 ' + dur(plan.totalMinutes) + '. 남은 ' + plan.daysLeft + '일을 ' + pace + '으로 채우면 ' +
          dur(round(plan.projectedMinutes)) + ' → 5시간 단위로 ' + dur(plan.recommendedMinutes) + '까지 가능해요.';
      } else {
        head = recentNote + pace + '으로 ' + plan.days + '일을 채우면 ' + dur(round(plan.projectedMinutes)) +
          ' → 5시간 단위로 ' + dur(plan.recommendedMinutes) + '을 추천합니다.';
      }
      if (head) {
        if (plan.recommendationDiffMinutes > 0) {
          head += ' 지금 목표보다 ' + dur(plan.recommendationDiffMinutes) + ' 높은 수치예요.';
        } else if (plan.recommendationDiffMinutes === 0) {
          head += ' 지금 목표와 같은 수준이라 더 올릴 건 없어요.';
        } else {
          head += ' 지금 목표(' + dur(plan.goalMinutes) + ')가 그보다 높으니, 남은 날은 지금 페이스보다 더 앉아야 채워집니다.';
        }
      }
      why.textContent = head;
    }

    var applyBtn = $('applyGoal');
    if (applyBtn) {
      var canApply = !plan.isPast && plan.recommendedMinutes > plan.goalMinutes;
      applyBtn.hidden = !canApply;
      applyBtn.textContent = '추천 ' + dur(plan.recommendedMinutes) + ' 적용';
    }

    var nextEl = $('goalNext');
    if (nextEl) {
      var nextPlan = plan.isCurrent ? Core.goalPlan(state.data, Core.shiftMonth(plan.monthKey, 1), state.today) : null;
      if (nextPlan) {
        var perDay = Math.ceil(nextPlan.goalMinutes / nextPlan.days);
        nextEl.textContent = '다음 달 ' + nextPlan.label + ' 목표는 ' + dur(nextPlan.goalMinutes) +
          (nextPlan.goalDeltaMinutes > 0 ? ' — 이번 달보다 +' + dur(nextPlan.goalDeltaMinutes) : '') +
          ', 하루 ' + dur(perDay) + '씩이면 채웁니다.';
      } else {
        nextEl.textContent = '';
      }
    }
  }

  /* ---------------- 렌더: 날짜별 브리핑 ---------------- */

  var analysisUi = { busy: false, sentDate: null, sentAt: 0, error: '' };

  function analysisTimeLabel(ms) {
    if (!ms) { return ''; }
    var d = new Date(ms);
    var h = d.getHours(), m = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  /** 🤖 AI 분석 요청 버튼의 상태 — 대기 중인 요청은 새로고침해도 그대로 보인다. */
  function renderAnalysisRequest(dateKey) {
    var btn = $('requestAnalysis');
    var note = $('analysisNote');
    if (!btn) { return; }
    var ar = Core.normalizeAnalysisRequest(state.analysisRequest);
    var pending = !!(ar && ar.date === dateKey && ar.status === 'pending');
    var label = '🤖 AI 분석 요청';
    var kind = 'idle';
    var text = '누르면 머꽁에게 이 날짜 분석을 요청합니다 · 최대 5분 내 반영';
    if (analysisUi.busy) {
      label = '⏳ 요청 중…';
      kind = 'busy';
      text = '분석 요청을 서버에 보내는 중입니다…';
    } else if (analysisUi.error) {
      kind = 'error';
      text = '⚠️ ' + analysisUi.error;
    } else if (pending) {
      var sameSession = analysisUi.sentDate === dateKey && analysisUi.sentAt === ar.requestedAt;
      label = sameSession ? '✅ 분석 요청됨 (최대 5분 내 반영)' : '⏳ 분석 대기 중 (최대 5분 내 반영)';
      kind = sameSession ? 'sent' : 'waiting';
      text = (sameSession ? '✅ 요청을 보냈습니다' : '⏳ 요청 접수됨') +
        (ar.requestedAt ? ' · ' + analysisTimeLabel(ar.requestedAt) : '') +
        ' · 머꽁이 5분마다 확인해 이 날짜 브리핑을 새로 씁니다. 5분쯤 뒤 화면을 새로고침해 보세요.';
    }
    btn.textContent = label;
    btn.disabled = analysisUi.busy || pending;
    btn.className = 'btn briefing__request briefing__request--' + kind;
    btn.setAttribute('aria-busy', analysisUi.busy ? 'true' : 'false');
    if (note) { note.textContent = text; note.hidden = !text; }
  }

  function renderBriefing() {
    var dateKey = state.selectedDate || state.today;
    renderAnalysisRequest(dateKey);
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

  /* ---------------- 🤖 AI 분석 요청 (머꽁 5분 감시) ---------------- */

  /**
   * 현재 날짜로 분석 요청 신호를 서버 payload 에 적는다.
   * 서버의 최신 payload 를 먼저 읽어 와서 entries·monthlyGoals·briefingsByDate·exam·
   * resetAt·appliedSessions 는 그대로 두고 analysisRequest 만 새로 쓴다.
   */
  function requestAnalysis() {
    var dateKey = state.selectedDate || state.today;
    if (!Core.parseKey(dateKey)) {
      showToast('날짜를 먼저 선택해 주세요.');
      return Promise.resolve(null);
    }
    if (analysisUi.busy) { return Promise.resolve(null); }
    var ar = Core.normalizeAnalysisRequest(state.analysisRequest);
    if (ar && ar.date === dateKey && ar.status === 'pending') {
      showToast('이미 분석을 요청했습니다 · 최대 5분 내 반영');
      return Promise.resolve(null);
    }
    if (!Sync || !Sync.available()) {
      analysisUi.error = '이 브라우저에서는 서버에 요청을 보낼 수 없습니다 (오프라인).';
      renderAnalysisRequest(dateKey);
      showToast('오프라인이라 요청을 보내지 못했어요');
      return Promise.resolve(null);
    }

    analysisUi.busy = true;
    analysisUi.error = '';
    renderAnalysisRequest(dateKey);

    return Sync.pull().then(function (remote) {
      var base = (remote && remote.payload && typeof remote.payload === 'object') ? remote.payload : null;
      var payload, k;
      if (base) {
        // 서버 payload 를 그대로 복사 — 우리가 모르는 필드도 잃지 않는다
        payload = {};
        for (k in base) { if (has(base, k)) { payload[k] = base[k]; } }
      } else {
        payload = Core.buildSyncPayload(state.base, localSnapshot());
      }
      // 이 기기에만 있는 최신 수정(방금 적은 기록·목표·시험일)은 함께 싣는다
      var merged = Core.mergeSyncState(state.base, localSnapshot(), base);
      payload.entries = merged.entries || {};
      payload.monthlyGoals = merged.monthlyGoals || {};
      payload.exam = merged.exam || Core.normalizeExam(payload.exam);
      payload.appliedSessions = merged.appliedSessions || {};
      if (!payload.briefingsByDate || typeof payload.briefingsByDate !== 'object') { payload.briefingsByDate = {}; }
      payload.baseUpdatedAt = payload.baseUpdatedAt || (state.base && state.base.updatedAt) || null;
      payload.resetAt = Math.max(0, Number(payload.resetAt) || 0, Number(merged.resetAt) || 0);
      payload.pushedAt = Date.now();
      payload.analysisRequest = { date: dateKey, requestedAt: Date.now(), status: 'pending' };

      return Sync.push(payload).then(function (res) {
        analysisUi.busy = false;
        if (!res || !res.ok) {
          analysisUi.error = '서버에 저장하지 못했습니다' + ((res && res.error) ? ' (' + res.error + ')' : '');
          renderAnalysisRequest(dateKey);
          showToast('요청을 보내지 못했어요 — 잠시 뒤 다시 눌러 주세요');
          return null;
        }
        setSyncBadge('ok');
        state.syncReady = true;
        applyMergedState(merged);
        state.analysisRequest = payload.analysisRequest;
        analysisUi.sentDate = dateKey;
        analysisUi.sentAt = payload.analysisRequest.requestedAt;
        applyAll();
        showToast('🤖 분석을 요청했어요 · 최대 5분 내 반영');
        return payload.analysisRequest;
      });
    }).catch(function (err) {
      analysisUi.busy = false;
      analysisUi.error = '서버에 연결하지 못했습니다' + ((err && err.message) ? ' (' + err.message + ')' : '');
      renderAnalysisRequest(dateKey);
      showToast('요청을 보내지 못했어요 — 잠시 뒤 다시 눌러 주세요');
      return null;
    });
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

  function sig(entries, goals, resetAt, exam, analysisRequest) {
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
    var au = state.autoEntries || {};
    var auk = Object.keys(au).sort();
    for (var ai = 0; ai < auk.length; ai++) {
      parts.push('a:' + auk[ai] + '=' + (Number(au[auk[ai]].minutes) || 0));
    }
    var axk = Object.keys(state.autoExcluded || {}).sort();
    for (var xi = 0; xi < axk.length; xi++) { parts.push('x:' + axk[xi]); }
    var ex = Core.normalizeExam(exam);
    parts.push('exam:' + (ex ? ex.date + '|' + ex.label : ''));
    var ar = Core.normalizeAnalysisRequest(analysisRequest);
    parts.push('ar:' + (ar ? ar.date + '@' + ar.requestedAt + ':' + ar.status : ''));
    return parts.join('|') + '#' + (Number(resetAt) || 0);
  }

  function localSnapshot() {
    return {
      entries: state.entries,
      monthlyGoals: state.goals,
      resetAt: state.resetAt,
      briefingsByDate: state.remoteBriefings,
      autoEntries: state.autoEntries,
      autoExcluded: state.autoExcluded,
      exam: currentExam(),
      analysisRequest: state.analysisRequest,
      appliedSessions: state.appliedSessions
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
    var nextExam = Core.normalizeExam(merged.exam);
    if (JSON.stringify(nextExam) !== JSON.stringify(Core.normalizeExam(state.exam))) {
      state.exam = nextExam;
      writeExam();
      changed = true;
    }
    var nextRequest = Core.normalizeAnalysisRequest(merged.analysisRequest);
    if (JSON.stringify(nextRequest) !== JSON.stringify(Core.normalizeAnalysisRequest(state.analysisRequest))) {
      state.analysisRequest = nextRequest;
      changed = true;
    }
    var nextAuto = merged.autoEntries || {};
    if (JSON.stringify(nextAuto) !== JSON.stringify(state.autoEntries)) {
      state.autoEntries = nextAuto;
      writeStore(STORE_AUTO, state.autoEntries);
      changed = true;
    }
    var nextAutoEx = merged.autoExcluded || {};
    if (JSON.stringify(nextAutoEx) !== JSON.stringify(state.autoExcluded)) {
      state.autoExcluded = nextAutoEx;
      writeStore(STORE_AUTOEX, state.autoExcluded);
      changed = true;
    }
    var nextSessions = Core.normalizeAppliedSessions(merged.appliedSessions);
    if (JSON.stringify(nextSessions) !== JSON.stringify(Core.normalizeAppliedSessions(state.appliedSessions))) {
      state.appliedSessions = nextSessions;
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
      var remoteSig = remote ? sig(remoteNorm.entries, remoteNorm.monthlyGoals, remoteNorm.resetAt, remoteNorm.exam, remoteNorm.analysisRequest) : null;
      var want = sig(state.entries, state.goals, state.resetAt, currentExam(), state.analysisRequest);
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
    renderExam(stats);
    renderStopwatch();
    renderMetrics(stats);
    renderCalendar(stats);
    renderDayDetail(stats);
    renderCharts();
    renderWeekday();
    renderBadges();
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
      if (e.target.id === 'ddAutoToggle') { toggleAutoExcluded(); return; }
      if (e.target.id === 'ddAutoClear') { clearAutoMinutes(); return; }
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

    var analysisBtn = $('requestAnalysis');
    if (analysisBtn) { analysisBtn.addEventListener('click', function () { requestAnalysis(); }); }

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
      showToast('목표를 기본값(' + Core.formatDuration(Core.goalFor(state.base, state.monthKey)) + ')으로 되돌렸어요');
    });

    $('applyGoal').addEventListener('click', function () {
      var plan = Core.goalPlan(state.data, state.monthKey, state.today);
      if (!plan || plan.isPast || plan.recommendedMinutes <= plan.goalMinutes) { return; }
      setGoal(state.monthKey, plan.recommendedMinutes);
      applyAll();
      showToast(plan.label + ' 목표를 ' + Core.formatDuration(plan.recommendedMinutes) + '으로 올렸어요');
    });

    $('resetAll').addEventListener('click', function () {
      if (!window.confirm('이 브라우저에서 고친 기록과 목표를 모두 되돌릴까요? (원본 JSON은 그대로입니다)')) { return; }
      state.entries = {};
      state.goals = {};
      state.autoEntries = {};
      state.autoExcluded = {};
      state.exam = null;
      state.sw = { running: false, startedAt: 0, accumulatedMs: 0 };
      state.resetAt = Date.now();
      writeStore(STORE_DAYS, {});
      writeStore(STORE_GOALS, {});
      writeStore(STORE_AUTO, {});
      writeStore(STORE_AUTOEX, {});
      writeExam();
      writeStopwatch();
      stopSwTimer();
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

    var tabSw = $('tabStopwatch'), tabExam = $('tabExam');
    if (tabSw) { tabSw.addEventListener('click', function () { setTab('stopwatch'); }); }
    if (tabExam) { tabExam.addEventListener('click', function () { setTab('exam'); }); }

    var heroDday = $('heroDday');
    if (heroDday) {
      heroDday.addEventListener('click', function () {
        setTab('exam');
        var target = $('toolsTitle');
        if (target && typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }

    var swStartBtn = $('swStart'), swPauseBtn = $('swPause'), swResetBtn = $('swReset'), swAddBtn = $('swAdd');
    if (swStartBtn) { swStartBtn.addEventListener('click', swStart); }
    if (swPauseBtn) { swPauseBtn.addEventListener('click', swPause); }
    if (swResetBtn) { swResetBtn.addEventListener('click', function () { swReset(false); }); }
    if (swAddBtn) { swAddBtn.addEventListener('click', swAdd); }

    var saveExamBtn = $('saveExam');
    if (saveExamBtn) {
      saveExamBtn.addEventListener('click', function () {
        setExam(($('examDate') || {}).value, ($('examName') || {}).value);
      });
    }

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        if (!state.data) { return; }
        renderCharts();
        renderWeekday();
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
    state.autoEntries = readEntryMap(STORE_AUTO);
    state.autoExcluded = readExcludedMap(STORE_AUTOEX);
    state.exam = readExam();
    state.sw = readStopwatch();
    var meta = readMeta();
    state.resetAt = meta.resetAt;
    if (meta.lastSyncAt) { state.sync.at = meta.lastSyncAt; }
    bindEvents();
    loadData().then(function (res) {
      state.base = res.data;
      state.source = res.source;
      state.monthKey = initialMonth();
      applyAll();
      setTab(state.tab);
      if (state.sw.running) { startSwTimer(); renderStopwatch(); }
      initSync();
    }).catch(function (err) {
      showFatal(err && err.message ? err.message : '알 수 없는 오류');
    });
  }

  /* ---------------- 개발·검증용 훅 (창에서 현재 상태를 그대로 조작) ---------------- */

  window.StudyTracker = {
    version: 1,
    state: state,
    setTab: setTab,
    setExam: setExam,
    exam: function () { return Core.examInfo(currentExam(), state.today); },
    addMinutesToToday: addToToday,
    addStopwatchToToday: swAdd,
    requestAnalysis: requestAnalysis,
    startStopwatch: swStart,
    pauseStopwatch: swPause,
    resetStopwatch: function () { swReset(true); },
    elapsedMs: stopwatchElapsed,
    refresh: applyAll
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
