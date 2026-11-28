#!/usr/bin/env python3
"""data/study-log.json -> data/study-log.embed.js

index.html을 file:// 로 바로 열면 fetch()가 막히므로, 원본 JSON과 같은 내용을
스크립트 파일로 함께 둡니다. JSON을 고친 뒤 이 스크립트를 다시 돌리세요.
    python3 tools/embed_fallback.py
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "study-log.json"
DST = ROOT / "data" / "study-log.embed.js"

HEADER = (
    "/* 자동 생성 파일 — 직접 고치지 마세요.\n"
    " * 원본: data/study-log.json\n"
    " * 갱신: python3 tools/embed_fallback.py\n"
    " * 용도: index.html 을 file:// 로 열 때 fetch() 대신 쓰는 오프라인 사본\n"
    " */\n"
)


def main() -> int:
    data = json.loads(SRC.read_text(encoding="utf-8"))
    body = json.dumps(data, ensure_ascii=False, indent=2)
    DST.write_text(HEADER + "window.STUDY_LOG_FALLBACK = " + body + ";\n", encoding="utf-8")
    print(f"wrote {DST.relative_to(ROOT)} ({len(body)} bytes of JSON)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
