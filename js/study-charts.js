/*!
 * study-charts.js — 경량 SVG 차트(외부 라이브러리 없음)
 * StudyCore 에 의존합니다. 브라우저는 window.StudyCharts, Node/QuickJS 는 module.exports.
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  else { root.StudyCharts = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var Core = root.StudyCore;
  if (!Core && typeof require === 'function') {
    try { Core = require('./study-core.js'); } catch (e) { Core = null; }
  }
  if (!Core) { throw new Error('StudyCharts: StudyCore 를 먼저 불러와야 합니다.'); }

  function num(v) { var n = Number(v); return isFinite(n) ? Math.round(n * 100) / 100 : 0; }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function emptyState(text) {
    return '<div class="chart-empty">' +
      '<svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">' +
      '<path d="M14 34V22M24 34V14M34 34V27"/></svg>' +
      '<p>' + esc(text) + '</p></div>';
  }

  /** 눈금은 항상 '시간' 단위로 읽히게 (30분 → 0.5h, 90분 → 1.5h) */
  function axisLabel(minutes) {
    var h = Math.round((Number(minutes) || 0) / 6) / 10; // 분 → 시간(소수 1자리)
    if (Math.abs(h - Math.round(h)) < 0.001) { return Math.round(h) + 'h'; }
    return h.toFixed(1) + 'h';
  }

  var STEPS = [30, 60, 120, 180, 240, 300, 360, 480, 600, 720, 900, 1080, 1440, 1800, 2160, 2880];

  /**
   * 축 범위와 눈금을 고른다. 눈금 간격은 시간 단위로 떨어지는 값만 쓴다.
   * 반환: { max, step, ticks: [0, step, 2*step, ...] }
   */
  function niceAxis(value, floor, maxDiv) {
    var target = Math.max(Number(value) || 0, Number(floor) || 60);
    var div = Math.max(2, Math.round(maxDiv || 5));
    var step = STEPS[0], i, n;
    for (i = 0; i < STEPS.length; i++) {
      n = Math.ceil(target / STEPS[i]);
      if (n >= 2 && n <= div) { step = STEPS[i]; break; }
      step = STEPS[i];
    }
    n = Math.max(2, Math.ceil(target / step));
    var ticks = [];
    for (i = 0; i <= n; i++) { ticks.push(i * step); }
    return { max: step * n, step: step, ticks: ticks };
  }

  /** 예전 이름 유지: 축 최댓값만 필요할 때 */
  function niceMax(v, min) { return niceAxis(v, min, 5).max; }

  /** 글자 폭을 대략 계산해 라벨 배경 상자를 그린다 */
  function labelChip(x, y, text, opts) {
    opts = opts || {};
    var anchor = opts.anchor || 'start';
    var fontSize = opts.fontSize || 10;
    var padX = 5, h = fontSize + 6;
    var w = Math.round(text.length * fontSize * 0.92) + padX * 2;
    var left = anchor === 'end' ? x - w : x;
    return '<rect class="label-chip" x="' + num(left) + '" y="' + num(y - h + 3) + '" width="' + num(w) + '" height="' + num(h) +
      '" rx="' + num(h / 2) + '"/>' +
      '<text class="' + (opts.cls || 'axis-label') + '" x="' + num(left + padX) + '" y="' + num(y) + '">' + esc(text) + '</text>';
  }

  /* ---------------- 1) 일별 막대그래프 ---------------- */

  function dailyBars(data, monthKey, opts) {
    opts = opts || {};
    var info = Core.monthInfo(monthKey);
    if (!info) { return emptyState('달 정보를 읽을 수 없습니다.'); }
    var width = Math.max(260, Math.round(opts.width || 660));
    var height = Math.max(170, Math.round(opts.height || 230));
    var pad = { l: 34, r: 12, t: 30, b: 26 };
    var plotW = width - pad.l - pad.r;
    var plotH = height - pad.t - pad.b;
    var values = [], maxV = 0, total = 0, count = 0;
    for (var d = 1; d <= info.days; d++) {
      var key = Core.keyOf(info.y, info.m, d);
      var m = Core.minutesOn(data, key);
      values.push({ key: key, day: d, minutes: m, hasRecord: m > 0 });
      if (m > 0) { maxV = Math.max(maxV, m); total += m; count++; }
    }
    if (count === 0) { return emptyState(Core.formatMonthLabel(monthKey) + '에는 기록이 없습니다.'); }

    var axis = niceAxis(Math.max(maxV, 120), 120, height >= 205 ? 5 : 4);
    var yMax = axis.max;
    var y = function (minutes) { return pad.t + plotH - (minutes / yMax) * plotH; };
    var slot = plotW / info.days;
    var barW = Math.max(3, Math.min(26, slot * 0.62));
    var best = -1, i;
    for (i = 0; i < values.length; i++) { if (values[i].minutes === maxV) { best = i; break; } }

    var out = [];
    out.push('<svg class="chart chart--bars" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height +
      '" role="img" aria-label="' + esc(Core.formatMonthLabel(monthKey) + ' 일별 공부시간 막대그래프') + '">');

    for (i = 0; i < axis.ticks.length; i++) {
      var gv = axis.ticks[i];
      out.push('<line class="grid-line" x1="' + num(pad.l) + '" y1="' + num(y(gv)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(gv)) + '"/>');
      out.push('<text class="axis-label" x="' + num(pad.l - 6) + '" y="' + num(y(gv) + 3.5) + '" text-anchor="end">' + esc(axisLabel(gv)) + '</text>');
    }
    out.push('<line class="axis-line" x1="' + num(pad.l) + '" y1="' + num(y(0)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(0)) + '"/>');

    // 기록일 평균선 — 막대 높이를 한눈에 비교할 기준
    var avgMinutes = count > 0 ? total / count : 0;
    if (avgMinutes > 0 && avgMinutes <= yMax) {
      out.push('<line class="avg-line" x1="' + num(pad.l) + '" y1="' + num(y(avgMinutes)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(avgMinutes)) + '"/>');
    }

    for (i = 0; i < values.length; i++) {
      var v = values[i];
      var cx = pad.l + slot * (i + 0.5);
      if (!v.hasRecord) {
        out.push('<circle class="empty-dot" cx="' + num(cx) + '" cy="' + num(y(0) - 2.5) + '" r="1.9">' +
          '<title>' + esc(Core.formatDateLabel(v.key) + ' · 기록 없음') + '</title></circle>');
        continue;
      }
      var top = y(v.minutes);
      var h = Math.max(2, y(0) - top);
      var isBest = i === best;
      var wd = Core.weekdayIndex(v.key);
      var barCls = 'bar' + (isBest ? ' bar--best' : (wd === 0 ? ' bar--sun' : (wd === 6 ? ' bar--sat' : '')));
      out.push('<rect class="' + barCls + '" x="' + num(cx - barW / 2) + '" y="' + num(top) + '" width="' + num(barW) + '" height="' + num(h) +
        '" rx="' + num(Math.min(4, barW / 2)) + '">' +
        '<title>' + esc(Core.formatDateLabel(v.key) + ' · ' + Core.formatDuration(v.minutes)) + '</title></rect>');
      if (isBest) {
        var lx = Math.min(Math.max(cx, pad.l + 24), pad.l + plotW - 24);
        out.push('<text class="bar-value" x="' + num(lx) + '" y="' + num(Math.max(pad.t - 9, top - 8)) + '" text-anchor="middle">' +
          esc(Core.formatDuration(v.minutes)) + '</text>');
      }
    }

    // 평균 라벨은 차트 아래 범례로 (막대를 가리지 않게)
    var legend = '';
    if (avgMinutes > 0) {
      legend = '<div class="chart-legend">' +
        '<span class="chart-legend__item"><i class="chart-legend__dash"></i>기록일 평균 ' + esc(Core.formatDuration(Math.round(avgMinutes))) + '</span>' +
        '<span class="chart-legend__item"><i class="chart-legend__dot"></i>기록 없는 날</span>' +
        '<span class="chart-legend__item"><i class="chart-legend__bar"></i>이 달 최고</span></div>';
    }

    var todayKey = opts.todayKey || null;
    if (todayKey && Core.monthKeyOf(todayKey) === monthKey) {
      var td = Core.parseKey(todayKey).d;
      var tx = pad.l + slot * (td - 0.5);
      out.push('<line class="today-line" x1="' + num(tx) + '" y1="' + num(pad.t - 8) + '" x2="' + num(tx) + '" y2="' + num(y(0)) + '"/>');
      out.push('<text class="today-label" x="' + num(tx) + '" y="' + num(pad.t - 11) + '" text-anchor="middle">오늘</text>');
    }

    var labelDays = [1, 5, 10, 15, 20, 25, info.days];
    for (i = 0; i < labelDays.length; i++) {
      var ld = labelDays[i];
      if (ld < 1 || ld > info.days) { continue; }
      if (labelDays.indexOf(ld) !== i) { continue; }
      out.push('<text class="axis-label" x="' + num(pad.l + slot * (ld - 0.5)) + '" y="' + num(pad.t + plotH + 16) + '" text-anchor="middle">' + ld + '</text>');
    }
    out.push('</svg>');
    return out.join('') + legend;
  }

  /* ---------------- 2) 누적 꺾은선그래프 ---------------- */

  function cumulativeLine(data, monthKey, opts) {
    opts = opts || {};
    var info = Core.monthInfo(monthKey);
    if (!info) { return emptyState('달 정보를 읽을 수 없습니다.'); }
    var width = Math.max(260, Math.round(opts.width || 660));
    var height = Math.max(160, Math.round(opts.height || 210));
    var pad = { l: 44, r: 18, t: 26, b: 26 };
    var plotW = width - pad.l - pad.r;
    var plotH = height - pad.t - pad.b;
    var points = [], cumulative = 0;
    for (var d = 1; d <= info.days; d++) {
      var key = Core.keyOf(info.y, info.m, d);
      var m = Core.minutesOn(data, key);
      if (m > 0) {
        cumulative += m;
        points.push({ key: key, day: d, minutes: m, cumulative: cumulative });
      }
    }
    if (!points.length) { return emptyState(Core.formatMonthLabel(monthKey) + '에는 기록이 없습니다.'); }

    var goal = Core.goalFor(data, monthKey);
    var axis = niceAxis(Math.max(cumulative, goal), 120, height >= 195 ? 5 : 4);
    var yMax = axis.max;
    var x = function (day) { return pad.l + (day - 1) / Math.max(1, info.days - 1) * plotW; };
    var y = function (minutes) { return pad.t + plotH - (minutes / yMax) * plotH; };

    var out = [];
    out.push('<svg class="chart chart--line" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height +
      '" role="img" aria-label="' + esc(Core.formatMonthLabel(monthKey) + ' 누적 공부시간 꺾은선그래프') + '">');
    out.push('<defs><linearGradient id="stCumArea" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#6BA3C9" stop-opacity="0.34"/>' +
      '<stop offset="100%" stop-color="#9B87C7" stop-opacity="0.03"/></linearGradient></defs>');

    for (var t = 0; t < axis.ticks.length; t++) {
      var gv = axis.ticks[t];
      out.push('<line class="grid-line" x1="' + num(pad.l) + '" y1="' + num(y(gv)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(gv)) + '"/>');
      out.push('<text class="axis-label" x="' + num(pad.l - 8) + '" y="' + num(y(gv) + 3.5) + '" text-anchor="end">' + esc(axisLabel(gv)) + '</text>');
    }

    var lineD = [], areaD = [];
    for (var i = 0; i < points.length; i++) {
      lineD.push((i === 0 ? 'M' : 'L') + num(x(points[i].day)) + ' ' + num(y(points[i].cumulative)));
      areaD.push((i === 0 ? 'M' : 'L') + num(x(points[i].day)) + ' ' + num(y(points[i].cumulative)));
    }
    areaD.push('L' + num(x(points[points.length - 1].day)) + ' ' + num(y(0)));
    areaD.push('L' + num(x(points[0].day)) + ' ' + num(y(0)) + 'Z');
    out.push('<path class="area" style="fill:url(#stCumArea)" d="' + areaD.join(' ') + '"/>');
    out.push('<path class="line" d="' + lineD.join(' ') + '"/>');

    for (i = 0; i < points.length; i++) {
      out.push('<circle class="line-dot" cx="' + num(x(points[i].day)) + '" cy="' + num(y(points[i].cumulative)) + '" r="2.6">' +
        '<title>' + esc(Core.formatDateLabel(points[i].key) + ' 누적 ' + Core.formatDuration(points[i].cumulative)) + '</title></circle>');
    }

    if (goal > 0) {
      out.push('<line class="goal-line" x1="' + num(pad.l) + '" y1="' + num(y(goal)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(goal)) + '"/>');
      out.push(labelChip(pad.l + 4, y(goal) - 6, '목표 ' + Core.formatDuration(goal), { cls: 'goal-label' }));
    }

    // 마지막 지점 강조 + 값 라벨
    var lastP = points[points.length - 1];
    var lastX = x(lastP.day), lastY = y(lastP.cumulative);
    out.push('<circle class="line-dot-ring" cx="' + num(lastX) + '" cy="' + num(lastY) + '" r="6.5"/>');
    var lastLabel = Core.formatDuration(lastP.cumulative);
    var anchorEnd = lastX > pad.l + plotW - 60;
    out.push(labelChip(anchorEnd ? lastX - 8 : lastX + 8, Math.max(pad.t - 4, lastY - 11), lastLabel,
      { anchor: anchorEnd ? 'end' : 'start', cls: 'bar-value' }));

    var labelDays = [1, 5, 10, 15, 20, 25, info.days];
    for (i = 0; i < labelDays.length; i++) {
      var ld = labelDays[i];
      if (ld < 1 || ld > info.days || labelDays.indexOf(ld) !== i) { continue; }
      out.push('<text class="axis-label" x="' + num(x(ld)) + '" y="' + num(pad.t + plotH + 16) + '" text-anchor="middle">' + ld + '</text>');
    }
    out.push('</svg>');
    return out.join('');
  }

  /* ---------------- 3) 월별 총 공부시간 비교 ---------------- */

  function monthlyBars(data, opts) {
    opts = opts || {};
    var months = Core.monthlyTotals(data);
    if (!months.length) { return emptyState('아직 기록된 달이 없습니다.'); }
    var width = Math.max(240, Math.round(opts.width || 660));
    var height = Math.max(160, Math.round(opts.height || 210));
    var pad = { l: 44, r: 14, t: 28, b: 32 };
    var plotW = width - pad.l - pad.r;
    var plotH = height - pad.t - pad.b;
    var maxV = 0, i;
    for (i = 0; i < months.length; i++) { maxV = Math.max(maxV, months[i].totalMinutes, months[i].goalMinutes); }
    var axis = niceAxis(Math.max(maxV, 120), 120, height >= 195 ? 5 : 4);
    var yMax = axis.max;
    var y = function (minutes) { return pad.t + plotH - (minutes / yMax) * plotH; };
    var slot = plotW / months.length;
    var barW = Math.max(14, Math.min(48, slot * 0.5));

    var out = [];
    out.push('<svg class="chart chart--months" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height +
      '" role="img" aria-label="월별 총 공부시간 비교 막대그래프">');
    for (i = 0; i < axis.ticks.length; i++) {
      var gv = axis.ticks[i];
      out.push('<line class="grid-line" x1="' + num(pad.l) + '" y1="' + num(y(gv)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(gv)) + '"/>');
      out.push('<text class="axis-label" x="' + num(pad.l - 8) + '" y="' + num(y(gv) + 3.5) + '" text-anchor="end">' + esc(axisLabel(gv)) + '</text>');
    }
    for (i = 0; i < months.length; i++) {
      var mm = months[i];
      var cx = pad.l + slot * (i + 0.5);
      var top = y(mm.totalMinutes);
      var h = Math.max(3, y(0) - top);
      out.push('<rect class="bar' + (mm.totalMinutes >= mm.goalMinutes ? ' bar--goal-met' : '') + '" x="' + num(cx - barW / 2) + '" y="' + num(top) +
        '" width="' + num(barW) + '" height="' + num(h) + '" rx="6">' +
        '<title>' + esc(mm.label + ' · ' + Core.formatDuration(mm.totalMinutes) + ' / 목표 ' + Core.formatDuration(mm.goalMinutes)) + '</title></rect>');
      out.push('<line class="goal-tick" x1="' + num(cx - barW / 2 - 5) + '" y1="' + num(y(mm.goalMinutes)) + '" x2="' + num(cx + barW / 2 + 5) + '" y2="' + num(y(mm.goalMinutes)) + '"/>');
      out.push('<text class="bar-value" x="' + num(cx) + '" y="' + num(Math.max(pad.t - 8, top - 8)) + '" text-anchor="middle">' + esc(Core.formatDuration(mm.totalMinutes)) + '</text>');
      out.push('<text class="axis-label" x="' + num(cx) + '" y="' + num(pad.t + plotH + 18) + '" text-anchor="middle">' + esc(mm.monthKey.slice(2, 4) + '.' + mm.monthKey.slice(5, 7)) + '</text>');
    }
    out.push('</svg>');
    return out.join('');
  }

  /* ---------------- 4) 요일별 평균 (미니 컬러 막대) ---------------- */

  var WEEKDAY_CLASS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

  function weekdayBars(data, opts) {
    opts = opts || {};
    var pattern = Core.weekdayPattern(data);
    if (!pattern.recordedDays) { return emptyState('기록이 쌓이면 요일별 패턴이 보입니다.'); }
    var width = Math.max(260, Math.round(opts.width || 660));
    var height = Math.max(150, Math.round(opts.height || 185));
    var pad = { l: 34, r: 12, t: 34, b: 26 };
    var plotW = width - pad.l - pad.r;
    var plotH = height - pad.t - pad.b;
    var values = pattern.days, maxAvg = 0, i;
    for (i = 0; i < values.length; i++) { maxAvg = Math.max(maxAvg, values[i].avgMinutes); }
    var axis = niceAxis(Math.max(maxAvg, 60), 60, height >= 175 ? 4 : 3);
    var yMax = axis.max;
    var y = function (minutes) { return pad.t + plotH - (minutes / yMax) * plotH; };
    var slot = plotW / values.length;
    var barW = Math.max(14, Math.min(40, slot * 0.56));

    var out = [];
    out.push('<svg class="chart chart--weekday" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height +
      '" role="img" aria-label="요일별 평균 공부시간 막대그래프">');
    for (i = 0; i < axis.ticks.length; i++) {
      var gv = axis.ticks[i];
      out.push('<line class="grid-line" x1="' + num(pad.l) + '" y1="' + num(y(gv)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(gv)) + '"/>');
      out.push('<text class="axis-label" x="' + num(pad.l - 6) + '" y="' + num(y(gv) + 3.5) + '" text-anchor="end">' + esc(axisLabel(gv)) + '</text>');
    }
    out.push('<line class="axis-line" x1="' + num(pad.l) + '" y1="' + num(y(0)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(0)) + '"/>');

    var avgAll = pattern.recordedDays ? pattern.totalMinutes / pattern.recordedDays : 0;
    if (avgAll > 0 && avgAll <= yMax) {
      out.push('<line class="avg-line" x1="' + num(pad.l) + '" y1="' + num(y(avgAll)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(avgAll)) + '"/>');
    }

    var compact = slot < 40;
    for (i = 0; i < values.length; i++) {
      var v = values[i];
      var cx = pad.l + slot * (i + 0.5);
      var wd = WEEKDAY_CLASS[v.weekday];
      if (v.days > 0) {
        var top = y(v.avgMinutes);
        var h = Math.max(3, y(0) - top);
        out.push('<rect class="wb wb--' + wd + '" x="' + num(cx - barW / 2) + '" y="' + num(top) + '" width="' + num(barW) + '" height="' + num(h) +
          '" rx="' + num(Math.min(7, barW / 2.4)) + '">' +
          '<title>' + esc(v.name + '요일 · 평균 ' + Core.formatDuration(Math.round(v.avgMinutes)) + ' · ' + v.days + '일 기록') + '</title></rect>');
        if (!compact) {
          out.push('<text class="bar-value" x="' + num(cx) + '" y="' + num(Math.max(pad.t - 8, top - 7)) + '" text-anchor="middle">' +
            esc(Core.formatDuration(Math.round(v.avgMinutes))) + '</text>');
        }
      } else {
        out.push('<circle class="empty-dot" cx="' + num(cx) + '" cy="' + num(y(0) - 2.5) + '" r="1.9">' +
          '<title>' + esc(v.name + '요일 · 기록 없음') + '</title></circle>');
      }
      out.push('<text class="axis-label wd-label wd-label--' + wd + '" x="' + num(cx) + '" y="' + num(pad.t + plotH + 16) + '" text-anchor="middle">' + esc(v.name) + '</text>');
    }
    out.push('</svg>');

    var legend = '<div class="chart-legend">' +
      '<span class="chart-legend__item"><i class="chart-legend__dash chart-legend__dash--avg"></i>기록일 전체 평균 ' +
      esc(Core.formatDuration(Math.round(avgAll))) + '</span>' +
      (pattern.best ? '<span class="chart-legend__item">가장 많이 앉는 날 <strong>' + esc(pattern.best.name + '요일') + '</strong></span>' : '') +
      '</div>';
    return out.join('') + legend;
  }

  return {
    dailyBars: dailyBars,
    cumulativeLine: cumulativeLine,
    monthlyBars: monthlyBars,
    weekdayBars: weekdayBars,
    emptyState: emptyState,
    niceAxis: niceAxis,
    niceMax: niceMax,
    axisLabel: axisLabel
  };
});
