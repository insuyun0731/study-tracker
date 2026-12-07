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

  /** 기록 전체(모든 달)의 공부시간 합 */
  function totalMinutes(data) {
    var keys = recordedKeys(data), total = 0;
    for (var i = 0; i < keys.length; i++) { total += minutesOn(data, keys[i]); }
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
    // '현재 연속'은 오늘까지만 본다 — 미래 날짜를 미리 적어 둬도 지금 연속이 끊기지 않게.
    var upTo = todayKey ? keys.filter(function (k) { return k <= todayKey; }) : keys;
    var last = upTo.length ? upTo[upTo.length - 1] : null;
    if (last) {
      var gap = todayKey ? dayDiff(last, todayKey) : 0;
      if (!todayKey || (gap >= 0 && gap <= 1)) {
        current = 1;
        currentEnd = last;
        for (i = upTo.length - 2; i >= 0; i--) {
          if (dayDiff(upTo[i], upTo[i + 1]) === 1) { current += 1; } else { break; }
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

  /* ---------- 목표 페이스 분석 · 자동 추천 ---------- */

  var GOAL_STEP_MINUTES = 300;   // 추천 목표는 5시간 단위로 반올림
  var GOAL_GROWTH_RATE = 0.2;    // 지금 페이스보다 20% 더

  /** 최근 days일(오늘 포함) 합계·하루 평균. 기록 없는 날도 분모에 넣는다(실제 하루 평균). */
  function recentPace(data, todayKey, days) {
    var n = Math.max(1, Math.round(Number(days) || 7));
    var anchor = (todayKey && parseKey(todayKey)) ? todayKey : latestRecordedDate(data);
    var total = 0, recorded = 0;
    if (anchor) {
      for (var i = n - 1; i >= 0; i--) {
        var m = minutesOn(data, addDays(anchor, -i));
        total += m;
        if (m > 0) { recorded += 1; }
      }
    }
    return {
      days: n,
      from: anchor ? addDays(anchor, -(n - 1)) : null,
      to: anchor,
      totalMinutes: total,
      recordedDays: recorded,
      perDayMinutes: total / n,
      perRecordedDayMinutes: recorded ? total / recorded : 0
    };
  }

  /** 추천 목표를 5시간 단위로 반올림한다(최소 5시간). */
  function roundGoalStep(minutes) {
    var m = Math.max(0, Number(minutes) || 0);
    if (!m) { return 0; }
    return Math.max(GOAL_STEP_MINUTES, Math.round(m / GOAL_STEP_MINUTES) * GOAL_STEP_MINUTES);
  }

  /**
   * 목표 페이스 분석 + 자동 추천 목표(점진 상향). 숫자만 계산하고 문장은 화면이 만든다.
   *  - basePerDay: 기록일 평균과 최근 7일 하루 평균 중 큰 쪽 = '지금 페이스'
   *  - 추천 = 지금 페이스 × 1.2 × 그 달 일수 (진행 중인 달은 '지금까지 누적 + 남은 날'로 계산)
   *  - 5시간 단위 반올림, 지난달 목표·이번 달 목표보다 낮추지 않는다(목표는 내려가지 않는다)
   */
  function goalPlan(data, monthKey, todayKey) {
    var info = monthInfo(monthKey);
    if (!info) { return null; }
    var month = computeStats(data, monthKey, todayKey);
    var todayMonth = todayKey ? monthKeyOf(todayKey) : null;
    var isCurrent = !!todayMonth && monthKey === todayMonth;
    var isPast = !!todayMonth && monthKey < todayMonth;
    var isFuture = !isPast && !isCurrent;

    var keys = recordedKeys(data), recordTotal = 0;
    for (var i = 0; i < keys.length; i++) { recordTotal += minutesOn(data, keys[i]); }
    var recordDayAvg = keys.length ? recordTotal / keys.length : 0;
    var recent = recentPace(data, todayKey, 7);
    var basePerDay = Math.max(recordDayAvg, recent.perDayMinutes);
    var grownPerDay = basePerDay * (1 + GOAL_GROWTH_RATE);
    var projected;
    if (isCurrent) { projected = month.totalMinutes + month.daysLeft * grownPerDay; }
    else if (isFuture) { projected = grownPerDay * info.days; }
    else { projected = month.totalMinutes; }

    var previousGoal = goalFor(data, monthKeyOf(addDays(keyOf(info.y, info.m, 1), -1)));
    var recommended = roundGoalStep(projected);
    // 목표는 내려가지 않는다: 지난달 목표보다 낮은 추천은 하지 않는다(이번 달 목표가 더 높으면 그대로 둔다).
    if (!isPast) { recommended = Math.max(recommended, previousGoal); }

    return {
      monthKey: monthKey,
      label: formatMonthLabel(monthKey),
      days: info.days,
      isCurrent: isCurrent,
      isFuture: isFuture,
      isPast: isPast,
      goalMinutes: month.goalMinutes,
      previousGoalMinutes: previousGoal,
      goalDeltaMinutes: month.goalMinutes - previousGoal,
      totalMinutes: month.totalMinutes,
      remainingMinutes: month.remainingMinutes,
      daysLeft: month.daysLeft,
      recordedDays: month.recordedDays,
      recordedDaysAll: keys.length,
      recordDayAvgMinutes: recordDayAvg,
      recent: recent,
      basePerDayMinutes: basePerDay,
      grownPerDayMinutes: grownPerDay,
      projectedMinutes: projected,
      recommendedMinutes: recommended,
      recommendationDiffMinutes: recommended - month.goalMinutes,
      growthRate: GOAL_GROWTH_RATE,
      stepMinutes: GOAL_STEP_MINUTES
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

  /* ---------- 날짜별 브리핑 ---------- */

  function briefingsMap(data) {
    var map = (data && typeof data.briefingsByDate === 'object' && data.briefingsByDate) ? data.briefingsByDate : null;
    return map || {};
  }

  /**
   * 특정 날짜 시점의 스냅샷 — 그날 공부시간과 '그날까지의 누적'을 함께 계산한다.
   * 기록이 없는 날은 minutes 0 이 아니라 hasRecord false 로 구분한다.
   */
  function snapshotUntil(data, dateKey, todayKey) {
    var p = parseKey(dateKey);
    if (!p) { return null; }
    var mk = monthKeyOf(dateKey);
    var info = monthInfo(mk);
    var total = 0, recorded = 0, best = null;
    for (var d = 1; d <= p.d; d++) {
      var key = keyOf(p.y, p.m, d);
      var m = minutesOn(data, key);
      if (m > 0) {
        total += m;
        recorded += 1;
        if (!best || m > best.minutes) { best = { key: key, minutes: m, label: formatDateLabel(key) }; }
      }
    }
    var minutes = minutesOn(data, dateKey);
    var goal = goalFor(data, mk);
    var keys = recordedKeys(data).filter(function (k) { return k <= dateKey; });
    var streak = computeStreaksFromKeys(keys, dateKey);
    var isFuture = !!(todayKey && dayDiff(todayKey, dateKey) > 0);
    return {
      date: dateKey,
      monthKey: mk,
      monthLabel: formatMonthLabel(mk),
      day: p.d,
      weekday: weekdayName(dateKey),
      dateLabel: formatDateLabel(dateKey),
      dateShort: p.m + '월 ' + p.d + '일',
      minutes: minutes,
      hasRecord: minutes > 0,
      totalUntil: total,
      recordedDaysUntil: recorded,
      elapsedDays: p.d,
      avgMinutesUntil: recorded ? total / recorded : 0,
      bestUntil: best,
      goalMinutes: goal,
      remainingUntil: Math.max(0, goal - total),
      overUntil: Math.max(0, total - goal),
      achievedPctUntil: goal > 0 ? Math.round(total / goal * 1000) / 10 : 0,
      daysLeftFromDate: info.days - p.d + 1,
      monthDays: info.days,
      monthTotalAll: monthTotal(data, mk),
      streakCurrentUntil: streak.current,
      streakStartUntil: streak.currentStart,
      streakEndUntil: streak.currentEnd,
      isToday: !!todayKey && todayKey === dateKey,
      isFuture: isFuture
    };
  }

  var BRIEFING_TAILS = [
    '정리: 달력에 색칠하는 재미로 앉아 있으면 차라리 낮잠을 자라. 책은 펴야 한다.',
    '기록은 거짓말을 안 한다. 손으로 안 남긴 시간은 공부가 아니라 앉아 있던 시간이다.',
    '다음 날 몫까지 미루지 마라. 미룬 건 결국 이 글에 숫자로 남는다.',
    '이 글 쓰는 놈은 네 편이 아니다. 숫자만 본다. 숫자를 늘려라.',
    '소방기술사 시험장에는 달력 안 가져간다. 거기서 꺼낼 수 있는 건 외운 것뿐이다.',
    '변명은 지금 해도 된다. 대신 시험장에서도 똑같이 해 봐라.',
    '오늘 하나 더 앉으면 내일 이 문장이 조금 덜 창피해진다. 그게 전부다.',
    '목표는 벽에 붙은 종이가 아니라 이 표의 합계다. 합계를 봐라.',
    '지금 이 글을 읽는 시간에 화재안전기준 한 조항은 외울 수 있었다.'
  ];
  function briefingTail(day) {
    var i = Math.abs(Math.round(Number(day) || 0)) % BRIEFING_TAILS.length;
    return BRIEFING_TAILS[i];
  }

  /** briefingsByDate 에 없는 날짜의 브리핑을 '계산값만' 으로 만든다. */
  function generatedBriefing(data, dateKey, todayKey) {
    var s = snapshotUntil(data, dateKey, todayKey);
    if (!s) { return null; }
    var dur = formatDuration;
    var p = [];
    var title = '[공부갤] ' + parseKey(dateKey).m + '월 ' + s.day + '일 근황.txt';
    var avg = Math.round(s.avgMinutesUntil);

    if (s.isFuture) {
      p.push(s.dateShort + '. 아직 오지 않은 날이다. 결산은커녕 출발도 안 했다. 미래를 걱정할 시간에 오늘 책을 펴라.');
      p.push('오늘(' + formatDateLabel(todayKey) + ')까지 누적 ' + dur(s.totalUntil) + ', 기록한 날 ' + s.recordedDaysUntil + '일 / 지난 ' + s.elapsedDays + '일.');
      if (s.remainingUntil > 0) {
        var need = Math.ceil(s.remainingUntil / Math.max(1, s.daysLeftFromDate));
        p.push('목표 ' + dur(s.goalMinutes) + '까지 ' + dur(s.remainingUntil) + ' 남았고, 이 날부터 ' + s.daysLeftFromDate + '일이 남는다. 하루 ' + dur(need) + '씩이면 계산은 맞는다. 그 계산을 몸으로 하는 놈이 몇이나 되겠냐만.');
      } else {
        p.push('목표 ' + dur(s.goalMinutes) + '는 이미 ' + dur(s.overUntil) + ' 초과했다. 남은 날은 덤으로 채우는 칸이다. 그 덤도 안 채우는 게 지금까지의 너였다.');
      }
      p.push(briefingTail(s.day));
      return { kind: 'generated', title: title, asOf: dateKey, paragraphs: p, snapshot: s };
    }

    if (!s.hasRecord) {
      p.push(s.dateShort + '. 기록 없다. 0분이 아니라 안 적은 날이다. 책을 안 폈는지, 폈는데 손으로 안 남겼는지는 본인이 우기면 된다. 결과는 어차피 같다.');
      p.push('이날까지 누적 ' + dur(s.totalUntil) + '. 지난 ' + s.elapsedDays + '일 중 ' + s.recordedDaysUntil + '일만 기록했다. 나머지 날은 달력에서 공백으로 남았고, 그 공백이 지금 이 글을 쓰게 만든다.');
      if (s.recordedDaysUntil > 0) {
        p.push('기록일 평균 ' + dur(avg) + '. 하루 빠진 자리는 다음 날 두 배로 메꾸는 수밖에 없다. 안 메꾸면 그냥 구멍이다.');
      } else {
        p.push('이달 첫 기록도 아직 없다. 누적 0분짜리 달력은 벽지와 다를 게 없다.');
      }
      p.push('목표 ' + dur(s.goalMinutes) + ' 중 ' + dur(s.totalUntil) + ', 달성률 ' + s.achievedPctUntil + '%. ' +
        (s.remainingUntil > 0 ? '남은 ' + dur(s.remainingUntil) + '. 이걸 자랑이라고 들고 나올 생각은 마라.' : '초과분 ' + dur(s.overUntil) + '. 그것도 자랑은 아니다.'));
      p.push(briefingTail(s.day));
      return { kind: 'generated', title: title, asOf: dateKey, paragraphs: p, snapshot: s };
    }

    p.push(s.dateShort + ' ' + dur(s.minutes) + '. ' + s.weekday + '요일 하루치다. 이 시간으로 소방기술사 준비한다고 말할 거면 지금 책을 펴서 만회해라.');
    p.push('이날까지 누적 ' + dur(s.totalUntil) + ', 기록한 날 ' + s.recordedDaysUntil + '일. 기록일 평균 ' + dur(avg) + '. 하루 평균을 끌어올리는 방법은 하나뿐이다. 오늘 더 앉는 것.');
    var diff = Math.round(s.minutes - s.avgMinutesUntil);
    p.push(diff === 0
      ? '이 날은 평균과 정확히 같은 시간. 잘한 것도 못한 것도 아닌 제자리 한 칸이다. 제자리에 서 있는 동안 남들은 지나간다.'
      : '이 날은 평균보다 ' + dur(Math.abs(diff)) + (diff > 0 ? ' 많다.' : ' 적다.') + (diff > 0 ? ' 이 정도면 그날은 앉긴 앉았다. 다음 날 무너뜨리지 마라.' : ' 이게 그날 컨디션이라고? 컨디션은 핑계고 기록은 남는다.'));
    if (s.bestUntil) {
      p.push('이날까지 최고 기록은 ' + s.bestUntil.label + ' ' + dur(s.bestUntil.minutes) + '. ' +
        (s.bestUntil.key === s.date ? '그게 바로 이 날이다. 하루 잘해서 최고가 되는 달이 얼마나 얇은 달인지 알겠냐.' : '이 날은 그 기록의 ' + (s.bestUntil.minutes > 0 ? Math.round(s.minutes / s.bestUntil.minutes * 100) : 0) + '% 수준. 최고 기록을 남의 일처럼 보고 있냐.'));
    }
    if (s.streakCurrentUntil > 1) {
      p.push('연속 ' + s.streakCurrentUntil + '일(' + formatDateLabel(s.streakStartUntil) + '~' + formatDateLabel(s.streakEndUntil) + ')이다. 끊기면 다시 1일부터다. 숫자가 길어지는 것과 실력이 느는 건 별개다.');
    } else {
      p.push('연속 기록은 이 날 1일. 여기서 또 비면 다음 날도 1일이다.');
    }
    p.push('목표 ' + dur(s.goalMinutes) + ' 중 ' + dur(s.totalUntil) + ', 달성률 ' + s.achievedPctUntil + '%. ' +
      (s.remainingUntil > 0 ? '남은 ' + dur(s.remainingUntil) + ', 남은 날 ' + s.daysLeftFromDate + '일. 하루 ' + dur(Math.ceil(s.remainingUntil / Math.max(1, s.daysLeftFromDate))) + '씩 채우면 계산은 맞는다. 계산 맞추는 데 인생 쓰는 사람이 제일 많다.' : '남은 건 없다. 초과 ' + dur(s.overUntil) + '. 이걸 자랑이라고 들고 나올 생각은 마라.'));
    p.push(briefingTail(s.day));
    return { kind: 'generated', title: title, asOf: dateKey, paragraphs: p, snapshot: s };
  }

  /**
   * 날짜별 브리핑. briefingsByDate[date] 가 있으면 그 문장을, 없으면 계산값으로 만든 문장을 돌려준다.
   * 반환: { date, kind: 'stored'|'generated', title, asOf, paragraphs, snapshot }
   */
  function briefingFor(data, dateKey, todayKey) {
    var key = parseKey(dateKey) ? dateKey : null;
    if (!key) { return null; }
    var snapshot = snapshotUntil(data, key, todayKey);
    var stored = briefingsMap(data)[key];
    var paragraphs = null, title = null, asOf = key;
    if (typeof stored === 'string' && stored) {
      paragraphs = [stored];
    } else if (Array.isArray(stored) && stored.length) {
      paragraphs = stored.slice();
    } else if (stored && typeof stored === 'object' && Array.isArray(stored.paragraphs) && stored.paragraphs.length) {
      paragraphs = stored.paragraphs.slice();
      if (stored.title) { title = stored.title; }
      if (stored.asOf) { asOf = stored.asOf; }
    }
    if (paragraphs) {
      return {
        date: key,
        kind: 'stored',
        title: title || ('[공부갤] ' + parseKey(key).m + '월 ' + parseKey(key).d + '일 근황.txt'),
        asOf: asOf,
        paragraphs: paragraphs,
        snapshot: snapshot
      };
    }
    return generatedBriefing(data, key, todayKey);
  }

  /** 데이터 안에서 가장 최근에 기록이 있는 날짜키(없으면 null) */
  function latestRecordedDate(data) {
    var keys = recordedKeys(data);
    return keys.length ? keys[keys.length - 1] : null;
  }

  /* ---------- 시험 D-Day ---------- */

  var DEFAULT_EXAM_LABEL = '시험';

  /** { date, label, at } 형태로 정리한다. 날짜가 없으면 null. */
  function normalizeExam(exam) {
    if (!exam || typeof exam !== 'object') { return null; }
    var date = parseKey(exam.date) ? exam.date : null;
    if (!date) { return null; }
    var label = (typeof exam.label === 'string') ? exam.label.replace(/\s+/g, ' ').trim().slice(0, 24) : '';
    var at = Number(exam.at);
    return { date: date, label: label, at: (isFinite(at) && at > 0) ? Math.round(at) : 0 };
  }

  /** 남은 일수 -> 'D-DAY' / 'D-12' / 'D+3' */
  function ddayText(days) {
    if (days == null || !isFinite(days)) { return 'D-?'; }
    if (days === 0) { return 'D-DAY'; }
    return days > 0 ? ('D-' + days) : ('D+' + Math.abs(days));
  }

  /** 시험일 표시용: { set, date, label, days, text, dateLabel, weekday, isPast, isToday } */
  function examInfo(exam, todayKey) {
    var e = normalizeExam(exam);
    if (!e) {
      return { set: false, date: null, label: '', days: null, text: 'D-?', dateLabel: '', weekday: '', isPast: false, isToday: false };
    }
    var days = (todayKey && parseKey(todayKey)) ? dayDiff(todayKey, e.date) : null;
    return {
      set: true,
      date: e.date,
      label: e.label || DEFAULT_EXAM_LABEL,
      days: days,
      text: ddayText(days),
      dateLabel: formatDateLabel(e.date, { year: true }),
      weekday: weekdayName(e.date),
      isPast: days != null && days < 0,
      isToday: days === 0
    };
  }

  /* ---------- 공부 스톱워치 ---------- */

  /** 밀리초 -> 'mm:ss' (1시간 이상이면 'h:mm:ss') */
  function formatStopwatch(ms) {
    var t = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    if (h > 0) { return h + ':' + pad2(m) + ':' + pad2(s); }
    return pad2(m) + ':' + pad2(s);
  }

  /** 오늘 기록에 더할 수 있는 '완전한 분' (초는 버린다) */
  function stopwatchMinutes(ms) {
    var n = Number(ms);
    if (!isFinite(n) || n <= 0) { return 0; }
    return Math.floor(Math.floor(n / 1000) / 60);
  }

  /* ---------- 요일별 공부 패턴 ---------- */

  var WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // 월~일

  /**
   * 요일별 평균. 평균은 '그 요일에 기록한 날'만으로 나눈다(안 적은 날로 희석하지 않음).
   * 반환: { days: [{ weekday, name, totalMinutes, days, avgMinutes }], best, worst, recordedDays, totalMinutes }
   */
  function weekdayPattern(data) {
    var totals = [0, 0, 0, 0, 0, 0, 0], counts = [0, 0, 0, 0, 0, 0, 0];
    var keys = recordedKeys(data), total = 0, i;
    for (i = 0; i < keys.length; i++) {
      var w = weekdayIndex(keys[i]);
      if (w == null) { continue; }
      var m = minutesOn(data, keys[i]);
      totals[w] += m;
      counts[w] += 1;
      total += m;
    }
    var days = [], best = null, worst = null;
    for (i = 0; i < WEEKDAY_ORDER.length; i++) {
      var idx = WEEKDAY_ORDER[i];
      var item = {
        weekday: idx,
        name: WEEKDAY_NAMES[idx],
        totalMinutes: totals[idx],
        days: counts[idx],
        avgMinutes: counts[idx] ? totals[idx] / counts[idx] : 0
      };
      days.push(item);
      if (counts[idx] > 0) {
        if (!best || item.avgMinutes > best.avgMinutes) { best = item; }
        if (!worst || item.avgMinutes < worst.avgMinutes) { worst = item; }
      }
    }
    return { days: days, best: best, worst: worst, recordedDays: keys.length, totalMinutes: total };
  }

  /* ---------- 공부 업적 배지 ---------- */

  function achievementProgress(value, target, unit) {
    var v = Math.max(0, Math.round(Number(value) || 0));
    var t = Math.max(1, Math.round(Number(target) || 1));
    if (unit === 'min') { return formatDuration(v) + ' / ' + formatDuration(t); }
    if (unit === 'month') { return v + '개월 / ' + t + '개월'; }
    if (unit === 'count') { return v + '회 / ' + t + '회'; }
    return v + '일 / ' + t + '일';
  }

  /**
   * 실제 기록만으로 계산하는 업적 배지. (지어낸 수치 없음)
   *
   * 정책 (2026-12-02 · ?v=26)
   *  - 배지 10개는 전부 **전체 기록 누적(영구)** 기준이다. 달이 바뀌어도 초기화되지 않는다.
   *  - month 는 화면에 '이번 달 진행도'를 나란히 보여 주기 위한 참고값일 뿐, 배지 판정에 쓰지 않는다.
   *    (월간 목표 배지는 '목표를 채운 달 수'를 누적해서 센다 — 이번 달 성적만 보는 값이 아니다.)
   *  - 저장 데이터(entries·days)는 읽기만 하고 바꾸지 않는다. 기존 기록·달성 기록은 그대로 남는다.
   * 반환: { badges: [...], achievedCount, totalCount, next, total, month }
   */
  function computeAchievements(data, todayKey, monthKey) {
    var keys = recordedKeys(data);
    var total = 0, best = null, i;
    for (i = 0; i < keys.length; i++) {
      var m = minutesOn(data, keys[i]);
      total += m;
      if (!best || m > best.minutes) { best = { key: keys[i], minutes: m }; }
    }
    var streak = computeStreaks(data, todayKey);
    var months = monthlyTotals(data), goalMonths = 0;
    for (i = 0; i < months.length; i++) {
      if (months[i].recordedDays > 0 && months[i].totalMinutes >= months[i].goalMinutes) { goalMonths += 1; }
    }

    // 이번 달 진행도(표시용) — 배지 판정과는 무관하다.
    var mk = monthInfo(monthKey) ? monthKey : (todayKey ? monthKeyOf(todayKey) : latestRecordedMonth(data));
    var month = { monthKey: mk, label: mk ? formatMonthLabel(mk) : '', recordedDays: 0, totalMinutes: 0, goalMinutes: mk ? goalFor(data, mk) : DEFAULT_MONTHLY_GOAL, goalMet: false, achievedPct: 0 };
    if (mk) {
      var info = monthInfo(mk);
      for (i = 1; i <= info.days; i++) {
        var mm = minutesOn(data, keyOf(info.y, info.m, i));
        month.totalMinutes += mm;
        if (mm > 0) { month.recordedDays += 1; }
      }
      month.goalMet = month.totalMinutes >= month.goalMinutes;
      month.achievedPct = month.goalMinutes > 0 ? Math.round(month.totalMinutes / month.goalMinutes * 1000) / 10 : 0;
    }

    function badge(id, emoji, name, desc, tone, scope, target, value, unit) {
      var v = Math.max(0, Math.round(Number(value) || 0));
      return {
        id: id, emoji: emoji, name: name, desc: desc, tone: tone,
        scope: scope,                          // '누적' · '최장' · '최고' · '월간 누적'
        target: target, value: v, unit: unit,
        achieved: v >= target,
        pct: target > 0 ? Math.min(100, Math.round(v / target * 1000) / 10) : 0,
        progressText: achievementProgress(v, target, unit)
      };
    }

    var badges = [
      badge('first', '🌱', '첫 발걸음', '첫 공부 기록 남기기', 'sage', '누적', 1, keys.length, 'day'),
      badge('days20', '📅', '20일 출석', '20일 이상 기록하기', 'sky', '누적', 20, keys.length, 'day'),
      badge('days25', '🗓️', '25일 출석', '25일 이상 기록하기', 'sky', '누적', 25, keys.length, 'day'),
      badge('streak7', '🔥', '7일 연속', '7일 연속으로 앉기', 'coral', '최장', 7, streak.longest, 'day'),
      badge('streak10', '🏃', '10일 연속', '10일 연속으로 앉기', 'coral', '최장', 10, streak.longest, 'day'),
      badge('streak30', '👑', '30일 연속', '30일 연속으로 앉기', 'lavender', '최장', 30, streak.longest, 'day'),
      badge('day5h', '🚀', '하루 5시간', '하루에 5시간 넘게 집중', 'amber', '최고', 300, best ? best.minutes : 0, 'min'),
      badge('hours50', '⏳', '누적 50시간', '누적 50시간 돌파', 'amber', '누적', 3000, total, 'min'),
      badge('hours100', '💎', '누적 100시간', '누적 100시간 돌파', 'lavender', '누적', 6000, total, 'min'),
      badge('goalmonth', '🎯', '월간 목표 달성', '목표를 채운 달 수 — 달이 바뀌어도 횟수는 쌓입니다', 'sage', '월간 누적', 1, goalMonths, 'month')
    ];

    var achievedCount = 0, next = null;
    for (i = 0; i < badges.length; i++) {
      if (badges[i].achieved) { achievedCount += 1; }
      else if (!next || badges[i].pct > next.pct) { next = badges[i]; }
    }
    return {
      badges: badges, achievedCount: achievedCount, totalCount: badges.length, next: next,
      total: { recordedDays: keys.length, totalMinutes: total, longestStreak: streak.longest, bestDayMinutes: best ? best.minutes : 0, goalMonths: goalMonths },
      month: month
    };
  }

  /* ---------- 기기 간 동기화(Supabase) 병합 ---------- */

  /** study-log.json 의 updatedAt(날짜)을 KST 자정의 UTC 밀리초로 */
  function baseUpdateMs(data) {
    var p = parseKey(data && data.updatedAt);
    return p ? Date.UTC(p.y, p.m - 1, p.d) - KST_OFFSET_MS : 0;
  }

  /** {minutes, at} 또는 숫자 → {minutes, at} (at: 그 값을 고친 시각, 모르면 0) */
  function normalizeEntryValue(v) {
    if (v == null) { return null; }
    if (typeof v === 'object') {
      var n = Number(v.minutes);
      if (!isFinite(n)) { return null; }
      var at = Number(v.at);
      return { minutes: Math.max(0, Math.round(n)), at: isFinite(at) && at > 0 ? at : 0 };
    }
    var num = Number(v);
    if (!isFinite(num)) { return null; }
    return { minutes: Math.max(0, Math.round(num)), at: 0 };
  }

  function has(obj, key) { return !!obj && Object.prototype.hasOwnProperty.call(obj, key); }

  /** 객체의 단순 값(문자열·숫자·불리언)만 얕게 복사한다 — 모르는 필드를 버리지 않기 위해. */
  function copyScalars(src) {
    var out = {};
    for (var k in src) {
      if (!has(src, k)) { continue; }
      var v = src[k];
      if (v == null || typeof v === 'object' || typeof v === 'function') { continue; }
      out[k] = v;
    }
    return out;
  }

  /**
   * 🤖 AI 분석 요청 신호 — { date: 'YYYY-MM-DD', requestedAt: ms, status: 'pending'|'done' }
   * 머꽁의 5분 감시가 이 값을 보고 그 날짜 브리핑을 다시 씁니다.
   * 서버에 다른 키(handledAt 등)가 붙어 있어도 버리지 않고 그대로 들고 다닌다.
   */
  function normalizeAnalysisRequest(v) {
    if (!v || typeof v !== 'object' || Object.prototype.toString.call(v) === '[object Array]') { return null; }
    var date = parseKey(v.date) ? v.date : null;
    if (!date) { return null; }
    var status = (typeof v.status === 'string' && v.status.trim()) ? v.status.trim().toLowerCase() : '';
    if (!status) { return null; }
    var out = copyScalars(v);
    var at = Math.round(Number(v.requestedAt));
    out.date = date;
    out.requestedAt = isFinite(at) && at > 0 ? at : 0;
    out.status = status.slice(0, 16);
    return out;
  }

  /** 요청이 아직 처리되지 않았는가 */
  function analysisRequestPending(v) {
    var ar = normalizeAnalysisRequest(v);
    return !!ar && ar.status === 'pending';
  }

  /**
   * 다른 기기·다른 도구가 적어 둔 appliedSessions 를 정리한다.
   * { '<session-id>': { day: 'YYYY-MM-DD', minutes: 17, at: ms } }
   * 공부시간 트래커 화면은 이 값을 쓰지 않지만, 저장할 때 지우지 않고 그대로 보존한다.
   */
  function normalizeAppliedSessions(src) {
    var out = {};
    if (!src || typeof src !== 'object' || Object.prototype.toString.call(src) === '[object Array]') { return out; }
    for (var k in src) {
      if (!has(src, k)) { continue; }
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(k))) { continue; }
      var v = src[k];
      if (!v || typeof v !== 'object') { continue; }
      var day = parseKey(v.day) ? v.day : null;
      var minutes = Math.round(Number(v.minutes));
      if (!day || !isFinite(minutes) || minutes < 0) { continue; }
      var item = copyScalars(v);
      var at = Math.round(Number(v.at));
      item.day = day;
      item.minutes = minutes;
      item.at = isFinite(at) && at > 0 ? at : 0;
      out[k] = item;
    }
    return out;
  }

  /** 세션 기록은 id 별로 합치고, 같은 id 는 더 나중(at) 것이 이긴다. */
  function mergeAppliedSessions(a, b) {
    var out = {};
    var maps = [a || {}, b || {}];
    for (var i = 0; i < maps.length; i++) {
      for (var k in maps[i]) {
        if (!has(maps[i], k)) { continue; }
        var cur = out[k], next = maps[i][k];
        if (!cur || (Number(next.at) || 0) >= (Number(cur.at) || 0)) { out[k] = next; }
      }
    }
    return out;
  }

  /**
   * 분석 요청 신호 두 개를 합친다.
   * - 요청 시각이 다르면 더 나중 요청이 이긴다.
   * - 같은 요청이면 pending 보다 처리된 상태(done 등)를 남긴다 — 감시가 끝낸 일을 되살리지 않는다.
   */
  function mergeAnalysisRequest(local, remote, serverHasRow) {
    var L = normalizeAnalysisRequest(local);
    var R = normalizeAnalysisRequest(remote);
    if (L && R) {
      if (L.requestedAt !== R.requestedAt) { return R.requestedAt > L.requestedAt ? R : L; }
      return (L.status === 'pending' && R.status !== 'pending') ? R : L;
    }
    if (R) { return R; }
    if (L && !serverHasRow) { return L; }
    return null;   // 서버 행은 있는데 신호가 없다 = 처리 완료 후 지워진 것 → 로컬 대기도 지운다
  }

  /** 서버 payload 를 안전한 형태로 정리한다. */
  function normalizeSyncPayload(payload) {
    var src = (payload && typeof payload === 'object') ? payload : {};
    var out = { entries: {}, monthlyGoals: {}, briefingsByDate: {}, autoEntries: {}, autoExcluded: {}, exam: normalizeExam(src.exam), analysisRequest: normalizeAnalysisRequest(src.analysisRequest), appliedSessions: normalizeAppliedSessions(src.appliedSessions), baseUpdatedAt: src.baseUpdatedAt || null, resetAt: Math.max(0, Number(src.resetAt) || 0) };
    var e = (src.entries && typeof src.entries === 'object') ? src.entries : {};
    for (var k in e) {
      if (!has(e, k) || !parseKey(k)) { continue; }
      var v = normalizeEntryValue(e[k]);
      if (v) { out.entries[k] = v; }
    }
    /* 🔵 사이트 자동 누적 — { '2026-12-07': { minutes: 29, at: ms } } (fx.js 타이머가 적는다) */
    var au = (src.autoEntries && typeof src.autoEntries === 'object') ? src.autoEntries : {};
    for (var ak in au) {
      if (!has(au, ak) || !parseKey(ak)) { continue; }
      var av = normalizeEntryValue(au[ak]);
      if (av) { out.autoEntries[ak] = av; }
    }
    /* 자동 누적 제외 표시 — { '2026-12-07': { at: ms } } (있으면 그날 자동분은 합산하지 않는다) */
    var ax = (src.autoExcluded && typeof src.autoExcluded === 'object') ? src.autoExcluded : {};
    for (var xk in ax) {
      if (!has(ax, xk) || !parseKey(xk)) { continue; }
      var xv = ax[xk];
      var xat = Math.round(Number(xv && typeof xv === 'object' ? xv.at : xv));
      var xoff = !!(xv && typeof xv === 'object' && xv.off);
      out.autoExcluded[xk] = { at: isFinite(xat) && xat > 0 ? xat : 0, off: xoff };
    }
    var g = (src.monthlyGoals && typeof src.monthlyGoals === 'object') ? src.monthlyGoals : {};
    for (var mk in g) {
      if (!has(g, mk) || !monthInfo(mk)) { continue; }
      var gv = normalizeEntryValue(g[mk]);
      if (gv) { out.monthlyGoals[mk] = gv; }
    }
    var b = (src.briefingsByDate && typeof src.briefingsByDate === 'object') ? src.briefingsByDate : {};
    for (var d in b) {
      if (has(b, d) && parseKey(d) && b[d]) { out.briefingsByDate[d] = b[d]; }
    }
    return out;
  }

  /**
   * 로컬 수정(entries·monthlyGoals)과 원격 payload 를 합친다.
   * 규칙
   *  - 같은 날짜는 더 나중에 고친 쪽(at이 큰 쪽)이 이긴다.
   *  - 단, study-log.json 공식 기록이 그 수정보다 새로우면(updatedAt >= at) 공식 값이 이긴다.
   *  - 공식 값과 같은 수정은 저장하지 않는다(no-op 정리).
   *  - briefingsByDate 는 공식 JSON 우선, 원격은 비어 있는 날짜만 채운다.
   */
  function mergeSyncState(base, local, remotePayload) {
    var L = normalizeSyncPayload(local);
    var R = normalizeSyncPayload(remotePayload);
    var serverHasRow = !!(remotePayload && typeof remotePayload === 'object' && Object.keys(remotePayload).length);
    var baseMs = baseUpdateMs(base);
    var out = { entries: {}, monthlyGoals: {}, briefingsByDate: {}, autoEntries: {}, autoExcluded: {}, exam: null, analysisRequest: null, appliedSessions: {}, baseUpdatedAt: (base && base.updatedAt) || null, resetAt: Math.max(L.resetAt, R.resetAt), dropped: [] };
    var k;

    var dateKeys = {}, hasDate = {};
    function noteDates(map) { for (var dk in map) { if (has(map, dk)) { hasDate[dk] = true; } } }
    noteDates(L.entries); noteDates(R.entries);
    for (var dk in hasDate) {
      if (!has(hasDate, dk)) { continue; }
      var a = L.entries[dk], b = R.entries[dk];
      var win = (!b) ? a : (!a ? b : (b.at >= a.at ? b : a));
      if (!win) { continue; }
      var official = has(daysMap(base), dk);
      if (out.resetAt && (!win.at || win.at <= out.resetAt)) { out.dropped.push(dk); continue; }
      if (official && baseMs && (!win.at || win.at <= baseMs)) { out.dropped.push(dk); continue; }
      if (official && win.minutes === minutesOn(base, dk)) { out.dropped.push(dk); continue; }
      out.entries[dk] = { minutes: win.minutes, at: win.at };
    }

    /* 🔵 자동 누적 — 같은 날은 at 이 큰 쪽이 이긴다(서버가 최신). 제외 표시도 같은 규칙. */
    var autoKeys = {};
    for (k in L.autoEntries) { if (has(L.autoEntries, k)) { autoKeys[k] = true; } }
    for (k in R.autoEntries) { if (has(R.autoEntries, k)) { autoKeys[k] = true; } }
    for (var auK in autoKeys) {
      if (!has(autoKeys, auK)) { continue; }
      var aa = L.autoEntries[auK], bb = R.autoEntries[auK];
      var aw = (!bb) ? aa : (!aa ? bb : (bb.at >= aa.at ? bb : aa));
      if (!aw) { continue; }
      if (aw.minutes > 0) { out.autoEntries[auK] = { minutes: aw.minutes, at: aw.at }; }
    }
    var exKeys = {};
    for (k in L.autoExcluded) { if (has(L.autoExcluded, k)) { exKeys[k] = true; } }
    for (k in R.autoExcluded) { if (has(R.autoExcluded, k)) { exKeys[k] = true; } }
    for (var exK in exKeys) {
      if (!has(exKeys, exK)) { continue; }
      var ea = L.autoExcluded[exK], eb = R.autoExcluded[exK];
      var ew2 = (!eb) ? ea : (!ea ? eb : (eb.at >= ea.at ? eb : ea));
      if (!ew2) { continue; }
      if (ew2.at > 0) { out.autoExcluded[exK] = { at: ew2.at, off: !!ew2.off }; }
    }

    var monthKeys = {};
    for (k in L.monthlyGoals) { if (has(L.monthlyGoals, k)) { monthKeys[k] = true; } }
    for (k in R.monthlyGoals) { if (has(R.monthlyGoals, k)) { monthKeys[k] = true; } }
    var baseGoals = (base && typeof base.monthlyGoals === 'object' && base.monthlyGoals) ? base.monthlyGoals : {};
    for (var mk in monthKeys) {
      if (!has(monthKeys, mk)) { continue; }
      var ga = L.monthlyGoals[mk], gb = R.monthlyGoals[mk];
      var gw = (!gb) ? ga : (!ga ? gb : (gb.at >= ga.at ? gb : ga));
      if (!gw || gw.minutes <= 0) { continue; }
      if (out.resetAt && (!gw.at || gw.at <= out.resetAt)) { continue; }
      if (has(baseGoals, mk) && baseMs && (!gw.at || gw.at <= baseMs)) { continue; }
      if (has(baseGoals, mk) && Math.round(Number(baseGoals[mk])) === gw.minutes) { continue; }
      out.monthlyGoals[mk] = { minutes: gw.minutes, at: gw.at };
    }

    var maps = [R.briefingsByDate, L.briefingsByDate, briefingsMap(base)];
    for (var i = 0; i < maps.length; i++) {
      for (var bd in maps[i]) {
        if (has(maps[i], bd) && parseKey(bd) && maps[i][bd]) { out.briefingsByDate[bd] = maps[i][bd]; }
      }
    }

    // 시험 D-Day: 같은 규칙(나중에 고친 쪽·전체 되돌리기·공식 JSON 우선)
    var baseExam = normalizeExam(base && base.exam);
    var exA = L.exam, exB = R.exam;
    var ew = (!exB) ? exA : (!exA ? exB : (exB.at >= exA.at ? exB : exA));
    if (ew) {
      var examDroppedByReset = out.resetAt && ew.at && ew.at <= out.resetAt;
      var officialExamNewer = baseExam && baseMs && ew.at && ew.at <= baseMs &&
        (baseExam.date !== ew.date || baseExam.label !== ew.label);
      var sameAsOfficial = baseExam && baseExam.date === ew.date && baseExam.label === ew.label;
      if (!examDroppedByReset && !officialExamNewer && !sameAsOfficial) {
        out.exam = { date: ew.date, label: ew.label, at: ew.at };
      }
    }

    // 🤖 분석 요청 신호 · 다른 도구의 적용 기록은 병합에서 버리지 않는다
    out.analysisRequest = mergeAnalysisRequest(L.analysisRequest, R.analysisRequest, serverHasRow);
    out.appliedSessions = mergeAppliedSessions(R.appliedSessions, L.appliedSessions);
    return out;
  }

  /** 병합 결과를 Supabase payload 로 만든다. */
  function buildSyncPayload(base, merged) {
    var m = merged || {};
    return {
      baseUpdatedAt: (base && base.updatedAt) || null,
      pushedAt: Date.now(),
      resetAt: Math.max(0, Number(m.resetAt) || 0),
      entries: m.entries || {},
      autoEntries: normalizeSyncPayload({ autoEntries: m.autoEntries }).autoEntries,
      autoExcluded: normalizeSyncPayload({ autoExcluded: m.autoExcluded }).autoExcluded,
      monthlyGoals: m.monthlyGoals || {},
      briefingsByDate: m.briefingsByDate || {},
      exam: m.exam || null,
      analysisRequest: normalizeAnalysisRequest(m.analysisRequest),
      appliedSessions: normalizeAppliedSessions(m.appliedSessions)
    };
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
      briefingsByDate: briefingsMap(base),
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
      briefing: (data && data.briefing) || null,
      briefingsByDate: briefingsMap(data)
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
    totalMinutes: totalMinutes,
    goalFor: goalFor,
    monthlyTotals: monthlyTotals,
    latestRecordedMonth: latestRecordedMonth,
    computeStreaksFromKeys: computeStreaksFromKeys,
    computeStreaks: computeStreaks,
    computeStats: computeStats,
    GOAL_STEP_MINUTES: GOAL_STEP_MINUTES,
    GOAL_GROWTH_RATE: GOAL_GROWTH_RATE,
    recentPace: recentPace,
    roundGoalStep: roundGoalStep,
    goalPlan: goalPlan,
    calendarWeeks: calendarWeeks,
    briefingsMap: briefingsMap,
    snapshotUntil: snapshotUntil,
    generatedBriefing: generatedBriefing,
    briefingFor: briefingFor,
    latestRecordedDate: latestRecordedDate,
    DEFAULT_EXAM_LABEL: DEFAULT_EXAM_LABEL,
    normalizeExam: normalizeExam,
    ddayText: ddayText,
    examInfo: examInfo,
    formatStopwatch: formatStopwatch,
    stopwatchMinutes: stopwatchMinutes,
    WEEKDAY_ORDER: WEEKDAY_ORDER,
    weekdayPattern: weekdayPattern,
    computeAchievements: computeAchievements,
    baseUpdateMs: baseUpdateMs,
    normalizeAnalysisRequest: normalizeAnalysisRequest,
    analysisRequestPending: analysisRequestPending,
    normalizeAppliedSessions: normalizeAppliedSessions,
    mergeAppliedSessions: mergeAppliedSessions,
    mergeAnalysisRequest: mergeAnalysisRequest,
    normalizeSyncPayload: normalizeSyncPayload,
    mergeSyncState: mergeSyncState,
    buildSyncPayload: buildSyncPayload,
    applyOverrides: applyOverrides,
    toExportObject: toExportObject
  };
});
