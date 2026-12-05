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
SYNC_PATH = ROOT / "js" / "study-sync.js"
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
check("monthlyGoals 2026-11 = 3600분(60시간)", DATA["monthlyGoals"].get("2026-11") == 3600, DATA["monthlyGoals"])
check("monthlyGoals 2026-12 = 5100분(85시간)", DATA["monthlyGoals"].get("2026-12") == 5100, DATA["monthlyGoals"])
check("updatedAt = 2026-11-28", DATA.get("updatedAt") == "2026-11-28", DATA.get("updatedAt"))
check("briefing 문단 5개 이상", isinstance(DATA["briefing"].get("paragraphs"), list) and len(DATA["briefing"]["paragraphs"]) >= 5)
check("briefingsByDate 21일치(기록일 전부)", isinstance(DATA.get("briefingsByDate"), dict) and set(DATA["briefingsByDate"]) == set(days), len(DATA.get("briefingsByDate") or {}))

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
check("목표 3600분(60시간)", stats["goalMinutes"] == 3600, stats["goalMinutes"])
check("달성률 83.4%", stats["achievedPct"] == 83.4, stats["achievedPct"])
check("남은 목표 596분", stats["remainingMinutes"] == 596, stats["remainingMinutes"])
check("초과 0분", stats["overMinutes"] == 0, stats["overMinutes"])
check("하루 필요 199분(3시간 19분)", stats["neededPerDay"] == 199 and js("StudyCore.formatDuration(199)") == "3시간 19분", stats["neededPerDay"])
check("11/28 기준 남은 날 3일(28~30)", stats["daysLeft"] == 3, stats["daysLeft"])
check("빈 날 9일(11/1,4,5,7,10,17,28,29,30)", len(stats["emptyDays"]) == 9, stats["emptyDays"])

# ---------------------------------------------------------------- 3-B. 시험 D-Day · 스톱워치
section("3-B. 시험 D-Day 카운트다운 · 스톱워치 계산")
exam_none = js_json("StudyCore.examInfo(null, '2026-11-28')")
check("시험일이 없으면 set=false · D-?", exam_none["set"] is False and exam_none["text"] == "D-?", exam_none)

exam_main = js_json("StudyCore.examInfo({ date: '2027-03-07', label: '소방기술사 실기' }, '2026-11-28')")
check("2027-03-07 → D-99", exam_main["days"] == 99 and exam_main["text"] == "D-99", exam_main)
check("D-Day 날짜 표기 2027년 3월 7일 (일)", exam_main["dateLabel"] == "2027년 3월 7일 (일)" and exam_main["weekday"] == "일", exam_main["dateLabel"])
check("D-Day 라벨 유지", exam_main["label"] == "소방기술사 실기")

exam_today = js_json("StudyCore.examInfo({ date: '2026-11-28' }, '2026-11-28')")
check("시험일 당일은 D-DAY", exam_today["text"] == "D-DAY" and exam_today["isToday"] is True, exam_today)
check("라벨이 비면 '시험'", exam_today["label"] == "시험", exam_today["label"])

exam_past = js_json("StudyCore.examInfo({ date: '2026-11-20' }, '2026-11-28')")
check("지난 시험일은 D+8 · isPast", exam_past["text"] == "D+8" and exam_past["isPast"] is True, exam_past)

check("잘못된 시험일은 버린다", js("StudyCore.normalizeExam({ date: '2027-13-01' })") is None)
check("시험일 형식 검사 통과", js_json("StudyCore.normalizeExam({ date: '2027-03-07', label: '  소방   기술사  ' })")["label"] == "소방 기술사",
      js_json("StudyCore.normalizeExam({ date: '2027-03-07', label: '  소방   기술사  ' })"))
check("긴 시험 이름은 24자로 자름", len(js_json("StudyCore.normalizeExam({ date: '2027-03-07', label: '%s' })" % ("가" * 40))["label"]) == 24)

sw_cases = [(0, "00:00"), (90000, "01:30"), (3599000, "59:59"), (3600000, "1:00:00"), (3723000, "1:02:03")]
for ms, expect in sw_cases:
    got = js(f"StudyCore.formatStopwatch({ms})")
    check(f"스톱워치 표시 {ms}ms → '{expect}'", got == expect, got)
check("스톱워치 분 변환 59999ms → 0분", js("StudyCore.stopwatchMinutes(59999)") == 0)
check("스톱워치 분 변환 60000ms → 1분", js("StudyCore.stopwatchMinutes(60000)") == 1)
check("스톱워치 분 변환 3723000ms → 62분", js("StudyCore.stopwatchMinutes(3723000)") == 62)
check("스톱워치 분 변환 음수/NaN → 0", js("StudyCore.stopwatchMinutes(-5)") == 0 and js("StudyCore.stopwatchMinutes(NaN)") == 0)

# ---------------------------------------------------------------- 3-C. 목표 페이스 분석 · 자동 추천
section("3-C. 목표 페이스 분석 · 자동 추천 목표")
nov_plan = js_json("StudyCore.goalPlan(LOG, '2026-11', '2026-11-28')")
check("11월 plan: 진행 중인 달", nov_plan["isCurrent"] is True and nov_plan["isPast"] is False)
check("11월 plan: 목표 3600분 · 지난 목표 3000분", nov_plan["goalMinutes"] == 3600 and nov_plan["previousGoalMinutes"] == 3000,
      (nov_plan["goalMinutes"], nov_plan["previousGoalMinutes"]))
check("11월 plan: 목표 상향폭 +600분(10시간)", nov_plan["goalDeltaMinutes"] == 600 and js(f"StudyCore.formatDuration({nov_plan['goalDeltaMinutes']})") == "10시간",
      nov_plan["goalDeltaMinutes"])
check("최근 7일 합계 722분 · 하루 평균 103.1분", nov_plan["recent"]["totalMinutes"] == 722 and abs(nov_plan["recent"]["perDayMinutes"] - 722 / 7) < 1e-9,
      nov_plan["recent"])
check("최근 7일 구간 11/22~11/28 · 6일 기록", nov_plan["recent"]["from"] == "2026-11-22" and nov_plan["recent"]["to"] == "2026-11-28" and nov_plan["recent"]["recordedDays"] == 6,
      (nov_plan["recent"]["from"], nov_plan["recent"]["to"], nov_plan["recent"]["recordedDays"]))
check("기록일 평균 143.05분", abs(nov_plan["recordDayAvgMinutes"] - 3004 / 21) < 1e-6, nov_plan["recordDayAvgMinutes"])
check("지금 페이스는 기록일 평균(143분)", abs(nov_plan["basePerDayMinutes"] - 3004 / 21) < 1e-6, nov_plan["basePerDayMinutes"])
check("11월 추천 목표 60시간(현재 목표와 같음)", nov_plan["recommendedMinutes"] == 3600 and nov_plan["recommendationDiffMinutes"] == 0,
      (nov_plan["recommendedMinutes"], nov_plan["recommendationDiffMinutes"]))

dec_plan = js_json("StudyCore.goalPlan(LOG, '2026-12', '2026-11-28')")
check("12월 plan: 아직 오지 않은 달", dec_plan["isFuture"] is True and dec_plan["days"] == 31)
check("12월 목표 5100분(85시간) · 지난 목표 3600분", dec_plan["goalMinutes"] == 5100 and dec_plan["previousGoalMinutes"] == 3600,
      (dec_plan["goalMinutes"], dec_plan["previousGoalMinutes"]))
check("12월 목표 상향폭 +1500분(25시간)", dec_plan["goalDeltaMinutes"] == 1500)
check("12월 추천 목표 5400분(90시간)", dec_plan["recommendedMinutes"] == 5400 and js(f"StudyCore.formatDuration({dec_plan['recommendedMinutes']})") == "90시간",
      dec_plan["recommendedMinutes"])
check("12월 추천은 지금 목표보다 +300분(5시간)", dec_plan["recommendationDiffMinutes"] == 300)
check("추천은 5시간 단위", nov_plan["recommendedMinutes"] % 300 == 0 and dec_plan["recommendedMinutes"] % 300 == 0)
check("목표는 점점 올라간다(12월 추천 ≥ 11월 추천 ≥ 지난 목표)", dec_plan["recommendedMinutes"] >= nov_plan["recommendedMinutes"] >= nov_plan["previousGoalMinutes"])

past_plan = js_json("StudyCore.goalPlan(LOG, '2026-10', '2026-11-28')")
check("지난 달 plan: isPast · 추천 없음", past_plan["isPast"] is True and past_plan["recommendedMinutes"] == 0, past_plan)
check("잘못된 달은 null", js("StudyCore.goalPlan(LOG, '2026-13', '2026-11-28')") is None)
check("roundGoalStep(3518.97) = 3600 · roundGoalStep(5321.4) = 5400",
      js("StudyCore.roundGoalStep(3518.97)") == 3600 and js("StudyCore.roundGoalStep(5321.4)") == 5400)
