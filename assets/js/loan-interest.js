/* ==========================================================================
   대출 이자 · 상환 계산기
   - 원리금균등상환 / 원금균등상환 / 만기일시상환 비교
   - 거치기간(이자만 납부), 중도상환(수수료 포함), 금리 변동 시나리오
   ========================================================================== */
(function () {
  "use strict";

  var MT = window.MT || {};

  /* ---------- 기준값 ---------- */
  var MAX_AMOUNT = 10000000000; // 100억 원
  var MAX_RATE = 30;            // 연 30%
  var MAX_MONTHS = 600;         // 50년
  var FEE_LIABLE_MONTHS = 36;   // 중도상환수수료 부과기간 최대 3년(36개월)
  var METHODS = ["equal", "principal", "bullet"];
  var METHOD_LABELS = {
    equal: "원리금균등",
    principal: "원금균등",
    bullet: "만기일시"
  };

  function round2(n) { return Math.round(n * 100) / 100; }

  function amount(v) {
    var n = Number(String(v == null ? "" : v).replace(/[^0-9.-]/g, ""));
    if (!isFinite(n) || n < 0) n = 0;
    return Math.min(MAX_AMOUNT, Math.round(n));
  }

  function rateOf(v) {
    var n = Number(String(v == null ? "" : v).replace(/[^0-9.]/g, ""));
    if (!isFinite(n) || n < 0) n = 0;
    return Math.min(MAX_RATE, round2(n));
  }

  function termOf(v) {
    var n = Math.round(Number(v) || 0);
    if (!isFinite(n) || n < 1) n = 1;
    return Math.min(MAX_MONTHS, n);
  }

  function graceOf(v, months) {
    var n = Math.round(Number(v) || 0);
    if (!isFinite(n) || n < 0) n = 0;
    return Math.max(0, Math.min(Math.max(0, termOf(months) - 1), n));
  }

  function methodOf(v) {
    return METHODS.indexOf(v) >= 0 ? v : "equal";
  }

  /* 원리금균등 월 납입금: P × r × (1+r)^n ÷ ((1+r)^n − 1), r = 연금리 ÷ 12 ÷ 100 */
  function monthlyPayment(principal, annualRatePct, months) {
    var p = amount(principal);
    var n = termOf(months);
    var r = rateOf(annualRatePct) / 1200;
    if (p <= 0) return 0;
    if (r === 0) return Math.round(p / n);
    return Math.round(p * r / (1 - Math.pow(1 + r, -n)));
  }

  /* 중도상환수수료: 상환금액 × 요율 × 남은 부과기간 ÷ 부과기간(최대 3년=36개월) */
  function prepayFee(prepayAmount, feeRatePct, month, totalMonths) {
    var amt = amount(prepayAmount);
    var rate = Math.max(0, Math.min(10, Number(feeRatePct) || 0));
    var m = Math.round(Number(month) || 0);
    var term = termOf(totalMonths);
    var liable = Math.min(term, FEE_LIABLE_MONTHS);
    if (amt <= 0 || rate <= 0 || m <= 0 || m >= liable) return 0;
    return Math.round(amt * (rate / 100) * (liable - m) / liable);
  }

  /* 상환 스케줄·요약 계산 */
  function summarize(opts) {
    opts = opts || {};
    var principal = amount(opts.principal);
    var baseRate = rateOf(opts.rate);
    var months = termOf(opts.months);
    var graceMonths = graceOf(opts.graceMonths, months);
    var method = methodOf(opts.method);

    var prepayAmount = opts.prepayAmount != null ? amount(opts.prepayAmount) : 0;
    var prepayMonth = Math.round(Number(opts.prepayMonth) || 0);
    if (prepayAmount > 0) {
      prepayMonth = Math.max(1, Math.min(months, prepayMonth || 1));
    } else {
      prepayAmount = 0;
      prepayMonth = 0;
    }
    var feeRate = Math.max(0, Math.min(10, Number(opts.prepayFeeRate) || 0));

    var changeMonth = Math.round(Number(opts.changeMonth) || 0);
    var changeRate = rateOf(opts.changeRate);
    var hasChange = changeMonth >= 1 && Math.abs(changeRate - baseRate) > 1e-9;
    if (hasChange) changeMonth = Math.max(1, Math.min(months, changeMonth));
    else changeMonth = 0;

    var rows = [];
    var balance = principal;
    var curRate = baseRate;
    var plan = 0;
    var totalInterest = 0, totalPaid = 0, totalPrincipal = 0, totalFee = 0, prepayTotal = 0;
    var recalcNext = true;
    var prepayApplied = null;
    var changeApplied = false;

    if (principal > 0) {
      for (var m = 1; m <= months && balance > 0; m++) {
        var remaining = months - m + 1;
        var isGrace = m <= graceMonths;
        var rateChangedHere = false;

        if (hasChange && m === changeMonth) {
          curRate = changeRate;
          changeApplied = true;
          rateChangedHere = true;
          recalcNext = true;
        }

        var r = curRate / 1200;
        var interest = Math.round(balance * r);

        if (method === "equal" && m > graceMonths && recalcNext) {
          plan = monthlyPayment(balance, curRate, remaining);
          recalcNext = false;
        }

        var principalPaid = 0;
        var payment = 0;

        if (isGrace) {
          principalPaid = 0;
          payment = interest;
        } else if (method === "bullet") {
          if (m === months) {
            principalPaid = balance;
            payment = interest + principalPaid;
          } else {
            payment = interest;
          }
        } else if (method === "principal") {
          if (m === months) {
            principalPaid = balance;
          } else {
            principalPaid = Math.min(balance, Math.round(balance / remaining));
          }
          payment = principalPaid + interest;
        } else {
          if (m === months) {
            principalPaid = balance;
            payment = interest + principalPaid;
          } else {
            principalPaid = plan - interest;
            if (principalPaid < 0) principalPaid = 0;
            if (principalPaid > balance) principalPaid = balance;
            payment = principalPaid + interest;
          }
        }

        balance -= principalPaid;
        totalInterest += interest;
        totalPaid += payment;
        totalPrincipal += principalPaid;

        var event = rateChangedHere ? "rate" : "";

        if (prepayAmount > 0 && m === prepayMonth && balance > 0) {
          var extra = Math.min(prepayAmount, balance);
          var fee = prepayFee(extra, feeRate, m, months);
          balance -= extra;
          totalFee += fee;
          prepayTotal += extra;
          prepayApplied = { month: m, amount: extra, fee: fee };
          recalcNext = true;
          event = event ? "both" : "prepay";
        }

        rows.push({
          month: m,
          payment: payment,
          principalPaid: principalPaid,
          interest: interest,
          balance: balance,
          rate: curRate,
          event: event
        });
      }
    }

    var first = rows[0] || { payment: 0 };
    var last = rows[rows.length - 1] || { payment: 0 };
    var firstRepay = rows[graceMonths] || first;
    var totalOutlay = principal + totalInterest + totalFee;

    return {
      principal: principal,
      rate: baseRate,
      months: months,
      graceMonths: graceMonths,
      repayMonths: months - graceMonths,
      method: method,
      rows: rows,
      firstPayment: first.payment,
      lastPayment: last.payment,
      regularPayment: firstRepay.payment,
      lastMonth: last.month || 0,
      totalInterest: totalInterest,
      totalPaid: totalPaid,
      totalPrincipal: totalPrincipal,
      totalFee: totalFee,
      prepayTotal: prepayTotal,
      totalOutlay: totalOutlay,
      prepay: prepayApplied,
      change: changeApplied ? { month: changeMonth, rate: changeRate } : null,
      scenario: !!(prepayApplied || changeApplied)
    };
  }

  /* 세 가지 상환 방식 비교 (거치기간 반영, 중도상환·금리 변동 제외) */
  function compare(opts) {
    opts = opts || {};
    var out = [];
    for (var i = 0; i < METHODS.length; i++) {
      var m = METHODS[i];
      var s = summarize({
        principal: opts.principal,
        rate: opts.rate,
        months: opts.months,
        graceMonths: opts.graceMonths,
        method: m
      });
      out.push({
        method: m,
        label: METHOD_LABELS[m],
        firstPayment: s.firstPayment,
        lastPayment: s.lastPayment,
        totalInterest: s.totalInterest,
        totalPaid: s.totalPaid,
        totalOutlay: s.totalOutlay
      });
    }
    return out;
  }

  MT.LI = {
    MAX_AMOUNT: MAX_AMOUNT,
    MAX_RATE: MAX_RATE,
    MAX_MONTHS: MAX_MONTHS,
    FEE_LIABLE_MONTHS: FEE_LIABLE_MONTHS,
    METHODS: METHODS,
    METHOD_LABELS: METHOD_LABELS,
    amount: amount,
    rateOf: rateOf,
    termOf: termOf,
    graceOf: graceOf,
    methodOf: methodOf,
    round2: round2,
    monthlyPayment: monthlyPayment,
    prepayFee: prepayFee,
    summarize: summarize,
    compare: compare
  };

  /* ---------- DOM ---------- */
  if (typeof document === "undefined" || !document.getElementById("method-equal")) return;

  var $ = MT.$, num = MT.num, fmt = MT.fmt, won = MT.won;

  var el = {
    principal: $("#principal"),
    principalRange: $("#principal-range"),
    rateRange: $("#rate-range"),
    rateNum: $("#rate-num"),
    rateHint: $("#rate-hint"),
    term: $("#term"),
    termHint: $("#term-hint"),
    grace: $("#grace"),
    graceHint: $("#grace-hint"),
    methodEqual: $("#method-equal"),
    methodPrincipal: $("#method-principal"),
    methodBullet: $("#method-bullet"),
    prepay: $("#prepay"),
    prepayMonth: $("#prepay-month"),
    prepayFee: $("#prepay-fee"),
    prepayHint: $("#prepay-hint"),
    changeMonth: $("#change-month"),
    changeRate: $("#change-rate"),

    kicker: $("#result-kicker"),
    amountOut: $("#result-amount"),
    caption: $("#result-caption"),
    badge: $("#result-badge"),
    statInterest: $("#stat-interest"),
    statTotal: $("#stat-total"),
    statLast: $("#stat-last"),
    statRatio: $("#stat-ratio"),

    rows: $("#rows"),
    note: $("#result-note"),

    compareList: $("#compare-list"),
    compareNote: $("#compare-note"),

    scenarioRows: $("#scenario-rows"),
    scenarioAlert: $("#scenario-alert"),
    scenarioText: $("#scenario-text"),

    schedBody: $("#sched-body"),
    schedNote: $("#sched-note"),
    schedHead: $("#sched-head"),

    copyBtn: $("#copy-btn"),
    resetBtn: $("#reset-btn")
  };

  var DEFAULTS = {
    principal: 300000000,
    rate: 4.5,
    term: 360,
    grace: 0,
    method: "equal",
    prepay: 0,
    prepayMonth: 12,
    prepayFee: 0.7,
    changeMonth: 0,
    changeRate: 5.5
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

  function method() {
    if (el.methodPrincipal && el.methodPrincipal.checked) return "principal";
    if (el.methodBullet && el.methodBullet.checked) return "bullet";
    return "equal";
  }

  function syncRateUI(value) {
    var v = rateOf(value);
    el.rateRange.value = v;
    el.rateNum.value = v;
    MT.paintRange(el.rateRange);
  }

  function syncPrincipalUI(value) {
    var v = amount(value);
    if (document.activeElement !== el.principal) el.principal.value = v.toLocaleString("ko-KR");
    var max = Number(el.principalRange.max) || 0;
    el.principalRange.value = Math.min(v, max);
    MT.paintRange(el.principalRange);
  }

  function yearsLabel(months) {
    if (months % 12 === 0) return (months / 12) + "년";
    return months + "개월";
  }

  function syncTermUI() {
    var months = termOf(el.term.value);
    el.termHint.textContent = yearsLabel(months) + " (" + months + "개월)";
    el.grace.max = String(Math.max(0, months - 1));
    var grace = graceOf(el.grace.value, months);
    if (document.activeElement !== el.grace) el.grace.value = grace;
  }

  function rowIndexForChange(rows, changeMonth) {
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].month === changeMonth) return i;
    }
    return -1;
  }

  /* ---------- render ---------- */
  function render() {
    var principal = amount(el.principal.value);
    var rate = rateOf(el.rateNum.value);
    var months = termOf(el.term.value);
    var grace = graceOf(el.grace.value, months);
    var m = method();

    var prepayAmount = amount(el.prepay.value);
    var prepayMonth = Math.round(Number(el.prepayMonth.value) || 0);
    if (prepayAmount > 0) prepayMonth = Math.max(1, Math.min(months, prepayMonth || 1));
    var feeRate = Math.max(0, Math.min(10, Number(el.prepayFee.value) || 0));
    var changeMonth = Math.round(Number(el.changeMonth.value) || 0);
    var changeRate = rateOf(el.changeRate.value);

    var baseOpts = {
      principal: principal, rate: rate, months: months,
      graceMonths: grace, method: m
    };
    var base = summarize(baseOpts);
    var s = summarize({
      principal: principal, rate: rate, months: months, graceMonths: grace, method: m,
      prepayAmount: prepayAmount, prepayMonth: prepayMonth, prepayFeeRate: feeRate,
      changeMonth: changeMonth, changeRate: changeRate
    });

    var methodLabel = METHOD_LABELS[m];

    /* ---- 히어로 ---- */
    el.kicker.textContent = methodLabel + " · 월 납입금(첫 달)";
    el.amountOut.textContent = fmt(s.firstPayment);
    var capText = "대출 " + won(s.principal) + " · 연 " + MT.pct(s.rate, 2) + " · " +
      s.months + "개월(" + yearsLabel(s.months) + ")";
    if (s.graceMonths > 0) capText += " · 거치 " + s.graceMonths + "개월";
    el.caption.textContent = capText;

    if (s.prepay && s.change) setBadge("중도상환·금리 변동 반영", "warn");
    else if (s.prepay) setBadge("중도상환 반영", "warn");
    else if (s.change) setBadge("금리 변동 반영", "warn");
    else setBadge("", "");

    el.statInterest.textContent = won(s.totalInterest);
    el.statTotal.textContent = won(s.totalOutlay);
    el.statLast.textContent = won(s.lastPayment);
    el.statRatio.textContent = s.principal > 0 ? MT.pct(s.totalInterest / s.principal * 100, 1) : "0%";

    /* ---- 계산 내역 ---- */
    var firstRow = s.rows[0] || { principalPaid: 0, interest: 0 };
    var lastRow = s.rows[s.rows.length - 1] || { principalPaid: 0, interest: 0 };
    var html = "";
    html += rowHtml("대출원금", won(s.principal));
    html += rowHtml("연 금리", MT.pct(s.rate, 2) + " <small>월 " + MT.pct(s.rate / 12, 3) + "</small>");
    html += rowHtml("대출 기간", s.months + "개월 <small>" + yearsLabel(s.months) + "</small>");
    html += rowHtml("거치기간 <small>이자만 납부</small>", s.graceMonths + "개월");
    html += rowHtml("상환 방식", methodLabel);
    html += rowHtml("첫 달 납입금",
      won(s.firstPayment) + ' <small>원금 ' + fmt(firstRow.principalPaid) + " + 이자 " + fmt(firstRow.interest) + "</small>");
    if (s.rows.length > 1) {
      html += rowHtml("마지막 달 납입금",
        won(s.lastPayment) + ' <small>원금 ' + fmt(lastRow.principalPaid) + " + 이자 " + fmt(lastRow.interest) + "</small>");
    }
    if (s.prepay) {
      html += rowHtml("중도상환 <small>" + s.prepay.month + "개월 차</small>", "−" + won(s.prepay.amount), { minus: true });
      html += rowHtml("중도상환수수료 <small>요율 " + MT.pct(feeRate, 2) + "</small>",
        s.prepay.fee > 0 ? "−" + won(s.prepay.fee) : "0원 <small>면제</small>", { minus: s.prepay.fee > 0 });
    }
    if (s.change) {
      html += rowHtml("금리 변동 <small>" + s.change.month + "개월 차부터</small>",
        "연 " + MT.pct(s.change.rate, 2));
    }
    html += rowHtml("총 이자", won(s.totalInterest), { cls: "subtotal" });
    html += rowHtml("총 상환액 <small>원금+이자" + (s.totalFee > 0 ? "+수수료" : "") + "</small>",
      won(s.totalOutlay), { cls: "total" });
    el.rows.innerHTML = html;

    if (m === "equal") {
      el.note.textContent = "월 납입금 = 원금 × r × (1+r)^n ÷ ((1+r)^n − 1), r = 연 금리 ÷ 12 ÷ 100, n = 상환 개월 수. 원 단위 반올림으로 마지막 회차가 조금 다를 수 있습니다.";
    } else if (m === "principal") {
      el.note.textContent = "매월 원금 = 원금 ÷ 상환 개월 수, 이자 = 남은 원금 × 연 금리 ÷ 12. 월 납입금은 첫 달이 가장 많고 매달 줄어듭니다.";
    } else {
      el.note.textContent = "매월 이자 = 남은 원금 × 연 금리 ÷ 12만 내다가, 마지막 회차에 원금 전액을 함께 상환합니다.";
    }

    /* ---- 세 가지 방식 비교 ---- */
    var cmp = compare({ principal: principal, rate: rate, months: months, graceMonths: grace });
    var minInterest = Infinity;
    cmp.forEach(function (c) { if (c.totalInterest < minInterest) minInterest = c.totalInterest; });
    var cHtml = "";
    cmp.forEach(function (c) {
      var active = c.method === m;
      var tags = "";
      if (active) tags += '<span class="cmp-pick">선택</span>';
      if (c.totalInterest === minInterest && c.totalInterest > 0) tags += '<span class="cmp-pick cmp-low">이자 최저</span>';
      cHtml += '<div class="cmp-card' + (active ? " is-active" : "") + '">' +
        '<div class="cmp-head"><strong>' + c.label + "</strong><span class=\"cmp-tags\">" + tags + "</span></div>" +
        '<div class="cmp-grid">' +
          "<div><span>월 납입금(첫 달)</span><b>" + won(c.firstPayment) + "</b></div>" +
          "<div><span>월 납입금(마지막 달)</span><b>" + won(c.lastPayment) + "</b></div>" +
          "<div><span>총 이자</span><b>" + won(c.totalInterest) + "</b></div>" +
          "<div><span>총 상환액</span><b>" + won(c.totalOutlay) + "</b></div>" +
        "</div></div>";
    });
    el.compareList.innerHTML = cHtml;
    el.compareNote.textContent = "거치기간 " + grace + "개월을 반영한 기본 조건 기준이며, 중도상환·금리 변동은 제외했습니다. 지금 선택한 방식은 " + methodLabel + "입니다.";

    /* ---- 시나리오 ---- */
    var prepayEntered = prepayAmount > 0;
    var changeEntered = changeMonth >= 1 && Math.abs(changeRate - rate) > 1e-9;
    var scenarioRequested = prepayEntered || changeEntered;
    var scHtml = "";
    var diff = base.totalInterest - s.totalInterest; // +면 절감
    var net = diff - s.totalFee;
    if (scenarioRequested) {
      scHtml += rowHtml("기본 총 이자 <small>시나리오 없음</small>", won(base.totalInterest));
      scHtml += rowHtml("반영 후 총 이자", won(s.totalInterest));
      scHtml += rowHtml(diff >= 0 ? "이자 절감액" : "이자 증가액",
        (diff > 0 ? "−" : diff < 0 ? "+" : "") + won(Math.abs(diff)),
        { cls: "subtotal", minus: diff > 0 });
      scHtml += rowHtml("중도상환수수료", s.totalFee > 0 ? won(s.totalFee) : "0원");
      scHtml += rowHtml("수수료 반영 순절감",
        net > 0 ? won(net) + " 절감" : net < 0 ? won(Math.abs(net)) + " 증가" : "0원",
        { cls: "total", minus: net < 0 });
      if (s.change) {
        var idx = rowIndexForChange(s.rows, s.change.month);
        if (idx >= 0) {
          scHtml += rowHtml("금리 변동 후 월 납입금 <small>" + s.change.month + "개월 차</small>",
            won(s.rows[idx].payment));
        }
      }
      if (s.prepay) {
        var after = s.rows[s.prepay.month];
        if (after) {
          scHtml += rowHtml("중도상환 다음 달 월 납입금 <small>" + after.month + "개월 차</small>",
            won(after.payment));
        }
      }
    } else {
      scHtml += '<p class="cmp-empty">아직 시나리오가 없습니다. 아래 입력창의 ‘중도상환·금리 변동 시나리오’를 펼쳐 금액이나 시점을 넣으면 절감·증가액을 비교합니다.</p>';
    }
    el.scenarioRows.innerHTML = scHtml;

    var alertTone = "warn";
    var alertText = "";
    if (!scenarioRequested) {
      alertTone = "warn";
      alertText = "중도상환 금액이나 금리 변동 시점을 입력하면 기본 조건과 비교해 이자 절감·증가액을 보여 드립니다.";
    } else if (!s.scenario) {
      alertTone = "warn";
      alertText = "입력한 시나리오가 적용되는 회차가 없습니다. 중도상환 시점은 대출 기간 안, 금리 변동은 현재 금리와 다른 값으로 입력해 주세요.";
    } else {
      var parts = [];
      if (s.prepay) {
        parts.push(s.prepay.month + "개월 차에 " + won(s.prepay.amount) + "을 중도상환하면");
      }
      if (s.change) {
        parts.push(s.change.month + "개월 차부터 연 " + MT.pct(s.change.rate, 2) + "가 적용되면");
      }
      var head = parts.join(" ");
      if (net > 0) {
        alertTone = "ok";
        alertText = head + " 총 이자가 " + won(Math.abs(diff)) + (diff >= 0 ? " 줄어듭니다." : " 늘어납니다.") +
          (s.totalFee > 0 ? " 중도상환수수료 " + won(s.totalFee) + "을 빼도 순으로 " + won(net) + " 아낍니다." : " 순으로 " + won(net) + " 아낍니다.");
      } else if (net < 0) {
        alertTone = "danger";
        alertText = head + " 총 이자가 " + won(Math.abs(diff)) + (diff <= 0 ? " 늘고" : " 줄지만") +
          (s.totalFee > 0 ? " 중도상환수수료 " + won(s.totalFee) + "까지 더해져 " : " ") +
          "순으로 " + won(Math.abs(net)) + " 더 부담합니다.";
      } else {
        alertTone = "warn";
        alertText = head + " 이자 변화와 수수료가 같아 순절감액은 0원입니다.";
      }
    }
    el.scenarioAlert.className = "alert " + alertTone;
    el.scenarioText.textContent = alertText;

    /* ---- 월별 상환 스케줄 ---- */
    var sHtml = "";
    for (var i = 0; i < s.rows.length; i++) {
      var r = s.rows[i];
      var tag = "";
      if (r.event === "prepay") tag = ' <span class="sched-tag">중도상환</span>';
      else if (r.event === "rate") tag = ' <span class="sched-tag">금리변동</span>';
      else if (r.event === "both") tag = ' <span class="sched-tag">변동·상환</span>';
      sHtml += "<tr" + (r.event ? ' class="is-change"' : "") + ">" +
        "<td>" + r.month + tag + "</td>" +
        '<td data-label="납입금">' + fmt(r.payment) + "</td>" +
        '<td data-label="원금">' + fmt(r.principalPaid) + "</td>" +
        '<td data-label="이자">' + fmt(r.interest) + "</td>" +
        '<td data-label="남은 원금">' + fmt(r.balance) + "</td>" +
        "</tr>";
    }
    el.schedBody.innerHTML = sHtml;
    if (el.schedHead) el.schedHead.textContent = "총 " + s.rows.length + "회차";
    var schedNote = "선택한 상환 방식(" + methodLabel + ")" + (s.graceMonths > 0 ? "과 거치기간 " + s.graceMonths + "개월" : "") +
      (s.scenario ? ", 입력한 시나리오" : "") + "를 반영한 월별 내역입니다. 중도상환 원금과 수수료는 납입금 칸에 넣지 않았습니다.";
    if (s.prepay) {
      schedNote += " 중도상환: " + s.prepay.month + "개월 차 " + won(s.prepay.amount) +
        ", 수수료 " + won(s.prepay.fee) + ".";
    }
    el.schedNote.textContent = schedNote;

    /* ---- 입력칸 보조 표시 ---- */
    if (el.rateHint) el.rateHint.textContent = "연 " + MT.pct(rate, 2) + " · 월 " + MT.pct(rate / 12, 3);
    if (el.graceHint) {
      el.graceHint.textContent = grace > 0
        ? "거치 " + grace + "개월 동안 이자만 납부"
        : "거치 없음 (첫 달부터 원금 상환)";
    }
    if (el.prepayHint) {
      if (prepayAmount > 0) {
        var testFee = prepayFee(Math.min(prepayAmount, principal), feeRate, prepayMonth, months);
        el.prepayHint.textContent = prepayMonth + "개월 차 " + won(prepayAmount) +
          " 상환 · 예상 수수료 " + (testFee > 0 ? won(testFee) : "0원(면제)");
      } else {
        el.prepayHint.textContent = "0원이면 중도상환 없음";
      }
    }
    if (document.activeElement !== el.grace && Number(el.grace.value) > months - 1) {
      el.grace.value = months - 1;
    }

    last = {
      method: m,
      methodLabel: methodLabel,
      principal: s.principal,
      rate: s.rate,
      months: s.months,
      grace: s.graceMonths,
      firstPayment: s.firstPayment,
      lastPayment: s.lastPayment,
      totalInterest: s.totalInterest,
      totalOutlay: s.totalOutlay,
      totalFee: s.totalFee,
      prepay: s.prepay,
      change: s.change,
      scenario: s.scenario,
      cmp: cmp,
      base: base,
      current: s,
      scenarioRequested: scenarioRequested,
      net: net,
      diff: diff
    };
  }

  function copyText() {
    if (!last) return "";
    var lines = [];
    lines.push("[머니툴킷] 대출 이자·상환 계산");
    lines.push("대출원금: " + won(last.principal));
    lines.push("연 금리: " + MT.pct(last.rate, 2) + " · 기간: " + last.months + "개월(" + yearsLabel(last.months) + ") · 거치: " + last.grace + "개월");
    lines.push("상환 방식: " + last.methodLabel);
    lines.push("월 납입금(첫 달): " + won(last.firstPayment) + " / 마지막 달: " + won(last.lastPayment));
    lines.push("총 이자: " + won(last.totalInterest) + " / 총 상환액: " + won(last.totalOutlay));
    lines.push("· 상환 방식 비교 (거치 반영, 시나리오 제외)");
    for (var i = 0; i < last.cmp.length; i++) {
      var c = last.cmp[i];
      lines.push("- " + c.label + ": 첫 달 " + won(c.firstPayment) + " ~ 마지막 달 " + won(c.lastPayment) +
        " / 총 이자 " + won(c.totalInterest));
    }
    if (last.scenario) {
      lines.push("· 시나리오 반영");
      if (last.prepay) lines.push("- 중도상환: " + last.prepay.month + "개월 차 " + won(last.prepay.amount) + " (수수료 " + won(last.prepay.fee) + ")");
      if (last.change) lines.push("- 금리 변동: " + last.change.month + "개월 차부터 연 " + MT.pct(last.change.rate, 2));
      lines.push("반영 후 총 이자: " + won(last.current.totalInterest) +
        " (기본 " + won(last.base.totalInterest) + " 대비 " + (last.diff >= 0 ? "−" : "+") + won(Math.abs(last.diff)) + ")");
      lines.push("수수료 반영 순절감: " + (last.net >= 0 ? won(last.net) : "−" + won(Math.abs(last.net))));
    }
    lines.push("· 계산 결과는 참고용입니다. 실제 금리·수수료는 금융기관 약정 조건에 따라 달라질 수 있습니다.");
    return lines.join("\n");
  }

  /* ---------- 이벤트 ---------- */
  el.principal.addEventListener("input", function () {
    syncPrincipalUI(el.principal.value);
    render();
  });
  el.principal.addEventListener("blur", function () {
    el.principal.value = amount(el.principal.value).toLocaleString("ko-KR");
    render();
  });
  el.principalRange.addEventListener("input", function () {
    el.principal.value = amount(el.principalRange.value).toLocaleString("ko-KR");
    MT.paintRange(el.principalRange);
    render();
  });

  el.rateRange.addEventListener("input", function () {
    el.rateNum.value = rateOf(el.rateRange.value);
    MT.paintRange(el.rateRange);
    render();
  });
  el.rateNum.addEventListener("input", function () {
    el.rateRange.value = rateOf(el.rateNum.value);
    MT.paintRange(el.rateRange);
    render();
  });
  el.rateNum.addEventListener("blur", function () {
    syncRateUI(el.rateNum.value);
    render();
  });

  MT.$$("[data-rate]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      syncRateUI(chip.getAttribute("data-rate"));
      render();
      MT.toast("연 금리 " + MT.pct(rateOf(chip.getAttribute("data-rate")), 2) + "로 계산했어요");
    });
  });

  el.term.addEventListener("input", function () {
    syncTermUI();
    render();
  });
  el.term.addEventListener("blur", function () {
    el.term.value = termOf(el.term.value);
    syncTermUI();
    render();
  });
  MT.$$("[data-term]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      el.term.value = termOf(chip.getAttribute("data-term"));
      syncTermUI();
      render();
      MT.toast("대출 기간 " + yearsLabel(termOf(el.term.value)) + "로 계산했어요");
    });
  });

  el.grace.addEventListener("input", function () { render(); });
  el.grace.addEventListener("blur", function () {
    el.grace.value = graceOf(el.grace.value, termOf(el.term.value));
    render();
  });
  MT.$$("[data-grace]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      var months = termOf(el.term.value);
      var g = graceOf(chip.getAttribute("data-grace"), months);
      el.grace.value = g;
      render();
      MT.toast(g > 0 ? "거치기간 " + g + "개월로 계산했어요" : "거치기간 없이 계산했어요");
    });
  });

  [el.methodEqual, el.methodPrincipal, el.methodBullet].forEach(function (r) {
    if (r) r.addEventListener("change", render);
  });

  [el.prepay, el.prepayMonth, el.prepayFee, el.changeMonth, el.changeRate].forEach(function (input) {
    if (!input) return;
    input.addEventListener("input", render);
    input.addEventListener("blur", render);
  });
  el.prepay.addEventListener("blur", function () {
    el.prepay.value = amount(el.prepay.value).toLocaleString("ko-KR");
    render();
  });

  MT.$$("[data-scenario]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var parts = String(btn.getAttribute("data-scenario") || "").split(":");
      var cm = Math.round(Number(parts[0]) || 0);
      var add = Number(parts[1]) || 0;
      var baseRate = rateOf(el.rateNum.value);
      el.changeMonth.value = cm;
      var next = rateOf(baseRate + add);
      el.changeRate.value = next;
      render();
      MT.toast(cm + "개월 차부터 연 " + MT.pct(next, 2) + "로 계산했어요");
    });
  });

  el.copyBtn.addEventListener("click", function () { MT.copy(copyText()); });
  MT.LI.copyText = copyText;

  el.resetBtn.addEventListener("click", function () {
    el.principal.value = DEFAULTS.principal.toLocaleString("ko-KR");
    el.term.value = String(DEFAULTS.term);
    el.grace.value = String(DEFAULTS.grace);
    el.methodEqual.checked = true;
    el.prepay.value = DEFAULTS.prepay.toLocaleString("ko-KR");
    el.prepayMonth.value = String(DEFAULTS.prepayMonth);
    el.prepayFee.value = String(DEFAULTS.prepayFee);
    el.changeMonth.value = String(DEFAULTS.changeMonth);
    el.changeRate.value = String(DEFAULTS.changeRate);
    syncRateUI(DEFAULTS.rate);
    syncPrincipalUI(DEFAULTS.principal);
    syncTermUI();
    render();
    MT.toast("처음 상태로 돌렸어요");
  });

  /* ---------- 시작 ---------- */
  syncRateUI(DEFAULTS.rate);
  syncPrincipalUI(DEFAULTS.principal);
  el.term.value = String(DEFAULTS.term);
  el.grace.value = String(DEFAULTS.grace);
  syncTermUI();
  render();
})();
