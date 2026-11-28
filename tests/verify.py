#!/usr/bin/env python3
"""공부시간 트래커 검증 스크립트.

사이트가 실제로 쓰는 JS(js/study-core.js, js/study-charts.js, js/study-app.js)를
QuickJS 엔진으로 실행해서 통계·달력·차트·렌더링을 검사합니다.
    python3 tests/verify.py
"""
import copy
import json
import pathlib
import re
import sys

import quickjs
import html5lib
import tinycss2

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "data" / "study-log.json"
EMBED_PATH = ROOT / "data" / "study-log.embed.js"
CORE_PATH = ROOT / "js" / "study-core.js"
CHARTS_PATH = ROOT / "js" / "study-charts.js"
APP_PATH = ROOT / "js" / "study-app.js"
HTML_PATH = ROOT / "index.html"

TODAY = "2026-11-28"
MONTH = "2026-11"

failures = []
checks = 0


def check(name, cond, detail=""):
    global checks
    checks += 1
    if cond:
        print(f"  PASS  {name}")
    else:
        print(f"  FAIL  {name}" + (f"  -> {detail}" if detail else ""))
        failures.append(name)


def section(title):
    print(f"\n[{title}]")


def js(src):
    return ctx.eval(src)


ctx = quickjs.Context()
for path in (CORE_PATH, CHARTS_PATH):
    ctx.eval(path.read_text(encoding="utf-8"))


def js_json(expr):
    raw = ctx.eval(f"JSON.stringify({expr})")
    return json.loads(raw)


DATA = json.loads(DATA_PATH.read_text(encoding="utf-8"))
ctx.eval("var LOG = " + json.dumps(DATA, ensure_ascii=False) + ";")
ctx.eval("var TODAY = " + json.dumps(TODAY) + ";")

# ---------------------------------------------------------------- 1. JSON
section("1. study-log.json 구조")
days = DATA["days"]
check("JSON 파싱 성공", isinstance(days, dict), type(days))
check("기록일 21일", len(days) == 21, f"{len(days)}일")
check("모든 날짜가 2026-11", all(k.startswith("2026-11-") for k in days), sorted(days)[:3])
check("모든 기록이 1분 이상 정수", all(isinstance(v.get("minutes"), int) and v["minutes"] > 0 for v in days.values()))
py_total = sum(v["minutes"] for v in days.values())
check("파이썬 합계 3004분", py_total == 3004, py_total)
check("monthlyGoals 2026-11 = 3000", DATA["monthlyGoals"].get("2026-11") == 3000, DATA["monthlyGoals"])
check("briefing 문단 5개 이상", isinstance(DATA["briefing"].get("paragraphs"), list) and len(DATA["briefing"]["paragraphs"]) >= 5)

# ---------------------------------------------------------------- 2. 핵심 6수치
section("2. 검증용 통계 6수치 (프로그램 계산)")
stats = js_json(f"StudyCore.computeStats(LOG, {json.dumps(MONTH)}, {json.dumps(TODAY)})")
total = stats["totalMinutes"]
check("누적 공부시간 3004분", total == 3004, total)
check("누적 표시 '50시간 4분'", js(f"StudyCore.formatDuration({total})") == "50시간 4분",
      js(f"StudyCore.formatDuration({total})"))
check("기록일수 21일", stats["recordedDays"] == 21, stats["recordedDays"])
avg_text = js(f"StudyCore.formatSeconds({stats['avgSeconds']})")
check("기록일 평균 '2시간 23분 3초'", avg_text == "2시간 23분 3초", avg_text)
check("평균 초값 8583초 (143.0476분 반올림)", stats["avgSeconds"] == 8583, stats["avgSeconds"])
best = stats["bestDay"] or {}
check("최고 공부일 11월 16일", best.get("key") == "2026-11-16", best.get("key"))
check("최고 공부일 360분(6시간)", best.get("minutes") == 360 and js(f"StudyCore.formatDuration({best.get('minutes')})") == "6시간", best)
check("현재 연속 10일", stats["streak"]["current"] == 10, stats["streak"]["current"])
check("현재 연속 구간 11/18~11/27", stats["streak"]["currentStart"] == "2026-11-18" and stats["streak"]["currentEnd"] == "2026-11-27",
      (stats["streak"]["currentStart"], stats["streak"]["currentEnd"]))
