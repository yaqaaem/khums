/**
 * P0-07 / A12: Human-readable Persian plain-text report renderer for P0 snapshots.
 *
 * Explicitly separates known subtotals from incomplete / out-of-coverage /
 * external-authority items, and never claims a fatwa, official receipt, or
 * executed settlement.
 */

import { CURRENCY_METADATA } from './money.js';
import { SELECTED_MARAJI } from './maraji.js';
import {
  type CalculationSnapshot,
  type ResolutionStatus,
} from './synthetic-engine.js';

const RESOLUTION_LABELS_FA: Readonly<Record<ResolutionStatus, string>> = Object.freeze({
  covered: 'دارای پوشش مصنوعی (صرفاً آزمایش فنی P0)',
  conditional: 'مشروط',
  incomplete_user_data: 'داده ناقص / نامعلوم (بدون تبدیل به صفر)',
  out_of_pack_coverage: 'خارج از پوشش بسته مرجع منتخب',
  requires_human_authority: 'نیازمند مراجعه بیرونی به صاحب اختیار (وکیل شرعی دارای حکم رسمی)',
  rule_conflict_or_suspended: 'تعارض یا تعلیق قاعده',
});

function formatCurrencyLabelFa(unit: keyof typeof CURRENCY_METADATA): string {
  return CURRENCY_METADATA[unit]?.labelFa ?? `واحد نامعتبر (${String(unit)})`;
}

