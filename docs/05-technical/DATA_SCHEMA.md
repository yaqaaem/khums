# مدل مفهومی داده

این قرارداد مفهومی است؛ migration، SQL و کد اکنون تولید نمی‌شود. شناسه پایدار انگلیسی، نسخه قالب، تاریخ ایجاد/اصلاح و مرجع مالکیت برای موجودیت‌های لازم لحاظ شود.

| موجودیت | داده کلیدی و رابطه |
| --- | --- |
| Profile / TaqlidContext | مالک، زبان، زمینه تقلید و نسخه تاریخی |
| KhumsPeriod | پروفایل، آغاز/پایان و وضعیت باز/بسته |
| Asset / AssetEvent | نوع، مقدار، واحد، سهم و زنجیره رویداد |
| FundingSource / Allocation | منشأ و نسبت تأمین هر دارایی |
| Valuation / ExchangeRate | مبنا، زمان مؤثر، ارز، نرخ و منبع |
| Debt / DeductionAllocation | تعهد و کسور مجاز مصرف‌شده |
| CalculationSnapshot / Line | ورودی ثابت، نتیجه، trace و نسخه‌های موتور/بسته/نرخ |
| Source / Ruling / Rule / Pack | انتساب، وضعیت علمی و سازگاری |
| Contact / Representative / Authorization | کانال، هویت و حدود اختیار مستقل |
| Consultation / Consent / Attachment | مأموریت، داده انتخاب‌شده، رضایت و سند خصوصی |
| Settlement / Installment | اقدام معتبر انسانی، شروط و تعهدهای حاصل |
| Payment / Transfer / Receipt | رویداد وجه، انتقال و اصالت سند |
| AuditEvent | نقش مؤثر، عمل و ارجاع غیرحساس رویداد |

## قواعد تمامیت

هر داده خصوصی به پروفایل یا پرونده مجاز مرتبط است. پول شامل رشته اعشاری و واحد است؛ null یا unknown با صفر برابر نیست. مجموع سهم و تخصیص باید کنترل شود. شماره منبع و نسخه مرجع با شماره پرونده مالی اشتباه نشود.

مرجع محاسبه، دریافت‌کننده و صادرکننده قبض سه کلید مستقل‌اند. رابطه‌های پرداخت/قبض و منشأ/دارایی می‌توانند چندبه‌چند با مقدار تخصیص مشخص باشند. داده عمومی و خصوصی در ذخیره و مسیر انتشار جدا بمانند.

## زمان

لحظه فنی با UTC، تاریخ مدنی با تقویم و منطقه زمانی معین ذخیره شود. سال خمسی تابع قاعده مربوط و انتخاب احرازشده است؛ تبدیل نمایش شمسی/قمری/میلادی نباید مرز دوره را بی‌صدا جابه‌جا کند. تقویم قمری و تفاوت رؤیت/تقویم نیازمند سیاست علمی روشن است.

## نسخه و مهاجرت

schemaVersion، appVersion، engineVersion، packVersion و نرخ‌های snapshot مستقل‌اند. پیش از مهاجرت پشتیبان امن تهیه و بازیابی آزمون شود؛ شکست مهاجرت داده اصلی را دست‌نخورده نگه دارد. نتیجه نهایی با update جایگزین نمی‌شود؛ نسخه اصلاحی و رابطه supersedes ثبت می‌شود.


## تکمیل قراردادهای فقهی و مالی پس از بازبینی

| موجودیت/بُعد | فیلدهای مفهومی لازم |
| --- | --- |
| TaqlidContext / TaqlidTransition | packSet نسخه‌دار، نقش و دامنه هر بسته، زمینه قبلی/جدید، effectiveAt، مستند و reviewStatus |
| Ruling / Resolution | rulingKind مستقل از resolutionStatus، اعتبار منبع، reasonCodes، missingFacts، nextAction |
| Lot / LotAllocation / LedgerEvent | مقدار اولیه/remainingQuantity، واحد، منشأ، سابقه تخمیس و نسخه اثبات، تخصیص برداشت و ruleRef |
| Disposal / Acquisition | مقدار فروخته/تبدیل‌شده، disposedCostBasis و realizedProceedsDelta، ارز/زمان، پیوند اتمی انتقال |
| Debt / DeductionAllocation | debtPurpose، originPeriodId، linkedAssetId اختیاری، dueStatus، dueAt، ارز، مانده، پرداخت و مقدار کسرشده در هر دوره |
| PaymentFundingPlan | منبع عین/مال دارای سابقه تخمیس/درآمد دوره جدید/مختلط/نامعلوم، تخصیص منشأ، قاعده و نسخه سناریو |
| PeriodPolicy | periodMode، calendarSystem، مبنای مرز دوره و وضعیت احراز؛ جدا از نمونه KhumsPeriod |
| SettlementRecord | نوع اقدام، actorId، mandateSnapshotId، actedAt، مرجع، مبلغ/مال، شروط/مدت، اثر احرازشده و شاهد خصوصی |
| ServiceCatalog / AuthorizationSnapshot | نسخه خدمت، اعتبار زمانی/ابطال و شاهد اختیار در لحظه عمل؛ مستقل از Pack |
| ValuationSnapshot | valuationBasis، زمان مؤثر/دریافت، bid/ask یا مبنای مصوب دیگر، ارز و منبع |
| CalculationSnapshot | زمینه و packSet کامل، سیاست دوره/گردکردن، نرخ‌ها و نسخه برنامه منبع پرداخت |

این فهرست فیلد، طرح پایگاه داده اجرایی نیست. ثبت تفاضل فروش اثبات تعلق خمس به آن نیست. settled، paid و covered در موجودیت‌های مختلف معانی مستقل دارند.

periodMode در قرارداد می‌تواند single_annual، per_income_anniversary، dual_business_personal یا unestablished باشد؛ این عناوین مدل‌سازی‌اند و مشروعیت یا پوشش هیچ‌یک مفروض نیست. calendarSystem شامل jalali، hijri_lunar و gregorian است و مبنای قمری/رؤیت نیز باید جدا ثبت شود. هر پرونده می‌تواند چند دوره مرتبط داشته باشد. محدودکردن قابلیت MVP به یک حالت، محدودیت اعلام‌شده است و باقی حالات به out_of_pack_coverage می‌روند.

SettlementRecord از قبض پرداخت مستقل است و بدون انتقال فوری وجه هم می‌تواند وجود داشته باشد. نسخه اختیار در لحظه عمل حفظ می‌شود؛ ابطال بعدی به‌تنهایی مجوز بازنویسی اثر عمل گذشته نیست و اثر شرعی آن نیازمند بررسی معتبر است.

پیوندها: [دارایی](../03-financial/ASSET_MANAGEMENT.md)، [ارز](../03-financial/MULTI_CURRENCY.md)، [آزمون](../07-quality/TESTING_STRATEGY.md).
