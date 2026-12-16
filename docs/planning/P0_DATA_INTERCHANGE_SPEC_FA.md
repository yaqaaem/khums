# قرارداد خروجی و بازیابی JSON هسته مصنوعی P0 (خمس‌یار)

این سند قرارداد قالب تبادل داده JSON برای هسته مستقل مصنوعی P0 پروژه **خمس‌یار (KhumsYar)** را تعریف می‌کند. این قرارداد صرفاً برای تبادل درون‌حافظه‌ای و رشته‌ای داده‌های آزمایشی P0 طراحی شده است و **ذخیره‌سازی امن، پشتیبان رمزنگاری‌شده، امضای دیجیتال، فتوای واقعی یا قبض رسمی نیست**.

---

## ۱. شناسه قالب، نسخه و مرزهای غیرقابل جعل

هر سند JSON تولید یا بازیابی‌شده باید یک شیء پاکتی (Envelope) بسته با فیلدهای زیر باشد؛ هر فیلد اضافی یا ناشناخته در هر سطح رد می‌شود:

| فیلد | مقدار یا نوع مجاز | توضیح |
| --- | --- | --- |
| `formatId` | `'khumsyar.p0.synthetic.interchange'` | شناسه ثابت قالب تبادل P0 |
| `schemaVersion` | `'1.0.0'` | نسخه صریح قرارداد JSON (مستقل از `engineVersion` و `packVersion`) |
| `documentKind` | `'synthetic_case_input'` \| `'synthetic_calculation_report'` \| `'synthetic_workspace_bundle'` | تفکیک صریح نوع سند |
| `exportedAt` | رشته ISO اختیاری | فراداده زمانی اطلاع‌رسانی (بی‌اثر در محاسبه و اثرانگشت) |
| `boundaries` | شیء مرزهای ثابت | تمام پرچم‌های زیر اجباری و تغییرناپذیرند |
| `payload` | شیء متناسب با `documentKind` | محتوای اصلی مطابق نوع سند |

پرچم‌های اجباری در `boundaries` (هر مقدار خلاف این جدول به‌عنوان تلاش جعل وضعیت رد می‌شود):

- `isSyntheticP0Data`: `true`
- `isRealFatwa`: `false`
- `isScientificApproval`: `false`
- `isOfficialReceiptOrSettlement`: `false`
- `isAuthoritativeCalculation`: `false`
- `isEncryptedOrSigned`: `false`

---

## ۲. تفکیک نوع محتوای قابل تبادل (`documentKind`)

| `documentKind` | نقش | محتوا | مرز اعتبار |
| --- | --- | --- | --- |
| `synthetic_case_input` | **فایل ورودی پرونده مصنوعی** | `caseInput` (`SyntheticEvaluationRequest`) و به‌طور اختیاری `expectedPackVersions`، `syntheticPacks`، `assetLedger` و `deductionLedger` | صرفاً داده ورودی برای اجرای مجدد موتور؛ شامل نتیجه یا تسویه نیست. |
| `synthetic_calculation_report` | **گزارش نتیجه محاسبه مصنوعی** | `reportTrustStatus`، `fingerprintNote`، آرایه غیرتهی `snapshots` (`CalculationSnapshot[]`) و به‌طور اختیاری `sourceCaseInput` | **نتیجه واردشده مدرک مستقل صحت محاسبه، تأیید علمی یا تسویه نیست** و برای کاربرد محاسباتی باید با ورودی و بسته‌ها تطبیق و بازمحاسبه شود. |
| `synthetic_workspace_bundle` | **بسته کامل پرونده و سابقه مصنوعی** | `caseInput` همراه با `reportTrustStatus`، `fingerprintNote` و به‌طور اختیاری `syntheticPacks`، `assetLedger`، `deductionLedger` و `snapshots` | ورودی پرونده و گزارش‌های سابقه را در فیلدهای جدا نگه می‌دارد و `caseId` آن‌ها را تطبیق می‌دهد. |

در گزارش نتیجه (`synthetic_calculation_report`) و بسته کامل (`synthetic_workspace_bundle`)، دو فیلد زیر اجباری هستند و قابل جعل نیستند:

- `reportTrustStatus`: `'unverified_imported_synthetic_report'`
- `fingerprintNote`: `'non_cryptographic_deterministic_fingerprint_not_a_signature'`

---

## ۳. نمایش دقیق اعداد، پول و وضعیت دانش (Facts)

### ۳.۱ `ExactRational` و `BigInt`

- **تبدیل به `Number` ممنوع است.**
- هر مقدار `BigInt` در قرارداد به‌صورت رشته اعشاری صحیح مبنای ۱۰ با الگوی `^-?(?:0|[1-9]\d*)$` نگهداری می‌شود.
- هر `ExactRational` صرفاً در جایگاه‌های مجاز قرارداد به‌صورت شیء بسته زیر کدگذاری می‌شود:

```json
{
  "numerator": "1",
  "denominator": "3"
}
```

- `numerator`: رشته عدد صحیح مبنای ۱۰ (`^-?(?:0|[1-9]\d*)$`)
- `denominator`: رشته عدد صحیح اکیداً مثبت مبنای ۱۰ (`^[1-9]\d*$`)؛ مخرج `0` یا منفی با خطای صریح رد می‌شود.
- مقدار `1/3` پس از خروجی و بازیابی دقیقاً `ExactRational(1n, 3n)` باقی می‌ماند.
- **منع بازسازی خودکار بر اساس برچسب:** بازسازی `ExactRational` تنها بر اساس موقعیت دقیق در طرح‌واره (Schema-driven) انجام می‌شود؛ هیچ reviver عمومی برای ساخت خودکار کلاس از برچسب‌هایی مثل `__type` وجود ندارد.

