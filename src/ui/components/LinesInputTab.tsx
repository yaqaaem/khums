import { Plus, Pencil, Trash2 } from 'lucide-react';
import {
  SUPPORTED_CURRENCY_UNITS,
  type CurrencyUnit,
  type FactStatus,
} from '../../core/index.js';
import type {
  ActiveCaseSnapshot,
  KhumsYarAppCoordinator,
  LineDraft,
} from '../../app/index.js';
import {
  formatCurrencyUnitFa,
  formatFactSummaryFa,
  formatMoneyExactFa,
} from '../formatters.js';

interface LinesInputTabProps {
  readonly coordinator: KhumsYarAppCoordinator;
  readonly activeCase: ActiveCaseSnapshot;
}

const FACT_STATUS_OPTIONS: ReadonlyArray<{
  readonly value: FactStatus;
  readonly labelFa: string;
}> = [
  { value: 'known', labelFa: 'معلوم (known)' },
  { value: 'estimated_allowed', labelFa: 'تخمین مجاز (estimated_allowed)' },
  { value: 'unknown', labelFa: 'نامعلوم / نمی‌دانم (unknown)' },
];

const LINE_KIND_TABS: ReadonlyArray<{
  readonly kind: LineDraft['kind'];
  readonly labelFa: string;
}> = [
  { kind: 'synthetic_simple_share', labelFa: 'سهم ساده مصنوعی' },
  {
    kind: 'synthetic_external_settlement_estimate',
    labelFa: 'برآورد مصالحه بیرونی (۱/۱۰ و ۱/۱۲۰)',
  },
  { kind: 'synthetic_installment_window_5d', labelFa: 'پنجره ۵ روزه اقساط' },
  { kind: 'synthetic_mixed_pool', labelFa: 'حساب با منشأ مختلط' },
];

