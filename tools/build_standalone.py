#!/usr/bin/env python3
"""index.html + CSS/JS/데이터를 한 파일로 합칩니다 (폰에서 바로 열 수 있는 배포용).

    python3 tools/build_standalone.py   ->  dist/study-tracker.html

원본은 그대로 두고, 산출물만 갱신합니다. 외부 참조는 구글 폰트 하나뿐이라
오프라인(비행기 모드)에서도 기본 폰트로 동작합니다.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "index.html"
DST = ROOT / "dist" / "study-tracker.html"
CSS = ROOT / "assets" / "styles.css"
SCRIPTS = ["data/study-log.embed.js", "js/study-core.js", "js/study-charts.js", "js/study-sync.js", "js/study-app.js", "js/fx.js"]


def build() -> str:
    html = SRC.read_text(encoding="utf-8")

    css = CSS.read_text(encoding="utf-8")
    html = html.replace(
        '<link rel="stylesheet" href="assets/styles.css" />',
        "<style>\n" + css + "\n  </style>",
    )
    if "assets/styles.css" in html:
        raise SystemExit("styles.css link 를 찾지 못했습니다 (index.html 형식 확인)")

    fx_css = (ROOT / "assets" / "fx.css").read_text(encoding="utf-8")
    html = html.replace(
        '<link rel="stylesheet" href="assets/fx.css" />',
        "<style>\n" + fx_css + "\n  </style>",
    )
    if "assets/fx.css" in html:
        raise SystemExit("fx.css link 를 찾지 못했습니다 (index.html 형식 확인)")

    for rel in SCRIPTS:
        tag = f'<script src="{rel}"></script>'
        if tag not in html:
            raise SystemExit(f"script 태그를 찾지 못했습니다: {rel}")
        code = (ROOT / rel).read_text(encoding="utf-8")
        if "</script" in code.lower():
            raise SystemExit(f"{rel} 안에 </script> 문자열이 있어 인라인할 수 없습니다")
        html = html.replace(tag, "<script>\n" + code + "\n  </script>")

    html = html.replace(
        "<!DOCTYPE html>",
        "<!DOCTYPE html>\n<!-- 빌드 산출물: tools/build_standalone.py 로 생성. 원본은 index.html 등 -->",
        1,
    )
    leftover = re.findall(r'(?:src|href)="(?!https://)([^"#]+)"', html)
    if leftover:
        raise SystemExit(f"외부 참조가 남아 있습니다: {leftover}")
    return html


def main() -> int:
    html = build()
    DST.parent.mkdir(parents=True, exist_ok=True)
    DST.write_text(html, encoding="utf-8")
    print(f"wrote {DST.relative_to(ROOT)} ({len(html.encode('utf-8')):,} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
