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
  function axisLabel(minutes) {
    var m = Math.round(minutes);
    if (m % 60 === 0) { return (m / 60) + 'h'; }
    return m + '분';
  }
  function niceMax(v, min) {
    var floor = min || 60;
    if (!isFinite(v) || v <= 0) { return floor; }
    var target = Math.max(v, floor);
    var step = target <= 120 ? 30 : (target <= 480 ? 60 : 120);
    return Math.ceil(target / step) * step;
  }

  /* ---------------- 1) 일별 막대그래프 ---------------- */

  function dailyBars(data, monthKey, opts) {
    opts = opts || {};
    var info = Core.monthInfo(monthKey);
    if (!info) { return emptyState('달 정보를 읽을 수 없습니다.'); }
    var width = Math.max(260, Math.round(opts.width || 660));
    var height = Math.max(170, Math.round(opts.height || 230));
    var pad = { l: 32, r: 12, t: 22, b: 26 };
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

    var yMax = niceMax(Math.max(maxV, 60), 60);
    var y = function (minutes) { return pad.t + plotH - (minutes / yMax) * plotH; };
    var slot = plotW / info.days;
    var barW = Math.max(3, Math.min(26, slot * 0.62));
    var best = -1, i;
    for (i = 0; i < values.length; i++) { if (values[i].minutes === maxV) { best = i; break; } }

    var out = [];
    out.push('<svg class="chart chart--bars" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height +
      '" role="img" aria-label="' + esc(Core.formatMonthLabel(monthKey) + ' 일별 공부시간 막대그래프') + '">');

    var ticks = [0, 0.5, 1];
    for (i = 0; i < ticks.length; i++) {
      var gv = yMax * ticks[i];
      out.push('<line class="grid-line" x1="' + num(pad.l) + '" y1="' + num(y(gv)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(gv)) + '"/>');
      out.push('<text class="axis-label" x="' + num(pad.l - 6) + '" y="' + num(y(gv) + 3.5) + '" text-anchor="end">' + esc(axisLabel(gv)) + '</text>');
    }
    out.push('<line class="axis-line" x1="' + num(pad.l) + '" y1="' + num(y(0)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(0)) + '"/>');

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
      out.push('<rect class="bar' + (isBest ? ' bar--best' : '') + '" x="' + num(cx - barW / 2) + '" y="' + num(top) + '" width="' + num(barW) + '" height="' + num(h) +
        '" rx="' + num(Math.min(4, barW / 2)) + '">' +
        '<title>' + esc(Core.formatDateLabel(v.key) + ' · ' + Core.formatDuration(v.minutes)) + '</title></rect>');
      if (isBest) {
        var lx = Math.min(Math.max(cx, pad.l + 22), pad.l + plotW - 22);
        out.push('<text class="bar-value" x="' + num(lx) + '" y="' + num(Math.max(pad.t - 4, top - 6)) + '" text-anchor="middle">' +
          esc(Core.formatDuration(v.minutes)) + '</text>');
      }
    }

    var todayKey = opts.todayKey || null;
    if (todayKey && Core.monthKeyOf(todayKey) === monthKey) {
      var td = Core.parseKey(todayKey).d;
      var tx = pad.l + slot * (td - 0.5);
      out.push('<line class="today-line" x1="' + num(tx) + '" y1="' + num(pad.t - 6) + '" x2="' + num(tx) + '" y2="' + num(y(0)) + '"/>');
      out.push('<text class="today-label" x="' + num(tx) + '" y="' + num(pad.t - 9) + '" text-anchor="middle">오늘</text>');
    }

    var labelDays = [1, 5, 10, 15, 20, 25, info.days];
    for (i = 0; i < labelDays.length; i++) {
      var ld = labelDays[i];
      if (ld < 1 || ld > info.days) { continue; }
      if (labelDays.indexOf(ld) !== i) { continue; }
      out.push('<text class="axis-label" x="' + num(pad.l + slot * (ld - 0.5)) + '" y="' + num(pad.t + plotH + 16) + '" text-anchor="middle">' + ld + '</text>');
    }
    out.push('</svg>');
    return out.join('');
  }

  /* ---------------- 2) 누적 꺾은선그래프 ---------------- */

  function cumulativeLine(data, monthKey, opts) {
    opts = opts || {};
    var info = Core.monthInfo(monthKey);
    if (!info) { return emptyState('달 정보를 읽을 수 없습니다.'); }
    var width = Math.max(260, Math.round(opts.width || 660));
    var height = Math.max(160, Math.round(opts.height || 210));
    var pad = { l: 42, r: 14, t: 20, b: 26 };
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
    var yMax = niceMax(Math.max(cumulative, goal), 60);
    var x = function (day) { return pad.l + (day - 1) / Math.max(1, info.days - 1) * plotW; };
    var y = function (minutes) { return pad.t + plotH - (minutes / yMax) * plotH; };

    var out = [];
    out.push('<svg class="chart chart--line" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height +
      '" role="img" aria-label="' + esc(Core.formatMonthLabel(monthKey) + ' 누적 공부시간 꺾은선그래프') + '">');
    var ticks = [0, 0.5, 1];
    for (var t = 0; t < ticks.length; t++) {
      var gv = yMax * ticks[t];
      out.push('<line class="grid-line" x1="' + num(pad.l) + '" y1="' + num(y(gv)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(gv)) + '"/>');
      out.push('<text class="axis-label" x="' + num(pad.l - 6) + '" y="' + num(y(gv) + 3.5) + '" text-anchor="end">' + esc(axisLabel(gv)) + '</text>');
    }

    var lineD = [], areaD = [];
    for (var i = 0; i < points.length; i++) {
      lineD.push((i === 0 ? 'M' : 'L') + num(x(points[i].day)) + ' ' + num(y(points[i].cumulative)));
      areaD.push((i === 0 ? 'M' : 'L') + num(x(points[i].day)) + ' ' + num(y(points[i].cumulative)));
    }
    areaD.push('L' + num(x(points[points.length - 1].day)) + ' ' + num(y(0)));
    areaD.push('L' + num(x(points[0].day)) + ' ' + num(y(0)) + 'Z');
    out.push('<path class="area" d="' + areaD.join(' ') + '"/>');
    out.push('<path class="line" d="' + lineD.join(' ') + '"/>');

    for (i = 0; i < points.length; i++) {
      out.push('<circle class="line-dot" cx="' + num(x(points[i].day)) + '" cy="' + num(y(points[i].cumulative)) + '" r="2.6">' +
        '<title>' + esc(Core.formatDateLabel(points[i].key) + ' 누적 ' + Core.formatDuration(points[i].cumulative)) + '</title></circle>');
    }
    if (goal > 0) {
      out.push('<line class="goal-line" x1="' + num(pad.l) + '" y1="' + num(y(goal)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(goal)) + '"/>');
      out.push('<text class="goal-label" x="' + num(pad.l + plotW) + '" y="' + num(Math.max(9, y(goal) - 5)) + '" text-anchor="end">목표 ' + esc(Core.formatDuration(goal)) + '</text>');
    }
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
    var pad = { l: 42, r: 14, t: 24, b: 30 };
    var plotW = width - pad.l - pad.r;
    var plotH = height - pad.t - pad.b;
    var maxV = 0, i;
    for (i = 0; i < months.length; i++) { maxV = Math.max(maxV, months[i].totalMinutes, months[i].goalMinutes); }
    var yMax = niceMax(maxV, 60);
    var y = function (minutes) { return pad.t + plotH - (minutes / yMax) * plotH; };
    var slot = plotW / months.length;
    var barW = Math.max(14, Math.min(60, slot * 0.5));

    var out = [];
    out.push('<svg class="chart chart--months" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height +
      '" role="img" aria-label="월별 총 공부시간 비교 막대그래프">');
    var ticks = [0, 0.5, 1];
    for (i = 0; i < ticks.length; i++) {
      var gv = yMax * ticks[i];
      out.push('<line class="grid-line" x1="' + num(pad.l) + '" y1="' + num(y(gv)) + '" x2="' + num(pad.l + plotW) + '" y2="' + num(y(gv)) + '"/>');
      out.push('<text class="axis-label" x="' + num(pad.l - 6) + '" y="' + num(y(gv) + 3.5) + '" text-anchor="end">' + esc(axisLabel(gv)) + '</text>');
    }
    for (i = 0; i < months.length; i++) {
      var mm = months[i];
      var cx = pad.l + slot * (i + 0.5);
      var top = y(mm.totalMinutes);
      var h = Math.max(3, y(0) - top);
      out.push('<rect class="bar' + (mm.totalMinutes >= mm.goalMinutes ? ' bar--goal-met' : '') + '" x="' + num(cx - barW / 2) + '" y="' + num(top) +
        '" width="' + num(barW) + '" height="' + num(h) + '" rx="5">' +
        '<title>' + esc(mm.label + ' · ' + Core.formatDuration(mm.totalMinutes) + ' / 목표 ' + Core.formatDuration(mm.goalMinutes)) + '</title></rect>');
      out.push('<line class="goal-tick" x1="' + num(cx - barW / 2 - 4) + '" y1="' + num(y(mm.goalMinutes)) + '" x2="' + num(cx + barW / 2 + 4) + '" y2="' + num(y(mm.goalMinutes)) + '"/>');
      out.push('<text class="bar-value" x="' + num(cx) + '" y="' + num(Math.max(pad.t - 6, top - 7)) + '" text-anchor="middle">' + esc(Core.formatDuration(mm.totalMinutes)) + '</text>');
      out.push('<text class="axis-label" x="' + num(cx) + '" y="' + num(pad.t + plotH + 18) + '" text-anchor="middle">' + esc(mm.monthKey.slice(2, 4) + '.' + mm.monthKey.slice(5, 7)) + '</text>');
    }
    out.push('</svg>');
    return out.join('');
  }

  return {
    dailyBars: dailyBars,
    cumulativeLine: cumulativeLine,
    monthlyBars: monthlyBars,
    emptyState: emptyState,
    niceMax: niceMax
  };
});