check("최장 연속 10일", stats["streak"]["longest"] == 10, stats["streak"]["longest"])

# ---------------------------------------------------------------- 3. 나머지 지표
section("3. 목표·남은 목표 지표")
check("목표 3000분(50시간)", stats["goalMinutes"] == 3000, stats["goalMinutes"])
check("달성률 100.1%", stats["achievedPct"] == 100.1, stats["achievedPct"])
check("남은 목표 0분", stats["remainingMinutes"] == 0, stats["remainingMinutes"])
check("초과 4분", stats["overMinutes"] == 4, stats["overMinutes"])
check("11/28 기준 남은 날 3일(28~30)", stats["daysLeft"] == 3, stats["daysLeft"])
check("빈 날 9일(11/1,4,5,7,10,17,28,29,30)", len(stats["emptyDays"]) == 9, stats["emptyDays"])

# ---------------------------------------------------------------- 4. 연속 계산 규칙
section("4. 연속 공부일 계산 규칙")
streak_cases = {
    "2026-11-27": 10,  # 마지막 기록일 당일
    "2026-11-28": 10,  # 기록 다음 날 (진행 중)
    "2026-11-29": 0,   # 이틀 비면 끊김
    "2026-12-05": 0,
}
for day, expect in streak_cases.items():
    got = js_json(f"StudyCore.computeStreaks(LOG, {json.dumps(day)})")
    check(f"오늘={day} → 현재 연속 {expect}일", got["current"] == expect, got["current"])

# ---------------------------------------------------------------- 5. 달력
section("5. 달력 (2026년 11월)")
weeks = js_json(f"StudyCore.calendarWeeks(LOG, {json.dumps(MONTH)}, {json.dumps(TODAY)})")
cells = [c for w in weeks for c in w]
check("5주 그리드(35칸)", len(weeks) == 5 and len(cells) == 35, (len(weeks), len(cells)))
check("이번 달 칸 30개", sum(1 for c in cells if c["inMonth"]) == 30)
check("첫 칸 11월 1일(일요일)", cells[0]["key"] == "2026-11-01" and cells[0]["weekday"] == 0, cells[0])
d4 = next(c for c in cells if c["key"] == "2026-11-04")
check("기록 없는 날은 null (0분 아님)", d4["minutes"] is None and d4["hasRecord"] is False, d4)
d16 = next(c for c in cells if c["key"] == "2026-11-16")
check("11/16 칸 360분", d16["minutes"] == 360, d16)
check("오늘(11/28) 표시", next(c for c in cells if c["key"] == "2026-11-28")["isToday"] is True)
check("기록 있는 칸 21개", sum(1 for c in cells if c["hasRecord"]) == 21)

# ---------------------------------------------------------------- 6. 데이터 변경 → 재계산
section("6. 기록 추가·수정 시 자동 재계산")
ctx.eval("var LOG2 = JSON.parse(JSON.stringify(LOG));")
ctx.eval("LOG2.days['2026-11-28'] = { minutes: 90 };")
s2 = js_json("StudyCore.computeStats(LOG2, '2026-11', '2026-11-28')")
check("추가 후 누적 3094분", s2["totalMinutes"] == 3094, s2["totalMinutes"])
check("추가 후 기록일 22일", s2["recordedDays"] == 22, s2["recordedDays"])
check("추가 후 평균 2시간 20분 38초", js(f"StudyCore.formatSeconds({s2['avgSeconds']})") == "2시간 20분 38초",
      js(f"StudyCore.formatSeconds({s2['avgSeconds']})"))
check("추가 후 현재 연속 11일", s2["streak"]["current"] == 11, s2["streak"]["current"])
check("추가 후 최장 연속 11일", s2["streak"]["longest"] == 11, s2["streak"]["longest"])
check("추가 후 최고일은 여전히 11/16", (s2["bestDay"] or {}).get("key") == "2026-11-16", s2["bestDay"])
check("추가 후 달성률 103.1%", s2["achievedPct"] == 103.1, s2["achievedPct"])
check("추가 후 남은 목표 0 · 초과 94분", s2["remainingMinutes"] == 0 and s2["overMinutes"] == 94,
      (s2["remainingMinutes"], s2["overMinutes"]))
