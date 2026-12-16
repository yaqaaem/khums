# قرارداد اتصال رابط کاربری به P0WorkspaceService

این سند قرارداد دقیق اتصال لایه رابط کاربری و هماهنگ‌کننده برنامه (P1) به سرویس موجود `P0WorkspaceService` در `src/core/workspace-service.ts` است. این سند صرفاً طراحی اجرایی است و هیچ کد رابط کاربری یا تغییر در هسته P0 ایجاد نمی‌کند.

## ۱. اصل تک‌موتوره و منع موتور موازی

- رابط کاربری (`src/ui/`) و هماهنگ‌کننده برنامه (`src/app/`) **هیچ منطق محاسبه خمس، تبدیل ارز، تشخیص پوشش مرجع، بررسی منشأ مختلط، اعتبارسنجی کسور یا تولید اثرانگشت** را به‌صورت مستقل پیاده‌سازی نمی‌کنند.
- تنها منبع حقیقت محاسباتی، `P0WorkspaceService` و خروجی‌های عمیقاً تغییرناپذیر (`WorkspaceViewSnapshot`) آن است.
- لایه رابط کاربری هرگز اشیای بازگشتی از هسته را جهش نمی‌دهد و هرگونه ویرایش فرم را روی پیش‌نویس جداگانه رابط (Draft State) نگه می‌دارد تا در لحظه ثبت معتبر به `P0WorkspaceService` ارسال شود.

## ۲. جدول نگاشت اعمال کاربر به عملیات `P0WorkspaceService`

