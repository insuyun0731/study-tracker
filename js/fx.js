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

  function boot() {
    initTheme();
    initModelToggle();
    syncCountLabels();
    watchProgress();
    initCalc();         // 🧮 팝업 계산기 (?v=18)
    // 폰트·이미지 로드 후 한 번 더(진행 바 초기값)
    window.setTimeout(function () { syncProgress(); syncCountLabels(); }, 300);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  // 페이지 스크립트가 필요하면 직접 호출할 수 있게 노출
  window.fxSetRing = setRing;
  window.fxSyncProgress = syncProgress;
})();