d2 = js("StudyCharts.dailyBars(LOG2, '2026-11', { width: 640, height: 230, todayKey: TODAY })")
check("추가 후 막대 22개로 재계산", d2.count('<rect class="bar') == 22, d2.count('<rect class="bar'))
c2 = js("StudyCharts.cumulativeLine(LOG2, '2026-11', { width: 640, height: 210 })")
check("추가 후 누적 마지막 51시간 34분", "누적 51시간 34분" in c2)
m2 = js("StudyCharts.monthlyBars(LOG2, { width: 640, height: 210 })")
check("추가 후 월별 합계 51시간 34분", "51시간 34분" in m2)

ctx.eval("var LOG3 = JSON.parse(JSON.stringify(LOG2)); LOG3.days['2026-11-16'] = { minutes: 200 };")
s3 = js_json("StudyCore.computeStats(LOG3, '2026-11', '2026-11-28')")
check("11/16 수정 후 최고일 11/15 264분", (s3["bestDay"] or {}).get("key") == "2026-11-15" and s3["bestDay"]["minutes"] == 264, s3["bestDay"])
check("11/16 수정 후 누적 2934분", s3["totalMinutes"] == 2934, s3["totalMinutes"])

ctx.eval("var LOG4 = JSON.parse(JSON.stringify(LOG)); delete LOG4.days['2026-11-20'];")
s4 = js_json("StudyCore.computeStats(LOG4, '2026-11', '2026-11-28')")
check("11/20 삭제 후 현재 연속 7일", s4["streak"]["current"] == 7, s4["streak"]["current"])
check("11/20 삭제 후 최장 연속 7일", s4["streak"]["longest"] == 7, s4["streak"]["longest"])
check("11/20 삭제 후 기록일 20일", s4["recordedDays"] == 20, s4["recordedDays"])

# ---------------------------------------------------------------- 7. 로컬 수정 병합
section("7. 로컬 수정값 병합 · 내보내기")
before = ctx.eval("JSON.stringify(LOG)")
ctx.eval("var MERGED = StudyCore.applyOverrides(LOG, { '2026-11-28': 90, '2026-11-03': 0 });")
after = ctx.eval("JSON.stringify(LOG)")
check("applyOverrides 가 원본을 바꾸지 않음", before == after)
m = js_json("MERGED")
check("병합 후 11/28 = 90분", m["days"].get("2026-11-28", {}).get("minutes") == 90)
check("0분 지정은 기록 삭제", "2026-11-03" not in m["days"])
check("병합 후 목표 유지", m["monthlyGoals"].get("2026-11") == 3000)
exported = js_json("StudyCore.toExportObject(MERGED)")
check("내보내기 21일(추가 1 · 삭제 1)", len(exported["days"]) == 21, len(exported["days"]))
check("내보내기에 11/28 반영 · 11/03 제외", "2026-11-28" in exported["days"] and "2026-11-03" not in exported["days"])
check("내보내기 항목은 minutes 만", all(set(v.keys()) == {"minutes"} for v in exported["days"].values()))
check("내보내기 시간대 Asia/Seoul", exported["timezone"] == "Asia/Seoul")
check("내보내기 브리핑 유지", isinstance(exported["briefing"], dict))
check("원본 내보내기 = 원본 JSON", js_json("StudyCore.toExportObject(LOG)") == DATA)

ctx.eval("var LOGC = JSON.parse(JSON.stringify(LOG)); LOGC.days['2026-11-05'] = { minutes: 45, memo: '화재안전기준 3장' };")
mm = js_json("StudyCore.toExportObject(StudyCore.applyOverrides(LOGC, { '2026-11-05': 60 }))")
check("메모는 수정·내보내기에도 유지", mm["days"].get("2026-11-05") == {"minutes": 60, "memo": "화재안전기준 3장"},
      mm["days"].get("2026-11-05"))