| عمل کاربر در رابط | عملیات موجود `P0WorkspaceService` | ورودی‌های کلیدی و وابستگی بیرونی | خروجی موفق (`ok: true`) | کدهای خطای ممکن (`WorkspaceServiceErrorCode`) | وضعیت حفظ‌شده در برابر وضعیت منقضی‌شده |
| --- | --- | --- | --- | --- | --- |
| شروع برنامه / خواندن وضعیت جاری | `getState()` (یا نماهای جزئی `getCaseInput()`، `getActiveSnapshot()`، `getSnapshotHistory()`، `getRegisteredPacks()`، `getAssetLedgerView()`، `getDeductionLedgerView()`، `getAppliedDeductions()`، `getImportedReport()`) | بدون ورودی | `WorkspaceViewSnapshot` تغییرناپذیر | ندارد (عملیات فقط‌خواندنی) | هیچ تغییری در وضعیت ایجاد نمی‌شود |
| بارگذاری یا به‌روزرسانی بسته مصنوعی یک مرجع | `registerPack(pack)` | شیء `SyntheticMarjaPack` از کاتالوگ مصنوعی | `{ pack, invalidatedSnapshot? }` | `INVALID_PACK` | در خطا رجیستری قبلی حفظ می‌شود؛ در موفقیت، اگر بسته متعلق به یکی از مراجع `taqlidContext` پرونده جاری تغییر کند، snapshot فعال منقضی (`superseded`) و سابقه حفظ می‌شود؛ تغییر بسته مرجع غیرمرتبط snapshot فعال را منقضی نمی‌کند |
| جایگزینی کل مجموعه بسته‌های مصنوعی | `replacePacks(packs)` | آرایه `SyntheticMarjaPack[]` | `{ registeredPacks, invalidatedSnapshot? }` | `INVALID_PACK` | در خطا کل رجیستری قبلی دست‌نخورده می‌ماند؛ در تغییر بسته مرتبط با `taqlidContext`، snapshot فعال منقضی می‌شود |
| ایجاد پرونده مصنوعی جدید | `createCase(request, { replaceExisting })` | `SyntheticEvaluationRequest` با `caseId` از `IdFactoryAdapter` و `evaluatedAt` اولیه از `ClockAdapter` | `{ caseInput }` | `CASE_ALREADY_EXISTS`، `INVALID_INPUT` | اگر پرونده یا گزارش واردشده موجود باشد و `replaceExisting !== true`، وضعیت قبلی کاملاً حفظ می‌شود؛ در جایگزینی صریح موفق، پرونده جدید با دفترها و سابقه خالی ساخته می‌شود |
| ویرایش مرجع، دوره، نرخ ارز یا ردیف‌های ارزیابی | `updateCaseInput(nextRequest)` | نسخه کامل جدید `SyntheticEvaluationRequest` با همان `caseId` | `{ caseInput, changed, invalidatedSnapshot? }` | `NO_ACTIVE_CASE`، `INVALID_INPUT`، `CASE_ID_MISMATCH` | در خطا پرونده و سابقه قبلی دست‌نخورده می‌مانند؛ در موفقیت، تغییر مؤثر (`taqlidContext`، `exchangeRates`، `lines`) باعث انقضای snapshot فعال و `hasPendingRecalculation = true` می‌شود؛ تغییر صرفاً `evaluatedAt` snapshot فعال را منقضی نمی‌کند |
| ثبت جزء دارایی با منشأ در دفتر دارایی | `addAssetLot(lot)` | `AssetLot` با `lotId` از `IdFactoryAdapter` و مبلغ/واحد صریح | `{ lot, invalidatedSnapshot? }` | `LEDGER_OPERATION_FAILED` | در خطا دفتر دارایی دست‌نخورده می‌ماند؛ در موفقیت، snapshot فعال منقضی می‌شود |
| ثبت انتقال اتمی بین دو حساب | `transferBetweenAccounts(params)` | `TransferBetweenAccountsParams` با `eventId`، `destinationLotId` و `occurredAt` صریح | `{ transfer, invalidatedSnapshot? }` | `LEDGER_OPERATION_FAILED` | در خطا (مثلاً کمبود مانده یا مغایرت واحد/حساب) هیچ تغییر جزئی در دفتر اعمال نمی‌شود؛ در موفقیت، snapshot فعال منقضی می‌شود |
| ثبت کسر/قسط در دفتر کسور | `applyDeduction(params)` | `ApplyDeductionParams` با `deductionId` یکتا | `{ deduction, invalidatedSnapshot? }` | `LEDGER_OPERATION_FAILED` | در خطا (از جمله شناسه تکراری برای جلوگیری از دوباره‌شماری یا کسر بیش از مانده) دفتر کسور دست‌نخورده می‌ماند؛ در موفقیت، snapshot فعال منقضی می‌شود |
| بررسی برداشت از حساب با منشأ مختلط | `checkMixedPoolWithdrawal(accountId, explicitAllocationRuleRef?)` | `accountId` و ارجاع قاعده صریح اختیاری | `MixedPoolWithdrawalResult` | ندارد (نتیجه ساختاری با وضعیت مجاز یا مسدود) | عملیات فقط‌خواندنی؛ وضعیت تغییر نمی‌کند |
| اجرای محاسبه مصنوعی | `calculate({ evaluatedAt, snapshotId? })` | `evaluatedAt` صریح از `ClockAdapter` و `snapshotId` از `IdFactoryAdapter` (یا سازنده پیش‌فرض) | `{ snapshot, supersededPrevious? }` | `NO_ACTIVE_CASE`، `INVALID_INPUT`، `INVALID_SNAPSHOT_ID`، `DUPLICATE_SNAPSHOT_ID`، `CALCULATION_FAILED` | در خطا سابقه دست‌نخورده می‌ماند؛ در موفقیت، snapshot تازه با وضعیت `active` افزوده و نسخه قبلی با حفظ `invalidationReasonFa` و پیوند `supersededBySnapshotId` در سابقه نگهداری می‌شود |
| مشاهده گزارش متنی فارسی | `renderPersianReport(snapshotId?)` | اختیاری `snapshotId` (پیش‌فرض: snapshot فعال یا آخرین snapshot) | `{ snapshotId, reportFa }` | `NO_SNAPSHOTS_AVAILABLE`، `SNAPSHOT_NOT_FOUND` | عملیات فقط‌خواندنی؛ وضعیت تغییر نمی‌کند |
| خروجی JSON ورودی پرونده | `exportCaseInputJson(options)` | `exportedAt` از `ClockAdapter`، `pretty`، `includePacks`، `includeLedgers`، `includeExpectedPackVersions` | `{ json }` | `NO_ACTIVE_CASE`، `EXPORT_FAILED` | عملیات فقط‌خواندنی؛ وضعیت تغییر نمی‌کند |
| خروجی JSON گزارش محاسبه | `exportCalculationReportJson(options)` | `exportedAt`، `pretty`، `includeSourceCaseInput`، `snapshotIds?` | `{ json, snapshotCount }` | `NO_SNAPSHOTS_AVAILABLE`، `SNAPSHOT_NOT_FOUND`، `EXPORT_FAILED` | عملیات فقط‌خواندنی؛ وضعیت تغییر نمی‌کند |
| خروجی JSON بسته کامل فضای کاری | `exportWorkspaceBundleJson(options)` | `exportedAt`، `pretty`، `includePacks`، `includeLedgers`، `includeSnapshots` | `{ json }` | `NO_ACTIVE_CASE`، `EXPORT_FAILED` | عملیات فقط‌خواندنی؛ وضعیت تغییر نمی‌کند |
| ورود فایل JSON مصنوعی | `importJson(jsonText, options)` | رشته JSON، `onDifferentCaseId` (`'reject'` پیش‌فرض یا `'replace_workspace'`)، `packPolicy` (`'keep_current_reject_bundled'` پیش‌فرض، `'keep_current_ignore_bundled'`، `'replace_explicitly'`)، `decodeOptions` | `{ documentKind, replacedWorkspace, packsReplaced, invalidatedSnapshot?, warningsFa }` | `INVALID_INPUT`، `IMPORT_FAILED`، `CASE_ID_MISMATCH`، `INVALID_PACK`، `PACK_REPLACEMENT_NOT_ALLOWED` | کاملاً اتمی: در هر خطا کل فضای کاری، بسته‌ها و سابقه قبلی بدون تغییر باقی می‌مانند؛ در ورود پرونده جدید (`replace_workspace`) سابقه محلی قبلی پاک و وضعیت تازه جایگزین می‌شود؛ در ورود هم‌شناسه با تغییر مؤثر، snapshot فعال منقضی می‌شود؛ snapshotهای داخل فایل واردشده صرفاً در `importedReport` با وضعیت `unverified_imported_synthetic_report` قرار می‌گیرند |
| تطبیق فنی گزارش واردشده با بازمحاسبه مستقل | `verifyImportedReport(options)` | `snapshotId?`، `useImportedSourceInput?` | `{ result: WorkspaceVerificationResult }` | `NO_IMPORTED_REPORT`، `SNAPSHOT_NOT_FOUND`، `MISSING_VERIFICATION_INPUT`، `VERIFICATION_FAILED` | در خطا گزارش واردشده و پرونده جاری دست‌نخورده می‌مانند؛ پس از تطبیق موفق نیز `trustStatus` همچنان `unverified_imported_synthetic_report` و پرچم‌های `isRealFatwa`/`isScientificApproval`/`isOfficialReceiptOrSettlement` برابر `false` می‌مانند |

