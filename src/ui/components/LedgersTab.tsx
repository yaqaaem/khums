import { ArrowLeftRight, PlusCircle, ShieldAlert, CheckCircle2, MinusCircle } from 'lucide-react';
import {
  SUPPORTED_CURRENCY_UNITS,
  type CurrencyUnit,
  type LotOriginStatus,
} from '../../core/index.js';
import type { ActiveCaseSnapshot, KhumsYarAppCoordinator } from '../../app/index.js';
import {
  LOT_ORIGIN_LABELS_FA,
  formatCurrencyUnitFa,
  formatMoneyExactFa,
} from '../formatters.js';

interface LedgersTabProps {
  readonly coordinator: KhumsYarAppCoordinator;
  readonly activeCase: ActiveCaseSnapshot;
}

const ORIGIN_STATUSES: readonly LotOriginStatus[] = [
  'un_khumsed',
  'khumsed',
  'exempt_synthetic',
  'mixed_unknown',
];

export function LedgersTab({ coordinator, activeCase }: LedgersTabProps) {
  const { caseId, workspace, drafts, lastMixedPoolCheck } = activeCase;
  const { assetLot, transfer, deduction, mixedPoolCheck } = drafts;
  const lots = workspace.assetLedger.lots;
  const transferEvents = workspace.assetLedger.transferEvents;
  const appliedDeductions = workspace.deductionLedger.appliedDeductions;
  const transferableLots = lots.filter((l) => l.remainingAmount.amount.isPositive());

  const handleAddLot = (event: React.FormEvent) => {
    event.preventDefault();
    coordinator.addAssetLotFromDraft(caseId);
  };

  const handleTransfer = (event: React.FormEvent) => {
    event.preventDefault();
    coordinator.transferBetweenAccountsFromDraft(caseId);
  };

  const handleMixedPoolCheck = (event: React.FormEvent) => {
    event.preventDefault();
    coordinator.checkMixedPoolWithdrawal(caseId);
  };

  const handleApplyDeduction = (event: React.FormEvent) => {
    event.preventDefault();
    coordinator.applyDeductionFromDraft(caseId);
  };

  return (
    <div className="space-y-6">
      {/* Asset Lot Registration & List */}
      <section
        aria-labelledby="asset-lots-heading"
        className="rounded-2xl border border-stone-200 bg-white p-5 space-y-5"
      >
        <div className="pb-3 border-b border-stone-100">
          <h2 id="asset-lots-heading" className="text-base font-bold text-slate-900">
            دفتر اجزای دارایی و منشأ (Asset Ledger)
          </h2>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            هر جزء دارایی با شناسه مستقل، حساب و وضعیت منشأ (تخمیس‌شده، تخمیس‌نشده، معاف مصنوعی یا مختلط) در هسته ثبت می‌شود.
          </p>
        </div>

        <form onSubmit={handleAddLot} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lot-account-id" className="block text-sm font-medium text-slate-800 mb-1">
                شناسه حساب مصنوعی
              </label>
              <input
                id="lot-account-id"
                type="text"
                value={assetLot.accountId}
                onChange={(e) =>
                  coordinator.updateAssetLotDraft(caseId, { accountId: e.target.value })
                }
                placeholder="SYNTH-ACC-01"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr font-mono"
              />
            </div>

            <div>
              <label htmlFor="lot-label" className="block text-sm font-medium text-slate-800 mb-1">
                عنوان جزء دارایی
              </label>
              <input
                id="lot-label"
                type="text"
                value={assetLot.labelFa}
                onChange={(e) =>
                  coordinator.updateAssetLotDraft(caseId, { labelFa: e.target.value })
                }
                placeholder="مثلاً: مانده پس‌انداز حقوق مصنوعی"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="lot-origin" className="block text-sm font-medium text-slate-800 mb-1">
                وضعیت منشأ دارایی
              </label>
              <select
                id="lot-origin"
                value={assetLot.originStatus}
                onChange={(e) =>
                  coordinator.updateAssetLotDraft(caseId, {
                    originStatus: e.target.value as LotOriginStatus,
                  })
                }
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                {ORIGIN_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {LOT_ORIGIN_LABELS_FA[status]}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="lot-amount" className="block text-sm font-medium text-slate-800 mb-1">
                  مبلغ اولیه
                </label>
                <input
                  id="lot-amount"
                  type="text"
                  inputMode="decimal"
                  value={assetLot.rawAmount}
                  onChange={(e) =>
                    coordinator.updateAssetLotDraft(caseId, { rawAmount: e.target.value })
                  }
                  placeholder="مثلاً: 10000000"
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm tabular-nums-fa"
                />
              </div>
              <div>
                <label htmlFor="lot-unit" className="block text-sm font-medium text-slate-800 mb-1">
                  واحد پول صریح
                </label>
                <select
                  id="lot-unit"
                  value={assetLot.unit}
                  onChange={(e) =>
                    coordinator.updateAssetLotDraft(caseId, {
                      unit: e.target.value as CurrencyUnit | '',
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">انتخاب واحد…</option>
                  {SUPPORTED_CURRENCY_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {formatCurrencyUnitFa(u)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            <span>ثبت جزء دارایی در دفتر موقت</span>
          </button>
        </form>

        {/* Registered Lots List */}
        <div className="pt-3 border-t border-stone-100">
          <h3 className="text-sm font-bold text-slate-900 mb-3">
            اجزای دارایی ثبت‌شده ({lots.length})
          </h3>
          {lots.length === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-4 text-xs text-slate-600">
              هنوز هیچ جزء دارایی در این پرونده ثبت نشده است.
            </p>
          ) : (
            <div className="space-y-2.5">
              {lots.map((lot) => (
                <div
                  key={lot.lotId}
                  className="rounded-xl border border-stone-200 bg-stone-50/50 p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{lot.labelFa}</span>
                    <span className="font-mono text-slate-600 bidi-ltr">
                      {lot.lotId} · {lot.accountId}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700">
                    <span>منشأ: {LOT_ORIGIN_LABELS_FA[lot.originStatus]}</span>
                    <span className="tabular-nums-fa">
                      اولیه: {formatMoneyExactFa(lot.initialAmount)}
                    </span>
                    <span className="tabular-nums-fa font-semibold text-emerald-900">
                      مانده فعلی: {formatMoneyExactFa(lot.remainingAmount)}
                    </span>
                  </div>
                  {(lot.parentLotId || lot.transferEventId) && (
                    <p className="text-[11px] text-slate-500">
                      تبار انتقال: والد{' '}
                      <span className="font-mono bidi-ltr">{lot.parentLotId ?? '—'}</span> · رخداد{' '}
                      <span className="font-mono bidi-ltr">{lot.transferEventId ?? '—'}</span>
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Atomic Inter-Account Transfer */}
      <section
        aria-labelledby="transfer-heading"
        className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4"
      >
        <div className="pb-3 border-b border-stone-100">
          <h2 id="transfer-heading" className="text-base font-bold text-slate-900">
            انتقال بین‌حسابی اتمی (بدون دوباره‌شماری)
          </h2>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            در انتقال بین دو حساب متفاوت، مانده جزء مبدأ کاهش یافته و جزء مقصد هم‌ارزش با حفظ منشأ ساخته می‌شود تا جمع کل دارایی دوباره‌شماری نشود.
          </p>
        </div>

        <form onSubmit={handleTransfer} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="transfer-source-lot" className="block text-sm font-medium text-slate-800 mb-1">
                انتخاب جزء دارایی مبدأ
              </label>
              <select
                id="transfer-source-lot"
                value={transfer.sourceLotId}
                onChange={(e) => {
                  const selectedId = e.target.value;
                  const found = lots.find((l) => l.lotId === selectedId);
                  coordinator.updateTransferDraft(caseId, {
                    sourceLotId: selectedId,
                    ...(found
                      ? {
                          fromAccountId: found.accountId,
                          unit: found.remainingAmount.unit,
                        }
                      : {}),
                  });
                }}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">انتخاب جزء دارایی با مانده مثبت…</option>
                {transferableLots.map((lot) => (
                  <option key={lot.lotId} value={lot.lotId}>
                    {lot.lotId} ({lot.accountId}) — مانده {formatMoneyExactFa(lot.remainingAmount)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="transfer-from-acc" className="block text-sm font-medium text-slate-800 mb-1">
                حساب مبدأ
              </label>
              <input
                id="transfer-from-acc"
                type="text"
                value={transfer.fromAccountId}
                onChange={(e) =>
                  coordinator.updateTransferDraft(caseId, { fromAccountId: e.target.value })
                }
                placeholder="SYNTH-ACC-01"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr font-mono"
              />
            </div>

            <div>
              <label htmlFor="transfer-to-acc" className="block text-sm font-medium text-slate-800 mb-1">
                حساب مقصد (متفاوت از مبدأ)
              </label>
              <input
                id="transfer-to-acc"
                type="text"
                value={transfer.toAccountId}
                onChange={(e) =>
                  coordinator.updateTransferDraft(caseId, { toAccountId: e.target.value })
                }
                placeholder="SYNTH-ACC-02"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="transfer-amount" className="block text-sm font-medium text-slate-800 mb-1">
                  مبلغ انتقال
                </label>
                <input
                  id="transfer-amount"
                  type="text"
                  inputMode="decimal"
                  value={transfer.rawAmount}
                  onChange={(e) =>
                    coordinator.updateTransferDraft(caseId, { rawAmount: e.target.value })
                  }
                  placeholder="مثلاً: 2500000"
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm tabular-nums-fa"
                />
              </div>
              <div>
                <label htmlFor="transfer-unit" className="block text-sm font-medium text-slate-800 mb-1">
                  واحد پول
                </label>
                <select
                  id="transfer-unit"
                  value={transfer.unit}
                  onChange={(e) =>
                    coordinator.updateTransferDraft(caseId, {
                      unit: e.target.value as CurrencyUnit | '',
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">انتخاب واحد…</option>
                  {SUPPORTED_CURRENCY_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {formatCurrencyUnitFa(u)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="transfer-label" className="block text-sm font-medium text-slate-800 mb-1">
              شرح اختیاری جزء مقصد
            </label>
            <input
              id="transfer-label"
              type="text"
              value={transfer.labelFa}
              onChange={(e) =>
                coordinator.updateTransferDraft(caseId, { labelFa: e.target.value })
              }
              placeholder="مثلاً: انتقال به حساب دوم مصنوعی"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            className="min-h-[46px] inline-flex items-center gap-2 rounded-xl border border-emerald-800 bg-emerald-50 px-5 py-2.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-100 cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
            <span>اجرای انتقال اتمی بین‌حسابی</span>
          </button>
        </form>

        {transferEvents.length > 0 && (
          <div className="pt-3 border-t border-stone-100 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              رخدادهای انتقال ثبت‌شده ({transferEvents.length})
            </h3>
            {transferEvents.map((ev) => (
              <div
                key={ev.eventId}
                className="rounded-xl border border-stone-200 bg-stone-50/50 p-3 text-xs flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-mono bidi-ltr text-slate-700">
                  {ev.eventId}: {ev.fromAccountId} → {ev.toAccountId}
                </span>
                <span className="tabular-nums-fa font-semibold text-slate-900">
                  {formatMoneyExactFa(ev.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Mixed-Pool Withdrawal Guard */}
      <section
        aria-labelledby="mixed-pool-guard-heading"
        className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4"
      >
        <div className="pb-3 border-b border-stone-100">
          <h2 id="mixed-pool-guard-heading" className="text-base font-bold text-slate-900">
            بررسی برداشت از حساب مختلط (بدون فرض خودکار FIFO/LIFO)
          </h2>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            اگر در یک حساب اجزایی با منشأهای متفاوت (مثل تخمیس‌شده و تخمیس‌نشده) وجود داشته باشد، هسته بدون ارجاع قاعده صریح از حدس FIFO/LIFO/تناسبی خودداری می‌کند.
          </p>
        </div>

        <form onSubmit={handleMixedPoolCheck} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div>
            <label htmlFor="mp-check-acc" className="block text-sm font-medium text-slate-800 mb-1">
              شناسه حساب برای بررسی
            </label>
            <input
              id="mp-check-acc"
              type="text"
              value={mixedPoolCheck.accountId}
              onChange={(e) =>
                coordinator.updateMixedPoolCheckDraft(caseId, { accountId: e.target.value })
              }
              placeholder="SYNTH-ACC-01"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr font-mono"
            />
          </div>
          <div>
            <label htmlFor="mp-check-rule" className="block text-sm font-medium text-slate-800 mb-1">
              ارجاع قاعده صریح تخصیص (اختیاری)
            </label>
            <input
              id="mp-check-rule"
              type="text"
              value={mixedPoolCheck.explicitAllocationRuleRef}
              onChange={(e) =>
                coordinator.updateMixedPoolCheckDraft(caseId, {
                  explicitAllocationRuleRef: e.target.value,
                })
              }
              placeholder="خالی بگذارید تا مسدودسازی تست شود"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr font-mono"
            />
          </div>
          <button
            type="submit"
            className="min-h-[44px] rounded-xl border border-slate-800 bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            بررسی وضعیت برداشت حساب
          </button>
        </form>

        {lastMixedPoolCheck && (
          <div
            className={`rounded-xl border p-4 text-xs space-y-1.5 ${
              lastMixedPoolCheck.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-sm">
              {lastMixedPoolCheck.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {lastMixedPoolCheck.ok
                  ? lastMixedPoolCheck.strategyUsed === 'single_origin_unambiguous'
                    ? 'برداشت بدون ابهام (تک‌منشأ)'
                    : `برداشت با قاعده صریح (${lastMixedPoolCheck.ruleRef})`
                  : `توقف محافظه‌کارانه (${lastMixedPoolCheck.code})`}
              </span>
            </div>
            {!lastMixedPoolCheck.ok && (
              <>
                <p className="leading-relaxed">{lastMixedPoolCheck.messageFa}</p>
                {lastMixedPoolCheck.distinctOrigins.length > 0 && (
                  <p>
                    منشأهای موجود:{' '}
                    {lastMixedPoolCheck.distinctOrigins
                      .map((o) => LOT_ORIGIN_LABELS_FA[o])
                      .join('، ')}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </section>

      {/* Deduction Ledger */}
      <section
        aria-labelledby="deduction-ledger-heading"
        className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4"
      >
        <div className="pb-3 border-b border-stone-100">
          <h2 id="deduction-ledger-heading" className="text-base font-bold text-slate-900">
            دفتر کسور و اقساط اعمال‌شده (جلوگیری از کسر تکراری و منفی‌شدن)
          </h2>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            هر شناسه کسر تنها یک‌بار قابل اعمال است و اگر مبلغ کسر از موجودی پایه بیشتر باشد، هسته به‌جای صفرکردن خودکار، خطای صریح برمی‌گرداند.
          </p>
        </div>

        <form onSubmit={handleApplyDeduction} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ded-id" className="block text-sm font-medium text-slate-800 mb-1">
                شناسه یکتای کسر (اختیاری؛ برای آزمایش تکرار پر کنید)
              </label>
              <input
                id="ded-id"
                type="text"
                value={deduction.deductionId}
                onChange={(e) =>
                  coordinator.updateDeductionDraft(caseId, { deductionId: e.target.value })
                }
                placeholder="مثلاً: DED-TEST-01"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr font-mono"
              />
            </div>

            <div>
              <label htmlFor="ded-target" className="block text-sm font-medium text-slate-800 mb-1">
                شناسه ردیف هدف
              </label>
              <input
                id="ded-target"
                type="text"
                value={deduction.targetLineId}
                onChange={(e) =>
                  coordinator.updateDeductionDraft(caseId, { targetLineId: e.target.value })
                }
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr font-mono"
              />
            </div>

            <div>
              <label htmlFor="ded-balance" className="block text-sm font-medium text-slate-800 mb-1">
                موجودی پایه فعلی
              </label>
              <input
                id="ded-balance"
                type="text"
                inputMode="decimal"
                value={deduction.currentBalanceRaw}
                onChange={(e) =>
                  coordinator.updateDeductionDraft(caseId, {
                    currentBalanceRaw: e.target.value,
                  })
                }
                placeholder="مثلاً: 5000000"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm tabular-nums-fa"
              />
            </div>

            <div>
              <label htmlFor="ded-amount" className="block text-sm font-medium text-slate-800 mb-1">
                مبلغ کسر
              </label>
              <input
                id="ded-amount"
                type="text"
                inputMode="decimal"
                value={deduction.deductionAmountRaw}
                onChange={(e) =>
                  coordinator.updateDeductionDraft(caseId, {
                    deductionAmountRaw: e.target.value,
                  })
                }
                placeholder="مثلاً: 1200000"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm tabular-nums-fa"
              />
            </div>

            <div>
              <label htmlFor="ded-unit" className="block text-sm font-medium text-slate-800 mb-1">
                واحد پول صریح
              </label>
              <select
                id="ded-unit"
                value={deduction.unit}
                onChange={(e) =>
                  coordinator.updateDeductionDraft(caseId, {
                    unit: e.target.value as CurrencyUnit | '',
                  })
                }
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">انتخاب واحد…</option>
                {SUPPORTED_CURRENCY_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {formatCurrencyUnitFa(u)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ded-reason" className="block text-sm font-medium text-slate-800 mb-1">
                شرح کسر آزمایشی
              </label>
              <input
                id="ded-reason"
                type="text"
                value={deduction.reasonFa}
                onChange={(e) =>
                  coordinator.updateDeductionDraft(caseId, { reasonFa: e.target.value })
                }
                placeholder="مثلاً: کسر قسط مؤونه آزمایشی"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            className="min-h-[46px] inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-stone-100 px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-stone-200 cursor-pointer"
          >
            <MinusCircle className="w-4 h-4" aria-hidden="true" />
            <span>ثبت کسر در دفتر کسور</span>
          </button>
        </form>

        {appliedDeductions.length > 0 && (
          <div className="pt-3 border-t border-stone-100 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              کسور ثبت‌شده ({appliedDeductions.length})
            </h3>
            {appliedDeductions.map((item) => (
              <div
                key={item.deductionId}
                className="rounded-xl border border-stone-200 bg-stone-50/50 p-3 text-xs flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-mono bidi-ltr font-semibold text-slate-900">
                    {item.deductionId}
                  </span>{' '}
                  <span className="text-slate-600">
                    (ردیف هدف: <span className="font-mono bidi-ltr">{item.targetLineId}</span>) —{' '}
                    {item.reasonFa}
                  </span>
                </div>
                <span className="tabular-nums-fa font-semibold text-slate-900">
                  {formatMoneyExactFa(item.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