# ---------------------------------------------------------------- 8. 포맷터
section("8. 표시 형식")
fmt = [
    ("StudyCore.formatDuration(3004)", "50시간 4분"),
    ("StudyCore.formatDuration(33)", "33분"),
    ("StudyCore.formatDuration(120)", "2시간"),
    ("StudyCore.formatClock(221)", "3:41"),
    ("StudyCore.formatClock(60)", "1:00"),
    ("StudyCore.formatSeconds(8583)", "2시간 23분 3초"),
    ("StudyCore.formatSeconds(45)", "45초"),
    ("StudyCore.formatDateLabel('2026-11-16')", "11월 16일 (월)"),
    ("StudyCore.formatMonthLabel('2026-11')", "2026년 11월"),
]
for expr, expect in fmt:
    got = js(expr)
    check(f"{expr} → '{expect}'", got == expect, got)
check("kstTodayKey(2026-11-27T14:59Z) = 11/27",
      js("StudyCore.kstTodayKey(Date.parse('2026-11-27T14:59:00Z'))") == "2026-11-27",
      js("StudyCore.kstTodayKey(Date.parse('2026-11-27T14:59:00Z'))"))
check("kstTodayKey(2026-11-27T15:01Z) = 11/28",
      js("StudyCore.kstTodayKey(Date.parse('2026-11-27T15:01:00Z'))") == "2026-11-28")

# ---------------------------------------------------------------- 9. 차트
section("9. SVG 차트")
daily = js("StudyCharts.dailyBars(LOG, '2026-11', { width: 640, height: 230, todayKey: TODAY })")
check("일별 막대 21개", daily.count('<rect class="bar') == 21, daily.count('<rect class="bar'))
check("일별 차트 NaN 없음", "NaN" not in daily)
check("최고점 강조(bar--best)", "bar--best" in daily)
check("기록 없는 날 점 9개", daily.count('class="empty-dot"') == 9, daily.count('class="empty-dot"'))
check("최고일 라벨 '6시간' 표시", "6시간" in daily)
check("오늘 세로선 표시", "today-line" in daily and "오늘" in daily)
check("일별 차트는 접근성 라벨 포함", 'role="img"' in daily and "aria-label" in daily)

cum = js("StudyCharts.cumulativeLine(LOG, '2026-11', { width: 640, height: 210 })")
check("누적 꺾은선 path 존재", '<path class="line"' in cum)
check("누적 차트 NaN 없음", "NaN" not in cum)
check("누적 점 21개", cum.count('class="line-dot"') == 21, cum.count('class="line-dot"'))
check("누적 마지막 값 50시간 4분", "누적 50시간 4분" in cum)
check("목표선 표시", "goal-line" in cum and "목표 50시간" in cum)

monthly = js("StudyCharts.monthlyBars(LOG, { width: 640, height: 210 })")
check("월별 막대 1개", monthly.count('<rect class="bar') == 1, monthly.count('<rect class="bar'))
check("월별 차트 NaN 없음", "NaN" not in monthly)
check("월별 합계 라벨 50시간 4분", "50시간 4분" in monthly)
check("달성 월 표시(bar--goal-met)", "bar--goal-met" in monthly)

empty = js("StudyCharts.dailyBars(LOG, '2026-10', { width: 400 })")
check("기록 없는 달은 안내 문구", "chart-empty" in empty and "기록이 없습니다" in empty)
check("막대 0개(빈 달)", '<rect class="bar' not in empty)

