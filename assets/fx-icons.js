/* ============================================================
   fx-icons.js — 사이트 공통 SVG 아이콘 시스템 (2026-12-17)
   ------------------------------------------------------------
   무엇을 하는가
     · 24×24 그리드 · 1.7px 라운드 라인 + 톤온톤 듀오톤(면 채움 opacity .14)
       로 그린 아이콘 한 벌을 문서 안에 <symbol> 스프라이트로 심는다.
     · 화면의 낡은 시스템 이모지(🏠 ⏱️ ▶ 📚 …)를 같은 아이콘으로 바꾼다.
        ① <span aria-hidden="true">🏠</span>  — 장식용 이모지 래퍼
        ② .nav-badge · .rtab · .tab-btn 등 단추·탭의 글머리 이모지
        ③ <b data-fxi="home"> 처럼 이름을 적어 두면 그 자리에 그 아이콘
     · 색은 currentColor 라 라이트/다크·활성/비활성에서 글자색을 그대로 따른다.
   쓰는 법
     FXIcon.html("home")                 → '<svg class="fx-ico" …><use href="#fxi-home"/></svg>'
     FXIcon.html("play", "fxi-lg")       → 클래스 추가
     FXIcon.name("🏠")                   → "home"
     FXIcon.hydrate(root)                → 그 안에서 이모지→아이콘 (보통 자동)
   끄는 법
     <body data-fx-icons="off"> 또는 감싼 요소에 data-fx-icons="off"
   ============================================================ */