## ۳. قرارداد نمایش کدهای خطای `WorkspaceServiceErrorCode` در رابط

هر شکست در `P0WorkspaceService` یک شیء `WorkspaceServiceError` با `code`، `messageFa` و فیلدهای اختیاری `detailCode`، `path` و `interchangeError` برمی‌گرداند. رابط کاربری باید هر ۱۷ کد خطا را به‌طور قابل پیش‌بینی و بدون تخریب داده موجود نمایش دهد:

| کد خطا (`WorkspaceServiceErrorCode`) | رفتار الزامی رابط کاربری |
| --- | --- |
| `INVALID_INPUT` | نمایش `messageFa` روی فرم و برجسته‌کردن فیلد متناظر با `path` (در صورت وجود)؛ نگه‌داشتن پیش‌نویس کاربر برای اصلاح |
| `CASE_ALREADY_EXISTS` | بازکردن گفت‌وگوی تأیید دوگزینه‌ای: «انصراف و حفظ پرونده/گزارش فعلی» یا «جایگزینی صریح (`replaceExisting: true`)» |
| `NO_ACTIVE_CASE` | هدایت به حالت خالی ایجاد/انتخاب پرونده و غیرفعال‌کردن دکمه‌های وابسته به پرونده فعال |
| `CASE_ID_MISMATCH` | در `updateCaseInput`: جلوگیری از ارسال و نمایش خطای قفل شناسه پرونده؛ در `importJson`: گفت‌وگوی تعارض پرونده با انتخاب «انصراف (`reject`)»، «جایگزینی کامل (`replace_workspace`)» یا «ذخیره به‌عنوان پرونده مجزا در فهرست محلی» |
| `INVALID_PACK` | نمایش خطای اعتبارسنجی بسته مصنوعی و حفظ رجیستری قبلی |
| `PACK_REPLACEMENT_NOT_ALLOWED` | بازکردن گفت‌وگوی تعارض بسته‌های همراه JSON با سه گزینه صریح: انصراف، نادیده‌گرفتن بسته‌های فایل (`keep_current_ignore_bundled`) یا جایگزینی صریح (`replace_explicitly`) |
| `LEDGER_OPERATION_FAILED` | نمایش `messageFa` و `detailCode` در فرم دفتر دارایی/کسور با تأکید بر تغییرنکردن مانده قبلی |
| `INVALID_SNAPSHOT_ID` | نمایش خطای فنی تولید شناسه نسخه و ثبت خطای غیرحساس برای بازبینی `IdFactoryAdapter` |
| `DUPLICATE_SNAPSHOT_ID` | مسدودکردن بازنویسی سابقه و درخواست تولید شناسه نسخه جدید از `IdFactoryAdapter` |
| `CALCULATION_FAILED` | نمایش بنر خطای محاسبه همراه با `messageFa` و حفظ آخرین وضعیت ورودی و سابقه قبلی |
| `NO_SNAPSHOTS_AVAILABLE` | نمایش حالت خالی بخش گزارش/سابقه و راهنمایی برای اجرای محاسبه |
| `SNAPSHOT_NOT_FOUND` | نمایش خطای یافت‌نشدن شناسه snapshot و تازه‌سازی فهرست سابقه از `getSnapshotHistory()` |
| `EXPORT_FAILED` | نمایش خطای ساخت خروجی JSON و حفظ کامل وضعیت پرونده |
| `IMPORT_FAILED` | نمایش علت دقیق رد فایل نامطمئن (از جمله محدودیت اندازه/عمق/ساختار یا پرچم جعلی از `interchangeError`) بدون هیچ تغییر در فضای کاری |
| `NO_IMPORTED_REPORT` | غیرفعال‌کردن دکمه تطبیق و نمایش توضیح نبود گزارش واردشده |
| `MISSING_VERIFICATION_INPUT` | توضیح کمبود ورودی پرونده برای بازمحاسبه و پیشنهاد ورود فایل ورودی یا انتخاب `useImportedSourceInput` (در صورت موجودبودن) |
| `VERIFICATION_FAILED` | نمایش خطای تطبیق فنی و حفظ وضعیت `unverified_imported_synthetic_report` |

