/* ============================================================
   fx.js — 공통 UI 스크립트 (다크 모드 · 진행 링 · 문항 수 표기
           · 상단 고정 탭바 · 🎧 라디오 이어듣기/반복 재생
           · 🧮 팝업 계산기 · 💡 추가 AI 해설 요청 버튼)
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
       lead  = ⏱️ 공부시간 + 공부 타이머 (왼쪽에 붙박이)
       scroll = 나머지 탭 (남은 폭 안에서만 가로 스크롤)
       400px 폰에서 탭바 자체가 넘치지 않고, 타이머는 늘 같은 자리에 있다. */
    splitFixedNav(bar);

    var on = false;
    var queued = false;

    function paint() {
      queued = false;
      // 원래 탭 줄이 화면 위로 완전히 빠진 뒤에만 고정 탭바를 띄운다
      var next = src.getBoundingClientRect().bottom <= 0;
      if (next === on) return;
      on = next;
      if (next) bar.classList.add("is-on");
      else bar.classList.remove("is-on");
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

  /** 고정 탭바를 [lead(공부시간·타이머) | scroll(탭들)] 로 재배치한다. */
  function splitFixedNav(bar) {
    var study = bar.querySelector(".nav-badge--study");
    var timer = bar.querySelector("[data-fx-st]");
    var calc = bar.querySelector("[data-fx-calc-open]");
    if (!study && !timer && !calc) return;

    var lead = document.createElement("div");
    lead.className = "fx-nav-lead";
    var scroll = document.createElement("div");
    scroll.className = "fx-nav-scroll";

    if (study) lead.appendChild(study);
    if (timer) lead.appendChild(timer);
    if (calc) lead.appendChild(calc);   /* 🧮 계산기 — 스크롤과 상관없이 늘 같은 자리 */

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

  /* ── 💡 추가 AI 해설 요청 버튼 ────────────────────────────
     2026-12-02 · ?v=20
     · 문제·모범답안 영역 아래 [💡 추가 AI 해설 요청] 버튼을 붙인다.
       (페이지가 .ai-explain-slot[data-ai-q] 자리를 비워 두면 여기서 채운다)
     · 누르면 Supabase quiz_sync 의 전용 행(sync_key =
       yooninsu1_ai_explain_requests_v1)에 요청을 하나 더해 올린다.
       GET → payload.requests 에 append → PATCH, 행이 없으면 POST.
     · 한 번 보낸 문항은 localStorage 에 남겨 버튼이
       [✅ 추가 해설 요청됨 (라디오 피클 확인 중)] 으로 바뀌고 다시 눌리지 않는다.
     · 보내는 값: 문제 지문·보기·내 답·정답·해설 본문(페이지 DOM·QUESTIONS 에서 읽음). */
  var AI_SUPABASE = "https://rodxhpayhngqnovhkvdu.supabase.co";
  var AI_ANON = "sb_publishable_p1p98fSWfUK8g2zTP2GXGw_9Q4s6_MK";
  var AI_SYNC = "yooninsu1_ai_explain_requests_v1";
  var AI_REST = AI_SUPABASE + "/rest/v1/quiz_sync";
  var AI_STORE = "fx_ai_explain_req_v1";
  var AI_LABEL = "💡 추가 AI 해설 요청";
  var AI_DONE = "✅ 추가 해설 요청됨 (라디오 피클 확인 중)";
  var aiUi = { bound: false, timer: 0 };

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

  /** 어느 페이지인지 — index | pe | essay */
  function aiPage() {
    var p = String((window.location && window.location.pathname) || "").toLowerCase();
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

  /** 버튼 하나의 회차 — 서술형 qid 는 "2026-12-01 저녁::Q1" 처럼 회차가 앞에 붙는다. */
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

  /* 페이지가 window.fxAIPayload(qid) 를 정의해 두면 그 값을 먼저 쓴다(서술형). */
  function aiBuild(qid) {
    if (typeof window.fxAIPayload === "function") {
      try {
        var hook = window.fxAIPayload(qid);
        if (hook && hook.question) {
          hook.page = hook.page || aiPage();
          hook.round = hook.round || aiRound();
          if (hook.q_num == null) hook.q_num = qid;
          return hook;
        }
      } catch (e) {}
    }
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
              String(it.q_num) === String(req.q_num) && it.status !== "done") { dup = true; break; }
        }
        if (dup) return { ok: true, dup: true };
        list.push(req);
        var payload = { requests: list, updatedAt: new Date().toISOString() };
        if (row) {
          return window.fetch(AI_REST + "?sync_key=eq." + encodeURIComponent(AI_SYNC), {
            method: "PATCH",
            headers: Object.assign(aiHeaders(), { "Prefer": "return=minimal" }),
            body: JSON.stringify({ payload: payload }),
            signal: sig
          }).then(function (r) {
            if (!r || !r.ok) throw new Error("PATCH " + (r ? r.status : 0));
            return { ok: true };
          });
        }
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

  function aiPaint(btn, note, done) {
    if (!btn) return;
    btn.classList.toggle("is-done", !!done);
    btn.disabled = !!done;
    if (btn.textContent !== (done ? AI_DONE : AI_LABEL)) {
      btn.textContent = done ? AI_DONE : AI_LABEL;
    }
    if (note && done) note.textContent = "요청이 서버에 저장됐어요 · 다음 라디오·해설에 반영됩니다.";
  }

  function aiRequest(btn) {
    if (!btn) return;
    if (aiUi.timer) {
      var busy = btn.parentNode ? btn.parentNode.querySelector("[data-ai-note]") : null;
      if (busy) busy.textContent = "⏳ 앞선 요청을 보내는 중이에요. 잠시 뒤 다시 눌러 주세요.";
      return;
    }
    var qid = btn.getAttribute("data-ai-q") || "";
    var key = btn.getAttribute("data-ai-key") || aiKeyOf(aiPage(), aiRoundOf(qid), qid);
    var slot = btn.parentNode;
    var note = slot ? slot.querySelector("[data-ai-note]") : null;
    if (aiStore()[key]) { aiPaint(btn, note, true); return; }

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

    btn.disabled = true;
    btn.textContent = "⏳ 요청 보내는 중…";
    if (note) note.textContent = "";
    aiUi.timer = window.setTimeout(function () { aiUi.timer = 0; }, 15000);

    aiSend(req).then(function (res) {
      if (aiUi.timer) { window.clearTimeout(aiUi.timer); aiUi.timer = 0; }
      if (!res || !res.ok) {
        btn.disabled = false;
        btn.textContent = AI_LABEL;
        if (note) note.textContent = "⚠️ 요청을 보내지 못했어요. 잠시 뒤 다시 눌러 주세요.";
        return;
      }
      var store = aiStore();
      store[key] = { id: req.id, at: req.requested_at, round: req.round, q_num: req.q_num };
      aiStoreSave(store);
      aiPaint(btn, note, true);
    });
  }

  /* .ai-explain-slot[data-ai-q] 마다 버튼을 한 번만 채운다(페이지가 다시 그려도 재사용). */
  function aiPaintSlots() {
    var slots = document.querySelectorAll(".ai-explain-slot[data-ai-q]");
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      if (slot.getAttribute("data-ai-ready") === "1") continue;
      var qid = slot.getAttribute("data-ai-q") || "";
      if (!qid) continue;
      slot.setAttribute("data-ai-ready", "1");

      var key = aiKeyOf(aiPage(), aiRoundOf(qid), qid);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ai-req-btn";
      btn.setAttribute("data-ai-q", qid);
      btn.setAttribute("data-ai-key", key);
      btn.setAttribute("aria-label", "이 문제를 한 번 더 해설해 달라고 요청");
      btn.title = "이 문제를 라디오 피클(윤인수 님 비서)에게 한 번 더 해설해 달라고 요청합니다. 문제·내 답·정답·해설이 함께 전달돼요.";
      btn.textContent = AI_LABEL;

      var note = document.createElement("span");
      note.className = "ai-req-note";
      note.setAttribute("data-ai-note", "");

      slot.appendChild(btn);
      slot.appendChild(note);
      aiPaint(btn, note, !!aiStore()[key]);
    }
  }

  function initAIExplain() {
    aiPaintSlots();
    if (aiUi.bound) return;
    aiUi.bound = true;

    document.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest(".ai-req-btn") : null;
      if (!btn) return;
      ev.preventDefault();
      aiRequest(btn);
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

  function boot() {
    initTheme();
    initModelToggle();
    syncCountLabels();
    watchProgress();
    initStudyTimer();   // 탭바의 초소형 공부 타이머 — 복제(initStickyNav) 전에 넣어야 고정 탭바에도 함께 복사된다
    initCalc();         // 🧮 계산기 버튼도 같은 이유로 복제 전에 넣는다
    initAIExplain();    // 💡 추가 AI 해설 요청 버튼 (문제가 그려진 뒤 MutationObserver 가 채운다)
    initStickyNav();
    initRadio();
    // 폰트·이미지 로드 후 한 번 더(진행 바 초기값)
    window.setTimeout(function () { syncProgress(); syncCountLabels(); }, 300);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  // 페이지 스크립트가 필요하면 직접 호출할 수 있게 노출
  window.fxSetRing = setRing;
  window.fxSyncProgress = syncProgress;
})();
