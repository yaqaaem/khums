import { useMemo, useState, useSyncExternalStore } from 'react';
import {
  FolderKanban,
  SlidersHorizontal,
  ListPlus,
  BookOpen,
  Calculator,
  ArrowUpDown,
  AlertCircle,
  CheckCircle2,
  X,
  Type,
  AlertTriangle,
} from 'lucide-react';
import { KhumsYarAppCoordinator } from '../app/index.js';
import { CaseCatalogPanel } from './components/CaseCatalogPanel.js';
import { ContextPeriodTab } from './components/ContextPeriodTab.js';
import { LinesInputTab } from './components/LinesInputTab.js';
import { LedgersTab } from './components/LedgersTab.js';
import { CalculationResultsTab } from './components/CalculationResultsTab.js';
import { InterchangeTab } from './components/InterchangeTab.js';
import { formatMarjaNameFa } from './formatters.js';

type WorkspaceTabId = 'context' | 'lines' | 'ledgers' | 'results' | 'interchange';

const WORKSPACE_TABS: readonly {
  readonly id: WorkspaceTabId;
  readonly labelFa: string;
  readonly shortLabelFa: string;
  readonly icon: typeof SlidersHorizontal;
}[] = [
  { id: 'context', labelFa: 'مرجع و دوره', shortLabelFa: 'مرجع', icon: SlidersHorizontal },
  { id: 'lines', labelFa: 'ردیف‌های ورودی', shortLabelFa: 'ردیف‌ها', icon: ListPlus },
  { id: 'ledgers', labelFa: 'دفتر دارایی و کسور', shortLabelFa: 'دفاتر', icon: BookOpen },
  { id: 'results', labelFa: 'محاسبه و سابقه', shortLabelFa: 'محاسبه', icon: Calculator },
  { id: 'interchange', labelFa: 'تبادل JSON', shortLabelFa: 'JSON', icon: ArrowUpDown },
];

export interface AppProps {
  readonly coordinator?: KhumsYarAppCoordinator;
}