## ۴. تفکیک قابلیت‌های موجود P0 از خلأهای واقعی API برای P1

برای جلوگیری از ساخت موتور موازی یا پنهان‌کردن کاستی‌ها، مرز میان آنچه امروز در `P0WorkspaceService` آماده است و آنچه در مرحله پیاده‌سازی P1 باید در لایه هماهنگ‌کننده (`src/app/`) یا توسعه کنترل‌شده قرارداد هسته تکمیل شود، صریحاً تفکیک می‌شود:

### الف) قابلیت‌های کاملاً موجود در P0 (بدون نیاز به بازنویسی)
- کل چرخه یک پرونده فعال درون‌حافظه‌ای: `createCase`، `updateCaseInput`، `registerPack`، `replacePacks`، `addAssetLot`، `transferBetweenAccounts`، `applyDeduction`، `checkMixedPoolWithdrawal`، `calculate`، `renderPersianReport`، توابع سه‌گانه خروجی JSON، `importJson` اتمی و `verifyImportedReport`.
- قوانین اتمی‌بودن، محافظت از تغییرپذیری بیرونی (`immutableCopy`)، انقضای خودکار snapshot فعال هنگام تغییر مؤثر، و نبود ساعت سیستم یا تصادفی‌سازی در هسته.

### ب) خلأهای واقعی API که در P1 باید به‌صورت صریح طراحی و بسته شوند
1. **مدیریت فهرست چندپرونده‌ای (Multi-Case Catalog):** `P0WorkspaceService` در هر لحظه فقط **یک** فضای کاری فعال در حافظه نگه می‌دارد. ایجاد فهرست چند پرونده مصنوعی، تغییر پرونده فعال، بایگانی و حذف یک پرونده مشخص باید در لایه هماهنگ‌کننده برنامه (`CaseCatalogCoordinator` در `src/app/`) روی `StorageAdapter` پیاده‌سازی شود، به‌طوری که هنگام تعویض پرونده، یک نمونه پاک `P0WorkspaceService` برای پرونده مقصد بارگذاری شود و هیچ داده‌ای بین پرونده‌ها نشت نکند.
2. **بازیابی محلی پس از بسته شدن اپ در برابر ورود گزارش بیرونی (Local Hydration Gap):** در `P0WorkspaceService.importJson`، snapshotهای موجود در `synthetic_workspace_bundle` آگاهانه به‌عنوان `importedReport` (`unverified_imported_synthetic_report`) وارد می‌شوند و در `this.snapshots` (سابقه محلی) قرار نمی‌گیرند. این رفتار برای فایل بیرونی نامطمئن کاملاً درست است؛ اما برای بازگرداندن **سابقه محلیِ متعلق به خود دستگاه** پس از بسته‌شدن فرآیند اندروید (Process Death)، صرفاً فراخوانی `importJson` کافی نیست. در بسته پیاده‌سازی P1-B باید یکی از دو راهکار زیر به‌طور صریح و با آزمون مستقل اجرا شود:
   - **راهکار پیشنهادی:** افزودن قرارداد بارگذاری کنترل‌شده محلی (مثلاً `hydrateTrustedLocalWorkspace` یا کارخانه بازیابی از رکورد محلی احرازشده با تمامیت رمزنگاری‌شده در `StorageAdapter`) که سابقه محلی (`snapshots`) را جدا از `importedReport` بازسازی و اثرانگشت ورودی/بسته را هنگام بارگذاری کنترل کند؛ و هم‌زمان مسیر `importJson` برای فایل‌های بیرونی همچنان کاملاً سخت‌گیر و غیرمعتبر باقی بماند.
