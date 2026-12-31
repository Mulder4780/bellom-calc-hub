/* BELLOM 생활 계산기 허브 — UI 글루 (탭 전환·입력 처리·결과 렌더링) */
(function () {
  'use strict';

  var core = window.BellomCalc;
  if (!core) {
    return;
  }

  var nf = new Intl.NumberFormat('ko-KR');

  function $(id) {
    return document.getElementById(id);
  }

  function $all(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function setText(id, text) {
    var el = $(id);
    if (el) {
      el.textContent = text;
    }
  }

  function num(value, fallback) {
    var n = Number(String(value == null ? '' : value).replace(/,/g, '').trim());
    if (!isFinite(n)) {
      return fallback || 0;
    }
    return n;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /** 원 단위 금액 → '12,345원' / '292.5만원' / '2억 4,722만원' */
  function fmtAmount(won) {
    if (!isFinite(won)) {
      return '—';
    }
    var sign = won < 0 ? '-' : '';
    var a = Math.abs(won);
    if (a < 10000) {
      return sign + nf.format(Math.round(a)) + '원';
    }
    if (a < 100000000) {
      var man = Math.round((a / 10000) * 10) / 10;
      return sign + nf.format(man) + '만원';
    }
    var eok = Math.floor(a / 100000000);
    var restMan = Math.round((a - eok * 100000000) / 10000);
    return sign + nf.format(eok) + '억' + (restMan > 0 ? ' ' + nf.format(restMan) + '만원' : '원');
  }

  /** 원 단위 금액 정확히 표시 (1억 이상은 억·만원 요약) */
  function fmtPrecise(won) {
    if (!isFinite(won)) {
      return '—';
    }
    if (Math.abs(won) >= 100000000) {
      return fmtAmount(won);
    }
    return nf.format(Math.round(won)) + '원';
  }

  /* ─────────────── 탭 전환 ─────────────── */
  var tabNames = ['tax', 'family', 'loan'];
  var tabs = $all('[role="tab"][data-tab]');
  var panels = $all('[role="tabpanel"][data-panel]');

  function activateTab(name, options) {
    options = options || {};
    if (tabNames.indexOf(name) === -1) {
      name = 'tax';
    }
    tabs.forEach(function (tab) {
      var selected = tab.getAttribute('data-tab') === name;
      tab.classList.toggle('is-active', selected);
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.setAttribute('tabindex', selected ? '0' : '-1');
      if (selected && options.focus) {
        tab.focus();
      }
    });
    panels.forEach(function (panel) {
      var show = panel.getAttribute('data-panel') === name;
      panel.hidden = !show;
    });
    if (options.updateHash !== false) {
      try {
        history.replaceState(null, '', '#' + name);
      } catch (e) {
        /* file:// 등 히스토리 API가 막힌 환경은 무시 */
      }
    }
  }

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      activateTab(tab.getAttribute('data-tab'));
    });
    tab.addEventListener('keydown', function (event) {
      var idx = tabNames.indexOf(tab.getAttribute('data-tab'));
      var next = -1;
      if (event.key === 'ArrowRight') {
        next = (idx + 1) % tabNames.length;
      } else if (event.key === 'ArrowLeft') {
        next = (idx - 1 + tabNames.length) % tabNames.length;
      } else if (event.key === 'Home') {
        next = 0;
      } else if (event.key === 'End') {
        next = tabNames.length - 1;
      }
      if (next !== -1) {
        event.preventDefault();
        activateTab(tabNames[next], { focus: true });
      }
    });
  });

  /* ─────────────── ① 카드·현금영수증 소득공제 ─────────────── */
  function renderTax() {
    var res = core.calcCardDeduction({
      grossSalary: clamp(num($('tax-gross').value, 0), 0, 100000),
      credit: clamp(num($('tax-credit').value, 0), 0, 100000),
      debit: clamp(num($('tax-debit').value, 0), 0, 100000),
      children: clamp(Math.floor(num($('tax-children').value, 0)), 0, 10)
    });

    setText('tax-deduction-value', fmtAmount(res.deductionWon));
    setText('tax-saving-value', fmtAmount(res.taxSavingWon));
    setText('tax-rate-note', '추정 한계세율 ' + Math.round(res.marginalRate * 100) + '% + 지방소득세');
    setText('tax-threshold', fmtAmount(res.thresholdWon));
    setText('tax-excess-use', fmtAmount(res.excessUseWon));
    setText('tax-base-limit', fmtAmount(res.baseLimitWon));
    setText('tax-limit-basis', res.grossSalaryMan <= 7000 ? '총급여 7천만원 이하 · 자녀 ' + res.children + '명' : '총급여 7천만원 초과 · 자녀 ' + res.children + '명');
    setText('tax-headroom', fmtAmount(res.headroomWon));
    setText('tax-credit-deduction', fmtAmount(res.creditDeductionWon));
    setText('tax-debit-deduction', fmtAmount(res.debitDeductionWon));
    setText('tax-raw-deduction', fmtAmount(res.rawDeductionWon));
    setText('tax-final-deduction', fmtAmount(res.deductionWon));

    var note = $('tax-status-note');
    if (!note) {
      return;
    }
    note.classList.remove('is-warn');
    if (res.grossSalaryMan <= 0) {
      note.textContent = '총급여를 입력하면 예상 소득공제와 절세액을 계산해 드려요.';
    } else if (res.shortfallToThresholdWon > 0) {
      note.textContent =
        '총급여의 25%(' + fmtAmount(res.thresholdWon) + ')까지 ' + fmtAmount(res.shortfallToThresholdWon) +
        ' 부족해요. 아직 소득공제 대상이 아니에요.';
      note.classList.add('is-warn');
    } else if (res.capped) {
      note.textContent =
        '기본 한도(' + fmtAmount(res.baseLimitWon) + ')에 도달했어요. 한도 초과분 ' + fmtAmount(res.capOverflowWon) +
        '은 전통시장·대중교통·문화체육 사용분 같은 추가 공제 대상이 아니면 소득공제되지 않아요.';
    } else {
      note.textContent =
        '한도까지 ' + fmtAmount(res.headroomWon) + ' 여유가 있어요. 체크카드·현금영수증을 더 쓰면 30%가 소득공제돼요.';
    }
  }

  /* ─────────────── ② 육아·출산 지원금 ─────────────── */
  function selectedRadioValue(name, fallback) {
    var el = document.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : fallback;
  }

  function syncFamilyControls() {
    var expected = selectedRadioValue('family-status', 'expected') === 'expected';
    var ageField = $('family-age-field');
    var ageInput = $('family-age');
    if (ageField) {
      ageField.hidden = expected;
    }
    if (ageInput) {
      ageInput.disabled = expected;
    }
  }

  function renderFamily() {
    syncFamilyControls();
    var expected = selectedRadioValue('family-status', 'expected') === 'expected';
    var children = clamp(Math.floor(num($('family-children').value, 1)), 1, 10);
    var ageInput = $('family-age');
    var ageMonths = expected ? 0 : clamp(Math.floor(num(ageInput ? ageInput.value : 0, 0)), 0, 107);
    var order = selectedRadioValue('family-order', children === 1 ? 'first' : 'secondPlus') === 'first' ? 'first' : 'secondPlus';

    var res = core.calcFamilySupport({
      children: children,
      expected: expected,
      ageMonths: ageMonths,
      childOrder: order
    });

    setText('family-total-value', fmtAmount(res.total24Won));
    setText('family-first-meeting', fmtAmount(res.firstMeetingWon));
    setText('family-first-meeting-basis', order === 'first' ? '첫째 기준' : '둘째 이상 기준');
    setText('family-parent-benefit-full', fmtAmount(res.fullParentBenefitWon));
    setText('family-child-allowance-monthly', fmtAmount(res.childAllowanceMonthlyWon) + '/월');
    setText('family-parent-benefit-remaining', fmtAmount(res.remainingParentBenefitWon));

    var remainingLabel = $('family-parent-benefit-remaining-label');
    if (remainingLabel) {
      remainingLabel.textContent = expected
        ? '출생 후 받게 될 부모급여'
        : (res.monthsRemaining > 0 ? '앞으로 받을 부모급여 (' + res.monthsRemaining + '개월)' : '앞으로 받을 부모급여');
    }

    setText(
      'family-monthly-label',
      expected
        ? '출생 후 첫 달 받는 월 지원금'
        : (ageMonths >= 24 ? '지금 받는 월 지원금 (아동수당)' : '지금 받는 월 지원금')
    );
    setText('family-monthly-total', fmtAmount(res.currentMonthlyTotalWon));

    setText('family-bd-first', fmtAmount(res.firstMeetingWon));
    setText('family-bd-parent', fmtAmount(res.fullParentBenefitWon));
    setText('family-bd-allowance', fmtAmount(res.childAllowance24Won));
    setText('family-bd-total', fmtAmount(res.total24Won));

    var note = $('family-status-note');
    if (!note) {
      return;
    }
    note.classList.remove('is-warn');
    if (expected) {
      note.textContent =
        '출산 예정이라면 출생일부터 60일 이내에 신청할 때 출생월부터 소급 지원돼요. 부모급여·아동수당·첫만남이용권은 조건을 갖추면 중복으로 받을 수 있어요.';
    } else if (ageMonths < 12) {
      note.textContent =
        '막내가 ' + ageMonths + '개월이에요. 부모급여는 11개월까지 월 100만원, 12~23개월은 월 50만원이에요. 앞으로 받을 부모급여는 ' +
        fmtAmount(res.remainingParentBenefitWon) + '(' + res.monthsRemaining + '개월)이에요.';
    } else if (ageMonths < 24) {
      note.textContent =
        '막내가 ' + ageMonths + '개월이에요. 부모급여는 23개월까지 월 50만원이에요. 앞으로 받을 부모급여는 ' +
        fmtAmount(res.remainingParentBenefitWon) + '(' + res.monthsRemaining + '개월)이에요.';
    } else if (ageMonths < 108) {
      note.textContent =
        '막내가 24개월 이상이라 부모급여 대상은 아니에요. 아동수당은 만 9세 미만까지 월 ' +
        fmtAmount(res.childAllowanceMonthlyWon) + '이 계속돼요. 24~86개월 가정양육(어린이집 미이용)이면 양육수당 월 10만원이 별도로 있어요.';
    } else {
      note.textContent = '막내가 만 9세 이상이면 아동수당 대상이 아니에요. 자녀 수를 만 9세 미만 자녀 기준으로 다시 확인해 주세요.';
      note.classList.add('is-warn');
    }
  }

  /* ─────────────── ③ 대출 상환액·이자 ─────────────── */
  function renderLoan() {
    var method = selectedRadioValue('loan-method', 'equalPayment') === 'principal' ? 'principal' : 'equalPayment';
    var res = core.calcLoan({
      principal: clamp(num($('loan-principal').value, 0), 0, 1000000),
      annualRate: clamp(num($('loan-rate').value, 0), 0, 100),
      months: clamp(Math.floor(num($('loan-months').value, 1)), 1, 600),
      method: method
    });
    var isEqual = res.method === 'equalPayment';

    setText('loan-monthly-label', isEqual ? '월 납입금 (매월 동일)' : '월 납입금 (첫 달)');
    setText('loan-monthly-value', fmtPrecise(res.monthlyPaymentWon));
    var summary = $('loan-summary-note');
    if (summary) {
      summary.innerHTML =
        '총 이자 <strong>' + fmtAmount(res.totalInterestWon) + '</strong> · 총 상환액 <strong>' +
        fmtAmount(res.totalPaymentWon) + '</strong>';
    }

    setText('loan-total-interest', fmtPrecise(res.totalInterestWon));
    setText('loan-total-payment', fmtPrecise(res.totalPaymentWon));
    setText('loan-first-payment', fmtPrecise(res.firstMonthPaymentWon));
    setText('loan-last-payment', fmtPrecise(res.lastMonthPaymentWon));

    setText('loan-bd-principal', fmtPrecise(res.principalWon));
    setText('loan-bd-interest', fmtPrecise(res.totalInterestWon));
    setText('loan-bd-total', fmtPrecise(res.totalPaymentWon));
    setText('loan-bd-average', fmtPrecise(res.averageMonthlyPaymentWon));

    var note = $('loan-compare-note');
    if (note) {
      note.classList.remove('is-warn');
      if (res.principalWon <= 0) {
        note.textContent = '대출 원금을 입력하면 월 납입금과 총 이자를 계산해 드려요.';
      } else if (res.interestDifferenceWon <= 0) {
        note.textContent = '이 조건에서는 두 상환 방식의 총 이자가 같아요.';
      } else if (isEqual) {
        note.textContent =
          '같은 조건에서 원금균등으로 갚으면 총이자 ' + fmtPrecise(res.principalEqualInterestWon) + ' — ' +
          fmtPrecise(res.interestDifferenceWon) + ' 아껴요. 대신 첫 달 납입금이 ' + fmtPrecise(res.principalFirstMonthWon) +
          '으로 더 높고 매달 조금씩 줄어요.';
      } else {
        note.textContent =
          '같은 조건에서 원리금균등으로 갚으면 총이자 ' + fmtPrecise(res.equalPaymentInterestWon) + ' — ' +
          fmtPrecise(res.interestDifferenceWon) + ' 더 내요. 대신 매월 납입금이 ' +
          fmtPrecise(res.equalPaymentMonthlyWon) + '으로 일정해요.';
      }
    }
  }

  /* ─────────────── 이벤트 연결 ─────────────── */
  ['tax-gross', 'tax-credit', 'tax-debit', 'tax-children'].forEach(function (id) {
    var el = $(id);
    if (!el) {
      return;
    }
    el.addEventListener('input', renderTax);
    el.addEventListener('change', renderTax);
  });

  ['family-children', 'family-age'].forEach(function (id) {
    var el = $(id);
    if (!el) {
      return;
    }
    el.addEventListener('input', renderFamily);
    el.addEventListener('change', renderFamily);
  });

  var familyChildren = $('family-children');
  if (familyChildren) {
    familyChildren.addEventListener('change', function () {
      var count = clamp(Math.floor(num(familyChildren.value, 1)), 1, 10);
      var targetOrder = count === 1 ? 'first' : 'secondPlus';
      var radio = document.querySelector('input[name="family-order"][value="' + targetOrder + '"]');
      if (radio) {
        radio.checked = true;
      }
      renderFamily();
    });
  }

  $all('input[name="family-status"], input[name="family-order"]').forEach(function (radio) {
    radio.addEventListener('change', renderFamily);
  });

  ['loan-principal', 'loan-rate', 'loan-months'].forEach(function (id) {
    var el = $(id);
    if (!el) {
      return;
    }
    el.addEventListener('input', renderLoan);
    el.addEventListener('change', renderLoan);
  });

  $all('input[name="loan-method"]').forEach(function (radio) {
    radio.addEventListener('change', renderLoan);
  });

  // 빠른 선택 칩
  $all('.chip[data-set]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      var target = $(chip.getAttribute('data-set'));
      if (!target) {
        return;
      }
      target.value = chip.getAttribute('data-value');
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });

  // 폼 제출 → 다시 계산 후 결과로 스크롤(모바일)
  function bindForm(formId, render, resultId) {
    var form = $(formId);
    if (!form) {
      return;
    }
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      render();
      var result = $(resultId);
      if (result && window.matchMedia('(max-width: 960px)').matches) {
        result.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

  bindForm('tax-form', renderTax, 'tax-result');
  bindForm('family-form', renderFamily, 'family-result');
  bindForm('loan-form', renderLoan, 'loan-result');

  // 샘플 제휴 슬롯 클릭 안내
  $all('[data-affiliate-slot][data-placeholder="true"]').forEach(function (slot) {
    slot.addEventListener('click', function (event) {
      event.preventDefault();
      var status = $('promo-status');
      if (status) {
        status.textContent = '이 영역은 제휴 링크 교체용 샘플 슬롯입니다. 아직 연결된 링크가 없어요.';
      }
    });
  });

  // 초기 해시에 따라 탭 선택 + 첫 렌더링
  var initial = (window.location.hash || '').replace('#', '');
  if (tabNames.indexOf(initial) !== -1) {
    activateTab(initial, { updateHash: false });
  } else {
    activateTab('tax', { updateHash: false });
  }

  window.addEventListener('hashchange', function () {
    var name = (window.location.hash || '').replace('#', '');
    if (tabNames.indexOf(name) !== -1) {
      activateTab(name, { updateHash: false });
    }
  });

  renderTax();
  renderFamily();
  renderLoan();
})();
