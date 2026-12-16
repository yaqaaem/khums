import type { CalendarSystem } from '../core/index.js';
import type {
  CalendarAdapter,
  ClockAdapter,
  FormattedCalendarDate,
  IdFactoryAdapter,
} from './types.js';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const CALENDAR_LABELS_FA: Readonly<Record<CalendarSystem, string>> = {
  jalali: 'هجری شمسی (نمایشی)',
  hijri_lunar: 'هجری قمری (نمایشی/تثبیت‌نشده)',
  gregorian: 'میلادی (ISO مبنا)',
};

export function createSystemClockAdapter(): ClockAdapter {
  return {
    nowIsoTimestamp(): string {
      return new Date().toISOString();
    },
    todayIsoDate(): string {
      return new Date().toISOString().slice(0, 10);
    },
  };
}

export function createFixedClockAdapter(isoTimestamp: string): ClockAdapter {
  const normalized = isoTimestamp.trim();
  const datePart = normalized.slice(0, 10);
  return {
    nowIsoTimestamp(): string {
      return normalized;
    },
    todayIsoDate(): string {
      return ISO_DATE_RE.test(datePart) ? datePart : '2026-03-21';
    },
  };
}

export function createSequentialIdFactory(prefix = 'SYNTH'): IdFactoryAdapter {
  const counters = {
    caseSeq: 0,
    lineSeq: 0,
    lotSeq: 0,
    eventSeq: 0,
    deductionSeq: 0,
    rateSeq: 0,
  };

  const pad = (n: number): string => String(n).padStart(3, '0');

  return {
    nextCaseId(): string {
      counters.caseSeq += 1;
      return `${prefix}-CASE-${pad(counters.caseSeq)}`;
    },
    nextLineId(): string {
      counters.lineSeq += 1;
      return `${prefix}-LINE-${pad(counters.lineSeq)}`;
    },
    nextLotId(): string {
      counters.lotSeq += 1;
      return `${prefix}-LOT-${pad(counters.lotSeq)}`;
    },
    nextEventId(): string {
      counters.eventSeq += 1;
      return `${prefix}-EVT-${pad(counters.eventSeq)}`;
    },
    nextDeductionId(): string {
      counters.deductionSeq += 1;
      return `${prefix}-DED-${pad(counters.deductionSeq)}`;
    },
    nextRateId(): string {
      counters.rateSeq += 1;
      return `${prefix}-FX-${pad(counters.rateSeq)}`;
    },
    nextSnapshotId(params: { readonly caseId: string; readonly version: number }): string {
      return `${params.caseId}-snap-v${params.version}`;
    },
  };
}

export function createIntlCalendarAdapter(): CalendarAdapter {
  return {
    formatIsoDate(isoDate: string, calendarSystem: CalendarSystem): FormattedCalendarDate {
      const calendarLabelFa = CALENDAR_LABELS_FA[calendarSystem];
      if (!ISO_DATE_RE.test(isoDate)) {
        return {
          isoDate,
          calendarSystem,
          calendarLabelFa,
          formattedFa: 'تاریخ ISO نامعتبر',
        };
      }

      if (calendarSystem === 'gregorian') {
        return {
          isoDate,
          calendarSystem,
          calendarLabelFa,
          formattedFa: isoDate,
        };
      }

      const utcNoon = new Date(`${isoDate}T12:00:00Z`);
      if (Number.isNaN(utcNoon.getTime())) {
        return {
          isoDate,
          calendarSystem,
          calendarLabelFa,
          formattedFa: 'تاریخ ISO نامعتبر',
        };
      }

      const locale =
        calendarSystem === 'jalali'
          ? 'fa-IR-u-ca-persian'
          : 'fa-IR-u-ca-islamic-umalqura';

      try {
        const formattedFa = new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          timeZone: 'UTC',
        }).format(utcNoon);

        return {
          isoDate,
          calendarSystem,
          calendarLabelFa,
          formattedFa,
          ...(calendarSystem === 'hijri_lunar'
            ? {
                caveatFa:
                  'تطبیق تقویم قمری قراردادی با رؤیت هلال در این نسخه مصنوعی تثبیت نشده است (O07/O11).',
              }
            : {}),
        };
      } catch {
        return {
          isoDate,
          calendarSystem,
          calendarLabelFa,
          formattedFa: isoDate,
          caveatFa: 'تبدیل نمایشی تقویم در این محیط در دسترس نبود؛ تاریخ ISO مبنا نمایش داده شد.',
        };
      }
    },
  };
}