export function renderPersianTextReport(snapshot: CalculationSnapshot): string {
  const marjaId = snapshot.taqlidContext?.primaryMarjaId;
  const marja = marjaId ? SELECTED_MARAJI[marjaId] : undefined;
  const lines: string[] = [];

  lines.push('============================================================');
  lines.push('گزارش متنی نمونه فنی P0 — پروژه خمس‌یار (KhumsYar)');
  lines.push('هشدار: داده و قواعد این گزارش کاملاً مصنوعی و آزمایشی هستند.');
  lines.push('این خروجی فتوا، تأیید علمی، قبض رسمی دفتر یا مصالحه انجام‌شده نیست.');
  lines.push('============================================================');
  lines.push('');

  lines.push(`شناسه پرونده: ${snapshot.caseId}`);
  lines.push(`شناسه نسخه نتیجه (Snapshot): ${snapshot.snapshotId} (نسخه ${snapshot.version})`);
  lines.push(`وضعیت نسخه: ${snapshot.status === 'active' ? 'فعال' : 'منقضی (جایگزین‌شده با نسخه جدید)'}`);
  if (snapshot.supersedesSnapshotId) {
    lines.push(`جانشین نسخه قبلی: ${snapshot.supersedesSnapshotId}`);
  }
  if (snapshot.invalidationReasonFa) {
    lines.push(`علت انقضای نسخه: ${snapshot.invalidationReasonFa}`);
  }
  lines.push(`زمان ایجاد: ${snapshot.createdAt}`);
  lines.push(`نسخه موتور: ${snapshot.engineVersion}`);
  lines.push(`اثرانگشت ورودی و نسخه‌ها: ${snapshot.inputFingerprint}`);
  lines.push('');

  lines.push('--- زمینه تقلید و دوره ---');
  lines.push(
    `مرجع منتخب: ${marja ? `${marja.displayNameFa} (${marja.marjaId})` : `نامعتبر/ثبت‌نشده (${String(marjaId ?? '')})`}`
  );
  lines.push(`حالت دوره: ${snapshot.taqlidContext.periodPolicy.periodMode} | تقویم: ${snapshot.taqlidContext.periodPolicy.calendarSystem}`);
  lines.push(
    `بازه دوره: ${snapshot.taqlidContext.periodPolicy.periodStartDate} تا ${snapshot.taqlidContext.periodPolicy.periodEndDate}`
  );
  const packEntries = Object.entries(snapshot.packVersionsUsed);
  if (packEntries.length > 0) {
    lines.push(
      `بسته‌های استفاده‌شده: ${packEntries.map(([id, ver]) => `${id}@${ver}`).join('، ')}`
    );
  } else {
    lines.push('بسته‌های استفاده‌شده: هیچ بسته ثبت‌شده‌ای برای مرجع منتخب وجود ندارد.');
  }
  lines.push('');

  lines.push('--- جزئیات ردیف‌ها ---');
  for (const item of snapshot.lines) {
    lines.push(`* [${item.lineId}] ${item.labelFa}`);
    const statusLabel = RESOLUTION_LABELS_FA[item.resolutionStatus] ?? 'وضعیت نامعتبر';
    lines.push(`  وضعیت پردازش: ${statusLabel} (${item.resolutionStatus})`);
    lines.push(`  نوع بیان: ${item.rulingKind}`);
    if (item.packId && item.packVersion) {
      lines.push(`  بسته و نسخه: ${item.packId} (${item.packVersion})`);
    }
    if (item.ruleId || item.syntheticSourceRef) {
      lines.push(
        `  قاعده و منبع مصنوعی: ${item.ruleId ?? '-'} | ${item.syntheticSourceRef ?? '-'}`
      );
    }
    if (item.rawInputPreserved) {
      lines.push(`  متن ورودی خام محفوظ: «${item.rawInputPreserved}»`);
    }
    if (item.baseAmount) {
      lines.push(
        `  مبلغ مبنا: ${item.baseAmount.amount.toExactDisplayString()} ${item.baseAmount.unit} (${formatCurrencyLabelFa(item.baseAmount.unit)})`
      );
    }
    if (item.calculatedAmount) {
      lines.push(
        `  مقدار محاسبه‌شده مصنوعی (دقیق): ${item.calculatedAmount.amount.toExactDisplayString()} ${item.calculatedAmount.unit} (${formatCurrencyLabelFa(item.calculatedAmount.unit)})`
      );
    }
    if (item.externalReferralEstimate) {
      lines.push(
        `  برآورد صرفاً جهت ارائه بیرونی به وکیل شرعی: ${item.externalReferralEstimate.amount.toExactDisplayString()} ${item.externalReferralEstimate.unit} (${formatCurrencyLabelFa(item.externalReferralEstimate.unit)})`
      );
    }
    if (item.externalReferral) {
      lines.push(`  مرز ارجاع بیرونی: ${item.externalReferral.guidanceFa}`);
    }
    if (item.missingFacts.length > 0) {
      lines.push(`  داده‌های ناقص/نامعلوم: ${item.missingFacts.join('، ')}`);
    }
    if (item.trace.length > 0) {
      lines.push('  ردپای محاسبه (Trace):');
      for (const t of item.trace) {
        lines.push(`    - [${t.step}] ${t.detailFa}`);
      }
    }
    lines.push(`  اقدام بعدی: ${item.nextActionFa}`);
  }
  lines.push('');

  lines.push('--- خلاصه مبالغ و موارد باز ---');
  if (snapshot.knownSubtotalsByCurrency.length === 0) {
    lines.push('هیچ قلم روشنِ دارای پوشش برای جمع وجود ندارد.');
  } else {
    for (const subtotal of snapshot.knownSubtotalsByCurrency) {
      lines.push(
        `- ${subtotal.labelFa}: ${subtotal.exactAmount.toExactDisplayString()} ${subtotal.unit} (${formatCurrencyLabelFa(subtotal.unit)}) [ردیف‌ها: ${subtotal.lineIds.join('، ')}]`
      );
    }
  }
  lines.push(
    `تعداد ردیف‌های باز/غیرمشمول جمع روشن: ${snapshot.openLineCount} (نیازمند صاحب اختیار: ${snapshot.externalAuthorityLineCount} | خارج از پوشش: ${snapshot.outOfCoverageLineCount})`
  );
  lines.push('');

  lines.push('--- فرض‌ها و محدودیت‌های باز ---');
  for (const note of snapshot.openAssumptionsFa) {
    lines.push(`- ${note}`);
  }

  return lines.join('\n');
}