ctx.eval("var LOGH = JSON.parse(JSON.stringify(LOG)); LOGH.monthlyGoals['2026-11'] = 6000;")
high_goal = js_json("StudyCore.goalPlan(LOGH, '2026-11', '2026-11-28')")
check("목표를 100시간으로 잡아 둔 달: 추천은 분석값(60시간) 그대로, 목표보다 낮음",
      high_goal["goalMinutes"] == 6000 and high_goal["recommendedMinutes"] == 3600 and high_goal["recommendationDiffMinutes"] == -2400,
      (high_goal["goalMinutes"], high_goal["recommendedMinutes"], high_goal["recommendationDiffMinutes"]))
check("추천은 이번 달 목표 때문에 부풀지 않는다(점화식: 페이스+20%·5시간 단위)",
      high_goal["recommendedMinutes"] == js("StudyCore.roundGoalStep(3004 + 3 * (3004 / 21) * 1.2)"))

ctx.eval("var LOGG = JSON.parse(JSON.stringify(LOG)); LOGG.monthlyGoals = {};")
check("목표가 없는 달은 기본 50시간에서 시작해도 추천은 낮아지지 않는다",
      js_json("StudyCore.goalPlan(LOGG, '2026-12', '2026-11-28')")["recommendedMinutes"] == 5400,
      js_json("StudyCore.goalPlan(LOGG, '2026-12', '2026-11-28')")["recommendedMinutes"])