### ۳.۲ مبلغ و واحد (`MoneyAmount`)

```json
{
  "amount": { "numerator": "1250000000000000000001", "denominator": "3" },
  "unit": "TOMAN",
  "rawInput": "اختیاری",
  "normalizedInput": "اختیاری"
}
```

- `unit` فقط از مجموعه بسته `IRR`، `TOMAN`، `IQD`، `USD` و `EUR` پذیرفته می‌شود.
- واحد غایب یا خارج از فهرست با خطای `INVALID_CURRENCY_UNIT` رد می‌شود.

### ۳.۳ وضعیت حقیقت (`FactValue<T>`)

سه وضعیت متمایز بدون تبدیل `unknown` به `0`، `null` یا `false`:

1. `known`: `{ "status": "known", "value": <T معتبر>, "evidenceRef"?: string }`
2. `estimated_allowed`: `{ "status": "estimated_allowed", "value": <T معتبر>, "basisNoteFa": string غیرتهی, "ruleAllowingEstimateRef": string غیرتهی }`
3. `unknown`: `{ "status": "unknown", "reasonFa": string غیرتهی }` (وجود `value` در وضعیت `unknown` مجاز نیست)

---

## ۴. زمینه مرجع/دوره، بسته مصنوعی و سابقه Snapshot

- **زمینه تقلید (`TaqlidContext`):** `primaryMarjaId` (و در صورت وجود `baqaPermissionMarjaId` و `precautionFallbackMarjaId`) باید عضو چهار مرجع منتخب (`khamenei`، `sistani`، `khomeini`، `makarem`) باشد. تاریخ‌های `YYYY-MM-DD` با اعتبارسنجی دقیق تقویم میلادی (مستقل از منطقه زمانی) بررسی می‌شوند.
- **ارجاع و تعریف بسته (`expectedPackVersions` / `syntheticPacks`):** هر بسته واردشده باید صریحاً `packKind: 'SYNTHETIC_P0_TEST_PACK'`، `isRealFatwa: false` و برای همه قواعد `isSyntheticTestRule: true` داشته باشد. بسته‌های `empty_not_covered` (خارج از پوشش) بدون جایگزینی با مرجع دیگر یا مبلغ صفر حفظ می‌شوند.
- **سابقه `CalculationSnapshot`:**
  - پرچم‌های `isSyntheticP0Output: true` و `isRealFatwa: false` در هر snapshot، `isCompleteDefinitiveTotal: false` در هر `CurrencySubtotal` و `settlementExecutedInApp: false` همراه `requiresExternalAuthorizedVakil: true` در هر `ExternalReferralNotice` اجباری‌اند.
  - هم‌خوانی شناسه‌ها کنترل می‌شود: یکسانی `caseId`، یکتایی `snapshotId`، صعودی و یکتابودن `version`، وجود حداکثر یک snapshot با وضعیت `active`، و درستی زنجیره `supersedesSnapshotId` / `supersededBySnapshotId`.
  - در صورت وجود `assetLedger`، بقای دقیق موجودی و سازگاری کامل رویدادهای انتقال با لات‌ها راستی‌آزمایی می‌شود.

---

## ۵. امنیت ورودی نامطمئن و حدود اجرایی

تمام رشته‌های JSON ورودی **نامطمئن** فرض می‌شوند:

- **محدودیت اندازه پیش‌فرض:** `1,048,576` بایت UTF-8 (`maxBytes` قابل تنظیم).
- **محدودیت عمق تودرتویی پیش‌فرض:** `32` سطح (`maxDepth`، کنترل پیش از `JSON.parse` برای جلوگیری از سرریز پشته).
- **محدودیت طول آرایه پیش‌فرض:** `5,000` عنصر (`maxArrayLength`) و سقف طول رشته ارقام عدد صحیح `1,000` رقم (`MAX_BIGINT_DIGITS`).
- **محافظت در برابر Prototype Pollution:** هر کلید `__proto__`، `constructor` یا `prototype` در هر سطح، و هر فیلد ناشناخته بیرون از طرح‌واره، پیش از ساخت داده رد می‌شود.
- **عدم تغییر حالت موجود در شکست:** بازیابی و بارگذاری تراکنشی ابتدا کل سند و ساختارها را در حافظه موقت می‌سازد و در صورت هرگونه خطا، داده موجود بدون کوچک‌ترین تغییر حفظ می‌شود.
- **عدم تغییر یا فریز ورودی تماس‌گیرنده:** کدگذاری (`encode`) هیچ شیء ورودی تماس‌گیرنده را mutate یا freeze نمی‌کند؛ خروجی بازیابی (`decode`) به‌صورت نسخه مستقل و فریز عمیق (`immutableCopy`) برگردانده می‌شود.

---

## ۶. محدودیت‌های صریح این مرحله

- این قرارداد جایگزین ذخیره‌سازی رمزنگاری‌شده، مدیریت کلید، احراز اصالت رمزنگاری‌شده یا پشتیبان امن تولیدی (`TECH-01`) نیست.
- اثرانگشت `inputFingerprint` غیررمزنگاری‌شده است و امضای امنیتی یا اثبات اصالت منبع نیست؛ برای بررسی صحت نتیجه واردشده باید از تابع تطبیق و بازمحاسبه (`verifyImportedSnapshot`) همراه با ورودی و بسته‌های معتبر استفاده شود.
- هیچ قاعده فقهی واقعی، روش تورم، گردکردن نهایی، تخصیص منابع مختلط یا انجام مصالحه به هسته اضافه نشده است.
