# 📚 공부시간 트래커 (study-tracker)

매일의 공부시간을 `data/study-log.json` 한 파일에 모아 두고, 그 기록으로 통계·달력·그래프·날짜별
브리핑을 계산해 보여 주는 정적 웹사이트입니다. 서버도 외부 라이브러리도 필요 없고, 파일을 열기만
하면 동작합니다. 폰·태블릿·PC의 수정 내용은 Supabase(`quiz_sync`)로 자동 동기화됩니다.

- 날짜·집계 기준: **한국시간 `Asia/Seoul`**
- 데이터 단위: 분(minutes)
- `data/study-log.json` = **공식 기록(GitHub에 푸시되는 기준)**. 화면에서 고친 기록은
  `localStorage`와 Supabase에 저장되고, 공식 기록보다 새로울 때만 그 위에 덮입니다.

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

4. **배포 주소** — <https://insuyun0731.github.io/study-tracker/> (GitHub Pages, `main` 브랜치 `/ (root)`)

## 화면 구성

| 위치 | 내용 |
| --- | --- |
| 상단 | 동기화 배지(`☁️ 동기화됨`), 선택한 달의 총 공부시간 · 월간 목표 진행바, `<` `>` 로 달 이동 |
| 한눈에 보기 | 8개 지표 — 총 공부시간, 기록한 날, 기록일 평균(초까지), 하루 최고, 현재 연속, 최장 연속, 이번 달 목표, 남은 목표 |
| 공부 달력 | 날짜별 `3:41` 표시, 공부량에 따라 배경 농도 4단계. 기록 없는 날은 빈칸(0분으로 취급하지 않음). 날짜를 누르면 그날 기록 수정 + 그날 브리핑으로 전환 |
| 그래프 | 일별 막대(평균선·기록 없는 날은 점), 누적 꺾은선(목표선 + 마지막 값), 월별 총 공부시간(목표 표시) |
| 목표 관리 | 월간 목표(기본 50시간) 수정, 달성률·남은 목표·하루 필요량, 연속 기록 신기록 안내 |
| 공부갤 AI 브리핑 | **날짜별 브리핑**. 날짜를 고르면 그날 공부시간 + 그날까지의 누적 통계를 반영한 `[공부갤]` 글이 뜨고, 기본은 마지막 기록일(11/27) |
| 데이터 관리 | 브라우저에 쌓인 수정을 합친 JSON 내려받기 / 복사 / 전체 되돌리기 |

## 날짜별 브리핑 규칙

1. `briefingsByDate[date]` 가 있으면 **그 문장을 그대로** 보여 줍니다(11월 기록일 21일분 저장).
2. 없으면 그 날짜의 실제 기록으로 **문장을 생성**합니다.
   - 기록이 있는 날: 그날 시간, 그날까지 누적, 기록일 평균, 연속, 목표 진행을 계산값으로 씀
   - 기록이 없는 날: `0분`으로 단정하지 않고 "기록 없다"로 쓰고, 누적은 그날까지의 실제 합계만 씀
   - 아직 오지 않은 날: "아직 오지 않은 날"로 쓰고 오늘까지의 누적·남은 날로만 계산
3. 문장 안의 숫자는 모두 `js/study-core.js` 의 계산 결과(`formatDuration` 등)를 그대로 문자열로 씁니다.
   `tests/verify.py` 가 21일 저장본과 자동 생성본의 숫자를 다시 계산해 대조합니다.

## 기기 간 동기화 (Supabase)

- 프로젝트: `fire-quiz-sync` (`https://rodxhpayhngqnovhkvdu.supabase.co`), 테이블 `public.quiz_sync`
- `sync_key`: **`yooninsu1_study_tracker_v1`**
- 브라우저에는 공개용 **publishable key** 만 들어갑니다(비밀키 아님). DB 비밀번호·서비스 키는 저장소에 없습니다.
- payload 구조:

```json
{
  "baseUpdatedAt": "2026-11-27",
  "pushedAt": 1795867858715,
  "resetAt": 0,
  "entries": { "2026-11-29": { "minutes": 120, "at": 1795867000000 } },
  "monthlyGoals": { "2026-11": { "minutes": 3600, "at": 1795867000000 } },
  "briefingsByDate": { "2026-11-27": { "title": "...", "paragraphs": ["..."] } }
}
```

### 병합 순서

1. `data/study-log.json` (공식 기록)을 기본으로 읽는다.
2. Supabase 의 `entries`(날짜별 수정)·`monthlyGoals`·`briefingsByDate` 를 합친다.
   - 같은 날짜는 **더 나중에 고친 쪽(`at`)** 이 이긴다.
   - 단, **공식 JSON의 `updatedAt` 이 그 수정보다 새로우면 공식 값이 이긴다**
     (예: 웹에서 11/28을 고친 뒤 GitHub로 11/28 공식 기록이 올라오면 공식 값 반영).
   - 공식 값과 같은 수정은 저장하지 않는다.
   - `resetAt`(전체 되돌리기 시각)보다 오래된 수정은 모든 기기에서 지운다.
