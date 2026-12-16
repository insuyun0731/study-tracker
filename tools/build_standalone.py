#!/usr/bin/env python3
"""index.html + CSS/JS/데이터를 한 파일로 합칩니다 (폰에서 바로 열 수 있는 배포용).

    python3 tools/build_standalone.py   ->  dist/study-tracker.html

원본은 그대로 두고, 산출물만 갱신합니다. 외부 참조는 구글 폰트 하나뿐이라
오프라인(비행기 모드)에서도 기본 폰트로 동작합니다.
참조 주소에 캐시 방지용 ?v=9 같은 꼬리표가 붙어 있어도 그대로 인라인합니다.
"""
import base64
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "index.html"
DST = ROOT / "dist" / "study-tracker.html"
CSS = ROOT / "assets" / "styles.css"
SCRIPTS = ["assets/fx-icons.js", "data/study-log.embed.js", "js/study-core.js", "js/study-charts.js", "js/study-sync.js", "js/study-app.js", "js/fx.js"]


def inline_css(html: str, rel: str, css: str) -> str:
    """assets/x.css 또는 assets/x.css?v=9 형태의 link 를 인라인 style 로 바꾼다."""
    pat = re.compile(r'<link rel="stylesheet" href="' + re.escape(rel) + r'(?:\?[^"]*)?"\s*/?>')
    if not pat.search(html):
        raise SystemExit(f"{rel} link 를 찾지 못했습니다 (index.html 형식 확인)")
    return pat.sub(lambda _m: "<style>\n" + css + "\n  </style>", html, count=1)


def inline_script(html: str, rel: str, code: str) -> str:
    """script src 를 인라인 script 로 바꾼다. ?v= 꼬리표가 붙어 있어도 찾는다."""
    if "</script" in code.lower():
        raise SystemExit(f"{rel} 안에 </script> 문자열이 있어 인라인할 수 없습니다")
    pat = re.compile(r'<script src="' + re.escape(rel) + r'(?:\?[^"]*)?"></script>')
    if not pat.search(html):
        raise SystemExit(f"script 태그를 찾지 못했습니다: {rel}")
    return pat.sub(lambda _m: "<script>\n" + code + "\n  </script>", html, count=1)


def build() -> str:
    html = SRC.read_text(encoding="utf-8")

    html = inline_css(html, "assets/styles.css", CSS.read_text(encoding="utf-8"))
    html = inline_css(html, "assets/fx.css", (ROOT / "assets" / "fx.css").read_text(encoding="utf-8"))
    html = inline_css(html, "assets/dark.css", (ROOT / "assets" / "dark.css").read_text(encoding="utf-8"))
    # 2026-12-11 — 소방패스 머리말과 같은 톤(unify.css). dark.css 뒤에 와야 한다.
    html = inline_css(html, "assets/unify.css", (ROOT / "assets" / "unify.css").read_text(encoding="utf-8"))

    # 머리말 방패 불꽃 로고 — 단일 파일에서도 보이게 data URI 로 심는다
    icon = ROOT / "assets" / "icon-192.png"
    if icon.exists() and 'src="assets/icon-192.png"' in html:
        b64 = base64.b64encode(icon.read_bytes()).decode("ascii")
        html = html.replace('src="assets/icon-192.png"', 'src="data:image/png;base64,' + b64 + '"')

    for rel in SCRIPTS:
        html = inline_script(html, rel, (ROOT / rel).read_text(encoding="utf-8"))

    html = html.replace(
        "<!DOCTYPE html>",
        "<!DOCTYPE html>\n<!-- 빌드 산출물: tools/build_standalone.py 로 생성. 원본은 index.html 등 -->",
        1,
    )
    # JS 문자열 안의 조각(src="' + u + '")은 참조가 아니므로 경로처럼 보이는 것만 잡는다.
    leftover = [m for m in re.findall(r'(?:src|href)="(?!https://)([^"#]+)"', html)
                if not re.search(r"['+$`\\]", m)]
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
