import { useState } from 'react';
import {
  Download,
  Upload,
  Copy,
  Check,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import type {
  CaseConflictPolicy,
  InterchangeDocumentKind,
  PackImportPolicy,
} from '../../core/index.js';
import type { ActiveCaseSnapshot, KhumsYarAppCoordinator } from '../../app/index.js';

interface InterchangeTabProps {
  readonly coordinator: KhumsYarAppCoordinator;
  readonly activeCase: ActiveCaseSnapshot;
}

type UiImportTargetMode = CaseConflictPolicy | 'new_case';

export function InterchangeTab({ coordinator, activeCase }: InterchangeTabProps) {
  const { caseId, workspace, drafts, lastExport } = activeCase;
  const [importTargetMode, setImportTargetMode] = useState<UiImportTargetMode>('reject');
  const [packPolicy, setPackPolicy] = useState<PackImportPolicy>(
    'keep_current_reject_bundled'
  );
  const [newCaseTitle, setNewCaseTitle] = useState('');
  const [copied, setCopied] = useState(false);

  const handleExport = (kind: InterchangeDocumentKind) => {
    setCopied(false);
    coordinator.exportJson(caseId, kind, { pretty: true });
  };

  const handleCopyJson = async () => {
    if (!lastExport || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(lastExport.json);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadJson = () => {
    if (!lastExport || typeof window === 'undefined' || typeof document === 'undefined') return;
    const blob = new Blob([lastExport.json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${caseId}-${lastExport.documentKind}.synthetic.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        coordinator.updateImportJsonText(caseId, reader.result);
      }
    };
    reader.readAsText(file, 'utf-8');
    event.target.value = '';
  };

  const handleImportSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const raw = drafts.importJsonText;
    if (importTargetMode === 'new_case') {
      coordinator.importJsonAsNewCase(raw, newCaseTitle, { packPolicy });
      return;
    }
    coordinator.importJson(caseId, raw, {
      onDifferentCaseId: importTargetMode,
      packPolicy,
    });
  };

  const imported = workspace.importedReport;
  const verification = imported.lastVerification;

  return (
    <div className="space-y-6">
      {/* Unencrypted / Non-Authoritative Trust Boundary Banner */}
      <div
        role="note"
        className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 flex items-start gap-3"
      >
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-800" aria-hidden="true" />
        <div className="space-y-1">
          <p className="text-sm font-bold">
            مرز امنیت تبادل JSON مصنوعی (غیررمزنگاری‌شده و غیرامضا)
          </p>
          <p className="leading-relaxed">
            خروجی JSON این نسخه آزمایشی صرفاً متن ساده غیررمزنگاری‌شده (<span className="font-mono bidi-ltr">isEncryptedOrSigned: false</span>) است و پشتیبان امن، سند رسمی یا قبض محسوب نمی‌شود. هیچ داده مالی واقعی در آن ثبت نکنید. همچنین گزارش‌های واردشده حتی پس از تطبیق فنی، غیرمعتبر (غیرفتوایی و غیرتأییدعلمی) باقی می‌مانند.
          </p>
        </div>
      </div>

      {/* Export Section */}
      <section
        aria-labelledby="json-export-heading"
        className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4"
      >
        <div className="pb-3 border-b border-stone-100">
          <h2 id="json-export-heading" className="text-base font-bold text-slate-900">
            خروجی JSON از وضعیت پرونده (فقط داده مصنوعی)
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            تولید مستقیم توسط قرارداد تبادل هسته P0 همراه با فیلدهای صریح غیرفتوایی و غیررمزنگاری‌شده.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => handleExport('synthetic_case_input')}
            disabled={!workspace.caseInput}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-800 bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>خروجی ورودی پرونده (case_input)</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('synthetic_calculation_report')}
            disabled={workspace.snapshotHistory.length === 0}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>خروجی گزارش محاسبه (calculation_report)</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('synthetic_workspace_bundle')}
            disabled={!workspace.caseInput}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>خروجی بسته کامل فضا (workspace_bundle)</span>
          </button>
        </div>

        {lastExport && (
          <div className="space-y-2.5 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
              <span>
                نوع سند:{' '}
                <span className="font-mono bidi-ltr font-semibold">{lastExport.documentKind}</span>{' '}
                · رمزنگاری/امضا: <span className="font-mono bidi-ltr">false</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void handleCopyJson();
                  }}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-stone-50 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{copied ? 'کپی شد' : 'کپی متن JSON'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-stone-100 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>دانلود فایل JSON (غیررمزنگاری‌شده)</span>
                </button>
              </div>
            </div>
            <textarea
              readOnly
              aria-label="متن خروجی JSON مصنوعی"
              value={lastExport.json}
              rows={8}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs font-mono bidi-ltr text-slate-800"
            />
          </div>
        )}
      </section>

      {/* Import Section */}
      <section
        aria-labelledby="json-import-heading"
        className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4"
      >
        <div className="pb-3 border-b border-stone-100">
          <h2 id="json-import-heading" className="text-base font-bold text-slate-900">
            ورود و بازیابی JSON (فقط در حافظه موقت)
          </h2>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            در صورت خطای ساختاری یا سیاست تعارض، وضعیت معتبر فعلی دست‌نخورده حفظ می‌شود (بازگشت امن بدون آسیب).
          </p>
        </div>

        <form onSubmit={handleImportSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="import-conflict-policy"
                className="block text-sm font-medium text-slate-800 mb-1"
              >
                سیاست تعارض شناسه پرونده
              </label>
              <select
                id="import-conflict-policy"
                value={importTargetMode}
                onChange={(e) => setImportTargetMode(e.target.value as UiImportTargetMode)}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="reject">رد خودکار در صورت تفاوت شناسه (reject — امن پیش‌فرض)</option>
                <option value="replace_workspace">
                  جایگزینی صریح پرونده فعال (replace_workspace)
                </option>
                <option value="new_case">ایجاد پرونده جدید مجزا از سند JSON</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="import-pack-policy"
                className="block text-sm font-medium text-slate-800 mb-1"
              >
                سیاست بسته‌های مرجع همراه سند
              </label>
              <select
                id="import-pack-policy"
                value={packPolicy}
                onChange={(e) => setPackPolicy(e.target.value as PackImportPolicy)}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="keep_current_reject_bundled">
                  حفظ بسته‌های فعلی و رد بسته همراه (keep_current_reject_bundled)
                </option>
                <option value="keep_current_ignore_bundled">
                  حفظ بسته‌های فعلی و نادیده‌گرفتن بسته همراه (keep_current_ignore_bundled)
                </option>
                <option value="replace_explicitly">
                  جایگزینی صریح با بسته‌های داخل سند (replace_explicitly)
                </option>
              </select>
            </div>
          </div>

          {importTargetMode === 'new_case' && (
            <div>
              <label
                htmlFor="import-new-case-title"
                className="block text-sm font-medium text-slate-800 mb-1"
              >
                عنوان پرونده جدید (اختیاری)
              </label>
              <input
                id="import-new-case-title"
                type="text"
                value={newCaseTitle}
                onChange={(e) => setNewCaseTitle(e.target.value)}
                placeholder="مثلاً: پرونده بازیابی‌شده مصنوعی"
                className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label htmlFor="import-json-textarea" className="text-sm font-medium text-slate-800">
                متن JSON برای ورود
              </label>
              <label className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-stone-100 cursor-pointer">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>بارگذاری فایل JSON در حافظه موقت</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileSelected}
                  className="sr-only"
                />
              </label>
            </div>
            <textarea
              id="import-json-textarea"
              value={drafts.importJsonText}
              onChange={(e) => coordinator.updateImportJsonText(caseId, e.target.value)}
              rows={7}
              placeholder='{"schemaVersion": "p0-interchange-v1", ...}'
              className="w-full rounded-xl border border-stone-300 bg-white p-3 text-xs font-mono bidi-ltr text-slate-900"
            />
          </div>

          <button
            type="submit"
            className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>اجرای ورود و اعتبارسنجی JSON</span>
          </button>
        </form>
      </section>

      {/* Imported Report & Technical Recomputation Verification */}
      <section
        aria-labelledby="imported-report-heading"
        className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-100">
          <div>
            <h2 id="imported-report-heading" className="text-base font-bold text-slate-900">
              وضعیت گزارش واردشده و تطبیق فنی با بازمحاسبه مستقل
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              گزارش واردشده به‌صورت پیش‌فرض تأییدنشده (<span className="font-mono bidi-ltr">unverified_imported_synthetic_report</span>) است.
            </p>
          </div>
          <button
            type="button"
            onClick={() => coordinator.verifyImportedReport(caseId)}
            disabled={imported.snapshots.length === 0}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-800 bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>تطبیق فنی با بازمحاسبه مستقل</span>
          </button>
        </div>

        {imported.snapshots.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-4 text-xs text-slate-600">
            هیچ گزارش محاسبه‌ای از طریق JSON وارد این پرونده نشده است. برای آزمایش، می‌توانید گزارش محاسبه را در بخش بالا خروجی بگیرید و سپس دوباره وارد کرده و تطبیق فنی اجرا کنید.
          </p>
        ) : (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 space-y-1">
              <p className="font-semibold text-slate-900">
                وضعیت اعتماد گزارش واردشده:{' '}
                <span className="font-mono bidi-ltr text-amber-900">{imported.trustStatus}</span>
              </p>
              <p className="text-slate-700 tabular-nums-fa">
                تعداد نسخه‌های گزارش واردشده: {imported.snapshots.length} · شناسه‌ها:{' '}
                <span className="font-mono bidi-ltr">
                  {imported.snapshots.map((s) => s.snapshotId).join(', ')}
                </span>
              </p>
            </div>

            {verification && (
              <div
                className={`rounded-xl border p-4 space-y-2 ${
                  verification.verification.matched
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                    : 'border-rose-300 bg-rose-50 text-rose-950'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-bold">
                  {verification.verification.matched ? (
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {verification.verification.matched
                      ? 'تطبیق فنی با بازمحاسبه مستقل مطابق بود'
                      : 'تطبیق فنی مغایرت نشان داد'}
                  </span>
                </div>
                <p className="leading-relaxed">{verification.verification.summaryFa}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] bidi-ltr">
                  <span>engineVersionMatched: {String(verification.verification.engineVersionMatched)}</span>
                  <span>packVersionsMatched: {String(verification.verification.packVersionsMatched)}</span>
                  <span>fingerprintMatched: {String(verification.verification.fingerprintMatched)}</span>
                  <span>linesMatched: {String(verification.verification.linesMatched)}</span>
                  <span>subtotalsMatched: {String(verification.verification.subtotalsMatched)}</span>
                </div>
                <p className="pt-1 border-t border-current/15 font-medium">
                  مرز عدم‌مرجعیت پس از تطبیق:{' '}
                  <span className="font-mono bidi-ltr">
                    remainsNonAuthoritative={String(verification.remainsNonAuthoritative)} | isRealFatwa={String(verification.isRealFatwa)} | isScientificApproval={String(verification.isScientificApproval)} | isOfficialReceiptOrSettlement={String(verification.isOfficialReceiptOrSettlement)}
                  </span>
                </p>
                {verification.verification.mismatches.length > 0 && (
                  <ul className="list-disc list-inside space-y-0.5 text-rose-900">
                    {verification.verification.mismatches.map((m, idx) => (
                      <li key={idx}>{m}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
