import { immutableCopy } from './immutable.js';
/**
 * P0-04: Asset lot identity, atomic inter-account transfer (no double counting),
 * mixed-origin pool guard (no implicit FIFO/LIFO/proportional), and duplicate
 * deduction protection.
 */

import { ExactRational } from './exact-rational.js';
import { type CurrencyUnit, type MoneyAmount } from './money.js';

export type LotOriginStatus =
  | 'khumsed'
  | 'un_khumsed'
  | 'exempt_synthetic'
  | 'mixed_unknown';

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
        | 'DUPLICATE_EVENT_ID'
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
    if (this.lots.has(lot.lotId)) {
      throw new Error(`Duplicate lotId: ${lot.lotId}`);
    }
    if (lot.initialAmount.unit !== lot.remainingAmount.unit) {
      throw new Error(`Unit mismatch in lot ${lot.lotId}`);
    }
    if (lot.remainingAmount.amount.isNegative()) {
      throw new Error(`Remaining balance cannot be negative in lot ${lot.lotId}`);
    }
    this.lots.set(lot.lotId, immutableCopy(lot));
  }

  public getLot(lotId: string): AssetLot | undefined {
    return this.lots.get(lotId);
  }

  public getAllLots(): readonly AssetLot[] {
    return Array.from(this.lots.values());
  }

  public getLotsByAccount(accountId: string): readonly AssetLot[] {
    return Array.from(this.lots.values()).filter(
      (l) => l.accountId === accountId && l.remainingAmount.amount.isPositive()
    );
  }

  public getTransferEvents(): readonly TransferEvent[] {
    return [...this.events];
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
    if (this.eventIds.has(params.eventId)) {
      return {
        ok: false,
        code: 'DUPLICATE_EVENT_ID',
        messageFa: `شناسه رخداد انتقال «${params.eventId}» تکراری است و دوباره اعمال نمی‌شود.`,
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

    const updatedSourceLot: AssetLot = {
      ...source,
      remainingAmount: nextRemaining,
    };

    const createdDestinationLot: AssetLot = {
      lotId: params.destinationLotId,
      accountId: params.toAccountId,
      labelFa: params.labelFa ?? source.labelFa,
      originStatus: source.originStatus,
      initialAmount: params.amount,
      remainingAmount: params.amount,
      parentLotId: source.lotId,
      transferEventId: params.eventId,
    };

    const event: TransferEvent = {
      eventId: params.eventId,
      occurredAt: params.occurredAt,
      fromAccountId: params.fromAccountId,
      toAccountId: params.toAccountId,
      sourceLotId: source.lotId,
      destinationLotId: createdDestinationLot.lotId,
      amount: params.amount,
      disposedCostBasis: params.amount,
      realizedProceedsDelta: { amount: ExactRational.ZERO, unit: params.amount.unit },
    };

    // Atomic in-memory commit
    this.lots.set(updatedSourceLot.lotId, immutableCopy(updatedSourceLot));
    this.lots.set(createdDestinationLot.lotId, immutableCopy(createdDestinationLot));
    this.eventIds.add(event.eventId);
    this.events.push(immutableCopy(event));

    return {
      ok: true,
      event,
      updatedSourceLot,
      createdDestinationLot,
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
    return Array.from(this.applied.values());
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

    const record: AppliedDeduction = {
      deductionId: params.deductionId,
      targetLineId: params.targetLineId,
      amount: params.deductionAmount,
      reasonFa: params.reasonFa,
    };

    this.applied.set(params.deductionId, immutableCopy(record));

    return {
      ok: true,
      applied: record,
      remainingBalance: {
        amount: params.currentBalance.amount.sub(params.deductionAmount.amount),
        unit: params.currentBalance.unit,
      },
    };
  }
}