export function App({ coordinator: injectedCoordinator }: AppProps = {}) {
  const coordinator = useMemo(
    () => injectedCoordinator ?? new KhumsYarAppCoordinator(),
    [injectedCoordinator]
  );

  const state = useSyncExternalStore(coordinator.subscribe, coordinator.getState);
  const [activeTab, setActiveTab] = useState<WorkspaceTabId>('context');
  const [mobileShowCatalog, setMobileShowCatalog] = useState(false);
  // Strictly in-memory UI preference (NO localStorage in P1-A)
  const [largeTextMode, setLargeTextMode] = useState(false);

  const activeCase = state.activeCase;

  return (
    <div
      dir="rtl"
      className={`min-h-screen bg-[#F8F7F4] text-slate-900 flex flex-col ${
        largeTextMode ? 'text-[17px]' : 'text-[15px]'
      }`}
    >
      {/* Permanent, Non-Dismissible Synthetic Mode & Volatility Trust Header */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-xs">
        <div
          role="region"
          aria-label="نوار دائمی وضعیت آزمایشی و حافظه موقت"
          className="bg-amber-100 border-b border-amber-300 px-4 py-2 text-amber-950"
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-bold">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-800" aria-hidden="true" />
              <span>نسخه آزمایشی با داده مصنوعی</span>
              <span className="font-normal text-amber-900">
                — غیرفتوایی، بدون اتصال آنلاین و بدون اجرای مصالحه یا پرداخت
              </span>
            </div>
            <p className="text-[11px] font-medium text-amber-900">
              ذخیره‌سازی دائمی غیرفعال است؛ داده‌ها فقط در حافظه موقت (RAM) هستند و با بستن برنامه پاک می‌شوند.
            </p>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="w-10 h-10 rounded-xl bg-emerald-900 text-amber-200 flex items-center justify-center font-bold text-lg shrink-0"
            >
              خ
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                خمس‌یار <span className="text-xs font-semibold text-emerald-800">(P1-A آزمایشی)</span>
              </h1>
              <p className="text-xs text-slate-600">
                کارگاه آفلاین ارزیابی مصنوعی پرونده‌های چندگانه
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLargeTextMode((prev) => !prev)}
              aria-pressed={largeTextMode}
              className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                largeTextMode
                  ? 'border-emerald-800 bg-emerald-50 text-emerald-950'
                  : 'border-stone-300 bg-white text-slate-700 hover:bg-stone-50'
              }`}
            >
              <Type className="w-4 h-4" aria-hidden="true" />
              <span>{largeTextMode ? 'متن درشت: روشن' : 'متن درشت'}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileShowCatalog((prev) => !prev)}
              className="lg:hidden min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-stone-50 cursor-pointer"
            >
              <FolderKanban className="w-4 h-4" aria-hidden="true" />
              <span>
                {mobileShowCatalog ? 'بازگشت به پرونده' : `پرونده‌ها (${state.cases.length})`}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Live Feedback Region (Errors & Notices — Never claims persistent save!) */}
      {(state.lastError || state.lastNoticeFa) && (
        <div className="max-w-7xl w-full mx-auto px-4 pt-4">
          {state.lastError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-950 flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
                <div className="space-y-0.5">
                  <p className="font-bold">خطا ({state.lastError.code})</p>
                  <p className="text-xs leading-relaxed">{state.lastError.messageFa}</p>
                  {state.lastError.path && (
                    <p className="text-[11px] font-mono bidi-ltr text-rose-800">
                      مسیر: {state.lastError.path}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => coordinator.clearFeedback()}
                aria-label="بستن پیام خطا"
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-rose-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {!state.lastError && state.lastNoticeFa && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-950 flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
                <p className="text-xs leading-relaxed font-medium">{state.lastNoticeFa}</p>
              </div>
              <button
                type="button"
                onClick={() => coordinator.clearFeedback()}
                aria-label="بستن پیام اعلان"
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-emerald-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-5 pb-24 lg:pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Case Catalog Sidebar (Always visible on desktop, toggled on mobile or when no case is active) */}
          <aside
            className={`lg:col-span-4 ${
              mobileShowCatalog || !activeCase ? 'block' : 'hidden lg:block'
            }`}
          >
            <CaseCatalogPanel
              coordinator={coordinator}
              cases={state.cases}
              activeCaseId={state.activeCaseId}
              sampleTemplates={state.sampleTemplates}
              onCaseSelected={() => setMobileShowCatalog(false)}
            />
          </aside>

          {/* Active Case Workspace */}
          <section
            aria-label="محیط کار پرونده فعال"
            className={`lg:col-span-8 space-y-5 ${
              mobileShowCatalog && activeCase ? 'hidden lg:block' : 'block'
            }`}
          >
            {!activeCase ? (
              <div className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 space-y-5">
                <div className="space-y-2">
                  <h2 className="text-lg font-extrabold text-slate-900">
                    خوش آمدید به نسخه آزمایشی آفلاین خمس‌یار (P1-A)
                  </h2>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    این نسخه برای بررسی کامل گردش کار روی <strong>داده‌های کاملاً مصنوعی</strong> و در حافظه موقت طراحی شده است. هیچ فتوای واقعی، ذخیره دائمی، ارتباط شبکه یا اجرای مصالحه در این مرحله وجود ندارد.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700">
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-1">
                    <p className="font-bold text-slate-900">جدایی کامل چند پرونده</p>
                    <p className="leading-relaxed">
                      می‌توانید چند پرونده مصنوعی را هم‌زمان در حافظه باز نگه دارید؛ دفاتر، پیش‌نویس‌ها و سابقه هر پرونده کاملاً جداست.
                    </p>
                  </div>
                  <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-1">
                    <p className="font-bold text-slate-900">حفظ داده نامعلوم و مرزها</p>
                    <p className="leading-relaxed">
                      مقادیر نامعلوم هرگز به صفر یا خیر تبدیل نمی‌شوند و موارد نیازمند صاحب اختیار درون برنامه مصالحه نمی‌شوند.
                    </p>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const firstTpl = state.sampleTemplates[0];
                      if (firstTpl) {
                        coordinator.createSampleCase(firstTpl.templateId);
                      }
                    }}
                    className="min-h-[46px] rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                  >
                    شروع سریع با نخستین نمونه مصنوعی
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      coordinator.createCase({
                        titleFa: 'پرونده آزمایشی خالی ۱',
                        primaryMarjaId: 'khamenei',
                      });
                    }}
                    className="min-h-[46px] rounded-xl border border-stone-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-stone-50 cursor-pointer"
                  >
                    ساخت پرونده مصنوعی خالی
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Active Case Summary Strip */}
                <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                          {activeCase.titleFa}
                        </h2>
                        <span className="text-xs font-mono text-slate-500 bidi-ltr">
                          {activeCase.caseId}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {activeCase.workspace.caseInput
                          ? `مرجع اصلی: ${formatMarjaNameFa(
                              activeCase.workspace.caseInput.taqlidContext.primaryMarjaId
                            )} · ${activeCase.workspace.caseInput.lines.length} ردیف ورودی · ${
                              activeCase.workspace.snapshotHistory.length
                            } نسخه محاسبه`
                          : 'پرونده صرفاً دارای گزارش واردشده (بدون ورودی فعال)'}
                      </p>
                    </div>

                    {activeCase.workspace.hasPendingRecalculation &&
                      activeCase.workspace.snapshotHistory.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('results')}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
                        >
                          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>نتیجه منقضی است — محاسبه مجدد</span>
                        </button>
                      )}
                  </div>

                  {/* Desktop Horizontal Tabs */}
                  <nav
                    aria-label="بخش‌های پرونده فعال"
                    className="hidden sm:flex items-center gap-1.5 pt-2 border-t border-stone-100 overflow-x-auto"
                    role="tablist"
                  >
                    {WORKSPACE_TABS.map((tab) => {
                      const Icon = tab.icon;
                      const selected = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          onClick={() => setActiveTab(tab.id)}
                          className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            selected
                              ? 'bg-emerald-900 text-white'
                              : 'text-slate-700 hover:bg-stone-100'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{tab.labelFa}</span>
                        </button>
                      );
                    })}
                  </nav>
                </div>

                {/* Active Tab Content */}
                <div role="tabpanel" key={activeCase.caseId}>
                  {activeTab === 'context' && (
                    <ContextPeriodTab coordinator={coordinator} activeCase={activeCase} />
                  )}
                  {activeTab === 'lines' && (
                    <LinesInputTab coordinator={coordinator} activeCase={activeCase} />
                  )}
                  {activeTab === 'ledgers' && (
                    <LedgersTab coordinator={coordinator} activeCase={activeCase} />
                  )}
                  {activeTab === 'results' && (
                    <CalculationResultsTab coordinator={coordinator} activeCase={activeCase} />
                  )}
                  {activeTab === 'interchange' && (
                    <InterchangeTab coordinator={coordinator} activeCase={activeCase} />
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar (Android Thumb-Zone Ergonomics) */}
      {activeCase && !mobileShowCatalog && (
        <nav
          aria-label="ناوبری پایین پرونده"
          className="sm:hidden fixed bottom-0 inset-x-0 z-30 border-t border-stone-200 bg-white/95 backdrop-blur-xs pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5">
            {WORKSPACE_TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={selected ? 'page' : undefined}
                  className={`min-h-[56px] flex flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-semibold cursor-pointer ${
                    selected ? 'text-emerald-900 bg-emerald-50/70' : 'text-slate-600'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{tab.shortLabelFa}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
