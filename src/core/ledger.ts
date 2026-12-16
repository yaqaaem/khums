import { immutableCopy } from './immutable.js';
/**
 * P0-04: Asset lot identity, atomic inter-account transfer (no double counting),
 * mixed-origin pool guard (no implicit FIFO/LIFO/proportional), and duplicate
 * deduction protection.
 */

import { ExactRational } from './exact-rational.js';
import { type CurrencyUnit, type MoneyAmount, isValidMoneyAmount } from './money.js';

export type LotOriginStatus =
  | 'khumsed'
  | 'un_khumsed'
  | 'exempt_synthetic'
  | 'mixed_unknown';

const VALID_LOT_ORIGINS: ReadonlySet<string> = new Set<LotOriginStatus>([
  'khumsed',
  'un_khumsed',
  'exempt_synthetic',
  'mixed_unknown',
]);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export interface AssetLot {
  readonly lotId: string;
  readonly accountId: string;
  readonly labelFa: string;
  readonly originStatus: LotOriginStatus;
  readonly initialAmount: MoneyAmount;
  readonly remainingAmount: MoneyAmount;
  readonly parentLotId?: string;
  readonly transferEventId?: string;
}

export interface TransferEvent {
  readonly eventId: string;
  readonly occurredAt: string;
  readonly fromAccountId: string;
  readonly toAccountId: string;
  readonly sourceLotId: string;
  readonly destinationLotId: string;
  readonly amount: MoneyAmount;
  readonly disposedCostBasis: MoneyAmount;
  readonly realizedProceedsDelta: MoneyAmount;
}

export type TransferResult =
  | {
      readonly ok: true;
      readonly event: TransferEvent;
      readonly updatedSourceLot: AssetLot;
      readonly createdDestinationLot: AssetLot;
    }
  | {
      readonly ok: false;
      readonly code:
        | 'INVALID_INPUT'
        | 'DUPLICATE_EVENT_ID'
        | 'DUPLICATE_DESTINATION_LOT_ID'
        | 'SOURCE_LOT_NOT_FOUND'
        | 'ACCOUNT_MISMATCH'
        | 'SAME_ACCOUNT_TRANSFER'
        | 'CURRENCY_MISMATCH'
        | 'NON_POSITIVE_AMOUNT'
        | 'INSUFFICIENT_LOT_BALANCE';
      readonly messageFa: string;
    };

export type MixedPoolWithdrawalResult =
  | {
      readonly ok: true;
      readonly strategyUsed: 'single_origin_unambiguous' | 'explicit_authorized_rule';
      readonly ruleRef?: string;
    }
  | {
      readonly ok: false;
      readonly code: 'MIXED_POOL_ALLOCATION_UNSPECIFIED' | 'ACCOUNT_EMPTY';
      readonly distinctOrigins: readonly LotOriginStatus[];
      readonly messageFa: string;
    };

export class AssetLedger {
  private readonly lots = new Map<string, AssetLot>();
  private readonly events: TransferEvent[] = [];
  private readonly eventIds = new Set<string>();

  public addLot(lot: AssetLot): void {
    if (typeof lot !== 'object' || lot === null || Array.isArray(lot)) {
      throw new TypeError('AssetLot must be a non-null object.');
    }
    if (!isNonEmptyString(lot.lotId)) {
      throw new TypeError('AssetLot.lotId must be a non-empty string.');
    }
    if (!isNonEmptyString(lot.accountId)) {
      throw new TypeError(`AssetLot.accountId must be a non-empty string in lot ${lot.lotId}`);
    }
    if (!isNonEmptyString(lot.labelFa)) {
      throw new TypeError(`AssetLot.labelFa must be a non-empty string in lot ${lot.lotId}`);
    }
    if (typeof lot.originStatus !== 'string' || !VALID_LOT_ORIGINS.has(lot.originStatus)) {
      throw new RangeError(`Invalid originStatus in lot ${lot.lotId}: ${String(lot.originStatus)}`);
    }
    if (!isValidMoneyAmount(lot.initialAmount) || !isValidMoneyAmount(lot.remainingAmount)) {
      throw new TypeError(`Invalid MoneyAmount in lot ${lot.lotId}`);
    }
    if (this.lots.has(lot.lotId)) {
      throw new Error(`Duplicate lotId: ${lot.lotId}`);
    }
    if (lot.initialAmount.unit !== lot.remainingAmount.unit) {
      throw new Error(`Unit mismatch in lot ${lot.lotId}`);
    }
    if (lot.initialAmount.amount.isNegative()) {
      throw new Error(`Initial balance cannot be negative in lot ${lot.lotId}`);
    }
    if (lot.remainingAmount.amount.isNegative()) {
      throw new Error(`Remaining balance cannot be negative in lot ${lot.lotId}`);
    }
    if (lot.remainingAmount.amount.compareTo(lot.initialAmount.amount) === 1) {
      throw new Error(`Remaining balance cannot exceed initial balance in lot ${lot.lotId}`);
    }
    this.lots.set(lot.lotId, immutableCopy(lot));
  }

