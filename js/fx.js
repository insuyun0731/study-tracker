/* ============================================================
   fx.js — 공통 UI 스크립트 (다크 모드 · 진행 링 · 문항 수 표기
           · 상단 고정 탭바 · 🎧 라디오 이어듣기/반복 재생
           · 🧮 팝업 계산기 · 💡 AI 해설 요청·답변 모달·해설 모음)
   모든 학습 페이지에서 fx.css 와 함께 로드한다.
   페이지 고유 로직(퀴즈·채점·동기화)은 건드리지 않는다.
   ============================================================ */
(function () {
  "use strict";

  /* ── 다크 모드 ─────────────────────────────────────────── */
  var THEME_KEY = "fx_theme";
  function readTheme() {
    try { return localStorage.getItem(THEME_KEY) || ""; } catch (e) { return ""; }
  }
  function saveTheme(v) {
    try { localStorage.setItem(THEME_KEY, v); } catch (e) {}
  }
  function paintToggle() {
    var dark = document.documentElement.dataset.theme === "dark";
    var btns = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].textContent = dark ? "☀️" : "🌙";
      btns[i].setAttribute("aria-label", dark ? "라이트 모드로 바꾸기" : "다크 모드로 바꾸기");
      btns[i].setAttribute("title", dark ? "라이트 모드로 바꾸기" : "다크 모드로 바꾸기");
      btns[i].setAttribute("aria-pressed", dark ? "true" : "false");
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#0F172A" : "#F4F6FA");
  }
  function setTheme(v) {
    if (v === "dark") document.documentElement.dataset.theme = "dark";
    else document.documentElement.removeAttribute("data-theme");
    paintToggle();
  }
  function initTheme() {
    var saved = readTheme();
    if (saved === "dark") document.documentElement.dataset.theme = "dark";
    else if (saved === "light") document.documentElement.removeAttribute("data-theme");
    paintToggle();
    document.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest("[data-theme-toggle]") : null;
      if (!btn) return;
      ev.preventDefault();
      var next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      saveTheme(next);
      setTheme(next);
    });
  }

  /* ── 진행 링 ───────────────────────────────────────────── */
  var CIRC = 169.6;
  function ringParts() {
    var ring = document.querySelector("[data-ring]");
    if (!ring) return null;
    return {
      ring: ring,
      arc: ring.querySelector("[data-ring-arc]"),
      num: ring.querySelector("[data-ring-num]"),
      label: ring.querySelector(".ring-in u")
    };
  }
  function setRing(pct, label) {
    var p = ringParts();
    if (!p) return;
    var v = Math.max(0, Math.min(100, Math.round(pct || 0)));
    if (p.arc) {
      p.arc.setAttribute("stroke-dashoffset", String(CIRC - (CIRC * v) / 100));
    }
    if (p.num) p.num.innerHTML = v + '<i>%</i>';
    if (label && p.label) p.label.textContent = label;
  }

  function setTile(sel, text) {
    var el = document.querySelector(sel);
    if (el) el.textContent = text;
  }

  /* 진행 텍스트("3 / 30", "작성 완료 1 / 3")를 읽어 링·타일에 반영 */
  function syncProgress() {
    var txt = document.getElementById("progressText");
    if (!txt) return;
    var m = String(txt.textContent || "").match(/(\d+)\s*\/\s*(\d+)/);
    if (!m) return;
    var done = Number(m[1]) || 0;
    var total = Number(m[2]) || 0;
    var pct = total ? (done / total) * 100 : 0;
    setRing(pct, "진행");
    setTile("[data-tile-total]", String(total));
    setTile("[data-tile-done]", String(done));
  }

  function watchProgress() {
    var txt = document.getElementById("progressText");
    if (!txt) return;
    syncProgress();
    if (window.MutationObserver) {
      var mo = new MutationObserver(function () { syncProgress(); });
      mo.observe(txt, { childList: true, characterData: true, subtree: true });
    }
  }

  /* ── 문항 수 표기 자동 보정 ──────────────────────────────
     페이지에 실제로 실린 문항 수와 TOTAL_SECONDS 를 읽어
     표기(문제·문항·분)가 실제와 다르면 실제 값으로 맞춘다.  */
  function syncCountLabels() {
    var qs = window.QUESTIONS;
    var n = Array.isArray(qs) && qs.length ? qs.length : 0;
    var secs = Number(window.TOTAL_SECONDS) || 0;
    var mins = secs ? Math.round(secs / 60) : 0;
    if (!n) return;

    var nodes = document.querySelectorAll("[data-nq]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var html = el.innerHTML;
      var next = html
        .replace(/(\d+)\s*문제/g, n + "문제")
        .replace(/(\d+)\s*문항/g, n + "문항");
      if (mins) next = next.replace(/(\d+)\s*분/g, mins + "분");
      if (next !== html) el.innerHTML = next;
    }
    if (mins) {
      var t = document.title;
      var t2 = t.replace(/\d+\s*문제/g, n + "문제").replace(/\d+\s*분/g, mins + "분");
      if (t2 !== t) document.title = t2;
    }
    // 진행 텍스트의 총 문항 수도 실제 값으로
    var ptxt = document.getElementById("progressText");
    if (ptxt) {
      var m = String(ptxt.textContent || "").match(/(\d+)\s*\/\s*(\d+)/);
      if (m && Number(m[2]) !== n) ptxt.textContent = m[1] + " / " + n;
    }
    setTile("[data-tile-total]", String(n));
  }

  /* ── 모범답안 토글 (기본 접힘) ─────────────────────────── */
  function initModelToggle() {
    document.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest("[data-model-toggle]") : null;
      if (!btn) return;
      ev.preventDefault();
      var body = document.getElementById(btn.getAttribute("aria-controls") || "");
      if (!body) {
        body = btn.parentNode.querySelector(".model-body");
      }
      if (!body) return;
      var open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", open ? "false" : "true");
      if (open) body.setAttribute("hidden", "hidden");
      else body.removeAttribute("hidden");
    });
  }

  /* ── 상단 고정 탭바 (전 페이지 공통) ────────────────────
     헤더(제목·스탯·진행 바)는 스크롤과 함께 올라가고, 7개 탭 줄만
     화면 맨 위에 남는다. 페이지 HTML 을 고치지 않도록 원본 .pagenav 를
     복제해 fixed 바로 쓴다. (2026-12-02 — 우측 하단 플로팅 버튼을 대체) */
  function initStickyNav() {
    if (document.querySelector(".to-top")) document.body.classList.add("fx-has-totop");

    var src = document.querySelector(".pagenav");
    if (!src || document.querySelector(".fx-navbar") || !document.body) return;

    var bar = src.cloneNode(true);
    bar.classList.add("fx-navbar", "fx-nav");
    var label = src.getAttribute("aria-label") || "학습 페이지 이동";
    bar.setAttribute("aria-label", label + " (화면 상단 고정)");
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);

    /* 고정 탭바는 두 덩어리로 나눈다.
       lead  = 🏠 홈 + ⏱️ 공부시간 (왼쪽에 붙박이 — 늘 같은 자리에서 한 번에 누른다)
       scroll = 나머지 탭 (남은 폭 안에서만 가로 스크롤)
       2026-12-05: fire-quiz 와 같은 규칙으로 맞췄다. 탭 순서는 페이지 그대로
       [홈 → 공부시간 → 학습 6 → 보조 도구] 이고, 그중 앞의 두 탭만 띠 밖에 세운다.
       400px 폰에서 탭바 자체가 넘치지 않고, 홈·공부시간은 스크롤과 상관없이 남는다. */
    var navShow = splitFixedNav(bar);   // ?v=27 — 탭 띠 가로 이동(터치·드래그·휠) 배선

    var on = false;
    var queued = false;

    function paint() {
      queued = false;
      // 원래 탭 줄이 화면 위로 완전히 빠진 뒤에만 고정 탭바를 띄운다
      var next = src.getBoundingClientRect().bottom <= 0;
      if (next === on) return;
      on = next;
      if (next) {
        bar.classList.add("is-on");
        if (navShow) navShow();
      } else {
        bar.classList.remove("is-on");
      }
      bar.setAttribute("aria-hidden", next ? "false" : "true");
    }

    function request() {
      if (queued) return;
      queued = true;
      if (window.requestAnimationFrame) window.requestAnimationFrame(paint);
      else window.setTimeout(paint, 60);
    }

    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request, { passive: true });
    paint();
  }

  /** 고정 탭바를 [lead(🏠 홈·⏱️ 공부시간) | strip(탭 띠)] 로 재배치한다.
      2026-12-05: fire-quiz 와 같이 홈·공부시간 두 탭만 띠에서 빼 왼쪽에 붙박이로 세운다.
      띠가 옆으로 넘어가도 두 탭은 늘 같은 자리에 남아, 폰에서도 한 번에 눌린다. */
  function splitFixedNav(bar) {
    var study = bar.querySelector(".nav-badge--study");
    var timer = bar.querySelector("[data-fx-st]");
    var home = bar.querySelector(".nav-badge--home");
    /* ?v=27: 예전에는 고정 요소가 하나도 없으면 그냥 돌아갔는데, 그러면 탭 띠가
       생기지 않아 넘치는 탭을 넘길 방법이 없었다. 이제는 항상 [lead | scroll] 로 나눈다. */

    var lead = document.createElement("div");
    lead.className = "fx-nav-lead";
    var scroll = document.createElement("div");
    scroll.className = "fx-nav-scroll";

    if (home) lead.appendChild(home);     /* 🏠 홈 — 첫 칸 */
    if (study) lead.appendChild(study);   /* ⏱️ 공부시간 — 두 번째 칸, 늘 보이는 붙박이 */
    if (timer) lead.appendChild(timer);

    var kids = [].slice.call(bar.children);
    for (var i = 0; i < kids.length; i++) {
      if (kids[i] !== lead && kids[i] !== scroll) scroll.appendChild(kids[i]);
    }

    // 탭 사이 공백 텍스트 노드는 flex 에서 무시되지만, 지워 두면 계산이 단순해진다
    for (var n = bar.firstChild; n; ) {
      var next = n.nextSibling;
      if (n.nodeType === 3 && !/[^ \t\r\n]/.test(n.nodeValue)) bar.removeChild(n);
      n = next;
    }

    bar.appendChild(lead);
    bar.appendChild(scroll);
    return wireNavScroll(bar, scroll);
  }

  /* ── 고정 탭바의 가로 이동 (?v=27) ──────────────────────────────────────
     증상: 공부페이지를 스크롤 내려 고정 탭바가 뜬 뒤 탭 띠를 좌우로 넘길 수 없었다.
     원인·대응
       ① 비스듬한 스와이프(가로보다 세로가 큰 제스처)가 페이지 세로 스크롤로 먼저
          넘어가 띠가 꿈쩍도 안 했다  → CSS `touch-action: pan-x pinch-zoom`.
       ② 마우스·펜으로는 끌어도 스크롤되는 컨테이너가 아니었다(링크가 끌려가기만 함)
          → 포인터 드래그 이동 + 드래그 뒤 클릭 억제, 링크 draggable=false.
       ③ 세로 휠밖에 없는 마우스/트랙패드는 가로로 넘길 방법이 없었다 → 휠 세로분을 가로 이동으로.
       ④ 띠가 목록 끝(🎧 라디오·🎨 웹툰)에 붙은 채 떠서 앞쪽 탭이 안 보였다
          → 탭바가 뜰 때 현재 페이지 탭을 가운데로 맞춘다(+ 한 번 살짝 넘겨 보여 주는 힌트).
     안쪽 탭은 그대로 <a> 라서 손가락 탭 이동 동작은 바뀌지 않는다. */
  function wireNavScroll(bar, strip) {
    if (!strip) return null;
    var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    function maxLeft() { return Math.max(0, strip.scrollWidth - strip.clientWidth); }
    function edges() {
      var x = strip.scrollLeft, m = maxLeft();
      strip.classList.toggle("can-left", x > 2);
      strip.classList.toggle("can-right", x < m - 2);
    }

    strip.addEventListener("scroll", edges, { passive: true });
    window.addEventListener("resize", edges, { passive: true });

    // 데스크톱에서 탭을 마우스로 끌면 링크(ghost)가 끌려가 스크롤이 먹히지 않는다
    var kids = strip.children;
    for (var i = 0; i < kids.length; i++) kids[i].setAttribute("draggable", "false");

    /* ① 휠·트랙패드 — 세로 휠을 가로 이동으로 */
    strip.addEventListener("wheel", function (ev) {
      if (maxLeft() <= 0) return;
      var d = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      if (!d) return;
      var before = strip.scrollLeft;
      strip.scrollLeft = before + d;
      if (strip.scrollLeft !== before) ev.preventDefault();
    }, { passive: false });

    /* ② 마우스·펜 드래그 (손가락 터치는 브라우저 기본 가로 스크롤이 더 매끄럽다) */
    var drag = null, swallow = false;
    strip.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType === "touch" || ev.button !== 0 || maxLeft() <= 0) return;
      drag = { x: ev.clientX, left: strip.scrollLeft, moved: false, id: ev.pointerId };
    });
    strip.addEventListener("pointermove", function (ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      var dx = ev.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 5) return;
      drag.moved = true;
      strip.classList.add("is-drag");
      if (strip.setPointerCapture && !strip.hasPointerCapture(ev.pointerId)) {
        try { strip.setPointerCapture(ev.pointerId); } catch (e) {}
      }
      strip.scrollLeft = drag.left - dx;
      ev.preventDefault();
    });
    function endDrag() {
      if (!drag) return;
      var moved = drag.moved;
      drag = null;
      strip.classList.remove("is-drag");
      // 끌고 난 뒤의 click 은 탭 이동으로 치지 않는다(끌다 놓았는데 페이지가 넘어가는 사고 방지)
      if (moved) {
        swallow = true;
        window.setTimeout(function () { swallow = false; }, 350);
      }
    }
    strip.addEventListener("pointerup", endDrag);
    strip.addEventListener("pointercancel", endDrag);
    strip.addEventListener("click", function (ev) {
      if (!swallow) return;
      swallow = false;
      ev.preventDefault();
      ev.stopPropagation();
    }, true);

    /* ③ 탭바가 처음 뜰 때 — 현재 페이지 탭을 가운데로 */
    var shown = false;
    function centerActive() {
      var act = strip.querySelector(".nav-badge.on, .nav-badge[aria-current='page']");
      if (!act) return;
      var sr = strip.getBoundingClientRect(), ar = act.getBoundingClientRect();
      var want = strip.scrollLeft + (ar.left - sr.left) - (strip.clientWidth - ar.width) / 2;
      strip.scrollLeft = Math.max(0, Math.min(want, maxLeft()));
    }

    return function onShow() {
      edges();
      if (shown) return;
      shown = true;
      if (maxLeft() <= 0) return;
      centerActive();
      edges();
      // ④ 넘길 수 있다는 걸 한 번만 보여 준다 — 22px 갔다가 제자리로
      if (reduce) return;
      var home = strip.scrollLeft;
      var ahead = maxLeft() - home;
      var peek = ahead > 8 ? Math.min(22, ahead) : (home > 8 ? -Math.min(22, home) : 0);
      if (!peek) return;
      strip.scrollTo({ left: home + peek, behavior: "smooth" });
      window.setTimeout(function () {
        strip.scrollTo({ left: home, behavior: "smooth" });
      }, 420);
    };
  }


  /* ══ 상단 탭 한 줄 + ⋯ 더보기 (모바일) — 2026-12-13 ═══════════════════════
     윤인수 님: "폰에서 상단 메뉴가 두 줄로 펼쳐져 답답하고 이상하다"
     → 모바일(≤1023px)은 **한 줄 유지**. 폭에 들어가는 핵심 탭만 세우고
       나머지(라디오·예습 웹툰·계산기·해설)는 맨 끝 ⋯ 안으로 접는다.
     · 데스크톱(≥1024px)은 지금처럼 전 탭을 한 줄로 그대로 보여 준다.
     · ⋯ 는 바깥을 누르거나 Esc·스크롤·항목 선택에서 닫힌다.
     · 지금 보고 있는 탭은 언제나 한 줄에 남는다. (폭이 아주 좁아 세우지
       못하면 ⋯ 단추에 파란 점을 찍어 '지금 탭이 안에 있다'를 보인다.)
     · 항목 폭은 실제 측정값을 쓴다 — 타이머(저장·되돌리기)나 글꼴이
       커져도 다시 재서 한 줄을 유지한다. */
  var NM_MAX = 1023;
  var nmUi = { bound: false, open: null, queued: false };

  function nmMobile() {
    try { return window.innerWidth <= NM_MAX; } catch (e) { return false; }
  }

  /** 탭 줄에 서는 항목인가 — 구분선·⋯ 단추는 항목이 아니다 */
  function nmSkip(el) {
    if (!el || !el.classList) return true;
    if (el.classList.contains("nav-sep")) return true;
    if (el.hasAttribute("data-fx-more")) return true;
    return false;
  }

  /** 1 = 늘 보이는 핵심(홈·공부시간·타이머·지금 탭) · 2 = 핵심 학습 · 3 = 보조 */
  function nmTier(el) {
    if (!el || !el.classList) return 3;
    if (el.classList.contains("nav-badge--home")) return 1;
    if (el.classList.contains("nav-badge--study")) return 1;
    if (el.hasAttribute("data-fx-st")) return 1;
    if (el.classList.contains("on") || el.classList.contains("active") ||
        el.getAttribute("aria-current") === "page") return 1;
    if (el.classList.contains("nav-badge--tool") ||
        el.classList.contains("fx-calc-btn") ||
        el.classList.contains("fx-aihub-btn") ||
        el.classList.contains("fx-net-chip")) return 3;
    var href = String(el.getAttribute("href") || "");
    if (/radio\.html|preview|private/.test(href)) return 3;
    return 2;
  }

  /** nav 안 한 줄에 서는 항목(lead·strip 상자 안쪽까지) — 지금 줄에 있는 것만 */
  function nmRow(nav) {
    var out = [], i, j, c;
    for (i = 0; i < nav.children.length; i++) {
      c = nav.children[i];
      if (c.classList && (c.classList.contains("fx-nav-lead") || c.classList.contains("fx-nav-scroll"))) {
        for (j = 0; j < c.children.length; j++) if (!nmSkip(c.children[j])) out.push(c.children[j]);
      } else if (!nmSkip(c)) out.push(c);
    }
    return out;
  }

  /** 캐논 순서 — ⋯ 로 나갔다 돌아와도 탭 순서가 흔들리지 않게 기억해 둔 순서를 쓴다 */
  function nmCanon(nav) {
    var st = nav.__fxMore, row = nmRow(nav), out = [], i, el;
    for (i = 0; i < st.order.length; i++) {
      el = st.order[i];
      if (!el || !el.parentNode) continue;
      if (el.parentNode === st.panel || el.parentNode === nav ||
          (el.parentNode.parentNode === nav)) out.push(el);
    }
    for (i = 0; i < row.length; i++) if (out.indexOf(row[i]) < 0) out.push(row[i]);
    st.order = out;
    return out;
  }

  /** ⋯ 안으로 넣기 직전의 자리를 기억한다(데스크톱에서 그대로 돌려놓기 위해) */
  function nmRemember(el) {
    if (el.__nmHome) return;
    el.__nmHome = { parent: el.parentNode, next: el.nextSibling || null };
  }

  function nmRestore(el) {
    var h = el.__nmHome;
    if (!h || !h.parent) return;
    el.__nmHome = null;
    if (h.next && h.next.parentNode === h.parent) h.parent.insertBefore(el, h.next);
    else h.parent.appendChild(el);
  }

  function nmClose(nav) {
    var st = nav && nav.__fxMore;
    if (!st) return;
    st.panel.hidden = true;
    st.panel.classList.remove("is-open");
    st.btn.setAttribute("aria-expanded", "false");
    if (nmUi.open === nav) nmUi.open = null;
  }

  function nmOpen(nav) {
    var st = nav.__fxMore;
    if (!st || !st.panel.firstChild) return;
    if (nmUi.open && nmUi.open !== nav) nmClose(nmUi.open);
    var b = st.btn.getBoundingClientRect();
    var p = st.panel, pad = 8;
    p.hidden = false;
    p.classList.add("is-open");
    var w = p.offsetWidth, h = p.offsetHeight;
    var left = Math.max(pad, Math.min(window.innerWidth - pad - w, b.right - w));
    var top = b.bottom + 6;
    if (top + h > window.innerHeight - pad) {
      var up = b.top - h - 6;
      top = up >= pad ? up : Math.max(pad, window.innerHeight - pad - h);
    }
    p.style.left = Math.round(left) + "px";
    p.style.top = Math.round(top) + "px";
    p.style.right = "auto";
    st.btn.setAttribute("aria-expanded", "true");
    nmUi.open = nav;
  }

  /** 폭을 보고 '한 줄에 남길 탭'을 정한다. 반환 = 남길 항목의 인덱스 배열 */
  function nmDecide(items, widths, gap, avail, moreW) {
    var keep = [], used = 0, n = 0, i;
    function add(k) { used += widths[k] + (n ? gap : 0); n++; keep.push(k); }

    /* ① 핵심(홈·공부시간·타이머·지금 탭)은 먼저 — 다만 자리가 모자라면
       '지금 탭'을 남기고 뒤에서부터 접는다 */
    var must = [];
    for (i = 0; i < items.length; i++) if (nmTier(items[i]) === 1) must.push(i);
    for (i = 0; i < must.length; i++) add(must[i]);
    var limit = avail - moreW - (n ? gap : 0);
    while (used > limit && keep.length > 1) {
      var drop = -1;
      for (i = keep.length - 1; i >= 0; i--) {
        if (keep[i] === -1 || !items[keep[i]]) continue;
        var cand = items[keep[i]];
        if (nmTier(cand) !== 1) continue;
        if (cand.classList.contains("nav-badge--home")) continue;
        /* 2026-12-13 — 타이머(▶·저장·↺)는 탭이 아니라 '지금 하는 일'이라
           폰에서도 절대 접지 않는다. 자리가 모자라면 공부시간·지금 탭을 먼저 접는다. */
        if (cand.hasAttribute("data-fx-st")) continue;
        drop = i; break;
      }
      if (drop < 0) break;
      var removed = keep.splice(drop, 1)[0];
      used -= widths[removed] + (keep.length ? gap : 0);
      n = keep.length;
      if (!n) used = 0;
    }

    /* ② 핵심 학습 탭(오늘의 공부·화안기·기술사·서술형) — 폭이 되는 만큼, 페이지 순서대로
       ③ 보조(라디오·웹툰·계산기·해설) — 앞에서부터 차례로, 하나가 안 들어가면 거기서 멈춘다
          (보이는 탭이 늘 '왼쪽부터 차례'가 되게 — 중간만 빠지는 모양을 만들지 않는다) */
    var core = [], rest = [];
    for (i = 0; i < items.length; i++) {
      if (keep.indexOf(i) >= 0) continue;
      var t = nmTier(items[i]);
      if (t === 2) core.push(i);
      else if (t === 3) rest.push(i);
    }
    for (i = 0; i < core.length; i++) {
      var k = core[i];
      if (used + (used ? gap : 0) + widths[k] > limit) continue;
      used += (used ? gap : 0) + widths[k];
      keep.push(k);
    }
    for (i = 0; i < rest.length; i++) {
      var k2 = rest[i];
      if (used + (used ? gap : 0) + widths[k2] > limit) break;
      used += (used ? gap : 0) + widths[k2];
      keep.push(k2);
    }
    keep.sort(function (a, b) { return a - b; });
    return keep;
  }

  /** 고정 탭바의 폭·간격을 머리말 탭 줄과 똑같이 맞춘다 — 스크롤해도 보이는 탭이 달라지지 않게 */
  function nmMirror(nav) {
    if (!nav.classList.contains("fx-navbar")) return;
    var src = document.querySelector(".pagenav:not(.fx-navbar)");
    if (!src || !src.clientWidth) return;
    var cs = window.getComputedStyle(src);
    var content = src.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    if (content <= 0) return;
    var pad = Math.max(6, Math.round((window.innerWidth - content) / 2));
    nav.style.setProperty("padding-left", pad + "px", "important");
    nav.style.setProperty("padding-right", pad + "px", "important");
    nav.style.setProperty("column-gap", cs.columnGap || cs.gap || "0px", "important");
  }

  /** 핵심 탭과 보조 도구 사이의 구분선을 제자리(첫 보조 도구 앞)로 되돌린다 */
  function nmFixSep(nav, items) {
    var sep = nav.querySelector(".nav-sep"), i, firstTool = null, lastCore = null;
    if (!sep) return;
    for (i = 0; i < items.length; i++) {
      var el = items[i];
      if (!el.classList) continue;
      var isTool = el.classList.contains("nav-badge--tool") ||
                   el.classList.contains("fx-calc-btn") || el.classList.contains("fx-aihub-btn");
      if (isTool && !firstTool) firstTool = el;
      if (!isTool) lastCore = el;
    }
    var host = firstTool ? firstTool.parentNode : (lastCore ? lastCore.parentNode : null);
    if (!host) return;
    if (firstTool) host.insertBefore(sep, firstTool);
    else host.insertBefore(sep, lastCore.nextSibling);
  }

  /** 항목 폭 — 줄에 있는 것은 실측, ⋯ 안에 있는 것은 지난 실측값(없거나 화면 폭이 바뀌었으면 잠깐 줄로 불러 잰다) */
  function nmWidths(nav, items, fresh) {
    var st = nav.__fxMore, out = [], i, el, inRow;
    for (i = 0; i < items.length; i++) {
      el = items[i];
      inRow = el.parentNode === nav || (el.parentNode && el.parentNode.parentNode === nav);
      if (inRow) {
        el.__nmW = Math.ceil(el.getBoundingClientRect().width);
        out.push(el.__nmW);
      } else if (!fresh && el.__nmW) {
        out.push(el.__nmW);
      } else {
        nav.insertBefore(el, st.btn);
        el.__nmW = Math.ceil(el.getBoundingClientRect().width);
        out.push(el.__nmW);
        st.panel.appendChild(el);
      }
    }
    return out;
  }

  function nmLayout(nav) {
    var st = nav && nav.__fxMore;
    if (!st || st.busy) return;
    st.busy = true;
    try {
      var items = nmCanon(nav), i, el, inRow;
      var fresh = !!st.dirty;
      st.dirty = false;

      if (!nmMobile()) {
        nmClose(nav);
        /* 데스크톱 — 처음 자리(lead·strip 또는 탭 줄)로 캐논 순서대로 돌려놓는다 */
        for (i = 0; i < items.length; i++) {
          el = items[i];
          var h = el.__nmHome;
          var to = (h && h.parent && h.parent.parentNode === nav) ? h.parent : nav;
          if (to === nav) nav.insertBefore(el, st.btn);
          else to.appendChild(el);
          el.__nmHome = null;
        }
        nmFixSep(nav, items);
        nav.classList.remove("has-more");
        st.btn.classList.remove("is-act");
        st.sig = "";
        return;
      }

      nmMirror(nav);
      var cs = window.getComputedStyle(nav);
      var gap = parseFloat(cs.columnGap || cs.gap || "0") || 0;
      var avail = nav.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      var moreW = Math.ceil(st.btn.getBoundingClientRect().width) + 2;
      if (!moreW || moreW < 20) moreW = 30;

      /* ① 폭을 잰다 — 고정 탭바는 머리말 탭 줄의 실측 폭을 함께 써서 같은 탭이 접히게 */
      var widths = nmWidths(nav, items, fresh);
      if (nav.classList.contains("fx-navbar")) {
        var srcNav = document.querySelector(".pagenav:not(.fx-navbar)");
        var so = srcNav && srcNav.__fxMore ? srcNav.__fxMore.order : null;
        if (so && so.length === items.length) {
          for (i = 0; i < items.length; i++) {
            if (so[i] && so[i].__nmW && so[i].__nmW > widths[i]) widths[i] = so[i].__nmW;
          }
        }
      }

      /* ② 남길 탭 결정 → 같은 판정이면 손대지 않는다 */
      var keep = nmDecide(items, widths, gap, avail, moreW);
      var sig = keep.join(",") + "|" + avail;
      if (sig === st.sig) return;
      st.sig = sig;

      /* ③ 남길 탭만 줄에 캐논 순서대로 세우고, 나머지는 ⋯ 로 */
      for (i = 0; i < items.length; i++) if (keep.indexOf(i) >= 0) nav.insertBefore(items[i], st.btn);
      for (i = 0; i < items.length; i++) {
        el = items[i];
        if (keep.indexOf(i) >= 0) continue;
        inRow = el.parentNode === nav || (el.parentNode && el.parentNode.parentNode === nav);
        if (!inRow) continue;
        nmRemember(el);
        st.panel.appendChild(el);
      }
      var moved = st.panel.querySelectorAll(".nav-badge, .fx-st").length;
      nav.classList.toggle("has-more", moved > 0);
      if (!moved) nmClose(nav);

      /* ③-2 ⋯ 안의 탭도 페이지 순서대로 — 뒤늦게 접힌 탭이 맨 끝에 붙어
         순서가 뒤섞이던 것을 바로잡는다(2026-12-13). */
      for (i = 0; i < items.length; i++) {
        if (items[i].parentNode === st.panel) st.panel.appendChild(items[i]);
      }

      /* ④ 지금 탭이 ⋯ 안에 있으면 단추에 파란 점으로 알린다 */
      var inPanel = st.panel.querySelector('.nav-badge.on, .nav-badge.active, .nav-badge[aria-current="page"]');
      st.btn.classList.toggle("is-act", !!inPanel);
      st.btn.title = inPanel ? "더보기 — 지금 보는 탭이 안에 있습니다" : "더보기 — 나머지 탭";
      if (nmUi.open === nav) nmClose(nav);
    } finally {
      st.busy = false;
    }
  }

  function nmInit(nav) {
    if (!nav || !nav.children || nav.__fxMore) return;
    var st = { panel: null, btn: null, order: nmRow(nav), busy: false, sig: "" };
    for (var q = 0; q < st.order.length; q++) {
      var o = st.order[q];
      o.__nmHome = { parent: o.parentNode, next: o.nextSibling || null };
    }

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "nav-badge fx-nav-more-btn";
    btn.setAttribute("data-fx-more", "");
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-label", "더보기 — 나머지 탭");
    btn.title = "더보기 — 나머지 탭";
    btn.innerHTML = '<span aria-hidden="true">⋯</span><span class="nm-dot" aria-hidden="true"></span>';

    var panel = document.createElement("div");
    panel.className = "fx-nav-more";
    panel.setAttribute("data-fx-more-panel", "");
    panel.id = "fxNavMore-" + (nav.classList.contains("fx-navbar") ? "fixed" : "top");
    btn.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "menu");
    panel.setAttribute("aria-label", "나머지 탭");
    panel.hidden = true;
    var head = document.createElement("div");
    head.className = "fx-nav-more-h";
    head.textContent = "다른 탭";
    panel.appendChild(head);

    nav.appendChild(btn);
    document.body.appendChild(panel);
    st.btn = btn;
    st.panel = panel;
    nav.__fxMore = st;

    btn.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (st.panel.hidden) nmOpen(nav);
      else nmClose(nav);
    });
    panel.addEventListener("click", function (ev) {
      var t = ev.target;
      if (t && t.closest && t.closest(".nav-badge")) nmClose(nav);
    });
  }

  function initNavMore() {
    var navs = document.querySelectorAll(".pagenav");
    for (var i = 0; i < navs.length; i++) {
      nmInit(navs[i]);
      nmLayout(navs[i]);
    }
    if (nmUi.bound) return;
    nmUi.bound = true;

    function again(dirty) {
      if (dirty) { dirtyAll(); }
      if (nmUi.queued) return;
      nmUi.queued = true;
      (window.requestAnimationFrame || function (f) { window.setTimeout(f, 40); })(function () {
        nmUi.queued = false;
        var list = document.querySelectorAll(".pagenav");
        for (var j = 0; j < list.length; j++) if (list[j].__fxMore) nmLayout(list[j]);
      });
    }

    /* 화면 폭·글꼴이 바뀌면 ⋯ 안 탭 폭도 다시 재야 한다 */
    function dirtyAll() {
      var list = document.querySelectorAll(".pagenav");
      for (var j = 0; j < list.length; j++) {
        if (!list[j].__fxMore) continue;
        list[j].__fxMore.dirty = true;
        list[j].__fxMore.sig = "";
      }
    }

    window.addEventListener("resize", function () { again(true); }, { passive: true });
    window.addEventListener("orientationchange", function () { window.setTimeout(function () { again(true); }, 150); });

    /* 바깥 누르면 닫기 */
    document.addEventListener("pointerdown", function (ev) {
      var nav = nmUi.open;
      if (!nav) return;
      var st = nav.__fxMore, t = ev.target;
      if (t && ((st.panel && st.panel.contains(t)) || (st.btn && st.btn.contains(t)))) return;
      nmClose(nav);
    }, true);
    document.addEventListener("keydown", function (ev) {
      if (ev.key !== "Escape" || !nmUi.open) return;
      var nav = nmUi.open;
      nmClose(nav);
      if (nav && nav.__fxMore) { try { nav.__fxMore.btn.focus(); } catch (e) {} }
    });
    /* 스크롤하면 접는다(패널은 fixed 라 자리가 어긋난다) */
    window.addEventListener("scroll", function () {
      if (nmUi.open) nmClose(nmUi.open);
    }, { passive: true, capture: true });

    /* 타이머가 커지거나(저장·되돌리기) 글꼴이 바뀌면 다시 맞춘다 */
    if (window.ResizeObserver) {
      try {
        var ro = new ResizeObserver(function () { again(); });
        var list = document.querySelectorAll(".pagenav");
        for (var k = 0; k < list.length; k++) {
          ro.observe(list[k]);
          var kids = list[k].querySelectorAll(".nav-badge, .fx-st");
          for (var m = 0; m < kids.length; m++) ro.observe(kids[m]);
        }
      } catch (e) {}
    }
  }

  /* ── ⏱ 초소형 공부 타이머 (상단 탭바 · ⏱️ 공부시간 바로 옆) ──────
     2026-12-02 · ?v=14
     · 상태: localStorage["fx_study_timer_v1"] = { running, startedAt, accumulatedMs }
       startedAt(시작 시각)을 남기므로 페이지를 옮기거나 새로고침해도 이어서 흐른다.
     · 저장: 공부시간 트래커(study-tracker)와 같은 Supabase quiz_sync 행
       (sync_key = yooninsu1_study_tracker_v1)에 오늘(Asia/Seoul) 기록을
       entries[YYYY-MM-DD] = { minutes, at } 형태로 합산한다(fetch → merge → upsert).
       다른 필드(monthlyGoals·briefingsByDate·exam·resetAt…)는 건드리지 않는다.        */
  var ST_STORE = "fx_study_timer_v1";
  var ST_SUPABASE = "https://rodxhpayhngqnovhkvdu.supabase.co";
  var ST_ANON = "sb_publishable_p1p98fSWfUK8g2zTP2GXGw_9Q4s6_MK";
  var ST_SYNC = "yooninsu1_study_tracker_v1";
  var ST_REST = ST_SUPABASE + "/rest/v1/quiz_sync";
  var stUi = { saving: false, note: "", noteUntil: 0, timer: null, bound: false };

  function stRead() {
    var out = { running: false, startedAt: 0, accumulatedMs: 0 };
    try {
      var raw = localStorage.getItem(ST_STORE);
      if (!raw) return out;
      var obj = JSON.parse(raw);
      if (!obj || typeof obj !== "object") return out;
      var acc = Number(obj.accumulatedMs);
      var start = Number(obj.startedAt);
      var run = !!obj.running && start > 0;
      // 기기 시계가 뒤로 튄 경우(시작 시각이 미래)에는 흐르지 않는 것으로 본다
      if (run && start > Date.now() + 60000) run = false;
      return {
        running: run,
        startedAt: run ? start : 0,
        accumulatedMs: isFinite(acc) && acc > 0 ? acc : 0
      };
    } catch (e) { return out; }
  }

  function stWrite(obj) {
    try {
      localStorage.setItem(ST_STORE, JSON.stringify({
        running: !!obj.running,
        startedAt: obj.startedAt || 0,
        accumulatedMs: Math.max(0, Math.round(obj.accumulatedMs || 0))
      }));
    } catch (e) {}
  }

  function stElapsed(obj) {
    var s = obj || stRead();
    return Math.max(0, s.accumulatedMs + (s.running ? Date.now() - s.startedAt : 0));
  }

  function stClock(ms) {
    var sec = Math.floor(Math.max(0, ms) / 1000);
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    var two = function (n) { return n < 10 ? "0" + n : String(n); };
    return h ? h + ":" + two(m) + ":" + two(s) : two(m) + ":" + two(s);
  }

  /** 오늘 날짜(한국 시간) YYYY-MM-DD */
  function stToday() {
    try {
      var fmt = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit"
      });
      var v = fmt.format(new Date());
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    } catch (e) {}
    var d = new Date(Date.now() + 9 * 3600 * 1000);
    var two = function (n) { return n < 10 ? "0" + n : String(n); };
    return d.getUTCFullYear() + "-" + two(d.getUTCMonth() + 1) + "-" + two(d.getUTCDate());
  }

  function stMarkup() {
    var wrap = document.createElement("span");
    wrap.className = "fx-st";
    wrap.setAttribute("data-fx-st", "");
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", "공부 타이머");
    wrap.innerHTML =
      '<button type="button" class="fx-st-toggle" data-fx-st-toggle aria-pressed="false">' +
        '<span class="fx-st-ico" data-fx-st-ico aria-hidden="true">▶</span>' +
        '<span class="fx-st-clock" data-fx-st-clock>00:00</span>' +
      '</button>' +
      '<button type="button" class="fx-st-save" data-fx-st-save title="지금까지 한 시간을 공부시간 기록에 더합니다" hidden>저장</button>';
    return wrap;
  }

  function initStudyTimer() {
    var nav = document.querySelector(".pagenav");
    if (!nav) return;
    /* 공부시간 트래커(study-tracker)는 자기 스톱워치가 이미 있으므로
       탭바 타이머를 겹쳐 두지 않는다 (2026-12-02 · ?v=24) */
    if (nav.hasAttribute("data-fx-no-timer")) return;
    if (!nav.querySelector("[data-fx-st]")) {
      var box = stMarkup();
      var study = nav.querySelector(".nav-badge--study");
      if (study) study.insertAdjacentElement("afterend", box);
      else nav.insertBefore(box, nav.firstChild);
    }
    stRender();
    if (!stUi.timer) stUi.timer = window.setInterval(stRender, 500);
    if (stUi.bound) return;
    stUi.bound = true;

    document.addEventListener("click", function (ev) {
      var el = ev.target;
      if (!el || !el.closest) return;
      if (el.closest("[data-fx-st-toggle]")) { ev.preventDefault(); stToggle(); return; }
      if (el.closest("[data-fx-st-save]")) { ev.preventDefault(); stSave(); }
    });
    window.addEventListener("storage", function (ev) {
      if (!ev || ev.key === ST_STORE) stRender();
    });
    window.addEventListener("pageshow", stRender);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") stRender();
    });
  }

  function stRender() {
    var s = stRead();
    var ms = stElapsed(s);
    var note = (stUi.note && Date.now() < stUi.noteUntil) ? stUi.note : "";
    var shown = note || stClock(ms);
    var nodes = document.querySelectorAll("[data-fx-st]");
    for (var i = 0; i < nodes.length; i++) {
      var w = nodes[i];
      var toggle = w.querySelector("[data-fx-st-toggle]");
      var ico = w.querySelector("[data-fx-st-ico]");
      var clockEl = w.querySelector("[data-fx-st-clock]");
      var save = w.querySelector("[data-fx-st-save]");
      var cls = "fx-st" + (s.running ? " is-run" : "") + (note ? " is-note" : "");
      if (w.className !== cls) w.className = cls;
      if (ico) ico.textContent = note ? "✅" : (s.running ? "⏸" : "▶");
      if (clockEl && clockEl.textContent !== shown) clockEl.textContent = shown;
      if (toggle) {
        toggle.setAttribute("aria-pressed", s.running ? "true" : "false");
        toggle.setAttribute("aria-label", s.running ? "공부 타이머 일시정지" : "공부 타이머 시작");
        toggle.title = s.running ? "일시정지 · 저장하면 공부시간에 더해집니다" : "공부 타이머 시작";
      }
      if (save) {
        var show = ms >= 1000;
        if (save.hidden !== !show) save.hidden = !show;
        if (stUi.saving !== save.disabled) save.disabled = stUi.saving;
        var label = stUi.saving ? "저장 중" : "저장";
        if (save.textContent !== label) save.textContent = label;
      }
    }
  }

  function stNote(text, ms) {
    stUi.note = text || "";
    stUi.noteUntil = Date.now() + (ms || 0);
    stRender();
  }

  function stToggle() {
    var s = stRead();
    if (s.running) {
      s.accumulatedMs = stElapsed(s);
      s.running = false;
      s.startedAt = 0;
    } else {
      s.running = true;
      s.startedAt = Date.now();
    }
    stWrite(s);
    stRender();
  }

  function stSave() {
    if (stUi.saving) return;
    var ms = stElapsed(stRead());
    if (ms < 1000) return;
    var addMin = Math.max(1, Math.round(ms / 60000));
    var day = stToday();
    var headers = {
      "apikey": ST_ANON,
      "Authorization": "Bearer " + ST_ANON,
      "Content-Type": "application/json"
    };

    stUi.saving = true;
    stNote("저장 중", 60000);

    // 응답이 영영 오지 않아도 저장 중에 갇히지 않게 12초에 끊는다(시간은 그대로 남는다)
    var ctrl = null;
    var watchdog = null;
    try {
      if (typeof AbortController === "function") {
        ctrl = new AbortController();
        watchdog = window.setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 12000);
      }
    } catch (e) { ctrl = null; }

    window.fetch(ST_REST + "?sync_key=eq." + encodeURIComponent(ST_SYNC) + "&select=sync_key,payload", {
      headers: headers,
      cache: "no-store",
      signal: ctrl ? ctrl.signal : undefined
    })
      .then(function (res) {
        if (!res || !res.ok) throw new Error("HTTP " + (res ? res.status : 0));
        return res.json();
      })
      .then(function (rows) {
        var row = (Array.isArray(rows) && rows.length) ? rows[0] : null;
        var base = (row && row.payload && typeof row.payload === "object") ? row.payload : {};
        var out = {};
        for (var k in base) {
          if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
        }
        if (!out.entries || typeof out.entries !== "object" || Object.prototype.toString.call(out.entries) !== "[object Object]") out.entries = {};
        if (!out.monthlyGoals || typeof out.monthlyGoals !== "object") out.monthlyGoals = {};
        if (!out.briefingsByDate || typeof out.briefingsByDate !== "object") out.briefingsByDate = {};
        out.baseUpdatedAt = out.baseUpdatedAt || null;
        out.resetAt = Math.max(0, Number(out.resetAt) || 0);
        out.pushedAt = Date.now();

        var prev = out.entries[day];
        var prevMin = (prev && typeof prev === "object") ? Number(prev.minutes) : Number(prev);
        if (!isFinite(prevMin) || prevMin < 0) prevMin = 0;
        out.entries[day] = { minutes: Math.round(prevMin) + addMin, at: Date.now() };

        var putHeaders = {
          "apikey": ST_ANON,
          "Authorization": "Bearer " + ST_ANON,
          "Content-Type": "application/json",
          "Prefer": "resolution=merge-duplicates,return=representation"
        };
        return window.fetch(ST_REST + "?on_conflict=sync_key", {
          method: "POST",
          headers: putHeaders,
          body: JSON.stringify([{ sync_key: ST_SYNC, payload: out }]),
          signal: ctrl ? ctrl.signal : undefined
        });
      })
      .then(function (res) {
        if (watchdog) window.clearTimeout(watchdog);
        if (!res || !res.ok) throw new Error("HTTP " + (res ? res.status : 0));
        stUi.saving = false;
        stWrite({ running: false, startedAt: 0, accumulatedMs: 0 });
        stNote("+" + addMin + "분 저장됨", 2600);
        window.setTimeout(stRender, 2700);
      })
      .catch(function () {
        if (watchdog) window.clearTimeout(watchdog);
        // 실패하면 시간을 지우지 않는다 — 다시 저장할 수 있게 그대로 둔다
        stUi.saving = false;
        stNote("저장 실패", 3000);
        window.setTimeout(stRender, 3100);
      });
  }

  /* ── 🎧 라디오 이어듣기 · 반복 재생 ───────────────────────
     <audio src> 가 있는 페이지만 동작한다(radio.html).
     · 에피소드별 재생 위치를 localStorage["fx_radio_pos"] 에 저장/복원
     · 기본 반복 재생 ON — localStorage["fx_radio_loop"] 로 기억
     · 자동재생은 시도하지 않는다(브라우저 정책). 위치만 복원하고
       재생 버튼을 누르면 그 지점부터 시작된다.                      */
  var RADIO_POS_KEY = "fx_radio_pos";
  var RADIO_LOOP_KEY = "fx_radio_loop";

  function safeGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function safeSet(key, val) {
    try { localStorage.setItem(key, val); } catch (e) {}
  }
  function parsePos() {
    var raw = safeGet(RADIO_POS_KEY);
    if (!raw) return {};
    try {
      var obj = JSON.parse(raw);
      return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
    } catch (e) { return {}; }
  }
  function clock(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    var two = function (n) { return n < 10 ? "0" + n : String(n); };
    return (h ? h + ":" + two(m) : String(m)) + ":" + two(s);
  }

  function initRadio() {
    var list = [].slice.call(document.querySelectorAll("audio[src]"));
    if (!list.length) return;

    var pos = parsePos();
    var loopOn = safeGet(RADIO_LOOP_KEY) !== "off";
    var items = [];

    function persist() {
      safeSet(RADIO_POS_KEY, JSON.stringify(pos));
    }
    function keyOf(audio) {
      return String(audio.getAttribute("src") || "").split("?")[0].split("#")[0];
    }
    function savePos(item) {
      var a = item.audio;
      if (!item.touched && !(a.currentTime > 0)) return;
      var d = a.duration;
      if (!d || !isFinite(d)) return;
      var t = a.currentTime || 0;
      if (d - t < 4) t = 0;            // 끝자락은 처음부터
      if (t < 1) delete pos[item.key];
      else pos[item.key] = Math.round(t * 10) / 10;
      persist();
    }
    function setStatus(item, text) {
      if (item.status.textContent !== text) item.status.textContent = text;
    }
    function remaining(a) {
      var d = a.duration;
      if (!d || !isFinite(d)) return "";
      return clock(d - (a.currentTime || 0));
    }
    function paintLoop() {
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        it.audio.loop = loopOn;
        it.loopBtn.innerHTML = "🔁 반복 <b>" + (loopOn ? "ON" : "OFF") + "</b>";
        it.loopBtn.setAttribute("aria-pressed", loopOn ? "true" : "false");
        if (loopOn) it.loopBtn.classList.add("is-on");
        else it.loopBtn.classList.remove("is-on");
        it.loopBtn.title = loopOn ? "반복 재생 끄기 (기본 켜짐)" : "반복 재생 켜기";
      }
    }

    list.forEach(function (a) {
      var host = a.closest ? (a.closest(".audio-wrap") || a) : a;

      var tools = document.createElement("div");
      tools.className = "au-tools";

      var loopBtn = document.createElement("button");
      loopBtn.type = "button";
      loopBtn.className = "au-btn au-loop";

      var status = document.createElement("span");
      status.className = "au-status";

      var resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "au-btn au-reset";
      resetBtn.textContent = "⏮ 처음부터";

      tools.appendChild(loopBtn);
      tools.appendChild(status);
      tools.appendChild(resetBtn);
      if (host.parentNode) host.parentNode.insertBefore(tools, host.nextSibling);
      else document.body.appendChild(tools);

      var item = {
        audio: a,
        key: keyOf(a),
        status: status,
        loopBtn: loopBtn,
        touched: false,
        restored: false,
        tickAt: 0
      };
      items.push(item);

      /* 저장된 위치 복원 — loadedmetadata 이후 currentTime 만 되돌린다 */
      function restore() {
        if (item.restored) return;
        item.restored = true;
        var t = pos[item.key];
        var d = a.duration;
        if (typeof t !== "number" || !(t > 2) || !d || !isFinite(d) || t >= d - 2) return;
        try {
          a.currentTime = t;
          setStatus(item, "🎧 " + clock(t) + "부터 이어듣기 · 재생을 누르세요");
        } catch (e) {
          setStatus(item, "");
        }
      }
      if (a.readyState >= 1) restore();
      else a.addEventListener("loadedmetadata", restore);

      a.addEventListener("timeupdate", function () {
        var now = Date.now();
        if (now - item.tickAt < 1200) return;   // 1.2초 간격 저장
        item.tickAt = now;
        savePos(item);
        if (!a.paused && a.currentTime > 0) {
          var rest = remaining(a);
          if (rest) setStatus(item, "▶ 재생 중 · 남은 " + rest);
        }
      });

      a.addEventListener("play", function () {
        item.touched = true;
        // 한 번에 한 편만 — 다른 편이 재생 중이면 멈춘다(멈출 때 위치가 저장된다)
        for (var i = 0; i < items.length; i++) {
          var o = items[i];
          if (o !== item && !o.audio.paused) o.audio.pause();
        }
        var rest = remaining(a);
        setStatus(item, rest ? "▶ 재생 중 · 남은 " + rest : "▶ 재생 중");
      });

      a.addEventListener("pause", function () {
        savePos(item);
        if (a.ended) return;
        if (a.currentTime > 1) setStatus(item, "⏸ " + clock(a.currentTime) + " 지점 저장됨");
      });

      a.addEventListener("seeked", function () {
        item.touched = true;
        savePos(item);
      });

      a.addEventListener("ended", function () {
        item.touched = true;
        savePos(item);
        setStatus(item, "다 들었습니다 · ⏮ 처음부터 다시");
      });

      resetBtn.addEventListener("click", function () {
        item.touched = true;
        try { a.currentTime = 0; } catch (e) {}
        delete pos[item.key];
        persist();
        setStatus(item, "⏮ 처음부터");
      });

      loopBtn.addEventListener("click", function () {
        loopOn = !loopOn;
        safeSet(RADIO_LOOP_KEY, loopOn ? "on" : "off");
        paintLoop();
      });
    });

    paintLoop();

    function saveAll() {
      for (var i = 0; i < items.length; i++) savePos(items[i]);
    }
    window.addEventListener("pagehide", saveAll);
    window.addEventListener("beforeunload", saveAll);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") saveAll();
    });
  }

  /* ── 🧮 팝업 계산기 ─────────────────────────────────────
     2026-12-02 · ?v=18
     어느 탭에서든 문제를 풀다가 페이지를 떠나지 않고 쓴다.
     · 탭바의 타이머 옆 [🧮] 로 열고 닫는다 (✕ · Esc · 바깥 누르기)
     · 사칙연산 · 괄호 · √ · x² · log · ln · ⌫ · C · =
     · eval 은 쓰지 않는다 — 아래 calcEval() 이 직접 토큰을 읽어 계산한다.  */
  var calcUi = { open: false, expr: "", lastNum: null, lastVal: null, resultText: "", mode: "", bound: false };

  var CALC_KEYS = [
    { k: "C", t: "C", cls: "k-clear", label: "초기화" },
    { k: "(", t: "(", label: "여는 괄호" },
    { k: ")", t: ")", label: "닫는 괄호" },
    { k: "back", t: "⌫", cls: "k-back", label: "한 글자 지우기" },
    { k: "sqrt", t: "√", cls: "k-fn", label: "제곱근" },
    { k: "sq", t: "x²", cls: "k-fn", label: "제곱" },
    { k: "log", t: "log", cls: "k-fn", label: "상용로그" },
    { k: "ln", t: "ln", cls: "k-fn", label: "자연로그" },
    { k: "7", t: "7" }, { k: "8", t: "8" }, { k: "9", t: "9" },
    { k: "div", t: "÷", cls: "k-op", label: "나누기" },
    { k: "4", t: "4" }, { k: "5", t: "5" }, { k: "6", t: "6" },
    { k: "mul", t: "×", cls: "k-op", label: "곱하기" },
    { k: "1", t: "1" }, { k: "2", t: "2" }, { k: "3", t: "3" },
    { k: "sub", t: "−", cls: "k-op", label: "빼기" },
    { k: "0", t: "0" }, { k: ".", t: "." },
    { k: "add", t: "+", cls: "k-op", label: "더하기" },
    { k: "eq", t: "=", cls: "k-eq", label: "계산" }
  ];

  function calcLog10(x) {
    return (Math.log10 ? Math.log10(x) : Math.log(x) / Math.LN10);
  }

  /* 문자열 → 토큰 (숫자 · 연산자 · 괄호 · 제곱 · 함수) */
  function calcTokens(str) {
    var out = [], i = 0, s = String(str || "");
    while (i < s.length) {
      var c = s.charAt(i);
      if (c === " " || c === "\n" || c === "\t") { i++; continue; }
      if ((c >= "0" && c <= "9") || c === ".") {
        var j = i, dot = false;
        while (j < s.length) {
          var d = s.charAt(j);
          if (d >= "0" && d <= "9") { j++; }
          else if (d === "." && !dot) { dot = true; j++; }
          else break;
        }
        /* 1e+21 같은 지수 표기 — 다시 계산에 넣을 때 대비 */
        if (s.charAt(j) === "e" || s.charAt(j) === "E") {
          var k2 = j + 1;
          if (s.charAt(k2) === "+" || s.charAt(k2) === "-") k2++;
          var digits = 0;
          while (s.charAt(k2) >= "0" && s.charAt(k2) <= "9") { k2++; digits++; }
          if (digits) j = k2;
        }
        var num = parseFloat(s.slice(i, j));
        if (!isFinite(num)) throw new Error("num");
        out.push({ t: "num", v: num });
        i = j;
        continue;
      }
      if (c === "+" || c === "-" || c === "×" || c === "*" || c === "÷" || c === "/") {
        out.push({ t: "op", v: c === "*" ? "×" : (c === "/" ? "÷" : c) });
        i++; continue;
      }
      if (c === "(") { out.push({ t: "(" }); i++; continue; }
      if (c === ")") { out.push({ t: ")" }); i++; continue; }
      if (c === "²") { out.push({ t: "sq" }); i++; continue; }
      if (c === "√") { out.push({ t: "fn", v: "sqrt" }); i++; continue; }
      if (s.substr(i, 3) === "log") { out.push({ t: "fn", v: "log" }); i += 3; continue; }
      if (s.substr(i, 2) === "ln") { out.push({ t: "fn", v: "ln" }); i += 2; continue; }
      throw new Error("char");
    }
    return out;
  }

  /* 안전한 수식 계산기 — eval 없이 재귀 하강으로 읽는다
       expr   := term (('+'|'-') term)*
       term   := unary (('×'|'÷') unary | unary)*      ← 2(3+4), 2√9 같은 붙임곱
       unary  := ('-'|'+') unary | power
       power  := primary '²'*
       primary:= 숫자 | '(' expr ')' | ('√'|'log'|'ln') primary   */
  function calcEval(str) {
    var toks = calcTokens(str);
    if (!toks.length) throw new Error("empty");
    var p = 0;
    function peek() { return toks[p]; }
    function isOp(v) { var t = toks[p]; return !!t && t.t === "op" && (!v || t.v === v); }
    function parseExpr() {
      var v = parseTerm();
      while (isOp("+") || isOp("-")) {
        var op = toks[p].v; p++;
        var r = parseTerm();
        v = op === "+" ? v + r : v - r;
      }
      return v;
    }
    function parseTerm() {
      var v = parseUnary();
      for (;;) {
        if (isOp("×") || isOp("÷")) {
          var op = toks[p].v; p++;
          var r = parseUnary();
          if (op === "÷" && r === 0) throw new Error("zero");
          v = op === "×" ? v * r : v / r;
        } else if (peek() && (peek().t === "num" || peek().t === "(" || peek().t === "fn")) {
          v = v * parseUnary();          /* 묵시적 곱셈 */
        } else break;
      }
      return v;
    }
    function parseUnary() {
      if (isOp("-")) { p++; return -parseUnary(); }
      if (isOp("+")) { p++; return parseUnary(); }
      return parsePower();
    }
    function parsePower() {
      var v = parsePrimary();
      while (peek() && peek().t === "sq") { p++; v = v * v; }
      return v;
    }
    function parsePrimary() {
      var t = peek();
      if (!t) throw new Error("eof");
      if (t.t === "num") { p++; return t.v; }
      if (t.t === "(") {
        p++;
        var v = parseExpr();
        if (!peek() || peek().t !== ")") throw new Error("paren");
        p++;
        return v;
      }
      if (t.t === "fn") {
        p++;
        var arg = parsePrimary();
        if (t.v === "sqrt") {
          if (arg < 0) throw new Error("domain");
          return Math.sqrt(arg);
        }
        if (!(arg > 0)) throw new Error("domain");
        return t.v === "log" ? calcLog10(arg) : Math.log(arg);
      }
      throw new Error("bad");
    }
    var val = parseExpr();
    if (p !== toks.length) throw new Error("trail");
    if (typeof val !== "number" || !isFinite(val)) throw new Error("inf");
    return val;
  }

  function calcFmt(v) {
    if (typeof v !== "number" || !isFinite(v)) return "오류";
    if (v === 0) return "0";
    var a = Math.abs(v);
    if (a >= 1e12 || a < 1e-9) {
      return v.toExponential(6).replace(/\.?0+e/, "e").replace("e+", "e");
    }
    return String(Number(v.toPrecision(12)));
  }

  /* 끝에 붙은 연산자를 떼고, 닫히지 않은 괄호를 닫아 준다 */
  function calcNormalize(s) {
    var t = String(s || "").replace(/[+\-×÷]+$/, "");
    var open = (t.match(/\(/g) || []).length - (t.match(/\)/g) || []).length;
    while (open-- > 0) t += ")";
    return t;
  }

  function calcPanel() { return document.getElementById("fxCalc"); }
  function calcParts() {
    var box = calcPanel();
    if (!box) return null;
    return {
      box: box,
      expr: box.querySelector("[data-fx-calc-expr]"),
      out: box.querySelector("[data-fx-calc-out]")
    };
  }

  function calcRender() {
    var p = calcParts();
    if (!p) return;
    var shown = calcUi.expr || "0";
    if (p.expr.textContent !== shown) p.expr.textContent = shown;
    p.expr.scrollLeft = p.expr.scrollWidth;

    if (calcUi.mode === "err") {
      p.out.textContent = "수식 오류";
      p.out.classList.add("is-err");
      return;
    }
    p.out.classList.remove("is-err");
    var text = calcUi.resultText;
    if (!text && calcUi.expr) {
      try { text = calcFmt(calcEval(calcNormalize(calcUi.expr))); } catch (e) { text = calcUi.lastVal === null ? "" : calcFmt(calcUi.lastVal); }
    }
    if (p.out.textContent !== text) p.out.textContent = text;
  }

  function calcLastChar() { return calcUi.expr.slice(-1); }
  function calcDigitLike() {
    var c = calcLastChar();
    return (c >= "0" && c <= "9") || c === "." || c === ")" || c === "²";
  }
  function calcOpenParens() {
    var o = (calcUi.expr.match(/\(/g) || []).length - (calcUi.expr.match(/\)/g) || []).length;
    return o > 0 ? o : 0;
  }

  function calcPress(k) {
    var e = calcUi.expr;
    calcUi.mode = "";

    if (k === "C") {
      calcUi.expr = ""; calcUi.lastVal = null; calcUi.lastNum = null; calcUi.resultText = "";
      calcRender(); return;
    }
    if (k === "back") {
      calcUi.resultText = "";
      if (/log\($/.test(e)) e = e.slice(0, -4);
      else if (/ln\($/.test(e)) e = e.slice(0, -3);
      else if (/√\($/.test(e)) e = e.slice(0, -2);
      else e = e.slice(0, -1);
      calcUi.expr = e; calcUi.resultText = "";
      calcRender(); return;
    }
    if (k === "=" || k === "eq") {
      if (!calcUi.expr) return;
      try {
        var v = calcEval(calcNormalize(calcUi.expr));
        calcUi.lastVal = v;
        calcUi.lastNum = calcFmt(v);
        calcUi.resultText = calcFmt(v);
        calcUi.mode = "ok";     /* 식은 그대로 보이고, 다음 숫자를 누르면 새 계산 */
      } catch (err) {
        calcUi.mode = "err";
      }
      calcRender(); return;
    }

    /* 숫자 입력 — 결과 직후면 새로 시작 */
    if (k >= "0" && k <= "9") {
      if (calcUi.resultText) { calcUi.expr = ""; calcUi.resultText = ""; }
      if (calcLastChar() === ")") calcUi.expr += "×";
      calcUi.expr += k;
      calcRender(); return;
    }
    if (k === ".") {
      if (calcUi.resultText) { calcUi.expr = ""; calcUi.resultText = ""; }
      var seg = calcUi.expr.split(/[^0-9.]/).pop();
      if (seg.indexOf(".") >= 0) return;
      calcUi.expr += seg ? "." : "0.";
      calcRender(); return;
    }

    var opMap = { add: "+", sub: "-", mul: "×", div: "÷" };
    if (opMap[k]) {
      var op = opMap[k];
      if (calcUi.resultText) {
        calcUi.expr = calcUi.lastNum !== null ? calcUi.lastNum : (calcUi.resultText === "오류" ? "" : calcUi.resultText);
        calcUi.resultText = "";
      }
      if (!calcUi.expr) { if (op === "-") calcUi.expr = "-"; else return; }
      if (/[+\-×÷]$/.test(calcUi.expr)) calcUi.expr = calcUi.expr.slice(0, -1) + op;
      else if (calcLastChar() === "(") { if (op === "-") calcUi.expr += "-"; }
      else calcUi.expr += op;
      calcRender(); return;
    }

    if (k === "(") {
      if (calcUi.resultText) { calcUi.expr = ""; calcUi.resultText = ""; }
      if (calcDigitLike()) calcUi.expr += "×";
      calcUi.expr += "(";
      calcRender(); return;
    }
    if (k === ")") {
      if (calcOpenParens() > 0 && calcDigitLike()) calcUi.expr += ")";
      calcRender(); return;
    }
    if (k === "sqrt" || k === "log" || k === "ln") {
      if (calcUi.resultText) { calcUi.expr = calcUi.lastNum !== null ? calcUi.lastNum : ""; calcUi.resultText = ""; }
      var pre = (k === "sqrt" ? "√" : k) + "(";
      /* 바로 앞이 숫자면 그 숫자를 함수 안으로 감싼다 — 9 → √(9) */
      var tail = calcUi.expr.match(/(\d+\.?\d*)$/);
      if (tail) {
        var head = calcUi.expr.slice(0, calcUi.expr.length - tail[1].length);
        calcUi.expr = head + pre + tail[1] + ")";
      } else {
        if (calcDigitLike()) calcUi.expr += "×";
        calcUi.expr += pre;
      }
      calcRender(); return;
    }
    if (k === "sq") {
      if (calcUi.resultText) { calcUi.expr = calcUi.lastNum !== null ? calcUi.lastNum : ""; calcUi.resultText = ""; }
      if (calcDigitLike()) calcUi.expr += "²";
      calcRender(); return;
    }
  }

  function calcOpen(open) {
    var p = calcParts();
    if (!p) return;
    calcUi.open = !!open;
    if (calcUi.open) p.box.removeAttribute("hidden");
    else p.box.setAttribute("hidden", "hidden");
    var btns = document.querySelectorAll("[data-fx-calc-open]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute("aria-expanded", calcUi.open ? "true" : "false");
    }
    if (calcUi.open) calcRender();
  }

  function initCalc() {
    if (!document.querySelector("[data-fx-calc-open]")) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fx-calc-btn";
      btn.setAttribute("data-fx-calc-open", "");
      btn.setAttribute("aria-label", "계산기 열기");
      btn.setAttribute("aria-haspopup", "dialog");
      btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-controls", "fxCalc");
      btn.title = "계산기 (사칙·괄호·√·x²·log·ln)";
      btn.innerHTML = '<span aria-hidden="true">🧮</span>';
      var nav = document.querySelector(".pagenav");
      var toggle = document.querySelector("[data-theme-toggle]");
      if (nav) {
        var timer = nav.querySelector("[data-fx-st]");
        if (timer && timer.parentNode) timer.insertAdjacentElement("afterend", btn);
        else nav.insertBefore(btn, nav.firstChild);
      } else if (toggle && toggle.parentNode) {
        /* 탭바가 없는 페이지(공부시간 트래커) — 헤더의 🌙 옆에 둔다 */
        btn.classList.add("fx-calc-btn--head");
        toggle.parentNode.insertBefore(btn, toggle);
      } else {
        return;
      }
    }

    if (!calcPanel()) {
      var box = document.createElement("div");
      box.className = "fx-calc";
      box.id = "fxCalc";
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-label", "팝업 계산기");
      box.setAttribute("hidden", "hidden");
      var keys = "";
      for (var i = 0; i < CALC_KEYS.length; i++) {
        var it = CALC_KEYS[i];
        keys += '<button type="button" data-fx-calc-key="' + it.k + '"' +
          (it.cls ? ' class="' + it.cls + '"' : "") +
          (it.label ? ' aria-label="' + it.label + '"' : "") +
          '>' + it.t + "</button>";
      }
      box.innerHTML =
        '<div class="fx-calc-head">' +
          '<span class="fx-calc-title">🧮 계산기</span>' +
          '<button type="button" class="fx-calc-close" data-fx-calc-close aria-label="계산기 닫기">✕</button>' +
        '</div>' +
        '<div class="fx-calc-display">' +
          '<div class="fx-calc-expr" data-fx-calc-expr>0</div>' +
          '<div class="fx-calc-out" data-fx-calc-out></div>' +
        '</div>' +
        '<div class="fx-calc-pad">' + keys + "</div>";
      document.body.appendChild(box);
    }

    if (calcUi.bound) return;
    calcUi.bound = true;

    document.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      if (t.closest("[data-fx-calc-open]")) {
        ev.preventDefault();
        calcOpen(!calcUi.open);
        return;
      }
      if (t.closest("[data-fx-calc-close]")) {
        ev.preventDefault();
        calcOpen(false);
        return;
      }
      var key = t.closest("[data-fx-calc-key]");
      if (key) {
        ev.preventDefault();
        calcPress(key.getAttribute("data-fx-calc-key"));
        return;
      }
      if (calcUi.open && !t.closest(".fx-calc")) calcOpen(false);
    });

    document.addEventListener("keydown", function (ev) {
      if (!calcUi.open) return;
      var t = ev.target;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !(t.closest && t.closest(".fx-calc"))) return;
      var k = ev.key;
      var map = {
        "*": "mul", "x": "mul", "X": "mul", "/": "div", "+": "add", "-": "sub",
        "(": "(", ")": ")", ".": ".", "=": "eq", "Enter": "eq",
        "Backspace": "back", "Delete": "C", "Escape": "esc", "c": "C", "C": "C"
      };
      var hit = null;
      if (k >= "0" && k <= "9") hit = k;
      else if (map[k]) hit = map[k];
      if (!hit) return;
      if (hit === "esc") { calcOpen(false); return; }
      ev.preventDefault();
      calcPress(hit);
    });
  }

  /* ── 💡 AI 심화 해설 — 요청·답변 보기 버튼 · 모달 · 해설 모음 ─────
     2026-12-02 · 요청 버튼 ?v=21 / 답변 모달·모음·도표 저장 ?v=23
     · 문제·모범답안·오답 카드 영역 아래에 [💡 추가 AI 해설 요청] 과
       [📖 AI 답변 보기] 버튼을 나란히 붙인다(.ai-explain-slot[data-ai-q]).
     · 요청을 누르면 Supabase quiz_sync 의 전용 행(sync_key =
       yooninsu1_ai_explain_requests_v1)에 요청을 하나 더해 올린다.
       GET → payload.requests 에 append → POST(upsert, on_conflict=sync_key).
     · 라디오 피클이 답을 채워 status="done" + 결과(result_html 또는
       result_markdown·result_text, 또는 result 문자열/객체 {html, markdown,
       text, image_url})로 되돌려 두면 [📖 AI 답변 보기]가 활성화되고,
       누르면 화면 가운데 모달에 심화 해설이 열린다.
     · 상단 [💡 AI 해설 모음]은 이 행의 모든 요청·완료를 회차별로 모아
       보여 주고, 누르면 같은 상세 모달이 열린다.
     · 모달 안의 이미지·SVG·표에는 [🔍 크게보기](전체화면 라이트박스)와
       [💾 다운로드](원본 저장) 버튼이 붙는다. SVG 는 라이트박스에서 PNG(2배)
       로도 저장할 수 있다.
     · 보내는 값: 문제 지문·보기·내 답·정답·해설 본문(페이지 DOM·QUESTIONS,
       틀린 문제 탭은 window.fxAIWrongItem 에서 읽음). */
  var AI_SUPABASE = "https://rodxhpayhngqnovhkvdu.supabase.co";
  var AI_ANON = "sb_publishable_p1p98fSWfUK8g2zTP2GXGw_9Q4s6_MK";
  var AI_SYNC = "yooninsu1_ai_explain_requests_v1";
  var AI_REST = AI_SUPABASE + "/rest/v1/quiz_sync";
  var AI_STORE = "fx_ai_explain_req_v1";
  var AI_ANS_STORE = "fx_ai_explain_ans_v1";
  var AI_LABEL = "💡 추가 AI 해설 요청";
  var AI_DONE = "✅ 추가 해설 요청됨 (라디오 피클 확인 중)";
  var AI_DONE_NOW = "✅ 요청 접수됨 · 답변 정리 중";
  var AI_DONE_OK = "✅ 추가 해설 요청됨";
  var AI_VIEW = "📖 AI 답변 보기";
  var AI_VIEW_WAIT = "⏳ AI 답변 준비 중";
  var AI_HUB_LABEL = "💡 AI 해설 모음";
  var aiUi = { bound: false, timer: 0 };
  /* 서버에서 읽은 요청 목록(대기 + 완료). { rows: [...], busy: false, ready: false } */
  var aiAns = { rows: [], busy: false, ready: false };
  var aiModal = { el: null, opener: null, content: null, round: "", num: "", fromHub: false };
  var aiHub = { el: null, opener: null };
  var aiLb = { el: null, kind: "", node: null, inner: null, sizer: null, body: null, pct: null, scale: 1, baseW: 0, baseH: 0, name: "", file: "", min: 1, opener: null };

  function aiStore() {
    try {
      var o = JSON.parse(localStorage.getItem(AI_STORE) || "{}");
      return o && typeof o === "object" && !Array.isArray(o) ? o : {};
    } catch (e) { return {}; }
  }
  function aiStoreSave(o) {
    try { localStorage.setItem(AI_STORE, JSON.stringify(o)); } catch (e) {}
  }
  function aiKeyOf(page, round, qid) { return page + "|" + round + "|" + qid; }
  function aiNormRound(v) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim(); }
  function aiDateOf(v) {
    var m = String(v == null ? "" : v).match(/\d{4}-\d{2}-\d{2}/);
    return m ? m[0] : "";
  }
  function aiNumOf(v) {
    return String(v == null ? "" : v).replace(/^\s*[Qq제]\s*/, "").replace(/[.。)\s]+$/, "").replace(/\s+/g, "").trim();
  }
  /** 완료된 요청만 — 서버가 "answered"·"completed" 를 써도 같은 뜻으로 본다. */
  function aiIsDone(row) {
    var s = String(row && row.status || "").toLowerCase();
    return s === "done" || s === "answered" || s === "completed";
  }

  /** 어느 페이지인지 — index | pe | essay */
  function aiPage() {
    var p = String((window.location && window.location.pathname) || "").toLowerCase();
    if (/review\.html?$/.test(p)) {          /* 지난 회차 복습 페이지 — ?p=index|pe 로 원래 페이지를 알려 준다 */
      var m = String(window.location.search || "").match(/[?&](?:p|page)=(pe|index)\b/);
      return m ? m[1] : "index";
    }
    if (/pe\.html?$/.test(p)) return "pe";
    if (/essay/.test(p)) return "essay";
    return "index";
  }

  /** 회차 이름 — 상단 배지 "2026-12-02 오후 · 30문제 · 15분" 에서 앞부분만 */
  function aiRound() {
    var el = document.querySelector("[data-round], #roundBadge");
    var t = el ? String(el.textContent || "") : "";
    var m = t.match(/\d{4}-\d{2}-\d{2}(?:\s*(?:오전|오후|저녁))?/);
    return m ? m[0].replace(/\s+/g, " ").trim() : "";
  }

  /** 버튼 하나의 회차 — 서술형·오답 카드 qid 는 "2026-12-01 저녁::Q1" 처럼 회차가 앞에 붙는다. */
  function aiRoundOf(qid) {
    var s = String(qid || "");
    return s.indexOf("::") > -1 ? s.split("::")[0] : aiRound();
  }

  function aiStrip(html) {
    var d = document.createElement("div");
    d.innerHTML = String(html == null ? "" : html);
    return String(d.textContent || "").replace(/\s+/g, " ").trim();
  }

  function aiQuestion(qid) {
    var list = window.QUESTIONS;
    if (!Array.isArray(list)) return null;
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id) === String(qid)) return list[i];
    }
    return null;
  }

  function aiMineOf(q) {
    if (!q) return "";
    if (q.type === "blank") {
      var inp = document.getElementById("ans-" + q.id);
      return inp ? String(inp.value || "").trim() : "";
    }
    var checked = document.querySelector('#questionsWrap input[name="ans-' + q.id + '"]:checked');
    if (!checked) return "";
    var idx = Number(checked.value);
    return (q.choices && q.choices[idx]) || String(idx);
  }

  function aiPayloadOk(p) {
    if (!p || !p.question) return false;
    p.page = p.page || aiPage();
    p.round = p.round || aiRound();
    if (p.q_num == null) p.q_num = p.qid != null ? p.qid : "";
    return true;
  }

  /* 페이지가 window.fxAIPayload(qid)(서술형) 나 window.fxAIWrongItem(qid)(틀린 문제 탭)을
     정의해 두면 그 값을 먼저 쓴다. 없으면 지금 회차 QUESTIONS 에서 만든다. */
  function aiBuild(qid) {
    try {
      if (typeof window.fxAIPayload === "function") {
        var hook = window.fxAIPayload(qid);
        if (aiPayloadOk(hook)) return hook;
      }
    } catch (e) {}
    try {
      if (typeof window.fxAIWrongItem === "function") {
        var wrong = window.fxAIWrongItem(qid);
        if (aiPayloadOk(wrong)) return wrong;
      }
    } catch (e) {}

    var q = aiQuestion(qid);
    if (!q) return null;
    var ans = "";
    var m = String(q.explain || "").match(/<span class="ex-answer">([\s\S]*?)<\/span>/);
    if (m) ans = aiStrip(m[1]);
    else if (q.type === "blank" && Array.isArray(q.answers) && q.answers.length) ans = "정답 · " + q.answers.join(" / ");
    else if (Array.isArray(q.choices) && q.answerIndex != null && q.choices[q.answerIndex]) ans = "정답 · " + q.choices[q.answerIndex];
    var expEl = document.getElementById("exp-" + q.id);
    var expText = expEl ? String(expEl.textContent || "").replace(/\s+/g, " ").trim() : aiStrip(q.explain);
    return {
      page: aiPage(),
      round: aiRound(),
      q_num: q.id,
      question: String(q.prompt || ""),
      choices: Array.isArray(q.choices) ? q.choices : null,
      my_answer: aiMineOf(q),
      correct_answer: ans,
      explain_text: expText
    };
  }

  function aiHeaders() {
    return {
      "apikey": AI_ANON,
      "Authorization": "Bearer " + AI_ANON,
      "Content-Type": "application/json"
    };
  }

  function aiListOf(payload) {
    if (Array.isArray(payload)) return payload;
    if (payload && typeof payload === "object" && Array.isArray(payload.requests)) return payload.requests;
    return [];
  }

  /* ── 요청 목록 읽기(읽기 전용) ──────────────────────────────
     화면은 done + 결과 본문이 있는 요청만 [📖 AI 답변 보기]로 활성화한다.
     쓰기는 하지 않는다(요청 버튼을 눌렀을 때만 aiSend 가 한다). */
  function aiAnsCacheLoad() {
    try {
      var o = JSON.parse(localStorage.getItem(AI_ANS_STORE) || "null");
      if (o && Array.isArray(o.rows)) aiAns.rows = o.rows.filter(function (r) { return r && typeof r === "object"; });
    } catch (e) {}
  }

  function aiAnsCacheSave(rows) {
    try {
      var keep = [];
      var total = 0;
      for (var i = rows.length - 1; i >= 0 && keep.length < 40; i--) {
        var r = rows[i];
        if (!r) continue;
        var sz = 0;
        try { sz = JSON.stringify(r).length; } catch (e) { sz = 0; }
        if (sz > 200000 || total + sz > 1200000) continue;    /* 폰 저장소를 넘기지 않게 */
        total += sz;
        keep.push(r);
      }
      keep.reverse();
      localStorage.setItem(AI_ANS_STORE, JSON.stringify({ at: Date.now(), rows: keep }));
    } catch (e) {}
  }

  /** 서버 목록과 캐시를 합친다 — 같은 id, 또는 같은 page·round·문항이면 서버 쪽이 최신. */
  function aiAnsMerge(serverRows) {
    var out = [];
    var seenId = {};
    var seenKey = {};
    function keyOf(r) { return String(r.page || "") + "|" + aiNormRound(r.round) + "|" + aiNumOf(r.q_num); }
    for (var i = 0; i < serverRows.length; i++) {
      var r = serverRows[i];
      if (!r) continue;
      if (r.id) seenId[String(r.id)] = 1;
      seenKey[keyOf(r)] = 1;
      out.push(r);
    }
    for (var j = 0; j < aiAns.rows.length; j++) {
      var c = aiAns.rows[j];
      if (!c) continue;
      if (c.id && seenId[String(c.id)]) continue;
      if (seenKey[keyOf(c)]) continue;
      out.push(c);
    }
    return out;
  }

  function aiAnswersFetch() {
    if (aiAns.busy || typeof fetch !== "function") return;
    aiAns.busy = true;
    var ctrl = null;
    var watchdog = 0;
    try {
      if (typeof AbortController === "function") {
        ctrl = new AbortController();
        watchdog = window.setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 10000);
      }
    } catch (e) { ctrl = null; }
    var url = AI_REST + "?sync_key=eq." + encodeURIComponent(AI_SYNC) + "&select=sync_key,payload";
    window.fetch(url, { headers: aiHeaders(), cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
      .then(function (res) {
        if (!res || !res.ok) throw new Error("GET " + (res ? res.status : 0));
        return res.json();
      })
      .then(function (rows) {
        var row = (Array.isArray(rows) && rows.length) ? rows[0] : null;
        var list = aiListOf(row && row.payload).filter(function (it) { return it && typeof it === "object"; });
        aiAns.rows = aiAnsMerge(list);
        aiAns.ready = true;
        aiAnsCacheSave(aiAns.rows);
        aiPaintSlots();
        if (aiHub.el) aiHubRender();
      })
      .catch(function () { aiAns.ready = true; if (aiHub.el) aiHubRender(); })
      .then(function () {
        aiAns.busy = false;
        if (watchdog) window.clearTimeout(watchdog);
      });
  }

  /** 이 문항의 요청들 — 회차가 정확히 같으면 그 행, 아니면 같은 날짜의 행. */
  function aiRowsFor(page, round, qid) {
    var num = aiNumOf(String(qid || "").indexOf("::") > -1 ? String(qid).split("::")[1] : qid);
    var date = aiDateOf(round);
    var done = null, looseDone = null, pending = null, loosePending = null;
    for (var i = aiAns.rows.length - 1; i >= 0; i--) {
      var r = aiAns.rows[i];
      if (!r) continue;
      if (String(r.page || "") !== String(page)) continue;
      if (aiNumOf(r.q_num) !== num) continue;
      var exact = aiNormRound(r.round) === aiNormRound(round);
      var near = date && aiDateOf(r.round) === date;
      if (aiIsDone(r)) {
        if (exact && !done) done = r;
        else if (near && !looseDone) looseDone = r;
      } else {
        if (exact && !pending) pending = r;
        else if (near && !loosePending) loosePending = r;
      }
    }
    return { done: done || looseDone, pending: pending || loosePending };
  }

  /** 결과 본문 — result_html → result(문자열/객체) → result_markdown → result_text.
      라디오 피클은 지금 result 에 HTML 문자열을 넣는다. 객체면 html·markdown·
      text·image_url 을 차례로 본다. */
  function aiResultOf(row) {
    if (!row) return null;
    var h = row.result_html || row.answer_html || "";
    if (h && String(h).trim()) return { kind: "html", text: String(h) };

    var r = row.result;
    if (r && typeof r === "object") {
      if (r.html && String(r.html).trim()) return { kind: "html", text: String(r.html) };
      if (r.markdown && String(r.markdown).trim()) return { kind: "md", text: String(r.markdown) };
      if (r.md && String(r.md).trim()) return { kind: "md", text: String(r.md) };
      if (r.text && String(r.text).trim()) return { kind: "md", text: String(r.text) };
      var iu = r.image_url || r.image || r.diagram_url || "";
      if (iu && String(iu).trim()) return { kind: "img", text: String(iu) };
    }

    var m = row.result_markdown || row.result_md || row.answer_markdown || "";
    if (m && String(m).trim()) return { kind: "md", text: String(m) };
    var t = row.result_text || row.answer_text || "";
    if (t && String(t).trim()) return { kind: "md", text: String(t) };

    if (typeof r === "string" && r.trim()) {
      return /<\s*(div|p|table|svg|img|ul|ol|h[1-6]|figure|br)\b/i.test(r)
        ? { kind: "html", text: r } : { kind: "md", text: r };
    }
    return null;
  }

  function aiSlotInfo(qid) {
    var page = aiPage();
    var round = aiRoundOf(qid);
    var found = aiRowsFor(page, round, qid);
    if (found.done) {
      var res = aiResultOf(found.done);
      return { kind: res ? "answer" : "wait", row: found.done, res: res, page: page, round: round, qid: qid };
    }
    if (found.pending) return { kind: "wait", row: found.pending, res: null, page: page, round: round, qid: qid };
    if (aiStore()[aiKeyOf(page, round, qid)]) {
      return { kind: "wait", row: null, res: null, page: page, round: round, qid: qid };
    }
    return { kind: "ask", row: null, res: null, page: page, round: round, qid: qid };
  }

  /* ── 요청 보내기 ────────────────────────────────────────────── */
  /* 서버 행을 읽어 요청을 하나 더하고 되돌려 쓴다. 응답이 없으면 12초에 끊는다. */
  function aiSend(req) {
    if (typeof fetch !== "function") return Promise.resolve({ ok: false, off: true });
    var ctrl = null;
    var watchdog = 0;
    try {
      if (typeof AbortController === "function") {
        ctrl = new AbortController();
        watchdog = window.setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 12000);
      }
    } catch (e) { ctrl = null; }
    var sig = ctrl ? ctrl.signal : undefined;
    var url = AI_REST + "?sync_key=eq." + encodeURIComponent(AI_SYNC) + "&select=sync_key,payload";

    return window.fetch(url, { headers: aiHeaders(), cache: "no-store", signal: sig })
      .then(function (res) {
        if (!res || !res.ok) throw new Error("GET " + (res ? res.status : 0));
        return res.json();
      })
      .then(function (rows) {
        var row = (Array.isArray(rows) && rows.length) ? rows[0] : null;
        var list = aiListOf(row && row.payload);
        var dup = false;
        for (var i = 0; i < list.length; i++) {
          var it = list[i];
          if (!it) continue;
          if (it.page === req.page && String(it.round) === String(req.round) &&
              String(it.q_num) === String(req.q_num) && !aiIsDone(it)) { dup = true; break; }
        }
        if (dup) return { ok: true, dup: true };
        list.push(req);
        var payload = { requests: list, updatedAt: new Date().toISOString() };
        // 쓰기는 언제나 upsert(POST + merge-duplicates) 한 갈래로 한다 —
        // 행이 있든 없든 같은 요청이 통하고, PATCH 권한 정책에 기대지 않는다.
        return window.fetch(AI_REST + "?on_conflict=sync_key", {
          method: "POST",
          headers: Object.assign(aiHeaders(), { "Prefer": "resolution=merge-duplicates,return=minimal" }),
          body: JSON.stringify([{ sync_key: AI_SYNC, payload: payload }]),
          signal: sig
        }).then(function (r) {
          if (!r || !r.ok) throw new Error("POST " + (r ? r.status : 0));
          return { ok: true };
        });
      })
      .then(function (out) {
        if (watchdog) window.clearTimeout(watchdog);
        return out || { ok: false };
      })
      .catch(function () {
        if (watchdog) window.clearTimeout(watchdog);
        return { ok: false };
      });
  }

  /* ── 버튼 상태 그리기 ───────────────────────────────────────── */
  /* 같은 자리에 요청 버튼과 답변 보기 버튼을 나란히 둔다.
     답변이 없으면 [📖] 숨김 → 대기 중이면 [⏳ 준비 중] 비활성 → 완료면 보라·청록 강조. */
  function aiPaintState(reqBtn, viewBtn, note, info) {
    if (!reqBtn || reqBtn.getAttribute("data-ai-busy") === "1") return;
    var answered = info.kind === "answer";
    var waiting = info.kind === "wait";

    reqBtn.classList.toggle("is-done", answered || waiting);
    reqBtn.disabled = answered || waiting;
    reqBtn.setAttribute("aria-disabled", (answered || waiting) ? "true" : "false");
    reqBtn.removeAttribute("data-ai-view");
    if (answered || waiting) {
      var label = answered ? AI_DONE_OK : (info.row ? AI_DONE_NOW : AI_DONE);
      if (reqBtn.textContent !== label) reqBtn.textContent = label;
      reqBtn.setAttribute("aria-label", "추가 해설 요청이 접수됐습니다");
      reqBtn.title = "요청이 서버에 저장됐어요.";
    } else {
      if (reqBtn.textContent !== AI_LABEL) reqBtn.textContent = AI_LABEL;
      reqBtn.setAttribute("aria-label", "이 문제를 한 번 더 해설해 달라고 요청");
      reqBtn.title = "이 문제를 라디오 피클(윤인수 님 비서)에게 한 번 더 해설해 달라고 요청합니다. 문제·내 답·정답·해설이 함께 전달돼요.";
    }

    if (viewBtn) {
      if (answered) {
        viewBtn.hidden = false;
        viewBtn.disabled = false;
        viewBtn.setAttribute("data-ai-view", "1");
        viewBtn.setAttribute("aria-disabled", "false");
        viewBtn.setAttribute("aria-label", "AI 심화 해설을 팝업으로 보기");
        viewBtn.title = "AI가 정리한 심화 해설을 팝업으로 봅니다.";
        if (viewBtn.textContent !== AI_VIEW) viewBtn.textContent = AI_VIEW;
      } else if (waiting) {
        viewBtn.hidden = false;
        viewBtn.disabled = true;
        viewBtn.removeAttribute("data-ai-view");
        viewBtn.setAttribute("aria-disabled", "true");
        viewBtn.setAttribute("aria-label", "AI 답변을 준비하는 중입니다");
        viewBtn.title = "답변이 올라오면 자동으로 [📖 AI 답변 보기]로 바뀝니다.";
        if (viewBtn.textContent !== AI_VIEW_WAIT) viewBtn.textContent = AI_VIEW_WAIT;
      } else {
        viewBtn.hidden = true;
        viewBtn.disabled = true;
        viewBtn.removeAttribute("data-ai-view");
      }
    }

    if (note) {
      var msg = "";
      if (waiting) msg = info.row ? "답변 본문이 올라오면 [📖 AI 답변 보기]로 열립니다." : "요청이 서버에 저장됐어요 · 다음 라디오·해설에 반영됩니다.";
      if (note.textContent !== msg) note.textContent = msg;
    }
  }

  /* .ai-explain-slot[data-ai-q] 마다 버튼 두 개를 한 번 만들고, 상태가 바뀌면 그 자리에서 다시 그린다. */
  function aiPaintSlots() {
    var slots = document.querySelectorAll(".ai-explain-slot[data-ai-q]");
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      var qid = slot.getAttribute("data-ai-q") || "";
      if (!qid) continue;
      var row = slot.querySelector(".ai-btn-row");
      if (!row) {
        row = document.createElement("div");
        row.className = "ai-btn-row";
        slot.appendChild(row);
      }
      var reqBtn = row.querySelector(".ai-req-btn");
      var viewBtn = row.querySelector(".ai-view-btn");
      var note = slot.querySelector("[data-ai-note]");
      if (!reqBtn) {
        reqBtn = document.createElement("button");
        reqBtn.type = "button";
        reqBtn.className = "ai-req-btn";
        reqBtn.setAttribute("data-ai-q", qid);
        reqBtn.textContent = AI_LABEL;
        row.appendChild(reqBtn);
      }
      if (!viewBtn) {
        viewBtn = document.createElement("button");
        viewBtn.type = "button";
        viewBtn.className = "ai-view-btn";
        viewBtn.setAttribute("data-ai-q", qid);
        viewBtn.hidden = true;
        viewBtn.disabled = true;
        viewBtn.textContent = AI_VIEW;
        row.appendChild(viewBtn);
      }
      if (!note) {
        note = document.createElement("span");
        note.className = "ai-req-note";
        note.setAttribute("data-ai-note", "");
        slot.appendChild(note);
      }
      reqBtn.setAttribute("data-ai-key", aiKeyOf(aiPage(), aiRoundOf(qid), qid));
      aiPaintState(reqBtn, viewBtn, note, aiSlotInfo(qid));
    }
  }

  function aiRequest(btn) {
    if (!btn) return;
    if (aiUi.timer) {
      var busy = btn.parentNode ? btn.parentNode.parentNode.querySelector("[data-ai-note]") : null;
      if (busy) busy.textContent = "⏳ 앞선 요청을 보내는 중이에요. 잠시 뒤 다시 눌러 주세요.";
      return;
    }
    var qid = btn.getAttribute("data-ai-q") || "";
    var key = btn.getAttribute("data-ai-key") || aiKeyOf(aiPage(), aiRoundOf(qid), qid);
    var slot = btn.closest ? btn.closest(".ai-explain-slot") : btn.parentNode;
    var note = slot ? slot.querySelector("[data-ai-note]") : null;
    if (aiStore()[key]) { aiPaintSlots(); return; }

    var data = aiBuild(qid);
    if (!data) {
      if (note) note.textContent = "문제 정보를 읽지 못했어요. 새로고침한 뒤 다시 눌러 주세요.";
      return;
    }
    var req = {
      id: "req_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      page: data.page || aiPage(),
      round: data.round || aiRound(),
      q_num: data.q_num != null ? data.q_num : qid,
      question: String(data.question || "").slice(0, 2000),
      choices: Array.isArray(data.choices) ? data.choices : null,
      my_answer: String(data.my_answer || ""),
      correct_answer: String(data.correct_answer || ""),
      explain_text: String(data.explain_text || "").slice(0, 6000),
      requested_at: new Date().toISOString(),
      status: "pending"
    };

    btn.setAttribute("data-ai-busy", "1");
    btn.disabled = true;
    btn.textContent = "⏳ 요청 보내는 중…";
    if (note) note.textContent = "";
    aiUi.timer = window.setTimeout(function () { aiUi.timer = 0; }, 15000);

    aiSend(req).then(function (res) {
      if (aiUi.timer) { window.clearTimeout(aiUi.timer); aiUi.timer = 0; }
      btn.removeAttribute("data-ai-busy");
      if (!res || !res.ok) {
        btn.disabled = false;
        btn.textContent = AI_LABEL;
        if (note) note.textContent = "⚠️ 요청을 보내지 못했어요. 잠시 뒤 다시 눌러 주세요.";
        return;
      }
      var store = aiStore();
      store[key] = { id: req.id, at: req.requested_at, round: req.round, q_num: req.q_num };
      aiStoreSave(store);
      aiAns.rows = aiAnsMerge((aiAns.rows || []).concat([req]));
      if (note) note.textContent = "요청이 서버에 저장됐어요 · 다음 라디오·해설에 반영됩니다.";
      aiPaintSlots();
      if (aiHub.el) aiHubRender();
    });
  }

  /* ── 결과 본문 → HTML ──────────────────────────────────────── */
  function aiEsc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* 우리가 쓴 답변만 넣지만, 서버 행은 anon 키로도 쓰이므로 script·on* 만 걷어 낸다. */
  function aiCleanHtml(html) {
    var tpl = document.createElement("template");
    tpl.innerHTML = String(html == null ? "" : html);
    var drop = tpl.content.querySelectorAll("script,style,iframe,object,embed,link,meta,form,input,textarea,select,button,base,noscript");
    for (var i = drop.length - 1; i >= 0; i--) {
      if (drop[i].parentNode) drop[i].parentNode.removeChild(drop[i]);
    }
    var all = tpl.content.querySelectorAll("*");
    for (var j = 0; j < all.length; j++) {
      var el = all[j];
      var attrs = el.attributes;
      for (var k = attrs.length - 1; k >= 0; k--) {
        var a = attrs[k];
        var n = String(a.name || "").toLowerCase();
        var v = String(a.value || "");
        if (n.indexOf("on") === 0 || n === "srcdoc") { el.removeAttribute(a.name); continue; }
        if (/^\s*(javascript|vbscript):/i.test(v)) { el.removeAttribute(a.name); continue; }
        if (/^\s*data:text\/html/i.test(v) && (n === "href" || n === "src")) el.removeAttribute(a.name);
      }
    }
    return tpl.innerHTML;
  }

  function aiInline(s) {
    var codes = [];
    var t = String(s == null ? "" : s);
    t = t.replace(/`([^`]+)`/g, function (_, c) {
      codes.push(aiEsc(c));
      return "\u0001C" + (codes.length - 1) + "\u0001";
    });
    t = t.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, function (_, alt, u) {
      return '<img src="' + u + '" alt="' + alt + '" loading="lazy">';
    });
    t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    t = t.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    t = t.replace(/==([^=]+)==/g, "<mark>$1</mark>");
    t = t.replace(/\u0001C(\d+)\u0001/g, function (_, i) { return "<code>" + codes[+i] + "</code>"; });
    return t;
  }

  function aiMdCells(row) {
    var s = String(row || "").trim().replace(/^\|/, "").replace(/\|$/, "");
    return s.split("|").map(function (c) { return c.trim(); });
  }

  function aiMdTable(rows) {
    var head = aiMdCells(rows[0]);
    var html = "<table><thead><tr>";
    for (var i = 0; i < head.length; i++) html += "<th>" + aiInline(aiEsc(head[i])) + "</th>";
    html += "</tr></thead><tbody>";
    for (var r = 1; r < rows.length; r++) {
      var cells = aiMdCells(rows[r]);
      html += "<tr>";
      for (var c = 0; c < cells.length; c++) html += "<td>" + aiInline(aiEsc(cells[c])) + "</td>";
      html += "</tr>";
    }
    return html + "</tbody></table>";
  }

  /* 작은 마크다운 렌더러 — 제목·목록·표·인용·코드·이미지·링크·강조. */
  function aiMdToHtml(md) {
    var src = String(md == null ? "" : md).replace(/\r\n?/g, "\n");
    var lines = src.split("\n");
    var out = [];
    var para = [];
    function flush() {
      if (!para.length) return;
      out.push("<p>" + para.map(function (l) { return aiInline(aiEsc(l)); }).join("<br>") + "</p>");
      para = [];
    }
    var i = 0;
    while (i < lines.length) {
      var line = String(lines[i] || "").trim();
      if (!line) { flush(); i++; continue; }
      if (/^```/.test(line)) {
        flush();
        var buf = [];
        i++;
        while (i < lines.length && !/^```/.test(String(lines[i]).trim())) { buf.push(lines[i]); i++; }
        i++;
        out.push("<pre><code>" + aiEsc(buf.join("\n")) + "</code></pre>");
        continue;
      }
      if (/^<(figure|svg|table|div|img|section|picture|details)\b/i.test(line)) {
        flush();
        var raw = [];
        while (i < lines.length && String(lines[i]).trim() !== "") { raw.push(lines[i]); i++; }
        out.push(aiCleanHtml(raw.join("\n")));
        continue;
      }
      var h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        flush();
        var lv = Math.min(6, h[1].length + 1);
        out.push("<h" + lv + ">" + aiInline(aiEsc(h[2].replace(/\s*#+\s*$/, ""))) + "</h" + lv + ">");
        i++;
        continue;
      }
      if (/^([-*_])\s*(\1\s*){2,}$/.test(line)) { flush(); out.push("<hr>"); i++; continue; }
      if (/^\|/.test(line) && i + 1 < lines.length &&
          /^\|?[\s:|-]+\|?$/.test(String(lines[i + 1]).trim()) && /-/.test(lines[i + 1])) {
        flush();
        var rows = [line];
        i += 2;
        while (i < lines.length && /^\|/.test(String(lines[i]).trim())) { rows.push(String(lines[i]).trim()); i++; }
        out.push(aiMdTable(rows));
        continue;
      }
      if (/^>\s?/.test(line)) {
        flush();
        var q = [];
        while (i < lines.length && /^>\s?/.test(String(lines[i]).trim())) {
          q.push(String(lines[i]).trim().replace(/^>\s?/, ""));
          i++;
        }
        out.push("<blockquote>" + aiMdToHtml(q.join("\n")) + "</blockquote>");
        continue;
      }
      var isOl = /^\d+[.)]\s+/.test(line);
      if (/^([-*+])\s+/.test(line) || isOl) {
        flush();
        var items = [];
        while (i < lines.length) {
          var t = String(lines[i]).trim();
          var m = isOl ? t.match(/^\d+[.)]\s+(.*)$/) : t.match(/^[-*+]\s+(.*)$/);
          if (!m) break;
          items.push(m[1]);
          i++;
        }
        var tag = isOl ? "ol" : "ul";
        var lis = items.map(function (x) { return "<li>" + aiInline(aiEsc(x)) + "</li>"; }).join("");
        out.push("<" + tag + ">" + lis + "</" + tag + ">");
        continue;
      }
      para.push(line);
      i++;
    }
    flush();
    return out.join("\n");
  }

  /* ── 도표/이미지: 크게보기 · 다운로드 ──────────────────────── */
  function aiFigIndexOf(node) {
    var figs = aiModal.content ? aiModal.content.querySelectorAll(".fx-ai-fig") : [];
    for (var i = 0; i < figs.length; i++) if (figs[i] === node) return i + 1;
    return 0;
  }

  function aiFigIndex(fig, seed) {
    return aiFigIndexOf(fig) || seed || 1;
  }

  /* 저장 파일 이름 — AI해설_2026-12-02_오후_Q1_도표1 */
  function aiFigName(fig, kind, seed) {
    var idx = aiFigIndex(fig, seed);
    return "AI해설_" + (aiModal.round ? aiModal.round : "해설") + "_Q" + (aiModal.num || "") + "_" +
      (kind === "table" ? "비교표" : "도표") + idx;
  }

  /* 화면에 보이는 이름 — 도표 1 · 2026-12-02 오후 Q1 */
  function aiFigLabel(fig, kind, seed) {
    var idx = aiFigIndex(fig, seed);
    return (kind === "table" ? "비교표 " : "도표 ") + idx +
      (aiModal.round ? " · " + aiModal.round : "") + (aiModal.num ? " Q" + aiModal.num : "");
  }

  function aiFigTools() {
    var bar = document.createElement("div");
    bar.className = "fx-ai-fig-tools";
    var z = document.createElement("button");
    z.type = "button";
    z.className = "fx-ai-fig-btn";
    z.setAttribute("data-ai-zoom", "");
    z.textContent = "🔍 크게보기";
    var d = document.createElement("button");
    d.type = "button";
    d.className = "fx-ai-fig-btn fx-ai-fig-dl";
    d.setAttribute("data-ai-dl", "");
    d.textContent = "💾 다운로드";
    bar.appendChild(z);
    bar.appendChild(d);
    return bar;
  }

  /* node 를 .fx-ai-fig 상자에 담아 원래 자리에 끼운다(스크롤·도구줄 포함). */
  function aiPlaceFig(node, kind, seed) {
    if (!node || !node.parentNode) return null;
    var parent = node.parentNode;
    var after = node.nextSibling;
    var fig = document.createElement("div");
    fig.className = "fx-ai-fig";
    fig.setAttribute("data-ai-kind", kind);
    fig.appendChild(aiFigTools());
    if (kind === "svg") {
      /* 답변의 svg 는 style="width:100%" 로 와서 920px 도표가 356px 로 줄어든다 —
         넓은 도표는 상자 안에서 조금 넓게(520px) 그려 글자를 읽을 수 있게 한다. */
      node.removeAttribute("width");
      node.removeAttribute("height");
      node.style.width = "";
      node.style.height = "";
      node.style.maxWidth = "none";
    }
    if (kind === "svg" || kind === "table") {
      var sc = document.createElement("div");
      sc.className = "fx-ai-scroll";
      fig.appendChild(sc);
      sc.appendChild(node);
    } else {
      fig.appendChild(node);
    }
    fig.__aiNode = node;
    fig.__aiSeed = seed || 0;
    if (kind === "svg") {
      var vb = String(node.getAttribute("viewBox") || "").trim().split(/[\s,]+/);
      if (vb.length === 4 && Number(vb[2]) >= 700) fig.classList.add("is-wide");
    }
    parent.insertBefore(fig, after);
    return fig;
  }

  function aiEnhanceFigures(root) {
    if (!root) return;
    var imgs = [].slice.call(root.querySelectorAll("img"));
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      if (img.closest(".fx-ai-fig")) continue;
      img.setAttribute("loading", "lazy");
      var host = img.closest("figure");
      if (host && host.parentNode === root) {
        host.classList.add("fx-ai-fig");
        host.setAttribute("data-ai-kind", "img");
        host.insertBefore(aiFigTools(), host.firstChild);
        host.__aiNode = img;
        host.__aiSeed = i + 1;
        continue;
      }
      aiPlaceFig(img, "img", i + 1);
    }
    var svgs = [].slice.call(root.querySelectorAll("svg"));
    for (var s = 0; s < svgs.length; s++) {
      var sv = svgs[s];
      if (sv.closest(".fx-ai-fig")) continue;
      var box = sv.getBoundingClientRect();
      if (box.width < 140 || box.height < 70) continue;      /* 아이콘 크기 svg 는 건드리지 않는다 */
      aiPlaceFig(sv, "svg", imgs.length + s + 1);
    }
    var tables = [].slice.call(root.querySelectorAll("table"));
    for (var t = 0; t < tables.length; t++) {
      var tb = tables[t];
      if (tb.closest(".fx-ai-fig")) continue;
      tb.classList.add("fx-ai-tbl");
      aiPlaceFig(tb, "table", imgs.length + svgs.length + t + 1);
    }
  }

  /* ── 모달 공통 ─────────────────────────────────────────────── */
  function aiChip(text, cls) {
    var el = document.createElement("span");
    el.className = "fx-ai-chip" + (cls ? " " + cls : "");
    el.textContent = text;
    return el;
  }

  function aiWhen(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    try {
      return d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    } catch (e) { return ""; }
  }

  function aiLockBody(on) {
    try {
      if (on) document.documentElement.classList.add("fx-ai-lock");
      else document.documentElement.classList.remove("fx-ai-lock");
    } catch (e) {}
  }

  function aiSheet(titleText, extraClass, titleId) {
    var wrap = document.createElement("div");
    wrap.className = "fx-ai-modal" + (extraClass ? " " + extraClass : "");
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-labelledby", titleId || "fxAiTitle");

    var bd = document.createElement("div");
    bd.className = "fx-ai-backdrop";
    bd.setAttribute("data-ai-close", "");
    bd.setAttribute("aria-hidden", "true");

    var panel = document.createElement("div");
    panel.className = "fx-ai-panel";

    var head = document.createElement("div");
    head.className = "fx-ai-head";
    var title = document.createElement("div");
    title.className = "fx-ai-title";
    title.id = titleId || "fxAiTitle";
    title.textContent = titleText;
    var x = document.createElement("button");
    x.type = "button";
    x.className = "fx-ai-x";
    x.setAttribute("aria-label", "닫기");
    x.title = "닫기 (Esc)";
    x.textContent = "✕";
    head.appendChild(title);
    head.appendChild(x);
    panel.appendChild(head);
    wrap.appendChild(bd);
    wrap.appendChild(panel);
    return { wrap: wrap, panel: panel, head: head, title: title, close: x };
  }

  /* ── 상세 모달 ─────────────────────────────────────────────── */
  function aiModalBuild(row, opener) {
    var res = aiResultOf(row);
    if (!row || !res) { aiToast("아직 답변 본문이 서버에 없어요."); return; }
    aiModalClose(true);
    aiModal.opener = null;

    var round = String(row.round || "").trim();
    var num = row.q_num != null ? row.q_num : "";
    aiModal.round = round;
    aiModal.num = String(num).replace(/^\s*[Qq제]\s*/, "").replace(/[.。)\s]+$/, "");
    aiModal.fromHub = !!aiHub.el;
    if (aiHub.el) aiHub.el.style.display = "none";

    var sheet = aiSheet("💡 AI 심화 해설 · " + (round ? round + " " : "") + "Q" + (aiModal.num || ""), "", "fxAiDetailTitle");
    var panel = sheet.panel;
    sheet.close.setAttribute("data-ai-close", "");
    sheet.close.textContent = "✕";

    var meta = document.createElement("div");
    meta.className = "fx-ai-meta";
    var ans = aiStrip(row.correct_answer || "");
    var mine = aiStrip(row.my_answer || "");
    var ansCore = ans.replace(/^정답\s*·\s*/, "");
    if (ans) meta.appendChild(aiChip(ans, "is-ok"));
    if (mine) meta.appendChild(aiChip("내 답 · " + mine, mine && mine === ansCore ? "is-ok" : "is-mine"));
    if (meta.childNodes.length) panel.appendChild(meta);

    var body = document.createElement("div");
    body.className = "fx-ai-body";
    var content = document.createElement("div");
    content.className = "fx-ai-content";
    if (res.kind === "html") {
      content.innerHTML = aiCleanHtml(res.text);
      /* 답변이 라이트 기준 인라인 색을 쓰면 글자가 묻히지 않게 종이 바탕으로 그린다 */
      if (/(?:^|[";\s])(?:color|background|background-color)\s*:\s*(?:#|rgb)/i.test(res.text)) {
        body.classList.add("is-paper");
      }
    } else if (res.kind === "img") {
      var im = document.createElement("img");
      im.src = res.text;
      im.alt = "AI 해설 도표";
      content.appendChild(im);
    } else {
      content.innerHTML = aiMdToHtml(res.text);
    }
    body.appendChild(content);
    panel.appendChild(body);

    var foot = document.createElement("div");
    foot.className = "fx-ai-foot";
    var f1 = document.createElement("span");
    var when = row.done_at ? aiWhen(row.done_at) : "";
    f1.textContent = "라디오 피클이 정리한 AI 심화 해설" + (when ? " · " + when : "");
    var f2 = document.createElement("span");
    f2.textContent = "Esc · 바깥을 눌러 닫기";
    foot.appendChild(f1);
    foot.appendChild(f2);
    panel.appendChild(foot);

    document.body.appendChild(sheet.wrap);
    aiModal.el = sheet.wrap;
    aiModal.content = content;
    aiModal.opener = opener || null;
    aiLockBody(true);

    aiEnhanceFigures(content);
    if (content.querySelector(".fx-ai-fig")) f2.textContent = "도표는 [🔍 크게보기]·[💾 다운로드]로 원본 저장";

    try { sheet.close.focus({ preventScroll: true }); } catch (e) { try { sheet.close.focus(); } catch (e2) {} }
  }

  function aiModalOpen(btn) {
    var qid = btn.getAttribute("data-ai-q") || "";
    var info = aiSlotInfo(qid);
    if (!info.row || !info.res) { aiToast("아직 답변 본문이 서버에 없어요."); return; }
    aiModalBuild(info.row, btn);
  }

  function aiModalClose(keepFocus) {
    if (!aiModal.el) return;
    var opener = aiModal.opener;
    var backToHub = !!aiHub.el;
    if (aiModal.el.parentNode) aiModal.el.parentNode.removeChild(aiModal.el);
    aiModal.el = null;
    aiModal.content = null;
    if (backToHub) {
      aiHub.el.style.display = "";
      try { aiHubRender(); } catch (e) {}
    }
    if (!aiLb.el && !aiHub.el) aiLockBody(false);
    if (!keepFocus && !backToHub && opener && opener.focus) {
      try { opener.focus({ preventScroll: true }); } catch (e) { try { opener.focus(); } catch (e2) {} }
    }
    aiModal.opener = null;
  }

  /* ── 💡 AI 해설 모음 ───────────────────────────────────────── */
  function aiHubIcon(page) {
    if (page === "essay") return "✍️";
    if (page === "pe") return "📝";
    return "🔥";
  }
  function aiHubPageName(page) {
    if (page === "essay") return "서술형";
    if (page === "pe") return "기술사";
    return "화안기";
  }
  function aiHubStamp(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    try {
      return d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    } catch (e) { return ""; }
  }

  function aiHubOpen() {
    if (aiHub.el) {
      aiHub.el.style.display = "";
      aiHubRender();
      aiAnswersFetch();
      return;
    }
    var sheet = aiSheet("💡 AI 해설 모음", "fx-ai-hub", "fxAiHubTitle");
    aiHub.opener = document.activeElement;
    var close = sheet.close;
    close.setAttribute("data-ai-hub-close", "");
    var hubBackdrop = sheet.wrap.querySelector(".fx-ai-backdrop");
    if (hubBackdrop) {
      hubBackdrop.removeAttribute("data-ai-close");
      hubBackdrop.setAttribute("data-ai-hub-close", "");
    }
    var sub = document.createElement("div");
    sub.className = "fx-ai-hub-sub";
    sub.textContent = "요청한 추가 해설과 완료된 답변을 회차별로 모았어요. 완료된 항목을 누르면 심화 해설이 열립니다.";
    sheet.panel.appendChild(sub);
    var body = document.createElement("div");
    body.className = "fx-ai-hub-body";
    sheet.panel.appendChild(body);
    document.body.appendChild(sheet.wrap);
    aiHub.el = sheet.wrap;
    aiLockBody(true);
    aiHubRender();
    aiAnswersFetch();
    try { close.focus({ preventScroll: true }); } catch (e) {}
  }

  function aiHubRender() {
    if (!aiHub.el) return;
    var body = aiHub.el.querySelector(".fx-ai-hub-body");
    if (!body) return;
    var rows = (aiAns.rows || []).slice();
    if (!rows.length) {
      body.innerHTML = "";
      var empty = document.createElement("div");
      empty.className = "fx-ai-hub-empty";
      empty.innerHTML = aiAns.ready
        ? "아직 요청한 추가 해설이 없어요.<br/>문제 카드 아래 <b>[💡 추가 AI 해설 요청]</b> 을 눌러 보세요."
        : "⏳ 서버에서 목록을 불러오는 중…";
      body.appendChild(empty);
      return;
    }

    rows.sort(function (a, b) {
      var ta = Date.parse(a.requested_at || a.done_at || "") || 0;
      var tb = Date.parse(b.requested_at || b.done_at || "") || 0;
      return tb - ta;
    });

    var groups = [];
    var index = {};
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var k = aiNormRound(r.round) + "|" + String(r.page || "");
      if (!index[k]) { index[k] = { round: r.round || "회차 미상", page: r.page || "index", items: [] }; groups.push(index[k]); }
      index[k].items.push(r);
    }
    groups.sort(function (a, b) {
      return (aiDateOf(b.round) || "").localeCompare(aiDateOf(a.round) || "");
    });

    var doneN = 0, waitN = 0;
    for (var c = 0; c < rows.length; c++) { if (aiIsDone(rows[c])) doneN++; else waitN++; }

    body.innerHTML = "";
    var sum = document.createElement("div");
    sum.className = "fx-ai-hub-sum";
    var s1 = aiChip("전체 " + rows.length, "");
    var s2 = aiChip("✅ 완료 " + doneN, "is-ok");
    var s3 = aiChip("⏳ 대기 " + waitN, "is-wait");
    sum.appendChild(s1);
    if (waitN) sum.appendChild(s3);
    sum.appendChild(s2);
    body.appendChild(sum);

    for (var g = 0; g < groups.length; g++) {
      var grp = groups[g];
      var gh = document.createElement("div");
      gh.className = "fx-ai-hub-round";
      var gi = document.createElement("span");
      gi.className = "hub-page";
      gi.textContent = aiHubIcon(grp.page) + " " + aiHubPageName(grp.page);
      var gt = document.createElement("span");
      gt.className = "hub-round-text";
      gt.textContent = grp.round;
      gh.appendChild(gi);
      gh.appendChild(gt);
      body.appendChild(gh);

      for (var j = 0; j < grp.items.length; j++) {
        body.appendChild(aiHubItem(grp.items[j]));
      }
    }
  }

  function aiHubItem(row) {
    var done = aiIsDone(row);
    var res = aiResultOf(row);
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "fx-ai-hub-item" + (res ? "" : " is-wait");
    btn.setAttribute("data-ai-row-id", String(row.id || ""));
    if (!res) btn.disabled = true;

    var ico = document.createElement("span");
    ico.className = "hub-ico";
    ico.textContent = res ? "✅" : (done ? "✅" : "⏳");

    var main = document.createElement("span");
    main.className = "hub-main";
    var top = document.createElement("span");
    top.className = "hub-top";
    var qn = document.createElement("b");
    qn.className = "hub-qnum";
    qn.textContent = "Q" + (row.q_num != null ? row.q_num : "?");
    var state = document.createElement("span");
    state.className = "hub-state " + (res ? "done" : "wait");
    state.textContent = res ? "완료" : (done ? "접수" : "대기");
    top.appendChild(qn);
    top.appendChild(state);

    var q = document.createElement("span");
    q.className = "hub-q";
    q.textContent = aiStrip(row.question || "") || "(문제 지문 없음)";

    var date = document.createElement("span");
    date.className = "hub-date";
    var when = aiHubStamp(row.done_at || row.requested_at || "");
    date.textContent = (done && res ? "정리 " : "요청 ") + (when || "");

    main.appendChild(top);
    main.appendChild(q);
    main.appendChild(date);
    btn.appendChild(ico);
    btn.appendChild(main);
    return btn;
  }

  function aiHubFindRow(id) {
    if (!id) return null;
    for (var i = 0; i < aiAns.rows.length; i++) {
      if (String(aiAns.rows[i].id || "") === id) return aiAns.rows[i];
    }
    return null;
  }

  function aiHubClose() {
    if (!aiHub.el) return;
    var opener = aiHub.opener;
    if (aiHub.el.parentNode) aiHub.el.parentNode.removeChild(aiHub.el);
    aiHub.el = null;
    aiHub.opener = null;
    if (!aiModal.el && !aiLb.el) aiLockBody(false);
    if (opener && opener.focus) {
      try { opener.focus({ preventScroll: true }); } catch (e) { try { opener.focus(); } catch (e2) {} }
    }
  }

  function initAIHub() {
    if (!document.querySelector("[data-fx-aihub-open]")) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fx-aihub-btn";
      btn.setAttribute("data-fx-aihub-open", "");
      btn.setAttribute("aria-label", "AI 해설 모음 열기");
      btn.setAttribute("aria-haspopup", "dialog");
      btn.title = "AI 해설 모음 — 요청·완료된 심화 해설을 한눈에";
      btn.innerHTML = '<span aria-hidden="true">💡</span> AI 해설 모음';
      var calc = document.querySelector("[data-fx-calc-open]");
      var nav = document.querySelector(".pagenav");
      var toggle = document.querySelector("[data-theme-toggle]");
      if (calc && calc.parentNode) {
        calc.insertAdjacentElement("afterend", btn);
        if (!nav) btn.classList.add("fx-aihub-btn--head");
      } else if (nav) {
        nav.insertBefore(btn, nav.firstChild);
      } else if (toggle && toggle.parentNode) {
        btn.classList.add("fx-aihub-btn--head");
        toggle.parentNode.insertBefore(btn, toggle);
      } else {
        return;
      }
    }

    if (aiUi.hubBound) return;
    aiUi.hubBound = true;
    document.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      if (t.closest("[data-fx-aihub-open]")) { ev.preventDefault(); aiHubOpen(); return; }
      if (t.closest("[data-ai-hub-close]")) { ev.preventDefault(); aiHubClose(); return; }
      var item = t.closest("[data-ai-row-id]");
      if (item) {
        ev.preventDefault();
        var row = aiHubFindRow(item.getAttribute("data-ai-row-id"));
        if (!row) return;
        if (!aiResultOf(row)) { aiToast("아직 답변 본문이 없어요. 완료되면 여기서 열립니다."); return; }
        aiModalBuild(row, item);
      }
    });
  }

  /* ── 라이트박스(전체화면 크게보기) ─────────────────────────── */
  function aiLbBtn(attrs, label) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "fx-ai-lb-btn";
    for (var k in attrs) { if (Object.prototype.hasOwnProperty.call(attrs, k)) b.setAttribute(k, attrs[k]); }
    b.textContent = label;
    return b;
  }

  function aiLightboxOpen(node, kind, name, opener, file) {
    if (!node) return;
    aiLightboxClose(true);
    aiLb.kind = kind;
    aiLb.node = node;
    aiLb.name = name || "도표";
    aiLb.file = file || name || "AI해설_도표";
    aiLb.opener = opener || null;
    aiLb.min = 1;
    aiLb.scale = 1;

    var el = document.createElement("div");
    el.className = "fx-ai-lb";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "도표 크게보기");

    var bar = document.createElement("div");
    bar.className = "fx-ai-lb-bar";
    var nm = document.createElement("span");
    nm.className = "fx-ai-lb-name";
    nm.textContent = aiLb.name;
    var zo = aiLbBtn({ "data-lb-zoom": "-1", "aria-label": "축소" }, "−");
    var pct = document.createElement("span");
    pct.className = "fx-ai-lb-pct";
    pct.textContent = "100%";
    var zi = aiLbBtn({ "data-lb-zoom": "1", "aria-label": "확대" }, "＋");
    bar.appendChild(nm);
    bar.appendChild(zo);
    bar.appendChild(pct);
    bar.appendChild(zi);
    if (kind === "svg") bar.appendChild(aiLbBtn({ "data-lb-png": "", "aria-label": "PNG로 저장" }, "🖼 PNG"));
    bar.appendChild(aiLbBtn({ "data-lb-dl": "", "aria-label": "원본 저장" }, "💾"));
    var cl = aiLbBtn({ "data-lb-close": "", "aria-label": "닫기" }, "✕");
    bar.appendChild(cl);

    var body = document.createElement("div");
    body.className = "fx-ai-lb-body";
    var sizer = document.createElement("div");
    sizer.className = "fx-ai-lb-sizer";
    var inner = document.createElement("div");
    inner.className = "fx-ai-lb-inner";
    if (kind === "table") inner.classList.add("is-table");

    var content;
    if (kind === "img") {
      content = new Image();
      content.src = node.currentSrc || node.getAttribute("src") || "";
      content.alt = node.getAttribute("alt") || aiLb.name;
    } else {
      content = node.cloneNode(true);
      if (kind === "table") {
        content.removeAttribute("class");
        content.classList.add("fx-ai-tbl");
      }
      if (kind === "svg") {
        content.removeAttribute("style");
        content.removeAttribute("width");
        content.removeAttribute("height");
      }
    }
    inner.appendChild(content);
    sizer.appendChild(inner);
    body.appendChild(sizer);
    el.appendChild(bar);
    el.appendChild(body);
    document.body.appendChild(el);

    aiLb.el = el;
    aiLb.inner = inner;
    aiLb.sizer = sizer;
    aiLb.body = body;
    aiLb.pct = pct;
    aiLockBody(true);

    if (kind === "img") {
      if (content.complete && content.naturalWidth) aiLbFit();
      else content.addEventListener("load", aiLbFit, { once: true });
      content.addEventListener("error", function () { aiToast("이미지를 불러오지 못했어요."); }, { once: true });
    } else {
      aiLbFit();
    }
    try { cl.focus({ preventScroll: true }); } catch (e) {}
  }

  function aiLbFit() {
    if (!aiLb.el || !aiLb.inner) return;
    var body = aiLb.body;
    var inner = aiLb.inner;
    var avail = Math.max(220, body.clientWidth - 14);
    inner.style.transform = "none";
    inner.style.height = "auto";
    if (aiLb.kind === "img") {
      var im = inner.querySelector("img");
      var nw = im.naturalWidth || 900;
      var nh = im.naturalHeight || 600;
      var w = Math.min(avail, nw);
      im.style.width = w + "px";
      im.style.height = "auto";
      inner.style.width = w + "px";
    } else if (aiLb.kind === "svg") {
      var sv = inner.querySelector("svg");
      var vb = String(sv.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
      var natW = (vb.length === 4 && vb[2]) ? vb[2] : 0;
      var baseSvg = Math.max(avail, Math.min(natW || avail, 1400));
      if (natW && natW <= avail * 1.4) baseSvg = avail;   /* 태블릿은 처음에 전체가 보이게 맞춤 */
      sv.style.width = baseSvg + "px";
      sv.style.height = "auto";
      sv.style.maxWidth = "none";
      inner.style.width = baseSvg + "px";
      aiLb.min = Math.max(0.4, Math.min(1, Math.round((avail / baseSvg) * 100) / 100));
    } else {
      var tb = inner.querySelector("table");
      if (tb) tb.style.width = avail + "px";
      inner.style.width = avail + "px";
    }
    var r = inner.getBoundingClientRect();
    aiLb.baseW = Math.max(80, Math.round(r.width));
    aiLb.baseH = Math.max(60, Math.round(r.height));
    inner.style.width = aiLb.baseW + "px";
    inner.style.height = aiLb.baseH + "px";
    aiLbApplyZoom(aiLb.scale || 1);
  }

  function aiLbApplyZoom(s) {
    if (!aiLb.el) return;
    var lo = aiLb.min || 1;
    var z = Math.max(lo, Math.min(4, s));
    aiLb.scale = z;
    aiLb.inner.style.transformOrigin = "0 0";
    aiLb.inner.style.transform = "scale(" + z + ")";
    aiLb.sizer.style.width = Math.round(aiLb.baseW * z) + "px";
    aiLb.sizer.style.height = Math.round(aiLb.baseH * z) + "px";
    if (aiLb.pct) aiLb.pct.textContent = Math.round(z * 100) + "%";
  }

  function aiLightboxClose(keepFocus) {
    if (!aiLb.el) return;
    var opener = aiLb.opener;
    if (aiLb.el.parentNode) aiLb.el.parentNode.removeChild(aiLb.el);
    aiLb.el = null;
    aiLb.inner = null;
    aiLb.sizer = null;
    aiLb.node = null;
    aiLb.opener = null;
    if (!aiModal.el && !aiHub.el) aiLockBody(false);
    if (!keepFocus && opener && opener.focus) {
      try { opener.focus({ preventScroll: true }); } catch (e) { try { opener.focus(); } catch (e2) {} }
    }
  }

  function aiToast(msg) {
    var old = document.querySelector(".fx-ai-toast");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = document.createElement("div");
    el.className = "fx-ai-toast";
    el.setAttribute("role", "status");
    el.textContent = msg;
    document.body.appendChild(el);
    window.setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3200);
  }

  /* ── 저장 ─────────────────────────────────────────────────── */
  function aiSlug(s) {
    return String(s || "").replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "_").replace(/_+/g, "_").slice(0, 70) || "AI해설_도표";
  }

  function aiExtOf(url) {
    var m = String(url || "").split("?")[0].split("#")[0].match(/\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i);
    return m ? m[1].toLowerCase().replace("jpeg", "jpg") : "";
  }

  function aiSaveBlob(blob, name) {
    try {
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.rel = "noopener";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      window.setTimeout(function () {
        try { URL.revokeObjectURL(url); } catch (e) {}
        if (a.parentNode) a.parentNode.removeChild(a);
      }, 1500);
      return true;
    } catch (e) {
      aiToast("저장하지 못했어요. 이미지를 길게 눌러 저장해 주세요.");
      return false;
    }
  }

  function aiDownloadImg(img, name) {
    var url = img.currentSrc || img.getAttribute("src") || "";
    if (!url) { aiToast("이미지 주소를 찾지 못했어요."); return; }
    var same = false;
    try { same = new URL(url, location.href).origin === location.origin; } catch (e) { same = false; }
    if (same) {
      var a = document.createElement("a");
      a.href = url;
      a.download = aiSlug(name) + "." + (aiExtOf(url) || "png");
      a.rel = "noopener";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      window.setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 800);
      aiToast("이미지를 저장했어요.");
      return;
    }
    window.fetch(url, { mode: "cors", cache: "no-store" })
      .then(function (r) { if (!r || !r.ok) throw new Error(String(r ? r.status : 0)); return r.blob(); })
      .then(function (b) {
        var type = String(b.type || "");
        var ext = /svg/.test(type) ? "svg" : /jpe?g/.test(type) ? "jpg" : /webp/.test(type) ? "webp" : /png/.test(type) ? "png" : (aiExtOf(url) || "png");
        if (aiSaveBlob(b, aiSlug(name) + "." + ext)) aiToast("이미지를 저장했어요.");
      })
      .catch(function () {
        try { window.open(url, "_blank", "noopener"); } catch (e) {}
        aiToast("새 창에서 이미지를 길게 눌러 저장해 주세요.");
      });
  }

  /** SVG 를 원본 크기(width/height = viewBox)로 직렬화한다. */
  function aiSvgString(svg) {
    var c = svg.cloneNode(true);
    if (!c.getAttribute("xmlns")) c.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    var vb = String(c.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
    var r = svg.getBoundingClientRect();
    var w = (vb.length === 4 && vb[2]) ? vb[2] : (Math.round(r.width) || 800);
    var h = (vb.length === 4 && vb[3]) ? vb[3] : (Math.round(r.height) || 600);
    if (!c.getAttribute("width")) c.setAttribute("width", String(w));
    if (!c.getAttribute("height")) c.setAttribute("height", String(h));
    return { text: new XMLSerializer().serializeToString(c), w: w, h: h };
  }

  function aiDownloadSvg(svg, name) {
    try {
      var out = aiSvgString(svg);
      if (aiSaveBlob(new Blob([out.text], { type: "image/svg+xml;charset=utf-8" }), aiSlug(name) + ".svg")) {
        aiToast("도표를 SVG 원본으로 저장했어요.");
      }
    } catch (e) { aiToast("SVG 도표를 저장하지 못했어요."); }
  }

  /** SVG → PNG(2배) — 갤탭·폰 갤러리에서 바로 보이게. */
  function aiDownloadSvgPng(svg, name) {
    try {
      var out = aiSvgString(svg);
      var url = URL.createObjectURL(new Blob([out.text], { type: "image/svg+xml;charset=utf-8" }));
      var im = new Image();
      im.onload = function () {
        try {
          var scale = 2;
          var cv = document.createElement("canvas");
          cv.width = Math.round(out.w * scale);
          cv.height = Math.round(out.h * scale);
          var ctx = cv.getContext("2d");
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, cv.width, cv.height);
          ctx.drawImage(im, 0, 0, cv.width, cv.height);
          URL.revokeObjectURL(url);
          if (cv.toBlob) {
            cv.toBlob(function (b) {
              if (b && aiSaveBlob(b, aiSlug(name) + "_2x.png")) aiToast("도표를 PNG(2배)로 저장했어요.");
              else if (!b) aiToast("PNG 로 바꾸지 못했어요. [💾]로 SVG 를 받아 주세요.");
            }, "image/png");
          } else {
            aiToast("이 브라우저는 PNG 변환을 지원하지 않아요. [💾]로 SVG 를 받아 주세요.");
          }
        } catch (e) {
          try { URL.revokeObjectURL(url); } catch (e2) {}
          aiToast("PNG 로 바꾸지 못했어요. [💾]로 SVG 를 받아 주세요.");
        }
      };
      im.onerror = function () {
        try { URL.revokeObjectURL(url); } catch (e) {}
        aiToast("PNG 로 바꾸지 못했어요. [💾]로 SVG 를 받아 주세요.");
      };
      im.src = url;
    } catch (e) { aiToast("PNG 로 저장하지 못했어요. [💾]로 SVG 를 받아 주세요."); }
  }

  function aiDownloadCsv(table, name) {
    try {
      var rows = table.querySelectorAll("tr");
      var lines = [];
      for (var i = 0; i < rows.length; i++) {
        var cells = rows[i].querySelectorAll("th,td");
        var line = [];
        for (var j = 0; j < cells.length; j++) {
          var t = String(cells[j].textContent || "").replace(/\s+/g, " ").trim().replace(/"/g, '""');
          line.push('"' + t + '"');
        }
        lines.push(line.join(","));
      }
      var blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
      if (aiSaveBlob(blob, aiSlug(name) + ".csv")) aiToast("비교표를 CSV 로 저장했어요.");
    } catch (e) { aiToast("표를 저장하지 못했어요."); }
  }

  function aiDownload(kind, node, name) {
    if (!node) return;
    if (kind === "table") aiDownloadCsv(node, name);
    else if (kind === "svg") aiDownloadSvg(node, name);
    else aiDownloadImg(node, name);
  }

  /* ── 초기화 ────────────────────────────────────────────────── */
  function initAIExplain() {
    aiAnsCacheLoad();
    aiPaintSlots();
    if (!aiUi.bound) {
      aiUi.bound = true;

      document.addEventListener("click", function (ev) {
        var t = ev.target;
        if (!t || !t.closest) return;

        if (t.closest("[data-lb-close]")) { ev.preventDefault(); aiLightboxClose(); return; }
        var lz = t.closest("[data-lb-zoom]");
        if (lz) {
          ev.preventDefault();
          aiLbApplyZoom((aiLb.scale || 1) + Number(lz.getAttribute("data-lb-zoom")) * 0.5);
          return;
        }
        if (t.closest("[data-lb-png]")) {
          ev.preventDefault();
          if (aiLb.node) aiDownloadSvgPng(aiLb.node, aiLb.file);
          return;
        }
        if (t.closest("[data-lb-dl]")) {
          ev.preventDefault();
          if (aiLb.node) aiDownload(aiLb.kind, aiLb.node, aiLb.file);
          return;
        }
        if (t.closest("[data-ai-close]")) { ev.preventDefault(); aiModalClose(); return; }
        var z = t.closest("[data-ai-zoom]");
        if (z) {
          ev.preventDefault();
          var figZ = z.closest(".fx-ai-fig");
          if (figZ && figZ.__aiNode) {
            var kindZ = figZ.getAttribute("data-ai-kind") || "img";
            aiLightboxOpen(figZ.__aiNode, kindZ, aiFigLabel(figZ, kindZ, figZ.__aiSeed), z, aiFigName(figZ, kindZ, figZ.__aiSeed));
          }
          return;
        }
        var d = t.closest("[data-ai-dl]");
        if (d) {
          ev.preventDefault();
          var figD = d.closest(".fx-ai-fig");
          if (figD && figD.__aiNode) {
            var kindD = figD.getAttribute("data-ai-kind") || "img";
            aiDownload(kindD, figD.__aiNode, aiFigName(figD, kindD, figD.__aiSeed));
          }
          return;
        }
        var viewBtn = t.closest(".ai-view-btn[data-ai-view='1']");
        if (viewBtn) { ev.preventDefault(); aiModalOpen(viewBtn); return; }
        var reqBtn = t.closest(".ai-req-btn");
        if (reqBtn) { ev.preventDefault(); aiRequest(reqBtn); return; }
        var img = t.closest(".fx-ai-body img");
        if (img) {
          ev.preventDefault();
          var figI = img.closest(".fx-ai-fig");
          aiLightboxOpen(img, "img", figI ? aiFigLabel(figI, "img", figI.__aiSeed) : "도표", img, figI ? aiFigName(figI, "img", figI.__aiSeed) : "");
        }
      });

      /* 두 번 누르면 2배 — 폰에서 확대/원래대로 */
      document.addEventListener("dblclick", function (ev) {
        var t = ev.target;
        if (!aiLb.el || !t || !t.closest) return;
        if (!t.closest(".fx-ai-lb-body")) return;
        aiLbApplyZoom(aiLb.scale > 1 ? 1 : 2);
      });

      document.addEventListener("keydown", function (ev) {
        if (ev.key === "Escape") {
          if (aiLb.el) { ev.preventDefault(); aiLightboxClose(); return; }
          if (aiModal.el) { ev.preventDefault(); aiModalClose(); return; }
          if (aiHub.el) { ev.preventDefault(); aiHubClose(); return; }
        }
        if (ev.key !== "Tab") return;
        var root = null;
        if (aiLb.el) root = aiLb.el;
        else if (aiModal.el) root = aiModal.el.querySelector(".fx-ai-panel");
        else if (aiHub.el) root = aiHub.el.querySelector(".fx-ai-panel");
        if (!root) return;
        var f = [].slice.call(root.querySelectorAll('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"]),input,select,textarea'));
        if (!f.length) return;
        var first = f[0];
        var last = f[f.length - 1];
        if (!root.contains(document.activeElement)) { ev.preventDefault(); first.focus(); return; }
        if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
        else if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      });

      window.addEventListener("resize", function () {
        if (aiLb.el) { aiLb.scale = 1; aiLbFit(); }
      });

      if (window.MutationObserver && document.body) {
        var queued = false;
        var mo = new MutationObserver(function () {
          if (queued) return;
          queued = true;
          window.setTimeout(function () { queued = false; aiPaintSlots(); }, 80);
        });
        mo.observe(document.body, { childList: true, subtree: true });
      }
    }

    aiAnswersFetch();
  }

  function boot() {
    initTheme();
    initModelToggle();
    syncCountLabels();
    watchProgress();
    initStudyTimer();   // 탭바의 초소형 공부 타이머 — 복제(initStickyNav) 전에 넣어야 고정 탭바에도 함께 복사된다
    initCalc();         // 🧮 계산기 버튼도 같은 이유로 복제 전에 넣는다
    initAIHub();        // 💡 AI 해설 모음 버튼 — 🧮 옆(고정 탭바에도 함께 복제된다)
    initAIExplain();    // 💡 추가 AI 해설 요청·📖 AI 답변 보기 (문제가 그려진 뒤 MutationObserver 가 채운다)
    initStickyNav();
    initRadio();
    initNavMore();      // 폰 상단 탭 1줄 + ⋯ 더보기 — 탭 주입이 끝난 뒤(2026-12-13)
    // 폰트·이미지 로드 후 한 번 더(진행 바 초기값)
    window.setTimeout(function () { syncProgress(); syncCountLabels(); }, 300);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  // 페이지 스크립트가 필요하면 직접 호출할 수 있게 노출
  window.fxSetRing = setRing;
  window.fxSyncProgress = syncProgress;
})();
