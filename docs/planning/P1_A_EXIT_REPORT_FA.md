# گزارش خروج فنی بسته P1-A (رابط فارسی مصنوعی، چندپرونده درون‌حافظه‌ای و پوسته اندروید)

تاریخ: ۲۰۲۶-۱۲-۱۶ · شاخه اجرا: `gemini/p1-a-complete` · مبنای واقعی `origin/main`: `c2b716aca1cbe2b08644ba94a78da9dc73a42da6` (پس از PR #15) · مجوز مالک: ثبت‌شده در [DECISIONS.md](../07-quality/DECISIONS.md) (`D27`).

> **هشدار مرز اعتماد:** تکمیل فنی `P1-A` صرفاً به معنای آماده بودن نسخه آزمایشی آفلاین با **داده کاملاً مصنوعی و حافظه موقت** است و به هیچ عنوان جایگزین ذخیره‌سازی رمزنگاری‌شده (`P1-B`/`TECH-01`)، آزمون دستگاه واقعی و ساخت APK (`P1-C`)، یا دروازه‌های علمی/امنیتی/انتشار (`DOC-03`، `FIQH-01`، `SEC-01`، `G2`، `G3`، `G4a`، `G4b`) نیست.

## ۱. جدول تطبیق معیارهای بسته P1-A (تکمیل‌شده در برابر تکمیل‌نشده)

| حوزه / معیار P1-A | وضعیت واقعی | مسیر پیاده‌سازی و شاهد بررسی |
| --- | --- | --- |
| جدایی ۴ لایه (`ui` / `app` / `platform` / `core`) بدون تغییر موتور P0 | **تکمیل و تأیید شده** | `src/core/` دست‌نخورده؛ `tsconfig.core.json` در `verify:p0` موفق؛ ممیزی ایستا در `tests/p1-app-coordinator.test.ts` نبود واردات React/DOM/Capacitor در `src/core` و `src/app` را می‌سنجد. |
| سازگاری ابزار ساخت/آزمون P0 و حفظ تمام ۵۴ آزمون قبلی | **تکمیل و تأیید شده** | `npm run verify:p0` و `npm run verify:p1a` موفق؛ تمام ۵۴ آزمون P0 به‌همراه ۱۲ آزمون تازه (مجموع ۶۶ آزمون در ۱۱ فایل) در هر سه منطقه زمانی `UTC`، `Asia/Tehran` و `America/Los_Angeles` پاس شدند. |
| هماهنگ‌کننده چندپرونده درون‌حافظه‌ای با جدایی کامل اسلات‌ها | **تکمیل و تأیید شده** | `src/app/app-coordinator.ts` (`KhumsYarAppCoordinator`) و `src/app/draft-types.ts`؛ جدایی خطوط، پیش‌نویس‌ها، دفاتر، تاریخچه و جلوگیری از برخورد شناسه در `replace_workspace` در `tests/p1-app-coordinator.test.ts` آزموده شدند. |
| حفظ پیش‌نویس ناتمام و منع تبدیل `unknown` به `0` یا `false` | **تکمیل و تأیید شده** | فرم‌های `src/ui/components/LinesInputTab.tsx` و `compileLineDraft`؛ در آزمون‌های هماهنگ‌کننده و رابط (`tests/p1-ui-flows.test.tsx`) خطای نبود واحد پول بدون پاک‌شدن پیش‌نویس و حالت `unknown` بدون تولید عدد صفر بررسی شدند. |
| رابط فارسی/RTL، دسترس‌پذیری، نشان دائمی مصنوعی و نبود ذخیره جعلی | **تکمیل و تأیید شده** | `index.html` (`dir="rtl"` بدون فونت بیرونی)، `src/index.css`، `src/ui/App.tsx`؛ نوار غیرقابل‌حذف «نسخه آزمایشی با داده مصنوعی»، هشدار حافظه موقت، دکمه «متن درشت» درون‌حافظه‌ای و ممیزی ایستا برای نبود `localStorage`/`sessionStorage`/`indexedDB`/SQLite. |
| گردش‌های کامل مرجع/دوره، ردیف‌ها، دفاتر، محاسبه، انقضا و ارجاع بیرونی | **تکمیل و تأیید شده** | `ContextPeriodTab.tsx`، `LinesInputTab.tsx`، `LedgersTab.tsx`، `CalculationResultsTab.tsx`؛ نمایش جمع جزئی بدون مخلوط‌کردن ارزها، کارت غیرقابل‌اجرای ارجاع به وکیل (`settlementExecutedInApp: false` بدون دکمه پرداخت/مصالحه/قبض)، ردپای گام‌به‌گام، گزارش متنی فارسی و نوار انقضای نسخه. |
| تبادل JSON مصنوعی، سیاست‌های تعارض و تطبیق فنی گزارش واردشده | **تکمیل و تأیید شده** | `src/ui/components/InterchangeTab.tsx`؛ خروجی‌های سه‌گانه با هشدار `isEncryptedOrSigned: false`، ورود با سیاست‌های `reject` / `replace_workspace` / پرونده جدید و `packPolicy`، و `verifyImportedReport` با حفظ پرچم‌های عدم‌مرجعیت (`remainsNonAuthoritative: true`). |
| پوسته Capacitor/Android با دارایی محلی و تنظیمات سخت‌سازی فایل‌ها | **تکمیل در سطح فایل و `cap sync`** | `capacitor.config.ts` (`webDir: 'dist/web'`، بدون `server.url`)، `android/app/src/main/AndroidManifest.xml` (`allowBackup="false"`، `fullBackupContent`، `dataExtractionRules`، `usesCleartextTraffic="false"`), `backup_rules.xml`، `data_extraction_rules.xml` و `MainActivity.java` (`FLAG_SECURE`)؛ `npm run cap:sync:android` با موفقیت اجرا و دارایی‌های محلی در `android/app/src/main/assets/public/` بررسی شد. |
| ساخت بومی Gradle / APK دیباگ و آزمون روی دستگاه واقعی اندروید | **اجرا نشده (محیط فاقد JDK/SDK/دستگاه)** | در محیط کانتینر جاری `JAVA`، `GRADLE` و `ANDROID_HOME` نصب نیستند؛ بنابراین ساخت `.apk`، نصب آفلاین، آزمون عملی `FLAG_SECURE` در Recent Apps، آزمون `adb backup`/D2D، TalkBack و حذف احتمالی مجوز `INTERNET` انجام نشده و به محیط دارای Android SDK و مرحله `P1-C` موکول است. |
| آزمون مرورگر واقعی (Chromium / Playwright) روی پیش‌نمایش زنده | **اجرا نشده (محیط فاقد Chromium)** | سرور محلی Vite روی پورت `3000` پاسخ `HTTP 200 OK` داد، اما باینری مرورگر Chromium در محیط موجود نیست؛ گردش‌های کامل رندر رابط به‌صورت خودکار با `@testing-library/react` و `jsdom` اجرا و تأیید شدند. |
| ذخیره‌سازی پایدار رمزنگاری‌شده، کلید، پشتیبان اتمی و بازنشانی Process Death | **خارج از دامنه P1-A (موکول به P1-B)** | طبق بازبینی PR #15 و دستور مالک، در P1-A عمداً هیچ ذخیره‌سازی دائمی پیاده‌سازی نشده است و به تکمیل `TECH-01` و بسته `P1-B` موکول است. |

## ۲. نسخه‌های انتخاب‌شده و دلیل فنی

- **React `19.3.1` / Vite `8.4.4` / Tailwind CSS `4.3.5` / `lucide-react` `1.93.0`**: سبک، بدون وابستگی شبکه‌ای و بدون فریم‌ورک UI سنگین؛ تمام سبک‌ها و آیکون‌ها در بسته محلی `dist/web` جمع می‌شوند.
- **Capacitor `8.7.1`** (`@capacitor/core`، `@capacitor/cli`، `@capacitor/android`): نسخه `9.x` مستلزم `Node >= 24` است؛ برای سازگاری مستقیم با Node `22` LTS (هم‌تراز محیط اجرایی و CI پروژه) نسخه پایدار `8.7.1` انتخاب شد (`minSdkVersion = 24`، `compileSdkVersion = 36`، `targetSdkVersion = 36`).
- **Vitest `5.1.2` / `@testing-library/react` `16.3.3` / `jsdom` `31.3.0`**: پوشش خودکار هماهنگ‌کننده و گردش‌های رندرشده رابط بدون افزودن وابستگی زمان اجرا به بسته محصول.

## ۳. دستورات بازتولید محلی

- نصب پاک وابستگی‌ها از lockfile: `npm ci`
- اجرای پیش‌نمایش محلی توسعه (پورت ۳۰۰۰): `npm run dev`
- اجرای کامل آزمون‌ها و کنترل‌های P0 + P1-A: `npm run verify:p1a`
- ساخت بسته وب و همگام‌سازی دارایی‌های محلی اندروید: `npm run cap:sync:android`
- ساخت دیباگ اندروید (نیازمند JDK + Android SDK روی سیستم توسعه‌دهنده): اجرای `./gradlew assembleDebug` (در ویندوز `gradlew.bat assembleDebug`) در پوشه `android/`.

پیوندها: [راهنمای بسته‌های P1](P1_IMPLEMENTATION_PACKAGE_FA.md)، [بازبینی طراحی P1](P1_DESIGN_REVIEW_FA.md)، [تصمیم‌ها](../07-quality/DECISIONS.md)، [ساخت اندروید](../05-technical/ANDROID_BUILD.md).
