/* ==========================================================================
   전월세 전환율 · 월세 계산기
   - 전세 → 월세 (보증금 낮추기), 월세 → 전세 (보증금 올리기)
   - 주택임대차보호법 제7조의2 · 시행령 제9조 법정 상한(기준금리 + 2%p, 최대 10%)
   - 법정 상한 초과 여부, 전세대출 이자 비교, 보증금별 월세 시나리오
   ========================================================================== */
(function () {
  "use strict";

  var MT = window.MT || {};

  /* ---------- 법정 기준값 ----------
     기준금리: 한국은행 2026.11.26 인상 → 연 3.25% (12월 추가 결정 회의 없음)
     가산 이율: 주택임대차보호법 시행령 제9조 제2항 → 연 2%p
     절대 상한: 같은 조 제1항 → 연 1할(10%)
     → 법정 전환율 상한 = min(10%, 기준금리 + 2%p) = 5.25%
  */
  var BASE_RATE = 3.25;
  var CAP_ADD = 2;
  var HARD_CAP = 10;
  var MAX_AMOUNT = 10000000000; // 100억 원

  function round2(n) { return Math.round(n * 100) / 100; }

  function capRate(baseRate) {
    var base = typeof baseRate === "number" && isFinite(baseRate) ? baseRate : BASE_RATE;
    return Math.min(HARD_CAP, round2(base + CAP_ADD));
  }

  function amount(v) {
    var n = Number(String(v == null ? "" : v).replace(/[^0-9.-]/g, ""));
    if (!isFinite(n) || n < 0) n = 0;
    return Math.min(MAX_AMOUNT, Math.round(n));
  }

  function rateOf(v) {
    var n = Number(String(v == null ? "" : v).replace(/[^0-9.]/g, ""));
    if (!isFinite(n) || n < 0) n = 0;
    return Math.min(HARD_CAP, round2(n));
  }

  /* 전환 대상 금액에서 임대료 구하기: 연 임대료 = 금액 × 전환율, 월세 = 연 임대료 ÷ 12 */
  function rentOf(converted, rate, baseRate) {
    var annual = Math.round(converted * rate / 100);
    var monthly = Math.round(annual / 12);
    var cap = capRate(baseRate);
    var capAnnual = Math.round(converted * cap / 100);
    var capMonthly = Math.round(capAnnual / 12);
    return {
      annual: annual,
      monthly: monthly,
      capAnnual: capAnnual,
      capMonthly: capMonthly,
      excess: Math.max(0, monthly - capMonthly)
    };
  }

  /* 전세 → 월세 */
  function toMonthly(jeonseInput, keepInput, rateInput, baseRate) {
    var jeonse = amount(jeonseInput);
    var keep = Math.min(amount(keepInput), jeonse);
    var rate = rateOf(rateInput);
    var cap = capRate(baseRate);
    var converted = jeonse - keep;
    var r = rentOf(converted, rate, baseRate);
    return {
      jeonse: jeonse,
      keep: keep,
      converted: converted,
      rate: rate,
      capRate: cap,
      annual: r.annual,
      monthly: r.monthly,
      capMonthly: r.capMonthly,
      excess: r.excess,
      overCap: rate > cap + 1e-9
    };
  }

  /* 월세 → 전세: 환산 전세보증금 = 보증금 + (월세 × 12 ÷ 전환율) */
  function toJeonse(depositInput, monthlyInput, rateInput, baseRate) {
    var deposit = amount(depositInput);
    var monthly = amount(monthlyInput);
    var rate = rateOf(rateInput);
    var cap = capRate(baseRate);
    var converted = rate > 0 ? Math.round(monthly * 12 * 100 / rate) : 0;
    var r = rentOf(converted, rate, baseRate);
    return {
      deposit: deposit,
      monthly: monthly,
      converted: converted,
      jeonse: deposit + converted,
      rate: rate,
      capRate: cap,
      annual: monthly * 12,
      capMonthly: r.capMonthly,
      excess: Math.max(0, monthly - r.capMonthly),
      overCap: rate > cap + 1e-9,
      valid: rate > 0
    };
  }

  /* 전세대출 월 이자(원금균등 아님, 이자만) */
  function loanMonthly(amountWon, ratioPct, loanRatePct) {
    var base = amount(amountWon);
    var ratio = Math.max(0, Math.min(100, Number(ratioPct) || 0));
    var lr = Math.max(0, Math.min(30, Number(loanRatePct) || 0));
    return Math.round(base * (ratio / 100) * (lr / 100) / 12);
  }

  MT.JR = {
    BASE_RATE: BASE_RATE,
    CAP_ADD: CAP_ADD,
    HARD_CAP: HARD_CAP,
    MAX_AMOUNT: MAX_AMOUNT,
    capRate: capRate,
    amount: amount,
    rateOf: rateOf,
    rentOf: rentOf,
    toMonthly: toMonthly,
    toJeonse: toJeonse,
    loanMonthly: loanMonthly
  };

  /* ---------- DOM ---------- */
  if (typeof document === "undefined" || !document.getElementById("mode-to-monthly")) return;

  var $ = MT.$, num = MT.num, fmt = MT.fmt, won = MT.won;
  var cap = capRate();

  var el = {
    modeToMonthly: $("#mode-to-monthly"),
    modeToJeonse: $("#mode-to-jeonse"),
    groupMonthly: $("#group-to-monthly"),
    groupJeonse: $("#group-to-jeonse"),
    jeonse: $("#jeonse"),
    jeonseRange: $("#jeonse-range"),
    keep: $("#keep"),
    keepHint: $("#keep-hint"),
    deposit: $("#deposit"),
    monthly: $("#monthly"),
    rate: $("#rate"),
    rateNum: $("#rate-num"),
    capHint: $("#cap-hint"),
    loanRate: $("#loan-rate"),
    loanRatio: $("#loan-ratio"),

    kicker: $("#result-kicker"),
    amountOut: $("#result-amount"),
    caption: $("#result-caption"),
    badge: $("#result-badge"),
    statCap: $("#stat-cap"),
    statAnnual: $("#stat-annual"),
    statEquiv: $("#stat-equiv"),
    statEquivK: $("#stat-equiv-k"),
    statRate: $("#stat-rate"),

    rows: $("#rows"),
    note: $("#result-note"),

    outCapRate: $("#out-cap-rate"),
    outCapMonthly: $("#out-cap-monthly"),
    outExcess: $("#out-excess"),
    outMonthly: $("#out-monthly"),
    outLoan: $("#out-loan"),
    outLoanBasis: $("#out-loan-basis"),
    outDiff: $("#out-diff"),
    alert: $("#judge-alert"),
    alertText: $("#judge-text"),

    scenario: $("#scenario-rows"),
    scenarioNote: $("#scenario-note"),

    copyBtn: $("#copy-btn"),
    resetBtn: $("#reset-btn")
  };

  var last = null;

  /* ---------- helpers ---------- */
  function rowHtml(label, value, opts) {
    opts = opts || {};
    return '<div class="row' + (opts.cls ? " " + opts.cls : "") + '">' +
      '<span class="row-label">' + label + "</span>" +
      '<span class="row-val' + (opts.minus ? " minus" : "") + '">' + value + "</span></div>";
  }

  function setBadge(text, tone) {
    el.badge.hidden = !text;
    el.badge.textContent = text || "";
    el.badge.className = "badge on-dark" + (tone ? " " + tone : "");
  }

  function mode() {
    return el.modeToJeonse && el.modeToJeonse.checked ? "to-jeonse" : "to-monthly";
  }

  function syncRateUI(value) {
    var v = rateOf(value);
    el.rate.value = v;
    el.rateNum.value = v;
    MT.paintRange(el.rate);
  }

  function syncJeonseUI(value) {
    var v = amount(value);
    if (document.activeElement !== el.jeonse) el.jeonse.value = v.toLocaleString("ko-KR");
    var max = Number(el.jeonseRange.max) || 0;
    el.jeonseRange.value = Math.min(v, max);
    MT.paintRange(el.jeonseRange);
  }

  /* ---------- render ---------- */
  function render() {
    var rate = rateOf(el.rateNum.value);
    var m = mode();
    var res, jeonse, keep, monthly, converted, annual, capMonthly, excess, overCap;

    if (m === "to-monthly") {
      res = toMonthly(num(el.jeonse.value), num(el.keep.value), rate);
      jeonse = res.jeonse;
      keep = res.keep;
      monthly = res.monthly;
      converted = res.converted;
      annual = res.annual;
      capMonthly = res.capMonthly;
      excess = res.excess;
      overCap = res.overCap;
      el.kicker.textContent = "환산 월세";
      el.amountOut.textContent = fmt(monthly);
      el.caption.textContent = "전세 " + won(jeonse) + " → 보증금 " + won(keep) + " + 월세 " + won(monthly);
    } else {
      res = toJeonse(num(el.deposit.value), num(el.monthly.value), rate);
      jeonse = res.jeonse;
      keep = res.deposit;
      monthly = res.monthly;
      converted = res.converted;
      annual = res.annual;
      capMonthly = res.capMonthly;
      excess = res.excess;
      overCap = res.overCap;
      el.kicker.textContent = "환산 전세보증금";
      el.amountOut.textContent = fmt(jeonse);
      el.caption.textContent = "보증금 " + won(keep) + " + 월세 " + won(monthly) + " → 전세 " + won(jeonse);
    }

    /* 배지 */
    if (overCap) setBadge("법정 상한 초과", "danger");
    else if (rate < cap - 1e-9 && converted > 0) setBadge("상한 이내", "ok");
    else if (converted > 0) setBadge("법정 상한", "ok");
    else setBadge("", "");

    /* 요약 */
    el.statCap.textContent = won(capMonthly);
    el.statAnnual.textContent = won(annual);
    el.statRate.textContent = MT.pct(rate, 2);

    var equiv;
    if (rate > 0 && monthly > 0) {
      equiv = keep + Math.round(monthly * 12 * 100 / rate);
    } else {
      equiv = keep;
    }
    el.statEquiv.textContent = won(equiv);
    if (el.statEquivK) el.statEquivK.textContent = "환산보증금";

    /* 내역 */
    var html = "";
    if (m === "to-monthly") {
      html += rowHtml("전세보증금", won(jeonse));
      html += rowHtml("남길 보증금", "−" + won(keep), { minus: true });
      html += rowHtml("월세로 전환되는 금액", won(converted), { cls: "subtotal" });
      html += rowHtml("전환율", MT.pct(rate, 2) + " <small>연</small>");
      html += rowHtml("연 임대료 상당액", won(annual));
      html += rowHtml("월세", won(monthly), { cls: "total" });
    } else {
      html += rowHtml("보증금", won(keep));
      html += rowHtml("월세", won(monthly));
      html += rowHtml("연 월세", won(annual), { cls: "subtotal" });
      html += rowHtml("전환율", MT.pct(rate, 2) + " <small>연</small>");
      if (rate > 0) html += rowHtml("월세를 보증금으로 환산 <small>월세×12÷전환율</small>", won(converted));
      html += rowHtml("환산 전세보증금", won(jeonse), { cls: "total" });
    }
    el.rows.innerHTML = html;

    el.note.textContent = rate === 0
      ? "전환율이 0%면 월세가 0원으로 계산됩니다. 전환율을 입력해 주세요."
      : "월세 = (전환 대상 금액 × 전환율 ÷ 100) ÷ 12, 원 단위 반올림. 전환율 " + MT.pct(rate, 2) +
        "는 법정 상한 " + MT.pct(cap, 2) + (overCap ? "보다 높습니다." : " 이하입니다.") +
        " 환산보증금 = 보증금 + 월세×12÷전환율.";

    /* 법정 상한 · 대출 비교 */
    el.outCapRate.textContent = MT.pct(cap, 2);
    el.outCapMonthly.textContent = won(capMonthly);
    el.outExcess.textContent = excess > 0 ? won(excess) : "0원";
    el.outExcess.style.color = excess > 0 ? "var(--danger)" : "var(--muted)";
    el.outMonthly.textContent = won(monthly);

    var lr = Number(el.loanRate.value) || 0;
    var lra = Number(el.loanRatio.value) || 0;
    var loanInt = loanMonthly(converted, lra, lr);
    var diff = monthly - loanInt;
    el.outLoan.textContent = won(loanInt);
    if (el.outLoanBasis) el.outLoanBasis.textContent = "금리 " + MT.pct(lr, 2) + " · 대출 " + MT.pct(lra, 0);
    el.outDiff.textContent = (diff > 0 ? "+" : diff < 0 ? "−" : "") + won(Math.abs(diff));
    el.outDiff.style.color = diff > 0 ? "var(--danger)" : diff < 0 ? "var(--ok)" : "var(--muted)";

    /* 판정 문구 */
    var tone = overCap || excess > 0 ? "danger" : "ok";
    var text = "";
    if (overCap) {
      text = "전환율 " + MT.pct(rate, 2) + "는 법정 상한 " + MT.pct(cap, 2) +
        "를 넘습니다. 상한을 넘는 부분은 임차인에게 불리한 약정이라 효력이 없고, 이미 냈다면 초과분 반환을 청구할 수 있습니다(주택임대차보호법 제10조·제10조의2).";
    } else if (converted <= 0) {
      tone = "warn";
      text = "월세로 전환되는 금액이 없습니다. 보증금을 낮추거나 월세를 입력하면 계산됩니다.";
    } else {
      text = "전환율 " + MT.pct(rate, 2) + "는 법정 상한 " + MT.pct(cap, 2) +
        " 이내입니다. 같은 조건의 법정 상한 월세는 " + won(capMonthly) + "입니다.";
    }
    if (converted > 0 && lr > 0 && lra > 0) {
      text += diff > 0
        ? " 전세대출(금리 " + MT.pct(lr, 2) + " · " + MT.pct(lra, 0) + ") 월 이자 " + won(loanInt) + "보다 월세가 " + won(diff) + " 더 비쌉니다."
        : " 전세대출 월 이자 " + won(loanInt) + "보다 월세가 " + won(Math.abs(diff)) + " 적습니다.";
    }
    el.alert.hidden = false;
    el.alert.className = "alert " + tone;
    el.alertText.textContent = text;

    /* 보증금별 시나리오 */
    var sc = "";
    [0, 25, 50, 75].forEach(function (pct) {
      var keepPct = Math.round(jeonse * pct / 100);
      var conv = jeonse - keepPct;
      var r = rentOf(conv, rate, cap);
      sc += rowHtml(
        "보증금 " + pct + "% <small>" + won(keepPct) + "</small>",
        won(r.monthly) + " <small>/ 월</small>"
      );
    });
    el.scenario.innerHTML = sc;
    el.scenarioNote.textContent = rate > 0
      ? "전세 " + won(jeonse) + " 기준, 전환율 " + MT.pct(rate, 2) + "로 계산했습니다."
      : "전환율을 입력하면 보증금별 월세가 표시됩니다.";

    /* 입력칸 표시 정리 */
    if (m === "to-monthly") {
      if (document.activeElement !== el.keep && num(el.keep.value) > num(el.jeonse.value)) {
        el.keep.value = num(el.jeonse.value).toLocaleString("ko-KR");
      }
      el.keepHint.textContent = num(el.jeonse.value) > 0
        ? "전세보증금의 " + MT.pct(num(el.keep.value) / num(el.jeonse.value) * 100, 0)
        : "0원이면 전액 월세";
    }

    last = {
      mode: m,
      jeonse: jeonse,
      keep: keep,
      converted: converted,
      monthly: monthly,
      annual: annual,
      rate: rate,
      capMonthly: capMonthly,
      excess: excess,
      loanInt: loanInt,
      diff: diff
    };
  }

  function copyText() {
    if (!last) return "";
    var lines = [];
    lines.push("[머니툴킷] 전월세 전환 계산");
    if (last.mode === "to-monthly") {
      lines.push("전세보증금: " + won(last.jeonse));
      lines.push("- 남길 보증금: " + won(last.keep));
      lines.push("= 월세로 전환되는 금액: " + won(last.converted));
    } else {
      lines.push("보증금: " + won(last.keep) + " / 월세: " + won(last.monthly));
      lines.push("= 월세를 보증금으로 환산: " + won(last.converted));
      lines.push("= 환산 전세보증금: " + won(last.jeonse));
    }
    lines.push("전환율: " + MT.pct(last.rate, 2) + " (법정 상한 " + MT.pct(cap, 2) + ")");
    lines.push("월세: " + won(last.monthly) + " / 연 주거비: " + won(last.annual));
    lines.push("법정 상한 월세: " + won(last.capMonthly) + (last.excess > 0 ? " (초과 " + won(last.excess) + ")" : ""));
    if (last.loanInt > 0) {
      lines.push("전세대출 월 이자: " + won(last.loanInt) + " (월세와 차이 " + (last.diff > 0 ? "+" : "−") + won(Math.abs(last.diff)) + ")");
    }
    lines.push("· 계산 기준: 한국은행 기준금리 " + MT.pct(BASE_RATE, 2) + " + " + CAP_ADD + "%p = " + MT.pct(cap, 2));
    return lines.join("\n");
  }

  /* ---------- 이벤트 ---------- */
  function refreshMode() {
    var m = mode();
    el.groupMonthly.hidden = m !== "to-monthly";
    el.groupJeonse.hidden = m !== "to-jeonse";
    render();
  }

  [el.modeToMonthly, el.modeToJeonse].forEach(function (r) {
    if (r) r.addEventListener("change", refreshMode);
  });

  [el.jeonse, el.keep, el.deposit, el.monthly].forEach(function (input) {
    if (!input) return;
    input.addEventListener("input", render);
    input.addEventListener("blur", render);
  });

  el.jeonse.addEventListener("input", function () { syncJeonseUI(el.jeonse.value); render(); });
  el.jeonseRange.addEventListener("input", function () {
    el.jeonse.value = amount(el.jeonseRange.value).toLocaleString("ko-KR");
    MT.paintRange(el.jeonseRange);
    render();
  });

  el.rate.addEventListener("input", function () {
    el.rateNum.value = rateOf(el.rate.value);
    MT.paintRange(el.rate);
    render();
  });
  el.rateNum.addEventListener("input", function () {
    el.rate.value = rateOf(el.rateNum.value);
    MT.paintRange(el.rate);
    render();
  });
  el.rateNum.addEventListener("blur", function () { syncRateUI(el.rateNum.value); render(); });

  MT.$$("[data-rate]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      syncRateUI(chip.getAttribute("data-rate"));
      render();
      MT.toast("전환율 " + MT.pct(rateOf(chip.getAttribute("data-rate")), 2) + "로 계산했어요");
    });
  });

  MT.$$("[data-keep-pct]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      var pct = Number(chip.getAttribute("data-keep-pct")) || 0;
      var base = num(el.jeonse.value);
      el.keep.value = Math.round(base * pct / 100).toLocaleString("ko-KR");
      render();
    });
  });

  [el.loanRate, el.loanRatio].forEach(function (input) {
    if (input) input.addEventListener("input", render);
  });

  el.copyBtn.addEventListener("click", function () { MT.copy(copyText()); });
  MT.JR.copyText = copyText;

  el.resetBtn.addEventListener("click", function () {
    el.modeToMonthly.checked = true;
    el.jeonse.value = (300000000).toLocaleString("ko-KR");
    el.keep.value = (100000000).toLocaleString("ko-KR");
    el.deposit.value = (100000000).toLocaleString("ko-KR");
    el.monthly.value = (500000).toLocaleString("ko-KR");
    el.loanRate.value = "4";
    el.loanRatio.value = "80";
    syncRateUI(cap);
    syncJeonseUI(300000000);
    refreshMode();
    MT.toast("처음 상태로 돌렸어요");
  });

  /* ---------- 시작 ---------- */
  el.capHint.textContent = "법정 상한 " + MT.pct(cap, 2);
  syncRateUI(cap);
  syncJeonseUI(el.jeonse.value);
  MT.paintRange(el.rate);
  refreshMode();
})();