# ---------------------------------------------------------------- 10. 브리핑 숫자 정합성
section("10. 브리핑 문장 숫자 ↔ 실제 통계")
text = "\n".join(DATA["briefing"]["paragraphs"])
streak_sum = sum(DATA["days"][k]["minutes"] for k in DATA["days"] if "2026-11-18" <= k <= "2026-11-27")
streak_avg = js(f"StudyCore.formatDuration(Math.round({streak_sum} / 10))")
briefing_expects = [
    ("50시간 4분", js(f"StudyCore.formatDuration({total})")),
    ("하루 2시간 23분", "하루 " + js(f"StudyCore.formatDuration(Math.round({total} / 21))")),
    ("27일 중 21일", "27일 중 " + str(stats["recordedDays"]) + "일"),
    ("11월 16일 6시간", "11월 16일 " + js(f"StudyCore.formatDuration({(best or {}).get('minutes')})")),
    ("연속 10일", "연속 " + str(stats["streak"]["current"]) + "일"),
    ("1303분", str(streak_sum) + "분"),
    ("하루 평균 2시간 10분", "하루 평균 " + streak_avg),
    ("3000분 중 3004분", f"{stats['goalMinutes']}분 중 {total}분"),
    ("달성률 100.1%", "달성률 " + str(stats["achievedPct"]) + "%"),
    ("15일 4시간 24분", "15일 " + js("StudyCore.formatDuration(264)")),
    ("22일 3시간 13분", "22일 " + js("StudyCore.formatDuration(193)")),
    ("6일은", "6일은"),
]
for claimed, computed in briefing_expects:
    check(f"브리핑 '{claimed}' 문장과 계산값 일치", claimed == computed and claimed in text, f"문장={claimed!r} 계산={computed!r} 포함={claimed in text}")

check("브리핑이 통계와 별도 필드", "briefing" in DATA and "days" in DATA and "paragraphs" in DATA["briefing"])

# ---------------------------------------------------------------- 11. 기록 없는 달
section("11. 기록 없는 달(2026-12) 보기")
s12 = js_json("StudyCore.computeStats(LOG, '2026-12', '2026-11-28')")
check("12월 기록일 0일", s12["recordedDays"] == 0)
check("12월 누적 0분 · 최고일 없음", s12["totalMinutes"] == 0 and s12["bestDay"] is None)
check("12월 달성률 0%", s12["achievedPct"] == 0)
check("12월 남은 날 31일 · 하루 97분 필요", s12["daysLeft"] == 31 and s12["neededPerDay"] == 97,
      (s12["daysLeft"], s12["neededPerDay"]))
check("12월 보기에도 현재 연속은 오늘 기준 10일", s12["streak"]["current"] == 10, s12["streak"]["current"])
check("평균 0초 표시", js("StudyCore.formatSeconds(0)") == "0초")
check("12월 막대차트는 빈 상태", "chart-empty" in js("StudyCharts.dailyBars(LOG, '2026-12', { width: 400 })"))

# ---------------------------------------------------------------- 12. 오프라인 사본 일치
section("12. 오프라인 사본(data/study-log.embed.js)")
ctx.eval("var window = {};")
ctx.eval(EMBED_PATH.read_text(encoding="utf-8"))
embed = js_json("window.STUDY_LOG_FALLBACK")
check("오프라인 사본이 JSON과 동일", embed == DATA)

# ---------------------------------------------------------------- 11. 앱 렌더링 (DOM 스텁)
section("13. 화면 렌더링 스모크 테스트 (DOM 스텁 + QuickJS)")
shim = r"""
var __fixedNow = Date.UTC(2026, 10, 28, 12, 0, 0);   // 2026-11-28 21:00 KST
Date.now = function () { return __fixedNow; };

function El(id) {
  this.id = id; this._html = ""; this.textContent = ""; this.value = "";
  this.style = {}; this.attributes = {}; this.clientWidth = 660;
  this.classList = { add: function () {}, remove: function () {}, contains: function () { return false; } };
}
Object.defineProperty(El.prototype, "innerHTML", {
  get: function () { return this._html; },
  set: function (v) { this._html = String(v); }
});
El.prototype.setAttribute = function (k, v) { this.attributes[k] = String(v); };
El.prototype.getAttribute = function (k) { return this.attributes[k]; };
El.prototype.addEventListener = function () {};
El.prototype.appendChild = function () {};
El.prototype.removeChild = function () {};
El.prototype.click = function () {};

var __els = {};
var document = {
  readyState: "complete",
  activeElement: null,
  body: new El("body"),
  getElementById: function (id) { if (!__els[id]) { __els[id] = new El(id); } return __els[id]; },
  createElement: function (tag) { return new El(tag); },
  addEventListener: function () {}
};
var navigator = { clipboard: null };
var window = {
  StudyCore: StudyCore,
  StudyCharts: StudyCharts,
  localStorage: (function () { var s = {}; return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(s, k) ? s[k] : null; },
      setItem: function (k, v) { s[k] = String(v); },
      removeItem: function (k) { delete s[k]; } }; })(),
  fetch: function () {
    return Promise.resolve({ ok: true, json: function () { return Promise.resolve(LOG); } });
  },
  addEventListener: function () {},
  setTimeout: function () { return 0; },
  clearTimeout: function () {},
  confirm: function () { return false; }
};
window.window = window;
var URL = { createObjectURL: function () { return "blob:x"; }, revokeObjectURL: function () {} };
var Blob = function () {};
"""
ctx.eval(shim)
ctx.eval(APP_PATH.read_text(encoding="utf-8"))
# fetch -> Promise 체인 실행
for _ in range(50):
    if not ctx.execute_pending_job():
        break

