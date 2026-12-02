// ============================================================================
// DOMÍNIO PURO: REGRAS DETERMINÍSTICAS DE CATEGORIZAÇÃO E HASH ANTI-DUPLICATA
// ============================================================================

import type { Category, ScopeType, TransactionType } from '@/types/finance';

/**
 * Remove acentos e coloca em minúsculas para comparação determinística rápida.
 */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Gera um hash determinístico anti-duplicata (usado em extratos OFX/CSV).
 */
export function createDedupHash(
  dateISO: string,
  amountCents: number,
  description: string,
  externalFitId?: string
): string {
  if (externalFitId && externalFitId.trim().length > 0) {
    return `FITID_${externalFitId.trim()}`;
  }
  const cleanDesc = normalizeText(description)
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 28)
    .toUpperCase();
  return `TX_${dateISO}_${Math.abs(Math.round(amountCents))}_${cleanDesc}`;
}

/**
 * Encontra a melhor categoria a partir do nome sugerido pela IA ou pelas keywords cadastradas.
 */
export function matchCategoryByRules(params: {
  description: string;
  suggestedCategoryName?: string | null;
  type: TransactionType;
  scope: ScopeType;
  categories: Category[];
}): Category | null {
  const { description, suggestedCategoryName, type, scope, categories } = params;

  const scopedCategories = categories.filter((c) => c.scope === scope);
  const pool = scopedCategories.length > 0 ? scopedCategories : categories;
  if (pool.length === 0) return null;

  const normDesc = normalizeText(description);
  const normSuggested = suggestedCategoryName ? normalizeText(suggestedCategoryName) : '';

  // 1. Match direto pelo nome sugerido
  if (normSuggested) {
    const exactMatch = pool.find((c) => normalizeText(c.name) === normSuggested);
    if (exactMatch) return exactMatch;

    const partialMatch = pool.find(
      (c) =>
        normalizeText(c.name).includes(normSuggested) ||
        normSuggested.includes(normalizeText(c.name))
    );
    if (partialMatch) return partialMatch;
  }

  // 2. Match pelas keywords configuráveis de cada categoria
  for (const cat of pool) {
    if (!cat.keywords || cat.keywords.length === 0) continue;
    const hit = cat.keywords.some((kw) => {
      const normKw = normalizeText(kw);
      return normKw.length >= 2 && normDesc.includes(normKw);
    });
    if (hit) return cat;
  }

  // 3. Fallback inteligente por tipo
  if (type === 'RECEITA') {
    const incomeCat = pool.find((c) =>
      /(receita|salario|renda)/i.test(normalizeText(c.name))
    );
    if (incomeCat) return incomeCat;
  }

  return pool[0];
}