export function LinesInputTab({ coordinator, activeCase }: LinesInputTabProps) {
  const { caseId, drafts, workspace } = activeCase;
  const lineDraft = drafts.lineDraft;
  const existingLines = workspace.caseInput?.lines ?? [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    coordinator.commitLineDraft(caseId);
  };

  return (
    <div className="space-y-6">
      {/* Line Entry Draft Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-stone-200 bg-white p-5 space-y-5"
      >
        <div className="pb-3 border-b border-stone-100">
          <h2 className="text-base font-bold text-slate-900">
            {lineDraft.editingLineId
              ? `ویرایش ردیف (${lineDraft.editingLineId})`
              : 'افزودن ردیف ورودی مصنوعی'}
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            پیش‌نویس این فرم از ورودی معتبر هسته جداست؛ در حالت «نامعلوم»، ورودی عدد غیرفعال می‌شود و هرگز صفر یا false ثبت نمی‌گردد.
          </p>
        </div>

        {/* Kind Switcher */}
        <div
          role="tablist"
          aria-label="نوع ردیف ورودی مصنوعی"
          className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-stone-100"
        >
          {LINE_KIND_TABS.map((tab) => {
            const active = lineDraft.kind === tab.kind;
            return (
              <button
                key={tab.kind}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => coordinator.switchLineDraftKind(caseId, tab.kind)}
                className={`min-h-[42px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-emerald-950 shadow-xs'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                {tab.labelFa}
              </button>
            );
          })}
        </div>

        {/* Common Label */}
        <div>
          <label htmlFor="line-label-fa" className="block text-sm font-medium text-slate-800 mb-1">
            عنوان فارسی ردیف
          </label>
          <input
            id="line-label-fa"
            type="text"
            value={lineDraft.labelFa}
            onChange={(e) =>
              coordinator.setLineDraft(caseId, { ...lineDraft, labelFa: e.target.value })
            }
            placeholder="مثلاً: موجودی مازاد پایان سال آزمایشی"
            className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
          />
        </div>

        {/* Simple Share Fields */}
        {lineDraft.kind === 'synthetic_simple_share' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="ss-amt-status" className="block text-sm font-medium text-slate-800 mb-1">
                  وضعیت مبلغ (FactValue)
                </label>
                <select
                  id="ss-amt-status"
                  value={lineDraft.amountStatus}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      amountStatus: e.target.value as FactStatus,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {FACT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.labelFa}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="ss-raw-amount" className="block text-sm font-medium text-slate-800 mb-1">
                  مبلغ (دقیق؛ ارقام فارسی یا لاتین)
                </label>
                <input
                  id="ss-raw-amount"
                  type="text"
                  disabled={lineDraft.amountStatus === 'unknown'}
                  value={lineDraft.amountStatus === 'unknown' ? '' : lineDraft.rawAmount}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      rawAmount: e.target.value,
                    })
                  }
                  placeholder={
                    lineDraft.amountStatus === 'unknown'
                      ? 'غیرفعال — مقدار نامعلوم (صفر نیست)'
                      : 'مثلاً ۱۲٬۵۰۰٬۰۰۰ یا 1/3'
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr disabled:bg-stone-100 disabled:text-slate-500"
                />
              </div>

              <div>
                <label htmlFor="ss-unit" className="block text-sm font-medium text-slate-800 mb-1">
                  واحد پول (اجباری و صریح)
                </label>
                <select
                  id="ss-unit"
                  disabled={lineDraft.amountStatus === 'unknown'}
                  value={lineDraft.amountStatus === 'unknown' ? '' : lineDraft.unit}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      unit: e.target.value as CurrencyUnit | '',
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm disabled:bg-stone-100"
                >
                  <option value="">انتخاب واحد...</option>
                  {SUPPORTED_CURRENCY_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {formatCurrencyUnitFa(u)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {lineDraft.amountStatus === 'estimated_allowed' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
                <div>
                  <label htmlFor="ss-amt-basis" className="block text-xs font-medium text-slate-800 mb-1">
                    مبنای تخمین مبلغ (اجباری)
                  </label>
                  <input
                    id="ss-amt-basis"
                    type="text"
                    value={lineDraft.amountBasisNoteFa}
                    onChange={(e) =>
                      coordinator.setLineDraft(caseId, {
                        ...lineDraft,
                        amountBasisNoteFa: e.target.value,
                      })
                    }
                    placeholder="مثلاً: تخمین آزمایشی ارزش کالا"
                    className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="ss-amt-rule" className="block text-xs font-medium text-slate-800 mb-1">
                    مرجع قاعده مجوز تخمین (اجباری)
                  </label>
                  <input
                    id="ss-amt-rule"
                    type="text"
                    value={lineDraft.amountRuleRef}
                    onChange={(e) =>
                      coordinator.setLineDraft(caseId, {
                        ...lineDraft,
                        amountRuleRef: e.target.value,
                      })
                    }
                    placeholder="مثلاً: SYNTH-KH-R01"
                    className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm bidi-ltr"
                  />
                </div>
              </div>
            )}

            {lineDraft.amountStatus === 'unknown' && (
              <div>
                <label htmlFor="ss-amt-unknown" className="block text-xs font-medium text-slate-800 mb-1">
                  توضیح نامعلوم‌بودن مبلغ (اختیاری)
                </label>
                <input
                  id="ss-amt-unknown"
                  type="text"
                  value={lineDraft.amountUnknownReasonFa}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      amountUnknownReasonFa: e.target.value,
                    })
                  }
                  placeholder="مثلاً: قیمت روز هنوز استعلام نشده است"
                  className="w-full min-h-[42px] rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="ss-ratio" className="block text-sm font-medium text-slate-800 mb-1">
                  نسبت سهم آزمایشی (کسر دقیق)
                </label>
                <input
                  id="ss-ratio"
                  type="text"
                  value={lineDraft.shareRatioText}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      shareRatioText: e.target.value,
                    })
                  }
                  placeholder="1/5 یا 1/3"
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr"
                />
              </div>

              <div>
                <label htmlFor="ss-subj-status" className="block text-sm font-medium text-slate-800 mb-1">
                  وضعیت شمول موضوع (FactValue)
                </label>
                <select
                  id="ss-subj-status"
                  value={lineDraft.subjectStatus}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      subjectStatus: e.target.value as FactStatus,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {FACT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.labelFa}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="ss-subj-val" className="block text-sm font-medium text-slate-800 mb-1">
                  مشمول محاسبه مصنوعی است؟
                </label>
                <select
                  id="ss-subj-val"
                  disabled={lineDraft.subjectStatus === 'unknown'}
                  value={lineDraft.subjectStatus === 'unknown' ? '' : lineDraft.subjectEligible}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      subjectEligible: e.target.value as 'true' | 'false' | '',
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm disabled:bg-stone-100"
                >
                  <option value="">انتخاب کنید...</option>
                  <option value="true">بله (مشمول)</option>
                  <option value="false">خیر (غیرمشمول)</option>
                </select>
              </div>
            </div>

            {lineDraft.subjectStatus === 'estimated_allowed' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
                <div>
                  <label htmlFor="ss-subj-basis" className="block text-xs font-medium text-slate-800 mb-1">
                    مبنای تخمین شمول
                  </label>
                  <input
                    id="ss-subj-basis"
                    type="text"
                    value={lineDraft.subjectBasisNoteFa}
                    onChange={(e) =>
                      coordinator.setLineDraft(caseId, {
                        ...lineDraft,
                        subjectBasisNoteFa: e.target.value,
                      })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="ss-subj-rule" className="block text-xs font-medium text-slate-800 mb-1">
                    مرجع قاعده مجوز تخمین شمول
                  </label>
                  <input
                    id="ss-subj-rule"
                    type="text"
                    value={lineDraft.subjectRuleRef}
                    onChange={(e) =>
                      coordinator.setLineDraft(caseId, {
                        ...lineDraft,
                        subjectRuleRef: e.target.value,
                      })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm bidi-ltr"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* External Settlement Estimate Fields */}
        {lineDraft.kind === 'synthetic_external_settlement_estimate' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs text-indigo-950">
              این نوع ردیف صرفاً برآورد مصنوعی برای مراجعه بیرونی به وکیل شرعی تولید می‌کند (`requires_human_authority`) و هرگز مصالحه را در برنامه اجرا نمی‌کند.
            </div>

            <div>
              <label htmlFor="es-scenario" className="block text-sm font-medium text-slate-800 mb-1">
                سناریوی برآورد ارجاع
              </label>
              <select
                id="es-scenario"
                value={lineDraft.scenarioKind}
                onChange={(e) =>
                  coordinator.setLineDraft(caseId, {
                    ...lineDraft,
                    scenarioKind: e.target.value as
                      | 'unknown_duration_synthetic_tenth'
                      | 'twelve_equal_installments_synthetic_1_120',
                  })
                }
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="unknown_duration_synthetic_tenth">
                  مدت نامعلوم (برآورد ۱/۱۰ جهت مصالحه بیرونی)
                </option>
                <option value="twelve_equal_installments_synthetic_1_120">
                  سناریوی محدود ۱۲ قسط مساوی با ۱ قسط مشکوک (برآورد ۱/۱۲۰ جهت ارجاع)
                </option>
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="es-base-status" className="block text-sm font-medium text-slate-800 mb-1">
                  وضعیت مبلغ مبنا
                </label>
                <select
                  id="es-base-status"
                  value={lineDraft.baseAmountStatus}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      baseAmountStatus: e.target.value as FactStatus,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {FACT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.labelFa}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="es-base-amount" className="block text-sm font-medium text-slate-800 mb-1">
                  مبلغ مبنا
                </label>
                <input
                  id="es-base-amount"
                  type="text"
                  disabled={lineDraft.baseAmountStatus === 'unknown'}
                  value={lineDraft.baseAmountStatus === 'unknown' ? '' : lineDraft.baseRawAmount}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      baseRawAmount: e.target.value,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr disabled:bg-stone-100"
                />
              </div>
              <div>
                <label htmlFor="es-base-unit" className="block text-sm font-medium text-slate-800 mb-1">
                  واحد پول مبنا
                </label>
                <select
                  id="es-base-unit"
                  disabled={lineDraft.baseAmountStatus === 'unknown'}
                  value={lineDraft.baseAmountStatus === 'unknown' ? '' : lineDraft.baseUnit}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      baseUnit: e.target.value as CurrencyUnit | '',
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm disabled:bg-stone-100"
                >
                  <option value="">انتخاب واحد...</option>
                  {SUPPORTED_CURRENCY_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {formatCurrencyUnitFa(u)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {lineDraft.baseAmountStatus === 'estimated_allowed' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
                <input
                  type="text"
                  aria-label="مبنای تخمین مبلغ مبنا"
                  value={lineDraft.baseBasisNoteFa}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      baseBasisNoteFa: e.target.value,
                    })
                  }
                  placeholder="مبنای تخمین مبلغ مبنا"
                  className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm"
                />
                <input
                  type="text"
                  aria-label="مرجع قاعده مجوز تخمین مبنا"
                  value={lineDraft.baseRuleRef}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      baseRuleRef: e.target.value,
                    })
                  }
                  placeholder="مرجع قاعده (مثلاً SYNTH-KH-R02)"
                  className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm bidi-ltr"
                />
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="es-factor-status" className="block text-sm font-medium text-slate-800 mb-1">
                  وضعیت ضریب تعدیل آزمایشی (نرخ تورم اختراع نمی‌شود)
                </label>
                <select
                  id="es-factor-status"
                  value={lineDraft.factorStatus}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      factorStatus: e.target.value as FactStatus,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {FACT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.labelFa}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="es-factor-val" className="block text-sm font-medium text-slate-800 mb-1">
                  مقدار ضریب تعدیل آزمایشی (مثلاً 1.2)
                </label>
                <input
                  id="es-factor-val"
                  type="text"
                  disabled={lineDraft.factorStatus === 'unknown'}
                  value={lineDraft.factorStatus === 'unknown' ? '' : lineDraft.factorText}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      factorText: e.target.value,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr disabled:bg-stone-100"
                />
              </div>
            </div>

            {lineDraft.scenarioKind === 'twelve_equal_installments_synthetic_1_120' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                <div>
                  <label htmlFor="es-total-inst" className="block text-xs font-medium text-slate-800 mb-1">
                    تعداد کل اقساط
                  </label>
                  <input
                    id="es-total-inst"
                    type="text"
                    value={lineDraft.totalInstallments}
                    onChange={(e) =>
                      coordinator.setLineDraft(caseId, {
                        ...lineDraft,
                        totalInstallments: e.target.value,
                      })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm bidi-ltr"
                  />
                </div>
                <div>
                  <label htmlFor="es-doubtful" className="block text-xs font-medium text-slate-800 mb-1">
                    تعداد اقساط مشکوک
                  </label>
                  <input
                    id="es-doubtful"
                    type="text"
                    value={lineDraft.doubtfulInstallmentCount}
                    onChange={(e) =>
                      coordinator.setLineDraft(caseId, {
                        ...lineDraft,
                        doubtfulInstallmentCount: e.target.value,
                      })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm bidi-ltr"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-800 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lineDraft.areInstallmentsEqual}
                    onChange={(e) =>
                      coordinator.setLineDraft(caseId, {
                        ...lineDraft,
                        areInstallmentsEqual: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-emerald-800"
                  />
                  <span>اقساط دقیقاً مساوی هستند</span>
                </label>
              </div>
            )}
          </div>
        )}

        {/* Installment Window 5d Fields */}
        {lineDraft.kind === 'synthetic_installment_window_5d' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="iw-balance" className="block text-sm font-medium text-slate-800 mb-1">
                  موجودی پایان سال
                </label>
                <input
                  id="iw-balance"
                  type="text"
                  value={lineDraft.yearEndRawAmount}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      yearEndRawAmount: e.target.value,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr"
                />
              </div>
              <div>
                <label htmlFor="iw-unit" className="block text-sm font-medium text-slate-800 mb-1">
                  واحد پول موجودی و اقساط
                </label>
                <select
                  id="iw-unit"
                  value={lineDraft.yearEndUnit}
                  onChange={(e) =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      yearEndUnit: e.target.value as CurrencyUnit | '',
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">انتخاب واحد...</option>
                  {SUPPORTED_CURRENCY_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {formatCurrencyUnitFa(u)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">فهرست اقساط</span>
                <button
                  type="button"
                  onClick={() =>
                    coordinator.setLineDraft(caseId, {
                      ...lineDraft,
                      installments: [
                        ...lineDraft.installments,
                        {
                          installmentId: `INST-${lineDraft.installments.length + 1}`,
                          labelFa: `قسط ${lineDraft.installments.length + 1}`,
                          dueDate: drafts.meta.periodEndDate || '2026-03-26',
                          rawAmount: '',
                          unit: lineDraft.yearEndUnit,
                        },
                      ],
                    })
                  }
                  className="min-h-[38px] inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-slate-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>قسط جدید</span>
                </button>
              </div>

              {lineDraft.installments.map((inst, idx) => (
                <div
                  key={`${inst.installmentId}-${idx}`}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3"
                >
                  <input
                    type="text"
                    aria-label={`شناسه قسط ${idx + 1}`}
                    value={inst.installmentId}
                    onChange={(e) => {
                      const next = lineDraft.installments.map((row, i) =>
                        i === idx ? { ...row, installmentId: e.target.value } : row
                      );
                      coordinator.setLineDraft(caseId, { ...lineDraft, installments: next });
                    }}
                    placeholder="شناسه"
                    className="min-h-[40px] rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs bidi-ltr"
                  />
                  <input
                    type="text"
                    aria-label={`عنوان قسط ${idx + 1}`}
                    value={inst.labelFa}
                    onChange={(e) => {
                      const next = lineDraft.installments.map((row, i) =>
                        i === idx ? { ...row, labelFa: e.target.value } : row
                      );
                      coordinator.setLineDraft(caseId, { ...lineDraft, installments: next });
                    }}
                    placeholder="عنوان فارسی"
                    className="min-h-[40px] rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs"
                  />
                  <input
                    type="text"
                    aria-label={`تاریخ سررسید قسط ${idx + 1}`}
                    value={inst.dueDate}
                    onChange={(e) => {
                      const next = lineDraft.installments.map((row, i) =>
                        i === idx ? { ...row, dueDate: e.target.value } : row
                      );
                      coordinator.setLineDraft(caseId, { ...lineDraft, installments: next });
                    }}
                    placeholder="YYYY-MM-DD"
                    className="min-h-[40px] rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs bidi-ltr"
                  />
                  <input
                    type="text"
                    aria-label={`مبلغ قسط ${idx + 1}`}
                    value={inst.rawAmount}
                    onChange={(e) => {
                      const next = lineDraft.installments.map((row, i) =>
                        i === idx ? { ...row, rawAmount: e.target.value } : row
                      );
                      coordinator.setLineDraft(caseId, { ...lineDraft, installments: next });
                    }}
                    placeholder="مبلغ"
                    className="min-h-[40px] rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs bidi-ltr"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Mixed Pool Fields */}
        {lineDraft.kind === 'synthetic_mixed_pool' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="mp-account" className="block text-sm font-medium text-slate-800 mb-1">
                شناسه حساب
              </label>
              <input
                id="mp-account"
                type="text"
                value={lineDraft.accountId}
                onChange={(e) =>
                  coordinator.setLineDraft(caseId, { ...lineDraft, accountId: e.target.value })
                }
                placeholder="SYNTH-ACC-MIXED"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr"
              />
            </div>
            <div>
              <label htmlFor="mp-origins" className="block text-sm font-medium text-slate-800 mb-1">
                منشأهای متمایز (با ویرگول انگلیسی)
              </label>
              <input
                id="mp-origins"
                type="text"
                value={lineDraft.distinctOriginsText}
                onChange={(e) =>
                  coordinator.setLineDraft(caseId, {
                    ...lineDraft,
                    distinctOriginsText: e.target.value,
                  })
                }
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr"
              />
            </div>
            <div>
              <label htmlFor="mp-rule-ref" className="block text-sm font-medium text-slate-800 mb-1">
                ارجاع قاعده تخصیص صریح (خالی = مسدود)
              </label>
              <input
                id="mp-rule-ref"
                type="text"
                value={lineDraft.explicitAllocationRuleRef}
                onChange={(e) =>
                  coordinator.setLineDraft(caseId, {
                    ...lineDraft,
                    explicitAllocationRuleRef: e.target.value,
                  })
                }
                placeholder="اختیاری"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          {lineDraft.editingLineId && (
            <button
              type="button"
              onClick={() => coordinator.switchLineDraftKind(caseId, lineDraft.kind)}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer"
            >
              لغو ویرایش
            </button>
          )}
          <button
            type="submit"
            className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>
              {lineDraft.editingLineId ? 'اعمال ویرایش ردیف در هسته' : 'ثبت ردیف در پرونده'}
            </span>
          </button>
        </div>
      </form>

      {/* Registered Lines Table/List */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between pb-3 border-b border-stone-100">
          <h3 className="text-base font-bold text-slate-900">
            ردیف‌های ثبت‌شده در ورودی معتبر هسته
          </h3>
          <span className="text-xs text-slate-600 tabular-nums-fa">
            {existingLines.length} ردیف
          </span>
        </div>

        {existingLines.length === 0 ? (
          <p className="text-sm text-slate-600 py-3">
            هنوز ردیفی در این پرونده ثبت نشده است. از فرم بالا ردیف اضافه کنید تا محاسبه مصنوعی قابل اجرا باشد.
          </p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {existingLines.map((line) => (
              <li
                key={line.lineId}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{line.labelFa}</span>
                    <span className="text-xs font-mono text-slate-500 bidi-ltr">
                      {line.lineId}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {line.kind === 'synthetic_simple_share' && (
                      <>
                        نوع: سهم ساده مصنوعی (نسبت{' '}
                        <span className="bidi-ltr font-mono">
                          {line.syntheticShareRatio.toFractionString()}
                        </span>
                        ) ·{' '}
                        {line.amountFact
                          ? formatFactSummaryFa(line.amountFact, formatMoneyExactFa)
                          : `مبلغ خام: ${line.rawAmount ?? '—'} ${line.unit ?? ''}`}{' '}
                        · شمول:{' '}
                        {formatFactSummaryFa(line.subjectEligibleFact, (b) =>
                          b ? 'بله' : 'خیر'
                        )}
                      </>
                    )}
                    {line.kind === 'synthetic_external_settlement_estimate' && (
                      <>
                        نوع: برآورد مصالحه بیرونی (
                        {line.scenarioKind === 'twelve_equal_installments_synthetic_1_120'
                          ? '۱/۱۲۰ — ۱۲ قسط مساوی'
                          : '۱/۱۰ — مدت نامعلوم'}
                        ) · مبنا: {formatFactSummaryFa(line.baseAmountFact, formatMoneyExactFa)} ·
                        ضریب:{' '}
                        {formatFactSummaryFa(line.adjustmentFactorFact, (r) =>
                          r.toExactDisplayString()
                        )}
                      </>
                    )}
                    {line.kind === 'synthetic_installment_window_5d' && (
                      <>
                        نوع: پنجره ۵ روزه اقساط · موجودی پایان سال:{' '}
                        <span className="bidi-ltr">{formatMoneyExactFa(line.yearEndBalance)}</span> ·{' '}
                        {line.installments.length} قسط
                      </>
                    )}
                    {line.kind === 'synthetic_mixed_pool' && (
                      <>
                        نوع: حساب مختلط (<span className="bidi-ltr">{line.accountId}</span>) ·
                        منشأها: <span className="bidi-ltr">{line.distinctOrigins.join(', ')}</span> ·
                        قاعده: {line.explicitAllocationRuleRef ?? 'تعیین‌نشده (مسدود)'}
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => coordinator.loadLineIntoDraft(caseId, line.lineId)}
                    className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-stone-50 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>ویرایش</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => coordinator.removeLine(caseId, line.lineId)}
                    className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>حذف</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
