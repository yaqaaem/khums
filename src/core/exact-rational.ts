/**
 * P0-02: Exact rational arithmetic backed by BigInt.
 *
 * Avoids IEEE-754 floating-point error and hidden intermediate rounding
 * (e.g., 1/3 + 1/3 + 1/3 === 1 exactly).
 */

export type ParseRationalResult =
  | {
      readonly ok: true;
      readonly value: ExactRational;
      readonly rawInput: string;
      readonly normalizedInput: string;
    }
  | {
      readonly ok: false;
      readonly code: 'EMPTY_INPUT' | 'INVALID_FORMAT' | 'ZERO_DENOMINATOR';
      readonly rawInput: string;
      readonly messageFa: string;
    };

const PERSIAN_DIGITS: Readonly<Record<string, string>> = {
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

const ARABIC_INDIC_DIGITS: Readonly<Record<string, string>> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

function absBigInt(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = absBigInt(a);
  let y = absBigInt(b);
  while (y !== 0n) {
    const r = x % y;
    x = y;
    y = r;
  }
  return x === 0n ? 1n : x;
}

function pow10(exp: number): bigint {
  let result = 1n;
  for (let i = 0; i < exp; i++) {
    result *= 10n;
  }
  return result;
}

/**
 * Normalizes Persian/Arabic-Indic numerals and common separators while
 * leaving the caller able to retain the original raw text for auditability.
 */
export function normalizeNumericInput(raw: string): string {
  if (typeof raw !== 'string') {
    return '';
  }
  let out = raw.trim();
  let mapped = '';

  for (const ch of out) {
    if (PERSIAN_DIGITS[ch] !== undefined) {
      mapped += PERSIAN_DIGITS[ch];
    } else if (ARABIC_INDIC_DIGITS[ch] !== undefined) {
      mapped += ARABIC_INDIC_DIGITS[ch];
    } else if (ch === '٫') {
      // Arabic decimal separator
      mapped += '.';
    } else if (ch === '٬' || ch === ',' || ch === '_' || ch === '\u00A0' || ch === ' ') {
      // Thousands / grouping separator
      continue;
    } else if (ch === '−' || ch === '–') {
      mapped += '-';
    } else {
      mapped += ch;
    }
  }

  out = mapped;
  return out;
}

export function isExactRational(value: unknown): value is ExactRational {
  return value instanceof ExactRational;
}

function assertExactRational(value: unknown, label: string): ExactRational {
  if (!isExactRational(value)) {
    throw new TypeError(`${label} must be an ExactRational instance.`);
  }
  return value;
}

export class ExactRational {
  public readonly numerator: bigint;
  public readonly denominator: bigint;

  private constructor(numerator: bigint, denominator: bigint) {
    if (typeof numerator !== 'bigint' || typeof denominator !== 'bigint') {
      throw new TypeError('ExactRational numerator and denominator must be bigint values.');
    }
    if (denominator === 0n) {
      throw new RangeError('Denominator cannot be zero.');
    }
    const sign = denominator < 0n ? -1n : 1n;
    const signedNum = numerator * sign;
    const positiveDen = denominator * sign;
    const divisor = gcdBigInt(signedNum, positiveDen);
    this.numerator = signedNum / divisor;
    this.denominator = positiveDen / divisor;
    Object.freeze(this);
  }

  public static readonly ZERO = new ExactRational(0n, 1n);
  public static readonly ONE = new ExactRational(1n, 1n);

  public static fromFraction(numerator: bigint, denominator: bigint): ExactRational {
    return new ExactRational(numerator, denominator);
  }

  public static fromInteger(value: bigint): ExactRational {
    return new ExactRational(value, 1n);
  }

  public static parse(raw: string): ParseRationalResult {
    if (typeof raw !== 'string') {
      return {
        ok: false,
        code: 'INVALID_FORMAT',
        rawInput: String(raw),
        messageFa: 'ورودی عددی باید رشته متنی معتبر باشد.',
      };
    }

    if (raw.trim().length === 0) {
      return {
        ok: false,
        code: 'EMPTY_INPUT',
        rawInput: raw,
        messageFa: 'مقدار عددی وارد نشده است.',
      };
    }

    // Validate grouping BEFORE normalization discards separators. A malformed
    // amount such as "1,2" must not silently become twelve.
    const groupingInput = raw.trim().replace(/[۰-۹٠-٩]/g, ch =>
      String(ch.charCodeAt(0) - (ch >= '۰' ? '۰'.charCodeAt(0) : '٠'.charCodeAt(0)))
    ).replace(/٫/g, '.').replace(/[−–]/g, '-');
    const validGrouping = groupingInput.split('/').every(part => {
      const token = part.trim();
      if (!/[,٬_ \u00A0]/.test(token)) return true;
      return /^[+-]?\d{1,3}([,٬_ \u00A0])\d{3}(?:\1\d{3})*(?:\.\d+)?$/.test(token);
    });
    if (!validGrouping) {
      return { ok: false, code: 'INVALID_FORMAT', rawInput: raw,
        messageFa: 'جداکننده‌های مبلغ نامعتبرند؛ مقدار ورودی به عدد دیگری تبدیل نشد.' };
    }

    const normalized = normalizeNumericInput(raw);
    if (normalized.length === 0) {
      return {
        ok: false,
        code: 'INVALID_FORMAT',
        rawInput: raw,
        messageFa: 'مقدار عددی فاقد رقم معتبر است.',
      };
    }

    // Support exact fraction syntax like "1/3" or "-1/120"
    if (normalized.includes('/')) {
      const parts = normalized.split('/');
      if (parts.length !== 2) {
        return {
          ok: false,
          code: 'INVALID_FORMAT',
          rawInput: raw,
          messageFa: 'قالب کسر عددی نامعتبر است.',
        };
      }
      const [numStr, denStr] = parts;
      if (!numStr || !denStr || !/^[+-]?\d+$/.test(numStr) || !/^[+-]?\d+$/.test(denStr)) {
        return {
          ok: false,
          code: 'INVALID_FORMAT',
          rawInput: raw,
          messageFa: 'صورت یا مخرج کسر باید عدد صحیح معتبر باشد.',
        };
      }
      const den = BigInt(denStr);
      if (den === 0n) {
        return {
          ok: false,
          code: 'ZERO_DENOMINATOR',
          rawInput: raw,
          messageFa: 'مخرج کسر نمی‌تواند صفر باشد.',
        };
      }
      return {
        ok: true,
        value: new ExactRational(BigInt(numStr), den),
        rawInput: raw,
        normalizedInput: normalized,
      };
    }

    // Support exact decimal strings like "125000000.75" or "-0.2" (reject dangling dot like "12.")
    if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized)) {
      return {
        ok: false,
        code: 'INVALID_FORMAT',
        rawInput: raw,
        messageFa: 'قالب عدد اعشاری نامعتبر است.',
      };
    }

    const negative = normalized.startsWith('-');
    const unsigned = normalized.replace(/^[+-]/, '');
    const dotIdx = unsigned.indexOf('.');
    if (dotIdx === -1) {
      const n = BigInt(unsigned);
      return {
        ok: true,
        value: new ExactRational(negative ? -n : n, 1n),
        rawInput: raw,
        normalizedInput: normalized,
      };
    }

    const intPart = unsigned.slice(0, dotIdx) || '0';
    const fracPart = unsigned.slice(dotIdx + 1);
    const scale = pow10(fracPart.length);
    const combined = BigInt(intPart) * scale + BigInt(fracPart || '0');
    return {
      ok: true,
      value: new ExactRational(negative ? -combined : combined, scale),
      rawInput: raw,
      normalizedInput: normalized,
    };
  }

  public add(other: ExactRational): ExactRational {
    const rhs = assertExactRational(other, 'other');
    return new ExactRational(
      this.numerator * rhs.denominator + rhs.numerator * this.denominator,
      this.denominator * rhs.denominator
    );
  }

  public sub(other: ExactRational): ExactRational {
    const rhs = assertExactRational(other, 'other');
    return new ExactRational(
      this.numerator * rhs.denominator - rhs.numerator * this.denominator,
      this.denominator * rhs.denominator
    );
  }

  public mul(other: ExactRational): ExactRational {
    const rhs = assertExactRational(other, 'other');
    return new ExactRational(
      this.numerator * rhs.numerator,
      this.denominator * rhs.denominator
    );
  }

  public div(other: ExactRational): ExactRational {
    const rhs = assertExactRational(other, 'other');
    if (rhs.numerator === 0n) {
      throw new RangeError('Division by zero in ExactRational.');
    }
    return new ExactRational(
      this.numerator * rhs.denominator,
      this.denominator * rhs.numerator
    );
  }

  public neg(): ExactRational {
    return new ExactRational(-this.numerator, this.denominator);
  }

  public abs(): ExactRational {
    return this.numerator < 0n ? this.neg() : this;
  }

  public isZero(): boolean {
    return this.numerator === 0n;
  }

  public isNegative(): boolean {
    return this.numerator < 0n;
  }

  public isPositive(): boolean {
    return this.numerator > 0n;
  }

  public equals(other: ExactRational): boolean {
    const rhs = assertExactRational(other, 'other');
    return this.numerator === rhs.numerator && this.denominator === rhs.denominator;
  }

  public compareTo(other: ExactRational): -1 | 0 | 1 {
    const rhs = assertExactRational(other, 'other');
    const left = this.numerator * rhs.denominator;
    const right = rhs.numerator * this.denominator;
    if (left < right) return -1;
    if (left > right) return 1;
    return 0;
  }

  public toFractionString(): string {
    if (this.denominator === 1n) {
      return this.numerator.toString();
    }
    return `${this.numerator.toString()}/${this.denominator.toString()}`;
  }

  /**
   * Returns an exact terminating decimal string if and only if the reduced
   * denominator contains only prime factors 2 and 5. Otherwise returns null
   * so callers never silently hide non-terminating rounding.
   */
  public toExactDecimalString(): string | null {
    let rem = this.denominator;
    let count2 = 0;
    let count5 = 0;

    while (rem % 2n === 0n) {
      rem /= 2n;
      count2++;
    }
    while (rem % 5n === 0n) {
      rem /= 5n;
      count5++;
    }
    if (rem !== 1n) {
      return null;
    }

    const decimalPlaces = Math.max(count2, count5);
    if (decimalPlaces === 0) {
      return this.numerator.toString();
    }

    const negative = this.numerator < 0n;
    const absNum = absBigInt(this.numerator);
    const factor = pow10(decimalPlaces) / this.denominator;
    const scaled = absNum * factor;
    const digits = scaled.toString().padStart(decimalPlaces + 1, '0');
    const intPart = digits.slice(0, digits.length - decimalPlaces);
    const fracPart = digits.slice(digits.length - decimalPlaces).replace(/0+$/, '');
    const sign = negative ? '-' : '';
    return fracPart.length > 0 ? `${sign}${intPart}.${fracPart}` : `${sign}${intPart}`;
  }

  /**
   * Renders exact terminating decimal when possible, or exact reduced fraction
   * (e.g. "1/3") when non-terminating—preserving exactness without silent rounding.
   */
  public toExactDisplayString(): string {
    return this.toExactDecimalString() ?? this.toFractionString();
  }
}
