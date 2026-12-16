import { Plus, Trash2, AlertTriangle, RefreshCw } from 'lucide-react';
import {
  SELECTED_MARAJI_IDS,
  SUPPORTED_CURRENCY_UNITS,
  type CalendarSystem,
  type CurrencyUnit,
  type PeriodMode,
  type SelectedMarjaId,
} from '../../core/index.js';
import type {
  ActiveCaseSnapshot,
  KhumsYarAppCoordinator,
} from '../../app/index.js';
import {
  CALENDAR_SYSTEM_LABELS_FA,
  PERIOD_MODE_LABELS_FA,
  formatCurrencyUnitFa,
  formatMarjaNameFa,
} from '../formatters.js';

interface ContextPeriodTabProps {
  readonly coordinator: KhumsYarAppCoordinator;
  readonly activeCase: ActiveCaseSnapshot;
}

const PERIOD_MODES: readonly PeriodMode[] = [
  'single_annual',
  'per_income_anniversary',
  'dual_business_personal',
  'unestablished',
];

const CALENDAR_SYSTEMS: readonly CalendarSystem[] = [
  'jalali',
  'hijri_lunar',
  'gregorian',
];

export function ContextPeriodTab({
  coordinator,
  activeCase,
}: ContextPeriodTabProps) {
  const { caseId, drafts, workspace } = activeCase;
  const meta = drafts.meta;
  const fxDraft = drafts.exchangeRate;

  const formattedStart = coordinator.formatDate(
    meta.periodStartDate,
    meta.calendarSystem
  );
  const formattedEnd = coordinator.formatDate(
    meta.periodEndDate,
    meta.calendarSystem
  );
  const formattedEffective = coordinator.formatDate(
    meta.effectiveDate,
    meta.calendarSystem
  );

  const primaryPack = workspace.registeredPacks.find(
    (p) => p.marjaId === meta.primaryMarjaId
  );

  const handleSaveContext = (e: React.FormEvent) => {
    e.preventDefault();
    coordinator.applyCaseMetaAndPeriod(caseId);
  };

  const handleAddRate = (e: React.FormEvent) => {
    e.preventDefault();
    coordinator.addExchangeRateFromDraft(caseId);
  };

  return (
    <div className="space-y-6">
      {/* Taqlid Context & Period Policy */}
      <form
        onSubmit={handleSaveContext}
        className="rounded-2xl border border-stone-200 bg-white p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              مرجع، زمینه تقلید و سیاست دوره
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              تغییر پیش‌نویس تا پیش از فشردن «اعمال در هسته» روی محاسبه اثر نمی‌گذارد.
            </p>
          </div>
          {primaryPack && (
            <span className="text-xs text-slate-700">
              وضعیت بسته مرجع اصلی:{' '}
              <strong
                className={
                  primaryPack.coverageStatus === 'empty_not_covered'
                    ? 'text-rose-800'
                    : 'text-emerald-900'
                }
              >
                {primaryPack.coverageStatus === 'empty_not_covered'
                  ? 'خالی (خارج از پوشش)'
                  : `پوشش مصنوعی (${primaryPack.rules.length} قاعده)`}
              </strong>
            </span>
          )}
        </div>

        {primaryPack?.coverageStatus === 'empty_not_covered' && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-950 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              بسته مصنوعی این مرجع خالی است (`empty_not_covered`). در محاسبه، تمام ردیف‌ها با وضعیت صریح
              «خارج از پوشش بسته مرجع» برمی‌گردند و هیچ قاعده‌ای از سه مرجع دیگر جایگزین نمی‌شود.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="ctx-primary-marja" className="block text-sm font-medium text-slate-800 mb-1">
              مرجع اصلی (چهار مرجع منتخب)
            </label>
            <select
              id="ctx-primary-marja"
              value={meta.primaryMarjaId}
              onChange={(e) =>
                coordinator.updateMetaDraft(caseId, {
                  primaryMarjaId: e.target.value as SelectedMarjaId,
                })
              }
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              {SELECTED_MARAJI_IDS.map((id) => (
                <option key={id} value={id}>
                  {formatMarjaNameFa(id)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ctx-baqa-marja" className="block text-sm font-medium text-slate-800 mb-1">
              مرجع اذن بقاء (اختیاری)
            </label>
            <select
              id="ctx-baqa-marja"
              value={meta.baqaPermissionMarjaId}
              onChange={(e) =>
                coordinator.updateMetaDraft(caseId, {
                  baqaPermissionMarjaId: e.target.value as SelectedMarjaId | '',
                })
              }
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">ندارد</option>
              {SELECTED_MARAJI_IDS.map((id) => (
                <option key={id} value={id}>
                  {formatMarjaNameFa(id)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ctx-precaution-marja" className="block text-sm font-medium text-slate-800 mb-1">
              مرجع رجوع در احتیاط واجب (اختیاری)
            </label>
            <select
              id="ctx-precaution-marja"
              value={meta.precautionFallbackMarjaId}
              onChange={(e) =>
                coordinator.updateMetaDraft(caseId, {
                  precautionFallbackMarjaId: e.target.value as SelectedMarjaId | '',
                })
              }
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">ندارد</option>
              {SELECTED_MARAJI_IDS.map((id) => (
                <option key={id} value={id}>
                  {formatMarjaNameFa(id)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="ctx-period-id" className="block text-sm font-medium text-slate-800 mb-1">
              شناسه دوره
            </label>
            <input
              id="ctx-period-id"
              type="text"
              value={meta.periodId}
              onChange={(e) =>
                coordinator.updateMetaDraft(caseId, { periodId: e.target.value })
              }
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr"
            />
          </div>

          <div>
            <label htmlFor="ctx-period-mode" className="block text-sm font-medium text-slate-800 mb-1">
              حالت سال خمسی (PeriodMode)
            </label>
            <select
              id="ctx-period-mode"
              value={meta.periodMode}
              onChange={(e) =>
                coordinator.updateMetaDraft(caseId, {
                  periodMode: e.target.value as PeriodMode,
                })
              }
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              {PERIOD_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {PERIOD_MODE_LABELS_FA[mode]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ctx-calendar" className="block text-sm font-medium text-slate-800 mb-1">
              تقویم نمایشی
            </label>
            <select
              id="ctx-calendar"
              value={meta.calendarSystem}
              onChange={(e) =>
                coordinator.updateMetaDraft(caseId, {
                  calendarSystem: e.target.value as CalendarSystem,
                })
              }
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              {CALENDAR_SYSTEMS.map((sys) => (
                <option key={sys} value={sys}>
                  {CALENDAR_SYSTEM_LABELS_FA[sys]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="ctx-start-date" className="block text-sm font-medium text-slate-800 mb-1">
              تاریخ شروع دوره (ISO)
            </label>
            <input
              id="ctx-start-date"
              type="text"
              value={meta.periodStartDate}
              onChange={(e) =>
                coordinator.updateMetaDraft(caseId, { periodStartDate: e.target.value })
              }
              placeholder="2025-03-21"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr"
            />
            <p className="mt-1 text-xs text-slate-600">
              نمایش ({formattedStart.calendarLabelFa}): <strong>{formattedStart.formattedFa}</strong>
            </p>
          </div>

          <div>
            <label htmlFor="ctx-end-date" className="block text-sm font-medium text-slate-800 mb-1">
              تاریخ سرسال / پایان دوره (ISO)
            </label>
            <input
              id="ctx-end-date"
              type="text"
              value={meta.periodEndDate}
              onChange={(e) =>
                coordinator.updateMetaDraft(caseId, { periodEndDate: e.target.value })
              }
              placeholder="2026-03-21"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr"
            />
            <p className="mt-1 text-xs text-slate-600">
              نمایش ({formattedEnd.calendarLabelFa}): <strong>{formattedEnd.formattedFa}</strong>
            </p>
          </div>

          <div>
            <label htmlFor="ctx-effective-date" className="block text-sm font-medium text-slate-800 mb-1">
              تاریخ مؤثر زمینه تقلید (ISO)
            </label>
            <input
              id="ctx-effective-date"
              type="text"
              value={meta.effectiveDate}
              onChange={(e) =>
                coordinator.updateMetaDraft(caseId, { effectiveDate: e.target.value })
              }
              placeholder="2026-03-21"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr"
            />
            <p className="mt-1 text-xs text-slate-600">
              نمایش: <strong>{formattedEffective.formattedFa}</strong>
            </p>
          </div>
        </div>

        {formattedEnd.caveatFa && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
            {formattedEnd.caveatFa}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>اعمال مرجع و دوره در هسته</span>
          </button>
        </div>
      </form>

      {/* Synthetic Packs Registry Inspection & Toggle */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
        <div className="pb-3 border-b border-stone-100">
          <h3 className="text-base font-bold text-slate-900">
            بسته‌های مصنوعی ثبت‌شده در رجیستری این پرونده
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            تغییر بسته مرتبط با مرجع فعال پرونده بلافاصله snapshot فعال را منقضی می‌کند (برای آزمون نبود پوشش و انقضای نتیجه).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {SELECTED_MARAJI_IDS.map((marjaId) => {
            const pack = workspace.registeredPacks.find((p) => p.marjaId === marjaId);
            const isEmpty = !pack || pack.coverageStatus === 'empty_not_covered';
            return (
              <div
                key={marjaId}
                className="rounded-xl border border-stone-200 bg-stone-50/50 p-3.5 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {formatMarjaNameFa(marjaId)}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        isEmpty ? 'text-rose-800' : 'text-emerald-900'
                      }`}
                    >
                      {isEmpty ? 'خالی / بدون پوشش' : 'پوشش مصنوعی'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 bidi-ltr font-mono">
                    {pack ? `${pack.packId}@${pack.packVersion}` : 'ثبت‌نشده'}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    قواعد مصنوعی: <strong className="tabular-nums-fa">{pack?.rules.length ?? 0}</strong> ·
                    حالت‌های دوره:{' '}
                    <span className="bidi-ltr">
                      {pack && pack.supportedPeriodModes.length > 0
                        ? pack.supportedPeriodModes.join(', ')
                        : '—'}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      coordinator.toggleMarjaPackCoverage(caseId, marjaId, 'default_synthetic')
                    }
                    className="min-h-[40px] flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-stone-100 cursor-pointer"
                  >
                    بارگذاری بسته نمونه
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      coordinator.toggleMarjaPackCoverage(caseId, marjaId, 'empty_not_covered')
                    }
                    className="min-h-[40px] flex-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-900 hover:bg-rose-50 cursor-pointer"
                  >
                    بسته خالی (آزمون نبود پوشش)
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Directional Exchange Rates */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
        <div className="pb-3 border-b border-stone-100">
          <h3 className="text-base font-bold text-slate-900">
            نرخ‌های تبدیل جهت‌دار مصنوعی (اختیاری)
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            نرخ تبدیل ارز هرگز حدس زده یا معکوسِ ضمنی نمی‌شود؛ ریال و تومان ضریب ثابت ۱۰ دارند.
          </p>
        </div>

        <form onSubmit={handleAddRate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label htmlFor="fx-from" className="block text-xs font-medium text-slate-800 mb-1">
              از واحد
            </label>
            <select
              id="fx-from"
              value={fxDraft.fromUnit}
              onChange={(e) =>
                coordinator.updateExchangeRateDraft(caseId, {
                  fromUnit: e.target.value as CurrencyUnit | '',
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
          <div>
            <label htmlFor="fx-to" className="block text-xs font-medium text-slate-800 mb-1">
              به واحد
            </label>
            <select
              id="fx-to"
              value={fxDraft.toUnit}
              onChange={(e) =>
                coordinator.updateExchangeRateDraft(caseId, {
                  toUnit: e.target.value as CurrencyUnit | '',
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
          <div>
            <label htmlFor="fx-rate" className="block text-xs font-medium text-slate-800 mb-1">
              نرخ دقیق (اعشاری یا کسر)
            </label>
            <input
              id="fx-rate"
              type="text"
              value={fxDraft.rateText}
              onChange={(e) =>
                coordinator.updateExchangeRateDraft(caseId, { rateText: e.target.value })
              }
              placeholder="مثلاً 900000"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr"
            />
          </div>
          <div>
            <label htmlFor="fx-date" className="block text-xs font-medium text-slate-800 mb-1">
              تاریخ مؤثر (ISO)
            </label>
            <input
              id="fx-date"
              type="text"
              value={fxDraft.effectiveDate}
              onChange={(e) =>
                coordinator.updateExchangeRateDraft(caseId, { effectiveDate: e.target.value })
              }
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm bidi-ltr"
            />
          </div>
          <button
            type="submit"
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>افزودن نرخ</span>
          </button>
        </form>

        {(workspace.caseInput?.exchangeRates ?? []).length > 0 && (
          <ul className="divide-y divide-stone-100 border-t border-stone-100 pt-2">
            {(workspace.caseInput?.exchangeRates ?? []).map((r) => (
              <li
                key={r.rateId}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono bidi-ltr text-slate-600">{r.rateId}</span>
                  <span>·</span>
                  <strong className="bidi-ltr">
                    1 {r.fromUnit} = {r.rate.toExactDisplayString()} {r.toUnit}
                  </strong>
                  <span>·</span>
                  <span className="bidi-ltr text-slate-600">{r.effectiveDate}</span>
                  <span>·</span>
                  <span className="text-slate-600">{r.source}</span>
                </div>
                <button
                  type="button"
                  onClick={() => coordinator.removeExchangeRate(caseId, r.rateId)}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-rose-800 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>حذف</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