(function () {
  "use strict";

  /* ── 1. 아이콘 그림 ─────────────────────────────────────────
     모든 좌표는 24×24. 선은 stroke, 면은 fill 로만 쓴다.
     면 강조(accent)는 fill="currentColor" fill-opacity=".14" 로 톤온톤. */
  var P = {
    /* 길찾기 · 탭 */
    home: '<path d="M3.9 11.1 12 4.2l8.1 6.9"/><path d="M5.6 10.4v8.3c0 .7.5 1.2 1.2 1.2h3.1v-5.6h4.2v5.6h3.1c.7 0 1.2-.5 1.2-1.2v-8.3"/><path d="M9.9 19.9v-5.6h4.2v5.6" fill="currentColor" fill-opacity=".14" stroke="none"/>',
    timer: '<circle cx="12" cy="13.4" r="7.3"/><path d="M12 9.7v3.9l2.5 1.5"/><path d="M9.4 3.1h5.2"/><path d="M12 3.1v2.7"/><path d="M18.5 7.1l1.2-1.2"/>',
    book: '<path d="M12 6.5C10.4 5.1 8.3 4.5 5.6 4.7c-.7 0-1.2.6-1.2 1.2v10.9c0 .7.6 1.2 1.3 1.2 2.6-.1 4.6.5 6.3 1.8 1.7-1.3 3.7-1.9 6.3-1.8.7 0 1.3-.5 1.3-1.2V5.9c0-.6-.5-1.2-1.2-1.2-2.7-.2-4.8.4-6.4 1.8z"/><path d="M12 6.5v13.3"/>',
    headphones: '<path d="M4.4 15.1v-2.9a7.6 7.6 0 0 1 15.2 0v2.9"/><rect x="2.9" y="14.1" width="4.2" height="6.2" rx="2.1"/><rect x="16.9" y="14.1" width="4.2" height="6.2" rx="2.1"/><rect x="4.1" y="15.3" width="1.8" height="3.8" rx=".9" fill="currentColor" fill-opacity=".2" stroke="none"/><rect x="18.1" y="15.3" width="1.8" height="3.8" rx=".9" fill="currentColor" fill-opacity=".2" stroke="none"/>',
    flame: '<path d="M12 3.1c3.1 3.5 4.9 6.1 4.9 8.7a4.9 4.9 0 0 1-9.8 0c0-1.7.7-3.2 1.7-4.6.4 1.2 1 2 2 2.6-.3-2.7.2-4.6 1.2-6.7z"/><path d="M12 12.5c1 1.1 1.5 1.9 1.5 2.8a1.5 1.5 0 0 1-3 0c0-.9.5-1.7 1.5-2.8z" fill="currentColor" fill-opacity=".22" stroke="none"/>',
    exam: '<path d="M6.4 3.4h7l4.4 4.4v12.8H6.4z"/><path d="M13.3 3.4v4.5h4.5"/><path d="M9.3 12.2h5.4"/><path d="M9.3 15.4h3.6"/><path d="M9.3 18.3h5.4" stroke-opacity=".45"/>',
    pen: '<path d="M4.7 19.3l1-4 10.6-10.6a2.1 2.1 0 0 1 3 0l.1.1a2.1 2.1 0 0 1 0 3L8.7 18.3z"/><path d="M14.5 6.4l3.1 3.1"/><path d="M5.7 15.3l3.1 3.1" stroke-opacity=".4"/>',
    palette: '<path d="M12 3.5c-4.7 0-8.5 3.6-8.5 8.1s3.8 8.1 8.5 8.1c1.2 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.2 0-.9.7-1.6 1.6-1.6h1.2c2.7 0 4.9-2.1 4.9-4.7 0-3.6-3.8-5.7-8.5-5.7z"/><circle cx="8.6" cy="9.4" r="1.15" fill="currentColor" stroke="none"/><circle cx="12" cy="7.4" r="1.15" fill="currentColor" stroke="none"/><circle cx="15.5" cy="9.1" r="1.15" fill="currentColor" stroke="none"/>',
    gamepad: '<path d="M7.5 7.7h9a4.4 4.4 0 0 1 4.3 3.5l.6 3.5a2.6 2.6 0 0 1-4.6 2.2l-1.3-1.7H8.5l-1.3 1.7a2.6 2.6 0 0 1-4.6-2.2l.6-3.5a4.4 4.4 0 0 1 4.3-3.5z"/><path d="M8.1 11.4v2.7"/><path d="M6.75 12.75h2.7"/><circle cx="15.7" cy="11.9" r=".95" fill="currentColor" stroke="none"/><circle cx="17.5" cy="13.7" r=".95" fill="currentColor" stroke="none"/>',
    calculator: '<rect x="5.1" y="3.2" width="13.8" height="17.6" rx="2.5"/><rect x="8.1" y="6.5" width="7.8" height="3" rx="1" fill="currentColor" fill-opacity=".16" stroke="none"/><circle cx="9.2" cy="13.1" r=".95" fill="currentColor" stroke="none"/><circle cx="12" cy="13.1" r=".95" fill="currentColor" stroke="none"/><circle cx="14.8" cy="13.1" r=".95" fill="currentColor" stroke="none"/><circle cx="9.2" cy="16.8" r=".95" fill="currentColor" stroke="none"/><circle cx="12" cy="16.8" r=".95" fill="currentColor" stroke="none"/><circle cx="14.8" cy="16.8" r=".95" fill="currentColor" stroke="none"/>',
    bulb: '<path d="M9.3 15.3a5.7 5.7 0 1 1 5.4 0c-.6.5-.9 1.1-.9 1.8v.5h-3.6v-.5c0-.7-.3-1.3-.9-1.8z"/><path d="M10.3 19.5h3.4"/><path d="M10.9 21.3h2.2"/><path d="M12 8.6a3.4 3.4 0 0 1 3 1.8" stroke-opacity=".45"/>',
    essay: '<path d="M6.6 3.6h6.6l4.2 4.2v6.4"/><path d="M13.2 3.6v4.2h4.2"/><path d="M6.6 3.6v16.8h5"/><path d="M15.2 13.4l1.1-2.9 5.1 5.1-2.9 1.1-3.3-3.3z"/><path d="M13.6 20.4h6.2"/>',
    tutor: '<path d="M4.2 6.6a2 2 0 0 1 2-2h11.6a2 2 0 0 1 2 2v7.2a2 2 0 0 1-2 2H9.6L5.6 19v-3.2h.6"/><path d="M8.4 8.9h7.2"/><path d="M8.4 12.1h4.4"/><path d="M15.4 16.2v2.2a2 2 0 0 0 2 2h.4l2.4 1.8v-7.4a2 2 0 0 0-2-2h-.6" stroke-opacity=".45"/>',

    /* 재생 · 소리 */
    play: '<path d="M8.7 5.9a.95.95 0 0 1 1.46-.81l9.2 5.86a1 1 0 0 1 0 1.7l-9.2 5.86a.95.95 0 0 1-1.46-.81z" fill="currentColor" stroke="none"/>',
    pause: '<rect x="7.4" y="5.4" width="3.5" height="13.2" rx="1.4" fill="currentColor" stroke="none"/><rect x="13.1" y="5.4" width="3.5" height="13.2" rx="1.4" fill="currentColor" stroke="none"/>',
    stop: '<rect x="6.2" y="6.2" width="11.6" height="11.6" rx="2.6" fill="currentColor" stroke="none"/>',
    next: '<path d="M6.4 6.6a.8.8 0 0 1 1.24-.66l7.1 4.9a.85.85 0 0 1 0 1.36l-7.1 4.9A.8.8 0 0 1 6.4 16.6z" fill="currentColor" stroke="none"/><rect x="16.4" y="5.5" width="2.6" height="13" rx="1.3" fill="currentColor" stroke="none"/>',
    prev: '<path d="M17.6 6.6a.8.8 0 0 0-1.24-.66l-7.1 4.9a.85.85 0 0 0 0 1.36l7.1 4.9a.8.8 0 0 0 1.24-.66z" fill="currentColor" stroke="none"/><rect x="5" y="5.5" width="2.6" height="13" rx="1.3" fill="currentColor" stroke="none"/>',
    volume: '<path d="M4.4 9.4h3.2l4.2-3.6a.7.7 0 0 1 1.2.53v11.34a.7.7 0 0 1-1.2.53L7.6 14.6H4.4a.9.9 0 0 1-.9-.9v-3.4a.9.9 0 0 1 .9-.9z"/><path d="M16.1 9.1a4.2 4.2 0 0 1 0 5.8"/><path d="M18.5 6.7a7.6 7.6 0 0 1 0 10.6" stroke-opacity=".5"/>',
    volumeLow: '<path d="M4.8 9.6h3.1l4-3.4a.7.7 0 0 1 1.2.53v10.54a.7.7 0 0 1-1.2.53l-4-3.4H4.8a.9.9 0 0 1-.9-.9v-3.5a.9.9 0 0 1 .9-.9z"/><path d="M16.2 9.6a3.6 3.6 0 0 1 0 4.8"/>',
    mute: '<path d="M4.4 9.4h3.2l4.2-3.6a.7.7 0 0 1 1.2.53v11.34a.7.7 0 0 1-1.2.53L7.6 14.6H4.4a.9.9 0 0 1-.9-.9v-3.4a.9.9 0 0 1 .9-.9z"/><path d="M15.8 9.9l4.4 4.2"/><path d="M20.2 9.9l-4.4 4.2"/>',
    music: '<path d="M9.4 17.2V6.1l9.2-1.9v10.4"/><circle cx="6.9" cy="18" r="2.6"/><circle cx="16.1" cy="16.2" r="2.6"/><path d="M9.4 9.4l9.2-1.9" stroke-opacity=".4"/>',
    repeat: '<path d="M7.2 7.4h7.4a4.2 4.2 0 0 1 4.2 4.2v.6"/><path d="M8.9 4.9 6.2 7.6l2.7 2.7"/><path d="M16.8 16.6H9.4A4.2 4.2 0 0 1 5.2 12.4V12"/><path d="M15.1 19.1l2.7-2.7-2.7-2.7"/>',
    refresh: '<path d="M19.2 12a7.2 7.2 0 1 1-2.3-5.2"/><path d="M19.6 4.9v4.2h-4.2"/>',

    /* 상태 · 표시 */
    check: '<path d="M4.9 12.6l4.5 4.5L19.1 7.4"/>',
    checkCircle: '<circle cx="12" cy="12" r="8.3"/><path d="M8.3 12.4l2.6 2.6 4.9-5.4"/>',
    x: '<path d="M6.6 6.6l10.8 10.8"/><path d="M17.4 6.6 6.6 17.4"/>',
    xCircle: '<circle cx="12" cy="12" r="8.3"/><path d="M9.3 9.3l5.4 5.4"/><path d="M14.7 9.3l-5.4 5.4"/>',
    alert: '<path d="M10.6 4.4a1.6 1.6 0 0 1 2.8 0l7 12.3a1.6 1.6 0 0 1-1.4 2.4H5a1.6 1.6 0 0 1-1.4-2.4z"/><path d="M12 9.4v4.2"/><circle cx="12" cy="16.4" r=".95" fill="currentColor" stroke="none"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.9"/><path d="M15.9 15.9l4.1 4.1"/>',
    pin: '<path d="M12 21.2c3.9-4.4 5.9-7.5 5.9-9.9a5.9 5.9 0 1 0-11.8 0c0 2.4 2 5.5 5.9 9.9z"/><circle cx="12" cy="10.9" r="2.2" fill="currentColor" fill-opacity=".18"/>',
    clipboard: '<rect x="5.3" y="4.9" width="13.4" height="15.5" rx="2.1"/><path d="M9.1 4.9V3.6h5.8v1.3a1 1 0 0 1-1 1h-3.8a1 1 0 0 1-1-1z" fill="currentColor" fill-opacity=".16"/><path d="M8.9 10.4h6.2"/><path d="M8.9 13.6h6.2"/><path d="M8.9 16.8h3.8"/>',
    chart: '<path d="M4.2 19.6h15.6"/><rect x="6.2" y="11.4" width="2.9" height="6.2" rx="1"/><rect x="10.6" y="7.6" width="2.9" height="10" rx="1"/><rect x="15" y="13.6" width="2.9" height="4" rx="1"/>',
    calendar: '<rect x="3.7" y="5.4" width="16.6" height="14.9" rx="2.4"/><path d="M3.7 9.7h16.6"/><path d="M8.2 3.5v3.4"/><path d="M15.8 3.5v3.4"/><rect x="6.6" y="12.2" width="3.1" height="2.6" rx=".8" fill="currentColor" fill-opacity=".18" stroke="none"/>',
    clock: '<circle cx="12" cy="12" r="8.3"/><path d="M12 7.6V12l3 1.8"/>',
    star: '<path d="M12 4.2l2.3 4.9 5.3.7-3.9 3.6 1 5.3L12 16l-4.7 2.7 1-5.3L4.4 9.8l5.3-.7z"/>',
    settings: '<circle cx="12" cy="12" r="3.1"/><path d="M19.3 14.4a1.5 1.5 0 0 0 .3 1.7l.1.1a1.8 1.8 0 1 1-2.6 2.6l-.1-.1a1.5 1.5 0 0 0-1.7-.3 1.5 1.5 0 0 0-.9 1.4v.2a1.8 1.8 0 1 1-3.6 0v-.1a1.5 1.5 0 0 0-1-1.4 1.5 1.5 0 0 0-1.7.3l-.1.1a1.8 1.8 0 1 1-2.6-2.6l.1-.1a1.5 1.5 0 0 0 .3-1.7 1.5 1.5 0 0 0-1.4-.9h-.2a1.8 1.8 0 1 1 0-3.6h.1a1.5 1.5 0 0 0 1.4-1 1.5 1.5 0 0 0-.3-1.7l-.1-.1a1.8 1.8 0 1 1 2.6-2.6l.1.1a1.5 1.5 0 0 0 1.7.3h.1a1.5 1.5 0 0 0 .9-1.4v-.2a1.8 1.8 0 1 1 3.6 0v.1a1.5 1.5 0 0 0 .9 1.4 1.5 1.5 0 0 0 1.7-.3l.1-.1a1.8 1.8 0 1 1 2.6 2.6l-.1.1a1.5 1.5 0 0 0-.3 1.7v.1a1.5 1.5 0 0 0 1.4.9h.2a1.8 1.8 0 1 1 0 3.6h-.1a1.5 1.5 0 0 0-1.4.9z"/>',
    image: '<rect x="3.6" y="5" width="16.8" height="14" rx="2.4"/><path d="M3.6 15.4l4.3-3.9a1.6 1.6 0 0 1 2.1 0l3.3 3 1.8-1.6a1.6 1.6 0 0 1 2.1 0l3.2 2.9"/><circle cx="9" cy="9.4" r="1.5" fill="currentColor" fill-opacity=".2"/>',
    cloud: '<path d="M7.4 18.3a4.2 4.2 0 0 1-.5-8.4 5.4 5.4 0 0 1 10.3-1.2 3.9 3.9 0 0 1 .6 7.7 4 4 0 0 1-1 .4z"/><path d="M7.4 18.3h8.6"/>',
    robot: '<rect x="4.6" y="8.2" width="14.8" height="11.4" rx="3"/><path d="M12 8.2V5.4"/><circle cx="12" cy="4.1" r="1.3"/><circle cx="9.3" cy="13" r="1.25" fill="currentColor" stroke="none"/><circle cx="14.7" cy="13" r="1.25" fill="currentColor" stroke="none"/><path d="M9.6 16.6h4.8"/>',
    folder: '<path d="M4.2 7.4a2 2 0 0 1 2-2h3.3l1.8 2.1h6.5a2 2 0 0 1 2 2v7.9a2 2 0 0 1-2 2H6.2a2 2 0 0 1-2-2z"/><path d="M4.2 9.5h15.6" stroke-opacity=".4"/>',
    save: '<path d="M5.4 5.4a1.8 1.8 0 0 1 1.8-1.8h8.2l3.2 3.2v11.8a1.8 1.8 0 0 1-1.8 1.8H7.2a1.8 1.8 0 0 1-1.8-1.8z"/><path d="M8.6 3.6v4.6h5.6V3.6"/><rect x="8.4" y="13.2" width="7.2" height="5.2" rx="1.1"/>',
    moon: '<path d="M20 13.6A8.3 8.3 0 0 1 10.4 4a8.4 8.4 0 1 0 9.6 9.6z"/>',
    sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.9v2.2M12 18.9v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.9 12h2.2M18.9 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"/>',
    flag: '<path d="M6.4 21V4.1"/><path d="M6.4 5.1h9.2l-1.5 3.4 1.5 3.4H6.4"/><path d="M6.4 5.1h9.2l-1.5 3.4 1.5 3.4H6.4" fill="currentColor" fill-opacity=".12"/>',
    chat: '<path d="M4.4 6.9a2.4 2.4 0 0 1 2.4-2.4h10.4a2.4 2.4 0 0 1 2.4 2.4v7a2.4 2.4 0 0 1-2.4 2.4h-6.1L6.3 19.6v-3.3h.5a2.4 2.4 0 0 1-2.4-2.4z"/><path d="M8.6 8.9h7"/><path d="M8.6 11.9h4.2" stroke-opacity=".5"/>',
    flask: '<path d="M9.3 3.6h5.4"/><path d="M10.2 3.6v5.1L5.9 17a2 2 0 0 0 1.7 3h8.8a2 2 0 0 0 1.7-3l-4.3-8.3V3.6"/><path d="M7.6 14.4h8.8" stroke-opacity=".5"/><path d="M8.9 16.6l1.6-.8 1.5.9 1.4-.8 1.7.7" stroke-opacity=".45"/>',
    bolt: '<path d="M13.4 3.2 6.6 13.4h4.5l-.5 7.4 6.8-10.2h-4.5z" fill="currentColor" fill-opacity=".14"/><path d="M13.4 3.2 6.6 13.4h4.5l-.5 7.4 6.8-10.2h-4.5z"/>',
    target: '<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="4.4"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/>',
    brain: '<path d="M12 5.2A3 3 0 0 0 8.9 8a3.2 3.2 0 0 0-1.3 5.9 3 3 0 0 0 2 5.1c1 0 1.9-.5 2.4-1.2"/><path d="M12 5.2A3 3 0 0 1 15.1 8a3.2 3.2 0 0 1 1.3 5.9 3 3 0 0 1-2 5.1c-1 0-1.9-.5-2.4-1.2"/><path d="M12 5.2v12.6"/>',
    compass: '<circle cx="12" cy="12" r="8.3"/><path d="M14.9 9.1l-1.6 4.2-4.2 1.6 1.6-4.2z" fill="currentColor" fill-opacity=".16"/>',
    megaphone: '<path d="M4.4 10.2v3.6a1 1 0 0 0 1 1h2.1l7.3 4.2a.7.7 0 0 0 1.05-.6V5.6A.7.7 0 0 0 14.8 5l-7.3 4.2H5.4a1 1 0 0 0-1 1z"/><path d="M8 15v3.4a1.4 1.4 0 0 0 2.8 0V16" stroke-opacity=".5"/><path d="M17.6 9.2a4.2 4.2 0 0 1 0 5.6" stroke-opacity=".55"/>',
    menu: '<path d="M4.4 7.2h15.2"/><path d="M4.4 12h15.2"/><path d="M4.4 16.8h15.2"/>',
    plus: '<path d="M12 5.2v13.6"/><path d="M5.2 12h13.6"/>',
    minus: '<path d="M5.2 12h13.6"/>',
    lock: '<rect x="5.4" y="10.4" width="13.2" height="9.6" rx="2.2"/><path d="M8.4 10.4V7.9a3.6 3.6 0 0 1 7.2 0v2.5"/><circle cx="12" cy="15.2" r="1.2" fill="currentColor" stroke="none"/>',
    sparkles: '<path d="M11.4 4.1l1.5 3.8 3.8 1.5-3.8 1.5-1.5 3.8-1.5-3.8L6.1 9.4l3.8-1.5z"/><path d="M17.6 14.2l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="currentColor" fill-opacity=".2"/>',
    arrowRight: '<path d="M4.8 12h14.4"/><path d="M14.6 7.4 19.2 12l-4.6 4.6"/>',
    arrowUpRight: '<path d="M7.2 16.8 16.8 7.2"/><path d="M9.2 7.2h7.6v7.6"/>',
    chevronDown: '<path d="M6.6 9.6 12 15l5.4-5.4"/>',
    chevronRight: '<path d="M9.6 6.6 15 12l-5.4 5.4"/>',
    film: '<rect x="3.6" y="5.2" width="16.8" height="13.6" rx="2.2"/><path d="M8 5.2v13.6"/><path d="M16 5.2v13.6"/><path d="M3.6 9.4h4.4M3.6 14.6h4.4M16 9.4h4.4M16 14.6h4.4" stroke-opacity=".55"/>',
    microphone: '<rect x="9.3" y="3.4" width="5.4" height="9.4" rx="2.7"/><path d="M6.4 11.4a5.6 5.6 0 0 0 11.2 0"/><path d="M12 17v3.6"/><path d="M9.6 20.6h4.8"/>',
    download: '<path d="M12 4.2v10.4"/><path d="M7.8 10.8 12 15l4.2-4.2"/><path d="M5 16.8v1.8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-1.8"/>',
    upload: '<path d="M12 15.4V5"/><path d="M7.8 8.8 12 4.6l4.2 4.2"/><path d="M5 16.8v1.8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-1.8"/>',
    camera: '<path d="M4.4 9.1a2 2 0 0 1 2-2h1.8l1.3-1.9h5l1.3 1.9h1.8a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H6.4a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.8" r="3.3"/>',
    note: '<path d="M7.4 4.6h9.2a1.6 1.6 0 0 1 1.6 1.6v13.2l-3.6-2.2-2.6 2.2-2.6-2.2-3.6 2.2V6.2a1.6 1.6 0 0 1 1.6-1.6z"/><path d="M9 9h6"/><path d="M9 12.2h4" stroke-opacity=".5"/>',
    eye: '<path d="M2.9 12S6.2 6.4 12 6.4 21.1 12 21.1 12 17.8 17.6 12 17.6 2.9 12 2.9 12z"/><circle cx="12" cy="12" r="2.9"/>',
    list: '<path d="M8.4 7.2h11.2"/><path d="M8.4 12h11.2"/><path d="M8.4 16.8h11.2"/><circle cx="4.9" cy="7.2" r="1.1" fill="currentColor" stroke="none"/><circle cx="4.9" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="4.9" cy="16.8" r="1.1" fill="currentColor" stroke="none"/>',
    dots: '<circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
    layers: '<path d="M12 3.6 3.9 7.9 12 12.2l8.1-4.3z"/><path d="M3.9 12.1 12 16.4l8.1-4.3"/><path d="M3.9 16.3 12 20.6l8.1-4.3" stroke-opacity=".45"/>',
    hash: '<path d="M9.6 3.8 8 20.2"/><path d="M16 3.8l-1.6 16.4"/><path d="M4.3 8.7h15.4"/><path d="M3.7 15.3h15.4"/>',
    undo: '<path d="M9.6 6.4 4.8 11.2l4.8 4.8"/><path d="M4.8 11.2h8.8a5.2 5.2 0 0 1 0 10.4h-2.2"/>',
    droplet: '<path d="M12 3.4c3.2 3.9 5.2 6.9 5.2 9.3a5.2 5.2 0 0 1-10.4 0c0-2.4 2-5.4 5.2-9.3z"/><path d="M9.6 13.6a2.4 2.4 0 0 0 2.4 2.4" stroke-opacity=".5"/>',
    wind: '<path d="M3.4 8.5h11.1a2.8 2.8 0 1 0-2.8-2.8"/><path d="M3.4 12.3h14.1a2.6 2.6 0 1 1-2.6 2.6"/><path d="M3.4 16.1h6.8"/>',
    ruler: '<rect x="2.9" y="8.6" width="18.2" height="6.8" rx="1.6"/><path d="M7.1 8.6v2.6M10.6 8.6v3.4M14.1 8.6v2.6M17.6 8.6v3.4"/>',
    mobile: '<rect x="6.6" y="2.9" width="10.8" height="18.2" rx="2.6"/><path d="M10.5 5.6h3" stroke-opacity=".45"/><circle cx="12" cy="18.2" r=".95" fill="currentColor" stroke="none"/>',
    snow: '<path d="M12 3.2v17.6"/><path d="M4.6 7.7 19.4 16.3"/><path d="M19.4 7.7 4.6 16.3"/><path d="M9.4 4.7 12 7.3l2.6-2.6"/><path d="M9.4 19.3 12 16.7l2.6 2.6"/>'
  };

  /* ── 2. 이모지 → 아이콘 이름 ───────────────────────────────
     UI 장식 이모지만 바꾼다. 화살표(→ ↔ ↑ ↓)와 본문 장식(🎸 🌙 ☕ …)은
     글 내용이라 손대지 않는다. */
  var MAP = {
    "🏠": "home", "🏡": "home",
    "⏱": "timer", "⏲": "timer", "⏰": "timer",
    "⌛": "timer", "⏳": "timer",
    "📚": "book", "📖": "book", "📕": "book", "📗": "book", "📘": "book",
    "🎧": "headphones", "🎙": "microphone", "🎤": "microphone",
    "🔥": "flame", "♨": "flame",
    "📝": "exam", "📄": "exam", "📃": "exam", "📑": "exam", "🗒": "exam",
    "✍": "pen", "✏": "pen", "🖊": "pen", "🖋": "pen",
    "🎨": "palette", "🖌": "palette",
    "🎮": "gamepad", "🕹": "gamepad",
    "🧮": "calculator",
    "💡": "bulb", "🔮": "bulb",
    "✒": "essay", "📜": "essay",
    "💬": "chat", "🗨": "chat",
    "🤖": "robot", "🧭": "compass", "🧠": "brain", "🎯": "target",
    "🎬": "film", "📺": "film", "🎞": "film",
    "🎵": "music", "🎶": "music", "♪": "music", "♫": "music", "🎼": "music",
    "▶": "play", "▸": "play", "►": "play",
    "⏸": "pause", "⏹": "stop", "■": "stop", "▪": "stop",
    "⏭": "next", "⏮": "prev",
    "🔊": "volume", "🔉": "volumeLow", "🔈": "volumeLow", "🔇": "mute",
    "🔁": "repeat", "🔂": "repeat", "🔄": "refresh", "↺": "refresh", "↻": "refresh",
    "✅": "checkCircle", "☑": "checkCircle", "✔": "check", "✓": "check",
    "❌": "xCircle", "✖": "xCircle", "✗": "x", "✕": "x", "✘": "x",
    "⚠": "alert", "🚨": "alert",
    "🔍": "search", "🔎": "search", "🎚": "settings", "🤔": "alert", "🤷": "alert", "🙈": "eye",
    "📌": "pin", "📍": "pin", "📎": "pin",
    "📋": "clipboard", "🗂": "folder", "📁": "folder", "🗃": "folder",
    "📊": "chart", "📈": "chart", "📉": "chart", "📅": "calendar", "🗓": "calendar",
    "⭐": "star", "🌟": "star", "✨": "sparkles", "💫": "sparkles", "🆕": "sparkles",
    "⚙": "settings", "🔧": "settings", "🛠": "settings",
    "🖼": "image", "🏞": "image", "📷": "camera", "📸": "camera",
    "☁": "cloud", "🌩": "cloud",
    "💾": "save", "📥": "download", "⬇": "download", "📤": "upload", "⬆": "upload",
    "🌙": "moon", "🌜": "moon", "☀": "sun", "🌞": "sun",
    "🏁": "flag", "🚩": "flag",
    "🧪": "flask", "🧫": "flask", "⚡": "bolt", "🌩️": "bolt",
    "☰": "menu", "⋯": "dots", "…": "dots",
    "🔒": "lock", "🔓": "lock",
    "➕": "plus", "➖": "minus",
    "👁": "eye", "📇": "list", "📰": "list", "🧾": "list",
    "🔢": "hash", "🔣": "hash",
    "↩": "undo", "💧": "droplet", "🌀": "wind", "💨": "wind",
    "📐": "ruler", "❄": "snow", "🌨": "snow", "🌫": "snow",
    "📣": "megaphone", "📢": "megaphone", "📱": "mobile", "📲": "mobile"
  };

  /* 이모지 한 글자(결합 문자 포함)를 앞에서 떼어 낸다 */
  var LEAD = /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|[0-9#*]\uFE0F?\u20E3)(?:\uFE0F|\u20E3)?/u;

  function norm(emoji) {
    return String(emoji || "").replace(/[\uFE0F\u20E3]/g, "");
  }
  function nameOf(emoji) {
    if (!emoji) return "";
    var raw = String(emoji);
    if (MAP[raw]) return MAP[raw];
    var n = norm(raw);
    if (MAP[n]) return MAP[n];
    /* 변형 선택자 없는 키도 찾아본다 */
    for (var k in MAP) { if (norm(k) === n) return MAP[k]; }
    return "";
  }

  var SPRITE_ID = "fxi-sprite";
  var USE_CLASS = "fx-ico";

  function spriteMarkup() {
    var out = "";
    for (var k in P) {
      if (!Object.prototype.hasOwnProperty.call(P, k)) continue;
      out += '<symbol id="fxi-' + k + '" viewBox="0 0 24 24">' + P[k] + "</symbol>";
    }
    return '<svg id="' + SPRITE_ID + '" class="fx-ico-sprite" aria-hidden="true" focusable="false" ' +
      'width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden;pointer-events:none">' +
      out + "</svg>";
  }

  var spriteReady = false;
  function ensureSprite() {
    if (spriteReady && document.getElementById(SPRITE_ID)) return;
    if (!document.body) return;
    if (!document.getElementById(SPRITE_ID)) {
      var box = document.createElement("div");
      box.className = "fx-ico-defs";
      box.setAttribute("aria-hidden", "true");
      box.innerHTML = spriteMarkup();
      document.body.insertBefore(box, document.body.firstChild);
    }
    spriteReady = true;
  }

  function html(name, cls) {
    if (!name || !P[name]) return "";
    return '<svg class="' + USE_CLASS + (cls ? " " + cls : "") + '" aria-hidden="true" focusable="false" viewBox="0 0 24 24">' +
      '<use href="#fxi-' + name + '"></use></svg>';
  }

  /* ── 3. 이모지 → 아이콘 치환 ───────────────────────────────
     ① 장식용 span[aria-hidden] 안의 이모지 한 글자
     ② 단추·탭·머리글의 글머리 이모지
     ③ [data-fxi="이름"] */
  var TEXT_HOSTS = [
    ".nav-badge", ".fx-nav-more-btn", ".rtab", ".prog-tab", ".tab-btn",
    ".chip", ".fx-chip", ".hm-chip", ".hm-quick-go", ".hm-util",
    ".fx5-step-b", ".fx5-cross-a", ".fx-sec-link", ".fx-aihub",
    ".theme-toggle", ".fxAmb-main", ".fx-ad-btn", ".fxr-btn", ".fx-st-toggle",
    ".meta-pill", ".badge-sync", ".sync-badge", ".hero__dday-cap", ".section-h",
    ".card-h", ".sec-title", ".hm-sec-t", ".fx-side-t", ".fx-note-h",
    "#resultTitle", ".hist-review", ".archive-more-title", ".fx-calc-title",
    ".fxAmb-mode-btn", ".hm-fold-t", ".hm-util-go", "i",
    "button", "a", "summary", "legend", "h1", "h2", "h3", "h4"
  ].join(",");

  function skip(el) {
    if (!el || el.nodeType !== 1) return false;
    /* 업적 배지 그림(.badge__emoji)처럼 이모지 자체가 그림인 자리는 그대로 둔다 */
    if (el.closest('[data-fx-icons="off"], .badge__emoji, [data-fx-emoji]')) return true;
    return false;
  }

  var busy = false;
  var stats = { spans: 0, texts: 0 };

  function swapSpan(el) {
    if (el.children && el.children.length) return false;
    var txt = (el.textContent || "").trim();
    if (!txt) return false;
    var m = txt.match(LEAD);
    if (!m) return false;
    var name = nameOf(m[0]);
    if (!name) return false;
    var rest = txt.slice(m[0].length).replace(/^[\s\u00A0]+/, "");
    if (!rest) {
      el.innerHTML = html(name);
    } else {
      /* 이모지 뒤에 글자가 남아 있으면 글자는 그대로 두고 아이콘만 앞에 끼운다 */
      var tn = null;
      for (var k = 0; k < el.childNodes.length; k++) {
        var cn = el.childNodes[k];
        if (cn.nodeType === 3 && cn.nodeValue && cn.nodeValue.trim()) { tn = cn; break; }
      }
      if (!tn) return false;
      el.insertBefore(document.createRange().createContextualFragment(html(name)), tn);
      tn.nodeValue = rest;
    }
    el.setAttribute("data-fxi-swap", name);
    stats.spans++;
    return true;
  }

  function swapTextNode(node) {
    var data = node.nodeValue;
    if (!data) return false;
    var lead = data.replace(/^[\s\u00A0]+/, "");
    if (!lead) return false;
    var m = lead.match(LEAD);
    if (!m) return false;
    var name = nameOf(m[0]);
    if (!name) return false;
    var parent = node.parentNode;
    if (!parent || skip(parent)) return false;
    var rest = lead.slice(m[0].length).replace(/^[\s\u00A0]+/, "");
    /* 아이콘을 글자 앞에 끼워 넣는다 */
    var frag = document.createRange().createContextualFragment(html(name));
    parent.insertBefore(frag, node);
    node.nodeValue = rest;
    stats.texts++;
    return true;
  }

  function hydrate(root) {
    root = root || document.body;
    if (!root || !document.body) return;
    if (skip(root)) return;
    ensureSprite();
    if (busy) return;
    busy = true;
    try {
      /* ③ 이름을 적어 둔 자리 */
      var named = root.querySelectorAll ? root.querySelectorAll("[data-fxi]") : [];
      for (var n = 0; n < named.length; n++) {
        var host = named[n];
        if (host.getAttribute("data-fxi-done") === host.getAttribute("data-fxi")) continue;
        var lead = host.firstElementChild;
        if (lead && lead.classList && lead.classList.contains(USE_CLASS)) continue;
        var name = host.getAttribute("data-fxi");
        if (!P[name]) continue;
        host.insertAdjacentHTML("afterbegin", html(name));
        host.setAttribute("data-fxi-done", name);
      }
      /* ① 장식용 이모지 래퍼 — aria-hidden 스팬과, 알맹이 없이 이모지 한 글자만
         든 스팬(📅 📌 🧮 …)까지. 글자가 든 스팬은 건드리지 않는다. */
      var spans = root.querySelectorAll ? root.querySelectorAll('span[aria-hidden="true"], span, b, strong, i') : [];
      for (var i = 0; i < spans.length; i++) {
        var sp = spans[i];
        if (sp.querySelector("." + USE_CLASS)) continue;
        if (skip(sp)) continue;
        swapSpan(sp);
      }
      /* ② 단추·탭 글머리 이모지 */
      var hosts = root.querySelectorAll ? root.querySelectorAll(TEXT_HOSTS) : [];
      for (var h = 0; h < hosts.length; h++) {
        var el = hosts[h];
        if (skip(el)) continue;
        var first = el.firstChild;
        if (first && first.nodeType === 3) swapTextNode(first);
      }
    } catch (e) {
      /* 한 곳이 막혀도 나머지는 그대로 둔다 */
    }
    busy = false;
  }

  /* ── 4. 언제 돌리나 ───────────────────────────────────────
     문서 준비 직후 · fx.js 가 상단 탭을 그린 뒤(조금 늦게) · 그 뒤로는
     DOM 이 바뀔 때마다 그 자리만. */
  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn, { once: true });
    else fn();
  }

  ready(function () {
    ensureSprite();
    hydrate(document.body);
    setTimeout(function () { hydrate(document.body); }, 350);
    setTimeout(function () { hydrate(document.body); }, 1200);
    setTimeout(function () { hydrate(document.body); }, 2600);
    setTimeout(function () { hydrate(document.body); }, 4200);

    if (!window.MutationObserver) return;
    var pending = new Set(), timer = 0;
    function flush() {
      timer = 0;
      var nodes = [];
      pending.forEach(function (n) { nodes.push(n); });
      pending.clear();
      for (var i = 0; i < nodes.length; i++) {
        var node = nodes[i];
        if (!node || !node.isConnected) continue;
        if (node.nodeType === 3) node = node.parentElement;
        if (node) hydrate(node);
      }
    }
    new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var rec = records[i];
        if (rec.type === "childList") {
          for (var j = 0; j < rec.addedNodes.length; j++) {
            var an = rec.addedNodes[j];
            if (an.nodeType === 1) pending.add(an.parentElement || an);
            else if (an.nodeType === 3) pending.add(an.parentElement);
          }
        } else if (rec.type === "characterData") {
          pending.add(rec.target.parentElement);
        }
      }
      if (!pending.size || timer) return;
      timer = setTimeout(flush, 140);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });

  /* 글머리 이모지가 붙은 라벨 한 줄 → 아이콘 + 나머지 글자 (HTML 문자열).
     매초 상태를 다시 쓰는 단추(fx.js 의 [💡 추가 AI 해설 요청] 등)는
     textContent 대신 이 결과를 innerHTML 로 넣어야 아이콘이 지워지지 않는다. */
  function escapeHtml(t) {
    return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function label(text) {
    var t = String(text == null ? "" : text);
    var m = t.match(LEAD);
    if (m) {
      var n = nameOf(m[0]);
      if (n) return html(n) + escapeHtml(t.slice(m[0].length).replace(/^[\s\u00A0]+/, ""));
    }
    return escapeHtml(t);
  }

  window.FXIcon = {
    html: html,
    label: label,
    name: nameOf,
    hydrate: hydrate,
    has: function (n) { return !!P[n]; },
    names: Object.keys(P),
    map: MAP,
    stats: stats
  };
})();
