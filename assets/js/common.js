/* ==========================================================================
   머니툴킷 · 공용 스크립트
   - 테마(라이트/다크) 토글
   - 숫자 포맷/파싱/클램프 유틸
   - 빠른 금액 칩, 슬라이더 게이지, 클립보드 복사, 토스트
   ========================================================================== */
(function () {
  "use strict";

  var MT = (window.MT = window.MT || {});

  /* ---------- DOM ---------- */
  MT.$ = function (sel, root) { return (root || document).querySelector(sel); };
  MT.$$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  /* ---------- 숫자 ---------- */
  MT.fmt = function (n) {
    if (!isFinite(n)) return "0";
    return Math.round(n).toLocaleString("ko-KR");
  };
  MT.won = function (n) { return MT.fmt(n) + "원"; };
  MT.num = function (v) {
    if (typeof v === "number") return isFinite(v) ? v : 0;
    var n = Number(String(v == null ? "" : v).replace(/[^0-9.-]/g, ""));
    return isFinite(n) ? n : 0;
  };
  MT.clamp = function (n, min, max) {
    return Math.min(max, Math.max(min, n));
  };
  MT.pct = function (n, digits) {
    if (!isFinite(n)) return "0%";
    var d = typeof digits === "number" ? digits : 1;
    return n.toFixed(d).replace(/\.0$/, "") + "%";
  };

  /* ---------- 토스트 ---------- */
  var toastEl = null, toastTimer = null;
  MT.toast = function (msg) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    // 강제 리플로우 후 클래스 부여 (전환 효과)
    void toastEl.offsetWidth;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 2200);
  };

  /* ---------- 클립보드 ---------- */
  MT.copy = function (text) {
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () {
        MT.toast("결과를 복사했어요");
      }, function () {
        MT.toast(fallback() ? "결과를 복사했어요" : "복사가 안 됐어요. 직접 선택해 주세요");
      });
    } else {
      MT.toast(fallback() ? "결과를 복사했어요" : "복사가 안 됐어요. 직접 선택해 주세요");
    }
  };

  /* ---------- 테마 ---------- */
  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") || "light";
  }
  function applyTheme(theme, persist) {
    document.documentElement.setAttribute("data-theme", theme);
    if (persist) {
      try { localStorage.setItem("mt-theme", theme); } catch (e) {}
    }
    var btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.setAttribute("aria-pressed", String(theme === "dark"));
      btn.setAttribute("aria-label", theme === "dark" ? "라이트 모드로 바꾸기" : "다크 모드로 바꾸기");
      btn.setAttribute("title", theme === "dark" ? "라이트 모드" : "다크 모드");
    }
    var meta = document.querySelector('meta[name="theme-color"]:not([media])');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#070b14" : "#f4f6fb");
  }
  MT.applyTheme = applyTheme;

  function initTheme() {
    applyTheme(currentTheme(), false);
    var btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.addEventListener("click", function () {
        applyTheme(currentTheme() === "dark" ? "light" : "dark", true);
      });
    }
    // 저장된 설정이 없으면 시스템 변경을 따라감
    var stored = null;
    try { stored = localStorage.getItem("mt-theme"); } catch (e) {}
    if (!stored && window.matchMedia) {
      var mq = window.matchMedia("(prefers-color-scheme: dark)");
      var onChange = function (e) {
        var s = null;
        try { s = localStorage.getItem("mt-theme"); } catch (err) {}
        if (!s) applyTheme(e.matches ? "dark" : "light", false);
      };
      if (mq.addEventListener) mq.addEventListener("change", onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }
  }

  /* ---------- 슬라이더 게이지 ---------- */
  MT.paintRange = function (input) {
    var min = Number(input.min || 0);
    var max = Number(input.max || 100);
    var val = Number(input.value || 0);
    var ratio = max > min ? (val - min) / (max - min) : 0;
    input.style.setProperty("--pct", MT.clamp(ratio * 100, 0, 100).toFixed(1) + "%");
    var out = input.parentElement && input.parentElement.querySelector(".range-value");
    if (out && input.dataset.rangeText !== "off") {
      out.textContent = MT.num(input.value).toLocaleString("ko-KR") +
        (input.dataset.rangeSuffix || "");
    }
  };

  /* ---------- 금액 입력 포맷 (1,000 단위 콤마) ---------- */
  MT.formatMoneyInput = function (input) {
    if (!input) return;
    var raw = String(input.value).replace(/,/g, "").trim();
    if (raw === "") { input.value = ""; return; }
    input.value = MT.num(raw).toLocaleString("ko-KR");
  };

  function initMoneyInputs(root) {
    MT.$$("input[data-money]", root).forEach(function (input) {
      if (input.dataset.moneyBound) return;
      input.dataset.moneyBound = "1";
      input.addEventListener("focus", function () {
        input.value = String(input.value).replace(/,/g, "");
      });
      input.addEventListener("blur", function () {
        MT.formatMoneyInput(input);
      });
      if (input.value) MT.formatMoneyInput(input);
    });
  }
  MT.initMoneyInputs = initMoneyInputs;

  /* ---------- 빠른 금액 칩 ----------
     <button class="chip" data-chip="+100000" data-target="#amount">+10만</button>
     data-chip : 더할 금액(+100000) 또는 절대값(500000)
     data-target: 대상 input 셀렉터
  */
  MT.initChips = function (root) {
    (root || document).addEventListener("click", function (e) {
      var chip = e.target.closest("[data-chip]");
      if (!chip) return;
      var target = document.querySelector(chip.dataset.target || "#amount");
      if (!target) return;
      var value = MT.num(target.value);
      var delta = Number(chip.dataset.chip);
      var next = chip.dataset.chipMode === "set" ? delta : value + delta;
      next = Math.max(0, Math.round(next));
      target.value = target.hasAttribute("data-money") ? next.toLocaleString("ko-KR") : next;
      target.dispatchEvent(new Event("input", { bubbles: true }));      target.focus({ preventScroll: true });
    });
  };

  /* ---------- 연도 ---------- */
  function initYear() {
    MT.$$("[data-year]").forEach(function (el) {
      el.textContent = String(new Date().getFullYear());
    });
  }

  /* ---------- 상단 빠른 이동: 현재 페이지 칩이 가려졌을 때만 최소한으로 스크롤 ---------- */
  function initQuickNav() {
    var list = document.querySelector(".quicknav-list");
    if (!list) return;
    var cur = list.querySelector('[aria-current="page"]');
    if (!cur) return;
    if (list.scrollWidth <= list.clientWidth + 1) return;
    var cl = cur.getBoundingClientRect();
    var ll = list.getBoundingClientRect();
    var pad = 8;
    if (cl.left < ll.left + pad) {
      list.scrollLeft = Math.max(0, list.scrollLeft + (cl.left - ll.left) - pad);
    } else if (cl.right > ll.right - pad) {
      list.scrollLeft = list.scrollLeft + (cl.right - ll.right) + pad;
    }
  }
  window.addEventListener("resize", initQuickNav, { passive: true });

  /* ---------- 부트 ---------- */
  function boot() {
    initTheme();
    initYear();
    initQuickNav();
    setTimeout(initQuickNav, 400);
    initMoneyInputs(document);
    MT.initChips(document);
    MT.$$('input[type="range"]').forEach(function (r) {
      MT.paintRange(r);
      r.addEventListener("input", function () { MT.paintRange(r); });
    });
    MT.$$("[data-copy-target]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var el = document.querySelector(btn.dataset.copyTarget);
        if (el) MT.copy((el.value != null ? el.value : el.textContent).trim());
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
