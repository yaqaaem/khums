import type {
  CalendarSystem,
  CurrencyUnit,
  FactStatus,
  LotOriginStatus,
  PeriodMode,
  SelectedMarjaId,
  SyntheticEvaluationRequest,
} from '../core/index.js';

export interface CaseMetaDraft {
  readonly primaryMarjaId: SelectedMarjaId;
  readonly baqaPermissionMarjaId: SelectedMarjaId | '';
  readonly precautionFallbackMarjaId: SelectedMarjaId | '';
  readonly effectiveDate: string;
  readonly periodId: string;
  readonly periodMode: PeriodMode;
  readonly calendarSystem: CalendarSystem;
  readonly periodStartDate: string;
  readonly periodEndDate: string;
}

export interface SimpleShareLineDraft {
  readonly kind: 'synthetic_simple_share';
  readonly editingLineId?: string;
  readonly labelFa: string;
  readonly amountStatus: FactStatus;
  readonly rawAmount: string;
  readonly unit: CurrencyUnit | '';
  readonly amountBasisNoteFa: string;
  readonly amountRuleRef: string;
  readonly amountUnknownReasonFa: string;
  readonly shareRatioText: string;
  readonly subjectStatus: FactStatus;
  readonly subjectEligible: 'true' | 'false' | '';
  readonly subjectBasisNoteFa: string;
  readonly subjectRuleRef: string;
  readonly subjectUnknownReasonFa: string;
}

export interface ExternalSettlementLineDraft {
  readonly kind: 'synthetic_external_settlement_estimate';
  readonly editingLineId?: string;
  readonly labelFa: string;
  readonly scenarioKind:
    | 'unknown_duration_synthetic_tenth'
    | 'twelve_equal_installments_synthetic_1_120';
  readonly baseAmountStatus: FactStatus;
  readonly baseRawAmount: string;
  readonly baseUnit: CurrencyUnit | '';
  readonly baseBasisNoteFa: string;
  readonly baseRuleRef: string;
  readonly baseUnknownReasonFa: string;
  readonly factorStatus: FactStatus;
  readonly factorText: string;
  readonly factorBasisNoteFa: string;
  readonly factorRuleRef: string;
  readonly factorUnknownReasonFa: string;
  readonly totalInstallments: string;
  readonly areInstallmentsEqual: boolean;
  readonly doubtfulInstallmentCount: string;
}

export interface InstallmentWindowItemDraft {
  readonly installmentId: string;
  readonly labelFa: string;
  readonly dueDate: string;
  readonly rawAmount: string;
  readonly unit: CurrencyUnit | '';
}

export interface InstallmentWindowLineDraft {
  readonly kind: 'synthetic_installment_window_5d';
  readonly editingLineId?: string;
  readonly labelFa: string;
  readonly yearEndRawAmount: string;
  readonly yearEndUnit: CurrencyUnit | '';
  readonly installments: readonly InstallmentWindowItemDraft[];
}

export interface MixedPoolLineDraft {
  readonly kind: 'synthetic_mixed_pool';
  readonly editingLineId?: string;
  readonly labelFa: string;
  readonly accountId: string;
  readonly distinctOriginsText: string;
  readonly explicitAllocationRuleRef: string;
}

export type LineDraft =
  | SimpleShareLineDraft
  | ExternalSettlementLineDraft
  | InstallmentWindowLineDraft
  | MixedPoolLineDraft;

export interface ExchangeRateDraft {
  readonly fromUnit: CurrencyUnit | '';
  readonly toUnit: CurrencyUnit | '';
  readonly rateText: string;
  readonly effectiveDate: string;
  readonly source: string;
  readonly basis: 'bid' | 'ask' | 'mid' | 'synthetic_manual';
}

export interface AssetLotDraft {
  readonly accountId: string;
  readonly labelFa: string;
  readonly originStatus: LotOriginStatus;
  readonly rawAmount: string;
  readonly unit: CurrencyUnit | '';
}

export interface TransferDraft {
  readonly sourceLotId: string;
  readonly fromAccountId: string;
  readonly toAccountId: string;
  readonly rawAmount: string;
  readonly unit: CurrencyUnit | '';
  readonly labelFa: string;
}

export interface DeductionDraft {
  readonly deductionId: string;
  readonly targetLineId: string;
  readonly currentBalanceRaw: string;
  readonly deductionAmountRaw: string;
  readonly unit: CurrencyUnit | '';
  readonly reasonFa: string;
}

export interface MixedPoolCheckDraft {
  readonly accountId: string;
  readonly explicitAllocationRuleRef: string;
}

