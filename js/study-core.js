/*!
 * study-core.js — 공부시간 트래커의 계산 로직 (DOM 없이 동작)
 * 브라우저에서는 window.StudyCore, Node/QuickJS 에서는 module.exports 로 노출됩니다.
 * 모든 날짜는 Asia/Seoul 기준 'YYYY-MM-DD' 문자열로 다룹니다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  else { root.StudyCore = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DEFAULT_MONTHLY_GOAL = 3000; // 분 (50시간)
  var KST_OFFSET_MS = 9 * 60 * 60 * 1000;
  var MS_PER_DAY = 24 * 60 * 60 * 1000;
  var WEEKDAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

  function pad2(n) { n = Number(n); return (n < 10 ? '0' : '') + n; }

  function keyOf(y, m, d) { return pad2(y) + '-' + pad2(m) + '-' + pad2(d); }

  function parseKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key == null ? '' : key));
    if (!m) { return null; }
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) { return null; }
    return { y: y, m: mo, d: d };
  }

  function utcMs(key) {
    var p = parseKey(key);
    return p ? Date.UTC(p.y, p.m - 1, p.d) : NaN;
  }

  function keyFromUtcMs(ms) {
    var dt = new Date(ms);
    return keyOf(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }

  function addDays(key, n) { return keyFromUtcMs(utcMs(key) + Math.round(n) * MS_PER_DAY); }

  function dayDiff(a, b) { return Math.round((utcMs(b) - utcMs(a)) / MS_PER_DAY); }

  /** Asia/Seoul 기준 오늘 날짜키. now 를 넘기지 않으면 현재 시각. */
  function kstTodayKey(now) {
    var ms;
    if (now == null) { ms = Date.now(); }
    else if (now instanceof Date) { ms = now.getTime(); }
    else { ms = Number(now); }
    if (!isFinite(ms)) { ms = Date.now(); }
    return keyFromUtcMs(ms + KST_OFFSET_MS);
  }

  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

  function weekdayIndex(key) {
    var ms = utcMs(key);
    return isNaN(ms) ? null : new Date(ms).getUTCDay();
  }

  function weekdayName(key) {
    var i = weekdayIndex(key);
    return i == null ? '' : WEEKDAY_NAMES[i];
  }

  function monthKeyOf(key) {
    var p = parseKey(key);
    return p ? keyOf(p.y, p.m, 1).slice(0, 7) : null;
  }

  function monthInfo(monthKey) {
    var m = /^(\d{4})-(\d{2})$/.exec(String(monthKey == null ? '' : monthKey));
    if (!m) { return null; }
    var y = +m[1], mo = +m[2];
    if (mo < 1 || mo > 12) { return null; }
    return { y: y, m: mo, key: monthKey, days: daysInMonth(y, mo) };
  }

  /* ---------- 표시 형식 ---------- */

  /** 3004 -> "50시간 4분", 120 -> "2시간", 33 -> "33분" */
  function formatDuration(totalMinutes) {
    var t = Math.max(0, Math.round(Number(totalMinutes) || 0));
    var h = Math.floor(t / 60), mm = t % 60;
    if (h === 0) { return mm + '분'; }
    if (mm === 0) { return h + '시간'; }
    return h + '시간 ' + mm + '분';
  }

  /** 221 -> "3:41" (달력용) */
  function formatClock(totalMinutes) {
    var t = Math.max(0, Math.round(Number(totalMinutes) || 0));
    return Math.floor(t / 60) + ':' + pad2(t % 60);
  }

  /** 8583(초) -> "2시간 23분 3초" */
  function formatSeconds(totalSeconds) {
    var t = Math.max(0, Math.round(Number(totalSeconds) || 0));
    var h = Math.floor(t / 3600);
    var mm = Math.floor((t % 3600) / 60);
    var ss = t % 60;
    var out = [];
    if (h) { out.push(h + '시간'); }
    if (h || mm) { out.push(mm + '분'); }
    out.push(ss + '초');
    return out.join(' ');
  }

  /** 날짜키 -> "11월 16일 (월)" */
  function formatDateLabel(key, opts) {
    var p = parseKey(key);
    if (!p) { return ''; }
    var base = p.m + '월 ' + p.d + '일';
    if (opts && opts.year) { base = p.y + '년 ' + base; }
    var w = weekdayName(key);
    return w ? base + ' (' + w + ')' : base;
  }

  /** '2026-11' -> "2026년 11월" */
  /** '2026-01' 에 -1 => '2025-12', '2026-03' 에 -1 => '2026-02' */
  function shiftMonth(monthKey, delta) {
    var info = monthInfo(monthKey);
    if (!info) { return null; }
    var y = info.y, m = info.m + Math.round(delta || 0);
    while (m < 1) { m += 12; y -= 1; }
    while (m > 12) { m -= 12; y += 1; }
    return keyOf(y, m, 1).slice(0, 7);
  }

  function formatMonthLabel(monthKey) {
    var info = monthInfo(monthKey);
    return info ? info.y + '년 ' + info.m + '월' : '';
  }

  /* ---------- 데이터 접근 ---------- */

  function minutesOfEntry(entry) {
    if (entry == null) { return 0; }
    var raw = (typeof entry === 'object') ? entry.minutes : entry;
    var n = Number(raw);
    if (!isFinite(n) || n <= 0) { return 0; }
    return Math.round(n);
  }

  function daysMap(data) {
    return (data && typeof data.days === 'object' && data.days) ? data.days : {};
  }

  /** 기록이 있는(1분 이상) 날짜키 오름차순 */
  function recordedKeys(data) {
    var days = daysMap(data), out = [];
    for (var key in days) {
      if (!Object.prototype.hasOwnProperty.call(days, key)) { continue; }
      if (!parseKey(key)) { continue; }
      if (minutesOfEntry(days[key]) > 0) { out.push(key); }
    }
    out.sort();
    return out;
  }

  function minutesOn(data, key) {
    var days = daysMap(data);
    return Object.prototype.hasOwnProperty.call(days, key) ? minutesOfEntry(days[key]) : 0;
  }

  function hasRecord(data, key) {
    return Object.prototype.hasOwnProperty.call(daysMap(data), key) && minutesOn(data, key) > 0;
  }

  function memoOn(data, key) {
    var entry = daysMap(data)[key];
    if (entry && typeof entry === 'object' && typeof entry.memo === 'string' && entry.memo) { return entry.memo; }
    return '';
  }

  function monthTotal(data, monthKey) {
    var info = monthInfo(monthKey), total = 0;
    if (!info) { return 0; }
    for (var d = 1; d <= info.days; d++) { total += minutesOn(data, keyOf(info.y, info.m, d)); }
    return total;
  }

  function goalFor(data, monthKey) {
    var goals = (data && typeof data.monthlyGoals === 'object' && data.monthlyGoals) ? data.monthlyGoals : {};
    var g = Number(goals[monthKey]);
    return isFinite(g) && g > 0 ? Math.round(g) : DEFAULT_MONTHLY_GOAL;
  }

  /** 데이터에 등장하는 월 목록(오름차순) + 월별 합계 */
  function monthlyTotals(data) {
    var days = daysMap(data), seen = {}, months = [];
    for (var key in days) {
      if (!Object.prototype.hasOwnProperty.call(days, key)) { continue; }
      var mk = monthKeyOf(key);
      if (!mk || seen[mk]) { continue; }
      seen[mk] = true;
      months.push(mk);
    }
    months.sort();
    var out = [];
    for (var i = 0; i < months.length; i++) {
      var mk2 = months[i];
      var info = monthInfo(mk2);
      var total = 0, count = 0;
      for (var d = 1; d <= info.days; d++) {
        var m = minutesOn(data, keyOf(info.y, info.m, d));
        if (m > 0) { total += m; count++; }
      }
      out.push({ monthKey: mk2, label: formatMonthLabel(mk2), totalMinutes: total, recordedDays: count, goalMinutes: goalFor(data, mk2) });
    }
    return out;
  }

  /** 가장 최근에 기록이 있는 달(없으면 null) */
  function latestRecordedMonth(data) {
    var keys = recordedKeys(data);
    return keys.length ? monthKeyOf(keys[keys.length - 1]) : null;
  }

  /* ---------- 연속 기록 ---------- */

  /**
   * keys: 기록된 날짜키 오름차순
   * todayKey: 오늘(Asia/Seoul)
   * 현재 연속은 '오늘 또는 어제' 기록이 있을 때만 살아 있는 것으로 본다.
   */
  function computeStreaksFromKeys(keys, todayKey) {
    var longest = 0, longestEnd = null, run = 0, prev = null, i;
    for (i = 0; i < keys.length; i++) {
      run = (prev && dayDiff(prev, keys[i]) === 1) ? run + 1 : 1;
      if (run >= longest) { longest = run; longestEnd = keys[i]; }
      prev = keys[i];
    }
    var current = 0, currentEnd = null;
    var last = keys.length ? keys[keys.length - 1] : null;
    if (last) {
      var gap = todayKey ? dayDiff(last, todayKey) : 0;
      if (!todayKey || (gap >= 0 && gap <= 1)) {
        current = 1;
        currentEnd = last;
        for (i = keys.length - 2; i >= 0; i--) {
          if (dayDiff(keys[i], keys[i + 1]) === 1) { current += 1; } else { break; }
        }
      }
    }
    return {
      current: current,
      currentEnd: currentEnd,
      currentStart: currentEnd ? addDays(currentEnd, -(current - 1)) : null,
      todayRecorded: !!(todayKey && keys.length && keys[keys.length - 1] === todayKey),
      longest: longest,
      longestEnd: longestEnd,
      longestStart: longestEnd ? addDays(longestEnd, -(longest - 1)) : null
    };
  }

  function computeStreaks(data, todayKey) {
    return computeStreaksFromKeys(recordedKeys(data), todayKey);
  }

  /* ---------- 월 통계 ---------- */

  /**
   * 선택한 달의 8대 지표를 모두 계산한다.
   * 반환: { monthKey, label, monthDays, totalMinutes, recordedDays, avgSeconds,
   *         bestDay, goalMinutes, achievedPct, remainingMinutes, overMinutes,
   *         daysLeft, neededPerDay, streak, previous, emptyDays }
   */
  function computeStats(data, monthKey, todayKey) {
    var info = monthInfo(monthKey);
    if (!info) { throw new Error('monthKey가 올바르지 않습니다: ' + monthKey); }
    var total = 0, recordedDays = 0, best = null, emptyDays = [];
    for (var d = 1; d <= info.days; d++) {
      var key = keyOf(info.y, info.m, d);
      var m = minutesOn(data, key);
      if (m > 0) {
        total += m;
        recordedDays += 1;
        if (!best || m > best.minutes) {
          best = { key: key, day: d, minutes: m, label: formatDateLabel(key) };
        }
      } else {
        emptyDays.push(key);
      }
    }
    var goal = goalFor(data, monthKey);
    var avgSeconds = recordedDays ? Math.round(total * 60 / recordedDays) : 0;
    var todayMonth = todayKey ? monthKeyOf(todayKey) : null;
    var daysLeft;
    if (!todayKey) { daysLeft = info.days; }
    else if (monthKey === todayMonth) { daysLeft = info.days - parseKey(todayKey).d + 1; }
    else if (monthKey > todayMonth) { daysLeft = info.days; }
    else { daysLeft = 0; }
    var remaining = Math.max(0, goal - total);
    var over = Math.max(0, total - goal);
    var neededPerDay = (remaining > 0 && daysLeft > 0) ? Math.ceil(remaining / daysLeft) : 0;
    var prevMonthKey = monthKeyOf(addDays(keyOf(info.y, info.m, 1), -1));
    return {
      monthKey: monthKey,
      label: formatMonthLabel(monthKey),
      monthDays: info.days,
      totalMinutes: total,
      recordedDays: recordedDays,
      avgSeconds: avgSeconds,
      avgMinutes: recordedDays ? total / recordedDays : 0,
      bestDay: best,
      goalMinutes: goal,
      goalLabel: formatDuration(goal),
      achievedPct: goal > 0 ? Math.round(total / goal * 1000) / 10 : 0,
      remainingMinutes: remaining,
      overMinutes: over,
      daysLeft: daysLeft,
      neededPerDay: neededPerDay,
      streak: computeStreaks(data, todayKey),
      previous: { monthKey: prevMonthKey, label: formatMonthLabel(prevMonthKey), totalMinutes: monthTotal(data, prevMonthKey) },
      emptyDays: emptyDays
    };
  }

  /* ---------- 달력 ---------- */

  /** 일요일 시작 7열 그리드. 기록 없는 칸은 minutes: null (0분과 구분) */
  function calendarWeeks(data, monthKey, todayKey) {
    var info = monthInfo(monthKey);
    if (!info) { return []; }
    var firstKey = keyOf(info.y, info.m, 1);
    var lead = weekdayIndex(firstKey);
    var totalCells = Math.ceil((lead + info.days) / 7) * 7;
    var cells = [];
    for (var i = 0; i < totalCells; i++) {
      var offset = i - lead;
      var key = addDays(firstKey, offset);
      var p = parseKey(key);
      var inMonth = offset >= 0 && offset < info.days;
      var mins = inMonth ? minutesOn(data, key) : 0;
      cells.push({
        key: key,
        day: p.d,
        monthKey: monthKeyOf(key),
        inMonth: inMonth,
        weekday: weekdayIndex(key),
        minutes: inMonth ? (mins > 0 ? mins : null) : null,
        hasRecord: inMonth && mins > 0,
        isToday: !!todayKey && todayKey === key
      });
    }
    var weeks = [];
    for (var w = 0; w < cells.length; w += 7) { weeks.push(cells.slice(w, w + 7)); }
    return weeks;
  }

  /* ---------- 로컬 수정값 병합 ---------- */

  /** overrides: { "2026-11-28": 90, ... } — 원본 data 는 건드리지 않는다 */
  function applyOverrides(data, overrides) {
    var base = data || {};
    var copy = {
      version: base.version || 1,
      timezone: base.timezone || 'Asia/Seoul',
      updatedAt: base.updatedAt || null,
      days: {},
      monthlyGoals: {},
      briefing: base.briefing || null,
      overriddenDays: 0
    };
    var k;
    var days = daysMap(base);
    for (k in days) {
      if (Object.prototype.hasOwnProperty.call(days, k)) { copy.days[k] = days[k]; }
    }
    var goals = (base.monthlyGoals && typeof base.monthlyGoals === 'object') ? base.monthlyGoals : {};
    for (k in goals) {
      if (Object.prototype.hasOwnProperty.call(goals, k)) { copy.monthlyGoals[k] = goals[k]; }
    }
    if (overrides && typeof overrides === 'object') {
      for (k in overrides) {
        if (!Object.prototype.hasOwnProperty.call(overrides, k) || !parseKey(k)) { continue; }
        var val = Number(overrides[k]);
        if (!isFinite(val)) { continue; }
        if (val <= 0) { delete copy.days[k]; }
        else {
          var prev = days[k];
          var memo = (prev && typeof prev === 'object' && typeof prev.memo === 'string' && prev.memo) ? prev.memo : null;
          copy.days[k] = memo ? { minutes: Math.round(val), memo: memo } : { minutes: Math.round(val) };
        }
        copy.overriddenDays += 1;
      }
    }
    return copy;
  }

  /* ---------- 내보내기 ---------- */

  /** JSON 파일로 저장할 형태(로컬 수정 반영, 메모 태그 제거) */
  function toExportObject(data) {
    var days = daysMap(data), out = {};
    var keys = recordedKeys(data);
    for (var i = 0; i < keys.length; i++) {
      var entry = daysMap(data)[keys[i]];
      var item = { minutes: minutesOn(data, keys[i]) };
      if (entry && typeof entry === 'object' && typeof entry.memo === 'string' && entry.memo) { item.memo = entry.memo; }
      out[keys[i]] = item;
    }
    var goals = {};
    var src = (data && data.monthlyGoals) ? data.monthlyGoals : {};
    for (var k in src) {
      if (Object.prototype.hasOwnProperty.call(src, k) && isFinite(Number(src[k])) && Number(src[k]) > 0) {
        goals[k] = Math.round(Number(src[k]));
      }
    }
    return {
      version: (data && data.version) || 1,
      timezone: 'Asia/Seoul',
      updatedAt: (data && data.updatedAt) || null,
      days: out,
      monthlyGoals: goals,
      briefing: (data && data.briefing) || null
    };
  }

  return {
    DEFAULT_MONTHLY_GOAL: DEFAULT_MONTHLY_GOAL,
    WEEKDAY_NAMES: WEEKDAY_NAMES,
    pad2: pad2,
    keyOf: keyOf,
    parseKey: parseKey,
    addDays: addDays,
    dayDiff: dayDiff,
    kstTodayKey: kstTodayKey,
    daysInMonth: daysInMonth,
    weekdayIndex: weekdayIndex,
    weekdayName: weekdayName,
    monthKeyOf: monthKeyOf,
    monthInfo: monthInfo,
    formatDuration: formatDuration,
    formatClock: formatClock,
    formatSeconds: formatSeconds,
    formatDateLabel: formatDateLabel,
    formatMonthLabel: formatMonthLabel,
    shiftMonth: shiftMonth,
    minutesOfEntry: minutesOfEntry,
    recordedKeys: recordedKeys,
    minutesOn: minutesOn,
    hasRecord: hasRecord,
    memoOn: memoOn,
    monthTotal: monthTotal,
    goalFor: goalFor,
    monthlyTotals: monthlyTotals,
    latestRecordedMonth: latestRecordedMonth,
    computeStreaksFromKeys: computeStreaksFromKeys,
    computeStreaks: computeStreaks,
    computeStats: computeStats,
    calendarWeeks: calendarWeeks,
    applyOverrides: applyOverrides,
    toExportObject: toExportObject
  };
});
