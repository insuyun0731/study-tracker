#!/usr/bin/env python3
"""(개발용) 차트 SVG를 PNG로 뽑아 눈으로 확인하는 스크립트.
    python3 tests/render_preview.py [output_dir]

사이트의 CSS 클래스 스타일을 SVG 속성으로 풀어서 pymupdf로 래스터화합니다.
결과물은 검증 대상이 아니라 레이아웃 확인용 미리보기입니다.
"""
import json
import pathlib
import sys

import pymupdf
import quickjs

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/workspace/browser")
OUT.mkdir(parents=True, exist_ok=True)

DATA = json.loads((ROOT / "data" / "study-log.json").read_text(encoding="utf-8"))

ctx = quickjs.Context()
for path in ("js/study-core.js", "js/study-charts.js"):
    ctx.eval((ROOT / path).read_text(encoding="utf-8"))
ctx.eval("var LOG = " + json.dumps(DATA, ensure_ascii=False) + ";")

STYLE = {
    'class="bar bar--goal-met"': 'fill="#9DB394"',
    'class="bar bar--best"': 'fill="#6F4E37"',
    'class="bar"': 'fill="#C89877"',
    'class="empty-dot"': 'fill="none" stroke="#C4B2A0" stroke-width="1.2"',
    'class="grid-line"': 'stroke="#EEE1D1" stroke-width="1" stroke-dasharray="3 4"',
    'class="axis-line"': 'stroke="#DFCDB8" stroke-width="1"',
    'class="axis-label"': 'fill="#8A7565" font-size="10" font-family="Noto Sans CJK KR, sans-serif"',
    'class="bar-value"': 'fill="#6F4E37" font-size="10" font-weight="bold" font-family="Noto Sans CJK KR, sans-serif"',
    'class="today-line"': 'stroke="#A9784F" stroke-width="1" stroke-dasharray="2 3"',
    'class="today-label"': 'fill="#A9784F" font-size="9" font-family="Noto Sans CJK KR, sans-serif"',
    'class="area"': 'fill="#A9784F" fill-opacity="0.14"',
    'class="line"': 'fill="none" stroke="#6F4E37" stroke-width="2"',
    'class="line-dot"': 'fill="#FFFDF9" stroke="#6F4E37" stroke-width="1.6"',
    'class="goal-line"': 'stroke="#6F8F6A" stroke-width="1.4" stroke-dasharray="5 4"',
    'class="goal-label"': 'fill="#5C7A57" font-size="9.5" font-family="Noto Sans CJK KR, sans-serif"',
    'class="goal-tick"': 'stroke="#6F8F6A" stroke-width="2"',
    'class="label-chip"': 'fill="#FFFDF9" fill-opacity="0.94"',
    'class="avg-line"': 'stroke="#BFA98F" stroke-width="1" stroke-dasharray="4 4"',
    'class="avg-label"': 'fill="#9A8571" font-size="10" font-family="Noto Sans CJK KR, sans-serif"',
}


def inline(svg: str) -> str:
    for cls, attrs in STYLE.items():
        svg = svg.replace(cls, attrs)
    svg = svg.replace('<svg class="chart', '<svg xmlns="http://www.w3.org/2000/svg" class="chart', 1)
    return svg


def render(svg: str, name: str) -> None:
    path = OUT / f"{name}.svg"
    path.write_text(inline(svg), encoding="utf-8")
    doc = pymupdf.open(path)
    pix = doc[0].get_pixmap(dpi=200)
    png = OUT / f"{name}.png"
    pix.save(png)
    print(f"{png}  ({pix.width}x{pix.height})")


widths = {"mobile": 340, "desktop": 660}
for tag, w in widths.items():
    render(ctx.eval(f"StudyCharts.dailyBars(LOG, '2026-11', {{width: {w}, height: {230 if w > 520 else 190}, todayKey: '2026-11-28'}})"), f"daily-{tag}")
    render(ctx.eval(f"StudyCharts.cumulativeLine(LOG, '2026-11', {{width: {w}, height: {210 if w > 520 else 180}}})"), f"cumulative-{tag}")
    render(ctx.eval(f"StudyCharts.monthlyBars(LOG, {{width: {w}, height: {210 if w > 520 else 175}}})"), f"monthly-{tag}")