export interface CaseDraftBundle {
  readonly meta: CaseMetaDraft;
  readonly lineDraft: LineDraft;
  readonly exchangeRate: ExchangeRateDraft;
  readonly assetLot: AssetLotDraft;
  readonly transfer: TransferDraft;
  readonly deduction: DeductionDraft;
  readonly mixedPoolCheck: MixedPoolCheckDraft;
  readonly importJsonText: string;
}

export function createMetaDraftFromRequest(
  request: SyntheticEvaluationRequest
): CaseMetaDraft {
  return {
    primaryMarjaId: request.taqlidContext.primaryMarjaId,
    baqaPermissionMarjaId: request.taqlidContext.baqaPermissionMarjaId ?? '',
    precautionFallbackMarjaId: request.taqlidContext.precautionFallbackMarjaId ?? '',
    effectiveDate: request.taqlidContext.effectiveDate,
    periodId: request.taqlidContext.periodPolicy.periodId,
    periodMode: request.taqlidContext.periodPolicy.periodMode,
    calendarSystem: request.taqlidContext.periodPolicy.calendarSystem,
    periodStartDate: request.taqlidContext.periodPolicy.periodStartDate,
    periodEndDate: request.taqlidContext.periodPolicy.periodEndDate,
  };
}

export function createDefaultSimpleShareDraft(): SimpleShareLineDraft {
  return {
    kind: 'synthetic_simple_share',
    labelFa: '',
    amountStatus: 'known',
    rawAmount: '',
    unit: '',
    amountBasisNoteFa: '',
    amountRuleRef: '',
    amountUnknownReasonFa: '',
    shareRatioText: '1/5',
    subjectStatus: 'known',
    subjectEligible: 'true',
    subjectBasisNoteFa: '',
    subjectRuleRef: '',
    subjectUnknownReasonFa: '',
  };
}

export function createDefaultExternalSettlementDraft(): ExternalSettlementLineDraft {
  return {
    kind: 'synthetic_external_settlement_estimate',
    labelFa: '',
    scenarioKind: 'unknown_duration_synthetic_tenth',
    baseAmountStatus: 'known',
    baseRawAmount: '',
    baseUnit: '',
    baseBasisNoteFa: '',
    baseRuleRef: '',
    baseUnknownReasonFa: '',
    factorStatus: 'known',
    factorText: '1',
    factorBasisNoteFa: '',
    factorRuleRef: '',
    factorUnknownReasonFa: '',
    totalInstallments: '12',
    areInstallmentsEqual: true,
    doubtfulInstallmentCount: '1',
  };
}

export function createDefaultInstallmentWindowDraft(
  defaultDueDate: string
): InstallmentWindowLineDraft {
  return {
    kind: 'synthetic_installment_window_5d',
    labelFa: '',
    yearEndRawAmount: '',
    yearEndUnit: '',
    installments: [
      {
        installmentId: 'INST-1',
        labelFa: 'قسط آزمایشی اول',
        dueDate: defaultDueDate,
        rawAmount: '',
        unit: '',
      },
    ],
  };
}

export function createDefaultMixedPoolDraft(): MixedPoolLineDraft {
  return {
    kind: 'synthetic_mixed_pool',
    labelFa: '',
    accountId: '',
    distinctOriginsText: 'khumsed, un_khumsed',
    explicitAllocationRuleRef: '',
  };
}

export function createInitialCaseDraftBundle(
  request: SyntheticEvaluationRequest
): CaseDraftBundle {
  return {
    meta: createMetaDraftFromRequest(request),
    lineDraft: createDefaultSimpleShareDraft(),
    exchangeRate: {
      fromUnit: '',
      toUnit: '',
      rateText: '',
      effectiveDate: request.taqlidContext.effectiveDate,
      source: 'SYNTHETIC-MANUAL',
      basis: 'synthetic_manual',
    },
    assetLot: {
      accountId: 'SYNTH-ACC-01',
      labelFa: '',
      originStatus: 'un_khumsed',
      rawAmount: '',
      unit: '',
    },
    transfer: {
      sourceLotId: '',
      fromAccountId: '',
      toAccountId: '',
      rawAmount: '',
      unit: '',
      labelFa: '',
    },
    deduction: {
      deductionId: '',
      targetLineId: request.lines[0]?.lineId ?? 'SYNTH-LINE-TARGET',
      currentBalanceRaw: '',
      deductionAmountRaw: '',
      unit: '',
      reasonFa: '',
    },
    mixedPoolCheck: {
      accountId: 'SYNTH-ACC-01',
      explicitAllocationRuleRef: '',
    },
    importJsonText: '',
  };
}
