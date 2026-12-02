// ============================================================================
// DOMÍNIO PURO: ARITMÉTICA MONETÁRIA EM CENTAVOS INTEIROS
// PROIBIDO somar floats. Toda conta financeira acontece em centavos inteiros.
// ============================================================================

import type { SplitInputItem, SplitType } from '@/types/finance';

/**
 * Converte valor em Reais (número ou string pt-BR/en-US) para centavos inteiros.
 */
export function toCents(value: number | string): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0;
    return Math.round(value * 100);
  }

  const trimmed = value.trim().replace(/[R$\s]/g, '');
  if (!trimmed) return 0;

  // Se possui vírgula e ponto (ex: "1.250,90"), remove pontos de milhar e troca vírgula por ponto
  let normalized = trimmed;
  if (trimmed.includes(',') && trimmed.includes('.')) {
    normalized = trimmed.replace(/\./g, '').replace(',', '.');
  } else if (trimmed.includes(',')) {
    normalized = trimmed.replace(',', '.');
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed * 100);
}

/**
 * Converte centavos inteiros para número em Reais (apenas para inputs/eixos de gráficos).
 */
export function centsToReais(cents: number): number {
  return Math.round(cents) / 100;
}

/**
 * Formata centavos inteiros em moeda brasileira (R$ X.XXX,XX).
 */
export function formatBRL(cents: number): string {
  const safeCents = Number.isFinite(cents) ? Math.round(cents) : 0;
  return (safeCents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

/**
 * Formata centavos de forma compacta para eixos de gráficos (ex: R$ 1,2k ou R$ 450).
 */
export function formatCompactBRL(cents: number): string {
  const reais = Math.round(cents) / 100;
  if (Math.abs(reais) >= 1000) {
    return `R$ ${(reais / 1000).toLocaleString('pt-BR', {
      maximumFractionDigits: 1,
    })}k`;
  }
  return `R$ ${reais.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
}

/**
 * Divide um valor em centavos inteiros entre 1 ou mais pessoas garantindo
 * matematicamente que a soma das partes seja SEMPRE igual a `totalCents`.
 */
export function splitCents(
  totalCents: number,
  mode: SplitType,
  items: SplitInputItem[]
): Array<{ person_id: string; share_cents: number; is_settled: boolean }> {
  const safeTotal = Math.max(0, Math.round(totalCents));
  if (items.length === 0) return [];

  if (mode === 'SINGLE_PERSON' || items.length === 1) {
    return [
      {
        person_id: items[0].person_id,
        share_cents: safeTotal,
        is_settled: Boolean(items[0].is_settled),
      },
    ];
  }

  if (mode === 'EQUAL') {
    const count = items.length;
    const base = Math.floor(safeTotal / count);
    const remainder = safeTotal - base * count;

    return items.map((item, idx) => ({
      person_id: item.person_id,
      share_cents: base + (idx < remainder ? 1 : 0),
      is_settled: Boolean(item.is_settled),
    }));
  }

  if (mode === 'EXACT') {
    const rawShares = items.map((i) => Math.max(0, Math.round(i.exact_cents ?? 0)));
    const currentSum = rawShares.reduce((acc, v) => acc + v, 0);
    const diff = safeTotal - currentSum;

    // Ajusta eventual diferença residual no primeiro participante com valor > 0 (ou índice 0)
    if (diff !== 0) {
      const targetIdx = rawShares.findIndex((v) => v + diff >= 0);
      if (targetIdx >= 0) {
        rawShares[targetIdx] += diff;
      } else {
        return splitCents(safeTotal, 'EQUAL', items);
      }
    }

    return items.map((item, idx) => ({
      person_id: item.person_id,
      share_cents: rawShares[idx],
      is_settled: Boolean(item.is_settled),
    }));
  }

  // mode === 'PERCENTAGE' (Método do Maior Resto para soma exata em centavos)
  const weights = items.map((i) => Math.max(0, Number(i.weight ?? 0)));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  if (totalWeight <= 0) {
    return splitCents(safeTotal, 'EQUAL', items);
  }

  const exactFloats = weights.map((w) => (safeTotal * w) / totalWeight);
  const floored = exactFloats.map((v) => Math.floor(v));
  let remainder = safeTotal - floored.reduce((acc, v) => acc + v, 0);

  const remaindersOrder = exactFloats
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < remaindersOrder.length && remainder > 0; i++) {
    floored[remaindersOrder[i].idx] += 1;
    remainder -= 1;
  }

  return items.map((item, idx) => ({
    person_id: item.person_id,
    share_cents: floored[idx],
    is_settled: Boolean(item.is_settled),
  }));
}
