/* ==========================================================================
   중고거래·리셀 순수익·마진 계산기
   - 플랫폼 수수료(율/고정/부가세/면제) + 배송·포장·기타 비용
   - 순수익, 마진율, ROI, 손익분기 판매가, 목표 마진 기준 최대 매입가
   ========================================================================== */
(function () {
  "use strict";

  var MT = window.MT || {};
  var $ = MT.$, num = MT.num, fmt = MT.fmt, won = MT.won;

  /* ---------- 프리셋 ---------- */
  var PRESETS = {
    daangn_direct: {
      label: "당근 직거래",
      rate: 0, fixed: 0, vatRate: 0, exemptBelow: 0,
      note: "당근 직거래는 플랫폼 수수료가 없습니다. 직접 만나 거래하면 판매 배송비도 0입니다.",
      tip: "직거래는 수수료가 없지만 이동 시간·교통비도 비용입니다. 멀리 가야 한다면 그 비용을 기타 비용에 넣어 보세요."
    },
    daangn_pay: {
      label: "당근 안심결제·바로구매",
      rate: 0, fixed: 0, vatRate: 0, exemptBelow: 0,
      note: "당근 안심결제·바로구매는 구매자가 3.3%(프로모션 2.2%)를 부담하고, 판매자 수수료는 없습니다.",
      tip: "바로구매는 택배비가 판매자 부담으로 잡히는 경우가 많습니다. 실제 부담액을 판매 배송비에 넣으세요."
    },
    bunjang: {
      label: "번개장터 안전결제",
      rate: 6, fixed: 0, vatRate: 0, exemptBelow: 0,
      note: "번개장터 안전결제 판매 수수료 6% (2025.9.17 결제분부터, 일반상점)",
      tip: "번개머니로 정산하면 추가 혜택이 있습니다. 프로상점은 카테고리별 요율이 다르니 판매 승인 화면의 정산 예정 금액을 확인하세요."
    },
    joongna: {
      label: "중고나라 안심결제",
      rate: 2.5, fixed: 0, vatRate: 0, exemptBelow: 20000,
      note: "중고나라 안심결제 판매 수수료 2.5% (2026.7.28 결제분부터) · 2만 원 이하 거래는 면제",
      tip: "2만 원 이하 거래는 수수료가 면제됩니다(자동 반영). 20,000원을 조금 넘기면 수수료가 붙기 시작합니다."
    },
    kream: {
      label: "크림",
      rate: 6, fixed: 2500, vatRate: 10, exemptBelow: 0,
      note: "크림 Level 1 일반 판매: 등급 수수료 6% + 기본 수수료 2,500원 (부가세 별도)",
      tip: "검수센터 배송비와 회수 배송비 5,000원은 별도입니다. 등급이 오르면 등급 수수료가 5.5%까지 낮아집니다."
    },
    custom: {
      label: "직접 입력",
      rate: 0, fixed: 0, vatRate: 0, exemptBelow: 0,
      note: "정산서에 적힌 실제 수수료율을 입력하세요. 필요하면 부가세도 켤 수 있습니다.",
      tip: "플랫폼 정산서의 실제 요율을 넣으면 오차가 줄어듭니다."
    }
  };

  /* ---------- 계산 엔진 ---------- */
  function feeOf(base, cfg) {
    if (cfg.exemptBelow && base <= cfg.exemptBelow) return { base: 0, vat: 0 };
    var b = Math.round((base * (cfg.rate || 0)) / 100 + (cfg.fixed || 0));
    var v = Math.round((b * (cfg.vatRate || 0)) / 100);
    return { base: b, vat: v };
  }

  function compute(price, cfg) {
    price = Math.max(0, Math.round(price || 0));
    var feeBaseAmount = price + (cfg.feeIncludeShipping ? (cfg.sellShip || 0) : 0);
    var f = feeOf(feeBaseAmount, cfg);
    var settlement = price - f.base - f.vat;
    var costs = (cfg.buy || 0) + (cfg.buyShip || 0) + (cfg.sellShip || 0) +
      (cfg.packing || 0) + (cfg.other || 0);
    var net = settlement - costs;
    var margin = price > 0 ? (net / price) * 100 : 0;
    var roi = costs > 0 ? (net / costs) * 100 : 0;

    return {
      price: price,
      feeBaseAmount: feeBaseAmount,
      fee: f.base,
      feeVat: f.vat,
      settlement: settlement,
      costs: costs,
      net: net,
      margin: margin,
      roi: roi
    };
  }

  /* 손익분기 판매가: 순수익 0을 넘는 가장 작은 판매가 */
  function breakEvenPrice(cfg) {
    var costs = (cfg.buy || 0) + (cfg.buyShip || 0) + (cfg.sellShip || 0) +
      (cfg.packing || 0) + (cfg.other || 0);
    if (costs <= 0) return 0;

    var r = (cfg.rate || 0) / 100;
    var v = (cfg.vatRate || 0) / 100;
    var per = r * (1 + v); // 수수료율(부가세 포함) 실효
    var candidates = [];

    if (cfg.exemptBelow && costs <= cfg.exemptBelow) {
      candidates.push(costs);
    }
    if (cfg.exemptBelow) {
      candidates.push(cfg.exemptBelow + 1);
    }
    if (per < 1) {
      candidates.push(Math.ceil((costs + (cfg.fixed || 0) * (1 + v)) / (1 - per)));
    }

    candidates = candidates.filter(function (c) { return c > 0; }).sort(function (a, b) { return a - b; });
    if (!candidates.length) return 0;

    var best = null;
    for (var i = 0; i < candidates.length; i++) {
      var p = candidates[i];
      var guard = 0;
      while (compute(p, cfg).net < 0 && guard < 5000) { p++; guard++; }
      if (compute(p, cfg).net >= 0) { best = (best === null ? p : Math.min(best, p)); }
    }
    return best || 0;
  }

  /* 목표 마진을 지키는 최대 매입가 */
  function maxBuyPrice(price, targetMargin, cfg) {
    var m = targetMargin / 100;
    var f = feeOf(price + (cfg.feeIncludeShipping ? (cfg.sellShip || 0) : 0), cfg);
    var value = price * (1 - m) - f.base - f.vat - (cfg.sellShip || 0) -
      (cfg.packing || 0) - (cfg.other || 0) - (cfg.buyShip || 0);
    return Math.max(0, Math.floor(value / 10) * 10);
  }

  MT.RM = { compute: compute, breakEvenPrice: breakEvenPrice, maxBuyPrice: maxBuyPrice, PRESETS: PRESETS };

  /* ---------- DOM ---------- */
  if (!document.getElementById("preset")) return;

  var el = {
    preset: $("#preset"),
    presetNote: $("#preset-note"),
    buy: $("#buy"),
    sell: $("#sell"),
    buyShip: $("#buy-ship"),
    sellShip: $("#sell-ship"),
    packing: $("#packing"),
    other: $("#other"),
    nego: $("#nego"),
    negoPreview: $("#nego-preview"),
    margin: $("#margin"),
    rate: $("#rate"),
    fixed: $("#fixed"),
    vat: $("#vat"),
    feeShip: $("#fee-ship"),
    amountOut: $("#result-amount"),
    caption: $("#result-caption"),
    badge: $("#result-badge"),
    statSettlement: $("#stat-settlement"),
    statMargin: $("#stat-margin"),
    statRoi: $("#stat-roi"),
    statCost: $("#stat-cost"),
    rows: $("#rows"),
    note: $("#result-note"),
    outBep: $("#out-bep"),
    outMaxBuy: $("#out-maxbuy"),
    outMaxBuyBasis: $("#out-maxbuy-basis"),
    outBuy: $("#out-buy"),
    outRoom: $("#out-room"),
    outNegoBasis: $("#out-nego-basis"),
    outNego: $("#out-nego"),
    outNegoNet: $("#out-nego-net"),
    alert: $("#decision-alert"),
    alertText: $("#decision-text"),
    marginBar: $("#margin-bar"),
    marginNote: $("#margin-note"),
    copyBtn: $("#copy-btn"),
    resetBtn: $("#reset-btn")
  };

  var last = null;

  function buildCfg() {
    var p = PRESETS[el.preset.value] || PRESETS.custom;
    var money = function (input) { return Math.max(0, num(input.value)); };
    return {
      label: p.label,
      exemptBelow: p.exemptBelow || 0,
      rate: Math.max(0, num(el.rate.value)),
      fixed: money(el.fixed),
      vatRate: el.vat.checked ? 10 : 0,
      feeIncludeShipping: el.feeShip.checked,
      buy: money(el.buy),
      buyShip: money(el.buyShip),
      sell: money(el.sell),
      sellShip: money(el.sellShip),
      packing: money(el.packing),
      other: money(el.other),
      nego: num(el.nego.value),
      targetMargin: num(el.margin.value)
    };
  }

  function applyPreset(key) {
    var p = PRESETS[key] || PRESETS.custom;
    el.rate.value = p.rate;
    el.fixed.value = p.fixed || 0;
    MT.formatMoneyInput(el.fixed);
    el.vat.checked = !!p.vatRate;
    el.presetNote.textContent = p.note;
  }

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

  function render() {
    var cfg = buildCfg();
    var r = compute(cfg.sell, cfg);
    var target = cfg.targetMargin;
    var p = PRESETS[el.preset.value] || PRESETS.custom;

    /* --- 큰 숫자 --- */
    el.amountOut.textContent = fmt(r.net);
    if (r.price > 0) {
      el.caption.textContent = "판매가 " + won(r.price) + " · 마진율 " + MT.pct(r.margin);
    } else {
      el.caption.textContent = "판매가를 입력하면 순수익이 계산됩니다";
    }

    /* --- 배지 --- */
    if (r.net < 0) setBadge("손실", "danger");
    else if (r.price > 0 && r.margin >= target) setBadge("목표 달성", "ok");
    else if (r.price > 0 && r.margin >= target * 0.7) setBadge("목표 근접", "warn");
    else if (r.price > 0) setBadge("목표 미달", "danger");
    else setBadge("", "");

    /* --- 요약 통계 --- */
    el.statSettlement.textContent = won(r.settlement);
    el.statMargin.textContent = MT.pct(r.margin);
    el.statRoi.textContent = MT.pct(r.roi);
    el.statCost.textContent = won(r.costs);

    /* --- 내역 --- */
    var html = "";
    html += rowHtml("판매가", won(r.price));
    html += rowHtml("플랫폼 수수료 <small>" + (cfg.rate || 0) + "%" +
      (cfg.exemptBelow && r.price <= cfg.exemptBelow ? " · 면제" : "") + "</small>",
      "−" + won(r.fee), { minus: true });
    if (r.feeVat > 0) html += rowHtml("수수료 부가세 <small>" + cfg.vatRate + "%</small>", "−" + won(r.feeVat), { minus: true });
    if (cfg.sellShip > 0) html += rowHtml("판매 배송비", "−" + won(cfg.sellShip), { minus: true });
    if (cfg.packing > 0) html += rowHtml("포장·부자재비", "−" + won(cfg.packing), { minus: true });
    if (cfg.other > 0) html += rowHtml("기타 비용", "−" + won(cfg.other), { minus: true });
    html += rowHtml("판매 기여이익", won(r.settlement - cfg.sellShip - cfg.packing - cfg.other), { cls: "subtotal" });
    if (cfg.buy > 0) html += rowHtml("매입가", "−" + won(cfg.buy), { minus: true });
    if (cfg.buyShip > 0) html += rowHtml("매입 배송비", "−" + won(cfg.buyShip), { minus: true });
    html += rowHtml("순수익", won(r.net), { cls: "total" });
    el.rows.innerHTML = html;

    el.note.textContent = (cfg.feeIncludeShipping ? "배송비까지 포함한 금액에 수수료를 적용했습니다. " : "수수료는 판매가 기준으로 계산했습니다. ") + p.tip;

    /* --- 매입 판단 --- */
    var bep = breakEvenPrice(cfg);
    el.outBep.textContent = won(bep);
    el.outBuy.textContent = won(cfg.buy);

    var negoPrice = cfg.nego > 0 ? Math.floor((r.price * (1 - cfg.nego / 100)) / 10) * 10 : r.price;
    var negoRes = compute(negoPrice, cfg);
    var basisPrice = negoPrice;
    var maxBuy = maxBuyPrice(basisPrice, target, cfg);
    el.outMaxBuy.textContent = won(maxBuy);
    el.outMaxBuyBasis.textContent = cfg.nego > 0
      ? "네고 " + cfg.nego + "% 반영 " + won(basisPrice)
      : "표시가 기준";

    var room = maxBuy - cfg.buy;
    el.outRoom.textContent = (room >= 0 ? "+" : "−") + won(Math.abs(room));
    el.outRoom.style.color = room >= 0 ? "var(--ok)" : "var(--danger)";

    el.outNegoBasis.textContent = cfg.nego > 0 ? cfg.nego + "% 할인" : "할인 없음";
    el.outNego.textContent = won(negoPrice);
    el.outNegoNet.textContent = won(negoRes.net) + " / " + MT.pct(negoRes.margin);

    /* --- 판정 문구 --- */
    var tone = "ok", text = "";
    if (r.net < 0) {
      tone = "danger";
      text = "이 조건이면 " + won(Math.abs(r.net)) + " 손해입니다. 판매가를 올리거나 매입가를 낮춰야 합니다.";
    } else if (room >= 0) {
      text = "매입 가능: 목표 마진 " + target + "%를 지키는 상한(" + won(maxBuy) +
        ")보다 " + won(room) + " 낮게 샀습니다. 현재 마진율 " + MT.pct(r.margin) + ".";
    } else {
      tone = "warn";
      text = "매입가가 상한보다 " + won(Math.abs(room)) + " 높습니다. 지금 사면 마진율 " +
        MT.pct(negoRes.margin) + "로 목표 " + target + "%에 못 미칩니다.";
    }
    el.alert.hidden = false;
    el.alert.className = "alert " + tone;
    el.alertText.textContent = text;

    /* --- 마진 게이지 --- */
    var ratio = target > 0 ? (r.margin / target) * 100 : 0;
    el.marginBar.style.width = MT.clamp(ratio, 0, 100).toFixed(1) + "%";
    el.marginNote.textContent = "목표 마진 " + target + "% · 현재 마진율 " + MT.pct(r.margin) +
      " (목표의 " + MT.pct(ratio, 0) + ")";

    el.negoPreview.textContent = "판매가의 " + cfg.nego + "%";

    // 금액 입력 표시 정리 (입력 중인 칸은 제외)
    [el.buy, el.sell, el.buyShip, el.sellShip, el.packing, el.other, el.fixed].forEach(function (input) {
      if (input && document.activeElement !== input) MT.formatMoneyInput(input);
    });
    last = { r: r, cfg: cfg, p: p, bep: bep, maxBuy: maxBuy, negoPrice: negoPrice, negoRes: negoRes };
  }

  function copyText() {
    if (!last) return "";
    var r = last.r, cfg = last.cfg;
    var lines = [];
    lines.push("[머니툴킷] 중고거래 순수익 계산");
    lines.push("플랫폼: " + last.p.label);
    lines.push("매입가: " + won(cfg.buy) + " / 판매가: " + won(r.price));
    if (cfg.buyShip > 0) lines.push("- 매입 배송비: " + won(cfg.buyShip));
    if (cfg.sellShip > 0) lines.push("- 판매 배송비: " + won(cfg.sellShip));
    if (cfg.packing > 0) lines.push("- 포장·부자재비: " + won(cfg.packing));
    if (cfg.other > 0) lines.push("- 기타 비용: " + won(cfg.other));
    lines.push("- 플랫폼 수수료: " + won(r.fee) + (r.feeVat > 0 ? " + 부가세 " + won(r.feeVat) : ""));
    lines.push("= 정산액: " + won(r.settlement));
    lines.push("= 순수익: " + won(r.net) + " (마진율 " + MT.pct(r.margin) + ", ROI " + MT.pct(r.roi) + ")");
    lines.push("· 손익분기 판매가: " + won(last.bep));
    lines.push("· 목표 마진 " + cfg.targetMargin + "% 기준 최대 매입가: " + won(last.maxBuy));
    if (cfg.nego > 0) {
      lines.push("· 네고 " + cfg.nego + "% 반영 시: " + won(last.negoPrice) + " → 순수익 " + won(last.negoRes.net));
    }
    return lines.join("\n");
  }

  /* ---------- 이벤트 ---------- */
  el.preset.addEventListener("change", function () {
    applyPreset(el.preset.value);
    render();
  });

  [el.buy, el.sell, el.buyShip, el.sellShip, el.packing, el.other, el.rate, el.fixed].forEach(function (input) {
    input.addEventListener("input", render);
  });
  [el.vat, el.feeShip].forEach(function (input) {
    input.addEventListener("change", render);
  });
  el.nego.addEventListener("input", render);
  el.margin.addEventListener("input", render);
  el.copyBtn.addEventListener("click", function () { MT.copy(copyText()); });
  MT.RM.copyText = copyText;

  el.resetBtn.addEventListener("click", function () {
    el.buy.value = 45000;
    el.sell.value = 75000;
    el.buyShip.value = 0;
    el.sellShip.value = 3000;
    el.packing.value = 1000;
    el.other.value = 0;
    [el.buy, el.sell, el.buyShip, el.sellShip, el.packing, el.other, el.fixed].forEach(MT.formatMoneyInput);
    el.nego.value = 5;
    el.margin.value = 30;
    el.feeShip.checked = false;
    el.preset.value = "bunjang";
    applyPreset("bunjang");
    MT.paintRange(el.nego);
    MT.paintRange(el.margin);
    render();
    MT.toast("처음 상태로 돌렸어요");
  });

  /* ---------- 시작 ---------- */
  applyPreset(el.preset.value);
  MT.paintRange(el.nego);
  MT.paintRange(el.margin);
  render();
})();