# ---------------------------------------------------------------- 4. 연속 계산 규칙
section("4. 연속 공부일 계산 규칙")
streak_cases = {
    "2026-11-27": 10,  # 마지막 기록일 당일
    "2026-11-28": 10,  # 기록 다음 날 (진행 중)
    "2026-11-29": 0,   # 이틀 비면 끊김
    "2026-11-28": 10,
    "2026-12-05": 0,
}
# 미래 날짜에 기록이 있어도 연속이 0으로 끊기지 않는다 (예: 11/29를 미리 적어 둔 경우)
ctx.eval("var LOGF = JSON.parse(JSON.stringify(LOG)); LOGF.days['2026-11-29'] = { minutes: 30 };")
streak_future = js_json("StudyCore.computeStreaks(LOGF, '2026-11-28')")
check("미래(11/29) 기록이 섞여도 현재 연속 10일(11/18~27)이 유지된다", streak_future["current"] == 10, streak_future["current"])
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
check("추가 후 달성률 85.9%", s2["achievedPct"] == 85.9, s2["achievedPct"])
check("추가 후 남은 목표 506분 · 초과 0분", s2["remainingMinutes"] == 506 and s2["overMinutes"] == 0,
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
check("병합 후 목표 유지(60시간)", m["monthlyGoals"].get("2026-11") == 3600)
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
check("목표선 표시(목표 60시간)", "goal-line" in cum and "목표 60시간" in cum)

monthly = js("StudyCharts.monthlyBars(LOG, { width: 640, height: 210 })")
check("월별 막대 1개", monthly.count('<rect class="bar') == 1, monthly.count('<rect class="bar'))
check("월별 차트 NaN 없음", "NaN" not in monthly)
check("월별 합계 라벨 50시간 4분", "50시간 4분" in monthly)
check("목표 미달 월은 bar--goal-met 없음 · 목표 눈금 표시", "bar--goal-met" not in monthly and "goal-tick" in monthly)
check("월별 차트 목표 60시간", "목표 60시간" in monthly, monthly[-200:])

empty = js("StudyCharts.dailyBars(LOG, '2026-10', { width: 400 })")
check("기록 없는 달은 안내 문구", "chart-empty" in empty and "기록이 없습니다" in empty)
check("막대 0개(빈 달)", '<rect class="bar' not in empty)

# ---------------------------------------------------------------- 9-B. 요일별 공부 패턴
section("9-B. 요일별 공부 패턴 (월~일 평균)")
pattern = js_json("StudyCore.weekdayPattern(LOG)")
check("요일 7개 · 월~일 순서", [d["name"] for d in pattern["days"]] == ["월", "화", "수", "목", "금", "토", "일"],
      [d["name"] for d in pattern["days"]])
check("요일별 기록일수 [4,2,3,3,4,2,3]", [d["days"] for d in pattern["days"]] == [4, 2, 3, 3, 4, 2, 3],
      [d["days"] for d in pattern["days"]])
check("요일별 평균(분) [168,113,144,98,135,86,224]",
      js_json("StudyCore.weekdayPattern(LOG).days.map(function (d) { return Math.round(d.avgMinutes); })") == [168, 113, 144, 98, 135, 86, 224],
      js_json("StudyCore.weekdayPattern(LOG).days.map(function (d) { return Math.round(d.avgMinutes); })"))
check("요일별 합계 = 3004분", sum(d["totalMinutes"] for d in pattern["days"]) == 3004)
check("가장 많이 앉는 날 일요일(평균 224분)", pattern["best"]["name"] == "일" and js("Math.round(StudyCore.weekdayPattern(LOG).best.avgMinutes)") == 224, pattern["best"])
check("가장 짧은 날 토요일(평균 86분)", pattern["worst"]["name"] == "토" and js("Math.round(StudyCore.weekdayPattern(LOG).worst.avgMinutes)") == 86, pattern["worst"])

wd = js("StudyCharts.weekdayBars(LOG, { width: 640, height: 195 })")
check("요일 미니 차트 막대 7개", wd.count('class="wb ') == 7, wd.count('class="wb '))
check("요일 차트 NaN 없음", "NaN" not in wd)
check("토·일 막대는 다른 색(wb--sat/wb--sun)", "wb--sat" in wd and "wb--sun" in wd)
check("요일 차트 범례에 최다 요일", "가장 많이 앉는 날 <strong>일요일</strong>" in wd, wd[-160:])
check("요일 차트 평균 표시(2시간 23분)", "2시간 23분" in wd, wd[-200:])
check("기록 없는 데이터는 안내 문구", "chart-empty" in js("StudyCharts.weekdayBars({ days: {} }, { width: 400 })"))

# ---------------------------------------------------------------- 9-C. 업적 배지
section("9-C. 공부 업적 배지")
ach = js_json("StudyCore.computeAchievements(LOG, '2026-11-28')")
badges = ach["badges"]
check("배지 10개", len(badges) == 10, len(badges))
check("배지 id 중복 없음", len({b["id"] for b in badges}) == 10)
check("달성 6 / 10 (11월 목표 상향으로 월간 목표 배지 미달)", ach["achievedCount"] == 6 and ach["totalCount"] == 10, ach["achievedCount"])
earned = [b["name"] for b in badges if b["achieved"]]
check("달성 배지 목록(첫 발걸음·20일 출석·7/10일 연속·하루 5시간·누적 50시간)",
      earned == ["첫 발걸음", "20일 출석", "7일 연속", "10일 연속", "하루 5시간", "누적 50시간"], earned)
locked = [b["id"] for b in badges if not b["achieved"]]
check("미달 배지 = 25일 출석·30일 연속·누적 100시간·월간 목표", locked == ["days25", "streak30", "hours100", "goalmonth"], locked)
check("월간 목표 배지 진행 0개월 / 1개월 (11월 83.4% 미달 — 달 수 누적)", next(b for b in badges if b["id"] == "goalmonth")["progressText"] == "0개월 / 1개월",
      next(b for b in badges if b["id"] == "goalmonth")["progressText"])
check("다음 목표는 25일 출석(84%)", ach["next"]["id"] == "days25" and ach["next"]["pct"] == 84, ach["next"])
b50 = next(b for b in badges if b["id"] == "hours50")
check("누적 50시간 배지 진행 '50시간 4분 / 50시간'", b50["progressText"] == "50시간 4분 / 50시간", b50["progressText"])
b5h = next(b for b in badges if b["id"] == "day5h")
check("하루 5시간 배지 진행 '6시간 / 5시간'", b5h["progressText"] == "6시간 / 5시간", b5h["progressText"])
b20 = next(b for b in badges if b["id"] == "days20")
check("20일 출석 배지 진행 '21일 / 20일'", b20["progressText"] == "21일 / 20일", b20["progressText"])
check("모든 진행률 0~100", all(0 <= b["pct"] <= 100 for b in badges))
check("배지 10개 모두 누적/최장/최고 스코프를 가진다",
      all(b.get("scope") in ("누적", "최장", "최고", "월간 누적") for b in badges), [b.get("scope") for b in badges])
check("전체 누적 요약 = 21일 · 50시간 4분", ach["total"]["recordedDays"] == 21 and ach["total"]["totalMinutes"] == 3004, ach["total"])
check("이번 달(11월) 요약 = 21일 · 50시간 4분 · 83.4%",
      ach["month"]["monthKey"] == "2026-11" and ach["month"]["recordedDays"] == 21 and ach["month"]["achievedPct"] == 83.4, ach["month"])
check("배지 판정은 달 선택과 무관(전체 누적)",
      js_json("StudyCore.computeAchievements(LOG, '2026-11-28', '2026-10')")["achievedCount"] == ach["achievedCount"])
check("기록이 줄면 연속 배지도 따라 내려간다",
      next(b for b in js_json("StudyCore.computeAchievements(LOG4, '2026-11-28')")["badges"] if b["id"] == "streak10")["achieved"] is False)

# ---------------------------------------------------------------- 10. 브리핑 숫자 정합성
section("10. 브리핑 문장 숫자 ↔ 실제 통계")
text = "\n".join(DATA["briefing"]["paragraphs"])
streak_sum = sum(DATA["days"][k]["minutes"] for k in DATA["days"] if "2026-11-18" <= k <= "2026-11-27")
streak_avg = js(f"StudyCore.formatDuration(Math.round({streak_sum} / 10))")
briefing_expects = [
    ("50시간 4분", js(f"StudyCore.formatDuration({total})")),
    ("목표를 60시간으로", "목표를 " + js(f"StudyCore.formatDuration({stats['goalMinutes']})") + "으로"),
    ("달성률 83.4%", "달성률 " + str(stats["achievedPct"]) + "%"),
    ("27일 중 21일", "27일 중 " + str(stats["recordedDays"]) + "일"),
    ("11월 16일 6시간", "11월 16일 " + js(f"StudyCore.formatDuration({(best or {}).get('minutes')})")),
    ("연속 10일", "연속 " + str(stats["streak"]["current"]) + "일"),
    ("1303분", str(streak_sum) + "분"),
    ("하루 평균 2시간 10분", "하루 평균 " + streak_avg),
    ("목표까지 9시간 56분", "목표까지 " + js(f"StudyCore.formatDuration({stats['remainingMinutes']})")),
    ("하루 3시간 19분씩", "하루 " + js(f"StudyCore.formatDuration({stats['neededPerDay']})") + "씩"),
    ("기록일 평균은 2시간 23분", "기록일 평균은 " + js(f"StudyCore.formatDuration(Math.round({total} / 21))")),
]
for claimed, computed in briefing_expects:
    check(f"브리핑 '{claimed}' 문장과 계산값 일치", claimed == computed and claimed in text, f"문장={claimed!r} 계산={computed!r} 포함={claimed in text}")

check("총평에 목표 60시간·85시간 안내", "60시간" in text and "85시간" in text)
check("총평이 옛 목표(50시간 달성률 100.1%)를 주장하지 않음", "100.1%" not in text and "3000분" not in text)

check("브리핑이 통계와 별도 필드", "briefing" in DATA and "days" in DATA and "paragraphs" in DATA["briefing"])

# ---------------------------------------------------------------- 10-B. 날짜별 브리핑
section("10-B. 날짜별 브리핑 (briefingsByDate)")
BD = DATA["briefingsByDate"]
for key in sorted(BD):
    snap = js_json(f"StudyCore.snapshotUntil(LOG, {json.dumps(key)}, {json.dumps(TODAY)})")
    text = "\n".join(BD[key]["paragraphs"])
    day_dur = js(f"StudyCore.formatDuration({snap['minutes']})")
    tot_dur = js(f"StudyCore.formatDuration({snap['totalUntil']})")
    rec = snap["recordedDaysUntil"]
    ok = (day_dur in text) and (("누적 " + tot_dur) in text) and (f"기록 {rec}일" in text)
    check(f"{key} 저장 브리핑이 그날 시간·누적·기록일수와 일치", ok,
          f"그날={day_dur} 누적={tot_dur} 기록={rec}일")

pct_bad = []
for key in sorted(BD):
    snap = js_json(f"StudyCore.snapshotUntil(LOG, {json.dumps(key)}, {json.dumps(TODAY)})")
    pct_text = ("%g" % snap["achievedPctUntil"]) + "%"
    if pct_text not in "\n".join(BD[key]["paragraphs"]):
        pct_bad.append((key, pct_text))
check("저장 브리핑 21일치의 달성률 숫자가 재계산 값과 일치", not pct_bad, pct_bad[:3])

stored27 = js_json(f"StudyCore.briefingFor(LOG, '2026-11-27', {json.dumps(TODAY)})")
check("11/27 은 저장된 브리핑(kind=stored)", stored27["kind"] == "stored", stored27["kind"])
check("11/27 브리핑 문장이 JSON 그대로", stored27["paragraphs"] == BD["2026-11-27"]["paragraphs"])
check("11/27 브리핑 제목", "11월 27일" in stored27["title"], stored27["title"])

# 기록이 없는 날 → 저장된 문장 없이 계산값으로 생성
non = js_json(f"StudyCore.briefingFor(LOG, '2026-11-17', {json.dumps(TODAY)})")
non_text = "\n".join(non["paragraphs"])
check("기록 없는 11/17 은 자동 계산 브리핑", non["kind"] == "generated", non["kind"])
check("11/17 브리핑이 '기록 없다'로 시작", "기록 없다" in non_text, non["paragraphs"][0])
check("11/17 스냅샷은 기록 없음(0분으로 저장하지 않음)",
      non["snapshot"]["minutes"] == 0 and non["snapshot"]["hasRecord"] is False)
check("11/17 브리핑 누적은 11/16까지 = 28시간 21분", "누적 28시간 21분" in non_text, non_text[:160])
check("11/17 브리핑에 기록일수 반영(지난 17일 중 11일)", "17일 중 11일만 기록했다" in non_text, non_text[:200])

fut = js_json(f"StudyCore.briefingFor(LOG, '2026-11-30', {json.dumps(TODAY)})")
fut_text = "\n".join(fut["paragraphs"])
check("미래 날짜 11/30 도 자동 계산", fut["kind"] == "generated")
check("11/30 브리핑은 '아직 오지 않은 날'", "아직 오지 않은 날" in fut_text, fut_text[:120])
check("11/30 누적은 11/30까지의 실제 합(50시간 4분)", "누적 50시간 4분" in fut_text)
check("미래 날짜를 0분으로 단정하지 않음", "기록 없다" not in fut_text)

dec = js_json(f"StudyCore.briefingFor(LOG, '2026-12-01', {json.dumps(TODAY)})")
check("12/01 브리핑도 오류 없이 생성", dec["kind"] == "generated" and len(dec["paragraphs"]) >= 3)
check("12/01 브리핑에 undefined/NaN 없음", "undefined" not in "\n".join(dec["paragraphs"]) and "NaN" not in "\n".join(dec["paragraphs"]),
      dec["paragraphs"][:2])

ctx.eval("var LOGN = JSON.parse(JSON.stringify(LOG)); delete LOGN.briefingsByDate['2026-11-16'];")
gen16 = js_json(f"StudyCore.briefingFor(LOGN, '2026-11-16', {json.dumps(TODAY)})")
gen16_text = "\n".join(gen16["paragraphs"])
check("저장 문장이 없는 기록일도 자동 계산", gen16["kind"] == "generated")
check("11/16 자동 브리핑에 6시간·누적 28시간 21분", "6시간" in gen16_text and "누적 28시간 21분" in gen16_text)
check("11/16 자동 브리핑에 연속 6일", "연속 6일" in gen16_text, gen16_text[:200])
check("lastRecordedDate = 2026-11-27", js("StudyCore.latestRecordedDate(LOG)") == "2026-11-27")

# 시나리오: 모든 날짜의 브리핑이 계산값과 어긋나지 않는지
all_days = [f"2026-11-{d:02d}" for d in range(1, 31)] + ["2026-12-01", "2026-12-15"]
bad_brief = []
for key in all_days:
    b = js_json(f"StudyCore.briefingFor(LOG, {json.dumps(key)}, {json.dumps(TODAY)})")
    joined = "\n".join(b["paragraphs"])
    if "undefined" in joined or "NaN" in joined or not b["paragraphs"]:
        bad_brief.append(key)
check("11월 전날 + 12월 표본 모두 문장 생성 성공", not bad_brief, bad_brief)

# ---------------------------------------------------------------- 10-C. 동기화 병합 규칙
section("10-C. 기기 간 동기화 병합 (Supabase payload)")
NEW_AT = 1795867858715          # 2026-11-28 무렵(테스트 고정값)
OLD_AT = 1795000000000          # 2026-11-27 이전
merged = js_json("StudyCore.mergeSyncState(LOG, { entries: { '2026-11-29': { minutes: 120, at: %d } }, monthlyGoals: {}, briefingsByDate: {} }, null)" % NEW_AT)
check("서버가 비어도 로컬 수정은 유지", merged["entries"].get("2026-11-29", {}).get("minutes") == 120, merged["entries"])

old_win = js_json("StudyCore.mergeSyncState(LOG, { entries: { '2026-11-27': { minutes: 5, at: %d } } }, null)" % OLD_AT)
check("공식 JSON(11/27 updatedAt)이 더 새로우면 그 날 수정은 버린다", "2026-11-27" not in old_win["entries"], old_win["entries"])
check("버린 날짜를 dropped 에 기록", "2026-11-27" in old_win["dropped"])

same_val = js_json("StudyCore.mergeSyncState(LOG, { entries: { '2026-11-27': { minutes: 60, at: %d } } }, null)" % NEW_AT)
check("공식 값과 같은 수정은 저장하지 않음", "2026-11-27" not in same_val["entries"], same_val["entries"])

remote_win = js_json("StudyCore.mergeSyncState(LOG, { entries: { '2026-11-30': { minutes: 30, at: %d } } }, { entries: { '2026-11-30': { minutes: 90, at: %d } } })" % (OLD_AT, NEW_AT))
check("같은 날짜는 더 나중 수정이 이긴다", remote_win["entries"]["2026-11-30"]["minutes"] == 90, remote_win["entries"])

reset = js_json("StudyCore.mergeSyncState(LOG, { entries: { '2026-11-29': { minutes: 60, at: %d } } }, { resetAt: %d })" % (OLD_AT, NEW_AT))
check("다른 기기의 '전체 되돌리기'가 오래된 수정을 지운다", "2026-11-29" not in reset["entries"], reset["entries"])

goals = js_json("StudyCore.mergeSyncState(LOG, { monthlyGoals: { '2026-11': { minutes: 4200, at: %d } }, entries: {} }, null)" % NEW_AT)
check("웹에서 바꾼 목표(70시간)가 병합된다", goals["monthlyGoals"].get("2026-11", {}).get("minutes") == 4200, goals["monthlyGoals"])

gold = js_json("StudyCore.mergeSyncState(LOG, { entries: {} }, { monthlyGoals: { '2026-11': { minutes: 2400, at: %d } } })" % NEW_AT)
check("원격 목표 수정도 유지", gold["monthlyGoals"].get("2026-11", {}).get("minutes") == 2400, gold["monthlyGoals"])

brief = js_json("StudyCore.mergeSyncState(LOG, { entries: {} }, { briefingsByDate: { '2026-11-17': { paragraphs: ['원격 문장'] }, '2026-11-16': { paragraphs: ['엉뚱한 문장'] } } })")
check("원격 브리핑이 비어 있는 날짜를 채운다", brief["briefingsByDate"].get("2026-11-17", {}).get("paragraphs") == ["원격 문장"], brief["briefingsByDate"].get("2026-11-17"))
check("브리핑은 공식 JSON이 우선", brief["briefingsByDate"]["2026-11-16"]["paragraphs"] != ["엉뚱한 문장"])

payload = js_json("StudyCore.buildSyncPayload(LOG, { entries: { '2026-11-29': { minutes: 120, at: 1 } }, monthlyGoals: {}, briefingsByDate: {}, resetAt: 0 })")
check("payload 필드(entries·monthlyGoals·briefingsByDate·baseUpdatedAt)",
      set(payload.keys()) >= {"entries", "monthlyGoals", "briefingsByDate", "baseUpdatedAt", "pushedAt", "resetAt"}, sorted(payload.keys()))
check("payload.baseUpdatedAt = 2026-11-28", payload["baseUpdatedAt"] == "2026-11-28")
check("예전 숫자 저장값도 읽는다", js("StudyCore.normalizeSyncPayload({ entries: { '2026-11-29': 42 } }).entries['2026-11-29'].minutes") == 42)
check("baseUpdateMs 는 KST 자정 기준", js("StudyCore.baseUpdateMs(LOG)") == 1795791600000,
      js("StudyCore.baseUpdateMs(LOG)"))

# ---------------------------------------------------------------- 10-D. D-Day 동기화
section("10-D. 시험 D-Day 동기화 (Supabase payload)")
check("payload 에 시험일이 들어간다",
      js_json("StudyCore.buildSyncPayload(LOG, { entries: {}, monthlyGoals: {}, briefingsByDate: {}, resetAt: 0, exam: { date: '2027-03-07', label: '소방기술사', at: 1 } })")["exam"]["date"] == "2027-03-07")
check("서버 payload 의 시험일을 읽는다",
      js("StudyCore.normalizeSyncPayload({ exam: { date: '2027-03-07', label: ' 소방 기술사 ', at: 5 } }).exam.label") == "소방 기술사",
      js("StudyCore.normalizeSyncPayload({ exam: { date: '2027-03-07', label: ' 소방 기술사 ', at: 5 } }).exam.label"))
check("잘못된 서버 시험일은 버린다", js("StudyCore.normalizeSyncPayload({ exam: { date: 'nope' } }).exam") is None)

exam_local = js_json("StudyCore.mergeSyncState(LOG, { entries: {}, exam: { date: '2027-03-07', label: '소방기술사', at: %d } }, null)" % NEW_AT)
check("서버가 비어도 이 기기의 시험일 유지", exam_local["exam"]["date"] == "2027-03-07", exam_local["exam"])
exam_remote = js_json("StudyCore.mergeSyncState(LOG, { entries: {}, exam: { date: '2027-03-07', label: 'A', at: %d } }, { exam: { date: '2027-04-11', label: 'B', at: %d } })" % (OLD_AT, NEW_AT))
check("다른 기기의 더 새 시험일이 이긴다", exam_remote["exam"]["date"] == "2027-04-11", exam_remote["exam"])
exam_reset = js_json("StudyCore.mergeSyncState(LOG, { entries: {}, exam: { date: '2027-03-07', at: %d } }, { resetAt: %d })" % (OLD_AT, NEW_AT))
check("전체 되돌리기는 오래된 시험일도 지운다", exam_reset["exam"] is None, exam_reset["exam"])

ctx.eval("var LOGX = JSON.parse(JSON.stringify(LOG)); LOGX.exam = { date: '2027-04-11', label: '공식' };")
exam_official = js_json("StudyCore.mergeSyncState(LOGX, { entries: {}, exam: { date: '2027-03-07', label: '지난수정', at: %d } }, null)" % OLD_AT)
check("공식 JSON 시험일이 더 새로우면 그 수정은 버린다", exam_official["exam"] is None, exam_official["exam"])
exam_same = js_json("StudyCore.mergeSyncState(LOGX, { entries: {}, exam: { date: '2027-04-11', label: '공식', at: %d } }, null)" % NEW_AT)
check("공식 시험일과 같은 값은 다시 저장하지 않는다", exam_same["exam"] is None, exam_same["exam"])

# ---------------------------------------------------------------- 10-E. AI 분석 요청 신호
section("10-E. 🤖 AI 분석 요청 신호 · appliedSessions 보존")
AR_AT = 1796400000000      # 2026-12-05 무렵(테스트 고정값)
AR_OLD = AR_AT - 600000

ar_norm = js_json("StudyCore.normalizeSyncPayload({ analysisRequest: { date: '2026-12-04', requestedAt: %d, status: ' Pending ' } })" % AR_AT)
check("서버 payload 의 analysisRequest 를 읽는다",
      (ar_norm.get("analysisRequest") or {}).get("date") == "2026-12-04" and
      (ar_norm.get("analysisRequest") or {}).get("status") == "pending", ar_norm.get("analysisRequest"))
check("요청 시각 보존", (ar_norm.get("analysisRequest") or {}).get("requestedAt") == AR_AT, ar_norm.get("analysisRequest"))
check("날짜가 잘못된 요청은 버린다", js("StudyCore.normalizeSyncPayload({ analysisRequest: { date: 'nope', requestedAt: 1, status: 'pending' } }).analysisRequest") is None)
check("상태가 없는 요청은 버린다", js("StudyCore.normalizeSyncPayload({ analysisRequest: { date: '2026-12-04' } }).analysisRequest") is None)
check("모르는 키(handledAt)도 함께 보존",
      js_json("StudyCore.normalizeAnalysisRequest({ date: '2026-12-04', requestedAt: 1, status: 'done', handledAt: 5 })").get("handledAt") == 5)
check("대기 판정 helper",
      js("StudyCore.analysisRequestPending({ date: '2026-12-04', requestedAt: 1, status: 'pending' })") is True and
      js("StudyCore.analysisRequestPending({ date: '2026-12-04', requestedAt: 1, status: 'done' })") is False)

keep = js_json("StudyCore.mergeSyncState(LOG, { entries: {}, analysisRequest: { date: '2026-12-04', requestedAt: %d, status: 'pending' } }, null)" % AR_AT)
check("서버 행이 없으면 이 기기의 요청을 유지", (keep.get("analysisRequest") or {}).get("status") == "pending", keep.get("analysisRequest"))

cleared = js_json("StudyCore.mergeSyncState(LOG, { entries: {}, analysisRequest: { date: '2026-12-04', requestedAt: %d, status: 'pending' } }, { entries: {}, monthlyGoals: {} })" % AR_AT)
check("서버가 요청을 지웠으면 로컬 대기도 지운다", cleared.get("analysisRequest") is None, cleared.get("analysisRequest"))

done = js_json("StudyCore.mergeSyncState(LOG, { entries: {}, analysisRequest: { date: '2026-12-04', requestedAt: %d, status: 'pending' } }, { entries: {}, analysisRequest: { date: '2026-12-04', requestedAt: %d, status: 'done' } })" % (AR_AT, AR_AT))
check("같은 요청이 처리되면 done 이 이긴다(대기 되살리지 않음)", (done.get("analysisRequest") or {}).get("status") == "done", done.get("analysisRequest"))

newer = js_json("StudyCore.mergeSyncState(LOG, { entries: {}, analysisRequest: { date: '2026-12-03', requestedAt: %d, status: 'pending' } }, { entries: {}, analysisRequest: { date: '2026-12-04', requestedAt: %d, status: 'pending' } })" % (AR_OLD, AR_AT))
check("더 나중 요청이 이긴다", (newer.get("analysisRequest") or {}).get("date") == "2026-12-04", newer.get("analysisRequest"))

payload_ar = js_json("StudyCore.buildSyncPayload(LOG, { entries: {}, monthlyGoals: {}, briefingsByDate: {}, resetAt: 0, analysisRequest: { date: '2026-12-04', requestedAt: %d, status: 'pending' }, appliedSessions: { 'abc-1': { day: '2026-12-04', minutes: 16, at: %d } } })" % (AR_AT, AR_AT))
check("buildSyncPayload 가 analysisRequest 를 싣는다", (payload_ar.get("analysisRequest") or {}).get("status") == "pending", payload_ar.get("analysisRequest"))
check("buildSyncPayload 가 appliedSessions 를 보존한다", (payload_ar.get("appliedSessions") or {}).get("abc-1", {}).get("minutes") == 16, payload_ar.get("appliedSessions"))

sess = js_json("StudyCore.mergeSyncState(LOG, { entries: {}, appliedSessions: { 's1': { day: '2026-12-03', minutes: 17, at: 5 } } }, { entries: {}, appliedSessions: { 's2': { day: '2026-12-04', minutes: 6, at: 9 } } })")
check("appliedSessions 는 서버·로컬을 합쳐 보존",
      sess["appliedSessions"].get("s1", {}).get("minutes") == 17 and sess["appliedSessions"].get("s2", {}).get("minutes") == 6,
      sess["appliedSessions"])
check("형식이 깨진 appliedSessions 항목은 버린다",
      js_json("StudyCore.normalizeAppliedSessions({ 'ok-1': { day: '2026-12-04', minutes: 3, at: 1 }, 'bad': { day: 'nope', minutes: 3 } })") == {"ok-1": {"day": "2026-12-04", "minutes": 3, "at": 1}})

# ---------------------------------------------------------------- 11. 기록 없는 달
section("11. 기록 없는 달(2026-12) 보기")
s12 = js_json("StudyCore.computeStats(LOG, '2026-12', '2026-11-28')")
check("12월 기록일 0일", s12["recordedDays"] == 0)
check("12월 누적 0분 · 최고일 없음", s12["totalMinutes"] == 0 and s12["bestDay"] is None)
check("12월 달성률 0%", s12["achievedPct"] == 0)
check("12월 목표 5100분(85시간)", s12["goalMinutes"] == 5100, s12["goalMinutes"])
check("12월 남은 날 31일 · 하루 165분 필요", s12["daysLeft"] == 31 and s12["neededPerDay"] == 165,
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
var __syncRows = [];      // 서버에 이미 있는 행(시나리오에서 바꾼다)
var __syncPushed = [];    // 이 브라우저가 올린 payload
var __timers = [];        // setTimeout 콜백을 모아 두고 테스트에서 직접 실행
function __fetchStub(url, opts) {
  var u = String(url || '');
  var method = (opts && opts.method) || 'GET';
  if (u.indexOf('quiz_sync') >= 0) {
    if (method === 'POST') {
      try { __syncPushed.push(JSON.parse(opts.body)); } catch (e) {}
      return Promise.resolve({ ok: true, json: function () {
        return Promise.resolve([{ sync_key: 'yooninsu1_study_tracker_v1', updated_at: '2026-11-28T12:00:00+00:00' }]); } });
    }
    return Promise.resolve({ ok: true, json: function () { return Promise.resolve(__syncRows); } });
  }
  return Promise.resolve({ ok: true, json: function () { return Promise.resolve(LOG); } });
}
var window = {
  StudyCore: StudyCore,
  StudyCharts: StudyCharts,
  localStorage: (function () { var s = {}; return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(s, k) ? s[k] : null; },
      setItem: function (k, v) { s[k] = String(v); },
      removeItem: function (k) { delete s[k]; } }; })(),
  fetch: __fetchStub,
  addEventListener: function () {},
  setTimeout: function (fn) { __timers.push(fn); return __timers.length; },
  clearTimeout: function () {},
  setInterval: function () { return 0; },
  clearInterval: function () {},
  confirm: function () { return false; }
};
window.window = window;
var fetch = __fetchStub;
var setTimeout = window.setTimeout;
var clearTimeout = window.clearTimeout;
function __drainTimers() {
  for (var i = 0; i < 50; i++) {
    var fn = __timers.shift();
    if (!fn) { return; }
    fn();
  }
}
var URL = { createObjectURL: function () { return "blob:x"; }, revokeObjectURL: function () {} };
var Blob = function () {};
"""
ctx.eval(shim)
ctx.eval(SYNC_PATH.read_text(encoding="utf-8"))
ctx.eval("window.StudySync = StudySync;")
ctx.eval(APP_PATH.read_text(encoding="utf-8"))
# fetch -> Promise 체인 실행
for _ in range(50):
    if not ctx.execute_pending_job():
        break

hero = ctx.eval("document.getElementById('heroTotal').textContent")
check("히어로 총 공부시간 '50시간 4분'", hero == "50시간 4분", hero)
check("히어로 달성률 '달성률 83.4%'", ctx.eval("document.getElementById('heroPct').textContent") == "달성률 83.4%",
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
check("브리핑 문단 렌더", brief.count("<p>") >= 4, brief.count("<p>"))
check("브리핑 숫자 실제 통계와 일치", "50시간 4분" in brief)

# 날짜별 브리핑: 기본은 마지막 기록일(11/27), 달력 날짜 선택에 따라 바뀐다
b_file = ctx.eval("document.getElementById('briefingFile').textContent")
b_meta = ctx.eval("document.getElementById('briefingMeta').textContent")
b_info = ctx.eval("document.getElementById('briefingInfo').textContent")
check("기본 브리핑은 마지막 기록일(11월 27일)", "11월 27일" in b_file, b_file)
check("브리핑 배지에 날짜·저장 표시", "11월 27일" in b_meta and "저장된 브리핑" in b_meta, b_meta)
check("브리핑 정보줄에 그날 시간·누적", "이날 1시간" in b_info and "누적 50시간 4분" in b_info, b_info)
check("브리핑 저장 문장 안내", "briefingsByDate" in ctx.eval("document.getElementById('briefingNote').textContent"))
check("달력 기본 선택이 11/27", "day--selected" in cal and 'data-date="2026-11-27"' in cal)
check("달력에 일/토 색 구분 클래스", "day--sun" in cal and "day--sat" in cal)

# 동기화: 서버가 비었으면 한 번 올라간다
check("sync_key = yooninsu1_study_tracker_v1", ctx.eval("StudySync.SYNC_KEY") == "yooninsu1_study_tracker_v1")
check("Supabase REST 엔드포인트", ctx.eval("StudySync.ENDPOINT").endswith("/rest/v1/quiz_sync"), ctx.eval("StudySync.ENDPOINT"))
check("상단 동기화 배지 '☁️ 동기화됨'", ctx.eval("document.getElementById('syncStatus').textContent") == "☁️ 동기화됨",
      ctx.eval("document.getElementById('syncStatus').textContent"))
check("데이터 관리에 동기화 상태 줄", "동기화됨" in ctx.eval("document.getElementById('syncNote').textContent"),
      ctx.eval("document.getElementById('syncNote').textContent"))
pushed = json.loads(ctx.eval("JSON.stringify(__syncPushed)"))
check("서버가 빈 경우 첫 동기화에서 1회 업로드", len(pushed) == 1, len(pushed))
if pushed:
    row = pushed[0][0]
    check("업로드 sync_key", row.get("sync_key") == "yooninsu1_study_tracker_v1", row.get("sync_key"))
    check("업로드 payload 필드", set((row.get("payload") or {}).keys()) >= {"entries", "monthlyGoals", "briefingsByDate", "baseUpdatedAt"},
          sorted((row.get("payload") or {}).keys()))
    check("업로드 payload 에 21일 브리핑 포함", len((row.get("payload") or {}).get("briefingsByDate") or {}) >= 21,
          len((row.get("payload") or {}).get("briefingsByDate") or {}))

check("목표 입력칸 기본 60", ctx.eval("document.getElementById('goalHours').value") == "60",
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

# ---------------------------------------------------------------- 13-B. 다른 기기 기록을 받는 경우
section("13-B. 다른 기기(Supabase) 기록 병합 후 화면")
ctx.eval("""
__syncRows = [{ sync_key: 'yooninsu1_study_tracker_v1', updated_at: '2026-11-28T12:01:00+00:00',
  payload: { baseUpdatedAt: '2026-11-27', resetAt: 0,
    entries: { '2026-11-29': { minutes: 120, at: __fixedNow } },
    monthlyGoals: { '2026-11': { minutes: 5400, at: __fixedNow } },
    briefingsByDate: {} } }];