3. 병합 결과를 `localStorage` 에 저장하고 화면을 다시 그린 뒤, 서버와 다르면 upsert 한다.

웹에서 기록·목표를 저장하면 0.4초 안에 Supabase 로 upsert 되고, 다른 기기는 화면을 다시 열거나
탭으로 돌아올 때(15초 스로틀) 최신 내용을 당겨옵니다. 오프라인이면 `☁️ 오프라인` 배지로 표시하고
로컬에만 저장합니다.

## 파일 구조

```
study-tracker/
├── index.html                 화면
├── assets/styles.css          아이보리·브라운 테마 (모바일 우선 반응형)
├── js/study-core.js           통계·달력·날짜·브리핑·동기화 병합 계산 (DOM 없이 동작)
├── js/study-charts.js         SVG 막대·꺾은선 차트
├── js/study-sync.js           Supabase 전송(pull/push/queue)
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
  "briefing": { "source": "...", "asOf": "2026-11-27", "paragraphs": ["..."] },
  "briefingsByDate": {
    "2026-11-27": { "title": "[공부갤] 11월 27일 근황.txt", "asOf": "2026-11-27", "paragraphs": ["..."] }
  }
}
```

- `days` 의 키는 `YYYY-MM-DD`(한국시간). 값은 `{ "minutes": 숫자 }` 이고, `memo` 문자열을 넣으면
  날짜 상세에 함께 보입니다.
- 기록이 없는 날은 **키를 넣지 않습니다**. `0` 을 넣지 마세요. (0분과 "안 적은 날"은 다릅니다.)
- `monthlyGoals` 에 그 달 목표(분)를 넣습니다. 없으면 기본 3000분(50시간).
- `updatedAt` 은 "데이터 기준일"로 화면 상단 안내에 표시되고, 동기화 병합의 기준 시각이 됩니다.
- `briefingsByDate` 는 날짜별 브리핑 문장. 없는 날짜는 프로그램이 계산해서 채웁니다.

### 기록 추가하기

1. 사이트에서 날짜를 눌러 시간·분을 입력하고 **저장** (localStorage + Supabase에 저장, 다른 기기에 반영).
2. 그 수정을 **공식 기록**으로 올리려면 **데이터 관리 → JSON 내려받기** 로 `study-log.json` 을 받아
   `data/study-log.json` 을 덮어쓰고 `updatedAt` 을 그날 날짜로 바꿉니다.
3. 오프라인 사본과 단일 파일 갱신:

```bash
python3 tools/embed_fallback.py     # data/study-log.embed.js
python3 tools/build_standalone.py   # dist/study-tracker.html
```

## 검증

```bash
python3 tests/verify.py
```

사이트가 실제로 쓰는 `js/study-core.js` · `js/study-charts.js` · `js/study-sync.js` ·
`js/study-app.js` 를 QuickJS 로 실행해 검사합니다(2026년 11월 데이터 기준).

| 항목 | 값 |
| --- | --- |
| 누적 공부시간 | 3004분 → **50시간 4분** |
| 기록일수 | **21일** |
| 기록일 평균 | 3004 ÷ 21 = 143.0476분 → **2시간 23분 3초** |
| 최고 공부일 | **11월 16일 6시간** (360분) |
| 현재 연속 | **10일** (11/18~11/27, 오늘 11/28 기록 전) |
| 최장 연속 | **10일** |
| 월간 목표 | 3000분 · 달성률 **100.1%** (4분 초과) |

검증 항목: 위 6수치, 연속일 규칙, 달력 칸(기록 없는 날 `null`), 기록 1건 추가·수정·삭제 시
통계·차트 재계산, 로컬 수정 병합이 원본을 바꾸지 않는지, 차트 SVG에 `NaN`이 없는지,
**날짜별 브리핑 21일치의 문장 숫자와 재계산 값 일치**, 기록 없는 날·미래 날짜 브리핑 규칙,
**동기화 병합 규칙(수정 시각·공식 JSON 우선·resetAt)**, 다른 기기 기록을 받은 뒤의 화면과
localStorage 반영, 동기화 배지, 오프라인 사본 일치, HTML 배선, 비밀키 부재 등.

## 참고

- 외부 JS 라이브러리를 쓰지 않습니다. 차트는 직접 만든 SVG라 오프라인·모바일에서도 그대로 보입니다.
- 웹 코드에는 어떤 비밀키도 넣지 않았습니다(Supabase publishable key 만).
- GitHub Pages: `main` 브랜치 `/(root)` 배포.