3. **لایه ویرایش پیش‌نویسِ نیمه‌کامل و عملیات ردیف‌به‌ردیف (Draft & Line Editing Helpers):** `updateCaseInput` یک `SyntheticEvaluationRequest` کامل و معتبر می‌پذیرد و پیش‌نویس‌های نیمه‌تمام فرم (مثلاً ردیفی که کاربر هنوز واحد پول آن را انتخاب نکرده) را رد می‌کند. همچنین متد مجزایی برای افزودن/ویرایش/حذف یک ردیف یا یک نرخ ارز در `P0WorkspaceService` وجود ندارد. لایه `src/app/` باید یک **بافر پیش‌نویس رابط** (برای نگهداری امن فرم نیمه‌کامل در توقف برنامه) و توابع کمکی غیرمحاسباتی برای ساخت آرایه `lines`/`exchangeRates` و ارسال کل درخواست معتبر به `updateCaseInput` فراهم کند.
4. **آداپتورهای وابستگی صریح بستر (Platform Adapters):** چون هسته از ساعت سیستم، تصادفی‌سازی و تقویم بومی بی‌نیاز نگه داشته شده است، لایه `src/platform/` باید `ClockAdapter` (تأمین `evaluatedAt`/`exportedAt`/`occurredAt`)، `IdFactoryAdapter` (تأمین `caseId`، `lineId`، `lotId`، `eventId`، `deductionId`، `snapshotId` یکتا)، `CalendarAdapter` (تبدیل نمایشی شمسی/قمری بدون دست‌کاری ISO هسته) و `SyntheticPackCatalogAdapter` (بارگذاری بسته‌های مصنوعی آزمون P1) را تزریق کند.
5. **پشتیبان رمزنگاری‌شده و تبادل فایل بومی:** `P0WorkspaceService` فقط رشته JSON متن‌باز (`isEncryptedOrSigned: false`) تولید و مصرف می‌کند. ذخیره روی حافظه دستگاه، انتخاب فایل بومی اندروید (Storage Access Framework)، اشتراک‌گذاری کنترل‌شده و پوشش رمزنگاری احرازشده پشتیبان در لایه `src/platform/` و بیرون از `src/core/` قرار می‌گیرند.

پیوندها: [معماری فنی](ARCHITECTURE.md)، [جریان‌های کاربر](../06-design/USER_FLOWS.md)، [مدل داده](DATA_SCHEMA.md)، [قرارداد سرویس P0](../planning/P0_WORKSPACE_SERVICE_SPEC_FA.md).