""")
ctx.eval(APP_PATH.read_text(encoding="utf-8"))
for _ in range(50):
    if not ctx.execute_pending_job():
        break
hero2 = ctx.eval("document.getElementById('heroTotal').textContent")
check("다른 기기의 11/29 120분을 받아 총 52시간 4분", hero2 == "52시간 4분", hero2)
check("다른 기기의 목표 변경(90시간) 반영", ctx.eval("document.getElementById('heroGoal').textContent") == "90시간",
      ctx.eval("document.getElementById('heroGoal').textContent"))
cal2 = ctx.eval("document.getElementById('calendar').innerHTML")
check("달력에 11/29 기록 표시", 'data-date="2026-11-29"' in cal2 and "2:00" in cal2)
stored = json.loads(ctx.eval("window.localStorage.getItem('study-tracker:v1:days')"))
check("병합 결과를 localStorage 에도 저장", isinstance(stored, dict) and stored.get("2026-11-29", {}).get("minutes") == 120, stored)
check("병합 후에도 배지 '☁️ 동기화됨'", ctx.eval("document.getElementById('syncStatus').textContent") == "☁️ 동기화됨",
      ctx.eval("document.getElementById('syncStatus').textContent"))
ctx.eval("__syncRows = [];")

# ---------------------------------------------------------------- 13-C. 새 기능 화면
section("13-C. 새 기능 화면 (D-Day · 스톱워치 · 업적 · 요일 패턴)")


def drain(rounds=8):
    for _ in range(rounds):
        ctx.eval("__drainTimers();")
        for _ in range(60):
            if not ctx.execute_pending_job():
                break


ctx.eval("""
window.localStorage.removeItem('study-tracker:v1:days');
window.localStorage.removeItem('study-tracker:v1:goals');
window.localStorage.removeItem('study-tracker:v1:meta');
window.localStorage.removeItem('study-tracker:v1:exam');
window.localStorage.removeItem('study-tracker:v1:stopwatch');
__syncRows = []; __syncPushed = []; __timers = [];
""")
ctx.eval(APP_PATH.read_text(encoding="utf-8"))
ctx.eval("var StudyTracker = window.StudyTracker;")
drain(2)

check("새로 열면 총 공부시간 50시간 4분", ctx.eval("document.getElementById('heroTotal').textContent") == "50시간 4분",
      ctx.eval("document.getElementById('heroTotal').textContent"))
check("시험일 미설정 배지 D-?", ctx.eval("document.getElementById('heroDdayValue').textContent") == "D-?",
      ctx.eval("document.getElementById('heroDdayValue').textContent"))
check("시험일 미설정이면 흐린 배지(is-empty)", "is-empty" in ctx.eval("document.getElementById('heroDday').className"),
      ctx.eval("document.getElementById('heroDday').className"))
check("시험일 안내 '시험일 미설정'", "시험일 미설정" in ctx.eval("document.getElementById('heroDdayDate').textContent"))

bg = ctx.eval("document.getElementById('badgeGrid').innerHTML")
check("업적 배지 카드 10개", bg.count('<article class="badge ') == 10, bg.count('<article class="badge '))
check("달성 배지 6개 표시", bg.count("is-earned") == 6, bg.count("is-earned"))
check("업적 요약 '6 / 10 달성'", ctx.eval("document.getElementById('badgeSummary').textContent").startswith("6 / 10 달성"),
      ctx.eval("document.getElementById('badgeSummary').textContent"))
check("업적 요약에 다음 목표", "25일 출석" in ctx.eval("document.getElementById('badgeSummary').textContent"))
check("배지 이름·진행도 렌더", "누적 50시간" in bg and "50시간 4분 / 50시간" in bg)
check("배지마다 누적 스코프 표시", bg.count('class="badge__scope"') == 10, bg.count('class="badge__scope"'))
check("전체 누적 요약 표시", ctx.eval("document.getElementById('badgeScopeTotal').textContent") == "21일 · 50시간 4분",
      ctx.eval("document.getElementById('badgeScopeTotal').textContent"))
check("이번 달 요약 표시", ctx.eval("document.getElementById('badgeScopeMonth').textContent") == "21일 · 50시간 4분",
      ctx.eval("document.getElementById('badgeScopeMonth').textContent"))
check("이번 달 목표 진행 표시", "월간 목표 83.4%" in ctx.eval("document.getElementById('badgeScopeMonthGoal').textContent"),
      ctx.eval("document.getElementById('badgeScopeMonthGoal').textContent"))
policy_text = re.sub(r"<[^>]+>", "", HTML_PATH.read_text(encoding="utf-8"))
check("업적 정책 문구에 '전체 기록 누적'·'초기화'",
      "전체 기록 누적" in policy_text and "매달 초기화되지 않습니다" in policy_text)

wchart = ctx.eval("document.getElementById('weekdayChart').innerHTML")
check("요일 패턴 차트 렌더", "chart--weekday" in wchart and wchart.count('class="wb ') == 7, wchart.count('class="wb '))
check("요일 안내 문구", "가장 많이 앉는 날은 일요일" in ctx.eval("document.getElementById('weekdayInsight').textContent"),
      ctx.eval("document.getElementById('weekdayInsight').textContent"))
check("스톱워치 초기 00:00", ctx.eval("document.getElementById('swTime').textContent") == "00:00")
check("오늘 기록 줄에 날짜·기록", "11월 28일" in ctx.eval("document.getElementById('swToday').textContent"),
      ctx.eval("document.getElementById('swToday').textContent"))

# 목표 패널: 상향 폭 · 페이스 분석 · 추천 목표 · 다음 달 안내
check("목표 추세 줄에 '지난 목표 50시간보다 +10시간'",
      "지난 목표 50시간보다 +10시간" in ctx.eval("document.getElementById('goalTrend').textContent"),
      ctx.eval("document.getElementById('goalTrend').textContent"))
check("최근 7일 페이스 '하루 1시간 43분'",
      ctx.eval("document.getElementById('goalPaceWeek').textContent") == "하루 1시간 43분",
      ctx.eval("document.getElementById('goalPaceWeek').textContent"))
check("기록일 평균 '하루 2시간 23분'",
      ctx.eval("document.getElementById('goalPaceAvg').textContent") == "하루 2시간 23분",
      ctx.eval("document.getElementById('goalPaceAvg').textContent"))
check("추천 목표 칸 '60시간'", ctx.eval("document.getElementById('goalRecommend').textContent") == "60시간",
      ctx.eval("document.getElementById('goalRecommend').textContent"))
check("11월은 추천=목표라 적용 버튼 숨김", ctx.eval("document.getElementById('applyGoal').hidden") is True)
check("추천 근거 문구에 지금 페이스 +20%·남은 3일·최근 7일 기록일",
      "남은 3일" in ctx.eval("document.getElementById('goalWhy').textContent") and
      "+20%" in ctx.eval("document.getElementById('goalWhy').textContent") and
      "최근 7일 중 6일 기록" in ctx.eval("document.getElementById('goalWhy').textContent") and
      "58시간 39분" in ctx.eval("document.getElementById('goalWhy').textContent"),
      ctx.eval("document.getElementById('goalWhy').textContent"))
check("다음 달 안내 '2026년 12월 목표는 85시간 · +25시간 · 하루 2시간 45분'",
      "2026년 12월 목표는 85시간" in ctx.eval("document.getElementById('goalNext').textContent") and
      "+25시간" in ctx.eval("document.getElementById('goalNext').textContent") and
      "하루 2시간 45분" in ctx.eval("document.getElementById('goalNext').textContent"),
      ctx.eval("document.getElementById('goalNext').textContent"))

ctx.eval("StudyTracker.state.monthKey = '2026-12'; StudyTracker.refresh();")
check("12월 화면에서 적용 버튼 '추천 90시간 적용' 노출",
      ctx.eval("document.getElementById('applyGoal').hidden") is False and
      ctx.eval("document.getElementById('applyGoal').textContent") == "추천 90시간 적용",
      ctx.eval("document.getElementById('applyGoal').textContent"))
check("12월 화면 추천 칸 90시간 · 상향 강조 클래스",
      ctx.eval("document.getElementById('goalRecommend').textContent") == "90시간" and
      "goal-plan__value--up" in ctx.eval("document.getElementById('goalRecommend').className"),
      ctx.eval("document.getElementById('goalRecommend').className"))
ctx.eval("StudyTracker.state.goals['2026-12'] = { minutes: 5400, at: Date.now() }; StudyTracker.refresh();")
check("추천 적용 후 12월 목표 90시간 반영", ctx.eval("document.getElementById('heroGoal').textContent") == "90시간",
      ctx.eval("document.getElementById('heroGoal').textContent"))
check("목표가 추천과 같아지면 적용 버튼 다시 숨김", ctx.eval("document.getElementById('applyGoal').hidden") is True)
ctx.eval("delete StudyTracker.state.goals['2026-12']; window.localStorage.removeItem('study-tracker:v1:goals');")
ctx.eval("StudyTracker.state.monthKey = '2026-11'; StudyTracker.refresh();")
check("11월로 돌아오면 목표 60시간", ctx.eval("document.getElementById('heroGoal').textContent") == "60시간",
      ctx.eval("document.getElementById('heroGoal').textContent"))

ctx.eval("StudyTracker.state.goals['2026-11'] = { minutes: 6000, at: Date.now() }; StudyTracker.refresh();")
check("웹에서 목표를 100시간으로 올려 둔 경우 추세 줄이 100시간을 보여 준다",
      "100시간" in ctx.eval("document.getElementById('goalTrend').textContent"),
      ctx.eval("document.getElementById('goalTrend').textContent"))
check("그때 추천 칸은 분석값 60시간 · 적용 버튼 숨김",
      ctx.eval("document.getElementById('goalRecommend').textContent") == "60시간" and
      ctx.eval("document.getElementById('applyGoal').hidden") is True,
      ctx.eval("document.getElementById('goalRecommend').textContent"))
check("근거 문구가 '지금 목표(100시간)가 그보다 높으니'로 이어진다",
      "지금 목표(100시간)가 그보다 높으니" in ctx.eval("document.getElementById('goalWhy').textContent"),
      ctx.eval("document.getElementById('goalWhy').textContent"))
ctx.eval("delete StudyTracker.state.goals['2026-11']; window.localStorage.removeItem('study-tracker:v1:goals'); StudyTracker.refresh();")
check("되돌리면 다시 11월 목표 60시간", ctx.eval("document.getElementById('heroGoal').textContent") == "60시간",
      ctx.eval("document.getElementById('heroGoal').textContent"))

# 시험일 저장 → 상단 배지·패널·localStorage·동기화 payload
exam_set = js_json("StudyTracker.setExam('2027-03-07', '  소방기술사   실기 ')")
drain(3)
check("시험일 저장 결과 D-99", exam_set["text"] == "D-99" and exam_set["date"] == "2027-03-07", exam_set)
check("저장 후 상단 배지 D-99", ctx.eval("document.getElementById('heroDdayValue').textContent") == "D-99",
      ctx.eval("document.getElementById('heroDdayValue').textContent"))
check("상단 배지에 시험 이름·날짜", "소방기술사 실기" in ctx.eval("document.getElementById('heroDdayDate').textContent") and
      "3월 7일" in ctx.eval("document.getElementById('heroDdayDate').textContent"),
      ctx.eval("document.getElementById('heroDdayDate').textContent"))
check("상단 배지 is-empty 해제", "is-empty" not in ctx.eval("document.getElementById('heroDday').className"),
      ctx.eval("document.getElementById('heroDday').className"))
check("D-Day 패널도 D-99", ctx.eval("document.getElementById('examDday').textContent") == "D-99")
check("D-Day 패널 날짜 표기", "2027년 3월 7일" in ctx.eval("document.getElementById('examDateText').textContent"),
      ctx.eval("document.getElementById('examDateText').textContent"))
check("D-Day 예상치 문구", "시험까지 99일" in ctx.eval("document.getElementById('examNote').textContent"),
      ctx.eval("document.getElementById('examNote').textContent"))
stored_exam = json.loads(ctx.eval("window.localStorage.getItem('study-tracker:v1:exam')"))
check("시험일이 localStorage 에 저장", stored_exam.get("date") == "2027-03-07" and stored_exam.get("label") == "소방기술사 실기", stored_exam)
pushed_exam = [p for p in json.loads(ctx.eval("JSON.stringify(__syncPushed)"))]
last_payload = pushed_exam[-1][0].get("payload", {}) if pushed_exam else {}
check("시험일이 Supabase payload 로 올라간다", (last_payload.get("exam") or {}).get("date") == "2027-03-07", last_payload.get("exam"))
check("payload 시험일 라벨 공백 정리", (last_payload.get("exam") or {}).get("label") == "소방기술사 실기", (last_payload.get("exam") or {}).get("label"))

# 스톱워치 2분 5초 → '오늘 기록에 추가' = 2분만 더해지고 5초는 남는다
ctx.eval("StudyTracker.state.sw.accumulatedMs = 125000; StudyTracker.state.sw.running = false; StudyTracker.state.sw.startedAt = 0; StudyTracker.refresh();")
check("스톱워치 2분 5초 표시", ctx.eval("document.getElementById('swTime').textContent") == "02:05",
      ctx.eval("document.getElementById('swTime').textContent"))
ctx.eval("StudyTracker.addStopwatchToToday();")
drain(2)
check("추가 후 오늘 기록 2분", "기록 2분" in ctx.eval("document.getElementById('swToday').textContent"),
      ctx.eval("document.getElementById('swToday').textContent"))
check("추가 후 남은 시간 00:05", ctx.eval("document.getElementById('swTime').textContent") == "00:05",
      ctx.eval("document.getElementById('swTime').textContent"))
check("추가 후 히어로 50시간 6분", ctx.eval("document.getElementById('heroTotal').textContent") == "50시간 6분",
      ctx.eval("document.getElementById('heroTotal').textContent"))
check("스톱워치 2분 추가 후에도 초는 안 버려진다", ctx.eval("StudyTracker.elapsedMs()") == 5000, ctx.eval("StudyTracker.elapsedMs()"))

ctx.eval("StudyTracker.addMinutesToToday(25);")
drain(3)
check("25분 더하면 히어로 50시간 31분", ctx.eval("document.getElementById('heroTotal').textContent") == "50시간 31분",
      ctx.eval("document.getElementById('heroTotal').textContent"))
stored_days = json.loads(ctx.eval("window.localStorage.getItem('study-tracker:v1:days')"))
check("오늘(11/28) 27분이 localStorage 에 저장", stored_days.get("2026-11-28", {}).get("minutes") == 27, stored_days.get("2026-11-28"))
cal_new = ctx.eval("document.getElementById('calendar').innerHTML")
check("달력 11/28 칸에 0:27 표시", "0:27" in cal_new, cal_new[:80])
pushed2 = json.loads(ctx.eval("JSON.stringify(__syncPushed)"))
payload2 = pushed2[-1][0].get("payload", {}) if pushed2 else {}
check("27분이 Supabase payload entries 에 들어간다", (payload2.get("entries") or {}).get("2026-11-28", {}).get("minutes") == 27,
      (payload2.get("entries") or {}).get("2026-11-28"))

# 탭 전환
ctx.eval("StudyTracker.setTab('exam');")
check("D-Day 탭 선택 시 패널 전환", ctx.eval("document.getElementById('panelExam').hidden") is False and
      ctx.eval("document.getElementById('panelStopwatch').hidden") is True)
check("탭 aria-selected 갱신", ctx.eval("document.getElementById('tabExam').getAttribute('aria-selected')") == "true" and
      ctx.eval("document.getElementById('tabStopwatch').getAttribute('aria-selected')") == "false")
ctx.eval("StudyTracker.setTab('stopwatch');")
check("스톱워치 탭으로 되돌아오기", ctx.eval("document.getElementById('panelStopwatch').hidden") is False and
      ctx.eval("document.getElementById('panelExam').hidden") is True)

# ---------------------------------------------------------------- 13-D. AI 분석 요청 버튼
section("13-D. 🤖 AI 분석 요청 버튼 (머꽁 5분 감시 신호)")
SERVER_AR = {
    "baseUpdatedAt": "2026-11-28", "pushedAt": 1796344494351, "resetAt": 1795872000000,
    "entries": {"2026-12-04": {"minutes": 33, "at": 1796344493639}},
    "monthlyGoals": {},
    "exam": {"date": "2027-05-22", "label": "제142회 소방기술사 필기", "at": 1796297295301},
    "appliedSessions": {"41fdee79-6a0f-41ed-9505-e037395a5da7": {"day": "2026-12-03", "minutes": 17, "at": 1796304871906}},
    "briefingsByDate": {"2026-12-04": {"title": "[공부갤] 12월 4일 근황.txt", "asOf": "2026-12-04", "paragraphs": ["12월 4일 33분."]}},
}


def server_row(payload, stamp="2026-12-05T08:00:00+00:00"):
    return [{"sync_key": "yooninsu1_study_tracker_v1", "updated_at": stamp, "payload": payload}]


html_src = HTML_PATH.read_text(encoding="utf-8")
check("브리핑 카드에 '🤖 AI 분석 요청' 버튼", 'id="requestAnalysis"' in html_src and "🤖 AI 분석 요청" in html_src)
check("버튼 아래 안내 문구 자리", 'id="analysisNote"' in html_src)

ctx.eval("__timers = []; __syncPushed = []; __syncRows = %s;" % json.dumps(server_row(SERVER_AR), ensure_ascii=False))
ctx.eval(APP_PATH.read_text(encoding="utf-8"))
ctx.eval("var StudyTracker = window.StudyTracker;")
drain(2)

check("버튼 초기 라벨 '🤖 AI 분석 요청'",
      ctx.eval("document.getElementById('requestAnalysis').textContent") == "🤖 AI 분석 요청",
      ctx.eval("document.getElementById('requestAnalysis').textContent"))
check("버튼 초기에는 누를 수 있다", ctx.eval("document.getElementById('requestAnalysis').disabled") is False)
selected = ctx.eval("StudyTracker.state.selectedDate")

ctx.eval("__syncPushed = []; StudyTracker.requestAnalysis();")
drain(3)
reqs = [p for p in json.loads(ctx.eval("JSON.stringify(__syncPushed)"))
        if isinstance(p, list) and p and (p[0].get("payload") or {}).get("analysisRequest")]
check("분석 요청 1건을 서버에 저장", len(reqs) == 1, len(reqs))
if reqs:
    body = reqs[0][0]["payload"]
    ar = body.get("analysisRequest") or {}
    check("요청 날짜 = 선택한 날짜", ar.get("date") == selected, (ar.get("date"), selected))
    check("상태 pending · 요청 시각 기록", ar.get("status") == "pending" and ar.get("requestedAt", 0) > 0, ar)
    check("기존 entries 보존", (body.get("entries") or {}).get("2026-12-04", {}).get("minutes") == 33,
          body.get("entries"))
    check("기존 exam 보존", (body.get("exam") or {}).get("date") == "2027-05-22", body.get("exam"))
    check("기존 briefingsByDate 보존", "2026-12-04" in (body.get("briefingsByDate") or {}), body.get("briefingsByDate"))
    check("appliedSessions 보존",
          (body.get("appliedSessions") or {}).get("41fdee79-6a0f-41ed-9505-e037395a5da7", {}).get("minutes") == 17,
          body.get("appliedSessions"))
    check("resetAt·baseUpdatedAt 보존", body.get("resetAt") == 1795872000000 and body.get("baseUpdatedAt") == "2026-11-28",
          (body.get("resetAt"), body.get("baseUpdatedAt")))
else:
    body = {}

check("저장 직후 버튼 '✅ 분석 요청됨 (최대 5분 내 반영)'",
      ctx.eval("document.getElementById('requestAnalysis').textContent") == "✅ 분석 요청됨 (최대 5분 내 반영)",
      ctx.eval("document.getElementById('requestAnalysis').textContent"))
check("저장 직후 버튼 비활성(중복 요청 방지)", ctx.eval("document.getElementById('requestAnalysis').disabled") is True)
check("하단 안내에 '5분' 안내", "5분" in ctx.eval("document.getElementById('analysisNote').textContent"),
      ctx.eval("document.getElementById('analysisNote').textContent"))

# 새로고침: 서버에 pending 이 남아 있으면 대기 상태가 그대로 보인다
ctx.eval("__timers = []; __syncPushed = []; __syncRows = %s;"
         % json.dumps(server_row(body), ensure_ascii=False))
ctx.eval(APP_PATH.read_text(encoding="utf-8"))
ctx.eval("var StudyTracker = window.StudyTracker;")
drain(2)
check("새로고침 후에도 대기 신호를 받아 둔다", ctx.eval("StudyCore.analysisRequestPending(StudyTracker.state.analysisRequest)") is True,
      ctx.eval("JSON.stringify(StudyTracker.state.analysisRequest)"))
req_date = (body.get("analysisRequest") or {}).get("date") or "2026-11-28"
ctx.eval("StudyTracker.state.monthKey = '2026-11'; StudyTracker.state.selectedDate = '%s'; StudyTracker.refresh();" % req_date)
check("새로고침 후에도 대기 상태 표시",
      ctx.eval("document.getElementById('requestAnalysis').textContent").startswith("⏳ 분석 대기 중"),
      ctx.eval("document.getElementById('requestAnalysis').textContent"))
check("새로고침 후에도 버튼 비활성", ctx.eval("document.getElementById('requestAnalysis').disabled") is True)
check("대기 중에는 같은 요청을 다시 올리지 않는다",
      not [p for p in json.loads(ctx.eval("JSON.stringify(__syncPushed)"))
           if isinstance(p, list) and p and (p[0].get("payload") or {}).get("analysisRequest")],
      ctx.eval("JSON.stringify(__syncPushed)")[:120])

ctx.eval("StudyTracker.state.monthKey = '2026-12'; StudyTracker.state.selectedDate = '2026-12-03'; StudyTracker.refresh();")
check("다른 날짜를 고르면 버튼은 다시 활성",
      ctx.eval("document.getElementById('requestAnalysis').textContent") == "🤖 AI 분석 요청" and
      ctx.eval("document.getElementById('requestAnalysis').disabled") is False,
      ctx.eval("document.getElementById('requestAnalysis').textContent"))
ctx.eval("StudyTracker.state.monthKey = '2026-11'; StudyTracker.state.selectedDate = '%s'; StudyTracker.refresh();" % req_date)
check("대기 중인 날짜로 돌아오면 다시 대기 표시",
      ctx.eval("document.getElementById('requestAnalysis').textContent").startswith("⏳ 분석 대기 중"),
      ctx.eval("document.getElementById('requestAnalysis').textContent"))

# ---------------------------------------------------------------- 13. 페이지·보안 정적 검사
section("14. index.html 배선 및 비밀정보 검사")
html = HTML_PATH.read_text(encoding="utf-8")
app_src = APP_PATH.read_text(encoding="utf-8")
assets = re.findall(r'(?:src|href)="([^"]+)"', html)
for asset in assets:
    if asset.startswith("http") or asset.startswith("#"):
        continue
    # 캐시 방지용 ?v=9 같은 꼬리표는 실제 파일 경로가 아니다
    check(f"참조 파일 존재: {asset}", (ROOT / asset.split("?")[0]).exists())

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
    # 인라인된 JS 문자열 안의 `src="' + u + '"` 같은 조각은 실제 참조가 아니다(build_standalone 과 같은 기준)
    local_refs = [m for m in re.findall(r'(?:src|href)="(?!#|https://)([^"]*)"', standalone)
                  if not re.search(r"['+$`\\]", m)]
    check("dist 에 로컬 참조 없음", not local_refs, local_refs[:3])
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
