// ============================================================================
// DOMÍNIO PURO: CICLO DE FATURA DE CARTÃO E GERAÇÃO EXATA DE PARCELAS
// ============================================================================

import type { CreditCard, SplitType } from '@/types/finance';
import { splitCents } from './money';

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const MONTH_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

/**
 * Retorna YYYY-MM atual na data local.
 */
export function getCurrentYearMonth(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Retorna YYYY-MM-DD atual na data local.
 */
export function getTodayISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Soma ou subtrai meses a uma string `YYYY-MM`.
 */
export function addMonthsToYearMonth(yearMonth: string, deltaMonths: number): string {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const totalMonths = year * 12 + monthIdx + deltaMonths;
  const newYear = Math.floor(totalMonths / 12);
  const newMonth = (((totalMonths % 12) + 12) % 12) + 1;
  return `${newYear}-${String(newMonth).padStart(2, '0')}`;
}

/**
 * Formata `YYYY-MM` em português (ex: "Dezembro 2026" ou "Dez/26").
 */
export function formatYearMonthLabel(yearMonth: string, short = false): string {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number(yStr);
  const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  if (short) {
    return `${MONTH_SHORT_PT[mIdx]}/${String(year).slice(-2)}`;
  }
  return `${MONTH_NAMES_PT[mIdx]} ${year}`;
}

/**
 * Gera lista de meses selecionáveis ao redor do mês atual (ex: -6 a +6 meses).
 */
export function buildSelectableMonths(centerMonth: string, past = 6, future = 6): string[] {
  const list: string[] = [];
  for (let i = -past; i <= future; i++) {
    list.push(addMonthsToYearMonth(centerMonth, i));
  }
  return list;
}

/**
 * Calcula o `billing_month` (`YYYY-MM`) de uma transação:
 * - Sem cartão: próprio `YYYY-MM` da data da transação.
 * - Com cartão: se o dia da compra for >= `closing_day`, entra na fatura do mês seguinte.
 */
export function computeBillingMonth(
  purchaseDateISO: string,
  card?: Pick<CreditCard, 'closing_day'> | null
): string {
  const parts = purchaseDateISO.split('-').map(Number);
  if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) {
    return getCurrentYearMonth();
  }
  const [year, month, day] = parts;
  const baseYm = `${year}-${String(month).padStart(2, '0')}`;

  if (!card) {
    return baseYm;
  }

  if (day >= card.closing_day) {
    return addMonthsToYearMonth(baseYm, 1);
  }
  return baseYm;
}

export interface GeneratedInstallmentEntry {
  billing_month: string;
  date: string;
  amount_cents: number;
  installment_group_id: string | null;
  installment_number: number | null;
  installment_total: number | null;
  splits: Array<{
    person_id: string;
    share_cents: number;
    is_settled: boolean;
  }>;
}

/**
 * Gera 1 ou N parcelas em centavos inteiros.
 * - A 1ª parcela absorve eventuais centavos restantes da divisão inteira.
 * - Os splits de cada parcela também são recalculados proporcionalmente em centavos inteiros.
 */
export function generateInstallmentsPlan(params: {
  totalAmountCents: number;
  installmentTotal?: number;
  purchaseDateISO: string;
  card?: Pick<CreditCard, 'closing_day'> | null;
  splitType: SplitType;
  baseSplits?: Array<{
    person_id: string;
    share_cents: number;
    is_settled?: boolean;
  }>;
}): GeneratedInstallmentEntry[] {
  const totalCents = Math.max(1, Math.round(params.totalAmountCents));
  const count = Math.max(1, Math.min(48, Math.round(params.installmentTotal ?? 1)));
  const firstBillingMonth = computeBillingMonth(params.purchaseDateISO, params.card);
  const rawSplits = params.baseSplits ?? [];

  if (count === 1) {
    const normalizedSplits =
      rawSplits.length > 0
        ? splitCents(
            totalCents,
            'EXACT',
            rawSplits.map((s) => ({
              person_id: s.person_id,
              exact_cents: s.share_cents,
              is_settled: s.is_settled,
            }))
          )
        : [];

    return [
      {
        billing_month: firstBillingMonth,
        date: params.purchaseDateISO,
        amount_cents: totalCents,
        installment_group_id: null,
        installment_number: null,
        installment_total: null,
        splits: normalizedSplits,
      },
    ];
  }

  const groupId =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `grp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const basePerInstallment = Math.floor(totalCents / count);
  const remainder = totalCents - basePerInstallment * count;

  const entries: GeneratedInstallmentEntry[] = [];

  for (let i = 0; i < count; i++) {
    // 1ª parcela absorve centavos restantes
    const installmentCents = basePerInstallment + (i === 0 ? remainder : 0);
    const installmentMonth = addMonthsToYearMonth(firstBillingMonth, i);

    const installmentSplits =
      rawSplits.length > 0
        ? splitCents(
            installmentCents,
            'PERCENTAGE',
            rawSplits.map((s) => ({
              person_id: s.person_id,
              weight: s.share_cents > 0 ? s.share_cents : 1,
              is_settled: i === 0 ? Boolean(s.is_settled) : false,
            }))
          )
        : [];

    entries.push({
      billing_month: installmentMonth,
      date: params.purchaseDateISO,
      amount_cents: installmentCents,
      installment_group_id: groupId,
      installment_number: i + 1,
      installment_total: count,
      splits: installmentSplits,
    });
  }

  return entries;
}
