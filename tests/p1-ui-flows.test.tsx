// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { KhumsYarAppCoordinator } from '../src/app/index.js';
import { createFixedClockAdapter, createSequentialIdFactory } from '../src/platform/index.js';
import { App } from '../src/ui/App.js';

afterEach(() => {
  cleanup();
});

function renderTestApp() {
  const coordinator = new KhumsYarAppCoordinator({
    clock: createFixedClockAdapter('2026-03-21T10:00:00Z'),
    ids: createSequentialIdFactory('UI'),
  });
  const utils = render(<App coordinator={coordinator} />);
  return { coordinator, ...utils };
}

describe('P1-A Persian RTL UI End-to-End Flows (jsdom + Testing Library)', () => {
  it('renders permanent synthetic badge, volatility warning, RTL direction, and large-text toggle', () => {
    const { container } = renderTestApp();

    expect(container.firstElementChild?.getAttribute('dir')).toBe('rtl');
    expect(screen.getByText('نسخه آزمایشی با داده مصنوعی')).toBeTruthy();
    expect(
      screen.getByText(/ذخیره‌سازی دائمی غیرفعال است؛ داده‌ها فقط در حافظه موقت/)
    ).toBeTruthy();
    // Never displays fake persistent save text
    expect(screen.queryByText('ذخیره شد')).toBeNull();

    const largeTextBtn = screen.getByRole('button', { name: /متن درشت/ });
    expect(largeTextBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(largeTextBtn);
    expect(largeTextBtn.getAttribute('aria-pressed')).toBe('true');
  });

  it('completes full case lifecycle: create, add known & unknown lines, calculate, inspect external authority boundary, invalidate, and verify JSON report', () => {
    renderTestApp();

    // 1. Load mixed synthetic sample template from start state
    fireEvent.click(screen.getByRole('button', { name: 'شروع سریع با نخستین نمونه مصنوعی' }));
    expect(screen.getByRole('heading', { name: /نمونه مصنوعی ۱/ })).toBeTruthy();

    // 2. Navigate to Calculation & Results tab and run calculation
    fireEvent.click(screen.getByRole('tab', { name: 'محاسبه و سابقه' }));
    fireEvent.click(screen.getByRole('button', { name: 'اجرای محاسبه مصنوعی' }));

    // Partial subtotal + open items + external authority card without settlement execution
    expect(screen.getByText('نتیجه جزئی همراه با موارد باز')).toBeTruthy();
    const externalCard = screen.getByRole('region', {
      name: 'کارت مرز ارجاع به صاحب اختیار بیرونی',
    });
    expect(within(externalCard).getByText(/settlementExecutedInApp: false/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /پرداخت|نهایی‌سازی مصالحه|صدور قبض/ })).toBeNull();

    // Expand line trace
    const traceButtons = screen.getAllByRole('button', { name: /نمایش ردپای گام‌به‌گام/ });
    expect(traceButtons.length).toBeGreaterThan(0);
    fireEvent.click(traceButtons[0]!);
    expect(screen.getByRole('button', { name: 'بستن ردپای گام‌به‌گام' })).toBeTruthy();

    // 3. Edit inputs -> add a new known line -> verify invalidation banner appears
    fireEvent.click(screen.getByRole('tab', { name: 'ردیف‌های ورودی' }));
    fireEvent.change(screen.getByLabelText('عنوان فارسی ردیف'), {
      target: { value: 'پس‌انداز تازه آزمایشی' },
    });
    fireEvent.change(screen.getByLabelText('مبلغ (دقیق؛ ارقام فارسی یا لاتین)'), {
      target: { value: '2500000' },
    });
    fireEvent.change(screen.getByLabelText('واحد پول (اجباری و صریح)'), {
      target: { value: 'TOMAN' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'ثبت ردیف در پرونده' }));

    // Invalidation indicator appears in active header & results tab
    expect(screen.getByRole('button', { name: /نتیجه منقضی است/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'محاسبه و سابقه' }));
    expect(screen.getByText('نتیجه محاسبه قبلی منقضی شده است')).toBeTruthy();

    // Recalculate -> v2 active, v1 preserved as superseded
    fireEvent.click(screen.getByRole('button', { name: 'اجرای محاسبه مصنوعی' }));
    expect(screen.getByText(/سابقه نسخه‌های تغییرناپذیر محاسبه \(2\)/)).toBeTruthy();

    // 4. Export calculation report JSON, re-import it, and run independent technical verification
    fireEvent.click(screen.getByRole('tab', { name: 'تبادل JSON' }));
    fireEvent.click(
      screen.getByRole('button', { name: /خروجی گزارش محاسبه/ })
    );
    const exportedArea = screen.getByLabelText('متن خروجی JSON مصنوعی') as HTMLTextAreaElement;
    expect(exportedArea.value).toContain('"isEncryptedOrSigned": false');

    fireEvent.change(screen.getByLabelText('متن JSON برای ورود'), {
      target: { value: exportedArea.value },
    });
    fireEvent.click(screen.getByRole('button', { name: 'اجرای ورود و اعتبارسنجی JSON' }));
    fireEvent.click(screen.getByRole('button', { name: 'تطبیق فنی با بازمحاسبه مستقل' }));

    expect(screen.getByText('تطبیق فنی با بازمحاسبه مستقل مطابق بود')).toBeTruthy();
    expect(screen.getByText(/remainsNonAuthoritative=true/)).toBeTruthy();
  });

  it('shows accessible alert on missing currency unit without losing draft text', () => {
    renderTestApp();

    fireEvent.click(screen.getByRole('button', { name: 'ساخت پرونده مصنوعی خالی' }));
    fireEvent.click(screen.getByRole('tab', { name: 'ردیف‌های ورودی' }));

    const labelInput = screen.getByLabelText('عنوان فارسی ردیف') as HTMLInputElement;
    fireEvent.change(labelInput, { target: { value: 'ردیف بدون واحد' } });
    fireEvent.change(screen.getByLabelText('مبلغ (دقیق؛ ارقام فارسی یا لاتین)'), {
      target: { value: '12345' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'ثبت ردیف در پرونده' }));

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('واحد پول باید صریحاً انتخاب شود');
    // Draft input is preserved intact
    expect(labelInput.value).toBe('ردیف بدون واحد');
  });
});
