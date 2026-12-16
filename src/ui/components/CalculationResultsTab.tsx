import { useState } from 'react';
import {
  Calculator,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  History,
  FileText,
  Scale,
} from 'lucide-react';
import type { CalculationSnapshot } from '../../core/index.js';
import type { ActiveCaseSnapshot, KhumsYarAppCoordinator } from '../../app/index.js';
import {
  COMPLETENESS_STATUS_META,
  RESOLUTION_STATUS_META,
  formatCurrencyUnitFa,
  formatMarjaNameFa,
  formatMoneyExactFa,
  toneClasses,
} from '../formatters.js';

interface CalculationResultsTabProps {
  readonly coordinator: KhumsYarAppCoordinator;
  readonly activeCase: ActiveCaseSnapshot;
}

export function CalculationResultsTab({
  coordinator,
  activeCase,
}: CalculationResultsTabProps) {
  const { caseId, workspace, lastReportText } = activeCase;
  const [expandedLines, setExpandedLines] = useState<Readonly<Record<string, boolean>>>({});
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);

  const activeSnapshot = workspace.activeSnapshot;
  const latestSnapshot =
    workspace.snapshotHistory.length > 0
      ? workspace.snapshotHistory[workspace.snapshotHistory.length - 1]
      : undefined;

  const displayedSnapshot: CalculationSnapshot | undefined =
    (selectedHistoryId
      ? workspace.snapshotHistory.find((s) => s.snapshotId === selectedHistoryId)
      : undefined) ??
    activeSnapshot ??
    latestSnapshot;

  const toggleLineTrace = (lineId: string) => {
    setExpandedLines((prev) => ({ ...prev, [lineId]: !prev[lineId] }));
  };

  return (
    <div className="space-y-6">
      {/* Primary Calculation Action Card */}
      <section
        aria-labelledby="calc-action-heading"
        className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 id="calc-action-heading" className="text-base font-bold text-slate-900">
              محاسبه مصنوعی، شفافیت ارجاعات و سابقه نسخه‌ها
            </h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              محاسبه مستقیماً توسط هسته P0 اجرا می‌شود؛ هر بار محاسبه یک نسخه تغییرناپذیر (Snapshot) می‌سازد و نسخه‌های قبلی را بازنویسی نمی‌کند.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const res = coordinator.calculate(caseId);
              if (res.ok) {
                setSelectedHistoryId(res.snapshot.snapshotId);
              }
            }}
            disabled={!workspace.caseInput}
            className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
          >
            <Calculator className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>اجرای محاسبه مصنوعی</span>
          </button>
        </div>

        {/* Persistent Invalidation Banner */}
        {workspace.hasPendingRecalculation && workspace.snapshotHistory.length > 0 && (
          <div
            role="status"
            className="rounded-xl border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950 flex items-start gap-3"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-800" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-bold">نتیجه محاسبه قبلی منقضی شده است</p>
              <p className="text-xs leading-relaxed">
                ورودی پرونده، بسته مرجع یا دفتر دارایی/کسور تغییر کرده است؛ آخرین نسخه محاسبه قبلی به وضعیت منقضی (superseded) منتقل شده و دیگر نتیجه معتبر فعلی نیست. برای دریافت نتیجه به‌روز، دکمه «اجرای محاسبه مصنوعی» را بزنید.
              </p>
            </div>
          </div>
        )}

        {!workspace.caseInput && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
            این پرونده فاقد ورودی فعال است (احتمالاً فقط یک گزارش واردشده دارد)؛ بنابراین امکان محاسبه مستقیم وجود ندارد. در تب «تبادل JSON» می‌توانید گزارش واردشده را بررسی کنید.
          </div>
        )}
      </section>

      {/* Empty State Before First Calculation */}
      {!displayedSnapshot ? (
        <section className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center space-y-2">
          <p className="text-sm font-bold text-slate-900">
            هنوز هیچ نسخه محاسبه‌ای برای این پرونده اجرا نشده است
          </p>
          <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
            پس از ثبت حداقل یک ردیف ورودی در تب «ردیف‌های ورودی»، دکمه «اجرای محاسبه مصنوعی» را بزنید تا جمع‌های جزئی، ردیف‌های باز، ارجاعات بسته مصنوعی و ردپای گام‌به‌گام نمایش داده شود.
          </p>
        </section>
      ) : (
        <>
          {/* Displayed Snapshot Overview */}
          <section
            aria-labelledby="snapshot-overview-heading"
            className="rounded-2xl border border-stone-200 bg-white p-5 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-stone-100">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id="snapshot-overview-heading" className="text-base font-bold text-slate-900">
                    نتیجه نسخه {displayedSnapshot.version} (
                    <span className="font-mono bidi-ltr">{displayedSnapshot.snapshotId}</span>)
                  </h3>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                      displayedSnapshot.status === 'active'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                        : 'border-amber-300 bg-amber-50 text-amber-950'
                    }`}
                  >
                    {displayedSnapshot.status === 'active'
                      ? 'نسخه فعال فعلی'
                      : 'نسخه منقضی / جایگزین‌شده (superseded)'}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  خروجی آزمایشی مصنوعی (غیرفتوایی —{' '}
                  <span className="font-mono bidi-ltr">isRealFatwa: false</span>) · موتور{' '}
                  <span className="font-mono bidi-ltr">{displayedSnapshot.engineVersion}</span> · مرجع{' '}
                  {formatMarjaNameFa(displayedSnapshot.taqlidContext.primaryMarjaId)}
                </p>
                {displayedSnapshot.invalidationReasonFa && (
                  <p className="text-xs text-amber-900 font-medium">
                    دلیل انقضا: {displayedSnapshot.invalidationReasonFa}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  coordinator.renderPersianReport(caseId, displayedSnapshot.snapshotId)
                }
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-stone-100 cursor-pointer"
              >
                <FileText className="w-4 h-4" aria-hidden="true" />
                <span>نمایش گزارش متنی فارسی</span>
              </button>
            </div>

            {/* Completeness Status Banner */}
            {(() => {
              const meta = COMPLETENESS_STATUS_META[displayedSnapshot.caseCompleteness];
              return (
                <div className={`rounded-xl border p-4 space-y-1 ${toneClasses(meta.tone)}`}>
                  <p className="text-sm font-bold">{meta.labelFa}</p>
                  <p className="text-xs leading-relaxed">{meta.descriptionFa}</p>
                  <div className="pt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium tabular-nums-fa">
                    <span>کل ردیف‌ها: {displayedSnapshot.lines.length}</span>
                    <span>ردیف‌های باز / نامعلوم: {displayedSnapshot.openLineCount}</span>
                    <span>نیازمند صاحب اختیار: {displayedSnapshot.externalAuthorityLineCount}</span>
                    <span>خارج از پوشش بسته: {displayedSnapshot.outOfCoverageLineCount}</span>
                  </div>
                </div>
              );
            })()}

            {/* Partial Known Subtotals by Currency */}
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-slate-900">
                جمع‌های جزئی ردیف‌های پوشیده‌شده به تفکیک ارز (بدون مخلوط‌کردن واحدها)
              </h4>
              {displayedSnapshot.knownSubtotalsByCurrency.length === 0 ? (
                <p className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-xs text-slate-700">
                  هیچ ردیف پوشیده‌شده با مبلغ معلوم برای جمع جزئی وجود ندارد (ردیف‌های نامعلوم، خارج از پوشش یا نیازمند صاحب اختیار به صفر تبدیل یا با هم جمع نمی‌شوند).
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {displayedSnapshot.knownSubtotalsByCurrency.map((sub) => (
                    <div
                      key={sub.unit}
                      className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-1.5"
                    >
                      <p className="text-xs font-medium text-slate-600">{sub.labelFa}</p>
                      <p className="text-lg font-bold text-slate-900 tabular-nums-fa">
                        {sub.exactAmount.toExactDisplayString()}{' '}
                        <span className="text-sm font-semibold text-slate-700">
                          {formatCurrencyUnitFa(sub.unit)}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-600">
                        {sub.isCompleteDefinitiveTotal
                          ? 'پوشش مصنوعی کامل برای ردیف‌های این پرونده (همچنان غیرفتوایی)'
                          : 'جمع جزئی — به دلیل وجود ردیف‌های باز، کل تکلیف قطعی محسوب نمی‌شود.'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pack Versions & Non-Cryptographic Fingerprint Metadata */}
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs text-slate-700 space-y-1.5">
              <div>
                <span className="font-semibold text-slate-900">بسته‌های مصنوعی مصرف‌شده: </span>
                {Object.keys(displayedSnapshot.packVersionsUsed).length === 0 ? (
                  <span>هیچ بسته پوشاننده‌ای مصرف نشد</span>
                ) : (
                  Object.entries(displayedSnapshot.packVersionsUsed).map(([pid, ver], idx) => (
                    <span key={pid} className="font-mono bidi-ltr">
                      {idx > 0 ? ' ، ' : ''}
                      {pid}@{ver}
                    </span>
                  ))
                )}
              </div>
              <div>
                <span className="font-semibold text-slate-900">
                  اثر انگشت قطعی ورودی (غیررمزنگاری‌شده و غیرامضا):{' '}
                </span>
                <span className="font-mono bidi-ltr">{displayedSnapshot.inputFingerprint}</span>
              </div>
              {displayedSnapshot.openAssumptionsFa.length > 0 && (
                <div className="pt-1 border-t border-stone-200/70">
                  <p className="font-semibold text-slate-900">یادداشت‌ها و فرض‌های باز:</p>
                  <ul className="mt-1 list-disc list-inside space-y-0.5">
                    {displayedSnapshot.openAssumptionsFa.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Per-Line Results & Trace */}
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-slate-900">
                جزئیات ارزیابی هر ردیف و ردپای محاسبه ({displayedSnapshot.lines.length})
              </h4>

              {displayedSnapshot.lines.map((line) => {
                const statusMeta = RESOLUTION_STATUS_META[line.resolutionStatus];
                const isExpanded = Boolean(expandedLines[line.lineId]);
                const isExternalAuthority = line.resolutionStatus === 'requires_human_authority';

                return (
                  <article
                    key={line.lineId}
                    className={`rounded-xl border p-4 space-y-3 ${
                      isExternalAuthority
                        ? 'border-indigo-300 bg-indigo-50/40'
                        : 'border-stone-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h5 className="text-sm font-bold text-slate-900">{line.labelFa}</h5>
                          <span className="text-xs font-mono text-slate-500 bidi-ltr">
                            {line.lineId}
                          </span>
                        </div>
                        <span
                          className={`inline-block rounded-md border px-2 py-0.5 text-xs font-semibold ${toneClasses(statusMeta.tone)}`}
                        >
                          {statusMeta.labelFa}
                        </span>
                      </div>

                      <div className="text-left space-y-0.5">
                        {line.calculatedAmount && (
                          <p className="text-sm font-bold text-emerald-950 tabular-nums-fa">
                            سهم مصنوعی: {formatMoneyExactFa(line.calculatedAmount)}
                          </p>
                        )}
                        {line.externalReferralEstimate && (
                          <p className="text-sm font-bold text-indigo-950 tabular-nums-fa">
                            برآورد ارجاع بیرونی: {formatMoneyExactFa(line.externalReferralEstimate)}
                          </p>
                        )}
                        {line.baseAmount && (
                          <p className="text-xs text-slate-600 tabular-nums-fa">
                            مبنای خام: {formatMoneyExactFa(line.baseAmount)}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Dedicated External Authority Boundary Card — ZERO settlement/payment buttons */}
                    {isExternalAuthority && line.externalReferral && (
                      <div
                        role="region"
                        aria-label="کارت مرز ارجاع به صاحب اختیار بیرونی"
                        className="rounded-xl border border-indigo-300 bg-white p-3.5 text-xs text-indigo-950 space-y-1.5"
                      >
                        <div className="flex items-center gap-2 font-bold">
                          <Scale className="w-4 h-4 shrink-0 text-indigo-800" aria-hidden="true" />
                          <span>
                            مرز ارجاع بیرونی — مصالحه در برنامه اجرا یا نهایی نمی‌شود
                          </span>
                        </div>
                        <p className="leading-relaxed">{line.externalReferral.guidanceFa}</p>
                        <p className="font-mono text-[11px] text-indigo-800 bidi-ltr">
                          settlementExecutedInApp: {String(line.externalReferral.settlementExecutedInApp)} · requiresExternalAuthorizedVakil:{' '}
                          {String(line.externalReferral.requiresExternalAuthorizedVakil)}
                        </p>
                      </div>
                    )}

                    <div className="text-xs text-slate-700 space-y-1">
                      <p>
                        <span className="font-semibold text-slate-900">گام بعدی: </span>
                        {line.nextActionFa}
                      </p>
                      {(line.packId || line.ruleId || line.syntheticSourceRef) && (
                        <p className="text-slate-600">
                          مرجع بسته مصنوعی:{' '}
                          <span className="font-mono bidi-ltr">
                            {line.packId ?? '—'}@{line.packVersion ?? '—'}
                          </span>{' '}
                          · قاعده:{' '}
                          <span className="font-mono bidi-ltr">{line.ruleId ?? '—'}</span> · منبع
                          مصنوعی:{' '}
                          <span className="font-mono bidi-ltr">
                            {line.syntheticSourceRef ?? '—'}
                          </span>
                        </p>
                      )}
                      {line.rawInputPreserved && (
                        <p className="text-slate-600">
                          ورودی خام حفظ‌شده:{' '}
                          <span className="font-mono bidi-ltr">{line.rawInputPreserved}</span>
                        </p>
                      )}
                      {line.missingFacts.length > 0 && (
                        <p className="text-amber-900">
                          اطلاعات نامعلوم / ناقص: {line.missingFacts.join(' ، ')}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleLineTrace(line.lineId)}
                      aria-expanded={isExpanded}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-stone-100 cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {isExpanded
                          ? 'بستن ردپای گام‌به‌گام'
                          : `نمایش ردپای گام‌به‌گام (${line.trace.length} گام)`}
                      </span>
                    </button>

                    {isExpanded && (
                      <ol className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-1.5 text-xs text-slate-800 list-decimal list-inside">
                        {line.trace.map((entry, idx) => (
                          <li key={idx} className="leading-relaxed">
                            <span className="font-mono text-[11px] text-slate-500 bidi-ltr">
                              [{entry.step}]
                            </span>{' '}
                            {entry.detailFa}
                          </li>
                        ))}
                      </ol>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          {/* Persian Text Report Viewer */}
          {lastReportText && (
            <section
              aria-labelledby="persian-report-heading"
              className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100">
                <h3 id="persian-report-heading" className="text-sm font-bold text-slate-900">
                  گزارش متنی فارسی (نسخه{' '}
                  <span className="font-mono bidi-ltr">{lastReportText.snapshotId}</span>)
                </h3>
                <span className="text-[11px] text-slate-500">تولید مستقیم از renderPersianTextReport</span>
              </div>
              <pre className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-xs leading-relaxed text-slate-900 whitespace-pre-wrap overflow-x-auto font-sans">
                {lastReportText.reportFa}
              </pre>
            </section>
          )}

          {/* Immutable Snapshot History */}
          <section
            aria-labelledby="snapshot-history-heading"
            className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3"
          >
            <div className="flex items-center gap-2 pb-2 border-b border-stone-100">
              <History className="w-4 h-4 text-slate-700" aria-hidden="true" />
              <h3 id="snapshot-history-heading" className="text-sm font-bold text-slate-900">
                سابقه نسخه‌های تغییرناپذیر محاسبه ({workspace.snapshotHistory.length})
              </h3>
            </div>
            <div className="space-y-2">
              {[...workspace.snapshotHistory].reverse().map((snap) => {
                const isSelected = snap.snapshotId === displayedSnapshot.snapshotId;
                return (
                  <div
                    key={snap.snapshotId}
                    className={`rounded-xl border p-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
                      isSelected
                        ? 'border-emerald-700 bg-emerald-50/50'
                        : 'border-stone-200 bg-stone-50/50'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-900">
                        نسخه {snap.version} —{' '}
                        <span className="font-mono bidi-ltr">{snap.snapshotId}</span> (
                        {snap.status === 'active' ? 'فعال' : 'منقضی'})
                      </p>
                      <p className="text-slate-600">
                        زمان: <span className="font-mono bidi-ltr">{snap.createdAt}</span>
                        {snap.supersedesSnapshotId && (
                          <>
                            {' '}
                            · جایگزین{' '}
                            <span className="font-mono bidi-ltr">{snap.supersedesSnapshotId}</span>
                          </>
                        )}
                      </p>
                      {snap.invalidationReasonFa && (
                        <p className="text-amber-900">{snap.invalidationReasonFa}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedHistoryId(snap.snapshotId)}
                      className="min-h-[38px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-stone-100 cursor-pointer"
                    >
                      مشاهده این نسخه
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