hero = ctx.eval("document.getElementById('heroTotal').textContent")
check("히어로 총 공부시간 '50시간 4분'", hero == "50시간 4분", hero)
check("히어로 달성률 '달성률 100.1%'", ctx.eval("document.getElementById('heroPct').textContent") == "달성률 100.1%",
      ctx.eval("document.getElementById('heroPct').textContent"))
grid = ctx.eval("document.getElementById('metricGrid').innerHTML")
check("지표 카드 8개", grid.count('<article class="metric') == 8, grid.count('<article class="metric'))
for label in ["이번 달 총 공부시간", "기록한 날", "기록일 평균", "하루 최고", "현재 연속", "최장 연속", "이번 달 목표", "남은 목표"]:
    check(f"지표 카드 '{label}'", label in grid)
check("평균 지표에 초까지 표시", "2시간 23분 3초" in grid)
check("현재 연속 10일 표시", ">10일<" in grid, "10일 카드 없음")
check("최장 연속 구간 표시", "11월 18일 (수)" in grid or "11월 18일" in grid)

cal = ctx.eval("document.getElementById('calendar').innerHTML")
check("달력 날짜 버튼 30개", cal.count('data-date="2026-11-') == 30, cal.count('data-date="2026-11-'))
check("달력 기록 없는 날 9칸", cal.count("day--none") == 9, cal.count("day--none"))
check("달력 11/16 표시 '6:00'", '>6:00<' in cal)

dchart = ctx.eval("document.getElementById('dailyChart').innerHTML")
check("일별 차트 렌더", "chart--bars" in dchart)
check("누적 차트 렌더", "chart--line" in ctx.eval("document.getElementById('cumulativeChart').innerHTML"))
check("월별 차트 렌더", "chart--months" in ctx.eval("document.getElementById('monthlyChart').innerHTML"))

brief = ctx.eval("document.getElementById('briefingBody').innerHTML")
check("브리핑 문단 렌더", brief.count("<p>") >= 5, brief.count("<p>"))
check("브리핑 숫자 실제 통계와 일치", "50시간 4분" in brief and "10일" in brief)

check("목표 입력칸 기본 50", ctx.eval("document.getElementById('goalHours').value") == "50",
      ctx.eval("document.getElementById('goalHours').value"))
check("최장 기록 안내 문구", "최장 기록" in ctx.eval("document.getElementById('streakRecord').textContent"))
check("데이터 안내에 기록일수", "기록 21일" in ctx.eval("document.getElementById('dataNote').textContent"),
      ctx.eval("document.getElementById('dataNote').textContent"))
check("로컬 수정 없음 안내", "로컬 수정 없음" in ctx.eval("document.getElementById('localNote').textContent"))

# 기간 이동(이전/다음 달) 경계 확인
for src, delta, expect in [("2026-11", -1, "2026-10"), ("2026-03", -1, "2026-02"), ("2026-01", -1, "2025-12"),
                          ("2026-12", 1, "2027-01"), ("2026-11", 1, "2026-12")]:
    got = js(f"StudyCore.shiftMonth('{src}', {delta})")
    check(f"월 이동 {src} {delta:+d} → {expect}", got == expect, got)

