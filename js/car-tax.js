/* BELLOM 2027 자동차세 연납 계산기 — UI 글루 (입력 처리·결과 렌더링·비교표) */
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

  /** 원 단위 금액 정확히 표시 */
  function fmtWon(won) {
    if (!isFinite(won)) {
      return '—';
    }
    return nf.format(Math.round(won)) + '원';
  }

  function pctText(rate) {
    return (rate * 100).toFixed(2) + '%';
  }

  function selectedRadioValue(name, fallback) {
    var el = document.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : fallback;
  }

  var MONTH_META = {
    1: {
      label: '1월',
      period: '1.16(토) ~ 2.1(월)',
      target: '2.1~12.31 (334일)',
      formula: '연세액 × 334/365 × 5%',
      note: '1월 연납은 2027년 1월 16일~2월 1일(1월 31일이 일요일이라 지방세기본법 제24조로 연장) 사이에 신청·납부해요.'
    },
    3: {
      label: '3월',
      period: '3.16(화) ~ 3.31(수)',
      target: '4.1~12.31 (275일)',
      formula: '연세액 × 275/365 × 5%',
      note: '3월 연납은 2027년 3월 16일~31일에 신청·납부하고, 공제 대상은 4월 1일~12월 31일(275일)이에요.'
    },
    6: {
      label: '6월',
      period: '6.16(수) ~ 6.30(수)',
      target: '7.1~12.31 (184일 · 제2기분)',
      formula: '제2기분 × 5%',
      note: '6월 연납은 2027년 6월 16일~30일에 제2기분(7~12월) 세액만 미리 내는 것이고, 제1기분은 별도로 납부해요.'
    },
    9: {
      label: '9월',
      period: '9.16(목) ~ 9.30(목)',
      target: '10.1~12.31 (92일)',
      formula: '제2기분 × 92/184 × 5%',
      note: '9월 연납은 2027년 9월 16일~30일에 제2기분 중 10~12월분(92일)만 미리 내는 것이에요.'
    }
  };

  function syncTypeControls() {
    var isEv = selectedRadioValue('cartax-type', 'ice') === 'ev';
    var dispField = $('cartax-displacement-field');
    var dispInput = $('cartax-displacement');
    var regField = $('cartax-regyear-field');
    var regInput = $('cartax-regyear');
    var halfField = $('cartax-reghalf-field');
    var halfSelect = $('cartax-reghalf');
    var evNote = $('cartax-ev-note');

    if (dispField) dispField.hidden = isEv;
    if (dispInput) dispInput.disabled = isEv;
    if (regField) regField.hidden = isEv;
    if (regInput) regInput.disabled = isEv;
    if (halfField) halfField.hidden = isEv;
    if (halfSelect) halfSelect.disabled = isEv;
    if (evNote) evNote.hidden = !isEv;
  }

  function reductionLabel(res) {
    if (res.vehicleType === 'ev') {
      return '전기차 · 차령 경감 없음';
    }
    var first = Math.round(res.reductionRateFirst * 100);
    var second = Math.round(res.reductionRateSecond * 100);
    if (res.regHalf === 'first' || first === second) {
      return second > 0
        ? '차령 ' + res.ageSecond + '년 · ' + second + '% 경감'
        : '차령 ' + res.age + '년 · 경감 없음';
    }
    return '1기분 차령 ' + res.ageFirst + '년 ' + first + '% · 2기분 차령 ' + res.ageSecond + '년 ' + second + '%';
  }

  function buildCompareTable(res) {
    var tbody = $('cartax-compare-body');
    if (!tbody) {
      return;
    }
    tbody.textContent = '';
    res.compare.forEach(function (row) {
      var meta = MONTH_META[row.month];
      var tr = document.createElement('tr');
      if (row.month === res.month) {
        tr.className = 'is-selected';
      }
      var restricted = res.under100k && row.month !== 1 && row.month !== 3;

      var th = document.createElement('th');
      th.scope = 'row';
      th.textContent = meta.label + (row.month === res.month ? ' ✓' : '');
      tr.appendChild(th);

      var cells = [
        meta.period,
        meta.target,
        meta.formula,
        restricted ? '신청 제한' : '−' + fmtWon(row.deductionWon),
        restricted ? '—' : fmtWon(row.payTotalWon),
        restricted ? '—' : fmtWon(row.savingWon) + ' (' + pctText(row.savingRate) + ')'
      ];
      cells.forEach(function (text, idx) {
        var td = document.createElement('td');
        if (idx === cells.length - 1) {
          td.className = 'compare-saving';
        }
        td.textContent = text;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  function render() {
    syncTypeControls();

    var isEv = selectedRadioValue('cartax-type', 'ice') === 'ev';
    var dispInput = $('cartax-displacement');
    var disp = isEv ? 0 : clamp(Math.floor(num(dispInput ? dispInput.value : 0, 0)), 0, 10000);
    var regYear = clamp(Math.floor(num($('cartax-regyear').value, 2027)), 1980, 2027);
    var regHalf = $('cartax-reghalf').value === 'second' ? 'second' : 'first';
    var monthValue = Number(selectedRadioValue('cartax-month', '1'));
    var month = [1, 3, 6, 9].indexOf(monthValue) !== -1 ? monthValue : 1;

    var res = core.calcCarTax({
      vehicleType: isEv ? 'ev' : 'ice',
      displacement: disp,
      regYear: regYear,
      regHalf: regHalf,
      month: month
    });

    var meta = MONTH_META[res.month];
    var zero = isEv ? false : (disp <= 0);

    // 결과 카드
    setText('cartax-result-eyebrow', '2027년 ' + meta.label + ' 연납 시 실납부 예상액');
    setText('cartax-pay-total', zero ? '—' : fmtWon(res.payTotalWon));
    setText('cartax-normal-total', fmtWon(res.normalAnnualWon));
    setText('cartax-saving', zero ? '—' : fmtWon(res.savingWon));
    setText('cartax-saving-rate', res.normalAnnualWon > 0 ? pctText(res.savingRate) : '—');

    setText('cartax-annual-main', fmtWon(res.annualMainWon));
    setText('cartax-edu', fmtWon(res.eduWon));
    setText('cartax-reduction', res.reductionWon > 0 ? fmtWon(res.reductionWon) : '0원');
    setText('cartax-deduction', fmtWon(res.deductionWon));
    setText('cartax-age-basis', reductionLabel(res));
    setText('cartax-deduction-month', meta.label + ' 기준');

    setText('cartax-bracket-note', isEv ? '전기차 정액' : nf.format(res.displacement) + 'cc × ' + res.ccRateWon + '원');
    setText('cartax-base-annual', fmtWon(res.baseAnnualWon));
    setText('cartax-reduction-rate', reductionLabel(res));
    setText('cartax-bd-reduction', res.reductionWon > 0 ? '−' + fmtWon(res.reductionWon) : '0원');
    setText('cartax-bd-annual-main', fmtWon(res.annualMainWon));
    setText('cartax-bd-edu', fmtWon(res.eduWon));
    setText('cartax-bd-normal', fmtWon(res.normalAnnualWon));
    setText('cartax-deduction-note', meta.formula);
    setText('cartax-bd-deduction', res.deductionWon > 0 ? '−' + fmtWon(res.deductionWon) : '0원');
    setText('cartax-bd-pay-main', fmtWon(res.payMainWon));
    setText('cartax-bd-pay-edu', fmtWon(res.payEduWon));
    setText('cartax-bd-pay-total', zero ? '—' : fmtWon(res.payTotalWon));

    buildCompareTable(res);

    // 안내 문구
    var note = $('cartax-status-note');
    if (note) {
      note.classList.remove('is-warn');
      if (zero) {
        note.textContent = '배기량을 1cc 이상 입력하면 2027년 자동차세 연납 금액을 계산해 드려요.';
        note.classList.add('is-warn');
      } else if (res.restrictedMonth) {
        note.textContent =
          '연세액(자동차세 본세)이 10만원 미만이라 ' + meta.label + ' 연납은 신청할 수 없어요. 위택스 기준 1월·3월에만 신청할 수 있으니 1월이나 3월을 선택해 주세요.';
        note.classList.add('is-warn');
      } else {
        var parts = [meta.note];
        if (res.vehicleType === 'ev') {
          parts.push('전기차(그 밖의 승용자동차)는 차령 경감 없이 본세 100,000원 + 지방교육세 30,000원 정액이에요.');
        } else if (res.age < 3) {
          parts.push('2027년 차령 ' + res.age + '년차라 차령 경감은 아직 없어요. 3년차부터 매년 5%, 12년차 이상은 50%까지 경감돼요.');
        } else if (res.age >= 12) {
          parts.push('차령 ' + res.age + '년차로 최대 50% 경감이 적용돼요(12년 초과 차량은 12년으로 계산).');
        } else {
          parts.push('2027년 차령 ' + res.age + '년차로 ' + Math.round(res.reductionRateSecond * 100) + '% 경감된 세액이에요.');
        }
        if (res.month === 6) {
          parts.push('6월 연납은 자동이체가 되지 않아 직접 납부해야 해요.');
        }
        note.textContent = parts.join(' ');
      }
    }

    var compareNote = $('cartax-compare-note');
    if (compareNote) {
      compareNote.textContent = res.under100k
        ? '이 차량은 연세액(자동차세 본세)이 10만원 미만이라 위택스 기준 1월·3월에만 연납 신청이 가능해요(6월·9월 제한). 6월 연납은 제2기분(7~12월)만 미리 내는 것으로 제1기분은 별도 납부합니다.'
        : '6월 연납은 제2기분(7~12월)만 미리 내는 것으로 제1기분은 별도로 납부합니다. 연세액(자동차세 본세)이 10만원 미만인 차량은 위택스 기준 1월·3월에만 연납 신청이 가능해요. 실제 공제액은 위택스·이택스 신고 화면과 고지서 기준으로 확인하세요.';
    }
  }

  /* ─────────────── 이벤트 연결 ─────────────── */
  ['cartax-displacement', 'cartax-regyear', 'cartax-reghalf'].forEach(function (id) {
    var el = $(id);
    if (!el) {
      return;
    }
    el.addEventListener('input', render);
    el.addEventListener('change', render);
  });

  $all('input[name="cartax-type"]').forEach(function (radio) {
    radio.addEventListener('change', render);
  });
  $all('input[name="cartax-month"]').forEach(function (radio) {
    radio.addEventListener('change', render);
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
  var form = $('cartax-form');
  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      render();
      var result = $('cartax-result');
      if (result && window.matchMedia('(max-width: 960px)').matches) {
        result.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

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

  render();
})();
