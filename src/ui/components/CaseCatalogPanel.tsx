import { useState } from 'react';
import { FolderPlus, Pencil, Trash2, FileText, AlertTriangle, Check } from 'lucide-react';
import { SELECTED_MARAJI_IDS, type SelectedMarjaId } from '../../core/index.js';
import type {
  CaseCatalogSummary,
  KhumsYarAppCoordinator,
} from '../../app/index.js';
import type { SyntheticSampleTemplate } from '../../platform/index.js';
import { formatMarjaNameFa } from '../formatters.js';

interface CaseCatalogPanelProps {
  readonly coordinator: KhumsYarAppCoordinator;
  readonly cases: readonly CaseCatalogSummary[];
  readonly activeCaseId?: string;
  readonly sampleTemplates: readonly SyntheticSampleTemplate[];
  readonly onCaseSelected?: () => void;
}

export function CaseCatalogPanel({
  coordinator,
  cases,
  activeCaseId,
  sampleTemplates,
  onCaseSelected,
}: CaseCatalogPanelProps) {
  const [newTitle, setNewTitle] = useState('');
  const [newMarja, setNewMarja] = useState<SelectedMarjaId>('khamenei');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const handleCreate = (event: React.FormEvent) => {
    event.preventDefault();
    const res = coordinator.createCase({
      titleFa: newTitle,
      primaryMarjaId: newMarja,
    });
    if (res.ok) {
      setNewTitle('');
      onCaseSelected?.();
    }
  };

  const handleConfirmRename = (caseId: string) => {
    const res = coordinator.renameCase(caseId, renameText);
    if (res.ok) {
      setRenamingId(null);
      setRenameText('');
    }
  };

  return (
    <section aria-labelledby="case-catalog-heading" className="space-y-6">
      <div className="rounded-2xl border border-stone-200 bg-white p-5">
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-stone-100">
          <h2 id="case-catalog-heading" className="text-base font-bold text-slate-900">
            فهرست پرونده‌های مصنوعی (درون‌حافظه‌ای)
          </h2>
          <span className="text-xs text-slate-600 tabular-nums-fa">
            {cases.length} پرونده در حافظه
          </span>
        </div>

        {/* Create new case form */}
        <form onSubmit={handleCreate} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="new-case-title"
              className="block text-sm font-medium text-slate-800 mb-1"
            >
              عنوان پرونده آزمایشی جدید
            </label>
            <input
              id="new-case-title"
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="مثلاً: پرونده آزمایشی سال ۱۴۰۵"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>
          <div>
            <label
              htmlFor="new-case-marja"
              className="block text-sm font-medium text-slate-800 mb-1"
            >
              مرجع اصلی اولیه (بسته مصنوعی)
            </label>
            <select
              id="new-case-marja"
              value={newMarja}
              onChange={(e) => setNewMarja(e.target.value as SelectedMarjaId)}
              className="w-full min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {SELECTED_MARAJI_IDS.map((id) => (
                <option key={id} value={id}>
                  {formatMarjaNameFa(id)}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors cursor-pointer"
          >
            <FolderPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>ایجاد پرونده مصنوعی جدید</span>
          </button>
        </form>

        {/* Cases List */}
        <div className="mt-5 space-y-2.5">
          {cases.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-slate-700">
              <p className="font-semibold text-slate-900">هنوز پرونده‌ای در حافظه ایجاد نشده است.</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                برای شروع آفلاین می‌توانید بالا یک پرونده تازه بسازید یا یکی از نمونه‌های مصنوعی آماده را بارگذاری کنید.
              </p>
            </div>
          ) : (
            <ul className="space-y-2" aria-label="فهرست پرونده‌های موجود در حافظه">
              {cases.map((item) => {
                const isActive = item.caseId === activeCaseId;
                const isRenaming = renamingId === item.caseId;
                return (
                  <li
                    key={item.caseId}
                    className={`rounded-xl border p-3 transition-colors ${
                      isActive
                        ? 'border-emerald-700 bg-emerald-50/60'
                        : 'border-stone-200 bg-stone-50/40 hover:bg-stone-50'
                    }`}
                  >
                    {isRenaming ? (
                      <div className="space-y-2">
                        <label htmlFor={`rename-${item.caseId}`} className="sr-only">
                          عنوان جدید پرونده
                        </label>
                        <input
                          id={`rename-${item.caseId}`}
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          className="w-full min-h-[44px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleConfirmRename(item.caseId)}
                            className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>اعمال عنوان</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="min-h-[40px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                          >
                            انصراف
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => {
                            coordinator.selectCase(item.caseId);
                            onCaseSelected?.();
                          }}
                          className="w-full text-right cursor-pointer"
                          aria-current={isActive ? 'true' : undefined}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {item.titleFa}
                            </span>
                            {isActive && (
                              <span className="text-xs font-semibold text-emerald-800 whitespace-nowrap">
                                پرونده فعال
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                            <span className="bidi-ltr font-mono">{item.caseId}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {item.primaryMarjaId
                                ? formatMarjaNameFa(item.primaryMarjaId)
                                : 'فقط گزارش واردشده'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums-fa">{item.lineCount} ردیف</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums-fa">{item.snapshotCount} نسخه</span>
                          </div>
                          {item.hasPendingRecalculation && item.snapshotCount > 0 && (
                            <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-amber-900">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>نتیجه قبلی منقضی است — محاسبه مجدد لازم</span>
                            </p>
                          )}
                        </button>

                        <div className="flex items-center justify-end gap-2 pt-1 border-t border-stone-200/70">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(item.caseId);
                              setRenameText(item.titleFa);
                            }}
                            aria-label={`تغییر نام ${item.titleFa}`}
                            className="min-h-[40px] min-w-[40px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-stone-200/60 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>تغییر نام</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => coordinator.deleteCase(item.caseId)}
                            aria-label={`حذف ${item.titleFa}`}
                            className="min-h-[40px] min-w-[40px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-rose-800 hover:bg-rose-100/70 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>حذف</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Synthetic Sample Templates */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5">
        <div className="pb-3 border-b border-stone-100">
          <h3 className="text-sm font-bold text-slate-900">
            نمونه‌های آزمایشی آماده (کاملاً مصنوعی)
          </h3>
          <p className="mt-1 text-xs text-slate-600">
            شناسه و ارقام کاملاً ساختگی‌اند و هیچ داده شخصی یا فتوای واقعی ندارند.
          </p>
        </div>
        <div className="mt-3 space-y-2.5">
          {sampleTemplates.map((tpl) => (
            <div
              key={tpl.templateId}
              className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900">{tpl.titleFa}</p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{tpl.summaryFa}</p>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] font-mono text-slate-500 bidi-ltr">
                  {tpl.templateId}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const res = coordinator.createSampleCase(tpl.templateId);
                    if (res.ok) onCaseSelected?.();
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>بارگذاری نمونه</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
