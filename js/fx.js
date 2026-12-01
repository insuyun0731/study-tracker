/* ============================================================
   fx.js — 공통 UI 스크립트 (다크 모드 · 진행 링 · 문항 수 표기)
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

  function boot() {
    initTheme();
    initModelToggle();
    syncCountLabels();
    watchProgress();
    // 폰트·이미지 로드 후 한 번 더(진행 바 초기값)
    window.setTimeout(function () { syncProgress(); syncCountLabels(); }, 300);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  // 페이지 스크립트가 필요하면 직접 호출할 수 있게 노출
  window.fxSetRing = setRing;
  window.fxSyncProgress = syncProgress;
})();
