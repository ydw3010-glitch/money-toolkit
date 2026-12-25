/* ==========================================================================
   부가가치세 · 종합소득세 간이 계산기 (2026)
   - 부가가치세 일반과세: 공급가액 × 10% − 매입세액, 공급가액↔합계금액(÷1.1) 역산
   - 부가가치세 간이과세: 공급대가 × 업종별 부가가치율(15~40%) × 10% − 매입세액(공급대가 0.5%)
     2026년 기준: 간이과세 기준 1억 400만 원 미만(부동산임대업·과세유흥장소 4,800만 원),
     세금계산서 발급의무·납부의무 면제 4,800만 원, 신용카드등 발행세액공제 1.3%·연 1,000만 원 한도
   - 종합소득세(2026년 귀속): 사업소득금액 = 수입 − 필요경비(경비율 또는 직접 입력)
     − 종합소득공제(기본공제 1명당 150만 원 등) → 과세표준 → 6~45% 8구간 누진세율
     → 표준세액공제(사업소득 7만·성실사업자 12만 원) → 지방소득세 10% → 기납부세액 차감
   ========================================================================== */
(function () {
  "use strict";

  var MT = (window.MT = window.MT || {});

  /* ---------- 2026년 기준값 ---------- */
  var RULES = {
    vatRate: 0.10,                   // 일반과세 세율 10%
    simplifiedThreshold: 104000000,  // 간이과세 기준: 직전 연도 공급대가 1억 400만 원 미만 (부가세법 제61조·시행령 제109조)
    simplifiedLeaseThreshold: 48000000, // 부동산임대업·과세유흥장소 간이과세 기준 4,800만 원 미만
    taxInvoiceThreshold: 48000000,   // 세금계산서 발급의무 기준 (부가세법 제36조)
    exemptionThreshold: 48000000,    // 납부의무 면제 기준 (부가세법 제69조)
    simplifiedPurchaseRate: 0.005,   // 간이과세 매입세액 공제: 공급대가 × 0.5% (부가세법 제63조)
    cardCreditRate: 0.013,           // 신용카드·현금영수증 등 발행세액공제 1.3% (2026.12.31까지, 부가세법 제46조)
    cardCreditCap: 10000000,         // 연 1,000만 원 한도
    basicDeduction: 1500000,         // 기본공제 1명당 연 150만 원 (소득세법 제50조)
    localRate: 0.10                  // 개인지방소득세 10%
  };

  /* 간이과세 업종별 부가가치율 (부가가치세법 시행령 제111조 제2항, 2021.7.1 이후 공급분) */
  var VA_RATES = [
    { key: "retail", rate: 0.15, short: "소매·음식점", label: "소매업·음식점업·재생용 재료수집 및 판매업" },
    { key: "manufacture", rate: 0.20, short: "제조·농림어업", label: "제조업·농업·임업 및 어업·소화물 전문 운송업" },
    { key: "lodging", rate: 0.25, short: "숙박", label: "숙박업" },
    { key: "construction", rate: 0.30, short: "건설·운수·서비스", label: "건설업·운수 및 창고업·정보통신업·그 밖의 서비스업" },
    { key: "professional", rate: 0.40, short: "전문·금융·부동산", label: "금융·보험 관련 서비스업, 전문·과학 및 기술서비스업, 사업시설관리·사업지원 및 임대서비스업, 부동산 관련 서비스업·부동산임대업" }
  ];

  /* 종합소득세 기본세율 (소득세법 제55조, 2026년 귀속) */
  var BRACKETS = [
    { limit: 14000000, rate: 0.06, deduction: 0, label: "1,400만 원 이하" },
    { limit: 50000000, rate: 0.15, deduction: 1260000, label: "1,400만~5,000만 원" },
    { limit: 88000000, rate: 0.24, deduction: 5760000, label: "5,000만~8,800만 원" },
    { limit: 150000000, rate: 0.35, deduction: 15440000, label: "8,800만~1억 5,000만 원" },
    { limit: 300000000, rate: 0.38, deduction: 19940000, label: "1억 5,000만~3억 원" },
    { limit: 500000000, rate: 0.40, deduction: 25940000, label: "3억~5억 원" },
    { limit: 1000000000, rate: 0.42, deduction: 35940000, label: "5억~10억 원" },
    { limit: Infinity, rate: 0.45, deduction: 65940000, label: "10억 원 초과" }
  ];

  /* 표준세액공제 (소득세법 제59조의4 제9항 제2호, 2025.12.23 개정 반영) */
  var STANDARD_CREDITS = { none: 0, basic: 70000, sincere: 120000 };

  var MAX_AMOUNT = 1000000000000; // 입력 상한 1조 원

  /* ---------- 공통 헬퍼 ---------- */
  function toAmount(v) {
    var n = (typeof v === "number") ? v : MT.num(v);
    if (!isFinite(n) || n < 0) n = 0;
    return Math.min(MAX_AMOUNT, Math.round(n));
  }
  function toPercent(v) {
    var n = (typeof v === "number") ? v : Number(String(v == null ? "" : v).replace(/[^0-9.]/g, ""));
    if (!isFinite(n) || n < 0) n = 0;
    return Math.min(100, n);
  }
  function toFamily(v) {
    var n = Number(v);
    if (!isFinite(n)) n = 1;
    n = Math.round(n);
    return Math.min(11, Math.max(1, n));
  }
  function toVaRate(v) {
    if (typeof v === "number" && isFinite(v) && v > 0) return Math.min(1, v);
    for (var i = 0; i < VA_RATES.length; i++) {
      if (VA_RATES[i].key === v) return VA_RATES[i].rate;
    }
    return VA_RATES[0].rate;
  }
  function vaIndustry(key) {
    for (var i = 0; i < VA_RATES.length; i++) {
      if (VA_RATES[i].key === key) return VA_RATES[i];
    }
    return VA_RATES[0];
  }

  /* ---------- 부가가치세 ---------- */
  /* 공급가액 ↔ 합계금액 변환: 합계금액 = 공급가액 × 1.1, 공급가액 = 합계금액 ÷ 1.1 */
  function splitByBasis(amount, basis) {
    var a = toAmount(amount);
    if (basis === "total") {
      var supply = Math.round(a / (1 + RULES.vatRate));
      return { supply: supply, vat: a - supply, total: a };
    }
    var vat = Math.round(a * RULES.vatRate);
    return { supply: a, vat: vat, total: a + vat };
  }

  /* 일반과세자: 매출세액(공급가액×10%) − 매입세액(공급가액×10%) − 발행세액공제 */
  function generalVat(opts) {
    opts = opts || {};
    var basis = opts.basis === "total" ? "total" : "supply";
    var sales = splitByBasis(opts.sales, basis);
    var purchases = splitByBasis(opts.purchases, basis);
    var cardAmount = toAmount(opts.cardAmount);

    var outputTax = sales.vat;
    var inputTax = purchases.vat;
    var netVat = outputTax - inputTax;

    var cardRaw = Math.floor(cardAmount * RULES.cardCreditRate + 1e-9);
    var cardCapped = cardRaw > RULES.cardCreditCap;
    var cardMax = Math.min(cardRaw, RULES.cardCreditCap);
    var cardCredit = Math.min(cardMax, Math.max(0, netVat));
    var cardLimitedByTax = cardCredit < cardMax;

    var finalVat = netVat - cardCredit;
    return {
      basis: basis,
      salesSupply: sales.supply, salesVat: outputTax, salesTotal: sales.total,
      purchaseSupply: purchases.supply, purchaseVat: inputTax, purchaseTotal: purchases.total,
      outputTax: outputTax, inputTax: inputTax, netVat: netVat,
      cardAmount: cardAmount, cardCredit: cardCredit, cardCreditRaw: cardRaw,
      cardCapped: cardCapped, cardLimitedByTax: cardLimitedByTax,
      finalVat: finalVat,
      payable: finalVat > 0 ? finalVat : 0,
      refund: finalVat < 0 ? -finalVat : 0
    };
  }

  /* 간이과세자: 공급대가 × 업종별 부가가치율 × 10% − 매입세액(공급대가 × 0.5%) − 발행세액공제 */
  function simplifiedVat(opts) {
    opts = opts || {};
    var supplyTotal = toAmount(opts.supplyTotal);
    var vaRate = toVaRate(opts.vaRate);
    var purchaseTotal = toAmount(opts.purchaseTotal);
    var cardAmount = toAmount(opts.cardAmount);

    var outputTax = Math.round(supplyTotal * vaRate * RULES.vatRate);
    var purchaseCredit = Math.round(purchaseTotal * RULES.simplifiedPurchaseRate);
    var purchaseCreditApplied = Math.min(purchaseCredit, outputTax); // 공제 초과분은 없는 것으로 봄
    var afterPurchase = outputTax - purchaseCreditApplied;

    var exempt = supplyTotal < RULES.exemptionThreshold; // 납부의무 면제
    var cardRaw = Math.floor(cardAmount * RULES.cardCreditRate + 1e-9);
    var cardMax = Math.min(cardRaw, RULES.cardCreditCap);
    var cardCredit = exempt ? 0 : Math.min(cardMax, afterPurchase);
    var payable = exempt ? 0 : afterPurchase - cardCredit;

    return {
      supplyTotal: supplyTotal,
      vaRate: vaRate,
      outputTax: outputTax,
      purchaseTotal: purchaseTotal,
      purchaseCredit: purchaseCredit,
      purchaseCreditApplied: purchaseCreditApplied,
      afterPurchase: afterPurchase,
      cardAmount: cardAmount,
      cardCredit: cardCredit,
      cardCreditRaw: cardRaw,
      exempt: exempt,
      payable: payable,
      invoiceRequired: supplyTotal >= RULES.taxInvoiceThreshold,   // 직전 연도 기준: 다음 해 7.1~다음다음 해 6.30
      overThreshold: supplyTotal >= RULES.simplifiedThreshold      // 다음 해 7.1부터 일반과세 전환
    };
  }

  /* 일반과세자 vs 간이과세자 비교 (간이과세 대상 구간: 공급대가 1억 400만 원 미만) */
  function compareVat(opts) {
    opts = opts || {};
    var supplyTotal = toAmount(opts.supplyTotal);
    if (supplyTotal <= 0 || supplyTotal >= RULES.simplifiedThreshold) return null;
    var purchaseTotal = toAmount(opts.purchaseTotal);
    var cardAmount = toAmount(opts.cardAmount);

    // 일반과세자 가정: 입력한 공급대가·매입액에 세금계산서를 받았다고 보고 ÷11로 세액 산출
    var genSalesVat = Math.round(supplyTotal * RULES.vatRate / (1 + RULES.vatRate));
    var genPurchaseVat = Math.round(purchaseTotal * RULES.vatRate / (1 + RULES.vatRate));
    var genNet = genSalesVat - genPurchaseVat;
    var genCardRaw = Math.floor(cardAmount * RULES.cardCreditRate + 1e-9);
    var genCard = Math.min(genCardRaw, RULES.cardCreditCap, Math.max(0, genNet));
    var genFinal = genNet - genCard;
    var genPayable = Math.max(0, genFinal);
    var genRefund = Math.max(0, -genFinal);

    var s = simplifiedVat(opts);
    var diff = genPayable - s.payable; // > 0이면 간이과세가 적음

    return {
      supplyTotal: supplyTotal,
      general: {
        salesVat: genSalesVat, purchaseVat: genPurchaseVat, netVat: genNet,
        cardCredit: genCard, payable: genPayable, refund: genRefund
      },
      simplified: {
        outputTax: s.outputTax, purchaseCredit: s.purchaseCreditApplied,
        cardCredit: s.cardCredit, payable: s.payable, exempt: s.exempt
      },
      diff: diff
    };
  }

  /* 공급가액 ↔ 합계금액 역산 */
  function reverseVat(opts) {
    opts = opts || {};
    var direction = opts.direction === "total" ? "total" : "supply";
    var amount = toAmount(opts.amount);
    var r = splitByBasis(amount, direction === "total" ? "total" : "supply");
    return { direction: direction, amount: amount, supply: r.supply, vat: r.vat, total: r.total };
  }

  /* ---------- 종합소득세 ---------- */
  /* 누진세율 구간별 산출 (구간별 금액 × 세율 → 합계) */
  function progressiveTax(taxBase) {
    var base = toAmount(taxBase);
    var slices = [];
    var prev = 0, sum = 0, idx = 0;
    for (var i = 0; i < BRACKETS.length; i++) {
      var b = BRACKETS[i];
      var upper = b.limit === Infinity ? base : Math.min(base, b.limit);
      if (upper > prev) {
        var part = upper - prev;
        var tax = Math.floor(part * b.rate + 1e-9);
        slices.push({ index: i, from: prev, to: upper, amount: part, rate: b.rate, deduction: b.deduction, tax: tax });
        sum += tax;
        idx = i;
      }
      if (base <= b.limit) break;
      prev = b.limit;
    }
    if (base <= 0) { idx = 0; slices = []; }
    var br = BRACKETS[idx];
    return {
      tax: sum,
      bracketIndex: idx,
      rate: br.rate,
      deduction: br.deduction,
      label: br.label,
      slices: slices
    };
  }

  function incomeTax(opts) {
    opts = opts || {};
    var revenue = toAmount(opts.revenue);
    var expenseMode = opts.expenseMode === "amount" ? "amount" : "rate";
    var expenseRate = toPercent(opts.expenseRate);
    var expense;
    if (expenseMode === "amount") {
      expense = Math.min(revenue, toAmount(opts.expenseAmount));
    } else {
      expense = Math.min(revenue, Math.round(revenue * expenseRate / 100));
    }
    var businessIncome = revenue - expense;

    var familyCount = toFamily(opts.familyCount);
    var basicDeduction = familyCount * RULES.basicDeduction;
    var otherDeduction = toAmount(opts.otherDeduction);
    var totalDeduction = Math.min(businessIncome, basicDeduction + otherDeduction);
    var taxBase = Math.max(0, businessIncome - basicDeduction - otherDeduction);

    var pt = progressiveTax(taxBase);

    var standardKey = STANDARD_CREDITS.hasOwnProperty(opts.standardCredit) ? opts.standardCredit : "basic";
    var standardCreditAmount = STANDARD_CREDITS[standardKey];
    var taxCredit = Math.min(pt.tax, standardCreditAmount);

    var determinedTax = pt.tax - taxCredit;
    var localTax = Math.floor((determinedTax * RULES.localRate + 1e-6) / 10) * 10; // 10원 미만 버림
    var totalTax = determinedTax + localTax;
    var prepaid = toAmount(opts.prepaid);
    var balance = totalTax - prepaid; // > 0 납부, < 0 환급
    var due = balance > 0 ? balance : 0;
    var refund = balance < 0 ? -balance : 0;
    var effectiveRate = businessIncome > 0 ? totalTax / businessIncome * 100 : 0;
    var burdenRate = revenue > 0 ? totalTax / revenue * 100 : 0;

    return {
      revenue: revenue,
      expenseMode: expenseMode,
      expenseRate: expenseMode === "rate" ? expenseRate : null,
      expense: expense,
      businessIncome: businessIncome,
      familyCount: familyCount,
      basicDeduction: basicDeduction,
      otherDeduction: otherDeduction,
      totalDeduction: totalDeduction,
      taxBase: taxBase,
      taxBracketIndex: pt.bracketIndex,
      taxRate: pt.rate,
      taxDeduction: pt.deduction,
      bracketLabel: pt.label,
      slices: pt.slices,
      grossTax: pt.tax,
      standardCreditKey: standardKey,
      standardCredit: taxCredit,
      standardCreditMax: standardCreditAmount,
      determinedTax: determinedTax,
      localTax: localTax,
      totalTax: totalTax,
      prepaid: prepaid,
      balance: balance,
      due: due,
      refund: refund,
      effectiveRate: effectiveRate,
      burdenRate: burdenRate
    };
  }

  MT.VT = {
    RULES: RULES,
    VA_RATES: VA_RATES,
    BRACKETS: BRACKETS,
    STANDARD_CREDITS: STANDARD_CREDITS,
    MAX_AMOUNT: MAX_AMOUNT,
    splitByBasis: splitByBasis,
    generalVat: generalVat,
    simplifiedVat: simplifiedVat,
    compareVat: compareVat,
    reverseVat: reverseVat,
    progressiveTax: progressiveTax,
    incomeTax: incomeTax,
    vaIndustry: vaIndustry
  };

  /* ---------- DOM ---------- */
  if (typeof document === "undefined" || !document.getElementById("vat-general")) return;

  var $ = MT.$, fmt = MT.fmt, won = MT.won;

  var el = {
    tabVat: $("#tab-vat"), tabIncome: $("#tab-income"),
    panelVat: $("#panel-vat"), panelIncome: $("#panel-income"),
    vatRefPanel: $("#vat-ref-panel"), itRefPanel: $("#it-ref-panel"),

    vatGeneral: $("#vat-general"), vatSimplified: $("#vat-simplified"), vatReverse: $("#vat-reverse"),
    genFields: $("#vat-general-fields"), simpFields: $("#vat-simplified-fields"), revFields: $("#vat-reverse-fields"),

    basisSupply: $("#basis-supply"), basisTotal: $("#basis-total"), basisHint: $("#basis-hint"),
    sales: $("#sales"), salesHint: $("#sales-hint"),
    purchases: $("#purchases"), purchasesHint: $("#purchases-hint"),
    vatCard: $("#vat-card"), vatCardHint: $("#vat-card-hint"),

    vaIndustry: $("#va-industry"), vaRateHint: $("#va-rate-hint"),
    simpSales: $("#simp-sales"), simpSalesHint: $("#simp-sales-hint"),
    simpPurchases: $("#simp-purchases"), simpCard: $("#simp-card"), simpCardHint: $("#simp-card-hint"),

    revSupply: $("#rev-supply"), revTotal: $("#rev-total"), revHint: $("#rev-hint"),
    revAmount: $("#rev-amount"), revAmountLabel: $("#rev-amount-label"), revAmountHint: $("#rev-amount-hint"),

    revenue: $("#revenue"), revenueHint: $("#revenue-hint"),
    expRateMode: $("#exp-rate-mode"), expAmountMode: $("#exp-amount-mode"),
    expRateField: $("#exp-rate-field"), expAmountField: $("#exp-amount-field"),
    expenseRate: $("#expense-rate"), expHint: $("#exp-hint"), expRateHint: $("#exp-rate-hint"),
    expenseAmount: $("#expense-amount"),
    familyCount: $("#family-count"), familyCountHint: $("#family-count-hint"),
    standardCredit: $("#standard-credit"), standardCreditHint: $("#standard-credit-hint"),
    prepaid: $("#prepaid"), prepaidAuto: $("#prepaid-auto"),
    otherDeduction: $("#other-deduction"), otherDeductionHint: $("#other-deduction-hint"),

    kicker: $("#result-kicker"), badge: $("#result-badge"), amountOut: $("#result-amount"), caption: $("#result-caption"),
    statK: [$("#stat-1-k"), $("#stat-2-k"), $("#stat-3-k"), $("#stat-4-k")],
    statV: [$("#stat-1-v"), $("#stat-2-v"), $("#stat-3-v"), $("#stat-4-v")],

    detailTitle: $("#detail-title"), calcAlert: $("#calc-alert"), detailRows: $("#detail-rows"), detailNote: $("#detail-note"),
    mixTitle: $("#mix-title"), mixPanel: $("#mix-panel"), stackBar: $("#stack-bar"), stackLegend: $("#stack-legend"), mixNote: $("#mix-note"),
    comparePanel: $("#compare-panel"), compareRows: $("#compare-rows"), compareNote: $("#compare-note"),
    bracketPanel: $("#bracket-panel"), bracketList: $("#bracket-list"), bracketRows: $("#bracket-rows"), bracketNote: $("#bracket-note"),

    copyBtn: $("#copy-btn"), resetBtn: $("#reset-btn")
  };

  var COLORS = {
    payable: "#4f46e5", input: "#0ea5e9", card: "#7c3aed", refund: "#059669",
    supply: "#4f46e5", vat: "#0ea5e9",
    netIncome: "#94a3b8", determined: "#dc2626", local: "#d97706",
    bracket: ["#4f46e5", "#0ea5e9", "#7c3aed", "#059669", "#d97706", "#dc2626", "#db2777", "#64748b"]
  };

  var DEFAULTS = {
    tab: "vat",
    vatMode: "general",
    basis: "supply",
    sales: 50000000,
    purchases: 20000000,
    vatCard: 0,
    industry: "retail",
    simpSales: 60000000,
    simpPurchases: 0,
    simpCard: 0,
    revDir: "supply",
    revAmount: 10000000,
    revenue: 50000000,
    expMode: "rate",
    expenseRate: 60,
    expenseAmount: 30000000,
    family: 1,
    standardCredit: "basic",
    prepaid: 0,
    otherDeduction: 0
  };

  var last = null;

  /* ---------- 상태 읽기 ---------- */
  function currentTab() { return el.tabIncome.checked ? "income" : "vat"; }
  function currentVatMode() {
    if (el.vatSimplified.checked) return "simplified";
    if (el.vatReverse.checked) return "reverse";
    return "general";
  }
  function currentBasis() { return el.basisTotal.checked ? "total" : "supply"; }
  function currentRevDir() { return el.revTotal.checked ? "total" : "supply"; }
  function currentExpMode() { return el.expAmountMode.checked ? "amount" : "rate"; }
  function currentIndustry() {
    var v = el.vaIndustry.value;
    for (var i = 0; i < VA_RATES.length; i++) if (VA_RATES[i].key === v) return v;
    return VA_RATES[0].key;
  }

  function readGeneralOpts() {
    return {
      basis: currentBasis(),
      sales: toAmount(el.sales.value),
      purchases: toAmount(el.purchases.value),
      cardAmount: toAmount(el.vatCard.value)
    };
  }
  function readSimplifiedOpts() {
    return {
      supplyTotal: toAmount(el.simpSales.value),
      vaRate: currentIndustry(),
      purchaseTotal: toAmount(el.simpPurchases.value),
      cardAmount: toAmount(el.simpCard.value)
    };
  }
  function readIncomeOpts() {
    var family = toFamily(el.familyCount.value);
    var sc = el.standardCredit.value;
    if (!STANDARD_CREDITS.hasOwnProperty(sc)) sc = "basic";
    return {
      revenue: toAmount(el.revenue.value),
      expenseMode: currentExpMode(),
      expenseRate: toPercent(el.expenseRate.value),
      expenseAmount: toAmount(el.expenseAmount.value),
      familyCount: family,
      otherDeduction: toAmount(el.otherDeduction.value),
      standardCredit: sc,
      prepaid: toAmount(el.prepaid.value)
    };
  }

  /* ---------- 렌더 헬퍼 ---------- */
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

  function setStats(items) {
    for (var i = 0; i < 4; i++) {
      var it = items[i] || { k: "", v: "" };
      el.statK[i].textContent = it.k;
      el.statV[i].textContent = it.v;
    }
  }

  function renderStack(title, note, segments) {
    el.mixTitle.textContent = title;
    el.mixNote.textContent = note || "";
    var base = 0;
    for (var i = 0; i < segments.length; i++) base += segments[i].amount;
    if (base <= 0) {
      el.stackBar.innerHTML = "";
      el.stackLegend.innerHTML = "";
      el.stackBar.setAttribute("aria-label", "표시할 구성이 없습니다");
      return;
    }
    var barHtml = "", legendHtml = "";
    for (var j = 0; j < segments.length; j++) {
      var s = segments[j];
      if (s.amount <= 0) continue;
      var p = s.amount / base * 100;
      barHtml += '<span style="width:' + p.toFixed(2) + "%;background:" + s.color + '" title="' + s.label + " " + MT.pct(p, 1) + '"></span>';
      legendHtml += '<span><i style="background:' + s.color + '"></i>' + s.label + " " + MT.pct(p, 1) + "</span>";
    }
    el.stackBar.innerHTML = barHtml;
    el.stackLegend.innerHTML = legendHtml;
    el.stackBar.setAttribute("aria-label", title + " 비율");
  }

  function emptyStack(message) {
    el.stackBar.innerHTML = "";
    el.stackLegend.innerHTML = '<span>' + message + "</span>";
    el.stackBar.setAttribute("aria-label", message);
  }

  /* ---------- 일반과세 렌더 ---------- */
  function renderGeneral() {
    var r = generalVat(readGeneralOpts());
    var basisLabel = r.basis === "total" ? "합계금액(부가세 포함)" : "공급가액(부가세 별도)";

    el.basisHint.textContent = r.basis === "total"
      ? "합계금액 입력 — 부가세는 ÷1.1로 분리합니다"
      : "공급가액 입력 — 부가세는 별도로 더합니다";
    el.salesHint.textContent = "공급가액 " + won(r.salesSupply) + " · 합계금액 " + won(r.salesTotal);
    el.purchasesHint.textContent = "공급가액 " + won(r.purchaseSupply) + " · 매입세액 " + won(r.purchaseVat);
    el.vatCardHint.textContent = r.cardCredit > 0
      ? "발행세액공제 " + won(r.cardCredit)
      : "공제 0원";

    el.kicker.textContent = r.refund > 0 ? "환급 예상 부가가치세" : "납부할 부가가치세";
    el.amountOut.textContent = fmt(r.refund > 0 ? r.refund : r.payable);
    el.caption.textContent = "매출 " + basisLabel + " " + won(r.salesTotal) + " · 매입 " + basisLabel + " " + won(r.purchaseTotal);

    if (r.refund > 0) setBadge("환급 예상", "ok");
    else if (r.payable === 0 && r.cardCredit > 0) setBadge("납부세액 0원", "ok");
    else if (r.cardCredit > 0) setBadge("발행세액공제 반영", "");
    else setBadge("", "");

    setStats([
      { k: "매출세액", v: won(r.outputTax) },
      { k: "매입세액 공제", v: won(r.inputTax) },
      { k: "발행세액공제", v: won(r.cardCredit) },
      { k: "매출 합계금액", v: won(r.salesTotal) }
    ]);

    el.calcAlert.innerHTML = "";

    var html = "";
    html += rowHtml("매출 공급가액", won(r.salesSupply));
    html += rowHtml("매출세액 <small>공급가액 × 10%</small>", won(r.outputTax));
    html += rowHtml("매출 합계금액 <small>부가세 포함</small>", won(r.salesTotal));
    html += rowHtml("매입 공급가액", won(r.purchaseSupply));
    html += rowHtml("매입세액 <small>매입 공급가액 × 10%</small>", (r.inputTax > 0 ? "−" : "") + won(r.inputTax), { minus: r.inputTax > 0 });
    html += rowHtml("매출세액 − 매입세액", won(r.netVat), { cls: "subtotal" });
    if (r.cardCredit > 0) {
      var cardSmall = "결제금액의 1.3%";
      if (r.cardCapped) cardSmall += " · 연 1,000만 원 한도";
      if (r.cardLimitedByTax) cardSmall += " · 납부세액 한도";
      html += rowHtml("신용카드·현금영수증 발행세액공제 <small>" + cardSmall + "</small>", "−" + won(r.cardCredit), { minus: true });
    }
    if (r.refund > 0) {
      html += rowHtml("환급 예상 세액", won(r.refund), { cls: "total" });
    } else {
      html += rowHtml("납부할 세액", won(r.payable), { cls: "total" });
    }
    el.detailRows.innerHTML = html;

    el.detailNote.textContent = "일반과세자는 1기(1.1~6.30)는 7.1~7.25, 2기(7.1~12.31)는 다음 해 1.1~1.25에 확정신고·납부합니다. 금액은 원 단위 반올림으로 실제 신고서(10원 미만 절사)와 1~9원 차이가 날 수 있습니다. 실제 세액은 세액공제·감면·매입세액 불공제 등에 따라 달라질 수 있으므로 홈택스 또는 세무사 확인을 권장합니다.";

    if (r.refund > 0) {
      renderStack("매입세액 공제 구성", "매입세액이 매출세액보다 커서 차액이 환급 예상액이 됩니다(발행세액공제는 반영하지 않음).", [
        { label: "매출세액 상계", amount: r.outputTax, color: COLORS.input },
        { label: "환급 예상", amount: r.refund, color: COLORS.refund }
      ]);
    } else if (r.outputTax > 0) {
      renderStack("매출세액의 쓰임", "매출세액을 100%로 봤을 때 매입세액 공제·발행세액공제를 빼고 남은 납부세액의 비율입니다.", [
        { label: "납부세액", amount: r.payable, color: COLORS.payable },
        { label: "매입세액 공제", amount: Math.min(r.inputTax, r.outputTax), color: COLORS.input },
        { label: "발행세액공제", amount: r.cardCredit, color: COLORS.card }
      ]);
    } else {
      emptyStack("매출세액이 0원입니다.");
    }

    last = { tab: "vat", mode: "general", opts: readGeneralOpts(), r: r };
  }

  /* ---------- 간이과세 렌더 ---------- */
  function renderSimplified() {
    var o = readSimplifiedOpts();
    var ind = vaIndustry(currentIndustry());
    var r = simplifiedVat(o);

    el.vaRateHint.textContent = "부가가치율 " + Math.round(r.vaRate * 100) + "% · 실질세율 " + MT.pct(r.vaRate * 10, 1);
    el.simpSalesHint.textContent = "공급대가(부가세 포함) " + won(r.supplyTotal);
    el.simpCardHint.textContent = r.cardCredit > 0 ? "발행세액공제 " + won(r.cardCredit) : "공제 0원";

    el.kicker.textContent = "납부할 부가가치세";
    el.amountOut.textContent = fmt(r.payable);
    el.caption.textContent = "연 공급대가 " + won(r.supplyTotal) + " · " + ind.short + "(부가가치율 " + Math.round(r.vaRate * 100) + "%) · 매입 " + won(r.purchaseTotal);

    if (r.exempt) setBadge("납부의무 면제", "ok");
    else if (r.overThreshold) setBadge("일반과세 전환 대상", "danger");
    else if (r.cardCredit > 0) setBadge("발행세액공제 반영", "");
    else setBadge("", "");

    var burden = r.supplyTotal > 0 ? r.payable / r.supplyTotal * 100 : 0;
    setStats([
      { k: "산출 매출세액", v: won(r.outputTax) },
      { k: "매입세액 공제", v: won(r.purchaseCreditApplied) },
      { k: "발행세액공제", v: won(r.cardCredit) },
      { k: "공급대가 대비 부담률", v: MT.pct(burden, 2) }
    ]);

    var alerts = "";
    if (r.exempt) {
      alerts += '<div class="alert ok">납부의무 면제 — 연 공급대가가 4,800만 원 미만이면 부가가치세 납부의무가 면제됩니다. (신규 개업·휴업·폐업·유형전환 사업자는 12개월로 환산해 판단)</div>';
    } else if (r.overThreshold) {
      alerts += '<div class="alert danger">일반과세 전환 대상 — 직전 연도 공급대가가 1억 400만 원 이상이면 다음 해 7월 1일부터 일반과세자로 전환됩니다. (부동산임대업·과세유흥장소는 4,800만 원 기준)</div>';
    } else if (r.invoiceRequired) {
      alerts += '<div class="alert warn">세금계산서 발급의무 — 직전 연도 공급대가가 4,800만 원 이상이면 다음 해 7월 1일부터 그다음 해 6월 30일까지 세금계산서를 발급해야 합니다.</div>';
    } else {
      alerts += '<div class="alert warn">영수증 발급 대상 — 직전 연도 공급대가가 4,800만 원 미만이면 세금계산서 대신 영수증을 발급합니다.</div>';
    }
    if (currentIndustry() === "professional") {
      alerts += '<div class="alert warn">부동산임대업·과세유흥장소는 간이과세 기준이 4,800만 원 미만이고, 도매업·전문직(변호사·세무사·의사 등) 등은 매출과 관계없이 간이과세 대상에서 빠집니다.</div>';
    }
    el.calcAlert.innerHTML = alerts;

    var html = "";
    html += rowHtml("연 공급대가 <small>부가세 포함</small>", won(r.supplyTotal));
    html += rowHtml("업종 부가가치율 <small>" + ind.short + "</small>", Math.round(r.vaRate * 100) + "%");
    html += rowHtml("매출세액 <small>공급대가 × " + Math.round(r.vaRate * 100) + "% × 10%</small>", won(r.outputTax));
    html += rowHtml("매입세액 공제 <small>매입 공급대가 × 0.5%</small>", (r.purchaseCreditApplied > 0 ? "−" : "") + won(r.purchaseCreditApplied), { minus: r.purchaseCreditApplied > 0 });
    if (r.cardCredit > 0) {
      html += rowHtml("신용카드·현금영수증 발행세액공제 <small>결제금액의 1.3% · 연 1,000만 원 한도</small>", "−" + won(r.cardCredit), { minus: true });
    }
    html += rowHtml("납부할 세액", won(r.payable), { cls: "total" });
    el.detailRows.innerHTML = html;

    el.detailNote.textContent = "간이과세자는 1.1~12.31을 다음 해 1.1~1.25에 한 번 신고·납부합니다. 업종별 부가가치율은 부가가치세법 시행령 제111조 제2항의 표를 따랐고, 실제 업종 구분은 국세청 표준산업분류와 사업 실태에 따라 달라집니다. 매입세액 공제·발행세액공제는 낼 세액을 넘는 부분이 없고 환급도 없습니다. 실제 세액은 세액공제·감면·업종코드에 따라 달라질 수 있으므로 홈택스 또는 세무사 확인을 권장합니다.";

    if (r.exempt) {
      emptyStack("납부의무 면제(공급대가 4,800만 원 미만)로 납부할 세액이 없습니다.");
    } else if (r.outputTax > 0) {
      renderStack("산출 매출세액의 쓰임", "산출 매출세액을 100%로 봤을 때 매입세액 공제·발행세액공제를 빼고 남은 납부세액의 비율입니다.", [
        { label: "납부세액", amount: r.payable, color: COLORS.payable },
        { label: "매입세액 공제", amount: r.purchaseCreditApplied, color: COLORS.input },
        { label: "발행세액공제", amount: r.cardCredit, color: COLORS.card }
      ]);
    } else {
      emptyStack("산출 매출세액이 0원입니다.");
    }

    /* 일반과세 vs 간이과세 비교 */
    var cmp = compareVat(o);
    if (cmp) {
      el.comparePanel.hidden = false;
      var cHtml = "";
      cHtml += rowHtml("일반과세자 납부세액 <small>매출세액 " + fmt(cmp.general.salesVat) + " − 매입세액 " + fmt(cmp.general.purchaseVat) + " − 발행공제 " + fmt(cmp.general.cardCredit) + "</small>", won(cmp.general.payable) + (cmp.general.refund > 0 ? ' <small>+ 환급 ' + fmt(cmp.general.refund) + "원</small>" : ""));
      cHtml += rowHtml("간이과세자 납부세액 <small>매출세액 " + fmt(cmp.simplified.outputTax) + " − 매입공제 " + fmt(cmp.simplified.purchaseCredit) + " − 발행공제 " + fmt(cmp.simplified.cardCredit) + "</small>", won(cmp.simplified.payable));
      if (cmp.diff > 0) {
        cHtml += rowHtml("차이 <small>간이과세가 적음</small>", won(cmp.diff), { cls: "total" });
      } else if (cmp.diff < 0) {
        cHtml += rowHtml("차이 <small>일반과세가 적음</small>", won(-cmp.diff), { cls: "total" });
      } else {
        cHtml += rowHtml("차이", "같음", { cls: "total" });
      }
      el.compareRows.innerHTML = cHtml;
      el.compareNote.textContent = "입력한 매입액에 세금계산서를 받았다고 가정하고, 신용카드·현금영수증 발행세액공제를 같이 반영해 비교했습니다. 일반과세자는 매입세액 환급이 가능하고 세금계산서를 발급할 수 있으며, 간이과세자는 신고가 간편하고 부담이 낮은 대신 환급이 없고 직전 연도 공급대가 4,800만 원 미만이면 세금계산서를 발급할 수 없습니다. 매입이 많거나 거래처가 세금계산서를 요구하면 일반과세가 유리할 수 있습니다.";
    } else {
      el.comparePanel.hidden = true;
      el.compareRows.innerHTML = "";
    }

    last = { tab: "vat", mode: "simplified", opts: o, r: r, cmp: cmp, ind: ind };
  }

  /* ---------- 공급가액↔합계금액 역산 렌더 ---------- */
  function renderReverse() {
    var dir = currentRevDir();
    var r = reverseVat({ direction: dir, amount: toAmount(el.revAmount.value) });

    el.revHint.textContent = dir === "supply" ? "공급가액 → 합계금액" : "합계금액 → 공급가액";
    el.revAmountLabel.textContent = dir === "supply" ? "공급가액 (부가세 별도)" : "합계금액 (부가세 포함)";
    el.revAmountHint.textContent = dir === "supply" ? "합계금액 = 공급가액 × 1.1" : "공급가액 = 합계금액 ÷ 1.1";

    el.kicker.textContent = dir === "supply" ? "합계금액 (부가세 포함)" : "공급가액 (부가세 별도)";
    el.amountOut.textContent = fmt(dir === "supply" ? r.total : r.supply);
    el.caption.textContent = dir === "supply"
      ? "공급가액 " + won(r.supply) + " + 부가세 " + won(r.vat) + " = 합계금액 " + won(r.total)
      : "합계금액 " + won(r.total) + " − 부가세 " + won(r.vat) + " = 공급가액 " + won(r.supply);
    setBadge("부가세율 10%", "");

    var vatShare = r.total > 0 ? r.vat / r.total * 100 : 0;
    setStats([
      { k: "공급가액", v: won(r.supply) },
      { k: "부가가치세", v: won(r.vat) },
      { k: "합계금액", v: won(r.total) },
      { k: "합계금액 중 부가세", v: MT.pct(vatShare, 1) }
    ]);

    el.calcAlert.innerHTML = "";
    var html = "";
    if (dir === "supply") {
      html += rowHtml("공급가액 <small>부가세 별도</small>", won(r.supply));
      html += rowHtml("부가가치세 <small>공급가액 × 10%</small>", won(r.vat));
      html += rowHtml("합계금액 <small>부가세 포함</small>", won(r.total), { cls: "total" });
    } else {
      html += rowHtml("합계금액 <small>부가세 포함</small>", won(r.total));
      html += rowHtml("공급가액 <small>합계금액 ÷ 1.1</small>", won(r.supply));
      html += rowHtml("부가가치세 <small>합계금액 − 공급가액</small>", won(r.vat), { cls: "subtotal" });
    }
    el.detailRows.innerHTML = html;
    el.detailNote.textContent = "합계금액 = 공급가액 × 1.1, 공급가액 = 합계금액 ÷ 1.1입니다. 세금계산서·영수증에 적는 공급가액과 부가가치세를 나눌 때 씁니다. 원 단위 반올림이라 실제 발행 금액과 1~9원 차이가 날 수 있습니다.";

    renderStack("합계금액 구성", "합계금액(부가세 포함)을 100%로 봤을 때 공급가액과 부가가치세의 비율입니다.", [
      { label: "공급가액", amount: r.supply, color: COLORS.supply },
      { label: "부가가치세", amount: r.vat, color: COLORS.vat }
    ]);

    last = { tab: "vat", mode: "reverse", opts: { direction: dir, amount: r.amount }, r: r };
  }

  /* ---------- 종합소득세 렌더 ---------- */
  function renderIncome() {
    var o = readIncomeOpts();
    var r = incomeTax(o);
    var mode = r.expenseMode;

    el.expHint.textContent = "필요경비 " + won(r.expense) +
      (mode === "rate" ? " (" + String(Number(r.expenseRate.toFixed(2))) + "%)" : " (직접 입력)");
    el.expRateHint.textContent = "필요경비 " + won(r.expense);
    el.familyCountHint.textContent = "기본공제 " + won(r.basicDeduction);
    el.standardCreditHint.textContent = r.standardCreditMax > 0 ? "최대 " + won(r.standardCreditMax) : "적용 안 함";
    el.otherDeductionHint.textContent = r.otherDeduction > 0 ? "공제 " + won(r.otherDeduction) : "0원";
    el.revenueHint.textContent = r.revenue > 0 ? "부가세 별도 매출 " + won(r.revenue) : "매출을 입력하세요";
    el.prepaidAuto.textContent = "매출의 3.3% 자동";

    el.expRateField.hidden = mode !== "rate";
    el.expAmountField.hidden = mode !== "amount";

    el.kicker.textContent = r.refund > 0 ? "예상 환급세액" : "예상 납부세액";
    el.amountOut.textContent = fmt(r.refund > 0 ? r.refund : r.due);

    var cap = "연 매출 " + won(r.revenue) + " · 필요경비 " + won(r.expense) + (mode === "rate" ? "(" + String(Number(r.expenseRate.toFixed(2))) + "%)" : "(직접 입력)") +
      " · 과세표준 " + won(r.taxBase) + " · 기본공제 " + r.familyCount + "명";
    el.caption.textContent = cap;

    if (r.refund > 0) setBadge("환급 예상", "ok");
    else if (r.totalTax === 0) setBadge("낼 세금 없음", "ok");
    else if (r.prepaid > 0) setBadge("기납부세액 차감", "");
    else setBadge("", "");

    setStats([
      { k: "과세표준", v: won(r.taxBase) },
      { k: "산출세액", v: won(r.grossTax) },
      { k: "총 세액(국세+지방세)", v: won(r.totalTax) },
      { k: "실효세율", v: MT.pct(r.effectiveRate, 1) }
    ]);

    el.calcAlert.innerHTML = "";

    var html = "";
    html += rowHtml("연 매출 <small>총수입금액</small>", won(r.revenue));
    html += rowHtml("− 필요경비 <small>" + (mode === "rate" ? "경비율 " + String(Number(r.expenseRate.toFixed(2))) + "%" : "직접 입력") + "</small>", "−" + won(r.expense), { minus: r.expense > 0 });
    html += rowHtml("사업소득금액", won(r.businessIncome), { cls: "subtotal" });
    html += rowHtml("− 기본공제 <small>" + r.familyCount + "명 × 150만 원</small>", "−" + won(r.basicDeduction), { minus: r.basicDeduction > 0 });
    if (r.otherDeduction > 0) {
      html += rowHtml("− 기타 소득공제", "−" + won(r.otherDeduction), { minus: true });
    }
    html += rowHtml("과세표준 <small>소득금액 − 소득공제</small>", won(r.taxBase), { cls: "subtotal" });
    html += rowHtml("산출세액 <small>세율 " + Math.round(r.taxRate * 100) + "% · 누진공제 " + won(r.taxDeduction) + "</small>", won(r.grossTax));
    if (r.standardCredit > 0) {
      html += rowHtml("− 표준세액공제 <small>" + (r.standardCreditKey === "sincere" ? "성실사업자 12만 원" : "사업소득 7만 원") + "</small>", "−" + won(r.standardCredit), { minus: true });
    }
    html += rowHtml("결정세액 <small>국세</small>", won(r.determinedTax), { cls: "subtotal" });
    html += rowHtml("+ 개인지방소득세 <small>결정세액 × 10%</small>", won(r.localTax));
    html += rowHtml("총 납부세액 <small>국세 + 지방세</small>", won(r.totalTax), { cls: "subtotal" });
    if (r.prepaid > 0) {
      html += rowHtml("− 기납부세액 <small>원천징수 등</small>", "−" + won(r.prepaid), { minus: true });
    }
    if (r.refund > 0) {
      html += rowHtml("환급 예상 세액", won(r.refund), { cls: "total" });
    } else {
      html += rowHtml("납부할 세액", won(r.due), { cls: "total" });
    }
    el.detailRows.innerHTML = html;

    el.detailNote.textContent = "2026년 귀속 소득(2027년 5월 확정신고) 기준으로 사업소득만 있는 1거주자를 가정했습니다. 의료비·교육비·기부금·연금계좌 세액공제, 자녀세액공제, 추가 인적공제(경로우대·장애인 등), 중간예납·가산세는 반영하지 않았습니다. 실제 세액은 세액공제·감면·업종코드에 따라 달라질 수 있으므로 홈택스 또는 세무사 확인을 권장합니다.";

    if (r.businessIncome > 0) {
      var afterTax = Math.max(0, r.businessIncome - r.totalTax);
      renderStack("사업소득금액 구성", "사업소득금액(매출 − 필요경비)을 100%로 봤을 때 국세·지방세와 세후 소득의 비율입니다.", [
        { label: "세후 소득", amount: afterTax, color: COLORS.netIncome },
        { label: "결정세액(국세)", amount: r.determinedTax, color: COLORS.determined },
        { label: "지방소득세", amount: r.localTax, color: COLORS.local }
      ]);
    } else {
      emptyStack("사업소득금액이 0원입니다.");
    }

    /* 구간별 누진세율 적용 */
    var totalSliceTax = r.grossTax;
    if (r.taxBase > 0 && r.slices.length > 0) {
      var listHtml = "";
      for (var i = 0; i < r.slices.length; i++) {
        var s = r.slices[i];
        var share = totalSliceTax > 0 ? s.tax / totalSliceTax * 100 : 0;
        listHtml += '<div class="ded-item">' +
          '<div class="ded-head"><span class="ded-name">' + BRACKETS[s.index].label + " <small>" + Math.round(s.rate * 100) + "% · " + won(s.amount) + "</small></span>" +
          '<span class="ded-amt">' + won(s.tax) + "</span></div>" +
          '<div class="bar"><i style="width:' + share.toFixed(1) + "%;background:" + COLORS.bracket[s.index] + '"></i></div>' +
          "</div>";
      }
      el.bracketList.innerHTML = listHtml;
      var bHtml = "";
      bHtml += rowHtml("과세표준 구간", r.bracketLabel + " <small>세율 " + Math.round(r.taxRate * 100) + "%</small>");
      bHtml += rowHtml("누진공제", won(r.taxDeduction));
      bHtml += rowHtml("산출세액", won(r.grossTax) + " <small>구간별 합계</small>", { cls: "subtotal" });
      el.bracketRows.innerHTML = bHtml;
      el.bracketNote.textContent = "산출세액 = 과세표준 × " + Math.round(r.taxRate * 100) + "% − " + won(r.taxDeduction) + " = " + won(r.grossTax) + ". 세율은 과세표준 전체가 아니라 구간별로 나눠 적용합니다.";
    } else {
      el.bracketList.innerHTML = '<p class="note" style="margin-top:0">과세표준이 0원이라 적용되는 세율 구간이 없습니다.</p>';
      el.bracketRows.innerHTML = "";
      el.bracketNote.textContent = "";
    }
    el.bracketPanel.hidden = false;

    last = { tab: "income", opts: o, r: r };
  }

  /* ---------- 전체 렌더 ---------- */
  function render() {
    var tab = currentTab();
    el.panelVat.hidden = tab !== "vat";
    el.panelIncome.hidden = tab !== "income";
    el.vatRefPanel.hidden = tab !== "vat";
    el.itRefPanel.hidden = tab !== "income";
    el.comparePanel.hidden = true;
    el.bracketPanel.hidden = true;

    if (tab === "vat") {
      var mode = currentVatMode();
      el.genFields.hidden = mode !== "general";
      el.simpFields.hidden = mode !== "simplified";
      el.revFields.hidden = mode !== "reverse";
      if (mode === "general") renderGeneral();
      else if (mode === "simplified") renderSimplified();
      else renderReverse();
    } else {
      renderIncome();
    }
  }

  /* ---------- 복사 문구 ---------- */
  function copyText() {
    if (!last) return "";
    var lines = [];
    if (last.tab === "vat" && last.mode === "general") {
      var g = last.r;
      lines.push("[머니툴킷] 부가가치세 계산 (일반과세 · 2026년 기준)");
      lines.push("기준: " + (g.basis === "total" ? "합계금액(부가세 포함)" : "공급가액(부가세 별도)"));
      lines.push("매출: 공급가액 " + won(g.salesSupply) + " · 매출세액 " + won(g.outputTax) + " · 합계금액 " + won(g.salesTotal));
      lines.push("매입: 공급가액 " + won(g.purchaseSupply) + " · 매입세액 " + won(g.purchaseVat));
      if (g.cardCredit > 0) lines.push("신용카드·현금영수증 발행세액공제: " + won(g.cardCredit));
      lines.push(g.refund > 0 ? "환급 예상 세액: " + won(g.refund) : "납부할 세액: " + won(g.payable));
      lines.push("· 일반과세 신고기한: 1기 7.1~7.25, 2기 다음 해 1.1~1.25");
    } else if (last.tab === "vat" && last.mode === "simplified") {
      var s = last.r;
      lines.push("[머니툴킷] 부가가치세 계산 (간이과세 · 2026년 기준)");
      lines.push("연 공급대가(부가세 포함): " + won(s.supplyTotal) + " · 업종: " + last.ind.label + " (부가가치율 " + Math.round(s.vaRate * 100) + "%)");
      lines.push("매출세액: " + won(s.outputTax) + " (공급대가 × " + Math.round(s.vaRate * 100) + "% × 10%)");
      lines.push("매입세액 공제: " + won(s.purchaseCreditApplied) + " (매입 공급대가 × 0.5%)");
      if (s.cardCredit > 0) lines.push("신용카드·현금영수증 발행세액공제: " + won(s.cardCredit));
      lines.push("납부할 세액: " + won(s.payable) + (s.exempt ? " (납부의무 면제)" : ""));
      if (s.overThreshold) lines.push("· 직전 연도 공급대가 1억 400만 원 이상 — 다음 해 7월 1일부터 일반과세 전환 대상");
      else if (s.invoiceRequired) lines.push("· 직전 연도 공급대가 4,800만 원 이상 — 세금계산서 발급의무 대상");
      else lines.push("· 직전 연도 공급대가 4,800만 원 미만 — 영수증 발급 대상");
      if (last.cmp) {
        lines.push("· 일반과세자 가정 시 납부세액: " + won(last.cmp.general.payable) + " / 간이과세: " + won(last.cmp.simplified.payable));
      }
    } else if (last.tab === "vat" && last.mode === "reverse") {
      var v = last.r;
      lines.push("[머니툴킷] 공급가액 ↔ 합계금액 역산 (부가세 10%)");
      lines.push("공급가액: " + won(v.supply));
      lines.push("부가가치세: " + won(v.vat));
      lines.push("합계금액(부가세 포함): " + won(v.total));
    } else if (last.tab === "income") {
      var t = last.r;
      lines.push("[머니툴킷] 종합소득세 간이 계산 (2026년 귀속)");
      lines.push("연 매출: " + won(t.revenue));
      lines.push("필요경비: " + won(t.expense) + (t.expenseMode === "rate" ? " (경비율 " + String(Number(t.expenseRate.toFixed(2))) + "%)" : " (직접 입력)"));
      lines.push("사업소득금액: " + won(t.businessIncome));
      lines.push("소득공제: 기본공제 " + t.familyCount + "명 " + won(t.basicDeduction) + (t.otherDeduction > 0 ? " + 기타 " + won(t.otherDeduction) : ""));
      lines.push("과세표준: " + won(t.taxBase) + " → " + t.bracketLabel + " · 세율 " + Math.round(t.taxRate * 100) + "%");
      lines.push("산출세액: " + won(t.grossTax));
      lines.push("표준세액공제: " + won(t.standardCredit));
      lines.push("결정세액(국세): " + won(t.determinedTax));
      lines.push("개인지방소득세: " + won(t.localTax));
      lines.push("총 납부세액: " + won(t.totalTax));
      if (t.prepaid > 0) lines.push("기납부세액: " + won(t.prepaid));
      lines.push(t.refund > 0 ? "환급 예상 세액: " + won(t.refund) : "납부할 세액: " + won(t.due));
      lines.push("실효세율: " + MT.pct(t.effectiveRate, 1) + " (사업소득금액 대비)");
    }
    lines.push("· 계산 결과는 참고용입니다. 실제 신고 세액은 세액공제·감면·업종코드에 따라 달라질 수 있으므로 홈택스 또는 세무사 확인을 권장합니다.");
    return lines.join("\n");
  }
  MT.VT.copyText = copyText;

  /* ---------- 이벤트 ---------- */
  [el.tabVat, el.tabIncome].forEach(function (r) {
    r.addEventListener("change", function () { render(); });
  });
  [el.vatGeneral, el.vatSimplified, el.vatReverse].forEach(function (r) {
    r.addEventListener("change", function () { render(); });
  });
  [el.basisSupply, el.basisTotal, el.revSupply, el.revTotal, el.expRateMode, el.expAmountMode].forEach(function (r) {
    r.addEventListener("change", function () { render(); });
  });

  [el.sales, el.purchases, el.vatCard, el.simpSales, el.simpPurchases, el.simpCard,
   el.revAmount, el.revenue, el.expenseRate, el.expenseAmount, el.prepaid, el.otherDeduction].forEach(function (inp) {
    if (!inp) return;
    inp.addEventListener("input", function () { render(); });
  });

  [el.vaIndustry, el.familyCount, el.standardCredit].forEach(function (sel) {
    if (!sel) return;
    sel.addEventListener("change", function () { render(); });
  });

  /* 금액 입력 blur 시 콤마 서식 (data-money 공용 처리 보완) */
  [el.sales, el.purchases, el.vatCard, el.simpSales, el.simpPurchases, el.simpCard,
   el.revAmount, el.revenue, el.expenseAmount, el.prepaid, el.otherDeduction].forEach(function (inp) {
    if (!inp) return;
    inp.addEventListener("blur", function () {
      inp.value = toAmount(inp.value).toLocaleString("ko-KR");
      render();
    });
  });

  /* 경비율 칩 (소수점 포함) */
  MT.$$("[data-rate]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      el.expenseRate.value = btn.getAttribute("data-rate");
      render();
      MT.toast("경비율 " + btn.getAttribute("data-rate") + "%로 계산했어요");
    });
  });

  /* 기납부세액 자동 3.3% */
  if (el.prepaidAuto) {
    el.prepaidAuto.addEventListener("click", function () {
      var rev = toAmount(el.revenue.value);
      var v = Math.round(rev * 0.033);
      el.prepaid.value = v.toLocaleString("ko-KR");
      render();
      MT.toast("매출의 3.3%(" + won(v) + ")를 기납부세액으로 넣었어요");
    });
  }

  el.copyBtn.addEventListener("click", function () { MT.copy(copyText()); });

  el.resetBtn.addEventListener("click", function () {
    el.tabVat.checked = true;
    el.vatGeneral.checked = true;
    el.basisSupply.checked = true;
    el.sales.value = DEFAULTS.sales.toLocaleString("ko-KR");
    el.purchases.value = DEFAULTS.purchases.toLocaleString("ko-KR");
    el.vatCard.value = DEFAULTS.vatCard.toLocaleString("ko-KR");
    el.vaIndustry.value = DEFAULTS.industry;
    el.simpSales.value = DEFAULTS.simpSales.toLocaleString("ko-KR");
    el.simpPurchases.value = DEFAULTS.simpPurchases.toLocaleString("ko-KR");
    el.simpCard.value = DEFAULTS.simpCard.toLocaleString("ko-KR");
    el.revSupply.checked = true;
    el.revAmount.value = DEFAULTS.revAmount.toLocaleString("ko-KR");
    el.revenue.value = DEFAULTS.revenue.toLocaleString("ko-KR");
    el.expRateMode.checked = true;
    el.expenseRate.value = String(DEFAULTS.expenseRate);
    el.expenseAmount.value = DEFAULTS.expenseAmount.toLocaleString("ko-KR");
    el.familyCount.value = String(DEFAULTS.family);
    el.standardCredit.value = DEFAULTS.standardCredit;
    el.prepaid.value = DEFAULTS.prepaid.toLocaleString("ko-KR");
    el.otherDeduction.value = DEFAULTS.otherDeduction.toLocaleString("ko-KR");
    render();
    MT.toast("처음 상태로 돌렸어요");
  });

  /* ---------- 시작 ---------- */
  el.tabVat.checked = true;
  el.vatGeneral.checked = true;
  el.basisSupply.checked = true;
  el.sales.value = DEFAULTS.sales.toLocaleString("ko-KR");
  el.purchases.value = DEFAULTS.purchases.toLocaleString("ko-KR");
  el.vatCard.value = DEFAULTS.vatCard.toLocaleString("ko-KR");
  el.vaIndustry.value = DEFAULTS.industry;
  el.simpSales.value = DEFAULTS.simpSales.toLocaleString("ko-KR");
  el.simpPurchases.value = DEFAULTS.simpPurchases.toLocaleString("ko-KR");
  el.simpCard.value = DEFAULTS.simpCard.toLocaleString("ko-KR");
  el.revSupply.checked = true;
  el.revAmount.value = DEFAULTS.revAmount.toLocaleString("ko-KR");
  el.revenue.value = DEFAULTS.revenue.toLocaleString("ko-KR");
  el.expRateMode.checked = true;
  el.expenseRate.value = String(DEFAULTS.expenseRate);
  el.expenseAmount.value = DEFAULTS.expenseAmount.toLocaleString("ko-KR");
  el.familyCount.value = String(DEFAULTS.family);
  el.standardCredit.value = DEFAULTS.standardCredit;
  el.prepaid.value = DEFAULTS.prepaid.toLocaleString("ko-KR");
  el.otherDeduction.value = DEFAULTS.otherDeduction.toLocaleString("ko-KR");
  render();
})();
