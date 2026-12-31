/*
 * BELLOM 생활 계산기 허브 — 계산 핵심 로직 (순수 함수)
 * 브라우저에서는 window.BellomCalc, Node.js에서는 module.exports로 사용합니다.
 * 기준일: 2026년 12월 · 모든 계산은 사용자 브라우저 안에서만 실행됩니다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BellomCalc = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var WON_PER_MAN = 10000; // 1만원 = 10,000원

  // ─────────────────────────────────────────────────────────────
  // ① 2026 연말정산 카드·현금영수증 소득공제
  //    근거: 조세특례제한법 제126조의2 (2026년 귀속, 2026.12 기준)
  // ─────────────────────────────────────────────────────────────
  var CARD = {
    thresholdRate: 0.25, // 총급여 25% 초과분부터 공제
    creditRate: 0.15,    // 신용카드 15%
    debitRate: 0.30      // 체크카드·현금영수증(직불·선불 포함) 30%
  };

  /**
   * 2026년 개정 기본 한도 (원)
   * - 총급여 7천만원 이하: 자녀등 0명 300만 / 1명 350만 / 2명 이상 400만
   * - 총급여 7천만원 초과: 자녀등 0명 250만 / 1명 275만 / 2명 이상 300만
   */
  function cardBaseLimitWon(grossSalaryMan, children) {
    var low = grossSalaryMan <= 7000;
    var kids = Math.floor(Math.max(0, Number(children) || 0));
    if (low) {
      if (kids >= 2) return 4000000;
      if (kids === 1) return 3500000;
      return 3000000;
    }
    if (kids >= 2) return 3000000;
    if (kids === 1) return 2750000;
    return 2500000;
  }

  /**
   * 총급여에서 근로소득공제(소득세법 제47조)와 본인·자녀 기본공제(1인 150만원)만 뺀
   * 추정 과세표준(만원). 국민연금·건강보험료 공제 등은 반영하지 않은 근사치입니다.
   */
  function estimateTaxableIncomeMan(grossSalaryMan, children) {
    var gross = Math.max(0, Number(grossSalaryMan) || 0);
    var kids = Math.floor(Math.max(0, Number(children) || 0));
    var laborDeduction;
    if (gross <= 500) {
      laborDeduction = gross * 0.7;
    } else if (gross <= 1500) {
      laborDeduction = 350 + (gross - 500) * 0.4;
    } else if (gross <= 4500) {
      laborDeduction = 750 + (gross - 1500) * 0.15;
    } else if (gross <= 10000) {
      laborDeduction = 1200 + (gross - 4500) * 0.05;
    } else {
      laborDeduction = Math.min(2000, 1475 + (gross - 10000) * 0.02);
    }
    var basicDeduction = 150 * (1 + kids); // 본인 + 자녀 기본공제
    return Math.max(0, gross - laborDeduction - basicDeduction);
  }

  /**
   * 추정 과세표준 구간으로 보는 근사 한계세율 (소득세법 제55조)
   */
  function marginalRateForSalary(grossSalaryMan, children) {
    var taxable = estimateTaxableIncomeMan(grossSalaryMan, children);
    if (taxable <= 1400) return 0.06;
    if (taxable <= 5000) return 0.15;
    if (taxable <= 8800) return 0.24;
    if (taxable <= 15000) return 0.35;
    if (taxable <= 30000) return 0.38;
    if (taxable <= 50000) return 0.40;
    if (taxable <= 100000) return 0.42;
    return 0.45;
  }

  /**
   * @param {{grossSalary:number, credit:number, debit:number, children:number}} input  금액 단위: 만원
   */
  function calcCardDeduction(input) {
    input = input || {};
    var gross = Math.max(0, Number(input.grossSalary) || 0); // 만원
    var credit = Math.max(0, Number(input.credit) || 0);     // 만원
    var debit = Math.max(0, Number(input.debit) || 0);       // 만원
    var children = Math.max(0, Math.floor(Number(input.children) || 0));

    var threshold = gross * CARD.thresholdRate; // 만원
    var totalUse = credit + debit;

    // 25% 문턱은 공제율이 낮은 신용카드 사용분부터 채워지는 것으로 계산
    var creditAboveThreshold = Math.max(0, credit - threshold);
    var thresholdLeftAfterCredit = Math.max(0, threshold - Math.min(credit, threshold));
    var debitAboveThreshold = Math.max(0, debit - thresholdLeftAfterCredit);

    var creditDeductionWon = Math.round(creditAboveThreshold * CARD.creditRate * WON_PER_MAN);
    var debitDeductionWon = Math.round(debitAboveThreshold * CARD.debitRate * WON_PER_MAN);
    var rawDeductionWon = creditDeductionWon + debitDeductionWon;

    var baseLimitWon = cardBaseLimitWon(gross, children);
    var deductionWon = Math.min(rawDeductionWon, baseLimitWon);
    var marginalRate = marginalRateForSalary(gross, children);
    // 소득공제 1원당 절세액 = 한계세율 × (1 + 지방소득세 10%)
    var taxSavingWon = Math.round(deductionWon * marginalRate * 1.1);

    return {
      grossSalaryMan: gross,
      creditMan: credit,
      debitMan: debit,
      children: children,
      thresholdWon: Math.round(threshold * WON_PER_MAN),
      totalUseWon: Math.round(totalUse * WON_PER_MAN),
      excessUseWon: Math.max(0, Math.round((totalUse - threshold) * WON_PER_MAN)),
      shortfallToThresholdWon: Math.max(0, Math.round((threshold - totalUse) * WON_PER_MAN)),
      creditDeductionWon: creditDeductionWon,
      debitDeductionWon: debitDeductionWon,
      rawDeductionWon: rawDeductionWon,
      baseLimitWon: baseLimitWon,
      deductionWon: deductionWon,
      capped: rawDeductionWon > baseLimitWon,
      capOverflowWon: Math.max(0, rawDeductionWon - baseLimitWon),
      headroomWon: Math.max(0, baseLimitWon - deductionWon),
      marginalRate: marginalRate,
      taxSavingWon: taxSavingWon,
      eligible: rawDeductionWon > 0
    };
  }

  // ─────────────────────────────────────────────────────────────
  // ② 우리 집 육아·출산 지원금 (2026년 기준)
  //    부모급여: 0세 월 100만원 · 1세 월 50만원 (만 2세 미만, 0~23개월)
  //    첫만남이용권: 첫째 200만원 · 둘째 이상 300만원 (1회, 국민행복카드 바우처)
  //    아동수당: 만 9세 미만(0~107개월) 월 10만원(기본, 수도권) × 자녀 수
  // ─────────────────────────────────────────────────────────────
  var FAMILY = {
    parentBenefit0: 1000000,
    parentBenefit1: 500000,
    parentBenefitMonths: 24,
    childAllowanceMonthly: 100000,
    childAllowanceMaxAgeMonths: 108,
    firstMeetingFirst: 2000000,
    firstMeetingSecondPlus: 3000000
  };

  /** 출생 후 monthIndex번째 달(0 = 0개월)의 부모급여 월액 */
  function parentBenefitForMonth(monthIndex) {
    if (monthIndex < 0 || monthIndex >= FAMILY.parentBenefitMonths) return 0;
    return monthIndex < 12 ? FAMILY.parentBenefit0 : FAMILY.parentBenefit1;
  }

  /**
   * @param {{children:number, expected:boolean, ageMonths:number, childOrder:'first'|'secondPlus'}} input
   *   children: 만 9세 미만 자녀 수(출산 예정 아이 포함)
   *   expected: 출산 예정 여부
   *   ageMonths: 막내 나이(개월). expected=true이면 무시
   *   childOrder: 막내(또는 출산 예정 아이)가 첫째인지 둘째 이상인지
   */
  function calcFamilySupport(input) {
    input = input || {};
    var children = Math.max(1, Math.floor(Number(input.children) || 1));
    var expected = !!input.expected;
    var ageMonths = expected ? -1 : Math.max(0, Math.floor(Number(input.ageMonths) || 0));
    var order = input.childOrder === 'first' ? 'first' : 'secondPlus';

    var firstMeetingWon = order === 'first'
      ? FAMILY.firstMeetingFirst
      : FAMILY.firstMeetingSecondPlus;

    var fullParentBenefitWon =
      12 * FAMILY.parentBenefit0 + 12 * FAMILY.parentBenefit1; // 1,800만원

    var remainingParentBenefitWon = 0;
    var paidParentBenefitWon = 0;
    var currentMonthlyParentBenefitWon = 0;
    var monthsRemaining = 0;

    if (expected) {
      remainingParentBenefitWon = fullParentBenefitWon;
      paidParentBenefitWon = 0;
      currentMonthlyParentBenefitWon = FAMILY.parentBenefit0; // 출생 후 첫 달(0세)
      monthsRemaining = 24;
    } else if (ageMonths < 24) {
      for (var m = ageMonths; m < 24; m++) {
        remainingParentBenefitWon += parentBenefitForMonth(m);
      }
      paidParentBenefitWon = fullParentBenefitWon - remainingParentBenefitWon;
      currentMonthlyParentBenefitWon = parentBenefitForMonth(ageMonths);
      monthsRemaining = 24 - ageMonths;
    }

    var childAllowanceEligible = expected || ageMonths < FAMILY.childAllowanceMaxAgeMonths;
    var childAllowanceMonthlyWon = childAllowanceEligible
      ? children * FAMILY.childAllowanceMonthly
      : 0;
    var childAllowance24Won = childAllowanceMonthlyWon * 24;
    var childAllowanceAnnualWon = childAllowanceMonthlyWon * 12;

    var total24Won = firstMeetingWon + fullParentBenefitWon + childAllowance24Won;
    var currentMonthlyTotalWon = currentMonthlyParentBenefitWon + childAllowanceMonthlyWon;

    return {
      children: children,
      expected: expected,
      ageMonths: expected ? 0 : ageMonths,
      childOrder: order,
      firstMeetingWon: firstMeetingWon,
      fullParentBenefitWon: fullParentBenefitWon,
      remainingParentBenefitWon: remainingParentBenefitWon,
      paidParentBenefitWon: paidParentBenefitWon,
      monthsRemaining: monthsRemaining,
      currentMonthlyParentBenefitWon: currentMonthlyParentBenefitWon,
      childAllowanceEligible: childAllowanceEligible,
      childAllowanceMonthlyWon: childAllowanceMonthlyWon,
      childAllowanceAnnualWon: childAllowanceAnnualWon,
      childAllowance24Won: childAllowance24Won,
      total24Won: total24Won,
      currentMonthlyTotalWon: currentMonthlyTotalWon
    };
  }

  // ─────────────────────────────────────────────────────────────
  // ③ 서민금융·대출 월 상환액 & 이자
  // ─────────────────────────────────────────────────────────────
  function equalPaymentSchedule(principalWon, monthlyRate, months) {
    var monthly;
    if (monthlyRate === 0) {
      monthly = principalWon / months;
    } else {
      var growth = Math.pow(1 + monthlyRate, months);
      monthly = principalWon * monthlyRate * growth / (growth - 1);
    }
    var totalPayment = monthly * months;
    return {
      monthlyPayment: monthly,
      totalPayment: totalPayment,
      totalInterest: totalPayment - principalWon
    };
  }

  function equalPrincipalSchedule(principalWon, monthlyRate, months) {
    var monthlyPrincipal = principalWon / months;
    var firstMonthPayment = monthlyPrincipal + principalWon * monthlyRate;
    var lastMonthPayment = monthlyPrincipal + monthlyPrincipal * monthlyRate;
    // 매월 이자는 (원금 - (k-1)×월원금) × 월이자율 → 합계 = 원금 × 월이자율 × (n+1)/2
    var totalInterest = principalWon * monthlyRate * (months + 1) / 2;
    var totalPayment = principalWon + totalInterest;
    return {
      firstMonthPayment: firstMonthPayment,
      lastMonthPayment: lastMonthPayment,
      averageMonthlyPayment: totalPayment / months,
      totalPayment: totalPayment,
      totalInterest: totalInterest
    };
  }

  /**
   * @param {{principal:number, annualRate:number, months:number, method:'equalPayment'|'principal'}} input
   *   principal: 대출 원금(만원), annualRate: 연 이자율(%), months: 상환 기간(개월)
   */
  function calcLoan(input) {
    input = input || {};
    var principalMan = Math.max(0, Number(input.principal) || 0);
    var principalWon = principalMan * WON_PER_MAN;
    var annualRate = Math.max(0, Number(input.annualRate) || 0);
    var months = Math.max(1, Math.floor(Number(input.months) || 0));
    var method = input.method === 'principal' ? 'principal' : 'equalPayment';
    var monthlyRate = annualRate / 100 / 12;

    var equal = equalPaymentSchedule(principalWon, monthlyRate, months);
    var principalEqual = equalPrincipalSchedule(principalWon, monthlyRate, months);
    var chosen = method === 'equalPayment' ? equal : principalEqual;

    var isEqualPayment = method === 'equalPayment';

    return {
      method: method,
      principalMan: principalMan,
      principalWon: principalWon,
      annualRate: annualRate,
      months: months,
      monthlyRate: monthlyRate,
      monthlyPaymentWon: Math.round(isEqualPayment ? equal.monthlyPayment : principalEqual.firstMonthPayment),
      firstMonthPaymentWon: Math.round(isEqualPayment ? equal.monthlyPayment : principalEqual.firstMonthPayment),
      lastMonthPaymentWon: Math.round(isEqualPayment ? equal.monthlyPayment : principalEqual.lastMonthPayment),
      averageMonthlyPaymentWon: Math.round(chosen.totalPayment / months),
      totalInterestWon: Math.round(chosen.totalInterest),
      totalPaymentWon: Math.round(chosen.totalPayment),
      equalPaymentInterestWon: Math.round(equal.totalInterest),
      principalEqualInterestWon: Math.round(principalEqual.totalInterest),
      equalPaymentMonthlyWon: Math.round(equal.monthlyPayment),
      principalFirstMonthWon: Math.round(principalEqual.firstMonthPayment),
      interestDifferenceWon: Math.round(equal.totalInterest - principalEqual.totalInterest)
    };
  }

  // ─────────────────────────────────────────────────────────────
  // ④ 2027 자동차세 연납 (비영업용 승용 · 표준세율)
  //    근거: 지방세법 제127조·제128조·제150조·제151조,
  //          같은 법 시행령 제122조·제123조·제125조,
  //          지방세기본법 제24조·제59조 (2026-12-22 확인)
  //    - 세율: 1,000cc 이하 80원 / 1,600cc 이하 140원 / 1,600cc 초과 200원 (cc당, 연세액)
  //    - 전기차(그 밖의 승용자동차): 본세 연 100,000원 정액 · 차령 경감 없음
  //    - 지방교육세: 자동차세액의 30%
  //    - 차령 경감: 차령 3년 이상부터 연 5%씩, 차령 12년 초과는 12년으로 보아 최대 50%
  //      각 기분세액 = A/2 − (A/2 × 5/100)(n − 2), n = 차령 (2 ≤ n ≤ 12)
  //      차령(시행령 제122조): 기산일 1~6월 → 과세연도 − 기산연도 + 1
  //                              기산일 7~12월 → 1기분 과세연도 − 기산연도, 2기분 + 1
  //    - 연납 공제(2027년 평년 365일, 시행령 제125조 제6항 이자율 5%)
  //      1월: 연세액 × 334/365 × 5% / 3월: 연세액 × 275/365 × 5%
  //      6월: 제2기분 세액 × 5% / 9월: 제2기분 세액 × 92/184 × 5%
  //    - 10원 미만 절사(지방세기본법 제59조 · 국고금 관리법 제47조 준용)
  // ─────────────────────────────────────────────────────────────
  var CAR_TAX = {
    taxYear: 2027,
    evVehicleType: 'ev',
    evAnnualWon: 100000,
    eduRate: 0.30,
    reductionStartAge: 3,
    reductionPerYear: 0.05,
    reductionMaxAge: 12,
    prepayRate: 0.05,
    daysInYear: 365,
    months: [1, 3, 6, 9],
    janDays: 334,
    marDays: 275,
    sepDays: 92,
    secondHalfDays: 184,
    under100kMonths: [1, 3]
  };

  /** 10원 미만 절사 (부동소수점 오차 보정) */
  function floor10(won) {
    if (!isFinite(won) || won <= 0) {
      return 0;
    }
    return Math.floor((won + 1e-6) / 10) * 10;
  }

  /** 비영업용 승용차 배기량 구간별 cc당 세액 */
  function carTaxCcRate(displacement) {
    var cc = Math.max(0, Number(displacement) || 0);
    if (cc <= 1000) return 80;
    if (cc <= 1600) return 140;
    return 200;
  }

  /** 차령 = 과세연도 − 최초 등록연도 + 1 (상반기 등록 기준) */
  function carTaxAge(regYear, taxYear) {
    var y = Math.floor(Number(regYear) || 0);
    var t = Number(taxYear) || CAR_TAX.taxYear;
    if (y <= 0) {
      return 1;
    }
    return Math.max(1, t - y + 1);
  }

  /** 차령별 경감률 (3년 이상부터 연 5%, 12년 초과 차량은 12년으로 보아 최대 50%) */
  function carTaxReductionRate(age, isEv) {
    if (isEv) {
      return 0;
    }
    var n = Math.floor(Number(age) || 0);
    if (n < CAR_TAX.reductionStartAge) {
      return 0;
    }
    var capped = Math.min(n, CAR_TAX.reductionMaxAge);
    return Math.min(0.5, CAR_TAX.reductionPerYear * (capped - 2));
  }

  /** 연납 신청 월별 공제액(10원 미만 절사) 원 단위 */
  function carTaxDeductionWon(annualMainWon, secondHalfWon, month) {
    var m = Number(month);
    var raw;
    if (m === 1) {
      raw = annualMainWon * CAR_TAX.janDays / CAR_TAX.daysInYear * CAR_TAX.prepayRate;
    } else if (m === 3) {
      raw = annualMainWon * CAR_TAX.marDays / CAR_TAX.daysInYear * CAR_TAX.prepayRate;
    } else if (m === 6) {
      raw = secondHalfWon * CAR_TAX.prepayRate;
    } else if (m === 9) {
      raw = secondHalfWon * CAR_TAX.sepDays / CAR_TAX.secondHalfDays * CAR_TAX.prepayRate;
    } else {
      return 0;
    }
    return floor10(raw);
  }

  /**
   * 2027년 비영업용 승용차 자동차세 연납 계산
   * @param {{vehicleType:'ice'|'ev', displacement:number, regYear:number, regHalf:'first'|'second', month:1|3|6|9}} input
   *   displacement: 배기량(cc), regYear: 최초 등록 연도, regHalf: 등록 시기(상반기 first / 하반기 second)
   */
  function calcCarTax(input) {
    input = input || {};
    var taxYear = CAR_TAX.taxYear;
    var isEv = input.vehicleType === CAR_TAX.evVehicleType;
    var displacement = isEv ? 0 : Math.max(0, Math.floor(Number(input.displacement) || 0));
    var regYear = Math.floor(Number(input.regYear) || taxYear);
    if (regYear < 1980) regYear = 1980;
    if (regYear > taxYear) regYear = taxYear;
    var regHalf = input.regHalf === 'second' ? 'second' : 'first';

    var age = carTaxAge(regYear, taxYear);
    var ageFirst = regHalf === 'second' ? Math.max(1, taxYear - regYear) : age;
    var ageSecond = age;
    var rateFirst = carTaxReductionRate(ageFirst, isEv);
    var rateSecond = carTaxReductionRate(ageSecond, isEv);

    var ccRateWon = isEv ? 0 : carTaxCcRate(displacement);
    var baseAnnualWon = isEv ? CAR_TAX.evAnnualWon : displacement * ccRateWon;

    // 차령 경감은 제1기분·제2기분 세액을 따로 계산해 합산 (기분마다 10원 미만 절사)
    var halfBase = baseAnnualWon / 2;
    var firstHalfWon = floor10(halfBase * (1 - rateFirst));
    var secondHalfWon = floor10(halfBase * (1 - rateSecond));
    var annualMainWon = firstHalfWon + secondHalfWon;
    var reductionWon = baseAnnualWon - annualMainWon;

    // 지방교육세 = 납부할 자동차세액의 30% (기분별 10원 미만 절사)
    var firstHalfEduWon = floor10(firstHalfWon * CAR_TAX.eduRate);
    var secondHalfEduWon = floor10(secondHalfWon * CAR_TAX.eduRate);
    var eduWon = firstHalfEduWon + secondHalfEduWon;
    var normalAnnualWon = annualMainWon + eduWon;

    var month = CAR_TAX.months.indexOf(Number(input.month)) !== -1 ? Number(input.month) : 1;

    function buildMonth(m) {
      var deduction = carTaxDeductionWon(annualMainWon, secondHalfWon, m);
      var payMain = annualMainWon - deduction;
      var payEdu = floor10(payMain * CAR_TAX.eduRate);
      var payTotal = payMain + payEdu;
      var saving = normalAnnualWon - payTotal;
      return {
        month: m,
        deductionWon: deduction,
        payMainWon: payMain,
        payEduWon: payEdu,
        payTotalWon: payTotal,
        savingWon: saving,
        savingRate: normalAnnualWon > 0 ? saving / normalAnnualWon : 0,
        effectiveRate: annualMainWon > 0 ? deduction / annualMainWon : 0
      };
    }

    var compare = CAR_TAX.months.map(buildMonth);
    var chosen = compare[0];
    for (var i = 0; i < compare.length; i++) {
      if (compare[i].month === month) {
        chosen = compare[i];
      }
    }

    var under100k = annualMainWon < 100000;
    var restrictedMonth = under100k && CAR_TAX.under100kMonths.indexOf(month) === -1;

    return {
      taxYear: taxYear,
      vehicleType: isEv ? 'ev' : 'ice',
      displacement: displacement,
      ccRateWon: ccRateWon,
      regYear: regYear,
      regHalf: regHalf,
      age: age,
      ageFirst: ageFirst,
      ageSecond: ageSecond,
      reductionRateFirst: rateFirst,
      reductionRateSecond: rateSecond,
      baseAnnualWon: baseAnnualWon,
      reductionWon: reductionWon,
      annualMainWon: annualMainWon,
      firstHalfWon: firstHalfWon,
      secondHalfWon: secondHalfWon,
      eduWon: eduWon,
      normalAnnualWon: normalAnnualWon,
      month: month,
      deductionWon: chosen.deductionWon,
      payMainWon: chosen.payMainWon,
      payEduWon: chosen.payEduWon,
      payTotalWon: chosen.payTotalWon,
      savingWon: chosen.savingWon,
      savingRate: chosen.savingRate,
      effectiveRate: chosen.effectiveRate,
      under100k: under100k,
      restrictedMonth: restrictedMonth,
      compare: compare
    };
  }

  return {
    WON_PER_MAN: WON_PER_MAN,
    CARD: CARD,
    FAMILY: FAMILY,
    CAR_TAX: CAR_TAX,
    floor10: floor10,
    carTaxCcRate: carTaxCcRate,
    carTaxAge: carTaxAge,
    carTaxReductionRate: carTaxReductionRate,
    carTaxDeductionWon: carTaxDeductionWon,
    calcCarTax: calcCarTax,
    cardBaseLimitWon: cardBaseLimitWon,
    estimateTaxableIncomeMan: estimateTaxableIncomeMan,
    marginalRateForSalary: marginalRateForSalary,
    calcCardDeduction: calcCardDeduction,
    parentBenefitForMonth: parentBenefitForMonth,
    calcFamilySupport: calcFamilySupport,
    equalPaymentSchedule: equalPaymentSchedule,
    equalPrincipalSchedule: equalPrincipalSchedule,
    calcLoan: calcLoan
  };
});