  public getLot(lotId: string): AssetLot | undefined {
    return this.lots.get(lotId);
  }

  public getAllLots(): readonly AssetLot[] {
    return Object.freeze(Array.from(this.lots.values()));
  }

  public getLotsByAccount(accountId: string): readonly AssetLot[] {
    return Object.freeze(
      Array.from(this.lots.values()).filter(
        (l) => l.accountId === accountId && l.remainingAmount.amount.isPositive()
      )
    );
  }

  public getTransferEvents(): readonly TransferEvent[] {
    return Object.freeze([...this.events]);
  }

  /**
   * Computes exact remaining total across all active lots for a specific unit.
   * Because transfers atomically decrement source remainingAmount and create
   * an equal destination lot, total balance across accounts is strictly conserved.
   */
  public getTotalBalanceForUnit(unit: CurrencyUnit): ExactRational {
    let total = ExactRational.ZERO;
    for (const lot of this.lots.values()) {
      if (lot.remainingAmount.unit === unit) {
        total = total.add(lot.remainingAmount.amount);
      }
    }
    return total;
  }

  public getAccountBalanceForUnit(accountId: string, unit: CurrencyUnit): ExactRational {
    let total = ExactRational.ZERO;
    for (const lot of this.lots.values()) {
      if (lot.accountId === accountId && lot.remainingAmount.unit === unit) {
        total = total.add(lot.remainingAmount.amount);
      }
    }
    return total;
  }