# ---------------------------------------------------------------- 13. 페이지·보안 정적 검사
section("14. index.html 배선 및 비밀정보 검사")
html = HTML_PATH.read_text(encoding="utf-8")
app_src = APP_PATH.read_text(encoding="utf-8")
assets = re.findall(r'(?:src|href)="([^"]+)"', html)
for asset in assets:
    if asset.startswith("http") or asset.startswith("#"):
        continue
    check(f"참조 파일 존재: {asset}", (ROOT / asset).exists())

ids = re.findall(r'\bid="([^"]+)"', html)
dupes = {i for i in ids if ids.count(i) > 1}
check("HTML id 중복 없음", not dupes, dupes)
needed = set(re.findall(r"\$\('([A-Za-z0-9_]+)'\)", app_src))
missing = sorted(i for i in needed if f'id="{i}"' not in html and f'id="{i}"' not in app_src)
check("app.js가 쓰는 모든 id가 HTML(또는 동적 마크업)에 존재", not missing, missing)

secret_pat = re.compile(r"(ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]+|AKIA[0-9A-Z]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|api[_-]?key\s*[:=]\s*['\"][A-Za-z0-9]{12,})", re.I)
leaks = []
for path in [HTML_PATH, CORE_PATH, CHARTS_PATH, APP_PATH, EMBED_PATH]:
    match = secret_pat.search(path.read_text(encoding="utf-8"))
    if match:
        leaks.append((path.name, match.group(0)[:20]))
check("웹 코드에 비밀키/토큰 없음", not leaks, leaks)

check("외부 JS 라이브러리 의존 없음", not re.search(r'src="https?://(?!fonts\.googleapis)', html))
check("모바일 viewport 메타", 'name="viewport"' in html)
check("한국어 lang 속성", '<html lang="ko">' in html)
check("폰트 폴백 포함", "Apple SD Gothic Neo" in (ROOT / "assets" / "styles.css").read_text(encoding="utf-8"))

# ---------------------------------------------------------------- 15. CSS/HTML 문법
section("15. CSS·HTML 문법 검사")
css_text = (ROOT / "assets" / "styles.css").read_text(encoding="utf-8")
rules = tinycss2.parse_stylesheet(css_text, skip_whitespace=True, skip_comments=True)
css_errors = [r for r in rules if r.type == "error"]
for rule in rules:
    if rule.type == "qualified-rule":
        css_errors += [d for d in tinycss2.parse_declaration_list(rule.content, skip_whitespace=True, skip_comments=True) if d.type == "error"]
check(f"CSS 규칙 {len(rules)}개 파싱 오류 없음", not css_errors, css_errors[:3])

html_parser = html5lib.HTMLParser(strict=False)
html_parser.parse(html)
check("HTML 파싱 오류 없음", not html_parser.errors, html_parser.errors[:3])

# ---------------------------------------------------------------- 16. 배포용 단일 파일
section("16. 배포용 단일 파일(dist/study-tracker.html)")
sys.path.insert(0, str(ROOT / "tools"))
import build_standalone  # noqa: E402

standalone_path = ROOT / "dist" / "study-tracker.html"
check("dist 파일 존재", standalone_path.exists())
if standalone_path.exists():
    standalone = standalone_path.read_text(encoding="utf-8")
    check("dist 가 최신 빌드와 일치 (수정 후 재빌드 필요 없음)", standalone == build_standalone.build())
    check("dist 에 CSS·JS·데이터 인라인", "<style>" in standalone and "window.STUDY_LOG_FALLBACK" in standalone)
    check("dist 에 로컬 참조 없음", not re.search(r'(?:src|href)="(?!#|https://)', standalone))
    check("dist 에 11월 기록 포함", '"2026-11-02"' in standalone and '"2026-11-27"' in standalone)
    check("dist 에 비밀키 없음", not secret_pat.search(standalone))

# ---------------------------------------------------------------- 결과
print()
if failures:
    print(f"실패 {len(failures)}건 / 전체 {checks}건")
    for name in failures:
        print("  -", name)
    sys.exit(1)
print(f"전체 {checks}건 모두 통과 ✔")
