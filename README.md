# 📚 공부시간 트래커 (study-tracker)

매일의 공부시간을 `data/study-log.json` 한 파일에 모아 두고, 그 기록으로 통계·달력·그래프를
계산해 보여 주는 정적 웹사이트입니다. 서버도 외부 라이브러리도 필요 없고, 파일을 열기만 하면
동작합니다.

- 날짜·집계 기준: **한국시간 `Asia/Seoul`**
- 데이터 단위: 분(minutes)
- 화면에서 고친 기록은 **이 브라우저(localStorage)에만** 저장되고, 원본 JSON은 건드리지 않습니다.

## 바로 열기

1. `index.html` 을 더블클릭 (또는 브라우저로 드래그).
   - `file://` 로 열면 `fetch()` 가 막히기 때문에 `data/study-log.embed.js`(JSON의 오프라인 사본)를 씁니다.
2. 로컬 서버로 열고 싶다면:

```bash
cd work/study-tracker
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000
```

서버로 열면 항상 `data/study-log.json` 원본을 읽습니다.

3. **폰에서 바로 보기** — `dist/study-tracker.html` 파일 하나만 있으면 됩니다. CSS·JS·데이터가
   모두 한 파일에 들어 있어서 채팅 첨부로 받아 열거나(크롬) 파일 앱에서 열면 그대로 동작합니다.

## 화면 구성

| 위치 | 내용 |
| --- | --- |
| 상단 | 선택한 달의 총 공부시간 · 월간 목표 진행바 · `<` `>` 로 달 이동 |
| 한눈에 보기 | 8개 지표 — 총 공부시간, 기록한 날, 기록일 평균(초까지), 하루 최고, 현재 연속, 최장 연속, 이번 달 목표, 남은 목표 |
| 공부 달력 | 날짜별 `3:41` 표시, 공부량에 따라 배경 농도 4단계. 기록 없는 날은 빈칸(0분으로 취급하지 않음). 날짜를 누르면 그날 기록 확인·수정 |
| 그래프 | 일별 막대(기록 없는 날은 점), 누적 꺾은선(목표선 포함), 월별 총 공부시간 |
| 목표 관리 | 월간 목표(기본 50시간) 수정, 달성률·남은 목표·하루 필요량, 연속 기록 신기록 안내 |
| 공부갤 AI 브리핑 | `study-log.json` 의 `briefing` 문단을 그대로 표시 (통계와 분리된 고정 텍스트) |
| 데이터 관리 | 브라우저에 쌓인 수정을 합친 JSON 내려받기 / 복사 / 전체 되돌리기 |

## 파일 구조

```
study-tracker/
├── index.html                 화면
├── assets/styles.css          베이지·브라운 테마 (모바일 우선 반응형)
├── js/study-core.js           통계·달력·날짜 계산 (DOM 없이 동작)
├── js/study-charts.js         SVG 막대·꺾은선 차트
├── js/study-app.js            화면 렌더링·이벤트·localStorage
├── data/study-log.json        원본 기록 (이 파일이 기준)
├── data/study-log.embed.js    위 JSON의 오프라인 사본 (자동 생성)
├── dist/study-tracker.html    배포용 단일 파일 (CSS·JS·데이터 인라인, 자동 생성)
├── tools/embed_fallback.py    JSON → 오프라인 사본 생성
├── tools/build_standalone.py  한 파일 빌드
├── tests/verify.py            검증 스크립트
└── tests/render_preview.py    차트 PNG 미리보기(개발용)
```

## 데이터 형식

```json
{
  "version": 1,
  "timezone": "Asia/Seoul",
  "updatedAt": "2026-11-27",
  "days": {
    "2026-11-02": { "minutes": 221 },
    "2026-11-03": { "minutes": 120 }
  },
  "monthlyGoals": { "2026-11": 3000 },
  "briefing": {
    "source": "[공부갤] 11월 공부 실적 근황.txt",
    "asOf": "2026-11-27",
    "paragraphs": ["...", "..."]
  }
}
```

- `days` 의 키는 `YYYY-MM-DD`(한국시간). 값은 `{ "minutes": 숫자 }` 이고, `memo` 문자열을 넣으면
  날짜 상세에 함께 보입니다.
- 기록이 없는 날은 **키를 넣지 않습니다**. `0` 을 넣지 마세요. (0분과 "안 적은 날"은 다릅니다.)
- `monthlyGoals` 에 그 달 목표(분)를 넣습니다. 없으면 기본 3000분(50시간).
- `updatedAt` 은 "데이터 기준일"로 화면 상단 안내에 표시됩니다.

### 기록 추가하기

1. 사이트에서 날짜를 눌러 시간·분을 입력하고 **저장** (브라우저에만 저장됨).
2. **데이터 관리 → JSON 내려받기** 로 `study-log.json` 을 받아 `data/study-log.json` 을 덮어쓰기.
3. 오프라인 사본과 단일 파일 갱신:

```bash
python3 tools/embed_fallback.py     # data/study-log.embed.js
python3 tools/build_standalone.py   # dist/study-tracker.html
```

## 검증

```bash
python3 tests/verify.py
```

사이트가 실제로 쓰는 `js/study-core.js` · `js/study-charts.js` · `js/study-app.js` 를 QuickJS 로
실행해 검사합니다. 2026년 11월 데이터 기준으로 다음이 **프로그램 계산 결과**로 확인됩니다.

| 항목 | 값 |
| --- | --- |
| 누적 공부시간 | 3004분 → **50시간 4분** |
| 기록일수 | **21일** |
| 기록일 평균 | 3004 ÷ 21 = 143.0476분 → **2시간 23분 3초** |
| 최고 공부일 | **11월 16일 6시간** (360분) |
| 현재 연속 | **10일** (11/18~11/27, 오늘 11/28 기록 전) |
| 최장 연속 | **10일** |
| 월간 목표 | 3000분 · 달성률 **100.1%** (4분 초과) |

검증 항목: 위 6수치, 연속일 규칙(오늘·어제 기준), 달력 칸(기록 없는 날 `null`), 기록 1건
추가·수정·삭제 시 통계·차트 재계산, 로컬 수정 병합이 원본을 바꾸지 않는지, 차트 SVG에 `NaN`이
없는지, 오프라인 사본이 JSON과 같은지, HTML이 참조하는 파일·id 배선, 소스에 비밀키가 없는지 등.

## 참고

- 외부 JS 라이브러리를 쓰지 않습니다. 차트는 직접 만든 SVG라 오프라인·모바일에서도 그대로 보입니다.
- 웹 코드에는 어떤 토큰·비밀키도 넣지 않았습니다.
- GitHub 연동은 이 폴더 기준 로컬 커밋까지만 준비되어 있습니다 (원격 `insuyun0731/study-tracker`는
  아직 없음).