  /**
   * Atomic dispose -> acquire transfer between two accounts (P0-04 / A05).
   * Preserves lot lineage and prevents counting a transferred asset twice.
   */
  public transferBetweenAccounts(params: {
    readonly eventId: string;
    readonly occurredAt: string;
    readonly sourceLotId: string;
    readonly fromAccountId: string;
    readonly toAccountId: string;
    readonly destinationLotId: string;
    readonly amount: MoneyAmount;
    readonly labelFa?: string;
  }): TransferResult {
    if (
      typeof params !== 'object' ||
      params === null ||
      !isNonEmptyString(params.eventId) ||
      !isNonEmptyString(params.occurredAt) ||
      !isNonEmptyString(params.sourceLotId) ||
      !isNonEmptyString(params.fromAccountId) ||
      !isNonEmptyString(params.toAccountId) ||
      !isNonEmptyString(params.destinationLotId) ||
      !isValidMoneyAmount(params.amount)
    ) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        messageFa: 'اطلاعات انتقال بین‌حسابی ناقص یا نامعتبر است؛ انتقال انجام نشد.',
      };
    }

    if (this.eventIds.has(params.eventId)) {
      return {
        ok: false,
        code: 'DUPLICATE_EVENT_ID',
        messageFa: `شناسه رخداد انتقال «${params.eventId}» تکراری است و دوباره اعمال نمی‌شود.`,
      };
    }

    if (this.lots.has(params.destinationLotId)) {
      return {
        ok: false,
        code: 'DUPLICATE_DESTINATION_LOT_ID',
        messageFa: `شناسه جزء دارایی مقصد «${params.destinationLotId}» از پیش موجود است؛ بازنویسی دارایی قبلی مجاز نیست.`,
      };
    }

    const source = this.lots.get(params.sourceLotId);
    if (!source) {
      return {
        ok: false,
        code: 'SOURCE_LOT_NOT_FOUND',
        messageFa: `جزء دارایی مبدأ (${params.sourceLotId}) یافت نشد.`,
      };
    }

    if (source.accountId !== params.fromAccountId) {
      return {
        ok: false,
        code: 'ACCOUNT_MISMATCH',
        messageFa: `جزء دارایی ${params.sourceLotId} متعلق به حساب ${params.fromAccountId} نیست.`,
      };
    }

    if (params.fromAccountId === params.toAccountId) {
      return {
        ok: false,
        code: 'SAME_ACCOUNT_TRANSFER',
        messageFa: 'حساب مبدأ و مقصد برای انتقال بین‌حسابی باید متفاوت باشند.',
      };
    }

    if (source.remainingAmount.unit !== params.amount.unit) {
      return {
        ok: false,
        code: 'CURRENCY_MISMATCH',
        messageFa: `واحد مبلغ انتقال (${params.amount.unit}) با واحد دارایی مبدأ (${source.remainingAmount.unit}) یکسان نیست.`,
      };
    }

    if (!params.amount.amount.isPositive()) {
      return {
        ok: false,
        code: 'NON_POSITIVE_AMOUNT',
        messageFa: 'مبلغ انتقال باید مثبت باشد.',
      };
    }

    if (params.amount.amount.compareTo(source.remainingAmount.amount) === 1) {
      return {
        ok: false,
        code: 'INSUFFICIENT_LOT_BALANCE',
        messageFa: 'مبلغ انتقال بیش از مانده قابل انتقال دارایی مبدأ است.',
      };
    }

    const nextRemaining: MoneyAmount = {
      amount: source.remainingAmount.amount.sub(params.amount.amount),
      unit: source.remainingAmount.unit,
    };

    const ownedSourceLot: AssetLot = immutableCopy({
      ...source,
      remainingAmount: nextRemaining,
    });

    const ownedDestinationLot: AssetLot = immutableCopy({
      lotId: params.destinationLotId,
      accountId: params.toAccountId,
      labelFa: isNonEmptyString(params.labelFa) ? params.labelFa : source.labelFa,
      originStatus: source.originStatus,
      initialAmount: params.amount,
      remainingAmount: params.amount,
      parentLotId: source.lotId,
      transferEventId: params.eventId,
    });

    const ownedEvent: TransferEvent = immutableCopy({
      eventId: params.eventId,
      occurredAt: params.occurredAt,
      fromAccountId: params.fromAccountId,
      toAccountId: params.toAccountId,
      sourceLotId: source.lotId,
      destinationLotId: ownedDestinationLot.lotId,
      amount: params.amount,
      disposedCostBasis: params.amount,
      realizedProceedsDelta: { amount: ExactRational.ZERO, unit: params.amount.unit },
    });

    // Atomic in-memory commit
    this.lots.set(ownedSourceLot.lotId, ownedSourceLot);
    this.lots.set(ownedDestinationLot.lotId, ownedDestinationLot);
    this.eventIds.add(ownedEvent.eventId);
    this.events.push(ownedEvent);

    return {
      ok: true,
      event: ownedEvent,
      updatedSourceLot: ownedSourceLot,
      createdDestinationLot: ownedDestinationLot,
    };
  }

  /**
   * Checks whether withdrawing from an account can proceed unambiguously.
   * If an account mixes distinct origin statuses (e.g. khumsed + un_khumsed)
   * without an explicit authorized allocationRuleRef, it refuses to guess
   * FIFO, LIFO, or proportional allocation.
   */
  public checkMixedPoolWithdrawal(
    accountId: string,
    explicitAllocationRuleRef?: string
  ): MixedPoolWithdrawalResult {
    const activeLots = this.getLotsByAccount(accountId);
    if (activeLots.length === 0) {
      return {
        ok: false,
        code: 'ACCOUNT_EMPTY',
        distinctOrigins: [],
        messageFa: `موجودی فعالی در حساب ${accountId} وجود ندارد.`,
      };
    }

    const origins = Array.from(new Set(activeLots.map((l) => l.originStatus)));
    if (origins.length === 1 && origins[0] !== 'mixed_unknown') {
      return {
        ok: true,
        strategyUsed: 'single_origin_unambiguous',
      };
    }

    if (explicitAllocationRuleRef && explicitAllocationRuleRef.trim().length > 0) {
      return {
        ok: true,
        strategyUsed: 'explicit_authorized_rule',
        ruleRef: explicitAllocationRuleRef,
      };
    }

    return {
      ok: false,
      code: 'MIXED_POOL_ALLOCATION_UNSPECIFIED',
      distinctOrigins: origins,
      messageFa:
        'حساب دارای منشأهای مختلط است و قاعده تخصیص معتبر ارائه نشده است؛ فرض خودکار FIFO، LIFO یا تخصیص تناسبی ممنوع است (نیازمند بررسی).',
    };
  }
}

