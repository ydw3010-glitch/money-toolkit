/* ==========================================================================
   부업·프리랜서 3.3% 실수령 계산기
   - 플랫폼 프리셋(구간형/단순형) + 부가세 + 원천징수
   - 정산금 → 실수령액 / 실수령액 → 필요 판매가(역산)
   ========================================================================== */
(function () {
  "use strict";

  var MT = window.MT || {};
  var $ = MT.$, num = MT.num, fmt = MT.fmt, won = MT.won;

  /* ---------- 프리셋 ---------- */
  var PRESETS = {
    kmong: {
      label: "크몽 (일반 마켓)",
      kind: "tiered",
      tiers: [
        { upTo: 700000, rate: 16.4 },
        { upTo: 2000000, rate: 9.4 },
        { upTo: Infinity, rate: 4.4 }
      ],
      paymentRate: 3.3,
      vatRate: 10,
      withhold: false,
      note: "크몽 일반 마켓: 서비스 이용료 구간 누진(16.4% / 9.4% / 4.4%) + 결제망 이용료 3.3% + 수수료 부가세 10%",
      tip: "크몽은 구매 확정 후 수익금으로 쌓이고, 출금 신청하면 등록 계좌로 입금됩니다. 카테고리에 따라 요율이 달라질 수 있어요.",
      tierInfo: [
        ["1구간 · 0 ~ 700,000원", "16.4%"],
        ["2구간 · 700,001 ~ 2,000,000원", "9.4%"],
        ["3구간 · 2,000,000원 초과", "4.4%"],
        ["결제망 이용료 (전체 금액)", "3.3%"]
      ]
    },
    freelance: {
      label: "프리랜서·외주 (3.3% 원천징수)",
      kind: "simple",
      rate: 0,
      fixed: 0,
      vatRate: 0,
      withhold: true,
      note: "플랫폼 수수료 없이 사업소득세 3% + 지방소득세 0.3%만 공제되는 계약",
      tip: "3.3%는 최종 세금이 아니라 미리 낸 금액입니다. 다음 해 종합소득세 신고에서 실제 세액과 정산됩니다.",
      tierInfo: []
    },
    delivery: {
      label: "배달의민족 배달",
      kind: "simple",
      rate: 9.8,
      fixed: 0,
      vatRate: 10,
      withhold: false,
      note: "배민 배달 중개이용료 9.8% (부가세 별도 → 실효 10.78%)",
      tip: "배달 주문은 라이더 배달비가 별도로 발생합니다. 실제 남는 돈은 배달비와 원가까지 빼고 계산하세요.",
      tierInfo: []
    },
    pickup: {
      label: "배달의민족 포장",
      kind: "simple",
      rate: 6.8,
      fixed: 0,
      vatRate: 10,
      withhold: false,
      note: "배민 포장 중개이용료 6.8% (부가세 별도 → 실효 7.48%)",
      tip: "포장 주문은 배달비가 없어 배달 주문보다 남는 비율이 높습니다.",
      tierInfo: []
    },
    stock: {
      label: "스톡·요소 판매",
      kind: "simple",
      rate: 65,
      fixed: 0,
      vatRate: 0,
      withhold: false,
      note: "미리캔버스 요소 판매: 플랫폼 몫 65% 가정 (기여자 로열티 비율 35%)",
      tip: "로열티는 사용수·기여도·가중치로 계산되어 판매가의 35%와 다를 수 있습니다. 실제 정산 비율이 있으면 직접 입력하세요.",
      tierInfo: []
    },
    custom: {
      label: "직접 입력",
      kind: "simple",
      rate: 0,
      fixed: 0,
      vatRate: 0,
      withhold: false,
      note: "정산서에 적힌 실제 수수료율을 입력하세요. 필요하면 부가세와 원천징수도 켤 수 있습니다.",
      tip: "플랫폼 정산서의 실제 요율을 넣으면 오차가 줄어듭니다.",
      tierInfo: []
    }
  };

  /* ---------- 계산 엔진 ---------- */
  function tierFee(amount, tiers) {
    var fee = 0, prev = 0;
    for (var i = 0; i < tiers.length; i++) {
      var t = tiers[i];
      var upper = Math.min(amount, t.upTo);
      if (upper > prev) {
        fee += ((upper - prev) * t.rate) / 100;
        prev = upper;
      }
      if (amount <= t.upTo) break;
    }
    return fee;
  }

  function compute(gross, cfg) {
    gross = Math.max(0, Math.round(gross || 0));
    var service = 0, payment = 0, fixed = 0;

    if (cfg.kind === "tiered") {
      service = tierFee(gross, cfg.tiers);
      payment = (gross * (cfg.paymentRate || 0)) / 100;
    } else {
      service = (gross * (cfg.rate || 0)) / 100;
      fixed = cfg.fixed || 0;
    }
    service = Math.round(service);
    payment = Math.round(payment);
    fixed = Math.round(fixed);

    var feeBase = service + payment + fixed;
    var vat = Math.round((feeBase * (cfg.vatRate || 0)) / 100);
    var settlement = gross - feeBase - vat;
    var income = cfg.withhold ? Math.round(gross * 0.03) : 0;
    var local = cfg.withhold ? Math.round(gross * 0.003) : 0;
    var other = Math.round(cfg.other || 0);
    var net = gross - feeBase - vat - income - local - other;
    var deduction = gross - net;

    return {
      gross: gross,
      kind: cfg.kind,
      label: cfg.label || "",
      service: service,
      payment: payment,
      paymentRate: cfg.paymentRate || 0,
      fixed: fixed,
      feeBase: feeBase,
      vatRate: cfg.vatRate || 0,
      vat: vat,
      settlement: settlement,
      income: income,
      local: local,
      other: other,
      net: net,
      deduction: deduction,
      effRate: gross > 0 ? (deduction / gross) * 100 : 0,
      netRate: gross > 0 ? (net / gross) * 100 : 0
    };
  }

  function solveGross(target, cfg) {
    target = Math.max(0, Math.round(target || 0));
    if (target === 0) return 0;
    var lo = 0;
    var hi = Math.max(target * 2, 10000);
    var guard = 0;
    while (compute(hi, cfg).net < target && guard < 80) {
      hi *= 2;
      guard++;
    }
    while (lo < hi) {
      var mid = Math.floor((lo + hi) / 2);
      if (compute(mid, cfg).net >= target) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  MT.FT = { compute: compute, solveGross: solveGross, tierFee: tierFee, PRESETS: PRESETS };

  /* ---------- DOM ---------- */
  if (!document.getElementById("preset")) return;

  var el = {
    preset: $("#preset"),
    presetNote: $("#preset-note"),
    amount: $("#amount"),
    amountRange: $("#amount-range"),
    target: $("#target"),
    targetRange: $("#target-range"),
    fieldGross: $("#field-gross"),
    fieldTarget: $("#field-target"),
    rate: $("#rate"),
    fixed: $("#fixed"),
    rateFields: $("#rate-fields"),
    tierInfo: $("#tier-info"),
    tierRows: $("#tier-rows"),
    vat: $("#vat"),
    withhold: $("#withhold"),
    other: $("#other"),
    kicker: $("#result-kicker"),
    amountOut: $("#result-amount"),
    caption: $("#result-caption"),
    badge: $("#result-badge"),
    statSettlement: $("#stat-settlement"),
    statDeduction: $("#stat-deduction"),
    statEff: $("#stat-eff"),
    statNetRate: $("#stat-net-rate"),
    rows: $("#rows"),
    note: $("#result-note"),
    reverseCard: $("#reverse-card"),
    revMin: $("#rev-min"),
    revRound: $("#rev-round"),
    revRoundNet: $("#rev-round-net"),
    revFees: $("#rev-fees"),
    copyBtn: $("#copy-btn"),
    resetBtn: $("#reset-btn")
  };

  var last = null; // 마지막 계산 결과 (복사용)

  function mode() {
    var checked = document.querySelector('input[name="mode"]:checked');
    return checked ? checked.value : "forward";
  }

  function buildCfg() {
    var p = PRESETS[el.preset.value] || PRESETS.custom;
    return {
      kind: p.kind,
      label: p.label,
      tiers: p.tiers,
      paymentRate: p.kind === "tiered" ? p.paymentRate : 0,
      rate: p.kind === "tiered" ? 0 : Math.max(0, num(el.rate.value)),
      fixed: p.kind === "tiered" ? 0 : Math.max(0, num(el.fixed.value)),
      vatRate: el.vat.checked ? 10 : 0,
      withhold: el.withhold.checked,
      other: Math.max(0, num(el.other.value))
    };
  }

  function applyPreset(key) {
    var p = PRESETS[key] || PRESETS.custom;
    var tiered = p.kind === "tiered";

    el.rateFields.hidden = tiered;
    el.tierInfo.hidden = !tiered;
    el.rate.disabled = tiered;
    el.fixed.disabled = tiered;

    if (tiered) {
      el.rate.value = "";
      el.fixed.value = 0;
      el.tierRows.innerHTML = (p.tierInfo || []).map(function (pair) {
        return '<div class="row"><span class="row-label">' + pair[0] +
          '</span><span class="row-val">' + pair[1] + "</span></div>";
      }).join("");
    } else {
      el.rate.value = p.rate;
      el.fixed.value = p.fixed || 0;
      MT.formatMoneyInput(el.fixed);
    }

    el.vat.checked = !!p.vatRate;
    el.withhold.checked = !!p.withhold;
    el.presetNote.textContent = p.note;
  }

  /* ---------- 렌더 ---------- */
  function rowHtml(label, value, opts) {
    opts = opts || {};
    var cls = "row" + (opts.cls ? " " + opts.cls : "");
    var valCls = "row-val" + (opts.minus ? " minus" : "");
    return '<div class="' + cls + '"><span class="row-label">' + label +
      '</span><span class="' + valCls + '">' + value + "</span></div>";
  }

  function breakdown(r) {
    var html = "";
    html += rowHtml("판매 금액", won(r.gross));
    html += rowHtml(r.kind === "tiered" ? "서비스 이용료 <small>구간 누진</small>" : "플랫폼 수수료", "−" + won(r.service), { minus: true });
    if (r.payment > 0) {
      html += rowHtml("결제망 이용료 <small>" + r.paymentRate + "%</small>", "−" + won(r.payment), { minus: true });
    }
    if (r.fixed > 0) {
      html += rowHtml("고정 수수료", "−" + won(r.fixed), { minus: true });
    }
    if (r.vat > 0) {
      html += rowHtml("수수료 부가세 <small>" + r.vatRate + "%</small>", "−" + won(r.vat), { minus: true });
    }
    html += rowHtml("정산액", won(r.settlement), { cls: "subtotal" });
    if (r.income > 0) html += rowHtml("소득세 <small>3%</small>", "−" + won(r.income), { minus: true });
    if (r.local > 0) html += rowHtml("지방소득세 <small>0.3%</small>", "−" + won(r.local), { minus: true });
    if (r.other > 0) html += rowHtml("기타 비용", "−" + won(r.other), { minus: true });
    html += rowHtml("실수령액", won(r.net), { cls: "total" });
    return html;
  }

  function render() {
    var cfg = buildCfg();
    var isReverse = mode() === "reverse";
    var p = PRESETS[el.preset.value] || PRESETS.custom;

    el.fieldGross.hidden = isReverse;
    el.fieldTarget.hidden = !isReverse;
    el.reverseCard.hidden = !isReverse;

    var gross, result;
    if (isReverse) {
      var target = num(el.target.value);
      gross = solveGross(target, cfg);
      gross = Math.ceil(gross / 10) * 10;
      result = compute(gross, cfg);
      el.kicker.textContent = "필요한 판매 금액";
      el.caption.textContent = "이 금액을 결제받으면 실수령 " + won(result.net) + " · 실효 공제율 " + MT.pct(result.effRate);
    } else {
      gross = Math.max(0, Math.round(num(el.amount.value)));
      result = compute(gross, cfg);
      el.kicker.textContent = "예상 실수령액";
      el.caption.textContent = "판매 금액 " + won(result.gross) + " 기준 · 실효 공제율 " + MT.pct(result.effRate);
    }

    last = { result: result, cfg: cfg, isReverse: isReverse, presetLabel: p.label };

    el.amountOut.textContent = fmt(isReverse ? result.gross : result.net);
    el.statSettlement.textContent = won(result.settlement);
    el.statDeduction.textContent = won(result.deduction);
    el.statEff.textContent = MT.pct(result.effRate);
    el.statNetRate.textContent = MT.pct(result.netRate, 1);
    el.rows.innerHTML = breakdown(result);

    // 배지: 원천징수 반영 여부
    if (result.income > 0) {
      el.badge.hidden = false;
      el.badge.textContent = "3.3% 반영";
    } else {
      el.badge.hidden = true;
    }

    // 안내 문구
    el.note.textContent = p.tip;

    // 역산 카드
    if (isReverse) {
      var minGross = solveGross(num(el.target.value), cfg);
      var rounded = Math.ceil(minGross / 1000) * 1000;
      var roundRes = compute(rounded, cfg);
      el.revMin.textContent = won(minGross);
      el.revRound.textContent = won(rounded);
      el.revRoundNet.textContent = won(roundRes.net);
      el.revFees.textContent = won(rounded - roundRes.net);
    }

    // 금액 입력 표시 정리 (입력 중인 칸은 제외)
    [el.amount, el.target, el.fixed, el.other].forEach(function (input) {
      if (input && document.activeElement !== input) MT.formatMoneyInput(input);
    });

    // 슬라이더 동기화
    if (!isReverse) {      var max = Number(el.amountRange.max);
      el.amountRange.value = Math.min(gross, max);
      MT.paintRange(el.amountRange);
    } else {
      var tmax = Number(el.targetRange.max);
      el.targetRange.value = Math.min(num(el.target.value), tmax);
      MT.paintRange(el.targetRange);
    }
  }

  /* ---------- 복사 ---------- */
  function copyText() {
    if (!last) return "";
    var r = last.result;
    var lines = [];
    lines.push("[머니툴킷] 부업·프리랜서 실수령 계산");
    lines.push("방식: " + last.presetLabel);
    lines.push((last.isReverse ? "필요한 판매 금액: " : "판매 금액: ") + won(r.gross));
    lines.push("- 서비스 이용료: " + won(r.service));
    if (r.payment > 0) lines.push("- 결제망 이용료: " + won(r.payment));
    if (r.fixed > 0) lines.push("- 고정 수수료: " + won(r.fixed));
    if (r.vat > 0) lines.push("- 수수료 부가세: " + won(r.vat));
    lines.push("= 정산액: " + won(r.settlement));
    if (r.income > 0) lines.push("- 소득세 3%: " + won(r.income));
    if (r.local > 0) lines.push("- 지방소득세 0.3%: " + won(r.local));
    if (r.other > 0) lines.push("- 기타 비용: " + won(r.other));
    lines.push("= 실수령액: " + won(r.net) + " (실효 공제율 " + MT.pct(r.effRate) + ")");
    return lines.join("\n");
  }

  /* ---------- 이벤트 ---------- */
  el.preset.addEventListener("change", function () {
    applyPreset(el.preset.value);
    render();
  });

  MT.$$('input[name="mode"]').forEach(function (radio) {
    radio.addEventListener("change", render);
  });

  el.amount.addEventListener("input", render);
  el.target.addEventListener("input", render);
  el.rate.addEventListener("input", render);
  el.fixed.addEventListener("input", render);
  el.other.addEventListener("input", render);
  el.vat.addEventListener("change", render);
  el.withhold.addEventListener("change", render);

  el.amountRange.addEventListener("input", function () {
    el.amount.value = el.amountRange.value;
    MT.formatMoneyInput(el.amount);
    render();
  });
  el.targetRange.addEventListener("input", function () {
    el.target.value = el.targetRange.value;
    MT.formatMoneyInput(el.target);
    render();
  });

  el.copyBtn.addEventListener("click", function () { MT.copy(copyText()); });
  MT.FT.copyText = copyText;

  el.resetBtn.addEventListener("click", function () {
    el.amount.value = 300000;
    el.amountRange.value = 300000;
    el.target.value = 1000000;
    el.targetRange.value = 1000000;
    el.other.value = 0;
    MT.formatMoneyInput(el.amount);
    MT.formatMoneyInput(el.target);
    MT.formatMoneyInput(el.other);
    document.querySelector('input[name="mode"][value="forward"]').checked = true;
    applyPreset(el.preset.value);
    render();
    MT.toast("처음 상태로 돌렸어요");
  });

  /* ---------- 시작 ---------- */
  applyPreset(el.preset.value);
  render();
})();