export interface AppliedDeduction {
  readonly deductionId: string;
  readonly targetLineId: string;
  readonly amount: MoneyAmount;
  readonly reasonFa: string;
}

export type ApplyDeductionResult =
  | {
      readonly ok: true;
      readonly applied: AppliedDeduction;
      readonly remainingBalance: MoneyAmount;
    }
  | {
      readonly ok: false;
      readonly code:
        | 'INVALID_INPUT'
        | 'DUPLICATE_DEDUCTION_ID'
        | 'CURRENCY_MISMATCH'
        | 'NON_POSITIVE_DEDUCTION'
        | 'DEDUCTION_EXCEEDS_BALANCE';
      readonly messageFa: string;
    };

/**
 * Tracks applied deductions/installments by unique ID so a single deduction
 * can NEVER be applied twice (A10), and negative clamping to zero is forbidden.
 */
export class DeductionLedger {
  private readonly applied = new Map<string, AppliedDeduction>();

  public getAppliedDeductions(): readonly AppliedDeduction[] {
    return Object.freeze(Array.from(this.applied.values()));
  }

  public hasDeduction(deductionId: string): boolean {
    return this.applied.has(deductionId);
  }

  public applyDeduction(params: {
    readonly deductionId: string;
    readonly targetLineId: string;
    readonly currentBalance: MoneyAmount;
    readonly deductionAmount: MoneyAmount;
    readonly reasonFa: string;
  }): ApplyDeductionResult {
    if (
      typeof params !== 'object' ||
      params === null ||
      !isNonEmptyString(params.deductionId) ||
      !isNonEmptyString(params.targetLineId) ||
      !isValidMoneyAmount(params.currentBalance) ||
      !isValidMoneyAmount(params.deductionAmount) ||
      params.currentBalance.amount.isNegative()
    ) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        messageFa: 'اطلاعات کسر یا موجودی پایه ناقص یا نامعتبر است؛ کسر انجام نشد.',
      };
    }

    if (this.applied.has(params.deductionId)) {
      return {
        ok: false,
        code: 'DUPLICATE_DEDUCTION_ID',
        messageFa: `شناسه کسر/قسط «${params.deductionId}» پیش‌تر اعمال شده است؛ کسر مجدد مجاز نیست.`,
      };
    }

    if (params.currentBalance.unit !== params.deductionAmount.unit) {
      return {
        ok: false,
        code: 'CURRENCY_MISMATCH',
        messageFa: `واحد کسر (${params.deductionAmount.unit}) با واحد موجودی (${params.currentBalance.unit}) یکسان نیست.`,
      };
    }

    if (!params.deductionAmount.amount.isPositive()) {
      return {
        ok: false,
        code: 'NON_POSITIVE_DEDUCTION',
        messageFa: 'مبلغ کسر باید مثبت باشد.',
      };
    }

    if (params.deductionAmount.amount.compareTo(params.currentBalance.amount) === 1) {
      return {
        ok: false,
        code: 'DEDUCTION_EXCEEDS_BALANCE',
        messageFa:
          'مبلغ کسر بیش از موجودی قابل کسر است؛ برش خودکار عدد منفی به صفر مجاز نیست.',
      };
    }

    const ownedRecord: AppliedDeduction = immutableCopy({
      deductionId: params.deductionId,
      targetLineId: params.targetLineId,
      amount: params.deductionAmount,
      reasonFa: isNonEmptyString(params.reasonFa) ? params.reasonFa : 'کسر آزمایشی',
    });

    const ownedRemaining: MoneyAmount = immutableCopy({
      amount: params.currentBalance.amount.sub(params.deductionAmount.amount),
      unit: params.currentBalance.unit,
    });

    this.applied.set(params.deductionId, ownedRecord);

    return {
      ok: true,
      applied: ownedRecord,
      remainingBalance: ownedRemaining,
    };
  }
}
